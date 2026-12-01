import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BIG, DEFAULT_PARAMS, MAP_N, N_DAY, OBSERVED, STREAM_DAYS, WORLDS, WORLD_NAME, chanceAtLeast, countAtLeast, daysVerdict, diffPts, drawDays, exactWorld,
  mapRate, noRate, total, type World,
} from './model';
import { CAM_TASK, sceneOf } from './scene';

const int = fmtInt;
const pct0 = (x: number): string => fmtPct(x, 0);
const pct1 = (x: number): string => fmtPct(x, 1);
const TABLE_TXT = `${int(OBSERVED.mapDone)} / ${int(OBSERVED.mapN)} i ${int(OBSERVED.noDone)} / ${int(OBSERVED.noN)}`;
const THR = fmtNum(Math.abs(diffPts(OBSERVED)), 1);
const CHANCE = chanceAtLeast(N_DAY);

// ───────────── 1. studium: dopasuj wykres do mechanizmu ─────────────
const STORY: Record<World, string> = {
  A: 'pauza na mapie rozprasza', B: 'utknięci szukają drogi na mapie', C: 'nowi gracze i otwierają mapę, i rzadziej kończą',
  D: 'logi trafiają do zbioru wybiórczo', E: 'różnica to zwykłe wahanie jednego dnia',
};
const other = (w: World): World => WORLDS[(WORLDS.indexOf(w) + 1) % WORLDS.length];
const whichWorld: ChoiceTask = {
  kind: 'wybor', id: '11.1-z1-swiat', title: 'Który świat wygenerował wykres',
  prompt: `Mozaika: z mapą ${int(OBSERVED.mapDone)} z ${int(OBSERVED.mapN)} sesji ukończyło zadanie, bez mapy ${int(OBSERVED.noDone)} z ${int(OBSERVED.noN)}. **Który świat wygenerował ten wykres?**`,
  options: [
    ...WORLDS.map((w) => ({
      id: w, text: `świat ${w} (${WORLD_NAME[w]})`, correct: false,
      why: other(w) === 'E'
        ? `Kusi, bo historia „${STORY[w]}” pasuje do liczb. Ale w świecie E (${WORLD_NAME.E}) taki dzień też może wypaść: różnicę co najmniej tej wielkości los daje w ok. ${fmtNum(CHANCE * 100, 0)} dniach na 100.`
        : `Kusi, bo historia „${STORY[w]}” pasuje do liczb. Ale generator świata ${other(w)} (${WORLD_NAME[other(w)]}) daje dokładnie te same ${TABLE_TXT}.`,
    })),
    { id: 'kazdy', text: 'każdy z nich mógł', correct: true, why: `Tak. Generatory A–D dają dokładnie ${TABLE_TXT}, a w świecie E taki dzień może wypaść losowo; wykres nie zawiera informacji, która by je odróżniła.` },
  ],
  hints: [
    'Przypomnij sobie, co pokazywały kroki od 3 do 7.',
    'Każdy świat w kroku miał na scenie ten sam układ kolorów w prostokątach.',
    `Generatory A–D dały co do sesji ${TABLE_TXT}, a w świecie E taki dzień może wypaść losowo. Sama mozaika nie wskaże jednego z nich.`,
  ],
  explanation: 'Mozaika pokazuje tylko liczebności. Mechanizm trzeba rozpoznać po informacji spoza tabeli — o to pyta następny etap.',
  samples: { correct: ['kazdy'], wrong: ['A'] },
};

