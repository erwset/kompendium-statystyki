/**
 * Katalog testów, część 8.I (czas do zdarzenia) i 8.J (wartości odstające).
 *
 * SPIS FUNKCJI
 *   kaplanMeier(times, events, options?)              krzywa Kaplana–Meiera: odsetek „przetrwałych" do chwili t przy urwanych obserwacjach
 *   logRankTest(timesA, eventsA, timesB, eventsB, alternative?)  log-rank: czy dwie krzywe przetrwania się różnią
 *   coxRegression(times, events, covariates, level?)  model Coxa: wpływ cech na ryzyko odejścia (ilorazy hazardu)
 *   grubbsTest(xs, alternative?)                      Grubbsa: czy skrajna wartość jest odstająca (wymaga normalności)
 *
 * KONWENCJE: events[i] = 1 — zdarzenie (np. gracz odszedł), 0 — obserwacja urwana (cenzurowana: wiemy tylko, że przetrwał do times[i]).
 * Remisy czasów: zdarzenia przed cenzurowaniami w tej samej chwili (standard). Model Coxa: remisy metodą Breslowa.
 * Log-rank: 'greater' = w grupie b przetrwanie DŁUŻSZE. Grubbs: 'greater' = sprawdzamy największą, 'less' = najmniejszą.
 * ZGODNOŚĆ: kaplanMeier = scipy.stats.ecdf(CensoredData(...)).sf (+ confidence_interval 'linear' / 'log-log');
 * logRankTest(a, b) = scipy.stats.logrank(a, b) (ta sama miara i te same strony: 'greater' = przetrwanie w b lepsze).
 * coxRegression i grubbsTest — lifelines/outliers brak: wzorce z niezależnego rachunku w numpy/scipy (generate_htest.py).
 */

import { chi2Sf, normalQuantile, tSf } from './dist';
import { median } from './describe';
import { emptyResult, invertMatrix, makeResult, meanAndVariance, pValueNormal, step, toArray, checkAlternative, type Alternative, type TestResult } from './htest-core';

function checkSurvival(times: ArrayLike<number>, events: ArrayLike<number>, where: string): void {
  if (times.length !== events.length) throw new Error(`${where}: czasy i znaczniki zdarzeń muszą mieć tę samą długość`);
  toArray(times, where);
  for (let i = 0; i < events.length; i++) if (events[i] !== 0 && events[i] !== 1) throw new Error(`${where}: znacznik zdarzenia musi być 0 albo 1`);
}

export interface KaplanMeierRow {
  time: number;
  atRisk: number;
  events: number;
  censored: number;
  survival: number;
  standardError: number;
  lower: number;
  upper: number;
}

export interface KaplanMeierResult {
  /** Wiersz na każdą chwilę ze zdarzeniem. */
  rows: KaplanMeierRow[];
  /** Mediana przetrwania: pierwsza chwila, w której odsetek ≤ 0,5 (NaN, gdy krzywa nie spada do 0,5). */
  medianSurvival: number;
  /** Odsetek przetrwałych w dowolnej chwili t (schodek z prawej strony ciągły). */
  survivalAt: (t: number) => number;
  level: number;
  steps: ReturnType<typeof step>[];
  warnings: string[];
}

export interface KaplanMeierOptions {
  level?: number;
  /** 'log-log' (domyślnie: granice zawsze w [0, 1]) albo 'linear'. */
  ciMethod?: 'log-log' | 'linear';
}

/**
 * Krzywa Kaplana–Meiera:
 *   w każdej chwili ze zdarzeniem: narażeni = ci, którzy dotrwali do tej chwili (także urwani później),
 *   szansa przetrwania tej chwili = 1 − zdarzenia / narażeni,
 *   odsetek przetrwałych = iloczyn tych szans po wszystkich dotychczasowych chwilach.
 * Urwana obserwacja nie jest odejściem — tylko znika z narażonych po swojej chwili.
 * Błąd (Greenwood): odsetek × pierwiastek(suma zdarzenia / (narażeni × (narażeni − zdarzenia))).
 */
