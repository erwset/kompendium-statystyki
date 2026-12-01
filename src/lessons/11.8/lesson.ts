import { ease, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE, DAYS_AFTER, DAYS_BEFORE, DEFAULT_SEED_X, EFFECT, EXTRA_TREND, RUNS, STREAM_DATA, STREAM_RUNS,
  analyze, drawWorld, rFactor, rnd, runMany, shownOf, truthOf, type Analysis, type Runs, type World,
} from './model';
import { CAM_OBLIQUE, CAM_SIDE, LOOK0, Z_B, domainOf, mixLook, table22, worldScene, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; w: World; a: Analysis; wx: World | null; ax: Analysis | null; ex: Runs | null; par: Runs | null }
const STEP_ORDER = ['naiwnie', 'hol', 'tabela', 'przeniesienie', 'zalozenie', 'rozjazd', 'przedzial', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
export const XCFG = { ...BASE, treatedExtraTrendPerDay: EXTRA_TREND };

// ── zapis liczb ──
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3), f4 = (x: number): string => fmtFixed(x, 4);
const ms = (x: number): string => `${f2(x)} ms`;
const par = (x: number): string => (x < 0 ? `(${f2(x)})` : f2(x));
const par4 = (x: number): string => (x < 0 ? `(${f4(x)})` : f4(x));
/** Wyniki offline (Python, 20 000 przebiegów) — kotwice dla liczb ze 100 przebiegów. */
export const OFFLINE_RUNS = { n: 20000, detect: 0.37, falseAlarm: 0.14, coverR: 0.93, coverPlain: 0.85 } as const;
const per100 = (x: number): string => fmtInt(Math.round(x * 100));
const T = truthOf(BASE), TS = shownOf(T), TX = truthOf(XCFG);
const CENTER = (DAYS_BEFORE + DAYS_AFTER) / 2;
const term = (label: string, value: number, text: string): FormulaTerm => ({ label, value, text });
const daysTxt = fmtCountCase(DAYS_BEFORE, 'dniu', 'dniach');

/** Przedział z pokazanych liczb: błąd zwykły (3 miejsca), r (2), mnożnik poprawki (3), błąd poprawiony (3). */
export function intervalShown(a: Analysis): { se: number; r: number; fact: number; seA: number; tm: number; lo: number; hi: number; did: number } {
  const did = shownOf(a).did, se = rnd(a.se, 3), r = rnd(a.r, 2), fact = rnd(rFactor(r), 3), seA = rnd(se * fact, 3), tm = rnd(a.tMult, 3);
  return { se, r, fact, seA, tm, did, lo: rnd(did - tm * seA, 2), hi: rnd(did + tm * seA, 2) };
}
/** Nachylenia z okresu przed (4 miejsca); nachylenie luki z pokazanych. */
export function slopesShown(a: Analysis): { as: number; hs: number; gs: number; lo: number; hi: number; alarm: boolean } {
  const as = rnd(a.arenaSlope, 4), hs = rnd(a.holSlope, 4);
  return { as, hs, gs: rnd(as - hs, 4), lo: rnd(a.slopeLo, 4), hi: rnd(a.slopeHi, 4), alarm: a.alarm };
}
const cfMeanAfter = (w: World): number => { let s = 0; for (let i = w.t0; i < w.n; i++) s += w.noChange[i]; return s / (w.n - w.t0); };

