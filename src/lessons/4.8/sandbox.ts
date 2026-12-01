/**
 * Lekcja 4.8 — piaskownica: rejestr 8 lampek, xorshift32 (z własnymi przesunięciami), xorshift64 i fmix32 jako punkt odniesienia.
 * Widok „lawina” pokazuje, ile lampek różni dwa stany po kolejnych krokach; widok „boty” — ziarna 1–1000.
 * Domyślne ustawienia (xorshift32, ziarno 2026, lampka 0, 8 kroków) dają te same liczby co krok 4 lekcji.
 */
import { fmtCountCase, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, ParamDef, Readout } from '../../engine/types';
import {
  AV_BASE, AV_STEPS, BOTS, LFSR_PERIOD, LFSR_W, EXP_ARENA, EXP_BOTH, PAIRS, SD_ARENA, SD_BOTH, SHIFTS, XS_PERIOD, allLamps, botStats, bothOff, isDefaultShifts,
  makeGen, traceOf, type BotStats, type GenId, type Trace,
} from './model';
import { CAM, SC_BIG, diagramScene, fmtBig, scatterScene, topLampTable } from './scene';

const GEN_OPTIONS: Array<{ value: GenId; label: string }> = [
  { value: 'lfsr8', label: `rejestr ${fmtInt(LFSR_W)} lampek` },
  { value: 'xs32', label: 'xorshift32' },
  { value: 'xs64', label: 'xorshift64' },
  { value: 'fmix32', label: 'fmix32 (funkcja mieszająca, dla porównania)' },
];
const SEEDS = ['0', '1', '2', String(AV_BASE), '123456789', '2463534242', '4294967295'];
const seedLabel = (s: string): string => (s === '0' ? '0 (martwy stan)' : fmtBig(BigInt(s)));

export const sandboxParams: ParamDef[] = [
  { id: 'view', label: 'Widok', kind: 'choice', default: 'lawina', options: [{ value: 'lawina', label: 'diagram lawiny' }, { value: 'boty', label: `boty z ziarnami 1–${fmtInt(BOTS)}` }] },
  { id: 'gen', label: 'Generator', kind: 'choice', default: 'xs32', options: GEN_OPTIONS },
  { id: 'seed', label: 'Ziarno', kind: 'choice', default: String(AV_BASE), options: SEEDS.map((s) => ({ value: s, label: seedLabel(s) })) },
  { id: 'lamp', label: 'Która lampka ziarna się różni', kind: 'slider', default: 0, min: 0, max: 63, step: 1, format: (v) => fmtInt(v) },
  { id: 'steps', label: 'Liczba kroków', kind: 'slider', default: AV_STEPS, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
  { id: 'a', label: 'Przesunięcie 1 (w lewo)', kind: 'slider', default: SHIFTS[0], min: 1, max: 31, step: 1, format: (v) => fmtInt(v) },
  { id: 'b', label: 'Przesunięcie 2 (w prawo)', kind: 'slider', default: SHIFTS[1], min: 1, max: 31, step: 1, format: (v) => fmtInt(v) },
  { id: 'c', label: 'Przesunięcie 3 (w lewo)', kind: 'slider', default: SHIFTS[2], min: 1, max: 31, step: 1, format: (v) => fmtInt(v) },
  { id: 'd', label: 'Odrzucone liczby każdego bota', kind: 'slider', default: 0, min: 0, max: 10, step: 1, format: (v) => fmtInt(v) },
  { id: 'split', label: 'Ziarno bota = SplitMix(numer)', help: 'Wyłączony: ziarno bota to jego numer.', kind: 'toggle', default: false },
];

interface D {
  id: GenId;
  shifts: number[];
  width: number;
  seed: bigint;
  lamp: number;
  steps: number;
  trace: Trace;
  mean: number[];
  sum: number[];
  rows: number;
  showBots: boolean;
  stats: BotStats;
  split: boolean;
  d: number;
}
const int = (v: unknown, lo: number, hi: number, dflt: number): number => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt;
};

function init(env: { params: Record<string, string | number | boolean> }): D {
  const p = env.params;
  const id = (GEN_OPTIONS.some((o) => o.value === p.gen) ? p.gen : 'xs32') as GenId;
  const shifts = [int(p.a, 1, 31, SHIFTS[0]), int(p.b, 1, 31, SHIFTS[1]), int(p.c, 1, 31, SHIFTS[2])];
  const gen = makeGen(id, shifts);
  const seedStr = SEEDS.includes(String(p.seed)) ? String(p.seed) : String(AV_BASE);
  const seed = BigInt(seedStr) & ((1n << BigInt(gen.width)) - 1n);
  const lamp = Math.min(gen.width - 1, int(p.lamp, 0, 63, 0));
  const steps = int(p.steps, 1, 20, AV_STEPS);
  const all = allLamps(gen, seed, steps);
  const split = p.split === true, d = int(p.d, 0, 10, 0);
  return { id, shifts, width: gen.width, seed, lamp, steps, trace: traceOf(gen, seed, lamp, steps), mean: all.mean, sum: all.sum, rows: steps + 1, showBots: p.view === 'boty', stats: botStats(split, d), split, d };
}

