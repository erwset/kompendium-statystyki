/**
 * LEKCJA 5.2 „Więcej danych — mniejszy błąd?” — błąd losowy i obciążenie na czterech tarczach w głąb sceny.
 *
 * Układ plików: model.ts (stałe, losowanie prób, prawda bez losowania), scene.ts (tarcze, kulki, osie, pasy),
 * lesson.ts (stan, siedem kroków, animacje — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki losowań: dla każdego źródła cztery tarcze po 100 prób (oszacowanie czasu klatki
 * i liczba awarii każdej próby) oraz cztery symulacje po 1 000 prób do kroku 7. Wszystko, co widać, jest
 * liczone z tych tablic albo ze stałych z model.ts i src/world.
 */
import { lerpCamera, lerp3, mixLabels, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LineSeries, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  BETA,
  BIG,
  DAILY,
  FOCUS,
  P3,
  P7,
  SHARES_ALL,
  SHARES_BETA,
  CLASS_MS,
  CLASS_CRASH,
  SHOTS,
  SIMS,
  SIZES,
  SOURCES,
  SOURCE_SHARES,
  STEP_ORDER,
  STREAM_SIMS,
  STREAM_STEPS,
  TRUTH,
  cloudStats,
  drawCloud,
  drawDials,
  meanAbsError,
  meanDistance,
  seMean,
  stepNo,
  type Cloud,
  type CloudStats,
  type Source,
  type StepId,
} from './model';
import {
  CAM_MAIN,
  CAM_SIDE,
  compositionTable,
  dialsScene,
  ms,
  msSigned,
  pct,
  pkt,
  ppt,
  prob,
  sesjach,
  sesji,
  sesjiDop,
  shotItems,
  strzalow,
  type Center,
  ANSWER_HINTS,
  MAD_BETA_DAILY,
  SE_BETA_BIG,
  SHIFT_MS,
  answerReveal,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Cztery tarcze z prób z całej Stacji i cztery z kanału beta (po SHOTS prób). */
  stacja: Cloud[];
  beta: Cloud[];
  /** Krok 7: oszacowania czasu klatki z SIMS prób — [po DAILY, po BIG] sesji, dla każdego źródła. */
  sims: Record<Source, [Float64Array, Float64Array]>;
}

function setup(env: Env): State {
  const r = env.rng(STREAM_STEPS);
  const stacja = drawDials(r, 'stacja');
  const beta = drawDials(r, 'beta');
  const q = env.rng(STREAM_SIMS);
  const sims = {} as Record<Source, [Float64Array, Float64Array]>;
  for (const src of SOURCES) sims[src] = [drawCloud(q.fork(), SOURCE_SHARES[src], DAILY, SIMS).ms, drawCloud(q.fork(), SOURCE_SHARES[src], BIG, SIMS).ms];
  return { phase: 'pytanie', stacja, beta, sims };
}

const after = (s: State, id: StepId): boolean => s.phase !== 'pytanie' && STEP_ORDER.indexOf(s.phase) >= STEP_ORDER.indexOf(id);
const sourceOf = (s: State): Source => (after(s, 'beta') ? 'beta' : 'stacja');
const r2 = (x: number): number => Math.round(x * 100) / 100;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

const statsCache = new WeakMap<Float64Array, CloudStats>();
export function statsOf(c: Cloud): CloudStats {
  let st = statsCache.get(c.ms);
  if (!st) {
    st = cloudStats(c);
    statsCache.set(c.ms, st);
  }
  return st;
}

// ───────────────────────────── obraz ─────────────────────────────

const TITLE: Record<Source, string> = { stacja: 'źródło próby: cała Stacja', beta: 'źródło próby: kanał beta' };
const TRUTH_SD = r2(TRUTH.sd);
const SHIFT_PT = r2(BETA.crash * 100) - r2(TRUTH.crash * 100);

function shotsFor(s: State): BlockItem[] {
  if (s.phase === 'pytanie') return [];
  const src = sourceOf(s);
  const dials = s[src];
  if (s.phase === 'strzal') return shotItems(src, FOCUS, dials[FOCUS]).slice(0, 1);
  if (s.phase === 'sto') return shotItems(src, FOCUS, dials[FOCUS]);
  return dials.flatMap((c, k) => shotItems(src, k, c));
}

function centersFor(s: State): Center[] {
  if (!after(s, 'wieksze')) return [];
  return s[sourceOf(s)].map((c, k) => ({ k, cx: statsOf(c).cx, cy: statsOf(c).cy }));
}

