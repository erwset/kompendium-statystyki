/**
 * Lekcja 1.12 — pięć zadań ze specyfikacji:
 *   1 dobierz metodę (z całości / z wiersza / z kolumny), 2 liczbowe (tempo), 3 liczbowe (zmiana względna),
 *   4 manipulacja (ile sesji słabego sprzętu, żeby dawał połowę przycięć), 5 znajdź błąd.
 * Liczby tabeli z lekcji liczone ze stałych model.ts (tryb dokładny daje te same liczby przy każdym ziarnie).
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Task } from '../../engine/types';
import { roundCount } from '../../world';
import { CLASSES, CLIP_RATES, COUNTS, MID, MINUTES, EVENTS_PER_CLIP, STREAM_MAIN, STRONG, WEAK, Z2, Z3, Z4, Z4_SETTINGS, drawSessions, exposureOf, pctCol, pctRow, pctTotal, tableOf, type Table } from './model';
import { cellTag, colCenter, columnsOf, mosaicActors, mosaicRowLabel, ppText, sesji, type Frame } from './scene';

/** Tabela lekcji ze stałych (te same liczby, które daje losowanie w trybie dokładnym). */
function expectedTable(counts: readonly number[]): Table {
  const clip = counts.map((n, k) => roundCount(n * CLIP_RATES[k]));
  const n = [...counts];
  const smooth = n.map((x, k) => x - clip[k]);
  const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
  return { n, clip, smooth, total: sum(n), totalClip: sum(clip), totalSmooth: sum(smooth) };
}
const T = expectedTable(COUNTS);
const E = exposureOf(T);
const div = (a: number, b: number, d = 0): string => `${fmtInt(a)} / ${fmtInt(b)} = ${fmtPct(a / b, d)}`;

// ───────────────────────────── zadanie 2: tempo ─────────────────────────────

const RATE_G = Z2.gallery.errors / Z2.gallery.hours;
const RATE_W = Z2.workshop.errors / Z2.workshop.hours;
const Z2_ANSWER = RATE_G / RATE_W;

// ───────────────────────────── zadanie 3: zmiana względna ─────────────────────────────

const Z3_PP = (Z3.before - Z3.after) * 100;
const Z3_ANSWER = (Z3_PP / (Z3.before * 100)) * 100;

// ───────────────────────────── zadanie 4: manipulacja ─────────────────────────────

/** Kamera zadań (obszar ok. 624 × 470 px). */
const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16, viewWidth: 22 };
const TASK_FRAME: Frame = { x0: -10, x1: 10, y0: -1.2, h: 6, gap: 0.5 };
const Z4_BAR = { y: -4.4, h: 0.8 };

export interface Z4State {
  n0: number;
  /** Tabela dla KAŻDEGO ustawienia suwaka (z generatora, ta sama kolejka sesji). */
  tables: Table[];
}

const z4Index = (n0: number): number => {
  let best = 0;
  Z4_SETTINGS.forEach((v, k) => {
    if (Math.abs(v - n0) < Math.abs(Z4_SETTINGS[best] - n0)) best = k;
  });
  return best;
};
/** Co najmniej połowa przycięć ze słabego sprzętu — na liczbach całkowitych. */
export const z4Enough = (t: Table): boolean => t.totalClip > 0 && 2 * t.clip[WEAK] >= t.totalClip;
const z4Counts = (n0: number): number[] => [n0, COUNTS[MID], COUNTS[STRONG]];
const Z4_OTHERS = expectedTable(z4Counts(0)).totalClip;
const Z4_ANSWER = Z4_SETTINGS.find((v) => z4Enough(expectedTable(z4Counts(v))))!;
const Z4_PREV = Z4_SETTINGS[Z4_SETTINGS.indexOf(Z4_ANSWER) - 1];
const Z4_T = expectedTable(z4Counts(Z4_ANSWER));
const Z4_TP = expectedTable(z4Counts(Z4_PREV));

