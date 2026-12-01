/**
 * Lekcja 2.10 — pułapki: „odchylenia się dodają” i „różnica jest spokojniejsza”.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { pixelsPerUnit, SCENE_AREA } from '../../engine/pixels';
import { linearScale, niceTicks } from '../../engine/scales';
import type { ActorSpec, Demo, Env, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { A, B, ENTRIES, K_SLIDER, STREAM_TRAP1, STREAM_TRAP2, T2, comboSd, comboVar, combine, components, drawNoise, roundK, sampleStats, sdSpread, type SampleStats } from './model';
import { CAM_TRAP, histActors, ms, msn, num, term, type Frame } from './scene';

const PPU = pixelsPerUnit(CAM_TRAP, SCENE_AREA.pulapki);
const kOf = (env: Env): number => (typeof env.params.k === 'number' ? roundK(env.params.k) : 0);
const kParam = (def: number) => ({ id: 'k', label: 'Korelacja', kind: 'slider' as const, default: def, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v: number) => num(roundK(v)) });

// ───────────────────────────── pułapka 1: odchylenia się dodają ─────────────────────────────

interface T1State {
  k: number;
  st: SampleStats;
}

const F1: Frame = { x0: -8.4, x1: 8.6, y0: -5.0, y1: 5.4 };
const SUM_SD = A.sd + B.sd;

function t1View(s: T1State): SceneSpec {
  const x = linearScale([-1, 1], [F1.x0, F1.x1]);
  const yMax = Math.ceil((SUM_SD + 3) / 5) * 5;
  const y = linearScale([0, yMax], [F1.y0, F1.y1]);
  const curve: Vec3[] = [];
  for (let i = 0; i <= 40; i++) {
    const k = -1 + i / 20;
    curve.push([x(k), y(comboSd(A.sd, B.sd, k)), 0.1]);
  }
  const sdT = comboSd(A.sd, B.sd, s.k);
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'osx', from: [F1.x0, F1.y0, 0], to: [F1.x1, F1.y0, 0], ticks: [-1, -0.5, 0, 0.5, 1].map((v) => ({ t: (v + 1) / 2, label: num(v) })), title: 'korelacja etapów' },
    { kind: 'axis', id: 'osy', from: [F1.x0, F1.y0, 0], to: [F1.x0, F1.y1, 0], ticks: niceTicks(0, yMax, 4).map((v) => ({ t: v / yMax, label: fmtInt(v) })), title: 'odchylenie sumy [ms]', tickDir: [-1, 0, 0] },
    {
      kind: 'lines',
      id: 'krzywe',
      series: [
        { key: 'krzywa', points: curve, color: 'accent', width: 3, tags: ['wynik'] },
        { key: 'suma', points: [[F1.x0, y(SUM_SD), 0.05], [F1.x1, y(SUM_SD), 0.05]], color: 'ink', width: 2, dashed: true, tags: ['suma-odchylen'] },
      ],
    },
    {
      kind: 'blocks',
      id: 'punkty',
      shape: 'sphere',
      items: [
        { key: 'rachunek', pos: [x(s.k), y(sdT), 0.3], size: 0.42, color: 'accent', tags: ['wynik'], info: `rachunek: ${ms(sdT)}` },
        { key: 'losowanie', pos: [x(s.k), y(s.st.sdC), 0.35], size: 0.26, color: 'neutral', tags: ['losowanie'], info: `losowanie (${fmtInt(ENTRIES)} wejść): ${ms(s.st.sdC)}` },
      ],
    },
    {
      kind: 'labels',
      id: 'podpisy',
      items: [{ key: 'suma', pos: [F1.x0 + 0.3, y(SUM_SD) + 0.45, 0.3], text: `${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(SUM_SD)} ms`, style: 'value', anchor: 'left', tags: ['suma-odchylen'] }],
    },
  ];
  return {
    camera: CAM_TRAP,
    actors,
    caption: `Fioletowa krzywa: odchylenie sumy z rachunku przy każdej korelacji; duża kropka — przy ustawionej, mała szara — z ${fmtInt(ENTRIES)} wylosowanych wejść. Przerywana linia: dodane odchylenia.`,
  };
}

const trap1Demo: Demo<T1State> = {
  params: [kParam(0)],
  init: (env) => {
    const k = kOf(env);
    const { a, b } = components(drawNoise(env, STREAM_TRAP1, ENTRIES), k);
    return { k, st: sampleStats(a, b) };
  },
  view: (s) => t1View(s),
  formulas: (s): LiveFormula[] => {
    const v = comboVar(A.sd, B.sd, s.k);
    return [
      {
        result: term('odchylenie sumy', Math.sqrt(v), num(Math.sqrt(v)), 'wynik'),
        expr: ['pierwiastek z (', term('wariancja zasobów', A.sd ** 2, fmtInt(A.sd ** 2)), '+', term('wariancja shaderów', B.sd ** 2, fmtInt(B.sd ** 2)), '+', '2', '×', term('odchylenie zasobów', A.sd, fmtInt(A.sd)), '×', term('odchylenie shaderów', B.sd, fmtInt(B.sd)), '×', term('korelacja', s.k, num(s.k)), ')'],
      },
    ];
  },
  readouts: (s): Readout[] => {
    const sdT = comboSd(A.sd, B.sd, s.k);
    return [
      { label: 'odchylenie sumy z rachunku', text: ms(sdT), value: Number(sdT.toFixed(1)), tag: 'wynik', strong: true },
      { label: `z losowania (${fmtInt(ENTRIES)} wejść; typowy rozrzut ±${fmtFixed(sdSpread(sdT, ENTRIES), 2)} ms)`, text: ms(s.st.sdC), value: Number(s.st.sdC.toFixed(1)), tag: 'losowanie' },
      { label: 'dodane odchylenia', text: ms(SUM_SD), value: SUM_SD, tag: 'suma-odchylen' },
    ];
  },
  intro: `Przesuń korelację od ${num(K_SLIDER.min)} do ${num(K_SLIDER.max)} i patrz, kiedy fioletowa krzywa dotyka przerywanej linii.`,
};

// ───────────────────────────── pułapka 2: różnica jest spokojniejsza ─────────────────────────────

interface T2State {
  k: number;
  sum: Float64Array;
  diff: Float64Array;
  stSum: SampleStats;
  stDiff: SampleStats;
}

const FS: Frame = { x0: -8.4, x1: 9.4, y0: 1.7, y1: 5.9 };
const FD: Frame = { x0: -8.4, x1: 9.4, y0: -5.4, y1: -1.3 };
const DEV: [number, number] = [-70, 70];

function centered(xs: Float64Array, m: number): Float64Array {
  return xs.map((v) => v - m);
}

function t2View(s: T2State): SceneSpec {
  const p1 = T2.before.sd;
  const p2 = T2.after.sd;
  const sdS = comboSd(p1, p2, s.k, 1);
  const sdD = comboSd(p1, p2, s.k, -1);
  return {
    camera: CAM_TRAP,
    actors: [
      ...histActors(s.sum, FS, DEV, { id: 'hs', title: 'suma minus jej średnia [ms]', binW: 2, mean: 0, band: sdS, label: `suma: ±${num(sdS)} ms`, ppu: PPU }),
      ...histActors(s.diff, FD, DEV, { id: 'hr', title: '„po” minus „przed” [ms]', binW: 2, mean: 0, band: sdD, label: `różnica: ±${num(sdD)} ms`, ppu: PPU }),
    ],
    caption: `U góry suma, na dole różnica tych samych par pomiarów (każdy z odchyleniem ${msn(p1)}), obie względem własnej średniej. Fioletowy pas: ± jedno odchylenie z rachunku.`,
  };
}

const trap2Demo: Demo<T2State> = {
  params: [kParam(0)],
  init: (env) => {
    const k = kOf(env);
    const { a, b } = components(drawNoise(env, STREAM_TRAP2, ENTRIES), k, T2.before, T2.after);
    const sum = combine(a, b, 1);
    const diff = combine(a, b, -1);
    return { k, sum: centered(sum, T2.before.mu + T2.after.mu), diff: centered(diff, T2.after.mu - T2.before.mu), stSum: sampleStats(a, b, 1), stDiff: sampleStats(a, b, -1) };
  },
  view: (s) => t2View(s),
  formulas: (s): LiveFormula[] => {
    const p = T2.before.sd;
    const q = T2.after.sd;
    const v = comboVar(p, q, s.k, -1);
    return [
      {
        result: term('wariancja różnicy', v, num(v), 'wynik'),
        expr: [term('wariancja „przed”', p * p, fmtInt(p * p)), '+', term('wariancja „po”', q * q, fmtInt(q * q)), '−', '2', '×', term('odchylenie „przed”', p, fmtInt(p)), '×', term('odchylenie „po”', q, fmtInt(q)), '×', term('korelacja', s.k, num(s.k))],
      },
    ];
  },
  readouts: (s): Readout[] => {
    const p = T2.before.sd;
    const q = T2.after.sd;
    const sdS = comboSd(p, q, s.k, 1);
    const sdD = comboSd(p, q, s.k, -1);
    return [
      { label: 'odchylenie różnicy z rachunku', text: ms(sdD), value: Number(sdD.toFixed(1)), strong: true },
      { label: `odchylenie różnicy z losowania (${fmtInt(ENTRIES)} par; typowy rozrzut ±${fmtFixed(sdSpread(sdD, ENTRIES), 2)} ms)`, text: ms(s.stDiff.sdC), value: Number(s.stDiff.sdC.toFixed(1)) },
      { label: 'odchylenie sumy z rachunku', text: ms(sdS), value: Number(sdS.toFixed(1)) },
      { label: `odchylenie sumy z losowania (${fmtInt(ENTRIES)} par; typowy rozrzut ±${fmtFixed(sdSpread(sdS, ENTRIES), 2)} ms)`, text: ms(s.stSum.sdC), value: Number(s.stSum.sdC.toFixed(1)) },
    ];
  },
  intro: `Zacznij od korelacji ${num(0)} (pomiary niezależne), potem ustaw ${num(T2.kShow)} (pomiary tych samych sesji). Porównaj szerokość obu histogramów.`,
};

const indep = comboSd(T2.before.sd, T2.after.sd, 0, -1);

export const traps: Trap[] = [
  {
    id: 'odchylenia-sie-dodaja',
    title: 'Odchylenia się dodają',
    claim: `„Zasoby mają ${msn(A.sd)} rozrzutu, shadery ${msn(B.sd)}, więc całe wejście ma ${fmtInt(A.sd)} + ${fmtInt(B.sd)} = ${fmtInt(SUM_SD)} ms rozrzutu.”`,
    body: `To prawda tylko przy korelacji 1, czyli gdy etapy zawsze zwalniają i przyspieszają razem. Przy niezależnych etapach skrajności częściowo się znoszą i dodają się wariancje: ${fmtInt(A.sd ** 2)} + ${fmtInt(B.sd ** 2)} = ${fmtInt(A.sd ** 2 + B.sd ** 2)}, odchylenie ${msn(comboSd(A.sd, B.sd, 0))}. Przy korelacji ujemnej rozrzut jest jeszcze mniejszy — w skrajnym przypadku ${msn(comboSd(A.sd, B.sd, -1))}. Dodane odchylenia to górna granica, a nie typowy wynik.`,
    watch: `Przesuń korelację od ${num(K_SLIDER.min)} do ${num(K_SLIDER.max)}. Odczyt odchylenia sumy przechodzi od ${msn(comboSd(A.sd, B.sd, -1))} przez ${msn(comboSd(A.sd, B.sd, 0))} do ${msn(comboSd(A.sd, B.sd, 1))}; fioletowa krzywa dotyka przerywanej linii tylko na prawym końcu.`,
    demo: trap1Demo,
    fix: { lessonId: '1.10', text: 'Korelacja: jak zmierzyć, czy etapy zmieniają się razem' },
  },
  {
    id: 'roznica-spokojniejsza',
    title: 'Różnica jest spokojniejsza',
    claim: `„Porównuję czas klatki ‘przed’ (odchylenie ${msn(T2.before.sd)}) i ‘po’ (odchylenie ${msn(T2.after.sd)}). Różnica dwóch podobnych liczb ma mały rozrzut.”`,
    body: `Dla niezależnych pomiarów wariancje dodają się także przy odejmowaniu: √(${fmtInt(T2.before.sd ** 2)} + ${fmtInt(T2.after.sd ** 2)}) ≈ ${msn(indep)} — więcej niż rozrzut każdego pomiaru z osobna. Odejmowanie nie usuwa wahań, tylko je składa. Mniejszy rozrzut różnicy daje dopiero dodatnia korelacja, na przykład gdy mierzysz te same sesje przed i po zmianie: wtedy wkład wspólny jest odejmowany. Przy korelacji ${num(T2.kShow)} odchylenie różnicy spada do ${msn(comboSd(T2.before.sd, T2.after.sd, T2.kShow, -1))}.`,
    watch: `Przy korelacji ${num(0)} oba histogramy mają tę samą szerokość. Ustaw ${num(T2.kShow)}: dolny (różnica) się zwęża, a górny (suma) rozszerza.`,
    demo: trap2Demo,
    fix: { lessonId: '8.C0', text: 'Pary kontra grupy: kiedy porównywać te same sesje' },
  },
];
