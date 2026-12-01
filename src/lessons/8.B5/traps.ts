/**
 * Lekcja 8.B5 — pułapki: (1) „Mann–Whitney to test median”, (2) „istotny, więc średni czas czekania spadł”,
 * (3) „rozrzuty różne? rangi się tym nie przejmują”. Każdy pokaz losuje własne światy (strumienie 21–26).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import { moodMedianTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { BASE_FRAME_MS } from '../../world';
import { ALPHA, LOAD_MEDIAN_SEC, LOAD_SIGMA, SPREAD_N, TRAP_N, TRAP_WORLDS, TRAP_X, fastMW, stretchAbove } from './model';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };
const CHUNK = 50;
const clampTo = (xs: number[], hi: number): number[] => xs.map((x) => Math.min(x, hi));
const share = (part: number, total: number): number => part / Math.max(1, total);

// ───────────────────────────── pułapka 1: to nie test median ─────────────────────────────

const T1_DOMAIN: [number, number] = [0, 16];

interface MedianState {
  x: number;
  before: number[];
  after: number[];
  worlds: { done: number; mw: number; mood: number } | null;
}

function medianWorld(x: number, rng: Rng): { before: number[]; after: number[] } {
  const one = (): number => LOAD_MEDIAN_SEC * Math.exp(LOAD_SIGMA * rng.normal());
  const before = Array.from({ length: TRAP_N }, one);
  const after = Array.from({ length: TRAP_N }, () => stretchAbove(one(), x));
  return { before, after };
}

const shortShare = (xs: number[]): number => xs.filter((v) => v < LOAD_MEDIAN_SEC).length / xs.length;
const longerShare = (before: number[], after: number[]): number => 1 - fastMW(before, after).u / (before.length * after.length);

const medianDemo: Demo<MedianState> = {
  intro: `Przed i po: te same ładowania (mediana ${fmtNum(LOAD_MEDIAN_SEC)} s), ale w grupie „po” ładowania dłuższe niż ${fmtNum(LOAD_MEDIAN_SEC)} s mnożymy przez wybrany mnożnik. Mediana świata stoi w miejscu (połowa ładowań krótsza niż ${fmtNum(LOAD_MEDIAN_SEC)} s w obu grupach). Puść ${fmtInt(TRAP_WORLDS)} światów przy mnożniku ${fmtNum(TRAP_X[TRAP_X.length - 1], 1)} i porównaj alarmy obu testów.`,
  params: [{ id: 'x', label: 'mnożnik ładowań powyżej mediany po', kind: 'slider', default: TRAP_X[TRAP_X.length - 1], values: TRAP_X, format: (v) => fmtNum(v, 1) }],
  init: (env: Env) => {
    const x = Number(env.params.x);
    return { x, ...medianWorld(x, env.rng(21)), worlds: null };
  },
  view: (s) => {
    const rows = dotRows({ id: 'p1', groups: [{ values: clampTo(s.before, T1_DOMAIN[1]), color: 'blue', name: 'przed' }, { values: clampTo(s.after, T1_DOMAIN[1]), color: 'orange', name: 'po' }], domain: T1_DOMAIN, band: BAND, axisTitle: 'czas ładowania (s)', block: 0.2 });
    const labels: LabelItem[] = s.worlds
      ? [{ key: 'w', pos: [BAND.x0, BAND.y0 - 1.3, 0], text: `${fmtInt(s.worlds.done)} światów: Mann–Whitney ${fmtPct(share(s.worlds.mw, s.worlds.done), 1)}, Mood ${fmtPct(share(s.worlds.mood, s.worlds.done), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return { camera: CAM, actors: [...rows.actors, { kind: 'labels', id: 'p1-swiaty', items: labels }], caption: `Jeden świat: w obu grupach połowa ładowań trwa krócej niż ${fmtNum(LOAD_MEDIAN_SEC)} s, ale górna połowa „po” jest rozciągnięta.` };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'mediana świata (obie grupy)', text: `${fmtFixed(LOAD_MEDIAN_SEC, 2)} s` },
      { label: `ładowania krótsze niż ${fmtNum(LOAD_MEDIAN_SEC)} s (ten świat)`, text: `przed ${fmtPct(shortShare(s.before), 0)}, po ${fmtPct(shortShare(s.after), 0)}` },
      { label: 'szansa, że sesja po jest dłuższa', text: fmtFixed(longerShare(s.before, s.after), 2), strong: true },
      { label: 'p Manna–Whitneya (ten świat)', text: fmtP(fastMW(s.before, s.after).p) },
      { label: 'p testu mediany Mooda (ten świat)', text: fmtP(moodMedianTest([s.before, s.after]).pValue) },
    ];
    if (s.worlds) {
      out.push({ label: 'alarmy Manna–Whitneya', text: fmtPct(share(s.worlds.mw, s.worlds.done), 1), value: share(s.worlds.mw, s.worlds.done), strong: true });
      out.push({ label: 'alarmy testu Mooda', text: fmtPct(share(s.worlds.mood, s.worlds.done), 1), value: share(s.worlds.mood, s.worlds.done) });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(22);
        let w = { done: 0, mw: 0, mood: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          const d = medianWorld(s.x, rng);
          const mw = fastMW(d.before, d.after).p < ALPHA ? 1 : 0;
          const mood = moodMedianTest([d.before, d.after]).pValue < ALPHA ? 1 : 0;
          w = { done: w.done + 1, mw: w.mw + mw, mood: w.mood + mood };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: istotny, więc średnia spadła ─────────────────────────────

const T2_N = 200;
const T2_SHIFT = 0.8;
const T2_HANG = 30;
const T2_EVERY = 10;
const T2_DOMAIN: [number, number] = [0, 40];

interface HangState {
  hang: boolean;
  before: number[];
  after: number[];
}

const hangDemo: Demo<HangState> = {
  intro: `${fmtInt(T2_N)} + ${fmtInt(T2_N)} sesji; po zmianie mediana ładowania spada do ${fmtPct(T2_SHIFT)} dawnej. Przełącznik dokłada ${fmtInt(T2_HANG)} s co ${fmtInt(T2_EVERY)}. ładowaniu „po” (zawieszenie). Patrz na odczyty przed i po przełączeniu.`,
  params: [{ id: 'hang', label: `co ${fmtInt(T2_EVERY)}. ładowanie po zawiesza się na +${fmtInt(T2_HANG)} s`, kind: 'toggle', default: false }],
  init: (env: Env) => {
    const rng = env.rng(23);
    const before = Array.from({ length: T2_N }, () => LOAD_MEDIAN_SEC * Math.exp(LOAD_SIGMA * rng.normal()));
    const after = Array.from({ length: T2_N }, () => LOAD_MEDIAN_SEC * T2_SHIFT * Math.exp(LOAD_SIGMA * rng.normal()));
    const hang = env.params.hang === true;
    return { hang, before, after: hang ? after.map((v, i) => (i % T2_EVERY === T2_EVERY - 1 ? v + T2_HANG : v)) : after };
  },
  view: (s) => {
    const rows = dotRows({ id: 'p2', groups: [{ values: clampTo(s.before, T2_DOMAIN[1]), color: 'blue', name: 'przed' }, { values: clampTo(s.after, T2_DOMAIN[1]), color: 'orange', name: 'po' }], domain: T2_DOMAIN, band: BAND, axisTitle: 'czas ładowania (s)', block: 0.22 });
    return { camera: CAM, actors: rows.actors, caption: s.hang ? 'Zawieszone ładowania odjeżdżają w prawo — każde przegrywa najwyżej swoje pary.' : 'Bez zawieszeń: sesje „po” wyraźnie krótsze.' };
  },
  readouts: (s) => {
    const r = fastMW(s.before, s.after);
    const sh = r.u / (s.before.length * s.after.length);
    return [
      { label: 'szansa przewagi (po krótsza)', text: fmtFixed(sh, 2), value: sh, strong: true },
      { label: 'p Manna–Whitneya', text: fmtP(r.p) },
      { label: 'średni czas ładowania przed', text: `${fmtFixed(mean(s.before), 2)} s`, value: mean(s.before) },
      { label: 'średni czas ładowania po', text: `${fmtFixed(mean(s.after), 2)} s`, value: mean(s.after), strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 3: różne rozrzuty ─────────────────────────────

const T3_SPREADS = [0.5, 1, 2, 3];
const T3_SD = 1;
const T3_WORLDS = 1000;
const T3_DOMAIN: [number, number] = [BASE_FRAME_MS - 10, BASE_FRAME_MS + 10];

interface SpreadState {
  ratio: number;
  before: number[];
  after: number[];
  worlds: { done: number; alarms: number } | null;
}

function spreadWorld(ratio: number, rng: Rng): { before: number[]; after: number[] } {
  const before = Array.from({ length: SPREAD_N[0] }, () => BASE_FRAME_MS + T3_SD * rng.normal());
  const after = Array.from({ length: SPREAD_N[1] }, () => BASE_FRAME_MS + T3_SD * ratio * rng.normal());
  return { before, after };
}

const clampDomain = (xs: number[]): number[] => xs.map((x) => Math.min(T3_DOMAIN[1], Math.max(T3_DOMAIN[0], x)));

const spreadDemo: Demo<SpreadState> = {
  intro: `Efektu nie ma: obie grupy mają ten sam środek (${fmtNum(BASE_FRAME_MS, 1)} ms czasu klatki), więc szansa przewagi wynosi dokładnie 0,5. Różni się tylko rozrzut, a grupy są nierówne: ${fmtInt(SPREAD_N[0])} + ${fmtInt(SPREAD_N[1])} sesji. Ustaw stosunek rozrzutów i puść ${fmtInt(T3_WORLDS)} światów.`,
  params: [{ id: 'ratio', label: 'stosunek rozrzutów po/przed', kind: 'slider', default: T3_SPREADS[T3_SPREADS.length - 1], values: T3_SPREADS, format: (v) => fmtNum(v, 1) }],
  init: (env: Env) => {
    const ratio = Number(env.params.ratio);
    return { ratio, ...spreadWorld(ratio, env.rng(25)), worlds: null };
  },
  view: (s) => {
    const rows = dotRows({ id: 'p3', groups: [{ values: clampDomain(s.before), color: 'blue', name: 'przed' }, { values: clampDomain(s.after), color: 'orange', name: 'po' }], domain: T3_DOMAIN, band: BAND, axisTitle: 'czas klatki (ms)' });
    const labels: LabelItem[] = s.worlds
      ? [{ key: 'w', pos: [BAND.x0, BAND.y0 - 1.3, 0], text: `${fmtInt(s.worlds.done)} światów bez efektu: alarmy ${fmtPct(share(s.worlds.alarms, s.worlds.done), 1)} (powinno ${fmtPct(ALPHA)})`, style: 'value', anchor: 'left' }]
      : [];
    return { camera: CAM, actors: [...rows.actors, { kind: 'labels', id: 'p3-swiaty', items: labels }], caption: 'Jeden świat bez efektu: ten sam środek, różne rozrzuty.' };
  },
  readouts: (s) => {
    const r = fastMW(s.before, s.after);
    const out: Readout[] = [
      { label: 'szansa przewagi (ten świat)', text: fmtFixed(r.u / (s.before.length * s.after.length), 2) },
      { label: 'p Manna–Whitneya (ten świat)', text: fmtP(r.p) },
    ];
    if (s.worlds) out.push({ label: 'fałszywe alarmy', text: fmtPct(share(s.worlds.alarms, s.worlds.done), 1), value: share(s.worlds.alarms, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T3_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(26);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < T3_WORLDS; i++) {
          const d = spreadWorld(s.ratio, rng);
          w = { done: w.done + 1, alarms: w.alarms + (fastMW(d.before, d.after).p < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < T3_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T3_WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: 'test-median',
    title: 'To nie jest test median',
    claim: '„Mann–Whitney to nieparametryczny test median.”',
    body: `Kusi, bo tak bywa opisywany w ściągach. Ale test liczy wygrane w parach, czyli pyta o [[szansa przewagi|szansę przewagi]]. Gdy kształty grup się różnią, szansa przewagi może się zmienić przy identycznych medianach — i test słusznie to wykrywa, choć mediany świata stoją. Test mediany Mooda (8.B7) pyta wprost o mediany i w tym samym świecie alarmuje rzadko, niewiele częściej niż dopuszczone ${fmtPct(ALPHA)} (dokładny odsetek pokaże akcja z ${fmtInt(TRAP_WORLDS)} światów). Nie trzyma ${fmtPct(ALPHA)} idealnie, bo nad medianą „po” powstaje luka i mediana z próby się chwieje.`,
    watch: `Przy mnożniku ${fmtNum(TRAP_X[TRAP_X.length - 1], 1)} w obu grupach mniej więcej połowa ładowań trwa krócej niż ${fmtNum(LOAD_MEDIAN_SEC)} s, więc mediana świata stoi. Rośnie za to szansa, że sesja po jest dłuższa. Puść ${fmtInt(TRAP_WORLDS)} światów: Mann–Whitney alarmuje prawie zawsze, test Mooda rzadko. Przy mnożniku ${fmtNum(TRAP_X[0], 1)} Mann–Whitney wraca do ok. ${fmtPct(ALPHA)}.`,
    demo: medianDemo,
    fix: { lessonId: '8.B7', text: 'Gdy pytanie dotyczy mediany — test mediany Mooda albo bootstrap mediany.' },
  },
  {
    id: 'srednia-spadla',
    title: 'Istotny, więc średnia spadła?',
    claim: '„Mann–Whitney istotny, więc średni czas czekania spadł.”',
    body: `Kusi, bo „zwykle krócej” brzmi jak „średnio krócej”. Ale rangi nie widzą, o ile sesja jest dłuższa: zawieszone ładowanie przegrywa najwyżej swoje pary, bez względu na to, czy trwa o sekundę, czy o pół minuty dłużej. Gdy zawiesza się ${fmtPct(1 / T2_EVERY)} ładowań „po”, szansa przewagi spada więc najwyżej o ${fmtNum(1 / T2_EVERY, 2)}, a średni czas czekania może w tym czasie wyraźnie wzrosnąć (zob. 3.20).`,
    watch: `Włącz zawieszenia: szansa przewagi spada tylko trochę i zostaje wyraźnie powyżej 0,5, a średni czas ładowania po przeskakuje średni czas przed.`,
    demo: hangDemo,
    fix: { lessonId: '8.B3', text: 'Gdy pytanie dotyczy średniego (łącznego) czasu czekania — test t Welcha.' },
  },
  {
    id: 'rozne-rozrzuty',
    title: 'Różne rozrzuty to też różnica',
    claim: '„Rozrzuty różne? Rangi się tym nie przejmują.”',
    body: 'Kusi, bo test „nie zakłada dzwonu”. Ale zakłada coś innego: w świecie bez efektu obie grupy mają ten sam rozkład (założenie b). Przy tym samym środku i szansie przewagi dokładnie 0,5, ale różnych rozrzutach i nierównych grupach, rozkład U jest szerszy albo węższy niż w tablicy — test alarmuje za często albo za rzadko.',
    watch: `Przy stosunku ${fmtNum(T3_SPREADS[T3_SPREADS.length - 1], 1)} (mała grupa bardziej rozrzucona) puść światy: alarmów wychodzi wyraźnie więcej niż ${fmtPct(ALPHA)}. Przy ${fmtNum(T3_SPREADS[0], 1)} — mniej niż ${fmtPct(ALPHA)}, przy 1 — ok. ${fmtPct(ALPHA)}.`,
    demo: spreadDemo,
    fix: { lessonId: '8.B6', text: 'Gdy rozrzuty grup się różnią — test Brunnera–Munzela.' },
  },
];
