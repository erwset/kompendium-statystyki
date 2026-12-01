/**
 * Lekcja 5.8 — pułapki. Pokazy płaskie (ortho).
 * 1: pasy ±2 błędy (naiwny / prawdziwy) na histogramie tych samych 1 000 powtórzeń co w kroku 3.
 * 2: efektywna liczebność przy 20 sesjach w funkcji liczby próbek w sesji — granica sesje / korelacja.
 * 3: porównania „przed i po” bez żadnej zmiany: reguła „różnica ponad 2 błędy” liczona na próbkach i na sesjach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import { normalCdf } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import { ICC, PER_SESSION, P_ARENA, REPS, SESSIONS, STREAM_CMP, STREAM_SIM, TOTAL, deffOf, drawShare, effOf, naiveSePts, repeatStudy, round, sdSample, trueSePts } from './model';
import { effCurveScene, flatHistogram, fmtPts } from './scene';

// ── 1. liczba wierszy = liczba obserwacji ──
const NAIVE = naiveSePts(P_ARENA, TOTAL);
const TRUE = trueSePts(SESSIONS, PER_SESSION);
const insideShare = (xs: readonly number[], c: number, half: number): number => xs.filter((v) => Math.abs(v - c) <= half).length / xs.length;
const demoRows: Demo<{ sims: number[] }> = {
  params: [{ id: 'prawdziwy', label: 'Pas z błędu prawdziwego (wyłączone: naiwnego)', kind: 'toggle', default: false }],
  init: (env) => ({ sims: repeatStudy(env.rng(STREAM_SIM), REPS) }),
  view: (d, env) => {
    const real = env.params.prawdziwy === true;
    const half = 2 * (real ? TRUE : NAIVE);
    const maxBin = Math.max(1, ...[...Array(40).keys()].map((k) => d.sims.filter((v) => v >= 10 + k && v < 11 + k).length));
    return flatHistogram({
      values: d.sims, min: 10, max: 50, bins: 40, title: 'wynik badania (udział w Arenie)', tickFmt: (v) => `${fmtInt(v)}%`,
      band: { center: P_ARENA * 100, half, color: real ? 'accent' : 'blueSoft', tag: real ? 'prawdziwy' : 'naiwny' }, truth: P_ARENA * 100, yMax: maxBin * 1.15,
      label: `w pasie ±2 błędy: ${fmtPct(insideShare(d.sims, P_ARENA * 100, half), 1)} powtórzeń`,
      caption: real ? 'Pas ±2 prawdziwe błędy obejmuje prawie wszystkie powtórzenia.' : 'Pas ±2 błędy naiwne obejmuje tylko wąski środek histogramu.',
    });
  },
  readouts: (d, env) => {
    const real = env.params.prawdziwy === true;
    const half = 2 * (real ? TRUE : NAIVE);
    const share = insideShare(d.sims, P_ARENA * 100, half);
    return [
      { label: 'połowa szerokości pasa (2 błędy) [punkty procentowe]', text: fmtFixed(half, 2), value: half },
      { label: 'powtórzenia w pasie', text: fmtPct(share, 1), value: share, strong: true },
    ];
  },
  intro: 'Histogram to te same powtórzenia badania co w kroku 3. Przełącz pas i patrz, ile wyników mieści się w środku.',
};

// ── 2. dołożę próbek ──
const M_OPTIONS = [50, PER_SESSION, 10 * PER_SESSION, 100 * PER_SESSION];
const LIMIT = SESSIONS / ICC;
const M_MIN = 1;
const M_MAX = 100000;
const CURVE: Array<[number, number]> = Array.from({ length: 61 }, (_, i) => {
  const m = M_MIN * (M_MAX / M_MIN) ** (i / 60);
  return [m, effOf(SESSIONS * m, m)];
});
const demoMore: Demo<Record<string, never>> = {
  params: [{ id: 'probki', label: 'Próbek w sesji (sesji zawsze 20)', kind: 'choice', default: String(PER_SESSION), options: M_OPTIONS.map((m) => ({ value: String(m), label: fmtInt(m) })) }],
  init: () => ({}),
  view: (_d, env) => {
    const m = Number(env.params.probki);
    const e = effOf(SESSIONS * m, m);
    return effCurveScene({
      curve: CURVE, mark: [m, e], limit: LIMIT, mMin: M_MIN, mMax: M_MAX, yMax: 120,
      markText: `efektywnie ${fmtFixed(e, 1)}`, limitText: `granica: ${fmtInt(SESSIONS)} / ${fmtNum(ICC, 1)} = ${fmtInt(LIMIT)}`,
      caption: 'Krzywa szybko dochodzi do granicy: dalsze próbki z tych samych sesji prawie nic nie wnoszą.',
    });
  },
  readouts: (_d, env) => {
    const m = Number(env.params.probki);
    return [
      { label: 'wierszy', text: fmtInt(SESSIONS * m), value: SESSIONS * m },
      { label: 'efekt schematu', text: fmtFixed(deffOf(m), 1), value: deffOf(m) },
      { label: 'efektywna liczebność', text: fmtFixed(effOf(SESSIONS * m, m), 1), value: effOf(SESSIONS * m, m), strong: true },
    ];
  },
  intro: `Przełączaj liczbę próbek w sesji. Z ${fmtInt(PER_SESSION)} do ${fmtInt(10 * PER_SESSION)} wierszy jest ${krotnie(10)} więcej, a efektywna liczebność prawie stoi.`,
};

// ── 3. porównanie przed i po licząc próbki ──
export const CMP_REPS = 400;
/** Szansa alarmu bez zmiany: naiwny błąd jest pierwiastek z efektu razy za mały → |różnica| > 2 / pierwiastek z efektu prawdziwych błędów. */
export const FLAG_NAIVE = 2 * (1 - normalCdf(2 / Math.sqrt(deffOf(PER_SESSION))));
export const FLAG_SESSION = 2 * (1 - normalCdf(2));
export interface Comparison { naiveRatio: number; sessionRatio: number }
/** Dwie niezależne grupy po 20 sesji z TEGO SAMEGO modelu (zmiana = 0): różnica i jej błąd na dwa sposoby. */
export function comparisons(rng: Rng, R: number = CMP_REPS): Comparison[] {
  const out: Comparison[] = [];
  for (let r = 0; r < R; r++) {
    const groups = [0, 1].map(() => Array.from({ length: SESSIONS }, () => sampleBinomial(rng, PER_SESSION, drawShare(rng, ICC)) / PER_SESSION));
    const means = groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
    const diff = means[1] - means[0];
    const pooled = (means[0] + means[1]) / 2;
    const naiveSe = Math.sqrt(pooled * (1 - pooled) * (2 / TOTAL));
    const sessSe = Math.sqrt(groups.reduce((a, g) => a + sdSample(g) ** 2 / g.length, 0));
    out.push({ naiveRatio: naiveSe > 0 ? diff / naiveSe : 0, sessionRatio: sessSe > 0 ? diff / sessSe : 0 });
  }
  return out;
}
const flagged = (xs: readonly number[]): number => xs.filter((v) => Math.abs(v) > 2).length / xs.length;
const demoTest: Demo<{ cmp: Comparison[] }> = {
  params: [{ id: 'sesje', label: 'Błąd różnicy z sesji (wyłączone: z próbek)', kind: 'toggle', default: false }],
  init: (env) => ({ cmp: comparisons(env.rng(STREAM_CMP)) }),
  view: (d, env) => {
    const bySession = env.params.sesje === true;
    const xs = d.cmp.map((c) => (bySession ? c.sessionRatio : c.naiveRatio));
    const maxBin = Math.max(1, ...[...Array(50).keys()].map((k) => xs.filter((v) => v >= -25 + k && v < -24 + k).length));
    return flatHistogram({
      values: xs, min: -25, max: 25, bins: 50, title: 'różnica „po − przed” w błędach różnicy', tickFmt: (v) => fmtInt(v),
      band: { center: 0, half: 2, color: 'accent', tag: 'pas' }, truth: 0, yMax: maxBin * 1.15,
      label: `alarm (ponad 2 błędy): ${fmtPct(flagged(xs), 1)} porównań`,
      caption: bySession ? 'Błąd liczony z sesji: alarm rzadko, choć zmiany nie ma.' : 'Błąd liczony z próbek: alarm w większości porównań, choć zmiany nie ma.',
    });
  },
  readouts: (d, env) => {
    const bySession = env.params.sesje === true;
    const share = flagged(d.cmp.map((c) => (bySession ? c.sessionRatio : c.naiveRatio)));
    return [
      { label: 'porównań bez żadnej zmiany', text: fmtInt(d.cmp.length), value: d.cmp.length },
      { label: 'z alarmem „ponad 2 błędy”', text: fmtPct(share, 1), value: share, strong: true },
    ];
  },
  intro: `Każde porównanie: ${fmtInt(SESSIONS)} sesji „przed” i ${fmtInt(SESSIONS)} „po”, oba z tego samego modelu — prawdziwej zmiany nie ma. Przełącz sposób liczenia błędu różnicy.`,
};

