# Część 14 — Uzupełnienia analityka: przegląd

Dopisana do planu 2026-11-18 na prośbę użytkownika. 25 lekcji w ośmiu blokach. Każdy blok odpowiada na jedno pytanie z codziennej pracy analityka telemetrii, którego wcześniejsze części nie domykały. Część czyta się po częściach 1–13: prawie każda lekcja wraca do narzędzia z wcześniejszej części i stosuje je do nowego problemu. Kolejność w obrębie bloku jest kolejnością czytania. Bloki można czytać w dowolnej kolejności, z dwoma wyjątkami: blok „Eksperymenty” (14.18–14.21) zakłada 14.9 (ściąganie do średniej), a „Metaanaliza” (14.25) zakłada 14.9, 14.18 i 14.20.

## Kolejność i nić przewodnia

| id | tytuł | poziom | scena | co dokłada |
|---|---|---|---|---|
| 14.1 | Segmentacja: klastrowanie k-średnich | R | 3D | gracze jako punkty w przestrzeni cech; k-średnich krok po kroku; łokieć i sylwetka; skala cech zmienia wynik |
| 14.2 | Redukcja wymiaru: składowe główne (PCA) | P | 3D | obrót chmury do osi największego rozrzutu; udział składowej; ładunki |
| 14.3 | Czy segmenty są prawdziwe | P | płaska | stabilność skupisk (bootstrap, skorygowany indeks Randa); skupiska z jednego garbu; segment wyznaczony po wyniku |
| 14.4 | Dlaczego brakuje danych | R | płaska | trzy mechanizmy braków; co robi analiza pełnych wierszy w każdym |
| 14.5 | Uzupełnianie braków | P | płaska | średnia, model, wielokrotne uzupełnianie (reguły Rubina), wagi; analiza wrażliwości |
| 14.6 | Metryki z mnóstwem zer i długim ogonem | R | płaska | średnia = odsetek płacących × średnia na płacącego; wieloryb; model dwuczęściowy |
| 14.7 | Analiza kohort | R | płaska | tabela kohort; wiersze, kolumny, przekątne; efekt kohorty kontra kalendarza |
| 14.8 | Wartość gracza w czasie (LTV) | P | płaska | krzywa retencji, przedłużenie poza dane, niepewność rosnąca z horyzontem |
| 14.9 | Ranking małych grup i ściąganie do średniej | R | płaska | wykres lejkowy; empiryczny Bayes; waga rosnąca z liczbą danych |
| 14.10 | Efekty sieciowe w grze wieloosobowej | P | 3D | interferencja; efekt bezpośredni i przelewający się; losowanie całych grup |
| 14.11 | Przewidywanie odejścia gracza | R | płaska | szansa → próg → decyzja; tabela pomyłek; koszt pomyłek |
| 14.12 | Krzywa ROC i AUC | R | płaska | wszystkie progi naraz; AUC jako szansa przewagi; krzywa precyzja–czułość przy rzadkich zdarzeniach |
| 14.13 | Kalibracja | P | płaska | czy „70%” znaczy 70%; wynik Briera; skalowanie Platta |
| 14.14 | Regularyzacja | P | płaska | kara grzbietowa i lasso; ścieżka współczynników; wybór kary walidacją krzyżową |
| 14.15 | Drzewa decyzyjne i lasy | P | płaska | podziały tak/nie (Gini); las uśrednia drzewa; ważność cech i jej pułapki |
| 14.16 | Przeciek danych i uczciwa ocena modelu | R | płaska | cechy z przyszłości; podział po graczach i po czasie; zbiór testowy raz |
| 14.17 | Najgorsze przypadki: wartości skrajne | P | płaska | przekroczenia progu, rozkład uogólniony Pareto; poziom zwrotu poza zakresem danych |
| 14.18 | Eksperyment A/B od początku do końca | R | płaska | cały test jako ciąg decyzji z części 5, 7 i 11; karta testu |
| 14.19 | Efekt nowości i skutki długoterminowe | P | płaska | efekt w funkcji dnia ekspozycji; efekt trwały; półokres nowości |
| 14.20 | Komu zmiana pomogła: efekty zróżnicowane | P | płaska | efekt w segmencie; interakcja jako różnica efektów; przekroje po fakcie, klątwa zwycięzcy; ściąganie efektów |
| 14.21 | Bandyci: adaptacyjny przydział | D | płaska | losowanie Thompsona; strata z eksploracji; cena we wnioskowaniu |
| 14.22 | Prognozowanie metryk | R | płaska | trend × rytm z sum tygodniowych; mnożnik dnia tygodnia; pas sumy kontra suma pasów |
| 14.23 | Ocena prognoz na historii | R | płaska | kroczące okno; MAE, MAPE i jego pułapka; porównanie z naiwną; test Diebolda–Mariano; pokrycie pasa |
| 14.24 | Planowanie obciążenia serwerów | P | płaska | wykorzystanie; ściana przy 100%; kalkulator Erlanga; tempo projektowe z percentyla |
| 14.25 | Metaanaliza: łączenie wielu testów i buildów | P | płaska | średnia ważona odwrotnością wariancji; Q i I²; efekty losowe i przedział dla następnego testu; szuflada |

