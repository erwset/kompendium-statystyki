/**
 * Czas do zdarzenia z obserwacjami urwanymi (cenzurowanymi): ile trwa sesja, wizyta w strefie, „życie" gracza do odejścia
 * (plan: tabela 8.I, lekcje 12.6 i 12.10). Uzupełnia src/stats/htest-survival.ts (krzywa Kaplana–Meiera i log-rank są tam).
 *
 * SPIS FUNKCJI
 *   kaplanMeier(times, events, options?)          (z htest-survival) krzywa Kaplana–Meiera z przedziałami (Greenwood; log-log albo liniowe)
 *   logRankTest(tA, eA, tB, eB, alternative?)     (z htest-survival) log-rank: czy dwie krzywe przetrwania się różnią
 *   censorAtHorizon(times, events, horizon)       urwij wszystkie obserwacje w tej samej chwili (wyrównanie okna obserwacji)
 *   survivalAt(times, events, checkpoints, level?) odsetek „przetrwałych" w wybranych chwilach, z przedziałami (krzywa retencji)
 *   naiveRetention(times, events, checkpoints)    DWA złe sposoby liczenia retencji (urwani jako odeszli / urwani wyrzuceni) — do porównania
 *   survivalQuantile(times, events, q, level?)    czas, do którego odpada ułamek q, z przedziałem (Brookmeyer–Crowley); mediana dla q = 0,5
 *   medianSurvival(times, events, level?)         mediana czasu z cenzurowaniem i jej przedział
 *   restrictedMeanSurvival(times, events, horizon, level?)  średni czas „przetrwania" do horyzontu = pole pod krzywą KM
 *   nelsonAalen(times, events, level?)            skumulowany hazard (Nelsona–Aalena) z przedziałami
 *   lifeTable(times, events, edges, level?)       tablica trwania: w każdym przedziale narażeni, odejścia, urwani, szansa odejścia i hazard na jednostkę czasu
 *   compareSurvivalAt(tA, eA, tB, eB, t, level?)  różnica odsetków przetrwania w chwili t (b − a) z przedziałem i wartością p
 *
 * KONWENCJE: events[i] = 1 — zdarzenie (odejście), 0 — obserwacja urwana (wiemy tylko, że trwała co najmniej times[i]).
 * Remisy: zdarzenia przed urwaniami w tej samej chwili (jak w htest-survival i scipy). Krzywa jest schodkowa, ciągła z prawej:
 * w chwili zdarzenia odsetek już spadł.
 * ZGODNOŚĆ: survivalAt = scipy.stats.ecdf(CensoredData).sf.evaluate i .confidence_interval('log-log'); kwantyle i ich przedziały
 * liczone z tych pasm regułą Brookmeyera–Crowleya (w generate_spatial.py osobnym kodem); Nelson–Aalen, tablica trwania i pole
 * pod krzywą — scipy ich nie ma (lifelines brak): wzorce z niezależnego rachunku numpy.
 */

import { normalQuantile } from './dist';
import { rateCI } from './estimate';
import { pValueNormal } from './htest-core';
import { kaplanMeier, type KaplanMeierResult } from './htest-survival';

export { kaplanMeier, logRankTest } from './htest-survival';
export type { KaplanMeierResult, KaplanMeierRow, KaplanMeierOptions } from './htest-survival';

function checkData(times: ArrayLike<number>, events: ArrayLike<number>, where: string): void {
  if (times.length !== events.length) throw new Error(`${where}: czasy i znaczniki zdarzeń muszą mieć tę samą długość`);
  for (let i = 0; i < times.length; i++) {
    if (!(times[i] >= 0) || times[i] === Infinity) throw new Error(`${where}: czas musi być nieujemną skończoną liczbą (pozycja ${i})`);
    if (events[i] !== 0 && events[i] !== 1) throw new Error(`${where}: znacznik zdarzenia musi być 0 albo 1 (pozycja ${i})`);
  }
}

// ═════════════════════════════ wyrównanie okna obserwacji ═════════════════════════════

