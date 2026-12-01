// Lekcja 10.6 — zadania: próg na budżet (manipulacja), odsetek prawdziwych alarmów, czas wykrycia CUSUM, dobór metody, znajdź błąd.
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, ManipulationTask, MethodTask, NumericTask, PredictTask, FindErrorTask, Task } from '../../engine/types';
import {
  BASE_WEEKS, CUSUM_H, CUSUM_K, H_WEEK, INCIDENT_DAY, K_BUDGET, K_FINAL, K_OLD, NOISE_SD, NO_EVENTS, STEP_HOUR,
  STEP_SIZE, TOTAL_SD, cusumArl, stepNo, expectedFalse, expectedShown, hourAlarmChance, hourName, hoursToAlarm, roundTo, tailShown,
} from './model';
import { boardOf, boardScene, initBoard, runBoard, type Board, type BoardState } from './sandbox';
import { counter } from './scene';

const ARL1 = roundTo(cusumArl(STEP_SIZE / NOISE_SD), 1), ARL0 = Math.round(cusumArl(0)), CUS_WEEK = roundTo(H_WEEK / ARL0, 3);
const THR_ARL = roundTo(1 / roundTo(hourAlarmChance(K_BUDGET, STEP_SIZE / NOISE_SD), 4), 1);
const E_OLD = roundTo(expectedShown(K_OLD), 3), E_FINAL = roundTo(expectedShown(K_FINAL), 3);

// ───────────── 1. manipulacja: najniższy próg w budżecie ─────────────
export const Z1_STEP = 0.1, Z1_MIN = 2, Z1_MAX = 4;
const z1k = (env: Env): number => Math.round(Math.min(Z1_MAX, Math.max(Z1_MIN, Number(env.params.k ?? Z1_MIN))) / Z1_STEP) * Z1_STEP;
const z1Board = (env: Env): Partial<Board> => ({ mode: 'sezonowe', spread: 'mad', k: z1k(env), baseWeeks: BASE_WEEKS, memory: 0, ev: NO_EVENTS });
/** Najniższy k na siatce suwaka z oczekiwaniem ≤ 1 (liczone po wszystkich ustawieniach). */
export const Z1_ANSWER = (() => {
  for (let i = 0; i <= Math.round((Z1_MAX - Z1_MIN) / Z1_STEP); i++) { const k = roundTo(Z1_MIN + i * Z1_STEP, 1); if (expectedFalse(k) <= 1) return k; }
  return Z1_MAX;
})();
const z1Demo: Demo<BoardState> = {
  params: [{ id: 'k', label: 'próg k', kind: 'slider', default: Z1_MIN, min: Z1_MIN, max: Z1_MAX, step: Z1_STEP, format: (v) => fmtFixed(v, 1) }],
  init: (env) => initBoard(env, boardOf(env, z1Board(env))),
  view: (s, env) => {
    const b = boardOf(env, z1Board(env)), k = z1k(env), n = runBoard(s, b).a.alarms.length;
    return boardScene(s, b, `Tydzień bez zmian, progi sezonowe, rozrzut z MAD (jak w krokach ${stepNo('odporny')}–${stepNo('odpowiedz')}). Licznik: wzór i alarmy z tego tygodnia.`, {
      flat: true, mini: false, cusum: false,
      table: counter([['próg k', fmtFixed(k, 1)], ['oczekiwane na tydzień', `${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(k), 6)} = ${fmtFixed(expectedShown(k), 3)}`, true], ['alarmy w tym tygodniu', fmtInt(n)]]),
    });
  },
  intro: 'Przesuwaj próg k. Licznik pokazuje oczekiwaną liczbę fałszywych alarmów ze wzoru.',
};
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '10.6-z1', title: 'Próg na jeden fałszywy alarm tygodniowo',
  prompt: `Karta sprawdza ${fmtInt(H_WEEK)} godzin tygodniowo, granice w obie strony. **Ustaw najniższy próg k, przy którym oczekiwana liczba fałszywych alarmów nie przekracza jednego tygodniowo.**`,
  demo: z1Demo,
  check: (s, env) => {
    const k = z1k(env), e = expectedFalse(k), n = runBoard(s as BoardState, boardOf(env, z1Board(env))).a.alarms.length;
    const base = `Oczekiwanie ${fmtFixed(expectedShown(k), 3)} na tydzień; alarmy w tym tygodniu: ${fmtInt(n)}.`;
    if (e > 1) return { ok: false, status: `${base} Za dużo: podnieś próg.` };
    if (expectedFalse(roundTo(k - Z1_STEP, 1)) > 1) return { ok: true, status: `${base} To najniższy próg w budżecie.` };
    return { ok: false, status: `${base} Spełnia, ale niepotrzebnie wysoko: mniejsze zmiany umkną. Spróbuj niżej.` };
  },
  hints: [
    `Budżet ${fmtNum(1)} alarm na ${fmtInt(H_WEEK)} godzin to szansa ${fmtNum(1)} / ${fmtInt(H_WEEK)} na godzinę, po połowie na każdą stronę.`,
    `Ogon ${fmtNum(1)} / ${fmtInt(2 * H_WEEK)} = ${fmtPct(1 / (2 * H_WEEK), 2)} zaczyna się ok. ${fmtFixed(K_BUDGET, 2)} rozrzutu od środka.`,
    `Na suwaku co ${fmtNum(Z1_STEP)}: przy ${fmtFixed(Z1_ANSWER - Z1_STEP, 1)} oczekiwanie to ${fmtFixed(expectedShown(Z1_ANSWER - Z1_STEP), 3)}, przy ${fmtFixed(Z1_ANSWER, 1)} — ${fmtFixed(expectedShown(Z1_ANSWER), 3)}. Pierwsze spełniające to ${fmtFixed(Z1_ANSWER, 1)}.`,
  ],
  explanation: `Próg ${fmtFixed(K_BUDGET, 2)} daje dokładnie ok. 1 alarm, ale na suwaku co ${fmtNum(Z1_STEP)} najbliższe ustawienia to ${fmtFixed(Z1_ANSWER - Z1_STEP, 1)} (${fmtFixed(expectedShown(Z1_ANSWER - Z1_STEP), 3)} na tydzień, ponad budżet) i ${fmtFixed(Z1_ANSWER, 1)} (${fmtFixed(expectedShown(Z1_ANSWER), 3)}). Liczba alarmów w jednym tygodniu skacze (0, 1, 2…), więc budżet sprawdzamy wzorem, a nie jednym tygodniem.`,
  samples: { correct: { k: Z1_ANSWER }, wrong: { k: roundTo(Z1_ANSWER - Z1_STEP, 1) } },
};

