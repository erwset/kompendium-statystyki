/**
 * Pułapki lekcji 3.18 (sceny płaskie, widok z góry):
 *  1. „korelacja zero, więc niezależne” — pierścień wokół filaru,
 *  2. „policzę elipsoidę z danych, które sprawdzam” — maskowanie przez skupisko glitchy.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, Trap, Vec3 } from '../../engine/types';
import { multivariateNormalDist } from '../../stats/dist';
import { zoneBox } from '../../world';
import {
  CLUSTER_N,
  K_RULE,
  LEVEL,
  MASK_RATE,
  MASK_REPS,
  MU,
  N,
  R95_3,
  RING_ABS_CORR,
  RING_N,
  RING_R,
  RING_SD,
  STREAM_CLUSTER,
  STREAM_DATA,
  STREAM_RING,
  corrOf,
  drawCluster,
  drawLatent,
  drawRing,
  loadings,
  momentsOf,
  positions,
  type Moments,
} from './model';
import { f2, flatScene, glitchy, pozycji } from './scene';
import type { Mark } from './scene';

// ───────────────────────────── pułapka 1: pierścień ─────────────────────────────

const GAL = zoneBox('galeria');
const GX = (GAL.min[0] + GAL.max[0]) / 2;
const GZ = (GAL.min[2] + GAL.max[2]) / 2;

interface Ring {
  blob: Vec3[];
  ring: Vec3[];
}
const absCorr = (pts: readonly Vec3[]): number => corrOf(pts.map((p) => Math.abs(p[0] - GX)), pts.map((p) => Math.abs(p[2] - GZ)));

const ringDemo: Demo<Ring> = {
  params: [{ id: 'pierscien', label: 'Pierścień wokół filaru', kind: 'toggle', default: false }],
  init: (env) => {
    const r = env.rng(STREAM_RING);
    const s = RING_R / Math.SQRT2;
    const blob: Vec3[] = Array.from({ length: RING_N }, () => [GX + r.normal(0, s), MU[1], GZ + r.normal(0, s)]);
    return { blob, ring: drawRing(env.rng(STREAM_RING + 10), RING_N, GX, GZ) };
  },
  view: (d, env) => {
    const on = env.params.pierscien === true;
    const pts = on ? d.ring : d.blob;
    const m = momentsOf(pts);
    const marks: Mark[] = on ? [{ key: 'filar', at: [GX, GZ], color: 'muted', size: 0.45, label: 'filar', anchor: 'center' }] : [];
    return flatScene({
      cx: GX,
      cz: GZ,
      viewHeight: 6.4,
      viewWidth: 9,
      pts,
      size: 0.04,
      ellipses: [{ key: 'elipsa', center: [m.mean[0], m.mean[2]], cxx: m.cov[0][0], cxz: m.cov[0][2], czz: m.cov[2][2], radius: K_RULE, color: 'ink' }],
      marks,
      scale: { at: [GX - 4.2, GZ + 2.4] },
      caption: on
        ? `Pierścień: ${pozycji(RING_N)} wokół filaru. Linia to elipsa ${K_RULE} odchyleń z kowariancji: okrąg, który obejmuje pustkę w środku.`
        : `Zwykła chmura bez pochylenia: ${pozycji(RING_N)}, współrzędne naprawdę niezależne. Linia to elipsa ${K_RULE} odchyleń.`,
    });
  },
  readouts: (d, env): Readout[] => {
    const pts = env.params.pierscien === true ? d.ring : d.blob;
    const c = corrOf(pts.map((p) => p[0]), pts.map((p) => p[2]));
    const a = absCorr(pts);
    return [
      { label: 'korelacja x–z', text: f2(c), value: c },
      { label: 'korelacja |x| z |z|', text: f2(a), value: a, strong: true },
    ];
  },
  intro: 'Porównaj dwie chmury o tej samej korelacji x–z. Potem włącz „Pierścień wokół filaru” i patrz na drugi odczyt.',
};

// ───────────────────────────── pułapka 2: maskowanie ─────────────────────────────

interface Mask {
  clean: Vec3[];
  cluster: Vec3[];
  all: Moments;
  cleanM: Moments;
}

/** Które punkty leżą poza granicą 95% (3D) elipsoidy o środku i kowariancji z `m`. */
export function outsideFlags(pts: readonly Vec3[], m: Moments): boolean[] {
  const dist = multivariateNormalDist(m.mean, m.cov);
  return pts.map((p) => dist.mahalanobisSquared(p) > R95_3 * R95_3);
}

function maskInit(env: Env): Mask {
  const clean = positions(drawLatent(env.rng(STREAM_DATA), N), loadings());
  const cluster = drawCluster(env.rng(STREAM_CLUSTER));
  return { clean, cluster, all: momentsOf([...clean, ...cluster]), cleanM: momentsOf(clean) };
}

