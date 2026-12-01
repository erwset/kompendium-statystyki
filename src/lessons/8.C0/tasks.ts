/**
 * Lekcja 8.C0 — zadania: predykcja odchylenia różnic przy niższej korelacji (scena po odpowiedzi), rachunek ze wzoru
 * na wariancję różnicy, pary czy grupy w czterech scenariuszach, błędy w notatce, kiedy parowanie pomaga.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { FIXED, N, PRE, STREAM_LAYOUT, postWithRho, shown, statsAtRho } from './model';
import { changeText, flatLayout, levelsFor, pText, pairScene, rhoText, sdDiffText, sdText } from './scene';

const FX = shown(FIXED);

// ───────────────────────────── 1. predykcja: korelacja spada do 0,5 ─────────────────────────────

export const Z1_RHO = 0.5;
const SD_PRE2 = Math.round(FIXED.sdPre * 100) / 100, SD_POST2 = Math.round(FIXED.sdPost * 100) / 100;
const VAR_PRE2 = Math.round(FIXED.varPre * 100) / 100, VAR_POST2 = Math.round(FIXED.varPost * 100) / 100;
const COV_Z1 = Math.round(Z1_RHO * SD_PRE2 * SD_POST2 * 100) / 100;
const Z1_HAND = Math.sqrt(VAR_PRE2 + VAR_POST2 - 2 * COV_Z1);
const Z1_TRUE = statsAtRho(Z1_RHO).sdDiff;
/** Typowa pomyłka: odchylenie różnic „rośnie liniowo” — dwa razy mniejsza korelacja, dwa razy większe odchylenie. */
const Z1_LINEAR = 2 * FX.sdDiff;
const Z1_NO_COV = Math.sqrt(VAR_PRE2 + VAR_POST2);

export function z1Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - Z1_HAND);
  if (d <= 0.1) return 'trafione';
  if (Math.abs(g - Z1_LINEAR) <= 0.15 || Math.abs(g - Z1_NO_COV) <= 0.1) return 'daleko';
  return d <= 0.4 ? 'blisko' : 'daleko';
}

const z1Demo: Demo<{ post: readonly number[] }> = {
  params: [],
  init: () => ({ post: postWithRho(Z1_RHO) }),
  view: (s, env) => {
    const st = statsAtRho(Z1_RHO);
    const L = flatLayout(SCENE_AREA.zadania, [...PRE, ...s.post], Math.max(...st.diffs.map(Math.abs)));
    return pairScene({
      pre: PRE, post: s.post, ...levelsFor(env.rng(STREAM_LAYOUT), L, PRE, s.post, st.diffs), means: 1, grow: 1, threads: 1, diffs: 1, layout: L,
      caption: `Korelacja przed–po ${rhoText(Z1_RHO)}: pas różnic rozlewa się prawie na szerokość górnych rzędów.`,
    });
  },
};

const z1: PredictTask = {
  kind: 'predykcja', id: '8.C0-z1', title: 'Odchylenie różnic przy słabszej korelacji',
  prompt: `W danych z lekcji korelacja przed–po spada z ${rhoText(FIXED.r)} do ${fmtNum(Z1_RHO)}, a średnie i odchylenia grup zostają: odchylenie przed ${sdText(SD_PRE2)} ms, po ${sdText(SD_POST2)} ms (wariancje ${fmtFixed(VAR_PRE2, 2)} i ${fmtFixed(VAR_POST2, 2)}). **Jakie będzie odchylenie różnic w parach?** Wpisz liczbę w ms.`,
  input: { type: 'number', min: 0, max: 10, step: 0.01, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Kowariancja = korelacja × odchylenie przed × odchylenie po. Wstaw ją do wzoru na wariancję różnicy.',
    `kowariancja = ${fmtNum(Z1_RHO)} × ${sdText(SD_PRE2)} × ${sdText(SD_POST2)} = ${fmtFixed(COV_Z1, 2)}`,
    `odchylenie różnic = pierwiastek z (${fmtFixed(VAR_PRE2, 2)} + ${fmtFixed(VAR_POST2, 2)} − 2 × ${fmtFixed(COV_Z1, 2)}) = pierwiastek z ${fmtFixed(VAR_PRE2 + VAR_POST2 - 2 * COV_Z1, 2)} = ${fmtFixed(Z1_HAND, 2)} ms`,
  ],
  explanation: 'Odchylenie różnic nie rośnie liniowo ze spadkiem korelacji. Pod pierwiastkiem odejmujemy 2 × kowariancja, a ta maleje razem z korelacją.',
  reveal: (answer) => {
    const g = Number(answer), verdict = z1Verdict(g);
    const comment = verdict === 'trafione'
      ? `Dobrze. Przy korelacji ${fmtNum(Z1_RHO)} kowariancja jest dużo mniejsza, więc różnice rozlewają się prawie jak rzędy.`
      : Math.abs(g - Z1_LINEAR) <= 0.15
        ? 'Odchylenie nie rośnie proporcjonalnie do spadku korelacji. Policz kowariancję i wstaw ją do wzoru na wariancję różnicy.'
        : Math.abs(g - Z1_NO_COV) <= 0.1
          ? `To odchylenie przy korelacji 0, bez kowariancji. Przy korelacji ${fmtNum(Z1_RHO)} kowariancja wciąż coś odejmuje.`
          : 'Wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja; na końcu pierwiastek.';
    return { truthText: `${fmtFixed(Z1_HAND, 2)} ms (w danych lekcji ${sdDiffText(Z1_TRUE)} ms)`, verdict, comment };
  },
  demo: z1Demo,
  samples: { correct: Math.round(Z1_HAND * 100) / 100, wrong: Math.round(Z1_LINEAR * 100) / 100 },
};

