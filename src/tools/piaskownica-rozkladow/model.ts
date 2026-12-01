/**
 * Piaskownica rozkładów — czyste obliczenia (bez DOM).
 *
 * SPIS
 *   SANDBOX_IDS, SKIPPED_ENTRIES      rozkłady z suwakami / te, które mają złożone parametry (tylko odnośnik do lekcji)
 *   catalogEntry(id)                  wpis z DISTRIBUTION_CATALOG (src/stats/dist.ts)
 *   paramHint(id, key)                opis słowny suwaka ze świata Stacji
 *   defaultParams(id)                 parametry domyślne z katalogu
 *   normalizeParams(id, raw, changed) przycięcie do zakresu, krok suwaka i warunki między parametrami
 *   buildDistribution(id, params)     obiekt Distribution albo opis błędu po polsku
 *   theoryMoments(id, params)         wartość oczekiwana, wariancja, odchylenie — wzory słowne z liczbami
 *   formulaText(m)                    „nazwa = słowa = liczby = wynik” w jednym wierszu
 *   drawSample(dist, n, seed)         próba n wartości z ziarnem (Rng z src/stats/rng.ts)
 *   sampleSummary(xs)                 średnia i odchylenie z próby wraz z sumami do wzorów słownych
 *   sampleFormulas(s)                 wzory słowne średniej i odchylenia z próby
 *   compareMean(s, mean, sd)          czy różnica średnich to zwykły szum losowania (błąd standardowy)
 *   plotData(dist, xs)                okno wykresu, słupki histogramu, krzywa / punkty teoretyczne, wysokość osi
 *   fmtSmart(x)                       liczba z sensowną liczbą cyfr, przecinek dziesiętny
 */
import {
  DISTRIBUTION_CATALOG,
  makeDistribution,
  type CatalogEntry,
  type Distribution,
  type DistributionId,
} from '../../stats/dist';
import { Rng } from '../../stats/rng';
import { gammaFunction } from '../../stats/special';
import { normalCdf } from '../../stats/prob';
import { fmtFixed, fmtNum, fmtInt, plural, NO_VALUE } from '../../engine/format';

export const DEFAULT_SEED = 42;
export const DEFAULT_ID: DistributionId = 'poisson';
export const SAMPLE_SIZES: readonly number[] = [10, 30, 100, 300, 1000, 3000, 10000];
export const DEFAULT_N = 300;
/** Najwięcej słupków rozkładu dyskretnego — przy szerszym zakresie łączymy sąsiednie wartości. */
export const MAX_BARS = 120;

const sandboxable = (e: CatalogEntry): boolean =>
  (e.kind === 'discrete' || e.kind === 'continuous') && e.parameters.length > 0;

/** Rozkłady dostępne w piaskownicy (wszystkie z suwakami), w kolejności lekcji części 3. */
export const SANDBOX_IDS: readonly DistributionId[] = DISTRIBUTION_CATALOG.filter(sandboxable).map((e) => e.id);
/** Rozkłady części 3 o złożonych parametrach (mieszanka, wielomianowy, wielowymiarowy) — tylko odnośnik do lekcji. */
export const SKIPPED_ENTRIES: readonly CatalogEntry[] = DISTRIBUTION_CATALOG.filter((e) => !sandboxable(e));

export function catalogEntry(id: DistributionId): CatalogEntry {
  const e = DISTRIBUTION_CATALOG.find((x) => x.id === id);
  if (!e) throw new Error(`Piaskownica: nieznany rozkład ${id}`);
  return e;
}

export function isSandboxId(id: string): id is DistributionId {
  return (SANDBOX_IDS as readonly string[]).includes(id);
}