const C_DATA = exactWorld('C'), D_DATA = exactWorld('D');
const LOG_MIN = 7, NEXT_DAYS = 9, NEXT_SESSIONS = 810, NEXT_MAP = 0.44, NEXT_NO = 0.45, EXP_MAP = 0.34, EXP_NO = 0.5;
const whichInfo: MethodTask = {
  kind: 'dobierz-metode', id: '11.1-z1-wiedza', title: 'Która wiedza rozstrzyga',
  prompt: '**Do każdej informacji spoza tabeli dobierz mechanizm, który ona potwierdza.**',
  options: WORLDS.map((w) => ({ id: w, label: WORLD_NAME[w] })),
  scenarios: [
    { id: 'a', text: `W logach z sygnaturą czasu mapa jest otwierana średnio po ${int(LOG_MIN)} minutach bez postępu, nigdy przed pierwszym zadaniem.`, correct: 'B', why: 'Rozstrzyga kolejność zdarzeń: najpierw utknięcie, potem mapa. Strzałka biegnie od kłopotów do mapy.' },
    { id: 'b', text: `Wśród nowych graczy odsetki ukończeń są ${pct0(mapRate(C_DATA.strata[0]))} i ${pct0(noRate(C_DATA.strata[0]))}, wśród weteranów ${pct0(mapRate(C_DATA.strata[1]))} i ${pct0(noRate(C_DATA.strata[1]))}.`, correct: 'C', why: 'Rozstrzyga rozbicie na trzecią cechę: w każdym pasie stażu mapa nic nie zmienia, zależność robi staż.' },
    { id: 'c', text: `W pełnej tabeli serwera (wszystkie ${int(total(D_DATA.station!))} sesji) odsetki wynoszą ${pct0(mapRate(D_DATA.station!))} i ${pct0(noRate(D_DATA.station!))}.`, correct: 'D', why: 'Rozstrzyga porównanie zbioru z całością: w Stacji zależności nie ma, powstała przy zbieraniu logów.' },
    { id: 'd', text: `Następne ${int(NEXT_DAYS)} dni dało razem ${int(NEXT_SESSIONS)} sesji i odsetki ${pct0(NEXT_MAP)} i ${pct0(NEXT_NO)}.`, correct: 'E', why: 'Rozstrzyga powtórzenie na większej liczbie danych: różnica znikła, więc pierwszy dzień był wahaniem.' },
    { id: 'e', text: `Przez tydzień przycisk mapy był losowo ukryty w połowie sesji; tam, gdzie był, ukończyło ${pct0(EXP_MAP)}, gdzie go nie było — ${pct0(EXP_NO)}.`, correct: 'A', why: 'Rozstrzyga eksperyment: losowanie wyrównało grupy we wszystkim poza mapą, a różnica została.' },
  ],
  hints: [
    'Przy każdej informacji zapytaj: czego tabela sesji nie zawierała, a ta informacja zawiera?',
    'Sygnatura czasu mówi o kolejności, podział na staż o trzeciej cesze, tabela serwera o drodze danych do zbioru.',
    'Kolejność → odwrócona przyczyna; równe odsetki w pasach stażu → wspólna przyczyna; brak zależności w całej Stacji → selekcja; różnica znika przy większej liczbie dni → przypadek; losowe ukrycie mapy i różnica zostaje → przyczyna.',
  ],
  explanation: 'Każdy mechanizm ma własny sprawdzian. Żaden nie polega na wpatrywaniu się w tę samą tabelę.',
  samples: { correct: { a: 'B', b: 'C', c: 'D', d: 'E', e: 'A' }, wrong: { a: 'A', b: 'C', c: 'D', d: 'E', e: 'B' } },
};

const study: CaseStudyTask = {
  kind: 'studium', id: '11.1-z1', title: 'Dopasuj wykres do mechanizmu',
  prompt: 'Pięć małych mozaik, po jednej z każdego świata. Najpierw spróbuj dopasować mozaikę do świata, potem — informację spoza tabeli do mechanizmu.',
  intro: `Pięć mozaik z pięciu światów wygląda identycznie: w lewym prostokącie ${int(OBSERVED.mapDone)} pomarańczowych klocków na ${int(OBSERVED.mapN)}, w prawym ${int(OBSERVED.noDone)} na ${int(OBSERVED.noN)}.`,
  hints: ['Zacznij od pierwszego etapu.', 'Drugi etap korzysta z odpowiedzi na pierwszy.', 'Pierwszy etap: każdy świat mógł. Drugi: dopasuj sprawdzian do mechanizmu.'],
  explanation: 'Dopasowanie wykresu do mechanizmu bez dodatkowej wiedzy się nie udaje; z właściwą informacją spoza tabeli — tak.',
  stages: [whichWorld, whichInfo],
};

