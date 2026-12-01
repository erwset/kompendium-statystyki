/**
 * Lekcja 8.H2 — pułapki: (1) „R = 1,14 — rozkładają się równiej niż przypadek” (wzór nie zna ścian),
 * (2) „R < 1, więc jeden błąd przyciąga drugi” (nierówny ruch też zbliża sąsiadów).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Trap, Vec3 } from '../../engine/types';
import { ZONES } from '../../world';
import {
  ALPHA,
  DEFAULT_SEED_H2,
  STREAM_TRAP_TRAFFIC,
  STREAM_TRAP_WALLS,
  TABLES,
  TRAFFIC_SPLIT,
  TRAFFIC_VALUES,
  TRAFFIC_WORLDS,
  WALL_DAYS,
  WALL_ZONES,
  WARSZTAT,
  Z_CRIT,
  meanOf,
  neighbours,
  trafficWorlds,
  wallWorlds,
  zOf,
  type SandboxZone,
  type TrafficWorlds,
  type WallWorlds,
} from './model';
import { VIEW_OBLIQUE, fitScale, projector, zoneActors } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);
const NOTE = bandFromPx(16, 17, 40, 41, CAM, AREA);
const FRAME = bandFromPx(20, 400, 70, 430, CAM, AREA);
const zoneName = (z: SandboxZone): string => ZONES.find((x) => x.id === z)?.name ?? z;

const memo = <T>(make: (env: Env) => T): ((env: Env) => T) => {
  const m = new Map<number, T>();
  return (env) => {
    let v = m.get(env.seed);
    if (!v) {
      v = make(env);
      m.set(env.seed, v);
    }
    return v;
  };
};

// ───────────────────────────── pułapka 1: ściany ─────────────────────────────

const wallsFor = memo((env) => {
  const rng = env.rng(STREAM_TRAP_WALLS);
  return WALL_ZONES.map((z) => wallWorlds(z.zone, z.n, rng.fork()));
});
const meanR = (w: WallWorlds): number => meanOf(w.days) / w.formula.expected;
const formulaAlarm = (w: WallWorlds, d: number): boolean => zOf(w.days[d], w.formula) > Z_CRIT;
const simAlarm = (w: WallWorlds, d: number): boolean => w.days[d] > w.simUpper;
const share = (w: WallWorlds, f: (w: WallWorlds, d: number) => boolean): number => {
  let k = 0;
  for (let d = 0; d < WALL_DAYS; d++) if (f(w, d)) k++;
  return k / WALL_DAYS;
};
/** R według wzoru dla czystego przypadku w Warsztacie przy ziarnie domyślnym (do tytułu pułapki). */
const SHOWN_R = meanR(wallsFor(makeEnv(DEFAULT_SEED_H2, {}))[0]);

interface WallState {
  k: number;
  sim: boolean;
  w: WallWorlds[];
}

const SQ = 0.62;
const GRID_X0 = bandFromPx(440, 441, 0, 1, CAM, AREA).x0;
const GRID_Y0 = bandFromPx(0, 1, 110, 111, CAM, AREA).y1;
const GRID_LABEL = bandFromPx(430, 431, 80, 81, CAM, AREA);

