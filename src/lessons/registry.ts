/**
 * CAŁY spis treści kompendium jako dane — przepisany z docs/PLAN.md, rozdz. 5 (części 0–14).
 *
 * Zbudowane są tylko cztery lekcje pilota (status 'pilot'); reszta ma status 'planowana'
 * i w spisie treści jest wyszarzona. Zgodność z planem (id, poziom, oznaczenie [3D], liczba
 * pozycji) pilnuje tests/registry.test.ts.
 *
 * Pola `scene` i `task` to zwykły tekst bez znakowania (wzory słowne w cudzysłowach „…”).
 */
import type { Level } from '../engine/types';

export interface RegistryPart {
  id: number;
  title: string;
  /** O czym jest część (dla części 3 i 8 także stała budowa karty i zadania stałe). */
  blurb: string;
}

/** Podgrupa: tabele A–J w części 8, studia przypadków w części 13. */
export interface RegistryGroup {
  id: string;
  part: number;
  title: string;
}

export interface RegistryEntry {
  /** '2.1', '8.A1', '8.C0', '13.S1' … */
  id: string;
  part: number;
  /** id podgrupy */
  group?: string;
  /** tytuł tematu z rozdz. 5 planu */
  title: string;
  /** R → 'rdzeń', P → 'pogłębienie', D → 'dodatek' */
  level: Level;
  /** oznaczenie [3D] */
  scene3d: boolean;
  status: 'pilot' | 'planowana';
  /** co pokazuje scena */
  scene: string;
  /** główne zadanie */
  task?: string;
  /** id lekcji wymaganych wcześniej (tylko oczywiste) */
  requires: string[];
}

// ───────────────────────────── części i podgrupy ─────────────────────────────

export const parts: RegistryPart[] = [
  {
    id: 0,
    title: 'Start',
    blurb: 'Jak korzystać z kompendium i jak patrzeć na dane telemetryczne, zanim cokolwiek policzymy.',
  },
  {
    id: 1,
    title: 'Statystyka opisowa',
    blurb: 'Jak opisać dane kilkoma liczbami i wykresami: środek, rozrzut, kształt, zależność, przestrzeń i czas.',
  },
  {
    id: 2,
    title: 'Prawdopodobieństwo',
    blurb: 'Co znaczy szansa, jak się ją liczy i jak zmienia ją dodatkowa wiedza.',
  },
  {
    id: 3,
    title: 'Rozkłady',
    blurb:
      'Każda karta: mechanizm, który wytwarza rozkład (animowana „maszyna”) → kształt i suwaki parametrów → średnia i rozrzut słownie → gdzie występuje w telemetrii → jak rozpoznać w danych → pokrewne rozkłady. Zadanie stałe: dopasuj rozkład do opisu sytuacji; ustaw suwaki tak, by krzywa pasowała do danych.',
  },
  {
    id: 4,
    title: 'Generatory liczb pseudolosowych',
    blurb:
      'Jak maszyna, która nie umie losować, wytwarza liczby wyglądające na losowe — i jak z nich bezpiecznie korzystać.',
  },
  {
    id: 5,
    title: 'Próbkowanie',
    blurb:
      'Jak wybrać część danych (sesje, chwile, punkty w przestrzeni, wiersze z bazy), żeby wnioski o całości były poprawne.',
  },
  {
    id: 6,
    title: 'Od próby do wniosku: estymacja',
    blurb: 'Jak z próby oszacować wartość dla całości i powiedzieć, jak bardzo można się mylić.',
  },
  {
    id: 7,
    title: 'Logika testowania hipotez',
    blurb: 'Jak odróżnić prawdziwą zmianę od przypadku i czego wynik testu nie mówi.',
  },
  {
    id: 8,
    title: 'Katalog testów',
    blurb:
      'Każdy test to karta-lekcja o stałej budowie: pytanie, na które odpowiada → dane wejściowe → miara testowa słownie → świat „bez efektu” → algorytm krok po kroku → założenia → pułapki → wielkość efektu do podania obok → odpowiednik symulacyjny (permutacja/bootstrap) na tych samych danych → kod. Zadania stałe: (1) policz miarę ręcznie na małym zbiorze, (2) znajdź błąd w zastosowaniu, (3) manipulacja: złam założenie i zobacz skutek.',
  },
  {
    id: 9,
    title: 'Zależności i modele',
    blurb: 'Jak opisać zależność między wielkościami za pomocą modelu i kiedy model wprowadza w błąd.',
  },
  {
    id: 10,
    title: 'Szeregi czasowe',
    blurb: 'Dane uporządkowane w czasie: trend, rytm, autokorelacja, prognoza, anomalie i punkty zmiany.',
  },
  {
    id: 11,
    title: 'Przed i po: wnioskowanie przyczynowe',
    blurb: 'Jak z porównania przed/po w czasie wyciągnąć wniosek o przyczynie — i co może go podważyć.',
  },
  {
    id: 12,
    title: 'Telemetria przestrzeni 3D',
    blurb:
      'Metody z całego kompendium zastosowane do pozycji, trajektorii, map gęstości, wydajności i zachowania w sesji.',
  },
  {
    id: 13,
    title: 'Warsztat i studia przypadków',
    blurb: 'Jak przejść od pytania do raportu oraz wieloetapowe studia przypadków na danych ze Stacji.',
  },
  {
    id: 14,
    title: 'Uzupełnienia analityka',
    blurb: 'Tematy z codziennej pracy analityka spoza części 0–13: segmentacja, braki danych, metryki z zerami i kohorty, ranking małych grup, efekty sieciowe, modele predykcyjne, wartości skrajne, eksperymenty A/B, prognozy i metaanaliza.',
  },
];

export const groups: RegistryGroup[] = [
  { id: '8.A', part: 8, title: 'A. Jedna próba kontra wartość odniesienia' },
  { id: '8.B', part: 8, title: 'B. Dwie niezależne grupy (w tym „przed” i „po” na różnych sesjach)' },
  { id: '8.C', part: 8, title: 'C. Pary: te same jednostki przed i po' },
  { id: '8.D', part: 8, title: 'D. Więcej niż dwie grupy' },
  { id: '8.E', part: 8, title: 'E. Zgodność z rozkładem' },
  { id: '8.F', part: 8, title: 'F. Zależność' },
  { id: '8.G', part: 8, title: 'G. Kolejność, czas, losowość ciągu' },
  { id: '8.H', part: 8, title: 'H. Przestrzeń 3D i kierunki' },
  { id: '8.I', part: 8, title: 'I. Czas do zdarzenia' },
  { id: '8.J', part: 8, title: 'J. Wartości odstające' },
  { id: '13.S', part: 13, title: 'Studia przypadków' },
];

// ───────────────────────────── budowanie pozycji ─────────────────────────────

/** Oznaczenie poziomu z planu. */
type Kod = 'R' | 'P' | 'D';

interface Dodatki {
  /** scena przestrzenna — oznaczenie [3D] w planie */
  d3?: true;
  task?: string;
  req?: string[];
}

const LEVELS: Record<Kod, Level> = { R: 'rdzeń', P: 'pogłębienie', D: 'dodatek' };
const PILOT: ReadonlySet<string> = new Set(['2.1', '2.4', '2.7', '7.1']);

/** Podgrupa wynika z id: '8.A1' → '8.A', '8.C0' → '8.C', '13.S2' → '13.S'. */
function groupOf(id: string): string | undefined {
  return /^(8\.[A-J]|13\.S)\d+$/.exec(id)?.[1];
}

/** Jedna pozycja spisu. Część, podgrupa i status wynikają z id. */
function lek(id: string, kod: Kod, title: string, scene: string, extra: Dodatki = {}): RegistryEntry {
  const group = groupOf(id);
  return {
    id,
    part: Number(id.slice(0, id.indexOf('.'))),
    ...(group ? { group } : {}),
    title,
    level: LEVELS[kod],
    scene3d: extra.d3 === true,
    status: PILOT.has(id) ? 'pilot' : 'planowana',
    scene,
    ...(extra.task ? { task: extra.task } : {}),
    requires: extra.req ?? [],
  };
}

/** Karta testu z części 8: scena = pytanie + kluczowy obraz z tabeli planu. */
function test(id: string, kod: Kod, title: string, pytanie: string, obraz = '', extra: Dodatki = {}): RegistryEntry {
  return lek(id, kod, title, `Pytanie: ${pytanie}${obraz ? ` Kluczowy obraz: ${obraz}` : ''}`, extra);
}

/** Studium przypadku z części 13 (plan nie podaje poziomu — przyjęty rdzeń, jak dla reszty części 13). */
function studium(id: string, title: string, temat: string, req: string[]): RegistryEntry {
  return lek(id, 'R', title, `Studium wieloetapowe na danych ze Stacji, etapy odblokowują się po kolei: ${temat}.`, {
    req,
  });
}

// ───────────────────────────── spis ─────────────────────────────

