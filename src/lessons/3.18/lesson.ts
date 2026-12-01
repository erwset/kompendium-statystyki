/**
 * LEKCJA 3.18 „Normalny wielowymiarowy” — która pozycja gracza jest naprawdę nietypowa?
 *
 * Układ plików: model.ts (stałe i rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje), sandbox.ts, traps.ts,
 * tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + trzy niezależne liczby (a, c, e) dla każdej z 400 pozycji. Pozycje, odsetki, przekrój i oznaczenia
 * liczone z tych danych (pamięć podręczna w module); liczby we wzorach — z modelu.
 * Parametry lekcji: korelacja x–z (tylko krok 2) i miejsce kamery (kroki 2–6, „jak w kroku” = własny widok kroku).
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  ALONG,
  ALONG_D3,
  ALONG_Z,
  A_X,
  COV,
  DEFAULT_SEED_X,
  DIM,
  GLITCH,
  GLITCH_D3,
  GLITCH_DEV,
  G_Z,
  K_RULE,
  LEVEL,
  MODEL,
  MU,
  N,
  P_AXIS_INDEP,
  RIGHT_SD,
  P_AXIS_RULE,
  R95_1,
  R95_2,
  R95_3,
  R_XZ,
  SD,
  SLICE_HALF,
  SLICE_X,
  SLICE_Z,
  STREAM_DATA,
  V_ALONG,
  V_FRONT,
  V_OBLIQUE,
  V_SIDE,
  V_TOP,
  Z_A,
  Z_ALONE,
  Z_C,
  axisFlag,
  corrOf,
  corrOfCov,
  covFromLoadings,
  drawLatent,
  floorPositions,
  insideShare,
  loadings,
  momentsOf,
  positions,
  projectedDistance,
  stepNo,
  type Latent,
  type Mat,
  type StepId,
  type View,
} from './model';
import {
  cameraBetween,
  cameraFor,
  buildScene3,
  coverageTable,
  distOf,
  f2,
  floorEllipse,
  odchylen,
  paramTable,
  P95,
  pct1,
  pozycji,
  ruleBox,
  rulesTable,
  term,
  type Scene3,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;
export interface State {
  phase: Phase;
  lat: readonly Latent[];
}

export const PREDICT_CORR = '3.18-p-korelacja';
export const PREDICT_SHADOW = '3.18-p-cien';
export const PREDICT_INSIDE = '3.18-p-elipsoida';
export const PARAM_RHO = 'korelacja';
export const PARAM_VIEW = 'widok';
export const RHO_MAX = 0.95;

const setup = (env: Env): State => ({ phase: 'pytanie', lat: drawLatent(env.rng(STREAM_DATA), N) });
const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── dane pochodne (pamięć podręczna) ─────────────────────────────

const PTS = new WeakMap<readonly Latent[], Map<string, Vec3[]>>();
/** Pozycje (x, y, z) przy korelacji x–z równej rho; pamięć podręczna zachowuje tożsamość tablicy. */
export function cloudPts(lat: readonly Latent[], rho: number): Vec3[] {
  let m = PTS.get(lat);
  if (!m) PTS.set(lat, (m = new Map()));
  const key = rho.toFixed(6);
  let v = m.get(key);
  if (!v) m.set(key, (v = positions(lat, loadings(rho))));
  return v;
}
const FLOOR = new WeakMap<readonly Latent[], Vec3[]>();
function floorPts(lat: readonly Latent[]): Vec3[] {
  let v = FLOOR.get(lat);
  if (!v) FLOOR.set(lat, (v = floorPositions(lat, 1)));
  return v;
}

export interface Derived {
  pts: Vec3[];
  mean: Vec3;
  sd: Vec3;
  corrXZ: number;
  axis: Set<number>;
  far: Set<number>;
  inside2: number;
  slice: Set<number>;
  sliceMean: number;
  sliceSd: number;
}
const DERIVED = new WeakMap<readonly Latent[], Derived>();
/** Wszystko, co z 400 pozycji (przy korelacji z lekcji) czytają kroki: momenty, oznaczenia obu reguł, odsetek w elipsoidzie, przekrój. */
export function derive(lat: readonly Latent[]): Derived {
  let d = DERIVED.get(lat);
  if (d) return d;
  const pts = cloudPts(lat, R_XZ);
  const mom = momentsOf(pts);
  const axis = new Set<number>();
  const far = new Set<number>();
  const slice = new Set<number>();
  let inside2 = 0;
  pts.forEach((p, i) => {
    if (axisFlag(p, MU, SD)) axis.add(i);
    const d2 = MODEL.mahalanobisSquared(p);
    if (d2 > R95_3 * R95_3) far.add(i);
    if (d2 <= K_RULE * K_RULE) inside2++;
    if (Math.abs(p[0] - SLICE_X) <= SLICE_HALF) slice.add(i);
  });
  const zs = [...slice].map((i) => pts[i][2]);
  const sliceMean = zs.reduce((a, b) => a + b, 0) / zs.length;
  const sliceSd = Math.sqrt(zs.reduce((a, b) => a + (b - sliceMean) ** 2, 0) / (zs.length - 1));
  d = { pts, mean: mom.mean, sd: mom.sd, corrXZ: corrOf(pts.map((p) => p[0]), pts.map((p) => p[2])), axis, far, inside2, slice, sliceMean, sliceSd };
  DERIVED.set(lat, d);
  return d;
}

