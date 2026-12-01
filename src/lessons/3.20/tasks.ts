/**
 * Lekcja 3.20 — zadania: liczbowe (typowa zmiana z różnicy logarytmów), wybór (co przechodzi przez logarytm),
 * predykcja na scenie (odchylenie po pierwiastku), dobierz metodę i manipulacja (suwak rozrzutu po buildzie).
 */
import { axisTicks } from '../../engine/scales';
import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, ChoiceTask, Demo, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  MED_AFTER, MED_BEFORE, N_COUNTS, SIG_AFTER, SIG_BEFORE, SIG_SLIDER, TASK_LN,
  change, drawCounts, drawZs, loadsOf, modelMean, prepare, sqrtSdExact,
} from './model';
import { CAM, countsScene, loadsScene } from './scene';
import { lg, pc } from './tables';

// ───────────────────────────── 1. liczbowe ─────────────────────────────

const D = TASK_LN.after - TASK_LN.before;
const D_SHOWN = Math.round(D * 1000) / 1000;
const RATIO = Math.exp(D_SHOWN);
const ANSWER = (RATIO - 1) * 100;

const lnScene = (): ReturnType<Demo<null>['view']> => {
  const x = (v: number): number => -8 + (16 * (v - 1.2)) / 0.6;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-ln', from: [-8, -1, 0], to: [8, -1, 0], ticks: axisTicks([1.2, 1.8], 6, (v) => fmtNum(v, 1)), title: 'średnia logarytmów czasu ładowania' },
    { kind: 'blocks', id: 'srednie', shape: 'box', items: [
      { key: 'przed', pos: [x(TASK_LN.before), 0, 0], size: [0.35, 1.8, 0.2], color: 'blue', tags: ['przed'] },
      { key: 'po', pos: [x(TASK_LN.after), 0, 0], size: [0.35, 1.8, 0.2], color: 'orange', tags: ['po'] },
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'przed', pos: [x(TASK_LN.before), 1.3, 0], text: `przed: ${lg(TASK_LN.before)}`, style: 'value', color: 'blue', anchor: 'bottom', tags: ['przed'] },
      { key: 'po', pos: [x(TASK_LN.after), 1.3, 0], text: `po: ${lg(TASK_LN.after)}`, style: 'value', color: 'orange', anchor: 'bottom', tags: ['po'] },
    ] },
  ];
  return { camera: CAM, actors, caption: 'Średnie logarytmów czasu ładowania przed buildem i po nim.' };
};

