/** Lekcja 12.11 — zadania. */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { CameraSpec, Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { ANCHOR_CRASH, ANCHOR_DEDUP_CRASH, ANCHOR_RAW_CRASH, ANCHOR_SHARE, CHECKS, type Data, type Fixes, TRUE_EFFECT, WEEK, adoptionDay, buildData, report, truthOf } from './model';
import { barsActors, fmtCrash } from './scene';

// ───────────── 1. kolejność ─────────────
const z1: OrderTask = {
  kind: 'kolejnosc', id: '12.11-z1', title: 'Lista kontrolna przed każdą analizą',
  prompt: 'Ułóż sprawdzenia jakości danych w kolejności, w jakiej puszczasz je przed analizą.',
  items: [
    { id: 'kompletnosc', text: 'Sprawdź kompletność okna: czy dane doszły i czy dni są pełne.', why: 'Z niepełnego okna każda liczba wyjdzie za niska; nie ma sensu czyścić danych, których jeszcze nie ma.' },
    { id: 'duplikaty', text: 'Usuń duplikaty po kluczu.', why: 'Kopie zmieniają liczbę wierszy i trafiają nierówno, więc psują wszystko, co liczymy dalej (także braki i SRM).' },
    { id: 'testowy', text: 'Odfiltruj ruch testowy (flaga, lista kont).', why: 'Boty i testerzy też są wierszami, które nie są graczami — usuwamy je, zanim cokolwiek policzymy.' },
    { id: 'wersja', text: 'Przypisz wersję z rekordu, nie z daty.', why: 'Etykieta okresu musi być prawdziwa, zanim podzielimy dane na przed i po.' },
    { id: 'czas', text: 'Do kalendarza i okien użyj czasu serwera.', why: 'Godziny i dni z zegara klienta są przesunięte u części graczy; okresy wyznaczamy jednym zegarem.' },
    { id: 'braki', text: 'Policz braki w każdej kolumnie i w grupach (sprzęt, wersja).', why: 'Braki liczymy na czystych wierszach i w grupach, które już mają poprawne etykiety.' },
    { id: 'srm', text: 'Sprawdź proporcje próby (SRM), jeśli dane pochodzą z samplera albo testu.', why: 'Kopie nierówne w grupach udają SRM albo go maskują, więc sprawdzian robimy po deduplikacji.' },
    { id: 'odstajace', text: 'Przejrzyj wartości niemożliwe i odstające.', why: 'Na końcu, na czystych danych: wtedy widać, co jest naprawdę dziwne, a nie skutkiem kopii czy botów.' },
  ],
  hints: [
    'Najpierw to, co zmienia liczbę wierszy, potem etykiety wierszy, na końcu to, co liczymy na gotowych wierszach.',
    'Kompletność, kopie i ruch testowy idą na początek; wersja i czas przed podziałem na okresy.',
    'kompletność → duplikaty → ruch testowy → wersja z rekordu → czas serwera → braki w grupach → proporcje próby → wartości niemożliwe i odstające.',
  ],
  explanation: 'Kopie i boty usuwamy przed liczeniem czegokolwiek, także braków i SRM. Wersję i czas ustalamy przed podziałem na okresy. Typowa pomyłka: SRM przed deduplikacją — duplikaty nierówne w grupach udają niezgodność proporcji albo ją maskują.',
  samples: {
    correct: ['kompletnosc', 'duplikaty', 'testowy', 'wersja', 'czas', 'braki', 'srm', 'odstajace'],
    wrong: ['kompletnosc', 'srm', 'duplikaty', 'testowy', 'wersja', 'czas', 'braki', 'odstajace'],
  },
};

// ───────────── 2. dobierz metodę ─────────────
const z2: MethodTask = {
  kind: 'dobierz-metode', id: '12.11-z2', title: 'Który punkt listy łapie ten objaw',
  prompt: 'Do każdego objawu dobierz sprawdzenie, które go wyjaśnia.',
  options: [
    { id: 'dedup', label: 'deduplikacja po kluczu' },
    { id: 'test', label: 'filtr ruchu testowego' },
    { id: 'serwer', label: 'czas serwera zamiast klienta' },
    { id: 'braki', label: 'braki w grupach' },
    { id: 'wersja', label: 'wersja z rekordu' },
    { id: 'srm', label: 'sprawdzian proporcji próby' },
  ],
  scenarios: [
    { id: 'a', text: 'Liczba sesji wzrosła o 8% w dniu awarii serwera logów, a liczba graczy nie.', correct: 'dedup', why: 'Klienci ponawiali wysyłkę, gdy serwer logów nie odpowiadał: te same sesje przyszły kilka razy.' },
    { id: 'b', text: 'Szczyt ruchu przesunął się o 2 godziny dla graczy z jednego kraju.', correct: 'serwer', why: 'Urządzenia z jednego kraju zapisują czas w złej strefie; czas serwera jest wspólny dla wszystkich.' },
    { id: 'c', text: 'Efekt buildu w pierwszym tygodniu jest dwa razy mniejszy niż w testach wewnętrznych.', correct: 'wersja', why: 'W okresie „po” część sesji działa jeszcze na starej wersji; podział po dacie rozcieńcza efekt.' },
    { id: 'd', text: 'Średni czas klatki poprawił się po buildzie, który zmienił sposób wysyłania telemetrii na laptopach.', correct: 'braki', why: 'Jeśli laptopy częściej gubią pomiar, z niepustych wypadają wolne sesje — „poprawę” robią braki.' },
    { id: 'e', text: 'Grupa testowa ma 3% sesji mniej niż kontrolna.', correct: 'srm', why: 'Przy dużych grupach taka różnica rzadko jest przypadkiem; sampler albo build gubi sesje jednej grupy.' },
    { id: 'f', text: 'W rozkładzie długości sesji jest wąski pik przy 60:00.', correct: 'test', why: 'Sesje o prawie identycznej długości to skrypt, nie gracze.' },
  ],
  hints: [
    'Przy każdym objawie zapytaj: co się zmieniło — liczba wierszy, zegar, etykieta wersji, puste miejsca czy podział grup?',
    'Sesji przybyło bez graczy: kopie. Wąski pik długości: skrypt. Godziny przesunięte u części graczy: zegar.',
    'a — deduplikacja, b — czas serwera, c — wersja z rekordu, d — braki w grupach, e — proporcje próby, f — filtr ruchu testowego.',
  ],
  explanation: 'Każdy objaw wskazuje na inną usterkę: kopie (a), zegary (b), mieszanie wersji (c), braki zależne od sprzętu (d), niezgodność proporcji próby (e), ruch testowy (f).',
  samples: {
    correct: { a: 'dedup', b: 'serwer', c: 'wersja', d: 'braki', e: 'srm', f: 'test' },
    wrong: { a: 'test', b: 'serwer', c: 'wersja', d: 'braki', e: 'srm', f: 'dedup' },
  },
};

// ───────────── 3. liczbowe: rozcieńczony efekt ─────────────
export const Z3_SHARES = Array.from({ length: WEEK }, (_, k) => Math.round(adoptionDay(k, 0.3) * 100));
const z3Sum = Z3_SHARES.reduce((a, b) => a + b, 0), z3Mean = z3Sum / WEEK / 100, z3Answer = TRUE_EFFECT * z3Mean;
const pctList = fmtList(Z3_SHARES.map((v) => fmtInt(v)));
const z3: NumericTask = {
  kind: 'liczbowe', id: '12.11-z3', title: 'Efekt po dacie wdrożenia', unit: 'ms',
  prompt: `Prawdziwy efekt buildu na czas klatki to ${fmtFixed(TRUE_EFFECT, 1)} ms. W tygodniu po wdrożeniu nowa wersja ma kolejno ${pctList}% sesji (każdy dzień ma tyle samo sesji). Jaki efekt pokaże porównanie tygodnia po z tygodniem przed, jeśli okresy dzielimy po dacie?`,
  answer: z3Answer, tolerance: 0.02, answerText: `${fmtFixed(z3Answer, 2)} ms`,
  mistakes: [
    { value: TRUE_EFFECT, tolerance: 0.02, message: 'To efekt bez rozcieńczenia. Po dacie w okresie „po” są też sesje starej wersji.' },
    { value: TRUE_EFFECT * Z3_SHARES[WEEK - 1] / 100, tolerance: 0.02, message: 'To udział z ostatniego dnia. Okres „po” to cały tydzień.' },
    { value: TRUE_EFFECT * Z3_SHARES[0] / 100, tolerance: 0.02, message: 'To udział z pierwszego dnia. Okres „po” to cały tydzień.' },
    { value: -z3Answer, tolerance: 0.02, message: 'Znak: build skraca czas klatki, więc efekt jest ujemny.' },
  ],
  hints: [
    `W dniu z udziałem ${fmtInt(Z3_SHARES[0])}% tylko ${fmtInt(Z3_SHARES[0])}% sesji ma efekt, reszta ma zero.`,
    `Policz średni udział nowej wersji w tygodniu: suma udziałów = ${fmtInt(z3Sum)}%, a dni jest ${fmtInt(WEEK)}.`,
    `suma udziałów = ${Z3_SHARES.map((v) => fmtInt(v)).join(' + ')} = ${fmtInt(z3Sum)}%, czyli ${fmtNum(z3Sum / 100)}; średni udział = ${fmtNum(z3Sum / 100)} / ${WEEK} = ${fmtFixed(z3Mean, 3)}; efekt widoczny = ${fmtFixed(TRUE_EFFECT, 1)} × ${fmtFixed(z3Mean, 3)} = ${fmtFixed(TRUE_EFFECT * Math.round(z3Mean * 1000) / 1000, 2)} ms.`,
  ],
  solution: [
    `średni udział nowej wersji = ${fmtNum(z3Sum / 100)} / ${WEEK} = ${fmtFixed(z3Mean, 3)}, czyli ${fmtNum(z3Mean * 100, 1)}%`,
    `efekt widoczny = efekt prawdziwy × średni udział = ${fmtFixed(TRUE_EFFECT, 1)} × ${fmtFixed(z3Mean, 3)} = ${fmtFixed(TRUE_EFFECT * Math.round(z3Mean * 1000) / 1000, 2)} ms`,
  ],
  explanation: `Podział po dacie miesza sesje obu wersji: efekt widzi tylko tyle sesji, ile średnio miało nową wersję. Wersja z rekordu usuwa to rozcieńczenie i przy losowej aktualizacji daje pełne ${fmtFixed(TRUE_EFFECT, 1)} ms. W prawdziwych danych gracze sami wybierają moment aktualizacji (szybciej aktywniejsi i ci z mocniejszym sprzętem), więc sesje według wersji porównuj w warstwach sprzętu i w tych samych dniach.`,
  samples: { correct: fmtFixed(z3Answer, 2), wrong: fmtFixed(TRUE_EFFECT, 1) },
};

// ───────────── 4. manipulacja: najmniejszy zestaw sprawdzeń ─────────────
export const MCAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 16 };
export const LIMIT_PP = 0.2;
const TOGGLES: Record<(typeof CHECKS)[number], [string, string]> = {
  dedup: ['fixDedup', 'Duplikaty po kluczu'], test: ['fixTest', 'Filtr ruchu testowego'], server: ['fixServer', 'Czas serwera'],
  strata: ['fixStrata', 'Braki w grupach'], version: ['fixVersion', 'Wersja z rekordu'], srm: ['fixSrm', 'Proporcje próby'],
};
const count = (f: Fixes): number => CHECKS.filter((c) => f[c]).length;
interface MS { d: Data; f: Fixes; best: number }
const qualifies = (d: Data, f: Fixes): boolean => Math.abs(report(d, f).crashRate - truthOf(d).crashRate) * 100 < LIMIT_PP;
/** Najmniejsza liczba włączonych sprawdzeń, przy której odsetek awarii mieści się w granicy (po wszystkich 64 zestawach). */
function bestCount(d: Data): number {
  let best = Infinity;
  for (let m = 0; m < 1 << CHECKS.length; m++) {
    const f = Object.fromEntries(CHECKS.map((c, k) => [c, ((m >> k) & 1) === 1])) as Fixes;
    if (qualifies(d, f)) best = Math.min(best, count(f));
  }
  return best;
}
const manipDemo: Demo<MS> = {
  params: CHECKS.map((c) => ({ id: TOGGLES[c][0], label: TOGGLES[c][1], kind: 'toggle' as const, default: false })),
  init: (env) => {
    const d = buildData(env);
    return { d, f: Object.fromEntries(CHECKS.map((c) => [c, env.params[TOGGLES[c][0]] === true])) as Fixes, best: bestCount(d) };
  },
  view: ({ d, f }) => {
    const r = report(d, f).crashRate, t = truthOf(d).crashRate;
    return {
      camera: MCAM,
      actors: barsActors('awarie', [
        { key: 'teraz', label: 'awarie w raporcie', value: r, text: fmtCrash(r), color: 'blue', tags: ['awarie'] },
        { key: 'prawda', label: 'prawda', value: t, text: fmtCrash(t), color: 'accent', opacity: 0.45 },
      ], 0.22, { x0: -6.5, x1: 6.5, y0: -5.6, y1: 5.4 }),
      caption: 'Kafelek „awarie” przy włączonych sprawdzeniach i prawda obok.',
    };
  },
};
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '12.11-z4', title: 'Najmniejszy zestaw sprawdzeń',
  prompt: `Włącz najmniejszy zestaw sprawdzeń, przy którym odsetek awarii różni się od prawdy o mniej niż ${fmtNum(LIMIT_PP, 1)} punktu procentowego.`,
  demo: manipDemo,
  check: (state) => {
    const s = state as MS, r = report(s.d, s.f).crashRate, diff = Math.abs(r - truthOf(s.d).crashRate) * 100, n = count(s.f);
    const ok = qualifies(s.d, s.f) && n === s.best;
    const status = `Odsetek awarii ${fmtCrash(r)}, różnica ${fmtFixed(diff, 2)} punktu procentowego, włączone sprawdzenia: ${fmtInt(n)}.${qualifies(s.d, s.f) && !ok ? ' Mieści się, ale da się mniejszym zestawem.' : ''}`;
    return { ok, status };
  },
  hints: [
    'Która usterka trafia nierówno w sesje z awarią?',
    'Po awarii klient częściej ponawia wysyłkę, więc kopie zawyżają odsetek awarii. Pozostałe przełączniki nie zmieniają tego kafelka albo zmieniają go mało.',
    `Wodospad: surowo ok. ${fmtPct(ANCHOR_RAW_CRASH, 0)}, bez kopii ${fmtCrash(ANCHOR_DEDUP_CRASH)} (różnica ${fmtFixed((ANCHOR_CRASH - ANCHOR_DEDUP_CRASH) * 100, 2)} punktu procentowego), bez kopii i bez testów dokładnie prawda. Wystarczy sama deduplikacja.`,
  ],
  explanation: `Sama deduplikacja daje odsetek o ${fmtFixed((ANCHOR_CRASH - ANCHOR_DEDUP_CRASH) * 100, 2)} punktu procentowego niższy od prawdy — mieści się w granicy jednym przełącznikiem. Sam filtr ruchu testowego nie pomaga: boty nie mają awarii, więc ich usunięcie nawet podnosi odsetek.`,
  samples: {
    correct: { fixDedup: true, fixTest: false, fixServer: false, fixStrata: false, fixVersion: false, fixSrm: false },
    wrong: { fixDedup: false, fixTest: true, fixServer: false, fixStrata: false, fixVersion: false, fixSrm: false },
  },
};

