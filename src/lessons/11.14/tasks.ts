import { fmtFixed, fmtNum, fmtSigned } from '../../engine/format';
import { makeEnv } from '../../engine/env';
import type { CaseStudyTask, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { DEFAULT_SEED_X, DEPLOY, K_DEFAULT, MEASURE, P_LIMIT, TRUE_EFFECT, WORLD0, loadVerdict, rnd } from './model';
import { rowsOf, stateOf, type SandboxState } from './sandbox';
import { F_TASK, teczkaScene } from './scene';

const n1 = (x: number): string => fmtFixed(x, 1), n2 = (x: number): string => fmtNum(x, 2);

// ── 1: studium — dźwięk w Galerii ──
export const S_GAL = -2.0, S_TARAS = -0.7, S_LEFT = rnd(S_GAL - S_TARAS, 2), S_CI = [-3.1, -0.9];
const studium: CaseStudyTask = {
  kind: 'studium', id: '11.14-z1', title: 'Zaplanuj trzy sprawdziany',
  intro: `Nowy dźwięk przestrzenny w Galerii wdrożono dla wszystkich graczy w czwartek. Przerwany szereg dziennego czasu sesji w Galerii: ${n1(S_GAL)} min (95%: od ${n1(S_CI[0])} do ${n1(S_CI[1])}). W tym samym tygodniu ruszyła kampania reklamowa całej Stacji.`,
  prompt: 'Zaplanuj sprawdziany dla wniosku o dźwięku i policz, co zostaje po odjęciu kampanii.',
  hints: ['Zacznij od zagrożeń: co jeszcze zmieniło się w tym tygodniu?', 'Kampania działa w całej Stacji i przyprowadza nowych graczy.', 'Etapy: wybór sprawdzianów, zły wynik dla każdego, rachunek z grupą placebo.'],
  explanation: 'Dobre sprawdziany celują w konkretne zagrożenia: kampanię (grupa placebo), skład graczy (metryka placebo) i samą metodę (fałszywa data).',
  stages: [
    {
      kind: 'wybor', id: '11.14-z1a', title: 'Trzy sprawdziany', multiple: true,
      prompt: 'Wybierz trzy sprawdziany najbardziej przydatne dla tego wniosku.',
      options: [
        { id: 'taras', text: 'grupa placebo: czas sesji w Tarasie (dźwięk się nie zmienił, kampania tak)', correct: true, why: 'Taras widzi kampanię, a nie widzi dźwięku. Pokaże, ile zrobiła sama kampania.' },
        { id: 'nowi', text: 'metryka placebo: liczba nowych graczy w Galerii na dzień', correct: true, why: 'Dźwięk nie przyprowadza nowych graczy, kampania tak. Skok tej metryki zdradzi zmianę składu.' },
        { id: 'data', text: 'fałszywa data w okresie „przed”', correct: true, why: 'Sprawdza metodę: czy przerwany szereg znajduje skoki dwóch minut tam, gdzie ich nie było.' },
        { id: 'dawka', text: 'dawka–efekt', correct: false, why: 'Kusi, bo to mocny sprawdzian przyczyny. Ale dźwięk wdrożono dla wszystkich naraz: nie ma dawek do porównania.' },
        { id: 'test', text: 'analiza wrażliwości na wybór testu t czy permutacyjnego', correct: false, why: 'Kusi, bo to też analiza wrażliwości. Ale zmiana testu zmienia wynik niewiele i nie atakuje ani kampanii, ani składu graczy.' },
        { id: 'tydzien', text: 'ten sam model na tygodniu po', correct: false, why: 'Kusi, bo wygląda na drugą analizę. Ale to powtórzenie tej samej analizy na części tych samych danych; kampania psuje ją tak samo.' },
      ],
      hints: ['Każdy sprawdzian powinien celować w inne zagrożenie.', 'Dwa zagrożenia przychodzą z kampanią: zdarzenie w całej Stacji i nowi gracze.', 'Taras (kampania bez dźwięku), nowi gracze (skład), fałszywa data (metoda).'],
      explanation: 'Taras odpowiada na kampanię, liczba nowych graczy na zmianę składu, fałszywa data na pytanie o metodę.',
      samples: { correct: ['taras', 'nowi', 'data'], wrong: ['taras', 'nowi', 'dawka'] },
    },
    {
      kind: 'dobierz-metode', id: '11.14-z1b', title: 'Co obaliłoby wniosek',
      prompt: 'Dla każdego sprawdzianu wybierz wynik, który obaliłby wniosek „dźwięk skrócił sesje”. Zapisujemy go przed liczeniem.',
      options: [{ id: 'podobny', label: 'skok podobny jak w Galerii' }, { id: 'wyrazny', label: 'wyraźny skok' }, { id: 'wiele', label: 'choć jedna data ze skokiem ≥ 2 min' }],
      scenarios: [
        { id: 'taras', text: 'grupa placebo: czas sesji w Tarasie', correct: 'podobny', why: 'Jeśli Taras bez dźwięku spadł prawie tyle co Galeria, spadek zrobiła kampania.' },
        { id: 'nowi', text: 'liczba nowych graczy w Galerii', correct: 'wyrazny', why: 'Wyraźny skok nowych graczy znaczy zmianę składu: nowi grają krócej, więc średnia spada bez udziału dźwięku.' },
        { id: 'data', text: 'fałszywa data w okresie „przed”', correct: 'wiele', why: `Jeśli choć jedna udawana data daje skok dwóch minut, to przy kilkudziesięciu datach wartość p przekracza ${n2(P_LIMIT)}: metoda widzi efekty tam, gdzie ich nie ma.` },
      ],
      hints: ['Zły wynik to taki, który pasowałby do innego wyjaśnienia niż dźwięk.', 'Grupa placebo „zawodzi”, gdy zachowuje się jak grupa ze zmianą.', 'Taras: podobny skok; nowi gracze: wyraźny skok; fałszywa data: choć jedna data ze skokiem ≥ 2 min.'],
      explanation: 'Każdy zły wynik wskazuje inne wyjaśnienie: kampanię, skład albo słabość metody.',
      samples: { correct: { taras: 'podobny', nowi: 'wyrazny', data: 'wiele' }, wrong: { taras: 'wyrazny', nowi: 'podobny', data: 'wiele' } },
    },
    {
      kind: 'liczbowe', id: '11.14-z1c', title: 'Ile zostaje na dźwięk', unit: 'min',
      prompt: `Taras pokazał skok ${n1(S_TARAS)} min (kampania). Ile zostaje na dźwięk, jeśli kampania działała w obu strefach tak samo?`,
      answer: S_LEFT, tolerance: 0.05, answerText: `${n1(S_LEFT)} min`,
      mistakes: [
        { value: rnd(S_GAL + S_TARAS, 2), message: 'Skok Tarasu został odjęty w złą stronę: kampania skróciła sesje, więc jej część trzeba z wyniku Galerii usunąć, a nie dołożyć.' },
        { value: S_GAL, message: 'To cały skok Galerii, razem z kampanią.' },
        { value: S_TARAS, message: 'To skok Tarasu, czyli sama kampania.' },
      ],
      hints: ['Galeria = dźwięk + kampania; Taras = sama kampania.', 'Od skoku Galerii odejmij skok Tarasu.', `${n1(S_GAL)} − (${n1(S_TARAS)}) = ${n1(S_LEFT)} min`],
      solution: [`efekt dźwięku ≈ skok w Galerii − skok w Tarasie = ${n1(S_GAL)} − (${n1(S_TARAS)}) = ${n1(S_LEFT)} min`],
      explanation: 'Grupa placebo pokazuje część wspólną (kampanię); po jej odjęciu zostaje to, co zrobił dźwięk, o ile kampania działała w obu strefach tak samo.',
      samples: { correct: fmtNum(S_LEFT, 1), wrong: fmtNum(rnd(S_GAL + S_TARAS, 2), 1) },
    },
  ],
};

// ── 2: ukryta cecha ──
export const Z2 = { jump: -0.9, se: 0.2, mult: 2, strength: 2 };
const Z2_THR = rnd(Math.abs(Z2.jump) - Z2.mult * Z2.se, 2), Z2_ANS = rnd((Z2_THR / Z2.strength) * 100, 1);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.14-z2', title: 'Jak silna musiałaby być cecha', unit: '%',
  prompt: `Skok ${n1(Z2.jump)} ms, błąd ${n1(Z2.se)} ms, mnożnik ${Z2.mult}. Ukryta cecha dokłada ${Z2.strength} ms do czasu klatki. O ile punktów procentowych musiałby zmienić się jej udział między okresami, żeby wniosek „build skrócił klatkę” przestał się trzymać?`,
  answer: Z2_ANS, tolerance: 0.5, answerText: `${fmtNum(Z2_ANS)} punktów procentowych`,
  mistakes: [
    { value: rnd((Math.abs(Z2.jump) / Z2.strength) * 100, 1), message: 'Bez odjęcia niepewności: wniosek upada wcześniej, bo przedział dotyka zera, zanim obciążenie zje cały skok.' },
    { value: rnd(((Math.abs(Z2.jump) - Z2.se) / Z2.strength) * 100, 1), message: 'Próg policzony z mnożnikiem 1 zamiast podanego.' },
  ],
  hints: ['Najpierw próg: |skok| − mnożnik × błąd.', `Próg wynosi ${n2(Z2_THR)} ms.`, `${n2(Z2_THR)} / ${Z2.strength} = ${n2(Z2_THR / Z2.strength)}, czyli ${fmtNum(Z2_ANS)} punktów`],
  solution: [`próg = |skok| − mnożnik × błąd = ${n1(Math.abs(Z2.jump))} − ${Z2.mult} × ${n1(Z2.se)} = ${n1(Z2_THR)} ms`, `zmiana udziału = próg / siła cechy = ${n1(Z2_THR)} / ${Z2.strength} = ${n2(Z2_THR / Z2.strength)}, czyli ${fmtNum(Z2_ANS)} punktów procentowych`],
  explanation: `Obciążenie = siła × nierównowaga. Wniosek upada, gdy obciążenie dosięgnie progu, czyli gdy koniec przedziału bliższy zera (tu ${n1(Z2.jump)} + ${Z2.mult} × ${n1(Z2.se)} = ${n1(Z2.jump + Z2.mult * Z2.se)} ms) dotknie zera.`,
  samples: { correct: `${fmtNum(Z2_ANS)}%`, wrong: `${fmtNum(rnd((Math.abs(Z2.jump) / Z2.strength) * 100, 1))}%` },
};

