# Część 6 — Od próby do wniosku: estymacja. Przegląd specyfikacji

Czternaście lekcji, każda ze specyfikacją w tym katalogu: `6.1.md` … `6.14.md`. Sceny [3D]: 6.1 (warstwy populacja → próba → wyniki z prób w głąb), 6.4 (tarcze estymatorów na podłodze Areny), 6.8 (maszyna bootstrapu w głąb), 6.10 (od kroku 5 — wzgórze log-wiarygodności dla dwóch parametrów); reszta płaska. Ściągi: Python i SQL (BigQuery); wzmianki o C# w 6.1–6.5 są pozostałością sprzed zmiany zakresu — autor lekcji je pomija (pole `csharp` w `Sheet` jest opcjonalne). Specyfikacje 6.1–6.13 powstały przed awarią i są kompletne; 6.14 i ten przegląd — po wznowieniu.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 6.1 Rozkład wyników z prób | R 3D | Gdyby sampler wylosował inne sesje? | maszyna „próba → liczba → klocek”; rozkład z prób: środek, kształt, szerokość |
| 6.2 Błąd standardowy | R | Jak szeroki jest rozkład z prób, mając jedną próbę? | `odchylenie / √n`; odsetek `√(p(1 − p)/n)`; rozrzut ≠ niepewność |
| 6.3 Centralne twierdzenie graniczne | R | Skąd dzwon i kiedy go nie ma? | dzwon średnich z dowolnych danych; długie ogony spowalniają, Pareto i zależność psują |
| 6.4 Dobry estymator | P 3D | Który przepis lepiej trafia w usterkę podłogi? | estymator; obciążenie + rozrzut = błąd łączny; zgodność |
| 6.5 Przedział ufności — co znaczy | R | Co obiecuje „95%”? | przedział `± 1,96 × błąd standardowy`; 95% to cecha metody; pokrycie |
| 6.6 Przedziały: średnia, odsetek, różnica, tempo | R | Jeden przepis, cztery liczby — gdzie się psuje? | mnożnik t; Wilson; błąd standardowy różnicy; przedział dokładny tempa |
| 6.7 Przedziały dla mediany i percentyli | R | Jak pewne jest p95 z 200 sesji — a p99? | przedział z pozycji (dwumianowy); progi 72 i 368 sesji |
| 6.8 Bootstrap | R 3D | Jak zrobić tysiąc prób, mając jedną? | losowanie ze zwracaniem z próby; przedział percentylowy; jeden algorytm dla każdej miary |
| 6.9 Bootstrap dla danych zależnych | R | Co losować, gdy wiersze nie są niezależne? | bootstrap grupowy i blokowy; kiedy bootstrap zawodzi (maksimum, mała próba) |
| 6.10 Największa wiarygodność | P 3D | Która krzywa najlepiej tłumaczy dane? | wiarygodność, log-wiarygodność, szczyt; wzgórze dla dwóch parametrów |
| 6.11 Metoda momentów | D | Dopasować rozkład w minutę? | zrównanie średniej i wariancji; wrażliwość na wartość odstającą |
| 6.12 Podejście bayesowskie w pigułce | P | Ile wierzyć 8%, gdy stary build miał 5%? | przekonanie wstępne / zaktualizowane; przedział wiarygodności a ufności |
| 6.13 Niepewność ilorazu | P | Błędy na godzinę gry: ile naprawdę wiemy? | licznik i mianownik losowe; bootstrap po graczach; metoda delta słownie |
| 6.14 Przedział ufności, predykcji i tolerancji | P | Jaką liczbę wpisać w „czas klatki poniżej X”? | granica dla średniej / następnej sesji / 95% sesji; tolerancja z dzwonu i z pozycji |

