import { fmtFixed, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { ARENA_TREND, DONORS, GAL, MIX_GAL, MIX_TUN, STREAM_DATA, TUN, drawWorld, fitWith, gridOf, gridStatus, normalize, rnd, type GridInfo, type World } from './model';
import { F_TASK, LOOK0, sceneOf } from './scene';

const n1 = (x: number): string => fmtNum(x, 1), f1 = (x: number): string => fmtFixed(x, 1), n2 = (x: number): string => fmtNum(x, 2), f2 = (x: number): string => fmtFixed(x, 2);
const DONOR_COUNT = DONORS.length, UNITS = DONOR_COUNT + 1;

// ── 1. manipulacja: dobierz wagi ──
const IDS = ['wg', 'wt', 'wh'] as const;
interface Z1State { w: World; grid: GridInfo }
const z1Demo: Demo<Z1State> = {
  params: DONORS.slice(0, 3).map((d, j) => ({ id: IDS[j], label: `Waga: ${d.name}`, kind: 'slider' as const, default: j === 0 ? 1 : 0, min: 0, max: 1, step: 0.05, format: (v: number) => fmtNum(v, 2) })),
  init: (env) => { const w = drawWorld(env.rng(STREAM_DATA), { donors: 3 }); return { w, grid: gridOf(w) }; },
  view: (s, env) => {
    const f = fitWith(s.w, normalize(IDS.map((id) => Number(env.params[id]))));
    return sceneOf(F_TASK, { w: s.w, weights: Array.from(f.weights), synth: Array.from(f.synthetic), gap: Array.from(f.gap), focus: -1, ratios: null }, { ...LOOK0, synth: 1, caption: 'Okres po wdrożeniu jest schowany: wagi dobiera się tylko po okresie przed.' });
  },
  intro: 'Trzy suwaki to wagi dawców; przed użyciem są normowane do sumy 1. Zmieniaj je i patrz na błąd dopasowania przed.',
};
const WEIGHT_NOTE = (w: number[]): string => w.map((x) => f2(x)).join(' / ');
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '11.9-z1', title: 'Dobierz wagi sobowtóra',
  prompt: 'Na scenie są Arena i trzej dawcy: Galeria, Tunel i Hol. **Ustaw wagi tak, żeby błąd dopasowania przed wdrożeniem był nie większy niż 1,05 × najlepszy możliwy na siatce wag co 0,05** (liczone do setnych milisekundy). Suwaki są normowane do sumy 1.',
  demo: z1Demo,
  check: (state, env) => {
    const s = state as Z1State, w = normalize(IDS.map((id) => Number(env.params[id]))), f = fitWith(s.w, w), st = gridStatus(f.preRmspe, s.grid.best);
    const zeros = IDS.every((id) => Number(env.params[id]) === 0);
    return { ok: st.ok, status: `${zeros ? `Wszystkie suwaki na zero: liczymy wagi równe ${WEIGHT_NOTE(w)}` : `wagi po znormalizowaniu: ${WEIGHT_NOTE(w)}`}. Błąd przed: ${f2(st.x)} ms (najlepszy możliwy: ${f2(st.best)} ms, próg 1,05 × ${f2(st.best)} = ${f2(st.limit)} ms).` };
  },
  hints: [
    `Arena rośnie przed wdrożeniem w tempie ${fmtNum(ARENA_TREND, 3)} ms na dzień. Galeria rośnie szybciej, Tunel maleje. Jaka mieszanka tych dwóch daje takie tempo?`,
    `waga Galerii = (tempo Areny + tempo spadku Tunelu) / (tempo Galerii + tempo spadku Tunelu) = (${fmtNum(ARENA_TREND, 3)} + ${fmtNum(-DONORS[TUN].trend, 3)}) / (${fmtNum(DONORS[GAL].trend, 3)} + ${fmtNum(-DONORS[TUN].trend, 3)}) = ${fmtNum(rnd(ARENA_TREND - DONORS[TUN].trend, 3), 3)} / ${fmtNum(rnd(DONORS[GAL].trend - DONORS[TUN].trend, 3), 3)} = ${n1(MIX_GAL)}; resztę bierze Tunel.`,
    `Zacznij od Galerii ${n1(MIX_GAL)}, Tunelu ${n1(MIX_TUN)} i Holu 0, bo tak składa Arenę generator bez szumu (poziom: ${n1(MIX_GAL)} × ${fmtNum(DONORS[GAL].level)} + ${n1(MIX_TUN)} × ${fmtNum(DONORS[TUN].level)} = ${n1(rnd(MIX_GAL * DONORS[GAL].level + MIX_TUN * DONORS[TUN].level, 1))} ms). Jeśli status pokazuje błąd tuż nad progiem, przesuń wagę Galerii o 0,05 w górę albo w dół.`,
  ],
  explanation: `Sobowtór ma odtworzyć poziom i tempo Areny przed wdrożeniem. Dodatnie tempo Galerii i ujemne tempo Tunelu da się złożyć w tempo Areny, a poziom wychodzi właściwy. Hol jest za nisko, więc nie jest potrzebny. Przy ziarnie domyślnym w progu mieści się tylko mieszanka ${n1(MIX_GAL)} / ${n1(MIX_TUN)} / 0; przy innym ziarnie szum może przesunąć najlepszą mieszankę o krok siatki.`,
  samples: { correct: { wg: 0.6, wt: 0.4, wh: 0 }, wrong: { wg: 1, wt: 0, wh: 0 } },
};

