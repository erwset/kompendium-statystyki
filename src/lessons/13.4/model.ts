/** Lekcja 13.4 — katalog typowych błędów: stała lista pułapek, notatka z pytania, wodospad z 13.S1. */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import { drawSessionFrames } from '../../world';

export const FAMILY_IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];

export interface Family {
  id: FamilyId;
  /** Nazwa rodziny. */
  name: string;
  /** Pytanie diagnostyczne w pełnym brzmieniu. */
  question: string;
  /** To samo pytanie skrócone (ściąga). */
  short: string;
  /** Słowo nad kolumną mapy (≤ 12 znaków). */
  head: string;
}

export const FAMILIES: readonly Family[] = [
  { id: 'A', name: 'Jednostka i liczebność', head: 'jednostka', question: 'Co jest jednym wierszem i ile jest naprawdę niezależnych jednostek?', short: 'Co jest jednym wierszem i ile jest niezależnych jednostek?' },
  { id: 'B', name: 'Jak dane trafiły do tabeli', head: 'dobór', question: 'Kogo lub czego brakuje i dlaczego?', short: 'Kogo brakuje i dlaczego?' },
  { id: 'C', name: 'Czy liczba mówi to, co myślę', head: 'liczenie', question: 'Jak policzono tę liczbę i co się zmienia, gdy zmienią się wagi?', short: 'Jak policzono tę liczbę i co ją waży?' },
  { id: 'D', name: 'Z czym porównuję', head: 'porównanie', question: 'Co jeszcze zmieniło się w tym czasie?', short: 'Co jeszcze zmieniło się w tym czasie?' },
  { id: 'E', name: 'Ile analiz i jak czytam wynik', head: 'ile analiz', question: 'Ile porównań zrobiłem i kiedy wybrałem to jedno?', short: 'Ile porównań zrobiłem i kiedy wybrałem to jedno?' },
  { id: 'F', name: 'Skąd pochodzi losowość', head: 'losowość', question: 'Czy losowanie było naprawdę losowe i niezależne?', short: 'Czy losowanie było losowe i niezależne?' },
  { id: 'G', name: 'Jak to pokazuję', head: 'pokazanie', question: 'Czy wykres i zdanie mówią tyle samo co liczby?', short: 'Czy wykres i zdanie mówią tyle samo co liczby?' },
];
export const familyOf = (id: FamilyId): Family => FAMILIES.find((f) => f.id === id)!;

export interface Pitfall {
  id: string;
  family: FamilyId;
  /** Podpis karty na mapie (≤ 12 znaków). */
  short: string;
  name: string;
  /** Kusząca myśl (bez cudzysłowów). */
  claim: string;
  /** Objaw w danych lub raporcie. */
  symptom: string;
  /** Lekcja, która wyjaśnia i naprawia. */
  owner: string;
  /** Inne lekcje, w których pułapka się pojawia. */
  also: readonly string[];
}

type Row = [string, string, string, string, string, string, ...string[]];
const fam = (family: FamilyId, rows: Row[]): Pitfall[] =>
  rows.map(([id, short, name, claim, symptom, owner, ...also]) => ({ id, family, short, name, claim, symptom, owner, also }));

