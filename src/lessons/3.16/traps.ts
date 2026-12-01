/**
 * Lekcja 3.16 — pułapki. 1: tablica t działa tylko dla danych normalnych (log-normalne długości sesji dają za dużo fałszywych alarmów).
 * 2: stopnie swobody liczy się od sesji, nie od klatek. Pokazy: histogram t z symulacji, odsetki z danych obok wzoru.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { tPdf, tQuantile } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import { LOG_SIGMA, REPS, SIGMA, STREAM, TRAP1, TRAP2, alarmWithLimitOf, countAbove, countAbs, countBelow, simulate, type Kind, type Sim } from './model';
import { BOX_SMALL, dfGen, SMALL_CAM, SMALL_TOP, pct1, plainHistScene, sesji, type Curve, type Marker, type PlainHist } from './scene';

const F3 = (x: number): string => fmtFixed(x, 3);
const T_DF = (df: number): string => fmtCount(df, 'stopień swobody', 'stopnie swobody', 'stopni swobody');
const num = (v: unknown, def: number, lo: number, hi: number): number => {
  const x = Math.round(Number(v));
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : def;
};
const bell: Curve = { key: 'dzwon', f: (x) => normalPdf(x, 0, 1), color: 'muted', dashed: true, tag: 'dzwon' };
const LIMIT_5 = 0.05;
const limitOf = (df: number): number => tQuantile(0.975, df);

/** Histogram t dla `df` stopni swobody; wyniki za granicą ±`limit` pomarańczowe. */
function tHist(sim: Sim, df: number, limit: number, markers: Marker[], key: string): PlainHist {
  return {
    key,
    values: sim.values,
    domain: [-6, 6],
    width: 0.25,
    collect: true,
    cuts: [-limit, limit],
    orange: (lo, hi) => lo >= limit - 1e-9 || hi <= -limit + 1e-9,
    curves: [{ key: 't', f: (x) => tPdf(x, df), color: 'ink', tag: 't' }, bell],
    markers,
    xTicks: [-6, -4, -2, 0, 2, 4, 6],
    xTitle: `t (${T_DF(df)}); skrajne słupki zbierają wszystko poza ±6`,
    unit: 't',
  };
}

// ───────────────────────────── pułapka 1: dane nienormalne ─────────────────────────────

interface Trap1State {
  sim: Sim;
}
const demo1: Demo<Trap1State> = {
  params: [
    { id: 'lognormalne', label: `Dane log-normalne (σ ${fmtNum(LOG_SIGMA, 1)})`, help: 'Wyłączone: czasy klatki z dzwonu. Włączone: długości sesji, skośne, z długim prawym ogonem, o tej samej średniej i tym samym odchyleniu.', kind: 'toggle', default: false },
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: TRAP1.n, min: 3, max: 50, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const kind: Kind = env.params.lognormalne === true ? 'lognormalne' : 'normalne';
    const n = num(env.params.sesje, TRAP1.n, 3, 50);
    return { sim: simulate(env, 't', kind, n, n, SIGMA, REPS, STREAM.pulapka1) };
  },
  view: (s) => {
    const df = s.sim.n - 1;
    const limit = limitOf(df);
    const markers: Marker[] = [
      { key: 'l-', value: -limit, text: F3(-limit), row: 0, color: 'ink' },
      { key: 'l+', value: limit, text: F3(limit), row: 0, color: 'ink' },
    ];
    const what = s.sim.kind === 'lognormalne' ? 'log-normalne długości sesji' : 'normalne czasy klatki';
    return plainHistScene(
      tHist(s.sim, df, limit, markers, `p1-${s.sim.kind}-${s.sim.n}`),
      SMALL_CAM,
      BOX_SMALL,
      SMALL_TOP,
      `Wynik t z ${fmtCountCase(s.sim.n, 'sesji', 'sesji')}: ${what}`,
      'słupki: wyniki t · krzywa: rozkład t · przerywana: dzwon · kreski: granica z tablicy t',
      'Pomarańczowe słupki leżą za granicą z tablicy; przy danych skośnych krzywa t przestaje pasować do słupków.',
    );
  },
  readouts: (s): Readout[] => {
    const limit = limitOf(s.sim.n - 1);
    const R = s.sim.reps;
    const all = countAbs(s.sim.values, limit) / R;
    return [
      { label: `Za granicą ±${F3(limit)}`, text: pct1(all), value: all, strong: true, tag: 'alarm' },
      { label: 'Z dołu / z góry', text: `${pct1(countBelow(s.sim.values, -limit) / R)} / ${pct1(countAbove(s.sim.values, limit) / R)}`, tag: 'alarm' },
      { label: 'Tyle obiecuje tablica', text: pct1(LIMIT_5), value: LIMIT_5 },
    ];
  },
  intro: `Tablica t obiecuje ${fmtInt(100 * LIMIT_5)}% fałszywych alarmów. Zostaw ${sesji(TRAP1.n)} i dane normalne, potem włącz dane log-normalne i zobacz, ile naprawdę wypada za granicą.`,
};

