/**
 * Lekcja 1.11 — zadania (specyfikacja: docs/specs/1.11.md, „Zadania”):
 *   1 wybór wielokrotny (kiedy Pearson zaniża zależność), 2 liczbowe (Spearman ręcznie), 3 liczbowe (Kendall ręcznie,
 *   te same dane), 4 manipulacja (najmniejsze zakrzywienie, przy którym Pearson jest o 0,3 niższy od Spearmana).
 * Klucze liczone tymi samymi funkcjami co kroki (model.ts); treści i podpowiedzi to napisy stałe.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Demo, Task } from '../../engine/types';
import { pearson, ranks } from '../../stats/describe';
import { CURV, CURVATURE, CURV_GRID, DEFAULT_OPTS, GAP, N_BIG, STREAM_STEPS, curvatureTable, drawPairs, hundredths, meetsGap, pairCounts, pairList, spearmanShortcut, stepNo, truth } from './model';
import { TASK_LAYOUT, barValues, pairsScene, r2, sesji } from './scene';

const list = (xs: ArrayLike<number>): string => fmtList(Array.from(xs, (v) => fmtNum(v, 1)));

// ───────────────────────────── 2–3. pięć sesji w Warsztacie ─────────────────────────────

export const W_X: readonly number[] = [800, 1500, 2100, 3000, 4200];
export const W_Y: readonly number[] = [13, 12, 15, 31, 22];
const WS = spearmanShortcut(W_X, W_Y);
const WN = W_X.length;
const WP = pearson(W_X, W_Y);
const WPC = pairCounts(W_X, W_Y);
const WK = (WPC.concordant - WPC.discordant) / WPC.pairs;
const W_DISC = pairList(W_X, W_Y).filter((p) => p.sign < 0);
const discText = fmtList(W_DISC.map((p) => `${fmtInt(p.i + 1)}–${fmtInt(p.j + 1)}`));
const DATA_TEXT = `${sesji(WN)} w Warsztacie. Obiekty w kadrze: ${fmtList(W_X.map(fmtInt))}; czas klatki: ${fmtList(W_Y.map(fmtInt))} ms (w tej samej kolejności sesji).`;
const sqList = WS.diffs.map((d) => fmtInt(d * d)).join(' + ');

// ───────────────────────────── 4. zakrzywienie ─────────────────────────────

interface CurveState {
  c: number;
  table: Array<{ c: number; pearson: number; spearman: number }>;
  x: Float64Array;
  y: Float64Array;
}

const nearestGrid = (v: number): number => CURV_GRID.reduce((best, t) => (Math.abs(t - v) < Math.abs(best - v) ? t : best), CURV_GRID[0]);
const TASK_START = 0.5;
/** Najmniejsze zakrzywienie z warunkiem dla prawdy świata (bez losowania). */
const TRUTH_FIRST = CURV_GRID.find((c) => {
  const t = truth({ ...DEFAULT_OPTS, curvature: c });
  return meetsGap(t);
});

const curveDemo: Demo<CurveState> = {
  params: [{ id: 'zakrzywienie', label: 'Zakrzywienie', kind: 'slider', default: TASK_START, min: CURV.min, max: CURV.max, step: CURV.step, format: (v) => fmtNum(v, 1) }],
  intro: `Scena z kroku ${fmtInt(stepNo('znowu'))}: ${sesji(N_BIG)}, siła zależności ${fmtFixed(DEFAULT_OPTS.strength, 2)}. Suwak wygina krzywą z tych samych losowań co ${fmtNum(CURV.step, 1)}.`,
  init(env) {
    const v = env.params.zakrzywienie;
    const c = nearestGrid(typeof v === 'number' && Number.isFinite(v) ? v : TASK_START);
    const table = curvatureTable(() => env.rng(STREAM_STEPS));
    const d = drawPairs(env.rng(STREAM_STEPS), { ...DEFAULT_OPTS, curvature: c });
    return { c, table, x: d.x, y: d.y };
  },
  view(s) {
    const row = s.table.find((r) => r.c === s.c)!;
    return pairsScene(
      TASK_LAYOUT,
      s.x,
      s.y,
      { u: false, ranks: true, bars: barValues({ pearson: row.pearson, spearman: row.spearman }, r2), counter: null, title: `${sesji(N_BIG)}: zakrzywienie ${fmtNum(s.c, 1)}`, caption: 'Z lewej wartości, z prawej rangi. Paski: Pearson i Spearman z danych.' },
      ranks(s.x),
      ranks(s.y),
    );
  },
};

