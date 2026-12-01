/**
 * 14.20 — model: sześć segmentów z testu (stała tabela), interakcje, ściąganie, przekroje po fakcie i poprawki.
 * Same stałe i czyste obliczenia, bez tekstów. Segmenty z kroków są stałe (tabela ze specyfikacji); losowość dają
 * chmura przekrojów, powtórzenia świata bez prawdziwych przekrojów, piaskownica i pokazy pułapek.
 */
import { binomialSf, normalSf, sampleBinomial } from '../../stats/dist';
import { percentileSorted, sortedCopy } from '../../stats/describe';
import { adjustPValues, type AdjustMethod } from '../../stats/htest-multiple';
import type { Rng } from '../../stats/rng';
import { shrinkMeans } from '../../stats/shrink';
import { HARDWARE_SHARES } from '../../world/defaults';
import { DEFAULT_PLAYER_EXPERIMENT } from '../../world/players';

export const DEFAULT_SEED_X = 1420;
// strumienie losowości
export const S_CLOUD = 1, S_REPS = 2, S_SAND = 3, S_SAND_NEW = 10, S_TRAP1 = 4, S_TRAP2 = 5, S_TRAP2_RE = 6, S_REPEAT = 7, S_PREDICT = 8;

export const Z95 = 1.96, ALPHA = 0.05;
/** Odchylenie minut między graczami, graczy w grupie A (i B), udział nowych w segmencie sprzętu, próg stażu i dnia ekspozycji. */
export const SD_PLAYERS = 10, N_GROUP = 10_000, NEW_SHARE = 0.2, NEW_DAYS = 14, EXPOSURE_FROM = 14;
export const MULT_HW = DEFAULT_PLAYER_EXPERIMENT.hardwareMultiplier;
export const MULT_NEW = DEFAULT_PLAYER_EXPERIMENT.newPlayerMultiplier;
export const SUSTAINED = DEFAULT_PLAYER_EXPERIMENT.minutesEffect;
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;

// ───────────────────────────── segmenty ─────────────────────────────

export interface SegDef { id: string; label: string; hw: 0 | 1 | 2; isNew: boolean; observed: number }
/** Sześć planowanych segmentów (sprzęt × staż) i efekty zmierzone w teście (z tabeli specyfikacji). */
export const SEGS: readonly SegDef[] = [
  { id: 'slaby-dawni', label: 'słaby, dawni', hw: 0, isNew: false, observed: 0.3 },
  { id: 'slaby-nowi', label: 'słaby, nowi', hw: 0, isNew: true, observed: 1.4 },
  { id: 'sredni-dawni', label: 'średni, dawni', hw: 1, isNew: false, observed: 1.4 },
  { id: 'sredni-nowi', label: 'średni, nowi', hw: 1, isNew: true, observed: 2.6 },
  { id: 'mocny-dawni', label: 'mocny, dawni', hw: 2, isNew: false, observed: 2.2 },
  { id: 'mocny-nowi', label: 'mocny, nowi', hw: 2, isNew: true, observed: 3.6 },
];
export const IDX = { slabyDawni: 0, slabyNowi: 1, sredniDawni: 2, sredniNowi: 3, mocnyDawni: 4, mocnyNowi: 5 } as const;

/** Liczba graczy w grupie (A albo B) w segmencie, gdy w każdej grupie jest `total` graczy. */
export const sizeOf = (hw: number, isNew: boolean, total: number = N_GROUP): number => Math.round(total * HARDWARE_SHARES[hw] * (isNew ? NEW_SHARE : 1 - NEW_SHARE));
/** Błąd efektu: odchylenie między graczami × pierwiastek z (2 / liczba graczy w grupie). */
export const errorOf = (n: number): number => SD_PLAYERS * Math.sqrt(2 / n);
/** Prawdziwy efekt trwały w segmencie (jak w świecie graczy): 1,5 min × mnożnik sprzętu × mnożnik nowych. */
export const truthOf = (hw: number, isNew: boolean, mult: readonly number[] = MULT_HW, newMult: number = MULT_NEW): number => SUSTAINED * mult[hw] * (isNew ? newMult : 1);
/** Błędy pokazujemy z trzema miejscami, więc przedziały liczymy z błędu zaokrąglonego tak samo: pokazany rachunek zgadza się z wynikiem. */
export const r3 = (x: number): number => Math.round(x * 1000) / 1000;
export const pTwo = (z: number): number => Math.min(1, 2 * normalSf(Math.abs(z)));
/** Moc testu dwustronnego (5%) przy danym prawdziwym efekcie i błędzie. */
export const powerOf = (effect: number, se: number): number => normalSf(Z95 - effect / se) + normalSf(Z95 + effect / se);

