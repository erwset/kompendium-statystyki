/**
 * Lekcja 3.6 — piaskownica: intensywność (0,02…1 na m³), bok woksela (1, 2 albo 3 m), typ układu (losowy / skupiony /
 * regularny / zależny od ruchu), siła skupiania (średnia liczba zdarzeń w chmurce), widok z góry, ziarno.
 * Liczba zdarzeń losowana z rozkładu Poissona (w krokach była ustalona). Akcja „20 losowych Aren” — miniatury z góry
 * z kolumną najgęstszego woksela, przy bieżących ustawieniach.
 * Woksele tylko całe, wewnątrz Areny: przy boku 3 m Arena 14 m mieści 4 woksele wzdłuż, pas 2 m pomijamy.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec, Vec3 } from '../../engine/types';
import { makeVoxelGrid, type VoxelGrid } from '../../world';
import { ARENA, ARENA_SIZE, EXP_EMPTY, INTENSITY, K_HOT, MANY, NVOX, VOX, VOX_VOLUME, SB_CLUSTER, SB_INT, SB_VOX, STREAM_SB, drawPattern, round, voxStats, voxelCounts, type PatternType } from './model';
import { BY, CAM_MAIN, CAM_TOP, MANY_CAM, MANY_MINIS, ballItems, buildScene, entranceLabel, f2, f4, gridLines, hotLabels, kOverlay, label, manyStats, miniCells, miniDots, miniFrame, miniH, miniW, term, voxelItems, wokseli, zdarzen, zdarzeniami } from './scene';

export interface SandboxState {
  type: PatternType;
  lambda: number;
  vox: number;
  children: number;
  top: boolean;
  pts: Vec3[];
  /** Akcja „20 losowych Aren”: gotowe układy (null = jeszcze nie uruchomiona). */
  many: Vec3[][] | null;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const TYPES: Array<{ value: PatternType; label: string }> = [
  { value: 'losowy', label: 'losowy (czysty przypadek)' },
  { value: 'skupiony', label: 'skupiony' },
  { value: 'regularny', label: 'regularny' },
  { value: 'ruch', label: 'zależny od ruchu' },
];

const gridCache = new Map<number, VoxelGrid>();
/** Woksele o boku `size`, tylko całe, od narożnika Areny. */
export function sbGrid(size: number): VoxelGrid {
  let g = gridCache.get(size);
  if (!g) {
    const max = [0, 1, 2].map((k) => ARENA.min[k] + Math.floor(ARENA_SIZE[k] / size + 1e-9) * size) as Vec3;
    gridCache.set(size, (g = makeVoxelGrid(size, { bounds: { min: ARENA.min, max } })));
  }
  return g;
}

/** Ile metrów długości Areny (oś x) obejmuje siatka o boku `size`; reszta to pas poza siatką. */
export function sbCover(size: number): { covered: number; strip: number } {
  const covered = Math.floor(ARENA_SIZE[0] / size + 1e-9) * size;
  return { covered, strip: ARENA_SIZE[0] - covered };
}

/** Średnia na woksel ze wzoru = intensywność × objętość woksela. */
const modelMean = (s: SandboxState): number => s.lambda * s.vox ** 3;

