/**
 * Lekcja 8.D8 — pułapki: (1) małe p ≠ silny związek (42 000 sesji, sprzęt × strefa startowa),
 * (2) przeglądanie wszystkich reszt (światy bez związku), (3) wiele awarii jednego gracza.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Band } from '../../engine/testCard';
import type { BlockItem, Demo, LabelItem, Trap } from '../../engine/types';
import { chiSquareIndependence } from '../../stats/htest';
import {
  ALPHA,
  HW_SHARES,
  OFFLINE_ANY_BONF,
  OFFLINE_ANY_PLAIN,
  PER_PLAYER_VALUES,
  TABLE,
  TASK_N,
  TASK_RHO,
  ZONE_TABLE,
  Z_PLAIN,
  alarmRates,
  bonferroniZ,
  cramer,
  drawCrashTable,
  maxAbsAdj,
  shuffleTable,
  sumsOf,
  type Table,
} from './model';
import { FLAT_CAM, fmtSci, pIs, residualGrid, shareBars } from './scene';

const ZONES = ['Hol', 'Galeria', 'Taras'];
const COLS = ['pamięć', 'GPU', 'sieć'];
const copy = (t: readonly (readonly number[])[], k = 1): Table => t.map((r) => r.map((v) => v * k));
const chiOf = (t: Table) => chiSquareIndependence(t, { correction: false });
const OURS = chiOf(copy(TABLE));
const ZONE = chiOf(copy(ZONE_TABLE));
const ZS = sumsOf(ZONE_TABLE);
const zonePct = (i: number): string => fmtPct(ZONE_TABLE[i][0] / ZS.rows[i], 1);

// ───────────────────────────── 1: małe p, słaby związek ─────────────────────────────

interface StrengthState {
  zones: boolean;
  times: number;
  table: Table;
}
const TIMES = [1, 2, 5, 10, 20];
const BIG_BAND: Band = { x0: -9.4, x1: 9.4, y0: -3.2, y1: 5.6 };

const strengthDemo: Demo<StrengthState> = {
  params: [
    { id: 'tabela', label: 'tabela', kind: 'choice', default: 'awarie', options: [{ value: 'awarie', label: `nasze awarie (${fmtInt(sumsOf(TABLE).total)})` }, { value: 'strefy', label: `strefy startowe (${fmtInt(ZS.total)} sesji)` }] },
    { id: 'razy', label: 'liczba danych × (odsetki bez zmian)', kind: 'slider', default: 1, values: TIMES, format: (v) => `× ${fmtInt(v)}` },
  ],
  init: (env) => {
    const zones = env.params.tabela === 'strefy';
    const times = Number(env.params.razy);
    return { zones, times, table: copy(zones ? ZONE_TABLE : TABLE, times) };
  },
  view: (s) => {
    const r = chiOf(s.table);
    const labels: LabelItem[] = [{ key: 'sum', pos: [-9.4, -4.4, 0], text: `chi-kwadrat = ${fmtFixed(r.statistic, 1)},  ${pIs(r.pValue)},  V Craméra = ${fmtFixed(cramer(s.table), 2)}`, style: 'value', color: 'accent', anchor: 'left' }];
    return {
      camera: FLAT_CAM,
      actors: [...shareBars(s.table, BIG_BAND, s.zones ? ZONES : COLS, 'odsetki', s.zones ? 'sprzęt × strefa startowa: odsetki z wiersza' : 'sprzęt × rodzaj awarii: odsetki z wiersza'), { kind: 'labels', id: 'wynik', items: labels }],
      caption: `${fmtInt(sumsOf(s.table).total)} ${s.zones ? 'sesji' : 'awarii'}. Paski pokazują, jak bardzo różnią się wiersze — to widzi V, nie p.`,
    };
  },
  readouts: (s) => {
    const r = chiOf(s.table);
    return [
      { label: 'liczba danych', text: fmtInt(sumsOf(s.table).total) },
      { label: 'chi-kwadrat', text: fmtFixed(r.statistic, 1) },
      { label: 'wartość p', text: fmtSci(r.pValue), strong: true },
      { label: 'V Craméra', text: fmtFixed(cramer(s.table), 2), strong: true },
    ];
  },
};

// ───────────────────────────── 2: przeglądanie reszt ─────────────────────────────

const STREAM_T2 = 51;
export const T2_WORLDS = 1000;
const BONF9 = bonferroniZ(TABLE.length * TABLE[0].length);
interface ResState {
  table: Table;
  done: number;
  plain: number;
  bonf: number;
}
const RES_BAND: Band = { x0: -9.4, x1: 1.2, y0: -5.2, y1: 4.6 };
const LS = sumsOf(TABLE);

const residualDemo: Demo<ResState> = {
  params: [],
  intro: `Jeden świat bez związku: rodzaje awarii potasowane między sesjami, sumy jak w danych. Przycisk liczy ${fmtInt(T2_WORLDS)} takich światów.`,
  init: (env) => ({ table: shuffleTable(LS.rows, LS.cols, env.rng(STREAM_T2)), done: 0, plain: 0, bonf: 0 }),
  view: (s) => {
    const bars: BlockItem[] = [];
    const labels: LabelItem[] = [{ key: 't', pos: [2.6, 4.3, 0], text: 'światy z „odkryciem”', style: 'title', anchor: 'left', keepLit: true }];
    const rows: Array<[string, number]> = [[`próg ±${fmtNum(Z_PLAIN)}`, s.plain], [`próg ${fmtFixed(BONF9, 2)}`, s.bonf]];
    rows.forEach(([name, k], i) => {
      const share = s.done > 0 ? k / s.done : 0;
      const len = Math.max(0.001, share * 6.8);
      const y = 2.6 - i * 2.2;
      bars.push({ key: `b${i}`, pos: [2.6 + len / 2, y - 0.5, 0], size: [len, 0.6, 0.05], color: i === 0 ? 'orange' : 'blue' });
      labels.push(
        { key: `n${i}`, pos: [2.6, y + 0.3, 0], text: name, style: 'muted', anchor: 'left' },
        { key: `v${i}`, pos: [9.4, y + 0.3, 0], text: s.done > 0 ? fmtPct(share, 1) : '—', style: 'value', anchor: 'right' },
      );
    });
    labels.push({ key: 'ref', pos: [2.6, -2.6, 0], text: `offline: ok. ${fmtPct(OFFLINE_ANY_PLAIN)} i ok. ${fmtPct(OFFLINE_ANY_BONF)}`, style: 'muted', anchor: 'left' });
    return {
      camera: FLAT_CAM,
      actors: [...residualGrid(s.table, RES_BAND, BONF9), { kind: 'blocks', id: 'liczniki', shape: 'box', items: bars }, { kind: 'labels', id: 'liczniki-podpisy', items: labels }],
      caption: `Lewo: reszty skorygowane jednego świata bez związku (obrys — ponad ${fmtFixed(BONF9, 2)}). Prawo: odsetek światów, w których któraś z ${fmtInt(TABLE.length * TABLE[0].length)} komórek przekroczyła próg.`,
    };
  },
  readouts: (s) => [
    { label: 'policzone światy', text: fmtInt(s.done) },
    { label: `z |resztą| ponad ${fmtNum(Z_PLAIN)}`, text: s.done ? fmtPct(s.plain / s.done, 1) : '—', strong: true },
    { label: `z |resztą| ponad ${fmtFixed(BONF9, 2)}`, text: s.done ? fmtPct(s.bonf / s.done, 1) : '—', strong: true },
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T2_WORLDS)} światów bez związku`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_T2 + 1);
        let w = { ...s, done: 0, plain: 0, bonf: 0 };
        for (let i = 0; i < T2_WORLDS; i++) {
          const t = shuffleTable(LS.rows, LS.cols, rng);
          const top = maxAbsAdj(t);
          w = { table: t, done: w.done + 1, plain: w.plain + (top > Z_PLAIN ? 1 : 0), bonf: w.bonf + (top > BONF9 ? 1 : 0) };
          if ((i + 1) % 50 === 0 && i + 1 < T2_WORLDS) yield w;
        }
        return w;
      },
      progress: (s) => s.done / T2_WORLDS,
    },
  ],
};

// ───────────────────────────── 3: wiele awarii jednego gracza ─────────────────────────────

const STREAM_T3 = 52;
export const T3_WORLDS = 1000;
interface PlayerState {
  perPlayer: number;
  rate: number;
  example: Table;
}
const EX_BAND: Band = { x0: -9.4, x1: 0.6, y0: -4.6, y1: 4.8 };
const BAR_BASE = -3.6;
const BAR_SCALE = 14;
const BAR_X = 4.2;

const playerDemo: Demo<PlayerState> = {
  params: [{ id: 'naGracza', label: 'awarii na gracza', kind: 'slider', default: 1, values: PER_PLAYER_VALUES, format: (v) => fmtInt(v) }],
  intro: `Świat bez związku: ${fmtInt(TASK_N)} awarii, gracze z własnymi skłonnościami (korelacja wewnątrz gracza ${fmtNum(TASK_RHO)}). Odsetek alarmów liczony z ${fmtInt(T3_WORLDS)} światów.`,
  init: (env) => {
    const m = Number(env.params.naGracza);
    const rate = alarmRates(env, T3_WORLDS, STREAM_T3, [m])[0];
    const example = drawCrashTable({ n: TASK_N, hw: HW_SHARES, strength: 0, perPlayer: m, rho: TASK_RHO }, env.rng(STREAM_T3 + 1));
    return { perPlayer: m, rate, example };
  },
  view: (s) => {
    const h = (v: number): number => Math.max(0.001, Math.min(v, 0.6) * BAR_SCALE);
    const items: BlockItem[] = [{ key: 'bar', pos: [BAR_X, BAR_BASE + h(s.rate) / 2, 0], size: [2.4, h(s.rate), 0.05], color: s.rate > ALPHA * 1.5 ? 'orange' : 'blue' }];
    const labels: LabelItem[] = [
      { key: 'rate', pos: [BAR_X, BAR_BASE + h(s.rate) + 0.5, 0], text: fmtPct(s.rate, 1), style: 'value', anchor: 'center' },
      { key: 'alpha', pos: [BAR_X + 1.6, BAR_BASE + h(ALPHA), 0], text: `${fmtPct(ALPHA)} (uczciwy test)`, style: 'muted', anchor: 'left' },
      { key: 'name', pos: [BAR_X, BAR_BASE - 0.6, 0], text: 'alarmy testu bez związku', style: 'muted', anchor: 'center' },
    ];
    return {
      camera: FLAT_CAM,
      actors: [
        ...shareBars(s.example, EX_BAND, COLS, 'przyklad', 'jeden świat bez związku: odsetki z wiersza'),
        { kind: 'blocks', id: 'alarmy', shape: 'box', items },
        { kind: 'lines', id: 'alarmy-prog', series: [{ key: 'a', points: [[BAR_X - 1.6, BAR_BASE + h(ALPHA), 0.1], [BAR_X + 1.6, BAR_BASE + h(ALPHA), 0.1]], color: 'ink', width: 2, dashed: true }] },
        { kind: 'labels', id: 'alarmy-podpisy', items: labels },
      ],
      caption: `${fmtCount(s.perPlayer, 'awaria', 'awarie', 'awarii')} na gracza, ${fmtInt(Math.round(TASK_N / s.perPlayer))} graczy. Słupek: jak często test ogłasza związek, którego nie ma.`,
    };
  },
  readouts: (s) => [
    { label: 'graczy', text: fmtInt(Math.round(TASK_N / s.perPlayer)) },
    { label: `alarmy testu (p < ${fmtNum(ALPHA)}) w ${fmtInt(T3_WORLDS)} światach bez związku`, text: fmtPct(s.rate, 1), strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: 'male-p',
    title: 'Małe p to nie silny związek',
    claim: `„p = ${fmtSci(ZONE.pValue)}, więc strefa startowa silnie zależy od sprzętu”`,
    body: `Przy ${fmtInt(ZS.total)} sesjach (sprzęt × strefa startowa ${ZONES.join(' / ')}) Hol to ${zonePct(0)} startów słabego sprzętu, ${zonePct(1)} średniego i ${zonePct(2)} mocnego — prawie to samo. Mimo to chi-kwadrat = ${fmtFixed(ZONE.statistic, 1)} i p = ${fmtSci(ZONE.pValue)}: przy tylu sesjach nawet drobna różnica nie jest przypadkiem. Siłę mówi V Craméra: ${fmtFixed(cramer(copy(ZONE_TABLE)), 2)} — związek praktycznie zerowy. Nasze awarie mają p = ${fmtSci(OURS.pValue)}, a V = ${fmtFixed(cramer(copy(TABLE)), 2)}.`,
    watch: 'Przełączaj tabelę i zwiększaj liczbę danych: p spada razem z liczbą danych, V stoi w miejscu.',
    demo: strengthDemo,
    fix: { lessonId: '7.5', text: 'wielkość efektu' },
  },
  {
    id: 'reszty',
    title: 'Każda komórka to osobna szansa',
    claim: '„Przejrzę wszystkie komórki i opiszę te z resztą powyżej 2”',
    body: `W tabeli ${fmtInt(TABLE.length)} × ${fmtInt(TABLE[0].length)} jest ${fmtInt(TABLE.length * TABLE[0].length)} szans. W świecie bez żadnego związku (te same sumy) któraś komórka przekracza ±${fmtNum(Z_PLAIN)} w ok. ${fmtPct(OFFLINE_ANY_PLAIN)} tabel. Z progiem poprawionym na ${fmtInt(TABLE.length * TABLE[0].length)} komórek (${fmtFixed(BONF9, 2)}) — w ok. ${fmtPct(OFFLINE_ANY_BONF)}. Pojedyncza reszta powyżej 2 bez poprawki bywa zwykłym przypadkiem.`,
    watch: `Kliknij „${fmtInt(T2_WORLDS)} światów bez związku” i porównaj oba liczniki.`,
    demo: residualDemo,
    fix: { lessonId: '7.8', text: 'wiele porównań' },
  },
  {
    id: 'gracze',
    title: 'Wiele awarii jednego gracza',
    claim: '„Policzę wszystkie awarie, nie tylko pierwsze w sesji — więcej awarii to więcej danych”',
    body: `Gracz z wadliwym modułem pamięci daje ${fmtInt(PER_PLAYER_VALUES[PER_PLAYER_VALUES.length - 1])} awarii tego samego rodzaju — to jedna informacja, nie ${fmtInt(PER_PLAYER_VALUES[PER_PLAYER_VALUES.length - 1])}. Test zakłada niezależne awarie. Gdy jeden gracz daje ich wiele, rodzaje w wierszu skupiają się w grupy, odsetki skaczą bardziej, niż przewiduje rozkład chi-kwadrat, i test alarmuje częściej niż w ${fmtPct(ALPHA)} światów — choć związku nie ma. Jednostką musi być gracz: jedna awaria na gracza (np. pierwsza awaria jego pierwszej sesji).`,
    watch: 'Zwiększaj „awarii na gracza” i patrz na słupek alarmów.',
    demo: playerDemo,
    fix: { lessonId: '12.1', text: 'pseudoreplikacja' },
  },
];

