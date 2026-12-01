/**
 * Lekcja 10.1 — Składniki szeregu. Stan: faza + 672 godziny liczby sesji z bieżącego ziarna.
 * Wszystko inne (trend, rytmy, reszta, udziały) liczone z szeregu w model.ts.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  CUT_EST, CUT_TREND, CUT_TRUTH, DAYS, DAY_H, WEEK_D, DAY_WINDOW_LEFT, DEFAULT_SEED_X, HALF, HOURS, LOW_H, MON, NOISE_SD, PEAK_H, PER_WEEKDAY, SAT,
  SLOPE, T0, T1, TRUTH, TRUTH_SPREAD, WEEK_H, WIN_DAYS, cutShown, dailyShown, drawSeries, layersOf, pctOf, r1, r2, residSd,
  spreadEstimated, stepNo, trendSumAt, weeklyShown, type Layers,
} from './model';
import { LAYER_COLORS, X, Y, Z_LAYERS, layerScene, type CutItem, type LayerLine } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; y: readonly number[] }
const setup = (_env: Env): State => ({ phase: 0, y: [] });

// ───────────── liczby pokazywane w tekstach i na scenie ─────────────

const f1 = (x: number): string => fmtFixed(x, 1);
const WEEKS = DAYS / WEEK_D;
const atText = (t: number): string => `${['poniedziałek', 'wtorek', 'środę', 'czwartek', 'piątek', 'sobotę', 'niedzielę'][Math.floor(t / DAY_H) % WEEK_D]} dnia ${fmtInt(Math.floor(t / DAY_H))} o ${t % DAY_H}:00`;
export const CUT_TRUTH_TXT = atText(CUT_TRUTH), CUT_EST_TXT = atText(CUT_EST);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** Trend w godzinie 336 tak, jak pokazuje wzór: suma z wagami (1 miejsce) / 168. */
const trendShownAt = (y: readonly number[], t: number): number => r1(trendSumAt(y, t)) / WEEK_H;
/** „+ v” albo „− |v|”, żeby nie pisać „+ −3,1”. */
const signedTerm = (label: string, v: number, tag?: string): (string | FormulaTerm)[] => (v < 0 ? ['−', term(label, -v, f1(-v), tag)] : ['+', term(label, v, f1(v), tag)]);
/** „− m” albo „+ |m|”, żeby nie pisać „− −0,03”. */
const minusTerm = (label: string, m: number): (string | FormulaTerm)[] => (r2(m) < 0 ? ['+', term(label, -r2(m), fmtFixed(-r2(m), 2))] : ['−', term(label, r2(m), fmtFixed(r2(m), 2))]);
const truthCut = (y: readonly number[]): { y: number; trend: number; weekly: number; daily: number; resid: number } => {
  const yy = r1(y[CUT_TRUTH]), tr = r1(TRUTH.trend[CUT_TRUTH]), we = r1(TRUTH.weekly[CUT_TRUTH]), da = r1(TRUTH.daily[CUT_TRUTH]);
  return { y: yy, trend: tr, weekly: we, daily: da, resid: r1(yy - tr - we - da) };
};
const L = (key: string, layer: number, values: ArrayLike<number>, extra: Partial<LayerLine> = {}): LayerLine => ({
  key, z: Z_LAYERS[layer], values, color: LAYER_COLORS[layer], width: layer === 1 || layer === 2 ? 3 : 1.5, ...extra,
});

// ───────────── obraz każdej fazy ─────────────

