/**
 * Funkcje specjalne — „cegiełki", z których zbudowane są dystrybuanty i kwantyle rozkładów (src/stats/dist.ts).
 * Lekcje zwykle NIE wołają ich bezpośrednio: korzystają z rozkładów. Tu jest tylko rachunek.
 *
 * SPIS FUNKCJI
 *   logGamma(x)                     logarytm funkcji gamma ln Γ(x) (dla x < 0: ln |Γ(x)|); Γ(n) = (n − 1)!
 *   gammaFunction(x)                funkcja gamma Γ(x) — „silnia dla liczb niecałkowitych"
 *   logFactorial(n)                 ln(n!) dla całkowitego n ≥ 0 (z tablicy do n = 1023, dalej przez ln Γ)
 *   logChoose(n, k)                 ln(„n po k") — logarytm liczby sposobów wyboru k z n
 *   logBeta(a, b)                   ln B(a, b) = ln Γ(a) + ln Γ(b) − ln Γ(a + b), bez utraty cyfr przy dużych a, b
 *   stirlingCorrection(x)           poprawka Stirlinga: ln Γ(x) − [(x − ½) ln x − x + ½ ln 2π]
 *   binomialDeviance(x, m)          x · ln(x / m) + m − x liczone bez utraty cyfr, gdy x ≈ m (Loader)
 *   gammaP(a, x)                    regularyzowana dolna niepełna funkcja gamma P(a, x) (scipy.special.gammainc)
 *   gammaQ(a, x)                    regularyzowana górna niepełna funkcja gamma Q(a, x) = 1 − P (scipy.special.gammaincc)
 *   gammaPInverse(a, p)             x, dla którego P(a, x) = p (scipy.special.gammaincinv)
 *   gammaQInverse(a, q)             x, dla którego Q(a, x) = q (scipy.special.gammainccinv) — dokładne dla małych q
 *   betaIncomplete(a, b, x)         regularyzowana niepełna funkcja beta I_x(a, b) (scipy.special.betainc)
 *   betaIncompleteComplement(a,b,x) 1 − I_x(a, b) liczone wprost, bez odejmowania (scipy.special.betaincc)
 *   betaIncompleteXY(a, b, x, y)    obie strony naraz: { lower: I_x(a, b), upper: 1 − I_x(a, b) }, gdy y = 1 − x podane osobno
 *   betaIncompleteInverse(a, b, p)  x, dla którego I_x(a, b) = p (scipy.special.betaincinv)
 *   betaIncompleteComplementInverse(a, b, q)   x, dla którego 1 − I_x(a, b) = q (scipy.special.betainccinv)
 *   betaIncompleteInverseXY(a, b, p, q)        { x, y = 1 − x } dla p = I_x, q = 1 − p — y bez utraty cyfr
 *   erf(x)                          funkcja błędu (scipy.special.erf)
 *   erfc(x)                         dopełnienie funkcji błędu 1 − erf(x), dokładne w ogonie (scipy.special.erfc)
 *   erfInverse(y)                   odwrotność erf (scipy.special.erfinv)
 *   erfcInverse(q)                  odwrotność erfc (scipy.special.erfcinv), q z przedziału [0, 2]
 *
 * Konwencje: argumenty spoza dziedziny dają NaN (nie wyjątek) — tak jak scipy.special.
 * Dokładność (sprawdzana w tests/stats/special.test.ts względem scipy.special): względnie ok. 1e-13 i lepiej
 * w typowym zakresie; w dalekich ogonach i dla parametrów rzędu milionów — ok. 1e-11.
 * Losowości tu nie ma.
 */

const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
const EULER_GAMMA = 0.5772156649015329;
const DOUBLE_EPS = 2.220446049250313e-16;
/** Najmniejsza liczba, przez którą jeszcze wolno dzielić w ułamkach łańcuchowych (metoda Lentza). */
const TINY = 1e-300;

// ═════════════════════════════ funkcja gamma ═════════════════════════════

/**
 * Wartości ζ(k) (funkcja dzeta Riemanna: 1 + 1/2^k + 1/3^k + …) dla k = 2…31, ze scipy.special.zeta.
 * Potrzebne do szeregu ln Γ blisko 1 i 2, gdzie ln Γ jest bliskie zera i zwykły wzór traci cyfry.
 */
const ZETA = [
  1.6449340668482264, 1.2020569031595942, 1.0823232337111381, 1.03692775514337, 1.0173430619844492,
  1.008349277381923, 1.0040773561979444, 1.0020083928260821, 1.000994575127818, 1.0004941886041194,
  1.000246086553308, 1.0001227133475785, 1.0000612481350588, 1.000030588236307, 1.0000152822594086,
  1.0000076371976379, 1.000003817293265, 1.0000019082127165, 1.0000009539620338, 1.0000004769329869,
  1.0000002384505027, 1.000000119219926, 1.000000059608189, 1.0000000298035034, 1.0000000149015549,
  1.0000000074507118, 1.000000003725334, 1.0000000018626598, 1.0000000009313275, 1.0000000004656628,
];

