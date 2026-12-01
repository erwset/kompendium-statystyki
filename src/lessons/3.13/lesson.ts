/**
 * Lekcja 3.13 — Rozkład Pareto i prawa potęgowe: „Czy ruch skupił się w rękach garstki?”
 * Stan: faza (ile kroków wykonano), aktywność 1 000 użytkowników z maszyny (z tej samej listy liczb losowych co
 * pilotaż i kwartał z pytania) i — po kroku 6 — trzy chmury 20 powtórzeń. Wykresy liczone z posortowanej kopii (pamięć podręczna).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, median, sd } from '../../stats/describe';
import {
  ALPHA, DEFAULT_SEED_X, FRACTION, GROWTH, HIST_BIN, HIST_MAX, MACHINE_N, MEAN_STAY, MIN, PILOT_N, POOL_N, QUARTER_N, REF_ALPHA, REF_TOP_SHARE, SIZES, STREAM_USERS, TAU, WORLDS,
  type Cloud, type Summary, activities, belowMean, fractionBelow, growthPow, meanPareto, medianPareto, prefixSums, sfPareto, sortedDesc, stayOf, stepNo, summaryOf, survivalPoints, tailIndex, thinRanks,
  topCount, topCurve, topExponent, topShareTheory, uniforms, worldClouds,
} from './model';
import { type Box, BL, BR, TOP_CLOUD, cloudActors, histActors, label, labelsActor, lorenzActors, logLogActors, machineActors, machineTitle, medianOf, pctAxis, scene, stayLogActors, theoryMarks, title, toSeries } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface Worlds {
  clouds: Cloud[];
  /** Kwartał (10 000 użytkowników): punkty wykresu log–log. */
  quarterPts: Array<[number, number]>;
}
export interface State {
  phase: number;
  pool: Float64Array;
  pilot: Summary;
  quarter: Summary;
  worlds: Worlds | null;
}

// ───────────────────────────── pamięć podręczna wyliczeń z próby ─────────────────────────────

interface Derived {
  desc: Float64Array;
  pts: Array<[number, number]>;
  pilotPts: Array<[number, number]>;
  topN: number;
  cut: number;
  mean: number;
  sd: number;
  median: number;
  share: number;
  alpha: number;
  below: number;
  curve: number[];
  marks: number[];
  first: number;
  over: number;
  meanStay: number;
}
const CURVE_M = 40;
const MARK_FRACTIONS = [FRACTION, 0.1, 0.2] as const;
const cache = new WeakMap<object, Derived>();
export function derived(pool: Float64Array): Derived {
  const hit = cache.get(pool);
  if (hit) return hit;
  const desc = sortedDesc(pool);
  const prefix = prefixSums(desc);
  const n = pool.length;
  const topN = topCount(n);
  const m = mean(pool);
  const d: Derived = {
    desc,
    pts: survivalPoints(desc, thinRanks(n)),
    pilotPts: survivalPoints(sortedDesc(pool.subarray(0, PILOT_N)), thinRanks(PILOT_N)),
    topN,
    cut: desc[topN - 1],
    mean: m,
    sd: sd(pool, 0),
    median: median(pool),
    share: prefix[topN] / prefix[n],
    alpha: tailIndex(pool),
    below: fractionBelow(pool, m),
    curve: topCurve(desc, prefix, CURVE_M),
    marks: MARK_FRACTIONS.map((f) => prefix[topCount(n, f)] / prefix[n]),
    first: 0,
    over: 0,
    meanStay: mean(Array.from(pool, stayOf)),
  };
  for (let i = 0; i < n; i++) {
    if (pool[i] < HIST_BIN) d.first++;
    if (pool[i] >= HIST_MAX) d.over++;
  }
  cache.set(pool, d);
  return d;
}

// ───────────────────────────── pomocniki tekstów ─────────────────────────────

