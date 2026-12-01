# Część 8 A–B — Katalog testów: jedna próba i dwie niezależne grupy. Przegląd specyfikacji

Dwadzieścia dwie karty-lekcje: tabela A (`8.A1.md` … `8.A8.md`) i tabela B (`8.B1.md` … `8.B14.md`). Wszystkie sceny płaskie — żadna linijka planu dla 8.A–B nie ma `[3D]`. Ściągi zawierają kod w Pythonie i SQL (BigQuery); C# usunięty z zakresu na prośbę użytkownika (w specyfikacjach 8.A–B nie występuje).

## Stała budowa karty (wspólna dla A i B)
Plan, część 8: **pytanie → dane wejściowe → miara testowa słownie → świat „bez efektu” → algorytm krok po kroku → założenia → pułapki → wielkość efektu → odpowiednik symulacyjny (permutacja / bootstrap) → kod.**
- Na scenie stoi nakładka **„karta testu”** (`TableOverlay`, placement `corner`, dwie kolumny „pole karty / u nas”), której wiersze wypełniają się w kolejnych krokach: pytanie, dane, miara, świat bez efektu, wartość p, założenia, wielkość efektu, odpowiednik symulacyjny. Układ wprowadza 8.A1; każda karta używa tego samego (8.B14 ma w polu „wynik” trzy kolumny: F / Levene / Brown–Forsythe). Gdy lekcja potrzebuje drugiej tabeli (8.B7 — tabela 2 × 2), stoi ona w `corner-left`.
- Kroki idą w kolejności karty; pierwszy krok zawsze „Pytanie i dane wejściowe”, ostatni „Odpowiedź” na pytanie lekcji.
- **Trzy zadania stałe** w każdej karcie, oznaczone w specyfikacji „(stałe 1/2/3)”: (1) liczbowe — policz miarę ręcznie na małym zbiorze; (2) znajdź błąd w zastosowaniu (notatka analityka z 4 zdaniami, 2 błędne); (3) manipulacja — złam założenie i zobacz skutek (suwak z 4–5 ustawieniami, warunek „najmniejsze ustawienie, przy którym…”, odsetek z akcji na wspólnych liczbach losowych albo wyliczony dokładnie). Lekcje R i P dokładają zadania ponad te trzy (predykcja na scenie, dobierz metodę, kolejność, wybór).

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji (nagłówek) | Co dokłada |
|---|---|---|---|
| 8.A1 Test z | P | Hol zwolnił czy to przypadek dziewięciu sesji? | układ karty, wartość odniesienia, rozkład zerowy, test z; `(średnia − norma) / (σ / √n)` |
| 8.A2 Test t (jedna próba) | R | Te same liczby, inna wartość p — dlaczego? | rozrzut z próby → rozkład t; test t (hasło ogólne) |
| 8.A3 Test znaków | P | Czy mediana ładowania przekroczyła 3 s? | „powyżej/poniżej” jako dwumian ½; test mediany odporny na ogon |
| 8.A4 Wilcoxon (rangowanych znaków) | P | Wielkość odchyleń bez ulegania jednej sesji | ranga ze znakiem, pseudomediana, symetria |
| 8.A5 Dwumianowy dokładny | R | 2 przycięcia na 25 wejść — wystarczy? | test dokładny, reguła „słupki nie wyższe”, rzeczywisty poziom testu dyskretnego |
| 8.A6 z dla odsetka | P | Kiedy słupki zastąpić dzwonem? | błąd standardowy z wartości odniesienia; reguła 10 / 10 |
| 8.A7 Tempo Poissona | P | 20 błędów w 40 h — więcej niż zwykle? | test liczby zdarzeń w czasie; nadmierna zmienność w praktyce |
| 8.A8 Chi-kwadrat dla wariancji | D | Czy Hol stał się mniej równy? | rozrzut kontra norma; wrażliwość na kształt |
| 8.B1 Permutacyjny (dwie grupy) | R | Dowolna miara: większa niż z tasowania? | rozkład permutacyjny, dokładne wyliczenie podziałów, wybór miary |
| 8.B2 Bootstrapowy (dwie grupy) | R | Ile wynosi zmiana i jak pewna? | bootstrap dwóch prób, bootstrap z przesunięciem |
| 8.B3 t Welcha | R | Sygnał przez szum: czy średnia się zmieniła? | test t dla dwóch grup, stopnie swobody Welcha |
| 8.B4 t Studenta | P | Dwa testy t, dwa wnioski | wariancja łączna; dlaczego domyślnie Welch |
| 8.B5 Mann–Whitney | R | Czy ładowania po zmianie są zwykle krótsze? | statystyka U, szansa przewagi; „to nie test median” |
| 8.B6 Brunner–Munzel | D | Zwykle większe — przy różnym rozrzucie? | szansa przewagi z szumem liczonym osobno w grupach |
| 8.B7 Mediana Mooda | D | Czy mediana ładowania naprawdę spadła? | wspólna mediana, tabela powyżej/poniżej, hipergeometryczny; odporny na rozrzut, słaby |
| 8.B8 Kołmogorow–Smirnow (2 próby) | R | Średnia ta sama — czy rozkłady też? | największy odstęp schodków jako test; ile sesji trzeba; klatki ≠ sesje |
| 8.B9 Dla percentyli | R | Mediana stoi, a p95 skoczyło? | różnica percentyli: bootstrap + tasowanie; p99 wymaga dużo sesji; regresja kwantylowa (nazwa) |
| 8.B10 Dwa odsetki | R | 14% → 12% awarii — poprawa czy los? | wspólny odsetek; nakładające się przedziały; gracze i skład sprzętu |
| 8.B11 Chi-kwadrat 2×2 | R | Te same awarie w tabeli | liczebność oczekiwana, χ² = z², poprawka Yatesa, warunek „oczekiwane ≥ 5” |
| 8.B12 Fisher dokładny | R | 1 awaria na 10 kontra 6 na 10 | wszystkie tabele o tych sumach = tasowanie policzone dokładnie; ostrożność testu |
| 8.B13 Iloraz temp Poissona | P | 24 błędy przed, 15 po — więcej czy mniej? | iloraz temp; warunkowy test dwumianowy przy różnym czasie obserwacji |
| 8.B14 F, Levene, Brown–Forsythe | P | Średnia ta sama — sesje mniej równe? | stabilność jako osobna metryka; F wymaga dzwonu; środek = mediana |

