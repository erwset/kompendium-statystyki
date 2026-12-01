/** Pułapki 9.10: pas „średnia + 1,645 × odchylenie reszt” i prosta przez 5% najwolniejszych sesji. Te same dane co w krokach (STREAM_DATA). */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  BAND_Z, BINS, N, SLOPE_RANGE_OFFLINE, STREAM_DATA, TAIL_N, TRUTH_P95, X_ASK, X_LOW,
  aboveInBins, bandLine, binStats, drawSessions, fitAll, lineAt, tailFit, type Fits, type LineFit, type Sessions,
} from './model';
import { L_SMALL, f1, f2, plotScene, yMaxOf, type PlotLine } from './scene';

interface Data { s: Sessions; f: Fits }
const init = (env: Env): Data => { const s = drawSessions(env.rng(STREAM_DATA), N); return { s, f: fitAll(s) }; };
const on = (env: Env, id: string): boolean => env.params[id] === true;
const above = (s: Sessions, l: LineFit): number[] => s.y.flatMap((y, i) => (y - lineAt(l, s.x[i]) > 1e-9 ? [i] : []));
const objectsAsk = fmtInt(X_ASK * 100), objectsLow = fmtInt(X_LOW * 100);
const binText = (lo: number, hi: number): string => `${fmtInt(lo * 100)}–${fmtInt(hi * 100)}`;
const LAST = BINS.length - 2;

// ───────────── pułapka 1: pas ─────────────

const t1: Demo<Data> = {
  params: [
    { id: 'pas', label: 'pas (średnia + zapas)', kind: 'toggle', default: true },
    { id: 'kwantyl', label: 'linia p95', kind: 'toggle', default: false },
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: false },
  ],
  init,
  view: (d, env) => {
    const band = bandLine(d.f.mean), lines: PlotLine[] = [{ key: 'srednia', a: d.f.mean.a, b: d.f.mean.b, color: 'orangeSoft', width: 2, tag: 'srednia' }];
    if (on(env, 'pas')) lines.push({ key: 'pas', a: band.a, b: band.b, color: 'orangeSoft', width: 3, tag: 'pas' });
    if (on(env, 'prawda')) lines.push({ key: 'prawda', a: TRUTH_P95.a, b: TRUTH_P95.b, color: 'ink', width: 2, dashed: true, tag: 'prawda' });
    if (on(env, 'kwantyl')) lines.push({ key: 'linia', a: d.f.p95.a, b: d.f.p95.b, color: 'orange', width: 4, tag: 'linia', label: 'p95' });
    const ringed = on(env, 'kwantyl') ? above(d.s, d.f.p95) : on(env, 'pas') ? above(d.s, band) : [];
    const parts = ['Cienka blada pomarańczowa linia: prosta średniej'];
    if (on(env, 'pas')) parts.push('grubsza blada pomarańczowa: pas');
    if (on(env, 'kwantyl')) parts.push('gruba pomarańczowa: linia p95');
    if (on(env, 'prawda')) parts.push('przerywana kreska: prawdziwe p95 (tylko w symulacji)');
    return plotScene({ s: d.s, L: L_SMALL, yMax: yMaxOf(d.s.y), lines, rings: ringed, caption: `${parts.join('; ')}. Obwódki: sesje nad pasem albo nad linią p95.` });
  },
  readouts: (d, env) => {
    const band = bandLine(d.f.mean), bs = binStats(d.s), share = (l: LineFit, k: number): string => {
      const c = aboveInBins(d.s, l.a, l.b)[k];
      return `${fmtPct(c / bs[k].n, 1)} (${fmtInt(c)} z ${fmtInt(bs[k].n)})`;
    };
    const out: Readout[] = [{ label: 'odchylenie reszt prostej średniej', text: `${f1(d.f.mean.residualSd)} ms`, value: d.f.mean.residualSd }];
    if (on(env, 'pas')) out.push(
      { label: `pas przy ${objectsAsk} obiektach`, text: `${f1(lineAt(band, X_ASK))} ms`, value: lineAt(band, X_ASK), tag: 'pas', strong: true },
      { label: `pas przy ${objectsLow} obiektach`, text: `${f1(lineAt(band, X_LOW))} ms`, value: lineAt(band, X_LOW), tag: 'pas', strong: true },
      { label: `nad pasem w koszyku ${binText(BINS[LAST], BINS[LAST + 1])} obiektów`, text: share(band, LAST), tag: 'pas' },
      { label: `nad pasem w koszyku ${binText(BINS[0], BINS[1])} obiektów`, text: share(band, 0), tag: 'pas' });
    if (on(env, 'kwantyl')) out.push(
      { label: `linia p95 przy ${objectsAsk} obiektach`, text: `${f1(lineAt(d.f.p95, X_ASK))} ms`, value: lineAt(d.f.p95, X_ASK), tag: 'linia', strong: true },
      { label: `linia p95 przy ${objectsLow} obiektach`, text: `${f1(lineAt(d.f.p95, X_LOW))} ms`, value: lineAt(d.f.p95, X_LOW), tag: 'linia', strong: true },
      { label: `nad linią p95 w koszyku ${binText(BINS[LAST], BINS[LAST + 1])} obiektów`, text: share(d.f.p95, LAST), tag: 'linia' },
      { label: `nad linią p95 w koszyku ${binText(BINS[0], BINS[1])} obiektów`, text: share(d.f.p95, 0), tag: 'linia' });
    if (on(env, 'prawda')) out.push({ label: `prawdziwe p95 przy ${objectsAsk} i ${objectsLow} obiektach (tylko w symulacji)`, text: `${f1(lineAt(TRUTH_P95, X_ASK))} ms i ${f1(lineAt(TRUTH_P95, X_LOW))} ms` });
    return out;
  },
};

