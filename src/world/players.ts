/**
 * GRACZE STACJI — populacja graczy dla części 14 planu („Uzupełnienia analityka"): segmentacja, metryki z mnóstwem zer,
 * kohorty, odejścia, mecze wieloosobowe, eksperymenty A/B, prognozy obciążenia i archiwum testów do metaanalizy.
 *
 * CO JEST PRAWDĄ W TYM ŚWIECIE (wszystko w DEFAULT_PLAYER_POPULATION i PLAYER_TYPES; lekcja może nadpisać)
 *
 * Typy graczy (ukryte — dane ich nie pokazują, segmentacja ma je odkryć):
 *   wojownik 30% (dużo Areny), odkrywca 25% (dużo teleportów), towarzyski 20% (najdłuższe sesje), niedzielny 25% (mało wszystkiego).
 *   Każdy gracz ma trzy cechy: minuty w Arenie na sesję, teleporty na sesję, długość sesji (min) =
 *   średnia typu × e^(rozrzut × z − rozrzut² / 2)  (średnia cechy w typie = średnia typu).
 * Sprzęt: 25% słaby, 45% średni, 30% mocny (jak w całej Stacji).
 * Kohorty: dzień instalacji z rytmem tygodnia (w weekend więcej instalacji); dzień 0 = poniedziałek.
 *   Szansa, że gracz jest aktywny w dniu `wiek` po instalacji (wiek ≥ 1):
 *     szansa = dzień1 × mnożnik typu × wiek^(−wykładnik) × mnożnik kohorty × mnożnik kalendarza  (obcięta do 1),
 *   w dniu instalacji gracz jest aktywny zawsze. „Zła kohorta" (kampania z przypadkowymi graczami) ma mnożnik < 1,
 *   a „dzień awarii" serwera obniża aktywność WSZYSTKICH tego dnia (efekt kalendarza, przekątna tabeli kohort).
 * Zakupy: gracz jest płacący z szansą zależną od typu i sprzętu; płacący w każdym aktywnym dniu kupuje z szansą buyChance,
 *   kwota = e^(średnia log typu + rozrzut log × z) — długi ogon. Większość graczy ma 0.
 * Odejście (do modeli predykcyjnych): szansa odejścia W NASTĘPNYM MIESIĄCU (po końcu danych) z modelu logistycznego
 *   logit = b0 + b1 × (sesja − 30) + b2 × (Arena − 10) + b3 × (teleporty − 8) + b4 × [słaby sprzęt] + b5 × [płacący];
 *   b3 = 0: teleporty NIE wpływają na odejście (cecha-wabik dla regularyzacji i ważności cech).
 * Eksperyment A/B: przydział przez skrót identyfikatora (assignByHash z solą), start w dniu startDay. Pierwszy kontakt =
 *   pierwszy aktywny dzień ≥ startDay. Minuty gry w aktywnym dniu = długość sesji gracza × szum (średnio 1) + efekt, gdzie
 *     efekt(dzień ekspozycji) = (trwały + nowość × 0,5^(dzień / półokres)) × mnożnik sprzętu × [mnożnik nowych, gdy staż < 14 dni],
 *   po pierwszym kontakcie gracz z wariantu B jest też trochę częściej aktywny (activityLift), a awaria w aktywnym dniu
 *   ma szansę zależną od sprzętu × crashMultiplier (1 = zmiana nie psuje stabilności). `trueEffect` w każdym wierszu = prawda.
 * Mecze (efekty sieciowe): dwie drużyny; wynik gracza = 10 × umiejętność + poziom meczu + efekt bezpośredni × [ma zmianę]
 *   + efekt przelewający się × (udział przeciwników ze zmianą) + szum. Jednostka losowania: gracz, drużyna, mecz albo serwer.
 *
 * SPIS FUNKCJI
 *   PLAYER_TYPES, DEFAULT_PLAYER_POPULATION, DEFAULT_PLAYER_EXPERIMENT, DEFAULT_CHURN_MODEL — prawda świata
 *   drawPlayerPopulation(config, rng)   — gracze (cechy, typ, sprzęt, instalacja, płacący, szansa i fakt odejścia, wariant),
 *                                         wiersze aktywności (gracz, dzień, przychód) i wiersze eksperymentu (dzień ekspozycji,
 *                                         minuty, awaria, prawdziwy efekt) + podsumowanie eksperymentu na gracza (CUPED)
 *   churnProbability(model, features)   — prawdziwa szansa odejścia z modelu logistycznego
 *   experimentEffectTruth(exp, day, hardware, isNew) — prawdziwy efekt zmiany w danym dniu ekspozycji i segmencie
 *   cohortRetentionTruth(config)        — oczekiwana retencja [kohorta][wiek] (bez eksperymentu), NaN = przyszłość
 *   playerPopulationTruth(config)       — udziały typów, średnie cech, szanse płacenia, oczekiwany przychód z aktywnego dnia
 *   dailyActivePlayers(population)      — liczba aktywnych graczy w każdym dniu (szereg do prognoz)
 *   drawMultiplayerMatches(population, config, rng) — mecze dwóch drużyn z przydziałem zmiany według jednostki losowania
 *   drawServerLoad(config, rng)         — dzienne sesje na serwer (trend + tydzień + szum) i wieczorne tempa napływu (kolejki)
 *   drawTestArchive(config, rng)        — archiwum przeszłych testów A/B: efekty i błędy, z prawdziwym efektem każdego testu
 *
 * ZASADY: czyste funkcje (ustawienia, Rng) → dane; cała losowość z przekazanego Rng; to samo ziarno → te same dane.
 * Części świata dostają osobne generatory przez rng.fork() (cechy, aktywność, płatności, odejścia), więc zmiana jednej
 * części (np. liczby dni) nie przestawia cech graczy.
 */
