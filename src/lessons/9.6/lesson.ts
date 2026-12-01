/**
 * Lekcja 9.6 — Zmienne kategoryczne i interakcje: „Czy 100 obiektów kosztuje tyle samo na słabym i mocnym sprzęcie?”.
 * Kategoria jako kolumna 0/1 (dwa buildy), trzy klasy i kategoria odniesienia, proste równoległe,
 * kolumna interakcji jako różnica nachyleń, znaczenie współczynnika kategorii i zera osi.
 */
import { lerp, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import type { Env, FormulaTerm, FormulaToken, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA_MS, BUILD_ROWS, CLASS_ROWS, DEFAULT_GEN, DEFAULT_SEED_96, MAIN_OPTS, MID, ONE_NUMBER_94, OBJ_MAX, OBJ_MIN, STRONG, UNIT, WEAK,
  buildFit, classFit, drawMain, fitModel, lineOf, meanOf, objects, predictAt, r2, rowOf, slopeOf, stepNo, truthGap,
  type Data, type Model, type TruthLine,
} from './model';
import {
  L_STEPS, chartScene, columnsScene, coefTable, dataTable, f1, f2, plot, s2,
  type CoefRow, type Col, type DrawnLine, type Gap, type Stairs,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; d: Data }

export const PAR_OPTS = { ...MAIN_OPTS, inter: false };
export const CEN_OPTS = { ...MAIN_OPTS, centered: true };
const STEPS_Y: [number, number] = [8, 36];
const P_CHART = plot(STEPS_Y[0], STEPS_Y[1], L_STEPS);
const NAME = ['słaby', 'średni', 'mocny'];
const GEN_NAME = ['słabego', 'średniego', 'mocnego'];

// ───────────── liczby pokazywane (zaokrąglone raz, dalej liczone z pokazanych) ─────────────

export interface Shown { b0: number; bx: number; d: number; i: number }
export const shownOf = (m: Model): Shown => ({ b0: r2(m.b0), bx: r2(m.bx), d: r2(m.d[WEAK]), i: r2(m.xd[WEAK]) });
/** Różnica słaby − mocny przy x setkach obiektów z pokazanych współczynników (x liczone od zera osi modelu). */
export const gapShown = (m: Model, setki: number): number => {
  const sh = shownOf(m);
  return r2(sh.d + sh.i * (setki - (m.opts.centered ? MID : 0)));
};
export const slopeShown = (m: Model, h: number): number => { const sh = shownOf(m); return h === STRONG ? sh.bx : r2(sh.bx + sh.i); };

const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
/** Liczba ujemna w nawiasie: „(−1,5)”, żeby „przesunięcie + współczynnik × …” zgadzało się co do znaku z tabelą. */
const par = (text: string, x: number): string => (x < 0 ? `(${text})` : text);
/** Składnik „+ współczynnik”: zawsze plus, współczynnik ze znakiem („+ (−2,47)”), jak w tabeli współczynników. */
const signed = (label: string, x: number, tag?: string): [string, FormulaTerm] => ['+', T(label, x, par(f2(x), x), tag)];

// ───────────── widoki ─────────────

const CAPTION: Record<number, string> = {
  0: 'Każda kulka to jedna sesja Areny: stoi w kolumnie swojego buildu, na wysokości czasu klatki.',
  1: 'Kreski to średnie buildów (liczba obok kreski). Pomarańczowa prosta łączy je: dla 0 trafia w średnią starego buildu, dla 1 w średnią nowego.',
  2: 'Kolumny to klasy sprzętu, kreski to ich średnie (liczba obok kreski). Kolory: słaby pomarańczowy, średni szary, mocny niebieski.',
  3: 'Dwie równoległe proste, po jednej na sprzęt. Klamra pokazuje, o ile słaby sprzęt leży wyżej.',
  4: 'Każdy sprzęt ma własną prostą. Schodek to wzrost prostej na 100 obiektów, klamra to różnica schodków.',
  5: 'Przerywane odcinki to proste poza danymi. Klamry pokazują różnicę sprzętów przy 0 obiektów i przy 500.',
  6: 'Pełne proste: osobne nachylenia sprzętów. Przerywane szare: wspólne nachylenie z prostych równoległych.',
};

const buildCols = (labelled: boolean): Col[] => [0, 1].map((b) => {
  const values = BUILD_ROWS.filter((r) => r.build === b).map((r) => r.ms);
  return { label: b === 0 ? 'build 1.4' : 'build 1.5', sub: labelled ? `nowy build = ${b}` : undefined, color: 'blue' as const, tag: `build-${b}`, values, mean: meanOf(values) };
});
const classCols = (): Col[] => [WEAK, 1, STRONG].map((h) => {
  const values = CLASS_ROWS.filter((r) => r.hw === h).map((r) => r.ms);
  const sub = `słaby = ${h === WEAK ? 1 : 0}, mocny = ${h === STRONG ? 1 : 0}`;
  return { label: h === 1 ? 'średni (odniesienie)' : NAME[h], sub, color: (['orange', 'neutral', 'blue'] as const)[h], tag: ['slaby', 'sredni', 'mocny'][h], values, mean: meanOf(values) };
});

/** Tag sesji z tabeli danych (cztery pierwsze wiersze). */
const sessionTag = (row: number): string[] => (row < 4 ? [`sesja-${row + 1}`] : []);

function overlaysOf(s: State, env: Env, ph: number): OverlaySpec[] {
  const d = s.d;
  if (ph === 1) {
    const b = buildFit.coefficients;
    return [
      dataTable(['nowy build', 'czas [ms]'], BUILD_ROWS.slice(0, 4).map((r) => [fmtInt(r.build), f1(r.ms)])),
      coefTable(['wartość'], [{ name: 'przesunięcie', cells: [f1(b[0])], tag: 'srednia-0' }, { name: 'nowy build', cells: [f1(b[1])], tag: 'wsp-build' }]),
    ];
  }
  if (ph === 2) {
    const b = classFit.coefficients;
    return [
      dataTable(['słaby', 'mocny', 'czas [ms]'], CLASS_ROWS.slice(0, 4).map((r) => [r.hw === WEAK ? '1' : '0', r.hw === STRONG ? '1' : '0', f1(r.ms)])),
      coefTable(['wartość'], [{ name: 'przesunięcie', cells: [f1(b[0])], tag: 'srednia-1' }, { name: 'słaby', cells: [f1(b[1])], tag: 'srednia-0' }, { name: 'mocny', cells: [f1(b[2])], tag: 'srednia-2' }]),
    ];
  }
  if (ph < 3) return [];
  const inter = ph >= 4, centered = ph === 5 && env.params.od500 === true;
  const m = fitModel(d, centered ? CEN_OPTS : inter ? MAIN_OPTS : PAR_OPTS), sh = shownOf(m);
  const rows = [0, 1, 2, 3].map((i) => {
    const x = d.obj[i] - (centered ? MID : 0), dm = d.hw[i] === WEAK ? 1 : 0;
    return [f2(x), fmtInt(dm), ...(inter ? [dm ? f2(x) : '0'] : []), f1(d.ms[i])];
  });
  const cols = [centered ? 'obiekty − 5' : 'obiekty [setki]', 'słaby', ...(inter ? ['obiekty × słaby'] : []), 'czas [ms]'];
  const tagD = ph === 3 || ph === 5 ? 'wsp-slaby' : 'slaby', tagI = ph === 4 ? 'wsp-inter' : 'slaby';
  const coef: CoefRow[] = [
    { name: 'przesunięcie', cells: [f2(sh.b0)], tag: 'mocny' },
    { name: centered ? 'obiekty − 5' : 'obiekty', cells: [f2(sh.bx)], tag: 'wsp-obiekty' },
    { name: 'słaby', cells: [f2(sh.d)], tag: tagD },
    ...(inter ? [{ name: 'obiekty × słaby', cells: [f2(sh.i)], tag: tagI }] : []),
  ];
  if (ph === 6) {
    const cols2 = ['wartość', 'przedział 95%'];
    return [coefTable(cols2, m.rows.map((r, k) => ({ name: r.name, cells: [f2(shownOf(m)[(['b0', 'bx', 'd', 'i'] as const)[k]]), `od ${f2(r2(r.lower))} do ${f2(r2(r.upper))}`], tag: coef[k].tag })), 'Model z interakcją')];
  }
  return [dataTable(cols, rows), coefTable(['wartość'], coef, inter ? 'Model z interakcją' : 'Model bez interakcji')];
}

export function parallelLines(d: Data): { strong: TruthLine; weak: TruthLine } {
  const m = fitModel(d, PAR_OPTS);
  return { strong: lineOf(m, STRONG), weak: lineOf(m, WEAK) };
}
export function interLines(d: Data): { strong: TruthLine; weak: TruthLine } {
  const m = fitModel(d, MAIN_OPTS);
  return { strong: lineOf(m, STRONG), weak: lineOf(m, WEAK) };
}
/** Proste do narysowania; `common`: model bez interakcji, jedno nachylenie obu prostych. */
const drawn = (l: { strong: TruthLine; weak: TruthLine }, common = false): DrawnLine[] => [
  { h: STRONG, line: l.strong, tags: ['mocny', 'wsp-obiekty'] },
  { h: WEAK, line: l.weak, tags: common ? ['slaby', 'wsp-obiekty'] : ['slaby'] },
];
const names = (h: number): string => NAME[h];
const gapAtEnd = (m: Model): Gap => ({ setki: OBJ_MAX, lo: predictAt(m, STRONG, OBJ_MAX), hi: predictAt(m, WEAK, OBJ_MAX), text: `${s2(gapShown(m, OBJ_MAX))} ms`, tag: 'wsp-slaby' });

function stairsOf(l: { strong: TruthLine; weak: TruthLine }, opacity = 1): Stairs { return { ...l, opacity }; }

function viewAt(s: State, env: Env, ph: number): SceneSpec {
  const overlays = overlaysOf(s, env, ph), d = s.d;
  switch (ph) {
    case 0: return columnsScene(buildCols(false), { p: plot(16, 24, L_STEPS), means: false, caption: CAPTION[0] });
    case 1: return columnsScene(buildCols(true), { p: plot(16, 24, L_STEPS), extraTags: (ci, vi) => sessionTag(ci + 2 * vi), modelLine: { from: buildFit.coefficients[0], to: buildFit.coefficients[0] + buildFit.coefficients[1] }, overlays, caption: CAPTION[1] });
    case 2: return columnsScene(classCols(), { p: plot(12, 28, L_STEPS), extraTags: (ci, vi) => sessionTag(ci + 3 * vi), overlays, caption: CAPTION[2] });
    case 3: {
      const m = fitModel(d, PAR_OPTS);
      return chartScene({ d, p: P_CHART, lines: drawn(parallelLines(d), true), gaps: [gapAtEnd(m)], names, overlays, caption: CAPTION[3] });
    }
    case 4: return chartScene({ d, p: P_CHART, lines: drawn(interLines(d)), stairs: stairsOf(interLines(d)), names, overlays, caption: CAPTION[4] });
    case 5: {
      const centered = env.params.od500 === true, m = fitModel(d, centered ? CEN_OPTS : MAIN_OPTS), origin = centered ? MID : 0;
      const lines = drawn(interLines(d)), ext = lines.map((l) => ({ ...l, key: `e${l.h}`, from: 0, to: OBJ_MIN, dashed: true, width: 3 }));
      const gaps: Gap[] = [0, MID].map((x) => ({
        setki: x, lo: predictAt(m, STRONG, x), hi: predictAt(m, WEAK, x), text: `przy ${fmtInt(objects(x))}: ${s2(gapShown(m, x))}`, tag: x === origin ? 'wsp-slaby' : 'roznica-500',
      }));
      return chartScene({ d, p: P_CHART, centered, lines, ext, gaps, names, noData: { text: 'tu nie ma danych' }, overlays, caption: CAPTION[5] });
    }
    default: {
      const m = fitModel(d, MAIN_OPTS), par = parallelLines(d);
      const ghost: DrawnLine[] = drawn(par).map((l) => ({ ...l, key: `r${l.h}`, color: 'muted' as const, dashed: true, width: 2, tags: ['wspolne'] }));
      return chartScene({ d, p: P_CHART, lines: [...drawn(interLines(d)), ...ghost], names: (h) => `${NAME[h]} ${s2(slopeShown(m, h))}`, overlays, caption: CAPTION[6] });
    }
  }
}
const view = (s: State, env: Env): SceneSpec => viewAt(s, env, s.phase);

// ───────────── wzory ─────────────

function buildFormulas(): LiveFormula[] {
  const [b0, b1] = buildFit.coefficients, old = BUILD_ROWS.filter((r) => r.build === 0).map((r) => r.ms), now = BUILD_ROWS.filter((r) => r.build === 1).map((r) => r.ms);
  const mo = meanOf(old), mn = meanOf(now);
  const pred = (b: number): LiveFormula => ({
    result: T(`przewidywanie dla ${b ? 'nowego' : 'starego'} buildu (ms)`, b0 + b1 * b, f1(b0 + b1 * b), `srednia-${b}`),
    expr: [T('przesunięcie', b0, f1(b0), 'srednia-0'), '+', T('współczynnik „nowy build”', b1, par(f1(b1), b1), 'wsp-build'), '×', T('nowy build', b, fmtInt(b))],
  });
  return [
    { result: T('współczynnik „nowy build” (ms)', b1, f1(b1), 'wsp-build'), expr: [T('średnia nowego buildu', mn, f1(mn), 'srednia-1'), '−', T('średnia starego buildu', mo, f1(mo), 'srednia-0')],
      note: 'Dla jednej kolumny 0/1 współczynnik to różnica średnich obu grup.' },
    pred(1), pred(0),
  ];
}

function classFormulas(): LiveFormula[] {
  const [b0, bw, bs] = classFit.coefficients;
  const pred = (h: number): LiveFormula => {
    const w = h === WEAK ? 1 : 0, st = h === STRONG ? 1 : 0, v = b0 + bw * w + bs * st;
    return { result: T(`przewidywanie dla ${GEN_NAME[h]} sprzętu (ms)`, v, f1(v), ['srednia-0', 'srednia-1', 'srednia-2'][h]),
      expr: [T('przesunięcie', b0, f1(b0), 'srednia-1'), '+', T('współczynnik „słaby”', bw, par(f1(bw), bw), 'srednia-0'), '×', T('słaby', w, fmtInt(w)),
        '+', T('współczynnik „mocny”', bs, par(f1(bs), bs), 'srednia-2'), '×', T('mocny', st, fmtInt(st))] };
  };
  return [pred(STRONG), pred(WEAK), pred(1)];
}

function sessionFormula(s: State, i: number, inter: boolean): LiveFormula {
  const sh = shownOf(fitModel(s.d, inter ? MAIN_OPTS : PAR_OPTS)), o = s.d.obj[i], dm = s.d.hw[i] === WEAK ? 1 : 0;
  const expr: FormulaToken[] = [T('przesunięcie', sh.b0, f2(sh.b0), 'mocny'), ...signed('współczynnik obiektów', sh.bx, 'wsp-obiekty'), '×', T(`obiekty sesji ${i + 1} (setki)`, o, f2(o), `sesja-${i + 1}`),
    ...signed('współczynnik „słaby”', sh.d, inter ? 'slaby' : 'wsp-slaby'), '×', T(`słaby (sesja ${i + 1})`, dm, fmtInt(dm), `sesja-${i + 1}`)];
  let v = sh.b0 + sh.bx * o + sh.d * dm;
  if (inter) { expr.push(...signed('współczynnik interakcji', sh.i, 'wsp-inter'), '×', T(`obiekty × słaby (sesja ${i + 1})`, o * dm, dm ? f2(o) : '0', `sesja-${i + 1}`)); v += sh.i * o * dm; }
  return { result: T(`przewidywanie dla sesji ${i + 1} (ms)`, v, f2(r2(v)), `sesja-${i + 1}`), expr, note: `Sesja ${i + 1} naprawdę: ${f1(s.d.ms[i])} ms; różnica to jej odstęp od prostej własnego sprzętu.` };
}

function slopeFormula(m: Model, stairs: boolean): LiveFormula {
  const sh = shownOf(m), v = r2(sh.bx + sh.i);
  return { result: T('nachylenie słabego sprzętu (ms na 100 obiektów)', v, f2(v), 'slaby'),
    expr: [T('nachylenie mocnego sprzętu', sh.bx, f2(sh.bx), 'wsp-obiekty'), ...signed('współczynnik interakcji', sh.i, stairs ? 'wsp-inter' : 'slaby')] };
}
function slopeDiffFormula(m: Model): LiveFormula {
  const sh = shownOf(m), w = r2(sh.bx + sh.i), v = r2(w - sh.bx);
  return { result: T('różnica nachyleń (ms na 100 obiektów)', v, f2(v)),
    expr: [T('nachylenie słabego sprzętu', w, f2(w), 'slaby'), '−', T('nachylenie mocnego sprzętu', sh.bx, f2(sh.bx), 'wsp-obiekty')] };
}

function gapFormula(m: Model, setki: number): LiveFormula {
  const sh = shownOf(m), xc = setki - (m.opts.centered ? MID : 0), v = r2(sh.d + sh.i * xc);
  return { result: T(`różnica sprzętów przy ${fmtInt(objects(setki))} obiektach (ms)`, v, f2(v), setki === (m.opts.centered ? MID : 0) ? 'wsp-slaby' : 'roznica-500'),
    expr: [T('współczynnik „słaby”', sh.d, f2(sh.d), 'wsp-slaby'), ...signed('współczynnik interakcji', sh.i), '×',
      T(m.opts.centered ? 'obiekty − 5 (setki)' : 'obiekty (setki)', xc, par(fmtNum(xc, 2), xc))] };
}

// ───────────── predykcja w kroku 4 ─────────────

export const PREDICT_INTER = '9.6-p-interakcja';
const truthDefault = (): number => fitModel(drawMain(makeEnv(DEFAULT_SEED_96, {})), MAIN_OPTS).xd[WEAK];
const predictInter: PredictTask = {
  kind: 'predykcja', id: PREDICT_INTER, title: 'Różnica nachyleń',
  prompt: `Na wykresie pomarańczowe sesje (słaby sprzęt) wznoszą się z liczbą obiektów inaczej niż niebieskie (mocny sprzęt), choć proste z kroku ${stepNo('rownolegle')} były równoległe. **O ile milisekund na 100 obiektów nachylenie słabego sprzętu jest większe niż mocnego?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 4, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms na 100 obiektów` },
  hints: [
    'Spójrz, jak odstęp między chmurami rośnie w prawo. Gdyby nachylenia były równe, odstęp byłby wszędzie taki sam.',
    'Odstęp między sprzętami rośnie z liczbą obiektów. Policz, ile wynosi przy 200 i przy 800 obiektach, i o ile urósł.',
    `Odstęp przy ${fmtInt(objects(OBJ_MIN))} obiektach to ok. ${fmtNum(truthGap(OBJ_MIN), 1)} ms, przy ${fmtInt(objects(OBJ_MAX))} ok. ${fmtNum(truthGap(OBJ_MAX), 1)} ms. Urósł o ${fmtNum(truthGap(OBJ_MAX) - truthGap(OBJ_MIN), 1)} ms na ${fmtInt(OBJ_MAX - OBJ_MIN)} setek obiektów, czyli o ${fmtNum(truthGap(OBJ_MAX) - truthGap(OBJ_MIN), 1)} / ${fmtInt(OBJ_MAX - OBJ_MIN)} = ${fmtNum((truthGap(OBJ_MAX) - truthGap(OBJ_MIN)) / (OBJ_MAX - OBJ_MIN), 1)} ms na 100 obiektów.`,
  ],
  explanation: 'Różnica nachyleń to to, o ile szybciej odstęp między sprzętami rośnie z liczbą obiektów. Proste równoległe zakładały, że odstęp się nie zmienia.',
  reveal: (answer, state) => {
    const m = fitModel((state as State).d, MAIN_OPTS), truth = m.xd[WEAK], g = Number(answer), dist = Math.abs(g - truth);
    const truthText = `${f2(truth)} ms na 100 obiektów`;
    const named = [
      { v: 0, text: `Zero znaczyłoby proste równoległe, a to był model z kroku ${stepNo('rownolegle')}. Wykres pokazuje, że odstęp między sprzętami rośnie.` },
      { v: slopeOf(m, WEAK), text: 'To nachylenie samego słabego sprzętu. Pytanie dotyczy różnicy między nachyleniami: słaby minus mocny.' },
      { v: slopeOf(m, STRONG), text: 'To nachylenie samego mocnego sprzętu. Pytanie dotyczy różnicy między nachyleniami: słaby minus mocny.' },
    ].find((x) => Math.abs(g - x.v) <= 0.15 && Math.abs(g - x.v) < dist);
    if (named) return { truthText, verdict: 'daleko', comment: named.text };
    if (dist <= 0.2) return { truthText, verdict: 'trafione', comment: 'Dobre oko: różnicę nachyleń widać w tym, jak odstęp rośnie w prawo.' };
    if (dist <= 0.5) return { truthText, verdict: 'blisko', comment: 'Dobry kierunek: odstęp rzeczywiście rośnie z obiektami. Rachunek na liczbach z wykresu da dokładniejszy wynik.' };
    return { truthText, verdict: 'daleko', comment: 'Odstęp między sprzętami rośnie z liczbą obiektów o więcej albo mniej, niż wskazuje ten suwak. Policz go przy dwóch liczbach obiektów.' };
  },
  samples: { correct: Math.round(truthDefault() * 10) / 10, wrong: 0 },
};