/** Opisy suwaków ze świata Stacji (klucz: „rozkład.parametr”). */
const HINTS: Record<string, string> = {
  'bernoulli.p': 'szansa, że w jednej sesji wystąpi awaria',
  'binomial.n': 'ile sesji sprawdzamy',
  'binomial.p': 'szansa awarii w jednej sesji',
  'geometric.p': 'szansa przycięcia przy jednym wejściu do Tunelu',
  'negativeBinomial.r': 'na który sukces czekamy; ułamkowe r opisuje, jak bardzo użytkownicy różnią się skłonnością do błędów',
  'negativeBinomial.p': 'szansa sukcesu w jednej próbie',
  'hypergeometric.total': 'ile sesji jest w całej puli',
  'hypergeometric.marked': 'ile sesji w puli ma błąd',
  'hypergeometric.draws': 'ile sesji kontrolujemy (losujemy bez zwracania)',
  'poisson.mean': 'średnia liczba błędów na minutę',
  'discreteUniform.min': 'najmniejszy numer serwera w puli',
  'discreteUniform.max': 'największy numer serwera w puli',
  'uniform.min': 'początek odcinka, z którego generator losuje liczbę',
  'uniform.max': 'koniec tego odcinka',
  'normal.mean': 'środek rozkładu; dla czasu klatki w ms sens mają tylko wartości dodatnie',
  'normal.sd': 'typowe odchylenie czasu klatki od średniej (ms)',
  'exponential.rate': 'średnia liczba błędów na minutę; średni odstęp między błędami to 1 / tempo',
  'gamma.shape': 'na które zdarzenie czekamy (dla liczb całkowitych); im większy, tym bardziej symetryczny',
  'gamma.scale': 'średni odstęp między kolejnymi teleportami (minuty)',
  'erlang.k': 'na który błąd czekamy',
  'erlang.rate': 'średnia liczba błędów na minutę',
  'logNormal.mu': 'średnia logarytmu czasu sesji; e do tej potęgi to mediana czasu',
  'logNormal.sigma': 'rozrzut logarytmu; im większy, tym dłuższy prawy ogon',
  'pareto.shape': 'grubość ogona: im mniejszy, tym częściej trafiają się olbrzymy; przy ≤ 1 średnia nie istnieje',
  'pareto.scale': 'najmniejszy możliwy ruch jednego użytkownika (MB)',
  'weibull.shape': 'poniżej 1 ryzyko odejścia maleje z czasem, 1 = stałe, powyżej 1 rośnie',
  'weibull.scale': 'czas (minuty), do którego odchodzi ok. 63% użytkowników',
  'beta.a': 'liczba sesji z awarią + 1',
  'beta.b': 'liczba sesji bez awarii + 1',
  'studentT.df': 'stopnie swobody (degrees of freedom): zwykle liczba pomiarów − 1; mało stopni → grube ogony',
  'chiSquared.df': 'ile kwadratów niezależnych liczb normalnych sumujemy',
  'fisherF.d1': 'stopnie swobody licznika: liczba stref − 1',
  'fisherF.d2': 'stopnie swobody mianownika: liczba pomiarów − liczba stref',
};

export function paramHint(id: DistributionId, key: string): string {
  return HINTS[`${id}.${key}`] ?? '';
}

export function defaultParams(id: DistributionId): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of catalogEntry(id).parameters) out[p.key] = p.value;
  return out;
}

/** Usuwa śmieci zmiennoprzecinkowe po przyciąganiu do kroku (0,1 × 3 → 0,3). */
function snap(v: number, min: number, step: number): number {
  const k = Math.round((v - min) / step);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)) + 1);
  return Number((min + k * step).toFixed(decimals));
}

/**
 * Doprowadza parametry do poprawnego stanu: brakujące → domyślne, przycięcie do zakresu suwaka i kroku,
 * a potem warunki między parametrami. `changed` = suwak, który właśnie ruszono — on „wygrywa”, pozostałe ustępują.
 */
export function normalizeParams(
  id: DistributionId,
  raw: Record<string, number>,
  changed?: string,
): Record<string, number> {
  const specs = catalogEntry(id).parameters;
  const out: Record<string, number> = {};
  for (const s of specs) {
    let v = raw[s.key];
    if (!Number.isFinite(v)) v = s.value;
    v = Math.min(s.max, Math.max(s.min, v));
    v = s.integer ? Math.round(v) : snap(v, s.min, s.step);
    out[s.key] = Math.min(s.max, Math.max(s.min, v));
  }
  const spec = (k: string) => specs.find((s) => s.key === k)!;
  if (id === 'uniform' || id === 'discreteUniform') {
    const step = id === 'uniform' ? spec('min').step : 0;
    // uniform: koniec > początek; discreteUniform: największa ≥ najmniejsza
    const bad = (): boolean => (id === 'uniform' ? out.max <= out.min : out.max < out.min);
    if (bad()) {
      if (changed === 'max') out.min = Math.max(spec('min').min, snap(out.max - step, spec('min').min, spec('min').step));
      else out.max = Math.min(spec('max').max, snap(out.min + step, spec('max').min, spec('max').step));
      if (bad()) out.min = snap(out.max - step, spec('min').min, spec('min').step);
    }
  }
  if (id === 'hypergeometric') {
    if (changed === 'marked' || changed === 'draws') {
      out.total = Math.max(out.total, out[changed]);
    }
    out.marked = Math.min(out.marked, out.total);
    out.draws = Math.min(out.draws, out.total);
  }
  return out;
}

