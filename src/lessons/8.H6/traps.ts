/**
 * Lekcja 8.H6 — pułapki: (1) tasowanie próbek zamiast sesji, (2) przesunięty ruch jako „wielkość zmiany”.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { ALPHA, N_GROUP, SAMPLES, STREAM_TRAP, WORLD_DEFAULT, chiSamples, drawWorld, exact, fmtOrder, meanTvOverWorlds, permScan, samplePermP, sessionAlarm } from './model';
import { BAR_CAM, barChart } from './scene';

const WORLDS = 100;
const SHUFFLES = 199;
const CHUNK = 5;
/** Bez 48 sesji: to ustawienie zadania 4 — pokaz nie może podawać jego odpowiedzi. */
const SESSION_VALUES = [6, 12, 24, 96];
const NOISE_WORLDS = 200;

interface UnitState {
  pSess: number;
  pSamp: number;
  worlds: { done: number; sess: number; samp: number } | null;
}

const unitDemo: Demo<UnitState> = {
  params: [],
  intro: `Świat bez żadnej zmiany: ${fmtInt(N_GROUP)} + ${fmtInt(N_GROUP)} sesji po ${fmtInt(SAMPLES)} próbek. Każdy świat testujemy dwa razy: tasując próbki i tasując całe sesje (po ${fmtInt(SHUFFLES)} tasowań).`,
  init: (env) => {
    const rng = env.rng(STREAM_TRAP);
    const d = drawWorld({ ...WORLD_DEFAULT, shift: 0 }, rng);
    return { pSess: permScan(d.before, d.after, rng, { resamples: SHUFFLES }).pTv, pSamp: samplePermP(d.before, d.after, SHUFFLES, rng), worlds: null };
  },
  view: (s) => {
    const rate = (k: 'sess' | 'samp'): number | null => (s.worlds && s.worlds.done > 0 ? (100 * s.worlds[k]) / s.worlds.done : null);
    return {
      camera: BAR_CAM,
      actors: barChart(
        [
          { key: 'probki', name: 'tasowanie próbek', value: rate('samp'), color: 'orange' },
          { key: 'sesje', name: 'tasowanie sesji', value: rate('sess'), color: 'blue' },
        ],
        { max: 80, threshold: { value: 100 * ALPHA, text: `${fmtPct(ALPHA)} — tyle wolno` }, title: s.worlds ? `fałszywe alarmy w ${fmtInt(s.worlds.done)} światach bez zmiany` : 'fałszywe alarmy: uruchom „100 światów”', digits: 0 },
      ),
      caption: 'Wysokość słupka — odsetek światów bez zmiany, w których test ogłasza przesunięcie ruchu.',
    };
  },
  readouts: (s) => [
    { label: 'ten świat: p z tasowania próbek', text: fmtP(s.pSamp), value: s.pSamp },
    { label: 'ten świat: p z tasowania sesji', text: fmtP(s.pSess), value: s.pSess },
    ...(s.worlds
      ? [
          { label: 'alarmy: tasowanie próbek', text: fmtPct(s.worlds.samp / Math.max(1, s.worlds.done), 0), value: s.worlds.samp / Math.max(1, s.worlds.done), strong: true },
          { label: 'alarmy: tasowanie sesji', text: fmtPct(s.worlds.sess / Math.max(1, s.worlds.done), 0), value: s.worlds.sess / Math.max(1, s.worlds.done), strong: true },
        ]
      : []),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP + 10);
        const limit = ALPHA * (SHUFFLES + 1) - 1;
        let w = { done: 0, sess: 0, samp: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawWorld({ ...WORLD_DEFAULT, shift: 0 }, rng);
          const samp = samplePermP(d.before, d.after, SHUFFLES, rng, limit) <= ALPHA;
          const sess = sessionAlarm(d.before, d.after, SHUFFLES, rng);
          w = { done: w.done + 1, sess: w.sess + (sess ? 1 : 0), samp: w.samp + (samp ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

interface NoiseState {
  shift: number;
  n: number;
  noise: number;
  measured: number;
}

const noiseDemo: Demo<NoiseState> = {
  params: [
    { id: 'shift', label: 'prawdziwe przesunięcie (pp)', kind: 'slider', default: 0, min: 0, max: 15, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'sesji na grupę', kind: 'slider', default: N_GROUP, values: SESSION_VALUES, format: (v) => fmtInt(v) },
  ],
  intro: `Dla każdego ustawienia ${fmtInt(NOISE_WORLDS)} nowych światów: średni przesunięty ruch przy tej zmianie i przy zmianie zero (sam szum).`,
  init: (env) => {
    const shift = Number(env.params.shift);
    const n = Number(env.params.n);
    const r = env.rng(STREAM_TRAP + 20);
    const noise = 100 * meanTvOverWorlds({ ...WORLD_DEFAULT, n, shift: 0 }, NOISE_WORLDS, r.fork(1));
    const measured = shift === 0 ? noise : 100 * meanTvOverWorlds({ ...WORLD_DEFAULT, n, shift }, NOISE_WORLDS, r.fork(2));
    return { shift, n, noise, measured };
  },
  view: (s) => ({
    camera: BAR_CAM,
    actors: barChart(
      [
        { key: 'prawda', name: 'prawdziwe przesunięcie', value: s.shift, color: 'neutral' },
        { key: 'miara', name: 'średnio mierzymy', value: s.measured, color: 'orange' },
        { key: 'szum', name: 'sam szum (zmiana 0)', value: s.noise, color: 'blueSoft' },
      ],
      { max: 25, title: `${fmtInt(s.n)} sesji na grupę` },
    ),
    caption: 'Przesunięty ruch nigdy nie jest ujemny: zbiera prawdziwą zmianę i szum.',
  }),
  readouts: (s) => [
    { label: 'prawdziwe przesunięcie', text: `${fmtInt(s.shift)}%`, value: s.shift / 100 },
    { label: 'średni przesunięty ruch przy tej zmianie', text: `${fmtFixed(s.measured, 1)}%`, value: s.measured / 100, strong: true },
    { label: 'średni przesunięty ruch bez zmiany', text: `${fmtFixed(s.noise, 1)}%`, value: s.noise / 100, strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: 'probki-zamiast-sesji',
    title: 'Pewność z tysięcy próbek',
    claim: `„Chi-kwadrat na ${fmtInt(2 * N_GROUP * SAMPLES)} próbkach: p ≈ ${fmtOrder(chiSamples().pValue)}. Pewne.”`,
    body: `Kusi, bo więcej wierszy wygląda na więcej pewności. Ale ${fmtInt(SAMPLES)} próbek jednej sesji to jeden gracz, który lubi Galerię albo nie. Tasując próbki (albo licząc chi-kwadrat na próbkach), udajemy ${fmtInt(2 * N_GROUP * SAMPLES)} niezależnych graczy: szum wychodzi za mały i zwykłe różnice upodobań wyglądają na zmianę. Próbki jednej sesji nie są niezależne, więc tasujemy całe sesje.`,
    watch: `To świat bez ŻADNEJ zmiany. Uruchom „${fmtInt(WORLDS)} światów” i porównaj, jak często tasowanie próbek, a jak często tasowanie sesji ogłasza przesunięcie (p ≤ ${fmtPct(ALPHA)}).`,
    demo: unitDemo,
    fix: { lessonId: '12.1', text: 'zależne próbki z jednej sesji' },
  },
  {
    id: 'miara-to-nie-zmiana',
    title: 'Miara to nie wielkość zmiany',
    claim: `„Przesunięty ruch ${fmtFixed((100 * exact().obsJ) / exact().groupTotal, 0)}%: tyle ruchu przeniosło się na Taras.”`,
    body: `Kusi, bo miara ma jednostkę „procent czasu”. Ale przesunięty ruch zbiera też szum i nigdy nie jest ujemny: przy ${fmtInt(N_GROUP)} sesjach sam przypadek daje średnio ${fmtFixed(100 * exact().meanTv, 1)}% (wszystkie podziały danych kroków), przy większej liczbie sesji mniej. Dlatego obok miary podajemy wynik tasowań (poziom szumu) i różnice w strefach.`,
    watch: `Ustaw prawdziwe przesunięcie na 0 i zmieniaj liczbę sesji — patrz na słupek „sam szum”. Potem ustaw ${fmtInt(WORLD_DEFAULT.shift)} pp: ile średnio mierzymy przy ${fmtInt(N_GROUP)}, a ile przy ${fmtInt(SESSION_VALUES[SESSION_VALUES.length - 1])} sesjach?`,
    demo: noiseDemo,
    fix: { lessonId: '7.5', text: 'wielkość efektu' },
  },
];