Nić przewodnia:
- **A** idzie od „szkolnego” testu z (rozrzut znany) przez t (rozrzut z próby) do testów bez założenia o kształcie (znaków, Wilcoxona), potem z danych ciągłych do zliczeń (dwumianowy → z dla odsetka → Poisson) i do rozrzutu (chi-kwadrat dla wariancji). Każda karta A ma „wartość odniesienia” z normy, specyfikacji lub historii.
- **B** zaczyna od dwóch uniwersalnych algorytmów symulacyjnych (permutacja 8.B1, bootstrap 8.B2), które potem są „odpowiednikiem symulacyjnym” każdej następnej karty. Dalej położenie (Welch → Student; Mann–Whitney → Brunner–Munzel; Mood), cały rozkład (KS) i ogon (percentyle), potem odsetki (dwa odsetki → ta sama rzecz jako tabela χ² → dokładnie Fisherem), tempa (Poisson) i rozrzut (F / Levene / Brown–Forsythe).
- **Powtarzający się motyw B:** „trzy liczby, trzy pytania” — ta sama para grup daje różne p dla średniej, „zwykle większe”, mediany, rozkładu, p95, rozrzutu. Lekcje pokazują w kroku 1 testy z poprzednich kart jako szare odczyty („inne pytanie”), a 7.14 / zadania „dobierz metodę” uczą tłumaczyć pytanie na miarę.
- **Trudność:** karty A i 8.B1–8.B4 liczą wzorem lub tasowaniem na kilkunastu liczbach; 8.B5–8.B9 dokładają rangi, schodki i percentyle; 8.B10–8.B13 przenoszą to samo na zliczenia; 8.B14 łączy rozrzut (1.4) z testem t (8.B4). Dodatki (8.A8, 8.B6, 8.B7) są krótkie i każdy domyka jedną pułapkę sąsiedniej karty rdzenia.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| wartość odniesienia, rozkład zerowy, test z | reference value, null distribution, z-test | 8.A1 |
| test t (hasło ogólne; 8.B3, 8.B4, 8.C1 dopisują wersje) | t-test | 8.A2 |
| test znaków | sign test | 8.A3 |
| test Wilcoxona rangowanych znaków, ranga ze znakiem, pseudomediana | Wilcoxon signed-rank test, signed rank, pseudomedian | 8.A4 |
| test dwumianowy, test dokładny | binomial test, exact test | 8.A5 |
| test z dla odsetka | one-proportion z-test | 8.A6 |
| test tempa Poissona | Poisson rate test | 8.A7 |
| test chi-kwadrat dla wariancji | chi-squared test for variance | 8.A8 |
| rozkład permutacyjny | permutation distribution | 8.B1 |
| bootstrap dwóch prób, bootstrap z przesunięciem | two-sample bootstrap, null-shifted bootstrap | 8.B2 |
| test t Welcha, stopnie swobody Welcha | Welch's t-test, Welch–Satterthwaite df | 8.B3 |
| test t Studenta, wariancja łączna | Student's t-test, pooled variance | 8.B4 |
| test Manna–Whitneya, statystyka U | Mann–Whitney U test, U statistic | 8.B5 |
| test Brunnera–Munzela | Brunner–Munzel test | 8.B6 |
| test mediany Mooda, wspólna mediana | Mood's median test, grand median | 8.B7 |
| test Kołmogorowa–Smirnowa dla dwóch prób | two-sample Kolmogorov–Smirnov test | 8.B8 |
| test dla percentyli, regresja kwantylowa (nazwa; treść 9.10) | quantile difference test, quantile regression | 8.B9 |
| test dwóch odsetków, wspólny odsetek | two-proportion z-test, pooled proportion | 8.B10 |
| test chi-kwadrat dla tabeli 2×2, liczebność oczekiwana*, poprawka Yatesa | chi-squared test for a 2×2 table, expected count, Yates's correction | 8.B11 |
| test dokładny Fishera | Fisher's exact test | 8.B12 |
| iloraz temp, test ilorazu temp Poissona | (incidence) rate ratio, Poisson rate ratio test | 8.B13 |
| test F dla dwóch wariancji, test Levene’a, test Browna–Forsythe’a | F-test for variances, Levene's test, Brown–Forsythe test | 8.B14 |

