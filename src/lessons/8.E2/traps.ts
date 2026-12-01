/**
 * Lekcja 8.E2 — pułapki: (1) „średnia się zgadza, więc rozkład też”, (2) „wstawię do krzywej średnią z danych”.
 * Odsetki w treści liczone przy ładowaniu modułu (stały strumień, wiele meczów); w pokazach — żywe, z akcji.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import { tQuantile } from '../../stats/dist';
import { oneSampleTTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import { ALPHA, GAPS, N, SPEC_MEAN, STREAM_TRAP1, STREAM_TRAP2, TRAP1_SEED, UNIF, critical, dSorted, drawNullD, gapFrom, scan, trap1Uniforms, type Mechanism } from './model';
import { ksChart } from './scene';

const CAM = flatCamera(14, 9.4, [0, 0, 0]);
const BAND = { x0: -6.6, x1: 6.6, y0: -3.9, y1: 4.3 };
const WORLDS = 1000;
const CHUNK = 50;
const OFFLINE = 10_000;
const CRIT = critical(N).d;
const T_CRIT = tQuantile(1 - ALPHA / 2, N - 1);

/** Jeden mecz: z tych samych liczb losowych odstępy wykładnicze albo jednostajne (ta sama średnia). */
function matchOf(rng: Rng, mech: Mechanism): Float64Array {
  const g = new Float64Array(N);
  for (let i = 0; i < N; i++) g[i] = gapFrom(rng.float(), mech);
  return g.sort();
}
/** Mecz pokazu pułapki 1 — te same liczby losowe dla obu mechanizmów, średnie w 30 ± 3 s (model.ts). */
const TRAP1_U = trap1Uniforms(makeEnv(TRAP1_SEED, {}).rng(STREAM_TRAP1), N);
const trap1Match = (mech: Mechanism): Float64Array => Float64Array.from(TRAP1_U, (u) => gapFrom(u, mech)).sort();
const tAlarm = (g: Float64Array): boolean => Math.abs((mean(g) - SPEC_MEAN) / (sd(g, 1) / Math.sqrt(g.length))) > T_CRIT;

/** Odsetki do treści (bez akcji): alarmy KS i testu średniej przy obu mechanizmach; KS ze średnią z danych. */
const RATES = (() => {
  const rng = makeEnv(1, {}).rng(STREAM_TRAP1 + 100);
  const r = { ksExp: 0, ksUnif: 0, tExp: 0, tUnif: 0, ksFit: 0, fitSmaller: 0 };
  const buf = new Float64Array(N);
  for (let w = 0; w < OFFLINE; w++) {
    const e = matchOf(rng, 'wykladniczy');
    const u = matchOf(rng, 'jednostajny');
    if (dSorted(e, SPEC_MEAN) >= CRIT) r.ksExp++;
    if (dSorted(u, SPEC_MEAN) >= CRIT) r.ksUnif++;
    if (dSorted(e, mean(e)) < dSorted(e, SPEC_MEAN)) r.fitSmaller++;
    if (tAlarm(e)) r.tExp++;
    if (tAlarm(u)) r.tUnif++;
    if (drawNullD(rng, buf, true) >= CRIT) r.ksFit++;
  }
  return { ksExp: r.ksExp / OFFLINE, ksUnif: r.ksUnif / OFFLINE, tExp: r.tExp / OFFLINE, tUnif: r.tUnif / OFFLINE, ksFit: r.ksFit / OFFLINE, fitSmaller: r.fitSmaller / OFFLINE };
})();

function ksReadouts(g: ArrayLike<number>, m: number): Readout[] {
  const sc = scan(g, m);
  return [
    { label: 'D (ten mecz)', text: `${fmtFixed(sc.d, 3)} przy ${fmtNum(sc.xs[sc.at], 1)} s`, value: sc.d, tag: 'wynik', strong: true },
    { label: `granica ${fmtPct(ALPHA)} z tablicy`, text: fmtFixed(CRIT, 3), value: CRIT },
  ];
}
const share = (k: number, done: number): string => fmtPct(k / Math.max(1, done), 1);

