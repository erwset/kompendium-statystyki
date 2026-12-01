/**
 * Lekcja 6.6 — piaskownica: miara (średnia / odsetek / różnica średnich / tempo), metoda liczona w „100 przedziałach”
 * (naiwna / zalecana; obie widoczne dla pierwszej próby), poziom ufności, liczebność (średnia i różnica: 3–200 sesji;
 * odsetek: 20–2 000, skala log), prawdziwy odsetek (0,2–50%, skala log), czas obserwacji tempa (5–200 h).
 * Akcja „100 przedziałów” odsłania stos i pokrycie na żywo. Dla odsetka dodatkowo wykres dokładnego pokrycia obu metod
 * w funkcji prawdziwego odsetka (suma dwumianowa, bez losowania).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  COUNT,
  LEVEL,
  LEVELS,
  RATE_TRUE,
  coverageCurves,
  covers,
  diffIv,
  drawCounts,
  drawEvents,
  drawSamples,
  exactCoverage,
  meanIv,
  population,
  rateExactIv,
  rateNaiveIv,
  tOf,
  waldIv,
  wilsonIv,
  zOf,
  type Iv,
  type Population,
  type Samples,
} from './model';
import { CAM_STEPS, L_STACK, drawCoverage, drawStack, f2, f3, finish, lvl, newPic, ofCount, pc, sesjach, sesji, term, type StackLayout, type StackRow } from './scene';

export type Measure = 'srednia' | 'odsetek' | 'roznica' | 'tempo';
export type Method = 'naiwna' | 'zalecana';

export const SB_N: readonly number[] = [3, 5, 10, 25, 50, 100, 200];
export const SB_N_PROP: readonly number[] = [20, 50, 100, 200, 500, 1000, 2000];
/** Prawdziwy odsetek w procentach. */
export const SB_P: readonly number[] = [0.2, 0.5, 1, 1.5, 2, 5, 10, 20, 30, 50];
export const SB_HOURS: readonly number[] = [5, 10, 20, 40, 80, 120, 200];
/** Prawdziwa różnica stary − nowy w piaskownicy (ms). */
export const SB_DIFF = 1.8;

const MEASURE_TEXT: Record<Measure, string> = { srednia: 'średnia', odsetek: 'odsetek', roznica: 'różnica średnich', tempo: 'tempo' };
const NAIVE_TEXT: Record<Measure, string> = { srednia: `± mnożnik z dzwonu`, odsetek: 'naiwny', roznica: '± mnożnik z dzwonu', tempo: 'naiwny' };
const REC_TEXT: Record<Measure, string> = { srednia: 'mnożnik t', odsetek: 'Wilson', roznica: 'mnożnik t', tempo: 'dokładny (Poisson)' };

export interface SbState {
  measure: Measure;
  method: Method;
  level: number;
  n: number;
  nProp: number;
  /** Prawdziwy odsetek (ułamek). */
  p: number;
  hours: number;
  /** Ile przedziałów wybranej metody pokazujemy (0 = tylko pierwsza próba, obie metody). */
  shown: number;
  pop: Population;
  /** Dane 100 prób wybranej miary. */
  a: Samples | null;
  b: Samples | null;
  counts: Int32Array | null;
}

const pick = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);

export function sbState(env: Env, measure: Measure, method: Method, level: number, n: number, nProp: number, pPct: number, hours: number): SbState {
  const base = { measure, method, level, n, nProp, p: pPct / 100, hours, shown: 0, pop: population(env), a: null, b: null, counts: null };
  if (measure === 'srednia') return { ...base, a: drawSamples(env, n) };
  if (measure === 'roznica') return { ...base, a: drawSamples(env, n, COUNT, 301), b: drawSamples(env, n, COUNT, 302) };
  if (measure === 'odsetek') return { ...base, counts: drawCounts(env, nProp, pPct / 100) };
  return { ...base, counts: drawEvents(env, RATE_TRUE * hours) };
}

/** Prawda w jednostkach osi. */
export function truthOf(s: SbState): number {
  if (s.measure === 'srednia') return s.pop.truth;
  if (s.measure === 'roznica') return SB_DIFF;
  if (s.measure === 'odsetek') return 100 * s.p;
  return RATE_TRUE;
}