**Bloki i ich nić:**
- **Segmentacja (14.1–14.3):** jak znaleźć grupy (14.1), jak opisać wiele cech mniejszą liczbą liczb (14.2), jak sprawdzić, że grupy nie są artefaktem (14.3).
- **Braki danych (14.4–14.5):** najpierw diagnoza mechanizmu braków (14.4), potem leczenie i uczciwa niepewność (14.5).
- **Metryki z zerami i kohorty (14.6–14.8):** metryka pieniężna z ogonem (14.6), czas w kohortach (14.7), połączenie obu w wartość gracza (14.8).
- **Ranking małych grup (14.9):** ściąganie do średniej. Narzędzie wraca w 14.20 (efekty segmentów) i 14.25 (wagi efektów losowych).
- **Efekty sieciowe (14.10):** gdy jednostką losowania nie może być gracz. Wraca w 14.18 (wybór jednostki).
- **Modele predykcyjne (14.11–14.16):** od decyzji z progiem (14.11) przez ocenę rankingu (14.12) i szans (14.13), regularyzację (14.14) i drzewa (14.15) do uczciwej oceny bez przecieku (14.16). Ten sam świat: odejście gracza z `DEFAULT_CHURN_MODEL`, w którym teleporty są „cechą-wabikiem”.
- **Wartości skrajne (14.17):** ogon czasu klatki poza zakresem danych.
- **Eksperymenty (14.18–14.21):** pełny test (14.18), czas ekspozycji (14.19), segmenty (14.20), przydział adaptacyjny (14.21). Ten sam świat: eksperyment w `drawPlayerPopulation` z efektem trwałym, nowością, mnożnikami sprzętu i stażu.
- **Prognozowanie (14.22–14.24):** zbudowanie prognozy (14.22), jej ocena (14.23), użycie w decyzji o pojemności (14.24). Ten sam świat: `drawServerLoad`.
- **Metaanaliza (14.25):** łączenie wielu testów. Zamyka blok eksperymentów i wraca do klątwy zwycięzcy w postaci szuflady.

Trudność rośnie w blokach od rdzenia do pogłębień. Lekcje dodatkowe: tylko 14.21.

## Który termin wprowadza która lekcja

