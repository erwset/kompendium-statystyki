/**
 * LEKCJA 1.11 „Korelacja rangowa (Spearman, Kendall)” — zależność jest pewna, a korelacja tylko 0,58?
 *
 * Układ plików lekcji:
 *   model.ts   — sześć sesji, świat 200 sesji z generatora Stacji, korelacje, pary zgodne i niezgodne,
 *   scene.ts   — dwa wykresy punktowe (wartości i rangi), paski trzech korelacji, przenikanie obrazów,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowanie 200 sesji (krzywa z zakrzywieniem z suwaka kroku 5 albo litera U w kroku 6).
 * Kroki 2–4 liczą wszystko ze stałych sześciu sesji (SIX_X, SIX_Y).
 */
import { ease, lerp3, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtPctPair, krotnie } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import { pearson, ranks, sortedCopy } from '../../stats/describe';
import {
  CAM_DIST,
  CURV,
  CURVATURE,
  DEFAULT_OPTS,
  DEFAULT_SEED_1_11,
  N_BIG,
  N_SIX,
  OFTEN_SHARE,
  RARE_SHARE,
  SIX_X,
  SIX_Y,
  SIX_Y_ALT_LAST,
  STEP_ORDER,
  STREAM_STEPS,
  corrs,
  drawPairs,
  howOften,
  pairCounts,
  pairList,
  spearmanShortcut,
  truth,
  type HowOften,
  type Pairs,
  type StepId,
} from './model';
import {
  BARS,
  LEFT,
  RIGHT,
  STEPS_VIEW,
  STEPS_LAYOUT,
  at,
  balls,
  barActors,
  barValues,
  pairsScene,
  cachedView,
  crossfade,
  numTicks,
  r2,
  r3,
  sesji,
  sesjiGen,
  sesjiLoc,
  titleLabel,
  xAxis,
  yAxis,
  type Chart,
  type CorrKey,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';
import { Rng } from '../../stats/rng';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** 200 sesji z generatora: krzywa (zakrzywienie `curvature`) albo litera U. */
  big: Pairs;
  shape: 'curved' | 'u';
  curvature: number;
}

export const PARAM_CURV = 'zakrzywienie';
export const PARAM_U = 'ksztaltU';
export const PREDICT_PAIRS = '1.11-p-pary';

const V = STEPS_VIEW;
const list = (xs: ArrayLike<number>): string => fmtList(Array.from(xs, (v) => fmtNum(v, 1)));

// liczby sześciu sesji (stałe)
const SIX = spearmanShortcut(SIX_X, SIX_Y);
const P6 = pearson(SIX_X, SIX_Y);
const P6_ALT = pearson(SIX_X, [...SIX_Y.slice(0, -1), SIX_Y_ALT_LAST]);
const PC6 = pairCounts(SIX_X, SIX_Y);
const K6 = (PC6.concordant - PC6.discordant) / PC6.pairs;
const PAIRS6 = pairList(SIX_X, SIX_Y);
const DISC6 = PAIRS6.filter((p) => p.sign < 0);
const SORTED_Y = sortedCopy(SIX_Y);
/** Remis z kroku 2: dwie równe wartości na miejscach 3 i 4. */
const TIE = [3, 4];

const sessionName = (i: number): string => `sesja ${fmtInt(i + 1)}`;
const discNames = fmtList(DISC6.map((p) => `${fmtInt(p.i + 1)} i ${fmtInt(p.j + 1)}`), 'oraz');

function setup(env: Env): State {
  return { phase: 'pytanie', big: drawPairs(env.rng(STREAM_STEPS), DEFAULT_OPTS), shape: 'curved', curvature: CURVATURE };
}

const curvOf = (env: Env): number => {
  const v = env.params[PARAM_CURV];
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(CURV.max, Math.max(CURV.min, v)) * 10) / 10 : CURVATURE;
};
const uOn = (env: Env): boolean => env.params[PARAM_U] !== false;

// ───────────────────────────── liczby 200 sesji ─────────────────────────────

/** Korelacje i pary sesji ze stanu (pamięć podręczna na obiekt danych). */
const memo = new WeakMap<Pairs, ReturnType<typeof bigNumbers>>();
function bigNumbers(d: Pairs) {
  const c = corrs(d.x, d.y);
  const pc = pairCounts(d.x, d.y);
  const [cPct, dPct] = fmtPctPair(pc.concordant / (pc.concordant + pc.discordant));
  return { ...c, ...pc, cPct, dPct, discShare: pc.discordant / pc.pairs, maxY: Math.max(...d.y), rx: ranks(d.x), ry: ranks(d.y) };
}
export function big(s: State): ReturnType<typeof bigNumbers> {
  let hit = memo.get(s.big);
  if (!hit) {
    hit = bigNumbers(s.big);
    memo.set(s.big, hit);
  }
  return hit;
}

