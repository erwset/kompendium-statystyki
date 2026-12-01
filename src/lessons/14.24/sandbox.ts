import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean } from '../../stats/describe';
import { longWaitFormula, utilFormula } from './formulas';
import {
  ARRIVAL, CLOCK_S, LIMIT_S, PERCENT, SERVICE_S, SHARE, SIM_PLAYERS, STREAM_WORLD, breakShareTruth, designRate, drawRates, hoursBreaking, maxRate,
  qcalc, serversFor, simSummary, SPREAD, type SimSummary,
} from './model';
import { BOX_BIG, CAM, CY_TOP, fmtSec, fmtShare, histActors, queueActors, serversAt } from './scene';

export interface SandboxState {
  /** Historia temp szczytu (liczona z napływu i rozrzutu), moment pokazanej kolejki w sekundach, wynik symulacji i liczba serwerów próbowana przez „dobierz serwery”. */
  rates: number[];
  clock: number;
  sim: SimSummary | null;
  tryC: number | null;
}

const num = (env: Env, id: string): number => Number(env.params[id]);
const cfg = (env: Env) => {
  const lam = num(env, 'naplyw'), serviceS = num(env, 'obsluga'), limit = num(env, 'prog'), share = num(env, 'odsetek') / 100;
  return { lam, serviceS, mu: 60 / serviceS, limit, share, pct: num(env, 'percentyl'), spread: num(env, 'rozrzut'), c: Math.round(num(env, 'serwery')) };
};

const init = (env: Env): SandboxState => {
  const k = cfg(env);
  return { rates: drawRates(env.rng(STREAM_WORLD), k.lam, k.spread), clock: CLOCK_S, sim: null, tryC: null };
};
const shownServers = (d: SandboxState, env: Env): number => d.tryC ?? cfg(env).c;

