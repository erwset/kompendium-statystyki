/** Lekcja 13.S3 — piaskownica: build 1.7 z suwakami (Hol → Taras, pobyt, liczba sesji), tester, drzwi Galeria–Taras, widok mapy, tasowanie sesji. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { GAL, HOL, HOL_TARAS_AFTER, N_PERIOD, SHUFFLES, STREAM_PERM, TAR, TARAS_MEAN_AFTER, Z, clean, compare, drawData, memo, permuteSessions } from './model';
import { NAMES, forestActors, legend, pct1, planActors, pts, scene, sec1, type MapMode } from './scene';

/** Stan: same ustawienia (dane i liczby z pamięci podręcznej) i to, czy kliknięto tasowanie. */
export interface SandboxState { seed: number; n: number; holTaras: number; tarasMean: number; tester: boolean; doors: boolean; shuffled: boolean }
type Key = Omit<SandboxState, 'shuffled'>;
const keyOf = (s: SandboxState): Key => ({ seed: s.seed, n: s.n, holTaras: s.holTaras, tarasMean: s.tarasMean, tester: s.tester, doors: s.doors });
const caseOf = memo((k: Key) => {
  const env = makeEnv(k.seed, {}), data = drawData(env, k.n, k.holTaras, k.tarasMean, k.doors);
  const after = k.tester ? data.afterRaw : clean(data.afterRaw);
  return { before: data.before, after, c: compare(data.before, after) };
}, 8);
const permOf = memo((k: Key) => { const x = caseOf(k); return permuteSessions(x.before, x.after, makeEnv(k.seed, {}).rng(STREAM_PERM)); }, 8);
const maxOf = (xs: number[]): number => Math.max(...xs, 1e-9);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'holTaras', label: 'Szansa Hol → Taras po', kind: 'slider', default: HOL_TARAS_AFTER, min: 0.25, max: 0.45, step: 0.01, format: (v) => fmtFixed(v, 2),
      help: 'Reszta wyjść z Holu: Galeria oddaje 3 z każdych 4 punktów, Tunel 1 (jak w buildzie 1.7).' },
    { id: 'tarasMean', label: 'Średni pobyt na Tarasie po', kind: 'slider', default: TARAS_MEAN_AFTER, min: 30, max: 80, step: 2, format: (v) => `${fmtInt(v)} s` },
    { id: 'n', label: 'Liczba sesji na okres', kind: 'slider', default: N_PERIOD, min: 100, max: 800, step: 100, format: (v) => fmtInt(v) },
    { id: 'tester', label: 'Sesja testera w danych', kind: 'toggle', default: false },
    { id: 'drzwi', label: 'Otwórz drzwi Galeria–Taras', kind: 'toggle', default: false },
    { id: 'mapa', label: 'Widok mapy', kind: 'choice', default: 'roznica', options: [{ value: 'minuty', label: 'minuty' }, { value: 'udzial', label: 'udział' }, { value: 'roznica', label: 'różnica' }] },
  ],
  init: (env) => ({ seed: env.seed, n: Number(env.params.n), holTaras: Number(env.params.holTaras), tarasMean: Number(env.params.tarasMean),
    tester: Boolean(env.params.tester), doors: Boolean(env.params.drzwi), shuffled: false }),
  view: (s, env) => {
    const { c } = caseOf(keyOf(s)), perm = s.shuffled ? permOf(keyOf(s)) : null, mode = String(env.params.mapa) as MapMode;
    const look = mode === 'minuty'
      ? { mode, values: c.minA.zone, texts: Z.map((_, z) => `${fmtInt(c.minB.zone[z])} → ${fmtInt(c.minA.zone[z])}`), scaleMax: maxOf([...c.minB.zone, ...c.minA.zone]) }
      : mode === 'udzial'
        ? { mode, values: c.sA, texts: Z.map((_, z) => `${pct1(c.sB[z])} → ${pct1(c.sA[z])}`), scaleMax: maxOf([...c.sB, ...c.sA]) }
        : { mode, values: c.d, texts: c.d.map((v) => pts(v)), scaleMax: maxOf(c.d.map(Math.abs)), sig: perm?.rejected ?? null };
    const legendText = mode === 'minuty' ? 'Liczby: minuty przed → po.' : mode === 'udzial' ? 'Liczby: udział czasu gry przed → po.' : 'Liczby: zmiana udziału (punkty procentowe).';
    return scene([
      ...planActors({ ...look, flows: { before: c.fB, after: c.fA }, corridor: s.doors, tester: s.tester ? 'tester w danych' : null }),
      ...forestActors({ d: c.d, diffs: perm?.diffs ?? null, k: perm?.k ?? 0, showCi: perm ? 1 : 0, sig: perm?.rejected ?? null,
        counter: perm ? `${fmtInt(perm.k)} tasowań sesji` : 'zasięg szumu: uruchom tasowanie', title: 'zmiana udziału' }),
      { ...legend(legendText, 9.6), id: 'legenda-1' },
      { ...legend('Strzałki: przejścia na godzinę gry po; kolor = zmiana.', 8.85), id: 'legenda-2' },
    ], s.doors ? 'Przerywane strzałki: przejście Galeria–Taras, którego na Stacji nie ma (tylko w symulacji).' : 'Plan Stacji: zmiana po wdrożeniu i przejścia przez drzwi.');
  },
  readouts: (s) => {
    const { c } = caseOf(keyOf(s)), perm = s.shuffled ? permOf(keyOf(s)) : null, ci = (z: number): string => (perm ? ` ± ${fmtFixed(perm.half[z], 1)}` : '');
    const out: Readout[] = [
      { label: 'udział Tarasu', text: `${pct1(c.sB[TAR])} → ${pct1(c.sA[TAR])} (${pts(c.d[TAR])}${ci(TAR)})`, tag: 'taras', strong: true },
      { label: 'udział Galerii', text: `${pct1(c.sB[GAL])} → ${pct1(c.sA[GAL])} (${pts(c.d[GAL])}${ci(GAL)})`, tag: 'galeria' },
      { label: 'Hol → Taras', text: `${pct1(c.fB.prop[HOL][TAR])} → ${pct1(c.fA.prop[HOL][TAR])} wyjść` },
      { label: 'Hol → Galeria', text: `${pct1(c.fB.prop[HOL][GAL])} → ${pct1(c.fA.prop[HOL][GAL])} wyjść` },
      { label: 'Galeria → Taras', text: `${fmtFixed(c.fA.counts[GAL][TAR] / c.fA.hours, 1)} przejścia na godzinę gry po`, value: c.fA.counts[GAL][TAR] / c.fA.hours },
      { label: 'mediana pobytu (Kaplan–Meier)', text: `${sec1(c.wB.km)} → ${sec1(c.wA.km)}` },
      { label: 'mediana z zakończonych wizyt', text: `${sec1(c.wB.naive)} → ${sec1(c.wA.naive)}` },
      { label: 'urwane wizyty na Tarasie po', text: pct1((100 * c.wA.censored) / c.wA.visits), value: c.wA.censored / c.wA.visits },
    ];
    if (perm) out.push({ label: 'istotne po poprawce Holma', text: Z.map((_, z) => z).filter((z) => perm.rejected[z]).map((z) => NAMES[z]).join(', ') || 'żadna strefa' });
    return out;
  },
  actions: [{
    id: 'tasuj', label: `${fmtInt(SHUFFLES)} tasowań sesji`,
    *run(s) { return { ...s, shuffled: true }; },
  }],
  intro: `Przesuwaj szansę Hol → Taras i średni pobyt na Tarasie; włącz sesję testera i porównaj widok „minuty” z „udział”. Przełącznik drzwi Galeria–Taras pokazuje świat, w którym ruch naprawdę płynie z Galerii na Taras. Przycisk „${fmtInt(SHUFFLES)} tasowań sesji” dodaje zasięg szumu i poprawkę Holma.`,
};
