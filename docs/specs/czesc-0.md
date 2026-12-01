# Część 0 — Start: przegląd specyfikacji

Pięć lekcji rdzenia, wszystkie płaskie (żadna nie ma w planie oznaczenia [3D]). Część uczy patrzeć na dane telemetryczne, zanim cokolwiek policzymy: jak czytać wzór, czym jest kolumna, czym jest wiersz, jak narysować rozkład i jak czytać oś. Specyfikacje: `0.1.md` … `0.5.md` w tym katalogu.

## Kolejność i nić przewodnia

| Lekcja | Pytanie lekcji | Co dokłada | Algorytm, który zostaje |
|---|---|---|---|
| 0.1 Jak czytać to kompendium | Co każe policzyć x̄ = (1/n) · Σ xᵢ? | wzór słowny ↔ symbole; mechanika lekcji (Co robimy / Po co, żywy wzór, predykcja, ziarno) | czytanie wzoru od środka: xᵢ → zakres i → Σ → 1/n → nazwa wyniku |
| 0.2 Rodzaje danych | Czy wolno to uśrednić? | osiem rodzajów kolumn i dozwolone działania | sprawdzian przekodowania: zapisz inaczej, równie poprawnie — czy wynik przeżył? |
| 0.3 Co jest jednym wierszem | Ile naprawdę masz obserwacji? | jednostka analizy; zwijanie tabel; wiersze ≠ informacja | jednostka z pytania → poziom tabeli → zwiń (reguła na kolumnę) → licz → n = jednostki |
| 0.4 Histogram | Jeden garb czy dwa? | rozkład jako obraz; szum kontra kształt | zakres → szerokość → numer koszyka → zlicz → sprawdź, czy kształt przeżywa inne koszyki |
| 0.5 Skala liniowa i logarytmiczna | Co znaczy krok na osi? | długi ogon; oś „razy 10” | odczyt: dolna kreska × 10^(ułamek drogi); środek osi = √(a × b) |