| lekcja | wprowadza |
|---|---|
| 14.1 | cecha; odległość euklidesowa; skupisko; k-średnich; suma kwadratów wewnątrz skupisk; łokieć; sylwetka |
| 14.2 | składowa główna; analiza składowych głównych (PCA); osypisko; ładunek |
| 14.3 | skorygowany indeks Randa; stabilność skupisk; segment wyznaczony po wyniku |
| 14.4 | analiza pełnych wierszy; braki zupełnie losowe (MCAR); braki zależne od widocznych danych (MAR); braki zależne od brakującej wartości (MNAR); mechanizm braków |
| 14.5 | uzupełnianie braków; wielokrotne uzupełnianie; reguły Rubina; waga odwrotności szansy obserwacji; analiza wrażliwości na braki |
| 14.6 | metryka z mnóstwem zer; odsetek płacących; średnia na płacącego (ARPPU); model dwuczęściowy; wieloryb |
| 14.7 | tabela kohort; efekt kohorty; efekt kalendarza; przekątna tabeli kohort |
| 14.8 | wartość gracza w czasie (LTV); krzywa retencji; ekstrapolacja |
| 14.9 | wykres lejkowy; ściąganie do średniej; empiryczny Bayes |
| 14.10 | interferencja; efekt bezpośredni; efekt przelewający się; losowanie całych grup |
| 14.11 | odejście gracza; próg decyzyjny; tabela pomyłek; precyzja; trafność; koszt pomyłki |
| 14.12 | krzywa ROC; AUC; krzywa precyzja–czułość; średnia precyzja |
| 14.13 | kalibracja; wykres kalibracji; model zbyt pewny; wynik Briera; skalowanie Platta |
| 14.14 | regularyzacja; lasso; kara grzbietowa; ścieżka współczynników |
| 14.15 | drzewo decyzyjne; nieczystość Giniego; liść; las losowy; ważność cechy; ważność permutacyjna |
| 14.16 | przeciek danych; cecha z przyszłości; podział po graczach; podział po czasie; dane walidacyjne |
| 14.17 | przekroczenie progu; rozkład uogólniony Pareto; poziom zwrotu; maksimum z bloku |
| 14.18 | eksperyment A/B; karta testu |
| 14.19 | dzień ekspozycji; efekt trwały; półokres nowości |
| 14.20 | efekt w segmencie (CATE); efekt zróżnicowany; przekrój po fakcie; klątwa zwycięzcy |
| 14.21 | bandyta; losowanie Thompsona; strata z eksploracji |
| 14.22 | mnożnik dnia tygodnia; prognoza hierarchiczna |
| 14.23 | ocena kroczącym oknem; średni błąd bezwzględny (MAE); średni błąd procentowy (MAPE); błąd względem prognozy naiwnej (MASE); test Diebolda–Mariano; pokrycie pasa |
| 14.24 | wykorzystanie serwera; kolejka M/M/c; szansa czekania (Erlang C); tempo projektowe |
| 14.25 | metaanaliza; wykres lasu; średnia ważona odwrotnością wariancji; model efektu stałego; model efektów losowych; Q Cochrana; I²; efekt szuflady |

Pilnowane granice znaczeń:
- „Lejek konwersji” (12.10) to nie „wykres lejkowy” (14.9).
- „Rozrzut prawdziwych efektów” (14.9) to ta sama wielkość co τ w 14.20 i 14.25. W 14.25 dostaje symbol i nazwę modelu.
- „Q” i „I²” wprowadza dopiero 14.25. Lekcja 14.20 celowo ich nie pokazuje, choć `segmentEffects` je zwraca.
- „Pas prognozy”, „horyzont” i „prognoza naiwna sezonowa” należą do 10.5. Lekcje 14.22–14.23 ich tylko używają.
- „Serwer” w 14.22 to serwer gry (sesje), w 14.24 — serwer wejścia (kolejka). W 14.24 zawsze pisz pełną nazwę.

## Wspólne dane i znaczenie kolorów

- **Świat graczy:** `src/world/players.ts` — `drawPlayerPopulation` (cechy i ukryte typy dla 14.1–14.3; płatności dla 14.6; aktywność i kohorty ze złą kohortą w dniach 21–27 i awarią w dniu 35 dla 14.7–14.8; odejścia dla 14.11–14.16; eksperyment z solą 1418 od dnia 42 dla 14.18–14.20), `drawMultiplayerMatches` (14.10), `drawServerLoad` (14.22, 14.24), `drawTestArchive` (14.25). Sprzęt w całej Stacji: 25% słaby, 45% średni, 30% mocny.
- **Inne światy:** braki danych z `sessionLog.ts` i `missing.ts` (14.4–14.5); czasy klatek z `telemetry.ts` (14.17); godzinowe sesje z `timeline.ts` (`generateHourlySessions`, 14.23).
- **Liczby w krokach** są w każdej specyfikacji stałe (tabele policzone i sprawdzone), a świat zasila sceny, piaskownice i pokazy pułapek. Kotwice zależne od ziarna specyfikacje podają z tolerancją.
- **Kolory w części:**
  - eksperymenty: A (kontrola) **niebieski**, B (zmiana) **pomarańczowy**;
  - wyniki surowe **niebieskie**, ściągnięte, połączone lub wyróżnione **pomarańczowe** (14.9, 14.20, 14.25);
  - predykcja: zostali **niebiescy**, odeszli **pomarańczowi** (14.11–14.16);
  - prognozy: to, co się zdarzyło, **niebieskie**, prognoza **pomarańczowa**, pas `orangeSoft`, prognoza porównawcza / naiwna `neutral` (14.22–14.23);
  - kolejka: czekający dłużej niż próg **pomarańczowi** (14.24);
  - prawda, gdy lekcja ją pokazuje, zawsze `accent`.

