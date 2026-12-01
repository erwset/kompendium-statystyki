# Część 1 — Statystyka opisowa: przegląd

Specyfikacje lekcji: `docs/specs/1.1.md` … `docs/specs/1.16.md`. Ten plik zbiera to, co wspólne: kolejność i nić przewodnią, właścicieli terminów, wspólne dane i kolory, powiązania z innymi częściami, potrzeby wobec `src/stats` i `src/world` oraz odstępstwa od planu.

## Kolejność i nić przewodnia

Część odpowiada na jedno pytanie analityka: **jak streścić dane telemetrii liczbą albo obrazem, nie kłamiąc**. Każda lekcja dokłada jedno narzędzie i jedną granicę, za którą to narzędzie zawodzi; granica jednej lekcji jest pytaniem następnej.

| Lekcja | Pytanie lekcji | Co dokłada | Granica → kto ją naprawia |
|---|---|---|---|
| 1.1 Średnia `R` `[3D]` | Co jedna dwugodzinna sesja robi ze średnią? | średnia jako punkt równowagi, odchylenie od średniej, średnia bieżąca | jedna wartość przesuwa średnią → 1.2, 1.3 |
| 1.2 Mediana i percentyle `R` | Jak długo trwa klatka w najgorszych chwilach? | szereg, mediana, percentyl z interpolacją, ile danych na p99 | percentyle różnych narzędzi i zbiorów → 1.8 |
| 1.3 Średnia kontra mediana `R` | Którą liczbę wpisać do raportu o czasie ładowania? | wybór miary do pytania, średnia ucinana i winsoryzowana | położenie bez rozrzutu → 1.4 |
| 1.4 Rozrzut `R` | Dlaczego w Arenie szarpie, skoro średnia ta sama? | rozstęp, wariancja, odchylenie, IQR, MAD | mała próba zaniża wariancję → 1.5 |
| 1.5 Dlaczego n − 1 `P` | Dlaczego mała próba zaniża rozrzut? | obciążenie, stopnie swobody | — (pogłębienie) |
| 1.6 Wykres pudełkowy `R` | Które pomiary odstają — i co z nimi zrobić? | pudełko, płotki, wynik z, odporny wynik z, maskowanie | reguły zakładają jeden garb → 1.7 |
| 1.7 Kształt rozkładu `P` | Co ukrywa jedna średnia czasu klatki? | skośność, ciężkość ogona, rozkład dwugarbny, mieszanka | kształt widać, ale jak porównać dwa zbiory? → 1.8 |
| 1.8 Dystrybuanta empiryczna i QQ `P` | Średnia ta sama — czy build naprawdę nic nie zmienił? | schodki „ile poniżej x”, odczyt percentyla, wykres kwantyl–kwantyl | kolumny w różnych jednostkach → 1.9 |
| 1.9 Standaryzacja `R` | Co było bardziej nietypowe: klatka czy ładowanie? | wspólna skala „ile odchyleń”, grupa odniesienia | dwie kolumny naraz → 1.10 |
| 1.10 Kowariancja, korelacja `R` `[3D]` | Czy więcej obiektów w kadrze znaczy wolniejszą klatkę? | wykres punktowy, kowariancja z prostokątów, korelacja = średni iloczyn wyników z | zależność wygięta → 1.11; przyczyna → 11.1 |
| 1.11 Korelacja rangowa `P` | Zależność jest pewna, a korelacja tylko 0,58? | rangi, Spearman, Kendall, zależność monotoniczna | — (pogłębienie) |
| 1.12 Tabele krzyżowe `R` | Połowa przycięć to średni sprzęt — więc to jego naprawiać? | odsetek z całości / wiersza / kolumny, mozaika, stosunek, punkt procentowy, tempo na godzinę | odsetki grup składają się w całość wagami → 1.13 |
| 1.13 Średnia ważona `R` | Trzy zespoły, jedne dane, trzy średnie — kto się pomylił? | średnia ważona, waga, średnia ze średnich; po próbkach / sesjach / użytkownikach | wagi zmieniają się w czasie → 1.14 |
| 1.14 Paradoks Simpsona `R` `[3D]` | Lepiej na każdym sprzęcie, gorzej razem? | warstwy, efekt składu, porównanie przy tym samym składzie | jak wyrównywać skład → 11.11, 11.12 |
| 1.15 Dane przestrzenne `R` `[3D]` | Gdzie w Arenie naprawdę stoją gracze? | środek ciężkości, elipsoida rozrzutu, woksel, gęstość jądrowa 1D → 2D → 3D | rozmiar woksela i przesunięcie siatki → 5.18; normalizacja → 12.2 |
| 1.16 Dane w czasie `R` | Jak wygładzić wykres, żeby zostało to, co ważne? | szereg czasowy, rytm tygodniowy i dobowy, średnia krocząca, wygładzanie wykładnicze | czy zmiana jest prawdziwa → 7.1, 11.7; opóźnienie → 10.3 |

