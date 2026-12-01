/** Lekcja 13.S3 — zadania: studium (build 1.8, Warsztat → Arena), tester w udziale, drzwi Galeria–Taras, dobór metody, raport z błędami. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  DOORS_GALERIA_MEAN, DOORS_NEGATIVE_SHARE, DOORS_WORLDS, DOOR_GALERIA, DOOR_TARAS, GAL, HOL_BEFORE, NO_DOORS_GALERIA_MEAN, N_PERIOD, TAR, TARAS_MEAN_AFTER, WAR,
  clean, compare, defaultCase, drawData, memo, type Compare,
} from './model';
import { CAM_TASK, PLAN_SMALL, legend, pct1, planActors, pts, scene, sec1 } from './scene';

const PP = 'punktu procentowego';
const n2 = (v: number): string => fmtNum(v, 2);

// ───────────── 1. studium: build 1.8 ─────────────
export const Z95 = 1.96;
export const CS = { arenaB: 39.7, arenaA: 42.1, seArena: 1.0, warB: 21.9, warA: 20.8, seWar: 0.9, warArena: [55, 63], tunArena: [55, 55] } as const;
const dWar = Math.round(10 * (CS.warA - CS.warB)) / 10, dAre = Math.round(10 * (CS.arenaA - CS.arenaB)) / 10;
export const WAR_LO = dWar - Z95 * CS.seWar, WAR_HI = dWar + Z95 * CS.seWar, ARE_HI = dAre + Z95 * CS.seArena, ARE_LO = dAre - Z95 * CS.seArena;
const s1: NumericTask = {
  kind: 'liczbowe', id: '13.S3-z1-e1', title: 'Dolna granica dla Warsztatu',
  prompt: 'Podaj dolną granicę przedziału 95% dla zmiany udziału Warsztatu (w punktach procentowych).',
  answer: WAR_LO, tolerance: 0.02, answerText: `${n2(WAR_LO)} ${PP}`,
  mistakes: [
    { value: dWar - CS.seWar, message: 'Odjęto sam błąd różnicy. Przedział 95% to zmiana ± 1,96 błędu.' },
    { value: WAR_HI, message: 'To górna granica. Pytanie jest o dolną: od zmiany odejmujemy.' },
  ],
  hints: ['Zacznij od zmiany udziału Warsztatu: „po” minus „przed”.', `Zmiana = ${fmtNum(CS.warA)} − ${fmtNum(CS.warB)} = ${fmtNum(dWar)} ${PP}; błąd ${fmtNum(CS.seWar)}.`,
    `dolna granica = zmiana − 1,96 × błąd = ${fmtNum(dWar)} − 1,96 × ${fmtNum(CS.seWar)} = ${n2(WAR_LO)}`],
  solution: [`zmiana = ${fmtNum(CS.warA)} − ${fmtNum(CS.warB)} = ${fmtNum(dWar)}`, `dolna granica = ${fmtNum(dWar)} − 1,96 × ${fmtNum(CS.seWar)} = ${n2(WAR_LO)} ${PP}`],
  explanation: `Przedział 95% to zmiana ± 1,96 błędu różnicy: od ${n2(WAR_LO)} do ${n2(WAR_HI)} ${PP}.`,
  samples: { correct: n2(WAR_LO), wrong: fmtNum(dWar - CS.seWar) },
};
const s2: ChoiceTask = {
  kind: 'wybor', id: '13.S3-z1-e2', title: 'Co mówi przedział Warsztatu',
  prompt: `Co wynika z przedziału dla Warsztatu (od ${n2(WAR_LO)} do ${n2(WAR_HI)} ${PP})?`,
  options: [
    { id: 'szum', text: 'Spadku Warsztatu nie da się odróżnić od szumu.', correct: true, why: 'Przedział zawiera zero: dane zgadzają się i ze spadkiem, i z brakiem zmiany, i z małym wzrostem.' },
    { id: 'stracil', text: `Warsztat stracił ${fmtNum(-dWar)} ${PP}.`, correct: false, why: `Kusi, bo to oszacowanie z danych. Ale przedział sięga od ${n2(WAR_LO)} do ${n2(WAR_HI)} i zawiera zero.` },
    { id: 'nie-stracil', text: 'Warsztat na pewno nic nie stracił.', correct: false, why: 'Kusi, bo zmiana jest nieistotna. Ale brak istotności to nie dowód braku zmiany (lekcja 7.12): spadek o 2 punkty procentowe też mieści się w przedziale.' },
    { id: 'zabrala', text: 'Arena zabrała graczy Warsztatowi.', correct: false, why: 'Kusi, bo Arena zyskała, a Warsztat stracił. Ale bilans udziałów nie mówi, którędy płynie ruch — to mówią przejścia.' },
  ],
  hints: ['Sprawdź, czy przedział zawiera zero.', 'Przedział zawierający zero znaczy: dane nie rozstrzygają kierunku.', 'Dolna granica jest ujemna, górna dodatnia — zero w środku, więc zmiana nie odróżnia się od szumu.'],
  explanation: 'Przedział zawiera zero, więc spadku Warsztatu nie da się odróżnić od szumu — ale nie wolno też twierdzić, że zmiany nie było.',
  samples: { correct: ['szum'], wrong: ['stracil'] },
};
const s3: NumericTask = {
  kind: 'liczbowe', id: '13.S3-z1-e3', title: 'Górna granica dla Areny',
  prompt: 'Ile wynosi górna granica przedziału 95% dla zmiany udziału Areny (w punktach procentowych)?',
  answer: ARE_HI, tolerance: 0.02, answerText: `${n2(ARE_HI)} ${PP}`,
  mistakes: [
    { value: dAre + CS.seArena, message: 'Dodano sam błąd różnicy. Przedział 95% to zmiana ± 1,96 błędu.' },
    { value: ARE_LO, message: 'To dolna granica. Pytanie jest o górną: do zmiany dodajemy.' },
  ],
  hints: ['Policz zmianę udziału Areny i dodaj do niej 1,96 błędu.', `Zmiana = ${fmtNum(CS.arenaA)} − ${fmtNum(CS.arenaB)} = ${fmtNum(dAre)} ${PP}; błąd ${fmtFixed(CS.seArena, 1)}.`,
    `górna granica = ${fmtNum(dAre)} + 1,96 × ${fmtFixed(CS.seArena, 1)} = ${n2(ARE_HI)}`],
  solution: [`zmiana = ${fmtNum(CS.arenaA)} − ${fmtNum(CS.arenaB)} = ${fmtNum(dAre)}`, `górna granica = ${fmtNum(dAre)} + 1,96 × ${fmtFixed(CS.seArena, 1)} = ${n2(ARE_HI)} ${PP}`],
  explanation: `Przedział Areny: od ${n2(ARE_LO)} do ${n2(ARE_HI)} ${PP} — w całości powyżej zera, więc Arena zyskała naprawdę.`,
  samples: { correct: n2(ARE_HI), wrong: fmtNum(dAre + CS.seArena) },
};
const s4: ChoiceTask = {
  kind: 'wybor', id: '13.S3-z1-e4', title: 'Mechanizm',
  prompt: 'Jak opisać mechanizm zmiany?',
  options: [
    { id: 'warsztat', text: `Gracze z Warsztatu częściej idą do Areny (${CS.warArena[0]}% → ${CS.warArena[1]}%), więc Arena zyskuje ok. ${fmtNum(dAre)} ${PP}; dopływ z Tunelu bez zmian.`, correct: true, why: 'Zmieniło się tylko przejście z Warsztatu, a udział Areny wzrósł istotnie: to jest droga ruchu.' },
    { id: 'tunel', text: 'Gracze przenieśli się z Tunelu do Areny.', correct: false, why: `Kusi, bo Tunel też prowadzi do Areny. Ale przejścia z Tunelu się nie zmieniły (${CS.tunArena[0]}% → ${CS.tunArena[1]}%).` },
    { id: 'dluzej', text: 'Arena jest teraz ciekawsza, więc gracze zostają w niej dłużej.', correct: false, why: 'Kusi, bo udział czasu rośnie też od dłuższych pobytów. Ale o pobycie te dane nic nie mówią — trzeba by policzyć krzywą Kaplana–Meiera wizyt w Arenie.' },
    { id: 'calosc', text: 'Ruch przeniósł się z Warsztatu do Areny w całości.', correct: false, why: 'Kusi, bo Warsztat stracił, a Arena zyskała. Ale spadek Warsztatu mieści się w szumie, a bilans nie mówi, skąd przyszli gracze Areny.' },
  ],
  hints: ['Które przejście do Areny się zmieniło, a które nie?', 'Z Tunelu do Areny: bez zmian. Z Warsztatu: wyraźny wzrost.', 'Mechanizm = zmieniona decyzja w Warsztacie; o czasie pobytu dane milczą, a spadek Warsztatu to szum.'],
  explanation: 'Drogę ruchu pokazują przejścia: zmieniła się decyzja w Warsztacie, nie w Tunelu. Ani długość pobytu, ani „przeniesienie w całości” nie wynikają z tych danych.',
  samples: { correct: ['warsztat'], wrong: ['tunel'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '13.S3-z1', title: 'Build 1.8: skrót z Warsztatu do Areny',
  intro: `Build 1.8 skrócił drogę z Warsztatu do Areny. Dwa tygodnie przed i po, po ${fmtInt(N_PERIOD)} sesji. Udział czasu gry: Arena ${fmtNum(CS.arenaB)}% → ${fmtNum(CS.arenaA)}% (błąd różnicy ${fmtFixed(CS.seArena, 1)} ${PP}), Warsztat ${fmtNum(CS.warB)}% → ${fmtNum(CS.warA)}% (błąd ${fmtNum(CS.seWar)} ${PP}). Przejścia z Warsztatu do Areny ${CS.warArena[0]}% → ${CS.warArena[1]}%, z Tunelu do Areny ${CS.tunArena[0]}% → ${CS.tunArena[1]}%.`,
  prompt: 'Przeprowadź tę samą analizę co w lekcji: przedziały dla zmian udziałów, a potem mechanizm.',
  hints: ['Przedział 95% = zmiana ± 1,96 błędu różnicy.', 'Zmiana, której przedział zawiera zero, nie odróżnia się od szumu.', 'Mechanizm pokazują przejścia między strefami, a nie bilans udziałów.'],
  explanation: 'Arena zyskała istotnie, spadek Warsztatu to szum, a mechanizmem jest częstsze przejście z Warsztatu do Areny.',
  stages: [s1, s2, s3, s4],
};

// ───────────── 2. tester w udziale ─────────────
export const T2 = { n: 400, meanMin: 17.5, tarasMin: 950, testerMin: 300 };
const T2_TOTAL = T2.n * T2.meanMin;
export const T2_SHARE = (100 * (T2.tarasMin + T2.testerMin)) / (T2_TOTAL + T2.testerMin);
const z2: NumericTask = {
  kind: 'liczbowe', id: '13.S3-z2', title: 'Udział Tarasu z sesją testera', unit: '%',
  prompt: `Po wdrożeniu: ${fmtInt(T2.n)} sesji po średnio ${fmtNum(T2.meanMin, 1)} min, czas na Tarasie razem ${fmtInt(T2.tarasMin)} min. W danych jest też jedna sesja testera: ${fmtInt(T2.testerMin)} min, w całości na Tarasie. Jaki udział czasu gry ma Taras z sesją testera (w %)?`,
  answer: T2_SHARE, tolerance: 0.1, answerText: `${fmtFixed(T2_SHARE, 1)}%`,
  mistakes: [
    { value: (100 * T2.tarasMin) / T2_TOTAL, message: 'To udział bez testera. Pytanie jest o dane z testerem.' },
    { value: (100 * (T2.tarasMin + T2.testerMin)) / T2_TOTAL, message: 'Tester trafił do Tarasu, ale nie do mianownika: jego minuty to też czas gry wszystkich sesji.' },
  ],
  hints: ['Udział = minuty na Tarasie / minuty wszystkich sesji. Tester dokłada się do obu.', `Minuty wszystkich sesji bez testera: ${fmtInt(T2.n)} × ${fmtNum(T2.meanMin, 1)} = ${fmtInt(T2_TOTAL)}.`,
    `udział = (${fmtInt(T2.tarasMin)} + ${fmtInt(T2.testerMin)}) / (${fmtInt(T2_TOTAL)} + ${fmtInt(T2.testerMin)}) = ${fmtInt(T2.tarasMin + T2.testerMin)} / ${fmtInt(T2_TOTAL + T2.testerMin)} = ${fmtFixed(T2_SHARE, 1)}%`],
  solution: [`minuty wszystkich sesji = ${fmtInt(T2.n)} × ${fmtNum(T2.meanMin, 1)} = ${fmtInt(T2_TOTAL)}`,
    `udział = ${fmtInt(T2.tarasMin + T2.testerMin)} / ${fmtInt(T2_TOTAL + T2.testerMin)} = ${fmtFixed(T2_SHARE, 1)}%`],
  explanation: `Jedna sesja podnosi udział Tarasu z ${fmtFixed((100 * T2.tarasMin) / T2_TOTAL, 1)}% do ${fmtFixed(T2_SHARE, 1)}%: dlatego ruch testowy usuwa się przed liczeniem czegokolwiek.`,
  samples: { correct: fmtFixed(T2_SHARE, 1), wrong: fmtFixed((100 * T2.tarasMin) / T2_TOTAL, 1) },
};

// ───────────── 3. drzwi Galeria–Taras ─────────────
const DEF = defaultCase();
/** Świat z drzwiami Galeria–Taras (Hol jak przed buildem, pobyt jak po); stan pokazu to samo ziarno. */
export const doorsCase = memo((seed: number): Compare => {
  const d = drawData(makeEnv(seed, {}), N_PERIOD, HOL_BEFORE.taras, TARAS_MEAN_AFTER, true);
  return compare(d.before, clean(d.afterRaw));
}, 4);
/** Ten sam świat bez drzwi (punkt odniesienia zadania). */
export const noDoorsCase = memo((seed: number): Compare => {
  const d = drawData(makeEnv(seed, {}), N_PERIOD, HOL_BEFORE.taras, TARAS_MEAN_AFTER, false);
  return compare(d.before, clean(d.afterRaw));
}, 4);
export const doorsDemo: Demo<{ seed: number }> = {
  params: [],
  init: (env) => ({ seed: env.seed }),
  view: ({ seed }) => { const c = doorsCase(seed); return scene([
    ...planActors({ mode: 'udzial', values: c.sB, texts: c.sB.map((v) => pct1(v)), scaleMax: Math.max(...c.sB), corridor: true }, PLAN_SMALL),
    ...[`Udział czasu gry przed.`, 'Przerywana linia: drzwi', 'Galeria–Taras (projekt).', `Z Galerii: Hol ${fmtNum(DOOR_GALERIA.hol)},`, `Warsztat ${fmtNum(DOOR_GALERIA.warsztat)}, Taras ${fmtNum(DOOR_GALERIA.taras)}.`,
      `Z Tarasu: Hol ${fmtNum(DOOR_TARAS.hol)}, Galeria ${fmtNum(DOOR_TARAS.galeria)}.`].map((t, i) => ({ ...legend(t, 4.4 - 0.75 * i, 2.4), id: `legenda-${i + 1}` })),
  ], 'Projekt: drzwi Galeria–Taras. Hol → Taras jak przed buildem, pobyt na Tarasie jak po buildzie.', [], CAM_TASK); },
};
const z3: PredictTask = {
  kind: 'predykcja', id: '13.S3-z3', title: 'Drzwi Galeria–Taras',
  prompt: `Projekt: drzwi między Galerią a Tarasem. Z Galerii wychodzi się do Holu (${fmtNum(DOOR_GALERIA.hol)}), Warsztatu (${fmtNum(DOOR_GALERIA.warsztat)}) i na Taras (${fmtNum(DOOR_GALERIA.taras)}); z Tarasu do Holu (${fmtNum(DOOR_TARAS.hol)}) i do Galerii (${fmtNum(DOOR_TARAS.galeria)}). Hol → Taras jak przed buildem (${fmtNum(HOL_BEFORE.taras)}), średni pobyt na Tarasie ${fmtInt(TARAS_MEAN_AFTER)} s. W tym samym świecie bez drzwi (Hol → Taras ${fmtNum(HOL_BEFORE.taras)}, pobyt na Tarasie ${fmtInt(TARAS_MEAN_AFTER)} s) zmiana Galerii wynosi średnio ${pts(NO_DOORS_GALERIA_MEAN)} ${PP} (symulacja ${fmtInt(DOORS_WORLDS)} światów). **Czy po otwarciu drzwi Galeria straci więcej, czy mniej?**`,
  input: { type: 'choice', options: [{ id: 'wiecej', text: 'straci więcej' }, { id: 'mniej', text: 'straci mniej albo zyska' }, { id: 'tyle', text: 'tyle samo' }] },
  hints: ['Drzwi działają w obie strony.', `Z Tarasu ${fmtPct(DOOR_TARAS.galeria)} wyjść prowadzi teraz do Galerii.`,
    `Galeria oddaje Tarasowi ${fmtPct(DOOR_GALERIA.taras)} swoich wyjść, ale dostaje ${fmtPct(DOOR_TARAS.galeria)} wyjść z Tarasu, gdzie trafia dużo graczy z Holu. Średnio: bez drzwi ${pts(NO_DOORS_GALERIA_MEAN)}, z drzwiami ${pts(DOORS_GALERIA_MEAN)} ${PP}.`],
  explanation: `Z drzwiami Galeria średnio zyskuje ok. ${pts(DOORS_GALERIA_MEAN)} ${PP}, a w tym samym świecie bez drzwi zmienia się średnio o ${pts(NO_DOORS_GALERIA_MEAN)} (symulacje po ${fmtInt(DOORS_WORLDS)} światów): z Tarasu ${fmtPct(DOOR_TARAS.galeria)} wyjść prowadzi teraz do Galerii. „Przeniesienie” trzeba sprawdzać strzałkami w obu kierunkach.`,
  demo: doorsDemo,
  reveal: (answer, state) => {
    const seed = (state as { seed: number }).seed, d = doorsCase(seed).d[GAL], n = noDoorsCase(seed).d[GAL];
    const here = d > n ? `w tym losowaniu ${pts(n)} → ${pts(d)}` : `w tym losowaniu wyjątkowo ${pts(n)} → ${pts(d)}`;
    const truthText = `straci mniej albo zyska: średnio ${pts(NO_DOORS_GALERIA_MEAN)} → ${pts(DOORS_GALERIA_MEAN)} ${PP} (${here})`;
    const spread = `W pojedynczym świecie z drzwiami zmiana bywa ujemna (w symulacji w ${fmtPct(DOORS_NEGATIVE_SHARE)} światów), dlatego porównujemy średnie.`;
    if (answer === 'mniej') return { truthText, verdict: 'trafione', comment: `Dobrze. Drzwi działają w obie strony: z Tarasu ${fmtPct(DOOR_TARAS.galeria)} wyjść prowadzi do Galerii. ${spread}` };
    if (answer === 'wiecej') return { truthText, verdict: 'daleko', comment: `Kusi, bo teraz gracze mogą przejść z Galerii na Taras. Ale z Tarasu ${fmtPct(DOOR_TARAS.galeria)} wyjść prowadzi z powrotem do Galerii. ${spread}` };
    return { truthText, verdict: 'daleko', comment: `Drzwi zmieniają przepływy w obie strony, więc udział Galerii się zmienia: średnio rośnie. ${spread}` };
  },
  samples: { correct: 'mniej', wrong: 'wiecej' },
};

