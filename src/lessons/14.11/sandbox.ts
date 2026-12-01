import { NO_VALUE, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import type { ConfusionMatrix } from '../../stats/predict';
import {
  BONUS, LOSS, POP_N, T_LIB, accuracyOf, costCurve, costOf, costThreshold, drawPop, flagged, gridMatrices, precisionOf, recallOf,
  type Costs, type Curve, type Pop,
} from './model';
import { buildScene, fmtT, fmtZl } from './scene';

export interface SandboxState { pop: Pop; mats: ConfusionMatrix[]; curve: Curve; costs: Costs; k: number }

const num = (env: Env, id: string, d: number): number => (typeof env.params[id] === 'number' ? (env.params[id] as number) : d);
export const fmtR3 = (x: number): string => (Number.isFinite(x) ? fmtFixed(x, 3) : NO_VALUE);

/** Stan sceny z kosztami i populacją — wspólny dla piaskownicy i zadania-manipulacji. */
export function costState(env: Env, costs: Costs, n: number, weak: boolean, t: number): SandboxState {
  const pop = drawPop(env, n, weak);
  const mats = gridMatrices(pop);
  return { pop, mats, curve: costCurve(mats, costs), costs, k: Math.round(Math.min(1, Math.max(0, t)) * 100) };
}

export function costView(s: SandboxState, tableOn = true) {
  const cm = s.mats[s.k], t = cm.threshold;
  return buildScene({ pop: { pop: s.pop, threshold: t }, threshold: t, table: tableOn ? cm : null, cost: { curve: s.curve } });
}

export function costFormulaFull(s: SandboxState): LiveFormula {
  const cm = s.mats[s.k], c = s.costs, v = costOf(cm, c);
  return {
    result: { label: 'koszt łączny', value: v, text: fmtInt(Math.round(v)), tag: 'koszt' },
    expr: [
      { label: 'koszt bonusu', value: c.bonus, text: fmtInt(c.bonus) }, '×', { label: 'wskazani', value: flagged(cm), text: fmtInt(flagged(cm)), tag: 'wskazani' }, '+',
      { label: 'koszt utraty', value: c.loss, text: fmtInt(c.loss) }, '× (', { label: 'przeoczenia', value: cm.fn, text: fmtInt(cm.fn), tag: 'fn' }, '+',
      { label: '(1 − skuteczność)', value: 1 - c.eff, text: fmtFixed(1 - c.eff, 2) }, '×', { label: 'trafione', value: cm.tp, text: fmtInt(cm.tp), tag: 'tp' }, ')',
    ],
    note: c.eff < 1 ? 'Przy skuteczności poniżej 100% część trafionych i tak odchodzi: koszt jest średni, stąd zaokrąglenie.' : undefined,
  };
}

export const ratioReadout = (label: string, x: number): Readout => (Number.isFinite(x) ? { label, text: fmtR3(x), value: x } : { label, text: `${NO_VALUE} (0 / 0)` });

export function thresholdText(c: Costs): string {
  const t = costThreshold(c);
  return t > 1 ? 'powyżej 1 — bonus się nie opłaca' : fmtT(t);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'prog', label: 'Próg', kind: 'slider', default: T_LIB, min: 0, max: 1, step: 0.01, format: fmtT },
    { id: 'bonus', label: 'Koszt bonusu', kind: 'slider', default: BONUS, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)} zł` },
    { id: 'strata', label: 'Koszt utraty gracza', kind: 'slider', default: LOSS, min: 10, max: 200, step: 5, format: (v) => `${fmtInt(v)} zł` },
    { id: 'skutecznosc', label: 'Skuteczność bonusu', kind: 'slider', default: 1, min: 0, max: 1, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'gracze', label: 'Liczba graczy', kind: 'slider', default: POP_N, min: 200, max: 20000, step: 200, format: (v) => fmtInt(v) },
    { id: 'slabszy', label: 'Model słabszy', kind: 'toggle', default: false, help: 'Szum dodany do wyniku modelu: odchodzący i zostający bardziej się mieszają, a szanse przestają znaczyć to, co mówią (model jest zbyt pewny siebie).' },
  ],
  init: (env) => costState(env, { bonus: num(env, 'bonus', BONUS), loss: num(env, 'strata', LOSS), eff: num(env, 'skutecznosc', 1) }, num(env, 'gracze', POP_N), env.params.slabszy === true, num(env, 'prog', T_LIB)),
  view: (s) => costView(s),
  formulas: (s) => [costFormulaFull(s)],
  readouts: (s): Readout[] => {
    const cm = s.mats[s.k], n = s.pop.n, v = costOf(cm, s.costs);
    return [
      ratioReadout('precyzja', precisionOf(cm)),
      ratioReadout('czułość', recallOf(cm)),
      ratioReadout('trafność', accuracyOf(cm)),
      { label: 'odsetek wskazanych', text: fmtPct(flagged(cm) / n), value: flagged(cm) / n, tag: 'wskazani' },
      { label: 'koszt łączny', text: fmtZl(v), value: v, tag: 'koszt', strong: true },
      { label: 'koszt na gracza', text: `${fmtFixed(v / n, 2)} zł`, value: v / n },
      { label: 'próg z rachunku', text: thresholdText(s.costs) },
      { label: 'najtańszy próg na tych danych', text: `${fmtT(s.curve.best)} (${fmtZl(s.curve.bestCost)})`, tag: 'minimum' },
    ];
  },
  intro: 'Przesuwaj próg i patrz na kropkę na krzywej kosztu. Zmień koszt bonusu albo utraty — dno krzywej i próg z rachunku idą razem. Skuteczność poniżej 100% podnosi próg; „model słabszy” podnosi dno krzywej i odsuwa je od progu z rachunku, bo jego szanse nie są skalibrowane (lekcja 14.13). Ziarno zmienisz polem „Ziarno” pod sceną.',
};
