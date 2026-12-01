# Część 8 H–J — Katalog testów: przestrzeń 3D i kierunki, czas do zdarzenia, wartości odstające. Przegląd specyfikacji

Dwanaście kart-lekcji: tabela H (`8.H1.md` … `8.H8.md`, wszystkie `[3D]`), tabela I (`8.I1.md` … `8.I3.md`, płaskie) i tabela J (`8.J1.md`, płaska). Ściągi: Python i SQL (BigQuery), bez C#. Specyfikacje 8.H1–8.I3 powstały przed awarią i zostały sprawdzone (komplet 11 sekcji, uwagi dla autora domknięte); po wznowieniu dopisano 8.J1 i ten przegląd.

## Stała budowa karty
Jak w częściach 8 A–G (`czesc-8AB.md`, `czesc-8CDE.md`, `czesc-8FG.md`): **pytanie → dane wejściowe → miara testowa słownie → świat „bez efektu” → algorytm krok po kroku → założenia → pułapki → wielkość efektu → odpowiednik symulacyjny → kod**. Nakładka „karta testu” (`TableOverlay`, `corner`) wypełniana w krokach. Pierwszy krok — „Pytanie i dane wejściowe” z szarym odczytem tego, co analityk zrobiłby odruchowo (średnia i odchylenie w 8.H4, test zliczeń z 8.H1 w 8.H2, chi-kwadrat tabeli w 8.H6, osobne testy t na osiach w 8.H7, arkusze naiwne w 8.I1, porównanie odsetków w 8.I2, log-rank w 8.I3, wynik z i reguły z 1.6 w 8.J1); ostatni — odpowiedź z wielkością efektu w jednostkach (m, ms, punkty procentowe, iloraz). Trzy zadania stałe „(stałe 1/2/3)”: policz miarę ręcznie na małym zbiorze; znajdź błąd w notatce (4 zdania, 2 błędne); manipulacja — złam założenie suwakiem o kilku ustawieniach (odsetki z akcji na wspólnych liczbach losowych, wartości offline w specyfikacjach). Karty R i P dokładają predykcję, wybór lub dobór metody.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 8.H1 Zliczenia w komórkach | R 3D | 126 kolizji w Arenie — przypadek czy coś je zbiera? | woksele, wskaźnik rozproszenia jako test (chi-kwadrat); trzeci wymiar = nierówna intensywność z wysokością |
| 8.H2 Clark–Evans | R 3D | Błędy fizyki chodzą parami? | odległość do najbliższego sąsiada, indeks R, oczekiwana odległość w 3D, efekt brzegu |
| 8.H3 K Ripleya z kopertą | P 3D | Przycięcia przy stołach — do jakiej odległości się skupiają? | skala skupiania: K, L − r, koperta Monte Carlo, poprawka brzegowa |
| 8.H4 I Morana | R 3D | Czy wolne klatki mają wolnych sąsiadów? | sąsiedztwo, średnia sąsiadów, wykres Morana, I jako nachylenie; tasowanie wartości między miejscami |
| 8.H5 Getis–Ord | P 3D | Gdzie dokładnie Arena zwalnia, a gdzie przyspiesza? | lokalne Gi* (gorące / zimne punkty) + poprawka Benjaminiego–Hochberga |
| 8.H6 Dwie mapy gęstości | R 3D | Taras po przebudowie — czy ruch naprawdę się przeniósł? | mapa udziałów, przesunięty ruch, tasowanie **sesji**, poprawka maksimum i skupiskowa |
| 8.H7 Hotelling, energia | P 3D | Konsola przesunięta — czy gracze stoją przy niej inaczej? | wielowymiarowy test t (T²), odległość energetyczna i jej wersja permutacyjna |
| 8.H8 Rayleigh | P 3D | Czy wchodzący do Areny patrzą na tablicę wyników? | wypadkowa, średnia długość wypadkowej, test kierunków na sferze; dane osiowe |
| 8.I1 Kaplan–Meier | R | Ilu nowych graczy zostaje tydzień, skoro część jeszcze gra? | narażeni, iloczyn szans przetrwania, mediana przetrwania, przedział |
| 8.I2 Log-rank | R | Nowy samouczek — czy gracze zostają dłużej? | zaobserwowane kontra oczekiwane odejścia w każdej chwili; proporcjonalne ryzyka |
| 8.I3 Model Coxa | D | Samouczek czy sprzęt — co naprawdę zmienia ryzyko odejścia? | iloraz ryzyk „przy pozostałych cechach stałych”, ryzyko bazowe; odczyt tabeli |
| 8.J1 Grubbs | D | Jedna sesja 16,9 ms wśród dwunastu — odstaje czy tylko wygląda? | największy wynik z jako miara; granica rośnie z n; tylko dzwon i jedna podejrzana |

