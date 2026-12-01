/**
 * Lekcja 1.10 — piaskownica: chmura z generatora Stacji. Suwaki: siła zależności, liczba sesji (skala log),
 * kształt, bot (sesja o czasie klatki BOT_MS ms i zadanej liczbie obiektów), widok z góry albo „góra” 3D.
 * Przy ustawieniach domyślnych ta sama chmura co w krokach (ten sam strumień generatora).
 * Prostokąty od środka chmury rysujemy tylko przy najwyżej RECT_MAX sesjach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPctPair } from '../../engine/format';
import type { ActorSpec, Demo, Env, LabelItem, Readout, SceneSpec } from '../../engine/types';
import type { PairShape } from '../../world';
import { BIG_N, BIG_STRENGTH, BINS, BOT_MS, BOT_SANDBOX, STREAM_BIG, drawPair, grid2d, inHundreds, pairStats, shownR, truePearson, withBot, type Pair, type PairStats } from './model';
import {
  CAM_3D,
  CAM_TOP,
  MAIN,
  axesActors,
  axisTitleLabels,
  ballsActor,
  barItems,
  barsActor,
  corrFormula,
  covFormula,
  f2,
  floorActor,
  meanLines,
  niceDomain,
  plotOf,
  pointItems,
  rectActors,
  sesji,
} from './scene';

export const RECT_MAX = 30;

const SHAPES: Array<{ value: PairShape; label: string }> = [
  { value: 'linear', label: 'prosta' },
  { value: 'curvedIncreasing', label: 'krzywa rosnąca' },
  { value: 'uShape', label: 'litera U' },
  { value: 'none', label: 'brak związku' },
];

interface SandboxState {
  pair: Pair;
  /** Czy ostatnia sesja to bot. */
  bot: boolean;
  shape: PairShape;
  strength: number;
  /** W setkach obiektów i w sztukach. */
  st: PairStats;
  stUnits: PairStats;
}

const numParam = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

function init(env: Env): SandboxState {
  const strength = Math.round(numParam(env, 'sila', BIG_STRENGTH) * 100) / 100;
  const n = Math.round(numParam(env, 'n', BIG_N));
  const shapeRaw = env.params.ksztalt;
  const shape: PairShape = SHAPES.some((s) => s.value === shapeRaw) ? (shapeRaw as PairShape) : 'linear';
  const bot = env.params.bot === true;
  const base = drawPair(env.rng(STREAM_BIG), { n, strength, shape });
  const pair = bot ? withBot(base, numParam(env, 'botX', BOT_SANDBOX.default)) : base;
  return { pair, bot, shape, strength, st: pairStats(inHundreds(pair.x), pair.y), stUnits: pairStats(pair.x, pair.y) };
}

function view(s: SandboxState, env: Env): SceneSpec {
  const xs = inHundreds(s.pair.x);
  const ys = Array.from(s.pair.y);
  const p = plotOf(niceDomain(Math.min(...xs), Math.max(...xs)), niceDomain(Math.min(...ys), Math.max(...ys)));
  const three = env.params.widok3d === true;
  const last = xs.length - 1;
  const actors: ActorSpec[] = [
    floorActor(p),
    ...axesActors(p, { bare: three }),
    ballsActor(
      pointItems(p, xs, ys, 'b', {
        color: (i) => (s.bot && i === last ? 'highlight' : 'neutral'),
        tags: (i) => (s.bot && i === last ? ['bot'] : ['sesje']),
        info: (i) => `${s.bot && i === last ? 'bot: ' : ''}${fmtInt(s.pair.x[i])} obiektów, ${fmtFixed(s.pair.y[i], 1)} ms`,
      }),
    ),
    meanLines(p, s.st.mx, s.st.my),
    barsActor(barItems(p, grid2d(xs, ys, p.xd, p.yd, BINS), xs.length, three ? 1 : 0)),
  ];
  if (xs.length <= RECT_MAX) actors.push(...rectActors(p, xs, ys, s.st.mx, s.st.my));
  const labels: LabelItem[] = [
    ...(three ? axisTitleLabels(p) : []),
    { key: 'r', pos: [MAIN.cx, 0.05, MAIN.cz - MAIN.h / 2 - 0.25], text: `korelacja z danych: ${f2(shownR(s.st))}`, anchor: 'bottom', style: 'value', tags: ['korelacja'] },
  ];
  if (s.bot) labels.push({ key: 'bot', pos: [MAIN.cx + MAIN.w / 2 + 0.3, 0.05, MAIN.cz - MAIN.h / 2 + 0.6], text: `bot: ${fmtInt(s.pair.x[last])} obiektów, ${fmtInt(BOT_MS)} ms`, anchor: 'left', style: 'normal', tags: ['bot'] });
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return {
    camera: three ? CAM_3D : CAM_TOP,
    actors,
    caption: `${sesji(xs.length)}${s.bot ? ' (z botem)' : ''}. ${xs.length <= RECT_MAX ? 'Prostokąty: niebieskie — pole dodatnie, pomarańczowe — ujemne. ' : ''}${three ? 'Słupki: ile sesji w każdej kratce.' : 'Przerywane linie: średnie obu kolumn.'}`,
  };
}

