# Część 8 F–G — Katalog testów: zależność; kolejność, czas, losowość ciągu. Przegląd specyfikacji

Dwanaście kart-lekcji: tabela F (`8.F1.md` … `8.F5.md`) i tabela G (`8.G1.md` … `8.G7.md`). Wszystkie sceny płaskie (plan nie oznacza w F i G żadnej sceny `[3D]`). Ściągi: Python i SQL (BigQuery); C# jest tylko w 8.F1 (napisanej przed zmianą zakresu) — w nowych kartach go nie ma.

## Stała budowa karty
Jak w częściach 8 A–E (`czesc-8AB.md`, `czesc-8CDE.md`): **pytanie → dane wejściowe → miara testowa słownie → świat „bez efektu” → algorytm krok po kroku → założenia → pułapki → wielkość efektu → odpowiednik symulacyjny → kod**. Nakładka „karta testu” (`TableOverlay`, `corner`) wypełniana w krokach. Pierwszy krok zawsze „Pytanie i dane wejściowe” z szarym odczytem testu, który tu nie pasuje (Pearson w 8.F2/8.F3, chi-kwadrat w 8.G1, przedział naiwny w 8.G2, linia trendu z arkusza w 8.G4, test t na połówkach w 8.G6, test średnich w 8.G7); ostatni — odpowiedź z wielkością efektu w jednostkach (ms, s, gracze). Trzy zadania stałe „(stałe 1/2/3)”: (1) policz miarę ręcznie na małym zbiorze, (2) znajdź błąd w notatce (4 zdania, 2 błędne), (3) manipulacja: złam założenie suwakiem o 5 ustawieniach, warunek „najmniejsze / pierwsze ustawienie, przy którym…”, odsetki z akcji na wspólnych liczbach losowych (wartości offline w specyfikacjach). Karty R i P dokładają predykcję, wybór albo dobór metody.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 8.F1 Pearson | R | 12 sesji, korelacja 0,61 — związek czy przypadek? | tasowanie jednej kolumny, `t = r × √((n − 2)/(1 − r²))`, przedział Fishera |
| 8.F2 Spearman, Kendall | R | Pearson mówi „nic”, wykres mówi „rośnie” | ta sama maszyna na rangach; S Kendalla i jego rozrzut; „zależność rosnąca” |
| 8.F3 Permutacyjny zależności | R | Korelacja zero, a w środku Tunelu klatka zwalnia | dowolna miara ustalona z góry (eta kwadrat po odcinkach); wymienialność jako jedyne założenie |
| 8.F4 Punktowo-dwuseryjna | D | Awaria tak/nie i czas klatki | korelacja z 0/1 = test t; zależność od udziału „tak” |
| 8.F5 Mantel | D | Bliskie sondy, podobne czasy klatki? | macierze odległości; tasujemy jednostki, nie pary |
| 8.G1 Serie | R | Przycięcia chodzą stadami? | liczba serii, średnia i rozrzut przy losowej kolejności, dwie strony (skupianie / naprzemienność) |
| 8.G2 Autokorelacja, Ljung–Box | R | 60 minut — czy to 60 pomiarów? | autokorelacja, opóźnienie, korelogram, Q; skutek: efektywna liczebność |
| 8.G3 Durbin–Watson | P | Prosta przez 40 minut — czy reszty pamiętają? | DW na resztach; za wąski przedział nachylenia; gęstszy zapis ≠ więcej informacji |
| 8.G4 Mann–Kendall | R | Ładowanie Tarasu wydłuża się z tygodnia na tydzień? | Kendall z czasem jako x; trend monotoniczny; nachylenie Sena |
| 8.G5 ADF, KPSS | D | Czas klatki wraca do poziomu, liczba graczy błądzi? | dwie odwrotne hipotezy; szereg stacjonarny / błądzący; mała moc |
| 8.G6 CUSUM, Pettitt | R | Cichy hotfix — czy i kiedy? | suma skumulowana, punkt zmiany, data z niepewnością |
| 8.G7 Chow | P | Średnia ta sama, a build 1.6 coś zmienił? | jedna prosta kontra dwie w znanej dacie; F z sum reszt |