// ───────────────────────────── obraz: 200 sesji ─────────────────────────────

const chartOf = (box: typeof LEFT, dx: [number, number], dy: [number, number]): Chart => ({ ...box, dx, dy });
interface BigOptions {
  ranks: boolean;
  bars: CorrKey[];
  counter: boolean;
  title: string;
  caption: string;
}

function bigScene(s: State, o: BigOptions): SceneSpec {
  const nb = big(s);
  const vals: Partial<Record<CorrKey, number>> = {};
  for (const k of o.bars) vals[k] = nb[k];
  return pairsScene(STEPS_LAYOUT, s.big.x, s.big.y, {
    u: s.shape === 'u',
    ranks: o.ranks,
    bars: barValues(vals, r2),
    counter: o.counter ? `pary sesji: zgodne ${nb.cPct}, niezgodne ${nb.dPct} (z ${fmtInt(nb.pairs)} par)` : null,
    title: o.title,
    caption: o.caption,
  }, o.ranks ? nb.rx : undefined, o.ranks ? nb.ry : undefined);
}

// ───────────────────────────── obraz: sześć sesji ─────────────────────────────

const L6 = chartOf(LEFT, [0, 7], [0, 45]);
const R6 = chartOf(RIGHT, [0.5, N_SIX + 0.5], [0.5, N_SIX + 0.5]);
const COLS = [-5.4, -3.0, -0.6, 1.8, 4.2, 6.6];
const ROW_Y = [-1.0, -1.7, -2.4, -3.1, -3.8];
const COUNTER_Y = -4.5;

interface SixOptions {
  /** Postęp przeskoku każdej kulki na wykres rang (0 = jeszcze na wartościach, 1 = na miejscu). */
  jump: number[];
  /** Krycie tabelki rang (0…1). */
  table: number;
  /** Czy pokazać wiersz różnic rang. */
  diffs: boolean;
  /** Wzrost odcinka każdej pary (0…1), null — bez par. */
  pairs: number[] | null;
  counter: number;
  bars: Partial<Record<CorrKey, number>>;
  title: string;
  caption: string;
}

const sixInfo = (i: number): string => `${sessionName(i)}: ${fmtInt(SIX_X[i])} tys. obiektów, ${fmtInt(SIX_Y[i])} ms; rangi ${fmtInt(SIX.rx[i])} i ${fmtInt(SIX.ry[i])}`;
const rankPos = (i: number): Vec3 => at(R6, SIX.rx[i], SIX.ry[i]);

function tableLabels(o: SixOptions): LabelItem[] {
  if (o.table <= 0) return [];
  const rows: Array<[string, string, (i: number) => string]> = [
    ['obiekty (tys.)', 'x', (i) => fmtInt(SIX_X[i])],
    ['ranga obiektów', 'rx', (i) => fmtInt(SIX.rx[i])],
    ['czas klatki (ms)', 'y', (i) => fmtInt(SIX_Y[i])],
    ['ranga czasu', 'ry', (i) => fmtInt(SIX.ry[i])],
    ...(o.diffs ? [['różnica rang', 'd', (i: number) => fmtInt(SIX.diffs[i])] as [string, string, (i: number) => string]] : []),
  ];
  const op = o.table < 1 ? { opacity: o.table } : {};
  const out: LabelItem[] = [];
  rows.forEach(([head, key, cell], r) => {
    out.push({ key: `t-${key}`, pos: [BARS.nameX, ROW_Y[r], 0.5], text: head, anchor: 'left', style: 'muted', keepLit: true, ...op });
    for (let i = 0; i < N_SIX; i++) out.push({ key: `t-${key}-${i}`, pos: [COLS[i], ROW_Y[r], 0.5], text: cell(i), style: key.startsWith('r') || key === 'd' ? 'value' : 'normal', tags: [`sesja-${i + 1}`], ...op });
  });
  return out;
}

