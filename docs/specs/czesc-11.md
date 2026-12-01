# Część 11 — Przed i po: wnioskowanie przyczynowe. Przegląd specyfikacji

Siedemnaście lekcji (`11.1.md` … `11.17.md`): 15 rdzeniowych, 2 pogłębienia (11.9, 11.10), 1 dodatek (11.16). Sceny [3D] tylko tam, gdzie oznacza je plan: 11.2, 11.5, 11.8 (we wszystkich trzech głębokość znaczy „który świat / który szereg / trzecia zmienna”). Ściągi: Python i SQL (BigQuery), bez C#. To druga potrzeba zawodowa użytkownika — każda lekcja kończy się liczbą z przedziałem albo decyzją, którą da się przenieść na jego dane.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 11.1 Pięć wyjaśnień zależności | R | Mapa przeszkadza w zadaniu — czy ci, którzy utknęli, otwierają mapę? | ta sama tabela z pięciu mechanizmów; więcej danych usuwa tylko przypadek |
| 11.2 Świat, którego nie widać | R [3D] | Ile dał build 1.6 — w porównaniu z czym? | efekt = świat, który się wydarzył − świat bez zmiany; każda metoda to zastępstwo; mapa części |
| 11.3 Dlaczego losowanie działa | R | Pół tygodnia stare oświetlenie, pół nowe — czy to nie to samo co losowanie? | losowy przydział wyrównuje także cechy niemierzone; kalendarz nie; warunki „kalendarz jak losowanie” |
| 11.4 Lista zagrożeń porównania przed/po | R | Build nic nie zmienił, a wykres spadł — kto to zrobił? | 11 przełączników z liczbami, pięć rodzin, sprawdzian do każdego |
| 11.5 Diagramy przyczynowe | R [3D] | Dorzucić do porównania wszystkie kolumny — pomoże czy zaszkodzi? | zmienna zakłócająca / pośrednik / zderzak — co kontrolować |
| 11.6 Naiwny test przed/po i jego fałszywe alarmy | R | Nic się nie zmieniło, a test mówi: istotne | test A/A w czasie: ok. 49% fałszywych alarmów na sesjach; kalibracja na własnej historii |
| 11.7 Przerwany szereg czasowy | R | Ile dał build 1.6 — z przedziałem, a nie z wiarą? | linia z rytmem przedłużona; skok i zmiana nachylenia; poprawka na autokorelację; test fałszywej daty |
| 11.8 Różnica w różnicach | R [3D] | Arena przyspieszyła o 1,6 ms — a o ile Hol, który nic nie dostał? | grupa bez zmiany w tych samych dniach; równoległe trendy i ich (słabe) sprawdzanie |
| 11.9 Syntetyczna grupa kontrolna | P | Żadna strefa nie przypomina Areny — a mieszanka kilku? | sobowtór jako średnia ważona dawców, dopasowany tylko przed |
| 11.10 Nieciągłość w czasie | P | Cztery tygodnie po: gorzej. Trzy dni po: lepiej. Któremu oknu wierzyć? | obciążenie od trendu = tempo × okno; proste po obu stronach progu; co zostaje |
| 11.11 Wyrównywanie składu | R | Po buildzie przyszło więcej mocnego sprzętu — ile z poprawy zrobił build? | cztery techniki, skład odniesienia, granice (niemierzone, pośrednicy, nakładanie) |
| 11.12 Rozkład zmiany metryki | R | FPS w Galerii spadł o 3,4 — ile to nowi gracze, a ile build? | część skład + część wewnątrz (Kitagawa); rachunek ≠ przyczyna |
| 11.13 Pary i korekta pomiarem sprzed zmiany | R | Gracze różnią się o kilka ms, build zmienia pół — jak to zobaczyć? | pary zawężają √(1 − r) razy, CUPED √(1 − r²) razy; precyzja ≠ brak obciążenia |
| 11.14 Sprawdziany wiarygodności | R | Build 1.6 dał −1,2 ms. Jak spróbować to obalić? | teczka: fałszywa data, metryka i grupa placebo, okno, ukryta cecha, dawka–efekt |
| 11.15 Jak wdrażać, żeby dało się wnioskować | R | Nowe oświetlenie wchodzi za dwa tygodnie — jak je wpuścić? | grupa wstrzymana, stopniowe, schodkowe, przełączanie; ile dni; A/A i plan z góry |
| 11.16 Zmienne instrumentalne i eksperymenty naturalne | D | Błąd konfiguracji przestawił cienie połowie graczy — prezent? | iloraz dwóch różnic; trzy warunki instrumentu; słaby instrument |
| 11.17 Jak pisać wniosek | R | „Build 1.6 przyspieszył Arenę” — wykazano, sugeruje czy zgodne z? | skala pewności, kryteria Bradforda Hilla, łączenie niezależnych dowodów, pięć części wniosku |