Nić przewodnia:
- **F = jedna maszyna, różne miary.** 8.F1 buduje „świat bez związku” przez tasowanie jednej kolumny; 8.F2 wkłada do tej maszyny rangi (odporność na jedną sesję z doczytywaniem), 8.F3 — dowolną miarę dobraną do pytania (garb w Tunelu, którego nie widzi ani Pearson, ani rangi), 8.F4 pokazuje, że dla kolumny tak/nie ta sama korelacja jest testem t, a 8.F5 przenosi tasowanie z wierszy na jednostki, gdy dane są parami (macierze odległości). Motyw F: **co tasujemy** — kolumnę (F1–F3), sondy, nie pary (F5); i **czego nie wolno tasować** — sesji tego samego gracza (F3 zad. 3), dni dwóch dryfujących szeregów (F3 pułapka 2).
- **G = kolejność niesie informację.** 8.G1 liczy samą kolejność dwóch rodzajów zdarzeń; 8.G2 mierzy pamięć szeregu liczb (autokorelacja) i pokazuje jej koszt; 8.G3 robi to samo dla reszt prostej; 8.G4 pyta o kierunek (trend), 8.G5 — o to, czy szereg w ogóle ma poziom, 8.G6 — o jedną zmianę poziomu w nieznanej chwili, 8.G7 — o zmianę zależności w znanej chwili. Każda karta G odpowiada na inne pytanie przed/po: „czy kolejność jest losowa”, „czy minuty są niezależne”, „czy rośnie”, „czy ma poziom”, „czy i kiedy skoczyło”, „czy zmieniło się w dniu wdrożenia”.
- **Zadania stałe 3 — różne mechanizmy (nie dublować):** F1 bot daleko od chmury; F2 garb (nie-monotoniczność); F3 sesje jednego gracza (wymienialność); F4 różne rozrzuty przy różnych liczebnościach; F5 gorące miejsce w środku (odległość przestaje porządkować podobieństwo); G1 zmiana szansy w ciągu wieczoru (nie-stała szansa udaje skupianie); G2 skok poziomu udaje pamięć; G3 gęstszy zapis (próbkowanie w czasie); G4 szum z pamięcią udaje trend; G5 trend udaje błądzenie; G6 powolny trend udaje skok; G7 szukanie daty po danych.
- **Trudność:** F1–F3 i G1, G4 na kilkunastu–kilkudziesięciu liczbach i jednej maszynie tasowań; F4–F5 krótkie (D); G2 wprowadza nowy obiekt (korelogram) i rachunek efektywnej liczebności; G3, G7 (P) wymagają prostej regresji z 9.1–9.2; G5 (D) jest najbardziej abstrakcyjna — dlatego tylko idea i odczyt.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| test korelacji Pearsona, przekształcenie Fishera | Pearson correlation test, Fisher z-transformation | 8.F1 |
| test Spearmana, test Kendalla, S Kendalla | Spearman rank correlation test, Kendall tau test, Kendall's S | 8.F2 |
| miara związku, test permutacyjny zależności | measure of association, permutation test of association | 8.F3 |
| korelacja punktowo-dwuseryjna | point-biserial correlation | 8.F4 |
| macierz odległości, test Mantela | distance matrix, Mantel test | 8.F5 |
| seria, test serii Walda–Wolfowitza | run, Wald–Wolfowitz runs test | 8.G1 |
| autokorelacja, opóźnienie, korelogram, test Ljunga–Boxa | autocorrelation, lag, correlogram, Ljung–Box test | 8.G2 |
| statystyka Durbina–Watsona | Durbin–Watson statistic | 8.G3 |
| trend monotoniczny, test Manna–Kendalla, nachylenie Sena | monotonic trend, Mann–Kendall test, Sen's slope | 8.G4 |
| szereg stacjonarny, szereg błądzący, test ADF, test KPSS | stationary series, unit-root series, ADF test, KPSS test | 8.G5 |
| suma skumulowana, punkt zmiany, test CUSUM, test Pettitta | cumulative sum, change point, CUSUM test, Pettitt test | 8.G6 |
| test Chowa | Chow test | 8.G7 |

**Używane, wprowadzane wcześniej (najważniejsze):** korelacja, kowariancja, wykres punktowy (1.10); ranga, korelacja Spearmana i Kendalla, para zgodna, zależność monotoniczna (1.11); szereg czasowy (1.16); złudzenie gracza (2.1); błądzenie losowe, rozkład stacjonarny (2.16); rozkłady t, chi-kwadrat, F (3.16); test serii, korelacja kolejnych wyników (4.19); efektywna liczebność (5.8); przedział ufności (6.5); bootstrap blokowy (6.9); tasowanie, wymienialność, wartość p (7.1); jedno-/dwustronnie (7.4); wielkość efektu (7.5); wiele porównań (7.8); ogród ścieżek (7.9); założenie testu, równość rozrzutów (7.11); brak dowodu ≠ dowód braku (7.12); t Studenta / Welcha (8.B3–8.B4); Mann–Whitney (8.B5); suma kwadratów, statystyka F, eta kwadrat (8.D1). **Z części 9 (później w kolejności czytania!):** prosta regresji, przesunięcie, nachylenie, suma kwadratów reszt (9.1), reszta (9.2) — tylko w 8.G3 i 8.G7, bez wprowadzania.

