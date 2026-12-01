/**
 * Lekcja 8.H4 — zadania: trzy stałe (fabryki szablonu karty) + predykcja „szachownica” na scenie i wybór.
 * Liczby z danych zadań liczone tutaj (żadnych wyników na sztywno).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Demo, PredictTask, Task } from '../../engine/types';
import { moransI } from '../../stats/htest';
import { ALPHA, CELLS, RESAMPLES, SMOOTH_THRESHOLD, SMOOTH_VALUES, SMOOTH_WORLDS, STREAM_SMOOTH, VALUES, VOXEL_M, checkerboard, evenCount, moran, smoothRates } from './model';
import { arenaActors, projector } from './scene';

// ───────────────────────────── stałe 1: I Morana w Tunelu ─────────────────────────────

export const TUNNEL = [18, 19, 21, 23, 21, 18];
const T = TUNNEL.length;
const tMean = TUNNEL.reduce((a, b) => a + b, 0) / T;
const tDev = TUNNEL.map((v) => v - tMean);
const tNb = TUNNEL.map((_, i) => [i - 1, i + 1].filter((j) => j >= 0 && j < T));
const tLag = tNb.map((nb) => nb.reduce((a, j) => a + tDev[j], 0) / nb.length);
const tLagSum = tNb.map((nb) => nb.reduce((a, j) => a + tDev[j], 0));
const tSS = tDev.reduce((a, d) => a + d * d, 0);
const tCross = tDev.reduce((a, d, i) => a + d * tLag[i], 0);
const tCrossSum = tDev.reduce((a, d, i) => a + d * tLagSum[i], 0);
const tWeights = tNb.map((nb) => TUNNEL.map((_, j) => (nb.includes(j) ? 1 / nb.length : 0)));
const tResult = moransI(TUNNEL, tWeights, { alternative: 'two-sided' });
const signed = (x: number): string => fmtNum(x, 2);
/** Suma ze znakami: „2 + 0,5 − 2” (składnik ujemny z „−”, nie z „+ −”). */
const sumText = (xs: number[], fmt: (x: number) => string): string => xs.map((x, i) => (i === 0 ? fmt(x) : x < 0 ? `− ${fmt(-x)}` : `+ ${fmt(x)}`)).join(' ');
const orderings = (n: number): number => (n <= 1 ? 1 : n * orderings(n - 1));

