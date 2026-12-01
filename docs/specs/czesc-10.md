# Część 10 — Szeregi czasowe. Przegląd specyfikacji

Osiem lekcji (`10.1.md` … `10.8.md`). Scena [3D] tylko w 10.1 (warstwy składników w głąb sceny — tak oznacza plan); reszta płaska. Ściągi: Python i SQL (BigQuery), bez C#.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 10.1 Składniki szeregu | R [3D] | Z czego składa się wykres liczby sesji? | szereg = trend + rytm dobowy + rytm tygodniowy + reszta; przepis krok po kroku (średnia z tygodnia → średnie po godzinie doby → po dniu tygodnia); udziały w wariancji; rozkład logarytmu |
| 10.2 Autokorelacja | R | Ile naprawdę wiemy z 1 440 minut? | efekt schematu szeregu `1 + 2 × suma autokorelacji`, efektywna liczebność z całego korelogramu, sprawdzian „1 000 dób”, trzy źródła pamięci po kształcie korelogramu, bloki i przerzedzanie |
| 10.3 Wygładzanie i opóźnienie | R | Spokojna linia czy szybki alarm? | spokój (`1/√okno`, `√(α/(2 − α))`), odpowiedź na skok, opóźnienie wygładzenia, krzywa kompromisu, dwie definicje „widać zmianę” |
| 10.4 Stacjonarność i różnicowanie | P | Gracze w Galerii i ładowanie Tarasu rosną razem — związek czy złudzenie? | pozorna korelacja szeregów błądzących, różnicowanie (także o okres), prawdziwy związek przeżywa różnicowanie |
| 10.5 Prognoza jako „świat bez zmiany” | R | Gdzie byłby czas klatki bez buildu 1.6? | prognoza średnią, naiwna sezonowa, wygładzanie z rytmem, idea AR/ARIMA; pas prognozy rośnie z horyzontem, jego kształt zależy od modelu; obserwacje po zmianie wobec pasu |
| 10.6 Wykrywanie anomalii | R | Jak ustawić alarm, którego dyżurni nie wyłączą? | karta kontrolna z okresu bazowego, rachunek fałszywych alarmów (2.7), próg na budżet, progi sezonowe, odporny rozrzut, karta CUSUM |
| 10.7 Wykrywanie punktu zmiany | R | Kiedy dokładnie klatka przyspieszyła — i czy tylko raz? | koszt podziału, dolina kosztu, szanse dat i przedział daty, podział binarny z karą |
| 10.8 Higiena okien czasowych | R | +6%, +38%, −4% czy 0%? | niepełny dzień, pełne tygodnie, dane spóźnione i kompletność, doba w strefie graczy, święta — każde z liczbą przesunięcia |

**Nić przewodnia:** 10.1 rozbiera szereg na to, co przewidywalne (trend, rytmy), i to, co zostaje. 10.2 pyta, ile informacji jest w tym, co zostaje (pamięć kolejnych punktów). 10.3 pokazuje cenę uspokajania szeregu na żywo (opóźnienie), 10.4 — pułapkę porównywania dwóch szeregów, które „wędrują”. 10.5 zamienia przewidywalną część w „świat bez zmiany” z pasem niepewności — to fundament przerwanego szeregu w 11.7. 10.6 używa tego samego pasu na bieżąco (alarm na pojedynczą godzinę z budżetem fałszywych alarmów), 10.7 — wstecz (kiedy i ile się zmieniło), a 10.8 zamyka część warunkami, bez których żadne porównanie przed/po w czasie nie ma sensu. Motyw części: **najpierw odejmij to, co przewidywalne (rytm, trend, kalendarz), potem pytaj o zmianę** — wraca w każdej lekcji (10.2 krok 6, 10.4 pułapka 2, 10.5 krok 3, 10.6 krok 3, 10.7 pułapka 1, 10.8 krok 3).

