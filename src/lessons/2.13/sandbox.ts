/**
 * Lekcja 2.13 — piaskownica: siła zależności (0 = świat niezależny, 1 = świat z lekcji; brzegi stałe), nóż
 * w obu kierunkach, przekrój w liczebnościach albo przeskalowany, tryb dokładny albo losowe 10 000 klatek,
 * widoki kamery i tabela „obserwowane / oczekiwane przy niezależności".
 *
 * Tryb dokładny przy sile 1 daje tę samą tabelę co kroki lekcji. Tryb losowy: każda klatka losuje swoje pole
 * z szans tej samej tabeli (generator Stacji, strumień STREAM_RANDOM) — widać szum w rzadkich polach.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, LiveFormula, OverlaySpec, Readout, SceneSpec } from '../../engine/types';
import { AVATARS, FRAMES, K, STREAM_RANDOM, cellIndex, colSums, condMean, drawFrames, expectedTable, mixTable, rowSums, section, shares, tally, total, type Dir } from './model';
import {
  CAM_FRONT,
  CAM_MAIN,
  CAM_SIDE,
  CAM_TOP,
  FRONT_ONE,
  JOINT_H,
  WALL_H,
  avatarsAt,
  avatarsText,
  avatarsWith,
  backItems,
  backTitle,
  binColor,
  binText,
  floorItems,
  frameSeries,
  frontItems,
  frontValueLabels,
  klatek,
  knifeActor,
  mainScene,
  sideItems,
  sideTitle,
  xOf,
  zOf,
} from './scene';

export interface SandboxState {
  strength: number;
  row: number;
  col: number;
  dir: Dir;
  scaled: boolean;
  random: boolean;
  camera: 'ukos' | 'przod' | 'bok' | 'gora';
  showTable: boolean;
  /** Liczebności 25 pól. */
  table: number[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const CAMS: Record<SandboxState['camera'], CameraSpec> = { ukos: CAM_MAIN, przod: CAM_FRONT, bok: CAM_SIDE, gora: CAM_TOP };
/** Szanse w piaskownicy: trzy miejsca (w trybie losowym liczby nie są okrągłe). */
const p3 = (x: number): string => fmtFixed(x, 3);

/** Przekrój wskazany nożem: liczebności, kategorie i podpis. */
export function cut(s: Pick<SandboxState, 'table' | 'dir' | 'row' | 'col'>): { counts: number[]; at: number; name: string } {
  return s.dir === 'awatary'
    ? { counts: section(s.table, 'awatary', s.row), at: s.row, name: `przy ${avatarsAt(s.row)}` }
    : { counts: section(s.table, 'czas', s.col), at: s.col, name: `przy ${binText(s.col)}` };
}

function frontBars(s: SandboxState) {
  const c = cut(s);
  const n = Math.max(1, total(s.table));
  const sh = shares(c.counts);
  const heights = s.scaled ? sh.map((p) => p * WALL_H) : c.counts.map((v) => (v / n) * JOINT_H);
  const cell = (k: number): [number, number] => (s.dir === 'awatary' ? [s.row, k] : [k, s.col]);
  const items = frontItems({
    key: 'p',
    heights,
    colors: Array.from({ length: K }, (_, k) => binColor(cell(k)[1])),
    slot: FRONT_ONE,
    tags: (k) => [`przekroj-${k}`, `pole-${cell(k)[0]}-${cell(k)[1]}`],
    info: (k) => `${avatarsText(cell(k)[0])}, ${binText(cell(k)[1])}: ${klatek(c.counts[k])}`,
  });
  return { items, heights, values: s.scaled ? sh : c.counts, c };
}

function tableOverlay(s: SandboxState): OverlaySpec {
  const exp = expectedTable(s.table);
  return {
    kind: 'table',
    id: 'oczekiwane',
    title: 'W polu: klatki w danych / oczekiwane przy niezależności',
    placement: 'full',
    columns: ['awatary', ...Array.from({ length: K }, (_, b) => binText(b))],
    rows: AVATARS.map((a) => ({
      header: fmtInt(a),
      cells: Array.from({ length: K }, (_, b) => ({ text: `${fmtInt(s.table[cellIndex(a, b)])} / ${fmtNum(exp[cellIndex(a, b)], 1)}`, tag: `pole-${a}-${b}`, strong: a === s.row && b === s.col })),
    })),
  };
}

function view(s: SandboxState): SceneSpec {
  const f = frontBars(s);
  const top = Math.max(...f.heights, 0.03);
  const labels: LabelItem[] = [
    backTitle(),
    sideTitle(),
    // z boku słupki przekroju stoją jeden za drugim — wartości by na siebie wchodziły
    ...(s.camera === 'bok' ? [] : frontValueLabels('p', f.values, f.heights, FRONT_ONE, s.scaled ? (v) => fmtFixed(v, 2) : fmtInt)),
  ];
  const spec = mainScene({
    floor: floorItems(s.table, { glow: (a, b) => a === s.row && b === s.col }),
    back: backItems(s.table),
    side: sideItems(s.table),
    front: f.items,
    lines: [frameSeries('one', FRONT_ONE, top, s.scaled ? 1 : 0.35)],
    knife: knifeActor(s.dir, s.dir === 'awatary' ? zOf(s.row) : xOf(s.col)),
    labels,
    camera: CAMS[s.camera],
    ...(s.camera === 'przod' ? { hideAxis: 'awatary' as const } : s.camera === 'bok' ? { hideAxis: 'czas' as const, noAxisTitle: true } : {}),
    caption: `Siła zależności ${fmtNum(s.strength, 1)}${s.random ? ', losowe klatki' : ''}. Lampka: wskazane pole. Z przodu przekrój ${f.c.name}${s.dir === 'czas' ? ` (słupki od lewej: ${fmtInt(AVATARS[0])}–${avatarsText(AVATARS[K - 1])})` : ''}, ${s.scaled ? 'przeskalowany do sumy 1 (podziałka tylnej ściany)' : 'w liczbach klatek (podziałka kolumn)'}.`,
  });
  return s.showTable ? { ...spec, overlays: [tableOverlay(s)] } : spec;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sila', label: 'Siła zależności', help: '0 — świat niezależny, 1 — świat z lekcji. Brzegi na ścianach zostają te same.', kind: 'slider', default: 1, min: 0, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'wiersz', label: 'Liczba awatarów (wiersz)', kind: 'slider', default: 4, min: 0, max: 4, step: 1, format: fmtInt },
    { id: 'kolumna', label: 'Koszyk czasu (kolumna)', kind: 'slider', default: 4, min: 0, max: 4, step: 1, format: (v) => binText(Math.round(v)) },
    {
      id: 'kierunek',
      label: 'Nóż',
      kind: 'choice',
      default: 'awatary',
      options: [
        { value: 'awatary', label: 'ustala liczbę awatarów (wiersz)' },
        { value: 'czas', label: 'ustala koszyk czasu (kolumna)' },
      ],
    },
    {
      id: 'skala',
      label: 'Przekrój z przodu',
      kind: 'choice',
      default: 'skala',
      options: [
        { value: 'skala', label: 'przeskalowany do sumy 1' },
        { value: 'liczby', label: 'liczby klatek' },
      ],
    },
    {
      id: 'tryb',
      label: 'Klatki',
      kind: 'choice',
      default: 'dokladny',
      options: [
        { value: 'dokladny', label: 'dokładnie jak w tabeli' },
        { value: 'losowy', label: `losowe ${fmtInt(FRAMES)}` },
      ],
    },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'ukos',
      options: [
        { value: 'ukos', label: 'z ukosa' },
        { value: 'przod', label: 'z przodu (ściana czasu)' },
        { value: 'bok', label: 'z boku (ściana awatarów)' },
        { value: 'gora', label: 'z góry (mapa liczebności)' },
      ],
    },
    { id: 'tabela', label: 'Tabela: w danych / oczekiwane przy niezależności', kind: 'toggle', default: false },
  ],
  intro: `Siła zależności przekształca górę, a ściany stoją w miejscu: sprawdź, przy jakiej sile przekroje przy ${avatarsAt(0)} i przy ${avatarsAt(4)} zaczynają się wyraźnie różnić. Przełącz nóż na koszyk czasu — to drugi kierunek warunku: rozkład liczby awatarów wśród klatek o danym czasie. W trybie losowym kliknij kilka razy „Nowe ziarno” i porównaj przekrój przy ${avatarsAt(4)} z przekrojem przy ${avatarsAt(0)}.`,
  init(env) {
    const strength = Math.min(1, Math.max(0, Math.round(num(env.params.sila, 1) * 10) / 10));
    const random = env.params.tryb === 'losowy';
    const mix = mixTable(strength);
    const table = random ? tally(drawFrames(mix, FRAMES, 'random', env.rng(STREAM_RANDOM))) : mix;
    const w = env.params.widok;
    return {
      strength,
      row: Math.min(4, Math.max(0, Math.round(num(env.params.wiersz, 4)))),
      col: Math.min(4, Math.max(0, Math.round(num(env.params.kolumna, 4)))),
      dir: env.params.kierunek === 'czas' ? 'czas' : 'awatary',
      scaled: env.params.skala !== 'liczby',
      random,
      camera: w === 'przod' || w === 'bok' || w === 'gora' ? w : 'ukos',
      showTable: env.params.tabela === true,
      table,
    };
  },
  view,
  readouts(s): Readout[] {
    const n = total(s.table);
    const v = s.table[cellIndex(s.row, s.col)];
    const rows = rowSums(s.table);
    const cols = colSums(s.table);
    const c = cut(s);
    const m = condMean(c.counts, s.dir);
    const exp = (rows[s.row] * cols[s.col]) / n;
    const out: Readout[] = [
      { label: `szansa łączna pola (${avatarsText(s.row)}, ${binText(s.col)})`, text: p3(v / n), value: v / n, tag: `pole-${s.row}-${s.col}`, strong: true },
      { label: `brzeg: szansa (${avatarsText(s.row)})`, text: p3(rows[s.row] / n), value: rows[s.row] / n, tag: `bok-${s.row}` },
      { label: `brzeg: szansa (${binText(s.col)})`, text: p3(cols[s.col] / n), value: cols[s.col] / n, tag: `tyl-${s.col}` },
      { label: `przekrój ${c.name}, przeskalowany`, text: shares(c.counts).map((p) => fmtFixed(p, 2)).join(' / '), tag: 'przekroj' },
      Number.isFinite(m)
        ? s.dir === 'awatary'
          ? { label: `średnia warunkowa: czas klatki ${c.name}`, text: `${fmtFixed(m, 1)} ms`, value: m, tag: 'przekroj' }
          : { label: `średnia warunkowa: liczba awatarów ${c.name}`, text: fmtFixed(m, 2), value: m, tag: 'przekroj' }
        : { label: 'średnia warunkowa', text: 'brak klatek w przekroju' },
      { label: 'w polu: klatki w danych / oczekiwane przy niezależności', text: `${fmtInt(v)} / ${fmtNum(exp, 1)}`, tag: `pole-${s.row}-${s.col}` },
    ];
    return out;
  },
  formulas(s): LiveFormula[] {
    const n = total(s.table);
    const v = s.table[cellIndex(s.row, s.col)];
    const rows = rowSums(s.table);
    const cols = colSums(s.table);
    const c = cut(s);
    const sum = c.counts.reduce((x, y) => x + y, 0);
    const cellTerm = { label: 'klatki we wskazanym polu', value: v, text: fmtInt(v), tag: `pole-${s.row}-${s.col}` };
    const out: LiveFormula[] = [
      {
        result: { label: 'szansa łączna pola', value: v / n, text: p3(v / n), tag: `pole-${s.row}-${s.col}` },
        expr: [cellTerm, '/', { label: 'wszystkie klatki', value: n, text: fmtInt(n) }],
      },
    ];
    if (sum > 0) {
      out.push({
        result: { label: `szansa warunkowa pola ${c.name}`, value: v / sum, text: p3(v / sum), tag: `pole-${s.row}-${s.col}` },
        expr: [cellTerm, '/', { label: 'klatki w przekroju', value: sum, text: fmtInt(sum), tag: 'przekroj' }],
      });
    }
    out.push({
      result: { label: 'klatki w polu, gdyby nie było zależności', value: (rows[s.row] * cols[s.col]) / n, text: fmtNum((rows[s.row] * cols[s.col]) / n, 1), tag: `pole-${s.row}-${s.col}` },
      expr: [
        { label: `klatki z ${avatarsWith(s.row)}`, value: rows[s.row], text: fmtInt(rows[s.row]), tag: `bok-${s.row}` },
        '×',
        { label: `klatki w koszyku ${binText(s.col)}`, value: cols[s.col], text: fmtInt(cols[s.col]), tag: `tyl-${s.col}` },
        '/',
        { label: 'wszystkie klatki', value: n, text: fmtInt(n) },
      ],
      note: `W danych: ${klatek(v)}.`,
    });
    return out;
  },
};