Nić: 0.1 daje język (średnia, Σ, oszacowanie), 0.2 mówi, *z czego* wolno liczyć średnią, 0.3 — *po czym* ją liczyć (n = jednostki), 0.4 pokazuje, że jedna liczba nie wystarcza i trzeba zobaczyć rozkład, 0.5 — jak zobaczyć rozkład z długim ogonem. Trudność rośnie: 0.1–0.3 to czytanie i decyzje bez rachunków trudniejszych niż dzielenie; 0.4 wprowadza dobór parametru wykresu; 0.5 — potęgi i logarytm słowami. Część 0 nie wprowadza żadnej miary rozrzutu, mediany ani pojęć prawdopodobieństwa — tylko zapowiada je odnośnikami.

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja | Uwagi |
|---|---|---|---|
| wzór słowny | word formula | 0.1 | |
| średnia (x̄) | mean | 0.1 | hasło jest dziś w glossary.ts lekcji 7.1 (ta sama definicja); 1.1 tylko używa i pogłębia (punkt podparcia) |
| suma (Σ) | sum | 0.1 | inne `id` niż „suma zdarzeń” (union) z 2.3/2.4 — pilnować, żeby odnośnik [[suma]] nie trafiał do sumy zdarzeń |
| indeks (xᵢ) | index, subscript | 0.1 | |
| liczebność (n) | sample size | 0.1 | |
| oszacowanie (daszek) | estimate | 0.1 | **konflikt:** specyfikacja 5.2 wprowadza „szacunek (estimate)” — to samo pojęcie, drugie słowo; proponuję, by 5.2 używała „oszacowania” (0.1), tak jak już robią 1.1 i 6.1 |
| ziarno | seed | 0.1 (używa jako pierwsza) | hasło bazowe już istnieje; 0.1 dopisuje się do `lessons` |
| zmienna | variable | 0.2 | „zmienna losowa” to osobne hasło 2.9 |
| zmienna ciągła | continuous | 0.2 | 2.11 planuje to samo `id` w znaczeniu „losowa” — niech dopisze się do hasła 0.2, nie tworzy drugiego |
| zliczenie | count | 0.2 | |
| zmienna tak/nie | binary | 0.2 | |
| odsetek | proportion | 0.2 | „średnia z zer i jedynek”; 1.12 rozwija (odsetek z wiersza / z kolumny) |
| zmienna kategoryczna | categorical (nominal) | 0.2 | |
| zmienna porządkowa | ordinal | 0.2 | |
| znacznik czasu | timestamp | 0.2 | |
| dane kołowe | circular data | 0.2 | 12.9 rozwija metodę |
| dominanta | mode | 0.2 | najczęstsza wartość; „garb” (0.4) to co innego |
| sprawdzian przekodowania | invariance check | 0.2 | nazwa własna kompendium dla skal pomiarowych Stevensa |
| jednostka analizy | unit of analysis | 0.3 | używają 1.1, 5.6, 7.1, 12.1 |
| próbka | sample point, record | 0.3 | hasło jest dziś w glossary.ts lekcji 7.1; definicja zgodna; **próbka ≠ próba** (2.1) |
| poziom szczegółowości tabeli | grain | 0.3 | celowo nie „ziarnistość” — koliduje z „ziarnem” |
| agregacja | aggregation | 0.3 | |
| histogram | histogram | 0.4 | hasło jest dziś w 7.1 |
| koszyk, szerokość koszyka | bin, bin width | 0.4 | 5.18 to samo w 3D (woksel) |
| rozkład | distribution | 0.4 | hasło jest dziś w 7.1 (zgodna definicja); 6.1 podaje jako właściciela 7.1 — po zbudowaniu 0.4 właścicielem jest 0.4; „rozkład prawdopodobieństwa” to osobne hasło 2.9 |
| garb | peak (hump) | 0.4 | rozkład dwugarbny = bimodal |
| szum | noise | 0.4 | 10.1 używa |
| skala liniowa | linear scale | 0.5 | |
| skala logarytmiczna | logarithmic scale | 0.5 | hasło bazowe istnieje (lekcja 2.1); 0.5 dopisuje się jako pierwsza w kolejności czytania |
| logarytm dziesiętny | base-10 logarithm | 0.5 | |
| rząd wielkości | order of magnitude | 0.5 | |
| długi ogon | long tail | 0.5 | używają 1.2, 1.3, 3.12, 7.1 |
| średnia geometryczna | geometric mean | 0.5 | tylko w znaczeniu „środek osi logarytmicznej”; 3.12/3.20 mogą rozwinąć |

Zasada scalania słownika: pliki `src/lessons/0.x/glossary.ts` sortują się przed `7.1`, więc ich definicje wygrają z hasłami 7.1 o tym samym `id` (średnia, próbka, histogram, rozkład, ziarno) — definicje w specyfikacjach są z tamtymi zgodne treścią.

Terminy, których część 0 celowo **nie** wprowadza (choć je zapowiada): mediana, percentyl (1.2), wartość odstająca (1.1/1.6), błąd standardowy (2.1/6.2), próba (2.1), populacja (5.1), środek ciężkości (1.15), pseudoreplikacja (12.1), efektywna liczebność (5.8), gęstość (2.11). W tekstach części 0 opisujemy je słowami („wartość środkowa”, „typowy rozrzut”, „średnia pozycja”) z odnośnikiem.

Słowo „zdarzenie” w 0.3 występuje w znaczeniu telemetrycznym („zdarzenie z logu”: interakcja, teleport, błąd, przycięcie) i nie linkuje do hasła [[zdarzenie]], które ma znaczenie z rachunku prawdopodobieństwa (2.2/2.4). Plan używa obu znaczeń; proponuję w całym kompendium pisać „zdarzenie z logu” tam, gdzie chodzi o wpis telemetryczny.

## Wspólne dane