/**
 * Urwanie administracyjne: wszystko, co trwało dłużej niż horyzont, traktujemy jako urwane w chwili horyzontu.
 *   czas = min(czas, horyzont);  zdarzenie zostaje tylko, gdy nastąpiło nie później niż horyzont.
 * Po co: dwa buildy obserwowane przez różnie długi czas porównujemy w tym samym oknie (lekcja 12.10).
 */
export function censorAtHorizon(times: ArrayLike<number>, events: ArrayLike<number>, horizon: number): { times: Float64Array; events: Uint8Array } {
  checkData(times, events, 'censorAtHorizon');
  const n = times.length;
  const t = new Float64Array(n);
  const e = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (times[i] > horizon) {
      t[i] = horizon;
      e[i] = 0;
    } else {
      t[i] = times[i];
      e[i] = events[i];
    }
  }
  return { times: t, events: e };
}

// ═════════════════════════════ krzywa retencji ═════════════════════════════

export interface SurvivalPoint {
  time: number;
  /** Odsetek „przetrwałych" (nadal aktywnych) w tej chwili. */
  survival: number;
  lower: number;
  upper: number;
  /** Błąd standardowy (Greenwood). */
  standardError: number;
  /** Ilu jeszcze obserwujemy w tej chwili (czas ≥ t). */
  atRisk: number;
}

/** Wiersz krzywej obowiązujący w chwili t: ostatnia chwila zdarzenia ≤ t (undefined przed pierwszym zdarzeniem). */
function rowAt(km: KaplanMeierResult, t: number) {
  let found: KaplanMeierResult['rows'][number] | undefined;
  for (const r of km.rows) {
    if (r.time <= t) found = r;
    else break;
  }
  return found;
}

/**
 * Krzywa retencji odczytana w wybranych chwilach (np. dzień 1, 7, 30): odsetek z krzywej Kaplana–Meiera i przedział (log-log).
 * Przed pierwszym zdarzeniem odsetek = 1, a przedział [1, 1]. Gdy odsetek spadł do 0 — przedział [0, 0].
 */
export function survivalAt(times: ArrayLike<number>, events: ArrayLike<number>, checkpoints: ArrayLike<number>, level = 0.95): SurvivalPoint[] {
  checkData(times, events, 'survivalAt');
  const km = kaplanMeier(times, events, { level });
  const out: SurvivalPoint[] = [];
  for (let k = 0; k < checkpoints.length; k++) {
    const t = checkpoints[k];
    let atRisk = 0;
    for (let i = 0; i < times.length; i++) if (times[i] >= t) atRisk++;
    const row = rowAt(km, t);
    if (!row) out.push({ time: t, survival: 1, lower: 1, upper: 1, standardError: 0, atRisk });
    else if (row.survival === 0) out.push({ time: t, survival: 0, lower: 0, upper: 0, standardError: 0, atRisk });
    else out.push({ time: t, survival: row.survival, lower: row.lower, upper: row.upper, standardError: row.standardError, atRisk });
  }
  return out;
}

export interface NaiveRetentionPoint {
  time: number;
  /** Urwani liczeni jako ODESZLI: (czas ≥ t) / wszyscy — zaniża retencję, gdy okno obserwacji jest krótkie. */
  censoredAsLost: number;
  /** Urwani przed t WYRZUCENI: (czas ≥ t) / (czas ≥ t albo zdarzenie przed t) — zawyża albo zaniża zależnie od tego, kto zostaje. */
  censoredDropped: number;
  /** Ilu jednostek użyto w mianowniku drugiej metody. */
  keptForDropped: number;
}

/** Dwa popularne, błędne sposoby liczenia retencji przy urwanych obserwacjach — do zestawienia z Kaplanem–Meierem (lekcja 12.10). */
export function naiveRetention(times: ArrayLike<number>, events: ArrayLike<number>, checkpoints: ArrayLike<number>): NaiveRetentionPoint[] {
  checkData(times, events, 'naiveRetention');
  const n = times.length;
  const out: NaiveRetentionPoint[] = [];
  for (let k = 0; k < checkpoints.length; k++) {
    const t = checkpoints[k];
    let alive = 0;
    let kept = 0;
    for (let i = 0; i < n; i++) {
      if (times[i] >= t) {
        alive++;
        kept++;
      } else if (events[i] === 1) {
        kept++;
      }
    }
    out.push({ time: t, censoredAsLost: n > 0 ? alive / n : NaN, censoredDropped: kept > 0 ? alive / kept : NaN, keptForDropped: kept });
  }
  return out;
}

