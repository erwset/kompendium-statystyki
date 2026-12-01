/**
 * 14.25 — Metaanaliza: łączenie wielu testów i buildów (pogłębienie, scena płaska).
 * Kroki liczą na stałej tabeli sześciu testów (model.ts); z ziarna zależy tylko liczba z symulacji „szuflady” w kroku 7.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE, DEFAULT_SEED_X, DRAWER, FE_SHOWN, INFLATION, K, NEXT_BUILD, S_T1, SD_METRIC, SIG_IDX, SUB, TESTS, Z95,
  cap, drawerWorld, guessVerdict, powerAt, wordNom, wordLoc,
} from './model';
import {
  F_STEPS, f1, f2, f4, fI2, forestScene, fw, fe, pQ, qActors, range2, resultsTable, squareSizes, testsTable,
  type FBar, type FDiamond, type FRow, type Forest, type ResultRow,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface DrawerSummary { all: number; pub: number | null; count: number; total: number }
export interface State { phase: number; drawer: DrawerSummary }
export const PARAM_MODEL = 'model';
export const PREDICT_MEAN = '14.25-p-srednia';
export const PREDICT_NEXT = '14.25-p-nastepny';
export const STEP_ORDER = ['las', 'srednia', 'istotne', 'q', 'losowe', 'nastepny', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

const A = BASE, R = A.random, F = A.fixed, N_SIG = SIG_IDX.length;
const z95 = fmtNum(Z95), df = A.df;
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const byN = TESTS.map((_, i) => i).sort((a, b) => TESTS[b].n - TESTS[a].n);
const BIG = byN[0], SMALL = byN[K - 1], BIG2 = byN[1], WEAK = A.effects.indexOf(Math.min(...A.effects));
const testLabel = (i: number): string => `${TESTS[i].label} · ${fmtInt(TESTS[i].n)}`;
const labels = TESTS.map((t) => t.label);
const POWER = A.ses.map((se) => powerAt(F.est, se));
const SUM_POWER = POWER.reduce((a, b) => a + b, 0);
const SLOT = { fixed: K + 0.25, random: K + 1.15, pi: K + 2.05, ghost: K + 2.95 };
const gracze = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'gracz' : 'graczy'}`;

const setup = (env: Env): State => {
  const d = drawerWorld({}, env.rng(S_T1)); // ten sam strumień co pokaz pułapki 1
  return { phase: 0, drawer: { all: d.all, pub: d.pub, count: d.count, total: d.total } };
};

// ───────────────────────────── obrazy ─────────────────────────────
const PITCH = 1;
const sizeFlat = squareSizes(A.weights, PITCH, 0), sizeFixed = squareSizes(A.weights, PITCH, 1), sizeRe = squareSizes(A.reWeights, PITCH, 1);
const sizeOf = (i: number, m: number, r: number): number => sizeFlat[i] + (lerp(sizeFixed[i], sizeRe[i], r) - sizeFlat[i]) * m;
const modelOf = (env: Env): 'stały' | 'losowe' => (env.params[PARAM_MODEL] === 'stały' ? 'stały' : 'losowe');

interface Opts { m?: number; r?: number; dia?: number; re?: number; bar?: number; q?: { progress: number; fade: number } }
const CAPTIONS: Record<number, string> = {
  0: 'Pusty wykres: każdy wiersz będzie jednym buildem, oś pozioma to dodatkowe minuty gry (nowy system minus stary).',
  1: 'Niebieski kwadrat to efekt testu, wąsy to przedział 95%. Przerywana linia: brak efektu.',
  2: 'Wielkość kwadratu to waga testu. Pomarańczowy romb to efekt stały, jego szerokość to przedział 95%.',
  3: 'Romb leży daleko od zera, choć część wąsów obejmuje zero. Tabela: jak często taki test wykryłby efekt połączony.',
  4: 'Słupki to wkłady do Q. Przerywana kreska: tyle, ile dałby sam szum.',
  5: 'Romb efektów losowych jest szerszy. Wielkość kwadratów zależy od wybranego modelu.',
  6: 'Pomarańczowa belka na dole: gdzie może wypaść efekt następnego buildu.',
  7: 'Szary przerywany romb: wynik raportu z samych testów istotnych.',
};

function resultRows(ph: number): ResultRow[] {
  const rows: ResultRow[] = [{ header: 'efekt stały', text: f2(F.est), strong: true }, { header: 'przedział 95%', text: range2(F.lower, F.upper) }];
  if (ph >= 5) rows.push(
    { header: `Q (oczekiwane ${fmtInt(df)})`, text: `${f2(A.q)}, p = ${pQ(A.pQ)}` }, { header: 'I²', text: fI2(A.iSq) }, { header: 'τ (rozrzut prawdziwych efektów)', text: `${f2(A.tau)} min` },
    { header: 'efekty losowe', text: f2(R.est), strong: true }, { header: 'przedział 95%', text: range2(R.lower, R.upper) },
  );
  if (ph >= 6) rows.push({ header: `przedział dla builda ${NEXT_BUILD}`, text: range2(A.predLower, A.predUpper), strong: true });
  return rows;
}

function forestOf(ph: number, env: Env, o: Opts = {}): SceneSpec {
  const model = modelOf(env), m = o.m ?? (ph >= 2 ? 1 : 0), r = o.r ?? (ph >= 5 && model === 'losowe' ? 1 : 0);
  const rows: FRow[] = ph < 1 ? [] : TESTS.map((t, i) => ({
    key: t.id, slot: i, label: testLabel(i), effect: t.effect, lo: t.effect - Z95 * t.se, hi: t.effect + Z95 * t.se, size: sizeOf(i, m, r), color: 'blue',
    info: `${t.label}: ${fe(t.effect)} min (przedział ${range2(t.effect - Z95 * t.se, t.effect + Z95 * t.se)})`,
  }));
  const diamonds: FDiamond[] = [];
  const dFixed = o.dia ?? (ph >= 2 ? 1 : 0), dRe = o.re ?? (ph >= 5 ? 1 : 0), both = ph >= 5;
  if (dFixed > 0 || o.dia !== undefined) diamonds.push({ key: 'fixed', slot: SLOT.fixed, label: 'efekt stały', est: F.est, lo: F.lower, hi: F.upper, color: both && model === 'losowe' ? 'orangeSoft' : 'orange', appear: dFixed, tag: 'efekt-staly', valueText: f2(F.est), info: `efekt stały: ${f2(F.est)} min (przedział ${range2(F.lower, F.upper)})` });
  if (dRe > 0 || o.re !== undefined) diamonds.push({ key: 'random', slot: SLOT.random, label: 'efekty losowe', est: R.est, lo: R.lower, hi: R.upper, color: model === 'stały' ? 'orangeSoft' : 'orange', appear: dRe, tag: 'efekt-losowy', valueText: f2(R.est), info: `efekty losowe: ${f2(R.est)} min (przedział ${range2(R.lower, R.upper)})` });
  if (ph >= 7) diamonds.push({ key: 'ghost', slot: SLOT.ghost, label: 'tylko istotne', est: SUB.fixed.est, lo: SUB.fixed.lower, hi: SUB.fixed.upper, color: 'muted', dashed: true, valueText: f2(SUB.fixed.est), info: `tylko testy istotne: ${f2(SUB.fixed.est)} min (przedział ${range2(SUB.fixed.lower, SUB.fixed.upper)})` });
  const bAppear = o.bar ?? (ph >= 6 ? 1 : 0);
  const bar: FBar | undefined = bAppear > 0 || o.bar !== undefined ? { slot: SLOT.pi, label: 'następny build', est: R.est, lo: A.predLower, hi: A.predUpper, appear: bAppear, valueText: range2(A.predLower, A.predUpper), info: `przedział dla następnego testu: ${range2(A.predLower, A.predUpper)} min` } : undefined;
  const mode = ph === 1 ? 'dane' : ph === 2 ? 'wagi' : ph === 3 ? 'moc' : ph === 4 ? 'wklady' : 'losowe';
  const overlays = ph < 1 ? undefined : [testsTable(A, labels, mode, POWER), ...(ph >= 2 && ph !== 4 ? [resultsTable(resultRows(ph))] : [])];
  const f: Forest = {
    frame: F_STEPS, pitch: PITCH, rows, diamonds, bar, overlays, caption: CAPTIONS[ph],
    actors: o.q || ph === 4 ? qActors(F_STEPS, PITCH, A, SLOT.fixed, o.q?.progress ?? 1, o.q?.fade ?? 1) : undefined,
  };
  return forestScene(f);
}

const view = (s: State, env: Env): SceneSpec => forestOf(s.phase, env);

// ───────────────────────────── animacje ─────────────────────────────
const wrap = (build: (t: number) => SceneSpec) => (prev: State, next: State, t: number, env: Env): SceneSpec => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : build(t));
const frame2 = (prev: State, next: State, t: number, env: Env): SceneSpec => wrap((u) => forestOf(2, env, { m: ease(phase(u, 0, 0.6)), dia: ease(phase(u, 0.4, 1)) }))(prev, next, t, env);
const frame4 = (prev: State, next: State, t: number, env: Env): SceneSpec => wrap((u) => forestOf(4, env, { q: { progress: u, fade: 1 } }))(prev, next, t, env);
const frame5 = (prev: State, next: State, t: number, env: Env): SceneSpec => wrap((u) => {
  const e = ease(u);
  return forestOf(5, env, { r: modelOf(env) === 'losowe' ? e : 0, re: e, q: { progress: 1, fade: 1 - e } });
})(prev, next, t, env);
const frame6 = (prev: State, next: State, t: number, env: Env): SceneSpec => wrap((u) => forestOf(6, env, { bar: ease(u) }))(prev, next, t, env);

// ───────────────────────────── wzory ─────────────────────────────
const seFormula = (i: number): LiveFormula => ({
  result: term(`błąd testu z builda ${TESTS[i].id}`, SD_METRIC * Math.sqrt(2 / TESTS[i].n), f2(TESTS[i].se)),
  expr: [term('odchylenie metryki', SD_METRIC, fmtInt(SD_METRIC)), '×', 'pierwiastek z (', term('dwie grupy', 2, '2'), '/', term('graczy w grupie', TESTS[i].n, fmtInt(TESTS[i].n)), ')'],
});
const weightFormula = (i: number): LiveFormula => ({
  result: term(`waga testu z builda ${TESTS[i].id}`, A.weights[i], f2(A.weights[i]), 'wagi'),
  expr: [term('1', 1, '1'), '/', term(`błąd testu z builda ${TESTS[i].id} do kwadratu`, TESTS[i].se ** 2, `${f2(TESTS[i].se)}²`)],
});

// ───────────────────────────── predykcje ─────────────────────────────
const predictMean: PredictTask = {
  kind: 'predykcja', id: PREDICT_MEAN, title: 'połączony efekt kontra zwykła średnia',
  prompt: `Zwykła średnia ${wordLoc(K)} efektów to **${f2(A.mean)} min**, a każdy test liczy się w niej tak samo. Policzymy inaczej: test dokładniejszy ma większy głos niż mniej dokładny. **Ile wyniesie taki połączony efekt?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 2, step: 0.05, format: (v) => `${fmtFixed(v, 2)} min` },
  hints: [
    'Zastanów się, które testy są dokładniejsze (mają krótsze wąsy) i jakie efekty dały.',
    `Największe testy (${TESTS[BIG].label} i ${TESTS[BIG2].label}) dały efekty ${fe(TESTS[BIG].effect)} i ${fe(TESTS[BIG2].effect)} min, a najmniejszy (${TESTS[SMALL].label}) ${fe(TESTS[SMALL].effect)} min. Dokładniejszy test liczy się więcej.`,
    `waga testu = 1 / błąd²; efekt połączony = suma (waga × efekt) / suma wag = ${f2(A.sumWY)} / ${f2(A.sumW)} = ${f2(F.est)} min`,
  ],
  explanation: `Duże testy dały małe efekty i ważą razem więcej niż pozostałe, więc połączony efekt (${f2(F.est)} min) jest niższy niż zwykła średnia (${f2(A.mean)} min).`,
  reveal(answer) {
    const g = Number(answer), v = guessVerdict(g), truthText = `${f2(F.est)} min (zwykła średnia: ${f2(A.mean)} min)`;
    if (v === 'trafione') return { truthText, verdict: v, comment: `Tak. Dwa największe testy (${TESTS[BIG].label} i ${TESTS[BIG2].label}) dały małe efekty i ciągną wynik w dół.` };
    if (v === 'blisko') return { truthText, verdict: v, comment: `Dobry kierunek: połączony efekt jest niższy niż zwykła średnia. Dokładny rachunek daje ${f2(F.est)} min.` };
    if (Math.abs(g - A.mean) <= 0.03) return { truthText, verdict: v, comment: 'To zwykła średnia: w niej test z małą liczbą graczy liczy się tak samo jak ten z wieloma. Waga 1 / błąd² daje dokładniejszym testom większy głos.' };
    if (g > A.mean) return { truthText, verdict: v, comment: `Połączony efekt wychodzi niżej niż zwykła średnia (${f2(A.mean)}), a nie wyżej: duże testy dały małe efekty i ważą najwięcej.` };
    return { truthText, verdict: v, comment: `Rachunek wag daje ${f2(F.est)} min: suma (waga × efekt) / suma wag.` };
  },
  samples: { correct: Math.round(F.est * 20) / 20, wrong: 1.5 },
};
const NEXT_OPT = { ci: `od ${range2(R.lower, R.upper)}`, pi: `od ${range2(A.predLower, A.predUpper)}`, fe: `od ${range2(F.lower, F.upper)}` };
const predictNext: PredictTask = {
  kind: 'predykcja', id: PREDICT_NEXT, title: `efekt zmiany w buildzie ${NEXT_BUILD}`,
  prompt: `Planujemy test tej samej zmiany na buildzie ${NEXT_BUILD}. **W jakim zakresie, z 95% pewnością, leży prawdziwy efekt zmiany w buildzie ${NEXT_BUILD}?** Wybierz jeden z trzech zakresów.`,
  input: { type: 'choice', options: [{ id: 'ci', text: NEXT_OPT.ci }, { id: 'pi', text: NEXT_OPT.pi }, { id: 'fe', text: NEXT_OPT.fe }] },
  hints: [
    'Pytanie dotyczy jednego, następnego testu, a nie średniej ze wszystkich buildów.',
    'Na prawdziwy efekt jednego buildu składają się dwa źródła niepewności: niepewność samej średniej (błąd) i różnice prawdziwych efektów między buildami (τ).',
    `przedział = efekt ± t × pierwiastek z (τ² + błąd²) = ${f2(R.est)} ± ${f2(A.tCrit)} × pierwiastek z (${f2(A.tau2)} + ${f2(R.se)}²) = ${f2(A.predLower)} do ${f2(A.predUpper)}`,
  ],
  explanation: `Przedział średniej efektów losowych (${range2(R.lower, R.upper)}) mówi o średniej w rodzinie buildów. Pojedynczy build ma jeszcze własny rozrzut τ, więc jego przedział jest szerszy: od ${f2(A.predLower)} do ${f2(A.predUpper)}.`,
  reveal(answer) {
    const truthText = `od ${range2(A.predLower, A.predUpper)} (przedział dla następnego testu)`;
    if (answer === 'pi') return { truthText, verdict: 'trafione', comment: 'Tak. Doliczasz rozrzut prawdziwych efektów między buildami, więc zakres sięga poniżej zera: pojedynczy build może nie dać nic albo stracić.' };
    if (answer === 'ci') return { truthText, verdict: 'daleko', comment: `To przedział średniej w rodzinie buildów (od ${range2(R.lower, R.upper)}). Pojedynczy build ma własny prawdziwy efekt, rozrzucony wokół średniej o τ, więc jego zakres jest szerszy.` };
    return { truthText, verdict: 'daleko', comment: `To przedział efektu stałego, który zakłada jeden wspólny efekt we wszystkich buildach. Testy się różnią (I² = ${fI2(A.iSq)}), więc dla następnego buildu trzeba doliczyć rozrzut τ.` };
  },
  samples: { correct: 'pi', wrong: 'ci' },
};

// ───────────────────────────── kroki ─────────────────────────────
const bigPct = A.weightPct[BIG] + A.weightPct[BIG2];
const steps: Array<Step<State>> = [
  {
    id: 'las', title: 'Sześć wyników na wykresie lasu',
    what: `Z tabeli stawiamy ${wordNom(K)} testów jeden pod drugim. Każdy wiersz to build: kwadrat to efekt testu (dodatkowe minuty gry na gracza w tygodniu, nowy system minus stary), a wąsy to [[przedział ufności]] 95%. Przerywana linia oznacza brak efektu. `
      + `Taki wykres to [[wykres lasu]] (forest plot), a łączenie wyników wielu testów tej samej zmiany to [[metaanaliza]] (meta-analysis). Ten sam układ wierszy zobaczysz w lekcji 14.20, tam jako „las segmentów”. `
      + `${cap(wordNom(N_SIG))} przedziały nie obejmują zera, ${wordNom(K - N_SIG)} obejmują. Błąd testu to odchylenie metryki między graczami (${fmtInt(SD_METRIC)} min) × pierwiastek z (2 / graczy w grupie): `
      + `dla builda ${TESTS[SMALL].id} (${gracze(TESTS[SMALL].n)} w grupie) ${fmtInt(SD_METRIC)} × pierwiastek z (2 / ${fmtInt(TESTS[SMALL].n)}) = ${f2(TESTS[SMALL].se)}, a dla builda ${TESTS[BIG].id} (${gracze(TESTS[BIG].n)}) tylko ${f2(TESTS[BIG].se)}.`,
    why: `Zanim cokolwiek połączymy, patrzymy, jak różne są wyniki i jak różna jest ich precyzja: test z ${fmtInt(TESTS[BIG].n)} graczy w grupie ma wąsy ${krotnie(TESTS[SMALL].se / TESTS[BIG].se, 1)} krótsze niż test z ${fmtInt(TESTS[SMALL].n)}.`,
    formulas: () => [seFormula(SMALL), seFormula(BIG)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'srednia', title: 'Średnia ważona zamiast zwykłej', predict: predictMean,
    what: `Zwykła średnia efektów to ${f2(A.mean)} min i każdy test liczy się w niej tak samo. Dokładniejszym testom dajemy większy głos: [[średnia ważona odwrotnością wariancji]] (inverse-variance weighted mean, ogólnie [[średnia ważona]] z lekcji 1.13) liczy wagę testu jako 1 / błąd². `
      + `${cap(TESTS[BIG].label)}: 1 / ${f2(TESTS[BIG].se)}² = ${f2(A.weights[BIG])}, ${TESTS[SMALL].label}: 1 / ${f2(TESTS[SMALL].se)}² = ${f2(A.weights[SMALL])}. `
      + `Efekt łączny (nazywamy go efektem stałym, bo zakłada jeden wspólny efekt, do tego wrócimy w kroku ${stepNo('losowe')}) = suma (waga × efekt) / suma wag = ${f2(A.sumWY)} / ${f2(A.sumW)} = ${f2(F.est)} min. `
      + `Błąd = 1 / pierwiastek z (suma wag) = ${f2(F.se)}, a przedział: ${f2(F.est)} − ${z95} × ${f2(F.se)} = ${f2(F.lower)} i ${f2(F.est)} + ${z95} × ${f2(F.se)} = ${f2(F.upper)}.`,
    why: `Duże testy (${TESTS[BIG].label} i ${TESTS[BIG2].label}) dały małe efekty i ważą razem ${fw(bigPct)}. Mały test (${TESTS[SMALL].label}) z efektem ${fe(TESTS[SMALL].effect)} waży tylko ${fw(A.weightPct[SMALL])}, dlatego efekt łączny ${f2(F.est)} jest niższy niż zwykła średnia ${f2(A.mean)}.`,
    formulas: () => [
      weightFormula(BIG), weightFormula(SMALL),
      { result: term('efekt stały', F.est, f2(F.est), 'efekt-staly'), expr: [term('suma (waga × efekt)', A.sumWY, f2(A.sumWY)), '/', term('suma wag', A.sumW, f2(A.sumW))] },
      { result: term('błąd efektu stałego', F.se, f2(F.se)), expr: [term('1', 1, '1'), '/', 'pierwiastek z (', term('suma wag', A.sumW, f2(A.sumW)), ')'] },
      { result: term('dolny koniec przedziału', F.lower, f2(F.lower)), expr: [term('efekt stały', F.est, f2(F.est)), '−', term('mnożnik 95%', Z95, z95), '×', term('błąd efektu stałego', F.se, f2(F.se))] },
      { result: term('górny koniec przedziału', F.upper, f2(F.upper)), expr: [term('efekt stały', F.est, f2(F.est)), '+', term('mnożnik 95%', Z95, z95), '×', term('błąd efektu stałego', F.se, f2(F.se))] },
    ],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 2, lead: 'Kwadraty rosną albo maleją zgodnie z wagą, a pod nimi pojawia się romb efektu łącznego.', frame: frame2 },
  },
  {
    id: 'istotne', title: 'Trzy z sześciu nieistotne to nie sprzeczność',
    what: `Połączony przedział od ${f2(F.lower)} do ${f2(F.upper)} leży daleko od zera: z = efekt / błąd = ${f2(F.est)} / ${f2(F.se)} = ${f1(F.z)}. Pojedyncze testy były po prostu za małe, żeby wykryć efekt rzędu ${f2(F.est)} ([[moc testu]], lekcja 7.7). `
      + `${cap(TESTS[BIG2].label)} (błąd ${f2(TESTS[BIG2].se)}): oczekiwane z = ${f2(F.est)} / ${f2(TESTS[BIG2].se)} = ${f1(F.est / TESTS[BIG2].se)}, a do istotności trzeba ${z95}, więc przy tym efekcie wychodzi istotny w ${fmtPct(POWER[BIG2], 0)} przypadków. `
      + `${cap(TESTS[WEAK].label)} (błąd ${f2(TESTS[WEAK].se)}): ${f2(F.est)} / ${f2(TESTS[WEAK].se)} = ${f1(F.est / TESTS[WEAK].se)}, moc tylko ${fmtPct(POWER[WEAK], 0)}. `
      + `Suma mocy wszystkich testów to ${f1(SUM_POWER)}: tyle istotnych wyników przy prawdziwym efekcie ${f2(F.est)} dałby średnio zestaw takich ${wordLoc(K)} testów, a mamy ${N_SIG}. To nie jest nic dziwnego.`,
    why: 'Liczenie „ile testów jest istotnych” wyrzuca informację: test o dużym błędzie jest nieistotny nawet wtedy, gdy efekt jest prawdziwy. Łączenie zbiera ją ze wszystkich testów naraz.',
    formulas: () => [{ result: term('z efektu łącznego', F.z, f1(F.z)), expr: [term('efekt stały', F.est, f2(F.est)), '/', term('błąd efektu stałego', F.se, f2(F.se))] }],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'q', title: 'Czy testy mówią to samo? Q i I²',
    what: `Sprawdzamy, czy testy różnią się bardziej, niż wynika z samych błędów. Każdy test dostaje wkład = waga × (efekt testu − efekt stały)². Przykład, ${TESTS[WEAK].label}: ${fmtNum(TESTS[WEAK].effect, 1)} − ${f2(FE_SHOWN)} = ${fmtSigned(TESTS[WEAK].effect - FE_SHOWN, 2)}, więc ${f2(A.weights[WEAK])} × ${f4((TESTS[WEAK].effect - FE_SHOWN) ** 2)} = ${f2(A.contribs[WEAK])}. `
      + `[[Q Cochrana]] (Cochran's Q) to suma wkładów: ${A.contribs.map(f2).join(' + ')} = ${f2(A.q)}. `
      + `Gdyby wszystkie testy mierzyły ten sam efekt, Q wynosiłoby średnio ${fmtInt(df)} (liczba testów − 1; [[rozkład chi-kwadrat]] z ${fmtInt(df)} stopniami swobody, lekcja 3.16). Mamy ${f2(A.q)}, a szansa tak dużego Q przy spójnych testach to p = ${fmtP(A.pQ)}. `
      + `[[I²]] (I-squared) = (Q − ${fmtInt(df)}) / Q = ${f2(A.q - df)} / ${f2(A.q)} = ${fI2(A.iSq)}: około połowy widocznego rozrzutu to prawdziwe różnice między buildami, reszta to szum.`,
    why: 'To ta sama myśl co w lekcji 14.9: rozrzut widoczny = prawdziwy + losowy, tu policzona dla testów. Q porównuje rozrzut widoczny z tym, który dałby sam szum, a I² mówi, jaka jego część nie jest szumem.',
    formulas: () => [
      { result: term(`wkład builda ${TESTS[WEAK].id}`, A.contribs[WEAK], f2(A.contribs[WEAK]), 'wklady'), expr: [term('waga', A.weights[WEAK], f2(A.weights[WEAK])), '×', term('(efekt testu − efekt stały) do kwadratu', (TESTS[WEAK].effect - FE_SHOWN) ** 2, f4((TESTS[WEAK].effect - FE_SHOWN) ** 2))] },
      { result: term('Q', A.q, f2(A.q), 'wklady'), expr: A.contribs.flatMap((c, i) => (i === 0 ? [term(`wkład builda ${TESTS[i].id}`, c, f2(c))] : ['+', term(`wkład builda ${TESTS[i].id}`, c, f2(c))])) },
      { result: term('I²', A.iSq, fI2(A.iSq)), expr: ['(', term('Q', A.q, f2(A.q)), '−', term('(liczba testów − 1)', df, fmtInt(df)), ')', '/', term('Q', A.q, f2(A.q))] },
    ],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 2.4, lead: 'Przy każdym teście rośnie słupek jego wkładu do Q, a potem wkłady układają się w jedną sumę.', frame: frame4 },
  },
  {
    id: 'losowe', title: 'Efekt stały kontra efekty losowe', controls: [PARAM_MODEL],
    what: `Q i I² sugerują, że buildy mogą się naprawdę różnić: I² = ${fI2(A.iSq)}, choć sam test Q (p = ${fmtP(A.pQ)}) tego nie rozstrzyga. Dlatego założenie jednego wspólnego efektu jest ryzykowne. [[Model efektu stałego]] (fixed-effect model) zakłada, że wszystkie testy mierzą ten sam prawdziwy efekt, a różnią się tylko szumem. `
      + `[[Model efektów losowych]] (random-effects model) zakłada, że każdy build ma własny prawdziwy efekt, rozrzucony wokół średniej z odchyleniem τ (grecka litera tau). `
      + `Rozrzut prawdziwych efektów szacujemy z nadwyżki Q ponad oczekiwane: τ² = (Q − ${fmtInt(df)}) / (suma wag − suma kwadratów wag / suma wag) = ${f2(A.q - df)} / ${f2(A.scale)} = ${f2(A.tau2)}, czyli τ = ${f2(A.tau)} min. `
      + `Nowe wagi = 1 / (błąd² + τ²) są bardziej wyrównane: ${TESTS[BIG].label} spada z ${fw(A.weightPct[BIG])} do ${fw(A.rePct[BIG])}, a ${TESTS[SMALL].label} rośnie z ${fw(A.weightPct[SMALL])} do ${fw(A.rePct[SMALL])}. Wagi efektów losowych to ten sam rachunek co w ściąganiu do średniej z lekcji 14.9 ([[ściąganie do średniej]]). `
      + `Efekt łączny = suma (nowa waga × efekt) / suma nowych wag = ${f2(A.reSumWY)} / ${f2(A.reSumW)} = ${f2(R.est)} min, błąd ${f2(R.se)}, przedział od ${f2(R.lower)} do ${f2(R.upper)}. Przełącznik „model” pod sceną zmienia wielkość kwadratów: wagi stałe albo losowe.`,
    why: `Gdy buildy naprawdę się różnią, pytamy o średni efekt w rodzinie buildów, a nie o jeden wspólny efekt. Przedział musi doliczyć tę różnorodność, dlatego jest szerszy (od ${f2(R.lower)} do ${f2(R.upper)}) niż przy efekcie stałym (od ${f2(F.lower)} do ${f2(F.upper)}).`,
    formulas: () => [
      { result: term('rozrzut prawdziwych efektów (τ²)', A.tau2, f2(A.tau2)), expr: [term('nadwyżka Q ponad oczekiwane', A.q - df, f2(A.q - df)), '/', term('(suma wag − suma kwadratów wag / suma wag)', A.scale, f2(A.scale))] },
      { result: term('efekt losowy', R.est, f2(R.est), 'efekt-losowy'), expr: [term('suma (nowa waga × efekt)', A.reSumWY, f2(A.reSumWY)), '/', term('suma nowych wag', A.reSumW, f2(A.reSumW))] },
      { result: term('błąd efektu losowego', R.se, f2(R.se)), expr: [term('1', 1, '1'), '/', 'pierwiastek z (', term('suma nowych wag', A.reSumW, f2(A.reSumW)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 2, lead: 'Pojawia się romb efektów losowych, a kwadraty zmieniają wielkość zgodnie z wybranym modelem.', frame: frame5 },
  },
  {
    id: 'nastepny', title: 'Co da następny build', predict: predictNext,
    what: `Przedział efektu mówi o średniej w rodzinie buildów. Następny build ${NEXT_BUILD} ma własny prawdziwy efekt, rozrzucony wokół średniej (τ = ${f2(A.tau)} min), więc zakres tego efektu jest szerszy: [[przedział predykcji|przedział dla następnego testu]] (prediction interval, lekcja 6.14) = efekt ± t × pierwiastek z (τ² + błąd²). `
      + `Mnożnik t z ${fmtInt(K - 2)} stopniami swobody (liczba testów − 2) wynosi ${f2(A.tCrit)}. ${f2(R.est)} ± ${f2(A.tCrit)} × pierwiastek z (${f2(A.tau2)} + ${f2(R.se)}²) daje od ${f2(A.predLower)} do ${f2(A.predUpper)} min. `
      + `Ten przedział mówi o prawdziwym efekcie builda ${NEXT_BUILD}. Sam wynik testu na tym buildzie doda jeszcze własny szum pomiaru.`,
    why: `Średnia jest pewnie dodatnia (przedział efektu od ${f2(R.lower)}), ale pojedynczy build może dać zero albo stratę: dolny koniec ${f2(A.predLower)} leży poniżej zera. To argument za testowaniem każdego buildu, a nie przeciw zmianie.`,
    formulas: () => [
      { result: term('dolny koniec przedziału dla następnego testu', A.predLower, f2(A.predLower), 'przedzial-nastepny'), expr: [term('efekt losowy', R.est, f2(R.est)), '−', term('mnożnik t', A.tCrit, f2(A.tCrit)), '×', 'pierwiastek z (', term('τ²', A.tau2, f2(A.tau2)), '+', '(', term('błąd efektu losowego', R.se, f2(R.se)), ')²', ')'] },
      { result: term('górny koniec przedziału dla następnego testu', A.predUpper, f2(A.predUpper), 'przedzial-nastepny'), expr: [term('efekt losowy', R.est, f2(R.est)), '+', term('mnożnik t', A.tCrit, f2(A.tCrit)), '×', 'pierwiastek z (', term('τ²', A.tau2, f2(A.tau2)), '+', '(', term('błąd efektu losowego', R.se, f2(R.se)), ')²', ')'] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 1.6, lead: 'Pod rombem efektów losowych wysuwa się belka z przedziałem dla następnego buildu.', frame: frame6 },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const d = s.drawer, sim = d.pub === null
        ? `W symulacji szuflady z zakładki Pułapki (widok „symulacja szuflady”: ${fmtInt(DRAWER.studies)} testów, prawdziwy efekt ${f2(DRAWER.trueEffect)}) w tym losowaniu żaden test nie trafił do raportu.`
        : `W symulacji szuflady z zakładki Pułapki (widok „symulacja szuflady”: ${fmtInt(DRAWER.studies)} testów, prawdziwy efekt ${f2(DRAWER.trueEffect)}) w tym losowaniu wszystkie testy dały ${f2(d.all)}, a opublikowane ${f2(d.pub)} (do raportu trafiło ${fmtInt(d.count)} z ${fmtInt(d.total)}).`;
      return `Zmiana daje średnio **ok. ${f1(R.est)} minuty na gracza tygodniowo** (efekty losowe ${f2(R.est)}, przedział od ${f2(R.lower)} do ${f2(R.upper)}). Testy nie są w pełni spójne: I² = ${fI2(A.iSq)}, τ = ${f2(A.tau)} min, a Q leży na granicy (p = ${fmtP(A.pQ)}). `
        + `W następnym buildzie efekt może wynieść od ok. ${f1(A.predLower)} do ${f1(A.predUpper)} minuty. `
        + `Raport z samych ${wordLoc(N_SIG)} „udanych” testów podałby ${f2(SUB.fixed.est)} (przedział od ${f2(SUB.fixed.lower)} do ${f2(SUB.fixed.upper)}) i niespójność ${fI2(SUB.iSq)}: ${f2(SUB.fixed.est)} / ${f2(F.est)} = ${f2(INFLATION)}, czyli ${krotnie(INFLATION, 1)} więcej niż wynik ze wszystkich testów. To [[efekt szuflady]] (file-drawer effect). ${sim}`;
    },
    why: 'Metaanaliza daje jedną liczbę z niepewnością i mówi, czy ta jedna liczba w ogóle ma sens: tu ma, ale z zastrzeżeniem o różnicach między buildami.',
    formulas: () => [{ result: term('przesada raportu z samych istotnych', INFLATION, f2(INFLATION)), expr: [term('efekt z testów istotnych', SUB.fixed.est, f2(SUB.fixed.est)), '/', term('efekt stały ze wszystkich', F.est, f2(F.est))] }],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.25',
  title: `${cap(wordNom(K))} testów tej samej zmiany, ${wordNom(K)} różnych wyników. Ile ona naprawdę daje?`,
  part: 14, level: 'pogłębienie', requires: ['14.18', '14.9', '1.13'], defaultSeed: DEFAULT_SEED_X,
  question: `Nowy system dobierania meczów w Arenie testowano A/B na ${wordLoc(K)} kolejnych buildach (od builda ${TESTS[0].id} do builda ${TESTS[K - 1].id}). Metryka to dodatkowe minuty gry na gracza w tygodniu. `
    + `Wyniki wahają się od ${fmtSigned(Math.min(...A.effects), 1)} do ${fmtSigned(Math.max(...A.effects), 1)} minuty, ${wordNom(N_SIG)} testy wyszły „istotne”, a ${wordNom(K - N_SIG)} nie. `
    + `Zarząd pyta: **ile ta zmiana daje i czy daje to samo w każdym buildzie?** A jeśli w raporcie kwartalnym znalazły się tylko ${wordNom(N_SIG)} „udane” testy, to o ile ten raport przesadza z efektem?`,
  params: [{ id: PARAM_MODEL, label: 'model', help: 'Wielkość kwadratów: wagi efektu stałego (1 / błąd²) albo efektów losowych (1 / (błąd² + τ²)).', kind: 'choice', default: 'losowe', options: [{ value: 'stały', label: 'efekt stały' }, { value: 'losowe', label: 'efekty losowe' }] }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
