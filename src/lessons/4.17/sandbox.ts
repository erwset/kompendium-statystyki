/**
 * Piaskownica 4.17: obiekt (kula, sfera kierunków, koło, trójkąt) × przepis (poprawny, błędny, normalizacja
 * sześcianu, odrzucanie). Ustawienia domyślne (sfera, losowe kąty, 2 000 punktów, stożek 30° w pionie)
 * dają te same punkty co krok 3 — ten sam strumień generatora.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, CameraSpec, Demo, Env, Readout, SceneSpec, Vec3 } from '../../engine/types';
import {
  CONE, DISK_ACCEPT, HALF, N, R, SIDE, STREAM, VERTICAL, VIEW, ACCEPT, acceptedOf, anglesCapFrac, ballCloud, capFrac,
  countInCap, countMiddle, countWithin, diskCloud, drawUV, heightHist, naiveTri, reflectUV, sphereCloud, throwInCube, unit, uvPoint,
  type BallGen, type SphereGen,
} from './model';
import { ORIGIN, ballFrame, circle, coneActor, countText, dotsActor, flat, histActors, orthoCam, perspCam, sphereCam, sphereCounter, sphereGrid, triFrame } from './scene';

type Obj = 'kula' | 'sfera' | 'kolo' | 'trojkat';
type Gen = 'ok' | 'zly' | 'szescian' | 'odrzucanie';
interface Box {
  obj: Obj; gen: Gen; n: number; cone: number; side: boolean; az: number; el: number; mouse: boolean;
  pts: Vec3[]; thrown: number | null;
}

const BALL_GEN: Record<Gen, BallGen> = { ok: 'pierwiastek', zly: 'promien', szescian: 'promien', odrzucanie: 'odrzucanie' };
const SPHERE_GEN: Record<Gen, SphereGen> = { ok: 'wysokosc', zly: 'katy', szescian: 'szescian', odrzucanie: 'odrzucanie' };
/** Strumienie jak w krokach (te same dane przy tych samych ustawieniach); reszta — strumień piaskownicy. */
const STREAMS: Partial<Record<string, number>> = {
  'kula|odrzucanie': STREAM.box, 'kula|zly': STREAM.naive, 'sfera|zly': STREAM.angles, 'sfera|ok': STREAM.sphere,
  'sfera|szescian': STREAM.cube, 'trojkat|zly': STREAM.triNaive, 'trojkat|ok': STREAM.tri,
};

function draw(obj: Obj, gen: Gen, n: number, env: Env): { pts: Vec3[]; thrown: number | null } {
  const src = env.rng(STREAMS[`${obj}|${gen}`] ?? STREAM.sandbox);
  if (obj === 'kula') {
    if (gen === 'odrzucanie') {
      const t = throwInCube(src, n);
      return { pts: acceptedOf(t), thrown: t.pts.length };
    }
    return { pts: ballCloud(BALL_GEN[gen], n, src), thrown: null };
  }
  if (obj === 'sfera') {
    if (gen === 'odrzucanie') {
      const t = throwInCube(src, n, 1);
      return { pts: acceptedOf(t).map((p) => unit(p)), thrown: t.pts.length };
    }
    return { pts: sphereCloud(SPHERE_GEN[gen], n, src), thrown: null };
  }
  if (obj === 'kolo') {
    if (gen !== 'odrzucanie') return { pts: diskCloud(BALL_GEN[gen], n, src), thrown: null };
    let thrown = 0;
    const pts: Vec3[] = [];
    while (pts.length < n) {
      const q = [(src.next() / 4294967296) * 2 * R - R, (src.next() / 4294967296) * 2 * R - R];
      thrown++;
      if (Math.hypot(q[0], q[1]) <= R) pts.push([q[0], 0, q[1]]);
    }
    return { pts, thrown };
  }
  if (gen === 'zly' || gen === 'szescian') return { pts: naiveTri(src, n).map((p) => flat(p, 0)), thrown: null };
  if (gen === 'ok') return { pts: drawUV(src, n).map((q) => flat(uvPoint(reflectUV(q)), 0)), thrown: null };
  const pts: Vec3[] = [];
  let thrown = 0;
  while (pts.length < n) {
    const [q] = drawUV(src, 1);
    thrown++;
    if (q.u + q.v <= 1) pts.push(flat(uvPoint(q), 0));
  }
  return { pts, thrown };
}

