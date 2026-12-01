/**
 * Lekcja 8.G2 — pułapki: (1) „jeden słupek poza pasem = zależność” (wiele słupków to wiele testów),
 * (2) „Ljung–Box nic nie znalazł, więc minuty są niezależne” (krótki szereg, słaby test).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct } from '../../engine/format';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Readout, Trap } from '../../engine/types';
import { chi2Sf } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { ALPHA, acfList, bandOf, chi2Crit, memoryNoise, quickLB } from './model';
import { corrActors, seriesActors } from './scene';

const CAM = flatCamera(23.4, 13, [0, 0, 0]);
const R_SERIES = bandFromPx(76, 640, 48, 160, CAM, SCENE_AREA.pulapki);
const R_CORR = bandFromPx(90, 640, 260, 390, CAM, SCENE_AREA.pulapki);
const RUNS = 1000;
const CHUNK = 50;
const LEVEL_MS = 19.7;
const NOISE_SD = 0.8;

interface RunState {
  xs: number[];
  h: number;
  runs: { done: number; alarms: number; anyOutside: number } | null;
}

const share = (k: number, n: number): number => k / Math.max(1, n);

function runAction<S extends RunState>(label: string, draw: (s: S, rng: Rng) => number[], stream: number): NonNullable<Demo<S>['actions']>[number] {
  return {
    id: 'szeregi',
    label,
    run: function* (s, env) {
      const rng = env.rng(stream);
      const crit = chi2Crit(s.h);
      let r = { done: 0, alarms: 0, anyOutside: 0 };
      for (let i = 0; i < RUNS; i++) {
        const lb = quickLB(draw(s, rng), s.h);
        r = { done: r.done + 1, alarms: r.alarms + (lb.q > crit ? 1 : 0), anyOutside: r.anyOutside + (lb.outside > 0 ? 1 : 0) };
        if ((i + 1) % CHUNK === 0 && i + 1 < RUNS) yield { ...s, runs: r };
      }
      return { ...s, runs: r };
    },
    progress: (s) => (s.runs ? s.runs.done / RUNS : 0),
  };
}

function runView(s: RunState, domainR: [number, number], caption: string) {
  return {
    camera: CAM,
    actors: [
      ...seriesActors({ id: 'pul-szereg', xs: s.xs, rect: R_SERIES, domain: [17, 22.5] as [number, number] }),
      ...corrActors({ id: 'pul-kor', acf: acfList(s.xs, s.h), band: bandOf(s.xs.length), rect: R_CORR, domain: domainR }),
    ],
    caption,
  };
}

// ───────────── pułapka 1: wiele słupków to wiele testów ─────────────
const T1_N = 60;
const T1_H_VALUES = [10, 20];
/** Opóźnienie z kuszącej myśli. */
const T1_CLAIM_LAG = 8;
/** Offline (4 000 szeregów bez pamięci po 60 minut): co najmniej jeden z 20 słupków poza pasem; Ljung–Box h = 20. */
const T1_OFFLINE_ANY = 0.415;
const T1_OFFLINE_LB = 0.08;
const noMemory = (rng: Rng): number[] => Array.from({ length: T1_N }, () => LEVEL_MS + rng.normal(0, NOISE_SD));

