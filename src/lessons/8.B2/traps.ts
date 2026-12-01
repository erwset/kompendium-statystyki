/**
 * Lekcja 8.B2 — pułapki: (1) losowanie z połączonej puli, (2) losowanie klatek zamiast sesji, (3) kilka sesji na grupę.
 * Każdy pokaz to histogram różnic z przedziałem i niebieską kreską prawdziwej różnicy; (2) i (3) mają akcję „600 światów”.
 */
import { fmtInt, fmtPct, krotnie } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, ParamDef, Readout, Trap } from '../../engine/types';
import { generateBeforeAfter, groupFrameMs, groupSamples } from '../../world';
import {
  ACTION_WORLDS, BASE_CFG, FRAMES_PER_SESSION, LEVEL, N, RESAMPLES, SMALL_N_VALUES, STREAM_BOOT, STREAM_DATA, STREAM_FRAMES, STREAM_SMALL,
  STREAM_WORLDS, TRUE_EFFECT, bootDiffs, cappedResamples, drawWorld, measureOf, percentileInterval, r2, sdOf, truthOf, worldsRun, type WorldCfg,
} from './model';
import { EFFECT_RANGE, intervalReadouts, tallyReadouts, type DiffState } from './sandbox';
import { AXIS_MEAN, AXIS_MEDIAN, demoScene, ms2 } from './scene';

const CAM = flatCamera(16, 9, [0, 0, 0]);
const BAND = { x0: -7.4, x1: 7.4, y0: -5.0, y1: 3.6 };

function diffState(before: ArrayLike<number>, after: ArrayLike<number>, c: WorldCfg, resamples: number, env: Env, stream: number): DiffState {
  const dist = bootDiffs(before, after, c.measure, resamples, env.rng(stream), c.pooled);
  const iv = percentileInterval(dist);
  return { dist, used: resamples, observed: r2(r2(measureOf(c.measure, after)) - r2(measureOf(c.measure, before))), lower: iv.lower, upper: iv.upper, tally: null };
}

function view(s: DiffState, c: WorldCfg, title: string, caption: string) {
  return demoScene({
    camera: CAM,
    band: BAND,
    dist: s.dist,
    observed: s.observed,
    obsText: `z danych ${ms2(s.observed)}`,
    lower: s.lower,
    upper: s.upper,
    showObs: 1,
    showIv: 1,
    tails: 0,
    truth: truthOf(c),
    axisTitle: c.measure === 'mean' ? AXIS_MEAN : AXIS_MEDIAN,
    title,
    caption,
  });
}

// ───────────────────────────── 1. wymieszane grupy ─────────────────────────────

const poolCfg = (env: Env): WorldCfg => ({ ...BASE_CFG, effect: Number(env.params.efekt ?? TRUE_EFFECT), pooled: env.params.pula === true });

