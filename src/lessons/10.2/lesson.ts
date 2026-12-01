// Lekcja 10.2 — Autokorelacja: ile informacji jest w 1 440 minutach.
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean } from '../../stats/describe';
import { acf, acfBands, effectiveSampleSize } from '../../stats/timeseries';
import {
  BLOCK, BLOCK_ACF1, BLOCK_COUNT, BLOCK_NAIVE_HALF, BLOCK_SD, DAYS, DEFAULT_SEED_102, HALF_LIFE, HONEST_HALF, HOURS, JUMP_LAG, JUMP_N, JUMP_SIZE,
  LEVEL, MAX_LAG, NAIVE_HALF, NOISE_BAND, N_MIN, PHI, RHYTHM_CONFIG, RHYTHM_LAG, THIN, THIN_COUNT, THIN_NEFF, THIN_R, TOTAL_SD, TRUTH_DEFF,
  TRUTH_NEFF, TRUTH_NEFF_EXACT, TRUTH_SUM, WEEK_H, Z, blockMeans, dayStats, drawDay, drawShapes, halfWidth, jumpAcfExpected, neffVerdict,
  peakLags, r2, simSummary, stepSimulation, thinned, truthAcf, type DayStats, type SimDay,
} from './model';
import { CAM_STEPS, CORR, HIST, TOP, type Box, correlogramActors, fmtHalf, fmtMs1, fmtR, histCounts, histogramActors, miniSeries, seriesActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  xs: number[];
  sim: SimDay[];
  rhythm: number[];
  jump: number[];
}
export type View = 'minuty' | 'bloki' | 'co30';
const STEP_ORDER = ['naiwny', 'pamiec', 'efekt', 'liczebnosc', 'sprawdzian', 'zrodla', 'bloki', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
const phaseOf = (id: (typeof STEP_ORDER)[number]): number => stepNo(id);

// ───────────── pamięć podręczna statystyk (view woła się często) ─────────────
const statsCache = new WeakMap<readonly number[], DayStats>();
export function statsOf(xs: readonly number[]): DayStats {
  let st = statsCache.get(xs);
  if (!st) { st = dayStats(xs); statsCache.set(xs, st); }
  return st;
}
const meanCache = new WeakMap<readonly number[], number>();
const meanOf = (xs: readonly number[]): number => { let m = meanCache.get(xs); if (m === undefined) { m = mean(xs); meanCache.set(xs, m); } return m; };
interface Shapes { rRhythm: number[]; rJump: number[]; deffJump: number; sumJump: number }
const shapesCache = new WeakMap<readonly number[], Shapes>();
export function shapesOf(s: State): Shapes {
  let sh = shapesCache.get(s.jump);
  if (!sh) {
    const e = effectiveSampleSize(s.jump);
    const sumJump = Math.round(((e.inflation - 1) / 2) * 100) / 100;
    sh = { rRhythm: Array.from(acf(s.rhythm, RHYTHM_LAG)), rJump: Array.from(acf(s.jump, JUMP_LAG)), sumJump, deffJump: 1 + 2 * sumJump };
    shapesCache.set(s.jump, sh);
  }
  return sh;
}
const simCache = new WeakMap<readonly SimDay[], ReturnType<typeof simSummary>>();
export function simOf(sim: readonly SimDay[]): ReturnType<typeof simSummary> {
  let r = simCache.get(sim);
  if (!r) { r = simSummary(sim); simCache.set(sim, r); }
  return r;
}

const lagOf = (env: Env): number => Math.round(Number(env.params.lag ?? 1));
const viewOf = (env: Env): View => (env.params.widok === 'bloki' || env.params.widok === 'co30' ? env.params.widok : 'minuty');
const minutes = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
const ms2 = (v: number): string => fmtFixed(v, 2);
/** Zakres osi szeregu: 17,5–22,5 ms. */
const DOMAIN: [number, number] = [LEVEL - 2.5, LEVEL + 2.5];
export const HIST_DOMAIN: [number, number] = [LEVEL - 0.6, LEVEL + 0.6];
const HIST_BINS = 30;
const THIN_NAIVE_HALF = halfWidth(TOTAL_SD, THIN_COUNT), THIN_HONEST_HALF = halfWidth(TOTAL_SD, THIN_NEFF);
/** Pary (naiwny, uczciwy) pół szerokości przedziału dla widoku kroku 7. */
export function halves(v: View): { naive: number; honest: number } {
  if (v === 'bloki') return { naive: BLOCK_NAIVE_HALF, honest: HONEST_HALF };
  if (v === 'co30') return { naive: THIN_NAIVE_HALF, honest: THIN_HONEST_HALF };
  return { naive: NAIVE_HALF, honest: HONEST_HALF };
}

// ───────────── obraz ─────────────
function shapesScene(s: State): SceneSpec {
  const sh = shapesOf(s), w = 5.8, gap = 1.05, top = 9.8;
  const cols: Box[] = [0, 1, 2].map((i) => ({ x0: -8.5 + i * (w + gap), x1: -8.5 + i * (w + gap) + w, y0: -7.5, y1: 2.5 }));
  const mini = (b: Box): Box => ({ x0: b.x0, x1: b.x1, y0: 4.6, y1: 8.6 });
  const truthA = Array.from({ length: MAX_LAG + 1 }, (_, k) => truthAcf(k));
  const actors: ActorSpec[] = [
    miniSeries('a-', s.xs, mini(cols[0])), miniSeries('b-', s.rhythm, mini(cols[1])), miniSeries('c-', s.jump, mini(cols[2])),
    ...correlogramActors('a-', truthA, cols[0], { maxLag: MAX_LAG, rDomain: [-1, 1], band: NOISE_BAND, lagTicks: [0, 60, 120], lagTitle: 'opóźnienie (minuty)', yAxis: true }),
    ...correlogramActors('b-', sh.rRhythm, cols[1], { maxLag: RHYTHM_LAG, rDomain: [-1, 1], band: acfBands(s.rhythm.length), lagTicks: [0, HOURS, WEEK_H], lagTitle: 'opóźnienie (godziny)' }),
    ...correlogramActors('c-', sh.rJump, cols[2], { maxLag: JUMP_LAG, rDomain: [-1, 1], band: acfBands(s.jump.length), lagTicks: [0, 10, 30, 50], lagTitle: 'opóźnienie (minuty)' }),
    { kind: 'labels', id: 'tytuly', items: [
      { key: 'a', pos: [(cols[0].x0 + cols[0].x1) / 2, top, 0], text: '(a) bezwładność', style: 'title', keepLit: true },
      { key: 'b', pos: [(cols[1].x0 + cols[1].x1) / 2, top, 0], text: '(b) rytm', style: 'title', keepLit: true },
      { key: 'c', pos: [(cols[2].x0 + cols[2].x1) / 2, top, 0], text: '(c) zmiana poziomu', style: 'title', keepLit: true },
    ] },
  ];
  return { camera: CAM_STEPS, actors, caption: 'Nad każdym korelogramem miniatura szeregu. (a) słupki z prawdy, (b) i (c) z danych tego losowania; szare tło to pas szumu.' };
}

export function stepScene(s: State, env: Env, grow = 1, shown: number = s.sim.length): SceneSpec {
  if (s.phase === phaseOf('zrodla')) return shapesScene(s);
  const actors: ActorSpec[] = [];
  const has = s.xs.length > 0, st = has && s.phase >= phaseOf('pamiec') ? statsOf(s.xs) : null;
  const v: View = s.phase === phaseOf('bloki') ? viewOf(env) : 'minuty';
  const hv = halves(v);
  const withHonest = s.phase >= phaseOf('sprawdzian');
  const common = { span: N_MIN, domain: DOMAIN, grow, mean: has ? meanOf(s.xs) : null, naive: has ? hv.naive : null, honest: withHonest ? hv.honest : null };
  if (v === 'bloki') actors.push(...seriesActors('', blockMeans(s.xs, BLOCK), TOP, { ...common, stepMin: BLOCK, mode: 'blocks', faint: s.xs }));
  else if (v === 'co30') actors.push(...seriesActors('', thinned(s.xs, THIN), TOP, { ...common, stepMin: THIN, mode: 'dots', faint: s.xs }));
  else actors.push(...seriesActors('', s.xs, TOP, { ...common, stepMin: 1, mode: 'line', shift: s.phase === phaseOf('pamiec') ? lagOf(env) : null }));
  if (st && s.phase >= phaseOf('pamiec')) {
    const mark = s.phase === phaseOf('pamiec') ? lagOf(env) : null;
    actors.push(...correlogramActors('', st.r, CORR, {
      maxLag: MAX_LAG, rDomain: [-0.2, 1], band: NOISE_BAND, truth: (k) => truthAcf(k), mark,
      accentUntil: s.phase >= phaseOf('efekt') ? Math.min(MAX_LAG, st.lagsUsed) : 0, lagTicks: [0, 30, 60, 90, 120], lagTitle: 'opóźnienie (minuty)', yAxis: true,
    }));
    if (mark !== null) actors.push({ kind: 'labels', id: 'lag', items: [{ key: 'l', pos: [CORR.x1, CORR.y1 + 0.55, 0.2], text: `opóźnienie ${fmtInt(mark)} min: ${fmtR(st.r[mark])}`, color: 'ink', anchor: 'right' }] });
  }
  if (s.sim.length > 0) {
    const all = s.sim.map((d) => d.mean);
    actors.push(...histogramActors('', all.slice(0, shown), HIST, { domain: HIST_DOMAIN, bins: HIST_BINS, truth: LEVEL, naive: hv.naive, honest: hv.honest, scaleMax: Math.max(...histCounts(all, HIST_DOMAIN, HIST_BINS)) }));
  }
  const captions: Record<number, string> = {
    0: 'Tu pojawi się szereg minut jednej doby.',
    1: 'Niebieska linia: minuty doby. Przerywana: średnia. Pomarańczowy pas: przedział naiwny.',
    2: 'Szara linia to kopia przesunięta o wybrane opóźnienie. Na dole korelogram; przerywana krzywa to prawda.',
    3: 'Zakreślone słupki: suma autokorelacji do pierwszej niedodatniej.',
    4: 'Zakreślone słupki: suma autokorelacji do pierwszej niedodatniej.',
    5: 'Histogram: średnie dób z symulacji. Klamry: przedział naiwny (pomarańczowy) i uczciwy (niebieski).',
    7: v === 'bloki' ? `Słupki: średnie ${fmtInt(BLOCK)}-minutowe.` : v === 'co30' ? `Kropki: co ${fmtInt(THIN)}. minuta.` : 'Pełny zapis co minutę.',
    8: 'Niebieski pas: uczciwy przedział. Pomarańczowy: naiwny.',
  };
  return { camera: CAM_STEPS, actors, caption: captions[s.phase] ?? '' };
}
const view = (s: State, env: Env): SceneSpec => stepScene(s, env);
const setup = (_env: Env): State => ({ phase: 0, xs: [], sim: [], rhythm: [], jump: [] });

// ───────────── wzory ─────────────
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const sdShown = (st: DayStats): number => r2(st.sd);
export function naiveFormula(st: DayStats): LiveFormula {
  const s2 = sdShown(st);
  return { result: term('pół szerokości przedziału naiwnego (ms)', (Z * s2) / Math.sqrt(N_MIN), fmtHalf((Z * s2) / Math.sqrt(N_MIN)), 'naiwny'),
    expr: [term('kwantyl 95%', Z, fmtNum(Z)), '×', term('odchylenie minut (ms)', s2, ms2(s2), 'szereg'), '/', '√', term('liczba minut', N_MIN, fmtInt(N_MIN))] };
}
export function lagFormulas(xs: readonly number[], st: DayStats, L: number): LiveFormula[] {
  let num = 0, den = 0;
  for (let t = 0; t < xs.length; t++) { den += (xs[t] - st.mean) ** 2; if (t >= L) num += (xs[t] - st.mean) * (xs[t - L] - st.mean); }
  const n1 = Math.round(num * 10) / 10, d1 = Math.round(den * 10) / 10;
  return [
    { result: term(`autokorelacja przy opóźnieniu ${fmtInt(L)} (ta doba)`, n1 / d1, fmtR(n1 / d1), 'korelogram'),
      expr: [term('suma iloczynów odchyleń minut odległych o opóźnienie', n1, fmtFixed(n1, 1)), '/', term('suma kwadratów odchyleń', d1, fmtFixed(d1, 1))] },
    { result: term(`prawda przy opóźnieniu ${fmtInt(L)}`, truthAcf(L), fmtR(truthAcf(L)), 'prawda'),
      expr: [term('pamięć', PHI, fmtR(PHI)), 'do potęgi', term('opóźnienie', L, fmtInt(L))] },
  ];
}
export function deffFormulas(st: DayStats): LiveFormula[] {
  return [
    { result: term('efekt schematu (prawda)', TRUTH_DEFF, fmtInt(TRUTH_DEFF), 'suma'), expr: [term('jeden', 1, '1'), '+', term('dwa', 2, '2'), '×', term('suma autokorelacji (prawda)', TRUTH_SUM, fmtInt(TRUTH_SUM), 'suma')] },
    { result: term('efekt schematu (ta doba)', st.deff, ms2(st.deff), 'suma'), expr: [term('jeden', 1, '1'), '+', term('dwa', 2, '2'), '×', term('suma słupków do pierwszego niedodatniego', st.sum, ms2(st.sum), 'suma')] },
  ];
}
export function neffFormulas(st: DayStats): LiveFormula[] {
  const one = r2(1 - PHI), two = r2(1 + PHI);
  return [
    { result: term('efektywna liczebność (prawda)', TRUTH_NEFF, fmtFixed(TRUTH_NEFF, 1)), expr: [term('liczba minut', N_MIN, fmtInt(N_MIN)), '/', term('efekt schematu', TRUTH_DEFF, fmtInt(TRUTH_DEFF), 'suma')] },
    { result: term('skrót z autokorelacji przy opóźnieniu 1', (N_MIN * one) / two, fmtFixed((N_MIN * one) / two, 1)), expr: [term('liczba minut', N_MIN, fmtInt(N_MIN)), '×', term('(1 − autokorelacja(1))', one, `(1 − ${fmtR(PHI)})`), '/', term('(1 + autokorelacja(1))', two, `(1 + ${fmtR(PHI)})`)] },
    { result: term('efektywna liczebność (ta doba)', N_MIN / st.deff, fmtFixed(N_MIN / st.deff, 1)), expr: [term('liczba minut', N_MIN, fmtInt(N_MIN)), '/', term('efekt schematu (ta doba)', st.deff, ms2(st.deff), 'suma')] },
  ];
}
const honestTruthFormula = (): LiveFormula => {
  const s2 = r2(TOTAL_SD), n1 = Math.round(TRUTH_NEFF * 10) / 10, h = (Z * s2) / Math.sqrt(n1);
  return { result: term('pół szerokości uczciwego przedziału (ms)', h, fmtHalf(h), 'uczciwy'),
    expr: [term('kwantyl 95%', Z, fmtNum(Z)), '×', term('odchylenie minut (prawda, ms)', s2, ms2(s2)), '/', '√', term('efektywna liczebność', n1, fmtFixed(n1, 1))] };
};
function coverageFormula(label: string, share: number, n: number, tag: string): LiveFormula {
  const k = Math.round(share * n);
  return { result: term(label, k / n, fmtPct(k / n), tag), expr: [term(`doby, w których przedział łapie ${fmtMs1(LEVEL)} ms`, k, fmtInt(k)), '/', term('liczba dób', n, fmtInt(n))] };
}
export function viewFormulas(v: View): LiveFormula[] {
  if (v === 'bloki') {
    const s2 = BLOCK_SD, h = BLOCK_NAIVE_HALF;
    return [{ result: term('pół szerokości z bloków liczonych jak niezależne (ms)', h, fmtHalf(h), 'naiwny'), expr: [term('kwantyl 95%', Z, fmtNum(Z)), '×', term('odchylenie bloków (ms)', s2, fmtHalf(s2)), '/', '√', term('liczba bloków', BLOCK_COUNT, fmtInt(BLOCK_COUNT))] }, honestTruthFormula()];
  }
  if (v === 'co30') {
    const rr = r2(THIN_R);
    return [{ result: term(`efektywna liczebność zapisu co ${fmtInt(THIN)} minut`, THIN_NEFF, fmtFixed(THIN_NEFF, 1)), expr: [term('liczba punktów', THIN_COUNT, fmtInt(THIN_COUNT)), '×', term('(1 − autokorelacja sąsiadów)', 1 - rr, `(1 − ${fmtR(rr)})`), '/', term('(1 + autokorelacja sąsiadów)', 1 + rr, `(1 + ${fmtR(rr)})`)] }];
  }
  return [neffFormulas({ deff: TRUTH_DEFF } as DayStats)[1]];
}
function answerFormula(st: DayStats): LiveFormula {
  const s2 = sdShown(st), n1 = Math.round(TRUTH_NEFF * 10) / 10, h = (Z * s2) / Math.sqrt(n1);
  return { result: term('uczciwe pół szerokości (ms)', h, fmtHalf(h), 'uczciwy'), expr: [term('kwantyl 95%', Z, fmtNum(Z)), '×', term('odchylenie minut tej doby (ms)', s2, ms2(s2), 'szereg'), '/', '√', term('efektywna liczebność', n1, fmtFixed(n1, 1))] };
}

// ───────────── predykcje ─────────────
export const PREDICT_NEFF = '10.2-p-liczebnosc';
export const PREDICT_SHAPE = '10.2-p-ksztalt';
const predictNeff: PredictTask = {
  kind: 'predykcja', id: PREDICT_NEFF, title: 'ile pomiarów naprawdę',
  prompt: `Efekt schematu wyszedł ${fmtInt(TRUTH_DEFF)}: tyle razy wariancja średniej jest większa, niż gdyby minuty były niezależne. **Ile niezależnych pomiarów jest wartych tych ${fmtInt(N_MIN)} minut?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: N_MIN, step: 0.1, unit: 'pomiarów', format: (v) => fmtNum(v, 1) },
  hints: [
    'Pomyśl, od czego zależy wariancja średniej z niezależnych pomiarów.',
    'Przy niezależnych pomiarach wariancja średniej = rozrzut² / liczba pomiarów. Wariancja większa o tyle razy, ile wynosi efekt schematu, odpowiada liczbie pomiarów mniejszej o tyle samo razy.',
    `${fmtInt(N_MIN)} / ${fmtInt(TRUTH_DEFF)} = ${fmtNum(TRUTH_NEFF, 1)}, czyli ok. ${fmtInt(Math.round(TRUTH_NEFF))} pomiarów.`,
  ],
  explanation: `[[efektywna liczebność|Efektywna liczebność]] = liczba minut / efekt schematu = ${fmtInt(N_MIN)} / ${fmtInt(TRUTH_DEFF)} = ${fmtNum(TRUTH_NEFF, 1)}.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = neffVerdict(g);
    const comment = verdict === 'trafione' ? `Tak: ${fmtInt(N_MIN)} minut waży tyle, co ok. ${fmtInt(Math.round(TRUTH_NEFF))} niezależnych pomiarów.`
      : g >= 700 ? 'Kusi „trochę mniej niż wszystkie”. Ale efekt schematu dzieli liczbę pomiarów, a nie odejmuje od niej kilku procent.'
      : Math.abs(g - N_MIN * (1 - PHI)) <= 6 ? `To ${fmtInt(N_MIN)} × ${fmtR(1 - PHI)}: w skrócie zgubił się mianownik 1 + ${fmtR(PHI)}.`
      : 'Liczbę minut trzeba podzielić przez efekt schematu.';
    return { truthText: `ok. ${fmtNum(TRUTH_NEFF, 1)} (${fmtInt(N_MIN)} / ${fmtInt(TRUTH_DEFF)})`, verdict, comment };
  },
  samples: { correct: Math.round(TRUTH_NEFF), wrong: 720 },
};
const SHAPE_OPTIONS = [
  { id: 'gladko', text: 'gaśnie gładko do zera w kilkanaście–kilkadziesiąt opóźnień' },
  { id: 'fala', text: 'faluje, z górkami co stały okres' },
  { id: 'stoi', text: 'stoi wysoko i gaśnie bardzo wolno, przez dziesiątki opóźnień' },
  { id: 'pas', text: 'wszystkie słupki mieszczą się w pasie szumu' },
];
const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'który korelogram ma skok',
  prompt: `Za chwilę trzy korelogramy: [[bezwładność]] (persistence), rytm i zmiana poziomu. Szereg (c) ma minuty niezależne, ale w połowie poziom skacze o ${fmtNum(JUMP_SIZE)} ms. **Jak wygląda jego korelogram?**`,
  input: { type: 'choice', options: SHAPE_OPTIONS },
  hints: [
    'Autokorelacja porównuje każdą minutę z minutą odległą o opóźnienie: czy obie są po tej samej stronie średniej?',
    'Przed skokiem prawie wszystkie minuty leżą poniżej średniej całości, po skoku — powyżej. Minuty odległe nawet o kilkadziesiąt minut zwykle są po tej samej stronie skoku.',
    'Para po tej samej stronie skoku daje dodatni iloczyn odchyleń, a takich par jest większość dla każdego niedużego opóźnienia. Słupki stoją więc wysoko i spadają powoli.',
  ],
  explanation: 'Skok dzieli szereg na dwie połowy. Dla większości par minut obie leżą po tej samej stronie skoku, więc korelogram stoi wysoko i gaśnie powoli, choć minuty są niezależne.',
  reveal: (answer) => {
    const ok = answer === 'stoi';
    const comment = ok ? 'Tak: korelogram (c) stoi wysoko, choć w minutach nie ma żadnej pamięci.'
      : answer === 'fala' ? 'Falowanie daje rytm (b): ta sama pora wraca co okres. Skok wraca tylko raz, więc nie faluje.'
      : answer === 'gladko' ? 'Gładkie gaśnięcie daje bezwładność (a). Skok trzyma słupki wysoko dłużej.'
      : 'Minuty są niezależne, ale skok sam tworzy wysokie słupki.';
    return { truthText: SHAPE_OPTIONS[2].text, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'stoi', wrong: 'fala' },
};