**Nić przewodnia.** (A) **11.1–11.3 — czym jest efekt:** zależność w danych ma wiele wyjaśnień (11.1); efekt to różnica dwóch światów, z których widać jeden (11.2); losowy przydział jest jedynym zastępstwem, które wyrównuje wszystko (11.3). (B) **11.4–11.6 — co psuje przed/po:** lista zagrożeń z liczbami (11.4), język strzałek do decyzji o kontroli (11.5), dowód, że naiwny test kłamie w połowie przypadków (11.6). (C) **11.7–11.10 — zastępstwa w czasie:** przedłużona linia (11.7), inna grupa w tych samych dniach (11.8), mieszanka grup (11.9), wąskie okno przy progu (11.10). (D) **11.11–11.13 — kto jest mierzony i z jaką precyzją:** wyrównanie składu (11.11), rozbicie zmiany na skład i wnętrze grup (11.12), wykorzystanie pomiaru sprzed zmiany (11.13). (E) **11.14–11.17 — od wyniku do decyzji:** próby obalenia (11.14), wdrożenie zaprojektowane pod wnioskowanie (11.15), okazje „jak losowanie” (11.16), uczciwe zdanie w raporcie (11.17).

Wszystkie metody części są przedstawione jako odpowiedź na jedno pytanie z 11.2: **czym zastępuję świat bez zmiany i co musi być prawdą, żeby zastępstwo było dobre** (tabela w 11.2, krok 7; każda lekcja C–D kończy się zdaniem o swoim założeniu).

**Trudność.** 11.1–11.4 — rachunki na odsetkach i średnich; 11.5–11.6 — symulacje z jednym wzorem; 11.7–11.8 — regresja segmentowa i luka z przedziałem (najtrudniejsze w części; wzory słowne z liczbami w każdym kroku); 11.9–11.10 (P) — rozwinięcia 11.7/11.8; 11.11–11.13 — średnie ważone i jeden pierwiastek; 11.14–11.17 — synteza bez nowej matematyki (poza „siła × nierównowaga” i klockami z 2.7). Rdzeń bez lekcji P i D: 11.1 → … → 11.8 → 11.11 → 11.15 → 11.17.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| związek przyczynowy, odwrócona przyczyna, wspólna przyczyna | causal relationship, reverse causation, common cause | 11.1 |
| efekt przyczynowy, świat bez zmiany (kontrfakt), podstawowy problem wnioskowania przyczynowego, grupa porównawcza | causal effect, counterfactual, fundamental problem of causal inference, comparison group | 11.2 |
| losowy przydział, eksperyment z losowym przydziałem, równowaga grup, mechanizm przydziału | random assignment, randomized experiment, covariate balance, assignment mechanism | 11.3 |
| zagrożenie porównania przed/po, zdarzenie współbieżne, efekt nowości, efekt uczenia się, niepełne przyjęcie | threat to validity, concurrent event, novelty effect, learning effect, incomplete adoption | 11.4 |
| diagram przyczynowy, kontrolowanie zmiennej, zmienna zakłócająca, pośrednik, zderzak, efekt całkowity, efekt bezpośredni | causal diagram, adjusting for a variable, confounder, mediator, collider, total / direct effect | 11.5 |
| test A/A | A/A test | 11.6 |
| przerwany szereg czasowy, skok poziomu, zmiana nachylenia, poprawka na autokorelację, błędy Neweya–Westa, test fałszywej daty | interrupted time series, level change, slope change, autocorrelation adjustment, Newey–West SE, placebo-in-time test | 11.7 |
| różnica w różnicach, założenie równoległych trendów | difference-in-differences, parallel trends assumption | 11.8 |
| syntetyczna grupa kontrolna (sobowtór), dawca, błąd dopasowania | synthetic control, donor, pre-period fit error | 11.9 |
| nieciągłość w czasie, zjawisko przejściowe | regression discontinuity in time, transient effect | 11.10 |
| wyrównanie składu, warstwowanie, przeliczenie na wspólny skład, dopasowywanie par, szansa przynależności, ważenie odwrotnością szansy przynależności, skład odniesienia, nakładanie się grup | covariate adjustment, stratification, direct standardization, matching, propensity score, IPW, reference population, overlap | 11.11 |
| rozkład zmiany średniej, część skład, część wewnątrz grup | Kitagawa decomposition, composition effect, within-group effect | 11.12 |
| korekta pomiarem sprzed zmiany (CUPED), współczynnik korekty | CUPED, adjustment coefficient θ | 11.13 |
| sprawdzian wiarygodności, metryka placebo, grupa placebo, analiza wrażliwości, zależność dawka–efekt | robustness check, placebo outcome, placebo group, sensitivity analysis, dose–response | 11.14 |
| grupa wstrzymana, wdrożenie stopniowe, wdrożenie schodkowe, przełączanie, przeniesienie, metryka główna, metryka zabezpieczająca | holdout group, staged rollout, stepped rollout, switchback, carryover, primary metric, guardrail metric | 11.15 |
| eksperyment naturalny, zmienna instrumentalna | natural experiment, instrumental variable | 11.16 |
| skala pewności, kryteria Bradforda Hilla, pełny wniosek | strength-of-evidence scale, Bradford Hill criteria, complete conclusion statement | 11.17 |