**Nić:** 6.1–6.3 budują **obiekt**, na którym stoi wnioskowanie (rozkład z prób, jego szerokość, jego kształt). 6.4 mówi, **jak oceniać przepisy** liczące oszacowania. 6.5–6.7 zamieniają rozkład z prób w **przedziały** — najpierw sens, potem wzory dla czterech miar, potem miary z pozycji (bez dzwonu). 6.8–6.9 dają **jeden uniwersalny algorytm** (bootstrap) i jego wersję dla danych zależnych — najważniejszą dla telemetrii (próbki w sesjach, minuty w szeregu). 6.10–6.12 to **trzy filozofie dopasowania** (wiarygodność, momenty, przekonanie). 6.13–6.14 to **zastosowania praktyczne**: iloraz dwóch losowych sum (metryki „na godzinę”, „na sesję”) i przekład niepewności na wymaganie produktowe. Rdzeń (R) da się przejść bez lekcji P i D: 6.1 → 6.2 → 6.3 → 6.5 → 6.6 → 6.7 → 6.8 → 6.9. Trudność rośnie: 6.6–6.7 liczą wzory z kilku składników, 6.9 łączy bootstrap z efektem schematu (5.8), 6.13–6.14 wymagają już wszystkiego wcześniej.

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja |
|---|---|---|
| rozkład z prób | sampling distribution | 6.1 |
| błąd standardowy (właściciel treści; hasło z listy bazowej) | standard error | 6.2 |
| centralne twierdzenie graniczne | central limit theorem | 6.3 |
| estymator, błąd łączny, zgodność | estimator, mean squared error, consistency | 6.4 |
| przedział ufności, poziom ufności, pokrycie, mnożnik przedziału | confidence interval, confidence level, coverage, critical value | 6.5 |
| przedział naiwny, przedział Wilsona, błąd standardowy różnicy, przedział dokładny dla tempa, czas obserwacji (jeśli nie wprowadziła go 1.12) | Wald interval, Wilson score interval, standard error of the difference, exact Poisson interval, exposure | 6.6 |
| statystyka pozycyjna, przedział z pozycji | order statistic, distribution-free quantile interval | 6.7 |
| bootstrap (właściciel treści; hasło z 7.1), próba bootstrapowa, rozkład bootstrapowy, przedział percentylowy | bootstrap, bootstrap resample, bootstrap distribution, percentile interval | 6.8 |
| bootstrap grupowy, bootstrap blokowy | cluster bootstrap, block bootstrap | 6.9 |
| wiarygodność, log-wiarygodność, estymator największej wiarygodności | likelihood, log-likelihood, maximum likelihood estimator | 6.10 |
| metoda momentów, moment | method of moments, moment | 6.11 |
| przekonanie wstępne, przekonanie zaktualizowane, przedział wiarygodności | prior, posterior, credible interval | 6.12 |
| metoda delta | delta method | 6.13 |
| przedział predykcji, przedział tolerancji, przedział jednostronny, granica tolerancji z pozycji | prediction interval, tolerance interval, one-sided interval, distribution-free tolerance bound | 6.14 |

**Terminy z wcześniejszych części, których lekcje tylko używają:** oszacowanie (0.1); odsetek (0.2); histogram, długi ogon (0.4–0.5); średnia, mediana, percentyl, wariancja, odchylenie standardowe, stopnie swobody, skośność (1.1–1.7); tempo, czas obserwacji (1.12 — jeśli tam jest; inaczej 6.6); średnia ważona (1.13); szansa „i”, „co najmniej raz”, aktualizacja przekonania (2.4, 2.6, 2.7); wariancja sumy (2.10); gęstość (2.11); prawo wielkich liczb (2.14); rozkłady z części 3 (dwumianowy, Poissona, normalny, logarytmiczno-normalny, Pareto, gamma, beta, t; wskaźnik rozproszenia, nadmierna zmienność); losowanie ze zwracaniem i bez, poprawka dla populacji skończonej (3.4, 5.3); błąd losowy, obciążenie (5.2); jednostka losowania (5.5–5.6); korelacja wewnątrzgrupowa, efekt schematu, efektywna liczebność (5.8).

**Terminy celowo NIE nazywane w części 6** (właściciel później): test, hipoteza zerowa, wartość p (7.1–7.2 — w 6.6 i 6.14 „mało zgodne z brakiem różnicy”); test jednostronny (7.4 — 6.14 wprowadza tylko „przedział jednostronny”); wielkość efektu (7.5); czynnik Bayesa i „szansa, że B lepsze” (7.13); próg alarmu w szeregu (10.6); przyczynowość (część 11 — 6.6 zadanie 4 tylko odsyła).