const byHand = byHandTask({
  id: '8.H4-z1',
  title: 'I Morana w Tunelu',
  prompt: `Tunel podzielony na ${fmtCount(T, 'odcinek', 'odcinki', 'odcinków')}; średni czas klatki w kolejnych odcinkach: ${TUNNEL.map((v) => fmtInt(v)).join(', ')} ms. Sąsiad = sąsiedni odcinek (skrajne mają po jednym sąsiedzie, pozostałe po dwóch). Policz I Morana z wagami „średnia sąsiadów”.`,
  result: tResult,
  digits: 2,
  tolerance: 0.01,
  solution: [
    `Średnia = ${fmtInt(TUNNEL.reduce((a, b) => a + b, 0))} / ${fmtInt(T)} = ${fmtNum(tMean)} ms; odchylenia: ${tDev.map(signed).join('; ')}.`,
    `Suma kwadratów odchyleń = ${tDev.map((d) => fmtNum(d * d)).join(' + ')} = ${fmtNum(tSS)}.`,
    `Średnie odchylenia sąsiadów: ${tLag.map(signed).join('; ')}.`,
    `Iloczyny „odchylenie × średnie odchylenie sąsiadów”: ${sumText(tDev.map((d, i) => d * tLag[i]), (x) => fmtNum(x, 2))} = ${fmtNum(tCross, 2)}.`,
    `I = ${fmtNum(tCross, 2)} / ${fmtNum(tSS)} = ${fmtFixed(tCross / tSS, 2)}.`,
  ],
  mistakes: [
    { value: tCrossSum / tSS, message: 'Dla środkowych odcinków wzięto sumę sąsiadów zamiast ich średniej — każdy sąsiad liczy się wtedy podwójnie.' },
    { value: tCross / T, message: 'Sumę iloczynów dzielimy przez sumę kwadratów odchyleń, nie przez liczbę odcinków.' },
  ],
  hints: [
    `Zacznij od odchyleń od średniej (${fmtNum(tMean)} ms).`,
    'Dla skrajnych odcinków średnie odchylenie sąsiadów to odchylenie jedynego sąsiada; dla środkowych — średnia z dwóch.',
    `I = suma iloczynów / suma kwadratów = ${fmtNum(tCross, 2)} / ${fmtNum(tSS)} = ${fmtFixed(tCross / tSS, 2)}.`,
  ],
  explanation: `Bez związku I wynosi średnio −1 / (${fmtInt(T)} − 1) = ${fmtNum(-1 / (T - 1), 2)}, więc ${fmtFixed(tCross / tSS, 2)} to wyraźnie więcej. Ale przy ${fmtCountCase(T, 'odcinku', 'odcinkach')} tasowanie ma tylko ${fmtInt(orderings(T))} ułożeń — to wynik ćwiczeniowy, nie wniosek.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const main = moran(VALUES);

const findError = findErrorTask({
  id: '8.H4-z2',
  context: 'Notatka analityka po teście I Morana na mapie czasu klatki w Arenie.',
  segments: [
    { text: `Najpierw wygładziłem mapę jądrem ${fmtInt(VOXEL_M)} m, żeby usunąć szum sond, potem policzyłem I.`, isError: true, why: 'Wygładzanie samo robi sąsiadów podobnymi: każdy woksel „pożycza” wartość od sąsiadów, więc test alarmuje nawet na mapie z samym szumem (zadanie 3).' },
    { text: 'Sąsiedztwo: wspólna ściana, ustalone przed analizą.', isError: false, why: 'Dobrze: definicja ustalona z góry nie daje okazji do wyboru po fakcie.' },
    { text: `I = ${fmtFixed(main.I, 2)}, p = ${fmtFixed(1 / (RESAMPLES + 1), 4)}, więc przy telebimie jest problem.`, isError: true, why: 'I mówi, że sąsiedzi są podobni w całej mapie, a nie gdzie. Miejsce wskaże dopiero test lokalny (8.H5), a wcześniej trzeba wykluczyć łagodny trend wzdłuż sali.' },
    { text: 'Wartości tasowałem między wokselami, sąsiedztwo zostało.', isError: false, why: 'Dobrze: tak wygląda świat bez efektu — te same wartości w przypadkowym ułożeniu na tej samej siatce.' },
  ],
  correctReasoning: 'Mapę testujemy przed wygładzaniem, z sąsiedztwem ustalonym z góry. I odpowiada na pytanie „czy sąsiedzi są podobni”, nie „gdzie jest problem” — miejsce wskazuje test lokalny po sprawdzeniu trendu.',
  hints: ['Co wygładzanie robi z podobieństwem sąsiadów?', 'Na jakie pytanie odpowiada jedna liczba I dla całej mapy?', 'Błędne są zdania o wygładzaniu i o telebimie.'],
  explanation: 'Dwa typowe skróty: wygładzanie przed testem (test mierzy wtedy własne wygładzanie) i czytanie globalnego I jak mapy miejsc.',
});

// ───────────────────────────── stałe 3: wygładzanie przed testem ─────────────────────────────

const breakAssumption = breakAssumptionTask({
  id: '8.H4-z3',
  title: 'Wygładzona mapa udaje obszary',
  prompt: `Mapy nie mają żadnej struktury: w każdym wokselu sam szum sondy. Przed testem mapę wygładzamy: wartość' = (1 − a) × wartość + a × średnia sąsiadów. Znajdź **najmniejsze** a, przy którym test I Morana (dwustronnie, ${fmtPct(ALPHA)}) fałszywie ogłasza podobieństwo sąsiadów w ponad ${fmtPct(SMOOTH_THRESHOLD)} map.`,
  param: { id: 'a', label: 'wygładzanie przed testem a', values: SMOOTH_VALUES, format: (v) => fmtNum(v, 1) },
  rates: (env) => smoothRates(env.rng(STREAM_SMOOTH)),
  threshold: SMOOTH_THRESHOLD,
  pick: 'smallest',
  expected: SMOOTH_VALUES[3],
  worlds: SMOOTH_WORLDS,
  rateName: 'fałszywe alarmy „sąsiedzi podobni”',
  hints: [
    `Przy a = ${fmtNum(SMOOTH_VALUES[0])} test alarmuje w ok. ${fmtPct(ALPHA)} map — tak ma być.`,
    'Przy wygładzaniu każdy woksel „pożycza” część wartości od sąsiadów, więc sąsiedzi stają się podobni bez żadnej przyczyny w przestrzeni.',
    `Przejście przez próg leży między a = ${fmtNum(SMOOTH_VALUES[2], 1)} a a = ${fmtNum(SMOOTH_VALUES[3], 1)}.`,
  ],
  explanation: `Test zakłada, że wartość każdej sondy jest policzona niezależnie. Wygładzanie miesza wartości sąsiadów, więc samo wytwarza podobieństwo — już słabe wygładzanie (a = ${fmtNum(SMOOTH_VALUES[1], 1)}) podnosi odsetek fałszywych alarmów ponad obiecane ${fmtPct(ALPHA)}, a mocne robi z testu pewny alarm. Testuj surową mapę; wygładzaj tylko do oglądania.`,
});

