import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  GOAL, HITS, SESSIONS, SESSION_GRID, SHARE, THRESHOLD, USERS,
  chanceForSessions, hitsFor, minSessionsFor, summary,
} from './model';
import { F3, LAY_TASK, chart, thrMark } from './scene';

// ───────────────────────────── z1: średnia krzywej dla nowego buildu ─────────────────────────────

const BUILD_SESSIONS = 60;
const BUILD_FAILS = 12;
const BUILD_A = 1 + BUILD_FAILS;
const BUILD_B = 1 + BUILD_SESSIONS - BUILD_FAILS;
const BUILD_MEAN = (100 * BUILD_A) / (BUILD_A + BUILD_B);
const z1: NumericTask = {
  kind: 'liczbowe', id: '3.15-z1', title: 'Średnia krzywej dla nowego buildu', unit: '%',
  prompt: `Nowy build: ${fmtInt(BUILD_FAILS)} awarii w ${fmtInt(BUILD_SESSIONS)} sesjach, start płaski (krzywa bez danych jest płaska). Ile wynosi średnia krzywej beta? Podaj ją w procentach.`,
  answer: BUILD_MEAN, tolerance: 0.2, answerText: `${fmtNum(BUILD_MEAN, 1)}%`,
  mistakes: [
    { value: (100 * BUILD_A) / (BUILD_SESSIONS + 1), tolerance: 0.05, message: 'W mianowniku stoi liczba sesji powiększona tylko o 1. Mianownik to suma obu parametrów, a + b.' },
    { value: (100 * BUILD_FAILS) / BUILD_SESSIONS, tolerance: 0.2, message: 'To odsetek awarii z danych, czyli szczyt krzywej, a nie jej średnia. Średnia uwzględnia też płaski start.' },
    { value: (100 * BUILD_FAILS) / (BUILD_A + BUILD_B), tolerance: 0.2, message: 'W liczniku stoi sama liczba awarii. Płaski start dokłada 1 do a, więc licznik też jest o 1 większy.' },
  ],
  hints: [
    'a to 1 plus liczba awarii, b to 1 plus liczba sesji bez awarii. Średnia krzywej zależy od obu.',
    `a = ${fmtInt(BUILD_A)} i b = ${fmtInt(BUILD_B)}.`,
    `średnia = a / (a + b) = ${fmtInt(BUILD_A)} / (${fmtInt(BUILD_A)} + ${fmtInt(BUILD_B)}) = ${fmtInt(BUILD_A)} / ${fmtInt(BUILD_A + BUILD_B)} = ${fmtNum(BUILD_A / (BUILD_A + BUILD_B), 3)}, czyli ${fmtNum(BUILD_MEAN, 1)}%`,
  ],
  solution: [
    `a = 1 + liczba awarii = 1 + ${fmtInt(BUILD_FAILS)} = ${fmtInt(BUILD_A)}, b = 1 + liczba sesji bez awarii = 1 + ${fmtInt(BUILD_SESSIONS - BUILD_FAILS)} = ${fmtInt(BUILD_B)}`,
    `średnia = a / (a + b) = ${fmtInt(BUILD_A)} / ${fmtInt(BUILD_A + BUILD_B)} = ${fmtNum(BUILD_A / (BUILD_A + BUILD_B), 3)}, czyli ${fmtNum(BUILD_MEAN, 1)}%`,
  ],
  explanation: `Średnia krzywej (${fmtNum(BUILD_MEAN, 0)}%) leży nieco bliżej 50% niż odsetek z danych (${fmtNum((100 * BUILD_FAILS) / BUILD_SESSIONS, 0)}%), bo płaski start dokłada jedną awarię i jedną sesję bez awarii.`,
  samples: { correct: fmtNum(BUILD_MEAN, 0), wrong: fmtNum((100 * BUILD_FAILS) / BUILD_SESSIONS, 0) },
};

// ───────────────────────────── z2: pierwsza sesja z przycięciem ─────────────────────────────