/** Tabela kroku 7: średnia odległość od prawdy w czterech przypadkach. */
function answerTable(s: State): OverlaySpec {
  const rows = SOURCES.flatMap((src) =>
    [DAILY, BIG].map((n, j) => {
      const shift = src === 'beta' ? SHIFT_MS : 0;
      return {
        header: `${src === 'beta' ? 'beta' : 'Stacja'}, ${sesji(n)}`,
        cells: [
          { text: msSigned(shift) },
          { text: ms(seMean(src === 'beta' ? BETA.sd : TRUTH.sd, n)) },
          { text: ms(meanDistance(s.sims[src][j], TRUTH.ms).mean), strong: true, tag: src },
        ],
      };
    }),
  );
  return { kind: 'table', id: 'odpowiedz', title: `Średnio z ${prob(SIMS)}`, placement: 'corner-left', columns: ['przesunięcie', 'błąd standardowy', 'średnia odległość od prawdy'], rows };
}

const N_FRONT = SIZES[0];
const N_BACK = SIZES[SIZES.length - 1];

const CAPTION: Record<Phase, string> = {
  pytanie: `Cztery puste tarcze jedna za drugą: z przodu próby po ${sesjiDop(N_FRONT)}, z tyłu po ${sesjiDop(N_BACK)}. Środek każdej tarczy (pierścienie) to prawda.`,
  strzal: 'Jedna kulka = jedna próba. Poziomo: oszacowanie czasu klatki, pionowo: oszacowanie odsetka awarii.',
  sto: `Na tarczy „${sesji(SIZES[FOCUS])}” każda kulka pochodzi z innej próby.`,
  wieksze: 'Pomarańczowa linia łączy środki chmur, przerywana linia biegnie przez prawdę.',
  beta: 'Źródło: kanał beta. Porównaj położenie chmur z pierścieniami.',
  sklad: 'Tabela: skład sprzętu obu źródeł oraz czas klatki i awarie w każdej klasie.',
  bok: 'Widok z boku: w poziomie liczebność próby, w pionie oszacowanie odsetka awarii. Przerywana linia — prawda, pomarańczowa — środki chmur.',
  odpowiedz: 'Kanał beta. Tabela: przesunięcie, błąd standardowy i średnia odległość oszacowania od prawdy w czterech przypadkach.',
};

function view(s: State): SceneSpec {
  const side = s.phase === 'bok';
  const overlays = s.phase === 'sklad' ? [compositionTable()] : s.phase === 'odpowiedz' ? [answerTable(s)] : undefined;
  return dialsScene({
    shots: shotsFor(s),
    centers: centersFor(s),
    title: TITLE[sourceOf(s)],
    camera: side ? CAM_SIDE : CAM_MAIN,
    mainAxes: side ? 0 : 1,
    sideAxes: side ? 1 : 0,
    caption: CAPTION[s.phase],
    ...(overlays ? { overlays } : {}),
  });
}

// ───────────────────────────── animacje ─────────────────────────────

interface Pair {
  a: SceneSpec;
  b: SceneSpec;
  /** Kulki tylko w obrazie sprzed kroku (gasną). */
  fading: BlockItem[];
  /** Kulki obrazu po kroku: start lotu (null — kulka już stała) i chwila startu w porcji. */
  flights: Array<{ it: BlockItem; from: Vec3 | null; s0: number }>;
}
const pairCache = new WeakMap<State, WeakMap<State, Pair>>();
const BATCH = 10;
const FLIGHT = 0.22;

function pairOf(prev: State, next: State): Pair {
  let inner = pairCache.get(prev);
  if (!inner) {
    inner = new WeakMap();
    pairCache.set(prev, inner);
  }
  let p = inner.get(next);
  if (!p) {
    const a = view(prev);
    const b = view(next);
    const oldKeys = new Set(blocksOf(a).map((it) => it.key));
    const newKeys = new Set(blocksOf(b).map((it) => it.key));
    const fading = blocksOf(a).filter((it) => !newKeys.has(it.key));
    const fresh = blocksOf(b).filter((it) => !oldKeys.has(it.key)).length;
    const batches = Math.max(1, Math.ceil(fresh / BATCH));
    const first = fading.length > 0 ? 0.25 : 0.05;
    let j = 0;
    const flights = blocksOf(b).map((it) => {
      if (oldKeys.has(it.key)) return { it, from: null, s0: 0 };
      const s0 = first + ((0.92 - first - FLIGHT) * Math.floor(j / BATCH)) / Math.max(1, batches - 1);
      j += 1;
      return { it, from: [it.pos[0] * 0.4, it.pos[1] + 3.5, -15] as Vec3, s0 };
    });
    p = { a, b, fading, flights };
    inner.set(next, p);
  }
  return p;
}

function blocksOf(spec: SceneSpec): BlockItem[] {
  const a = spec.actors.find((x) => x.id === 'strzaly');
  return a && a.kind === 'blocks' ? a.items : [];
}
function labelsOf(spec: SceneSpec): LabelItem[] {
  const a = spec.actors.find((x) => x.id === 'podpisy');
  return a && a.kind === 'labels' ? a.items : [];
}
function centersLine(spec: SceneSpec): LineSeries | undefined {
  const a = spec.actors.find((x) => x.id === 'linie');
  return a && a.kind === 'lines' ? a.series.find((x) => x.key === 'srodki') : undefined;
}

