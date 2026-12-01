/**
 * Lekcja 1.4 — zadania (specyfikacja: docs/specs/1.4.md, „Zadania”):
 *   1 liczbowe (odchylenie standardowe w Arenie na słabym sprzęcie), 2 wybór (które miary przeżyją błędny zapis 390 ms),
 *   3 liczbowe (MAD z siedmiu sesji), 4 predykcja na scenie (odległości od średniej × 2 → wariancja),
 *   5 kolejność (algorytm odchylenia standardowego).
 * Klucze i pomyłki liczone z danych (spreadOf, meanAbsDev); treści i podpowiedzi to napisy stałe.
 */
import { fmtInt, krotnie } from '../../engine/format';
import type { Demo, LiveFormula, PredictAnswer, SceneSpec, Task } from '../../engine/types';
import { ARENA, ERR_INDEX, GALERIA, HOL, HOL_BIG_ERR, BIG_ERR_VALUE, SEVEN, STRETCH, S_HOL, meanAbsDev, spreadOf, stepNo, stretched } from './model';
import { TASK_VIEW, baseLane, fx, lanesScene, sesji, type Track } from './scene';

const list = (xs: readonly number[]): string => xs.map((v) => fx(v)).join(', ');
const ms = (x: number, d = 2): string => `${fx(x, d)} ms`;
const plusList = (xs: readonly number[]): string => xs.map((v) => fx(v)).join(' + ');

// ───────────────────────────── 1. odchylenie w Arenie (słaby sprzęt) ─────────────────────────────

const G = spreadOf(GALERIA);
const G_SAMPLE_SD = Math.sqrt(G.sumSq / (G.n - 1));
const G_MAD_MEAN = meanAbsDev(GALERIA);

// ───────────────────────────── 2. błędny zapis 390 ms ─────────────────────────────

const B = spreadOf(HOL_BIG_ERR);

// ───────────────────────────── 3. MAD z siedmiu ─────────────────────────────

const M7 = spreadOf(SEVEN);
const M7_MEAN_DIST = M7.dists.reduce((a, x) => a + x, 0) / M7.n;
/** „Środkowa odległość bez sortowania”: odległość sesji stojącej w środku listy. */
const M7_UNSORTED_MID = M7.dists[(M7.n - 1) / 2];
/** Odchylenie standardowe zaokrąglone tak, jak w tekście, i jego iloraz z MAD („prawie 7 razy”, a nie „7 razy”). */
const M7_SD1 = Math.round(M7.sd * 10) / 10;
const M7_RATIO = M7_SD1 / M7.mad;
const M7_RATIO_WORD = Number.isInteger(M7_RATIO) ? krotnie(M7_RATIO, 0) : M7_RATIO % 1 >= 0.5 ? `prawie ${krotnie(Math.ceil(M7_RATIO), 0)}` : `ponad ${krotnie(Math.floor(M7_RATIO), 0)}`;

// ───────────────────────────── 4. predykcja: odległości × 2 ─────────────────────────────

const A = spreadOf(ARENA);
const AS = spreadOf(stretched(ARENA, STRETCH));
const STRETCH_TRACK: Track = { d0: 0, d1: 40, x0: -7, x1: 9.6, unit: 'ms' };

interface StretchState {
  values: number[];
}

