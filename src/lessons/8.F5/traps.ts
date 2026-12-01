/**
 * Lekcja 8.F5 — pułapka: „28 par to 28 obserwacji”. Pokaz: histogram r z tasowania sond kontra szara krzywa rachunku
 * naiwnego, dwie wartości p obok siebie i akcja „1 000 światów bez żadnego związku” dla różnej liczby sond.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { pearsonTest } from '../../stats/htest';
import type { Rng } from '../../stats/rng';
import {
  ALPHA, LESSON_DATA, LETTERS, N, alarmsFor, differenceMatrix, distanceMatrix, drawWorld, exactDistribution, identity, mantelSetup, monteCarlo, numsOf, pairCount, rOf, upperPairs,
} from './model';
import { rHistogram } from './scene';

const WORLDS = 1000;
const CHUNK = 50;
const SHUFFLES = 4_999;
const NOISE = 0.4;
const SONDY = [6, 8, 12, 20, 40];
const EXACT_MAX = 8;
const CAM = flatCamera(22, 12, [0, 0, 0]);
const M = pairCount(N);

interface State {
  n: number;
  naive: boolean;
  r: number;
  rs: Float64Array;
  exact: boolean;
  p: number;
  pNaive: number;
  worlds: { done: number; mantel: number; naive: number } | null;
}

const pNaiveText = (p: number): string => (!Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0,0001' : fmtFixed(p, 4));

function init(n: number, naive: boolean, seedRng: (stream: number) => Rng): State {
  if (n === N) {
    const k = numsOf(LESSON_DATA);
    return { n, naive, r: k.r, rs: k.exact.rs, exact: true, p: k.p, pNaive: k.naiveP, worlds: null };
  }
  const w = drawWorld(n, 'brak', 0, NOISE, seedRng(21));
  const A = distanceMatrix(w.x, w.z);
  const B = differenceMatrix(w.v);
  const s = mantelSetup(A, B, n);
  const r = rOf(s, identity(n));
  const pNaive = pearsonTest(upperPairs(A, n), upperPairs(B, n), 'greater').pValue;
  if (n <= EXACT_MAX) {
    const e = exactDistribution(s);
    return { n, naive, r, rs: e.rs, exact: true, p: e.count / e.total, pNaive, worlds: null };
  }
  const mc = monteCarlo(s, r, seedRng(22), SHUFFLES);
  return { n, naive, r, rs: mc.rs, exact: false, p: mc.p, pNaive, worlds: null };
}

const demo: Demo<State> = {
  intro: `Przy ${fmtInt(N)} sondach widać dane z lekcji (histogram z przeglądu wszystkich ułożeń). Przy innej liczbie sond scena pokazuje świat bez żadnego związku, wylosowany od nowa. Włącz „pokaż rachunek naiwny”, żeby zobaczyć szarą krzywą i drugie p. Przycisk „${fmtInt(WORLDS)} światów bez związku” liczy, jak często alarmuje test naiwny, a jak często test Mantela.`,
  params: [
    { id: 'sondy', label: 'liczba sond', kind: 'slider', default: N, values: SONDY, format: (v) => fmtInt(v) },
    { id: 'naiwnie', label: 'pokaż rachunek naiwny (szara krzywa i p)', kind: 'toggle', default: false },
  ],
  init: (env) => init(Number(env.params.sondy), env.params.naiwnie === true, (s) => env.rng(s)),
  view: (st) => {
    const m = pairCount(st.n);
    const labels: LabelItem[] = [
      { key: 'p', pos: [-10.4, 6.4, 0], text: `p z tasowania sond = ${fmtP(st.p)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['p'] },
      { key: 'pn', pos: [-10.4, 5.7, 0], text: `p naiwne = ${pNaiveText(st.pNaive)}`, style: 'value', color: 'neutral', anchor: 'left', opacity: st.naive ? 1 : 0, tags: ['naiwny'] },
    ];
    if (st.worlds) labels.push({ key: 'w', pos: [-10.4, 5.0, 0], text: `${fmtInt(st.worlds.done)} światów bez związku: Mantel ${fmtPct(st.worlds.mantel / Math.max(1, st.worlds.done), 1)}, naiwny ${fmtPct(st.worlds.naive / Math.max(1, st.worlds.done), 1)}`, style: 'value', anchor: 'left' });
    return {
      camera: CAM,
      actors: [
        ...rHistogram({ id: 'p1', rs: st.rs, obs: st.r, naiveM: m, showNaive: st.naive, domain: [-1, 1], bins: 40, x0: -10, x1: 10, axisY: -5.2, top: 2.6, obsText: `r = ${fmtFixed(st.r, 3)}` }),
        { kind: 'labels', id: 'p1-podpisy2', items: labels },
      ],
      caption: st.n === N ? 'Dane z lekcji: histogram r ze wszystkich ułożeń sond.' : `Świat bez związku, ${fmtInt(st.n)} sond: histogram r z losowych tasowań sond.`,
    };
  },
  readouts: (st) => {
    const out: Readout[] = [
      { label: 'r (korelacja par)', text: fmtFixed(st.r, 3), value: st.r },
      { label: 'liczba par', text: fmtInt(pairCount(st.n)), value: pairCount(st.n) },
      { label: 'wartość p z tasowania sond', text: fmtP(st.p), strong: true },
      { label: 'wartość p naiwna (pary jak niezależne)', text: pNaiveText(st.pNaive), strong: true },
    ];
    if (st.worlds) {
      const d = Math.max(1, st.worlds.done);
      out.push({ label: 'alarmy testu Mantela (bez związku)', text: fmtPct(st.worlds.mantel / d, 1), value: st.worlds.mantel / d }, { label: 'alarmy testu naiwnego (bez związku)', text: fmtPct(st.worlds.naive / d, 1), value: st.worlds.naive / d, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez związku`,
      run: function* (st, env) {
        const rng = env.rng(23);
        let w = { done: 0, mantel: 0, naive: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const world = drawWorld(st.n, 'brak', 0, NOISE, rng);
          const al = alarmsFor(world.x, world.z, world.v, rng);
          w = { done: w.done + 1, mantel: w.mantel + (al.mantel ? 1 : 0), naive: w.naive + (al.naive ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...st, worlds: w };
        }
        return { ...st, worlds: w };
      },
      progress: (st) => (st.worlds ? st.worlds.done / WORLDS : 0),
    },
  ],
};

const lesson = numsOf(LESSON_DATA);
const heavy = LETTERS[LESSON_DATA.v.indexOf(Math.max(...LESSON_DATA.v))];

export const traps: Trap[] = [
  {
    id: '8.F5-t1',
    title: `${fmtInt(M)} par to ${fmtInt(M)} obserwacji`,
    claim: `„Każda para to osobny punkt na wykresie, więc ${fmtInt(M)} par to ${fmtInt(M)} obserwacji i wystarczy zwykły test korelacji.”`,
    body: `Pary dzielą sondy: sonda ${heavy} stoi w ${fmtInt(N - 1)} parach naraz, więc jedna nietypowa sonda „głosuje” ${fmtInt(N - 1)} razy. Zwykły test korelacji (8.F1) zakłada niezależne obserwacje i dla tych samych danych daje p = ${fmtFixed(lesson.naiveP, 4)}, a tasowanie sond p = ${fmtP(lesson.p)}, czyli ${krotnie(lesson.p / lesson.naiveP, 1)} więcej. Skutek widać w światach bez żadnego związku: test naiwny alarmuje częściej niż obiecane ${fmtPct(ALPHA)}, a przy wielu sondach, czyli bardzo wielu parach, wyraźnie częściej. Test Mantela trzyma się ${fmtPct(ALPHA)}, bo tasuje to, co naprawdę niezależne. Ta sama pułapka czeka tam, gdzie wiele pomiarów należy do jednej jednostki (zob. 12.1).`,
    watch: `Włącz „pokaż rachunek naiwny” przy ${fmtInt(N)} sondach i porównaj szeroką i wąską krzywą oraz dwa p. Potem ustaw ${fmtInt(Math.max(...SONDY))} sond i puść światy bez związku: test naiwny alarmuje wyraźnie częściej niż test Mantela.`,
    demo,
    fix: { lessonId: '7.1', text: 'Tasowanie tego, co niezależne' },
  },
];
