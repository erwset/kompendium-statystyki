/**
 * Lekcja 8.D5 — pułapki: (1) „interakcja to fakt o świecie” (efekt −10% wszędzie: w ms interakcja, w procentach jej nie ma),
 * (2) „efekt główny to efekt dla każdego gracza” (ta sama tabela, inny skład klas = inna średnia).
 */
import { makeEnv } from '../../engine/env';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { CameraSpec, Demo, Readout, Trap } from '../../engine/types';
import { EFFECTS, PROP_FACTOR, PROP_SESSIONS, SHARES_EQUAL, SHARES_SHIFTED, SHARES_STATION, STREAM_PROP, analyse, domainOf, logCells, propCells, weightedEffect, type Analysis } from './model';
import { POSE_FULL, VIEWS, flatSurface, pEq, shareText, weightsActors, type Pose } from './scene';

const CAM = flatCamera(17, 11.5, [0, 0, 0]);
const AREA = SCENE_AREA.pulapki;

// ───────────────────────────── pułapka 1: efekt −10% wszędzie ─────────────────────────────

/** Analiza świata „−10% wszędzie” przy n sesjach w komórce: w ms i na logarytmach (zapamiętana — liczone z ziarna domyślnego). */
type PropRun = { ms: Analysis; lg: Analysis; cells: ReturnType<typeof propCells> };
const propMemo = new Map<string, PropRun>();
export function propAnalyses(n: number, seed = 1): PropRun {
  const key = `${seed}/${n}`;
  let r = propMemo.get(key);
  if (!r) {
    const cells = propCells(makeEnv(seed, {}).rng(STREAM_PROP), n);
    r = { cells, ms: analyse(cells), lg: analyse(logCells(cells)) };
    propMemo.set(key, r);
  }
  return r;
}
const SMALL = propAnalyses(PROP_SESSIONS[0]);
const BIG_N = 100;
const BIG = propAnalyses(BIG_N);
const PROP_EFFECTS = SMALL.ms.effect.map((e) => fmtFixed(e, 1)).join(' / ');

/** Obraz „wykresu interakcji” (widok z boku): zadanie 3 i pułapka 1 korzystają z tej samej sceny. */
export function propScene(n: number, log: boolean, seed: number, cam: CameraSpec = CAM, area: PixelArea = AREA) {
  const { cells, ms, lg } = propAnalyses(n, seed);
  const pose: Pose = { ...VIEWS.bok, ...POSE_FULL, bars: 0.3, sessions: 0.6, steps: 0, summary: `w ms: F = ${fmtFixed(ms.F.inter, 2)}, ${pEq(ms.p.inter)}; na logarytmach: F = ${fmtFixed(lg.F.inter, 2)}, ${pEq(lg.p.inter)}` };
  const [lo] = domainOf(cells);
  return flatSurface({ cells, an: ms, pose, domain: domainOf(cells), scale: log ? 'log' : 'linear', axisNote: log ? `oś logarytmiczna od ${fmtInt(lo)} ms` : undefined }, cam, area);
}

const propDemo: Demo<{ n: number; log: boolean }> = {
  intro: `Świat, w którym build skraca klatkę o ${fmtPct(1 - PROP_FACTOR)} w każdej klasie (nie o tyle samo ms). Ustaw ${fmtInt(BIG_N)} sesji w komórce i przełącz skalę osi na logarytmiczną: profile wyprostują się do równoległych.`,
  params: [
    { id: 'n', label: 'sesji w komórce', kind: 'slider', default: PROP_SESSIONS[0], values: PROP_SESSIONS, format: (v) => fmtInt(v) },
    { id: 'log', label: 'oś logarytmiczna (procenty)', kind: 'toggle', default: false },
  ],
  init: (env) => ({ n: Number(env.params.n), log: env.params.log === true }),
  view: (s, env) => ({ camera: CAM, actors: propScene(s.n, s.log, env.seed), caption: s.log ? 'Oś logarytmiczna: równe procenty to równe odstępy, więc profile są równoległe.' : 'Oś w ms: te same procenty to różne odstępy, więc profile się schodzą.' }),
  readouts: (s, env) => {
    const { ms, lg } = propAnalyses(s.n, env.seed);
    const out: Readout[] = [
      { label: 'interakcja w ms: F', text: fmtFixed(ms.F.inter, 2), value: ms.F.inter, strong: true },
      { label: 'interakcja w ms: wartość p', text: fmtP(ms.p.inter), strong: true },
      { label: 'interakcja na logarytmach: F', text: fmtFixed(lg.F.inter, 2), value: lg.F.inter },
      { label: 'interakcja na logarytmach: wartość p', text: fmtP(lg.p.inter) },
    ];
    return out;
  },
};