import { samplePoisson } from '../stats/dist';
import { assignByHash } from '../stats/experiments';
import type { Rng } from '../stats/rng';
import { HARDWARE_SHARES, WEEKLY_RHYTHM, type PerHardware } from './defaults';
import { checkChance, checkCount, checkNonNegative, cumulative, normalizeShares, pickCategory } from './util';

// ═══════════════════════════════ prawda świata ═══════════════════════════════

export type PlayerTypeId = 'wojownik' | 'odkrywca' | 'towarzyski' | 'niedzielny';

export interface PlayerTypeSpec {
  id: PlayerTypeId;
  name: string;
  english: string;
  /** Średnie cech w typie. */
  arenaMinutes: number;
  teleports: number;
  sessionMinutes: number;
  /** Mnożnik szansy aktywności (retencji). */
  retentionFactor: number;
  /** Szansa bycia płacącym (przed mnożnikiem sprzętu). */
  payerChance: number;
  /** Kwota zakupu: e^(spendLogMean + spendLogSd × z). */
  spendLogMean: number;
  spendLogSd: number;
  /** Umiejętność w meczach (średnia typu). */
  skill: number;
}

export const PLAYER_TYPES: PlayerTypeSpec[] = [
  { id: 'wojownik', name: 'wojownik', english: 'fighter', arenaMinutes: 22, teleports: 3, sessionMinutes: 30, retentionFactor: 1.0, payerChance: 0.06, spendLogMean: Math.log(8), spendLogSd: 1.1, skill: 1.0 },
  { id: 'odkrywca', name: 'odkrywca', english: 'explorer', arenaMinutes: 4, teleports: 16, sessionMinutes: 38, retentionFactor: 1.1, payerChance: 0.04, spendLogMean: Math.log(5), spendLogSd: 1.0, skill: 0.2 },
  { id: 'towarzyski', name: 'towarzyski', english: 'socializer', arenaMinutes: 7, teleports: 5, sessionMinutes: 48, retentionFactor: 1.2, payerChance: 0.1, spendLogMean: Math.log(6), spendLogSd: 1.2, skill: 0.4 },
  { id: 'niedzielny', name: 'niedzielny', english: 'casual', arenaMinutes: 3, teleports: 2, sessionMinutes: 11, retentionFactor: 0.6, payerChance: 0.02, spendLogMean: Math.log(4), spendLogSd: 0.9, skill: -0.3 },
];

export interface ChurnModel {
  intercept: number;
  /** Na minutę sesji ponad 30. */
  sessionMinutes: number;
  /** Na minutę Areny ponad 10. */
  arenaMinutes: number;
  /** Na teleport ponad 8 (domyślnie 0 — cecha bez wpływu). */
  teleports: number;
  weakHardware: number;
  payer: number;
}

export const DEFAULT_CHURN_MODEL: ChurnModel = { intercept: -0.9, sessionMinutes: -0.04, arenaMinutes: -0.03, teleports: 0, weakHardware: 0.7, payer: -1.0 };

export interface PlayerExperimentConfig {
  /** Sól skrótu — każdy eksperyment ma własną. */
  salt: number;
  /** Udział wariantu B. */
  treatShare: number;
  /** Dzień kalendarza startu eksperymentu. */
  startDay: number;
  /** Trwały efekt na minuty gry w aktywnym dniu. */
  minutesEffect: number;
  /** Dodatek nowości w dniu pierwszego kontaktu (słabnie o połowę co noveltyHalfLife dni). */
  noveltyEffect: number;
  noveltyHalfLife: number;
  /** Mnożnik efektu w segmentach sprzętu [słaby, średni, mocny]. */
  hardwareMultiplier: PerHardware;
  /** Dodatkowy mnożnik efektu dla graczy, którzy w dniu pierwszego kontaktu mają staż < 14 dni. */
  newPlayerMultiplier: number;
  /** Względny wzrost szansy aktywności w wariancie B po pierwszym kontakcie (0,03 = +3%). */
  activityLift: number;
  /** Szansa awarii w aktywnym dniu według sprzętu. */
  crashChance: PerHardware;
  /** Mnożnik szansy awarii w wariancie B (1 = bez szkody). */
  crashMultiplier: number;
  /** Rozrzut dziennych minut wokół długości sesji gracza (na skali logarytmu). */
  dailyLogSd: number;
}

export const DEFAULT_PLAYER_EXPERIMENT: PlayerExperimentConfig = {
  salt: 1418, treatShare: 0.5, startDay: 42, minutesEffect: 1.5, noveltyEffect: 4, noveltyHalfLife: 3,
  hardwareMultiplier: [0.3, 1, 1.4], newPlayerMultiplier: 1.5, activityLift: 0.03,
  crashChance: [0.06, 0.03, 0.015], crashMultiplier: 1, dailyLogSd: 0.4,
};