// ── 2. liczbowe: efekt jednego dnia ──
export const Z2 = { wGal: 0.7, wWar: 0.3, gal: 19, war: 15, taras: 16.9 } as const;
const Z2_PG = rnd(Z2.wGal * Z2.gal, 2), Z2_PW = rnd(Z2.wWar * Z2.war, 2), Z2_SYNTH = rnd(Z2_PG + Z2_PW, 2), Z2_ANS = rnd(Z2.taras - Z2_SYNTH, 2);
const Z2_REV = rnd(Z2_SYNTH - Z2.taras, 2), Z2_SWAP = rnd(Z2.taras - (Z2.wWar * Z2.gal + Z2.wGal * Z2.war), 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.9-z2', title: 'Efekt jednego dnia', unit: 'ms',
  prompt: `Sobowtór Tarasu to ${n1(Z2.wGal)} × Galeria + ${n1(Z2.wWar)} × Warsztat. W dniu po wdrożeniu Galeria ma ${f1(Z2.gal)} ms, Warsztat ${f1(Z2.war)} ms, a Taras ${f1(Z2.taras)} ms. Ile wynosi efekt tego dnia (ms)?`,
  answer: Z2_ANS, tolerance: 0.05, answerText: `${n2(Z2_ANS)} ms`,
  mistakes: [
    { value: Z2_REV, message: 'Odjęte w odwrotnej kolejności. Efekt to obserwowane minus sobowtór, a nie sobowtór minus obserwowane.' },
    { value: Z2_SWAP, message: 'Wagi są zamienione: waga większa należy do Galerii, mniejsza do Warsztatu.' },
  ],
  hints: ['Najpierw policz, ile wynosi sobowtór tego dnia.', `Policz osobno oba iloczyny sobowtóra: ${n1(Z2.wGal)} × ${f1(Z2.gal)} = ${f1(Z2_PG)} i ${n1(Z2.wWar)} × ${f1(Z2.war)} = ${f1(Z2_PW)}.`, `sobowtór = ${f1(Z2_PG)} + ${f1(Z2_PW)} = ${f1(Z2_SYNTH)} ms; efekt = obserwowane − sobowtór = ${f1(Z2.taras)} − ${f1(Z2_SYNTH)} = ${f1(Z2_ANS)} ms`],
  solution: [
    `sobowtór = ${n1(Z2.wGal)} × ${f1(Z2.gal)} + ${n1(Z2.wWar)} × ${f1(Z2.war)} = ${f1(Z2_SYNTH)} ms, bo ${n1(Z2.wGal)} × ${f1(Z2.gal)} = ${f1(Z2_PG)} i ${n1(Z2.wWar)} × ${f1(Z2.war)} = ${f1(Z2_PW)}`,
    `efekt = obserwowane − sobowtór = ${f1(Z2.taras)} − ${f1(Z2_SYNTH)} = ${f1(Z2_ANS)} ms`,
  ],
  explanation: 'Sobowtór mówi, ile Taras miałby bez zmiany tego dnia. Taras ma o tyle mniej, więc efekt jest ujemny. Średnia takich dziennych efektów z całego okresu po to efekt całej zmiany.',
  samples: { correct: n2(Z2_ANS), wrong: n2(Z2_REV) },
};

