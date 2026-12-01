/** Lekcja 13.S4 — zadania: studium (nagrody dzienne na VR, D1), dojrzali gracze, „wrócił do dziś” przy eksporcie z dnia 14, dobór metody, notatka z błędami. */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { D7_BASE, DEFAULT_CONFIG, EXPORT_DAY, HOLIDAY, HORIZON, TUTORIAL, WEEKLY, Z95, expectedToday, factsOf, range, trueD7 } from './model';
import { CAM_SMALL, CURVES_SMALL, curveActors, pct1, scene } from './scene';

const PP = 'punktu procentowego';
const n2 = (v: number): string => fmtNum(v, 2);
const pp = (n: number): string => fmtCount(n, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych');

// ───────────── 1. studium: nagrody dzienne na VR ─────────────
export const CS = { vrB: 40, vrA: 47, pcB: 45, pcA: 48, nVr: 4000, nPc: 8000 } as const;
export const CS_DID = (CS.vrA - CS.vrB) - (CS.pcA - CS.pcB);
const cellVar = (p: number, n: number): number => ((p / 100) * (1 - p / 100)) / n;
export const CS_SE = Math.sqrt(cellVar(CS.vrB, CS.nVr) + cellVar(CS.vrA, CS.nVr) + cellVar(CS.pcB, CS.nPc) + cellVar(CS.pcA, CS.nPc));
export const CS_HALF = Z95 * 100 * CS_SE;
const p2 = (p: number): string => fmtNum(p / 100, 2);
const s1: NumericTask = {
  kind: 'liczbowe', id: '13.S4-z1-e1', title: 'Efekt nagród', unit: 'punktu procentowego',
  prompt: 'Ile wynosi efekt nagród dziennych z różnicy w różnicach (w punktach procentowych D1)?',
  answer: CS_DID, tolerance: 0.05, answerText: `${fmtFixed(CS_DID, 1)} ${PP}`,
  mistakes: [
    { value: CS.vrA - CS.vrB, message: 'To sama zmiana na VR. Zawiera też to, co działo się „i tak” — trzeba odjąć zmianę na PC.' },
    { value: (CS.vrA - CS.vrB) + (CS.pcA - CS.pcB), message: 'Zmiany zostały dodane. Różnica w różnicach odejmuje zmianę platformy bez nagród.' },
  ],
  hints: ['Nagrody dostał tylko VR, więc PC pokazuje, co działo się bez nich.', `Zmiana na VR: ${fmtInt(CS.vrA)} − ${fmtInt(CS.vrB)} = ${fmtInt(CS.vrA - CS.vrB)}; zmiana na PC: ${fmtInt(CS.pcA)} − ${fmtInt(CS.pcB)} = ${fmtInt(CS.pcA - CS.pcB)}.`,
    `efekt = (${fmtInt(CS.vrA)} − ${fmtInt(CS.vrB)}) − (${fmtInt(CS.pcA)} − ${fmtInt(CS.pcB)}) = ${fmtInt(CS.vrA - CS.vrB)} − ${fmtInt(CS.pcA - CS.pcB)} = ${pp(CS_DID)}`],
  solution: [`efekt = (zmiana na VR) − (zmiana na PC) = ${fmtInt(CS.vrA - CS.vrB)} − ${fmtInt(CS.pcA - CS.pcB)} = ${fmtFixed(CS_DID, 1)} ${PP}`],
  explanation: `Platforma z nagrodami zyskała ${pp(CS.vrA - CS.vrB)}, ale PC bez nagród też zyskał ${fmtInt(CS.pcA - CS.pcB)}. Nagrodom zostaje różnica: ${fmtFixed(CS_DID, 1)} ${PP}.`,
  samples: { correct: fmtNum(CS_DID), wrong: fmtNum(CS.vrA - CS.vrB) },
};
const terms = [[CS.vrB, CS.nVr], [CS.vrA, CS.nVr], [CS.pcB, CS.nPc], [CS.pcA, CS.nPc]].map(([p, n]) => `${p2(p)} × ${p2(100 - p)} / ${fmtInt(n)}`).join(' + ');
const s2: NumericTask = {
  kind: 'liczbowe', id: '13.S4-z1-e2', title: 'Połowa przedziału 95%', unit: 'punktu procentowego',
  prompt: 'Ile wynosi połowa przedziału 95% dla tego efektu (w punktach procentowych)? Gracze są niezależni.',
  answer: CS_HALF, tolerance: 0.03, answerText: `${n2(CS_HALF)} ${PP}`,
  mistakes: [{ value: 100 * CS_SE, tolerance: 0.03, message: `To sam błąd. Połowa przedziału 95% to ${fmtNum(Z95)} błędu.` }],
  hints: ['Błąd różnicy w różnicach składa się z czterech komórek: dwóch platform przed i po.', 'Każda komórka dokłada odsetek × (1 − odsetek) / liczba graczy; pierwiastek z sumy to błąd.',
    `błąd = √(${terms}) = ${fmtFixed(CS_SE, 5)}; połowa przedziału = ${fmtNum(Z95)} × ${fmtFixed(100 * CS_SE, 3)} = ${n2(CS_HALF)}`],
  solution: [`błąd = √(suma po czterech komórkach: odsetek × (1 − odsetek) / liczba) = √(${terms}) = ${fmtFixed(CS_SE, 5)}`, `połowa przedziału = ${fmtNum(Z95)} × ${fmtFixed(100 * CS_SE, 3)} = ${n2(CS_HALF)} ${PP}`],
  explanation: `Przedział 95%: od ${n2(CS_DID - CS_HALF)} do ${n2(CS_DID + CS_HALF)} ${PP} — w całości powyżej zera.`,
  samples: { correct: n2(CS_HALF), wrong: fmtFixed(100 * CS_SE, 2) },
};
const s3: ChoiceTask = {
  kind: 'wybor', id: '13.S4-z1-e3', title: 'Co sprawdzić przed uwierzeniem',
  prompt: `Co sprawdzić, zanim uwierzysz w ${pp(CS_DID)}?`,
  options: [
    { id: 'trend', text: 'czy w tygodniach przed różnica VR − PC w D1 była stała', correct: true, why: 'Różnica w różnicach zakłada, że bez nagród obie platformy zmieniłyby się tak samo. Stała różnica przed wdrożeniem temu nie przeczy.' },
    { id: 'poziom', text: 'czy VR i PC mają podobny poziom D1', correct: false, why: 'Kusi, bo porównanie podobnych grup wydaje się uczciwsze. Ale poziomy nie muszą być równe — liczą się równoległe zmiany.' },
    { id: 'p', text: 'czy p < 0,05', correct: false, why: 'Kusi, bo to zwykły pierwszy odruch. Ale przedział już to mówi, a mała wartość p nie broni przed feriami czy zmianą składu.' },
    { id: 'podoba', text: 'czy nagrody się graczom podobają', correct: false, why: 'Kusi, bo to ważne dla projektu. Ale nie rozstrzyga, ile retencji dały nagrody.' },
  ],
  hints: ['Co musi być prawdą, żeby PC dobrze udawał „VR bez nagród”?', 'Chodzi o zmiany w czasie, nie o poziomy.', 'Sprawdza się to na tygodniach przed: różnica VR − PC powinna stać w miejscu.'],
  explanation: 'Sprawdzamy założenie równoległych trendów: w tygodniach przed różnica VR − PC w D1 powinna być stała.',
  samples: { correct: ['trend'], wrong: ['poziom'] },
};
const s4: ChoiceTask = {
  kind: 'wybor', id: '13.S4-z1-e4', title: 'Kogo wykluczyć z D1',
  prompt: 'Eksport jest dziś rano. Których graczy wykluczyć z D1?',
  options: [
    { id: 'mlodzi', text: 'tych, których pierwsza sesja była wczoraj lub dziś — nie mieli jeszcze pełnego dnia na powrót', correct: true, why: 'D1 wymaga jednego pełnego dnia obserwacji. Gracze z wczoraj i dziś mogą jeszcze wrócić.' },
    { id: 'nikogo', text: 'nikogo — im więcej, tym lepiej', correct: false, why: 'Kusi, bo więcej graczy to węższy przedział. Ale gracze bez pełnego dnia obserwacji zaniżą D1 — to cenzurowanie.' },
    { id: 'niewracajacy', text: 'graczy, którzy nie wrócili', correct: false, why: 'Kusi, bo „nic o nich nie wiemy”. Ale to wycina wynik: D1 wyszłoby 100%.' },
    { id: 'tydzien', text: 'wszystkich z ostatniego tygodnia', correct: false, why: 'Kusi, bo to bezpieczne. Ale zbyt dużo: D1 wymaga tylko jednego dnia obserwacji, a odrzucamy dobre dane.' },
  ],
  hints: ['Ile dni obserwacji wymaga D1?', 'Gracz jest dojrzały do D1, gdy od pierwszej sesji minął pełny dzień.', 'Wykluczamy tylko tych, którzy nie mieli pełnego dnia: pierwsza sesja wczoraj albo dziś.'],
  explanation: 'Do D1 wystarczy jeden pełny dzień obserwacji: wykluczamy tylko graczy z wczoraj i dziś.',
  samples: { correct: ['mlodzi'], wrong: ['nikogo'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '13.S4-z1', title: 'Nagrody dzienne na VR',
  intro: `Nagrody dzienne weszły tylko na VR. Retencja D1 (powrót następnego dnia), kohorty z pełnym dniem obserwacji: VR ${fmtInt(CS.vrB)}% → ${fmtInt(CS.vrA)}% (po ${fmtInt(CS.nVr)} graczy), PC ${fmtInt(CS.pcB)}% → ${fmtInt(CS.pcA)}% (po ${fmtInt(CS.nPc)} graczy).`,
  prompt: 'Przeprowadź tę samą analizę co w lekcji: efekt z różnicy w różnicach, jego przedział, sprawdzian założenia i dojrzałość kohort.',
  hints: ['Platforma bez zmiany pokazuje, co działo się „i tak”.', 'Błąd: cztery komórki, każda odsetek × (1 − odsetek) / liczba.', 'Przed wnioskiem: równoległość w tygodniach przed i tylko dojrzali gracze.'],
  explanation: `Nagrody dały ok. ${pp(CS_DID)} D1 (± ${n2(CS_HALF)}), pod warunkiem równoległych trendów i liczenia tylko dojrzałych graczy.`,
  stages: [s1, s2, s3, s4],
};

// ───────────── 2. dojrzali gracze ─────────────
export const Z2_DAYS = EXPORT_DAY - HORIZON + 1;
export const Z2_ANSWER = (Z2_DAYS * WEEKLY.pc) / 7;
const z2: NumericTask = {
  kind: 'liczbowe', id: '13.S4-z2', title: 'Ilu dojrzałych graczy', unit: 'graczy',
  prompt: `Eksport w dniu ${fmtInt(EXPORT_DAY)}. Na PC nowi gracze przychodzą równo, ${fmtInt(WEEKLY.pc)} tygodniowo, w dniach 0–${fmtInt(EXPORT_DAY - 1)} po wdrożeniu. Gracz jest dojrzały do D7, jeśli od pierwszej sesji minęło co najmniej ${fmtInt(HORIZON)} dni (dzień pierwszej sesji ≤ ${fmtInt(EXPORT_DAY - HORIZON)}). Ilu dojrzałych graczy „po” można użyć?`,
  answer: Z2_ANSWER, tolerance: 1, answerText: `ok. ${fmtInt(Math.round(Z2_ANSWER))} graczy`,
  mistakes: [
    { value: (EXPORT_DAY * WEEKLY.pc) / 7, message: 'To wszyscy gracze „po”, także niedojrzali, którzy nie mieli jeszcze 7 dni na powrót.' },
    { value: 3 * WEEKLY.pc, message: `To tylko pełne tygodnie — dobra praktyka, ale pytanie było o regułę „co najmniej ${fmtInt(HORIZON)} dni”, która dopuszcza też dzień ${fmtInt(EXPORT_DAY - HORIZON)}.` },
  ],
  hints: ['Policz, ile dni pierwszej sesji spełnia warunek.', `Dni od 0 do ${fmtInt(EXPORT_DAY - HORIZON)} to ${fmtInt(Z2_DAYS)} dni.`, `${fmtInt(Z2_DAYS)} × ${fmtInt(WEEKLY.pc)} / 7 = ${fmtNum(Z2_ANSWER, 1)}, czyli ok. ${fmtInt(Math.round(Z2_ANSWER))} graczy`],
  solution: [`graczy dziennie = ${fmtInt(WEEKLY.pc)} / 7 = ${fmtNum(WEEKLY.pc / 7, 1)}`, `dojrzali = ${fmtInt(Z2_DAYS)} × ${fmtInt(WEEKLY.pc)} / 7 = ${fmtNum(Z2_ANSWER, 1)} ≈ ${fmtInt(Math.round(Z2_ANSWER))}`],
  explanation: `Dojrzałych jest ${fmtInt(Z2_DAYS)} dni z ${fmtInt(EXPORT_DAY)}, czyli ok. ${fmtInt(Math.round(Z2_ANSWER))} graczy. Lekcja bierze tylko pełne tygodnie (${fmtInt(3 * WEEKLY.pc)}), żeby każda tygodniowa kohorta była cała.`,
  samples: { correct: fmtInt(Math.round(Z2_ANSWER)), wrong: fmtInt(EXPORT_DAY * WEEKLY.pc / 7) },
};

// ───────────── 3. predykcja: eksport z dnia 14 ─────────────
export const Z3_EXPORT = 14;
const D7_AFTER = trueD7('pc', true, DEFAULT_CONFIG);
export const Z3_TRUTH = expectedToday(D7_AFTER, range(1, Z3_EXPORT));
export const Z3_AT28 = expectedToday(D7_AFTER, range(1, EXPORT_DAY));
export function z3Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - Z3_TRUTH);
  if (Math.abs(g - D7_AFTER) < d || Math.abs(g - Z3_AT28) < d) return 'daleko';
  if (d <= 1.5) return 'trafione';
  return d <= 4 ? 'blisko' : 'daleko';
}
const z3Config = { ...DEFAULT_CONFIG, exportDay: Z3_EXPORT };
const z3Demo: Demo<{ seed: number }> = {
  params: [],
  init: (env) => ({ seed: env.seed }),
  view: (_s, env) => scene(curveActors(factsOf(z3Config, env), null, CURVES_SMALL),
    `Eksport z dnia ${fmtInt(Z3_EXPORT)}: krzywe powrotów kohort PC przed i po, paski — wiek kohort w dniu eksportu.`, CAM_SMALL),
};
const z3: PredictTask = {
  kind: 'predykcja', id: '13.S4-z3', title: '„Wrócił do dziś” przy eksporcie z dnia 14',
  prompt: `Piaskownica: dzień eksportu ${fmtInt(Z3_EXPORT)}, reszta domyślna. Prawdziwe D7 nowych graczy PC po wdrożeniu to ${fmtInt(D7_AFTER)}%. **Ile pokaże „wrócił do dziś” dla nowych graczy PC po wdrożeniu (w %)?**`,
  input: { type: 'number', min: 0, max: 50, step: 0.5, unit: '%' },
  hints: ['Kohorty „po” mają w dniu eksportu od 1 do 14 dni.', 'Każda kohorta wnosi tyle, ile jej graczy zdążyło wrócić do jej wieku; młode kohorty mało.', `Średnia z ${fmtNum(1.4 * D7_AFTER / 100, 3)} × (1 − e^(−wiek / 5,59)) po wiekach 1…14 (e ≈ 2,718 — stała, z której liczy się zanik) daje ok. ${fmtFixed(Z3_TRUTH, 1)}%.`],
  explanation: `Ok. ${fmtFixed(Z3_TRUTH, 1)}% w modelu. Przy eksporcie z dnia ${fmtInt(EXPORT_DAY)} ten sam wskaźnik dla graczy „po” daje ${fmtFixed(Z3_AT28, 1)}%: wskaźnik zależy od daty eksportu, nie od samouczka.`,
  demo: z3Demo,
  reveal: (answer, _state, env) => {
    const g = Number(answer), verdict = z3Verdict(g), sim = factsOf(z3Config, env).today.pc.a.pct;
    const truthText = `${fmtFixed(Z3_TRUTH, 1)}% w modelu (w tym losowaniu ${pct1(sim)})`;
    const why = 'Wskaźnik zależy od daty eksportu, nie od samouczka.';
    if (Math.abs(g - D7_AFTER) < Math.abs(g - Z3_TRUTH)) return { truthText, verdict, comment: `To bliżej D7 (${fmtInt(D7_AFTER)}%). Ale „do dziś” liczy także kohorty, które miały 1–6 dni, więc wychodzi mniej. ${why}` };
    if (Math.abs(g - Z3_AT28) < Math.abs(g - Z3_TRUTH)) return { truthText, verdict, comment: `To bliżej wyniku z eksportu z dnia ${fmtInt(EXPORT_DAY)} (${fmtFixed(Z3_AT28, 1)}%). Przy dniu ${fmtInt(Z3_EXPORT)} kohorty są młodsze. ${why}` };
    return { truthText, verdict, comment: verdict === 'trafione' ? `Dobrze. ${why}` : `Kohorty „po” mają od 1 do ${fmtInt(Z3_EXPORT)} dni, więc część graczy jeszcze nie zdążyła wrócić. ${why}` };
  },
  samples: { correct: Math.round(2 * Z3_TRUTH) / 2, wrong: D7_AFTER },
};

// ───────────── 4. dobierz metodę ─────────────
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.S4-z4', title: 'Która metoda do którego problemu',
  prompt: 'Do każdego problemu dobierz metodę.',
  options: [
    { id: 'horyzont', label: 'retencja z horyzontem na dojrzałych kohortach (albo Kaplan–Meier w dniu horyzontu)' },
    { id: 'did', label: 'różnica w różnicach z platformą bez zmiany' },
    { id: 'trend', label: 'wykres różnicy w tygodniach przed (równoległość)' },
    { id: 'test', label: 'test dwóch odsetków na losowo przydzielonych graczach' },
  ],
  scenarios: [
    { id: 'a', text: 'Kohorty obserwowano różnie długo.', correct: 'horyzont', why: 'Każdy gracz musi mieć tyle samo czasu na powrót: liczymy D7 tylko na kohortach z pełnym tygodniem albo krzywą Kaplana–Meiera.' },
    { id: 'b', text: 'Ferie dotknęły wszystkich graczy w tym samym czasie co wdrożenie.', correct: 'did', why: 'Platforma bez zmiany pokazuje skutek ferii; odejmujemy go [[różnica w różnicach|różnicą w różnicach]].' },
    { id: 'c', text: 'Czy VR jest dobrym punktem odniesienia dla PC?', correct: 'trend', why: 'Sprawdzamy, czy różnica PC − VR stała w miejscu przed wdrożeniem — to jedyny ślad założenia równoległych trendów w danych.' },
    { id: 'd', text: 'Samouczek pokazano losowo połowie nowych graczy PC.', correct: 'test', why: 'Losowy przydział usuwa ferie i skład z porównania: wystarczy [[test dwóch odsetków]] (lekcja 8.B10) na dojrzałych graczach.' },
  ],
  hints: ['Do każdego problemu: czego brakuje w porównaniu?', 'Różna długość obserwacji, coś jeszcze w tym samym czasie, wątpliwy punkt odniesienia, losowy przydział.', 'Horyzont → różna długość obserwacji; różnica w różnicach → ferie; wykres przed → punkt odniesienia; test dwóch odsetków → losowanie.'],
  explanation: 'Różna długość obserwacji: horyzont. Wspólne zdarzenie: różnica w różnicach. Punkt odniesienia: równoległość przed. Losowy przydział: test dwóch odsetków.',
  samples: { correct: { a: 'horyzont', b: 'did', c: 'trend', d: 'test' }, wrong: { a: 'did', b: 'horyzont', c: 'trend', d: 'test' } },
};

