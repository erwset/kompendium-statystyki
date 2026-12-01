import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { BOX, N_PROBES, N_RHYTHM, REPS, REPS_POISSON, RHYTHM_RANGE, SHARE, TRUTH, WAVE_X, bestEastCounts, plan, runSet, seStrata, spreadOf, type Method } from './model';
import { DIGITS_MS, DIGITS_SE, barScene } from './scene';

const SD_W = Number(TRUTH.west.sd.toFixed(1)), SD_E = Number(TRUTH.east.sd.toFixed(1));
const ms = (x: number): string => `${fmtFixed(x, DIGITS_MS)} ms`;

// ───────────────────────────── 1. manipulacja: przydział ─────────────────────────────

export const seAt = (nEast: number): number => seStrata(SD_W, SD_E, N_PROBES - nEast, nEast);
export const BEST_EAST = bestEastCounts(SD_W, SD_E, N_PROBES);
const SE_MIN = seAt(BEST_EAST[0]);

const allocDemo: Demo<{ nEast: number }> = {
  params: [{ id: 'wschod', label: 'Sond na wschodzie', kind: 'slider', default: N_PROBES / 2, min: 1, max: N_PROBES - 1, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ nEast: Math.min(N_PROBES - 1, Math.max(1, Math.round(Number(env.params.wschod ?? N_PROBES / 2)))) }),
  view: (s) => barScene(
    [{ key: 'w', label: 'zachód', value: N_PROBES - s.nEast, text: fmtInt(N_PROBES - s.nEast), color: 'orange' },
      { key: 'e', label: 'wschód', value: s.nEast, text: fmtInt(s.nEast), color: 'orange' }],
    [], N_PROBES, 'liczba sond', `Połowy mają równe objętości. Odchylenie pola: zachód ${fmtFixed(SD_W, 1)} ms, wschód ${fmtFixed(SD_E, 1)} ms.`, 10),
  readouts: (s) => [{ label: 'błąd standardowy ze wzoru', text: `${fmtFixed(seAt(s.nEast), 3)} ms`, value: seAt(s.nEast), strong: true }],
};
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '5.17-z1', title: 'Najlepszy podział sond',
  prompt: `Rozmieść ${fmtInt(N_PROBES)} sond między zachodnią a wschodnią połowę Areny tak, żeby błąd standardowy oszacowania średniej po objętości był najmniejszy. Odchylenie pola: zachód ${fmtFixed(SD_W, 1)} ms, wschód ${fmtFixed(SD_E, 1)} ms; każda połowa to ${fmtNum(SHARE * 100)}% objętości.`,
  demo: allocDemo,
  check: (state) => {
    const n = (state as { nEast: number }).nEast, v = seAt(n);
    return { ok: BEST_EAST.includes(n), status: `teraz ${fmtFixed(v, 3)} ms; najmniejszy możliwy ${fmtFixed(SE_MIN, 3)} ms` };
  },
  hints: [
    'Więcej sond tam, gdzie pole bardziej się zmienia.',
    'Liczba sond w połowie jest proporcjonalna do iloczynu udział objętości × odchylenie.',
    `${fmtNum(SHARE)} × ${fmtFixed(SD_W, 1)} = ${fmtFixed(SHARE * SD_W, 2)} i ${fmtNum(SHARE)} × ${fmtFixed(SD_E, 1)} = ${fmtFixed(SHARE * SD_E, 2)}; zachód = ${fmtInt(N_PROBES)} × ${fmtFixed(SHARE * SD_W, 2)} / ${fmtFixed(SHARE * (SD_W + SD_E), 2)} = ${fmtNum((N_PROBES * SD_W) / (SD_W + SD_E), 2)}, wschód = ${fmtInt(N_PROBES)} − ${fmtNum((N_PROBES * SD_W) / (SD_W + SD_E), 2)} = ${fmtNum((N_PROBES * SD_E) / (SD_W + SD_E), 2)}.`,
  ],
  explanation: `Przydział optymalny daje wschodowi ${fmtInt(BEST_EAST[0])} sond. Sąsiednie ustawienia są gorsze o niewiele (${fmtFixed(seAt(BEST_EAST[0] - 1), 4)} i ${fmtFixed(seAt(BEST_EAST[0] + 1), 4)} ms wobec ${fmtFixed(SE_MIN, 4)} ms), ale podział po równo daje aż ${fmtFixed(seAt(N_PROBES / 2), 3)} ms.`,
  samples: { correct: { wschod: BEST_EAST[0] }, wrong: { wschod: N_PROBES / 2 } },
};