// ── 3: predykcja na scenie: zmiana pomiaru czasu ładowania ──
const MEASURE_CFG = { ...WORLD0, measure: true };
const LOAD_TRUTH = stateOf(makeEnv(DEFAULT_SEED_X, {}), MEASURE_CFG, K_DEFAULT).ch.load.level;
const z3: PredictTask = {
  kind: 'predykcja', id: '11.14-z3', title: 'Metryka placebo po zmianie pomiaru',
  prompt: `W dniu ${DEPLOY} wszedł build, który ma skrócić klatkę o ${fmtNum(-TRUE_EFFECT, 1)} ms. Tego samego dnia zmienił się zapis czasu ładowania w telemetrii: od tego dnia każdy pomiar ładowania jest dłuższy o ${fmtNum(MEASURE, 1)} s. **Jaki skok pokaże metryka placebo „czas ładowania”?** Ustaw suwak (sekundy).`,
  input: { type: 'slider', min: -1, max: 1, step: 0.05, unit: 's', format: (v) => `${fmtSigned(v, 2)} s` },
  hints: [`Metryka placebo nie wie o buildzie, ale wie o wszystkim innym, co zmieniło się w dniu ${DEPLOY}.`, `Zmiana zapisu dodaje stałą wartość do każdego dnia od dnia ${DEPLOY}, a build ładowania nie dotyka.`, `Skok ≈ zmiana zapisu + szum. Zmiana zapisu to ${fmtSigned(MEASURE, 1)} s; szum przesuwa wynik zwykle o kilka setnych, czasem o dwie dziesiąte.`],
  explanation: 'Metryka placebo skacze mniej więcej o wielkość zmiany zapisu. Gdy zawodzi, to nie dlatego, że build działa na ładowanie, tylko dlatego, że w dniu wdrożenia zmienił się zapis telemetrii. Trzeba sprawdzić, czy ta sama zmiana nie dotknęła czasu klatki (lekcja 11.4).',
  demo: {
    params: [],
    init: (env) => stateOf(env, MEASURE_CFG, K_DEFAULT),
    view: (s: SandboxState) => teczkaScene(F_TASK, { kind: 'series', rows: rowsOf(s, ['load'], true) }, null, null, 'Czas ładowania Areny dzień po dniu; przerywana kreska to dzień wdrożenia.'),
  },
  reveal: (answer, state) => {
    const st = state as SandboxState, truth = st.ch.load.level, g = Number(answer), verdict = loadVerdict(g, truth);
    const start = verdict === 'trafione'
      ? (Math.abs(g - truth) <= 0.15 + 1e-9 ? 'Dobrze odczytane. ' : `Twój rachunek to sama zmiana zapisu (${fmtSigned(MEASURE, 1)} s); szum w tym losowaniu przesunął wynik do ${fmtSigned(truth, 2)} s. `)
      : Math.abs(g) < 0.1 ? 'Metryka placebo nie musi stać w miejscu: wystarczy, że w dniu wdrożenia zmieni się coś poza buildem. ' : '';
    const end = st.ch.pass.ladowanie
      ? 'W tym losowaniu szum zasłonił zmianę zapisu i karta przeszła: sprawdzian może przeoczyć zakłócenie, więc „przeszedł” nie znaczy „nic się nie stało”.'
      : 'Karta zawiodła nie dlatego, że build działa na ładowanie, tylko dlatego, że zmienił się zapis telemetrii. Trzeba sprawdzić, czy ta sama zmiana nie dotknęła czasu klatki.';
    return { truthText: `${fmtSigned(truth, 2)} s`, verdict, comment: start + end };
  },
  samples: { correct: rnd(LOAD_TRUTH, 2), wrong: 0 },
};