**Uwaga o dwóch znaczeniach „pokrycia”:** w 6.5 pokrycie = jak często metoda obejmuje prawdę; w 6.14 pojawia się też „odsetek sesji pod granicą”. Słownik ma jedno hasło „pokrycie” (6.5); 6.14 mówi „95% sesji” i „ufność”, nie tworzy drugiego hasła.

## Wspólne dane

- **Populacja Areny (6.1; używają 6.2, 6.3 krok 6, 6.5, 6.6, 6.7, 6.9, 6.10, 6.14):** 2 000 sesji jednego tygodnia, sprzęt w trybie `exact` 500 / 900 / 600 (słaby / średni / mocny), czas klatki sesji `zoneFrameMs('arena', klasa)` = 25 / 20 / 16 ms + szum sesji z dzwonu o odchyleniu 2 ms (`DEFAULT_BEFORE_AFTER.sessionSdMs`). Prawda: średnia **20,05 ms**, odchylenie **3,88 ms**, mediana 19,80, p95 26,69, p99 28,50; mocny sprzęt: 16 / 2, p95 19,29 (6.14). Strumień populacji `env.rng(0)`, próby z `env.rng(1).fork()`. Dodatkowa kolumna przycięcia 30% w trybie `exact` (6.2, `env.rng(2)`). Najlepiej jedna wspólna funkcja (np. `arenaWeekPopulation(rng)` w `src/world/beforeAfter.ts` albo pomocnik wspólny lekcji), żeby wszystkie lekcje widziały te same sesje przy tym samym ziarnie.
- **Długość sesji (6.3, 6.8):** logarytmiczno-normalna, mediana 12 min, σ 0,9 (`DEFAULT_BEFORE_AFTER.durationMedianMin`, `durationSigma`): średnia 18,0 min, odchylenie 20,1 min. (Uwaga: `DEFAULT_TELEMETRY` ma σ 0,8 — część 6 konsekwentnie używa 0,9 z `DEFAULT_BEFORE_AFTER`.)
- **Próbki w sesjach (6.2 pułapka 2, 6.7 pułapka 2, 6.9):** szum klatek wokół poziomu sesji 4 ms (`sampleSdMs`); 6.9: 20 sesji × 50 próbek, efekt schematu 24,8.
- **Rzadkie zdarzenia (6.6, 6.12):** 3 awarie na 200 sesji; 4 awarie na 50 sesji (6.12, poprzedni build 5%); tempo błędów 12 na 40 h (6.6), błędy graczy z nadmierną zmiennością (6.13: 60 graczy, ok. 150 błędów na 400 h).
- **Czas ładowania (6.14 pułapka 2):** log-normalny, mediana 3 s na mocnym sprzęcie, σ 0,4 (`DEFAULT_TELEMETRY`). Doczyty (6.11): gamma(3; 0,8 s).
- **Przestrzeń (6.4):** zdarzenia usterki wokół (4,0; −7,0) m na podłodze Areny, 70% skupionych (0,5 m), 30% rozproszonych (2,5 m).
- **Tabela SQL części:** `projekt.stacja.sesje` (wiersz = sesja): `session_id`, `user_id`, `dzien`, `build`, `strefa` ('Arena', 'Taras', …), `sprzet` ('slaby' / 'sredni' / 'mocny' — w tekstach „mocny”), `sredni_czas_klatki_ms`, `czas_sesji_min`, `czas_ladowania_s`, `czas_gry_h`, `awaria` (BOOL), `przyciecie` (BOOL), `liczba_bledow`. Wiersz = klatka: `projekt.stacja.klatki` (`session_id`, `ts`, `czas_klatki_ms`). Wiersz = zdarzenie: `projekt.stacja.zdarzenia` (`session_id`, `ts`, `typ`, `x`, `y`, `z`, `czas_s`). 6.10 używa `czas_klatki_ms` dla pomiarów z jednej sesji — to tabela `klatki`.
- **Zasada liczb:** liczby w krokach są albo stałe (rachunek do ręcznego powtórzenia: 6.6 odsetek / różnica / tempo, 6.10, 6.11, 6.12), albo żywe z ziarnem domyślnym dobranym tak, żeby zgadzały się z kotwicami w specyfikacji (6.1, 6.5, 6.7, 6.13, 6.14). Każde zdanie o wyniku losowania ma dopisek „w tym losowaniu” / „zwykle ok.”.