export interface SegRow { id: string; label: string; hw: number; isNew: boolean; n: number; effect: number; se: number; lower: number; upper: number; p: number; weight: number; shrunk: number; truth: number }
export interface SegAnalysis {
  rows: SegRow[];
  overall: { n: number; effect: number; se: number; lower: number; upper: number; weightedSum: number };
  prior: { mean: number; variance: number; sd: number };
  /** Rozrzut widoczny i średni rozrzut losowy (ważone 1 / błąd²); rozrzut prawdziwy = widoczny − losowy (nie mniej niż 0). */
  visible: number;
  noise: number;
}

/** Efekty segmentów z błędami, przedziałami, p, wagami i efektami ściągniętymi (`shrinkMeans`, metoda momentów). */
export function analyzeSegments(effects: readonly number[], ns: readonly number[], truths: readonly number[], defs: readonly SegDef[] = SEGS): SegAnalysis {
  const ses = ns.map(errorOf);
  const sh = shrinkMeans(effects, ses, { method: 'moments' });
  const rows: SegRow[] = defs.map((d, i) => ({
    id: d.id, label: d.label, hw: d.hw, isNew: d.isNew, n: ns[i], effect: effects[i], se: ses[i],
    lower: effects[i] - Z95 * r3(ses[i]), upper: effects[i] + Z95 * r3(ses[i]), p: pTwo(effects[i] / ses[i]),
    weight: sh.groups[i].weight, shrunk: sh.groups[i].shrunkMean, truth: truths[i],
  }));
  const total = ns.reduce((a, b) => a + b, 0), weightedSum = effects.reduce((a, e, i) => a + e * ns[i], 0), eff = weightedSum / total, se = errorOf(total);
  const w = ses.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), sw2 = w.reduce((a, b) => a + b * b, 0);
  const fixed = w.reduce((a, x, i) => a + x * effects[i], 0) / sw, q = w.reduce((a, x, i) => a + x * (effects[i] - fixed) ** 2, 0), c = sw - sw2 / sw;
  return {
    rows, overall: { n: total, effect: eff, se, lower: eff - Z95 * r3(se), upper: eff + Z95 * r3(se), weightedSum },
    prior: { mean: sh.prior.mean, variance: sh.prior.variance, sd: sh.prior.sd }, visible: q / c, noise: (effects.length - 1) / c,
  };
}

/** Segmenty z kroków: stałe efekty, prawdziwe efekty ze świata. */
export const STEP_SIZES: readonly number[] = SEGS.map((d) => sizeOf(d.hw, d.isNew));
export const STEP: SegAnalysis = analyzeSegments(SEGS.map((d) => d.observed), STEP_SIZES, SEGS.map((d) => truthOf(d.hw, d.isNew)));

export interface Contrast { diff: number; se: number; lower: number; upper: number; z: number; p: number }
/** Różnica efektów dwóch segmentów (a − b): błąd = pierwiastek z (błąd a² + błąd b²). */
export function contrast(a: { effect: number; se: number }, b: { effect: number; se: number }): Contrast {
  const diff = a.effect - b.effect, se = r3(Math.hypot(a.se, b.se));
  return { diff, se, lower: diff - Z95 * se, upper: diff + Z95 * se, z: diff / se, p: pTwo(diff / se) };
}
export const STEP_STRONG = contrast(STEP.rows[IDX.mocnyDawni], STEP.rows[IDX.slabyDawni]);
export const STEP_NEW = contrast(STEP.rows[IDX.slabyNowi], STEP.rows[IDX.slabyDawni]);

// ───────────────────────────── przekroje po fakcie ─────────────────────────────

export const SECTIONS = 400, SE_LO = 0.7, SE_HI = 1.0, TRUE_EXCESS = 2.9, TAU_SECTIONS = 0.15, REPS = 1000;
/** Szansa „wygranej” samym przypadkiem: p < 0,05 i tylko strona „lepiej” (połowa z 5%). */
export const P_WIN = normalSf(Z95);
export const CHANCE_WINS = SECTIONS * P_WIN;
export interface Section { excess: number; se: number; truth: number }
export const zOf = (s: Section): number => s.excess / s.se;
export const isWinner = (s: Section): boolean => zOf(s) > Z95;
export const sectionP = (s: Section): number => (zOf(s) > 0 ? pTwo(zOf(s)) : 1);

