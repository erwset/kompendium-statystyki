/**
 * Lekcja 5.6 — zadania: dobierz poziom do metryki, lejek przy 20% zdarzeń, predykcja sesji na użytkownika,
 * znajdź błąd we wniosku, wybór poziomu dla raportu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, LiveFormula, SceneSpec, Task } from '../../engine/types';
import {
  FUNNEL_CHANCE,
  FUNNEL_COUNTS,
  P_MAIN,
  P_TASK,
  SESSIONS,
  STREAM_TASK,
  USERS,
  USER_PLAN,
  drawSample,
  expectedSessionsPerUser,
  expectedVisibleUsers,
  fullSample,
  funnelSteps,
  metricsOf,
  populationFor,
  ratio,
  stepNo,
  type Population,
  type Sample,
} from './model';
import { CAM_MAIN, GRID, GRID_BOTTOM, SCENE_SESSIONS, SCENE_USERS, gridActors, gridItems, label, panelActors, sesji, stripActors, uzytkownikow } from './scene';

const PP = fmtPct(P_MAIN);
const P = fmtNum(P_MAIN, 2);
const Q = fmtNum(1 - P_MAIN, 2);
const FULL_GW = FUNNEL_CHANCE[1];
const FULL_SPU = SESSIONS / USERS;

// ───────────────────────────── 1. dobierz poziom ─────────────────────────────

const LEVEL_OPTS = [
  { id: 'zdarzenia', label: 'zdarzenia' },
  { id: 'sesje', label: 'sesje' },
  { id: 'uzytkownicy', label: 'użytkownicy' },
];

const SCENARIOS = [
  { id: 'bledy', text: 'Odsetek zdarzeń typu błąd wśród wszystkich zdarzeń.', correct: 'zdarzenia', why: 'Licznik i mianownik to zdarzenia, każde z tą samą szansą — próba zdarzeń jest dla tej metryki zwykłą próbą losową.' },
  { id: 'godzina', text: 'Liczba zdarzeń na godzinę w całej Stacji (po przeskalowaniu przez szansę).', correct: 'zdarzenia', why: 'Suma zdarzeń: każde zdarzenie liczy się osobno, więc liczba z próby podzielona przez szansę daje oszacowanie całości.' },
  { id: 'zadanie', text: 'Odsetek sesji z wejściem do Warsztatu, które kończą zadanie.', correct: 'sesje', why: 'Liczona na sesję i wymaga łańcucha dwóch zdarzeń jednej sesji: wejścia do Warsztatu i ukończenia zadania. Losowanie zdarzeń go rozrywa (sesja trafia do licznika tylko, gdy przeżyją oba), losowanie sesji zostawia w całości. Sam odsetek sesji z ukończonym zadaniem wśród wszystkich sesji to co innego: tam wystarcza jedno zdarzenie na sesję, więc przeskalowanie przez szansę by go uratowało.' },
  {
    id: 'trajektoria',
    text: 'Mediana długości drogi w sesji (z próbek pozycji).',
    correct: 'sesje',
    why: 'Próbki pozycji są wierszami jak zdarzenia, ale długość drogi to suma odcinków między KOLEJNYMI próbkami jednej sesji. Losowanie próbek robi dziury i ścina zakręty — potrzebne całe sesje.',
  },
  { id: 'spu', text: 'Średnia liczba sesji na użytkownika.', correct: 'uzytkownicy', why: 'Liczona na użytkownika: potrzebuje wszystkich jego sesji. Próba sesji zostawia każdemu tylko część i zaniża wynik.' },
  { id: 'powrot', text: 'Odsetek użytkowników, którzy wrócili następnego dnia.', correct: 'uzytkownicy', why: 'Wymaga dwóch sesji tego samego użytkownika (dziś i jutro). Przy próbie sesji jutrzejsza sesja często wypada i powrót znika.' },
  {
    id: 'unikalni',
    text: 'Liczba unikalnych użytkowników w tygodniu (przeskalowana przez szansę).',
    correct: 'uzytkownicy',
    why: 'Liczymy użytkowników. W próbie sesji użytkownik z wieloma sesjami prawie na pewno zostaje, a z jedną — rzadko; podzielenie przez szansę zawyża liczbę. Przy próbie użytkowników każdy ma tę samą szansę i przeskalowanie działa.',
  },
];

const methodTask: Task = {
  kind: 'dobierz-metode',
  id: '5.6-z1',
  title: 'Które metryki przeżyją który poziom',
  prompt: `Masz zostawić ${PP} danych. Do każdej metryki wybierz **najniższy** poziom losowania, który ją zachowuje (wyższy też by ją zachował, ale kosztem większego rozrzutu).`,
  options: LEVEL_OPTS,
  scenarios: SCENARIOS,
  hints: [
    'Przy każdej metryce zapytaj: „na co” jest liczona — na zdarzenie, na sesję czy na użytkownika? Co jest jednym wierszem jej mianownika?',
    'Losowanie poniżej jednostki metryki rozrywa ją na kawałki. Losowanie na jej poziomie albo wyżej zostawia ją w całości. Najniższy dobry poziom = jednostka metryki. Uwaga na próbki pozycji: to wiersze jak zdarzenia, ale liczy się je razem w sesji.',
    'Odpowiedzi: błędy wśród zdarzeń — zdarzenia; zdarzenia na godzinę — zdarzenia; odsetek sesji z Warsztatem, które kończą zadanie — sesje (łańcuch dwóch zdarzeń sesji); mediana drogi — sesje (kolejne próbki jednej sesji); sesje na użytkownika — użytkownicy; powroty — użytkownicy (dwie sesje jednego użytkownika); unikalni użytkownicy — użytkownicy (przy próbie sesji aktywni mają większą szansę).',
  ],
  explanation: 'Reguła: poziom losowania ≥ jednostka, na którą liczona jest metryka. Dwie typowe pomyłki: droga z próbek pozycji (próbki to wiersze, ale metryka jest na sesję) i unikalni użytkownicy z próby sesji (szansa użytkownika rośnie z liczbą jego sesji).',
  samples: {
    correct: Object.fromEntries(SCENARIOS.map((s) => [s.id, s.correct])),
    wrong: { ...Object.fromEntries(SCENARIOS.map((s) => [s.id, s.correct])), trajektoria: 'zdarzenia', unikalni: 'sesje' },
  },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

const ANSWER_2 = FULL_GW * P_TASK * 100;
const T2 = fmtNum(P_TASK, 2);
const [C0, C1] = FUNNEL_COUNTS;

const numericTask: Task = {
  kind: 'liczbowe',
  id: '5.6-z2',
  title: 'Lejek przy innej szansie',
  prompt: `Losujemy ${fmtPct(P_TASK)} zdarzeń. W pełnych danych ${fmtInt(C1)} z ${fmtInt(C0)} sesji z wejściem do Galerii dociera do Warsztatu. **Jaki odsetek przejścia Galeria → Warsztat pokaże próba?** (Sesję liczymy jako „z Galerią”, jeśli w próbie jest jej wejście do Galerii.)`,
  unit: '%',
  answer: ANSWER_2,
  tolerance: 0.2,
  answerText: `${fmtPct(ANSWER_2 / 100)}`,
  mistakes: [
    { value: FULL_GW * 100, message: 'To wynik pełnych danych. Zakłada, że zdarzenia jednej sesji wypadają z próby razem — a tu każde zdarzenie losuje osobno.' },
    { value: P_TASK * P_TASK * 100, message: 'To szansa, że przeżyją oba zdarzenia jednej sesji. Brakuje mianownika: sesje z wejściem do Galerii też przeszły przez losowanie.' },
    { value: FULL_GW * P_TASK * P_TASK * 100, message: 'Szansa przeszła dwa razy przez licznik, ale ani razu przez mianownik. Sesje z Galerią w próbie to też tylko ich część.' },
  ],
  solution: [
    `Sesje z wejściem do Galerii w próbie: ${fmtInt(C0)} × ${T2} = ${fmtInt(C0 * P_TASK)}.`,
    `Sesje z oboma zdarzeniami w próbie: ${fmtInt(C1)} × ${T2} × ${T2} = ${fmtInt(C1 * P_TASK * P_TASK)}.`,
    `Pozorne przejście = ${fmtInt(C1 * P_TASK * P_TASK)} / ${fmtInt(C0 * P_TASK)} = ${fmtPct(ANSWER_2 / 100)}, czyli prawdziwe przejście × szansa.`,
  ],
  hints: [
    'Co musi przeżyć, żeby sesja pokazała w próbie oba kroki? Ile razy szansa wchodzi do licznika, a ile do mianownika?',
    `Mianownik: sesje z wejściem do Galerii, każde wejście przeżywa z szansą ${T2}. Licznik: sesje, w których przeżyły oba zdarzenia — każde z szansą ${T2}, niezależnie.`,
    `(${fmtInt(C1)} × ${T2} × ${T2}) / (${fmtInt(C0)} × ${T2}) = ${fmtInt(C1 * P_TASK * P_TASK)} / ${fmtInt(C0 * P_TASK)} = ${fmtPct(ANSWER_2 / 100)}.`,
  ],
  explanation: `Szansa skraca się raz między licznikiem a mianownikiem, więc pozorne przejście = ${fmtPct(FULL_GW)} × ${T2} = ${fmtPct(ANSWER_2 / 100)}. Przy ${fmtPct(P_TASK)} błąd jest mniejszy niż przy ${PP}, ale próba nadal pokazuje przejście ${krotnie(1 / P_TASK)} mniejsze.`,
  samples: { correct: fmtNum(ANSWER_2, 1), wrong: fmtNum(FULL_GW * 100, 0) },
};

// ───────────────────────────── 3. predykcja na scenie ─────────────────────────────

interface SpuState {
  pop: Population;
  smp: Sample;
}

function spuOf(st: SpuState): { sessions: number; users: number; spu: number } {
  const m = metricsOf(st.pop, st.smp);
  return { sessions: m.sessions, users: m.users, spu: ratio(m.sessions, m.users) };
}

const spuDemo: Demo<SpuState> = {
  params: [],
  init(env: Env) {
    const pop = populationFor(env);
    return { pop, smp: drawSample(pop, 'sesje', P_MAIN, env.rng(STREAM_TASK)) };
  },
  view(st): SceneSpec {
    const r = spuOf(st);
    const full = metricsOf(st.pop, fullSample(st.pop));
    return {
      camera: CAM_MAIN,
      actors: [
        ...gridActors(gridItems(st.pop, st.smp)),
        ...panelActors({ full: funnelSteps(full), sample: null, noFunnel: true, lines: [{ key: 'spu', title: 'sesji na użytkownika', text: `pełne ${fmtFixed(FULL_SPU, 2)} · próba ${fmtFixed(r.spu, 2)}`, tag: 'spu' }] }),
        ...stripActors([], NaN, { x0: 0, x1: 1, y0: 0, step: 1, noteX: 0, axisTitle: '' }, (v) => fmtNum(v)),
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            label('tytul', [(GRID.x0 + GRID.x1) / 2, 10.35, 0], `fragment dnia: ${uzytkownikow(SCENE_USERS)}, ${sesji(SCENE_SESSIONS)}`, { style: 'title', keepLit: true }),
            label('poziom', [(GRID.x0 + GRID.x1) / 2, GRID_BOTTOM - 0.7, 0], `losowanie: ${PP} sesji`, { style: 'value', color: 'orange', keepLit: true }),
          ],
        },
      ],
      caption: 'Próba sesji: pomarańczowe klocki zostały, blade wypadły. Ramka z jednym pomarańczowym klockiem to w próbie użytkownik z jedną sesją.',
    };
  },
  formulas(st): LiveFormula[] {
    const r = spuOf(st);
    return [
      {
        result: { label: 'sesji na użytkownika w próbie', value: r.spu, text: fmtFixed(r.spu, 2), tag: 'spu' },
        expr: [
          { label: 'sesje w próbie', value: r.sessions, text: fmtInt(r.sessions), tag: 'sesja-w-probie' },
          '/',
          { label: 'użytkownicy z choć jedną sesją w próbie', value: r.users, text: fmtInt(r.users) },
        ],
      },
    ];
  },
};

const EXP_SPU = expectedSessionsPerUser(P_MAIN);
/** Odsetek widocznych użytkowników (próba sesji P_MAIN), którym została dokładnie jedna sesja. */
export const ONE_SESSION_SHARE =
  USER_PLAN.reduce((a, c) => a + c.n * c.k * P_MAIN * (1 - P_MAIN) ** (c.k - 1), 0) / expectedVisibleUsers(P_MAIN);