// ───────────────────────────── predykcja: szachownica ─────────────────────────────

export const Z4_ID = '8.H4-z4';
const CHECKER = checkerboard([...VALUES]);
const CHECKER_M = moran(CHECKER);
export const CHECKER_I = CHECKER_M.I;
const AREA = SCENE_AREA.zadania;
const CAM = flatCamera(20, 15);
const FRAME = bandFromPx(20, 604, 50, 450, CAM, AREA);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);
const VIEW = projector(FRAME);
const EVEN = evenCount();

export function checkerVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  if (a >= -0.1) return 'daleko';
  return a <= -0.5 ? 'trafione' : 'blisko';
}

const checkerDemo: Demo<{ values: number[] }> = {
  params: [],
  init: () => ({ values: [...VALUES] }),
  view: (s, env) => {
    const answered = env.answers[Z4_ID] !== undefined;
    const values = answered ? CHECKER : s.values;
    const actors = arenaActors(values, { proj: VIEW.proj, scale: VIEW.scale });
    const text = answered ? `szachownica: te same wartości, I = ${fmtFixed(CHECKER_I, 3)}` : `dane z kroków: I = ${fmtFixed(moran(s.values).I, 3)}`;
    actors.push({ kind: 'labels', id: 'z4-podpisy', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text, style: 'title', anchor: 'left' }] });
    return { camera: CAM, actors, caption: answered ? 'Wolne i szybkie woksele na przemian: każdy sąsiad jest „przeciwny”.' : 'Te same wartości co w krokach, ułożone jak w Arenie.' };
  },
};

