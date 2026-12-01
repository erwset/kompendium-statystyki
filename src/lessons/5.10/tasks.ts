/**
 * Lekcja 5.10 — zadania. 1: wybór (co wolno powiedzieć po zerze w 400 sesjach), 2: reguła trzech dla 1 500 sesji,
 * 3: odsetek z wagami, 4: predykcja liczby sesji do wykluczenia 0,1%. Klucze policzone w Pythonie (numpy / scipy).
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, NumericTask, PredictTask, Task } from '../../engine/types';
import { LEVEL, N_BETA, P_HANG, RULE, WEIGHT, ruleBound, sessionsExact, sessionsRule, zeroChance } from './model';
import { chance, chartScene, pct } from './scene';

// ── 1. co wolno powiedzieć ──
const BOUND = ruleBound(N_BETA), P_ONE = 0.01;
const z1: ChoiceTask = {
  kind: 'wybor', id: '5.10-z1', title: `Zero zawieszeń w ${fmtInt(N_BETA)} sesjach`, multiple: true,
  prompt: `Build 1.5 sprawdzono na ${fmtInt(N_BETA)} sesjach i nie zanotowano żadnego zawieszenia. Stary build zawieszał się w ${chance(P_HANG)} sesji. **Które zdania wolno napisać w raporcie?** Zaznacz wszystkie poprawne.`,
  options: [
    { id: 'a', text: 'Build 1.5 nie ma zawieszeń.', correct: false, why: `Kusi, bo nie zaobserwowano żadnego. Ale przy niezmienionej szansie ${chance(P_HANG)} zero w ${fmtInt(N_BETA)} sesjach wypada w ${pct(zeroChance(P_HANG, N_BETA))} takich testów, więc zero nie dowodzi, że zawieszeń nie ma.` },
    { id: 'b', text: `Szansa zawieszenia jest najpewniej poniżej ${chance(BOUND)}.`, correct: true, why: `Tak: reguła trzech daje ${fmtInt(RULE)} / ${fmtInt(N_BETA)} = ${chance(BOUND)}. Przy większej szansie takie zero zdarzałoby się rzadziej niż w ${fmtPct(LEVEL)} testów.` },
    { id: 'c', text: `Build 1.5 jest lepszy niż stary (${chance(P_HANG)}).`, correct: false, why: `Kusi, bo zero brzmi lepiej niż ${chance(P_HANG)}. Ale ${chance(P_HANG)} leży poniżej granicy ${chance(BOUND)}, więc dane go nie wykluczają: stary build mógłby dać taki sam wynik.` },
    { id: 'd', text: `Gdyby szansa wynosiła ${fmtNum(100 * P_ONE, 0)}%, zero w ${fmtInt(N_BETA)} sesjach zdarzałoby się rzadko.`, correct: true, why: `Tak: (1 − ${fmtNum(P_ONE, 2)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroChance(P_ONE, N_BETA))}, a szansa ${fmtNum(100 * P_ONE, 0)}% leży powyżej granicy ${chance(BOUND)}, więc taką szansę dane wykluczają.` },
    { id: 'e', text: `Szansa zawieszenia wynosi dokładnie ${chance(BOUND)}.`, correct: false, why: `Kusi, bo ${chance(BOUND)} wyszło z rachunku. Ale to granica, do której zero jeszcze pasuje, a nie oszacowanie szansy: prawdziwa szansa może być dużo mniejsza.` },
  ],
  hints: [
    'Zero w próbie mówi o próbie. Zapytaj, jakie szanse zawieszenia taki wynik jeszcze dopuszcza, a jakie wyklucza.',
    'Policz szansę zera przy starej szansie i przy szansie większej, a granicę dla zera w tej liczbie sesji weź jednym dzieleniem.',
    `szansa zera przy ${chance(P_HANG)} = (1 − ${fmtNum(P_HANG, 3)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroChance(P_HANG, N_BETA))}; granica = ${fmtInt(RULE)} / ${fmtInt(N_BETA)} = ${chance(BOUND)}; szansa zera przy ${fmtNum(100 * P_ONE, 0)}% = (1 − ${fmtNum(P_ONE, 2)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroChance(P_ONE, N_BETA))}`,
  ],
  explanation: `Zero w ${fmtInt(N_BETA)} sesjach ucina górę: szansa jest najpewniej poniżej ${chance(BOUND)}. Dawne ${chance(P_HANG)} mieści się poniżej tej granicy, więc nie wiemy, czy poprawka zadziałała. Szansę ${fmtNum(100 * P_ONE, 0)}% dane wykluczają.`,
  samples: { correct: ['b', 'd'], wrong: ['a'] },
};

// ── 2. reguła trzech ──
export const WEEK_N = 1500;
const WEEK = 100 * ruleBound(WEEK_N);
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.10-z2', title: 'Zero po tygodniu', unit: '%',
  prompt: `Po tygodniu build 1.5 ma ${fmtInt(WEEK_N)} sesji i wciąż 0 zawieszeń. Do ilu procent (reguła trzech) wolno ograniczyć szansę zawieszenia?`,
  answer: WEEK, tolerance: 0.005, answerText: `${fmtNum(WEEK, 3)}%`,
  mistakes: [
    { value: 0, tolerance: 0.0005, message: 'Zero w próbie nie jest zerem w świecie: reguła daje górną granicę szansy, a nie jej wartość.' },
    { value: 100 / WEEK_N, tolerance: 0.005, message: 'To szansa przy jednym zawieszeniu w próbie. Reguła ma w liczniku trzy, a nie jedno zdarzenie.' },
  ],
  hints: [
    'Zero w próbie nie daje szansy równej zero, tylko górną granicę szansy.',
    'Reguła trzech ma w liczniku stałą liczbę, a w mianowniku liczbę sesji bez zdarzenia.',
    `granica = ${fmtInt(RULE)} / liczba sesji = ${fmtInt(RULE)} / ${fmtInt(WEEK_N)} = ${fmtNum(ruleBound(WEEK_N), 3)} = ${fmtNum(WEEK, 3)}%`,
  ],
  solution: [`granica = ${fmtInt(RULE)} / liczba sesji = ${fmtInt(RULE)} / ${fmtInt(WEEK_N)} = ${fmtNum(WEEK, 3)}%`],
  explanation: `Po ${fmtInt(WEEK_N)} sesjach bez zawieszenia szansa jest najpewniej poniżej ${fmtNum(WEEK, 3)}%. To granica, a nie oszacowanie szansy.`,
  samples: { correct: fmtNum(WEEK, 3), wrong: '0' },
};

// ── 3. odsetek z wagami ──
const HANG_STRONG = 2, COMMON_STRONG = 61;
const sumW = HANG_STRONG + COMMON_STRONG * WEIGHT;
const SHARE = (100 * HANG_STRONG) / sumW;
const z3: NumericTask = {
  kind: 'liczbowe', id: '5.10-z3', title: 'Odsetek na mocnym sprzęcie', unit: '%',
  prompt: `W próbie z nadpróbkowaniem są ${fmtInt(HANG_STRONG)} zawieszenia na mocnym sprzęcie (waga 1) i ${fmtInt(COMMON_STRONG)} sesji bez zawieszenia na mocnym sprzęcie (waga ${fmtInt(WEIGHT)}). Jaki jest oszacowany odsetek zawieszeń na mocnym sprzęcie?`,
  answer: SHARE, tolerance: 0.005, answerText: `${fmtNum(SHARE, 4)}%`,
  mistakes: [{ value: (100 * HANG_STRONG) / (HANG_STRONG + COMMON_STRONG), tolerance: 0.1, message: 'To odsetek wierszy próby, bez wag. Sesje bez zawieszenia mają w próbie małą szansę, więc każdy taki wiersz reprezentuje wiele sesji.' }],
  hints: [
    `Ile sesji bez zawieszenia reprezentuje ${fmtInt(COMMON_STRONG)} wierszy próby?`,
    `${fmtInt(COMMON_STRONG)} × ${fmtInt(WEIGHT)} = ${fmtInt(COMMON_STRONG * WEIGHT)} sesji.`,
    `odsetek = zawieszenia / suma wag = ${fmtInt(HANG_STRONG)} / (${fmtInt(HANG_STRONG)} + ${fmtInt(COMMON_STRONG)} × ${fmtInt(WEIGHT)}) = ${fmtInt(HANG_STRONG)} / ${fmtInt(sumW)} = ${fmtNum(SHARE, 4)}%`,
  ],
  solution: [
    `suma wag = ${fmtInt(HANG_STRONG)} × 1 + ${fmtInt(COMMON_STRONG)} × ${fmtInt(WEIGHT)} = ${fmtInt(sumW)}`,
    `odsetek = ${fmtInt(HANG_STRONG)} / ${fmtInt(sumW)} = ${fmtNum(SHARE, 4)}%`,
  ],
  explanation: `Każdy wiersz bez zawieszenia zastępuje ${fmtInt(WEIGHT)} sesji, więc w całości jest ich ${fmtInt(COMMON_STRONG * WEIGHT)}, a nie ${fmtInt(COMMON_STRONG)}. Bez wag wyszłoby kilkadziesiąt razy za dużo.`,
  samples: { correct: fmtNum(SHARE, 4), wrong: fmtNum((100 * HANG_STRONG) / (HANG_STRONG + COMMON_STRONG), 2) },
};

// ── 4. predykcja na scenie ──
const P_TARGET = 0.001;
const TRUTH_N = sessionsRule(P_TARGET), EXACT_N = sessionsExact(P_TARGET);
const N_TICKS = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 6000];
const demoTarget: Demo<Record<string, never>> = {
  params: [{ id: 'n', label: 'Liczba sesji w teście', kind: 'slider', default: 1000, min: N_TICKS[0], max: N_TICKS[N_TICKS.length - 1], values: N_TICKS, scale: 'log', format: (v) => fmtInt(v) }],
  init: () => ({}),
  view: (_d, env) => {
    const n = Math.round(Number(env.params.n ?? 1000));
    return chartScene({
      n, xMax: 0.005, marks: [{ key: 'cel', p: P_TARGET, color: 'accent', text: `${chance(P_TARGET)}: zero w ${pct(zeroChance(P_TARGET, n))} prób`, dy: 0.7, textColor: 'accent' }],
      caption: `Znacznik: szansa ${chance(P_TARGET)}. Kreska: ${fmtPct(LEVEL)}. Zmieniaj liczbę sesji i patrz, gdzie znacznik leży względem kreski.`,
    });
  },
};
export const verdictSessions = (g: number): 'trafione' | 'blisko' | 'daleko' => {
  const rel = Math.abs(g - TRUTH_N) / TRUTH_N;
  return rel <= 0.1 ? 'trafione' : rel <= 0.25 ? 'blisko' : 'daleko';
};
const z4: PredictTask = {
  kind: 'predykcja', id: '5.10-z4', title: `Ile sesji wykluczy ${chance(P_TARGET)}`,
  prompt: `Chcemy wykluczyć szansę zawieszenia ${chance(P_TARGET)}. **Ile sesji bez żadnego zawieszenia musi przejść build?** Ustaw suwak.`,
  input: { type: 'slider', min: 100, max: 6000, step: 100, format: (v) => `${fmtInt(v)} sesji` },
  demo: demoTarget,
  hints: [
    `Przypomnij sobie, ile sesji potrzeba do wykluczenia ${chance(P_HANG)}. Teraz zdarzenie jest rzadsze.`,
    'Liczba potrzebnych sesji rośnie tyle razy, ile razy zdarzenie jest rzadsze.',
    `liczba sesji = ${fmtInt(RULE)} / szansa = ${fmtInt(RULE)} / ${fmtNum(P_TARGET, 3)} = ${fmtInt(TRUTH_N)} (dokładnie ${fmtInt(EXACT_N)})`,
  ],
  explanation: `Liczba sesji = ${fmtInt(RULE)} / szansa = ${fmtInt(RULE)} / ${fmtNum(P_TARGET, 3)} = ${fmtInt(TRUTH_N)}, dokładnie ${fmtInt(EXACT_N)}. Szansa ${fmtInt(P_HANG / P_TARGET)} razy mniejsza niż ${chance(P_HANG)} wymaga ${fmtInt(P_HANG / P_TARGET)} razy więcej sesji.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = verdictSessions(g);
    const old = sessionsRule(P_HANG);
    const comment = verdict === 'trafione' ? `Zgadza się: ${fmtInt(RULE)} / ${fmtNum(P_TARGET, 3)} = ${fmtInt(TRUTH_N)}, dokładnie ${fmtInt(EXACT_N)}.`
      : Math.abs(g - old) <= 150 ? `To liczba sesji dla szansy ${chance(P_HANG)}. Szansa ${chance(P_TARGET)} jest ${fmtInt(P_HANG / P_TARGET)} razy mniejsza, więc potrzeba ${fmtInt(P_HANG / P_TARGET)} razy więcej sesji.`
        : g < TRUTH_N ? `To za mało: przy ${fmtInt(g)} sesjach i szansie ${chance(P_TARGET)} zero wypada jeszcze w ${pct(zeroChance(P_TARGET, g))} testów, a granica to ${fmtPct(LEVEL)}.`
          : `To więcej, niż trzeba: przy ${fmtInt(g)} sesjach i szansie ${chance(P_TARGET)} zero wypada w ${pct(zeroChance(P_TARGET, g))} testów, poniżej ${fmtPct(LEVEL)}.`;
    return { truthText: `${fmtInt(TRUTH_N)} sesji (dokładnie ${fmtInt(EXACT_N)})`, verdict, comment };
  },
  samples: { correct: TRUTH_N, wrong: sessionsRule(P_HANG) },
};

export const tasks: Task[] = [z1, z2, z3, z4];