const FRONT_NAMES = ['szereg', 'szereg', 'szereg', 'szereg', 'odchylenie', 'bez doby', 'co zostało', 'szereg', 'szereg'];
function cutOf(s: State, lay: Layers): { hour: number; items: CutItem[] } | null {
  const y = s.y;
  if (s.phase === 2) {
    const c = truthCut(y);
    return { hour: CUT_TRUTH, items: [{ key: 's', layer: 0, text: f1(c.y) }, { key: 't', layer: 1, text: f1(c.trend) }, { key: 'w', layer: 2, text: fmtSigned(c.weekly, 1) }, { key: 'd', layer: 3, text: fmtSigned(c.daily, 1) }, { key: 'r', layer: 4, text: fmtSigned(c.resid, 1) }] };
  }
  if (s.phase === 3 || s.phase === 4) {
    const tr = r1(trendShownAt(y, CUT_TREND));
    const front = s.phase === 3 ? f1(y[CUT_TREND]) : fmtSigned(r1(r1(y[CUT_TREND]) - tr), 1);
    return { hour: CUT_TREND, items: [{ key: 's', layer: 0, text: front }, { key: 't', layer: 1, text: f1(tr) }] };
  }
  if (s.phase >= 5) {
    const c = cutShown(y, lay.d, CUT_EST);
    const items: CutItem[] = [{ key: 't', layer: 1, text: f1(c.trend) }, { key: 'd', layer: 3, text: fmtSigned(c.daily, 1) }];
    if (s.phase >= 6) items.push({ key: 'w', layer: 2, text: fmtSigned(c.weekly, 1) });
    if (s.phase === 5) items.push({ key: 's', layer: 0, text: fmtSigned(r1(r1(y[CUT_EST]) - c.trend - c.daily), 1) });
    if (s.phase === 6) items.push({ key: 's', layer: 0, text: fmtSigned(c.resid, 1) });
    if (s.phase >= 7) items.push({ key: 's', layer: 0, text: f1(c.y) }, { key: 'r', layer: 4, text: fmtSigned(c.resid, 1) });
    return { hour: CUT_EST, items };
  }
  return null;
}
function tableOf(lay: Layers) {
  const est = spreadEstimated(lay.d), names = ['rytm dobowy', 'rytm tygodniowy', 'trend', 'reszta'];
  return {
    kind: 'table' as const, id: 'udzialy', placement: 'corner' as const, title: `Rozrzut w ${fmtInt(WIN_DAYS)} dobach z trendem`,
    columns: ['składnik', 'rozrzut', 'wariancja', 'udział', 'prawda'],
    rows: [
      ...names.map((n, i) => ({ header: n, cells: [{ text: f1(est.sd[i]) }, { text: fmtInt(est.varShown[i]) }, { text: fmtPct(est.shares[i]), strong: i === 0 }, { text: fmtPct(TRUTH_SPREAD.shares[i]) }] })),
      { header: 'razem', cells: [{ text: '' }, { text: fmtInt(est.total) }, { text: '100%' }, { text: '100%' }] },
    ],
  };
}
function linesOf(s: State, lay: Layers): LayerLine[] {
  if (s.phase === 0) return [];
  const p = s.phase, out: LayerLine[] = [];
  const front = p === 4 ? lay.dev : p === 5 ? lay.devNoDaily : p === 6 ? lay.resid : s.y;
  out.push(L('szereg', 0, front, { width: 1.5 }));
  if (p === 2) out.push(L('p-trend', 1, TRUTH.trend), L('p-tyg', 2, TRUTH.weekly), L('p-dob', 3, TRUTH.daily), L('p-reszta', 4, lay.truthResid));
  if (p >= 3) out.push(L('trend', 1, lay.trend));
  if (p >= 5) out.push(L('dobowy', 3, lay.daily));
  if (p >= 6) out.push(L('tygodniowy', 2, lay.weekly));
  if (p >= 7) out.push(L('reszta', 4, lay.resid));
  if (p >= 8) out.push(
    L('prawda-trend', 1, TRUTH.trend, { color: 'muted', dashed: true, width: 1.5 }), L('prawda-tyg', 2, TRUTH.weekly, { color: 'muted', dashed: true, width: 1.5 }),
    L('prawda-dob', 3, TRUTH.daily, { color: 'muted', dashed: true, width: 1.5 }));
  return out;
}
const CAPTIONS = [
  'Pięć płyt: z przodu szereg, w głębi miejsca na jego składniki. Oś czasu jest wspólna.',
  `Liczba sesji w każdej z ${fmtInt(HOURS)} godzin. Oś po prawej: sesje na godzinę, wspólna skala dla wszystkich płyt. Kreski na dole: północ każdej doby.`,
  'Warstwy z generatora. Liczby na przekroju (pionowa płyta) sumują się do liczby z przodu.',
  'Trend: średnia z tygodnia wokół każdej godziny. Na brzegach go nie ma.',
  'Z przodu odchylenie od trendu: skacze wokół zera.',
  'Rytm dobowy odjechał na swoją płytę. Z przodu został rytm tygodniowy i szum.',
  'Rytm tygodniowy odjechał na swoją płytę. Z przodu zostało to, czego nic nie wyjaśnia.',
  'Wszystkie składniki na swoich płytach; ich suma odtwarza szereg z przodu.',
  'Przerywane linie: prawda z generatora. Oszacowania leżą blisko niej.',
];
function viewOf(s: State, lines?: LayerLine[], extra: { window?: { center: number; opacity: number } | null } = {}): SceneSpec {
  const lay = s.y.length ? layersOf(s.y) : null;
  return layerScene({
    frontName: FRONT_NAMES[s.phase], lines: lines ?? (lay ? linesOf(s, lay) : []), cut: lay ? cutOf(s, lay) : null,
    window: extra.window ?? null, overlay: lay && s.phase >= 7 ? tableOf(lay) : null, caption: CAPTIONS[s.phase],
  });
}
const view = (s: State): SceneSpec => viewOf(s);