// ───────────────────────────── obraz ─────────────────────────────

const OVERRIDE: Record<string, View> = { przod: V_FRONT, gora: V_TOP, bok: V_SIDE, stol: V_ALONG };

function viewFor(s: State, env: Env): View {
  const o = OVERRIDE[String(env.params[PARAM_VIEW])];
  if (o) return o;
  return s.phase === 'odpowiedz' || s.phase === 'gdzie' ? V_ALONG : V_OBLIQUE;
}

const rhoOf = (s: State, env: Env): number => (s.phase === 'parametry' ? Math.max(-RHO_MAX, Math.min(RHO_MAX, Number(env.params[PARAM_RHO]))) : R_XZ);

/** Zdanie pod sceną: odległość glitcha w rzucie na ekran z danego miejsca. */
export const projCaption = (cov: Mat, v: View): string =>
  `Z tego miejsca rzut glitcha leży ${f2(projectedDistance(cov, GLITCH_DEV, v))} od środka rzutu chmury (granica elipsy ${P95} rzutu: ${f2(R95_2)}).`;

/** Podłoga widziana z góry (pytanie i krok 1): bez wysokości. */
function floorScene(s: State, pts: readonly Vec3[], size: number, caption: string, ellipse: boolean, info: boolean): SceneSpec {
  const e = ellipse ? [floorEllipse('podloga', [MU[0], MU[2]], COV[0][0], COV[0][2], COV[2][2], K_RULE, 'ink')] : [];
  return buildScene3({
    camera: cameraFor(V_TOP),
    cloud: { pts, size, info },
    center: s.phase === 'pytanie' ? null : [MU[0], 0.05, MU[2]],
    floorEll: e,
    caption,
  });
}

export function sceneOf(s: State, env: Env, ov?: { view: View; dist: number }): SceneSpec {
  if (s.phase === 'pytanie') return floorScene(s, [], 0.08, 'Pusta podłoga Warsztatu widziana z góry. Pozycje pojawią się po kliknięciu „Dalej”.', false, false);
  if (s.phase === 'maszyna') {
    return floorScene(s, floorPts(s.lat), 0.08, `Widok z góry: każdy punkt to jedna pozycja głowy. Elipsa obejmuje punkty do ${fmtInt(K_RULE)} odchyleń od środka i stoi pochylona wzdłuż stołu.`, true, true);
  }
  const rho = rhoOf(s, env);
  const cov = s.phase === 'parametry' ? covFromLoadings(loadings(rho)) : COV;
  const d = derive(s.lat);
  const pts = rho === R_XZ ? d.pts : cloudPts(s.lat, rho);
  const view = viewFor(s, env);
  const camera = ov ? cameraFor(ov.view, ov.dist) : cameraFor(view);
  const shown = ov ? ov.view : view;
  const base: Scene3 = { camera, cloud: { pts }, center: MU };
  switch (s.phase) {
    case 'parametry':
      return buildScene3({
        ...base,
        ellipsoids: [{ key: 'e2', center: MU, cov, radius: K_RULE, color: 'ink' }],
        overlays: [paramTable(cov)],
        caption: `Niebieskie kulki: ${pozycji(N)} głowy. Trzy elipsy to elipsoida rozrzutu o promieniu ${fmtInt(K_RULE)} odchyleń. Korelacja x–z: ${f2(rho)}.`,
      });
    case 'cienie':
      return buildScene3({
        ...base,
        cloud: { pts, hot: d.slice, hotTag: 'przekroj' },
        shadow: 0.9,
        bells: { mean: MU, sd: SD },
        slice: { x: SLICE_X, zMean: MU[2] + R_XZ * (SD[2] / SD[0]) * (SLICE_X - MU[0]), zSd: SD[2] * Math.sqrt(1 - R_XZ * R_XZ) },
        caption: `Szare punkty na ścianach i podłodze to cienie chmury, a krzywe wzdłuż krawędzi — jej rozkłady brzegowe. Pomarańczowe: pozycje z przekroju przy x = ${fmtNum(SLICE_X, 1)} m.`,
      });
    case 'odleglosc':
      return buildScene3({
        ...base,
        ellipsoids: [{ key: 'e2', center: MU, cov, radius: K_RULE, color: 'ink' }, { key: 'e95', center: MU, cov, radius: R95_3, color: 'accent' }],
        glitch: GLITCH,
        overlays: [coverageTable()],
        caption: `Wewnętrzna elipsoida: ${odchylen(K_RULE)} od środka. Zewnętrzna: granica ${P95} (${f2(R95_3)}). Pomarańczowa kulka z lampką to glitch.`,
      });
    default: {
      const last = s.phase === 'gdzie';
      const k = d.axis.size;
      const k2 = d.far.size;
      return buildScene3({
        ...base,
        cloud: { pts, hot: d.axis },
        ellipsoids: [{ key: 'e95', center: MU, cov, radius: R95_3, color: 'accent' }],
        rule: ruleBox(MU, SD),
        glitch: GLITCH,
        along: ALONG,
        overlays: last
          ? undefined
          : [
              rulesTable({
                glitchAxis: axisFlag(GLITCH, MU, SD),
                glitchDist: GLITCH_D3 > R95_3,
                alongAxis: axisFlag(ALONG, MU, SD),
                alongDist: ALONG_D3 > R95_3,
                ordAxis: `${fmtInt(k)} z ${fmtInt(N)}`,
                ordDist: `${fmtInt(k2)} z ${fmtInt(N)}`,
              }),
            ],
        caption: last
          ? `Jedna chmura, jedna elipsoida. ${projCaption(cov, shown)}`
          : `Przerywane pudełko: reguła osi. Elipsoida: granica ${P95}. Pomarańczowe pozycje: zwykłe, oznaczone regułą osi. ${projCaption(cov, shown)}`,
      });
    }
  }
}

