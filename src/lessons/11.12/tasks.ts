import { fmtFixed, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { FPS_BEFORE, SHARES_BEFORE, decompose, meanAfter, meanBefore, verdictNear, type Parts, type Table } from './model';
import { compactScene, domainOf, f2, fpsG } from './scene';

const n = (x: number): string => fmtNum(x, 2);
const avg = (a: number, b: number): number => (a + b) / 2;

// ───────────── zadanie 1: studium — Taras po buildzie 1.8 ─────────────
export const TARAS: Table = [
  { name: 'słaby', pB: 0.3, pA: 0.4, fB: 35, fA: 33 },
  { name: 'mocny', pB: 0.7, pA: 0.6, fB: 60, fA: 60 },
];
export const PT = decompose(TARAS);
const [ts, tm] = TARAS;
const compB = decompose(TARAS, 'sklad').compSum, compA = decompose(TARAS, 'wewnatrz').compSum;
const withinB = decompose(TARAS, 'wewnatrz').withinSum, withinA = decompose(TARAS, 'sklad').withinSum;
const dPs = ts.pA - ts.pB, dPm = tm.pA - tm.pB;

const z1a: NumericTask = {
  kind: 'liczbowe', id: '11.12-z1-a', title: 'Zmiana średniego FPS', unit: 'FPS',
  prompt: '**Ile wynosi zmiana średniego FPS w Tarasie** (po − przed)?',
  answer: PT.total, tolerance: 0.01, answerText: `${f2(PT.total)} FPS`,
  mistakes: [
    { value: -PT.total, message: 'Znak odwrotny: zmiana to średnia po minus średnia przed, a FPS spadł.' },
    { value: ts.fA - ts.fB, message: 'To zmiana FPS samego słabego sprzętu. Pytanie dotyczy średniej całości, w której liczą się też udziały.' },
  ],
  hints: [
    'Policz średni FPS przed i po jako sumę „udział × FPS” po grupach.',
    `Przed: ${n(ts.pB)} × ${n(ts.fB)} + ${n(tm.pB)} × ${n(tm.fB)} = ${n(PT.mB)}. Teraz tak samo „po”.`,
    `po = ${n(ts.pA)} × ${n(ts.fA)} + ${n(tm.pA)} × ${n(tm.fA)} = ${n(PT.mA)}; zmiana = ${n(PT.mA)} − ${n(PT.mB)} = ${n(PT.total)} FPS`,
  ],
  solution: [
    `średnia przed = ${n(ts.pB)} × ${n(ts.fB)} + ${n(tm.pB)} × ${n(tm.fB)} = ${n(PT.mB)}`,
    `średnia po = ${n(ts.pA)} × ${n(ts.fA)} + ${n(tm.pA)} × ${n(tm.fA)} = ${n(PT.mA)}`,
    `zmiana = ${n(PT.mA)} − ${n(PT.mB)} = ${n(PT.total)} FPS`,
  ],
  explanation: 'Średni FPS całości to średnia ważona FPS grup, a wagami są udziały w czasie gry.',
  samples: { correct: n(PT.total), wrong: n(-PT.total) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '11.12-z1-b', title: 'Część skład', unit: 'FPS',
  prompt: '**Ile wynosi część skład** (Kitagawa)?',
  answer: PT.compSum, tolerance: 0.01, answerText: `${f2(PT.compSum)} FPS`,
  mistakes: [
    { value: compB, message: 'Zmianę udziału pomnożono przez FPS przed, a nie przez przeciętny FPS grupy z obu okresów — to część skład z kolejności „skład najpierw”.' },
    { value: compA, message: 'Zmianę udziału pomnożono przez FPS po, a nie przez przeciętny FPS grupy z obu okresów.' },
    { value: PT.comp[0], message: 'To tylko składnik słabego sprzętu. Udział mocnego spadł o tyle samo i też wchodzi do sumy.' },
  ],
  hints: [
    'Część skład: zmiana udziału każdej grupy razy przeciętny FPS tej grupy z obu okresów, potem suma.',
    `Słaby: ${n(dPs)} × (${n(ts.fB)} + ${n(ts.fA)}) / 2 = ${n(PT.comp[0])}. Policz mocny i dodaj.`,
    `słaby ${n(dPs)} × ${n(avg(ts.fB, ts.fA))} = ${n(PT.comp[0])}; mocny ${n(dPm)} × ${n(avg(tm.fB, tm.fA))} = ${n(PT.comp[1])}; razem ${n(PT.comp[0])} − ${n(Math.abs(PT.comp[1]))} = ${n(PT.compSum)} FPS`,
  ],
  solution: [
    'część skład = suma (zmiana udziału × (FPS przed + FPS po) / 2)',
    `słaby: ${n(dPs)} × ${n(avg(ts.fB, ts.fA))} = ${n(PT.comp[0])}; mocny: ${n(dPm)} × ${n(avg(tm.fB, tm.fA))} = ${n(PT.comp[1])}`,
    `część skład = ${n(PT.comp[0])} − ${n(Math.abs(PT.comp[1]))} = ${n(PT.compSum)} FPS`,
  ],
  explanation: 'Więcej czasu na słabym sprzęcie i mniej na mocnym ciągnie średnią w dół, choć mocny nie zwolnił ani o klatkę.',
  samples: { correct: n(PT.compSum), wrong: n(compB) },
};
const z1c: NumericTask = {
  kind: 'liczbowe', id: '11.12-z1-c', title: 'Część wewnątrz', unit: 'FPS',
  prompt: '**A ile wynosi część wewnątrz grup?**',
  answer: PT.withinSum, tolerance: 0.01, answerText: `${f2(PT.withinSum)} FPS`,
  mistakes: [
    { value: withinB, message: 'Zmianę FPS pomnożono przez udział przed, a nie przez przeciętny udział z obu okresów.' },
    { value: withinA, message: 'Zmianę FPS pomnożono przez udział po, a nie przez przeciętny udział z obu okresów.' },
    { value: PT.total, message: 'To cała zmiana średniej. Część wewnątrz to tylko jej kawałek wynikający ze zmian FPS w grupach.' },
  ],
  hints: [
    'FPS zmienił się tylko w jednej grupie.',
    `Przeciętny udział słabego sprzętu: (${n(ts.pB)} + ${n(ts.pA)}) / 2 = ${n(avg(ts.pB, ts.pA))}.`,
    `${n(ts.fA - ts.fB)} × ${n(avg(ts.pB, ts.pA))} = ${n(PT.within[0])} (mocny: 0); sprawdzian: ${n(PT.compSum)} − ${n(Math.abs(PT.withinSum))} = ${n(PT.total)}`,
  ],
  solution: [
    'część wewnątrz = suma (zmiana FPS × (udział przed + udział po) / 2)',
    `słaby: ${n(ts.fA - ts.fB)} × ${n(avg(ts.pB, ts.pA))} = ${n(PT.within[0])}; mocny: 0 × ${n(avg(tm.pB, tm.pA))} = 0`,
    `sprawdzian: część skład + część wewnątrz = ${n(PT.compSum)} − ${n(Math.abs(PT.withinSum))} = ${n(PT.total)} FPS, czyli cała zmiana`,
  ],
  explanation: 'Dwie części Kitagawy zawsze sumują się dokładnie do całej zmiany — to dobry sprawdzian rachunku.',
  samples: { correct: n(PT.withinSum), wrong: n(withinB) },
};
const z1d: ChoiceTask = {
  kind: 'wybor', id: '11.12-z1-d', title: 'Co wolno napisać w raporcie',
  prompt: `Czy wolno napisać: **„build 1.8 odpowiada za ${n(Math.abs(PT.withinSum))} FPS spadku”**?`,
  options: [
    { id: 'a', text: 'Tylko jeśli zmiana składu nie jest skutkiem buildu — trzeba sprawdzić, skąd przybyło czasu gry na słabym sprzęcie.', correct: true, why: 'Rozkład dzieli zmianę na części, ale nie mówi, co je spowodowało. Jeśli build sam zmienił skład, część skład też jest jego skutkiem.' },
    { id: 'b', text: 'Tak, to wynika z rachunku.', correct: false, why: 'Kusi, bo liczba wyszła z porządnego wzoru. Ale rozkład to księgowość, nie przyczynowość: o tym, czy zmiana składu ma związek z buildem, rachunek milczy.' },
    { id: 'c', text: 'Nie, za cały spadek odpowiada build.', correct: false, why: 'Kusi, bo spadek przyszedł razem z buildem. Ale nic w danych nie wskazuje, że to build zmienił skład — mogła to zrobić kampania albo pora roku.' },
  ],
  hints: ['Pomyśl, co rozkład mówi o przyczynach.', 'Część skład może być skutkiem buildu albo czegoś innego.', 'Poprawna odpowiedź uzależnia zdanie od tego, skąd wzięła się zmiana składu.'],
  explanation: 'Rozkład mówi „ile przez zmianę udziałów”, a nie „ile nie przez build”. O przyczynie zmiany składu decyduje to, co wiemy o świecie (diagram przyczynowy z lekcji 11.5).',
  samples: { correct: ['a'], wrong: ['b'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '11.12-z1', title: 'Rozłóż spadek średniego FPS',
  intro: `Taras po buildzie 1.8. Słaby sprzęt: udział czasu gry ${fmtPct(ts.pB)} → ${fmtPct(ts.pA)}, FPS ${n(ts.fB)} → ${n(ts.fA)}. Mocny: ${fmtPct(tm.pB)} → ${fmtPct(tm.pA)}, FPS ${n(tm.fB)} → ${n(tm.fA)}.`,
  prompt: 'Rozłóż zmianę średniego FPS w Tarasie na część skład i część wewnątrz grup, a potem zdecyduj, co wolno napisać w raporcie.',
  hints: ['Zacznij od średniej przed i po.', 'Część skład i część wewnątrz liczysz z przeciętnych wartości z obu okresów.', 'Obie części muszą dać razem całą zmianę.'],
  explanation: `Zmiana ${f2(PT.total)} FPS = część skład ${f2(PT.compSum)} + część wewnątrz ${f2(PT.withinSum)}.`,
  stages: [z1a, z1b, z1c, z1d],
};

// ───────────── zadanie 2: predykcja — sam skład w piaskownicy ─────────────
export const Z2: Table = [
  { name: 'słaby', pB: SHARES_BEFORE[0], pA: 0.45, fB: FPS_BEFORE[0], fA: FPS_BEFORE[0] },
  { name: 'średni', pB: SHARES_BEFORE[1], pA: SHARES_BEFORE[1], fB: FPS_BEFORE[1], fA: FPS_BEFORE[1] },
  { name: 'mocny', pB: SHARES_BEFORE[2], pA: 0.1, fB: FPS_BEFORE[2], fA: FPS_BEFORE[2] },
];
export const PZ2: Parts = decompose(Z2);
const z2Demo: Demo<{ p: Parts }> = {
  params: [],
  init: () => ({ p: PZ2 }),
  view: (d) => compactScene(Z2, { parts: d.p, mode: 'ends', domain: domainOf([d.p]) }, 'FPS w klasach bez zmian, skład czasu gry mocno przesunięty. Części czekają na Twoją odpowiedź.'),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '11.12-z2', title: 'Same udziały',
  prompt: `FPS w każdej klasie bez zmian (słaby ${fmtNum(Z2[0].fB)}, średni ${fmtNum(Z2[1].fB)}, mocny ${fmtNum(Z2[2].fB)}). Udział mocnego sprzętu spada z ${fmtPct(Z2[2].pB)} do ${fmtPct(Z2[2].pA)}, słabego rośnie z ${fmtPct(Z2[0].pB)} do ${fmtPct(Z2[0].pA)} **Ile wyniesie część wewnątrz grup?**`,
  input: { type: 'number', min: -5, max: 5, step: 0.05, unit: 'FPS', format: (v) => `${f2(v)} FPS` },
  hints: [
    'Część wewnątrz zależy od tego, jak zmienił się FPS w każdej klasie.',
    'Treść podaje wprost, o ile zmienił się FPS w każdej klasie. Ile to jest?',
    'Zmiana FPS wynosi 0 w każdej klasie, więc każdy składnik części wewnątrz to 0 × przeciętny udział = 0. Całą zmianę robi skład.',
  ],
  explanation: 'Część wewnątrz mnoży zmiany FPS w grupach. Gdy żadna grupa nie zmieniła FPS, część wewnątrz jest zerem, nawet jeśli średnia mocno spadła.',
  demo: z2Demo,
  reveal: (answer, state) => {
    const p = (state as { p: Parts }).p, g = Number(answer), verdict = verdictNear(g, p.withinSum, [p.total], 0.05, 0.5);
    const how = `${fmtFixed(Z2[0].pA - Z2[0].pB, 2)} × ${fpsG(Z2[0].fB)} − ${fmtFixed(Z2[2].pB - Z2[2].pA, 2)} × ${fpsG(Z2[2].fB)} = ${f2(p.compSum)}`;
    return {
      truthText: `${f2(p.withinSum)} FPS`, verdict,
      comment: verdict === 'trafione'
        ? `Tak. FPS w żadnej klasie się nie zmienił, więc cała zmiana to część skład: ${how}.`
        : `Średnia spadła o ${f2(Math.abs(p.total))} FPS, ale nie dlatego, że spadło wszędzie: FPS w każdej klasie stoi w miejscu. Cała zmiana to część skład: ${how}.`,
    };
  },
  samples: { correct: 0, wrong: PZ2.total },
};

// ───────────── zadanie 3: Hol, czas sesji ─────────────
export const HOL: Table = [
  { name: 'nowi', pB: 0.2, pA: 0.3, fB: 8, fA: 8 },
  { name: 'weterani', pB: 0.8, pA: 0.7, fB: 16, fA: 15 },
];
export const PH = decompose(HOL);
const [hn, hw] = HOL;
const z3: NumericTask = {
  kind: 'liczbowe', id: '11.12-z3', title: 'Czas sesji w Holu', unit: 'min',
  prompt: `Hol: nowi gracze to ${fmtPct(hn.pB)} → ${fmtPct(hn.pA)} sesji, średni czas sesji nowych ${n(hn.fB)} min (bez zmian), weteranów ${n(hw.fB)} → ${n(hw.fA)} min, udział weteranów ${fmtPct(hw.pB)} → ${fmtPct(hw.pA)}. **Ile wynosi część wewnątrz grup zmiany średniego czasu sesji (w minutach)?**`,
  answer: PH.withinSum, tolerance: 0.01, answerText: `${f2(PH.withinSum)} min`,
  mistakes: [
    { value: decompose(HOL, 'wewnatrz').withinSum, message: 'Zmianę czasu weteranów pomnożono przez ich udział przed, a nie przez przeciętny udział z obu okresów.' },
    { value: decompose(HOL, 'sklad').withinSum, message: 'Zmianę czasu weteranów pomnożono przez ich udział po, a nie przez przeciętny udział z obu okresów.' },
    { value: PH.total, message: 'To cała zmiana średniej. Część wewnątrz to tylko kawałek wynikający ze zmiany czasu sesji weteranów.' },
  ],
  hints: [
    'Zmienia się tylko średni czas sesji weteranów.',
    `Przeciętny udział weteranów to (${n(hw.pB)} + ${n(hw.pA)}) / 2 = ${n(avg(hw.pB, hw.pA))}.`,
    `${n(hw.fA - hw.fB)} × ${n(avg(hw.pB, hw.pA))} = ${n(PH.within[1])} min (nowi: 0 × ${n(avg(hn.pB, hn.pA))} = 0)`,
  ],
  solution: [
    'część wewnątrz = suma (zmiana średniej grupy × (udział przed + udział po) / 2)',
    `weterani: (${n(hw.fA)} − ${n(hw.fB)}) × (${n(hw.pB)} + ${n(hw.pA)}) / 2 = ${n(PH.within[1])} min; nowi: 0`,
    `sprawdzian: przed ${n(hn.pB)} × ${n(hn.fB)} + ${n(hw.pB)} × ${n(hw.fB)} = ${n(meanBefore(HOL))}, po ${n(hn.pA)} × ${n(hn.fA)} + ${n(hw.pA)} × ${n(hw.fA)} = ${n(meanAfter(HOL))}; zmiana ${n(PH.total)} = część skład ${n(PH.compSum)} + część wewnątrz ${n(PH.withinSum)}`,
  ],
  explanation: `Połowa spadku to więcej krótkich sesji nowych graczy (część skład ${f2(PH.compSum)} min), połowa — krótsze sesje weteranów. Ten sam rachunek działa dla każdej średniej, nie tylko dla FPS.`,
  samples: { correct: n(PH.withinSum), wrong: n(PH.total) },
};

// ───────────── zadanie 4: znajdź błąd ─────────────
export const Z4 = { total: 0.8, comp: 0.6, within: 0.2 } as const;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.12-z4', title: 'Raport o czasie klatki',
  context: `Raport: średni czas klatki w Stacji wzrósł o ${n(Z4.total)} ms po buildzie 1.9; rozkład według strefy: część skład +${n(Z4.comp)} ms, część wewnątrz +${n(Z4.within)} ms.`,
  prompt: 'Który fragment wniosku jest błędny?',
  segments: [
    { id: 's1', text: `Części sumują się do ${n(Z4.total)} ms, rachunek się zgadza.`, isError: false, why: `${n(Z4.comp)} + ${n(Z4.within)} = ${n(Z4.total)} — rozkład Kitagawy zawsze sumuje się do całej zmiany.` },
    { id: 's2', text: 'Skład zmienił się, bo gracze przenieśli się do Areny, gdzie klatka jest dłuższa.', isError: false, why: 'To opis, skąd wzięła się część skład: więcej czasu w strefie z dłuższą klatką.' },
    { id: 's3', text: `Więc build pogorszył klatkę tylko o ${n(Z4.within)} ms.`, isError: true, why: 'Jeśli przenosiny do Areny wywołał build (na przykład nowe wyzwanie w Arenie w tym buildzie), część skład też jest skutkiem buildu. Rozkład nie mówi, co spowodowało zmianę składu.' },
    { id: 's4', text: 'Gdybyśmy podzielili też na sprzęt, część wewnątrz mogłaby się jeszcze zmienić.', isError: false, why: 'Prawda: podział zależy od wybranych grup. Drobniejsze grupy mogą przesunąć część zmiany między częścią wewnątrz a częścią skład, w którąkolwiek stronę.' },
  ],
  correctReasoning: `Części się sumują, a przenosiny do Areny tłumaczą część skład. Ale ile odpowiada build, zależy od tego, czy to build przeniósł graczy: jeśli tak, odpowiada za więcej niż ${n(Z4.within)} ms — do całych ${n(Z4.total)} ms. Wniosek trzeba uzależnić od przyczyny zmiany składu.`,
  hints: ['Zapytaj, skąd wzięła się zmiana składu.', 'Czy rozkład mówi cokolwiek o przyczynach zmiany udziałów?', 'Poprawka: „część wewnątrz wynosi tyle i tyle; jeśli przenosiny do Areny wywołał build, jego skutkiem jest też część skład”.'],
  explanation: 'Rozkład to księgowość: dzieli zmianę na części, ale nie przypisuje im przyczyn.',
  samples: { correct: ['s3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