const stretchDemo: Demo<StretchState> = {
  params: [],
  intro: `Arena przed i po rozsunięciu: każda sesja odsuwa się od średniej ${krotnie(STRETCH)} dalej.`,
  init: () => ({ values: stretched(ARENA, STRETCH) }),
  view(st): SceneSpec {
    const f = { meanVis: 1, grow: 1, areaLabels: 1 };
    return lanesScene([{ ...baseLane('przed', 'Arena', ARENA, 1.6), ...f }, { ...baseLane('po', `× ${fmtInt(STRETCH)}`, st.values, -6), ...f }], {
      track: STRETCH_TRACK,
      view: TASK_VIEW,
      stackAt: STRETCH_TRACK.d1,
      caption: 'U góry Arena z lekcji, na dole te same sesje rozsunięte od średniej. Podpisy to pola kwadratów w ms².',
    });
  },
  formulas(st): LiveFormula[] {
    const s = spreadOf(st.values);
    return [{ result: { label: 'wariancja po rozsunięciu (ms²)', value: s.variance, text: fx(s.variance), tag: 'kwadraty' }, expr: [{ label: 'suma pól kwadratów', value: s.sumSq, text: fx(s.sumSq), tag: 'kwadraty' }, '/', { label: 'liczba sesji', value: s.n, text: fmtInt(s.n) }] }];
  },
};