// ───────────── 2. liczbowe: czat głosowy i powroty ─────────────
export const Z2 = { vet: { chatN: 120, chatBack: 96, noN: 80, noBack: 64 }, nowi: { chatN: 20, chatBack: 6, noN: 180, noBack: 54 } } as const;
const chatK = Z2.vet.chatBack + Z2.nowi.chatBack, chatN = Z2.vet.chatN + Z2.nowi.chatN;
const noK = Z2.vet.noBack + Z2.nowi.noBack, noN = Z2.vet.noN + Z2.nowi.noN;
export const Z2_ANSWER = (chatK / chatN - noK / noN) * 100;
const vetRate = (Z2.vet.chatBack + Z2.vet.noBack) / (Z2.vet.chatN + Z2.vet.noN), newRate = (Z2.nowi.chatBack + Z2.nowi.noBack) / (Z2.nowi.chatN + Z2.nowi.noN);
const r1 = (x: number): string => fmtNum(x * 100, 1);
const SOLUTION = [
    `odsetek z czatem = powroty z czatem / sesje z czatem = (${int(Z2.vet.chatBack)} + ${int(Z2.nowi.chatBack)}) / (${int(Z2.vet.chatN)} + ${int(Z2.nowi.chatN)}) = ${int(chatK)} / ${int(chatN)} = ${r1(chatK / chatN)}%`,
    `odsetek bez czatu = (${int(Z2.vet.noBack)} + ${int(Z2.nowi.noBack)}) / (${int(Z2.vet.noN)} + ${int(Z2.nowi.noN)}) = ${int(noK)} / ${int(noN)} = ${r1(noK / noN)}%`,
    `różnica = ${r1(chatK / chatN)} − ${r1(noK / noN)} = ${fmtNum(Z2_ANSWER, 1)} punktu procentowego`,
];
const voice: NumericTask = {
  kind: 'liczbowe', id: '11.1-z2', title: 'Czat głosowy i powroty', unit: '%',
  prompt: `Weterani: ${int(Z2.vet.chatN + Z2.vet.noN)} sesji, ${int(Z2.vet.chatN)} z czatem głosowym (następnego dnia wróciło ${int(Z2.vet.chatBack)}), ${int(Z2.vet.noN)} bez czatu (wróciło ${int(Z2.vet.noBack)}). Nowi: ${int(Z2.nowi.chatN + Z2.nowi.noN)} sesji, ${int(Z2.nowi.chatN)} z czatem (wróciło ${int(Z2.nowi.chatBack)}), ${int(Z2.nowi.noN)} bez (wróciło ${int(Z2.nowi.noBack)}). **Jaka jest różnica odsetka powrotów (czat − bez czatu) w danych zebranych razem, w punktach procentowych?**`,
  answer: Z2_ANSWER, tolerance: 0.3, answerText: `${fmtNum(Z2_ANSWER, 1)} punktu procentowego`,
  mistakes: [
    { value: 0, message: 'To różnica wewnątrz grup: w każdej grupie odsetki są równe. Pytanie dotyczy danych zebranych razem.' },
    { value: (vetRate - newRate) * 100, message: 'To różnica między weteranami a nowymi, a nie między czatem a brakiem czatu.' },
  ],
  hints: [
    'Zsumuj sesje i powroty z czatem z obu grup, osobno to samo bez czatu.',
    `Z czatem: ${int(chatK)} / ${int(chatN)}; bez czatu: ${int(noK)} / ${int(noN)}.`,
    SOLUTION.join(' '),
  ],
  solution: SOLUTION,
  explanation: `W obu grupach odsetki są równe: weterani ${pct0(Z2.vet.chatBack / Z2.vet.chatN)} = ${pct0(Z2.vet.noBack / Z2.vet.noN)}, nowi ${pct0(Z2.nowi.chatBack / Z2.nowi.chatN)} = ${pct0(Z2.nowi.noBack / Z2.nowi.noN)}. Czat nic nie zmienia; ${fmtNum(Z2_ANSWER, 1)} punktu robi staż, bo weterani częściej używają czatu i częściej wracają — [[wspólna przyczyna]].`,
  samples: { correct: fmtNum(Z2_ANSWER, 1), wrong: '0' },
};

