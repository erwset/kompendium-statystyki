/** Lekcja 5.18 — zadania: studium (rozmiar, przesunięcie, decyzja), średnio w wokselu, woksel narożny, znajdź błąd. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task, Vec3 } from '../../engine/types';
import type { MapStats, World } from './model';
import {
  A_CENTER, A_RADIUS, BG_COUNT, B_TARGET, EDGE_FRAC, MID, SIZES, SMALL, VOLUME, bgPerM3, drawWorld, edgeVerdict, findB, fullVoxels, isHot, mapStats, meanPerVoxel, probAtLeast, probMaxAtLeast, typicalMax,
} from './model';
import { avg, m, przyciec, sceneOf } from './scene';

const NEIGH = (MID / SMALL) ** 3 - 1;
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// ───────────────────────────── studium (a): rozmiar ─────────────────────────────

interface SizeState { w: World; bPts: Vec3[]; maps: MapStats[]; size: number }
const sizeDemo: Demo<SizeState> = {
  params: [{ id: 'rozmiar', label: 'Rozmiar woksela', kind: 'slider', default: SMALL, values: [...SIZES], format: (v) => m(v) }],
  init(env) {
    const w = drawWorld(env), b = findB(w);
    return { w, bPts: b.pts, maps: SIZES.map((size) => mapStats(w, b.pts, { size, sx: 0, sz: 0 })), size: num(env.params.rozmiar, SMALL) };
  },
  view: (s) => sceneOf({ w: s.w, bPts: s.bPts, map: s.maps[SIZES.indexOf(s.size as (typeof SIZES)[number])] ?? s.maps[0], caption: 'Obwódka = ponad typowym maksimum tła. Podpisy: najgorętszy woksel w miejscu A i B.' }),
  readouts(s) {
    const ms = s.maps[SIZES.indexOf(s.size as (typeof SIZES)[number])] ?? s.maps[0];
    return [
      { label: 'średnio w wokselu', text: avg(ms.tmax.mean), value: ms.tmax.mean },
      { label: 'typowe maksimum tła (mediana / 95%)', text: `${fmtInt(ms.tmax.median)} / ${fmtInt(ms.tmax.q95)}`, value: ms.tmax.median, strong: true },
      { label: 'woksel z B', text: przyciec(ms.b.count), value: ms.b.count, tag: 'B' },
    ];
  },
};
/** Najmniejszy rozmiar, przy którym B nie przekracza typowego maksimum (liczony po wszystkich nastawach). */
const smallestQuiet = (s: SizeState): number => {
  const i = s.maps.findIndex((ms) => !isHot(ms.b.count, ms.tmax));
  return i < 0 ? NaN : SIZES[i];
};
const z1a: ManipulationTask = {
  kind: 'manipulacja', id: '5.18-z1a', title: 'Rozmiar, przy którym B gaśnie', demo: sizeDemo,
  prompt: 'Ustaw **najmniejszy** rozmiar woksela, przy którym B przestaje przekraczać typowe maksimum tła (medianę maksimum samego tła przy tym rozmiarze).',
  hints: [
    'Porównuj liczbę w wokselu B z odczytem „typowe maksimum”, nie ze średnią.',
    `Przy ${m(SMALL)} typowe maksimum tła to ${fmtInt(typicalMax(SMALL).median)}, przy ${m(MID)} — ${fmtInt(typicalMax(MID).median)}.`,
    `Przy ${m(SMALL)} B ma więcej niż ${fmtInt(typicalMax(SMALL).median)}, więc świeci. Przy ${m(MID)} woksel z B ma średnio ok. ${fmtInt(B_TARGET)} + ${fmtInt(NEIGH)} × ${avg(meanPerVoxel(SMALL))} = ${fmtNum(B_TARGET + NEIGH * meanPerVoxel(SMALL), 2)} — nie więcej niż ${fmtInt(typicalMax(MID).median)}. Odpowiedź: ${m(MID)}.`,
  ],
  explanation: `B gaśnie już przy ${m(MID)}: większy woksel dokłada do niego zwykłe tło, a typowe maksimum rośnie szybciej niż liczba w wokselu z B. Skupisko A przy tych rozmiarach zostaje ponad nim.`,
  check(state) {
    const s = state as SizeState;
    const ms = s.maps[SIZES.indexOf(s.size as (typeof SIZES)[number])] ?? s.maps[0];
    const quiet = !isHot(ms.b.count, ms.tmax);
    const ok = s.size === smallestQuiet(s);
    const now = `Woksele ${m(s.size)}: B ma ${fmtInt(ms.b.count)}, typowe maksimum ${fmtInt(ms.tmax.median)}.`;
    return { ok, status: ok ? `${now} B już nie świeci — i to najmniejszy taki rozmiar.` : quiet ? `${now} B nie świeci, ale gaśnie też przy mniejszym wokselu.` : `${now} B wciąż świeci.` };
  },
  samples: { correct: { rozmiar: MID }, wrong: { rozmiar: SMALL } },
};

