/**
 * Lekcja 1.2 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „każde narzędzie da to samo p90” — trzy przepisy na percentyl na tych samych 20 pomiarach,
 *   2. „średnia z p95 serwerów to p95 całości” — dwa serwery, dwie średnie i prawdziwe p95 połączonych sesji.
 * Dane pułapki 2 są bez losowania: wartości to kwantyle dzwonu w równych odstępach (szum kwantylowy),
 * więc p95 każdego serwera prawie dokładnie zgadza się z rachunkiem, przy każdym ziarnie tak samo.
 */
import { fmtFixed, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { BlockItem, Demo, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { percentile, sortedCopy } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { FRAMES, P_MAIN, P_MED, SORTED, readPercentile, roundTo, type Method } from './model';
import { TRAP_VIEW, axes, barItems, chartOf, markActors, ms, ord, pName, pomiarow, titleLabel, type BarSpec, type Mark, type View } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ───────────────────────────── 1. trzy przepisy ─────────────────────────────

/** Rama węższa niż w krokach: trzy podpisy linii po prawej są dłuższe. */
const T1_VIEW: View = { ...TRAP_VIEW, frame: { ...TRAP_VIEW.frame, x1: 4.6 } };
const T1_NAMES: Record<Method, string> = { interp: 'interpolacja', nearest: 'najbliższe miejsce', exc: 'PERCENTILE.EXC' };
const T1_COLORS = { interp: 'ink', nearest: 'blue', exc: 'orange' } as const;
const T1_ORDER: Method[] = ['interp', 'nearest', 'exc'];

interface MethodsState {
  p: number;
}

const readAll = (p: number) => T1_ORDER.map((m) => ({ m, r: readPercentile(SORTED, p, m) }));
const R1_90 = readAll(P_MAIN);
const R1_50 = readAll(P_MED);
const valueText = (v: number): string => (Number.isFinite(v) ? ms(v) : 'brak wyniku');

function spread(rows: ReturnType<typeof readAll>): number {
  const vs = rows.map((x) => x.r.value).filter(Number.isFinite);
  return vs.length > 0 ? Math.max(...vs) - Math.min(...vs) : NaN;
}

const methodsDemo: Demo<MethodsState> = {
  params: [{ id: 'p', label: 'Percentyl p', kind: 'slider', default: P_MAIN, min: 1, max: 99, step: 1, format: (v) => pName(v) }],
  intro: `Te same ${pomiarow(FRAMES.length)} z lekcji, trzy przepisy na percentyl. Przesuwaj p i patrz, kiedy linie się rozchodzą.`,
  init: (env) => ({ p: num(env.params.p, P_MAIN) }),
  view(s): SceneSpec {
    const v = T1_VIEW;
    const chart = chartOf(v.frame, SORTED.length, 45);
    const bars: BarSpec[] = Array.from(SORTED, (x, k) => ({ key: `s${k}`, place: k + 1, value: x, color: 'blueSoft', tags: ['pomiary'], info: `miejsce ${fmtInt(k + 1)}: ${ms(x)}` }));
    const marks: Mark[] = readAll(s.p)
      .filter((x) => Number.isFinite(x.r.value))
      .map((x) => ({ key: x.m, value: x.r.value, label: `${T1_NAMES[x.m]} ${ms(x.r.value)}`, color: T1_COLORS[x.m], tags: [x.m] }));
    const m = markActors(chart, v, marks);
    return {
      camera: v.cam,
      actors: [
        ...axes(chart, 'miejsce w szeregu', { sparse: true }),
        { kind: 'blocks', id: 'pomiary', shape: 'box', items: barItems(chart, bars) },
        { kind: 'lines', id: 'miary', series: m.lines },
        { kind: 'labels', id: 'podpisy', items: [titleLabel(chart, `${pName(s.p)} trzema przepisami`), ...m.labels] },
      ],
      caption: `Trzy przerywane linie: interpolacja (w kolorze tekstu), najbliższe miejsce (niebieska), PERCENTILE.EXC (pomarańczowa).${marks.length < T1_ORDER.length ? ' PERCENTILE.EXC nie daje tu wyniku.' : ''}`,
    };
  },
  readouts(s): Readout[] {
    const rows = readAll(s.p);
    const out: Readout[] = rows.map(({ m, r }) =>
      Number.isFinite(r.value)
        ? { label: `${T1_NAMES[m]} (miejsce ${fmtNum(r.place, 2)})`, text: fmtNum(r.value, 2), value: r.value, tag: m }
        : { label: `${T1_NAMES[m]} (miejsce ${fmtNum(r.place, 2)})`, text: `${NO_VALUE} (miejsce poza szeregiem, w Excelu błąd #NUM)`, tag: m },
    );
    const d = spread(rows);
    out.push({ label: 'największa różnica między przepisami (ms)', text: fmtNum(d, 2), value: d, strong: true });
    return out;
  },
};

// ───────────────────────────── 2. średnia z p95 ─────────────────────────────

/** Dwa serwery: liczba sesji, typowy czas klatki i jego rozrzut (ms). */
export const SERVER_A = { n: 900, center: 16, spread: 2 };
export const SERVER_B = { center: 30, spread: 5 };
export const B_VALUES = [50, 100, 200, 500];
export const B_DEFAULT = 100;
export const P_SERVER = 95;

/** Wartości „bez losowania”: kwantyle dzwonu w punktach (i + 0,5) / n. */
export function quantileValues(n: number, center: number, spread: number): Float64Array {
  return Float64Array.from({ length: n }, (_, i) => normalQuantile((i + 0.5) / n, center, spread));
}

export interface ServersResult {
  nB: number;
  a: Float64Array;
  b: Float64Array;
  /** p95 serwerów i całości, zaokrąglone do 0,01 ms (tak jak na ekranie). */
  pA: number;
  pB: number;
  pAll: number;
  /** Średnie liczone z pokazanych (zaokrąglonych) p95. */
  avg: number;
  weighted: number;
}

export function servers(nB: number): ServersResult {
  const a = quantileValues(SERVER_A.n, SERVER_A.center, SERVER_A.spread);
  const b = quantileValues(nB, SERVER_B.center, SERVER_B.spread);
  const all = new Float64Array(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  const pA = roundTo(percentile(a, P_SERVER), 2);
  const pB = roundTo(percentile(b, P_SERVER), 2);
  return {
    nB,
    a,
    b,
    pA,
    pB,
    pAll: roundTo(percentile(all, P_SERVER), 2),
    avg: roundTo((pA + pB) / 2, 2),
    weighted: roundTo((SERVER_A.n * pA + nB * pB) / (SERVER_A.n + nB), 2),
  };
}

const S_DEF = servers(B_DEFAULT);
const X_DOMAIN: [number, number] = [5, 50];
const SX = linearScale(X_DOMAIN, [-9, 9]);
const ROWS = { a: [4.0, 5.5], b: [1.8, 3.0], all: [-0.8, 0.9] } as const;
const LABEL_ROWS = [-1.45, -2.1, -2.75];
const AXIS_Y = -3.6;
const jit = (i: number): number => (i * 0.6180339887) % 1;
const p1 = (x: number): string => fmtFixed(x, 1);

function dotRow(values: Float64Array, row: readonly [number, number], key: string, color: BlockItem['color'], what: string): BlockItem[] {
  return Array.from(values, (v, i) => ({ key: `${key}-${i}`, pos: [SX(v), row[0] + jit(i) * (row[1] - row[0]), 0] as Vec3, size: 0.13, color, tags: [key], info: `${what}: ${ms(v, 1)}` }));
}

function vline(key: string, x: number, y0: number, y1: number, color: LineSeries['color'], dashed: boolean, tags: string[]): LineSeries {
  return {
    key,
    points: [
      [x, y0, 0.3],
      [x, y1, 0.3],
    ],
    color,
    width: 2.5,
    dashed,
    tags,
  };
}

interface ServersState {
  nB: number;
}

const serversDemo: Demo<ServersState> = {
  params: [{ id: 'nB', label: 'Sesje na serwerze B', kind: 'slider', default: B_DEFAULT, values: B_VALUES, format: (v) => fmtInt(v) }],
  intro: `Serwer A: ${fmtInt(SERVER_A.n)} sesji, czas klatki wokół ${ms(SERVER_A.center)}. Serwer B: mniej sesji, wolniejszy (wokół ${ms(SERVER_B.center)}). Suwak zmienia liczbę sesji na serwerze B.`,
  init: (env) => ({ nB: num(env.params.nB, B_DEFAULT) }),
  view(s): SceneSpec {
    const r = servers(s.nB);
    const v = TRAP_VIEW;
    const xA = SX(r.pA);
    const xB = SX(r.pB);
    const lines: LineSeries[] = [
      vline('pA', xA, ROWS.a[0] - 0.15, ROWS.a[1] + 0.15, 'blue', true, ['pA']),
      vline('pB', xB, ROWS.b[0] - 0.15, ROWS.b[1] + 0.15, 'orange', true, ['pB']),
      vline('wazona', SX(r.weighted), LABEL_ROWS[0], ROWS.all[1] + 0.15, 'accent', true, ['wazona']),
      vline('srednia', SX(r.avg), LABEL_ROWS[1], ROWS.all[1] + 0.15, 'accent', false, ['srednia']),
      vline('prawda', SX(r.pAll), LABEL_ROWS[2], ROWS.all[1] + 0.15, 'ink', true, ['prawda']),
    ];
    const labels: LabelItem[] = [
      { key: 'rA', pos: [-9, ROWS.a[1] + 0.45, 0], text: `serwer A, ${fmtInt(SERVER_A.n)} sesji: ${pName(P_SERVER)} = ${ms(r.pA, 1)}`, anchor: 'left', color: 'blue', tags: ['pA'] },
      { key: 'rB', pos: [-9, ROWS.b[1] + 0.45, 0], text: `serwer B, ${fmtInt(r.nB)} sesji: ${pName(P_SERVER)} = ${ms(r.pB, 1)}`, anchor: 'left', color: 'orange', tags: ['pB'] },
      { key: 'rAll', pos: [-9, ROWS.all[1] + 0.45, 0], text: `wszystkie sesje razem: ${fmtInt(SERVER_A.n + r.nB)}`, anchor: 'left', style: 'title', keepLit: true },
      { key: 'lW', pos: [SX(r.weighted) + 0.1, LABEL_ROWS[0], 0.3], text: `średnia ważona sesjami: ${p1(r.weighted)}`, anchor: 'left', style: 'muted', color: 'accent', tags: ['wazona'] },
      { key: 'lS', pos: [SX(r.avg) + 0.1, LABEL_ROWS[1], 0.3], text: `średnia z dwóch ${pName(P_SERVER)}: ${p1(r.avg)}`, anchor: 'left', style: 'muted', color: 'accent', tags: ['srednia'] },
      { key: 'lP', pos: [SX(r.pAll) + 0.1, LABEL_ROWS[2], 0.3], text: `prawdziwe ${pName(P_SERVER)} całości: ${p1(r.pAll)}`, anchor: 'left', style: 'muted', tags: ['prawda'] },
    ];
    return {
      camera: v.cam,
      actors: [
        { kind: 'axis', id: 'os-x', from: [SX(X_DOMAIN[0]), AXIS_Y, 0], to: [SX(X_DOMAIN[1]), AXIS_Y, 0], ticks: axisTicks(X_DOMAIN, 9, (x) => fmtInt(x)), title: 'czas klatki sesji (ms)' },
        {
          kind: 'blocks',
          id: 'sesje',
          shape: 'sphere',
          items: [
            ...dotRow(r.a, ROWS.a, 'a', 'blue', 'serwer A'),
            ...dotRow(r.b, ROWS.b, 'b', 'orange', 'serwer B'),
            ...dotRow(r.a, ROWS.all, 'all-a', 'blueSoft', 'serwer A'),
            ...dotRow(r.b, ROWS.all, 'all-b', 'orangeSoft', 'serwer B'),
          ],
        },
        { kind: 'lines', id: 'miary', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Kropka = sesja. Na dole obie grupy razem: przerywana linia w kolorze tekstu to prawdziwe p95, linie w kolorze akcentu to dwie średnie.',
    };
  },
  readouts(s): Readout[] {
    const r = servers(s.nB);
    return [
      { label: `${pName(P_SERVER)} serwera A (ms)`, text: fmtFixed(r.pA, 2), value: r.pA, tag: 'pA' },
      { label: `${pName(P_SERVER)} serwera B (ms)`, text: fmtFixed(r.pB, 2), value: r.pB, tag: 'pB' },
      { label: 'średnia z dwóch p95 (ms)', text: fmtFixed(r.avg, 2), value: r.avg, tag: 'srednia' },
      { label: 'średnia ważona liczbą sesji (ms)', text: fmtFixed(r.weighted, 2), value: r.weighted, tag: 'wazona' },
      { label: `prawdziwe ${pName(P_SERVER)} wszystkich sesji (ms)`, text: fmtFixed(r.pAll, 2), value: r.pAll, tag: 'prawda', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const r = servers(s.nB);
    const tA = { label: `${pName(P_SERVER)} serwera A`, value: r.pA, text: fmtFixed(r.pA, 2), tag: 'pA' };
    const tB = { label: `${pName(P_SERVER)} serwera B`, value: r.pB, text: fmtFixed(r.pB, 2), tag: 'pB' };
    return [
      { result: { label: 'średnia z dwóch p95', value: r.avg, text: fmtFixed(r.avg, 2), tag: 'srednia' }, expr: ['(', tA, '+', tB, ')', '/', '2'] },
      {
        result: { label: 'średnia ważona liczbą sesji', value: r.weighted, text: fmtFixed(r.weighted, 2), tag: 'wazona' },
        expr: [
          '(',
          { label: 'sesje na A', value: SERVER_A.n, text: fmtInt(SERVER_A.n) },
          '×',
          tA,
          '+',
          { label: 'sesje na B', value: r.nB, text: fmtInt(r.nB) },
          '×',
          tB,
          ')',
          '/',
          { label: 'wszystkie sesje', value: SERVER_A.n + r.nB, text: fmtInt(SERVER_A.n + r.nB) },
        ],
        note: `Prawdziwe ${pName(P_SERVER)} wszystkich sesji razem: ${ms(r.pAll)}. Liczy się je z połączonych pomiarów, a nie z dwóch percentyli.`,
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const [I90, N90, E90] = R1_90.map((x) => x.r);
const MED_SPREAD = spread(R1_50);

export const traps: Trap[] = [
  {
    id: 'narzedzia',
    title: 'Każde narzędzie da to samo p90',
    claim: `„${pName(P_MAIN)} to ${pName(P_MAIN)}. Policzę w Excelu, porównam z pulpitem z BigQuery i wyjdzie to samo.”`,
    body: `Percentyl brzmi jak jedna liczba, ale narzędzia mają różne przepisy na miejsce w szeregu. Interpolacja (numpy, pandas, BigQuery \`PERCENTILE_CONT\`, Excel \`PERCENTILE.INC\`) liczy miejsce = 1 + (liczba − 1) × p / 100. Najbliższe miejsce bierze pierwszy pomiar, do którego zebrało się p% danych, bez interpolacji. Excel \`PERCENTILE.EXC\` liczy miejsce = (liczba + 1) × p / 100.\n\nNa ${pomiarowLocal(FRAMES.length)} z lekcji ${pName(P_MAIN)} wychodzi kolejno ${valueText(I90.value)}, ${valueText(N90.value)} i ${valueText(E90.value)}. Różnica sięga ${ms(spread(R1_90))}, bo między ${ord(I90.left)} a ${ord(I90.left + 1)} pomiarem jest luka ${ms(I90.hi - I90.lo)}, a każdy przepis staje w innym jej miejscu. Przy medianie przepisy rozchodzą się najwyżej o ${ms(MED_SPREAD)}.\n\nW raporcie pisz, którym przepisem liczysz, i porównuj tylko liczby z jednego narzędzia. Szybkie \`APPROX_QUANTILES\` w BigQuery to jeszcze inny, przybliżony wynik.`,
    watch: `Przesuń suwak p z ${fmtInt(P_MED)} na ${fmtInt(P_MAIN)}, a potem wyżej. Patrz, jak trzy linie rozchodzą się, gdy p wchodzi w rzadki ogon szeregu, i przy którym p znika linia PERCENTILE.EXC.`,
    demo: methodsDemo,
    fix: { lessonId: '6.7', text: 'Jak bardzo percentyl z próby może się mylić' },
  },
  {
    id: 'srednia-percentyli',
    title: 'Średnia z p95 serwerów to p95 całości',
    claim: `„Pulpit pokazuje ${pName(P_SERVER)} każdego serwera. Uśrednię je i mam ${pName(P_SERVER)} całej gry.”`,
    body: `Percentyli nie da się uśredniać. Serwer A ma ${fmtInt(SERVER_A.n)} sesji z czasem klatki wokół ${ms(SERVER_A.center)} (typowo ± ${ms(SERVER_A.spread)}), serwer B — ${fmtInt(S_DEF.nB)} sesji wokół ${ms(SERVER_B.center)} (± ${ms(SERVER_B.spread)}). ${pName(P_SERVER)} serwera A to ${ms(S_DEF.pA, 1)}, serwera B — ${ms(S_DEF.pB, 1)}. Średnia z tych dwóch liczb to ${ms(S_DEF.avg, 1)}, średnia ważona liczbą sesji — ${ms(S_DEF.weighted, 1)}. Prawdziwe ${pName(P_SERVER)} wszystkich ${fmtInt(SERVER_A.n + S_DEF.nB)} sesji razem to ${ms(S_DEF.pAll, 1)}. Żadna średnia nie trafia.\n\nPowód: ${pName(P_SERVER)} całości zależy od tego, jak ogony obu serwerów nakładają się na siebie. ${fmtInt(100 - P_SERVER)}% najwolniejszych sesji całości to tu prawie wyłącznie sesje serwera B — tego nie widać w dwóch liczbach. ${pName(P_SERVER)} całości licz z połączonych pomiarów. Przy bardzo dużych tabelach pomagają szkice kwantylowe (quantile sketches): skróty danych, które da się łączyć i dopiero z połączenia odczytać percentyl.`,
    watch: 'Zmieniaj liczbę sesji na serwerze B. Patrz na dolny wiersz: przerywana linia prawdziwego p95 nie pokrywa się z żadną z dwóch średnich przy żadnym ustawieniu.',
    demo: serversDemo,
    fix: { lessonId: '1.13', text: 'Średnia ważona: kiedy uśrednianie ma sens, a kiedy nie' },
  },
];

function pomiarowLocal(n: number): string {
  return `${fmtInt(n)} pomiarach`;
}

/** Do testów. */
export const _trapData = { readAll, sortedCopy };