**Ustalenia o właścicielach (dla innych części):**
- **„zmienna zakłócająca” — właściciel 11.5.** 9.4 (wcześniej w kolejności czytania) ma mówić opisowo („wspólna przyczyna” z odnośnikiem do 11.1, „efekt składu” z 1.14, „zmienna, która odwraca znak” z odnośnikiem do 11.5), bez hasła w słowniku. Tak samo 8.F i 10.4, jeśli potrzebują.
- **„standaryzacja”** zostaje przy 1.9 (wynik z). Technika z planu 11.11 nazywa się **„przeliczenie na wspólny skład”**; słowo „standaryzacja” w części 11 nie pada (tylko EN „direct standardization”).
- **„dopasowywanie par”** (11.11, pary budowane z różnych jednostek) ≠ **„dane sparowane”** (8.C0, ta sama jednostka dwa razy, używane w 11.13).
- **„efekt składu”** — zjawisko (1.14); **„część skład”** — liczba z rozkładu (11.12).
- **„grupa porównawcza”** (11.2) — ogólnie; **„grupa wstrzymana”** (11.15) — losowa grupa bez zmiany w tych samych dniach; **„grupa placebo”** (11.14) — grupa użyta jako sprawdzian.
- **„fałszywa data”**: test A/A w czasie (11.6) losuje fałszywe daty na wielu historiach; **test fałszywej daty** (11.7) to sprawdzian jednego wyniku na jego własnym okresie „przed”.
- **„świat bez zmiany”** — jedyna nazwa w części; „kontrfakt” podany raz jako synonim w 11.2.
- **„metryka główna / zabezpieczająca”** wprowadza 11.15; 14.18 (później) ma ich używać. **„efekt nowości”** — 11.4; 14.19 rozwija.
- **„regresja do średniej”** (9.7), **„przeżywalność”** (5.12), **„pseudoreplikacja”** (12.1 — w 11.6 tylko opis), **„efektywna liczebność”** (5.8), **„autokorelacja”** (8.G2, 10.2), **„okno porównania”, „pełny tydzień”** (10.8), **„prognoza, pas prognozy”** (10.5), **„aktualizacja przekonania”** (2.7) — część 11 tylko używa.

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| Arena, build 1.6: 56 dni, wdrożenie dzień 35, stała tablica (numpy, ziarno 291) | 11.2, 11.7, 11.10 (pułapka 2), 11.14, 11.17 | przed 20,31, po 18,49, świat bez zmiany po 19,69; prawda −1,2; przerwany szereg z rytmem: skok −1,20 [−1,80; −0,60], średni efekt −1,26 |
| Tydzień Areny 200 / 2 000 sesji, nowi i ultra zależni od dnia | 11.3 (ultra wraca w 11.11 i 11.14) | ultra 20% / 34%, +3 ms → pozorny efekt +0,42 |
| Scenariusz 11 przełączników, okna 14 + 14 dni | 11.4 | trend −0,42, skład −1,75, pomiar +0,80… |
| Historia 8 tygodni bez zmiany, 40 sesji dziennie | 11.6 | fałszywe alarmy 49% (sesje) / 10% (dni) |
| Arena + Hol, 28 + 28 dni, cienie −1,0, święto | 11.8 | 20,44 → 18,81; 12,94 → 12,31; −1,00 |
| Arena + 5 stref-dawców, 84 dni, wdrożenie dzień 56 | 11.9 | sobowtór 0,6 Galeria + 0,4 Tunel; −1,0 |
| Czas ładowania Tarasu, 70 dni, kompresja dzień 42 (ziarno 106) | 11.10 | okna 28 → 3: +0,23 … −0,51; proste: −0,59 |
| Arena 1 200 + 1 200 sesji, skład 25/45/30 → 10/35/55 | 11.11 (ten sam skład co przełącznik 5 w 11.4) | −2,75 surowo, −1,00 wyrównane |
| Galeria, FPS 40/50/62,5 → 38/49/62,5, udziały 25/45/30 → 35/45/20 | 11.12 | −3,40 = −2,35 skład − 1,05 wewnątrz |
| 400 graczy, dwa tygodnie, połowa z buildem skrótem | 11.13 | korelacja 0,925; CUPED zawęża o 62% |
| Taras, build 1.7 stopniowo 10…100% | 11.14 | dawka −1,19 ms na 100% |
| 4 000 graczy, błąd konfiguracji cieni | 11.16 | naiwnie +3,45 min, instrument −2,0 min |