const view = (s: State, env: Env): SceneSpec => sceneOf(s, env);

// ───────────────────────────── predykcje ─────────────────────────────

const OPT_CORR = [
  { id: 'r0', v: 0 },
  { id: 'r04', v: Z_A },
  { id: 'r08', v: R_XZ },
  { id: 'r1', v: 1 },
];
export const CORR_RIGHT = 'r08';
export const CORR_WRONG = 'r04';

const predictCorr: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CORR,
  title: 'korelacja x i z',
  prompt: `Pozycję głowy przy stole losuje taka maszyna. Każdy gracz dostaje dwie niezależne liczby a i c z dzwonu ([[rozkład normalny|rozkładu normalnego]]) o średniej 0 i odchyleniu 1. Wtedy x = ${fmtNum(MU[0])} + ${fmtNum(A_X)} × a oraz z = ${fmtNum(MU[2])} + ${fmtNum(Z_A)} × a + ${fmtNum(Z_C)} × c (w metrach). Liczba a wpływa na oba wyniki naraz, liczba c tylko na z. **Jaka będzie [[korelacja]] x i z?**`,
  input: { type: 'choice', options: OPT_CORR.map((o) => ({ id: o.id, text: fmtNum(o.v) })) },
  hints: [
    'Korelacja jest tym większa, im większą część rozrzutu obu współrzędnych robi wspólna liczba a.',
    `Wspólna część to ${fmtNum(A_X)} × ${fmtNum(Z_A)}. Rozrzut z składa się z dwóch niezależnych kawałków (${fmtNum(Z_A)} od a i ${fmtNum(Z_C)} od c), więc łączą się jak boki trójkąta prostokątnego: odchylenie z to pierwiastek z sumy ich kwadratów.`,
    `odchylenie z = √(${fmtNum(Z_A)} × ${fmtNum(Z_A)} + ${fmtNum(Z_C)} × ${fmtNum(Z_C)}) = √${f2(Z_A * Z_A + Z_C * Z_C)} = ${fmtNum(SD[2])}; korelacja = ${f2(A_X * Z_A)} / (${fmtNum(SD[0])} × ${fmtNum(SD[2])}) = ${f2(A_X * Z_A)} / ${f2(SD[0] * SD[2])} = ${fmtNum(R_XZ)}.`,
  ],
  explanation: `Korelacja to wspólna część rozrzutu podzielona przez iloczyn odchyleń: ${f2(A_X * Z_A)} / (${fmtNum(SD[0])} × ${fmtNum(SD[2])}) = ${fmtNum(R_XZ)}. Mnożnik ${fmtNum(Z_A)} sam nie jest korelacją.`,
  reveal: (answer, state) => {
    const r = derive((state as State).lat).corrXZ;
    const ok = answer === CORR_RIGHT;
    const comment =
      answer === CORR_RIGHT
        ? `Tak. Wspólna część (${f2(A_X * Z_A)}) dzielona przez oba odchylenia (${fmtNum(SD[0])} i ${fmtNum(SD[2])}) daje ${fmtNum(R_XZ)}.`
        : answer === CORR_WRONG
          ? `Mnożnik ${fmtNum(Z_A)} to tylko wspólna część rozrzutu z. Korelację dostaje się, dzieląc wspólną część (${fmtNum(A_X)} × ${fmtNum(Z_A)}) przez oba odchylenia (${fmtNum(SD[0])} i ${fmtNum(SD[2])}).`
          : answer === 'r1'
            ? 'Korelacja 1 byłaby, gdyby z zależało tylko od a. Tu dochodzi jeszcze niezależne c, które rozsypuje punkty wokół pochyłej prostej.'
            : 'Korelacja 0 byłaby bez wspólnej liczby a. Tu a wpływa na oba wyniki, więc x i z rosną razem.';
    return { truthText: `${fmtNum(R_XZ)} (w tym losowaniu z ${pozycji(N)} wyszło ${f2(r)})`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: CORR_RIGHT, wrong: CORR_WRONG },
};