// ───────────────────────────── pułapka 2: klatki zamiast sesji ─────────────────────────────

interface Trap2State {
  sim: Sim;
  rows: number;
}
const DF_TRUE = TRAP2.sessions - 1;
const demo2: Demo<Trap2State> = {
  params: [{ id: 'liczebnosc', label: 'Liczebność wpisana w tablicę', help: `Prawdziwa liczebność to ${fmtInt(TRAP2.sessions)} sesji. Suwak pokazuje, co się stanie, gdy wpiszesz tyle, ile jest klatek.`, kind: 'slider', default: TRAP2.rows, min: TRAP2.sessions, max: TRAP2.rows, step: 1, scale: 'log', format: (v) => fmtInt(v) }],
  init: (env) => ({
    sim: simulate(env, 't', 'normalne', TRAP2.sessions, TRAP2.sessions, SIGMA, TRAP2.repsT, STREAM.pulapka2),
    rows: num(env.params.liczebnosc, TRAP2.rows, TRAP2.sessions, TRAP2.rows),
  }),
  view: (s) => {
    const used = limitOf(s.rows - 1);
    const right = limitOf(DF_TRUE);
    const markers: Marker[] = [
      { key: 'p-', value: -right, text: F3(-right), row: 0, color: 'muted' },
      { key: 'p+', value: right, text: F3(right), row: 0, color: 'muted' },
      { key: 'u-', value: -used, text: F3(-used), row: 1, color: 'ink' },
      { key: 'u+', value: used, text: F3(used), row: 1, color: 'ink' },
    ];
    return plainHistScene(
      tHist(s.sim, DF_TRUE, used, markers, `p2-${s.rows}`),
      SMALL_CAM,
      BOX_SMALL,
      SMALL_TOP,
      `Wynik t z ${fmtCountCase(TRAP2.sessions, 'sesji', 'sesji')}, granica dla ${fmtInt(s.rows)}`,
      `słupki: t z ${fmtInt(TRAP2.sessions)} sesji · kreski: dolny rząd granica właściwa, górny granica wpisana`,
      'Im większą liczebność wpiszesz, tym bliżej środka leży granica i tym więcej słupków robi się pomarańczowych.',
    );
  },
  readouts: (s): Readout[] => {
    const used = limitOf(s.rows - 1);
    const data = countAbs(s.sim.values, used) / s.sim.reps;
    const formula = alarmWithLimitOf(DF_TRUE, s.rows - 1);
    return [
      { label: `Granica z tablicy dla ${dfGen(s.rows - 1)}`, text: F3(used), value: Math.round(used * 1000) / 1000, tag: 'granica' },
      { label: `Granica właściwa (${T_DF(DF_TRUE)})`, text: F3(limitOf(DF_TRUE)), value: Math.round(limitOf(DF_TRUE) * 1000) / 1000 },
      { label: 'Fałszywe alarmy: dane', text: pct1(data), value: data, strong: true, tag: 'alarm' },
      { label: 'Fałszywe alarmy: wzór', text: pct1(formula), value: formula },
    ];
  },
  intro: `Mamy ${sesji(TRAP2.sessions)}, ale ${fmtInt(TRAP2.rows)} klatek. Suwak ustawia liczebność, którą wpisujesz w tablicę. Zacznij od ${fmtInt(TRAP2.rows)}, potem zjedź do ${fmtInt(TRAP2.sessions)}.`,
};