/** Przedział próby k dla metody. */
export function ivOf(s: SbState, k: number, method: Method): Iv {
  const z = zOf(s.level);
  if (s.measure === 'srednia') return meanIv(s.a!.means[k], s.a!.sds[k], s.n, method === 'naiwna' ? z : tOf(s.level, s.n - 1));
  if (s.measure === 'roznica') return diffIv(s.a!.means[k], s.a!.sds[k], s.b!.means[k] - SB_DIFF, s.b!.sds[k], s.n, method === 'naiwna' ? z : tOf(s.level, 2 * s.n - 2));
  if (s.measure === 'odsetek') return method === 'naiwna' ? waldIv(s.counts![k], s.nProp, z) : wilsonIv(s.counts![k], s.nProp, z);
  return method === 'naiwna' ? rateNaiveIv(s.counts![k], s.hours, z) : rateExactIv(s.counts![k], s.hours, s.level);
}

export function sbHits(s: SbState, method: Method = s.method, count = COUNT): number {
  const t = truthOf(s);
  let h = 0;
  for (let k = 0; k < count; k++) if (covers(ivOf(s, k, method), t)) h++;
  return h;
}

const unitOf = (m: Measure): string => (m === 'odsetek' ? '%' : m === 'tempo' ? ' na godz.' : ' ms');
const digitsOf = (m: Measure): number => (m === 'tempo' || m === 'odsetek' ? 3 : 2);
const ivText = (s: SbState, iv: Iv): string => `${fmtFixed(iv.lo, digitsOf(s.measure))} … ${fmtFixed(iv.hi, digitsOf(s.measure))}${unitOf(s.measure)}`;

function domainOf(s: SbState): [number, number] {
  const z = zOf(s.level);
  if (s.measure === 'srednia' || s.measure === 'roznica') {
    const se = (s.pop.sd / Math.sqrt(s.n)) * (s.measure === 'roznica' ? Math.SQRT2 : 1);
    const df = s.measure === 'roznica' ? 2 * s.n - 2 : s.n - 1;
    const w = se * (2.5 + Math.min(8, tOf(s.level, df)));
    const t = truthOf(s);
    return [t - w, t + w];
  }
  if (s.measure === 'odsetek') {
    const se = Math.sqrt((s.p * (1 - s.p)) / s.nProp);
    const kHigh = Math.min(s.nProp, Math.ceil(s.nProp * s.p + 3 * Math.sqrt(s.nProp * s.p) + 1));
    const hi = Math.max(100 * (s.p + (3 + z) * se), wilsonIv(kHigh, s.nProp, z).hi);
    return [100 * (s.p - (3 + z) * se), Math.min(100, hi)];
  }
  const mu = RATE_TRUE * s.hours;
  const se = Math.sqrt(mu) / s.hours;
  const hi = Math.max(RATE_TRUE + (3.5 + z) * se, rateExactIv(Math.ceil(mu + 3 * Math.sqrt(mu) + 1), s.hours, s.level).hi);
  return [RATE_TRUE - (3 + z) * se, hi];
}

const axisTitle: Record<Measure, string> = {
  srednia: 'średni czas klatki w próbie (ms)',
  odsetek: 'odsetek sesji z awarią w próbie',
  roznica: 'różnica średnich stary − nowy (ms)',
  tempo: 'błędy na godzinę',
};

/** Układ z miejscem na wykres pokrycia pod stosem (odsetek). */
export const L_SB_PROP: StackLayout = { ...L_STACK, axis: 1.0, stack: [1.5, 8.5] };
const COVER_BOX: [number, number, number, number] = [-8.6, 10.4, -7.7, -2.4];

export function sbScene(s: SbState): SceneSpec {
  const L = s.measure === 'odsetek' ? L_SB_PROP : L_STACK;
  const d = domainOf(s);
  const t = truthOf(s);
  const rows: StackRow[] = [];
  if (s.shown === 0) {
    for (const m of ['naiwna', 'zalecana'] as Method[]) {
      const iv = ivOf(s, 0, m);
      rows.push({ key: `p${m}`, iv, hit: covers(iv, t), color: m === 'naiwna' ? 'neutral' : 'orange', info: `próba 1, ${m === 'naiwna' ? NAIVE_TEXT[s.measure] : REC_TEXT[s.measure]}: ${ivText(s, iv)}` });
    }
  } else {
    for (let k = 0; k < s.shown; k++) {
      const iv = ivOf(s, k, s.method);
      rows.push({ key: `w${k}`, iv, hit: covers(iv, t), color: s.method === 'naiwna' ? 'neutral' : 'orange', info: `próba ${fmtInt(k + 1)}: ${ivText(s, iv)}` });
    }
  }
  const p = newPic();
  const methodName = s.method === 'naiwna' ? NAIVE_TEXT[s.measure] : REC_TEXT[s.measure];
  drawStack(p, L, {
    domain: d,
    fmt: (v) => (s.measure === 'odsetek' ? `${fmtNum(v, 1)}%` : fmtNum(v, 2)),
    axisTitle: axisTitle[s.measure],
    truth: { value: t, text: `prawda: ${fmtFixed(t, 2)}${unitOf(s.measure)}` },
    rows,
    total: COUNT,
    counter: s.shown === 0 ? 'próba 1: obie metody (na dole)' : `${methodName}: łapie ${ofCount(sbHits(s, s.method, s.shown), s.shown)}`,
    legend: s.measure === 'odsetek' ? null : ['szare: metoda naiwna; pomarańczowe: zalecana', 'cienki — obejmuje prawdę; gruby z lampką — chybia'],
    caption: '',
  });
  if (s.measure === 'odsetek') {
    const c = coverageCurves(s.nProp, zOf(s.level));
    drawCoverage(p, { ...c, level: s.level, mark: s.p, box: COVER_BOX, yDomain: [0.5, 1] });
  }
  const cap =
    s.measure === 'odsetek'
      ? `Na górze: przedziały z prób po ${sesji(s.nProp)}. Na dole: dokładne pokrycie przy tej liczebności — szara linia naiwny, pomarańczowa Wilson, przerywana ${lvl(s.level)}, pionowa: bieżący prawdziwy odsetek.`
      : `${MEASURE_TEXT[s.measure]}: przedziały ${lvl(s.level)} z kolejnych prób. Najedź na odcinek, żeby zobaczyć jego końce.`;
  return finish(CAM_STEPS, p, cap);
}