// ───────────── 3. predykcja na scenie: ile dni na 100 ─────────────
const daysTask: PredictTask = {
  kind: 'predykcja', id: '11.1-z3', title: 'Ile dni z dużą różnicą',
  prompt: `Świat E (niezależność), ${int(N_DAY)} sesji dziennie, ${int(MAP_N)} z mapą. **W ilu dniach na 100 różnica odsetków będzie co najmniej ${THR} punktu w którąkolwiek stronę?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: 'dni', format: (v) => `${fmtNum(v, 1)} na 100` },
  hints: [
    'Pomyśl, o ile zmienia się odsetek, gdy w grupie z mapą ukończy jedna sesja więcej.',
    `Jedna sesja z ${int(MAP_N)} to ${fmtNum(100 / MAP_N, 1)} punktu, więc ${THR} punktu to różnica kilku sesji.`,
    `Rachunek bez losowania (dwa rozkłady dwumianowe) daje ${pct1(CHANCE)}, czyli około ${fmtNum(CHANCE * 100, 0)} dni na 100.`,
  ],
  explanation: `Przy ${int(N_DAY)} sesjach różnica ${THR} punktu jest zwykła. Dopiero ${int(N_DAY * BIG)} sesji ją wyklucza, ale tylko jako przypadek.`,
  demo: {
    params: [],
    init: (env) => ({ days: drawDays('E', DEFAULT_PARAMS, env.rng(STREAM_DAYS).fork()) }),
    view: (_s: { days: number[] }, env) => sceneOf({ data: exactWorld('E'), seed: env.seed, nRef: N_DAY, colored: true, diagram: 'E', split: 0, gray: 'brak', camera: CAM_TASK, caption: 'Świat E: mapa i ukończenie niezależne. Ten dzień to jeden z wielu możliwych.' }),
  },
  reveal: (answer, state) => {
    const days = (state as { days: number[] }).days, c = countAtLeast(days, diffPts(OBSERVED)), g = Number(answer), verdict = daysVerdict(g);
    return {
      truthText: `${fmtFixed(c / (days.length / 100), 1)} na 100 (${int(c)} z ${int(days.length)} losowych dni; bez losowania ${pct1(CHANCE)})`, verdict,
      comment: verdict === 'trafione' ? `Tak: przy ${int(N_DAY)} sesjach różnica ${THR} punktu jest zwykła.`
        : g < 10 ? `Różnica ${THR} punktu wygląda na dużą, ale to tylko kilka sesji w grupie ${int(MAP_N)}. Przy ${int(N_DAY)} sesjach zdarza się często; dopiero ${int(N_DAY * BIG)} sesji ją wyklucza.`
          : 'Za dużo: większość dni daje mniejszą różnicę. Taka różnica jest zwykła, ale nie typowa.',
    };
  },
  samples: { correct: Math.round(CHANCE * 100), wrong: 3 },
};

// ───────────── 4. wybór: A kontra B ─────────────
const aVsB: ChoiceTask = {
  kind: 'wybor', id: '11.1-z4', title: 'Jak odróżnić A od B',
  prompt: '**Którą jedną informację warto zdobyć, żeby odróżnić świat A (mapa przeszkadza) od świata B (utknięci otwierają mapę)?**',
  options: [
    { id: 'kolejnosc', text: 'kolejność zdarzeń w sesji: czy mapa była otwarta przed utknięciem, czy po', correct: true, why: 'Tak. W świecie A mapa przychodzi pierwsza i dopiero potem kłopoty; w świecie B najpierw utknięcie, potem mapa.' },
    { id: 'wiecej', text: `${int(BIG)} razy więcej sesji`, correct: false, why: `Kusi, bo wynik będzie pewniejszy. Ale oba światy rosną razem z danymi: przy ${int(BIG)} razy większej liczbie sesji dają tę samą tabelę razy ${int(BIG)}.` },
    { id: 'staz', text: 'rozbicie na staż gracza', correct: false, why: 'Kusi, bo pomogło w świecie C. Ale w światach A i B staż nie napędza obu cech, więc odsetki w pasach dalej się różnią w obu światach.' },
    { id: 'test', text: 'test istotności różnicy', correct: false, why: 'Kusi, bo brzmi naukowo. Ale wartość p wyklucza tylko przypadek; A i B dają tę samą tabelę i tę samą wartość p.' },
  ],
  hints: [
    'Czym różnią się diagramy A i B?',
    'W obu światach strzałka łączy te same dwa węzły. Różni się tylko jej kierunek.',
    'Kierunek strzałki widać w czasie: co wydarzyło się pierwsze — mapa czy utknięcie.',
  ],
  explanation: 'A i B różnią się kierunkiem strzałki, więc rozstrzyga je kolejność zdarzeń w czasie. Liczebność, warstwy i test widzą tylko tabelę, a ta jest w obu światach ta sama.',
  samples: { correct: ['kolejnosc'], wrong: ['wiecej'] },
};

// ───────────── 5. znajdź błąd ─────────────
const CLIP = 0.35, NOCLIP = 0.12, CLIP_N = 4000;
const findError: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.1-z5', title: 'Przycięcia i wyjścia z gry',
  context: `Sesje z przycięciem częściej kończą się wyjściem z gry: ${pct0(CLIP)} kontra ${pct0(NOCLIP)} (${int(CLIP_N)} sesji).`,
  prompt: '**Wskaż błędne fragmenty wniosku analityka.**',
  segments: [
    { id: 's1', text: `Różnica jest duża i przy ${int(CLIP_N)} sesjach na pewno nie jest przypadkiem.`, isError: false, why: `Dobrze: przy tylu sesjach różnica ${fmtNum((CLIP - NOCLIP) * 100, 0)} punktów daje wartość p bliską zera. Przypadek odpada.` },
    { id: 's2', text: 'Zatem przycięcia wypędzają graczy.', isError: true, why: 'Błąd: wykluczenie przypadku nie wybiera między czterema pozostałymi wyjaśnieniami. Możliwa wspólna przyczyna: słaby sprzęt daje i przycięcia, i wyjścia z frustracji niezwiązanej z przycięciem.' },
    { id: 's3', text: 'Gdyby to był słaby sprzęt, wynik zniknąłby po rozbiciu na klasy sprzętu — tego nie sprawdziłem.', isError: false, why: 'Dobrze: to uczciwe ograniczenie i od razu plan sprawdzianu (rozbicie na podejrzaną cechę).' },
    { id: 's4', text: 'Więcej danych z kolejnego miesiąca dodatkowo potwierdzi związek przyczynowy.', isError: true, why: 'Błąd: więcej danych usuwa tylko przypadek, a ten już odpadł. Wspólna przyczyna czy selekcja rosną razem z danymi.' },
  ],
  correctReasoning: 'Różnica nie jest przypadkiem, ale to wszystko, co wiadomo. Zanim powiemy, że przycięcia wypędzają graczy, trzeba rozbić wynik na klasy sprzętu (wspólna przyczyna), sprawdzić kolejność zdarzeń (czy wyjście następuje po przycięciu) i drogę danych do zbioru. Więcej danych z kolejnego miesiąca niczego tu nie doda.',
  hints: [
    'Które z pięciu wyjaśnień wyklucza sama liczebność?',
    'Jaka trzecia cecha mogłaby dawać i przycięcia, i wyjścia z gry?',
    'Błędne są fragmenty o tym, że przycięcia wypędzają graczy (przeskok od „nie przypadek” do „przyczyna”) i że więcej danych potwierdzi [[związek przyczynowy]] (dane usuwają tylko przypadek).',
  ],
  explanation: 'Liczebność wyklucza tylko przypadek. Do przyczyny trzeba wykluczyć wspólną przyczynę, odwróconą przyczynę i selekcję, a każde wymaga innej wiedzy.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [study, voice, daysTask, aVsB, findError];