function* replay(d: SandboxState): Generator<SandboxState, SandboxState, void> {
  for (let k = 0; k <= 100; k++) yield { ...d, clock: (CLOCK_S * k) / 100 };
  return { ...d, clock: CLOCK_S };
}
function* simulate(d: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const k = cfg(env);
  yield d;
  return { ...d, sim: simSummary(env, k.lam, shownServers(d, env), k.mu, k.limit) };
}
const target = (d: SandboxState, env: Env): number => {
  const k = cfg(env);
  return serversFor(designRate(d.rates, k.pct), k.mu, k.limit, k.share);
};
function* search(d: SandboxState, env: Env): Generator<SandboxState, SandboxState, void> {
  const ans = target(d, env);
  for (let c = 1; c <= ans; c++) for (let rep = 0; rep < 6; rep++) yield { ...d, tryC: c, sim: null };
  return { ...d, tryC: ans, sim: null };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'naplyw', label: 'Napływ', help: 'Średnie tempo przychodzenia graczy w godzinie szczytu.', kind: 'slider', default: ARRIVAL, min: 5, max: 60, step: 1, format: (v) => `${fmtInt(v)} na minutę` },
    { id: 'obsluga', label: 'Średni czas obsługi', help: 'Ile średnio trwa jedno wejście na serwerze wejścia.', kind: 'slider', default: SERVICE_S, min: 1, max: 20, step: 1, format: (v) => `${fmtInt(v)} s` },
    { id: 'serwery', label: 'Liczba serwerów', help: 'Ile serwerów wejścia uruchamiamy.', kind: 'slider', default: 5, min: 1, max: 15, step: 1, format: (v) => fmtInt(v) },
    { id: 'prog', label: 'Próg czekania w celu', help: 'Czekanie dłuższe niż ten próg liczy się do celu.', kind: 'slider', default: LIMIT_S, min: 1, max: 60, step: 1, format: (v) => `${fmtInt(v)} s` },
    { id: 'odsetek', label: 'Dopuszczalny odsetek czekających dłużej', help: 'Cel: najwyżej tylu graczy czeka dłużej niż próg.', kind: 'slider', default: SHARE * 100, min: 1, max: 20, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'percentyl', label: 'Percentyl tempa projektowego', help: 'Z którego percentyla historii bierzemy tempo, na które dobieramy serwery.', kind: 'slider', default: PERCENT, min: 50, max: 99, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'Rozrzut szczytu', help: 'Jak bardzo tempo szczytu różni się między godzinami (0 = zawsze takie samo).', kind: 'slider', default: SPREAD, min: 0, max: 0.4, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'tryb', label: 'Pokaż odczyty z', kind: 'choice', default: 'oba', options: [{ value: 'oba', label: 'kalkulatora i symulacji' }, { value: 'kalkulator', label: 'kalkulatora' }, { value: 'symulacja', label: 'symulacji' }] },
  ],
  init,
  view: (d, env) => {
    const k = cfg(env), c = shownServers(d, env), thr = maxRate(c, k.mu, k.limit, k.share), design = designRate(d.rates, k.pct);
    return {
      camera: CAM, caption: 'Pomarańczowe słupki to godziny historii, w których wybrana liczba serwerów łamałaby cel. Przerywana linia to największy napływ, który jeszcze mieści się w celu.',
      actors: [
        ...queueActors(env, { lam: k.lam, c, mu: k.mu, tS: d.clock, cy: CY_TOP, limitS: k.limit }),
        ...histActors(BOX_BIG, { rates: d.rates, shown: d.rates.length, threshold: thr, lines: [
          { key: 'srednia', v: mean(d.rates), color: 'neutral', text: `średnia ${fmtFixed(mean(d.rates), 1)}`, anchor: 'right', yFrac: 0.9 },
          { key: 'p95', v: design, color: 'accent', text: `tempo projektowe ${fmtInt(design)}`, anchor: 'left', yFrac: 0.97 },
        ] }),
      ],
    };
  },
  formulas: (d, env) => {
    const k = cfg(env), c = shownServers(d, env), f = longWaitFormula(k.lam, c, k.mu, k.limit);
    return f ? [utilFormula(k.lam, c, k.mu, true), f] : [utilFormula(k.lam, c, k.mu, true)];
  },
  readouts: (d, env) => {
    const k = cfg(env), c = shownServers(d, env), a = qcalc(k.lam, c, k.mu, k.limit), mode = String(env.params.tryb);
    const design = designRate(d.rates, k.pct), n = d.rates.length, broken = hoursBreaking(d.rates, c, k.mu, k.limit, k.share);
    const calc: Readout[] = [
      { label: 'obciążenie', text: fmtFixed(a.load, 2), value: a.load },
      { label: 'wykorzystanie', text: fmtPct(a.util), value: a.util, tag: 'wykorzystanie' },
      { label: 'szansa czekania', text: fmtFixed(a.waitProb, 4), value: a.waitProb },
      a.stable ? { label: 'średnie czekanie [s]', text: fmtSec(a.meanWaitS), value: a.meanWaitS } : { label: 'średnie czekanie [s]', text: 'bez końca' },
      { label: `szansa czekania dłużej niż ${fmtInt(k.limit)} s`, text: fmtShare(a.pLong), value: a.pLong, strong: true, tag: 'ponad-cel' },
    ];
    const s = d.sim;
    const sim: Readout[] = s
      ? [
        { label: 'wykorzystanie (symulacja)', text: fmtPct(s.util), value: s.util },
        { label: 'szansa czekania (symulacja)', text: fmtFixed(s.waitProb, 4), value: s.waitProb },
        { label: 'średnie czekanie [s] (symulacja)', text: fmtSec(s.meanWaitS), value: s.meanWaitS },
        { label: `czekanie dłużej niż ${fmtInt(k.limit)} s (symulacja)`, text: fmtShare(s.pLong), value: s.pLong, strong: true },
      ]
      : [{ label: 'symulacja', text: `kliknij „symuluj ${fmtInt(SIM_PLAYERS)} graczy”` }];
    const plan: Readout[] = [
      { label: `serwery dla średniego napływu ${fmtInt(k.lam)} na minutę`, text: fmtInt(serversFor(k.lam, k.mu, k.limit, k.share)), value: serversFor(k.lam, k.mu, k.limit, k.share) },
      { label: `serwery dla tempa projektowego ${fmtInt(design)} na minutę`, text: fmtInt(target(d, env)), value: target(d, env), strong: true },
      { label: `godziny historii łamiące cel przy ${serversAt(c)}`, text: `${fmtInt(broken)} z ${fmtInt(n)} (${fmtPct(broken / n, 1)}), przy prawdziwym rozkładzie ${fmtPct(breakShareTruth(c, k.lam, k.spread, k.mu, k.limit, k.share), 1)}` },
    ];
    return [...(mode === 'symulacja' ? [] : calc), ...(mode === 'kalkulator' ? [] : sim), ...plan];
  },
  actions: [
    { id: 'puszczaj', label: `puść ${fmtInt(CLOCK_S / 60)} minut`, run: (d) => replay(d), progress: (d) => d.clock / CLOCK_S },
    { id: 'symuluj', label: `symuluj ${fmtInt(SIM_PLAYERS)} graczy`, run: simulate },
    { id: 'dobierz', label: 'dobierz serwery', run: search, progress: (d, env) => (d.tryC ?? 0) / target(d, env) },
  ],
  intro: `Zmieniaj napływ, czas obsługi i liczbę serwerów. Pomarańczowe słupki to godziny historii, w których cel byłby złamany. „Dobierz serwery” sprawdza kolejno po jednym serwerze więcej, aż przerywana linia przejdzie za tempo projektowe. Przy rozrzucie ${fmtFixed(0, 2)} wszystkie godziny są takie same, więc tempo projektowe równa się średniemu napływowi. Ziarno zmienisz w polu pod sceną.`,
};
