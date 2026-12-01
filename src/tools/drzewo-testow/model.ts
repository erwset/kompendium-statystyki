/**
 * Drzewo wyboru testu — czyste obliczenia (bez DOM).
 *
 * Źródłem drzewa jest lekcja 7.14 (poziomy, reguła liścia, scenariusze); tu dochodzą:
 *   pathOf / nextLevel / optionsFor      — pytania po kolei, ścieżka wyborów z cofaniem,
 *   resultFor                             — karta (karty) części 8 + uwagi z odnośnikami,
 *   textSegments / refsIn                 — rozpoznawanie numerów lekcji w tekście uwag,
 *   searchCards                           — wyszukiwarka po nazwie testu (polskiej, angielskiej, z Pythona),
 *   drawScenario / scenarioVerdict        — ćwiczenie: losowa sytuacja ze Stacji (z ziarnem),
 *   smallCounts                           — reguła „małych liczb” (oczekiwana < 5) dla tabeli 2×2.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import {
  EMPTY_PATH,
  LEVELS,
  LEVEL_IDS,
  SCENARIOS,
  SMALL_EXPECTED,
  cardQuestion,
  leafFor,
  relevant,
  type Leaf,
  type LevelId,
  type Path,
  type Scenario,
} from '../../lessons/7.14/model';
import { entriesOfPart, getEntry, type RegistryEntry } from '../../lessons/registry';
import { Rng } from '../../stats/rng';

export { LEVELS, LEVEL_IDS, EMPTY_PATH, type LevelId, type Path };

// ───────────────────────────── pytania i ścieżka ─────────────────────────────

/** Jedno zdanie „dlaczego to pytanie” dla każdego poziomu drzewa. */
export const WHY: Record<LevelId, string> = {
  typ: 'Typ danych wybiera rodzinę testów: dla liczb porównujemy średnie albo rozkłady, dla tak–nie odsetki, dla zliczeń tempo na godzinę.',
  cel: 'Te same dane mogą odpowiadać na różne pytania — porównanie grup, zgodność z rozkładem, zależność i trend to różne testy.',
  grupy: 'Pary (te same jednostki przed i po) usuwają różnice między jednostkami, a przy trzech i więcej grupach porównywanie parami mnoży fałszywe alarmy.',
  miara: 'Test odpowiada na pytanie o jedną miarę: średnia, „zwykle większe”, mediana i p95 to różne pytania i różne karty.',
  jednostka: 'Testy zakładają niezależne jednostki; próbki z jednej sesji są do siebie podobne i udają dużą próbę.',
};

/** Krótka podpowiedź do każdej odpowiedzi (przykład ze Stacji). */
export const HINT: Record<LevelId, Record<string, string>> = {
  typ: {
    ciagla: 'np. czas klatki w ms, długość sesji',
    taknie: 'np. czy sesja skończyła się awarią',
    zliczenie: 'np. liczba błędów renderowania w godzinach gry',
    kategoria: 'np. strefa startowa, klasa sprzętu',
    przezycie: 'np. czas do porzucenia gry, część graczy wciąż gra',
    przestrzen: 'np. pozycje graczy w Arenie, kierunek patrzenia',
  },
  cel: {
    porownac: 'np. przed i po wdrożeniu, build A kontra B',
    norma: 'np. średni czas klatki kontra cel z wymagań wydajności',
    zgodnosc: 'np. czy liczba zdarzeń na minutę ma rozkład Poissona',
    zaleznosc: 'np. ping kontra czas klatki',
    trend: 'np. czy minutowy FPS spada w ciągu doby',
    uklad: 'np. czy gracze skupiają się w części Areny',
  },
  grupy: {
    jedna: 'jedna próba i liczba odniesienia',
    dwie: 'różne sesje w każdej grupie',
    pary: 'każda jednostka ma wartość przed i po',
    wiele: 'np. trzy klasy sprzętu',
  },
  miara: {
    srednia: 'setki jednostek albo kształt zbliżony do dzwonu',
    'srednia-ogon': 'kilkanaście jednostek, kilka bardzo dużych wartości',
    zwykle: 'czy losowa wartość z jednej grupy częściej wygrywa',
    percentyl: 'mediana albo ogon: p95, p99',
    rozklad: 'kształt, nie tylko środek',
    odsetek: `oczekiwanych zdarzeń w każdej komórce co najmniej ${fmtInt(SMALL_EXPECTED)}`,
    male: `oczekiwanych zdarzeń w którejś komórce mniej niż ${fmtInt(SMALL_EXPECTED)}`,
  },
  jednostka: {
    niezalezne: 'jeden wiersz na sesję, gracza albo sektor',
    probki: 'wiele próbek czasu klatki z każdej sesji',
    gracze: 'ten sam gracz ma wiele sesji',
    szereg: 'kolejne minuty jednego zapisu',
  },
};

