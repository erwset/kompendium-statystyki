/**
 * Lekcja 3.14 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „ryzyko maleje, więc użytkownicy się przyzwyczajają” — przełącznik mieszanki turystów (stałe ryzyko, średnio 4 dni)
 *      i stałych (średnio 60 dni): siatka z dwoma odcieniami niebieskiego, słupki ryzyka grupy maleją, a dwie poziome
 *      linie (ryzyko każdej grupy) stoją w miejscu; suwak dnia pokazuje, jak rośnie udział stałych wśród obecnych;
 *   2. „policzę medianę z tych, którzy już odeszli” — przełącznik okna obserwacji 30 dni: histogram czasów odeszłych
 *      i ich mediana kontra krzywa przetrwania, która liczy także obecnych.
 */
import { fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  DEP,
  H_REGULAR,
  H_TOURIST,
  HAZ_DAYS,
  LIFE_DAYS,
  MEAN_SHOWN,
  MEDIAN0,
  MIX,
  MIX_MEDIAN,
  N0,
  P_Q,
  SHAPE0,
  SHAPE_EXP,
  STREAM_TRAP1,
  STREAM_TRAP2,
  WIN,
  crossing,
  dayOf,
  departedStats,
  drawPool,
  hazData,
  hazard,
  isTourist,
  lifeOf,
  meanOfTimes,
  mixHazard,
  mixSurv,
  mixTimesOf,
  round,
  timesOf,
} from './model';
import { type Box, dni, dniach, gridActor, hazActors, hazTop, label, n1, osob, p3, pct1, survActors, term } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 14.4, viewWidth: 21.35 };
const LEFT = -10.4;
const TITLE_Y = 6.6;
const LEGEND_Y = 5.95;

