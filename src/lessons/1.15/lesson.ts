/**
 * LEKCJA 1.15 „Gdzie w Arenie naprawdę stoją gracze?" — opis danych przestrzennych:
 * środek ciężkości, elipsoida rozrzutu, woksele, gęstość jądrowa 1D → 2D → 3D.
 *
 * Układ plików: model.ts (stałe i obliczenia), scene.ts (obraz), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe pozycje próbek (płaska tablica) + ustawienia suwaków kroków 5 i 8.
 * Wszystko, co widać, jest liczone z pozycji albo ze stałych z model.ts.
 */
import { phase, mixBlocks } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtPctPair, plural, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AB,
  ARENA,
  ARENA_SIZE,
  BALCONY_CLUSTER,
  BALCONY_FLOOR,
  BALCONY_SHARE,
  BW_DEFAULT,
  BW_VALUES,
  DEFAULT_SEED,
  DIMS2,
  DIMS3,
  EYE,
  FLOOR_CLUSTER,
  N,
  PEAK_SHARE,
  PROFILE_Y,
  SHOW_SHARE,
  STEP_ORDER,
  STREAM_MAIN,
  VOX_MAIN,
  VOX_SMALL,
  VOX_STEP_VALUES,
  angleDeg,
  bellHeight,
  bwRuns,
  clusterCurveHead,
  column,
  density2,
  density3,
  drawCloud,
  guessVerdict,
  levels,
  peaks,
  profile,
  profileBandwidth,
  stepNo,
  summarize,
  trueCentroid,
  voxels,
  defaultCloud,
  type CloudSummary,
  type StepId,
  type V3,
} from './model';
import {
  CAM_MAIN,
  CAM_TOP,
  ELLIPSOID_SD,
  PROFILE,
  axisSegment,
  buildScene,
  centroidItems,
  densityItems,
  ellipseSeries,
  label,
  arenaLabels,
  m,
  mapItems,
  orbitCamera,
  peakItems,
  peakPoints2,
  peakPoints3,
  pos3,
  probek,
  probekAvg,
  profileLabels,
  profilePoint,
  profileSeries,
  sampleItems,
  skupisk,
  voxelItems,
  wokseli,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Pozycje próbek: [x, y, z, x, y, z, …] (m). */
  pts: Float64Array;
  /** Bok woksela w kroku 5 (m). */
  vox: number;
  /** Szerokość wygładzania w krokach 7–8 (m). */
  bw: number;
}

export const PREDICT_CENTER = '1.15-p-srodek';
export const PREDICT_SINGLES = '1.15-p-pojedyncze';

function setup(env: Env): State {
  return { phase: 'pytanie', pts: drawCloud(env.rng(STREAM_MAIN)), vox: VOX_SMALL, bw: BW_DEFAULT };
}

const num = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

// ───────────────────────────── wartości pochodne (z pamięcią podręczną) ─────────────────────────────

const summaries = new WeakMap<Float64Array, CloudSummary>();
export function summaryOf(pts: Float64Array): CloudSummary {
  let s = summaries.get(pts);
  if (!s) {
    s = summarize(pts);
    summaries.set(pts, s);
  }
  return s;
}

const round1 = (x: number): number => Math.round(x * 10) / 10;
/** Pokazany środek ciężkości: suma (zaokrąglona do 0,1) / liczba próbek — składniki wzoru dają wynik co do cyfry. */
export function shownCenter(s: CloudSummary): V3 {
  return s.sums.map((v) => round1(v) / s.n) as V3;
}

/** Profil wysokości z szerokością Silvermana: krzywa, szerokość, garby (rosnąco po wysokości). */
interface Profile {
  h: number;
  values: Float64Array;
  top: number;
  humps: number[];
}
const profiles = new WeakMap<Float64Array, Profile>();
export function profileOf(pts: Float64Array): Profile {
  let p = profiles.get(pts);
  if (!p) {
    const h = profileBandwidth(pts);
    const values = profile(pts, h);
    let top = 0;
    for (const v of values) top = Math.max(top, v);
    const humps = peaks(values, [PROFILE_Y.length])
      .map((k) => PROFILE_Y[k])
      .sort((a, b) => a - b);
    p = { h, values, top, humps };
    profiles.set(pts, p);
  }
  return p;
}

/** Suma wysokości dzwonków wszystkich próbek w punkcie y (do wzoru kroku 6). */
export function bellSum(pts: Float64Array, y: number, h: number): number {
  const ys = column(pts, 1);
  let s = 0;
  for (const v of ys) s += bellHeight(y, v, h);
  return s;
}

/** Średnie (x, z) i średnia wysokość próbek z podłogi i z balkonu (podział na wysokości podłogi balkonu). */
export function levelCenters(pts: Float64Array): { low: V3; high: V3; nHigh: number } {
  const n = pts.length / 3;
  const lo = [0, 0, 0];
  const hi = [0, 0, 0];
  let nh = 0;
  for (let i = 0; i < n; i++) {
    const up = pts[i * 3 + 1] > BALCONY_FLOOR;
    if (up) nh++;
    for (let d = 0; d < 3; d++) (up ? hi : lo)[d] += pts[i * 3 + d];
  }
  return { low: lo.map((v) => v / (n - nh)) as V3, high: hi.map((v) => v / nh) as V3, nHigh: nh };
}

// ───────────────────────────── obraz ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));

function centroidLabel(c: V3): LabelItem {
  return label('srodek', [c[0] + 0.3, c[1], c[2]], `środek ciężkości ${pos3(c)}`, { anchor: 'left', color: 'accent', style: 'value', tags: ['srodek'] });
}

/** Przy którym końcu odcinka osi stoi podpis i z której strony. */
const AXIS_END = [1, 1, -1];
const AXIS_ANCHOR = ['left', 'right', 'left'] as const;