export function kaplanMeier(times: ArrayLike<number>, events: ArrayLike<number>, options: KaplanMeierOptions = {}): KaplanMeierResult {
  checkSurvival(times, events, 'kaplanMeier');
  const level = options.level ?? 0.95;
  const method = options.ciMethod ?? 'log-log';
  const z = normalQuantile((1 + level) / 2);
  const order = Array.from({ length: times.length }, (_, i) => i).sort((i, j) => times[i] - times[j]);
  const rows: KaplanMeierRow[] = [];
  let atRisk = times.length;
  let survival = 1;
  let greenwood = 0;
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
      survival *= 1 - d / atRisk;
      greenwood += atRisk > d ? d / (atRisk * (atRisk - d)) : Infinity;
      const se = survival * Math.sqrt(greenwood);
      let lower: number;
      let upper: number;
      if (method === 'linear') {
        lower = Math.max(0, survival - z * se);
        upper = Math.min(1, survival + z * se);
      } else if (survival > 0 && survival < 1) {
        const theta = Math.log(-Math.log(survival));
        const seTheta = Math.sqrt(greenwood) / Math.abs(Math.log(survival));
        lower = Math.exp(-Math.exp(theta + z * seTheta));
        upper = Math.exp(-Math.exp(theta - z * seTheta));
      } else {
        lower = NaN;
        upper = NaN;
      }
      rows.push({ time: t, atRisk, events: d, censored: c, survival, standardError: se, lower, upper });
    } // chwila z samymi cenzurowaniami nie tworzy wiersza — tylko zmniejsza liczbę narażonych
    atRisk -= d + c;
  }
  const medianRow = rows.find((r) => r.survival <= 0.5);
  const survivalAt = (t: number) => {
    let s = 1;
    for (const r of rows) if (r.time <= t) s = r.survival;
    return s;
  };
  const censoredTotal = Array.from(events).filter((e) => e === 0).length;
  return {
    rows, medianSurvival: medianRow ? medianRow.time : NaN, survivalAt, level,
    steps: [step('n', 'jednostki', times.length), step('censored', 'obserwacje urwane', censoredTotal), step('eventTimes', 'chwile ze zdarzeniem', rows.length)],
    warnings: censoredTotal > times.length / 2 ? ['Ponad połowa obserwacji urwana — ogon krzywej jest bardzo niepewny.'] : [],
  };
}

/**
 * Test log-rank: czy krzywe przetrwania a i b się różnią?
 *   w każdej chwili ze zdarzeniem: oczekiwane odejścia w a = wszystkie odejścia × narażeni w a / narażeni razem,
 *   wariancja = odejścia × (nA/n) × (nB/n) × (n − odejścia) / (n − 1),
 *   z = (zaobserwowane w a − oczekiwane w a, zsumowane) / pierwiastek(suma wariancji).
 * z > 0: w a odchodzi więcej, niż „powinno" — b przetrwa dłużej ('greater').
 */
export function logRankTest(timesA: ArrayLike<number>, eventsA: ArrayLike<number>, timesB: ArrayLike<number>, eventsB: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'logRankTest');
  checkSurvival(timesA, eventsA, 'logRankTest');
  checkSurvival(timesB, eventsB, 'logRankTest');
  if (timesA.length === 0 || timesB.length === 0) return emptyResult('logrank', 'log-rank', 'z', 'Każda grupa potrzebuje co najmniej 1 jednostki.', alternative);
  const eventTimes = [...new Set([...Array.from(timesA).filter((_, i) => eventsA[i] === 1), ...Array.from(timesB).filter((_, i) => eventsB[i] === 1)])].sort((x, y) => x - y);
  let observedA = 0;
  let expectedA = 0;
  let variance = 0;
  const table: { time: number; atRiskA: number; atRiskB: number; eventsA: number; eventsB: number; expectedA: number }[] = [];
  for (const t of eventTimes) {
    let nA = 0;
    let nB = 0;
    let dA = 0;
    let dB = 0;
    for (let i = 0; i < timesA.length; i++) {
      if (timesA[i] >= t) nA++;
      if (timesA[i] === t && eventsA[i] === 1) dA++;
    }
    for (let i = 0; i < timesB.length; i++) {
      if (timesB[i] >= t) nB++;
      if (timesB[i] === t && eventsB[i] === 1) dB++;
    }
    const n = nA + nB;
    const d = dA + dB;
    const e = (d * nA) / n;
    observedA += dA;
    expectedA += e;
    if (n > 1) variance += (d * (nA / n) * (nB / n) * (n - d)) / (n - 1);
    table.push({ time: t, atRiskA: nA, atRiskB: nB, eventsA: dA, eventsB: dB, expectedA: e });
  }
  const z = (observedA - expectedA) / Math.sqrt(variance);
  return makeResult({
    test: 'logrank', name: 'log-rank', statistic: z, statisticName: 'z', pValue: variance > 0 ? pValueNormal(z, alternative) : NaN, alternative, method: 'asymptotic',
    effects: [{ key: 'observedOverExpected', name: 'odejścia w a: zaobserwowane / oczekiwane', value: observedA / expectedA }],
    steps: [step('observedA', 'zaobserwowane odejścia w a', observedA), step('expectedA', 'oczekiwane odejścia w a', expectedA, 'suma: odejścia × narażeni w a / narażeni'),
      step('variance', 'wariancja', variance), step('z', 'z', z, '(zaobserwowane − oczekiwane) / pierwiastek(wariancja)'), step('chi2', 'chi² (= z²)', z * z)],
    details: { table },
  });
}