function frame(actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  return { camera: CAM, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}

const pct0 = (x: number): string => `${fmtInt(Math.round(100 * x))}%`;

// ───────────────────────────── 1. mieszanka ─────────────────────────────

export interface MixState {
  pool: Float64Array;
  mix: boolean;
  day: number;
}

const T1_GRID = { x0: -10.2, x1: -1.6, top: 5.2 };
const T1_HAZ: Box = { x0: 2.4, x1: 10.2, y0: -5.4, h: 9.6 };
const BAR_Y = -0.9;

const mixTimesFor = (s: MixState): Float64Array => (s.mix ? mixTimesOf(s.pool) : timesOf(s.pool, SHAPE_EXP, MEDIAN0));

/** Obecni po `day` dniach: turyści, stali (dla jednej grupy wszyscy w „stałych”, turystów 0). */
export function presentCounts(times: ArrayLike<number>, day: number, mix: boolean): { tour: number; reg: number } {
  let tour = 0;
  let reg = 0;
  for (let i = 0; i < times.length; i++) {
    if (dayOf(times[i]) <= day) continue;
    if (mix && isTourist(i)) tour++;
    else reg++;
  }
  return { tour, reg };
}

function mixView(s: MixState): SceneSpec {
  const times = mixTimesFor(s);
  const c = presentCounts(times, s.day, s.mix);
  const total = c.tour + c.reg;
  const W = T1_GRID.x1 - T1_GRID.x0;
  const tw = total > 0 ? (W * c.tour) / total : 0;
  const bar: BlockItem[] = [];
  if (s.mix && total > 0) {
    if (tw > 0) bar.push({ key: 'turysci', pos: [T1_GRID.x0 + tw / 2, BAR_Y, 0], size: [tw, 0.55, 0.1], color: 'blueSoft', tags: ['turysci'] });
    if (W - tw > 0) bar.push({ key: 'stali', pos: [T1_GRID.x0 + tw + (W - tw) / 2, BAR_Y, 0], size: [W - tw, 0.55, 0.1], color: 'blue', tags: ['stali'] });
  }
  const labels: LabelItem[] = s.mix
    ? [
        label('sk-t', [T1_GRID.x0, BAR_Y - 0.85, 0], `turyści: ${fmtInt(c.tour)}`, { style: 'value', color: 'blueSoft', anchor: 'left', tags: ['turysci'] }),
        label('sk-s', [T1_GRID.x0, BAR_Y - 1.55, 0], `stali: ${fmtInt(c.reg)}`, { style: 'value', color: 'blue', anchor: 'left', tags: ['stali'] }),
        label('sk-u', [T1_GRID.x0, BAR_Y - 2.25, 0], total > 0 ? `udział stałych: ${pct0(c.reg / total)}` : 'nikogo nie zostało', { style: 'value', color: 'accent', anchor: 'left', tags: ['stali'] }),
      ]
    : [label('sk-t', [T1_GRID.x0, BAR_Y - 0.85, 0], `obecni: ${fmtInt(total)}`, { style: 'value', color: 'blue', anchor: 'left' })];
  const haz = hazActors(T1_HAZ, {
    times,
    upTo: HAZ_DAYS,
    model: s.mix ? mixHazard : (d) => hazard(d, SHAPE_EXP, MEDIAN0),
    lines: s.mix
      ? [
          { key: 'turysci', value: H_TOURIST, color: 'blueSoft', text: `turyści: ${pct1(H_TOURIST)}` },
          { key: 'stali', value: H_REGULAR, color: 'blue', text: `stali: ${pct1(H_REGULAR)}` },
        ]
      : [],
    top: hazTop(0),
  });
  return frame(
    [gridActor(T1_GRID, { times, day: s.day, groups: s.mix }), { kind: 'blocks', id: 'skład', shape: 'box', items: bar }, ...haz.actors],
    [...labels, ...haz.labels],
    `Dzień ${fmtInt(s.day)}: zostało ${fmtInt(total)} z ${fmtInt(times.length)}`,
    s.mix ? 'bledszy niebieski: turyści · niebieski: stali · słupki: ryzyko całej grupy' : 'wszyscy mają to samo stałe ryzyko · słupki: ryzyko dnia',
    s.mix ? 'Linie poziome to ryzyko każdej grupy osobno: stoją w miejscu. Słupki, ryzyko całej grupy, maleją.' : 'Bez mieszanki ryzyko całej grupy stoi w miejscu, tak jak ryzyko każdego.',
  );
}

const mixDemo: Demo<MixState> = {
  params: [
    { id: 'mieszanka', label: 'Turyści i stali', kind: 'toggle', default: true },
    { id: 'dzien', label: 'Dzień podglądu', kind: 'slider', default: MIX.dayDef, min: 0, max: MIX.dayMax, step: 1, format: (v) => dni(v) },
  ],
  intro: `Połowa osób to „turyści” (średnio ${dni(MIX.tourist)}), połowa „stali” (średnio ${dni(MIX.regular)}); w obu grupach ryzyko dnia jest stałe. Przesuń „Dzień podglądu” i patrz na udział stałych wśród obecnych, potem wyłącz mieszankę.`,
  init: (env) => ({
    pool: drawPool(env, N0, STREAM_TRAP1),
    mix: env.params.mieszanka !== false,
    day: Math.round(Math.min(MIX.dayMax, Math.max(0, typeof env.params.dzien === 'number' && Number.isFinite(env.params.dzien) ? env.params.dzien : MIX.dayDef))),
  }),
  view: mixView,
  readouts(s): Readout[] {
    const times = mixTimesFor(s);
    const life = lifeOf(times);
    const c = presentCounts(times, s.day, s.mix);
    const total = c.tour + c.reg;
    const out: Readout[] = [];
    if (s.mix) {
      out.push({ label: `udział stałych wśród obecnych w dniu ${fmtInt(s.day)} — dane`, text: total > 0 ? pct0(c.reg / total) : 'nikogo nie zostało', tag: 'stali', strong: true });
      out.push({ label: `udział stałych wśród obecnych w dniu ${fmtInt(s.day)} — wzór`, text: pct0((0.5 * Math.exp(-s.day / MIX.regular)) / mixSurv(s.day)), value: round((0.5 * Math.exp(-s.day / MIX.regular)) / mixSurv(s.day), 2), tag: 'stali' });
    }
    if (s.day >= 1) {
      const h = hazData(life, s.day);
      out.push({ label: `ryzyko całej grupy w dniu ${fmtInt(s.day)} — dane`, text: h === null ? 'nikogo nie było' : `${pct1(h)} (${fmtInt(life.left[s.day])} z ${fmtInt(life.remain[s.day - 1])})`, tag: 'ryzyko', strong: true });
      const hw = s.mix ? mixHazard(s.day) : hazard(s.day, SHAPE_EXP, MEDIAN0);
      out.push({ label: `ryzyko całej grupy w dniu ${fmtInt(s.day)} — wzór`, text: pct1(hw), value: round(hw, 3), tag: 'model' });
    } else out.push({ label: 'ryzyko całej grupy', text: 'ustaw dzień od 1', tag: 'ryzyko' });
    if (s.mix) {
      out.push({ label: 'ryzyko turystów (każdego dnia)', text: pct1(H_TOURIST), value: round(H_TOURIST, 3), tag: 'turysci' });
      out.push({ label: 'ryzyko stałych (każdego dnia)', text: pct1(H_REGULAR), value: round(H_REGULAR, 3), tag: 'stali' });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    if (s.day < 1) return [];
    const life = lifeOf(mixTimesFor(s));
    const l = life.left[s.day];
    const r = life.remain[s.day - 1];
    if (r <= 0) return [];
    return [{ result: term(`ryzyko dnia ${fmtInt(s.day)} w tych danych`, round(l / r, 3), p3(round(l / r, 3)), 'ryzyko'), expr: [term(`odeszli w dniu ${fmtInt(s.day)}`, l, fmtInt(l), 'ryzyko'), '/', term(`obecni na początku dnia ${fmtInt(s.day)}`, r, fmtInt(r))] }];
  },
};

const mixTruth = MIX.days.map((d) => `dzień ${fmtInt(d)} — ${pct1(mixHazard(d))}`).join(', ');

// ───────────────────────────── 2. mediana tylko z odeszłych ─────────────────────────────

export interface WindowState {
  pool: Float64Array;
  win: boolean;
}

const T2_HIST: Box = { x0: -7.2, x1: -0.4, y0: -4.8, h: 9.0 };
const T2_SURV: Box = { x0: 3.6, x1: 10.2, y0: -4.8, h: 9.0 };
const BINS = 15;

const times2 = (s: WindowState): Float64Array => timesOf(s.pool, SHAPE0, MEDIAN0);

function windowView(s: WindowState): SceneSpec {
  const times = times2(s);
  const range = s.win ? WIN : LIFE_DAYS - 10;
  const bw = range / BINS;
  const counts = new Array<number>(BINS).fill(0);
  let beyond = 0;
  let departed = 0;
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (s.win && t > WIN) continue;
    departed++;
    if (t >= range) beyond++;
    else counts[Math.floor(t / bw)]++;
  }
  const top = Math.max(1, ...counts) * 1.1;
  const B = T2_HIST;
  const ux = (B.x1 - B.x0) / range;
  const items: BlockItem[] = [];
  counts.forEach((c, i) => {
    if (c <= 0) return;
    const hgt = (B.h * c) / top;
    items.push({ key: `h${i}`, pos: [B.x0 + (i + 0.5) * bw * ux, B.y0 + hgt / 2, 0], size: [bw * ux * 0.88, hgt, 0.3], color: 'blue', tags: ['dane'], info: `${n1(i * bw)}–${n1((i + 1) * bw)} dnia: ${osob(c)}` });
  });
  const d = departedStats(times, s.win ? WIN : Infinity);
  const xm = B.x0 + Math.min(range, d.median) * ux;
  const histLines: ActorSpec = { kind: 'lines', id: 'hist-linie', series: [{ key: 'med', points: [[xm, B.y0, 0.6], [xm, B.y0 + B.h * 0.9, 0.6]], color: 'accent', width: 2.5, dashed: true, tags: ['mediana'] }] };
  const crossAt = crossing(lifeOf(times), 0.5, s.win ? WIN : undefined);
  const surv = survActors(T2_SURV, {
    xMax: 90,
    xTitle: 'dni od startu',
    xStep: 10,
    times,
    window: s.win ? WIN : null,
    marks: crossAt === null ? [] : [{ key: 'mediana', day: crossAt, text: `50% w dniu ${n1(crossAt)}`, row: 0, y: 0.5 }],
  });
  const labels: LabelItem[] = [
    label('hist-med', [Math.min(xm + 0.15, B.x1 - 3.4), B.y0 + B.h * 0.95, 0], `mediana odeszłych: ${n1(d.median)}`, { style: 'value', color: 'accent', anchor: 'left', tags: ['mediana'] }),
    ...surv.labels,
  ];
  if (beyond > 0) labels.push(label('hist-dalej', [B.x1, B.y0 + B.h * 0.8, 0], `dłużej niż ${fmtInt(range)} dni: ${fmtInt(beyond)}`, { style: 'muted', anchor: 'right' }));
  const histAxes: ActorSpec[] = [
    { kind: 'blocks', id: 'hist', shape: 'box', items },
    histLines,
    { kind: 'axis', id: 'hist-x', from: [B.x0, B.y0, 0], to: [B.x1, B.y0, 0], ticks: axisTicks([0, range], 5, fmtInt), title: 'czas do odejścia (dni)' },
    { kind: 'axis', id: 'hist-y', from: [B.x0 - 0.3, B.y0, 0], to: [B.x0 - 0.3, B.y0 + B.h, 0], ticks: axisTicks([0, top], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba odeszłych' },
  ];
  return frame(
    [...histAxes, ...surv.actors],
    labels,
    s.win ? `${fmtInt(times.length)} użytkowników, dane z ${dni(WIN)}: odeszło ${fmtInt(departed)}` : `${fmtInt(times.length)} użytkowników: wszyscy mieli czas odejść`,
    'lewa: czasy odeszłych · prawa: krzywa przetrwania, która liczy też obecnych',
    s.win ? 'Histogram widzi tylko krótkie pobyty. Krzywa przetrwania zna także tych, którzy jeszcze są.' : 'Bez okna histogram obejmuje wszystkich, więc jego mediana zgadza się z krzywą.',
  );
}

const windowDemo: Demo<WindowState> = {
  params: [{ id: 'okno', label: `Okno obserwacji ${dni(WIN)}`, kind: 'toggle', default: true }],
  intro: `Dane z ${dni(WIN)} obserwacji: część użytkowników jeszcze jest, ich czas do odejścia jest nieznany. Wyłącz okno, żeby zobaczyć prawdziwy obraz, gdy wszyscy już odeszli.`,
  init: (env) => ({ pool: drawPool(env, N0, STREAM_TRAP2), win: env.params.okno !== false }),
  view: windowView,
  readouts(s): Readout[] {
    const times = times2(s);
    const life = lifeOf(times);
    const d = departedStats(times, s.win ? WIN : Infinity);
    const cross = crossing(life, 0.5, s.win ? WIN : undefined);
    const out: Readout[] = [
      { label: s.win ? `odeszli w ciągu ${dni(WIN)} — dane` : 'odeszli — dane', text: osob(d.n), value: d.n, tag: 'dane' },
      { label: 'mediana czasu wśród odeszłych — dane', text: `${n1(d.median)} dnia`, tag: 'dane', strong: true },
      { label: 'mediana z krzywej przetrwania — dane', text: cross === null ? 'brak' : `${n1(cross)} dnia`, tag: 'mediana', strong: true },
      { label: 'prawdziwa mediana — wzór', text: dni(MEDIAN0), tag: 'model' },
      { label: 'średnia wśród odeszłych — dane', text: `${n1(d.mean)} dnia`, tag: 'dane', strong: true },
      { label: 'prawdziwa średnia — wzór', text: `${n1(MEAN_SHOWN)} dnia`, tag: 'model' },
    ];
    if (s.win) {
      out.push({ label: `mediana odeszłych w oknie ${dni(WIN)} — wzór`, text: `${n1(DEP.median)} dnia`, tag: 'model' });
      out.push({ label: `średnia odeszłych w oknie ${dni(WIN)} — wzór`, text: `${n1(DEP.mean)} dnia`, tag: 'model' });
    } else out.push({ label: 'średnia wszystkich — dane', text: `${n1(meanOfTimes(times))} dnia`, tag: 'dane' });
    return out;
  },
};

// ───────────────────────────── pułapki ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '3.14-t1',
    title: 'Ryzyko maleje, więc użytkownicy się przyzwyczajają',
    claim: `„Pierwszego dnia odchodzi ${pct0(mixHazard(1))}, po miesiącu ${pct1(mixHazard(31))} dziennie — Stacja wciąga.”`,
    body: `Ten sam obraz daje grupa, w której nikt się nie zmienia. Połowa to „turyści”: każdego dnia odchodzą z tą samą szansą ${pct1(H_TOURIST)} (średnio po ${dniach(MIX.tourist)}). Druga połowa to „stali”: ${pct1(H_REGULAR)} dziennie (średnio po ${dniach(MIX.regular)}). Turyści szybko znikają, więc wśród pozostałych przeważają stali, a ryzyko całej grupy spada: ${mixTruth}; mediana ${n1(MIX_MEDIAN)} dnia. Spada przez [[efekt składu|skład]] grupy ([[mieszanka]]), a nie przez przyzwyczajenie jakiejkolwiek osoby. Ryzyko trzeba liczyć osobno w grupach, zanim powie się, że „użytkownicy się zmieniają”.`,
    watch: 'Zostaw włączonych „Turystów i stałych” i przesuwaj „Dzień podglądu”: patrz, jak bledsze klocki znikają, a udział stałych rośnie. Porównaj dwie poziome linie (ryzyko każdej grupy, stałe) ze słupkami (ryzyko całej grupy, maleje). Potem wyłącz mieszankę.',
    demo: mixDemo as Demo<unknown>,
    fix: { lessonId: '3.17', text: 'Mieszanki rozkładów' },
  },
  {
    id: '3.14-t2',
    title: 'Policzę medianę z tych, którzy już odeszli',
    claim: `„Mamy ${dni(WIN)} danych; odeszło ${pct0(DEP.share)} osób, ich mediana to ${n1(DEP.median)} dnia.”`,
    body: `${pct0(P_Q)} użytkowników jeszcze jest: ich czas do odejścia jest nieznany, wiemy tylko, że dłuższy niż ${dni(WIN)}. Wyrzucając ich, zostawiamy same krótkie pobyty: mediana wychodzi ${n1(DEP.median)} dnia zamiast ${fmtInt(MEDIAN0)}, a średnia ${n1(DEP.mean)} zamiast ${n1(MEAN_SHOWN)}. Krzywa przetrwania liczy obecnych poprawnie do dnia ${fmtInt(WIN)} i przecina 50% blisko prawdziwej mediany (${fmtInt(MEDIAN0)}); o ile ją mija w tym losowaniu, pokazuje odczyt „mediana z krzywej przetrwania”. Tę rodzinę błędów (obserwacja urwana przed końcem) nazywa lekcja 5.12.`,
    watch: `Zostaw włączone „Okno obserwacji” i porównaj „mediana czasu wśród odeszłych” z „mediana z krzywej przetrwania”. Potem wyłącz okno i zobacz, że przy pełnych danych oba odczyty się zbliżają.`,
    demo: windowDemo as Demo<unknown>,
    fix: { lessonId: '5.12', text: 'Obciążenia doboru' },
  },
];