const GEN_NAME: Record<Obj, Record<Gen, string>> = {
  kula: { ok: `promień = ${fmtInt(R)} m × ∛u`, zly: `promień = ${fmtInt(R)} m × u`, szescian: `promień = ${fmtInt(R)} m × u`, odrzucanie: 'odrzucanie z sześcianu' },
  sfera: { ok: 'wysokość równomiernie', zly: 'losowe kąty', szescian: 'normalizacja sześcianu', odrzucanie: 'odrzucanie, potem normalizacja' },
  kolo: { ok: `promień = ${fmtInt(R)} m × √u`, zly: `promień = ${fmtInt(R)} m × u`, szescian: `promień = ${fmtInt(R)} m × u`, odrzucanie: 'odrzucanie z kwadratu' },
  trojkat: { ok: 'u, v z odbiciem', zly: 'trzy wagi / ich suma', szescian: 'trzy wagi / ich suma', odrzucanie: 'u, v, odrzuć gdy u + v > 1' },
};

const dotSize = (base: number, n: number): number => base * Math.min(1, Math.sqrt(N / n));
const axisOf = (b: Box): Vec3 => (b.side ? SIDE : VERTICAL);
function regionCount(b: Box): number {
  if (b.obj === 'sfera') return countInCap(b.pts, axisOf(b), b.cone);
  if (b.obj === 'trojkat') return countMiddle(b.pts.map((p) => [p[0], p[2]]));
  return countWithin(b.pts, HALF);
}
function exact(b: Box): { frac: number; text: string } {
  const h = fmtNum(HALF);
  if (b.obj === 'sfera') return { frac: capFrac(b.cone), text: `(1 − cos ${fmtInt(b.cone)}°) / 2 = ${fmtPct(capFrac(b.cone), 2)}` };
  if (b.obj === 'kula') return { frac: (HALF / R) ** 3, text: `(${h} / ${fmtInt(R)})³ = ${fmtPct((HALF / R) ** 3, 1)}` };
  if (b.obj === 'kolo') return { frac: (HALF / R) ** 2, text: `(${h} / ${fmtInt(R)})² = ${fmtPct((HALF / R) ** 2, 1)}` };
  return { frac: 0.25, text: `1 / 4 = ${fmtPct(0.25)}` };
}
const regionName = (b: Box): string => (b.obj === 'sfera' ? 'w stożku' : b.obj === 'trojkat' ? 'w środkowym' : `bliżej niż ${fmtNum(HALF)} m`);

function camera(b: Box, unitScene: boolean): CameraSpec {
  if (b.obj === 'trojkat') return { mode: 'ortho', position: [0.3, 40, 0], target: [0.3, 0, 0], viewHeight: 11, viewWidth: 11, orbit: false };
  if (unitScene) return b.mouse ? perspCam(b.az, b.el, ORIGIN, 3.6) : sphereCam(b.az, b.el);
  return b.mouse ? perspCam(b.az, b.el, ORIGIN, 16) : orthoCam(b.az, b.el, ORIGIN, 14, 16);
}