const z1: NumericTask = {
  kind: 'liczbowe', id: '3.20-z1', title: 'Zmiana typowego ładowania z logarytmów', unit: '%',
  prompt: `Średnia logarytmów czasu ładowania spadła z ${lg(TASK_LN.before)} do ${lg(TASK_LN.after)}. O ile procent zmieniło się typowe ładowanie? Ujemna liczba oznacza skrócenie.`,
  answer: ANSWER, tolerance: 0.3, answerText: `${fmtNum(Math.round(ANSWER), 0)}% (e do potęgi ${fmtSigned(D_SHOWN, 3)} to ${fmtFixed(RATIO, 2)})`,
  mistakes: [
    { value: D_SHOWN * 100, message: 'To sama różnica logarytmów w procentach. Zmiana procentowa to e do potęgi różnicy minus 1; sama różnica jest dobrym przybliżeniem tylko dla małych zmian.' },
    { value: (D_SHOWN / TASK_LN.before) * 100, message: 'Różnicy logarytmów nie dzieli się przez logarytm. Iloraz typowych ładowań to e do potęgi różnicy.' },
    { value: -ANSWER, message: 'Znak jest odwrócony: średnia logarytmów spadła, więc ładowanie się skróciło.' },
    { value: (Math.exp(-D_SHOWN) - 1) * 100, message: 'To zmiana w drugą stronę: liczysz „przed” względem „po”, a pytanie dotyczy zmiany od „przed” do „po”.' },
  ],
  hints: [
    'Zacznij od odjęcia średnich logarytmów. Zastanów się, co oznacza różnica logarytmów dwóch wartości.',
    `Różnica wynosi ${fmtSigned(D_SHOWN, 3)} i jest logarytmem ilorazu wartości typowych. Żeby wrócić do ilorazu, podnieś e do potęgi tej różnicy.`,
    `e do potęgi ${fmtSigned(D_SHOWN, 3)} = ${fmtFixed(RATIO, 2)}, więc ${fmtFixed(RATIO, 2)} − 1 = ${fmtFixed(RATIO - 1, 2)}, czyli ${fmtNum(Math.round(ANSWER), 0)}%.`,
  ],
  solution: [
    `różnica logarytmów = ${lg(TASK_LN.after)} − ${lg(TASK_LN.before)} = ${fmtSigned(D_SHOWN, 3)}`,
    `iloraz typowych ładowań = e do potęgi różnicy = e do potęgi ${fmtSigned(D_SHOWN, 3)} = ${fmtFixed(RATIO, 2)}`,
    `zmiana = iloraz − 1 = ${fmtFixed(RATIO, 2)} − 1 = ${fmtFixed(RATIO - 1, 2)}, czyli ${fmtNum(Math.round(ANSWER), 0)}%`,
  ],
  explanation: `Różnica średnich logarytmów to logarytm ilorazu typowych wartości, więc zmianę procentową daje e do potęgi różnicy minus 1. Przy małych zmianach (jak ${pc(MED_AFTER / MED_BEFORE - 1)} w lekcji) prawie to samo co sama różnica; przy większych (jak ${pc(ANSWER / 100)} tutaj) różnica wyraźnie się od niej odchyla.`,
  demo: { params: [], init: () => null, view: lnScene },
  samples: { correct: fmtNum(Math.round(ANSWER), 0), wrong: fmtNum(Math.round(D_SHOWN * 100 * 10) / 10) },
};

// ───────────────────────────── 2. wybór ─────────────────────────────

const z2: ChoiceTask = {
  kind: 'wybor', id: '3.20-z2', title: 'Co przechodzi przez logarytm', multiple: true,
  prompt: 'Które liczby można policzyć na logarytmach ładowań i po odwróceniu (e do potęgi) dostać tę samą liczbę w sekundach, co policzoną wprost na sekundach? Zaznacz wszystkie poprawne.',
  options: [
    { id: 'mediana', text: 'mediana', correct: true, why: 'Mediana zależy tylko od kolejności wartości, a logarytm ją zachowuje: e do potęgi mediany logarytmów to mediana w sekundach.' },
    { id: 'p95', text: 'p95', correct: true, why: 'Każdy percentyl zależy tylko od kolejności, więc przechodzi przez logarytm tak samo jak mediana.' },
    { id: 'min', text: 'najmniejsza wartość', correct: true, why: 'Najmniejsza wartość to skrajny percentyl, też zależy tylko od kolejności.' },
    { id: 'srednia', text: 'średnia', correct: false, why: 'Kusi, bo e do potęgi średniej logarytmów też jest w sekundach. Ale to średnia geometryczna, mniejsza od zwykłej średniej.' },
    { id: 'odch', text: 'odchylenie standardowe', correct: false, why: 'Kusi, bo logarytm oswaja rozrzut. Ale odchylenie logarytmów mówi „ile razy”, a nie „ile sekund”, i po odwróceniu nie wraca do sekund.' },
  ],
  hints: [
    'Zastanów się, które z tych liczb zależą tylko od kolejności wartości.',
    'Logarytm nie zmienia kolejności, ale zmienia odległości między wartościami.',
    'Zależą tylko od kolejności: mediana, p95, najmniejsza wartość. Dodają odległości: średnia i odchylenie.',
  ],
  explanation: 'Przez przekształcenie rosnące przechodzą percentyle (mediana, p95, najmniejsza wartość), bo zależą od kolejności. Średnia i odchylenie dodają odległości, które logarytm zmienia. W próbie percentyl leży często między dwiema wartościami i interpolacja daje drobną różnicę, ale w całym rozkładzie reguła jest dokładna.',
  samples: { correct: ['mediana', 'p95', 'min'], wrong: ['srednia', 'odch'] },
};

// ───────────────────────────── 3. predykcja na scenie ─────────────────────────────