export interface PlayerPopulationConfig {
  players: number;
  /** Długość historii w dniach (dzień 0 = poniedziałek). */
  days: number;
  typeShares: number[];
  hardwareShares: PerHardware;
  /** Rozrzut cech wokół średniej typu (na skali logarytmu). */
  featureLogSd: number;
  /** Rozrzut umiejętności wokół średniej typu. */
  skillSd: number;
  retentionDay1: number;
  retentionDecay: number;
  /** Zła kohorta: instalacje w dniach start…start + długość − 1 mają mnożnik retencji. */
  badCohortStart: number;
  badCohortLength: number;
  badCohortFactor: number;
  /** Dzień awarii serwera (−1 = brak) i mnożnik aktywności tego dnia. */
  outageDay: number;
  outageFactor: number;
  /** Mnożnik szansy płacenia według sprzętu. */
  payerHardwareFactor: PerHardware;
  /** Szansa zakupu w aktywnym dniu płacącego. */
  buyChance: number;
  churnModel: ChurnModel;
  experiment: PlayerExperimentConfig;
  /** Pierwszy numer identyfikatora gracza (id = firstId + numer). */
  firstId: number;
}

export const DEFAULT_PLAYER_POPULATION: PlayerPopulationConfig = {
  players: 2000, days: 70, typeShares: [0.3, 0.25, 0.2, 0.25], hardwareShares: [...HARDWARE_SHARES] as PerHardware,
  featureLogSd: 0.3, skillSd: 0.5, retentionDay1: 0.5, retentionDecay: 0.45,
  badCohortStart: 21, badCohortLength: 7, badCohortFactor: 0.6, outageDay: 35, outageFactor: 0.4,
  payerHardwareFactor: [0.6, 1, 1.5], buyChance: 0.15, churnModel: DEFAULT_CHURN_MODEL, experiment: DEFAULT_PLAYER_EXPERIMENT, firstId: 1000,
};

function mergeConfig(config: Partial<PlayerPopulationConfig>): PlayerPopulationConfig {
  return {
    ...DEFAULT_PLAYER_POPULATION, ...config,
    churnModel: { ...DEFAULT_CHURN_MODEL, ...(config.churnModel ?? {}) },
    experiment: { ...DEFAULT_PLAYER_EXPERIMENT, ...(config.experiment ?? {}) },
  };
}

function checkConfig(c: PlayerPopulationConfig): void {
  checkCount('liczba graczy', c.players);
  checkCount('liczba dni', c.days);
  if (c.days < 1) throw new Error('Stacja: liczba dni musi być ≥ 1');
  if (c.typeShares.length !== PLAYER_TYPES.length) throw new Error(`Stacja: udziałów typów musi być ${PLAYER_TYPES.length}`);
  checkNonNegative('rozrzut cech', c.featureLogSd);
  checkNonNegative('rozrzut umiejętności', c.skillSd);
  checkChance('retencja dnia 1', c.retentionDay1);
  checkNonNegative('wykładnik retencji', c.retentionDecay);
  checkNonNegative('mnożnik złej kohorty', c.badCohortFactor);
  checkNonNegative('mnożnik dnia awarii', c.outageFactor);
  checkChance('szansa zakupu', c.buyChance);
  const e = c.experiment;
  checkChance('udział wariantu B', e.treatShare);
  checkCount('dzień startu eksperymentu', e.startDay);
  if (!(e.noveltyHalfLife > 0)) throw new Error('Stacja: półokres nowości musi być dodatni');
  for (const p of e.crashChance) checkChance('szansa awarii', p);
  checkNonNegative('mnożnik awarii', e.crashMultiplier);
  checkNonNegative('rozrzut dziennych minut', e.dailyLogSd);
}