export type BuildResult = { ok: true; dist: Distribution } | { ok: false; error: string };

export function buildDistribution(id: DistributionId, params: Record<string, number>): BuildResult {
  try {
    return { ok: true, dist: makeDistribution(id, params) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ───────────────────────────── liczby ─────────────────────────────

/** Liczba z sensowną liczbą cyfr: 1 234,5 · 16,7 · 0,0123; nieskończoność → „∞”. */
export function fmtSmart(x: number): string {
  if (Number.isNaN(x)) return NO_VALUE;
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  const a = Math.abs(x);
  if (a === 0) return '0';
  if (a >= 10000) return fmtInt(x);
  if (a >= 100) return fmtNum(x, 1);
  if (a >= 1) return fmtNum(x, 2);
  const digits = Math.min(6, Math.max(2, 2 - Math.floor(Math.log10(a))));
  return fmtNum(x, digits);
}

const f = fmtSmart;
/** Liczba w nawiasie, gdy ujemna (do podstawiania we wzorach): „(−2)”. */
const fp = (x: number): string => (x < 0 ? `(${f(x)})` : f(x));

// ───────────────────────────── momenty teoretyczne ─────────────────────────────

export interface MomentFormula {
  /** np. „wartość oczekiwana” */
  name: string;
  /** wzór słowami, np. „liczba prób × szansa sukcesu” */
  words: string;
  /** kolejne kroki z podstawionymi liczbami */
  filled: string[];
  /** wynik (może być Infinity albo NaN — wtedy jest `missing`) */
  value: number;
  /** wyjaśnienie, gdy wielkość nie istnieje albo jest nieskończona */
  missing?: string;
}

export interface Moments {
  mean: MomentFormula;
  variance: MomentFormula;
  sd: MomentFormula;
}

const MEAN = 'wartość oczekiwana';
const VAR = 'wariancja';

function m(name: string, words: string, filled: string[], value: number): MomentFormula {
  return { name, words, filled, value };
}
function missing(name: string, value: number, why: string): MomentFormula {
  return { name, words: '', filled: [], value, missing: why };
}

/** Wartość oczekiwana, wariancja i odchylenie standardowe — każde wzorem słownym z podstawionymi liczbami. */
export function theoryMoments(id: DistributionId, params: Record<string, number>): Moments {
  const P = normalizeParams(id, params);
  let mean: MomentFormula;
  let variance: MomentFormula;
  switch (id) {
    case 'bernoulli': {
      const { p } = P;
      mean = m(MEAN, 'szansa „tak”', [f(p)], p);
      variance = m(VAR, 'szansa „tak” × (1 − szansa „tak”)', [`${f(p)} × (1 − ${f(p)})`, `${f(p)} × ${f(1 - p)}`], p * (1 - p));
      break;
    }
    case 'binomial': {
      const { n, p } = P;
      mean = m(MEAN, 'liczba prób × szansa sukcesu', [`${f(n)} × ${f(p)}`], n * p);
      variance = m(VAR, 'liczba prób × szansa sukcesu × (1 − szansa sukcesu)', [`${f(n)} × ${f(p)} × (1 − ${f(p)})`, `${f(n)} × ${f(p)} × ${f(1 - p)}`], n * p * (1 - p));
      break;
    }
    case 'geometric': {
      const { p } = P;
      mean = m(MEAN, '1 / szansa sukcesu', [`1 / ${f(p)}`], 1 / p);
      variance = m(VAR, '(1 − szansa sukcesu) / szansa sukcesu²', [`(1 − ${f(p)}) / ${f(p)}²`, `${f(1 - p)} / ${f(p * p)}`], (1 - p) / (p * p));
      break;
    }
    case 'negativeBinomial': {
      const { r, p } = P;
      mean = m(MEAN, 'liczba sukcesów r × (1 − szansa sukcesu) / szansa sukcesu', [`${f(r)} × (1 − ${f(p)}) / ${f(p)}`, `${f(r)} × ${f(1 - p)} / ${f(p)}`], (r * (1 - p)) / p);
      variance = m(VAR, 'liczba sukcesów r × (1 − szansa sukcesu) / szansa sukcesu²', [`${f(r)} × ${f(1 - p)} / ${f(p)}²`, `${f(r * (1 - p))} / ${f(p * p)}`], (r * (1 - p)) / (p * p));
      break;
    }
    case 'hypergeometric': {
      const { total: N, marked: K, draws: d } = P;
      const share = K / N;
      mean = m(MEAN, 'losowanych × oznaczonych / wielkość puli', [`${f(d)} × ${f(K)} / ${f(N)}`], (d * K) / N);
      if (N <= 1) {
        variance = m(VAR, 'pula ma jedną sesję, więc nie ma rozrzutu', [], 0);
      } else {
        variance = m(
          VAR,
          'losowanych × udział oznaczonych × (1 − udział oznaczonych) × (pula − losowanych) / (pula − 1)',
          [`${f(d)} × ${f(share)} × ${f(1 - share)} × (${f(N)} − ${f(d)}) / (${f(N)} − 1)`, `${f(d)} × ${f(share)} × ${f(1 - share)} × ${f(N - d)} / ${f(N - 1)}`],
          (d * share * (1 - share) * (N - d)) / (N - 1),
        );
      }
      break;
    }
    case 'poisson': {
      const { mean: mu } = P;
      mean = m(MEAN, 'średnia liczba zdarzeń (parametr)', [f(mu)], mu);
      variance = m(VAR, 'średnia liczba zdarzeń (w rozkładzie Poissona wariancja równa się średniej)', [f(mu)], mu);
      break;
    }
    case 'discreteUniform': {
      const { min: a, max: b } = P;
      const k = b - a + 1;
      mean = m(MEAN, '(najmniejsza + największa) / 2', [`(${f(a)} + ${fp(b)}) / 2`, `${f(a + b)} / 2`], (a + b) / 2);
      variance = m(VAR, '(liczba wartości² − 1) / 12, gdzie liczba wartości = największa − najmniejsza + 1', [`((${f(b)} − ${fp(a)} + 1)² − 1) / 12`, `(${f(k)}² − 1) / 12`, `${f(k * k - 1)} / 12`], (k * k - 1) / 12);
      break;
    }
    case 'uniform': {
      const { min: a, max: b } = P;
      mean = m(MEAN, '(początek + koniec) / 2', [`(${f(a)} + ${fp(b)}) / 2`, `${f(a + b)} / 2`], (a + b) / 2);
      variance = m(VAR, '(koniec − początek)² / 12', [`(${f(b)} − ${fp(a)})² / 12`, `${f(b - a)}² / 12`, `${f((b - a) ** 2)} / 12`], (b - a) ** 2 / 12);
      break;
    }
    case 'normal': {
      const { mean: mu, sd } = P;
      mean = m(MEAN, 'średnia (parametr)', [f(mu)], mu);
      variance = m(VAR, 'odchylenie²', [`${f(sd)}²`], sd * sd);
      break;
    }
    case 'exponential': {
      const { rate } = P;
      mean = m(MEAN, '1 / tempo', [`1 / ${f(rate)}`], 1 / rate);
      variance = m(VAR, '1 / tempo²', [`1 / ${f(rate)}²`, `1 / ${f(rate * rate)}`], 1 / (rate * rate));
      break;
    }
    case 'gamma': {
      const { shape, scale } = P;
      mean = m(MEAN, 'kształt × skala', [`${f(shape)} × ${f(scale)}`], shape * scale);
      variance = m(VAR, 'kształt × skala²', [`${f(shape)} × ${f(scale)}²`, `${f(shape)} × ${f(scale * scale)}`], shape * scale * scale);
      break;
    }
    case 'erlang': {
      const { k, rate } = P;
      mean = m(MEAN, 'k / tempo', [`${f(k)} / ${f(rate)}`], k / rate);
      variance = m(VAR, 'k / tempo²', [`${f(k)} / ${f(rate)}²`, `${f(k)} / ${f(rate * rate)}`], k / (rate * rate));
      break;
    }
    case 'logNormal': {
      const { mu, sigma: s } = P;
      const e1 = mu + (s * s) / 2;
      mean = m(MEAN, 'e do potęgi (średnia logarytmu + odchylenie logarytmu² / 2)', [`e do potęgi (${f(mu)} + ${f(s)}² / 2)`, `e do potęgi ${f(e1)}`], Math.exp(e1));
      const a = Math.exp(s * s) - 1;
      const b = Math.exp(2 * mu + s * s);
      variance = m(
        VAR,
        '(e do potęgi odchylenie logarytmu² − 1) × e do potęgi (2 × średnia logarytmu + odchylenie logarytmu²)',
        [`(e do potęgi ${f(s * s)} − 1) × e do potęgi (2 × ${fp(mu)} + ${f(s * s)})`, `${f(a)} × ${f(b)}`],
        a * b,
      );
      break;
    }
    case 'pareto': {
      const { shape: k, scale: x0 } = P;
      mean = k > 1
        ? m(MEAN, 'kształt × najmniejsza wartość / (kształt − 1)', [`${f(k)} × ${f(x0)} / (${f(k)} − 1)`, `${f(k * x0)} / ${f(k - 1)}`], (k * x0) / (k - 1))
        : missing(MEAN, Infinity, `nieskończona: kształt ${f(k)} ≤ 1 — ogon jest tak ciężki, że średnia nie ma skończonej wartości`);
      variance = k > 2
        ? m(VAR, 'najmniejsza wartość² × kształt / ((kształt − 1)² × (kształt − 2))', [`${f(x0)}² × ${f(k)} / ((${f(k)} − 1)² × (${f(k)} − 2))`, `${f(x0 * x0 * k)} / (${f((k - 1) ** 2)} × ${f(k - 2)})`], (x0 * x0 * k) / ((k - 1) ** 2 * (k - 2)))
        : missing(VAR, Infinity, `nieskończona: kształt ${f(k)} ≤ 2`);
      break;
    }
    case 'weibull': {
      const { shape: k, scale: l } = P;
      const g1 = gammaFunction(1 + 1 / k);
      const g2 = gammaFunction(1 + 2 / k);
      mean = m(MEAN, 'skala × funkcja gamma (gamma function) z (1 + 1 / kształt)', [`${f(l)} × gamma(${f(1 + 1 / k)})`, `${f(l)} × ${f(g1)}`], l * g1);
      variance = m(
        VAR,
        'skala² × (gamma z (1 + 2 / kształt) − (gamma z (1 + 1 / kształt))²)',
        [`${f(l)}² × (gamma(${f(1 + 2 / k)}) − gamma(${f(1 + 1 / k)})²)`, `${f(l * l)} × (${f(g2)} − ${f(g1)}²)`, `${f(l * l)} × ${f(g2 - g1 * g1)}`],
        l * l * (g2 - g1 * g1),
      );
      break;
    }
    case 'beta': {
      const { a, b } = P;
      mean = m(MEAN, 'a / (a + b)', [`${f(a)} / (${f(a)} + ${f(b)})`, `${f(a)} / ${f(a + b)}`], a / (a + b));
      variance = m(VAR, 'a × b / ((a + b)² × (a + b + 1))', [`${f(a)} × ${f(b)} / (${f(a + b)}² × ${f(a + b + 1)})`, `${f(a * b)} / (${f((a + b) ** 2)} × ${f(a + b + 1)})`], (a * b) / ((a + b) ** 2 * (a + b + 1)));
      break;
    }
    case 'studentT': {
      const { df } = P;
      mean = df > 1
        ? m(MEAN, '0 (rozkład jest symetryczny wokół zera)', [], 0)
        : missing(MEAN, NaN, `nie istnieje: przy ${f(df)} ≤ 1 stopniu swobody ogony są zbyt ciężkie`);
      variance = df > 2
        ? m(VAR, 'stopnie swobody / (stopnie swobody − 2)', [`${f(df)} / (${f(df)} − 2)`, `${f(df)} / ${f(df - 2)}`], df / (df - 2))
        : df > 1
          ? missing(VAR, Infinity, `nieskończona: stopni swobody ${f(df)} ≤ 2`)
          : missing(VAR, NaN, 'nie istnieje, bo nie istnieje nawet średnia');
      break;
    }
    case 'chiSquared': {
      const { df } = P;
      mean = m(MEAN, 'stopnie swobody', [f(df)], df);
      variance = m(VAR, '2 × stopnie swobody', [`2 × ${f(df)}`], 2 * df);
      break;
    }
    case 'fisherF': {
      const { d1, d2 } = P;
      mean = d2 > 2
        ? m(MEAN, 'st. swobody mianownika / (st. swobody mianownika − 2)', [`${f(d2)} / (${f(d2)} − 2)`, `${f(d2)} / ${f(d2 - 2)}`], d2 / (d2 - 2))
        : missing(MEAN, Infinity, `nieskończona: stopni swobody mianownika ${f(d2)} ≤ 2`);
      variance = d2 > 4
        ? m(
            VAR,
            '2 × mianownik² × (licznik + mianownik − 2) / (licznik × (mianownik − 2)² × (mianownik − 4)), gdzie licznik i mianownik to ich stopnie swobody',
            [`2 × ${f(d2)}² × (${f(d1)} + ${f(d2)} − 2) / (${f(d1)} × (${f(d2)} − 2)² × (${f(d2)} − 4))`, `${f(2 * d2 * d2 * (d1 + d2 - 2))} / ${f(d1 * (d2 - 2) ** 2 * (d2 - 4))}`],
            (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) ** 2 * (d2 - 4)),
          )
        : d2 > 2
          ? missing(VAR, Infinity, `nieskończona: stopni swobody mianownika ${f(d2)} ≤ 4`)
          : missing(VAR, NaN, 'nie istnieje, bo średnia jest nieskończona');
      break;
    }
    default:
      throw new Error(`Piaskownica: rozkład ${id} nie ma suwaków`);
  }
  let sd: MomentFormula;
  if (variance.missing) {
    sd = missing('odchylenie standardowe', variance.value, Number.isNaN(variance.value) ? 'nie istnieje' : 'nieskończone, bo wariancja jest nieskończona');
  } else {
    sd = m('odchylenie standardowe', 'pierwiastek z wariancji', [`pierwiastek z ${f(variance.value)}`], Math.sqrt(variance.value));
  }
  return { mean, variance, sd };
}

/** „nazwa = słowa = liczby = wynik”; powtórzone sąsiednie kawałki znikają (np. „= 4 = 4”). */
export function formulaText(mf: MomentFormula): string {
  if (mf.missing) return `${mf.name}: ${mf.missing}`;
  const parts = [mf.name, mf.words, ...mf.filled, f(mf.value)].filter((p) => p !== '');
  const out: string[] = [];
  for (const p of parts) if (out[out.length - 1] !== p) out.push(p);
  return out.join(' = ');
}

// ───────────────────────────── próba ─────────────────────────────

/** n wartości z rozkładu; to samo ziarno → ta sama próba. */
export function drawSample(dist: Distribution, n: number, seed: number): Float64Array {
  return dist.sampleMany(new Rng(seed), n);
}

/** Ziarno z pola tekstowego: liczba całkowita ≥ 0, inaczej null. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,15}$/.test(t)) return null;
  return Number(t);
}

export interface SampleSummary {
  n: number;
  sum: number;
  mean: number;
  /** suma kwadratów odchyleń od średniej */
  ss: number;
  /** wariancja z próby z dzielnikiem n − 1 */
  variance: number;
  sd: number;
  min: number;
  max: number;
}

export function sampleSummary(xs: ArrayLike<number>): SampleSummary {
  const n = xs.length;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    sum += xs[i];
    if (xs[i] < min) min = xs[i];
    if (xs[i] > max) max = xs[i];
  }
  const mean = n > 0 ? sum / n : NaN;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (xs[i] - mean) ** 2;
  const variance = n > 1 ? ss / (n - 1) : NaN;
  return { n, sum, mean, ss, variance, sd: Math.sqrt(variance), min, max };
}

