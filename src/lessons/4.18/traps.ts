/**
 * Pułapki 4.18: (1) regularna siatka zgrywa się z rytmem opraw w hali; (2) ciąg Sobola bez przemieszania nie daje niepewności.
 * Sceny płaskie (ortho): plan hali z góry z histogramem odległości od opraw; rzędy oszacowań z kolejnych powtórzeń.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, Demo, LabelItem, LineSeries, SceneSpec, Trap } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import {
  ARENA, CELLS, CONV_N, FORK, LAMP_GAP, N_PROBES, ballEstimate, ballTruth, layout, randomError, stepNo, world, DEFAULT_OPTIONS,
} from './model';
import type { Vec3 } from '../../world';
import { pct2 } from './scene';

const [W, , D] = ARENA;

// ───────────────────────────── pułapka 1: siatka i rytm opraw ─────────────────────────────

export const LAMP_BINS = 7;
const HALF_GAP = LAMP_GAP / 2;

/** Odległość wzdłuż hali od najbliższej oprawy (oprawy stoją co LAMP_GAP, od ściany do ściany). */
export const lampDistance = (x: number): number => {
  const r = x % LAMP_GAP;
  return Math.min(r, LAMP_GAP - r);
};

export interface LampState {
  arrangement: 'siatka' | 'drganie';
  pts: Vec3[];
  distances: number[];
  counts: number[];
  meanDistance: number;
}

export function lampState(arrangement: 'siatka' | 'drganie', env: Parameters<typeof world>[0]): LampState {
  const pts = layout(arrangement, world(env, FORK.drganie), DEFAULT_OPTIONS);
  const distances = pts.map((p) => lampDistance(p[0]));
  const counts = new Array<number>(LAMP_BINS).fill(0);
  for (const d of distances) counts[Math.min(LAMP_BINS - 1, Math.floor((d / HALF_GAP) * LAMP_BINS))]++;
  return { arrangement, pts, distances, counts, meanDistance: mean(distances) };
}

const LAMP_CAM: CameraSpec = { mode: 'ortho', position: [0, 0.4, 20], target: [0, 0.4, 0], viewHeight: 13, viewWidth: 17 };
const HIST_Y = -4.4, HIST_H = 3;

export function lampScene(s: LampState): SceneSpec {
  const hx = (x: number): number => x - W / 2, hy = (z: number): number => 0.4 + (D - z); // z = 0 u góry planu
  const lamps: LineSeries[] = [];
  for (let k = 0; k * LAMP_GAP <= W + 1e-9; k++) lamps.push({ key: `o${k}`, points: [[hx(k * LAMP_GAP), hy(0), 0], [hx(k * LAMP_GAP), hy(D), 0]], color: 'orange', width: 3, dashed: true, tags: ['oprawy'] });
  const probes: BlockItem[] = s.pts.map((p, i) => ({ key: i, pos: [hx(p[0]), hy(p[2]), 0.1], size: 0.5, color: 'blue', tags: ['sonda'], info: `sonda ${fmtInt(i + 1)}: ${fmtNum(lampDistance(p[0]), 2)} m od najbliższej oprawy` }));
  const binW = W / LAMP_BINS;
  const bars: BlockItem[] = s.counts.map((c, i) => {
    const h = Math.max(0.001, (c / N_PROBES) * HIST_H);
    return { key: i, pos: [hx(binW * (i + 0.5)), HIST_Y + h / 2, 0], size: [binW * 0.85, h, 0.2], color: 'blue', tags: ['sonda'] };
  });
  const counts: LabelItem[] = s.counts.map((c, i) => ({ key: i, pos: [hx(binW * (i + 0.5)), HIST_Y + (c / N_PROBES) * HIST_H + 0.1, 0], text: fmtInt(c), style: 'value', anchor: 'bottom', tags: ['sonda'] }));
  const rim = [[0, 0], [W, 0], [W, D], [0, D], [0, 0]].map(([x, z]) => [hx(x), hy(z), 0] as Vec3);
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'hala', series: [{ key: 'obrys', points: rim, color: 'ink', width: 1.5 }] },
    { kind: 'lines', id: 'oprawy', series: lamps },
    { kind: 'blocks', id: 'sondy', shape: 'sphere', items: probes },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'axis', id: 'os-x', from: [-W / 2, HIST_Y, 0], to: [W / 2, HIST_Y, 0], ticks: [0, 0.5, 1, 1.5, HALF_GAP].map((d) => ({ t: d / HALF_GAP, label: fmtNum(d, 2) })), tickDir: [0, -1, 0], title: 'odległość sondy od najbliższej oprawy [m]' },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'opr', pos: [hx(0.25), hy(0.35), 0], text: `oprawy co ${fmtNum(LAMP_GAP)} m`, style: 'muted', color: 'orange', anchor: 'left' },
      { key: 'plan', pos: [0, -0.1, 0], text: `plan hali z góry (${fmtNum(W)} × ${fmtNum(D)} m); poniżej: ile sond w jakiej odległości od oprawy`, style: 'muted', anchor: 'bottom' },
      ...counts,
    ] },
  ];
  return { camera: LAMP_CAM, actors, caption: s.arrangement === 'siatka' ? 'Siatka: wszystkie sondy stoją dokładnie w połowie odstępu między oprawami.' : 'Z drganiem: odległości od opraw rozkładają się po całym zakresie.' };
}