// ───────────── 2. liczbowe: odsetek prawdziwych alarmów ─────────────
/** Dane zadania 2 inne niż w pułapce 3 (tam 0,5 problemu tygodniowo i czułość 80%), żeby wyniku nie dało się odczytać z pułapki. */
export const Z2_PROBLEMS = 1, Z2_SENS = 0.7;
const TAIL3 = roundTo(tailShown(K_FINAL), 5), FAL = roundTo(H_WEEK * 2 * TAIL3, 4), TRU = roundTo(Z2_PROBLEMS * Z2_SENS, 1);
const SHARE = (TRU / (TRU + FAL)) * 100, ONE_SIDE = (TRU / (TRU + roundTo(H_WEEK * TAIL3, 4))) * 100;
export const Z2_ANSWER = SHARE;
const z2: NumericTask = {
  kind: 'liczbowe', id: '10.6-z2', title: 'Ile alarmów jest prawdziwych', unit: '%',
  prompt: `Karta z progiem ${fmtNum(K_FINAL)} rozrzuty (w obie strony) sprawdza ${fmtInt(H_WEEK)} godzin tygodniowo; szum wychodzi ponad ${fmtNum(K_FINAL)} rozrzuty w jedną stronę z szansą ${fmtFixed(TAIL3, 5)}. Prawdziwe problemy zdarzają się średnio ${Z2_PROBLEMS === 1 ? 'raz' : `${fmtNum(Z2_PROBLEMS)} raza`} w tygodniu, a karta łapie ${fmtPct(Z2_SENS)} z nich. **Jaki odsetek alarmów jest prawdziwy?**`,
  answer: SHARE, tolerance: 1, answerText: fmtPct(SHARE / 100, 1),
  mistakes: [
    { value: Z2_SENS * 100, tolerance: 0.5, message: 'To czułość: szansa alarmu, gdy problem jest. Pytanie jest odwrotne: jaka część alarmów to problemy.' },
    { value: (1 - 2 * TAIL3) * 100, tolerance: 0.5, message: 'To szansa, że zdrowa godzina nie da alarmu. Policz alarmy obu rodzajów w tygodniu.' },
    { value: ONE_SIDE, tolerance: 1, message: 'Fałszywe alarmy policzone tylko z jednej strony. Granice są po obu stronach.' },
  ],
  hints: [
    'Policz, ile alarmów obu rodzajów przypada średnio na tydzień.',
    `Fałszywe: ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(TAIL3, 5)} = ${fmtFixed(FAL, 4)}; prawdziwe: ${fmtNum(Z2_PROBLEMS)} × ${fmtNum(Z2_SENS)} = ${fmtNum(TRU)}.`,
    `odsetek prawdziwych = ${fmtNum(TRU)} / (${fmtNum(TRU)} + ${fmtFixed(FAL, 4)}) = ${fmtNum(TRU)} / ${fmtFixed(TRU + FAL, 4)} = ${fmtPct(SHARE / 100, 1)}`,
  ],
  solution: [
    `fałszywe alarmy na tydzień = liczba sprawdzeń × 2 × szansa ponad ${fmtNum(K_FINAL)} = ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(TAIL3, 5)} = ${fmtFixed(FAL, 4)}`,
    `prawdziwe alarmy na tydzień = problemy × czułość = ${fmtNum(Z2_PROBLEMS)} × ${fmtNum(Z2_SENS)} = ${fmtNum(TRU)}`,
    `odsetek prawdziwych = prawdziwe / (prawdziwe + fałszywe) = ${fmtNum(TRU)} / ${fmtFixed(TRU + FAL, 4)} = ${fmtPct(SHARE / 100, 1)}`,
  ],
  explanation: `Nawet przy wysokim progu ${fmtPct(1 - SHARE / 100)} alarmów jest fałszywych, bo prawdziwe problemy są rzadkie: to [[częstość bazowa]] z lekcji 2.7.`,
  samples: { correct: fmtNum(roundTo(SHARE, 1), 1), wrong: fmtNum(Z2_SENS * 100) },
};

