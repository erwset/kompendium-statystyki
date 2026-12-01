/**
 * Lekcja 7.12 — czyste obliczenia, bez sceny i tekstów.
 *
 * Kroki są stałe: rachunek „z dzwonu” (miara testowa = różnica / błąd standardowy różnicy, jak w 7.3–7.7)
 * na prawdzie świata Areny (`beforeAfterTruth`: średnia 20,05 ms, odchylenie sesji 3,88 ms).
 * Żywe: sprawdzenie predykcji z kroku 4 (1 000 badań przy 40 + 40 sesjach), piaskownica i pokazy pułapek.
 * Symulacja na agregatach: średnia grupy losowana wprost z dzwonu o odchyleniu (odchylenie / √liczba sesji).
 */
import { normalQuantile, normalSf } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { beforeAfterTruth } from '../../world';

export const STEP_ORDER = ['naiwny', 'margines', 'nie-gorzej', 'ile-danych', 'tost', 'cztery', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export const STREAM_CHECK = 1;
export const STREAM_SIM = 2;
export const DEFAULT_SEED_712 = 2;

export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export const BUILD_NEW = '1.6';
const ARENA = beforeAfterTruth();
/** Średni czas klatki w Arenie (ms) i odchylenie czasu klatki sesji (ms), dwa miejsca: 20,05 i 3,88. */
export const MEAN_MS = r2(ARENA.meanBefore);
export const SD = r2(ARENA.sdBefore);
/** Wymaganie produktu: FPS nie gorszy o więcej niż 1%. */
export const FPS_DROP = 0.01;
/** Dokładny wzrost czasu klatki przy spadku FPS o 1%: 1 / 0,99 − 1 = 1,01%. */
export const EXACT_RISE = 1 / (1 - FPS_DROP) - 1;
/** Margines w czasie klatki: 0,01 × 20,05 = 0,20 ms. */
export const MARGIN = r2(FPS_DROP * MEAN_MS);
export const ALPHA = 0.05;
/** Mnożniki z dzwonu (trzy miejsca): 1,645 (5% w jednym ogonie), 1,96, 0,842 (moc 80%), 1,282 (moc 90%). */
export const Z90 = r3(normalQuantile(0.95));
export const Z95 = r3(normalQuantile(0.975));
export const Z_POW80 = r3(normalQuantile(0.8));
export const Z_POW90 = r3(normalQuantile(0.9));
/** Ok. 210 sesji Areny dziennie na każdą stronę (spec. 7.12). */
export const PER_DAY = 210;

/** Błąd standardowy różnicy z pokazanego odchylenia, trzy miejsca: 3,88 × √(2 / 40) = 0,868. */
export const seOf = (n: number, sd: number = SD): number => r3(sd * Math.sqrt(2 / n));
export const seExact = (n: number, sd: number = SD): number => sd * Math.sqrt(2 / n);

export interface Study { id: string; n: number; diff: number }
/** Raport naiwny: 40 + 40 sesji, +0,3 ms. */
export const NAIVE: Study = { id: 'N', n: 40, diff: 0.3 };
/** Cztery wyniki kroku 6; A to badanie z kroku 5. */
export const SCENARIOS: readonly Study[] = [
  { id: 'A', n: 5000, diff: 0.05 },
  { id: 'B', n: 5000, diff: 0.12 },
  { id: 'C', n: 5000, diff: 0.25 },
  { id: 'D', n: 50000, diff: 0.1 },
];
export const STUDY = SCENARIOS[0];
export const scenarioOf = (v: unknown): Study => SCENARIOS.find((s) => s.id === v) ?? STUDY;

export interface Analysis {
  diff: number; se: number; margin: number;
  hw90: number; hw95: number; lo90: number; hi90: number; lo95: number; hi95: number;
  /** Miara i p testu „pogorszenie ≥ margines” (sceptyk 1). */
  zWorse: number; pWorse: number;
  /** Miara i p testu „poprawa ≥ margines” (sceptyk 2). */
  zBetter: number; pBetter: number;
  /** Zwykły test różnicy (dwustronny). */
  zTwo: number; pTwo: number;
  different: boolean; nonInferior: boolean; equivalent: boolean;
}

/**
 * Przedziały z pokazanych liczb (połowa szerokości = mnożnik × błąd standardowy, dwa miejsca), decyzje
 * z pokazanych końców; p z miar policzonych z pokazanych liczb.
 */
export function analyze(diff: number, se: number, margin: number = MARGIN): Analysis {
  const hw90 = r2(Z90 * se), hw95 = r2(Z95 * se);
  const lo90 = r2(diff - hw90), hi90 = r2(diff + hw90), lo95 = r2(diff - hw95), hi95 = r2(diff + hw95);
  const zWorse = (margin - diff) / se, zBetter = (diff + margin) / se, zTwo = diff / se;
  return {
    diff, se, margin, hw90, hw95, lo90, hi90, lo95, hi95,
    zWorse, pWorse: normalSf(zWorse), zBetter, pBetter: normalSf(zBetter), zTwo, pTwo: 2 * normalSf(Math.abs(zTwo)),
    different: lo95 > 0 || hi95 < 0, nonInferior: hi90 < margin, equivalent: lo90 > -margin && hi90 < margin,
  };
}
export const analyzeStudy = (s: Study): Analysis => analyze(s.diff, seOf(s.n));

export type Verdict = 'rownowazne' | 'rozne-i-rownowazne' | 'gorzej' | 'lepiej' | 'nierozstrzygniete';
/** Werdykt z tabeli 2 × 2: czy różne (zero poza 95%) × czy równoważne (90% w marginesie). */
export function verdictOf(a: Analysis): Verdict {
  if (a.equivalent) return a.different ? 'rozne-i-rownowazne' : 'rownowazne';
  if (a.different) return a.lo95 > 0 ? 'gorzej' : 'lepiej';
  return 'nierozstrzygniete';
}

/** Szansa, że „nie gorzej niż” wykaże bezpieczeństwo: szansa dzwonu poniżej ((margines − prawda) / błąd − 1,645). */
export const powerNonInf = (truth: number, se: number, margin: number): number => normalCdf((margin - truth) / se - Z90);
/** To samo dla równoważności (oba testy naraz); nigdy poniżej zera. */
export const powerEquiv = (truth: number, se: number, margin: number): number =>
  Math.max(0, normalCdf((margin - truth) / se - Z90) + normalCdf((margin + truth) / se - Z90) - 1);
/** Moc zwykłego testu różnicy (dwustronnie, 1,96). */
export const powerTwo = (truth: number, se: number): number => normalCdf(truth / se - Z95) + normalCdf(-truth / se - Z95);

/** Liczebność na grupę: 2 × (1,645 + mnożnik mocy)² × odchylenie² / margines² (dokładnie i w górę do całości). */
export const sampleSizeExact = (zPow: number, sd: number, margin: number): number => (2 * (Z90 + zPow) ** 2 * sd ** 2) / margin ** 2;
export const sampleSize = (zPow: number, sd: number, margin: number): number => Math.ceil(sampleSizeExact(zPow, sd, margin) - 1e-9);
export const N_NONINF = sampleSize(Z_POW80, SD, MARGIN);
export const N_EQUIV = sampleSize(Z_POW90, SD, MARGIN);

/** Jedno badanie na agregatach: średnie grup z dzwonów o odchyleniu (odchylenie / √n); zwraca różnicę po − przed. */
export function drawDiff(rng: Rng, truth: number, n: number, sd: number): number {
  const sdMean = sd / Math.sqrt(n);
  const before = rng.normal(MEAN_MS, sdMean);
  const after = rng.normal(MEAN_MS + truth, sdMean);
  return after - before;
}

/** Krok 4: ile z `count` badań przy 40 + 40 sesjach (prawda 0) wykazuje „nie gorzej niż”. */
export const CHECK_COUNT = 1000;
export function checkNaivePower(rng: Rng, count: number = CHECK_COUNT): number {
  const se = seOf(NAIVE.n);
  let hits = 0;
  for (let i = 0; i < count; i++) if (analyze(drawDiff(rng, 0, NAIVE.n, SD), se).nonInferior) hits++;
  return hits;
}

/** Galeria (zadanie 1): średnia i odchylenie z prawdy świata, jedno miejsce: 13,8 ms i 3,0 ms. */
const GALLERY = beforeAfterTruth({ zone: 'galeria' });
export const G_MEAN = Math.round(GALLERY.meanBefore * 10) / 10;
export const G_SD = Math.round(GALLERY.sdBefore * 10) / 10;
export const G_DROP = 0.02;
export const G_MARGIN = r2(G_DROP * G_MEAN);
export const G_N = 3000;
export const G_DIFF = 0.1;
export const G_SE = r3(G_SD * Math.sqrt(2 / G_N));
export const G_A = analyze(G_DIFF, G_SE, G_MARGIN);