const uz = (n: number): string => `${fmtInt(n)} użytkowników`;
const osob = (n: number): string => fmtCount(n, 'osoba', 'osoby', 'osób');
const tyg = (n: number): string => fmtCount(n, 'tydzień', 'tygodnie', 'tygodni');
const f2 = (v: number): string => fmtFixed(v, 2);
const f4 = (v: number): string => fmtFixed(v, 4);
const pct = (v: number): string => fmtPct(v);
export const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const alphaOf = (env: Env): number => {
  const a = Number(env.params.alfa);
  return Number.isFinite(a) && a > 0 ? a : ALPHA;
};
const alphaTerm = (a: number, label = 'wykładnik ogona'): FormulaTerm => term(label, a, f2(a), 'model');
const minTerm = (): FormulaTerm => term('minimum', MIN, fmtInt(MIN));
/** Krok 6, „Po co”: wykładnik pilotażu i kwartału na tle zwykłego rozrzutu (przedział 5–95% z REF_ALPHA). */
export function pilotRangeText(pilot: number, quarter: number): string {
  const [lo, hi] = REF_ALPHA[PILOT_N];
  const shown = Math.round(pilot * 100) / 100;
  const range = `przy ${fmtInt(PILOT_N)} użytkownikach zwykle od ok. ${fmtNum(lo, 2)} do ${fmtNum(hi, 2)}`;
  if (shown >= lo && shown <= hi) return `Wykładnik z danych (pilotaż ${f2(pilot)}, kwartał ${f2(quarter)}) odchodzi od ${f2(ALPHA)} tylko o tyle, ile daje samo losowanie (${range}).`;
  return `Wykładnik z danych to ${f2(pilot)} w pilotażu i ${f2(quarter)} w kwartale; samo losowanie daje ${range}. Tym razem pilotaż wypadł poza zwykły zakres; zdarza się to mniej więcej w 1 losowaniu na 10.`;
}
const SHARE_THEORY = topShareTheory(FRACTION);

// ───────────────────────────── obraz ─────────────────────────────

interface Anim {
  phase?: number;
  weeks?: number | null;
  grow?: number;
  reveal?: number;
  lzGrow?: number;
  lineGrow?: number;
}

const BL_TITLE_X = -10.8;
const topSet = (s: State, d: Derived): Set<number> => new Set(Array.from({ length: MACHINE_N }, (_, i) => i).filter((i) => s.pool[i] >= d.cut));
const ROW_TOP = (b: Box, row: number): number => b.y1 - 0.3 - row * 0.6;