/** Wzory słowne średniej i odchylenia z próby z podstawionymi liczbami. */
export function sampleFormulas(s: SampleSummary): { mean: string; sd: string } {
  return {
    mean: `średnia z próby = suma wartości / liczba wartości = ${f(s.sum)} / ${fmtInt(s.n)} = ${f(s.mean)}`,
    sd:
      `odchylenie z próby = pierwiastek z (suma kwadratów odchyleń od średniej / (liczba wartości − 1)) = ` +
      `pierwiastek z (${f(s.ss)} / ${fmtInt(s.n - 1)}) = pierwiastek z ${f(s.variance)} = ${f(s.sd)}`,
  };
}

export interface MeanComparison {
  /** wzór słowny błędu standardowego (pusty, gdy teoretyczne odchylenie nie istnieje) */
  seText: string;
  /** krótki werdykt słowny */
  verdict: string;
  /** różnica w błędach standardowych (NaN, gdy się nie da) */
  z: number;
}

/** Do ilu błędów standardowych różnica to zwykły szum; powyżej Z_RARE — bardzo rzadka. */
export const Z_NOISE = 2;
export const Z_RARE = 3;

/** Szansa, że średnia z próby odejdzie od wartości oczekiwanej o więcej niż z błędów standardowych (obie strony, przybliżenie dzwonem). */
export const twoSidedTail = (z: number): number => 2 * (1 - normalCdf(z));

