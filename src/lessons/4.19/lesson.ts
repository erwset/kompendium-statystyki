/**
 * Lekcja 4.19 — jak się bada generator: szkic testu, chi-kwadrat równomierności, ile danych potrzeba,
 * test serii, test odstępów, korelacja kolejnych wyników, trójki i odstępy urodzinowe, baterie i wiele testów.
 * Losowe (env.rng, zależne od ziarna) są tylko liczby PCG; reszta to generatory deterministyczne z model.ts.
 */
import { clamp01, ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { chi2QuantileUpper } from '../../stats/dist';
import { ZONES } from '../../world';
import {
  ALPHA, BDAYS, BDAY_MEAN, BIAS, BINS, BOTS, CELLS, CORR_N, DEFAULT_SEED_X, DF, EXPECTED_BIN, EXPECTED_FAILS, FAIL_P, FAIL_THRESHOLD,
  GAP_DRAWS, N_BIG, N_CHI, N_DEFAULT, N_MAX, N_MIN, RANDU_SEED, SCATTER_N, SUSPECT_P, TEAM_SEED, TESTS, THRESHOLD, TINY, TINY_CHANCE, TOY,
  TOY_COUNT, TOY_EXPECTED, TRIPLE_COUNT, YEAR, YEARS, ZONE_N, biasMeanStat, chiStat, corrR, corrValues, countRuns, detectChance, drawModCounts,
  drawPcgCounts, failsBetween, highBits, holGaps, idealGapShare, lcg24Mean, lowBits, pcgBdayMean, pcgTriples, randuTriples, runsOf, stepNo,
  toyCounts, zoneCounts, type TripleSummary,
} from './model';
import {
  answerScene, batteryScene, cardsActors, chiScene, corrScene, dataScene, fmtPow, fmtStat, gapScene, pct1, runsScene, sketchActors, triplesScene,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  pcg: readonly number[] | null;
  mod: readonly number[] | null;
  triple: TripleSummary | null;
  bday: number | null;
}

export const P_N = 'losowania';
export const N_VALUES = [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];
const nOf = (env: Env): number => Number(env.params[P_N] ?? N_DEFAULT);

// ───────────── liczby stałe (generatory deterministyczne) ─────────────
const TOY_STAT = chiStat(toyCounts());
const ZONES_C = zoneCounts();
const ZONE_STAT = chiStat(ZONES_C);
const ZONE_THRESHOLD = chi2QuantileUpper(ALPHA, ZONE_N - 1);
const LOW = lowBits(), HIGH = highBits();
const LOW_R = runsOf(LOW), HIGH_R = runsOf(HIGH);
const GAPS = holGaps();
const GAP_SHARES = GAPS.observed.slice(0, 10).map((c) => c / GAPS.gaps);
const GAP_IDEAL = GAP_SHARES.map((_, r) => idealGapShare(r));
const CORR = corrR();
const BIAS_UP = BIAS.maxRatio - 1, RICH = BIAS.rows.filter((r) => r.sources === BIAS.rows[0].sources).length;
const SD_BIN_TOY = Math.sqrt(TOY_COUNT * (1 / BINS) * (1 - 1 / BINS));
const TOY_EXP_TEXT = `nowy stan = (${TOY.multiplier} × stan + ${TOY.increment}) modulo ${TOY.modulus}`;
const tinyChanceText = (): string => {
  const e = Math.floor(Math.log10(TINY_CHANCE)), m = TINY_CHANCE / 10 ** e;
  return `${fmtNum(m, 0)} × ${fmtPow(e)}`;
};

// ───────────── widok ─────────────
const sketchScene = (): SceneSpec => ({
  camera: chiScene([EXPECTED_BIN], 0, null).camera,
  actors: [...cardsActors(['zwykla', 'zwykla', 'zwykla', 'zwykla', 'zwykla', 'zwykla']), ...sketchActors()],
  caption: 'Szkic każdego testu generatora: cztery kroki od pytania do werdyktu.',
});

export const ANSWER_TABLE: OverlaySpec = {
  kind: 'table', id: 'odpowiedz', placement: 'bottom', title: 'Generator zespołu (glibc, ziarno 2026) w trzech sprawdzianach',
  columns: ['wynik zespołu', 'doskonały generator', 'werdykt'],
  rows: [
    { header: `chi-kwadrat stref (${fmtInt(BOTS)} botów)`, cells: [{ text: fmtStat(ZONE_STAT) }, { text: `średnio ${ZONE_N - 1}, próg ${fmtStat(ZONE_THRESHOLD)}` }, { text: 'zgodnie' }] },
    { header: 'test serii (najniższa lampka)', cells: [{ text: fmtInt(LOW_R.runs) }, { text: `ok. ${fmtInt(Math.round(LOW_R.expectedRuns))} ± ${fmtFixed(LOW_R.sdRuns, 1)}` }, { text: 'porażka', strong: true }] },
    { header: 'test odstępów (Hol)', cells: [{ text: `odstęp 0: ${pct1(GAP_SHARES[0])}` }, { text: pct1(GAP_IDEAL[0]) }, { text: 'porażka', strong: true }] },
  ],
};

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 0: return answerScene(ZONES_C, null);
    case 1: return sketchScene();
    case 2: return chiScene(s.pcg!, chiStat(s.pcg!), TOY_STAT);
    case 3: return dataScene(s.mod!, nOf(env), chiStat(s.mod!));
    case 4: return runsScene(LOW, HIGH, LOW_R.runs, HIGH_R.runs, LOW_R.expectedRuns, LOW_R.sdRuns);
    case 5: return gapScene(GAP_SHARES, GAP_IDEAL);
    case 6: return corrScene(corrValues(), SCATTER_N, CORR);
    case 7: return triplesScene(randuTriples().counts, randuTriples().sum, s.triple!, lcg24Mean(), s.bday!);
    case 8: return batteryScene();
    default: return answerScene(ZONES_C, ANSWER_TABLE);
  }
}

