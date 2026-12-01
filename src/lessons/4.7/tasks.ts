/**
 * Lekcja 4.7 — zadania: manipulacja (XOR z przesuniętą kopią), obrót w prawo, które działania da się cofnąć,
 * predykcja różnicy po kroku xorshift, znajdź błąd w zapytaniach na kolumnie `flagi`.
 */
import { fmtCount, fmtInt } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, ParamDef, Params, PredictTask, Task } from '../../engine/types';
import { formatBinary, fromBits, hammingDistance, toBits } from '../../stats/generators';
import {
  BIT_BOT, BIT_CLIP, MASK_BOT, MASK_CLIP, STREAM_TASK, TP_BIT, TP_DIFF, TP_SHIFT, TP_TRUTH, TROT, TROT_LEFT, TROT_RESULT, TROT_REVERSED, TROT_SHR,
  TX, TX_RESULT, TX_SHIFT, TX_SHR, W, applyOp, litBits, litWeights, nibbles,
} from './model';
import { CAM_SMALL, changedCols, rowsScene, type Layout } from './scene';

const n = (v: number): string => fmtInt(v);
const bin = (v: number): string => `\`${nibbles(v)}\``;
const sumText = (v: number): string => litWeights(v).map(n).join(' + ');
export const LTASK: Layout = { cam: CAM_SMALL, xl: -8.0, xr: 1.0, labelX: 2.3, ys: [4.4, 0.6, -3.2], line: 1.15 };

// ───────────────────────────── 1. manipulacja ─────────────────────────────

const toggles: ParamDef[] = Array.from({ length: W }, (_, i) => ({ id: `r${W - 1 - i}`, label: `Wynik: lampka ${W - 1 - i}`, kind: 'toggle', default: false }));
const paramsFor = (v: number): Params => Object.fromEntries(toBits(v, W).map((b, i) => [`r${W - 1 - i}`, b === 1]));
const manipDemo: Demo<{ v: number }> = {
  params: toggles,
  init: (env) => ({ v: fromBits(Array.from({ length: W }, (_, i) => (env.params[`r${W - 1 - i}`] ? 1 : 0))) }),
  view: ({ v }) =>
    rowsScene(
      [
        { name: 'x', value: TX },
        { name: `x przesunięte w prawo o ${n(TX_SHIFT)}`, value: TX_SHR, cover: true },
        { name: 'wynik (Twoje lampki)', value: v },
      ],
      LTASK,
      { caption: 'Rząd przesuniętej kopii jest zakryty — przesuń w głowie. Przełączniki ustawiają dolny rząd.', weights: true, op: { row: 1, text: 'XOR' } },
    ),
  readouts: ({ v }) => [{ label: 'ustawione', text: `${nibbles(v)} = ${n(v)}`, value: v }],
};
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '4.7-z1', title: 'XOR z przesuniętą kopią',
  prompt: `x = ${bin(TX)}. Ustaw lampki wyniku \`x XOR (x przesunięte w prawo o ${n(TX_SHIFT)})\`.`,
  demo: manipDemo,
  check: (state) => {
    const v = (state as { v: number }).v;
    const match = W - hammingDistance(v, TX_RESULT);
    const ok = v === TX_RESULT;
    return { ok, status: `${ok ? 'Zgadza się. ' : ''}Ustawione: ${bin(v)} = ${n(v)}; lampek zgodnych z wynikiem: ${n(match)} z ${n(W)}.` };
  },
  hints: [
    `Najpierw przesuń: każda lampka idzie o ${n(TX_SHIFT)} miejsca w prawo, ${n(TX_SHIFT)} skrajne prawe wypadają, z lewej wchodzą zera.`,
    `Przesunięte x to ${bin(TX_SHR)}. Teraz XOR: wynik świeci tam, gdzie lampki są różne.`,
    `${bin(TX)} XOR ${bin(TX_SHR)} = ${bin(TX_RESULT)}, czyli ${sumText(TX_RESULT)} = ${n(TX_RESULT)}.`,
  ],
  explanation: `Przesunięte x to ${bin(TX_SHR)}; XOR z x daje ${bin(TX_RESULT)} = ${n(TX_RESULT)}. To jeden ruch xorshift na ${n(W)} lampkach.`,
  samples: { correct: paramsFor(TX_RESULT), wrong: paramsFor(0) },
};