/** Czy różnica między średnią z próby a wartością oczekiwaną to zwykły szum losowania. */
export function compareMean(s: SampleSummary, mean: number, sd: number): MeanComparison {
  if (!Number.isFinite(mean)) {
    return {
      seText: '',
      verdict: 'Wartość oczekiwana nie istnieje (albo jest nieskończona), więc średnia z próby nie ma do czego zmierzać — zmień ziarno albo n i zobacz, jak skacze.',
      z: NaN,
    };
  }
  if (!Number.isFinite(sd)) {
    return {
      seText: '',
      verdict: 'Teoretyczne odchylenie jest nieskończone: pojedyncze olbrzymy przesuwają średnią z próby nawet przy dużym n, a odchylenie z próby nie uspokaja się. Zmień ziarno i porównaj.',
      z: NaN,
    };
  }
  const se = sd / Math.sqrt(s.n);
  const diff = s.mean - mean;
  const seText = `błąd standardowy średniej (standard error) = odchylenie teoretyczne / pierwiastek z liczby wartości = ${f(sd)} / pierwiastek z ${fmtInt(s.n)} = ${f(se)}`;
  if (se === 0) {
    return { seText, verdict: 'Rozkład nie ma rozrzutu — każda wartość jest taka sama, więc średnia z próby trafia dokładnie.', z: 0 };
  }
  const z = diff / se;
  const az = Math.abs(z);
  const head = `Średnia z próby różni się od wartości oczekiwanej o ${f(Math.abs(diff))}, czyli o ${fmtFixed(az, 1)} błędu standardowego.`;
  const pNoise = twoSidedTail(Z_NOISE);
  const pRare = twoSidedTail(Z_RARE);
  const tail =
    az <= Z_NOISE
      ? ` To zwykły szum losowania (do ok. ${fmtInt(Z_NOISE)} błędów standardowych zdarza się w ${fmtInt((1 - pNoise) * 100)} próbach na 100).`
      : az <= Z_RARE
        ? ` To trochę dużo, ale różnica powyżej ${fmtInt(Z_NOISE)} błędów zdarza się mniej więcej raz na ${fmtInt(1 / pNoise)} ${plural(Math.round(1 / pNoise), 'próbę', 'próby', 'prób')}, a powyżej ${fmtInt(Z_RARE)} — raz na ${fmtInt(1 / pRare)}. Spróbuj innego ziarna.`
        : ' To bardzo rzadkie przy tym rozkładzie — przy skośnych rozkładach i małym n średnia z próby bywa jednak mniej „normalna”. Spróbuj większego n.';
  return { seText, verdict: head + tail, z };
}