const setup = (): State => ({ phase: 0, pcg: null, mod: null, triple: null, bday: null });
const go = (p: number) => (s: State): State => ({ ...s, phase: p });

// ───────────── wzory ─────────────
const intTerm = (label: string, v: number, tag?: string): FormulaTerm => ({ label, value: v, text: fmtInt(v), tag });
const sumSq = (counts: readonly number[], e: number): number => counts.reduce((a, c) => a + (c - e) ** 2, 0);
/** Koszyk o największym odchyleniu (przy remisie pierwszy) — przykład do rachunku. */
function widest(counts: readonly number[], e: number): number {
  let best = 0;
  counts.forEach((c, i) => { if (Math.abs(c - e) > Math.abs(counts[best] - e)) best = i; });
  return best;
}
function chiFormula(counts: readonly number[], e: number): LiveFormula {
  const ss = sumSq(counts, e);
  return { result: { label: 'statystyka chi-kwadrat', value: ss / e, text: fmtStat(ss / e) }, expr: [intTerm('suma kwadratów odchyleń', ss), '/', intTerm('oczekiwane w koszyku', e)], note: 'Wszystkie koszyki mają to samo oczekiwane, więc można najpierw zsumować kwadraty odchyleń, a potem raz podzielić.' };
}
function binFormula(counts: readonly number[], e: number): LiveFormula {
  const i = widest(counts, e), d = counts[i] - e;
  return { result: { label: `udział koszyka ${i + 1}`, value: (d * d) / e, text: fmtFixed((d * d) / e, 3) }, expr: [intTerm('(obserwowane − oczekiwane)²', d * d), '/', intTerm('oczekiwane', e)], note: `Koszyk ${i + 1}: ${fmtInt(counts[i])} liczb, odchylenie ${d > 0 ? '+' : '−'}${fmtInt(Math.abs(d))}.` };
}

// ───────────── predykcje ─────────────
export const PREDICT_TOY = '4.19-p-zabawka', PREDICT_FAILS = '4.19-p-ile-oblewa';

