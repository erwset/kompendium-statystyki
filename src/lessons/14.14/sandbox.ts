import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, ParamDef, Params, Readout } from '../../engine/types';
import type { Penalty } from '../../stats/predict';
import { CV_MAX, DEFAULT_OPTS, GRID, IDX_DEFAULT, RATIO, col, kindOf, pathOf, studyOf, type Opts, type Study } from './model';
import { TALL, coefTable, fLam, fLoss, pathScene } from './scene';

export const SB = { kara: 'kara', metoda: 'metoda', std: 'standaryzacja', gracze: 'gracze', rho: 'rho', platacy: 'platacy', szum: 'szum', podzial: 'podzial', prawda: 'prawda' };
export const optsOf = (p: Params): Opts => ({
  players: Number(p[SB.gracze]), rho: Number(p[SB.rho]), payer: Number(p[SB.platacy]) / 100, noise: Number(p[SB.szum]), seconds: false,
  standardize: p[SB.std] !== false, groups: p[SB.podzial] === 'gracze',
});
const penaltyOf = (p: Params): Penalty => (p[SB.metoda] === 'grzbietowa' ? 'ridge' : 'lasso');
const features = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'cecha' : n >= 2 && n <= 4 ? 'cechy' : 'cech'}`;

export const sandboxParams: ParamDef[] = [
  { id: SB.kara, label: 'kara', help: `Siła kary λ jako numer na siatce: od λmax po lewej do λmax / ${fmtInt(1 / RATIO)} po prawej.`, kind: 'slider', default: IDX_DEFAULT, min: 0, max: GRID - 1, step: 1, format: (v) => `${fmtNum(Math.pow(RATIO, v / (GRID - 1)), 3)} × λmax` },
  { id: SB.metoda, label: 'metoda', kind: 'choice', default: 'lasso', options: [{ value: 'lasso', label: 'lasso' }, { value: 'grzbietowa', label: 'grzbietowa' }] },
  { id: SB.std, label: 'standaryzacja', help: 'Wyłączona: kara działa na współczynniki w jednostkach cech.', kind: 'toggle', default: DEFAULT_OPTS.standardize },
  { id: SB.gracze, label: 'liczba graczy', kind: 'slider', default: DEFAULT_OPTS.players, values: [200, 500, 1000, 2000, 5000, 10000, 20000], format: (v) => fmtInt(v) },
  { id: SB.rho, label: 'korelacja bliźniaka z Areną', help: 'Jak bardzo „mecze w Arenie” powtarzają „minuty w Arenie”.', kind: 'slider', default: DEFAULT_OPTS.rho, min: 0, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
  { id: SB.platacy, label: 'udział płacących', kind: 'slider', default: DEFAULT_OPTS.payer * 100, min: 1, max: 50, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` },
  { id: SB.szum, label: 'liczba cech-szumu', help: 'Cechy bez żadnego wpływu na odejście; pierwszą są „minuty w Holu”.', kind: 'slider', default: DEFAULT_OPTS.noise, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
  { id: SB.podzial, label: 'podział walidacji', help: 'Tu każdy gracz ma jeden wiersz, więc oba podziały mają ten sam sens; różnica pojawi się w lekcji 14.16.', kind: 'choice', default: 'wiersze', options: [{ value: 'wiersze', label: 'po wierszach' }, { value: 'gracze', label: 'po graczach' }] },
  { id: SB.prawda, label: 'prawda świata', kind: 'toggle', default: false },
];

