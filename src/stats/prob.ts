/**
 * Rachunek prawdopodobieństwa dla lekcji 2.1, 2.4, 2.7 i ich zadań:
 * rozkład dwumianowy, „co najmniej raz", wzór Bayesa (na szansach i na klockach),
 * prawdopodobieństwo warunkowe z tabeli 2×2, błąd standardowy częstości, rozkład normalny.
 *
 * Każda funkcja ma w komentarzu „wzór słowny". Szanse podajemy jako ułamki 0…1 (nie procenty).
 * Zgodność ze scipy sprawdza tests/stats/prob.test.ts (wartości wzorcowe w tests/fixtures/prob.json).
 */

function checkProbability(p: number, name: string): void {
  if (!(p >= 0 && p <= 1)) throw new Error(`${name}: szansa musi być z zakresu 0…1, dostałem ${p}`);
}

function checkCount(n: number, name: string): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name}: liczba prób musi być całkowita i nieujemna, dostałem ${n}`);
}

// ───────────────────────────── liczenie możliwości ─────────────────────────────

/**
 * Na ile sposobów można wybrać k elementów z n, gdy kolejność nie ma znaczenia (symbol Newtona, „n po k").
 * Wzór słowny: sposoby = n × (n−1) × … (k czynników) / (1 × 2 × … × k).
 * Liczymy na przemian mnożąc i dzieląc, żeby liczby pośrednie nie urosły bez potrzeby.
 * Przykład: podział 12 sesji na 6 „przed" i 6 „po" → choose(12, 6) = 924 podziały.
 * Wynik jest dokładny, dopóki mieści się w 2^53 (ok. 9 × 10^15); większe są przybliżone.
 */
export function choose(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0) throw new Error(`choose: złe argumenty n=${n}, k=${k}`);
  if (k < 0 || k > n) return 0;
  const m = Math.min(k, n - k); // wybór k elementów to to samo, co wskazanie n−k pominiętych
  let result = 1;
  for (let i = 1; i <= m; i++) result = (result * (n - m + i)) / i;
  return Math.round(result);
}

/** Logarytm naturalny z `choose(n, k)` — do rachunków, w których sama liczba sposobów byłaby za duża. */
function logChoose(n: number, k: number): number {
  const m = Math.min(k, n - k);
  let total = 0;
  for (let i = 1; i <= m; i++) total += Math.log((n - m + i) / i);
  return total;
}

// ───────────────────────────── rozkład dwumianowy ─────────────────────────────

/**
 * Rozkład dwumianowy (binomial): szansa, że w n niezależnych próbach zdarzenie o szansie p
 * wystąpi DOKŁADNIE k razy.
 * Wzór słowny:
 *   szansa = liczba sposobów wyboru k prób z n × p do potęgi k × (1 − p) do potęgi (n − k).
 * („które próby się udały" × „szansa, że te się udały" × „szansa, że pozostałe nie").
 * Liczymy na logarytmach: dla dużych n liczba sposobów jest ogromna, a potęgi maleńkie —
 * osobno nie zmieściłyby się w liczbie, razem dają zwykły ułamek.
 */
export function binomialExactly(k: number, n: number, p: number): number {
  checkCount(n, 'binomialExactly');
  checkProbability(p, 'binomialExactly');
  if (!Number.isInteger(k) || k < 0 || k > n) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(logChoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p));
}

/**
 * Szansa, że liczba wystąpień zmieści się w przedziale od…do (oba końce włącznie).
 * Wzór słowny: szansa = szansa dokładnie `od` + szansa dokładnie `od+1` + … + szansa dokładnie `do`.
 *
 * Jak liczymy stabilnie: zaczynamy od najbardziej prawdopodobnego wyniku w przedziale i dokładamy
 * sąsiednie, coraz mniejsze składniki. Każdy następny powstaje z poprzedniego przez pomnożenie:
 *   szansa (k+1) = szansa (k) × (n − k) / (k + 1) × p / (1 − p).
 * Nigdy nie liczymy „1 minus drugi ogon" — przy bardzo małych szansach zgubiłoby to wszystkie cyfry.
 */
export function binomialBetween(from: number, to: number, n: number, p: number): number {
  checkCount(n, 'binomialBetween');
  checkProbability(p, 'binomialBetween');
  const lo = Math.max(0, Math.ceil(from));
  const hi = Math.min(n, Math.floor(to));
  if (!(lo <= hi)) return 0;
  if (p === 0) return lo === 0 ? 1 : 0;
  if (p === 1) return hi === n ? 1 : 0;
  const mostLikely = Math.min(n, Math.floor((n + 1) * p)); // wynik o największej szansie
  const start = Math.min(hi, Math.max(lo, mostLikely));
  const odds = p / (1 - p);
  const first = binomialExactly(start, n, p);
  let total = first;
  // w górę od punktu startowego
  let term = first;
  for (let k = start; k < hi; k++) {
    term *= ((n - k) / (k + 1)) * odds;
    if (total + term === total) break; // dalsze składniki są już za małe, żeby coś zmienić
    total += term;
  }
  // w dół od punktu startowego
  term = first;
  for (let k = start; k > lo; k--) {
    term *= (k / (n - k + 1)) / odds;
    if (total + term === total) break;
    total += term;
  }
  return Math.min(1, total);
}

/**
 * Szansa, że zdarzenie wystąpi CO NAJWYŻEJ k razy w n próbach.
 * Wzór słowny: szansa = szansa dokładnie 0 + szansa dokładnie 1 + … + szansa dokładnie k.
 */
export function binomialAtMost(k: number, n: number, p: number): number {
  return binomialBetween(0, k, n, p);
}

/**
 * Szansa, że zdarzenie wystąpi CO NAJMNIEJ k razy w n próbach.
 * Wzór słowny: szansa = szansa dokładnie k + szansa dokładnie k+1 + … + szansa dokładnie n.
 */
export function binomialAtLeast(k: number, n: number, p: number): number {
  return binomialBetween(k, n, n, p);
}

// ───────────────────────────── „ani razu" i „co najmniej raz" ─────────────────────────────

/**
 * Szansa, że zdarzenie o szansie p nie wystąpi ANI RAZU w n niezależnych próbach.
 * Wzór słowny: szansa = (1 − p) do potęgi n   — „nie" musi się udać n razy z rzędu.
 * Przykład: przycięcie ma szansę 1%, 100 wejść → 0,99^100 ≈ 0,366.
 */
export function probNone(p: number, n: number): number {
  checkProbability(p, 'probNone');
  checkCount(n, 'probNone');
  if (n === 0) return 1;
  return Math.exp(n * Math.log1p(-p));
}

/**
 * Szansa, że zdarzenie o szansie p wystąpi CO NAJMNIEJ RAZ w n niezależnych próbach.
 * Wzór słowny: szansa = 1 − szansa, że ani razu = 1 − (1 − p) do potęgi n.
 * Liczone tak, żeby nie zgubić cyfr przy bardzo małych p (expm1/log1p zamiast zwykłego odejmowania od 1).
 */
export function probAtLeastOnce(p: number, n: number): number {
  checkProbability(p, 'probAtLeastOnce');
  checkCount(n, 'probAtLeastOnce');
  if (n === 0) return 0;
  return -Math.expm1(n * Math.log1p(-p));
}

// ───────────────────────────── wzór Bayesa ─────────────────────────────

export interface BayesInput {
  /** Częstość bazowa: szansa problemu, zanim cokolwiek wiemy (np. 0,01). */
  prior: number;
  /** Czułość: szansa alarmu, gdy problem JEST (np. 0,95). */
  sensitivity: number;
  /** Odsetek fałszywych alarmów: szansa alarmu, gdy problemu NIE MA (np. 0,05). */
  falseAlarmRate: number;
}

export interface BayesResult {
  /** szansa (problem i alarm) = częstość bazowa × czułość */
  pTrueAlarm: number;
  /** szansa (brak problemu i alarm) = (1 − częstość bazowa) × odsetek fałszywych alarmów */
  pFalseAlarm: number;
  /** szansa alarmu = alarm prawdziwy + alarm fałszywy */
  pAlarm: number;
  /** szansa problemu POD WARUNKIEM alarmu = alarm prawdziwy / wszystkie alarmy */
  posterior: number;
  /** szansa (problem i brak alarmu) = częstość bazowa × (1 − czułość) — problem przeoczony */
  pMissed: number;
  /** szansa (brak problemu i brak alarmu) */
  pTrueQuiet: number;
  /** szansa braku alarmu */
  pNoAlarm: number;
  /** szansa problemu MIMO braku alarmu = przeoczone / wszystkie sesje bez alarmu */
  posteriorNoAlarm: number;
}

/**
 * Wzór Bayesa na szansach: alarm zadzwonił — jaka szansa, że problem jest prawdziwy?
 * Wzór słowny:
 *   alarm prawdziwy = częstość bazowa × czułość,
 *   alarm fałszywy  = (1 − częstość bazowa) × odsetek fałszywych alarmów,
 *   szansa problemu pod warunkiem alarmu = alarm prawdziwy / (alarm prawdziwy + alarm fałszywy).
 * Drugi, niezależny alarm: wynik (`posterior`) wstaw jako nową częstość bazową (`prior`) i policz jeszcze raz.
 * Gdy alarm jest niemożliwy (szansa alarmu = 0), `posterior` to NaN — nie ma świata, do którego można zawęzić.
 */
export function bayes(input: BayesInput): BayesResult {
  const { prior, sensitivity, falseAlarmRate } = input;
  checkProbability(prior, 'bayes (prior)');
  checkProbability(sensitivity, 'bayes (sensitivity)');
  checkProbability(falseAlarmRate, 'bayes (falseAlarmRate)');
  const pTrueAlarm = prior * sensitivity;
  const pFalseAlarm = (1 - prior) * falseAlarmRate;
  const pAlarm = pTrueAlarm + pFalseAlarm;
  const pMissed = prior * (1 - sensitivity);
  const pTrueQuiet = (1 - prior) * (1 - falseAlarmRate);
  const pNoAlarm = pMissed + pTrueQuiet;
  return {
    pTrueAlarm,
    pFalseAlarm,
    pAlarm,
    posterior: pAlarm > 0 ? pTrueAlarm / pAlarm : NaN,
    pMissed,
    pTrueQuiet,
    pNoAlarm,
    posteriorNoAlarm: pNoAlarm > 0 ? pMissed / pNoAlarm : NaN,
  };
}

export interface NaturalFrequenciesInput extends BayesInput {
  /** Liczba klocków (sesji) w scenie. */
  n: number;
}

export interface NaturalFrequencies {
  n: number;
  /** klocki z prawdziwym problemem = n × częstość bazowa (zaokrąglone do całych klocków) */
  sick: number;
  /** klocki zdrowe = n − klocki z problemem */
  healthy: number;
  /** alarmy prawdziwe = klocki z problemem × czułość (zaokrąglone) */
  truePositives: number;
  /** problemy przeoczone = klocki z problemem − alarmy prawdziwe */
  falseNegatives: number;
  /** alarmy fałszywe = klocki zdrowe × odsetek fałszywych alarmów (zaokrąglone) */
  falsePositives: number;
  /** zdrowe bez alarmu = klocki zdrowe − alarmy fałszywe */
  trueNegatives: number;
  /** wszystkie alarmy = prawdziwe + fałszywe */
  alarms: number;
  /** klocki bez alarmu */
  quiet: number;
  /** szansa problemu pod warunkiem alarmu = alarmy prawdziwe / wszystkie alarmy (NaN, gdy alarmów nie ma) */
  posterior: number;
  /** szansa problemu mimo braku alarmu = przeoczone / klocki bez alarmu (NaN, gdy takich nie ma) */
  posteriorNoAlarm: number;
}

/** Zaokrąglenie do całych klocków, połówki w górę; maleńka poprawka chroni przed 0,49999999 zamiast 0,5. */
function roundToBlocks(x: number): number {
  return Math.floor(x + 0.5 + 1e-9);
}

/**
 * Wzór Bayesa „na klockach" (częstości naturalne, natural frequencies): zamiast mnożyć ułamki,
 * liczymy całe sesje. To są dokładnie liczby, które widać w scenie lekcji 2.7.
 * Wzór słowny:
 *   klocki z problemem = wszystkie × częstość bazowa,           zdrowe = reszta,
 *   alarmy prawdziwe   = klocki z problemem × czułość,
 *   alarmy fałszywe    = zdrowe × odsetek fałszywych alarmów,
 *   szansa problemu pod warunkiem alarmu = alarmy prawdziwe / (alarmy prawdziwe + alarmy fałszywe).
 * Przykład: 2000 klocków, 1%, 95%, 5% → 20 z problemem, 1980 zdrowych, 19 alarmów prawdziwych,
 * 99 fałszywych → 19 / 118 ≈ 0,161.
 * Każdą liczbę zaokrąglamy do całych klocków, więc przy małym n wynik może się nieco różnić od `bayes`.
 */
export function naturalFrequencies(input: NaturalFrequenciesInput): NaturalFrequencies {
  const { n, prior, sensitivity, falseAlarmRate } = input;
  checkCount(n, 'naturalFrequencies');
  checkProbability(prior, 'naturalFrequencies (prior)');
  checkProbability(sensitivity, 'naturalFrequencies (sensitivity)');
  checkProbability(falseAlarmRate, 'naturalFrequencies (falseAlarmRate)');
  const sick = roundToBlocks(n * prior);
  const healthy = n - sick;
  const truePositives = roundToBlocks(sick * sensitivity);
  const falseNegatives = sick - truePositives;
  const falsePositives = roundToBlocks(healthy * falseAlarmRate);
  const trueNegatives = healthy - falsePositives;
  const alarms = truePositives + falsePositives;
  const quiet = falseNegatives + trueNegatives;
  return {
    n,
    sick,
    healthy,
    truePositives,
    falseNegatives,
    falsePositives,
    trueNegatives,
    alarms,
    quiet,
    posterior: alarms > 0 ? truePositives / alarms : NaN,
    posteriorNoAlarm: quiet > 0 ? falseNegatives / quiet : NaN,
  };
}

// ───────────────────────────── tabela 2×2 ─────────────────────────────

/** Tabela 2×2 jako cztery liczebności: dwa zdarzenia A i B (np. A = awaria, B = słaby sprzęt). */
export interface Table2x2 {
  /** A i B (np. awaria na słabym sprzęcie) */
  both: number;
  /** A, ale nie B (awaria na mocnym sprzęcie) */
  onlyA: number;
  /** B, ale nie A (słaby sprzęt bez awarii) */
  onlyB: number;
  /** ani A, ani B */
  neither: number;
}

export interface Table2x2Probabilities {
  total: number;
  countA: number;
  countB: number;
  /** szansa A = sesje z A / wszystkie */
  pA: number;
  /** szansa B = sesje z B / wszystkie */
  pB: number;
  /** szansa „nie A" = 1 − szansa A */
  pNotA: number;
  /** szansa „nie B" = 1 − szansa B */
  pNotB: number;
  /** szansa (A i B) = sesje spełniające oba / wszystkie */
  pAandB: number;
  /** szansa (A lub B) = szansa A + szansa B − szansa (A i B) — część wspólną liczymy raz */
  pAorB: number;
  /** szansa A pod warunkiem B = sesje (A i B) / sesje z B — świat zawężony do B */
  pAgivenB: number;
  /** szansa B pod warunkiem A = sesje (A i B) / sesje z A — świat zawężony do A; inny mianownik! */
  pBgivenA: number;
  /** szansa A pod warunkiem „nie B" = sesje (A i nie B) / sesje bez B */
  pAgivenNotB: number;
  /** szansa B pod warunkiem „nie A" = sesje (B i nie A) / sesje bez A */
  pBgivenNotA: number;
  /** Ile wynosiłaby szansa (A i B), gdyby A i B były niezależne: szansa A × szansa B. */
  pAandBIfIndependent: number;
}

/**
 * Wszystkie szanse z tabeli 2×2 (lekcja 2.4).
 * Wzór słowny na szansę warunkową: szansa A pod warunkiem B = liczba (A i B) / liczba B.
 * Mianownikiem jest zawsze ten świat, do którego zawężamy — dlatego „A pod warunkiem B"
 * i „B pod warunkiem A" to na ogół dwie różne liczby.
 * Niezależność: A i B są niezależne dokładnie wtedy, gdy `pAgivenB` = `pAgivenNotB` (= `pA`),
 * czyli gdy `pAandB` = `pAandBIfIndependent`.
 * Dzielenie przez pusty świat (np. nie ma żadnej sesji z B) daje NaN.
 */
export function table2x2(table: Table2x2): Table2x2Probabilities {
  const { both, onlyA, onlyB, neither } = table;
  for (const v of [both, onlyA, onlyB, neither]) {
    if (!(v >= 0)) throw new Error(`table2x2: liczebności muszą być nieujemne, dostałem ${v}`);
  }
  const total = both + onlyA + onlyB + neither;
  const countA = both + onlyA;
  const countB = both + onlyB;
  const ratio = (part: number, whole: number): number => (whole > 0 ? part / whole : NaN);
  const pA = ratio(countA, total);
  const pB = ratio(countB, total);
  const pAandB = ratio(both, total);
  return {
    total,
    countA,
    countB,
    pA,
    pB,
    pNotA: 1 - pA,
    pNotB: 1 - pB,
    pAandB,
    pAorB: ratio(both + onlyA + onlyB, total),
    pAgivenB: ratio(both, countB),
    pBgivenA: ratio(both, countA),
    pAgivenNotB: ratio(onlyA, total - countB),
    pBgivenNotA: ratio(onlyB, total - countA),
    pAandBIfIndependent: pA * pB,
  };
}

/**
 * Szansa warunkowa z dwóch liczebności.
 * Wzór słowny: szansa A pod warunkiem B = liczba spełniających A i B / liczba spełniających B.
 */
export function conditional(countBoth: number, countCondition: number): number {
  return countCondition > 0 ? countBoth / countCondition : NaN;
}

// ───────────────────────────── błąd standardowy i rozkład normalny ─────────────────────────────

/**
 * Błąd standardowy częstości (standard error): typowa odległość częstości z n prób od prawdziwej szansy p.
 * Wzór słowny: błąd standardowy = pierwiastek z ( p × (1 − p) / liczba prób ).
 * Cztery razy więcej prób → błąd dwa razy mniejszy (lejek z lekcji 2.1).
 */
export function frequencyStandardError(p: number, n: number): number {
  checkProbability(p, 'frequencyStandardError');
  if (!(n > 0)) return NaN;
  return Math.sqrt((p * (1 - p)) / n);
}

const SQRT_2PI = Math.sqrt(2 * Math.PI);

/**
 * Gęstość rozkładu normalnego (wysokość „dzwonu") w punkcie x.
 * Wzór słowny: z = (x − średnia) / odchylenie;  gęstość = exp(−z² / 2) / (odchylenie × pierwiastek z 2π).
 */
export function normalPdf(x: number, mean = 0, sd = 1): number {
  const z = (x - mean) / sd;
  return Math.exp(-0.5 * z * z) / (sd * SQRT_2PI);
}

/** Od tej odległości od środka (w odchyleniach) ogon liczymy ułamkiem łańcuchowym zamiast szeregiem. */
const TAIL_FROM = 3;

/**
 * Szansa, że wartość z rozkładu normalnego standardowego jest WIĘKSZA niż z (dla z ≥ 3) — ogon dzwonu.
 * Ułamek łańcuchowy: ogon = wysokość dzwonu w z / (z + 1/(z + 2/(z + 3/(z + …)))).
 * Liczymy od środka ułamka na zewnątrz; im dalej w ogon, tym szybciej się to zbiega.
 */
function normalUpperTail(z: number): number {
  let fraction = z;
  for (let k = 120; k >= 1; k--) fraction = z + k / fraction;
  return Math.exp(-0.5 * z * z) / SQRT_2PI / fraction;
}

/**
 * Dystrybuanta rozkładu normalnego (normal CDF): szansa, że wartość wypadnie PONIŻEJ x
 * — pole pod dzwonem na lewo od x.
 * Wzór słowny: z = (x − średnia) / odchylenie — „ile odchyleń od średniej".
 *   Blisko środka (|z| ≤ 3): pole = 1/2 + wysokość dzwonu w z × (z + z³/3 + z⁵/(3×5) + z⁷/(3×5×7) + …),
 *   daleko w ogonie: ułamek łańcuchowy (dokładny tam, gdzie szereg traci cyfry).
 * Do zadania o lejku w lekcji 2.1: szansa, że częstość z n prób zmieści się w pasie od a do b
 * ≈ normalCdf(b, p, błąd standardowy) − normalCdf(a, p, błąd standardowy).
 */
export function normalCdf(x: number, mean = 0, sd = 1): number {
  const z = (x - mean) / sd;
  if (Number.isNaN(z)) return NaN;
  if (z < -TAIL_FROM) return normalUpperTail(-z);
  if (z > TAIL_FROM) return 1 - normalUpperTail(z);
  // szereg: każdy składnik powstaje z poprzedniego przez pomnożenie przez z² / kolejna liczba nieparzysta
  let term = z;
  let series = z;
  for (let odd = 3; ; odd += 2) {
    term *= (z * z) / odd;
    const next = series + term;
    if (next === series) break;
    series = next;
  }
  return 0.5 + series * normalPdf(z);
}