/** Krzywa S: szansa = 1 / (1 + e^(−logit)). */
function logistic(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

/** Prawdziwa szansa odejścia gracza z modelu logistycznego (wzór w nagłówku modułu). */
export function churnProbability(model: ChurnModel, f: { sessionMinutes: number; arenaMinutes: number; teleports: number; hardware: number; payer: boolean | number }): number {
  const logit = model.intercept
    + model.sessionMinutes * (f.sessionMinutes - 30)
    + model.arenaMinutes * (f.arenaMinutes - 10)
    + model.teleports * (f.teleports - 8)
    + model.weakHardware * (f.hardware === 0 ? 1 : 0)
    + model.payer * (f.payer ? 1 : 0);
  return logistic(logit);
}

/**
 * Prawdziwy efekt zmiany na minuty gry w aktywnym dniu:
 *   efekt = (trwały + nowość × 0,5^(dzień ekspozycji / półokres)) × mnożnik sprzętu × (nowy gracz ? mnożnik nowych : 1).
 */
export function experimentEffectTruth(exp: PlayerExperimentConfig, exposureDay: number, hardware: number, isNew: boolean): number {
  const base = exp.minutesEffect + exp.noveltyEffect * Math.pow(0.5, exposureDay / exp.noveltyHalfLife);
  return base * exp.hardwareMultiplier[hardware] * (isNew ? exp.newPlayerMultiplier : 1);
}

function inBadCohort(c: PlayerPopulationConfig, installDay: number): boolean {
  return installDay >= c.badCohortStart && installDay < c.badCohortStart + c.badCohortLength;
}

/** Szansa aktywności bez eksperymentu: dzień1 × typ × wiek^(−wykładnik) × kohorta × kalendarz (wiek ≥ 1), obcięta do 1. */
function activityChance(c: PlayerPopulationConfig, type: number, installDay: number, day: number): number {
  const age = day - installDay;
  if (age <= 0) return age === 0 ? 1 : 0;
  let p = c.retentionDay1 * PLAYER_TYPES[type].retentionFactor * Math.pow(age, -c.retentionDecay);
  if (inBadCohort(c, installDay)) p *= c.badCohortFactor;
  if (day === c.outageDay) p *= c.outageFactor;
  return Math.min(1, p);
}

// ═══════════════════════════════ populacja ═══════════════════════════════

export interface PlayerPopulation {
  config: PlayerPopulationConfig;
  n: number;
  id: Uint32Array;
  /** Ukryty typ gracza (numer w PLAYER_TYPES) — PRAWDA do sprawdzania segmentacji. */
  type: Uint8Array;
  hardware: Uint8Array;
  installDay: Uint16Array;
  arenaMinutes: Float64Array;
  teleports: Float64Array;
  sessionMinutes: Float64Array;
  /** Umiejętność w meczach (prawda). */
  skill: Float64Array;
  payer: Uint8Array;
  /** Suma zakupów w całej historii (większość 0). */
  revenue: Float64Array;
  /** Liczba aktywnych dni. */
  activeDays: Uint16Array;
  /** Prawdziwa szansa odejścia w następnym miesiącu i wylosowany fakt odejścia. */
  churnProbability: Float64Array;
  churned: Uint8Array;
  /** Wariant eksperymentu z przydziału przez skrót (0 = A, 1 = B) — także dla graczy, którzy nie trafili na test. */
  variant: Uint8Array;
  /** Wiersze aktywności: gracz (numer), dzień kalendarza, przychód tego dnia. */
  activity: { player: Uint32Array; day: Uint16Array; revenue: Float64Array };
  /** Wiersze eksperymentu: aktywne dni od pierwszego kontaktu. */
  experiment: {
    player: Uint32Array; day: Uint16Array; exposureDay: Uint16Array; variant: Uint8Array;
    minutes: Float64Array; crashed: Uint8Array;
    /** Prawdziwy efekt w tym wierszu (o ile zmieniłyby się minuty, gdyby gracz miał wariant B). */
    trueEffect: Float64Array;
  };
  /** Podsumowanie eksperymentu na gracza (NaN / 0, gdy gracz nie trafił na test). */
  perPlayer: {
    exposed: Uint8Array;
    firstExposureDay: Int32Array;
    /** Staż w dniu pierwszego kontaktu < 14 dni. */
    isNew: Uint8Array;
    /** Średnie minuty w aktywnych dniach testu (metryka główna) i przed testem (do CUPED; NaN bez aktywności przed). */
    minutesDuring: Float64Array;
    minutesBefore: Float64Array;
    /** Odsetek aktywnych dni testu z awarią (metryka zabezpieczająca). */
    crashShare: Float64Array;
    /** Czy gracz był aktywny co najmniej 7 dni po pierwszym kontakcie (metryka 0/1). */
    retained7: Uint8Array;
  };
}

/**
 * Losuje populację graczy z aktywnością, zakupami, odejściami i eksperymentem (wzory w nagłówku modułu).
 * Strumienie: rng.fork() kolejno dla cech, aktywności (z eksperymentem), zakupów i odejść.
 */
export function drawPlayerPopulation(config: Partial<PlayerPopulationConfig>, rng: Rng): PlayerPopulation {
  const c = mergeConfig(config);
  checkConfig(c);
  const rFeatures = rng.fork();
  const rActivity = rng.fork();
  const rPurchases = rng.fork();
  const rChurn = rng.fork();
  const n = c.players;
  const typeCum = cumulative(normalizeShares('udziały typów', c.typeShares));
  const hwCum = cumulative(normalizeShares('udziały sprzętu', c.hardwareShares));
  const dayWeights = Array.from({ length: c.days }, (_, d) => WEEKLY_RHYTHM[d % 7]);
  const dayCum = cumulative(normalizeShares('rytm instalacji', dayWeights));
  const id = new Uint32Array(n), type = new Uint8Array(n), hardware = new Uint8Array(n), installDay = new Uint16Array(n);
  const arenaMinutes = new Float64Array(n), teleports = new Float64Array(n), sessionMinutes = new Float64Array(n), skill = new Float64Array(n);
  const s = c.featureLogSd;
  const meanFix = -(s * s) / 2; // e^(s z − s²/2) ma średnią 1
  // cechy: typ, sprzęt, dzień instalacji, trzy cechy, umiejętność (w tej kolejności dla każdego gracza)
  for (let i = 0; i < n; i++) {
    id[i] = c.firstId + i;
    const t = pickCategory(rFeatures.float(), typeCum);
    type[i] = t;
    hardware[i] = pickCategory(rFeatures.float(), hwCum);
    installDay[i] = pickCategory(rFeatures.float(), dayCum);
    const spec = PLAYER_TYPES[t];
    arenaMinutes[i] = spec.arenaMinutes * Math.exp(s * rFeatures.normal() + meanFix);
    teleports[i] = spec.teleports * Math.exp(s * rFeatures.normal() + meanFix);
    sessionMinutes[i] = spec.sessionMinutes * Math.exp(s * rFeatures.normal() + meanFix);
    skill[i] = spec.skill + c.skillSd * rFeatures.normal();
  }
  // płacący i odejścia (zależą tylko od cech)
  const payer = new Uint8Array(n);
  const churnP = new Float64Array(n), churned = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.min(1, PLAYER_TYPES[type[i]].payerChance * c.payerHardwareFactor[hardware[i]]);
    payer[i] = rPurchases.float() < p ? 1 : 0;
  }
  for (let i = 0; i < n; i++) {
    churnP[i] = churnProbability(c.churnModel, { sessionMinutes: sessionMinutes[i], arenaMinutes: arenaMinutes[i], teleports: teleports[i], hardware: hardware[i], payer: payer[i] });
    churned[i] = rChurn.float() < churnP[i] ? 1 : 0;
  }
  // wariant z przydziału przez skrót
  const e = c.experiment;
  const variant = assignByHash(id, [1 - e.treatShare, e.treatShare], e.salt);
  // aktywność dzień po dniu; kolejność losowań w aktywnym dniu: [czy aktywny], [w teście: szum minut, awaria], [płacący: zakup, kwota]
  const actPlayer: number[] = [], actDay: number[] = [], actRevenue: number[] = [];
  const exPlayer: number[] = [], exDay: number[] = [], exExposure: number[] = [], exVariant: number[] = [], exMinutes: number[] = [], exCrash: number[] = [], exTrue: number[] = [];
  const revenue = new Float64Array(n), activeDays = new Uint16Array(n);
  const exposed = new Uint8Array(n), firstExposureDay = new Int32Array(n).fill(-1), isNew = new Uint8Array(n);
  const minutesDuring = new Float64Array(n).fill(NaN), minutesBefore = new Float64Array(n).fill(NaN), crashShare = new Float64Array(n).fill(NaN);
  const retained7 = new Uint8Array(n);
  const dSd = e.dailyLogSd;
  const dFix = -(dSd * dSd) / 2;
  for (let i = 0; i < n; i++) {
    const spec = PLAYER_TYPES[type[i]];
    let sumBefore = 0, nBefore = 0, sumDuring = 0, nDuring = 0, crashes = 0;
    for (let day = installDay[i]; day < c.days; day++) {
      let p = activityChance(c, type[i], installDay[i], day);
      const afterFirst = exposed[i] === 1 && day > firstExposureDay[i];
      if (afterFirst && variant[i] === 1) p = Math.min(1, p * (1 + e.activityLift));
      if (!(rActivity.float() < p)) continue;
      activeDays[i]++;
      const dailyMinutes = sessionMinutes[i] * Math.exp(dSd * rActivity.normal() + dFix);
      if (day >= e.startDay) {
        if (!exposed[i]) {
          exposed[i] = 1;
          firstExposureDay[i] = day;
          isNew[i] = day - installDay[i] < 14 ? 1 : 0;
        }
        const exposureDay = day - firstExposureDay[i];
        const effect = experimentEffectTruth(e, exposureDay, hardware[i], isNew[i] === 1);
        const minutes = dailyMinutes + (variant[i] === 1 ? effect : 0);
        const crashP = Math.min(1, e.crashChance[hardware[i]] * (variant[i] === 1 ? e.crashMultiplier : 1));
        const crashed = rActivity.float() < crashP ? 1 : 0;
        exPlayer.push(i); exDay.push(day); exExposure.push(exposureDay); exVariant.push(variant[i]);
        exMinutes.push(minutes); exCrash.push(crashed); exTrue.push(effect);
        sumDuring += minutes; nDuring++; crashes += crashed;
        if (exposureDay >= 7) retained7[i] = 1;
      } else {
        sumBefore += dailyMinutes;
        nBefore++;
      }
      let dayRevenue = 0;
      if (payer[i] && rPurchases.float() < c.buyChance) dayRevenue = Math.exp(spec.spendLogMean + spec.spendLogSd * rPurchases.normal());
      revenue[i] += dayRevenue;
      actPlayer.push(i); actDay.push(day); actRevenue.push(dayRevenue);
    }
    if (nBefore > 0) minutesBefore[i] = sumBefore / nBefore;
    if (nDuring > 0) {
      minutesDuring[i] = sumDuring / nDuring;
      crashShare[i] = crashes / nDuring;
    }
  }
  return {
    config: c, n, id, type, hardware, installDay, arenaMinutes, teleports, sessionMinutes, skill, payer, revenue, activeDays,
    churnProbability: churnP, churned, variant,
    activity: { player: Uint32Array.from(actPlayer), day: Uint16Array.from(actDay), revenue: Float64Array.from(actRevenue) },
    experiment: {
      player: Uint32Array.from(exPlayer), day: Uint16Array.from(exDay), exposureDay: Uint16Array.from(exExposure), variant: Uint8Array.from(exVariant),
      minutes: Float64Array.from(exMinutes), crashed: Uint8Array.from(exCrash), trueEffect: Float64Array.from(exTrue),
    },
    perPlayer: { exposed, firstExposureDay, isNew, minutesDuring, minutesBefore, crashShare, retained7 },
  };
}