export const CATALOG: readonly Pitfall[] = [
  ...fam('A', [
    ['A1', 'pseudorepl.', 'Pseudoreplikacja', 'Mam milion wierszy, więc wynik jest pewny.', 'Bardzo małe p albo wąski przedział przy ogromnej liczbie wierszy od niewielu sesji lub graczy.', '12.1', '5.8', '7.1'],
    ['A2', 'JOIN mnoży', 'Złączenie mnoży wiersze', 'Po złączeniu tabel każda sesja jest nadal jednym wierszem.', 'Po złączeniu jest więcej wierszy niż sesji, a sumy rosną.', '0.3', '5.6'],
    ['A3', 'śr. ze śr.', 'Średnia ze średnich', 'Średnia ze średnich stref to średnia całej Stacji.', 'Wynik różni się od średniej liczonej wprost z sesji, bo strefy mają różnie dużo sesji.', '1.13'],
    ['A4', 'duplikaty', 'Duplikaty zdarzeń', 'Każdy wiersz to osobne zdarzenie.', 'Ten sam identyfikator zdarzenia występuje kilka razy.', '12.11'],
    ['A5', 'bootstrap', 'Bootstrap lub tasowanie po próbkach zamiast sesji', 'Losuję wiersze, więc przedział obejmuje całą zmienność.', 'Przedział z bootstrapu jest dużo węższy, niż sugerują różnice między sesjami.', '6.9', '12.3'],
    ['A6', 'iloraz', 'Niepewność ilorazu jak dla niezależnych zdarzeń', 'Tempo to zdarzenia przez czas, więc niepewność liczę jak dla zliczeń.', 'Przedział tempa liczony z samych zliczeń, choć sesje wyraźnie różnią się tempem.', '6.13'],
  ]),
  ...fam('B', [
    ['B1', 'utrata logów', 'Przeżywalność i utrata logów przy awarii', 'Sesje z awarią są w danych tak samo jak inne.', 'Odsetek awarii spada razem z liczbą sesji, które wysłały log.', '5.12'],
    ['B2', 'widoczni', 'Wśród tych, których widzimy (Berkson)', 'Wśród graczy w danych zależność wygląda tak, więc tak jest wszędzie.', 'Zależność pojawia się dopiero po filtrze, który przepuszcza tylko część graczy.', '2.4', '2.15'],
    ['B3', 'ruch testowy', 'Ruch testowy w danych', 'Wszystkie sesje to prawdziwi gracze.', 'Sesje o równej długości, w nocy, w jednej strefie: boty i testerzy.', '12.11'],
    ['B4', 'sampler', 'Popsuty sampler (niezgodność proporcji)', 'Sampler bierze stały odsetek sesji, więc próba jest losowa.', 'Proporcje grup w próbie odbiegają od zaplanowanych.', '5.23'],
    ['B5', 'krok zapisu', 'Zmiana częstości próbkowania', 'Metryka się zmieniła, więc zmieniło się zachowanie graczy.', 'Droga albo liczba zdarzeń zmienia się dokładnie w dniu zmiany samplera.', '5.11', '12.5', '13.S5'],
    ['B6', 'co klatkę', 'Zapis co klatkę', 'Średnia z próbek zapisywanych co klatkę to średnia w czasie.', 'Wolne fragmenty gry mają mniej próbek niż płynne, więc średnia jest zbyt optymistyczna.', '5.15'],
    ['B7', 'cenzurowanie', 'Cenzurowanie: „wrócił do dziś”', 'Nowa kohorta wraca rzadziej, więc gra się pogorszyła.', 'Grupa obserwowana krócej ma niższy odsetek zdarzeń, które wymagają czasu.', '12.10', '12.6', '8.I1'],
    ['B8', 'zły poziom', 'Losowanie na złym poziomie', 'Losuję sesje, więc mam losową próbę graczy.', 'Gracze z wieloma sesjami są w próbie nadreprezentowani.', '5.6'],
  ]),
  ...fam('C', [
    ['C1', 'długi ogon', 'Średnia przy długim ogonie', 'Średnia mówi, jak jest typowo.', 'Średnia leży wyraźnie nad medianą; kilka skrajnych sesji ciągnie ją w górę.', '1.3', '2.14'],
    ['C2', 'średnia FPS', 'Średnia z kolumny FPS', 'Średni FPS to średnia z kolumny FPS.', 'Średnia z kolumny FPS nie zgadza się z liczbą klatek podzieloną przez czas.', '12.8', '5.15'],
    ['C3', 'śr. kątów', 'Średnia z kątów', 'Średni kierunek to średnia liczb w stopniach.', 'Średnia z kierunków tuż po obu stronach północy wychodzi na południe.', '12.9', '0.2'],
    ['C4', '% a punkty', 'Procenty a punkty procentowe', 'Wzrost odsetka o kilka punktów to wzrost o tyle samo procent.', 'Raport miesza „o … procent” i „o … punktów procentowych”.', '1.12'],
    ['C5', 'mianownik', 'Zły mianownik: na sesję zamiast na godzinę', 'Błędów na sesję jest mniej, więc gra ma mniej błędów.', 'Zmieniła się długość sesji, a metryka jest liczona na sesję.', '13.1', '1.12'],
    ['C6', 'Simpson', 'Paradoks Simpsona i efekt składu', 'Całość się poprawiła, więc poprawiła się każda grupa.', 'Średnia całości idzie w inną stronę niż średnie w każdej grupie.', '1.14', '2.5'],
    ['C7', 'mapa surowa', 'Mapa bez normalizacji przez obecność', 'Najwięcej zdarzeń jest tutaj, więc to miejsce jest problemem.', 'Gorące miejsca pokrywają się z miejscami, w których gracze po prostu długo przebywają.', '12.2', '12.7'],
    ['C8', 'śr. p99', 'Średnia z percentyli serwerów', 'Średnia z p99 serwerów to p99 całości.', 'Percentyl całości policzony jako średnia percentyli z części danych.', '1.2'],
    ['C9', 'p99 z małej', 'p99 z małej próby', 'p99 z kilkudziesięciu sesji to dokładna liczba.', 'Percentyl skacze między dniami bardziej niż zmiana, którą badamy.', '6.7', '1.2', '5.20'],
  ]),
  ...fam('D', [
    ['D1', 'korelacja', 'Korelacja wzięta za przyczynę', 'Idą razem, więc jedno powoduje drugie.', 'Wniosek przyczynowy z danych obserwacyjnych bez grupy porównawczej.', '11.1', '1.10'],
    ['D2', 'trend', 'Trend w porównaniu przed/po', 'Po wdrożeniu jest lepiej, więc to zasługa wdrożenia.', 'Metryka poprawiała się już przed zmianą.', '11.4', '7.1', '11.7'],
    ['D3', 'rytm tyg.', 'Niepełny tydzień i rytm', 'Trzy dni po i tydzień przed to nadal porównanie średnich.', 'Okna porównania obejmują różne dni tygodnia.', '10.8'],
    ['D4', 'skład', 'Zmiana składu', 'Średnia spadła, więc każdy gracz ma lepiej.', 'W tym samym czasie zmienił się udział sprzętu, stref albo typów graczy.', '11.11', '11.4'],
    ['D5', 'regresja', 'Regresja do średniej', 'Naprawiliśmy najgorsze strefy i wszystkie się poprawiły.', 'Poprawa grup wybranych dlatego, że miały skrajnie zły wynik.', '9.7', '11.4'],
    ['D6', 'zderzak', 'Kontrola zderzaka', 'Im więcej zmiennych kontroluję, tym lepiej.', 'W porównaniu wyrównano zmienną, na którą działa i przyczyna, i skutek.', '11.5'],
    ['D7', 'szeregi', 'Pozorna korelacja szeregów', 'Dwa szeregi rosną razem, więc są powiązane.', 'Wysoka korelacja dwóch szeregów, które mają własne trendy.', '10.4'],
    ['D8', 'pomiar', 'Zmiana pomiaru', 'Liczba się zmieniła, więc zmieniło się zjawisko.', 'W tym samym czasie zmieniono definicję, licznik albo sampler.', '11.4', '5.11'],
    ['D9', 'dwie wersje', 'Mieszanie wersji klienta', 'Po wdrożeniu wszyscy grają na nowym buildzie.', 'W oknie „po” część sesji ma jeszcze starą wersję klienta.', '12.11', '11.4'],
    ['D10', 'wygładzanie', 'Wygładzanie przesuwa datę zmiany', 'Średnia krocząca pokazuje, kiedy nastąpiła zmiana.', 'Na wykresie wygładzonym zmiana zaczyna się przed wdrożeniem albo długo po nim.', '10.3', '1.16'],
  ]),
  ...fam('E', [
    ['E1', 'p ≠ szansa', 'Wartość p jako szansa hipotezy', 'Małe p to mała szansa, że wynik jest przypadkiem.', 'Raport opisuje wartość p jako prawdopodobieństwo hipotezy.', '7.2', '2.7'],
    ['E2', 'brak istotn.', 'Brak istotności jako brak efektu', 'Nieistotne, więc efektu nie ma.', 'Szeroki przedział obejmuje i zero, i duże efekty, a wniosek brzmi „bez zmian”.', '7.12', '7.3'],
    ['E3', 'ważność', 'Istotne jako ważne', 'Wynik jest bardzo istotny, więc efekt jest duży.', 'Bardzo małe p przy efekcie poniżej progu ważności.', '7.5'],
    ['E4', 'wiele testów', 'Wiele porównań', 'Jedno z wielu porównań wyszło istotne, więc coś znaleźliśmy.', 'Kilka istotnych wyników wśród bardzo wielu sprawdzonych.', '7.8', '12.4', '12.7'],
    ['E5', 'ogród', 'Ogród rozwidlających się ścieżek', 'Zrobiłem tylko jedną analizę.', 'Metrykę, okno i filtry wybrano po obejrzeniu danych.', '7.9', '13.2'],
    ['E6', 'podglądanie', 'Podglądanie wyników', 'Sprawdzam codziennie i kończę test, gdy wyjdzie istotny.', 'Test zakończono w dniu, w którym wynik pierwszy raz wyszedł istotny.', '7.10', '13.2'],
    ['E7', 'częstość baz', 'Częstość bazowa przy alarmach', 'Alarm prawie nigdy się nie myli, więc alarm to prawie pewny problem.', 'Przy rzadkim problemie większość alarmów okazuje się fałszywa.', '2.7', '10.6'],
    ['E8', 'sens przedz.', '„Prawda jest w przedziale z szansą 95%”', 'Prawdziwa wartość leży w tym przedziale z szansą 95%.', 'Policzony przedział opisany jako szansa dla jednej, stałej liczby.', '6.5'],
    ['E9', 'mała próba', 'Złudzenie gracza i mała próba', 'Kilka dobrych sesji z rzędu to już trend.', 'Wniosek z kilku sesji albo z jednej serii.', '2.1'],
    ['E10', 'gorący punkt', 'Gorący punkt z szumu', 'Ta komórka mapy ma najwięcej zdarzeń, więc coś tam jest.', 'Jedno gorące miejsce wśród setek komórek, bez poprawki na wiele porównań.', '12.3', '5.18'],
  ]),
  ...fam('F', [
    ['F1', 'ziarno zegar', 'Ziarno z zegara', 'Ziarno z zegara jest losowe.', 'Sesje startujące w tej samej chwili dostają te same losowania.', '4.1', '13.S6'],
    ['F2', 'płaski hist.', 'Równy histogram jako dowód dobrego generatora', 'Histogram wyników jest równy, więc generator jest dobry.', 'Pojedyncze wartości rozkładają się równo, a pary kolejnych już nie.', '4.19', '4.5'],
    ['F3', 'ta sama sól', 'Ta sama sól do dwóch losowań', 'Dwa losowania z jednej funkcji skrótu są niezależne.', 'Ci sami gracze trafiają do grupy testowej w dwóch eksperymentach.', '4.12', '5.5'],
    ['F4', 'modulo', 'Obciążenie modulo i niskie bity', 'Liczba losowa modulo liczba wyników daje równe szanse.', 'Niektóre wyniki wypadają częściej, a najniższe bity powtarzają krótki cykl.', '4.13', '4.6'],
  ]),
  ...fam('G', [
    ['G1', 'obcięta oś', 'Obcięta oś', 'Słupki pokazują, jak bardzo wyniki się różnią.', 'Oś nie zaczyna się od zera, więc mała różnica wygląda na wielką.', '13.3'],
    ['G2', 'słupki błędu', 'Słupki błędu bez podpisu i nakładające się przedziały', 'Przedziały się nakładają, więc różnicy nie ma.', 'Słupki bez opisu, czy to odchylenie, błąd standardowy czy przedział.', '13.3', '7.6'],
    ['G3', 'okno czasu', 'Okno czasu dobrane pod tezę', 'Wykres od tego miesiąca dobrze pokazuje trend.', 'Wykres zaczyna się tuż po skrajnym punkcie.', '13.3', '10.8'],
    ['G4', 'za mocne', 'Zdanie mocniejsze niż dowód', 'Wynik się zgadza, więc build rozwiązał problem.', 'Wniosek przyczynowy z naiwnego porównania przed/po.', '11.17'],
    ['G5', 'podwójna oś', 'Podwójna oś', 'Linie idą razem, więc wielkości są powiązane.', 'Dwie skale dobrane tak, że linie nakładają się na siebie.', '13.3'],
  ]),
];
export const pitfall = (id: string): Pitfall => CATALOG.find((p) => p.id === id)!;
export const byFamily = (f: FamilyId): Pitfall[] => CATALOG.filter((p) => p.family === f);
/** Numer części kompendium z id lekcji („13.S5” → 13, „8.I1” → 8). */
export const partOf = (lessonId: string): number => Number(lessonId.split('.')[0]);
export const lessonsOf = (p: Pitfall): string[] => [p.owner, ...p.also];
/** W kompendium jest ok. tylu pułapek w lekcjach (przegląd części 13). */
export const TRAPS_IN_COMPENDIUM = 550;

