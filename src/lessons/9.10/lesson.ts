/**
 * Lekcja 9.10 „Ile obiektów zmieści scena, żeby 95% sesji miało klatkę poniżej 25 ms?” (Regresja kwantylowa).
 *
 * Jeden zbiór: 400 sesji Galerii (STREAM_DATA). Kroki: 1 prosta średniej i zapas, 2 p95 w koszykach (predykcja),
 * 3 strata kwantylowa dla poziomej linii (suwak poziomu), 4 prosta p95 (suwaki + „zjedź na dno”), 5 wachlarz p5 / mediana / p95,
 * 6 odpowiedź budżetowa. Obrazy i liczby do pokazania: scene.ts (zaokrąglenia), model.ts (obliczenia).
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A0, B0, BAND_Z, BINS, BUDGET, DEFAULT_SEED_910, EPS, FUNNEL, N, SLOPE_RANGE_OFFLINE, STREAM_DATA, TAIL_N, TAU, TAU_LOW, TAU_MID, TRUTH_MED, TRUTH_OBJECTS, TRUTH_P5, TRUTH_P95,
  X_ASK, X_MAX, aboveInBins, binStats, drawSessions, fitAll, flatBottom, gaps, guessVerdict, lineAt, placeOf, stepNo,
  type BinStat, type Fits, type Gaps, type LineFit, type Sessions,
} from './model';
import { f1, f2, ms1, plotScene, r1, r2, table, yMaxOf, type PlotLine, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0…6). */
  phase: number;
  data: Sessions;
  fits: Fits;
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const setup = (env: Env): State => { const data = drawSessions(env.rng(STREAM_DATA), N); return { phase: 0, data, fits: fitAll(data) }; };

// ───────────── ustawienia z suwaków ─────────────

export const LEVEL0 = 20;
const levelOf = (env: Env): number => Number(env.params.poziom ?? LEVEL0);
const manualOf = (env: Env): LineFit => ({ a: Number(env.params.przesuniecie ?? A0), b: Number(env.params.nachylenie ?? B0) });
const dnoOn = (env: Env): boolean => env.params.dno === true;
const fineLine = (s: State, env: Env): LineFit => (dnoOn(env) ? s.fits.p95 : manualOf(env));
const aboveOf = (d: Sessions, l: LineFit): number[] => d.y.flatMap((y, i) => (y - lineAt(l, d.x[i]) > EPS ? [i] : []));

// ───────────── liczby do pokazania ─────────────

const binName = (b: BinStat): string => `${fmtInt(b.lo * 100)}–${fmtInt(b.hi * 100)}`;
const pct = (k: number): string => fmtPct(k / N, 2);
const objectsK = fmtInt(X_ASK * 100);
/** Strata kwantylowa z pokazanych sum odstępów (w tej samej kolejności działań co zapis w tekście). */
function lossShown(g: Gaps): number { return r1(0.95 * r1(g.sumAbove) + 0.05 * r1(g.sumBelow)); }
/** Linia do pokazania: przesunięcie z jednym miejscem, nachylenie z dwoma. */
const shown = (l: LineFit): LineFit => ({ a: r1(l.a), b: r2(l.b) });
/** „8,24 setki” (ułamek dziesiętny: dopełniacz liczby pojedynczej) i „824 obiekty” z odmianą. */
const setki = (x: number): string => `${f2(x)} setki`;
const obiekty = (n: number): string => fmtCount(n, 'obiekt', 'obiekty', 'obiektów');
const lineText = (l: LineFit): string => `${f1(l.a)} + ${f2(l.b)} × x`;
/** Czas klatki przy x setkach obiektów z pokazanej linii. */
const atShown = (l: LineFit, x: number): number => r1(shown(l).a + shown(l).b * x);

