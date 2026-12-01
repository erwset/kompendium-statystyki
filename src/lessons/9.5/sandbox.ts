/**
 * Piaskownica 9.5: cztery zestawy (17 sesji / Anscombe I–IV / lejek / współliniowość).
 * Ustawienia domyślne dają te same liczby co kroki (17 sesji bez usunięć; lejek: strumień STREAM_FUNNEL, siła 1, podział 80 / 20;
 * współliniowość: strumienie STREAM_COL i STREAM_BOOT, korelacja 0,98). Akcja „symulacje” liczy fałszywe alarmy lejka porcjami.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import {
  A_AT, ANSCOMBE, ANSCOMBE_LINES, BOOT_RUNS, COL_N, COL_R, FUNNEL_N, FUNNEL_SHARE, IDX_A, N17, STREAM_BOOT, STREAM_COL, STREAM_FUNNEL, STREAM_SIM, acceptedRemovals, bootstrapCoefficients, collFit,
  drawCollinear, drawFunnel, falseAlarms, fitOn, leverageOf, leverages, rangeOf, seTable, sessions17, type Boot, type CollData, type CollFit, type Data, type Fit, type SeTable,
} from './model';
import { baseSessions, cookText, leverageFormula, levText, pText, resText, sceneOf, seRatioFormula, sesjaName, sesji, slopeText, vifFormula } from './scene';

export const SIM_RUNS = 1000, SIM_BATCHES = 10;
export interface SimState {
  runs: number;
  ordinary: number;
  hc3: number;
}
type Sets =
  | { kind: 'sesje'; d: Data; used: number[]; ignored: number[]; fit: Fit; full: Fit; sel: number; withSel: Fit | null; without: Fit | null }
  | { kind: 'anscombe'; set: number }
  | { kind: 'lejek'; d: Data; fit: Fit; se: SeTable; strength: number; hc3: boolean }
  | { kind: 'wspol'; c: CollData; fit: CollFit; boots: Boot[] };
export type SandboxState = Sets & { sims: SimState | null };

const SETS = ['I', 'II', 'III', 'IV'];
const finite = (v: number, text: (x: number) => string): string => (Number.isFinite(v) ? text(v) : 'nie do policzenia');

export function sandboxState(env: Env): SandboxState {
  const p = env.params, zestaw = String(p.zestaw);
  if (zestaw === 'anscombe') return { kind: 'anscombe', set: Math.max(0, SETS.indexOf(String(p.zbior))), sims: null };
  if (zestaw === 'lejek') {
    const strength = Number(p.sila), d = drawFunnel(env.rng(STREAM_FUNNEL), strength, p.rowny === true ? 0.5 : FUNNEL_SHARE);
    return { kind: 'lejek', d, fit: fitOn(d), se: seTable(d), strength, hc3: p.blad === 'hc3', sims: null };
  }
  if (zestaw === 'wspol') {
    const c = drawCollinear(env.rng(STREAM_COL), Number(p.korelacja));
    return { kind: 'wspol', c, fit: collFit(c), boots: bootstrapCoefficients(c, env.rng(STREAM_BOOT)), sims: null };
  }
  const d = sessions17([Number(p.ax), Number(p.ay)]);
  const { used, ignored } = acceptedRemovals(d, d.x.map((_, i) => i).filter((i) => p[`u${i}`] === true));
  const sel = Math.round(Number(p.sesja)) - 1, base = used.filter((j) => j !== sel);
  let withSel: Fit | null = null, without: Fit | null = null;
  try {
    withSel = fitOn(d, base);
  } catch {
    withSel = null;
  }
  if (acceptedRemovals(d, [...base, sel]).used.includes(sel)) without = fitOn(d, [...base, sel]);
  return { kind: 'sesje', d, used, ignored, fit: fitOn(d, used), full: fitOn(d), sel, withSel, without, sims: null };
}

const sesjaParams = Array.from({ length: N17 }, (_, i) => ({ id: `u${i}`, label: `usuń sesję ${sesjaName(i)}`, kind: 'toggle' as const, default: false }));

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zestaw', label: 'Dane', kind: 'choice', default: 'sesje', options: [
      { value: 'sesje', label: sesji(N17) }, { value: 'anscombe', label: 'czwórka Anscombe’a' }, { value: 'lejek', label: `lejek (${fmtCount(FUNNEL_N, 'sesja', 'sesje', 'sesji')})` }, { value: 'wspol', label: `współliniowość (${fmtCount(COL_N, 'sesja', 'sesje', 'sesji')})` },
    ] },
    { id: 'zbior', label: 'Zbiór Anscombe’a (odczyty)', kind: 'choice', default: 'I', options: SETS.map((v) => ({ value: v, label: v })) },
    { id: 'ax', label: 'Sesja A: obiekty (setki)', kind: 'slider', default: 16, min: 3, max: 20, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'ay', label: 'Sesja A: czas klatki', kind: 'slider', default: 33, min: 15, max: 40, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'sesja', label: 'Wybrana sesja (odczyty, obwódka)', kind: 'slider', default: N17 - 1, min: 1, max: N17, step: 1, format: (v) => sesjaName(Math.round(v) - 1) },
    ...sesjaParams,
    { id: 'sila', label: 'Siła lejka', kind: 'slider', default: 1, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'rowny', label: 'równy podział obiektów (lejek)', kind: 'toggle', default: false },
    { id: 'blad', label: 'Błąd standardowy (lejek)', kind: 'choice', default: 'zwykly', options: [{ value: 'zwykly', label: 'zwykły' }, { value: 'hc3', label: 'odporny HC3' }] },
    { id: 'korelacja', label: 'Korelacja kolumn (współliniowość)', kind: 'slider', default: COL_R, min: 0, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
  ],
  init: sandboxState,
  view: (s) => {
    if (s.kind === 'anscombe') return sceneOf({ kind: 'mozaika', pick: true, caption: 'Cztery zbiory o tej samej prostej. Odczyty dotyczą zbioru wybranego w polu „Zbiór Anscombe’a”.' });
    if (s.kind === 'lejek') return sceneOf({ ...baseSessions('lejek', s.d, s.fit, 'Dolny panel: reszty. Przerywane linie to prawdziwy rozrzut ×2 (tylko w symulacji).'), resid: 1, wedge: s.strength });
    if (s.kind === 'wspol') return sceneOf({ kind: 'wspol', c: s.c, fit: s.fit, boots: s.boots, shown: BOOT_RUNS, caption: 'Dolny wykres: współczynniki z dwudziestu prób bootstrapu.' });
    const ghost = s.used.length > 0 ? { fit: s.full, label: 'prosta ze wszystkimi sesjami' } : null;
    return sceneOf({ ...baseSessions('sesje', s.d, s.fit, 'Szare kulki są usunięte z modelu. Obwódka: wybrana sesja.'), removed: s.used, ghost, names: 'dzwignia', ring: s.sel, resid: 1 });
  },
  formulas: (s): LiveFormula[] => {
    if (s.kind === 'lejek') return [seRatioFormula(s.se)];
    if (s.kind === 'wspol') return [vifFormula(s.fit.corr)];
    if (s.kind !== 'sesje' || !s.withSel) return [];
    return [leverageFormula(sesjaName(s.sel), s.d.x[s.sel], s.withSel.keep.map((i) => s.d.x[i]))];
  },
  readouts: (s): Readout[] => {
    if (s.kind === 'anscombe') {
      const q = ANSCOMBE[s.set], l = ANSCOMBE_LINES[s.set], h = leverages(q.x), eMax = Math.max(...l.residuals.map(Math.abs));
      return [
        { label: `zbiór ${SETS[s.set]}: nachylenie`, text: fmtFixed(l.slope, 2), value: l.slope, tag: 'model', strong: true },
        { label: 'przesunięcie (ms)', text: fmtFixed(l.intercept, 1), value: l.intercept, tag: 'model' },
        { label: 'R²', text: fmtFixed(l.r2, 2), value: l.r2 },
        { label: 'największa reszta (ms)', text: resText(eMax), value: eMax, tag: 'reszta' },
        { label: 'największa dźwignia', text: levText(Math.max(...h)), value: Math.max(...h), tag: 'dzwignia', strong: true },
      ];
    }
    if (s.kind === 'lejek') {
      const t = s.se, p = s.hc3 ? t.pHc3 : t.pOrdinary;
      const out: Readout[] = [
        { label: 'nachylenie (prawda: 0)', text: slopeText(t.slope), value: t.slope, tag: 'model' },
        { label: 'zwykły błąd standardowy', text: fmtFixed(t.seOrdinary, 3), value: t.seOrdinary, tag: 'zwykly' },
        { label: 'błąd odporny HC3', text: fmtFixed(t.seHc3, 3), value: t.seHc3, tag: 'odporny' },
        { label: s.hc3 ? 'p z błędem odpornym' : 'p ze zwykłym błędem', text: pText(p), value: p, strong: true },
        { label: 'przy p < 0,05', text: p < 0.05 ? 'istotne' : 'nieistotne', value: p < 0.05 ? 1 : 0 },
      ];
      if (s.sims) {
        const note = `ok. (z ${fmtCount(s.sims.runs, 'symulacji', 'symulacji', 'symulacji')})`;
        out.push(
          { label: 'fałszywe alarmy: zwykły błąd', text: `${fmtPct(s.sims.ordinary / s.sims.runs)} ${note}`, value: s.sims.ordinary / s.sims.runs, strong: true },
          { label: 'fałszywe alarmy: błąd HC3', text: `${fmtPct(s.sims.hc3 / s.sims.runs)} ${note}`, value: s.sims.hc3 / s.sims.runs, strong: true },
        );
      }
      return out;
    }
    if (s.kind === 'wspol') {
      const f = s.fit, r1 = rangeOf(s.boots.map((b) => b.b1)), rs = rangeOf(s.boots.map((b) => b.b1 + b.b2));
      return [
        { label: 'korelacja kolumn', text: fmtFixed(f.corr, 2), value: f.corr },
        { label: 'czynnik inflacji', text: fmtFixed(f.vif, 1), value: f.vif, tag: 'vif', strong: true },
        { label: 'współczynnik przy obiektach', text: `${fmtFixed(f.b1, 2)} ± ${fmtFixed(f.se1, 2)}`, value: f.b1 },
        { label: 'współczynnik przy trójkątach', text: `${fmtFixed(f.b2, 2)} ± ${fmtFixed(f.se2, 2)}`, value: f.b2 },
        { label: 'błąd przy obiektach bez współliniowości', text: fmtFixed(f.se1Independent, 2), value: f.se1Independent },
        { label: 'p: obiekty / trójkąty', text: `${pText(f.p1)} / ${pText(f.p2)}`, value: f.p1 },
        { label: 'R² modelu', text: fmtFixed(f.r2, 2), value: f.r2 },
        { label: 'bootstrap: zakres przy obiektach', text: `${fmtFixed(r1[0], 2)} do ${fmtFixed(r1[1], 2)}`, value: r1[1] - r1[0] },
        { label: 'bootstrap: zakres sumy obu', text: `${fmtFixed(rs[0], 2)} do ${fmtFixed(rs[1], 2)}`, value: rs[1] - rs[0] },
      ];
    }
    const name = sesjaName(s.sel), w = s.withSel, i = w ? w.keep.indexOf(s.sel) : -1;
    const lev = leverageOf(s.d.x[s.sel], (w ?? s.fit).keep.map((j) => s.d.x[j]));
    const out: Readout[] = [
      { label: 'nachylenie', text: slopeText(s.fit.slope), value: s.fit.slope, tag: 'model', strong: true },
      { label: 'błąd standardowy', text: fmtFixed(s.fit.se, 3), value: s.fit.se },
      { label: 'wartość p', text: pText(s.fit.p), value: s.fit.p, strong: true },
      { label: 'R²', text: fmtFixed(s.fit.r2, 2), value: s.fit.r2 },
      { label: `dźwignia sesji ${name}`, text: levText(lev), value: lev, tag: 'dzwignia' },
      { label: `reszta sesji ${name} (ms)`, text: w && i >= 0 ? finite(w.residuals[i], resText) : 'nie do policzenia', value: w && i >= 0 ? w.residuals[i] : 0, tag: 'reszta' },
      { label: `odległość Cooka sesji ${name}`, text: w && i >= 0 ? finite(w.cook[i], cookText) : 'nie do policzenia', value: w && i >= 0 ? w.cook[i] : 0, tag: 'wplyw' },
      { label: `nachylenie bez sesji ${name}`, text: s.without ? slopeText(s.without.slope) : 'nie do policzenia (zostałoby za mało sesji)', value: s.without ? s.without.slope : 0 },
    ];
    if (s.without) out.push({ label: `p bez sesji ${name}`, text: pText(s.without.p), value: s.without.p });
    if (s.used.includes(s.sel)) out.push({ label: 'uwaga', text: `sesja ${name} jest usunięta; odczyty o niej liczą model z nią` });
    if (s.ignored.length > 0) out.push({ label: 'nie usunięto', text: `${fmtCount(s.ignored.length, 'sesji', 'sesji', 'sesji')}: musi zostać co najmniej cztery sesje i dwa różne x` });
    return out;
  },
  actions: [{
    id: 'symulacje', label: `${fmtInt(SIM_RUNS)} symulacji lejka`,
    run: function* (s, env) {
      const rng = env.rng(STREAM_SIM), strength = Number(env.params.sila), sh = env.params.rowny === true ? 0.5 : FUNNEL_SHARE;
      let acc: SimState = { runs: 0, ordinary: 0, hc3: 0 };
      for (let b = 0; b < SIM_BATCHES; b++) {
        const r = falseAlarms(rng, SIM_RUNS / SIM_BATCHES, strength, sh);
        acc = { runs: acc.runs + SIM_RUNS / SIM_BATCHES, ordinary: acc.ordinary + r.ordinary, hc3: acc.hc3 + r.hc3 };
        yield { ...s, sims: acc };
      }
      return { ...s, sims: acc };
    },
    progress: (s) => (s.sims ? s.sims.runs / SIM_RUNS : 0),
  }],
  intro: `Wybierz dane. Przy ${fmtInt(N17)} sesjach wyłączaj sesje przełącznikami „usuń” i przestawiaj sesję A suwakami; sesja ${sesjaName(IDX_A)} ma domyślnie dźwignię ${levText(leverageOf(A_AT[0], sessions17().x))}. Przy lejku zmieniaj siłę lejka i rodzaj błędu, a przycisk liczy fałszywe alarmy obu błędów. Przy współliniowości przesuwaj korelację kolumn i patrz na czynnik inflacji.`,
};
