/**
 * Lekcja 2.8 — pułapki („kiedy to kłamie”), sceny płaskie:
 *   1. kolejność policzona, choć się nie liczy — 4 z 8 sesji: lista rośnie z 70 do 1 680 rzędów,
 *   2. „każdy koszyk równie częsty” — 640 kulek przez 6 rzędów kołków; koszyki rosną jak liczby dróg, nie po równo.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { axisTicks, linearScale } from '../../engine/scales';
import type { BlockItem, Demo, FormulaTerm, LabelItem, LineSeries, LiveFormula, Readout, Trap } from '../../engine/types';
import { N6, STREAM_TRAP, TRAP_BALLS, TRAP_CHUNK, Z1, argMaxAll, combinations, drawBins, factorial, falling, maskOf, nChooseK, pascalRow, tallyBins } from './model';
import { bottomLabel, frameFor, label, rowItems, sName, scene, titleLabel } from './scene';

const FR = frameFor(SCENE_AREA.pulapki);
const term = (label: string, value: number, text = fmtInt(value), tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── 1. kolejność policzona, choć się nie liczy ─────────────────────────────

const T1 = { n: Z1.n, k: Z1.k, cols: 10, top: 40, bottom: 44 };
const T1_SETS = combinations(T1.n, T1.k);
const T1_ORDERED = falling(T1.n, T1.k);
const T1_IN = factorial(T1.k);
const T1_SETS_N = nChooseK(T1.n, T1.k);
const T1_ROWS = Math.ceil(T1_SETS.length / T1.cols);

interface OrderState {
  ordered: boolean;
}

function orderBlocks(ordered: boolean): BlockItem[] {
  const cellW = (FR.area.W - 20) / T1.cols;
  const cellH = (FR.area.H - T1.top - T1.bottom) / T1_ROWS;
  const pitch = (cellW * 0.82) / T1.n;
  const out: BlockItem[] = [];
  T1_SETS.forEach((set, idx) => {
    const cx = 10 + cellW * ((idx % T1.cols) + 0.5);
    const cy = T1.top + cellH * (Math.floor(idx / T1.cols) + 0.5);
    const m = maskOf(set);
    const x0 = cx - ((T1.n - 1) / 2) * pitch;
    if (!ordered) {
      out.push(...rowItems(FR, `r${m}`, T1.n, m, { x0, y: cy, pitch, w: pitch * 0.85, h: Math.min(10, cellH * 0.3), info: `zbiór „po”: ${set.map(sName).join(', ')}` }));
      return;
    }
    const rp = (cellH * 0.9) / T1_IN;
    for (let p = 0; p < T1_IN; p++) {
      const y = cy + (p - (T1_IN - 1) / 2) * rp;
      out.push(...rowItems(FR, p === 0 ? `r${m}` : `o${m}-${p}`, T1.n, m, { x0, y, pitch, w: pitch * 0.85, h: rp * 0.8, info: `zbiór „po”: ${set.map(sName).join(', ')} (jedna z ${fmtInt(T1_IN)} kolejności wskazania)` }));
    }
  });
  return out;
}

const orderDemo: Demo<OrderState> = {
  params: [{ id: 'kolejnosc', label: 'Kolejność wyboru ma znaczenie', kind: 'toggle', default: false }],
  intro: `Wybieramy ${fmtInt(T1.k)} z ${fmtInt(T1.n)} sesji do grupy „po”. Każde pole to jeden zbiór ${fmtInt(T1.k)} sesji. Włącz przełącznik: każde pole rozpadnie się na tyle rzędów, na ile kolejności da się wskazać te same sesje.`,
  init: (env) => ({ ordered: env.params.kolejnosc === true }),
  view(s) {
    const rows = s.ordered ? T1_ORDERED : T1_SETS_N;
    const labels: LabelItem[] = [
      titleLabel(FR, s.ordered ? `${fmtInt(T1.k)} z ${fmtInt(T1.n)} po kolei: każde pole to ${fmtCount(T1_IN, 'rząd', 'rzędy', 'rzędów')}` : `${fmtInt(T1.k)} z ${fmtInt(T1.n)} bez kolejności: każde pole to jeden rząd`),
      bottomLabel(FR, `rzędów na liście: ${fmtInt(rows)} · różnych zbiorów: ${fmtInt(T1_SETS_N)}`, { tags: ['lista'] }),
    ];
    return scene(FR, {
      blocks: orderBlocks(s.ordered),
      labels,
      caption: s.ordered
        ? `Rzędy w jednym polu są identyczne: to ten sam zbiór sesji „po”, policzony ${fmtCount(T1_IN, 'raz', 'razy', 'razy')}.`
        : 'Pole = jeden zbiór sesji „po” (pomarańczowe klocki), czyli jeden przydział.',
    });
  },
  readouts(s): Readout[] {
    const rows = s.ordered ? T1_ORDERED : T1_SETS_N;
    return [
      { label: 'rzędów na liście', text: fmtInt(rows), value: rows, tag: 'lista', strong: true },
      { label: 'różnych zbiorów (przydziałów)', text: fmtInt(T1_SETS_N), value: T1_SETS_N },
      { label: 'ten sam zbiór na liście', text: fmtCount(s.ordered ? T1_IN : 1, 'raz', 'razy', 'razy') },
    ];
  },
  formulas(): LiveFormula[] {
    return [
      { result: term('wybory po kolei', T1_ORDERED), expr: Array.from({ length: T1.k }, (_, i) => T1.n - i).flatMap((x, i) => [...(i > 0 ? ['×'] : []), term(`kandydaci na wybór ${fmtInt(i + 1)}`, x)]) },
      { result: term('różne przydziały', T1_SETS_N, fmtInt(T1_SETS_N), 'lista'), expr: [term('wybory po kolei', T1_ORDERED), '/', term(`ustawienia ${fmtInt(T1.k)} sesji`, T1_IN)] },
    ];
  },
};

// ───────────────────────────── 2. każdy koszyk równie częsty ─────────────────────────────

const T2_ROW = pascalRow(N6);
const T2_PATHS = 2 ** N6;
const T2_EXPECTED = T2_ROW.map((c) => (TRAP_BALLS * c) / T2_PATHS);
const T2_EVEN = TRAP_BALLS / (N6 + 1);
/** Typowy rozrzut liczby kulek w środkowym koszyku: pierwiastek z (kulki × szansa × (1 − szansa)). */
const T2_SD = Math.sqrt(TRAP_BALLS * (T2_ROW[N6 / 2] / 2 ** N6) * (1 - T2_ROW[N6 / 2] / 2 ** N6));
const T2_MID = N6 / 2;
const T2_YMAX = Math.ceil((Math.max(...T2_EXPECTED) * 1.3) / 20) * 20;
const CH = { x0: 96, x1: 640, top: 92, bottom: 360 };
const binX = (j: number): number => CH.x0 + ((j + 0.5) * (CH.x1 - CH.x0)) / (N6 + 1);
const barY = linearScale([0, T2_YMAX], [CH.bottom, CH.top]);