// ───────────── 5. znajdź błąd ─────────────
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '12.11-z5', title: 'Notatka po wdrożeniu buildu 1.7',
  prompt: 'Wskaż zdania notatki, które są błędne.',
  context: 'Notatka zespołu po wdrożeniu buildu 1.7 w połowie tygodnia testowego.',
  segments: [
    { id: 's1', text: `Awarie wzrosły z ${fmtPct(ANCHOR_CRASH, 0)} do ${fmtPct(ANCHOR_RAW_CRASH, 0)}, więc build 1.7 jest mniej stabilny.`, isError: true, why: `Wzrost robią kopie ponowionych wysyłek: po deduplikacji odsetek wraca do ok. ${fmtPct(ANCHOR_CRASH, 0)}.` },
    { id: 's2', text: 'Duplikaty usunęliśmy po `zdarzenie_id`, zostawiając pierwszą kopię.', isError: false, why: 'Tak się deduplikuje: po kluczu, który jest jeden dla jednego prawdziwego zdarzenia.' },
    { id: 's3', text: 'Okresy przed/po wyznaczyliśmy datą wdrożenia.', isError: true, why: `Po dacie efekt jest rozcieńczony do ok. ${fmtPct(ANCHOR_SHARE, 0)} (w okresie „po” część sesji to stara wersja); wersję bierzemy z rekordu.` },
    { id: 's4', text: 'Profil godzinowy liczymy w czasie serwera przeliczonym na strefę gracza.', isError: false, why: 'Czas serwera jest wspólny dla wszystkich; przeliczenie na znaną strefę gracza nie przesuwa nikogo przypadkiem.' },
  ],
  correctReasoning: `Po deduplikacji po kluczu i filtrze ruchu testowego awarie wynoszą ok. ${fmtPct(ANCHOR_CRASH, 0)}, tyle co zwykle — build 1.7 nie jest mniej stabilny. Okresy wyznaczamy wersją z rekordu, a profil godzinowy liczymy w czasie serwera.`,
  hints: [
    'Przy każdym zdaniu zapytaj, czy liczba nie jest skutkiem jednej z usterek z listy.',
    'Błędne są dwa zdania. Oba wyciągają wniosek z liczby, którą zrobiła usterka z listy, a nie prawdziwa zmiana.',
    'Błędne są s1 (wzrost to duplikaty) i s3 (wersja z rekordu, nie z daty). s2 i s4 są poprawne.',
  ],
  explanation: 'Błędne są s1 i s3. Deduplikacja po kluczu i czas serwera to poprawne punkty listy.',
  samples: { correct: ['s1', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