// ───────────────────────────── studium (b): przesunięcie ─────────────────────────────

const SHIFTS = [0, 0.25, 0.5, 0.75, 1];
interface ShiftState { w: World; maps: MapStats[]; shift: number }
const shiftDemo: Demo<ShiftState> = {
  params: [{ id: 'przesuniecie', label: 'Przesunięcie siatki w x i z', kind: 'slider', default: 0, min: 0, max: MID, step: 0.25, format: (v) => m(v) }],
  init(env) {
    const w = drawWorld(env);
    return { w, maps: SHIFTS.map((sh) => mapStats(w, [], { size: MID, sx: sh, sz: sh })), shift: num(env.params.przesuniecie, 0) };
  },
  view: (s) => sceneOf({ w: s.w, bPts: [], map: s.maps[Math.max(0, SHIFTS.indexOf(s.shift))], caption: `Woksele ${m(MID)}. Podpis A: najgorętszy woksel w miejscu A.` }),
  readouts: (s) => [{ label: 'najgorętszy woksel w miejscu A', text: przyciec(s.maps[Math.max(0, SHIFTS.indexOf(s.shift))].a.count), value: s.maps[Math.max(0, SHIFTS.indexOf(s.shift))].a.count, tag: 'A', strong: true }],
};
const z1b: ManipulationTask = {
  kind: 'manipulacja', id: '5.18-z1b', title: 'Przesunięcie, przy którym A jest najgorętszy', demo: shiftDemo,
  prompt: `Woksele mają ${m(MID)}. Ustaw przesunięcie siatki tak, żeby A miał **największą** liczbę przycięć w jednym wokselu.`,
  hints: [
    'Skupisko A to kula. Kiedy granice wokseli jej nie tną?',
    `Środek A leży w x = ${fmtNum(A_CENTER[0])} i z = ${fmtNum(A_CENTER[2])}, czyli na granicach wokseli bez przesunięcia. Promień kuli to ${m(A_RADIUS)}.`,
    `Przesunięcie o ${m(MID / 2)} stawia granice w x = ${fmtNum(A_CENTER[0] - MID / 2)} i ${fmtNum(A_CENTER[0] + MID / 2)} oraz z = ${fmtNum(A_CENTER[2] - MID / 2)} i ${fmtNum(A_CENTER[2] + MID / 2)} — cała kula w jednym wokselu.`,
  ],
  explanation: 'Gdy siatka nie tnie kuli, wszystkie przycięcia skupiska trafiają do jednego woksela. To ten sam świat i ten sam rozmiar woksela — zmieniło się tylko położenie siatki.',
  check(state) {
    const s = state as ShiftState;
    const best = Math.max(...s.maps.map((x) => x.a.count));
    const cur = s.maps[Math.max(0, SHIFTS.indexOf(s.shift))].a.count;
    return { ok: cur === best, status: cur === best ? `A ma ${fmtInt(cur)} — więcej się nie da.` : `A ma teraz ${fmtInt(cur)}. Da się więcej.` };
  },
  samples: { correct: { przesuniecie: MID / 2 }, wrong: { przesuniecie: 0 } },
};

// ───────────────────────────── studium (c): decyzja ─────────────────────────────

const z1c: ChoiceTask = {
  kind: 'wybor', id: '5.18-z1c', title: 'Który gorący punkt jest prawdziwy',
  prompt: 'Po teście trwałości: który gorący punkt jest prawdziwy?',
  options: [
    { id: 'a', text: 'Tylko A', correct: true, why: 'A wychodzi ponad typowe maksimum tła przy każdym rozmiarze i przesunięciu w teście trwałości.' },
    { id: 'b', text: 'Tylko B', correct: false, why: 'Kusi, bo B ma największy stosunek do średniej. Ale ten stosunek rośnie sam, gdy woksel maleje, a B gaśnie przy większym wokselu i mieści się w typowym maksimum przypadku.' },
    { id: 'oba', text: 'Oba', correct: false, why: 'Kusi, bo przy najmniejszym wokselu świecą oba. Ale B nie przetrwał zmiany rozmiaru ani przesunięcia siatki.' },
    { id: 'zaden', text: 'Żaden — to szum', correct: false, why: 'Kusi, bo sam przypadek też robi „gorące punkty”. Ale A jest dużo ponad typowym maksimum przy każdym cięciu siatki.' },
  ],
  hints: ['Który punkt przetrwał zmianę rozmiaru i przesunięcie?', 'B świeci tylko przy jednym ustawieniu siatki.', 'A ponad typowym maksimum we wszystkich ustawieniach, B — tylko przy najmniejszym wokselu bez przesunięcia. Prawdziwy jest tylko A.'],
  explanation: 'Prawdziwe skupisko przetrwa zmianę rozmiaru i położenia siatki; szum świeci tylko w jednym cięciu.',
  samples: { correct: ['a'], wrong: ['b'] },
};