/**
 * ln Γ(1 + z) dla małego z (|z| ≤ 0,2) z szeregu:
 *   ln Γ(1 + z) = −γ·z + ζ(2)/2·z² − ζ(3)/3·z³ + ζ(4)/4·z⁴ − …   (γ = stała Eulera ≈ 0,5772).
 * Wynik ma pełną dokładność WZGLĘDNĄ także wtedy, gdy jest bliski zera (Γ(1) = Γ(2) = 1, więc ln Γ = 0).
 */
function logGammaOnePlus(z: number): number {
  let sum = 0;
  let power = z; // z do potęgi k
  for (let k = 2; k <= 31; k++) {
    power *= z;
    const term = (ZETA[k - 2] / k) * power;
    sum += k % 2 === 0 ? term : -term;
  }
  return -EULER_GAMMA * z + sum;
}

/** Współczynniki przybliżenia Lanczosa (g = 7, 9 wyrazów) — standardowy zestaw o dokładności ok. 1e-15. */
const LANCZOS_G = 7;
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/**
 * ln Γ(x) przybliżeniem Lanczosa (dla 0,5 ≤ x < 10):
 *   Γ(x) ≈ pierwiastek z 2π × t^(x − ½) × e^(−t) × suma,   t = x + g − ½,
 *   suma = c0 + c1/x + c2/(x + 1) + … (stałe c dobrane raz na zawsze).
 */
function logGammaLanczos(x: number): number {
  const shifted = x - 1;
  let series = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i++) series += LANCZOS[i] / (shifted + i);
  const t = shifted + LANCZOS_G + 0.5;
  return LOG_SQRT_2PI + (shifted + 0.5) * Math.log(t) - t + Math.log(series);
}

/**
 * Poprawka Stirlinga dla dużych x (x ≥ 10) z szeregu asymptotycznego:
 *   poprawka = 1/(12x) − 1/(360x³) + 1/(1260x⁵) − 1/(1680x⁷) + 1/(1188x⁹) − 691/(360360x¹¹) + 1/(156x¹³).
 */
function stirlingSeries(x: number): number {
  const inv = 1 / x;
  const inv2 = inv * inv;
  return (
    inv *
    (1 / 12 +
      inv2 * (-1 / 360 + inv2 * (1 / 1260 + inv2 * (-1 / 1680 + inv2 * (1 / 1188 + inv2 * (-691 / 360360 + inv2 / 156))))))
  );
}

/**
 * Logarytm funkcji gamma: ln Γ(x).
 * Γ to „silnia przesunięta o jeden i rozciągnięta na wszystkie liczby": Γ(n) = (n − 1)! dla n = 1, 2, 3, …
 * Logarytm, bo sama Γ rośnie tak szybko, że już Γ(172) nie mieści się w liczbie zmiennoprzecinkowej.
 * Jak liczymy:
 *   x ≥ 10            → wzór Stirlinga: ln Γ(x) = (x − ½)·ln x − x + ½·ln 2π + poprawka(x),
 *   x blisko 1 lub 2  → szereg z ζ (wynik bliski zera, chcemy wszystkie cyfry),
 *   0,5 ≤ x < 10      → przybliżenie Lanczosa,
 *   x < 0,5           → wzór odbicia: Γ(x) × Γ(1 − x) = π / sin(πx).
 * Dla x ujemnych zwraca ln |Γ(x)| (jak scipy.special.gammaln); dla 0, −1, −2, … zwraca +∞.
 */
export function logGamma(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x === Infinity) return Infinity;
  if (x <= 0 && Math.floor(x) === x) return Infinity; // bieguny: Γ(0), Γ(−1), … nie istnieją
  if (x >= 10) return (x - 0.5) * Math.log(x) - x + LOG_SQRT_2PI + stirlingSeries(x);
  if (Math.abs(x - 1) <= 0.2) return logGammaOnePlus(x - 1);
  if (Math.abs(x - 2) <= 0.2) return Math.log1p(x - 2) + logGammaOnePlus(x - 2); // Γ(2 + z) = (1 + z)·Γ(1 + z)
  if (x >= 0.5) return logGammaLanczos(x);
  // odbicie: ln |Γ(x)| = ln(π / |sin(πx)|) − ln Γ(1 − x)
  return Math.log(Math.PI / Math.abs(sinPi(x))) - logGamma(1 - x);
}

/** sin(π·x) bez błędu dla dużych x (redukcja do przedziału [−1, 1] przed mnożeniem przez π). */
function sinPi(x: number): number {
  const r = x - 2 * Math.round(x / 2); // r ∈ [−1, 1], sin(πx) = sin(πr)
  return Math.sin(Math.PI * r);
}

/**
 * Funkcja gamma Γ(x). Przykład: Γ(5) = 4! = 24, Γ(½) = pierwiastek z π.
 * Dla dodatnich x liczona jako e^(ln Γ(x)); dla ujemnych niecałkowitych ze znakiem z wzoru odbicia.
 * Przepełnienie (x > 171,6) daje +∞, bieguny (0, −1, −2, …) dają NaN.
 */