// ───────────────────────────── 2. liczbowe: wzór na wariancję różnicy ─────────────────────────────

export const Z2 = { varPre: 4, varPost: 5, cov: 4.2 } as const;
const Z2_ANSWER = Math.sqrt(Z2.varPre + Z2.varPost - 2 * Z2.cov);
const z2: NumericTask = {
  kind: 'liczbowe', id: '8.C0-z2', title: 'Odchylenie różnic ze wzoru', unit: 'ms',
  prompt: `Gracze pewnej strefy: wariancja czasu klatki przed wynosi ${fmtNum(Z2.varPre, 1)}, po ${fmtNum(Z2.varPost, 1)}, a kowariancja przed–po ${fmtNum(Z2.cov, 1)}. Ile wynosi odchylenie standardowe różnic w parach?`,
  answer: Z2_ANSWER, tolerance: 0.01, answerText: `${fmtFixed(Z2_ANSWER, 3)} ms`,
  mistakes: [
    { value: Z2.varPre + Z2.varPost - 2 * Z2.cov, tolerance: 0.005, message: 'To wariancja różnicy. Odchylenie to jej pierwiastek.' },
    { value: Math.sqrt(Z2.varPre + Z2.varPost), tolerance: 0.05, message: 'Pominięta kowariancja: tak wyglądałyby różnice przy pomiarach bez związku.' },
    { value: Math.sqrt(Z2.varPre + Z2.varPost + 2 * Z2.cov), tolerance: 0.05, message: 'Kowariancja została dodana. Przy różnicy (po − przed) odejmujemy 2 × kowariancja.' },
  ],
  hints: [
    'Użyj wzoru na wariancję różnicy z kroku „Dlaczego szum zniknął”, a na końcu weź pierwiastek.',
    `wariancja przed + wariancja po = ${fmtNum(Z2.varPre)} + ${fmtNum(Z2.varPost)} = ${fmtNum(Z2.varPre + Z2.varPost)}, a 2 × kowariancja = 2 × ${fmtNum(Z2.cov)} = ${fmtNum(2 * Z2.cov)}`,
    `odchylenie różnic = pierwiastek z (${fmtNum(Z2.varPre + Z2.varPost)} − ${fmtNum(2 * Z2.cov)}) = pierwiastek z ${fmtNum(Z2.varPre + Z2.varPost - 2 * Z2.cov)} = ${fmtFixed(Z2_ANSWER, 3)} ms`,
  ],
  solution: [
    'wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja przed–po',
    `wariancja różnicy = ${fmtNum(Z2.varPre)} + ${fmtNum(Z2.varPost)} − ${fmtNum(2 * Z2.cov)} = ${fmtNum(Z2.varPre + Z2.varPost - 2 * Z2.cov)}`,
    `odchylenie różnic = pierwiastek z ${fmtNum(Z2.varPre + Z2.varPost - 2 * Z2.cov)} = ${fmtFixed(Z2_ANSWER, 3)} ms`,
  ],
  explanation: `Rzędy mają odchylenia ok. ${fmtNum(Math.sqrt(Z2.varPre), 1)} i ${fmtNum(Math.sqrt(Z2.varPost), 1)} ms, a różnice tylko ${fmtFixed(Z2_ANSWER, 3)} ms: wysoka kowariancja zabiera prawie cały rozrzut.`,
  samples: { correct: fmtFixed(Z2_ANSWER, 3), wrong: fmtNum(Math.sqrt(Z2.varPre + Z2.varPost)) },
};

// ───────────────────────────── 3. pary czy grupy ─────────────────────────────

