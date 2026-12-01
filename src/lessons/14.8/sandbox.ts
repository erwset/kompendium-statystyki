import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import {
  ARPDAU, type Boot, type Counts, DRAW_DAYS, EXP_SCALE, HIGH_PCT, HORIZON, LOW_PCT, MIN_AT_RISK, PER_DAY, RESAMPLES, STREAM_BOOT, TODAY, TRUE_A, TRUE_B, type World, type WorldCfg,
  bootstrapChunk, countsOf, emptyBoot, fitFromCounts, ltvInterval, ltvOf, naiveAverage, truthLtv, worldFor, type Fit, type Shape,
} from './model';
import { type ChartOpts, sceneOf } from './scene';

export interface SandboxState {
  cfg: WorldCfg; world: World; today: number; counts: Counts; power: Fit | null; exp: Fit | null; boot: Boot | null;
  arpdau: number; horizon: number; show: 'power' | 'exp' | 'both'; truth: boolean;
}

const CHUNK = 50, MIN_PLAYERS = 5;

export const SANDBOX_PARAMS: ParamDef[] = [
  { id: 'ksztalt', label: 'Kształt prawdziwej krzywej', kind: 'choice', default: 'power', options: [{ value: 'power', label: 'potęgowa' }, { value: 'exponential', label: 'wykładnicza' }] },
  { id: 'a', label: 'Poziom a prawdziwej krzywej', kind: 'slider', default: TRUE_A, min: 0.2, max: 0.6, step: 0.05, format: (v) => fmtFixed(v, 2) },
  { id: 'b', label: 'Tempo spadku b prawdziwej krzywej', help: `Dla krzywej wykładniczej to tempo liczone na ${EXP_SCALE} dni.`, kind: 'slider', default: TRUE_B, min: 0.2, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  { id: 'gracze', label: 'Graczy dziennie', kind: 'slider', default: PER_DAY, min: MIN_PLAYERS, max: 200, step: 1, scale: 'log', values: [MIN_PLAYERS, 10, 20, 50, 100, 200], format: (v) => fmtInt(v) },
  { id: 'dni', label: 'Dni danych', kind: 'slider', default: TODAY, min: 10, max: DRAW_DAYS, step: 1, format: (v) => fmtInt(v) },
  { id: 'horyzont', label: 'Horyzont [dni]', kind: 'slider', default: HORIZON, min: 30, max: 365, step: 5, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
  { id: 'przychod', label: 'Przychód aktywnego [zł dziennie]', kind: 'slider', default: ARPDAU, min: 0.05, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
  { id: 'model', label: 'Dopasowana krzywa', kind: 'choice', default: 'both', options: [{ value: 'power', label: 'potęgowa' }, { value: 'exp', label: 'wykładnicza' }, { value: 'both', label: 'obie' }] },
  { id: 'prawda', label: 'Pokaż prawdę', kind: 'toggle', default: false },
];

export function stateFromParams(env: Env): SandboxState {
  const p = env.params, days = Math.round(Number(p.dni));
  const cfg: WorldCfg = { perDay: Math.round(Number(p.gracze)), cohorts: days, shape: String(p.ksztalt) as Shape, a: Number(p.a), b: Number(p.b) };
  const world = worldFor(env, cfg), counts = countsOf(world, days);
  return {
    cfg, world, today: days, counts, power: fitFromCounts(counts.atRisk, counts.active, 'power'), exp: fitFromCounts(counts.atRisk, counts.active, 'exponential'), boot: null,
    arpdau: Number(p.przychod), horizon: Math.round(Number(p.horyzont)), show: String(p.model) as SandboxState['show'], truth: Boolean(p.prawda),
  };
}

const models = (s: SandboxState): Array<{ key: 'power' | 'exp'; fit: Fit | null; name: string; shape: Shape }> => [
  ...(s.show !== 'exp' ? [{ key: 'power' as const, fit: s.power, name: 'potęgowa', shape: 'power' as Shape }] : []),
  ...(s.show !== 'power' ? [{ key: 'exp' as const, fit: s.exp, name: 'wykładnicza', shape: 'exponential' as Shape }] : []),
];

function sandboxScene(s: SandboxState) {
  const xMax = Math.max(s.horizon, s.today), solidTo = Math.min(s.today - 1, s.horizon - 1), to = s.horizon - 1;
  const ms = models(s).filter((m) => m.fit);
  const o: ChartOpts = {
    w: s.world, today: s.today, xMax, counts: s.counts,
    curves: ms.map((m) => ({ key: m.key, fit: m.fit!, color: m.key === 'power' ? 'orange' : 'neutral', solidTo, to })),
    bands: s.boot ? ms.map((m) => ({ key: `pas-${m.key}`, params: s.boot![m.key], model: m.shape, color: m.key === 'power' ? 'orangeSoft' : 'neutral', opacity: m.key === 'power' ? 0.8 : 0.3, to })) : [],
    truth: s.truth ? { cfg: s.cfg, to } : null,
    legend: [{ text: '● dane (większa = więcej graczy)', color: 'blue' }, ...ms.map((m) => ({ text: `— krzywa ${m.name}`, color: m.key === 'power' ? 'orange' as const : 'neutral' as const })), ...(s.truth ? [{ text: '— prawda', color: 'accent' as const }] : [])],
    caption: s.boot ? `Pas: środkowe ${HIGH_PCT - LOW_PCT}% krzywych z prób bootstrapowych.` : 'Bez przedziału: uruchom „Bootstrap”. Krzywa ciągła to dni danych, przerywana — przedłużenie.',
  };
  return sceneOf(o);
}

const zl = (v: number): string => `${fmtFixed(v, 2)} zł`;

function readouts(s: SandboxState): Readout[] {
  const out: Readout[] = [];
  for (const m of models(s)) {
    if (!m.fit) { out.push({ label: `krzywa ${m.name}`, text: 'za mało dni z retencją > 0' }); continue; }
    out.push({ label: `krzywa ${m.name}: a i b`, text: `a = ${fmtFixed(m.fit.a, 2)}, b = ${fmtFixed(m.fit.b, m.key === 'power' ? 2 : 3)}` });
    const v = ltvOf(m.fit, s.horizon, s.arpdau), iv = s.boot ? ltvInterval(s.boot[m.key], m.shape, s.horizon, s.arpdau) : null;
    out.push({ label: `LTV ${fmtCount(s.horizon, 'dzień', 'dni', 'dni')}, krzywa ${m.name}`, text: iv ? `${zl(v)} [${fmtFixed(iv[0], 2)}; ${fmtFixed(iv[1], 2)}]` : `${zl(v)} (bez przedziału)`, value: v, strong: true });
  }
  if (s.truth) out.push({ label: `prawda: LTV ${fmtCount(s.horizon, 'dzień', 'dni', 'dni')}`, text: zl(truthLtv(s.cfg, s.horizon, s.arpdau)), value: truthLtv(s.cfg, s.horizon, s.arpdau), tag: 'prawda' });
  const nv = naiveAverage(s.world, s.today, s.arpdau);
  out.push({ label: 'średni przychód do dziś (naiwnie)', text: zl(nv.mean), value: nv.mean });
  let used = 0, zero = 0;
  for (let t = 1; t < s.counts.atRisk.length; t++) if (s.counts.atRisk[t] >= MIN_AT_RISK) { if (s.counts.active[t] > 0) used++; else zero++; }
  out.push({ label: 'dni w dopasowaniu', text: `${fmtInt(used)} (dni z mniej niż ${fmtCount(MIN_AT_RISK, 'graczem', 'graczami', 'graczami')} pomijamy)` });
  if (zero > 0) out.push({ label: 'uwaga: dni z zerową retencją', text: `${fmtInt(zero)} — nie mają logarytmu, więc wypadają z dopasowania, a krzywa może wyjść za wysoko` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  init: stateFromParams,
  view: sandboxScene,
  readouts,
  actions: [{
    id: 'bootstrap', label: `Bootstrap ${RESAMPLES} prób`,
    *run(s, env) {
      const rng = env.rng(STREAM_BOOT);
      let boot = emptyBoot();
      for (let done = 0; done < RESAMPLES; done += CHUNK) {
        boot = bootstrapChunk(s.world, s.today, rng, Math.min(CHUNK, RESAMPLES - done), boot);
        if (done + CHUNK < RESAMPLES) yield { ...s, boot };
      }
      return { ...s, boot };
    },
    progress: (s) => (s.boot ? s.boot.power.a.length / RESAMPLES : 0),
  }],
  intro: `Zmieniaj prawdziwą krzywą, liczbę graczy i dni danych (ziarno: pole „Ziarno” pod sceną), a potem kliknij „Bootstrap”, żeby zobaczyć przedział. Ustawienia domyślne dają liczby z kroków. Ustaw „Dni danych” na ${DRAW_DAYS}: obie dopasowane krzywe dają wtedy podobne LTV ${HORIZON} dni, bo prawie nic nie trzeba już przewidywać. Zejdź do ${MIN_PLAYERS} graczy dziennie: kropki z dalekich dni skaczą, a przy części ziaren pojawia się uwaga o dniach z zerową retencją, które wypadają z dopasowania.`,
};
