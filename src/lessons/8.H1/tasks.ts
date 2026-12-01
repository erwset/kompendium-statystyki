/**
 * Lekcja 8.H1 — zadania: trzy stałe (fabryki szablonu karty) + predykcja na scenie i dobór metody.
 * Liczby z danych zadań liczone tutaj (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { bandFromPx, breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, LabelItem, MethodTask, PredictTask, Task, Vec3 } from '../../engine/types';
import { quadratCountTest } from '../../stats/htest';
import {
  ALPHA,
  ARENA,
  BOT_EVENTS,
  COUNTS,
  FINE_M,
  STREAM_DATA,
  STREAM_TRAFFIC,
  TRAFFIC_THRESHOLD,
  TRAFFIC_VALUES,
  TRAFFIC_WORLDS,
  VOXEL_M,
  cellGrid,
  fineCounts,
  lessonData,
  lessonLayers,
  summary,
  trafficRates,
} from './model';
import { arenaActors, fitScale, lessonCubes, projector, VIEW_OBLIQUE, type Cube } from './scene';

// ───────────────────────────── stałe 1: policz chi-kwadrat ręcznie ─────────────────────────────

const TUNNEL = [0, 3, 1, 0, 4, 4];
const t1 = quadratCountTest(TUNNEL, 'greater');
const s1 = summary(TUNNEL);
const devs = TUNNEL.map((n) => n - s1.mean);

const byHand = byHandTask({
  id: '8.H1-z1',
  title: 'Chi-kwadrat w Tunelu',
  prompt: `Tunel podzielony na ${fmtCount(TUNNEL.length, 'odcinek', 'odcinki', 'odcinków')} po 1 m. Kolizje w odcinkach: ${TUNNEL.map((n) => fmtInt(n)).join(', ')}. Policz chi-kwadrat testu zliczeń w komórkach.`,
  result: t1,
  digits: 1,
  tolerance: 0.05,
  solution: [
    `Średnia = ${fmtInt(s1.total)} / ${fmtInt(s1.cells)} = ${fmtNum(s1.mean)}.`,
    `Odchylenia od średniej: ${devs.map((d) => fmtNum(d)).join(', ')}; kwadraty: ${devs.map((d) => fmtNum(d * d)).join(' + ')} = ${fmtInt(s1.ss)}.`,
    `Chi-kwadrat = suma kwadratów odchyleń / średnia = ${fmtInt(s1.ss)} / ${fmtNum(s1.mean)} = ${fmtNum(s1.chi2, 1)}.`,
  ],
  mistakes: [
    { value: s1.vmr, message: 'To sam wskaźnik rozproszenia. Chi-kwadrat to wskaźnik razy (liczba odcinków − 1).' },
    { value: ((s1.ss / s1.cells) / s1.mean) * s1.df, message: 'Wariancję liczebności dzielimy przez (liczba odcinków − 1), nie przez liczbę odcinków.' },
    { value: s1.cells * s1.vmr, message: 'Mnożymy wskaźnik przez (liczba odcinków − 1), nie przez liczbę odcinków.' },
  ],
  hints: ['Zacznij od średniej liczby kolizji na odcinek.', `Suma kwadratów odchyleń od średniej wynosi ${fmtInt(s1.ss)}.`, `Chi-kwadrat = ${fmtInt(s1.ss)} / ${fmtNum(s1.mean)} = ${fmtNum(s1.chi2, 1)}.`],
  explanation: `Wskaźnik = ${fmtInt(s1.ss)} / ${fmtInt(s1.df)} / ${fmtNum(s1.mean)} = ${fmtNum(s1.vmr, 1)}, ${fmtCount(s1.df, 'stopień', 'stopnie', 'stopni')} swobody, p = ${fmtP(t1.pValue)} (strona „więcej”). Przy ${fmtCountCase(TUNNEL.length, 'komórce', 'komórkach')} nawet wskaźnik ${fmtNum(s1.vmr, 1)} to za mało na wniosek — rozkład chi-kwadrat przy kilku stopniach swobody ma długi prawy ogon.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const main = quadratCountTest(COUNTS, 'greater');
const mainVmr = summary(COUNTS).vmr;

const findError = findErrorTask({
  id: '8.H1-z2',
  context: `Notatka analityka po teście zliczeń kolizji w Arenie (woksele ${fmtInt(VOXEL_M)} m).`,
  segments: [
    {
      text: `Wskaźnik ${fmtFixed(mainVmr, 1)} przy p = ${fmtP(2 * main.pValue)} — w Arenie są skupiska kolizji.`,
      isError: true,
      why: `Test odrzuca jedną stałą intensywność w całej Arenie, nie wskazuje skupisk. Tu całe odstępstwo tłumaczy wysokość: w warstwach p = ${fmtP(lessonLayers(COUNTS).p)}.`,
    },
    { text: `Woksele są równe, Arena dzieli się na ${fmtInt(VOXEL_M)}-metrowe bez reszty.`, isError: false, why: 'Dobrze: równe woksele w całości w Arenie to jedno z założeń testu.' },
    { text: `Liczyłem zdarzenia, nie sesje — bot z ${fmtInt(BOT_EVENTS)} kolizjami to też dane.`, isError: true, why: 'Zdarzenia jednej sesji nie są niezależne: jeden bot potrafi sam „zrobić” skupisko. Liczymy sesje z kolizją w wokselu.' },
    { text: 'Rozmiar woksela ustaliłem przed obejrzeniem mapy.', isError: false, why: 'Dobrze: rozmiar dobrany po obejrzeniu mapy może „znaleźć” skupisko tam, gdzie go nie ma.' },
  ],
  correctReasoning: 'Test odrzuca pełną losowość jako całość — powodem może być nierówny ruch, nie skupiska (tu: wysokość). Jednostką niezależną jest sesja, nie pojedyncza kolizja. Równe woksele i rozmiar ustalony z góry są w porządku.',
  hints: ['Co dokładnie mówi hipoteza zerowa tego testu?', 'Co jest tu jednostką niezależną: kolizja czy sesja?', 'Błędne są zdania o skupiskach i o bocie.'],
  explanation: 'Dwa typowe skróty: „p małe = są skupiska” (a to może być nierówne tempo) i liczenie zależnych zdarzeń jednej sesji jak niezależnych.',
});

// ───────────────────────────── stałe 3: złam stałą intensywność ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H1-z3',
  title: 'Nierówny ruch udaje skupianie',
  prompt: `Kolizji nie zbiera nic poza ruchem: ich tempo jest proporcjonalne do ruchu, a ruch maleje liniowo wzdłuż Areny — od kolumny wokseli po stronie wejścia z Tunelu do najdalszej. Suwak ustawia stosunek „ruch przy wejściu / ruch w głębi”. Znajdź **najmniejsze** ustawienie, przy którym test zliczeń (jednostronnie, ${fmtPct(ALPHA)}) fałszywie ogłasza skupianie w ponad ${fmtPct(TRAFFIC_THRESHOLD)} światów.`,
  param: { id: 'ruch', label: 'ruch przy wejściu / w głębi', values: TRAFFIC_VALUES, format: (v) => krotnie(v) },
  rates: (env) => trafficRates(env.rng(STREAM_TRAFFIC)),
  threshold: TRAFFIC_THRESHOLD,
  pick: 'smallest',
  expected: TRAFFIC_VALUES[2],
  worlds: TRAFFIC_WORLDS,
  rateName: 'fałszywe alarmy „skupianie”',
  hints: [
    `Przy równym ruchu test alarmuje w ok. ${fmtPct(ALPHA)} światów — tak ma być.`,
    'Nierówny ruch podnosi wariancję liczebności, choć żadnych skupisk nie ma.',
    `Przejście przez próg leży między ustawieniem ${krotnie(TRAFFIC_VALUES[1])} a ${krotnie(TRAFFIC_VALUES[2])}.`,
  ],
  explanation: 'Test porównuje mapę z jedną stałą intensywnością. Gdy ruch jest nierówny, woksele przy wejściu mają więcej kolizji, a dalekie mniej — wariancja rośnie ponad średnią i test „widzi” skupianie. Zanim ogłosisz skupiska, porównaj mapę z ruchem albo licz test w strefach o podobnym ruchu.',
});

// ───────────────────────────── predykcja: woksele 1 m ─────────────────────────────

export const Z4_ID = '8.H1-z4';
const AREA = SCENE_AREA.zadania;
const CAM = flatCamera(20, 15, [0, 0, 0]);
const FRAME = bandFromPx(20, 604, 50, 440, CAM, AREA);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);
const SCALE = fitScale(FRAME, [VIEW_OBLIQUE]);
const fine = cellGrid(FINE_M);
const total = COUNTS.reduce((a, b) => a + b, 0);

function fineCubes(counts: ArrayLike<number>): Cube[] {
  const [nx, ny] = fine.dims;
  const out: Cube[] = [];
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] <= 0) continue;
    const ix = i % nx;
    const iy = Math.floor(i / nx) % ny;
    const iz = Math.floor(i / (nx * ny));
    out.push({ key: `f${i}`, center: [ARENA.min[0] + (ix + 0.5) * FINE_M, ARENA.min[1] + (iy + 0.5) * FINE_M, ARENA.min[2] + (iz + 0.5) * FINE_M], count: counts[i], side: FINE_M });
  }
  return out;
}

interface FineState {
  points: Vec3[];
}

const fineDemo: Demo<FineState> = {
  params: [],
  init: (env) => ({ points: lessonData(env.rng(STREAM_DATA)).points }),
  view: (s, env) => {
    const answered = env.answers[Z4_ID] !== undefined;
    const proj = projector(FRAME, VIEW_OBLIQUE, SCALE);
    const counts = answered ? fineCounts(s.points) : COUNTS;
    const actors = arenaActors({
      proj,
      scale: SCALE,
      points: s.points,
      cubes: answered ? fineCubes(counts) : lessonCubes(COUNTS),
      cubeOpacity: 1,
      gridStep: answered ? FINE_M : VOXEL_M,
      gridPlanes: [ARENA.min[1]],
      highlightMin: Infinity,
    });
    const label: LabelItem = answered
      ? { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `woksele ${fmtInt(FINE_M)} m: wskaźnik ${fmtFixed(summary(counts).vmr, 2)}`, style: 'title', anchor: 'left' }
      : { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `woksele ${fmtInt(VOXEL_M)} m: wskaźnik ${fmtFixed(summary(COUNTS).vmr, 2)}`, style: 'title', anchor: 'left' };
    actors.push({ kind: 'labels', id: 'z4-podpisy', items: [label] });
    return { camera: CAM, actors, caption: answered ? 'Te same kolizje, siatka 1 m: kostki — woksele z kolizjami.' : `Te same kolizje co w krokach, siatka ${fmtInt(VOXEL_M)} m.` };
  },
};

const predictFine: PredictTask = {
  kind: 'predykcja',
  id: Z4_ID,
  title: 'Woksele 1 m',
  prompt: `Te same ${fmtInt(total)} kolizji, ale woksele ${fmtInt(FINE_M)} m: ${fmtCount(fine.cells, 'woksel', 'woksele', 'wokseli')}, średnio ${fmtNum(total / fine.cells)} kolizji na woksel. Wskaźnik rozproszenia będzie większy, mniejszy czy podobny jak przy wokselach ${fmtInt(VOXEL_M)} m (${fmtFixed(mainVmr, 2)})?`,
  input: {
    type: 'choice',
    options: [
      { id: 'wiekszy', text: 'większy — widać więcej szczegółów' },
      { id: 'mniejszy', text: 'mniejszy' },
      { id: 'podobny', text: 'podobny' },
    ],
  },
  hints: ['Pomyśl, co dzieje się z różnicą wysokości, gdy komórek jest więcej.', 'Przy średnio mniej niż jednej kolizji w wokselu większość wokseli ma 0 albo 1.', 'Różnica między warstwami rozkłada się na wiele małych komórek, a w każdej wariancja zbliża się do średniej.'],
  explanation: `Różnica wysokości nie znika, ale rozkłada się na ${krotnie(fine.cells / summary(COUNTS).cells, 0)} więcej komórek, a każda ma średnio tylko ${fmtNum(total / fine.cells)} kolizji. Przy tak małych liczbach wariancja jest bliska średniej, więc wskaźnik spada w okolice 1 — test słabnie, choć „widać więcej”.`,
  reveal: (answer, state) => {
    const v = summary(fineCounts((state as FineState).points)).vmr;
    const truth = `mniejszy: ${fmtFixed(v, 2)} zamiast ${fmtFixed(mainVmr, 2)}`;
    if (answer === 'mniejszy') return { truthText: truth, verdict: 'trafione', comment: 'Tak: przy małych komórkach wariancja zbliża się do średniej, więc wskaźnik maleje.' };
    if (answer === 'podobny') return { truthText: truth, verdict: 'blisko', comment: 'Różnica wysokości zostaje, ale rozkłada się na wiele prawie pustych komórek — wskaźnik wyraźnie maleje.' };
    return { truthText: truth, verdict: 'daleko', comment: 'Więcej szczegółów na mapie nie daje większego wskaźnika: przy średnio kilku dziesiątych kolizji na woksel liczby w komórkach są prawie jak z Poissona.' };
  },
  demo: fineDemo,
  samples: { correct: 'mniejszy', wrong: 'wiekszy' },
};

// ───────────────────────────── dobór metody ─────────────────────────────

const TELEPORTS = 300;
const CLIPS = 9;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.H1-z5',
  title: 'Która metoda do którego pytania?',
  prompt: 'Dobierz metodę do każdego pytania o zdarzenia w przestrzeni.',
  options: [
    { id: 'h1', label: 'test zliczeń w komórkach (8.H1)' },
    { id: 'h2', label: 'odległość do najbliższego sąsiada (8.H2)' },
    { id: 'h3', label: 'funkcja K (8.H3)' },
    { id: 'max', label: 'maksimum z wokseli kontra symulacja (lekcje 3.6 i 5.18)' },
  ],
  scenarios: [
    { id: 'a', text: `Czy ${fmtInt(TELEPORTS)} teleportów w Holu rozkłada się jednakowo?`, correct: 'h1', why: 'Pytanie o cały układ w jednej skali komórki: test zliczeń porównuje wariancję liczebności ze średnią.' },
    { id: 'b', text: 'Czy błędy występują parami, tuż obok siebie?', correct: 'h2', why: 'Pary „tuż obok” to najmniejsza skala — odległości do najbliższego sąsiada widzą ją wprost.' },
    { id: 'c', text: 'W jakiej skali skupiają się przycięcia w Warsztacie?', correct: 'h3', why: 'Pytanie o skalę: funkcja K patrzy na wszystkie promienie naraz.' },
    { id: 'd', text: `Czy ten jeden woksel z ${fmtInt(CLIPS)} przycięciami to coś więcej niż przypadek?`, correct: 'max', why: 'Pytanie o jedno, wybrane po obejrzeniu mapy miejsce: porównujemy maksimum z maksimami z symulacji (zob. 3.6).' },
  ],
  hints: ['Rozróżnij pytania o cały układ i o jedno miejsce.', 'Skala: jedna komórka, najbliższy sąsiad czy wszystkie odległości?', 'Jednakowo — 8.H1; pary — 8.H2; skala — 8.H3; jeden woksel — maksimum.'],
  explanation: 'Test zliczeń pyta o cały układ w skali komórki; najbliższy sąsiad — o najmniejszą skalę; funkcja K — o wszystkie skale; pojedyncze wybrane miejsce wymaga porównania z maksimum, bo szukaliśmy go po całej mapie.',
  samples: { correct: { a: 'h1', b: 'h2', c: 'h3', d: 'max' }, wrong: { a: 'max', b: 'h2', c: 'h3', d: 'h1' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictFine, method];
export const TASK_ORDER = ['8.H1-z1', '8.H1-z2', '8.H1-z3', Z4_ID, '8.H1-z5'];
