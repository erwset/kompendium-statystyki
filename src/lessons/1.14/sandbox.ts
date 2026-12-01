/**
 * Lekcja 1.14 — piaskownica: udziały słabego sprzętu przed i po, poprawa osobno w każdej klasie, liczby sesji,
 * szum kwantylowy albo losowy, warstwy złożone albo rozdzielone. Przy ustawieniach domyślnych — te same sesje co kroki.
 *
 * Rozkład zmiany liczony z udziałami „przed” jako odniesieniem: zmiana wewnątrz warstw = „po przy składzie przed” − przed,
 * efekt składu = reszta = (udział słabego po − przed) × (słaby po − mocny po). Przy innym odniesieniu części wyszłyby
 * inne (lekcja 11.12) — mówi o tym wstęp i odczyt.
 */
import { fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout } from '../../engine/types';
import { DEFAULT_CFG, IMP_SLIDER, N_SLIDER, SHARE_STEP, STREAM_MAIN, EMPTY_LAYER_TEXT, compare, drawData, hasEmptyLayer, type Cfg, type Compare, type Data, type Noise } from './model';
import { CAM_OBLIQUE, T, f1, fc, fixedFormula, mainScene, meanT, overallFormula, sc, share, signed } from './scene';

export interface SandboxState {
  cfg: Cfg;
  data: Data;
  cmp: Compare;
  folded: boolean;
}

const num = (env: Env, id: string, fallback: number): number => (typeof env.params[id] === 'number' ? (env.params[id] as number) : fallback);

function init(env: Env): SandboxState {
  const cfg: Cfg = {
    nB: num(env, 'sesjePrzed', DEFAULT_CFG.nB),
    nA: num(env, 'sesjePo', DEFAULT_CFG.nA),
    shareB: num(env, 'udzialPrzed', DEFAULT_CFG.shareB),
    shareA: num(env, 'udzialPo', DEFAULT_CFG.shareA),
    impW: num(env, 'poprawaSlaby', DEFAULT_CFG.impW),
    impS: num(env, 'poprawaMocny', DEFAULT_CFG.impS),
    noise: (env.params.szum === 'los' ? 'los' : 'kwantyl') as Noise,
  };
  const data = drawData(cfg, env.rng(STREAM_MAIN));
  return { cfg, data, cmp: compare(data, cfg), folded: env.params.zloz === true };
}

function verdict(c: Compare): string {
  if (hasEmptyLayer(c)) return EMPTY_LAYER_TEXT;
  if (c.paradox) return `tak: w obu warstwach ${c.dW < 0 ? 'poprawa' : 'pogorszenie'}, a całość pokazuje ${c.total > 0 ? 'pogorszenie' : 'poprawę'}`;
  return 'nie';
}

function formulas(s: SandboxState): LiveFormula[] {
  const c = s.cmp;
  return [
    overallFormula(c, 0),
    overallFormula(c, 1),
    fixedFormula(c),
    {
      result: T('efekt składu', c.comp, sc(c, c.comp), 'efekt-skladu'),
      expr: ['(', share(c, 1, true), '−', share(c, 0, true), ')', '×', '(', meanT(c, 1, true), '−', meanT(c, 1, false), ')'],
      note: 'Odniesieniem są udziały przed: zmiana wewnątrz warstw to „po przy składzie przed” minus średnia przed, a efekt składu — reszta zmiany całości.',
    },
    {
      result: T('zmiana całości', c.total, sc(c, c.total), 'razem'),
      expr: [T('efekt składu', c.comp, fc(c, c.comp), 'efekt-skladu'), '+', T('zmiana wewnątrz warstw', c.within, fc(c, c.within), 'wewnatrz')],
    },
  ];
}