export const sandbox: Demo<Box> = {
  params: [
    { id: 'obiekt', label: 'Obiekt', kind: 'choice', default: 'sfera', options: [{ value: 'kula', label: 'kula' }, { value: 'sfera', label: 'sfera (kierunki)' }, { value: 'kolo', label: 'koło (2D)' }, { value: 'trojkat', label: 'trójkąt' }] },
    { id: 'przepis', label: 'Przepis', kind: 'choice', default: 'zly', options: [
      { value: 'ok', label: 'poprawny' }, { value: 'zly', label: 'błędny (losowy promień, losowe kąty, wagi przez sumę)' },
      { value: 'szescian', label: 'błędny: normalizacja sześcianu (sfera)' }, { value: 'odrzucanie', label: 'odrzucanie' },
    ] },
    { id: 'n', label: 'Liczba punktów', kind: 'slider', default: N, min: 500, max: 20000, step: 1, scale: 'log', values: [500, 1000, 2000, 5000, 10000, 20000], format: (v) => fmtInt(v) },
    { id: 'kat', label: 'Kąt stożka', help: 'Dla sfery: stożek wokół osi, w którym liczymy punkty.', kind: 'slider', default: CONE, min: 5, max: 90, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'bok', label: 'Stożek na boku (zamiast w pionie)', kind: 'toggle', default: false },
    { id: 'az', label: 'Azymut kamery', kind: 'slider', default: VIEW.az, min: 0, max: 360, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'el', label: 'Elewacja kamery', kind: 'slider', default: VIEW.el, min: -89, max: 89, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'mysz', label: 'Obracanie myszą (zamiast suwaków)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const obj = String(env.params.obiekt) as Obj;
    const gen = String(env.params.przepis) as Gen;
    const n = Number(env.params.n);
    return {
      obj, gen, n, cone: Number(env.params.kat), side: Boolean(env.params.bok), az: Number(env.params.az), el: Number(env.params.el),
      mouse: Boolean(env.params.mysz), ...draw(obj, gen, n, env),
    };
  },
  view: (b): SceneSpec => {
    const k = regionCount(b);
    const counter = countText(regionName(b), k, b.n);
    const name = GEN_NAME[b.obj][b.gen];
    const shape = b.n > 3000 ? 'box' : 'sphere';
    if (b.obj === 'sfera') {
      const actors: ActorSpec[] = [
        sphereGrid('siatka', ORIGIN, 1), dotsActor('punkty', b.pts, dotSize(0.028, b.n), ORIGIN, shape), coneActor('stozek', axisOf(b), b.cone),
      ];
      if (!b.mouse) actors.push(
        sphereCounter('licznik', counter, b.az, b.el),
        ...histActors('hist', heightHist(b.pts, VERTICAL), b.az, b.el, 'wysokość punktów: koszyki od −1 do 1'),
      );
      return { camera: camera(b, true), actors, caption: `Sfera kierunków, przepis: ${name}.${b.mouse ? ` ${counter}.` : ''}` };
    }
    if (b.obj === 'trojkat') {
      return { camera: camera(b, false), actors: [...triFrame('tr', 0, counter, name), dotsActor('punkty', b.pts, dotSize(0.09, b.n), ORIGIN, shape)], caption: 'Widok z góry; kamera tu się nie obraca.' };
    }
    const actors: ActorSpec[] = [dotsActor('punkty', b.pts, dotSize(0.16, b.n), ORIGIN, shape)];
    if (b.obj === 'kula') actors.push(...ballFrame('kula', ORIGIN, counter, name));
    else actors.push(
      { kind: 'lines', id: 'kolo', series: [
        { key: 'brzeg', points: circle(ORIGIN, VERTICAL, R, 72), color: 'ink', width: 2 },
        { key: 'srodek', points: circle(ORIGIN, VERTICAL, HALF, 48), color: 'accent', width: 2, tags: ['obszar'] },
      ] },
      { kind: 'labels', id: 'kolo-podpisy', items: [
        { key: 'licznik', pos: [0, 0, -R - 0.6], text: counter, style: 'value', color: 'accent', anchor: 'bottom' },
        { key: 'nazwa', pos: [0, 0, R + 0.6], text: name, style: 'normal', anchor: 'top' },
      ] },
    );
    return { camera: camera(b, false), actors, caption: b.obj === 'kula' ? 'Kula teleportów; półprzezroczysta kula w środku ma połowę promienia.' : 'Koło na podłodze; obwiedzione koło w środku ma połowę promienia.' };
  },
  readouts: (b): Readout[] => {
    const k = regionCount(b);
    const ex = exact(b);
    const out: Readout[] = [
      { label: `${regionName(b)} (próba)`, text: `${fmtInt(k)} z ${fmtInt(b.n)} = ${fmtPct(k / b.n, 1)}`, strong: true },
      { label: 'z rachunku (przy równych szansach)', text: ex.text },
      { label: 'próba / rachunek', text: `${fmtFixed(k / b.n / ex.frac, 2)} raza` },
    ];
    if (b.obj === 'sfera' && b.gen === 'zly' && !b.side) out.push({ label: 'losowe kąty, z rachunku', text: `${fmtInt(b.cone)} / 180 = ${fmtPct(anglesCapFrac(b.cone), 2)}` });
    if (b.thrown !== null) {
      const acc = b.obj === 'kolo' ? DISK_ACCEPT : b.obj === 'trojkat' ? 0.5 : ACCEPT;
      out.push({ label: 'przyjęte rzuty', text: `${fmtInt(b.n)} / ${fmtInt(b.thrown)} = ${fmtPct(b.n / b.thrown, 1)} (z rachunku ${fmtPct(acc, 1)})` });
    }
    if ((b.gen === 'szescian') && b.obj !== 'sfera') out.push({ label: 'uwaga', text: 'normalizacja sześcianu dotyczy sfery; tu pokazany zwykły błędny przepis' });
    if (b.obj === 'sfera' && b.mouse) out.push({ label: 'histogram', text: 'widoczny w trybie suwaków' });
    return out;
  },
  intro: `Wybierz obiekt i przepis. Licznik pokazuje, ile punktów wpadło do małego obszaru, a odczyt „z rachunku” — ile powinno przy równych szansach. Dla sfery przesuń stożek na bok: błąd losowych kątów zależy od tego, gdzie leży biegun (u nas w pionie). Ustawienia domyślne to generator z kroku 3: losowe kąty, ${fmtInt(N)} punktów, stożek ${fmtInt(CONE)}°. Histogram wysokości widać w trybie suwaków.`,
};
