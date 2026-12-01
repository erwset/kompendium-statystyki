# Część 2 — Prawdopodobieństwo: przegląd specyfikacji

Szesnaście lekcji; trzy są gotowe (pilot: 2.1, 2.4, 2.7 — specyfikacje w `docs/PLAN.md`, rozdz. 4.1–4.3), trzynaście ma specyfikacje w tym katalogu: `2.2.md`, `2.3.md`, `2.5.md`, `2.6.md`, `2.8.md` … `2.16.md`. Sceny [3D]: 2.1, 2.4, 2.7 (pilot), 2.9, 2.12, 2.13, 2.16; reszta płaska. Ściągi w nowych specyfikacjach: Python i SQL (BigQuery); wzmianki o C# w 2.2–2.14 są pozostałością sprzed zmiany zakresu — autor lekcji je pomija.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 2.1 Częstość (pilot) | R 3D | Co znaczy 30% szans? | szansa = częstość na dłuższą metę; lejek „4× więcej → 2× węższy” |
| 2.2 Wszystkie możliwe wyniki | R | Czy dwa awatary wystartują razem? | wynik, przestrzeń wyników, zdarzenie jako podzbiór; „pasujące / wszystkie” tylko dla wyników jednakowo prawdopodobnych |
| 2.3 Reguły: nie, lub, i | R | Ile sesji miało jakikolwiek problem? | dopełnienie, reguła dodawania; „i” trzeba zmierzyć, z odsetków wynika tylko przedział |
| 2.4 Warunek i niezależność (pilot) | R 3D | Zawężanie świata | szansa warunkowa, drzewo, niezależność, obciążenie doboru (zapowiedź) |
| 2.5 Prawdopodobieństwo całkowite | R | Skąd się bierze ogólny odsetek awarii? | ogólna szansa = suma „udział grupy × szansa w grupie”; efekt składu |
| 2.6 Co najmniej raz | R | Czy będzie dzień bez błędu? | `1 − (szansa braku)^n`; kiedy wolno dodawać szanse |
| 2.7 Wzór Bayesa (pilot) | R 3D | Alarm zadzwonił | odwracanie warunku, częstość bazowa |
| 2.8 Liczenie możliwości | P | Ile jest sposobów, żeby przetasować sesje? | silnia, „n po k”, trójkąt Pascala — pod 3.2 i testy permutacyjne |
| 2.9 Zmienna losowa i wartość oczekiwana | R 3D | Ile błędów średnio na sesję? | zmienna losowa, rozkład prawdopodobieństwa, wartość oczekiwana jako punkt podparcia |
| 2.10 Wariancja; sumy | P | Czy rozrzuty się dodają? | średnie zawsze się dodają, wariancje — tylko dla niezależnych |
| 2.11 Gęstość | R | Jaka jest szansa klatki dokładnie 20 ms? | zmienna ciągła, szansa = pole; punkt ma szansę 0 |
| 2.12 Prawdopodobieństwo geometryczne | R 3D | Gdzie trafi losowa sonda? | szansa = objętość / objętość; Monte Carlo i dobór liczby punktów |
| 2.13 Rozkład łączny, brzegowy, warunkowy | R 3D | Czy tłum spowalnia klatkę? | trzy odczyty tabeli dwóch zmiennych; niezależność = jednakowe przekroje |
| 2.14 Prawo wielkich liczb i jego granice | P | Kiedy średnia przestaje skakać? | średnia bieżąca; ciężki ogon spowalnia albo psuje zbieżność |
| 2.15 Paradoksy | P | Błąd w danych czy błąd w intuicji? | kolizje (pary), mechanizm odsłony, losowa chwila (ważenie długością), filtr „lub” (Berkson) |
| 2.16 Łańcuchy Markowa | P 3D | Gdzie będzie tłok, gdy zmienimy jedno przejście? | tabela przejść, krok = prawdopodobieństwo całkowite, rozkład stacjonarny, udział czasu |