export function gammaFunction(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x <= 0 && Math.floor(x) === x) return NaN;
  if (x > 0) {
    // dla małych całkowitych podajemy dokładną silnię (bez błędu zaokrągleń exp/log)
    if (Math.floor(x) === x && x <= 23) return factorialSmall(x - 1);
    return Math.exp(logGamma(x));
  }
  // Γ(x) = π / (sin(πx) × Γ(1 − x)) — znak bierze się z sinusa
  return Math.PI / (sinPi(x) * gammaFunction(1 - x));
}

function factorialSmall(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

/**
 * Poprawka Stirlinga: o ile prawdziwe ln Γ(x) różni się od prostego wzoru Stirlinga.
 *   poprawka(x) = ln Γ(x) − [(x − ½)·ln x − x + ½·ln 2π]    (≈ 1/(12x) dla dużych x).
 * Dzięki niej liczymy szanse w rozkładach z dużymi parametrami bez odejmowania wielkich, prawie równych liczb.
 * (W literaturze: „stirlerr" u Loadera; uwaga: tu argumentem jest x z Γ(x), a Γ(n + 1) = n! ma tę samą poprawkę co Γ(n)
 *  po przesunięciu — patrz binomialPmf w dist.ts.)
 */
export function stirlingCorrection(x: number): number {
  if (!(x > 0)) return NaN;
  if (x >= 10) return stirlingSeries(x);
  return logGamma(x) - ((x - 0.5) * Math.log(x) - x + LOG_SQRT_2PI);
}

/** Tablica ln(n!) dla n = 0…1023 — ln(n!) = ln Γ(n + 1), policzona raz przy wczytaniu modułu. */
const LOG_FACTORIAL_TABLE = (() => {
  const table = new Float64Array(1024);
  for (let n = 2; n < table.length; n++) table[n] = logGamma(n + 1);
  return table;
})();

/**
 * Logarytm silni: ln(n!) = ln(1 × 2 × … × n) = ln Γ(n + 1).
 * Dla n < 1024 z gotowej tablicy (szybko), dalej przez ln Γ. Dla n niecałkowitych lub ujemnych: NaN.
 */
export function logFactorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) return NaN;
  if (n < LOG_FACTORIAL_TABLE.length) return LOG_FACTORIAL_TABLE[n];
  return logGamma(n + 1);
}

/**
 * Logarytm współczynnika dwumianowego („n po k" — liczba sposobów wyboru k elementów z n):
 *   ln(n po k) = ln(n!) − ln(k!) − ln((n − k)!).
 * Dla małego k (lub n − k) sumujemy wprost ln((n − k + i) / i) — przy ogromnym n i małym k
 * odejmowanie trzech wielkich logarytmów zgubiłoby cyfry. k spoza 0…n daje −∞ (zero sposobów).
 */
export function logChoose(n: number, k: number): number {
  if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0) return NaN;
  if (k < 0 || k > n) return -Infinity;
  const m = Math.min(k, n - k);
  if (m < 30) {
    let total = 0;
    for (let i = 1; i <= m; i++) total += Math.log1p((n - m) / i); // ln((n − m + i)/i) = ln(1 + (n − m)/i)
    return total;
  }
  if (n < LOG_FACTORIAL_TABLE.length) return LOG_FACTORIAL_TABLE[n] - LOG_FACTORIAL_TABLE[k] - LOG_FACTORIAL_TABLE[n - k];
  return -Math.log(n + 1) - logBeta(n - k + 1, k + 1); // (n po k) = 1 / ((n + 1) × B(n − k + 1, k + 1))
}

/**
 * Logarytm funkcji beta: ln B(a, b) = ln Γ(a) + ln Γ(b) − ln Γ(a + b).
 * B(a, b) to „pole pod krzywą x^(a−1)·(1 − x)^(b−1)" na odcinku 0…1 — mianownik rozkładu beta.
 * Przy dużych a, b trzy logarytmy gamma są ogromne i prawie się znoszą, więc rozpisujemy je wzorem Stirlinga
 * i odejmujemy „na kawałkach":
 *   oba duże:   ln B = ½ ln 2π + (a − ½)·ln(a/c) + (b − ½)·ln(b/c) − ½·ln c + popr(a) + popr(b) − popr(c),   c = a + b,
 *   jedno małe: ln B = ln Γ(a) + (b − ½)·ln(b/c) − a·ln c + a + popr(b) − popr(c)   (a małe, b duże).
 */
export function logBeta(a: number, b: number): number {
  if (!(a > 0) || !(b > 0)) return NaN;
  const small = Math.min(a, b);
  const large = Math.max(a, b);
  const c = a + b;
  if (large < 10) return logGamma(a) + logGamma(b) - logGamma(c);
  const corrections = stirlingCorrection(large) - stirlingCorrection(c);
  const logLargeOverC = Math.log1p(-small / c); // ln(large / c) = ln(1 − small / c)
  if (small >= 10) {
    return (
      LOG_SQRT_2PI +
      (small - 0.5) * Math.log(small / c) +
      (large - 0.5) * logLargeOverC -
      0.5 * Math.log(c) +
      stirlingCorrection(small) +
      corrections
    );
  }
  return logGamma(small) + (large - 0.5) * logLargeOverC - small * Math.log(c) + small + corrections;
}

