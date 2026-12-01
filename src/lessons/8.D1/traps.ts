/**
 * Lekcja 8.D1 — pułapki: (1) „F istotne — build 1.6 gorszy od wszystkich”, (2) „zamiast analizy wariancji sześć testów t”,
 * (3) „nieistotne F — buildy są równe”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct, verbFor } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { flatCamera } from '../../engine/testCard';
import type { Demo, OverlaySpec, Readout, Trap } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { tukeyHSD } from '../../stats/htest';
import { ALPHA, BUILDS, BUILD_LABELS, DOMAIN, pEq, GROUPS, T2_GROUPS, T2_SD, T2_SESSIONS, T2_WORLDS, T3_N, anovaAlarm, anyPairAlarm, nullGroups, pairsOf, parts, fixedMeanGroups } from './model';
import { THETA_MAX, domainOf, flatLanes, type Pose } from './scene';

const CAM = flatCamera(17, 11.5, [0, 0, 0]);
const AREA = SCENE_AREA.pulapki;
const pose = (summary: string, towers = 1): Pose => ({ theta: THETA_MAX, means: 1, own: 1, ownAlpha: 0, between: 0, towers: { total: towers, within: towers, between: towers }, summary });
const lessonGroups = GROUPS.map((g) => [...g]);

// ───────────────────────────── pułapka 1: która para? ─────────────────────────────

const tukey = tukeyHSD(lessonGroups);
const Q_CRIT = tukey.steps.find((s) => s.key === 'qCritical')?.value as number;
const PAIRS = tukey.pairs.map((p) => ({ a: p.a, b: p.b, diff: Math.abs(p.difference), thr: Q_CRIT * p.standardError, rejected: p.rejected === true }));
const THR = PAIRS[0].thr;
const pairName = (a: number, b: number): string => `build ${BUILDS[a]} – build ${BUILDS[b]}`;
const LESSON = parts(lessonGroups);
const TOP = LESSON.means.indexOf(Math.max(...LESSON.means));
const PASSED = PAIRS.filter((p) => p.rejected);
const TOP_FAILED = PAIRS.filter((p) => !p.rejected && (p.a === TOP || p.b === TOP));

const matrixDemo: Demo<{ show: boolean }> = {
  intro: `Te same ${fmtInt(LESSON.sizes.reduce((a, b) => a + b, 0))} sesji co w krokach. Włącz macierz par: dla każdej pary buildów różnica średnich i próg Tukeya (zapowiedź porównań po fakcie, zob. 8.D4).`,
  params: [{ id: 'macierz', label: 'macierz par', kind: 'toggle', default: false }],
  init: (env) => ({ show: env.params.macierz === true }),
  view: (s) => {
    const overlays: OverlaySpec[] = s.show
      ? [{
          kind: 'table',
          id: 'pary',
          placement: 'corner',
          title: `Pary (próg ${fmtFixed(THR, 2)} ms)`,
          columns: ['różnica', 'ponad?'],
          rows: PAIRS.map((p) => ({ header: pairName(p.a, p.b), cells: [{ text: `${fmtFixed(p.diff, 1)} ms` }, { text: p.rejected ? 'tak' : 'nie', strong: p.rejected }] })),
        }]
      : [];
    return {
      camera: CAM,
      actors: flatLanes(lessonGroups, pose(`F = ${fmtFixed(LESSON.F, 2)}, ${pEq(fSf(LESSON.F, LESSON.dfBetween, LESSON.dfWithin))}`), CAM, AREA, BUILD_LABELS, DOMAIN, 'p1', { squareRoom: false, rightPx: 330 }),
      overlays,
      caption: s.show ? 'Macierz par: tylko część par przekracza próg.' : 'Tory buildów z kreskami średnich.',
    };
  },
  readouts: () => [
    { label: 'F (wszystkie buildy naraz)', text: fmtFixed(LESSON.F, 2), value: LESSON.F },
    { label: 'pary ponad progiem Tukeya', text: `${fmtInt(PASSED.length)} z ${fmtInt(PAIRS.length)}`, value: PASSED.length, strong: true },
  ],
};

// ───────────────────────────── pułapka 2: sześć testów t ─────────────────────────────

const STREAM_T2 = 31;
interface ManyState {
  k: number;
  groups: number[][];
  worlds: { done: number; anova: number; pairs: number } | null;
}
const r2 = (x: number, w: { done: number }): number => x / Math.max(1, w.done);

const manyDemo: Demo<ManyState> = {
  intro: `Świat bez efektu: wszystkie grupy z tego samego rozkładu (${fmtInt(T2_SESSIONS)} sesji, odchylenie ${fmtFixed(T2_SD, 1)} ms). Wybierz liczbę grup i puść ${fmtInt(T2_WORLDS)} światów: ile razy choć jeden test t dla pary grup alarmuje, a ile razy analiza wariancji?`,
  params: [{ id: 'k', label: 'liczba grup', kind: 'slider', default: T2_GROUPS[0], values: T2_GROUPS, format: (v) => fmtInt(v) }],
  init: (env) => {
    const k = Number(env.params.k);
    return { k, groups: nullGroups(k, T2_SESSIONS, T2_SD, env.rng(STREAM_T2)), worlds: null };
  },
  view: (s) => {
    const w = s.worlds;
    const summary = w
      ? `${fmtInt(w.done)} światów: analiza wariancji ${fmtPct(r2(w.anova, w), 1)}, choć jedna z ${fmtInt(pairsOf(s.k))} par ${fmtPct(r2(w.pairs, w), 1)}`
      : `jeden świat bez efektu, ${fmtInt(pairsOf(s.k))} par do sprawdzenia`;
    const names = 'ABCDEFGH'.split('').slice(0, s.k).map((x) => `grupa ${x}`);
    return { camera: CAM, actors: flatLanes(s.groups, pose(summary), CAM, AREA, names, domainOf(s.groups, DOMAIN), 'p2', { squareRoom: false }), caption: 'Jeden świat bez efektu: różnice średnich to sam szum.' };
  },
  readouts: (s) => {
    const out: Readout[] = [{ label: 'par do porównania', text: fmtInt(pairsOf(s.k)), value: pairsOf(s.k) }];
    if (s.worlds) {
      out.push({ label: 'choć jedna para „istotna”', text: fmtPct(r2(s.worlds.pairs, s.worlds), 1), value: r2(s.worlds.pairs, s.worlds), strong: true });
      out.push({ label: 'alarm analizy wariancji', text: fmtPct(r2(s.worlds.anova, s.worlds), 1), value: r2(s.worlds.anova, s.worlds) });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T2_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_T2 + 1);
        let w = { done: 0, anova: 0, pairs: 0 };
        for (let i = 0; i < T2_WORLDS; i++) {
          const g = nullGroups(s.k, T2_SESSIONS, T2_SD, rng);
          w = { done: w.done + 1, anova: w.anova + (anovaAlarm(g) ? 1 : 0), pairs: w.pairs + (anyPairAlarm(g) ? 1 : 0) };
          if ((i + 1) % 50 === 0 && i + 1 < T2_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T2_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 3: brak dowodu to nie dowód równości ─────────────────────────────

const t3 = (n: number) => {
  const g = fixedMeanGroups(n);
  const q = parts(g);
  return { g, q, p: fSf(q.F, q.dfBetween, q.dfWithin) };
};
const T3_FIRST = t3(T3_N[0]);
const T3_LAST = t3(T3_N[T3_N.length - 1]);

const sizeDemo: Demo<{ n: number }> = {
  intro: 'Te same średnie buildów co w krokach i to samo odchylenie sesji; zmienia się tylko liczba sesji w buildzie.',
  params: [{ id: 'n', label: 'sesji w buildzie', kind: 'slider', default: T3_N[0], values: T3_N, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n) }),
  view: (s) => {
    const { g, q, p } = t3(s.n);
    return {
      camera: CAM,
      actors: flatLanes(g, pose(`F = ${fmtFixed(q.F, 2)}, ${pEq(p)}`), CAM, AREA, BUILD_LABELS, domainOf(g, DOMAIN), 'p3', { squareRoom: false }),
      caption: 'Średnie torów stoją w miejscu; rośnie tylko liczba sesji.',
    };
  },
  readouts: (s) => {
    const { q, p } = t3(s.n);
    return [
      { label: 'F', text: fmtFixed(q.F, 2), value: q.F, strong: true },
      { label: 'wartość p', text: fmtP(p), strong: true },
      { label: 'eta kwadrat', text: fmtFixed(q.between / q.total, 2), value: q.between / q.total },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '8.D1-t1',
    title: `F istotne, więc build ${BUILDS[TOP]} jest gorszy od wszystkich`,
    claim: `„p = ${fmtP(fSf(LESSON.F, LESSON.dfBetween, LESSON.dfWithin))}, a build ${BUILDS[TOP]} ma największą średnią — jest gorszy od każdego innego buildu.”`,
    body: `F mówi tylko, że średnie nie są wszystkie równe; nie wskazuje, które pary się różnią. Przy tych danych próg Tukeya przekracza tylko ${fmtList(PASSED.map((p) => `porównanie ${pairName(p.a, p.b)} (${fmtFixed(p.diff, 1)} ms przy progu ${fmtFixed(p.thr, 2)})`))}; ${fmtList(TOP_FAILED.map((p) => pairName(p.a, p.b)))} — nie.`,
    watch: 'Włącz macierz par i policz, ile par z udziałem buildu o największej średniej przekracza próg.',
    demo: matrixDemo,
    fix: { lessonId: '8.D4', text: 'Porównania po fakcie: które pary się różnią.' },
  },
  {
    id: '8.D1-t2',
    title: 'Zamiast analizy wariancji — test t dla każdej pary grup',
    claim: '„Testy t znam; sprawdzę każdą parę osobno i wyjdzie to samo, tylko dokładniej.”',
    body: `Przy ${fmtInt(T2_GROUPS[0])} grupach par jest ${fmtInt(pairsOf(T2_GROUPS[0]))}, przy ${fmtInt(T2_GROUPS[1])} — ${fmtInt(pairsOf(T2_GROUPS[1]))}. Każdy test to osobna szansa na fałszywy alarm, więc „choć jedna para istotna” zdarza się w świecie bez efektu dużo częściej niż w ${fmtPct(ALPHA)} światów. Analiza wariancji zadaje jedno pytanie i trzyma ${fmtPct(ALPHA)}.`,
    watch: `Puść światy przy ${fmtInt(T2_GROUPS[0])} i przy ${fmtInt(T2_GROUPS[1])} grupach. Porównaj odsetek „choć jedna para” z odsetkiem alarmów analizy wariancji.`,
    demo: manyDemo,
    fix: { lessonId: '7.8', text: 'Problem wielokrotnych porównań.' },
  },
  {
    id: '8.D1-t3',
    title: 'Nieistotne F — buildy są równe',
    claim: `„p = ${fmtP(T3_FIRST.p)} — wszystkie buildy są tak samo szybkie.”`,
    body: `Brak dowodu różnicy to nie dowód równości. Przy tych samych średnich buildów i tym samym rozrzucie sesji ${fmtCount(T3_N[0], 'sesja', 'sesje', 'sesji')} w buildzie ${verbFor(T3_N[0], 'daje', 'dają', 'daje')} ${pEq(T3_FIRST.p)}, a ${fmtCount(T3_N[T3_N.length - 1], 'sesja', 'sesje', 'sesji')} — ${pEq(T3_LAST.p)}. Różnice średnich się nie zmieniły; zmieniła się tylko ilość danych.`,
    watch: 'Przesuwaj liczbę sesji: średnie torów stoją, F rośnie, p spada.',
    demo: sizeDemo,
    fix: { lessonId: '7.12', text: 'Test równoważności: jak wykazać, że różnica jest mała.' },
  },
];