**Trudność:** 10.1, 10.8 — rachunki na średnich i odsetkach; 10.2, 10.3, 10.6 — jeden wzór z pierwiastkiem lub ogonem rozkładu normalnego i symulacja jako sprawdzian; 10.5, 10.7 — kilka metod obok siebie; 10.4 (P) — krótsza, opiera się na 10.2 i 8.G5. Kolejność czytania zgodna ze spisem; 10.8 nie ma wymagań i może być czytana wcześniej.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| rozkład szeregu na składniki, trend (składnik), rozkład multiplikatywny | time series decomposition, trend, multiplicative decomposition | 10.1 |
| bezwładność, przerzedzanie | persistence, thinning | 10.2 |
| opóźnienie wygładzenia, odpowiedź na skok | smoothing lag, step response | 10.3 |
| różnicowanie, pozorna korelacja | differencing, spurious correlation | 10.4 |
| prognoza, pas prognozy, horyzont prognozy, prognoza naiwna sezonowa, wygładzanie wykładnicze z rytmem, model autoregresyjny | forecast, prediction band, forecast horizon, seasonal naive forecast, Holt–Winters, autoregressive model | 10.5 |
| anomalia, karta kontrolna, okres bazowy, próg sezonowy, karta CUSUM, średni czas do alarmu | anomaly, control chart, baseline period, seasonal threshold, CUSUM chart, average run length | 10.6 |
| koszt podziału, przedział daty zmiany, podział binarny, kara | segmentation cost, change-point interval, binary segmentation, penalty | 10.7 |
| okno porównania, niepełny dzień, pełny tydzień, dane spóźnione, kompletność danych | comparison window, partial day, full week, late-arriving data, data completeness | 10.8 |

**Terminy, których dom był w części 10, a wprowadziły je wcześniejsze lekcje (część 10 jest właścicielem treści i dopisuje się do haseł):**
- **autokorelacja, opóźnienie (lag), korelogram** — 8.G2. 10.2 rozwija ilość informacji (efekt schematu szeregu, efektywna liczebność z pełnej sumy).
- **szereg stacjonarny, szereg błądzący** — 8.G5. 10.4 dodaje różnicowanie i pozorne korelacje.
- **suma skumulowana, punkt zmiany, test CUSUM** — 8.G6. 10.6 wprowadza osobny termin **karta CUSUM** (alarm na żywo z luzem i progiem), 10.7 — wiele zmian i przedział daty.
- **szereg czasowy, rytm dobowy/tygodniowy, profil dobowy, średnia krocząca, okno, wygładzanie wykładnicze** — 1.16. 10.3 nie powtarza wzorów, tylko mierzy ich koszt; „okno” zostaje terminem 1.16 (zakres średniej kroczącej), a 10.8 wprowadza odrębne **okno porównania**.
- **efektywna liczebność, efekt schematu** — 5.8. 10.2 używa ich dla szeregu (`efekt schematu = 1 + 2 × suma autokorelacji`), bez nowego hasła.
- **opóźnienie wygładzenia** zamiast gołego „opóźnienia” w 10.3 — zgodnie z prośbą z `czesc-8FG.md` („opóźnienie” = lag z 8.G2).
- **trend**: 8.G4 ma węższy „trend monotoniczny”; 10.1 wprowadza „trend” jako składnik szeregu. W części 10 słowo „trend” nie występuje potocznie w innym znaczeniu.