export interface CoxResult {
  coefficients: number[];
  standardErrors: number[];
  hazardRatios: number[];
  lower: number[];
  upper: number[];
  z: number[];
  pValues: number[];
  logLikelihood: number;
  /** Test ilorazu wiarygodności: model kontra brak cech. */
  likelihoodRatio: { statistic: number; df: number; pValue: number };
  iterations: number;
  level: number;
  warnings: string[];
}

/**
 * Model proporcjonalnych hazardów Coxa (remisy: Breslow) — idea i odczyt:
 *   ryzyko odejścia jednostki w chwili t = ryzyko bazowe(t) × e^(β₁·cecha₁ + β₂·cecha₂ + …),
 *   iloraz hazardu e^β = ile razy rośnie ryzyko, gdy cecha rośnie o 1 (reszta bez zmian).
 * β szukamy metodą Newtona, maksymalizując wiarygodność częściową:
 *   suma po chwilach ze zdarzeniem [suma β·x odchodzących − odejścia × ln(suma e^(β·x) narażonych)].
 */
export function coxRegression(times: ArrayLike<number>, events: ArrayLike<number>, covariates: readonly ArrayLike<number>[], level = 0.95): CoxResult {
  checkSurvival(times, events, 'coxRegression');
  const n = times.length;
  if (covariates.length !== n) throw new Error('coxRegression: potrzeba wiersza cech dla każdej jednostki');
  const p = n > 0 ? covariates[0].length : 0;
  const X = covariates.map((r) => Array.from(r));
  const eventTimes = [...new Set(Array.from(times).filter((_, i) => events[i] === 1))].sort((a, b) => a - b);
  const evaluate = (beta: number[]) => {
    let ll = 0;
    const grad = new Array<number>(p).fill(0);
    const info = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const eta = X.map((x) => x.reduce((acc, v, j) => acc + v * beta[j], 0));
    for (const t of eventTimes) {
      let s0 = 0;
      const s1 = new Array<number>(p).fill(0);
      const s2 = Array.from({ length: p }, () => new Array<number>(p).fill(0));
      let d = 0;
      const sumX = new Array<number>(p).fill(0);
      let sumEta = 0;
      for (let i = 0; i < n; i++) {
        if (times[i] >= t) {
          const w = Math.exp(eta[i]);
          s0 += w;
          for (let a = 0; a < p; a++) {
            s1[a] += w * X[i][a];
            for (let b = 0; b < p; b++) s2[a][b] += w * X[i][a] * X[i][b];
          }
        }
        if (times[i] === t && events[i] === 1) {
          d++;
          sumEta += eta[i];
          for (let a = 0; a < p; a++) sumX[a] += X[i][a];
        }
      }
      ll += sumEta - d * Math.log(s0);
      for (let a = 0; a < p; a++) {
        grad[a] += sumX[a] - (d * s1[a]) / s0;
        for (let b = 0; b < p; b++) info[a][b] += d * (s2[a][b] / s0 - (s1[a] * s1[b]) / (s0 * s0));
      }
    }
    return { ll, grad, info };
  };
  let beta = new Array<number>(p).fill(0);
  const ll0 = evaluate(beta).ll;
  let current = evaluate(beta);
  let iterations = 0;
  const warnings: string[] = [];
  for (; iterations < 50; iterations++) {
    const inv = invertMatrix(current.info);
    if (!inv) {
      warnings.push('Macierz informacji osobliwa — cechy współliniowe albo za mało zdarzeń.');
      break;
    }
    let stepVec = inv.map((row) => row.reduce((acc, v, j) => acc + v * current.grad[j], 0));
    let next = beta.map((b, j) => b + stepVec[j]);
    let candidate = evaluate(next);
    // połowienie kroku, gdy wiarygodność spadła
    for (let h = 0; h < 30 && candidate.ll < current.ll - 1e-12; h++) {
      stepVec = stepVec.map((s) => s / 2);
      next = beta.map((b, j) => b + stepVec[j]);
      candidate = evaluate(next);
    }
    const change = Math.max(...stepVec.map(Math.abs));
    beta = next;
    current = candidate;
    if (change < 1e-10) break;
  }
  if (beta.some((b) => Math.abs(b) > 20)) warnings.push('Bardzo duży współczynnik — możliwe całkowite rozdzielenie (cecha idealnie przewiduje zdarzenie).');
  const inv = invertMatrix(current.info) ?? current.info.map((r) => r.map(() => NaN));
  const se = beta.map((_, j) => Math.sqrt(inv[j][j]));
  const zq = normalQuantile((1 + level) / 2);
  const zs = beta.map((b, j) => b / se[j]);
  const lr = 2 * (current.ll - ll0);
  return {
    coefficients: beta, standardErrors: se, hazardRatios: beta.map(Math.exp), lower: beta.map((b, j) => Math.exp(b - zq * se[j])),
    upper: beta.map((b, j) => Math.exp(b + zq * se[j])), z: zs, pValues: zs.map((z) => pValueNormal(z, 'two-sided')), logLikelihood: current.ll,
    likelihoodRatio: { statistic: lr, df: p, pValue: chi2Sf(lr, p) }, iterations, level, warnings,
  };
}