// ───────────────────────────── wykres ─────────────────────────────

export interface Bin {
  /** początek i koniec słupka na osi x (dla dyskretnych: k − ½ … k + w − ½) */
  x0: number;
  x1: number;
  /** wysokość z próby: gęstość (ciągłe) albo odsetek na jedną wartość (dyskretne) */
  observed: number;
  /** ta sama wielkość z rozkładu teoretycznego */
  theory: number;
  count: number;
}

export interface PlotData {
  kind: 'discrete' | 'continuous';
  lo: number;
  hi: number;
  bins: Bin[];
  /** ciągłe: punkty krzywej gęstości; dyskretne (w = 1): punkty (k, szansa) */
  curve: Array<{ x: number; y: number }>;
  /** dyskretne: ile sąsiednich wartości łączy jeden słupek */
  groupWidth: number;
  /** górna granica osi y */
  yTop: number;
  /** czy krzywa wychodzi ponad yTop (gęstość nieograniczona przy brzegu) */
  clipped: boolean;
  outsideLow: number;
  outsideHigh: number;
}

/** Okno osi x: ciągłe — kwantyle 0,3% i 99,7% przycięte do nośnika i do „6 rozstępów ćwiartkowych” od kwartyli. */
export function plotWindow(dist: Distribution): { lo: number; hi: number } {
  const [s0, s1] = dist.support;
  if (dist.kind === 'discrete') {
    let lo = dist.quantile(0.001);
    let hi = dist.quantile(0.999);
    if (!Number.isFinite(lo)) lo = s0;
    if (!Number.isFinite(hi)) hi = lo + 1;
    if (hi <= lo) {
      if (lo > s0) lo -= 1;
      else hi = lo + 1;
    }
    return { lo, hi };
  }
  const q1 = dist.quantile(0.25);
  const q3 = dist.quantile(0.75);
  const iqr = q3 - q1;
  const lo = Number.isFinite(s0) ? s0 : Math.max(dist.quantile(0.003), q1 - 6 * iqr);
  let hi = Number.isFinite(s1) ? s1 : Math.min(dist.quantile(0.997), q3 + 6 * iqr);
  if (!(hi > lo)) hi = lo + 1;
  return { lo, hi };
}