/** Kulki lecą z dalszego planu i wbijają się w tarcze porcjami; stare kulki gasną; kamera i osie przenikają. */
function flyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = pairOf(prev, next);
  const fadeOld = 1 - phase(t, 0, 0.3);
  const shots: BlockItem[] = p.fading.map((it) => ({ ...it, opacity: fadeOld }));
  for (const f of p.flights) {
    if (!f.from) {
      shots.push(f.it);
      continue;
    }
    const q = phase(t, f.s0, f.s0 + FLIGHT);
    shots.push({ ...f.it, pos: lerp3(f.from, f.it.pos, q), opacity: q <= 0 ? 0 : Math.min(1, q * 3) });
  }
  const la = centersLine(p.a);
  const lb = centersLine(p.b);
  let centers: LineSeries | undefined;
  if (lb && la && t < 0.5) centers = { ...la, opacity: 1 - phase(t, 0, 0.4) };
  else if (lb) centers = { ...lb, opacity: la ? phase(t, 0.6, 1) : phase(t, 0.85, 1) };
  else if (la) centers = { ...la, opacity: 1 - phase(t, 0, 0.3) };
  const cam = lerpCamera(p.a.camera, p.b.camera, phase(t, 0, 1));
  const actors: ActorSpec[] = p.b.actors.map((act) => {
    if (act.id === 'strzaly' && act.kind === 'blocks') return { ...act, items: shots };
    if (act.id === 'podpisy' && act.kind === 'labels') return { ...act, items: mixLabels(labelsOf(p.a), labelsOf(p.b), phase(t, 0, 0.35)) };
    if (act.id === 'linie' && act.kind === 'lines') return { ...act, series: [...act.series.filter((x) => x.key !== 'srodki'), ...(centers ? [centers] : [])] };
    if (act.kind === 'axis') {
      const old = p.a.actors.find((x) => x.id === act.id);
      const o0 = old && old.kind === 'axis' ? (old.opacity ?? 1) : 0;
      const o1 = act.opacity ?? 1;
      // osie jednego widoku gasną, zanim pojawią się osie drugiego (podpisy kresek nie stoją na sobie)
      return { ...act, opacity: o1 > o0 ? o0 + (o1 - o0) * phase(t, 0.6, 1) : o0 + (o1 - o0) * phase(t, 0, 0.4) };
    }
    return act;
  });
  return { camera: cam, actors, caption: p.b.caption, ...(p.a.overlays ? { overlays: p.a.overlays } : {}) };
}

const frame = (prev: State, next: State, t: number): SceneSpec => flyFrame(prev, next, t);

// ───────────────────────────── teksty i wzory ─────────────────────────────

const NF = SIZES[FOCUS];
const krok = (id: StepId): string => fmtInt(stepNo(id));
/** Pierwszy strzał (krok 1): suma czasów klatki pokazana z jednym miejscem po przecinku. */
function firstShot(s: State): { n: number; sum: number; est: number; k: number; f: number } {
  const c = s.stacja[FOCUS];
  const sum = Math.round(c.ms[0] * c.n * 10) / 10;
  return { n: c.n, sum, est: sum / c.n, k: c.crashes[0], f: c.crashes[0] / c.n };
}
const SQRT_RATIO = Math.sqrt(N_BACK / NF);
/** Średnia odległość od prawdy bez losowania, próby z całej Stacji po DAILY i BIG sesji (0,45 i 0,14 ms). */
const MAD_ALL = [DAILY, BIG].map((n) => meanAbsError(0, seMean(TRUTH.sd, n)));
/** Odchylenie sesji beta (do błędu standardowego w kroku 7). */
const BETA_SD = r2(BETA.sd);

/** Średnia odległość od prawdy z symulacji: suma pokazana z jednym miejscem i wynik = suma / liczba prób. */
function simDistance(s: State, src: Source, j: 0 | 1): { sum: number; mean: number } {
  const d = meanDistance(s.sims[src][j], TRUTH.ms);
  const sum = Math.round(d.sum * 10) / 10;
  return { sum, mean: sum / SIMS };
}

const t = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

function shiftFormulas(): LiveFormula[] {
  return [
    {
      result: t('przesunięcie oszacowania czasu klatki (ms)', SHIFT_MS, fmtFixed(SHIFT_MS, 2), 'srodki'),
      expr: [t('środek wyników z kanału beta (ms)', r2(BETA.ms), fmtFixed(BETA.ms, 2), 'srodki'), '−', t('prawda (ms)', r2(TRUTH.ms), fmtFixed(TRUTH.ms, 2), 'prawda')],
    },
    {
      result: t('przesunięcie oszacowania odsetka awarii (punkty procentowe)', SHIFT_PT, fmtFixed(SHIFT_PT, 2), 'srodki'),
      expr: [t('środek wyników z kanału beta', r2(BETA.crash * 100) / 100, pct(BETA.crash, 2), 'srodki'), '−', t('prawda', r2(TRUTH.crash * 100) / 100, pct(TRUTH.crash, 2), 'prawda')],
    },
  ];
}