/** Podpisy osi głównych przy końcach odcinków. */
function axisLabels(s: CloudSummary): LabelItem[] {
  return s.axes.map((a, k) => {
    const end = [0, 1, 2].map((d) => s.center[d] + a.dir[d] * a.sd * AXIS_END[k]) as V3;
    return label(`os-${k}`, end, `oś ${fmtInt(k + 1)}: ${m(a.sd, 2)}`, { anchor: AXIS_ANCHOR[k], style: 'value', tags: ['os'] });
  });
}

function covTable(s: CloudSummary): OverlaySpec {
  const names = ['x', 'y', 'z'];
  return {
    kind: 'table',
    id: 'kowariancja',
    title: 'Macierz kowariancji (m²)',
    placement: 'corner-left',
    columns: ['', ...names],
    rows: names.map((r, i) => ({ header: r, cells: names.map((_, j) => ({ text: fmtFixed(s.cov[i][j], 2), strong: i === j })) })),
  };
}

function view(s: State): SceneSpec {
  const sum = summaryOf(s.pts);
  const c = shownCenter(sum);
  const base = { balcony: BALCONY_FLOOR, camera: CAM_MAIN };
  const lab = arenaLabels(BALCONY_FLOOR);
  switch (s.phase) {
    case 'pytanie':
      return buildScene({ ...base, labels: lab, caption: 'Pusta Arena: wylot Tunelu w przedniej ścianie, nad nim balkon widokowy. Próbki pojawią się w kroku 1.' });
    case 'chmura':
      return buildScene({
        ...base,
        samples: sampleItems(s.pts, BALCONY_FLOOR),
        labels: lab,
        caption: `${probek(sum.n)} pozycji oczu z jednego popołudnia. Obróć scenę myszą: widać, na jakich wysokościach leżą kulki.`,
      });
    case 'srodek':
      return buildScene({
        ...base,
        samples: sampleItems(s.pts, BALCONY_FLOOR, 0.45),
        centroid: centroidItems(c),
        labels: [...lab, centroidLabel(c)],
        caption: 'Wyróżniona duża kulka to średnia pozycja; przerywana kreska schodzi od niej pionowo do podłogi.',
      });
    case 'elipsoida':
      return {
        ...buildScene({
          ...base,
          samples: sampleItems(s.pts, BALCONY_FLOOR, 0.3),
          centroid: centroidItems(c),
          axes: sum.axes.map((a, k) => axisSegment(`os-${k}`, sum.center, a.dir, a.sd)),
          profile: ellipseSeries(sum),
          labels: [...lab.slice(1), ...axisLabels(sum)],
          caption: `Trzy odcinki to osie główne (każdy sięga na jedno odchylenie w obie strony), trzy elipsy — przekroje elipsoidy sięgającej na ${fmtCount(ELLIPSOID_SD, 'odchylenie', 'odchylenia', 'odchyleń')}.`,
        }),
        overlays: [covTable(sum)],
      };
    case 'woksele':
    case 'za-male': {
      const size = s.phase === 'woksele' ? VOX_MAIN : s.vox;
      const v = voxels(s.pts, size);
      const best = v.cells.filter((cell) => cell.count === v.max);
      return buildScene({
        ...base,
        voxels: voxelItems(v),
        labels: [
          ...lab,
          label('woksel-max', [ARENA.min[0], ARENA.max[1] + 0.5, ARENA.min[2]], `najwięcej w jednym wokselu: ${probek(v.max)}${best.length > 1 ? ` (${fmtInt(best.length)} ${plural(best.length, 'taki woksel', 'takie woksele', 'takich wokseli')})` : ''}`, {
            anchor: 'left',
            style: 'value',
          }),
        ],
        caption: `Woksele o boku ${m(size, 2)}: im więcej próbek, tym ciemniejszy i mniej przezroczysty klocek. Puste woksele są niewidoczne.`,
      });
    }
    case 'profil':
      return profileScene(s, 1);
    case 'z-gory': {
      const d = density2(s.pts, s.bw);
      const pk = peaks(d, DIMS2);
      return buildScene({
        ...base,
        camera: CAM_TOP,
        map: mapItems(d),
        peaks: peakItems(peakPoints2(pk)),
        labels: [label('liczba', [ARENA.min[0] + 0.3, 0, ARENA.min[2] - 0.6], `mapa z góry, szerokość ${m(s.bw)}: ${skupisk(pk.length)}`, { anchor: 'left', style: 'value' })],
        caption: 'Widok z góry: gęstość próbek na podłodze, wysokość pominięta. Ciemniejsza płytka = więcej czasu spędzonego nad tym miejscem.',
      });
    }
    case 'gestosc-3d':
      return density3Scene(s);
    case 'odpowiedz': {
      const lv = levelCenters(s.pts);
      const [lowShare, highShare] = fmtPctPair(1 - lv.nHigh / sum.n);
      return buildScene({
        ...base,
        samples: sampleItems(s.pts, BALCONY_FLOOR, 0.7),
        centroid: centroidItems(c),
        labels: [
          label('dol', [lv.low[0], 0, ARENA.max[2]], `podłoga przy wejściu: ${lowShare} próbek`, { anchor: 'top', style: 'value', tags: ['podloga'] }),
          label('gora', [lv.high[0] + 1.8, lv.high[1] + 0.5, lv.high[2]], `balkon: ${highShare} próbek`, { anchor: 'left', style: 'value', tags: ['balkon'] }),
          label('srodek', [c[0] + 0.3, c[1], c[2]], 'średnia pozycja: w powietrzu', { anchor: 'left', color: 'accent', style: 'value', tags: ['srodek'] }),
        ],
        caption: 'Dwa miejsca, w których gracze naprawdę stoją, i średnia pozycja między nimi, gdzie nikt nie stoi.',
      });
    }
  }
}

function profileScene(s: State, t: number): SceneSpec {
  const p = profileOf(s.pts);
  const humpLabels = p.humps.map((y, k) =>
    label(`garb-${k}`, profilePoint(y, p.values[Math.round(y * 10)], p.top), `garb: ${m(y)}`, { anchor: 'left', style: 'value', tags: ['profil'], opacity: t }),
  );
  return buildScene({
    balcony: BALCONY_FLOOR,
    camera: CAM_MAIN,
    samples: sampleItems(s.pts, BALCONY_FLOOR, 0.3),
    profile: [profileSeries('krzywa', p.values, p.top)],
    profileOpacity: 1,
    labels: [...arenaLabels(BALCONY_FLOOR), ...profileLabels(1), ...humpLabels],
    caption: `Na tylnej ścianie: profil wysokości — gęstość próbek na każdej wysokości, szerokość dzwonków ${m(p.h, 2)}.`,
  });
}