// ── wygląd faz ──
const ext = (env: Env): boolean => env.params.wlasny !== false;
const dataOf = (s: State, env: Env): { w: World; a: Analysis } => (s.phase === 6 && ext(env) && s.wx && s.ax ? { w: s.wx, a: s.ax } : { w: s.w, a: s.a });
const CAPTIONS = [
  'Przednia płaszczyzna: Arena (kropki przed wdrożeniem niebieskie, po pomarańczowe). Środkowa: Hol. Szare pasy to weekendy, pomarańczowy pas na podłodze to święto.',
  'Poziome kreski: średnia Areny w dniach przed i w dniach po wdrożeniu.',
  'Kreski na linii Holu: jego średnie przed i po, w tych samych dniach co w Arenie.',
  'Tabela: cztery średnie, zmiany w wierszach i luki Arena − Hol w ostatnim wierszu.',
  'Tylna płaszczyzna: przeniesiony Hol (przerywana w kolorze akcentu) jako świat bez zmiany Areny.',
  'Widok z boku: szczeble to luka Arena − Hol w każdym dniu; niebieskie przed wdrożeniem, pomarańczowe po. Kreski: średnia luka.',
  'Szczeble luki stoją między Areną a Holem. Przełącznik dokłada Arenie własny trend.',
  'Wynik z szeregów dziennych: ta sama tabela, przedział w tekście kroku.',
  'Odpowiedź: efekt z przedziałem i założenie, na którym stoi.',
];
function lookOf(p: number, s: State, env: Env, a: Analysis): Look {
  const truth = env.params.prawda === true ? 1 : 0;
  const table = p >= 3 ? table22(shownOf(a)) : null;
  const back = { ...LOOK0, cam: CAM_OBLIQUE, meansOp: 1, copyLift: 1, copyZ: Z_B, copyOp: 1, backMeansOp: 1, truthOp: truth, overlay: table };
  const cap = CAPTIONS[Math.min(p, CAPTIONS.length - 1)] + (p >= 4 && truth ? ' Przerywana szara: prawda z generatora, tylko w symulacji.' : '');
  if (p <= 3) return { ...LOOK0, meansOp: p >= 1 ? 1 : 0, overlay: table, caption: cap };
  if (p === 4) return { ...back, caption: cap };
  if (p === 5) return { ...back, cam: CAM_SIDE, seriesOp: 0, rungOp: 1, truthOp: 0, caption: cap };
  if (p === 6) return { ...back, rungOp: 1, caption: cap + (ext(env) && s.wx ? ' Teraz: Arena z własnym trendem.' : ` Teraz: dane z kroku ${stepNo('zalozenie')}.`) };
  return { ...back, caption: cap };
}
function sceneFor(s: State, env: Env, look?: Look, p = s.phase): SceneSpec {
  const { w, a } = dataOf(s, env);
  const sh = shownOf(a);
  return worldScene({ w, domain: domainOf(w.arena, w.hol, w.noChange), holiday: true, campaign: false }, look ?? lookOf(p, s, env, a), [`luka przed ${ms(sh.gb)}`, `luka po ${ms(sh.ga)}`]);
}
const view = (s: State, env: Env): SceneSpec => sceneFor(s, env);
const setup = (env: Env): State => {
  const w = drawWorld(env.rng(STREAM_DATA), BASE);
  return { phase: 0, w, a: analyze(w), wx: null, ax: null, ex: null, par: null };
};