/**
 * Oczekiwana retencja [dzień instalacji][wiek] bez eksperymentu (średnia po typach ważona udziałami):
 *   wiek 0 → 1, dalej średnia szansa aktywności. Komórki „w przyszłości" (instalacja + wiek ≥ liczba dni) = NaN.
 * Ten sam kształt co shrink.cohortTable(...).retention przy cohortDays = 0…dni − 1.
 */
export function cohortRetentionTruth(config: Partial<PlayerPopulationConfig> = {}): number[][] {
  const c = mergeConfig(config);
  checkConfig(c);
  const shares = normalizeShares('udziały typów', c.typeShares);
  const rows: number[][] = [];
  for (let install = 0; install < c.days; install++) {
    const row: number[] = [];
    for (let age = 0; age < c.days; age++) {
      const day = install + age;
      if (day >= c.days) { row.push(NaN); continue; }
      let p = 0;
      for (let t = 0; t < PLAYER_TYPES.length; t++) p += shares[t] * activityChance(c, t, install, day);
      row.push(p);
    }
    rows.push(row);
  }
  return rows;
}

export interface PlayerPopulationTruth {
  typeShares: number[];
  /** Średnie cech w każdym typie i w całej populacji. */
  typeMeans: { arenaMinutes: number; teleports: number; sessionMinutes: number }[];
  overallMeans: { arenaMinutes: number; teleports: number; sessionMinutes: number };
  /** Szansa bycia płacącym: [typ][sprzęt] i w całej populacji. */
  payerChance: number[][];
  overallPayerChance: number;
  /** Średnia kwota jednego zakupu w typie = e^(średnia log + rozrzut² / 2). */
  meanPurchase: number[];
  /** Oczekiwany przychód z jednego aktywnego dnia płacącego = szansa zakupu × średnia kwota. */
  revenuePerPayerDay: number[];
  churnModel: ChurnModel;
  experiment: PlayerExperimentConfig;
}