## Terminy wprowadzone tu, choć ich „dom” jest w części 10 (prośba do architekta części 10)
Wcześniejsze specyfikacje odsyłały te pojęcia do części 10; w kolejności czytania karty F–G są pierwsze i bez nich nie da się ich zbudować — jak 8.B9 z regresją kwantylową. Karty wprowadzają termin jednym zdaniem, część 10 jest właścicielem treści i dopisuje się do hasła:
- **autokorelacja, opóźnienie, korelogram** — 8.G2 (6.9, 7.11, 5.8, 5.19 odsyłały „autokorelację w czasie” do 10.2; 10.2 rozwija efektywną liczbę obserwacji i ACF/PACF).
- **szereg stacjonarny, szereg błądzący** — 8.G5 (10.4 rozwija różnicowanie i pozorne korelacje).
- **suma skumulowana, punkt zmiany, test CUSUM** — 8.G6 (1.16 odsyłał punkt zmiany do 10.7, 5.23 sumę do 10.6). 10.6 wprowadza **kartę CUSUM** (alarm na żywo z celem i progiem — `cusumChart`) jako osobny termin; 10.7 rozwija wiele punktów zmiany i niepewność daty.
- **„opóźnienie” (lag) a „przesunięcie”:** w 8.G2 lag to **opóźnienie**, bo „przesunięcie” w 9.1 znaczy przesunięcie prostej (wyraz wolny), a w 4.7 / 8.B2 występuje w innych zestawieniach. Prośba do 10.3 („Wygładzanie i opóźnienie”): nazwać tamto zjawisko np. „opóźnienie wygładzenia” (smoothing lag) i powiązać z hasłem z 8.G2, a nie tworzyć drugiego znaczenia gołego „opóźnienia”.
- **trend** — w kompendium słowo potoczne (pilot 7.1); 8.G4 wprowadza węższy termin **trend monotoniczny**; składnik „trend” szeregu należy do 10.1.

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| 12 sesji Areny: obiekty (setki) × czas klatki; r = 0,609 | 8.F1 | stałe |
| 12 sesji Holu: gracze 4–26 × czas klatki, sesja 5 z doczytywaniem 38 ms; r 0,227, rho 0,790, tau 0,727 | 8.F2 | stałe |
| 25 sesji QA w Tunelu co 4 m (garb w środku); r = −0,007, eta kwadrat 0,822 | 8.F3, **8.F1 pułapka 2**, 8.F2 pułapka 2 | stałe (jeden zestaw, trzy lekcje) |
| 10 sesji Tarasu: awaria 4 / bez 6, czas klatki; r = 0,692, t = 2,71 | 8.F4 | stałe |
| 8 sond w Galerii (pozycje + czas klatki); Mantel r 0,440, p 2 100 / 40 320 | 8.F5 | stałe |
| 40 wejść do Tunelu, 16 przycięć, 13 serii | 8.G1 | stały ciąg |
| 60 minut czasu klatki w Arenie (pamięć 0,6); autokorelacja(1) 0,619, Q(10) 47,65 | 8.G2 | stałe |
| 40 minut Areny: gracze × czas klatki; DW 0,607 | 8.G3 | stałe |
| 16 tygodni ładowania Tarasu (awaria w tyg. 3); S = 80, Sen 0,045 s / tydz. | 8.G4 | stałe |
| 60 dni: czas klatki (stacjonarny) i aktywni gracze (błądzenie) | 8.G5 | stałe |
| 40 dni czasu klatki z cichą poprawką po dniu 26 (−0,93 ms) | 8.G6 | stałe |
| 40 sesji Areny przed/po buildzie 1.6 (proste 12,25 + 0,238x i 13,47 + 0,156x) | 8.G7 | stałe |

