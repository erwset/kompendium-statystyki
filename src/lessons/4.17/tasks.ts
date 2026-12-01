/**
 * Zadania 4.17: (1) manipulacja — który z trzech generatorów kierunków jest wadliwy i skąd widać wadę;
 * (2) liczbowe — część kierunków w stożku 45°; (3) predykcja na scenie — rzuty na jeden punkt przy
 * odrzucaniu z sześcianu; (4) znajdź błąd w kodzie symulatora botów.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { FindErrorTask, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task, Vec3 } from '../../engine/types';
import {
  ACCEPT, CONE, DISK_ACCEPT, HALF, MIDDLE_FRAC, N_Z1, N_Z3, R, SMALL_FRAC, SMALL_NAIVE, STREAM, THROWS, THROWS_2D, VIEW, Z1_AZ,
  Z1_EL, Z1_MAX_DEV, Z1_POLE, Z2_CONE, acceptedOf, anglesCapFrac, axisDev, capFrac, cosDeg, heightHist, throwInCube, throwsVerdict,
  viewDir, z1Cloud, type Z1Gen,
} from './model';
import { ORIGIN, ballFrame, cubeActor, dotsActor, histActors, orthoCam, sphereCam, sphereGrid } from './scene';

const deg = (v: number): string => `${fmtInt(v)}°`;

// ───────────────────────────── 1. manipulacja ─────────────────────────────

interface Z1State { gen: Z1Gen; az: number; el: number; verdict: string; pts: Vec3[] }
const ABC = [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' }];
/** Średnia dwóch skrajnych słupków histogramu wzdłuż kierunku patrzenia przez liczbę oczekiwaną przy równych szansach. */
const edgeRatio =(s: Z1State): number => {
  const h = heightHist(s.pts, viewDir(s.az, s.el));
  return (h[0] + h[h.length - 1]) / 2 / (s.pts.length / h.length);
};
const shownDev =(s: Z1State): number => Math.round(axisDev(viewDir(s.az, s.el), Z1_POLE) * 10) / 10;
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '4.17-z1', title: 'Który generator kierunków jest wadliwy',
  prompt: `Trzy generatory kierunków A, B i C dały po ${fmtInt(N_Z1)} kierunków; jeden z nich jest wadliwy. **Wybierz go i ustaw kamerę tak, żeby było widać jego wadę.** Obok sfery stoi histogram wysokości liczonej wzdłuż kierunku patrzenia. Zalicza: oglądasz wadliwy generator, werdykt wskazuje właśnie jego, a kierunek patrzenia odchyla się od osi jego skupisk (w dowolną stronę) najwyżej o ${fmtInt(Z1_MAX_DEV)}°.`,
  demo: {
    params: [
      { id: 'gen', label: 'Generator do obejrzenia', kind: 'choice', default: 'A', options: ABC },
      { id: 'az', label: 'Azymut kamery', kind: 'slider', default: VIEW.az, min: 0, max: 360, step: 1, format: deg },
      { id: 'el', label: 'Elewacja kamery', kind: 'slider', default: VIEW.el, min: -89, max: 89, step: 1, format: deg },
      { id: 'werdykt', label: 'Mój werdykt: wadliwy jest', kind: 'choice', default: '-', options: [{ value: '-', label: 'jeszcze nie wiem' }, ...ABC] },
    ],
    init: (env) => {
      const gen = String(env.params.gen) as Z1Gen;
      return { gen, az: Number(env.params.az), el: Number(env.params.el), verdict: String(env.params.werdykt), pts: z1Cloud(gen, env) };
    },
    view: (s: Z1State): SceneSpec => ({
      camera: sphereCam(s.az, s.el),
      actors: [
        sphereGrid('siatka', ORIGIN, 1, 0.35), dotsActor('punkty', s.pts, 0.024),
        ...histActors('hist', heightHist(s.pts, viewDir(s.az, s.el)), s.az, s.el, 'wysokość wzdłuż kierunku patrzenia'),
      ],
      caption: `Generator ${s.gen}: ${fmtInt(N_Z1)} kierunków. Kamera bez perspektywy, sterowana suwakami.`,
    }),
  },
  check: (state) => {
    const s = state as Z1State;
    const d = shownDev(s);
    const visible = s.gen === 'C' && d <= Z1_MAX_DEV;
    const ok = visible && s.verdict === 'C';
    const what = `skrajne słupki histogramu wzdłuż kierunku patrzenia: ${fmtFixed(edgeRatio(s), 1)} raza tyle, ile przy równych szansach`;
    const dev = s.verdict === 'C' && s.gen === 'C' ? `; odchylenie od kierunku największego zagęszczenia: ${fmtFixed(d, 1)}°` : '';
    const verdict = s.verdict === '-' ? 'werdyktu jeszcze nie ma' : `werdykt: ${s.verdict}${dev}`;
    return { ok, status: `oglądasz ${s.gen}; ${what}; ${verdict}${visible && !ok ? ' — skupisko widać, ale werdykt wskazuje inny generator' : ''}` };
  },
  hints: [
    'Skupisko przy biegunie widać najlepiej, gdy patrzysz prosto na biegun. Szukaj kierunku, z którego środek tarczy jest najgęstszy.',
    'Patrz na histogram obok sfery: liczy wysokość wzdłuż kierunku patrzenia. Gdy kierunek jest dobry, skrajne słupki rosną i robią się pomarańczowe.',
    `Generator C, azymut ${deg(Z1_AZ)}, elewacja ${deg(Z1_EL)} (albo azymut ${deg(Z1_AZ + 180)}, elewacja ${deg(-Z1_EL)}).`,
  ],
  explanation: `C losuje dwa kąty równomiernie, tylko jego oś biegunów nie stoi pionowo: wskazuje azymut ${deg(Z1_AZ)} i elewację ${deg(Z1_EL)}. Przy obu biegunach punkty się tłoczą — z boku tego prawie nie widać, a patrząc wzdłuż osi widać gęsty środek tarczy i wysokie skrajne słupki. A losuje wysokość równomiernie (Archimedes), B dzieli trzy liczby normalne przez długość wektora; oba są poprawne.`,
  samples: { correct: { gen: 'C', az: Z1_AZ, el: Z1_EL, werdykt: 'C' }, wrong: { gen: 'C', az: Z1_AZ, el: Z1_EL, werdykt: 'A' } },
};