const lampDemo: Demo<LampState> = {
  params: [{ id: 'uklad', label: 'Układ sond', kind: 'choice', default: 'siatka', options: [{ value: 'siatka', label: 'siatka (środki kratek)' }, { value: 'drganie', label: 'z drganiem' }] }],
  init: (env) => lampState(env.params.uklad === 'drganie' ? 'drganie' : 'siatka', env),
  view: lampScene,
  readouts: (s) => [
    { label: 'średnia odległość sond od najbliższej oprawy', text: `${fmtFixed(s.meanDistance, 2)} m`, value: s.meanDistance, strong: true },
    { label: 'średnia odległość punktów hali od najbliższej oprawy', text: `${fmtFixed(HALF_GAP / 2, 2)} m`, value: HALF_GAP / 2 },
    { label: 'sond w ostatnim przedziale (najdalej od opraw)', text: fmtInt(s.counts[LAMP_BINS - 1]), value: s.counts[LAMP_BINS - 1] },
  ],
  intro: `Przełączaj „Układ sond” między siatką (środki kratek ${fmtInt(CELLS)} × ${fmtInt(CELLS)} × ${fmtInt(CELLS)}) a drganiem (jak w kroku ${stepNo('drganie')}). Pomarańczowe linie to oprawy co ${fmtNum(LAMP_GAP)} m, słupki pokazują, ile sond stoi w jakiej odległości od najbliższej oprawy.`,
};

// ───────────────────────────── pułapka 2: Sobol i niepewność ─────────────────────────────

export const TRAP_N = CONV_N[1];
export const TRAP_REPEATS = 20;
const SOBOL_SHARE = { lo: 0.14, hi: 0.31 };

export interface RepeatState {
  /** Ile powtórzeń pokazano (1 … TRAP_REPEATS). */
  shown: number;
  losowe: number[];
  staly: number[];
  przemieszany: number[];
  truth: number;
}

export function repeatState(env: Parameters<typeof world>[0], shown = 1): RepeatState {
  const base = world(env, FORK.pulapka);
  const o = { ...DEFAULT_OPTIONS, n: TRAP_N };
  const losowe: number[] = [], przemieszany: number[] = [];
  for (let r = 0; r < TRAP_REPEATS; r++) {
    losowe.push(ballEstimate(layout('losowe', base.fork(), o), ARENA));
    przemieszany.push(ballEstimate(layout('sobol', base.fork(), { ...o, scramble: true }), ARENA));
  }
  const once = ballEstimate(layout('sobol', base, o), ARENA);
  return { shown, losowe, staly: new Array<number>(TRAP_REPEATS).fill(once), przemieszany, truth: ballTruth(ARENA) };
}

/** Rozrzut oszacowań z powtórzeń: odchylenie standardowe przez (liczba powtórzeń − 1); 0 przy jednym powtórzeniu. */
export const spreadOf = (xs: readonly number[]): number => (xs.length >= 2 ? sd(xs, 1) : 0);