function view(s: SandboxState): SceneSpec {
  const grid = sbGrid(s.vox);
  if (s.many) {
    const st = manyStats(s.many, grid);
    const labels: LabelItem[] = [label('tytul', [-16, BY + 14.2, 0], `${fmtInt(s.many.length)} z ${fmtInt(MANY)} losowych Aren: najgęstszy woksel`, { style: 'title', anchor: 'left', keepLit: true })];
    s.many.forEach((_, i) => {
      const m = MANY_MINIS[i];
      const hot = st[i].max >= K_HOT;
      labels.push(label(`max${i}`, [m.ox + miniW(m), m.oy + miniH(m) + 0.45, 0], `najwięcej: ${fmtInt(st[i].max)}`, { style: hot ? 'value' : 'muted', color: hot ? 'orange' : undefined, anchor: 'right' }));
    });
    return buildScene({
      camera: MANY_CAM,
      boardLines: MANY_MINIS.slice(0, s.many.length).flatMap(miniFrame),
      boardDots: s.many.flatMap((p, i) => miniDots(MANY_MINIS[i], p)),
      boardCells: s.many.flatMap((_, i) => miniCells(MANY_MINIS[i], grid, st[i].argmax, st[i].max >= K_HOT ? 'orange' : 'neutral', 0.35)),
      labels,
      caption: `Kwadrat: kolumna najgęstszego woksela (bok ${fmtInt(s.vox)} m). Pomarańczowe: co najmniej ${zdarzen(K_HOT)}. Zmień suwak, żeby wrócić do jednej Areny.`,
    });
  }
  const c = voxelCounts(s.pts, grid);
  const v = voxStats(c);
  const many = c.length > 100;
  const cut = sbCover(s.vox);
  return buildScene({
    camera: s.top ? CAM_TOP : CAM_MAIN,
    balls: ballItems(s.pts, { grid, hotCells: new Set(v.argmax) }),
    grid: gridLines(grid, many ? 0.3 : 0.55),
    voxels: voxelItems(grid, c, Infinity, v.argmax),
    labels: [entranceLabel(), ...(many ? [] : hotLabels(grid, c, Infinity, v.argmax))],
    overlays: [kOverlay(c, modelMean(s), `Liczba wokseli z k zdarzeniami (${wokseli(c.length)} po ${fmtInt(s.vox ** 3)} m³)`)],
    caption: `Kulki: ${zdarzen(s.pts.length)}. Pomarańczowe: najgęstszy woksel (${zdarzen(v.max)}). Ledwie widoczne: puste woksele.${cut.strip > 0 ? ` Przy boku ${fmtInt(s.vox)} m siatka obejmuje ${fmtInt(cut.covered)} m z ${fmtInt(ARENA_SIZE[0])} m długości Areny.` : ''}`,
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'uklad', label: 'Typ układu', kind: 'choice', default: 'losowy', options: TYPES },
    { id: 'intensywnosc', label: 'Intensywność (zdarzeń na m³)', kind: 'slider', default: SB_INT.def, min: SB_INT.min, max: SB_INT.max, step: SB_INT.step, format: (v) => fmtFixed(v, 2) },
    { id: 'woksel', label: 'Bok woksela (m)', kind: 'slider', default: 2, values: SB_VOX, format: (v) => `${fmtInt(v)} m` },
    { id: 'sila', label: 'Siła skupiania (zdarzeń w chmurce)', kind: 'slider', default: SB_CLUSTER.def, min: SB_CLUSTER.min, max: SB_CLUSTER.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'gora', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  intro: `Przepis z kroków, tym razem z losową liczbą zdarzeń. Sprawdź: jak przy czystym przypadku wskaźnik rozproszenia trzyma się ok. 1 przy każdej intensywności; co robi z nim skupianie i regularność; jak przy układzie zależnym od ruchu rośnie tłok przy wejściu; ile z ${fmtInt(MANY)} losowych Aren ma gdzieś woksel z co najmniej ${zdarzeniami(K_HOT)}.`,
  init(env) {
    const typeRaw = String(env.params.uklad ?? 'losowy');
    const type = (TYPES.some((t) => t.value === typeRaw) ? typeRaw : 'losowy') as PatternType;
    const lambda = round(Math.min(SB_INT.max, Math.max(SB_INT.min, num(env.params.intensywnosc, SB_INT.def))), 2);
    const vRaw = num(env.params.woksel, 2);
    const vox = SB_VOX.reduce((b, x) => (Math.abs(x - vRaw) < Math.abs(b - vRaw) ? x : b), SB_VOX[0]);
    const children = Math.round(Math.min(SB_CLUSTER.max, Math.max(SB_CLUSTER.min, num(env.params.sila, SB_CLUSTER.def))));
    return { type, lambda, vox, children, top: env.params.gora === true, pts: drawPattern(type, lambda, children, env.rng(STREAM_SB)), many: null };
  },
  view,
  readouts(s): Readout[] {
    const grid = sbGrid(s.vox);
    if (s.many) {
      const st = manyStats(s.many, grid);
      const hits = st.filter((x) => x.max >= K_HOT).length;
      return [{ label: `Areny z wokselem, który ma co najmniej ${zdarzen(K_HOT)}`, text: `${fmtInt(hits)} z ${fmtInt(s.many.length)}`, strong: true, tag: 'goracy' }];
    }
    const c = voxelCounts(s.pts, grid);
    const v = voxStats(c);
    const m = modelMean(s);
    const empty = c.length * Math.exp(-m);
    const cut = sbCover(s.vox);
    let inGrid = 0;
    for (let i = 0; i < c.length; i++) inGrid += c[i];
    return [
      { label: 'liczba zdarzeń w Arenie', text: fmtInt(s.pts.length), value: s.pts.length },
      ...(cut.strip > 0
        ? [{ label: `zdarzenia w wokselach (pas ${fmtInt(cut.strip)} m na końcu długości Areny poza siatką)`, text: `${fmtInt(inGrid)} z ${fmtInt(s.pts.length)}`, value: inGrid }]
        : []),
      { label: 'średnia na woksel — z danych', text: f2(v.mean), value: round(v.mean, 2) },
      { label: 'puste woksele — z danych', text: fmtInt(v.empty), value: v.empty, tag: 'puste' },
      { label: 'puste woksele — wzór dla czystego przypadku', text: fmtFixed(empty, 1), value: round(empty, 1), tag: 'puste' },
      { label: 'najgęstszy woksel', text: zdarzen(v.max), value: v.max, tag: 'goracy' },
      { label: 'wskaźnik rozproszenia (wariancja / średnia)', text: f2(v.index), value: round(v.index, 2), strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const grid = sbGrid(s.vox);
    const m = round(modelMean(s), 3);
    const p0 = round(Math.exp(-m), 4);
    const vol = s.vox ** 3;
    return [
      { result: term('średnia na woksel (wzór)', m, fmtNum(m, 3)), expr: [term('intensywność (na m³)', s.lambda, fmtFixed(s.lambda, 2)), '×', term('objętość woksela (m³)', vol, fmtInt(vol))], note: `Dla układu skupionego, regularnego i zależnego od ruchu wzór zakłada czysty przypadek — porównaj z odczytami z danych. Suwak idzie co ${fmtFixed(SB_INT.step, 2)}, więc ${fmtFixed(SB_INT.def, 2)} to zaokrąglone ${fmtNum(INTENSITY, 3)} z kroków — stąd przy domyślnym boku ${fmtInt(VOX)} m ${fmtNum(round(NVOX * Math.exp(-round(SB_INT.def * VOX_VOLUME, 3)), 1), 1)} zamiast ${fmtNum(EXP_EMPTY, 1)} pustych.` },
      { result: term('oczekiwane puste woksele (czysty przypadek)', round(grid.count * p0, 1), fmtFixed(round(grid.count * p0, 1), 1), 'puste'), expr: [term('liczba wokseli', grid.count, fmtInt(grid.count)), '×', term('szansa pustego = e^(−średnia)', p0, f4(p0), 'puste')] },
    ];
  },
  actions: [
    {
      id: 'areny',
      label: `${fmtInt(MANY)} losowych Aren`,
      *run(start, env) {
        const r = env.rng(STREAM_SB + 1);
        const out: Vec3[][] = [];
        for (let i = 0; i < MANY; i++) {
          out.push(drawPattern(start.type, start.lambda, start.children, r.fork()));
          if (i % 4 === 3 && i < MANY - 1) yield { ...start, many: [...out] };
        }
        return { ...start, many: out };
      },
      progress: (s) => (s.many ? s.many.length / MANY : 0),
    },
  ],
};