function sixScene(o: SixOptions): SceneSpec {
  const left = balls(L6, SIX_X, SIX_Y, 'a', 'blue', 0.34, sixInfo, (i) => ['sesje', `sesja-${i + 1}`]);
  const right: BlockItem[] = [];
  o.jump.forEach((p, i) => {
    if (p <= 0) return;
    const from = left[i].pos;
    const to = rankPos(i);
    const e = ease(p);
    const pos = lerp3(from, to, e);
    pos[1] += Math.sin(Math.PI * e) * 1.6;
    right.push({ key: `r${i}`, pos, size: 0.34, color: 'blue', tags: ['rangi', `sesja-${i + 1}`], info: sixInfo(i) });
  });
  const lines: LineSeries[] = [];
  if (o.pairs) {
    o.pairs.forEach((g, k) => {
      if (g <= 0) return;
      const p = PAIRS6[k];
      const a = rankPos(p.i);
      const b = rankPos(p.j);
      const conc = p.sign > 0;
      lines.push({ key: `para-${k}`, points: [[a[0], a[1], 0.1], [lerp3(a, b, g)[0], lerp3(a, b, g)[1], 0.1]], color: conc ? 'blue' : 'orange', width: conc ? 2 : 3, dashed: !conc, tags: [conc ? 'zgodne' : 'niezgodne'] });
    });
  }
  const labels: LabelItem[] = [titleLabel(o.title), ...tableLabels(o)];
  if (o.counter > 0)
    labels.push({
      key: 'licznik',
      pos: [BARS.nameX, COUNTER_Y, 0.5],
      text: `pary zgodne (niebieskie): ${fmtInt(PC6.concordant)}, niezgodne (pomarańczowe): ${fmtInt(PC6.discordant)}, razem ${fmtInt(PC6.pairs)}`,
      anchor: 'left',
      keepLit: true,
      ...(o.counter < 1 ? { opacity: o.counter } : {}),
    });
  const ops: Partial<Record<CorrKey, number>> = {};
  if (o.pairs && o.counter < 1) ops.kendall = o.counter;
  return {
    camera: V.cam,
    actors: [
      yAxis(L6, 'L-y', 'czas klatki (ms)', numTicks(L6.dy, 5)),
      xAxis(L6, 'L-x', 'obiekty w kadrze (tys.)', numTicks(L6.dx, 7)),
      yAxis(R6, 'R-y', 'ranga czasu klatki', numTicks(R6.dy, 6)),
      xAxis(R6, 'R-x', 'ranga obiektów', numTicks(R6.dx, 6)),
      { kind: 'blocks', id: 'kulki-L', shape: 'sphere', items: left },
      { kind: 'blocks', id: 'kulki-R', shape: 'sphere', items: right },
      { kind: 'lines', id: 'pary', series: lines },
      { kind: 'labels', id: 'podpisy', items: labels },
      ...barActors(barValues(o.bars, r3, ops)),
    ],
    caption: o.caption,
  };
}

// ───────────────────────────── obraz dowolnego stanu ─────────────────────────────

const ONES = (): number[] => Array.from({ length: N_SIX }, () => 1);
const ALL_PAIRS = (): number[] => PAIRS6.map(() => 1);
const TITLE_SIX = `${capital(sesji(N_SIX))} w Arenie: wartości i rangi`;
const CAP_BIG = 'Z lewej kulka = sesja (obiekty w kadrze i czas klatki), z prawej ta sama sesja na miejscach w szeregu. Paski na dole: trzy korelacje od −1 do 1.';