const xOf = (v: number): number => -7 + ((v - SOBOL_SHARE.lo) / (SOBOL_SHARE.hi - SOBOL_SHARE.lo)) * 14;
const ROWS: Array<{ key: 'losowe' | 'staly' | 'przemieszany'; text: string; y: number; color: Color }> = [
  { key: 'losowe', text: 'losowe punkty', y: 3.2, color: 'blue' },
  { key: 'staly', text: 'Sobol bez przemieszania', y: 0.2, color: 'orange' },
  { key: 'przemieszany', text: 'Sobol przemieszany', y: -2.8, color: 'blue' },
];

export function repeatScene(s: RepeatState): SceneSpec {
  const series: LineSeries[] = [];
  const labels: LabelItem[] = [];
  for (const row of ROWS) {
    const xs = s[row.key].slice(0, s.shown);
    xs.forEach((v, i) => series.push({ key: `${row.key}${i}`, points: [[xOf(v), row.y - 0.7, 0], [xOf(v), row.y + 0.7, 0]], color: row.color, width: 3, opacity: row.key === 'staly' ? 0.45 : 0.8, tags: [row.key] }));
    labels.push({ key: row.key, pos: [-7, row.y + 1.25, 0], text: row.text, style: 'normal', anchor: 'left', tags: [row.key] });
  }
  if (s.shown >= 2) labels.push({ key: 'stale', pos: [xOf(s.staly[0]) + 0.35, ROWS[1].y, 0], text: `${fmtInt(s.shown)} razy ten sam wynik`, style: 'muted', color: 'orange', anchor: 'left', tags: ['staly'] });
  const err = randomError(s.truth, TRAP_N);
  const axis: ActorSpec = { kind: 'axis', id: 'os-x', from: [-7, -4, 0], to: [7, -4, 0], ticks: [0.15, 0.2, 0.25, 0.3].map((v) => ({ t: (xOf(v) + 7) / 14, label: fmtPct(v) })), tickDir: [0, -1, 0], title: 'oszacowanie części hali w kuli' };
  const actors: ActorSpec[] = [
    axis,
    { kind: 'lines', id: 'prawda', series: [{ key: 'prawda', points: [[xOf(s.truth), -3.8, 0], [xOf(s.truth), 5, 0]], color: 'accent', width: 3, tags: ['prawda'] }] },
    { kind: 'lines', id: 'wzor', series: [{ key: 'wzor', points: [[xOf(s.truth - err), -1.15, 0], [xOf(s.truth + err), -1.15, 0]], color: 'neutral', width: 4, tags: ['wzor'] }] },
    { kind: 'lines', id: 'powtorzenia', series },
    { kind: 'labels', id: 'podpisy', items: [...labels, { key: 'prawda', pos: [xOf(s.truth), 5.1, 0], text: `prawda ${pct2(s.truth)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['prawda'] }, { key: 'wzor', pos: [xOf(s.truth + err) + 0.2, -1.15, 0], text: `± ${fmtFixed(err, 3)} (wzór dla losowych)`, style: 'muted', anchor: 'left', tags: ['wzor'] }] },
  ];
  return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0.2, 0], viewHeight: 12, viewWidth: 17 }, actors, caption: `${fmtInt(TRAP_N)} punktów w każdym przebiegu. Każda kreska to wynik jednego przebiegu.` };
}

const repeatDemo: Demo<RepeatState> = {
  params: [],
  init: (env) => repeatState(env),
  view: repeatScene,
  readouts: (s) => {
    const row = (label: string, xs: number[]) => ({ label, text: s.shown >= 2 ? `${fmtFixed(spreadOf(xs.slice(0, s.shown)) * 100, 2)} punktu procentowego` : '—' });
    return [
      { label: 'błąd ze wzoru dla punktów losowych', text: `${fmtFixed(randomError(s.truth, TRAP_N) * 100, 2)} punktu procentowego`, value: randomError(s.truth, TRAP_N) * 100, strong: true },
      row('rozrzut oszacowań: losowe punkty', s.losowe),
      row('rozrzut oszacowań: Sobol bez przemieszania', s.staly),
      { ...row('rozrzut oszacowań: Sobol przemieszany', s.przemieszany), strong: true },
    ];
  },
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(TRAP_REPEATS)} razy`,
    *run(state) {
      for (let k = Math.max(2, state.shown + 1); k <= TRAP_REPEATS; k++) yield { ...state, shown: k };
      return { ...state, shown: TRAP_REPEATS };
    },
    progress: (s) => s.shown / TRAP_REPEATS,
  }],
  intro: `Na starcie każdy rząd pokazuje jeden przebieg. Kliknij „Powtórz ${fmtInt(TRAP_REPEATS)} razy” i patrz, jak rozkładają się wyniki. Szara belka pod prawdą to błąd, który podałby wzór dla punktów losowych. Rozrzut liczony jest przez (liczba powtórzeń − 1).`,
};

export const traps: Trap[] = [
  {
    id: '4.18-t1', title: 'Regularna siatka pokrywa najlepiej',
    claim: `„Postawię sondy w środkach kratek ${fmtInt(CELLS)} × ${fmtInt(CELLS)} × ${fmtInt(CELLS)}: idealnie równo, bez losowania, więc pokrycie hali będzie najlepsze.”`,
    body: `Siatka jest równa, ale zgrywa się z regularną budową hali. W scenariuszu tej lekcji oprawy oświetlenia i kolumny Areny stoją co ${fmtNum(LAMP_GAP)} m wzdłuż hali, dokładnie co szerokość kratki, więc wszystkie sondy stoją w tej samej odległości od opraw: zawsze w połowie odstępu między nimi. Mapa i średnia przechylają się systematycznie, a z samych danych tego nie widać, bo każda sonda „potwierdza” poprzednie. Warstwowo z drganiem zachowuje zaletę siatki (żadna kratka nie jest pusta), ale odległości od opraw są różne, a średnia z sond zbliża się do średniej z całej hali. Oprawy co ${fmtNum(LAMP_GAP)} m to założenie lekcji: w świecie Stacji ich nie ma.`,
    watch: 'Przełączaj „Układ sond” między siatką a drganiem i porównuj słupki oraz średnią odległość od opraw: przy siatce wszystkie sondy lądują w jednym słupku, przy drganiu rozkładają się po całym zakresie.',
    demo: lampDemo,
    fix: { lessonId: '5.4', text: 'Próbkowanie systematyczne' },
  },
  {
    id: '4.18-t2', title: 'Ciąg Sobola poda mi też niepewność wyniku',
    claim: `„Policzę oszacowanie z ${fmtInt(TRAP_N)} punktów Sobola i błąd podam jak dla próby losowej.”`,
    body: `Ciąg bez przemieszania jest ustalony: powtórzenie daje ten sam wynik, więc rozrzutu z powtórzeń po prostu nie ma, a wzór na błąd z próby losowej (pierwiastek z (odsetek × (1 − odsetek) / liczba punktów), tu ${fmtFixed(randomError(ballTruth(ARENA), TRAP_N), 3)}) opisuje punkty losowe i nic nie mówi o tym jednym ciągu: przemieszany Sobol myli się tu, przy ${fmtInt(TRAP_N)} punktach, ok. 2 razy mniej, a przy tysiącach punktów 3–4 razy mniej. Niepewność daje dopiero ciąg przemieszany, liczony kilka razy: rozrzut tych oszacowań to jego typowy błąd, tak jak [[błąd standardowy]] z próby. Dlatego w raporcie z niepewnością używamy przemieszania i powtórzeń, a wynik bez przemieszania podajemy bez przedziału błędu.`,
    watch: `Kliknij „Powtórz ${fmtInt(TRAP_REPEATS)} razy”: kreski Sobola bez przemieszania nakładają się w jedną, przemieszany daje wąski wachlarz, losowe punkty szeroki. Porównaj rozrzuty z błędem ze wzoru.`,
    demo: repeatDemo,
    fix: { lessonId: '6.2', text: 'Błąd standardowy' },
  },
];
