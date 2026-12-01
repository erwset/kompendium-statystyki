import { fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Demo, ParamDef, Readout } from '../../engine/types';
import {
  CLASS_NAMES, DESK_FPS, FPS_AFTER, FPS_BEFORE, LAPTOP_FPS, N_MIN, SHARES_AFTER, SHARES_BEFORE, adjusted, decompose, normShares, sampleTable, splitWeak,
  type Order, type Table,
} from './model';
import { domainOf, f2, fpsG, fullScene, partPcts } from './scene';

export const FOUR_LABEL = `${CLASS_NAMES.length + 1} grupy (laptop osobno)`;

export interface SandboxState { t: Table; truth: Table; order: Order; groups: boolean; random: boolean; four: boolean; equal: boolean; missing: string[] }

const share = (id: string, label: string, def: number): ParamDef => ({ id, label, kind: 'slider', default: def, min: 0, max: 100, step: 1, format: (v) => fmtInt(v), help: 'Waga udziału w czasie gry; trzy wagi okresu dzielimy przez ich sumę.' });
const fps = (id: string, label: string, def: number): ParamDef => ({ id, label, kind: 'slider', default: def, min: 30, max: 70, step: 0.5, format: (v) => `${fmtNum(v, 1)} FPS` });

export const SANDBOX_PARAMS: ParamDef[] = [
  { id: 'kolejnosc', label: 'Kolejność', kind: 'choice', default: 'kitagawa', options: [{ value: 'kitagawa', label: 'średnia obu (Kitagawa)' }, { value: 'sklad', label: 'skład najpierw' }, { value: 'wewnatrz', label: 'wewnątrz najpierw' }] },
  { id: 'widok', label: 'Wodospad', kind: 'choice', default: 'dwie', options: [{ value: 'dwie', label: 'dwie części' }, { value: 'grupy', label: 'po grupach' }] },
  { id: 'podzial', label: 'Podział', kind: 'choice', default: '3', options: [{ value: '3', label: `${CLASS_NAMES.length} klasy` }, { value: '4', label: FOUR_LABEL }] },
  { id: 'losowo', label: `Losuj minuty gry (${fmtInt(N_MIN)} na okres)`, kind: 'toggle', default: false },
  ...CLASS_NAMES.map((n, h) => share(`uB${h}`, `Udział przed: ${n}`, SHARES_BEFORE[h] * 100)),
  ...CLASS_NAMES.map((n, h) => share(`uA${h}`, `Udział po: ${n}`, SHARES_AFTER[h] * 100)),
  ...CLASS_NAMES.map((n, h) => fps(`fB${h}`, `FPS przed: ${n}`, FPS_BEFORE[h])),
  ...CLASS_NAMES.map((n, h) => fps(`fA${h}`, `FPS po: ${n}`, FPS_AFTER[h])),
];

export function sandboxState(params: Record<string, unknown>, env: Parameters<Demo<SandboxState>['init']>[0]): SandboxState {
  const num = (id: string): number => Number(params[id]);
  const sB = normShares([0, 1, 2].map((h) => num(`uB${h}`))), sA = normShares([0, 1, 2].map((h) => num(`uA${h}`)));
  let truth: Table = CLASS_NAMES.map((name, h) => ({ name, pB: sB.shares[h], pA: sA.shares[h], fB: num(`fB${h}`), fA: num(`fA${h}`) }));
  const four = params.podzial === '4';
  if (four) truth = splitWeak(truth);
  const random = Boolean(params.losowo), drawn = random ? sampleTable(truth, env) : { table: truth, missing: [] };
  const order = (['kitagawa', 'sklad', 'wewnatrz'].includes(String(params.kolejnosc)) ? params.kolejnosc : 'kitagawa') as Order;
  return { t: drawn.table, truth, order, groups: params.widok === 'grupy', random, four, equal: sB.equal || sA.equal, missing: drawn.missing };
}

export function sandboxReadouts(d: SandboxState): Readout[] {
  const p = decompose(d.t, d.order), pc = partPcts(p), adjB = adjusted(d.t, 'przed'), adjA = adjusted(d.t, 'po');
  const out: Readout[] = [
    { label: 'zmiana średniego FPS', text: f2(p.total), value: p.total, strong: true },
    { label: 'część skład', text: f2(p.compSum), value: p.compSum, tag: 'sklad' },
    { label: 'część wewnątrz', text: f2(p.withinSum), value: p.withinSum, tag: 'wewnatrz' },
    { label: 'udział w całej zmianie', text: pc ? `skład ${pc[0]} · wewnątrz ${pc[1]}` : p.total === 0 ? 'zmiana równa zero — brak udziałów' : 'części mają przeciwne znaki — procenty nie mają sensu' },
    { label: 'efekt z lekcji 11.11, skład przed', text: f2(adjB), value: adjB },
    { label: 'efekt z lekcji 11.11, skład po', text: f2(adjA), value: adjA },
  ];
  if (d.random) {
    const tp = decompose(d.truth, d.order);
    out.push({ label: 'bez losowania: skład / wewnątrz', text: `${f2(tp.compSum)} / ${f2(tp.withinSum)}` });
  }
  if (d.four) out.push({ label: `słaby sprzęt w podziale na ${CLASS_NAMES.length + 1} grupy`, text: `laptop ${fpsG(LAPTOP_FPS)} FPS, stacjonarny ${fpsG(DESK_FPS)} FPS w obu okresach (suwaki FPS słabego nie działają)` });
  if (d.equal) out.push({ label: 'uwaga', text: 'wszystkie wagi okresu = 0: przyjęto równe udziały' });
  if (d.missing.length > 0) out.push({ label: 'uwaga', text: `bez wylosowanych minut: ${fmtList(d.missing)} — przyjęto FPS z ustawień` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  init: (env) => sandboxState(env.params, env),
  view: (d) => {
    const p = decompose(d.t, d.order);
    const caption = `${d.random ? `Udziały i FPS z ${fmtInt(N_MIN)} wylosowanych minut gry w każdym okresie. ` : ''}${d.groups ? 'Klocki części rozbite na grupy.' : 'Dwie części: skład i wewnątrz.'}`;
    return fullScene(d.t, { parts: p, mode: d.groups ? 'groups' : 'two', domain: domainOf([p]) }, caption);
  },
  readouts: sandboxReadouts,
  intro: 'Suwaki udziałów to wagi: dzielimy je przez sumę, więc nie muszą dawać 100. Ustaw FPS po równe FPS przed w każdej klasie: część wewnątrz spada do zera, a całą zmianę robi skład. Przełącz „Kolejność”, żeby zobaczyć, jak każda kolejność dzieli wspólny kawałek, a przy ustawieniach lekcji przełącz „Podział” — rozbicie słabego sprzętu na laptopy i stacjonarne przenosi część zmiany z części wewnątrz do części skład.',
};