Nić przewodnia:
- **H = trzy pytania o punkty i wartości w przestrzeni.** (1) *Czy zdarzenia są rozsiane losowo?* — zliczenia w wokselach (8.H1, skala jednej komórki), odległości do sąsiada (8.H2, jedna skala „najbliższa”), K Ripleya (8.H3, wszystkie skale naraz). (2) *Czy wartości w sąsiednich miejscach są podobne?* — globalnie I Morana (8.H4), lokalnie Gi* z poprawką na wielokrotność (8.H5). (3) *Czy dwie grupy różnią się w przestrzeni?* — mapy gęstości (8.H6), chmury pozycji (8.H7), kierunki (8.H8). Motyw H: **trzeci wymiar niesie treść** — wysokość tłumaczy „skupienie” kolizji (8.H1), objętość kuli zamiast koła zmienia oczekiwaną odległość (8.H2–8.H3), sąsiedzi w pionie (8.H4), kierunki na sferze zamiast koła (8.H8). Drugi motyw: **świat bez efektu z symulacji w tej samej bryle** (Monte Carlo z 2.12) i **co tasujemy** — wartości między miejscami (8.H4), całe sesje, nie próbki (8.H6), punkty między grupami (8.H7).
- **I = obserwacje urwane.** 8.I1 uczy liczyć przetrwanie, gdy część graczy wciąż gra; 8.I2 porównuje dwie krzywe chwila po chwili; 8.I3 dokłada cechy (sprzęt) i pokazuje efekt składu, który zasłonił wpływ samouczka. Każda karta I domyka jeden błąd poprzedniej: urwanych nie wolno liczyć jako odeszłych ani wyrzucać (I1) → porównanie odsetków w jednym dniu marnuje informację (I2) → porównanie kohort miesza build ze sprzętem (I3).
- **J = jedna karta, przestroga.** 8.J1 pokazuje formalny test odstającej tylko po to, żeby wyznaczyć jego wąskie pole: średnie sesji (kształt dzwonu z 6.3), jedna podejrzana. Na surowej telemetrii wraca do reguł odpornych z 1.6.
- **Zadania stałe 3 — różne mechanizmy łamania założeń (nie dublować):** H1 tempo kolizji zależne od ruchu (niestała intensywność); H2 duplikaty zapisów (zależność); H3 przewaga jednej połowy Warsztatu (niestała intensywność w dużej skali); H4 wygładzanie mapy przed testem; H5 mało zdarzeń na woksel (dzwon zawodzi); H6 inny skład sesji po wdrożeniu (wymienialność sesji); H7 różne rozrzuty przy różnych liczebnościach; H8 wiele próbek z jednego gracza; I1 urwania powiązane z odejściem; I2 nieproporcjonalne ryzyka (krzywe się krzyżują); I3 (D, bez manipulacji) — nieproporcjonalne ryzyka tylko jako pułapka; J1 długi ogon (rozrzut logarytmu).
- **Trudność:** H1–H2 i H4 to jedna liczba i jeden histogram tasowań/symulacji; H3 i H5 (P) dokładają krzywą lub mapę wyników i wielokrotność; H6 (R) łączy tasowanie sesji z poprawką na mapę; H7–H8 (P) wymagają macierzy kowariancji (1.15, 3.18) i kierunków (0.2). I1–I2 to ręczny rachunek na 12 i 16 graczach; I3 (D) — tylko idea i odczyt tabeli. J1 (D) — trzy liczby i jeden histogram.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| test zliczeń w komórkach | quadrat count test | 8.H1 |
| odległość do najbliższego sąsiada, indeks Clarka–Evansa, test najbliższego sąsiada | nearest-neighbour distance, Clark–Evans index, nearest-neighbour test | 8.H2 |
| funkcja K Ripleya, funkcja L, koperta Monte Carlo, poprawka brzegowa | Ripley's K, L function, simulation envelope, edge correction | 8.H3 |
| sąsiedztwo, średnia sąsiadów, wykres Morana, I Morana | spatial weights, spatial lag, Moran scatterplot, Moran's I | 8.H4 |
| Gi* Getisa–Orda, zimny punkt | Getis–Ord Gi*, cold spot | 8.H5 |
| mapa udziałów, przesunięty ruch, poprawka maksimum, poprawka skupiskowa | normalized density map, total variation distance, max-statistic correction, cluster-based correction | 8.H6 |
| T² Hotellinga, odległość energetyczna | Hotelling's T², energy distance | 8.H7 |
| wypadkowa, średnia długość wypadkowej, test Rayleigha, dane osiowe | resultant vector, mean resultant length, Rayleigh test, axial data | 8.H8 |
| narażeni, krzywa Kaplana–Meiera, mediana przetrwania | risk set, Kaplan–Meier estimator, median survival time | 8.I1 |
| test log-rank, proporcjonalne ryzyka | log-rank test, proportional hazards | 8.I2 |
| model Coxa, iloraz ryzyk, ryzyko bazowe | Cox model, hazard ratio, baseline hazard | 8.I3 |
| test Grubbsa | Grubbs test | 8.J1 |

