/**
 * Zadania lekcji 3.18: przekrój (liczbowe), odległość Mahalanobisa w 2D (liczbowe), kąt widoku (manipulacja 3D)
 * i dobór rozkładu do opisu (dobierz-metodę).
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Demo, Env, ManipulationTask, MethodTask, NumericTask, Task, Vec3 } from '../../engine/types';
import {
  ANGLE_HI,
  ANGLE_LO,
  ANGLE_MAX,
  COV,
  GLITCH,
  GLITCH_D3,
  GLITCH_DEV,
  K_RULE,
  MU,
  N,
  R95_2,
  R_XZ,
  SD,
  STREAM_DATA,
  stepNo,
  V_ALONG,
  V_FRONT,
  V_SIDE,
  drawLatent,
  loadings,
  positions,
  projectedDistance,
} from './model';
import { P95, buildScene3, cameraFor, f2, flatScene } from './scene';

const cloud = (env: Env): { pts: Vec3[] } => ({ pts: positions(drawLatent(env.rng(STREAM_DATA), N), loadings()) });

// ───────────────────────────── zadanie 1: przekrój ─────────────────────────────

export const DX1 = 1.2;
const RATIO = SD[2] / SD[0];
const SLOPE = R_XZ * RATIO;

const z1Demo: Demo<{ pts: Vec3[] }> = {
  params: [],
  init: cloud,
  view: (d) =>
    flatScene({
      cx: MU[0],
      cz: MU[2],
      viewHeight: 5.2,
      viewWidth: 8,
      pts: d.pts,
      size: 0.06,
      lines: [
        { key: 'sr', a: [MU[0], MU[2] - 1.9], b: [MU[0], MU[2] + 1.9], color: 'muted', dashed: true },
        { key: 'dx', a: [MU[0] + DX1, MU[2] - 1.9], b: [MU[0] + DX1, MU[2] + 1.9], color: 'accent', width: 3 },
      ],
      marks: [{ key: 'etykieta', at: [MU[0] + DX1, MU[2] - 1.9], color: 'accent', size: 0.01, label: `x: średnia + ${fmtNum(DX1)} m`, anchor: 'bottom' }],
      scale: { at: [MU[0] - 3.7, MU[2] + 2.1] },
      caption: 'Widok z góry. Linia przerywana: średnia x. Pełna linia: miejsce, w którym stoi gracz w osi x.',
    }),
};

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.18-z1',
  title: 'Przesunięcie z po przesunięciu x',
  unit: 'm',
  prompt: `Gracz stoi ${fmtNum(DX1)} m dalej w osi x niż średnio. Korelacja x–z wynosi ${fmtNum(R_XZ)}, odchylenie x ${fmtNum(SD[0])} m, odchylenie z ${fmtNum(SD[2])} m. O ile metrów średnio jest przesunięta jego współrzędna z?`,
  answer: SLOPE * DX1,
  tolerance: 0.02,
  answerText: `${fmtNum(SLOPE * DX1)} m`,
  mistakes: [
    { value: R_XZ * DX1, tolerance: 0.02, message: 'To korelacja razy przesunięcie x. Brakuje przeliczenia na jednostki z: z ma inny rozrzut niż x, więc trzeba jeszcze pomnożyć przez iloraz odchyleń (z / x).' },
    { value: RATIO * DX1, tolerance: 0.02, message: 'To przesunięcie przeliczone na jednostki z, ale bez korelacji. Bez niej zakładasz, że z idzie za x w całości, a przy korelacji poniżej 1 idzie tylko częściowo.' },
    { value: DX1, tolerance: 0.02, message: 'To przepisane przesunięcie x. Z ma inny rozrzut niż x i tylko częściowo idzie za x.' },
  ],
  hints: [
    `Zajrzyj do kroku ${stepNo('cienie')}: tam jest wzór na średnią z przy ustalonym x.`,
    `korelacja × odchylenie z / odchylenie x = ${fmtNum(R_XZ)} × ${fmtNum(SD[2])} / ${fmtNum(SD[0])} = ${fmtNum(SLOPE)}: tyle metrów z przypada na metr x.`,
    `przesunięcie z = ${fmtNum(SLOPE)} × ${fmtNum(DX1)} = ${fmtNum(SLOPE * DX1)} m`,
  ],
  solution: [
    'przesunięcie z = korelacja × odchylenie z / odchylenie x × przesunięcie x',
    `przesunięcie z = ${fmtNum(R_XZ)} × ${fmtNum(SD[2])} / ${fmtNum(SD[0])} × ${fmtNum(DX1)} = ${fmtNum(SLOPE)} × ${fmtNum(DX1)} = ${fmtNum(SLOPE * DX1)} m`,
  ],
  explanation: `Przy korelacji ${fmtNum(R_XZ)} współrzędna z idzie za x tylko częściowo: o ${fmtNum(SLOPE)} m na każdy metr x, bo odchylenie z jest mniejsze niż x. To linia średnich przekrojów, zapowiedź regresji.`,
  demo: z1Demo,
  samples: { correct: fmtNum(SLOPE * DX1), wrong: fmtNum(DX1) },
};

// ───────────────────────────── zadanie 2: odległość Mahalanobisa w 2D ─────────────────────────────

/** Odstępstwo od specyfikacji (glitch +1,5 / −1,5): ten punkt liczy już krok 4, więc zadanie bierze pozycję +1,0 / −1,0. */
export const Z2_Z: Vec3 = [1, 0, -1];
const Z2_AT: Vec3 = [MU[0] + Z2_Z[0] * SD[0], MU[1], MU[2] + Z2_Z[2] * SD[2]];
const sgnFixed = (x: number): string => (x > 0 ? `+${fmtFixed(x, 1)}` : fmtFixed(x, 1));
const ZX = Z2_Z[0];
const ZZ = Z2_Z[2];
/** Pomyłka: zły znak środkowego składnika (minus razy minus potraktowane jak minus). */
const WRONG_SIGN = Math.sqrt((ZX * ZX + 2 * R_XZ * ZX * ZZ + ZZ * ZZ) / (1 - R_XZ * R_XZ));
const NUMER = ZX * ZX - 2 * R_XZ * ZX * ZZ + ZZ * ZZ;
const DENOM = 1 - R_XZ * R_XZ;
const D2 = Math.sqrt(NUMER / DENOM);

