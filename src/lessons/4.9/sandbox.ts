/**
 * Lekcja 4.9 — piaskownica: farma maszyn (liczba, tempo, czas pracy), wybór generatora, pierścień „losowe ziarna / skoki”.
 * Oś czasu pokazuje czas wyczerpania okresu na jednej maszynie; pierścień — prawdziwą symulację początków kawałków
 * (bez losowania nakładania „na oko”). Domyślne ustawienia = kroki 2–3 (xorshift64, 1 000 maszyn, 10⁹ liczb na sekundę, doba).
 */
import { fmtInt } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import {
  DAY_S, GENS, MACHINES, RATE, STREAM_FARM, STREAM_JUMP, exhaustLog10, farmStarts, finite, pairsLog10, pieceFraction, simulateFarm, type FarmSim, type GenKey,
} from './model';
import {
  RISK_LOG10, bigText, farmScene, fmtPairs, fmtTime, pairsFormula, pieceFormula, pieceLog10, rateText, sandboxAxis, timeFormula, universeLog10, universeText,
  type Farm,
} from './scene';

export const MACHINE_VALUES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
export const RATE_VALUES = [1e6, 3e6, 1e7, 3e7, 1e8, 3e8, 1e9, 3e9, 1e10];
export const TIME_VALUES = [60, 600, 3600, 21_600, DAY_S, 7 * DAY_S, 30 * DAY_S, 365 * DAY_S];
const TIME_LABELS: Record<number, string> = { 60: '1 minuta', 600: '10 minut', 3600: '1 godzina', 21_600: '6 godzin', [DAY_S]: '1 doba', [7 * DAY_S]: '1 tydzień', [30 * DAY_S]: '1 miesiąc', [365 * DAY_S]: '1 rok' };
export const timeLabel = (secs: number): string => TIME_LABELS[secs] ?? `${fmtInt(secs)} s`;
export const GEN_OPTIONS: Array<{ value: GenKey; label: string }> = [
  { value: 'xs32', label: 'xorshift32' },
  { value: 'xs64', label: 'xorshift64 / PCG32 (jeden strumień)' },
  { value: 'xor128', label: 'xoroshiro128+' },
  { value: 'xos256', label: 'xoshiro256**' },
  { value: 'mt', label: 'Mersenne Twister' },
];
const params: ParamDef[] = [
  { id: 'n', label: 'Liczba maszyn', kind: 'slider', default: MACHINES, min: MACHINE_VALUES[0], max: MACHINE_VALUES[MACHINE_VALUES.length - 1], values: MACHINE_VALUES, scale: 'log', format: (v) => fmtInt(v) },
  { id: 'rate', label: 'Tempo na maszynę (liczb na sekundę)', kind: 'slider', default: RATE, min: RATE_VALUES[0], max: RATE_VALUES[RATE_VALUES.length - 1], values: RATE_VALUES, scale: 'log', format: rateText },
  { id: 'secs', label: 'Czas pracy', kind: 'slider', default: DAY_S, min: TIME_VALUES[0], max: TIME_VALUES[TIME_VALUES.length - 1], values: TIME_VALUES, scale: 'log', format: timeLabel },
  { id: 'gen', label: 'Generator na osi', kind: 'choice', default: 'xs64', options: GEN_OPTIONS },
  { id: 'ring', label: 'Pierścień', kind: 'choice', default: 'los', options: [{ value: 'los', label: 'losowe ziarna' }, { value: 'skok', label: 'skoki' }] },
];

export interface SandboxState { farm: Farm; gen: GenKey; mode: 'los' | 'skok'; sim: FarmSim; lgEx: number; lgPairs: number; f: number }
const clampOf = (v: unknown, values: number[], dflt: number): number => (values.includes(Number(v)) ? Number(v) : dflt);
export function initFarm(farm: Farm, gen: GenKey, mode: 'los' | 'skok', env: Env): SandboxState {
  const g = GENS[gen], lgPiece = pieceLog10(farm), f = pieceFraction(lgPiece, g.log2);
  const starts = farmStarts(mode, farm.n, env.rng(STREAM_FARM), env.rng(STREAM_JUMP).float());
  return { farm, gen, mode, sim: simulateFarm(starts, f), lgEx: exhaustLog10(g.log2, farm.rate), lgPairs: pairsLog10(farm.n, lgPiece, g.log2), f };
}