**Używane, wprowadzane wcześniej (najważniejsze):** dane kołowe, średnia strzałek (0.2); jednostka analizy (0.3); wartość odstająca (1.1); wynik z, odporny wynik z, płotek, maskowanie (1.6); efekt składu, warstwa (1.14); woksel, mapa gęstości, macierz kowariancji, środek ciężkości (1.15); szansa warunkowa (2.4); metoda Monte Carlo (2.12); wskaźnik rozproszenia (3.5); proces Poissona (3.6); logarytmiczno-normalny (3.12); krzywa przetrwania, ryzyko chwilowe (3.14); rozkłady t, chi-kwadrat, F (3.16); odległość Mahalanobisa, elipsoida (3.18); losowy kierunek na sferze (4.17); efektywna liczebność (5.8); cenzurowanie (5.12); rozmiar woksela, efekt brzegu, gorący punkt (5.18); autokorelacja przestrzenna (5.19); przedział ufności (6.5); cała część 7 (tasowanie, wartość p, strona testu, wielkość efektu, ryzyko względne, wiele porównań i Benjamini–Hochberg, założenia); z 8.A–G: układ karty, rozkład zerowy (8.A1), t Welcha / Studenta i wariancja łączna (8.B3–8.B4), chi-kwadrat 2 × 2 i liczebność oczekiwana (8.B11), chi-kwadrat tabeli (8.D8), normalność (8.E4), test Mantela (8.F5).

**Granice z częścią 12 (zapowiadamy, nie wprowadzamy):** pseudoreplikacja (12.1 — w 8.H1 i 8.H6 mówimy „zdarzenia / próbki jednej sesji nie są niezależne”); iloraz map i normalizacja przez czas obecności (12.4 — 8.H6 tylko odnośnik); rozkład von Misesa–Fishera i wariancja kołowa (12.9 — w 8.H8 „skupienie (suwak)”); jakość danych (12.11). Z części 11: zmienna zakłócająca (11.5) — 8.I3 mówi „efekt składu” i „przy tym samym sprzęcie”. Z części 10: anomalie w czasie (10.6) — odnośnik z 8.J1.

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| Siatka Areny 7 × 3 × 3 wokseli po 2 m (x −4…10, y 0…6, z −10…−4) | 8.H1, 8.H4, 8.H5 | ta sama kolejność wokseli we wszystkich trzech |
| 126 kolizji w 63 wokselach (warstwy 67 / 44 / 15); wskaźnik 1,5, chi-kwadrat 93 | 8.H1 | stałe |
| 30 przenikań w Warsztacie (7 par + 16 pojedynczych); R = 0,85 | 8.H2 | stałe |
| 60 przycięć wokół 4 stołów Warsztatu + 12 losowych | 8.H3 | stałe |
| Średni czas klatki w 63 wokselach Areny; średnia 16,37 ms, odchylenie 1,438 | 8.H4, **8.H5** (te same wartości — import z modelu 8.H4) | stałe |
| Próbki stref 12 + 12 sesji przed/po przebudowie Tarasu (po 60 próbek) | 8.H6 | stałe |
| Pozycje głowy przy konsoli, 15 + 15 sesji | 8.H7 | stałe |
| 30 kierunków patrzenia przy wejściu do Areny | 8.H8 | stałe |
| 12 graczy z premiery (dni do odejścia, „+” urwani) | 8.I1 | stałe |
| 8 + 8 graczy 1.5 / 1.6 (ręczna tabela log-rank); kohorty 200 + 200 | 8.I2 | stałe / z ziarna |
| Czas do odejścia: Weibull, kształt 0,7, skala 12 dni; dołączenia w 30 dniach, eksport w dniu 30 | 8.I1 (piaskownica), 8.I2 (kohorty), 8.I3 (kohorta 300) | jeden generator, różne mnożniki ryzyka |
| 12 średnich sesji Holu (średni sprzęt, 1.6); średnia 12,75, G = 2,60 | 8.J1 | stałe |
| Pojedyncze czasy klatki `12 + logarytmiczno-normalna (mediana 4, rozrzut logarytmu 0,6)` | 8.J1 (pułapka 1, zad. 3) | ten sam model co 1.6 |