/**
 * „Odchylenie dwumianowe" (Loader): x · ln(x / m) + m − x.
 * To wykładnik, który pojawia się w szansach rozkładów dwumianowego, Poissona i gamma.
 * Gdy x ≈ m, oba składniki są duże i prawie się znoszą — wtedy liczymy z szeregu
 *   (x − m)·v + 2x·(v³/3 + v⁵/5 + …),   v = (x − m)/(x + m),
 * który nie traci cyfr. Wynik zawsze ≥ 0.
 */
export function binomialDeviance(x: number, m: number): number {
  if (x === 0) return m;
  if (Math.abs(x - m) < 0.1 * (x + m)) {
    let v = (x - m) / (x + m);
    let sum = (x - m) * v;
    let term = 2 * x * v;
    v *= v;
    for (let j = 1; j < 1000; j++) {
      term *= v;
      const next = sum + term / (2 * j + 1);
      if (next === sum) return next;
      sum = next;
    }
    return sum;
  }
  return x * Math.log(x / m) + m - x;
}

// ═════════════════════════════ niepełna funkcja gamma ═════════════════════════════

/**
 * Logarytm „czynnika wiodącego" niepełnej funkcji gamma: ln( x^a · e^(−x) / Γ(a) ).
 * Dla dużych a rozpisany przez poprawkę Stirlinga (patrz logBeta), żeby nie odejmować dwóch wielkich liczb:
 *   ln czynnika = −binomialDeviance(a, x) + ½·ln(a / 2π) − popr(a)      [bo a·ln x − x − ln Γ(a) = …].
 */
function logGammaPrefactor(a: number, x: number): number {
  if (a < 10) return a * Math.log(x) - x - logGamma(a);
  return -binomialDeviance(a, x) + 0.5 * Math.log(a / (2 * Math.PI)) - stirlingCorrection(a);
}

/**
 * Szereg dla dolnej części: P(a, x) = czynnik × (1/a) × (1 + x/(a+1) + x²/((a+1)(a+2)) + …).
 * Każdy składnik powstaje z poprzedniego przez pomnożenie przez x / (a + kolejny numer). Dobry dla x < a + 1.
 */
function gammaPSeries(a: number, x: number): number {
  let term = 1 / a;
  let sum = term;
  for (let n = 1; n < 100000; n++) {
    term *= x / (a + n);
    sum += term;
    if (Math.abs(term) < Math.abs(sum) * DOUBLE_EPS) break;
  }
  return sum * Math.exp(logGammaPrefactor(a, x));
}

/**
 * Ułamek łańcuchowy dla górnej części (metoda Lentza):
 *   Q(a, x) = czynnik × 1 / (x + 1 − a − 1·(1 − a) / (x + 3 − a − 2·(2 − a) / (x + 5 − a − …))).
 * Dobry dla x ≥ a + 1 — tam zbiega się w kilkunastu krokach.
 */
function gammaQContinuedFraction(a: number, x: number): number {
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 100000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < DOUBLE_EPS) break;
  }
  return h * Math.exp(logGammaPrefactor(a, x));
}

/** Obie strony naraz; mniejszą liczymy wprost, większą jako „1 − mniejsza" (wtedy odejmowanie nic nie psuje). */
function gammaPQ(a: number, x: number): [number, number] {
  if (Number.isNaN(a) || Number.isNaN(x) || !(a > 0) || x < 0) return [NaN, NaN];
  if (x === 0) return [0, 1];
  if (x === Infinity) return [1, 0];
  if (x < a + 1) {
    const p = gammaPSeries(a, x);
    return [p, 1 - p];
  }
  const q = gammaQContinuedFraction(a, x);
  return [1 - q, q];
}

/**
 * Regularyzowana dolna niepełna funkcja gamma P(a, x) — pole pod krzywą t^(a−1)·e^(−t) od 0 do x,
 * podzielone przez całe pole Γ(a). To jest dystrybuanta rozkładu gamma o kształcie a i skali 1.
 * Odpowiednik: scipy.special.gammainc(a, x).
 */
export function gammaP(a: number, x: number): number {
  return gammaPQ(a, x)[0];
}

/**
 * Regularyzowana górna niepełna funkcja gamma Q(a, x) = 1 − P(a, x) — pole od x do nieskończoności.
 * Liczona wprost (nie jako 1 − P), więc dokładna także wtedy, gdy jest maleńka (daleki ogon).
 * Odpowiednik: scipy.special.gammaincc(a, x).
 */
export function gammaQ(a: number, x: number): number {
  return gammaPQ(a, x)[1];
}

