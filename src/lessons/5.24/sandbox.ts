import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  ARENA, CELL0, CFG0, DISPLAY_MAX, addReps, repRun, simFromRun, METHODS, N, METHOD_LABEL, REPS, SHARE0, SIZE, TASKS, TASK_LABEL, cellsAnalysis, importanceStrefa, makePlan, pairStats, problemOf, seHalves, seUniform, simulate, walkers, zoneAt,
  type Cfg, type Method, type Plan, type Problem, type Sim, type TaskId,
} from './model';
import { CAM_TUNNEL, CAM_ZONE, arenaScene, baseView, panelOf } from './scene';

export interface SbState { cfg: Cfg; method: Method; n: number; cell: number; share: number; plan: Plan; reps: number; cap: number; sim: Sim; uni: Sim | null }

const pick = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (all as readonly string[]).includes(String(v)) ? (v as T) : fallback;
export const cfgOf = (env: Env): Cfg => ({ task: pick<TaskId>(env.params.zadanie, TASKS, 'objetosc'), r: Number(env.params.r ?? 3), shift: Number(env.params.przesuniecie ?? 0) });
/** Powtórzenia przy starcie: pełne 1 000 dla zwykłych rozmiarów, mniej przy dużych (koszt ≈ powtórzenia × punkty ≤ 1,5 mln losowań; przy 100 000 losowań 20 powtórzeń, żeby przeliczenie sceny zmieściło się w 300 ms). */
const startReps = (used: number): number => Math.min(REPS, Math.max(20, Math.floor(1.5e6 / used)));
/** Ile powtórzeń da się dołożyć akcją „Więcej powtórzeń” (koszt ≤ 4 mln losowań na jeden histogram). */
const capReps = (used: number): number => Math.max(startReps(used), Math.min(4 * REPS, Math.floor(4e6 / used)));

function build(env: Env, reps?: number): SbState {
  const cfg = cfgOf(env), method = pick<Method>(env.params.sposob, METHODS, 'jednostajnie'), n = Number(env.params.n ?? 1000);
  const cell = Number(env.params.komorka ?? CELL0), share = Number(env.params.udzial ?? SHARE0), pr = problemOf(cfg);
  const plan = makePlan(pr, method, n, cell, share), r = reps ?? startReps(plan.used), opt = { cell, share, reps: r, axisN: plan.used };
  const sim = simulate(env, cfg, method, plan.used, opt);
  const uni = method === 'jednostajnie' ? null : simulate(env, cfg, 'jednostajnie', plan.used, opt);
  return { cfg, method, n, cell, share, plan, reps: r, cap: capReps(plan.used), sim, uni };
}

const toBox = (b: { lo: readonly number[]; hi: readonly number[] }): { min: [number, number, number]; max: [number, number, number] } => ({
  min: [0, 1, 2].map((k) => ARENA.min[k] + SIZE[k] * b.lo[k]) as [number, number, number], max: [0, 1, 2].map((k) => ARENA.min[k] + SIZE[k] * b.hi[k]) as [number, number, number],
});

function view(d: SbState, env: Env): SceneSpec {
  const { cfg, method } = d, pr = problemOf(cfg), flat3 = cfg.task === 'objetosc' || cfg.task === 'strefa';
  const second = panelOf(d.sim, cfg, d.plan.used, METHOD_LABEL[method]);
  const panels = d.uni ? [panelOf(d.uni, cfg, d.plan.used, 'jednostajnie'), second] : [{ ...second, title: `jednostajnie, ${fmtInt(d.plan.used)} losowań` }];
  const halves = method === 'polowy-prop' || method === 'polowy-opt';
  const cap = `${METHOD_LABEL[method]}: ${fmtInt(d.plan.used)} losowań, histogram z ${fmtInt(d.reps)} powtórzeń${d.uni ? ' (lewy: jednostajnie, ta sama liczba losowań)' : ''}. Na scenie najwyżej ${fmtInt(DISPLAY_MAX)} punktów.`;
  return arenaScene(baseView({
    cam: cfg.task === 'czas' ? CAM_TUNNEL : cfg.task === 'strefa' ? CAM_ZONE : baseView().cam, cfg,
    extra: cfg.task === 'czas' ? 'tunel' : cfg.task === 'widzenie' ? 'widzenie' : 'brak', ball: cfg.task === 'objetosc',
    walk: cfg.task === 'czas' ? walkers(env) : null, pts: d.sim.pts, panels, caption: cap,
    plane: flat3 && halves, cells: flat3 && method === 'komorki' ? d.plan.grid : null,
    cube: method === 'wazone' && flat3 ? toBox(pr.box) : null, zone: cfg.task === 'strefa' ? zoneAt(cfg.shift) : null,
  }));
}