Wspólna skala świata: czas klatki sesji 12,5 ms × mnożnik sprzętu (`BASE_FRAME_MS`, `FRAME_FACTOR`), rozrzut średnich sesji `SESSION_FRAME_LOG_SD` 0,12; strefy i ich bryły z `ZONES` / `zoneBox`. Dane kroków są stałymi w `model.ts`; od ziarna zależą tylko tasowania, symulacje „N światów”, kohorty 8.I2–8.I3 i piaskownice.

## Wspólne znaczenie kolorów
- **Wszędzie:** `blueSoft` = świat bez efektu (histogramy symulacji i tasowań, koperta, niepewność); `accent` = wynik z danych, ogon, odczyt skali; szary (`muted`) = odczyt, który tu nie pasuje / wygaszony po poprawce.
- **Przed = niebieski, po = pomarańczowy** wszędzie, gdzie porównujemy dwie grupy: 8.H6, 8.H7, 8.I2 (1.5 / 1.6), 8.I3 — zgodnie z 7.1 i tabelami B–C.
- **Wartości w przestrzeni (8.H4, 8.H5):** pomarańczowy = wolniej niż średnia / gorący punkt, niebieski = szybciej / zimny punkt.
- **Zdarzenia (8.H1–8.H3, 8.H8):** niebieski = zdarzenia / kierunki z danych; pomarańczowy = wyróżnione (woksele z nadwyżką, bliskie pary, sąsiedzi w kuli).
- **Czas do zdarzenia (8.I1):** pomarańczowy = odejście (jak awaria w 2.4), niebieski = gracz w obserwacji.
- **Odstające (8.J1):** niebieski = sesja, pomarańczowy = podejrzana (jak kropki poza płotkami w 1.6).

## Powiązania z innymi częściami
- **Zakładamy:** 1.6 (reguły odstających), 1.14–1.15, 2.12, 3.5–3.6, 3.12, 3.14, 3.16, 3.18, 4.17, 5.12, 5.18–5.19, 6.3, 6.5, całą część 7 oraz układ karty 8.A1. Tylko 8.H1–8.H3 wymagają w spisie 3.6; 8.H6 — 7.1; 8.J1 — 1.6.
- **Zapowiadamy:** 12.1 (pseudoreplikacja), 12.2–12.4 (mapy, ekspozycja, iloraz map), 12.6–12.8 (trajektorie), 12.9 (statystyka kierunków), 12.10–12.11; 11.4, 11.11 (przed/po w kohortach — 8.I3 krok 5); 9.4 (ta sama idea „przy pozostałych stałych” co w 8.I3); 10.6 (anomalie w czasie, 8.J1); 14.x — odnośniki w ściągach.