/** Prawda o populacji policzona z samych ustawień (bez losowania). */
export function playerPopulationTruth(config: Partial<PlayerPopulationConfig> = {}): PlayerPopulationTruth {
  const c = mergeConfig(config);
  checkConfig(c);
  const typeShares = normalizeShares('udziały typów', c.typeShares);
  const hwShares = normalizeShares('udziały sprzętu', c.hardwareShares);
  const typeMeans = PLAYER_TYPES.map((t) => ({ arenaMinutes: t.arenaMinutes, teleports: t.teleports, sessionMinutes: t.sessionMinutes }));
  const overall = { arenaMinutes: 0, teleports: 0, sessionMinutes: 0 };
  PLAYER_TYPES.forEach((t, i) => {
    overall.arenaMinutes += typeShares[i] * t.arenaMinutes;
    overall.teleports += typeShares[i] * t.teleports;
    overall.sessionMinutes += typeShares[i] * t.sessionMinutes;
  });
  const payerChance = PLAYER_TYPES.map((t) => c.payerHardwareFactor.map((f) => Math.min(1, t.payerChance * f)));
  let overallPayerChance = 0;
  for (let t = 0; t < PLAYER_TYPES.length; t++) for (let h = 0; h < 3; h++) overallPayerChance += typeShares[t] * hwShares[h] * payerChance[t][h];
  const meanPurchase = PLAYER_TYPES.map((t) => Math.exp(t.spendLogMean + (t.spendLogSd * t.spendLogSd) / 2));
  return {
    typeShares, typeMeans, overallMeans: overall, payerChance, overallPayerChance, meanPurchase,
    revenuePerPayerDay: meanPurchase.map((m) => c.buyChance * m), churnModel: c.churnModel, experiment: c.experiment,
  };
}

/** Liczba aktywnych graczy w każdym dniu kalendarza (DAU) — szereg do prognoz i do kontroli dnia awarii. */
export function dailyActivePlayers(population: PlayerPopulation): Float64Array {
  const out = new Float64Array(population.config.days);
  for (let i = 0; i < population.activity.day.length; i++) out[population.activity.day[i]]++;
  return out;
}

// ═══════════════════════════════ mecze wieloosobowe ═══════════════════════════════

export type MatchRandomizationUnit = 'player' | 'team' | 'match' | 'server';

export interface MatchesConfig {
  matches: number;
  teamSize: number;
  servers: number;
  unit: MatchRandomizationUnit;
  salt: number;
  treatShare: number;
  directEffect: number;
  spilloverEffect: number;
  /** Rozrzut poziomu meczu (mapa, pora) i szumu pojedynczego gracza. */
  matchSd: number;
  noiseSd: number;
}

export const DEFAULT_MATCHES: MatchesConfig = {
  matches: 400, teamSize: 4, servers: 12, unit: 'player', salt: 1410, treatShare: 0.5, directEffect: 2, spilloverEffect: -1.5, matchSd: 3, noiseSd: 5,
};

export interface MultiplayerMatches {
  config: MatchesConfig;
  /** Jeden wiersz = gracz w meczu. */
  match: Uint32Array;
  team: Uint8Array;
  /** Numer gracza w populacji. */
  player: Uint32Array;
  server: Uint16Array;
  treated: Uint8Array;
  /** Udział przeciwników ze zmianą. */
  opponentTreatedShare: Float64Array;
  score: Float64Array;
  /** Prawda: efekt bezpośredni, przelewający się i całkowity (wszyscy ze zmianą kontra nikt). */
  truth: { direct: number; spillover: number; total: number };
}