/** Dwanaście „wygranych” z listy analityka (posortowane po p) i ich nazwy. */
export const WINNERS: ReadonlyArray<{ name: string; excess: number; se: number }> = [
  { name: 'Arena ulubiona × wieczór', excess: 2.9, se: 0.69 }, { name: 'Taras × rano', excess: 2.4, se: 0.85 }, { name: 'Galeria × noc', excess: 2.3, se: 0.92 },
  { name: 'Hol × sesje poniżej 10 min', excess: 1.9, se: 0.8 }, { name: 'Warsztat × niedziela', excess: 2.0, se: 0.88 }, { name: 'Tunel × popołudnie', excess: 1.9, se: 0.84 },
  { name: 'Taras × sobota', excess: 2.0, se: 0.95 }, { name: 'Galeria × sesje 30–60 min', excess: 1.8, se: 0.86 }, { name: 'Hol × wieczór', excess: 1.7, se: 0.82 },
  { name: 'Warsztat × noc', excess: 1.8, se: 0.87 }, { name: 'Tunel × poniedziałek', excess: 1.6, se: 0.78 }, { name: 'Arena ulubiona × rano', excess: 1.8, se: 0.9 },
];
export const WINNER_P: readonly number[] = WINNERS.map((w) => pTwo(w.excess / w.se));

/** Chmura z kroków: 12 wygranych z listy (prawdziwy tylko pierwszy) i 388 przekrojów bez wygranej (zero prawdy, wynik ≤ 1,96 błędu). */
export function drawCloud(rng: Rng): Section[] {
  const out: Section[] = WINNERS.map((w, i) => ({ excess: w.excess, se: w.se, truth: i === 0 ? TRUE_EXCESS : 0 }));
  while (out.length < SECTIONS) {
    const se = SE_LO + (SE_HI - SE_LO) * rng.float();
    let z = rng.normal();
    while (z > Z95) z = rng.normal();
    out.push({ excess: se * z, se, truth: 0 });
  }
  return out;
}
/** Świat z suwaków: przekrój 0 ma prawdziwą nadwyżkę `trueExcess`, pozostałe zero; wynik = prawda + błąd × z. */
export function drawSections(rng: Rng, m: number, trueExcess: number): Section[] {
  return Array.from({ length: m }, (_, i) => {
    const se = SE_LO + (SE_HI - SE_LO) * rng.float(), truth = i === 0 ? trueExcess : 0;
    return { excess: truth + se * rng.normal(), se, truth };
  });
}
/** Ten sam świat zmierzony od nowa (nowy test). */
export const remeasure = (sections: readonly Section[], rng: Rng): Section[] => sections.map((s) => ({ ...s, excess: s.truth + s.se * rng.normal() }));
/** Czy przekrój przechodzi poprawkę (strona „lepiej”; reszta ma p = 1, ale liczy się do liczby testów). */
export const passes = (sections: readonly Section[], method: AdjustMethod): boolean[] => adjustPValues(sections.map(sectionP), method, ALPHA).rejected;

/** Wiersze procedury Benjaminiego–Hochberga dla wartości p posortowanych rosnąco: próg k-tego = k × 0,05 / liczba przekrojów. */
export function bhRows(ps: readonly number[], m: number = SECTIONS): Array<{ k: number; p: number; threshold: number; pass: boolean }> {
  const rows = ps.map((p, i) => ({ k: i + 1, p, threshold: ((i + 1) * ALPHA) / m }));
  let kMax = 0;
  for (const r of rows) if (r.p <= r.threshold) kMax = r.k;
  return rows.map((r) => ({ ...r, pass: r.k <= kMax }));
}
export const BH_ROWS = bhRows(WINNER_P);

/** Ściąganie nadwyżek przekrojów do zera (średnia nadwyżek ze wszystkich przekrojów): waga = rozrzut² / (rozrzut² + błąd²). */
export const sectionWeight = (se: number, tau: number = TAU_SECTIONS): number => (tau * tau) / (tau * tau + se * se);
export const sectionShrunk = (excess: number, se: number, tau: number = TAU_SECTIONS): number => sectionWeight(se, tau) * excess;

/** Powtórzenia świata bez prawdziwych przekrojów: liczba wygranych w każdym (dwumianowy: przekroje × szansa wygranej). */
export const drawReps = (rng: Rng, reps: number = REPS, m: number = SECTIONS): number[] => Array.from({ length: reps }, () => sampleBinomial(rng, m, P_WIN));
export interface RepStats { mean: number; p10: number; p90: number; atLeast: number }
export function repStats(reps: readonly number[], k: number): RepStats {
  const sorted = sortedCopy(reps);
  return { mean: reps.reduce((a, b) => a + b, 0) / reps.length, p10: percentileSorted(sorted, 10), p90: percentileSorted(sorted, 90), atLeast: reps.filter((x) => x >= k).length / reps.length };
}
/** Rachunek dwumianowy: szansa k lub więcej wygranych z samego przypadku. */
export const chanceAtLeast = (k: number, m: number = SECTIONS): number => binomialSf(k - 1, m, P_WIN);

