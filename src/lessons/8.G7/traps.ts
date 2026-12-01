/**
 * Lekcja 8.G7 — pułapki: (1) „dwie proste się różnią, więc build zmienił zależność” (krzywa i inny zakres graczy),
 * (2) „krótkie, rozchwiane »po« — test i tak działa” (różny szum przed i po).
 * Odsetki w tekstach liczone raz, offline-owo (3 000 światów, stałe ziarno), tą samą funkcją co akcje w demach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { Rng } from '../../stats/rng';
import {
  ALPHA, CURVE_A, CURVE_B, PARAMS, Prefix, STREAM_TRAP1, STREAM_TRAP1_WORLDS, STREAM_TRAP2, STREAM_TRAP2_WORLDS, TRAP2_FEW, TRAP2_MANY, TRAP2_NOISE,
  alarmRate, critF, fillWorld, fitsOf, trap1Spec, trap2Spec, type Data, type Fits, type WorldSpec,
} from './model';
import { plotActors } from './scene';

const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const AREA = SCENE_AREA.pulapki;
const WORLDS = 1000;
const CHUNK = 100;
const OFFLINE_WORLDS = 3000;
const OFFLINE_SEED = 1;

/** „Prawda” z wielu światów (stałe ziarno): do tekstów, obok losowań z dem. */
const offline = (spec: WorldSpec, stream: number): number => alarmRate(spec, OFFLINE_WORLDS, new Rng(OFFLINE_SEED, stream));
export const OFFLINE = {
  curved: offline(trap1Spec(true), 91),
  straight: offline(trap1Spec(false), 92),
  few: TRAP2_NOISE.map((m) => offline(trap2Spec(m, false), 93 + m)),
  fewReversed: TRAP2_NOISE.map((m) => offline(trap2Spec(m, true), 97 + m)),
};

interface WorldState {
  spec: WorldSpec;
  x: number[];
  y: number[];
  fits: Fits;
  worlds: { done: number; alarms: number } | null;
}

function oneWorld(spec: WorldSpec, rng: Rng): { x: number[]; y: number[]; fits: Fits } {
  const n = spec.nb + spec.na;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  fillWorld(spec, rng, x, y);
  const d: Data = { x: Array.from(x), y: Array.from(y) };
  return { ...d, fits: fitsOf(d, spec.nb) };
}

function worldActions(stream: number, specOf: (env: Env, st: WorldState) => WorldSpec): Demo<WorldState>['actions'] {
  return [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const spec = specOf(env, st);
        const n = spec.nb + spec.na;
        const x = new Float64Array(n);
        const y = new Float64Array(n);
        const pf = new Prefix(n);
        const crit = critF(n - 2 * PARAMS);
        const rng = env.rng(stream);
        let alarms = 0;
        for (let i = 0; i < WORLDS; i++) {
          fillWorld(spec, rng, x, y);
          pf.load(x, y);
          if (pf.chowF(spec.nb) > crit) alarms++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: { done: i + 1, alarms } };
        }
        return { ...st, worlds: { done: WORLDS, alarms } };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ];
}

const FRAME = { left: 14, right: 653, top: 20, bottom: 372 };