\* „Liczebność oczekiwana” może już być hasłem w 4.19 / 5.5 / 5.23 (tam używana jako „oczekiwane” w statystyce chi-kwadrat i kontroli samplera). Jeśli któraś z tych lekcji ma hasło w słowniku, 8.B11 tylko go używa — do sprawdzenia przy budowie (uwaga w 8.B11).

**Terminy używane, a wprowadzane gdzie indziej (najważniejsze):** dystrybuanta empiryczna (1.8), tabela krzyżowa, liczby brzegowe, tempo, czas obserwacji, punkt procentowy (1.12), paradoks Simpsona / efekt składu (1.14), rangi (1.11), wariancja, odchylenie, IQR, wartość bezwzględna (1.4), stopnie swobody (1.5), rozkład dwumianowy (3.2), hipergeometryczny (3.4), Poissona i nadmierna zmienność (3.5), rozkłady t, chi-kwadrat, F (3.16), poprawka na ciągłość (3.19), statystyka chi-kwadrat (4.19), statystyka Kołmogorowa–Smirnowa (5.23), błąd standardowy (6.2), przedział Wilsona i błąd standardowy różnicy (6.6), przedział z pozycji (6.7), bootstrap i przedział percentylowy (6.8), bootstrap grupowy (6.9), test permutacyjny, hipoteza zerowa, wartość p, wymienialność, test jedno-/dwustronny (7.1), miara testowa, moc (7.3), wielkość efektu, d Cohena, szansa przewagi, ryzyko względne, iloraz szans (7.5), rzeczywisty odsetek fałszywych alarmów (7.11), test (nie)parametryczny (7.14).

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| Hol, średni sprzęt, norma 12,5 ms, rozrzut sesji 1,5 ms; 9 sesji po poprawce (średnia 13,5, odch. 1,5) | 8.A1, 8.A2 (te same 9 sesji), 8.A4 (10 sesji), 8.A8 (norma odch. 1,5), 8.B6 (60 + 20 sesji), 8.B14 (10 + 10) | `BASE_FRAME_MS` 12,5 |
| Taras, mocny sprzęt, czasy ładowania (log-normalne, mediana ok. 3–4 s, odch. log 0,4) | 8.A3 (norma 3,0 s), 8.B5 i 8.B7 (te same 12 + 12 sesji) | `DEFAULT_TELEMETRY.loadMedianSec`, `loadSigma` |
| Tunel, przycięcia 30% (2.1) | 8.A5, 8.A6 | — |
| Tunel, sesje testowe nowej fizyki: 1 / 10 kontra 6 / 10 awarii | 8.B11 (zadanie 3), 8.B12 | — |
| Błędy klienta, norma 0,3 na godzinę gry | 8.A7, 8.B13 (przed: 24 / 80 h) | — |
| Arena, build 1.5 (dane pilota 7.1, 40 + 40 sesji) | 8.B2, 8.B3, 8.B4 (wariant 40 + 25) | `generateBeforeAfter`, `DEFAULT_BEFORE_AFTER` |
| Arena, build 1.4 / 1.5, 20 + 20 pomiarów z 1.8 | 8.B8 | stałe z 1.8 |
| Arena, mieszanka sprzętu z 6.7 (25 / 45 / 30%; 25 / 20 / 16 ms; szum 2 ms) | 8.B9 (200 + 200, build 1.7 +2,5 ms na słabym sprzęcie) | mieszanka z 6.7 |
| Arena, średni sprzęt, awarie 14% (`CRASH_CHANCE`) — 420 / 3 000 kontra 360 / 3 000 | 8.B10, 8.B11 | `CRASH_CHANCE`, `HARDWARE` |
| Warsztat, 8 + 8 sesji wczesnego dostępu | 8.B1 | — |