function readouts(s: SandboxState): Readout[] {
  const c = s.cmp;
  const layer = (empty: boolean, d: number): string => (empty ? 'brak sesji w jednym z okresów' : `${signed(d, 1)} ms`);
  return [
    { label: 'średnia całości przed / po', text: `${fc(c, c.before)} / ${fc(c, c.after)} ms` },
    { label: 'zmiana całości', text: `${sc(c, c.total)} ms`, value: c.total, tag: 'razem' },
    { label: 'zmiana: słaby sprzęt', text: layer(c.empty.Bw || c.empty.Aw, c.dW), ...(c.empty.Bw || c.empty.Aw ? {} : { value: c.dW }), tag: 'slaby' },
    { label: 'zmiana: mocny sprzęt', text: layer(c.empty.Bs || c.empty.As, c.dS), ...(c.empty.Bs || c.empty.As ? {} : { value: c.dS }), tag: 'mocny' },
    { label: 'efekt składu', text: `${sc(c, c.comp)} ms`, value: c.comp, tag: 'efekt-skladu' },
    { label: 'zmiana wewnątrz warstw (skład przed)', text: `${sc(c, c.within)} ms`, value: c.within, tag: 'wewnatrz' },
    { label: 'po przy składzie przed', text: `${fc(c, c.fixedMix)} ms`, value: c.fixedMix, tag: 'staly' },
    { label: 'paradoks', text: verdict(c), strong: true },
  ];
}

const pctFmt = (v: number): string => fmtPct(v);
const msFmt = (v: number): string => `${signed(v, 1)} ms`;

export const sandbox: Demo<SandboxState> = {
  intro:
    'Zmieniaj skład i build osobno. Szukaj ustawień, przy których w obu warstwach jest poprawa, a całość pokazuje pogorszenie — i odwrotnie. Gdy poprawy w klasach są różne, rozkład zmiany zależy od wybranego odniesienia: tu są nim udziały sprzed wdrożenia (inne odniesienia — lekcja 11.12). Szum losowy pokazuje, że przy małej liczbie sesji średnie warstw same skaczą.',
  params: [
    { id: 'udzialPrzed', label: 'Udział słabego sprzętu przed', kind: 'slider', default: DEFAULT_CFG.shareB, min: 0, max: 1, step: SHARE_STEP, format: pctFmt },
    { id: 'udzialPo', label: 'Udział słabego sprzętu po', kind: 'slider', default: DEFAULT_CFG.shareA, min: 0, max: 1, step: SHARE_STEP, format: pctFmt },
    { id: 'poprawaSlaby', label: 'Poprawa buildu: słaby sprzęt', help: 'O ile ms build skraca klatkę na słabym sprzęcie (ujemna — wydłuża).', kind: 'slider', default: DEFAULT_CFG.impW, ...IMP_SLIDER, format: msFmt },
    { id: 'poprawaMocny', label: 'Poprawa buildu: mocny sprzęt', help: 'O ile ms build skraca klatkę na mocnym sprzęcie (ujemna — wydłuża).', kind: 'slider', default: DEFAULT_CFG.impS, ...IMP_SLIDER, format: msFmt },
    { id: 'sesjePrzed', label: 'Liczba sesji przed', kind: 'slider', default: DEFAULT_CFG.nB, ...N_SLIDER },
    { id: 'sesjePo', label: 'Liczba sesji po', kind: 'slider', default: DEFAULT_CFG.nA, ...N_SLIDER },
    {
      id: 'szum',
      label: 'Szum',
      kind: 'choice',
      default: 'kwantyl',
      options: [
        { value: 'kwantyl', label: 'kwantylowy (średnie warstw dokładne)' },
        { value: 'los', label: 'losowy' },
      ],
    },
    { id: 'zloz', label: 'Złóż warstwy', kind: 'toggle', default: false },
  ],
  init,
  view: (s) =>
    mainScene({
      data: s.data,
      cmp: s.cmp,
      split: !s.folded,
      means: 'warstwy',
      counts: true,
      table: 'staly',
      waterfall: false,
      camera: CAM_OBLIQUE,
      caption: `Warstwa tylna: słaby sprzęt, przednia: mocny. Średnie warstw: słaby ${f1(s.cmp.mBw)} → ${f1(s.cmp.mAw)} ms, mocny ${f1(s.cmp.mBs)} → ${f1(s.cmp.mAs)} ms.`,
    }),
  formulas: (s) => formulas(s),
  readouts: (s) => readouts(s),
};