/** Liczba słupków histogramu ciągłego (reguła Rice’a: 2 × pierwiastek trzeciego stopnia z n), od 8 do 50. */
export function binCount(n: number): number {
  return Math.min(50, Math.max(8, Math.round(2 * Math.cbrt(n))));
}

export function plotData(dist: Distribution, xs: ArrayLike<number>, curvePoints = 240): PlotData {
  const { lo, hi } = plotWindow(dist);
  const n = xs.length;
  const bins: Bin[] = [];
  let outsideLow = 0;
  let outsideHigh = 0;
  const curve: Array<{ x: number; y: number }> = [];
  let groupWidth = 1;
  let yTop: number;
  let clipped = false;

  if (dist.kind === 'discrete') {
    const values = hi - lo + 1;
    groupWidth = Math.ceil(values / MAX_BARS);
    const w = groupWidth;
    const nb = Math.ceil(values / w);
    const counts = new Array<number>(nb).fill(0);
    for (let i = 0; i < n; i++) {
      const v = xs[i];
      if (v < lo) outsideLow++;
      else if (v > hi) outsideHigh++;
      else counts[Math.floor((v - lo) / w)]++;
    }
    for (let b = 0; b < nb; b++) {
      const k0 = lo + b * w;
      const k1 = Math.min(hi, k0 + w - 1);
      let mass = 0;
      for (let k = k0; k <= k1; k++) mass += dist.density(k);
      const width = k1 - k0 + 1;
      bins.push({ x0: k0 - 0.5, x1: k1 + 0.5, count: counts[b], observed: n > 0 ? counts[b] / (n * width) : 0, theory: mass / width });
      if (w === 1) curve.push({ x: k0, y: dist.density(k0) });
    }
    const top = Math.max(...bins.map((b) => Math.max(b.observed, b.theory)));
    yTop = top > 0 ? top * 1.08 : 1;
    return { kind: 'discrete', lo, hi, bins, curve, groupWidth, yTop, clipped, outsideLow, outsideHigh };
  }

  const nb = binCount(n);
  const width = (hi - lo) / nb;
  const counts = new Array<number>(nb).fill(0);
  for (let i = 0; i < n; i++) {
    const v = xs[i];
    if (v < lo) outsideLow++;
    else if (v > hi) outsideHigh++;
    else counts[Math.min(nb - 1, Math.floor((v - lo) / width))]++;
  }
  for (let b = 0; b < nb; b++) {
    const x0 = lo + b * width;
    const x1 = b === nb - 1 ? hi : x0 + width;
    const mass = dist.cdf(x1) - dist.cdf(x0);
    bins.push({ x0, x1, count: counts[b], observed: n > 0 ? counts[b] / (n * (x1 - x0)) : 0, theory: mass / (x1 - x0) });
  }
  // krzywa w środkach małych odcinków — omija nieskończoną gęstość dokładnie na brzegu nośnika
  const dx = (hi - lo) / curvePoints;
  for (let i = 0; i <= curvePoints; i++) {
    const x = i === 0 ? lo + dx / 4 : i === curvePoints ? hi - dx / 4 : lo + i * dx;
    const y = dist.density(x);
    curve.push({ x, y: Number.isFinite(y) ? y : 0 });
  }
  const ys = curve.map((p) => p.y).sort((a, b) => a - b);
  const curveMax = ys[ys.length - 1];
  const p90 = ys[Math.floor(0.9 * (ys.length - 1))];
  const curveCap = Math.min(curveMax, 3 * p90);
  clipped = curveMax > curveCap;
  const histMax = Math.max(...bins.map((b) => b.observed));
  const top = Math.max(curveCap, Math.min(histMax, clipped ? 3 * curveCap : histMax));
  yTop = top > 0 ? top * 1.08 : 1;
  if (curveMax > yTop) clipped = true;
  return { kind: 'continuous', lo, hi, bins, curve, groupWidth, yTop, clipped, outsideLow, outsideHigh };
}