/**
 * Szukanie pierwiastka rosnącej funkcji metodą Halleya z zabezpieczeniem przedziałem.
 * evaluate(x) zwraca [błąd = f(x) − cel, nachylenie f'(x), f''(x) / f'(x)].
 * Krok Halleya: x ← x − u / (1 − ½·u·krzywizna),   u = błąd / nachylenie (to krok Newtona).
 * Gdy krok wyskakuje poza znany przedział [lo, hi], w którym leży rozwiązanie, dzielimy przedział na pół.
 */
function solveIncreasing(
  evaluate: (x: number) => [number, number, number],
  start: number,
  lo: number,
  hi: number,
): number {
  let x = start;
  for (let iteration = 0; iteration < 300; iteration++) {
    const [error, slope, curvature] = evaluate(x);
    if (error === 0) return x;
    if (error < 0) lo = x;
    else hi = x;
    let next = NaN;
    if (slope > 0 && Number.isFinite(slope)) {
      const u = error / slope;
      const damping = 1 - 0.5 * Math.min(1, u * curvature);
      next = x - (damping > 0 ? u / damping : u);
      if (Math.abs(next - x) <= 4 * DOUBLE_EPS * Math.abs(x)) return next; // krok już nic nie zmienia — gotowe
    }
    if (!(next > lo && next < hi)) {
      // krok nieudany → połowienie przedziału (geometryczne, gdy przedział obejmuje wiele rzędów wielkości)
      if (hi === Infinity) next = Math.max(2 * x, 1);
      else if (lo === 0) next = hi / 10;
      else if (hi / lo > 1e3) next = Math.sqrt(lo * hi);
      else next = 0.5 * (lo + hi);
    }
    if (Math.abs(next - x) <= 4 * DOUBLE_EPS * Math.abs(next) || hi - lo <= 4 * DOUBLE_EPS * Math.abs(next)) return next;
    x = next;
  }
  return x;
}

/** Kwantyl standardowego rozkładu normalnego dla p ≤ ½ — prywatny pomocnik (publiczny: normalQuantile w dist.ts). */
function normalLowerQuantile(p: number): number {
  return -Math.SQRT2 * erfcInverse(2 * p);
}

/**
 * Wspólne odwracanie P(a, x) = p albo Q(a, x) = q (podajemy obie: q = 1 − p, ale dokładniej).
 * Celujemy w mniejszą z nich — wtedy żadna cyfra nie ginie w odejmowaniu.
 * Start: przybliżenie Wilsona–Hilferty'ego (a > 1): x ≈ a·(1 − 1/(9a) + z / (3·pierwiastek z a))³,
 *        a dla małych a — przybliżenie potęgowe z Numerical Recipes. Potem kroki Halleya.
 */
function gammaInverseBoth(a: number, p: number, q: number): number {
  if (!(a > 0) || !(p >= 0 && p <= 1) || !(q >= 0 && q <= 1)) return NaN;
  if (p === 0) return 0;
  if (q === 0) return Infinity;
  const targetLower = p <= q;
  const target = targetLower ? p : q;
  let start: number;
  if (a > 1) {
    const z = targetLower ? normalLowerQuantile(p) : -normalLowerQuantile(q); // kwantyl normalny dla p
    const cube = 1 - 1 / (9 * a) + z / (3 * Math.sqrt(a));
    start = cube > 0 ? a * cube * cube * cube : 1e-3 * a;
  } else {
    const t = 1 - a * (0.253 + a * 0.12);
    start = p < t ? Math.pow(p / t, 1 / a) : 1 - Math.log1p(-(p - t) / (1 - t));
    if (!(start > 0) || !Number.isFinite(start)) start = 1e-3;
  }
  const evaluate = (x: number): [number, number, number] => {
    const [lower, upper] = gammaPQ(a, x);
    const error = targetLower ? lower - target : target - upper;
    const density = Math.exp(logGammaPrefactor(a, x)) / x; // pochodna P(a, x) po x
    return [error, density, (a - 1) / x - 1];
  };
  return solveIncreasing(evaluate, start, 0, Infinity);
}

/**
 * Odwrotność dolnej niepełnej funkcji gamma: takie x, że P(a, x) = p. Z niej: kwantyl rozkładu gamma i chi-kwadrat.
 * Odpowiednik: scipy.special.gammaincinv(a, p).
 */
export function gammaPInverse(a: number, p: number): number {
  return gammaInverseBoth(a, p, 1 - p);
}

/**
 * Odwrotność górnej niepełnej funkcji gamma: takie x, że Q(a, x) = q. Dokładna dla maleńkich q (np. 1e-12),
 * dla których „gammaPInverse(a, 1 − q)" zgubiłoby cyfry. Odpowiednik: scipy.special.gammainccinv(a, q).
 */
export function gammaQInverse(a: number, q: number): number {
  return gammaInverseBoth(a, 1 - q, q);
}

// ═════════════════════════════ niepełna funkcja beta ═════════════════════════════

