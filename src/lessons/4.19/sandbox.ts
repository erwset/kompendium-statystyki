/**
 * Lekcja 4.19 — piaskownica: generator z katalogu albo LCG własny, wybór wyjścia, liczba wyników,
 * sześć testów naraz (randomnessBattery) i akcja „powtórz 100 razy”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, Env, OverlaySpec, SceneSpec } from '../../engine/types';
import type { Uint32Source } from '../../stats/generators';
import {
  ALPHA, BATTERY_EXPECTED, BINS, CELLS_AXIS, FAIL_P, REPEATS, SUSPECT_P, REPEAT_COUNT, SANDBOX_GENS, STREAM_JITTER, battery, binCounts, genName, outputSource,
  type BatteryRow, type GenChoice, type OutMode,
} from './model';
import { CAM, fmtChance, fmtPow } from './scene';

export const SB_COUNTS = [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];
export const SB_MULTS = [3, 5, 21, 1229, 65539, 69069, 1664525, 1103515245];
const SCATTER = 1000;
/** Lat w teście odstępów urodzinowych baterii (randomnessBattery). */
const BATTERY_YEARS = 20;
/** Nazwy wierszy z miarą, żeby liczby dało się połączyć z krokami (krok o równomierności ma 10 przedziałów, bateria 100). */
export const SHORT = [
  `równomierność (chi-kwadrat, ${fmtInt(BATTERY_EXPECTED[0] + 1)} przedziałów)`,
  `trójki (chi-kwadrat, ${CELLS_AXIS} × ${CELLS_AXIS} × ${CELLS_AXIS} kratek)`,
  'serie (odchylenie w typowych rozrzutach)',
  'odstępy (chi-kwadrat długości odstępów)',
  'korelacja kolejnych wyników',
  `odstępy urodzinowe (powtórzenia z ${fmtInt(BATTERY_YEARS)} lat)`,
];
const MODE_LABEL: Record<OutMode, string> = { u: 'liczba 0–1', bit: 'najniższa lampka', mod: 'wyjście % n' };

export interface SandboxState { choice: GenChoice; count: number; rows: BatteryRow[]; hist: number[]; us: number[]; exceed: number[] | null; reps: number }

export function choiceOf(env: Env): GenChoice {
  const p = env.params;
  return { gen: String(p.gen), mult: Number(p.mnoznik), inc: Number(p.przyrost), bits: Number(p.zakres), mode: String(p.tryb) as OutMode, n: Number(p.n) };
}
/** Surowe liczby źródła; bateria dostaje je z powrotem i dobiera dalsze (odstępy urodzinowe). */
function replay(raw: Uint32Array, src: Uint32Source): Uint32Source {
  let i = 0;
  return { next: () => (i < raw.length ? raw[i++] : src.next()) };
}

function init(env: Env): SandboxState {
  const choice = choiceOf(env), count = Number(env.params.liczb);
  const src = outputSource(choice, env.seed, env.rng(STREAM_JITTER)), raw = new Uint32Array(count);
  for (let i = 0; i < count; i++) raw[i] = src.next();
  const us = Array.from(raw.subarray(0, SCATTER + 1), (v) => v / 2 ** 32);
  const hist = binCounts(Array.from(raw, (v) => v / 2 ** 32), BINS);
  return { choice, count, rows: battery(replay(raw, src), count), hist, us, exceed: null, reps: 0 };
}

const safe = (x: number, f: (v: number) => string): string => (Number.isFinite(x) ? f(x) : '—');
const STAT_FMT: Array<(v: number) => string> = [(v) => fmtFixed(v, 1), (v) => fmtFixed(v, 0), (v) => fmtFixed(v, 2), (v) => fmtFixed(v, 1), (v) => fmtFixed(v, 3), (v) => fmtFixed(v, 0)];

export function batteryTable(s: SandboxState): OverlaySpec {
  const cols = ['miara', 'oczekiwane', 'szansa u doskonałego', 'werdykt'];
  if (s.exceed) cols.push(`ponad próg ${fmtPct(ALPHA)} na ${fmtInt(s.reps)}`);
  return {
    kind: 'table', id: 'bateria', placement: 'bottom', title: `${genName(s.choice.gen)} · ${MODE_LABEL[s.choice.mode]}${s.choice.mode === 'mod' ? ` (n = ${s.choice.n})` : ''} · ${fmtInt(s.count)} liczb`,
    columns: cols,
    rows: s.rows.map((r, i) => ({
      header: SHORT[i],
      cells: [
        { text: safe(r.stat, STAT_FMT[i]) }, { text: STAT_FMT[i](r.expected) }, { text: Number.isFinite(r.p) ? fmtChance(r.p) : '—' },
        { text: r.verdict, strong: r.verdict === 'porażka' },
        ...(s.exceed ? [{ text: fmtInt(s.exceed[i]) }] : []),
      ],
    })),
  };
}