// ───────────────────────────── pułapka 2: wagi klas ─────────────────────────────

const COMPOSITIONS = [
  { id: 'rowne', label: 'równe klasy (po jednej trzeciej)', shares: SHARES_EQUAL },
  { id: 'stacja', label: `skład Stacji ${SHARES_STATION.map((v) => fmtFixed(100 * v, 0)).join(' / ')}%`, shares: SHARES_STATION },
  { id: 'zmiana', label: `skład po zmianie ${SHARES_SHIFTED.map((v) => fmtFixed(100 * v, 0)).join(' / ')}%`, shares: SHARES_SHIFTED },
];
const compOf = (id: unknown) => COMPOSITIONS.find((c) => c.id === id) ?? COMPOSITIONS[0];
const avgOf = (id: string): number => weightedEffect(EFFECTS, compOf(id).shares);

const weightsDemo: Demo<{ id: string }> = {
  intro: 'Efekt buildu w klasach jak w krokach: słaby, średni i mocny sprzęt. Szerokość słupka to udział klasy wśród graczy. Przełączaj skład graczy i patrz, jak rusza się przerywana linia.',
  params: [{ id: 'sklad', label: 'skład graczy', kind: 'choice', default: 'rowne', options: COMPOSITIONS.map((c) => ({ value: c.id, label: c.label })) }],
  init: (env) => ({ id: compOf(env.params.sklad).id }),
  view: (s) => ({ camera: CAM, actors: weightsActors(EFFECTS, compOf(s.id).shares, avgOf(s.id), CAM, AREA), caption: 'Słupki to efekty buildu w klasach; ich szerokość to udział klasy. Przerywana linia to efekt dla gracza o takim składzie.' }),
  readouts: (s) => [
    { label: 'udziały klas (słaby / średni / mocny)', text: compOf(s.id).shares.map(shareText).join(' / ') },
    { label: 'efekt dla gracza o takim składzie', text: `${fmtFixed(avgOf(s.id), 2)} ms`, value: avgOf(s.id), strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.D5-t1',
    title: 'Interakcja to fakt o świecie',
    claim: '„Build działa inaczej na słabym sprzęcie niż na mocnym — to właściwość buildu, niezależna od tego, jak ją mierzę.”',
    body: `Interakcja zależy od skali pomiaru. Build skracający klatkę o ${fmtPct(1 - PROP_FACTOR)} wszędzie daje w ms efekty ${PROP_EFFECTS} ms: różne w każdej klasie, choć w procentach identyczne. Przy ${sessionsIn(BIG_N)} analiza w ms ogłasza interakcję (F = ${fmtFixed(BIG.ms.F.inter, 2)}, ${pEq(BIG.ms.p.inter)}), a na logarytmach, czyli w procentach, F wynosi ${fmtFixed(BIG.lg.F.inter, 2)}. Przy ${sessionsIn(PROP_SESSIONS[0])} ta sama różnica jest jeszcze niewidoczna (F = ${fmtFixed(SMALL.ms.F.inter, 2)}, ${pEq(SMALL.ms.p.inter)}). Pytanie o interakcję trzeba zadać w skali, która ma sens dla produktu: tu raczej „o ile procent”, a nie „o ile ms”.`,
    watch: `Ustaw ${fmtInt(BIG_N)} sesji w komórce, potem przełącz oś na logarytmiczną i porównaj F w odczytach.`,
    demo: propDemo,
    fix: { lessonId: '3.20', text: 'Przekształcenie logarytmiczne: równe procenty to równe odstępy.' },
  },
  {
    id: '8.D5-t2',
    title: 'Efekt główny to efekt dla każdego gracza',
    claim: `„Efekt główny wynosi ${fmtFixed(avgOf('rowne'), 2)} ms, więc każdy gracz zyska ok. ${fmtFixed(Math.abs(avgOf('rowne')), 1)} ms — to przecież średni, czyli typowy efekt.”`,
    body: `Przy interakcji efekt główny to średnia z różnych efektów, liczona z równymi wagami klas. Gracz na mocnym sprzęcie nie zyskuje nic, a średnia dla populacji zależy od składu sprzętu: ${fmtList(COMPOSITIONS.map((c) => `${c.label}: ${fmtFixed(avgOf(c.id), 2)} ms`))}. Ta sama tabela, inni gracze, inny „efekt dla gracza”.`,
    watch: 'Przełączaj skład graczy i patrz na przerywaną linię; słupki efektów w klasach stoją w miejscu.',
    demo: weightsDemo,
    fix: { lessonId: '1.14', text: 'Efekt składu: te same efekty w klasach, inne wagi.' },
  },
];

function sessionsIn(n: number): string {
  return `${fmtCountCase(n, 'sesji', 'sesjach')} w komórce`;
}