Trudność: 1.1–1.6 liczą jedną kolumnę ręcznie na 5–20 liczbach; 1.7–1.9 przechodzą do kształtu i porównań zbiorów; 1.10–1.11 do dwóch kolumn; 1.12–1.14 do grup i wag (tu pojawia się pierwsza poważna pułapka przed/po — Simpson); 1.15–1.16 przenoszą wszystko do przestrzeni i czasu. Lekcje P (1.5, 1.7, 1.8, 1.11) można pominąć bez utraty ciągłości rdzenia, ale 1.8 jest potrzebna do QQ w 3.9 i 8.E, a 1.7 („mieszanka”, „ciężkość ogona”) — w 1.14, 2.14, 3.17.

Wspólne zasady części: odchylenie i wariancja dzielą przez liczbę (ddof 0) w lekcjach 1.4, 1.6, 1.9, 1.10 (1.5 wyjaśnia, kiedy przez liczbę − 1); percentyle interpolacją jak numpy (1.2), schodki jako „najbliższe miejsce” (1.8).

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja | Uwagi |
|---|---|---|---|
| odchylenie od średniej, średnia bieżąca, wartość odstająca | deviation, running mean, outlier | 1.1 | **konflikt:** spec 2.14 wpisuje „średnią bieżącą” jako swoją — 2.14 ma tylko używać |
| mediana, percentyl, kwartyl, kwantyl | median, percentile, quartile, quantile | 1.2 | |
| miara odporna, średnia ucinana, średnia winsoryzowana | robust statistic, trimmed mean, winsorized mean | 1.3 | |
| rozrzut, rozstęp, wariancja, odchylenie standardowe, IQR, MAD, wartość bezwzględna | spread, range, variance, SD, IQR, MAD, absolute value | 1.4 | |
| obciążenie, stopnie swobody | bias, degrees of freedom | 1.5 | 5.2 i 6.4 używają „obciążenia” |
| wykres pudełkowy, płotek, wąs, reguła 1,5 × IQR, wynik z, odporny wynik z, maskowanie | box plot, fence, whisker, 1.5 IQR rule, z-score, robust z-score, masking | 1.6 | |
| skośność, rozkład prawoskośny, ciężkość ogona, kurtoza, rozkład dwugarbny, mieszanka | skewness, right-skewed, tail heaviness, kurtosis, bimodal, mixture | 1.7 | 3.17 rozwija mieszanki (używa hasła) |
| dystrybuanta empiryczna, wykres kwantyl–kwantyl, krótki ogon | ECDF, Q–Q plot, light tail | 1.8 | „dystrybuanta” (teoretyczna) to osobne hasło 3.8 |
| standaryzacja, grupa odniesienia | standardization, reference group | 1.9 | **konflikt nazw:** plan 11.11 mówi „standaryzacja” o przeliczeniu na wspólny skład — tam ma być „wyrównanie składu” / „porównanie przy stałym składzie” (inne `id`) |
| kowariancja, korelacja (Pearsona), wykres punktowy | covariance, correlation, scatter plot | 1.10 | 2.10, 3.18, 9.x używają |
| ranga, korelacja Spearmana, korelacja Kendalla, para zgodna, zależność monotoniczna | rank, Spearman’s rho, Kendall’s tau, concordant pair, monotonic | 1.11 | 8.D używa |
| tabela krzyżowa, liczby brzegowe, odsetek z wiersza, odsetek z kolumny, mozaika, stosunek, punkt procentowy, tempo, czas obserwacji | contingency table, marginal totals, row/column percentage, mosaic plot, ratio, percentage point, rate, exposure | 1.12 | **konflikt:** spec 6.6 wprowadza „czas obserwacji (exposure)” — ma tylko używać; „tabela 2×2” (2.4) to szczególny przypadek tabeli krzyżowej — niech definicja 2.4 do niej odsyła; „intensywność” (3.6) to teoretyczny odpowiednik tempa — osobne hasło, warto je powiązać |
| średnia ważona, waga, średnia ze średnich | weighted mean, weight, mean of means | 1.13 | 5.9 („waga = 1 / szansa wylosowania”) dopisuje się do hasła „waga” |
| paradoks Simpsona, efekt składu, warstwa | Simpson’s paradox, composition effect, stratum | 1.14 | **konflikty:** spec 2.5 wprowadza „efekt składu”, spec 5.7 „warstwę” — obie lekcje są później w kolejności czytania, mają używać hasła z 1.14 (5.7 może dopisać kontekst próbkowania) |
| środek ciężkości, elipsoida rozrzutu, macierz kowariancji, woksel, gęstość jądrowa, szerokość wygładzania | centroid, covariance ellipsoid, covariance matrix, voxel, KDE, bandwidth | 1.15 | spec 3.6 używa „woksela” (OK); „gęstość jądrowa” ≠ „gęstość prawdopodobieństwa” (2.11) — osobne `id` |
| szereg czasowy, rytm tygodniowy, rytm dobowy, profil dobowy, średnia krocząca, okno, wygładzanie wykładnicze | time series, weekly / daily seasonality, daily profile, moving average, window, exponential smoothing | 1.16 | spec 3.12 używa „rytmu”; 10.1 nie wprowadza ich ponownie (dokłada trend i rozkład szeregu); „trend” i „opóźnienie” zostają dla 10.1 / 10.3 |