// ───────────────────────────── lista ─────────────────────────────

const FPS_CAP = 60;

export const tasks: Task[] = [
  {
    kind: 'wybor',
    id: '1.11-z1',
    title: 'Kiedy Pearson zaniża zależność',
    multiple: true,
    prompt: '**W których sytuacjach korelacja Pearsona pokaże mniejszą zależność, niż widać w kolejności danych?** Zaznacz wszystkie.',
    options: [
      { id: 'a', text: 'Czas klatki rośnie z liczbą obiektów w kadrze coraz szybciej: krzywa wygina się w górę.', correct: true, why: 'Dobrze. Zależność stale rośnie, więc kolejność obu kolumn się zgadza i rangi to widzą. Pearson mierzy odległość od prostej, a wygięta krzywa od niej odchodzi.' },
      {
        id: 'b',
        text: `${capFirst(sesji(N_BIG))} bez żadnego związku i jeden bot daleko na przekątnej: bardzo dużo obiektów i bardzo długa klatka.`,
        correct: false,
        why: 'Kusi, bo jedna skrajna sesja zawsze psuje Pearsona. Ale psuje go w drugą stronę: bot daleko na przekątnej sam ciągnie Pearsona w górę, choć reszta sesji nie ma żadnego porządku. Rangi dadzą tu prawie zero — Pearson pokaże więcej, nie mniej.',
      },
      { id: 'c', text: 'Chmura sesji rozrzucona równo wokół prostej.', correct: false, why: 'Kusi, bo każda chmura z rozrzutem ma korelację poniżej 1. Ale przy prostej wartości nie niosą nic, czego nie ma w kolejności: Pearson i Spearman wychodzą podobne.' },
      { id: 'd', text: `Liczba klatek na sekundę rośnie z mocą sprzętu, ale zatrzymuje się na limicie ${fmtInt(FPS_CAP)} kl./s.`, correct: true, why: 'Dobrze. To nasycenie: zależność stale rośnie (albo stoi), więc kolejność się zgadza, ale po dojściu do limitu punkty leżą płasko, daleko od prostej. Pearson to zaniża, rangi nie.' },
      {
        id: 'e',
        text: 'Czas klatki jest najkrótszy przy średniej odległości kamery, a rośnie i z bliska, i z daleka (litera U).',
        correct: false,
        why: 'Kusi, bo tu Pearson naprawdę wychodzi bliski zera mimo wyraźnej zależności. Ale kolejność danych też jej nie pokazuje: Spearman i Kendall są równie bliskie zera. Pytanie dotyczy sytuacji, w której Pearson wypada gorzej niż rangi.',
      },
    ],
    hints: ['Dla każdej sytuacji zapytaj najpierw: czy zależność stale rośnie?', 'Potem zapytaj: czy rośnie po prostej? Pearson mierzy, jak blisko prostej leżą punkty; rangi — czy kolejność się zgadza.', 'Pearson przegrywa z rangami tam, gdzie zależność stale rośnie, ale nie po prostej: wygięcie i nasycenie. Bot podnosi Pearsona, przy prostej obie miary są podobne, a w literze U zawodzą wszystkie.'],
    explanation: 'Poprawne: wygięta krzywa i nasycenie na limicie. W obu zależność jest monotoniczna, ale nie po prostej, więc Pearson ją zaniża, a Spearman i Kendall nie. Bot na przekątnej działa odwrotnie (Pearson zawyża), przy prostej obie miary są podobne, a litera U oszukuje także rangi.',
    samples: { correct: ['a', 'd'], wrong: ['a', 'b'] },
  },
  {
    kind: 'liczbowe',
    id: '1.11-z2',
    title: 'Spearman ręcznie',
    prompt: `${DATA_TEXT}\n\n**Policz korelację Spearmana.** Wynik z dokładnością do dwóch miejsc po przecinku.`,
    answer: WS.value,
    tolerance: 0.01,
    answerText: fmtNum(WS.value, 2),
    mistakes: [
      { value: WP, tolerance: 0.01, message: 'To korelacja Pearsona z samych wartości. Najpierw zamień obie kolumny na rangi.' },
      { value: WK, tolerance: 0.01, message: 'To korelacja Kendalla (pary zgodne minus niezgodne). Tu pytamy o Spearmana: różnice rang i ich kwadraty.' },
    ],
    hints: [
      'Rangi licz w każdej kolumnie osobno: najmniejsza wartość dostaje rangę 1.',
      `Rangi obiektów: ${list(WS.rx)}. Rangi czasu klatki: ${list(WS.ry)}. Suma kwadratów różnic rang wychodzi ${fmtInt(WS.sumSq)}.`,
      `Różnice rang: ${list(WS.diffs)}; kwadraty: ${sqList} = ${fmtInt(WS.sumSq)}. Spearman = 1 − 6 × ${fmtInt(WS.sumSq)} / (${fmtInt(WN)} × ${fmtInt(WN * WN - 1)}) = 1 − ${fmtInt(6 * WS.sumSq)} / ${fmtInt(WN * (WN * WN - 1))} = ${fmtNum(WS.value, 2)}.`,
    ],
    solution: [
      `Rangi obiektów: ${list(WS.rx)}; rangi czasu: ${list(WS.ry)}.`,
      `Różnice rang: ${list(WS.diffs)}; suma kwadratów: ${sqList} = ${fmtInt(WS.sumSq)}.`,
      `Spearman = 1 − 6 × suma kwadratów różnic rang / (liczba × (liczba² − 1)) = 1 − ${fmtInt(6 * WS.sumSq)} / ${fmtInt(WN * (WN * WN - 1))} = ${fmtNum(WS.value, 2)}`,
    ],
    explanation: `Spearman = ${fmtNum(WS.value, 2)}. Kolejność psują ${fmtCount(W_DISC.length, 'para', 'pary', 'par')} sesji (${discText}), więc wynik jest wysoki, ale nie 1. Pearson z wartości daje ${r2(WP)}: sesja z ${fmtInt(W_Y[3])} ms odstaje w górę i oddala punkty od prostej.`,
    samples: { correct: fmtNum(WS.value, 2), wrong: r2(WP) },
  },
  {
    kind: 'liczbowe',
    id: '1.11-z3',
    title: 'Kendall ręcznie',
    prompt: `Te same dane: ${DATA_TEXT}\n\n**Policz korelację Kendalla.** Wynik z dokładnością do dwóch miejsc po przecinku.`,
    answer: WK,
    tolerance: 0.01,
    answerText: fmtNum(WK, 2),
    mistakes: [
      { value: WS.value, tolerance: 0.01, message: 'To Spearman (różnice rang). Kendall liczy pary sesji: zgodne i niezgodne.' },
      { value: WPC.discordant / WPC.pairs, tolerance: 0.01, message: 'To odsetek par niezgodnych. Wzór to pary zgodne minus niezgodne, podzielone przez wszystkie pary.' },
    ],
    hints: [
      `Wypisz wszystkie pary sesji: przy ${sesji(WN)} jest ich ${fmtInt(WN)} × ${fmtInt(WN - 1)} / 2 = ${fmtInt(WPC.pairs)}.`,
      'Para jest niezgodna, gdy sesja z większą liczbą obiektów ma krótszą klatkę. Obiekty rosną tu po kolei, więc wystarczy sprawdzić, czy w parze czas klatki spada.',
      `Niezgodne: ${discText} (${fmtInt(WPC.discordant)}); zgodnych ${fmtInt(WPC.pairs)} − ${fmtInt(WPC.discordant)} = ${fmtInt(WPC.concordant)}. Kendall = (${fmtInt(WPC.concordant)} − ${fmtInt(WPC.discordant)}) / ${fmtInt(WPC.pairs)} = ${fmtNum(WK, 2)}.`,
    ],
    solution: [
      `Liczba par = ${fmtInt(WN)} × ${fmtInt(WN - 1)} / 2 = ${fmtInt(WPC.pairs)}.`,
      `Pary niezgodne (czas klatki spada): ${discText} — ${fmtInt(WPC.discordant)}; zgodne: ${fmtInt(WPC.concordant)}.`,
      `Kendall = (pary zgodne − pary niezgodne) / wszystkie pary = ${fmtInt(WPC.concordant - WPC.discordant)} / ${fmtInt(WPC.pairs)} = ${fmtNum(WK, 2)}`,
    ],
    explanation: `Kendall = ${fmtNum(WK, 2)}, Spearman z poprzedniego zadania = ${fmtNum(WS.value, 2)}. Ta sama zależność, dwie liczby: Kendall jest zwykle niższy, bo to inna skala, nie słabszy związek.`,
    samples: { correct: fmtNum(WK, 2), wrong: fmtNum(WS.value, 2) },
  },
  {
    kind: 'manipulacja',
    id: '1.11-z4',
    title: 'Od jakiego wygięcia Pearson wyraźnie zaniża',
    prompt: `**Ustaw najmniejsze zakrzywienie, przy którym Pearson jest co najmniej o ${fmtFixed(GAP, 2)} niższy od Spearmana.** Porównuj liczby z dwoma miejscami, tak jak na paskach.`,
    demo: curveDemo,
    check(state) {
      const s = state as CurveState;
      const row = s.table.find((r) => r.c === s.c)!;
      const gap = (hundredths(row.spearman) - hundredths(row.pearson)) / 100;
      const head = `Pearson ${r2(row.pearson)}, Spearman ${r2(row.spearman)}, różnica ${r2(gap)}.`;
      const first = s.table.find(meetsGap);
      if (!first) return { ok: false, status: `${head} Przy tym ziarnie różnica nie sięga ${fmtFixed(GAP, 2)} przy żadnym zakrzywieniu do ${fmtNum(CURV.max, 1)} — zmień ziarno.` };
      if (!meetsGap(row)) return { ok: false, status: `${head} To mniej niż ${fmtFixed(GAP, 2)}.` };
      if (first.c < s.c) return { ok: false, status: `${head} Warunek działa, ale też przy mniejszym zakrzywieniu — szukaj najmniejszego.` };
      return { ok: true, status: `${head} ${s.c > CURV.min ? `Przy ${fmtNum(s.c - CURV.step, 1)} różnica była jeszcze mniejsza niż ${fmtFixed(GAP, 2)}: to najmniejsze takie zakrzywienie.` : 'To najmniejsze możliwe zakrzywienie.'}` };
    },
    hints: [
      'Zacznij od zera i przesuwaj suwak w prawo. Patrz na różnicę w opisie pod sceną.',
      `Pasek Spearmana stoi w miejscu, bo wygięcie nie zmienia kolejności sesji. Ruszy się tylko Pearson: szukasz pierwszego miejsca, w którym spadnie o co najmniej ${fmtFixed(GAP, 2)} poniżej Spearmana.`,
      `Różnica = Spearman − Pearson, obie liczby z dwoma miejscami. Idź co ${fmtNum(CURV.step, 1)} i przy każdym ustawieniu odczytaj różnicę. Pierwsze ustawienie z różnicą co najmniej ${fmtFixed(GAP, 2)} to odpowiedź; sprawdź jeszcze, że o ${fmtNum(CURV.step, 1)} niżej różnica była mniejsza.`,
    ],
    explanation: `Spearman nie zależy od zakrzywienia: kolejność sesji jest ta sama. Pearson spada, im bardziej krzywa się wygina. W prawdzie tego świata (bez losowania) różnica sięga ${fmtFixed(GAP, 2)} przy zakrzywieniu ${TRUTH_FIRST !== undefined ? fmtNum(TRUTH_FIRST, 1) : '—'}. W danych zwykle dopiero później: Pearson z próby wychodzi wyżej niż prawda, bo zależy od kilku najdłuższych klatek.`,
    samples: { correct: { zakrzywienie: CURVATURE }, wrong: { zakrzywienie: nearestGrid(CURVATURE - CURV.step) } },
  },
];

function capFirst(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

