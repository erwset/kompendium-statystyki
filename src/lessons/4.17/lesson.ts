/**
 * Lekcja 4.17 — Losowe punkty i kierunki w 3D. Kula teleportów (odrzucanie, błędny promień = R × u),
 * sfera kierunków (losowe kąty, wysokość równomiernie, normalizacja sześcianu) i trójkąt podłogi
 * (wagi przez sumę, odbicie). Chmury zależą od ziarna; odsetki z rachunku — nie.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  ACCEPT, BALL_VOL, CONE, CORNER, CORNER_UNIFORM, CUBE_VOL, DEFAULT_SEED_X, DIAG, EDGE, HALF, MIDDLE_FRAC, N, R, SMALL_FRAC,
  SMALL_NAIVE, STREAM, VERTICAL, VIEW, acceptedOf, add, anglesCapFrac, ballCloud, capFrac, cosDeg, countInCap, countMiddle,
  countNearCorners, countWithin, drawUV, heightHist, naiveBallVerdict, naiveTri, reflectUV, scale, screenAxes, sphereCloud, stepNo,
  throwInCube, type Throws, type UV, uvPoint,
} from './model';
import { sandbox } from './sandbox';
import {
  BALL_DOT, TOP_CAM, TRI_DOT, TRI_L, TRI_R, ballFrame, coneActor, cornerCaps, countText, shortCount, cubeActor, dotsActor, flat, floorActor,
  histActors, perspCam, sphereCam, sphereCounter, sphereGrid, triFrame,
} from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  thrown: Throws | null;
  naive: Vec3[];
  angles: Vec3[];
  sphere: Vec3[];
  cube: Vec3[];
  triNaive: Array<[number, number]>;
  uv: UV[];
}

// ───────────────────────────── parametry ─────────────────────────────

const deg = (v: number): string => `${fmtNum(v, 1)}°`;
export const params: ParamDef[] = [
  { id: 'az', label: 'Azymut kamery', help: 'Obrót wokół pionu.', kind: 'slider', default: VIEW.az, min: 0, max: 360, step: 1, format: deg },
  { id: 'el', label: 'Elewacja kamery', help: '0° — patrzymy poziomo, 89° — prawie z góry.', kind: 'slider', default: VIEW.el, min: -89, max: 89, step: 1, format: deg },
];
const cam = (env: Env): { az: number; el: number } => ({ az: Number(env.params.az ?? VIEW.az), el: Number(env.params.el ?? VIEW.el) });

// ───────────────────────────── pomocnicze ─────────────────────────────

const pct1 = (k: number): string => fmtPct(k / N, 1);
const accCache = new WeakMap<Throws, Vec3[]>();
export const accepted = (t: Throws): Vec3[] => {
  let a = accCache.get(t);
  if (!a) accCache.set(t, (a = acceptedOf(t)));
  return a;
};
const smallIn = (pts: readonly Vec3[]): number => countWithin(pts, HALF);
const coneIn = (pts: readonly Vec3[]): number => countInCap(pts, VERTICAL, CONE);
const middleNaive = (s: State): number => countMiddle(s.triNaive);
const middleUV = (s: State): number => countMiddle(uvPaths(s.uv).to);
const SHOWN_CAP = Number(fmtFixed(capFrac(CONE) * 100, 2).replace(',', '.'));
const SHOWN_ANG = Number(fmtFixed(anglesCapFrac(CONE) * 100, 2).replace(',', '.'));
const RATIO = SHOWN_ANG / SHOWN_CAP;

// ───────────────────────────── obrazy ─────────────────────────────

const LEFT = scale(screenAxes(VIEW.az, VIEW.el).right, -7);
const RIGHT = scale(LEFT, -1);
const POLE = { az: VIEW.az, el: 80 };

/** Punkty w kuli (przyjęte rzuty) z kluczem = numer rzutu; z przesunięciem — bez pamięci podręcznej. */
const ballItemCache = new WeakMap<Throws, BlockItem[]>();
function ballItems(t: Throws, offset?: Vec3): BlockItem[] {
  const make = (): BlockItem[] => t.pts.flatMap((p, i) => (t.inside[i] ? [{ key: i, pos: offset ? add(p, offset) : p, size: BALL_DOT, color: 'blue' as const, tags: ['punkty'] }] : []));
  if (offset) return make();
  let it = ballItemCache.get(t);
  if (!it) ballItemCache.set(t, (it = make()));
  return it;
}
const NAME_REJ = `odrzucanie z sześcianu ${fmtInt(EDGE)} × ${fmtInt(EDGE)} × ${fmtInt(EDGE)} m`;
const NAME_NAIVE = `promień = ${fmtInt(R)} m × u`;
const smallText = (k: number): string => countText(`do ${fmtNum(HALF)} m`, k, N);