/** Komentarz do trafionej predykcji: zdanie o szumie tylko wtedy, gdy pokazane liczby się różnią. */
export function spuHitComment(expected: number, got: number): string {
  const a = fmtFixed(expected, 2);
  const b = fmtFixed(got, 2);
  return a === b ? `Trafione. Rachunek daje ${a} i tyle samo wyszło w tej próbie.` : `Trafione. Rachunek daje ${a}, ta próba ${b} — różnica to szum losowania.`;
}
const groupLine = USER_PLAN.map((c) => `${fmtInt(c.n)} × (1 − ${Q} do potęgi ${fmtInt(c.k)}) = ${fmtFixed(c.n * (1 - (1 - P_MAIN) ** c.k), 1)}`).join('; ');

const predictTask: Task = {
  kind: 'predykcja',
  id: '5.6-z3',
  title: 'Sesje na użytkownika z próby sesji',
  prompt: `Losujemy ${PP} sesji. W pełnych danych użytkownik ma średnio ${fmtFixed(FULL_SPU, 2)} sesji (${fmtInt(SESSIONS)} sesji, ${fmtInt(USERS)} użytkowników). **Ile średnio sesji na użytkownika pokaże próba**, licząc tylko użytkowników, którzy są w próbie?`,
  input: { type: 'number', min: 0, max: 30, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'Kto w ogóle jest w próbie? Użytkownik, któremu przeżyła choć jedna sesja. Ile sesji zwykle mu zostaje?',
    `Sesji zostaje średnio ${fmtInt(SESSIONS * P_MAIN)} (${PP}). Użytkowników widocznych jest znacznie więcej niż ${PP}: wystarczy, że przeżyje jedna z ich sesji. Ok. ${fmtPct(ONE_SESSION_SHARE)} widocznych użytkowników ma w próbie tylko jedną sesję.`,
    `Widoczni użytkownicy w grupach (liczba × (1 − ${Q} do potęgi liczby sesji)): ${groupLine}. Razem ${fmtFixed(expectedVisibleUsers(P_MAIN), 1)}. Średnia = ${fmtInt(SESSIONS * P_MAIN)} / ${fmtFixed(expectedVisibleUsers(P_MAIN), 1)} = ${fmtFixed(EXP_SPU, 2)}.`,
  ],
  explanation: `Próba sesji zostawia każdemu użytkownikowi tylko część sesji, a do mianownika wpuszcza każdego, komu została choć jedna. Rachunek bez losowania daje ${fmtFixed(EXP_SPU, 2)} zamiast ${fmtFixed(FULL_SPU, 2)}.`,
  demo: spuDemo,
  reveal(answer, state) {
    const r = spuOf(state as SpuState);
    const g = Number(answer);
    const miss = Math.min(Math.abs(g - EXP_SPU), Math.abs(g - r.spu));
    const verdict = miss <= 0.2 ? 'trafione' : miss <= 0.6 ? 'blisko' : 'daleko';
    let comment: string;
    if (verdict === 'trafione') comment = spuHitComment(EXP_SPU, r.spu);
    else if (Math.abs(g - FULL_SPU) <= 0.3) comment = 'To wynik pełnych danych. Ale próba sesji nie zostawia użytkownikom wszystkich sesji — zostaje im średnio co dziesiąta, a w mianowniku są wszyscy, którym została choć jedna.';
    else if (Math.abs(g - FULL_SPU * P_MAIN) <= 0.15) comment = `To ${fmtFixed(FULL_SPU, 2)} × ${P}: tak byłoby, gdyby w mianowniku zostali wszyscy użytkownicy. Ale użytkownik bez żadnej zachowanej sesji znika z próby, więc mianownik też maleje.`;
    else comment = `Na scenie: ${sesji(r.sessions)} w próbie u ${fmtInt(r.users)} widocznych użytkowników.`;
    return { truthText: fmtFixed(r.spu, 2), verdict, comment };
  },
  samples: { correct: Math.round(EXP_SPU * 100) / 100, wrong: FULL_SPU },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const findTask: Task = {
  kind: 'znajdz-blad',
  id: '5.6-z4',
  title: 'Build zepsuł Warsztat?',
  context: `Od poniedziałku tabela \`zdarzenia\` zapisuje tylko ${PP} wierszy (każdy losowo). W tym samym tygodniu wszedł nowy build. Analityk pisze:`,
  prompt: 'Zaznacz fragmenty, które są błędne.',
  segments: [
    { id: 'a', text: `Żeby oszczędzić miejsce, zapisujemy ${PP} wszystkich wierszy tabeli zdarzeń;`, isError: false, why: 'To opis decyzji — sam w sobie poprawny.' },
    { id: 'b', text: 'losowanie nie zmieni odsetka zdarzeń typu błąd;', isError: false, why: 'Prawda: licznik i mianownik to zdarzenia, a każde ma tę samą szansę.' },
    { id: 'c', text: `lejek Galeria → Warsztat spadł w próbie z ${fmtPct(FULL_GW)} do ${fmtPct(FULL_GW * P_MAIN)};`, isError: false, why: `To poprawny opis tego, co pokaże próba: pozorne przejście = ${fmtPct(FULL_GW)} × ${P}.` },
    { id: 'd', text: 'czyli nowy build zepsuł przejście do Warsztatu.', isError: true, why: 'Spadek to skutek losowania zdarzeń, nie buildu: sesja pokazuje przejście tylko wtedy, gdy przeżyją oba jej zdarzenia.' },
  ],
  correctReasoning: `Losowanie ${PP} zdarzeń zostawia błędy w tej samej proporcji, ale lejek zaniża do ${fmtPct(FULL_GW)} × ${P} = ${fmtPct(FULL_GW * P_MAIN)}. Spadek wynika z próby. Żeby ocenić build, trzeba lejka z próby sesji albo użytkowników.`,
  hints: [
    'Który fragment jest wnioskiem o przyczynie, a które tylko opisują liczby?',
    'Czy spadek do tej wartości dałoby się przewidzieć bez żadnego buildu, z samej szansy losowania?',
    `Rachunek: (${fmtInt(C1)} × ${P} × ${P}) / (${fmtInt(C0)} × ${P}) = ${fmtPct(FULL_GW * P_MAIN)}. Dokładnie tyle wyszło — build nie jest potrzebny do wyjaśnienia. Błędny jest ostatni fragment.`,
  ],
  explanation: 'Trzy pierwsze fragmenty są prawdziwe. Błąd to przypisanie buildowi spadku, który w całości wynika z losowania zdarzeń.',
  samples: { correct: ['d'], wrong: ['c'] },
};

// ───────────────────────────── 5. wybór ─────────────────────────────

const choiceTask: Task = {
  kind: 'wybor',
  id: '5.6-z5',
  title: 'Lejek i czas klatki',
  prompt: `Raport ma liczyć lejek Galeria → Warsztat → zadanie i średni czas klatki w strefach. Budżet: ${PP} danych. **Co wybierasz?**`,
  options: [
    { id: 'zdarzenia', text: `${PP} zdarzeń`, correct: false, why: 'Kusi, bo daje najmniejszy rozrzut czasu klatki. Ale lejek z próby zdarzeń jest zaniżony: sesja pokazuje przejście tylko wtedy, gdy przeżyją oba jej zdarzenia.' },
    { id: 'sesje', text: `${PP} sesji`, correct: true, why: 'Obie metryki liczą się na zdarzenie albo na sesję. Cała sesja w próbie zachowuje łańcuch lejka, a rozrzut jest mniejszy niż przy losowaniu użytkowników.' },
    { id: 'uzytkownicy', text: `${PP} użytkowników`, correct: false, why: `Kusi, bo zachowuje wszystko i wydaje się najbezpieczniejsze. Ale żadna z tych metryk nie jest liczona na użytkownika, a wyższy poziom to mniej niezależnych kawałków i większy rozrzut (krok ${stepNo('cena')}).` },
  ],
  hints: [
    'Dla każdej metryki ustal jej jednostkę: na co jest liczona?',
    'Lejek potrzebuje całych sesji. Czas klatki przeżywa każdy poziom. Który najniższy poziom zachowuje obie?',
    'Lejek → co najmniej sesje; czas klatki → wystarczą zdarzenia. Najniższy wspólny poziom: sesje. Wyższy (użytkownicy) też by działał, ale z większym rozrzutem.',
  ],
  explanation: 'Wybieramy najniższy poziom, który zachowuje każdą metrykę raportu: sesje. Użytkowników losujemy dopiero, gdy raport ma metryki „na użytkownika”.',
  samples: { correct: ['sesje'], wrong: ['uzytkownicy'] },
};

export const tasks: Task[] = [methodTask, numericTask, predictTask, findTask, choiceTask];
