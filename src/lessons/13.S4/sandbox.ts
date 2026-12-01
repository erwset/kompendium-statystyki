/** Lekcja 13.S4 — piaskownica: świat (efekt samouczka i ferii, reklamy, liczba graczy) i sposób liczenia (dzień eksportu, horyzont). */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, LiveFormula, ParamDef, Readout } from '../../engine/types';
import { EXPORT_DAY, HOLIDAY, HORIZON, R_INF_RATIO, TAU, TUTORIAL, configOf, factsOf, type Config } from './model';
import { curveActors, pct1, scene, sgn1, tileActors, weeklyActors } from './scene';

export const SANDBOX_PARAMS: ParamDef[] = [
  { id: 'tutorial', label: 'Efekt samouczka (punkty procentowe D7)', kind: 'slider', default: TUTORIAL, min: -4, max: 10, step: 0.5, format: (v) => fmtSigned(v, 1) },
  { id: 'holiday', label: 'Efekt ferii (punkty procentowe D7)', kind: 'slider', default: HOLIDAY, min: -3, max: 5, step: 0.5, format: (v) => fmtSigned(v, 1) },
  { id: 'exportDay', label: 'Dzień eksportu', kind: 'slider', default: EXPORT_DAY, min: 7, max: 56, step: 7, format: (v) => `dzień ${fmtInt(v)}` },
  { id: 'horizon', label: 'Horyzont retencji (dni)', kind: 'slider', default: HORIZON, values: [1, 7, 14], format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
  { id: 'holidayPcOnly', label: 'Ferie tylko na PC', kind: 'toggle', default: false },
  { id: 'ads', label: 'Reklamy na PC po wdrożeniu', kind: 'toggle', default: false },
  { id: 'volume', label: 'Liczba graczy tygodniowo', kind: 'slider', default: 1, values: [0.25, 0.5, 1, 1.5, 2], format: (v) => `× ${fmtNum(v)}` },
];
interface S { seed: number; c: Config }
/** Prawdziwy efekt samouczka na D(horyzont): efekt na D7 × 1,4 × (1 − e^(−horyzont / TAU)); przy horyzoncie 7 równy efektowi na D7. */
export const truthAt = (tutorialD7: number, horizon: number): number => tutorialD7 * R_INF_RATIO * (1 - Math.exp(-horizon / TAU));

export const sandbox: Demo<S> = {
  params: SANDBOX_PARAMS,
  init: (env) => ({ seed: env.seed, c: configOf(env.params) }),
  view: (s, env) => {
    const f = factsOf(s.c, env), cl = f.cells;
    const rows = cl ? [{ name: 'PC' as const, b: cl.pc.b.pct, a: cl.pc.a.pct }, { name: 'VR' as const, b: cl.vr.b.pct, a: cl.vr.a.pct }] : [];
    return scene([
      ...weeklyActors(f, { metric: 'd7', vr: true, cf: 1, gaps: false }),
      ...curveActors(f, s.c.horizon),
      ...tileActors({ rows, did: f.did }),
    ], cl ? `Klocki: D${s.c.horizon} na kohortach z pełnym horyzontem obserwacji. Przerywana linia: PC bez samouczka.` : `Brak dojrzałych kohort „po”: przy eksporcie z dnia ${fmtInt(s.c.exportDay)} żaden pełny tydzień po wdrożeniu nie ma ${fmtInt(s.c.horizon)} dni obserwacji.`);
  },
  formulas: (s, env): LiveFormula[] => {
    const d = factsOf(s.c, env).did;
    if (!d) return [];
    const t = (label: string, v: number, tag?: string) => ({ label, value: v, text: fmtFixed(v, 1), tag });
    return [{ result: t('różnica w różnicach', d.did, 'wynik'), expr: ['(', t(`D${s.c.horizon} PC po`, d.ta.pct, 'po'), '−', t(`D${s.c.horizon} PC przed`, d.tb.pct, 'przed'), ')', '−', '(', t(`D${s.c.horizon} VR po`, d.ca.pct, 'vr'), '−', t(`D${s.c.horizon} VR przed`, d.cb.pct, 'vr'), ')'] }];
  },
  readouts: (s, env): Readout[] => {
    const f = factsOf(s.c, env), H = s.c.horizon, arrow = (b: number | null, a: number | null): string => (b === null || a === null ? 'brak danych' : `${pct1(b)} → ${pct1(a)}`);
    const out: Readout[] = [
      { label: '„wrócił do dziś”, PC przed → po', text: arrow(f.today.pc.b.pct, f.today.pc.a.n ? f.today.pc.a.pct : null) },
      { label: '„wrócił do dziś”, VR przed → po', text: arrow(f.today.vr.b.pct, f.today.vr.a.n ? f.today.vr.a.pct : null) },
      { label: `D${H} dojrzałe kohorty, PC`, text: f.cells ? arrow(f.cells.pc.b.pct, f.cells.pc.a.pct) : 'brak dojrzałych kohort po' },
      { label: `D${H} dojrzałe kohorty, VR`, text: f.cells ? arrow(f.cells.vr.b.pct, f.cells.vr.a.pct) : 'brak dojrzałych kohort po' },
      { label: `Kaplan–Meier w dniu ${fmtInt(H)}, PC`, text: arrow(f.km.pc.b, f.km.pc.a) },
      { label: 'różnica w różnicach (95%)', text: f.did ? `${sgn1(f.did.did)} ± ${fmtFixed(f.did.half, 1)}` : 'brak danych', strong: true, tag: 'wynik' },
      { label: 'weterani PC kontra VR (placebo)', text: f.vet ? `${sgn1(f.vet.did)} ± ${fmtFixed(f.vet.half, 1)}` : 'brak danych' },
      { label: 'udział z reklam na PC', text: arrow(f.adShare.b, f.adShare.a) },
      { label: `prawda: efekt samouczka na D${H} (punkty procentowe)`, text: sgn1(truthAt(s.c.tutorial, H)), value: truthAt(s.c.tutorial, H) },
    ];
    return out;
  },
  intro: 'Suwaki zmieniają świat (efekt samouczka i ferii, reklamy, liczba graczy) i sposób liczenia (dzień eksportu, horyzont). Porównaj „różnicę w różnicach” z prawdą. Włącz „Ferie tylko na PC”: wynik rośnie o efekt ferii, a weterani to wychwytują. Włącz „Reklamy na PC po wdrożeniu”: wynik spada, a udział z reklam rośnie. Zmień ziarno polem „Ziarno” pod sceną.',
};
