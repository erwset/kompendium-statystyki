import type { Env } from '../../engine/types';
import { normalQuantileUpper, normalSf, tSf } from '../../stats/dist';
import { adjustPValues, type AdjustMethod, type AdjustResult } from '../../stats/htest-multiple';
import { permutationTest } from '../../stats/permutation';
import type { Rng } from '../../stats/rng';
import { ZONES, beforeAfterTruth, generateBeforeAfter, groupFrameMs, type ZoneId } from '../../world';

// ───────────────────────────── stałe lekcji ─────────────────────────────

export const ALPHA = 0.05;
export const PER_ZONE = 10;
export const M = ZONES.length * PER_ZONE; // 60 sektorów
export const PER_GROUP = 30;
export const RESAMPLES = 10_000;
export const QUICK_RESAMPLES = 1000;
export const EFFECT_MS = 3;
export const EFFECT_ZONE: ZoneId = 'tunel';
export const EFFECT_COUNT = 6;
export const P_FLOOR = 1e-4; // najniższe p, jakie da 10 000 tasowań
export const WORLDS = 100;
export const SIMS = 1000;
export const DEFAULT_SEED_78 = 1862;

export const STREAM_NULL = 1, STREAM_EFFECT = 2, STREAM_WORLDS = 3, STREAM_WEEK = 4, STREAM_SIM = 5;

