/** Lekcja 13.S5 — zadania: studium buildu 2.0, aliasing platformy, predykcja straty przy 1 s, dobór metody, znajdź błąd. */
import { makeEnv } from '../../engine/env';
import { NO_VALUE, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { aliasFrequency } from '../../stats/sampling';
import { CAROUSEL, DEFAULT_SEED_S5, MIN_VISIT, N_SESS, PAUSE_B, STEPS, STEP_A, STEP_B, STOP_THR, at, drawData, factsOf, fragmentOf, maxFaithfulStep, seedB, type Data, type Facts } from './model';
import { BOX_TASK, CAM_TASK, fragTitle, mTxt, pctAbs, pctTxt, rTxt, sec, trackActors } from './scene';

const D0 = drawData(makeEnv(DEFAULT_SEED_S5, {})), F0 = factsOf(D0);
const K_LAST = STEPS[STEPS.length - 1];
const pct1 = (x: number): string => `${fmtFixed(x, 1)}%`;

// ───────────── 1. studium: build 2.0 ─────────────
export const CASE = { stepOld: 0.25, stepNew: 1, Lold: 610, Lnew: 560, Lres: 566, n: 150, sd: 29 } as const;
const panel = (CASE.Lnew / CASE.Lold - 1) * 100, common = (CASE.Lnew / CASE.Lres - 1) * 100, onlyLog = (CASE.Lres / CASE.Lold - 1) * 100;
const root = Math.sqrt(2 / CASE.n), seCase = CASE.sd * root, zCase = (CASE.Lnew - CASE.Lres) / seCase;
export const CASE_KEYS = { panel, common, z: zCase };
const st1: NumericTask = {
  kind: 'liczbowe', id: '13.S5-z1-e1', title: 'Zmiana drogi według panelu', unit: '%',
  prompt: 'O ile procent zmieniła się średnia droga według panelu (build 2.0 wobec buildu 1.9)?',
  answer: panel, tolerance: 0.1, answerText: pct1(panel),
  mistakes: [{ value: -panel, tolerance: 0.1, message: 'Znak: droga spadła, więc zmiana jest ujemna.' }],
  hints: ['Porównaj drogę buildu 2.0 z drogą buildu 1.9 tak, jak robi to panel.', 'Zmiana = nowa / stara − 1.', `${fmtInt(CASE.Lnew)} / ${fmtInt(CASE.Lold)} = ${fmtFixed(CASE.Lnew / CASE.Lold, 4)}; ${fmtFixed(CASE.Lnew / CASE.Lold, 4)} − 1 = ${fmtFixed(CASE.Lnew / CASE.Lold - 1, 4)}, czyli ${pct1(panel)}`],
  solution: [`iloraz = droga buildu 2.0 / droga buildu 1.9 = ${fmtInt(CASE.Lnew)} / ${fmtInt(CASE.Lold)} = ${fmtFixed(CASE.Lnew / CASE.Lold, 4)}`, `zmiana = iloraz − 1 = ${fmtFixed(CASE.Lnew / CASE.Lold, 4)} − 1 = ${fmtFixed(CASE.Lnew / CASE.Lold - 1, 4)}, czyli ${pct1(panel)}`],
  explanation: `Panel zestawia zapis co ${sec(CASE.stepOld)} z zapisem co ${sec(CASE.stepNew)}, więc miesza zachowanie z krokiem zapisu.`,
  samples: { correct: fmtFixed(panel, 1), wrong: fmtFixed(-panel, 1) },
};
const st2: NumericTask = {
  kind: 'liczbowe', id: '13.S5-z1-e2', title: 'Zmiana drogi przy wspólnym kroku', unit: '%',
  prompt: `O ile procent zmieniła się droga przy wspólnym kroku ${sec(CASE.stepNew)}?`,
  answer: common, tolerance: 0.1, answerText: pct1(common),
  mistakes: [{ value: onlyLog, tolerance: 0.1, message: `To ${fmtInt(CASE.Lres)} / ${fmtInt(CASE.Lold)} − 1 — skutek samego zapisu na tych samych sesjach buildu 1.9, nie zmiana graczy.` }],
  hints: [`Weź oba buildy przy tym samym kroku ${sec(CASE.stepNew)}.`, `Build 1.9 przy kroku ${sec(CASE.stepNew)} to sesje przepróbkowane: ${fmtInt(CASE.Lres)} m.`, `${fmtInt(CASE.Lnew)} / ${fmtInt(CASE.Lres)} = ${fmtFixed(CASE.Lnew / CASE.Lres, 4)}; ${fmtFixed(CASE.Lnew / CASE.Lres, 4)} − 1 = ${fmtFixed(CASE.Lnew / CASE.Lres - 1, 4)}, czyli ${pct1(common)}`],
  solution: [`iloraz = droga buildu 2.0 / droga buildu 1.9 przepróbkowana = ${fmtInt(CASE.Lnew)} / ${fmtInt(CASE.Lres)} = ${fmtFixed(CASE.Lnew / CASE.Lres, 4)}`, `zmiana = iloraz − 1 = ${fmtFixed(CASE.Lnew / CASE.Lres, 4)} − 1 = ${fmtFixed(CASE.Lnew / CASE.Lres - 1, 4)}, czyli ${pct1(common)}`],
  explanation: 'Przy tym samym kroku obie drogi ścinają zakręty tym samym zapisem, więc zostaje sama zmiana graczy — tu mała.',
  samples: { correct: fmtFixed(common, 1), wrong: fmtFixed(onlyLog, 1) },
};
const st3: NumericTask = {
  kind: 'liczbowe', id: '13.S5-z1-e3', title: 'Ile błędów standardowych',
  prompt: `Ile błędów standardowych wynosi różnica dróg przy wspólnym kroku? Błąd standardowy różnicy = rozrzut × pierwiastek z (2 / liczba sesji w buildzie) = ${fmtInt(CASE.sd)} × √(2 / ${fmtInt(CASE.n)}).`,
  answer: zCase, tolerance: 0.03, answerText: fmtFixed(zCase, 2),
  mistakes: [
    { value: -zCase, tolerance: 0.03, message: `Znak: różnica ${fmtInt(CASE.Lnew)} − ${fmtInt(CASE.Lres)} jest ujemna.` },
    { value: (CASE.Lnew - CASE.Lres) / CASE.sd, tolerance: 0.02, message: 'Podzielone przez rozrzut jednej sesji, a trzeba przez błąd standardowy różnicy średnich.' },
  ],
  hints: ['Najpierw policz błąd standardowy różnicy, potem podziel przez niego różnicę dróg.', `błąd = ${fmtInt(CASE.sd)} × ${fmtFixed(root, 4)} = ${fmtFixed(seCase, 2)} m; różnica = ${fmtInt(CASE.Lnew)} − ${fmtInt(CASE.Lres)} = ${fmtInt(CASE.Lnew - CASE.Lres)} m.`, `${fmtInt(CASE.Lnew - CASE.Lres)} / ${fmtFixed(seCase, 2)} = ${fmtFixed(zCase, 2)}`],
  solution: [`błąd = ${fmtInt(CASE.sd)} × √(2 / ${fmtInt(CASE.n)}) = ${fmtInt(CASE.sd)} × ${fmtFixed(root, 4)} = ${fmtFixed(seCase, 2)} m`, `różnica w błędach = ${fmtInt(CASE.Lnew - CASE.Lres)} / ${fmtFixed(seCase, 2)} = ${fmtFixed(zCase, 2)}`],
  explanation: 'Różnica jest mniejsza niż dwa błędy standardowe — w zasięgu przypadku.',
  samples: { correct: fmtFixed(zCase, 2), wrong: fmtFixed(-zCase, 2) },
};
const st4: ChoiceTask = {
  kind: 'wybor', id: '13.S5-z1-e4', title: 'Wniosek',
  prompt: 'Który wniosek jest uczciwy?',
  options: [
    { id: 'ok', correct: true, text: `Przy wspólnym kroku droga zmieniła się o ok. ${fmtFixed(common, 0)}% (${fmtFixed(zCase, 1)} błędu) — brak przekonujących dowodów na zmianę chodzenia; spadek w panelu to skutek zapisu.`, why: 'Tak: porównanie przy wspólnym kroku mierzy graczy, a różnica mieści się w zasięgu przypadku.' },
    { id: 'panel', correct: false, text: `Gracze chodzą o ${fmtFixed(-panel, 0)}% mniej.`, why: 'Kusi, bo tyle pokazuje panel. Ale panel zestawia dwa różne kroki zapisu, a sam zapis zabiera drodze kilka procent.' },
    { id: 'zero', correct: false, text: 'Droga na pewno się nie zmieniła.', why: 'Kusi, bo różnica jest nieistotna. Ale brak istotnej różnicy to nie dowód braku różnicy — do tego służą testy równoważności.' },
    { id: 'zepsuty', correct: false, text: `Zapis co ${sec(CASE.stepNew)} jest zepsuty.`, why: 'Kusi, bo zapis „zgubił” drogę. Ale ścinanie zakrętów to własność każdego rzadszego zapisu, nie usterka.' },
  ],
  hints: ['Który wynik mierzy graczy, a nie zapis?', 'Różnica przy wspólnym kroku wynosi mniej niż dwa błędy standardowe.', 'Uczciwy wniosek mówi o braku dowodów, nie o braku zmiany, i tłumaczy spadek z panelu zapisem.'],
  explanation: 'Wniosek opiera się na porównaniu przy wspólnym kroku i nie myli braku istotności z brakiem zmiany.',
  samples: { correct: ['ok'], wrong: ['panel'] },
};
const z1: Task = {
  kind: 'studium', id: '13.S5-z1', title: 'Build 2.0: znowu rzadszy zapis',
  intro: `Build 2.0 zmienił zapis pozycji z ${sec(CASE.stepOld)} na ${sec(CASE.stepNew)}; zachowania nie zmieniał. Średnia droga w sesji: build 1.9 (co ${sec(CASE.stepOld)}) ${fmtInt(CASE.Lold)} m, build 2.0 (co ${sec(CASE.stepNew)}) ${fmtInt(CASE.Lnew)} m. Te same sesje buildu 1.9 przepróbkowane do ${sec(CASE.stepNew)}: ${fmtInt(CASE.Lres)} m. Po ${fmtInt(CASE.n)} sesji na build, rozrzut drogi przy ${sec(CASE.stepNew)} ok. ${fmtInt(CASE.sd)} m.`,
  prompt: 'Rozplącz zmianę zachowania i zmianę zapisu w czterech etapach.',
  hints: ['Zacznij od tego, co pokazuje panel.', 'Potem porównaj przy wspólnym kroku.', 'Na końcu oceń różnicę w błędach standardowych.'],
  explanation: 'Panel pokazuje spadek, ale przy wspólnym kroku zmiana jest mała i w zasięgu przypadku.',
  stages: [st1, st2, st3, st4],
};

// ───────────── 2. platforma w Tunelu ─────────────
export const PLATFORM = { f: 1.3, step: 1 } as const;
const fPlat = aliasFrequency(PLATFORM.f, 1 / PLATFORM.step);
const z2: NumericTask = {
  kind: 'liczbowe', id: '13.S5-z2', title: 'Platforma w Tunelu', unit: 'obr/s',
  prompt: `Platforma w Tunelu obraca się ${fmtNum(PLATFORM.f)} raza na sekundę w prawo. Zapis kąta co ${sec(PLATFORM.step)}. Z jaką pozorną prędkością (obroty na sekundę; w prawo dodatnio) będzie się obracać w odtworzeniu?`,
  answer: fPlat, tolerance: 0.01, answerText: `${fmtNum(fPlat)} obr/s (w prawo)`,
  mistakes: [
    { value: -fPlat, tolerance: 0.01, message: `Odjęte w złą stronę: ${fmtNum(1 / PLATFORM.step)} − ${fmtNum(PLATFORM.f)}. Pozorna = prawdziwa − wielokrotność częstości zapisu.` },
    { value: PLATFORM.f, tolerance: 0.01, message: 'Aliasing pominięty: zapis co sekundę nie widzi pełnych obrotów między zapisami.' },
  ],
  hints: [`Częstość zapisu = ${fmtNum(1 / PLATFORM.step)} na sekundę.`, 'Odejmij od prawdziwej prędkości najbliższą całkowitą wielokrotność częstości zapisu.', `${fmtNum(PLATFORM.f)} − ${fmtInt(Math.round(PLATFORM.f * PLATFORM.step))} × ${fmtNum(1 / PLATFORM.step)} = ${fmtNum(fPlat)}`],
  solution: [`pozorna = prawdziwa − (najbliższa liczba całkowita do: prawdziwa / częstość zapisu) × częstość zapisu = ${fmtNum(PLATFORM.f)} − ${fmtInt(Math.round(PLATFORM.f * PLATFORM.step))} × ${fmtNum(1 / PLATFORM.step)} = ${fmtNum(fPlat)} obrotu na sekundę`],
  explanation: 'Między zapisami platforma robi pełny obrót i jeszcze trochę; w odtworzeniu widać tylko to „trochę”, w tę samą stronę.',
  samples: { correct: fmtNum(fPlat), wrong: fmtNum(-fPlat) },
};

// ───────────── 3. predykcja: strata przy 1 s ─────────────
const K1 = 1;
interface TaskScene { d: Data; f: Facts }
const lossTable = (s: TaskScene) => ({
  kind: 'table' as const, id: 'kroki', title: 'Te same sesje buildu 1.7 przy różnych krokach zapisu', placement: 'bottom' as const,
  columns: STEPS.map((st) => `co ${sec(st)}`),
  rows: [
    { header: 'droga [m]', cells: STEPS.map((st) => ({ text: st === K1 ? '?' : mTxt(s.d.b.L[at(st)]), tag: st === STEP_B ? 'gesty' : 'rzadki' })) },
    { header: `zmiana wobec ${sec(STEP_B)}`, cells: STEPS.map((st) => ({ text: st === K1 ? '?' : st === STEP_B ? NO_VALUE : pctTxt(s.f.loss[at(st)]), tag: st === STEP_B ? 'gesty' : 'rzadki' })) },
  ],
});
const lossDemo: Demo<TaskScene> = {
  params: [],
  init: (env) => { const d = drawData(env); return { d, f: factsOf(d) }; },
  view: (s, env) => {
    const frag = fragmentOf(seedB(env.seed, 1), PAUSE_B);
    return { camera: CAM_TASK, actors: trackActors({ frag, blue: STEP_B, orange: K1, thr: STOP_THR, showLen: false, title: fragTitle('1.7', frag) }, BOX_TASK), overlays: [lossTable(s)], caption: `Niebieski: zapis co ${sec(STEP_B)}, pomarańczowy: co ${sec(K1)}.` };
  },
};
export function halfVerdict(g: number, truth: number, half: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - truth);
  if (d <= 1.5) return 'trafione';
  if (Math.abs(g - half) < d) return 'daleko';
  return d <= 4 ? 'blisko' : 'daleko';
}
const truth1 = (f: Facts): number => -f.loss[at(K1)] * 100;
const half2 = (f: Facts): number => (-f.loss[at(STEP_A)] * 100) / 2;
const z3: PredictTask = {
  kind: 'predykcja', id: '13.S5-z3', title: `Strata przy zapisie co ${sec(K1)}`,
  prompt: `Te same ${fmtInt(N_SESS)} sesji buildu 1.7: przy zapisie co ${sec(STEP_B)} średnia droga to ${mTxt(D0.b.L[at(STEP_B)])} m, co ${sec(STEP_A)} — ${mTxt(D0.b.L[at(STEP_A)])} m (${pctTxt(F0.loss[at(STEP_A)])}), co ${sec(K_LAST)} — ${mTxt(D0.b.L[at(K_LAST)])} m (${pctTxt(F0.loss[at(K_LAST)])}). **O ile procent krótsza będzie średnia droga przy zapisie co ${sec(K1)} niż przy ${sec(STEP_B)}?**`,
  input: { type: 'number', min: 0, max: 30, step: 0.5, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [`Porównaj stratę przy ${sec(STEP_A)} i przy ${sec(K_LAST)}.`, 'Strata nie rośnie proporcjonalnie do kroku: przy krótkim kroku odcinek prosty ścina tylko najostrzejsze zakręty.', `Krok ${sec(K1)} to połowa kroku ${sec(STEP_A)}, ale strata jest wyraźnie mniejsza niż połowa straty przy ${sec(STEP_A)} — około jednej trzeciej.`],
  explanation: 'Strata rośnie szybciej niż krok: przy krótkim kroku odcinek prosty ścina tylko najostrzejsze zakręty.',
  reveal: (answer, state) => {
    const f = (state as TaskScene).f, t = truth1(f), g = Number(answer), v = halfVerdict(g, t, half2(f));
    return { truthText: `${fmtFixed(t, 1)}%`, verdict: v, comment: Math.abs(g - half2(f)) < Math.abs(g - t) && v === 'daleko'
      ? `To mniej więcej połowa straty przy ${sec(STEP_A)}. Ale strata rośnie szybciej niż liniowo: ${fmtList3(f)}.`
      : `Strata rośnie szybciej niż krok: ${fmtList3(f)}.` };
  },
  demo: lossDemo,
  samples: { correct: Math.round(truth1(F0) * 2) / 2, wrong: Math.round(half2(F0) * 2) / 2 },
};
function fmtList3(f: Facts): string { return STEPS.filter((s) => s > STEP_B).map((s) => `${sec(s)} ${pctTxt(f.loss[at(s)])}`).join(', '); }

// ───────────── 4. dobierz metodę ─────────────
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.S5-z4', title: 'Co wolno porównać po zmianie zapisu',
  prompt: `Krok zapisu pozycji zmienił się z ${sec(STEP_B)} na ${sec(STEP_A)}. Dobierz postępowanie do każdej miary.`,
  options: [{ id: 'od-razu', label: 'porównywalna przy obu krokach' }, { id: 'wspolny', label: 'porównać dopiero po przepróbkowaniu do wspólnego kroku' }, { id: 'zagregowany', label: 'potrzebny zapis zagregowany albo częstszy' }],
  scenarios: [
    { id: 'a', text: 'długość sesji', correct: 'od-razu', why: 'Długość sesji wynika z początku i końca sesji, nie z zapisu pozycji.' },
    { id: 'b', text: 'droga w sesji', correct: 'wspolny', why: 'Droga to suma odcinków między zapisami; rzadszy zapis ścina zakręty.' },
    { id: 'c', text: 'czas postoju', correct: 'wspolny', why: 'Postój liczymy z prędkości na odcinkach między zapisami; przy rzadszym zapisie krótkie postoje zlewają się z marszem.' },
    { id: 'd', text: `liczba wizyt w strefach (wizyty trwają co najmniej ${sec(MIN_VISIT)}, krok ${sec(STEP_A)})`, correct: 'od-razu', why: `Każda wizyta trwa dłużej niż dwa kroki, więc prawie żadna nie ginie. Przy krótszych wizytach (szybkie przejścia przez Tunel z lekcji 5.14) — już nie.` },
    { id: 'e', text: `kąt karuzeli obracającej się ${fmtNum(CAROUSEL)} raza na sekundę`, correct: 'zagregowany', why: `Wierny zapis wymaga kroku krótszego niż ${fmtFixed(maxFaithfulStep(CAROUSEL), 2)} s; przy ${sec(STEP_A)} odtworzenie kręci się w złą stronę.` },
  ],
  hints: ['Zapytaj, czy miara powstaje z odcinków między zapisami pozycji.', 'Miary z odcinków (droga, postój) porównujemy tylko przy wspólnym kroku.', 'Szybki ruch okresowy wymaga zapisu ponad dwa razy częstszego niż obrót.'],
  explanation: 'Miary niezależne od zapisu porównujemy od razu, miary z odcinków — przy wspólnym kroku, a szybki ruch okresowy wymaga innego zapisu.',
  samples: { correct: { a: 'od-razu', b: 'wspolny', c: 'wspolny', d: 'od-razu', e: 'zagregowany' }, wrong: { a: 'wspolny', b: 'od-razu', c: 'wspolny', d: 'od-razu', e: 'zagregowany' } },
};