// ───────────── 3. predykcja: po ilu godzinach CUSUM ─────────────
/** Zadanie 3: przesunięcie 2 rozrzuty (inne niż w krokach 7–8, gdzie wynik dla 1 rozrzutu pada wprost). */
export const Z3_STEP = 2 * STEP_SIZE;
const Z3_SD = Z3_STEP / NOISE_SD, Z3_GROWTH = Z3_SD - CUSUM_K, Z3_GUESS = CUSUM_H / Z3_GROWTH;
export const Z3_ARL = roundTo(cusumArl(Z3_SD), 1);
const Z3_THR_ARL = roundTo(1 / roundTo(hourAlarmChance(K_BUDGET, Z3_SD), 4), 1);
/** Wynik z lekcji dla przesunięcia o 1 rozrzut (nazwana pomyłka). */
const ARL1_ROUND = Math.round(ARL1);
const z3Board: Partial<Board> = { mode: 'sezonowe', spread: 'mad', k: K_BUDGET, baseWeeks: BASE_WEEKS, memory: 0, ev: { incident: false, step: Z3_STEP, spike: false } };
export function cusumGuessVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - ARL1_ROUND) < 1) return 'daleko';
  if (g >= 3 && g <= 5) return 'trafione';
  return g >= 2 && g <= 8 ? 'blisko' : 'daleko';
}
const z3: PredictTask = {
  kind: 'predykcja', id: '10.6-z3', title: 'Po ilu godzinach alarmuje CUSUM',
  prompt: `Od ${hourName(STEP_HOUR)} czas klatki rośnie o ${fmtNum(Z3_STEP)} ms, czyli o ${fmtNum(Z3_SD)} rozrzuty szumu. Karta CUSUM dodaje co godzinę odchylenie w rozrzutach minus luz ${fmtNum(CUSUM_K)} i alarmuje, gdy suma przekroczy ${fmtNum(CUSUM_H)}. **Po ilu godzinach średnio zaalarmuje?**`,
  input: { type: 'number', min: 0, max: H_WEEK, step: 1, unit: 'h', format: (v) => `${fmtNum(v, 1)} h` },
  hints: ['Pomyśl, o ile średnio rośnie suma w jednej godzinie po zmianie.', `Średnio odchylenie to ${fmtNum(Z3_SD)} rozrzuty, a luz zabiera ${fmtNum(CUSUM_K)}.`, `${fmtNum(Z3_SD)} − ${fmtNum(CUSUM_K)} = ${fmtNum(Z3_GROWTH)} na godzinę; ${fmtNum(CUSUM_H)} / ${fmtNum(Z3_GROWTH)} ≈ ${fmtNum(Z3_GUESS, 1)} h; dokładny rachunek daje ok. ${fmtNum(Math.round(Z3_ARL))} h.`],
  explanation: `Suma rośnie średnio o ${fmtNum(Z3_GROWTH)} na godzinę, więc próg ${fmtNum(CUSUM_H)} przekracza po ok. ${fmtNum(Z3_GUESS, 1)} godziny; dokładny rachunek (suma nie spada poniżej zera i szum ją szarpie) daje średnio ${fmtFixed(Z3_ARL, 1)}. Karta progowa z k = ${fmtFixed(K_BUDGET, 2)} czeka przy tak dużej zmianie średnio ${fmtFixed(Z3_THR_ARL, 1)} godziny: przy ${fmtNum(Z3_SD)} rozrzutach obie karty reagują podobnie szybko, a CUSUM wygrywa wyraźnie dopiero przy małych zmianach.`,
  demo: {
    params: [],
    init: (env: Env) => initBoard(env, boardOf(env, z3Board)),
    view: (s: BoardState, env: Env) => boardScene(s, boardOf(env, z3Board), `Tydzień z pogorszeniem o ${fmtNum(Z3_STEP)} ms (przerywana kreska); ten sam szum, okres bazowy bez incydentu.`, { flat: true, mini: false, cusum: false }),
  },
  reveal: (answer, state, env) => {
    const g = Number(answer), verdict = cusumGuessVerdict(g), h = hoursToAlarm(runBoard(state as BoardState, boardOf(env, z3Board)).a.cusum.alarms);
    const draw = h === null ? 'W tym tygodniu karta CUSUM nie zaalarmowała do niedzieli.' : `W tym tygodniu karta CUSUM zaalarmowała po ${fmtCountCase(h, 'godzinie', 'godzinach')}; średnia z wielu tygodni to co innego niż jedno losowanie.`;
    const why = Math.abs(g - ARL1_ROUND) < 1 ? `To wynik dla przesunięcia o 1 rozrzut; przy ${fmtNum(Z3_SD)} rozrzutach suma rośnie ${krotnie(Z3_GROWTH / (STEP_SIZE / NOISE_SD - CUSUM_K), 0)} szybciej. `
      : g < 2 ? 'Jedna godzina nie wystarczy: suma musi narosnąć ponad próg. ' : g > 8 ? 'Suma rośnie co godzinę o więcej niż 1, nie trzeba czekać tak długo. ' : '';
    return { truthText: `średnio ${fmtFixed(Z3_ARL, 1)} h`, verdict, comment: `${why}Suma rośnie o ok. ${fmtNum(Z3_GROWTH)} na godzinę, więc próg ${fmtNum(CUSUM_H)} przekracza po ok. ${fmtNum(Z3_GUESS, 1)} godziny. ${draw}` };
  },
  samples: { correct: Math.round(Z3_ARL), wrong: ARL1_ROUND },
};

