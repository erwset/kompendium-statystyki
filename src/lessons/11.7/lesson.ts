import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ADJUSTS, BUILD, CF_AT_DEPLOY, DAYS, DAY_FX, DEFAULT_SEED_X, DEPLOY, DF, HAC_LAG, ITS, ITS_PLAIN, MEAN_SINCE, NO_CHANGE, OBSERVED,
  PLACEBO, PLACEBO_JUMPS, PLACEBO_SD, POST_MEAN, PRE_MEAN, SHOWN, T_MULT, WEEK, cfVerdict, lineSe, mainBand, rFactor, rnd, type Adjust,
} from './model';
import { F_STEP, LESSON_DOMAIN, LOOK0, WEEKDAY_NAMES, WEEKDAY_SHORT, chartScene, type ChartData, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; day: number | null }   // day: przykładowy dzień po wdrożeniu (krok 4, losowany ziarnem)
const STREAM_DAY = 2;
const STEP_ORDER = ['pytanie', 'linia', 'przedluzenie', 'skok', 'rytm', 'przedzial', 'falszywa', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

// ── liczby pokazywane (zaokrąglone raz; działania w tekstach liczone z pokazanych) ──
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3), f4 = (x: number): string => fmtFixed(x, 4);
const ms = (x: number): string => `${f2(x)} ms`;
/** Liczba do wzoru ze stałym „+”: ujemna w nawiasie, np. „20,355 + (−0,0200) × 33”. */
const par = (x: number, f: (v: number) => string): string => (x < 0 ? `(${f(x)})` : f(x));
const WEEKDAY_GEN = ['poniedziałku', 'wtorku', 'środy', 'czwartku', 'piątku', 'soboty', 'niedzieli'] as const;
const LAST = DAYS - 1, N_POST = DAYS - DEPLOY;
const PRE = rnd(PRE_MEAN, 2), POST = rnd(POST_MEAN, 2), NAIVE = rnd(POST - PRE, 2);
const B0 = rnd(ITS.fit.coefficients[0], 3), SLOPE = rnd(ITS.preSlope, 4), FX = DAY_FX.map((v) => rnd(v, 2));
const EX_DAY = (() => { let d = DEPLOY - 1; while (d % WEEK !== 5) d--; return d; })();   // ostatnia sobota przed wdrożeniem
const EX_VAL = rnd(B0 + SLOPE * EX_DAY + FX[EX_DAY % WEEK], 2);
const PB0 = rnd(ITS_PLAIN.fit.coefficients[0], 3), PSLOPE = rnd(ITS_PLAIN.preSlope, 4), PEX_VAL = rnd(PB0 + PSLOPE * EX_DAY, 2);
const CF35 = rnd(B0 + SLOPE * DEPLOY + FX[DEPLOY % WEEK], 2);
const CF_POST = rnd(ITS.counterfactual.slice(DEPLOY).reduce((a, b) => a + b, 0) / N_POST, 2);
const LVL = SHOWN.LVL, SC = rnd(ITS.slopeChange.estimate, 4), AVG = rnd(LVL + SC * MEAN_SINCE, 2);
const PL = rnd(ITS_PLAIN.levelChange.estimate, 2), PSC = rnd(ITS_PLAIN.slopeChange.estimate, 4), PAVG = rnd(PL + PSC * MEAN_SINCE, 2);
const { SE, TM, LO, HI, R, FACT, SEA, LOA, HIA, NW, LON, HIN } = SHOWN;
const SC_SE_A = ITS.slopeChange.standardError * rFactor(ITS.residualLag1);
const SC_LO = ITS.slopeChange.estimate - T_MULT * SC_SE_A, SC_HI = ITS.slopeChange.estimate + T_MULT * SC_SE_A;
const DATES = PLACEBO.dates, NP = DATES.length;
const PMIN = Math.min(...PLACEBO_JUMPS), PMAX = Math.max(...PLACEBO_JUMPS);
const PMIN_DAY = DATES[PLACEBO_JUMPS.indexOf(PMIN)], PMAX_DAY = DATES[PLACEBO_JUMPS.indexOf(PMAX)];
const P_COUNT = PLACEBO_JUMPS.filter((j) => Math.abs(j) >= Math.abs(PLACEBO.actual)).length, P_VAL = (1 + P_COUNT) / (1 + NP);
const days = (a: number, b: number): string => `${fmtInt(a)}–${fmtInt(b)}`;
const K = ITS.fit.k;