Każda karta B pokazuje w kroku 1 lub w odczytach wynik testów z sąsiednich kart na tych samych danych (np. 8.B7: Mood 0,22 / permutacja median 0,066 / Mann–Whitney 0,046; 8.B8: Welch 1,00 / Mann–Whitney 0,10 / KS 0,23–0,34; 8.B10 ↔ 8.B11: z = 2,30 ↔ χ² = 5,31).

## Wspólne znaczenie kolorów
- **Tabela B:** niebieski = przed (albo pierwszy build / grupa odniesienia), pomarańczowy = po — jak pilot 7.1. W 8.B8 „przed” = build 1.4, „po” = build 1.5 (legenda).
- **Tabela A:** niebieski = sesje próby; pomarańczowy = wyróżnione zdarzenie lub strona „powyżej normy” (8.A3: powyżej = pomarańczowy; 8.A5: przycięcie = pomarańczowy, jak 2.1). Każda lekcja ma legendę.
- `accent` = wynik z danych, ogony rozkładu zerowego, przedział wielkości efektu. `blueSoft` = świat bez efektu (rozkład zerowy, tasowania). `ink` = wartość odniesienia, środek, oczekiwane. Histogramy bootstrapu (wyniki z prób) pomarańczowe — jak 8.B2 i część 6.
- **Metoda odradzana w danej sytuacji** (Student w 8.B3/8.B4, Mann–Whitney w 8.B6, F w pułapkach 8.B14) — szary `neutral`; testy z sąsiednich kart pokazane dla porównania („inne pytanie”) — też szare.
- Zdarzenia na taśmie czasu w 8.B13 — `ink` (ciemne kropki), żeby nie mylić „błąd” z „po”.

