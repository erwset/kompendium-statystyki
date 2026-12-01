/**
 * Lekcja 8.A2 — pułapki: (1) „średnia wzrosła jeszcze bardziej, więc wynik pewniejszy” (jedna sesja z przycięciami),
 * (2) „3 600 klatek to 3 600 obserwacji” (pseudoreplikacja), (3) „p = 0,08, więc Hol się nie zmienił” (moc przy 9 sesjach).
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera, formula, term } from '../../engine/testCard';
import type { Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { pValueT, powerTTest } from '../../stats/htest';
import {
  ALPHA,
  EFFECT_VALUES,
  FRAMES_PER_SESSION,
  HOL,
  LEVEL,
  OUTLIER_MS,
  REFERENCE,
  SIGMA_KNOWN,
  TRAP3_EFFECT,
  critAt,
  drawSessionsWithFrames,
  frameAlarmRate,
  meanOf,
  sampleSd,
  tOf,
  tTest,
} from './model';
import { dataBand } from './scene';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };
const WORLDS = 1000;
const CHUNK = 50;
/** Pułapka 2: świat to 3 600 klatek — mniejsze porcje, żeby nie przycinać klatek. */
const FRAMES_CHUNK = 10;
const N = HOL.length;

const worldsLabel = (text: string): LabelItem => ({ key: 'w', pos: [BAND.x0, BAND.y0 - 1.5, 0], text, style: 'value', anchor: 'left' });

// ───────────────────────────── pułapka 1: jedna sesja z przycięciami ─────────────────────────────

const WITH_OUTLIER = [...HOL.slice(0, -1), OUTLIER_MS];
const OUT_ORIG = HOL[HOL.length - 1];

interface OutlierState {
  xs: number[];
}

function tSubstitution(xs: readonly number[]): LiveFormula {
  const m = meanOf(xs);
  const s = sampleSd(xs);
  const { t } = tOf(xs, REFERENCE);
  return formula(term('t', t, 2, 't'), ['(', term('średnia', m, 2, 'srednia'), '−', term('wartość odniesienia', REFERENCE, 1), ')', '/', '(', term('odchylenie z próby', s, 2), '/', term('pierwiastek z liczby sesji', Math.sqrt(xs.length), 0), ')']);
}

const outlierDemo: Demo<OutlierState> = {
  intro: `Przełącznik zamienia najwolniejszą sesję (${fmtNum(OUT_ORIG, 1)} ms) na sesję z przycięciami (${fmtNum(OUTLIER_MS, 1)} ms). Patrz na licznik i mianownik t.`,
  params: [{ id: 'przyciecia', label: 'jedna sesja z przycięciami', kind: 'toggle', default: false }],
  init: (env) => ({ xs: env.params.przyciecia === true ? [...WITH_OUTLIER] : [...HOL] }),
  view: (s) => ({
    camera: CAM,
    actors: dataBand(s.xs, { reference: REFERENCE, devs: 0, band: BAND, id: 'p1', name: 'sesje', domain: [10, Math.max(17, Math.ceil(OUTLIER_MS))] }),
    caption: 'Sesje Holu; jedna wartość odstająca ciągnie średnią i rozpycha odchylenie.',
  }),
  formulas: (s) => [tSubstitution(s.xs)],
  readouts: (s) => {
    const { t, df } = tOf(s.xs, REFERENCE);
    return [
      { label: 'średnia', text: `${fmtFixed(meanOf(s.xs), 2)} ms`, value: meanOf(s.xs) },
      { label: 'odchylenie z próby', text: `${fmtFixed(sampleSd(s.xs), 2)} ms`, value: sampleSd(s.xs) },
      { label: 't', text: fmtFixed(t, 2), value: t, strong: true },
      { label: 'wartość p', text: fmtP(pValueT(t, df, 'two-sided')), strong: true },
    ];
  },
};

const outT = tOf(WITH_OUTLIER, REFERENCE);

// ───────────────────────────── pułapka 2: klatki zamiast sesji ─────────────────────────────

interface FramesState {
  byFrames: boolean;
  sessions: number[];
  ts: { t: number; df: number };
  tf: { t: number; df: number };
  worlds: { done: number; sessions: number; frames: number } | null;
}

const pOf = (x: { t: number; df: number }): number => pValueT(x.t, x.df, 'two-sided');