const predictToy: PredictTask = {
  kind: 'predykcja', id: PREDICT_TOY, title: 'za równo?',
  prompt: `Generator-zabawka z lekcji 4.1 (${TOY_EXP_TEXT}) dał ${fmtInt(TOY_COUNT)} liczb, a każdy z ${BINS} koszyków dostał dokładnie ${fmtInt(TOY_EXPECTED)}. **Co to mówi o generatorze?**`,
  input: { type: 'choice', options: [{ id: 'idealnie', text: 'Idealnie: tak ma wyglądać dobry generator' }, { id: 'podejrzanie', text: 'Podejrzanie: jest za równo' }, { id: 'nic', text: 'Nic: równość liczebności nie ma znaczenia' }] },
  hints: [
    'Pomyśl, czy doskonały generator daje równe liczebności, czy tylko podobne.',
    `Przy ${fmtInt(TOY_COUNT)} liczbach i ${BINS} koszykach liczebność koszyka waha się zwykle o ok. ${fmtNum(SD_BIN_TOY, 1)} w górę i w dół.`,
    `Dokładnie ${fmtInt(TOY_EXPECTED)} w każdym koszyku daje statystykę 0. Doskonały generator daje statystykę najwyżej ${fmtNum(TINY)} z szansą ok. ${tinyChanceText()}.`,
  ],
  explanation: 'Doskonały generator daje liczebności podobne, ale nie równe: wahają się o kilka do kilkunastu. Idealna równość to ślad maszyny, która obchodzi wszystkie wartości po kolei.',
  reveal: (answer) => {
    const truth = 'podejrzanie';
    if (answer === 'podejrzanie') return { truthText: truth, verdict: 'trafione', comment: `Tak. Zabawka ma okres ${TOY.modulus} i w ${fmtInt(TOY_COUNT)} liczbach obiega wszystkie wartości dokładnie ${fmtInt(TOY_COUNT / TOY.modulus)} razy. Statystyka 0 zdarza się doskonałemu generatorowi praktycznie nigdy.` };
    if (answer === 'idealnie') return { truthText: truth, verdict: 'daleko', comment: `Doskonały generator nie rozdaje po równo, tylko losuje: liczebności wahają się o ok. ${fmtNum(SD_BIN_TOY, 1)}. Statystykę najwyżej ${fmtNum(TINY)} daje z szansą ok. ${tinyChanceText()}, więc idealna równość zdradza regularność.` };
    return { truthText: truth, verdict: 'daleko', comment: 'Ma znaczenie w obie strony: za duża statystyka znaczy „za nierówno”, a statystyka bliska 0 znaczy „za równo”. Obie są śladem maszyny.' };
  },
  samples: { correct: 'podejrzanie', wrong: 'idealnie' },
};

const predictFails: PredictTask = {
  kind: 'predykcja', id: PREDICT_FAILS, title: 'ile obleje doskonały',
  prompt: `Na doskonałym generatorze puszczamy ${fmtInt(TESTS)} różnych testów, każdy z progiem ${fmtPct(ALPHA)} (próg przekraczany przez doskonały generator w ${fmtPct(ALPHA)} przebiegów). **Ile testów średnio „obleje”, czyli przekroczy próg?**`,
  input: { type: 'number', min: 0, max: TESTS, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Próg jest ustawiony tak, że doskonały generator czasem go przekracza.',
    `Każdy test z osobna przekracza próg z szansą ${fmtPct(ALPHA)}.`,
    `spodziewane przekroczenia = liczba testów × próg = ${fmtInt(TESTS)} × ${fmtNum(ALPHA)} = ${fmtNum(EXPECTED_FAILS)}`,
  ],
  explanation: `Każdy test doskonałego generatora przekracza próg ${fmtPct(ALPHA)} w ${fmtPct(ALPHA)} przebiegów, więc na ${fmtInt(TESTS)} testów średnio ${fmtNum(EXPECTED_FAILS)} przekroczeń.`,
  reveal: (answer) => {
    const g = Number(answer), truth = fmtNum(EXPECTED_FAILS);
    if (g >= EXPECTED_FAILS - 1 && g <= EXPECTED_FAILS + 1) return { truthText: truth, verdict: 'trafione', comment: `Tak: ${fmtInt(TESTS)} × ${fmtNum(ALPHA)} = ${truth}. W pojedynczej setce wychodzi zwykle od 1 do 9.` };
    if (g === 0) return { truthText: truth, verdict: 'daleko', comment: `Doskonały generator też przekracza próg: próg ${fmtPct(ALPHA)} oznacza właśnie ${fmtPct(ALPHA)} przekroczeń w zwykłych przebiegach. Zero przekroczeń na ${fmtInt(TESTS)} testów zdarza się rzadko.` };
    if (g >= 1 && g <= 2 * EXPECTED_FAILS) return { truthText: truth, verdict: 'blisko', comment: `Kierunek dobry, rachunek: ${fmtInt(TESTS)} × ${fmtNum(ALPHA)} = ${truth}.` };
    return { truthText: truth, verdict: 'daleko', comment: `Każdy test przekracza próg z szansą ${fmtPct(ALPHA)}: ${fmtInt(TESTS)} × ${fmtNum(ALPHA)} = ${truth}.` };
  },
  samples: { correct: EXPECTED_FAILS, wrong: 0 },
};