function worldView(st: WorldState, caption: string) {
  const lo = Math.floor(Math.min(...st.x)) - 1;
  const hi = Math.ceil(Math.max(...st.x)) + 1;
  const ylo = Math.floor(Math.min(...st.y)) - 1;
  const yhi = Math.max(ylo + 4, Math.ceil(Math.max(...st.y)) + 1);
  const plot = plotActors({
    id: 'pul', cam: CAM, area: AREA, frame: FRAME, x: st.x, y: st.y, trueSplit: st.spec.nb, xDomain: [lo, hi], yDomain: [ylo, yhi], resid: 'none', pooled: 0.7, two: 1,
    legend: true, titles: { x: 'gracze w Arenie', y: 'czas klatki (ms)' }, dot: st.x.length > 40 ? 7 : 9,
  });
  const band = bandFromPx(14, 653, 384, 438, CAM, AREA);
  const labels: LabelItem[] = st.worlds
    ? [{ key: 'swiaty', pos: [band.x0, band.y1 - 12 * ((band.y1 - band.y0) / 54), 0], text: `${fmtInt(st.worlds.done)} światów bez zmiany: alarm w ${fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' }]
    : [];
  return { camera: CAM, actors: [...plot, { kind: 'labels' as const, id: 'pul-akcje', items: labels }], caption };
}

function worldReadouts(st: WorldState, extra: Readout[] = []): Readout[] {
  const f = st.fits;
  const out: Readout[] = [
    { label: 'nachylenie przed (ms na gracza)', text: fmtFixed(f.before.b, 3), value: f.before.b },
    { label: 'nachylenie po (ms na gracza)', text: fmtFixed(f.after.b, 3), value: f.after.b },
    ...extra,
    { label: 'F testu Chowa', text: fmtFixed(f.F, 2), value: f.F, strong: true },
    { label: 'wartość p', text: fmtP(f.p), strong: true },
    { label: `granica ${fmtPct(ALPHA)} dla F`, text: fmtFixed(critF(f.df2), 2) },
  ];
  if (st.worlds) out.push({ label: 'odsetek alarmów w światach', text: fmtPct(st.worlds.alarms / Math.max(1, st.worlds.done), 1), value: st.worlds.alarms / Math.max(1, st.worlds.done), strong: true });
  return out;
}

// ───────────────────────────── pułapka 1: krzywa i inny zakres graczy ─────────────────────────────

const lowOf = (s: WorldSpec): string => `${fmtInt(s.loB)}–${fmtInt(s.hiB)}`;
const curveDemo: Demo<WorldState> = {
  intro: `Świat bez zmiany: build nie ruszył zależności. Przełącznik „krzywa i inny zakres graczy” daje krzywą ${fmtNum(CURVE_A)} + ${fmtNum(CURVE_B, 2)} × gracze² i grę przed przy mniejszej liczbie graczy niż po. Wyłącz go i porównaj. Potem puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'krzywa', label: 'krzywa i inny zakres graczy', kind: 'toggle', default: true }],
  init: (env) => {
    const spec = trap1Spec(env.params.krzywa === true);
    return { spec, ...oneWorld(spec, env.rng(STREAM_TRAP1)), worlds: null };
  },
  view: (st) => worldView(st, st.spec.fB === st.spec.fA && st.spec.loA !== st.spec.loB ? 'Ta sama krzywa przed i po; „po” grane przy większej liczbie graczy.' : 'Ta sama prosta przed i po, ten sam zakres graczy.'),
  readouts: (st) => worldReadouts(st, [
    { label: 'zakres graczy przed', text: lowOf(st.spec) },
    { label: 'zakres graczy po', text: `${fmtInt(st.spec.loA)}–${fmtInt(st.spec.hiA)}` },
  ]),
  actions: worldActions(STREAM_TRAP1_WORLDS, (env) => trap1Spec(env.params.krzywa === true)),
};

// ───────────────────────────── pułapka 2: różny szum przed i po ─────────────────────────────

const noiseDemo: Demo<WorldState> = {
  intro: `Świat bez zmiany: ta sama prosta przed i po, ale szum „po” jest większy o wybraną liczbę razy. Domyślnie ${fmtInt(TRAP2_MANY)} sesji przed i ${fmtInt(TRAP2_FEW)} po. Puść ${fmtInt(WORLDS)} światów, potem odwróć liczebności.`,
  params: [
    { id: 'szum', label: 'szum po (razy większy niż przed)', kind: 'slider', default: TRAP2_NOISE[1], values: TRAP2_NOISE, format: (v) => `× ${fmtInt(v)}` },
    { id: 'odwrotnie', label: `odwrotnie: ${fmtInt(TRAP2_FEW)} przed, ${fmtInt(TRAP2_MANY)} po`, kind: 'toggle', default: false },
  ],
  init: (env) => {
    const spec = trap2Spec(Number(env.params.szum), env.params.odwrotnie === true);
    return { spec, ...oneWorld(spec, env.rng(STREAM_TRAP2)), worlds: null };
  },
  view: (st) => worldView(st, 'Ta sama prosta przed i po. Pomarańczowe sesje „po” mają większy szum.'),
  readouts: (st) => {
    const f = st.fits;
    const sdB = Math.sqrt(f.before.rss / (st.spec.nb - PARAMS));
    const sdA = Math.sqrt(f.after.rss / (st.spec.na - PARAMS));
    return worldReadouts(st, [
      { label: `sesji przed i po`, text: `${fmtInt(st.spec.nb)} i ${fmtInt(st.spec.na)}` },
      { label: `szum przed (ms): pierwiastek z (suma reszt / (liczba sesji − ${fmtInt(PARAMS)}))`, text: fmtFixed(sdB, 2), value: sdB },
      { label: `szum po (ms): pierwiastek z (suma reszt / (liczba sesji − ${fmtInt(PARAMS)}))`, text: fmtFixed(sdA, 2), value: sdA },
    ]);
  },
  actions: worldActions(STREAM_TRAP2_WORLDS, (env) => trap2Spec(Number(env.params.szum), env.params.odwrotnie === true)),
};