## Powiązania z innymi częściami
- **Zakładamy:** opis (1.2 percentyle z interpolacją, 1.4 rozrzut, 1.8 schodki, 1.11 rangi, 1.12 tabela i tempo, 1.14 Simpson); rozkłady (3.2, 3.4, 3.5, 3.12, 3.16, 3.19); generator i testy generatora (4.19 — statystyka chi-kwadrat); próbkowanie (5.23 — statystyka KS, 5.x efekt projektu); estymację (6.2, 6.6, 6.7, 6.8, 6.9, 6.13); całą logikę testowania z części 7 (7.1 tasowanie, 7.2 p, 7.3 moc, 7.4 strona, 7.5 wielkość efektu, 7.6 test ↔ przedział, 7.9 ogród ścieżek, 7.11 założenia, 7.12 brak dowodu ≠ dowód braku, 7.14 drzewo wyboru — każda karta jest liściem tego drzewa).
- **Zapowiadamy:** 8.C (pary — 8.A3/8.A4/8.A2 wracają jako testy na różnicach; McNemar jako odpowiednik 8.B12 dla tych samych sesji); 8.D (więcej grup — Levene dla wielu grup, analiza wariancji Welcha, χ² dla dowolnej tabeli z V Craméra); 8.E (KS dla jednej próby, Anderson–Darling, chi-kwadrat zgodności); 9.10 (regresja kwantylowa), 9.x (regresja Poissona / ujemna dwumianowa — lekarstwo na nadmierną zmienność z 8.B13); 11.x (wyrównywanie składu — pułapka 3 w 8.B10).
- **Uwaga dla architekta części 9:** 8.B9 wprowadza hasło „regresja kwantylowa” jednym zdaniem (bo jest wcześniej w kolejności czytania); 9.10 jest właścicielem treści i dopisuje się do hasła.

## Czego część potrzebuje z `src/stats` i `src/world`
- **Już jest (sprawdzone w kodzie):** describe.ts — `mean`, `median`, `percentile`, `variance`, `sd`, `iqr`, `ranks`, `ecdf`, `ecdfAtSorted`, `crossTable`; dist.ts — `normalSf`, `normalQuantile`, `tSf`, `tQuantile`, `chi2Sf`, `chi2Quantile`, `fSf`, `fCdf`, `fQuantile`, `binomialPmf/Cdf/Sf`, `poissonPmf/Cdf/Sf`, `hypergeometricDist`, `logNormalDist`, `sampleBinomial`, `samplePoisson`, `sampleBeta`, `sampleStandardGamma`; prob.ts — `choose`, `binomialAtLeast`; special.ts — `logChoose`; estimate.ts — `proportionCI`, `standardErrorDiffProportions`, `diffProportionsCI`, `diffMeansCI`, `rateCI`, `quantileCI`, `medianCI`, `bootstrap`, `bootstrapInterval`, `clusterBootstrap`, `resample`; permutation.ts — `permutationTest`, `exactPermutationTest`, `countPartitions`, `pValueFromCount`, `tieTolerance`, `drawSplit`; sampling.ts — `ksTwoSample`, `designEffect`; generators.ts — `chiSquareCounts`; świat — `BASE_FRAME_MS`, `HARDWARE`, `CRASH_CHANCE`, `DEFAULT_TELEMETRY`, `generateBeforeAfter`, `DEFAULT_BEFORE_AFTER`, `addStutterSessions`, `drawSessionFrames`, `drawPlayerWorld`.
- **Do napisania — nowy moduł `src/stats/htest.ts`** (każda funkcja z testem względem scipy w `tests/fixtures/`): `zTestOneSample`, `tTestOneSample`, `signTest`, `wilcoxonSignedRank` (+ `signedRankNullDistribution`, `hodgesLehmannOneSample`), `binomialTest` (dwustronnie „minlike” i „double”, `actualAlpha`), `zTestProportion` (+ `actualAlphaZProportion`), `poissonRateTest`, `chiSquareVarianceTest`; `welchTTest` (+ `welchDf`, `cohensD`), `studentTTest`, `mannWhitneyU` (+ `mannWhitneyNullCounts`, `hodgesLehmannShift`), `brunnerMunzel`, `moodMedianTest`, `ksTwoSampleTest` (dokładny rozkład dla dwóch prób + `ksTwoSampleCritical`), `quantileDiffTest`, `twoProportionZTest`, `chiSquare2x2`, `fisherExact2x2`, `actualAlpha2x2` (wspólne dla 8.B11/8.B12), `newcombeDiffCI`, `poissonRateRatioTest`, `fTestVariances`, `leveneTest` (center 'mean' | 'median'). W estimate.ts: `twoSampleBootstrap`, `nullShiftedBootstrapP` (8.B2), `'exact'` (Clopper–Pearson) w `proportionCI`, jeśli brak.
- **Do dopisania w świecie:** opcja efektu zależnego od klasy sprzętu w `generateBeforeAfter` (`buildEffectByHardware`, 8.B9) albo równoważny pomocnik; w `permutation.ts` statystyki „mediana”, „p95/p90”, „D Kołmogorowa–Smirnowa” w `groupStatistic` (8.B1, 8.B8, 8.B9).
- Wspólna zasada liczbowa: dwustronne p testów dyskretnych regułą „wyniki nie bardziej prawdopodobne niż zaobserwowany” z tolerancją względną 1e-7 (jak scipy) — 8.A5, 8.A7, 8.B7, 8.B12, 8.B13.