function sceneAt(s: State, env: Env, a: Anim = {}): SceneSpec {
  const phase = a.phase ?? s.phase;
  const d = derived(s.pool);
  const labels = [];
  const actors = [];
  if (phase <= 5) {
    const m = machineActors(s.pool.subarray(0, MACHINE_N), a.weeks !== undefined ? a.weeks : phase === 0 ? 0 : null, phase >= 2 ? topSet(s, d) : new Set());
    actors.push(...m.actors);
    labels.push(...m.labels, machineTitle(MACHINE_N));
  }
  if (phase <= 1) {
    labels.push(label('bez-wykresow', [0, -4.5, 0], `Wykresy całej grupy pojawią się w kroku ${stepNo('tysiac')}.`, { style: 'muted' }));
    return scene([...actors, labelsActor(labels)], phase === 0 ? 'Czekają nowi użytkownicy: aktywność każdego zaczyna od minimum.' : 'Słupek to aktywność użytkownika, pasek pod nim to jego staż w tygodniach.');
  }
  const alpha = phase === 2 ? alphaOf(env) : ALPHA;
  const llMarks = phase === 5 ? [...theoryMarks(ALPHA, MIN), { key: 'dane', value: d.mean, tag: 'srednia', dashed: true }] : undefined;
  const llLegend = (rows: Array<[string, 'orange' | 'ink' | 'blue']>): void => {
    rows.forEach(([text, color], i) => labels.push(label(`ll-leg${i}`, [BR.x1, ROW_TOP(BR, i), 0], text, { style: 'muted', anchor: 'right', color })));
  };
  if (phase <= 5) {
    // dół prawy: log–log wspólny dla kroków 2–5
    const ll = logLogActors({ box: BR, xMax: 20_000, min: MIN, series: [toSeries('pkt', d.pts, POOL_N, FRACTION, 'blue', a.reveal ?? 1)], alpha, lineGrow: a.lineGrow, marks: llMarks });
    actors.push(...ll);
    llLegend([['pomarańczowe: 1% najaktywniejszych', 'orange'], [`prosta: wykładnik ${fmtNum(alpha, 2)}`, 'ink'], ['niebieskie: pozostali', 'blue']]);
    labels.push(title('br-tytul', 0.3, 0.55, 'ta sama grupa: wykres log–log'));
  }
  if (phase === 2) {
    const h = histActors({ id: 'hist', box: BL, x: s.pool, min: MIN, log: false, grow: a.grow ?? 1, topFrom: d.cut, marks: theoryMarks(ALPHA, MIN) });
    actors.push(...h.actors);
    labels.push(...h.labels, label('hist-leg', [BL.x1, BL.y1 - 0.9, 0], 'linie: mediana i średnia ze wzoru', { style: 'muted', anchor: 'right', color: 'accent' }), title('bl-tytul', BL_TITLE_X, 0.55, `${uz(POOL_N)}: histogram`));
    return scene([...actors, labelsActor(labels)], 'Lewy dół: histogram. Prawy dół: te same dane na osiach logarytmicznych, pomarańczowe punkty to 1% najaktywniejszych.');
  }
  if (phase === 3) {
    const sl = stayLogActors(s.pool, d.topN, d.desc);
    actors.push(...sl.actors);
    labels.push(...sl.labels, title('bl-tytul', BL_TITLE_X, 0.55, 'logarytm aktywności i staż'));
    return scene([...actors, labelsActor(labels)], 'Lewy dół: logarytm aktywności rośnie wprost proporcjonalnie do stażu, więc punkty leżą na jednej prostej.');
  }
  if (phase <= 5) {
    const lz = lorenzActors({
      box: BL,
      data: d.curve,
      alpha: ALPHA,
      grow: a.lzGrow ?? 1,
      marks: MARK_FRACTIONS.map((f, i) => ({ f, share: d.marks[i], color: i === 0 ? 'orange' : 'blue' })),
    });
    actors.push(...lz.actors);
    labels.push(...lz.labels, title('bl-tytul', BL_TITLE_X, 0.55, 'udział czołówki w ruchu'));
    return scene([...actors, labelsActor(labels)], phase === 4 ? 'Lewy dół: użytkownicy ułożeni od najaktywniejszego; krzywa pokazuje, jaką część ruchu robi czołówka.' : 'Prawy dół: pionowe linie to mediana i średnia ze wzoru (pełne), przerywana to średnia z danych.');
  }
  // faza 6: chmury powtórzeń
  const w = s.worlds!;
  const top = cloudActors({
    id: 'ch-udzial', box: TOP_CLOUD, yAxis: { ...pctAxis(''), n: 5 }, sizes: [...SIZES], values: w.clouds.map((c) => c.shares), reveal: a.reveal ?? 1, theory: SHARE_THEORY,
    theoryText: `wzór (bardzo wielu użytkowników): ${pct(SHARE_THEORY)}`, medianText: pct,
  });
  const bl = cloudActors({
    id: 'ch-wykladnik', box: BL, yAxis: { domain: [0.8, 1.6], fmt: (v) => fmtFixed(v, 1), title: 'wykładnik z danych', n: 4 }, sizes: [...SIZES], values: w.clouds.map((c) => c.alphas), reveal: a.reveal ?? 1, theory: ALPHA,
    theoryText: `prawda: ${f2(ALPHA)}`, medianText: (m) => f2(m),
  });
  const ll = logLogActors({ box: BR, xMax: 200_000, min: MIN, series: [toSeries('kw', w.quarterPts, QUARTER_N, FRACTION, 'blueSoft', 1, 0.11), toSeries('pil', d.pilotPts, PILOT_N, FRACTION, 'blue', 1, 0.2)], alpha: ALPHA });
  actors.push(...top.actors, ...bl.actors, ...ll);
  labels.push(
    ...top.labels, ...bl.labels,
    title('ch-t1', -10.8, 9.65, `${fmtInt(WORLDS)} losowań: udział najaktywniejszego 1% w ruchu`),
    label('ch-leg2', [BL.x1, BL.y0 + 0.4, 0], 'kreski i liczby: mediany losowań', { style: 'muted', anchor: 'right', color: 'accent' }),
    label('ch-leg3', [TOP_CLOUD.x1, TOP_CLOUD.y1 - 0.9, 0], 'kreski i liczby: mediany losowań', { style: 'muted', anchor: 'right', color: 'accent' }),
    label('ch-leg', [TOP_CLOUD.x1, TOP_CLOUD.y1 - 0.3, 0], 'pomarańczowy: losowanie z pytania', { style: 'muted', anchor: 'right', color: 'orange' }),
    title('bl-tytul', BL_TITLE_X, 0.55, 'wykładnik z danych w losowaniach'),
    title('br-tytul', 0.3, 0.55, 'pilotaż i kwartał: wykres log–log'),
    label('br-leg0', [BR.x1, ROW_TOP(BR, 0), 0], 'duże punkty: pilotaż', { style: 'muted', anchor: 'right', color: 'blue' }),
    label('br-leg1', [BR.x1, ROW_TOP(BR, 1), 0], 'małe punkty: kwartał', { style: 'muted', anchor: 'right', color: 'blueSoft' }),
    label('br-leg2', [BR.x1, ROW_TOP(BR, 2), 0], `prosta: wykładnik ${f2(ALPHA)}`, { style: 'muted', anchor: 'right', color: 'ink' }),
  );
  return scene([...actors, labelsActor(labels)], 'Udział czołówki zależy od liczby użytkowników, a wykładnik z danych nie.');
}