/**
 * Mecze dwóch drużyn (lekcja 14.10). Skład: gracze z populacji po kolei z losowej permutacji (cyklicznie, gdy brakuje);
 * serwer meczu = losowy. Przydział zmiany przez skrót identyfikatora wybranej jednostki (assignByHash z solą):
 *   'player' — id gracza, 'team' — numer drużyny w meczu (2 × mecz + drużyna), 'match' — numer meczu, 'server' — numer serwera.
 * Wynik = 10 × umiejętność + poziom meczu + bezpośredni × [ma zmianę] + przelewający się × udział przeciwników ze zmianą + szum.
 * Kolejność losowań: permutacja graczy, potem dla każdego meczu: serwer, poziom meczu, szum każdego gracza.
 */
export function drawMultiplayerMatches(population: PlayerPopulation, config: Partial<MatchesConfig>, rng: Rng): MultiplayerMatches {
  const c: MatchesConfig = { ...DEFAULT_MATCHES, ...config };
  checkCount('liczba meczów', c.matches);
  if (!Number.isInteger(c.teamSize) || c.teamSize < 1) throw new Error('Stacja: drużyna co najmniej 1-osobowa');
  if (!Number.isInteger(c.servers) || c.servers < 1 || c.servers > 65535) throw new Error('Stacja: liczba serwerów 1…65535');
  checkChance('udział zmiany', c.treatShare);
  if (population.n < 1) throw new Error('Stacja: pusta populacja');
  const perMatch = 2 * c.teamSize;
  const rows = c.matches * perMatch;
  const order = rng.shuffle(Array.from({ length: population.n }, (_, i) => i));
  const match = new Uint32Array(rows), team = new Uint8Array(rows), player = new Uint32Array(rows), server = new Uint16Array(rows);
  const levels = new Float64Array(c.matches), noise = new Float64Array(rows);
  for (let m = 0; m < c.matches; m++) {
    const srv = rng.int(0, c.servers - 1);
    levels[m] = c.matchSd * rng.normal();
    for (let j = 0; j < perMatch; j++) {
      const r = m * perMatch + j;
      match[r] = m;
      team[r] = j < c.teamSize ? 0 : 1;
      player[r] = order[r % population.n];
      server[r] = srv;
      noise[r] = c.noiseSd * rng.normal();
    }
  }
  const keys: number[] = new Array(rows);
  for (let r = 0; r < rows; r++) {
    keys[r] = c.unit === 'player' ? population.id[player[r]] : c.unit === 'team' ? 2 * match[r] + team[r] : c.unit === 'match' ? match[r] : server[r];
  }
  const treated = assignByHash(keys, [1 - c.treatShare, c.treatShare], c.salt);
  const opponentTreatedShare = new Float64Array(rows);
  const score = new Float64Array(rows);
  for (let m = 0; m < c.matches; m++) {
    const inTeam = [0, 0];
    for (let j = 0; j < perMatch; j++) inTeam[j < c.teamSize ? 0 : 1] += treated[m * perMatch + j];
    for (let j = 0; j < perMatch; j++) {
      const r = m * perMatch + j;
      opponentTreatedShare[r] = inTeam[1 - team[r]] / c.teamSize;
      score[r] = 10 * population.skill[player[r]] + levels[m] + c.directEffect * treated[r] + c.spilloverEffect * opponentTreatedShare[r] + noise[r];
    }
  }
  return {
    config: c, match, team, player, server, treated, opponentTreatedShare, score,
    truth: { direct: c.directEffect, spillover: c.spilloverEffect, total: c.directEffect + c.spilloverEffect },
  };
}

// ═══════════════════════════════ obciążenie serwerów ═══════════════════════════════

export interface ServerLoadConfig {
  servers: number;
  days: number;
  /** Średnia liczba sesji dziennie na serwer w dniu 0 i przyrost na dzień (trend). */
  baseSessions: number;
  trendPerDay: number;
  /** Mnożnik dnia tygodnia (pn…nd). */
  weekly: number[];
  /** Względny rozrzut poziomu serwerów (serwer ma stały mnożnik e^(rozrzut × z − rozrzut²/2)). */
  serverSpread: number;
  /** Godziny wieczornego szczytu (do temp napływu kolejki) i średnie tempo napływu w szczycie (graczy na minutę, cała Stacja). */
  peakHours: number[];
  peakArrivalPerMinute: number;
  /** Względny rozrzut tempa szczytu między dniami. */
  peakSpread: number;
}

export const DEFAULT_SERVER_LOAD: ServerLoadConfig = {
  servers: 6, days: 140, baseSessions: 400, trendPerDay: 1.2, weekly: [...WEEKLY_RHYTHM], serverSpread: 0.25,
  peakHours: [19, 20, 21, 22], peakArrivalPerMinute: 30, peakSpread: 0.15,
};

export interface ServerLoad {
  config: ServerLoadConfig;
  /** Sesje [serwer][dzień] (liczby całkowite z Poissona). */
  sessions: Float64Array[];
  /** Suma po serwerach w każdym dniu. */
  total: Float64Array;
  /** Prawdziwa średnia [serwer][dzień] (do porównania z prognozą). */
  expected: Float64Array[];
  serverFactor: Float64Array;
  /** Tempa napływu (graczy na minutę) w każdej godzinie szczytu każdego dnia: [dzień × liczba godzin szczytu]. */
  peakArrivalRates: Float64Array;
  /** Prawdziwy rozkład tempa szczytu: mediana i percentyl 95 (logarytmiczno-normalny). */
  peakTruth: { mean: number; p95: number };
}

