/**
 * 14.13 — piaskownica: pewność modelu, przesunięcie logarytmu kursu, liczba graczy i koszyków, rodzaj koszyków,
 * poprawka Platta (na odłożonych albo tych samych graczach). Odczyty: AUC, błąd kalibracji, wynik Briera, a i b Platta, koszt decyzji.
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import { BINS, D_AB, D_AUC, D_COST, D_SCORE, K_OVER, N_EVAL, T_COST, build, type Built, type ModelOpts, type PlattMode, type Strategy } from './model';
import { TALL, fr, resultScene } from './scene';

export const N_VALUES = [200, 500, 1000, 2000, 5000, 10_000, 20_000];

export interface SandboxState { opts: ModelOpts; built: Built }

export function sandboxOpts(p: Record<string, unknown>): ModelOpts {
  const platt: PlattMode = p.poprawka === true ? (p.dane === 'same' ? 'same' : 'hold') : 'none';
  return { k: Number(p.k), shift: Number(p.przesuniecie), platt, n: Number(p.n), bins: Number(p.koszyki), strategy: (p.rodzaj === 'quantile' ? 'quantile' : 'uniform') as Strategy };
}

/** Nazwa modelu w legendzie: pewność, przesunięcie, poprawka. */
export function modelName(o: ModelOpts): string {
  const parts = [`k = ${fmtFixed(o.k, 2)}`];
  if (o.shift !== 0) parts.push(`przesunięcie ${fmtSigned(o.shift, 1)}`);
  if (o.platt !== 'none') parts.push('po poprawce Platta');
  return parts.join(', ');
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'k', label: 'Pewność modelu k', help: 'Model mnoży logarytm kursu prawdziwej szansy przez k: 1 to skalibrowany, powyżej 1 zbyt pewny, poniżej 1 zbyt ostrożny.', kind: 'slider', default: K_OVER, min: 0.25, max: 4, step: 0.05, scale: 'log', format: (v) => fmtFixed(v, 2) },
    { id: 'przesuniecie', label: 'Przesunięcie logarytmu kursu', help: 'Dodatnie zawyża szanse wszystkich graczy, ujemne zaniża.', kind: 'slider', default: 0, min: -1, max: 1, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: N_EVAL, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'koszyki', label: 'Liczba koszyków', kind: 'slider', default: BINS, min: 5, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'rodzaj', label: 'Koszyki', kind: 'choice', default: 'uniform', options: [{ value: 'uniform', label: 'równej szerokości' }, { value: 'quantile', label: 'równej liczności' }] },
    { id: 'poprawka', label: 'Poprawka Platta', help: 'Poprawia szanse krzywą S dopasowaną do logarytmu kursu szansy modelu.', kind: 'toggle', default: false },
    { id: 'dane', label: 'Platt dopasowany na', help: 'Działa przy włączonej poprawce Platta.', kind: 'choice', default: 'hold', options: [{ value: 'hold', label: 'odłożonych graczach' }, { value: 'same', label: 'tych samych graczach' }] },
  ],
  init: (env) => {
    const opts = sandboxOpts(env.params);
    return { opts, built: build(env, opts) };
  },
  view: (d) => resultScene(TALL, d.built, `${modelName(d.opts)}`,
    d.opts.strategy === 'quantile' ? 'Koszyki równej liczności: w każdym tyle samo graczy, więc szerokość koszyka zależy od gęstości wyników.' : 'Kulki leżą na przekątnej, gdy model jest skalibrowany. Przerywana linia: próg z kosztów.'),
  readouts: (d): Readout[] => {
    const r = d.built.result, fit = d.built.fit;
    const out: Readout[] = [
      { label: 'AUC', text: fmtFixed(r.auc, D_AUC), value: r.auc },
      { label: 'średni błąd kalibracji', text: fmtFixed(r.ece, D_SCORE), value: r.ece, strong: true },
      { label: 'wynik Briera', text: fmtFixed(r.brier, D_SCORE), value: r.brier },
      { label: `koszt decyzji przy progu ${fr(T_COST)}`, text: `${fmtFixed(r.cost, D_COST)} zł`, value: r.cost },
      { label: 'odsetek wskazanych', text: fr(r.flagged), value: r.flagged },
    ];
    if (fit) out.push({ label: 'a Platta', text: fmtFixed(fit.a, D_AB), value: fit.a }, { label: 'b Platta', text: fmtFixed(fit.b, D_AB), value: fit.b });
    else out.push({ label: 'a i b Platta', text: 'poprawka wyłączona' });
    return out;
  },
  intro: `Zacznij od k = ${fmtNum(K_OVER)} i przesuń k do 1: kulki wchodzą na przekątną, a błąd kalibracji spada. Potem zmień przesunięcie logarytmu kursu (model zawyżający albo zaniżający wszystkie szanse), zmniejsz liczbę graczy i zmieniaj ziarno (pole „Ziarno” pod sceną): kulki w małych koszykach skaczą. Włącz poprawkę Platta i przełącz „Platt dopasowany na” na tych samych graczach: ocena poprawki na danych, na których ją dopasowano, bywa zbyt optymistyczna (lekcja 14.16).`,
};