// ───────────────────────────── słaby sprzęt: nowi kontra dawni ─────────────────────────────

export const WEAK_OLD_N = sizeOf(0, false), WEAK_NEW_N = sizeOf(0, true);
export interface WeakPair { effects: [number, number]; ses: [number, number]; truths: [number, number] }
/** Jeden test dwóch segmentów słabego sprzętu (dawni, nowi): prawda z mnożnika nowych, wynik = prawda + błąd × z. */
export function drawWeakPair(rng: Rng, newMult: number): WeakPair {
  const truths: [number, number] = [truthOf(0, false, MULT_HW, newMult), truthOf(0, true, MULT_HW, newMult)];
  const ses: [number, number] = [errorOf(WEAK_OLD_N), errorOf(WEAK_NEW_N)];
  return { truths, ses, effects: [truths[0] + ses[0] * rng.normal(), truths[1] + ses[1] * rng.normal()] };
}
export const weakSignificant = (w: WeakPair): [boolean, boolean] => [pTwo(w.effects[0] / w.ses[0]) < ALPHA, pTwo(w.effects[1] / w.ses[1]) < ALPHA];
export const weakContrast = (w: WeakPair): Contrast => contrast({ effect: w.effects[1], se: w.ses[1] }, { effect: w.effects[0], se: w.ses[0] });
/** Szansa, że dokładnie jeden z dwóch segmentów wyjdzie istotny, gdy oba mają ten sam prawdziwy efekt (mnożnik nowych = 1). */
export function exactlyOneChance(newMult: number): number {
  const t = [truthOf(0, false, MULT_HW, newMult), truthOf(0, true, MULT_HW, newMult)], a = powerOf(t[0], errorOf(WEAK_OLD_N)), b = powerOf(t[1], errorOf(WEAK_NEW_N));
  return a * (1 - b) + (1 - a) * b;
}
export const weakPower = (newMult: number): [number, number] => [powerOf(truthOf(0, false, MULT_HW, newMult), errorOf(WEAK_OLD_N)), powerOf(truthOf(0, true, MULT_HW, newMult), errorOf(WEAK_NEW_N))];

// ───────────────────────────── piaskownica ─────────────────────────────

export interface Settings { mult: readonly [number, number, number]; newMult: number; players: number; sections: number; trueExcess: number; method: AdjustMethod }
export interface SegDraw { ns: number[]; truths: number[]; effects: number[] }
export function drawSegments(rng: Rng, s: Settings): SegDraw {
  const ns = SEGS.map((d) => sizeOf(d.hw, d.isNew, s.players)), truths = SEGS.map((d) => truthOf(d.hw, d.isNew, s.mult, s.newMult));
  return { ns, truths, effects: truths.map((t, i) => t + errorOf(ns[i]) * rng.normal()) };
}

export interface RepeatAcc { done: number; winnersNone: number; falseNone: number; winnersCorr: number; falseCorr: number; truePass: number; mseRaw: number; mseShrunk: number }
export const EMPTY_ACC: RepeatAcc = { done: 0, winnersNone: 0, falseNone: 0, winnersCorr: 0, falseCorr: 0, truePass: 0, mseRaw: 0, mseShrunk: 0 };
/** Dokłada `count` powtórzeń całego testu (6 segmentów i `sections` przekrojów) do sum w `acc`. */
export function repeatChunk(acc: RepeatAcc, count: number, rng: Rng, s: Settings): RepeatAcc {
  const out = { ...acc }, hasTrue = s.trueExcess > 0;
  for (let r = 0; r < count; r++) {
    const sec = drawSections(rng, s.sections, s.trueExcess), pass = passes(sec, s.method);
    sec.forEach((x, i) => {
      const fake = i > 0 || !hasTrue;
      if (isWinner(x)) { out.winnersNone++; if (fake) out.falseNone++; }
      if (pass[i]) { out.winnersCorr++; if (fake) out.falseCorr++; else out.truePass++; }
    });
    const d = drawSegments(rng, s), sh = shrinkMeans(d.effects, d.ns.map(errorOf), { method: 'moments' }).groups;
    d.effects.forEach((e, i) => { out.mseRaw += (e - d.truths[i]) ** 2 / d.effects.length; out.mseShrunk += (sh[i].shrunkMean - d.truths[i]) ** 2 / d.effects.length; });
    out.done++;
  }
  return out;
}
export const DEFAULT_SETTINGS: Settings = { mult: MULT_HW, newMult: MULT_NEW, players: N_GROUP, sections: SECTIONS, trueExcess: TRUE_EXCESS, method: 'bh' };
