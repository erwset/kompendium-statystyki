/**
 * LEKCJA 0.1 „Jak czytać to kompendium” — wzór w symbolach czytany jako wzór słowny (specyfikacja: docs/specs/0.1.md).
 *
 * Układ plików: model.ts (stałe i obliczenia), scene.ts (obraz), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: 10 czasów klatki z logu (ms, jedno miejsce po przecinku) i 20 innych zestawów
 * po 10 sesji. Krok 3 zapisuje zmianę czasu sesji 7 z suwaka, krok 4 — wybraną sesję; od kroku 5 obie
 * wracają do null (kroki dalej liczą na danych z logu).
 */
import { ease, lerp, lerp3, lerpCamera, phase } from '../../engine/anim';
import { fmtInt, fmtNum } from '../../engine/format';
import type { BlockItem, CameraSpec, Env, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DELTA_SLIDER,
  INDEX_DEFAULT,
  JAM_DELTA,
  JAM_SESSION,
  MU,
  N,
  NEAR_MS,
  OTHER_SETS,
  STEP_ORDER,
  SYM,
  band,
  jamVerdict,
  jammed,
  logSessions,
  meanOf,
  otherSets,
  round1,
  sumRange,
  total,
  typicalSpread,
  xSub,
  type StepId,
} from './model';
import {
  AREA_STEPS,
  BAND_TXT,
  LABEL_X,
  SYMTAG,
  TOWER,
  YS,
  axesActors,
  axisTop,
  barItems,
  barTags,
  barW,
  barX,
  chartCam,
  dotItems,
  hLine,
  indexTick,
  lineLabels,
  ms1,
  ms2,
  ms2f,
  nLabel,
  ppuOf,
  PPU_LABELS,
  sesji,
  sesjiDop,
  symbolBar,
  underBar,
  valueLabels,
  type LineLabel,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Log z wczoraj: czas klatki każdej sesji (ms, do 0,1). */
  x: number[];
  /** Inne zestawy sesji z tej samej Areny (krok 7). */
  others: number[][];
  /** Krok 3: zmiana czasu sesji 7 z suwaka (ms); poza krokiem 3 — null. */
  delta: number | null;
  /** Krok 4: numer wyróżnionej sesji; poza krokiem 4 — null. */
  sel: number | null;
}

export const PREDICT_JAM = '0.1-p-zmiana';
export const PREDICT_HAT = '0.1-p-daszek';