// ── 4: dawka–efekt z dwóch punktów ──
export const Z4 = { d1: 20, e1: -0.3, d2: 80, e2: -1.2 };
const Z4_ANS = rnd((Z4.e2 - Z4.e1) / ((Z4.d2 - Z4.d1) / 100), 2);
const z4: NumericTask = {
  kind: 'liczbowe', id: '11.14-z4', title: 'Nachylenie dawki', unit: 'ms',
  prompt: `Wdrożenie stopniowe w Tunelu: przy ${Z4.d1}% sesji z buildem zmiana średniej ${n1(Z4.e1)} ms, przy ${Z4.d2}% ${n1(Z4.e2)} ms. Jakie jest nachylenie prostej przez te dwa punkty (ms na 100% wdrożenia)?`,
  answer: Z4_ANS, tolerance: 0.05, answerText: `${n1(Z4_ANS)} ms na 100% wdrożenia`,
  mistakes: [
    { value: rnd(Z4.e2 - Z4.e1, 2), message: 'To różnica efektów bez dzielenia przez zmianę dawki.' },
    { value: Z4.e2, message: `To wartość przy ${Z4.d2}%, a nie nachylenie.` },
  ],
  hints: ['Nachylenie = zmiana efektu / zmiana dawki.', `Zmiana efektu: ${n1(Z4.e2)} − (${n1(Z4.e1)}) = ${n1(rnd(Z4.e2 - Z4.e1, 2))} ms; zmiana dawki: ${n1((Z4.d2 - Z4.d1) / 100)} (czyli ${Z4.d2 - Z4.d1} punktów).`, `${n1(rnd(Z4.e2 - Z4.e1, 2))} / ${n1((Z4.d2 - Z4.d1) / 100)} = ${n1(Z4_ANS)} ms na 100%`],
  solution: [`nachylenie = (efekt przy dawce 2 − efekt przy dawce 1) / (dawka 2 − dawka 1) = (${n1(Z4.e2)} − (${n1(Z4.e1)})) / (${n1(Z4.d2 / 100)} − ${n1(Z4.d1 / 100)})`, `${n1(rnd(Z4.e2 - Z4.e1, 2))} / ${n1((Z4.d2 - Z4.d1) / 100)} = ${n1(Z4_ANS)} ms na 100% wdrożenia`],
  explanation: `Przy 0% prosta daje ${n1(Z4.e1)} + ${n1(-Z4_ANS)} × ${n1(Z4.d1 / 100)} = ${fmtFixed(rnd(Z4.e1 - Z4_ANS * (Z4.d1 / 100), 2), 1)}: bez buildu brak zmiany, tak jak powinno być, gdy efekt robi build.`,
  samples: { correct: fmtNum(Z4_ANS, 1), wrong: fmtNum(rnd(Z4.e2 - Z4.e1, 2), 1) },
};