// ═════════════════════════════ kwantyle i mediana ═════════════════════════════

export interface SurvivalQuantile {
  /** Ułamek odejść (0,5 = mediana). */
  q: number;
  /** Pierwsza chwila, w której odsetek przetrwałych ≤ 1 − q (NaN, gdy krzywa tam nie schodzi). */
  time: number;
  /** Przedział (Brookmeyer–Crowley z pasm log-log): NaN — granica nieznana (krzywa/pasmo nie schodzi dość nisko). */
  lower: number;
  upper: number;
  level: number;
}

/**
 * Czas, do którego odpada ułamek q jednostek (q = 0,5 → mediana czasu sesji z cenzurowaniem):
 *   czas = pierwsza chwila, w której krzywa KM spada do 1 − q albo niżej,
 *   dolna granica = pierwsza chwila, w której DOLNE pasmo przedziału spada do 1 − q (najwcześniej, jak krzywa „mogłaby" tam zejść),
 *   górna granica = pierwsza chwila, w której GÓRNE pasmo spada do 1 − q (najpóźniej)
 * (Brookmeyer i Crowley 1982: chwile, w których wartość 1 − q mieści się w przedziale odsetka).
 * Zwykła mediana z samych czasów, z urwanymi traktowanymi jak zakończone, jest zaniżona — patrz lekcja 12.6.
 */
export function survivalQuantile(times: ArrayLike<number>, events: ArrayLike<number>, q: number, level = 0.95): SurvivalQuantile {
  checkData(times, events, 'survivalQuantile');
  if (!(q > 0 && q < 1)) throw new Error('survivalQuantile: q musi leżeć między 0 a 1');
  const target = 1 - q;
  const km = kaplanMeier(times, events, { level });
  let time = NaN;
  let lower = NaN;
  let upper = NaN;
  const eps = 1e-12;
  for (const r of km.rows) {
    const low = r.survival === 0 ? 0 : r.lower;
    const high = r.survival === 0 ? 0 : r.upper;
    if (Number.isNaN(time) && r.survival <= target + eps) time = r.time;
    if (Number.isNaN(lower) && low <= target + eps) lower = r.time;
    if (Number.isNaN(upper) && high <= target + eps) upper = r.time;
  }
  return { q, time, lower, upper, level };
}

/** Mediana czasu z cenzurowaniem = survivalQuantile(…, 0,5). */
export function medianSurvival(times: ArrayLike<number>, events: ArrayLike<number>, level = 0.95): SurvivalQuantile {
  return survivalQuantile(times, events, 0.5, level);
}

// ═════════════════════════════ pole pod krzywą ═════════════════════════════

export interface RestrictedMean {
  horizon: number;
  /** Średni czas do zdarzenia, licząc najwyżej do horyzontu = pole pod krzywą KM od 0 do horyzontu. */
  estimate: number;
  standardError: number;
  lower: number;
  upper: number;
  level: number;
}

/**
 * Ograniczona średnia przetrwania (restricted mean survival time):
 *   pole = suma po kolejnych schodkach krzywej: wysokość schodka × jego szerokość (do horyzontu).
 * Średniej bez horyzontu nie da się uczciwie policzyć, gdy najdłuższe obserwacje są urwane — horyzont to rozwiązuje.
 * Błąd (Klein i Moeschberger 4.5): wariancja = suma po chwilach zdarzeń t ≤ horyzont:
 *   (pole pod krzywą od t do horyzontu)² × zdarzenia / (narażeni × (narażeni − zdarzenia)).
 */
