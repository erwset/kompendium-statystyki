/**
 * Lekcja 8.A7 — piaskownica: czas obserwacji, liczba błędów, norma tempa, prawdziwe tempo w symulacji, liczba graczy,
 * zróżnicowanie graczy i strona testu; odczyty: oczekiwane, p dokładne i z dzwonu, przedział tempa, iloraz do normy,
 * wskaźnik rozproszenia liczby błędów na gracza; akcja „1 000 testów” losuje światy z prawdziwym tempem z suwaka.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout } from '../../engine/types';
import {
  ALPHA, CV_VALUES, ERRORS, HOURS, LEVEL, NORM, PLAYERS, STREAM_SANDBOX_SPLIT, STREAM_SANDBOX_WORLDS,
  alarmChance, bellP, bellZ, countsOf, dispersion, lessonData, playerCounts, pValueOf, rateInterval, regionRuns, rejectRegion, rejected, splitErrors,
  type Side,
} from './model';
import { P3, poissonBars } from './scene';

const WORLDS = 1000;
const CV_MAX = CV_VALUES[CV_VALUES.length - 1];
const CHUNK = 50;
const BAND = { x0: -7.4, x1: 7.4, y0: -4, y1: 5 };

export const SIDE_LABEL: Record<Side, string> = {
  two: 'dwustronnie: słupki nie wyższe',
  greater: 'jednostronnie: czy wzrosło',
};

interface Settings {
  hours: number;
  k: number;
  norm: number;
  truth: number;
  players: number;
  cv: number;
  side: Side;
}

interface SandboxState {
  s: Settings;
  p: number;
  counts: number[];
  worlds: { done: number; alarms: number; disp: number; dispN: number } | null;
}

function settings(env: Env): Settings {
  const q = env.params;
  const side = (['two', 'greater'] as Side[]).includes(q.strona as Side) ? (q.strona as Side) : 'two';
  return {
    hours: Math.max(1, Number(q.czas)),
    k: Math.max(0, Math.round(Number(q.bledy))),
    norm: Number(q.norma),
    truth: Number(q.prawda),
    players: Math.max(2, Math.round(Number(q.gracze))),
    cv: Number(q.cv),
    side,
  };
}

const runsText = (runs: Array<[number, number | null]>): string =>
  runs.length === 0
    ? `brak (żaden wynik nie daje p ≤ ${fmtFixed(ALPHA, 2)})`
    : runs.map(([a, b]) => (b === null ? `${fmtInt(a)} i więcej` : a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`)).join(' oraz ');

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie te same liczby co w krokach: ${fmtInt(ERRORS)} błędów w ${fmtInt(HOURS)} godzinach gry, norma ${fmtNum(NORM, 2)} na godzinę, ${fmtInt(PLAYERS)} graczy. Zmieniaj czas obserwacji, liczbę błędów i normę, a potem zobacz, jak zmienia się oczekiwane i wartość p. Suwaki „prawdziwe tempo”, „liczba graczy” i „zróżnicowanie graczy” od razu zmieniają odczyt „szansa alarmu przy prawdziwym tempie (rachunek)” i działają w akcji „${fmtInt(WORLDS)} testów”: losuje ona światy, w których gracze mają różne tempa (zróżnicowanie 0 oznacza, że wszyscy mają to samo), i liczy, jak często test alarmuje. Wskaźnik rozproszenia liczy się z losowego podziału tych samych błędów między ustawioną liczbę graczy. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'czas', label: 'czas obserwacji (godziny gry)', kind: 'slider', default: HOURS, min: 5, max: 500, step: 1, scale: 'log', format: (v) => `${fmtInt(v)} h` },
    { id: 'bledy', label: 'liczba błędów', kind: 'slider', default: ERRORS, min: 0, max: 500, step: 1, format: (v) => fmtInt(v) },
    { id: 'norma', label: 'tempo normy (na godzinę)', kind: 'slider', default: NORM, min: 0.05, max: 2, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'prawda', label: 'prawdziwe tempo w symulacji (na godzinę)', kind: 'slider', default: NORM, min: 0.05, max: 2, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'gracze', label: 'liczba graczy', kind: 'slider', default: PLAYERS, min: 2, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'cv', label: 'zróżnicowanie graczy', kind: 'slider', default: 0, min: 0, max: CV_MAX, step: 0.05, format: (v) => fmtNum(v, 2), help: `Współczynnik zmienności tempa gracza: 0 — wszyscy tacy sami, ${fmtNum(CV_MAX, 1)} — tempa bardzo różne.` },
    { id: 'strona', label: 'strona testu', kind: 'choice', default: 'two', options: (Object.keys(SIDE_LABEL) as Side[]).map((v) => ({ value: v, label: SIDE_LABEL[v] })) },
  ],
  init: (env) => {
    const s = settings(env);
    const mu0 = s.norm * s.hours;
    // domyślne ustawienia dają te same dane co kroki; inaczej błędy dzielimy losowo między graczy
    const same = s.k === ERRORS && s.players === PLAYERS && s.cv === 0;
    const counts = same ? countsOf(lessonData()) : splitErrors(s.k, s.players, s.cv, env.rng(STREAM_SANDBOX_SPLIT));
    return { s, p: pValueOf(s.k, mu0, s.side), counts, worlds: null };
  },
  view: (st) => {
    const { s } = st;
    const mu0 = s.norm * s.hours;
    const labels: LabelItem[] = [];
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      labels.push({ key: 'worlds', pos: [BAND.x0, BAND.y1 + 1.1, 0], text: `${fmtInt(st.worlds.done)} testów (prawdziwe tempo ${fmtNum(s.truth, 2)}): alarm w ${fmtPct(st.worlds.alarms / done, 1)}`, style: 'value', anchor: 'left' });
    }
    return {
      camera: flatCamera(23.4, 13, [0, 0.5, 0]),
      actors: [...poissonBars({ mu: mu0, k: s.k, side: s.side, band: BAND }), { kind: 'labels', id: 'pias-testy', items: labels }],
      caption: `Świat bez efektu przy normie ${fmtNum(s.norm, 2)} na godzinę (oczekiwane ${fmtNum(mu0, 2)}); zapalone słupki składają się na wartość p (${SIDE_LABEL[s.side]}).`,
    };
  },
  readouts: (st) => {
    const { s } = st;
    const mu0 = s.norm * s.hours;
    const ci = rateInterval(s.k, s.hours);
    const rate = s.k / s.hours;
    const z = bellZ(s.k, mu0);
    const d = dispersion(st.counts);
    const out: Readout[] = [
      { label: 'oczekiwane przy normie', text: `${fmtNum(s.norm, 2)} × ${fmtInt(s.hours)} = ${fmtNum(mu0, 2)}`, value: mu0 },
      { label: 'wartość p dokładna', text: fmtP(st.p), value: st.p, strong: true },
      { label: 'wartość p z dzwonu', text: `${fmtP(bellP(s.k, mu0, s.side))} (z = ${fmtFixed(z, 2)})`, value: bellP(s.k, mu0, s.side) },
      { label: 'tempo', text: `${fmtNum(rate, 3)} na godzinę`, value: rate },
      { label: `przedział dokładny ${fmtInt(LEVEL * 100)}% dla tempa`, text: `${P3(ci.lower)} … ${P3(ci.upper)} na godzinę` },
      { label: 'iloraz do normy', text: `${fmtFixed(rate / s.norm, 2)} (${fmtFixed(ci.lower / s.norm, 2)} … ${fmtFixed(ci.upper / s.norm, 2)})`, value: rate / s.norm },
      { label: 'wskaźnik rozproszenia liczby błędów na gracza', text: Number.isFinite(d) ? fmtFixed(d, 2) : 'brak (zero błędów)', ...(Number.isFinite(d) ? { value: d } : {}) },
      { label: `obszar odrzucenia (p ≤ ${fmtFixed(ALPHA, 2)})`, text: runsText(regionRuns(rejectRegion(mu0, s.side))) },
      { label: 'rzeczywista szansa fałszywego alarmu (rachunek)', text: fmtPct(alarmChance(mu0, mu0, s.side), 1), value: alarmChance(mu0, mu0, s.side) },
      { label: `szansa alarmu przy prawdziwym tempie ${fmtNum(s.truth, 2)} (rachunek)`, text: fmtPct(alarmChance(mu0, s.truth * s.hours, s.side, s.players, s.cv), 1), value: alarmChance(mu0, s.truth * s.hours, s.side, s.players, s.cv), strong: true },
    ];
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      out.push({ label: `alarmy w testach (${fmtInt(s.players)} graczy)`, text: fmtPct(st.worlds.alarms / done, 1), value: st.worlds.alarms / done, strong: true });
      if (st.worlds.dispN > 0) out.push({ label: 'średni wskaźnik rozproszenia w testach', text: fmtFixed(st.worlds.disp / st.worlds.dispN, 2), value: st.worlds.disp / st.worlds.dispN });
    }
    return out;
  },
  actions: [
    {
      id: 'testy',
      label: `${fmtInt(WORLDS)} testów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const { s } = st;
        const reg = rejectRegion(s.norm * s.hours, s.side);
        let acc = { done: 0, alarms: 0, disp: 0, dispN: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const counts = playerCounts(s.truth, s.hours / s.players, s.players, s.cv, rng);
          const total = counts.reduce((a, b) => a + b, 0);
          const d = dispersion(counts);
          acc = { done: acc.done + 1, alarms: acc.alarms + (rejected(reg, total) ? 1 : 0), disp: acc.disp + (Number.isFinite(d) ? d : 0), dispN: acc.dispN + (Number.isFinite(d) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: acc };
        }
        return { ...st, worlds: acc };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