const framesDemo: Demo<FramesState> = {
  intro: `Świat bez efektu: ${fmtInt(N)} sesji po ${fmtInt(FRAMES_PER_SESSION)} klatek. Przełącz „licz po klatkach” i puść ${fmtInt(WORLDS)} światów — porównaj odsetek alarmów.`,
  params: [{ id: 'poKlatkach', label: 'licz po klatkach', kind: 'toggle', default: false }],
  init: (env) => {
    const d = drawSessionsWithFrames(N, FRAMES_PER_SESSION, REFERENCE, SIGMA_KNOWN, env.rng(21));
    return { byFrames: env.params.poKlatkach === true, sessions: Array.from(d.sessions), ts: tOf(d.sessions, REFERENCE), tf: tOf(d.frames, REFERENCE), worlds: null };
  },
  view: (s) => {
    const x = s.byFrames ? s.tf : s.ts;
    const m = meanOf(s.sessions);
    const se = (m - REFERENCE) / x.t;
    const margin = Number.isFinite(se) ? Math.abs(critAt(x.df + 1) * se) : 0;
    const w = s.worlds;
    return {
      camera: CAM,
      actors: [
        ...dataBand(s.sessions, { reference: REFERENCE, devs: 0, ci: { lower: m - margin, upper: m + margin }, band: BAND, id: 'p2', name: 'sesje' }),
        { kind: 'labels', id: 'p2-worlds', items: w ? [worldsLabel(`${fmtInt(w.done)} światów: alarmy po sesjach ${fmtPct(w.sessions / Math.max(1, w.done), 1)}, po klatkach ${fmtPct(w.frames / Math.max(1, w.done), 1)}`)] : [] },
      ],
      caption: s.byFrames ? 'Przedział liczony po klatkach: fałszywie wąski.' : 'Przedział liczony po sesjach.',
    };
  },
  readouts: (s) => {
    const x = s.byFrames ? s.tf : s.ts;
    const out: Readout[] = [
      { label: 'obserwacji w teście', text: fmtInt(x.df + 1), value: x.df + 1 },
      { label: 't (ten świat)', text: fmtFixed(x.t, 2), value: x.t, strong: true },
      { label: 'wartość p (ten świat)', text: fmtP(pOf(x)) },
    ];
    if (s.worlds) {
      out.push({ label: 'alarmy po sesjach', text: fmtPct(s.worlds.sessions / Math.max(1, s.worlds.done), 1), value: s.worlds.sessions / Math.max(1, s.worlds.done) });
      out.push({ label: 'alarmy po klatkach', text: fmtPct(s.worlds.frames / Math.max(1, s.worlds.done), 1), value: s.worlds.frames / Math.max(1, s.worlds.done), strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(22);
        let w = { done: 0, sessions: 0, frames: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawSessionsWithFrames(N, FRAMES_PER_SESSION, REFERENCE, SIGMA_KNOWN, rng);
          w = { done: w.done + 1, sessions: w.sessions + (pOf(tOf(d.sessions, REFERENCE)) < ALPHA ? 1 : 0), frames: w.frames + (pOf(tOf(d.frames, REFERENCE)) < ALPHA ? 1 : 0) };
          if ((i + 1) % FRAMES_CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 3: brak dowodu zmiany ─────────────────────────────

interface PowerState {
  effect: number;
  xs: number[];
  worlds: { done: number; alarms: number } | null;
}

const drawHol = (effect: number, rng: { normal(): number }): number[] => Array.from({ length: N }, () => REFERENCE + effect + SIGMA_KNOWN * rng.normal());
const powerOf = (effect: number): number => (effect === 0 ? ALPHA : powerTTest({ effect: effect / SIGMA_KNOWN, n: N, design: 'one-sample' }));

const powerDemo: Demo<PowerState> = {
  intro: `Ustaw prawdziwe spowolnienie Holu i puść ${fmtInt(WORLDS)} światów po ${fmtInt(N)} sesji: jak często test t je wykrywa?`,
  params: [{ id: 'efekt', label: 'prawdziwy efekt (ms)', kind: 'slider', default: TRAP3_EFFECT, values: EFFECT_VALUES, format: (v) => fmtNum(v, 1) }],
  init: (env) => {
    const effect = Number(env.params.efekt);
    return { effect, xs: drawHol(effect, env.rng(31)), worlds: null };
  },
  view: (s) => {
    const r = tTest({ xs: s.xs });
    const w = s.worlds;
    return {
      camera: CAM,
      actors: [
        ...dataBand(s.xs, { reference: REFERENCE, devs: 0, ci: r.ci ?? null, band: BAND, id: 'p3', name: 'sesje' }),
        { kind: 'labels', id: 'p3-worlds', items: w ? [worldsLabel(`${fmtInt(w.done)} światów: test wykrył efekt w ${fmtPct(w.alarms / Math.max(1, w.done), 1)}`)] : [] },
      ],
      caption: 'Jeden świat z prawdziwym efektem; przedział z rozkładu t.',
    };
  },
  readouts: (s) => {
    const r = tTest({ xs: s.xs });
    const out: Readout[] = [
      { label: 't (ten świat)', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: 'wartość p (ten świat)', text: fmtP(r.pValue), strong: true },
      { label: `przedział ${fmtInt(LEVEL * 100)}%`, text: `${fmtFixed(r.ci!.lower, 2)} … ${fmtFixed(r.ci!.upper, 2)} ms` },
      { label: s.effect === 0 ? 'odsetek alarmów (wzór)' : 'moc testu (wzór)', text: fmtPct(powerOf(s.effect), 1), value: powerOf(s.effect) },
    ];
    if (s.worlds) out.push({ label: 'wykryte w światach', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(32);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const { t, df } = tOf(drawHol(s.effect, rng), REFERENCE);
          w = { done: w.done + 1, alarms: w.alarms + (pValueT(t, df, 'two-sided') < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const HOL_RESULT = tTest({ xs: [...HOL] });
const POWER_ONE = powerOf(TRAP3_EFFECT);

export const traps: Trap[] = [
  {
    id: '8.A2-t1',
    title: 'Średnia jeszcze wyżej, więc wynik pewniejszy',
    claim: '„Średnia wzrosła jeszcze bardziej, więc wynik będzie jeszcze pewniejszy.”',
    body: `Kusi, bo licznik t urósł. Ale jedna sesja z przycięciami (${fmtNum(OUTLIER_MS, 1)} zamiast ${fmtNum(OUT_ORIG, 1)} ms) podnosi średnią do ${fmtFixed(meanOf(WITH_OUTLIER), 2)} ms, a odchylenie z próby aż do ${fmtFixed(sampleSd(WITH_OUTLIER), 2)} ms. Mianownik rośnie szybciej niż licznik: t spada do ${fmtFixed(outT.t, 2)}, p rośnie do ${fmtP(pOf(outT))}. Średnia i odchylenie słuchają jednej skrajnej sesji (zob. 1.6).`,
    watch: 'Włącz przełącznik i porównaj podstawienie we wzorze t przed i po.',
    demo: outlierDemo,
    fix: { lessonId: '8.A4', text: 'Test Wilcoxona: na rangach, odporny na jedną skrajną sesję.' },
  },
  {
    id: '8.A2-t2',
    title: 'Tysiące klatek to tysiące obserwacji',
    claim: `„${fmtInt(N * FRAMES_PER_SESSION)} klatek to ${fmtInt(N * FRAMES_PER_SESSION)} obserwacji.”`,
    body: `Kusi, bo t rośnie jak pierwiastek z liczby obserwacji. Ale klatki jednej sesji dzielą jej poziom: niezależnych jednostek jest ${fmtInt(N)}, nie ${fmtInt(N * FRAMES_PER_SESSION)}. Test po klatkach liczy fałszywie mały błąd standardowy i w świecie bez efektu alarmuje mniej więcej w ${fmtPct(frameAlarmRate(FRAMES_PER_SESSION))} światów (wzór), a po sesjach — w ok. ${fmtPct(ALPHA)}. To pseudoreplikacja (pseudoreplication); jednostkę losowania omawia 6.9.`,
    watch: 'Puść światy z wyłączonym i z włączonym „licz po klatkach”.',
    demo: framesDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja: klatki jednej sesji to nie niezależne obserwacje.' },
  },
  {
    id: '8.A2-t3',
    title: 'Nieistotne, więc bez zmian',
    claim: `„p = ${fmtFixed(HOL_RESULT.pValue, 2)}, więc Hol się nie zmienił.”`,
    body: `Kusi, bo „nieistotne” brzmi jak „bez zmian”. Ale przedział ${fmtFixed(HOL_RESULT.ci!.lower, 2)}–${fmtFixed(HOL_RESULT.ci!.upper, 2)} ms sięga spowolnienia o ${fmtFixed(HOL_RESULT.ci!.upper - REFERENCE, 2)} ms. Przy ${fmtInt(N)} sesjach test wykrywa prawdziwe spowolnienie o ${fmtNum(TRAP3_EFFECT, 1)} ms tylko w ok. ${fmtPct(POWER_ONE)} światów ([[moc testu]], wzór). Brak dowodu zmiany to nie dowód jej braku.`,
    watch: `Puść światy przy efekcie ${fmtNum(TRAP3_EFFECT, 1)} ms; potem sprawdź ${fmtNum(EFFECT_VALUES[0], 1)} ms i ${fmtNum(EFFECT_VALUES[EFFECT_VALUES.length - 1], 1)} ms.`,
    demo: powerDemo,
    fix: { lessonId: '7.12', text: 'Test „nie gorzej niż” i równoważność.' },
  },
];