const z3: MethodTask = {
  kind: 'dobierz-metode', id: '8.C0-z3', title: 'Pary czy grupy',
  prompt: 'Dla każdego badania wybierz rachunek: na różnicach w parach czy na dwóch grupach.',
  options: [{ id: 'pary', label: 'pary' }, { id: 'grupy', label: 'grupy' }],
  scenarios: [
    { id: 'strefy', text: 'Te same 30 stref: mapa gęstości ruchu przed buildem i po buildzie.', correct: 'pary', why: 'Jednostka to strefa i każda ma dwa pomiary, więc liczymy różnicę dla każdej strefy.' },
    { id: 'sesje', text: '500 sesji przed buildem i 500 innych sesji po buildzie.', correct: 'grupy', why: 'Każda sesja jest zmierzona raz; sesje „po” nie mają swoich „przed”.' },
    { id: 'testerzy', text: '40 testerów, każdy ocenia oba buildy.', correct: 'pary', why: 'Jednostka to tester z dwiema ocenami. Różnica u testera usuwa to, że jeden ocenia surowo, a drugi łagodnie.' },
    { id: 'nowi', text: 'Gracze, którzy grali przed buildem, i nowi gracze, którzy dołączyli po.', correct: 'grupy', why: 'To inne osoby: nikt nie ma dwóch pomiarów, więc nie ma par.' },
  ],
  hints: ['Zapytaj w każdym badaniu: co jest jednostką?', 'Pary są wtedy, gdy ta sama jednostka ma pomiar „przed” i pomiar „po”.', 'Strefy i testerzy mają po dwa pomiary; sesje i gracze z dwóch okresów — po jednym.'],
  explanation: 'O rachunku decyduje budowa danych: czy każda jednostka ma dwa pomiary. Liczba pomiarów ani wielkość zmiany nie mają tu znaczenia.',
  samples: { correct: { strefy: 'pary', sesje: 'grupy', testerzy: 'pary', nowi: 'grupy' }, wrong: { strefy: 'grupy', sesje: 'grupy', testerzy: 'grupy', nowi: 'grupy' } },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '8.C0-z4', title: 'Notatka o buildzie',
  context: 'Notatka analityka po wdrożeniu buildu 1.5:',
  prompt: 'Zaznacz zdania z błędem.',
  segments: [
    { id: 's1', text: `Porównałem tych samych ${fmtInt(N)} graczy przed i po buildzie.`, isError: false, why: 'Opis danych jest poprawny: to dane sparowane.' },
    { id: 's2', text: `Test Welcha dał p = ${pText(FIXED.pGroups)}, więc build nic nie zmienił.`, isError: true, why: 'Dwa błędy: test grup nie pasuje do danych sparowanych, a brak istotności nie dowodzi braku zmiany (zob. 7.12).' },
    { id: 's3', text: `Na różnicach p = ${pText(FIXED.pPairs)}, więc build skrócił czas klatki.`, isError: true, why: 'Różnica w parach nie oddziela buildu od innych zmian w tym tygodniu, np. nowego sterownika (pułapka „Pary usunęły wszystko, co przeszkadza”).' },
    { id: 's4', text: `Zmiana na gracza: ${changeText(FX.change)} ms.`, isError: false, why: 'To średnia różnic w parach, policzona poprawnie.' },
  ],
  correctReasoning: `Dane są sparowane, więc liczymy test na różnicach: zmiana ${changeText(FX.change)} ms na gracza, p = ${pText(FIXED.pPairs)}. Wniosek o przyczynie wymaga jeszcze wykluczenia innych zmian z tego tygodnia (np. grupy porównawczej).`,
  hints: ['Najpierw ustal, jakie dane mamy: te same osoby czy różne.', 'Para usuwa różnice między graczami. Czego nie usuwa?', 'Poprawki: zdanie z testem Welcha zamień na test na różnicach; zdanie o skróceniu czasu klatki osłab do „czas klatki spadł w tym tygodniu”.'],
  explanation: 'Błędne są zdania o teście Welcha (zły test i zły wniosek z dużego p) i o przyczynie (para nie usuwa zmian w czasie).',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

// ───────────────────────────── 5. kiedy parowanie pomaga ─────────────────────────────

const z5: ChoiceTask = {
  kind: 'wybor', id: '8.C0-z5', title: 'Kiedy parowanie pomaga najbardziej',
  prompt: 'Kiedy parowanie pomoże najbardziej?',
  options: [
    { id: 'rozne', text: 'Gdy jednostki bardzo różnią się między sobą, a każda jest stała w czasie.', correct: true, why: 'Wtedy korelacja przed–po jest wysoka i duża część rozrzutu znosi się w różnicy.' },
    { id: 'duzo', text: 'Gdy jednostek jest dużo.', correct: false, why: 'Kusi, bo więcej danych zawsze pomaga. Ale liczba jednostek nic nie mówi o korelacji przed–po, od której zależy zysk z par.' },
    { id: 'duza-zmiana', text: 'Gdy zmiana jest duża.', correct: false, why: 'Kusi, bo dużą zmianę łatwo wykryć. Ale dużą zmianę widać i bez par, a zysk z par zależy od szumu, nie od sygnału.' },
    { id: 'niezalezne', text: 'Gdy pomiary przed i po są niezależne.', correct: false, why: 'Kusi, bo niezależność brzmi jak zaleta. Ale przy korelacji 0 para nie zmniejsza szumu, a traci stopnie swobody.' },
  ],
  hints: ['Pomyśl, co znosi się w różnicy w parze.', 'Wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja. Kiedy kowariancja jest duża?', 'Kowariancja jest duża, gdy jednostki różnią się stale między sobą: szybki zostaje szybki, wolny zostaje wolny.'],
  explanation: `Para pomaga tyle, ile wynosi zmienność między jednostkami. W lekcji korelacja ${rhoText(FIXED.r)} zmniejszyła szum ${fmtNum(FX.seGroups / FX.sePairs, 1)}-krotnie, a przy korelacji 0 para nic nie dała.`,
  samples: { correct: ['rozne'], wrong: ['niezalezne'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