/**
 * ln( x^a · y^b / B(a, b) ),  y = 1 − x.  Dla dużych a, b rozpisane wzorem Stirlinga (jak w logBeta):
 *   = −dev(a, x·c) − dev(b, y·c) + ½·ln(a·b / (2π·c)) − [popr(a) + popr(b) − popr(c)],   c = a + b,
 * gdzie dev = binomialDeviance. Wtedy przy a, b rzędu milionów nie odejmujemy liczb rzędu milionów.
 */
function logPowerOverBeta(a: number, b: number, x: number, y: number): number {
  if (Math.min(a, b) < 10) {
    // ln x i ln y z tej liczby, która jest podana dokładniej: mniejszą z x, y logarytmujemy wprost,
    // a dla większej bierzemy ln(1 − mniejsza) przez log1p — inaczej y = 1 − x zaokrąglone przy x ≈ 1e-7
    // i b ≈ 1e6 dałoby błąd b × 1e-16 ≈ 1e-10 w wykładniku.
    const logX = x <= y ? Math.log(x) : Math.log1p(-y);
    const logY = y < x ? Math.log(y) : Math.log1p(-x);
    return a * logX + b * logY - logBeta(a, b);
  }
  const c = a + b;
  return (
    -binomialDeviance(a, x * c) -
    binomialDeviance(b, y * c) +
    0.5 * Math.log((a * b) / (2 * Math.PI * c)) -
    (stirlingCorrection(a) + stirlingCorrection(b) - stirlingCorrection(c))
  );
}

/**
 * Ułamek łańcuchowy niepełnej funkcji beta (Numerical Recipes, metoda Lentza). Zbiega się szybko,
 * gdy x < (a + 1) / (a + b + 2) — dlatego dla większych x zamieniamy role (a, x) ↔ (b, y).
 */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const sumAB = a + b;
  const aPlus = a + 1;
  const aMinus = a - 1;
  let c = 1;
  let d = 1 - (sumAB * x) / aPlus;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  const maxIterations = 1000 + Math.ceil(20 * Math.sqrt(Math.max(a, b)));
  for (let m = 1; m <= maxIterations; m++) {
    const m2 = 2 * m;
    // krok parzysty
    let numerator = (m * (b - m) * x) / ((aMinus + m2) * (a + m2));
    d = 1 + numerator * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + numerator / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    // krok nieparzysty
    numerator = (-(a + m) * (sumAB + m) * x) / ((a + m2) * (aPlus + m2));
    d = 1 + numerator * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + numerator / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < DOUBLE_EPS) break;
  }
  return h;
}

/**
 * Obie strony niepełnej funkcji beta naraz, gdy znamy x i y = 1 − x osobno (np. y policzone dokładnie
 * jako t² / (ν + t²) w rozkładzie t). Zwraca { lower: I_x(a, b), upper: 1 − I_x(a, b) }.
 * Wzór: I_x(a, b) = x^a · y^b / (a · B(a, b)) × ułamek łańcuchowy; mniejszą stronę liczymy wprost.
 */
export function betaIncompleteXY(a: number, b: number, x: number, y = 1 - x): { lower: number; upper: number } {
  if (!(a > 0) || !(b > 0) || !(x >= 0 && x <= 1) || !(y >= 0 && y <= 1)) return { lower: NaN, upper: NaN };
  // Brzegi rozpoznajemy po ZERZE (x = 0 albo y = 0), nie po jedynce: y = 1 − x zaokrągla się do 1 już dla
  // x < 1e-16, a wtedy I_x(a, b) bywa wciąż rzędu 1e-10 (np. ogon rozkładu t przy df = 1).
  if (x === 0) return { lower: 0, upper: 1 };
  if (y === 0) return { lower: 1, upper: 0 };
  if (x < (a + 1) / (a + b + 2)) {
    const lower = (Math.exp(logPowerOverBeta(a, b, x, y)) / a) * betaContinuedFraction(a, b, x);
    return { lower, upper: 1 - lower };
  }
  // symetria: 1 − I_x(a, b) = I_y(b, a)
  const upper = (Math.exp(logPowerOverBeta(b, a, y, x)) / b) * betaContinuedFraction(b, a, y);
  return { lower: 1 - upper, upper };
}

/**
 * Regularyzowana niepełna funkcja beta I_x(a, b): pole pod krzywą t^(a−1)·(1 − t)^(b−1) od 0 do x,
 * podzielone przez całe pole B(a, b). To dystrybuanta rozkładu beta; z niej biorą się też dystrybuanty
 * rozkładów dwumianowego, ujemnego dwumianowego, t Studenta i F. Odpowiednik: scipy.special.betainc(a, b, x).
 */
export function betaIncomplete(a: number, b: number, x: number): number {
  return betaIncompleteXY(a, b, x).lower;
}

/** 1 − I_x(a, b) liczone wprost (dokładne w ogonie). Odpowiednik: scipy.special.betaincc(a, b, x). */
export function betaIncompleteComplement(a: number, b: number, x: number): number {
  return betaIncompleteXY(a, b, x).upper;
}