## Powiązania z innymi częściami

- **Zakładamy:**
  - 1.9 / 1.13 (standaryzacja, średnia ważona); 2.7 (wartość predykcyjna → precyzja w 14.11);
  - 3.6 / 3.10 / 3.12 / 3.13 / 3.15 (Poisson, wykładniczy, logarytmiczno-normalny, Pareto, beta);
  - 5.5 / 5.23 (skrót, niezgodność proporcji próby); 6.2 / 6.6 / 6.8 / 6.12 / 6.14 (błąd, przedziały, bootstrap, przekonanie wstępne, przedział predykcji);
  - 7.5 / 7.6 / 7.7 / 7.8 / 7.10 / 7.12 / 7.13 (wielkość efektu, moc, wiele porównań, podglądanie, „nie gorzej niż”, alternatywy bayesowskie);
  - 9.6 / 9.7 / 9.13 (interakcja, regresja do średniej, przeuczenie i walidacja krzyżowa);
  - 10.1 / 10.2 / 10.5 / 10.8 (składniki szeregu, autokorelacja, prognoza z pasem, pełny tydzień);
  - 11.3 / 11.4 / 11.13 / 11.15 (losowy przydział, zagrożenia przed/po, korekta pomiarem sprzed zmiany, metryki główna i zabezpieczająca);
  - 12.10 / 12.11 (retencja, jakość danych); 13.2 / 13.3 (plan analizy, raportowanie).
- **Zapowiadamy / domykamy:** część 14 jest ostatnia w spisie. Domyka zapowiedzi z części 10 (14.22–14.23), 11 i 13 (14.18–14.20) oraz 12 (14.4 jako rozwinięcie 12.11). Wewnątrz części: 14.9 → 14.20 → 14.25 (ściąganie i rozrzut prawdziwych efektów); 14.16 → 14.23 (podział po czasie); 14.22 → 14.24 (tempo z prognozy); 14.18 → 14.21 (bandyta jako alternatywa dla testu A/B).

## Funkcje potrzebne z `src/stats` i `src/world` (wszystkie pliki istnieją)

- `cluster.ts` (14.1–14.3): `kMeans`, `kMeansBest`, `standardizeFeatures`, `elbowCurve`, `silhouetteScore` / `silhouetteSamples`, `pca` / `jacobiEigen` / `projectPoints`, `adjustedRandIndex`.
- `missing.ts` (14.4–14.5): `applyMissing*`, `completeCaseComparison`, `meanImputation`, `regressionImputation`, `multipleImputation`, `rubinPool`, `inverseProbabilityWeightedMean`, `deltaSensitivity`.
- `shrink.ts` (14.6–14.9, 14.20): `decompositionDelta` / `decompositionBootstrap`, `compareDecomposition`, `twoPartTest`, `cohortTable`, `cohortEffects`, `fitRetentionCurve`, `lifetimeValueFromPlayers`, `bootstrapLifetimeValue`, `estimateBetaPrior`, `shrinkRates`, `shrinkMeans`, `funnelLimitsProportion`.
- `predict.ts` (14.11–14.16): `confusionMatrix`, `thresholdTable`, `bestCostThreshold`, `rocCurve`, `rocAuc`, `precisionRecallCurve`, `calibrationBins`, `brierScore`, `plattScaling`, `penalizedLogistic`, `coefficientPath`, `crossValidatePenalty`, `decisionTree`, `randomForest`, `permutationImportance`, `groupFolds`, `timeSplits`.
- `extremes.ts` (14.17): `thresholdExceedances`, `fitGpd`, `tailQuantile`, `returnLevelFromTail`, `blockMaxima`, `fitGev`, `meanExcess`.
- `experiments.ts` (14.10, 14.18–14.21): `simulateInterference`, `clusterRobustComparison`, `assignByHash`, `sampleRatioMismatch`, `compareProportions`, `compareMeans`, `guardrailCheck`, `analyzeABTest`, `effectByExposureDay`, `fitNoveltyCurve`, `segmentEffects` (w 14.20 z `method: 'bh'`), `thompsonSampling`, `equalSplit`, `epsilonGreedy`, `compareBandits`, `probabilityBest`.
- `forecast.ts` (14.22–14.24): `trendSeasonRegression`, `fitHoltWinters`, `seasonalNaiveForecaster`, `holtWintersForecaster`, `rollingOriginEvaluation`, `accuracyMeasures`, `bandCoverage`, `compareForecastErrors`, `erlangC`, `waitProbabilityAbove`, `serversNeeded`, `waitingCurve`, `capacityForPeak`, `simulateQueue`.
- `meta.ts` (14.25): `inverseVarianceWeights`, `heterogeneity`, `fixedEffectMeta`, `randomEffectsMeta`, `forestPlotData`, `funnelPlotData`, `eggerTest`, `simulateFileDrawer`.
- Wcześniejsze: `htest-multiple.ts` (`adjustPValues`), `htest-plan.ts` (liczebność), `estimate.ts` (`bootstrap`), `timeseries.ts`, `timeline.ts` (`generateHourlySessions`), `telemetry.ts`.