- Świat „Stacja” bez nowych parametrów: strefy `ZONES` (numeracja w kolejności Hol 1 … Arena 6 w 0.2), punkty startowe `SPAWN_POINTS`, klasy sprzętu `HARDWARE`, czas klatki `zoneFrameMs` (Arena: 25 / 20 / 16 ms), długości sesji z medianą 12 min i odchyleniem log 0,9.
- Konfiguracje lekcji: 0.1 — 10 sesji z Areny, trzy klasy (25/45/30%), rozrzut sesji 2 ms, prawda μ = 20,05 ms; 0.2 — 10 sesji z pełną tabelą kolumn; 0.3 — 6 użytkowników, 3 dni, 18 sesji, próbka co 10 s; 0.4 — 300 sesji z Areny, dwie klasy (słaby 40%, mocny 60%), rozrzut 2,5 ms; 0.5 — 2 000 długości sesji.
- We wszystkich lekcjach ziarno domyślne dobierane skryptem według kryteriów z sekcji „Dane” (zapisanych potem jako test „przebieg domyślny”); każda liczba na ekranie liczona ze stanu, z rachunkiem bez losowania jako kotwicą tam, gdzie wynik skacze.

## Wspólne znaczenie kolorów

- **niebieski** (`blue`) — pojedyncze obserwacje: sesje, wartości, próbki;
- **pomarańczowy** (`orange`) — obserwacje wyróżnione w danym kroku: zmieniona sesja (0.1), wartość „tak” (0.2, zgodnie z „awaria” w części 2), próbka/sesja/gracz w Arenie (0.3), ogon (0.5), druga grupa „po” w porównaniach (pułapka 1 w 0.4 — jak „po” w 7.1);
- `accent` — wynik działania lub odczytu: linia średniej, wieża sumy, znacznik odczytu, strzałki garbów, kropki-średnie;
- `ink` przerywany — prawda z generatora (μ w 0.1);
- `neutral` / `muted` — tło i elementy spoza kroku (paski sesji w 0.3, szuflady w 0.2).

## Powiązania z innymi częściami

- **Zakładamy** tylko arytmetykę (dodawanie, dzielenie, procenty) i znajomość SQL/Python/C# na poziomie użytkownika. Część 0 nie zakłada żadnej lekcji spoza siebie.
- **Zapowiadamy:** 1.1 (średnia jako punkt podparcia), 1.2 (x₍ᵢ₎, wartość środkowa), 1.4 (dlaczego różnice do kwadratu — z zadania 1 w 0.1), 1.6 (wartości poza zakresem), 1.7 (skąd dwa garby — 0.4 celowo nie koloruje grup), 1.8, 1.12 (odsetki dla kategorii), 1.13 (średnia po próbkach/sesjach/użytkownikach — 0.3 tylko pokazuje trzy odsetki), 1.15 (opis pozycji), 2.1 (p̂ jako częstość), 2.11 (gęstość), 3.12, 3.20, 4.14, 5.6, 5.8, 5.12, 6.1, 7.1 (tasuj sesje), 12.1, 12.9, 12.11.
- **Ostrożnie z dublowaniem:** 0.3 nie liczy „efektywnej liczebności” (5.8) ani fałszywych alarmów przy liczeniu po próbkach (12.1); 0.4 nie rozbija garbów na grupy (1.7); 0.5 nie nazywa rozkładu logarytmiczno-normalnego (3.12).

## Potrzebne funkcje

**src/stats:** `sum`, `mean`, `median`, `min`, `max`, `sortedCopy`, `histogram` (describe.ts — są); średnia kierunku przez strzałki (`circular.ts`; do czasu jej powstania lokalnie w 0.2 z testem względem `scipy.stats.circmean`); **nowe:** liczenie garbów histogramu z wybitnością (`histogramPeaks(counts, minProminence)` — test względem `scipy.signal.find_peaks`) dla 0.4; losowanie z dzwonu i rozkładu logarytmiczno-normalnego z medianą i odchyleniem log (dist.ts); `Rng.fork` dla wielu niezależnych zestawów.