Nić: 2.1 mówi, *czym* jest szansa; 2.2–2.3 — jak ją liczyć z listy wyników i z reguł; 2.4–2.7 — jak warunek zmienia szansę i jak ją składać (2.5) i odwracać (2.7); 2.6 domyka zdarzenia rzadkie w seriach. 2.8 to narzędzie liczenia pod rozkład dwumianowy. 2.9–2.11 przechodzą od zdarzeń do **liczb losowych** (wartość oczekiwana, rozrzut, gęstość), 2.12–2.13 — do przestrzeni i dwóch zmiennych naraz. 2.14–2.16 to pogłębienia „na granicach”: kiedy średnia zawodzi, kiedy intuicja zawodzi, jak szanse działają w ruchu po Stacji. Trudność rośnie od liczenia pól (2.2–2.3) przez drzewa (2.4–2.7) do rozkładów (2.9–2.13); lekcje P można pominąć bez utraty ciągłości rdzenia, z wyjątkiem 2.8 (potrzebna w 3.2 i 7.x).

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja | Uwagi |
|---|---|---|---|
| częstość, prawdopodobieństwo, prawo wielkich liczb, próba, złudzenie gracza | frequency, probability, LLN, sample, gambler's fallacy | 2.1 | `src/content/glossary.ts` |
| wynik, przestrzeń wyników, zdarzenie, wyniki jednakowo prawdopodobne, zdarzenie niemożliwe/pewne, para uporządkowana | outcome, sample space, event, … | 2.2 | „zdarzenie” jest dziś w glossary 2.4 — 2.2 przejmuje je (to samo `id`), 2.4 dopisuje się do `lessons` |
| kwadrat jednostkowy, zdarzenie przeciwne, część wspólna, suma zdarzeń | unit square, complement, intersection, union | 2.3 | dziś w glossary 2.4 — przenieść pierwszeństwo na 2.3; „suma zdarzeń” ≠ „suma” (Σ, 0.1) |
| zdarzenia rozłączne, reguła dodawania, granica sumy | disjoint events, addition rule, union bound | 2.3 | |
| prawdopodobieństwo warunkowe, drzewo prawdopodobieństwa, reguła łańcuchowa, tabela 2×2, obciążenie doboru | … | 2.4 | pilot; obciążenie doboru rozwija 5.12 |
| niezależność | independence | 2.1 (słownie), 2.4 (jako „warunek nic nie zmienia”) | w glossary `lessons: ['2.1', '2.4']`; dalsze lekcje odsyłają do 2.1 lub 2.4 — to jedno hasło |
| prawdopodobieństwo całkowite, podział na grupy, efekt składu | law of total probability, partition, composition effect | 2.5 | efekt składu rozwija 11.12 |
| co najmniej raz, przybliżenie rzadkiego zdarzenia | at least once, rare event approximation | 2.6 | |
| częstości naturalne, częstość bazowa, czułość, odsetek fałszywych alarmów, wartość predykcyjna dodatnia, wzór Bayesa, aktualizacja przekonania | … | 2.7 | pilot |
| silnia, „n po k”, trójkąt Pascala | factorial, binomial coefficient, Pascal's triangle | 2.8 | |
| zmienna losowa, rozkład prawdopodobieństwa, wartość oczekiwana | random variable, probability distribution, expected value | 2.9 | |
| wariancja sumy | variance of a sum | 2.10 | wariancja/odchylenie — z 1.4 |
| gęstość prawdopodobieństwa, zmienna ciągła | probability density, continuous random variable | 2.11 | „zmienna ciągła” ma już 0.2 (typ danych) — 2.11 dopisuje się do hasła, nie tworzy drugiego |
| prawdopodobieństwo geometryczne, metoda Monte Carlo, punkt jednostajnie losowy | geometric probability, Monte Carlo method, uniformly random point | 2.12 | 5.24 tylko używa i rozwija |
| rozkład łączny, brzegowy, warunkowy; średnia warunkowa | joint, marginal, conditional distribution; conditional mean | 2.13 | |
| średnia bieżąca, wykładnik ogona | running mean, tail index | 2.14 | ciężki ogon — 1.7; rozkład Pareto — 3.13 |
| kolizja, paradoks urodzin, zagadka Monty'ego Halla, paradoks inspekcji, paradoks Berksona | collision, birthday paradox, Monty Hall problem, inspection paradox, Berkson's paradox | 2.15 | paradoks inspekcji używają 3.10, 5.12; zderzak (collider) wprowadza 11.5 |
| błądzenie losowe, łańcuch Markowa (własność Markowa), tabela przejść, rozkład stacjonarny | random walk, Markov chain (Markov property), transition matrix, stationary distribution | 2.16 | błądzenie losowe używa 10.4; „stacjonarność” szeregu (10.4) to osobne hasło |

## Wspólne dane i kolory

- Wszystkie lekcje biorą liczby ze świata Stacji: sesje z flagami przycięcie/błąd/awaria (2.3, 2.4, 2.5, 2.7, 2.15), klasy sprzętu 25/45/30% z szansą awarii 0,27/0,14/0,07 (2.4, 2.5), punkty startowe (2.2), czasy klatki Areny — logarytmiczno-normalne, mediana 20 ms, rozrzut logarytmów 0,25 (2.11, 2.13, 2.14), długości sesji z `generateTelemetry` (2.15), geometria stref (2.12, 2.16), łańcuch stref `DEFAULT_ZONE_CHAIN` (2.16; liczba „Arena: 20% wizyt, 40% czasu” wraca w zadaniu 4 lekcji 2.15).
- Liczby w krokach są dokładne (tryb `exact` generatorów albo rachunek), a losowanie służy pokazowi i piaskownicy; każde zdanie o wyniku losowania — ze stanu z dopiskiem „zwykle ok. …”.
- **Kolory w całej części:** pomarańczowy = przypadek „w zdarzeniu” / z problemem / dotknięty zmianą (przycięcie, awaria, wolna klatka, ciężki ogon, kolizja, zmienione przejście); niebieski = pozostałe; lampka (`glow`) = druga cecha binarna (błąd, awaria), gdy pierwsza ma kolor; `accent` = linia prawdy (wartość oczekiwana), nóż, wylosowane chwile; `neutral` = brzegi i tło.

