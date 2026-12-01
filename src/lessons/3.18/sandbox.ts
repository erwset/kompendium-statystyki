/**
 * Piaskownica lekcji 3.18: cała chmura pozycji pod suwakami — trzy odchylenia, trzy korelacje, poziom elipsoidy,
 * liczba pozycji, miejsce kamery i cztery przełączniki. Dane to te same liczby (a, c, e) co w krokach, więc przy
 * ustawieniach domyślnych chmura jest identyczna jak w krokach.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Vec3 } from '../../engine/types';
import { multivariateNormalDist } from '../../stats/dist';
import {
  CLUSTER_N,
  DIM,
  GLITCH,
  K_RULE,
  LEVEL,
  MU,
  N,
  R_XZ,
  R_XY,
  R_YZ,
  SD,
  STREAM_CLUSTER,
  STREAM_DATA,
  STREAM_RING,
  V_ALONG,
  V_FRONT,
  V_OBLIQUE,
  V_SIDE,
  V_TOP,
  axisFlag,
  corrOf,
  covFromParams,
  drawCluster,
  drawLatent,
  drawRing,
  loadingsFromCov,
  momentsOf,
  positions,
  projectedDistance,
  radiusFor,
  type Mat,
  type View,
} from './model';
import { buildScene3, cameraFor, f2, glitchy, pozycji, ruleBox } from './scene';

const N_VALUES = [100, 200, 400, 800, 1600, 3200, 5000];
const RMAX = 0.95;

interface D {
  ok: boolean;
  ring: boolean;
  pts: Vec3[];
  cluster: Vec3[];
  /** Środek, kowariancja i odchylenia, według których działają elipsoida i reguły: z modelu albo z danych. */
  mean: Vec3;
  cov: Mat;
  sd: Vec3;
  fromData: boolean;
  /** Dla każdej pozycji: oznaczona regułą osi / leży poza elipsoidą. */
  axis: number[];
  outside: number[];
  insideShare: number;
  clusterLit: boolean[];
  corr: number[];
  corrAbs: number;
  d3: number;
}

const num = (env: Env, id: string): number => Number(env.params[id]);

export function viewOf(env: Env): View {
  switch (String(env.params.widok)) {
    case 'przod':
      return V_FRONT;
    case 'gora':
      return V_TOP;
    case 'bok':
      return V_SIDE;
    case 'stol':
      return V_ALONG;
    case 'kat':
      return { az: num(env, 'kat'), el: 0 };
    default:
      return V_OBLIQUE;
  }
}

const EMPTY: D = { ok: false, ring: false, pts: [], cluster: [], mean: MU, cov: [], sd: SD, fromData: false, axis: [], outside: [], insideShare: 0, clusterLit: [], corr: [0, 0, 0], corrAbs: 0, d3: 0 };

function init(env: Env): D {
  const n = num(env, 'n');
  const ring = env.params.pierscien === true;
  const level = num(env, 'poziom') / 100;
  const sd = [num(env, 'sdx'), num(env, 'sdy'), num(env, 'sdz')];
  const cov = covFromParams(sd, num(env, 'rxz'), num(env, 'rxy'), num(env, 'ryz'));
  let pts: Vec3[];
  if (ring) pts = drawRing(env.rng(STREAM_RING), n, MU[0], MU[2]);
  else {
    try {
      pts = positions(drawLatent(env.rng(STREAM_DATA), n), loadingsFromCov(cov));
    } catch {
      return EMPTY;
    }
  }
  const cluster = env.params.skupisko === true ? drawCluster(env.rng(STREAM_CLUSTER)) : [];
  const fromData = ring || cluster.length > 0;
  const all = [...pts, ...cluster];
  const est = fromData ? momentsOf(all) : { mean: MU, cov, sd: sd as unknown as Vec3 };
  const dist = multivariateNormalDist(est.mean, est.cov);
  const r2 = radiusFor(3, level) ** 2;
  const axis: number[] = [];
  const outside: number[] = [];
  all.forEach((p, i) => {
    if (axisFlag(p, est.mean, est.sd)) axis.push(i);
    if (dist.mahalanobisSquared(p) > r2) outside.push(i);
  });
  const m = momentsOf(all);
  return {
    ok: true,
    ring,
    pts,
    cluster,
    mean: est.mean,
    cov: est.cov,
    sd: est.sd,
    fromData,
    axis,
    outside,
    insideShare: 1 - outside.length / all.length,
    clusterLit: cluster.map((_, i) => outside.includes(pts.length + i)),
    corr: [m.corr[0][2], m.corr[0][1], m.corr[1][2]],
    corrAbs: corrOf(all.map((p) => Math.abs(p[0] - MU[0])), all.map((p) => Math.abs(p[2] - MU[2]))),
    d3: Math.sqrt(dist.mahalanobisSquared(GLITCH)),
  };
}

function view(d: D, env: Env): SceneSpec {
  const v = viewOf(env);
  const camera = cameraFor(v);
  if (!d.ok) return buildScene3({ camera, cloud: { pts: [] }, caption: 'Taka kombinacja korelacji jest niemożliwa: nie istnieje chmura o takich trzech korelacjach naraz. Zmień jedną z nich.' });
  const level = num(env, 'poziom') / 100;
  const nTotal = d.pts.length + d.cluster.length;
  const hot = new Set(d.axis.filter((i) => i < d.pts.length));
  const showGlitch = env.params.glitch === true;
  return buildScene3({
    camera,
    cloud: { pts: d.pts, hot, size: d.pts.length > 1000 ? 0.06 : 0.08 },
    shadow: env.params.cienie === true ? 0.9 : 0,
    bells: d.ring ? null : { mean: d.mean, sd: d.sd },
    ellipsoids: [{ key: 'e', center: d.mean, cov: d.cov, radius: radiusFor(3, level), color: 'accent' }],
    rule: ruleBox(d.mean, d.sd),
    glitch: showGlitch ? GLITCH : null,
    cluster: d.cluster.length > 0 ? { pts: d.cluster, lit: d.clusterLit } : null,
    center: d.mean,
    caption: `${pozycji(nTotal)}. Pomarańczowe: zwykłe pozycje oznaczone regułą osi (pudełko: ±${fmtInt(K_RULE)} odchyleń). Elipsoida: poziom ${fmtPct(level, 0)}, liczona ${d.fromData ? 'z danych' : 'z ustawień suwaków'}.`,
  });
}