export function restrictedMeanSurvival(times: ArrayLike<number>, events: ArrayLike<number>, horizon: number, level = 0.95): RestrictedMean {
  checkData(times, events, 'restrictedMeanSurvival');
  if (!(horizon > 0)) throw new Error('restrictedMeanSurvival: horyzont musi być dodatni');
  if (times.length === 0) return { horizon, estimate: NaN, standardError: NaN, lower: NaN, upper: NaN, level };
  const km = kaplanMeier(times, events, { level });
  const rows = km.rows.filter((r) => r.time <= horizon);
  // schodki: od 0 do pierwszej chwili wysokość 1, potem wysokość z kolejnych wierszy
  const stepStarts = [0, ...rows.map((r) => r.time)];
  const heights = [1, ...rows.map((r) => r.survival)];
  let area = 0;
  const areaFrom = new Array<number>(stepStarts.length).fill(0); // pole od początku schodka k do horyzontu
  for (let k = stepStarts.length - 1; k >= 0; k--) {
    const end = k + 1 < stepStarts.length ? stepStarts[k + 1] : horizon;
    const piece = heights[k] * (end - stepStarts[k]);
    area += piece;
    areaFrom[k] = area;
  }
  let variance = 0;
  rows.forEach((r, i) => {
    const A = areaFrom[i + 1];
    if (r.atRisk > r.events) variance += (A * A * r.events) / (r.atRisk * (r.atRisk - r.events));
  });
  const se = Math.sqrt(variance);
  const z = normalQuantile((1 + level) / 2);
  return { horizon, estimate: area, standardError: se, lower: area - z * se, upper: area + z * se, level };
}

// ═════════════════════════════ hazard ═════════════════════════════

export interface NelsonAalenRow {
  time: number;
  atRisk: number;
  events: number;
  /** Skumulowany hazard H(t) = suma zdarzenia / narażeni. */
  cumulativeHazard: number;
  standardError: number;
  lower: number;
  upper: number;
  /** e^(−H) — inny (Fleminga–Harringtona) szacunek odsetka przetrwałych, zwykle tuż nad KM. */
  survival: number;
}

/**
 * Skumulowany hazard Nelsona–Aalena: „ile odejść przypadało dotąd na jednego narażonego".
 *   H(t) = suma po chwilach zdarzeń ≤ t: zdarzenia / narażeni,
 *   wariancja = suma zdarzenia / narażeni²,
 *   przedział na skali logarytmu: H × e^(± z × błąd / H)  (granice zawsze dodatnie).
 * Nachylenie H w czasie to hazard: stromo = w tej fazie odchodzi się szybko.
 */
export function nelsonAalen(times: ArrayLike<number>, events: ArrayLike<number>, level = 0.95): NelsonAalenRow[] {
  checkData(times, events, 'nelsonAalen');
  const z = normalQuantile((1 + level) / 2);
  const order = Array.from({ length: times.length }, (_, i) => i).sort((i, j) => times[i] - times[j]);
  const rows: NelsonAalenRow[] = [];
  let atRisk = times.length;
  let H = 0;
  let variance = 0;
  let k = 0;
  while (k < order.length) {
    const t = times[order[k]];
    let d = 0;
    let c = 0;
    while (k < order.length && times[order[k]] === t) {
      if (events[order[k]] === 1) d++;
      else c++;
      k++;
    }
    if (d > 0) {
      H += d / atRisk;
      variance += d / (atRisk * atRisk);
      const se = Math.sqrt(variance);
      rows.push({ time: t, atRisk, events: d, cumulativeHazard: H, standardError: se, lower: H * Math.exp((-z * se) / H), upper: H * Math.exp((z * se) / H), survival: Math.exp(-H) });
    }
    atRisk -= d + c;
  }
  return rows;
}

export interface LifeTableRow {
  start: number;
  end: number;
  /** Ilu weszło w przedział (czas ≥ początek). */
  atStart: number;
  events: number;
  censored: number;
  /** Narażeni efektywnie = na początku − urwani / 2 (urwani „byli" średnio przez pół przedziału). */
  effectiveAtRisk: number;
  /** Szansa odejścia w przedziale, gdy się do niego dotrwało = zdarzenia / narażeni efektywnie. */
  conditionalProbability: number;
  /** Odsetek przetrwałych na KOŃCU przedziału = iloczyn (1 − szansa odejścia) po przedziałach dotąd. */
  survivalAtEnd: number;
  /** Łączny czas spędzony w przedziale przez wszystkich (osobo-czas). */
  personTime: number;
  /** Hazard = zdarzenia / osobo-czas — odejścia na jednostkę czasu przebywania. */
  hazardRate: number;
  hazardLower: number;
  hazardUpper: number;
}