interface Z3 {
  counts: Float64Array[];
}
/** Odstępstwo od specyfikacji (średnia 64): krok 4 pokazuje już strefę 64 i wynik 0,50, więc zadanie przenosi regułę na średnią 400. */
export const Z3_MEAN = 400;
const Z3_AXIS = 500;
const z3Demo: Demo<Z3> = {
  params: [],
  init: (env) => ({ counts: drawCounts(env, N_COUNTS, [Z3_MEAN]) }),
  view: (s) => countsScene({ area: 'zadania', counts: s.counts, mode: 'raw', means: [Z3_MEAN], max: Z3_AXIS, caption: `Przycięcia na sesję w strefie o średniej ${fmtNum(Z3_MEAN)}. Wąs to średnia ± odchylenie z tego losowania.` }),
};
const SQRT_BIG = Math.sqrt(Z3_MEAN);
const z3: PredictTask = {
  kind: 'predykcja', id: '3.20-z3', title: 'Odchylenie po pierwiastku',
  prompt: `Strefa ze średnio ${fmtNum(Z3_MEAN)} przycięciami na sesję ma odchylenie ${fmtNum(SQRT_BIG)}. **Jakie będzie odchylenie po wzięciu pierwiastka z każdej liczby?**`,
  input: { type: 'number', min: 0, max: 25, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Pierwiastek ściska duże liczby mocniej niż małe. Zastanów się, co to robi z rozrzutem.',
    'Odchylenie po pierwiastku ≈ odchylenie przed / (2 × pierwiastek ze średniej).',
    `odchylenie po pierwiastku ≈ ${fmtNum(SQRT_BIG)} / (2 × ${fmtNum(SQRT_BIG)}) = ${fmtNum(SQRT_BIG)} / ${fmtNum(2 * SQRT_BIG)} = 0,5`,
  ],
  explanation: `Dla zliczeń z rozkładu Poissona odchylenie po wzięciu pierwiastka jest bliskie 0,5 przy każdej średniej (tu dokładnie ${fmtFixed(sqrtSdExact(Z3_MEAN), 3)}). Pierwiastek ściska duże liczby tak, że rosnący rozrzut się wyrównuje.`,
  demo: z3Demo,
  reveal: (answer, state) => {
    const counts = (state as Z3).counts[0];
    const roots = Float64Array.from(counts, Math.sqrt);
    let m = 0;
    for (const v of roots) m += v;
    m /= roots.length;
    let s2 = 0;
    for (const v of roots) s2 += (v - m) * (v - m);
    const truth = Math.sqrt(s2 / roots.length);
    const a = Number(answer);
    const verdict = a >= 0.4 && a <= 0.6 ? 'trafione' : (a >= 0.3 && a < 0.4) || (a > 0.6 && a <= 0.8) ? 'blisko' : 'daleko';
    const comment = Math.abs(a - SQRT_BIG) < 0.5
      ? 'To odchylenie liczb sprzed pierwiastka. Pierwiastek wyrównuje rozrzut, więc po nim odchylenie jest dużo mniejsze.'
      : Math.abs(a - Math.sqrt(SQRT_BIG)) < 0.1
        ? 'To pierwiastek z odchylenia. Pierwiastek bierzemy z każdej liczby w danych, a nie z odchylenia.'
        : verdict === 'daleko'
          ? 'Odchylenie po pierwiastku dla zliczeń jest bliskie 0,5 przy każdej średniej, bo pierwiastek ściska duże wartości.'
          : `${verdict === 'trafione' ? 'Zgadza się.' : 'Dobry kierunek.'} Dla zliczeń odchylenie po pierwiastku jest bliskie 0,5 przy każdej średniej.`;
    return { truthText: `${fmtFixed(truth, 2)} (w tym losowaniu; ze wzoru ${fmtFixed(sqrtSdExact(Z3_MEAN), 2)})`, verdict, comment };
  },
  samples: { correct: 0.5, wrong: SQRT_BIG },
};