const wallDemo: Demo<WallState> = {
  intro: `Czysty przypadek bez żadnej struktury: każdego „dnia” rozsiewamy zdarzenia jednostajnie w bryle strefy (${zoneName(WALL_ZONES[0].zone)}: ${fmtInt(WALL_ZONES[0].n)}, ${zoneName(WALL_ZONES[1].zone)}: ${fmtInt(WALL_ZONES[1].n)}), ${fmtInt(WALL_DAYS)} dni. Kwadraty to dni; pomarańczowy — test ogłosił „równomierne” (dwustronnie, ${fmtPct(ALPHA)}). Na scenie pierwszy dzień.`,
  params: [
    { id: 'strefa', label: 'strefa', kind: 'choice', default: '0', options: WALL_ZONES.map((z, i) => ({ value: String(i), label: zoneName(z.zone) })) },
    { id: 'sym', label: 'porównaj z symulacją w tej bryle', kind: 'toggle', default: false },
  ],
  init: (env) => ({ k: Math.min(WALL_ZONES.length - 1, Math.max(0, Number(env.params.strefa) || 0)), sim: env.params.sym === true, w: wallsFor(env) }),
  view: (s) => {
    const w = s.w[s.k];
    const scale = fitScale(FRAME, w.box, [VIEW_OBLIQUE]);
    const proj = projector(FRAME, w.box, VIEW_OBLIQUE, scale);
    const nn = neighbours(w.example);
    const actors = zoneActors({ id: 'sciany', box: w.box, proj, scale, points: w.example, nb: nn.nb, dist: nn.dist, ballSize: 0.2 });
    const alarm = s.sim ? simAlarm : formulaAlarm;
    const squares: BlockItem[] = Array.from({ length: WALL_DAYS }, (_, d) => ({
      key: `d${d}`,
      pos: [GRID_X0 + (d % 10) * SQ + SQ / 2, GRID_Y0 - Math.floor(d / 10) * SQ - SQ / 2, 0],
      size: [SQ * 0.85, SQ * 0.85, 0.05],
      color: alarm(w, d) ? 'orange' : 'blueSoft',
      info: `dzień ${fmtInt(d + 1)}: średnia ${fmtFixed(w.days[d], 3)} m`,
    }));
    actors.push({ kind: 'blocks', id: 'sciany-dni', shape: 'box', items: squares });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${zoneName(WALL_ZONES[s.k].zone)}: ${s.sim ? 'symulacja w tej bryle' : 'wzór bez ścian'} — „równomierne” w ${fmtPct(share(w, alarm))} dni`, style: 'title', anchor: 'left' },
      { key: 'notka', pos: [NOTE.x0, NOTE.y1, 0], text: `średnie R według wzoru ${fmtFixed(meanR(w), 2)} — a to czysty przypadek`, style: 'muted', anchor: 'left' },
      { key: 'siatka', pos: [GRID_LABEL.x0, GRID_LABEL.y1, 0], text: 'pomarańczowe: „równomierne”', style: 'normal', anchor: 'left' },
    ];
    actors.push({ kind: 'labels', id: 'sciany-podpisy', items: labels });
    return { camera: CAM, actors, caption: 'Lewo — pierwszy dzień (odcinki do najbliższego sąsiada); prawo — sto dni czystego przypadku.' };
  },
  readouts: (s) => {
    const w = s.w[s.k];
    return [
      { label: 'średnie R według wzoru (czysty przypadek)', text: fmtFixed(meanR(w), 2), value: meanR(w) },
      { label: '„równomierne” według wzoru bez ścian', text: fmtPct(share(w, formulaAlarm)), value: share(w, formulaAlarm), strong: !s.sim },
      { label: '„równomierne” według symulacji w tej bryle', text: fmtPct(share(w, simAlarm)), value: share(w, simAlarm), strong: s.sim },
    ];
  },
};

// ───────────────────────────── pułapka 2: nierówny ruch ─────────────────────────────

const trafficFor = memo((env) => trafficWorlds(env.rng(STREAM_TRAP_TRAFFIC)));
const T_FRAME = bandFromPx(20, 400, 70, 430, CAM, AREA);
const T_SCALE = fitScale(T_FRAME, WARSZTAT, [VIEW_OBLIQUE]);
const BAR_X0 = bandFromPx(440, 441, 0, 1, CAM, AREA).x0;
const BAR_DX = bandFromPx(0, 34, 0, 1, CAM, AREA).x1 - bandFromPx(0, 34, 0, 1, CAM, AREA).x0;
const BAR_BASE = bandFromPx(0, 1, 400, 401, CAM, AREA).y1;
const BAR_H = bandFromPx(0, 1, 140, 400, CAM, AREA);
const ALARM_MAX = 0.4;

interface TrafficState {
  i: number;
  w: TrafficWorlds;
}

const trafficDemo: Demo<TrafficState> = {
  intro: `Błędy są czysto losowe — nic ich nie przyciąga — ale w połowie Warsztatu przy stołach (x < ${fmtInt(TRAFFIC_SPLIT)}) ruchu jest k razy więcej, więc i błędów. Odczyty obejmują ${fmtInt(TRAFFIC_WORLDS)} światów przy każdym k (te same liczby losowe); test: symulacja jednostajna w tej bryle, jednostronnie ${fmtPct(ALPHA)}.`,
  params: [{ id: 'k', label: 'ile razy więcej ruchu przy stołach (k)', kind: 'slider', default: TRAFFIC_VALUES[0], values: TRAFFIC_VALUES, format: (v) => krotnie(v) }],
  init: (env) => {
    const k = Number(env.params.k);
    return { i: Math.max(0, TRAFFIC_VALUES.indexOf(k)), w: trafficFor(env) };
  },
  view: (s) => {
    const proj = projector(T_FRAME, WARSZTAT, VIEW_OBLIQUE, T_SCALE);
    const pts = s.w.examples[s.i];
    const nn = neighbours(pts);
    const actors: ActorSpec[] = zoneActors({ id: 'ruch', box: WARSZTAT, proj, scale: T_SCALE, points: pts, nb: nn.nb, dist: nn.dist, tables: TABLES, ballSize: 0.2 });
    const y = WARSZTAT.min[1];
    actors.push({ kind: 'lines', id: 'ruch-granica', series: [{ key: 'g', points: [proj([TRAFFIC_SPLIT, y, WARSZTAT.min[2]] as Vec3), proj([TRAFFIC_SPLIT, y, WARSZTAT.max[2]] as Vec3)], color: 'neutral', width: 2, dashed: true }] });
    const h = (v: number): number => Math.max(0.001, (Math.min(v, ALARM_MAX) / ALARM_MAX) * (BAR_H.y1 - BAR_H.y0));
    const bars: BlockItem[] = TRAFFIC_VALUES.map((k, i) => ({ key: `b${i}`, pos: [BAR_X0 + (i + 0.5) * BAR_DX, BAR_BASE + h(s.w.alarm[i]) / 2, 0], size: [BAR_DX * 0.7, h(s.w.alarm[i]), 0.05], color: i === s.i ? 'orange' : 'blueSoft', info: `k = ${fmtInt(k)}: alarm ${fmtPct(s.w.alarm[i], 1)}` }));
    actors.push({ kind: 'blocks', id: 'ruch-slupki', shape: 'box', items: bars });
    const thr = BAR_BASE + h(ALPHA);
    actors.push({ kind: 'lines', id: 'ruch-prog', series: [{ key: 'p', points: [[BAR_X0, thr, 0.1], [BAR_X0 + TRAFFIC_VALUES.length * BAR_DX, thr, 0.1]], color: 'ink', width: 1.5, dashed: true }] });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${TRAFFIC_VALUES[s.i] === 1 ? 'ruch wszędzie jednakowy' : `ruch przy stołach ${krotnie(TRAFFIC_VALUES[s.i])} większy`}: R względem symulacji ${fmtFixed(s.w.ratio[s.i], 2)}`, style: 'title', anchor: 'left' },
      { key: 'notka', pos: [NOTE.x0, NOTE.y1, 0], text: `fałszywy alarm „skupione” w ${fmtPct(s.w.alarm[s.i])} światów (przy przypadku ${fmtPct(ALPHA)})`, style: 'muted', anchor: 'left' },
      ...TRAFFIC_VALUES.map((k, i): LabelItem => ({ key: `k${i}`, pos: [BAR_X0 + (i + 0.5) * BAR_DX, BAR_BASE - 0.35, 0], text: fmtInt(k), style: i === s.i ? 'title' : 'normal', anchor: 'center' })),
    ];
    actors.push({ kind: 'labels', id: 'ruch-podpisy', items: labels });
    return { camera: CAM, actors, caption: 'Lewo — jeden świat (przerywana linia: granica połowy przy stołach); prawo — odsetek alarmów przy każdym k.' };
  },
  readouts: (s) => [
    { label: 'R względem symulacji (średnio)', text: fmtFixed(s.w.ratio[s.i], 2), value: s.w.ratio[s.i], strong: true },
    { label: `alarm „skupione” (${fmtInt(TRAFFIC_WORLDS)} światów)`, text: fmtPct(s.w.alarm[s.i], 1), value: s.w.alarm[s.i], strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: 'sciany',
    title: `R = ${fmtFixed(SHOWN_R, 2)} — równiej niż przypadek?`,
    claim: `„R = ${fmtFixed(SHOWN_R, 2)} — błędy rozkładają się równiej niż przypadek.”`,
    body: `Myśl: R powyżej 1 to regularność. Błąd: wzór Clarka–Evansa zakłada przestrzeń bez ścian. W bryle Warsztatu punkty przy ścianach nie mają sąsiadów za ścianą, więc ich najbliższy sąsiad jest dalej — czysty przypadek daje tu średnio R ≈ ${fmtFixed(SHOWN_R, 2)}, a w płaskim Tarasie (wysokość ${fmtInt(ZONES.find((z) => z.id === 'taras')!.size[1])} m) ściany są jeszcze bliżej. Wzór ogłasza wtedy „równomierne” w dużej części dni, choć żadnej struktury nie ma ([[efekt brzegu]]). Uczciwe odniesienie: symulacja w tej samej bryle albo poprawka pasa brzegowego.`,
    watch: 'Zobacz odsetek „równomiernych” dni w Warsztacie, przełącz na Taras, potem włącz „porównaj z symulacją w tej bryle”.',
    demo: wallDemo,
    fix: { lessonId: '5.18', text: 'efekt brzegu' },
  },
  {
    id: 'ruch',
    title: 'R < 1 — błąd przyciąga błąd?',
    claim: '„R < 1, więc jeden błąd przyciąga drugi.”',
    body: 'Myśl: skupienie to mechanizm, który wywołuje kolejne zdarzenia. Błąd: test porównuje układ z jedną stałą [[intensywność|intensywnością]] w całej bryle. Gdy przy stołach chodzi kilka razy więcej graczy, błędów jest tam gęściej i sąsiedzi są bliżej — bez żadnego „przyciągania”. R spada, test alarmuje, a mechanizmu nie ma. Skupienie w małej skali mówi „sąsiedzi bliżej niż przy stałej intensywności”; przyczynę trzeba sprawdzić osobno, np. dzieląc przez ruch.',
    watch: `Przesuwaj k od ${fmtInt(TRAFFIC_VALUES[0])} do ${fmtInt(TRAFFIC_VALUES[TRAFFIC_VALUES.length - 1])}. Patrz na R względem symulacji i odsetek alarmów.`,
    demo: trafficDemo,
    fix: { lessonId: '12.7', text: 'intensywność na jednostkę ekspozycji' },
  },
];