/** Jakie miary mają sens dla typu danych (reszta odpowiedzi jest ukryta). */
export const MEASURES_FOR_TYPE: Record<string, readonly string[]> = {
  ciagla: ['srednia', 'srednia-ogon', 'zwykle', 'percentyl', 'rozklad'],
  taknie: ['odsetek', 'male'],
};

export interface Choice {
  level: LevelId;
  option: string;
}

/** Ścieżka z listy wyborów (późniejszy wybór tego samego poziomu wygrywa). */
export function pathOf(choices: readonly Choice[]): Path {
  const p: Path = { ...EMPTY_PATH };
  for (const c of choices) p[c.level] = c.option;
  return p;
}

/** Następne pytanie: pierwszy istotny poziom bez odpowiedzi; null — ścieżka pełna. */
export function nextLevel(p: Path): LevelId | null {
  for (const l of LEVEL_IDS) if (relevant(l, p) && !p[l]) return l;
  return null;
}

/** Wszystkie pełne ścieżki, które przedłużają daną (nieistotne poziomy zostają puste). */
export function completions(p: Path): Path[] {
  const l = nextLevel(p);
  if (!l) return [p];
  return LEVELS[l].options.filter((o) => optionAllowed(l, o.id, p)).flatMap((o) => completions({ ...p, [l]: o.id }));
}

function optionAllowed(level: LevelId, id: string, p: Path): boolean {
  if (level !== 'miara') return true;
  return (MEASURES_FOR_TYPE[p.typ] ?? []).includes(id);
}

export interface OptionInfo {
  id: string;
  label: string;
  hint: string;
  /** Czy którakolwiek dalsza droga kończy się kartą części 8. */
  reachable: boolean;
}

/** Odpowiedzi do pokazania na danym poziomie (miary niepasujące do typu danych są ukryte). */
export function optionsFor(level: LevelId, p: Path): OptionInfo[] {
  return LEVELS[level].options
    .filter((o) => optionAllowed(level, o.id, p))
    .map((o) => ({
      id: o.id,
      label: o.label,
      hint: HINT[level][o.id] ?? '',
      reachable: completions({ ...p, [level]: o.id }).some((c) => leafFor(c).card !== null),
    }));
}

/** Pytanie bez numeru („Typ danych”). */
export const levelTitle = (l: LevelId): string => LEVELS[l].title.replace(/^\d+\.\s*/, '');

// ───────────────────────────── wynik ─────────────────────────────

export interface CardInfo {
  id: string;
  title: string;
  /** Jedno zdanie: na co odpowiada karta. */
  question: string;
}

export function cardInfo(id: string): CardInfo {
  const e = getEntry(id);
  if (!e) throw new Error(`drzewo-testow: brak lekcji ${id} w rejestrze`);
  return { id, title: e.title, question: questionOf(e) };
}