const z1: Task = {
  kind: 'studium', id: '5.18-z1', title: 'Gorący punkt: rozmiar, przesunięcie, decyzja',
  intro: `Mapa przycięć w warstwie Areny (${fmtInt(VOLUME)} m³) z wokselami ${m(SMALL)} świeci w A (kilka sąsiednich wokseli) i w B (jeden woksel). Sprawdź, które świecenie przetrwa zmianę jednostki.`,
  prompt: 'Znajdź rozmiar, przy którym gorący punkt znika, i zdecyduj, czy był prawdziwy.',
  hints: ['Porównuj z typowym maksimum tła, nie ze średnią.', 'Zmień rozmiar woksela, potem przesuń siatkę.', `B gaśnie przy ${m(MID)}, A rośnie, gdy siatka przestaje ciąć kulę.`],
  explanation: 'Prawdziwy jest A: przetrwał każdą zmianę jednostki. B był szumem.',
  stages: [z1a, z1b, z1c],
};

// ───────────────────────────── zadanie 2: średnio w wokselu ─────────────────────────────

const Z2 = meanPerVoxel(SMALL);
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.18-z2', title: 'Średnio w wokselu',
  prompt: `W warstwie ${fmtInt(VOLUME)} m³ jest ${fmtInt(BG_COUNT)} przycięć tła. Ile średnio przycięć wypada na woksel o boku ${m(SMALL)}?`,
  answer: Z2, tolerance: 0.005, answerText: avg(Z2),
  mistakes: [
    { value: bgPerM3() * SMALL, message: 'Pomnożono przez długość boku. Woksel to sześcian — potrzebna jego objętość.' },
    { value: bgPerM3() * SMALL ** 2, message: 'Pomnożono przez pole ściany (bok × bok). Woksel ma trzy wymiary.' },
    { value: bgPerM3(), message: 'To przycięcia na 1 m³. Woksel jest mniejszy niż 1 m³.' },
  ],
  hints: [
    'Najpierw policz, ile przycięć przypada na 1 m³.',
    `${fmtInt(BG_COUNT)} / ${fmtInt(VOLUME)} = ${fmtNum(bgPerM3())} na m³. Teraz objętość woksela.`,
    `średnio w wokselu = ${fmtNum(bgPerM3())} × ${fmtNum(SMALL)} × ${fmtNum(SMALL)} × ${fmtNum(SMALL)} = ${fmtNum(bgPerM3())} × ${avg(SMALL ** 3)} = ${avg(Z2)}`,
  ],
  solution: [
    `tło na m³ = ${fmtInt(BG_COUNT)} / ${fmtInt(VOLUME)} = ${fmtNum(bgPerM3())}`,
    `objętość woksela = ${fmtNum(SMALL)} × ${fmtNum(SMALL)} × ${fmtNum(SMALL)} = ${avg(SMALL ** 3)} m³`,
    `średnio w wokselu = ${fmtNum(bgPerM3())} × ${avg(SMALL ** 3)} = ${avg(Z2)}`,
  ],
  explanation: 'Średnia w wokselu maleje jak sześcian boku: połowa boku to ósma część objętości.',
  samples: { correct: '0,25', wrong: '1' },
};

// ───────────────────────────── zadanie 3: woksel narożny ─────────────────────────────