const unitOf = (pr: Problem): string => (pr.unit === '%' ? '%' : ` ${pr.unit}`);
const level = (pr: Problem, x: number): string => `${fmtFixed(x, pr.digits)}${unitOf(pr)}`;
const err = (pr: Problem, x: number): string => `${fmtFixed(x, pr.digits)}${pr.unit === '%' ? ' punktu procentowego' : ` ${pr.unit}`}`;
const ratioText = (x: number): string => (Number.isFinite(x) ? `${fmtFixed(x, 2)} raza` : '—');

/** Błąd standardowy ze wzoru dla wybranego sposobu; null, gdy lekcja nie ma wzoru dla tej pary zadanie × sposób. */
export function formulaSE(d: SbState): number | null {
  const pr = problemOf(d.cfg), used = d.plan.used;
  switch (d.method) {
    case 'jednostajnie': return seUniform(pr, used);
    case 'polowy-prop':
    case 'polowy-opt': return seHalves(pr, d.plan.nH);
    case 'komorki': return d.cfg.task === 'objetosc' ? cellsAnalysis(d.cfg.r, d.plan.grid, d.plan.k).seCells : null;
    case 'pary': return d.cfg.task === 'czas' ? seUniform(pr, used) / Math.sqrt(pairStats().ratio) : null;
    case 'wazone': return d.cfg.task === 'strefa' ? importanceStrefa(d.cfg.shift, d.share).sdOne / Math.sqrt(used) : null;
  }
}

function readouts(d: SbState): Readout[] {
  const pr = problemOf(d.cfg), seU = seUniform(pr, d.plan.used), se = formulaSE(d), uniSpread = d.uni ? d.uni.spread : d.sim.spread;
  const ratioSim = d.sim.spread > 0 ? (uniSpread / d.sim.spread) ** 2 : NaN, ratioFormula = se !== null && se > 0 ? (seU / se) ** 2 : NaN;
  const out: Readout[] = [
    { label: 'oszacowanie z tego losowania', text: level(pr, d.sim.first), tag: 'szacunek', strong: true },
    { label: 'prawda', text: level(pr, pr.truth), tag: 'prawda' },
    { label: 'błąd standardowy ze wzoru', text: se === null ? '— (brak wzoru dla tego zadania i sposobu)' : err(pr, se), tag: 'oszacowania' },
    { label: `rozrzut z ${fmtInt(d.reps)} powtórzeń`, text: err(pr, d.sim.spread), tag: 'oszacowania', strong: true },
    { label: 'ile razy mniej losowań (z powtórzeń)', text: d.uni || d.method === 'jednostajnie' ? ratioText(ratioSim) : '—', strong: true },
    { label: 'ile razy mniej losowań (ze wzoru)', text: ratioText(ratioFormula) },
    { label: 'średnia z powtórzeń − prawda', text: pr.unit === '%' ? `${fmtSigned(d.sim.mean - pr.truth, pr.digits)} punktu procentowego` : `${fmtSigned(d.sim.mean - pr.truth, pr.digits)}${unitOf(pr)}`, tag: 'prawda' },
  ];
  if (d.plan.used !== d.n) out.push({ label: 'losowań naprawdę użytych', text: fmtInt(d.plan.used) });
  if (d.method === 'wazone' && d.cfg.task === 'strefa') out.push({ label: 'oczekiwany wynik tego sposobu', text: level(pr, importanceStrefa(d.cfg.shift, d.share).mean) });
  return out;
}