function sbFormulas(s: SbState): LiveFormula[] {
  const z = zOf(s.level);
  if (s.measure === 'srednia') {
    const a = ivOf(s, 0, 'naiwna') as ReturnType<typeof meanIv>;
    const b = ivOf(s, 0, 'zalecana') as ReturnType<typeof meanIv>;
    return [
      { result: term('błąd standardowy próby 1 (ms)', a.se, f3(a.se)), expr: [term('odchylenie w próbie', a.s, f2(a.s)), '/', term(`pierwiastek z ${fmtInt(s.n)}`, a.root, fmtNum(a.root, 2))] },
      { result: term('połowa naiwna (ms)', a.half, f2(a.half)), expr: [term('mnożnik z dzwonu', z, f2(z)), '×', term('błąd standardowy', a.se, f3(a.se))] },
      { result: term('połowa z mnożnikiem t (ms)', b.half, f2(b.half)), expr: [term(`mnożnik t (${fmtCount(s.n - 1, 'stopień', 'stopnie', 'stopni')})`, b.mult, f3(b.mult)), '×', term('błąd standardowy', b.se, f3(b.se))] },
    ];
  }
  if (s.measure === 'roznica') {
    const b = ivOf(s, 0, 'zalecana') as ReturnType<typeof diffIv>;
    return [
      { result: term('błąd standardowy różnicy (ms)', b.sed, f2(b.sed)), expr: ['pierwiastek z (', term('błąd starego', b.se1, f2(b.se1)), '×', term('błąd starego', b.se1, f2(b.se1)), '+', term('błąd nowego', b.se2, f2(b.se2)), '×', term('błąd nowego', b.se2, f2(b.se2)), ')'] },
      { result: term('połowa z mnożnikiem t (ms)', b.half, f2(b.half)), expr: [term(`mnożnik t (${fmtCount(2 * s.n - 2, 'stopień', 'stopnie', 'stopni')})`, b.mult, f3(b.mult)), '×', term('błąd standardowy różnicy', b.sed, f2(b.sed))] },
    ];
  }
  if (s.measure === 'odsetek') {
    const w = ivOf(s, 0, 'zalecana') as ReturnType<typeof wilsonIv>;
    const k = s.counts![0];
    return [
      { result: term('środek Wilsona (%)', w.center, f3(w.center)), expr: [term('na procenty', 100, '100'), '×', '(', term('awarie w próbie 1', k, fmtInt(k)), '+', term('mnożnik² / 2', w.a, f2(w.a)), ')', '/', '(', term('sesje', s.nProp, fmtInt(s.nProp)), '+', term('mnożnik²', w.b, f2(w.b)), ')'] },
      { result: term('połowa Wilsona (punkty procentowe)', w.half, f3(w.half)), expr: [term('na punkty procentowe', 100, '100'), '×', term('mnożnik połowy', w.factor, fmtFixed(w.factor, 6)), '×', term('pierwiastek', w.root, fmtFixed(w.root, 4))] },
    ];
  }
  const e = ivOf(s, 0, 'zalecana') as ReturnType<typeof rateExactIv>;
  const k = s.counts![0];
  return [
    { result: term('tempo w próbie 1 (na godzinę)', e.est, f3(e.est)), expr: [term('błędy', k, fmtInt(k)), '/', term('godziny', s.hours, fmtInt(s.hours))] },
    { result: term('górna granica dokładna', e.hi, f3(e.hi)), expr: [term('największa liczba błędów', e.kHi, f2(e.kHi)), '/', term('godziny', s.hours, fmtInt(s.hours))] },
  ];
}