// ───────────── animacja kroku 2 ─────────────
function chiFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const out = 1 - clamp01(t / 0.25), grow = ease(phase(t, 0.2, 0.9));
  return chiScene(next.pcg!, chiStat(next.pcg!), TOY_STAT, t >= 0.95 ? 1 : Math.max(0.001, grow * 0.999), sketchActors(), out);
}

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  {
    id: 'szkic', title: 'Co to jest test generatora',
    what: `Na stole leży sześć sprawdzianów. Każdy działa według tego samego szkicu. (1) Wybierz jedną regularność, której szukasz, np. „czy koszyki są równo pełne”. (2) Policz z wyników jedną miarę. (3) Porównaj ją z tym, jak ta miara wypada u generatora doskonałego, czyli takiego, którego liczby są naprawdę niezależne i równomierne. (4) Jeśli tak skrajny wynik zdarza się doskonałemu generatorowi bardzo rzadko, nasz jest podejrzany. Taki sprawdzian to [[test generatora]] (randomness test). Szansę tak dużej niezgodności u doskonałego generatora część 7 nazwie wartością p.`,
    why: `Wykres zespołu sprawdził jedną regularność: równe liczebności stref. Żaden pojedynczy wykres nie sprawdzi wszystkiego, bo każdy test patrzy na jedną rzecz. W kroku ${stepNo('chi')} policzymy pierwszą miarę.`,
    apply: go(1),
  },
  {
    id: 'chi', title: 'Chi-kwadrat równomierności', predict: predictToy,
    what: (s) => {
      const c = s.pcg!, i = widest(c, EXPECTED_BIN), d = c[i] - EXPECTED_BIN, ss = sumSq(c, EXPECTED_BIN);
      return `Bierzemy ${fmtInt(N_CHI)} liczb z PCG (generatora kompendium) i liczymy, ile wpadło do każdego z ${BINS} koszyków szerokości ${fmtNum(1 / BINS)}. Doskonały generator daje średnio ${fmtInt(EXPECTED_BIN)} na koszyk. Dla każdego koszyka liczymy (obserwowane − oczekiwane)² / oczekiwane, np. koszyk ${i + 1} z ${fmtInt(c[i])} liczbami: odchylenie ${d > 0 ? '+' : '−'}${fmtInt(Math.abs(d))}, a ${fmtInt(d * d)} / ${fmtInt(EXPECTED_BIN)} = ${fmtFixed((d * d) / EXPECTED_BIN, 3)}. Suma po koszykach to [[statystyka chi-kwadrat]] (chi-squared statistic). W tym losowaniu: ${fmtInt(ss)} / ${fmtInt(EXPECTED_BIN)} = ${fmtStat(ss / EXPECTED_BIN)}.\n\nU doskonałego generatora ta statystyka ma [[rozkład chi-kwadrat]] z lekcji 3.16 o ${DF} [[stopnie swobody|stopniach swobody]] (koszyki − 1): średnio ${DF}, a powyżej ${fmtStat(THRESHOLD)} tylko w ${fmtPct(ALPHA)} przebiegów. Zabawka z lekcji 4.1 daje na ${fmtInt(TOY_COUNT)} liczb w każdym koszyku dokładnie ${fmtInt(TOY_EXPECTED)}, więc statystykę ${fmtStat(TOY_STAT)}. Doskonały generator daje najwyżej ${fmtNum(TINY)} z szansą ok. ${tinyChanceText()}, czyli mniej więcej raz na ${fmtPow(-Math.floor(Math.log10(TINY_CHANCE)) - 1)} przebiegów.`;
    },
    why: `Za duża statystyka znaczy, że liczebności odbiegają od równych bardziej, niż zdarza się doskonałemu generatorowi. Za mała też jest śladem maszyny: idealnie równe koszyki nie zdarzają mu się praktycznie nigdy, a generator obiegający po kolei wszystkie wartości małego zakresu daje je zawsze. W kroku ${stepNo('dane')} sprawdzimy, ile liczb trzeba, żeby ten test zobaczył małą wadę.`,
    formulas: (s) => [binFormula(s.pcg!, EXPECTED_BIN), chiFormula(s.pcg!, EXPECTED_BIN)],
    apply: (s, env) => ({ ...s, phase: 2, pcg: drawPcgCounts(env) }),
    animate: { duration: 2, lead: `Losujemy ${fmtInt(N_CHI)} liczb z PCG i wrzucamy je do koszyków.`, frame: chiFrame },
  },
  {
    id: 'dane', title: 'Ile danych potrzeba', controls: [P_N],
    what: (s, env) => {
      const n = nOf(env), st = chiStat(s.mod!), hit = st > THRESHOLD;
      return `Bierzemy wadę z lekcji 4.13: bajt (${BIAS.sourceSize} możliwości) zamieniamy na jeden z ${BINS} punktów resztą z dzielenia. Punkty 0–${RICH - 1} mają po ${BIAS.rows[0].sources} szans na ${BIAS.sourceSize}, punkty ${RICH}–${BINS - 1} po ${BIAS.rows[BINS - 1].sources}: pierwsze wypadają o ${fmtPct(BIAS_UP)} częściej. Losujemy ${fmtInt(n)} razy (suwak „liczba losowań”) i liczymy statystykę chi-kwadrat. Przy tej liczbie losowań wychodzi średnio ok. ${fmtNum(biasMeanStat(n), 1)} (bez wady ${DF}), a próg ${fmtStat(THRESHOLD)} przekracza w ok. ${fmtPct(detectChance(n))} przebiegów. W tym losowaniu: ${fmtStat(st)}, ${hit ? 'test wykrył wadę' : 'test nie wykrył wady'}.\n\nKotwice: przy ${fmtInt(N_DEFAULT)} losowaniach średnio ok. ${fmtNum(biasMeanStat(N_DEFAULT), 1)} i wykrycie tylko w ok. ${fmtPct(detectChance(N_DEFAULT))} przebiegów; przy ${fmtInt(N_BIG)} średnio ok. ${fmtNum(biasMeanStat(N_BIG), 1)} i wykrycie w ${pct1(detectChance(N_BIG))}.`;
    },
    why: `Test nie „przepuszcza” wady: przy małej liczbie losowań różnica ${fmtPct(BIAS_UP)} ginie w zwykłym wahaniu liczebności. Wada dokłada do średniej statystyki tym więcej, im więcej losowań, a statystyka doskonałego generatora wypada tak samo przy każdej liczbie losowań. Dlatego przy dużej ilości danych wada wychodzi prawie zawsze; lekcja 7.3 nazwie to mocą testu. Przesuń suwak od ${fmtInt(N_MIN)} do ${fmtInt(N_MAX)}. W kroku ${stepNo('serie')} spotkamy wadę, której chi-kwadrat nie zobaczy przy żadnej liczbie losowań.`,
    formulas: (s, env) => [chiFormula(s.mod!, nOf(env) / BINS)],
    apply: (s, env) => ({ ...s, phase: 3, mod: drawModCounts(env, nOf(env)) }),
  },
  {
    id: 'serie', title: 'Test serii',
    what: () => `Generator zespołu to LCG z glibc (zakres 2^31) z ziarnem ${TEAM_SEED}. Z każdej liczby bierzemy najniższą lampkę (resztę z dzielenia przez 2, [[niskie bity]] z lekcji 4.6) i liczymy serie: kawałki, w których ta sama wartość powtarza się pod rząd. Liczba serii = liczba zmian + 1. Na ${fmtInt(LOW.length)} liczb wychodzi ${fmtInt(LOW_R.runs)} serii: zmiana przy każdej liczbie, 0, 1, 0, 1… Doskonały generator przy ${fmtInt(LOW_R.above)} jedynkach i ${fmtInt(LOW_R.below)} zerach daje średnio ${fmtInt(Math.round(LOW_R.expectedRuns))} serii z typowym rozrzutem ${fmtFixed(LOW_R.sdRuns, 1)}. Najwyższa lampka tego samego generatora: ${fmtInt(HIGH_R.runs)} serii, ${fmtFixed(Math.abs(HIGH_R.z), 1)} typowego rozrzutu od średniej. To [[test serii]] (runs test): liczy zmiany między „mało” i „dużo” (albo 0 i 1). Za dużo zmian: ciąg skacze na przemian; za mało: trzyma się jednej strony.`,
    why: `To wada z lekcji 4.6. Zer i jedynek jest po równo, więc histogram, a z nim chi-kwadrat, niczego nie widzi. Test serii patrzy na kolejność i wykrywa ją od razu: ${fmtInt(LOW_R.runs)} serii wobec ok. ${fmtInt(Math.round(LOW_R.expectedRuns))} to ${fmtFixed(LOW_R.z, 1)} typowego rozrzutu. W kroku ${stepNo('odstepy')} zobaczymy ten sam rytm w strefach.`,
    formulas: () => {
      const dev = LOW_R.runs - Math.round(LOW_R.expectedRuns), sd = Number(fmtFixed(LOW_R.sdRuns, 1).replace(',', '.'));
      return [
        { result: intTerm('liczba serii', LOW_R.runs), expr: [intTerm('liczba zmian', countRuns(LOW) - 1), '+', '1'] },
        { result: { label: 'odchylenie w typowych rozrzutach', value: dev / sd, text: fmtFixed(dev / sd, 1) }, expr: ['(', intTerm('serie', LOW_R.runs), '−', intTerm('średnio u doskonałego', Math.round(LOW_R.expectedRuns)), ')', '/', { label: 'typowy rozrzut', value: sd, text: fmtFixed(sd, 1) }] },
      ];
    },
    apply: go(4),
  },
  {
    id: 'odstepy', title: 'Test odstępów',
    what: () => `Strefę wybieramy wzorem strefa = stan % ${ZONE_N} z tego samego generatora; reszta 0 to ${ZONES[0].name}. Losujemy ${fmtInt(GAP_DRAWS)} stref i mierzymy odstępy między kolejnymi wizytami w Holu: ile innych stref wypadło pomiędzy. U doskonałego generatora szansa odstępu = 1/6 × (5/6 do potęgi długość odstępu): odstęp 0 (Hol dwa razy z rzędu) w ${pct1(GAP_IDEAL[0])}, odstęp 1 w ${pct1(GAP_IDEAL[1])}, odstęp 2 w ${pct1(GAP_IDEAL[2])}. U generatora zespołu: odstęp 0 w ${pct1(GAP_SHARES[0])}, odstępy 2 i 4 w ${pct1(GAP_SHARES[2])} i ${pct1(GAP_SHARES[4])}, a nieparzyste 1, 3, 5 w ${pct1(GAP_SHARES[1])}, ${pct1(GAP_SHARES[3])} i ${pct1(GAP_SHARES[5])} (doskonale ${pct1(GAP_IDEAL[1])}, ${pct1(GAP_IDEAL[3])}, ${pct1(GAP_IDEAL[5])}). To [[test odstępów]] (gap test): porównuje długości przerw między trafieniami w wybrany przedział z oczekiwanymi, jak czekanie na pierwszy sukces w lekcji 3.3 ([[rozkład geometryczny]]).`,
    why: `Reszta z dzielenia przez ${ZONE_N} ma tę samą parzystość co stan, a stan jest na przemian parzysty i nieparzysty. Hol (reszta 0) wypada więc najwyżej co drugi krok: dwa razy z rzędu nigdy, a odstęp zawsze jest nieparzysty. To ten sam rytm co w kroku ${stepNo('serie')}, widziany od strony „jak długo czekamy na Hol”. W kroku ${stepNo('korelacja')} sprawdzimy, czy jedna liczba zdradza następną.`,
    formulas: () => [{ result: { label: 'szansa odstępu 1 u doskonałego', value: 0.167 * 0.833, text: pct1(0.167 * 0.833) }, expr: [{ label: 'szansa Holu', value: 0.167, text: '0,167' }, '×', { label: 'szansa innej strefy', value: 0.833, text: '0,833' }] }],
    apply: go(5),
  },
  {
    id: 'korelacja', title: 'Korelacja kolejnych wyników',
    what: () => `Inny LCG: nowy stan = 3 × stan modulo 2^31 (ziarno ${TEAM_SEED}). Rysujemy pary (liczba n, liczba n + 1): punkty układają się w trzy ukośne pasy, bo następna liczba to w przybliżeniu trzykrotność poprzedniej z zawinięciem. Liczymy [[korelacja|korelację]] z lekcji 1.10 między każdą liczbą a następną: to [[korelacja kolejnych wyników]] (serial correlation). Na ${fmtInt(CORR_N)} liczbach wychodzi ${fmtFixed(CORR, 2)}. U doskonałego generatora średnio 0 z typowym rozrzutem 1 / pierwiastek z ${fmtInt(CORR_N)} = 1 / ${fmtInt(Math.sqrt(CORR_N))} = ${fmtNum(1 / Math.sqrt(CORR_N))}.`,
    why: `To najprostszy sprawdzian zależności „jedna liczba zdradza następną”. Korelacja ${fmtFixed(CORR, 2)} to ${fmtCount(Math.round(Number(fmtFixed(CORR, 2).replace(',', '.')) * Math.sqrt(CORR_N)), 'typowy rozrzut', 'typowe rozrzuty', 'typowych rozrzutów')} od zera. Słabsze zależności, np. trójki leżące na płaszczyznach, korelacja par przegapia. W kroku ${stepNo('trojki')} policzymy kratki.`,
    formulas: () => {
      const r = Number(fmtFixed(CORR, 2).replace(',', '.')), sd = 1 / Math.sqrt(CORR_N);
      return [{ result: { label: 'korelacja w typowych rozrzutach', value: r / sd, text: fmtInt(Math.round(r / sd)) }, expr: [{ label: 'korelacja kolejnych wyników', value: r, text: fmtFixed(r, 2) }, '/', { label: 'typowy rozrzut', value: sd, text: fmtNum(sd) }] }];
    },
    apply: go(6),
  },
  {
    id: 'trojki', title: 'Pary i trójki: płaszczyzny',
    what: (s) => {
      const R = randuTriples().sum, P = s.triple!;
      return `Wracamy do RANDU z lekcji 4.5 (ziarno ${RANDU_SEED}). Bierzemy ${fmtCount(TRIPLE_COUNT, 'liczbę', 'liczby', 'liczb')} i z każdych trzech kolejnych robimy punkt w sześcianie: (pierwsza, druga, trzecia), (druga, trzecia, czwarta) i tak dalej, czyli ${fmtInt(R.tuples)} zachodzących trójek. Sześcian dzielimy na 16 × 16 × 16 = ${fmtInt(CELLS)} kratek i liczymy statystykę chi-kwadrat jak w kroku ${stepNo('chi')}; oczekiwane w kratce = ${fmtInt(R.tuples)} / ${fmtInt(CELLS)} = ${fmtFixed(R.tuples / CELLS, 2)}. To [[test par i trójek]] (serial test). RANDU: statystyka ${fmtInt(Math.round(R.stat))}, pustych kratek ${fmtInt(R.empty)}: trójki leżą na 15 płaszczyznach z lekcji 4.5 i omijają całe kratki. PCG w tym losowaniu: ${fmtInt(Math.round(P.stat))}, pustych ${fmtInt(P.empty)}. Doskonały generator: średnio ok. ${fmtInt(CELLS - 1)} (kratki − 1).\n\nObok [[test odstępów urodzinowych]] (birthday spacings test): w „roku” o 2^24 dniach losujemy ${BDAYS} urodzin, sortujemy je, liczymy odstępy między kolejnymi i sprawdzamy, ile odstępów się powtarza. Doskonale średnio ${BDAYS} × ${BDAYS} × ${BDAYS} / (4 × ${fmtInt(YEAR)}) = ${fmtNum(BDAY_MEAN)}: to [[paradoks urodzin]] z lekcji 2.15, bo par odstępów jest bardzo dużo. LCG o zakresie 2^24 (pełny okres) przez ${YEARS} lat: średnio ${fmtFixed(lcg24Mean(), 2)}, za mało. W krótkim fragmencie jego wartości się nie powtarzają, a odstępy są „za porządne”. PCG w tym losowaniu: ${fmtFixed(s.bday!, 2)}.`;
    },
    why: `Wady, które żyją w zależnościach między kolejnymi liczbami, łapią tylko testy patrzące na pary, trójki i odstępy: pojedyncze liczby RANDU wypełniają koszyki równo. Kratki muszą być drobne, a danych dużo; przy grubych kratkach i krótkim ciągu RANDU ledwo odstaje od doskonałego. W kroku ${stepNo('baterie')} zbierzemy testy w baterię.`,
    formulas: () => {
      const R = randuTriples().sum;
      return [
        { result: { label: 'oczekiwane w kratce', value: R.tuples / CELLS, text: fmtFixed(R.tuples / CELLS, 2) }, expr: [intTerm('trójki', R.tuples), '/', intTerm('kratki', CELLS)] },
        { result: { label: 'średnio powtórzonych odstępów na rok', value: BDAY_MEAN, text: fmtNum(BDAY_MEAN) }, expr: [intTerm('urodziny', BDAYS), '×', intTerm('urodziny', BDAYS), '×', intTerm('urodziny', BDAYS), '/', '(', '4', '×', intTerm('długość roku', YEAR), ')'] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 7, triple: pcgTriples(env), bday: pcgBdayMean(env) }),
  },
  {
    id: 'baterie', title: 'Baterie i wiele testów naraz', predict: predictFails,
    what: () => `Prawdziwe badanie puszcza na tym samym generatorze dziesiątki testów: to [[bateria testów]] (test battery). TestU01 ma SmallCrush (10 testów), Crush (96) i BigCrush (106); PractRand dokłada coraz więcej danych, aż do terabajtów, i mówi, przy jakiej ilości generator oblał; Dieharder rozwija dawną baterię Diehard Marsaglii. Tabela pokazuje znane wyniki z literatury (BigCrush trwa godziny, więc tu go nie liczymy). Przy ${fmtInt(TESTS)} testach z progiem ${fmtPct(ALPHA)} doskonały generator przekracza próg średnio w ${fmtInt(TESTS)} × ${fmtNum(ALPHA)} = ${fmtNum(EXPECTED_FAILS)} testach, a w ${fmtPct(failsBetween(1, 9))} przypadków w 1 do 9 testach (słupki). Dlatego baterie uznają porażkę dopiero przy wyniku, który doskonały generator daje z szansą poniżej ${fmtPow(Math.log10(FAIL_P))} (przy ${DF} stopniach swobody: statystyka powyżej ${fmtNum(FAIL_THRESHOLD, 1)}). Wyniki z szansą między ${fmtPow(Math.log10(SUSPECT_P))} a ${fmtPow(Math.log10(FAIL_P))} nazywają podejrzanymi i powtarzają na nowych danych.`,
    why: 'Jeden przekroczony próg w setce testów to normalne. Liczy się porażka skrajna i powtarzalna; lekcja 7.8 pokaże, jak ustawiać progi przy wielu porównaniach naraz. W ostatnim kroku wrócimy do generatora zespołu.',
    formulas: () => [{ result: { label: 'spodziewane przekroczenia', value: EXPECTED_FAILS, text: fmtNum(EXPECTED_FAILS) }, expr: [intTerm('liczba testów', TESTS), '×', { label: 'próg', value: ALPHA, text: fmtNum(ALPHA) }] }],
    apply: go(8),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => `Nie. Równy histogram stref to tylko test chi-kwadrat równomierności i generator zespołu go zdaje: statystyka stref ${fmtStat(ZONE_STAT)} przy progu ${fmtStat(ZONE_THRESHOLD)} (${ZONE_N - 1} stopni swobody). Ma jednak wadę, której ten test nie widzi: test serii daje ${fmtInt(LOW_R.runs)} serii zamiast ok. ${fmtInt(Math.round(LOW_R.expectedRuns))}, a test odstępów pokazuje, że Hol nigdy nie wypada dwa razy z rzędu (${pct1(GAP_SHARES[0])} zamiast ${pct1(GAP_IDEAL[0])}).\n\nGenerator bada się baterią: równomierność (z dużą ilością danych), serie, odstępy, korelacja kolejnych wyników, pary i trójki, odstępy urodzinowe. Porażka to wynik skrajnie rzadki u doskonałego generatora i powtarzalny na nowych danych. Kilka przekroczeń progu ${fmtPct(ALPHA)} na ${fmtInt(TESTS)} sprawdzianów to norma.`,
    why: 'Wykres zespołu nie dowodzi, że generator jest dobry: sprawdza jedną regularność z wielu. Studium 13.S6 powtórzy to badanie na danych, a lekcja 4.20 pomoże wybrać generator.',
    formulas: () => [{ result: intTerm('stopnie swobody', ZONE_N - 1), expr: [intTerm('strefy', ZONE_N), '−', '1'] }],
    apply: go(9),
  },
];

const lesson: Lesson<State> = {
  id: '4.19',
  title: 'Histogram stref jest równy — czy generator jest dobry?',
  part: 4, level: 'rdzeń', requires: ['4.5'], defaultSeed: DEFAULT_SEED_X,
  question: `Zespół napisał do symulatora własny generator ziaren i stref (LCG o zakresie 2^31, strefa = \`stan % ${ZONE_N}\`) i sprawdził go jednym wykresem: na ${fmtInt(BOTS)} botów każda strefa dostała od ${fmtInt(Math.min(...ZONES_C))} do ${fmtInt(Math.max(...ZONES_C))}. „Równo, więc dobrze”. Czy to dowodzi, że generator jest dobry? Jakimi sprawdzianami go zbadać, co który wykrywa i jak czytać wynik, gdy na ${fmtInt(TESTS)} sprawdzianów kilka wypadnie źle?`,
  params: [{ id: P_N, label: 'liczba losowań', kind: 'slider', default: N_DEFAULT, min: N_MIN, max: N_MAX, scale: 'log', values: N_VALUES, format: (v) => fmtInt(v) }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