/**
 * Odwracanie: szukamy x, dla którego I_x(a, b) = p (i równocześnie 1 − I_x(a, b) = q). Zwraca { x, y = 1 − x }.
 * Celujemy w mniejszą z liczb p, q: gdy q < p, rozwiązujemy równoważne I_y(b, a) = q i to y jest dokładne.
 * Start: przybliżenie z Abramowitza–Steguna 26.5.22 (a, b ≥ 1) albo potęgowe (małe a lub b), potem kroki Halleya.
 */
export function betaIncompleteInverseXY(a: number, b: number, p: number, q = 1 - p): { x: number; y: number } {
  if (!(a > 0) || !(b > 0) || !(p >= 0 && p <= 1) || !(q >= 0 && q <= 1)) return { x: NaN, y: NaN };
  if (p === 0) return { x: 0, y: 1 };
  if (q === 0) return { x: 1, y: 0 };
  if (p <= q) {
    const x = solveBetaLower(a, b, p);
    return { x, y: 1 - x };
  }
  const y = solveBetaLower(b, a, q);
  return { x: 1 - y, y };
}

/** Rozwiązuje I_x(a, b) = cel dla celu ≤ ½. */
function solveBetaLower(a: number, b: number, target: number): number {
  let start: number;
  if (a >= 1 && b >= 1) {
    const z = -normalLowerQuantile(target); // kwantyl normalny dla 1 − cel
    const al = (z * z - 3) / 6;
    const h = 2 / (1 / (2 * a - 1) + 1 / (2 * b - 1));
    const w = (z * Math.sqrt(al + h)) / h - (1 / (2 * b - 1) - 1 / (2 * a - 1)) * (al + 5 / 6 - 2 / (3 * h));
    start = a / (a + b * Math.exp(2 * w));
  } else {
    const logA = Math.log(a / (a + b));
    const logB = Math.log(b / (a + b));
    const t = Math.exp(a * logA) / a;
    const u = Math.exp(b * logB) / b;
    const w = t + u;
    start = target < t / w ? Math.pow(a * w * target, 1 / a) : 1 - Math.pow(b * w * (1 - target), 1 / b);
  }
  if (!(start > 0 && start < 1)) start = 0.5;
  const logB = logBeta(a, b);
  const evaluate = (x: number): [number, number, number] => {
    const y = 1 - x;
    const error = betaIncompleteXY(a, b, x, y).lower - target;
    const density = Math.exp((a - 1) * Math.log(x) + (b - 1) * Math.log(y) - logB);
    return [error, density, (a - 1) / x - (b - 1) / y];
  };
  return solveIncreasing(evaluate, start, 0, 1);
}

/** Takie x, że I_x(a, b) = p. Odpowiednik: scipy.special.betaincinv(a, b, p). */
export function betaIncompleteInverse(a: number, b: number, p: number): number {
  return betaIncompleteInverseXY(a, b, p, 1 - p).x;
}

/** Takie x, że 1 − I_x(a, b) = q (dokładne dla maleńkich q). Odpowiednik: scipy.special.betainccinv(a, b, q). */
export function betaIncompleteComplementInverse(a: number, b: number, q: number): number {
  return betaIncompleteInverseXY(a, b, 1 - q, q).x;
}

// ═════════════════════════════ funkcja błędu ═════════════════════════════

const TWO_OVER_SQRT_PI = 2 / Math.sqrt(Math.PI);

/**
 * erf dla |x| < 2,5 z szeregu o samych dodatnich składnikach (nic się nie znosi):
 *   erf(x) = 2/pierwiastek z π × e^(−x²) × (x + 2x³/3 + 4x⁵/(3·5) + 8x⁷/(3·5·7) + …).
 */
function erfSeries(x: number): number {
  const x2 = x * x;
  let term = x;
  let sum = x;
  for (let odd = 3; odd < 400; odd += 2) {
    term *= (2 * x2) / odd;
    const next = sum + term;
    if (next === sum) break;
    sum = next;
  }
  return TWO_OVER_SQRT_PI * Math.exp(-x2) * sum;
}

/**
 * erfc dla x ≥ 2 z ułamka łańcuchowego (metoda Lentza):
 *   erfc(x) = e^(−x²)/pierwiastek z π × 1 / (x + (1/2) / (x + 1 / (x + (3/2) / (x + 2 / (x + …))))).
 */
function erfcContinuedFraction(x: number): number {
  // metoda Lentza dla ułamka x + a1/(x + a2/(x + …)), a_k = k/2
  let h = x;
  let c = x;
  let d = 0;
  for (let k = 1; k < 5000; k++) {
    const an = k / 2;
    d = x + an * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = x + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = c * d;
    h *= delta;
    if (Math.abs(delta - 1) < DOUBLE_EPS) break;
  }
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / h;
}

/**
 * Funkcja błędu erf(x) = 2/pierwiastek z π × pole pod krzywą e^(−t²) od 0 do x.
 * Związek z rozkładem normalnym: szansa, że wartość normalna standardowa leży w pasie ±z, to erf(z / pierwiastek z 2).
 * Odpowiednik: scipy.special.erf.
 */