// ───────────────────────────── objawy (piaskownica, krok 3) ─────────────────────────────

export interface Symptom { id: string; text: string; matches: readonly string[] }
export const SYMPTOMS: readonly Symptom[] = [
  { id: 'p0', text: 'p bliskie zera przy ogromnej liczbie wierszy', matches: ['A1', 'A5'] },
  { id: 'simpson', text: 'średnia całości się zmieniła, a w każdej klasie sprzętu bez zmian', matches: ['C6', 'D4'] },
  { id: 'zaraz', text: 'wynik bardzo dobry zaraz po wdrożeniu', matches: ['D2', 'D5'] },
  { id: 'kohorta', text: 'nowa kohorta wraca rzadziej niż stara', matches: ['B7'] },
  { id: 'waski', text: 'bardzo wąski przedział przy wielu próbkach od niewielu graczy', matches: ['A1', 'A5'] },
  { id: 'logi', text: 'odsetek awarii spadł razem z liczbą sesji wysyłających log', matches: ['B1'] },
  { id: 'fps', text: 'każda klasa sprzętu ma niższy FPS, a średnia całości wzrosła', matches: ['C6'] },
  { id: 'najgorsze', text: 'naprawione najgorsze strefy wszystkie się poprawiły', matches: ['D5'] },
  { id: 'sektory', text: 'kilka istotnych sektorów wśród wielu sprawdzonych', matches: ['E4', 'E10'] },
  { id: 'sampler', text: 'w tym samym tygodniu zmieniono sampler', matches: ['B5', 'D8'] },
  { id: 'sesja', text: 'metryka na sesję, a sesje się skróciły', matches: ['C5'] },
  { id: 'mapa', text: 'nowe gorące miejsce na mapie', matches: ['C7', 'E10'] },
];
/** Objawy pokazane w kroku 3 (pierwsze trzy). */
export const STEP_SYMPTOMS = SYMPTOMS.slice(0, 3);