// ───────────────────────────── 2. obrót w prawo ─────────────────────────────

const TX_BITS = formatBinary(TX, W);
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.7-z2', title: 'Obrót w prawo',
  prompt: `Obróć x = ${bin(TX)} (${n(TX)}) w prawo o ${n(TROT)}. Jaka liczba wyjdzie?`,
  answer: TROT_RESULT, tolerance: 0.5, answerText: `${n(TROT_RESULT)} (${bin(TROT_RESULT)})`,
  mistakes: [
    { value: TROT_SHR, message: 'To przesunięcie w prawo: lampki z prawej wypadły. Przy obrocie wracają na lewy koniec.' },
    { value: TROT_LEFT, message: 'To obrót w lewo. Obróć w drugą stronę: lampki z prawego końca idą na lewy.' },
    { value: TROT_REVERSED, message: 'To lampki x zapisane od tyłu. Obrót nie odwraca kolejności, tylko przesuwa lampki po kole.' },
  ],
  hints: [
    'Przy obrocie lampki z prawego końca wracają na lewy.',
    `Ostatnie ${n(TROT)} lampki \`${TX_BITS.slice(W - TROT)}\` idą na początek, reszta \`${TX_BITS.slice(0, W - TROT)}\` przesuwa się w prawo.`,
    `${bin(TROT_RESULT)} = ${sumText(TROT_RESULT)} = ${n(TROT_RESULT)}`,
  ],
  solution: [
    `Obrót w prawo o ${n(TROT)}: lampki \`${TX_BITS.slice(W - TROT)}\` z prawego końca przechodzą na lewy, reszta \`${TX_BITS.slice(0, W - TROT)}\` przesuwa się w prawo.`,
    `${bin(TROT_RESULT)} = ${sumText(TROT_RESULT)} = ${n(TROT_RESULT)}`,
  ],
  explanation: `Obrót niczego nie gubi: wynik ${bin(TROT_RESULT)} ma tyle samo zapalonych lampek co x. Obrót w lewo o ${n(TROT)} wróciłby do ${n(TX)}.`,
  demo: {
    params: [],
    init: () => ({}),
    view: () => rowsScene([{ name: 'x', value: TX }], { ...LTASK, ys: [1] }, { caption: `x przed obrotem. Wagi nad lampkami, numery pod nimi.`, weights: true, numbersUnder: 0 }),
  },
  samples: { correct: n(TROT_RESULT), wrong: n(TROT_SHR) },
};

// ───────────────────────────── 3. które działania da się cofnąć ─────────────────────────────

