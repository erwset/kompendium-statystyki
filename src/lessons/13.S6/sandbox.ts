/** Lekcja 13.S6 — piaskownica: źródło ziarna, generator odrodzeń, tłok po restarcie, liczba sesji, bity ziarna; akcja „bateria 20 testów”. */
import { fmtFixed, fmtInt, fmtP } from '../../engine/format';
import type { ActorSpec, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  BATTERY_N, RUSH, RUSH_MS, SESSIONS, TESTS, batteryBase, batteryTest, chiOf, emptyCells, pairsExpected, readBattery, simulateDay,
  type Bits, type Day, type DayCfg, type GenKind, type Source,
} from './model';
import { CAM, batteryActors, fmtExp, histActors, pText, pairActors, pairsRush, rushActors } from './scene';

export interface SandboxState { day: Day; cfg: DayCfg; ps: readonly number[] }
export const cfgOf = (env: Env): DayCfg => {
  const n = Number(env.params.sesje ?? SESSIONS);
  return { n, rush: Number(env.params.tlok ?? RUSH), rushMs: Number(env.params.dlugosc ?? RUSH_MS / 1000) * 1000,
    source: String(env.params.zrodlo ?? 'zegar-ms') as Source, bits: Number(env.params.bity ?? 31) as Bits, gen: String(env.params.gen ?? 'lcg-mod') as GenKind };
};
/** Oczekiwane kolizje: ≥ 1 z dwoma miejscami („2,33”, „762,86”), poniżej 1 z trzema („0,023”), bardzo małe w zapisie potęgowym. */
export const fmtExpected = (x: number): string => (x > 0 && x < 0.001 ? fmtExp(x) : fmtFixed(x, x >= 1 ? 2 : 3));

function view(s: SandboxState): SceneSpec {
  const d = s.day, actors: ActorSpec[] = [
    ...rushActors('tlok', d, -10.2, 3.6, 9.4, 4.2), ...pairActors('pary', d.table, 3.6, 1.2, 1.1, false, false),
    ...histActors('hist', d.counts, -9, -8.6, 7.6, 7, false),
  ];
  const labels = [
    { key: 'tt', pos: [-10.2, 9.6, 0.3] as [number, number, number], text: `tłok: ${fmtInt(d.rush)} startów w ${fmtFixed(d.rushMs / 1000, 1)} s`, style: 'muted' as const, anchor: 'left' as const },
    { key: 'tp', pos: [6.9, 9.6, 0.3] as [number, number, number], text: 'pary kolejnych odrodzeń (wiersz → kolumna)', style: 'muted' as const },
  ];
  if (s.ps.length > 0) actors.push(...batteryActors('bat', s.ps, 3, -8.6, 8.6, 7, 'some'));
  else labels.push({ key: 'tb', pos: [6.6, -5, 0.3], text: `tu pojawi się bateria ${TESTS} testów`, style: 'muted' as const });
  actors.push({ kind: 'labels', id: 'tytuly', items: labels });
  return { camera: CAM, actors, caption: 'Pomarańczowe: sesje z ziarnem wspólnym z inną sesją, puste komórki tablicy par i testy z p < 0,05.' };
}

function readouts(s: SandboxState): Readout[] {
  const d = s.day, c = s.cfg, h = chiOf(d.counts), t = chiOf(d.table);
  const out: Readout[] = [
    { label: 'pary z tym samym ziarnem (z danych)', text: fmtInt(d.pairs), value: d.pairs, strong: true },
    { label: `oczekiwane przy losowych ziarnach ${c.bits}-bitowych`, text: fmtExpected(pairsExpected(d.n, 2 ** c.bits)) },
  ];
  if (c.source !== 'skrot') out.push({ label: `oczekiwane z zegara w tłoku (${c.source === 'zegar-ms' ? 'ms' : 'µs'})`, text: fmtFixed(pairsRush(d), 2), value: pairsRush(d) });
  if (d.rush < c.rush) out.push({ label: 'tłok', text: `przycięty do ${fmtInt(d.rush)} — tylu jest sesji` });
  out.push(
    { label: 'chi-kwadrat histogramu (5 stopni swobody)', text: `${fmtFixed(h.statistic, 2)}, ${pText(h.pValue)}` },
    { label: 'chi-kwadrat tablicy par (35 stopni swobody)', text: `${fmtFixed(t.statistic, 0)}, ${pText(t.pValue)}; puste komórki: ${fmtInt(emptyCells(d.table))}` },
    { label: `ostatni bit ${d.bits.length} kolejnych wyjść`, text: d.bits.join(' ') },
  );
  if (s.ps.length > 0 && s.ps.length < TESTS) out.push({ label: 'bateria', text: `policzone ${fmtInt(s.ps.length)} z ${TESTS} testów` });
  if (s.ps.length === TESTS) {
    const r = readBattery(s.ps);
    out.push({ label: 'bateria: testy z p < 0,05', text: fmtInt(r.below) }, { label: 'najmniejsze p po poprawce Holma', text: fmtP(r.holmMin), value: r.holmMin, strong: true });
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zrodlo', label: 'Źródło ziarna', kind: 'choice', default: 'zegar-ms', options: [{ value: 'zegar-ms', label: 'zegar ms' }, { value: 'zegar-us', label: 'zegar µs' }, { value: 'skrot', label: 'skrót identyfikatorów' }] },
    { id: 'gen', label: 'Generator odrodzeń', kind: 'choice', default: 'lcg-mod', options: [{ value: 'lcg-mod', label: 'LCG 2³¹ mod 6' }, { value: 'lcg-top', label: 'LCG górne bity' }, { value: 'pcg32', label: 'PCG32' }, { value: 'splitmix64', label: 'SplitMix64' }] },
    { id: 'tlok', label: 'Graczy w tłoku po restarcie', kind: 'slider', default: RUSH, min: 0, max: 2000, step: 100, format: (v) => fmtInt(v) },
    { id: 'dlugosc', label: 'Długość tłoku', kind: 'slider', default: RUSH_MS / 1000, min: 0.5, max: 10, step: 0.5, format: (v) => `${fmtFixed(v, 1)} s` },
    { id: 'sesje', label: 'Sesji dziennie', kind: 'slider', default: SESSIONS, values: [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000], format: (v) => fmtInt(v) },
    { id: 'bity', label: 'Bity ziarna', kind: 'slider', default: 31, values: [16, 24, 31, 32, 64], format: (v) => `${fmtInt(v)}` },
  ],
  init: (env) => { const cfg = cfgOf(env); return { day: simulateDay(env, cfg), cfg, ps: [] }; },
  view, readouts,
  actions: [{
    id: 'bateria', label: `Bateria ${TESTS} testów`,
    run: function* (s, env) {
      const base = batteryBase(env);
      let ps: number[] = [];
      for (let i = 0; i < TESTS; i++) {
        ps = [...ps, batteryTest(s.cfg.gen, base, i, BATTERY_N)];
        if (i < TESTS - 1) yield { ...s, ps };
      }
      return { ...s, ps };
    },
  }],
  intro: 'Ustawienia domyślne to dzień z kroków. Przełącz źródło ziarna na „skrót identyfikatorów” — kolizje znikają; generator na „LCG górne bity” — tablica par się zapełnia. „Bateria 20 testów” liczy testy na wybranym generatorze, po jednym.',
};