const [few1, few2, few3] = OFFLINE.few;
const [rev1, rev2, rev3] = OFFLINE.fewReversed;

export const traps: Trap[] = [
  {
    id: '8.G7-t1',
    title: 'Dwie proste się różnią, więc build zmienił zależność',
    claim: 'Test Chowa wyszedł istotny: nachylenia przed i po są różne, więc build zmienił koszt gracza.',
    body: `Test pyta, czy dwie proste pasują lepiej niż jedna, a nie dlaczego. Jeśli zależność jest krzywa (czas klatki rośnie coraz szybciej z liczbą graczy), a po wdrożeniu grano przy większej liczbie graczy, to dwie proste mają różne nachylenia bez żadnej zmiany: „po” leży na bardziej stromym kawałku tej samej krzywej. W ${fmtInt(OFFLINE_WORLDS)} światach z taką krzywą i bez zmiany test alarmował w ${fmtPct(OFFLINE.curved, 1)} (przy tej samej prostej i tym samym zakresie graczy w ${fmtPct(OFFLINE.straight, 1)}).`,
    watch: 'Zostaw włączone „krzywa i inny zakres graczy” i puść światy: alarm wychodzi prawie zawsze. Wyłącz przełącznik i puść jeszcze raz: wraca do kilku procent.',
    demo: curveDemo,
    fix: { lessonId: '9.5', text: 'Porównuj na wspólnym zakresie graczy i obejrzyj reszty (diagnostyka prostej).' },
  },
  {
    id: '8.G7-t2',
    title: 'Krótkie, rozchwiane „po” — test i tak działa',
    claim: 'Statystyka F nie zależy od liczebności grup, więc krótkie „po” z nowego, niestabilnego buildu nie psuje testu.',
    body: `Test zakłada ten sam szum przed i po. Gdy „po” ma mało sesji i jest bardziej rozchwiane, wspólny szacunek szumu jest za mały dla „po”, a fałszywe alarmy rosną. W ${fmtInt(OFFLINE_WORLDS)} światach bez zmiany przy ${fmtInt(TRAP2_MANY)} sesjach przed i ${fmtInt(TRAP2_FEW)} po alarm wypadł w ${fmtPct(few1, 1)}, ${fmtPct(few2, 1)} i ${fmtPct(few3, 1)} przy szumie „po” × ${fmtInt(TRAP2_NOISE[0])}, × ${fmtInt(TRAP2_NOISE[1])} i × ${fmtInt(TRAP2_NOISE[2])}. Po odwróceniu liczebności (${fmtInt(TRAP2_FEW)} przed, ${fmtInt(TRAP2_MANY)} po) test robi się za ostrożny: ${fmtPct(rev1, 1)}, ${fmtPct(rev2, 1)} i ${fmtPct(rev3, 1)}.`,
    watch: `Ustaw szum po × ${fmtInt(TRAP2_NOISE[2])} i puść światy bez odwracania, potem z odwróceniem: raz alarmów jest za dużo, raz za mało.`,
    demo: noiseDemo,
    fix: { lessonId: '7.11', text: 'Równość rozrzutów jako założenie testów (ten sam problem co w teście t Studenta, zob. 8.B3).' },
  },
];