**Używane z wcześniejszych części (najważniejsze):** szum (0.4); skala logarytmiczna (0.5); odchylenie, wariancja, MAD (1.4); wynik z, odporny wynik z, maskowanie (1.6); korelacja (1.10); odsetek, tempo (1.12); średnia ważona (1.13); fałszywy / prawdziwy alarm, częstość bazowa (2.7); co najmniej raz (2.6); wariancja sumy (2.10); błądzenie losowe (2.16); rozkład normalny (3.9); przekształcenie logarytmiczne (3.20); częstość próbkowania (5.13); utrata logów, obcięcie (5.12); błąd standardowy (6.2); przedział ufności, pokrycie (6.5); bootstrap blokowy (6.9); przedział predykcji (6.14); wartość p (7.1, 7.2); wiele porównań (7.8); ogród ścieżek (7.9); test Pearsona (8.F1); trend monotoniczny (8.G4); reszta (9.2 — w 10.1 w znaczeniu „to, co zostaje po odjęciu składników”, objaśnione na miejscu).

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| 672 godziny sesji: poziom 100/h, trend +1/h na dzień, tydzień ×20, doba ×50, szum 8 (`generateSeries`) | 10.1, 10.2 (krok 6b) | prawda stała, szum z ziarna |
| 21 dni sesji na dobę (2 400 + 20 × dzień + rytm) | 10.1 zad. 1 | stałe |
| 1 440 minut czasu klatki, pamięć 0,95, rozrzut 0,8 (`simulateAR1`) | 10.2 | prawda stała, przebieg z ziarna |
| 240 minut pulpitu: szum 1 ms, skok +1,5 ms w minucie 120 | 10.3 | wzory stałe, szum z ziarna |
| dwa szeregi błądzące 100 dni (gracze w Galerii, ładowanie Tarasu) + para prawdziwa | 10.4 | ziarno domyślne dobrane skryptem |
| 42 + 14 dni czasu klatki w Arenie, build 1.6 w dniu 42 (−1,5 ms) | 10.5 | stałe |
| 4 + 1 tydzień godzinowego czasu klatki, rytm dobowy ×1, szum 0,4 | 10.6 | prawda stała, szum z ziarna |
| 60 dni czasu klatki, zmiany od dni 22 (−0,8) i 41 (+0,8) | 10.7 | stałe |
| ruch 2 400 sesji/dobę z `WEEKLY_RHYTHM` i `HOURLY_RHYTHM`, model kompletności 85% + 15% z opóźnieniem 24 h | 10.8 | stałe (z `rate`) |

Wspólna skala świata: czas klatki ok. 18–21 ms dziennie (poziom 20 ms, `WEEKLY_PATTERN` × 1 ms, szum 0,5 — jak `DEFAULT_SERIES`, 1.16 i 8.G); sesje 2 400 na dobę (100 na godzinę) jak w `DEFAULT_HOURLY_SESSIONS`. Dni numerowane od 0 (dzień tygodnia = dzień mod 7, 0 = poniedziałek) — jak w src/world/timeline.ts i src/stats/timeseries.ts; tak też w treści zadań.

## Wspólne znaczenie kolorów
- **Dane szeregu:** `blue` (linie, kropki, słupki korelogramu) — jak w 8.G.
- **Przed = niebieski, po = pomarańczowy** (10.5, 10.7, 10.8; jak 7.1, 8.G6, 8.G7). **Alarm / pomiar odstający = pomarańczowy** (10.6).
- **`accent` = to, co wyłowiła metoda:** linia trendu (10.1), linia wygładzona (10.3, jak 1.16), prognoza (10.5), linia środka karty (10.6), data i przedział daty (10.7), wynik porównania okien (10.8), suma autokorelacji i prawda (10.2).
- **`blueSoft` = pas „świata bez zmiany”:** pas szumu w korelogramie, pas prognozy, pas granic karty, szanse dat.
- **Przerywana `muted` = prawda z generatora** (przełącznik „pokaż prawdę”).
- **Wyjątki opisane w legendzie:** 10.1 — rytm dobowy `blue`, tygodniowy `blueSoft`, reszta `neutral` (brak przed/po); 10.3 — `blue` = średnia krocząca, `orange` = wygładzanie wykładnicze (dwie metody, nie przed/po); 10.2 — `orange` = wynik naiwny, który kłamie; 10.4 — `orange` = para z prawdziwym związkiem.