// ───────────── 4. dobierz metodę ─────────────
const BIG = 4, LEAK = 0.2;   // duży skok: 4 rozrzuty; wyciek: ms na dobę
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '10.6-z4', title: 'Która metoda alarmu',
  prompt: 'Dobierz metodę wykrywania anomalii do każdej sytuacji.',
  options: [
    { id: 'stale', label: 'karta progowa ze stałymi granicami' },
    { id: 'sezon', label: 'progi sezonowe' },
    { id: 'cusum', label: 'karta CUSUM' },
    { id: 'okno', label: 'odporny wynik z w ruchomym oknie' },
  ],
  scenarios: [
    { id: 'a', text: 'Liczba błędów serwera na minutę, bez rytmu dobowego; interesują tylko duże skoki.', correct: 'stale',
      why: `Bez rytmu jeden środek wystarczy, a duży skok (${fmtNum(BIG)} rozrzuty) wychodzi poza granice ± ${fmtNum(K_FINAL)} w pierwszej godzinie z szansą ${fmtPct(hourAlarmChance(K_FINAL, BIG))}.` },
    { id: 'b', text: 'Godzinowy czas klatki z silnym rytmem dobowym.', correct: 'sezon',
      why: `Rytm wliczony w rozrzut rozdyma pas: rozrzut spada mniej więcej o połowę, gdy każda godzina dostaje własny środek (dla prawdziwego rytmu i szumu tego świata z ${fmtFixed(TOTAL_SD, 2)} ms do ${fmtFixed(NOISE_SD, 2)} ms).` },
    { id: 'c', text: `Wyciek pamięci powoli podnosi czas klatki o ${fmtNum(LEAK)} ms na dobę.`, correct: 'cusum',
      why: `Mała trwała zmiana ginie w pojedynczej godzinie; suma nadwyżek ją zbiera. Przy przesunięciu o ${fmtNum(STEP_SIZE / NOISE_SD)} rozrzut karta CUSUM łapie je średnio po ${fmtFixed(ARL1, 1)} h, karta progowa po ${fmtFixed(THR_ARL, 1)} h.` },
    { id: 'd', text: 'Nowa strefa bez długiej historii; w danych bywają pojedyncze wyskoki.', correct: 'okno',
      why: `Nie ma ${fmtInt(BASE_WEEKS)} tygodni na okres bazowy, więc środek i rozrzut bierzemy z ostatnich godzin. Mediana i MAD nie dają się rozdmuchać wyskokom, jak przy incydencie z dnia ${fmtInt(INCIDENT_DAY)} w lekcji.` },
  ],
  hints: ['Zapytaj: czy jest rytm, czy zmiana jest duża czy mała, czy jest historia.', 'Mała trwała zmiana potrzebuje sumy wielu godzin; brak historii — ruchomego okna.', 'a — stałe granice; b — progi sezonowe; c — CUSUM; d — odporny wynik z w ruchomym oknie.'],
  explanation: 'Rytm odejmujemy progami sezonowymi, małe trwałe zmiany zbiera CUSUM, a bez historii i z wyskokami pomaga odporny wynik z w ruchomym oknie. Przy dużych skokach bez rytmu wystarczy prosta karta.',
  samples: { correct: { a: 'stale', b: 'sezon', c: 'cusum', d: 'okno' }, wrong: { a: 'cusum', b: 'sezon', c: 'stale', d: 'okno' } },
};