export const entries: RegistryEntry[] = [
  // ── Część 0 — Start ──
  lek(
    '0.1',
    'R',
    'Jak czytać to kompendium',
    'Wzór słowny, żywe liczby, tłumacz symboli (Σ = „dodaj wszystkie”, kreska nad literą = „średnia z”, daszek = „oszacowanie”, indeks = „numer kolejny”).',
    { task: 'Przetłumacz trzy wzory z symboli na słowa.' },
  ),
  lek(
    '0.2',
    'R',
    'Rodzaje danych',
    'Kartoteka kolumn telemetrii: liczba ciągła, zliczenie, tak/nie, kategoria, kolejność, czas, pozycja 3D, kierunek.',
    { task: 'Przypisz typ do dziesięciu kolumn; dla każdej dozwolone działania (czy wolno uśredniać?).' },
  ),
  lek(
    '0.3',
    'R',
    'Co jest jednym wierszem',
    'Ten sam ruch w Stacji jako próbki, zdarzenia, sesje, użytkownicy, dni. Liczba wierszy ≠ ilość informacji.',
    { task: 'Dla pięciu pytań wskaż właściwą jednostkę.' },
  ),
  lek(
    '0.4',
    'R',
    'Histogram',
    'Klocki-pomiary spadają do koszyków. Suwak szerokości koszyka: za wąskie = szum, za szerokie = zatarty kształt.',
    { task: 'Manipulacja: znajdź szerokość, przy której widać dwa garby.' },
  ),
  lek(
    '0.5',
    'R',
    'Skala liniowa i logarytmiczna',
    'Czasy sesji z długim ogonem; przełącznik skali. „Krok na osi = razy 10”.',
    { task: 'Odczytaj wartości z osi logarytmicznej.', req: ['0.4'] },
  ),

  // ── Część 1 — Statystyka opisowa ──
  lek(
    '1.1',
    'R',
    'Średnia',
    'Klocki na belce-wadze; średnia to punkt podparcia, w którym belka stoi poziomo. Przesunięcie jednego klocka daleko przechyla całość.',
    { d3: true, task: 'Gdzie przesunie się punkt po dołożeniu sesji 10× dłuższej?' },
  ),
  lek(
    '1.2',
    'R',
    'Mediana i percentyle',
    'Klocki ustawiają się w szeregu od najmniejszego; mediana to środkowy, p95 to ten, za którym stoi 5%.',
    { task: 'Policz p90 dla 20 wartości; dlaczego p99 z 50 pomiarów jest bez sensu.' },
  ),
  lek(
    '1.3',
    'R',
    'Średnia kontra mediana',
    'Suwak długości ogona; obie miary rozjeżdżają się. Średnia ucinana i winsoryzowana.',
    { task: 'Wybór: którą miarę zaraportować dla czasu ładowania i dlaczego.', req: ['1.1', '1.2'] },
  ),
  lek(
    '1.4',
    'R',
    'Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD',
    'Od każdego klocka do średniej rysuje się odcinek; odcinek staje się kwadratem; „wariancja = suma pól kwadratów / liczba”; odchylenie to bok kwadratu o średnim polu.',
    { task: 'Policz ręcznie dla 5 wartości; który rozrzut przeżyje jedną wartość odstającą.', req: ['1.1'] },
  ),
  lek(
    '1.5',
    'P',
    'Dlaczego dzielimy przez n − 1',
    'Eksperyment: 10 000 małych prób, wariancja liczona przez n i przez n − 1 kontra prawda.',
    { task: 'Predykcja: w którą stronę myli się dzielenie przez n.', req: ['1.4'] },
  ),
  lek(
    '1.6',
    'R',
    'Wykres pudełkowy i wartości odstające',
    'Pudełko rośnie z posortowanych klocków. Reguła 1,5 × IQR, wynik z, odporny wynik z (na medianie i MAD).',
    {
      task: 'Usunąć czy zostawić — pięć przypadków (błąd pomiaru, bot, prawdziwy rekordzista…).',
      req: ['1.2', '1.4'],
    },
  ),
  lek(
    '1.7',
    'P',
    'Kształt rozkładu',
    'Skośność, „ciężkość ogona”, wiele garbów jako mieszanka (dwa typy sprzętu).',
    { task: 'Rozbij dwugarbny histogram czasów klatki na grupy.', req: ['0.4'] },
  ),
  lek(
    '1.8',
    'P',
    'Dystrybuanta empiryczna i wykres kwantyl–kwantyl',
    'Schodki „jaki odsetek jest poniżej x”; QQ jako zestawienie posortowanych klocków dwóch zbiorów.',
    { task: 'Odczytaj p95 ze schodków; rozpoznaj długi ogon na QQ.', req: ['1.2'] },
  ),
  lek(
    '1.9',
    'R',
    'Standaryzacja',
    'Przesunięcie i rozciągnięcie osi: „ile odchyleń od średniej”.',
    { task: 'Porównaj nietypowość czasu klatki i czasu ładowania.', req: ['1.4'] },
  ),
  lek(
    '1.10',
    'R',
    'Dwie zmienne: rozrzut, kowariancja, korelacja',
    'Punkty na płaszczyźnie; prostokąty od środka chmury (dodatnie i ujemne) sumują się w kowariancję; korelacja to to samo po standaryzacji. Obrót kamery pokazuje „górę” gęstości.',
    { d3: true, task: 'Predykcja: zgadnij korelację z chmury; czwórka Anscombe’a.', req: ['1.9'] },
  ),
  lek(
    '1.11',
    'P',
    'Korelacja rangowa (Spearman, Kendall)',
    'Zamiana wartości na miejsca w szeregu; zależność krzywa, ale stale rosnąca.',
    { task: 'Kiedy Pearson zaniża zależność.', req: ['1.10'] },
  ),
  lek(
    '1.12',
    'R',
    'Tabele krzyżowe, odsetki, wskaźniki',
    'Tabela jako mozaika. Odsetek, stosunek, tempo (zdarzenia na godzinę).',
    { task: 'Procent z wiersza czy z kolumny — cztery zdania do dopasowania.' },
  ),
  lek(
    '1.13',
    'R',
    'Średnia ważona i średnia ze średnich',
    'Średnia po próbkach, po sesjach i po użytkownikach dają trzy różne liczby; belka z klockami różnej masy.',
    { task: 'Policz wszystkie trzy i powiedz, na jakie pytanie odpowiada każda.', req: ['1.1'] },
  ),
  lek(
    '1.14',
    'R',
    'Paradoks Simpsona',
    'Dwie grupy sprzętu, w każdej poprawa, razem pogorszenie; obrót kamery rozdziela warstwy.',
    { d3: true, task: 'Manipulacja: wywołaj i zlikwiduj paradoks zmianą składu.', req: ['1.13'] },
  ),
  lek(
    '1.15',
    'R',
    'Opis danych przestrzennych',
    'Środek ciężkości chmury pozycji, elipsoida rozrzutu, woksele, wygładzona gęstość (jądrowa, 1D → 2D → 3D).',
    { d3: true, task: 'Dobierz rozmiar woksela/szerokość wygładzania.' },
  ),
  lek(
    '1.16',
    'R',
    'Opis danych w czasie',
    'Linia, średnia krocząca, wygładzanie wykładnicze, rytm dobowy.',
    { task: 'Dobierz okno, które usuwa rytm tygodniowy i nie zamazuje skoku.' },
  ),

  // ── Część 2 — Prawdopodobieństwo ──
  lek(
    '2.1',
    'R',
    'Prawdopodobieństwo jako częstość',
    'Awatary (kulki) wchodzą kolejno do Tunelu. Każdy wychodzi pomarańczowy (przycięcie) albo niebieski (gładko) i odkłada się na jednej z dwóch wież. Za wieżami rośnie wykres „odsetek przycięć do tej pory” w funkcji liczby wejść.',
    {
      d3: true,
      task: 'Manipulacja: znajdź najmniejszą liczbę wejść, przy której 19 z 20 światów mieści się w 0,25–0,35.',
    },
  ),
  lek(
    '2.2',
    'R',
    'Wszystkie możliwe wyniki',
    'Wyniki jako klocki; zdarzenie = podzbiór; liczenie przez wypisanie.',
    { task: 'Dwa losowe punkty startowe z sześciu — szansa, że oba w tej samej strefie.', req: ['2.1'] },
  ),
  lek(
    '2.3',
    'R',
    'Reguły: nie, lub, i',
    'Pola na kwadracie jednostkowym; część wspólna liczona raz.',
    { task: 'Szansa „błąd lub przycięcie” z trzech liczb.', req: ['2.2'] },
  ),
  lek(
    '2.4',
    'R',
    'Prawdopodobieństwo warunkowe i niezależność',
    '1000 sesji jako klocki na podłodze, pogrupowane według sprzętu (słaby/mocny); klocki z awarią są pomarańczowe i wyższe. Kamera może przejść do widoku z góry, w którym układ staje się kwadratem jednostkowym: szerokość paska = udział grupy, zapełnienie = udział awarii, pole = szansa „i”.',
    {
      d3: true,
      task: 'Manipulacja: ustaw świat, w którym 80% awarii jest na mocnym sprzęcie, a mimo to słaby jest trzy razy bardziej awaryjny.',
      req: ['2.1'],
    },
  ),
  lek(
    '2.5',
    'R',
    'Prawdopodobieństwo całkowite',
    'Drzewo: gałęzie grup × szanse w grupach sumują się w szansę ogólną.',
    {
      task: 'Ogólny odsetek awarii z odsetków dla trzech klas sprzętu; co się stanie po zmianie składu.',
      req: ['2.4'],
    },
  ),
  lek(
    '2.6',
    'R',
    'Co najmniej raz',
    'Szansa, że rzadkie zdarzenie wystąpi choć raz w n próbach: „1 − (szansa braku)^n”.',
    { task: 'Błąd 1 na 1000 sesji, 5000 sesji dziennie.', req: ['2.3'] },
  ),
  lek(
    '2.7',
    'R',
    'Wzór Bayesa',
    '2000 klocków-sesji; 20 ma pomarańczowy rdzeń (prawdziwy problem). Płaszczyzna skanera przejeżdża przez scenę i zapala lampkę nad klockami z alarmem: 19 z 20 chorych i 99 z 1980 zdrowych.',
    {
      d3: true,
      task: 'Manipulacja: jak nisko trzeba zbić odsetek fałszywych alarmów, żeby 4 na 5 alarmów były prawdziwe przy częstości 1%?',
      req: ['2.4'],
    },
  ),
  lek(
    '2.8',
    'P',
    'Liczenie możliwości',
    'Ustawienia w kolejce, wybory bez kolejności, trójkąt Pascala jako drogi kulki. Tylko tyle, ile trzeba do rozkładu dwumianowego i testów permutacyjnych.',
    { task: 'Na ile sposobów podzielić 8 sesji na 4 i 4.', req: ['2.2'] },
  ),
  lek(
    '2.9',
    'R',
    'Zmienna losowa i wartość oczekiwana',
    'Belka-waga z klockami o masie równej szansie; wartość oczekiwana to punkt podparcia.',
    { d3: true, task: 'Oczekiwana liczba błędów na sesję z tabeli szans.', req: ['1.1'] },
  ),
  lek(
    '2.10',
    'P',
    'Wariancja zmiennej losowej; sumy',
    'Średnie zawsze się dodają; rozrzuty dodają się tylko dla niezależnych.',
    { task: 'Predykcja: rozrzut sumy dwóch zależnych składników.', req: ['2.9', '1.4'] },
  ),
  lek(
    '2.11',
    'R',
    'Wielkości ciągłe: gęstość',
    'Histogram z coraz węższymi koszykami zamienia się w krzywą; szansa to pole pod nią; szansa trafienia dokładnie w punkt wynosi zero.',
    { task: 'Zaznacz obszar odpowiadający „między 10 a 20 ms”.', req: ['0.4'] },
  ),
  lek(
    '2.12',
    'R',
    'Prawdopodobieństwo geometryczne',
    'Losowy punkt w Stacji: „szansa trafienia w strefę = objętość strefy / objętość całości”. Szacowanie objętości rzucaniem punktów (Monte Carlo).',
    { d3: true, task: 'Ile punktów, żeby błąd był poniżej 1%.', req: ['2.2'] },
  ),
  lek(
    '2.13',
    'R',
    'Rozkład łączny, brzegowy, warunkowy',
    'Góra z klocków nad płaszczyzną dwóch zmiennych; rzut na ścianę daje rozkład jednej zmiennej, przekrój nożem — warunkowy.',
    { d3: true, task: 'Rozpoznaj niezależność po przekrojach.', req: ['2.4'] },
  ),
  lek(
    '2.14',
    'P',
    'Prawo wielkich liczb — i jego granice',
    'Średnia bieżąca dla rozkładu spokojnego i dla rozkładu z ciężkim ogonem, który nigdy się nie uspokaja.',
    { task: 'Który wskaźnik telemetrii może się tak zachowywać.', req: ['2.1'] },
  ),
  lek(
    '2.15',
    'P',
    'Paradoksy',
    'Urodziny (kolizje identyfikatorów i ziaren), Monty Hall, paradoks inspekcji (losowa chwila częściej trafia w długą sesję), Berkson (selekcja tworzy pozorną zależność). Każdy jako symulacja z predykcją na początku.',
    { req: ['2.4'] },
  ),
  lek(
    '2.16',
    'P',
    'Błądzenie losowe i łańcuchy Markowa',
    'Awatar przechodzi między strefami według tabeli szans przejścia; długofalowy udział czasu w strefach.',
    { d3: true, task: 'Przewidź, gdzie będzie tłok po zmianie jednego przejścia.' },
  ),

  // ── Część 3 — Rozkłady (zadanie stałe: patrz blurb części) ──
  lek('3.1', 'R', 'Rozkład zero-jedynkowy (Bernoulli)', 'Jedno tak/nie: awaria w sesji.', { req: ['2.1'] }),
  lek(
    '3.2',
    'R',
    'Rozkład dwumianowy',
    'Deska Galtona: liczba sukcesów w n próbach; odsetek awarii w próbie.',
    { d3: true, req: ['3.1'] },
  ),
  lek(
    '3.3',
    'P',
    'Rozkład geometryczny i ujemny dwumianowy',
    'Ile prób do pierwszego / k-tego sukcesu; liczba wejść do pierwszego przycięcia.',
    { req: ['3.1'] },
  ),
  lek(
    '3.4',
    'P',
    'Rozkład hipergeometryczny',
    'Losowanie bez zwracania z małej puli; różnica względem dwumianowego.',
    { req: ['3.2'] },
  ),
  lek(
    '3.5',
    'R',
    'Rozkład Poissona',
    'Zdarzenia padające losowo na oś czasu; liczba błędów na minutę. Związek z dwumianowym przy rzadkich zdarzeniach.',
    { req: ['3.2'] },
  ),
  lek(
    '3.6',
    'R',
    'Proces Poissona w czasie i przestrzeni',
    'Punkty rozsiane całkiem losowo w objętości; jak wygląda prawdziwy przypadek (skupiska i dziury pojawiają się same).',
    { d3: true, task: 'Który z trzech rozkładów punktów jest naprawdę losowy.', req: ['3.5'] },
  ),
  lek('3.7', 'P', 'Rozkład wielomianowy', 'Wybór strefy startowej z sześciu.', { req: ['3.2'] }),
  lek('3.8', 'R', 'Rozkład jednostajny', 'Wyjście generatora losowego.', { req: ['2.11'] }),
  lek(
    '3.9',
    'R',
    'Rozkład normalny',
    'Suma wielu drobnych wpływów; reguła 68–95–99,7; kiedy nie zakładać (czasy, kwoty, liczniki).',
    { req: ['2.11'] },
  ),
  lek(
    '3.10',
    'R',
    'Rozkład wykładniczy',
    'Czas do następnego zdarzenia; brak pamięci (demonstracja: czekanie nie skraca dalszego czekania).',
    { req: ['3.5'] },
  ),
  lek('3.11', 'P', 'Rozkład gamma i Erlanga', 'Czas do k-tego zdarzenia.', { req: ['3.10'] }),
  lek(
    '3.12',
    'R',
    'Rozkład logarytmiczno-normalny',
    'Iloczyn wielu wpływów; czasy sesji, czasy ładowania; po zlogarytmowaniu robi się dzwon.',
    { req: ['3.9'] },
  ),
  lek(
    '3.13',
    'P',
    'Rozkład Pareto i prawa potęgowe',
    '„1% użytkowników generuje połowę ruchu”; średnia, która nie chce się ustabilizować.',
    { req: ['2.14'] },
  ),
  lek(
    '3.14',
    'P',
    'Rozkład Weibulla',
    'Czas do odejścia, gdy ryzyko rośnie albo maleje z czasem.',
    { req: ['3.10'] },
  ),
  lek(
    '3.15',
    'P',
    'Rozkład beta',
    'Niepewność co do odsetka; aktualizacja po każdej obserwacji.',
    { req: ['3.2'] },
  ),
  lek(
    '3.16',
    'P',
    'Rozkłady „testowe”: t, chi-kwadrat, F',
    'Skąd się biorą: budowane na oczach z próbek normalnych (suma kwadratów, iloraz).',
    { req: ['3.9'] },
  ),
  lek('3.17', 'R', 'Mieszanki', 'Dwa dzwony pod jednym histogramem; sprzęt słaby i mocny.', { req: ['3.9'] }),
  lek(
    '3.18',
    'P',
    'Rozkład normalny wielowymiarowy',
    'Chmura pozycji i jej elipsoida; korelacja jako pochylenie.',
    { d3: true, req: ['3.9', '1.10'] },
  ),
  lek(
    '3.19',
    'R',
    'Mapa pokrewieństw',
    'Interaktywny graf: który rozkład przechodzi w który i przy jakim suwaku.',
  ),
  lek(
    '3.20',
    'P',
    'Przekształcenia',
    'Logarytm, pierwiastek, rangi: jak oswoić długi ogon i co wtedy znaczy średnia.',
    { req: ['3.12'] },
  ),

  // ── Część 4 — Generatory liczb pseudolosowych ──
  lek(
    '4.1',
    'R',
    'Losowość z maszyny, która nie umie losować',
    'Stan → przepis → nowy stan → liczba. Ziarno: to samo ziarno, ten sam ciąg.',
    { task: 'Przewidź trzecią liczbę prostego generatora.' },
  ),
  lek(
    '4.2',
    'D',
    'Środek kwadratu (von Neumann)',
    'Pierwsza historyczna próba; graf przejść pokazuje, jak ciąg wpada w krótką pętlę albo zero.',
    { task: 'Znajdź ziarno, które zapętla się najszybciej.', req: ['4.1'] },
  ),
  lek(
    '4.3',
    'R',
    'Arytmetyka zegarowa',
    'Reszta z dzielenia jako tarcza zegara: wskazówka przeskakuje i zawija się.',
    { task: 'Policz pięć kroków „razy 5 plus 3 na zegarze 16”.', req: ['4.1'] },
  ),
  lek(
    '4.4',
    'R',
    'Generator liniowy kongruencyjny (LCG)',
    '„nowy stan = (mnożnik × stan + przyrost) modulo zakres”. Suwaki parametrów; okres jako długość pętli na zegarze; warunki pełnego okresu opisane słownie.',
    { task: 'Manipulacja: dobierz parametry dające pełny okres dla zakresu 64.', req: ['4.3'] },
  ),
  lek(
    '4.5',
    'R',
    'Dlaczego LCG zawodzi: płaszczyzny',
    'Scena sztandarowa. Trójki kolejnych liczb generatora RANDU jako punkty w sześcianie: z większości kątów chmura, przy obrocie wszystkie punkty układają się na 15 płaszczyznach. Porównanie z PCG.',
    {
      d3: true,
      task: 'Znajdź kąt, pod którym widać płaszczyzny; który z trzech generatorów jest wadliwy.',
      req: ['4.4'],
    },
  ),
  lek(
    '4.6',
    'P',
    'Słabe niskie bity',
    'Ostatni bit LCG zmienia się na przemian 0, 1, 0, 1. Skutek: „liczba modulo 2” do rzutu monetą.',
    { task: 'Wskaż błąd w kodzie losującym parzyste/nieparzyste.', req: ['4.4'] },
  ),
  lek(
    '4.7',
    'R',
    'Bity od zera',
    'Rząd lampek; przesunięcie, obrót, XOR jako nakładanie masek. Wszystko, czego wymagają następne lekcje.',
    { task: 'Wykonaj ręcznie XOR i przesunięcie na 8 lampkach.' },
  ),
  lek(
    '4.8',
    'P',
    'Rejestr przesuwny i xorshift',
    'Lampki mieszane przez przesunięcie i XOR; diagram lawiny: zmiana jednego bitu ziarna rozlewa się po całym stanie.',
    { task: 'Ile kroków do pełnego wymieszania.', req: ['4.7'] },
  ),
  lek(
    '4.9',
    'D',
    'Rodzina xoshiro/xoroshiro',
    'Większy stan, lepsze mieszanie; co znaczy „okres 2^128”.',
    { req: ['4.8'] },
  ),
  lek(
    '4.10',
    'P',
    'Mersenne Twister',
    'Idea: 624 liczby stanu, „przekręcenie”, wygładzanie wyjścia. Zalety (ogromny okres) i wady (ciężki stan, wolne rozgrzewanie po słabym ziarnie, przewidywalność po 624 wynikach).',
    { req: ['4.8'] },
  ),
  lek(
    '4.11',
    'R',
    'PCG i SplitMix',
    'LCG jako silnik + przetasowanie wyjścia zależne od stanu; dlaczego to naprawia płaszczyzny. To generator używany w samym kompendium.',
    { task: 'Wskaż, który etap usuwa wadę niskich bitów.', req: ['4.4', '4.7'] },
  ),
  lek(
    '4.12',
    'R',
    'Generatory licznikowe i losowość z funkcji skrótu',
    '„losowa liczba = skrót(identyfikator, numer)”; brak stanu. Zastosowanie: stałe przypisanie użytkownika do próby („skrót(id użytkownika) modulo 100 < 5”).',
    { task: 'Dlaczego nie wolno użyć tego samego skrótu do dwóch niezależnych losowań.', req: ['4.1'] },
  ),
  lek(
    '4.13',
    'R',
    'Z bitów na liczbę z zakresu',
    'Ułamek z przedziału 0–1; liczba całkowita z zakresu; obciążenie modulo (słupki nierównej wysokości, gdy zakres nie dzieli się równo) i naprawa przez odrzucanie.',
    { task: 'Policz, o ile częściej wypada 0 przy losowaniu 0–2 z 8 możliwości.', req: ['4.1'] },
  ),
  lek(
    '4.14',
    'R',
    'Tasowanie',
    'Fisher–Yates krok po kroku; tasowanie naiwne i macierz częstości pokazująca jego obciążenie; „sortuj po losowej liczbie”.',
    { task: 'Znajdź błąd w trzech implementacjach.', req: ['4.13'] },
  ),
  lek(
    '4.15',
    'R',
    'Losowanie bez zwracania i ze strumienia',
    'Wybór k z n; próbkowanie zbiornikowe (reservoir sampling): każdy element strumienia ma tę samą szansę zostać.',
    { task: 'Predykcja: szansa, że 1000. element trafi do zbiornika o pojemności 10.', req: ['4.13'] },
  ),
  lek(
    '4.16',
    'P',
    'Z jednostajnego na dowolny rozkład',
    'Odwracanie dystrybuanty (rzut z osi pionowej na poziomą), Box–Muller, metoda odrzucania (punkty pod krzywą), metoda aliasów.',
    { task: 'Wygeneruj czasy wykładnicze z liczb 0–1.', req: ['3.8'] },
  ),
  lek(
    '4.17',
    'R',
    'Losowe punkty i kierunki w 3D',
    'Punkt w kuli, na sferze, w trójkącie, losowy kierunek. Błędna metoda (losowe kąty) zagęszcza punkty przy biegunach — widać po obrocie.',
    { d3: true, task: 'Rozpoznaj wadliwy generator kierunków po rozkładzie punktów.', req: ['4.13'] },
  ),
  lek(
    '4.18',
    'P',
    'Ciągi o niskiej rozbieżności i szum niebieski',
    'Losowe, Haltona, Sobola, z drganiem w komórkach, dysk Poissona: pokrycie objętości i tempo zbiegania szacunku.',
    { d3: true, task: 'Który ciąg wybrać do rozmieszczenia sond w strefie.', req: ['4.17'] },
  ),
  lek(
    '4.19',
    'R',
    'Jak się bada generator',
    'Test chi-kwadrat równomierności, test serii, test odstępów, korelacja kolejnych wyników, test płaszczyzn, odstępy urodzinowe; zestawy TestU01, PractRand, Dieharder.',
    { task: 'Dopasuj wadę generatora do testu, który ją wykryje.', req: ['4.5'] },
  ),
  lek(
    '4.20',
    'R',
    'Losowość w praktyce',
    'Kryptograficzna kontra zwykła; źródła prawdziwej entropii; ziarna w systemach równoległych (kolizje, zależne strumienie); czego używają System.Random, Unity, numpy.random.Generator, RAND() i FARM_FINGERPRINT w BigQuery.',
    { task: 'Wybierz generator do pięciu zastosowań.', req: ['4.11'] },
  ),

  // ── Część 5 — Próbkowanie ──
  lek(
    '5.1',
    'R',
    'Populacja, próba, operat',
    'Cała Stacja kontra to, co trafiło do logów; lista, z której losujemy, może nie pokrywać populacji.',
    { task: 'Nazwij populację i operat w pięciu sytuacjach.' },
  ),
  lek(
    '5.2',
    'R',
    'Błąd losowy i obciążenie',
    'Tarcza: rozrzut strzałów kontra przesunięcie całej grupy. Więcej danych zmniejsza rozrzut, nie przesunięcie.',
    { d3: true, task: 'Predykcja: co się stanie z błędem po 10× większej, ale obciążonej próbie.', req: ['5.1'] },
  ),
  lek(
    '5.3',
    'R',
    'Prosta próba losowa',
    'Ze zwracaniem i bez; poprawka dla populacji skończonej (gdy losujemy sporą jej część).',
    { task: 'Kiedy poprawka ma znaczenie.', req: ['5.1'] },
  ),
  lek(
    '5.4',
    'R',
    'Próbkowanie systematyczne',
    'Co k-ty element; pułapka, gdy dane mają rytm zgodny z krokiem.',
    { task: 'Manipulacja: dobierz krok, który trafia zawsze w szczyt rytmu.', req: ['5.3'] },
  ),
  lek(
    '5.5',
    'R',
    'Próbkowanie procentowe i przez skrót',
    'Każdy rekord z szansą p (liczebność próby jest losowa) kontra stała liczba; przypisanie przez skrót identyfikatora.',
    { task: 'Dlaczego 5% z 10 000 sesji to nie zawsze 500.', req: ['5.3', '4.12'] },
  ),
  lek(
    '5.6',
    'R',
    'Na jakim poziomie losować',
    'Zdarzenia, sesje czy użytkownicy: losowanie zdarzeń rozrywa sesje i niszczy lejki, trajektorie i liczniki „na użytkownika”.',
    { task: 'Wskaż, które metryki przeżyją każdy poziom losowania.', req: ['0.3'] },
  ),
  lek(
    '5.7',
    'R',
    'Próbkowanie warstwowe',
    'Podział na klasy sprzętu, losowanie w każdej; przydział proporcjonalny i optymalny (więcej tam, gdzie większy rozrzut).',
    { task: 'Manipulacja: rozdziel 200 sesji między warstwy tak, by błąd był najmniejszy.', req: ['5.3'] },
  ),
  lek(
    '5.8',
    'R',
    'Próbkowanie grupowe i wielostopniowe',
    'Losujemy sesje, a z nich próbki pozycji. Próbki z jednej sesji są do siebie podobne, więc niosą mniej informacji. „efektywna liczebność = liczba próbek / efekt schematu”.',
    { d3: true, task: '10 000 próbek z 20 sesji — ile to „naprawdę” obserwacji.', req: ['5.6'] },
  ),
  lek(
    '5.9',
    'R',
    'Nierówne szanse i wagi',
    '„waga = 1 / szansa wylosowania”; szacowanie sumy i średniej z wagami (Horvitz–Thompson); efektywna liczebność przy nierównych wagach (Kish).',
    { task: 'Odtwórz liczbę zdarzeń z próby 10% zwykłych i 100% rzadkich.', req: ['5.7'] },
  ),
  lek(
    '5.10',
    'P',
    'Próbkowanie rzadkich zdarzeń',
    'Nadpróbkowanie błędów z korektą wagami; reguła trzech (zero zdarzeń w n próbach ⇒ szansa najpewniej poniżej 3/n).',
    { task: '0 awarii w 400 sesjach — co wolno powiedzieć.', req: ['5.9'] },
  ),
  lek(
    '5.11',
    'P',
    'Próbkowanie adaptacyjne',
    'Zmienna częstość przy dużym ruchu, limity, decyzja na początku lub końcu śladu; jak zapisywać szansę wylosowania przy rekordzie, żeby dało się to odwrócić.',
    { task: 'Napraw wykres, który „spadł”, bo zmieniono częstość próbkowania.', req: ['5.9'] },
  ),
  lek(
    '5.12',
    'R',
    'Obciążenia doboru',
    'Przeżywalność, samodobór, utrata logów przy awarii, obcięcie, cenzurowanie, paradoks inspekcji, próba wygodna. Każde jako przełącznik w generatorze świata, pokazujący prawdę obok obrazu z próby.',
    { task: 'Dopasuj sześć opisów sytuacji do nazw obciążeń.', req: ['5.2'] },
  ),
  lek(
    '5.13',
    'R',
    'Próbkowanie w czasie: częstość i aliasing',
    'Sygnał okresowy próbkowany za rzadko udaje wolniejszy (koło, które kręci się wstecz). Reguła: próbkuj ponad dwa razy częściej niż najszybsza zmiana, którą chcesz zobaczyć.',
    { d3: true, task: 'Manipulacja: znajdź najrzadsze próbkowanie, które zachowuje kształt.' },
  ),
  lek(
    '5.14',
    'R',
    'Trajektoria z próbek',
    'Rzadkie próbkowanie ścina zakręty: zaniżona długość drogi, przejścia przez ściany, zgubione krótkie wizyty w strefie. Interpolacja i jej granice.',
    { d3: true, task: 'Predykcja: o ile skróci się zmierzona droga przy 4× rzadszym zapisie.', req: ['5.13'] },
  ),
  lek(
    '5.15',
    'R',
    'Co klatkę czy co czas',
    'Zapis co klatkę daje szybkim maszynom więcej próbek, a w wolnych miejscach mniej — obciążenie ukryte w samym schemacie. Średnia ważona czasem kontra średnia po próbkach.',
    { task: 'Policz czas spędzony w strefie obiema metodami.', req: ['1.13'] },
  ),
  lek(
    '5.16',
    'P',
    'Próbkowanie okresowe a zdarzeniowe',
    'Stały krok, „przy zmianie”, z progiem ruchu; drżenie zegara; nierówne odstępy.',
    { task: 'Dobierz schemat do pozycji, FPS i interakcji.', req: ['5.13'] },
  ),
  lek(
    '5.17',
    'R',
    'Próbkowanie w przestrzeni 3D',
    'Siatka, losowe, warstwowe z drganiem, dysk Poissona, quasi-losowe; próbkowanie po objętości, po powierzchni i wzdłuż trajektorii dają różne obrazy.',
    { d3: true, task: 'Rozmieść 50 sond w strefie o nierównej zmienności.' },
  ),
  lek(
    '5.18',
    'R',
    'Rozmiar woksela i problem zmiennej jednostki',
    'Mały woksel = szum, duży = zatarte szczegóły; przesunięcie siatki zmienia mapę. Efekt brzegu.',
    {
      d3: true,
      task: 'Manipulacja: znajdź rozmiar, przy którym „gorący punkt” znika, i zdecyduj, czy był prawdziwy.',
      req: ['1.15'],
    },
  ),
  lek(
    '5.19',
    'P',
    'Autokorelacja przestrzenna a liczebność',
    'Sąsiednie punkty mówią prawie to samo; ile jest niezależnych informacji w gęstej chmurze.',
    { d3: true, task: 'Porównaj 1000 punktów skupionych i 100 rozproszonych.', req: ['5.8'] },
  ),
  lek(
    '5.20',
    'R',
    'Ile próbek potrzeba',
    '„błąd standardowy maleje jak 1 / pierwiastek z liczebności”: cztery razy więcej danych, dwa razy mniejszy błąd. Kalkulator dla średniej, odsetka, percentyla (p99 wymaga wielokrotnie więcej), rzadkiego zdarzenia, wykrycia różnicy.',
    {
      task: 'Jaka częstość próbkowania sesji wystarczy, żeby zmierzyć odsetek awarii z dokładnością ±0,5 punktu.',
      req: ['5.3'],
    },
  ),
  lek(
    '5.21',
    'R',
    'Podpróbka z dużej bazy',
    'Losowe wiersze, losowe bloki (TABLESAMPLE to próbkowanie grupowe), ORDER BY RAND(), skrót modulo. Co przeżywa (średnie, odsetki), a co nie (maksima, liczba unikalnych, rzadkie kategorie, skrajne percentyle, złączenia dwóch osobno próbkowanych tabel).',
    { task: 'Wskaż błędne zapytania wśród pięciu.', req: ['5.5', '5.8'] },
  ),
  lek(
    '5.22',
    'R',
    'Skalowanie z próby do całości',
    '„szacunek liczby = liczba w próbie / szansa wylosowania” i jego niepewność; szkice przybliżone (HyperLogLog, t-digest) w dwóch zdaniach.',
    { task: 'Przedział dla liczby błędów w całej bazie na podstawie próby 2%.', req: ['5.9'] },
  ),
  lek(
    '5.23',
    'R',
    'Czy próba jest reprezentatywna',
    'Porównanie składu próby z całością (chi-kwadrat zgodności, Kołmogorow–Smirnow), niezgodność proporcji próby (sample ratio mismatch), stała kontrola samplera.',
    { task: 'Wykryj popsuty sampler na trzech wykresach.', req: ['5.5'] },
  ),
  lek(
    '5.24',
    'P',
    'Monte Carlo',
    'Szacowanie objętości, pola widzenia, czasu przejścia przez losowanie; zmniejszanie rozrzutu (warstwy, pary przeciwstawne, losowanie ważone).',
    { d3: true, task: 'Ile razy mniej próbek potrzeba po warstwowaniu.', req: ['2.12', '5.7'] },
  ),

  // ── Część 6 — Od próby do wniosku: estymacja ──
  lek(
    '6.1',
    'R',
    'Rozkład wyników z prób',
    'Maszyna: wylosuj próbę → policz średnią → odłóż klocek na histogramie w głębi sceny. Powtórz tysiące razy. To jest obiekt, na którym stoi całe wnioskowanie.',
    { d3: true, task: 'Predykcja: kształt i szerokość histogramu średnich.', req: ['5.3'] },
  ),
  lek(
    '6.2',
    'R',
    'Błąd standardowy',
    'Szerokość histogramu z 6.1. „błąd standardowy średniej = odchylenie standardowe / pierwiastek z liczebności”; dla odsetka osobny wzór słowny.',
    { task: 'Policz i porównaj z symulacją.', req: ['6.1'] },
  ),
  lek(
    '6.3',
    'R',
    'Centralne twierdzenie graniczne',
    'Średnie z dowolnego rozkładu układają się w dzwon — suwak liczebności; kiedy to trwa długo (długie ogony) i kiedy nie zachodzi (bardzo ciężkie ogony, dane zależne).',
    { task: 'Przy jakiej liczebności średnia czasów sesji zaczyna wyglądać jak dzwon.', req: ['6.1'] },
  ),
  lek(
    '6.4',
    'P',
    'Dobry estymator',
    'Tarcza: obciążenie, rozrzut, błąd łączny; zgodność (zbieganie przy rosnącej próbie).',
    { d3: true, task: 'Wybierz estymator z trzech tarcz.', req: ['5.2'] },
  ),
  lek(
    '6.5',
    'R',
    'Przedział ufności — co znaczy',
    '100 prób, 100 przedziałów, około 95 łapie prawdę; pojedynczy przedział albo łapie, albo nie.',
    { task: 'Znajdź błąd: cztery popularne błędne odczytania.', req: ['6.2'] },
  ),
  lek(
    '6.6',
    'R',
    'Przedziały: średnia, odsetek, różnica, tempo',
    'Średnia (z rozkładem t), odsetek (Wilson zamiast naiwnego, który zawodzi przy rzadkich zdarzeniach), różnica dwóch grup, tempo zdarzeń.',
    { task: 'Przedział dla 3 awarii na 200 sesji dwiema metodami.', req: ['6.5'] },
  ),
  lek(
    '6.7',
    'R',
    'Przedziały dla mediany i percentyli',
    'Z pozycji w szeregu; dlaczego p99 ma szeroki przedział.',
    { task: 'Przedział dla p95 czasu klatki.', req: ['6.5', '1.2'] },
  ),
  lek(
    '6.8',
    'R',
    'Bootstrap',
    'Losuj z własnej próby ze zwracaniem → policz → odłóż klocek → powtórz; przedział z percentyli. Algorytm identyczny dla każdej miary.',
    { d3: true, task: 'Kolejność: ułóż kroki; policz przedział dla mediany.', req: ['6.1'] },
  ),
  lek(
    '6.9',
    'R',
    'Bootstrap dla danych zależnych',
    'Po sesjach/użytkownikach (grupowy) i po blokach czasu (blokowy); bootstrap po próbkach zaniża niepewność. Kiedy bootstrap zawodzi (maksimum, bardzo mała próba).',
    { task: 'Wybierz jednostkę losowania w trzech scenariuszach.', req: ['6.8', '5.8'] },
  ),
  lek(
    '6.10',
    'P',
    'Największa wiarygodność',
    'Suwak parametru przesuwa krzywą nad danymi; „jak dobrze ta krzywa tłumaczy dane” jako wysokość; dla dwóch parametrów — wzgórze do obejścia.',
    { d3: true, task: 'Manipulacja: znajdź szczyt ręcznie.' },
  ),
  lek('6.11', 'D', 'Metoda momentów', 'Dopasowanie przez zrównanie średniej i rozrzutu.'),
  lek(
    '6.12',
    'P',
    'Podejście bayesowskie w pigułce',
    'Przekonanie wstępne → dane → przekonanie zaktualizowane, klocek po klocku (odsetek awarii). Przedział wiarygodności kontra ufności.',
    { task: 'Jak zmieni się wynik przy mocnym i słabym przekonaniu wstępnym.', req: ['2.7'] },
  ),
  lek(
    '6.13',
    'P',
    'Niepewność ilorazu',
    'Zdarzenia na sesję, czas na użytkownika: licznik i mianownik są oba losowe; bootstrap po użytkownikach i metoda delta opisana słownie.',
    { task: 'Dlaczego nie wolno traktować zdarzeń jako niezależnych.', req: ['6.9'] },
  ),
  lek(
    '6.14',
    'P',
    'Przedział ufności, predykcji i tolerancji',
    'Gdzie leży średnia / następna obserwacja / 95% populacji.',
    { task: 'Który przedział podać w wymaganiu „czas klatki poniżej X”.', req: ['6.5'] },
  ),

  // ── Część 7 — Logika testowania hipotez ──
  lek(
    '7.1',
    'R',
    'Test permutacyjny przed/po',
    'Z przodu dwa rzędy klocków-sesji na osi wartości: niebieskie „przed”, pomarańczowe „po”, ze znacznikami średnich i klamrą różnicy. W głębi sceny rośnie histogram „różnic z tasowań”; każde tasowanie dokłada do niego jeden klocek.',
    {
      d3: true,
      task: 'Dobierz jednostkę tasowania: trzy scenariusze (próbki pozycji / sesje / dni).',
      req: ['2.7'],
    },
  ),
  lek(
    '7.2',
    'R',
    'Wartość p — czym jest, a czym nie',
    'Dwanaście zdań do oceny prawda/fałsz, każde z symulacją pokazującą, dlaczego. Rozkład wartości p, gdy efektu nie ma (płaski) i gdy jest (stłoczony przy zerze).',
    { req: ['7.1'] },
  ),
  lek(
    '7.3',
    'R',
    'Dwa rodzaje błędów i moc',
    'Dwa dzwony (świat bez efektu i z efektem) i próg; suwaki efektu, liczebności, progu przesuwają cztery pola.',
    { task: 'Manipulacja: uzyskaj moc 80% przy 5% fałszywych alarmów.', req: ['7.2'] },
  ),
  lek(
    '7.4',
    'R',
    'Jednostronnie czy dwustronnie',
    'Jeden ogon kontra dwa; decyzja przed spojrzeniem w dane.',
    { task: 'Wybierz wariant dla czterech pytań.', req: ['7.1'] },
  ),
  lek(
    '7.5',
    'R',
    'Wielkość efektu',
    'Różnica w jednostkach, różnica standaryzowana (d Cohena), „szansa, że losowy z B przewyższa losowego z A”, iloraz szans, ryzyko względne. Przy ogromnej próbie istotne staje się wszystko.',
    { task: 'Istotne statystycznie, ale czy warte uwagi — pięć wyników.', req: ['7.1'] },
  ),
  lek(
    '7.6',
    'R',
    'Test i przedział to to samo',
    'Przedział dla różnicy nie zawiera zera ⇔ test odrzuca.',
    { task: 'Odczytaj wynik testu z przedziału.', req: ['6.5', '7.1'] },
  ),
  lek(
    '7.7',
    'R',
    'Planowanie: moc, liczebność, najmniejszy wykrywalny efekt',
    'Kalkulator z symulacją w tle.',
    { task: 'Ile sesji przed i po, żeby wykryć 2% zmianę czasu klatki.', req: ['7.3'] },
  ),
  lek(
    '7.8',
    'R',
    'Wiele porównań naraz',
    '60 stref testowanych jednocześnie przy zerowym efekcie: kilka „świeci”. Poprawki Bonferroniego, Holma, Benjaminiego–Hochberga (kontrola odsetka fałszywych odkryć).',
    { d3: true, task: 'Zastosuj trzy poprawki do listy 10 wartości p.', req: ['7.2'] },
  ),
  lek(
    '7.9',
    'R',
    'Ogród rozwidlających się ścieżek',
    'Ta sama baza, różne miary, filtry i okna: zawsze da się coś „znaleźć”.',
    { task: 'Policz, ile analiz kryje się w jednym niewinnym raporcie.', req: ['7.8'] },
  ),
  lek(
    '7.10',
    'R',
    'Podglądanie wyników',
    'Sprawdzanie testu codziennie i zatrzymanie przy pierwszym p < 0,05 podnosi fałszywe alarmy z 5% do ponad 20%. Testy sekwencyjne jako lekarstwo (idea).',
    { task: 'Predykcja: odsetek fałszywych alarmów po 20 podejrzeniach.', req: ['7.2'] },
  ),
  lek(
    '7.11',
    'R',
    'Założenia i ich sprawdzanie',
    'Niezależność (najważniejsza i najczęściej łamana w telemetrii), kształt rozkładu, równość rozrzutów; co się dzieje z fałszywymi alarmami, gdy każde jest złamane.',
    { task: 'Uszereguj założenia według szkodliwości złamania.', req: ['7.1'] },
  ),
  lek(
    '7.12',
    'R',
    'Testy równoważności i „nie gorzej niż”',
    'Brak istotnej różnicy to nie dowód braku różnicy. Dwa testy jednostronne z marginesem (TOST): „czy na pewno nie pogorszyliśmy FPS o więcej niż 1%”.',
    { task: 'Ustal margines i odczytaj wynik.', req: ['7.4', '7.6'] },
  ),
  lek(
    '7.13',
    'D',
    'Alternatywy bayesowskie',
    'Szansa, że B jest lepsze od A; czynnik Bayesa.',
    { req: ['6.12'] },
  ),
  lek(
    '7.14',
    'R',
    'Drzewo wyboru testu',
    'Interaktywne: typ danych → liczba grup → pary czy niezależne → kształt → jednostka. Kończy się kartą testu z części 8.',
    { task: 'Dwanaście scenariuszy do przejścia.', req: ['7.11'] },
  ),

  // ── Część 8 — Katalog testów (zadania stałe: patrz blurb części) ──
  // A. Jedna próba kontra wartość odniesienia
  test(
    '8.A1',
    'P',
    'Test z (znany rozrzut)',
    'Czy średnia różni się od normy?',
    'Dzwon średnich z zaznaczonym wynikiem; test „szkolny”, wstęp do t.',
    { req: ['3.9'] },
  ),
  test(
    '8.A2',
    'R',
    'Test t dla jednej próby',
    'Czy średnia różni się od normy, gdy rozrzut jest szacowany z próby?',
    'Dzwon o grubszych ogonach przy małej próbie.',
    { req: ['6.2'] },
  ),
  test(
    '8.A3',
    'P',
    'Test znaków (jedna próba)',
    'Czy mediana różni się od normy?',
    'Klocki powyżej/poniżej linii jako rzuty monetą.',
    { req: ['3.2'] },
  ),
  test(
    '8.A4',
    'P',
    'Test Wilcoxona (rangowanych znaków)',
    'Czy mediana różni się od normy — z uwzględnieniem wielkości odchyleń?',
    'Odchylenia zamienione na miejsca w szeregu.',
    { req: ['8.A3'] },
  ),
  test(
    '8.A5',
    'R',
    'Test dwumianowy dokładny',
    'Czy odsetek różni się od zakładanego?',
    'Słupki rozkładu dwumianowego, zaznaczone ogony.',
    { req: ['3.2'] },
  ),
  test(
    '8.A6',
    'P',
    'Test z dla odsetka',
    'Czy odsetek różni się od zakładanego — dla dużych prób?',
    'Przybliżenie dzwonem i gdzie się psuje.',
    { req: ['8.A5'] },
  ),
  test(
    '8.A7',
    'P',
    'Test tempa Poissona',
    'Czy liczba zdarzeń na godzinę odbiega od normy?',
    'Słupki Poissona.',
    { req: ['3.5'] },
  ),
  test(
    '8.A8',
    'D',
    'Test chi-kwadrat dla wariancji',
    'Czy rozrzut odbiega od normy?',
    'Rozkład sumy kwadratów.',
    { req: ['3.16'] },
  ),

  // B. Dwie niezależne grupy (w tym „przed” i „po” na różnych sesjach)
  test(
    '8.B1',
    'R',
    'Test permutacyjny (dwie grupy)',
    'Dowolna miara: czy różnica jest większa niż z tasowania?',
    'Jak w lekcji pilota 7.1 (rozdz. 4.4 planu).',
    { req: ['7.1'] },
  ),
  test(
    '8.B2',
    'R',
    'Test bootstrapowy (dwie grupy)',
    'Przedział dla różnicy dowolnej miary.',
    'Dwa bootstrapy, histogram różnic.',
    { req: ['6.8'] },
  ),
  test(
    '8.B3',
    'R',
    'Test t Welcha',
    'Czy średnie się różnią (rozrzuty mogą być różne)?',
    '„różnica średnich / błąd standardowy różnicy” jako „sygnał przez szum”.',
    { req: ['6.2'] },
  ),
  test(
    '8.B4',
    'P',
    'Test t Studenta',
    'Czy średnie się różnią — przy równych rozrzutach?',
    'Dlaczego domyślnie lepiej Welch.',
    { req: ['8.B3'] },
  ),
  test(
    '8.B5',
    'R',
    'Test Manna–Whitneya',
    'Czy wartości z jednej grupy są zwykle większe?',
    'Wszystkie pary „jeden z A, jeden z B”: odsetek wygranych; to nie jest test median.',
  ),
  test(
    '8.B6',
    'D',
    'Test Brunnera–Munzela',
    'Czy wartości z jednej grupy są zwykle większe — przy różnych kształtach rozkładów?',
    'Poprawiona wersja testu Manna–Whitneya.',
    { req: ['8.B5'] },
  ),
  test(
    '8.B7',
    'D',
    'Test mediany Mooda',
    'Czy mediany się różnią?',
    'Tabela powyżej/poniżej wspólnej mediany.',
  ),
  test(
    '8.B8',
    'R',
    'Test Kołmogorowa–Smirnowa (2 próby)',
    'Czy całe rozkłady się różnią?',
    'Największy pionowy odstęp między schodkami.',
  ),
  test(
    '8.B9',
    'R',
    'Test dla percentyli',
    'Czy p95/p99 się różni?',
    'Bootstrap różnicy percentyli; regresja kwantylowa jako alternatywa.',
    { req: ['6.7', '6.8'] },
  ),
  test(
    '8.B10',
    'R',
    'Test dwóch odsetków',
    'Czy odsetek awarii się zmienił?',
    'Dwa słupki z przedziałami.',
    { req: ['6.6'] },
  ),
  test(
    '8.B11',
    'R',
    'Test chi-kwadrat 2×2',
    'Czy odsetek awarii się zmienił — zapisane jako tabela?',
    '„suma (zaobserwowane − oczekiwane)² / oczekiwane” na klockach.',
    { req: ['8.B10'] },
  ),
  test(
    '8.B12',
    'R',
    'Test dokładny Fishera',
    'Czy odsetek awarii się zmienił — dla małych liczb?',
    'Wszystkie możliwe tabele o tych samych sumach.',
    { req: ['8.B11'] },
  ),
  test(
    '8.B13',
    'P',
    'Test ilorazu temp Poissona',
    'Czy tempo błędów się zmieniło przy różnym czasie obserwacji?',
    'Zdarzenia na osiach czasu różnej długości.',
    { req: ['3.5'] },
  ),
  test(
    '8.B14',
    'P',
    'Testy F, Levene’a i Browna–Forsythe’a',
    'Czy rozrzuty się różnią?',
    'Stabilność czasu klatki jako osobna metryka.',
    { req: ['1.4'] },
  ),

  // C. Pary: te same jednostki przed i po
  lek(
    '8.C0',
    'R',
    'Pary kontra grupy',
    'Lekcja wprowadzająca: te same dane analizowane oboma sposobami — pary usuwają zmienność między jednostkami i potrafią wykryć efekt niewidoczny dla testu grup.',
    { req: ['7.1'] },
  ),
  test(
    '8.C1',
    'R',
    'Test t dla par',
    'Czy średnia zmiana na jednostkę różni się od zera?',
    'Nitki łączące „przed” i „po” tego samego użytkownika/strefy; test na różnicach.',
    { req: ['8.C0'] },
  ),
  test(
    '8.C2',
    'R',
    'Test Wilcoxona dla par',
    'To samo co w teście t dla par (czy zmiana na jednostkę różni się od zera?), w wersji odpornej.',
    'Rangi różnic.',
    { req: ['8.C0'] },
  ),
  test(
    '8.C3',
    'P',
    'Test znaków dla par',
    'Ilu się poprawiło, ilu pogorszyło?',
    'Rzuty monetą.',
    { req: ['8.C0'] },
  ),
  test(
    '8.C4',
    'R',
    'Test permutacyjny dla par',
    'Czy zmiana na jednostkę różni się od zera — dla dowolnej miary?',
    'Losowe odwracanie znaku różnic.',
    { req: ['8.C0'] },
  ),
  test(
    '8.C5',
    'P',
    'Test McNemara',
    'Tak/nie przed i po.',
    'Liczą się tylko ci, którzy zmienili stan.',
    { req: ['8.C0'] },
  ),

  // D. Więcej niż dwie grupy
  test(
    '8.D1',
    'R',
    'Analiza wariancji jednoczynnikowa',
    'Czy któraś grupa odstaje?',
    'Rozrzut całkowity rozcięty na „między grupami” i „wewnątrz grup”.',
    { d3: true },
  ),
  test(
    '8.D2',
    'P',
    'Analiza wariancji Welcha',
    'Czy któraś grupa odstaje — gdy rozrzuty w grupach są różne?',
    '',
    { req: ['8.D1'] },
  ),
  test('8.D3', 'R', 'Test Kruskala–Wallisa', 'Czy któraś grupa odstaje — liczone na rangach?', '', {
    req: ['8.D1'],
  }),
  test(
    '8.D4',
    'R',
    'Porównania po fakcie: Tukey, Dunn, Games–Howell',
    'Które pary się różnią?',
    'Macierz par z poprawką na wielokrotność.',
    { req: ['8.D1', '7.8'] },
  ),
  test(
    '8.D5',
    'P',
    'Analiza wariancji dwuczynnikowa i interakcje',
    'Czy efekt buildu zależy od sprzętu?',
    'Powierzchnia średnich; nierównoległe linie = interakcja.',
    { d3: true, req: ['8.D1'] },
  ),
  test(
    '8.D6',
    'P',
    'Analiza wariancji z powtarzanymi pomiarami i test Friedmana',
    'Te same jednostki w wielu warunkach.',
    'Nitki przez wiele punktów.',
    { req: ['8.D1'] },
  ),
  test('8.D7', 'D', 'Test Q Cochrana', 'Tak/nie w wielu warunkach.'),
  test(
    '8.D8',
    'R',
    'Test chi-kwadrat niezależności (tabela dowolna)',
    'Czy dwie cechy kategoryczne są powiązane?',
    'Tabela oczekiwana „gdyby nie było związku” obok zaobserwowanej; V Craméra jako siła.',
    { req: ['1.12'] },
  ),
  test('8.D9', 'D', 'Test trendu Cochrana–Armitage’a', 'Czy odsetek rośnie z poziomem?'),

  // E. Zgodność z rozkładem
  test(
    '8.E1',
    'R',
    'Test chi-kwadrat zgodności',
    'Czy liczebności w kategoriach pasują do oczekiwanych?',
    'Słupki zaobserwowane kontra oczekiwane; użycie: reprezentatywność próby, równomierność generatora.',
    { req: ['1.12'] },
  ),
  test(
    '8.E2',
    'R',
    'Test Kołmogorowa–Smirnowa (1 próba)',
    'Czy dane pochodzą z danego rozkładu?',
    'Schodki kontra krzywa.',
  ),
  test(
    '8.E3',
    'P',
    'Test Andersona–Darlinga',
    'Czy dane pochodzą z danego rozkładu — test czuły na ogony?',
    '',
    { req: ['8.E2'] },
  ),
  test(
    '8.E4',
    'P',
    'Testy Shapiro–Wilka i Lillieforsa',
    'Czy dane są „normalne”?',
    'QQ; uwaga: przy dużej próbie odrzuca zawsze — ważniejsze, jak bardzo odbiegają.',
    { req: ['3.9'] },
  ),

  // F. Zależność
  test(
    '8.F1',
    'R',
    'Test korelacji Pearsona',
    'Czy zależność liniowa jest różna od zera?',
    'Tasowanie jednej kolumny niszczy związek.',
    { req: ['1.10'] },
  ),
  test(
    '8.F2',
    'R',
    'Testy korelacji Spearmana i Kendalla',
    'Czy zależność rosnąca (niekoniecznie liniowa) jest różna od zera?',
    '',
    { req: ['8.F1'] },
  ),
  test('8.F3', 'R', 'Test permutacyjny zależności', 'Dowolna miara związku.', '', {
    req: ['8.F1'],
  }),
  test(
    '8.F4',
    'D',
    'Korelacja punktowo-dwuseryjna',
    'Liczba kontra tak/nie.',
    'Równoważna testowi t.',
    { req: ['8.F1'] },
  ),
  test(
    '8.F5',
    'D',
    'Test Mantela',
    'Czy bliskość w przestrzeni wiąże się z podobieństwem wartości?',
    'Dwie macierze odległości.',
  ),

  // G. Kolejność, czas, losowość ciągu
  test(
    '8.G1',
    'R',
    'Test serii (Walda–Wolfowitza)',
    'Czy kolejność wygląda na losową?',
    'Liczba „ciągów” tego samego znaku.',
  ),
  test(
    '8.G2',
    'R',
    'Test autokorelacji i test Ljunga–Boxa',
    'Czy sąsiednie pomiary są powiązane?',
    'Szereg przesunięty względem siebie.',
  ),
  test(
    '8.G3',
    'P',
    'Test Durbina–Watsona',
    'Czy sąsiednie pomiary są powiązane — dla reszt regresji?',
    '',
    { req: ['8.G2'] },
  ),
  test(
    '8.G4',
    'R',
    'Test Manna–Kendalla',
    'Czy jest trend?',
    'Pary „późniejszy większy od wcześniejszego”.',
  ),
  test(
    '8.G5',
    'D',
    'Testy stacjonarności (ADF, KPSS)',
    'Czy szereg ma stały poziom?',
    'Idea i odczyt wyniku.',
  ),
  test(
    '8.G6',
    'R',
    'Testy punktu zmiany: CUSUM i Pettitta',
    'Czy i kiedy poziom się zmienił?',
    'Skumulowane odchylenia od średniej tworzą „daszek” w miejscu zmiany.',
  ),
  test(
    '8.G7',
    'P',
    'Test Chowa',
    'Czy zależność zmieniła się w znanej dacie?',
    'Dwie linie kontra jedna.',
  ),

  // H. Przestrzeń 3D i kierunki
  test(
    '8.H1',
    'R',
    'Test zliczeń w komórkach',
    'Czy punkty są rozsiane czysto losowo?',
    'Woksele: rozkład liczebności kontra Poisson.',
    { d3: true, req: ['3.6'] },
  ),
  test(
    '8.H2',
    'R',
    'Test najbliższego sąsiada (Clarka–Evansa)',
    'Skupione, losowe czy równomierne?',
    'Odcinki do najbliższego sąsiada.',
    { d3: true, req: ['3.6'] },
  ),
  test(
    '8.H3',
    'P',
    'Funkcja K Ripleya z kopertą Monte Carlo',
    'W jakiej skali występuje skupianie?',
    'Kule rosnące wokół punktów; pas z symulacji.',
    { d3: true, req: ['8.H2'] },
  ),
  test(
    '8.H4',
    'R',
    'Test I Morana',
    'Czy wartości sąsiadów są podobne?',
    'Wartość strefy kontra średnia sąsiadów.',
    { d3: true },
  ),
  test(
    '8.H5',
    'P',
    'Test Getisa–Orda',
    'Gdzie są istotne gorące/zimne miejsca?',
    'Mapa po poprawce na wielokrotność.',
    { d3: true, req: ['8.H4'] },
  ),
  test(
    '8.H6',
    'R',
    'Porównanie dwóch map gęstości',
    'Czy rozkład ruchu się zmienił?',
    'Tasowanie sesji między „przed” i „po”; poprawka skupiskowa.',
    { d3: true, req: ['7.1'] },
  ),
  test(
    '8.H7',
    'P',
    'Dwie próby wielowymiarowe: test Hotellinga i odległość energetyczna',
    'Czy chmury pozycji się różnią?',
    'Dwie elipsoidy; wersja permutacyjna.',
    { d3: true },
  ),
  test(
    '8.H8',
    'P',
    'Test Rayleigha (kierunki)',
    'Czy kierunki patrzenia/ruchu mają wyróżniony zwrot?',
    'Strzałki na sferze i ich wypadkowa.',
    { d3: true },
  ),

  // I. Czas do zdarzenia
  test(
    '8.I1',
    'R',
    'Krzywa Kaplana–Meiera',
    'Jaki odsetek „przetrwał” do chwili t, gdy część obserwacji jest urwana?',
    'Schodki z jednostkami cenzurowanymi.',
  ),
  test(
    '8.I2',
    'R',
    'Test log-rank',
    'Czy dwie krzywe przetrwania się różnią?',
    'Oczekiwane kontra zaobserwowane odejścia w każdym momencie.',
    { req: ['8.I1'] },
  ),
  test('8.I3', 'D', 'Model Coxa', 'Wpływ cech na ryzyko odejścia.', 'Idea i odczyt.', {
    req: ['8.I2'],
  }),

  // J. Wartości odstające
  test(
    '8.J1',
    'D',
    'Test Grubbsa',
    'Czy skrajna wartość jest odstająca?',
    'Wymaga normalności — w telemetrii zwykle lepsze reguły odporne z 1.6.',
    { req: ['1.6'] },
  ),

  // ── Część 9 — Zależności i modele ──
  lek(
    '9.1',
    'R',
    'Regresja liniowa',
    'Linia przez chmurę; od każdego punktu kwadrat błędu; suwaki nachylenia i przesunięcia. Obrót sceny pokazuje „miskę błędu”: każde ustawienie linii to punkt na powierzchni, najlepsza linia leży na dnie.',
    { d3: true, task: 'Manipulacja: znajdź dno ręcznie.', req: ['1.10'] },
  ),
  lek('9.2', 'R', 'Reszty i R²', 'Co model wyjaśnił, a co zostało.', {
    task: 'Rozpoznaj zły model po wykresie reszt.',
    req: ['9.1'],
  }),
  lek(
    '9.3',
    'R',
    'Niepewność w regresji',
    'Wiązka linii z bootstrapu; przedział dla nachylenia i dla przewidywania.',
    { task: 'Czy nachylenie różni się od zera.', req: ['9.1', '6.8'] },
  ),
  lek(
    '9.4',
    'R',
    'Regresja wieloraka',
    'Płaszczyzna przez chmurę w 3D; „wpływ jednej zmiennej przy ustalonych pozostałych”; zmienna zakłócająca odwraca znak.',
    { d3: true, task: 'Przewidź zmianę współczynnika po dodaniu klasy sprzętu.', req: ['9.1'] },
  ),
  lek(
    '9.5',
    'P',
    'Diagnostyka',
    'Nierówny rozrzut, punkty wpływowe, współliniowość, zbiory o identycznych statystykach i różnych kształtach.',
    { task: 'Usuń jeden punkt, który zmienia wniosek.', req: ['9.2'] },
  ),
  lek('9.6', 'P', 'Zmienne kategoryczne i interakcje', 'Osobne linie dla grup; nierównoległość.', {
    req: ['9.4'],
  }),
  lek(
    '9.7',
    'R',
    'Regresja do średniej',
    'Skrajne wyniki w pierwszym pomiarze są w drugim bliżej środka bez żadnej interwencji. Symulacja: „naprawiamy” dziesięć najgorszych stref i nic nie robimy — poprawiają się same.',
    { task: 'Predykcja: wynik najgorszej strefy w kolejnym tygodniu.', req: ['1.10'] },
  ),
  lek('9.8', 'P', 'Regresja logistyczna', 'Tak/nie jako krzywa S; iloraz szans.', {
    task: 'Szansa powrotu w zależności od czasu pierwszej sesji.',
    req: ['9.1'],
  }),
  lek(
    '9.9',
    'P',
    'Regresja Poissona i uogólnione modele liniowe',
    'Zliczenia z czasem ekspozycji.',
    { req: ['9.1'] },
  ),
  lek('9.10', 'P', 'Regresja kwantylowa', 'Model dla p95 zamiast średniej.', { req: ['9.1'] }),
  lek(
    '9.11',
    'P',
    'Modele wielopoziomowe',
    'Powtarzane pomiary na użytkownika: każdy ma własny poziom; błędy standardowe uwzględniające grupy.',
    { task: 'Porównaj przedział naiwny i grupowy.', req: ['9.1'] },
  ),
  lek('9.12', 'D', 'Wygładzanie', 'Lokalna regresja, krzywe sklejane.'),
  lek(
    '9.13',
    'P',
    'Przeuczenie i walidacja krzyżowa',
    'Wielomian coraz wyższego stopnia: błąd na danych uczących spada, na nowych rośnie.',
    { task: 'Wybierz stopień.', req: ['9.1'] },
  ),

  // ── Część 10 — Szeregi czasowe ──
  lek(
    '10.1',
    'R',
    'Składniki szeregu',
    'Trend, rytm dobowy i tygodniowy, szum jako warstwy rozkładane w głąb sceny i składane z powrotem.',
    { d3: true, task: 'Rozłóż szereg liczby sesji.', req: ['1.16'] },
  ),
  lek(
    '10.2',
    'R',
    'Autokorelacja',
    'Szereg przesuwany względem samego siebie; „efektywna liczba obserwacji” dużo mniejsza od liczby punktów.',
    { task: 'Ile „naprawdę” obserwacji jest w 1440 pomiarach minutowych.', req: ['10.1'] },
  ),
  lek(
    '10.3',
    'R',
    'Wygładzanie i opóźnienie',
    'Średnia krocząca i wykładnicza: im gładziej, tym później widać zmianę.',
    { task: 'Manipulacja: kompromis między szumem a opóźnieniem.', req: ['1.16'] },
  ),
  lek(
    '10.4',
    'P',
    'Stacjonarność i różnicowanie',
    'Dwa błądzenia losowe „korelują” bez żadnego związku; zamiana poziomów na zmiany.',
    { task: 'Znajdź pozorną korelację i ją usuń.', req: ['10.2'] },
  ),
  lek(
    '10.5',
    'R',
    'Prognoza jako „co by było, gdyby nic się nie zmieniło”',
    'Prognoza naiwna sezonowa, wygładzanie wykładnicze, ARIMA (idea); pas niepewności rosnący w czasie.',
    { task: 'Czy obserwacja po zmianie wychodzi poza pas.', req: ['10.1'] },
  ),
  lek(
    '10.6',
    'R',
    'Wykrywanie anomalii',
    'Karty kontrolne, CUSUM, progi sezonowe, odporny wynik z; rachunek fałszywych alarmów z lekcji 2.7.',
    { task: 'Ustaw próg dający nie więcej niż jeden fałszywy alarm tygodniowo.', req: ['2.7'] },
  ),
  lek(
    '10.7',
    'R',
    'Wykrywanie punktu zmiany',
    'Kiedy poziom się przesunął, z niepewnością co do daty.',
    { task: 'Wskaż datę zmiany, zanim pokaże ją algorytm.', req: ['10.1'] },
  ),
  lek(
    '10.8',
    'R',
    'Higiena okien czasowych',
    'Pełne tygodnie, niepełne dni, dane docierające z opóźnieniem, strefy czasowe, święta.',
    { task: 'Znajdź błąd: porównanie, w którym „po” obejmuje niepełny dzień.' },
  ),

  // ── Część 11 — Przed i po: wnioskowanie przyczynowe ──
  lek(
    '11.1',
    'R',
    'Pięć wyjaśnień zależności',
    'Przyczyna, odwrócona przyczyna, wspólna przyczyna, selekcja, przypadek. Każde jako mały świat generujący te same dane.',
    { task: 'Dopasuj wykres do mechanizmu — i zobacz, że się nie da bez dodatkowej wiedzy.' },
  ),
  lek(
    '11.2',
    'R',
    'Świat, którego nie widać',
    'Dwie równoległe linie czasu: z wdrożeniem i bez. Efekt to różnica między nimi; obserwujemy tylko jedną. Każda metoda z tej części to inny sposób odtworzenia tej drugiej.',
    { d3: true, task: 'Wskaż, co w danym badaniu udaje świat bez zmiany.', req: ['11.1'] },
  ),
  lek(
    '11.3',
    'R',
    'Dlaczego losowanie działa',
    'Losowy przydział wyrównuje wszystko, także to, czego nie mierzymy; w przed/po przydziału dokonał kalendarz.',
    { task: 'Co musiałoby być prawdą, by kalendarz był „jak losowanie”.', req: ['11.2'] },
  ),
  lek(
    '11.4',
    'R',
    'Lista zagrożeń porównania przed/po',
    'Jedenaście przełączników w generatorze świata, każdy wytwarza pozorny efekt przy zerowym prawdziwym: trend, sezonowość, inne zdarzenie w tym samym czasie, regresja do średniej, zmiana składu (sprzęt, nowi użytkownicy), zmiana pomiaru lub próbkowania, efekt nowości, uczenie się użytkowników, moment wdrożenia wybrany po złym okresie, niepełne przyjęcie wersji, przeżywalność.',
    {
      task: 'Studium: w raporcie wskaż, które zagrożenia są możliwe, i dla każdego podaj sprawdzian.',
      req: ['11.2'],
    },
  ),
  lek(
    '11.5',
    'R',
    'Diagramy przyczynowe',
    'Strzałki między zmiennymi; zmienna zakłócająca (kontrolować), pośrednik (zależy od pytania), zderzak (nie kontrolować — kontrola tworzy fałszywy związek). Symulacja pokazuje skutek każdej decyzji.',
    { d3: true, task: 'Dla trzech diagramów wybierz zmienne do kontroli.', req: ['11.1'] },
  ),
  lek(
    '11.6',
    'R',
    'Naiwny test przed/po i jego fałszywe alarmy',
    'Test „A/A w czasie”: te same dane bez żadnej zmiany, dzielone w losowych datach, dają „istotny” wynik w 30–50% przypadków zamiast 5%.',
    { task: 'Predykcja: odsetek fałszywych alarmów.', req: ['7.1'] },
  ),
  lek(
    '11.7',
    'R',
    'Przerwany szereg czasowy',
    'Linia dopasowana do okresu „przed” przedłużona w „po” jako świat bez zmiany; efekt = skok poziomu i zmiana nachylenia; poprawka na autokorelację i rytm tygodniowy.',
    { task: 'Oszacuj skok z przedziałem; test z fałszywą datą.', req: ['10.2', '11.2'] },
  ),
  lek(
    '11.8',
    'R',
    'Różnica w różnicach',
    'Grupa, która zmiany nie dostała (inna strefa, platforma, region), pokazuje, co działo się „i tak”. „efekt = (zmiana w grupie ze zmianą) − (zmiana w grupie bez zmiany)”. Założenie równoległych trendów i jak je obejrzeć.',
    { d3: true, task: 'Policz efekt z czterech liczb; oceń równoległość.', req: ['11.2'] },
  ),
  lek(
    '11.9',
    'P',
    'Syntetyczna grupa kontrolna',
    '„Sobowtór” metryki zbudowany jako mieszanka innych szeregów dopasowana w okresie „przed”; podejście CausalImpact.',
    { task: 'Manipulacja: dobierz wagi sobowtóra.', req: ['11.7'] },
  ),
  lek(
    '11.10',
    'P',
    'Nieciągłość w czasie',
    'Porównanie tuż przed i tuż po progu; dlaczego wąskie okno ogranicza wpływ trendu, a co nadal mu zagraża.',
    { req: ['11.7'] },
  ),
  lek(
    '11.11',
    'R',
    'Wyrównywanie składu',
    'Standaryzacja (przeliczenie „po” na skład sprzętu z „przed”), warstwowanie, dopasowywanie par, ważenie odwrotnością szansy przynależności.',
    { task: 'Policz efekt po wyrównaniu składu i porównaj z surowym.', req: ['1.14'] },
  ),
  lek(
    '11.12',
    'R',
    'Rozkład zmiany metryki',
    'Ile zmiany to „inny skład”, a ile „zmiana wewnątrz grup” — wodospad z dwóch składników.',
    { task: 'Rozłóż spadek średniego FPS.', req: ['1.14'] },
  ),
  lek(
    '11.13',
    'R',
    'Pary i korekta pomiarem sprzed zmiany',
    'Ci sami użytkownicy lub te same strefy przed i po; wykorzystanie wartości „przed” do zmniejszenia szumu (CUPED).',
    { task: 'O ile zawęził się przedział.', req: ['8.C0'] },
  ),
  lek(
    '11.14',
    'R',
    'Sprawdziany wiarygodności',
    'Fałszywa data zmiany, metryka, która nie powinna drgnąć, grupa, której zmiana nie dotyczy, analiza wrażliwości na długość okna, zależność dawka–efekt przy stopniowym wdrożeniu.',
    { task: 'Zaplanuj trzy sprawdziany dla danego wniosku.', req: ['11.4'] },
  ),
  lek(
    '11.15',
    'R',
    'Jak wdrażać, żeby dało się wnioskować',
    'Wdrożenie stopniowe i schodkowe, grupa wstrzymana, przełączanie na zmianę, testy A/A, okna pełnych tygodni, metryki ustalone z góry.',
    { task: 'Zaprojektuj wdrożenie dla zmiany w jednej strefie.', req: ['11.4'] },
  ),
  lek(
    '11.16',
    'D',
    'Zmienne instrumentalne i eksperymenty naturalne',
    'Idea na jednym przykładzie.',
  ),
  lek(
    '11.17',
    'R',
    'Jak pisać wniosek',
    'Skala pewności: „zgodne z”, „sugeruje”, „wykazano”; kryteria Bradforda Hilla; łączenie kilku słabych dowodów.',
    { task: 'Przepisz trzy zbyt mocne zdania z raportu.', req: ['11.14'] },
  ),

  // ── Część 12 — Telemetria przestrzeni 3D ──
  lek(
    '12.1',
    'R',
    'Pseudoreplikacja',
    'Milion próbek pozycji od 200 użytkowników to 200 obserwacji. Symulacja fałszywych alarmów przy liczeniu po próbkach.',
    { d3: true, task: 'Wskaż jednostkę w pięciu analizach.', req: ['5.8'] },
  ),
  lek(
    '12.2',
    'R',
    'Mapy gęstości',
    'Woksele i wygładzanie; normalizacja przez liczbę sesji i czas ekspozycji („zdarzenia w strefie / czas spędzony w strefie”); dominacja jednej długiej sesji.',
    { d3: true, task: 'Napraw mapę zdominowaną przez jednego użytkownika.', req: ['1.15'] },
  ),
  lek(
    '12.3',
    'R',
    'Niepewność mapy',
    'Bootstrap po sesjach: druga mapa pokazująca, gdzie obraz jest pewny, a gdzie to szum.',
    { d3: true, task: 'Które z pięciu „gorących miejsc” są wiarygodne.', req: ['12.2', '6.9'] },
  ),
  lek(
    '12.4',
    'R',
    'Porównanie map przed/po',
    'Różnica i iloraz; test permutacyjny po sesjach; tysiące wokseli naraz i poprawka skupiskowa.',
    { d3: true, task: 'Odróżnij prawdziwe przesunięcie ruchu od szumu.', req: ['12.2', '7.1'] },
  ),
  lek(
    '12.5',
    'R',
    'Trajektorie',
    'Długość, prędkość, krętość, czas postoju; zależność każdej miary od częstości próbkowania (powrót do 5.14); podobieństwo dwóch tras (idea).',
    {
      d3: true,
      task: 'Która miara jest porównywalna między buildami o różnym kroku zapisu.',
      req: ['5.14'],
    },
  ),
  lek(
    '12.6',
    'R',
    'Przepływy między strefami',
    'Tabela przejść, diagram przepływów, czas przebywania z obserwacjami urwanymi przez koniec sesji.',
    { d3: true, task: 'Policz medianę czasu w strefie z cenzurowaniem.' },
  ),
  lek(
    '12.7',
    'R',
    'Skupiska zdarzeń',
    'Intensywność na jednostkę objętości i na jednostkę ekspozycji; skupianie w różnych skalach; gorące miejsca z poprawką.',
    {
      d3: true,
      task: 'Czy błędy skupiają się w Tunelu, czy po prostu jest tam więcej ruchu.',
      req: ['12.2'],
    },
  ),
  lek(
    '12.8',
    'R',
    'Wydajność',
    'Uśredniaj czasy klatek, nie FPS („średni FPS = liczba klatek / łączny czas”); percentyle i „1% najgorszych”; przycięcia jako zdarzenia; rozbicie na strefę i sprzęt (powrót do 1.14).',
    { task: 'Policz średni FPS z trzech odcinków dwiema metodami i wyjaśnij różnicę.', req: ['1.14'] },
  ),
  lek(
    '12.9',
    'P',
    'Kierunki',
    'Średnia z kątów 350° i 10° to nie 180°: uśrednianie przez strzałki; rozrzut kierunków; dane na sferze.',
    { d3: true, task: 'Średni kierunek patrzenia z pięciu pomiarów.' },
  ),
  lek(
    '12.10',
    'R',
    'Zachowanie w sesji',
    'Lejki, powroty, krzywe przetrwania, cenzurowanie.',
    { task: 'Porównaj retencję dwóch buildów o różnym czasie obserwacji.' },
  ),
  lek(
    '12.11',
    'R',
    'Jakość danych',
    'Braki, duplikaty, zegary klienta, opóźnienia, boty i testerzy, mieszanie wersji klienta, kontrola proporcji próby.',
    { task: 'Lista kontrolna przed każdą analizą.' },
  ),

  // ── Część 13 — Warsztat i studia przypadków ──
  lek('13.1', 'R', 'Od pytania do metryki', 'Co dokładnie mierzymy, w jakiej jednostce, w jakim oknie.'),
  lek(
    '13.2',
    'R',
    'Plan analizy przed spojrzeniem w dane',
    'Miara, test, jednostka, próg, sprawdziany.',
    { req: ['13.1'] },
  ),
  lek(
    '13.3',
    'R',
    'Raportowanie',
    'Efekt + przedział + założenia + ograniczenia; wykresy, które nie kłamią.',
  ),
  lek(
    '13.4',
    'R',
    'Katalog typowych błędów',
    'Indeks wszystkich pułapek z kompendium z odnośnikami.',
  ),
  studium(
    '13.S1',
    '„Build 1.5 poprawił wydajność w Arenie?”',
    'przed/po z trendem i zmianą składu sprzętu',
    ['7.1', '11.4'],
  ),
  studium(
    '13.S2',
    '„Czy 5% sesji wystarczy?”',
    'projekt samplera, liczebność, kontrola reprezentatywności',
    ['5.20', '5.23'],
  ),
  studium(
    '13.S3',
    '„Ruch przeniósł się z Galerii na Taras?”',
    'porównanie map i przepływów',
    ['12.4', '12.6'],
  ),
  studium(
    '13.S4',
    '„Nowy samouczek zwiększył powroty?”',
    'retencja, cenzurowanie, różnica w różnicach',
    ['12.10', '11.8'],
  ),
  studium(
    '13.S5',
    '„Zmieniliśmy krok zapisu pozycji i metryki się rozjechały”',
    'skutki próbkowania w czasie',
    ['5.13', '5.14'],
  ),
  studium(
    '13.S6',
    '„Czy nasz generator ziaren jest w porządku?”',
    'testy losowości w praktyce',
    ['4.19'],
  ),
  // ── Część 14 — Uzupełnienia analityka (dopisana 2026-11-18) ──
  lek('14.1', 'R', 'Segmentacja: klastrowanie k-średnich', 'Gracze jako punkty w trzech cechach (czas w Arenie, liczba teleportów, długość sesji); środki skupisk przesuwają się krok po kroku, punkty przechodzą do najbliższego środka. Wybór liczby skupisk (łokieć, sylwetka); zmiana skali jednej cechy przestawia całe skupiska.', { d3: true, task: 'Czy skupiska istnieją w danych bez żadnej struktury?' }),
  lek('14.2', 'P', 'Redukcja wymiaru: składowe główne (PCA)', 'Chmura obraca się do osi największego rozrzutu; udział składowej = jej rozrzut / rozrzut całości; ładunki jako przepis „ile każdej cechy”.', { d3: true, task: 'Ile składowych zostawić i co znaczy pierwsza.' }),
  lek('14.3', 'P', 'Czy segmenty są prawdziwe', 'Stabilność skupisk przy losowaniu bootstrapowym; skupiska wycięte z jednego garbu; segment wyznaczony po wyniku, który potem „wyjaśnia” wynik.', { task: 'Rozpoznaj segmentację, która tylko kroi szum.' }),
  lek('14.4', 'R', 'Dlaczego brakuje danych', 'Trzy mechanizmy: braki zupełnie losowe, zależne od innej widocznej kolumny (słaby sprzęt rzadziej wysyła telemetrię) i zależne od samej brakującej wartości (sesja z awarią nie wysyła logu). Co robi usunięcie wierszy z brakami w każdym z nich.', { task: 'Dopasuj trzy historie do mechanizmów.' }),
  lek('14.5', 'P', 'Uzupełnianie braków', 'Wstawienie średniej (zaniża rozrzut), wstawienie z modelu, wielokrotne uzupełnianie (niepewność = rozrzut w każdej wersji + rozrzut między wersjami), wagi; analiza wrażliwości „co, jeśli brakujące są gorsze”.', { task: 'Porównaj przedziały po trzech metodach.' }),
  lek('14.6', 'R', 'Metryki z mnóstwem zer i długim ogonem', 'Zakupy w grze: większość graczy 0, nieliczni bardzo dużo. Rozbicie średnia na gracza = odsetek płacących × średnia na płacącego; jedna duża wpłata przesuwa średnią; test na takiej metryce (bootstrap, ucinanie, model dwuczęściowy).', { task: 'Która część rozbicia zmieniła się po buildzie.' }),
  lek('14.7', 'R', 'Analiza kohort', 'Tabela: dzień pierwszej sesji × dzień od startu; odczyt po wierszach, kolumnach i przekątnych; efekt kohorty kontra efekt kalendarza (święto, build).', { task: 'Odróżnij gorszą kohortę od złego dnia.' }),
  lek('14.8', 'P', 'Wartość gracza w czasie (LTV)', 'wartość = suma po dniach (szansa, że gracz jeszcze gra × średni przychód aktywnego gracza); dopasowanie krzywej retencji, przedłużenie poza dane, niepewność rosnąca z horyzontem; młode kohorty są ucięte.', { task: 'Wartość gracza po 90 dniach z przedziałem.' }),
  lek('14.9', 'R', 'Ranking małych grup i ściąganie do średniej', 'Poziomy i strefy z 20 i z 20 000 sesji: najlepsze i najgorsze wyniki prawie zawsze mają małe grupy (wykres lejka). Empiryczny Bayes: wynik ściągnięty = waga × wynik grupy + (1 − waga) × średnia wszystkich, waga rośnie z liczbą sesji.', { task: 'Który poziom będzie „najtrudniejszy” po zebraniu 10 razy więcej danych.' }),
  lek('14.10', 'P', 'Efekty sieciowe w grze wieloosobowej', 'Zmiana u części graczy zmienia wynik także u pozostałych (wspólne mecze, kolejki, gospodarka); porównanie grup myli się w obie strony. Losowanie całych meczów, serwerów albo drużyn; efekt bezpośredni i efekt przelewający się.', { d3: true, task: 'Wskaż jednostkę losowania w czterech planach testu.' }),
  lek('14.11', 'R', 'Przewidywanie odejścia gracza', 'Model daje szansę odejścia; próg zamienia szansę na decyzję; tabela pomyłek, precyzja i czułość; koszt pomyłki każdego rodzaju.', { task: 'Dobierz próg przy podanych kosztach.' }),
  lek('14.12', 'R', 'Krzywa ROC i AUC', 'Przesuwany próg rysuje krzywą; AUC to szansa, że losowy odchodzący gracz ma wyższy wynik niż losowy zostający (powrót do szansy przewyższenia z części 7). Przy rzadkim odejściu lepiej mówi krzywa precyzja–czułość.', { task: 'Dlaczego AUC 0,9 przy 1% odchodzących może być mało warte.' }),
  lek('14.13', 'P', 'Kalibracja', 'Czy „70%” znaczy 70%: przewidywane kontra zaobserwowane w koszykach; model zbyt pewny i zbyt ostrożny; poprawianie kalibracji.', { task: 'Rozpoznaj model zbyt pewny siebie.' }),
  lek('14.14', 'P', 'Regularyzacja', 'Kara za duże współczynniki (grzbietowa i lasso); ścieżka współczynników przy rosnącej karze; wybór kary walidacją krzyżową (powrót do 9.13).', { task: 'Które cechy lasso wyrzuca pierwsze i dlaczego.' }),
  lek('14.15', 'P', 'Drzewa decyzyjne i lasy', 'Podziały pytaniami tak/nie; samotne drzewo przeucza się, las uśrednia wiele drzew; ważność cech i jej pułapki.', { task: 'Zbuduj drzewo ręcznie na 12 graczach.' }),
  lek('14.16', 'R', 'Przeciek danych i uczciwa ocena modelu', 'Cechy z przyszłości, podział po czasie i po graczach zamiast po wierszach, zbiór testowy oglądany tylko raz.', { task: 'Znajdź przeciek w opisie modelu.' }),
  lek('14.17', 'P', 'Najgorsze przypadki: wartości skrajne', 'Maksima z bloków i przekroczenia progu; ogon opisany rozkładem uogólnionym Pareto; szacowanie p99,9 i „raz na 10 000 klatek” poza zakresem danych, z przedziałem.', { task: 'Ile przycięć powyżej 200 ms w milionie klatek.' }),
  lek('14.18', 'R', 'Eksperyment A/B od początku do końca', 'Jednostka losowania, przydział przez skrót identyfikatora, kontrola proporcji, okno, metryka główna i metryki zabezpieczające, analiza i wniosek; co łączy części 5, 7 i 11.', { task: 'Zaplanuj test nowego samouczka.' }),
  lek('14.19', 'P', 'Efekt nowości i skutki długoterminowe', 'Efekt słabnie z dniami ekspozycji; analiza po dniu od pierwszego kontaktu ze zmianą; grupa trzymana długo bez zmiany.', { task: 'Czy różnica z pierwszego tygodnia przetrwa miesiąc.' }),
  lek('14.20', 'P', 'Komu zmiana pomogła: efekty zróżnicowane', 'Efekt w segmentach sprzętu i stażu; interakcja; „wygrane” segmenty znalezione po fakcie a wiele porównań (powrót do 7.8); ściąganie efektów segmentów do średniej.', { task: 'Który z 12 „wygranych” segmentów jest prawdziwy.' }),
  lek('14.21', 'D', 'Bandyci: adaptacyjny przydział', 'Losowanie Thompsona kieruje więcej graczy do lepszego wariantu; zysk w trakcie testu kontra trudniejsze wnioskowanie.', { task: 'Porównaj stratę przy równym podziale i przy bandycie.' }),
  lek('14.22', 'R', 'Prognozowanie metryk', 'Trend + rytm tygodniowy + pas niepewności; model prosty kontra złożony; prognoza liczby sesji na tydzień i na serwer.', { task: 'Prognoza na 4 tygodnie z pasem.' }),
  lek('14.23', 'R', 'Ocena prognoz na historii', 'Kroczące okno (prognozuj, odsłoń, porównaj); błąd bezwzględny i procentowy (i jego pułapka przy małych wartościach); porównanie z prognozą naiwną; czy pasy obejmują tyle, ile obiecują.', { task: 'Która z trzech prognoz jest naprawdę lepsza.' }),
  lek('14.24', 'P', 'Planowanie obciążenia serwerów', 'Napływ graczy jak proces Poissona, czas obsługi, wykorzystanie serwera; czekanie rośnie gwałtownie przy obciążeniu bliskim 100%; zapas na szczyt z percentyla szczytu.', { task: 'Ile serwerów na wieczorny szczyt.' }),
  lek('14.25', 'P', 'Metaanaliza: łączenie wielu testów i buildów', 'Średnia ważona odwrotnością wariancji; efekt stały kontra efekty różne między testami; wykres „lasu”; „szuflada”: raportowane tylko udane testy zawyżają efekt.', { task: 'Połącz sześć testów i oceń, czy efekty są spójne.' }),
];

// ───────────────────────────── wyszukiwanie ─────────────────────────────

const BY_ID: ReadonlyMap<string, RegistryEntry> = new Map(entries.map((e) => [e.id, e]));

/** Pozycja spisu o danym id (np. '2.7', '8.C0', '13.S1'). */
export function getEntry(id: string): RegistryEntry | undefined {
  return BY_ID.get(id);
}

/** Pozycje jednej części w kolejności planu. */
export function entriesOfPart(part: number): RegistryEntry[] {
  return entries.filter((e) => e.part === part);
}