const ALARM_ROWS = alarmWithLimitOf(DF_TRUE, TRAP2.rows - 1);

export const traps: Trap[] = [
  {
    id: 'tablica-dla-kazdych-danych',
    title: 'Tablica t działa dla każdych danych',
    claim: `„Mam ${fmtCount(TRAP1.n, 'sesję', 'sesje', 'sesji')} i granicę ${F3(limitOf(TRAP1.n - 1))} z tablicy t, więc fałszywych alarmów będzie ${fmtInt(100 * LIMIT_5)}%.”`,
    body: `Rozkład t powstał z sesji o rozkładzie normalnym. Wynik t jest ilorazem dwóch rzeczy liczonych z tych samych sesji, a tablica zakłada, że oba składniki zachowują się jak przy dzwonie. Długości sesji są skośne (log-normalne, σ = ${fmtNum(LOG_SIGMA, 1)}): kilka bardzo długich sesji i wiele krótkich. Typowa próba nie zawiera żadnej z tych długich sesji, więc jej średnia wychodzi poniżej prawdziwej, a odchylenie z próby jest wtedy jeszcze mniejsze. Wynik t dostaje duży minus. Przy ${fmtInt(TRAP1.n)} sesjach daje to ok. ${pct1(TRAP1.lognormalAlarm)} fałszywych alarmów zamiast ${fmtInt(100 * LIMIT_5)}%, prawie wszystkie z dołu. Przy ${fmtInt(TRAP1.nBig)} sesjach nadal ok. ${pct1(TRAP1.lognormalAlarmBig)}. Takie dane najpierw sprawdzamy (założenia, lekcja 7.11) albo przekształcamy logarytmem (lekcja 3.20); gdy to nie pomaga, próbę powtarza się komputerowo (bootstrap, lekcja 6.8).`,
    watch: `Zostaw ${sesji(TRAP1.n)} i włącz „Dane log-normalne”. Porównaj odsetek za granicą z ${fmtInt(100 * LIMIT_5)}% z tablicy i zobacz odczyt „Z dołu / z góry”. Potem ustaw ${fmtInt(TRAP1.nBig)} sesji: błąd maleje, ale nie znika.`,
    demo: demo1,
    fix: { lessonId: '7.11', text: 'Założenia i ich sprawdzanie' },
  },
  {
    id: 'stopnie-to-wiersze',
    title: 'Stopnie swobody to liczba wierszy',
    claim: `„Mam ${fmtInt(TRAP2.rows)} klatek z ${fmtInt(TRAP2.sessions)} sesji, więc ${T_DF(TRAP2.rows - 1)} i granica ${F3(limitOf(TRAP2.rows - 1))}.”`,
    body: `Niezależne od siebie są sesje, nie klatki: klatki jednej sesji pochodzą z tego samego komputera i są do siebie podobne. Wynik t liczymy ze średnich ${fmtInt(TRAP2.sessions)} sesji, więc ma ${T_DF(DF_TRUE)} i granicę ${F3(limitOf(DF_TRUE))}. Jeśli wpiszesz liczbę klatek, granica spada do ${F3(limitOf(TRAP2.rows - 1))}, a przy tym samym t test staje się zbyt łatwy: ${pct1(ALARM_ROWS)} fałszywych alarmów zamiast ${fmtInt(100 * LIMIT_5)}%. Liczebność w tablicy to liczba niezależnych jednostek (lekcje 7.1 i 12.1), nie liczba wierszy w tabeli.`,
    watch: `Zacznij od ${fmtInt(TRAP2.rows)} i przesuwaj suwak w dół. Odsetek fałszywych alarmów (dane i wzór) spada do ${fmtInt(100 * LIMIT_5)}%, gdy wpisana liczebność jest równa liczbie sesji (${fmtInt(TRAP2.sessions)}).`,
    demo: demo2,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja' },
  },
];