const Z3 = bgPerM3() * EDGE_FRAC * MID ** 3;
const z3: PredictTask = {
  kind: 'predykcja', id: '5.18-z3', title: 'Woksel w narożniku',
  prompt: `Siatka ${m(MID)} jest przesunięta o pół woksela w x i z, więc woksel w narożniku jest tylko w ${fmtPct(EDGE_FRAC)} wewnątrz Areny. Tło: ${fmtNum(bgPerM3())} przycięcia na m³. **Ile przycięć tła średnio zobaczysz w tym wokselu?**`,
  input: { type: 'number', min: 0, max: 4, step: 0.05, unit: 'przycięcia' },
  hints: ['Przycięcia padają tylko tam, gdzie jest Arena.', `Wewnątrz leży ${fmtNum(EDGE_FRAC)} m³ z ${fmtInt(MID ** 3)} m³ woksela.`, `${fmtNum(bgPerM3())} × ${fmtNum(EDGE_FRAC)} = ${fmtNum(Z3)}`],
  explanation: `Średnio ${fmtNum(Z3)} przycięcia: liczy się tylko objętość wewnątrz strefy. Gęstość z poprawką = ${fmtNum(Z3)} / ${fmtNum(EDGE_FRAC)} = ${fmtNum(Z3 / EDGE_FRAC)} na m³, tak jak w środku.`,
  reveal: (answer) => {
    const v = edgeVerdict(Number(answer));
    return {
      truthText: `${fmtNum(Z3)} przycięcia`,
      verdict: v,
      comment: v === 'trafione' ? 'Tak: tło na m³ × objętość wewnątrz.' : `Woksel zbiera przycięcia tylko z części wewnątrz Areny: ${fmtNum(bgPerM3())} × ${fmtNum(EDGE_FRAC)} = ${fmtNum(Z3)}. Bez tej poprawki narożnik wygląda na ${krotnie(bgPerM3() / Z3, 0)} „zimniejszy”, niż jest.`,
    };
  },
  samples: { correct: Z3, wrong: bgPerM3() },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const TINY = 0.25, TINY_K = 2;
const tinyMean = meanPerVoxel(TINY), tinyN = fullVoxels(TINY), tinyP = probAtLeast(TINY_K, tinyMean);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.18-z4', title: 'Rekordowy woksel 0,25 m',
  prompt: 'Analityk opisał najgorętszy woksel mapy. Zaznacz błędne fragmenty rozumowania.',
  context: `Warstwa ${fmtInt(VOLUME)} m³, tło ${fmtNum(bgPerM3())} przycięcia na m³, woksele ${m(TINY)} — razem ${fmtInt(tinyN)} wokseli.`,
  segments: [
    { id: 's1', text: `Na mapie z wokselami ${m(TINY)} najgorętszy woksel ma ${fmtInt(TINY_K)} przycięcia`, isError: false, why: 'To odczyt z mapy.' },
    { id: 's2', text: `to ${fmtInt(TINY_K / tinyMean)} razy więcej niż średnia ${fmtFixed(tinyMean, 3)}`, isError: false, why: `Rachunek się zgadza: ${fmtInt(TINY_K)} / ${fmtNum(tinyMean, 5)} = ${fmtInt(TINY_K / tinyMean)}.` },
    { id: 's3', text: 'takie odchylenie nie może być przypadkiem', isError: true, why: `Może. Szansa, że jeden woksel ma co najmniej ${fmtInt(TINY_K)}, to ${fmtFixed(tinyP, 6)}, ale wokseli jest ${fmtInt(tinyN)}: ${fmtInt(tinyN)} × ${fmtFixed(tinyP, 6)} = ${fmtFixed(tinyN * Number(tinyP.toFixed(6)), 1)} takich wokseli z samego tła. Maksimum co najmniej ${fmtInt(TINY_K)} trafia się w ${fmtPct(probMaxAtLeast(TINY_K, tinyMean, tinyN))} powtórzeń.` },
    { id: 's4', text: 'zgłaszamy błąd geometrii w tym miejscu', isError: true, why: 'Wniosek bez testu trwałości: nikt nie sprawdził, czy punkt świeci przy innym rozmiarze i przesunięciu siatki.' },
  ],
  correctReasoning: `Przy ${fmtInt(tinyN)} wokselach i średniej ${fmtNum(tinyMean, 5)} woksel z ${fmtInt(TINY_K)} przycięciami to zwykłe maksimum przypadku (typowe maksimum tła: ${fmtInt(typicalMax(TINY).median)}). Zanim zgłosimy błąd, sprawdzamy, czy punkt przetrwa zmianę rozmiaru i przesunięcie siatki.`,
  hints: ['Ile wokseli jest na mapie?', `Policz, ile wokseli z co najmniej ${fmtInt(TINY_K)} przycięciami da samo tło.`, `${fmtInt(tinyN)} × ${fmtFixed(tinyP, 6)} = ${fmtFixed(tinyN * Number(tinyP.toFixed(6)), 1)} — więc rekord z ${fmtInt(TINY_K)} to norma. Błędne są fragmenty 3 i 4.`],
  explanation: 'Stosunek do średniej przy maleńkich wokselach jest zawsze ogromny. Liczy się typowe maksimum i trwałość.',
  samples: { correct: ['s3', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
