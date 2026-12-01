/**
 * Lekcja 6.6 — pułapki.
 *   1. „1,96 i po sprawie” — przełącznik mnożnika 1,96 / t przy 5 i 10 sesjach, akcja „100 przedziałów”.
 *   2. „Wzór z 6.2 wystarczy dla awarii” — suwak prawdziwego odsetka 30% → 0,5% przy 200 sesjach, wykres dokładnego pokrycia.
 *   3. „Przedziały się nakładają, więc różnicy nie ma” — suwak różnicy średnich 0–3 ms; dwa paski stanu.
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  AXIS_MEAN,
  COUNT,
  COVERAGE_T,
  COVERAGE_Z,
  COV_WALD_STEP,
  COV_WILSON_STEP,
  DIFF,
  LEVEL,
  NEW_IV,
  OLD_IV,
  PROP,
  T_DIFF,
  T_MEAN,
  T_ONE,
  SIM_N,
  Z95,
  coverageCurves,
  covers,
  diffIv,
  drawSamples,
  exactCoverage,
  meanIv,
  population,
  tOf,
  waldIv,
  wilsonIv,
  type Population,
  type Samples,
} from './model';
import { CAM_SMALL, L_STACK_SMALL, drawCoverage, drawStack, drawStripRow, f2, f3, finish, axis, newPic, ofCount, pc, sesjach, sesji, sesjiGen, term, vline, band, STRIP_X, type StackRow } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

const T1_N: readonly number[] = [5, 10];
/** Paczka prób pułapki — inne próby niż w krokach. */
const T1_BATCH = 50;

interface T1State {
  n: number;
  useT: boolean;
  pop: Population;
  samples: Samples;
  shown: number;
}

const t1Mult = (s: T1State): number => (s.useT ? tOf(LEVEL, s.n - 1) : Z95);
const t1Iv = (s: T1State, k: number) => meanIv(s.samples.means[k], s.samples.sds[k], s.n, t1Mult(s));
function t1Hits(s: T1State, count = s.shown): number {
  let h = 0;
  for (let k = 0; k < count; k++) if (covers(t1Iv(s, k), s.pop.truth)) h++;
  return h;
}

