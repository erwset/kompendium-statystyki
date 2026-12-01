/**
 * Lekcja 8.C2 — pułapki: (1) Mann–Whitney na danych sparowanych (dane 8.C1 bez przycięć),
 * (2) „Wilcoxon istotny, więc średnia spadła” — suwak wielkości odstającej pary.
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Trap } from '../../engine/types';
import { BASE_AFTER, BASE_DIFFS, BEFORE, CORE, MW_BASE, OUTLIER, PLAYER, TRAP_OUTLIER, W_BASE, dataWith, diffsOf, meanOf, plusSum, pseudomedian, rankRows, tP, wilcoxonPairs } from './model';
import { middleBand, topBand } from './scene';

const CAM = flatCamera(22, 14.8, [0, 0, 0]);
const TOP = { x0: -10, x1: 10, y0: 0.6, y1: 6.6 };
const TILES = { x0: -10, x1: 10, y0: -4.4, y1: -0.9 };
const AXIS = { x0: -10, x1: 10, y0: 1.6, y1: 6.4 };
const VALUE_DOMAIN: [number, number] = [15, 27];
const label = (key: string, text: string, y: number, color?: 'accent' | 'neutral') => ({ key, pos: [-10, y, 0] as [number, number, number], text, style: 'value' as const, anchor: 'left' as const, ...(color ? { color } : {}) });

// ───────────────────────────── pułapka 1: Mann–Whitney dla par ─────────────────────────────

const W1 = { sum: plusSum(rankRows(BASE_DIFFS)), p: W_BASE.pValue, u: MW_BASE.statistic, pMw: MW_BASE.pValue };

const mwDemo: Demo<{ mw: boolean }> = {
  intro: `Dane z 8.C1 (bez przycięć gracza 9): ${fmtInt(BEFORE.length)} graczy przed i po. Przełącznik wybiera test na tych samych liczbach.`,
  params: [{ id: 'mw', label: 'Mann–Whitney (dwie grupy) zamiast Wilcoxona dla par', kind: 'toggle', default: false }],
  init: (env) => ({ mw: env.params.mw === true }),
  view: (s) => {
    const actors: ActorSpec[] = [...topBand(BEFORE, BASE_AFTER, { band: TOP, domain: VALUE_DOMAIN, id: 'p1', threads: s.mw ? 0 : 1 })];
    actors.push(...middleBand(BASE_DIFFS, { band: TILES, id: 'p1-rangi', core: CORE, big: null, ranked: s.mw ? 0 : 1, title: s.mw ? 'różnic w parach Mann–Whitney nie liczy' : 'rangi różnic w parach' }));
    actors.push({
      kind: 'labels',
      id: 'p1-wynik',
      items: [s.mw ? label('w', `Mann–Whitney: U = ${fmtNum(W1.u, 1)}, p = ${fmtFixed(W1.pMw, 2)}`, -6.0, 'neutral') : label('w', `Wilcoxon dla par: suma rang dodatnich ${fmtNum(W1.sum, 1)}, p = ${fmtFixed(W1.p, 4)}`, -6.0, 'accent')],
    });
    return { camera: CAM, actors, caption: s.mw ? 'Bez nitek: dwa rzędy czasów jak dwie grupy różnych graczy. Rozrzut między graczami przykrywa zmianę.' : 'Nitki łączą tego samego gracza; test patrzy tylko na różnice w parach.' };
  },
  readouts: (s) => [
    { label: 'test', text: s.mw ? 'Mann–Whitney (dwie grupy)' : 'Wilcoxon dla par' },
    { label: 'wartość p', text: s.mw ? fmtFixed(W1.pMw, 2) : fmtFixed(W1.p, 4), value: s.mw ? W1.pMw : W1.p, strong: true },
  ],
};

// ───────────────────────────── pułapka 2: istotny Wilcoxon a średnia ─────────────────────────────

const OUT_VALUES = [BASE_DIFFS[PLAYER], 2, OUTLIER, TRAP_OUTLIER, 20, 50];

function trapNums(v: number) {
  const d = dataWith(v);
  const diffs = diffsOf(d);
  return { diffs, sum: plusSum(rankRows(diffs)), p: wilcoxonPairs(d).pValue, mean: meanOf(diffs), pseudo: pseudomedian(diffs), pT: tP(diffs) };
}
const AT = { now: trapNums(OUTLIER), big: trapNums(TRAP_OUTLIER) };

const outlierDemo: Demo<{ v: number }> = {
  intro: `${fmtInt(BEFORE.length)} graczy z lekcji; suwak zmienia tylko różnicę gracza 9 (domyślnie ${fmtSigned(OUTLIER, 1)} ms).`,
  params: [{ id: 'v', label: 'różnica gracza 9 (ms)', kind: 'slider', default: OUTLIER, values: OUT_VALUES, format: (v) => fmtSigned(v, 1) }],
  init: (env) => ({ v: Number(env.params.v) }),
  view: (s) => {
    const k = trapNums(s.v);
    const actors: ActorSpec[] = [
      ...middleBand(k.diffs, { band: AXIS, id: 'p2-os', core: CORE, big: s.v, ranked: 0, title: 'różnice po − przed (ms)', marks: { pseudo: k.pseudo, mean: k.mean }, summary: `pseudomediana ${fmtFixed(k.pseudo, 2)} · średnia ${fmtFixed(k.mean, 2)} ms` }),
      ...middleBand(k.diffs, { band: TILES, id: 'p2-rangi', core: CORE, big: s.v, ranked: 1, plusOnly: true, title: `suma rang dodatnich = ${fmtNum(k.sum, 1)}, p = ${fmtFixed(k.p, 3)}` }),
    ];
    return { camera: CAM, actors, caption: 'U góry różnice (kreska akcentu — pseudomediana, przerywana — średnia), niżej kafelki rang: dodatnie w kolorze akcentu.' };
  },
  readouts: (s) => {
    const k = trapNums(s.v);
    return [
      { label: 'suma rang dodatnich', text: fmtNum(k.sum, 1), value: k.sum, strong: true },
      { label: 'p Wilcoxona dla par', text: fmtFixed(k.p, 3), value: k.p, strong: true },
      { label: 'średnia zmiana', text: `${fmtFixed(k.mean, 2)} ms`, value: k.mean },
      { label: 'pseudomediana', text: `${fmtFixed(k.pseudo, 2)} ms`, value: k.pseudo },
      { label: 'p testu t dla par', text: fmtFixed(k.pT, 4), value: k.pT },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'mann-whitney',
    title: 'Rangi to rangi — użyję Manna–Whitneya',
    claim: '„Chcę test na rangach; w pakiecie jest Mann–Whitney dla dwóch kolumn.”',
    body: `[[Test Manna–Whitneya]] (8.B5) traktuje kolumny „przed” i „po” jak dwie grupy różnych graczy. Rangi nadaje wszystkim ${fmtInt(2 * BEFORE.length)} czasom razem, więc wraca cała zmienność między graczami (szybszy i wolniejszy sprzęt), którą pary usuwały. Na danych 8.C1: Wilcoxon dla par p = ${fmtFixed(W1.p, 4)}, Mann–Whitney p = ${fmtFixed(W1.pMw, 2)}. Przy danych sparowanych rangujemy różnice w parach, nie surowe czasy.`,
    watch: 'Przełącz na Manna–Whitneya: nitki znikają, a p rośnie ponad stukrotnie.',
    demo: mwDemo,
    fix: { lessonId: '8.C0', text: 'Pary kontra grupy' },
  },
  {
    id: 'srednia',
    title: 'Wilcoxon istotny — średni czas klatki spadł',
    claim: '„Test powiedział, że jest szybciej, więc średni czas klatki spadł.”',
    body: `Test Wilcoxona dla par mówi o typowej zmianie (pseudomedianie), nie o średniej. Średnia może iść w drugą stronę. Gdy gracz 9 ma ${fmtSigned(TRAP_OUTLIER, 1)} ms zamiast ${fmtSigned(OUTLIER, 1)} ms, suma rang dodatnich zostaje ${fmtNum(AT.big.sum, 1)}, p = ${fmtFixed(AT.big.p, 3)}, a średnia zmiana przechodzi z ${fmtFixed(AT.now.mean, 2)} na **${fmtSigned(AT.big.mean, 2)} ms** — gracze razem stracili czas. Do zdania o średniej potrzebny jest test średniej (8.C1) albo odwracanie znaków ze średnią jako miarą (8.C4).`,
    watch: `Przesuń suwak z ${fmtSigned(OUTLIER, 1)} na ${fmtSigned(TRAP_OUTLIER, 1)} ms i dalej: kafelki i p stoją, przerywana kreska średniej przechodzi na prawo od zera. Przy małych wartościach (${fmtSigned(BASE_DIFFS[PLAYER], 1)} ms) zmienia się też ranga gracza 9.`,
    demo: outlierDemo,
    fix: { lessonId: '8.C4', text: 'Test dla wybranej miary' },
  },
];