**src/world:** `ZONES`, `SPAWN_POINTS`, `HARDWARE`, `HARDWARE_SHARES`, `zoneFrameMs` (są); generator sesji z klasą sprzętu i czasem klatki z rozrzutem między sesjami (0.1, 0.4) oraz przełącznikiem „sesje z zacięciem” (0.4, pułapka 2); generator pełnego wiersza sesji: strefa startu, klasa, czas klatki, liczba przycięć, awaria, powrót, czas startu z rytmem dobowym, pozycja końca, kierunek patrzenia, build (0.2 — telemetry.ts); użytkownicy → sesje → wizyty w strefach → próbki pozycji z zadanym odstępem + zdarzenia z logu z typem i czasem (0.3 — timeline.ts / trajectories.ts / events.ts); długości sesji (0.5) i liczba przycięć w sesji (0.5, pułapka 2).

**src/engine:** `logScale`, `axisTicks(..., 'log')`, `binCounts`, `linearScale` (scales.ts), `mixBlocks`, `lerpCamera` (anim.ts), `fmtNum`/`fmtPct`/`fmtCount` (format.ts) — wszystko istnieje.

## Życzenia do silnika

Żadne nie jest konieczne — wszystkie lekcje da się zbudować na obecnym silniku.
- *Miękkie (0.1):* wzory w zapisie TeX w tekstach kroków lub w podpisach sceny. Obejście w specyfikacji: wzór składany w scenie z osobnych podpisów Unicode (x̄, Σ, ᵢ, ₌₁, ⁿ), co i tak daje lepsze podświetlanie składników.
- *Miękkie (0.2, 0.3):* tabela-nakładka z wyróżnieniem pojedynczej komórki kolorem roli (dziś jest `tag` i `strong`) — wystarczy `strong`.

## Odstępstwa od planu

1. **0.1:** symbole pojawiają się w krokach (zasada „symbole tylko w ściądze” nie może obowiązywać w lekcji, której tematem są symbole) — zawsze obok wzoru słownego. Do czterech symboli z planu (Σ, kreska, daszek, indeks) dochodzą konieczne towarzysze: n, μ (prawdziwa średnia — żeby daszek miał nad czym stać), p̂ (w zadaniu; zgodne z hasłem „prawo wielkich liczb”), x₍ᵢ₎ (tylko w pułapce, odnośnik do 1.2).
2. **0.1** wprowadza „średnią” i „ziarno”, **0.5** — „skalę logarytmiczną”, **0.4** — „histogram” i „rozkład”, **0.3** — „próbkę”: hasła istnieją już w słowniku z lekcji pilota, ale część 0 jest pierwsza w kolejności czytania (zasada „jeden termin wprowadza jedna lekcja”).
3. **0.2:** rodzaj „kolejność” z planu nazwany „zmienna porządkowa”, „czas” — „znacznik czasu”; `build` traktujemy jako zmienną porządkową (wersje mają kolejność wydania), z ostrzeżeniem o sortowaniu tekstu „1.10” < „1.9”. Godzinę doby omawiamy przy kierunku (dane kołowe), nie przy czasie.
4. **0.2:** „dozwolone działania” zorganizowane wokół jednego algorytmu (sprawdzian przekodowania), którego plan nie nazywa — to najprostszy poprawny sposób uzasadnienia tabeli działań (skale pomiarowe Stevensa) bez teorii.
5. **0.3:** świat celowo mały (6 graczy, 18 sesji, 3 dni), żeby każdy wiersz był widoczny; pytanie lekcji przeniesione na ten świat.
6. **0.4:** „widać dwa garby” w zadaniu-manipulacji zamienione na regułę sprawdzalną automatycznie (wybitność szczytu ≥ 3 sesje i 15% najwyższego słupka); poprawne są wszystkie szerokości spełniające regułę (przy ziarnie domyślnym ok. 1,25–3,5 ms).
7. **0.5:** dodana „średnia geometryczna” jako nazwa środka osi logarytmicznej (krok 7, zadanie 5) — potrzebna do poprawnego czytania osi; bez wzoru dla n liczb.
8. **Wymagania wstępne:** spis (`registry.ts`) ma `requires: []` dla 0.1–0.4 i `['0.4']` dla 0.5. Specyfikacje zakładają kolejność czytania 0.1 → 0.5 (terminy z 0.1–0.3 są używane w 0.4–0.5); można rozważyć dopisanie 0.1 do wymagań 0.2–0.4, ale nie jest to konieczne.
