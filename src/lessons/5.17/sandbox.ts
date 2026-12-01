import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  FLOOR_AMP, RHYTHM_RANGE, SHARE, SD_WEST, METHOD_STREAM, N_PROBES, N_RHYTHM, N_VALUES, REPS, REPS_POISSON, STREAM_BASE, TARGETS, WAVE_X, WAVE_Z, estimate, histCounts,
  isStratified, neymanEast, placeProbes, plan, repsOf, runSet, seRandom, seStrata, spreadOf, targetValue, truthOf,
  type FieldCfg, type Method, type Plan, type Target,
} from './model';
import { DIGITS_MS, DIGITS_SE, arenaScene } from './scene';

export const RHYTHM_LABEL = `siatka co ${fmtNum(WAVE_X)} × ${fmtNum(WAVE_Z)} m`;
export const SANDBOX_METHODS: Array<{ value: Method; label: string }> = [
  { value: 'losowo', label: 'losowo' },
  { value: 'rytm', label: RHYTHM_LABEL },
  { value: 'drganie', label: 'warstwowo z drganiem' },
  { value: 'poisson', label: 'dysk Poissona' },
  { value: 'halton', label: 'ciąg Haltona' },
  { value: 'warstwy', label: 'dwie połowy (warstwy)' },
];
const TARGET_OPTS: Array<{ value: Target; label: string }> = [
  { value: 'objetosc', label: 'po objętości' }, { value: 'podloga', label: 'na podłodze' },
  { value: 'glowa', label: 'na wysokości głowy' }, { value: 'trasy', label: 'wzdłuż tras graczy' },
];

export interface SandboxState { plan: Plan; cfg: FieldCfg; target: Target; probes: Vec3[]; first: number; estimates: number[]; done: number }

