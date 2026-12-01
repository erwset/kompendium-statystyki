/**
 * Lekcja 2.13 — pułapki, każda z pokazem na scenie płaskiej:
 *   1. przekroje porównywane bez przeskalowania (liczby klatek zamiast szans warunkowych),
 *   2. „brzegi mówią wszystko" — te same ściany pasują do świata zależnego i niezależnego,
 *   3. przekrój z garstki klatek — szum w losowych danych, zero w polu to jeszcze nie „nigdy".
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LineSeries, LiveFormula, Readout, Trap } from '../../engine/types';
import { probNone } from '../../stats/prob';
import { AVATARS, DEP_TABLE, K, SLOW_BIN, SLOW_MS, STREAM_TRAP_NOISE, cellIndex, colSums, drawFrames, mixTable, rowSums, section, shares, slowCount, tally, total, type Table } from './model';
import { FLAT, avatarsAt, avatarsText, binColor, binText, klatek, label, miniBars, miniBase, miniX, type Mini } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const COLORS = Array.from({ length: K }, (_, b) => binColor(b));
const p3 = (x: number): string => fmtFixed(x, 3);

/** Dwa małe histogramy obok siebie (pułapki 1 i 3). */
const PAIR = { left: -5.4, right: 5.4, base: -4.4, pitch: 1.8, width: 1.3 };
/** Podziałki: liczby klatek (na 1 000 klatek → 5 jednostek) i szanse (1 → 10 jednostek). */
const COUNT_H = 5 / 1000;
const SHARE_H = 10;

function pairMini(key: string, cx: number, heights: number[], a: number, info: (k: number) => string): Mini {
  return { key, cx, base: PAIR.base, pitch: PAIR.pitch, width: PAIR.width, heights, colors: COLORS, tags: (k) => [`${key}-${k}`, `wiersz-${a}`], info };
}

/** Podpisy koszyków pod małym histogramem. */
function binLabels(m: Mini): LabelItem[] {
  return Array.from({ length: K }, (_, k) => label(`${m.key}-kosz-${k}`, [miniX(m, k), m.base - 0.45, 0], binText(k).replace(' ms', ''), { style: 'muted' }));
}

// ───────────────────────────── 1. przekroje bez przeskalowania ─────────────────────────────

/** Przekroje porównywane w pułapce: przy 2 i przy 4 awatarach, koszyk 28–32 ms. */
export const T1 = { low: 2, high: 4, bin: K - 1 };

interface ScaleState {
  scaled: boolean;
  table: number[];
}

function t1Values(t: Table, a: number, scaled: boolean): number[] {
  const row = section(t, 'awatary', a);
  return scaled ? shares(row) : row;
}