// ───────────── 5. znajdź błąd ─────────────
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S5-z5', title: 'Notatka projektantów',
  prompt: 'Wskaż błędne zdania w notatce.',
  context: 'Notatka projektantów po buildzie 1.8.',
  segments: [
    { id: 's1', text: `Średnia droga spadła o ${fmtFixed(-F0.panelL * 100, 0)}% — nowy układ zniechęca do chodzenia.`, isError: true, why: `Sam zapis zjada ${pctAbs(F0.loss[at(STEP_A)])} drogi; przy wspólnym kroku droga zmienia się o ${pctTxt(F0.commonL)}.` },
    { id: 's2', text: 'Liczba sesji i ich długość się nie zmieniły.', isError: false, why: 'To metryki niezależne od kroku zapisu — dobry sprawdzian, że dane obejmują podobne sesje.' },
    { id: 's3', text: `Żeby wykres był ciągły, stare dane przemnożyliśmy przez ${rTxt(F0.ratioB)}.`, isError: true, why: 'Mnożnik zależy od sesji i od zachowania graczy; uczciwe jest tylko porównanie przy wspólnym kroku.' },
    { id: 's4', text: 'Karuzela w odtworzeniu kręci się w lewo — zgłosiliśmy błąd renderera.', isError: true, why: `To aliasing: przy zapisie co ${sec(STEP_A)} karuzela ${fmtNum(CAROUSEL)} obr/s wygląda na wolny obrót w lewo.` },
    { id: 's5', text: 'Przy następnej zmianie zapisu zbierzemy dwa tygodnie obu zapisów naraz.', isError: false, why: 'Okres podwójnego zapisu pozwala zmierzyć skutek zmiany pomiaru na tych samych sesjach.' },
  ],
  correctReasoning: `Najpierw dziennik zmian pomiaru: krok zapisu wzrósł z ${sec(STEP_B)} do ${sec(STEP_A)}. Metryki niezależne od zapisu stoją w miejscu. Drogę porównujemy przy wspólnym kroku, nie stałym mnożnikiem. Karuzela to aliasing. Na przyszłość: okres podwójnego zapisu.`,
  hints: ['Co zmieniło się w pomiarze między buildami?', 'Czy mnożnik drogi jest taki sam w każdej sesji i przy każdym zachowaniu?', `Reguła Nyquista dla ${fmtNum(CAROUSEL)} obr/s: jaki krok zapisu jest potrzebny?`],
  explanation: 'Błędne są zdania, które przypisują graczom skutek zapisu, zakładają stały mnożnik i biorą aliasing za usterkę.',
  samples: { correct: ['s1', 's3', 's4'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
