# Część 9 — Zależności i modele. Przegląd specyfikacji

Trzynaście lekcji (`9.1.md` … `9.13.md`). Sceny [3D] tylko w 9.1 (miska błędu) i 9.4 (płaszczyzna przez chmurę) — tak oznacza plan; reszta płaska. Ściągi 9.8–9.13: Python i SQL (BigQuery), bez C# (9.1–9.7 napisano przed zmianą zakresu; C# w nich się nie pojawia).

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 9.1 Regresja liniowa | R [3D] | Ile milisekund kosztuje sto obiektów w kadrze? | prosta jako „najlepsza” przez sumę kwadratów odstępów; miska błędu i jej dno; nachylenie i przesunięcie wzorami słownymi; prosta x od y ≠ prosta y od x |
| 9.2 Reszty i R² | R | R² = 0,93 — czyli model jest dobry? | reszta, R² jako „ile rozrzutu zniknęło”, odchylenie reszt, wykres reszt (łuk = zły kształt) |
| 9.3 Niepewność w regresji | R | 0,6 ms na 100 obiektów z 12 sesji — związek czy przypadek? | wiązka prostych z bootstrapu par, błąd standardowy nachylenia, test nachylenia, pas ufności prostej kontra przedział predykcji |
| 9.4 Regresja wieloraka | R [3D] | Więcej obiektów — szybsza klatka? | płaszczyzna, współczynnik „przy ustalonych pozostałych”, wzór nachylenia prostego przez współczynnik pominiętej kolumny, oczyszczanie kolumn |
| 9.5 Diagnostyka | P | Który punkt trzyma cały wniosek? | dźwignia, punkt wpływowy, odległość Cooka, lejek i błędy odporne, współliniowość i czynnik inflacji, czwórka Anscombe’a |
| 9.6 Zmienne kategoryczne i interakcje | P | Czy 100 obiektów kosztuje tyle samo na słabym i mocnym sprzęcie? | kolumny 0/1, kategoria odniesienia, kolumna interakcji = różnica nachyleń |
| 9.7 Regresja do średniej | R | Naprawiliśmy dziesięć najgorszych sektorów — czy to my? | wybór według zaszumionego pomiaru, rzetelność, oczekiwany powrót, losowa połowa jako sprawdzian |
| 9.8 Regresja logistyczna | P | Czy dłuższa pierwsza sesja to większa szansa powrotu? | kurs → logarytm kursu → prosta → krzywa S; iloraz szans ze współczynnika; dopasowanie wiarygodnością |
| 9.9 Regresja Poissona i GLM | P | Więcej przycięć na sesję — czy build 1.5 przycina częściej? | zliczenia z czasem obserwacji (składnik czasu obserwacji), iloraz temp ze współczynnika, nadmierna zmienność; rodzina GLM: część liniowa + funkcja łącząca + rozkład |
| 9.10 Regresja kwantylowa | P | Ile obiektów zmieści scena, żeby 95% sesji miało klatkę poniżej 25 ms? | strata kwantylowa, prosta p95, wachlarz kwantyli jako opis lejka |
| 9.11 Modele wielopoziomowe | P | 600 sesji czy 20 graczy — ile naprawdę wiemy? | poziom gracza + szum sesji, przedział grupowy vs naiwny, błąd standardowy grupowy w regresji, ściąganie poziomów małych grup |
| 9.12 Wygładzanie | D | Gdzie w Tunelu klatka się wydłuża — i o ile? | lokalna regresja krok po kroku, szerokość wygładzania, krzywa sklejana i węzły |
| 9.13 Przeuczenie i walidacja krzyżowa | P | Stopień 10 pasuje najlepiej — to czemu przewiduje najgorzej? | dane uczące / testowe, błąd rośnie na nowych danych, walidacja krzyżowa ręcznie, podział po graczach |

**Nić przewodnia:** 9.1 buduje jeden model (prostą) i jedno kryterium (suma kwadratów odstępów). 9.2 pyta, co zostało (reszty), 9.3 — jak pewna jest prosta, 9.4 — co zmienia druga kolumna, 9.5 — kiedy wynik się sypie, 9.6 — jak wpuścić kategorie i różne nachylenia. 9.7 to ostrzeżenie przed najczęstszym złudzeniem „przed/po” wynikającym wprost z regresji (prosta płaska jak rzetelność). 9.8–9.10 zmieniają to, *co* modelujemy: szansę tak/nie (9.8), tempo zliczeń (9.9), percentyl zamiast średniej (9.10) — 9.9 zbiera 9.1, 9.8 i 9.9 w jedną rodzinę. 9.11 zmienia założenie o niezależności wierszy (grupy), 9.12 rezygnuje z założonego kształtu (wygładzanie), a 9.13 zamyka część pytaniem, jak wybrać złożoność modelu, by przewidywał nowe dane.