const view = (s: State, env: Env): SceneSpec => sceneAt(s, env);
const maxStay = (s: State): number => Math.max(...Array.from(s.pool.subarray(0, MACHINE_N), stayOf));

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_BELOW = 'p-ponizej-sredniej';
const BELOW_TRUTH = belowMean();
const SAMPLE_BELOW = Math.round(BELOW_TRUTH * 100);

export function belowVerdict(g: number, data: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = BELOW_TRUTH * 100;
  if (Math.abs(g - 50) <= 8) return 'daleko'; // nazwana pomyłka: „średnia dzieli grupę na pół”
  if (Math.abs(g - truth) <= 4 || Math.abs(g - data * 100) <= 2) return 'trafione';
  return Math.abs(g - truth) <= 10 || Math.abs(g - data * 100) <= 6 ? 'blisko' : 'daleko';
}

const predictBelow: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BELOW,
  title: 'ilu poniżej średniej',
  prompt: `Maszyna wyprodukuje zaraz ${fmtInt(POOL_N)} takich użytkowników: ci z długim stażem mają wielokrotnie większą aktywność niż reszta. Dla całej grupy policzymy średnią aktywność.\n\n**Jaki odsetek użytkowników będzie miał aktywność poniżej tej średniej?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Średnia leży tam, gdzie wartości się równoważą. Ale co się dzieje ze średnią, gdy kilku użytkowników ma ogromne wartości, a reszta niewiele?',
    'Kilka wielkich wartości podnosi średnią. Zapytaj, czy „zwykły” użytkownik leży powyżej, czy poniżej tak podniesionej średniej i czy takich zwykłych jest mało, czy dużo.',
    `szansa poniżej średniej = 1 − (minimum / średnia) do potęgi [[wykładnik ogona|wykładnik]] = 1 − (${fmtInt(MIN)} / ${fmtInt(meanPareto())}) do potęgi ${f2(ALPHA)} = 1 − ${f2(sfPareto(meanPareto()))} = ${f2(BELOW_TRUTH)}, czyli ok. ${pct(BELOW_TRUTH)}.`,
  ],
  explanation: `Poniżej średniej leży ok. ${pct(BELOW_TRUTH)} użytkowników, bo średnią podnosi nieliczny ogon najaktywniejszych. Średnia w takich danych nie opisuje „typowego” użytkownika.`,
  reveal(answer, state) {
    const g = Number(answer);
    const d = derived((state as State).pool);
    const verdict = belowVerdict(g, d.below);
    const sf = sfPareto(meanPareto());
    const calc = `1 − ${f2(sf)} = ${f2(BELOW_TRUTH)}`;
    const tail = ` W tych ${uz(POOL_N)} poniżej własnej średniej jest ${pct(d.below)}.`;
    const truthText = `ze wzoru ${pct(BELOW_TRUTH)}, w tej grupie ${pct(d.below)}`;
    if (verdict === 'trafione') return { truthText, verdict, comment: `Trafione: ${calc}. Średnią podnosi nieliczny ogon, więc poniżej niej leży zdecydowana większość.${tail}` };
    if (Math.abs(g - 50) <= 8) return { truthText, verdict, comment: `„Średnia dzieli grupę na pół” — tak jest w dzwonie, nie tutaj. Połowę odcina mediana. Nieliczni z ogromną aktywnością podnoszą średnią, więc poniżej niej leży ${calc.split('= ')[1]}, czyli ok. ${pct(BELOW_TRUTH)}.${tail}` };
    return { truthText, verdict, comment: `${g > BELOW_TRUTH * 100 ? 'Za dużo' : 'Za mało'}: ${calc}.${tail}` };
  },
  samples: { correct: SAMPLE_BELOW, wrong: 50 },
};

// ───────────────────────────── kroki ─────────────────────────────

const EXAMPLE_WEEKS = [20, 50] as const;
const AVG_CLOUD = (c: Cloud): string => fmtFixed(medianOf(c.alphas), 2);

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: staż razy wzrost',
    what: (s) => {
      const x = s.pool.subarray(0, MACHINE_N);
      const stays = Array.from(x, stayOf);
      const hi = Math.max(...stays);
      const lo = Math.min(...stays);
      return (
        `Losujemy ${uz(MACHINE_N)}. Każdy zostaje przez losowo wiele tygodni: staż ma [[rozkład wykładniczy]] (exponential distribution) ze średnią ${tyg(MEAN_STAY)}, bo użytkownicy odchodzą bez pamięci ([[brak pamięci]]). Nowy użytkownik robi ${fmtInt(MIN)} interakcji tygodniowo, a z każdym tygodniem stażu jego aktywność mnoży się przez ${fmtNum(GROWTH)}.\n\n` +
        `aktywność = ${fmtInt(MIN)} × ${fmtNum(GROWTH)} do potęgi (staż w tygodniach). Przykłady liczbowe stoją we wzorach pod sceną.