// ── dane sceny: model z rytmem i bez ──
const resid = (f: typeof ITS): number[] => Array.from(f.fit.residuals);
const DATA_R: ChartData = { y: OBSERVED, deploy: DEPLOY, domain: LESSON_DOMAIN, fitted: ITS.fitted, cf: ITS.counterfactual, bandHalf: mainBand('brak'), resid: resid(ITS), r: ITS.residualLag1, noChange: NO_CHANGE, jumps: PLACEBO_JUMPS, actual: PLACEBO.actual, pre: PRE_MEAN, post: POST_MEAN };
const DATA_P: ChartData = { ...DATA_R, fitted: ITS_PLAIN.fitted, cf: ITS_PLAIN.counterfactual, bandHalf: Array.from({ length: DAYS }, (_, t) => 2 * lineSe(ITS_PLAIN.fit.covariance, t, false)), resid: resid(ITS_PLAIN), r: ITS_PLAIN.residualLag1 };
const BANDS = new Map<Adjust, number[]>(ADJUSTS.map((a) => [a, mainBand(a)]));
const ADJ_NAMES: Record<Adjust, string> = { brak: 'zwykły', r: 'z poprawką r', nw: `Newey–West (${HAC_LAG})` };
function intervalTable(sel: Adjust): OverlaySpec {
  const rows: Array<[Adjust, number, number, number]> = [['brak', SE, LO, HI], ['r', SEA, LOA, HIA], ['nw', NW, LON, HIN]];
  return {
    kind: 'table', id: 'przedzialy', placement: 'corner', title: 'Przedział 95% dla skoku',
    columns: ['błąd', 'mnożnik', 'granice'],
    rows: rows.map(([a, se, lo, hi]) => ({ header: ADJ_NAMES[a], cells: [{ text: f3(se) }, { text: f3(TM) }, { text: `${f2(lo)} … ${f2(hi)}`, strong: a === sel }] })),
  };
}

