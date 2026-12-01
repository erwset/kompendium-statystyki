/**
 * Lekcja 8.B13 — piaskownica: godziny gry przed i po, prawdziwe tempo przed i po, liczba graczy w każdym okresie i zmienność tempa
 * między graczami; odczyty: tempa, iloraz z przedziałem, oczekiwane „po”, wartość p (warunkowa dwumianowa), wskaźnik rozproszenia
 * błędów na gracza z ostrzeżeniem; akcja „1 000 światów” losuje światy z prawdziwymi tempami z suwaków i liczy odsetek alarmów.
 * Na ustawieniach startowych dane są te z kroków; po zmianie ustawień błędy losujemy z ziarna.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { poissonRatioTest, type TestResult } from '../../stats/htest';
import {
  ALPHA, HOURS_AFTER, HOURS_BEFORE, K_AFTER, LEVEL, NORM, PLAYERS_AFTER, PLAYERS_BEFORE, STREAM_SANDBOX, STREAM_SANDBOX_WORLDS,
  alarmRule, countsOf, dispersion, lessonData, playerCounts, playerTimes, shareOf,
} from './model';
import { splitBars, tapesActors, type TapeSet } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
/** Powyżej tylu błędów nie rysujemy kropek (zlewałyby się w pasek). */
const MAX_DOTS = 150;
const RATE_AFTER = K_AFTER / HOURS_AFTER;
const WARN = 1.5;
const TOP = { x0: -11, x1: 11, y0: 3.4, y1: 8.74 };
const BARS = { x0: -9.4, x1: 9.4, y0: -9.4, y1: 1.6 };

interface Settings {
  h1: number;
  h2: number;
  r1: number;
  r2: number;
  n1: number;
  n2: number;
  cv: number;
}

interface SandboxState {
  s: Settings;
  before: number[][];
  after: number[][];
  k1: number;
  k2: number;
  test: TestResult | null;
  worlds: { done: number; alarms: number; disp: number; dispN: number } | null;
}

function settings(env: Env): Settings {
  const q = env.params;
  return {
    h1: Math.max(1, Math.round(Number(q.hPrzed))),
    h2: Math.max(1, Math.round(Number(q.hPo))),
    r1: Number(q.rPrzed),
    r2: Number(q.rPo),
    n1: Math.max(2, Math.round(Number(q.nPrzed))),
    n2: Math.max(2, Math.round(Number(q.nPo))),
    cv: Number(q.cv),
  };
}