// ───────────────────────────── 4. dobierz metodę ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode', id: '3.20-z4', title: 'Jakie przekształcenie',
  prompt: 'Dobierz do każdej sytuacji przekształcenie albo sposób postępowania.',
  options: [{ id: 'log', label: 'logarytm' }, { id: 'pierw', label: 'pierwiastek' }, { id: 'rangi', label: 'rangi' }, { id: 'bez', label: 'bez przekształcenia' }, { id: 'dwa', label: 'rozbij na dwa pytania' }],
  scenarios: [
    { id: 's1', text: 'Porównujesz typowy czas ładowania dwóch buildów.', correct: 'log', why: 'Typowy czas to mediana albo średnia geometryczna, a logarytm zamienia różnice w ilorazy, czyli odpowiada na „o ile procent”.' },
    { id: 's2', text: `Porównujesz liczbę przycięć na sesję w strefach o średnich ${fmtNum(3)} i ${fmtNum(300)}.`, correct: 'pierw', why: 'To zliczenia, których rozrzut rośnie ze średnią. Pierwiastek daje obu strefom podobny szum.' },
    { id: 's3', text: `Chcesz wiedzieć, która wersja jest zwykle szybsza, a w danych są zawieszenia po ${fmtNum(60)} s z błędów pomiaru.`, correct: 'rangi', why: 'Rangi nie zależą od tego, jak bardzo błędne wartości odstają, liczy się tylko, czy ładowanie jest dłuższe, czy krótsze.' },
    { id: 's4', text: 'Liczysz łączny czas czekania wszystkich graczy (koszt).', correct: 'bez', why: 'Koszt to suma czasów, więc potrzebna jest zwykła średnia w sekundach. Przekształcenie zmieniłoby pytanie.' },
    { id: 's5', text: 'Oceniasz czas przestoju, gdy połowa sesji nie ma go wcale.', correct: 'dwa', why: 'Zera i dodatnie czasy to dwa różne zjawiska: czy przestój wystąpił i jak długi był, gdy wystąpił. Jedno przekształcenie ich nie złączy.' },
  ],
  hints: [
    'Zapytaj, na jakie pytanie ma odpowiedzieć liczba: o ile procent, o ile sekund, jak często.',
    'Logarytm: porównanie typowych wartości. Pierwiastek: zliczenia. Rangi: odporność na wartości odstające. Bez przekształcenia: koszt.',
    'Ładowania → logarytm; zliczenia o różnych średnich → pierwiastek; zawieszenia z błędów pomiaru → rangi; łączny czas → bez; połowa zer → dwa pytania.',
  ],
  explanation: 'Przekształcenie zmienia pytanie, więc najpierw wybierz pytanie, a dopiero potem przekształcenie.',
  samples: { correct: { s1: 'log', s2: 'pierw', s3: 'rangi', s4: 'bez', s5: 'dwa' }, wrong: { s1: 'bez', s2: 'log', s3: 'pierw', s4: 'rangi', s5: 'dwa' } },
};

// ───────────────────────────── 5. manipulacja ─────────────────────────────

interface Z5 {
  sig: number;
}
const MED_RATIO = MED_AFTER / MED_BEFORE - 1;
const meanChangeFor = (sig: number): number => change(modelMean(MED_BEFORE, SIG_BEFORE), modelMean(MED_AFTER, sig));

const z5Demo: Demo<Z5> = {
  params: [{ id: 'sigmaPo', label: 'Rozrzut ładowań po buildzie (odchylenie logarytmów)', kind: 'slider', default: SIG_AFTER, min: SIG_SLIDER.min, max: SIG_SLIDER.max, step: SIG_SLIDER.step, format: (v) => fmtFixed(v, 2) }],
  init: (env) => ({ sig: Number(env.params.sigmaPo) }),
  view: (s, env) => {
    const zs = drawZs(env);
    const prep = prepare('log', loadsOf(zs.zB, MED_BEFORE, SIG_BEFORE), loadsOf(zs.zA, MED_AFTER, s.sig));
    return loadsScene({ area: 'zadania', prep, markers: ['srednia', 'mediana'], caption: 'Skala logarytmiczna: te same sesje przy wybranym rozrzucie po buildzie.' });
  },
  readouts: (s) => [
    { label: 'zmiana zwykłej średniej (ze wzoru modelu)', text: pc(meanChangeFor(s.sig)), value: meanChangeFor(s.sig), tag: 'srednia', strong: true },
    { label: 'zmiana mediany (ze wzoru modelu)', text: pc(MED_RATIO), value: MED_RATIO, tag: 'mediana' },
  ],
};
/**
 * Odstępstwo od specyfikacji (z5 nie ma w specyfikacji; wersja „średnia = mediana” miała odpowiedź w kroku 3):
 * najmniejszy rozrzut po buildzie, przy którym średnia rośnie, choć mediana spada. Python: 0,50 → −0,6%, 0,55 → +2,0%.
 */
