/**
 * Piaskownica 9.10: kwantyl τ, liczba sesji, szum (rosnący z obiektami albo stały), siła lejka, budżet, bot, pas z pułapki 1,
 * prosta przez najwolniejsze sesje (pułapka 2) i akcja „200 nowych zbiorów”. Domyślne ustawienia dają te same dane co kroki.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, NO_VALUE } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { percentile } from '../../stats/describe';
import {
  BOT, BOT_BASE_N, BUDGET, MIN_MS, STREAM_BOT, STREAM_DATA, STREAM_SAND, TAU, TAU_MID, X_ASK, X_MAX, FUNNEL,
  bandLine, fitQuantile, gaps, lineAt, lossOf, meanFit, objectsAt, sandboxSessions, tailFit, trueLine,
  type LineFit, type Noise, type QFit, type Sessions,
} from './model';
import { f1, f2, plotScene, r1, r2, slopeHistogramScene, yMaxOf, type PlotLine } from './scene';

export const SAND_SETS = 200;
const CHUNK = 1;
/** Zbiory z akcji nie mają więcej sesji niż tyle (regresja kwantylowa na tysiącach sesji liczy się długo). */
export const HIST_N_MAX = 500;

interface Hist { first: number[]; second: number[]; n: number }
interface Sand {
  s: Sessions;
  tau: number;
  noise: Noise;
  bot: boolean;
  q: QFit;
  mean: LineFit & { residualSd: number };
  /** Przy bocie: te same sesje bez niego (nachylenia „przed”). */
  base: { mean: LineFit; med: QFit } | null;
  med: QFit | null;
  hist: Hist | null;
}

const on = (env: Env, id: string): boolean => env.params[id] === true;
const noiseOf = (env: Env): Noise => ({ grow: env.params.rosnacy !== false, funnel: Number(env.params.lejek ?? FUNNEL) });
const tailK = (n: number): number => Math.max(3, Math.round(n * (1 - TAU)));
const budgetOf = (env: Env): number => Number(env.params.budzet ?? BUDGET);

function build(env: Env, tau: number, noise: Noise): Sand {
  const bot = on(env, 'bot'), n = Number(env.params.n);
  // 30 sesji bota z osobnego strumienia: przy ziarnie domyślnym mediana przesuwa się typowo (prawie wcale), jak w większości losowań
  const { s, base } = sandboxSessions(env.rng(bot ? STREAM_BOT : STREAM_DATA), n, noise, bot);
  const med = bot ? fitQuantile(s, TAU_MID) : null;
  return { s, tau, noise, bot, q: fitQuantile(s, tau), mean: meanFit(s), med, hist: null,
    base: bot ? { mean: meanFit(base), med: fitQuantile(base, TAU_MID) } : null };
}

function view(d: Sand, env: Env): SceneSpec {
  const t = trueLine(d.tau, d.noise), budget = budgetOf(env);
  if (d.hist) {
    const tm = trueLine(TAU_MID, d.noise);
    return slopeHistogramScene(d.hist.first, d.hist.second, [t.b, tm.b], [`kwantyl ${fmtFixed(d.tau, 2)}`, 'mediana'],
      `Nachylenie z ${fmtInt(d.hist.first.length)} zbiorów po ${fmtInt(d.hist.n)} sesji. Pomarańczowe słupki: kwantyl, niebieskie: mediana.`);
  }
  const lines: PlotLine[] = [];
  const tail = on(env, 'ogon') ? tailFit(d.s, tailK(d.s.x.length)) : null;
  if (on(env, 'srednia')) lines.push({ key: 'srednia', a: d.mean.a, b: d.mean.b, color: 'orangeSoft', width: 2, tag: 'srednia' });
  if (on(env, 'pas')) { const b = bandLine(d.mean); lines.push({ key: 'pas', a: b.a, b: b.b, color: 'orangeSoft', width: 3, tag: 'pas' }); }
  if (tail) lines.push({ key: 'ogon', a: tail.a, b: tail.b, color: 'orangeSoft', width: 5, tag: 'ogon' });
  if (on(env, 'prawda')) lines.push({ key: 'prawda', a: t.a, b: t.b, color: 'ink', width: 2, dashed: true, tag: 'prawda' });
  lines.push({ key: 'linia', a: d.q.a, b: d.q.b, color: 'orange', width: 4, tag: 'linia', label: d.tau === TAU_MID ? 'mediana' : `kwantyl ${fmtFixed(d.tau, 2)}` });
  const above = d.s.y.flatMap((y, i) => (y - lineAt(d.q, d.s.x[i]) > 1e-9 ? [i] : []));
  const parts = ['Gruba pomarańczowa linia: kwantyl z danych'];
  if (on(env, 'srednia')) parts.push('cienka blada pomarańczowa: prosta średniej');
  if (on(env, 'pas')) parts.push('grubsza blada pomarańczowa: pas średnia + 1,645 × odchylenie reszt');
  if (tail) parts.push(`najgrubsza blada pomarańczowa: prosta przez ${fmtInt(tail.idx.length)} najwolniejszych sesji`);
  if (on(env, 'prawda')) parts.push('przerywana kreska: prawda (tylko w symulacji)');
  return plotScene({ s: d.s, yMax: yMaxOf(d.s.y), lines, rings: above.length <= 400 ? above : [], budget, caption: `${parts.join('; ')}. Obwódki: sesje nad linią kwantyla.` });
}

