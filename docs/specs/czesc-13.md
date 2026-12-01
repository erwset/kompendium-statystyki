# Część 13 — Warsztat i studia przypadków. Przegląd specyfikacji

Dziesięć pozycji (`13.1.md` … `13.4.md`, `13.S1.md` … `13.S6.md`), wszystkie na poziomie rdzenia (studia — rdzeń przyjęty w `registry.ts`, plan nie podaje poziomu). Wszystkie sceny płaskie: plan nie oznacza w tej części żadnej sceny `[3D]`, a w studium 13.S3 (mapy) pytanie dotyczy stref, nie wysokości — plan Stacji z góry wystarcza. Ściągi: Python i SQL (BigQuery), bez C#.

Część jest **syntezą**: prawie nie wprowadza nowych metod. Lekcje 13.1–13.4 uczą rzemiosła wokół metod (jak zadać pytanie, jak zaplanować analizę, jak ją pokazać, jak szukać błędów), a sześć studiów przypadków przeprowadza pełne analizy na danych ze Stacji, łącząc narzędzia z części 4–12 w kolejności, w jakiej używa się ich w pracy.

## Kolejność i nić przewodnia

| Lekcja | Nagłówek | Co dokłada |
|---|---|---|
| 13.1 Od pytania do metryki | „Czy Arena po 1.6 jest płynniejsza?” — to znaczy co? | pytanie decyzyjne; karta metryki (co, jednostka, mianownik, okno, filtry); z tych samych sesji od −12% do ×3; metryka zastępcza |
| 13.2 Plan analizy przed spojrzeniem w dane | Co zapisać, zanim zobaczymy pierwszą liczbę? | osiem pól planu; reguła decyzji z progiem ważności (cztery decyzje); szanse decyzji przed startem; „szerokość przedziału < próg” |
| 13.3 Raportowanie | Jak pokazać wynik, żeby nikt nie wyczytał więcej, niż jest? | raport w kolejności decydenta; obcięta oś, słupki błędu, przedział różnicy, rozkład obok średniej, okno czasu, podwójna oś |
| 13.4 Katalog typowych błędów | Gdzie zwykle kryje się błąd? | 52 pułapki w siedmiu rodzinach z odnośnikami; siedem pytań diagnostycznych w stałej kolejności; pułapki się sumują |
| 13.S1 Build 1.5 w Arenie | Pilot mówił −1,8 ms. Ile zrobił build? | przed/po: naiwnie → zagrożenia → skład → przerwany szereg → różnica w różnicach z Holem → sprawdziany → wniosek; −2,26 = trend −0,56 + skład −0,90 + build −0,80 |
| 13.S2 Czy 5% sesji wystarczy? | Na które pytania wystarczy, a na które nie? | wymagania jako dokładności; poziom losowania (gracz); liczniki lekkie 100%; nadpróbkowanie z wagami; kontrola liczebności i składu |
| 13.S3 Galeria → Taras | Skąd przyszli gracze Tarasu? | ruch testowy; udział czasu; tasowanie sesji; bilans stref; przepływy pokazują mechanizm (decyzja w Holu); pobyt z urwaniem |
| 13.S4 Samouczek a powroty | Panel mówi: bez zmian. Czy na pewno? | cenzurowanie „wrócił do dziś”; D7 na dojrzałych kohortach; różnica w różnicach z VR; równoległość i sprawdziany |
| 13.S5 Krok zapisu | Gracze chodzą o 11% mniej — kto im to zrobił? | metryki niezależne od zapisu; ile zjada krok; wspólny krok odwraca znak (+5%); mnożnik niestały; aliasing karuzeli |
| 13.S6 Generator ziaren | Te same łupy po restarcie — generator, dane czy pech? | kolizje kontra paradoks urodzin; ziarno z zegara; histogram przechodzi, pary oblewają (niski bit); naprawa; bateria z poprawką Holma |

