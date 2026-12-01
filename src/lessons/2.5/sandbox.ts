/**
 * Lekcja 2.5 — piaskownica: skład sprzętu (słaby i mocny suwakami, średni to reszta), szanse awarii w grupach,
 * liczba sesji i trzy widoki tych samych liczb: klocki / drzewo / tabela.
 *
 * Klocki z generatora Stacji w trybie dokładnym: liczebności grup metodą największych reszt, awarie zaokrąglone
 * do całych sesji. Obok liczb z klocków stoi rachunek bez zaokrągleń (prawdopodobieństwo całkowite).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import type { PerHardware } from '../../world';
import { CHANCES, CHANCE_MAX, CHANCE_STEP, HW_NAMES, N_VALUES, SESSIONS, SHARES_NOW, SHARE_STEP, composeShares, drawWorld, num, overall, paths, simpleMean, tally, type Tally } from './model';
import { HW_ID, chartMax, f2, f4, pct0, pct2, tableOverlay, treeOverlay, treeScene } from './scene';

export interface SandboxState {
  n: number;
  shares: PerHardware;
  clipped: boolean;
  chances: PerHardware;
  view: 'klocki' | 'drzewo' | 'tabela';
  hw: Uint8Array;
  crash: Uint8Array;
}

const LOC = ['słabym sprzęcie', 'średnim sprzęcie', 'mocnym sprzęcie'];
const GEN = ['słabego sprzętu', 'średniego sprzętu', 'mocnego sprzętu'];

function formulas(s: SandboxState, t: Tally): LiveFormula[] {
  const exact = overall(s.shares, s.chances);
  const p = paths(s.shares, s.chances);
  const expr: LiveFormula['expr'] = [];
  [0, 1, 2].forEach((k) => {
    if (k > 0) expr.push('+');
    expr.push({ label: `udział ${GEN[k]}`, value: s.shares[k], text: f2(s.shares[k]), tag: HW_ID[k] }, '×', { label: `szansa awarii na ${LOC[k]}`, value: s.chances[k], text: f2(s.chances[k]), tag: `awaria-${HW_ID[k]}` });
  });
  const blocks = t.total / t.n;
  const exactCrashes = [0, 1, 2].map((k) => t.sizes[k] * s.chances[k]);
  const rounded = exactCrashes.some((x, k) => Math.abs(x - t.crashes[k]) > 1e-9);
  return [
    { result: { label: 'szansa awarii', value: exact, text: f4(exact), tag: 'wynik' }, expr, note: `Ścieżki drzewa: ${p.map(f4).join(' + ')} = ${f4(exact)}, czyli ${pct2(exact)} sesji.` },
    {
      result: { label: 'awarie na klockach', value: t.total, text: fmtInt(t.total), tag: 'awaria' },
      expr: [0, 1, 2].flatMap((k) => [...(k > 0 ? ['+'] : []), { label: `awarie na ${LOC[k]}`, value: t.crashes[k], text: fmtInt(t.crashes[k]), tag: `awaria-${HW_ID[k]}` }]),
      ...(rounded
        ? { note: `Bez zaokrągleń: ${exactCrashes.map((x) => fmtNum(x, 2)).join(' + ')}. Sesji nie da się dzielić, więc w każdej grupie liczba awarii jest zaokrąglona do całych.` }
        : {}),
    },
    {
      result: { label: 'szansa awarii na klockach', value: blocks, text: f4(blocks), tag: 'awaria' },
      expr: [{ label: 'sesje z awarią', value: t.total, text: fmtInt(t.total), tag: 'awaria' }, '/', { label: 'wszystkie sesje', value: t.n, text: fmtInt(t.n), tag: 'sesje' }],
      note: f4(blocks) === f4(exact) ? 'Na klockach wychodzi to samo co z rachunku.' : 'Różnica wobec rachunku bierze się z zaokrąglania do całych sesji.',
    },
  ];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: SHARES_NOW[0], min: 0, max: 1, step: SHARE_STEP, format: (v) => pct0(v) },
    { id: 'mocny', label: 'Udział mocnego sprzętu', help: 'Średni sprzęt dostaje resztę do 100%. Gdy słaby i mocny razem przekraczają 100%, mocny dostaje tylko resztę.', kind: 'slider', default: SHARES_NOW[2], min: 0, max: 1, step: SHARE_STEP, format: (v) => pct0(v) },
    { id: 'szSlaby', label: 'Szansa awarii: słaby', kind: 'slider', default: CHANCES[0], min: 0, max: CHANCE_MAX, step: CHANCE_STEP, format: (v) => pct0(v) },
    { id: 'szSredni', label: 'Szansa awarii: średni', kind: 'slider', default: CHANCES[1], min: 0, max: CHANCE_MAX, step: CHANCE_STEP, format: (v) => pct0(v) },
    { id: 'szMocny', label: 'Szansa awarii: mocny', kind: 'slider', default: CHANCES[2], min: 0, max: CHANCE_MAX, step: CHANCE_STEP, format: (v) => pct0(v) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: SESSIONS, values: N_VALUES, format: fmtInt },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'klocki',
      options: [
        { value: 'klocki', label: 'klocki' },
        { value: 'drzewo', label: 'drzewo' },
        { value: 'tabela', label: 'tabela' },
      ],
    },
  ],
  intro:
    'Ustawiasz skład sprzętu i szanse awarii w grupach — scena składa z nich ogólny odsetek. Sprawdź: (1) przy jakim składzie wynik ogólny zbliża się do odsetka jednej grupy; (2) czy da się ustawić skład, przy którym wynik ogólny wypada poza przedział między najniższym a najwyższym odsetkiem grup; (3) kiedy średnia prosta zgadza się z wynikiem ogólnym.',
  init(env) {
    const c = composeShares(num(env.params.slaby, SHARES_NOW[0]), num(env.params.mocny, SHARES_NOW[2]));
    const chances: PerHardware = [num(env.params.szSlaby, CHANCES[0]), num(env.params.szSredni, CHANCES[1]), num(env.params.szMocny, CHANCES[2])];
    const n = num(env.params.n, SESSIONS);
    const v = env.params.widok;
    const w = drawWorld(env, c.shares, n, chances);
    return { n, shares: c.shares, clipped: c.clipped, chances, view: v === 'drzewo' || v === 'tabela' ? v : 'klocki', hw: w.hw, crash: w.crash };
  },
  view(s) {
    const w = { hw: s.hw, crash: s.crash };
    const t = tally(w);
    const exact = overall(s.shares, s.chances);
    const spec = treeScene({
      world: w,
      tally: t,
      colored: true,
      show: { groups: true, second: true, crashBand: true },
      texts: { title: `wszystkie sesje: ${fmtInt(t.n)}, z awarią: ${fmtInt(t.total)}`, shares: s.shares, chances: s.chances },
      chart: { max: chartMax(s.chances), dots: { shares: s.shares, chances: s.chances }, result: exact, refs: [{ key: 'prosta', value: simpleMean(s.chances), text: `średnia prosta: ${pct2(simpleMean(s.chances))}`, tag: 'prosta' }] },
      caption: 'Pasy grup: awarie pomarańczowe z lewej. Wykres z prawej: kropki grup, kreska wyniku ogólnego i przerywana średnia prosta.',
    });
    if (s.view === 'drzewo') return { ...spec, overlays: [treeOverlay(t, s.shares, s.chances)], caption: 'Drzewo: pierwsza gałąź to udział grupy, druga — szansa awarii w grupie. Liczby przy węzłach to sesje z klocków.' };
    if (s.view === 'tabela') return { ...spec, overlays: [tableOverlay(t)], caption: 'Tabela: wiersze to grupy sprzętu, kolumny — awaria albo jej brak, z sumami.' };
    return spec;
  },
  readouts(s): Readout[] {
    const t = tally({ hw: s.hw, crash: s.crash });
    const exact = overall(s.shares, s.chances);
    const p = paths(s.shares, s.chances);
    return [
      { label: 'wynik ogólny (prawdopodobieństwo całkowite)', text: pct2(exact), value: exact, tag: 'wynik', strong: true },
      { label: 'średnia prosta z trzech odsetków', text: pct2(simpleMean(s.chances)), value: simpleMean(s.chances), tag: 'prosta' },
      ...[0, 1, 2].map((k): Readout => ({ label: `${HW_NAMES[k]}: udział × szansa`, text: f4(p[k]), value: p[k], tag: `awaria-${HW_ID[k]}` })),
      { label: 'skład (słaby / średni / mocny)', text: s.shares.map((x) => pct0(x)).join(' / ') + (s.clipped ? ' (mocny przycięty do reszty)' : '') },
      { label: 'awarie na klockach', text: `${fmtInt(t.total)} z ${fmtInt(t.n)} (${fmtFixed((100 * t.total) / t.n, 2)}%)` },
    ];
  },
  formulas(s) {
    return formulas(s, tally({ hw: s.hw, crash: s.crash }));
  },
};