Wspólna skala świata: czas klatki Areny 25 / 20 / 16 ms (słaby / średni / mocny, `zoneFrameMs`), skład 25 / 45 / 30% (`HARDWARE_SHARES`) → 20,05 ms; dzienny szereg ok. 18–22 ms z `WEEKLY_PATTERN` (pn–cz −0,4, pt 0, sob–nd +0,8); dzień 0 = poniedziałek (jak `timeline.ts` i część 10). Hol 12,5 ms. Ruch: Arena 600 sesji dziennie (11.15).

## Wspólne znaczenie kolorów
- **`blue` = bez zmiany / przed**, **`orange` = ze zmianą / po** — we wszystkich lekcjach (klocki sesji, kropki dni, linie). Hol i dawcy, którzy nigdy nie dostali zmiany: `neutral`.
- **`accent` = to, co zbudowała metoda albo na co ma paść wzrok:** zastępstwo świata bez zmiany (przedłużona linia 11.7, przeniesiony Hol 11.8, sobowtór 11.9, proste przy progu 11.10), klamra efektu, prawdziwy wynik na histogramie placebo.
- **`blueSoft` = pas niepewności świata bez zmiany** (11.2, 11.7); `orangeSoft` = klocki pozornych przesunięć w wodospadach (11.4, 11.12).
- **Przerywana `muted` = prawda z generatora**, zawsze z podpisem „tylko w symulacji”.
- **Głębokość w scenach [3D]:** płaszczyzna tylna (z = −2) = świat bez zmiany (11.2, 11.8); w 11.5 głębokość = trzecia zmienna.
- **Wyjątki opisane w legendzie:** 11.1 — pomarańczowy = ukończył zadanie (brak przed/po); 11.5 świat 3 — punkty `neutral`, zgłoszone z obwódką `accent`; 11.16 — pomarańczowy = wysokie cienie; 11.17 — pomarańczowy = build naprawdę działa (klocki jak w 2.7).