function setup(env: Env): State {
  return { phase: 'pytanie', x: logSessions(env), others: otherSets(env), delta: null, sel: null };
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Wartości pokazane na słupkach (w kroku 3 — po zmianie sesji 7). */
const shownValues = (s: State): number[] => (s.delta === null ? s.x : jammed(s.x, s.delta));
const otherMeans = (s: State): number[] => s.others.map(meanOf);
const minMax = (xs: number[]): [number, number] => [Math.min(...xs), Math.max(...xs)];

// ───────────────────────────── kamera i podpisy ─────────────────────────────

const CAM = chartCam(30);
const towerTop = (s: State): number => axisTop(total(s.x));
const towerCam = (s: State): CameraSpec => chartCam(towerTop(s));

/** Podpis linii średniej: przed krokiem 6 słowami, od kroku 6 symbolem. */
function meanLine(m: number, symbolic: boolean, opacity = 1): { line: LineSeries; label: LineLabel } {
  return {
    line: hLine('srednia', m, 'accent', { tags: ['srednia'], opacity }),
    label: { key: 'l-srednia', text: symbolic ? `${SYM.xbar} = ${ms2(m)} ms` : `średnia: ${ms2(m)} ms`, ms: m, color: 'accent', style: 'normal', tags: ['srednia'] },
  };
}

function muLine(opacity = 1): { line: LineSeries; label: LineLabel } {
  return {
    line: hLine('mu', MU, 'ink', { dashed: true, width: 1.8, tags: ['mu'], opacity }),
    label: { key: 'l-mu', text: `μ = ${fmtNum(MU, 2)} ms`, ms: MU, color: 'ink', style: 'muted', tags: ['mu'] },
  };
}

interface Look {
  cam: CameraSpec;
  topMs: number;
  bars: BlockItem[];
  slices?: BlockItem[];
  dots?: BlockItem[];
  lines?: LineSeries[];
  labels: LabelItem[];
  symbols: LabelItem[];
  ticks: 'num' | 'idx' | 'none';
  caption: string;
  emphasize?: string[];
}

function compose(l: Look): SceneSpec {
  const tick = l.ticks === 'none' ? () => '' : l.ticks === 'idx' ? indexTick : (i: number) => fmtInt(i);
  return {
    camera: l.cam,
    actors: [
      ...axesActors({ n: N, topMs: l.topMs, tick }),
      { kind: 'blocks', id: 'slupki', shape: 'box', items: l.bars },
      { kind: 'blocks', id: 'plastry', shape: 'box', items: l.slices ?? [] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: l.dots ?? [] },
      { kind: 'lines', id: 'linie', series: l.lines ?? [] },
      { kind: 'labels', id: 'podpisy', items: l.labels },
      { kind: 'labels', id: 'symbole', items: l.symbols },
    ],
    caption: l.caption,
    ...(l.emphasize ? { emphasize: l.emphasize } : {}),
  };
}

/** Słupki z logu i podpisy ich wartości (podpisy chowane, gdy kamera jest daleko). */
function plainBars(values: number[], cam: CameraSpec, orange: number | null = null, opacity = 1): { bars: BlockItem[]; labels: LabelItem[] } {
  const show = ppuOf(cam) > PPU_LABELS;
  return {
    bars: barItems(values, { color: (i) => (i === orange ? 'orange' : 'blue') }),
    labels: valueLabels(values, (i) => show || i === orange, (i) => (i === orange ? 'orange' : 'ink'), opacity),
  };
}

/** Wieża sumy: kawałek sesji i leży na kawałkach 1…i−1. */
function towerItems(x: number[], opacity = 1): BlockItem[] {
  let below = 0;
  return x.map((v, k) => {
    const h = v * YS;
    const item: BlockItem = {
      key: `s${k + 1}`,
      pos: [TOWER.x, below * YS + h / 2, 0],
      size: [TOWER.w, h, 0.4],
      color: k % 2 === 0 ? 'blue' : 'blueSoft',
      opacity,
      tags: barTags(k + 1),
      info: `sesja ${fmtInt(k + 1)}: ${ms1(v)} ms`,
    };
    below += v;
    return item;
  });
}

/** Sumy narastające (do 0,1 ms). */
const partialSums = (x: number[]): number[] => x.map((_, k) => total(x.slice(0, k + 1)));

const towerLabel = (sumMs: number, text: string, opacity = 1): LabelItem => ({
  key: 'wieza',
  pos: [TOWER.x, sumMs * YS, 0.3],
  text,
  style: 'value',
  color: 'accent',
  anchor: 'bottom',
  tags: ['sesje'],
  opacity,
});

/** Plastry średniej: plaster j stoi na miejscu słupka j (wysokość = średnia). */
const SLICE_W = 0.5;
function sliceAtBar(j: number, m: number): { pos: [number, number, number]; size: [number, number, number] } {
  return { pos: [barX(j, N), (m * YS) / 2, 0.3], size: [SLICE_W, m * YS, 0.45] };
}
function sliceInTower(j: number, m: number): { pos: [number, number, number]; size: [number, number, number] } {
  return { pos: [TOWER.x, (j - 0.5) * m * YS, 0.3], size: [TOWER.w, m * YS, 0.45] };
}
function sliceItem(j: number, m: number, at: { pos: [number, number, number]; size: [number, number, number] }, opacity = 1): BlockItem {
  return { key: `p${j}`, pos: at.pos, size: at.size, color: 'accent', opacity, tags: ['srednia'], info: `plaster ${fmtInt(j)}: ${ms2(m)} ms` };
}

/** Wiersze opisu w kroku 8: (numer, tag symbolu, tekst). */
function readRows(s: State): Array<{ tag: string; text: string }> {
  const n = s.x.length;
  return [
    { tag: SYMTAG.xi, text: `1 · ${SYM.xi} — jedna liczba: czas klatki sesji numer i` },
    { tag: SYMTAG.range, text: `2 · i = 1 … n — zakres pętli: od 1. do ${fmtInt(n)}. sesji` },
    { tag: SYMTAG.sigma, text: `3 · Σ — dodaj wszystkie: ${ms1(total(s.x))} ms` },
    { tag: SYMTAG.inv, text: `4 · 1/n — podziel przez liczbę sesji: ${ms2(meanOf(s.x))} ms` },
    { tag: SYMTAG.xbar, text: `5 · ${SYM.xbar} — nazwa wyniku: średnia z x` },
  ];
}

const MU_LEGEND = `przerywana linia μ: cała Arena (zna ją tylko generator) — ${fmtNum(MU, 2)} ms`;

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

function view(s: State): SceneSpec {
  const n = s.x.length;
  const m = meanOf(s.x);
  switch (s.phase) {
    case 'pytanie':
      return compose({ cam: CAM, topMs: 30, bars: [], labels: [], symbols: [], ticks: 'num', caption: `Wczorajszy log z Areny: ${sesji(n)}. Słupki pojawią się w pierwszym kroku.` });
    case 'log': {
      const b = plainBars(s.x, CAM);
      return compose({ cam: CAM, topMs: 30, bars: b.bars, labels: b.labels, symbols: [], ticks: 'num', caption: 'Każdy słupek to jedna sesja; wysokość — jej czas klatki. Kolejność taka jak w logu.' });
    }
    case 'wzor': {
      const b = plainBars(s.x, CAM);
      const ml = meanLine(m, false);
      return compose({
        cam: CAM,
        topMs: 30,
        bars: b.bars,
        lines: [ml.line],
        labels: [...b.labels, ...lineLabels([ml.label], LABEL_X.plain, ppuOf(CAM))],
        symbols: [],
        ticks: 'num',
        caption: 'Pozioma linia stoi na wysokości średniej. Najedź na składnik wzoru albo na słupek.',
      });
    }
    case 'zmiana': {
      const v = shownValues(s);
      const top = axisTop(Math.max(...v));
      const cam = chartCam(top);
      const b = plainBars(v, cam, JAM_SESSION);
      const ml = meanLine(meanOf(v), false);
      return compose({
        cam,
        topMs: top,
        bars: b.bars,
        lines: [hLine('stara', m, 'muted', { width: 1.5, tags: ['stara'] }), ml.line],
        labels: [...b.labels, ...lineLabels([ml.label], LABEL_X.plain, ppuOf(cam))],
        symbols: [],
        ticks: 'num',
        caption: `Pomarańczowy słupek: sesja ${fmtInt(JAM_SESSION)} po zmianie. Cienka przygaszona linia: średnia przed zmianą.`,
      });
    }
    case 'indeks': {
      const sel = s.sel ?? INDEX_DEFAULT;
      const b = plainBars(s.x, CAM, sel);
      const ml = meanLine(m, false);
      return compose({
        cam: CAM,
        topMs: 30,
        bars: b.bars,
        lines: [ml.line],
        labels: [...b.labels, ...lineLabels([ml.label], LABEL_X.plain, ppuOf(CAM))],
        symbols: symbolBar(1, CAM, { xiTags: [`x${sel}`] }),
        ticks: 'idx',
        caption: `Pod słupkami indeksy. Pomarańczowy słupek to ${xSub(sel)} — sesja numer ${fmtInt(sel)} w logu.`,
      });
    }
    case 'suma': {
      const cam = towerCam(s);
      const T = total(s.x);
      return compose({
        cam,
        topMs: towerTop(s),
        bars: towerItems(s.x),
        labels: [towerLabel(T, `suma: ${ms1(T)} ms`), nLabel(n, cam)],
        symbols: symbolBar(2, cam),
        ticks: 'none',
        caption: `Wieża z prawej to wszystkie ${sesji(n)} ułożone jedna na drugiej. Jej wysokość to suma czasów.`,
      });
    }
    case 'srednia': {
      const ml = meanLine(m, true);
      return compose({
        cam: CAM,
        topMs: 30,
        bars: barItems(s.x, { color: () => 'blueSoft', opacity: () => 0.45 }),
        slices: Array.from({ length: n }, (_, k) => sliceItem(k + 1, m, sliceAtBar(k + 1, m))),
        lines: [ml.line],
        labels: [...lineLabels([ml.label], LABEL_X.plain, ppuOf(CAM)), nLabel(n, CAM)],
        symbols: symbolBar(3, CAM),
        ticks: 'idx',
        caption: 'Z przodu równe plastry pociętej wieży, za nimi przygaszone słupki z logu. Suma jest ta sama.',
      });
    }
    case 'daszek':
    case 'czytanie': {
      const b = plainBars(s.x, CAM);
      const ml = meanLine(m, true);
      const mu = muLine();
      const rows = s.phase === 'czytanie' ? readRows(s).map((r, k) => underBar(`opis-${k + 1}`, k, r.text, CAM, [r.tag])) : [underBar('legenda', 0, MU_LEGEND, CAM, ['mu'])];
      return compose({
        cam: CAM,
        topMs: 30,
        bars: b.bars,
        dots: dotItems(otherMeans(s), n),
        lines: [mu.line, ml.line],
        labels: [...b.labels, ...lineLabels([ml.label, mu.label], LABEL_X.dots, ppuOf(CAM)), nLabel(n, CAM), ...rows],
        symbols: symbolBar(s.phase === 'czytanie' ? 3 : 4, CAM),
        ticks: 'idx',
        caption:
          s.phase === 'daszek'
            ? `Kropki obok wykresu: średnie ${OTHER_SETS} innych zestawów po ${sesjiDop(n)}. Przerywana linia: μ, prawdziwa średnia całej Areny.`
            : 'Pod paskiem symboli kolejność czytania: od jednej liczby do nazwy wyniku.',
      });
    }
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: słupki rosną z podłogi po kolei. */
function logFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const grow = next.x.map((_, k) => phase(t, 0.07 * k, 0.07 * k + 0.35));
  const vals = next.x.map((v, k) => v * grow[k]);
  const bars = barItems(vals).map((b, k) => ({ ...b, info: `sesja ${fmtInt(k + 1)}: ${ms1(next.x[k])} ms` }));
  const labels = valueLabels(next.x, (i) => grow[i - 1] >= 1);
  return compose({ cam: CAM, topMs: 30, bars, labels, symbols: [], ticks: 'num', caption: 'Słupki sesji wyrastają po kolei.' });
}

/** Krok 5: kamera się oddala, słupki po kolei odrywają się i układają w wieżę; licznik rośnie. */
function sumFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const n = next.x.length;
  const pc = phase(t, 0, 0.2);
  const cam = lerpCamera(CAM, towerCam(next), pc);
  const topMs = lerp(30, towerTop(next), pc);
  const tower = towerItems(next.x);
  const prevSel = prev.sel ?? INDEX_DEFAULT;
  const bars = barItems(next.x, { color: (i) => (i === prevSel && pc < 1 ? 'orange' : 'blue') });
  let arrived = 0;
  const items = bars.map((b, k) => {
    const q = phase(t, 0.2 + 0.07 * k, 0.2 + 0.07 * (k + 1));
    if (q >= 1) arrived = k + 1;
    const tb = tower[k];
    const sa = b.size as [number, number, number];
    const sb = tb.size as [number, number, number];
    return { ...tb, pos: lerp3(b.pos, tb.pos, q), size: lerp3(sa, sb, q), color: q > 0 ? tb.color : b.color };
  });
  const sums = partialSums(next.x);
  // podpisy wartości gasną od razu: przy oddalaniu kamery słupki się zagęszczają i podpisy weszłyby na siebie
  const labels: LabelItem[] = [nLabel(n, cam, AREA_STEPS, pc)];
  if (arrived > 0) labels.push(towerLabel(sums[arrived - 1], `suma: ${ms1(sums[arrived - 1])} ms`));
  return compose({
    cam,
    topMs,
    bars: items,
    labels,
    symbols: [...symbolBar(1, cam), ...symbolBar(2, cam, { only: 2, opacity: pc })],
    ticks: pc < 0.5 ? 'idx' : 'none',
    caption: 'Słupki układają się w wieżę; licznik nad nią pokazuje sumę tych, które już dotarły.',
  });
}

/** Krok 6: wieżę tną równe cięcia, plastry wracają na miejsca słupków, kamera wraca. */
function meanFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const n = next.x.length;
  const m = meanOf(next.x);
  const T = total(next.x);
  const pa = phase(t, 0, 0.25);
  const pb = phase(t, 0.25, 0.85);
  const pc = phase(t, 0.85, 1);
  const cam = lerpCamera(towerCam(next), CAM, pb);
  const topMs = lerp(towerTop(next), 30, pb);
  const bars =
    pa < 1
      ? towerItems(next.x, 1 - pa)
      : barItems(next.x, { color: () => 'blueSoft', opacity: () => 0.45 * pc });
  const slices = Array.from({ length: n }, (_, k) => {
    const a = sliceInTower(k + 1, m);
    const b = sliceAtBar(k + 1, m);
    return sliceItem(k + 1, m, { pos: lerp3(a.pos, b.pos, pb), size: lerp3(a.size, b.size, pb) }, pa);
  });
  const cutOpacity = pa * (1 - pb);
  const cuts: LineSeries[] = Array.from({ length: n - 1 }, (_, k) => ({
    key: `ciecie-${k + 1}`,
    points: [
      [TOWER.x - TOWER.w / 2 - 0.6, (k + 1) * m * YS, 0.6],
      [TOWER.x + TOWER.w / 2 + 0.6, (k + 1) * m * YS, 0.6],
    ],
    color: 'ink',
    width: 2,
    opacity: cutOpacity,
  }));
  const ml = meanLine(m, true, pc);
  return compose({
    cam,
    topMs,
    bars,
    slices,
    lines: [...cuts.filter(() => cutOpacity > 0), ml.line],
    labels: [
      towerLabel(T, `suma: ${ms1(T)} ms`, 1 - pb),
      ...lineLabels([ml.label], LABEL_X.plain, ppuOf(cam), pc),
      nLabel(n, cam),
    ],
    symbols: [...symbolBar(2, cam), ...symbolBar(3, cam, { only: 3, opacity: pc })],
    ticks: pb < 0.5 ? 'none' : 'idx',
    caption: pb <= 0 ? `Wieżę tniemy na ${fmtInt(n)} równych plastrów.` : 'Plastry wracają na miejsca słupków.',
  });
}