/** Średnia ważona składem: „0,10 × 25 + 0,30 × 20 + 0,60 × 16”. */
function weightedFormula(label: string, shares: readonly number[], values: readonly number[], unit: 'ms' | '%', tag: string, where: string): LiveFormula {
  const expr: Array<string | ReturnType<typeof t>> = [];
  let v = 0;
  shares.forEach((sh, k) => {
    if (k > 0) expr.push('+');
    const cls = ['słabego', 'średniego', 'mocnego'][k];
    expr.push(t(`udział ${cls} sprzętu ${where}`, sh, fmtFixed(sh, 2), tag), '×', unit === 'ms' ? t(`czas klatki ${cls} sprzętu (ms)`, values[k], fmtInt(values[k])) : t(`szansa awarii ${cls} sprzętu`, values[k], pct(values[k], 0)));
    v += sh * values[k];
  });
  return { result: t(label, unit === 'ms' ? v : v, unit === 'ms' ? fmtFixed(v, 2) : pct(v, 2), tag), expr };
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_WIDTH = '5.2-p-szerokosc';
export const PREDICT_ANSWER = '5.2-p-odpowiedz';

const p3: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WIDTH,
  title: 'ile razy węższa chmura',
  prompt: `Na tarczy „${sesji(NF)}” stoi chmura ${strzalow(SHOTS)}. Zaraz na każdą tarczę poleci po ${strzalow(SHOTS)} z prób po ${fmtList(SIZES.map(fmtInt))} sesji.\n\n**Próba ${sesjiDop(N_BACK)} zamiast ${sesjiDop(NF)}: ile razy węższa będzie chmura?**`,
  input: { type: 'number', min: 1, max: 100, step: 0.1, format: (v) => krotnie(v) },
  hints: [
    'Spójrz na wzór z poprzedniego kroku: gdzie stoi w nim liczebność próby?',
    'Policz, ile razy większa jest próba, i weź z tego pierwiastek.',
    `${fmtInt(N_BACK)} / ${fmtInt(NF)} = ${fmtInt(N_BACK / NF)}; pierwiastek z ${fmtInt(N_BACK / NF)} = ${fmtInt(SQRT_RATIO)}. Błąd standardowy: ${fmtFixed(TRUTH_SD, 2)} / ${fmtInt(Math.sqrt(N_BACK))} = ${fmtFixed(TRUTH_SD / Math.sqrt(N_BACK), 2)} ms zamiast ${fmtFixed(TRUTH_SD, 2)} / ${fmtInt(Math.sqrt(NF))} = ${fmtFixed(TRUTH_SD / Math.sqrt(NF), 2)} ms.`,
  ],
  explanation: `Błąd standardowy ma liczebność pod pierwiastkiem, więc ${krotnie(N_BACK / NF)} większa próba daje chmurę ${krotnie(SQRT_RATIO)} węższą.`,
  reveal(answer, state) {
    const s = state as State;
    const a = Number(answer);
    const w100 = r3(statsOf(s.stacja[FOCUS]).sx);
    const w1600 = r3(statsOf(s.stacja[SIZES.length - 1]).sx);
    const miss = Math.abs(a - SQRT_RATIO);
    const verdict = miss <= P3.hit ? 'trafione' : miss <= P3.near ? 'blisko' : 'daleko';
    const measured = `Na scenie: rozrzut ${ms(w100, 3)} przy ${sesjach(NF)} i ${ms(w1600, 3)} przy ${sesjach(N_BACK)}, czyli ${krotnie(w100 / w1600)} — sto strzałów to niedużo, więc zmierzony stosunek waha się wokół ${fmtInt(SQRT_RATIO)}.`;
    const head =
      Math.abs(a - N_BACK / NF) <= 0.5
        ? `${fmtInt(N_BACK / NF)} to stosunek liczebności. Szerokość chmury maleje wolniej: z pierwiastkiem z liczebności.`
        : verdict === 'trafione'
          ? 'Dobrze: szerokość chmury maleje z pierwiastkiem z liczebności.'
          : `Szerokość chmury maleje z pierwiastkiem z liczebności: pierwiastek z ${fmtInt(N_BACK / NF)} to ${fmtInt(SQRT_RATIO)}.`;
    return { truthText: `${krotnie(SQRT_RATIO)} (pierwiastek z ${fmtInt(N_BACK / NF)})`, verdict, comment: `${head} ${measured}` };
  },
  samples: { correct: SQRT_RATIO, wrong: N_BACK / NF },
};