function stretchReveal(answer: PredictAnswer, state: unknown): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: string } {
  const s = spreadOf((state as StretchState).values);
  const a = Number(answer);
  const truthText = `${fx(s.variance)} ms² (odchylenie ${ms(s.sd)})`;
  const why = `Kwadraty mają boki ${krotnie(STRETCH)} dłuższe, więc pola ${krotnie(STRETCH * STRETCH)} większe: ${plusList(s.squares)} = ${fx(s.sumSq)}, a ${fx(s.sumSq)} / ${fmtInt(s.n)} = ${fx(s.variance)} ms². Odchylenie, czyli bok średniego kwadratu, rośnie tylko ${krotnie(STRETCH)}: z ${fx(A.sd)} do ${ms(s.sd)}.`;
  if (Math.abs(a - s.variance) < 0.5) return { truthText, verdict: 'trafione', comment: `Tak. ${why}` };
  if (Math.abs(a - STRETCH * A.variance) < 0.5) return { truthText, verdict: 'daleko', comment: `To najczęstsza odpowiedź: „odległości ${krotnie(STRETCH)} większe, więc wariancja też”. Ale wariancja to średnie pole kwadratu, a pole rośnie z kwadratem boku. ${why}` };
  return { truthText, verdict: Math.abs(a - s.variance) <= 0.15 * s.variance ? 'blisko' : 'daleko', comment: why };
}

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '1.4-z1',
    title: 'Odchylenie standardowe w Arenie na słabym sprzęcie',
    prompt: `Średni czas klatki ${sesji(G.n)} w Arenie na słabym sprzęcie: ${list(GALERIA)} ms.\n\n**Ile wynosi odchylenie standardowe?** Dziel przez liczbę sesji, tak jak w lekcji.`,
    answer: G.sd,
    tolerance: 0.01,
    unit: 'ms',
    answerText: ms(G.sd),
    mistakes: [
      { value: G.variance, message: 'To wariancja, w ms². Odchylenie standardowe to jeszcze jeden krok dalej: bok kwadratu o takim polu.' },
      { value: G_SAMPLE_SD, message: 'Tak wychodzi przy dzieleniu przez liczbę sesji − 1 (jak pandas). W tej lekcji dzielimy przez liczbę sesji.' },
      { value: G_MAD_MEAN, message: 'To średnia odległość od średniej bez znaku. Odchylenie standardowe bierze kwadraty odległości, a pierwiastek dopiero na końcu.' },
      { value: 0, message: 'To suma (albo średnia) odchyleń ze znakiem. Zawsze wychodzi zero, bo odchylenia w lewo i w prawo się znoszą. Trzeba najpierw usunąć znak.' },
    ],
    hints: [
      'Zacznij od średniej. Potem dla każdej sesji policz odchylenie: wartość − średnia.',
      `Średnia wynosi ${fx(G.mean)}, odchylenia: ${list(G.devs)}. Ich kwadraty sumują się do ${fx(G.sumSq)}.`,
      `Średnia = ${plusList(GALERIA)} = ${fx(G.sum)}, a ${fx(G.sum)} / ${fmtInt(G.n)} = ${fx(G.mean)}. Odchylenia: ${list(G.devs)}. Kwadraty: ${plusList(G.squares)} = ${fx(G.sumSq)}. Wariancja = ${fx(G.sumSq)} / ${fmtInt(G.n)} = ${fx(G.variance)}. Odchylenie standardowe = pierwiastek z ${fx(G.variance)} = ${fx(G.sd)} ms.`,
    ],
    solution: [
      `średnia = suma / liczba sesji = ${fx(G.sum)} / ${fmtInt(G.n)} = ${fx(G.mean)} ms`,
      `odchylenia od średniej: ${list(G.devs)}; kwadraty: ${list(G.squares)}; suma kwadratów = ${fx(G.sumSq)}`,
      `wariancja = ${fx(G.sumSq)} / ${fmtInt(G.n)} = ${fx(G.variance)} ms²`,
      `odchylenie standardowe = pierwiastek z wariancji = pierwiastek z ${fx(G.variance)} = ${ms(G.sd)}`,
    ],
    explanation: `Odchylenie standardowe = ${ms(G.sd)}. Największy wkład ma sesja ${ms(GALERIA[0])}: odstaje o ${fx(Math.abs(G.devs[0]))} ms, więc jej kwadrat (${fx(G.squares[0])}) to prawie połowa sumy ${fx(G.sumSq)}.`,
    samples: { correct: fx(G.sd), wrong: fx(G.variance) },
  },
  {
    kind: 'wybor',
    id: '1.4-z2',
    title: 'Które miary przeżyją błędny zapis',
    multiple: true,
    prompt: `Zestaw Holu z lekcji: ${list(HOL)} ms. Jedna sesja ma w logu błędny zapis **${ms(BIG_ERR_VALUE)}** zamiast ${ms(HOL[ERR_INDEX])}.\n\n**Które miary rozrzutu prawie się nie zmienią?** Zaznacz wszystkie.`,
    options: [
      {
        id: 'rozstep',
        text: 'rozstęp',
        correct: false,
        why: `Kusi, bo cztery sesje z pięciu się nie zmieniły. Ale rozstęp patrzy tylko na skrajne wartości, a błędny zapis jest właśnie skrajny: ${fx(B.max)} − ${fx(B.min)} = ${ms(B.range)} zamiast ${ms(S_HOL.range)}.`,
      },
      {
        id: 'wariancja',
        text: 'wariancja',
        correct: false,
        why: `Kusi, bo to średnia z pięciu kwadratów, więc jedna sesja to tylko jedna piąta. Ale ta jedna piąta to kwadrat ogromnego odchylenia: wariancja rośnie z ${fx(S_HOL.variance)} do ok. ${fmtInt(B.variance)} ms².`,
      },
      {
        id: 'odchylenie',
        text: 'odchylenie standardowe',
        correct: false,
        why: `Kusi, bo pierwiastek mocno zmniejsza duże liczby. Ale to pierwiastek z wariancji, która już urosła: odchylenie skacze z ${fx(S_HOL.sd)} do ok. ${ms(B.sd, 0)}.`,
      },
      { id: 'iqr', text: 'IQR', correct: true, why: `Tak. IQR = p75 − p25 = ${fx(B.q3)} − ${fx(B.q1)} = ${ms(B.iqr)}, tyle samo co przed błędem: kwartyle leżą w środku szeregu, a błędny zapis przesunął się tylko na jego koniec.` },
      { id: 'mad', text: 'MAD', correct: true, why: `Tak. Mediana dalej wynosi ${ms(B.median)}, odległości w szeregu: ${list(B.distsSorted)}, środkowa z nich to ${ms(B.mad)}, jak przed błędem.` },
    ],
    hints: [
      'Zastanów się, które miary w ogóle patrzą na największą wartość.',
      'Dwie miary z lekcji liczą się z mediany albo z kwartyli, czyli ze środka szeregu. Błędny zapis ląduje na samym końcu szeregu.',
      `Po błędzie: rozstęp = ${fx(B.max)} − ${fx(B.min)} = ${fx(B.range)} ms, średnia = ${fx(B.sum)} / ${fmtInt(B.n)} = ${fx(B.mean)} ms, odchylenie ok. ${ms(B.sd, 0)}; IQR = ${fx(B.q3)} − ${fx(B.q1)} = ${fx(B.iqr)} ms, MAD = ${ms(B.mad)}. Tak jak w tabeli z kroku ${fmtInt(stepNo('przezyl'))}.`,
    ],
    explanation: `Prawie nie zmieniają się IQR (${ms(B.iqr)}) i MAD (${ms(B.mad)}): obie liczą się ze środka szeregu. Rozstęp (${ms(B.range)}), wariancja i odchylenie (ok. ${ms(B.sd, 0)}) zależą od każdej wartości, także od błędnej.`,
    samples: { correct: ['iqr', 'mad'], wrong: ['odchylenie'] },
  },
  {
    kind: 'liczbowe',
    id: '1.4-z3',
    title: 'MAD z siedmiu sesji',
    prompt: `Średni czas klatki ${sesji(M7.n)}: ${list(SEVEN)} ms.\n\n**Ile wynosi MAD?**`,
    answer: M7.mad,
    tolerance: 0.05,
    unit: 'ms',
    answerText: ms(M7.mad),
    mistakes: [
      { value: M7_MEAN_DIST, message: 'To średnia z odległości od mediany. MAD bierze ich medianę, żeby jedna daleka sesja nie ciągnęła wyniku.' },
      { value: M7_UNSORTED_MID, message: 'To odległość sesji, która stoi w środku listy. Medianę bierze się z odległości ustawionych od najmniejszej.' },
      { value: M7.sd, message: 'To odchylenie standardowe. MAD liczy odległości od mediany bez znaku, bez kwadratów.' },
    ],
    hints: [
      'Najpierw policz medianę wszystkich siedmiu wartości.',
      `Mediana wynosi ${fx(M7.median)}. Teraz odległość każdej sesji od mediany bez znaku, a potem ustaw te odległości od najmniejszej.`,
      `Mediana = ${fx(M7.median)} ms. Odległości: ${list(M7.dists)}. W szeregu: ${list(M7.distsSorted)}. Środkowa z ${fmtInt(M7.n)} (miejsce ${fmtInt((M7.n + 1) / 2)}): ${fx(M7.mad)} ms. Sprawdzenie: ${fx(SEVEN[SEVEN.length - 1])} − ${fx(M7.median)} = ${fx(M7.dists[M7.n - 1])}, ta duża odległość stoi na końcu szeregu i nie zmienia środka.`,
    ],
    solution: [
      `mediana = środkowa z ${list(SEVEN)} = ${ms(M7.median)}`,
      `odległości od mediany bez znaku: ${list(M7.dists)}`,
      `w szeregu: ${list(M7.distsSorted)}; MAD = środkowa = ${ms(M7.mad)}`,
    ],
    explanation: `MAD = ${ms(M7.mad)}. Sesja ${ms(SEVEN[SEVEN.length - 1])} odstaje o ${ms(M7.dists[M7.n - 1])}, ale w szeregu odległości stoi na końcu i nie rusza środka. Odchylenie standardowe tych samych danych to ok. ${ms(M7.sd, 1)}: ${M7_RATIO_WORD} więcej (${fx(M7_SD1, 1)} / ${fx(M7.mad)} = ${fx(M7_RATIO, 1)}), prawie całe przez jedną sesję.`,
    samples: { correct: fx(M7.mad), wrong: fx(M7_MEAN_DIST) },
  },
  {
    kind: 'predykcja',
    id: '1.4-z4',
    title: 'Arena rozsunięta dwa razy',
    prompt: `Bierzemy sesje Areny z lekcji (wariancja ${fx(A.variance)} ms²). Każda sesja odsuwa się od średniej ${krotnie(STRETCH)} dalej: odległości od średniej rosną ${krotnie(STRETCH)}, średnia zostaje na miejscu.\n\n**Ile wyniesie wariancja?**`,
    input: { type: 'number', min: 0, max: 200, step: 1, unit: 'ms²', format: (v) => `${fx(v)} ms²` },
    hints: [
      'Wariancja to średnie pole kwadratu zbudowanego na odcinku do średniej. Co dzieje się z polem kwadratu, gdy bok rośnie?',
      `Bok ${krotnie(STRETCH)} dłuższy: pole kwadratu rośnie tyle razy, ile wynosi ${fmtInt(STRETCH)} × ${fmtInt(STRETCH)}.`,
      `Odchylenia Areny: ${list(A.devs)} → po rozsunięciu ${list(AS.devs)}. Kwadraty: ${plusList(AS.squares)} = ${fx(AS.sumSq)}. Wariancja = ${fx(AS.sumSq)} / ${fmtInt(AS.n)} = ${fx(AS.variance)} ms², czyli ${fx(A.variance)} × ${fmtInt(STRETCH * STRETCH)} = ${fx(AS.variance)}.`,
    ],
    explanation: `Wariancja rośnie ${krotnie(STRETCH * STRETCH)}: do ${fx(AS.variance)} ms². Odchylenie standardowe rośnie ${krotnie(STRETCH)}, do ${ms(AS.sd)}.`,
    reveal: stretchReveal,
    demo: stretchDemo,
    samples: { correct: AS.variance, wrong: STRETCH * A.variance },
  },
  {
    kind: 'kolejnosc',
    id: '1.4-z5',
    title: 'Algorytm odchylenia standardowego',
    prompt: 'Ułóż kroki liczenia odchylenia standardowego (dzielimy przez liczbę sesji) w dobrej kolejności.',
    items: [
      { id: 'srednia', text: 'policz średnią', why: 'Odchylenia mierzymy od średniej, więc musi być pierwsza.' },
      { id: 'odejmij', text: 'odejmij średnią od każdej wartości', why: 'Daje odchylenie każdej sesji ze znakiem; ich suma to zero.' },
      { id: 'kwadrat', text: 'podnieś każde odchylenie do kwadratu', why: 'Kwadrat usuwa znak, więc odcinki w lewo i w prawo przestają się znosić.' },
      { id: 'dodaj', text: 'dodaj kwadraty', why: 'Suma pól wszystkich kwadratów.' },
      { id: 'podziel', text: 'podziel sumę przez liczbę sesji', why: 'Średnie pole kwadratu to wariancja, w jednostkach do kwadratu.' },
      { id: 'pierwiastek', text: 'weź pierwiastek', why: 'Bok średniego kwadratu: wracamy do milisekund.' },
    ],
    hints: [
      'Zacznij od tego, od czego mierzysz odległości.',
      'Znak trzeba usunąć, zanim cokolwiek dodasz; pierwiastek jest na samym końcu.',
      `Dla Holu: średnia = ${fx(S_HOL.sum)} / ${fmtInt(S_HOL.n)} = ${fx(S_HOL.mean)}; odchylenia ${list(S_HOL.devs)}; kwadraty ${plusList(S_HOL.squares)} = ${fx(S_HOL.sumSq)}; ${fx(S_HOL.sumSq)} / ${fmtInt(S_HOL.n)} = ${fx(S_HOL.variance)}; pierwiastek z ${fx(S_HOL.variance)} = ${fx(S_HOL.sd)} ms.`,
    ],
    explanation: 'Średnia → odchylenia → kwadraty → suma → dzielenie (wariancja) → pierwiastek (odchylenie standardowe). Gdy dodasz odchylenia przed podniesieniem do kwadratu, dostaniesz zero.',
    samples: { correct: ['srednia', 'odejmij', 'kwadrat', 'dodaj', 'podziel', 'pierwiastek'], wrong: ['srednia', 'odejmij', 'dodaj', 'kwadrat', 'podziel', 'pierwiastek'] },
  },
];