// ── 5: znajdź błąd ──
export const Z5 = { jump: 0.5, hol: 0.4, fake: 0.2 };
const Z5_LEFT = rnd(Z5.jump - Z5.hol, 2), s1 = (x: number): string => fmtFixed(x, 1);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.14-z5', title: 'Raport o ładowaniu Tunelu',
  prompt: 'Które fragmenty raportu są błędne?',
  context: `Raport: build 1.8 skrócił ładowanie Tunelu o ${s1(Z5.jump)} s (przerwany szereg).`,
  segments: [
    { id: 's1', text: `Fałszywe daty w okresie „przed”: żadna nie dała skoku powyżej ${s1(Z5.fake)} s.`, isError: false, why: 'Dobrze: metoda nie znajduje skoków tam, gdzie ich nie było.' },
    { id: 's2', text: `Grupa placebo Hol też skróciła ładowanie o ${s1(Z5.hol)} s, ale Hol ma inne zasoby, więc to nie ma znaczenia.`, isError: true, why: `Hol, którego build nie dotyczy, pokazuje prawie ten sam skok. Coś innego zadziałało w całej Stacji; efekt buildu to raczej ok. ${s1(Z5.jump)} − ${s1(Z5.hol)} = ${s1(Z5_LEFT)} s.` },
    { id: 's3', text: 'Wynik jest stabilny przy oknach 14, 21 i 28 dni.', isError: false, why: 'Dobrze: analiza wrażliwości na okno przeszła.' },
    { id: 's4', text: 'Skoro cztery z pięciu sprawdzianów przeszły, wniosek jest udowodniony.', isError: true, why: 'Sprawdziany się nie uśredniają. Liczy się, który zawiódł i dlaczego, a te, które przeszły, niczego nie dowodzą.' },
  ],
  correctReasoning: `Fałszywe daty i okno przeszły, ale grupa placebo zawiodła: Hol skrócił ładowanie o ${s1(Z5.hol)} s bez buildu. Efekt buildu po odjęciu Holu to ok. ${s1(Z5_LEFT)} s, a wniosek trzeba opisać jako niepewny, dopóki nie wiadomo, co zadziałało w całej Stacji.`,
  hints: ['Co mówi skok w strefie, której build nie dotyczy?', 'Czy sprawdziany można policzyć jak głosy?', 'Błędne: zlekceważony Hol (s2) i „cztery z pięciu, więc udowodnione” (s4).'],
  explanation: 'Zawiedziona grupa placebo to najważniejsza informacja w tym raporcie, a sprawdziany, które przeszły, nie dowodzą wniosku.',
  samples: { correct: ['s2', 's4'], wrong: ['s4'] },
};

export const tasks: Task[] = [studium, z2, z3, z4, z5];