function readouts(d: D, env: Env): Readout[] {
  if (!d.ok) return [{ label: 'status', text: 'taka kombinacja korelacji jest niemożliwa', strong: true }];
  const level = num(env, 'poziom') / 100;
  const nTotal = d.pts.length + d.cluster.length;
  const out: Readout[] = [
    { label: 'korelacja x–z w danych', text: f2(d.corr[0]), value: d.corr[0] },
    { label: 'korelacja x–y w danych', text: f2(d.corr[1]), value: d.corr[1] },
    { label: 'korelacja y–z w danych', text: f2(d.corr[2]), value: d.corr[2] },
    { label: 'wewnątrz elipsoidy: wzór', text: fmtPct(level, 1), value: level },
    { label: 'wewnątrz elipsoidy: w danych', text: fmtPct(d.insideShare, 1), value: d.insideShare, strong: true },
    { label: 'oznaczone regułą osi', text: fmtPct(d.axis.length / nTotal, 1), value: d.axis.length / nTotal },
    { label: 'oznaczone regułą odległości', text: fmtPct(d.outside.length / nTotal, 1), value: d.outside.length / nTotal },
  ];
  if (env.params.glitch === true) {
    const dev: Vec3 = [GLITCH[0] - d.mean[0], GLITCH[1] - d.mean[1], GLITCH[2] - d.mean[2]];
    const proj = projectedDistance(d.cov, dev, viewOf(env));
    out.push({ label: `odległość glitcha (${DIM} osie)`, text: f2(d.d3), value: d.d3, tag: 'glitch' }, { label: 'odległość glitcha w tym rzucie', text: f2(proj), value: proj, tag: 'glitch' });
  }
  if (d.cluster.length > 0) {
    const k = d.clusterLit.filter(Boolean).length;
    out.push({ label: 'glitche ze skupiska oznaczone', text: `${fmtInt(k)} z ${fmtInt(d.cluster.length)}`, value: k, strong: true });
  }
  if (d.ring) out.push({ label: 'korelacja |x| z |z| w danych', text: f2(d.corrAbs), value: d.corrAbs, strong: true });
  return out;
}

export const sandbox: Demo<D> = {
  params: [
    { id: 'sdx', label: 'Odchylenie x [m]', kind: 'slider', default: SD[0], min: 0.1, max: 1.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'sdy', label: 'Odchylenie y [m]', kind: 'slider', default: SD[1], min: 0.1, max: 1.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'sdz', label: 'Odchylenie z [m]', kind: 'slider', default: SD[2], min: 0.1, max: 1.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'rxz', label: 'Korelacja x–z', kind: 'slider', default: R_XZ, min: -RMAX, max: RMAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'rxy', label: 'Korelacja x–y', kind: 'slider', default: R_XY, min: -RMAX, max: RMAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'ryz', label: 'Korelacja y–z', kind: 'slider', default: R_YZ, min: -RMAX, max: RMAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'poziom', label: 'Poziom elipsoidy [%]', kind: 'slider', default: LEVEL * 100, min: 50, max: 99, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'n', label: 'Liczba pozycji', kind: 'slider', default: N, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'widok',
      label: 'Widok',
      help: `Obracać można też myszą. „Kąt z suwaka” patrzy poziomo; ${V_FRONT.az}° to widok z przodu, ${V_SIDE.az}° z boku.`,
      kind: 'choice',
      default: 'ukos',
      options: [
        { value: 'ukos', label: 'z ukosa' },
        { value: 'przod', label: 'z przodu' },
        { value: 'gora', label: 'z góry' },
        { value: 'bok', label: 'z boku' },
        { value: 'stol', label: 'wzdłuż stołu' },
        { value: 'kat', label: 'kąt z suwaka' },
      ],
    },
    { id: 'kat', label: 'Kąt widoku [°]', help: 'Działa przy widoku „kąt z suwaka”.', kind: 'slider', default: V_ALONG.az, min: 0, max: 180, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'cienie', label: 'Cienie na ścianach', kind: 'toggle', default: true },
    { id: 'glitch', label: 'Glitch', kind: 'toggle', default: true },
    { id: 'skupisko', label: `Skupisko ${glitchy(CLUSTER_N)}`, help: 'Dokłada glitche wokół punktu glitcha i liczy środek oraz kowariancję z wszystkich danych (pułapka ze skupiskiem glitchy).', kind: 'toggle', default: false },
    { id: 'pierscien', label: 'Pierścień wokół filaru', help: 'Zastępuje chmurę pierścieniem (pułapka z pierścieniem); suwaki odchyleń i korelacji nie działają.', kind: 'toggle', default: false },
  ],
  init,
  view,
  readouts,
  intro: 'Zmieniaj odchylenia i korelacje: elipsoida się obraca, reguła osi oznacza coraz inny odsetek pozycji, a poza elipsoidą zostaje tyle, ile zostawia jej poziom (bez skupiska i pierścienia). Włącz skupisko glitchy albo pierścień, a potem zmień ziarno (pole „Ziarno” pod sceną).',
};