function lossFormula(g: Gaps): LiveFormula {
  const A = r1(g.sumAbove), B = r1(g.sumBelow);
  return { result: term('strata kwantylowa', lossShown(g), f1(lossShown(g)), 'strata'),
    expr: [term('waga nad linią', 0.95, '0,95'), '×', term('suma odstępów nad linią', A, f1(A), 'nad-linia'), '+', term('waga pod linią', 0.05, '0,05'), '×', term('suma odstępów pod linią', B, f1(B), 'sesje')],
    note: 'Odstęp to różnica czasu klatki sesji i linii w ms.' };
}
function atFormula(label: string, l: LineFit, x: number, tag: string): LiveFormula {
  const c = shown(l);
  return { result: term(label, atShown(l, x), f1(atShown(l, x)), tag),
    expr: [term('przesunięcie', c.a, f1(c.a), tag), '+', term('nachylenie', c.b, f2(c.b), tag), '×', term('obiekty (setki)', x, fmtInt(x), 'sesje')] };
}

// ───────────── obraz ─────────────

const CAPTIONS: Record<number, string> = {
  0: 'Za chwilę: sesje Galerii. Kreska: budżet.',
  1: 'Każda kulka to jedna sesja. Cienka linia to prosta średniej.',
  2: 'Kwadraty: p95 w czterech koszykach (pasy na przemian). Cienka linia: prosta średniej.',
  4: 'Pomarańczowa linia: bieżąca. Obwódki: sesje nad nią.',
  5: 'Trzy linie: p5, mediana i p95 (coraz grubsze). Cienka linia: prosta średniej.',
};

function view(s: State, env: Env, grow = 1): SceneSpec {
  const p = s.phase, d = s.data, f = s.fits, yMax = yMaxOf(d.y);
  const meanLine = (label: boolean): PlotLine => ({ key: 'srednia', a: f.mean.a, b: f.mean.b, color: 'orangeSoft', width: 2, tag: 'srednia', ...(label ? { label: 'prosta średniej' } : {}) });
  const orangeLine = (l: LineFit, label: string, width = 4): PlotLine => ({ key: 'linia', a: l.a, b: l.b, color: 'orange', width, tag: 'linia', label });
  if (p === 0) return plotScene({ s: null, yMax, caption: CAPTIONS[0] });
  if (p === 1) {
    const m = atShown(f.mean, X_ASK), gap = r1(BUDGET - m);
    return plotScene({ s: d, yMax, grow, lines: [meanLine(true)], caption: CAPTIONS[1], overlays: [table('tabela', `Prosta średniej przy ${objectsK} obiektach`, ['wartość'], [
      { name: 'średni czas klatki', cells: [ms1(m)], tag: 'srednia', strong: true }, { name: 'budżet', cells: [`${fmtInt(BUDGET)} ms`], tag: 'budzet' }, { name: 'zapas', cells: [ms1(gap)] }])] });
  }
  if (p === 2) {
    const bs = binStats(d);
    return plotScene({ s: d, yMax, lines: [meanLine(false)], bins: { stats: bs, grow }, caption: CAPTIONS[2],
      overlays: [table('tabela', 'Czas klatki w koszykach [ms]', ['sesji', 'średnia', 'p95'], bs.map((b) => ({ name: `${binName(b)} obiektów`, cells: [fmtInt(b.n), f1(b.mean), f1(b.p95)], tag: 'p95-koszyka' })))] });
  }
  if (p === 3) {
    const level = levelOf(env), g = gaps(d, level, 0), k = g.above, best = flatBottom(d.y, TAU), gb = gaps(d, best.level, 0);
    return plotScene({ s: d, yMax, lines: [meanLine(false), orangeLine({ a: level, b: 0 }, 'poziom linii')], rings: aboveOf(d, { a: level, b: 0 }),
      caption: 'Pozioma linia z suwaka. Obwódki: sesje nad nią.',
      overlays: [table('tabela', 'Pozioma linia', ['wartość'], [
        { name: 'poziom linii', cells: [ms1(level)], tag: 'linia' }, { name: 'nad linią', cells: [`${fmtInt(k)} z ${fmtInt(N)} (${pct(k)})`], tag: 'nad-linia' },
        { name: 'strata kwantylowa', cells: [f1(lossShown(g))], tag: 'strata', strong: true }, { name: 'najmniejsza strata', cells: [f1(lossShown(gb))] }])] });
  }
  if (p === 4) {
    const l = fineLine(s, env), g = gaps(d, l.a, l.b), fit = s.fits.p95, gf = gaps(d, fit.a, fit.b);
    return plotScene({ s: d, yMax, lines: [meanLine(false), orangeLine(l, dnoOn(env) ? 'regresja kwantylowa' : 'Twoja linia')], rings: aboveOf(d, l), caption: CAPTIONS[4],
      overlays: [table('tabela', 'Linia z suwaków', ['wartość'], [
        { name: 'linia', cells: [lineText(l)], tag: 'linia' }, { name: 'nad linią', cells: [`${fmtInt(g.above)} z ${fmtInt(N)} (${pct(g.above)})`], tag: 'nad-linia' },
        { name: 'strata kwantylowa', cells: [f1(lossShown(g))], tag: 'strata', strong: true }, { name: 'najmniejsza strata', cells: [f1(lossShown(gf))] }])] });
  }
  if (p === 5) {
    const rows: Row[] = [{ name: 'p5', cells: [f2(f.p5.b)], tag: 'linia' }, { name: 'mediana', cells: [f2(f.med.b)], tag: 'linia' }, { name: 'p95', cells: [f2(f.p95.b)], tag: 'linia', strong: true }, { name: 'prosta średniej', cells: [f2(f.mean.b)], tag: 'srednia' }];
    return plotScene({ s: d, yMax, lines: [meanLine(false), { ...orangeLine(f.p5, 'p5', 2.5), key: 'p5' }, { ...orangeLine(f.med, 'mediana', 3.5), key: 'med' }, { ...orangeLine(f.p95, 'p95', 5), key: 'p95' }], caption: CAPTIONS[5],
      overlays: [table('tabela', 'Nachylenie [ms na 100 obiektów]', ['wartość'], rows)] });
  }
  const c = shown(f.p95), xs = answerOf(f), xm = meanAnswerOf(f);
  return plotScene({ s: d, yMax, lines: [meanLine(true), orangeLine(f.p95, 'p95')], drop: xs.setek >= 0 && xs.setek <= 11 ? { x: xs.setek, label: `ok. ${fmtInt(xs.objects)} obiektów` } : null,
    caption: 'Pomarańczowa linia p95 dochodzi do budżetu przy zaznaczonej liczbie obiektów.',
    overlays: [table('tabela', 'Granica przy budżecie', ['obiekty'], [{ name: `prosta p95 (${f1(c.a)} + ${f2(c.b)} × x)`, cells: [fmtInt(xs.objects)], tag: 'wynik', strong: true },
      { name: 'prosta średniej', cells: [fmtInt(xm.objects)], tag: 'srednia' }])] });
}