function ballView(s: State): SceneSpec {
  const items = s.thrown ? ballItems(s.thrown) : [];
  return {
    camera: perspCam(VIEW.az, VIEW.el, [0, 0, 0], 17),
    actors: [
      floorActor(16), cubeActor('szescian', R, [0, 0, 0], s.thrown ? 0.35 : 0.8), ...ballFrame('kula1', [0, 0, 0], s.thrown ? smallText(smallIn(accepted(s.thrown))) : '', NAME_REJ),
      { kind: 'blocks', id: 'punkty1', shape: 'sphere', items },
    ],
    caption: s.thrown ? 'Niebieskie punkty to teleporty; półprzezroczysta kula w środku ma połowę promienia.' : `Kula o promieniu ${fmtInt(R)} m wpisana w sześcian. Obracaj scenę myszą.`,
  };
}
function twoBallsView(s: State, p = 1): SceneSpec {
  const off = scale(LEFT, p);
  const t = s.thrown!;
  return {
    camera: perspCam(VIEW.az, VIEW.el, [0, 0, 0], lerp(17, 31, p)),
    actors: [
      floorActor(lerp(16, 30, p)),
      ...(p < 1 ? [cubeActor('szescian', R, off, 0.35 * (1 - p))] : []),
      ...ballFrame('kula1', off, smallText(smallIn(accepted(t))), NAME_REJ),
      { kind: 'blocks', id: 'punkty1', shape: 'sphere', items: ballItems(t, p === 1 ? LEFT : off) },
      ...ballFrame('kula2', RIGHT, p === 1 ? smallText(smallIn(s.naive)) : '', NAME_NAIVE, p),
      { kind: 'blocks', id: 'punkty2', shape: 'sphere', items: s.naive.map((q, i) => ({ key: i, pos: add(scale(q, ease(p)), RIGHT), size: BALL_DOT, color: 'blue', tags: ['punkty'] })) },
    ],
    caption: 'Lewa kula: odrzucanie z kroku 1. Prawa: promień = 5 m × u — punkty tłoczą się w środku.'.replace('5 m', `${fmtInt(R)} m`),
  };
}

type Region = 'stozek' | 'czapy';
function sphereView(pts: readonly Vec3[], az: number, el: number, region: Region, counter: string, caption: string, cube = 0): SceneSpec {
  const actors: ActorSpec[] = [
    sphereGrid('siatka', [0, 0, 0], 1),
    dotsActor('punkty', pts, 0.028),
    region === 'stozek' ? coneActor('stozek', VERTICAL, CONE) : cornerCaps('czapy'),
    sphereCounter('licznik', counter, az, el),
    ...histActors('hist', heightHist(pts, VERTICAL), az, el, 'wysokość punktów: koszyki od −1 do 1'),
  ];
  if (cube > 0) actors.push(cubeActor('szescian', 1 / Math.sqrt(3), [0, 0, 0], 0.5 * cube, 'muted'));
  return { camera: sphereCam(az, el), actors, caption };
}
const coneText = (k: number): string => countText('w świetliku', k, N);
const anglesView = (s: State, el = POLE.el): SceneSpec =>
  sphereView(s.angles, POLE.az, el, 'stozek', coneText(coneIn(s.angles)), 'Generator z losowymi kątami: punkty tłoczą się przy biegunach, skrajne słupki histogramu rosną.');
const sphereOkView = (s: State, env: Env, caption = 'Wysokość równomiernie: histogram płaski, skupisk brak. Obracaj kamerę suwakami.'): SceneSpec =>
  sphereView(s.sphere, cam(env).az, cam(env).el, 'stozek', coneText(coneIn(s.sphere)), caption);
const cubeText = (k: number): string => countText('przy narożnikach', k, N);
const cubeView = (s: State): SceneSpec =>
  sphereView(s.cube, DIAG.az, DIAG.el, 'czapy', cubeText(countNearCorners(s.cube, CORNER)), 'Widok wzdłuż przekątnej sześcianu: wokół kierunków narożnikowych punktów jest więcej.', 1);