function readouts(d: Sand, env: Env): Readout[] {
  const out: Readout[] = [], n = d.s.x.length, g = gaps(d.s, d.q.a, d.q.b), gm = gaps(d.s, d.mean.a, d.mean.b), t = trueLine(d.tau, d.noise), budget = budgetOf(env);
  const name = d.tau === TAU_MID ? 'mediana' : `kwantyl ${fmtFixed(d.tau, 2)}`;
  if (d.hist) {
    const mid = (xs: readonly number[]): string => `od ${f2(percentile(xs, 5))} do ${f2(percentile(xs, 95))}`;
    out.push({ label: `nachylenie, ${name}: środkowe 90% zbiorów`, text: mid(d.hist.first), strong: true }, { label: 'nachylenie, mediana: środkowe 90% zbiorów', text: mid(d.hist.second) },
      { label: 'prawdziwe nachylenie (tylko w symulacji)', text: `${name} ${f2(t.b)}, mediana ${f2(trueLine(TAU_MID, d.noise).b)}` });
    return out;
  }
  out.push({ label: `${name}: prosta z danych`, text: `${f1(d.q.a)} + ${f2(d.q.b)} × x`, tag: 'linia', strong: true });
  out.push({ label: 'strata kwantylowa tej prostej (najmniejsza)', text: f1(lossOf(g, d.tau)), value: lossOf(g, d.tau), tag: 'linia' });
  out.push({ label: 'strata kwantylowa prostej średniej', text: f1(lossOf(gm, d.tau)), value: lossOf(gm, d.tau), tag: 'srednia' });
  out.push({ label: 'nad linią kwantyla', text: `${fmtInt(g.above)} z ${fmtInt(n)} (${fmtPct(g.above / n, 1)}); zgodnie z kwantylem ma być ok. ${fmtPct(1 - d.tau, 1)}` });
  if (d.base) {
    out.push({ label: 'nachylenie średniej: bez bota → z botem', text: `${f2(d.base.mean.b)} → ${f2(d.mean.b)}`, tag: 'srednia', strong: true });
    out.push({ label: 'nachylenie mediany: bez bota → z botem', text: `${f2(d.base.med.b)} → ${f2(d.med!.b)}`, tag: 'linia', strong: true });
  } else out.push({ label: 'nachylenie prostej średniej', text: f2(d.mean.b), value: d.mean.b, tag: 'srednia' }, { label: `nachylenie, ${name}`, text: f2(d.q.b), value: d.q.b, tag: 'linia' });
  // granica z pokazanych współczynników (przesunięcie z 1 miejscem, nachylenie z 2), tą samą drogą co krok 6
  const shownQ: LineFit = { a: r1(d.q.a), b: r2(d.q.b) }, x = shownQ.b > 0 ? r2(r1(budget - shownQ.a) / shownQ.b) : NaN;
  out.push({ label: `obiekty, przy których ${name} dochodzi do budżetu ${fmtInt(budget)} ms`,
    text: !(shownQ.b > 0) ? `${NO_VALUE} (linia nie rośnie)` : x < 0 ? 'już bez obiektów linia leży nad budżetem' : `${fmtInt(Math.round(x * 100))}${x > X_MAX ? ' (poza zakresem danych)' : ''}` });
  if (on(env, 'prawda')) {
    const tx = objectsAt(t, budget);
    out.push({ label: 'prawdziwa prosta kwantyla (tylko w symulacji)', text: `${f1(t.a)} + ${f2(t.b)} × x${t.b > 0 && tx >= 0 ? `; budżet przy ${fmtInt(Math.round(tx * 100))} obiektach` : ''}` });
  }
  if (on(env, 'pas')) { const b = bandLine(d.mean); out.push({ label: `pas przy ${fmtInt(X_ASK * 100)} obiektach`, text: `${f1(lineAt(b, X_ASK))} ms` }); }
  if (on(env, 'ogon')) { const tf = tailFit(d.s, tailK(n)); out.push({ label: `nachylenie prostej przez ${fmtInt(tf.idx.length)} najwolniejszych sesji`, text: f2(tf.b), value: tf.b }); }
  const clipped = d.s.y.filter((y) => y <= MIN_MS).length;
  if (clipped > 0) out.push({ label: 'sesje z czasem obciętym do 1 ms', text: fmtInt(clipped), value: clipped });
  if (d.bot) out.push({ label: 'liczba sesji', text: `${fmtInt(BOT_BASE_N)} + bot (${fmtInt(BOT.y)} ms przy ${fmtInt(BOT.x * 100)} obiektach); suwak liczby sesji nie działa` });
  return out;
}