**Trudność:** rdzeń 9.1–9.4 i 9.7 — wzory słowne na sumach i średnich; 9.5, 9.6 — diagnostyka i kodowanie; 9.8, 9.9 — jedno przekształcenie (logarytm) i jego odwrócenie; 9.10 — nowa strata, bez nowych wzorów zamkniętych; 9.11 — rozkład wariancji z 5.8 i 8.D1; 9.12 (D) — algorytm bez wzorów do liczenia ręcznie poza wagami; 9.13 — ręczna walidacja na liczbach z tablicy.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| regresja liniowa, prosta regresji, nachylenie, przesunięcie, przewidywanie, suma kwadratów odstępów, metoda najmniejszych kwadratów, miska błędu, zmienna objaśniająca, zmienna objaśniana | linear regression, regression line, slope, intercept, prediction, SSE, least squares, error surface, predictor, outcome | 9.1 |
| reszta, suma kwadratów reszt, R², wykres reszt, odchylenie reszt | residual, RSS, coefficient of determination, residual plot, residual SD | 9.2 |
| błąd standardowy nachylenia, pas ufności prostej, niepewność nachylenia | SE of the slope, confidence band, slope uncertainty | 9.3 |
| regresja wieloraka, współczynnik, przy ustalonych pozostałych | multiple regression, coefficient, holding others constant | 9.4 |
| dźwignia, punkt wpływowy, odległość Cooka, niestały rozrzut reszt, błędy odporne, współliniowość, czynnik inflacji wariancji | leverage, influential point, Cook’s distance, heteroscedasticity, robust SE, collinearity, VIF | 9.5 |
| zmienna zero-jedynkowa, kategoria odniesienia, kolumna interakcji | dummy variable, reference category, interaction term | 9.6 |
| regresja do średniej, rzetelność pomiaru | regression to the mean, reliability | 9.7 |
| regresja logistyczna, logarytm kursu, krzywa logistyczna | logistic regression, log-odds (logit), logistic curve | 9.8 |
| regresja Poissona, składnik czasu obserwacji, uogólniony model liniowy, funkcja łącząca | Poisson regression, offset, GLM, link function | 9.9 |
| strata kwantylowa (+ treść hasła „regresja kwantylowa”, którego właścicielem jest 8.B9) | quantile loss | 9.10 |
| model wielopoziomowy, losowy poziom grupy, błąd standardowy grupowy | multilevel model, random intercept, cluster-robust SE | 9.11 |
| lokalna regresja, krzywa sklejana, węzeł | local regression (LOESS), spline, knot | 9.12 |
| przeuczenie, dane uczące, dane testowe, walidacja krzyżowa | overfitting, training data, test data, cross-validation | 9.13 |

**Używane, wprowadzane wcześniej (najważniejsze):** średnia, odchylenie (1.1, 1.4); percentyl, kwantyl, mediana (1.2); korelacja, kowariancja, wykres punktowy, czwórka Anscombe’a (1.10); tempo, czas obserwacji, punkt procentowy (1.12); paradoks Simpsona, efekt składu (1.14); szerokość wygładzania (1.15); średnia krocząca, okno (1.16); rozkład Poissona, nadmierna zmienność (3.5); przekształcenie (3.20); korelacja wewnątrzgrupowa, efekt schematu, efektywna liczebność (5.8); błąd łączny, obciążenie i rozrzut (6.4); przedział ufności (6.5); bootstrap (6.8), bootstrap grupowy (6.9); wiarygodność (6.10); przedział predykcji (6.14); wartość p (7.1–7.2); kurs, iloraz szans, ryzyko względne (7.5); suma kwadratów, analiza wariancji (8.D1); iloraz temp (8.B13); regresja kwantylowa — nazwa (8.B9).

**Terminy, których część 9 celowo nie zakłada (tylko odnośnik):** zmienna zakłócająca (11.5), wspólna przyczyna (11.1), pośrednik (11.5), ściąganie do średniej (14.9), pseudoreplikacja (12.1), kara (10.7 — dlatego w 9.10 „strata”, nie „kara”), wygładzanie (słowo ogólne, bez lekcji-właściciela).

## Wspólne dane