const manyBars: Demo<RunState> = {
  intro: `Szereg ${fmtInt(T1_N)} minut bez żadnej pamięci (każda minuta losowana osobno). Zmień ziarno i licz słupki poza pasem, potem puść ${fmtInt(RUNS)} takich szeregów.`,
  params: [{ id: 'h', label: 'liczba słupków (opóźnień)', kind: 'slider', default: 20, values: T1_H_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => ({ xs: noMemory(env.rng(11)), h: Number(env.params.h), runs: null }),
  view: (s) => runView(s, [-0.5, 0.5], 'Szereg bez pamięci i jego korelogram: każdy słupek poza pasem to fałszywy alarm.'),
  readouts: (s) => {
    const acf = acfList(s.xs, s.h);
    const band = bandOf(s.xs.length);
    const out = acf.map((r, i) => (Math.abs(r) > band ? i + 1 : 0)).filter((k) => k > 0);
    const lb = quickLB(s.xs, s.h);
    const rows: Readout[] = [
      { label: 'słupki poza pasem (ten szereg)', text: out.length === 0 ? 'żaden' : `${fmtCount(out.length, 'słupek', 'słupki', 'słupków')} (${out.length === 1 ? 'opóźnienie' : 'opóźnienia'} ${fmtList(out.map((k) => fmtInt(k)))})` },
      { label: `wartość p Ljunga–Boxa (h = ${fmtInt(s.h)})`, text: fmtP(chi2Sf(lb.q, s.h)), strong: true },
    ];
    if (s.runs) {
      rows.push({ label: 'szeregi z co najmniej jednym słupkiem poza pasem', text: fmtPct(share(s.runs.anyOutside, s.runs.done), 1), value: share(s.runs.anyOutside, s.runs.done), strong: true });
      rows.push({ label: 'alarmy Ljunga–Boxa', text: fmtPct(share(s.runs.alarms, s.runs.done), 1), value: share(s.runs.alarms, s.runs.done), strong: true });
    }
    return rows;
  },
  actions: [runAction<RunState>(`${fmtInt(RUNS)} szeregów bez pamięci`, (_s, rng) => noMemory(rng), 12)],
};

// ───────────── pułapka 2: krótki szereg, słaby test ─────────────
const T2_PHI = 0.4;
const T2_H = 5;
const T2_N_VALUES = [20, 60, 200];
/** Offline (4 000 szeregów z pamięcią 0,4, h = 5): odsetek alarmów dla 20, 60 i 200 minut. */
const T2_OFFLINE = [0.182, 0.609, 0.997];
const withMemory = (n: number) => (rng: Rng): number[] => Array.from(memoryNoise(n, T2_PHI, NOISE_SD, rng), (e) => LEVEL_MS + e);

const weakTest: Demo<RunState & { n: number }> = {
  intro: `Szereg z prawdziwą pamięcią ${fmtFixed(T2_PHI, 1)}. Ljung–Box z h = ${fmtInt(T2_H)}. Wybierz długość szeregu i puść ${fmtInt(RUNS)} szeregów: jak często test w ogóle zauważa pamięć?`,
  params: [{ id: 'n', label: 'liczba minut', kind: 'slider', default: T2_N_VALUES[0], values: T2_N_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const n = Number(env.params.n);
    return { n, xs: withMemory(n)(env.rng(13)), h: T2_H, runs: null };
  },
  view: (s) => runView(s, [-0.5, 0.8], `Szereg ${fmtCount(s.n, 'minuta', 'minuty', 'minut')} z pamięcią ${fmtFixed(T2_PHI, 1)} i jego korelogram.`),
  readouts: (s) => {
    const lb = quickLB(s.xs, s.h);
    const rows: Readout[] = [
      { label: 'autokorelacja(1) w tym szeregu', text: fmtFixed(acfList(s.xs, 1)[0], 3) },
      { label: `wartość p Ljunga–Boxa (h = ${fmtInt(s.h)})`, text: fmtP(chi2Sf(lb.q, s.h)), strong: true },
    ];
    if (s.runs) rows.push({ label: 'alarmy w szeregach z pamięcią', text: fmtPct(share(s.runs.alarms, s.runs.done), 1), value: share(s.runs.alarms, s.runs.done), strong: true });
    return rows;
  },
  actions: [runAction<RunState & { n: number }>(`${fmtInt(RUNS)} szeregów z pamięcią`, (st, rng) => withMemory(st.n)(rng), 14)],
};

export const traps: Trap[] = [
  {
    id: '8.G2-t1',
    title: 'Jeden słupek poza pasem to odkrycie',
    claim: `„Słupek przy opóźnieniu ${fmtInt(T1_CLAIM_LAG)} wychodzi poza pas — jest zależność co ${fmtCount(T1_CLAIM_LAG, 'minutę', 'minuty', 'minut')}.”`,
    body: `Pas to ${fmtPct(ALPHA)} fałszywych alarmów na każdy słupek. Przy ${fmtInt(T1_H_VALUES[1])} słupkach szereg bez żadnej pamięci ma co najmniej jeden słupek poza pasem w ok. ${fmtPct(T1_OFFLINE_ANY)} przypadków (symulacja offline: ${fmtPct(T1_OFFLINE_ANY, 1)}). Ljung–Box z h = ${fmtInt(T1_H_VALUES[1])} sprawdza wszystkie słupki jednym progiem i alarmuje w ok. ${fmtPct(T1_OFFLINE_LB)}.`,
    watch: `Puść ${fmtInt(RUNS)} szeregów bez pamięci i porównaj dwa odsetki: słupki poza pasem i alarmy Ljunga–Boxa.`,
    demo: manyBars,
    fix: { lessonId: '7.8', text: 'Wiele porównań naraz' },
  },
  {
    id: '8.G2-t2',
    title: 'Brak alarmu to brak pamięci',
    claim: '„Ljung–Box nic nie znalazł, więc minuty są niezależne.”',
    body: `Przy krótkim szeregu test jest słaby. Przy pamięci ${fmtFixed(T2_PHI, 1)} i h = ${fmtInt(T2_H)} odsetek alarmów (symulacja offline) wynosi: ${T2_N_VALUES.map((n, i) => `${fmtCount(n, 'minuta', 'minuty', 'minut')} — ${fmtPct(T2_OFFLINE[i], 1)}`).join(', ')}. Brak istotnego wyniku nie dowodzi braku pamięci (zob. 7.12). Przy krótkich szeregach zakładaj zależność z projektu (kolejne minuty jednej gry), a nie z testu.`,
    watch: `Ustaw ${fmtCount(T2_N_VALUES[0], 'minutę', 'minuty', 'minut')} i puść szeregi, potem ${fmtCount(T2_N_VALUES[2], 'minutę', 'minuty', 'minut')} — porównaj odsetki alarmów.`,
    demo: weakTest,
    fix: { lessonId: '7.3', text: 'Moc testu' },
  },
];