// ───────────────────────────── 2. liczbowe: stożek 45° ─────────────────────────────

const C45 = cosDeg(Z2_CONE);
/** Pokazane liczby rachunku: cos 45°, grubość czapy i jej połowa — liczone z pokazanych. */
const C45_TXT = fmtFixed(C45, 5);
const THICK = 1 - Number(C45_TXT.replace(',', '.'));
const THICK_TXT = fmtFixed(THICK, 5);
const HALF_TXT = fmtFixed(Number(THICK_TXT.replace(',', '.')) / 2, 6);
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.17-z2', title: 'Świetlik pod kątem 45°', unit: '%',
  prompt: `Świetlik w innej hali widać ze środka jako stożek ${deg(Z2_CONE)} wokół pionu. **Jaki odsetek równomiernie losowych kierunków w niego trafi?** Podaj wynik z dwoma miejscami po przecinku.`,
  answer: capFrac(Z2_CONE) * 100, tolerance: 0.1, answerText: fmtPct(capFrac(Z2_CONE), 2),
  mistakes: [
    { value: (Z2_CONE / 360) * 100, tolerance: 0.3, message: `To ${fmtInt(Z2_CONE)} / 360 — kąt świetlika podzielony przez pełny obrót. Kierunki to sfera, a liczy się pole czapy.` },
    { value: anglesCapFrac(Z2_CONE) * 100, tolerance: 0.3, message: `To ${fmtInt(Z2_CONE)} / 180 — rachunek generatora z losowymi kątami. Przy biegunie równe przedziały kąta to coraz mniejsze pasy sfery.` },
    { value: (1 - C45) * 100, tolerance: 0.3, message: 'Brakuje dzielenia przez 2: cała sfera ma wysokość od −1 do 1, czyli 2.' },
  ],
  hints: [
    'Liczy się pole czapy sfery, a ono zależy od wysokości, na której czapa się zaczyna.',
    `Czapa ${deg(Z2_CONE)} zaczyna się na wysokości cos ${deg(Z2_CONE)} ≈ ${C45_TXT}, więc ma grubość 1 − ${C45_TXT} = ${THICK_TXT} z całej wysokości sfery, która wynosi 2.`,
    `część kierunków = (1 − cos ${deg(Z2_CONE)}) / 2 = ${THICK_TXT} / 2 = ${HALF_TXT} ≈ ${fmtPct(capFrac(Z2_CONE), 2)}`,
  ],
  solution: [
    `Pas sfery między dwiema wysokościami ma pole zależne tylko od różnicy wysokości (Archimedes), więc część kierunków = grubość czapy / 2.`,
    `grubość czapy = 1 − cos ${deg(Z2_CONE)} = 1 − ${C45_TXT} = ${THICK_TXT}`,
    `część kierunków = grubość czapy / 2 = ${THICK_TXT} / 2 = ${HALF_TXT} ≈ ${fmtPct(capFrac(Z2_CONE), 2)}`,
  ],
  explanation: `Stożek ${deg(Z2_CONE)} zajmuje ${fmtPct(capFrac(Z2_CONE), 2)} kierunków, a nie ${fmtPct(anglesCapFrac(Z2_CONE), 2)}, jak wyszłoby z kątów. Dla świetlika ${deg(CONE)} ta sama reguła daje ${fmtPct(capFrac(CONE), 2)}.`,
  samples: { correct: fmtFixed(capFrac(Z2_CONE) * 100, 2), wrong: fmtNum(anglesCapFrac(Z2_CONE) * 100) },
};