export function cfgOf(env: Env): FieldCfg {
  const sdE = Number(env.params.sdE ?? 6), L = Number(env.params.fala ?? WAVE_X);
  return { ampE: Math.sqrt(Math.max(0, sdE * sdE - (FLOOR_AMP * FLOOR_AMP) / 3)), waveX: L, waveZ: (L * WAVE_Z) / WAVE_X };
}
export function planOf(env: Env): Plan {
  const m = SANDBOX_METHODS.some((o) => o.value === env.params.metoda) ? (env.params.metoda as Method) : 'losowo';
  const n = m === 'rytm' ? N_RHYTHM : Number(env.params.n ?? N_PROBES);
  const nEast = Math.min(n - 1, Math.max(1, Math.round((n * Number(env.params.udzial ?? 50)) / 100)));
  return plan(m, { n, nEast, shift: Number(env.params.przes ?? 0) });
}
const CHUNK = 100;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'metoda', label: 'Rozmieszczenie', kind: 'choice', default: 'losowo', options: SANDBOX_METHODS },
    { id: 'n', label: 'Liczba sond', kind: 'slider', default: N_PROBES, values: N_VALUES, format: (v) => fmtInt(v), help: `${RHYTHM_LABEL[0].toUpperCase()}${RHYTHM_LABEL.slice(1)} ma zawsze ${fmtCount(N_RHYTHM, 'sondę', 'sondy', 'sond')}.` },
    { id: 'udzial', label: 'Sond we wschodniej połowie (przy warstwach)', kind: 'slider', default: 50, min: 5, max: 95, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'sdE', label: 'Odchylenie pola na wschodzie', kind: 'slider', default: 6, min: 1, max: 10, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms`, help: `Dokładnie takie przy fali ${fmtNum(WAVE_X)} m; przy innej fali prawdziwe odchylenie pokazuje odczyt.` },
    { id: 'fala', label: 'Długość fali pola', kind: 'slider', default: WAVE_X, min: 0.5, max: 4, step: 0.25, format: (v) => `${fmtFixed(v, 2)} m` },
    { id: 'przes', label: 'Przesunięcie siatki (część kroku)', kind: 'slider', default: 0, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'czego', label: 'Średnia czego', kind: 'choice', default: 'objetosc', options: TARGET_OPTS },
  ],
  init: (env) => {
    const p = planOf(env), cfg = cfgOf(env), r = runSet(env, p, 1, cfg);
    const target = TARGETS.includes(env.params.czego as Target) ? (env.params.czego as Target) : 'objetosc';
    return { plan: p, cfg, target, probes: r.first, first: r.estimates[0], estimates: [], done: 0 };
  },
  view: (s) => {
    const t = truthOf(s.cfg), h = histCounts(s.estimates), tv = targetValue(t, s.target);
    const note = s.estimates.length === 0 ? `kliknij „${fmtInt(REPS)} powtórzeń”`
      : `${fmtCount(s.estimates.length, 'powtórzenie', 'powtórzenia', 'powtórzeń')}: rozrzut ${fmtFixed(spreadOf(s.estimates), DIGITS_SE)} ms${h.clipped > 0 ? ` (${fmtInt(h.clipped)} poza osią)` : ''}`;
    return arenaScene({
      probes: s.probes, field: s.cfg, plane: isStratified(s.plan.method),
      hist: { counts: s.estimates.length === 0 ? new Array<number>(h.counts.length).fill(0) : h.counts, truth: tv, truthLabel: `prawda ${TARGET_OPTS.find((o) => o.value === s.target)!.label}: ${fmtFixed(tv, DIGITS_MS)} ms`, note },
      caption: `${fmtCount(s.probes.length, 'sonda', 'sondy', 'sond')}; słupki: oszacowania z powtórzeń przebiegu.`,
    });
  },
  readouts: (s) => {
    const t = truthOf(s.cfg), tv = targetValue(t, s.target), p = s.plan;
    const out: Readout[] = [
      { label: 'oszacowanie z tego przebiegu', text: `${fmtFixed(s.first, DIGITS_MS)} ms`, value: s.first, tag: 'oszacowania' },
      { label: 'prawda (pytanie z przełącznika)', text: `${fmtFixed(tv, DIGITS_MS)} ms`, value: tv, tag: 'prawda', strong: true },
      { label: 'odchylenie pola: zachód / wschód', text: `${fmtFixed(t.west.sd, 2)} / ${fmtFixed(t.east.sd, 2)} ms` },
    ];
    if (s.estimates.length > 0) {
      const m = mean(s.estimates);
      out.push({ label: 'przesunięcie (średnia powtórzeń − prawda)', text: `${fmtSigned(m - tv, 2)} ms`, value: m - tv });
      out.push({ label: `rozrzut z ${fmtInt(s.estimates.length)} powtórzeń`, text: `${fmtFixed(spreadOf(s.estimates), DIGITS_SE)} ms`, value: spreadOf(s.estimates), tag: 'oszacowania' });
    } else out.push({ label: 'przesunięcie i rozrzut', text: 'po powtórzeniach' });
    if (p.method === 'losowo') out.push({ label: 'błąd ze wzoru (odchylenie pola / √liczba sond)', text: `${fmtFixed(seRandom(t.sdAll, p.n), 3)} ms` });
    else if (p.method === 'warstwy') {
      const opt = (100 * neymanEast(t.west.sd, t.east.sd, 1));
      out.push({ label: `błąd ze wzoru (${fmtInt(p.n - p.nEast)} / ${fmtInt(p.nEast)} sond)`, text: `${fmtFixed(seStrata(t.west.sd, t.east.sd, p.n - p.nEast, p.nEast), 3)} ms` });
      out.push({ label: 'przydział optymalny: wschód', text: `${fmtNum(opt, 1)}% sond` });
    } else out.push({ label: 'błąd ze wzoru', text: NO_VALUE });
    if (p.method === 'poisson' && s.probes.length < p.n) out.push({ label: 'dysk Poissona', text: `zmieściło się ${fmtInt(s.probes.length)} z ${fmtInt(p.n)} sond` });
    return out;
  },
  actions: [{
    id: 'powtorzenia', label: `${fmtInt(REPS)} powtórzeń (dysk Poissona: ${fmtInt(REPS_POISSON)})`,
    *run(s, env) {
      const reps = repsOf(s.plan.method), rng = env.rng(STREAM_BASE + METHOD_STREAM[s.plan.method]);
      const est: number[] = [];
      while (est.length < reps) {
        for (let k = 0; k < CHUNK && est.length < reps; k++) est.push(estimate(placeProbes(s.plan, rng), isStratified(s.plan.method), s.cfg));
        if (est.length < reps) yield { ...s, estimates: est.slice(), done: est.length / reps };
      }
      return { ...s, estimates: est, done: 1 };
    },
    progress: (s) => s.done,
  }],
  intro: `Wybierz rozmieszczenie i kliknij „${fmtInt(REPS)} powtórzeń”. Do sprawdzenia: (1) „${RHYTHM_LABEL}” przy długości fali ${fmtNum(WAVE_X)} m — przesuwaj siatkę suwakiem przesunięcia, wynik chodzi od ${fmtFixed(RHYTHM_RANGE[0], DIGITS_MS)} do ${fmtFixed(RHYTHM_RANGE[1], DIGITS_MS)} ms; (2) „dwie połowy” przy odchyleniu wschodu ${fmtFixed(SD_WEST, 1)} ms (tyle co zachód) — przydział optymalny to ${fmtInt(100 * SHARE)}% sond na wschodzie. Ziarno zmienisz polem „Ziarno” pod sceną.`,
};