## Powiązania z innymi częściami
- **Zakładamy:** 1.10, 1.12–1.14 (korelacja, tabela, średnia ważona, efekt składu), 1.16 (rytmy); 2.4, 2.5, 2.6, **2.7** (klocki i aktualizacja przekonania — 11.17), 2.10, 2.15; 3.20; 4.12, 5.5 (skrót identyfikatora), 5.8, 5.9 (waga = 1 / szansa), 5.11, 5.12, 5.15; 6.2, 6.4, 6.5; **7.1** (pilot: przed/po i jego pułapki), 7.2, 7.3, 7.7, 7.8, 7.9, 7.12; 8.B3, **8.C0** (dane sparowane); 8.G2; 9.7 (regresja do średniej); **10.1, 10.2, 10.5, 10.8** (składniki, autokorelacja, prognoza jako świat bez zmiany, okna).
- **Zapowiadamy:** 12.1 (pseudoreplikacja — z 11.6), 12.4 (mapy przed/po), 12.8 (średni FPS — z 11.12), 12.10, 12.11 (jakość danych, braki — z 11.4 i 11.11); 13.2 (plan analizy — z 11.15), 13.3 (raportowanie — z 11.17), 13.S1 i 13.S4 (studia przypadków przed/po i różnicy w różnicach); 14.18 (A/B od początku do końca — z 11.3, 11.13, 11.15), 14.19 (efekt nowości — z 11.4, 11.10), 14.20 (efekty zróżnicowane — z 11.11 krok 6).
- **Prośby do innych części:** 9.4 bez hasła „zmienna zakłócająca” (patrz wyżej); 14.18 używa „grupy wstrzymanej”, „metryki głównej / zabezpieczającej” i „korekty pomiarem sprzed zmiany” z części 11, bez ponownego wprowadzania.

## Czego część potrzebuje z `src/stats` i `src/world`
- **Już jest (sprawdzone w kodzie):** `causal.ts` — `counterfactualGap`, `interruptedTimeSeries` (`seasonPeriod`, `hacLag`), `itsPlaceboDates`, `discontinuityInTime`, `diffInDiffFromMeans`, `diffInDiff`, `parallelTrends`, `diffInDiffPlacebo`, `syntheticFit`, `syntheticControl`, `syntheticControlPlacebo`, `directStandardization`, `compositionDecomposition`, `inverseProbabilityWeighting`, `nearestNeighborMatching`, `pairedComparison`, `cupedAdjust`, `cupedDiffMeans`, `regressionToMeanExpected`, `selectAndRemeasure`, `naiveBeforeAfterFalseAlarms`, `placeboOutcomes`, `windowSensitivity`, `doseResponse`, `rankPValue`, `eValue`, `omittedVariableBias`, `instrumentalVariableWald`; `models.ts` — `linearRegression`, `neweyWestCovariance`, `simpleRegression`, `logisticRegression`; `timeseries.ts` — `effectiveSampleSize`, `acf`; `htest-two.ts` — `welchTest`; `htest-tables.ts` — `fisherExact`; `htest-plan.ts` — liczebność i moc; `describe.ts` — `mean`, `pearson`, `variance`; `dist.ts` — `normalCdf`, `normalSf`, `normalQuantile`, `tQuantile`. `world/timeline.ts` — `generateSeries`, `WEEKLY_PATTERN`, `generateComparison`, `comparisonTruth`, `COMPARISON_EVENTS`, `generateWorstZones`, `worstZonesTruth`; `world/beforeAfter.ts` — `zoneFrameMs`; `world/defaults.ts` — `HARDWARE_SHARES`, `WEEKLY_RHYTHM`.
- **Lokalnie w `model.ts` lekcji (małe, bez zmian we wspólnych plikach):** generatory pięciu światów (11.1), tygodnia z ukrytą cechą (11.3), trzech światów diagramów (11.5), stref-dawców (11.9), szeregu ładowania (11.10), sesji z klasami i szumem kwantylowym (11.11), graczy w dwóch tygodniach (11.13), graczy z instrumentem (11.16); poprawka na autokorelację „z r” (`błąd × √((1 + r)/(1 − r))`, 11.7, 11.10, 11.14); wersja proporcjonalna `generateComparison` (11.8, pułapka 2).
- **Propozycja (opcjonalna) dla `src/world`:** stała tablica szeregu z 11.2 jako `BUILD_16_ARENA_DAILY` (używa jej pięć lekcji) i szereg ładowania Tarasu z 11.10 — ułatwią testy i zgodność liczb między lekcjami.
- **Propozycja (opcjonalna) dla `src/stats/causal.ts`:** opcja `adjust: 'lag1'` w `interruptedTimeSeries` i `diffInDiff` (poprawka z autokorelacji reszt) — dziś liczona lokalnie.