// ───────────── 5. znajdź błąd ─────────────
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.6-z5', title: 'Notatka o nowych alarmach',
  prompt: 'Które zdania notatki są błędne?',
  context: `Dyżurny opisuje nową konfigurację alarmów dla godzinowego czasu klatki (${fmtInt(H_WEEK)} sprawdzeń w tygodniu).`,
  segments: [
    { id: 's1', text: `Próg ${fmtNum(K_OLD)} odchylenia, ${fmtInt(H_WEEK)} sprawdzeń — fałszywe alarmy zdarzą się w ok. ${fmtPct(2 * tailShown(K_OLD))} tygodni.`, isError: true,
      why: `${fmtPct(2 * tailShown(K_OLD), 2)} to szansa na jedno sprawdzenie, nie na tydzień: ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(K_OLD), 6)} = ${fmtFixed(E_OLD, 3)} fałszywego alarmu na tydzień.` },
    { id: 's2', text: `Środek i rozrzut liczę z ${fmtInt(BASE_WEEKS)} tygodni, rozrzut z MAD, żeby incydent z ${fmtInt(INCIDENT_DAY)}. dnia go nie zawyżył.`, isError: false,
      why: 'Dobrze: odporny rozrzut nie daje się rozdmuchać kilku skrajnym godzinom (maskowanie).' },
    { id: 's3', text: `Dodałem CUSUM na danych minutowych bez sprawdzania autokorelacji — w teorii to ${fmtFixed(CUS_WEEK, 3)} alarmu tygodniowo.`, isError: true,
      why: `${fmtFixed(CUS_WEEK, 3)} zakłada niezależne punkty. Minuty mają pamięć, a CUSUM myli wspólną falę z przesunięciem i alarmuje wielokrotnie częściej (pułapka 1).` },
    { id: 's4', text: `Budżet dzielę: ${fmtFixed(E_FINAL, 3)} na kartę progową z k = ${fmtNum(K_FINAL)} i ${fmtFixed(CUS_WEEK, 3)} na CUSUM.`, isError: false,
      why: `Dobrze: ${fmtFixed(E_FINAL, 3)} + ${fmtFixed(CUS_WEEK, 3)} = ${fmtFixed(E_FINAL + CUS_WEEK, 3)}, mniej niż 1 na tydzień, o ile godziny są niezależne, a środek i rozrzut znane. Z oszacowanego okresu bazowego budżet trzeba sprawdzić symulacją.` },
  ],
  correctReasoning: `Fałszywe alarmy liczymy jako liczbę sprawdzeń × szansę wyjścia poza próg: przy ${fmtNum(K_OLD)} odchyleniach to ${fmtFixed(E_OLD, 3)} na tydzień, nie „${fmtPct(2 * tailShown(K_OLD))} tygodni”. Budżet karty CUSUM (${fmtFixed(CUS_WEEK, 3)}) obowiązuje tylko dla niezależnych punktów; przy danych z pamięcią trzeba ją najpierw usunąć albo sprawdzić budżet symulacją.`,
  hints: ['Policz: liczba sprawdzeń × szansa.', `Co zakłada liczba ${fmtFixed(CUS_WEEK, 3)}?`, 's1 myli szansę na sprawdzenie z szansą na tydzień; s3 pomija pamięć danych minutowych.'],
  explanation: 'Błędne są s1 i s3. Odporny rozrzut (s2) i podział budżetu (s4) są w porządku.',
  samples: { correct: ['s1', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