**Nić przewodnia.** (A) **13.1 → 13.2 → 13.3 to jedna historia:** build 1.6 potroił przycięcia na słabym sprzęcie (13.1 — która metryka to widzi), build 1.7 ma to naprawić (13.2 — plan testu z grupą wstrzymaną i regułą decyzji), test się kończy (13.3 — raport wyniku −1,3 [−1,74; −0,86] i jego uczciwe wykresy). Liczby przechodzą z lekcji do lekcji bez zmian (6,0 → 4,7 przycięcia na godzinę; rozrzut 5; 1 000 graczy na grupę; próg 1,0). (B) **13.4** zbiera pułapki całego kompendium i daje procedurę, której używają studia (każde studium zaczyna od rodzin A i B — „co jest wierszem” i „jak dane trafiły do tabeli”). (C) **Studia** — każde to jedna z potrzeb zawodowych użytkownika: przed/po i przyczynowość (S1, S4), próbkowanie w bazie (S2), w czasie (S5) i w przestrzeni (S3), generatory (S6).

**Format studium (wspólny dla 13.S1–13.S6).** Kontrakt lekcji ten sam co wszędzie (rozdz. 3.2 planu). Kroki = 6–7 **etapów śledztwa**; każdy zaczyna się decyzją albo predykcją („co sprawdzić najpierw”, „ile zostanie po…”), a kończy liczbą, która przechodzi do następnego etapu; ostatni etap to wniosek w formie z 11.17 / 13.3. Nad sceną pasek etapów. Pułapki (2–3) to ślepe uliczki tej analizy. Zadania (5): pierwsze to zadanie typu **studium** (`CaseStudyTask`, 3–4 etapy odblokowywane po kolei) — **ta sama analiza w nowym przebraniu** (inna strefa, inne liczby), żeby użytkownik przeprowadził ją sam; pozostałe: liczbowe, predykcja na scenie, dobierz metodę, znajdź błąd. Etapy zadania-studium nie mogą być studiami (typ silnika) — wszystkie są wyborem, liczbowym albo predykcją.

**Trudność.** 13.1 i 13.3 — arytmetyka i geometria wykresu; 13.2 — jeden pierwiastek i szanse z rozkładu normalnego (wzór gotowy, liczy scena); 13.4 — bez nowej matematyki. Studia — trudność metod, z których korzystają: S2, S6 najłatwiejsze (wzory na liczebność, paradoks urodzin), S3, S5 średnie (tasowanie, przepróbkowanie), S1, S4 najtrudniejsze (różnica w różnicach z wyrównaniem składu). Zalecana kolejność czytania: 13.1 → 13.2 → 13.3 → 13.4 → S2 → S6 → S5 → S3 → S4 → S1 (spis zostaje w kolejności planu).

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| pytanie decyzyjne, metryka zastępcza, definicja metryki | decision question, proxy metric, metric definition | 13.1 |
| reguła decyzji, wynik nierozstrzygnięty | decision rule, inconclusive result | 13.2 |
| obcięta oś, słupek błędu, podwójna oś | truncated axis, error bar, dual axis | 13.3 |
| pytanie diagnostyczne | diagnostic question | 13.4 |
| — (studia nie wprowadzają haseł) | | 13.S1–13.S6 |