## Powiązania z innymi częściami
- **Zakładamy:** 0.4, 0.5; 1.4, 1.6, 1.10, 1.12, 1.13, **1.16** (wzory wygładzania, rytmy); 2.6, **2.7** (rachunek alarmów), 2.10, 2.16; 3.9, 3.20; 5.8 (efekt schematu), 5.12, 5.13; 6.2, 6.5, 6.9, 6.14; 7.1, 7.2, 7.8, 7.9; **8.G2, 8.G4, 8.G5, 8.G6** (autokorelacja, trend monotoniczny, stacjonarność, punkt zmiany), 8.F1; 9.1–9.2 tylko jako odnośnik (prosta, reszta).
- **Zapowiadamy:** 11.1 (wspólna przyczyna — z 10.4), 11.2 (świat, którego nie widać — z 10.5), 11.4 (lista zagrożeń — z 10.8), **11.7** (przerwany szereg: prognoza z 10.5 + poprawka na autokorelację z 10.2 + data z 10.7), 11.8 (różnica w różnicach — z 10.8 krok 6), 11.14 (sprawdziany — z 10.7), 11.15 (projekt wdrożenia — z 10.8); 12.1 (pseudoreplikacja — z 10.2), 12.11 (jakość danych — z 10.8); 14.4 (braki nielosowe — z 10.8 zad. 1), 14.22–14.23 (prognozowanie i ocena prognoz — z 10.5; 10.5 nie liczy trafności prognoz ani nie planuje, tylko buduje świat bez zmiany).
- **Odnośniki z wcześniejszych specyfikacji, które trafiają w część 10:** 1.16 → 10.1, 10.3, 10.6, 10.7, 10.8; 6.9, 7.11, 5.8, 5.19 → 10.2; 8.G5 → 10.4; 5.23 → 10.6; 8.G6 → 10.6, 10.7; 2.7 → 10.6.

## Czego część potrzebuje z `src/stats` i `src/world`
- **Już jest (sprawdzone w kodzie):** `timeseries.ts` — `acf`, `acfBands`, `effectiveSampleSize`, `meanCIAutocorrelated`, `difference`, `randomWalk`, `simulateAR1`, `classicalDecomposition`, `smoothingNoiseRatio`, `smoothingDelay`, `stepResponseDelay`, `meanForecast`, `naiveForecast`, `seasonalNaiveForecast`, `holtWintersAdditive`, `fitAR`, `outsideBand`, `controlChart`, `seasonalThresholds`, `cusumChart`, `rollingRobustZ`, `falseAlarmsPerPeriod`, `thresholdForFalseAlarms`, `meanShiftScan`, `binarySegmentation`, `alignToFullWeeks`, `weekdayCounts`, `completeDays`; `describe.ts` — `movingAverage` (wsteczna / wyśrodkowana), `exponentialSmoothing`, `cyclicMeans`, `mad`, `median`, `variance`, `pearson`; `htest-assoc.ts` — `pearsonTest`; `dist.ts` — `normalSf`, `normalQuantile`; `world/timeline.ts` — `generateSeries`, `seriesExpected`, `sumParts`, `WEEKLY_PATTERN`, `DAILY_PATTERN`, `generateHourlySessions` (z `growthPerDay`, `holidays`), `ar1EffectiveSize`; `world/defaults.ts` — `WEEKLY_RHYTHM`, `HOURLY_RHYTHM`.
- **Do dopisania (małe, `src/stats`):**
  1. **Wygładzanie wykładnicze z rytmem bez nachylenia** (ETS(A,N,A)) — 10.5. `holtWintersAdditive` zawsze startuje z nachyleniem z dwóch pierwszych tygodni; przy β = 0 nachylenie zostaje na stałe i prognoza dryfuje. Wzory w `10.5.md` (Uwagi). Bez dopiski krok 5 lekcji 10.5 działa tylko na stałych danych.
  2. *(opcjonalnie)* `twoSeasonDecomposition(xs, 24, 168)` — 10.1 (trend 2 × 168, rytm dobowy, rytm tygodniowy, reszta); da się złożyć z `movingAverage` + `cyclicMeans` w `model.ts`.
  3. *(opcjonalnie)* opcja `pooledSpread` w `seasonalThresholds` (środek osobno dla pozycji, rozrzut wspólny) — 10.6; da się policzyć w `model.ts`.