// ───────────────────────────── notatka z pytania ─────────────────────────────

export const BUILD = '1.8';
export const ERR_PER_SESSION_BEFORE = 0.5;
export const ERR_PER_SESSION_AFTER = 0.3;
export const SESSION_MIN_BEFORE = 20;
export const SESSION_MIN_AFTER = 14;
export const NOTE_EVENTS_MLN = 1.2;
export const NOTE_P = 0.0001;
export const MIN_PER_HOUR = 60;

export const perHour = (perSession: number, minutes: number): number => (perSession * MIN_PER_HOUR) / minutes;
export const RATE_BEFORE = perHour(ERR_PER_SESSION_BEFORE, SESSION_MIN_BEFORE); // 1,50
export const RATE_AFTER = perHour(ERR_PER_SESSION_AFTER, SESSION_MIN_AFTER); // 1,29
/** Spadek „na sesję” z notatki (0,40) i spadek na godzinę (0,14), liczony z pokazanych liczb (dwa miejsca). */
export const DROP_PER_SESSION = 1 - ERR_PER_SESSION_AFTER / ERR_PER_SESSION_BEFORE;
export const round2 = (x: number): number => Math.round(x * 100) / 100;
export const DROP_PER_HOUR = 1 - round2(RATE_AFTER) / round2(RATE_BEFORE);
export const SESSION_SHORTER = 1 - SESSION_MIN_AFTER / SESSION_MIN_BEFORE;

