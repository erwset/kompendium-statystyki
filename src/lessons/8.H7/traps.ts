/**
 * Lekcja 8.H7 — pułapki: (1) „Hotelling nic nie wykazał, więc chmury są takie same” (ten sam środek, inny kształt),
 * (2) „sprawdzę trzy osie osobno”. Obie mają pokaz: jeden świat z widokiem z góry i akcja „300 światów” z odsetkami alarmów.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { energyDistanceTest } from '../../stats/htest';
import { ALPHA, COMPACT_WORLD, MECH_WORLD, REF, SIDES_VALUES, STREAM_TRAP1, STREAM_TRAP2, alarmsOf, axisPValues, drawWorld, hotelling, noAlarms, type AlarmCount, type Data, type WorldSpec } from './model';
import { planActors, rateBars } from './scene';

const WORLDS = 300;
const CHUNK = 25;
const ENERGY_SHUFFLES = 199;
const CAM = flatCamera(22, 12, [0, 0, 0]);
const PLAN = { cx: -5.2, cy: 0.2, scale: 3.2 };
const PANEL = { x0: 2.4, x1: 10.2, y0: -4.2, y1: 3.8 };
const LEGEND: [number, number] = [-10.6, 5.2];
const shown = (w: AlarmCount | null, pick: (w: AlarmCount) => number): number | null => (w && w.done > 0 ? pick(w) / w.done : null);
const rate = (w: AlarmCount | null, pick: (w: AlarmCount) => number): string => (w && w.done > 0 ? fmtPct(pick(w) / w.done, 0) : '—');

// ───────────────────────────── pułapka 1: ten sam środek, inny kształt ─────────────────────────────

interface T1State {
  spec: WorldSpec;
  data: Data;
  pHot: number;
  pEnergy: number;
  worlds: AlarmCount | null;
}

const sidesDemo: Demo<T1State> = {
  intro: `Przed: zwarta chmura, po: gracze stoją po obu stronach konsoli (na przemian), więc środek zostaje ten sam. Puść „${fmtInt(WORLDS)} światów” przy włączonym przełączniku, a potem przy wyłączonym.`,
  params: [
    { id: 'dwie', label: 'dwie strony konsoli', kind: 'toggle', default: true },
    { id: 'strony', label: 'odległość od konsoli (± m)', kind: 'slider', default: COMPACT_WORLD.sides, values: SIDES_VALUES, format: (v) => fmtFixed(v, 2) },
  ],
  init: (env: Env) => {
    const spec: WorldSpec = { ...COMPACT_WORLD, twoSides: env.params.dwie === true, sides: Number(env.params.strony) };
    const data = drawWorld(spec, env.rng(STREAM_TRAP1));
    const pEnergy = energyDistanceTest(data.before, data.after, { rng: env.rng(STREAM_TRAP1 + 1), resamples: ENERGY_SHUFFLES }).pValue;
    return { spec, data, pHot: hotelling(data.before, data.after).p, pEnergy, worlds: null };
  },
  view: (s) => ({
    camera: CAM,
    actors: [
      ...planActors('t1', [{ pts: s.data.before, color: 'blue', name: 'przed' }, { pts: s.data.after, color: 'orange', name: 'po' }], PLAN, LEGEND),
      ...rateBars(
        [{ key: 'hot', name: 'Hotelling', value: shown(s.worlds, (w) => w.hot), color: 'neutral' }, { key: 'en', name: 'energetyczna', value: shown(s.worlds, (w) => w.energy), color: 'accent' }],
        PANEL,
        s.worlds ? `alarmy w ${fmtInt(s.worlds.done)} światach` : 'alarmy: jeszcze nie liczone',
      ),
    ],
    caption: 'Widok z góry: niebieskie przed, pomarańczowe po; krzyżyk to środek chmury.',
  }),
  readouts: (s): Readout[] => [
    { label: 'p Hotellinga (ten świat)', text: fmtP(s.pHot), value: s.pHot },
    { label: `p odległości energetycznej (ten świat, ${fmtInt(ENERGY_SHUFFLES)} tasowań)`, text: fmtP(s.pEnergy), value: s.pEnergy },
    ...(s.worlds ? [{ label: 'alarmy Hotellinga', text: rate(s.worlds, (w) => w.hot), value: (s.worlds.hot / Math.max(1, s.worlds.done)) }, { label: 'alarmy odległości energetycznej', text: rate(s.worlds, (w) => w.energy), value: s.worlds.energy / Math.max(1, s.worlds.done) }] : []),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP1 + 2);
        let w = noAlarms();
        for (let i = 0; i < WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.spec, rng), rng, ENERGY_SHUFFLES);
          w = { done: w.done + 1, hot: w.hot + a.hot, energy: w.energy + a.energy, minT: w.minT + a.minT, bonferroni: w.bonferroni + a.bonferroni };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: trzy osie osobno ─────────────────────────────

interface T2State {
  shift: boolean;
  spec: WorldSpec;
  data: Data;
  axisP: number[];
  pHot: number;
  worlds: AlarmCount | null;
}

const axesDemo: Demo<T2State> = {
  intro: `Chmura pochylona w poziomie (jak w lekcji). Najpierw bez przesunięcia: puść „${fmtInt(WORLDS)} światów” i porównaj trzy podejścia. Potem włącz prawdziwe przesunięcie i puść jeszcze raz.`,
  params: [{ id: 'przesuniecie', label: 'prawdziwe przesunięcie (jak w danych lekcji)', kind: 'toggle', default: false }],
  init: (env) => {
    const shift = env.params.przesuniecie === true;
    const spec: WorldSpec = shift ? MECH_WORLD : { ...MECH_WORLD, shiftAlong: 0, shiftAcross: 0, shiftVert: 0 };
    const data = drawWorld(spec, env.rng(STREAM_TRAP2));
    return { shift, spec, data, axisP: axisPValues(data.before, data.after), pHot: hotelling(data.before, data.after).p, worlds: null };
  },
  view: (s) => ({
    camera: CAM,
    actors: [
      ...planActors('t2', [{ pts: s.data.before, color: 'blue', name: 'przed' }, { pts: s.data.after, color: 'orange', name: 'po' }], PLAN, LEGEND),
      ...rateBars(
        [
          { key: 'min', name: 'min. p', value: shown(s.worlds, (w) => w.minT), color: 'muted' },
          { key: 'bon', name: 'Bonferroni', value: shown(s.worlds, (w) => w.bonferroni), color: 'neutral' },
          { key: 'hot', name: 'Hotelling', value: shown(s.worlds, (w) => w.hot), color: 'accent' },
        ],
        PANEL,
        s.worlds ? `alarmy w ${fmtInt(s.worlds.done)} światach` : 'alarmy: jeszcze nie liczone',
      ),
    ],
    caption: 'Widok z góry: chmura wzdłuż krawędzi stołu; słupki — odsetek światów z alarmem.',
  }),
  readouts: (s): Readout[] => [
    { label: 'p osi osobno (x / wysokość / z)', text: s.axisP.map((p) => fmtFixed(p, 2)).join(' / ') },
    { label: 'p Hotellinga (ten świat)', text: fmtP(s.pHot), value: s.pHot },
    ...(s.worlds
      ? [
          { label: `trzy testy t: najmniejsze p < ${fmtFixed(ALPHA, 2)}`, text: rate(s.worlds, (w) => w.minT) },
          { label: 'trzy testy t z poprawką Bonferroniego', text: rate(s.worlds, (w) => w.bonferroni) },
          { label: 'Hotelling', text: rate(s.worlds, (w) => w.hot) },
        ]
      : []),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP2 + 2);
        let w = noAlarms();
        for (let i = 0; i < WORLDS; i++) {
          const a = alarmsOf(drawWorld(s.spec, rng), rng, 0);
          w = { done: w.done + 1, hot: w.hot + a.hot, energy: w.energy, minT: w.minT + a.minT, bonferroni: w.bonferroni + a.bonferroni };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.H7-t1',
    title: 'Hotelling nic nie wykazał, więc chmury są takie same',
    claim: `„Hotelling: p = ${fmtFixed(REF.claimP, 1)} — gracze stoją tak samo jak przed zmianą.”`,
    body: `Hotelling porównuje tylko środki chmur. Gdy po zmianie gracze ustawiają się po obu stronach konsoli, środek zostaje ten sam, a chmura jest zupełnie inna: zwarta grupa rozciągnęła się w dwie grupy. Wtedy Hotelling alarmuje nie częściej niż przy braku jakiejkolwiek zmiany (tu nawet rzadziej niż w ${fmtPct(ALPHA)} światów), a [[odległość energetyczna]] w prawie każdym świecie. Brak dowodu różnicy to nie dowód jej braku (zob. 7.12): test mierzył środek, a zmienił się kształt. Przy odległości ±${fmtFixed(SIDES_VALUES[0], 2)} m od konsoli odległość energetyczna wykrywa zmianę nieco rzadziej, ale nadal znacznie częściej niż Hotelling.`,
    watch: `Przełącznik „dwie strony konsoli” jest włączony. Puść „${fmtInt(WORLDS)} światów”: słupek Hotellinga stoi nisko, słupek odległości energetycznej sięga prawie góry. Wyłącz przełącznik i puść jeszcze raz: oba słupki spadają do poziomu fałszywych alarmów (ok. ${fmtPct(ALPHA)}).`,
    demo: sidesDemo,
    fix: { lessonId: '8.B8', text: 'Kołmogorow–Smirnow: ten sam pomysł „cały rozkład” w jednym wymiarze' },
  },
  {
    id: '8.H7-t2',
    title: 'Sprawdzę trzy osie osobno',
    claim: '„Sprawdzę x, wysokość i z osobno; jeśli któraś oś jest istotna, to jest zmiana.”',
    body: `To trzy testy zamiast jednego, więc [[problem wielokrotnych porównań]]: bez różnicy między chmurami „najmniejsze p poniżej ${fmtFixed(ALPHA, 2)}” zdarza się w ok. ${fmtPct(REF.minTNull, 0)} światów, a nie w ${fmtPct(ALPHA, 0)}. Poprawka Bonferroniego naprawia poziom alarmów, ale osłabia testy, a i tak każda oś widzi przesunięcie w poprzek pochylonej chmury słabo: z poprawką trzy testy wykrywają prawdziwe przesunięcie z danych lekcji w ok. ${fmtPct(REF.bonfShift, 0)} światów, Hotelling w ok. ${fmtPct(REF.hotShift, 0)}.`,
    watch: `Przy ustawieniu bez przesunięcia puść „${fmtInt(WORLDS)} światów”: słupek „najmniejsze p” stoi wyraźnie powyżej ${fmtPct(ALPHA, 0)}, a Hotellinga koło ${fmtPct(ALPHA, 0)}. Włącz prawdziwe przesunięcie i puść jeszcze raz: Hotelling wykrywa je w kilka razy większej części światów niż trzy testy z poprawką.`,
    demo: axesDemo,
    fix: { lessonId: '7.8', text: 'Wiele porównań naraz' },
  },
];