Wspólna skala świata: czas klatki 15–22 ms, odchylenie dnia / minuty ok. 0,5–0,9 ms — zgodnie z `DEFAULT_SERIES` (poziom 20 ms, szum 0,5) i częściami 7 i 8.A–E. Dane kroków są wszędzie stałymi w `model.ts` (wygenerowane raz z podanego mechanizmu i ziarna); od ziarna zależą tylko tasowania, akcje „1 000 światów” i piaskownice.

## Wspólne znaczenie kolorów
- **Wszędzie:** `blueSoft` = świat bez efektu (histogramy z tasowań, ścieżki z tasowań, pas korelogramu jako tło szare); `accent` = wynik z danych, ogony, wierzchołek, punkt zmiany; szary odczyt = test / miara, która tu nie pasuje.
- **Tabela F:** niebieski = sesja / para / sonda (dane); pomarańczowy = to, co wyróżnione w danych — sesja z doczytywaniem i pary niezgodne (8.F2, zgodnie z 1.11), „między odcinkami” (8.F3, zgodnie z 8.D1), awaria (8.F4, zgodnie z 2.4).
- **Tabela G:** zdarzenie „złe” pomarańczowe, „dobre” niebieskie: przycięcie / gładko (8.G1, jak 2.1); pary „później mniejsze” pomarańczowe, „później większe” niebieskie (8.G4, jak pary niezgodne / zgodne w 1.11 i 8.F2); **przed = niebieski, po = pomarańczowy** (8.G6, 8.G7 — jak 7.1 i tabele B–C); dane szeregu (linie, słupki korelogramu, reszty) niebieskie.

## Powiązania z innymi częściami
- **Zakładamy:** 1.10, 1.11, 1.16; 2.1, 2.8, 2.16; 3.16; 4.19; 5.8; 6.5, 6.9; całą część 7 (zwłaszcza 7.1, 7.4, 7.5, 7.8, 7.9, 7.11, 7.12); z 8.A–E: 8.B3–8.B5, 8.D1. 8.G3 i 8.G7 zakładają 9.1–9.2.
- **Zapowiadamy:** 9.1–9.3, 9.5 (prosta, reszty, niepewność nachylenia, diagnostyka — z 8.G3, 8.G7), 9.4 / 11.1 (wspólna przyczyna — z 8.F1, 8.F5); 10.1–10.4, 10.6, 10.7 (składniki, autokorelacja, stacjonarność, karty kontrolne, wiele punktów zmiany — z 8.G2, 8.G4–8.G6); 11.4, 11.7, 11.8, 11.14 (zagrożenia przed/po, przerwany szereg, różnica w różnicach, sprawdziany — z 8.G5–8.G7); 12.1 (pseudoreplikacja — z 8.F1, 8.F3); 8.H4 (I Morana — z 8.F5); 13.S6 (generator — z 8.G1).
- **Drzewo 7.14** kieruje do 8.G4 (trend w minutowym FPS) — karta 8.G4 w zadaniu 5 i założeniu (a) ostrzega, że minuty mają pamięć (8.G2), więc liczba punktów ma znaczenie.

## Czego część potrzebuje z `src/stats` i `src/world`
- **Już jest (sprawdzone w kodzie):** `htest-assoc.ts` — `pearsonTest`, `spearmanTest`, `kendallTest`, `kendallExactDistribution`, `pointBiserialTest`, `correlationPermutationTest` (z miarą jako funkcją), `mantelTest`, `runsTest`, `autocorrelation`, `ljungBox`, `durbinWatson`, `mannKendall` (z nachyleniem Sena), `adfTest`, `kpssTest`, `cusumTest`, `pettittTest`, `chowTest`; `timeseries.ts` — `acf`, `acfBands`, `ljungBoxTable`, `effectiveSampleSize`, `simulateAR1`, `randomWalk`, `cusumPath`, `meanShiftScan`, `blockBootstrapSeries`; `htest-effect.ts` — `etaSquared`, `sumsOfSquares`, `cohensD`; `htest-groups.ts` — `oneWayAnova`; `htest-two.ts` — `studentTTest`, `welchTTest`, `mannWhitneyU`; `htest-core.ts` — `leastSquares`; `models.ts` — `linearRegression`; `describe.ts` — `pearson`, `ranks`, `median`; `dist.ts` — `tSf`, `chi2Sf`, `fSf`, `normalSf`; `world` — `generateSeries` (`noiseAutocorrelation`, `trendPerDay`, `stepAt`, `stepSize`, `spikeCount`), `generateRelatedPair` (`linear`, `curvedIncreasing`, `uShape`, `none`), `zoneBounds`, `ZONES`.
- **Do dopisania (stats), małe:** `mantelTest` z opcją `exact` (pełny przegląd ułożeń dla ≤ 8–9 jednostek, 8.F5 krok 4); eksport rozkładu liczby serii (`runsProbability` jest wewnętrzne — potrzebne do słupków w 8.G1); ewentualnie `alternative: 'greater'` w mierze-funkcji `correlationPermutationTest` (jest — sprawdzić z eta kwadrat).
- **Do dopisania (świat), lokalnie w `model.ts` lekcji albo jako mały generator:** garb zależności i sesja z doczytywaniem (8.F2), gracze × sesje ze składnikiem gracza w dwóch kolumnach (8.F3), dwustanowy ciąg wejść z „lepkością” i zmianą szansy w czasie (8.G1), szum z pamięcią w czasie ciągłym dla różnych kroków zapisu (8.G3), gorące miejsce w hali (8.F5), krzywa zależności z innym zakresem cechy przed/po (8.G7).

