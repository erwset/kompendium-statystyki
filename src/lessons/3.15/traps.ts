import { fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  HITS, HOL_HITS, HOL_SESSIONS, PAIRS, RARE, SESSIONS, SHARE, TARAS_GRID, ZERO_MAX, ZERO_MIN, ZERO_RUN,
  hitsFor, probGreater, simulateGreater, summary, zeroAbove, zeroBound,
} from './model';
import { F3, LAY_TRAP, PCT1, chart, dataMark } from './scene';

// ───────────────────────────── pułapka 1: ten sam odsetek, inna wiedza ─────────────────────────────

const HOL_A = 1 + HOL_HITS;
const HOL_B = 1 + HOL_SESSIONS - HOL_HITS;
const HOL = summary(HOL_A, HOL_B);
const TARAS = summary(1 + HITS, 1 + SESSIONS - HITS);
const WORSE = probGreater(1 + HITS, 1 + SESSIONS - HITS, HOL_A, HOL_B);
const SAME = probGreater(HOL_A, HOL_B, HOL_A, HOL_B); // dwie takie same krzywe: pół na pół

interface Trap1State {
  n: number;
  worse: number; // z krzywych
  sim: number; // z losowych par
}
const demo1: Demo<Trap1State> = {
  params: [{ id: 'sesje', label: 'Sesje Tarasu', help: 'Liczba sesji Tarasu przy tym samym odsetku przycięć.', kind: 'slider', default: SESSIONS, values: [...TARAS_GRID], format: fmtInt }],
  init: (env) => {
    const n = Number(env.params.sesje), h = hitsFor(n);
    return { n, worse: probGreater(1 + h, 1 + n - h, HOL_A, HOL_B), sim: simulateGreater(env, 1 + h, 1 + n - h, HOL_A, HOL_B) };
  },
  view: (s) => {
    const h = hitsFor(s.n);
    return chart({
      lay: LAY_TRAP, yMax: 20, yTitle: 'wysokość krzywej', caption: 'Obie krzywe mają szczyt w tym samym miejscu, ale różnią się szerokością.',
      extras: [{ key: 'taras', a: 1 + h, b: 1 + s.n - h, color: 'orange' }, { key: 'hol', a: HOL_A, b: HOL_B, color: 'blue' }],
      legend: [{ text: `Taras: ${fmtInt(h)} z ${fmtInt(s.n)} sesji`, color: 'orange' }, { text: `Hol: ${fmtInt(HOL_HITS)} z ${fmtInt(HOL_SESSIONS)} sesji`, color: 'blue' }],
      marks: [dataMark(h / s.n, `szczyt obu: ${fmtPct(h / s.n)}`, 1)],
    });
  },
  readouts: (s) => {
    const h = hitsFor(s.n);
    const t = summary(1 + h, 1 + s.n - h);
    return [
      { label: 'Taras: środkowe 90% pola', text: `${PCT1(t.lo)} – ${PCT1(t.hi)}` },
      { label: 'Hol: środkowe 90% pola', text: `${PCT1(HOL.lo)} – ${PCT1(HOL.hi)}` },
      { label: 'szansa, że Taras ma wyższy odsetek niż Hol (z krzywych)', text: F3(s.worse), value: s.worse, strong: true },
      { label: `to samo w tym losowaniu ${fmtInt(PAIRS)} par`, text: F3(s.sim), value: s.sim },
    ];
  },
  intro: `Pomarańczowa krzywa to Taras, niebieska to Hol. Suwak zmienia liczbę sesji Tarasu przy tym samym odsetku ${fmtPct(SHARE)}.`,
};

// ───────────────────────────── pułapka 2: zero przycięć ─────────────────────────────