/**
 * Tablica trwania (life table, metoda aktuarialna) i hazard w przedziałach — „prosta postać" hazardu (lekcje 12.6, 12.10).
 * Przedziały [edges[k], edges[k+1]); jednostki trwające dłużej niż ostatnia granica liczą się jako przetrwałe do końca tablicy.
 *   osobo-czas w przedziale = suma po jednostkach: ile czasu każda przebyła w tym przedziale,
 *   hazard = zdarzenia / osobo-czas  (przedział: dokładny Poissona — rateCI z estimate.ts).
 */
export function lifeTable(times: ArrayLike<number>, events: ArrayLike<number>, edges: ArrayLike<number>, level = 0.95): LifeTableRow[] {
  checkData(times, events, 'lifeTable');
  if (edges.length < 2) throw new Error('lifeTable: potrzeba co najmniej dwóch granic przedziałów');
  for (let k = 1; k < edges.length; k++) if (!(edges[k] > edges[k - 1])) throw new Error('lifeTable: granice muszą rosnąć');
  const rows: LifeTableRow[] = [];
  let survival = 1;
  for (let k = 0; k + 1 < edges.length; k++) {
    const start = edges[k];
    const end = edges[k + 1];
    let atStart = 0;
    let d = 0;
    let c = 0;
    let personTime = 0;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t < start) continue;
      atStart++;
      personTime += Math.min(t, end) - start;
      if (t < end) {
        if (events[i] === 1) d++;
        else c++;
      }
    }
    const effective = atStart - c / 2;
    const qk = effective > 0 ? d / effective : NaN;
    if (!Number.isNaN(qk)) survival *= 1 - qk;
    const ci = personTime > 0 ? rateCI(d, personTime, level) : { estimate: NaN, lower: NaN, upper: NaN };
    rows.push({
      start, end, atStart, events: d, censored: c, effectiveAtRisk: effective, conditionalProbability: qk,
      survivalAtEnd: Number.isNaN(qk) ? NaN : survival, personTime, hazardRate: ci.estimate, hazardLower: ci.lower, hazardUpper: ci.upper,
    });
  }
  return rows;
}

// ═════════════════════════════ porównanie w jednej chwili ═════════════════════════════

export interface SurvivalDifference {
  time: number;
  survivalA: number;
  survivalB: number;
  /** Różnica b − a. */
  difference: number;
  standardError: number;
  lower: number;
  upper: number;
  /** Wartość p (dwustronna) dla „różnica = 0", z = różnica / błąd. */
  pValue: number;
  level: number;
}

/**
 * Różnica retencji dwóch grup w jednej chwili (np. „dzień 7: build B − build A"):
 *   różnica = KM_b(t) − KM_a(t),  błąd = pierwiastek(błąd_a² + błąd_b²)  (Greenwood, grupy niezależne),
 *   przedział = różnica ± z × błąd;  p z rozkładu normalnego.
 * Pytanie o całe krzywe (a nie jedną chwilę) — logRankTest.
 */
export function compareSurvivalAt(
  timesA: ArrayLike<number>, eventsA: ArrayLike<number>, timesB: ArrayLike<number>, eventsB: ArrayLike<number>, time: number, level = 0.95,
): SurvivalDifference {
  const [a] = survivalAt(timesA, eventsA, [time], level);
  const [b] = survivalAt(timesB, eventsB, [time], level);
  const difference = b.survival - a.survival;
  const se = Math.sqrt(a.standardError ** 2 + b.standardError ** 2);
  const z = normalQuantile((1 + level) / 2);
  return {
    time, survivalA: a.survival, survivalB: b.survival, difference, standardError: se,
    lower: difference - z * se, upper: difference + z * se, pValue: se > 0 ? pValueNormal(difference / se, 'two-sided') : NaN, level,
  };
}