const z5Index = (sig: number): number => Math.round((sig - SIG_SLIDER.min) / SIG_SLIDER.step);
const z5Sig = (k: number): number => Math.round((SIG_SLIDER.min + k * SIG_SLIDER.step) * 100) / 100;
export const Z5_BEST = (() => {
  for (let k = 0; z5Sig(k) <= SIG_SLIDER.max + 1e-9; k++) if (meanChangeFor(z5Sig(k)) > 0) return z5Sig(k);
  return SIG_SLIDER.max;
})();
/** Próg bez siatki: rozrzut po × rozrzut po > rozrzut przed × rozrzut przed + 2 × (−ln(mediana po / mediana przed)). */
const Z5_LNR = Math.round(-Math.log(MED_AFTER / MED_BEFORE) * 1e4) / 1e4; // pokazane 0,0513: z niego liczymy próg
const Z5_SQ = SIG_BEFORE * SIG_BEFORE + 2 * Z5_LNR;
const z5: ManipulationTask = {
  kind: 'manipulacja', id: '3.20-z5', title: 'Średnia rośnie, mediana spada',
  prompt: `Ustaw **najmniejszy** rozrzut po buildzie, przy którym zwykła średnia ładowania rośnie, choć mediana spada o ${fmtNum(-MED_RATIO * 100, 0)}%.`,
  hints: [
    'średnia = mediana × e do potęgi (rozrzut × rozrzut / 2)',
    `Średnia rośnie, gdy ${fmtNum(MED_AFTER / MED_BEFORE, 2)} × e do potęgi ((rozrzut po × rozrzut po − ${fmtNum(SIG_BEFORE * SIG_BEFORE, 2)}) / 2) > 1.`,
    `rozrzut po × rozrzut po > ${fmtNum(SIG_BEFORE * SIG_BEFORE, 2)} + 2 × ${fmtFixed(Z5_LNR, 4)} = ${fmtFixed(Z5_SQ, 3)}, czyli rozrzut po > ${fmtFixed(Math.sqrt(Z5_SQ), 2)} → najbliższe ustawienie ${fmtFixed(Z5_BEST, 2)}.`,
  ],
  explanation: `Średnia to mediana razy e do potęgi (rozrzut × rozrzut / 2). Mediana spada o ${fmtNum(-MED_RATIO * 100, 0)}%, więc średnia rośnie dopiero wtedy, gdy większy rozrzut podniesie ten mnożnik o więcej niż ${fmtNum(-MED_RATIO * 100, 0)}%: od ${fmtFixed(Z5_BEST, 2)} na suwaku (zmiana średniej ${pc(meanChangeFor(Z5_BEST))}; przy ${fmtFixed(z5Sig(z5Index(Z5_BEST) - 1), 2)} jest ${pc(meanChangeFor(z5Sig(z5Index(Z5_BEST) - 1)))}).`,
  demo: z5Demo,
  check: (state) => {
    const s = state as Z5;
    const d = meanChangeFor(s.sig);
    const grows = d > 0;
    const ok = grows && z5Index(s.sig) === z5Index(Z5_BEST);
    const verdict = !grows ? 'Średnia jeszcze nie rośnie.' : ok ? 'Średnia rośnie i to najmniejszy taki rozrzut.' : 'Spełnione, ale da się mniejszym rozrzutem.';
    return { ok, status: `Średnia: ${pc(d)}, mediana: ${pc(MED_RATIO)}. ${verdict}` };
  },
  samples: { correct: { sigmaPo: Z5_BEST }, wrong: { sigmaPo: SIG_AFTER } },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