function lookOf(p: number): Look {
  const top = { ...LOOK0, preOp: 1, postOp: 1, extReveal: 1, bandOp: 1, rungOp: 1 };
  switch (p) {
    case 0: return LOOK0;
    case 1: return { ...LOOK0, meansOp: 1 };
    case 2: return { ...LOOK0, preOp: 1 };
    case 3: return { ...LOOK0, preOp: 1, extReveal: 1, bandOp: 1 };
    case 4: return top;
    case 5: case 6: return { ...top, residOp: 1 };
    default: return { ...top, histOp: 1, histCount: NP };
  }
}
const CAPTIONS = [
  'Kropki: dzienny średni czas klatki w Arenie (niebieskie przed buildem, pomarańczowe po). Szare pasy to weekendy.',
  'Poziome linie: średnia dni przed i średnia dni po wdrożeniu.',
  'Linia modelu w dniach przed wdrożeniem.',
  'Przerywana linia w kolorze akcentu: przedłużenie linii, czyli świat bez zmiany z modelu; wokół niego pas ±2 błędy linii.',
  'Odcinki w kolorze akcentu: efekt w każdym dniu po wdrożeniu (linia „po” − przedłużona linia).',
  'Na dole: reszty modelu dzień po dniu (obserwacja − linia).',
  'Tabela: trzy przedziały dla skoku. Przełącznik „poprawka” zmienia szerokość pasa.',
  `Na dole: skoki przy ${fmtInt(PLACEBO.dates.length)} fałszywych datach; kreska w kolorze akcentu to prawdziwy skok.`,
  'Wynik: skok z przedziałem po poprawce (pas na górze) i test fałszywej daty (na dole).',
];
const VIEWS = new Map<string, SceneSpec>();
function sceneFor(p: number, env: Env, look: Look = lookOf(p)): SceneSpec {
  const plain = (p === 2 || p === 5) && env.params.rytm === false;
  const adj: Adjust = p === 6 ? ((env.params.poprawka as Adjust) ?? 'brak') : p >= 8 ? 'r' : 'brak';
  const truth = p >= 3 && env.params.prawda === true ? 1 : 0;
  const d: ChartData = plain ? DATA_P : { ...DATA_R, bandHalf: BANDS.get(adj)! };
  const cap = CAPTIONS[Math.min(p, CAPTIONS.length - 1)] + (plain ? ' Model bez rytmu.' : '') + (truth ? ' Szara przerywana: prawda z generatora, tylko w symulacji.' : '');
  return chartScene(F_STEP, d, { ...look, truthOp: truth }, { overlay: p === 6 || p >= 8 ? intervalTable(adj) : null, caption: cap });
}
function view(s: State, env: Env): SceneSpec {
  const key = `${s.phase}/${String(env.params.rytm)}/${String(env.params.poprawka)}/${String(env.params.prawda)}`;
  let v = VIEWS.get(key);
  if (!v) { v = sceneFor(s.phase, env); VIEWS.set(key, v); }
  return v;
}
const setup = (_env: Env): State => ({ phase: 0, day: null });
const animated = (frame: (t: number, env: Env) => SceneSpec) => (prev: State, next: State, t: number, env: Env): SceneSpec =>
  (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : frame(t, env));

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const naiveF = (): LiveFormula => ({ result: term('po − przed', NAIVE, f2(NAIVE), 'naiwne'), expr: [term('średnia po', POST, f2(POST), 'po'), '−', term('średnia przed', PRE, f2(PRE), 'przed')] });
function lineF(rytm: boolean): LiveFormula {
  if (!rytm) return { result: term(`linia w dniu ${EX_DAY}`, PEX_VAL, f2(PEX_VAL), 'linia'), expr: [term('przesunięcie', PB0, f3(PB0)), '+', term('nachylenie (ms na dzień)', PSLOPE, par(PSLOPE, f4)), '×', term('dzień', EX_DAY, fmtInt(EX_DAY))] };
  const fx = FX[EX_DAY % WEEK];
  return {
    result: term(`linia w dniu ${EX_DAY} (${WEEKDAY_NAMES[EX_DAY % WEEK]})`, EX_VAL, f2(EX_VAL), 'linia'),
    expr: [term('przesunięcie', B0, f3(B0)), '+', term(`poprawka ${WEEKDAY_GEN[EX_DAY % WEEK]}`, fx, par(fx, f2)), '+', term('nachylenie (ms na dzień)', SLOPE, par(SLOPE, f4)), '×', term('dzień', EX_DAY, fmtInt(EX_DAY))],
  };
}
const cfF = (): LiveFormula => ({
  result: term(`przedłużona linia w dniu ${DEPLOY}`, CF35, f2(CF35), 'swiat'),
  expr: [term('przesunięcie', B0, f3(B0)), '+', term('nachylenie (ms na dzień)', SLOPE, par(SLOPE, f4)), '×', term('dzień', DEPLOY, fmtInt(DEPLOY))],
});
const avgF = (lvl: number, sc: number, avg: number, label: string): LiveFormula => ({
  result: term(label, avg, f2(avg), 'efekt'),
  expr: [term('skok poziomu', lvl, f2(lvl), 'skok'), '+', term('zmiana nachylenia (ms na dzień)', sc, par(sc, f4), 'nachylenie'), '×', term('średnia liczba dni od wdrożenia', MEAN_SINCE, fmtNum(MEAN_SINCE))],
});
/** Przykładowy dzień po wdrożeniu (losowany ziarnem): efekt w tym dniu z pokazanych liczb. */
const dayEffect = (day: number): number => rnd(LVL + SC * (day - DEPLOY), 2);
const dayText = (day: number | null): string => (day === null ? '' : `Na przykład w dniu ${day} (${fmtCount(day - DEPLOY, 'dzień', 'dni', 'dni')} od wdrożenia): ${f2(LVL)} + ${par(SC, f4)} × ${day - DEPLOY} = ${ms(dayEffect(day))}. `);
const meansF = (): LiveFormula => ({ result: term('średni efekt', rnd(POST - CF_POST, 2), f2(rnd(POST - CF_POST, 2)), 'efekt'), expr: [term('średnia obserwacji po', POST, f2(POST), 'po'), '−', term('średnia przedłużonej linii po', CF_POST, f2(CF_POST), 'swiat')] });
const boundF = (se: number, lo: number, label: string): LiveFormula => ({
  result: term(label, lo, f2(lo), 'przedzial'), expr: [term('skok', LVL, f2(LVL), 'skok'), '−', term('mnożnik', TM, f3(TM)), '×', term('błąd', se, f3(se))],
});
const adjF = (): LiveFormula => ({
  result: term('błąd poprawiony', SEA, f3(SEA), 'blad'), expr: [term('błąd zwykły', SE, f3(SE)), '×', term('√((1 + r) / (1 − r))', FACT, f3(FACT))],
  note: `√((1 + ${f2(R)}) / (1 − ${f2(R)})) = √(${f2(1 + R)} / ${f2(1 - R)}), czyli ${f3(FACT)}`,
});
const pF = (): LiveFormula => ({
  result: term('p testu fałszywej daty', P_VAL, fmtFixed(P_VAL, 3), 'p'),
  expr: ['(1 +', term('liczba fałszywych skoków co najmniej tak dużych', P_COUNT, fmtInt(P_COUNT)), ') / (1 +', term('liczba fałszywych dat', NP, fmtInt(NP)), ')'],
});