function view(s: SandboxState): SceneSpec {
  const e = s.count / BINS, hx0 = -7, dx = 0.75, base = 0, h = 7.4, lo = 0.8, hi = 1.2;
  const y = (v: number): number => base + ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * h;
  const sx0 = 1.6, ss = 7.4, pts: BlockItem[] = [];
  for (let i = 0; i + 1 < s.us.length; i++) pts.push({ key: i, pos: [sx0 + s.us[i] * ss, base + s.us[i + 1] * ss, 0], size: [0.08, 0.08, 0.08], color: 'blue', opacity: 0.8 });
  const t01 = [{ t: 0, label: '0' }, { t: 1, label: '1' }];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'sb-hy', from: [hx0 - 0.8, base, 0], to: [hx0 - 0.8, base + h, 0], ticks: [0.8, 1, 1.2].map((v) => ({ t: (v - lo) / (hi - lo), label: fmtFixed(v, 1) })), tickDir: [-1, 0, 0], title: 'względem oczekiwanej' },
    { kind: 'axis', id: 'sb-hx', from: [hx0 - dx / 2, base, 0], to: [hx0 + (BINS - 0.5) * dx, base, 0], ticks: t01, title: 'liczba 0–1' },
    { kind: 'blocks', id: 'sb-slupki', shape: 'box', items: s.hist.map((c, i) => { const hh = Math.max(0.001, y(c / e) - base); return { key: `b${i}`, pos: [hx0 + i * dx, base + hh / 2, 0], size: [dx * 0.75, hh, 0.2], color: 'blue', opacity: 0.75, info: `koszyk ${i + 1}: ${fmtInt(c)}` }; }) },
    { kind: 'lines', id: 'sb-oczekiwane', series: [{ key: 'e', points: [[hx0 - dx / 2, y(1), 0.3], [hx0 + (BINS - 0.5) * dx, y(1), 0.3]], color: 'accent', width: 3 }] },
    { kind: 'axis', id: 'sb-px', from: [sx0, base, 0], to: [sx0 + ss, base, 0], ticks: t01, title: 'liczba n' },
    { kind: 'axis', id: 'sb-py', from: [sx0, base, 0], to: [sx0, base + ss, 0], ticks: t01, tickDir: [-1, 0, 0], title: 'liczba n + 1' },
    { kind: 'blocks', id: 'sb-punkty', shape: 'sphere', items: pts },
  ];
  return { camera: CAM, actors, overlays: [batteryTable(s)], caption: `Po lewej: histogram w ${BINS} koszykach (oś od 0,8 do 1,2 oczekiwanej). Po prawej: pierwsze ${fmtInt(s.us.length - 1)} par kolejnych liczb.` };
}

function* repeat(d: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const src = outputSource(d.choice, env.seed, env.rng(STREAM_JITTER + 1)), exceed = new Array<number>(6).fill(0);
  let cur = d;
  for (let r = 1; r <= REPEATS; r++) {
    battery(src, REPEAT_COUNT).forEach((row, i) => { if (!(row.p >= ALPHA)) exceed[i]++; });
    if (r % 5 === 0) { cur = { ...d, exceed: [...exceed], reps: r }; if (r < REPEATS) yield cur; }
  }
  return cur;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'gen', label: 'generator', kind: 'choice', default: 'pcg32', options: [...SANDBOX_GENS.map((g) => ({ value: g, label: genName(g) })), { value: 'lcg', label: 'LCG własny' }] },
    { id: 'tryb', label: 'wyjście', kind: 'choice', default: 'u', options: (Object.keys(MODE_LABEL) as OutMode[]).map((m) => ({ value: m, label: MODE_LABEL[m] })) },
    { id: 'n', label: 'n w „wyjście % n”', help: 'Działa przy wyjściu „wyjście % n” (dla LCG to stan % n).', kind: 'slider', default: 6, min: 2, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'liczb', label: 'liczba wyników', kind: 'slider', default: 100_000, min: SB_COUNTS[0], max: SB_COUNTS[SB_COUNTS.length - 1], scale: 'log', values: SB_COUNTS, format: (v) => fmtInt(v) },
    { id: 'mnoznik', label: 'mnożnik (LCG własny)', kind: 'slider', default: 65539, min: SB_MULTS[0], max: SB_MULTS[SB_MULTS.length - 1], values: SB_MULTS, format: (v) => fmtInt(v) },
    { id: 'przyrost', label: 'przyrost (LCG własny)', kind: 'slider', default: 0, min: 0, max: 99, step: 1, format: (v) => fmtInt(v) },
    { id: 'zakres', label: 'zakres LCG własnego (2 do potęgi k)', kind: 'slider', default: 31, min: 8, max: 32, step: 1, format: (v) => `2^${fmtInt(v)}` },
  ],
  init,
  view,
  readouts: (s) => {
    const fails = s.rows.filter((r) => r.verdict === 'porażka').length, sus = s.rows.filter((r) => r.verdict === 'podejrzane').length;
    return [
      { label: 'porażki', text: fmtCount(fails, 'test', 'testy', 'testów'), value: fails, strong: fails > 0 },
      { label: 'podejrzane', text: fmtCount(sus, 'test', 'testy', 'testów'), value: sus },
    ];
  },
  actions: [{ id: 'powtorz', label: `Powtórz ${fmtInt(REPEATS)} razy`, run: repeat, progress: (s) => s.reps / REPEATS }],
  intro: `Wybierz generator i wyjście, potem czytaj tabelę: miara, jej wartość oczekiwana u doskonałego generatora, szansa tak dużej niezgodności u doskonałego i werdykt (podejrzane poniżej ${fmtNum(SUSPECT_P, 3)}, porażka poniżej ${fmtPow(Math.log10(FAIL_P))}). Spróbuj RANDU, potem LCG z glibc z wyjściem „najniższa lampka”, potem „wyjście % n” z n = 6. „Powtórz 100 razy” puszcza baterię ${fmtInt(REPEATS)} razy po ${fmtInt(REPEAT_COUNT)} liczb i liczy, ile razy każdy test przekroczył próg ${fmtPct(ALPHA)}: u dobrego generatora ok. ${fmtNum(REPEATS * ALPHA)} razy.`,
};