const periodText = (g: { id: GenId; shifts: readonly number[] }): string => {
  if (g.id === 'lfsr8') return `największy możliwy okres ${fmtInt(LFSR_PERIOD)} (dla ziarna różnego od 0)`;
  if (g.id === 'xs32') return isDefaultShifts(g.shifts) ? `największy możliwy okres ${fmtInt(XS_PERIOD)} dla trójki ${SHIFTS.join(', ')}` : 'dla tej trójki nie sprawdzamy: największy możliwy okres mają tylko niektóre trójki';
  if (g.id === 'xs64') return `największy możliwy okres ${fmtBig((1n << 64n) - 1n)}`;
  return 'nie dotyczy: to funkcja bez stanu';
};
const dead = (d: D): boolean => d.seed === 0n && d.id !== 'fmix32';

export const sandbox: Demo<D> = {
  params: sandboxParams,
  init,
  view: (d) => {
    if (d.showBots) {
      const color = d.split ? 'blue' : 'orange';
      return scatterScene([{ stats: d.stats, color, name: d.split ? 'ziarno = SplitMix(numer bota)' : 'ziarno = numer bota' }], SC_BIG,
        `Boty z ziarnami 1–${fmtInt(BOTS)}, pierwsza liczba po odrzuceniu ${fmtInt(d.d)}. Tabela: najwyższa lampka bota n i bota n + 1.`, [topLampTable(d.stats)]);
    }
    const mode = d.steps <= 8 ? 'states' : 'diff';
    return diagramScene({ mode, a: d.trace }, d.rows, `${d.id === 'fmix32' ? 'fmix32' : d.id === 'lfsr8' ? `Rejestr ${fmtInt(LFSR_W)} lampek` : d.id === 'xs64' ? 'xorshift64' : 'xorshift32'}: ${mode === 'states' ? 'górny wiersz stan A, dolny stan B; pomarańczowe lampki są różne.' : 'wiersz to wzór różnic; pomarańczowe lampki są różne.'}`, CAM);
  },
  formulas: (d): LiveFormula[] => {
    const k = d.steps, s = d.sum[k];
    const t = (label: string, value: number): FormulaTerm => ({ label, value, text: fmtInt(value) });
    return [{ result: { label: `średnio różnych lampek po ${fmtCountCase(k, 'kroku', 'krokach')}`, value: s / d.width, text: fmtFixed(s / d.width, 2) }, expr: [t(`suma po ${fmtInt(d.width)} lampkach`, s), '/', t('liczba lampek', d.width)] }];
  },
  readouts: (d): Readout[] => {
    const w = d.width, k = d.steps, c = d.trace.counts[k];
    const out: Readout[] = [
      { label: `różnych lampek po ${fmtCountCase(k, 'kroku', 'krokach')} (zmieniona lampka ${fmtInt(d.lamp)})`, text: `${fmtInt(c)} z ${fmtInt(w)}`, value: c },
      { label: 'średnio po wszystkich lampkach', text: `${fmtFixed(d.mean[k], 2)} z ${fmtInt(w)} (połowa to ${fmtInt(w / 2)})`, value: d.mean[k], strong: true },
      { label: 'okres', text: periodText(d) },
    ];
    if (dead(d)) out.push({ label: 'uwaga', text: 'ziarno 0 to martwy stan: generator stoi w miejscu', strong: true });
    if (d.id !== 'xs64' && d.lamp >= w) out.push({ label: 'uwaga', text: `zmieniona lampka przycięta do słowa ${fmtInt(w)}-lampkowego` });
    out.push(
      { label: `boty w Arenie (z ${fmtInt(BOTS)})`, text: `${fmtInt(d.stats.arena)} (spodziewane ok. ${fmtInt(EXP_ARENA)}, typowy rozrzut ${fmtInt(Math.round(SD_ARENA))})`, value: d.stats.arena },
      { label: `ta sama najwyższa lampka (z ${fmtInt(PAIRS)} par)`, text: `${fmtInt(d.stats.same)} (niezależne: ok. ${fmtInt(Math.round(PAIRS / 2))})`, value: d.stats.same, strong: true },
      { label: 'obaj sąsiedzi w Arenie', text: `${fmtInt(d.stats.both)} (spodziewane ok. ${fmtInt(Math.round(EXP_BOTH))}, typowy rozrzut ${fmtFixed(SD_BOTH, 1)})${bothOff(d.stats.both) ? ' — poza trzema rozrzutami' : ''}`, value: d.stats.both },
    );
    return out;
  },
  actions: [{
    id: 'krok', label: 'Pokaż krok po kroku',
    run: function* (d) { for (let r = 1; r <= d.steps; r++) yield { ...d, rows: r }; return { ...d, rows: d.steps + 1 }; },
    progress: (d) => d.rows / (d.steps + 1),
  }],
  intro: `Wybierz generator, ziarno i zmienioną lampkę: diagram pokazuje, na ilu lampkach różnią się dwa stany po kolejnych krokach. Dla xorshift32 spróbuj innych przesunięć. Widok „boty” pokazuje ziarna 1–${fmtInt(BOTS)}: włącz „Ziarno bota = SplitMix(numer)” i porównaj tabelę par.`,
};