export const sandbox: Demo<SandboxState> = {
  params,
  init: (env) => {
    const farm: Farm = { n: clampOf(env.params.n, MACHINE_VALUES, MACHINES), rate: clampOf(env.params.rate, RATE_VALUES, RATE), secs: clampOf(env.params.secs, TIME_VALUES, DAY_S) };
    const gen = GEN_OPTIONS.some((o) => o.value === env.params.gen) ? (env.params.gen as GenKey) : 'xs64';
    return initFarm(farm, gen, env.params.ring === 'skok' ? 'skok' : 'los', env);
  },
  view: (s) => {
    const g = GENS[s.gen], lgT = Math.log10(s.farm.secs), beyond = s.lgEx > 80;
    const axis = sandboxAxis([
      { key: 'czas-pracy', lg: lgT, color: 'accent', text: `czas pracy: ${timeLabel(s.farm.secs)}`, level: 8.8 },
      { key: 'wszechswiat', lg: universeLog10, color: 'ink', text: `wiek wszechświata: ${universeText()}`, level: 7.4 },
      { key: s.gen, lg: Math.min(80, s.lgEx), color: s.lgEx <= lgT ? 'orange' : 'blue', text: `${g.name}: ${fmtTime(s.lgEx)}${beyond ? ' →' : ''}`, level: 6.0 },
    ]);
    return farmScene({
      sim: s.sim, mode: s.mode, reveal: true, title: s.mode === 'los' ? 'losowe ziarna' : 'po skokach',
      layout: { cx: -5.5, cy: -5.8, R: 3.3, zoomX: 0.6, zoomY: -5.8 }, extra: axis.extra, extraLabels: axis.labels,
    });
  },
  formulas: (s): Array<ReturnType<typeof timeFormula>> => [timeFormula(s.gen, s.farm), pieceFormula(s.farm), pairsFormula(s.gen, s.farm)],
  readouts: (s): Readout[] => {
    const g = GENS[s.gen], lgT = Math.log10(s.farm.secs), exhausted = s.lgEx <= lgT, piece = s.farm.rate * s.farm.secs;
    const risk = s.lgPairs >= 0 ? 'prawie na pewno nakładanie' : s.lgPairs >= RISK_LOG10 ? 'ryzyko, którego nie wolno ignorować' : 'praktycznie bez nakładania';
    const out: Readout[] = [
      { label: `czas wyczerpania okresu (${g.name}, jedna maszyna)`, text: fmtTime(s.lgEx), value: finite(s.lgEx), tag: s.gen },
      { label: 'okres wyczerpany w czasie pracy?', text: exhausted ? `tak, po ${fmtTime(s.lgEx)}` : 'nie', value: exhausted ? 1 : 0, strong: exhausted },
      { label: 'długość kawałka na maszynę', text: `${bigText(piece)} ${piece === 1 ? 'liczba' : 'liczb'}`, value: piece, tag: 'kawalek' },
    ];
    if (s.f >= 1) out.push({ label: 'spodziewana liczba nakładających się par (losowe ziarna)', text: 'kawałek dłuższy niż cały okres: wzór nie ma sensu', value: finite(s.lgPairs), strong: true });
    else out.push({ label: 'spodziewana liczba nakładających się par (losowe ziarna)', text: s.lgPairs >= 0 ? `≈ ${fmtPairs(s.lgPairs)} — ${risk}` : `${fmtPairs(s.lgPairs)} — ${risk}`, value: finite(s.lgPairs), strong: s.lgPairs >= 0, tag: s.gen });
    out.push({ label: s.mode === 'los' ? 'nakładające się pary w tym losowaniu' : 'nakładające się pary po skokach', text: bigText(s.sim.pairs), value: s.sim.pairs });
    return out;
  },
  intro: `Zmieniaj liczbę maszyn, tempo, czas pracy i generator. Spodziewana liczba par ≥ 1 znaczy „prawie na pewno nakładanie”. Przełącz pierścień na „skoki” albo zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inne losowanie.`,
};
