/** Zadania 9.4: predykcja z klasami sprzętu, dwa rachunki na współczynnikach, znajdź błąd. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, Color, Demo, FindErrorTask, LabelItem, NumericTask, PredictTask, SceneSpec, Task, Vec3 } from '../../engine/types';
import { DEFAULT_SEED_94, GEN, N, UNIT, Z1_OBJ, classFits, stepNo, drawZ1, genIntercept, type ClassData } from './model';
import { CAM_FLAT, CAM_FLAT_UKOS, axes3, boxXY, line3, sx, sy } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2);

// ───────────── zadanie 1: klasy sprzętu ─────────────

export const Z1_ID = '9.4-z1';
const LAYER: readonly Color[] = ['orange', 'neutral', 'blue'];
const LAYER_NAME = ['słaby', 'średni', 'mocny'];
const LAYER_DZ = 3;

function classScene(c: ClassData, answered: boolean): SceneSpec {
  const b = boxXY(c.obj, c.frame), f = classFits(c), z = (h: number): number => (answered ? -h * LAYER_DZ : 0);
  const actors: ActorSpec[] = [
    ...axes3(b, answered ? { view: 'ukos', zOpacity: 0 } : { view: 'flat' }),
    { kind: 'blocks', id: 'sesje', shape: 'sphere', items: c.obj.map((o, i) => ({
      key: `s${i}`, pos: [sx(b, o), sy(b, c.frame[i]), z(c.hw[i])] as Vec3, size: 0.22, color: answered ? LAYER[c.hw[i]] : 'blue' as Color, tags: ['sesja'],
      info: `sesja ${i + 1}: ${fmtInt(o * UNIT)} obiektów, ${fmtFixed(c.frame[i], 1)} ms${answered ? `, sprzęt ${LAYER_NAME[c.hw[i]]}` : ''}` })) },
  ];
  const labels: LabelItem[] = [];
  if (answered) {
    actors.push({ kind: 'lines', id: 'proste', series: f.within.map((l, h) => line3(b, l.intercept, l.slope, z(h), `k${h}`, LAYER[h], { tags: ['warstwa'] })) });
    f.within.forEach((l, h) => {
      const xEnd = Math.min(b.x[1], Math.max(...c.obj.filter((_, i) => c.hw[i] === h)));
      labels.push({ key: `l${h}`, pos: [sx(b, xEnd) + 0.25, sy(b, l.intercept + l.slope * xEnd), z(h)], text: LAYER_NAME[h], style: 'value', color: LAYER[h], anchor: 'left' });
    });
  } else {
    actors.push({ kind: 'lines', id: 'proste', series: [line3(b, f.simple.intercept, f.simple.slope, 0.05, 'p', 'orange')] });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { camera: answered ? CAM_FLAT_UKOS : CAM_FLAT, actors,
    caption: answered ? `Warstwy: słaby sprzęt (pomarańczowy), średni (szary), mocny (niebieski). W każdej warstwie prosta rośnie: ${fmtSigned(f.withClass, 2)} ms na 100 obiektów.`
      : `Kulki: sesje z trzech klas sprzętu, bez podziału. Prosta przez wszystkie naraz: nachylenie ${f2(f.simple.slope)} ms na 100 obiektów.` };
}

const z1Demo: Demo<{ c: ClassData }> = {
  params: [],
  init: (env) => ({ c: drawZ1(env) }),
  view: (s, env) => classScene(s.c, env.answers[Z1_ID] !== undefined),
};
export function z1Verdict(answer: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(answer - truth) <= 0.3 + 1e-9) return 'trafione';
  return answer !== 0 && Math.sign(answer) === Math.sign(truth) ? 'blisko' : 'daleko';
}
const Z1_TRUTH_DEFAULT = classFits(drawZ1(makeEnv(DEFAULT_SEED_94, {}))).withClass;

const z1: PredictTask = {
  kind: 'predykcja', id: Z1_ID, title: 'Dodajemy klasę sprzętu',
  prompt: `${fmtInt(N)} sesji z trzech klas sprzętu: słaby ma średnio ${fmtInt(Z1_OBJ[0] * UNIT)} obiektów w kadrze, średni ${fmtInt(Z1_OBJ[1] * UNIT)}, mocny ${fmtInt(Z1_OBJ[2] * UNIT)}. Prosta czasu klatki od obiektów (na scenie) ma nachylenie ujemne. Do modelu dodajemy klasę sprzętu. **Jaki będzie współczynnik przy obiektach (ms na 100 obiektów)?**`,
  input: { type: 'slider', min: -3, max: 3, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
  hints: [
    'Klasa sprzętu w modelu oznacza porównywanie sesji tylko w obrębie tej samej klasy.',
    'Słaby sprzęt ma mało obiektów i długą klatkę, mocny — dużo obiektów i krótką. Co zostaje, gdy porównujemy tylko w klasie?',
    'W każdej klasie więcej obiektów to dłuższa klatka; ujemny znak tworzyły różnice między klasami. Współczynnik będzie dodatni, ok. +1.',
  ],
  explanation: 'Wewnątrz każdej klasy obiekty spowalniają klatkę o ok. 1 ms na 100 obiektów. Ujemne nachylenie prostej brało się z różnic między klasami: słaby sprzęt ma mało obiektów i długą klatkę.',
  reveal: (answer, state) => {
    const tr = classFits((state as { c: ClassData }).c).withClass, a = Number(answer), verdict = z1Verdict(a, tr);
    const comment = verdict === 'trafione' ? 'Tak: przy tej samej klasie sprzętu obiekty spowalniają klatkę.'
      : verdict === 'blisko' ? 'Znak dobry, wartość nie: w każdej warstwie prosta rośnie o ok. 1 ms na 100 obiektów.'
        : 'Kusi, bo klasa sprzętu „tylko” dzieli dane. Ale wewnątrz klas obiekty spowalniają klatkę; ujemny znak tworzyły różnice między klasami (słaby: mało obiektów i długa klatka).';
    return { truthText: `${fmtSigned(tr, 2)} ms na 100 obiektów`, verdict, comment };
  },
  demo: z1Demo,
  samples: { correct: Math.round(Z1_TRUTH_DEFAULT * 10) / 10, wrong: -1.5 },
};

// ───────────── zadanie 2: przewidywanie z płaszczyzny ─────────────

const A = genIntercept(GEN), BO = GEN.bObj, BW = GEN.bHw, Z2_OBJ = 4, Z2_W = 4;
const pred = (o: number, w: number): number => A + BO * o + BW * w;
const z2: NumericTask = {
  kind: 'liczbowe', id: '9.4-z2', title: 'Przewidywanie z płaszczyzny', unit: 'ms',
  prompt: `Płaszczyzna z kroku ${stepNo('plaszczyzna')} (w zaokrągleniu): przewidywanie = ${fmtFixed(A, 1)} + ${fmtFixed(BO, 1)} × obiekty (setki) − ${fmtFixed(-BW, 1)} × wynik sprzętu (tys. pkt). Ile ms przewiduje model dla sesji z ${fmtInt(Z2_OBJ * UNIT)} obiektami i wynikiem sprzętu ${fmtNum(Z2_W)} tys. pkt?`,
  answer: pred(Z2_OBJ, Z2_W), tolerance: 0.05, answerText: `${fmtFixed(pred(Z2_OBJ, Z2_W), 1)} ms`,
  mistakes: [
    { value: A + BO * Z2_OBJ, message: 'Pominięty sprzęt: płaszczyzna ma dwa składniki, a wynik sprzętu też trzeba wstawić.' },
    { value: pred(Z2_OBJ * UNIT, Z2_W), message: 'Obiekty wstawione w sztukach. Współczynnik jest na 100 obiektów, więc 400 obiektów to 4 setki.' },
    { value: A + BO * Z2_OBJ - BW * Z2_W, message: 'Zły znak przy sprzęcie: współczynnik sprzętu jest ujemny, więc ten składnik odejmujemy.' },
  ],
  hints: [
    'Przewidywanie = przesunięcie + suma (współczynnik × wartość kolumny).',
    `Obiekty w setkach: ${fmtInt(Z2_OBJ * UNIT)} obiektów to ${fmtNum(Z2_OBJ)}.`,
    `${fmtFixed(A, 1)} + ${fmtFixed(BO, 1)} × ${fmtNum(Z2_OBJ)} − ${fmtFixed(-BW, 1)} × ${fmtNum(Z2_W)}, czyli ${fmtNum(A)} + ${fmtNum(BO * Z2_OBJ)} − ${fmtNum(-BW * Z2_W)} = ${fmtFixed(pred(Z2_OBJ, Z2_W), 1)} ms`,
  ],
  solution: [
    'przewidywanie = przesunięcie + współczynnik obiektów × obiekty + współczynnik sprzętu × wynik',
    `= ${fmtFixed(A, 1)} + ${fmtFixed(BO, 1)} × ${fmtNum(Z2_OBJ)} − ${fmtFixed(-BW, 1)} × ${fmtNum(Z2_W)} = ${fmtFixed(pred(Z2_OBJ, Z2_W), 1)} ms`,
  ],
  explanation: `Słaby sprzęt (wynik ${fmtNum(Z2_W)}) wydłuża przewidywanie mimo małej liczby obiektów: każdy tysiąc punktów mniej to ${fmtFixed(-BW, 1)} ms więcej.`,
  samples: { correct: fmtNum(pred(Z2_OBJ, Z2_W)), wrong: fmtNum(A + BO * Z2_OBJ) },
};

// ───────────── zadanie 3: wzór z kroku 6 ─────────────

const G_BO = 1.2, G_BW = -3.0, G_DELTA = 0.5;
const z3Answer = G_BO + G_BW * G_DELTA;
const z3: NumericTask = {
  kind: 'liczbowe', id: '9.4-z3', title: 'Nachylenie prostej z płaszczyzny',
  prompt: `W Galerii płaszczyzna daje: ${fmtSigned(G_BO, 1)} ms na 100 obiektów i ${fmtFixed(G_BW, 1)} ms na tys. pkt wyniku sprzętu. Sesje ze 100 obiektami więcej mają średnio o ${fmtNum(G_DELTA)} tys. pkt wyższy wynik. Jakie nachylenie (ms na 100 obiektów) da prosta od samych obiektów?`,
  answer: z3Answer, tolerance: 0.02, answerText: fmtFixed(z3Answer, 1),
  mistakes: [
    { value: G_BO - G_BW * G_DELTA, message: 'Zły znak przy sprzęcie: współczynnik sprzętu jest ujemny, więc jego wkład też.' },
    { value: G_BO, message: 'To współczynnik z płaszczyzny. Prosta od samych obiektów miesza w to sprzęt.' },
    { value: G_BW * G_DELTA, message: 'Zapomniany współczynnik obiektów: prosta to współczynnik obiektów plus wkład sprzętu.' },
  ],
  hints: [
    `Wzór z kroku ${stepNo('znak')}: nachylenie prostej = współczynnik obiektów + współczynnik sprzętu × (o ile wyższy wynik sprzętu przy 100 obiektach więcej).`,
    `Wkład sprzętu: ${fmtFixed(G_BW, 1)} × ${fmtNum(G_DELTA)} = ${fmtFixed(G_BW * G_DELTA, 1)}.`,
    `${fmtFixed(G_BO, 1)} − ${fmtFixed(-G_BW, 1)} × ${fmtNum(G_DELTA)}, czyli ${fmtFixed(G_BO, 1)} − ${fmtFixed(-G_BW * G_DELTA, 1)} = ${fmtFixed(z3Answer, 1)}`,
  ],
  solution: [
    'nachylenie prostej = współczynnik obiektów + współczynnik sprzętu × nachylenie „wynik sprzętu od obiektów”',
    `= ${fmtFixed(G_BO, 1)} + (${fmtFixed(G_BW, 1)}) × ${fmtNum(G_DELTA)}, czyli ${fmtFixed(G_BO, 1)} − ${fmtFixed(-G_BW * G_DELTA, 1)} = ${fmtFixed(z3Answer, 1)} ms na 100 obiektów`,
  ],
  explanation: 'Wkład sprzętu (minus) jest większy niż własny wpływ obiektów (plus), więc prosta wychodzi ujemna, choć przy ustalonym sprzęcie obiekty spowalniają klatkę.',
  samples: { correct: fmtNum(z3Answer), wrong: fmtNum(G_BO) },
};

// ───────────── zadanie 4: znajdź błąd ─────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.4-z4', title: 'Raport o obiektach i sprzęcie',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Model czasu klatki w Arenie: ${fmtSigned(GEN.bObj, 1)} ms na 100 obiektów, ${fmtFixed(GEN.bHw, 1)} ms na tys. pkt wyniku sprzętu, ${fmtInt(N)} sesji.`,
  segments: [
    { id: 's1', text: `Przy tym samym wyniku sprzętu 100 obiektów więcej to średnio o ${fmtFixed(GEN.bObj, 1)} ms dłuższa klatka.`, isError: false, why: 'Dobrze: tak czytamy współczynnik — przy ustalonych pozostałych kolumnach modelu.' },
    { id: 's2', text: 'Prosta od samych obiektów dawała nachylenie ujemne, bo mocny sprzęt ma więcej obiektów i szybszą klatkę.', isError: false, why: `Dobrze: to wzór z kroku ${stepNo('znak')} — wkład sprzętu jedzie razem z obiektami.` },
    { id: 's3', text: `Sprzęt jest ${fmtNum(Math.abs(GEN.bHw) / GEN.bObj)} raza ważniejszy niż obiekty.`, isError: true, why: 'Błąd: współczynniki mają różne jednostki (ms na tys. pkt i ms na 100 obiektów). Porównuje się je dopiero na typowych zmianach (pułapka 3).' },
    { id: 's4', text: 'Dodaliśmy też liczbę trójkątów, żeby kontrolować więcej — współczynnik obiektów spadł do zera, więc obiekty jednak nie mają znaczenia.', isError: true, why: 'Błąd: trójkąty leżą na drodze od obiektów do czasu klatki. Po ich dodaniu współczynnik obiektów mówi tylko, co obiekty robią poza trójkątami (pułapka 1).' },
    { id: 's5', text: `Model nie zna ustawień jakości, więc ${fmtFixed(GEN.bObj, 1)} może być zawyżone.`, isError: false, why: 'Dobrze: płaszczyzna wyrównuje tylko kolumny, które ma (pułapka 2).' },
  ],
  correctReasoning: `Współczynnik ${fmtFixed(GEN.bObj, 1)} to zmiana przewidywania przy ustalonym sprzęcie. Ujemna prosta wynikała z pominiętego sprzętu. Współczynników o różnych jednostkach nie porównuje się wprost, pośrednika (trójkątów) nie dokłada się, gdy pytamy o cały wpływ obiektów, a kolumny spoza modelu wciąż mogą przesuwać wynik.`,
  hints: [
    'W jakich jednostkach są oba współczynniki?',
    'Gdzie leżą trójkąty na drodze od obiektów do czasu klatki?',
    'Błędne są dwa zdania: porównanie liczb o różnych jednostkach (s3) i wniosek po dodaniu pośrednika (s4). Pozostałe trzymają się znaczenia współczynnika i jego ograniczeń.',
  ],
  explanation: 'Dwa błędy: liczby o różnych jednostkach porównane wprost oraz pośrednik dodany do modelu, który „zjadł” wpływ obiektów.',
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
export const _forTests = { pred, z3Answer, Z1_TRUTH_DEFAULT };
