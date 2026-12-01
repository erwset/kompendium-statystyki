/**
 * Zadania 9.2: R² z sum kwadratów, rozpoznawanie wykresów reszt, R² → typowy błąd, znajdź błąd we wnioskach.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { FindErrorTask, MethodTask, NumericTask, Task } from '../../engine/types';
import { ARENA_AVATARS, arenaScaled, fitModel, round, signString } from './model';
import { r2Text } from './scene';

// ───────────────────────────── 1. R² z sum kwadratów ─────────────────────────────

export const Z1_TSS = 3200, Z1_RSS = 1632, Z1_N = 200;
const z1Left = Z1_RSS / Z1_TSS;
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.2-z1', title: 'R² z dwóch sum',
  prompt: `${fmtInt(Z1_N)} sesji w Galerii. Całkowita suma kwadratów czasu klatki wynosi ${fmtInt(Z1_TSS)} ms², a suma kwadratów reszt po dopasowaniu prostej od liczby obiektów — ${fmtInt(Z1_RSS)} ms². Ile wynosi R²? Podaj z dwoma miejscami po przecinku.`,
  answer: 1 - z1Left, tolerance: 0.005, answerText: fmtFixed(1 - z1Left, 2),
  mistakes: [
    { value: z1Left, tolerance: 0.005, message: 'To część rozrzutu, która została. R² to część, która zniknęła.' },
    { value: Z1_TSS / Z1_RSS, tolerance: 0.01, message: 'Dzielenie jest odwrócone, a R² nie może przekroczyć 1.' },
  ],
  hints: [
    'R² = 1 − to, co zostało / to, co było.',
    `Zostało ${fmtInt(Z1_RSS)} z ${fmtInt(Z1_TSS)}: ${fmtInt(Z1_RSS)} / ${fmtInt(Z1_TSS)} = ${fmtFixed(z1Left, 2)}.`,
    `R² = 1 − ${fmtInt(Z1_RSS)} / ${fmtInt(Z1_TSS)} = ${fmtFixed(1 - z1Left, 2)} (bo ${fmtInt(Z1_RSS)} / ${fmtInt(Z1_TSS)} = ${fmtFixed(z1Left, 2)})`,
  ],
  solution: [`R² = 1 − suma kwadratów reszt / całkowita suma kwadratów = 1 − ${fmtInt(Z1_RSS)} / ${fmtInt(Z1_TSS)} = ${fmtFixed(1 - z1Left, 2)}`],
  explanation: `Prosta zabrała ${fmtPct(1 - z1Left)} rozrzutu wokół średniej, a ${fmtPct(z1Left)} zostało w resztach.`,
  samples: { correct: fmtFixed(1 - z1Left, 2), wrong: fmtFixed(z1Left, 2) },
};

// ───────────────────────────── 2. wykresy reszt ─────────────────────────────

const ARENA_SIGNS = signString(ARENA_AVATARS, fitModel(arenaScaled()).residuals);
export const FUNNEL_LO = 300, FUNNEL_HI = 900;
export const RUN_POS = 9, RUN_NEG = 11;
const z2: MethodTask = {
  kind: 'dobierz-metode', id: '9.2-z2', title: 'Co mówi wykres reszt',
  prompt: 'Cztery wykresy reszt, każdy dla prostej dopasowanej do innych danych. Do każdego dobierz diagnozę.',
  options: [
    { id: 'ok', label: 'model w porządku' },
    { id: 'ksztalt', label: 'zły kształt — dodaj krzywiznę (zob. 9.12)' },
    { id: 'lejek', label: 'rozrzut rośnie z x — przedziały kłamią (zob. 9.5)' },
    { id: 'czas', label: 'reszty zależą od kolejności w czasie (zob. 8.G3)' },
  ],
  scenarios: [
    { id: 'a', text: '200 sesji, czas klatki od liczby obiektów. Reszty tworzą poziomą wstęgę wokół zera, równie szeroką na całej osi x, bez łuku i bez serii.', correct: 'ok',
      why: 'Na wykresie nie ma żadnego wzoru: ani łuku, ani lejka, ani serii. Prosta złapała kształt, w resztach został sam szum.' },
    { id: 'b', text: `Arena, czas klatki od liczby awatarów. Znaki reszt od lewej: ${ARENA_SIGNS}.`, correct: 'ksztalt',
      why: 'Łuk: dodatnie na skrajach, ujemne w środku. Prosta systematycznie zaniża skraje i zawyża środek, więc psuje przewidywania, zwłaszcza na brzegach i poza danymi.' },
    { id: 'c', text: `Czas klatki od liczby obiektów. Reszty przy ${fmtInt(FUNNEL_HI)} obiektach rozchodzą się ${krotnie(FUNNEL_HI / FUNNEL_LO)} szerzej niż przy ${fmtInt(FUNNEL_LO)}, a środek wstęgi leży na zerze.`, correct: 'lejek',
      why: 'Lejek: środek w porządku, ale rozrzut rośnie z x. Prosta może być dobra, za to zwykłe przedziały i błędy standardowe zakładają jeden rozrzut dla wszystkich — tu kłamią.' },
    { id: 'd', text: `Jedna długa sesja, minutowy FPS. Reszty ułożone według minuty: najpierw ${fmtCount(RUN_POS, 'dodatnia', 'dodatnie', 'dodatnich')} z rzędu, potem ${fmtCount(RUN_NEG, 'ujemna', 'ujemne', 'ujemnych')}, potem znów długa seria dodatnich.`, correct: 'czas',
      why: 'Długie serie jednego znaku w kolejności czasu: sąsiednie minuty są do siebie podobne. Pomiary nie są niezależne, więc model wierzy, że ma więcej informacji, niż ma naprawdę.' },
  ],
  hints: [
    'Szukaj jednego z trzech wzorów: łuku, lejka albo długich serii w czasie.',
    'Łuk dotyczy kształtu (przewidywania), lejek — szerokości rozrzutu (przedziały), serie w czasie — niezależności pomiarów.',
    'a — brak wzoru, w porządku; b — łuk, zły kształt; c — lejek, rozrzut rośnie; d — serie w kolejności minut, zależność od czasu.',
  ],
  explanation: 'Wykres reszt zadaje trzy pytania: czy kształt pasuje (łuk), czy rozrzut jest stały (lejek) i czy pomiary są niezależne (serie w czasie). Bezładna wstęga odpowiada „tak” na wszystkie trzy.',
  samples: { correct: { a: 'ok', b: 'ksztalt', c: 'lejek', d: 'czas' }, wrong: { a: 'ok', b: 'lejek', c: 'ksztalt', d: 'czas' } },
};

// ───────────────────────────── 3. R² → typowy błąd ─────────────────────────────

export const Z3_FROM = 0.49, Z3_TO = 0.64;
const z3Before = Math.sqrt(1 - Z3_FROM), z3After = Math.sqrt(1 - Z3_TO), z3Ratio = z3After / z3Before;
const z3: NumericTask = {
  kind: 'liczbowe', id: '9.2-z3', title: 'O ile mniejszy błąd', unit: '%',
  prompt: `Po dodaniu klasy sprzętu R² modelu czasu klatki wzrosło z ${fmtNum(Z3_FROM)} do ${fmtNum(Z3_TO)}. O ile procent zmalał typowy rozmiar reszty (odchylenie reszt)? Podaj w procentach, w zaokrągleniu do całości.`,
  answer: (1 - z3Ratio) * 100, tolerance: 0.5, answerText: fmtPct(1 - z3Ratio),
  mistakes: [
    { value: (Z3_TO - Z3_FROM) * 100, tolerance: 0.3, message: 'To przyrost R² w punktach procentowych. Typowy błąd zależy od pierwiastka z tego, co zostało.' },
    { value: (1 - (1 - Z3_TO) / (1 - Z3_FROM)) * 100, tolerance: 0.5, message: 'To porównanie części, które zostały, bez pierwiastka. Odchylenie reszt to pierwiastek z tej części.' },
  ],
  hints: [
    'Typowa reszta = odchylenie y × √(1 − R²). Odchylenie y się nie zmienia.',
    `√(1 − ${fmtNum(Z3_FROM)}) = √${fmtNum(1 - Z3_FROM)} = ${fmtFixed(z3Before, 3)}, √(1 − ${fmtNum(Z3_TO)}) = √${fmtNum(1 - Z3_TO)} = ${fmtFixed(z3After, 3)}.`,
    `${fmtFixed(z3After, 3)} / ${fmtFixed(z3Before, 3)} = ${fmtFixed(z3Ratio, 3)}, czyli typowy błąd jest mniejszy o ${fmtPct(1 - z3Ratio)}.`,
  ],
  solution: [
    `przed: √(1 − ${fmtNum(Z3_FROM)}) = ${fmtFixed(z3Before, 3)} odchylenia y; po: √(1 − ${fmtNum(Z3_TO)}) = ${fmtFixed(z3After, 3)} odchylenia y`,
    `${fmtFixed(z3After, 3)} / ${fmtFixed(z3Before, 3)} = ${fmtFixed(z3Ratio, 3)} → mniej o ${fmtPct(1 - z3Ratio)}`,
  ],
  explanation: `R² wzrosło o ${fmtInt((Z3_TO - Z3_FROM) * 100)} punktów procentowych, ale typowy błąd przewidywania maleje tylko o ${fmtPct(1 - z3Ratio)}: liczy się pierwiastek z części, która została.`,
  samples: { correct: fmtPct(1 - z3Ratio), wrong: fmtInt((Z3_TO - Z3_FROM) * 100) },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const ARENA_FIT = fitModel(arenaScaled()), ARENA_N = ARENA_AVATARS.length;
const ARENA_R2 = r2Text(ARENA_FIT.r2), ARENA_PCT = fmtPct(round(ARENA_FIT.r2, 2));
export const OBJ_R2 = 0.49, OBJ_N = 200;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.2-z4', title: 'Raport o modelu awatarów',
  prompt: 'Zaznacz wszystkie fragmenty z błędem.',
  context: `Model awatarów w Arenie: ${fmtCount(ARENA_N, 'sesja', 'sesje', 'sesji')}, prosta, R² = ${ARENA_R2}.`,
  segments: [
    { id: 's1', text: `Prosta wyjaśnia ${ARENA_PCT} rozrzutu czasu klatki wokół średniej w tych danych.`, isError: false, why: 'Tak właśnie czyta się R²: część rozrzutu wokół średniej, która zniknęła po dopasowaniu — w tych danych.' },
    { id: 's2', text: `Skoro R² = ${ARENA_R2}, przewidywania będą trafne w ${ARENA_PCT} przypadków.`, isError: true, why: 'R² nie jest odsetkiem trafień. Mówi o części sumy kwadratów, a nie o tym, jak często przewidywanie trafia.' },
    { id: 's3', text: `Wykres reszt pokazuje łuk, ale przy R² ${ARENA_R2} to bez znaczenia.`, isError: true, why: 'Łuk znaczy, że prosta myli się systematycznie: zaniża skraje i zawyża środek, a poza danymi myli się coraz bardziej.' },
    { id: 's4', text: `Dla porównania model obiektów ma R² ${fmtNum(OBJ_R2)} na ${fmtInt(OBJ_N)} sesjach, więc jest gorszy do wszystkiego.`, isError: true, why: 'R² z różnych danych (inny zakres x, inna liczba sesji) nie da się porównać wprost, a niskie R² nie znaczy, że nachylenie jest nieprzydatne.' },
    { id: 's5', text: 'Po dodaniu awatarów² reszty nie mają wzoru.', isError: false, why: 'To prawda: krzywa łapie kształt, łuk znika z reszt.' },
  ],
  correctReasoning: `R² = ${ARENA_R2} znaczy tylko, że prosta zabrała tyle rozrzutu wokół średniej w tych ${fmtCountCase(ARENA_N, 'sesji', 'sesjach')}. Nie jest odsetkiem trafień. Łuk w resztach mówi, że kształt jest zły — z kolumną awatary² znika. R² modelu obiektów pochodzi z innych danych i nie mówi, który model jest „gorszy”.`,
  hints: ['Czym jest R² — odsetkiem czego?', 'Co mówi łuk w resztach o przewidywaniach na skrajach?', 'Błędne są: odsetek trafień (s2), lekceważenie łuku (s3) i porównanie R² z innych danych (s4).'],
  explanation: 'R² mierzy część rozrzutu, która zniknęła w tych danych. O kształcie mówi wykres reszt, a R² z różnych zbiorów nie porównuje modeli.',
  samples: { correct: ['s2', 's3', 's4'], wrong: ['s2', 's5'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