const z2Demo: Demo<{ pts: Vec3[] }> = {
  params: [],
  init: cloud,
  view: (d) =>
    flatScene({
      cx: MU[0],
      cz: MU[2],
      viewHeight: 5.2,
      viewWidth: 8,
      pts: d.pts,
      size: 0.06,
      ellipses: [{ key: 'e2', center: [MU[0], MU[2]], cxx: COV[0][0], cxz: COV[0][2], czz: COV[2][2], radius: K_RULE, color: 'ink' }],
      marks: [{ key: 'pozycja', at: [Z2_AT[0], Z2_AT[2]], color: 'orange', size: 0.16, glow: true, label: 'badana pozycja', anchor: 'top' }],
      scale: { at: [MU[0] - 3.7, MU[2] + 2.1] },
      caption: `Widok z góry. Linia: elipsa ${K_RULE} odchyleń. Pomarańczowa kulka: pozycja, której odległość liczymy.`,
    }),
};

const z2: NumericTask = {
  kind: 'liczbowe',
  id: '3.18-z2',
  title: 'Odległość Mahalanobisa na podłodze',
  prompt: `Pozycja na podłodze ma [[wynik z|wyniki z]]: x = ${sgnFixed(ZX)} i z = ${sgnFixed(ZZ)}. Korelacja x–z wynosi ${fmtNum(R_XZ)}. Ile wynosi odległość Mahalanobisa tej pozycji od środka chmury (dwuwymiarowo)?`,
  answer: D2,
  tolerance: 0.05,
  answerText: f2(D2),
  mistakes: [
    { value: WRONG_SIGN, tolerance: 0.02, message: 'Środkowy składnik ma zły znak. Wynik z dla z jest ujemny, więc − 2 × korelacja × wynik z x × wynik z z daje plus.' },
    { value: Math.abs(ZX), tolerance: 0.02, message: 'To wynik z jednej osi. Odległość w chmurze uwzględnia obie osie i korelację.' },
    { value: Math.hypot(ZX, ZZ), tolerance: 0.05, message: 'To zwykła odległość od środka, liczona jak przeciwprostokątna. Pochylenie chmury (korelacja) w ogóle w niej nie występuje.' },
    { value: NUMER / DENOM, tolerance: 0.1, message: 'To jeszcze kwadrat odległości. Na końcu trzeba wyciągnąć pierwiastek.' },
  ],
  hints: [
    `Użyj wzoru dwuwymiarowego z kroku ${stepNo('odleglosc')}: najpierw kwadrat odległości, potem pierwiastek.`,
    `Licznik: ${fmtNum(ZX * ZX, 2)} + ${fmtNum(-2 * R_XZ * ZX * ZZ, 2)} + ${fmtNum(ZZ * ZZ, 2)} = ${fmtNum(NUMER, 2)} (minus razy minus daje plus).`,
    `kwadrat odległości = ${fmtNum(NUMER, 2)} / (1 − ${fmtNum(R_XZ)} × ${fmtNum(R_XZ)}) = ${fmtNum(NUMER, 2)} / ${f2(DENOM)} = ${fmtNum(NUMER / DENOM, 2)}; odległość = √${fmtNum(NUMER / DENOM, 2)} = ${f2(D2)}`,
  ],
  solution: [
    'kwadrat odległości = (wynik z x² − 2 × korelacja × wynik z x × wynik z z + wynik z z²) / (1 − korelacja²)',
    `kwadrat odległości = (${fmtNum(ZX * ZX, 2)} + ${fmtNum(-2 * R_XZ * ZX * ZZ, 2)} + ${fmtNum(ZZ * ZZ, 2)}) / ${f2(DENOM)} = ${fmtNum(NUMER, 2)} / ${f2(DENOM)} = ${fmtNum(NUMER / DENOM, 2)}`,
    `odległość Mahalanobisa = √${fmtNum(NUMER / DENOM, 2)} = ${f2(D2)}`,
  ],
  explanation: `Zwykła odległość to tylko ${f2(Math.hypot(ZX, ZZ))}, ale ta pozycja leży w poprzek pochyłego pasma, więc jest od środka ${f2(D2)} „odchyleń wzdłuż chmury”.`,
  demo: z2Demo,
  samples: { correct: f2(D2), wrong: f2(Math.hypot(ZX, ZZ)) },
};