Terminy z części 0 używane w całej części: średnia, suma, liczebność, oszacowanie (0.1); zmienna, odsetek, rodzaje danych (0.2); jednostka analizy, próbka, agregacja (0.3); histogram, koszyk, rozkład, garb, szum (0.4); skala logarytmiczna, długi ogon (0.5).

## Wspólne dane

- **Czasy klatki** z modelu `BASE_FRAME_MS × obciążenie strefy × mnożnik sprzętu` (`zoneFrameMs`): Arena 25 / 20 / 16 ms (słaby / średni / mocny), Hol 15,6 / 12,5 / 10, Galeria 17,2 / 13,75 / 11, Warsztat 19,5 / 15,6 / 12,5. Lekcje 1.4, 1.7, 1.9, 1.13, 1.14 biorą stąd liczby; liczby w zadaniach z innych stref — też stąd.
- **Czasy klatki z długim ogonem:** 12 ms + część logarytmiczno-normalna (mediana 4, rozrzut 0,6) — 1.2, 1.6, 1.8 (prawda: mediana 16,0; p95 22,7; p99 28,2 ms). Zestaw 20 pomiarów z 1.2 wraca w 1.6 i 1.8 (jako build 1.4).
- **Czasy ładowania:** logarytmiczno-normalne, mediana 3 s, rozrzut 0,8 — 1.3, 1.7, 1.9.
- **Świat dwóch klas w Arenie** (słaby 40%, 25 ± 2 ms; mocny 60%, 16 ± 2 ms; całość 19,6 ± 4,84 ms) — 1.7 i pułapka 2 w 1.9; świat Simpsona (`DEFAULT_SIMPSON`) — 1.14.
- **Pary (x, y):** `generateRelatedPair` (obiekty w kadrze × czas klatki) — 1.10, 1.11; czwórka Anscombe’a przebrana na obiekty i ms — 1.10.
- **Szeregi:** `generateSeries` z `SERIES_PRESETS.deploy` (skok −1,8 ms w dniu 28) — 1.16; ten sam „build 1.5 i −1,8 ms” co w pytaniu 7.1, celowo.
- **Pozycje:** Arena z balkonem (dwa skupiska jedno nad drugim) — 1.15, dane w `model.ts` lekcji.
- Liczby w krokach są stałe albo dokładne (tryb `exact`, szum kwantylowy, część przewidywalna szeregu); losowanie służy pokazom, piaskownicy i zadaniom-predykcjom. Każde zdanie o wyniku losowania — „zwykle …”, sprawdzone na wielu ziarnach (zakresy podane w specyfikacjach).

## Wspólne znaczenie kolorów w części 1