// ───────────── kroki ─────────────

const at = (ph: number) => (s: State): State => ({ ...s, phase: ph });
const yAtEnd = (l: TruthLine): number => l.intercept + l.slope * OBJ_MAX;
const sgnWord = (x: number): string => (x < 0 ? '−' : '+');
const N2 = (): number => 2 * DEFAULT_GEN.n;

const steps: Array<Step<State>> = [
  {
    id: 'kategoria', title: 'Kategoria jako kolumna 0/1',
    what: () => {
      const [b0, b1] = buildFit.coefficients;
      return `Zaczynamy od ${fmtCount(BUILD_ROWS.length, 'sesji', 'sesji', 'sesji')} Areny: ${fmtInt(BUILD_ROWS.length / 2)} na buildzie 1.4 i ${fmtInt(BUILD_ROWS.length / 2)} na buildzie 1.5. Build to [[zmienna kategoryczna]], a model liczy na liczbach. Zapisujemy więc build kolumną: build 1.4 dostaje 0, build 1.5 dostaje 1. To [[zmienna zero-jedynkowa]] (dummy variable). Prosta przez dwie średnie: przewidywanie = ${f1(b0)} ${sgnWord(b1)} ${f1(Math.abs(b1))} × nowy build. Dla 0 wychodzi ${f1(b0)} ms, dla 1 wychodzi ${f1(b0 + b1)} ms.`;
    },
    why: () => {
      const [b0, b1] = buildFit.coefficients;
      return `Współczynnik kolumny 0/1 to różnica średnich obu grup: ${f1(b0 + b1)} − ${f1(b0)} = ${f1(b1)}. Przesunięcie to średnia grupy, która ma 0. Dlatego sprawdzenie tego współczynnika to ten sam [[test t Studenta]], który porównuje dwie grupy (lekcja 8.B4).`;
    },
    formulas: () => buildFormulas(),
    apply: at(1),
  },
  {
    id: 'klasy', title: 'Trzy klasy, dwie kolumny',
    what: () => {
      const [b0, bw, bs] = classFit.coefficients;
      return `Sprzęt ma trzy klasy, a kolumny dajemy tylko dwie: „słaby” i „mocny”. Sesja na sprzęcie średnim ma 0 w obu. Średnie Areny: słaby ${f1(ARENA_MS[WEAK])} ms, średni ${f1(ARENA_MS[1])} ms, mocny ${f1(ARENA_MS[STRONG])} ms. Model: przewidywanie = ${f1(b0)} ${sgnWord(bw)} ${f1(Math.abs(bw))} × słaby ${sgnWord(bs)} ${f1(Math.abs(bs))} × mocny. Średni sprzęt to [[kategoria odniesienia]] (reference category): klasa bez własnej kolumny. Przesunięcie to jej średnia, a współczynniki to różnice od niej.`;
    },
    why: 'Trzecia kolumna „średni” byłaby zbędna: słaby + średni + mocny to zawsze 1, więc model nie miałby jak odróżnić jej od przesunięcia. Ten model to analiza wariancji z lekcji 8.D1 zapisana jako regresja: jego przewidywania to po prostu średnie klas.',
    formulas: () => classFormulas(),
    apply: at(2),
  },
  {
    id: 'rownolegle', title: 'Kategoria plus liczba: proste równoległe',
    what: (s) => {
      const m = fitModel(s.d, PAR_OPTS);
      return `Teraz ${fmtCount(s.d.obj.length, 'sesja', 'sesje', 'sesji')} Areny: ${fmtInt(s.d.obj.length / 2)} na słabym i ${fmtInt(s.d.obj.length / 2)} na mocnym sprzęcie. Do kolumny „słaby” (1 dla słabego, 0 dla mocnego) dokładamy liczbę obiektów. Model: przewidywanie = przesunięcie + [[nachylenie]] × obiekty + współczynnik „słaby” × słaby. Z danych wychodzi wspólne nachylenie ${f2(m.bx)} ms na 100 obiektów, a słaby sprzęt leży wyżej o ${f2(m.d[WEAK])} ms. To dwie równoległe proste; klamra pokazuje odstęp.`;
    },
    why: `Kolumna 0/1 przesuwa całą prostą grupy w górę, a nachylenie zostaje wspólne. Model zakłada więc, że 100 obiektów kosztuje tyle samo na obu sprzętach. Wzór pod sceną liczy przewidywanie dla sesji 1 i 2. Czy założenie jest prawdziwe, sprawdzimy w kroku ${stepNo('interakcja')}: chmury na wykresie nie wyglądają na równoległe.`,
    formulas: (s) => [sessionFormula(s, 0, false), sessionFormula(s, 1, false)],
    apply: at(3),
  },
  {
    id: 'interakcja', title: 'Interakcja: osobne nachylenia', predict: predictInter,
    what: (s) => {
      const m = fitModel(s.d, MAIN_OPTS), sh = shownOf(m), w = r2(sh.bx + sh.i);
      return `Dokładamy [[kolumna interakcji|kolumnę interakcji]] (interaction term): obiekty × słaby. Dla mocnego sprzętu jest zawsze 0, dla słabego równa liczbie obiektów. Model: przewidywanie = ${f2(sh.b0)} ${sgnWord(sh.bx)} ${f2(Math.abs(sh.bx))} × obiekty ${sgnWord(sh.d)} ${f2(Math.abs(sh.d))} × słaby ${sgnWord(sh.i)} ${f2(Math.abs(sh.i))} × obiekty × słaby. Nachylenie mocnego sprzętu to ${f2(sh.bx)}, a słabego ${f2(sh.bx)} ${sgnWord(sh.i)} ${f2(Math.abs(sh.i))} = ${f2(w)} ms na 100 obiektów. To interakcja czynników z lekcji 8.D5, tylko jeden czynnik jest liczbą: wpływ obiektów zależy od sprzętu.`;
    },
    why: `Współczynnik kolumny interakcji to różnica nachyleń: o tyle więcej milisekund na 100 obiektów kosztuje słaby sprzęt niż mocny. Jedna liczba odpowiada na pytanie lekcji. W kroku ${stepNo('odpowiedz')} dodamy jej przedział.`,
    formulas: (s) => [slopeFormula(fitModel(s.d, MAIN_OPTS), true), sessionFormula(s, 0, true)],
    apply: at(4),
    animate: { duration: 2.4, lead: 'Proste odklejają się od równoległości: każda obraca się do własnego nachylenia.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const a = parallelLines(next.d), b = interLines(next.d), u = phase(t, 0, 0.7), fade = phase(t, 0.7, 1);
        const mix = (x: TruthLine, y: TruthLine): TruthLine => ({ intercept: lerp(x.intercept, y.intercept, u), slope: lerp(x.slope, y.slope, u) });
        const cur = { strong: mix(a.strong, b.strong), weak: mix(a.weak, b.weak) };
        const gap3 = { ...gapAtEnd(fitModel(next.d, PAR_OPTS)), lo: yAtEnd(cur.strong), hi: yAtEnd(cur.weak), opacity: 1 - phase(t, 0, 0.35) };
        const [ov0, ov1] = [overlaysOf(prev, env, 3), overlaysOf(next, env, 4)];
        return chartScene({ d: next.d, p: P_CHART, lines: drawn(cur), gaps: [gap3], stairs: stairsOf(cur, fade), names, overlays: t < 0.5 ? ov0 : ov1, caption: CAPTION[4] });
      } },
  },
  {
    id: 'zero', title: 'Co znaczy współczynnik „słaby”', controls: ['od500'],
    what: (s, env) => {
      const centered = env.params.od500 === true, m = fitModel(s.d, centered ? CEN_OPTS : MAIN_OPTS), sh = shownOf(m), g5 = gapShown(m, MID), minObj = Math.min(...s.d.obj);
      if (!centered) {
        return `Przy interakcji współczynnik „słaby” (${f2(sh.d)} ms) to różnica sprzętów przy 0 obiektów, czyli tam, gdzie danych nie ma: najmniejsza liczba obiektów w sesji to ${fmtInt(objects(minObj))}. Klamra przy zerze pokazuje właśnie tę różnicę. Przy 500 obiektach różnica wynosi ${f2(sh.d)} + ${f2(sh.i)} × ${fmtInt(MID)} = ${f2(g5)} ms. Włącz przełącznik „obiekty liczone od 500”: współczynnik „słaby” się zmieni, a współczynnik interakcji zostanie.`;
      }
      const prev = shownOf(fitModel(s.d, MAIN_OPTS)), before = r2(prev.d + prev.i * MID);
      const same = f2(before) === f2(sh.d) ? '' : ` (różnica w ostatnim miejscu to zaokrąglenia: wcześniej ${f2(before)} z pokazanych liczb)`;
      return `Kolumna obiektów to teraz „obiekty − 5”, więc zero leży przy 500 obiektach, gdzie dane są. Współczynnik „słaby” wynosi ${f2(sh.d)} ms${same}: to różnica sprzętów przy 500 obiektach. Współczynnik interakcji nadal ${f2(sh.i)}: nachylenia się nie zmieniły, przesunęło się tylko miejsce, w którym czytamy różnicę.`;
    },
    why: 'Przy interakcji współczynnik kategorii to różnica w punkcie, gdzie kolumna liczbowa wynosi zero. Gdy zero leży poza danymi, liczba mówi o sesjach, które nie istnieją. Przesuń zero tam, gdzie są dane: wtedy współczynnik kategorii mówi o prawdziwych sesjach.',
    formulas: (s, env) => {
      const m = fitModel(s.d, env.params.od500 === true ? CEN_OPTS : MAIN_OPTS);
      return [gapFormula(m, MID), gapFormula(m, 0)];
    },
    apply: at(5),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const m = fitModel(s.d, MAIN_OPTS), par = fitModel(s.d, PAR_OPTS), row = rowOf(m, 'obiekty × słaby'), sh = shownOf(m);
      return `W tym losowaniu 100 obiektów kosztuje na mocnym sprzęcie ${f2(sh.bx)} ms, a na słabym ${f2(r2(sh.bx + sh.i))} ms. Różnica nachyleń to ${f2(sh.i)} ms na 100 obiektów, a jej [[przedział ufności]] (95%) sięga od ${f2(r2(row.lower))} do ${f2(r2(row.upper))} ms. Przerywane szare proste to wspólne nachylenie ${f2(par.bx)} ms na 100 obiektów z kroku ${stepNo('rownolegle')}.`;
    },
    why: (s) => `Jedna liczba ${f2(fitModel(s.d, PAR_OPTS).bx)} ms na 100 obiektów z prostych równoległych nie pasuje do żadnej grupy: mocny sprzęt kosztuje mniej, słaby więcej. Przedział różnicy nachyleń nie obejmuje zera, więc tak dużej różnicy trudno wytłumaczyć samym przypadkiem losowania. Dla zespołu optymalizacji ważniejsze od jednej średniej jest to, które sceny są drogie dla słabych kart.`,
    formulas: (s) => [slopeFormula(fitModel(s.d, MAIN_OPTS), false), slopeDiffFormula(fitModel(s.d, MAIN_OPTS))],
    apply: at(6),
  },
];

const setup = (env: Env): State => ({ phase: 0, d: drawMain(env) });

const lesson: Lesson<State> = {
  id: '9.6', title: 'Czy 100 obiektów kosztuje tyle samo na słabym i mocnym sprzęcie?', part: 9, level: 'pogłębienie', requires: ['9.4'], defaultSeed: DEFAULT_SEED_96,
  question: `Zespół optymalizacji ma jedną liczbę z lekcji 9.4: „${fmtInt(UNIT)} obiektów to +${fmtInt(ONE_NUMBER_94)} ms”. Ale słaba karta graficzna może cierpieć bardziej niż mocna. W ${fmtInt(N2())} sesjach Areny (po ${fmtInt(DEFAULT_GEN.n)} na słabym i mocnym sprzęcie) chcemy wiedzieć: ile kosztuje ${fmtInt(UNIT)} obiektów na każdym sprzęcie, czy różnica jest prawdziwa i jak to zapisać w jednym modelu, skoro „sprzęt” to nie liczba, tylko kategoria?`,
  params: [{ id: 'od500', label: 'obiekty liczone od 500', kind: 'toggle', default: false }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