` +
        `W tym losowaniu najkrótszy staż to ${fmtFixed(lo, 1)} tyg. (aktywność ${fmtInt(MIN * growthPow(lo))}), a najdłuższy ${fmtFixed(hi, 1)} tyg. (aktywność ${fmtInt(MIN * growthPow(hi))}).`
      );
    },
    why: `Kilka długich staży, pomnożonych wiele razy, daje ogromne wartości, a reszta zostaje nisko. Czy taka grupa ma „typowego” użytkownika, sprawdzimy na całej populacji w kroku ${stepNo('tysiac')}.`,
    formulas: () =>
      EXAMPLE_WEEKS.map(
        (w): LiveFormula => ({
          result: term(`aktywność po ${fmtCountCase(w, 'tygodniu', 'tygodniach')} stażu`, MIN * growthPow(w), fmtInt(MIN * growthPow(w))),
          expr: [minTerm(), '×', term(`${fmtNum(GROWTH)} do potęgi ${fmtInt(w)}`, growthPow(w), f2(growthPow(w)))],
        }),
      ),
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 4,
      lead: `Użytkownicy zbierają staż tydzień po tygodniu, a aktywność każdego z nich rośnie o ${fmtPct(GROWTH - 1)} co tydzień.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, { weeks: ease(t) * maxStay(next) })),
    },
  },
  {
    id: 'tysiac',
    title: `${fmtInt(POOL_N)} użytkowników: histogram nic nie mówi`,
    predict: predictBelow,
    controls: ['alfa'],
    what: (s, env) => {
      const d = derived(s.pool);
      const a = alphaOf(env);
      const x200 = sfPareto(200, a);
      return (
        `Do tych ${fmtInt(MACHINE_N)} dołożyliśmy resztę: razem ${uz(POOL_N)} z tej samej maszyny. Na histogramie (koszyki co ${fmtInt(HIST_BIN)} interakcji) pierwszy koszyk zawiera ${fmtInt(d.first)} użytkowników (${pct(d.first / POOL_N)}), ${d.over > 0 ? `a ${fmtCount(d.over, 'użytkownik', 'użytkownicy', 'użytkowników')} ${verbFor(d.over, 'ma', 'mają', 'ma')} co najmniej ${fmtInt(HIST_MAX)} interakcji i ${verbFor(d.over, 'nie mieści', 'nie mieszczą', 'nie mieści')} się na wykresie` : `a żaden nie ma ${fmtInt(HIST_MAX)} interakcji ani więcej`}. Histogram liniowy prawie nic nie pokazuje.\n\n` +
        `Na wykresie log–log (obie osie w [[skala logarytmiczna|skali logarytmicznej]]) punkty „odsetek użytkowników z aktywnością co najmniej x” układają się w prostą. To [[rozkład Pareto]] (Pareto distribution), a prosta to [[prawo potęgowe]] (power law): odsetek powyżej x = (minimum / x) do potęgi wykładnik. Dla x = 200: (${fmtInt(MIN)} / 200) do potęgi ${fmtNum(a, 2)} = ${fmtNum(MIN / 200, 2)} do potęgi ${fmtNum(a, 2)} ≈ ${fmtFixed(x200, 3)}.\n\n` +
        `Parametry są dwa: minimum (najmniejsza możliwa aktywność, ${fmtInt(MIN)}; to [[parametr skali]] z lekcji 3.11) i [[wykładnik ogona]] (tail index; to [[parametr kształtu]] tego rozkładu), który mówi, jak szybko ogon maleje. Suwakiem wykładnika ustaw prostą tak, by przechodziła przez punkty.`
      );
    },
    why: (_s, env) => `Prosta na wykresie log–log to podpis prawa potęgowego: każde „10 razy dalej” jest ${krotnie(Math.pow(10, alphaOf(env)), 1)} rzadsze, bez względu na to, gdzie jesteśmy. Skąd bierze się taki kształt, pokaże krok ${stepNo('mechanizm')}.`,
    formulas: (_s, env) => {
      const a = alphaOf(env);
      const mn = meanPareto();
      return [
        {
          result: term('szansa poniżej średniej', BELOW_TRUTH, f2(BELOW_TRUTH)),
          expr: ['1', '−', '(', minTerm(), '/', term(`średnia ze wzoru (krok ${stepNo('srednia')})`, mn, fmtInt(mn)), ')', 'do potęgi', alphaTerm(ALPHA)],
          note: `To odpowiedź na pytanie z predykcji. Skąd średnia ${fmtInt(mn)}, wyjaśnia krok ${stepNo('srednia')}.`,
        },
        {
          result: term('odsetek powyżej 200', sfPareto(200, a), fmtFixed(sfPareto(200, a), 3), 'model'),
          expr: ['(', minTerm(), '/', term('x', 200, '200'), ')', 'do potęgi', alphaTerm(a)],
        },
        {
          result: term('„10 razy dalej” jest rzadsze razy', Math.pow(10, a), fmtNum(Math.pow(10, a), 1), 'model'),
          expr: ['10', 'do potęgi', alphaTerm(a)],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 3.5,
      lead: 'Na tej samej grupie rysujemy histogram, a potem te same dane na osiach logarytmicznych.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        return sceneAt(next, env, { grow: ease(Math.min(1, t / 0.45)), reveal: ease(Math.max(0, (t - 0.45) / 0.45)), lineGrow: Math.max(0, (t - 0.9) / 0.1) });
      },
    },
  },
  {
    id: 'mechanizm',
    title: 'Skąd potęga: logarytm robi z niej wykładniczy',
    what: (s) => {
      const d = derived(s.pool);
      return (
        `Zamieniamy aktywność na logarytm naturalny (ln), czyli odwrotność „e do potęgi” z kalkulatora. Logarytm „odwija” mnożenie: ln(aktywność / ${fmtInt(MIN)}) = ${f4(TAU)} × staż, bo ln ${fmtNum(GROWTH)} = ${f4(TAU)}. Każdy tydzień dodaje więc tyle samo i na lewym wykresie wszyscy użytkownicy leżą na jednej prostej.\n\n` +
        `Staż ma rozkład wykładniczy ze średnią ${tyg(MEAN_STAY)} (w tej grupie ${fmtFixed(d.meanStay, 1)} tyg.). Z tych dwóch liczb wynika wykładnik ogona = 1 / (tempo wzrostu × średni staż) = 1 / (${f4(TAU)} × ${fmtInt(MEAN_STAY)}) = ${f2(ALPHA)}.`
      );
    },
    why: 'Szybszy wzrost albo dłuższy staż daje mniejszy wykładnik, czyli cięższy ogon. Tak powstaje prawo potęgowe wszędzie tam, gdzie popularność rośnie z popularnością, a długi staż mnoży aktywność.',
    formulas: () => [
      { result: term('tempo wzrostu', TAU, f4(TAU)), expr: ['ln (', term('wzrost na tydzień', GROWTH, fmtNum(GROWTH)), ')'], note: 'ln to logarytm naturalny: ln(1,09) to liczba, do której potęgi trzeba podnieść e, żeby wyszło 1,09.' },
      { result: alphaTerm(ALPHA), expr: ['1', '/', '(', term('tempo wzrostu', TAU, f4(TAU)), '×', term('średni staż (tygodnie)', MEAN_STAY, fmtInt(MEAN_STAY)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'czolowka',
    title: 'Udział czołówki',
    what: (s) => {
      const d = derived(s.pool);
      return (
        `Ustawiamy użytkowników od najaktywniejszego i patrzymy, jaką część całego ruchu robi dana czołówka. To [[krzywa Lorenza]] (Lorenz curve) w wersji od najaktywniejszych; przekątna oznacza, że wszyscy robią tyle samo. Wzór z teorii: udział najaktywniejszego ułamka = ułamek do potęgi (1 − 1 / wykładnik) = ułamek do potęgi ${fmtFixed(topExponent(), 3)}. Najaktywniejszy 1% robi ${pct(topShareTheory(0.01))} ruchu, 10% robi ${pct(topShareTheory(0.1))}, a 20% robi ${pct(topShareTheory(0.2))} (to „zasada 80/20”).\n\n` +
        `W tej grupie ${uz(POOL_N)} najaktywniejszy 1% (${osob(d.topN)}) zrobił ${pct(d.share)} ruchu, czyli ${d.share < SHARE_THEORY ? `mniej niż daje wzór. Dlaczego, wyjaśnia krok ${stepNo('odpowiedz')}` : `więcej niż daje wzór: jeden olbrzym w próbie potrafi tyle zrobić. Co wychodzi zwykle, pokazuje krok ${stepNo('odpowiedz')}`}.`
      );
    },
    why: `„1% robi połowę” to nie anegdota, tylko wprost wykładnik ${f2(ALPHA)}: inny wykładnik da inną krzywą. Do tego wniosku brakuje jeszcze jednego: ile wynosi udział przy innej liczbie użytkowników.`,
    formulas: () => [
      { result: term('wykładnik potęgi', topExponent(), fmtFixed(topExponent(), 3)), expr: ['1', '−', '1', '/', alphaTerm(ALPHA)] },
      ...MARK_FRACTIONS.map(
        (f): LiveFormula => ({
          result: term(`udział najaktywniejszych ${pct(f)}`, topShareTheory(f), pct(topShareTheory(f)), 'czolowka'),
          expr: [term('ułamek', f, fmtNum(f, 2)), 'do potęgi', term('wykładnik potęgi', topExponent(), fmtFixed(topExponent(), 3))],
        }),
      ),
    ],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 3,
      lead: 'Użytkownicy ustawiają się od najaktywniejszego, a krzywa odrywa się od przekątnej.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : t < 0.4 ? sceneAt(prev, env) : sceneAt(next, env, { lzGrow: ease((t - 0.4) / 0.6) })),
    },
  },
  {
    id: 'srednia',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const d = derived(s.pool);
      const mn = meanPareto();
      return (
        `Na wykresie log–log zaznaczamy [[mediana|medianę]] i średnią ze wzorów: mediana ${fmtInt(medianPareto())}, średnia ${fmtInt(mn)}. Średnia leży o wiele wyżej, bo ciągną ją nieliczni z długim stażem. Średnia istnieje tylko przy wykładniku większym niż 1, a [[odchylenie standardowe]] tylko przy wykładniku większym niż 2; przy ${f2(ALPHA)} odchylenie z danych nie ustala się: rośnie, im więcej użytkowników dokładamy.\n\n` +
        `W tej grupie ${uz(POOL_N)} średnia z danych to ${fmtInt(d.mean)} (${d.mean < mn ? 'poniżej' : 'powyżej'} wzoru), mediana ${fmtInt(d.median)}, odchylenie ${fmtInt(d.sd)}. Przy innym ziarnie wyjdą inne liczby: średnia z próby zwykle wychodzi poniżej ${fmtInt(mn)} i skacze od próby do próby. To zjawisko z lekcji 2.14: [[średnia bieżąca]] nie chce się ustabilizować; teraz wiemy, z jakiego rozkładu to wynika.`
      );
    },
    why: 'Dla takich danych nie raportujemy „średnia ± odchylenie”. Podajemy medianę i percentyle albo wykładnik, który nie zależy od jednego olbrzyma w próbie.',
    formulas: () => {
      const m = medianPareto();
      const half = Math.pow(2, 1 / ALPHA);
      return [
        { result: term('średnia', meanPareto(), fmtInt(meanPareto()), 'srednia'), expr: [alphaTerm(ALPHA), '×', minTerm(), '/', '(', alphaTerm(ALPHA), '−', '1', ')'] },
        { result: term('mediana', m, fmtInt(m), 'mediana'), expr: [minTerm(), '×', term('2 do potęgi (1 / wykładnik)', half, f2(half))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź: udział zależy od liczby użytkowników, wykładnik nie',
    what: (s) => {
      const w = s.worlds!;
      const meds = w.clouds.map((c) => medianOf(c.shares));
      const below = meds.every((m) => m < SHARE_THEORY);
      return (
        `Powtarzamy losowanie ${fmtInt(WORLDS)} razy dla ${fmtInt(PILOT_N)}, ${fmtInt(POOL_N)} i ${fmtInt(QUARTER_N)} użytkowników z tej samej maszyny (pierwsze losowanie to to z pytania, pomarańczowe). Na górnym wykresie każdy punkt to udział najaktywniejszego 1% w jednym losowaniu. W tym losowaniu mediany to ${pct(meds[0])}, ${pct(meds[1])} i ${pct(meds[2])}; zwykle wychodzi ok. ${pct(REF_TOP_SHARE[PILOT_N])}, ${pct(REF_TOP_SHARE[POOL_N])} i ${pct(REF_TOP_SHARE[QUARTER_N])}. ` +
        `${below ? `Żadna mediana nie sięga ${pct(SHARE_THEORY)}` : `Co najmniej jedna mediana sięga ${pct(SHARE_THEORY)}`} — to granica dla nieskończenie wielu użytkowników. W skończonej grupie największe wartości jeszcze się nie trafiły.\n\n` +
        `Wykładnik liczymy z danych tak: wykładnik z danych = liczba użytkowników / suma ln(aktywność / minimum). Średnia tych logarytmów to 1 / wykładnik, czyli powrót do kroku ${stepNo('mechanizm')}. Pilotaż z pytania daje ${f2(s.pilot.alpha)}, kwartał ${f2(s.quarter.alpha)}; mediany ${fmtInt(WORLDS)} losowań to ${AVG_CLOUD(w.clouds[0])}, ${AVG_CLOUD(w.clouds[1])} i ${AVG_CLOUD(w.clouds[2])}. Przy ${fmtInt(PILOT_N)} użytkownikach oszacowanie waha się od ok. ${fmtNum(REF_ALPHA[PILOT_N][0], 2)} do ${fmtNum(REF_ALPHA[PILOT_N][1], 2)}, przy ${fmtInt(QUARTER_N)} od ok. ${fmtNum(REF_ALPHA[QUARTER_N][0], 2)} do ${fmtNum(REF_ALPHA[QUARTER_N][1], 2)}. Na prawym wykresie oba zbiory leżą na jednej prostej.`
      );
    },
    why: (s) =>
      `Zachowanie użytkowników się nie zmieniło: obie grupy pochodzą z tej samej maszyny o wykładniku ${f2(ALPHA)}. ${pilotRangeText(s.pilot.alpha, s.quarter.alpha)} Udział 1% rośnie natomiast z liczbą użytkowników, bo w większej grupie trafiają się coraz aktywniejsi. Raport porównał więc dwie różne liczby. Porównuj wykładnik albo udział przy tej samej liczbie użytkowników.\n\n` +
      'Takie rozkłady spotkasz w telemetrii wszędzie, gdzie wartość rośnie z wartością: interakcje i sesje na użytkownika, pobrania map, liczba zgłoszeń na wersję klienta, czas przestoju ([[długi ogon]] z lekcji 0.5, [[wykładnik ogona]] z lekcji 2.14). Pokrewne: rozkład wykładniczy (lekcja 3.10), logarytmiczno-normalny (lekcja 3.12; jego ogon wygina się na wykresie log–log), mieszanki (lekcja 3.17) i przekształcenia (lekcja 3.20).',
    formulas: (s) =>
      [
        { n: PILOT_N, alpha: s.pilot.alpha, name: 'pilotaż' },
        { n: QUARTER_N, alpha: s.quarter.alpha, name: 'kwartał' },
      ].map(({ n, alpha, name }): LiveFormula => {
        const total = n / alpha;
        return {
          result: term(`wykładnik z danych (${name})`, alpha, f2(alpha)),
          expr: [term(`liczba użytkowników (${name})`, n, fmtInt(n)), '/', term('suma ln(aktywność / minimum)', total, fmtFixed(total, 3))],
        };
      }),
    apply: (s, env) => {
      const { clouds, quarter } = worldClouds(env);
      return { ...s, phase: 6, worlds: { clouds, quarterPts: survivalPoints(sortedDesc(quarter), thinRanks(QUARTER_N)) } };
    },
  },
];

// ───────────────────────────── lekcja ─────────────────────────────

const setup = (env: Env): State => {
  const x = activities(uniforms(env.rng(STREAM_USERS), QUARTER_N));
  return { phase: 0, pool: x.slice(0, POOL_N), pilot: summaryOf(x.subarray(0, PILOT_N)), quarter: summaryOf(x), worlds: null };
};

const lesson: Lesson<State> = {
  id: '3.13',
  title: 'Czy ruch skupił się w rękach garstki?',
  part: 3,
  level: 'pogłębienie',
  requires: ['2.14'],
  defaultSeed: DEFAULT_SEED_X,
  question: (s) =>
    `W pilotażu Stacji było ${uz(PILOT_N)} i najaktywniejszy z nich, czyli 1%, zrobił ${pct(s.pilot.share)} wszystkich interakcji w tygodniu. Po premierze w kwartale jest ${uz(QUARTER_N)}, a najaktywniejszy 1% (${osob(topCount(QUARTER_N))}) robi już ${pct(s.quarter.share)} interakcji. Raport pisze: „ruch skoncentrował się w rękach garstki”.\n\n` +
    'Czy użytkownicy zaczęli zachowywać się inaczej? Ile ruchu robi 1% „w teorii” i jak porównywać koncentrację, gdy liczba użytkowników się zmienia?',
  params: [{ id: 'alfa', label: 'Wykładnik ogona (prosta modelu)', help: 'Nachylenie prostej na wykresie log–log: większy wykładnik, szybciej maleje ogon.', kind: 'slider', default: ALPHA, min: 0.8, max: 3, step: 0.02, format: (v) => fmtNum(v, 2) }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