**Ustalenia o terminach:**
- **„plan analizy ustalony z góry”** — właściciel 7.9; 13.2 tylko go rozwija (osiem pól, reguła decyzji). **„próg ważności”** — 7.5; **„najmniejszy wykrywalny efekt”** — 7.7; **„metryka główna / zabezpieczająca”**, **„grupa wstrzymana”** — 11.15; **„pełny wniosek”, „skala pewności”** — 11.17 (13.3 używa, nie wprowadza).
- **„definicja metryki”** (13.1) to zapis jednej metryki; **„plan analizy”** (7.9, 13.2) — zapis całej analizy, w którym definicja metryki jest jednym polem.
- **„metryka zastępcza”** (13.1) ≠ **„metryka placebo”** (11.14): zastępcza stoi zamiast celu, placebo nie powinna drgnąć. W 13.S5 metryka placebo służy jako sprawdzian **pomiaru** (liczba i długość sesji przy zmianie zapisu) — to zgodne z definicją z 11.14 (metryka, której zmiana nie powinna dotknąć).
- **„słupek błędu”** (13.3) — każdy odcinek niepewności/rozrzutu na wykresie; **„wąs”** (1.6) zostaje przy wykresie pudełkowym. Nie mylić w tekstach.
- **„pytanie diagnostyczne”** (13.4) — jedno z siedmiu stałych pytań; nazwy rodzin pułapek (A–G) to etykiety katalogu, bez haseł.
- „Mianownik”, „liczniki lekkie”, „okres podwójnego zapisu”, „studium przypadku” — zwykłe słowa/opisy, bez haseł (pojęcia z hasłem: tempo 1.12, zapis zagregowany 5.13).

## Wspólne dane i kolory

**Dane.** Każda lekcja ma własny mały model w `model.ts`; wspólne kotwice świata:
- czasy klatki Areny 25 / 20 / 16 ms (słaby / średni / mocny, `zoneFrameMs`), skład 25 / 45 / 30% (`HARDWARE_SHARES`) → 20,05 ms — 13.1, 13.S1; Hol 15 / 12,5 / 10,5 → 12,525 ms (13.S1, zgodnie z „Hol 12,5” z części 11);
- przycięcia (klatka > 50 ms, 12.8) na słabym sprzęcie: 2/h (1.5) → 6/h (1.6) → 4,7/h (1.7, grupa testowa) — 13.1, 13.2, 13.3; rozrzut między graczami 5/h (gamma, kształt 1,44);
- świat tygodniowy: 70 000 sesji, 20 000 graczy, awarie 15% (jak 5.20) — 13.S2;
- łańcuch stref `DEFAULT_ZONE_CHAIN` i `drawPlayerWorld` (sesje mediana 12 min) — 13.S3; trajektorie `generateTrajectory` (sesje 10 min) — 13.S5; sześć punktów startowych (`SPAWN_POINTS`) — 13.S6.
- **Buildy:** jak w części 12, numer buildu oznacza w każdej lekcji „jej” zmianę, z wyjątkiem ciągu 13.1–13.3 (1.5 → 1.6 → 1.7 to jedna historia przycięć). 13.S1 (build 1.5 — renderer Areny) świadomie nawiązuje do pilota 7.1 (ten sam build i pytanie), ale ma własny generator; liczby pilota cytuje.

**Kolory (cała część):**
- **`blue` = przed / bez zmiany / grupa wstrzymana**, **`orange` = po / ze zmianą / problem** (klocki, kropki, linie); **`neutral` = grupa porównawcza, której zmiana nie objęła** (Hol w S1, VR w S4) — jak w części 11;
- **`accent` = to, na co ma paść wzrok:** wynik metody, próg ważności, bieżące pole karty/planu, wymaganie;
- **`muted`** = odrzucone, zła metoda, prawda z generatora (przerywana, „tylko w symulacji”); `orangeSoft` — pozorne składniki w wodospadach (S1, 13.4).
- **Wyjątki opisane w legendach:** 13.S2 — `blue`/`orange` = wymaganie spełnione / niespełnione; 13.S3 — mapa różnic `orange` = więcej po, `blue` = mniej po (jak 12.4); 13.S5 — kolor niesie **krok zapisu** (0,5 s `blue`, 2 s `orange`), nie build; 13.S6 — `blue` = zgodne z dobrym generatorem, `orange` = odstępstwo; 13.4 — `orange` = pułapka pasująca do objawu.

## Powiązania z innymi częściami

