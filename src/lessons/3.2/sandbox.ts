/**
 * Lekcja 3.2 — piaskownica: n (1–100), p, liczba dni (10–2000, skala logarytmiczna), próg „co najmniej k",
 * przełącznik „sesje w paczkach po 4 od jednego użytkownika" (jeden wynik na paczkę — skrajna zależność),
 * widok z przodu / z góry. Te same liczby z generatora co w krokach (strumień STREAM_DAYS): przy ustawieniach
 * domyślnych deska jest identyczna z deską kroków.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import {
  DAYS,
  K_ALARM,
  N0,
  N_SLIDER,
  P0,
  PACK,
  P_SLIDER,
  SB_DAY_VALUES,
  STREAM_DAYS,
  atLeast,
  binTotals,
  dataStats,
  dayCounts,
  drawSessions,
  pmf,
  stackIndex,
  theoryMean,
  theoryModes,
  theorySd,
} from './model';
import { awariami, awariiD, boardScene, dni, stackUnit, term, type ViewMode } from './scene';

export interface SandboxState {
  n: number;
  p: number;
  days: number;
  k: number;
  pack: boolean;
  view: ViewMode;
  /** Liczba sukcesów w kolejnych dniach. */
  counts: number[];
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const tailCount = (s: SandboxState): number => s.counts.filter((c) => c >= s.k).length;

function view(s: SandboxState) {
  const maxStack = Math.max(...binTotals(s.counts, s.n));
  const unit = stackUnit(maxStack, s.days * pmf(theoryModes(s.n, s.p)[0], s.n, s.p));
  return boardScene({
    n: s.n,
    p: s.p,
    counts: s.counts,
    stack: stackIndex(s.counts),
    shown: s.days,
    unit,
    top: s.view === 'gora' ? 1 : 0,
    pegs: s.n === N0,
    outlineDays: s.days,
    orangeFrom: s.k,
    title: `n = ${fmtInt(s.n)}, p = ${fmtNum(s.p)}, ${dni(s.days)}${s.pack ? `, paczki po ${fmtInt(PACK)}` : ''}`,
    caption: `Kulki: dni z maszyny. Obrys: wzór dwumianowy dla n = ${fmtInt(s.n)}, p = ${fmtNum(s.p)}. Pomarańczowe: dni z co najmniej ${awariami(s.k)}.`,
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji w dniu n', kind: 'slider', default: N0, min: N_SLIDER.min, max: N_SLIDER.max, step: N_SLIDER.step, format: fmtInt },
    { id: 'p', label: 'Szansa awarii p', kind: 'slider', default: P0, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) },
    { id: 'dni', label: 'Liczba dni', kind: 'slider', default: DAYS, values: SB_DAY_VALUES, scale: 'log', format: fmtInt },
    { id: 'k', label: 'Próg „co najmniej k”', kind: 'slider', default: K_ALARM, min: 0, max: N_SLIDER.max, step: 1, format: fmtInt },
    { id: 'paczki', label: `Sesje w paczkach po ${fmtInt(PACK)} od jednego użytkownika`, kind: 'toggle', default: false },
    {
      id: 'widok',
      label: 'Widok deski',
      kind: 'choice',
      default: 'przod',
      options: [
        { value: 'przod', label: 'z przodu' },
        { value: 'gora', label: 'z góry' },
      ],
    },
  ],
  intro: `Deska z kroków: ustawiasz n, p, liczbę dni i próg. Sprawdź trzy rzeczy: czy średnia i odchylenie z danych trzymają się wzorów n × p i pierwiastek z (n × p × (1 − p)); jak przy p = ${fmtNum(0.5)} wyrównuje się kształt; co się dzieje z rozrzutem, gdy sesje przychodzą w paczkach po ${fmtInt(PACK)} od jednego użytkownika (cała paczka ma jeden wynik, więc sesje przestają być niezależne).`,
  init(env) {
    const n = Math.round(Math.min(N_SLIDER.max, Math.max(N_SLIDER.min, num(env.params.n, N0))));
    const p = Math.round(Math.min(1, Math.max(0, num(env.params.p, P0))) * 100) / 100;
    const days = Math.round(num(env.params.dni, DAYS));
    const k = Math.round(Math.min(n, Math.max(0, num(env.params.k, K_ALARM))));
    const pack = env.params.paczki === true;
    const counts = dayCounts(drawSessions(env, days, n, p, STREAM_DAYS, pack ? { pack: PACK } : {}), n);
    return { n, p, days, k, pack, view: env.params.widok === 'gora' ? 'gora' : 'przod', counts };
  },
  view,
  readouts(s): Readout[] {
    const st = dataStats(s.counts);
    const x = tailCount(s);
    const theory = atLeast(s.k, s.n, s.p);
    return [
      { label: 'średnia z danych', text: fmtFixed(st.mean, 2), value: st.mean, tag: 'kulki', strong: true },
      { label: 'średnia ze wzoru: n × p', text: fmtFixed(theoryMean(s.n, s.p), 2), value: theoryMean(s.n, s.p), tag: 'wzor' },
      { label: 'odchylenie z danych', text: fmtFixed(st.sd, 2), value: st.sd, tag: 'kulki', strong: true },
      { label: 'odchylenie ze wzoru: pierwiastek z (n × p × (1 − p))', text: fmtFixed(theorySd(s.n, s.p), 2), value: theorySd(s.n, s.p), tag: 'wzor' },
      { label: `dni z co najmniej ${awariami(s.k)} w danych`, text: `${fmtInt(x)} z ${fmtInt(s.days)} (${fmtPct(x / s.days, 1)})`, tag: 'ogon', strong: true },
      { label: `szansa co najmniej ${awariiD(s.k)} ze wzoru`, text: fmtPct(theory, 1), value: theory, tag: 'ogon' },
    ];
  },
  formulas(s): LiveFormula[] {
    const x = tailCount(s);
    const theory = Math.round(atLeast(s.k, s.n, s.p) * 1e4) / 1e4;
    return [
      { result: term('odsetek dni powyżej progu w danych', x / s.days, fmtFixed(x / s.days, 3), 'ogon'), expr: [term(`dni z co najmniej ${awariami(s.k)}`, x, fmtInt(x), 'ogon'), '/', term('liczba dni', s.days, fmtInt(s.days))] },
      {
        result: term('oczekiwana liczba takich dni', s.days * theory, fmtFixed(s.days * theory, 1), 'ogon'),
        expr: [term('liczba dni', s.days, fmtInt(s.days)), '×', term(`szansa co najmniej ${awariiD(s.k)}`, theory, fmtFixed(theory, 4), 'ogon')],
        ...(s.pack ? { note: `Paczki po ${fmtInt(PACK)}: każda paczka (sesje jednego użytkownika) ma wspólny wynik, więc wzór dwumianowy przestaje pasować.` } : {}),
      },
    ];
  },
};