- **Lokalnie w `model.ts` (albo później w `src/world`):** model kompletności danych spóźnionych (10.8; wzór w `10.8.md`, może się przydać 12.11 jako `arrivalCompleteness`).

## Życzenia do silnika
Brak. Wszystkie lekcje mieszczą się w tym, co silnik potrafi: linie do ok. 2 000 punktów (najdłuższa seria: 1 440 minut w 10.2, 672 godziny × 5 warstw w 10.1), słupki (`blocks`), płyty i pasy (`plane`), nakładki tabeli i drzewa (`corner`, `corner-left`), suwaki w krokach, predykcje (liczba, przedział, wybór, `revealAt` w 10.7), akcje liczone porcjami („1 000 dób”, „1 000 tygodni”, „1 000 par”). Zadanie 2 w 10.4 potrzebuje trzech przełączników w jednym pokazie — zwykłe `choice`.

## Odstępstwa od planu i decyzje
- **10.2:** plan: „szereg przesuwany względem samego siebie; efektywna liczba obserwacji”. Przesuwanie szeregu i podstawowy wzór pokazała już 8.G2 (wcześniej w kolejności czytania) — 10.2 robi z tego jeden krok przypomnienia i rozwija ilość informacji (pełna suma, sprawdzian symulacją, źródła pamięci, bloki, przerzedzanie). Termin planu „efektywna liczba obserwacji” = „efektywna liczebność” z 5.8 (jeden termin w kompendium). Wymaganie 8.G2 warto dopisać w `registry.ts` (`req: ['10.1', '8.G2']`).
- **10.3:** wzory średniej kroczącej i wykładniczej oraz dobór okna do rytmu są w 1.16; 10.3 nie powtarza ich, tylko mierzy koszt (spokój, opóźnienie). Zjawisko nazwane „opóźnieniem wygładzenia”, nie „opóźnieniem” (to lag z 8.G2).
- **10.4:** linijka planu „dwa błądzenia losowe korelują” rozszerzona o parę z prawdziwym związkiem (żeby różnicowanie nie wyglądało na „usuwacz wszystkich korelacji”) i pułapkę wspólnego rytmu (różnicowanie o okres). Testów ADF/KPSS nie powtarza (8.G5).
- **10.5:** „wygładzanie wykładnicze” w wersji z rytmem i bez nachylenia (ETS(A,N,A)) — patrz dopiska do `src/stats`. ARIMA tylko jako idea: AR(1) na szeregu bez rytmu i zestawienie kształtów pasów (średnia / AR / naiwna). Efekt z przedziałem zostawiony 11.7.
- **10.6:** liczby fałszywych alarmów to rachunek przy znanym rozrzucie; progi z oszacowanego okresu bazowego dają w symulacji trochę więcej (ok. 1,3 / tydzień przy k = 2,75) — powiedziane w kroku 5 i pułapce 2. Zadanie 1 na suwaku co 0,1 (odpowiedź 2,8), bo dokładne 2,75 daje 1,001.
- **10.7:** 8.G6 zrobiła jedną zmianę z tasowaniem i datą z niepewnością przez symulację światów; 10.7 liczy niepewność daty z jednego szeregu (koszt → szanse dat) i dodaje wiele zmian (podział binarny z karą). Proponowane `req: ['10.1', '8.G6']`.
- **10.8:** strefy czasowe zrealizowane jako granica doby UTC dla graczy z innej strefy (efekt rzędu 19%), a zmiana czasu tylko w ściądze i piaskownicy (efekt 0,5% przy nocnej godzinie — za mały na krok). Model danych spóźnionych (85% od razu + 15% z opóźnieniem 24 h) jest lokalny — w świecie Stacji go nie było.
- **Kod C#:** zgodnie ze zmianą zakresu ściągi mają tylko Python i SQL (BigQuery).
- **Wznowienie po awarii:** w `docs/specs` nie było żadnej specyfikacji części 10 — wszystkie osiem i ten przegląd napisane od początku.