- **Zakładamy:** 0.3, 0.4–0.5; 1.2, 1.3, 1.6, 1.12–1.14; 2.6, 2.15, 2.16; 4.1, 4.4, 4.6, 4.11–4.13, 4.19; 5.2, 5.5, 5.6, 5.8–5.15, 5.20, 5.23; 6.2, 6.5–6.7, 6.9, 6.14; 7.1, 7.5–7.10, 7.12; 8.B10, 8.E1, 8.H6, 8.I1; 9.7; 10.8; 11.2, 11.4, 11.6–11.8, 11.11, 11.14, 11.15, 11.17; 12.1, 12.2, 12.4–12.6, 12.8, 12.10, 12.11. 13.4 odsyła do ok. 50 lekcji-właścicieli pułapek.
- **Zapowiadamy:** 14.18 (eksperyment A/B od początku do końca — rozwinięcie 13.2 dla testów losowych), 14.19 (efekt nowości — ograniczenie w 13.3), 14.20 (efekty w segmentach — pokusa z 13.2), 14.4 (braki danych — rodzina B w 13.4).
- **Wymagania wstępne w `registry.ts` — propozycje:** 13.1 `req: ['0.3', '12.8']`; 13.3 `req: ['13.2', '11.17']`; 13.4 `req: ['13.3']`. Studia — bez zmian (wpisy ze spisu są trafne).

## Czego część potrzebuje z `src/stats` i `src/world`

- **world:** `zoneFrameMs`, `HARDWARE_SHARES`, `STUTTER_RATE_PER_MIN`, `WEEKLY_PATTERN`, `generateSeries` (S1), `drawPlayerWorld`, `DEFAULT_ZONE_CHAIN`, `chainTruth`, `zoneBox`, `DOORS` (S3), `generateTrajectory`, `sampleEveryInterval`, `trackPathLength`, `trackMeanSpeed`, `trackStopTime`, `trackVisitCounts`, `DEFAULT_TRAJECTORY` (S5), `brokenSampler`, `srmChiSquare` (S2, 13.2), `SPAWN_POINTS` (S6), `drawPoisson`.
- **stats — opis i rozkłady:** `mean`, `weightedMean`, `median`, `percentile`, `boxplotStats`, `histogram`, `pearson` (describe.ts); `normalCdf`, `normalSf`, `normalQuantile`, `poissonSf`, `sampleStandardGamma`, `samplePoisson`, `logNormalDist` (dist.ts, prob.ts).
- **stats — próbkowanie (S2, S5):** `sampleSizeProportion`, `sampleSizePercentile`, `finitePopulationCorrection`, `designEffect`, `hashSample`, `oversampleRare`, `hajekMean`, `sampleRatioMismatch`, `compositionChiSquare`, `simulatePercentileMargin`, `aliasFrequency`, `minimumSampleRate`, `samplePeriodicSignal` (sampling.ts); `resampleTrackByTime` (spatial.ts).
- **stats — testy i plan:** `welchTTest`, `twoSamplePermutation` (htest-two.ts), `twoProportionZTest` (htest-tables.ts), `adjustHolm` (htest-multiple.ts), `simulatePeeking`, funkcje mocy (htest-plan.ts), `standardErrorDiffProportions` (estimate.ts).
- **stats — przyczynowość i czas (S1, S4):** `directStandardization`, `interruptedTimeSeries`, `diffInDiff`, `diffInDiffFromMeans`, `parallelTrends`, `diffInDiffPlacebo` (causal.ts); `neweyWestCovariance` (models.ts); `kaplanMeier`, `medianSurvival`, `survivalAt`, `censorAtHorizon`, `naiveRetention`, `compareSurvivalAt` (survival.ts); `transitionTable`, `dwellTimeData` (spatial.ts).
- **stats — generatory (S6):** `chiSquareUniformity`, `serialTest`, `runsTest`, `birthdaySpacingsTest`, `randomnessBattery`, `splitmix64Step`, `hashPair32`, `rejectionIntTrace`, `LCG_PRESETS`, `lcgNextState` (sequences.ts, generators.ts).
- **Nowego w bibliotekach nie trzeba** — wszystkie potrzebne funkcje są już w `src/stats` i `src/world` (sprawdzone na liście eksportów).

## Życzenia do silnika