const NAME_TRI_NAIVE = 'trzy wagi / ich suma';
const NAME_TRI_OK = 'u, v z odbiciem';
const midText = (k: number): string => shortCount('w środkowym', k, N);
const triCache = new WeakMap<object, BlockItem[]>();
function triItems(key: object, pts: ReadonlyArray<readonly number[]>, dx: number): BlockItem[] {
  let it = triCache.get(key);
  if (!it) triCache.set(key, (it = pts.map((p, i) => ({ key: i, pos: flat(p, dx), size: TRI_DOT, color: 'blue' as const, tags: ['punkty'] }))));
  return it;
}
/** Położenia przed odbiciem i po nim (liczone raz na losowanie). */
const uvCache = new WeakMap<UV[], { from: Array<[number, number]>; to: Array<[number, number]> }>();
function uvPaths(uv: UV[]): { from: Array<[number, number]>; to: Array<[number, number]> } {
  let c = uvCache.get(uv);
  if (!c) uvCache.set(uv, (c = { from: uv.map((q) => uvPoint(q)), to: uv.map((q) => uvPoint(reflectUV(q))) }));
  return c;
}
function triView(s: State, p = 1): SceneSpec {
  const move = ease(phase(p, 0.3, 0.9));
  const { from, to } = uvPaths(s.uv);
  const right: BlockItem[] = p >= 1
    ? triItems(s.uv, to, TRI_R)
    : from.map((a, i) => ({ key: i, pos: [lerp(a[0], to[i][0], move) + TRI_R, 0, lerp(a[1], to[i][1], move)], size: TRI_DOT, color: 'blue', tags: ['punkty'] }));
  return {
    camera: TOP_CAM,
    actors: [
      ...triFrame('lewy', TRI_L, p >= 1 ? midText(middleNaive(s)) : '', NAME_TRI_NAIVE),
      { kind: 'blocks', id: 'punkty-lewy', shape: 'sphere', items: triItems(s.triNaive, s.triNaive, TRI_L) },
      ...triFrame('prawy', TRI_R, p >= 1 ? midText(middleUV(s)) : '', NAME_TRI_OK, p >= 1 ? 0 : 1 - phase(p, 0.85, 1)),
      { kind: 'blocks', id: 'punkty-prawy', shape: 'sphere', items: right },
    ],
    caption: 'Widok z góry. Obwiedziony trójkąt środkowy ma wierzchołki w połowach boków — jedną czwartą pola.',
  };
}

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 0: case 1: return ballView(s);
    case 2: return twoBallsView(s);
    case 3: return anglesView(s);
    case 4: return sphereOkView(s, env);
    case 5: return cubeView(s);
    case 6: return triView(s);
    default: return sphereOkView(s, env, 'Poprawny przepis: wysokość równomiernie od −1 do 1, kąt wokół pionu równomiernie.');
  }
}

// ───────────────────────────── wzory ─────────────────────────────

const f = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const countFormula = (label: string, k: number, tag = 'punkty'): LiveFormula =>
  ({ result: f(label, k / N, pct1(k), tag), expr: [f('punkty w obszarze', k, fmtInt(k), 'obszar'), '/', f('wszystkie punkty', N, fmtInt(N))], note: 'w tym losowaniu' });
const capFormulas = (): LiveFormula[] => {
  const c = Number(fmtFixed(cosDeg(CONE), 3).replace(',', '.'));
  return [
    { result: f('grubość czapy świetlika', 1 - c, fmtFixed(1 - c, 3)), expr: ['1', '−', f(`wysokość brzegu świetlika (cos ${CONE}°)`, c, fmtFixed(c, 3))] },
    { result: f('część kierunków w świetliku', capFrac(CONE), fmtPct(capFrac(CONE), 2), 'obszar'), expr: [f(`(1 − cos ${CONE}°)`, 1 - c, fmtFixed(1 - c, 3)), '/', '2'], note: 'pole czapy / pole sfery' },
  ];
};
const RATIO_TERM = f('(połowa promienia / promień)', HALF / R, fmtNum(HALF / R));
const anglesFormula = (): LiveFormula =>
  ({ result: f('część przy losowych kątach', anglesCapFrac(CONE), fmtPct(anglesCapFrac(CONE), 2)), expr: [f('kąt świetlika', CONE, fmtInt(CONE)), '/', '180'] });