const ONE = summary(2, 1);
const demoOne: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () =>
    chart({
      lay: LAY_TASK, yMax: 3, yTitle: 'wysokość krzywej', caption: 'Krzywa po jednej sesji: przycięcie podniosło ją po prawej stronie.',
      tape: { seq: [1], lit: 1 }, tapeTitle: 'Pierwsza sesja Tarasu: przycięcie', curve: { a: 2, b: 1 },
    }),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '3.15-z2', title: 'Średnia po jednej sesji',
  prompt: 'Start płaski. Pierwsza sesja na Tarasie miała przycięcie. **Gdzie stanie średnia krzywej?** Ustaw suwak na oko.',
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtPct(v) },
  demo: demoOne,
  hints: [
    'Jedna sesja przesuwa krzywą w prawo, ale nie na sam skraj.',
    'Przycięcie dodaje 1 do a, więc a = 2, a b zostaje 1.',
    `średnia = a / (a + b) = 2 / (2 + 1) = 2 / 3 = ${fmtNum(ONE.mean, 3)}, czyli ${fmtPct(ONE.mean)}`,
  ],
  explanation: 'Jedna sesja przesuwa wiedzę, ale nie każe uwierzyć, że każda sesja ma przycięcie.',
  reveal: (answer) => {
    const g = Number(answer);
    const d = Math.abs(g - ONE.mean);
    const verdict = g >= 0.6 && g <= 0.73 ? 'trafione' : g >= 0.55 && g <= 0.85 && d > 0 ? 'blisko' : 'daleko';
    return {
      truthText: `${fmtPct(ONE.mean)} (krzywa z a = 2 i b = 1, średnia 2 / 3)`,
      verdict,
      comment: g >= 0.9
        ? 'Kusi rachunek „1 z 1, czyli 100%”. Jedna sesja przesuwa wiedzę, ale nie każe uwierzyć, że każda sesja ma przycięcie.'
        : 'Jedna sesja przesuwa wiedzę, ale nie każe uwierzyć, że każda sesja ma przycięcie: krzywa dalej obejmuje cały przedział.',
    };
  },
  samples: { correct: Math.round(ONE.mean * 100) / 100, wrong: 1 },
};

// ───────────────────────────── z3: najmniejsza liczba sesji ─────────────────────────────

interface Z3State {
  n: number;
  chances: number[]; // szansa „odsetek poniżej progu" dla każdej liczby sesji z siatki
  best: number | null; // najmniejsza liczba sesji, przy której szansa sięga celu
}
const GRID: readonly number[] = SESSION_GRID;
const demoGrid: Demo<Z3State> = {
  params: [{ id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: SESSION_GRID[0], values: [...SESSION_GRID], format: fmtInt }],
  init: (env) => ({ n: Number(env.params.sesje), chances: SESSION_GRID.map(chanceForSessions), best: minSessionsFor(GOAL) }),
  view: (s) => {
    const h = hitsFor(s.n);
    return chart({
      lay: LAY_TASK, yMax: Math.max(3, 3 * Math.ceil(summary(1 + h, 1 + s.n - h).peak / 3)), yTitle: 'wysokość krzywej',
      caption: `Krzywa przy ${fmtInt(s.n)} sesjach i odsetku z danych ${fmtPct(SHARE)}.`,
      tapeTitle: `${fmtInt(s.n)} sesji, w tym ${fmtInt(h)} z przycięciem`, counters: { hits: h, smooth: s.n - h },
      curve: { a: 1 + h, b: 1 + s.n - h }, fill: { a: 1 + h, b: 1 + s.n - h, thr: THRESHOLD }, marks: [thrMark(THRESHOLD)],
    });
  },
  readouts: (s) => [{ label: `szansa, że odsetek jest poniżej ${fmtPct(THRESHOLD)}`, text: F3(s.chances[GRID.indexOf(s.n)]), value: s.chances[GRID.indexOf(s.n)], strong: true }],
  intro: `Odsetek przycięć w danych zostaje ${fmtPct(SHARE)}, zmienia się tylko liczba sesji.`,
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '3.15-z3', title: 'Ile sesji potrzeba do decyzji',
  prompt: `Odsetek przycięć w danych zostaje ${fmtPct(SHARE)}. Ustaw **najmniejszą** liczbę sesji (suwak „Liczba sesji”, co ${fmtInt(SESSION_GRID[1] - SESSION_GRID[0])}), przy której szansa, że prawdziwy odsetek jest poniżej ${fmtPct(THRESHOLD)}, wynosi co najmniej ${fmtPct(GOAL)}.`,
  demo: demoGrid,
  check: (state) => {
    const s = state as Z3State;
    const chance = s.chances[GRID.indexOf(s.n)];
    const enough = chance >= GOAL;
    const ok = enough && s.n === s.best;
    return {
      ok,
      status: `Przy ${fmtInt(s.n)} sesjach szansa wynosi ${F3(chance)}. ${!enough ? `To za mało: potrzeba co najmniej ${F3(GOAL)}.` : ok ? 'To wystarcza i nie da się mniejszą liczbą sesji.' : 'Spełnione, ale da się mniejszą liczbą sesji.'}`,
    };
  },
  hints: [
    `Patrz na pole na lewo od progu ${fmtPct(THRESHOLD)}: im większe, tym większa szansa.`,
    `Przy ${fmtInt(SESSION_GRID[1])} sesjach szansa jest jeszcze poniżej ${F3(GOAL)}.`,
    `Szansa rośnie z liczbą sesji: ${SESSION_GRID.map((n) => `${fmtInt(n)} sesji dają ${F3(chanceForSessions(n))}`).join(', ')}. Pierwsza wartość od ${F3(GOAL)} to ${fmtInt(minSessionsFor(GOAL) ?? 0)} sesji.`,
  ],
  explanation: `Przy tych samych ${fmtPct(SHARE)} krzywa się zwęża, więc pole poniżej progu ${fmtPct(THRESHOLD)} rośnie. Dopiero ${fmtInt(minSessionsFor(GOAL) ?? 0)} sesji daje szansę ${F3(chanceForSessions(minSessionsFor(GOAL) ?? SESSION_GRID[0]))}, a poprzednia wartość z siatki (${fmtInt((minSessionsFor(GOAL) ?? SESSION_GRID[1]) - (SESSION_GRID[1] - SESSION_GRID[0]))} sesji) tylko ${F3(chanceForSessions((minSessionsFor(GOAL) ?? SESSION_GRID[1]) - (SESSION_GRID[1] - SESSION_GRID[0])))}.`,
  samples: { correct: { sesje: minSessionsFor(GOAL) ?? SESSION_GRID[2] }, wrong: { sesje: SESSION_GRID[1] } },
};