## Życzenia do silnika
Brak. Wszystko mieści się w tym, co silnik potrafi: linie i punkty do ok. 2 000 elementów (najwięcej: 2 240 kropek sesji w 11.6, 1 000 klocków w 11.17 — jak w 2.7), płyty `plane` (płaszczyzny światów w 11.2/11.8, przekrój w 11.5), nakładki tabeli (`corner`, `bottom`), predykcje z `revealAt` (11.1), suwaki wystawiane w krokach, akcje liczone porcjami. Zadanie-manipulacja 11.9 normuje wagi w `model.ts` (silnik ma niezależne suwaki). Zadanie 2 w 11.5 obchodzi brak „wielu poprawnych zbiorów” w zadaniu wyboru (opisane tam).

## Odstępstwa od planu i decyzje
- **11.7:** poza błędami Neweya–Westa lekcja pokazuje prostszą poprawkę `√((1 + r)/(1 − r))` z autokorelacji reszt — symulacja (4 000 szeregów po 56 dni, φ = 0,5) dała fałszywe alarmy: zwykły błąd 22%, Newey–West (3) 19%, poprawka z r 9%. Uczciwy wniosek lekcji: przy krótkich szeregach Newey–West poprawia mało; test fałszywej daty jest obowiązkowy.
- **11.9:** 84 dni (8 tygodni przed, 4 po), nie 56 — przy 35 dniach przed sobowtór z zaszumionych dawców był wyraźnie obciążony (−0,90 zamiast −1,0); przy 56 dniach −0,94 ± 0,13.
- **11.10:** zamiast czasu klatki (silny rytm tygodnia psuje wąskie okna dzienne) — czas ładowania Tarasu bez rytmu i z wyraźnym trendem; wersja z rytmem jest pułapką 2. Szereg godzinowy odrzucony: rytm doby robi z prostych w oknie 12–24 h obciążenie większe niż efekt.
- **11.11:** „standaryzacja” z planu → „przeliczenie na wspólny skład” (konflikt z 1.9). Dodany krok „dla kogo jest efekt” (różne efekty w klasach dają różne liczby zależnie od składu odniesienia) — bez niego cztery techniki wyglądałyby na zbędne powtórzenia.
- **11.12:** średni FPS rozkładany z udziałami **czasu gry** (wtedy FPS całości jest dokładnie średnią ważoną FPS grup — zgodnie z 12.8).
- **11.13:** sam wariant z planu (te same jednostki przed i po) uczyłby fałszywej pewności — lekcja zestawia go z losowym przydziałem + CUPED, gdzie CUPED jest w praktyce stosowany; pary przed/po pokazane jako „precyzja bez braku obciążenia”.
- **11.14:** dodana analiza wrażliwości na ukrytą cechę („siła × nierównowaga”) — zapowiedziana w 11.3 i 11.4. Dawka–efekt na osobnym przypadku (build 1.7 w Tarasie, wdrożenie stopniowe), bo build 1.6 wszedł wymuszoną aktualizacją — to też lekcja (sprawdzian niedostępny → argument za 11.15).
- **11.16:** jeden przykład łączy eksperyment naturalny i instrument (błąd konfiguracji przydzielił domyślne cienie według parzystości identyfikatora).
- **11.17:** „skala pewności” to umowa kompendium (trzy szczeble z kryteriami), nie norma statystyczna — tak podpisana w lekcji. Łączenie dowodów rachunkiem klocków z 2.7 (bez wprowadzania ilorazu wiarygodności jako hasła).
- **Wymagania w `registry.ts` — propozycje:** 11.16 `req: ['11.3', '11.5']` (dziś brak); 11.12 `req: ['1.14', '11.11']` (krok 6 korzysta z przeliczenia na wspólny skład); 11.13 `req: ['8.C0', '11.3']`; 11.10 bez zmian (11.7).
- **Wznowienie po awarii:** specyfikacje 11.1–11.6 istniały i były kompletne — zostawione bez zmian; 11.7–11.17 i ten przegląd napisane w tym przebiegu. Liczby nowych specyfikacji przeliczone w numpy/scipy (skrypty poza projektem).
- **Kod C#:** nie występuje w żadnej specyfikacji części 11 (zgodnie ze zmianą zakresu).
