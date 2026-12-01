/**
 * Lekcja 8.H8 — pułapki: (1) „małe R̄, więc gracze nie mają ulubionego kierunku” (dwa przeciwne zwroty się znoszą),
 * (2) „bardzo małe p, więc silny efekt” (dużo graczy, słabe skupienie). Pokazy są płaskie: widok z góry i słupki.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  ALPHA, CLAIM1, CLAIM2, REF1, STREAM_TRAP1, TRAP1_SINGLE, TRAP1_WORLD, TRAP2_KAPPA, TRAP2_PLAYERS, addWorld, boardVector, claimP1, claimP2, countToward, drawWorld, expectedRbar,
  hemisphereShare, noAlarms, summarize, summarizeFlat, trap2Directions, type Alarms, type Flat, type Summary, type Vec, type WorldSpec,
} from './model';
import { PLAN_CAM, barsActors, planActors } from './scene';

const WORLDS = 300;
const CHUNK = 25;
const PLAN = { cx: -5.2, cy: 0.2, r: 3.6 };
const PANEL = { x0: 2.6, x1: 9.8, y0: -4.2, y1: 3.8 };

/** p do zapisu w pułapkach: do pięciu miejsc, żeby małe p nie spadło do „< 0,001”. */
const pText = (p: number): string => (p >= 0.001 ? fmtP(p) : p >= 0.00001 ? fmtFixed(p, 5) : '< 0,00001');
/** „p = 0,012” albo „p < 0,00001”. */
const pEq = (p: number): string => (pText(p).startsWith('<') ? `p ${pText(p)}` : `p = ${pText(p)}`);
const rate = (w: Alarms | null, pick: (a: Alarms) => number): number | null => (w && w.done > 0 ? pick(w) / w.done : null);
const rateText = (w: Alarms | null, pick: (a: Alarms) => number): string => (w && w.done > 0 ? fmtPct(pick(w) / w.done, 0) : '—');

// ───────────────────────────── pułapka 1: dwa przeciwne zwroty ─────────────────────────────

interface T1State {
  two: boolean;
  spec: WorldSpec;
  vs: Vec[];
  s: Summary;
  flat: Flat;
  worlds: Alarms | null;
}