## Życzenia do silnika
Brak. Wszystkie karty mieszczą się w tym, co silnik potrafi: klocki, osie, histogramy, linie (schodki, krzywe), nakładki tabel w `corner` / `corner-left`, suwaki w krokach, predykcje z wynikiem odłożonym, akcje „N światów”. Najcięższe obliczeniowo akcje (8.B9: 1 000 światów × 400 bootstrapów; 8.B14: 2 000 światów × 3 testy) liczyć porcjami poza klatką, jak w 8.B2.

## Odstępstwa od planu i decyzje
- **8.B7:** plan mówi „tabela powyżej/poniżej wspólnej mediany”; p liczymy dokładnie z rozkładu hipergeometrycznego (to rachunek Fishera), nie krzywą chi-kwadrat jak domyślnie scipy — chi-kwadrat dla tabeli przychodzi dopiero w 8.B11. Lekcja mówi wprost, że wynik na danych 8.B5 to „nie wiadomo” (p = 0,22).
- **8.B8:** dane z 1.8 traktujemy jako 20 sesji na build (jeden pomiar na sesję); bez tego test byłby niepoprawny (pułapka 3 karty).
- **8.B9:** regresja kwantylowa jest „alternatywą” z linijki planu — jeden krok idei (model z jedną cechą tak/nie odtwarza p95 grup), bez funkcji straty; treść w 9.10. Pułapka „skład sprzętu” odrzucona, bo dla tej mieszanki przesuwa p95 tylko o 0,45 ms (słaby pokaz) — skład zostaje w założeniu (c) i w 8.B10.
- **8.B12:** dodana wzmianka o teście Boschloo (spoza planu) — tylko w pułapce 1 i ściądze, bez hasła słownika; uzasadnienie: bez niej pułapka „Fisher jest ostrożny” nie ma praktycznego wyjścia.
- **8.B14:** „stabilność czasu klatki” rozumiemy jako rozrzut czasu klatki **między sesjami** (jedna wartość na sesję), a nie drgania klatka po klatce w jednej sesji — klatki jednej sesji nie są niezależne, a test rozrzutu na nich byłby błędny (to temat części 10).
- **8.B11:** fakt, że przy małych liczebnościach chi-kwadrat bez poprawki dotrzymuje 5% „średnio” (rzeczywisty odsetek 3,7–5,3%), a myli się dla konkretnych tabel — opisany zgodnie z wyliczeniem dokładnym, zamiast popularnego (nieścisłego) „chi-kwadrat alarmuje za często przy małych liczbach”.
- **Wznowienie po awarii:** specyfikacje 8.A1–8.A8 i 8.B1–8.B6 z poprzedniego przebiegu były kompletne i zostały bez zmian; 8.B7–8.B14 i ten przegląd napisane teraz. Ujednolicono położenie karty testu (`corner`) we wszystkich kartach.