export const traps: Trap[] = [
  {
    id: 'wiersze', title: 'Liczba wierszy = liczba obserwacji',
    claim: `„Mam ${fmtInt(TOTAL)} wierszy, więc błąd liczę jak dla ${fmtInt(TOTAL)} obserwacji.”`,
    body: `Wiersze z jednej sesji nie są niezależne: mówią prawie to samo o tej jednej sesji. Błąd naiwny (${fmtPts(NAIVE, 3)}) jest ok. ${fmtNum(TRUE / NAIVE, 0)} razy za mały — prawdziwy rozrzut wyników to ok. ${fmtPts(round(TRUE, 2), 2)}. Pas ±2 błędy naiwne obejmuje tylko mały środek histogramu powtórzeń.`,
    watch: 'Włącz pas z błędu prawdziwego i porównaj odsetek powtórzeń w pasie.',
    demo: demoRows,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja' },
  },
  {
    id: 'wiecej-probek', title: 'Dołożę próbek, będzie dokładniej',
    claim: `„Zamiast ${fmtInt(PER_SESSION)} próbek na sesję zapiszę ${fmtInt(10 * PER_SESSION)}.”`,
    body: `Przy ${fmtInt(SESSIONS)} sesjach efektywna liczebność rośnie z ${fmtFixed(effOf(TOTAL, PER_SESSION), 1)} do ${fmtInt(10 * TOTAL)} / (1 + ${fmtInt(10 * PER_SESSION - 1)} × ${fmtNum(ICC, 1)}) = ${fmtInt(10 * TOTAL)} / ${fmtFixed(deffOf(10 * PER_SESSION), 1)} = ${fmtFixed(effOf(10 * TOTAL, 10 * PER_SESSION), 1)} — prawie nic. Granicy nie przeskoczysz: liczba sesji / korelacja = ${fmtInt(SESSIONS)} / ${fmtNum(ICC, 1)} = ${fmtInt(LIMIT)}. Więcej informacji dają nowe sesje, nie gęstszy zapis.`,
    watch: `Przełącz ${fmtInt(PER_SESSION)} → ${fmtInt(10 * PER_SESSION)} → ${fmtInt(100 * PER_SESSION)} i patrz na kropkę przy przerywanej granicy.`,
    demo: demoMore,
    fix: { lessonId: '5.20', text: 'Ile danych potrzeba' },
  },
  {
    id: 'porownanie', title: 'Porównanie przed i po licząc próbki',
    claim: '„Porównam udział w Arenie przed buildem i po nim, licząc każdą próbkę osobno.”',
    body: `Błąd różnicy z próbek jest ok. ${fmtNum(Math.sqrt(deffOf(PER_SESSION)), 0)} razy za mały, więc reguła „różnica ponad 2 błędy = prawdziwa zmiana” alarmuje nawet wtedy, gdy zmiany nie ma — w modelu tej lekcji w ok. ${fmtPct(FLAG_NAIVE)} porównań. Błąd liczony z sesji (każda sesja to jeden wynik) alarmuje w ok. ${fmtPct(FLAG_SESSION)}, tak jak powinien.`,
    watch: 'Przełącz sposób liczenia błędu i porównaj odsetek porównań z alarmem.',
    demo: demoTest,
    fix: { lessonId: '6.9', text: 'Bootstrap po sesjach' },
  },
];