export interface NoteSentence {
  id: string;
  /** Tekst zdania ze stałych. */
  text: string;
  /** Karty katalogu, które zdanie zapala (pusta = zdanie bez błędu). */
  cards: readonly string[];
  /** Krok, w którym błąd zostaje znaleziony. */
  foundAt: StepId | null;
}

// ───────────────────────────── kroki ─────────────────────────────

export const STEP_ORDER = ['katalog', 'pytania', 'objaw', 'ab', 'cd', 'efg', 'suma', 'kolejnosc', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
/** Rodziny, których pytania zadaje krok notatki. */
export const STEP_FAMILIES: Partial<Record<StepId, readonly FamilyId[]>> = { ab: ['A', 'B'], cd: ['C', 'D'], efg: ['E', 'F', 'G'] };

// ───────────────────────────── wodospad z 13.S1 ─────────────────────────────

export const TREND_MS = -0.56;
export const MIX_MS = -0.9;
export const BUILD_MS = -0.8;
export const NAIVE_MS = TREND_MS + MIX_MS + BUILD_MS; // −2,26
/** Co zostaje przypisane buildowi po poprawkach (skład, trend). */
export const leftForBuild = (fixMix: boolean, fixTrend: boolean): number => NAIVE_MS - (fixMix ? MIX_MS : 0) - (fixTrend ? TREND_MS : 0);
export const PREDICT_TOL = 0.05;
export function buildGuessVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = leftForBuild(true, false), d = Math.abs(g - truth);
  if (d <= PREDICT_TOL) return 'trafione';
  // nazwane pomyłki: „jedna poprawka wystarczy” (sam build) i brak poprawki (naiwny wynik)
  if (Math.abs(g - BUILD_MS) < d || Math.abs(g - NAIVE_MS) < d) return 'daleko';
  return d <= 0.2 ? 'blisko' : 'daleko';
}

// ───────────────────────────── pułapka 1: połowa wierszy w sekundach ─────────────────────────────

export const TRAP_N = 1000, STREAM_TRAP = 1, MS_PER_S = 1000;
/** Strumień losowania przykładowej karty w ostatnim kroku. */
export const STREAM_PICK = 2;
/** Arena, 1 000 sesji z `drawSessionFrames`; przy `broken` co druga sesja zapisana w sekundach. */
export function trapFrames(env: Env, broken: boolean): number[] {
  const xs = Array.from(drawSessionFrames(TRAP_N, env.rng(STREAM_TRAP), { zone: 'arena' }).frameMs);
  return broken ? xs.map((v, i) => (i % 2 === 1 ? v / MS_PER_S : v)) : xs;
}
export const trapMean = (env: Env, broken: boolean): number => mean(trapFrames(env, broken));