// ───────────────────────────── zadanie 3: kąt widoku (3D) ─────────────────────────────

const z3Demo: Demo<{ pts: Vec3[] }> = {
  params: [{ id: 'kat', label: 'Kąt widoku [°]', kind: 'slider', default: 0, min: 0, max: ANGLE_MAX, step: 1, format: (v) => `${fmtFixed(v, 0)}°` }],
  init: cloud,
  view: (d, env) => {
    const v = { az: Number(env.params.kat), el: 0 };
    return buildScene3({
      camera: cameraFor(v, 15, false),
      cloud: { pts: d.pts },
      glitch: GLITCH,
      center: MU,
      proj: { cov: COV, view: v },
      caption: `Kamera patrzy poziomo na środek chmury. Pomarańczowa kulka to glitch, a linia to elipsa ${P95} tego, co widać na ekranie.`,
    });
  },
};

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.18-z3',
  title: 'Znajdź kąt, pod którym widać glitch',
  prompt: `Obracaj widok suwakiem kąta (od 0° do ${ANGLE_MAX}°), aż glitch w rzucie na ekran wyjdzie poza elipsę ${P95} rzutu (${f2(R95_2)}). Kamera patrzy poziomo; ${V_FRONT.az}° to widok z przodu, ${V_SIDE.az}° z boku.`,
  hints: [
    'Z przodu x i z zlewają się w jedną oś ekranu, więc pochylenie chmury znika.',
    'Szukaj kąta, pod którym pochyłe pasmo chmury jest najwęższe.',
    `Ok. ${V_ALONG.az}°: patrzysz wzdłuż stołu, a rzut glitcha leży ${f2(projectedDistance(COV, GLITCH_DEV, V_ALONG))} od środka rzutu chmury, daleko poza granicą ${f2(R95_2)}.`,
  ],
  explanation: `Glitch wychodzi poza elipsę ${P95} rzutu między ${ANGLE_LO}° a ${ANGLE_HI}°. Sama odległość Mahalanobisa w trzech wymiarach (${f2(GLITCH_D3)}) widzi glitcha bez obracania; kamera tylko pokazuje dlaczego.`,
  demo: z3Demo,
  check: (_state, env) => {
    const dist = projectedDistance(COV, GLITCH_DEV, { az: Number(env.params.kat), el: 0 });
    const ok = dist > R95_2;
    return { ok, status: `Z tego kąta rzut glitcha leży ${f2(dist)} od środka rzutu chmury (granica elipsy ${P95}: ${f2(R95_2)}): ${ok ? 'glitch jest poza elipsą.' : 'glitch jest wewnątrz elipsy.'}` };
  },
  samples: { correct: { kat: V_ALONG.az }, wrong: { kat: 0 } },
};