// ───────────── 5. znajdź błąd ─────────────
const T_B = expectedToday(D7_BASE.pc, range(EXPORT_DAY + 1, 2 * EXPORT_DAY)), T_A = Z3_AT28;
const VR_CH = trueD7('vr', true, DEFAULT_CONFIG) - D7_BASE.vr;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S4-z5', title: 'Notatka zespołu onboardingu',
  prompt: 'Wskaż fragmenty notatki, które są błędne.',
  context: 'Notatka zespołu onboardingu.',
  segments: [
    { id: 's1', text: `Wrócił do dziś: ${fmtFixed(T_B, 1)}% przed, ${fmtFixed(T_A, 1)}% po — samouczek bez efektu.`, isError: true, why: 'Cenzurowanie: kohorty „po” są młodsze i miały mniej dni na powrót, więc wskaźnik je zaniża.' },
    { id: 's2', text: `Na kohortach z pełnym tygodniem: D7 ${fmtInt(D7_BASE.pc)}% → ${fmtInt(D7_AFTER)}%.`, isError: false, why: 'Dobrze: retencja z horyzontem na dojrzałych kohortach mierzy to samo przed i po.' },
    { id: 's3', text: `Wzrost o ${pp(D7_AFTER - D7_BASE.pc)} to efekt samouczka.`, isError: true, why: `W tym samym czasie były ferie: VR bez samouczka zyskał ${pp(VR_CH)}, więc samouczkowi zostaje ${fmtInt(D7_AFTER - D7_BASE.pc - VR_CH)}.` },
    { id: 's4', text: 'Różnica PC − VR w tygodniach przed była stała.', isError: false, why: 'Dobrze: to sprawdzian założenia równoległych trendów.' },
    { id: 's5', text: `Wykazano, że samouczek podnosi retencję o ${pp(TUTORIAL)}.`, isError: true, why: 'Za mocne słowo: bez losowego przydziału i z niesprawdzalnym założeniem o feriach szczebel to „sugeruje” (lekcja 11.17).' },
  ],
  correctReasoning: `Panel „wrócił do dziś” myli przez cenzurowanie. D7 na dojrzałych kohortach rośnie o ${pp(D7_AFTER - D7_BASE.pc)}, ale ${fmtInt(HOLIDAY)} z nich to ferie (VR). Różnica w różnicach daje ok. ${pp(TUTORIAL)}; trendy przed były równoległe, więc dane sugerują taki efekt samouczka.`,
  hints: ['Ile czasu na powrót miała każda kohorta?', 'Co działo się poza samouczkiem?', 'Jaki szczebel pewności daje porównanie bez losowania?'],
  explanation: 'Błędne są trzy fragmenty: wskaźnik z cenzurowaniem, efekt z feriami w środku i „wykazano” zamiast „sugeruje”.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