export function erf(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (Math.abs(x) < 2.5) return erfSeries(x);
  if (Math.abs(x) >= 6) return Math.sign(x); // erfc(6) ≈ 2e-17: 1 − erfc zaokrągla się już do 1
  return x > 0 ? 1 - erfcContinuedFraction(x) : erfcContinuedFraction(-x) - 1;
}

/**
 * Dopełnienie funkcji błędu erfc(x) = 1 − erf(x), liczone tak, żeby maleńkie wartości (daleki ogon) nie
 * znikały w odejmowaniu: dla x ≥ 2 ułamek łańcuchowy, dla mniejszych 1 − erf(x) (błąd względny < 1e-13).
 * Odpowiednik: scipy.special.erfc.
 */
export function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x >= 2) return x > 27.3 ? 0 : erfcContinuedFraction(x);
  if (x <= -6) return 2;
  return 1 - erf(x);
}

/**
 * Kwantyl standardowego rozkładu normalnego dla p ≤ ½ (wynik ≤ 0).
 * Zgrubnie: wymierne przybliżenie Acklama (błąd ok. 1e-9), potem jeden lub dwa kroki Halleya:
 *   błąd = Φ(x) − p,  u = błąd / gęstość(x),  x ← x − u / (1 + x·u/2).
 * Φ(x) liczymy jako ½·erfc(−x / pierwiastek z 2), więc kroki są dokładne aż do p ≈ 1e-300.
 */
function acklamLowerQuantile(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  let x: number;
  if (p < 0.02425) {
    const t = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * t + c[1]) * t + c[2]) * t + c[3]) * t + c[4]) * t + c[5]) / ((((d[0] * t + d[1]) * t + d[2]) * t + d[3]) * t + 1);
  } else {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  if (p < 1e-306) return x; // dalej gęstość w x jest mniejsza od najmniejszej liczby — zostajemy przy przybliżeniu
  for (let step = 0; step < 3; step++) {
    const error = 0.5 * erfc(-x / Math.SQRT2) - p;
    const u = error * Math.sqrt(2 * Math.PI) * Math.exp(0.5 * x * x);
    const next = x - u / (1 + 0.5 * x * u);
    if (Math.abs(next - x) <= DOUBLE_EPS * Math.abs(next)) return next;
    x = next;
  }
  return x;
}

/**
 * Odwrotność dopełnienia funkcji błędu: takie x, że erfc(x) = q, dla q z przedziału [0, 2].
 * erfc(x) = 2·Φ(−x·pierwiastek z 2), więc x = −kwantyl normalny(q / 2) / pierwiastek z 2.
 * Dla q > 1 korzystamy z symetrii erfc(−x) = 2 − erfc(x). Odpowiednik: scipy.special.erfcinv.
 */
export function erfcInverse(q: number): number {
  if (!(q >= 0 && q <= 2)) return NaN;
  if (q === 0) return Infinity;
  if (q === 2) return -Infinity;
  if (q === 1) return 0;
  if (Math.abs(1 - q) < 0.5) return erfInverse(1 - q); // blisko 1: odejmowanie 1 − q dokładne, erfInverse liczy pełną dokładność względną
  if (q > 1) return -erfcInverse(2 - q);
  return -acklamLowerQuantile(q / 2) / Math.SQRT2;
}

/**
 * Odwrotność funkcji błędu: takie x, że erf(x) = y, dla y z przedziału [−1, 1].
 * Dla |y| ≥ ½: x = erfcInverse(1 − |y|) (odejmowanie 1 − |y| jest wtedy dokładne).
 * Dla małych |y| startujemy z szeregu x ≈ (pierwiastek z π / 2)·(y + π y³/12 + 7π² y⁵/480) i poprawiamy
 * krokami Halleya na samej erf — dzięki temu nawet y = 1e-12 daje pełną dokładność względną.
 * Odpowiednik: scipy.special.erfinv.
 */
export function erfInverse(y: number): number {
  if (!(y >= -1 && y <= 1)) return NaN;
  if (y === 0) return y; // zachowuje znak zera
  if (Math.abs(y) >= 0.5) return Math.sign(y) * erfcInverse(1 - Math.abs(y));
  const y2 = y * y;
  let x = (Math.sqrt(Math.PI) / 2) * y * (1 + y2 * ((Math.PI / 12) + y2 * ((7 * Math.PI * Math.PI) / 480)));
  for (let step = 0; step < 4; step++) {
    const error = erf(x) - y;
    const slope = TWO_OVER_SQRT_PI * Math.exp(-x * x);
    const u = error / slope;
    const next = x - u / (1 + x * u); // f''/f' = −2x, więc mianownik Halleya: 1 − ½·u·(−2x) = 1 + x·u
    if (Math.abs(next - x) <= DOUBLE_EPS * Math.abs(next)) return next;
    x = next;
  }
  return x;
}