interface BinsState {
  /** Koszyk każdej kulki (liczba skrętów w prawo). */
  bins: number[];
  /** Ile kulek już spadło. */
  shown: number;
}

const p = (x: number, y: number, z = 0): [number, number, number] => [...FR.at(x, y), z];

const binsDemo: Demo<BinsState> = {
  params: [],
  intro: `Kulka spada przez ${fmtInt(N6)} rzędów kołków i na każdym skręca w lewo albo w prawo, pół na pół. Pozioma przerywana linia: tyle kulek dostałby każdy koszyk, gdyby wszystkie ${fmtInt(N6 + 1)} były równie częste. Kliknij przycisk i patrz, które koszyki rosną.`,
  init: (env) => ({ bins: drawBins(env.rng(STREAM_TRAP), TRAP_BALLS, N6), shown: 0 }),
  view(s) {
    const counts = tallyBins(s.bins, N6, s.shown);
    const bw = ((CH.x1 - CH.x0) / (N6 + 1)) * 0.7;
    const blocks: BlockItem[] = counts.map((c, j) => {
      const top = barY(c);
      const h = Math.max(CH.bottom - top, 0.5);
      const [x, y] = FR.at(binX(j), CH.bottom - h / 2);
      return { key: `slupek-${j}`, pos: [x, y, 0], size: [bw * FR.u, h * FR.u, 0.2], color: j === T2_MID ? 'orange' : 'blue', tags: [j === T2_MID ? 'srodek' : 'koszyk'], info: `koszyk „po: ${fmtInt(j)}”: ${fmtCount(c, 'kulka', 'kulki', 'kulek')}` };
    });
    const lines: LineSeries[] = [{ key: 'po-rowno', points: [p(CH.x0, barY(T2_EVEN), 0.2), p(CH.x1, barY(T2_EVEN), 0.2)], color: 'ink', width: 2, dashed: true, tags: ['po-rowno'] }];
    T2_EXPECTED.forEach((e, j) => lines.push({ key: `drogi-${j}`, points: [p(binX(j) - bw / 2, barY(e), 0.3), p(binX(j) + bw / 2, barY(e), 0.3)], color: 'accent', width: 3, tags: ['z-drog'] }));
    const labels: LabelItem[] = [titleLabel(FR, `kulki w koszykach: ${fmtInt(s.shown)} z ${fmtInt(TRAP_BALLS)}`)];
    counts.forEach((c, j) => {
      if (s.shown > 0) labels.push(label(FR, `c-${j}`, binX(j), Math.min(barY(c), barY(T2_EXPECTED[j])) - 4, fmtInt(c), { style: 'value', anchor: 'bottom', tags: [j === T2_MID ? 'srodek' : 'koszyk'] }));
      labels.push(label(FR, `po-${j}`, binX(j), CH.bottom + 30, `po: ${fmtInt(j)}`, { style: 'muted', anchor: 'top', keepLit: true }));
      labels.push(label(FR, `dr-${j}`, binX(j), CH.bottom + 50, `dróg: ${fmtInt(T2_ROW[j])}`, { style: 'muted', anchor: 'top', keepLit: true }));
    });
    labels.push(
      label(FR, 'leg-1', CH.x1 + 10, 46, `przerywana linia: po równo, ${fmtNum(T2_EVEN, 1)} kulki na koszyk`, { style: 'muted', anchor: 'right', tags: ['po-rowno'], keepLit: true }),
      label(FR, 'leg-2', CH.x1 + 10, 66, 'kreski: z liczby dróg do koszyka', { style: 'muted', anchor: 'right', tags: ['z-drog'], keepLit: true }),
    );
    return scene(FR, {
        blocks,
        paths: lines,
        axis: { kind: 'axis', id: 'os', from: p(CH.x0, CH.bottom), to: p(CH.x0, CH.top), ticks: axisTicks([0, T2_YMAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'liczba kulek' },
        labels,
        caption: `Kreska nad każdym słupkiem: ${fmtInt(TRAP_BALLS)} × liczba dróg do koszyka / ${fmtInt(T2_PATHS)}. Pomarańczowy słupek: koszyk środkowy.`,
    });
  },
  readouts(s): Readout[] {
    const counts = tallyBins(s.bins, N6, s.shown);
    if (s.shown === 0) return [{ label: 'kulki w koszykach', text: `${fmtInt(0)} — kliknij przycisk`, strong: true }];
    const mid = counts[T2_MID];
    const edge = counts[0] + counts[N6];
    const tops = argMaxAll(counts);
    return [
      { label: 'w koszyku środkowym', text: `${fmtInt(mid)} z ${fmtInt(s.shown)} (${fmtPct(mid / s.shown)})`, tag: 'srodek', strong: true },
      { label: 'w dwóch skrajnych razem', text: `${fmtInt(edge)} z ${fmtInt(s.shown)}`, tag: 'koszyk' },
      { label: tops.length > 1 ? 'najwięcej kulek (remis)' : 'najwięcej kulek', text: fmtList(tops.map((j) => `„po: ${fmtInt(j)}”`)) },
    ];
  },
  formulas(s): LiveFormula[] {
    return [
      {
        result: term('kulki w środku z liczby dróg', T2_EXPECTED[T2_MID], fmtInt(T2_EXPECTED[T2_MID]), 'z-drog'),
        expr: [term('wszystkie kulki', TRAP_BALLS), '×', term('drogi do środka', T2_ROW[T2_MID], fmtInt(T2_ROW[T2_MID]), 'srodek'), '/', term('wszystkie drogi', T2_PATHS)],
        ...(s.shown === TRAP_BALLS ? { note: `Wpadło ${fmtInt(tallyBins(s.bins, N6)[T2_MID])}. Typowy rozrzut losu przy ${fmtInt(TRAP_BALLS)} kulkach to ok. ${fmtInt(T2_SD)} w górę lub w dół.` } : {}),
      },
      {
        result: term('kulki na koszyk, gdyby były równie częste', T2_EVEN, fmtFixed(T2_EVEN, 1), 'po-rowno'),
        expr: [term('wszystkie kulki', TRAP_BALLS), '/', term('liczba koszyków', N6 + 1)],
      },
    ];
  },
  actions: [
    {
      id: 'kulki',
      label: `Wypuść ${fmtInt(TRAP_BALLS)} kulek`,
      *run(start) {
        for (let shown = TRAP_CHUNK; shown < TRAP_BALLS; shown += TRAP_CHUNK) yield { ...start, shown };
        return { ...start, shown: TRAP_BALLS };
      },
      progress: (s) => s.shown / TRAP_BALLS,
    },
  ],
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const T2_EXP_TEXT = T2_EXPECTED.map((e) => fmtInt(e)).join('–');

export const traps: Trap[] = [
  {
    id: '2.8-kolejnosc',
    title: 'Kolejność policzona, choć się nie liczy',
    claim: `„Wybieram ${fmtInt(T1.k)} z ${fmtInt(T1.n)} sesji do grupy po: ${Array.from({ length: T1.k }, (_, i) => fmtInt(T1.n - i)).join(' × ')} = ${fmtCount(T1_ORDERED, 'sposób', 'sposoby', 'sposobów')}.”`,
    body: `Iloczyn ${Array.from({ length: T1.k }, (_, i) => fmtInt(T1.n - i)).join(' × ')} liczy wybory **po kolei**: która sesja wskazana pierwsza, która druga. Przydział nie pamięta kolejności — liczy się tylko, które sesje są „po”. Ten sam zbiór ${fmtInt(T1.k)} sesji da się wskazać na ${Array.from({ length: T1.k }, (_, i) => fmtInt(T1.k - i)).join(' × ')} = ${fmtCount(T1_IN, 'sposób', 'sposoby', 'sposobów')}, więc w ${fmtInt(T1_ORDERED)} każdy zbiór siedzi ${fmtInt(T1_IN)} razy. Różnych przydziałów jest ${fmtInt(T1_ORDERED)} / ${fmtInt(T1_IN)} = ${fmtInt(T1_SETS_N)}.\n\nPytanie kontrolne przed liczeniem: czy zamiana kolejności dwóch wybranych rzeczy daje inny wynik? Kolejka do serwera — tak, liczysz ustawienia. Podział na grupy — nie, dzielisz przez ustawienia w grupie.`,
    watch: `Włącz przełącznik „kolejność ma znaczenie”. Patrz, jak każde pole rozpada się na ${fmtCount(T1_IN, 'identyczny rząd', 'identyczne rzędy', 'identycznych rzędów')}, a licznik różnych zbiorów pod listą stoi w miejscu.`,
    demo: orderDemo,
    fix: { lessonId: '7.1', text: 'Test permutacyjny: liczba przydziałów etykiet to „n po k”, nie wybory po kolei.' },
  },
  {
    id: '2.8-koszyki',
    title: 'Każdy koszyk równie częsty',
    claim: `„Kulka może wpaść do każdego z ${fmtInt(N6 + 1)} koszyków, więc każdy ma szansę 1/${fmtInt(N6 + 1)}.”`,
    body: `Równie częste są **drogi**, nie koszyki. Na każdym kołku skręt w lewo i w prawo jest pół na pół, więc każda z ${fmtInt(T2_PATHS)} dróg ma tę samą szansę. Ale do koszyków prowadzi różna liczba dróg: do środkowego ${fmtInt(T2_ROW[T2_MID])}, do skrajnego ${fmtInt(T2_ROW[0])}. Szansa koszyka = drogi do niego / wszystkie drogi: środek ${fmtInt(T2_ROW[T2_MID])} / ${fmtInt(T2_PATHS)} = ${fmtFixed(T2_ROW[T2_MID] / T2_PATHS, 3)}, skraj ${fmtInt(T2_ROW[0])} / ${fmtInt(T2_PATHS)} = ${fmtFixed(T2_ROW[0] / T2_PATHS, 3)}.\n\nTo ten sam błąd co w lekcji 2.2: wyniki wolno liczyć „po równo” tylko tam, gdzie są jednakowo prawdopodobne. Tu są nimi drogi; koszyk to zdarzenie złożone z wielu dróg.`,
    watch: `Wypuść kulki. Słupki rosną mniej więcej do ${T2_EXP_TEXT} (kreski), a nie do jednej wysokości przerywanej linii. Do środka prowadzi ${fmtInt(T2_ROW[T2_MID] / T2_ROW[0])} razy więcej dróg niż do skrajnego koszyka, więc średnio tyle razy więcej kulek.`,
    demo: binsDemo,
    fix: { lessonId: '3.2', text: 'Rozkład dwumianowy: te same koszyki jako szanse liczby sukcesów w n powtórzeniach.' },
  },
];