const trap1Demo: Demo<T1State> = {
  params: [
    { id: 'n', label: 'Sesje w próbie', kind: 'slider', default: 10, values: [...T1_N], format: (v) => sesji(v) },
    {
      id: 'mnoznik',
      label: 'Mnożnik',
      kind: 'choice',
      default: 'z',
      options: [
        { value: 'z', label: `${f2(Z95)} (z dzwonu)` },
        { value: 't', label: 'z rozkładu t' },
      ],
    },
  ],
  init(env) {
    const n = T1_N.includes(Number(env.params.n)) ? Number(env.params.n) : 10;
    return { n, useT: env.params.mnoznik === 't', pop: population(env), samples: drawSamples(env, n, COUNT, T1_BATCH), shown: 0 };
  },
  view(s): SceneSpec {
    const rows: StackRow[] = [];
    for (let k = 0; k < s.shown; k++) {
      const iv = t1Iv(s, k);
      rows.push({ key: `w${k}`, iv, hit: covers(iv, s.pop.truth), color: s.useT ? 'orange' : 'neutral', info: `próba ${fmtInt(k + 1)}: ${f2(iv.lo)} … ${f2(iv.hi)} ms` });
    }
    const p = newPic();
    drawStack(p, L_STACK_SMALL, {
      domain: [AXIS_MEAN[0] - 2, AXIS_MEAN[1] + 2],
      fmt: (v) => fmtInt(v),
      axisTitle: `średni czas klatki w próbie ${sesjiGen(s.n)} (ms)`,
      truth: { value: s.pop.truth, text: `prawda: ${f2(s.pop.truth)} ms` },
      rows,
      total: COUNT,
      counter: s.shown === 0 ? `mnożnik ${s.useT ? f3(t1Mult(s)) : f2(Z95)} — kliknij „${fmtInt(COUNT)} przedziałów”` : `łapie: ${ofCount(t1Hits(s), s.shown)}`,
      caption: '',
    });
    return finish(CAM_SMALL, p, `Przedziały z prób po ${sesjiGen(s.n)}, mnożnik ${s.useT ? `t (${f3(t1Mult(s))})` : f2(Z95)}. Szare: ${f2(Z95)}, pomarańczowe: t.`);
  },
  readouts(s): Readout[] {
    const out: Readout[] = [{ label: 'mnożnik', text: s.useT ? f3(t1Mult(s)) : f2(Z95), value: t1Mult(s) }];
    if (s.shown > 0) out.push({ label: 'przedziały obejmujące prawdę', text: ofCount(t1Hits(s), s.shown), strong: true });
    const cov = (s.useT ? COVERAGE_T : COVERAGE_Z)[s.n];
    out.push({ label: `pokrycie metody (symulacja ${fmtInt(SIM_N)} prób)`, text: fmtPct(cov, 1), value: cov });
    return out;
  },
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

// ───────────────────────────── pułapka 2 ─────────────────────────────

/** Prawdziwy odsetek na suwaku (w %), od 30% w dół. */
const T2_P: readonly number[] = [30, 20, 10, 5, 3, 2, 1.5, 1, 0.5];

interface T2State {
  p: number;
}

const ZERO_WALD = waldIv(0, PROP.n, Z95);
const ZERO_WILSON = wilsonIv(0, PROP.n, Z95);

const trap2Demo: Demo<T2State> = {
  params: [{ id: 'p', label: 'Prawdziwy odsetek awarii', kind: 'slider', default: 30, values: [...T2_P], scale: 'log', format: (v) => pc(v, v % 1 ? 1 : 0) }],
  init: (env) => ({ p: (T2_P.includes(Number(env.params.p)) ? Number(env.params.p) : 30) / 100 }),
  view(s): SceneSpec {
    const p = newPic();
    const c = coverageCurves(PROP.n, Z95);
    drawCoverage(p, { ...c, level: LEVEL, mark: s.p, box: [-8.6, 10.4, -5.4, 6.4], yDomain: [0.5, 1] });
    return finish(CAM_SMALL, p, `Dokładne pokrycie przy ${sesjach(PROP.n)}: szara linia — przedział naiwny, pomarańczowa — Wilsona, przerywana — ${pc(LEVEL, 0)}. Pionowa linia: odsetek z suwaka.`);
  },
  readouts(s): Readout[] {
    const w = exactCoverage(PROP.n, s.p, 'wald', Z95);
    const wi = exactCoverage(PROP.n, s.p, 'wilson', Z95);
    return [
      { label: 'pokrycie: przedział naiwny', text: fmtPct(w, 1), value: w, strong: true },
      { label: 'pokrycie: przedział Wilsona', text: fmtPct(wi, 1), value: wi, strong: true },
      { label: `naiwny przy 0 awarii na ${fmtInt(PROP.n)}`, text: `${f2(ZERO_WALD.lo)} … ${f2(ZERO_WALD.hi)}%` },
      { label: `Wilson przy 0 awarii na ${fmtInt(PROP.n)}`, text: `${f2(ZERO_WILSON.lo)} … ${f2(ZERO_WILSON.hi)}%` },
    ];
  },
};

// ───────────────────────────── pułapka 3 ─────────────────────────────

/** Różnica stary − nowy na suwaku (ms), co 0,05. */
const T3_D: readonly number[] = Array.from({ length: 61 }, (_, i) => Math.round(i * 5) / 100);
const T3_FRAME: [number, number] = [16, 24];
const T3_DIFF: [number, number] = [-2, 5];

interface T3State {
  d: number;
}

export function trap3Numbers(d: number) {
  const old = meanIv(DIFF.newMean + d, DIFF.sd, DIFF.n, T_ONE);
  const nu = NEW_IV;
  const diff = diffIv(DIFF.newMean + d, DIFF.sd, DIFF.newMean, DIFF.sd, DIFF.n, T_DIFF);
  return { old, nu, diff, overlap: old.lo <= nu.hi + 1e-9, coversZero: diff.lo <= 1e-9 };
}

const trap3Demo: Demo<T3State> = {
  params: [{ id: 'd', label: 'Różnica średnich stary − nowy', kind: 'slider', default: 1.8, values: [...T3_D], format: (v) => `${fmtFixed(v, 2)} ms` }],
  init: (env) => {
    const v = Math.round(Number(env.params.d) * 100) / 100;
    return { d: T3_D.includes(v) ? v : 1.8 };
  },
  view(s): SceneSpec {
    const x = trap3Numbers(s.d);
    const p = newPic();
    const tag = 'pas-roznica';
    p.labels.push(
      { key: 'stan1', pos: [-11.4, 7.7, 0.2], text: `przedziały buildów: ${x.overlap ? 'nakładają się' : 'rozdzielne'}`, anchor: 'left', style: 'value', color: x.overlap ? 'ink' : 'orange', keepLit: true },
      { key: 'stan2', pos: [-11.4, 6.85, 0.2], text: `przedział różnicy: ${x.coversZero ? 'obejmuje 0' : 'nie obejmuje 0'}`, anchor: 'left', style: 'value', color: x.coversZero ? 'ink' : 'orange', keepLit: true },
    );
    band(p, 'wspolne', T3_FRAME, x.old.lo, x.nu.hi, 4.0, 5.3, tag);
    drawStripRow(p, T3_FRAME, { key: 'a', label: 'stary', iv: x.old, color: 'neutral', text: `${f2(x.old.lo)} … ${f2(x.old.hi)}`, info: `stary build: ${f2(x.old.est)} ± ${f2(x.old.half)} ms`, y: 5.0 }, tag);
    drawStripRow(p, T3_FRAME, { key: 'b', label: 'nowy', iv: x.nu, color: 'neutral', text: `${f2(x.nu.lo)} … ${f2(x.nu.hi)}`, info: `nowy build: ${f2(x.nu.est)} ± ${f2(x.nu.half)} ms`, y: 4.3 }, tag);
    p.axes.push(axis('os-czas', 3.4, STRIP_X, T3_FRAME, (v) => fmtInt(v), 8, 'czas klatki (ms)'));
    drawStripRow(p, T3_DIFF, { key: 'd', label: 'różnica', iv: x.diff, color: 'orange', text: `${f2(x.diff.lo)} … ${f2(x.diff.hi)}`, info: `różnica: ${f2(x.diff.est)} ± ${f2(x.diff.half)} ms`, y: 0.2 }, tag);
    vline(p, 'zero', T3_DIFF, 0, -0.6, 0.75, tag);
    p.axes.push(axis('os-roznica', -0.6, STRIP_X, T3_DIFF, (v) => fmtInt(v), 7, 'różnica stary − nowy (ms)'));
    return finish(CAM_SMALL, p, `Szare: osobne przedziały ${lvl95()} obu buildów (część wspólna w tle). Pomarańczowy: przedział różnicy; przerywana linia: zero.`);
  },
  formulas(s): LiveFormula[] {
    const x = trap3Numbers(s.d);
    return [
      { result: term('połowa osobnego przedziału (ms)', x.old.half, f2(x.old.half)), expr: [term(`mnożnik t (${fmtCount(DIFF.n - 1, 'stopień', 'stopnie', 'stopni')})`, T_ONE, f3(T_ONE)), '×', term('błąd jednej średniej', x.old.se, f2(x.old.se))] },
      { result: term('połowa przedziału różnicy (ms)', x.diff.half, f2(x.diff.half)), expr: [term(`mnożnik t (${fmtCount(2 * DIFF.n - 2, 'stopień', 'stopnie', 'stopni')})`, T_DIFF, f3(T_DIFF)), '×', term('błąd standardowy różnicy', x.diff.sed, f2(x.diff.sed))] },
      { result: term('dolny koniec różnicy (ms)', x.diff.lo, f2(x.diff.lo)), expr: [term('różnica', x.diff.est, f2(x.diff.est)), '−', term('połowa', x.diff.half, f2(x.diff.half))] },
    ];
  },
  readouts(s): Readout[] {
    const x = trap3Numbers(s.d);
    return [
      { label: 'osobne przedziały', text: x.overlap ? 'nakładają się' : 'rozdzielne', strong: true },
      { label: 'przedział różnicy', text: x.coversZero ? 'obejmuje 0' : 'nie obejmuje 0', strong: true },
    ];
  },
};

const lvl95 = (): string => `${fmtInt(LEVEL)}%`;

// ───────────────────────────── teksty ─────────────────────────────

/** Progi pułapki 3 (setne ms, liczone na liczbach z ekranu). */
export const T3_OVERLAP_MAX = T3_D.filter((d) => trap3Numbers(d).overlap).pop()!;
export const T3_ZERO_MAX = T3_D.filter((d) => trap3Numbers(d).coversZero).pop()!;

export const traps: Trap[] = [
  {
    id: 'jeden-dziewiecdziesiat-szesc',
    title: `${f2(Z95)} i po sprawie`,
    claim: `„Wzór z lekcji 6.5 działa, więc biorę ± ${f2(Z95)} × błąd standardowy także dla ${sesjiGen(10)}.”`,
    body: `Mnożnik ${f2(Z95)} zakłada, że błąd standardowy znamy dokładnie. Z małej próby go tylko szacujemy, a odchylenie z kilku sesji mocno się waha: gdy wyjdzie za małe, przedział jest za krótki i chybia. Przy ${sesjach(10)} pokrycie spada do ok. ${fmtPct(COVERAGE_Z[10], 1)}, przy ${sesjach(5)} do ok. ${fmtPct(COVERAGE_Z[5], 1)} (symulacja ${fmtInt(SIM_N)} prób na populacji Areny). Mnożnik z rozkładu t przy liczebność − 1 stopniach swobody (${f3(tOf(LEVEL, 4))} dla ${sesjiGen(5)}, ${f3(T_MEAN)} dla ${fmtInt(10)}) przywraca ok. ${fmtPct(COVERAGE_T[5], 1)} i ${fmtPct(COVERAGE_T[10], 1)}. Uwaga: rozkład t poprawia tylko niepewność odchylenia. Gdy dane mają długi ogon, średnie z małych prób nie są dzwonem (lekcja 6.3) i wtedy pomaga bootstrap (lekcja 6.8).`,
    watch: `Ustaw ${sesji(5)} i mnożnik ${f2(Z95)}, kliknij „${fmtInt(COUNT)} przedziałów” i policz grube odcinki z lampką. Potem przełącz na mnożnik t i powtórz.`,
    demo: trap1Demo,
    fix: { lessonId: '3.16', text: 'Rozkład t — skąd biorą się większe mnożniki' },
  },
  {
    id: 'wzor-odsetka',
    title: 'Wzór z lekcji 6.2 dla awarii',
    claim: `„Dla odsetka awarii wystarczy odsetek ± ${f2(Z95)} × pierwiastek z (odsetek × (1 − odsetek) / sesje).”`,
    body: `Ten wzór liczy błąd standardowy z samego wyniku, a przy rzadkich zdarzeniach wynik jest zawodny. Przy 0 awarii na ${fmtInt(PROP.n)} błąd wychodzi 0 i przedział ma zerową szerokość (od ${f2(ZERO_WALD.lo)} do ${f2(ZERO_WALD.hi)}%). Przy ${fmtInt(PROP.k)} na ${fmtInt(PROP.n)} schodzi poniżej zera. Pokrycie przy prawdziwym ${pc(100 * PROP.pTrue, 1)} to ${fmtPct(COV_WALD_STEP, 1)}, a nie ${fmtInt(LEVEL)}%; Wilson daje ${fmtPct(COV_WILSON_STEP, 1)}. Przy 0 awariach Wilson daje od ${f2(ZERO_WILSON.lo)} do ${f2(ZERO_WILSON.hi)}% — blisko reguły trzech z lekcji 5.10 (3 / ${fmtInt(PROP.n)} = ${pc((100 * 3) / PROP.n, 1)}). Piła na wykresie bierze się z tego, że liczba awarii jest całkowita: przy niektórych prawdziwych odsetkach jedna liczba awarii więcej albo mniej wypada akurat na granicę.`,
    watch: `Przesuwaj suwak od ${pc(T2_P[0], 0)} w dół i patrz, jak szara linia odpada od przerywanej, a pomarańczowa zostaje w jej pobliżu.`,
    demo: trap2Demo,
    fix: { lessonId: '5.10', text: 'Rzadkie zdarzenia i reguła trzech' },
  },
  {
    id: 'nakladanie',
    title: 'Nakładające się przedziały',
    claim: '„Przedziały obu buildów nakładają się na wykresie, więc różnicy nie ma.”',
    body: `Kusi, bo dwa wąsy zachodzące na siebie wyglądają jak „to samo”. Ale o różnicy mówi przedział różnicy. Jego błąd standardowy to pierwiastek z sumy kwadratów: ${f2(OLD_IV.se)} × ${f2(OLD_IV.se)} + ${f2(NEW_IV.se)} × ${f2(NEW_IV.se)}, pod pierwiastkiem — ok. ${f2(diffIv(DIFF.oldMean, DIFF.sd, DIFF.newMean, DIFF.sd, DIFF.n, T_DIFF).sed)} ms, mniej niż suma ${f2(OLD_IV.se)} + ${f2(NEW_IV.se)}. Błędy składają się jak boki trójkąta prostokątnego, a nie jak odcinki na prostej. Dlatego przy różnicach od ok. ${fmtFixed(T3_ZERO_MAX + 0.05, 2)} do ${fmtFixed(T3_OVERLAP_MAX, 2)} ms przedziały buildów jeszcze się nakładają, a przedział różnicy już nie obejmuje zera.`,
    watch: `Przesuwaj różnicę od ${fmtInt(T3_D[0])} do ${fmtInt(T3_D[T3_D.length - 1])} ms. Zapisz, przy jakiej wartości zmienia się każdy z dwóch napisów u góry.`,
    demo: trap3Demo,
    fix: { lessonId: '7.6', text: 'Test i przedział to to samo' },
  },
];