// ───────────── animacje ─────────────

const flyLine = (key: string, values: ArrayLike<number>, zFrom: number, zTo: number, q: number, color: LayerLine['color'], opacity = 0.9): LayerLine =>
  ({ key, z: lerp(zFrom, zTo, q), values, color, width: 2, opacity });
const mix = (a: ArrayLike<number>, b: ArrayLike<number>, q: number): number[] => Array.from(a, (v, i) => lerp(v, b[i], q));
const withOpacity = (ls: LayerLine[], keys: string[], o: number): LayerLine[] => ls.map((l) => (keys.includes(l.key) ? { ...l, opacity: (l.opacity ?? 1) * o } : l));
const between = (prev: State, next: State, t: number, mid: () => SceneSpec): SceneSpec => (t <= 0 ? view(prev) : t >= 1 ? view(next) : mid());

/** „Złóż”: kopie warstw jadą do przodu, na płycie z = 0 rośnie ich suma. */
function assemble(next: State, comps: ArrayLike<number>[], t: number, start: number, frontFade: [number, number]): SceneSpec {
  const lay = layersOf(next.y), qs = comps.map((_, k) => ease(phase(t, start + k * 0.17, start + 0.2 + k * 0.17)));
  const sum = Array.from(next.y, (_, i) => comps.reduce((acc, c, k) => acc + c[i] * qs[k], 0));
  let ls = withOpacity(linesOf(next, lay), ['szereg'], 1 - phase(t, frontFade[0], frontFade[1]));
  ls = ls.concat(comps.flatMap((c, k) => (qs[k] > 0 && qs[k] < 1 ? [flyLine(`kopia${k}`, c, Z_LAYERS[k + 1], 0, qs[k], LAYER_COLORS[k + 1])] : [])));
  ls.push(L('suma', 0, sum, { width: 2, opacity: phase(t, start, start + 0.1) }));
  return viewOf(next, ls);
}
function foldDays(next: State, t: number): SceneSpec {
  const lay = layersOf(next.y), a = ease(phase(t, 0, 0.45)), b = phase(t, 0.45, 0.6), c = ease(phase(t, 0.6, 1));
  const xs = (h: number): number => lerp(X(T0), X(T1), h / (DAY_H - 1));
  const ls: LayerLine[] = [L('szereg', 0, mix(lay.dev, lay.devNoDaily, c), { opacity: Math.max(1 - a, c) })];
  for (let k = 0; k < WIN_DAYS; k++) {
    const pts: Vec3[] = [];
    for (let h = 0; h < DAY_H; h++) {
      const tt = h >= T0 % DAY_H ? T0 - (T0 % DAY_H) + h + k * DAY_H : T0 - (T0 % DAY_H) + DAY_H + h + k * DAY_H;
      pts.push([lerp(X(tt), xs(h), a), Y(lay.dev[tt]), 0]);
    }
    ls.push({ key: `doba${k}`, z: 0, points: pts, color: 'muted', width: 1, opacity: 0.6 * (1 - c) });
  }
  ls.push({ key: 'srednia', z: 0, points: lay.d.daily.map((v, h): Vec3 => [xs(h), Y(v), 0.05]), color: 'blue', width: 4, opacity: b * (1 - c) });
  ls.push(L('trend', 1, lay.trend), L('dobowy', 3, lay.daily, { opacity: c }));
  return viewOf(next, ls);
}

// ───────────── predykcje ─────────────