// ───────────── pułapka 2: najwolniejsze sesje ─────────────

const t2: Demo<Data> = {
  params: [
    { id: 'ogon', label: 'prosta przez 5% najwolniejszych', kind: 'toggle', default: true },
    { id: 'kwantyl', label: 'linia p95', kind: 'toggle', default: false },
  ],
  init,
  view: (d, env) => {
    const tf = tailFit(d.s), lines: PlotLine[] = [];
    if (on(env, 'ogon')) lines.push({ key: 'ogon', a: tf.a, b: tf.b, color: 'orangeSoft', width: 5, tag: 'ogon' });
    if (on(env, 'kwantyl')) lines.push({ key: 'linia', a: d.f.p95.a, b: d.f.p95.b, color: 'orange', width: 4, tag: 'linia', label: 'p95' });
    const parts = ['Obwódki: najwolniejsze sesje'];
    if (on(env, 'ogon')) parts.push('najgrubsza blada pomarańczowa linia: prosta przez nie');
    if (on(env, 'kwantyl')) parts.push('gruba pomarańczowa linia: p95 z wszystkich sesji');
    return plotScene({ s: d.s, L: L_SMALL, yMax: yMaxOf(d.s.y), lines, rings: on(env, 'ogon') ? tf.idx : [], caption: `${parts.join('; ')}.` });
  },
  readouts: (d, env) => {
    const tf = tailFit(d.s), big = tf.idx.filter((i) => d.s.x[i] >= BINS[3]).length, small = tf.idx.filter((i) => d.s.x[i] < BINS[2]).length, out: Readout[] = [];
    if (on(env, 'ogon')) out.push(
      { label: `nachylenie prostej przez ${fmtInt(TAIL_N)} najwolniejszych`, text: f2(tf.b), value: tf.b, tag: 'ogon', strong: true },
      { label: `z nich ma co najmniej ${fmtInt(BINS[3] * 100)} obiektów`, text: `${fmtInt(big)} z ${fmtInt(TAIL_N)}` },
      { label: `z nich ma mniej niż ${fmtInt(BINS[2] * 100)} obiektów`, text: `${fmtInt(small)} z ${fmtInt(TAIL_N)}` },
      { label: `to samo nachylenie w innych losowaniach (5–95%, poza aplikacją)`, text: `od ${fmtFixed(SLOPE_RANGE_OFFLINE.tailLo, 1)} do ${fmtFixed(SLOPE_RANGE_OFFLINE.tailHi, 1)}` });
    if (on(env, 'kwantyl')) out.push({ label: 'nachylenie linii p95', text: f2(d.f.p95.b), value: d.f.p95.b, tag: 'linia', strong: true });
    out.push({ label: 'prawdziwe nachylenie p95 (tylko w symulacji)', text: f2(TRUTH_P95.b), value: TRUTH_P95.b });
    return out;
  },
};

export const traps: Trap[] = [
  {
    id: '9.10-t1', title: 'P95 to prosta średniej plus stały zapas',
    claim: `„P95 to prosta średniej plus ${fmtFixed(BAND_Z, 3)} odchylenia reszt. Przy ${objectsAsk} obiektach wychodzi mniej niż budżet, więc jest bezpiecznie.”`,
    body: `Kusi, bo tak liczy się [[przedział predykcji]] (lekcje 6.14 i 9.3): prosta plus kilka odchyleń. Błąd: wzór zakłada to samo [[odchylenie reszt]] przy każdej liczbie obiektów. Tu rozrzut rośnie z obiektami (lejek, lekcje 9.2 i 9.5), więc stały zapas jest za duży przy małych scenach i za mały przy dużych, czyli tam, gdzie budżet się rozstrzyga. Linia z regresji kwantylowej dopasowuje nachylenie p95 osobno, więc trafia w obu miejscach. Mnożnik ${fmtFixed(BAND_Z, 3)} bierze się z rozkładu normalnego (95% wyników poniżej średniej plus ${fmtFixed(BAND_Z, 3)} odchylenia).`,
    watch: `Zostaw włączony „pas” i porównaj jego wysokość przy ${objectsAsk} i ${objectsLow} obiektach z odsetkiem sesji nad nim w obu koszykach. Potem włącz „linia p95” i „pokaż prawdę”.`,
    demo: t1,
    fix: { lessonId: '9.5', text: 'Niestały rozrzut reszt' },
  },
  {
    id: '9.10-t2', title: 'Modelować ogon samymi najwolniejszymi sesjami',
    claim: '„Żeby modelować wolne sesje, wezmę 5% najwolniejszych i poprowadzę przez nie prostą.”',
    body: `Kusi, bo „p95 dotyczy ogona”. Błąd: wybór według czasu klatki (wyniku) zostawia głównie duże sceny z dużym szumem i obcina małe, więc prosta przez wybrane sesje mierzy coś innego niż p95. To ten sam błąd co wybór według pomiaru w lekcji 9.7. Nachylenie takiej prostej skacze od losowania do losowania i jest dużo niższe od prawdziwego nachylenia p95. Regresja kwantylowa używa wszystkich sesji, a ogon wyznacza nierówna strata (0,95 nad linią i 0,05 pod nią). Przy ${fmtInt(N)} sesjach „5% najwolniejszych” to ${fmtInt(TAIL_N)} sesji.`,
    watch: 'Zostaw włączoną „prostą przez 5% najwolniejszych”: zobacz, skąd są obwiedzione sesje i jakie nachylenie wychodzi, potem włącz „linia p95” i zmień ziarno kilka razy.',
    demo: t2,
    fix: { lessonId: '9.7', text: 'Regresja do średniej' },
  },
];