// ───────────────────────────── 2. liczbowe: oszacowanie z wagami ─────────────────────────────

export const Z2 = { nW: 10, nE: 40, w: 18.3, e: 25.6 } as const;
export const Z2_ANSWER = SHARE * Z2.w + SHARE * Z2.e;
export const Z2_UNWEIGHTED = (Z2.nW * Z2.w + Z2.nE * Z2.e) / (Z2.nW + Z2.nE);
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.17-z2', title: 'Oszacowanie z dwóch połów', unit: 'ms',
  prompt: `Przy przydziale ${fmtInt(Z2.nW)} / ${fmtInt(Z2.nE)} (zachód / wschód) średnie sond wyszły: zachód ${fmtNum(Z2.w)} ms, wschód ${fmtNum(Z2.e)} ms. Połowy mają równe objętości. Jakie jest oszacowanie średniego czasu klatki po objętości Areny? Podaj z dokładnością do setnych.`,
  answer: Z2_ANSWER, tolerance: 0.01, answerText: `${fmtFixed(Z2_ANSWER, 2)} ms`,
  mistakes: [
    { value: Z2_UNWEIGHTED, message: 'To zwykła średnia ze wszystkich sond: wschód ma w niej większy głos niż zachód, choć obie połowy są równe.' },
    { value: Z2.w + Z2.e, message: 'To suma dwóch średnich. Brakuje mnożenia przez udziały objętości.' },
  ],
  hints: [
    'Liczba sond w połowie nie decyduje o jej wadze — decyduje objętość.',
    `Każda połowa ma udział ${fmtNum(SHARE)}.`,
    `oszacowanie = ${fmtNum(SHARE)} × ${fmtNum(Z2.w)} + ${fmtNum(SHARE)} × ${fmtNum(Z2.e)} = ${fmtNum(SHARE * Z2.w, 2)} + ${fmtNum(SHARE * Z2.e, 2)} = ${fmtFixed(Z2_ANSWER, 2)} ms`,
  ],
  solution: [
    'oszacowanie = udział zachodu × średnia sond zachodu + udział wschodu × średnia sond wschodu',
    `= ${fmtNum(SHARE)} × ${fmtNum(Z2.w)} + ${fmtNum(SHARE)} × ${fmtNum(Z2.e)} = ${fmtFixed(Z2_ANSWER, 2)} ms`,
  ],
  explanation: `Wagi biorą się z objętości, nie z liczby sond. Średnia ze wszystkich ${fmtInt(Z2.nW + Z2.nE)} sond dałaby ${fmtFixed(Z2_UNWEIGHTED, 2)} ms, bo wschód jest w próbie nadreprezentowany.`,
  samples: { correct: fmtFixed(Z2_ANSWER, 2), wrong: fmtFixed(Z2_UNWEIGHTED, 2) },
};

// ───────────────────────────── 3. predykcja: który sposób ─────────────────────────────