// ───────────────────────────── pułapka 1: ta sama średnia ─────────────────────────────

interface MechState {
  mech: Mechanism;
  gaps: Float64Array;
  worlds: { done: number; ks: number; t: number } | null;
}

const mechDemo: Demo<MechState> = {
  intro: `Ten sam mecz z tych samych liczb losowych: raz odstępy wykładnicze (jak w specyfikacji), raz jednostajne ${fmtInt(UNIF[0])}–${fmtInt(UNIF[1])} s. Prawdziwa średnia w obu mechanizmach to ${fmtInt(SPEC_MEAN)} s. Przełączaj mechanizm i puść ${fmtInt(WORLDS)} meczów.`,
  params: [{ id: 'regularny', label: `odstępy jednostajne ${fmtInt(UNIF[0])}–${fmtInt(UNIF[1])} s`, kind: 'toggle', default: false }],
  init: (env: Env) => {
    const mech: Mechanism = env.params.regularny === true ? 'jednostajny' : 'wykladniczy';
    return { mech, gaps: trap1Match(mech), worlds: null };
  },
  view: (s) => ({
    camera: CAM,
    actors: ksChart(s.gaps, { band: BAND, id: 'p1', specMean: SPEC_MEAN, domain: [0, 100], gaps: 1, dMark: 1, dLabel: 'corner' }),
    caption: s.mech === 'jednostajny' ? 'Odstępy jednostajne: krótkich nie ma wcale, a schodki odjeżdżają od krzywej.' : 'Odstępy wykładnicze: schodki krążą wokół krzywej.',
  }),
  readouts: (s) => {
    const t = oneSampleTTest(s.gaps, SPEC_MEAN);
    const out: Readout[] = [
      { label: 'średnia odstępów (test średniej)', text: `${fmtNum(mean(s.gaps), 1)} s, p = ${fmtP(t.pValue)}` },
      ...ksReadouts(s.gaps, SPEC_MEAN),
    ];
    if (s.worlds) out.push(
      { label: `alarmy KS (${fmtInt(s.worlds.done)} meczów)`, text: share(s.worlds.ks, s.worlds.done), value: s.worlds.ks / Math.max(1, s.worlds.done), strong: true },
      { label: 'alarmy testu średniej', text: share(s.worlds.t, s.worlds.done), value: s.worlds.t / Math.max(1, s.worlds.done) },
    );
    return out;
  },
  actions: [
    {
      id: 'mecze',
      label: `${fmtInt(WORLDS)} meczów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP1 + 50);
        let w = { done: 0, ks: 0, t: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const g = matchOf(rng, s.mech);
          w = { done: w.done + 1, ks: w.ks + (dSorted(g, SPEC_MEAN) >= CRIT ? 1 : 0), t: w.t + (tAlarm(g) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: średnia z danych ─────────────────────────────

interface FitState {
  fit: boolean;
  gaps: Float64Array;
  worlds: { done: number; ks: number } | null;
}

const fitDemo: Demo<FitState> = {
  intro: `Generator działa dokładnie jak w specyfikacji (wykładniczy, średnia ${fmtInt(SPEC_MEAN)} s), ${fmtInt(N)} odstępów. Przełącznik wstawia do krzywej średnią z tych samych odstępów. Puść ${fmtInt(WORLDS)} meczów przy obu położeniach.`,
  params: [{ id: 'zdanych', label: 'średnia krzywej z danych', kind: 'toggle', default: false }],
  init: (env: Env) => ({ fit: env.params.zdanych === true, gaps: matchOf(env.rng(STREAM_TRAP2), 'wykladniczy'), worlds: null }),
  view: (s) => ({
    camera: CAM,
    actors: ksChart(s.gaps, { band: BAND, id: 'p2', specMean: s.fit ? mean(s.gaps) : SPEC_MEAN, domain: [0, 100], gaps: 1, dMark: 1, dLabel: 'corner', curveName: s.fit ? 'krzywa z danych' : 'specyfikacja' }),
    caption: s.fit ? 'Krzywa dopasowana do tych samych odstępów — zwykle leży bliżej schodków niż specyfikacja.' : 'Krzywa specyfikacji, ustalona z góry.',
  }),
  readouts: (s) => {
    const out: Readout[] = [{ label: 'średnia krzywej', text: `${fmtNum(s.fit ? mean(s.gaps) : SPEC_MEAN, 1)} s` }, ...ksReadouts(s.gaps, s.fit ? mean(s.gaps) : SPEC_MEAN)];
    if (s.worlds) out.push({ label: `alarmy KS z tablicy (${fmtInt(s.worlds.done)} meczów zgodnych ze specyfikacją)`, text: share(s.worlds.ks, s.worlds.done), value: s.worlds.ks / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'mecze',
      label: `${fmtInt(WORLDS)} meczów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP2 + 50);
        const buf = new Float64Array(N);
        let w = { done: 0, ks: 0 };
        for (let i = 0; i < WORLDS; i++) {
          w = { done: w.done + 1, ks: w.ks + (drawNullD(rng, buf, s.fit) >= CRIT ? 1 : 0) };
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
    id: 'srednia-sie-zgadza',
    title: 'Średnia się zgadza, więc rozkład też',
    claim: `„${fmtNum(mean(GAPS), 2)} s przy specyfikacji ${fmtInt(SPEC_MEAN)} s — jest dobrze”.`,
    body: `Ta sama średnia pasuje do wielu kształtów. Odstępy jednostajne z przedziału ${fmtInt(UNIF[0])}–${fmtInt(UNIF[1])} s mają średnią ${fmtInt(SPEC_MEAN)} s, ale zupełnie inny rytm: nie ma w nich krótkich serii, które gracz odczuwa jako „zrzut za zrzutem”. W ${fmtInt(OFFLINE)} symulowanych meczach po ${fmtInt(N)} odstępów test średniej alarmuje przy odstępach jednostajnych w ${fmtPct(RATES.tUnif, 1)} meczów (przy wykładniczych w ${fmtPct(RATES.tExp, 1)}), a KS — w ${fmtPct(RATES.ksUnif, 1)} (przy wykładniczych w ${fmtPct(RATES.ksExp, 1)}, czyli tyle, ile obiecuje próg ${fmtPct(ALPHA)}).`,
    watch: 'Przełączaj mechanizm: schodki i D zmieniają się wyraźnie, a jeden mecz testu średniej bywa przypadkowy. Puść akcję przy obu położeniach: test średniej alarmuje rzadko w obu światach, a KS przy odstępach jednostajnych — prawie zawsze.',
    demo: mechDemo,
    fix: { lessonId: '3.10', text: 'Rozkład wykładniczy' },
  },
  {
    id: 'srednia-z-danych',
    title: 'Policzę średnią z danych i wstawię do krzywej',
    claim: '„Nie znam dokładnej średniej, więc dopasuję krzywą do danych i dopiero wtedy zrobię KS”.',
    body: `Krzywa dopasowana do tych samych odstępów zwykle leży bliżej schodków niż prawdziwa, więc D zwykle wychodzi mniejsze (w ok. ${fmtInt(Math.round(RATES.fitSmaller * 10))} na 10 meczów). Tablice KS zakładają krzywą ustaloną z góry — z dopasowaną krzywą p jest za duże, a test za łagodny. W ${fmtInt(OFFLINE)} meczach zgodnych ze specyfikacją KS z tablicy alarmuje w ${fmtPct(RATES.ksExp, 1)} meczów ze średnią ze specyfikacji, ale tylko w ${fmtPct(RATES.ksFit, 1)} z dopasowaną średnią. Wyjście: osobne tablice (test Lillieforsa) albo symulacja, w której średnią dopasowujemy od nowa w każdym meczu (akcja w piaskownicy z przełącznikiem „średnia krzywej z danych”).`,
    watch: 'Włącz „średnią krzywej z danych”: krzywa przesuwa się w stronę schodków i D zwykle maleje. Puść akcję przy obu położeniach — liczy się odsetek alarmów, nie jeden mecz.',
    demo: fitDemo,
    fix: { lessonId: '8.E4', text: 'Test Lillieforsa' },
  },
];