/** Krok 8: elementy wzoru rozświetlają się po kolei, pod paskiem dopisuje się opis. */
function readFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = view(next);
  const rows = readRows(next);
  const k = Math.min(rows.length - 1, Math.floor(t * rows.length));
  const fade = ease((t * rows.length - k) / 0.3);
  const actors = base.actors.map((a) => {
    if (a.kind !== 'labels' || a.id !== 'podpisy') return a;
    return { ...a, items: a.items.flatMap((l) => {
      const r = /^opis-(\d)$/.exec(String(l.key));
      if (!r) return [l];
      const j = Number(r[1]) - 1;
      return j < k ? [l] : j === k ? [{ ...l, opacity: fade }] : [{ ...l, opacity: 0 }];
    }) };
  });
  return { ...base, actors, emphasize: [rows[k].tag], caption: `Element ${fmtInt(k + 1)} z ${fmtInt(rows.length)}: ${rows[k].text.split(' — ')[1]}.` };
}

// ───────────────────────────── wzory ─────────────────────────────

const nTerm = (n: number, label = 'liczba sesji') => ({ label, value: n, text: fmtInt(n), tag: 'n' });
const sumTerm = (T: number, label = 'suma wszystkich czasów') => ({ label, value: T, text: ms1(T), tag: 'sesje' });

