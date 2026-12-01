/**
 * Lekcja 4.4 — piaskownica: zakres, mnożnik, przyrost i ziarno dowolnego LCG.
 *
 * Widok „tarcza”: stany 0 … zakres − 1 w kole, droga od ziarna (pętla niebieska, dobieg przygaszony niebieski,
 * pierwszy powtórzony stan pomarańczowy, ziarno w kolorze `accent`). Widok „pary”: siatka zakres × zakres
 * z punktami (stan, następny stan). Z prawej karta trzech warunków (hullDobell, primeFactors).
 * Mnożnik, przyrost i ziarno z suwaków bierzemy modulo zakres (tak liczy też hullDobell).
 */
import { fmtCount, fmtInt, fmtList } from '../../engine/format';
import type { BlockItem, Color, Demo, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { A, C, M, SEED0, conditions, factorList, loops, orbit, pairLines, raw, sandboxSeed, step } from './model';
import { CAM_STEPS, TOP, card, chords, dialBlocks, dialNumbers, dialPos, pairPlot, recipe, stanow, type Dial } from './scene';

export interface SandboxState {
  m: number;
  a: number;
  c: number;
  seed: number;
  /** Czy ziarno wylosował generator kompendium. */
  random: boolean;
  widok: 'tarcza' | 'pary';
}

const MAX_M = 256;
const int = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback);

function cycleInfo(s: SandboxState): { path: number[]; repeat: number; tail: number; period: number } {
  const path = orbit(s.seed, s.a, s.c, s.m);
  const repeat = step(path[path.length - 1], s.a, s.c, s.m);
  const tail = path.indexOf(repeat);
  return { path, repeat, tail, period: path.length - tail };
}

/** Długości pętli: „16, 16, 8 i 8”; przy wielu pętlach — pierwsze 10 i „…”. */
export function lengthsText(lens: readonly number[]): string {
  if (lens.length <= 10) return fmtList(lens.map(fmtInt));
  return `${lens.slice(0, 10).map(fmtInt).join(', ')}, …`;
}

