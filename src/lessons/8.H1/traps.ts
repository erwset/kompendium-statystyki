/**
 * Lekcja 8.H1 — pułapki: (1) „wskaźnik 4 — wadliwe miejsce” (sesja-bot, zdarzenia zależne),
 * (2) „mniejsze woksele — dokładniej” (test widzi skupiska tylko w skali komórki).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import { SCENE_AREA } from '../../engine/pixels';
import { makeEnv } from '../../engine/env';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, Trap, Vec3 } from '../../engine/types';
import {
  ALPHA,
  BOT_EVENTS,
  BOT_OTHERS,
  BOT_WORLDS,
  CELL_SIZES,
  CELLS,
  DEFAULT_SEED_H1,
  VOXEL_M,
  CLUSTER_COUNT,
  CLUSTER_SIZE,
  CLUSTER_SPREAD,
  SIZE_WORLDS,
  STREAM_BOT,
  STREAM_SIZE,
  botWorlds,
  countCells,
  sizeWorlds,
  upperCritical,
  type BotWorlds,
  type SizeWorlds,
} from './model';
import { arenaActors, fitScale, lessonCubes, projector, VIEW_OBLIQUE } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);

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

const median = (xs: Float64Array): number => {
  const s = Float64Array.from(xs).sort();
  const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

// ───────────────────────────── pułapka 1: sesja-bot ─────────────────────────────

const botFor = memo((env) => botWorlds(env.rng(STREAM_BOT)));
const BOT_FRAME = bandFromPx(20, 647, 46, 400, CAM, AREA);
const BOT_SCALE = fitScale(BOT_FRAME, [VIEW_OBLIQUE]);
const CRIT = upperCritical(CELLS);
/** Mediana wskaźnika z botem przy ziarnie domyślnym (do tytułu pułapki). */
const BOT_SHOWN = Math.round(median(botWorlds(makeEnv(DEFAULT_SEED_H1, {}).rng(STREAM_BOT)).vmr[1]));

interface BotState {
  bot: boolean;
  sessions: boolean;
  w: BotWorlds;
}

const variantOf = (s: BotState): number => (!s.bot ? 0 : s.sessions ? 2 : 1);
const VARIANT_NAMES = ['bez bota', 'z botem, liczymy kolizje', 'z botem, liczymy sesje z kolizją'];

function botCounts(s: BotState): number[] {
  const counts = Array.from(countCells(s.w.example.others, 2));
  if (s.bot) {
    const b = Array.from(countCells(s.w.example.bot.slice(0, 1), 2)).findIndex((n) => n > 0);
    counts[b] += s.sessions ? 1 : BOT_EVENTS;
  }
  return counts;
}