// ───────────────────────────── 3. predykcja: rzuty na punkt ─────────────────────────────

interface Z3State { pts: Vec3[]; thrown: number }
const z3: PredictTask = {
  kind: 'predykcja', id: '4.17-z3', title: 'Ile rzutów na jeden punkt w kuli',
  prompt: `Losujemy punkty w kuli przez odrzucanie z opisanego na niej sześcianu: rzut w sześcian, punkt poza kulą odpada. Scena zbiera ${fmtInt(N_Z3)} przyjętych punktów. **Ile rzutów średnio potrzeba na jeden przyjęty punkt?**`,
  input: { type: 'number', min: 1, max: 5, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'Przyjęty jest ten rzut, który trafi w kulę. Pomyśl, jaką część sześcianu zajmuje kula.',
    `Kula o promieniu 1 ma objętość 4 / 3 × π ≈ ${fmtFixed((4 / 3) * Math.PI, 2)}, sześcian o boku 2 — objętość 8.`,
    `Szansa przyjęcia = π / 6 ≈ ${fmtFixed(ACCEPT, 3)}, więc rzutów na punkt = 1 / ${fmtFixed(ACCEPT, 3)} ≈ ${fmtFixed(THROWS, 2)}.`,
  ],
  explanation: `Średnio 6 / π ≈ ${fmtFixed(THROWS, 2)} rzutu na punkt: kula zajmuje ${fmtPct(ACCEPT, 1)} sześcianu. W 2D koło zajmuje ${fmtPct(DISK_ACCEPT, 1)} kwadratu (${fmtFixed(THROWS_2D, 2)} rzutu na punkt); w wyższych wymiarach odrzucanie szybko przestaje się opłacać.`,
  demo: {
    params: [],
    init: (env) => {
      const t = throwInCube(env.rng(STREAM.z3), N_Z3, 1);
      return { pts: acceptedOf(t).map((p) => [p[0] * R, p[1] * R, p[2] * R] as Vec3), thrown: t.pts.length };
    },
    view: (s: Z3State): SceneSpec => ({
      camera: orthoCam(VIEW.az, VIEW.el, ORIGIN, 14, 16),
      actors: [cubeActor('szescian', R), ...ballFrame('kula', ORIGIN, '', ''), dotsActor('punkty', s.pts, 0.18)],
      caption: `${fmtInt(N_Z3)} przyjętych punktów w kuli wpisanej w sześcian.`,
    }),
  },
  reveal: (answer, state) => {
    const s = state as Z3State;
    const g = Number(answer);
    const v = throwsVerdict(g);
    const twoD = Math.abs(g - THROWS_2D) < Math.abs(g - THROWS);
    return {
      truthText: `${fmtFixed(THROWS, 2)} (w symulacji ${fmtInt(s.thrown)} / ${fmtInt(N_Z3)} = ${fmtFixed(s.thrown / N_Z3, 2)})`,
      verdict: v,
      comment: twoD
        ? `${fmtFixed(THROWS_2D, 2)} to 4 / π — wynik dla koła w kwadracie (2D). W 3D kula zajmuje tylko ${fmtPct(ACCEPT, 1)} sześcianu, więc rzutów trzeba więcej.`
        : `Kula zajmuje π / 6 ≈ ${fmtPct(ACCEPT, 1)} sześcianu, więc średnio 6 / π ≈ ${fmtFixed(THROWS, 2)} rzutu na punkt. Symulacja daje liczbę bliską, ale nie równą — to jedno losowanie.`,
    };
  },
  samples: { correct: Number(fmtFixed(THROWS, 2).replace(',', '.')), wrong: Number(fmtFixed(THROWS_2D, 2).replace(',', '.')) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const RATIO = anglesCapFrac(CONE) / capFrac(CONE);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.17-z4', title: 'Kod symulatora botów',
  prompt: 'Kod symulatora botów losuje teleporty, kierunki i odrodzenia. **Zaznacz fragmenty z błędem.**',
  context: `Moduł losowania w symulatorze (Python, \`rng = np.random.default_rng(ziarno)\`). Teleport ma trafiać w losowe miejsce w promieniu ${fmtInt(R)} m, kierunek patrzenia bota ma być losowym kierunkiem, odrodzenie — losowym punktem trójkąta podłogi.`,
  segments: [
    { id: 'a', text: `Teleport w promieniu ${fmtInt(R)} m: \`r = ${fmtInt(R)} * rng.random()\`, kierunek z \`losowy_kierunek()\`.`, isError: true,
      why: `Odległość równomierna od 0 do ${fmtInt(R)} m wkłada ${fmtPct(SMALL_NAIVE)} teleportów bliżej niż ${fmtNum(HALF)} m, a ta mała kula ma ${fmtPct(SMALL_FRAC, 1)} objętości. Potrzebny \`${fmtInt(R)} * rng.random() ** (1/3)\`.` },
    { id: 'b', text: '`losowy_kierunek()`: `z = 2 * rng.random() - 1; fi = 2 * pi * rng.random(); r = sqrt(1 - z*z); return (r*cos(fi), r*sin(fi), z)`.', isError: false,
      why: 'Poprawne: wysokość równomiernie od −1 do 1 i kąt wokół osi równomiernie — przepis z twierdzenia Archimedesa.' },
    { id: 'c', text: 'Kierunek patrzenia bota: `pochylenie = rng.uniform(-90, 90)`, `obrot = rng.uniform(0, 360)`.', isError: true,
      why: `Kąty równomiernie zagęszczają kierunki przy biegunach: boty patrzą w sufit i podłogę ${krotnie(RATIO)} za często w stożkach ${deg(CONE)}. Poprawnie: wysokość równomiernie od −1 do 1, jak we fragmencie (b).` },
    { id: 'd', text: 'Odrodzenie w trójkącie: `w = rng.random(3); w /= w.sum(); p = w @ wierzcholki`.', isError: true,
      why: `Trzy wagi przez sumę tłoczą punkty w środku: w trójkącie środkowym ląduje ok. połowy odrodzeń zamiast ${fmtPct(MIDDLE_FRAC)}. Poprawnie: u, v z 0–1 i odbicie, gdy u + v > 1.` },
  ],
  correctReasoning: 'Każda równa objętość, równe pole i równa część sfery mają dostać równą szansę. Poprawny jest tylko fragment z wysokością równomierną. Przepis sprawdza się licznikiem w małym obszarze: w małej kuli, w czapie przy biegunie, w trójkącie środkowym.',
  hints: [
    'Przy każdym fragmencie zapytaj: czy równe objętości (pola, części sfery) dostają równą szansę?',
    'Dwa fragmenty losują kierunek; tylko jeden robi to przez wysokość.',
    'Błędne są: losowy promień (a), równomierne kąty (c) i wagi przez sumę (d).',
  ],
  explanation: 'Błędy: (a) losowy promień zamiast pierwiastka sześciennego, (c) kąty równomiernie, (d) wagi przez sumę. Fragment (b) to poprawny przepis Archimedesa.',
  samples: { correct: ['a', 'c', 'd'], wrong: ['a', 'b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