export const Z3_METHODS: Array<{ id: Method; label: string; short: string }> = [
  { id: 'losowo', label: 'losowo', short: 'losowo' }, { id: 'drganie', label: 'warstwowo z drganiem', short: 'drganie' },
  { id: 'poisson', label: 'dysk Poissona', short: 'Poisson' }, { id: 'halton', label: 'ciąg Haltona', short: 'Halton' },
];
export function spreadsFor(env: Env): Record<string, number> {
  return Object.fromEntries(Z3_METHODS.map((m) => [m.id, spreadOf(runSet(env, plan(m.id)).estimates)]));
}
interface Z3State { spreads: Record<string, number> | null; done: number }
const spreadDemo: Demo<Z3State> = {
  params: [],
  init: () => ({ spreads: null, done: 0 }),
  view: (s) => barScene(
    Z3_METHODS.map((m) => ({ key: m.id, label: m.short, value: s.spreads?.[m.id] ?? 0, text: s.spreads?.[m.id] === undefined ? '?' : `${fmtFixed(s.spreads[m.id], DIGITS_SE)} ms`, color: 'orange' })),
    [], 1, 'rozrzut oszacowania [ms]', `${fmtInt(N_PROBES)} sond bez podziału na połowy. Słupki pojawią się po powtórzeniach.`, 0.2),
  actions: [{
    id: 'wszystkie', label: `${fmtInt(REPS)} powtórzeń dla każdego sposobu`,
    *run(_s, env) {
      const spreads: Record<string, number> = {};
      for (const [i, m] of Z3_METHODS.entries()) {
        spreads[m.id] = spreadOf(runSet(env, plan(m.id)).estimates);
        if (i < Z3_METHODS.length - 1) yield { spreads: { ...spreads }, done: (i + 1) / Z3_METHODS.length };
      }
      return { spreads, done: 1 };
    },
    progress: (s) => s.done,
  }],
  intro: 'Najpierw wybierz odpowiedź, potem uruchom powtórzenia.',
};
const z3: PredictTask = {
  kind: 'predykcja', id: '5.17-z3', title: 'Który sposób rozrzuca najmniej',
  prompt: `Który sposób da najmniejszy rozrzut oszacowania przy ${fmtInt(N_PROBES)} sondach bez podziału na połowy?`,
  input: { type: 'choice', options: Z3_METHODS.map((m) => ({ id: m.id, text: m.label })) },
  demo: spreadDemo,
  hints: [
    'Losowe sondy potrafią się skupić i zostawić puste kieszenie.',
    'Trzy pozostałe sposoby rozkładają sondy równo; różnią się tym, jak bardzo równo.',
    `Odpowiedź da akcja powtórzeń: porównaj odchylenia oszacowań z ${fmtInt(REPS)} przebiegów (dysk Poissona: ${fmtInt(REPS_POISSON)}).`,
  ],
  explanation: 'Wszystkie trzy sposoby „równe, ale losowe” biją losowanie. Który z nich wygrywa, zależy od kształtu pola.',
  reveal: (answer, _state, env) => {
    const sp = spreadsFor(env), best = Z3_METHODS.filter((m) => sp[m.id] <= Math.min(...Object.values(sp)) + 1e-12).map((m) => m.id);
    const list = Z3_METHODS.map((m) => `${m.label} ${fmtFixed(sp[m.id], DIGITS_SE)}`).join(', ');
    const truthText = `${Z3_METHODS.filter((m) => best.includes(m.id)).map((m) => m.label).join(' i ')} (${list} ms)`;
    if (best.includes(answer as Method)) {
      return { truthText, verdict: 'trafione', comment: answer === 'halton'
        ? `Ciąg Haltona rozkłada sondy najrówniej, a losowe przesunięcie całego układu usuwa przesunięcie wyniku. Tu wygrywa wyraźnie, także dlatego, że jego punkty w osi x zgrały się z falą pola (fala mieści się w Arenie ${fmtInt((BOX.max[0] - BOX.min[0]) / WAVE_X)} razy). Przy innej fali przewaga jest mniejsza. Losowanie zostawia skupiska i dziury.`
        : 'Równe pokrycie z losowym położeniem daje najmniejszy rozrzut. Losowanie zostawia skupiska i dziury.' };
    }
    if (answer === 'losowo') return { truthText, verdict: 'daleko', comment: 'Losowanie jest uczciwe, ale ma największy rozrzut: sondy potrafią się skupić. Każdy sposób „równy, ale losowy” wypada lepiej.' };
    return { truthText, verdict: 'blisko', comment: 'Dobry kierunek: równe rozłożenie zmniejsza rozrzut. Który z trzech równych sposobów wygrywa, zależy od pola.' };
  },
  samples: { correct: 'halton', wrong: 'losowo' },
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '5.17-z4', title: 'Średnia czego?',
  prompt: 'Do każdego pytania dobierz, jak rozmieścić sondy.',
  options: [{ id: 'objetosc', label: 'po objętości' }, { id: 'powierzchnia', label: 'po powierzchni' }, { id: 'trasy', label: 'wzdłuż trajektorii graczy (ważone czasem)' }],
  scenarios: [
    { id: 'mgla', text: 'Ile pamięci zajmą efekty wolumetryczne mgły w Arenie?', correct: 'objetosc', why: 'Mgła wypełnia całą przestrzeń, więc liczy się każdy metr sześcienny po równo.' },
    { id: 'plynnosc', text: 'Jak płynna jest gra w miejscach, gdzie gracze naprawdę stoją?', correct: 'trasy', why: 'Pytanie dotyczy graczy: miejsca, gdzie przebywają dłużej, ważą więcej.' },
    { id: 'cienie', text: 'Ile kosztują cienie rzucane na podłogę i ściany?', correct: 'powierzchnia', why: 'Cienie leżą na powierzchniach; środek pustej przestrzeni nie ma tu znaczenia.' },
    { id: 'bot', text: 'Jakie średnie obciążenie zobaczy bot-kamera latająca losowo po strefie?', correct: 'objetosc', why: 'Bot odwiedza każdy fragment objętości z tą samą szansą, więc jego średnia to średnia po objętości.' },
  ],
  hints: [
    'Zapytaj, kto albo co „przeżywa” dany czas klatki.',
    'Mgła i bot zajmują całą przestrzeń; cienie leżą na powierzchniach.',
    'mgła → objętość; płynność dla graczy → trasy; cienie → powierzchnia; bot latający losowo → objętość.',
  ],
  explanation: 'Rozmieszczenie sond wynika z pytania. Ta sama Arena ma różne średnie dla objętości, powierzchni i tras graczy.',
  samples: { correct: { mgla: 'objetosc', plynnosc: 'trasy', cienie: 'powierzchnia', bot: 'objetosc' }, wrong: { mgla: 'trasy', plynnosc: 'objetosc', cienie: 'powierzchnia', bot: 'objetosc' } },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

export const BUDGET_MS = 25;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.17-z5', title: 'Raport z siatki',
  prompt: 'Wskaż błędne fragmenty raportu bota.',
  context: `Pole Areny ma falę powtarzającą się co ${fmtNum(WAVE_X)} m. Budżet czasu klatki: ${fmtInt(BUDGET_MS)} ms.`,
  segments: [
    { id: 's1', text: `Bot postawił ${fmtInt(N_RHYTHM)} sondy na siatce co ${fmtNum(WAVE_X)} m.`, isError: false, why: 'To opis tego, co zrobił bot — sam w sobie nie jest wnioskiem.' },
    { id: 's2', text: `Wynik ${ms(RHYTHM_RANGE[1])} jest pewny, bo siatka ma zero rozrzutu.`, isError: true, why: 'Zero rozrzutu to nie zero przesunięcia. Siatka zgodna z falą trafiła w jej grzbiety i powtarza ten sam błąd przy każdym przebiegu.' },
    { id: 's3', text: `Arena przekracza budżet ${fmtInt(BUDGET_MS)} ms.`, isError: true, why: `Wniosek z przesuniętego wyniku. Średnia po objętości to ${ms(TRUTH.volume)}, poniżej budżetu.` },
    { id: 's4', text: 'Wyłączamy efekty rzeźby.', isError: true, why: 'Decyzja oparta na błędnym wyniku; najpierw trzeba zmierzyć jeszcze raz.' },
  ],
  correctReasoning: `Siatka o kroku równym fali mierzy zawsze tę samą fazę fali. Trzeba ją przesunąć o losowy wektor albo dodać drganie; wtedy wynik wraca do prawdy ${ms(TRUTH.volume)}, poniżej budżetu ${fmtInt(BUDGET_MS)} ms.`,
  hints: [
    'Czy brak rozrzutu gwarantuje, że wynik jest dobry?',
    'Siatka zgodna z rytmem pola może się zgrać z jego grzbietami.',
    'Błędne są: „pewny, bo zero rozrzutu” oraz oba wnioski z tego wyniku.',
  ],
  explanation: 'Trzy ostatnie fragmenty stoją na jednym błędzie: zero rozrzutu wzięto za zero błędu.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