const ZERO = { bound: zeroBound(ZERO_RUN), above: zeroAbove(ZERO_RUN) };
const ZERO_Y = 12;
const demo2: Demo<{ n: number }> = {
  params: [{ id: 'sesje', label: 'Sesje bez przycięcia', kind: 'slider', default: ZERO_RUN, min: ZERO_MIN, max: ZERO_MAX, step: 10, format: fmtInt }],
  init: (env) => ({ n: Number(env.params.sesje) }),
  view: (s) => {
    const bound = zeroBound(s.n);
    return chart({
      lay: LAY_TRAP, yMax: ZERO_Y, yTitle: 'wysokość krzywej', caption: 'Krzywa ma szczyt w zerze, ale jej pole sięga dalej, niż sugeruje zero z danych.',
      curve: { a: 1, b: 1 + s.n }, fill: { a: 1, b: 1 + s.n, thr: RARE },
      note: s.n + 1 > ZERO_Y ? `krzywa wychodzi poza wykres: w zerze sięga ${fmtInt(s.n + 1)}` : undefined,
      marks: [
        { key: 'prog', x: RARE, color: 'accent', text: `próg ${fmtPct(RARE)}`, row: 0, dashed: true, labelX: 0.2 },
        { key: 'granica', x: bound, color: 'ink', text: `95% pola poniżej ${PCT1(bound)}`, row: 1, labelX: 0.2, width: 3 },
        { key: 'trzy', x: 3 / s.n, color: 'muted', text: `3 / liczba sesji = ${PCT1(3 / s.n)}`, row: 2, dashed: true, labelX: 0.2 },
      ],
    });
  },
  readouts: (s) => [
    { label: 'szczyt krzywej', text: PCT1(0), value: 0 },
    { label: '95% pola poniżej', text: PCT1(zeroBound(s.n)), value: zeroBound(s.n), strong: true },
    { label: '3 / liczba sesji', text: PCT1(3 / s.n), value: 3 / s.n },
    { label: `szansa, że odsetek przekracza ${fmtPct(RARE)}`, text: fmtP(zeroAbove(s.n)), value: zeroAbove(s.n) },
  ],
  intro: 'Suwak ustawia liczbę sesji, w których nie było żadnego przycięcia. Porównaj granicę 95% pola z prostą regułą „3 / liczba sesji”.',
};

export const traps: Trap[] = [
  {
    id: '3.15-t1', title: 'Ten sam odsetek, ta sama wiedza',
    claim: `„Taras: ${fmtInt(HITS)} z ${fmtInt(SESSIONS)}, Hol: ${fmtInt(HOL_HITS)} z ${fmtInt(HOL_SESSIONS)}. Oba mają ${fmtPct(SHARE)}, więc strefy są równie dobre.”`,
    body: `Odsetek z danych jest ten sam, ale wiedza o nim nie. Krzywe mają ten sam szczyt (${fmtPct(SHARE)}), tylko krzywa Tarasu jest szeroka (środkowe 90% pola od ${PCT1(TARAS.lo)} do ${PCT1(TARAS.hi)}), a Holu wąska (od ${PCT1(HOL.lo)} do ${PCT1(HOL.hi)}). Szansa, że prawdziwy odsetek Tarasu jest wyższy niż Holu, to około ${F3(WORSE)}, czyli niewiele więcej niż pół na pół: o różnicy między strefami po ${fmtInt(SESSIONS)} sesjach Tarasu nic jeszcze nie wiemy. Strefy porównuje się przez krzywe, nie przez dwa odsetki z danych.`,
    watch: `Przesuń suwak „Sesje Tarasu”: im więcej sesji ma Taras, tym węższa jego krzywa. Gdy ma tyle sesji co Hol, krzywe się pokrywają, a szansa wynosi ${F3(SAME)}: dane nie wskazują, która strefa ma wyższy odsetek.`,
    demo: demo1,
    fix: { lessonId: '6.6', text: 'Przedziały: średnia, odsetek, różnica, tempo' },
  },
  {
    id: '3.15-t2', title: 'Zero przycięć, więc zero procent',
    claim: `„W ${fmtInt(ZERO_RUN)} sesjach nie było ani jednego przycięcia, więc problem jest rozwiązany: odsetek to 0%.”`,
    body: `Zero w danych to szczyt krzywej, a nie cała wiedza. Krzywa z a = 1 i b = ${fmtInt(1 + ZERO_RUN)} ma najwyższy punkt w zerze, ale 95% jej pola sięga do ${PCT1(ZERO.bound)}, a szansa, że prawdziwy odsetek przekracza ${fmtPct(RARE)}, wynosi około ${F3(ZERO.above)}. Zero przycięć wyklucza duże odsetki, ale małe, rzędu kilku procent, zostają możliwe. Pasuje do tego prosta reguła: 95% pola leży poniżej 3 podzielonych przez liczbę sesji (tu 3 / ${fmtInt(ZERO_RUN)} = ${PCT1(3 / ZERO_RUN)}), którą lekcja 5.10 nazywa [[reguła trzech|regułą trzech]].`,
    watch: `Przesuwaj suwak „Sesje bez przycięcia”: granica 95% pola maleje razem z liczbą sesji, a od kilkudziesięciu sesji prawie pokrywa się z regułą „3 / liczba sesji”. Nawet przy ${fmtInt(ZERO_MAX)} sesjach nie jest zerem.`,
    demo: demo2,
    fix: { lessonId: '5.10', text: 'Próbkowanie rzadkich zdarzeń' },
  },
];