const botDemo: Demo<BotState> = {
  intro: `${fmtInt(BOT_OTHERS)} kolizji różnych sesji rozsianych losowo i jedna sesja-bot, która zaklinowała się w ścianie: ${fmtInt(BOT_EVENTS)} kolizji w jednym miejscu. Odczyty obejmują ${fmtInt(BOT_WORLDS)} takich światów; na scenie pierwszy z nich.`,
  params: [
    { id: 'bot', label: 'sesja-bot', kind: 'toggle', default: true },
    { id: 'sesje', label: 'licz sesje z kolizją, nie kolizje', kind: 'toggle', default: false },
  ],
  init: (env) => ({ bot: env.params.bot === true, sessions: env.params.sesje === true, w: botFor(env) }),
  view: (s) => {
    const proj = projector(BOT_FRAME, VIEW_OBLIQUE, BOT_SCALE);
    const counts = botCounts(s);
    const actors = arenaActors({ proj, scale: BOT_SCALE, points: s.w.example.others, marked: s.bot ? s.w.example.bot : [], cubes: lessonCubes(counts), cubeOpacity: 1 });
    const v = s.w.vmr[variantOf(s)][0];
    const c = s.w.example.bot[0];
    const bp = proj(c, 0);
    const labels: LabelItem[] = [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${VARIANT_NAMES[variantOf(s)]}: wskaźnik ${fmtFixed(v, 2)}`, style: 'title', anchor: 'left' }];
    if (s.bot) labels.push({ key: 'bot', pos: [bp[0], bp[1] + 0.9, 1], text: s.sessions ? 'sesja-bot: liczona raz' : `sesja-bot: ${fmtCount(BOT_EVENTS, 'kolizja', 'kolizje', 'kolizji')}`, style: 'value', color: 'orange', anchor: 'center' });
    actors.push({ kind: 'labels', id: 'bot-podpisy', items: labels });
    return { camera: CAM, actors, caption: 'Niebieskie — kolizje różnych sesji; pomarańczowe — jedna sesja-bot.' };
  },
  readouts: (s) => {
    const vals = s.w.vmr[variantOf(s)];
    const alarm = vals.filter((x) => x > CRIT).length / vals.length;
    return [
      { label: 'wskaźnik w pokazanym świecie', text: fmtFixed(vals[0], 2), value: vals[0] },
      { label: `mediana wskaźnika (${fmtInt(BOT_WORLDS)} światów)`, text: fmtFixed(median(vals), 2), value: median(vals), strong: true },
      { label: `alarm „skupianie” (${fmtPct(ALPHA)}, jednostronnie)`, text: fmtPct(alarm, 1), value: alarm, strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: rozmiar woksela ─────────────────────────────

const sizeFor = memo((env) => sizeWorlds(env.rng(STREAM_SIZE)));
const SIZE_LABELS = CELL_SIZES.map((s) => (s === 'plastry' ? `plastry ${fmtInt(VOXEL_M)} m` : `woksel ${fmtNum(s, 1)} m`));

interface SizeState {
  k: number;
  w: SizeWorlds;
}

const sizeDemo: Demo<SizeState> = {
  intro: `Te same ${fmtInt(SIZE_WORLDS)} światów: ${fmtInt(CLUSTER_COUNT)} skupisk po ${fmtInt(CLUSTER_SIZE)} kolizji (rozrzut ${fmtNum(CLUSTER_SPREAD)} m wokół ośrodka) i dla porównania tyle samo kolizji bez skupisk. Zmieniaj rozmiar komórki: słupek to odsetek światów ze skupiskami, w których test je wykrywa.`,
  params: [{ id: 'rozmiar', label: 'rozmiar komórki', kind: 'choice', default: '0', options: CELL_SIZES.map((_, i) => ({ value: String(i), label: SIZE_LABELS[i] })) }],
  init: (env) => ({ k: Number(env.params.rozmiar), w: sizeFor(env) }),
  view: (s) => {
    const x0 = -7.5;
    const dx = 5;
    const base = -4.2;
    const H = 8.5;
    const h = (v: number): number => Math.max(0.001, v * H);
    const bars: BlockItem[] = s.w.detect.map((v, i) => ({ key: `d${i}`, pos: [x0 + i * dx, base + h(v) / 2, 0], size: [2.2, h(v), 0.1], color: i === s.k ? 'orange' : 'blue', opacity: i === s.k ? 1 : 0.55 }));
    const nul: BlockItem[] = s.w.falseAlarm.map((v, i) => ({ key: `f${i}`, pos: [x0 + i * dx + 1.5, base + h(v) / 2, 0], size: [0.5, h(v), 0.1], color: 'muted' }));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: 'wykrycie skupisk (słupki) i alarmy bez skupisk (wąskie)', style: 'title', anchor: 'left' },
      ...s.w.detect.map((v, i): LabelItem => ({ key: `v${i}`, pos: [x0 + i * dx, base + h(v) + 0.45, 0], text: fmtPct(v), style: 'value', anchor: 'center', color: i === s.k ? 'orange' : 'blue' })),
      ...SIZE_LABELS.map((t, i): LabelItem => ({ key: `n${i}`, pos: [x0 + i * dx, base - 0.6, 0], text: t, style: i === s.k ? 'title' : 'normal', anchor: 'center' })),
      { key: 'prog', pos: [9.6, base + h(ALPHA) + 0.35, 0], text: fmtPct(ALPHA), style: 'muted', anchor: 'right' },
    ];
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'rozmiar-slupki', shape: 'box', items: [...bars, ...nul] },
      { kind: 'lines', id: 'rozmiar-prog', series: [{ key: 'alfa', points: [[-9.6, base + h(ALPHA), 0.1], [9.6, base + h(ALPHA), 0.1]] as Vec3[], color: 'ink', width: 1.5, dashed: true }] },
      { kind: 'labels', id: 'rozmiar-podpisy', items: labels },
    ];
    return { camera: CAM, actors, caption: 'Wysokość słupka — odsetek światów, w których test (jednostronnie) ogłasza skupianie.' };
  },
  readouts: (s) => [
    { label: 'wykrycie skupisk', text: fmtPct(s.w.detect[s.k], 1), value: s.w.detect[s.k], strong: true },
    { label: 'alarm w światach bez skupisk', text: fmtPct(s.w.falseAlarm[s.k], 1), value: s.w.falseAlarm[s.k] },
    { label: 'średnio kolizji na komórkę', text: fmtFixed(s.w.meanPerCell[s.k], 2), value: s.w.meanPerCell[s.k] },
  ],
};

export const traps: Trap[] = [
  {
    id: 'bot',
    title: `Wskaźnik ${fmtInt(BOT_SHOWN)} — wadliwe miejsce?`,
    claim: `„Wskaźnik ${fmtInt(BOT_SHOWN)} — w tym miejscu coś jest nie tak z geometrią.”`,
    body: `Jedna sesja-bot, która zaklinowała się w ścianie, zapisuje ${fmtCount(BOT_EVENTS, 'kolizję', 'kolizje', 'kolizji')} w jednym punkcie. Test zakłada, że każda kolizja jest niezależna — a zdarzenia jednej sesji nie są niezależne. Jeden woksel z ${fmtInt(BOT_EVENTS)} dodatkowymi kolizjami wystarczy, żeby wskaźnik skoczył wysoko i test alarmował prawie zawsze, choć geometria jest w porządku. Uczciwa jednostka to sesja: liczymy, ile sesji miało kolizję w wokselu ([[jednostka analizy]]). Wtedy wskaźnik wraca w okolice 1.`,
    watch: 'Wyłącz i włącz „sesja-bot”, potem włącz „licz sesje z kolizją”. Patrz na medianę wskaźnika i odsetek alarmów.',
    demo: botDemo,
    fix: { lessonId: '12.1', text: 'zależne zdarzenia jednej sesji' },
  },
  {
    id: 'rozmiar',
    title: 'Mniejsze woksele — dokładniej?',
    claim: '„Wezmę mniejsze woksele, będzie dokładniej.”',
    body: 'Więcej komórek nie znaczy więcej informacji. Test widzi skupiska tylko w skali jednej komórki. Przy bardzo małych wokselach prawie każda komórka ma 0 albo 1 kolizję, więc skupisko szersze niż woksel rozpada się na pojedyncze kolizje w sąsiednich komórkach i test widzi je znacznie rzadziej. Za duże komórki (plastry przez całą Arenę) uśredniają skupiska z pustką. Rozmiar trzeba dobrać do skali, o którą pytamy — i ustalić go przed obejrzeniem mapy ([[problem zmiennej jednostki]], lekcja 5.18).',
    watch: 'Przełączaj rozmiar komórki od najmniejszego do plastrów. Gdzie test wykrywa skupiska najczęściej? Czy alarmy bez skupisk zmieniają się z rozmiarem?',
    demo: sizeDemo,
    fix: { lessonId: '8.H3', text: 'skala skupiania' },
  },
];