function meanFormula(x: number[], label: string, sumLabel?: string, nLabelText?: string): LiveFormula {
  const T = total(x);
  return { result: { label, value: T / x.length, text: ms2(T / x.length), tag: 'srednia' }, expr: [sumTerm(T, sumLabel), '/', nTerm(x.length, nLabelText)] };
}

/** Zmiana czasu sesji 7 słowami: „rośnie o 20 ms”, „maleje o 5 ms”, „nie zmienia się”. */
function changeWords(d: number): string {
  if (Math.abs(d) < 1e-9) return 'nie zmienia się';
  return d > 0 ? `rośnie o ${fmtNum(d, 1)} ms` : `maleje o ${fmtNum(-d, 1)} ms`;
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictJam: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_JAM,
  title: 'o ile wzrośnie średnia',
  prompt: `Średnia z ${sesjiDop(N)} stoi na scenie jako pozioma linia. **Sesja ${fmtInt(JAM_SESSION)} się zacięła — jej czas klatki rośnie o ${fmtInt(JAM_DELTA)} ms. O ile wzrośnie średnia?** Wpisz liczbę w milisekundach.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Średnia to suma podzielona przez liczbę sesji. Co dzieje się z sumą, gdy jedna sesja rośnie?',
    `Suma rośnie dokładnie o tyle, o ile rośnie sesja ${fmtInt(JAM_SESSION)}. Liczba sesji się nie zmienia.`,
    `zmiana średniej = zmiana sumy / liczba sesji = ${fmtInt(JAM_DELTA)} / ${fmtInt(N)} = ${fmtNum(JAM_DELTA / N, 2)} ms.`,
  ],
  explanation: `Zmiana jednej sesji rozkłada się na wszystkie ${sesji(N)}: suma rośnie o ${fmtInt(JAM_DELTA)} ms, ale dzielimy ją przez ${fmtInt(N)}.`,
  reveal(answer, state) {
    const s = state as State;
    const n = s.x.length;
    const truth = JAM_DELTA / n;
    const g = num(Number(answer), NaN);
    const v = Number.isFinite(g) ? jamVerdict(g, truth) : 'daleko';
    const m = meanOf(s.x);
    let comment: string;
    if (v === 'trafione') comment = `Tak: suma rośnie o ${fmtInt(JAM_DELTA)} ms, a dzielimy ją przez ${fmtInt(n)}. Jedna sesja to tylko jedna z ${fmtInt(n)} części średniej.`;
    else if (Math.abs(g - JAM_DELTA) <= 0.05) comment = `To najczęstsza odpowiedź: „średnia rośnie o tyle, o ile rośnie sesja”. Ale o ${fmtInt(JAM_DELTA)} ms rośnie suma, a średnia to suma podzielona przez ${fmtInt(n)}.`;
    else if (Math.abs(g - JAM_DELTA / 2) <= 0.05) comment = `Połowa zmiany wyszłaby przy dwóch sesjach. Tu sesji jest ${fmtInt(n)}, więc zmiana sumy dzieli się przez ${fmtInt(n)}.`;
    else comment = `Policz przez sumę: suma rośnie o ${fmtInt(JAM_DELTA)} ms, liczba sesji zostaje ${fmtInt(n)}.`;
    return { truthText: `${fmtNum(truth, 2)} ms (średnia: ${ms2(m)} → ${ms2(m + truth)} ms)`, verdict: v, comment };
  },
  samples: { correct: JAM_DELTA / N, wrong: JAM_DELTA },
};

const predictHat: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_HAT,
  title: 'inne sesje, inna średnia?',
  prompt: `Bierzemy inne ${sesji(N)} z tej samej Areny: generator losowy startuje z innego [[ziarno|ziarna]] (seed), czyli innej liczby startowej. **Ich średnia wyjdzie:**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'dokładnie taka sama jak nasza' },
      { id: 'b', text: `trochę inna — zwykle w granicach ${fmtInt(NEAR_MS[0])}–${fmtInt(NEAR_MS[1])} ms od naszej` },
      { id: 'c', text: 'zupełnie dowolna' },
    ],
  },
  hints: [
    'Inne sesje to inny sprzęt i inne chwile gry. Czy wszystkie czasy mogą wyjść takie same?',
    'Każda sesja trochę się różni, ale wszystkie pochodzą z tej samej Areny.',
    'Średnia z innych sesji będzie inna, ale niedaleko: pojedyncze sesje różnią się o kilka ms, a średnia z kilku sesji wygładza te różnice.',
  ],
  explanation: 'Średnia zależy od tego, które sesje trafiły do logu. Z tej samej Areny wychodzą średnie podobne, ale nie identyczne.',
  reveal(answer, state) {
    const s = state as State;
    const om = otherMeans(s);
    const [lo, hi] = minMax(om);
    const m = meanOf(s.x);
    const within = om.filter((v) => Math.abs(v - m) <= NEAR_MS[1]).length;
    const truthText = `trochę inna: ${fmtInt(OTHER_SETS)} średnich z innych zestawów wyszło od ${ms2f(lo)} do ${ms2f(hi)} ms`;
    let tail = `${fmtInt(within)} z ${fmtInt(OTHER_SETS)} różni się od naszych ${ms2(m)} ms najwyżej o ${fmtInt(NEAR_MS[1])} ms.`;
    // „Zwykle” jest prawdą z rachunku; przy tym ziarnie nasza średnia sama mogła wypaść daleko od μ — mówimy to wprost.
    if (within < OTHER_SETS * 0.75) {
      tail +=
        Math.abs(m - MU) > typicalSpread(s.x.length)
          ? ` Tym razem to mniej niż zwykle, bo nasza średnia sama leży dość daleko od prawdziwej (${fmtNum(MU, 2)} ms), a inne średnie skupiają się wokół prawdziwej. Właśnie przed tym ostrzega daszek.`
          : ' Tym razem to mniej niż zwykle: losowanie rozrzuciło inne zestawy szerzej niż typowo.';
    }
    if (answer === 'b') return { truthText, verdict: 'trafione', comment: `Tak: inne sesje dają inną sumę, ale pochodzą z tej samej Areny, więc średnia wychodzi podobna, a nie identyczna. ${tail}` };
    if (answer === 'a') return { truthText, verdict: 'daleko', comment: `Inne sesje to inne liczby, więc i inna suma. ${tail}` };
    return { truthText, verdict: 'daleko', comment: `Średnia nie jest dowolna: wszystkie sesje pochodzą z tej samej Areny. ${tail}` };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'log',
    title: `${fmtInt(N)} sesji, ${fmtInt(N)} liczb`,
    what: (s) => {
      const [lo, hi] = minMax(s.x);
      return `Na scenie log z wczoraj: ${sesji(s.x.length)} w Arenie. Każda sesja to jeden słupek, a jego wysokość to jedna liczba — czas klatki tej sesji w milisekundach, jeden na całą sesję: od ${ms1(lo)} do ${ms1(hi)} ms. Kolejność słupków jest taka jak w logu.\n\nTak zbudowana jest każda lekcja. Karta ma dwa pola: „Co robimy” mówi, co dzieje się na scenie, „Po co” — czemu krok służy i co z niego wynika dla następnego. „Dalej” i „Wstecz” przechodzą między krokami. W zakładkach obok czekają: Piaskownica (sam ustawiasz suwaki), Pułapki, Zadania i Ściąga.`;
    },
    why: (s) =>
      `Każdy wzór w tej lekcji to przepis, co zrobić z tymi ${fmtInt(s.x.length)} liczbami. Zanim przeczytamy symbole, trzeba wiedzieć, na czym działają: jedna sesja — jedna liczba.`,
    apply: (s) => ({ ...s, phase: 'log' }),
    animate: { duration: 3, frame: (p, q, t) => logFrame(p, q, t), lead: 'Wczytujemy log z wczoraj: sesje z Areny po kolei.' },
  },
  {
    id: 'wzor',
    title: 'Wzór słowny i żywe liczby',
    what: (s) => {
      const T = total(s.x);
      const n = s.x.length;
      return `Dodajemy czasy wszystkich ${sesjiDop(n)} i dzielimy przez ich liczbę: ${ms1(T)} / ${fmtInt(n)} = ${ms2(T / n)}. Wynik to [[średnia]] (mean) — pozioma linia na wysokości ${ms2(T / n)} ms. Pod kartą stoi ten sam rachunek jako [[wzór słowny]] (word formula): najpierw słowa, potem liczby z tej sceny.\n\nNajedź na składnik wzoru — podświetlą się słupki, które liczy. Najedź na słupek — podświetli się składnik.`;
    },
    why: () =>
      'Tak wygląda każdy wzór w kompendium: przepis słowami, a obok liczby z bieżącej sceny, nigdy wpisane na sztywno. Inne dane dadzą inne liczby we wzorze. Następny krok pozwoli to sprawdzić na jednej sesji.',
    formulas: (s) => [{ ...meanFormula(s.x, 'średnia'), note: 'Najedź na składnik wzoru: na scenie podświetlą się słupki, które liczy. Działa też w drugą stronę.' }],
    apply: (s) => ({ ...s, phase: 'wzor' }),
  },
  {
    id: 'zmiana',
    title: 'Zgadnij, zanim klikniesz',
    what: (s) => {
      const v = shownValues(s);
      const d = round1(v[JAM_SESSION - 1] - s.x[JAM_SESSION - 1]);
      const T0 = total(s.x);
      const T1 = total(v);
      return `Sesja ${fmtInt(JAM_SESSION)} się zacięła: jej czas klatki ${changeWords(d)} (z ${ms1(s.x[JAM_SESSION - 1])} na ${ms1(v[JAM_SESSION - 1])} ms). Jej słupek jest pomarańczowy; zmianę ustawiasz suwakiem pod kartą. Suma wszystkich czasów zmienia się o tyle samo: z ${ms1(T0)} na ${ms1(T1)} ms. Średnia przesuwa się z ${ms2(meanOf(s.x))} na ${ms2(meanOf(v))} ms.`;
    },
    why: (s) =>
      `Pytanie przed krokiem to przewidywanie (predykcja): zapisujesz swoją odpowiedź, zanim zobaczysz wynik. Takie pytania czekają w wielu lekcjach — pokazują uczciwie, ile była warta intuicja.\n\nJedna sesja to tylko jedna z ${fmtInt(s.x.length)} części sumy, więc zmiana średniej = zmiana jednej sesji / liczba sesji. Przesuń suwak: wzór liczy się na żywo. Od następnego kroku wracamy do danych z logu.`,
    predict: predictJam,
    controls: ['zmiana'],
    formulas: (s) => {
      const v = shownValues(s);
      const n = s.x.length;
      const d = round1(v[JAM_SESSION - 1] - s.x[JAM_SESSION - 1]);
      return [
        {
          result: { label: 'zmiana średniej', value: d / n, text: fmtNum(d / n, 2), tag: 'srednia' },
          expr: [{ label: `zmiana czasu sesji ${fmtInt(JAM_SESSION)}`, value: d, text: fmtNum(d, 1), tag: `x${JAM_SESSION}` }, '/', nTerm(n)],
        },
        meanFormula(v, 'nowa średnia', 'nowa suma wszystkich czasów'),
      ];
    },
    apply: (s, env) => {
      const d = num(env.params.zmiana, JAM_DELTA);
      return { ...s, phase: 'zmiana', delta: d };
    },
  },
  {
    id: 'indeks',
    title: 'Indeks: numer kolejny',
    what: (s) => {
      const sel = s.sel ?? INDEX_DEFAULT;
      const n = s.x.length;
      return `Pod słupkami stoją teraz podpisy ${xSub(1)} … ${xSub(n)}. Mała liczba przy literze to [[indeks]] (index, subscript): numer sesji w logu. Suwak „i” pod kartą wybiera sesję; jej słupek jest pomarańczowy: ${xSub(sel)} = ${ms1(s.x[sel - 1])} ms, czyli czas klatki sesji numer ${fmtInt(sel)}. W pasku symboli u góry pojawił się zapis ${SYM.xi}.`;
    },
    why: (s) =>
      `Jeden zapis ${SYM.xi} mówi naraz o wszystkich sesjach: „czas klatki sesji numer i”, a za i wstawiasz 1, 2, … ${fmtInt(s.x.length)}. ${xSub(INDEX_DEFAULT)} to nie „${fmtInt(INDEX_DEFAULT)} razy x”, tylko wartość ${fmtInt(INDEX_DEFAULT)}. sesji w logu — w Pythonie \`x[${fmtInt(INDEX_DEFAULT - 1)}]\`, bo Python liczy od zera. Indeks to numer w kolejności zapisu, a nie miejsce w szeregu od najmniejszego (więcej w Pułapkach). W następnym kroku dodamy wszystkie ${SYM.xi} naraz.`,
    controls: ['i'],
    formulas: (s) => {
      const sel = s.sel ?? INDEX_DEFAULT;
      return [
        {
          result: { label: xSub(sel), value: s.x[sel - 1], text: ms1(s.x[sel - 1]), tag: `x${sel}` },
          expr: [{ label: `czas klatki sesji numer ${fmtInt(sel)}`, value: s.x[sel - 1], text: `${ms1(s.x[sel - 1])} ms z logu`, tag: `x${sel}` }],
          note: `${SYM.xi} = czas klatki sesji numer i. Przesuń suwak „i”, a zmieni się i podświetlony słupek, i liczba.`,
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'indeks', delta: null, sel: Math.min(s.x.length, Math.max(1, Math.round(num(env.params.i, INDEX_DEFAULT)))) }),
  },
  {
    id: 'suma',
    title: 'Σ: dodaj wszystkie',
    what: (s) => {
      const p = partialSums(s.x);
      const n = s.x.length;
      return `Słupki po kolei odrywają się i układają jeden na drugim w wieżę z prawej; kamera się oddala, żeby wieża się zmieściła. Licznik nad wieżą rośnie: ${ms1(p[0])} → ${ms1(p[1])} → … → ${ms1(p[n - 1])} ms. Grecka litera Σ (sigma) to [[suma]] (sum): „dodaj wszystkie”. Liczby pod nią i nad nią to zakres: od i = 1 do n. Litera n to [[liczebność]] (sample size, n): ile wartości bierze udział w rachunku — tu n = ${fmtInt(n)}.`;
    },
    why: (s) =>
      `Σ to pętla \`for\`, którą piszesz codziennie: suma = 0; dla i od 1 do n: suma = suma + ${SYM.xi}. Zakres pod Σ i nad nią to zakres tej pętli. Wysokość wieży to wynik: ${ms1(total(s.x))} ms. W następnym kroku potniemy wieżę na równe części.`,
    formulas: (s) => {
      const T = total(s.x);
      const expr: LiveFormula['expr'] = [];
      s.x.forEach((v, k) => {
        if (k > 0) expr.push('+');
        expr.push({ label: xSub(k + 1), value: v, text: ms1(v), tag: `x${k + 1}` });
      });
      return [
        {
          result: { label: `${sumRange(1, s.x.length)} ${SYM.xi} (suma)`, value: T, text: ms1(T), tag: 'sesje' },
          expr,
          note: 'Ten sam rachunek jako pętla: `suma = 0; dla i od 1 do n: suma = suma + xᵢ`.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'suma', sel: null }),
    animate: { duration: 6, frame: (p, q, t) => sumFrame(p, q, t), lead: 'Słupki odrywają się po kolei i układają w wieżę.' },
  },
  {
    id: 'srednia',
    title: 'Kreska nad literą: średnia z',
    what: (s) => {
      const n = s.x.length;
      return `Wieżę tniemy poziomo na ${fmtInt(n)} równych plastrów i odsyłamy je na miejsca słupków. Każdy plaster ma ${ms2(meanOf(s.x))} ms; za plastrami stoją przygaszone słupki z logu. W pasku symboli: ${SYM.xbar} = 1/n · Σ ${SYM.xi}. Kreskę nad literą czytamy „średnia z”: ${SYM.xbar} to „średnia z x”.`;
    },
    why: (s) => {
      const n = s.x.length;
      const m = meanOf(s.x);
      return `Średnia to wysokość, którą miałaby każda sesja, gdyby wszystkie były równe, a suma została ta sama: ${fmtInt(n)} × ${ms2(m)} = ${ms1(total(s.x))}. Zapis „1/n ·” znaczy po prostu „podziel przez n”. W następnym kroku zapytamy, co ta liczba mówi o całej Arenie.`;
    },
    formulas: (s) => [{ ...meanFormula(s.x, `${SYM.xbar} (średnia z x)`, 'Σ xᵢ (suma)', 'n (liczba sesji)'), note: `Czytamy: „${SYM.xbar} = jedna n-ta sumy x od pierwszego do n-tego”, czyli suma podzielona przez n.` }],
    apply: (s) => ({ ...s, phase: 'srednia' }),
    animate: { duration: 5, frame: (p, q, t) => meanFrame(p, q, t), lead: 'Tniemy wieżę na równe plastry.' },
  },
  {
    id: 'daszek',
    title: 'Daszek: oszacowanie',
    what: (s) => {
      const [lo, hi] = minMax(otherMeans(s));
      const n = s.x.length;
      return `Losujemy ${fmtInt(OTHER_SETS)} innych zestawów po ${sesjiDop(n)} z tej samej Areny. Każda kropka obok wykresu to średnia jednego zestawu: najmniejsza ${ms2f(lo)} ms, największa ${ms2f(hi)} ms. Przerywana linia to μ (grecka litera „mi”): prawdziwa średnia całej Areny, ${fmtNum(MU, 2)} ms. W prawdziwych danych jej nie znamy — tu zna ją tylko generator.\n\nNasze ${ms2(meanOf(s.x))} ms to [[oszacowanie]] (estimate) tej nieznanej liczby. W symbolach: ${SYM.muhat} = ${SYM.xbar}. Daszek nad literą czytamy „oszacowanie z naszych danych”.`;
    },
    why: (s) => {
      const n = s.x.length;
      const [b0, b1] = band(n);
      return `Daszek ostrzega: ta liczba pochodzi z naszych ${sesjiDop(n)} i przy innych danych byłaby inna. Rachunek bez losowania (rozwija go lekcja 6.1): typowy rozrzut średniej z ${sesjiDop(n)} to około ${fmtNum(typicalSpread(n), 1)} ms, więc mniej więcej ${BAND_TXT} takich średnich wypada między ${fmtNum(b0, 1)} a ${fmtNum(b1, 1)} ms.\n\nInne sesje dostaniesz też przyciskiem „nowe ziarno” w pasku nad lekcją. [[ziarno|Ziarno]] (seed) to liczba startowa generatora losowego: to samo ziarno daje te same sesje. W ostatnim kroku przeczytamy cały wzór od środka.`;
    },
    predict: predictHat,
    formulas: (s) => {
      const n = s.x.length;
      const [lo, hi] = minMax(otherMeans(s));
      const ts = Math.round(typicalSpread(n) * 100) / 100;
      const spreadTerm = { label: `typowy rozrzut średniej z ${sesjiDop(n)}`, value: ts, text: fmtNum(ts, 2) };
      const muTerm = { label: 'μ (cała Arena)', value: MU, text: fmtNum(MU, 2), tag: 'mu' };
      return [
        {
          ...meanFormula(s.x, `${SYM.muhat} (oszacowanie średniej całej Areny)`, `suma czasów naszych ${sesjiDop(n)}`, 'liczba sesji'),
          note: `${SYM.muhat} = ${SYM.xbar}: oszacowanie liczymy tak samo jak średnią z naszych sesji. Z danych: najmniejsza z ${fmtInt(OTHER_SETS)} średnich innych zestawów to ${ms2f(lo)} ms, największa ${ms2f(hi)} ms.`,
        },
        { result: { label: 'dolny brzeg (bez losowania)', value: MU - 2 * ts, text: fmtNum(MU - 2 * ts, 1) }, expr: [muTerm, '−', '2', '×', spreadTerm] },
        {
          result: { label: 'górny brzeg (bez losowania)', value: MU + 2 * ts, text: fmtNum(MU + 2 * ts, 1) },
          expr: [muTerm, '+', '2', '×', spreadTerm],
          note: `Między tymi brzegami wypada mniej więcej ${BAND_TXT} średnich z tylu sesji — rachunek z ustawień świata, bez losowania.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'daszek' }),
  },
  {
    id: 'czytanie',
    title: 'Czytanie wzoru od środka',
    what: (s) => {
      const n = s.x.length;
      const T = total(s.x);
      return `Elementy wzoru ${SYM.xbar} = 1/n · Σ ${SYM.xi} rozświetlają się po kolei, od środka: (1) ${SYM.xi} — jedna liczba, czas klatki jednej sesji; (2) i = 1 pod Σ i n nad nią — pętla biegnie od pierwszej do ${fmtInt(n)}. sesji; (3) Σ — dodaj je: ${ms1(T)} ms; (4) 1/n — podziel przez ${fmtInt(n)}; (5) ${SYM.xbar} — nazwa wyniku: średnia z x.\n\nOdpowiedź na pytanie lekcji: wzór każe dodać ${fmtInt(n)} czasów sesji i podzielić przez ${fmtInt(n)}: ${ms1(T)} / ${fmtInt(n)} = ${ms2(T / n)} ms. To oszacowanie (${SYM.muhat}), a nie prawda o Arenie: ${fmtNum(MU, 2)} ms zna tylko generator.`;
    },
    why: () =>
      'Ta kolejność — od tego, co jest jedną liczbą, przez zakres i działanie, do nazwy wyniku — działa dla każdego wzoru w kompendium. Nieznany symbol znajdziesz w Słowniku (tłumacz symboli), a w zakładce Ściąga każdej lekcji czeka widok „w symbolach”, zawsze obok wzoru słownego.',
    formulas: (s) => [{ ...meanFormula(s.x, `${SYM.xbar} (średnia z x)`, 'Σ xᵢ (suma)', 'n (liczba sesji)'), note: `To samo co ${SYM.muhat}: oszacowanie średniej całej Areny z naszych danych.` }],
    apply: (s) => ({ ...s, phase: 'czytanie' }),
    animate: { duration: 6, frame: (p, q, t) => readFrame(p, q, t), lead: 'Rozświetlamy po kolei elementy wzoru, od środka na zewnątrz.' },
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 0.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem: suma 10 sesji dokładnie 204,0 ms (średnia 20,4), wszystkie wartości różne
 * i w przedziale 15–27 ms, x₃ różne od trzeciej najmniejszej (pułapka 1). Kryteria: test „przebieg domyślny”.
 */
export const DEFAULT_SEED_0_1 = 1084;

const lesson: Lesson<State> = {
  id: '0.1',
  title: `Co każe policzyć ${SYM.xbar} = (1/n) · Σ ${SYM.xi}?`,
  part: 0,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_0_1,
  question: (s) =>
    `W dokumentacji metryki czasu klatki w Arenie stoi: \`${SYM.xbar} = (1/n) · ${sumRange(1, 'n')} ${SYM.xi}\`, gdzie ${SYM.xi} to czas klatki i-tej sesji. Masz log z wczoraj: ${sesji(s.x.length)} w Arenie.\n\n**Co dokładnie każe policzyć ten zapis, ile wyjdzie i czy to jest „prawdziwy” czas klatki Areny?**`,
  params: [
    {
      id: 'zmiana',
      label: `Zmiana czasu klatki sesji ${fmtInt(JAM_SESSION)}`,
      help: 'O ile milisekund zmienia się czas klatki jednej sesji. Pozostałe sesje zostają bez zmian.',
      kind: 'slider',
      default: JAM_DELTA,
      min: DELTA_SLIDER.min,
      max: DELTA_SLIDER.max,
      step: DELTA_SLIDER.step,
      format: (v) => `${v > 0 ? '+' : ''}${fmtNum(v, 1)} ms`,
    },
    {
      id: 'i',
      label: 'Indeks i (numer sesji)',
      kind: 'slider',
      default: INDEX_DEFAULT,
      min: 1,
      max: N,
      step: 1,
      format: (v) => `i = ${fmtInt(v)}: ${xSub(Math.round(v))}`,
    },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: wartości na słupkach w danym stanie. */
export const valuesOf = shownValues;
export { barW };
