import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, LiveFormula } from '../../engine/types';
import { ADVANTAGE, DIRECT, EFFECT, ENTH, F_RULE, N, STAY, STAY_WEAK, DIRECT_TRAP, analyze, drawPlayers, type Stats, type World } from './model';
import { LOOKS, fmtF, sceneOf, timeDom } from './scene';

export const STAY_VALUES = [0, STAY_WEAK * 100, 10, 25, 50, STAY * 100, 90, 100];
export const worldOf = (env: Env): World => ({
  n: Number(env.params.n), enth: Number(env.params.enth) / 100, stay: Number(env.params.stay) / 100,
  adv: Number(env.params.adv), effect: Number(env.params.effect), direct: Number(env.params.direct),
});
const f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);

export interface SandboxState { w: World; st: Stats }

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'enth', label: 'udział zapaleńców', kind: 'slider', default: Math.round(ENTH * 100), min: 0, max: 60, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'stay', label: 'ilu pozostałych zostawia domyślne wysokie', kind: 'slider', default: STAY * 100, values: STAY_VALUES, format: (v) => `${fmtInt(Math.round(v))}%` },
    { id: 'effect', label: 'efekt cieni [min]', kind: 'slider', default: EFFECT, min: -5, max: 5, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'adv', label: 'przewaga zapaleńców [min]', kind: 'slider', default: ADVANTAGE, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'liczba graczy', kind: 'slider', default: N, min: 500, max: 20000, step: 500, format: (v) => fmtInt(v) },
    { id: 'direct', label: 'błąd zmienił też jasność [min]', help: 'Bezpośredni wpływ parzystości na długość sesji, obok cieni.', kind: 'slider', default: DIRECT, min: -2, max: 2, step: 0.5, format: (v) => fmtSigned(v, 1) },
  ],
  init: (env) => { const w = worldOf(env); return { w, st: analyze(drawPlayers(env, w)) }; },
  view: (s) => sceneOf(s.st, { ...LOOKS[5], tDom: timeDom(s.st), truth: s.w.effect }),
  formulas: (s): LiveFormula[] => s.st.est === null ? [] : [{
    result: { label: 'efekt wysokich cieni na czas sesji (min)', value: s.st.est, text: f1(s.st.est) },
    expr: [{ label: 'wpływ parzystości na czas sesji (min)', value: s.st.dTime, text: f2(s.st.dTime) }, '/', { label: 'wpływ parzystości na odsetek z wysokimi cieniami', value: s.st.dShare, text: f3(s.st.dShare) }],
  }],
  readouts: (s) => {
    const a = s.st, iv = a.est === null ? 'brak: odsetki są równe' : `${f1(a.est)} min, od ${f1(a.lo as number)} do ${f1(a.hi as number)}`;
    return [
      { label: 'naiwna różnica (wysokie − niskie cienie)', text: a.naive === null ? 'brak: jedna z grup jest pusta' : `${fmtSigned(a.naive, 2)} min`, value: a.naive ?? undefined },
      { label: 'różnica odsetków (nieparzyści − parzyści)', text: `${f1(a.dShare * 100)} punktu procentowego`, value: a.dShare },
      { label: 'różnica czasu sesji (nieparzyści − parzyści)', text: `${fmtSigned(a.dTime, 2)} min`, value: a.dTime },
      { label: 'iloraz z przedziałem', text: iv, value: a.est ?? undefined, strong: true },
      { label: `F pierwszego etapu (reguła: powyżej ${fmtInt(F_RULE)})`, text: `${fmtF(a.f)}${a.f > F_RULE ? '' : ', instrument słaby'}`, value: a.f },
      { label: 'prawda (tylko w symulacji)', text: `${f1(s.w.effect)} min`, value: s.w.effect },
    ];
  },
  intro: `Domyślne ustawienia to świat z kroków: ${fmtInt(N)} graczy, zapaleńcy ${fmtPct(ENTH)}, część pozostałych zostawia domyślne wysokie cienie, prawdziwy efekt cieni ${fmtFixed(EFFECT, 1)} min. Zmniejsz „ilu pozostałych zostawia domyślne wysokie” do ${fmtInt(STAY_WEAK * 100)}% i zmieniaj ziarno (pole „Ziarno” pod sceną): iloraz zaczyna skakać. Ustaw „błąd zmienił też jasność” na ${fmtSigned(DIRECT_TRAP, 1)} i patrz, jak iloraz odchodzi od prawdy. Zerowy udział zapaleńców usuwa naiwne obciążenie, a „liczba graczy” zawęża przedział.`,
};