/**
 * Test Grubbsa (jedna wartość odstająca, dane normalne):
 *   G = największe |wartość − średnia| / odchylenie  (albo tylko maksimum / minimum dla testu jednostronnego),
 *   t = pierwiastek(n(n − 2)G² / ((n − 1)² − nG²)),  wartość p = n × szansa(t o n − 2 stopniach > t)  (× 2 dwustronnie), obcięte do 1.
 * W telemetrii (ciężkie ogony) zwykle lepsze są odporne reguły z lekcji 1.6 (mediana, MAD).
 */
export function grubbsTest(xs: ArrayLike<number>, alternative: Alternative = 'two-sided'): TestResult {
  checkAlternative(alternative, 'grubbsTest');
  const x = toArray(xs, 'grubbsTest');
  const n = x.length;
  if (n < 3) return emptyResult('grubbs', 'Grubbsa', 'G', 'Potrzeba co najmniej 3 wartości.', alternative);
  const { mean, variance } = meanAndVariance(x);
  const s = Math.sqrt(variance);
  if (!(s > 0)) return emptyResult('grubbs', 'Grubbsa', 'G', 'Wszystkie wartości równe.', alternative);
  let index = 0;
  let best = -Infinity;
  for (let i = 0; i < n; i++) {
    const dev = alternative === 'greater' ? x[i] - mean : alternative === 'less' ? mean - x[i] : Math.abs(x[i] - mean);
    if (dev > best) {
      best = dev;
      index = i;
    }
  }
  const G = best / s;
  const inner = (n * (n - 2) * G * G) / ((n - 1) ** 2 - n * G * G);
  const t = inner > 0 ? Math.sqrt(inner) : 0;
  const oneSided = G >= (n - 1) / Math.sqrt(n) ? 0 : Math.min(1, n * tSf(t, n - 2));
  const pValue = alternative === 'two-sided' ? Math.min(1, 2 * oneSided) : G <= 0 ? 1 : oneSided;
  return makeResult({
    test: 'grubbs', name: 'Grubbsa', statistic: G, statisticName: 'G', df: n - 2, pValue, alternative, method: 'approximation',
    effects: [{ key: 'robustZ', name: 'odległość od mediany w odchyleniach', value: (x[index] - median(x)) / s }],
    warnings: ['Test wymaga danych normalnych i wykrywa tylko JEDNĄ wartość odstającą; przy kilku skrajnych wartościach maskują się nawzajem.'],
    steps: [step('mean', 'średnia', mean), step('sd', 'odchylenie', s), step('suspect', 'podejrzana wartość', x[index]), step('index', 'jej pozycja', index),
      step('G', 'G', G, '|podejrzana − średnia| / odchylenie'), step('t', 't', t, 'pierwiastek(n(n − 2)G² / ((n − 1)² − nG²))')],
    details: { index, value: x[index] },
  });
}