/** Losowań na jedną porcję akcji (wszystkie histogramy razem): ok. 10 ms, próg porcji to 50 ms. */
export const CHUNK_DRAWS = 120_000;
/**
 * „Więcej powtórzeń”: powtórzenia od początku tym samym strumieniem, porcjami po CHUNK_DRAWS losowań.
 * Stan pośredni pokazujemy dopiero, gdy powtórzeń jest więcej niż przed akcją; wynik końcowy = build(env, cap).
 */
export function* more(d: SbState, env: Env): Generator<SbState, SbState, void> {
  if (d.reps >= d.cap) return d;
  const opt = { cell: d.cell, share: d.share, axisN: d.plan.used };
  const run = repRun(env, d.cfg, d.method, d.plan.used, opt), runU = d.uni ? repRun(env, d.cfg, 'jednostajnie', d.plan.used, opt) : null;
  const per = Math.max(1, Math.floor(CHUNK_DRAWS / (d.plan.used * (runU ? 2 : 1))));
  let cur = d;
  while (run.est.length < d.cap) {
    const k = Math.min(per, d.cap - run.est.length);
    addReps(run, k);
    if (runU) addReps(runU, k);
    const done = run.est.length;
    if (done > d.reps || done === d.cap) cur = { ...d, reps: done, sim: simFromRun(d.sim, run), uni: runU && d.uni ? simFromRun(d.uni, runU) : null };
    if (done < d.cap) yield cur;
  }
  return cur;
}

export const sandbox: Demo<SbState> = {
  params: [
    { id: 'zadanie', label: 'Zadanie', kind: 'choice', default: 'objetosc', options: TASKS.map((t) => ({ value: t, label: TASK_LABEL[t] })) },
    { id: 'n', label: 'Liczba losowań', kind: 'slider', default: 1000, values: [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000], scale: 'log', format: (v) => fmtInt(v) },
    { id: 'sposob', label: 'Sposób losowania', kind: 'choice', default: 'jednostajnie', options: METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] })) },
    { id: 'r', label: 'Promień kuli efektu', help: 'Tylko zadanie „objętość kuli efektu”.', kind: 'slider', default: CFG0.r, min: 1, max: 5, step: 0.5, format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'komorka', label: 'Rozmiar komórek', help: 'Tylko sposób „komórki z drganiem”.', kind: 'slider', default: CELL0, min: 0.5, max: 7, step: 0.5, format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'udzial', label: 'Udział punktów w sześcianie', help: 'Tylko sposób „losowanie ważone”: reszta punktów leży w całej Arenie.', kind: 'slider', default: SHARE0, min: 0, max: 1, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'przesuniecie', label: 'Przesunięcie strefy testowej', help: 'Tylko zadanie „mała strefa testowa”: strefa przesuwa się w stronę wschodu.', kind: 'slider', default: 0, min: 0, max: 3, step: 0.25, format: (v) => `${fmtNum(v, 2)} m` },
  ],
  init: (env) => build(env),
  view, readouts,
  actions: [{ id: 'wiecej', label: 'Więcej powtórzeń', run: more, progress: (d) => d.reps / d.cap }],
  intro: `Wybierz zadanie i sposób losowania; histogram pokazuje oszacowania z powtórzeń, a odczyty porównują rozrzut ze wzorem. Ustawienia domyślne to krok 1 (objętość kuli, ${fmtInt(N)} punktów jednostajnych). Przy dużej liczbie losowań powtórzeń jest mniej; przycisk „Więcej powtórzeń” dokłada je. Sprawdź: zadanie „mała strefa testowa”, sposób „losowanie ważone”, udział w sześcianie 100% i przesunięcie strefy 1,5 m. Strefa wystaje wtedy z sześcianu, więc średnia z powtórzeń zostaje poniżej prawdy (odczyt „średnia z powtórzeń − prawda”), mimo małego rozrzutu. Sposób „pary przeciwstawne” przy zadaniu „czas przejścia Tunelu” daje bardzo duży zysk, a przy objętości kuli wyraźnie mniejszy.`,
};