const predictChecker: PredictTask = {
  kind: 'predykcja',
  id: Z4_ID,
  title: 'Szachownica 3D',
  prompt: `Ułóż te same ${fmtInt(CELLS)} wartości w szachownicę 3D: ${fmtCount(EVEN, 'najwolniejsza', 'najwolniejsze', 'najwolniejszych')} w wokselach o parzystej sumie numerów (x + y + z), ${fmtCount(CELLS - EVEN, 'najszybsza', 'najszybsze', 'najszybszych')} w pozostałych — najwolniejsze obok najszybszych. **Jakie będzie I Morana?**`,
  input: { type: 'number', min: -1, max: 1, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'W szachownicy każdy sąsiad woksela należy do „drugiego koloru”.',
    'Wolny woksel ma samych szybkich sąsiadów: iloczyn „odchylenie × średnie odchylenie sąsiadów” jest ujemny prawie dla każdego woksela.',
    `I = suma iloczynów / suma kwadratów odchyleń = ${fmtFixed(CHECKER_M.cross, 2)} / ${fmtFixed(CHECKER_M.ss, 2)} = ${fmtFixed(CHECKER_M.I, 3)}.`,
  ],
  explanation: 'Sąsiedzi są przeciwni, więc I jest ujemne. To też odstępstwo od przypadku — tylko w drugą stronę; dlatego test liczymy dwustronnie.',
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = checkerVerdict(a);
    const comment =
      a >= -0.1
        ? 'Przypadek dałby I bliskie zera, ale szachownica nie jest przypadkiem: każdy sąsiad jest przeciwny, więc I jest mocno ujemne.'
        : verdict === 'trafione'
          ? 'Tak: sąsiedzi przeciwni — I mocno ujemne. To też odstępstwo od przypadku.'
          : 'Kierunek dobry; przy pełnej szachownicy prawie każdy iloczyn jest ujemny, więc I schodzi niżej.';
    return { truthText: fmtFixed(CHECKER_I, 3), verdict, comment };
  },
  demo: checkerDemo,
  samples: { correct: Math.round(CHECKER_I * 100) / 100, wrong: 0 },
};

// ───────────────────────────── wybór: dlaczego −1 / (n − 1) ─────────────────────────────

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.H4-z5',
  title: 'Dlaczego nie zero?',
  prompt: `Na mapie bez struktury I wynosi średnio ${fmtFixed(-1 / (CELLS - 1), 3)} przy ${fmtInt(CELLS)} wokselach. Dlaczego nie 0?`,
  options: [
    { id: 'a', text: `Przy tasowaniu sąsiedzi woksela pochodzą z pozostałych ${fmtInt(CELLS - 1)} wartości, a ich średnia jest zawsze lekko przesunięta w stronę przeciwną do jego własnego odchylenia.`, correct: true, why: `Tak: suma wszystkich odchyleń to zero, więc pozostałe ${fmtInt(CELLS - 1)} wartości mają średnio odchylenie przeciwne do wybranej — stąd −1 / (liczba wokseli − 1).` },
    { id: 'b', text: 'To błąd zaokrągleń.', correct: false, why: 'Kusi, bo liczba jest mała. Ale wychodzi dokładnie i zawsze tak samo, także w rachunku bez zaokrągleń.' },
    { id: 'c', text: 'Arena jest lekko szachownicowa.', correct: false, why: 'Kusi, bo ujemne I oznacza przeciwnych sąsiadów. Ale tu mowa o mapach bez żadnej struktury, a nie o Arenie.' },
    { id: 'd', text: 'Wagi nie sumują się do 1.', correct: false, why: 'Kusi, bo wagi wpływają na I. Ale wagi każdego woksela to 1 / liczba sąsiadów, więc w każdym wierszu sumują się do 1.' },
  ],
  hints: ['Pomyśl, skąd biorą się wartości sąsiadów przy tasowaniu.', 'Odchylenia wszystkich wokseli sumują się do zera.', 'Gdy woksel ma odchylenie dodatnie, pozostałe mają średnio ujemne: −odchylenie / (liczba wokseli − 1).'],
  explanation: `Przy tasowaniu wartości sąsiadów losujemy z pozostałych ${fmtInt(CELLS - 1)}. Ponieważ odchylenia sumują się do zera, pozostałe mają średnio odchylenie przeciwne do wybranego woksela, podzielone przez ${fmtInt(CELLS - 1)}. Stąd średnie I = −1 / (liczba wokseli − 1).`,
  samples: { correct: ['a'], wrong: ['b'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictChecker, choice];
export const TASK_ORDER = ['8.H4-z1', '8.H4-z2', '8.H4-z3', Z4_ID, '8.H4-z5'];