Brak. Wszystko mieści się w obecnych aktorach (klocki, linie, osie, podpisy, płyty), nakładkach (`corner`, `bottom`), ośmiu rodzajach zadań i akcjach liczonych porcjami. Uwagi: (1) 13.4 — 52 karty z podpisami to górna granica czytelności (krótkie nazwy, panel szczegółów); (2) 13.4 korzysta z magazynu postępu tylko do dopisku „jeszcze nie czytane” i musi działać bez niego; (3) wybór wielokrotny ocenia się całościowo (13.4 zadanie 4 — opisane).

## Odstępstwa od planu i decyzje

- **Poziom studiów:** rdzeń (jak w `registry.ts`); rozmiar: 7 etapów, 3 pułapki, 5 zadań (górne granice rdzenia), bo studium łączy kilka metod.
- **13.1–13.3 jako jedna historia** (przycięcia na słabym sprzęcie w buildach 1.6 i 1.7) — plan podaje tylko tematy; ciąg liczb ułatwia zrozumienie, jak metryka (13.1) przechodzi w plan (13.2) i w raport (13.3).
- **13.2:** zamiast powtarzać 11.15 (jak wdrażać) i 7.7 (liczebność) — nowy element: **reguła decyzji** z dwoma progami (0 i próg ważności) i szansami czterech decyzji przed startem; własność „szerokość < próg ⇒ nierozstrzygnięty niemożliwy” jest prostą regułą planowania (przeliczona w scipy).
- **13.3:** „efekt + przedział + założenia + ograniczenia” jest już treścią „pełnego wniosku” w 11.17 — 13.3 go używa i skupia się na strukturze raportu dla decydenta oraz na wykresach (pięć sposobów przekłamania). Pułapka „przedziały się nakładają” ma właściciela 7.6; tu tylko jej skutek dla rysowania.
- **13.4:** „indeks wszystkich pułapek” (ok. 550 w specyfikacjach) zrealizowany jako **52 typowe wzory w siedmiu rodzinach** z odnośnikami do lekcji-właścicieli i przeglądarką z filtrami — pełna lista 550 pozycji nie uczyłaby niczego. Lista jest stała w `model.ts` (nie generowana z `traps.ts` lekcji, bo większość lekcji jeszcze nie istnieje); przy budowie autor sprawdza nazwy z lekcjami-właścicielami.
- **13.S3:** scena płaska (plan Stacji z góry), choć części 12 są [3D] — plan nie oznacza studiów jako [3D], a pytanie dotyczy udziałów stref. „Przeniósł się z Galerii” okazuje się częściowo prawdą: Galeria i Taras nie mają wspólnych drzwi — mechanizmem jest decyzja w Holu. Drzwi Galeria–Taras w piaskownicy i zadaniu 3 istnieją tylko w `drawPlayerWorld` (`chainTruth` ich nie przyjmuje — sprawdzone).
- **13.S5:** dodana prawdziwa zmiana zachowania (mniej postojów) obok zmiany kroku zapisu, żeby studium nie dublowało 12.5 i żeby wniosek panelu miał przeciwny znak niż prawda (−11% kontra +5%). Liczby z generatora `generateTrajectory` (200 + 200 tras, ziarna podane w specyfikacji).
- **13.S6:** przyczyną kolizji jest źródło ziarna (zegar przy tłoku startów), a nie przepis LCG; przepis odpowiada za drugi objaw (pary). Obciążenie modulo policzone i wykluczone — studium uczy też, czego **nie** obwiniać.
- **Kod C#:** nie występuje w żadnej specyfikacji części 13 (zgodnie ze zmianą zakresu).
- **Wznowienie po awarii:** w `docs/specs` nie było żadnych plików części 13 — wszystkie dziesięć specyfikacji i ten przegląd napisane w tym przebiegu. Liczby przeliczone w numpy/scipy, a liczby ze świata (S3, S5) — uruchomieniem generatorów z `src/world` (zbudowanych do skryptów poza projektem; w projekcie nic nie zmieniono).