const z3: ChoiceTask = {
  kind: 'wybor', id: '4.7-z3', title: 'Które działania da się cofnąć', multiple: true,
  prompt: `Które działania na ${n(W)} lampkach da się cofnąć, znając tylko wynik? Zaznacz wszystkie.`,
  options: [
    { id: 'a', text: 'przesunięcie w lewo o 3', correct: false, why: 'Kusi, bo „przesunę z powrotem”. Ale trzy lampki z lewej wypadły i nie wiadomo, jakie były.' },
    { id: 'b', text: 'obrót w lewo o 3', correct: true, why: 'Tak: obrót w prawo o 3 odtwarza wejście, bo żadna lampka nie zginęła.' },
    { id: 'c', text: 'XOR ze stałą maską', correct: true, why: 'Tak: ten sam XOR jeszcze raz przełącza lampki z powrotem.' },
    { id: 'd', text: 'AND z maską `0000 0111`', correct: false, why: 'Kusi, bo maska jest znana. Ale pięć lampek zgasło na zawsze i nie wiadomo, które świeciły.' },
    {
      id: 'e', text: '`x XOR (x przesunięte w prawo o 2)`', correct: true,
      why: 'Tak, choć kusi odpowiedź „nie”, bo jest przesunięcie. Dwie najwyższe lampki wyniku to lampki x (z lewej weszły zera); z nich odtwarzamy dwie następne, potem kolejne — krok po kroku. Dlatego xorshift w lekcji 4.8 nie gubi stanów.',
    },
  ],
  hints: [
    'Działanie da się cofnąć, gdy żadne dwa różne wejścia nie dają tego samego wyniku.',
    'Przesunięcie i AND gaszą lampki na zawsze. Obrót i XOR ze stałą tylko przestawiają albo przełączają.',
    'Da się cofnąć: obrót (obrotem w drugą stronę), XOR ze stałą (tym samym XOR) i `x XOR (x >> 2)` (od najwyższych lampek w dół). Nie da się: przesunięcia i AND z maską `0000 0111`.',
  ],
  explanation: 'Cofnąć się da, gdy nic nie ginie. Obrót i XOR ze stałą tylko przestawiają lub przełączają lampki. `x XOR (x >> 2)` też: najwyższe lampki wyniku to lampki x, a z nich krok po kroku odtwarzamy resztę.',
  samples: { correct: ['b', 'c', 'e'], wrong: ['a', 'b'] },
};

// ───────────────────────────── 4. predykcja: różnica po kroku xorshift ─────────────────────────────