**Uwaga o nazwach w starszych specyfikacjach:** 14.1, 14.4, 14.6, 14.8 powstały, zanim napisano `players.ts`, i wymieniają funkcje świata, których nie ma (`drawPlayerFeatures`, `drawPurchases`, `drawCohortActivity`, `drawFrameSessionsWithCrashes`). Autor tych lekcji bierze dane z `drawPlayerPopulation` (pola cech, typów, płatności i aktywności) oraz z `sessionLog.ts` (`drawSessionLog`). Treść specyfikacji (liczby, ustawienia prawdy) pozostaje wiążąca. Jeśli domyślne ustawienia `drawPlayerPopulation` nie dają liczb ze specyfikacji, lekcja nadpisuje ustawienia w wywołaniu, bez zmian w świecie.

## Życzenia do silnika

Brak koniecznych. Wszystkie 25 lekcji da się zbudować z obecnych aktorów (`blocks`, `lines`, `axis`, `labels`, `plane`), nakładek (tabela, drzewo w 14.15) i ośmiu rodzajów zadań. Pasy prognoz (14.22–14.23) i pasy niepewności rysujemy jako ciąg wąskich `plane` albo dwie przerywane `lines`. Mile widziane, ale niekonieczne: wypełniony wielokąt dla pasów (mniej aktorów przy 672 godzinach w 14.23).

## Odstępstwa od planu i decyzje interpretacyjne (lekcje 14.20–14.25)

- **14.20:** „12 wygranych segmentów” z zadania planu interpretujemy jako 12 przekrojów z p < 0,05 spośród **400** przekrojów pulpitu, przy czym „wygrany” = efekt w segmencie większy od efektu ogólnego. Przy 400 przekrojach przypadek daje średnio 10 wygranych, więc 12 jest realistyczne. Przy 120 przekrojach 12 wygranych byłoby prawie niemożliwe (P ≈ 0,0002). Ściąganie pokazujemy na sześciu planowanych segmentach (sprzęt × staż), Q i I² zostawiamy dla 14.25.
- **14.21:** metryka to natychmiastowe kliknięcie w zaproszenie (bandyta potrzebuje szybkiej informacji zwrotnej). Plan nie precyzuje metryki.
- **14.22:** świat `drawServerLoad` ma tylko szum Poissona, więc pasy są wąskie (ok. 1,4% sumy tygodnia). Nie dodajemy szumu w lekcji. „Model złożony” w krokach to Holt–Winters, a przeuczenie (wielomian) pokazuje tylko pułapka.
- **14.23:** trzecia prognoza („model zespołu”) jest skonstruowana w lekcji, żeby pułapka MAPE i za wąskiego pasa wystąpiła niezawodnie. W krokach jest stała tabela sześciu godzin.
- **14.24:** „serwer” to **serwer wejścia** (jedno wejście naraz, 6 s), bo dopiero wtedy kolejka M/M/c pasuje do problemu. Serwer gry z wieloma sesjami naraz wymagałby innego modelu. Tempo szczytu z `drawServerLoad.peakArrivalRates`.
- **14.25:** wykres lejkowy i test Eggera tylko w piaskownicy, bez wprowadzania jako terminów (plan wymienia jedynie „szufladę”).
- **Zmiana zakresu ściąg:** od 14.20 ściągi zawierają tylko Python i SQL (BigQuery). Starsze specyfikacje (14.1–14.19) mogą jeszcze zawierać C#, który autor lekcji pomija.