function questionOf(e: RegistryEntry): string {
  if (e.part === 8 && e.scene.startsWith('Pytanie: ')) return cardQuestion(e.id);
  return e.scene.split(/(?<=[.?!])\s/)[0];
}

const REF_RE = /\b(\d{1,2}\.(?:[A-J]|S)?\d{1,2})\b/g;

/** Numery lekcji z rejestru, które padają w tekście (w kolejności, bez powtórzeń). */
export function refsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(REF_RE)) if (getEntry(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}

export type Segment = { text: string } | { ref: string };

/** Tekst pocięty na zwykłe kawałki i numery lekcji (do odnośników w widoku). */
export function textSegments(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(REF_RE)) {
    if (!getEntry(m[1])) continue;
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ ref: m[1] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export interface Result {
  leaf: Leaf;
  /** Karta główna albo null (wtedy `leaf.reason`). */
  main: CardInfo | null;
  /** Inne karty części 8 wskazane w uwagach (np. Mood i bootstrap przy medianie). */
  related: CardInfo[];
  /** Lekcje spoza części 8 wskazane w uwagach albo w powodzie braku karty. */
  lessons: CardInfo[];
}

export function resultFor(p: Path): Result {
  const leaf = leafFor(p);
  const ids = refsIn([leaf.reason, ...leaf.notes].join(' ')).filter((id) => id !== leaf.card);
  return {
    leaf,
    main: leaf.card ? cardInfo(leaf.card) : null,
    related: ids.filter((id) => id.startsWith('8.')).map(cardInfo),
    lessons: ids.filter((id) => !id.startsWith('8.')).map(cardInfo),
  };
}

// ───────────────────────────── wyszukiwarka ─────────────────────────────

/** Nazwy angielskie i funkcje Pythona (scipy.stats, statsmodels, lifelines) do wyszukiwania. */
export const ALIASES: Record<string, { en: string; py?: string }> = {
  '8.A1': { en: 'one-sample z-test' },
  '8.A2': { en: 'one-sample t-test', py: 'ttest_1samp' },
  '8.A3': { en: 'sign test', py: 'binomtest' },
  '8.A4': { en: 'Wilcoxon signed-rank test', py: 'wilcoxon' },
  '8.A5': { en: 'exact binomial test', py: 'binomtest' },
  '8.A6': { en: 'one-proportion z-test', py: 'proportions_ztest' },
  '8.A7': { en: 'Poisson rate test', py: 'poisson' },
  '8.A8': { en: 'chi-square test for variance' },
  '8.B1': { en: 'permutation test', py: 'permutation_test' },
  '8.B2': { en: 'bootstrap test', py: 'bootstrap' },
  '8.B3': { en: "Welch's t-test", py: 'ttest_ind equal_var=False' },
  '8.B4': { en: "Student's t-test", py: 'ttest_ind' },
  '8.B5': { en: 'Mann-Whitney U test', py: 'mannwhitneyu' },
  '8.B6': { en: 'Brunner-Munzel test', py: 'brunnermunzel' },
  '8.B7': { en: "Mood's median test", py: 'median_test' },
  '8.B8': { en: 'two-sample Kolmogorov-Smirnov test, KS', py: 'ks_2samp' },
  '8.B9': { en: 'percentile (quantile) test, bootstrap of p95' },
  '8.B10': { en: 'two-proportion z-test', py: 'proportions_ztest' },
  '8.B11': { en: 'chi-square test 2x2', py: 'chi2_contingency' },
  '8.B12': { en: "Fisher's exact test", py: 'fisher_exact' },
  '8.B13': { en: 'Poisson rate ratio test', py: 'poisson_means_test' },
  '8.B14': { en: "F-test, Levene's test, Brown-Forsythe test", py: 'levene' },
  '8.C0': { en: 'paired vs independent samples' },
  '8.C1': { en: 'paired t-test', py: 'ttest_rel' },
  '8.C2': { en: 'Wilcoxon signed-rank test (paired)', py: 'wilcoxon' },
  '8.C3': { en: 'paired sign test', py: 'binomtest' },
  '8.C4': { en: 'paired permutation test', py: 'permutation_test' },
  '8.C5': { en: "McNemar's test", py: 'mcnemar' },
  '8.D1': { en: 'one-way ANOVA', py: 'f_oneway' },
  '8.D2': { en: "Welch's ANOVA", py: 'anova_oneway' },
  '8.D3': { en: 'Kruskal-Wallis test', py: 'kruskal' },
  '8.D4': { en: 'post hoc tests: Tukey HSD, Dunn, Games-Howell', py: 'tukey_hsd' },
  '8.D5': { en: 'two-way ANOVA, interaction', py: 'anova_lm' },
  '8.D6': { en: 'repeated measures ANOVA, Friedman test', py: 'friedmanchisquare' },
  '8.D7': { en: "Cochran's Q test", py: 'cochrans_q' },
  '8.D8': { en: 'chi-square test of independence, contingency table', py: 'chi2_contingency' },
  '8.D9': { en: 'Cochran-Armitage trend test' },
  '8.E1': { en: 'chi-square goodness-of-fit test', py: 'chisquare' },
  '8.E2': { en: 'one-sample Kolmogorov-Smirnov test, KS', py: 'kstest' },
  '8.E3': { en: 'Anderson-Darling test', py: 'anderson' },
  '8.E4': { en: 'Shapiro-Wilk test, Lilliefors test, normality test', py: 'shapiro' },
  '8.F1': { en: 'Pearson correlation test', py: 'pearsonr' },
  '8.F2': { en: 'Spearman and Kendall rank correlation', py: 'spearmanr kendalltau' },
  '8.F3': { en: 'permutation test of association', py: 'permutation_test' },
  '8.F4': { en: 'point-biserial correlation', py: 'pointbiserialr' },
  '8.F5': { en: 'Mantel test' },
  '8.G1': { en: 'runs test (Wald-Wolfowitz)' },
  '8.G2': { en: 'autocorrelation, Ljung-Box test', py: 'acorr_ljungbox' },
  '8.G3': { en: 'Durbin-Watson test', py: 'durbin_watson' },
  '8.G4': { en: 'Mann-Kendall trend test' },
  '8.G5': { en: 'stationarity tests: ADF, KPSS', py: 'adfuller kpss' },
  '8.G6': { en: 'change point tests: CUSUM, Pettitt' },
  '8.G7': { en: 'Chow test' },
  '8.H1': { en: 'quadrat count test, complete spatial randomness' },
  '8.H2': { en: 'Clark-Evans nearest neighbour test' },
  '8.H3': { en: "Ripley's K function, Monte Carlo envelope" },
  '8.H4': { en: "Moran's I" },
  '8.H5': { en: 'Getis-Ord Gi*, hot spots' },
  '8.H6': { en: 'comparison of two density maps' },
  '8.H7': { en: "Hotelling's T-squared, energy distance" },
  '8.H8': { en: 'Rayleigh test, circular statistics' },
  '8.I1': { en: 'Kaplan-Meier estimator', py: 'KaplanMeierFitter' },
  '8.I2': { en: 'log-rank test', py: 'logrank_test' },
  '8.I3': { en: 'Cox proportional hazards model', py: 'CoxPHFitter' },
  '8.J1': { en: "Grubbs' test, outliers" },
};

/** Małe litery, bez polskich znaków, znaki przestankowe → spacje. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|\s)\.+|\.+(?=\s|$)/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export interface SearchHit extends CardInfo {
  en: string;
  py?: string;
  score: number;
}

/** Wszystkie karty części 8 (z lekcjami wprowadzającymi, np. 8.C0). */
export const PART8: readonly CardInfo[] = entriesOfPart(8).map((e) => ({ id: e.id, title: e.title, question: questionOf(e) }));

/**
 * Wyszukiwanie po nazwie testu: każde słowo zapytania musi wystąpić w numerze, nazwie polskiej, angielskiej,
 * nazwie funkcji Pythona albo w pytaniu karty. Wyżej: trafienia w numer i nazwę, niżej: w samo pytanie.
 */
export function searchCards(query: string): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const tokens = q.split(' ');
  const last = tokens[tokens.length - 1];
  const hits: SearchHit[] = [];
  PART8.forEach((c, order) => {
    const a = ALIASES[c.id] ?? { en: '' };
    const fields = {
      id: normalize(c.id),
      title: normalize(c.title),
      names: normalize(`${a.en} ${a.py ?? ''}`),
      question: normalize(c.question),
    };
    const all = Object.values(fields).join(' ');
    if (!tokens.every((t) => tokenMatches(t, all))) return;
    let score = 0;
    if (fields.id === q) score += 1000;
    if (fields.title === q || fields.title.startsWith(`${q} `)) score += 300;
    else if (` ${fields.title} `.includes(` ${q} `)) score += 200;
    else if (last.length >= MIN_PREFIX && fields.title.includes(q)) score += 150;
    if (tokens.every((t) => tokenMatches(t, fields.title))) score += 100;
    if (tokens.every((t) => tokenMatches(t, fields.names))) score += 50;
    if (tokens.some((t) => fields.id.startsWith(t))) score += 20;
    hits.push({ ...c, en: a.en, py: a.py, score: score - order / 1000 });
  });
  return hits.sort((x, y) => y.score - x.score);
}

/** Słowo krótsze niż tyle znaków musi pasować jako całe słowo (inaczej „t” trafia w każde „t” w tekście). */
const MIN_PREFIX = 2;
/** Od tej długości słowo porównujemy rdzeniem (bez końcowych samogłosek): „mediana” → „median” trafia w „mediany”. */
const STEM_FROM = 5;
const STEM_MIN = 4;

/** Rdzeń słowa zapytania: polska odmiana zmienia głównie końcówkę samogłoskową („korelacja” → „korelacj”). */
export function stemOf(t: string): string {
  if (t.length < STEM_FROM) return t;
  const s = t.replace(/[aeiouy]+$/, '');
  return s.length >= STEM_MIN ? s : t;
}

/** Czy słowo zapytania występuje w tekście (znormalizowanym): krótkie jako całe słowo, długie rdzeniem, także bez spacji. */
export function tokenMatches(t: string, text: string): boolean {
  if (t.length < MIN_PREFIX) return ` ${text} `.includes(` ${t} `);
  const s = stemOf(t);
  return text.includes(s) || text.replace(/ /g, '').includes(s);
}

// ───────────────────────────── ćwiczenie: losowa sytuacja ─────────────────────────────

export const DEFAULT_SEED = 1;
/** Strumień generatora dla ćwiczenia (inne strumienie w kompendium nie kolidują). */
export const STREAM_SCENARIO = 14;

export interface DrawnScenario {
  scenario: Scenario;
  numbers: number[];
  text: string;
}

/** Losuje jedną z dwunastu sytuacji lekcji 7.14 i jej przebranie liczbowe. To samo ziarno → ta sama sytuacja. */
export function drawScenario(seed: number): DrawnScenario {
  const r = new Rng(Math.max(0, Math.floor(seed)), STREAM_SCENARIO);
  const scenario = SCENARIOS[r.int(0, SCENARIOS.length - 1)];
  const numbers = scenario.vary(r);
  return { scenario, numbers, text: scenario.text(numbers) };
}

export interface Verdict {
  ok: boolean;
  /** Karta, do której prowadzi ścieżka (null — brak karty). */
  got: string | null;
  want: string;
}

export function scenarioVerdict(s: Scenario, p: Path): Verdict {
  const got = leafFor(p).card;
  return { ok: got === s.card, got, want: s.card };
}

// ───────────────────────────── reguła małych liczb (2×2) ─────────────────────────────

/** Kalkulator 2×2 („awarie przed / sesje przed / awarie po / sesje po”) ma sens tylko dla dwóch niezależnych grup. */
export function showsSmallCountsCalc(p: Path): boolean {
  return p.typ === 'taknie' && p.cel === 'porownac' && p.grupy === 'dwie';
}

/** Jak rozpoznać małe liczby w gałęziach tak–nie bez tabeli 2×2 (jedna próba, pary, wiele grup). */
export function smallCountsHint(p: Path): string | null {
  if (p.typ !== 'taknie' || showsSmallCountsCalc(p)) return null;
  const k = fmtInt(SMALL_EXPECTED);
  if (p.cel === 'norma' || p.grupy === 'jedna') {
    return `Jedna próba kontra zakładany odsetek: duże liczby, gdy liczba sesji × zakładany odsetek ≥ ${k} i liczba sesji × (1 − zakładany odsetek) ≥ ${k}. Inaczej test dokładny (dwumianowy).`;
  }
  if (p.grupy === 'pary') {
    return 'Pary (ta sama sesja przed i po): liczą się tylko pary niezgodne — tak→nie albo nie→tak. Gdy jest ich niewiele, McNemar w wersji dokładnej.';
  }
  if (p.grupy === 'wiele') {
    return `Trzy i więcej grup: tabela ma wiersz na grupę; oczekiwana liczba w każdej komórce = suma wiersza × suma kolumny ÷ wszystkie, co najmniej ${k}.`;
  }
  return null;
}

export interface SmallCounts {
  /** Wszystkie jednostki (wiersze tabeli). */
  total: number;
  events: number;
  /** Najmniejsza oczekiwana liczba w tabeli 2×2 „gdyby nie było różnicy”. */
  minExpected: number;
  small: boolean;
  /** Wzór słowny z podstawionymi liczbami. */
  formula: string;
  /** Jedno zdanie wniosku. */
  verdict: string;
}

/**
 * Tabela 2×2: zdarzenie tak/nie × grupa. Oczekiwana liczba w komórce = suma wiersza × suma kolumny ÷ wszystkie;
 * najmniejsza wychodzi z mniejszej sumy wiersza (z zdarzeniem albo bez) i mniejszej grupy.
 * Zwraca null, gdy dane są niemożliwe (zdarzeń więcej niż jednostek, pusta grupa).
 */
export function smallCounts(eventsA: number, nA: number, eventsB: number, nB: number): SmallCounts | null {
  const ints = [eventsA, nA, eventsB, nB];
  if (!ints.every((x) => Number.isInteger(x) && x >= 0)) return null;
  if (nA < 1 || nB < 1 || eventsA > nA || eventsB > nB) return null;
  const total = nA + nB, events = eventsA + eventsB;
  const row = Math.min(events, total - events), col = Math.min(nA, nB);
  const minExpected = (row * col) / total;
  const small = minExpected < SMALL_EXPECTED;
  const rowName = events <= total - events ? 'jednostki ze zdarzeniem' : 'jednostki bez zdarzenia';
  const formula =
    `najmniejsza oczekiwana liczba = mniejsza suma wiersza (${rowName}) × mniejsza grupa ÷ wszystkie jednostki` +
    ` = ${fmtInt(row)} × ${fmtInt(col)} ÷ ${fmtInt(total)} = ${fmtNum(minExpected, 2)}`;
  const verdict = small
    ? `${fmtNum(minExpected, 2)} < ${fmtInt(SMALL_EXPECTED)}: małe liczby — przybliżenie dzwonem zawodzi, wybierz test dokładny.`
    : `${fmtNum(minExpected, 2)} ≥ ${fmtInt(SMALL_EXPECTED)}: duże liczby — wystarczy test dwóch odsetków albo chi-kwadrat.`;
  return { total, events, minExpected, small, formula, verdict };
}