// ───────────── 4. dobierz metodę ─────────────
const z4: MethodTask = {
  kind: 'dobierz-metode', id: '13.S3-z4', title: 'Która metoda do którego pytania',
  prompt: 'Do każdego pytania o build 1.7 dobierz metodę.',
  options: [{ id: 'sesje', label: 'tasowanie sesji między okresami' }, { id: 'wizyty', label: 'tasowanie wizyt' }, { id: 'probki', label: 'tasowanie próbek pozycji' }, { id: 'km', label: 'krzywa Kaplana–Meiera po wizytach' }],
  scenarios: [
    { id: 'a', text: 'Czy udział czasu na Tarasie się zmienił?', correct: 'sesje', why: 'Udział liczymy z sesji, a sesja to niezależna jednostka. Tasowanie wizyt albo próbek to [[pseudoreplikacja]]: wizyty i próbki jednej sesji są zależne.' },
    { id: 'b', text: 'Ile trwa typowy pobyt na Tarasie, skoro część wizyt urywa koniec sesji?', correct: 'km', why: 'Urwane wizyty to obserwacje „co najmniej tyle”: krzywa Kaplana–Meiera je uwzględnia, zwykła mediana nie.' },
    { id: 'c', text: 'Czy w wokselach przy punkcie widokowym jest więcej ruchu?', correct: 'sesje', why: 'Jak w lekcji 12.4: mapy sesji porównujemy, tasując całe sesje; tasowanie próbek pozycji udaje tysiące niezależnych obserwacji.' },
    { id: 'd', text: 'Czy przejścia Hol → Taras stały się częstsze?', correct: 'sesje', why: 'Odsetek wyjść liczymy z sesji; przejścia jednej sesji są zależne (ten sam gracz), więc tasujemy sesje, nie pojedyncze wizyty.' },
  ],
  hints: ['Najpierw pytanie: co jest niezależną jednostką?', 'Wizyty i próbki jednej sesji nie są niezależne. Urwane wizyty wymagają metody dla danych z urwaniem.', 'Trzy pytania o zmianę → tasowanie sesji; pytanie o czas pobytu z urwanymi wizytami → Kaplan–Meier.'],
  explanation: 'Każda zmiana między okresami: tasowanie sesji. Czas pobytu z urwanymi wizytami: Kaplan–Meier. Tasowanie wizyt i próbek to pseudoreplikacja.',
  samples: { correct: { a: 'sesje', b: 'km', c: 'sesje', d: 'sesje' }, wrong: { a: 'wizyty', b: 'km', c: 'probki', d: 'wizyty' } },
};

