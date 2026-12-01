/**
 * Lekcja 2.13 — pięć zadań ze specyfikacji:
 *   1 predykcja (trzy światy, który jest niezależny), 2 liczbowe (odwrócony warunek: wśród wolnych klatek),
 *   3 manipulacja (najmniejsza liczba awatarów z ponad połową wolnych klatek), 4 liczbowe (oczekiwane przy
 *   niezależności), 5 znajdź błąd (brzegi bez zmian, więc związek bez zmian).
 * Wszystkie liczby z tabel świata w model.ts.
 */
import { fmtFixed, fmtInt, fmtList, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LabelItem, LineSeries, LiveFormula, Readout, Task } from '../../engine/types';
import {
  AVATARS,
  DEP_TABLE,
  INDEP_TABLE,
  K,
  MIDS,
  SAME_MEAN_SECTIONS,
  SAME_MEAN_TABLE,
  SLOW_BIN,
  SLOW_MS,
  colSums,
  condMean,
  rowSums,
  section,
  shares,
  slowCount,
  total,
  type Table,
} from './model';
import { FLAT, avatarsAt, avatarsGen, avatarsText, avatarsWith, binColor, binText, klatek, label, miniBars, miniBase, miniX, ms1, p2, type Mini } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const COLORS = Array.from({ length: K }, (_, b) => binColor(b));
const knifeParam = (def: number) => ({ id: 'noz', label: 'Nóż: liczba awatarów', kind: 'slider' as const, default: def, min: 0, max: K - 1, step: 1, format: (v: number) => avatarsText(Math.round(v)) });

// ───────────────────────────── zadanie 1: trzy światy ─────────────────────────────

const WORLDS: Array<{ id: string; name: string; table: Table }> = [
  { id: 'a', name: 'świat A', table: DEP_TABLE },
  { id: 'b', name: 'świat B', table: INDEP_TABLE },
  { id: 'c', name: 'świat C', table: SAME_MEAN_TABLE },
];
const W_X = [-7.4, 0, 7.4];
const W = { base: -4.2, pitch: 1.2, width: 0.9, h: 8 };

interface WorldsState {
  knife: number;
}

const worldsDemo: Demo<WorldsState> = {
  params: [knifeParam(0)],
  intro: 'Trzy światy po tyle samo klatek z tymi samymi liczbami awatarów. Przesuwaj nóż i porównuj przekroje przeskalowane do sumy 1. Kreska: średni czas klatki w przekroju.',
  init(env) {
    return { knife: Math.min(K - 1, Math.max(0, Math.round(num(env.params.noz, 0)))) };
  },
  view(s) {
    const labels: LabelItem[] = [];
    const lines: LineSeries[] = [];
    const items = WORLDS.flatMap((w, j) => {
      const sh = shares(section(w.table, 'awatary', s.knife));
      const m: Mini = { key: `w${w.id}`, cx: W_X[j], base: W.base, pitch: W.pitch, width: W.width, heights: sh.map((p) => p * W.h), colors: COLORS, tags: () => [`swiat-${w.id}`], info: (k) => `${w.name}, ${binText(k)}: ${p2(sh[k])} przekroju` };
      const mean = condMean(section(w.table, 'awatary', s.knife), 'awatary');
      const mx = m.cx + ((mean - MIDS[0]) / (MIDS[1] - MIDS[0]) - (K - 1) / 2) * m.pitch;
      lines.push(miniBase(m), { key: `sr-${w.id}`, points: [[mx, W.base - 0.3, 0.3], [mx, W.base + 7.2, 0.3]], color: 'accent', width: 2.5, dashed: true, tags: [`swiat-${w.id}`] });
      labels.push(label(`t-${w.id}`, [m.cx, 4.6, 0], w.name, { style: 'title', keepLit: true, tags: [`swiat-${w.id}`] }));
      labels.push(label(`sr-${w.id}`, [m.cx, 3.7, 0], `średnio ${ms1(mean)}`, { color: 'accent', style: 'muted', tags: [`swiat-${w.id}`] }));
      return miniBars(m);
    });
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'slupki', shape: 'box', items },
        { kind: 'lines', id: 'linie', series: lines },
        { kind: 'labels', id: 'podpisy', items: [...labels, label('opis', [0, -5.4, 0], `przekrój przy ${avatarsAt(s.knife)}; w każdym świecie od lewej ${binText(0).replace(' ms', '')} … ${binText(K - 1)}`, { style: 'muted' })] },
      ],
      caption: `Przekroje przy ${avatarsAt(s.knife)} w trzech światach, przeskalowane do sumy 1.`,
    };
  },
  readouts(s): Readout[] {
    return WORLDS.map((w) => {
      const sh = shares(section(w.table, 'awatary', s.knife));
      return { label: `${w.name}: przekrój przy ${avatarsAt(s.knife)}`, text: sh.map(p2).join(' / '), tag: `swiat-${w.id}` };
    });
  },
};