const fmtBound = (x: number): string => (Number.isFinite(x) ? fmtFixed(x, 2) : 'bez górnej granicy');
const sumOf = (rows: readonly (readonly number[])[]): number => rows.reduce((a, r) => a + r.length, 0);

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie te same liczby co w krokach: ${fmtCount(sumOf(lessonData().before), 'błąd', 'błędy', 'błędów')} w ${fmtInt(HOURS_BEFORE)} godzinach gry przed i ${fmtInt(K_AFTER)} w ${fmtInt(HOURS_AFTER)} godzinach po. Zmień czas obserwacji, prawdziwe tempa, liczbę graczy albo zmienność tempa między graczami, a błędy zostaną wylosowane od nowa (ziarno zmienisz w polu „Ziarno” pod sceną). Akcja „${fmtInt(WORLDS)} światów” losuje kolejne światy z prawdziwymi tempami z suwaków i liczy, jak często test ogłasza różnicę: przy jednakowych tempach przed i po to odsetek fałszywych alarmów, przy różnych — moc testu. Wskaźnik rozproszenia powyżej ${fmtNum(WARN, 1)} to ostrzeżenie, że błędy skupiają się u kilku graczy.`,
  params: [
    { id: 'hPrzed', label: 'godziny gry przed', kind: 'slider', default: HOURS_BEFORE, min: 1, max: 500, step: 1, scale: 'log', format: (v) => `${fmtInt(v)} h` },
    { id: 'hPo', label: 'godziny gry po', kind: 'slider', default: HOURS_AFTER, min: 1, max: 500, step: 1, scale: 'log', format: (v) => `${fmtInt(v)} h` },
    { id: 'rPrzed', label: 'prawdziwe tempo przed (na godzinę)', kind: 'slider', default: NORM, min: 0.05, max: 2, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'rPo', label: 'prawdziwe tempo po (na godzinę)', kind: 'slider', default: RATE_AFTER, min: 0.05, max: 2, step: 0.05, format: (v) => fmtNum(v, 2) },
    { id: 'nPrzed', label: 'liczba graczy przed', kind: 'slider', default: PLAYERS_BEFORE, min: 2, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'nPo', label: 'liczba graczy po', kind: 'slider', default: PLAYERS_AFTER, min: 2, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'cv', label: 'zmienność tempa między graczami', kind: 'slider', default: 0, min: 0, max: 1.5, step: 0.05, format: (v) => fmtNum(v, 2), help: 'Odchylenie tempa graczy podzielone przez średnie tempo: 0 — wszyscy tacy sami, 1 — typowy gracz odbiega od średniej o całą średnią.' },
  ],
  init: (env) => {
    const s = settings(env);
    const same = s.h1 === HOURS_BEFORE && s.h2 === HOURS_AFTER && s.r1 === NORM && s.r2 === RATE_AFTER && s.n1 === PLAYERS_BEFORE && s.n2 === PLAYERS_AFTER && s.cv === 0;
    let before: number[][];
    let after: number[][];
    if (same) ({ before, after } = lessonData());
    else {
      const rng = env.rng(STREAM_SANDBOX);
      before = playerTimes(s.r1, s.h1 / s.n1, s.n1, s.cv, rng);
      after = playerTimes(s.r2, s.h2 / s.n2, s.n2, s.cv, rng);
    }
    const k1 = sumOf(before);
    const k2 = sumOf(after);
    return { s, before, after, k1, k2, test: k1 + k2 > 0 ? poissonRatioTest(k1, s.h1, k2, s.h2, 'two-sided', LEVEL) : null, worlds: null };
  },
  view: (st) => {
    const { s } = st;
    const set: TapeSet = { before: st.before, after: st.after, hoursBefore: s.h1, hoursAfter: s.h2 };
    const many = st.k1 + st.k2 > MAX_DOTS;
    const n = st.k1 + st.k2;
    const share = shareOf(s.h1, s.h2);
    const actors: ActorSpec[] = [...tapesActors(set, { grow: 1, dots: 1, labels: 1, hideDots: many }, TOP, ['przed', 'po'])];
    const labels: LabelItem[] = [];
    if (many) labels.push({ key: 'dużo', pos: [TOP.x1, TOP.y1 - 0.3, 0], text: `kropek nie rysujemy: błędów jest ponad ${fmtInt(MAX_DOTS)}`, style: 'muted', anchor: 'right' });
    if (n > 0) actors.push(...splitBars({ n, p0: share, k: st.k2, band: BARS }));
    else labels.push({ key: 'brak', pos: [0, -4, 0], text: 'brak błędów w obu okresach: nie ma czego porównać', style: 'value', anchor: 'center' });
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      labels.push({ key: 'swiaty', pos: [TOP.x0, TOP.y1 + 0.5, 0], text: `${fmtInt(st.worlds.done)} światów: alarm w ${fmtPct(st.worlds.alarms / done, 1)}`, style: 'value', color: 'accent', anchor: 'left' });
    }
    actors.push({ kind: 'labels', id: 'pias-podpisy', items: labels });
    return {
      camera: flatCamera(23.4, 13, [0, 0, 0]),
      actors,
      caption: n > 0 ? `Górą taśmy z błędami; dolny pas to świat bez efektu: dwumianowy z sumą ${fmtInt(n)} błędów i udziałem czasu po ${fmtNum(share, 3)}. Zapalone słupki składają się na wartość p.` : 'Bez błędów test nie ma co porównywać.',
    };
  },
  readouts: (st) => {
    const { s, test } = st;
    const out: Readout[] = [
      { label: 'tempo przed', text: `${fmtInt(st.k1)} / ${fmtInt(s.h1)} = ${fmtFixed(st.k1 / s.h1, 2)} na godzinę`, value: st.k1 / s.h1 },
      { label: 'tempo po', text: `${fmtInt(st.k2)} / ${fmtInt(s.h2)} = ${fmtFixed(st.k2 / s.h2, 2)} na godzinę`, value: st.k2 / s.h2 },
    ];
    if (!test) {
      out.push({ label: 'wartość p', text: 'brak błędów: nie ma czego porównać', strong: true });
    } else {
      const share = shareOf(s.h1, s.h2);
      const ratio = test.estimate ?? NaN;
      const ci = test.ci!;
      const d = dispersion(countsOf(st.before), s.h1 / s.n1, countsOf(st.after), s.h2 / s.n2);
      out.push(
        { label: 'iloraz temp (tempo po / tempo przed)', text: `${st.k1 === 0 || !Number.isFinite(ratio) ? 'nieokreślony (0 błędów przed)' : fmtFixed(ratio, 2)} (przedział ${fmtInt(LEVEL * 100)}%: ${fmtBound(ci.lower)} … ${fmtBound(ci.upper)})`, ...(Number.isFinite(ratio) ? { value: ratio } : {}) },
        { label: 'udział czasu po', text: fmtNum(share, 3), value: share },
        { label: 'oczekiwane błędy po (suma błędów × udział czasu po)', text: fmtFixed((st.k1 + st.k2) * share, 1), value: (st.k1 + st.k2) * share },
        { label: 'wartość p (warunkowa dwumianowa)', text: fmtP(test.pValue), value: test.pValue, strong: true },
        { label: 'wskaźnik rozproszenia błędów na gracza', text: Number.isFinite(d) ? `${fmtFixed(d, 2)}${d > WARN ? ` — powyżej ${fmtNum(WARN, 1)}: błędy skupiają się u kilku graczy, wartość p jest zbyt optymistyczna` : ''}` : 'brak (zero błędów)', ...(Number.isFinite(d) ? { value: d } : {}) },
      );
    }
    if (st.worlds) {
      const done = Math.max(1, st.worlds.done);
      out.push({ label: `alarmy w światach (próg p ≤ ${fmtFixed(ALPHA, 2)})`, text: fmtPct(st.worlds.alarms / done, 1), value: st.worlds.alarms / done, strong: true });
      if (st.worlds.dispN > 0) out.push({ label: 'średni wskaźnik rozproszenia w światach', text: fmtFixed(st.worlds.disp / st.worlds.dispN, 2), value: st.worlds.disp / st.worlds.dispN });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_SANDBOX_WORLDS);
        const { s } = st;
        const rule = alarmRule(shareOf(s.h1, s.h2));
        let acc = { done: 0, alarms: 0, disp: 0, dispN: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const c1 = playerCounts(s.r1, s.h1 / s.n1, s.n1, s.cv, rng);
          const c2 = playerCounts(s.r2, s.h2 / s.n2, s.n2, s.cv, rng);
          const k1 = c1.reduce((a, b) => a + b, 0);
          const k2 = c2.reduce((a, b) => a + b, 0);
          const d = dispersion(c1, s.h1 / s.n1, c2, s.h2 / s.n2);
          acc = { done: acc.done + 1, alarms: acc.alarms + (rule(k2, k1 + k2) ? 1 : 0), disp: acc.disp + (Number.isFinite(d) ? d : 0), dispN: acc.dispN + (Number.isFinite(d) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: acc };
        }
        return { ...st, worlds: acc };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};