/** Odpowiedź budżetowa z pokazanych liczb: zapas = budżet − przesunięcie, setki = zapas / nachylenie, obiekty = setki × 100. */
function answerOf(f: Fits): { gap: number; setek: number; objects: number } {
  const c = shown(f.p95), gap = r1(BUDGET - c.a), setek = r2(gap / c.b);
  return { gap, setek, objects: Math.round(setek * 100) };
}
function meanAnswerOf(f: Fits): { gap: number; setek: number; objects: number } {
  const c = shown(f.mean), gap = r1(BUDGET - c.a), setek = r2(gap / c.b);
  return { gap, setek, objects: Math.round(setek * 100) };
}

// ───────────── predykcja kroku 2 ─────────────

export const PREDICT_P95 = '9.10-p-p95-koszyka';
const SD_ASK = FUNNEL * X_ASK, MEAN_ASK = A0 + B0 * X_ASK, CALC_ASK = r1(MEAN_ASK + BAND_Z * SD_ASK);
const SAMPLE_BIN = binStats(drawSessions(makeEnv(DEFAULT_SEED_910, {}).rng(STREAM_DATA), N))[BINS.length - 2];
const predictP95: PredictTask = {
  kind: 'predykcja', id: PREDICT_P95, title: 'p95 przy największych scenach',
  prompt: `Oś obiektów dzielimy na koszyki po ${fmtInt((BINS[1] - BINS[0]) * 100)} obiektów. **Ile wyniesie p95 czasu klatki w koszyku ${binName({ lo: BINS[BINS.length - 2], hi: BINS[BINS.length - 1] } as BinStat)} obiektów?** To czas, poniżej którego mieści się 95% sesji z tego koszyka. Ustaw suwak.`,
  input: { type: 'slider', min: 10, max: 40, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'p95 dotyczy wolnych sesji, nie przeciętnych. Przy dużych scenach wolne sesje oddalają się od średniej najmocniej.',
    `Przy ${objectsK} obiektach średnia to ok. ${fmtInt(MEAN_ASK)} ms (krok ${stepNo('srednia')}), a odchylenie szumu wynosi ${fmtNum(FUNNEL, 1)} × ${fmtInt(X_ASK)} = ${fmtNum(SD_ASK, 1)} ms.`,
    `W rozkładzie normalnym 95% wyników leży poniżej średniej plus ${fmtNum(BAND_Z, 3)} odchylenia: ${fmtInt(MEAN_ASK)} + ${fmtNum(BAND_Z, 3)} × ${fmtNum(SD_ASK, 1)} = ${f1(CALC_ASK)} ms.`,
  ],
  explanation: `p95 leży ponad średnią o około 1,6 odchylenia szumu (mnożnik ${fmtNum(BAND_Z, 3)}), a przy dużych scenach to odchylenie jest największe.`,
  reveal: (answer, state) => {
    const b = binStats((state as State).data)[BINS.length - 2], g = Number(answer), p95 = r1(b.p95), m = r1(b.mean), verdict = guessVerdict(g, p95, m, CALC_ASK);
    const anchor = `Rachunek bez losowania: ${fmtInt(MEAN_ASK)} + ${fmtNum(BAND_Z, 3)} × ${fmtNum(SD_ASK, 1)} = ${f1(CALC_ASK)} ms; w tym losowaniu p95 koszyka wyszło ${ms1(p95)}, a średnia ${ms1(m)}.`;
    const mistaken = Math.abs(g - (m + 2.5)) < Math.min(Math.abs(g - p95), Math.abs(g - CALC_ASK));
    const comment = mistaken ? `Kusi „średnia plus parę ms”. Ale p95 leży około 1,6 odchylenia nad średnią, a przy dużej scenie jedno odchylenie to kilka ms. ${anchor}`
      : verdict === 'trafione' ? `Tak: p95 to średnia plus około 1,6 odchylenia szumu (mnożnik ${fmtNum(BAND_Z, 3)}). ${anchor}` : `p95 to średnia plus około 1,6 odchylenia szumu (mnożnik ${fmtNum(BAND_Z, 3)}), a przy dużych scenach odchylenie jest największe. ${anchor}`;
    return { truthText: `${ms1(p95)} (w tym losowaniu; z rachunku ${ms1(CALC_ASK)})`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_BIN.p95 * 2) / 2, wrong: Math.round(SAMPLE_BIN.mean) },
};