// ───────────────────────────── zadanie 4: dobierz rozkład ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.18-z4',
  title: 'Dopasuj rozkład do opisu',
  prompt: 'Do każdego opisu pozycji wybierz rozkład, który go najlepiej oddaje.',
  options: [
    { id: 'mvn', label: 'normalny wielowymiarowy (jedna elipsoida)' },
    { id: 'mix', label: 'mieszanka chmur (lekcja 3.17)' },
    { id: 'ksztalt', label: 'nienormalny kształt (pierścień, ściana)' },
    { id: 'jeden', label: 'wystarczy jeden wymiar' },
  ],
  scenarios: [
    { id: 's1', text: 'Pozycje głowy graczy przy jednym długim stole w Warsztacie.', correct: 'mvn', why: 'Jedna pochylona chmura, każdy rzut to dzwon: normalny wielowymiarowy.' },
    { id: 's2', text: 'Pozycje graczy w Arenie: jedni stoją przy wejściu, inni na balkonie, pośrodku prawie nikogo.', correct: 'mix', why: 'Dwa osobne skupiska to mieszanka dwóch chmur, a nie jedna elipsoida.' },
    { id: 's3', text: 'Pozycje graczy wokół filaru w Galerii: stoją w pierścieniu, środek jest pusty.', correct: 'ksztalt', why: 'Pierścień nie jest elipsoidą: elipsa z kowariancji objęłaby pustkę w środku.' },
    { id: 's4', text: 'Wysokość głowy gracza: nas interesuje tylko, czy ktoś kuca.', correct: 'jeden', why: 'Pytanie dotyczy jednej współrzędnej, więc zwykły rozkład jednej zmiennej wystarczy.' },
    { id: 's5', text: 'Błąd pozycjonowania czujnika w trzech osiach: różnica między pozycją zmierzoną a prawdziwą.', correct: 'mvn', why: 'Błędy trzech osi to drobne, powiązane wpływy: jedna chmura wokół zera, czyli normalny wielowymiarowy.' },
  ],
  hints: [
    'Najpierw zapytaj, ile jest skupisk i jaki mają kształt.',
    'Jedna pochyła elipsoida to normalny wielowymiarowy, dwa osobne skupiska to mieszanka, a pierścień nie jest elipsoidą.',
    'Pozycje przy stole i błąd czujnika: normalny wielowymiarowy; Arena z dwoma miejscami: mieszanka; filar: nienormalny kształt; kucanie: jeden wymiar.',
  ],
  explanation: 'Normalny wielowymiarowy pasuje do jednej elipsoidalnej chmury. Dwa skupiska to mieszanka, pierścienia nie da się opisać elipsoidą, a gdy pytanie dotyczy jednej współrzędnej, wystarczy jeden wymiar.',
  samples: {
    correct: { s1: 'mvn', s2: 'mix', s3: 'ksztalt', s4: 'jeden', s5: 'mvn' },
    wrong: { s1: 'mix', s2: 'mvn', s3: 'mvn', s4: 'mvn', s5: 'jeden' },
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