// ── predykcje ──
export const PREDICT_CF = '11.7-p-linia', PREDICT_WIDTH = '11.7-p-szerokosc';
const predictCf: PredictTask = {
  kind: 'predykcja', id: PREDICT_CF, title: 'przedłużona linia w dniu wdrożenia',
  prompt: `Linia z poprzedniego kroku: przesunięcie ${f3(B0)} ms, nachylenie ${f4(SLOPE)} ms na dzień, poniedziałek bez poprawki. **Ile ms pokazałaby przedłużona linia w poniedziałek, dniu ${DEPLOY}?**`,
  input: { type: 'number', min: 18, max: 22, step: 0.01, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Przedłużenie to ten sam wzór, tylko z dalszym numerem dnia.',
    'Poniedziałek nie ma poprawki dnia tygodnia: liczą się przesunięcie i nachylenie × dzień.',
    `${f3(B0)} − ${f4(-SLOPE)} × ${DEPLOY} = ${f2(CF35)} ms`,
  ],
  explanation: 'Przedłużona linia zna powolny spadek sprzed wdrożenia, więc w dniu wdrożenia leży niżej niż średnia okresu „przed”.',
  reveal: (answer) => {
    const g = Number(answer), verdict = cfVerdict(g);
    const comment = verdict === 'trafione'
      ? `Tak. Obserwacja w tym dniu to ${fmtFixed(OBSERVED[DEPLOY], 1)} ms, więc różnica od linii jest dużo większa niż zwykłe wahania.`
      : Math.abs(g - PRE_MEAN) <= Math.abs(g - CF_AT_DEPLOY)
        ? `${f2(PRE)} ms to średnia dni przed wdrożeniem. Ona nie zna spadku: przez ${fmtCount(DEPLOY, 'dzień', 'dni', 'dni')} linia traciła po ${f4(-SLOPE)} ms dziennie.`
        : `Policz wzór linii dla dnia ${DEPLOY}: przesunięcie plus nachylenie razy numer dnia.`;
    return { truthText: `${f2(CF_AT_DEPLOY)} ms`, verdict, comment };
  },
  samples: { correct: rnd(CF_AT_DEPLOY, 2), wrong: PRE },
};
const predictWidth: PredictTask = {
  kind: 'predykcja', id: PREDICT_WIDTH, title: 'przedział po uwzględnieniu podobnych dni',
  prompt: `Zwykły przedział 95% dla skoku sięga od ${f2(LO)} do ${f2(HI)} ms. Reszty sąsiednich dni są do siebie podobne. **Jaki będzie przedział, gdy to uwzględnimy?**`,
  input: { type: 'choice', options: [{ id: 'wezszy', text: 'węższy' }, { id: 'taki', text: 'taki sam' }, { id: 'szerszy', text: 'szerszy' }] },
  hints: ['Czy dwa podobne do siebie dni mówią tyle samo co dwa niezależne?', 'Zwykły błąd zakłada, że każdy dzień wnosi nową, niezależną informację.', 'Podobne dni niosą mniej informacji, więc błąd rośnie, a przedział się poszerza.'],
  explanation: 'Dni z pamięcią niosą mniej informacji niż tyle samo niezależnych dni, więc niepewność skoku jest większa.',
  reveal: (answer) => {
    const a = String(answer);
    const truthText = `szerszy: od ${f2(LOA)} do ${f2(HIA)} ms`;
    if (a === 'szerszy') return { truthText, verdict: 'trafione', comment: 'Tak. Środek, czyli sam skok, stoi w miejscu; rośnie tylko niepewność.' };
    if (a === 'taki') return { truthText, verdict: 'daleko', comment: `Program policzył zwykły błąd przy założeniu, że dni są niezależne. Tu nie są (r = ${f2(R)}), więc ten błąd jest za mały.` };
    return { truthText, verdict: 'daleko', comment: 'Podobieństwo dni nie dodaje informacji, tylko ją powtarza. Przedział nie może się od tego zwęzić.' };
  },
  samples: { correct: 'szerszy', wrong: 'taki' },
};