const maskDemo: Demo<Mask> = {
  params: [{ id: 'czyste', label: 'Środek i kowariancja z czystych danych', kind: 'toggle', default: false }],
  init: maskInit,
  view: (d, env) => {
    const m = env.params.czyste === true ? d.cleanM : d.all;
    const lit = outsideFlags(d.cluster, m);
    const marks: Mark[] = d.cluster.map((p, i) => ({ key: `k${i}`, at: [p[0], p[2]], color: 'orange', size: 0.1, glow: lit[i], ...(i === 0 ? { label: 'skupisko', anchor: 'top' as const } : {}) }));
    return flatScene({
      cx: MU[0],
      cz: MU[2],
      viewHeight: 5.6,
      viewWidth: 8.4,
      pts: d.clean,
      size: 0.06,
      ellipses: [{ key: 'elipsa', center: [m.mean[0], m.mean[2]], cxx: m.cov[0][0], cxz: m.cov[0][2], czz: m.cov[2][2], radius: R95_3, color: 'ink' }],
      marks,
      scale: { at: [MU[0] - 3.9, MU[2] + 2.2] },
      caption: `Widok z góry. Pomarańczowe: ${glitchy(CLUSTER_N)} w jednym miejscu; zapalona lampka znaczy „oznaczony”. Linia: granica ${fmtPct(LEVEL, 0)} elipsoidy liczonej z ${env.params.czyste === true ? 'czystych danych' : 'wszystkich danych'}.`,
    });
  },
  readouts: (d, env): Readout[] => {
    const clean = env.params.czyste === true;
    const m = clean ? d.cleanM : d.all;
    const k = outsideFlags(d.cluster, m).filter(Boolean).length;
    const f = outsideFlags(d.clean, m).filter(Boolean).length;
    return [
      { label: 'środek i kowariancja z', text: clean ? 'czystych danych' : 'wszystkich danych (z glitchami)' },
      { label: 'glitche oznaczone', text: `${fmtInt(k)} z ${fmtInt(CLUSTER_N)}`, value: k, strong: true },
      { label: 'zwykłe pozycje oznaczone', text: `${fmtInt(f)} z ${fmtInt(N)}`, value: f },
      { label: 'średnio w wielu losowaniach', text: `ok. ${fmtPct(MASK_RATE, 0)} (z wszystkich danych) i 100% (z czystych)` },
    ];
  },
  intro: 'Zobacz, ile glitchów zapala lampkę przy elipsoidzie liczonej z wszystkich danych, a ile po włączeniu „Środek i kowariancja z czystych danych”. Zmień ziarno (pole „Ziarno” pod sceną): w pojedynczym losowaniu wynik skacze, średnio jest jak w ostatnim odczycie.',
};

export const traps: Trap[] = [
  {
    id: '3.18-t-pierscien',
    title: 'Korelacja zero nie znaczy „niezależne”',
    claim: `„Wokół filaru w Galerii korelacja x–z wynosi ${f2(0)}, więc współrzędne nic o sobie nie mówią.”`,
    body: `Gracze stoją na pierścieniu o promieniu ${fmtNum(RING_R)} m (± ${fmtNum(RING_SD, 2)} m). Gdy |x|, czyli odległość od filaru na osi x bez znaku, jest duże, |z| musi być małe. Współrzędne bardzo od siebie zależą: korelacja |x| z |z| wynosi ok. ${fmtNum(RING_ABS_CORR, 2)}. [[korelacja|Korelacja]] mierzy tylko pochylenie prostej, a nie każdy związek. Dla chmury normalnej wielowymiarowej korelacja 0 oznacza niezależność. Dla innych kształtów, jak ten pierścień, korelacja 0 nie wyklucza silnego związku. Elipsa z kowariancji pierścienia to okrąg, który obejmuje pustkę w środku, więc [[odległość Mahalanobisa]] uznałaby środek pustki za bardzo typowy.`,
    watch: `Włącz „Pierścień wokół filaru”: korelacja x–z zostaje bliska 0, a korelacja |x| z |z| spada do ok. ${fmtNum(RING_ABS_CORR, 2)}.`,
    demo: ringDemo,
    fix: { lessonId: '1.11', text: 'zależność nieliniowa' },
  },
  {
    id: '3.18-t-maskowanie',
    title: 'Elipsoida liczona z danych, które sprawdzamy',
    claim: `„Środek i kowariancję biorę z całego dnia pozycji, potem oznaczam punkty dalej niż ${fmtFixed(R95_3, 2)}.”`,
    body: `Gdy glitchy jest dużo (tu ${CLUSTER_N} na ${fmtInt(N + CLUSTER_N)} pozycji, w jednym miejscu), same rozciągają elipsoidę w swoją stronę i chowają się w niej. W ${fmtInt(MASK_REPS)} losowań w Pythonie oznaczonych zostaje średnio ok. ${fmtPct(MASK_RATE, 0)} glitchy zamiast 100%, a w jednym losowaniu wynik mocno skacze. To [[maskowanie]] znane z lekcji 1.6, tym razem w trzech wymiarach. Wyjściem jest środek i kowariancja z danych bez glitchy albo z miar odpornych.`,
    watch: 'Przełącznik „Środek i kowariancja z czystych danych” zapala lampki. Elipsa puchnie w stronę skupiska, gdy liczymy ją ze wszystkich danych.',
    demo: maskDemo,
    fix: { lessonId: '1.6', text: 'odporne miary' },
  },
];