const z4Demo: Demo<Z4State> = {
  params: [{ id: 'n0', label: 'Sesje na słabym sprzęcie', kind: 'slider', default: COUNTS[WEAK], min: Z4.min, max: Z4.max, step: Z4.step, format: fmtInt }],
  intro: `Średni sprzęt (${sesji(COUNTS[MID])}) i mocny (${sesji(COUNTS[STRONG])}) stoją w miejscu, szanse przycięcia też. Suwak zmienia tylko liczbę sesji na słabym sprzęcie. Pasek na dole: skąd pochodzą przycięcia.`,
  init(env) {
    const tables = Z4_SETTINGS.map((v) => tableOf(drawSessions(env.rng(STREAM_MAIN), z4Counts(v), CLIP_RATES)));
    return { n0: Z4_SETTINGS[z4Index(typeof env.params.n0 === 'number' ? env.params.n0 : COUNTS[WEAK])], tables };
  },
  view(s) {
    const t = s.tables[z4Index(s.n0)];
    const c = columnsOf(t.n, TASK_FRAME);
    const labels: LabelItem[] = [{ key: 'tytul', pos: [0, 7, 0.1], text: 'szerokość: udział w sesjach, wysokość: odsetek z wiersza', style: 'title' }];
    for (let k = 0; k < 3; k++) {
      if (t.n[k] === 0) continue;
      labels.push({ key: `glowa-${k}`, pos: [colCenter(c, k), TASK_FRAME.y0 + TASK_FRAME.h + 0.6, 0.1], text: `${CLASSES[k]}: ${fmtInt(t.n[k])}`, style: 'title', tags: [`klasa-${k}`] });
      const row = mosaicRowLabel(t, c, k, 0, TASK_FRAME);
      if (row) labels.push(row);
    }
    const x = linearScale([0, 1], [TASK_FRAME.x0, TASK_FRAME.x1]);
    const share = pctCol(t, WEAK);
    const wWeak = (TASK_FRAME.x1 - TASK_FRAME.x0) * (Number.isFinite(share) ? share : 0);
    const wRest = TASK_FRAME.x1 - TASK_FRAME.x0 - wWeak;
    const rest = t.totalClip - t.clip[WEAK];
    labels.push(
      { key: 'pasek-l', pos: [TASK_FRAME.x0, Z4_BAR.y + 0.9, 0.1], text: `ze słabego: ${fmtInt(t.clip[WEAK])}`, style: 'value', color: 'orange', anchor: 'left', tags: [cellTag(WEAK, true)] },
      { key: 'pasek-p', pos: [TASK_FRAME.x1, Z4_BAR.y + 0.9, 0.1], text: `z reszty: ${fmtInt(rest)}`, style: 'value', anchor: 'right', tags: ['reszta'] },
      { key: 'cel', pos: [x(0.5), Z4_BAR.y - 0.95, 0.1], text: 'połowa przycięć', style: 'muted', color: 'accent', anchor: 'top', tags: ['cel'] },
    );
    const actors: ActorSpec[] = [
      ...mosaicActors(t, TASK_FRAME),
      {
        kind: 'blocks',
        id: 'pasek',
        shape: 'box',
        items: [
          { key: 'slaby', pos: [TASK_FRAME.x0 + Math.max(wWeak, 0.001) / 2, Z4_BAR.y, 0], size: [Math.max(wWeak, 0.001), Z4_BAR.h, 0.2], color: 'orange', opacity: wWeak > 0 ? 1 : 0, tags: [cellTag(WEAK, true)], info: `przycięcia ze słabego sprzętu: ${fmtInt(t.clip[WEAK])}` },
          { key: 'reszta', pos: [TASK_FRAME.x1 - Math.max(wRest, 0.001) / 2, Z4_BAR.y, 0], size: [Math.max(wRest, 0.001), Z4_BAR.h, 0.2], color: 'neutral', opacity: wRest > 0 ? 1 : 0, tags: ['reszta'], info: `przycięcia ze średniego i mocnego sprzętu: ${fmtInt(rest)}` },
        ],
      },
      { kind: 'lines', id: 'linie', series: [{ key: 'cel', points: [[x(0.5), Z4_BAR.y - 0.65, 0.4], [x(0.5), Z4_BAR.y + 0.65, 0.4]], color: 'accent', width: 3, dashed: true, tags: ['cel'] }] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_TASK, actors, caption: 'Mozaika trzech klas sprzętu. Pasek na dole: przycięcia ze słabego sprzętu (pomarańczowe) i z reszty (szare); przerywana kreska: połowa.' };
  },
  readouts(s): Readout[] {
    const t = s.tables[z4Index(s.n0)];
    const col = pctCol(t, WEAK);
    const row = pctRow(t, WEAK);
    return [
      { label: `odsetek z kolumny (słaby): ${fmtInt(t.clip[WEAK])} / ${fmtInt(t.totalClip)}`, text: fmtPct(col, 1), value: col, tag: cellTag(WEAK, true), strong: true },
      Number.isFinite(row) ? { label: `odsetek z wiersza (słaby): ${fmtInt(t.clip[WEAK])} / ${fmtInt(t.n[WEAK])}`, text: fmtPct(row), value: row } : { label: 'odsetek z wiersza (słaby)', text: '— (brak sesji na słabym sprzęcie)' },
    ];
  },
  formulas(s): LiveFormula[] {
    const t = s.tables[z4Index(s.n0)];
    return [
      {
        result: { label: 'odsetek z kolumny (słaby)', value: pctCol(t, WEAK), text: fmtPct(pctCol(t, WEAK), 1), tag: cellTag(WEAK, true) },
        expr: [{ label: 'przycięcia ze słabego sprzętu', value: t.clip[WEAK], text: fmtInt(t.clip[WEAK]), tag: cellTag(WEAK, true) }, '/', { label: 'wszystkie przycięcia', value: t.totalClip, text: fmtInt(t.totalClip) }],
      },
    ];
  },
};

function z4Status(s: Z4State): { ok: boolean; status: string } {
  const k = z4Index(s.n0);
  const t = s.tables[k];
  const now = z4Enough(t);
  const prevOk = k > 0 && z4Enough(s.tables[k - 1]);
  const row = pctRow(t, WEAK);
  const head = `Przy ${fmtCountCase(s.n0, 'sesji', 'sesjach')} na słabym sprzęcie: **odsetek z kolumny ${fmtPct(pctCol(t, WEAK), 1)}** (${fmtInt(t.clip[WEAK])} z ${fmtInt(t.totalClip)} przycięć); odsetek z wiersza słabego: ${Number.isFinite(row) ? `${fmtPct(row)} (nie zmienia się)` : '— (brak sesji)'}`;
  if (!now) return { ok: false, status: `${head}. Za mało: słaby sprzęt daje mniej niż połowę przycięć. Dołóż sesji.` };
  if (prevOk) return { ok: false, status: `${head}. Warunek spełniony, ale przy mniejszej liczbie sesji też by był. Szukaj najmniejszej.` };
  return { ok: true, status: `${head}. To najmniejsza liczba sesji na suwaku, przy której słaby sprzęt daje co najmniej połowę przycięć.` };
}

// ───────────────────────────── lista zadań ─────────────────────────────

const pctRowText = (k: number): string => fmtPct(pctRow(T, k));

export const tasks: Task[] = [
  {
    kind: 'dobierz-metode',
    id: '1.12-z1',
    title: 'Z wiersza czy z kolumny',
    prompt: `Cztery zdania z raportu o ${fmtInt(T.total)} sesjach z lekcji. **Do każdego dobierz odsetek, z którego pochodzi** — czyli przez jaką sumę podzielono komórkę tabeli.`,
    options: [
      { id: 'calosc', label: 'z całości (przez wszystkie sesje)' },
      { id: 'wiersz', label: 'z wiersza (wśród sesji danego sprzętu)' },
      { id: 'kolumna', label: 'z kolumny (wśród sesji z przycięciem albo bez)' },
    ],
    scenarios: [
      { id: 'a', text: `„${pctRowText(WEAK)} sesji na słabym sprzęcie miało przycięcie.”`, correct: 'wiersz', why: `Mianownik to sesje na słabym sprzęcie: ${div(T.clip[WEAK], T.n[WEAK])}.` },
      { id: 'b', text: `„${fmtPct(pctCol(T, WEAK))} sesji z przycięciem to słaby sprzęt.”`, correct: 'kolumna', why: `Mianownik to sesje z przycięciem: ${div(T.clip[WEAK], T.totalClip)}.` },
      { id: 'c', text: `„${fmtPct(pctTotal(T, STRONG), 1)} wszystkich sesji to mocny sprzęt z przycięciem.”`, correct: 'calosc', why: `Mianownik to wszystkie sesje: ${div(T.clip[STRONG], T.total, 1)}.` },
      { id: 'd', text: `„${fmtPct(T.smooth[STRONG] / T.n[STRONG])} sesji na mocnym sprzęcie przebiegło gładko.”`, correct: 'wiersz', why: `Mianownik to sesje na mocnym sprzęcie, a licznik — sesje bez przycięcia z tego samego wiersza: ${div(T.smooth[STRONG], T.n[STRONG])}.` },
    ],
    hints: [
      'Przeczytaj, jakie sesje stoją zaraz po liczbie procentów: „X% sesji na słabym sprzęcie”, „X% sesji z przycięciem”, „X% wszystkich sesji”. Ta grupa to mianownik: przez nią dzielimy.',
      '„Sesji na słabym sprzęcie” to cały wiersz tabeli, „sesji z przycięciem” to cała kolumna. Sprawdź, która z tych grup stoi w mianowniku.',
      `(a) ${div(T.clip[WEAK], T.n[WEAK])}: z wiersza. (b) ${div(T.clip[WEAK], T.totalClip)}: z kolumny. (c) ${div(T.clip[STRONG], T.total, 1)}: z całości. (d) ${div(T.smooth[STRONG], T.n[STRONG])}: z wiersza (komórka „bez przycięcia”).`,
    ],
    explanation: `Ta sama komórka tabeli daje trzy różne liczby, zależnie od mianownika. Zdanie (d) jest podchwytliwe: mówi o sesjach gładkich, ale mianownikiem jest wiersz mocnego sprzętu — to dopełnienie odsetka z wiersza (${fmtPct(1 - pctRow(T, STRONG))} = ${fmtPct(1)} − ${pctRowText(STRONG)}).`,
    samples: { correct: { a: 'wiersz', b: 'kolumna', c: 'calosc', d: 'wiersz' }, wrong: { a: 'kolumna', b: 'wiersz', c: 'calosc', d: 'wiersz' } },
  },
  {
    kind: 'liczbowe',
    id: '1.12-z2',
    title: 'Tempo błędów w dwóch strefach',
    prompt: `W ciągu tygodnia: Warsztat — **${fmtInt(Z2.workshop.errors)} błędów w ${fmtInt(Z2.workshop.hours)} h gry**, Galeria — **${fmtInt(Z2.gallery.errors)} błędów w ${fmtInt(Z2.gallery.hours)} h gry**.\n\n**Ile razy wyższe jest tempo błędów w Galerii niż w Warsztacie?**`,
    answer: Z2_ANSWER,
    tolerance: 0.05,
    answerText: `${fmtNum(Z2_ANSWER, 2)} (Galeria ${fmtNum(RATE_G, 2)} na godzinę, Warsztat ${fmtNum(RATE_W, 2)})`,
    mistakes: [
      { value: Z2.gallery.errors / Z2.workshop.errors, tolerance: 0.02, message: 'To stosunek samych liczb błędów, bez czasu gry. Warsztat ma więcej błędów, ale też dużo więcej godzin gry.' },
      { value: Z2.workshop.errors / Z2.gallery.errors, tolerance: 0.02, message: 'To odwrócony stosunek samych liczb błędów — bez czasu gry. Najpierw policz tempo w każdej strefie.' },
      { value: RATE_W / RATE_G, tolerance: 0.02, message: 'Tempo policzone dobrze, ale stosunek odwrócony: pytanie jest o Galerię względem Warsztatu.' },
    ],
    solution: [
      `tempo (Galeria) = błędy / godziny gry = ${fmtInt(Z2.gallery.errors)} / ${fmtInt(Z2.gallery.hours)} = ${fmtNum(RATE_G, 2)} na godzinę`,
      `tempo (Warsztat) = ${fmtInt(Z2.workshop.errors)} / ${fmtInt(Z2.workshop.hours)} = ${fmtNum(RATE_W, 2)} na godzinę`,
      `stosunek = tempo (Galeria) / tempo (Warsztat) = ${fmtNum(RATE_G, 2)} / ${fmtNum(RATE_W, 2)} = ${fmtNum(Z2_ANSWER, 2)}`,
    ],
    hints: [
      'Tempo = liczba zdarzeń / czas obserwacji. Policz je osobno w każdej strefie, dopiero potem porównuj.',
      `Galeria ma ${fmtNum(RATE_G, 2)} błędu na godzinę gry, Warsztat ${fmtNum(RATE_W, 2)}. Która liczba idzie do licznika?`,
      `${fmtInt(Z2.gallery.errors)} / ${fmtInt(Z2.gallery.hours)} = ${fmtNum(RATE_G, 2)}; ${fmtInt(Z2.workshop.errors)} / ${fmtInt(Z2.workshop.hours)} = ${fmtNum(RATE_W, 2)}; ${fmtNum(RATE_G, 2)} / ${fmtNum(RATE_W, 2)} = ${fmtNum(Z2_ANSWER, 2)}.`,
    ],
    explanation: `Warsztat ma więcej błędów (${fmtInt(Z2.workshop.errors)} wobec ${fmtInt(Z2.gallery.errors)}), ale gra się w nim ${krotnie(Z2.workshop.hours / Z2.gallery.hours)} dłużej. Na godzinę gry Galeria psuje się ${krotnie(Z2_ANSWER)} częściej. „Więcej zdarzeń w grupie” nie znaczy „grupa gorsza”, dopóki nie podzielisz przez czas obserwacji.`,
    samples: { correct: fmtNum(Z2_ANSWER, 2), wrong: fmtNum(Z2.workshop.errors / Z2.gallery.errors, 2) },
  },
  {
    kind: 'liczbowe',
    id: '1.12-z3',
    title: 'O ile procent spadło',
    prompt: `Po poprawce odsetek sesji z przycięciem spadł z **${fmtPct(Z3.before)}** do **${fmtPct(Z3.after)}**.\n\n**O ile procent (względnie) spadł?**`,
    answer: Z3_ANSWER,
    tolerance: 0.5,
    unit: '%',
    answerText: fmtPct(Z3_ANSWER / 100),
    mistakes: [
      { value: Z3_PP, tolerance: 0.2, message: 'To różnica w punktach procentowych. Pytanie jest o zmianę względną: jaką częścią wartości sprzed zmiany jest ta różnica.' },
      { value: (Z3_PP / (Z3.after * 100)) * 100, tolerance: 0.5, message: 'Różnicę podzielono przez wartość PO zmianie. Zmianę względną liczy się względem wartości PRZED zmianą.' },
    ],
    solution: [
      `różnica = przed − po = ${fmtNum(Z3.before * 100)} − ${fmtNum(Z3.after * 100)} = ${ppText(Z3_PP, 1)}`,
      `zmiana względna = różnica / wartość przed = ${fmtNum(Z3_PP)} / ${fmtNum(Z3.before * 100)} = ${fmtFixed(Z3_PP / (Z3.before * 100), 2)}, czyli ${fmtPct(Z3_ANSWER / 100)}`,
    ],
    hints: [
      'Zmiana względna = różnica / wartość przed zmianą. Najpierw policz różnicę.',
      `Różnica to ${ppText(Z3_PP, 1)}, a wartość przed zmianą — ${fmtPct(Z3.before)}.`,
      `${fmtNum(Z3.before * 100)} − ${fmtNum(Z3.after * 100)} = ${fmtNum(Z3_PP)}; ${fmtNum(Z3_PP)} / ${fmtNum(Z3.before * 100)} = ${fmtFixed(Z3_PP / (Z3.before * 100), 2)}, czyli ${fmtPct(Z3_ANSWER / 100)}.`,
    ],
    explanation: `Ta sama zmiana ma dwa poprawne opisy: „o ${ppText(Z3_PP, 1)}” i „o ${fmtPct(Z3_ANSWER / 100)} względnie”. Błędem jest tylko pomieszanie jednostek — „o ${fmtNum(Z3_PP)}%”.`,
    samples: { correct: fmtNum(Z3_ANSWER), wrong: fmtNum(Z3_PP) },
  },
  {
    kind: 'manipulacja',
    id: '1.12-z4',
    title: 'Kiedy słaby sprzęt daje połowę przycięć',
    prompt: `Mozaika z lekcji. Średni sprzęt (${sesji(COUNTS[MID])}) i mocny (${sesji(COUNTS[STRONG])}) się nie zmieniają, szanse przycięcia też (słaby ${fmtPct(CLIP_RATES[WEAK])}). **Ustaw najmniejszą liczbę sesji na słabym sprzęcie, przy której co najmniej połowa wszystkich przycięć pochodzi ze słabego sprzętu.**`,
    demo: z4Demo,
    hints: [
      'Policz najpierw przycięcia ze średniego i mocnego sprzętu — ta liczba się nie zmienia. Ile przycięć musi dać słaby sprzęt, żeby było ich co najmniej tyle samo?',
      `Średni i mocny dają razem ${fmtInt(T.clip[MID])} + ${fmtInt(T.clip[STRONG])} = ${fmtInt(Z4_OTHERS)} przycięć. Słaby daje ${fmtPct(CLIP_RATES[WEAK])} swoich sesji.`,
      `Potrzeba co najmniej ${fmtInt(Z4_OTHERS)} przycięć ze słabego: sesje × ${fmtNum(CLIP_RATES[WEAK])} ≥ ${fmtInt(Z4_OTHERS)}, czyli sesje ≥ ${fmtInt(Z4_OTHERS)} / ${fmtNum(CLIP_RATES[WEAK])} = ${fmtInt(Z4_OTHERS / CLIP_RATES[WEAK])}. Sprawdzenie: przy ${fmtInt(Z4_ANSWER)} — ${div(Z4_T.clip[WEAK], Z4_T.totalClip, 1)}; przy ${fmtInt(Z4_PREV)} — ${div(Z4_TP.clip[WEAK], Z4_TP.totalClip, 1)}. Odpowiedź: ${fmtInt(Z4_ANSWER)}.`,
    ],
    explanation: `Odsetek z kolumny zależy od tego, ile jest sesji w każdej grupie; odsetek z wiersza — nie (słaby sprzęt ma przycięcie w ${fmtPct(CLIP_RATES[WEAK])} sesji przy każdym ustawieniu suwaka). Dlatego zdanie „X% problemów pochodzi z…” zmienia się, gdy zmienia się skład użytkowników, choć sprzęt działa tak samo. Ten efekt składu wróci w lekcjach 1.14 i 2.5.`,
    check: (state) => z4Status(state as Z4State),
    samples: { correct: { n0: Z4_ANSWER }, wrong: { n0: Z4_PREV } },
  },
  {
    kind: 'znajdz-blad',
    id: '1.12-z5',
    title: 'Notatka o przycięciach',
    prompt: 'Analityk napisał notatkę o tabeli z lekcji. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Tabela z lekcji: sesje z przycięciem — słaby ${fmtInt(T.clip[WEAK])} z ${fmtInt(T.n[WEAK])}, średni ${fmtInt(T.clip[MID])} z ${fmtInt(T.n[MID])}, mocny ${fmtInt(T.clip[STRONG])} z ${fmtInt(T.n[STRONG])}. Każda sesja z przycięciem ma ${fmtInt(EVENTS_PER_CLIP)} przycięcia. Czas gry: słaby ${fmtNum(E.hours[WEAK])} h, średni ${fmtNum(E.hours[MID])} h, mocny ${fmtNum(E.hours[STRONG])} h (sesje po ${fmtInt(MINUTES[WEAK])}, ${fmtInt(MINUTES[MID])} i ${fmtInt(MINUTES[STRONG])} min).`,
    segments: [
      { id: 's1', text: `Mocny sprzęt ma najmniej sesji z przycięciem — ${fmtInt(T.clip[STRONG])}.`, isError: false, why: `Zgadza się z tabelą: ${fmtInt(T.clip[STRONG])} wobec ${fmtInt(T.clip[WEAK])} i ${fmtInt(T.clip[MID])}.` },
      {
        id: 's2',
        text: `Słaby sprzęt ma przycięcia ${krotnie(pctRow(T, WEAK) / pctRow(T, STRONG))} częściej niż mocny, czyli częściej o ${fmtNum((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100)}%.`,
        isError: true,
        why: `${fmtPct(pctRow(T, WEAK))} − ${fmtPct(pctRow(T, STRONG))} to ${ppText((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100, 1)}, nie procent. Względnie słaby ma przycięcia częściej o ${fmtNum((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100)} / ${fmtNum(pctRow(T, STRONG) * 100)} = ${fmtPct((pctRow(T, WEAK) - pctRow(T, STRONG)) / pctRow(T, STRONG))}.`,
      },
      { id: 's3', text: `Na godzinę gry słaby sprzęt ma ${krotnie(E.perHour[WEAK] / E.perHour[STRONG])} więcej przycięć niż mocny.`, isError: false, why: `Tempo: ${fmtInt(E.events[WEAK])} / ${fmtNum(E.hours[WEAK])} = ${fmtNum(E.perHour[WEAK], 2)} i ${fmtInt(E.events[STRONG])} / ${fmtNum(E.hours[STRONG])} = ${fmtNum(E.perHour[STRONG], 2)}; ${fmtNum(E.perHour[WEAK], 2)} / ${fmtNum(E.perHour[STRONG], 2)} = ${fmtNum(E.perHour[WEAK] / E.perHour[STRONG], 2)}.` },
      {
        id: 's4',
        text: `${fmtPct(pctCol(T, MID))} sesji średniego sprzętu ma przycięcie.`,
        isError: true,
        why: `${fmtPct(pctCol(T, MID))} to odsetek z kolumny: udział średniego sprzętu w sesjach z przycięciem (${div(T.clip[MID], T.totalClip)}). Wśród sesji średniego sprzętu przycięcie ma ${div(T.clip[MID], T.n[MID])}.`,
      },
      { id: 's5', text: 'Przy każdej liczbie podaję, przez co dzielę.', isError: false, why: 'Dobra praktyka: mianownik obok odsetka nie pozwala pomylić odsetka z wiersza z odsetkiem z kolumny.' },
    ],
    correctReasoning: `Różnica odsetków z wiersza słabego i mocnego sprzętu to ${ppText((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100, 1)} (${krotnie(pctRow(T, WEAK) / pctRow(T, STRONG))} częściej, względnie o ${fmtPct((pctRow(T, WEAK) - pctRow(T, STRONG)) / pctRow(T, STRONG))} więcej). Wśród sesji średniego sprzętu przycięcie ma ${fmtPct(pctRow(T, MID))}; ${fmtPct(pctCol(T, MID))} to udział średniego sprzętu we wszystkich przycięciach.`,
    hints: [
      'Sprawdź, czy różnica dwóch odsetków jest opisana w punktach procentowych, czy w procentach.',
      `Sprawdź też, czy ${fmtPct(pctCol(T, MID))} przy średnim sprzęcie to odsetek z wiersza, czy z kolumny: przez co trzeba podzielić ${fmtInt(T.clip[MID])}?`,
      `Błędne są fragmenty drugi i czwarty. Drugi: ${fmtPct(pctRow(T, WEAK))} − ${fmtPct(pctRow(T, STRONG))} = ${ppText((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100, 1)}, a względnie ${fmtNum((pctRow(T, WEAK) - pctRow(T, STRONG)) * 100)} / ${fmtNum(pctRow(T, STRONG) * 100)} = ${fmtPct((pctRow(T, WEAK) - pctRow(T, STRONG)) / pctRow(T, STRONG))}. Czwarty: ${div(T.clip[MID], T.totalClip)} to udział w przycięciach; wśród sesji średniego sprzętu ${div(T.clip[MID], T.n[MID])}. Trzeci jest dobry: ${fmtNum(E.perHour[WEAK], 2)} / ${fmtNum(E.perHour[STRONG], 2)} = ${fmtNum(E.perHour[WEAK] / E.perHour[STRONG], 2)}.`,
    ],
    explanation: 'Dwie pułapki tej lekcji naraz: różnica odsetków podana w procentach zamiast w punktach procentowych i odsetek z kolumny przeczytany jak odsetek z wiersza. Obie znikają, gdy przy każdej liczbie stoi mianownik.',
    samples: { correct: ['s2', 's4'], wrong: ['s2'] },
  },
];