// ───────────── kroki ─────────────

const steps: Array<Step<State>> = [
  {
    id: 'srednia', title: 'Prosta średniej nie odpowiada na pytanie',
    what: (s) => {
      const c = shown(s.fits.mean), m = atShown(s.fits.mean, X_ASK), gap = r1(BUDGET - m);
      return `Każda kulka to jedna z ${fmtInt(N)} sesji w Galerii: w poziomie liczba obiektów w kadrze (w setkach), w pionie czas klatki. Im więcej obiektów, tym wyżej kulki i tym szerzej się rozchodzą. Cienka linia to [[prosta regresji]] z lekcji 9.1, czyli prosta średniej: czas klatki = [[przesunięcie]] + [[nachylenie]] × obiekty (setki). W tym losowaniu przy ${objectsK} obiektach: ${f1(c.a)} + ${f2(c.b)} × ${fmtInt(X_ASK)} = ${f1(m)} ms. Budżet to ${fmtInt(BUDGET)} ms, więc zapas wygląda na ${fmtInt(BUDGET)} − ${f1(m)} = ${f1(gap)} ms. Bez losowania (prawda generatora) prosta średniej to ${f1(A0)} + ${f2(B0)} × x.`;
    },
    why: `Budżet dotyczy wolnych sesji (p95), a prosta mówi o przeciętnej. W kroku ${stepNo('koszyki')} zajrzymy do ogona w koszykach.`,
    formulas: (s) => {
      const m = atShown(s.fits.mean, X_ASK);
      return [atFormula('średni czas klatki', s.fits.mean, X_ASK, 'srednia'),
        { result: term('zapas do budżetu', r1(BUDGET - m), f1(r1(BUDGET - m)), 'budzet'), expr: [term('budżet', BUDGET, fmtInt(BUDGET), 'budzet'), '−', term('średni czas klatki', m, f1(m), 'srednia')] }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.5, lead: 'Losujemy sesje Galerii i kładziemy je na wykresie.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view(next, env, ease(t))) },
  },
  {
    id: 'koszyki', title: 'P95 w koszykach', predict: predictP95,
    what: (s) => {
      const bs = binStats(s.data), last = bs[bs.length - 1], first = bs[0], lp = r1(last.p95), lm = r1(last.mean);
      const dl = r1(lp - lm), df = r1(r1(first.p95) - r1(first.mean)), place = placeOf(last.n, 95);
      return `Dzielimy oś na ${fmtInt(bs.length)} koszyki po ${fmtInt((BINS[1] - BINS[0]) * 100)} obiektów i w każdym liczymy [[percentyl]] 95 (p95): czas klatki, poniżej którego mieści się 95% sesji koszyka. To kwadraty na scenie. W koszyku ${binName(last)} obiektów jest ${fmtCount(last.n, 'sesja', 'sesje', 'sesji')}, więc p95 stoi na miejscu 1 + (${fmtInt(last.n)} − 1) × 0,95 = ${fmtNum(place, 2)} w kolejności od najkrótszej klatki (miejsce = 1 + (liczba sesji − 1) × numer percentyla / 100) (między dwiema sąsiednimi sesjami wartość się interpoluje). Wychodzi ${ms1(lp)} przy średniej ${ms1(lm)}. Różnica p95 − średnia to ${f1(df)} ms w koszyku ${binName(first)} obiektów i ${f1(dl)} ms w koszyku ${binName(last)} obiektów.`;
    },
    why: `p95 rośnie szybciej niż średnia: im większa scena, tym bardziej sesje się rozjeżdżają (rozrzut ma kształt lejka). Prosta średniej tego nie widzi. W kroku ${stepNo('strata')} zobaczymy, że percentyl też da się dopasować jak linię.`,
    formulas: (s) => {
      const last = binStats(s.data)[BINS.length - 2], place = placeOf(last.n, 95), lp = r1(last.p95), lm = r1(last.mean);
      return [{ result: term(`miejsce p95 w koszyku ${binName(last)}`, place, fmtNum(place, 2), 'p95-koszyka'),
        expr: [term('1', 1, '1'), '+ (', term('liczba sesji', last.n, fmtInt(last.n), 'koszyk'), '−', term('1', 1, '1'), ') ×', term('numer percentyla / 100', 0.95, '0,95')] },
      { result: term('p95 nad średnią', r1(lp - lm), f1(r1(lp - lm)), 'p95-koszyka'), expr: [term('p95 koszyka', lp, f1(lp), 'p95-koszyka'), '−', term('średnia koszyka', lm, f1(lm), 'koszyk')] }];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.5, lead: 'Dzielimy oś na koszyki i liczymy w każdym p95.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view(next, env, ease(t))) },
  },
  {
    id: 'strata', title: 'Percentyl jako dno straty', controls: ['poziom'],
    what: (s, env) => {
      const d = s.data, level = levelOf(env), g = gaps(d, level, 0), k = g.above, below = N - k, A = r1(g.sumAbove), B = r1(g.sumBelow);
      const gain = r2(0.95 * k), cost = r2(0.05 * below), best = flatBottom(d.y, TAU);
      const verdict = k > TAIL_N ? `${fmtNum(gain, 2)} > ${fmtNum(cost, 2)}: opłaca się linię podnosić.` : k < TAIL_N ? `${fmtNum(gain, 2)} < ${fmtNum(cost, 2)}: opłaca się linię obniżać.` : `${fmtNum(gain, 2)} = ${fmtNum(cost, 2)}: to dno, w żadną stronę nie warto.`;
      return `Zaczynamy od najprostszej „prostej”: poziomej linii na wysokości ${ms1(level)} (suwak „poziom linii”). Jak ocenić, czy to dobry p95? Liczymy [[strata kwantylowa|stratę kwantylową]] (quantile loss) dla [[kwantyl|kwantyla]] ${fmtNum(TAU, 2)}: strata = 0,95 × suma odstępów sesji nad linią + 0,05 × suma odstępów sesji pod linią (odstęp to różnica czasu klatki sesji i linii w ms). Teraz nad linią leży ${fmtInt(k)} z ${fmtInt(N)} sesji, a ich odstępy dają ${f1(A)} ms. Pod linią ${verbFor(below, 'leży', 'leżą', 'leży')} ${fmtCount(below, 'sesja', 'sesje', 'sesji')} z odstępami ${f1(B)} ms: strata = 0,95 × ${f1(A)} + 0,05 × ${f1(B)} = ${f1(lossShown(g))}.\n\nPodnieśmy linię o tak mały krok, że żadna sesja nie przechodzi na drugą stronę, i policzmy zmianę na każdą milisekundę takiego ruchu. Sesje nad linią zbliżają się do niej (jest ich ${fmtInt(k)}), więc strata maleje o 0,95 × ${fmtInt(k)} = ${fmtNum(gain, 2)}. Sesje pod linią oddalają się (jest ich ${fmtInt(below)}), więc strata rośnie o 0,05 × ${fmtInt(below)} = ${fmtNum(cost, 2)}. ${verdict}\n\nNa dnie jest równowaga: przy ${fmtInt(TAIL_N)} sesjach nad linią zysk 0,95 × ${fmtInt(TAIL_N)} = ${fmtNum(0.95 * TAIL_N, 0)} równa się kosztowi 0,05 × ${fmtInt(N - TAIL_N)} = ${fmtNum(0.05 * (N - TAIL_N), 0)}. Tu dno to cały odcinek: każdy poziom między ${fmtInt(best.k)}. a ${fmtInt(best.k + 1)}. sesją w kolejności od najkrótszej klatki, czyli od ${f2(best.lo)} do ${f2(best.hi)} ms, jest równie dobry. [[percentyl|Percentyl]] z lekcji 1.2 (p95 wszystkich sesji: ${f2(best.level)} ms) leży na tym odcinku. Dla kwantyla 0,5 strata to połowa sumy wszystkich odstępów, a dno to [[mediana]]; odstępów bez kwadratu zapowiadała lekcja 9.1.`;
    },
    why: `Percentyl to też „najlepsza linia”, tylko odstęp liczy się nierówno: nad linią jest 19 razy droższy niż pod nią (0,95 / 0,05 = 19). Dlatego linia ustawia się tak, że nad nią zostaje 5% sesji. W kroku ${stepNo('prosta')} linia dostanie nachylenie.`,
    formulas: (s, env) => {
      const g = gaps(s.data, levelOf(env), 0), k = g.above, below = N - k;
      return [lossFormula(g),
        { result: term('spadek straty (podniesienie o 1 ms)', r2(0.95 * k), fmtNum(r2(0.95 * k), 2), 'strata'), expr: [term('waga nad linią', 0.95, '0,95'), '×', term('sesje nad linią', k, fmtInt(k), 'nad-linia')] },
        { result: term('wzrost straty (podniesienie o 1 ms)', r2(0.05 * below), fmtNum(r2(0.05 * below), 2), 'strata'), expr: [term('waga pod linią', 0.05, '0,05'), '×', term('sesje pod linią', below, fmtInt(below), 'sesje')] }];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'prosta', title: 'Prosta p95', controls: ['przesuniecie', 'nachylenie', 'dno'],
    what: (s) => {
      const f = s.fits.p95, c = shown(f), g = gaps(s.data, f.a, f.b), ab = aboveInBins(s.data, f.a, f.b);
      return `Teraz linia ma [[nachylenie]]: czas klatki = [[przesunięcie]] + nachylenie × obiekty (setki), a strata liczy się tak samo jak w kroku ${stepNo('strata')}. Suwaki „przesunięcie” i „nachylenie” ruszają linię; włącz „zjedź na dno”, a program znajdzie linię o najmniejszej stracie. To [[regresja kwantylowa]] (quantile regression): prosta o najmniejszej stracie kwantylowej. W tym losowaniu dno to ${lineText(c)}, strata ${f1(lossShown(g))}, a nad linią leży ${fmtInt(g.above)} z ${fmtInt(N)} sesji (${pct(g.above)}), czyli nie więcej niż ${fmtInt(TAIL_N)} (5%). Po włączeniu „zjedź na dno” wzór obok pokaże te same liczby. Nad linią, koszyk po koszyku, leży ${fmtList(ab.map((v) => fmtInt(v)))} sesji. Bez losowania (prawda generatora) linia p95 to ${lineText(TRUTH_P95)}.`;
    },
    why: 'Model p95 w jednym rachunku, dla każdej liczby obiektów i bez dzielenia na koszyki: linia rośnie razem z lejkiem, a nie jak prosta średniej.',
    formulas: (s, env) => {
      const l = fineLine(s, env), g = gaps(s.data, l.a, l.b);
      return [lossFormula(g), atFormula('p95 przy 900 obiektach', l, X_ASK, 'linia')];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'wachlarz', title: 'Wachlarz kwantyli',
    what: (s) => {
      const f = s.fits, ratio = r2(r2(f.p95.b) / r2(f.mean.b));
      return `Ta sama metoda dla trzech kwantyli: ${fmtNum(TAU_LOW, 2)} ([[percentyl]] 5, p5), ${fmtNum(TAU_MID, 1)} ([[mediana]]) i ${fmtNum(TAU, 2)} (p95). [[nachylenie|Nachylenie]] p5 to ${f2(f.p5.b)}, mediany ${f2(f.med.b)}, p95 ${f2(f.p95.b)}, a prostej średniej ${f2(f.mean.b)}. Mediana ma nachylenie bliskie średniej, bo szum jest symetryczny: sesje rozchodzą się w górę i w dół tak samo, więc środek idzie razem z prostą. Rozchodzą się tylko skraje. Nachylenie p95 do nachylenia średniej: ${f2(f.p95.b)} / ${f2(f.mean.b)} = ${f2(ratio)}. Bez losowania (prawda generatora): p5 ${f2(TRUTH_P5.b)}, mediana ${f2(TRUTH_MED.b)}, p95 ${f2(TRUTH_P95.b)}.`;
    },
    why: (s) => `Wachlarz rozchodzący się w prawo to lejek z wykresu reszt (lekcje 9.2 i 9.5, [[niestały rozrzut reszt]]) zapisany liczbami: każde sto obiektów wydłuża klatkę przeciętnej sesji o ${f2(s.fits.mean.b)} ms (mediany o ${f2(s.fits.med.b)} ms), a wolnej (p95) o ${f2(s.fits.p95.b)} ms, czyli ok. ${krotnie(r2(r2(s.fits.p95.b) / r2(s.fits.mean.b)))} mocniej.`,
    formulas: (s) => {
      const f = s.fits, ratio = r2(r2(f.p95.b) / r2(f.mean.b));
      return [{ result: term('stosunek nachyleń: p95 do średniej', ratio, f2(ratio), 'linia'), expr: [term('nachylenie p95', r2(f.p95.b), f2(f.p95.b), 'linia'), '/', term('nachylenie średniej', r2(f.mean.b), f2(f.mean.b), 'srednia')] }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const f = s.fits, c = shown(f.p95), a = answerOf(f), cm = shown(f.mean), m = meanAnswerOf(f), R = SLOPE_RANGE_OFFLINE;
      const beyond = m.setek > X_MAX ? `to poza zakresem danych, bo największe sceny w zbiorze mają ok. ${fmtInt(X_MAX * 100)} obiektów` : 'to jeszcze mieści się w zakresie danych';
      return `Budżet: p95 nie większe niż ${fmtInt(BUDGET)} ms. Wstawiamy prostą p95 z kroku ${stepNo('prosta')}: ${f1(c.a)} + ${f2(c.b)} × x = ${fmtInt(BUDGET)}. Najpierw ${fmtInt(BUDGET)} − ${f1(c.a)} = ${f1(a.gap)} ms zapasu ponad przesunięcie, potem x = ${f1(a.gap)} / ${f2(c.b)} = ${setki(a.setek)}, czyli ${f2(a.setek)} × 100 = ${obiekty(a.objects)}. Prosta średniej (przesunięcie ${f1(cm.a)}) obiecywała (${fmtInt(BUDGET)} − ${f1(cm.a)}) / ${f2(cm.b)} = ${f1(m.gap)} / ${f2(cm.b)} = ${setki(m.setek)}, czyli ${obiekty(m.objects)}: ${beyond}. Bez losowania granica to ${obiekty(Math.round(TRUTH_OBJECTS * 100))} (tylko w symulacji).\n\nTo jedno oszacowanie z ${fmtInt(N)} sesji. W ${fmtInt(R.runs)} takich losowaniach (policzonych poza aplikacją) nachylenie p95 wychodzi od ${f2(R.lo)} do ${f2(R.hi)}, a granica budżetu od ok. ${fmtInt(R.objLo)} do ok. ${fmtInt(R.objHi)} obiektów (5–95%). Nie wystarczy podstawić skrajnych nachyleń przy tym samym przesunięciu: gdy nachylenie wychodzi większe, przesunięcie zwykle wychodzi mniejsze, i odwrotnie, więc taki rachunek zawyża zakres. Dobrze dodać [[bootstrap]] par z lekcji 9.3, żeby policzyć zakres z własnych danych.`;
    },
    why: 'Granicę liczymy z linii p95, bo to ona mówi o wolnych sesjach; prosta średniej zawyża ją, bo opisuje przeciętną sesję. Jedna liczba to za mało: podajemy zakres.',
    formulas: (s) => {
      const f = s.fits, c = shown(f.p95), a = answerOf(f);
      return [
        { result: term('zapas ponad przesunięcie', a.gap, f1(a.gap), 'budzet'), expr: [term('budżet', BUDGET, fmtInt(BUDGET), 'budzet'), '−', term('przesunięcie', c.a, f1(c.a), 'linia')] },
        { result: term('obiekty (setki) przy budżecie', a.setek, f2(a.setek), 'wynik'), expr: [term('zapas ponad przesunięcie', a.gap, f1(a.gap), 'budzet'), '/', term('nachylenie', c.b, f2(c.b), 'linia')] },
        { result: term('obiekty przy budżecie', a.objects, fmtInt(a.objects), 'wynik'), expr: [term('obiekty (setki)', a.setek, f2(a.setek), 'wynik'), '×', term('sto', 100, '100')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '9.10', title: `Ile obiektów zmieści scena, żeby 95% sesji miało klatkę poniżej ${fmtInt(BUDGET)} ms?`, part: 9, level: 'pogłębienie', requires: ['9.1'], defaultSeed: DEFAULT_SEED_910,
  question: `Budżet wydajności Galerii: p95 czasu klatki (95% sesji szybszych) nie może przekroczyć ${fmtInt(BUDGET)} ms. Z ${fmtInt(N)} sesji prosta regresji mówi: czas klatki ≈ ${f1(A0)} + ${f1(B0)} × obiekty (setki), więc przy ${objectsK} obiektach średnio ok. ${fmtInt(MEAN_ASK)} ms i „mamy jeszcze ${fmtInt(BUDGET - MEAN_ASK)} ms zapasu”. Ale wolne sesje przy dużych scenach rozjeżdżają się coraz bardziej. Ile obiektów naprawdę zmieści scena, żeby p95 zostało poniżej ${fmtInt(BUDGET)} ms?`,
  params: [
    { id: 'poziom', label: 'poziom linii', kind: 'slider', default: LEVEL0, min: 10, max: 40, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms`, help: `Krok ${stepNo('strata')}: wysokość poziomej linii.` },
    { id: 'przesuniecie', label: 'przesunięcie', kind: 'slider', default: A0, min: 0, max: 20, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms`, help: `Krok ${stepNo('prosta')}: czas klatki linii przy zerze obiektów.` },
    { id: 'nachylenie', label: 'nachylenie', kind: 'slider', default: B0, min: 0, max: 3, step: 0.02, format: (v) => `${fmtFixed(v, 2)} ms na 100 obiektów`, help: `Krok ${stepNo('prosta')}: o ile ms rośnie linia na każde 100 obiektów.` },
    { id: 'dno', label: 'zjedź na dno', kind: 'toggle', default: false, help: `Krok ${stepNo('prosta')}: pokazuje linię o najmniejszej stracie (suwaki są wtedy nieaktywne).` },
  ],
  setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export default lesson;
