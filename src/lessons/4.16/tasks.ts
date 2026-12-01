/**
 * Lekcja 4.16 — zadania: przerwa dla u = 0,8 (liczbowe, główne), sufit prostokąta (manipulacja),
 * dobierz sposób (pięć scenariuszy), pierwsza liczba normalna z Box–Mullera (predykcja na scenie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  HUMP, HUMP_COEF, HW_SHARES, MEAN_GAP, NIGHT_DRAWS, REJ, S_TASK, SPAWN_POINTS, TASK_BELL_MEAN, TASK_BM_U1, TASK_BM_U2, U_TASK, acceptShare, binarySearchSteps, bmPoint, ceilingOk, gapOf,
  runRejection, wrongGap, type RejectRun,
} from './model';
import { F_TASK, bmScene, cdfScene, rejectScene } from './scene';
import { HARDWARE } from '../../world';

// ───────────── 1. liczbowe: przerwa dla u = 0,8 ─────────────

const Z1 = gapOf(U_TASK), LN = Math.log(1 - U_TASK);
const z1: NumericTask = {
  kind: 'liczbowe', id: '4.16-z1', title: `Przerwa dla u = ${fmtNum(U_TASK, 1)}`, unit: 's',
  prompt: `Przerwy między błędami mają [[rozkład wykładniczy]] ze średnią ${fmtInt(MEAN_GAP)} s. Generator dał u = ${fmtNum(U_TASK, 1)}. **Jaką przerwę wylosujemy przepisem z kroku 1?**`,
  answer: Z1, tolerance: 0.1, answerText: `${fmtFixed(Z1, 2)} s`,
  mistakes: [
    { value: wrongGap(U_TASK), tolerance: 0.05, message: `To ${fmtInt(MEAN_GAP)} × u: przeskalowanie liczby, które daje rozkład jednostajny, a nie wykładniczy. Trzeba odwrócić dystrybuantę.` },
    { value: -Math.log(U_TASK) * MEAN_GAP, tolerance: 0.05, message: 'Wstawione u zamiast 1 − u. Taka liczba też pochodzi z rozkładu wykładniczego, ale z innego przepisu, który odwraca skalę.' },
    { value: -LN, tolerance: 0.01, message: 'To sam logarytm. Brakuje pomnożenia przez średnią.' },
    { value: -Z1, tolerance: 0.1, message: 'Przerwa nie może być ujemna. Logarytm z liczby mniejszej niż 1 jest ujemny, więc minus przed średnią robi z niego liczbę dodatnią.' },
  ],
  hints: [
    'Przepis z kroku 1: czas = −średnia × ln(1 − u).',
    `1 − ${fmtNum(U_TASK, 1)} = ${fmtNum(1 - U_TASK, 1)}, a ln(${fmtNum(1 - U_TASK, 1)}) ≈ ${fmtFixed(LN, 4)}.`,
    `−${fmtInt(MEAN_GAP)} × (${fmtFixed(LN, 4)}) = ${fmtInt(MEAN_GAP)} × ${fmtFixed(-LN, 4)} = ${fmtFixed(Z1, 2)} s`,
  ],
  solution: [
    `przerwa = −średnia × ln(1 − u) = −${fmtInt(MEAN_GAP)} × ln(1 − ${fmtNum(U_TASK, 1)}) = −${fmtInt(MEAN_GAP)} × ln(${fmtNum(1 - U_TASK, 1)})`,
    `ln(${fmtNum(1 - U_TASK, 1)}) = ${fmtFixed(LN, 4)}, więc przerwa = ${fmtInt(MEAN_GAP)} × ${fmtFixed(-LN, 4)} = ${fmtFixed(Z1, 2)} s`,
  ],
  explanation: `Przepis \`−średnia × ln(1 − u)\` odwraca dystrybuantę wykładniczą: dla u = ${fmtNum(U_TASK, 1)} znajduje punkt, poniżej którego leży ${fmtPct(U_TASK)} przerw, czyli ${fmtFixed(Z1, 2)} s. Przepis ${fmtInt(MEAN_GAP)} × u daje rozkład jednostajny, a −${fmtInt(MEAN_GAP)} × ln(u) odwraca kierunek skali.`,
  demo: {
    params: [], init: () => ({}),
    view: () => cdfScene({ f: F_TASK, curve: true, hist: null, mark: { u: U_TASK, q: 0, text: false }, mean: false, caption: `Krzywa to dystrybuanta przerw. Liczba u = ${fmtNum(U_TASK, 1)} stoi na osi pionowej.` }),
  },
  samples: { correct: fmtFixed(Z1, 2), wrong: fmtNum(wrongGap(U_TASK)) },
};

// ───────────── 2. manipulacja: sufit prostokąta ─────────────

const Z2_N = 400, Z2_DEFAULT = 0.15;
interface Z2 { c: number; run: RejectRun }
const z2Demo: Demo<Z2> = {
  params: [{ id: 'sufit', label: 'Sufit prostokąta [na ms]', kind: 'slider', default: Z2_DEFAULT, min: 0.02, max: 0.2, step: 0.005, format: (v) => fmtNum(v, 3) }],
  init: (env) => {
    const c = Number(env.params.sufit);
    return { c, run: runRejection(env.rng(S_TASK), HUMP, c, Z2_N, 1e9) };
  },
  view: (s) => rejectScene({
    f: F_TASK, d: HUMP, ceiling: s.c, points: s.run.points, accepted: s.run.samples, total: Z2_N, bad: !ceilingOk(s.c, HUMP), tries: s.run.tries,
    caption: 'Prostokąt, krzywa i punkty. Pod spodem histogram przyjętych z linią z rachunku.',
  }),
  intro: 'Przesuwaj sufit prostokąta i patrz na krzywą, histogram i status pod sceną.',
};
const z2: ManipulationTask = {
  kind: 'manipulacja', id: '4.16-z2', title: 'Sufit prostokąta',
  prompt: `Metoda odrzucania dla garbu czasów ładowania ${REJ.lo}–${REJ.hi} ms. Gęstość garbu to ${fmtNum(HUMP_COEF, 1)} × s × (1 − s) na ms, gdzie s = (t − ${REJ.lo}) / ${REJ.hi - REJ.lo} mówi, w którym miejscu przedziału jesteśmy (od 0 do 1). **Ustaw sufit prostokąta** tak, żeby wynik był poprawny i jak najmniej punktów szło na marne.`,
  demo: z2Demo,
  check: (state) => {
    const { c } = state as Z2, share = acceptShare(HUMP, c);
    if (!ceilingOk(c, HUMP)) return { ok: false, status: `Sufit ${fmtNum(c, 3)} przecina krzywą: wierzchołek garbu jest ścięty i rozkład jest zniekształcony (histogram ma spłaszczony szczyt).` };
    if (Math.abs(c - HUMP.peak) < 1e-9) return { ok: true, status: `Poprawnie: sufit leży na wierzchołku krzywej i przyjmujesz ${fmtPct(share, 1)} punktów. Niżej nie wolno, wyżej tylko ubywa przyjętych.` };
    return { ok: false, status: `Poprawnie, ale przyjmujesz tylko ${fmtPct(share, 1)} punktów. Reszta idzie na marne, a da się lepiej.` };
  },
  hints: [
    'Sufit nie może leżeć niżej niż najwyższy punkt krzywej.',
    `Garb jest najwyższy w środku przedziału, przy ${fmtInt((REJ.lo + REJ.hi) / 2)} ms.`,
    `gęstość przy ${fmtInt((REJ.lo + REJ.hi) / 2)} ms = ${fmtNum(HUMP_COEF, 1)} × 0,5 × (1 − 0,5) = ${fmtNum(HUMP_COEF, 1)} × 0,5 × 0,5 = ${fmtNum(HUMP.peak, 3)} na ms. Ustaw ${fmtNum(HUMP.peak, 3)}; wtedy przyjmujesz 1 / ${fmtNum((REJ.hi - REJ.lo) * HUMP.peak, 2)} = ${fmtPct(1 / ((REJ.hi - REJ.lo) * HUMP.peak), 1)}.`,
  ],
  explanation: `Sufit musi sięgać co najmniej do najwyższego punktu krzywej, inaczej wierzchołek zostaje ścięty i rozkład jest zniekształcony. Każdy wyższy sufit jest poprawny, ale odrzuca więcej punktów: odsetek przyjętych to 1 / (${fmtInt(REJ.hi - REJ.lo)} × sufit). Najmniej marnuje sufit ${fmtNum(HUMP.peak, 3)}: 1 / ${fmtNum((REJ.hi - REJ.lo) * HUMP.peak, 2)} = ${fmtPct(1 / ((REJ.hi - REJ.lo) * HUMP.peak), 1)}.`,
  samples: { correct: { sufit: HUMP.peak }, wrong: { sufit: 0.2 } },
};

// ───────────── 3. dobierz sposób ─────────────

const hwShares = HW_SHARES.map((p) => fmtPct(p)).join(' / ');
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '4.16-z3', title: 'Dobierz sposób',
  prompt: 'Do każdego scenariusza dobierz sposób zamiany liczby jednostajnej na potrzebną wartość.',
  options: [
    { id: 'odwracanie', label: 'odwracanie dystrybuanty' }, { id: 'odcinki', label: 'odcinki osi 0–1' }, { id: 'aliasy', label: 'metoda aliasów' },
    { id: 'odrzucanie', label: 'odrzucanie pod krzywą' }, { id: 'boxmuller', label: 'Box–Muller' },
  ],
  scenarios: [
    { id: 's1', text: 'Czas do następnego teleportu ma rozkład wykładniczy.', correct: 'odwracanie', why: `Dystrybuantę wykładniczą da się odwrócić jednym wzorem: −średnia × ln(1 − u). Nic więcej nie trzeba.` },
    { id: 's2', text: `Wybór jednego z ${fmtInt(SPAWN_POINTS)} punktów odrodzenia z wagami, ${fmtInt(NIGHT_DRAWS)} losowań w ciągu nocy.`, correct: 'aliasy', why: `Odcinki trzeba przeszukiwać (ok. ${fmtInt(binarySearchSteps(SPAWN_POINTS))} porównań na losowanie). Aliasy dają zawsze dwa losowania i jedno porównanie, a przy ${fmtInt(NIGHT_DRAWS)} losowań to się liczy.` },
    { id: 's3', text: `Wybór jednej z ${fmtInt(HARDWARE.length)} klas sprzętu (${hwShares}).`, correct: 'odcinki', why: 'Przy tak małej liczbie kategorii wystarczą odcinki: kilka porównań. Tabela aliasów to przesada.' },
    { id: 's4', text: `Czas klatki z dzwonu o średniej ${fmtNum(TASK_BELL_MEAN, 1)} ms.`, correct: 'boxmuller', why: 'Dystrybuanty dzwonu nie da się odwrócić prostym wzorem. Box–Muller zamienia dwie liczby jednostajne na dwie normalne, a potem skalujemy je średnią i odchyleniem.' },
    { id: 's5', text: 'Położenie awatara wzdłuż Tunelu z gęstości narysowanej z danych: garb przy wejściu, bez wzoru.', correct: 'odrzucanie', why: 'Mamy tylko rysunek krzywej. Odrzucanie potrzebuje jedynie sprawdzenia, czy punkt leży pod krzywą, więc działa bez wzoru na dystrybuantę.' },
  ],
  hints: [
    'Zacznij od pytania, co mamy: wzór, kategorie z wagami, dzwon czy tylko rysunek krzywej.',
    'Jeśli dystrybuantę da się odwrócić wzorem, odwracanie jest najprostsze. Dzwon i krzywa bez wzoru wymagają innych sposobów, a przy bardzo wielu kategoriach liczy się szybkość losowania.',
    'Teleport (wykładniczy): odwracanie dystrybuanty. Punkty odrodzenia z wagami (bardzo wiele): metoda aliasów. Klasy sprzętu (kilka): odcinki osi. Czas klatki z dzwonu: Box–Muller. Gęstość z rysunku: odrzucanie.',
  ],
  explanation: 'Wybór zależy od tego, co mamy: odwracalną dystrybuantę, kategorie z wagami (mało albo bardzo wiele), dzwon czy sam rysunek krzywej.',
  samples: {
    correct: { s1: 'odwracanie', s2: 'aliasy', s3: 'odcinki', s4: 'boxmuller', s5: 'odrzucanie' },
    wrong: { s1: 'boxmuller', s2: 'odcinki', s3: 'aliasy', s4: 'odwracanie', s5: 'odcinki' },
  },
};

// ───────────── 4. predykcja: Box–Muller na kole ─────────────

const BM4 = bmPoint(TASK_BM_U1, TASK_BM_U2), Z4_RANGE = 4;
const z4: PredictTask = {
  kind: 'predykcja', id: '4.16-z4', title: 'Pierwsza liczba normalna z Box–Mullera',
  prompt: `Box–Muller dla u₁ = ${fmtNum(TASK_BM_U1, 2)} i u₂ = ${fmtNum(TASK_BM_U2, 2)}: promień = √(−2 × ln u₁), kąt = 2π × u₂, a z₁ = promień × cosinus kąta. **Jaka będzie z₁, pierwsza liczba normalna?** Wpisz liczbę od −${Z4_RANGE} do ${Z4_RANGE}.`,
  input: { type: 'number', min: -Z4_RANGE, max: Z4_RANGE, step: 0.01 },
  demo: {
    params: [], init: () => ({}),
    view: () => bmScene({ f: F_TASK, cloud: [], point: null, q: 0, ring: BM4.radius, range: 1.5, caption: 'Okrąg ma promień z u₁. Punkt leży gdzieś na nim, a u₂ mówi gdzie.' }),
  },
  hints: [
    'Liczba u₂ ustala, w którą stronę patrzy punkt. Zastanów się, ile obrotu to u₂.',
    'Taki ułamek obrotu kończy się na jednej z osi. Cosinus kąta ma tam szczególną wartość.',
    `kąt = ${fmtFixed(2 * Math.PI, 3)} × ${fmtNum(TASK_BM_U2, 2)} = ${fmtFixed(BM4.angle, 3)} (to ćwierć obrotu); cosinus tego kąta = 0, więc z₁ = promień × 0 = 0`,
  ],
  explanation: `Liczba u₂ ustala kierunek: ćwierć obrotu daje kąt ${fmtFixed(BM4.angle, 3)}, więc punkt leży na osi pionowej, a jego rzut na oś poziomą to 0. Promień ${fmtFixed(BM4.radius, 3)} nie przepada: zostaje w drugiej liczbie, z₂ = ${fmtFixed(BM4.z2, 3)}.`,
  reveal: (answer) => {
    const g = Number(answer), d = Math.abs(g - BM4.z1);
    const verdict = d <= 0.05 ? 'trafione' : d <= 0.3 ? 'blisko' : 'daleko';
    return {
      truthText: fmtFixed(BM4.z1, 2), verdict,
      comment: verdict === 'trafione' ? 'Tak. Ćwierć obrotu stawia punkt na osi pionowej, więc pierwszy rzut jest zerem.'
        : Math.abs(g - BM4.radius) <= 0.05 ? 'To promień, a nie rzut na oś. Promień mówi, jak daleko punkt leży od środka, a z₁ zależy jeszcze od kąta.'
          : 'Pierwsza liczba to rzut punktu na oś poziomą: promień razy cosinus kąta. Kąt wyznacza u₂.',
    };
  },
  samples: { correct: 0, wrong: Math.round(BM4.radius * 1000) / 1000 },
};
export const tasks: Task[] = [z1, z2, z3, z4];