// ── wzory ──
const naiveF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('zmiana Areny (po − przed)', h.tCh, f2(h.tCh)), expr: [term('średnia Areny po', h.ta, f2(h.ta)), '−', term('średnia Areny przed', h.tb, f2(h.tb))] }; };
const holF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('zmiana Holu (po − przed)', h.cCh, f2(h.cCh)), expr: [term('średnia Holu po', h.ca, f2(h.ca)), '−', term('średnia Holu przed', h.cb, f2(h.cb))] }; };
const didF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('różnica w różnicach', h.did, f2(h.did)), expr: [term('zmiana Areny', h.tCh, f2(h.tCh)), '−', term('zmiana Holu', h.cCh, par(h.cCh))] }; };
const gapF = (s: State, after: boolean): LiveFormula => {
  const h = shownOf(s.a);
  return after
    ? { result: term('luka po', h.ga, f2(h.ga)), expr: [term('Arena po', h.ta, f2(h.ta)), '−', term('Hol po', h.ca, f2(h.ca))] }
    : { result: term('luka przed', h.gb, f2(h.gb)), expr: [term('Arena przed', h.tb, f2(h.tb)), '−', term('Hol przed', h.cb, f2(h.cb))] };
};
const gapDidF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('efekt', h.did, f2(h.did)), expr: [term('luka po', h.ga, f2(h.ga)), '−', term('luka przed', h.gb, f2(h.gb))] }; };
const cfF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('Arena po bez cieni (według Holu)', h.cf, f2(h.cf)), expr: [term('średnia Areny przed', h.tb, f2(h.tb)), '+', term('zmiana Holu', h.cCh, par(h.cCh))] }; };
const slopeF = (a: Analysis): LiveFormula => {
  const q = slopesShown(a);
  return { result: term('nachylenie luki przed (ms na dzień)', q.gs, f4(q.gs)), expr: [term('nachylenie Areny przed', q.as, f4(q.as)), '−', term('nachylenie Holu przed', q.hs, par4(q.hs))], note: `przedział 95%: od ${f4(q.lo)} do ${f4(q.hi)} ms na dzień` };
};
const biasF = (): LiveFormula => ({
  result: term('oczekiwany wynik przy rozjeździe', rnd(TX.did, 2), f2(rnd(TX.did, 2))),
  expr: [term('prawdziwy efekt', EFFECT, f2(EFFECT)), '+', term('własny trend Areny (ms na dzień)', EXTRA_TREND, par(EXTRA_TREND)), '×', term('odstęp środków okresów (dni)', CENTER, fmtInt(CENTER))],
});
const seF = (a: Analysis): LiveFormula => { const q = intervalShown(a); return { result: term('błąd poprawiony', q.seA, f3(q.seA)), expr: [term('błąd zwykły', q.se, f3(q.se)), '×', term('√((1 + r) / (1 − r))', q.fact, f3(q.fact))], note: q.r > 0 ? `r = ${f2(q.r)}: √((1 + ${f2(q.r)}) / (1 − ${f2(q.r)})), czyli ${f3(q.fact)}` : `r = ${f2(q.r)} nie jest dodatnie, więc poprawka nic nie zmienia` }; };
const boundF = (a: Analysis, upper: boolean): LiveFormula => {
  const q = intervalShown(a);
  return { result: term(upper ? 'górna granica' : 'dolna granica', upper ? q.hi : q.lo, f2(upper ? q.hi : q.lo)), expr: [term('efekt', q.did, f2(q.did)), upper ? '+' : '−', term('mnożnik', q.tm, f3(q.tm)), '×', term('błąd poprawiony', q.seA, f3(q.seA))] };
};

const splitF = (s: State): LiveFormula => { const h = shownOf(s.a); return { result: term('zmiana Areny', h.tCh, f2(h.tCh)), expr: [term('efekt cieni', h.did, f2(h.did)), '+', term('zmiana Holu', h.cCh, par(h.cCh))] }; };

