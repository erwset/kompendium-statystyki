/**
 * Pułapki 9.2: wysokie R² przy złym kształcie, niskie R² przy realnym związku, R² rosnące od kolumn szumu.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, Demo, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { linearRegression, simpleRegression } from '../../stats/models';
import { DEFAULT_PAIR, generateRelatedPair } from '../../world';
import { ARENA_AVATARS, STREAM_NOISE, STREAM_TRAP1, STREAM_TRAP2, arenaDrawn, arenaScaled, fitModel, noiseColumns, signString, type Data, type Fit } from './model';
import { CAM, baseLook, r2Text, sceneOf, sesji } from './scene';

// ───────────────────────────── 1. wysokie R² ─────────────────────────────

export const T1_NOISES = [0.2, 1, 3] as const;
export const T1_DRAWS = 500;
/** Średnie R² prostej w Arenie z T1_DRAWS losowań szumu (stałe ziarno — liczba do tekstu). */
export const T1_MEAN_R2 = T1_NOISES.map((s) => {
  const rng = makeEnv(9200, {}).rng(STREAM_TRAP1);
  let acc = 0;
  for (let i = 0; i < T1_DRAWS; i++) {
    const d = arenaDrawn(rng, s);
    acc += pearson(d.x, d.y) ** 2;
  }
  return acc / T1_DRAWS;
});