export const PREDICT_WINDOW = '10.1-p-okno', PREDICT_SHARE = '10.1-p-udzial';
const predictWindow: PredictTask = {
  kind: 'predykcja', id: PREDICT_WINDOW, title: 'dlaczego okno ma tydzień',
  prompt: 'Trend liczymy jako średnią z okna wokół każdej godziny. **Dlaczego okno ma akurat tydzień, a nie dobę?**',
  input: { type: 'choice', options: [
    { id: 'tydzien', text: 'Tydzień zawiera 7 pełnych dób i jeden pełny tydzień, więc w średniej znoszą się oba rytmy.' },
    { id: 'doba', text: 'Doba wystarczy, bo rytm dobowy jest największy; tydzień tylko niepotrzebnie wygładza.' },
    { id: 'czesc', text: 'Tydzień to jedna czwarta danych: kompromis między gładkością a długością linii.' },
  ] },
  hints: ['Pomyśl, co się dzieje z rytmem, gdy okno obejmuje dokładnie jeden jego pełny okres.', 'Rytm dobowy znosi się w każdym oknie o długości wielokrotności doby. Który rytm ma dłuższy okres?', 'Tydzień = 7 dób: znosi rytm dobowy (7 pełnych okresów) i tygodniowy (1 pełny okres). Doba znosi tylko dobowy.'],
  explanation: 'Okno równe pełnemu okresowi rytmu zawiera każdą jego fazę po tyle samo razy, więc rytm znika ze średniej. Tydzień jest wspólnym okresem obu rytmów.',
  reveal: (answer) => {
    const ok = answer === 'tydzien', [lo, hi] = DAY_WINDOW_LEFT;
    return {
      truthText: 'tydzień znosi oba rytmy naraz', verdict: ok ? 'trafione' : 'daleko',
      comment: `Okno doby zostawiłoby rytm tygodniowy: linia odstawałaby od prawdziwego trendu od ${fmtSigned(lo, 0)} do ${fmtSigned(hi, 0)} sesji/h.${ok ? '' : ' Wielkość rytmu dobowego nie ma tu znaczenia — liczy się, czy okno obejmuje pełne okresy.'}`,
    };
  },
  samples: { correct: 'tydzien', wrong: 'doba' },
};
const shareOf = (y: readonly number[]): number => pctOf(spreadEstimated(layersOf(y).d).shares[0]);
export function shareVerdict(g: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 4) return 'trafione';
  if (g >= 30 && g <= 50) return 'daleko';   // „wszystkie składniki po równo”
  return d <= 12 ? 'blisko' : 'daleko';
}
const SAMPLE_SHARE = shareOf(drawSeries(makeEnv(DEFAULT_SEED_X, {})));
const predictShare: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARE, title: 'udział rytmu dobowego',
  prompt: 'Za chwilę policzymy, ile wariancji wnosi każdy składnik. **Jaką część falowania wykresu wyjaśnia sam rytm dobowy?** Ustaw suwak w procentach.',
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Porównaj na płytach wysokość fal rytmu dobowego z wysokością pozostałych warstw.', 'Udział liczy się z wariancji, czyli z kwadratów rozrzutu: fala dwa razy wyższa waży cztery razy więcej.', 'Rozrzut rytmu dobowego jest kilka razy większy niż trendu, tygodnia i reszty. Po podniesieniu do kwadratu daje zdecydowaną większość sumy.'],
  explanation: 'Udział = wariancja składnika / suma wariancji składników. Rytm dobowy ma największy rozrzut, a wariancja to rozrzut do kwadratu, więc zabiera większość.',
  reveal: (answer, state) => {
    const truth = shareOf((state as State).y), verdict = shareVerdict(Number(answer), truth);
    return {
      truthText: `${fmtInt(truth)}%`, verdict,
      comment: verdict === 'trafione' ? 'Dobre oko: rytm dobowy zagłusza resztę.' : 'Składniki nie dzielą się po równo. Wariancja to rozrzut do kwadratu, więc największa fala zabiera większość.',
    };
  },
  samples: { correct: SAMPLE_SHARE, wrong: 40 },
};

// ───────────── kroki ─────────────

const minMax = (xs: ArrayLike<number>): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < xs.length; i++) { lo = Math.min(lo, xs[i]); hi = Math.max(hi, xs[i]); } return [lo, hi]; };
const [EXP_LO, EXP_HI] = minMax(TRUTH.expected);

