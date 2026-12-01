import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Color, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { CFG3_TASK, DEFAULT_SEED_X, andVerdict, reportChance, reportedOf, stats3, worldsOf, type World3 } from './model';
import { F_TASK, LOAD_HI, LOAD_LO, flatScene } from './scene';

// ───────────── 1. studium: co kontrolować ─────────────
const stage1: ChoiceTask = {
  kind: 'wybor', id: '11.5-z1-e1', title: 'Samouczek i powrót', multiple: true,
  prompt: 'X = nowy samouczek (pokazywany nowym graczom i części weteranów, którzy go włączą), Y = powrót następnego dnia. Strzałki: staż → samouczek, staż → powrót, samouczek → ukończone zadanie → powrót. **Które zmienne kontrolować, żeby poznać efekt samouczka na powrót?** Zaznacz wszystkie potrzebne.',
  options: [
    { id: 'staz', text: 'staż gracza', correct: true, why: 'Staż wpływa i na to, kto widzi samouczek, i na powrót: to zmienna zakłócająca. Bez kontroli samouczek dostaje „zasługę” nowicjuszy albo weteranów.' },
    { id: 'zadanie', text: 'ukończone zadanie', correct: false, why: 'Kusi, bo zadanie mocno wiąże się z powrotem. Ale leży na drodze samouczek → zadanie → powrót: to pośrednik, a jego kontrola zjada część efektu.' },
    { id: 'nic', text: 'nic', correct: false, why: 'Kusi, bo samouczek to jedna kolumna. Ale staż prowadzi strzałkami i do samouczka, i do powrotu, więc bez kontroli zostaje fałszywa droga.' },
  ],
  hints: ['Szukaj zmiennej, z której wychodzą strzałki i do X, i do Y.', 'Staż wpływa na samouczek i na powrót. Ukończone zadanie leży między samouczkiem a powrotem.', 'Staż: zmienna zakłócająca, kontrolować. Ukończone zadanie: pośrednik, nie kontrolować przy pytaniu o efekt całkowity.'],
  explanation: 'Kontrolujemy tylko staż (zmienna zakłócająca). Ukończone zadanie jest pośrednikiem, więc do pytania o cały efekt samouczka zostaje bez kontroli.',
  samples: { correct: ['staz'], wrong: ['staz', 'zadanie'] },
};
const stage2: ChoiceTask = {
  kind: 'wybor', id: '11.5-z1-e2', title: 'Build i długość sesji',
  prompt: 'X = build 1.6 (przydzielony skrótem identyfikatora), Y = długość sesji. Strzałki: build → liczba przycięć → długość sesji, sprzęt → liczba przycięć, sprzęt → długość sesji. **Co kontrolować, żeby poznać efekt buildu na długość sesji?**',
  options: [
    { id: 'nic-sprzet', text: 'nic albo tylko sprzęt', correct: true, why: 'Przydział skrótem jest jak losowanie: sprzęt nie wpływa na build, więc nie ma fałszywej drogi. Kontrola sprzętu nie szkodzi i może zawęzić przedział (lekcja 11.13), ale średnio nie zmienia wyniku.' },
    { id: 'przyciecia', text: 'liczbę przycięć', correct: false, why: 'Kusi, bo przycięcia „tłumaczą” długość sesji. Ale build działa właśnie przez przycięcia: to pośrednik, a kontrola zjada efekt.' },
    { id: 'przyciecia-sprzet', text: 'liczbę przycięć i sprzęt', correct: false, why: 'Kusi, bo „więcej kontroli to czyściej”. Sprzęt nie szkodzi, ale przycięcia są pośrednikiem i zjadają efekt.' },
    { id: 'wszystko', text: 'wszystko, co mamy', correct: false, why: 'Kusi, bo to rada kolegi. Ale „wszystko” obejmuje pośrednika (przycięcia).' },
  ],
  hints: ['Sprawdź, czy do buildu prowadzi jakakolwiek strzałka.', 'Build przydzielono skrótem identyfikatora, więc nic na niego nie wpływa. Przycięcia leżą między buildem a długością sesji.', 'Fałszywej drogi nie ma, a przycięcia to pośrednik: nie kontrolujemy niczego albo tylko sprzęt (dla precyzji).'],
  explanation: 'Wystarczy nic albo sam sprzęt. Losowy przydział zamyka fałszywe drogi, a przycięcia są pośrednikiem i nie wolno ich kontrolować.',
  samples: { correct: ['nic-sprzet'], wrong: ['przyciecia'] },
};
const stage3: ChoiceTask = {
  kind: 'wybor', id: '11.5-z1-e3', title: 'Przycięcia i awaria', multiple: true,
  prompt: 'X = przycięcia, Y = awaria. Strzałki: sprzęt → przycięcia, sprzęt → awaria, przycięcia → zgłoszenie, awaria → zgłoszenie. **Które zmienne kontrolować, żeby poznać efekt przycięć na awarię?** Zaznacz wszystkie potrzebne.',
  options: [
    { id: 'sprzet', text: 'sprzęt', correct: true, why: 'Sprzęt wpływa i na przycięcia, i na awarię: to zmienna zakłócająca. Kontrolujemy go na wszystkich sesjach, nie tylko na zgłoszonych.' },
    { id: 'zgloszenie', text: 'zgłoszenie', correct: false, why: 'Kusi, bo zgłoszenia wiążą się z obiema zmiennymi. Ale strzałki z przycięć i z awarii zderzają się w zgłoszeniu: to zderzak, a kontrola tworzy fałszywy związek.' },
    { id: 'nic', text: 'nic', correct: false, why: 'Kusi, bo X i Y to dwie kolumny jednej tabeli. Ale sprzęt prowadzi do obu, więc zostaje fałszywa droga.' },
  ],
  hints: ['Jedna zmienna jest wspólną przyczyną, inna wspólnym skutkiem.', 'Sprzęt wpływa na obie badane zmienne. W zgłoszeniu spotykają się strzałki z obu.', 'Kontrolować sprzęt (zakłócająca). Nie kontrolować ani nie filtrować zgłoszenia (zderzak): analiza na wszystkich sesjach.'],
  explanation: 'Kontrolujemy sprzęt, a zgłoszenie zostawiamy w spokoju: to zderzak. Analizę robimy na wszystkich sesjach.',
  samples: { correct: ['sprzet'], wrong: ['sprzet', 'zgloszenie'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '11.5-z1', title: 'Trzy diagramy: co kontrolować',
  intro: 'Trzy analizy, każda z diagramem opisanym słowami. W każdej zdecyduj, które zmienne kontrolować, żeby poznać efekt X na Y.',
  prompt: 'Dla trzech diagramów wybierz zmienne do kontroli.',
  hints: ['Szukaj wspólnych przyczyn, pośredników i wspólnych skutków.', 'Wspólną przyczynę kontrolujemy, pośrednika i zderzak nie.', 'Etap 1: staż. Etap 2: nic albo tylko sprzęt. Etap 3: sprzęt, na wszystkich sesjach.'],
  explanation: 'Za każdym razem decyzję daje rola zmiennej w diagramie, a nie to, że jest w tabeli.',
  stages: [stage1, stage2, stage3],
};

// ───────────── 2. liczbowe: kontrola sprzętu w Galerii ─────────────
export const Z2 = { weakShare: 0.4, weakHigh: 24.0, weakLow: 22.5, strongHigh: 17.0, strongLow: 15.8 } as const;
const dW = Z2.weakHigh - Z2.weakLow, dS = Z2.strongHigh - Z2.strongLow, sS = 1 - Z2.weakShare;
export const Z2_ANSWER = Z2.weakShare * dW + sS * dS;
const f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.5-z2', title: 'Wpływ tekstur po kontroli sprzętu', unit: 'ms',
  prompt: `Galeria. Słaby sprzęt (${fmtPct(Z2.weakShare)} sesji): wysokie tekstury ${f1(Z2.weakHigh)} ms, niskie ${f1(Z2.weakLow)} ms. Mocny sprzęt (${fmtPct(sS)} sesji): wysokie ${f1(Z2.strongHigh)} ms, niskie ${f1(Z2.strongLow)} ms. **Ile wynosi wpływ wysokich tekstur po kontroli sprzętu** (wagi = udziały sprzętu we wszystkich sesjach), w ms?`,
  answer: Z2_ANSWER, tolerance: 0.005, answerText: `${f2(Z2_ANSWER)} ms`,
  mistakes: [
    { value: (dW + dS) / 2, tolerance: 0.005, message: 'To zwykła średnia dwóch różnic. Warstwy mają różne udziały, więc potrzebne są wagi.' },
    { value: sS * dW + Z2.weakShare * dS, tolerance: 0.005, message: 'Wagi są zamienione: słaby sprzęt to mniejsza część sesji.' },
  ],
  hints: ['Najpierw policz różnicę „wysokie − niskie” w każdej warstwie sprzętu.', `Różnice wynoszą ${f1(dW)} ms (słaby) i ${f1(dS)} ms (mocny).`,
    `efekt = ${fmtNum(Z2.weakShare)} × (${f1(Z2.weakHigh)} − ${f1(Z2.weakLow)}) + ${fmtNum(sS)} × (${f1(Z2.strongHigh)} − ${f1(Z2.strongLow)}) = ${fmtNum(Z2.weakShare)} × ${f1(dW)} + ${fmtNum(sS)} × ${f1(dS)} = ${f2(Z2.weakShare * dW)} + ${f2(sS * dS)} = ${f2(Z2_ANSWER)} ms`],
  solution: [
    'efekt po kontroli = suma po warstwach (udział warstwy × różnica w warstwie)',
    `= ${fmtNum(Z2.weakShare)} × (${f1(Z2.weakHigh)} − ${f1(Z2.weakLow)}) + ${fmtNum(sS)} × (${f1(Z2.strongHigh)} − ${f1(Z2.strongLow)})`,
    `= ${fmtNum(Z2.weakShare)} × ${f1(dW)} + ${fmtNum(sS)} × ${f1(dS)} = ${f2(Z2.weakShare * dW)} + ${f2(sS * dS)} = ${f2(Z2_ANSWER)} ms`,
  ],
  explanation: 'Sprzęt jest zmienną zakłócającą, więc porównujemy tekstury wewnątrz warstw i łączymy różnice średnią ważoną udziałami warstw.',
  samples: { correct: f2(Z2_ANSWER), wrong: f2((dW + dS) / 2) },
};

// ───────────── 3. predykcja: filtr „i” ─────────────
interface DemoAnd { w: World3; rep: boolean[]; corr: number; n: number }
const initAnd = (env: Parameters<typeof worldsOf>[0]): DemoAnd => {
  const w = worldsOf(env).w3, rep = reportedOf(w, CFG3_TASK), s = stats3(w, rep);
  return { w, rep, corr: s.rep.corr, n: s.rep_n };
};
const SAMPLE_AND = initAnd(makeEnv(DEFAULT_SEED_X, {})).corr;
const z3: PredictTask = {
  kind: 'predykcja', id: '11.5-z3', title: 'Filtr „oba wysokie”',
  prompt: `Świat 3, ale zgłoszenie wysyła się dopiero wtedy, gdy ładowanie przekracza ${fmtNum(CFG3_TASK.thrLoad)} s **i** klatka przekracza ${fmtNum(CFG3_TASK.thrFrame)} ms (z rozkładów ok. ${fmtPct(reportChance(CFG3_TASK))} sesji). Zgłoszone sesje są obwiedzione na scenie. **Jaka będzie korelacja ładowania i klatki wśród zgłoszonych?**`,
  input: { type: 'slider', min: -1, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
  hints: ['Narysuj w myślach kształt obszaru, który przepuszcza filtr.', 'Filtr „oba wysokie” wycina prostokąt w prawym górnym rogu chmury.', 'W prostokącie każda wartość ładowania ma ten sam zakres klatki, więc niezależność zostaje: korelacja bliska zera.'],
  explanation: 'Filtr „i” wycina prostokąt, a w prostokącie niezależne zmienne zostają niezależne. Związek tworzy filtr, w którym jedna wartość może „zastąpić” drugą (reguła „lub”, suma, wynik łączny). W praktyce nie wiadomo, jaką regułą zgłaszają gracze, więc zasada brzmi: nie filtruj po zderzaku.',
  demo: {
    params: [],
    init: initAnd,
    view: (d: DemoAnd) => flatScene(F_TASK, [{
      id: 'p', box: [-7.6, 8.8, -5.6, 5.4], xDom: [LOAD_LO, LOAD_HI], yAxis: true, xTitle: 'czas ładowania [s]',
      xTicks: [2, 4, 6, 8, 10].map((v) => ({ v, label: String(v) })),
      points: d.w.ms.map((v, i) => ({ key: `c${i}`, x: Math.min(LOAD_HI, Math.max(LOAD_LO, d.w.load[i])), y: v, color: (d.rep[i] ? 'accent' : 'neutral') as Color, opacity: d.rep[i] ? 0.9 : 0.25 })),
      segs: [
        { key: 'pl', a: [CFG3_TASK.thrLoad, CFG3_TASK.thrFrame], b: [LOAD_HI, CFG3_TASK.thrFrame], color: 'muted', dashed: true, width: 2 },
        { key: 'pk', a: [CFG3_TASK.thrLoad, CFG3_TASK.thrFrame], b: [CFG3_TASK.thrLoad, 32], color: 'muted', dashed: true, width: 2 },
      ],
      labels: [],
    }], 'Obwiedzione punkty: sesje ze zgłoszeniem (ładowanie i klatka powyżej progów).'),
  },
  reveal: (answer, state) => {
    const d = state as DemoAnd, g = Number(answer), v = andVerdict(g, d.corr);
    return { truthText: `korelacja ${fmtFixed(d.corr, 2)} wśród ${fmtInt(d.n)} zgłoszonych sesji`, verdict: v,
      comment: g <= -0.45 ? 'Nie każdy filtr po zderzaku daje ten sam związek. Prostokąt „oba wysokie” zostawia niezależność; związek tworzy reguła „lub”.'
        : v === 'trafione' ? 'Dobrze. W prostokącie każda wartość ładowania ma ten sam zakres klatki. Mimo to zasada zostaje: nie filtruj po zderzaku, bo reguły zgłoszeń zwykle nie znamy.'
          : 'Prawda jest bliska zera: prostokąt nie łączy ładowania z klatką. Odchyłka w danych to rozrzut przy mało licznej grupie.' };
  },
  samples: { correct: Math.round(SAMPLE_AND * 20) / 20, wrong: -0.6 },
};

// ───────────── 4. znajdź błąd ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.5-z4', title: 'Menedżer zasobów i ładowanie Tunelu',
  prompt: 'Analityk opisuje plan analizy. **Wskaż błędne fragmenty.**',
  context: 'Pytanie: czy nowy menedżer zasobów (build 1.6, przydzielony graczom skrótem identyfikatora) skrócił czas ładowania Tunelu?',
  segments: [
    { id: 's1', text: 'Porównuję graczy z buildem 1.6 i z buildem 1.5 w tym samym tygodniu.', isError: false, why: 'Dobrze: przydział skrótem i ten sam tydzień wyrównują kalendarz i skład.' },
    { id: 's2', text: 'W modelu kontroluję klasę sprzętu, bo wpływa na ładowanie.', isError: false, why: 'Dobrze: sprzęt jest sprzed zmiany, kontrola nie szkodzi i zawęża przedział.' },
    { id: 's3', text: 'Kontroluję też liczbę doczytań zasobów w sesji — to przecież ona decyduje o czasie ładowania.', isError: true, why: 'Błąd: menedżer działa właśnie przez liczbę doczytań. To pośrednik, a kontrola zjada efekt.' },
    { id: 's4', text: 'Biorę tylko sesje, w których gracz dotarł do Areny, bo tam liczy się Tunel.', isError: true, why: 'Błąd: dotarcie do Areny może zależeć od czasu ładowania i od buildu. To filtr po skutku (zderzak).' },
  ],
  correctReasoning: 'Porównać build 1.6 z buildem 1.5 w tym samym tygodniu, kontrolować sprzęt (dla precyzji), nie kontrolować liczby doczytań (pośrednik) i wziąć wszystkie sesje, a nie tylko te, które dotarły do Areny.',
  hints: ['Szukaj zmiennej, która dzieje się po zmianie i leży na drodze do wyniku.', 'Pomyśl, od czego zależy, czy sesja dotrze do Areny.', 'Błędne są: kontrola liczby doczytań (pośrednik) i filtr „dotarł do Areny” (zderzak).'],
  explanation: 'Liczba doczytań to droga, którą działa menedżer, a dotarcie do Areny to skutek ładowania i buildu. Pierwszego nie kontrolujemy, po drugim nie filtrujemy.',
  samples: { correct: ['s3', 's4'], wrong: ['s2', 's3'] },
};

// ───────────── 5. wybór: który efekt odpowiada na pytanie o wdrożenie ─────────────
const s2Default = worldsOf(makeEnv(DEFAULT_SEED_X, {})).s2;
const z5: ChoiceTask = {
  kind: 'wybor', id: '11.5-z5', title: 'Który efekt dla decyzji o wdrożeniu',
  prompt: 'Zespół pyta: „czy wdrożyć build 1.6 wszędzie?”. Build zmniejsza zużycie pamięci GPU, a mniejsza pamięć skraca klatkę. **Który efekt odpowiada na to pytanie?**',
  options: [
    { id: 'calkowity', text: `efekt całkowity, bez kontroli pamięci GPU (w świecie 2: ${fmtFixed(s2Default.total, 1)} ms)`, correct: true, why: 'Wdrożenie zmienia build i razem z nim pamięć. Pytanie dotyczy całej zmiany, wszystkimi drogami.' },
    { id: 'bezposredni', text: 'efekt bezpośredni przy ustalonej pamięci', correct: false, why: 'Kusi, bo wygląda „czyściej”. Ale wdrożenie zmienia też pamięć, a to część działania buildu.' },
    { id: 'zgloszenia', text: 'efekt w sesjach ze zgłoszeniem', correct: false, why: 'Kusi, bo tam są problemy. Ale zgłoszenie to zderzak: filtr po nim zniekształca porównanie.' },
    { id: 'wszystko', text: 'różnica po kontroli wszystkich kolumn', correct: false, why: 'Kusi, bo „więcej kontroli”. Ale wśród kolumn jest pamięć, czyli pośrednik, i kontrola zjada efekt.' },
  ],
  hints: ['Pomyśl, co zmieni się w Stacji po wdrożeniu.', 'Po wdrożeniu zmieni się build i pamięć. Która miara obejmuje obie drogi?', 'Efekt całkowity: bez kontroli pośrednika, na wszystkich sesjach.'],
  explanation: 'Decyzja o wdrożeniu potrzebuje efektu całkowitego: wdrożenie zmienia wszystko, co z buildu wynika, także pamięć.',
  samples: { correct: ['calkowity'], wrong: ['bezposredni'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