- **Pięć sesji z 1.10** (obiekty 2, 4, 5, 6, 8 setek; czas 15, 19, 17, 18, 21 ms) — 9.1 i 9.2 (prosta 13,75 + 0,85 × x, suma kwadratów na dnie 5,55, R² 0,7225).
- **200 sesji `generateRelatedPair(DEFAULT_PAIR)`** (korelacja 0,7, prawdziwe nachylenie 2,8 ms na 100 obiektów) — 9.1, 9.2.
- **Arena, awatary (20 sesji, prawda `10 + 0,004 × awatary²`, szum ±0,5)** — stała w 9.2, używana w 9.1 (pułapka 2). Proponowane miejsce: wspólna stała w `src/lessons/9.2/model.ts` eksportowana do 9.1 (albo mały plik `src/lessons/czesc9-data.ts`, jeśli autorzy wolą); **9.13 jej nie używa** (patrz odstępstwa) — ma własne dwie tablice z tą samą prawdą i szumem 1 ms.
- **Lejek: czas klatki `10 + 1,0 × obiekty + szum o odchyleniu 0,5 × obiekty`** — generator 9.10; 9.2 (zadanie 2c) używa go jako przykładowego wykresu reszt („przy 900 obiektach 3 razy szerzej niż przy 300”). Generator powinien być funkcją eksportowaną z `src/lessons/9.10/model.ts` albo powielony (15 linii).
- **Świat sprzętu:** `HARDWARE_SHARES` (25/45/30%) — 9.4 (zadanie 1), 9.6, 9.9 (piaskownica).
- **`generateWorstZones`** — 9.7 (i 11.4).
- Pozostałe lekcje mają stałe tablice lub generatory lokalne opisane w swoich specyfikacjach (9.3 Taras 12 sesji, 9.5 17 sesji, 9.8 240 graczy w koszykach, 9.9 tablica zbiorcza 2 buildów, 9.11 konstrukcja 20 × 30 z kwantyli, 9.12 Tunel 240 próbek, 9.13 tygodnie 1 i 2).

## Wspólne znaczenie kolorów w części 9

- `blue` — dane: sesje, gracze, próbki.
- `orange` — model dopasowany z danych (prosta, płaszczyzna, krzywa S, linia kwantyla, krzywa wygładzona, poziom z modelu).
- `orangeSoft` — to, czego model nie wyjaśnił (kwadraty reszt), poprzedni/odrzucony model (np. prosta z 9.1 w 9.8, 9.10, 9.12).
- `blueSoft` — część wyjaśniona (9.2), wiązki z bootstrapu (9.3), powierzchnia miski (9.1), nowe dane (9.13).
- `ink` przerywana — prawda generatora, zawsze z podpisem „tylko w symulacji”; `ink` ciągła — linie odniesienia (zero reszt, odsetki koszyków, budżet).
- `accent` — wyróżniony punkt / sesja / bieżące ustawienie; `muted` — usunięte, tło, linia średniej „model bez x”.
- **Wyjątki (z legendą przy scenie):** 9.4 zadanie 1 — warstwy sprzętu słaby `orange` / średni `neutral` / mocny `blue`; 9.7 — tydzień 1 `blue`, tydzień 2 `orange` (przed/po); 9.9 — build 1.4 `blue`, 1.5 `orange` (przed/po), proste modelu przerywane w kolorze buildu; 9.13 — na wykresie błędów linia danych uczących `blue`, nowe dane / walidacja `orange`.

## Powiązania z innymi częściami

- **Zakładamy:** część 1 (opis, korelacja 1.10, tabele 1.12, Simpson 1.14, wygładzanie 1.15–1.16), 3.5 (Poisson), 3.20 (przekształcenia), 5.8 (grupy), część 6 (błąd standardowy, przedziały, bootstrap, wiarygodność, przedział predykcji), część 7 (wartość p, wielkość efektu, kurs i iloraz szans), 8.D1 (analiza wariancji), 8.B9 (nazwa regresji kwantylowej), 8.B13 (iloraz temp).
- **Zapowiadamy:** część 10 (wygładzanie w czasie, STL z LOESS — 9.12; podział według czasu przy walidacji — 9.13), część 11 (przyczynowość: 9.4 → 11.1/11.5, 9.7 → 11.3/11.4/11.8, 9.8 pułapka 2 → 11.3, regresja logistyczna jako model szansy przynależności 11.11), 12.1 (pseudoreplikacja — z 9.11), 13.x (plan analizy — z 9.13), 14.9 (ściąganie do średniej — z 9.7 i 9.11).
- **Spójność z innymi specyfikacjami:** 7.5 (pułapka 2) i 6.10 odsyłają do 9.8; 3.20, 6.13, 8.A7, 8.B13 — do 9.9 (nadmierna zmienność, zera, czas obserwacji); 8.B9 — do 9.10 (strata kwantylowa); 8.C1, 8.C5, 8.D6, 8.D9, 6.9 — do 9.11; 6.4 — do 9.13 (kompromis obciążenie–rozrzut). Wszystkie te zapowiedzi są w specyfikacjach spełnione.