const steps: Array<Step<State>> = [
  {
    id: 'pytanie', title: 'Pytanie i stan wiedzy',
    what: `Kropki to dzienny średni czas klatki w Arenie: ${fmtCount(DEPLOY, 'dzień', 'dni', 'dni')} przed buildem ${BUILD} i ${fmtInt(N_POST)} po. Naiwne porównanie: po − przed = ${f2(POST)} − ${f2(PRE)} = ${f2(NAIVE)} ms. Lekcja 11.2 pokazała, że to za dużo, bo czas klatki powoli spadał także bez buildu.`,
    why: 'Problem już znamy: [[świat bez zmiany]] się porusza. Teraz zbudujemy z danych zastępstwo, które da liczbę z przedziałem.',
    formulas: () => [naiveF()],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'linia', title: 'Linia z okresu „przed”', controls: ['rytm'],
    what: (_s, env) => (env.params.rytm === false
      ? `Przełącznik „rytm w modelu” jest wyłączony: linia nie ma poprawek dni tygodnia. Wartość dnia = przesunięcie + nachylenie × dzień. Dla soboty, dnia ${EX_DAY}: ${f3(PB0)} + ${par(PSLOPE, f4)} × ${EX_DAY} = ${f2(PEX_VAL)} ms, a w danych było ${fmtFixed(OBSERVED[EX_DAY], 1)} ms. Linia bez ząbków biegnie środkiem między dniami roboczymi a weekendami.`
      : `Dopasowujemy jeden model do wszystkich ${fmtInt(DAYS)} dni i na razie patrzymy na jego część w dniach ${days(0, DEPLOY - 1)}. Wartość dnia = przesunięcie + poprawka dnia tygodnia + nachylenie × dzień. Wyszło: przesunięcie ${f3(B0)} ms (poniedziałek dnia 0), nachylenie ${f4(SLOPE)} ms na dzień, poprawki względem poniedziałku: ${WEEKDAY_SHORT.slice(1).map((n, i) => `${n} ${fmtSigned(FX[i + 1], 2)}`).join(', ')}. Na przykład sobota, dzień ${EX_DAY}: ${f3(B0)} + ${par(FX[5], f2)} + ${par(SLOPE, f4)} × ${EX_DAY} = ${f2(EX_VAL)} ms, a w danych było ${fmtFixed(OBSERVED[EX_DAY], 1)} ms.`),
    why: `Linia opisuje, jak metryka zachowywała się bez buildu: powolny spadek i ząbki weekendów ([[rytm tygodniowy]], lekcja 10.1). Model ma jeszcze dwa składniki, które pozwalają dniom po wdrożeniu odbiec od tej linii; pokaże je krok ${stepNo('skok')}.`,
    formulas: (_s, env) => [lineF(env.params.rytm !== false)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'przedluzenie', title: 'Przedłużenie: świat bez zmiany', predict: predictCf, controls: ['prawda'],
    what: `Tę samą linię, bez zmiany wzoru, przedłużamy w dni ${days(DEPLOY, LAST)}. W poniedziałek, dniu ${DEPLOY}: ${f3(B0)} + ${par(SLOPE, f4)} × ${DEPLOY} = ${f2(CF35)} ms, a obserwacja to ${fmtFixed(OBSERVED[DEPLOY], 1)} ms. Średnio w dniach ${days(DEPLOY, LAST)} przedłużona linia daje ${ms(CF_POST)}. Pas wokół niej to ±2 błędy linii; poszerza się, im dalej od dni, z których linię policzono.`,
    why: 'To [[świat bez zmiany]] zbudowany z danych, jak [[prognoza]] z lekcji 10.5: trzecie zastępstwo z tabeli w lekcji 11.2. Odtąd efekt dnia to obserwacja minus przedłużona linia.',
    formulas: () => [cfF()],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 2, lead: 'Przedłużona linia wjeżdża w okres „po”, a wokół niej rośnie pas.',
      frame: animated((t, env) => sceneFor(3, env, { ...lookOf(3), extReveal: ease(t) })),
    },
  },
  {
    id: 'skok', title: 'Skok i zmiana nachylenia', controls: ['prawda'],
    what: (s) => `Dorysowujemy linię modelu w dniach ${days(DEPLOY, LAST)}; ma własny poziom i własne nachylenie. Odcinki w kolorze akcentu to efekt w każdym dniu: linia „po” minus przedłużona linia. Tak działa [[przerwany szereg czasowy]] (interrupted time series). Model mierzy dwie rzeczy: [[skok poziomu]] (level change) ${ms(LVL)} w dniu wdrożenia i [[zmiana nachylenia]] (slope change) ${f4(SC)} ms na dzień. Efekt w dniu = skok + zmiana nachylenia × dni od wdrożenia. ${dayText(s.day)}Średnio w dniach ${days(DEPLOY, LAST)}: ${f2(LVL)} + (${f4(SC)}) × ${fmtNum(MEAN_SINCE)} = ${ms(AVG)}, bo dni od wdrożenia jest tam średnio ${fmtNum(MEAN_SINCE)}. To samo wychodzi ze średnich: ${f2(POST)} − ${f2(CF_POST)} = ${ms(rnd(POST - CF_POST, 2))}.`,
    why: 'Efekt bywa natychmiastowy (skok) albo narasta z dniami (nachylenie). Model mierzy oba osobno, więc widać, czy build tylko przesunął metrykę, czy zmienił też jej tempo.',
    formulas: () => [avgF(LVL, SC, AVG, 'średni efekt'), meansF()],
    apply: (s, env) => ({ ...s, phase: 4, day: env.rng(STREAM_DAY).int(DEPLOY + 1, LAST) }),
    animate: {
      duration: 1.5, lead: 'Dorysowujemy linię „po” i odcinki efektu.',
      frame: animated((t, env) => sceneFor(4, env, { ...lookOf(4), postOp: ease(phase(t, 0, 0.6)), rungOp: ease(phase(t, 0.4, 1)) })),
    },
  },
  {
    id: 'rytm', title: 'Dlaczego rytm w modelu', controls: ['rytm'],
    what: `Przełącznik „rytm w modelu” pokazuje obie wersje. Z rytmem: skok ${f2(LVL)}, zmiana nachylenia ${f4(SC)}, średni efekt ${ms(AVG)}. Bez rytmu: skok ${f2(PL)}, zmiana nachylenia ${fmtSigned(PSC, 4)}, średni efekt ${f2(PL)} + ${par(PSC, f4)} × ${fmtNum(MEAN_SINCE)} = ${ms(PAVG)}. Okres „po” kończy się w ${WEEKDAY_NAMES[LAST % WEEK] === 'niedziela' ? 'niedzielę' : 'weekend'}, więc linia bez rytmu „wierzy”, że po wdrożeniu metryka zaczęła rosnąć, a poniedziałkowy start wygląda na większy skok. Na dole słupki to [[reszta|reszty]] (residuals) obecnego modelu: obserwacja minus linia.`,
    why: `Rytm, którego nie ma w modelu, udaje zmianę nachylenia i przesuwa skok o ${ms(Math.abs(rnd(PL - LVL, 2)))}. Dlatego rytm zostaje w modelu do końca lekcji.`,
    formulas: () => [avgF(LVL, SC, AVG, 'średni efekt z rytmem'), avgF(PL, PSC, PAVG, 'średni efekt bez rytmu')],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'przedzial', title: 'Przedział i autokorelacja', predict: predictWidth, controls: ['poprawka'],
    what: `Zwykły [[przedział ufności]]: skok ± mnożnik × błąd, czyli od ${f2(LVL)} − ${f3(TM)} × ${f3(SE)} = ${f2(LO)} do ${f2(LVL)} + ${f3(TM)} × ${f3(SE)} = ${f2(HI)} ms. Mnożnik pochodzi z rozkładu t dla ${fmtInt(DF)} stopni swobody (${fmtInt(DAYS)} dni − ${fmtInt(K)} współczynników). Reszty sąsiednich dni są jednak podobne: [[autokorelacja]] reszt przy przesunięciu o jeden dzień wynosi r = ${f2(R)} (lekcja 10.2). Dlatego stosujemy [[poprawka na autokorelację|poprawkę na autokorelację]] (autocorrelation adjustment): błąd poprawiony = błąd zwykły × √((1 + r) / (1 − r)) = ${f3(SE)} × ${f3(FACT)} = ${f3(SEA)}. Przedział: od ${f2(LVL)} − ${f3(TM)} × ${f3(SEA)} = ${f2(LOA)} do ${f2(LVL)} + ${f3(TM)} × ${f3(SEA)} = ${f2(HIA)} ms. Programy mają gotową wersję: [[błędy Neweya–Westa]] (Newey–West (HAC) standard errors), które liczą podobieństwo reszt do ${fmtCountCase(HAC_LAG, 'dnia', 'dni')} wstecz: błąd ${f3(NW)}, przedział od ${f2(LON)} do ${f2(HIN)} ms. Przełącznik „poprawka” zmienia szerokość pasa na górze.`,
    why: `${fmtInt(DAYS)} dni z pamięcią niesie mniej informacji niż ${fmtInt(DAYS)} niezależnych dni ([[efektywna liczebność]]), więc przedział musi być szerszy. Sam skok, czyli środek przedziału, się nie zmienia.`,
    formulas: () => [boundF(SE, LO, 'dolna granica (zwykła)'), adjF(), boundF(SEA, LOA, 'dolna granica (po poprawce)')],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'falszywa', title: 'Test fałszywej daty',
    what: `[[test fałszywej daty|Test fałszywej daty]] (placebo-in-time test): ten sam model, tylko na dniach ${days(0, DEPLOY - 1)}, z udawaną zmianą w każdym dniu od ${DATES[0]} do ${DATES[NP - 1]}, razem ${fmtInt(NP)} dat. Fałszywe skoki wynoszą od ${f2(PMIN)} (dzień ${PMIN_DAY}) do ${fmtSigned(PMAX, 2)} (dzień ${PMAX_DAY}). Ich odchylenie standardowe (przez liczbę dat − 1) to ${f2(PLACEBO_SD)}: bliżej poprawionego błędu ${f3(SEA)} niż zwykłego ${f3(SE)}. ${P_COUNT === 0 ? `Żaden nie sięga ${f2(Math.abs(LVL))} co do wartości bezwzględnej` : `${fmtCount(P_COUNT, 'skok sięga', 'skoki sięgają', 'skoków sięga')} ${f2(Math.abs(LVL))} co do wartości bezwzględnej`}. [[wartość p|Wartość p]] testu = (1 + liczba fałszywych skoków co najmniej tak dużych) / (1 + liczba dat) = (1 + ${P_COUNT}) / (1 + ${NP}), czyli ${fmtFixed(P_VAL, 3)}.`,
    why: `Sprawdzamy metodę tam, gdzie znamy prawdę: w dniach ${days(0, DEPLOY - 1)} nic nie wdrożono. To wersja [[test a/a|testu A/A]] z lekcji 11.6 na tym samym szeregu.`,
    formulas: () => [pF()],
    apply: (s) => ({ ...s, phase: 7 }),
    animate: {
      duration: 4, lead: 'Przesuwamy udawaną datę zmiany po dniach okresu „przed” i zbieramy skoki.',
      frame: animated((t, env) => {
        const k = Math.min(NP, Math.floor(phase(t, 0.15, 0.95) * NP + 1e-9));
        const fade = ease(phase(t, 0, 0.15));
        return sceneFor(7, env, { ...lookOf(7), residOp: 1 - fade, histOp: fade, histCount: k, marker: t < 0.97 ? DATES[Math.min(NP - 1, k)] : null });
      }),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['prawda'],
    what: `Build ${BUILD} obniżył czas klatki skokowo o ok. ${fmtNum(Math.abs(LVL), 1)} ms: skok ${ms(LVL)}, przedział 95% po poprawce od ${f2(LOA)} do ${f2(HIA)} ms. Zmiana nachylenia ${f4(SC)} ms na dzień ma przedział od ${fmtSigned(SC_LO, 3)} do ${fmtSigned(SC_HI, 3)}, który obejmuje zero: wyraźnej zmiany tempa nie widać. Średnio w ${fmtCountCase(N_POST / WEEK, 'tygodniu', 'tygodniach')} po wdrożeniu: ${ms(AVG)}. ${P_COUNT === 0 ? 'Żadna' : fmtInt(P_COUNT)} z ${fmtInt(NP)} fałszywych dat nie dała takiego skoku (p = ${fmtFixed(P_VAL, 3)}).`,
    why: `Wniosek stoi na założeniu: bez buildu linia z rytmem biegłaby dalej i w dniu ${DEPLOY} nie stało się nic innego. Tego model nie sprawdza: zagrożenia wylicza lekcja 11.4, grupę porównawczą daje lekcja 11.8, a sprawdziany — lekcja 11.14.`,
    formulas: () => [boundF(SEA, LOA, 'dolna granica (po poprawce)'), avgF(LVL, SC, AVG, 'średni efekt')],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.7', title: `Ile dał build ${BUILD} — z przedziałem, a nie z wiarą?`, part: 11, level: 'rdzeń', requires: ['10.2', '11.2'], defaultSeed: DEFAULT_SEED_X,
  question: `Build ${BUILD} wszedł do Areny w poniedziałek, dnia ${DEPLOY}. Mamy ${fmtCount(DEPLOY, 'dzień', 'dni', 'dni')} średniego czasu klatki przed i ${fmtInt(N_POST)} po (ten sam szereg co w lekcji 11.2). Naiwne „po − przed” dało ${ms(NAIVE)}, a lekcja 11.2 pokazała, że to za dużo, bo czas klatki i tak powoli spadał. Ile wynosi skok wywołany buildem, z jakim przedziałem 95% — i czy ta metoda nie znajduje takich skoków także w dniach, w których nic nie wdrożono?`,
  params: [
    { id: 'rytm', label: 'rytm w modelu', kind: 'toggle', default: true, help: 'Poprawki dni tygodnia w linii.' },
    { id: 'poprawka', label: 'poprawka', kind: 'choice', default: 'brak', options: [{ value: 'brak', label: 'brak' }, { value: 'r', label: 'z r' }, { value: 'nw', label: `Newey–West (${HAC_LAG})` }] },
    { id: 'prawda', label: 'prawda z generatora', kind: 'toggle', default: false, help: 'Świat bez zmiany z symulacji (lekcja 11.2), tylko w symulacji.' },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