## Życzenia do silnika
Brak. Wszystkie karty mieszczą się w tym, co silnik potrafi: kulki i słupki (`blocks`), linie (`lines`) — także 66–120 odcinków par i wiązki ścieżek z tasowań, osie, podpisy, prostokąty (`plane`) jako pasy i strefy, nakładki tabel `corner`, suwaki w krokach, predykcje (liczba, przedział, wybór). Ciężkie akcje (40 320 ułożeń w 8.F5, 4 000 światów w 8.G6, tasowania eta kwadrat w 8.F3) liczyć porcjami poza klatką, jak w 8.B2.

## Odstępstwa od planu i decyzje
- **8.F1 (poprawka liczby):** pułapka 2 podawała p = 0,98 dla r = −0,007 przy 25 sesjach; poprawnie p = 0,97 (t = −0,034) — poprawione w `8.F1.md`. Zestaw 25 sesji Tunelu jest zdefiniowany w 8.F3.
- **8.G3, 8.G7:** potrzebują prostej regresji i reszt z 9.1–9.2 (część 9 jest po części 8). Nie wprowadzają tych terminów; proponuję dopisać w registry.ts `req: ['8.G2', '9.2']` dla 8.G3 i `req: ['9.2', '8.D1']` dla 8.G7 (decyzja nadzorującego).
- **8.F5, 8.G1, 8.G2, 8.G4–8.G7:** spis nie podaje wymagań wstępnych; specyfikacje wymieniają, co zakładają (np. 8.G4 → 8.F2, 8.G6 → 8.B5); warto dopisać `req` (8.G4: `['8.F2']`, 8.G6: `['8.G2']`, 8.G5: `['8.G2']`).
- **8.G1:** „test serii” wprowadziła 4.19 (bity generatora); karta 8.G1 wprowadza słownikowo „serię” i nazwę „test serii Walda–Wolfowitza” (wersja dla dowolnych liczebności) — nie drugi termin o tym samym znaczeniu, tylko pełną nazwę karty. Dane 0/1 wymagają `threshold: 0.5` w `runsTest` (domyślna mediana usunęłaby zera).
- **8.G2:** zadanie 3 łamie „stały poziom” (skok udaje pamięć), bo „niezależność minut” jako założenie innych testów pokazała już 7.11 (szereg z pamięcią 0,8 → 53% fałszywych alarmów).
- **8.G5 (D):** liczby ADF / KPSS z implementacji wzorcowej w numpy (statsmodels niedostępny); karta używa prostego Dickeya–Fullera (bez opóźnionych zmian) w krokach, wersji rozszerzonej jako drugiego wiersza; autor sprawdza liczby z `adfTest` / `kpssTest`.
- **8.G6:** „karta CUSUM” (10.6) i „test CUSUM” (8.G6) to dwa różne terminy — pierwszy alarmuje na bieżąco z progiem, drugi wstecznie ocenia cały szereg.
- **8.F3:** linijka planu „dowolna miara związku” zrealizowana przez eta kwadrat po odcinkach ustalonych z góry (miara z 8.D1, zrozumiała bez nowych pojęć); korelacja odległości (distance correlation) pominięta jako zbyt abstrakcyjna — nie występuje w żadnej karcie.
- **Wznowienie po awarii:** `8.F1.md` z poprzedniego przebiegu była kompletna (wszystkie 12 sekcji) i została bez zmian poza poprawką p w pułapce 2; pozostałe jedenaście kart i ten przegląd napisane teraz.