export const SHADOW_RIGHT = 'bez';
const predictShadow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SHADOW,
  title: 'cień po zmianie korelacji',
  prompt: `Rzucamy cień chmury na tylną ścianę Warsztatu: na ścianie widać tylko x i y, a z znika. Zmieniam korelację x–z z ${fmtNum(R_XZ)} na 0, a odchylenia zostają (x ${fmtNum(SD[0])} m, z ${fmtNum(SD[2])} m). **Czy cień chmury na tylnej ścianie zmieni szerokość?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'wezszy', text: 'będzie węższy' },
      { id: 'bez', text: 'bez zmian' },
      { id: 'szerszy', text: 'będzie szerszy' },
    ],
  },
  hints: [
    'Szerokość cienia na tylnej ścianie to rozrzut jednej współrzędnej. Zastanów się, od czego on zależy.',
    'Zmiana korelacji x–z zmienia związek x z z. Czy zmienia to, jak bardzo rozrzucone jest samo x?',
    `Odchylenie x to ${fmtNum(SD[0])} m niezależnie od korelacji z z, więc cień ma tę samą szerokość: rozkład brzegowy zależy tylko od odchylenia i środka.`,
  ],
  explanation: 'Cień na ścianie to rozkład brzegowy jednej współrzędnej. Zależy tylko od jej środka i odchylenia, więc korelacja z inną osią go nie zmienia.',
  reveal: (answer, state) => {
    const lat = (state as State).lat;
    const sd = (L: number): number => momentsOf(positions(lat, loadings(L))).sd[0];
    const ok = answer === SHADOW_RIGHT;
    return {
      truthText: `bez zmian (w tym losowaniu odchylenie x: ${f2(sd(R_XZ))} m przy korelacji ${fmtNum(R_XZ)} i ${f2(sd(0))} m przy 0)`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? 'Tak: cień zależy tylko od odchylenia x. Korelacja zmienia pochylenie chmury, nie jej cień na ścianie.'
        : answer === 'wezszy'
          ? 'Kusi, bo chmura bez pochylenia wygląda na „bardziej zebraną”. Ale pochylenie nie zmienia rozrzutu x, a tylko to widać na tylnej ścianie.'
          : 'Chmura po zmianie nie rośnie wzdłuż x: jej odchylenie x zostaje to samo, więc cień nie jest szerszy.',
    };
  },
  samples: { correct: SHADOW_RIGHT, wrong: 'wezszy' },
};

/** „Trafione” w granicach odczytu suwaka (2,5 pkt proc.); nazwana pomyłka (95% z jednego wymiaru) nigdy nie jest „blisko”. */
export function insideVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = insideShare(3) * 100;
  const d = Math.abs(g - truth);
  if (d <= 2.5) return 'trafione';
  if (Math.abs(g - insideShare(1) * 100) <= 5) return 'daleko';
  return d <= 8 ? 'blisko' : 'daleko';
}

const predictInside: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_INSIDE,
  title: 'ile chmury w elipsoidzie',
  prompt: `Na scenie jest elipsoida rozrzutu o promieniu ${fmtInt(K_RULE)} odchyleń: jej brzeg leży ${odchylen(K_RULE)} od środka chmury. **Jaki odsetek pozycji leży wewnątrz tej elipsoidy w trzech wymiarach?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtNum(v, 0)}%` },
  hints: [
    `W jednym wymiarze przedział do ${fmtInt(K_RULE)} odchyleń od środka w obie strony obejmuje ${fmtPct(insideShare(1), 1)}. Zastanów się, co się dzieje z odsetkiem po dołożeniu osi.`,
    `W dwóch wymiarach to ${fmtPct(insideShare(2), 1)}. Każda dodatkowa oś zabiera kolejny kawałek chmury poza elipsoidę.`,
    `Kwadrat odległości od środka ma rozkład chi-kwadrat o ${fmtInt(DIM)} stopniach swobody. Szansa, że jest ≤ ${fmtInt(K_RULE * K_RULE)} (czyli odległość ≤ ${fmtInt(K_RULE)}), to ${fmtPct(insideShare(3), 1)}.`,
  ],
  explanation: `W trzech wymiarach elipsoida ${fmtInt(K_RULE)} odchyleń obejmuje ${fmtPct(insideShare(3), 1)} chmury (w jednym wymiarze ${fmtPct(insideShare(1), 1)}, w dwóch ${fmtPct(insideShare(2), 1)}).`,
  reveal: (answer, state) => {
    const d = derive((state as State).lat);
    const g = Number(answer);
    const verdict = insideVerdict(g);
    const comment =
      verdict === 'trafione'
        ? 'Dobre oko: z każdą osią odsetek spada.'
        : Math.abs(g - insideShare(1) * 100) <= 5
          ? `To odsetek z jednego wymiaru. Tu osie są trzy, więc ten sam promień obejmuje mniej: ${fmtPct(insideShare(3), 1)}.`
          : `Odsetek spada z każdą osią: ${fmtPct(insideShare(1), 1)} w jednym wymiarze, ${fmtPct(insideShare(2), 1)} w dwóch i ${fmtPct(insideShare(3), 1)} w trzech.`;
    return { truthText: `${fmtPct(insideShare(3), 1)} (wzór); w tym losowaniu ${fmtInt(d.inside2)} z ${fmtInt(N)}, czyli ${pct1(d.inside2 / N)} (typowy rozrzut częstości: ok. ${fmtNum(RIGHT_SD * 100, 1)} punktu procentowego)`, verdict, comment };
  },
  samples: { correct: Math.round(insideShare(3) * 100), wrong: 95 },
};

// ───────────────────────────── wzory ─────────────────────────────

const t1 = (label: string, x: number, tag?: string): ReturnType<typeof term> => term(label, x, fmtNum(x), tag);

export function mechanismFormulas(): LiveFormula[] {
  const common = A_X * Z_A;
  const varZ = Z_A * Z_A + Z_C * Z_C;
  return [
    { result: term('wspólna część', common, f2(common)), expr: [t1('wpływ a na x', A_X), '×', t1('wpływ a na z', Z_A)], note: 'Wspólna część to w istocie [[kowariancja]] x i z.' },
    {
      result: term('wariancja z', varZ, f2(varZ)),
      expr: [t1('wpływ a na z', Z_A), '×', t1('wpływ a na z', Z_A), '+', t1('wpływ c na z', Z_C), '×', t1('wpływ c na z', Z_C)],
      note: `Odchylenie z to pierwiastek z wariancji: √${f2(varZ)} = ${fmtNum(SD[2])} m.`,
    },
    { result: term('korelacja x i z', R_XZ, fmtNum(R_XZ)), expr: [term('wspólna część', common, f2(common)), '/', '(', t1('odchylenie x', SD[0]), '×', t1('odchylenie z', SD[2]), ')'] },
  ];
}

export function sliceFormulas(): LiveFormula[] {
  const ratio = SD[2] / SD[0];
  const dx = SLICE_X - MU[0];
  const mean = MU[2] + R_XZ * ratio * dx;
  const root = Math.sqrt(1 - R_XZ * R_XZ);
  return [
    {
      result: term(`średnia z przy x = ${fmtNum(SLICE_X, 1)}`, mean, fmtNum(mean, 2), 'przekroj'),
      expr: [t1('średnia z', MU[2]), '+', t1('korelacja', R_XZ), '×', '(', t1('odchylenie z', SD[2]), '/', t1('odchylenie x', SD[0]), ')', '×', '(', term('x', SLICE_X, fmtNum(SLICE_X, 1)), '−', t1('średnia x', MU[0]), ')'],
      note: `Iloraz odchyleń to ${fmtNum(SD[2])} / ${fmtNum(SD[0])} = ${fmtNum(ratio, 3)}, a x − średnia x to ${fmtNum(dx, 2)} m.`,
    },
    {
      result: term('odchylenie z w przekroju', SD[2] * root, fmtNum(SD[2] * root, 2), 'przekroj'),
      expr: [t1('odchylenie z', SD[2]), '×', '√', '(', '1', '−', t1('korelacja', R_XZ), '×', t1('korelacja', R_XZ), ')'],
      note: `Pod pierwiastkiem: 1 − ${fmtNum(R_XZ)} × ${fmtNum(R_XZ)} = ${f2(1 - R_XZ * R_XZ)}; √${f2(1 - R_XZ * R_XZ)} = ${fmtNum(root, 2)}.`,
    },
  ];
}

/** Wzór dwuwymiarowy dla glitcha na podłodze: licznik, dzielnik, kwadrat odległości i odległość. */
export function distanceFormulas(): LiveFormula[] {
  const [zx, , zz] = G_Z;
  const mid = 2 * R_XZ * zx * zz;
  const numer = zx * zx - mid + zz * zz;
  const denom = 1 - R_XZ * R_XZ;
  const sq = numer / denom;
  return [
    {
      result: term('licznik', numer, fmtNum(numer, 2)),
      expr: [term('wynik z x do kwadratu', zx * zx, fmtNum(zx * zx, 2)), '−', term('2 × korelacja × wynik z x × wynik z z', mid, fmtNum(mid, 2)), '+', term('wynik z z do kwadratu', zz * zz, fmtNum(zz * zz, 2))],
      note: 'Minus razy minus daje plus: pochyłość chmury powiększa odległość punktu leżącego w poprzek pasma.',
    },
    { result: term('kwadrat odległości', sq, fmtNum(sq, 2), 'glitch'), expr: [term('licznik', numer, fmtNum(numer, 2)), '/', '(', '1', '−', t1('korelacja', R_XZ), '×', t1('korelacja', R_XZ), ')'] },
    { result: term('odległość Mahalanobisa (podłoga)', Math.sqrt(sq), f2(Math.sqrt(sq)), 'glitch'), expr: ['√', term('kwadrat odległości', sq, fmtNum(sq, 2))] },
    {
      result: term(`granica ${P95} (${DIM} wymiary)`, R95_3, f2(R95_3)),
      expr: ['√', term(`kwantyl ${P95} rozkładu chi-kwadrat o ${fmtInt(DIM)} stopniach swobody`, R95_3 * R95_3, fmtNum(R95_3 * R95_3, 2))],
      note: `[[kwantyl]] to wartość, poniżej której leży ${P95} rozkładu; w jednym wymiarze analogiczna granica to ${f2(R95_1)}, w dwóch ${f2(R95_2)}.`,
    },
  ];
}

export function answerFormulas(s: State): LiveFormula[] {
  const d = derive(s.lat);
  return [
    { result: term('odsetek oznaczonych regułą osi', d.axis.size / N, pct1(d.axis.size / N), 'oznaczone'), expr: [term('oznaczone zwykłe pozycje', d.axis.size, fmtInt(d.axis.size), 'oznaczone'), '/', term('wszystkie pozycje', N, fmtInt(N))] },
    {
      result: term(`odległość Mahalanobisa glitcha (${DIM} osie)`, GLITCH_D3, f2(GLITCH_D3), 'glitch'),
      expr: ['√', term(`kwadrat odległości (${DIM} osie)`, GLITCH_D3 ** 2, fmtNum(GLITCH_D3 ** 2, 2))],
      note: `Dochodzi wysokość y, więc kwadrat odległości rośnie z ${fmtNum(distanceFormulas()[1].result.value, 1)} (podłoga) do ${fmtNum(GLITCH_D3 ** 2, 2)}.`,
    },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const cr = (c: Mat, i: number, j: number): string => f2(corrOfCov(c, i, j));
const deg = (v: View): string => `${fmtInt(v.az)}°`;

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: wspólny składnik robi pochylenie',
    predict: predictCorr,
    what: (s) =>
      `Dla każdej z ${pozycji(N)} losujemy dwie niezależne liczby a i c i stawiamy punkt na podłodze Warsztatu, patrząc z góry. Najpierw tak: x = ${fmtNum(MU[0])} + ${fmtNum(A_X)} × a oraz z = ${fmtNum(MU[2])} + ${fmtNum(Z_ALONE)} × c. Chmura to elipsa ułożona wzdłuż osi. Potem z „pożycza” część liczby a od x: z = ${fmtNum(MU[2])} + ${fmtNum(Z_A)} × a + ${fmtNum(Z_C)} × c. Chmura się pochyla. Tak powstaje [[rozkład normalny wielowymiarowy]] (multivariate normal distribution): kilka wielkości, z których każda jest zwykłym dzwonem, a razem tworzą chmurę powiązaną korelacjami. W tym losowaniu korelacja x i z wynosi ${f2(derive(s.lat).corrXZ)}, a naprawdę ${fmtNum(R_XZ)}.`,
    why: `Pochylenie chmury to po prostu wspólny wpływ: tu kierunek stołu steruje obiema współrzędnymi naraz. W kroku ${krok('parametry')} zbierzemy liczby, które taką chmurę opisują.`,
    formulas: () => mechanismFormulas(),
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: {
      duration: 3,
      lead: 'Każda pozycja dostaje swoje a i c. Patrzymy z góry, jak układają się punkty najpierw bez wspólnej liczby, potem z nią.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const g = ease(phase(t, 0, 0.35));
        const tilt = phase(t, 0.55, 0.95);
        const pts = floorPositions(next.lat, tilt).map((p): Vec3 => [MU[0] + (p[0] - MU[0]) * g, 0, MU[2] + (p[2] - MU[2]) * g]);
        return floorScene(next, pts, 0.08, t < 0.55 ? `Najpierw z zależy tylko od c: elipsa stoi wzdłuż osi.` : `Teraz z pożycza część a od x: chmura się pochyla.`, false, false);
      },
    },
  },
  {
    id: 'parametry',
    title: 'Parametry: środek, odchylenia, korelacje',
    controls: [PARAM_RHO, PARAM_VIEW],
    what: (_s, env) => {
      const cov = covFromLoadings(loadings(rhoOf({ phase: 'parametry', lat: [] }, env)));
      return `Chmura unosi się z podłogi na wysokość głowy: dochodzi współrzędna y z własnym wspólnym składnikiem. Całą chmurę opisuje ${fmtInt(9)} liczb: [[środek ciężkości]] (trzy liczby), odchylenia (trzy) i korelacje (trzy). Odchylenia i korelacje składają się na [[macierz kowariancji]]. Przy tym ustawieniu suwaka korelacje wynoszą: x–z ${cr(cov, 0, 2)}, x–y ${cr(cov, 0, 1)}, y–z ${cr(cov, 1, 2)}. Przesuń suwak: [[elipsoida rozrzutu]] obraca się i spłaszcza, a przy korelacji x–z równej 0 jej rzut na podłogę stoi wzdłuż osi.`;
    },
    why: `${fmtInt(9)} liczb wystarcza do narysowania całej chmury i jej elipsoidy. Następny krok pokazuje, co z nich wynika dla pojedynczej współrzędnej.`,
    formulas: (_s, env) => {
      const rho = Math.max(-RHO_MAX, Math.min(RHO_MAX, Number(env.params[PARAM_RHO])));
      const cov = SD[0] * SD[2] * rho;
      return [{ result: term('kowariancja x–z', cov, f2(cov)), expr: [term('korelacja', rho, f2(rho)), '×', t1('odchylenie x', SD[0]), '×', t1('odchylenie z', SD[2])] }];
    },
    apply: (s) => ({ ...s, phase: 'parametry' }),
    animate: {
      duration: 2,
      lead: 'Chmura unosi się z podłogi na wysokość głowy, a kamera przechodzi do widoku z ukosa.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const g = ease(t);
        const to = cloudPts(next.lat, rhoOf(next, env));
        const from = floorPts(next.lat);
        const pts = to.map((p, i): Vec3 => [lerp(from[i][0], p[0], g), lerp(0.05, p[1], g), lerp(from[i][2], p[2], g)]);
        return buildScene3({ camera: cameraBetween(V_TOP, V_OBLIQUE, g), cloud: { pts, info: false }, center: [MU[0], lerp(0.05, MU[1], g), MU[2]], caption: 'Chmura unosi się na wysokość głowy.' });
      },
    },
  },
  {
    id: 'cienie',
    title: 'Cienie i przekroje',
    predict: predictShadow,
    controls: [PARAM_VIEW],
    what: (s) => {
      const d = derive(s.lat);
      return `Rzucamy cień chmury na trzy ściany Warsztatu: tylną (x i y), boczną (y i z) oraz podłogę (x i z). Cień na każdej ścianie to zwykły dzwon, czyli [[rozkład brzegowy]] jednej współrzędnej; krzywe wzdłuż krawędzi pokazują te dzwony. Zmiana korelacji x–z z ${fmtNum(R_XZ)} na 0 nie ruszyłaby cienia na tylnej ścianie: jego szerokość zależy tylko od odchylenia x (w tym losowaniu ${f2(d.sd[0])} m, naprawdę ${fmtNum(SD[0])} m). Potem tniemy chmurę płaszczyzną przy x = ${fmtNum(SLICE_X, 1)} m, czyli ${odchylen(SLICE_Z)} nad średnią x. Pomarańczowe pozycje (w tym losowaniu ${fmtInt(d.slice.size)}) to przekrój: [[rozkład warunkowy]] z przy tym x. Jego środek ([[średnia warunkowa]]) leży przy ${fmtNum(sliceFormulas()[0].result.value, 1)} m, a rozrzut zmalał z ${fmtNum(SD[2])} do ${fmtNum(sliceFormulas()[1].result.value, 1)} m. W tych pozycjach z ma w tym losowaniu średnią ${f2(d.sliceMean)} m i odchylenie ${f2(d.sliceSd)} m.`;
    },
    why: `Znając jedną współrzędną, wiemy więcej o drugiej, i tym więcej, im mocniejsza korelacja (zapowiedź regresji, lekcja 9.1). Same cienie dają tylko rozkłady brzegowe i o pochyleniu chmury nic nie mówią, dlatego w kroku ${krok('odleglosc')} liczymy odległość wzdłuż chmury.`,
    formulas: () => sliceFormulas(),
    apply: (s) => ({ ...s, phase: 'cienie' }),
  },
  {
    id: 'odleglosc',
    title: 'Odległość liczona wzdłuż pochylenia',
    predict: predictInside,
    controls: [PARAM_VIEW],
    what: (s) => {
      const d = derive(s.lat);
      const sq = distanceFormulas()[1].result.value;
      const paren = (text: string, v: number): string => (v < 0 ? `(${text})` : text);
      return `Mierzymy, jak daleko punkt leży od środka chmury nie w metrach, ale wzdłuż jej pochylenia. To [[odległość Mahalanobisa]] (Mahalanobis distance): ile „elipsoid 1 odchylenia” dzieli punkt od środka. Dwuwymiarowo, na podłodze, kwadrat odległości = (wynik z x² − 2 × korelacja × wynik z x × wynik z z + wynik z z²) / (1 − korelacja²), gdzie [[wynik z]] to odchylenie od średniej w odchyleniach standardowych. Glitch leży na podłodze w punkcie o wynikach z: x = ${fmtSigned1(G_Z[0])}, z = ${fmtSigned1(G_Z[2])}. Licznik: ${fmtNum(G_Z[0] ** 2, 2)} − ${paren(fmtNum(2 * R_XZ * G_Z[0] * G_Z[2], 2), 2 * R_XZ * G_Z[0] * G_Z[2])} + ${fmtNum(G_Z[2] ** 2, 2)} = ${fmtNum(distanceFormulas()[0].result.value, 2)}. Kwadrat odległości: ${fmtNum(distanceFormulas()[0].result.value, 2)} / ${f2(1 - R_XZ * R_XZ)} = ${fmtNum(sq, 2)}, czyli odległość ${f2(Math.sqrt(sq))}. W trzech wymiarach kwadrat odległości ma [[rozkład chi-kwadrat]] o ${fmtInt(DIM)} [[stopnie swobody|stopniach swobody]], więc elipsoida ${fmtInt(K_RULE)} odchyleń obejmuje ${fmtPct(insideShare(3), 1)} chmury (w tym losowaniu ${fmtInt(d.inside2)} z ${fmtInt(N)}, czyli ${pct1(d.inside2 / N)}; to dane losowe, a typowy rozrzut częstości przy ${pozycji(N)} to ok. ${fmtNum(RIGHT_SD * 100, 1)} punktu procentowego), a granica ${P95} leży ${f2(R95_3)} od środka (w dwóch wymiarach ${f2(R95_2)}, w jednym ${f2(R95_1)}).`;
    },
    why: `Im więcej wymiarów, tym więcej zwykłych punktów leży „daleko”: ten sam promień ${fmtInt(K_RULE)} obejmuje coraz mniejszą część chmury. Dlatego granicę bierzemy z rozkładu chi-kwadrat o właściwej liczbie stopni swobody, a nie z samych odchyleń.`,
    formulas: () => distanceFormulas(),
    apply: (s) => ({ ...s, phase: 'odleglosc' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    controls: [PARAM_VIEW],
    what: (s) => {
      const d = derive(s.lat);
      return `Przykładamy dwie reguły. Reguła osi (którakolwiek współrzędna dalej niż ${odchylen(K_RULE)} od środka) oznacza w tym losowaniu ${fmtInt(d.axis.size)} z ${fmtInt(N)} zwykłych pozycji (${pct1(d.axis.size / N)}; naprawdę ${pct1(P_AXIS_RULE)}, a przy niezależnych osiach byłoby ${pct1(P_AXIS_INDEP)}). Glitcha nie oznacza: jego wyniki z to ${fmtSigned1(G_Z[0])}; ${fmtNum(G_Z[1])}; ${fmtSigned1(G_Z[2])}. Reguła odległości (odległość Mahalanobisa > ${f2(R95_3)}) daje glitchowi ${f2(GLITCH_D3)}, więc go oznacza, a zwykłych pozycji oznacza w tym losowaniu ${fmtInt(d.far.size)} z ${fmtInt(N)} (naprawdę ${fmtPct(1 - LEVEL, 0)}). Kamera obraca się wokół chmury. Rzut to to, co widać na ekranie: dwie współrzędne zamiast trzech. Z przodu glitch siedzi w środku chmury (odległość w rzucie ${f2(projectedDistance(COV, GLITCH_DEV, V_FRONT))}), a po obrocie o ${deg(V_ALONG)}, czyli wzdłuż stołu, wychodzi daleko poza pasmo (${f2(projectedDistance(COV, GLITCH_DEV, V_ALONG))}). Punkt wzdłuż stołu (wyniki z: ${fmtSigned1(ALONG_Z[0])}; ${fmtNum(ALONG_Z[1])}; ${fmtSigned1(ALONG_Z[2])}) reguła osi oznacza, a odległość Mahalanobisa ${f2(ALONG_D3)} < ${f2(R95_3)} go przepuszcza. Słusznie: tam gracze stoją.`;
    },
    why: 'Nietypowość w chmurze mierzy się względem jej kształtu, nie osi. Reguła osi myli się w obie strony: oznacza zwykłe pozycje na rogach pudełka i przepuszcza glitch ukryty w poprzek pasma.',
    formulas: (s) => answerFormulas(s),
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
    animate: {
      duration: 4,
      lead: 'Obracamy kamerę wokół chmury i patrzymy na ten sam punkt z różnych stron.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const a = ease(phase(t, 0, 0.25));
        const b = ease(phase(t, 0.5, 1));
        const v: View = t < 0.5 ? { az: lerp(V_OBLIQUE.az, V_FRONT.az, a), el: lerp(V_OBLIQUE.el, V_FRONT.el, a) } : { az: lerp(V_FRONT.az, V_ALONG.az, b), el: 0 };
        const dist = t < 0.5 ? lerp(distOf(V_OBLIQUE), distOf(V_FRONT), a) : distOf(V_ALONG);
        return sceneOf(next, env, { view: v, dist });
      },
    },
  },
  {
    id: 'gdzie',
    title: 'Gdzie jeszcze i pokrewne',
    controls: [PARAM_VIEW],
    what: 'Telemetria zna wiele takich chmur: pozycje graczy przy stanowiskach, błędy pozycjonowania czujnika w trzech osiach, para „czas klatki i liczba obiektów”, kierunki ruchu rozłożone na składowe. Rozpoznasz je po tym, że każdy rzut wygląda jak dzwon, a cała chmura jak pojedyncza, może pochylona, elipsoida. Dwa skupiska to już [[mieszanka]] (lekcja 3.17), a pierścień czy ściana to kształt nienormalny.',
    why: 'Zamykamy kartę: nietypowość zawsze mierzymy względem kształtu chmury. Pokrewne lekcje: rozkład normalny (3.9: każdy rzut), chi-kwadrat (3.16: kwadrat odległości), elipsoida rozrzutu i woksele (1.15: kształt chmury), rozkład warunkowy (2.13: przekrój), regresja (9.1: linia średnich przekrojów) i porównanie dwóch chmur (8.H).',
    apply: (s) => ({ ...s, phase: 'gdzie' }),
  },
];

/** Liczba z jednym miejscem po przecinku i wyraźnym znakiem: „+1,5”, „−1,5”. */
function fmtSigned1(x: number): string {
  const t = fmtNum(x, 1);
  return x > 0 ? `+${t}` : t;
}

const lesson: Lesson<State> = {
  id: '3.18',
  title: 'Która pozycja gracza jest naprawdę nietypowa?',
  part: 3,
  level: 'pogłębienie',
  requires: ['3.9', '1.10'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Przy długim stole w Warsztacie zapisujemy pozycję głowy gracza co sekundę, czyli trzy współrzędne: x (w poprzek Warsztatu), y (wysokość) i z (wzdłuż Warsztatu). Stół biegnie po skosie, więc chmura pozycji jest pochylona. Chcemy automatycznie oznaczać „glitche”: pozycje, w których kamera gracza wpadła tam, gdzie nikt nie stoi. Reguła z raportu mówi: „nietypowa, gdy którakolwiek współrzędna leży dalej niż ${odchylen(K_RULE)} od średniej”. Ile zwykłych pozycji oznaczy ta reguła i czy złapie pozycję, która na każdej osi osobno wygląda zwyczajnie?`,
  params: [
    { id: PARAM_RHO, label: 'Korelacja x–z', help: `Działa w kroku ${krok('parametry')}: chmura się obraca i spłaszcza.`, kind: 'slider', default: R_XZ, min: -RHO_MAX, max: RHO_MAX, step: 0.05, format: (v) => fmtFixed(v, 2) },
    {
      id: PARAM_VIEW,
      label: 'Widok',
      help: '„Jak w kroku” to własny widok kroku. Obracać można też myszą.',
      kind: 'choice',
      default: 'auto',
      options: [
        { value: 'auto', label: 'jak w kroku' },
        { value: 'przod', label: 'z przodu' },
        { value: 'gora', label: 'z góry' },
        { value: 'bok', label: 'z boku' },
        { value: 'stol', label: 'wzdłuż stołu' },
      ],
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