/** Zgodność z prawdą przy numerze kary: ile cech bez wpływu zostało i ile z wpływem wypadło (para Arena / mecze liczy się jako jedna cecha z wpływem). */
export function truthMatch(s: Study, pen: Penalty, idx: number): { noiseKept: number; noiseAll: number; realKept: number; realAll: number } {
  const row = pathOf(s, pen)[idx], on = (id: string): boolean => { const j = col(s, id); return j >= 0 && Math.abs(row.pen[j]) > 1e-9; };
  const copy = s.opts.rho >= 0.3;
  const noiseIds = s.data.ids.filter((id) => kindOf(id) === 'noise' || (id === 'mecze' && !copy));
  const realIds = ['sesja', 'slaby', 'platacy'];
  return {
    noiseKept: noiseIds.filter(on).length, noiseAll: noiseIds.length,
    realKept: realIds.filter(on).length + (on('arena') || (copy && on('mecze')) ? 1 : 0), realAll: realIds.length + 1,
  };
}

function readouts(env: Env): Readout[] {
  const o = optsOf(env.params), s = studyOf(env, o), pen = penaltyOf(env.params), idx = Number(env.params[SB.kara]), path = pathOf(s, pen), cv = s.cv(pen);
  const m = truthMatch(s, pen, idx), best = cv.rows[cv.best], one = cv.rows[cv.oneSe], row = cv.rows[idx];
  const out: Readout[] = [
    { label: 'niezerowe współczynniki', text: `${fmtInt(path[idx].nonzero)} z ${fmtInt(s.data.ids.length)}`, value: path[idx].nonzero, strong: true },
    { label: 'kara λ', text: fLam(path[idx].lambda), value: path[idx].lambda },
    { label: 'błąd walidacji przy tej karze', text: `${fLoss(row.mean)} ± ${fLoss(row.se)}`, value: row.mean, tag: 'cv' },
    { label: 'najmniejszy błąd walidacji', text: `${fLoss(best.mean)} przy λ = ${fLam(best.lambda)} (${features(path[cv.best].nonzero)})`, value: best.mean, tag: 'cv' },
    { label: 'reguła jednego błędu standardowego', text: `λ = ${fLam(one.lambda)} (${features(path[cv.oneSe].nonzero)}), błąd ${fLoss(one.mean)}`, value: one.lambda, tag: 'cv' },
    { label: 'cechy bez wpływu, które zostały', text: `${fmtInt(m.noiseKept)} z ${fmtInt(m.noiseAll)}`, value: m.noiseKept },
    { label: 'cechy z wpływem, które wypadły', text: `${fmtInt(m.realAll - m.realKept)} z ${fmtInt(m.realAll)}`, value: m.realAll - m.realKept },
    { label: 'płacący w próbie', text: `${fmtInt(s.data.payers)} z ${fmtInt(s.data.n)}`, value: s.data.payers },
  ];
  if (col(s, 'mecze') >= 0) out.push({ label: 'korelacja bliźniaka z Areną', text: fmtFixed(s.data.corr, 2), value: s.data.corr });
  if (s.data.n > CV_MAX) out.push({ label: 'walidacja liczona na', text: `pierwszych ${fmtInt(CV_MAX)} graczach`, value: CV_MAX });
  return out;
}

export const sandbox: Demo<{ key: string }> = {
  params: sandboxParams,
  init: (env) => ({ key: JSON.stringify(optsOf(env.params)) }),
  view: (_d, env) => {
    const o = optsOf(env.params), s = studyOf(env, o), pen = penaltyOf(env.params), idx = Number(env.params[SB.kara]);
    return pathScene({
      study: s, layout: TALL, penalty: pen, idx, reveal: GRID - 1, cv: s.cv(pen),
      table: coefTable({ study: s, penalty: pen, idx, truth: env.params[SB.prawda] === true }),
      caption: 'Ścieżka współczynników, pod nią błąd walidacji krzyżowej. Pionowa linia pokazuje wybraną karę.',
    });
  },
  readouts: (_d, env) => readouts(env),
  intro: 'Przesuwaj suwak „kara” i patrz, które współczynniki zostają. Potem zmień liczbę graczy, korelację bliźniaka, udział płacących albo liczbę cech-szumu (pole „Ziarno” pod sceną daje nowe losowanie). Wyłącz standaryzację i zobacz, jak zmienia się kolejność. Przy dużej liczbie graczy i cech przeliczenie trwa kilka sekund.',
};