interface PairState { a: number; b: number }
const step = (x: number): number => x ^ applyOp('shl', x, 0, TP_SHIFT, W);
const pairDemo: Demo<PairState> = {
  params: [],
  init: (env) => {
    const a = env.rng(STREAM_TASK).int(0, 2 ** W - 1);
    return { a, b: a ^ (2 ** TP_BIT) };
  },
  view: ({ a, b }) =>
    rowsScene(
      [
        { name: 'a', value: a },
        { name: 'b', value: b },
        { name: 'różnica wejść (a XOR b)', value: a ^ b, halo: changedCols(0, a ^ b) },
      ],
      LTASK,
      { caption: `Przykładowe a i b: różnią się tylko lampką ${n(TP_BIT)}.`, weights: true },
    ),
};
const z4: PredictTask = {
  kind: 'predykcja', id: '4.7-z4', title: 'Jak rozlewa się jedna lampka',
  prompt: `Stany a i b różnią się tylko lampką ${n(TP_BIT)}. O ile lampek będą się różnić \`a XOR (a przesunięte w lewo o ${n(TP_SHIFT)})\` i \`b XOR (b przesunięte w lewo o ${n(TP_SHIFT)})\`?`,
  input: { type: 'number', min: 0, max: W, step: 1 },
  hints: [
    'Nie licz obu wyników — patrz tylko na lampkę, którą a i b się różnią.',
    `W kopiach przesuniętych o ${n(TP_SHIFT)} ta różnica stoi na lampce ${n(TP_BIT + TP_SHIFT)}.`,
    `Różnica wyników = ${bin(2 ** TP_BIT)} XOR ${bin(applyOp('shl', 2 ** TP_BIT, 0, TP_SHIFT, W))} = ${bin(TP_DIFF)}: ${fmtCount(TP_TRUTH, 'lampka', 'lampki', 'lampek')}.`,
  ],
  explanation: `Różnica wyników to różnica wejść XOR jej przesunięta kopia — nie zależy od tego, jakie były a i b. Lampka ${n(TP_BIT)} zmienia też lampkę ${n(TP_BIT + TP_SHIFT)}.`,
  demo: pairDemo,
  reveal: (answer, state) => {
    const { a, b } = state as PairState;
    const g = Number(answer);
    const verdict = g === TP_TRUTH ? 'trafione' : Math.abs(g - TP_TRUTH) === 1 ? 'blisko' : 'daleko';
    const lamps = litBits(step(a) ^ step(b)).map(n).join(' i ');
    return {
      truthText: fmtCount(TP_TRUTH, 'lampka', 'lampki', 'lampek'),
      verdict,
      comment: `W tym przykładzie a daje ${n(step(a))}, b daje ${n(step(b))}; różnią się lampkami ${lamps}. Różnica wyników to różnica wejść XOR jej przesunięta kopia, więc nie zależy od a i b. Jedna zmieniona lampka po jednym takim kroku zmienia najwyżej dwie — dlatego xorshift (lekcja 4.8) miesza powoli.`,
    };
  },
  samples: { correct: TP_TRUTH, wrong: W },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.7-z5', title: 'Flagi w BigQuery',
  prompt: 'Które fragmenty są błędne? Zaznacz wszystkie.',
  context: `Zapytania BigQuery na kolumnie \`flagi\` (lampka ${n(BIT_CLIP)} — przycięcie, lampka ${n(BIT_BOT)} — bot testowy, lampka 0 — interakcja).`,
  segments: [
    { id: 'a', text: `Przycięcia: WHERE flagi & ${MASK_CLIP} != 0`, isError: false, why: `Poprawne: AND z maską ${bin(MASK_CLIP)} zostawia tylko lampkę ${n(BIT_CLIP)}.` },
    { id: 'b', text: 'Interakcje: WHERE MOD(flagi, 2) = 1', isError: false, why: 'Poprawne: reszta z dzielenia przez 2 to lampka 0.' },
    { id: 'c', text: `Boty testowe: WHERE flagi > ${MASK_BOT}`, isError: true, why: `Błąd: lampka ${n(BIT_BOT)} świeci, gdy flagi ≥ ${n(MASK_BOT)}. Zdarzenie z samą flagą bota (flagi = ${n(MASK_BOT)}) wypada. Pewniej: \`flagi & ${MASK_BOT} != 0\`.` },
    { id: 'd', text: 'Zdarzenia, w których po ponownym przetworzeniu zmieniła się więcej niż jedna flaga: WHERE BIT_COUNT(flagi_1 ^ flagi_2) > 1', isError: false, why: 'Poprawne: liczba zapalonych lampek XOR to odległość Hamminga.' },
    { id: 'e', text: `Przycięcia ustawiamy przy imporcie: flagi = flagi ^ ${MASK_CLIP}`, isError: true, why: `Błąd: XOR przełącza lampkę; duplikat zdarzenia skasuje flagę. Trzeba \`flagi | ${MASK_CLIP}\`.` },
  ],
  correctReasoning: 'Test lampki to AND z maską (albo reszta z 2 dla lampki 0); ustawienie lampki to OR. Porównanie „większe niż” sprawdza wartość, a nie lampkę, a XOR przełącza zamiast ustawiać.',
  hints: [
    'Dwa fragmenty są błędne: jeden źle sprawdza lampkę, drugi źle ją ustawia.',
    `Sprawdź brzegi: zdarzenie z samą flagą bota ma flagi = ${n(MASK_BOT)}. I co zrobi XOR, gdy zdarzenie przyjdzie drugi raz?`,
    `Błędne: „flagi > ${n(MASK_BOT)}” (gubi flagi = ${n(MASK_BOT)}) i „flagi ^ ${n(MASK_CLIP)}” przy imporcie (duplikat kasuje flagę; trzeba OR).`,
  ],
  explanation: `Lampkę ${n(BIT_BOT)} sprawdza \`flagi & ${MASK_BOT} != 0\` albo \`flagi >= ${MASK_BOT}\`; ustawia się ją przez OR, nie XOR.`,
  samples: { correct: ['c', 'e'], wrong: ['a'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
