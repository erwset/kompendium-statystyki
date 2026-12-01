import { fmtFixed, fmtInt, fmtPct, fmtSigned, NO_VALUE } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { applyMissing, missingChances, type MissingMechanism } from '../../stats/missing';
import { DIGITS, STREAM_SANDBOX, STREAM_WEEKS, WORLD_CFG, buildWorld, summarize, type Summary, type World } from './model';
import { laneScene, weeksScene } from './scene';

export const WEEKS = 100;
const WEEK_CHUNK = 20;
const CRASH_SHARE_WEAK = WORLD_CFG.crashWeak / WORLD_CFG.nWeak, CRASH_SHARE_STRONG = WORLD_CFG.crashStrong / WORLD_CFG.nStrong;
const CRASH_BUMP_WEAK = WORLD_CFG.means[1] - WORLD_CFG.means[0];
const BASE_STRONG = WORLD_CFG.means[2];

export interface SandboxState {
  world: World;
  observed: readonly number[];
  sm: Summary;
  mech: MissingMechanism;
  showTruth: boolean;
  weeks: readonly number[] | null;
}

/** Świat piaskownicy: ta sama budowa co w krokach (domyślne suwaki dają dokładnie świat kroków). */
export function sandboxWorld(n: number, weakShare: number, diffMs: number): World {
  const nWeak = Math.round(n * weakShare), nStrong = n - nWeak;
  return buildWorld({
    nWeak, nStrong, crashWeak: Math.round(nWeak * CRASH_SHARE_WEAK), crashStrong: Math.round(nStrong * CRASH_SHARE_STRONG),
    means: [BASE_STRONG + diffMs, BASE_STRONG + diffMs + CRASH_BUMP_WEAK, BASE_STRONG, WORLD_CFG.means[3]], sds: WORLD_CFG.sds,
  });
}

const MECH_LABEL: Record<MissingMechanism, string> = { MCAR: 'zupełnie losowe', MAR: 'zależne od sprzętu', MNAR: 'zależne od wartości' };

function init(env: Env): SandboxState {
  const p = env.params;
  const world = sandboxWorld(Math.round(Number(p.n)), Number(p.share), Number(p.diff));
  const mech = String(p.mech) as MissingMechanism;
  const res = applyMissing(world.values, mech, { rate: Number(p.rate), strength: Number(p.strength), driver: world.weak }, env.rng(STREAM_SANDBOX));
  const observed = Array.from(res.observed);
  return { world, observed, sm: summarize(world.values, world.weak, observed), mech, showTruth: Boolean(p.truth), weeks: null };
}

const msText = (x: number): string => (Number.isFinite(x) ? `${fmtFixed(x, DIGITS)} ms` : NO_VALUE);
const pct = (a: number, b: number): Readout => (b > 0 ? { label: '', text: fmtPct(a / b), value: a / b } : { label: '', text: NO_VALUE });

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'mech', label: 'Mechanizm braków', kind: 'choice', default: 'MAR', options: [{ value: 'MCAR', label: 'zupełnie losowe' }, { value: 'MAR', label: 'zależne od sprzętu' }, { value: 'MNAR', label: 'zależne od wartości' }] },
    { id: 'rate', label: 'Odsetek braków', kind: 'slider', default: 0.19, min: 0, max: 0.6, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'strength', label: 'Siła zależności', help: '0 = braki zupełnie losowe; im więcej, tym mocniej brak zależy od sprzętu albo od wartości.', kind: 'slider', default: 0.8, min: 0, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'diff', label: 'Różnica sprzętu', help: 'O ile wolniejsze są sesje bez awarii na słabym sprzęcie.', kind: 'slider', default: 11, min: 0, max: 20, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'share', label: 'Udział słabego sprzętu', kind: 'slider', default: 0.3, min: 0.1, max: 0.6, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: 1000, min: 200, max: 5000, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) },
    { id: 'truth', label: 'Pokaż prawdę', kind: 'toggle', default: true },
  ],
  init,
  view: (s) => (s.weeks
    ? weeksScene(s.weeks, s.sm.truth, `Średnie z pełnych wierszy w ${fmtInt(s.weeks.length)} tygodniach, braki: ${MECH_LABEL[s.mech]}.`)
    : laneScene({
      rows: s.world, observed: s.observed, showTruth: s.showTruth,
      markers: { truth: s.showTruth ? s.sm.truth : null, cc: s.sm.cc, rew: s.sm.reweighted },
      caption: `Braki: ${MECH_LABEL[s.mech]}. Blade klocki nie mają wartości.`,
    })),
  readouts: (s) => {
    const { sm } = s;
    const out: Readout[] = [
      { ...pct(sm.missing, sm.n), label: 'braków ogółem' },
      { ...pct(sm.missWeak, sm.nWeak), label: 'braków: słaby sprzęt' },
      { ...pct(sm.missStrong, sm.nStrong), label: 'braków: mocny sprzęt' },
      { label: 'średnia z pełnych wierszy', text: msText(sm.cc), ...(Number.isFinite(sm.cc) ? { value: sm.cc } : {}), tag: 'pelne', strong: true },
      { label: 'po przeliczeniu na skład', text: msText(sm.reweighted), ...(Number.isFinite(sm.reweighted) ? { value: sm.reweighted } : {}), tag: 'sklad' },
      { label: 'prawda', text: msText(sm.truth), value: sm.truth, tag: 'prawda' },
      { label: 'obciążenie (z pełnych − prawda)', text: Number.isFinite(sm.cc) ? `${fmtSigned(sm.cc - sm.truth, DIGITS)} ms` : NO_VALUE },
    ];
    if (s.weeks && s.weeks.length > 0) {
      const m = s.weeks.reduce((a, b) => a + b, 0) / s.weeks.length;
      out.push({ label: `średnia z ${fmtInt(s.weeks.length)} tygodni`, text: msText(m), value: m, strong: true });
    }
    return out;
  },
  actions: [{
    id: 'tygodnie', label: `${fmtInt(WEEKS)} tygodni`,
    run: function* (s, env) {
      const p = env.params, rate = Number(p.rate), strength = Number(p.strength);
      const { values, weak } = s.world;
      const chances = s.mech === 'MCAR' ? new Float64Array(values.length).fill(rate) : missingChances(s.mech === 'MAR' ? weak : values, rate, strength);
      const r = env.rng(STREAM_WEEKS), weeks: number[] = [];
      while (weeks.length < WEEKS) {
        for (let k = 0; k < WEEK_CHUNK && weeks.length < WEEKS; k++) {
          let sum = 0, cnt = 0;
          for (let i = 0; i < values.length; i++) if (r.float() >= chances[i]) { sum += values[i]; cnt++; } // ten sam los co applyMissing
          weeks.push(cnt > 0 ? sum / cnt : s.sm.truth);
        }
        if (weeks.length < WEEKS) yield { ...s, weeks: [...weeks] };
      }
      return { ...s, weeks };
    },
    progress: (s) => (s.weeks ? s.weeks.length / WEEKS : 0),
  }],
  intro: `Wybierz mechanizm i przesuwaj suwaki. Linia ciągła to prawda, przerywana — średnia z pełnych wierszy, kropki — po przeliczeniu na skład sprzętu. Przycisk „${fmtInt(WEEKS)} tygodni” losuje braki od nowa ${fmtInt(WEEKS)} razy na tym samym świecie: przy brakach zupełnie losowych średnie skupiają się wokół prawdy, przy pozostałych, gdy siła zależności jest większa od zera, skupiają się z boku prawdy. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
};
