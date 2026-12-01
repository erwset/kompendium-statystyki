/**
 * Pułapki 4.5: (1) równy histogram nie świadczy o dobrym generatorze; (2) przestawianie liczb między osiami
 * nie rozbija płaszczyzn. Sceny płaskie (ortho), kamera wzdłuż płaszczyzn RANDU albo z ukosa.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { planesCovering, powMod } from '../../stats/generators';
import {
  A, DEFAULT_VIEW, EDGE, EDGE_AZ, HALF, HIST_BINS, M, N_HIST, N_TRIPLES, RANDU_LAT, blockTriples, histCounts, planesHit, randuStates,
  unitTriples,
} from './model';
import { ORIGIN, axisTitles, cubeActors, dotsActor, orthoCam, screenRight, shifted } from './scene';

const ALL = randuStates(Math.max(N_HIST, 3 * N_TRIPLES));
const HIST = histCounts(ALL.slice(0, N_HIST).map((x) => x / M));
const OVERLAP = unitTriples(ALL.slice(0, N_TRIPLES + 2), M);
const BLOCK = blockTriples(ALL.slice(0, 3 * N_TRIPLES), M);
const PLANES_OVERLAP = planesHit(ALL.slice(0, N_TRIPLES + 2), RANDU_LAT.h, M);
const BLOCK_INT = Array.from({ length: N_TRIPLES }, (_, k) => ALL.slice(3 * k, 3 * k + 3));
const PLANES_BLOCK = planesCovering(BLOCK_INT, RANDU_LAT.h, M).planes;
/** Mnożnik ciągu „co trzecia liczba”: 65 539³ modulo 2^31. */
export const A3 = powMod(A, 3, M);

// ───────────────────────────── pułapka 1: histogram ─────────────────────────────

const H_MAX = Math.ceil((Math.max(...HIST) * 1.2) / 1000) * 1000;

function histTrapView(co: string): SceneSpec {
  const az = EDGE_AZ;
  const r = screenRight(az);
  const at = (c: Vec3, x: number, y: number): Vec3 => [c[0] + r[0] * x, c[1] + y, c[2] + r[2] * x];
  const left = shifted(ORIGIN, r, -9.5);
  const bw = 0.8;
  const hOf = (n: number): number => (n / H_MAX) * EDGE;
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'histogram', shape: 'box', items: HIST.map((n, i) => {
      const h = Math.max(0.001, hOf(n));
      return { key: i, pos: at(left, (i - (HIST_BINS - 1) / 2) * bw, -HALF + h / 2), size: [bw * 0.85, h, bw * 0.85] as Vec3, color: 'blue', info: `koszyk ${fmtNum(i / HIST_BINS, 1)}–${fmtNum((i + 1) / HIST_BINS, 1)}: ${fmtInt(n)} liczb` };
    }) },
    { kind: 'axis', id: 'os-hist', from: at(left, -HIST_BINS * bw / 2 - 0.3, -HALF), to: at(left, -HIST_BINS * bw / 2 - 0.3, -HALF + EDGE), ticks: [0, 1000, 2000, 3000].filter((v) => v <= H_MAX).map((v) => ({ t: v / H_MAX, label: fmtInt(v) })), tickDir: [-r[0], 0, -r[2]] },
    { kind: 'labels', id: 'tytuly', items: [
      { key: 'h', pos: at(left, 0, HALF + 0.9), text: `${fmtInt(N_HIST)} liczb w ${fmtInt(HIST_BINS)} koszykach`, style: 'title' },
      { key: 'p', pos: at(ORIGIN, 0, HALF + 0.9), text: co === 'trojki' ? 'trójki: widok wzdłuż płaszczyzn' : co === 'pary' ? 'pary kolejnych liczb' : 'pojedyncze liczby na odcinku', style: 'title' },
    ] },
  ];
  if (co === 'trojki') actors.push(...cubeActors('kostka'), dotsActor('sondy', OVERLAP));
  else {
    const pts = co === 'pary' ? OVERLAP.map((t) => at(ORIGIN, (t[0] - 0.5) * EDGE, (t[1] - 0.5) * EDGE)) : OVERLAP.map((t) => at(ORIGIN, (t[0] - 0.5) * EDGE, 0));
    actors.push({ kind: 'blocks', id: 'punkty', shape: 'sphere', items: pts.map((p, i) => ({ key: i, pos: p, size: 0.09, color: 'blue' })) });
    if (co === 'pary') actors.push({ kind: 'lines', id: 'ramka', series: [{ key: 'r', points: [at(ORIGIN, -HALF, -HALF), at(ORIGIN, HALF, -HALF), at(ORIGIN, HALF, HALF), at(ORIGIN, -HALF, HALF), at(ORIGIN, -HALF, -HALF)], color: 'ink', width: 1.5 }] });
  }
  return { camera: orthoCam(az, 0, shifted(ORIGIN, r, -4.5), 24.5, 13), actors, caption: 'Po lewej histogram pojedynczych liczb RANDU, po prawej to, co wybierzesz przełącznikiem.' };
}

