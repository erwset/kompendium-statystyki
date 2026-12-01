/**
 * Lekcja 8.D3 — pułapki: (1) „Kruskal–Wallis istotny, więc mediany stref się różnią”,
 * (2) „usunę odstającą sesję i zrobię analizę wariancji”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { kruskalWallis } from '../../stats/htest';
import {
  ALPHA, DATA, HANG_GROUP, HANG_INDEX, NET_HI, MEM_LO, SAME_MEDIAN, SHAPE_N_VALUES, TAIL_N, ZONE_NAMES, anova, argMax, medianOf, rankParts, removalRule, shapeWorld, tailWorld, without,
} from './model';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -4.6, y1: 5.4 };
const WORLDS = 1000;
const CHUNK = 50;
const share = (k: number, n: number): number => k / Math.max(1, n);

function medianMarks(rows: ReturnType<typeof dotRows>, groups: number[][], id: string): ActorSpec[] {
  const series: LineSeries[] = groups.map((g, i) => ({ key: `med${i}`, points: [[rows.x(medianOf(g)), rows.rowBase[i] - 0.15, 0.05], [rows.x(medianOf(g)), rows.rowTop[i] + 0.25, 0.05]], color: 'ink', width: 3, tags: ['mediana'] }));
  const labels: LabelItem[] = [{ key: 'med', pos: [BAND.x1, BAND.y1 + 0.3, 0], text: `mediany ${groups.map((g) => fmtFixed(medianOf(g), 2)).join(' / ')} s`, style: 'value', anchor: 'right', tags: ['mediana'] }];
  return [{ kind: 'lines', id: `${id}-med`, series }, { kind: 'labels', id: `${id}-labels`, items: labels }];
}

// ───────────────────────────── pułapka 1: ta sama mediana, inny kształt ─────────────────────────────

const SHAPE_DOMAIN: [number, number] = [1, 7];
const clampShown = (xs: number[]): number[] => xs.map((x) => Math.min(SHAPE_DOMAIN[1], Math.max(SHAPE_DOMAIN[0], x)));
const SHAPE_DEFAULT_N = 30;
const SHAPE_NAMES = ['strefa A (dzwon)', 'strefa B (dzwon)', 'strefa C (pamięć + sieć)'];

interface ShapeState {
  n: number;
  groups: number[][];
  worlds: { done: number; alarms: number } | null;
}

export function shapeScene(groups: number[][], caption: string): { camera: typeof CAM; actors: ActorSpec[]; caption: string } {
  const rows = dotRows({ id: 'p1', groups: groups.map((g, i) => ({ values: clampShown(g), color: i === 2 ? 'orange' : 'blue', name: SHAPE_NAMES[i] })), domain: SHAPE_DOMAIN, band: BAND, axisTitle: 'czas ładowania (s)' });
  return { camera: CAM, actors: [...rows.actors, ...medianMarks(rows, groups, 'p1')], caption };
}

const shapeDemo: Demo<ShapeState> = {
  intro: `Trzy strefy o tej samej medianie ${fmtNum(SAME_MEDIAN, 1)} s: dwie z dzwonem, trzecia — połowa ładowań z pamięci (${fmtNum(MEM_LO, 1)}–${fmtNum(SAME_MEDIAN, 1)} s), połowa z sieci (${fmtNum(SAME_MEDIAN, 1)}–${fmtNum(NET_HI, 1)} s). Wybierz liczbę sesji i puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'n', label: 'sesji w strefie', kind: 'slider', default: SHAPE_DEFAULT_N, values: SHAPE_N_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const n = Number(env.params.n);
    return { n, groups: shapeWorld(n, env.rng(11)), worlds: null };
  },
  view: (s) => shapeScene(s.groups, `Jeden świat. Kreski to mediany tego losowania; w całości każda strefa ma medianę dokładnie ${fmtNum(SAME_MEDIAN, 1)} s. Mediana strefy C skacze mocniej, bo tuż nad ${fmtNum(SAME_MEDIAN, 1)} s ma mało sesji — ale jej sesje są zwykle dłuższe.`),
  readouts: (s) => {
    const r = kruskalWallis(s.groups);
    const p = rankParts(s.groups);
    const out: Readout[] = [
      { label: 'mediany w tym świecie (s)', text: s.groups.map((g) => fmtFixed(medianOf(g), 2)).join(' / ') },
      { label: 'prawdziwa mediana każdej strefy', text: `${fmtNum(SAME_MEDIAN, 1)} s`, value: SAME_MEDIAN },
      { label: 'średnie rangi', text: p.means.map((m) => fmtFixed(m, 1)).join(' / ') },
      { label: 'H (ten świat)', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: 'wartość p (ten świat)', text: fmtP(r.pValue) },
    ];
    if (s.worlds) out.push({ label: `„różnica” wykryta (${fmtInt(s.worlds.done)} światów)`, text: fmtPct(share(s.worlds.alarms, s.worlds.done), 1), value: share(s.worlds.alarms, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(12);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const alarm = kruskalWallis(shapeWorld(s.n, rng)).pValue < ALPHA;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: usuwanie maksimum pod wynik ─────────────────────────────

interface TailState {
  remove: boolean;
  groups: number[][];
  worlds: { done: number; honest: number; rule: number; kw: number } | null;
}

const lessonGroups = DATA.map((g) => [...g]);
const pAll = anova(lessonGroups);
const pCut = anova(without(lessonGroups, HANG_GROUP, HANG_INDEX));

const tailDemo: Demo<TailState> = {
  intro: `Świat bez efektu: trzy strefy po ${fmtInt(TAIL_N)} sesji z tego samego rozkładu (długi ogon, czasem zawieszony doczyt). Reguła: jeśli analiza wariancji daje p > ${fmtPct(ALPHA)}, usuń najdłuższą sesję którejś strefy i policz jeszcze raz. Puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'usun', label: `usuń najdłuższą sesję, jeśli p > ${fmtPct(ALPHA)}`, kind: 'toggle', default: true }],
  init: (env) => ({ remove: env.params.usun === true, groups: tailWorld(env.rng(13)), worlds: null }),
  view: (s) => {
    const rule = removalRule(s.groups);
    const shown = s.remove && rule.removed ? without(s.groups, rule.removed[0], rule.removed[1]) : s.groups;
    const hi = Math.max(8, Math.ceil(Math.max(...s.groups.flat()) / 2) * 2);
    const rows = dotRows({ id: 'p2', groups: shown.map((g, i) => ({ values: g, color: 'neutral', name: ZONE_NAMES[i] })), domain: [0, hi], band: BAND, axisTitle: 'czas ładowania (s)' });
    return {
      camera: CAM,
      actors: [...rows.actors, ...medianMarks(rows, shown, 'p2')],
      caption: s.remove && rule.removed ? `Reguła usunęła najdłuższą sesję strefy ${ZONE_NAMES[rule.removed[0]]}.` : 'Jeden świat bez efektu, wszystkie sesje.',
    };
  },
  readouts: (s) => {
    const rule = removalRule(s.groups);
    const out: Readout[] = [
      { label: 'p analizy wariancji (wszystkie sesje)', text: fmtP(rule.pHonest) },
      { label: 'p po regule „usuń maksimum”', text: fmtP(s.remove ? rule.pRule : rule.pHonest), strong: s.remove },
      { label: 'p Kruskala–Wallisa (wszystkie sesje)', text: fmtP(kruskalWallis(s.groups).pValue) },
    ];
    if (s.worlds) {
      const d = s.worlds.done;
      out.push(
        { label: `alarmy bez reguły (${fmtInt(d)} światów)`, text: fmtPct(share(s.worlds.honest, d), 1), value: share(s.worlds.honest, d) },
        { label: 'alarmy z regułą', text: fmtPct(share(s.worlds.rule, d), 1), value: share(s.worlds.rule, d), strong: s.remove },
        { label: 'alarmy Kruskala–Wallisa', text: fmtPct(share(s.worlds.kw, d), 1), value: share(s.worlds.kw, d) },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(14);
        let w = { done: 0, honest: 0, rule: 0, kw: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const g = tailWorld(rng);
          const r = removalRule(g);
          w = { done: w.done + 1, honest: w.honest + (r.pHonest < ALPHA ? 1 : 0), rule: w.rule + (r.pRule < ALPHA ? 1 : 0), kw: w.kw + (kruskalWallis(g).pValue < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const hangValue = DATA[HANG_GROUP][HANG_INDEX];
const hangIsMax = argMax([...DATA[HANG_GROUP]]) === HANG_INDEX;

export const traps: Trap[] = [
  {
    id: '8.D3-t1',
    title: 'Kruskal–Wallis istotny, więc mediany się różnią',
    claim: '„To nieparametryczny odpowiednik analizy wariancji, więc testuje mediany: wynik istotny — mediany stref się różnią.”',
    body: `Test pyta, czy losowa sesja jednej strefy jest **zwykle** dłuższa od losowej sesji innej — tak jak [[test Manna–Whitneya]] (zob. 8.B5) dla dwóch grup. Przy różnych kształtach rozkładu bywa istotny przy identycznych medianach. Tu trzy strefy mają medianę ${fmtNum(SAME_MEDIAN, 1)} s, ale w trzeciej połowa ładowań idzie z sieci i trwa do ${fmtNum(NET_HI, 1)} s — jej sesje są zwykle dłuższe, choć środek jest ten sam.`,
    watch: `Przy ${fmtInt(SHAPE_DEFAULT_N)} sesjach w strefie puść światy: test „widzi różnicę” w większości z nich, choć wszystkie strefy mają tę samą medianę.`,
    demo: shapeDemo,
    fix: { lessonId: '8.B7', text: 'Gdy pytanie naprawdę dotyczy median — test mediany Mooda.' },
  },
  {
    id: '8.D3-t2',
    title: 'Usunę odstającą sesję i zrobię analizę wariancji',
    claim: `„${fmtNum(hangValue, 1)} s to błąd pomiaru — bez tej sesji analiza wariancji daje F = ${fmtFixed(pCut.statistic, 1)}, p = ${fmtFixed(pCut.pValue, 4)}.”`,
    body: `Z tą sesją F = ${fmtFixed(pAll.statistic, 2)}, p = ${fmtFixed(pAll.pValue, 2)}; bez niej F = ${fmtFixed(pCut.statistic, 1)}, p = ${fmtFixed(pCut.pValue, 4)}. Usuwanie${hangIsMax ? ' najdłuższej sesji' : ''} po obejrzeniu wyniku to wybór analizy pod wynik — [[ogród rozwidlających się ścieżek]] (zob. 7.9). A zawieszony doczyt jest prawdziwym ładowaniem gracza: to [[wartość odstająca]], którą się raportuje, a nie wyrzuca (zob. 1.6). W świecie bez efektu reguła „usuń maksimum, jeśli przeszkadza” daje więcej fałszywych alarmów niż uczciwe ${fmtPct(ALPHA)}.`,
    watch: 'Puść światy i porównaj odsetki alarmów bez reguły, z regułą i Kruskala–Wallisa na wszystkich sesjach.',
    demo: tailDemo,
    fix: { lessonId: '7.9', text: 'Reguły czyszczenia danych ustalone przed obejrzeniem wyniku.' },
  },
];