- `accent` = **średnia** w każdej postaci: punkt podparcia (1.1, 1.13), trójkąt średniej (1.2–1.9, 1.14), środek chmury (1.10), środek ciężkości (1.15), linia średniej kroczącej (1.16).
- Przerywana `ink` = **miara pozycyjna** (mediana, kwartyl, percentyl, próg) — 1.2, 1.3, 1.6, 1.7, 1.8.
- Niebieski / pomarańczowy:
  - domyślnie: zwykły / wyróżniony (przesuwany klocek 1.1, sesja zgłoszona 1.9, pomiar za percentylem 1.2);
  - **przed / po** (buildy 1.4 / 1.5 w 1.8, przed / po w 1.14) — zgodnie z 7.1;
  - **gładko / przycięcie** (1.12) — zgodnie z 2.1;
  - **podział tylko według sprzętu:** słaby = pomarańczowy, mocny = niebieski (1.7, pułapka 1 w 1.10). Gdy na scenie jest i przed/po, i sprzęt (1.14), kolory biorą przed/po, a sprzęt przechodzi na położenie (warstwa w głąb);
  - **znak** (1.10): pole dodatnie niebieskie, ujemne pomarańczowe.
- `muted` = prawda / odniesienie (przekątna QQ w 1.8, część przewidywalna szeregu w 1.16).

## Powiązania z innymi częściami

- **Zakładamy z części 0:** czytanie wzoru i Σ (0.1), rodzaje danych i odsetek jako średnią z zer i jedynek (0.2 — potrzebne w 1.12, 1.13, 1.14), jednostkę analizy i poziomy tabel (0.3 — 1.13), histogram i koszyk (0.4 — 1.7, 1.15 jako woksel), długi ogon i skalę logarytmiczną (0.5).
- **Zapowiadamy:**
  - część 2: 1.12 → 2.4 (odsetki z wiersza i kolumny jako szanse warunkowe — 2.4 powinna odwołać się do tabeli z 1.12), 1.14 → 2.5 (efekt składu w szansach), 1.10 → 2.13 (rozkład łączny), 1.1 → 2.9 (punkt podparcia), 1.1 → 2.14 (średnia bieżąca);
  - część 3: 1.7 → 3.17 (mieszanki), 1.8 → 3.8–3.9 (dystrybuanta, QQ względem dzwonu), 1.9 → 3.9 (wynik z), 1.10 / 1.15 → 3.18 (elipsoida), 1.9 / 1.11 → 3.20 (przekształcenia);
  - część 5: 1.13 → 5.9 i 5.15 (wagi, zapis co klatkę), 1.14 → 5.7 (warstwy), 1.15 → 5.17–5.18 (woksele);
  - część 6–8: 1.2 / 1.8 → 6.7 (przedziały dla percentyli), 1.12 → 6.6 (przedział dla odsetka i tempa), 1.8 → 5.23 (Kołmogorow–Smirnow), 1.11 → 8.D;
  - część 9–12: 1.10 → 9.1, 9.5; 1.14 → 11.4, 11.11, 11.12; 1.16 → 10.1, 10.3, 10.6, 10.8, 11.7; 1.15 → 12.2–12.4; 1.13 → 12.8 (średni FPS).

## Potrzebne z `src/stats` i `src/world`

Wszystko poniżej już istnieje (stan z 2026-11-11), chyba że zaznaczono inaczej.
- `src/stats/describe.ts`: `sum`, `mean`, `median`, `percentile`, `sortedCopy`, `runningMean`, `variance`/`varianceSample`/`variancePopulation`, `sd`/`sdPopulation`, `range`, `quartiles`, `iqr`, `mad`, `zScores` (z ddof 0), `robustZScores`, `standardize`, `unstandardize`, `trimmedMean`, `winsorizedMean`, `skewness`, `kurtosis`, `boxplotStats`, `histogram`, `ecdf`, `ecdfAtSorted`, `quantileFromEcdf`, `qqTwoSamples`, `qqTheoretical`, `plottingPositions`, `covariance` (ddof 0), `pearson`, `ranks`, `spearman`, `kendallTauB`, `crossTable`, `weightedMean`, `groupMeans`, `meanOfGroupMeans`, `movingAverage` (wsteczne i wyśrodkowane), `exponentialSmoothing`, `timeBinMeans`, `cyclicMeans`, `centroid`, `covarianceMatrix`, `spreadEllipsoid`, `voxelCounts`, `kde1d`, `kdeNd`, `silvermanBandwidth`.
- `src/stats/dist.ts`: `normalQuantile`, losowanie normalne i logarytmiczno-normalne, `multivariateNormalDist`; `src/stats/prob.ts`: `normalCdf`.
- `src/world`: `zoneFrameMs`, `ZONES`, `zoneBox` (space.ts), `drawCategories` / `drawFlags` (util.ts, tryb `exact`), `generateRelatedPair`, `relatedPairTruth`, `ANSCOMBE_QUARTET`, `generateObservationLevels`, `generateSimpson`, `simpsonTruth`, `generateMixture` / `mixtureTruth` (1.7), `generateSeries`, `SERIES_PRESETS`, `WEEKLY_PATTERN`, `DAILY_PATTERN`, `generateHourlySessions`; generator czasów klatki z długim ogonem i czasów ładowania (1.2, 1.3, 1.7).
- **Do dopisania (świat):** (1) wariant `generateSimpson` z szumem kwantylowym (średnie komórek dokładne przy każdym ziarnie) — 1.14; (2) para „trzy klasy sprzętu, niezależne wewnątrz klas” do pułapki 1 w 1.10 (albo lekcja zbuduje ją w `model.ts`); (3) pozycje w Arenie z balkonem (mieszanka dwóch dzwonów 3D) — 1.15 (może być w `model.ts`). Żadne z nich nie blokuje budowy: każdą rzecz lekcja może złożyć z istniejących losowań.