// ── 3. wybór: co znaczy największy stosunek ──
const P_MIN = 1 / UNITS;
const z3: ChoiceTask = {
  kind: 'wybor', id: '11.9-z3', title: 'Arena ma największy stosunek',
  prompt: `Placebo w przestrzeni dla ${DONOR_COUNT} dawców dało Arenie największy stosunek błędów po / przed. Co to znaczy?`,
  options: [
    { id: 'slaby', text: `Wynik jest najbardziej skrajny z ${UNITS}, czyli p = 1 / ${UNITS} ≈ ${f2(P_MIN)}. Przy tak małej liczbie dawców to słaby dowód sam w sobie.`, correct: true, why: `Do porównania staje ${UNITS} jednostek: Arena i ${DONOR_COUNT} dawców. Arena jest pierwsza, więc p = (1 + 0) / (1 + ${DONOR_COUNT}) = 1 / ${UNITS} = ${f2(P_MIN)}. Mniej przy ${DONOR_COUNT} dawcach nie wyjdzie.` },
    { id: 'p005', text: 'p < 0,05, bo Arena jest pierwsza.', correct: false, why: `Kusi, bo „największy” brzmi jak „najbardziej wyjątkowy”. Ale ${UNITS} kandydatów daje p co najmniej 1 / ${UNITS} = ${f2(P_MIN)}. Żeby p było mniejsze niż 0,05, dawców musi być co najmniej 20.` },
    { id: 'pewny', text: 'Efekt jest pewny, bo dopasowanie przed było dobre.', correct: false, why: 'Kusi, bo dobre dopasowanie przed to wymóg metody. Ale dotyczy ono przeszłości: różne mieszanki pasują przed podobnie, a po wdrożeniu dają różne efekty (pułapka 2). Porównanie z dawcami też tego nie zmienia.' },
    { id: 'arena', text: 'Trzeba wziąć Arenę jako dawcę.', correct: false, why: 'Kusi, bo Arena też jest strefą. Ale wtedy sobowtór przejmuje część jej wdrożenia: luka po wdrożeniu się zmniejsza, a efekt wychodzi zaniżony.' },
  ],
  hints: ['Policz, ile jednostek bierze udział w porównaniu.', `p = (1 + liczba dawców ze stosunkiem nie mniejszym niż Arena) / (1 + liczba dawców). Żaden z ${DONOR_COUNT} dawców nie przebił Areny.`, `p = (1 + 0) / (1 + ${DONOR_COUNT}) = 1 / ${UNITS} = ${f2(P_MIN)}`],
  explanation: `Placebo w przestrzeni daje p nie mniejsze niż 1 / ${UNITS} = ${f2(P_MIN)}, bo Arena jest jedną z ${UNITS} jednostek. Pięć stref to za mało na mocny dowód.`,
  samples: { correct: ['slaby'], wrong: ['p005'] },
};

// ── 4. znajdź błąd ──
const C = { gal: 0.5, hol: 0.3, arena: 0.2, days: 10 } as const;
const C_SUM = rnd(C.gal + C.hol + C.arena, 1);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.9-z4', title: 'Sobowtór Tunelu',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Sobowtór Tunelu z Galerii (${n1(C.gal)}), Holu (${n1(C.hol)}) i Areny (${n1(C.arena)}); okres przed trwa ${C.days} dni.`,
  segments: [
    { id: 's1', text: 'Wagi są nieujemne i sumują się do 1.', isError: false, why: `Tak: ${n1(C.gal)} + ${n1(C.hol)} + ${n1(C.arena)} = ${n1(C_SUM)}, żadna waga nie jest ujemna.` },
    { id: 's2', text: 'Arena dostała tę samą zmianę tydzień później, ale w okresie przed jeszcze jej nie miała, więc jest dobrym dawcą.', isError: true, why: `Po wdrożeniu w Arenie sobowtór przejmuje ${n1(C.arena)} jej zmiany i zaniża mierzony efekt. Dawca ma nie mieć zmiany także po wdrożeniu, nie tylko przed.` },
    { id: 's3', text: `${C.days} dni wystarczy, bo błąd dopasowania wyszedł bardzo mały.`, isError: true, why: `Przy ${C.days} dniach i trzech dawcach wiele mieszanek pasuje podobnie dobrze, a po wdrożeniu każda daje inny efekt (pułapka 2). Mały błąd przed nie jest dowodem.` },
    { id: 's4', text: 'Wagi dobrałem, patrząc tylko na okres przed.', isError: false, why: 'Tak: okresu po nie wolno oglądać przy doborze wag, bo wtedy sobowtór uczyłby się naśladować efekt.' },
  ],
  correctReasoning: `Wagi są poprawne i dobrane tylko na okresie przed. Ale Arena nie nadaje się na dawcę, bo po wdrożeniu przenosi do sobowtóra swoją zmianę, a ${C.days} dni to za mało, żeby ufać małemu błędowi dopasowania.`,
  hints: ['Zapytaj o każdego dawcę: czy coś go dotknęło po wdrożeniu?', `Ile mieszanek trzech dawców pasuje do ${C.days} dni podobnie dobrze?`, 'Błędne są dwa zdania: o Arenie jako dawcy i o wystarczającej długości okresu przed.'],
  explanation: 'Dobry sobowtór to nieujemne wagi, dobór tylko na okresie przed, dawcy bez własnej zmiany po wdrożeniu i dość długi okres przed.',
  samples: { correct: ['s2', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