const p7: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ANSWER,
  title: `odległość od prawdy przy ${sesjach(BIG)}`,
  prompt: `Przy próbach po ${sesjiDop(DAILY)} z kanału beta oszacowanie czasu klatki myli się średnio o ${ms(MAD_BETA_DAILY)}.\n\n**O ile ms myli się średnio oszacowanie z próby ${sesjiDop(BIG)} z beta?**`,
  input: { type: 'slider', min: P7.min, max: P7.max, step: P7.step, format: (v) => ms(v) },
  hints: ANSWER_HINTS,
  explanation: `Błąd oszacowania = przesunięcie + błąd losowy (ze znakiem). Większa próba zmniejsza tylko błąd losowy. Gdy przesunięcie (${ms(Math.abs(SHIFT_MS))}) jest dużo większe niż typowy błąd losowy (${ms(SE_BETA_BIG)} przy ${sesjach(BIG)}), średnia odległość od prawdy to prawie samo przesunięcie.`,
  reveal(answer, state) {
    const s = state as State;
    return answerReveal(answer, simDistance(s, 'beta', 1).mean);
  },
  samples: { correct: r2(MAD_BETA_DAILY), wrong: r2(MAD_BETA_DAILY / Math.sqrt(BIG / DAILY)) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'strzal',
    title: 'Jedna próba = jeden strzał',
    what: (s) => {
      const f = firstShot(s);
      return `Losujemy ${sesji(f.n)} z całej Stacji: każda sesja ma tę samą szansę, że trafi do próby. Z tych sesji liczymy dwie liczby — średni czas klatki w Arenie (${ms(f.est)}) i odsetek sesji z awarią (${pct(f.f, 2)}). Kulka wbija się w tarczę „${sesji(f.n)}” w punkcie o tych dwóch współrzędnych.`;
    },
    why: (s) => {
      const f = firstShot(s);
      const dx = r2(f.est) - r2(TRUTH.ms);
      const dy = r2(f.f * 100) - r2(TRUTH.crash * 100);
      return `Liczba policzona z próby, która ma przybliżyć wartość dla całej Stacji, to [[oszacowanie]] (estimate). Na tarczy oszacowanie jest punktem. Środek tarczy, otoczony pierścieniami, to prawda: ${ms(TRUTH.ms)} i ${pct(TRUTH.crash, 2)}. Znamy ją tylko dlatego, że sesje pochodzą z generatora Stacji.\n\nTa kulka różni się od prawdy o ${msSigned(dx)} w poziomie i o ${pkt(dy)} w pionie. Każdą oś liczymy osobno: milisekund i punktów procentowych nie da się dodać. Czy to dużo? Z jednego strzału nie da się tego powiedzieć — w następnym kroku będzie ich ${fmtInt(SHOTS)}.`;
    },
    formulas: (s) => {
      const f = firstShot(s);
      const nTerm = t('liczba sesji w próbie', f.n, fmtInt(f.n));
      return [
        { result: t('oszacowanie średniego czasu klatki (ms)', f.est, fmtFixed(f.est, 2), 'strzaly'), expr: [t('suma czasów klatki sesji z próby (ms)', f.sum, fmtFixed(f.sum, 1)), '/', nTerm] },
        { result: t('oszacowanie odsetka awarii', f.f, pct(f.f, 2), 'strzaly'), expr: [t('sesje z awarią w próbie', f.k, fmtInt(f.k)), '/', nTerm] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'strzal' }),
    animate: { duration: 2, frame, lead: `Losujemy ${sesji(NF)} z całej Stacji i liczymy z nich dwie liczby.` },
  },
  {
    id: 'sto',
    title: 'Sto strzałów',
    what: (s) => {
      const st = statsOf(s.stacja[FOCUS]);
      return `Powtarzamy losowanie: ${prob(SHOTS)} po ${sesjiDop(NF)}, za każdym razem inne sesje. Każda próba to nowa kulka na tarczy „${sesji(NF)}”. Kulki układają się w chmurę wokół środka tarczy. Rozrzut chmury, czyli odchylenie standardowe ${fmtInt(SHOTS)} oszacowań, wynosi ${ms(st.sx)} w poziomie i ${ppt(st.sy * 100)} w pionie.`;
    },
    why: (s) => {
      const st = statsOf(s.stacja[FOCUS]);
      const se = TRUTH_SD / Math.sqrt(NF);
      const close = Math.abs(r2(st.sx) / r2(se) - 1) <= 0.12;
      return `Kulki różnią się tylko tym, *które* sesje trafiły do próby. Odchyłka oszacowania od środka, wokół którego rozrzucają się wyniki kolejnych prób, to [[błąd losowy]] (random error, sampling error). Jego typową wielkość — rozrzut chmury — podaje [[błąd standardowy]] (standard error) z lekcji 2.1. Liczy się go bez losowania: z rozrzutu pojedynczych sesji — ich [[odchylenie standardowe]] (standard deviation) to ${ms(TRUTH_SD)} — i z liczebności próby. Wzór daje ${ms(se)}, chmura ma ${ms(st.sx)}${close ? ' — prawie to samo' : `; różnica bierze się z tego, że chmura ma tylko ${strzalow(SHOTS)}`}. Skąd ten wzór, pokażą lekcje 5.3 i 6.2.\n\nTeraz sprawdzimy, co z chmurą robi liczebność próby.`;
    },
    formulas: (s) => {
      const st = statsOf(s.stacja[FOCUS]);
      const p = r2(TRUTH.crash * 100) / 100;
      const nTerm = t('liczebność próby', NF, fmtInt(NF));
      const seP = Math.sqrt((p * (1 - p)) / NF) * 100;
      return [
        {
          result: t('błąd standardowy oszacowania czasu klatki (ms)', TRUTH_SD / Math.sqrt(NF), fmtFixed(TRUTH_SD / Math.sqrt(NF), 2), 'strzaly'),
          expr: [t('odchylenie standardowe czasu klatki między sesjami (ms)', TRUTH_SD, fmtFixed(TRUTH_SD, 2)), '/', t('pierwiastek z liczebności próby', Math.sqrt(NF), fmtNum(Math.sqrt(NF), 2))],
          note: `Zmierzony rozrzut ${strzalow(SHOTS)} w poziomie: ${ms(st.sx)}.`,
        },
        {
          result: t('błąd standardowy oszacowania odsetka awarii (punkty procentowe)', seP, fmtFixed(seP, 1), 'strzaly'),
          expr: ['pierwiastek z (', t('odsetek awarii', p, fmtFixed(p, 4)), '×', '(', '1', '−', t('odsetek awarii', p, fmtFixed(p, 4)), ')', '/', nTerm, ')', '×', '100'],
          note: `Zmierzony rozrzut w pionie: ${ppt(st.sy * 100)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'sto' }),
    animate: { duration: 4, frame, lead: `Powtarzamy losowanie ${sesji(NF)} jeszcze wiele razy.` },
  },
  {
    id: 'wieksze',
    title: 'Większe próby',
    what: (s) => {
      const w = s.stacja.map((c) => ms(statsOf(c).sx));
      return `Na każdą tarczę lecą ${strzalow(SHOTS)}: próby po ${fmtList(SIZES.map(fmtInt))} sesji. Im dalej w głąb, tym większa próba i tym ciaśniejsza chmura. Rozrzut chmur w poziomie, od przodu do tyłu: ${fmtList(w)}.`;
    },
    why: () =>
      `Typowy błąd losowy maleje z liczebnością, ale wolno: z pierwiastkiem z liczebności. Próba ${krotnie(N_BACK / NF)} większa daje chmurę ${krotnie(SQRT_RATIO)} węższą, bo pierwiastek z ${fmtInt(N_BACK / NF)} to ${fmtInt(SQRT_RATIO)}. To ten sam lejek co w lekcji 2.1.\n\nPomarańczowa linia łączy środki chmur i biegnie przy linii prawdy: chmury się zwężają, a wszystkie celują w środek tarczy. Teraz zmienimy źródło sesji.`,
    formulas: (s) => {
      const w1 = r3(statsOf(s.stacja[FOCUS]).sx);
      const w3 = r3(statsOf(s.stacja[SIZES.length - 1]).sx);
      return [
        {
          result: t(`ile razy węższa chmura przy ${sesjach(N_BACK)} niż przy ${sesjach(NF)}`, SQRT_RATIO, fmtInt(SQRT_RATIO)),
          expr: ['pierwiastek z (', t('większa liczebność', N_BACK, fmtInt(N_BACK), `n${SIZES.length - 1}`), '/', t('mniejsza liczebność', NF, fmtInt(NF), `n${FOCUS}`), ')'],
        },
        {
          result: t('stosunek zmierzonych rozrzutów', w1 / w3, fmtFixed(w1 / w3, 1)),
          expr: [t(`rozrzut przy ${sesjach(NF)} (ms)`, w1, fmtFixed(w1, 3), `n${FOCUS}`), '/', t(`rozrzut przy ${sesjach(N_BACK)} (ms)`, w3, fmtFixed(w3, 3), `n${SIZES.length - 1}`)],
          note: `Każda chmura ma tylko ${strzalow(SHOTS)}, więc zmierzony stosunek waha się wokół ${fmtInt(SQRT_RATIO)}.`,
        },
      ];
    },
    predict: p3,
    apply: (s) => ({ ...s, phase: 'wieksze' }),
    animate: { duration: 5, frame, lead: 'Na pozostałe tarcze lecą strzały z prób innej wielkości.' },
  },
  {
    id: 'beta',
    title: 'Kanał beta',
    what: (s) => {
      const st = s.beta.map(statsOf);
      const cx = st.reduce((a, x) => a + x.cx, 0) / st.length;
      const cy = st.reduce((a, x) => a + x.cy, 0) / st.length;
      return `Przełączamy źródło: te same cztery liczebności, ale sesje losujemy tylko z kanału beta. Chmury mają podobny rozmiar jak przed chwilą, ale ich środek odjechał w lewo i w dół — oszacowania czasu klatki są krótsze, awarii jest mniej. Środek wszystkich ${strzalow(SHOTS * SIZES.length)}: ${ms(cx)} i ${pct(cy, 2)}.`;
    },
    why: `To drugi, zupełnie inny błąd. Stałe przesunięcie środka, wokół którego rozrzucają się wyniki, względem prawdy to [[obciążenie]] (bias). Z samej chmury go nie widać: kulki leżą ciasno, tylko wokół złego punktu. Przesunięcie jest takie samo na każdej tarczy, bo nie zależy od tego, *które* sesje trafiły do próby, tylko od tego, *skąd* je bierzemy. W następnym kroku policzymy je z ustawień źródła.`,
    formulas: () => {
      const f = shiftFormulas();
      return [{ ...f[0], note: `Środek wyników z beta liczymy bez losowania (krok ${krok('sklad')}). Na scenie środki chmur leżą tuż obok niego.` }, f[1]];
    },
    apply: (s) => ({ ...s, phase: 'beta' }),
    animate: { duration: 5, frame, lead: 'Przełączamy źródło próby na kanał beta.' },
  },
  {
    id: 'sklad',
    title: 'Skąd przesunięcie',
    what: () =>
      `W tabeli rozkładamy oba źródła na klasy sprzętu. Cała Stacja: słaby sprzęt ma ${pct(SHARES_ALL[0], 0)} sesji, średni ${pct(SHARES_ALL[1], 0)}, mocny ${pct(SHARES_ALL[2], 0)}. Kanał beta: ${fmtList(SHARES_BETA.map((v) => pct(v, 0)))} — do bety zapisują się głównie gracze z mocnym sprzętem. Średni czas klatki klasy w Arenie to ${fmtList(CLASS_MS.map(fmtInt))} ms, szansa awarii ${fmtList(CLASS_CRASH.map((v) => pct(v, 0)))}.`,
    why: () =>
      `Środek wyników ze źródła to [[średnia ważona]] (weighted mean) wartości klas, z wagami równymi udziałom klas w źródle. Beta ma za dużo mocnego sprzętu, więc jej środek wypada niżej niż prawda: ${ms(BETA.ms)} zamiast ${ms(TRUTH.ms)}. W tym rachunku nie ma liczebności próby ani losowania — są tylko ustawienia źródła. Dlatego żadna liczebność nie zmieni obciążenia wynikającego ze źródła: próby po ${sesjiDop(DAILY)} i po ${sesjiDop(DAILY * 1000)} z beta celują w ten sam punkt.`,
    formulas: () => [
      weightedFormula('środek wyników z kanału beta (ms)', SHARES_BETA, CLASS_MS, 'ms', 'beta', 'w becie'),
      weightedFormula('prawda: cała Stacja (ms)', SHARES_ALL, CLASS_MS, 'ms', 'stacja', 'w Stacji'),
      weightedFormula('środek wyników z kanału beta: odsetek awarii', SHARES_BETA, CLASS_CRASH, '%', 'beta', 'w becie'),
    ],
    apply: (s) => ({ ...s, phase: 'sklad' }),
  },
  {
    id: 'bok',
    title: 'Widok z boku',
    what: () =>
      `Kamera przejeżdża na bok: patrzymy wzdłuż osi czasu klatki. W poziomie stoją teraz liczebności (${fmtInt(N_FRONT)} z lewej, ${fmtInt(N_BACK)} z prawej), w pionie oszacowanie odsetka awarii. Przerywana linia to prawda, pomarańczowa łączy środki chmur.`,
    why: (s) => {
      const a = statsOf(s.beta[0]).sy * 100;
      const b = statsOf(s.beta[SIZES.length - 1]).sy * 100;
      return `Z boku widać lejek: rozrzut chmur w pionie maleje od ${ppt(a)} przy ${sesjach(N_FRONT)} do ${ppt(b)} przy ${sesjach(N_BACK)}. Ale lejek zwęża się do złego punktu: pomarańczowa linia biegnie równolegle do linii prawdy, ok. ${ppt(Math.abs(SHIFT_PT), 2)} niżej. Większa próba zmniejsza rozrzut, ale nie przesunięcie wynikające ze źródła — to jedno zdanie streszcza całą lekcję. (Bywa też obciążenie samego przepisu liczenia, które z liczebnością maleje; o nim lekcje 6.4 i 6.10.)`;
    },
    formulas: (s) =>
      [0, SIZES.length - 1].map((k) => {
        const st = statsOf(s.beta[k]);
        const cy = r2(st.cy * 100);
        const tr = r2(TRUTH.crash * 100);
        return {
          result: t(`przesunięcie odsetka awarii przy ${sesjach(SIZES[k])} (punkty procentowe)`, cy - tr, fmtFixed(cy - tr, 2), 'srodki'),
          expr: [t(`środek ${strzalow(SHOTS)} na tarczy`, cy / 100, pct(cy / 100, 2), `n${k}`), '−', t('prawda', tr / 100, pct(tr / 100, 2), 'prawda')],
          note: `Rozrzut tej chmury w pionie: ${ppt(st.sy * 100)}.`,
        };
      }),
    apply: (s) => ({ ...s, phase: 'bok' }),
    animate: { duration: 3, frame, lead: 'Kamera przejeżdża na bok sceny.' },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź dla szefa',
    what: () =>
      `Odpowiadamy szefowi rachunkiem. Symulujemy cztery przypadki, w każdym ${prob(SIMS)}: próby po ${sesjiDop(DAILY)} albo po ${sesjiDop(BIG)}, z kanału beta albo z całej Stacji. W każdej próbie mierzymy, o ile oszacowanie czasu klatki chybia prawdy, i uśredniamy te odległości. Tabela w rogu zbiera wyniki.`,
    why: (s) => {
      const b1 = simDistance(s, 'beta', 0).mean;
      const b2 = simDistance(s, 'beta', 1).mean;
      const s1 = simDistance(s, 'stacja', 0).mean;
      const s2 = simDistance(s, 'stacja', 1).mean;
      const same = fmtFixed(b1, 2) === fmtFixed(b2, 2);
      return `Z beta: ${ms(b1)} przy ${sesjach(DAILY)} i ${ms(b2)} przy ${sesjach(BIG)} — ${same ? 'bez zmiany' : 'prawie bez zmiany'}. Typowa odległość od prawdy ≈ przesunięcie, gdy przesunięcie jest dużo większe niż typowy błąd losowy: tu ${ms(Math.abs(SHIFT_MS))} wobec ${ms(SE_BETA_BIG)}. Z całej Stacji: ${ms(s1)} przy ${sesjach(DAILY)} i ${ms(s2)} przy ${sesjach(BIG)}. Rachunek bez losowania daje tu ${ms(MAD_ALL[0])} i ${ms(MAD_ALL[1])}, czyli ${krotnie(Math.sqrt(BIG / DAILY), 2)} mniej (pierwiastek z ${fmtInt(BIG / DAILY)}): bez obciążenia zostaje sam błąd losowy, a ten maleje z liczebnością.\n\nOdpowiedź dla szefa: ${sesji(BIG)} z beta nie przybliży nas do prawdy. Lepiej ${sesji(DAILY)} losowanych z całej Stacji — średnio ${ms(s1)} od prawdy zamiast ${ms(b2)}. Najpierw trzeba naprawić źródło, a dopiero potem zwiększać próbę.`;
    },
    formulas: (s) =>
      (['beta', 'stacja'] as Source[]).map((src) => {
        const d = simDistance(s, src, 1);
        return {
          result: t(`średnia odległość od prawdy: próby po ${sesjiDop(BIG)} ${src === 'beta' ? 'z beta' : 'z całej Stacji'} (ms)`, d.mean, fmtFixed(d.mean, 2), src),
          expr: [t('suma odległości od prawdy (ms)', d.sum, fmtFixed(d.sum, 1)), '/', t('liczba prób', SIMS, fmtInt(SIMS))],
          ...(src === 'beta' ? { note: `Typowa odległość od prawdy ≈ przesunięcie (${ms(Math.abs(SHIFT_MS))}), bo błąd standardowy jest dużo mniejszy: ${fmtFixed(BETA_SD, 2)} / ${fmtFixed(Math.sqrt(BIG), 2)} = ${fmtFixed(SE_BETA_BIG, 2)} ms.` } : { note: `Bez przesunięcia zostaje sam błąd losowy: błąd standardowy ${fmtFixed(TRUTH_SD, 2)} / ${fmtFixed(Math.sqrt(BIG), 2)} = ${fmtFixed(TRUTH_SD / Math.sqrt(BIG), 2)} ms. Średnia odległość wychodzi trochę mniejsza niż błąd standardowy, bo błąd standardowy mocniej liczy dalekie strzały.` }),
        };
      }),
    predict: p7,
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/5.2.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_5_2 = 25;

const lesson: Lesson<State> = {
  id: '5.2',
  title: 'Więcej danych — mniejszy błąd?',
  part: 5,
  level: 'rdzeń',
  requires: ['5.1'],
  defaultSeed: DEFAULT_SEED_5_2,
  question: () =>
    `Raport wydajności liczymy z kanału beta: ${sesji(DAILY)} dziennie, średni czas klatki w Arenie wychodzi ok. ${ms(BETA.ms, 1)}. Szef proponuje: „zbierajmy z kanału beta ${sesji(BIG)} dziennie, wtedy będzie dokładnie”. Czy ${krotnie(BIG / DAILY)} większa próba z tego samego źródła przybliży nas do prawdy?`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export { view as viewOf, simDistance };