// ───────────── 5. znajdź błąd ─────────────
const F = DEF.facts, H = DEF.perm.half;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '13.S3-z5', title: 'Raport dla projektanta Galerii',
  prompt: 'Wskaż fragmenty raportu, które są błędne.',
  context: 'Raport dla projektanta Galerii.',
  segments: [
    { id: 's1', text: `Na mapie minut Taras urósł ${krotnie(F.minRaw.zone[TAR] / F.minB.zone[TAR])}.`, isError: true,
      why: `Mapa minut zawiera sesję testera. Udział czasu gry Tarasu: ${pct1(F.sB[TAR])} → ${pct1(F.sA[TAR])}, czyli ${krotnie(F.sA[TAR] / F.sB[TAR])}.` },
    { id: 's2', text: `Udział Galerii spadł o ${fmtFixed(-F.d[GAL], 1)} ${PP} (przedział z tasowania sesji nie zawiera zera).`, isError: false,
      why: `Zgadza się: ${pts(F.d[GAL])} ± ${fmtFixed(H[GAL], 1)}, a po poprawce Holma Galeria zostaje istotna.` },
    { id: 's3', text: 'Gracze przechodzą z Galerii na Taras.', isError: true, why: 'Galeria i Taras nie mają wspólnych drzwi. Zmiana siedzi w wyborach w Holu.' },
    { id: 's4', text: `Warsztat stracił ${fmtFixed(-F.d[WAR], 1)} ${PP}, bo gracze rzadziej docierają do niego przez Galerię.`, isError: false,
      why: 'Zgadza się: do Warsztatu dochodzi się głównie przez Galerię, a do Galerii wchodzi mniej graczy z Holu.' },
    { id: 's5', text: `Mediana pobytu na Tarasie: ${sec1(F.wA.naive)} (z zakończonych wizyt).`, isError: true,
      why: `Pominięto wizyty urwane końcem sesji. Mediana Kaplana–Meiera: ${sec1(F.wA.km)}.` },
  ],
  correctReasoning: `Taras zyskał ${fmtFixed(F.d[TAR], 1)} ${PP} udziału czasu gry (${pct1(F.sB[TAR])} → ${pct1(F.sA[TAR])}), bez sesji testera. Galeria straciła istotnie, bo w Holu rzadziej się ją wybiera; Warsztat — bo dochodzi się do niego przez Galerię. Mediana pobytu na Tarasie z Kaplana–Meiera: ${sec1(F.wB.km)} → ${sec1(F.wA.km)}.`,
  hints: ['Co mierzy mapa minut i co w niej siedzi?', 'Sprawdź drzwi na planie: którędy da się przejść z Galerii?', 'Co zrobić z wizytami, które urwał koniec sesji?'],
  explanation: 'Błędne są trzy fragmenty: mapa minut z testerem, przejście bez drzwi i mediana bez urwanych wizyt.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s1', 's2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