## Wspólne znaczenie kolorów w części 6

- **Szary (`neutral`)** — populacja w tle (to, czego analityk nie widzi w całości); także **metoda odradzana** (przedział naiwny w 6.6, bootstrap po wierszach w 6.9, granica „z dzwonu” na danych z ogonem w 6.14).
- **Niebieski** — sesje (pomiary) w próbie, dane.
- **Pomarańczowy** — wyniki z prób i to, co liczymy z próby: klocki rozkładu z prób, oszacowania, przedziały, granice, metoda zalecana.
- **Przerywana `ink`** — prawda (znana tylko generatorowi): prawdziwa średnia, prawdziwe p95, prawdziwy środek usterki.
- **`accent`** — zaznaczenie użytkownika i predykcja.
- **Trafienie / chybienie przedziału** — grubość i krycie kreski plus lampka, nie odcień (6.5, 6.6, 6.8, 6.9, 6.14).
- Wyjątki (opisane w specyfikacjach, z legendą): 6.10 — pomarańczowy = krzywa-kandydat; 6.12 — kolory taśmy z 3.15 (pomarańczowy = awaria), przekonanie wstępne szare przerywane, zaktualizowane pomarańczowe; 6.13 — pomarańczowe kropki = błędy na paskach graczy.

## Powiązania z innymi częściami

- **Zakładamy:** oszacowanie i daszek (0.1); opis rozkładu — średnia, mediana, percentyle, odchylenie, n − 1, skośność (1.1–1.7); tempo i średnia ważona (1.12–1.13); szansa „i”, „co najmniej raz”, Bayes (2.4, 2.6, 2.7); wariancja sumy (2.10); gęstość (2.11); prawo wielkich liczb (2.1, 2.14); rozkłady z części 3 (3.2, 3.5, 3.9, 3.11, 3.12, 3.13, 3.15, 3.16); próbkowanie z części 5 — błąd losowy i obciążenie (5.2), bez zwracania (5.3), jednostka losowania (5.5–5.6), efekt schematu (5.8), rzadkie zdarzenia i reguła trzech (5.10).
- **Zapowiadamy:** test permutacyjny i wartość p (7.1–7.2, pilot 7.1 używa bootstrapu — właściciel hasła to teraz 6.8); jednostronnie / dwustronnie (7.4 — z 6.14); test i przedział to to samo (7.6 — z 6.5, 6.6); założenia testów (7.11 — z 6.3, 6.14); bayesowskie A/B (7.13 — z 6.12); karty testów części 8 (t, odsetki, tempo Poissona, percentyle — z 6.6, 6.7); ile próbek potrzeba (5.20 korzysta z 6.2 wstecz — zapowiedź w 5.20); regresja i nachylenie z bootstrapem (9.x — z 6.8); progi alarmów (10.6 — z 6.14); przyczynowość przed/po (część 11 — z 6.6); gorące miejsca na mapie (12.x — z 6.9).

## Funkcje potrzebne z `src/stats` i `src/world`