const poolDemo: Demo<DiffState> = {
  params: [
    { id: 'efekt', label: 'Prawdziwy efekt', kind: 'slider', default: TRUE_EFFECT, min: EFFECT_RANGE[0], max: EFFECT_RANGE[1], step: 0.2, format: (v) => ms2(v) },
    { id: 'pula', label: 'Losuj z połączonej puli', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const c = poolCfg(env);
    const w = drawWorld(c, env.rng(STREAM_DATA));
    return diffState(w.before, w.after, c, RESAMPLES, env, STREAM_BOOT);
  },
  view: (s, env) => {
    const c = poolCfg(env);
    return view(s, c, c.pooled ? `losowanie z puli ${fmtInt(2 * N)} sesji` : 'losowanie osobno w grupach', 'Niebieska kreska: prawdziwa różnica median; pomarańczowy odcinek: „przedział”.');
  },
  readouts: (s, env) => {
    const mid = (s.lower + s.upper) / 2;
    return [...intervalReadouts(s), { label: 'środek przedziału', text: ms2(mid), value: mid }, { label: 'prawdziwa różnica', text: ms2(truthOf(poolCfg(env))), value: truthOf(poolCfg(env)) }];
  },
  intro: 'Te same sesje co w krokach. Włącz losowanie z puli i przesuwaj prawdziwy efekt.',
};

// ───────────────────────────── 2. klatki zamiast sesji ─────────────────────────────

interface FramesState extends DiffState {
  seSessions: number;
  seFrames: number;
}

const framesCfg = (env: Env): WorldCfg => ({ ...BASE_CFG, measure: 'mean', samples: FRAMES_PER_SESSION, frames: env.params.klatki === true });

const framesDemo: Demo<FramesState> = {
  params: [{ id: 'klatki', label: 'Losuj klatki zamiast sesji', kind: 'toggle', default: false }],
  init: (env) => {
    const c = framesCfg(env);
    const raw = generateBeforeAfter({ samplesPerSession: FRAMES_PER_SESSION }, env.rng(STREAM_FRAMES));
    const sessions = diffState(groupFrameMs(raw, 0), groupFrameMs(raw, 1), { ...c, frames: false }, 2000, env, STREAM_BOOT);
    const fb = groupSamples(raw, 0);
    const fa = groupSamples(raw, 1);
    const frames = diffState(fb, fa, { ...c, frames: true }, cappedResamples(2000, fb.length + fa.length, 600_000), env, STREAM_BOOT);
    return { ...(c.frames ? frames : sessions), seSessions: sdOf(sessions.dist), seFrames: sdOf(frames.dist) };
  },
  view: (s, env) =>
    view(s, framesCfg(env), env.params.klatki === true ? `losowanie ${fmtInt(2 * N * FRAMES_PER_SESSION)} klatek` : `losowanie ${fmtInt(2 * N)} sesji`, 'Niebieska kreska: prawdziwa różnica średnich.'),
  readouts: (s) => [
    ...intervalReadouts(s),
    { label: 'błąd standardowy różnicy: sesje', text: ms2(s.seSessions), value: s.seSessions },
    { label: 'błąd standardowy różnicy: klatki', text: ms2(s.seFrames), value: s.seFrames },
    { label: 'przedział z klatek węższy', text: krotnie(s.seSessions / s.seFrames) },
    ...tallyReadouts(s.tally),
  ],
  actions: [{ id: 'swiaty', label: `${fmtInt(ACTION_WORLDS)} światów`, run: (s, env) => worldsRun(s, framesCfg(env), env.rng(STREAM_WORLDS)), progress: (s) => (s.tally ? s.tally.done / ACTION_WORLDS : 0) }],
  intro: `${fmtInt(N)} + ${fmtInt(N)} sesji po ${fmtInt(FRAMES_PER_SESSION)} klatek. Przełącz losowanie na klatki i uruchom „${fmtInt(ACTION_WORLDS)} światów”.`,
};

// ───────────────────────────── 3. kilka sesji na grupę ─────────────────────────────

const smallCfg = (env: Env): WorldCfg => ({ ...BASE_CFG, measure: 'mean', n: SMALL_N_VALUES.includes(Number(env.params.n)) ? Number(env.params.n) : SMALL_N_VALUES[0] });
const SMALL_PARAM: ParamDef = { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: SMALL_N_VALUES[0], values: SMALL_N_VALUES, format: (v) => fmtInt(v) };

const smallDemo: Demo<DiffState> = {
  params: [SMALL_PARAM],
  init: (env) => {
    const c = smallCfg(env);
    const w = drawWorld(c, env.rng(STREAM_SMALL));
    return diffState(w.before, w.after, c, 2000, env, STREAM_BOOT);
  },
  view: (s, env) => view(s, smallCfg(env), `${fmtInt(smallCfg(env).n)} + ${fmtInt(smallCfg(env).n)} sesji, różnica średnich`, 'Niebieska kreska: prawdziwa różnica średnich.'),
  readouts: (s): Readout[] => [...intervalReadouts(s), ...tallyReadouts(s.tally)],
  actions: [{ id: 'swiaty', label: `${fmtInt(ACTION_WORLDS)} światów`, run: (s, env) => worldsRun(s, smallCfg(env), env.rng(STREAM_WORLDS)), progress: (s) => (s.tally ? s.tally.done / ACTION_WORLDS : 0) }],
  intro: `Prawdziwy efekt ${ms2(TRUE_EFFECT)}, miara: średnia. Zmieniaj liczbę sesji i za każdym razem uruchom „${fmtInt(ACTION_WORLDS)} światów”.`,
};

export const traps: Trap[] = [
  {
    id: '8.B2-t1',
    title: 'Wymieszane grupy',
    claim: '„Wymieszam obie grupy i będę losował z całości — więcej danych.”',
    body: `Kusi, bo ${fmtInt(2 * N)} sesji to „lepsza próba” niż ${fmtInt(N)}. Ale losowanie z połączonej puli tworzy świat, w którym grup nie ma: obie próby pochodzą z tej samej mieszanki, więc histogram ma środek przy zerze i nie mówi nic o tym, ile wynosi różnica. To droga do wartości p (tasowanie etykiet, zob. 8.B1), nie do przedziału.`,
    watch: `Włącz „Losuj z połączonej puli” i przesuwaj prawdziwy efekt od ${ms2(EFFECT_RANGE[0])} do ${ms2(EFFECT_RANGE[1])}: „przedział” stoi wokół zera, a niebieska kreska prawdy odjeżdża.`,
    demo: poolDemo,
    fix: { lessonId: '8.B1', text: 'tasowanie etykiet — gdy pytanie brzmi „czy”, a nie „ile”' },
  },
  {
    id: '8.B2-t2',
    title: 'Klatki zamiast sesji',
    claim: `„Wylosuję klatki — ${fmtInt(2 * N * FRAMES_PER_SESSION)} zamiast ${fmtInt(2 * N)} sesji, przedział będzie dokładniejszy.”`,
    body: `Kusi, bo więcej wartości to węższy przedział. Ale klatki jednej sesji dzielą jej poziom (sprzęt, szum sesji) — nie są niezależne. Losowanie klatek udaje, że każda klatka to nowa sesja, i przedział wychodzi kilka razy za wąski: łapie prawdę dużo rzadziej niż obiecane ${fmtPct(LEVEL)}. To pseudoreplikacja (pseudoreplication).`,
    watch: `Przełącz „Losuj klatki” i porównaj błędy standardowe; potem uruchom „${fmtInt(ACTION_WORLDS)} światów” w obu trybach.`,
    demo: framesDemo,
    fix: { lessonId: '6.9', text: 'bootstrap grupowy: losujemy całe sesje razem z ich klatkami' },
  },
  {
    id: '8.B2-t3',
    title: `${fmtInt(SMALL_N_VALUES[0])} sesji na grupę`,
    claim: `„${fmtInt(SMALL_N_VALUES[0])} sesji testerów na grupę — bootstrap i tak da przedział.”`,
    body: 'Kusi, bo algorytm zawsze coś zwróci. Ale z kilku sesji losowania nie pokażą, jak rozrzucone mogłyby być inne sesje: próba bootstrapowa składa się tylko z tych kilku wartości, nie zna ogonów, więc przedział jest za krótki i łapie prawdę rzadziej niż obiecuje.',
    watch: `Przy ${fmtInt(SMALL_N_VALUES[0])} sesjach uruchom „${fmtInt(ACTION_WORLDS)} światów” i porównaj pokrycie z obiecanymi ${fmtPct(LEVEL)}; potem ${fmtInt(SMALL_N_VALUES[1])}, ${fmtInt(SMALL_N_VALUES[2])} i ${fmtInt(SMALL_N_VALUES[3])}.`,
    demo: smallDemo,
    fix: { lessonId: '8.A2', text: 'test t przy małych próbach — rozkład t poszerza przedział' },
  },
];