/**
 * Dzienne sesje na serwer do prognozowania (14.22–14.23) i tempa napływu w szczycie do planowania (14.24).
 * Średnia sesji = (baza + trend × dzień) × mnożnik dnia tygodnia × mnożnik serwera; obserwacja ~ Poisson(średnia)
 * (dist.samplePoisson). Tempo szczytu w godzinie = średnie tempo × e^(rozrzut × z − rozrzut²/2).
 * Kolejność losowań: mnożniki serwerów, sesje (serwer po serwerze, dzień po dniu), tempa szczytu (dzień po dniu, godzina po godzinie).
 */
export function drawServerLoad(config: Partial<ServerLoadConfig>, rng: Rng): ServerLoad {
  const c: ServerLoadConfig = { ...DEFAULT_SERVER_LOAD, ...config };
  checkCount('liczba serwerów', c.servers);
  checkCount('liczba dni', c.days);
  if (c.weekly.length !== 7) throw new Error('Stacja: rytm tygodnia musi mieć 7 liczb');
  checkNonNegative('rozrzut serwerów', c.serverSpread);
  checkNonNegative('rozrzut szczytu', c.peakSpread);
  const serverFactor = new Float64Array(c.servers);
  for (let s = 0; s < c.servers; s++) serverFactor[s] = Math.exp(c.serverSpread * rng.normal() - (c.serverSpread * c.serverSpread) / 2);
  const sessions: Float64Array[] = [], expected: Float64Array[] = [];
  const total = new Float64Array(c.days);
  for (let s = 0; s < c.servers; s++) {
    const obs = new Float64Array(c.days), exp = new Float64Array(c.days);
    for (let d = 0; d < c.days; d++) {
      exp[d] = Math.max(0, (c.baseSessions + c.trendPerDay * d) * c.weekly[d % 7] * serverFactor[s]);
      obs[d] = samplePoisson(rng, exp[d]);
      total[d] += obs[d];
    }
    sessions.push(obs);
    expected.push(exp);
  }
  const hours = c.peakHours.length;
  const peakArrivalRates = new Float64Array(c.days * hours);
  const ps = c.peakSpread;
  for (let d = 0; d < c.days; d++) for (let h = 0; h < hours; h++) peakArrivalRates[d * hours + h] = c.peakArrivalPerMinute * Math.exp(ps * rng.normal() - (ps * ps) / 2);
  return {
    config: c, sessions, total, expected, serverFactor, peakArrivalRates,
    peakTruth: { mean: c.peakArrivalPerMinute, p95: c.peakArrivalPerMinute * Math.exp(1.6448536269514722 * ps - (ps * ps) / 2) },
  };
}

// ═══════════════════════════════ archiwum testów (metaanaliza) ═══════════════════════════════

export interface TestArchiveConfig {
  tests: number;
  /** Średni prawdziwy efekt i rozrzut prawdziwych efektów między testami (τ; 0 = efekt stały). */
  meanEffect: number;
  tau: number;
  /** Odchylenie metryki u gracza i zakres liczby graczy na grupę. */
  sd: number;
  minPerGroup: number;
  maxPerGroup: number;
}

export const DEFAULT_TEST_ARCHIVE: TestArchiveConfig = { tests: 6, meanEffect: 0.8, tau: 0.4, sd: 12, minPerGroup: 300, maxPerGroup: 3000 };

export interface TestArchive {
  config: TestArchiveConfig;
  labels: string[];
  perGroup: Uint32Array;
  /** Prawdziwy efekt każdego testu (prawda) i zaobserwowany efekt z błędem standardowym. */
  trueEffects: Float64Array;
  effects: Float64Array;
  standardErrors: Float64Array;
}

/**
 * Archiwum przeszłych testów A/B tej samej zmiany na różnych buildach (lekcja 14.25).
 * Prawdziwy efekt testu = średni efekt + τ × z;  błąd = odchylenie × pierwiastek z (2 / n);  wynik = prawdziwy + błąd × z.
 * Kolejność losowań na test: liczba graczy, prawdziwy efekt, szum.
 */
export function drawTestArchive(config: Partial<TestArchiveConfig>, rng: Rng): TestArchive {
  const c: TestArchiveConfig = { ...DEFAULT_TEST_ARCHIVE, ...config };
  checkCount('liczba testów', c.tests);
  checkNonNegative('τ', c.tau);
  if (!(c.sd > 0)) throw new Error('Stacja: odchylenie musi być dodatnie');
  if (!(Number.isInteger(c.minPerGroup) && Number.isInteger(c.maxPerGroup) && c.minPerGroup >= 2 && c.maxPerGroup >= c.minPerGroup)) {
    throw new Error('Stacja: liczebności grup całkowite, 2 ≤ min ≤ max');
  }
  const perGroup = new Uint32Array(c.tests), trueEffects = new Float64Array(c.tests), effects = new Float64Array(c.tests), standardErrors = new Float64Array(c.tests);
  const labels: string[] = [];
  for (let i = 0; i < c.tests; i++) {
    perGroup[i] = rng.int(c.minPerGroup, c.maxPerGroup);
    trueEffects[i] = c.meanEffect + c.tau * rng.normal();
    standardErrors[i] = c.sd * Math.sqrt(2 / perGroup[i]);
    effects[i] = trueEffects[i] + standardErrors[i] * rng.normal();
    labels.push(`build 1.${i + 1}`);
  }
  return { config: c, labels, perGroup, trueEffects, effects, standardErrors };
}