- `src/stats/estimate.ts` (istnieje): `standardErrorMean`, `standardErrorProportion`, `standardErrorDiffMeans`, `meanCI`, `proportionCI` (wald / wilson), `diffMeansCI`, `rateCI`, `quantileCI`, `medianCI`, `resample`, `bootstrap`, `bootstrapInterval`, `clusterBootstrap`, `blockBootstrap`, `ratioBootstrap`, `ratioDeltaMethod`, `predictionInterval`, `toleranceInterval`, `upperToleranceBound`, `logLikelihood*` i `mle*` (Bernoulli, Poisson, wykładniczy, normalny, log-normalny), `logLikelihoodCurve`, `logLikelihoodSurfaceNormal`, `momentsGamma`, `momentsBeta`, `betaBelief`, `betaUpdate`, `betaSequentialUpdate`, `betaCredibleInterval`, `estimatorProperties`, `sampleMedian`, `samplePercentile`.
- `src/stats/dist.ts`: `normalQuantile`, `tQuantile`, `binomialPmf`, `binomialAtMost`, `gammaDist`, `betaDist`, `samplePoisson`, `sampleBinomial`, `sampleStandardGamma`, losowanie log-normalne i Pareto. `src/stats/prob.ts`: `normalCdf`, `frequencyStandardError`. `src/stats/describe.ts`: `mean`, `median`, `percentile`, `sd`/`variance`, `histogram`, `skewness`, `sortedCopy`.
- `src/stats/sampling.ts` (planowany, część 5): losowanie bez zwracania, `designEffect`, `effectiveN`, `iccFromGroups`.
- `src/world`: `zoneFrameMs`, `HARDWARE_SHARES`, `drawCategories` / `drawFlags` w trybie `exact` (`util.ts`), `DEFAULT_BEFORE_AFTER` (`sessionSdMs`, `sampleSdMs`, `durationMedianMin`, `durationSigma`), `generateBeforeAfter` z `samplesPerSession`, `generateClusteredSamples`, `clusteredSamplesTruth`, `DEFAULT_TELEMETRY` (`loadMedianSec`, `loadSigma`), `ZONES` / `zoneBounds`, szereg z autokorelacją i `ar1EffectiveSize` (`timeline.ts` — jest, `noiseAutocorrelation`).

## Życzenia do silnika i do biblioteki

- **Silnik:** brak koniecznych zmian — wszystkie lekcje działają na obecnym kontrakcie (aktorzy, nakładki tabela, akcje `run`, predykcje, `ParamDef`). Pokazy „100 / 1 000 / 10 000 prób” licz w akcjach porcjami; gdyby powstało `prepare(env)` (HANDOFF 9.5), uprości to 6.1, 6.3, 6.8 i pułapkę 2 w 6.14, ale nie jest warunkiem.
- **Biblioteka (nie silnik):** `mleGamma` w `estimate.ts` (6.11 — dopasowanie gamma największą wiarygodnością, jednowymiarowe szukanie kształtu); wspólna funkcja populacji Areny z 6.1 (patrz Wspólne dane). Składnik AR(1), o który prosiła 6.9, już jest w `timeline.ts`.

## Odstępstwa od planu i decyzje

- **6.10:** plan zapowiada wzgórze dla dwóch parametrów — scena płaska w krokach 1–4 (jeden parametr), [3D] od kroku 5; to zgodne z oznaczeniem [3D] (trzeci wymiar niesie wysokość log-wiarygodności).
- **6.11:** linijka planu nie ma zadania głównego; specyfikacja daje dopasowanie gamma do doczytów i beta do udziałów ukończonych zadań, porównanie z największą wiarygodnością (6.10) i pułapkę z wartością odstającą.
- **6.9:** „kiedy bootstrap zawodzi (maksimum, bardzo mała próba)” pokazane w kroku 7: maksimum długości sesji z 30 sesji (64% losowań zawiera tę samą największą sesję) i średnia z 5 sesji (przedział percentylowy trafia ok. 83 razy na 100).
- **6.14:** plan mówi „przedział”; wymaganie „poniżej X” jest jednostronne, więc lekcja liczy górne granice (przedział jednostronny — nowy termin). Dodano granicę tolerancji z pozycji („największa z 59”), bo naturalnie domyka 6.7 (która zapowiada próg 59) i pułapkę z danymi o długim ogonie; dwustronne przedziały predykcji i tolerancji tylko w piaskownicy.
- **C#:** specyfikacje 6.1–6.5 mają jeszcze punkt o C# w ściądze — do pominięcia przez autorów lekcji; 6.6–6.14 go nie mają.