export const sandbox: Demo<Sand> = {
  params: [
    { id: 'tau', label: 'kwantyl', kind: 'slider', default: TAU, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2), help: '0,95 to p95, 0,5 to mediana.' },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: 400, values: [50, 100, 200, 400, 800, 1200, 2000], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'rosnacy', label: 'szum rośnie z obiektami', kind: 'toggle', default: true, help: 'Wyłączony: szum ma to samo odchylenie przy każdej liczbie obiektów.' },
    { id: 'lejek', label: 'siła lejka', kind: 'slider', default: FUNNEL, min: 0, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1), help: 'Odchylenie szumu = siła × obiekty (setki); przy szumie stałym = siła × 6 ms.' },
    { id: 'budzet', label: 'budżet', kind: 'slider', default: BUDGET, min: 15, max: 35, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'bot', label: 'bot: 60 ms przy 800 obiektach', kind: 'toggle', default: false, help: 'Dopisuje jedną sesję bota do 30 sesji.' },
    { id: 'srednia', label: 'prosta średniej', kind: 'toggle', default: true },
    { id: 'pas', label: 'pas: średnia + 1,645 × odchylenie reszt', kind: 'toggle', default: false },
    { id: 'ogon', label: 'prosta przez 5% najwolniejszych', kind: 'toggle', default: false },
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: true },
  ],
  init: (env) => build(env, Number(env.params.tau), noiseOf(env)),
  view,
  readouts,
  actions: [{
    id: 'zbiory', label: `${fmtInt(SAND_SETS)} nowych zbiorów`,
    *run(d, env) {
      const r = env.rng(STREAM_SAND), n = Math.min(Number(env.params.n), HIST_N_MAX), first: number[] = [], second: number[] = [];
      while (first.length < SAND_SETS) {
        for (let i = 0; i < CHUNK; i++) {
          const { s } = sandboxSessions(r.fork(), n, d.noise, d.bot);
          first.push(fitQuantile(s, d.tau).b);
          second.push(fitQuantile(s, TAU_MID).b);
        }
        if (first.length < SAND_SETS) yield { ...d, hist: { first: [...first], second: [...second], n: d.bot ? BOT_BASE_N + 1 : n } };
      }
      return { ...d, hist: { first, second, n: d.bot ? BOT_BASE_N + 1 : n } };
    },
    progress: (d) => (d.hist ? d.hist.first.length / SAND_SETS : 0),
  }],
  intro: `Ustaw kwantyl, szum i liczbę sesji i patrz, jak linia z danych odchodzi od prostej średniej. Przy ustawieniach domyślnych (kwantyl 0,95, ${fmtInt(400)} sesji, szum rosnący, siła lejka ${fmtNum(FUNNEL, 1)}) dane są te same co w krokach. Włącz „bot”: jedna sesja zawsze mocno ciągnie nachylenie średniej, a mediany zwykle prawie wcale. Przy 30 sesjach mediana sama potrafi skakać, więc zmień ziarno kilka razy. „Pas” i „prosta przez 5% najwolniejszych” to pułapki z zakładki Pułapki. Akcja „${fmtInt(SAND_SETS)} nowych zbiorów” liczy nachylenie kwantyla i mediany w wielu zbiorach (do ${fmtInt(HIST_N_MAX)} sesji w zbiorze); „Ziarno” pod sceną zmienia zbiór.`,
};