// ───────────────────────────── z4: dobierz rozkład ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '3.15-z4', title: 'Dobierz rozkład do opisu',
  prompt: 'Do każdej sytuacji dobierz rozkład, który ją opisuje.',
  options: [
    { id: 'beta', label: 'rozkład beta' },
    { id: 'dwumianowy', label: 'rozkład dwumianowy' },
    { id: 'zero-jedynkowy', label: 'rozkład zero-jedynkowy' },
    { id: 'normalny', label: 'rozkład normalny' },
  ],
  scenarios: [
    { id: 's1', text: `Niepewność co do odsetka przycięć na Tarasie po ${fmtInt(SESSIONS)} sesjach.`, correct: 'beta', why: `Nieznany jest odsetek, czyli wielkość z przedziału 0–1 opisująca szansę; liczba przycięć (${fmtInt(HITS)}) jest już znana.` },
    { id: 's2', text: `Liczba przycięć w ${fmtInt(SESSIONS)} sesjach przy znanym odsetku ${fmtPct(SHARE)}.`, correct: 'dwumianowy', why: 'Liczba sukcesów w ustalonej liczbie niezależnych sesji o tej samej szansie to rozkład dwumianowy; tu odsetek jest znany, a niepewna jest liczba.' },
    { id: 's3', text: 'Czy jedna wybrana sesja miała przycięcie.', correct: 'zero-jedynkowy', why: 'Jedno tak albo nie to rozkład zero-jedynkowy.' },
    { id: 's4', text: `Odsetki ukończenia zadania u ${fmtInt(USERS)} użytkowników (każdy ma własny odsetek).`, correct: 'beta', why: 'Każdy odsetek jest wielkością z przedziału 0–1, więc rozrzut takich odsetków między użytkownikami opisuje się krzywą beta.' },
    { id: 's5', text: `Średni czas klatki z ${fmtInt(USERS)} sesji (każda sesja daje jedną średnią).`, correct: 'normalny', why: 'To nie odsetek, tylko średnia z wielu pomiarów w milisekundach; takie średnie układają się w dzwon.' },
  ],
  hints: [
    'Zapytaj najpierw, co w danej sytuacji jest niewiadomą: liczba, jedno tak/nie, odsetek czy średnia.',
    'Wielkość z przedziału od 0 do 1, będąca odsetkiem albo szansą, to inny rozkład niż liczba sukcesów.',
    'Niewiadomy odsetek: beta. Liczba sukcesów przy znanym odsetku: dwumianowy. Jedno tak/nie: zero-jedynkowy. Średnia z wielu pomiarów: normalny.',
  ],
  explanation: 'Rozkład wybieramy po tym, co jest niewiadomą: odsetek (beta), liczba sukcesów (dwumianowy), jedno tak/nie (zero-jedynkowy) albo średnia pomiarów (normalny).',
  samples: {
    correct: { s1: 'beta', s2: 'dwumianowy', s3: 'zero-jedynkowy', s4: 'beta', s5: 'normalny' },
    wrong: { s1: 'dwumianowy', s2: 'beta', s3: 'normalny', s4: 'normalny', s5: 'beta' },
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