function scene(s: SandboxState): SceneSpec {
  const k = conditions(s.a, s.c, s.m);
  const info = cycleInfo(s);
  const labels: LabelItem[] = [{ key: 'tytul', pos: [-11.6, TOP - 0.75, 0], text: `przepis: ${recipe(s.a, s.c, s.m)}`, style: 'title', anchor: 'left', keepLit: true }];
  let blocks: BlockItem[] = [];
  const lines: LineSeries[] = [];
  if (s.widok === 'tarcza') {
    const d: Dial = { cx: -5.4, cy: -0.6, r: 4.9, m: s.m, size: Math.min(0.42, ((2 * Math.PI * 5) / s.m) * 0.75) };
    const seen = new Set(info.path);
    const color = (x: number): Color => {
      if (x === info.repeat) return 'orange';
      if (x === s.seed) return 'accent';
      if (!seen.has(x)) return 'muted';
      return info.path.indexOf(x) < info.tail ? 'blueSoft' : 'blue';
    };
    blocks = dialBlocks(d, color);
    lines.push(chords('droga', [...info.path, info.repeat], (x) => dialPos(d, x), 'blue', info.path.length + 1, 1.2, 0.7));
    labels.push(...dialNumbers(d));
    labels.push({ key: 'okres', pos: [d.cx, d.cy - d.r - 1.7, 0], text: `okres z ziarna ${fmtInt(s.seed)}: ${stanow(info.period)}`, style: 'value', color: info.period === s.m ? 'blue' : 'orange', tags: ['okres'] });
  } else {
    const p = pairPlot({ x0: -10.2, y0: -8.2, side: 11.2, m: s.m }, (x) => step(x, s.a, s.c, s.m), 'blue');
    blocks = p.blocks;
    lines.push(...p.lines);
    labels.push(...p.labels);
  }
  labels.push(...card(k, { id: 'k', x0: 1.6, yTop: 7.4, header: `karta: zakres ${fmtInt(s.m)}`, footer: `okres z ziarna ${fmtInt(s.seed)}: ${stanow(info.period)}` }));
  return {
    camera: CAM_STEPS,
    actors: [
      { kind: 'lines', id: 'linie', series: lines },
      { kind: 'blocks', id: 'stany', shape: s.widok === 'tarcza' ? 'box' : 'sphere', items: blocks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption:
      s.widok === 'tarcza'
        ? `Droga od ziarna ${fmtInt(s.seed)}: niebieskie — pętla, przygaszone niebieskie — dobieg, pomarańczowy — pierwszy powtórzony stan. Z prawej karta trzech warunków.`
        : 'Każdy punkt to para (stan, następny stan). W LCG pary zawsze leżą na równoległych liniach; im lepszy mnożnik, tym więcej linii i tym gęściej leżą.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zakres', label: 'Zakres', kind: 'slider', default: M, min: 2, max: MAX_M, step: 1, format: (v) => fmtInt(v) },
    { id: 'mnoznik', label: 'Mnożnik (modulo zakres)', kind: 'slider', default: A, min: 0, max: MAX_M - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'przyrost', label: 'Przyrost (modulo zakres)', kind: 'slider', default: C, min: 0, max: MAX_M - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'ziarno', label: 'Ziarno (modulo zakres)', kind: 'slider', default: SEED0, min: 0, max: MAX_M - 1, step: 1, format: (v) => fmtInt(v) },
    {
      id: 'start',
      label: 'Skąd ziarno',
      kind: 'choice',
      default: 'suwak',
      options: [
        { value: 'suwak', label: 'z suwaka' },
        { value: 'losowe', label: 'losowe' },
      ],
    },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'tarcza',
      options: [
        { value: 'tarcza', label: 'tarcza' },
        { value: 'pary', label: 'pary kolejnych stanów' },
      ],
    },
  ],
  intro: `Ustaw dowolny zakres od 2 do ${fmtInt(MAX_M)}, mnożnik, przyrost i ziarno. Karta z prawej sprawdza trzy warunki pełnego okresu, a tarcza pokazuje drogę od ziarna. Spróbuj zakresu, który nie jest potęgą dwójki, na przykład 90 albo 210: karta wypisze jego liczby pierwsze. Widok „pary kolejnych stanów” przyda się przy pierwszej pułapce.`,
  init(env) {
    const m = Math.min(MAX_M, Math.max(2, int(env.params.zakres, M)));
    const random = env.params.start === 'losowe';
    const seed = random ? sandboxSeed(env, m) : ((int(env.params.ziarno, SEED0) % m) + m) % m;
    return {
      m,
      a: ((int(env.params.mnoznik, A) % m) + m) % m,
      c: ((int(env.params.przyrost, C) % m) + m) % m,
      seed,
      random,
      widok: env.params.widok === 'pary' ? 'pary' : 'tarcza',
    };
  },
  view: (s) => scene(s),
  readouts(s): Readout[] {
    const info = cycleInfo(s);
    const L = loops(s.a, s.c, s.m);
    const lens = L.cycles.map((x) => x.length);
    const k = conditions(s.a, s.c, s.m);
    const out: Readout[] = [
      { label: `okres z ziarna ${fmtInt(s.seed)}${s.random ? ' (losowego)' : ''}`, text: stanow(info.period), strong: true, tag: 'okres' },
      { label: 'dobieg przed pętlą', text: fmtCount(info.tail, 'krok', 'kroki', 'kroków') },
      { label: 'pętle na tarczy', text: `${fmtCount(lens.length, 'pętla', 'pętle', 'pętli')}: ${lengthsText(lens)}`, tag: 'petle' },
      { label: 'zakres na czynniki pierwsze', text: factorList(s.m).map(fmtInt).join(' × ') },
      { label: 'warunki 1, 2, 3', text: [k.inc, k.prime, k.four].map((b) => (b ? '✓' : '✗')).join(' '), tag: 'karta' },
    ];
    if (s.widok === 'pary') {
      const pl = pairLines(s.a, s.c, s.m);
      out.push({ label: 'punkty par leżą na', text: pl.lines < s.m ? fmtCount(pl.lines, 'linii', 'liniach', 'liniach') : 'nie znaleziono kilku linii', tag: 'pary' });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const r = raw(s.seed, s.a, s.c);
    const turns = Math.floor(r / s.m);
    const rt = { label: 'rachunek', value: r, text: fmtInt(r), tag: 'przepis' };
    return [
      { result: rt, expr: [{ label: 'mnożnik', value: s.a, text: fmtInt(s.a) }, '×', { label: 'ziarno', value: s.seed, text: fmtInt(s.seed) }, '+', { label: 'przyrost', value: s.c, text: fmtInt(s.c) }] },
      {
        result: { label: 'pierwszy nowy stan', value: step(s.seed, s.a, s.c, s.m), text: fmtInt(step(s.seed, s.a, s.c, s.m)) },
        expr: [rt, '−', { label: 'pełne obiegi zegara', value: turns, text: fmtInt(turns) }, '×', { label: 'zakres', value: s.m, text: fmtInt(s.m) }],
      },
    ];
  },
};