// ── predykcje ──
export const PREDICT_CF = '11.8-p-swiat', PREDICT_CHECK = '11.8-p-sprawdzian';
const SAMPLE = shownOf(analyze(drawWorld(makeEnv(DEFAULT_SEED_X, {}).rng(STREAM_DATA), BASE)));
export function cfVerdict(g: number, cf: number, before: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - cf);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g - before) < d) return 'daleko';   // „średnia przed” — nazwana pomyłka
  return d <= 0.3 ? 'blisko' : 'daleko';
}
const predictCf: PredictTask = {
  kind: 'predykcja', id: PREDICT_CF, title: 'Arena bez cieni według Holu',
  prompt: 'Tabela pokazuje cztery średnie. **Ile wynosiłaby średnia Areny po wdrożeniu bez cieni**, jeśli przyjąć, że Arena zmieniłaby się tak jak Hol?',
  input: { type: 'number', min: 17, max: 22, step: 0.01, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: ['Zacznij od tego, gdzie Arena była przed wdrożeniem.', 'Hol pokazuje, o ile wszystko zmieniło się „i tak”. Ta zmiana stoi w tabeli w wierszu Holu.', 'Arena po bez cieni = średnia Areny przed + zmiana Holu (z tabeli).'],
  explanation: 'Świat bez zmiany Areny po wdrożeniu = jej średnia przed + zmiana Holu w tych samych dniach.',
  reveal: (answer, state) => {
    const h = shownOf((state as State).a), g = Number(answer), v = cfVerdict(g, h.cf, h.tb);
    const comment = v === 'trafione' ? 'Dobrze: Arena przed plus to, co Hol pokazał „i tak”.'
      : Math.abs(g - h.tb) < Math.abs(g - h.cf) ? 'To (prawie) średnia Areny przed wdrożeniem. Ona zakłada, że bez cieni nic by się nie zmieniło, a Hol pokazuje, że zmieniło się sporo.'
        : 'Dodaj do średniej Areny przed zmianę Holu: tyle Arena zmieniłaby się bez cieni.';
    return { truthText: `${f2(h.tb)} + ${par(h.cCh)} = ${ms(h.cf)}`, verdict: v, comment };
  },
  samples: { correct: SAMPLE.cf, wrong: SAMPLE.tb },
};
const predictCheck: PredictTask = {
  kind: 'predykcja', id: PREDICT_CHECK, title: 'Czy sprawdzian wykryje rozjazd',
  prompt: `Arena dostaje własny trend ${fmtNum(EXTRA_TREND, 2)} ms na dzień. Powtarzamy całe porównanie ${fmtInt(RUNS)} razy z nowym szumem. **W ilu przebiegach na ${fmtInt(RUNS)} sprawdzian z kroku ${stepNo('zalozenie')} wykryje ten rozjazd?**`,
  input: { type: 'choice', options: [{ id: 'zawsze', text: 'prawie zawsze' }, { id: 'trzeci', text: 'mniej więcej w co trzecim' }, { id: 'nigdy', text: 'prawie nigdy' }] },
  hints: [`Pomyśl, jak szeroki był przedział nachylenia luki w kroku ${stepNo('zalozenie')}.`, `Porównaj rozjazd ${fmtNum(EXTRA_TREND, 2)} ms na dzień z połową szerokości tego przedziału.`, 'Połowa szerokości przedziału jest większa niż rozjazd, więc przedział wokół prawdziwego nachylenia często sięga zera: wykrycie zdarza się w mniejszości przebiegów.'],
  explanation: 'Rozjazd mniejszy niż szerokość przedziału sprawdzian wykrywa tylko czasem — mniej więcej w co trzecim przebiegu.',
  reveal: (answer, state) => {
    const k = (state as State).ex?.alarm ?? 0;
    const ok = answer === 'trzeci';
    const tail = k >= 20 && k <= 50 ? '' : ` W tym losowaniu wyszło ${fmtInt(k)}; przy wielu powtórzeniach odsetek jest bliski jednej trzeciej.`;
    return {
      truthText: `wykrył w ${fmtInt(k)} ze ${fmtInt(RUNS)} przebiegów`, verdict: ok ? 'trafione' : 'daleko',
      comment: (ok ? `Tak: przy ${fmtCountCase(DAYS_BEFORE, 'zaszumionym dniu', 'zaszumionych dniach')} taki rozjazd zwykle chowa się w przedziale.` : answer === 'zawsze'
        ? 'Kusi, bo rozjazd naprawdę jest. Ale przedział nachylenia jest szerszy niż sam rozjazd, więc zwykle obejmuje zero.'
        : 'Rozjazd jest mały, ale nie zerowy: część przebiegów go wychwytuje.') + tail,
    };
  },
  samples: { correct: 'trzeci', wrong: 'zawsze' },
};

// ── kroki ──
const animated = (frame: (prev: State, next: State, t: number, env: Env) => SceneSpec) => (prev: State, next: State, t: number, env: Env): SceneSpec =>
  (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : frame(prev, next, t, env));

const steps: Array<Step<State>> = [
  {
    id: 'naiwnie', title: 'Naiwnie: przed i po w Arenie',
    what: (s) => { const h = shownOf(s.a); return `Liczymy średni czas klatki Areny w ${daysTxt} przed wdrożeniem i w ${daysTxt} po. W tym losowaniu: ${f2(h.ta)} − ${f2(h.tb)} = ${f2(h.tCh)} ms. Oczekiwane z generatora: ${f2(TS.ta)} − ${f2(TS.tb)} = ${f2(TS.tCh)} ms. To jest naiwne przed/po.`; },
    why: `Z lekcji 11.2 i 11.4 wiemy, że w tej liczbie siedzi też to, co działo się „i tak”: [[trend]] (porządki w zasobach całej Stacji) i [[zdarzenie współbieżne]] (długi weekend tuż po wdrożeniu). W kroku ${stepNo('hol')} oddzielimy je strefą, która cieni nie dostała.`,
    formulas: (s) => [naiveF(s)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'hol', title: 'Hol pokazuje „i tak”',
    what: (s) => {
      const h = shownOf(s.a);
      return `Hol nic nie dostał, a jego średnia też się zmieniła: ${f2(h.ca)} − ${f2(h.cb)} = ${f2(h.cCh)} ms. Odejmujemy tę zmianę od zmiany Areny. To [[różnica w różnicach]] (difference-in-differences): efekt = (zmiana w grupie ze zmianą) − (zmiana w grupie bez zmiany) = ${f2(h.tCh)} − ${par(h.cCh)}, czyli ${ms(h.did)}. Oczekiwane z generatora: ${f2(TS.tCh)} − ${par(TS.cCh)}, czyli ${ms(TS.did)}.`;
    },
    why: 'Hol jest tu [[grupa porównawcza|grupą porównawczą]]: te same dni, te same porządki w zasobach, to samo święto. Jego zmiana jest szacunkiem tego, o ile Arena zmieniłaby się bez cieni.',
    formulas: (s) => [holF(s), didF(s)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'tabela', title: 'To samo z drugiej strony: tabela 2 × 2',
    what: (s) => {
      const h = shownOf(s.a);
      return `Czytamy tabelę w kolumnach. Luka (gap) to Arena − Hol w tym samym okresie: luka przed = ${f2(h.tb)} − ${f2(h.cb)} = ${f2(h.gb)} ms, luka po = ${f2(h.ta)} − ${f2(h.ca)} = ${f2(h.ga)} ms. Efekt = luka po − luka przed = ${f2(h.ga)} − ${f2(h.gb)} = ${f2(h.did)} ms, ta sama liczba co w kroku ${stepNo('hol')}.`;
    },
    why: `Różnica w różnicach mierzy, o ile zmieniła się luka między strefami. Poziomy mogą być zupełnie różne (w generatorze ${fmtNum(BASE.treatedLevel!, 1)} wobec ${fmtNum(BASE.controlLevel!, 1)} ms); liczy się tylko, czy bez cieni luka stałaby w miejscu.`,
    formulas: (s) => [gapF(s, false), gapF(s, true), gapDidF(s)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'przeniesienie', title: 'Hol jako świat bez zmiany', predict: predictCf, controls: ['prawda'],
    what: (s) => {
      const h = shownOf(s.a);
      return `Kopiujemy linię Holu, podnosimy ją o lukę sprzed wdrożenia (${ms(h.gb)}) i przenosimy na płaszczyznę tylną. Po wdrożeniu ta linia mówi, gdzie byłaby Arena bez cieni: średnio ${f2(h.tb)} + ${par(h.cCh)} = ${f2(h.cf)} ms. Święto i trend są w tej linii, cieni nie ma. Arena po minus ta linia: ${f2(h.ta)} − ${f2(h.cf)} = ${f2(h.did)} ms. Przełącznik „prawda z generatora” pokazuje [[świat bez zmiany]] z symulacji: jego średnia po wdrożeniu to ${ms(rnd(cfMeanAfter(s.w), 2))}.`;
    },
    why: 'To zastępstwo nr 4 z mapy z lekcji 11.2: inna strefa w tych samych dniach. Dobre jest tylko wtedy, gdy Hol zmienia się tak, jak zmieniałaby się Arena bez cieni.',
    formulas: (s) => [cfF(s)],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 3, lead: 'Kopia linii Holu podnosi się o lukę sprzed wdrożenia i odjeżdża na tylną płaszczyznę.',
      frame: animated((prev, next, t, env) => {
        const a = lookOf(3, prev, env, prev.a), b = lookOf(4, next, env, next.a);
        const cam = ease(phase(t, 0, 0.4)), lift = ease(phase(t, 0.3, 0.65)), move = ease(phase(t, 0.65, 1));
        const look: Look = { ...mixLook(a, b, cam), copyOp: Math.min(1, cam * 2), copyLift: lift, copyZ: move * b.copyZ, backMeansOp: move, truthOp: b.truthOp * move, overlay: b.overlay, caption: b.caption };
        return sceneFor(next, env, look);
      }),
    },
  },
  {
    id: 'zalozenie', title: 'Założenie: luka stałaby w miejscu',
    what: (s) => {
      const h = shownOf(s.a), q = slopesShown(s.a);
      return `Patrzymy z boku: oś czasu znika, zostają szczeble, czyli luka Arena − Hol w każdym dniu. Szczeble przed mają średnio ${ms(h.gb)}, po ${ms(h.ga)}; różnica ich wysokości to efekt. Na tym stoi [[założenie równoległych trendów]] (parallel trends assumption): bez zmiany luka między grupami byłaby po wdrożeniu taka sama jak przed. Sprawdzian na okresie przed: nachylenie luki przed = nachylenie Areny przed − nachylenie Holu przed = ${f4(q.as)} − ${par4(q.hs)} = ${f4(q.gs)} ms na dzień, przedział 95% od ${f4(q.lo)} do ${f4(q.hi)}. ${q.alarm ? 'Przedział nie obejmuje zera: w tym losowaniu luka przed wdrożeniem wyraźnie się zmienia.' : 'Przedział obejmuje zero: okres przed nie pokazuje rozjazdu.'}`;
    },
    why: 'Założenia nie da się sprawdzić po wdrożeniu: tam nie ma świata bez zmiany. Można tylko obejrzeć, czy przed wdrożeniem luka stała w miejscu.',
    formulas: (s) => [slopeF(s.a)],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.5, lead: 'Kamera obraca się bokiem: dni nakładają się na siebie, zostają szczeble luki.',
      frame: animated((prev, next, t, env) => {
        const look = mixLook(lookOf(4, prev, env, prev.a), lookOf(5, next, env, next.a), ease(t));
        return sceneFor(next, env, { ...look, seriesOp: 1 - ease(phase(t, 0, 0.4)), rungOp: ease(phase(t, 0.6, 1)) });
      }),
    },
  },
  {
    id: 'rozjazd', title: 'Kiedy założenie pęka', predict: predictCheck, controls: ['wlasny'],
    what: (s, env) => {
      const ex = s.ex!, pr = s.par!, ax = s.ax!, q = slopesShown(ax);
      const intro = ext(env)
        ? `Dokładamy Arenie własny [[trend]] ${fmtNum(EXTRA_TREND, 2)} ms na dzień (szum zostaje ten sam). Luka przed maleje teraz o ${fmtNum(-EXTRA_TREND, 2)} ms dziennie szybciej niż bez tego trendu, a różnica w różnicach bierze ten rozjazd za efekt: oczekiwane ${f2(EFFECT)} + ${par(EXTRA_TREND)} × ${fmtInt(CENTER)} = ${f2(rnd(TX.did, 2))} ms, w tym losowaniu ${ms(shownOf(ax).did)}.`
        : `Przełącznik jest wyłączony: scena pokazuje dane z kroku ${stepNo('zalozenie')}. Po włączeniu Arena dostaje własny trend ${fmtNum(EXTRA_TREND, 2)} ms na dzień, a różnica w różnicach zmienia się na ${ms(shownOf(ax).did)}.`;
      return `${intro} Sprawdzian na tych danych: nachylenie luki ${f4(q.gs)} ms na dzień, przedział od ${f4(q.lo)} do ${f4(q.hi)}, czyli ${q.alarm ? 'alarm' : 'bez alarmu'}. W ${fmtInt(RUNS)} przebiegach z takim rozjazdem sprawdzian wykrył go ${fmtCount(ex.alarm, 'raz', 'razy', 'razy')} (offline, w ${fmtInt(OFFLINE_RUNS.n)} przebiegach: ok. ${per100(OFFLINE_RUNS.detect)} na 100). Bez rozjazdu alarmował ${fmtCount(pr.alarm, 'raz', 'razy', 'razy')} na ${fmtInt(RUNS)} (offline ok. ${per100(OFFLINE_RUNS.falseAlarm)} na 100, częściej niż obiecane 5, bo szum ma pamięć).`;
    },
    why: `„Nie widzę rozjazdu” przy ${fmtCountCase(DAYS_BEFORE, 'zaszumionym dniu', 'zaszumionych dniach')} to słaby dowód równoległości. Grupę porównawczą wybiera się tak, żeby z natury miała te same przyczyny zmian: ten sam sprzęt, ten sam ruch, te same porządki w zasobach.`,
    formulas: (s) => [biasF(), slopeF(s.ax!)],
    apply: (s, env) => {
      const wx = drawWorld(env.rng(STREAM_DATA), XCFG), r = env.rng(STREAM_RUNS);
      return { ...s, phase: 6, wx, ax: analyze(wx), ex: runMany(XCFG, false, r), par: runMany(BASE, false, r) };
    },
  },
  {
    id: 'przedzial', title: 'Przedział',
    what: (s) => {
      const h = shownOf(s.a), q = intervalShown(s.a);
      return `To samo z szeregów dziennych. Luka dnia = Arena − Hol tego dnia; efekt = średnia luki po − średnia luki przed = ${f2(h.ga)} − ${f2(h.gb)} = ${f2(h.did)} ms, ta sama liczba co z czterech średnich. Błąd z luki: zwykły ${f3(q.se)} ms. Reszty luki mają autokorelację r = ${f2(q.r)}, więc z [[poprawka na autokorelację|poprawką na autokorelację]] z lekcji 11.7 błąd wynosi ${f3(q.seA)} ms. Przedział 95%: od ${f2(q.lo)} do ${f2(q.hi)} ms. W ${fmtInt(RUNS)} przebiegach bez rozjazdu (krok ${stepNo('rozjazd')}) taki przedział objął prawdziwy efekt ${fmtCount(s.par!.cover, 'raz', 'razy', 'razy')} (offline ok. ${per100(OFFLINE_RUNS.coverR)} na 100; zwykły przedział bez poprawki ok. ${per100(OFFLINE_RUNS.coverPlain)}).`;
    },
    why: 'Różnica w różnicach to też szacunek. Do szumu Areny dochodzi szum Holu, więc przedział mówi, jak daleko od prawdy może być wynik jednego porównania.',
    formulas: (s) => [seF(s.a), boundF(s.a, false), boundF(s.a, true)],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const h = shownOf(s.a), q = intervalShown(s.a), sl = slopesShown(s.a);
      return `Arena zmieniła się o ${ms(h.tCh)}. Cienie zrobiły z tego według różnicy w różnicach ${ms(h.did)} (95%: od ${f2(q.lo)} do ${f2(q.hi)}). ${ms(h.cCh)} to zmiana, którą Hol pokazuje bez żadnych cieni: porządki w zasobach i święto. Wynik stoi na założeniu, że bez cieni luka Arena − Hol zostałaby na ${ms(h.gb)}. ${sl.alarm ? 'Okres przed temu przeczy (przedział nachylenia luki nie obejmuje zera), więc w tym losowaniu wynik trzeba czytać ostrożnie.' : 'Okres przed temu nie przeczy, ale słabo to potwierdza.'} Metoda nie usuwa też niczego, co dotknęło tylko Arenę (pułapka 1).`;
    },
    formulas: (s) => [splitF(s)],
    why: 'Każda metoda z części 11 kończy się zdaniem o swoim założeniu. Tu: Hol musi zmieniać się tak, jak zmieniałaby się Arena bez cieni.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.8', title: `Arena przyspieszyła o ${fmtNum(-T.tChange, 1)} ms — a o ile przyspieszył Hol, który nic nie dostał?`, part: 11, level: 'rdzeń', requires: ['11.2'], defaultSeed: DEFAULT_SEED_X,
  question: (s) => {
    const h = shownOf(s.a);
    return `Nowy system cieni włączono w poniedziałek tylko w Arenie. ${fmtCount(DAYS_BEFORE / 7, 'tydzień', 'tygodnie', 'tygodni')} przed: średni czas klatki ${ms(h.tb)}; tyle samo tygodni po: ${ms(h.ta)}. W tych samych tygodniach Hol, którego zmiana nie objęła, przeszedł z ${f2(h.cb)} do ${ms(h.ca)} (porządki w zasobach całej Stacji, długi weekend tuż po wdrożeniu). Ile ze zmiany Areny zrobiły cienie i co musi być prawdą, żeby Hol był uczciwym punktem odniesienia?`;
  },
  params: [
    { id: 'prawda', label: 'Prawda z generatora', help: 'Świat bez zmiany Areny z symulacji (w prawdziwych danych go nie ma).', kind: 'toggle', default: false },
    { id: 'wlasny', label: `Arena ma własny trend ${fmtNum(EXTRA_TREND, 2)} ms/dzień`, kind: 'toggle', default: true },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