## Funkcje potrzebne z `src/stats` i `src/world`

Wszystkie już są w `src/stats/models.ts` (sprawdzone 2026-11-23):
- 9.1–9.3: `sumSquaredErrors`, `errorBowl`, `simpleRegression`, `bootstrapRegressionLines`, `predictLinear`, `linearRegression`, `polynomialColumns`.
- 9.4–9.6: `addedVariable`, `dummyCode`, `interactionColumn`, `groupLines`, `regressionDiagnostics`, `leaveOneOut`, `robustCovariance`, `varianceInflation`, `anscombeQuartet`.
- 9.7: `regressionToMeanExpected`, `selectAndRemeasure` (causal.ts); `generateWorstZones`, `worstZonesTruth` (world/timeline.ts).
- 9.8–9.9: `logistic`, `logit`, `glm`, `logisticRegression`, `poissonRegression` (z `exposure`), `predictGlm` (`GlmFit.ratios`, `dispersion`, `logLikelihood`).
- 9.10: `quantileLoss`, `quantileRegression`.
- 9.11: `randomInterceptModel`, `clusterCovariance`.
- 9.12: `loess`, `splineBasis`, `splineRegression`.
- 9.13: `polynomialFit`, `crossValidatePolynomial`, `kFoldIndices`.
- Z `describe.ts`: `mean`, `variance`, `sd`, `pearson`, `percentile`; z `dist.ts`: `tQuantile`, kwantyle normalne; z `src/world`: `generateRelatedPair`, `DEFAULT_PAIR`, `relatedPairTruth`, `ANSCOMBE_QUARTET`, `HARDWARE_SHARES`, `zoneFrameMs`, `drawPoisson`.

## Życzenia do silnika

Brak — wszystkie sceny części składają się z `blocks`, `lines`, `axis`, `labels`, `plane` i nakładki `table`. Uwaga dla `src/stats` (nie silnika): `splineBasis` (potęgi ucięte) jest źle uwarunkowana przy x w metrach i ponad ok. 9 węzłach — 9.12 obchodzi to skalowaniem x i limitem węzłów; jeśli kiedyś będzie potrzebne więcej węzłów, przydałaby się baza B-splajnów.

## Odstępstwa od planu i decyzje

- **9.13 nie korzysta z tablicy Areny z 9.2** (wbrew zapowiedzi w `9.1.md` i `9.2.md`): na tamtej tablicy walidacja krzyżowa wybiera stopień 3 (szum z kwantyli ułożył się w wzór), co zaprzecza celowi lekcji. 9.13 ma dwie własne tablice (te same awatary i prawda, szum 1 ms), na których walidacja i nowy tydzień zgodnie wskazują stopień 2. Odnośniki w 9.1/9.2 do „tablicy wspólnej z 9.13” autor 9.2 może pominąć.
- **9.9:** plan mówi „czas ekspozycji”; w kompendium to „czas obserwacji” (hasło 1.12), a offset nazywamy „składnikiem czasu obserwacji”, bo „przesunięcie” to w części 9 intercept.
- **9.8:** dane główne zaokrąglone do czterech koszyków (10/20/30/40 min), żeby kursy wyszły 0,5 / 1 / 2 / 4 i rachunek dał się zrobić ręcznie; dokładne minuty — z generatora w kroku 6.
- **9.10:** „funkcja straty kwantylowej” z 8.B9 nazywa się tu „strata kwantylowa”; słowo „kara” zarezerwowane dla 10.7.
- **9.11:** przykład na czasie klatki (nie czasie ładowania), bo przy szumie 2 s czas ładowania wychodził ujemny; „ściąganie do średniej” tylko opisowo (hasło 14.9).
- **9.12:** w rejestrze nie ma wymagań wstępnych; specyfikacja zakłada 9.1 (prosta, najmniejsze kwadraty) i 1.15–1.16 — warto dopisać `req: ['9.1']` w `registry.ts` przy budowie lekcji.
- **9.4:** hasło „zmienna zakłócająca” zostaje przy 11.5 (ustalenie części 11); 9.4 opisuje zjawisko bez hasła.