function capital(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function rangiOptions(): SixOptions {
  return {
    jump: ONES(),
    table: 1,
    diffs: false,
    pairs: null,
    counter: 0,
    bars: { pearson: P6 },
    title: TITLE_SIX,
    caption: 'Z lewej wartości, z prawej rangi tych samych sesji. Tabelka: wartość i jej miejsce w szeregu, osobno w każdej kolumnie.',
  };
}

function viewRaw(s: State): SceneSpec {
  const nb = big(s);
  const bigTitle = `${capital(sesji(s.big.x.length))} w Arenie`;
  switch (s.phase) {
    case 'pytanie':
      return bigScene(s, { ranks: false, bars: [], counter: false, title: bigTitle, caption: 'Kulka = sesja: w poziomie obiekty w kadrze, w pionie czas klatki.' });
    case 'krzywa':
      return bigScene(s, { ranks: false, bars: ['pearson'], counter: false, title: bigTitle, caption: 'Kulka = sesja: w poziomie obiekty w kadrze, w pionie czas klatki. Pasek na dole: korelacja z lekcji 1.10, od −1 do 1.' });
    case 'rangi':
      return sixScene(rangiOptions());
    case 'spearman':
      return sixScene({ ...rangiOptions(), diffs: true, bars: { pearson: P6, spearman: SIX.value }, caption: 'Wiersz „różnica rang”: ranga obiektów minus ranga czasu. Paski: Pearson z wartości i Spearman z rang.' });
    case 'kendall':
      return sixScene({
        ...rangiOptions(),
        diffs: true,
        pairs: ALL_PAIRS(),
        counter: 1,
        bars: { pearson: P6, spearman: SIX.value, kendall: K6 },
        caption: 'Odcinek = para sesji na wykresie rang: niebieski ciągły — zgodna (idzie w górę), pomarańczowy przerywany — niezgodna (idzie w dół).',
      });
    case 'znowu':
    case 'odpowiedz':
      return bigScene(s, { ranks: true, bars: ['pearson', 'spearman', 'kendall'], counter: true, title: `${bigTitle}: zakrzywienie ${fmtNum(s.curvature, 1)}`, caption: CAP_BIG });
    case 'u':
      return bigScene(s, {
        ranks: true,
        bars: ['pearson', 'spearman', 'kendall'],
        counter: true,
        title: s.shape === 'u' ? `${bigTitle}: kształt litery U` : `${bigTitle}: zakrzywienie ${fmtNum(s.curvature, 1)}`,
        caption: s.shape === 'u' ? `W poziomie odległość kamery (od ${fmtInt(Math.round(Math.min(...s.big.x)))} do ${fmtInt(Math.round(Math.max(...s.big.x)))} m), w pionie czas klatki. Z prawej te same sesje na miejscach w szeregu. ${nb.pairs > 0 ? 'Paski: trzy korelacje od −1 do 1.' : ''}` : CAP_BIG,
      });
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

/** Klatka kroku 2: chmura 200 sesji gaśnie, wchodzi sześć sesji, potem tabelka rang i przeskok kulek. */
function ranksFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const base = rangiOptions();
  const start = sixScene({ ...base, jump: base.jump.map(() => 0), table: 0 });
  if (t < 0.3) return crossfade(view(prev, env), start, phaseOf(t, 0, 0.3));
  const jump = base.jump.map((_, i) => phaseOf(t, 0.55 + 0.06 * i, 0.55 + 0.06 * i + 0.15));
  return sixScene({ ...base, table: phaseOf(t, 0.3, 0.5), jump });
}

/** Klatka kroku 4: odcinki par rysują się po kolei, licznik i pasek Kendalla na końcu. */
function pairsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const k = PAIRS6.length;
  const grow = PAIRS6.map((_, i) => phaseOf(t, (0.8 * i) / k, (0.8 * i) / k + 0.1));
  return sixScene({ ...rangiOptions(), diffs: true, pairs: grow, counter: phaseOf(t, 0.85, 1), bars: { pearson: P6, spearman: SIX.value, kendall: K6 }, caption: view(next, env).caption ?? '' });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const intTerm = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, fmtInt(value), tag);

const PAIRS_FORMULA: LiveFormula = {
  result: intTerm('liczba par', PC6.pairs),
  expr: [intTerm('liczba sesji', N_SIX, 'sesje'), '×', intTerm('(liczba sesji − 1)', N_SIX - 1), '/', '2'],
};

function kendallFormula(c: number, d: number, pairs: number, digits: number, label: string): LiveFormula {
  const v = (c - d) / pairs;
  return {
    result: term(label, v, fmtFixed(v, digits), 'kendall'),
    expr: ['(', intTerm('pary zgodne', c, 'zgodne'), '−', intTerm('pary niezgodne', d, 'niezgodne'), ')', '/', intTerm('wszystkie pary', pairs)],
  };
}

function gapFormula(s: State): LiveFormula {
  const nb = big(s);
  const S = Math.round(nb.spearman * 100) / 100;
  const P = Math.round(nb.pearson * 100) / 100;
  return {
    result: term('zaniżenie przez Pearsona', S - P, r2(S - P)),
    expr: [term('Spearman', S, r2(S), 'spearman'), '−', term('Pearson', P, r2(P), 'pearson')],
    note: 'Obie liczby z dwoma miejscami, tak jak na paskach.',
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const OPTION_TEXT: Record<HowOften, string> = {
  nigdy: `prawie nigdy (rzadziej niż 1 para na ${fmtInt(1 / RARE_SHARE)})`,
  czasem: `czasem (od 1 pary na ${fmtInt(1 / RARE_SHARE)} do 1 pary na ${fmtInt(1 / OFTEN_SHARE)})`,
  czesto: `często (co ${fmtInt(1 / OFTEN_SHARE)}. para albo częściej)`,
};

const predictPairs: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PAIRS,
  title: 'Czy zdarzają się pary „pod prąd”',
  prompt: `Na scenie ${sesji(N_BIG)} z Areny. Krzywa stale rośnie: więcej obiektów — dłuższa klatka.\n\nWeź dowolną parę sesji. **Jak często sesja z większą liczbą obiektów ma KRÓTSZĄ klatkę?**`,
  input: { type: 'choice', options: (['nigdy', 'czasem', 'czesto'] as const).map((id) => ({ id, text: OPTION_TEXT[id] })) },
  revealAt: 'kendall',
  hints: [
    'Krzywa opisuje typową sesję. Pojedyncze sesje leżą nad nią i pod nią.',
    'Weź dwie sesje o prawie tej samej liczbie obiektów. Która ma dłuższą klatkę, decyduje wtedy rozrzut wokół krzywej, a nie sama krzywa.',
    'Pary sesji o podobnej liczbie obiektów są dość częste, a w każdej z nich rozrzut może odwrócić kolejność. Policzymy to w kroku z parami: odsetek par niezgodnych = pary niezgodne / wszystkie pary.',
  ],
  explanation: 'Pary niezgodne zdarzają się czasem: wśród sesji o podobnej liczbie obiektów rozrzut wokół krzywej odwraca kolejność. Zgodnych jest jednak dużo więcej. Tę przewagę zgodnych nad niezgodnymi zmierzymy w kroku z parami sesji.',
  reveal(answer, state) {
    const nb = big(state as State);
    const truthText = `${fmtPct(nb.discShare)} par niezgodnych (${fmtInt(nb.discordant)} z ${fmtInt(nb.pairs)})`;
    const real = howOften(nb.discShare);
    const every = Math.round(1 / nb.discShare);
    const ok = answer === real;
    const tail = `Zgodnych jest ${nb.cPct} — dużo więcej, niż sugeruje Pearson ${r2(nb.pearson)}.`;
    if (ok) return { truthText, verdict: 'trafione', comment: `Tak. Niezgodna jest mniej więcej co ${fmtInt(every)}. para: to sesje o podobnej liczbie obiektów, w których rozrzut odwrócił kolejność. ${tail}` };
    if (answer === 'nigdy')
      return { truthText, verdict: 'daleko', comment: `Krzywa stale rośnie, ale sesje rozrzucają się wokół niej. Gdy dwie sesje mają podobną liczbę obiektów, rozrzut łatwo odwraca kolejność — stąd co mniej więcej ${fmtInt(every)}. para niezgodna. ${tail}` };
    return { truthText, verdict: 'daleko', comment: `Niezgodna jest mniej więcej co ${fmtInt(every)}. para, nie co ${fmtInt(1 / OFTEN_SHARE)}. Kolejność w ogromnej większości par się zgadza. ${tail}` };
  },
  samples: { correct: 'czasem', wrong: 'nigdy' },
};

// ───────────────────────────── kroki ─────────────────────────────

const rankOf = (v: number): number => SIX.ry[SIX_Y.indexOf(v)];
const SORTED_PAIRS = fmtList(Array.from(SORTED_Y, (v) => `${fmtInt(v)} → ${fmtInt(rankOf(v))}`));
const LAST = SIX_Y[N_SIX - 1];
const PREV = SORTED_Y[N_SIX - 2];

const steps: Array<Step<State>> = [
  {
    id: 'krzywa',
    title: 'Krzywa, która stale rośnie',
    predict: predictPairs,
    what: (s) => {
      const nb = big(s);
      return `Na scenie ${sesji(s.big.x.length)} z Areny. W poziomie liczba obiektów w kadrze (w tysiącach), w pionie czas klatki. Chmura wygina się w górę: przy kilku tysiącach obiektów klatka wydłuża się o włos, przy największych — coraz mocniej; najdłuższa trwa ${ms1(nb.maxY)}. [[korelacja|Korelacja]] z lekcji 1.10 (Pearsona) wychodzi ${r2(nb.pearson)} — to pasek „Pearson” na dole. Raport nazwałby to „umiarkowaną zależnością”.`;
    },
    why: 'Na oko zależność jest pewna: im więcej obiektów, tym dłuższa klatka. A liczba z lekcji 1.10 mówi tylko „umiarkowana”. Zanim uwierzymy liczbie, sprawdzimy, czy mierzy to, o co pytamy. Zaczniemy od tego, co zostaje z danych, gdy zapomnimy, jak daleko od siebie leżą wartości, i zostawimy samą kolejność.',
    apply: (s) => ({ ...s, phase: 'krzywa' }),
  },
  {
    id: 'rangi',
    title: 'Rangi',
    what: `Bierzemy ${sesji(N_SIX)}, żeby dało się liczyć ręcznie: obiekty ${list(SIX_X)} tys., czas klatki ${list(SIX_Y)} ms. Każdą kolumnę ustawiamy osobno w szereg od najmniejszej wartości i zamieniamy wartość na jej miejsce w szeregu. To [[ranga]] (rank). Czas klatki w szeregu: ${SORTED_PAIRS}; w kolejności sesji rangi czasu to ${list(SIX.ry)}. Obiekty rosną po kolei, więc ich rangi to ${list(SIX.rx)}. Prawy wykres pokazuje te same kulki w miejscach (ranga obiektów, ranga czasu). Gdy wartości są równe, każda dostaje średnią z miejsc, które razem zajmują.`,
    why: `Ranga pamięta tylko kolejność, nie odległość. Ostatnia sesja ma ${ms1(LAST)}, ${krotnie(LAST / PREV)} dłużej niż poprzednia w szeregu (${ms1(PREV)}), a dostaje rangę ${fmtInt(N_SIX)} — tę samą, którą dostałaby przy ${ms1(SIX_Y_ALT_LAST)}. Jedna ogromna wartość przestaje ciągnąć wynik: przy ${ms1(SIX_Y_ALT_LAST)} Pearson z wartości wyniósłby ${r3(P6_ALT)}, przy ${ms1(LAST)} wynosi ${r3(P6)}, a rangi stoją w miejscu. Na rangach policzymy teraz zwykłą korelację.`,
    formulas: () => [
      {
        result: term('ranga przy remisie', (TIE[0] + TIE[1]) / 2, fmtNum((TIE[0] + TIE[1]) / 2, 1)),
        expr: ['(', intTerm('miejsce pierwszej z równych wartości', TIE[0]), '+', intTerm('miejsce drugiej', TIE[1]), ')', '/', '2'],
        note: `Przykład remisu: dwie równe wartości na miejscach ${fmtInt(TIE[0])} i ${fmtInt(TIE[1])} dostają tę samą rangę.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'rangi' }),
    animate: { duration: 6, lead: `Zostawiamy ${sesji(N_SIX)} i każdą wartość zamieniamy na jej miejsce w szeregu.`, frame: ranksFrame },
  },
  {
    id: 'spearman',
    title: 'Spearman: korelacja z rang',
    what: `Na wykresie rang liczymy dokładnie to, co w lekcji 1.10: korelację, tylko z rang zamiast z wartości. To [[korelacja Spearmana]] (Spearman’s rho). Bez remisów jest skrót: dla każdej sesji różnica rang (${list(SIX.diffs)}), potem kwadraty różnic i ich suma, ${fmtInt(SIX.sumSq)}. Wzór pod spodem daje ${r3(SIX.value)}. Pearson z samych wartości: ${r3(P6)}.`,
    why: `Wygięcie i jedna bardzo duża wartość przestają się liczyć; liczy się tylko, czy kolejność obu kolumn się zgadza. Tu zgadza się prawie cała: psuje ją jedna para sesji, ${discNames}. Spearman ${r3(SIX.value)} mówi „prawie idealnie rosnąca”, Pearson ${r3(P6)} — „wyraźnie słabiej”. Takie pary policzymy teraz wprost.`,
    formulas: () => [
      {
        result: intTerm('suma kwadratów różnic rang', SIX.sumSq, 'roznice'),
        expr: SIX.diffs.flatMap((d, i) => [...(i > 0 ? ['+'] : []), intTerm(`kwadrat różnicy, ${sessionName(i)}`, d * d, `sesja-${i + 1}`)]),
      },
      {
        result: term('Spearman', SIX.value, r3(SIX.value), 'spearman'),
        expr: ['1', '−', '6', '×', intTerm('suma kwadratów różnic rang', SIX.sumSq, 'roznice'), '/', '(', intTerm('liczba sesji', N_SIX, 'sesje'), '×', intTerm('(liczba sesji² − 1)', N_SIX * N_SIX - 1), ')'],
        note: 'Skrót działa tylko bez remisów. Z remisami licz korelację z lekcji 1.10 wprost na rangach (wtedy rangi remisów są średnimi miejsc).',
      },
    ],
    apply: (s) => ({ ...s, phase: 'spearman' }),
  },
  {
    id: 'kendall',
    title: 'Kendall: pary zgodne i niezgodne',
    what: (s) => {
      const nb = big(s);
      const p = DISC6[0];
      return `Bierzemy każdą parę sesji — jest ich ${fmtInt(PC6.pairs)} — i łączymy kulki na wykresie rang odcinkiem. Jeśli sesja z większą liczbą obiektów ma też dłuższą klatkę, odcinek idzie w górę: to [[para zgodna]] (concordant pair), niebieski. Jeśli krótszą, odcinek idzie w dół: para niezgodna (discordant pair), pomarańczowa i przerywana. Par zgodnych: ${fmtInt(PC6.concordant)}, niezgodnych: ${fmtInt(PC6.discordant)} — sesje ${fmtInt(p.i + 1)} i ${fmtInt(p.j + 1)} (${fmtInt(SIX_X[p.i])} tys. obiektów i ${fmtInt(SIX_Y[p.i])} ms, ${fmtInt(SIX_X[p.j])} tys. i ${fmtInt(SIX_Y[p.j])} ms). [[korelacja Kendalla]] (Kendall’s tau) to przewaga par zgodnych nad niezgodnymi jako ułamek wszystkich par: ${r3(K6)}. To samo liczenie na ${sesjiLoc(s.big.x.length)} z kroku 1: ${fmtCount(nb.discordant, 'para niezgodna', 'pary niezgodne', 'par niezgodnych')} z ${fmtInt(nb.pairs)}, czyli ${fmtPct(nb.discShare)}.`;
    },
    why: (s) => {
      const nb = big(s);
      return `Kendall ma prosty sens: o ile częściej losowa para sesji idzie w tę samą stronę niż w przeciwne. Na ${sesjiLoc(s.big.x.length)} niezgodna jest mniej więcej co ${fmtInt(Math.round(1 / nb.discShare))}. para — to nie „prawie nigdy”, bo sesje o podobnej liczbie obiektów rozrzucają się wokół krzywej. Ale zgodnych jest ${nb.cPct}: kolejność w ogromnej większości się zgadza. Teraz wracamy do ${sesjiGen(s.big.x.length)} i stawiamy obok siebie wszystkie trzy korelacje.`;
    },
    formulas: (s) => {
      const nb = big(s);
      return [
        PAIRS_FORMULA,
        kendallFormula(PC6.concordant, PC6.discordant, PC6.pairs, 3, 'Kendall'),
        { result: term(`odsetek par niezgodnych, ${sesjiGen(s.big.x.length)}`, nb.discShare, fmtPct(nb.discShare), 'niezgodne'), expr: [intTerm('pary niezgodne', nb.discordant, 'niezgodne'), '/', intTerm('wszystkie pary', nb.pairs)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'kendall' }),
    animate: { duration: 6, lead: 'Łączymy odcinkiem każdą parę sesji na wykresie rang.', frame: pairsFrame },
  },
  {
    id: 'znowu',
    title: `${capital(sesji(N_BIG))} raz jeszcze`,
    controls: [PARAM_CURV],
    what: (s, env) => {
      const nb = big(s);
      const d0 = drawPairs(env.rng(STREAM_STEPS), DEFAULT_OPTS);
      const base = s.curvature === CURVATURE ? '' : ` Przy zakrzywieniu ${fmtNum(CURVATURE, 1)} Pearson z tych samych losowań wynosił ${r2(pearson(d0.x, d0.y))}.`;
      return `Wracamy do ${sesjiGen(s.big.x.length)} z kroku 1. Z lewej wartości, z prawej rangi (od 1 do ${fmtInt(s.big.x.length)}). Na wykresie rang chmura leży pasem wzdłuż przekątnej: kolejność obu kolumn w większości się zgadza. Paski: Pearson ${r2(nb.pearson)}, Spearman ${r2(nb.spearman)}, Kendall ${r2(nb.kendall)}. Suwak „zakrzywienie” pod kartą wygina krzywą z tych samych losowań; teraz stoi na ${fmtNum(s.curvature, 1)}.${base}`;
    },
    why: (s) => {
      const nb = big(s);
      const t = truth({ ...DEFAULT_OPTS, curvature: s.curvature });
      return `Pearson mierzy, jak blisko PROSTEJ leżą punkty. Im mocniej krzywa się wygina, tym dalej punkty odchodzą od każdej prostej i tym bardziej Pearson zaniża zależność. Spearman i Kendall pytają tylko, czy czas klatki rośnie razem z liczbą obiektów. Wygięcie nie zmienia kolejności sesji, więc przy każdym zakrzywieniu wychodzą dokładnie te same: ${r2(nb.spearman)} i ${r2(nb.kendall)}. Dla porównania prawda tego świata (bez losowania) przy zakrzywieniu ${fmtNum(s.curvature, 1)}: Pearson ${r2(t.pearson)}, Spearman ${r2(t.spearman)}, Kendall ${r2(t.kendall)}.`;
    },
    formulas: (s) => {
      const nb = big(s);
      return [kendallFormula(nb.concordant, nb.discordant, nb.pairs, 2, 'Kendall'), gapFormula(s)];
    },
    apply: (s, env) => {
      const curvature = curvOf(env);
      return { ...s, phase: 'znowu', shape: 'curved', curvature, big: drawPairs(env.rng(STREAM_STEPS), { ...DEFAULT_OPTS, curvature }) };
    },
  },
  {
    id: 'u',
    title: 'Granica rang: litera U',
    controls: [PARAM_U],
    what: (s) => {
      const nb = big(s);
      if (s.shape !== 'u') return `Przełącznik „kształt U” pod kartą jest wyłączony: na scenie znów krzywa rosnąca z poprzedniego kroku. Włącz go, żeby zobaczyć zależność w kształcie litery U.`;
      const m = Math.max(Math.abs(nb.pearson), Math.abs(nb.spearman), Math.abs(nb.kendall));
      const verdict = m < 0.2 ? 'wszystkie blisko zera' : 'wszystkie małe wobec tego, co widać na wykresie';
      return `Przełącznik „kształt U” zmienia świat: w poziomie odległość kamery od środka sceny (średnio ${fmtInt(CAM_DIST.mean)} m), w pionie czas klatki. Klatka jest najkrótsza przy średniej odległości: z bliska kamera ładuje dużo detali, z daleka do kadru wchodzi dużo obiektów. Zależność jest silna, widać ją gołym okiem. Paski: Pearson ${r2(nb.pearson)}, Spearman ${r2(nb.spearman)}, Kendall ${r2(nb.kendall)} — ${verdict}.`;
    },
    why: (s) => {
      const nb = big(s);
      const u = s.shape === 'u' ? ` W literze U pary z lewej połowy są w większości niezgodne, z prawej — zgodne: tu zgodnych ${nb.cPct}, niezgodnych ${nb.dPct}, więc prawie się znoszą.` : '';
      return `Korelacje rangowe łapią tylko zależność w jedną stronę: gdy jedna kolumna rośnie, druga stale rośnie (albo stale maleje), choć niekoniecznie po prostej. To [[zależność monotoniczna]] (monotonic relationship).${u} Rangi tu nie pomogą: kształt U trzeba zobaczyć na wykresie i opisać osobno, np. czasem klatki w kilku przedziałach odległości.`;
    },
    formulas: (s) => {
      const nb = big(s);
      return [kendallFormula(nb.concordant, nb.discordant, nb.pairs, 2, 'Kendall')];
    },
    apply: (s, env) => {
      const u = uOn(env);
      const opts = u ? { ...DEFAULT_OPTS, shape: 'u' as const } : { ...DEFAULT_OPTS, curvature: s.curvature };
      return { ...s, phase: 'u', shape: u ? 'u' : 'curved', big: drawPairs(env.rng(STREAM_STEPS), opts) };
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const nb = big(s);
      return `Zależność jest silna i stale rosnąca: Spearman ${r2(nb.spearman)}, Kendall ${r2(nb.kendall)}, zgodnych ${nb.cPct} par sesji. Jest tylko wygięta: klatka rośnie najpierw o włos, potem coraz szybciej. Pearson ${r2(nb.pearson)} mierzy, jak blisko PROSTEJ leżą punkty, i dlatego ją zaniża.`;
    },
    why: 'W raporcie: korelacja rangowa i [[wykres punktowy]]. Napisz, którą korelację podajesz — Spearman i Kendall mają różne skale. Liczba mówi, CZY klatka rośnie z liczbą obiektów, nie O ILE. Ile milisekund dokłada każdy tysiąc obiektów, to osobne pytanie (lekcje 9.1 i 3.20).',
    formulas: (s) => [gapFormula(s)],
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', shape: 'curved', curvature: CURVATURE, big: drawPairs(env.rng(STREAM_STEPS), DEFAULT_OPTS) }),
  },
];

function ms1(v: number): string {
  return `${fmtNum(v, 1)} ms`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.11: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Pearson przy ziarnie domyślnym (do tytułu-pytania). */
export const DEFAULT_PEARSON = pearson(...((): [Float64Array, Float64Array] => {
  const d = drawPairs(new Rng(DEFAULT_SEED_1_11, STREAM_STEPS), DEFAULT_OPTS);
  return [d.x, d.y];
})());

const lesson: Lesson<State> = {
  id: '1.11',
  title: `Zależność jest pewna, a korelacja tylko ${r2(DEFAULT_PEARSON)}?`,
  part: 1,
  level: 'pogłębienie',
  requires: ['1.10'],
  defaultSeed: DEFAULT_SEED_1_11,
  question: (s) =>
    `W Arenie każdy kolejny tysiąc obiektów w kadrze wydłuża klatkę — najpierw o włos, potem coraz mocniej (karta graficzna się dławi). Na ${sesjiLoc(s.big.x.length)} korelacja (ta z lekcji 1.10) wychodzi ok. ${r2(big(s).pearson)} i raport pisze „umiarkowana zależność”. Czy zależność jest umiarkowana — czy to korelacja źle ją mierzy?`,
  params: [
    { id: PARAM_CURV, label: 'Zakrzywienie', help: '0 — prosta, im więcej, tym mocniej krzywa wygina się w górę.', kind: 'slider', default: CURVATURE, min: CURV.min, max: CURV.max, step: CURV.step, format: (v) => fmtNum(v, 1) },
    { id: PARAM_U, label: 'Kształt U', help: 'Zależność w kształcie litery U: klatka najkrótsza przy średniej odległości kamery.', kind: 'toggle', default: true },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