function density3Scene(s: State): SceneSpec {
  const d = density3(s.pts, s.bw);
  const pk = peaks(d, DIMS3);
  const pts = peakPoints3(pk);
  return buildScene({
    balcony: BALCONY_FLOOR,
    camera: CAM_MAIN,
    plateOpacity: 0.15,
    density: densityItems(d),
    peaks: peakItems(pts),
    labels: [
      label('liczba', [ARENA.min[0], ARENA.max[1] + 0.5, ARENA.min[2]], `szerokość ${m(s.bw)}: ${skupisk(pk.length)}`, { anchor: 'left', style: 'value' }),
      ...arenaLabels(BALCONY_FLOOR).slice(0, 1),
    ],
    caption: `Gęstość 3D: półprzezroczyste klocki tam, gdzie gęstość przekracza ${fmtPct(SHOW_SHARE)} najwyższej. Pomarańczowe kulki to skupiska.`,
  });
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: kulki spadają na swoje miejsca, kamera okrąża Arenę. */
function cloudFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = phase(t, 0, 0.3);
  return buildScene({
    balcony: BALCONY_FLOOR,
    camera: orbitCamera(phase(t, 0, 1)),
    samples: sampleItems(next.pts, BALCONY_FLOOR, p, 1.5 * (1 - p)),
    labels: arenaLabels(BALCONY_FLOOR),
    caption: 'Próbki pojawiają się w Arenie, kamera okrąża scenę.',
  });
}

/** Dopasowanie osi x, y, z do osi głównych (największa suma |cos|). */
const PERMS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
function matchAxes(s: CloudSummary): number[] {
  let best = PERMS[0];
  let bestScore = -1;
  for (const perm of PERMS) {
    // perm[d] = numer osi głównej przypisanej osi d
    const score = perm.reduce((acc, k, d) => acc + Math.abs(s.axes[k].dir[d]), 0);
    if (score > bestScore) {
      bestScore = score;
      best = perm;
    }
  }
  return best;
}

/** Krok 3: odcinki odchyleń wzdłuż x, y, z rosną, potem obracają się do osi głównych; na końcu pojawiają się elipsy. */
function ellipsoidFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const s = summaryOf(next.pts);
  const c = shownCenter(s);
  const grow = phase(t, 0, 0.35);
  const turn = phase(t, 0.4, 0.8);
  const ring = phase(t, 0.8, 1);
  const perm = matchAxes(s);
  const names = ['x', 'y', 'z'];
  const segs = [];
  const labels: LabelItem[] = [];
  for (let d = 0; d < 3; d++) {
    const k = perm[d];
    const e: V3 = [0, 0, 0];
    e[d] = 1;
    const dir = s.axes[k].dir;
    const sign = e[0] * dir[0] + e[1] * dir[1] + e[2] * dir[2] < 0 ? -1 : 1;
    const mix = [0, 1, 2].map((q) => e[q] * (1 - turn) + sign * dir[q] * turn) as V3;
    const len = Math.hypot(...mix) || 1;
    const u = mix.map((v) => v / len) as V3;
    const sdLen = (s.axisSd[d] * (1 - turn) + s.axes[k].sd * turn) * grow;
    segs.push(axisSegment(`os-${k}`, s.center, u, Math.max(1e-3, sdLen)));
    const end = [0, 1, 2].map((q) => s.center[q] + sign * u[q] * sdLen * AXIS_END[k]) as V3;
    labels.push(
      label(`os-${k}`, end, turn < 0.5 ? `${names[d]}: ${m(s.axisSd[d], 2)}` : `oś ${fmtInt(k + 1)}: ${m(s.axes[k].sd, 2)}`, {
        anchor: AXIS_ANCHOR[k],
        style: 'value',
        tags: ['os'],
        opacity: grow * (turn < 0.5 ? 1 - 2 * turn : 2 * turn - 1),
      }),
    );
  }
  return buildScene({
    balcony: BALCONY_FLOOR,
    camera: CAM_MAIN,
    samples: sampleItems(next.pts, BALCONY_FLOOR, 0.45 - 0.15 * grow),
    centroid: centroidItems(c),
    axes: segs,
    profile: ellipseSeries(s, ring),
    labels: [...arenaLabels(BALCONY_FLOOR).slice(1), ...labels],
    caption: turn <= 0 ? 'Odchylenia wzdłuż osi x, y i z jako odcinki od środka.' : 'Odcinki obracają się do osi, wzdłuż których chmura rozciąga się najbardziej i najmniej.',
  });
}

/** Krok 6: pamięć podręczna — narastające sumy dzwonków (wiersz k = suma pierwszych k próbek w każdej wysokości). */
const BELLS = 40;
const BELL_GAIN = 60;
const cumCache = new WeakMap<Float64Array, Float64Array>();
function cumulative(pts: Float64Array, h: number): Float64Array {
  let cum = cumCache.get(pts);
  if (cum) return cum;
  const ys = column(pts, 1);
  const L = PROFILE_Y.length;
  cum = new Float64Array((ys.length + 1) * L);
  for (let i = 0; i < ys.length; i++) {
    for (let k = 0; k < L; k++) cum[(i + 1) * L + k] = cum[i * L + k] + bellHeight(PROFILE_Y[k], ys[i], h);
  }
  cumCache.set(pts, cum);
  return cum;
}

/** Klocki wokseli stanu sprzed kroku 6 (liczone raz na parę: próbki, bok). */
const voxItemCache = new WeakMap<Float64Array, Map<number, ReturnType<typeof voxelItems>>>();
function voxItemsOf(pts: Float64Array, size: number): ReturnType<typeof voxelItems> {
  let m = voxItemCache.get(pts);
  if (!m) voxItemCache.set(pts, (m = new Map()));
  let items = m.get(size);
  if (!items) m.set(size, (items = voxelItems(voxels(pts, size))));
  return items;
}

function profileFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = profileOf(next.pts);
  const ys = column(next.pts, 1);
  const n = ys.length;
  const L = PROFILE_Y.length;
  const show = phase(t, 0, 0.3);
  const sumUp = phase(t, 0.35, 0.95);
  const cum = cumulative(next.pts, p.h);
  const k = Math.round(n * sumUp);
  const partial = Array.from({ length: L }, (_, j) => cum[k * L + j] / n);
  const bells = Array.from({ length: BELLS }, (_, b) => {
    const i = Math.round((b * (n - 1)) / (BELLS - 1));
    const vals = PROFILE_Y.map((y) => (bellHeight(y, ys[i], p.h) / n) * BELL_GAIN);
    return profileSeries(`dzwon-${b}`, vals, p.top, { color: 'orange', width: 1.5, opacity: show * (1 - sumUp) });
  });
  const vox = voxItemsOf(prev.pts, prev.vox);
  return buildScene({
    balcony: BALCONY_FLOOR,
    camera: CAM_MAIN,
    voxels: mixBlocks(vox, [], show),
    samples: sampleItems(next.pts, BALCONY_FLOOR, 0.3 * show),
    profile: [...bells, profileSeries('krzywa', partial, p.top, { opacity: sumUp > 0 ? 1 : 0 })],
    profileOpacity: show,
    labels: [...arenaLabels(BALCONY_FLOOR), ...profileLabels(show)],
    caption: sumUp <= 0 ? `Każda próbka dostaje mały dzwonek na swojej wysokości (tu ${fmtInt(BELLS)} z nich, powiększone ${fmtInt(BELL_GAIN)} razy).` : 'Dzwonki kolejnych próbek sumują się w krzywą.',
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const AXIS_NAMES = ['x', 'y (wysokość)', 'z'];

function centerFormulas(s: CloudSummary): LiveFormula[] {
  const c = shownCenter(s);
  return [0, 1, 2].map((d) => ({
    result: term(`średnia ${AXIS_NAMES[d]}`, c[d], fmtFixed(c[d], 2), 'srodek'),
    expr: [term(`suma ${AXIS_NAMES[d].split(' ')[0]}`, round1(s.sums[d]), fmtFixed(round1(s.sums[d]), 1), 'probki'), '/', term('liczba próbek', s.n, fmtInt(s.n), 'probki')],
    ...(d === 1
      ? {
          note: `Bez losowania: ${fmtNum(1 - BALCONY_SHARE, 1)} × ${fmtNum(EYE, 1)} + ${fmtNum(BALCONY_SHARE, 1)} × ${fmtNum(BALCONY_CLUSTER.center[1], 1)} = ${fmtNum(trueCentroid()[1], 1)} m (udział próbek × wysokość oczu w każdym skupisku).`,
        }
      : {}),
  }));
}

// ───────────────────────────── predykcje ─────────────────────────────

const CENTER_OPTIONS = [
  { id: 'wejscie', text: 'przy wejściu z Tunelu, na wysokości oczu graczy z podłogi' },
  { id: 'balkon', text: 'na balkonie, na wysokości oczu graczy z balkonu' },
  { id: 'powietrze', text: 'w powietrzu między podłogą a balkonem' },
  { id: 'srodek-areny', text: 'na środku Areny' },
];

const predictCenter: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CENTER,
  title: 'gdzie wypadnie średnia pozycja',
  prompt: 'Pulpit podaje „średnią pozycję gracza”: osobno średnią każdej współrzędnej — x, y (wysokości) i z. **Gdzie w Arenie wypadnie ten punkt?**',
  input: { type: 'choice', options: CENTER_OPTIONS },
  hints: [
    'Spójrz na kulki z boku: na ilu wysokościach leżą?',
    'Średnia wysokość to suma wysokości podzielona przez liczbę próbek. Wysokości są dwie: oczy na podłodze i oczy na balkonie.',
    'Średnia dwóch grup leży między nimi, bliżej większej. Większa grupa stoi na podłodze, ale druga ciągnie wynik w górę.',
  ],
  explanation: 'Średnia pozycja to trzy zwykłe średnie. Każda z nich leży między skupiskami, więc punkt wypada tam, gdzie nikt nie stoi.',
  reveal(answer, state) {
    const s = summaryOf((state as State).pts);
    const c = shownCenter(s);
    const lv = levels((state as State).pts);
    const above = c[1] - lv.low;
    const below = lv.high - c[1];
    const truthText = `${pos3(c)}: ${m(above)} nad oczami graczy z podłogi i ${m(below)} pod oczami graczy z balkonu`;
    if (answer === 'powietrze') {
      return { truthText, verdict: 'trafione', comment: 'Tak. Średnia wysokość wypada między piętrami, w miejscu, gdzie nikt nie ma oczu.' };
    }
    const why: Record<string, string> = {
      wejscie: `To najczęstsza odpowiedź: „tam jest najwięcej graczy”. Ale średnia liczy też próbki z balkonu i one ciągną wysokość w górę o ${m(above)}.`,
      balkon: `Na balkonie stoi mniej próbek niż na podłodze, więc średnia nie może być bliżej balkonu. Wypada ${m(below)} pod oczami graczy z balkonu.`,
      'srodek-areny': `Środek Areny to ${pos3([(ARENA.min[0] + ARENA.max[0]) / 2, (ARENA.min[1] + ARENA.max[1]) / 2, (ARENA.min[2] + ARENA.max[2]) / 2], 0)}. Średnia pozycja nie ma związku z kształtem sali: wypada tam, gdzie leżą próbki, czyli nad wejściem, ${m(Math.hypot(c[0] - (ARENA.min[0] + ARENA.max[0]) / 2, c[2] - (ARENA.min[2] + ARENA.max[2]) / 2))} w poziomie od środka Areny. I w powietrzu.`,
    };
    return { truthText, verdict: 'daleko', comment: why[String(answer)] ?? 'Średnia leży między skupiskami.' };
  },
  samples: { correct: 'powietrze', wrong: 'wejscie' },
};

/** Odsetek pojedynczych wokseli przy małym boku (do predykcji kroku 5). */
export function singlesShare(pts: Float64Array, size: number = VOX_SMALL): { share: number; singles: number; occupied: number } {
  const v = voxels(pts, size);
  return { share: v.singles / v.occupied, singles: v.singles, occupied: v.occupied };
}

const pctPoints = (v: number): string => fmtPct(v / 100);

/** Liczby przebiegu domyślnego do stałych podpowiedzi predykcji kroku 5. */
const DEF_CLOUD = defaultCloud();
const DEF_N = DEF_CLOUD.length / 3;
const DEF_AVG_MAIN = Math.round(DEF_N / voxels(DEF_CLOUD, VOX_MAIN).occupied);
const SMALL_PER_MAIN = Math.round((VOX_MAIN / VOX_SMALL) ** 3);
const DEF_SMALL = singlesShare(DEF_CLOUD);

const predictSingles: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SINGLES,
  title: 'woksele z jedną próbką',
  prompt: `Zmniejszamy woksel z boku ${m(VOX_MAIN, 0)} do ${m(VOX_SMALL, 2)}. **Jaki odsetek zajętych wokseli będzie miał tylko jedną próbkę?**`,
  input: { type: 'slider', min: 0, max: 100, step: 5, format: pctPoints },
  hints: [
    'Woksel mniejszy o połowę boku ma ośmiokrotnie mniejszą objętość. Ile to razy dla boku cztery razy mniejszego?',
    `Przy boku ${m(VOX_MAIN, 0)} zajęty woksel miał średnio ok. ${fmtInt(DEF_AVG_MAIN)} próbek. Rozłóż je na ${fmtCount(SMALL_PER_MAIN, 'mały sześcian', 'małe sześciany', 'małych sześcianów')}: na jeden wypada średnio ${fmtInt(DEF_AVG_MAIN)} / ${fmtInt(SMALL_PER_MAIN)} ≈ ${fmtNum(DEF_AVG_MAIN / SMALL_PER_MAIN, 1)} próbki. Co to znaczy dla większości małych sześcianów?`,
    `Przy średnio ${fmtNum(DEF_AVG_MAIN / SMALL_PER_MAIN, 1)} próbki na mały sześcian większość z nich zostaje pusta. Te, które coś złapały, mają zwykle jedną próbkę, a po kilka mają tylko te w samym środku skupisk. W danych: ${probek(DEF_N)} na ${fmtCount(DEF_SMALL.occupied, 'zajęty woksel', 'zajęte woksele', 'zajętych wokseli')}, średnio ${probekAvg(DEF_N / DEF_SMALL.occupied)} na zajęty, więc ok. ${fmtPct(DEF_SMALL.share)} zajętych ma jedną próbkę.`,
  ],
  explanation: 'Przy małym boku próbek nie starcza: większość zajętych wokseli dostaje jedną próbkę i mapa staje się zbiorem kropek.',
  reveal(answer, state) {
    const r = singlesShare((state as State).pts);
    const g = Number(answer);
    const verdict = guessVerdict(g, r.share);
    const comment =
      verdict === 'trafione'
        ? 'Trafione. Tak mały woksel pokazuje głównie pojedyncze próbki, a nie miejsca, gdzie gracze się gromadzą.'
        : g < r.share * 100
          ? `Typowa intuicja: „próbek jest ${fmtInt(N)}, starczy”. Ale ${probek(N)} rozkłada się na ${wokseli(r.occupied)}, średnio ${probekAvg(N / r.occupied)} na zajęty woksel.`
          : `Za wysoko: część wokseli w samym środku skupisk wciąż ma po kilka próbek. Średnio wypada ${probekAvg(N / r.occupied)} na zajęty woksel.`;
    return { truthText: `${fmtPct(r.share)} (${fmtInt(r.singles)} z ${fmtInt(r.occupied)} zajętych)`, verdict, comment };
  },
  samples: { correct: 65, wrong: 15 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'chmura',
    title: 'Chmura próbek',
    what: (s) =>
      `Każda kulka to jedna [[próbka]]: pozycja oczu awatara (x, y, z) zapisana w jednej chwili popołudnia. Jest ich ${fmtInt(s.pts.length / 3)}. x biegnie wzdłuż Areny, y to wysokość nad podłogą, z — w głąb, od wejścia do tylnej ściany. Kamera okrąża scenę; potem obracasz ją sam.`,
    why: () =>
      'Zanim streścimy dane jedną liczbą albo mapą, trzeba zobaczyć, jak wyglądają. Każdy opis w następnych krokach coś zgubi; patrząc na chmurę wiesz, czego szukać. Tu widać dwa piętra: kulki tuż nad podłogą przy wylocie Tunelu i kulki nad płytą balkonu.',
    apply: (s) => ({ ...s, phase: 'chmura' }),
    animate: { duration: 8, frame: cloudFrame, lead: 'Wpuszczamy próbki do Areny i obracamy kamerę dookoła.' },
  },
  {
    id: 'srodek',
    title: 'Średnia pozycja',
    what: (s) => {
      const sum = summaryOf(s.pts);
      const c = shownCenter(sum);
      return `Liczymy średnią każdej współrzędnej osobno: średnią x, średnią y i średnią z. Te trzy liczby wyznaczają jeden punkt: [[środek ciężkości]] (centroid). Wychodzi ${pos3(c)}. Na scenie to kulka z przerywaną kreską do podłogi.`;
    },
    why: (s) => {
      const sum = summaryOf(s.pts);
      const c = shownCenter(sum);
      const lv = levels(s.pts);
      return `Średnia w 3D to po prostu trzy zwykłe średnie. I tak jak przy dwugarbnym histogramie w lekcji 1.7, może wypaść tam, gdzie nikogo nie ma: ${m(c[1] - lv.low)} nad oczami graczy z podłogi i ${m(lv.high - c[1])} pod oczami graczy z balkonu. Pulpitowa „średnia pozycja gracza” to punkt w powietrzu.\n\nŚredni punkt nie mówi, jak daleko i w którą stronę rozchodzą się próbki. To opisze następny krok.`;
    },
    formulas: (s) => centerFormulas(summaryOf(s.pts)),
    predict: predictCenter,
    apply: (s) => ({ ...s, phase: 'srodek' }),
  },
  {
    id: 'elipsoida',
    title: 'Elipsoida rozrzutu',
    what: (s) => {
      const sum = summaryOf(s.pts);
      const [a1, a2, a3] = sum.axes;
      return `Najpierw [[odchylenie standardowe]] każdej osi osobno: x ${m(sum.axisSd[0], 2)}, y ${m(sum.axisSd[1], 2)}, z ${m(sum.axisSd[2], 2)}. Potem odcinki obracają się do **osi głównych**: kierunków, wzdłuż których chmura rozciąga się najbardziej i najmniej. Odchylenia wzdłuż nich to ${m(a1.sd, 2)}, ${m(a2.sd, 2)} i ${m(a3.sd, 2)}. Bryła rozpięta na tych osiach to [[elipsoida rozrzutu]] (covariance ellipsoid); elipsy na scenie sięgają na ${fmtCount(ELLIPSOID_SD, 'odchylenie', 'odchylenia', 'odchyleń')} od środka.`;
    },
    why: (s) => {
      const sum = summaryOf(s.pts);
      const ang = angleDeg(sum.axes[0].dir, AB);
      const cxy = sum.cov[0][1];
      const cyz = sum.cov[1][2];
      return `Oś pochyla się tam, gdzie dwie współrzędne idą w parze. Mówi o tym [[kowariancja]] z lekcji 1.10, zebrana dla wszystkich par osi w tabelę: [[macierz kowariancji]] (covariance matrix) w rogu sceny. Kowariancja x z y wynosi ${fmtFixed(cxy, 2)}: ${cxy > 0 ? 'kto stoi wyżej, stoi zwykle dalej wzdłuż Areny (większe x)' : 'kto stoi wyżej, stoi zwykle bliżej początku Areny (mniejsze x)'}. Kowariancja y z z: ${fmtFixed(cyz, 2)}, ${cyz < 0 ? 'wyżej znaczy głębiej, dalej od wejścia' : 'wyżej znaczy bliżej wejścia'}. Najdłuższa oś odchyla się tylko o ${fmtNum(ang, 0)}° od odcinka łączącego wejście z balkonem.\n\nJedna bryła opisuje rozrzut i kierunek, ale dwa skupiska dalej wyglądają w niej jak jedno wydłużone. Żeby zobaczyć, gdzie próbek jest dużo, a gdzie wcale, trzeba je policzyć w kawałkach przestrzeni.`;
    },
    formulas: (s) => {
      const sum = summaryOf(s.pts);
      const a = sum.axes[0];
      const sd2 = Math.round(a.sd * 100) / 100;
      return [
        {
          result: term('odchylenie wzdłuż najdłuższej osi', a.sd, fmtFixed(a.sd, 2), 'os'),
          expr: ['pierwiastek z (', term('rozrzut (wariancja) wzdłuż tej osi', a.sd * a.sd, fmtFixed(a.sd * a.sd, 2)), ')'],
          note: 'Rozrzut wzdłuż osi głównych liczy program z macierzy kowariancji (w Pythonie `numpy.linalg.eigh`).',
        },
        {
          result: term('półoś elipsoidy', ELLIPSOID_SD * sd2, fmtFixed(ELLIPSOID_SD * sd2, 2), 'elipsoida'),
          expr: [term('liczba odchyleń', ELLIPSOID_SD, fmtInt(ELLIPSOID_SD)), '×', term('odchylenie wzdłuż najdłuższej osi', sd2, fmtFixed(sd2, 2), 'os')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'elipsoida' }),
    animate: { duration: 6, frame: ellipsoidFrame, lead: 'Odkładamy od środka odchylenia wzdłuż osi x, y i z.' },
  },
  {
    id: 'woksele',
    title: 'Woksele',
    what: (s) => {
      const v = voxels(s.pts, VOX_MAIN);
      return `Dzielimy Arenę na sześciany o boku ${m(VOX_MAIN, 0)} i w każdym liczymy próbki. Taki sześcian to [[woksel]] (voxel): [[koszyk]] [[histogram|histogramu]] z lekcji 0.4, tylko w trzech wymiarach. Zajętych jest ${fmtInt(v.occupied)} z ${fmtInt(v.total)} wokseli, w najgęstszym ${verbFor(v.max, 'leży', 'leżą', 'leży')} ${probek(v.max)}.`;
    },
    why: (s) => {
      const v = voxels(s.pts, VOX_MAIN);
      const ys = [...new Set(v.cells.filter((c) => c.count >= v.max / 4).map((c) => c.index[1]))].sort((a, b) => a - b);
      return `Woksele nie zakładają żadnego kształtu chmury. Widać dwa piętra najgęstszych klocków: ${fmtList(ys.map((k) => `od ${fmtInt(k * VOX_MAIN)} do ${fmtInt((k + 1) * VOX_MAIN)} m`), 'i')} nad podłogą (woksele z co najmniej ćwiercią najwyższej liczby próbek). Tego elipsoida nie pokazała.\n\nWynik zależy jednak od boku woksela. Następny krok sprawdza, co się dzieje, gdy go zmniejszymy.`;
    },
    formulas: (s) => {
      const v = voxels(s.pts, VOX_MAIN);
      const b = term('bok woksela', VOX_MAIN, fmtNum(VOX_MAIN));
      return [
        {
          result: term('liczba wokseli Areny', v.total, fmtInt(v.total)),
          expr: ['(', term('długość', ARENA_SIZE[0], fmtInt(ARENA_SIZE[0])), '/', b, ')', '×', '(', term('wysokość', ARENA_SIZE[1], fmtInt(ARENA_SIZE[1])), '/', b, ')', '×', '(', term('szerokość', ARENA_SIZE[2], fmtInt(ARENA_SIZE[2])), '/', b, ')'],
        },
        {
          result: term('średnio próbek w zajętym wokselu', N / v.occupied, fmtNum(N / v.occupied, 1), 'woksele'),
          expr: [term('liczba próbek', N, fmtInt(N)), '/', term('zajęte woksele', v.occupied, fmtInt(v.occupied), 'woksele')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'woksele' }),
  },
  {
    id: 'za-male',
    title: 'Za małe woksele',
    what: (s) => {
      const v = voxels(s.pts, s.vox);
      return `Bok woksela zmieniasz suwakiem pod kartą. Teraz ${m(s.vox, 2)}: zajętych ${fmtInt(v.occupied)}, z czego ${fmtInt(v.singles)} ma tylko jedną próbkę (${fmtPct(v.singles / v.occupied)}).`;
    },
    why: (s) => {
      const sizes = VOX_STEP_VALUES.map((b) => ({ b, v: voxels(s.pts, b) }));
      const list = sizes.map(({ b, v }) => `${m(b, 2)} — ${fmtPct(v.singles / v.occupied)}`).join(', ');
      return `Za mały woksel to mapa pojedynczych kropek: [[szum]], jak za wąskie koszyki histogramu w lekcji 0.4. Za duży zlewa w jeden klocek miejsca odległe o metr czy dwa i szczegół znika. Odsetek pojedynczych wokseli przy kolejnych bokach: ${list}.\n\nWoksel ma ostre ściany: próbka tuż za ścianą trafia do sąsiada. Następny krok zastępuje liczenie w pudełkach gładkim wygładzaniem.`;
    },
    formulas: (s) => {
      const v = voxels(s.pts, s.vox);
      return [
        {
          result: term('odsetek pojedynczych', v.singles / v.occupied, fmtPct(v.singles / v.occupied), 'pojedyncze'),
          expr: [term('woksele z jedną próbką', v.singles, fmtInt(v.singles), 'pojedyncze'), '/', term('zajęte woksele', v.occupied, fmtInt(v.occupied), 'woksele')],
        },
      ];
    },
    predict: predictSingles,
    controls: ['bok'],
    apply: (s, env) => ({ ...s, phase: 'za-male', vox: num(env, 'bok', VOX_SMALL) }),
  },
  {
    id: 'profil',
    title: 'Wygładzanie wysokości',
    what: (s) => {
      const p = profileOf(s.pts);
      return `Zostawiamy na chwilę x i z i patrzymy tylko na wysokość. Każda próbka dostaje mały dzwonek o szerokości ${m(p.h, 2)}, postawiony na jej wysokości. Dzwonki wszystkich próbek sumujemy i dzielimy przez liczbę próbek. Wychodzi krzywa na tylnej ścianie: [[gęstość jądrowa]] (kernel density estimate, KDE). Ma ${p.humps.length === 2 ? 'dwa garby' : `${fmtInt(p.humps.length)} garbów`}: ${fmtList(p.humps.map((y) => m(y)))}.`;
    },
    why: (s) => {
      const p = profileOf(s.pts);
      return `To gładki histogram bez krawędzi koszyków: próbka nie wpada do jednego pudełka, tylko rozmywa się na sąsiednie wysokości. Szerokość dzwonka to [[szerokość wygładzania]] (bandwidth); tu ${m(p.h, 2)} z reguły kciuka Silvermana. Garby na wysokości oczu graczy z podłogi i z balkonu, a na średniej wysokości z kroku ${krok('srodek')} krzywa prawie leży na zerze.\n\nTo samo wygładzanie zrobimy na mapie: najpierw w dwóch wymiarach, z góry, jak na pulpicie.`;
    },
    formulas: (s) => {
      const p = profileOf(s.pts);
      const c = shownCenter(summaryOf(s.pts));
      const n = s.pts.length / 3;
      return [EYE, Math.round(c[1] * 10) / 10].map((y, k) => {
        const sumB = round1(bellSum(s.pts, y, p.h));
        return {
          result: term(`gęstość na wysokości ${m(y)}`, sumB / n, fmtFixed(sumB / n, 3), 'profil'),
          expr: [term('suma wysokości dzwonków w tym punkcie', sumB, fmtFixed(sumB, 1), 'probki'), '/', term('liczba próbek', n, fmtInt(n))],
          ...(k === 1 ? { note: 'To wysokość środka ciężkości: gęstość prawie zero, czyli prawie nikt tam nie ma oczu.' } : {}),
        };
      });
    },
    apply: (s) => ({ ...s, phase: 'profil' }),
    animate: { duration: 7, frame: profileFrame, lead: 'Stawiamy dzwonek na wysokości każdej próbki.' },
  },
  {
    id: 'z-gory',
    title: 'Mapa z góry',
    what: (s) => {
      const k = peaks(density2(s.pts, s.bw), DIMS2).length;
      return `Kamera patrzy pionowo w dół. Wygładzamy pozycje na podłodze (x, z) dzwonkami o szerokości ${m(s.bw)} i pomijamy wysokość. Tak wygląda typowa mapa ciepła (heatmap) z pulpitu. ${k === 1 ? 'Widać jedno skupisko przy wejściu.' : `Widać ${skupisk(k)}.`}`;
    },
    why: (s) => {
      const lc = levelCenters(s.pts);
      const dx = lc.high[0] - lc.low[0];
      const dz = lc.high[2] - lc.low[2];
      return `Balkon leży nad wejściem: z góry skupiska dzieli tylko ${m(Math.hypot(dx, dz))}, a w pionie ${m(lc.high[1] - lc.low[1])}. Mapa z góry sumuje piętra, więc dzwonki obu skupisk zlewają się w jedną plamę i balkon znika. Wysokość to osobna kolumna danych, a nie dekoracja.\n\nW następnym kroku wygładzamy w trzech wymiarach naraz.`;
    },
    formulas: (s) => {
      const lc = levelCenters(s.pts);
      const r = (x: number): number => Math.round(x * 100) / 100;
      const dx = r(lc.high[0] - lc.low[0]);
      const dz = r(lc.high[2] - lc.low[2]);
      const dy = r(lc.high[1]) - r(lc.low[1]);
      return [
        {
          result: term('odległość skupisk w poziomie', Math.hypot(dx, dz), fmtFixed(Math.hypot(dx, dz), 2)),
          expr: ['pierwiastek z (', term('różnica x', dx, fmtFixed(dx, 2)), '×', term('różnica x', dx, fmtFixed(dx, 2)), '+', term('różnica z', dz, fmtFixed(dz, 2)), '×', term('różnica z', dz, fmtFixed(dz, 2)), ')'],
          note: 'Różnice średnich pozycji próbek z balkonu i z podłogi (próbki powyżej i poniżej płyty balkonu).',
        },
        {
          result: term('odległość skupisk w pionie', dy, fmtFixed(dy, 2)),
          expr: [term('średnia wysokość na balkonie', r(lc.high[1]), fmtFixed(r(lc.high[1]), 2), 'balkon'), '−', term('średnia wysokość na podłodze', r(lc.low[1]), fmtFixed(r(lc.low[1]), 2), 'podloga')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'z-gory', bw: BW_DEFAULT }),
  },
  {
    id: 'gestosc-3d',
    title: 'Gęstość w 3D',
    what: (s) => {
      const k = peaks(density3(s.pts, s.bw), DIMS3).length;
      return `Wracamy do widoku z ukosa i stawiamy dzwonki w trzech wymiarach naraz. Klocki pokazują miejsca, gdzie gęstość jest duża. **Skupisko** to miejsce, w którym gęstość jest większa niż u wszystkich sąsiadów i przekracza ${fmtPct(PEAK_SHARE)} najwyższej. Szerokość ${m(s.bw)}: **${skupisk(k)}**. Szerokość zmieniasz suwakiem pod kartą.`;
    },
    why: (s) => {
      const runs = bwRuns(clusterCurveHead(s.pts), 2);
      const range =
        runs.length > 0
          ? `Dla tych próbek dwa skupiska wychodzą przy szerokości ${fmtList(runs.map(([a, b]) => (a === b ? m(a / 10) : `od ${fmtNum(a / 10, 1)} do ${m(b / 10)}`)), 'i')}.`
          : 'Dla tych próbek dokładnie dwóch skupisk nie ma przy żadnej szerokości z suwaka.';
      return `Szerokość wygładzania ma być mniejsza niż mniej więcej połowa odstępu między tym, co chcesz rozróżnić, i większa niż odstęp między sąsiednimi próbkami. Za wąskie dzwonki dają skupiska z szumu, za szerokie zlewają piętra: dzwonek szerszy niż mniej więcej połowa odstępu pięter (${m(BALCONY_CLUSTER.center[1] - FLOOR_CLUSTER.center[1], 0)}) łączy je w jedno. ${range}`;
    },
    controls: ['bw'],
    apply: (s, env) => ({ ...s, phase: 'gestosc-3d', bw: num(env, 'bw', BW_DEFAULT) }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź dla projektanta',
    what: (s) => {
      const sum = summaryOf(s.pts);
      const lv = levelCenters(s.pts);
      const [low, high] = fmtPctPair(1 - lv.nHigh / sum.n);
      return `Średnia pozycja ${pos3(shownCenter(sum))} to punkt w powietrzu, a mapa z góry pokazuje jedno skupisko. Opis 3D mówi więcej: ${low} próbek, czyli ${low} czasu, to gracze na podłodze przy wylocie Tunelu, ${high} — gracze na balkonie ${m(lv.high[1] - lv.low[1])} wyżej.`;
    },
    why: () =>
      `Odpowiedź dla projektanta: eksponat w zasięgu wzroku z obu miejsc, a nie „w średniej”, gdzie nikt nie stoi. Do takiej odpowiedzi trzeba było wszystkich trzech wymiarów. Próbki liczą jednak czas, a nie ludzi; o tym, kiedy to zwodzi, mówią Pułapki.`,
    formulas: (s) => {
      const lv = levelCenters(s.pts);
      const n = s.pts.length / 3;
      return [
        {
          result: term('udział balkonu', lv.nHigh / n, fmtPct(lv.nHigh / n), 'balkon'),
          expr: [term(`próbki powyżej ${m(BALCONY_FLOOR, 0)}`, lv.nHigh, fmtInt(lv.nHigh), 'balkon'), '/', term('wszystkie próbki', n, fmtInt(n))],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.15: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────


const lesson: Lesson<State> = {
  id: '1.15',
  title: 'Gdzie w Arenie naprawdę stoją gracze?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.1', '1.4', '0.4'],
  defaultSeed: DEFAULT_SEED,
  question: (s) =>
    `Projektant Areny pyta: „gdzie gracze spędzają czas — gdzie postawić nowy eksponat?”. Masz ${probek(s.pts.length / 3)} pozycji (x, y, z) z jednego popołudnia. Pulpit podaje „średnią pozycję gracza” i mapę ciepła widzianą z góry. **Czy to wystarczy, żeby odpowiedzieć?**`,
  params: [
    {
      id: 'bok',
      label: 'Bok woksela',
      help: 'Długość krawędzi sześcianu, w którym liczymy próbki.',
      kind: 'slider',
      default: VOX_SMALL,
      min: VOX_STEP_VALUES[0],
      max: VOX_STEP_VALUES[VOX_STEP_VALUES.length - 1],
      values: VOX_STEP_VALUES,
      format: (v) => m(v, 2),
    },
    {
      id: 'bw',
      label: 'Szerokość wygładzania',
      help: 'Szerokość dzwonka stawianego na każdej próbce.',
      kind: 'slider',
      default: BW_DEFAULT,
      min: BW_VALUES[0],
      max: BW_VALUES[BW_VALUES.length - 1],
      step: 0.1,
      format: (v) => m(v),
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
export { PROFILE };