const histDemo: Demo<{ co: string }> = {
  params: [{ id: 'co', label: 'Prawa część sceny', kind: 'choice', default: 'pojedyncze', options: [
    { value: 'pojedyncze', label: 'pojedyncze' }, { value: 'pary', label: 'pary' }, { value: 'trojki', label: 'trójki' },
  ] }],
  init: (env) => ({ co: String(env.params.co) }),
  view: (d) => histTrapView(d.co),
};

// ───────────────────────────── pułapka 2: co trzecia liczba ─────────────────────────────

function everyThirdView(sposob: string, along: boolean): SceneSpec {
  const ts = sposob === 'co-trzecia' ? BLOCK : OVERLAP;
  const az = along ? EDGE_AZ : DEFAULT_VIEW.az;
  const el = along ? 0 : DEFAULT_VIEW.el;
  return {
    camera: orthoCam(az, el, ORIGIN, 13, 13),
    actors: [...cubeActors('kostka'), dotsActor('sondy', ts), axisTitles('kostka', az, el)],
    caption: sposob === 'co-trzecia' ? 'Sonda nr 1 ma liczby nr 1, 2, 3; sonda nr 2 — nr 4, 5, 6 i tak dalej.' : 'Sonda nr 1 ma liczby nr 1, 2, 3; sonda nr 2 — nr 2, 3, 4 i tak dalej.',
  };
}

interface ThirdState { sposob: string; along: boolean; planes: number }
const thirdDemo: Demo<ThirdState> = {
  params: [
    { id: 'sposob', label: 'Skąd sonda bierze liczby', kind: 'choice', default: 'kolejne', options: [
      { value: 'kolejne', label: 'trójki kolejne (zachodzące)' }, { value: 'co-trzecia', label: 'co trzecia liczba na oś' },
    ] },
    { id: 'wzdluz', label: 'Kamera wzdłuż płaszczyzn RANDU', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const sposob = String(env.params.sposob);
    const planes = sposob === 'co-trzecia' ? PLANES_BLOCK : PLANES_OVERLAP;
    return { sposob, along: env.params.wzdluz === true, planes };
  },
  view: (d) => everyThirdView(d.sposob, d.along),
  readouts: (d) => [{ label: 'płaszczyzny z sondami', text: fmtInt(d.planes), value: d.planes, strong: true }],
};

export const traps: Trap[] = [
  {
    id: '4.5-histogram',
    title: 'Równy histogram to nie dobry generator',
    claim: `„Sprawdziłem ${fmtInt(N_HIST)} liczb RANDU w ${fmtInt(HIST_BINS)} koszykach — idealnie płasko, więc generator jest dobry.”`,
    body: `Równomierność pojedynczych liczb nic nie mówi o tym, jak kolejne liczby wiążą się ze sobą. Histogram ${fmtInt(N_HIST)} liczb RANDU jest płaski: od ${fmtInt(Math.min(...HIST))} do ${fmtInt(Math.max(...HIST))} w koszyku przy ${fmtInt(N_HIST / HIST_BINS)} spodziewanych. Pary kolejnych liczb też wyglądają równo. A trójki leżą na ${fmtInt(RANDU_LAT.planes)} płaszczyznach. Sprawdzian musi patrzeć na to, czego używamy: pozycja sondy to trójka, więc sprawdzamy trójki.`,
    watch: 'Przełączaj „pojedyncze / pary / trójki” i patrz na prawą część sceny. Histogram po lewej się nie zmienia.',
    demo: histDemo,
    fix: { lessonId: '4.19', text: 'Test par i trójek i inne testy kolejnych wyników' },
  },
  {
    id: '4.5-co-trzecia',
    title: 'Przestawienie liczb nie rozbija płaszczyzn',
    claim: '„Płaszczyzny biorą się z sąsiednich liczb. Wezmę co trzecią liczbę na każdą oś: liczby nr 1, 4, 7 dla pierwszej osi, nr 2, 5, 8 dla drugiej… i trójki się rozjadą.”',
    body: `Każda oś z osobna rzeczywiście dostaje inny ciąg: co trzecia liczba RANDU to też LCG, z mnożnikiem ${fmtInt(A)}³ modulo ${fmtInt(M)} = ${fmtInt(A3)}. Ale sonda nr 1 dostaje liczby nr 1, 2 i 3, sonda nr 2 — nr 4, 5 i 6: znowu trzy kolejne liczby tego samego ciągu. Zależność trzecia = (6 × druga − 9 × pierwsza) modulo ${fmtInt(M)} obowiązuje dla każdej takiej trójki, więc sondy zostają na tych samych ${fmtInt(RANDU_LAT.planes)} płaszczyznach. Gdyby sonda brała liczby nr 1, 4 i 7, też byłaby to trójka kolejnych liczb jakiegoś LCG (tego z mnożnikiem ${fmtInt(A3)}), więc też leżałaby na płaszczyznach — tylko innych, gęstszych. Przestawianie liczb nie usuwa struktury kratowej; usuwa ją dopiero mieszanie wyniku.`,
    watch: 'Przełącz na „co trzecia liczba na oś” i włącz kamerę wzdłuż płaszczyzn RANDU. Odczyt podaje, na ilu płaszczyznach leżą sondy.',
    demo: thirdDemo,
    fix: { lessonId: '4.11', text: 'Mieszanie wyniku zamiast przestawiania liczb' },
  },
];