export const STEP_ORDER = ['dane', 'choc-jeden', 'rodzina', 'bonferroni', 'holm', 'efekt', 'bh', 'wybor', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

/** Litera strefy w nazwie sektora (Taras = R, bo T ma Tunel). */
export const ZONE_LETTER: Record<ZoneId, string> = { hol: 'H', galeria: 'G', warsztat: 'W', taras: 'R', tunel: 'T', arena: 'A' };

export interface Sector { id: string; zone: ZoneId; zoneName: string; k: number }
export const SECTORS: Sector[] = ZONES.flatMap((z) =>
  Array.from({ length: PER_ZONE }, (_, k) => ({ id: `${ZONE_LETTER[z.id]}${k + 1}`, zone: z.id, zoneName: z.name, k })),
);
/** Sektory z prawdziwym efektem w świecie z efektem: pierwsze sześć sektorów Tunelu. */
export const EFFECT_TRUTH: boolean[] = SECTORS.map((s) => s.zone === EFFECT_ZONE && s.k < EFFECT_COUNT);

const TRUTH = beforeAfterTruth({ sessionsPerGroup: PER_GROUP, buildEffectMs: 0 });
/** Odchylenie czasu klatki sesji w Arenie (prawda generatora, 3,88 ms). */
export const SD_MS = TRUTH.sdBefore;
/** Błąd standardowy różnicy średnich przy 30 + 30 sesjach. */
export const seDiff = (perGroup: number): number => SD_MS * Math.sqrt(2 / perGroup);

// ───────────────────────────── rachunek bez losowania ─────────────────────────────

export const expectedAlarms = (m: number, alpha: number): number => m * alpha;
export const atLeastOne = (m: number, alpha: number): number => 1 - (1 - alpha) ** m;
export const bonferroniThreshold = (m: number, alpha: number): number => alpha / m;
/** Moc testu dwustronnego z dzwonu: szansa, że różnica przebije próg. */
export function powerBell(effect: number, se: number, threshold: number): number {
  const z = normalQuantileUpper(threshold / 2);
  return normalSf(z - effect / se) + normalSf(z + effect / se);
}

// ───────────────────────────── światy z tasowaniem (kroki) ─────────────────────────────

/**
 * Test permutacyjny w sektorze: najpierw 1 000 tasowań; gdy p wyjdzie ≤ 0,05, test od nowa z 10 000 tasowań
 * (tylko tam drobne p ma znaczenie — dla progów rzędu 0,0008 potrzeba rozdzielczości 0,0001).
 */
function sectorP(r: Rng, effectMs: number): number {
  const d = generateBeforeAfter({ sessionsPerGroup: PER_GROUP, buildEffectMs: effectMs, zone: 'arena' }, r.fork());
  const before = groupFrameMs(d, 0), after = groupFrameMs(d, 1);
  const quick = permutationTest(before, after, { rng: r.fork(), resamples: QUICK_RESAMPLES }).pValue;
  return quick > ALPHA ? quick : permutationTest(before, after, { rng: r.fork(), resamples: RESAMPLES }).pValue;
}

const cache = new Map<string, number[]>();
/** Wartości p 60 sektorów (test permutacyjny, 10 000 tasowań). Liczone raz na ziarno. */
export function worldP(env: Env, effect: boolean): number[] {
  const key = `${env.seed}|${effect ? 1 : 0}`;
  let ps = cache.get(key);
  if (!ps) {
    const r = env.rng(effect ? STREAM_EFFECT : STREAM_NULL);
    ps = SECTORS.map((_, i) => sectorP(r.fork(), effect && EFFECT_TRUTH[i] ? EFFECT_MS : 0));
    cache.set(key, ps);
  }
  return ps;
}

/** „Nowy tydzień” dla wybranych sektorów: świeże dane, ten sam test. */
export function newWeekP(env: Env, effect: boolean, which: readonly number[]): Map<number, number> {
  const r = env.rng(STREAM_WEEK + (effect ? 10 : 0));
  const out = new Map<number, number>();
  const forks = SECTORS.map(() => r.fork());
  for (const i of which) out.set(i, sectorP(forks[i], effect && EFFECT_TRUTH[i] ? EFFECT_MS : 0));
  return out;
}

/** 100 światów bez efektu: p każdego sektora równie prawdopodobne w całym zakresie 0–1 (rozkład wartości p z 7.2). */
const worldsCache = new Map<number, number[][]>();
export function nullWorlds(env: Env, count = WORLDS, m = M): number[][] {
  const hit = worldsCache.get(env.seed);
  if (hit && count === WORLDS && m === M) return hit;
  const r = env.rng(STREAM_WORLDS);
  const out = Array.from({ length: count }, () => Array.from({ length: m }, () => 1 - r.float()));
  if (count === WORLDS && m === M) worldsCache.set(env.seed, out);
  return out;
}

export const alarms = (ps: readonly number[], threshold: number): number => ps.filter((p) => p <= threshold).length;

// ───────────────────────────── poprawki ─────────────────────────────

export type Method = AdjustMethod;
export const METHODS: Method[] = ['none', 'bonferroni', 'holm', 'bh'];
export const adjust = (ps: readonly number[], method: Method, alpha = ALPHA): AdjustResult => adjustPValues(ps, method, alpha);

/** Holm: miejsce pierwszego niepowodzenia (1…m) albo null, gdy wszystkie przechodzą. */
export function holmStop(ps: readonly number[], alpha = ALPHA): number | null {
  const row = adjust(ps, 'holm', alpha).rows.find((r) => r.pValue > r.threshold);
  return row ? row.rank : null;
}
/** BH: największe miejsce k, którego p mieści się pod progiem k / m × alfa (0 = żadne). */
export function bhMaxK(ps: readonly number[], alpha = ALPHA): number {
  let best = 0;
  for (const r of adjust(ps, 'bh', alpha).rows) if (r.pValue <= r.threshold) best = r.rank;
  return best;
}

export interface Tally { trueD: number; falseD: number }
export function tally(rejected: readonly boolean[], truth: readonly boolean[]): Tally {
  let trueD = 0, falseD = 0;
  rejected.forEach((r, i) => { if (r) { if (truth[i]) trueD++; else falseD++; } });
  return { trueD, falseD };
}

// ───────────────────────────── szybkie światy (piaskownica, pułapki) ─────────────────────────────

export interface SimConfig { m: number; perGroup: number; effects: number; effectMs: number; alpha: number }
export const DEFAULT_SIM: SimConfig = { m: M, perGroup: PER_GROUP, effects: EFFECT_COUNT, effectMs: EFFECT_MS, alpha: ALPHA };

/**
 * Jeden świat bez tasowania: w sektorze bez efektu p równie prawdopodobne w całym 0–1;
 * w sektorze z efektem miara testowa = efekt / błąd standardowy + szum z dzwonu, p z rozkładu t.
 * Sektory z efektem zajmują pierwsze miejsca na liście.
 */
export function fastWorld(r: Rng, c: SimConfig): number[] {
  const se = seDiff(c.perGroup), df = 2 * c.perGroup - 2;
  return Array.from({ length: c.m }, (_, i) => {
    if (i >= c.effects) return 1 - r.float();
    const t = Math.abs(c.effectMs / se + r.normal());
    return Math.max(1e-12, Math.min(1, 2 * tSf(t, df)));
  });
}
export const fastTruth = (c: SimConfig): boolean[] => Array.from({ length: c.m }, (_, i) => i < c.effects);

export interface SimSums { worlds: number; trueD: number; falseD: number; anyFalse: number; fdp: number }
export const emptySums = (): SimSums => ({ worlds: 0, trueD: 0, falseD: 0, anyFalse: 0, fdp: 0 });
/** Dokłada jeden świat do sum każdej z czterech poprawek; zwraca odsetek fałszywych wśród ogłoszonych dla każdej. */
export function addWorld(sums: Record<Method, SimSums>, ps: readonly number[], c: SimConfig): Record<Method, number> {
  const truth = fastTruth(c);
  const fdps = {} as Record<Method, number>;
  for (const m of METHODS) {
    const t = tally(adjust(ps, m, c.alpha).rejected, truth), s = sums[m];
    const fdp = t.trueD + t.falseD === 0 ? 0 : t.falseD / (t.trueD + t.falseD);
    s.worlds++; s.trueD += t.trueD; s.falseD += t.falseD; s.anyFalse += t.falseD > 0 ? 1 : 0; s.fdp += fdp;
    fdps[m] = fdp;
  }
  return fdps;
}
export const copySums = (s: Record<Method, SimSums>): Record<Method, SimSums> =>
  ({ none: { ...s.none }, bonferroni: { ...s.bonferroni }, holm: { ...s.holm }, bh: { ...s.bh } });
export const newSums = (): Record<Method, SimSums> => ({ none: emptySums(), bonferroni: emptySums(), holm: emptySums(), bh: emptySums() });