const ratioFormula = (): LiveFormula =>
  ({ result: f('ile razy za dużo', RATIO, fmtFixed(RATIO, 2)), expr: [f('losowe kąty [%]', SHOWN_ANG, fmtFixed(SHOWN_ANG, 2)), '/', f('naprawdę [%]', SHOWN_CAP, fmtFixed(SHOWN_CAP, 2))] });

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_NAIVE = '4.17-p-promien';
export const PREDICT_CONE = '4.17-p-swietlik';
const predictNaive: PredictTask = {
  kind: 'predykcja', id: PREDICT_NAIVE, title: 'losowy promień',
  prompt: `Nowy przepis na teleport: kierunek losowy, a odległość od środka = ${fmtInt(R)} m × u, gdzie u to liczba z 0–1 losowana równomiernie. **Jaki odsetek teleportów wyląduje bliżej niż ${fmtNum(HALF)} m od środka?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Pytanie dotyczy tylko odległości od środka, nie objętości.', `Odległość jest mniejsza niż ${fmtNum(HALF)} m wtedy, gdy u jest mniejsze niż ${fmtNum(HALF / R)}.`, `Szansa, że u < ${fmtNum(HALF / R)}, wynosi ${fmtNum(HALF / R)}, czyli ${fmtPct(SMALL_NAIVE)}.`],
  explanation: `Przepis ${fmtInt(R)} m × u rozkłada odległość równo, więc połowa punktów ma odległość poniżej połowy promienia. A ta mała kula to tylko jedna ósma objętości.`,
  reveal: (answer, state) => {
    const s = state as State;
    const v = naiveBallVerdict(Number(answer));
    const near = Math.abs(Number(answer) - SMALL_FRAC * 100) < Math.abs(Number(answer) - SMALL_NAIVE * 100);
    return {
      truthText: `${fmtPct(SMALL_NAIVE, 1)} (w tym losowaniu ${pct1(smallIn(s.naive))})`,
      verdict: v,
      comment: v === 'trafione'
        ? 'Tak: połowa wartości u leży poniżej 0,5, więc połowa teleportów ląduje w małej kuli, choć ma ona jedną ósmą objętości.'
        : near
          ? `${fmtPct(SMALL_FRAC, 1)} to jedna ósma — tyle wyszłoby przy punktach równo w kuli. Ten przepis rozkłada równo odległość, nie objętość, więc w małej kuli ląduje połowa punktów.`
          : 'Odległość jest równomierna od 0 do pełnego promienia, więc „bliżej niż połowa promienia” zdarza się w połowie przypadków.',
    };
  },
  samples: { correct: SMALL_NAIVE * 100, wrong: Math.round(SMALL_FRAC * 100) },
};
const conePct = (x: number): string => `ok. ${fmtInt(Math.round(x * 100))}%`;
const CONE_OPTS = [
  { id: 'pol', text: conePct(capFrac(CONE) / 2) },
  { id: 'ok', text: conePct(capFrac(CONE)) },
  { id: 'katy', text: conePct(anglesCapFrac(CONE)) },
  { id: 'oba', text: conePct(2 * anglesCapFrac(CONE)) },
];
const predictCone: PredictTask = {
  kind: 'predykcja', id: PREDICT_CONE, title: 'część kierunków w świetliku', revealAt: 'wysokosc',
  prompt: `Świetlik widać ze środka hali jako stożek ${fmtInt(CONE)}° wokół pionu. **Jaka część wszystkich kierunków leży w tym stożku?**`,
  input: { type: 'choice', options: CONE_OPTS },
  hints: ['Pomyśl o kulce wokół oka: świetlik zajmuje na niej małą czapę u góry. Liczy się pole czapy, nie kąt.', 'Przy biegunie sfera jest „wąska”: pierwsze stopnie od pionu to mały krążek.', `Punkt sfery o promieniu 1 odchylony o ${fmtInt(CONE)}° od pionu leży na wysokości cos ${fmtInt(CONE)}° ≈ ${fmtFixed(cosDeg(CONE), 3)} (cosinus kąta to właśnie ta wysokość). Czapa świetlika ma więc grubość 1 − ${fmtFixed(cosDeg(CONE), 3)} = ${fmtFixed(1 - Number(fmtFixed(cosDeg(CONE), 3).replace(',', '.')), 3)} z całej wysokości sfery 2, a jej pole to ta sama część pola sfery: ${fmtFixed(1 - Number(fmtFixed(cosDeg(CONE), 3).replace(',', '.')), 3)} / 2 ≈ ${fmtPct(capFrac(CONE), 1)}.`],
  explanation: `Część kierunków = (1 − cos ${fmtInt(CONE)}°) / 2 ≈ ${fmtPct(capFrac(CONE), 2)}. ${fmtInt(CONE)} z 180 stopni (${fmtPct(anglesCapFrac(CONE), 2)}) to wynik generatora z losowymi kątami, nie prawdziwa część kierunków.`,
  reveal: (answer, state) => {
    const s = state as State;
    const ok = answer === 'ok';
    const why: Record<string, string> = {
      ok: 'Tak: czapa sfery nad wysokością cos 30° to mała część pola sfery.'.replace('30', fmtInt(CONE)),
      pol: 'To za mało o połowę: zapomniane, że całą sferę mierzymy wysokością od −1 do 1, a czapa ma grubość 1 − cos kąta.',
      katy: `${fmtInt(CONE)} stopni ze 180 to rachunek generatora z losowymi kątami. Przy biegunie równe przedziały kąta to coraz mniejsze pasy sfery, więc ten rachunek zawyża.`,
      oba: 'To dwa bieguny (sufit i podłoga) policzone przez stopnie — i za dużo, i nie to pytanie.',
    };
    return { truthText: `${fmtPct(capFrac(CONE), 2)} (w tym losowaniu ${pct1(coneIn(s.sphere))})`, verdict: ok ? 'trafione' : 'daleko', comment: why[String(answer)] ?? why.katy };
  },
  samples: { correct: 'ok', wrong: 'katy' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'odrzucanie', title: 'Punkt w kuli przez odrzucanie',
    what: (s) => `Rzucamy punkty w sześcian ${fmtInt(EDGE)} × ${fmtInt(EDGE)} × ${fmtInt(EDGE)} m: każda współrzędna równomiernie od −${fmtInt(R)} do ${fmtInt(R)} m, jak [[punkt jednostajnie losowy]] z lekcji 2.12. Punkty w kuli o promieniu ${fmtInt(R)} m zostają, reszta znika. To [[metoda odrzucania]] z lekcji 4.13, tylko w trzech wymiarach. W tym losowaniu zebranie ${fmtInt(N)} punktów w kuli wymagało ${fmtCount(s.thrown!.pts.length, 'rzutu', 'rzutów', 'rzutów')}. Licznik małej kuli (promień ${fmtNum(HALF)} m): ${fmtInt(smallIn(accepted(s.thrown!)))} z ${fmtInt(N)}.`,
    why: 'Punkt jednostajny w sześcianie, przycięty do kuli, zostaje jednostajny w kuli: każda równa objętość kuli ma tę samą szansę. To najprostszy pewny przepis. Cena: część rzutów idzie do kosza — tyle, ile sześcianu leży poza kulą.',
    formulas: (s) => {
      const t = s.thrown!;
      const vol = Number(fmtFixed(BALL_VOL, 1).replace(',', '.'));
      return [
        { result: f('objętość kuli [m³]', BALL_VOL, fmtFixed(BALL_VOL, 1)), expr: ['4 / 3', '×', f('π', Math.PI, '3,1416'), '×', f(`promień³ (${fmtInt(R)} × ${fmtInt(R)} × ${fmtInt(R)})`, R ** 3, fmtInt(R ** 3))] },
        { result: f('odsetek przyjętych', ACCEPT, fmtPct(ACCEPT, 1), 'obszar'), expr: [f('objętość kuli', vol, fmtFixed(vol, 1)), '/', f('objętość sześcianu', CUBE_VOL, fmtInt(CUBE_VOL))] },
        { result: f('przyjęte w tym losowaniu', N / t.pts.length, fmtPct(N / t.pts.length, 1), 'punkty'), expr: [f('przyjęte', N, fmtInt(N)), '/', f('wszystkie rzuty', t.pts.length, fmtInt(t.pts.length))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 1, thrown: throwInCube(env.rng(STREAM.box), N) }),
    animate: {
      duration: 3, lead: 'Rzucamy punkty w sześcian; te poza kulą za chwilę znikną.',
      frame: (prev, next, t) => {
        if (t <= 0) return ballView(prev);
        if (t >= 1) return ballView(next);
        const th = next.thrown!;
        const shown = Math.floor(th.pts.length * phase(t, 0, 0.5));
        const fade = 1 - phase(t, 0.6, 1);
        const items: BlockItem[] = [];
        for (let i = 0; i < shown; i++) {
          if (th.inside[i]) items.push({ key: i, pos: th.pts[i], size: BALL_DOT, color: 'blue', tags: ['punkty'] });
          else if (fade > 0) items.push({ key: i, pos: th.pts[i], size: BALL_DOT, color: t > 0.5 ? 'orange' : 'blue', opacity: fade, tags: ['odrzucone'] });
        }
        const base = ballView({ ...next, thrown: null });
        return { ...base, actors: base.actors.map((a) => (a.kind === 'blocks' && a.id === 'punkty1' ? { ...a, items } : a)) };
      },
    },
  },
  {
    id: 'promien', title: 'Kula bez odrzucania', predict: predictNaive,
    what: (s) => `Obok stawiamy drugą kulę. Kierunek jest losowy, a odległość od środka = ${fmtInt(R)} m × u, gdzie u to liczba z 0–1. Punkty tłoczą się przy środku. Licznik małej kuli (do ${fmtNum(HALF)} m): tu ${fmtInt(smallIn(s.naive))} z ${fmtInt(N)}, w kuli z kroku ${stepNo('odrzucanie')} — ${fmtInt(smallIn(accepted(s.thrown!)))} z ${fmtInt(N)}.`,
    why: `Kula o połowie promienia ma tylko jedną ósmą objętości, bo objętość rośnie jak promień do sześcianu. Szansa „bliżej niż r” ma więc wynosić (r / ${fmtInt(R)} m)³, a przepis ${fmtInt(R)} m × u daje r / ${fmtInt(R)} m. Naprawa to odwracanie dystrybuanty z lekcji 4.16: promień = ${fmtInt(R)} m × ∛u, gdzie ∛u to pierwiastek sześcienny z u. „Losowy promień” nie znaczy „losowy punkt”.`,
    formulas: (s) => [
      { result: f(`szansa bliżej niż ${fmtNum(HALF)} m, przepis ${fmtInt(R)} m × u`, SMALL_NAIVE, fmtPct(SMALL_NAIVE, 1)), expr: [f('połowa promienia', HALF, fmtNum(HALF)), '/', f('promień', R, fmtInt(R))] },
      { result: f(`szansa bliżej niż ${fmtNum(HALF)} m przy równych objętościach`, SMALL_FRAC, fmtPct(SMALL_FRAC, 1), 'obszar'), expr: [RATIO_TERM, '×', RATIO_TERM, '×', RATIO_TERM] },
      countFormula(`mała kula, przepis ${fmtInt(R)} m × u`, smallIn(s.naive)),
      countFormula(`mała kula, krok ${stepNo('odrzucanie')}`, smallIn(accepted(s.thrown!))),
    ],
    apply: (s, env) => ({ ...s, phase: 2, naive: ballCloud('promien', N, env.rng(STREAM.naive)) }),
    animate: {
      duration: 2.5, lead: 'Pierwsza kula odsuwa się, obok rośnie druga.',
      frame: (prev, next, t) => (t <= 0 ? ballView(prev) : t >= 1 ? twoBallsView(next) : twoBallsView(next, ease(t))),
    },
  },
  {
    id: 'katy', title: 'Kierunek: losowe kąty', predict: predictCone,
    what: (s) => `Od punktów w kuli przechodzimy do kierunków. Kierunek promienia to punkt na sferze o promieniu 1 — tam wskazuje promień o długości 1. Generator z pytania losuje azymut 0–360° i kąt od pionu 0–180°, oba równomiernie. Kamera wznosi się nad biegun: pod świetlikiem (stożek ${fmtInt(CONE)}°) widać skupisko. Licznik świetlika: ${fmtInt(coneIn(s.angles))} z ${fmtInt(N)}.`,
    why: 'Chcemy, żeby [[losowy kierunek]] (random direction) dawał każdej równej części sfery kierunków tę samą szansę. Część wszystkich kierunków, jaką zajmuje świetlik widziany ze środka, to jego [[kąt bryłowy]] (solid angle). Losowe kąty tego nie dają: przy biegunie równe przedziały kąta od pionu to coraz węższe pasy sfery, a każdy dostaje tyle samo punktów — więc punkty się tłoczą. Dlatego skrajne słupki [[histogram|histogramu]] wysokości obok sfery są wysokie.',
    formulas: (s) => [countFormula('w świetliku, losowe kąty', coneIn(s.angles)), anglesFormula()],
    apply: (s, env) => ({ ...s, phase: 3, angles: sphereCloud('katy', N, env.rng(STREAM.angles)) }),
    animate: {
      duration: 2.5, lead: 'Kamera wznosi się nad biegun sfery kierunków.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? anglesView(next) : t < 0.1 ? view(prev, env) : anglesView(next, lerp(VIEW.el, POLE.el, ease(phase(t, 0.1, 1))))),
    },
  },
  {
    id: 'wysokosc', title: 'Kierunek poprawnie: wysokość równomiernie', controls: ['az', 'el'],
    what: (s) => `Nowy przepis: wysokość = 2 × u₁ − 1 (równomiernie od −1 do 1), kąt wokół pionu = 360° × u₂, gdzie u₁ i u₂ to dwie liczby z 0–1. Histogram wysokości jest płaski. Licznik świetlika: ${fmtInt(coneIn(s.sphere))} z ${fmtInt(N)}. Obracaj kamerę suwakami „Azymut kamery” i „Elewacja kamery”: z żadnej strony nie widać skupiska.`,
    why: `Twierdzenie Archimedesa: pas sfery między dwiema wysokościami ma pole zależne tylko od różnicy wysokości. Równe przedziały wysokości to równe pola, więc wysokość wolno losować równomiernie. cos ${fmtInt(CONE)}° to wysokość, na której leży punkt sfery o promieniu 1 odchylony o ${fmtInt(CONE)}° od pionu. Brzeg świetlika leży na wysokości cos ${fmtInt(CONE)}° ≈ ${fmtFixed(cosDeg(CONE), 3)}, więc świetlik zajmuje (1 − cos ${fmtInt(CONE)}°) / 2 wszystkich kierunków. Drugi poprawny przepis: trzy liczby z rozkładu normalnego (Box–Muller, lekcja 4.16) podzielone przez długość wektora — taka chmura wygląda tak samo z każdej strony.`,
    formulas: (s) => [...capFormulas(), countFormula('w świetliku, wysokość równomiernie', coneIn(s.sphere))],
    apply: (s, env) => ({ ...s, phase: 4, sphere: sphereCloud('wysokosc', N, env.rng(STREAM.sphere)) }),
  },
  {
    id: 'szescian', title: 'Kierunek z sześcianu — narożniki',
    what: (s) => `Trzeci przepis: punkt równomiernie w sześcianie od −1 do 1 w każdej osi, podzielony przez swoją długość. Kamera staje na przekątnej sześcianu. Licznik w 8 czapach o promieniu ${fmtInt(CORNER)}° wokół kierunków narożnikowych (obwiedzionych obręczami):${fmtInt(countNearCorners(s.cube, CORNER))} z ${fmtInt(N)}; przy równych kierunkach byłoby ok. ${fmtInt(Math.round(CORNER_UNIFORM * N))}.`,
    why: `W stronę narożnika sześcian sięga dalej (√3 ≈ ${fmtFixed(Math.sqrt(3), 2)} zamiast 1), więc zbiera więcej punktów i dociąga kierunki narożnikowe. Naprawa: najpierw odrzuć punkty spoza kuli o promieniu 1 (jak w kroku ${stepNo('odrzucanie')}), dopiero potem podziel przez długość. Tę wadę widać dopiero pod właściwym kątem — stąd kamera na przekątnej.`,
    formulas: (s) => {
      const c = Number(fmtFixed(1 - cosDeg(CORNER), 4).replace(',', '.'));
      return [
        { result: f('przy narożnikach, gdyby równo', CORNER_UNIFORM, fmtPct(CORNER_UNIFORM, 1), 'obszar'), expr: ['8', '×', f(`(1 − cos ${CORNER}°)`, c, fmtFixed(c, 4)), '/', '2'], note: '8 czap' },
        countFormula('przy narożnikach, normalizacja sześcianu', countNearCorners(s.cube, CORNER)),
      ];
    },
    apply: (s, env) => ({ ...s, phase: 5, cube: sphereCloud('szescian', N, env.rng(STREAM.cube)) }),
    animate: {
      duration: 2.5, lead: 'Kamera obraca się na przekątną sześcianu.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return cubeView(next);
        const p = ease(t);
        const az0 = cam(env).az;
        const az = az0 + ((((DIAG.az - az0 + 540) % 360) + 360) % 360 - 180) * p;
        const el = lerp(cam(env).el, DIAG.el, p);
        if (t < 0.3) return sphereView(prev.sphere, az, el, 'stozek', coneText(coneIn(prev.sphere)), view(prev, env).caption ?? '');
        return sphereView(next.cube, az, el, 'czapy', cubeText(countNearCorners(next.cube, CORNER)), cubeView(next).caption ?? '', phase(t, 0.3, 1));
      },
    },
  },
  {
    id: 'trojkat', title: 'Punkt w trójkącie podłogi',
    what: (s) => `Widok z góry na trójkąt siatki nawigacyjnej. Po lewej: trzy losowe wagi wierzchołków podzielone przez ich sumę. Licznik trójkąta środkowego (wierzchołki w połowach boków): ${fmtInt(middleNaive(s))} z ${fmtInt(N)}. Po prawej: u i v z 0–1, punkt = A + u × (B − A) + v × (C − A); gdy u + v > 1, punkt leży w drugiej połowie równoległoboku i odbijamy go: u zastępujemy przez 1 − u, a v przez 1 − v. Tu licznik trójkąta środkowego: ${fmtInt(middleUV(s))} z ${fmtInt(N)}.`,
    why: 'Trójkąt środkowy ma jedną czwartą pola, więc uczciwy przepis wkłada tam ok. jednej czwartej punktów. Odbicie przenosi drugą połowę równoległoboku dokładnie na trójkąt: nic nie ginie i nic się nie zagęszcza. Wagi przez sumę tłoczą punkty w środku. Tak losuje się odrodzenia na podłodze z wielu trójkątów: najpierw trójkąt z szansą proporcjonalną do pola (metoda aliasów, lekcja 4.16), potem punkt w nim tym przepisem.',
    formulas: (s) => [
      { result: f('część pola w trójkącie środkowym', MIDDLE_FRAC, fmtPct(MIDDLE_FRAC), 'obszar'), expr: [f('pole środkowego', 1, '1'), '/', f('pole całego', 4, '4')] },
      countFormula('w środkowym, wagi przez sumę', middleNaive(s)),
      countFormula('w środkowym, u i v z odbiciem', middleUV(s)),
    ],
    apply: (s, env) => ({ ...s, phase: 6, triNaive: naiveTri(env.rng(STREAM.triNaive), N), uv: drawUV(env.rng(STREAM.tri), N) }),
    animate: {
      duration: 3, lead: 'Punkty z drugiej połowy równoległoboku przeskakują do trójkąta.',
      frame: (prev, next, t, env) => (t <= 0 || t < 0.1 ? view(prev, env) : t >= 1 ? triView(next) : triView(next, Math.min(0.999, phase(t, 0.1, 1)))),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['az', 'el'],
    what: `Świetlik zajmuje ${fmtPct(capFrac(CONE), 2)} wszystkich kierunków, nie ${fmtPct(anglesCapFrac(CONE), 2)}. Generator z losowymi kątami zagęszcza kierunki przy biegunach: w stożku ${fmtInt(CONE)}° daje ${fmtFixed(SHOWN_ANG, 2)} / ${fmtFixed(SHOWN_CAP, 2)} = ${fmtFixed(RATIO, 2)} raza za dużo. Poprawnie: wysokość równomiernie od −1 do 1 i kąt wokół pionu równomiernie (albo trzy liczby normalne podzielone przez długość). Teleporty: promień = ${fmtInt(R)} m × ∛u albo odrzucanie z sześcianu. Odrodzenia w trójkącie: u i v z odbiciem.`,
    why: 'Wszystkie trzy przepisy stoją na jednej zasadzie: szansa trafienia w obszar = jego objętość (pole, część sfery) przez całość. Sprawdza się to licznikiem w małym obszarze i histogramem, a nie wyglądem jednego rzutu chmury.',
    formulas: () => [capFormulas()[1], anglesFormula(), ratioFormula()],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const setup = (): State => ({ phase: 0, thrown: null, naive: [], angles: [], sphere: [], cube: [], triNaive: [], uv: [] });

const lesson: Lesson<State> = {
  id: '4.17',
  title: `Czy ${fmtPct(anglesCapFrac(CONE), 1)} promieni naprawdę trafia w świetlik?`,
  part: 4,
  level: 'rdzeń',
  requires: ['4.13'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Test widoczności w Arenie: z punktu na środku hali wysyłamy ${fmtInt(N)} promieni w [[losowy kierunek|losowych kierunkach]] (random direction) i liczymy, ile trafia w świetlik w suficie. Ze środka widać go jako stożek ${fmtInt(CONE)}° wokół pionu. Generator kierunków losuje dwa kąty: azymut 0–360° i kąt od pionu 0–180°, oba równomiernie. W świetlik trafiło **${fmtPct(anglesCapFrac(CONE), 1)}** promieni. Czy świetlik naprawdę zajmuje taką część wszystkich kierunków? A teleporty „w losowe miejsce w promieniu ${fmtInt(R)} m” i odrodzenia „w losowym punkcie trójkąta podłogi” — czy też są losowane równo?`,
  params,
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