const opposite: Demo<T1State> = {
  intro: `Połowa graczy patrzy na wprost, na tablicę, a połowa do tyłu, na wyjście do Tunelu; każda grupa jest silnie skupiona (R̄ w grupie ok. ${fmtFixed(expectedRbar(TRAP1_WORLD.kappa), 2)}). Puść „${fmtInt(WORLDS)} światów” przy włączonym przełączniku, a potem przy wyłączonym.`,
  params: [{ id: 'dwie', label: 'dwa przeciwne zwroty', kind: 'toggle', default: true }],
  init: (env: Env) => {
    const two = env.params.dwie === true;
    const spec = two ? TRAP1_WORLD : TRAP1_SINGLE;
    const vs = drawWorld(spec, env.rng(STREAM_TRAP1));
    return { two, spec, vs, s: summarize(vs), flat: summarizeFlat(vs, true), worlds: null };
  },
  view: (st) => ({
    camera: PLAN_CAM,
    actors: [
      ...planActors('t1', { vs: st.vs, at: PLAN, front: 'na wprost (tablica)', back: 'do tyłu (wyjście do Tunelu)', shadow: true, resultant: [st.s.sum[0] / st.s.n, st.s.sum[2] / st.s.n], colorOf: (i) => (st.two && i % 2 === 1 ? 'orange' : 'blue') }),
      ...barsActors(
        [
          { key: 'ray', name: 'test Rayleigha', value: rate(st.worlds, (a) => a.rayleigh), text: rateText(st.worlds, (a) => a.rayleigh), color: 'neutral' },
          { key: 'dbl', name: 'podwojone kąty', value: rate(st.worlds, (a) => a.doubled), text: rateText(st.worlds, (a) => a.doubled), color: 'accent' },
        ],
        PANEL,
        st.worlds ? `wykryte w ${fmtInt(st.worlds.done)} światach` : 'światy: jeszcze nie liczone',
      ),
    ],
    caption: st.two ? 'Widok z góry: niebieskie strzałki — na wprost, pomarańczowe — do tyłu; fioletowa to wypadkowa, tu prawie niewidoczna.' : 'Widok z góry: wszyscy patrzą na wprost; fioletowa strzałka to wypadkowa.',
  }),
  readouts: (st): Readout[] => [
    { label: 'R̄ (ten świat)', text: fmtFixed(st.s.rbar, 3), value: st.s.rbar },
    { label: 'p testu Rayleigha (ten świat)', text: pText(st.s.p), value: st.s.p },
    { label: 'p po podwojeniu kątów poziomych (ten świat)', text: pText(st.flat.p), value: st.flat.p },
    ...(st.worlds
      ? [
          { label: 'światy z wykrytym kierunkiem: test Rayleigha', text: rateText(st.worlds, (a) => a.rayleigh), value: (st.worlds.rayleigh / Math.max(1, st.worlds.done)) },
          { label: 'światy z wykrytym kierunkiem: podwojone kąty', text: rateText(st.worlds, (a) => a.doubled), value: (st.worlds.doubled / Math.max(1, st.worlds.done)) },
          { label: `średnie R̄ w ${fmtInt(st.worlds.done)} światach`, text: fmtFixed(st.worlds.rbarSum / Math.max(1, st.worlds.done), 3) },
        ]
      : []),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (st, env) {
        const rng = env.rng(STREAM_TRAP1 + 1);
        let w = noAlarms();
        for (let i = 0; i < WORLDS; i++) {
          w = addWorld(w, drawWorld(st.spec, rng));
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: dużo graczy, słabe skupienie ─────────────────────────────

interface T2State {
  n: number;
  vs: Vec[];
  s: Summary;
  toward: number;
}

const manyPlayers: Demo<T2State> = {
  intro: `Kierunki pochodzą z rozkładu o bardzo słabym skupieniu wokół tablicy (stałym przy każdej liczbie graczy). Zacznij od ${fmtInt(TRAP2_PLAYERS[0])} graczy i zwiększaj ich liczbę: kolejni dokładają się do tych samych. Patrz, co dzieje się z p, a co z R̄ i z odsetkiem patrzących w półkulę tablicy.`,
  params: [{ id: 'n', label: 'liczba graczy', kind: 'slider', default: TRAP2_PLAYERS[0], values: TRAP2_PLAYERS, format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const n = Number(env.params.n);
    const vs = trap2Directions(env).slice(0, n);
    return { n, vs, s: summarize(vs), toward: countToward(vs, boardVector()) };
  },
  view: (st) => ({
    camera: PLAN_CAM,
    actors: [
      ...planActors('t2', { vs: st.vs.slice(0, 200), at: PLAN, front: 'na wprost (tablica)', back: 'do tyłu', shadow: true, resultant: [st.s.sum[0] / st.s.n, st.s.sum[2] / st.s.n] }),
      ...barsActors(
        [
          { key: 'rbar', name: 'R̄', value: st.s.rbar, text: fmtFixed(st.s.rbar, 3), color: 'accent' },
          { key: 'half', name: 'w półkuli tablicy', value: st.toward / st.n, text: fmtPct(st.toward / st.n, 1), color: 'blue', ref: { value: 0.5, text: '50%' } },
        ],
        PANEL,
        `${fmtInt(st.n)} graczy: ${pEq(st.s.p)}`,
      ),
    ],
    caption: 'Widok z góry (pokazano najwyżej 200 strzałek): strzałki rozchodzą się niemal równo we wszystkie strony; słupki: R̄ i odsetek graczy po stronie tablicy.',
  }),
  readouts: (st): Readout[] => [
    { label: 'R̄', text: fmtFixed(st.s.rbar, 3), value: st.s.rbar, strong: true },
    { label: 'miara = 3 × liczba graczy × R̄²', text: fmtFixed(st.s.stat, 2), value: st.s.stat },
    { label: 'wartość p', text: pText(st.s.p), value: st.s.p, strong: true },
    { label: 'w półkuli tablicy (w tym losowaniu)', text: fmtPct(st.toward / st.n, 1), value: st.toward / st.n },
    { label: 'w półkuli tablicy (w modelu, bez losowania)', text: fmtPct(hemisphereShare(TRAP2_KAPPA), 1), value: hemisphereShare(TRAP2_KAPPA) },
    { label: 'R̄ w modelu, bez losowania', text: fmtFixed(expectedRbar(TRAP2_KAPPA), 3) },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.H8-t1',
    title: 'Małe R̄, więc gracze nie mają ulubionego kierunku',
    claim: `„R̄ = ${fmtFixed(CLAIM1.rbar, 2)}, p = ${fmtFixed(claimP1(), 2)} — gracze nie mają ulubionego kierunku.”`,
    body: `Małe R̄ znaczy tylko, że strzałki się znoszą. Gdy połowa graczy patrzy na tablicę, a połowa za siebie, na wyjście do Tunelu, obie grupy są silnie skupione (R̄ w każdej ok. ${fmtFixed(expectedRbar(TRAP1_WORLD.kappa), 2)}), ale ich sumy mają przeciwne zwroty i wspólne R̄ wynosi średnio ${fmtFixed(REF1.rbar, 2)}. [[test Rayleigha]] pyta tylko o jeden zwrot, więc takie kierunki wykrywa w mniej niż ${fmtPct(REF1.rayleighBelow, 1)} światów, a przy braku jakiegokolwiek wzorca alarmowałby w ${fmtPct(ALPHA)}. Gdy kierunek i jego przeciwieństwo liczymy jako to samo ([[dane osiowe]], axial data), podwajamy kąty poziome: 0° zostaje 0°, a 180° staje się 360°, czyli też 0°. Obie grupy zlewają się w jedną i test wykrywa je w ok. ${fmtPct(REF1.doubled, 0)} światów. Zawsze najpierw obejrzyj strzałki.`,
    watch: `Przełącznik „dwa przeciwne zwroty” jest włączony. Puść „${fmtInt(WORLDS)} światów”: słupek testu Rayleigha stoi przy zerze, a słupek z podwojonymi kątami sięga prawie góry. Wyłącz przełącznik i puść jeszcze raz: wszyscy patrzą w jedną stronę, więc oba słupki sięgają góry.`,
    demo: opposite,
    fix: { lessonId: '12.9', text: 'Statystyka kierunków i danych kołowych' },
  },
  {
    id: '8.H8-t2',
    title: 'Bardzo małe p, więc silny efekt',
    claim: `„p = ${fmtFixed(claimP2(), 5)} — gracze patrzą na tablicę.”`,
    body: `Wartość p maleje wraz z liczbą graczy nawet przy tym samym, słabym efekcie. Przy ${fmtInt(CLAIM2.n)} graczach istotne jest nawet R̄ = ${fmtFixed(CLAIM2.rbar, 2)}: miara = 3 × ${fmtInt(CLAIM2.n)} × ${fmtFixed(CLAIM2.rbar, 2)}² = ${fmtFixed(3 * CLAIM2.n * CLAIM2.rbar ** 2, 2)}, a p = ${fmtFixed(claimP2(), 5)}. To rozkład, w którym w półkulę zwróconą ku tablicy (mniej niż 90° od niej) patrzy ${fmtPct(hemisphereShare(TRAP2_KAPPA), 1)} graczy zamiast ${fmtPct(0.5)}: prawie nic. Raportuj R̄ i średni kierunek obok p, tak jak pokazuje wielkość efektu (zob. 7.5).`,
    watch: `Przesuwaj suwak w prawo: p maleje, zwykle o rzędy wielkości, a R̄ ustala się blisko wartości z modelu (${fmtFixed(expectedRbar(TRAP2_KAPPA), 2)}), tak samo odsetek patrzących w półkulę tablicy (${fmtPct(hemisphereShare(TRAP2_KAPPA), 1)}). Przy kilkudziesięciu graczach R̄ zależy głównie od losowania (suma losowych strzałek nie znosi się idealnie), a p jest zwykle duże.`,
    demo: manyPlayers,
    fix: { lessonId: '7.5', text: 'Wielkość efektu' },
  },
];