interface T1 { data: Data; line: Fit; quadFit: Fit; quad: boolean }
const trap1Demo: Demo<T1> = {
  params: [
    { id: 'szum', label: 'Szum (ms)', kind: 'slider', default: 1, min: 0.2, max: 3, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'kwadrat', label: 'dodaj awatary²', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const data = arenaDrawn(env.rng(STREAM_TRAP1), Number(env.params.szum));
    return { data, line: fitModel(data), quadFit: fitModel(data, true), quad: env.params.kwadrat === true };
  },
  view: (s) => sceneOf({ ...baseLook('arena', s.data, s.quad ? s.quadFit : s.line, s.quad ? 'Krzywa z awatary²: reszty bez wzoru.' : 'Przerywana linia w dolnym panelu: łuk, którego prosta nie złapie.'),
    quad: s.quad, prior: s.quad ? s.line : undefined, resid: 1, drop: 1, truthArc: !s.quad }),
  readouts: (s) => [
    { label: 'R² prostej', text: r2Text(s.line.r2), value: s.line.r2, strong: !s.quad },
    { label: 'R² krzywej z awatary²', text: r2Text(s.quadFit.r2), value: s.quadFit.r2, strong: s.quad },
    { label: 'znaki reszt prostej (od lewej)', text: signString(s.data.x, s.line.residuals) },
  ],
};

// ───────────────────────────── 2. niskie R² ─────────────────────────────

export const T2_N = 2000, T2_R = 0.2;
/** t nachylenia bez losowania: korelacja × √(liczba − 2) / √(1 − korelacja²). */
export const T2_T = (T2_R * Math.sqrt(T2_N - 2)) / Math.sqrt(1 - T2_R * T2_R);
/** Nachylenie bez losowania w ms na 100 obiektów: korelacja × rozrzut y / rozrzut x × 100. */
export const T2_SLOPE100 = ((T2_R * DEFAULT_PAIR.ySd) / DEFAULT_PAIR.xSd) * 100;

interface T2 { data: Data; fit: Fit; slope100: number; t: number }
const trap2Demo: Demo<T2> = {
  params: [],
  init: (env) => {
    const p = generateRelatedPair({ ...DEFAULT_PAIR, n: T2_N, strength: T2_R }, env.rng(STREAM_TRAP2));
    const data: Data = { x: Array.from(p.x, (v) => v / 100), y: Array.from(p.y) };
    const sr = simpleRegression(data.x, data.y);
    return { data, fit: fitModel(data), slope100: sr.slope, t: sr.tSlope };
  },
  view: (s) => sceneOf({ ...baseLook('para', s.data, s.fit, `${sesji(s.data.x.length)}: chmura prawie okrągła, a prosta wyraźnie rośnie.`), meanLine: 1, resid: 1, drop: 1 }),
  readouts: (s) => [
    { label: 'R²', text: r2Text(s.fit.r2), value: s.fit.r2, strong: true },
    { label: 'nachylenie (ms na 100 obiektów)', text: fmtFixed(s.slope100, 2), value: s.slope100 },
    { label: 't nachylenia (ile błędów standardowych od zera)', text: fmtFixed(s.t, 1), value: s.t, strong: true },
  ],
  intro: `Nowe ziarno losuje nowe ${fmtInt(T2_N)} sesji.`,
};

// ───────────────────────────── 3. kolumny szumu ─────────────────────────────

export const T3_KMAX = 15, T3_K = 10;
const ARENA = arenaScaled();
const N3 = ARENA.x.length;
export const R2_ARENA_LINE = fitModel(ARENA).r2;
/** Oczekiwane R² po dodaniu k kolumn czystego szumu: R² bez szumu + k / (liczba − 1) × (1 − R² bez szumu). */
/** Średni R² po dodaniu k kolumn szumu do modelu, który ma już `p` kolumn i R² = r0: r0 + k / (n − 1 − p) × (1 − r0). */
export const expectedR2 = (k: number, r0: number, p = 0): number => r0 + (k / (N3 - 1 - p)) * (1 - r0);

interface T3 { withX: boolean; k: number; r2: number[] }
/** R² dla k = 0…15 kolumn szumu (te same kolumny, dokładane po jednej). */
export function r2Path(cols: readonly number[][], withX: boolean): number[] {
  return Array.from({ length: T3_KMAX + 1 }, (_, k) => {
    if (withX) return fitModel(ARENA, false, cols.slice(0, k)).r2;
    if (k === 0) return 0;
    return linearRegression(cols.slice(0, k), ARENA.y).rSquared;
  });
}

const XA = -6.2, XB = 9.8, YA = -6.5, YB = 7.5;
const kx = (k: number): number => XA + (k / T3_KMAX) * (XB - XA);
const ry = (r: number): number => YA + r * (YB - YA);
function trap3Scene(s: T3): SceneSpec {
  const r0 = s.withX ? R2_ARENA_LINE : 0, p = s.withX ? 1 : 0;
  const pts: Vec3[] = s.r2.map((r, k) => [kx(k), ry(r), 0.1]);
  const exp: Vec3[] = s.r2.map((_, k) => [kx(k), ry(expectedR2(k, r0, p)), 0.05]);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [XA - 0.6, YA, 0], to: [XA - 0.6, YB, 0], ticks: axisTicks([0, 1], 5, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'R² na tych danych' },
    { kind: 'axis', id: 'os-x', from: [XA, YA - 0.5, 0], to: [XB, YA - 0.5, 0], ticks: axisTicks([0, T3_KMAX], 6, fmtInt), title: 'liczba kolumn czystego szumu' },
    { kind: 'lines', id: 'r2', series: [
      { key: 'oczekiwane', points: exp, color: 'ink', width: 2, dashed: true, tags: ['oczekiwane'] },
      { key: 'r2', points: pts, color: 'orange', width: 3, tags: ['model'] },
    ] },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: s.r2.map((r, k) => ({ key: `k${k}`, pos: [kx(k), ry(r), 0.2], size: k === s.k ? [0.45, 0.45, 0.45] : [0.22, 0.22, 0.22], color: k === s.k ? 'accent' : 'orange', tags: ['model'], info: `${fmtInt(k)} kolumn szumu: R² = ${r2Text(r)}` })) },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'biezace', pos: [kx(s.k) + (s.k > 10 ? -0.4 : 0.4), ry(s.r2[s.k]) - 0.6, 0.3], text: `R² = ${r2Text(s.r2[s.k])}`, style: 'value', color: 'orange', anchor: s.k > 10 ? 'right' : 'left', tags: ['model'] },
      s.k <= 7
        ? { key: 'oczekiwane', pos: [XB, ry(expectedR2(T3_KMAX, r0, p)) + (s.withX ? -0.9 : 0.5), 0.3], text: 'oczekiwane z samego szumu', style: 'muted', anchor: 'right', tags: ['oczekiwane'] }
        : { key: 'oczekiwane', pos: [XA + 0.3, ry(r0) + (s.withX ? -0.9 : 0.6), 0.3], text: 'oczekiwane z samego szumu', style: 'muted', anchor: 'left', tags: ['oczekiwane'] },
    ] },
  ];
  return { camera: CAM, actors, caption: s.withX ? 'Model z awatarami i dokładane kolumny szumu.' : 'Model z samych kolumn szumu: awatarów w nim nie ma.' };
}