## Funkcje potrzebne z `src/stats` i `src/world` (stan sprawdzony w kodzie — wszystkie istnieją)
- **htest-spatial.ts:** `quadratCountTest`, `clarkEvans`, `nearestNeighborDistances`, `ripleyK`, `moransI`, `getisOrdGiStar`, `densityMapComparison`, `hotellingT2`, `energyDistanceTest`, `rayleighTest`.
- **spatial.ts:** `clarkEvansCorrected`, `ripleyKCorrected`, `gridAdjacencyWeights`, `makeGrid`, `effectiveSampleSizeMoran`, `exposureRateMap`, `compareDensityMaps`, `gridClusters`, `sessionMaps`, `densityMap`.
- **circular.ts:** `yawPitchToVector`, `resultant`, `sphericalMean`, `meanResultantLength`.
- **htest-survival.ts:** `kaplanMeier`, `logRankTest`, `coxRegression`, `grubbsTest`; **survival.ts:** `survivalAt`, `naiveRetention`, `medianSurvival`, `censorAtHorizon`, `compareSurvivalAt`.
- **htest-multiple.ts:** `adjustPValues`; **htest-core.ts:** `invertMatrix`; **dist.ts:** `chi2Sf`, `chi2Cdf`, `fSf`, `tSf`, `tQuantile`, `poissonPmf`, losowanie Weibulla i logarytmiczno-normalnego; **describe.ts:** `zScores`, `robustZScores`, `boxplotStats`, `mad`.
- **world/space.ts:** `zoneBox`, `makeVoxelGrid`, `countInVoxels`, `randomPointInBox`, `hotspotField`, `linearField`, `fieldOnVoxels`, `randomUnitVector`, `randomVonMisesFisher`, `vonMisesFisherMeanLength`; **world/events.ts:** `homogeneousPoissonEvents`, `clusteredEvents`, `regularEvents`, `fieldPoissonEvents`, `generateBeforeAfterPositions`; **world/selection.ts:** `censorAtCutoff`.
- Funkcje lokalne w `model.ts` lekcji (nie w stats): `grubbsCritical(n, alpha)` (8.J1), wartości własne 3 × 3 metodą Jacobiego (8.H7), generator kohort z mnożnikami ryzyka (8.I2–8.I3).

## Życzenia do silnika
Brak. Wszystko mieści się w tym, co silnik potrafi. Obejścia opisane w kartach: elipsoida w 8.H7 jako trzy obręcze (`lines`); kule w 8.H3 jako półprzezroczyste sfery istniejących aktorów; ciężkie symulacje (8.H3: 99 rozsiań × 1 770 par × 12 promieni; 8.H6, 8.J1 pułapka 1) liczone porcjami w akcjach.

## Odstępstwa od planu i uwagi
- **8.H4:** plan mówi „wartość strefy kontra średnia sąsiadów”; sześć stref to za mało na sensowny test sąsiedztwa, więc karta używa 63 wokseli Areny (wartość woksela kontra średnia sąsiadów) — idea bez zmian.
- **8.H4, 8.H7, 8.H8:** spis nie podaje wymagań wstępnych; karty zakładają odpowiednio 5.19, 3.18 i 0.2 / 4.17 (wpisane w nagłówkach).
- **8.I3:** plan „idea i odczyt” — karta nie wyprowadza wiarygodności częściowej; Python przez `lifelines` lub `statsmodels`, w BigQuery tylko przygotowanie tabeli (BigQuery ML nie ma modelu Coxa).
- **8.I3:** jako jedyna karta części nie ma zadania stałego 3 (manipulacja): łamanie proporcjonalnych ryzyk pokazuje pułapka 2 z przełącznikiem, a trzecim zadaniem jest wybór poprawnego odczytu tabeli — odczyt jest celem karty „idea i odczyt”. Do rozważenia przez nadzorującego: zamiana zadania 3 na manipulację przełącznikiem „wpływ zanika po 7 dniach”.
- **8.J1:** linijka planu jest przestrogą („wymaga normalności — lepsze reguły odporne z 1.6”); karta pokazuje test na jego jedynym sensownym polu (średnie sesji) i obie granice: długi ogon (pułapka 1, zadanie 3) i maskowanie (pułapka 2). Python nie ma gotowej funkcji w scipy — w ściądze rachunek ręczny ze `scipy.stats.t`.
- Terminy „poprawka skupiskowa” (8.H6) i „gorący punkt” (5.18) mają w kompendium jedno znaczenie każdy — 8.H5 dokłada tylko „zimny punkt”.
