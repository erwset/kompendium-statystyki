/**
 * Lekcja 8.G4 — pułapki: (1) „trend istotny, więc rośnie stopniowo” (jeden skok daje to samo),
 * (2) „S ≈ 0, więc nic się nie dzieje” (garb). Szeregi z ziarna (generateSeries), liczby w odczytach.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import { ALPHA, DIGITS_P, DIGITS_SLOPE, HUMP, JUMP, JUMP_AFTER, STREAM_TRAP1, STREAM_TRAP2, TRAP_N, mkStats, senLine, trapHump, trapJump } from './model';
import { chart, domainOf, lineEnds } from './scene';

const CAM = flatCamera(22, 12, [0, 0, 0]);
const BAND = { x0: -7.4, x1: 9.8, y0: -3.2, y1: 3.6 };

function seriesView(id: string, xs: number[], caption: string): SceneSpec {
  const sen = senLine(xs);
  const g = chart({
    id,
    values: xs,
    band: BAND,
    domain: domainOf(xs, lineEnds(sen, xs.length)),
    yTitle: 'czas ładowania (s)',
    xTitle: 'tydzień',
    pairs: { shown: Infinity },
    lines: [{ key: 'sen', ...sen, color: 'accent', width: 4, tags: ['sen'] }],
  });
  return { camera: CAM, actors: g.actors, caption };
}

const mkReadouts = (xs: number[], name: string, strong: boolean): Readout[] => {
  const st = mkStats(xs);
  const sen = senLine(xs).slope;
  return [
    { label: `${name}: S`, text: fmtInt(st.S), value: st.S, strong },
    { label: `${name}: wartość p`, text: st.p < 10 ** -DIGITS_P ? `< ${fmtFixed(10 ** -DIGITS_P, DIGITS_P)}` : fmtFixed(st.p, DIGITS_P), value: st.p < 10 ** -DIGITS_P ? undefined : st.p, strong },
    { label: `${name}: nachylenie Sena (s na tydzień)`, text: fmtFixed(sen, DIGITS_SLOPE), value: sen },
  ];
};

// ───────────────────────────── pułapka 1: skok ─────────────────────────────

interface JumpState {
  jump: boolean;
  jumpXs: number[];
  rampXs: number[];
}

const jumpLabel = `jeden skok po ${fmtInt(JUMP_AFTER)}. tygodniu`;

const jumpDemo: Demo<JumpState> = {
  intro: `Dwa szeregi po ${fmtInt(TRAP_N)} tygodni na tych samych liczbach losowych: ${jumpLabel} o ${fmtNum(JUMP)} s albo równy wzrost o tę samą łączną zmianę. Przełączaj i porównuj odczyty.`,
  params: [{ id: 'skok', label: jumpLabel, kind: 'toggle', default: true }],
  init: (env) => ({ jump: env.params.skok === true, jumpXs: trapJump(env.rng(STREAM_TRAP1), true), rampXs: trapJump(env.rng(STREAM_TRAP1), false) }),
  view: (s) => seriesView('p1', s.jump ? s.jumpXs : s.rampXs, s.jump ? `Jeden skok o ${fmtNum(JUMP)} s; prosta to nachylenie Sena.` : 'Równy wzrost; prosta to nachylenie Sena.'),
  readouts: (s) => [...mkReadouts(s.jumpXs, 'skok', s.jump), ...mkReadouts(s.rampXs, 'równy wzrost', !s.jump)],
};

// ───────────────────────────── pułapka 2: garb ─────────────────────────────

interface HumpState {
  hump: boolean;
  xs: number[];
}

const humpDemo: Demo<HumpState> = {
  intro: `Garb: ładowanie rośnie przez ${fmtInt(TRAP_N / 2)} tygodni o ${fmtNum(HUMP)} s i przez kolejne ${fmtInt(TRAP_N / 2)} wraca. Wyłącz garb, żeby zobaczyć ten sam szum przy stałym poziomie.`,
  params: [{ id: 'garb', label: 'garb (w górę, potem w dół)', kind: 'toggle', default: true }],
  init: (env) => {
    const hump = env.params.garb === true;
    return { hump, xs: trapHump(env.rng(STREAM_TRAP2), hump) };
  },
  view: (s) => seriesView('p2', s.xs, s.hump ? 'Garb: pary w górę po lewej, w dół po prawej.' : 'Stały poziom z tym samym szumem.'),
  readouts: (s) => [
    ...mkReadouts(s.xs, s.hump ? 'garb' : 'stały poziom', true),
    { label: 'zmiana poziomu bez szumu (s)', text: fmtFixed(s.hump ? HUMP : 0, 1), value: s.hump ? HUMP : 0 },
    { label: 'rozstęp wartości (s)', text: fmtFixed(Math.max(...s.xs) - Math.min(...s.xs), 2) },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.G4-t1',
    title: 'Trend istotny, więc rośnie stopniowo',
    claim: '„Test pokazał trend, więc ładowanie rośnie stopniowo, tydzień po tygodniu.”',
    body: `Test pyta tylko, czy późniejsze bywa większe. Jeden skok w połowie (np. nowy build) robi to samo co równy wzrost: każdy tydzień po skoku jest większy od każdego tygodnia przed skokiem, więc S zwykle wychodzi duże, a p małe. Nachylenie Sena podaje wtedy „tempo na tydzień”, którego nie było — była jedna zmiana o ${fmtNum(JUMP)} s. Kształt trzeba obejrzeć na wykresie.`,
    watch: `Przełączaj „${jumpLabel}” i porównaj S i p obu szeregów: zwykle oba wychodzą istotne (p < ${fmtNum(ALPHA)}), choć kształt jest zupełnie inny. Zmień ziarno, żeby zobaczyć inne losowania.`,
    demo: jumpDemo,
    fix: { lessonId: '8.G6', text: 'Punkt zmiany: czy i kiedy poziom skoczył.' },
  },
  {
    id: '8.G4-t2',
    title: 'S bliskie zera, więc nic się nie dzieje',
    claim: '„S wyszło prawie zero, p duże — ładowanie stoi w miejscu.”',
    body: `S liczy kierunki par. Gdy szereg rośnie przez ${fmtInt(TRAP_N / 2)} tygodni i spada przez kolejne ${fmtInt(TRAP_N / 2)}, par w górę i w dół jest mniej więcej tyle samo, więc S zwykle jest bliskie zera, a p duże — choć ładowanie zmieniało się o ${fmtNum(HUMP)} s. Duże p znaczy „brak stałego kierunku”, nie „stały poziom”.`,
    watch: 'Przełączaj „garb” i porównaj S, p i zmianę poziomu: test reaguje na kierunek, nie na ruch w ogóle.',
    demo: humpDemo,
    fix: { lessonId: '8.F3', text: 'Miara dobrana do kształtu pytania.' },
  },
];