const trap3Demo: Demo<T3> = {
  params: [
    { id: 'k', label: 'Kolumny czystego szumu', kind: 'slider', default: T3_K, min: 0, max: T3_KMAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'awatary', label: 'model z awatarami', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const withX = env.params.awatary === true;
    return { withX, k: Number(env.params.k), r2: r2Path(noiseColumns(env.rng(STREAM_NOISE), N3, T3_KMAX), withX) };
  },
  view: trap3Scene,
  readouts: (s) => {
    const r0 = s.withX ? R2_ARENA_LINE : 0, e = expectedR2(s.k, r0, s.withX ? 1 : 0);
    return [
      { label: `R² przy ${fmtInt(s.k)} kolumnach szumu`, text: r2Text(s.r2[s.k]), value: s.r2[s.k], tag: 'model', strong: true },
      { label: 'oczekiwane z samego szumu', text: r2Text(e), value: e, tag: 'oczekiwane' },
      { label: 'R² bez kolumn szumu', text: r2Text(s.r2[0]), value: s.r2[0] },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const noiseParts = T1_NOISES.map((s, i) => `${r2Text(T1_MEAN_R2[i])} przy ${i === 0 ? 'szumie ' : ''}${fmtFixed(s, 1)} ms`);
const noiseList = `${noiseParts.slice(0, -1).join(', ')} i ${noiseParts[noiseParts.length - 1]}`;

export const traps: Trap[] = [
  {
    id: '9.2-t1', title: 'Wysokie R² to nie dobry model',
    claim: '„R² = 0,93, więc model jest dobry.”',
    body: `Kusi, bo 0,93 brzmi prawie jak 1. Ale R² jest wysokie także wtedy, gdy prosta ma zły kształt, a x ma duży zakres: w Arenie liczba awatarów idzie od ${fmtInt(ARENA_AVATARS[0])} do ${fmtInt(ARENA_AVATARS[ARENA_AVATARS.length - 1])}, więc nawet zła prosta „zabiera” większość rozrzutu. Średnio z ${fmtInt(T1_DRAWS)} losowań R² prostej wynosi ${noiseList}. Łuk w resztach zostaje, dopóki model jest prostą — przy dużym szumie trudniej go dojrzeć w kulkach, ale prosta wciąż zaniża skraje i zawyża środek. Sprawdzaj wykres reszt, nie samo R².`,
    watch: 'Przesuwaj szum i zmieniaj ziarno. R² prostej spada, ale przerywany łuk w dolnym panelu ma zawsze ten sam kształt. Włącz „dodaj awatary²”: łuk znika z reszt.',
    demo: trap1Demo,
    fix: { lessonId: '9.12', text: 'Wygładzanie: kształt bez założonej prostej' },
  },
  {
    id: '9.2-t2', title: 'Niskie R² to nie brak związku',
    claim: '„R² = 0,04 — obiekty nie mają znaczenia.”',
    body: `Kusi, bo ${fmtPct(T2_R * T2_R)} to prawie nic. Ale R² mówi, ile rozrzutu pojedynczych sesji tłumaczy x, a nie czy związek istnieje i czy jest ważny. Przy ${sesji(T2_N)} i korelacji ${fmtNum(T2_R)}: R² = ${fmtNum(T2_R * T2_R, 2)}, a nachylenie leży ok. ${fmtNum(T2_T, 1)} swoich błędów standardowych od zera (${fmtNum(T2_R)} × √${fmtInt(T2_N - 2)} / √${fmtNum(1 - T2_R * T2_R)} ≈ ${fmtNum(T2_T, 1)}) — bez wątpienia różne od zera. Sesje różnią się z setek powodów, więc obiekty tłumaczą mało rozrzutu. Mimo to sesje ze 100 obiektami więcej mają średnio o ok. ${fmtNum(T2_SLOPE100, 1)} ms dłuższą klatkę — o tym, czy to dużo, decyduje [[wielkość efektu]], nie R².`,
    watch: 'Chmura jest prawie okrągła, a prosta wyraźnie rośnie. Porównaj R² z t nachylenia.',
    demo: trap2Demo,
    fix: { lessonId: '9.3', text: 'Niepewność nachylenia' },
  },
  {
    id: '9.2-t3', title: 'Więcej kolumn — wyższe R²',
    claim: '„Dodałem dziesięć kolumn i R² wzrosło — model jest lepszy.”',
    body: `Kusi, bo R² rośnie. Ale R² na danych, na których dopasowano model, nigdy nie spada po dodaniu kolumny, nawet kolumny losowej: dopasowanie zawsze może ją wykorzystać do „wyjaśnienia” odrobiny szumu. Średni przyrost z samego szumu: k / (liczba sesji − 1 − liczba kolumn już w modelu) × (1 − R² bez szumu). Przy ${fmtInt(N3)} sesjach i samym szumie (bez awatarów) ${fmtInt(T3_K)} kolumn daje średnio ${fmtInt(T3_K)} / ${fmtInt(N3 - 1)} = ${fmtFixed(expectedR2(T3_K, 0), 2)}. Lepszy model to taki, który lepiej przewiduje nowe dane.`,
    watch: 'Przesuwaj suwak kolumn: linia R² nigdy nie opada. Zmieniaj ziarno — R² skacze wokół przerywanej linii oczekiwań. Włącz „model z awatarami”: szum dokłada resztę do 1.',
    demo: trap3Demo,
    fix: { lessonId: '9.13', text: 'Sprawdzanie modelu na nowych danych' },
  },
];