const C0 = SAME_MEAN_SECTIONS[0];
const C4 = SAME_MEAN_SECTIONS[K - 1];
const MID_BIN = 2;
const meanOf = (t: Table, a: number): number => condMean(section(t, 'awatary', a), 'awatary');

// ───────────────────────────── zadanie 2: wśród wolnych klatek ─────────────────────────────

const SLOW_COLS = colSums(DEP_TABLE).slice(SLOW_BIN);
const SLOW_ALL = SLOW_COLS.reduce((x, v) => x + v, 0);
const S4 = slowCount(DEP_TABLE, K - 1);
const Z2 = S4.slow / SLOW_ALL;
const Z2_REVERSED = S4.slow / S4.all;
const Z2_BY_ALL = S4.slow / total(DEP_TABLE);
const SLOW_CELLS_4 = section(DEP_TABLE, 'awatary', K - 1).slice(SLOW_BIN);
const sumText = (xs: readonly number[]): string => xs.map(fmtInt).join(' + ');

// ───────────────────────────── zadanie 3: manipulacja ─────────────────────────────

/** Najmniejsza liczba awatarów, przy której ponad połowa klatek trwa dłużej niż 24 ms (porównanie na liczbach całkowitych). */
export function firstMajority(t: Table): number | null {
  for (const a of AVATARS) {
    const sc = slowCount(t, a);
    if (sc.all > 0 && 2 * sc.slow > sc.all) return a;
  }
  return null;
}

interface KnifeState {
  knife: number;
  table: number[];
}

const Z3_ANSWER = firstMajority(DEP_TABLE)!;
const Z3_PREV = Z3_ANSWER - 1;
const slowText = (a: number): string => {
  const sc = slowCount(DEP_TABLE, a);
  return `(${sumText(section(DEP_TABLE, 'awatary', a).slice(SLOW_BIN))}) / ${fmtInt(sc.all)} = ${fmtFixed(sc.slow / sc.all, 3)}`;
};

const KN = { cx: 0, base: -3.2, pitch: 2.2, width: 1.6, h: 6 / 1500, barY: -5.6, barW: 14 };