function sbReadouts(s: SbState): Readout[] {
  const out: Readout[] = [
    { label: `próba 1, ${NAIVE_TEXT[s.measure]}`, text: ivText(s, ivOf(s, 0, 'naiwna')) },
    { label: `próba 1, ${REC_TEXT[s.measure]}`, text: ivText(s, ivOf(s, 0, 'zalecana')), strong: true },
  ];
  if (s.shown > 0) {
    const h = sbHits(s, s.method, s.shown);
    out.push({ label: 'przedziały obejmujące prawdę', text: ofCount(h, s.shown), strong: true }, { label: 'pokrycie w tym losowaniu', text: fmtPct(h / s.shown), value: h / s.shown });
  }
  if (s.measure === 'odsetek') {
    const z = zOf(s.level);
    const cw = exactCoverage(s.nProp, s.p, 'wald', z);
    const ci = exactCoverage(s.nProp, s.p, 'wilson', z);
    out.push({ label: 'dokładne pokrycie: naiwny', text: fmtPct(cw, 1), value: cw }, { label: 'dokładne pokrycie: Wilson', text: fmtPct(ci, 1), value: ci });
  }
  return out;
}

const fmtPctParam = (v: number): string => pc(v, v < 1 ? 1 : v % 1 ? 1 : 0);

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'miara', label: 'Miara', kind: 'choice', default: 'srednia', options: (Object.keys(MEASURE_TEXT) as Measure[]).map((m) => ({ value: m, label: MEASURE_TEXT[m] })) },
    {
      id: 'metoda',
      label: `Metoda w „${fmtInt(COUNT)} przedziałach”`,
      kind: 'choice',
      default: 'naiwna',
      options: [
        { value: 'naiwna', label: 'naiwna (szara)' },
        { value: 'zalecana', label: 'zalecana (pomarańczowa)' },
      ],
    },
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: LEVEL, values: [...LEVELS], format: (v) => lvl(v) },
    { id: 'n', label: 'Sesje w próbie (średnia, różnica — w każdej grupie)', kind: 'slider', default: 10, values: [...SB_N], scale: 'log', format: (v) => sesji(v) },
    { id: 'nOdsetek', label: 'Sesje w próbie (odsetek)', kind: 'slider', default: 200, values: [...SB_N_PROP], scale: 'log', format: (v) => sesji(v) },
    { id: 'p', label: 'Prawdziwy odsetek awarii', kind: 'slider', default: 1.5, values: [...SB_P], scale: 'log', format: fmtPctParam },
    { id: 'czas', label: 'Czas obserwacji tempa', kind: 'slider', default: 40, values: [...SB_HOURS], scale: 'log', format: (v) => `${fmtInt(v)} h` },
  ],
  intro: `Wybierz miarę i porównaj dwie metody na pierwszej próbie (dwa odcinki na dole). „${fmtInt(COUNT)} przedziałów” liczy wybraną metodę dla ${fmtInt(COUNT)} prób i pokazuje pokrycie. Spróbuj: średnia przy ${sesjach(SB_N[0])}, odsetek przy ${fmtPctParam(SB_P[1])} i tempo przy ${fmtInt(SB_HOURS[0])} h. Dla odsetka dolny wykres pokazuje dokładne pokrycie obu metod; zęby piły biorą się z tego, że liczba awarii jest całkowita.`,
  init(env) {
    const m = (['srednia', 'odsetek', 'roznica', 'tempo'] as Measure[]).includes(env.params.miara as Measure) ? (env.params.miara as Measure) : 'srednia';
    const method: Method = env.params.metoda === 'zalecana' ? 'zalecana' : 'naiwna';
    return sbState(env, m, method, pick(env.params.poziom, LEVELS, LEVEL), pick(env.params.n, SB_N, 10), pick(env.params.nOdsetek, SB_N_PROP, 200), pick(env.params.p, SB_P, 1.5), pick(env.params.czas, SB_HOURS, 40));
  },
  view: (s) => sbScene(s),
  readouts: sbReadouts,
  formulas: sbFormulas,
  actions: [
    {
      id: 'sto',
      label: `${fmtInt(COUNT)} przedziałów`,
      *run(s) {
        let cur = { ...s, shown: 0 };
        while (cur.shown < COUNT) {
          cur = { ...cur, shown: Math.min(COUNT, cur.shown + 10) };
          if (cur.shown < COUNT) yield cur;
        }
        return cur;
      },
      progress: (s) => s.shown / COUNT,
    },
  ],
};