## Powiązania z innymi częściami

- Zakładamy z części 0–1: czytanie wzoru i Σ (0.1), histogram i skala logarytmiczna (0.4, 0.5), średnia jako punkt podparcia (1.1), mediana i średnia ucinana (1.2, 1.3), wariancja i odchylenie (1.4), ciężki ogon (1.7), tabela krzyżowa (1.12), paradoks Simpsona (1.14).
- Zapowiadamy: rozkłady (część 3 — 2.8 i 2.9 pod 3.2; 2.11 pod rozkłady ciągłe; 2.14 pod 3.13), generatory (4.19–4.20 z 2.15), obciążenia doboru i Monte Carlo (5.12, 5.24), błąd standardowy i CTG (6.2, 6.3 z 2.10 i 2.14), testy permutacyjne (z 2.8), regresję (9.1 ze średniej warunkowej 2.13), szeregi (10.4 z 2.16), przyczynowość (11.1, 11.5, 11.12 z 2.5 i 2.15), przepływy i mapy (12.2, 12.6 z 2.16).

## Funkcje potrzebne z `src/stats` i `src/world`

- Są: `choose`, `probNone`, `probAtLeastOnce`, `binomialBetween` (`prob.ts`); `exactPermutationTest`, `countPartitions` (`permutation.ts`); `ZONES`, `zoneVolume`, `zoneContains`, `zoneAt`, `SPAWN_POINTS`, `HARDWARE_SHARES`, `CRASH_CHANCE`, `generateSessions`, `countSessions`, `drawFlags`, `drawCategories`, `largestRemainder`, `pickCategory`, `cumulative`; `lengthBiasedMean`, `inspectionSample`, `sessionsActiveAt` (`selection.ts`); `DEFAULT_ZONE_CHAIN`, `chainMatrix`, `stationaryDistribution`, `stepDistributions`, `chainTruth`, `withTransition`, `simulateZoneWalk` (`trajectories.ts`); `randomPointInStation`, `monteCarloVolumes` (`space.ts`); `generateTelemetry`.
- Oczekiwane od równoległych prac (sprawdzić przed budową): `dist.ts` — normalny, normalny dwuwymiarowy z korelacją, logarytmiczno-normalny (gęstość, dystrybuanta, losowanie), Pareto, rozkład dyskretny z tabeli; `describe.ts` — `mean`, `median`, `variance`, `sd`, `histogram` (z dzieleniem przez szerokość), `runningMean`, `crosstab` z brzegami, średnia ucinana, kowariancja/korelacja; ze świata czasowego — generator sesji z dwiema flagami w trybie dokładnym (2.3; 2.15 używa wersji niezależnej 30%/10%), „liczba błędów na sesję” z tabeli szans (2.9), klatki Areny z liczbą awatarów w kadrze z zadaną tabelą łączną (2.13), przestoje z ciężkim ogonem (2.14), sesje z rzadkim błędem, opcjonalnie w paczkach (2.6).
- Do rozważenia: przeniesienie `frequencySd` z `src/world/tunnel.ts` do `src/stats` (2.1, 2.12).

## Życzenia do silnika

Brak. Wszystkie sceny części projektowane są pod istniejące rodzaje aktorów (`blocks`, `lines`, `axis`, `labels`, `plane`, nakładki `table` i `tree`), osiem rodzajów zadań, predykcje i akcje piaskownicy.

## Odstępstwa od planu i uwagi

- 2.15: zagadka Monty'ego Halla nie ma naturalnego odpowiednika w telemetrii — przebrana za minigrę ze skrzyniami w Arenie (bez zmian w świecie). Plan wymienia cztery paradoksy w lekcji P; każdy dostaje tylko predykcję i jedno wyjaśnienie (7 kroków), rozwinięcia należą do 5.12 i 11.5.
- 2.16: plan nie podaje wymagań wstępnych (w `registry.ts` brak `req`) — proponuję `['2.4', '2.5']`, bo krok łańcucha to dokładnie prawdopodobieństwo całkowite. „Tłok” liczony jako udział czasu (udział wizyt × średni czas wizyty), zgodnie z linijką planu („długofalowy udział czasu”).
- 2.16 zadanie główne używa innej zmiany (Arena → Tunel) niż pytanie lekcji (Hol → Taras), żeby zadanie nie było przepisaniem odpowiedzi z kroku 7.
- Hasła słownika przejmowane z glossary pilota 2.4 (zdarzenie, kwadrat jednostkowy, część wspólna, suma zdarzeń, zdarzenie przeciwne) — przy budowie 2.2 i 2.3 zmienić pierwszą lekcję w `lessons`, nie tworzyć duplikatów.