const knifeDemo: Demo<KnifeState> = {
  params: [knifeParam(0)],
  intro: `Tabela z lekcji. Nóż wybiera przekrój: słupki to liczby klatek w pięciu koszykach czasu. Pasek na dole: jaka część przekroju trwa dłużej niż ${fmtInt(SLOW_MS)} ms; kreska — połowa.`,
  init(env) {
    return { knife: Math.min(K - 1, Math.max(0, Math.round(num(env.params.noz, 0)))), table: [...DEP_TABLE] };
  },
  view(s) {
    const counts = section(s.table, 'awatary', s.knife);
    const sc = slowCount(s.table, s.knife);
    const m: Mini = { key: 'p', cx: KN.cx, base: KN.base, pitch: KN.pitch, width: KN.width, heights: counts.map((v) => v * KN.h), colors: COLORS, tags: (k) => [k >= SLOW_BIN ? 'wolne' : 'szybkie'], info: (k) => `${binText(k)}: ${klatek(counts[k])}` };
    const share = sc.all > 0 ? sc.slow / sc.all : 0;
    const x0 = -KN.barW / 2;
    const wSlow = share * KN.barW;
    const bar = [
      ...(wSlow < KN.barW ? [{ key: 'pasek-szybkie', pos: [x0 + wSlow + (KN.barW - wSlow) / 2, KN.barY, 0] as [number, number, number], size: [KN.barW - wSlow, 0.6, 0.2] as [number, number, number], color: 'blue' as const, tags: ['szybkie'] }] : []),
      ...(wSlow > 0 ? [{ key: 'pasek-wolne', pos: [x0 + wSlow / 2, KN.barY, 0] as [number, number, number], size: [wSlow, 0.6, 0.2] as [number, number, number], color: 'orange' as const, tags: ['wolne'] }] : []),
    ];
    const labels: LabelItem[] = [
      label('tytul', [0, 4.6, 0], `przekrój przy ${avatarsAt(s.knife)}: ${klatek(sc.all)}`, { style: 'title', keepLit: true }),
      ...counts.map((v, k) => label(`v-${k}`, [miniX(m, k), KN.base + Math.max(0.03, m.heights[k]) + 0.4, 0], fmtInt(v), { style: 'muted' })),
      ...Array.from({ length: K }, (_, k) => label(`k-${k}`, [miniX(m, k), KN.base - 0.45, 0], binText(k).replace(' ms', ''), { style: 'muted' })),
      label('pasek', [x0 - 0.1, KN.barY + 0.75, 0], `> ${fmtInt(SLOW_MS)} ms: ${fmtInt(sc.slow)} z ${fmtInt(sc.all)}`, { anchor: 'left', color: 'orange', tags: ['wolne'] }),
      label('polowa', [0.1, KN.barY + 0.75, 0], 'połowa', { anchor: 'left', style: 'muted', color: 'accent' }),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'slupki', shape: 'box', items: [...miniBars(m), ...bar] },
        { kind: 'lines', id: 'linie', series: [miniBase(m), { key: 'polowa', points: [[0, KN.barY - 0.55, 0.3], [0, KN.barY + 0.55, 0.3]], color: 'accent', width: 3 }] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Nóż przy ${avatarsAt(s.knife)}. Pomarańczowe: klatki dłuższe niż ${fmtInt(SLOW_MS)} ms.`,
    };
  },
  formulas(s): LiveFormula[] {
    const sc = slowCount(s.table, s.knife);
    if (sc.all === 0) return [];
    const cells = section(s.table, 'awatary', s.knife).slice(SLOW_BIN);
    return [
      {
        result: { label: `szansa (> ${fmtInt(SLOW_MS)} ms przy ${avatarsAt(s.knife)})`, value: sc.slow / sc.all, text: fmtFixed(sc.slow / sc.all, 3), tag: 'wolne' },
        expr: [
          '(',
          ...cells.flatMap((v, j) => [...(j > 0 ? ['+'] : []), { label: `klatki ${binText(SLOW_BIN + j)}`, value: v, text: fmtInt(v), tag: 'wolne' }]),
          ')',
          '/',
          { label: 'klatki w przekroju', value: sc.all, text: fmtInt(sc.all) },
        ],
      },
    ];
  },
};

// ───────────────────────────── zadanie 4: oczekiwane przy niezależności ─────────────────────────────

const ROWS = rowSums(DEP_TABLE);
const N = total(DEP_TABLE);
const P0 = ROWS[0] / N;
const PSLOW = SLOW_ALL / N;
const Z4 = P0 * PSLOW * N;
const S0 = slowCount(DEP_TABLE, 0);

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'predykcja',
    id: '2.13-z1',
    title: 'Który świat jest niezależny',
    prompt: `Trzy światy po tyle samo klatek Areny, w każdym te same liczby klatek z ${fmtList(AVATARS.map(fmtInt))} awatarami. Po odpowiedzi zobaczysz ich przekroje i nóż do przesuwania.\n\n- **A** — świat z lekcji;\n- **B** — każdy przekrój ma ten sam kształt co brzeg czasu klatki;\n- **C** — średni czas klatki w każdym przekroju jest taki sam, ale czasy rozchodzą się coraz szerzej z tłumem: bez awatarów większość klatek trwa ${binText(MID_BIN)}, przy ${avatarsAt(K - 1)} czasy rozkładają się równo.\n\n**Na podstawie tych opisów rozstrzygnij: w którym świecie czas klatki nie zależy od liczby awatarów?**`,
    input: {
      type: 'choice',
      options: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
        { id: 'c', text: 'C' },
        { id: 'bc', text: 'B i C' },
      ],
    },
    hints: [
      'Niezależność to nie „ta sama średnia”, tylko „ten sam przekrój”: wiedza o liczbie awatarów nie może zmieniać żadnej szansy.',
      `Sprawdź w świecie C jedną szansę w dwóch przekrojach: jaka część klatek trwa ${binText(MID_BIN)} bez awatarów, a jaka przy ${avatarsAt(K - 1)}?`,
      `W C bez awatarów ${fmtPct(C0[MID_BIN])} klatek trwa ${binText(MID_BIN)}, przy ${avatarsAt(K - 1)} — ${fmtPct(C4[MID_BIN])}. Wiedza o awatarach zmienia tę szansę, więc C jest zależny, choć średnia się nie rusza (${ms1(meanOf(SAME_MEAN_TABLE, 0))} i ${ms1(meanOf(SAME_MEAN_TABLE, K - 1))}). W A przekroje przesuwają się w prawo. Tylko w B wszystkie przekroje są jednakowe: niezależny jest tylko B.`,
    ],
    explanation: `Niezależność znaczy: każdy przekrój warunkowy jest taki sam i równy brzegowi. Średnia warunkowa to tylko jedna liczba z przekroju — jej stałość nie wystarcza. W świecie C średnia w każdym przekroju to ${ms1(meanOf(SAME_MEAN_TABLE, 0))}, ale kształt się zmienia, więc zmienne są zależne.`,
    demo: worldsDemo,
    reveal(answer) {
      const ok = answer === 'b';
      const comment = ok
        ? `Tak. Przesuń nóż: w B przekrój się nie zmienia, w A szczyt wędruje w prawo, a w C średnia stoi w miejscu (${ms1(meanOf(SAME_MEAN_TABLE, 0))}), ale kształt się zmienia — bez awatarów ${fmtPct(C0[MID_BIN])} klatek trwa ${binText(MID_BIN)}, przy ${avatarsAt(K - 1)} ${fmtPct(C4[MID_BIN])}.`
        : answer === 'bc'
          ? `To najczęstsza pomyłka: w C średnia w każdym przekroju to ${ms1(meanOf(SAME_MEAN_TABLE, 0))}, więc wygląda na brak związku. Ale bez awatarów ${fmtPct(C0[MID_BIN])} klatek trwa ${binText(MID_BIN)}, a przy ${avatarsAt(K - 1)} ${fmtPct(C4[MID_BIN])} — inny kształt przekroju to zależność. Niezależny jest tylko B.`
          : answer === 'c'
            ? `W C stała jest tylko średnia (${ms1(meanOf(SAME_MEAN_TABLE, 0))}). Kształt przekroju się zmienia: bez awatarów ${fmtPct(C0[MID_BIN])} klatek trwa ${binText(MID_BIN)}, przy ${avatarsAt(K - 1)} ${fmtPct(C4[MID_BIN])}. Niezależny jest B: tam wszystkie przekroje są jednakowe.`
            : `A to świat z lekcji: średni czas rośnie od ${ms1(meanOf(DEP_TABLE, 0))} do ${ms1(meanOf(DEP_TABLE, K - 1))}. Niezależny jest B: tam wszystkie przekroje są jednakowe.`;
      return { truthText: 'tylko B', verdict: ok ? 'trafione' : answer === 'bc' ? 'blisko' : 'daleko', comment };
    },
    samples: { correct: 'b', wrong: 'bc' },
  },
  {
    kind: 'liczbowe',
    id: '2.13-z2',
    title: 'Wśród wolnych klatek',
    prompt: `Tabela z lekcji (${klatek(N)}). **Jaka część klatek dłuższych niż ${fmtInt(SLOW_MS)} ms miała w kadrze ${avatarsText(K - 1)}?** Wpisz ułamek, procent albo dzielenie.`,
    answer: Z2,
    tolerance: 0.005,
    answerText: `${fmtFixed(Z2, 2)} (czyli ${fmtPct(Z2)})`,
    mistakes: [
      { value: Z2_REVERSED, message: `To szansa klatki dłuższej niż ${fmtInt(SLOW_MS)} ms *pod warunkiem* ${avatarsGen(K - 1)} — warunek odwrócony. Pytanie zawęża świat do wolnych klatek.` },
      { value: Z2_BY_ALL, tolerance: 0.0005, message: `Podzielone przez wszystkie klatki. Pytanie pyta o część klatek *dłuższych niż ${fmtInt(SLOW_MS)} ms*, więc mianownikiem jest tylko ta grupa.` },
    ],
    solution: [
      `klatki > ${fmtInt(SLOW_MS)} ms przy ${avatarsAt(K - 1)} = ${sumText(SLOW_CELLS_4)} = ${fmtInt(S4.slow)}`,
      `wszystkie klatki > ${fmtInt(SLOW_MS)} ms = ${sumText(SLOW_COLS)} = ${fmtInt(SLOW_ALL)}`,
      `część = ${fmtInt(S4.slow)} / ${fmtInt(SLOW_ALL)} = ${fmtFixed(Z2, 2)}`,
    ],
    hints: [
      `Świat zawęża się do klatek dłuższych niż ${fmtInt(SLOW_MS)} ms — nóż ustawiamy na koszykach czasu, a nie na liczbie awatarów.`,
      `Mianownik: dwie prawe kolumny tabeli razem, ${sumText(SLOW_COLS)} = ${fmtInt(SLOW_ALL)} klatek.`,
      `Licznik: pola ${fmtList(Array.from({ length: K - SLOW_BIN }, (_, j) => binText(SLOW_BIN + j)))} w rzędzie „${avatarsText(K - 1)}”: ${sumText(SLOW_CELLS_4)} = ${fmtInt(S4.slow)}. Wynik: ${fmtInt(S4.slow)} / ${fmtInt(SLOW_ALL)} = ${fmtFixed(Z2, 2)}.`,
    ],
    explanation: `Ten sam licznik (${fmtInt(S4.slow)} klatek: tłum i wolna klatka naraz) daje dwie różne szanse zależnie od mianownika: ${fmtInt(S4.slow)} / ${fmtInt(S4.all)} = ${p2(Z2_REVERSED)} to szansa wolnej klatki przy ${avatarsAt(K - 1)}, a ${fmtInt(S4.slow)} / ${fmtInt(SLOW_ALL)} = ${p2(Z2)} — szansa ${avatarsGen(K - 1)} wśród wolnych klatek. To rozkład warunkowy w drugą stronę.`,
    samples: { correct: fmtFixed(Z2, 2), wrong: fmtFixed(Z2_REVERSED, 2) },
  },
  {
    kind: 'manipulacja',
    id: '2.13-z3',
    title: 'Kiedy wolne klatki przeważają',
    prompt: `Tabela z lekcji, nóż wybiera liczbę awatarów. **Ustaw nóż na najmniejszej liczbie awatarów, przy której ponad połowa klatek trwa dłużej niż ${fmtInt(SLOW_MS)} ms.**`,
    demo: knifeDemo,
    hints: [
      'W każdym przekroju dodaj dwie prawe kolumny i podziel przez sumę przekroju. Zacznij od zera awatarów i idź w górę.',
      `Przy ${avatarsAt(Z3_PREV)}: ${slowText(Z3_PREV)} — to jeszcze nie ponad połowa.`,
      `Przy ${avatarsAt(Z3_ANSWER)}: ${slowText(Z3_ANSWER)}, czyli ponad połowa. Przy mniejszych liczbach awatarów udział był mniejszy, więc odpowiedź to ${avatarsText(Z3_ANSWER)}.`,
    ],
    explanation: `Udział wolnych klatek rośnie z liczbą awatarów: ${AVATARS.map((a) => fmtPct(slowCount(DEP_TABLE, a).slow / slowCount(DEP_TABLE, a).all)).join(', ')}. Połowę przekracza dopiero przy ${avatarsAt(Z3_ANSWER)}. W każdym przekroju dzielimy przez jego własną liczbę klatek — porównanie samych liczb klatek wprowadzałoby w błąd, bo przekroje są różnej wielkości.`,
    check(state) {
      const s = state as KnifeState;
      const sc = slowCount(s.table, s.knife);
      const first = firstMajority(s.table);
      const head = `W przekroju ${klatek(sc.all)}, z tego > ${fmtInt(SLOW_MS)} ms: ${fmtInt(sc.slow)} (${fmtFixed(sc.all > 0 ? sc.slow / sc.all : 0, 3)})`;
      if (!(sc.all > 0 && 2 * sc.slow > sc.all)) return { ok: false, status: `${head} — to nie jest ponad połowa. ${first !== null && first > s.knife ? 'Zwiększ liczbę awatarów.' : 'Szukaj gdzie indziej.'}` };
      if (first !== null && first < s.knife) return { ok: false, status: `${head} — ponad połowa, ale przy mniejszej liczbie awatarów też już było ponad połowę. Przesuń nóż niżej.` };
      return { ok: true, status: `${head} — ponad połowa, a przy mniejszej liczbie awatarów jeszcze nie. To najmniejsza taka liczba.` };
    },
    samples: { correct: { noz: Z3_ANSWER }, wrong: { noz: K - 1 } },
  },
  {
    kind: 'liczbowe',
    id: '2.13-z4',
    title: 'Ile byłoby przy niezależności',
    prompt: `Klatek z ${avatarsWith(0)} jest ${fmtPct(P0)}, klatek dłuższych niż ${fmtInt(SLOW_MS)} ms — ${fmtPct(PSLOW)}. **Ile klatek „${avatarsText(0)} i > ${fmtInt(SLOW_MS)} ms” byłoby wśród ${fmtInt(N)}, gdyby te zmienne były niezależne?**`,
    answer: Z4,
    tolerance: 1,
    answerText: fmtInt(Z4),
    mistakes: [
      { value: SLOW_ALL, message: `To wszystkie klatki dłuższe niż ${fmtInt(SLOW_MS)} ms. Pytanie dotyczy tylko tych, które jednocześnie mają ${avatarsText(0)}.` },
      { value: ROWS[0], message: `To wszystkie klatki z ${avatarsWith(0)}. Potrzebna jest część wspólna: obie cechy naraz.` },
      { value: ROWS[0] + SLOW_ALL, message: 'Liczby zostały dodane. Przy niezależności szansa „i” to iloczyn szans, nie suma.' },
    ],
    solution: [
      `szansa (${avatarsText(0)} i > ${fmtInt(SLOW_MS)} ms) przy niezależności = szansa (${avatarsText(0)}) × szansa (> ${fmtInt(SLOW_MS)} ms) = ${p2(P0)} × ${p2(PSLOW)} = ${fmtFixed(P0 * PSLOW, 3)}`,
      `klatki = ${fmtFixed(P0 * PSLOW, 3)} × ${fmtInt(N)} = ${fmtInt(Z4)}`,
    ],
    hints: [
      'Przy niezależności szansa „i” to iloczyn szans (lekcja 2.4).',
      `${p2(P0)} × ${p2(PSLOW)} = ${fmtFixed(P0 * PSLOW, 3)} — to szansa jednego takiego pola. Zostaje zamienić ją na liczbę klatek.`,
      `${fmtFixed(P0 * PSLOW, 3)} × ${fmtInt(N)} = ${fmtInt(Z4)} klatek.`,
    ],
    explanation: `W danych takich klatek jest ${fmtInt(S0.slow)}, czyli ${krotnie(Z4 / S0.slow)} mniej, niż dałaby niezależność. Tak duża różnica to ślad zależności: przy pustej arenie wolnych klatek jest dużo mniej niż przeciętnie. Taka tabela „oczekiwane przy niezależności” to punkt wyjścia testu chi-kwadrat (lekcja 8.D8).`,
    samples: { correct: fmtInt(Z4), wrong: fmtInt(SLOW_ALL) },
  },
  {
    kind: 'znajdz-blad',
    id: '2.13-z5',
    title: 'Te same histogramy',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz fragmenty, w których rozumowanie się psuje.**',
    context: 'Po zmianie buildu histogram czasu klatki w Arenie i histogram liczby awatarów w kadrze wyglądają identycznie jak przed zmianą.',
    segments: [
      { id: 's1', text: 'Brzegowy rozkład czasu klatki się nie zmienił,', isError: false, why: 'To prawda: histogram czasu klatki to właśnie rozkład brzegowy czasu, a ten jest taki sam.' },
      { id: 's2', text: 'rozkład liczby awatarów też nie,', isError: false, why: 'Też prawda: drugi histogram to rozkład brzegowy liczby awatarów.' },
      {
        id: 's3',
        text: 'więc wpływ tłumu na czas klatki jest taki sam jak przed zmianą.',
        isError: true,
        why: 'Z brzegów nie da się odczytać zależności: te same dwa histogramy pasują i do świata, w którym tłum wydłuża klatki, i do takiego, w którym nic nie zmienia. Trzeba porównać przekroje warunkowe przed i po.',
      },
    ],
    correctReasoning: 'Oba rozkłady brzegowe się nie zmieniły — to prawda. Ale związek tłumu z czasem klatki siedzi w środku tabeli: w przekrojach warunkowych (np. szansa wolnej klatki przy każdej liczbie awatarów). Żeby coś o nim powiedzieć, trzeba porównać te przekroje przed i po zmianie.',
    hints: [
      'Dwa pierwsze fragmenty opisują histogramy. Zastanów się, czy z dwóch histogramów da się złożyć tabelę dwóch zmiennych.',
      'W lekcji świat zależny i niezależny miały identyczne ściany. Co to mówi o trzecim fragmencie?',
      'Błędny jest tylko trzeci fragment: brzegi te same, ale przekroje mogły się zmienić. Poprawnie: porównać przekroje warunkowe przed i po.',
    ],
    explanation: 'Wniosek przeskakuje z brzegów na zależność. To pułapka „brzegi mówią wszystko”: ten sam komplet brzegów pasuje do wielu różnych tabel łącznych.',
    samples: { correct: ['s3'], wrong: ['s1', 's3'] },
  },
];