function readouts(s: SandboxState): Readout[] {
  const r = shownR(s.st);
  const covH = s.st.cov;
  const covU = s.stUnits.cov;
  const total = s.st.posSum - s.st.negSum;
  const [pos, neg] = total > 0 ? fmtPctPair(s.st.posSum / total) : ['—', '—'];
  return [
    { label: 'średnia obiektów', text: `${fmtInt(s.stUnits.mx)}`, value: Math.round(s.stUnits.mx) },
    { label: 'średni czas klatki (ms)', text: fmtFixed(s.st.my, 1), value: s.st.my },
    { label: 'odchylenie standardowe obiektów', text: fmtInt(s.stUnits.sx), value: Math.round(s.stUnits.sx) },
    { label: 'odchylenie standardowe czasu klatki (ms)', text: fmtFixed(s.st.sy, 2), value: s.st.sy },
    { label: 'kowariancja (setki × ms)', text: fmtFixed(covH, 2), value: covH },
    { label: 'kowariancja (obiekty × ms)', text: fmtNum(covU, 0), value: Math.round(covU) },
    { label: 'korelacja z danych', text: f2(r), value: r, strong: true, tag: 'korelacja' },
    { label: s.bot ? 'korelacja prawdziwa (bez bota)' : 'korelacja prawdziwa', text: f2(truePearson(s.strength, s.shape)), value: truePearson(s.strength, s.shape) },
    { label: 'udział pól dodatnich', text: pos },
    { label: 'udział pól ujemnych', text: neg },
  ];
}

export const sandbox: Demo<SandboxState> = {
  intro: `Ustaw siłę i kształt zależności i patrz na korelację z danych. Sprawdź: (1) przy kilkunastu sesjach korelacja z danych skacze daleko od prawdziwej — zmieniaj ziarno; (2) „litera U” daje korelację bliską zera, choć zależność widać gołym okiem; (3) jeden bot przy kilku tysiącach obiektów zmienia wszystko; (4) w widoku 3D grzbiet zwęża się, gdy siła rośnie. Przy najwyżej ${fmtInt(RECT_MAX)} sesjach widać prostokąty od środka chmury.`,
  params: [
    { id: 'sila', label: 'siła zależności', kind: 'slider', default: BIG_STRENGTH, min: -0.95, max: 0.95, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: BIG_N, min: 10, max: 1000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'kształt zależności', kind: 'choice', default: 'linear', options: SHAPES },
    { id: 'bot', label: 'dodaj bota', help: `Jedna sesja z czasem klatki ${fmtInt(BOT_MS)} ms.`, kind: 'toggle', default: false },
    { id: 'botX', label: 'obiekty bota', kind: 'slider', default: BOT_SANDBOX.default, min: BOT_SANDBOX.min, max: BOT_SANDBOX.max, step: BOT_SANDBOX.step, format: (v) => fmtInt(v) },
    { id: 'widok3d', label: 'góra 3D (słupki)', kind: 'toggle', default: false },
  ],
  init,
  view,
  formulas: (s) => [corrFormula(s.st), covFormula(s.st, 'setki × ms')],
  readouts,
};