// ───────────── kroki ─────────────
const stOf = (s: State): DayStats => statsOf(s.xs);
const steps: Array<Step<State>> = [
  {
    id: 'naiwny', title: 'Pytanie i odczyt naiwny',
    what: (s) => {
      const st = stOf(s), s2 = sdShown(st);
      return `Niebieska linia to [[szereg czasowy]] ${fmtCountCase(N_MIN, 'minuty', 'minut')} jednej doby. W tym losowaniu średnia wynosi ${ms2(st.mean)} ms (przerywana linia), a odchylenie minut ${ms2(s2)} ms. Dyżurny liczy przedział ze wzoru na [[błąd standardowy]]: pół szerokości = 1,96 × odchylenie / √liczba minut = 1,96 × ${ms2(s2)} / √${fmtInt(N_MIN)} = ${fmtHalf((Z * s2) / Math.sqrt(N_MIN))} ms. Pomarańczowy pas wokół średniej to ten [[przedział ufności]] — cienka kreska.`;
    },
    why: 'Ten wzór zakłada, że każda minuta przynosi nową informację, niezależną od poprzedniej. Właśnie to sprawdzimy w kolejnych krokach.',
    formulas: (s) => [naiveFormula(stOf(s))],
    apply: (s, env) => ({ ...s, phase: phaseOf('naiwny'), xs: drawDay(env) }),
    animate: { duration: 1.5, lead: 'Wpuszczamy minuty doby na wykres.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stepScene(next, env, ease(t))) },
  },
  {
    id: 'pamiec', title: 'Pamięć minut', controls: ['lag'],
    what: (s, env) => {
      const st = stOf(s), L = lagOf(env);
      return `Szara linia to kopia szeregu przesunięta o ${fmtCount(L, 'minutę', 'minuty', 'minut')}. Autokorelacja (autocorrelation) z lekcji 8.G2 mówi, jak bardzo szereg przypomina swoją przesuniętą kopię. Przy opóźnieniu ${fmtInt(L)} wynosi w tej dobie ${fmtR(st.r[L])}, a prawda to ${fmtR(PHI)} do potęgi ${fmtInt(L)}, czyli ${fmtR(truthAcf(L))}. Na dole korelogram: słupek dla każdego opóźnienia od 1 do ${fmtInt(MAX_LAG)} minut, szare tło to pas szumu ±${fmtFixed(NOISE_BAND, 3)}, przerywana krzywa to prawda. Słupki gasną powoli: prawda spada poniżej połowy dopiero po ${fmtCountCase(HALF_LIFE, 'minucie', 'minutach')} (${fmtR(PHI)} do potęgi ${fmtInt(HALF_LIFE)} to ${fmtR(truthAcf(HALF_LIFE))}). Suwak „opóźnienie” przesuwa kopię.`;
    },
    why: `Gdy pamięć gaśnie po kilku minutach, sąsiednie minuty niewiele się powtarzają. Tu minuta wie o następnej prawie wszystko. W kroku ${stepNo('efekt')} policzymy, ile to kosztuje.`,
    formulas: (s, env) => lagFormulas(s.xs, stOf(s), lagOf(env)),
    apply: (s) => ({ ...s, phase: phaseOf('pamiec') }),
  },
  {
    id: 'efekt', title: 'Efekt schematu szeregu',
    what: (s) => {
      const st = stOf(s);
      const off = st.lagsUsed > MAX_LAG ? ` (część z nich leży poza wykresem, który kończy się na ${fmtInt(MAX_LAG)})` : '';
      return `Zakreślone słupki to autokorelacje od opóźnienia 1 do ostatniego dodatniego — w tej dobie ${fmtCount(st.lagsUsed, 'słupek', 'słupki', 'słupków')}${off}; ich suma to ${ms2(st.sum)}. [[efekt schematu|Efekt schematu]] (design effect) szeregu = 1 + 2 × suma autokorelacji przy wszystkich opóźnieniach. Z prawdy: 1 + 2 × (${[1, 2, 3].map((k) => fmtR(truthAcf(k))).join(' + ')} + …) = 1 + 2 × ${fmtInt(TRUTH_SUM)} = ${fmtInt(TRUTH_DEFF)}. Z tej doby: 1 + 2 × ${ms2(st.sum)} = ${ms2(st.deff)}.`;
    },
    why: 'To ten sam mnożnik co w lekcji 5.8: ile razy wariancja średniej jest większa niż przy niezależnych pomiarach. Każda para minut, które „mówią to samo”, dokłada wariancji, a suma po wszystkich opóźnieniach zbiera je razem. Liczba z jednej doby jest chwiejna (zależy od fal tej doby), dlatego obok stoi prawda.',
    formulas: (s) => deffFormulas(stOf(s)),
    apply: (s) => ({ ...s, phase: phaseOf('efekt') }),
  },
  {
    id: 'liczebnosc', title: 'Efektywna liczebność', predict: predictNeff,
    what: (s) => {
      const st = stOf(s), one = r2(1 - PHI), two = r2(1 + PHI);
      return `[[efektywna liczebność|Efektywna liczebność]] (effective sample size) = liczba minut / efekt schematu = ${fmtInt(N_MIN)} / ${fmtInt(TRUTH_DEFF)} = ${fmtFixed(TRUTH_NEFF, 1)}. Skrót dla szeregu, którego pamięć gaśnie jak potęgi jednej liczby: liczba × (1 − autokorelacja(1)) / (1 + autokorelacja(1)) = ${fmtInt(N_MIN)} × (1 − ${fmtR(PHI)}) / (1 + ${fmtR(PHI)}) = ${fmtInt(N_MIN)} × ${fmtR(one)} / ${fmtR(two)} = ${fmtFixed((N_MIN * one) / two, 1)}. Dokładny wzór dla skończonej liczby minut daje ${fmtFixed(TRUTH_NEFF_EXACT, 1)}; przedziały w krokach i w piaskownicy liczymy z ${fmtFixed(TRUTH_NEFF, 1)}. Z tej doby: ${fmtInt(N_MIN)} / ${ms2(st.deff)} = ${fmtFixed(N_MIN / st.deff, 1)}.`;
    },
    why: `Ta liczba, a nie ${fmtInt(N_MIN)}, idzie do wzoru na błąd standardowy. Skrót to wzór z lekcji 8.G2 — teraz widać, skąd się bierze: przy takiej pamięci suma autokorelacji wynosi ${fmtR(PHI)} / (1 − ${fmtR(PHI)}), czyli ${fmtInt(TRUTH_SUM)}.`,
    formulas: (s) => neffFormulas(stOf(s)),
    apply: (s) => ({ ...s, phase: phaseOf('liczebnosc') }),
  },
  {
    id: 'sprawdzian', title: `Sprawdzian: ${fmtInt(DAYS)} dób bez żadnej zmiany`,
    what: (s) => {
      const sm = simOf(s.sim);
      return `Symulujemy ${fmtCount(DAYS, 'dobę', 'doby', 'dób')} tym samym mechanizmem: średnia ${fmtMs1(LEVEL)} ms, pamięć ${fmtR(PHI)}, rozrzut ${ms2(TOTAL_SD)} ms. Każda doba odkłada swoją średnią do histogramu w prawym dole. Odchylenie średnich w tej symulacji: ${fmtHalf(sm.sdMeans)} ms (wzór: ${ms2(TOTAL_SD)} / √${fmtFixed(TRUTH_NEFF_EXACT, 1)}, czyli ${fmtHalf(TOTAL_SD / Math.sqrt(TRUTH_NEFF_EXACT))} ms). Uczciwe pół szerokości: 1,96 × ${ms2(TOTAL_SD)} / √${fmtFixed(TRUTH_NEFF, 1)} = ${fmtHalf(HONEST_HALF)} ms — niebieska klamra i niebieski pas na górze. Naiwna klamra ±${fmtHalf(NAIVE_HALF)} ms jest ${krotnie(HONEST_HALF / NAIVE_HALF)} węższa. Naiwny przedział każdej doby łapie prawdziwą średnią w ${fmtPct(sm.naive)} dób, uczciwy w ${fmtPct(sm.honest)}; oba obiecują 95%.`;
    },
    why: `Wzór z kroku ${stepNo('liczebnosc')} nie jest umową: tak naprawdę rozrzucają się średnie całych dób. Naiwny przedział obiecuje 95%, a trafia dużo rzadziej. To jest [[pokrycie]] przedziału sprawdzone symulacją.`,
    formulas: (s) => { const sm = simOf(s.sim); return [honestTruthFormula(), coverageFormula('pokrycie naiwnego', sm.naive, s.sim.length, 'naiwny'), coverageFormula('pokrycie uczciwego', sm.honest, s.sim.length, 'uczciwy')]; },
    apply: (s, env) => ({ ...s, phase: phaseOf('sprawdzian'), sim: stepSimulation(env).slice() }),
    animate: { duration: 2.5, lead: 'Puszczamy kolejne doby i odkładamy ich średnie.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stepScene(next, env, 1, Math.round(ease(t) * next.sim.length))) },
  },
  {
    id: 'zrodla', title: 'Skąd się bierze pamięć: trzy korelogramy', predict: predictShape,
    what: (s) => {
      const sh = shapesOf(s), peaks = peakLags(sh.rRhythm, HOURS / 2), r = sh.rJump;
      return `(a) **[[bezwładność|Bezwładność]]** (persistence): w Arenie gra ta sama grupa, czas klatki zmienia się płynnie — słupki gasną gładko. (b) **Rytm**: liczba sesji na godzinę z lekcji 10.1 (${fmtCount(RHYTHM_CONFIG.points, 'godzina', 'godziny', 'godzin')}). Korelogram faluje z górkami przy ${fmtInt(HOURS)}, ${fmtInt(2 * HOURS)}, … godzinach (ta sama pora doby); najwyższa w tym losowaniu leży przy ${fmtList2(peaks)} godzinach. Górka przy ${fmtInt(WEEK_H)} godzinach (ten sam dzień tygodnia) ${sh.rRhythm[WEEK_H] > sh.rRhythm[WEEK_H - HOURS] ? 'wystaje' : 'nie wystaje'} ponad sąsiednią przy ${fmtInt(WEEK_H - HOURS)}. (c) **Zmiana poziomu**: ${fmtCount(JUMP_N, 'minuta', 'minuty', 'minut')} niezależnych, ale w połowie skok o ${fmtNum(JUMP_SIZE)} ms. Słupki stoją wysoko i gasną bardzo wolno: ${[1, 10, 30].map((k) => fmtR(r[k])).join(' / ')} przy opóźnieniach 1 / 10 / 30 w tym losowaniu (oczekiwane ok. ${[1, 10, 30].map((k) => fmtR(jumpAcfExpected(k))).join(' / ')}). Efekt schematu z danych: ${ms2(sh.deffJump)}, a minuty są niezależne, więc prawdziwy wynosi 1.`;
    },
    why: 'Zanim policzysz efektywną liczebność, usuń rytmy i znane zmiany (lekcje 10.1 i 10.7). Inaczej „pamięć” jest artefaktem rytmu albo skoku, a efekt schematu wychodzi przesadzony.',
    formulas: (s) => { const sh = shapesOf(s); return [{ result: term('efekt schematu (c) z danych', sh.deffJump, ms2(sh.deffJump), 'suma'), expr: [term('jeden', 1, '1'), '+', term('dwa', 2, '2'), '×', term('suma słupków (c) do pierwszego niedodatniego', sh.sumJump, ms2(sh.sumJump), 'suma')] }]; },
    apply: (s, env) => ({ ...s, phase: phaseOf('zrodla'), ...drawShapes(env) }),
  },
  {
    id: 'bloki', title: 'Bloki i rzadszy zapis', controls: ['widok'],
    what: () => {
      const rr = r2(THIN_R);
      return `Przełącznik „widok” zmienia górny wykres. **Bloki ${fmtInt(BLOCK)} min:** średnie ${fmtInt(BLOCK)}-minutowe dają ${fmtInt(BLOCK_COUNT)} punkty. Sąsiednie bloki wciąż dzielą tę samą falę: ich autokorelacja to ${fmtR(BLOCK_ACF1)} (prawda). Średnia z bloków to ta sama liczba co średnia z minut, więc uczciwy przedział się nie zmienia (±${fmtHalf(HONEST_HALF)} ms). Kto policzy bloki jak niezależne, dostanie 1,96 × ${fmtHalf(BLOCK_SD)} / √${fmtInt(BLOCK_COUNT)} = ±${fmtHalf(BLOCK_NAIVE_HALF)} ms — ${krotnie(HONEST_HALF / BLOCK_NAIVE_HALF)} za wąsko. **Co ${fmtInt(THIN)} min** ([[przerzedzanie]], thinning): ${fmtInt(THIN_COUNT)} punktów, autokorelacja sąsiadów ${fmtR(PHI)} do potęgi ${fmtInt(THIN)}, czyli ${fmtR(rr)}. Efektywnie: ${fmtInt(THIN_COUNT)} × (1 − ${fmtR(rr)}) / (1 + ${fmtR(rr)}) = ${fmtInt(THIN_COUNT)} × ${fmtR(1 - rr)} / ${fmtR(1 + rr)} = ${fmtFixed(THIN_NEFF, 1)} — niewiele mniej niż ${fmtFixed(TRUTH_NEFF, 1)} z pełnego zapisu.`;
    },
    why: 'Przy silnej pamięci gęsty zapis prawie nic nie dodaje (powrót do [[częstość próbkowania|częstości próbkowania]] z lekcji 5.13 i do lekcji 5.16): kolejne minuty w dużej części powtarzają poprzednie. Uśrednianie do bloków nie tworzy informacji, a uczciwy rachunek daje ten sam przedział na każdym poziomie agregacji.',
    formulas: (_s, env) => viewFormulas(viewOf(env)),
    apply: (s) => ({ ...s, phase: phaseOf('bloki') }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const st = stOf(s), s2 = sdShown(st), h = (Z * s2) / Math.sqrt(Math.round(TRUTH_NEFF * 10) / 10);
      return `${fmtInt(N_MIN)} minut to ok. ${fmtInt(Math.round(TRUTH_NEFF))} niezależnych obserwacji (efekt schematu ${fmtInt(TRUTH_DEFF)}). Uczciwie dla tej doby: ${ms2(st.mean)} ± ${fmtHalf(h)} ms (1,96 × ${ms2(s2)} / √${fmtFixed(TRUTH_NEFF, 1)}), a nie ± ${fmtHalf((Z * s2) / Math.sqrt(N_MIN))} ms. W porównaniu przed/po na minutach licz efektywną liczebność albo [[bootstrap blokowy]] (lekcja 6.9); w szeregach z rytmem najpierw odejmij rytm (lekcja 10.1); przerwany szereg z poprawką na autokorelację to lekcja 11.7.`;
    },
    why: 'Liczba pomiarów mówi, ile jest wierszy w tabeli, a efektywna liczebność — ile jest w nich informacji. Do błędu standardowego i przedziału idzie ta druga.',
    formulas: (s) => [answerFormula(stOf(s))],
    apply: (s) => ({ ...s, phase: phaseOf('odpowiedz') }),
  },
];
function fmtList2(xs: number[]): string {
  return xs.map((x) => fmtInt(x)).join(' i ');
}

const lesson: Lesson<State> = {
  id: '10.2', title: `Ile naprawdę wiemy z ${fmtInt(N_MIN)} minut?`, part: 10, level: 'rdzeń', requires: ['10.1'], defaultSeed: DEFAULT_SEED_102,
  question: `Dyżurny zebrał średni czas klatki w Arenie z każdej minuty jednej doby — ${fmtInt(N_MIN)} pomiarów. Raportuje średnią z przedziałem ok. ±${fmtHalf(NAIVE_HALF)} ms, „bo mamy aż ${fmtInt(N_MIN)} pomiarów”. Na wykresie minuty płyną jednak długimi falami. **Ile niezależnych obserwacji jest naprawdę w tych ${fmtInt(N_MIN)} pomiarach i jak szeroki powinien być przedział?**`,
  params: [
    { id: 'lag', label: 'opóźnienie (minuty)', kind: 'slider', default: 1, min: 1, max: MAX_LAG, step: 1, format: (v) => minutes(v) },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'minuty', options: [{ value: 'minuty', label: 'minuty' }, { value: 'bloki', label: `bloki ${fmtInt(BLOCK)} min` }, { value: 'co30', label: `co ${fmtInt(THIN)} min` }] },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