function decompFormula(s: State): LiveFormula {
  const c = truthCut(s.y);
  return { result: term(`szereg w ${CUT_TRUTH_TXT}`, c.y, f1(c.y)),
    expr: [term('trend', c.trend, f1(c.trend), 'trend'), '+', term('rytm tygodniowy (sobota)', c.weekly, f1(c.weekly), 'tydzien'), '+', term(`rytm dobowy (${PEAK_H}:00)`, c.daily, f1(c.daily), 'doba'), ...signedTerm('reszta', c.resid, 'reszta')] };
}
function trendFormula(s: State): LiveFormula {
  const S = r1(trendSumAt(s.y, CUT_TREND));
  return { result: term(`trend w godzinie ${fmtInt(CUT_TREND)}`, S / WEEK_H, f1(S / WEEK_H), 'trend'), expr: [term(`suma ${fmtInt(WEEK_H + 1)} godzin (dwie skrajne × ½)`, S, f1(S)), '/', term('suma wag', WEEK_H, fmtInt(WEEK_H))] };
}
function devFormula(s: State): LiveFormula {
  const yy = r1(s.y[CUT_TREND]), tr = r1(trendShownAt(s.y, CUT_TREND));
  return { result: term(`odchylenie w godzinie ${fmtInt(CUT_TREND)}`, r1(yy - tr), f1(r1(yy - tr))), expr: [term('szereg', yy, f1(yy)), '−', term('trend', tr, f1(tr), 'trend')] };
}
function dailyFormula(s: State, h: number): LiveFormula {
  const d = layersOf(s.y).d, S = r1(d.dailySum[h]), v = dailyShown(d, h);
  return { result: term(`rytm dobowy o ${h}:00`, v, f1(v), 'doba'), expr: [term(`suma odchyleń o ${h}:00`, S, f1(S)), '/', term('liczba dób', WIN_DAYS, fmtInt(WIN_DAYS)), ...minusTerm(`średnia ${fmtInt(DAY_H)} średnich`, d.dailyRawMean)] };
}
function weeklyFormula(s: State, k: number, name: string): LiveFormula {
  const d = layersOf(s.y).d, S = r1(d.weeklySum[k]), v = weeklyShown(d, k);
  return { result: term(`rytm tygodniowy: ${name}`, v, f1(v), 'tydzien'), expr: [term(`suma (odchylenie − rytm dobowy): ${name}`, S, f1(S)), '/', term('liczba godzin', PER_WEEKDAY, fmtInt(PER_WEEKDAY)), ...minusTerm(`średnia ${fmtInt(WEEK_D)} dni`, d.weeklyRawMean)] };
}
function residFormula(s: State): LiveFormula {
  const c = cutShown(s.y, layersOf(s.y).d, CUT_EST);
  return { result: term(`reszta w ${CUT_EST_TXT}`, c.resid, f1(c.resid), 'reszta'),
    expr: [term('szereg', c.y, f1(c.y)), '−', term('trend', c.trend, f1(c.trend), 'trend'), '−', term('rytm dobowy', c.daily, f1(c.daily), 'doba'), '−', term('rytm tygodniowy', c.weekly, f1(c.weekly), 'tydzien')] };
}
function shareFormulas(s: State): LiveFormula[] {
  const e = spreadEstimated(layersOf(s.y).d), v = e.varShown;
  return [
    { result: term('suma wariancji składników', e.total, fmtInt(e.total)), expr: [term('rytm dobowy', v[0], fmtInt(v[0]), 'doba'), '+', term('rytm tygodniowy', v[1], fmtInt(v[1]), 'tydzien'), '+', term('trend', v[2], fmtInt(v[2]), 'trend'), '+', term('reszta', v[3], fmtInt(v[3]), 'reszta')] },
    { result: term('udział rytmu dobowego', v[0] / e.total, fmtPct(v[0] / e.total)), expr: [term('wariancja rytmu dobowego', v[0], fmtInt(v[0]), 'doba'), '/', term('suma wariancji', e.total, fmtInt(e.total))] },
  ];
}
const slopeShown = (s: State): number => r2(layersOf(s.y).d.slope);