## Życzenia do silnika

Brak koniecznych — wszystkie sceny części da się zbudować z istniejących aktorów (`blocks`, `lines`, `axis`, `labels`, `plane`, nakładki `table`). Ograniczenia, które specyfikacje już uwzględniają: linie do ok. 2000 punktów (schodki 1000 pomiarów w 1.8 — rzadziej próbkowane), brak obrotu klocków (belki 1.1 i 1.13 — pozycje na nachylonej linii), brak powierzchni i brył (góra gęstości w 1.10 i gęstość 3D w 1.15 — słupki i półprzezroczyste klocki; elipsoida w 1.15 — trzy elipsy z linii).

## Odstępstwa od planu i decyzje

- **1.6 / 1.9:** „wynik z” wprowadza 1.6 (pierwsza w kolejności, potrzebuje go do reguły odstających); 1.9 przejmuje „standaryzację całego zbioru” i grupę odniesienia, a pułapki przenosi na kształt (długi ogon) i wybór grupy.
- **1.8:** porównanie dwóch buildów (ta sama średnia, różny kształt) jako oś lekcji — plan wymienia tylko schodki i QQ; zadanie główne (p95 ze schodków, długi ogon na QQ) bez zmian.
- **1.10:** „góra gęstości” to słupki 2D-histogramu (silnik nie ma powierzchni); czwórka Anscombe’a przebrana na obiekty w kadrze i ms (przesunięcie y nie zmienia korelacji).
- **1.11:** tytuł-pytanie zawiera liczbę z danych (ok. 0,58) — jeśli ziarno domyślne da inną, autor zmienia tytuł (opisane w spec).
- **1.12:** tabela z flagą „przycięcie” budowana z `drawCategories`/`drawFlags` w trybie dokładnym, a nie z `generateSessions` (tam flaga to awaria, a temat awarii × sprzętu należy do 2.4 — tu celowo inna zmienna).
- **1.13:** belka płaska (plan nie oznacza [3D]); próbka = pomiar co sekundę, nie co klatkę (zapis co klatkę to 5.15, tu tylko pułapka).
- **1.14:** szum kwantylowy zamiast losowego w krokach i zadaniach (próg paradoksu musi wychodzić dokładnie); kolor niesie przed/po, sprzęt niesie położenie w głąb.
- **1.15:** „1D → 2D → 3D” zrealizowane tak, że mapa 2D (z góry) celowo zawodzi — dwa skupiska leżą jedno nad drugim (balkon), więc trzeci wymiar niesie treść; Arena dostaje balkon (geometria tylko w scenie lekcji, świat nie musi go znać).
- **1.16:** szereg z `SERIES_PRESETS.deploy` (8 tygodni, skok w dniu 28); lekcja tylko opisuje — o tym, czy skok jest prawdziwy, decydują 7.1 i 11.7.
- **Ściągi:** w nowych specyfikacjach (1.8–1.16) tylko Python i BigQuery (rezygnacja z C#); w 1.1–1.7 pozycje C# zostały i autor może je pominąć (pole `csharp` w `Sheet` jest opcjonalne).
- **Do uzgodnienia z innymi częściami (konflikty właścicieli terminów, szczegóły w tabeli):** „średnia bieżąca” (2.14), „efekt składu” (2.5), „warstwa” (5.7), „czas obserwacji” (6.6), „standaryzacja” w znaczeniu wyrównania składu (11.11).
