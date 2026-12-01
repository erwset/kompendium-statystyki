/**
 * Lekcja 7.7 — piaskownica: kalkulator planu (średnie albo odsetki) i akcja „sprawdź symulacją”.
 * Ustawienia domyślne = kroki: 2% średniej, odchylenie Areny, α 0,05 dwustronnie, moc 80%, 210 sesji dziennie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout, SceneSpec } from '../../engine/types';
import {
  ALPHA, GOAL_PCT, MEAN, N_71, PER_DAY, POWER, SD, SIMS, STREAM_SANDBOX, type Plan, type SimState, type Sides, experiment, experimentProp,
  mdeOf, mdePropOf, msOfPct, nExact, nPropExact, seNeeded, simulate, multOf, ceilN,
} from './model';
import { calcScene, calcTable, sidesText } from './scene';

/** Powyżej tej liczby sesji na grupę symulacja byłaby za wolna (200 eksperymentów × 2 grupy). */
export const SIM_MAX = 6000;
export const P1_DEFAULT = 0.15, P2_DEFAULT = 0.13;
export const N_SANDBOX = [20, 40, 73, 100, 160, 200, 500, 1000, 1469, 2000, 5000];

export interface SandboxState { sim: SimState | null; simN: number; done: boolean }

const params: ParamDef[] = [
  { id: 'tryb', label: 'Co porównujemy', kind: 'choice', default: 'srednie', options: [{ value: 'srednie', label: 'średni czas klatki' }, { value: 'odsetek', label: 'odsetek awarii' }] },
  { id: 'wProcentach', label: 'Efekt jako % średniej', kind: 'toggle', default: true, help: 'Wyłączone: efekt wprost w milisekundach.' },
  { id: 'efektPct', label: 'Efekt (% średniej)', kind: 'slider', default: GOAL_PCT, min: 0.5, max: 10, step: 0.5, format: (v) => `${fmtNum(v, 1)}% (${fmtFixed(msOfPct(v), 3)} ms)` },
  { id: 'efektMs', label: 'Efekt (ms)', kind: 'slider', default: 0.4, min: 0.1, max: 2, step: 0.05, format: (v) => `${fmtFixed(v, 2)} ms` },
  { id: 'odchylenie', label: 'Odchylenie sesji (ms)', kind: 'slider', default: SD, values: [1, 2, 3, SD, 5, 6, 7, 8, 9, 10], format: (v) => `${fmtFixed(v, 2)} ms`,
    help: 'Wartość 3,88 ms to odchylenie sesji Areny.' },
  { id: 'p1', label: 'Odsetek awarii przed', kind: 'slider', default: P1_DEFAULT, min: 0.02, max: 0.5, step: 0.01, format: (v) => fmtPct(v) },
  { id: 'p2', label: 'Odsetek awarii po', kind: 'slider', default: P2_DEFAULT, min: 0.01, max: 0.5, step: 0.01, format: (v) => fmtPct(v) },
  { id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: '0.05', options: [{ value: '0.01', label: '0,01' }, { value: '0.05', label: '0,05' }, { value: '0.1', label: '0,10' }] },
  { id: 'moc', label: 'Moc docelowa', kind: 'slider', default: POWER * 100, min: 50, max: 95, step: 5, format: (v) => `${fmtInt(v)}%` },
  { id: 'strony', label: 'Strony testu', kind: 'choice', default: '2', options: [{ value: '2', label: 'dwustronnie' }, { value: '1', label: 'jednostronnie' }] },
  { id: 'dziennie', label: 'Sesji dziennie', kind: 'slider', default: PER_DAY, min: 50, max: 2000, step: 10, format: (v) => fmtInt(v) },
  { id: 'schemat', label: 'Efekt schematu (próbki w sesjach)', kind: 'slider', default: 1, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
  { id: 'n', label: 'Masz sesji na grupę', kind: 'slider', default: N_71, values: N_SANDBOX, format: (v) => fmtInt(v) },
];

export interface Calc {
  props: boolean; plan: Plan; effect: number; unit: string; digits: number; sd: number; p1: number; p2: number;
  se: number; raw: number; n: number; days: number; deff: number; have: number; mde: number; perDay: number;
}
export function calcOf(env: Env): Calc {
  const q = env.params, props = q.tryb === 'odsetek';
  const plan: Plan = { alpha: Number(q.alfa), power: Number(q.moc) / 100, sides: Number(q.strony) as Sides };
  const p1 = Number(q.p1), p2 = Number(q.p2), sd = Number(q.odchylenie), perDay = Number(q.dziennie), deff = Number(q.schemat), have = Number(q.n);
  const diff = Math.max(0.001, Math.abs(p1 - p2));
  const effect = props ? diff : q.wProcentach ? msOfPct(Number(q.efektPct)) : Number(q.efektMs);
  const raw = props ? nPropExact(p1, p1 === p2 ? p1 - diff : p2, plan) : nExact(effect, sd, plan);
  const n = ceilN(raw);
  const se = seNeeded(effect, plan);
  const mde = props ? mdePropOf(p1, have, plan) : mdeOf(sd, have, plan);
  return { props, plan, effect, unit: props ? ' punktu procentowego' : ' ms', digits: props ? 2 : 3, sd, p1, p2, se, raw, n, days: n / perDay, deff, have, mde, perDay };
}
/** Wartość efektu w jednostkach pokazywanych (ms albo punkty procentowe). */
const shownEff = (c: Calc, x: number): number => (c.props ? x * 100 : x);
/** Miejsca po przecinku jak w krokach: efekt 3, błąd standardowy 4, najmniejszy wykrywalny efekt 2 (ms); odsetki zawsze 2. */
const fmtEff = (c: Calc, x: number, msDigits: number = c.digits): string => `${fmtFixed(shownEff(c, x), c.props ? c.digits : msDigits)}${c.unit}`;
const fmtSe = (c: Calc): string => fmtEff(c, c.se, 4);
const fmtMde = (c: Calc): string => fmtEff(c, c.mde, 2);
/** Odczyt najmniejszego wykrywalnego efektu; w odsetkach efekt nie większy niż cały odsetek przed jest niemożliwy. */
function mdeText(c: Calc): string {
  if (c.props && c.mde >= c.p1) return `${fmtMde(c)}, więcej niż cały odsetek przed (${fmtPct(c.p1)}): przy ${fmtInt(c.have)} sesjach na grupę żadnego spadku nie da się wykryć`;
  return fmtMde(c);
}

function sandboxView(s: SandboxState, env: Env): SceneSpec {
  const c = calcOf(env);
  const table = calcTable([
    ['efekt', c.props ? `${fmtPct(c.p1)} → ${fmtPct(c.p2)}` : fmtEff(c, c.effect), 'potrzebny błąd standardowy różnicy', fmtSe(c)],
    ['odchylenie', c.props ? 'z odsetków' : `${fmtFixed(c.sd, 2)} ms`, 'sesji na grupę', fmtInt(c.n)],
    ['poziom istotności', `${fmtNum(c.plan.alpha)}, ${sidesText(c.plan.sides)}`, `dni przy ${fmtInt(c.perDay)} sesjach dziennie`, fmtFixed(c.days, 1)],
    ['moc', fmtPct(c.plan.power), `wykrywalne przy ${fmtInt(c.have)} sesjach na grupę`, fmtMde(c)],
  ]);
  const curve = c.props
    ? { xMin: 0.5, xMax: 10, ticks: [2, 4, 6, 8, 10], tickDigits: 0, title: 'różnica odsetków (punkty procentowe)',
      nOf: (x: number) => ceilN(nPropExact(c.p1, Math.max(0, c.p1 - x / 100), c.plan)), point: [shownEff(c, c.effect), c.n] as [number, number], perDay: c.perDay }
    : { xMin: 0.1, xMax: 2, ticks: [0.1, 0.5, 1, 1.5, 2], tickDigits: 1, title: 'efekt, który chcemy wykryć (ms)',
      nOf: (x: number) => ceilN(nExact(x, c.sd, c.plan)), point: [c.effect, c.n] as [number, number], perDay: c.perDay };
  const caption = s.sim
    ? `Kwadraty: miary testowe ${fmtInt(s.sim.zs.length)} eksperymentów przy ${fmtInt(s.simN)} sesjach na grupę. Podświetlone dały alarm.`
    : 'Lewy rysunek: dwa dzwony w szerokościach dzwonu. Prawy: potrzebna liczba sesji na grupę w funkcji efektu.';
  return calcScene({ plan: c.plan, se: shownEff(c, c.se), unit: c.unit, unitDigits: c.digits, brackets: true, curve, table, caption,
    dots: s.sim ? { zs: s.sim.zs, shown: s.sim.zs.length } : null });
}

function* runSim(s: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const c = calcOf(env);
  if (c.n > SIM_MAX) return { ...s, sim: null, simN: c.n, done: true };
  const once = c.props ? (r: Parameters<typeof experiment>[0]) => experimentProp(r, c.n, c.p1, c.p2)
    : (r: Parameters<typeof experiment>[0]) => experiment(r, c.n, c.effect, c.sd);
  const it = simulate(env.rng(STREAM_SANDBOX), SIMS, once, c.plan);
  let step = it.next();
  while (!step.done) { yield { sim: step.value, simN: c.n, done: false }; step = it.next(); }
  return { sim: step.value, simN: c.n, done: true };
}

export const sandbox: Demo<SandboxState> = {
  params,
  init: () => ({ sim: null, simN: 0, done: false }),
  view: sandboxView,
  readouts: (s, env) => {
    const c = calcOf(env);
    const r: Readout[] = [
      { label: 'mnożnik (próg + moc)', text: fmtFixed(multOf(c.plan), 2), value: multOf(c.plan) },
      { label: 'potrzebny błąd standardowy różnicy', text: fmtSe(c), value: shownEff(c, c.se) },
      { label: 'sesji na grupę', text: fmtInt(c.n), value: c.n, tag: 'liczebnosc', strong: true },
      { label: `dni na grupę przy ${fmtInt(c.perDay)} sesjach dziennie`, text: fmtFixed(c.days, 1), value: c.days, tag: 'dni' },
      { label: `najmniejszy wykrywalny efekt przy ${fmtInt(c.have)} sesjach`, text: mdeText(c), value: shownEff(c, c.mde) },
    ];
    if (c.deff > 1) r.push({ label: `próbek na grupę, jeśli suwak odchylenia podaje rozrzut pojedynczych próbek (× efekt schematu ${fmtInt(c.deff)})`, text: fmtInt(c.n * c.deff), value: c.n * c.deff });
    if (c.props && c.p1 === c.p2) r.push({ label: 'uwaga', text: 'odsetki równe: liczę dla różnicy 0,1 punktu procentowego' });
    if (s.done && !s.sim) r.push({ label: 'symulacja', text: `za dużo sesji (ponad ${fmtInt(SIM_MAX)} na grupę), zmniejsz wymagania` });
    if (s.sim) r.push({ label: `moc z symulacji (${s.done ? 'koniec' : 'w toku'})`, text: `${fmtInt(s.sim.hits)} / ${fmtInt(s.sim.zs.length)} = ${fmtFixed((100 * s.sim.hits) / s.sim.zs.length, 1)}%`, value: s.sim.hits / s.sim.zs.length, tag: 'wykrycie', strong: s.done });
    return r;
  },
  actions: [{ id: 'symulacja', label: `Sprawdź symulacją (${fmtInt(SIMS)} eksperymentów)`, run: runSim, progress: (s) => (s.sim ? s.sim.zs.length / SIMS : 0) }],
  intro: `Ustaw efekt, odchylenie, poziom istotności, moc i strony testu; tabela u dołu liczy plan. Suwak „Masz sesji na grupę” pokazuje najmniejszy wykrywalny efekt dla liczby sesji, którą już masz. „Sprawdź symulacją” puszcza ${fmtInt(SIMS)} eksperymentów przy policzonej liczbie sesji: odsetek alarmów powinien leżeć blisko mocy docelowej. Przełącz „Co porównujemy” na odsetek awarii, żeby liczyć plan dla odsetków. Średnia Areny: ${fmtFixed(MEAN, 2)} ms; domyślny poziom istotności ${fmtNum(ALPHA)}.`,
};