const steps: Array<Step<State>> = [
  {
    id: 'szereg', title: 'Szereg',
    what: (s) => {
      const [lo, hi] = minMax(s.y);
      return `Na płycie z przodu: [[szereg czasowy]] liczby sesji w każdej z ${fmtInt(HOURS)} godzin, od poniedziałku przez ${fmtInt(WEEKS)} tygodnie. W tym losowaniu najmniej ${f1(lo)}, najwięcej ${f1(hi)} sesji na godzinę. Część przewidywalna (bez szumu) sięga od ${fmtInt(Math.round(EXP_LO))} do ${fmtInt(Math.round(EXP_HI))}; resztę dokłada szum.`;
    },
    why: 'Linia faluje co dobę, w weekendy jest wyżej i powoli rośnie. Pytanie: czy to falowanie da się rozdzielić na części o znanym pochodzeniu?',
    formulas: (s) => {
      const [lo, hi] = minMax(s.y).map(r1);
      return [{ result: term('rozstęp w tym losowaniu', r1(hi - lo), f1(r1(hi - lo))), expr: [term('najwięcej sesji w godzinie', hi, f1(hi)), '−', term('najmniej sesji w godzinie', lo, f1(lo))] }];
    },
    apply: (s, env) => ({ ...s, phase: 1, y: drawSeries(env) }),
  },
  {
    id: 'zloz-prawde', title: 'Złóż z gotowych warstw',
    what: (s) => {
      const c = truthCut(s.y);
      return `Bierzemy warstwy prosto z generatora i dodajemy je do siebie. [[trend|Trend]] (trend) to powolna zmiana poziomu: od ${fmtInt(TRUTH.trend[0])} sesji/h w dniu 0, o ${fmtInt(SLOPE)} więcej z każdym dniem. Do tego [[rytm tygodniowy]], [[rytm dobowy]] i reszta — to, co zostaje po odjęciu trzech pierwszych (tu: [[szum]]). Rozpisanie szeregu na takie części to [[rozkład szeregu na składniki]] (time series decomposition): szereg = trend + rytm tygodniowy + rytm dobowy + reszta.

Przekrój w ${CUT_TRUTH_TXT}: ${f1(c.trend)} + ${f1(c.weekly)} + ${f1(c.daily)} ${c.resid < 0 ? '−' : '+'} ${f1(Math.abs(c.resid))} = ${f1(c.y)} sesji/h.`;
    },
    why: `Najpierw widać, że szereg naprawdę jest sumą warstw. Od kroku ${stepNo('trend')} wyłuskamy składniki z samego szeregu, nie znając prawdy.`,
    formulas: (s) => [decompFormula(s)],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 3, lead: 'Warstwy z generatora jadą do przodu i dodają się do siebie.',
      frame: (prev, next, t) => between(prev, next, t, () => {
        const lay = layersOf(next.y);
        return assemble(next, [TRUTH.trend, TRUTH.weekly, TRUTH.daily, lay.truthResid], t, 0.2, [0.15, 0.25]);
      }) },
  },
  {
    id: 'trend', title: 'Trend = średnia z tygodnia wokół każdej godziny', predict: predictWindow,
    what: (s) => {
      const S = r1(trendSumAt(s.y, CUT_TREND));
      return `Okno ${fmtInt(WEEK_H + 1)} godzin sunie po osi. Trend w godzinie t = średnia z godzin od t − ${HALF} do t + ${HALF}; dwie skrajne liczą się w połowie, więc wagi sumują się do ${fmtInt(WEEK_H)}. To [[średnia krocząca]] z [[okno|oknem]] tygodnia, wyśrodkowana. Dla godziny ${fmtInt(CUT_TREND)} (poniedziałek dnia ${fmtInt(CUT_TREND / DAY_H)}, północ): ${f1(S)} / ${fmtInt(WEEK_H)} = ${f1(S / WEEK_H)} sesji/h (prawda: ${f1(TRUTH.trend[CUT_TREND])}). Linia trendu istnieje tylko od dnia ${fmtFixed(T0 / DAY_H, 1)} do ${fmtFixed((T1 + 1) / DAY_H, 1)}.`;
    },
    why: `Okno równe pełnemu okresowi rytmu zawiera każdą jego fazę po równo, więc rytm znika ze średniej. Tydzień jest okresem obu rytmów naraz. Na brzegach brakuje ${HALF} godzin z jednej strony, więc tam trendu nie liczymy.`,
    formulas: (s) => [trendFormula(s)],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 3, lead: 'Okno tygodnia przesuwa się po osi czasu; w środku okna rysuje się trend.',
      frame: (prev, next, t) => between(prev, next, t, () => {
        const lay = layersOf(next.y), c = Math.round(lerp(T0, T1, ease(t)));
        const part = lay.trend.map((v, i) => (i <= c ? v : NaN));
        return viewOf(next, [L('szereg', 0, next.y, { width: 1.5 }), L('trend', 1, part)], { window: { center: c, opacity: 0.16 } });
      }) },
  },
  {
    id: 'odejmij', title: 'Odejmij trend',
    what: (s) => {
      const f = devFormula(s);
      return `Od szeregu odejmujemy trend: odchylenie = szereg − trend. W godzinie ${fmtInt(CUT_TREND)}: ${(f.expr[0] as FormulaTerm).text} − ${(f.expr[2] as FormulaTerm).text} = ${f.result.text}. Na płycie trendu zostaje jego linia, a z przodu szereg skacze teraz wokół zera.`;
    },
    why: 'Rytmy mierzymy względem trendu. Gdybyśmy liczyli je od surowego szeregu, rosnący ruch zawyżyłby godziny z ostatnich tygodni.',
    formulas: (s) => [devFormula(s)],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 1.8, lead: 'Kopia trendu odrywa się od szeregu i odjeżdża w głąb.',
      frame: (prev, next, t) => between(prev, next, t, () => {
        const lay = layersOf(next.y), q = ease(t);
        return viewOf(next, [L('szereg', 0, mix(next.y, lay.trend.map((v, i) => next.y[i] - v), q), { width: 1.5 }), L('trend', 1, lay.trend), flyLine('kopia', lay.trend, 0, Z_LAYERS[1], q, 'accent')]);
      }) },
  },
  {
    id: 'dobowy', title: 'Rytm dobowy = średnie odchylenie o każdej godzinie doby',
    what: (s) => {
      const f = dailyFormula(s, PEAK_H), g = dailyFormula(s, LOW_H), toks = f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ');
      return `Bierzemy odchylenia o ${PEAK_H}:00 ze wszystkich ${fmtInt(WIN_DAYS)} dób okna i liczymy ich średnią; tak samo dla każdej z ${fmtInt(DAY_H)} godzin. Od ${fmtInt(DAY_H)} średnich odejmujemy ich średnią, żeby rytm sumował się do zera. Rytm dobowy o ${PEAK_H}:00: ${toks} = ${f.result.text} (prawda: ${f1(TRUTH.daily[PEAK_H])}); o ${LOW_H}:00: ${g.result.text} (prawda: ${f1(TRUTH.daily[LOW_H])}). Profil odjeżdża na płytę rytmu dobowego.`;
    },
    why: `W ${fmtInt(WIN_DAYS)} dobach okna każdy dzień tygodnia występuje po ${fmtInt(WIN_DAYS / WEEK_D)} razy, więc weekend nie przechyla profilu godzin.`,
    formulas: (s) => [dailyFormula(s, PEAK_H), dailyFormula(s, LOW_H)],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 3.5, lead: `${fmtInt(WIN_DAYS)} dób nakłada się na jedną; gruba linia to ich średnia.`, frame: (prev, next, t) => between(prev, next, t, () => foldDays(next, t)) },
  },
  {
    id: 'tygodniowy', title: 'Rytm tygodniowy = średnia tego, co zostało, w każdym dniu tygodnia',
    what: (s) => {
      const f = weeklyFormula(s, SAT, 'sobota'), g = weeklyFormula(s, MON, 'poniedziałek'), toks = f.expr.map((x) => (typeof x === 'string' ? x : x.text)).join(' ');
      return `Od odchylenia odejmujemy już znany rytm dobowy i liczymy średnią we wszystkich godzinach danego dnia tygodnia (po ${fmtCount(PER_WEEKDAY, 'godzinę', 'godziny', 'godzin')}), znów wyśrodkowaną. Sobota: ${toks} = ${f.result.text} (prawda: ${fmtSigned(TRUTH.weekly[SAT * DAY_H], 0)}); poniedziałek: ${g.result.text} (prawda: ${fmtSigned(TRUTH.weekly[MON * DAY_H], 0)}).`;
    },
    why: 'Rytm dobowy jest już odjęty, więc średnia z całej doby mówi tylko o dniu tygodnia. Z przodu zostaje to, czego nie wyjaśnia ani trend, ani żaden rytm.',
    formulas: (s) => [weeklyFormula(s, SAT, 'sobota'), weeklyFormula(s, MON, 'poniedziałek')],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 1.8, lead: 'Rytm tygodniowy odrywa się od tego, co zostało, i odjeżdża na swoją płytę.',
      frame: (prev, next, t) => between(prev, next, t, () => {
        const lay = layersOf(next.y), q = ease(t);
        return viewOf(next, [L('szereg', 0, mix(lay.devNoDaily, lay.resid, q), { width: 1.5 }), L('trend', 1, lay.trend), L('dobowy', 3, lay.daily), L('tygodniowy', 2, lay.weekly, { opacity: phase(t, 0.7, 1) }), flyLine('kopia', lay.weekly, 0, Z_LAYERS[2], q, 'blueSoft')]);
      }) },
  },
  {
    id: 'reszta', title: 'Reszta i kontrola', predict: predictShare,
    what: (s) => {
      const lay = layersOf(s.y), e = spreadEstimated(lay.d);
      return `To, co zostało z przodu, odjeżdża na ostatnią płytę: reszta = szereg − trend − rytm dobowy − rytm tygodniowy. Jej [[odchylenie standardowe]] (przez liczbę godzin): ${f1(residSd(lay.d))} (szum generatora: ${fmtInt(NOISE_SD)}). Warstwy jadą do przodu i dodają się: suma odtwarza szereg co do joty. Tabela pokazuje rozrzut każdego składnika i jego udział w [[wariancja|wariancji]]: rytm dobowy ${fmtPct(e.shares[0])}, tygodniowy ${fmtPct(e.shares[1])}, trend ${fmtPct(e.shares[2])}, reszta ${fmtPct(e.shares[3])}. Składniki są prawie nieskorelowane, więc ich wariancje się dodają ([[wariancja sumy]]).`;
    },
    why: 'Reszta bez wzoru znaczy, że rozkład niczego nie przeoczył. Udziały mówią, czym się zająć najpierw: rytm dobowy zagłusza wszystko inne.',
    formulas: (s) => [residFormula(s), ...shareFormulas(s)],
    apply: (s) => ({ ...s, phase: 7 }),
    animate: { duration: 3.5, lead: 'Reszta odjeżdża na ostatnią płytę, potem wszystkie warstwy jadą do przodu.',
      frame: (prev, next, t) => between(prev, next, t, () => {
        const lay = layersOf(next.y), a = ease(phase(t, 0, 0.25));
        if (t < 0.25) return viewOf(next, [L('szereg', 0, lay.resid, { opacity: 1 - a }), L('trend', 1, lay.trend), L('dobowy', 3, lay.daily), L('tygodniowy', 2, lay.weekly), flyLine('kopia', lay.resid, 0, Z_LAYERS[4], a, 'neutral')]);
        return assemble(next, [lay.trend, lay.weekly, lay.daily, lay.resid], t, 0.25, [0.25, 0.26]);
      }) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const d = layersOf(s.y).d, sl = slopeShown(s);
      return `Ruch rośnie o ok. ${fmtFixed(sl, 2)} sesji na godzinę z każdym dniem, czyli ${fmtFixed(sl, 2)} × ${fmtInt(DAY_H)} = ${fmtFixed(sl * DAY_H, 1)} sesji więcej na dobę (prawda: ${fmtInt(SLOPE)} i ${fmtInt(SLOPE * 24)}). O ${PEAK_H}:00 jest o ${f1(dailyShown(d, PEAK_H))} sesji/h więcej niż przeciętnie, o ${LOW_H}:00 o ${f1(-dailyShown(d, LOW_H))} mniej. W sobotę o ${f1(weeklyShown(d, SAT))} więcej, w poniedziałek o ${f1(-weeklyShown(d, MON))} mniej. Po odjęciu zostaje szum o rozrzucie ${f1(residSd(d))}. Przerywane linie to prawda z generatora.`;
    },
    why: 'Każde porównanie przed i po trzeba robić na tym samym tle rytmów albo na reszcie: tym zajmą się lekcje o prognozie i o przerwanym szeregu. Czy kolejne godziny reszty są od siebie niezależne, sprawdza następna lekcja.',
    formulas: (s) => {
      const sl = slopeShown(s);
      return [{ result: term('przyrost na dobę', sl * DAY_H, fmtFixed(sl * DAY_H, 1), 'trend'), expr: [term('nachylenie trendu [sesje/h na dzień]', sl, fmtFixed(sl, 2), 'trend'), '×', term('godzin w dobie', DAY_H, fmtInt(DAY_H))] }];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '10.1', title: 'Z czego składa się wykres liczby sesji?', part: 10, level: 'rdzeń', requires: ['1.16'], defaultSeed: DEFAULT_SEED_X,
  question: `Pulpit pokazuje liczbę sesji na godzinę w Stacji przez ostatnie ${fmtInt(WEEKS)} tygodnie (${fmtInt(HOURS)} godziny). Linia faluje co dobę, w weekendy jest wyżej, a całość powoli rośnie. Szefowa pyta: „Ile ruchu przybywa z dnia na dzień, o ile wyżej jest wieczorem, o ile w weekend — i co zostaje, kiedy to wszystko odejmiemy?”`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