const scaleDemo: Demo<ScaleState> = {
  params: [
    {
      id: 'skala',
      label: 'Przekroje',
      kind: 'choice',
      default: 'liczby',
      options: [
        { value: 'liczby', label: 'liczby klatek' },
        { value: 'skala', label: 'przeskalowane do sumy 1' },
      ],
    },
  ],
  intro: `Dwa przekroje z lekcji: przy ${avatarsAt(T1.low)} (z lewej) i przy ${avatarsAt(T1.high)} (z prawej). Przełącz widok i obserwuj słupek ${binText(T1.bin)}.`,
  init(env) {
    return { scaled: env.params.skala === 'skala', table: [...DEP_TABLE] };
  },
  view(s) {
    const rows = rowSums(s.table);
    const actors: ActorSpec[] = [];
    const labels: LabelItem[] = [];
    const lines: LineSeries[] = [];
    const items = [T1.low, T1.high].flatMap((a, j) => {
      const vals = t1Values(s.table, a, s.scaled);
      const m = pairMini(`p${j}`, j === 0 ? PAIR.left : PAIR.right, vals.map((v) => (s.scaled ? v * SHARE_H : v * COUNT_H)), a, (k) => `${avatarsText(a)}, ${binText(k)}: ${klatek(section(s.table, 'awatary', a)[k])}`);
      lines.push(miniBase(m));
      labels.push(...binLabels(m));
      labels.push(label(`tytul-${j}`, [m.cx, 5.6, 0], `${avatarsText(a)}: ${klatek(rows[a])}`, { style: 'title', keepLit: true }));
      labels.push(
        label(`wynik-${j}`, [miniX(m, T1.bin), PAIR.base + m.heights[T1.bin] + 0.45, 0], s.scaled ? p3(vals[T1.bin]) : fmtInt(vals[T1.bin]), {
          color: 'orange',
          tags: [`p${j}-${T1.bin}`],
        }),
      );
      return miniBars(m);
    });
    actors.push({ kind: 'blocks', id: 'slupki', shape: 'box', items }, { kind: 'lines', id: 'linie', series: lines }, { kind: 'labels', id: 'podpisy', items: labels });
    return {
      camera: FLAT,
      actors,
      caption: s.scaled ? 'Każdy przekrój podzielony przez swoją liczbę klatek: słupki dają razem 1.' : 'Liczby klatek: przekrój przy większej liczbie klatek ma z góry wyższe słupki.',
    };
  },
  readouts(s): Readout[] {
    const lo = section(s.table, 'awatary', T1.low)[T1.bin];
    const hi = section(s.table, 'awatary', T1.high)[T1.bin];
    const rows = rowSums(s.table);
    const pl = lo / rows[T1.low];
    const ph = hi / rows[T1.high];
    return [
      { label: `liczby klatek ${binText(T1.bin)}: ${avatarsText(T1.high)} / ${avatarsText(T1.low)}`, text: `${fmtInt(hi)} / ${fmtInt(lo)} = ${krotnie(hi / lo)}` },
      { label: `szanse warunkowe ${binText(T1.bin)}: ${avatarsText(T1.high)} / ${avatarsText(T1.low)}`, text: `${p3(ph)} / ${p3(pl)} = ${krotnie(ph / pl)}`, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const rows = rowSums(s.table);
    return [T1.low, T1.high].map((a) => {
      const v = section(s.table, 'awatary', a)[T1.bin];
      return {
        result: { label: `szansa (${binText(T1.bin)} przy ${avatarsAt(a)})`, value: v / rows[a], text: p3(v / rows[a]), tag: `wiersz-${a}` },
        expr: [
          { label: 'klatki w polu', value: v, text: fmtInt(v) },
          '/',
          { label: 'klatki w przekroju', value: rows[a], text: fmtInt(rows[a]), tag: `wiersz-${a}` },
        ],
      };
    });
  },
};

// ───────────────────────────── 2. brzegi mówią wszystko ─────────────────────────────

interface MixState {
  strength: number;
  table: number[];
}

const MIX = { marginBase: 0.9, marginH: 12, left: -5.5, right: 5.5, mPitch: 1.2, mWidth: 0.9, secBase: -5.1, secH: 7, secPitch: 0.72, secWidth: 0.56 };
const SEC_X = [-8.8, -4.4, 0, 4.4, 8.8];

const mixDemo: Demo<MixState> = {
  params: [{ id: 'sila', label: 'Siła zależności', help: '0 — świat niezależny, 1 — świat z lekcji.', kind: 'slider', default: 1, min: 0, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) }],
  intro: 'U góry dwa brzegi (ściany z lekcji), na dole pięć przekrojów przeskalowanych do sumy 1. Przesuwaj suwak siły zależności.',
  init(env) {
    const strength = Math.min(1, Math.max(0, Math.round(num(env.params.sila, 1) * 10) / 10));
    return { strength, table: mixTable(strength) };
  },
  view(s) {
    const n = total(s.table);
    const cols = colSums(s.table).map((v) => v / n);
    const rows = rowSums(s.table).map((v) => v / n);
    const mt: Mini = { key: 'brzeg-czas', cx: MIX.left, base: MIX.marginBase, pitch: MIX.mPitch, width: MIX.mWidth, heights: cols.map((p) => p * MIX.marginH), colors: cols.map(() => 'neutral'), tags: (k) => [`tyl-${k}`] };
    const ma: Mini = { key: 'brzeg-aw', cx: MIX.right, base: MIX.marginBase, pitch: MIX.mPitch, width: MIX.mWidth, heights: rows.map((p) => p * MIX.marginH), colors: rows.map(() => 'neutral'), tags: (k) => [`bok-${k}`] };
    const secs: Mini[] = AVATARS.map((a) => ({
      key: `przekroj-${a}`,
      cx: SEC_X[a],
      base: MIX.secBase,
      pitch: MIX.secPitch,
      width: MIX.secWidth,
      heights: shares(section(s.table, 'awatary', a)).map((p) => p * MIX.secH),
      colors: COLORS,
      tags: () => [`wiersz-${a}`],
      info: (k) => `${avatarsText(a)}, ${binText(k)}: ${klatek(s.table[cellIndex(a, k)])}`,
    }));
    const labels: LabelItem[] = [
      label('t-czas', [MIX.left, 5.9, 0], 'brzeg: czas klatki', { style: 'title', keepLit: true }),
      label('t-aw', [MIX.right, 5.9, 0], `brzeg: awatary ${fmtInt(AVATARS[0])}–${fmtInt(AVATARS[K - 1])}`, { style: 'title', keepLit: true }),
      ...AVATARS.map((a) => label(`t-${a}`, [SEC_X[a], -1.3, 0], avatarsText(a), { style: 'title', keepLit: true, tags: [`wiersz-${a}`] })),
      label('opis', [0, -6.1, 0], `w każdym przekroju od lewej: ${binText(0).replace(' ms', '')} … ${binText(K - 1)}`, { style: 'muted' }),
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'slupki', shape: 'box', items: [...miniBars(mt), ...miniBars(ma), ...secs.flatMap(miniBars)] },
        { kind: 'lines', id: 'linie', series: [miniBase(mt), miniBase(ma), ...secs.map(miniBase)] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Siła zależności ${fmtNum(s.strength, 1)}. Brzegi u góry się nie zmieniają; przekroje na dole — tak.`,
    };
  },
  readouts(s): Readout[] {
    const n = total(s.table);
    const out: Readout[] = [0, K - 1].map((a) => {
      const sc = slowCount(s.table, a);
      return { label: `szansa klatki > ${fmtInt(SLOW_MS)} ms przy ${avatarsAt(a)}`, text: fmtFixed(sc.slow / sc.all, 2), value: sc.slow / sc.all, tag: `wiersz-${a}`, strong: true };
    });
    const slowAll = colSums(s.table).slice(SLOW_BIN).reduce((x, v) => x + v, 0) / n;
    out.push({ label: `brzeg: szansa klatki > ${fmtInt(SLOW_MS)} ms (wszystkie klatki)`, text: fmtFixed(slowAll, 2), value: slowAll });
    return out;
  },
  formulas(s): LiveFormula[] {
    return [0, K - 1].map((a) => {
      const sc = slowCount(s.table, a);
      return {
        result: { label: `szansa (> ${fmtInt(SLOW_MS)} ms przy ${avatarsAt(a)})`, value: sc.slow / sc.all, text: fmtFixed(sc.slow / sc.all, 2), tag: `wiersz-${a}` },
        expr: [
          { label: `klatki > ${fmtInt(SLOW_MS)} ms w przekroju`, value: sc.slow, text: fmtInt(sc.slow) },
          '/',
          { label: 'klatki w przekroju', value: sc.all, text: fmtInt(sc.all), tag: `wiersz-${a}` },
        ],
      };
    });
  },
};

// ───────────────────────────── 3. przekrój z garstki klatek ─────────────────────────────

/** Liczby klatek w pokazie: mała próba i pełna. */
export const T3_FRAMES = [1000, 10_000];
/** Przykład w treści: rzadka szybka klatka w tłumie — raz na tyle klatek… */
export const T3_RARE = 0.002;
/** …a przekrój ma tyle klatek (mała próba). */
export const T3_SMALL = 100;

interface NoiseState {
  frames: number;
  table: number[];
}

const noiseDemo: Demo<NoiseState> = {
  params: [{ id: 'klatki', label: 'Klatek ogółem (losowo)', kind: 'slider', default: T3_FRAMES[0], values: T3_FRAMES, format: fmtInt }],
  intro: `Klatki losowane z tabeli lekcji, każda osobno. Klikaj „Nowe ziarno” pod sceną i patrz, jak skaczą oba przekroje. Kreski na słupkach: przekrój z dokładnej tabeli.`,
  init(env) {
    const frames = num(env.params.klatki, T3_FRAMES[0]) >= T3_FRAMES[1] ? T3_FRAMES[1] : T3_FRAMES[0];
    return { frames, table: tally(drawFrames(DEP_TABLE, frames, 'random', env.rng(STREAM_TRAP_NOISE))) };
  },
  view(s) {
    const rows = rowSums(s.table);
    const labels: LabelItem[] = [];
    const lines: LineSeries[] = [];
    const items = [0, K - 1].flatMap((a, j) => {
      const sh = shares(section(s.table, 'awatary', a));
      const exact = shares(section(DEP_TABLE, 'awatary', a));
      const m = pairMini(`p${j}`, j === 0 ? PAIR.left : PAIR.right, sh.map((p) => p * SHARE_H), a, (k) => `${avatarsText(a)}, ${binText(k)}: ${klatek(section(s.table, 'awatary', a)[k])} z ${fmtInt(rows[a])}`);
      lines.push(miniBase(m));
      exact.forEach((p, k) => {
        const y = PAIR.base + p * SHARE_H;
        lines.push({ key: `ref-${j}-${k}`, points: [[miniX(m, k) - PAIR.width / 2 - 0.12, y, 0.3], [miniX(m, k) + PAIR.width / 2 + 0.12, y, 0.3]], color: 'accent', width: 2.5, tags: ['dokladne'] });
      });
      labels.push(...binLabels(m));
      labels.push(label(`tytul-${j}`, [m.cx, 5.6, 0], `${avatarsText(a)}: ${klatek(rows[a])} w przekroju`, { style: 'title', keepLit: true, tags: [`wiersz-${a}`] }));
      return miniBars(m);
    });
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'slupki', shape: 'box', items },
        { kind: 'lines', id: 'linie', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `${klatek(s.frames)} wylosowanych z tabeli lekcji. Słupki: przekroje z tych klatek, przeskalowane do sumy 1; kreski: przekroje z dokładnej tabeli.`,
    };
  },
  readouts(s): Readout[] {
    const rows = rowSums(s.table);
    return [0, K - 1].map((a) => {
      const sh = shares(section(s.table, 'awatary', a));
      const exact = shares(section(DEP_TABLE, 'awatary', a));
      const dev = sh.reduce((m, p, k) => Math.max(m, Math.abs(p - exact[k])), 0);
      return { label: `przekrój przy ${avatarsAt(a)}: ${klatek(rows[a])}, największe odchylenie od tabeli`, text: fmtFixed(dev, 2), value: dev, tag: `wiersz-${a}` };
    });
  },
  formulas(s): LiveFormula[] {
    const rows = rowSums(s.table);
    const a = K - 1;
    const b = K - 1;
    const v = s.table[cellIndex(a, b)];
    if (rows[a] === 0) return [];
    return [
      {
        result: { label: `szansa (${binText(b)} przy ${avatarsAt(a)}) z tych klatek`, value: v / rows[a], text: fmtFixed(v / rows[a], 2), tag: `wiersz-${a}` },
        expr: [
          { label: 'klatki w polu', value: v, text: fmtInt(v) },
          '/',
          { label: 'klatki w przekroju', value: rows[a], text: fmtInt(rows[a]), tag: `wiersz-${a}` },
        ],
        note: `Z dokładnej tabeli: ${fmtFixed(shares(section(DEP_TABLE, 'awatary', a))[b], 2)}.`,
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const ROWS = rowSums(DEP_TABLE);
const LO = section(DEP_TABLE, 'awatary', T1.low)[T1.bin];
const HI = section(DEP_TABLE, 'awatary', T1.high)[T1.bin];
const PLO = LO / ROWS[T1.low];
const PHI = HI / ROWS[T1.high];
const ZERO_SMALL = probNone(T3_RARE, T3_SMALL);
const ZERO_LESSON = probNone(T3_RARE, ROWS[K - 1]);

export const traps: Trap[] = [
  {
    id: 'bez-przeskalowania',
    title: 'Przekroje porównywane bez przeskalowania',
    claim: `„Przy ${avatarsAt(T1.high)} słupek ${binText(T1.bin)} ma ${fmtInt(HI)} klatek, a przy ${avatarsAt(T1.low)} — ${fmtInt(LO)}. Tłum daje tylko ${krotnie(HI / LO)} więcej wolnych klatek.”`,
    body: `Przekroje mają różne liczby klatek: ${klatek(ROWS[T1.high])} przy ${avatarsAt(T1.high)} i ${klatek(ROWS[T1.low])} przy ${avatarsAt(T1.low)}. Porównując same liczby klatek, porównujesz przy okazji wielkości przekrojów. Trzeba podzielić każdy słupek przez sumę jego przekroju: ${fmtInt(HI)} / ${fmtInt(ROWS[T1.high])} = ${p3(PHI)} kontra ${fmtInt(LO)} / ${fmtInt(ROWS[T1.low])} = ${p3(PLO)}, czyli ${krotnie(PHI / PLO)}, nie ${krotnie(HI / LO)}.\n\nTen sam błąd działa w drugą stronę: „przekrój przy ${avatarsAt(T1.high)} jest niski, więc wolnych klatek jest tam mało” — niski jest tylko dlatego, że klatek z tłumem w ogóle jest mniej.`,
    watch: `Przełącz „liczby klatek” na „przeskalowane do sumy 1”. Pomarańczowy słupek ${binText(T1.bin)} z prawej rośnie, z lewej maleje — dopiero teraz obie wysokości znaczą to samo: jaka część przekroju trafia do koszyka.`,
    demo: scaleDemo,
    fix: { lessonId: '1.12', text: 'procent z wiersza czy z kolumny: przez co dzielić w tabeli krzyżowej' },
  },
  {
    id: 'brzegi-mowia-wszystko',
    title: 'Brzegi mówią wszystko',
    claim: '„Po zmianie buildu histogram czasu klatki i histogram liczby awatarów wyglądają tak samo jak przed. Więc związek tłumu z czasem klatki też się nie zmienił.”',
    body: `Brzegi to sumy wierszy i kolumn. Ten sam komplet sum pasuje do bardzo różnych gór: do świata z lekcji, w którym tłum wydłuża klatki, i do świata, w którym liczba awatarów nic nie mówi o czasie klatki. Związek siedzi w środku tabeli, w przekrojach warunkowych — na ścianach go nie widać.\n\nŻeby sprawdzić, czy związek się zmienił, porównaj przekroje przed i po (albo choćby szansę wolnej klatki przy każdej liczbie awatarów), a nie histogramy.`,
    watch: 'Przesuwaj suwak siły zależności. Brzegi u góry stoją w miejscu co do klatki. Przekroje na dole przy sile 0 są identyczne, a przy sile 1 rozjeżdżają się: szczyt wędruje w prawo razem z liczbą awatarów.',
    demo: mixDemo,
    fix: { lessonId: '1.10', text: 'zależność dwóch zmiennych: wykres rozrzutu zamiast dwóch histogramów' },
  },
  {
    id: 'garstka-klatek',
    title: 'Przekrój z garstki klatek',
    claim: `„Przy ${avatarsAt(K - 1)} jest ${klatek(DEP_TABLE[cellIndex(K - 1, 0)])} w koszyku ${binText(0)}. Czyli tłum nigdy nie daje szybkiej klatki.”`,
    body: `Przekrój przy ${avatarsAt(K - 1)} opiera się na ${fmtCountCase(ROWS[K - 1], 'klatce', 'klatkach')} — ${krotnie(total(DEP_TABLE) / ROWS[K - 1])} mniej niż cała tabela. Zero w polu znaczy tylko: w tych danych nie było ani jednej takiej klatki. Gdyby szybka klatka zdarzała się w tłumie raz na ${fmtInt(1 / T3_RARE)} klatek (${fmtPct(T3_RARE, 1)}), przy ${fmtCountCase(ROWS[K - 1], 'klatce', 'klatkach')} w przekroju nie pojawiłaby się ani razu z szansą ${fmtPct(ZERO_LESSON)}, a przy ${fmtCountCase(T3_SMALL, 'klatce', 'klatkach')} — z szansą ${fmtPct(ZERO_SMALL)}.\n\nIm mniej klatek w przekroju, tym bardziej jego kształt skacze od próbki do próbki. Wąskie przekroje czytaj ostrożnie i podawaj, z ilu klatek pochodzą.`,
    watch: `Zostaw ${fmtInt(T3_FRAMES[0])} klatek ogółem i klikaj „Nowe ziarno”. Przekrój przy ${avatarsAt(K - 1)} (około ${fmtInt(T3_FRAMES[0] * ROWS[K - 1] / total(DEP_TABLE))} klatek) zwykle odjeżdża od kresek wyraźniej niż przekrój przy ${avatarsAt(0)} (około ${fmtInt(T3_FRAMES[0] * ROWS[0] / total(DEP_TABLE))}). Przy ${fmtInt(T3_FRAMES[1])} klatkach oba trzymają się kresek.`,
    demo: noiseDemo,
    fix: { lessonId: '2.1', text: 'częstość z małej próby skacze — o ile, mówi lejek' },
  },
];
