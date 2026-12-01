# Część 5 — Próbkowanie. Przegląd specyfikacji

Dwadzieścia cztery lekcje, każda ze specyfikacją w tym katalogu: `5.1.md` … `5.24.md`. To pierwsza potrzeba zawodowa użytkownika — próbkowanie we wszystkich czterech znaczeniach z planu (część sesji/użytkowników, zapis co jakiś czas, punkty w przestrzeni 3D, podzbiór z dużej bazy). Sceny [3D]: 5.2 (tarcze w głąb), 5.8 (smugi próbek sesji nad Stacją), 5.13 (helisa czasu karuzeli), 5.14 (trajektoria i ściany), 5.17 (sondy w Arenie), 5.18 (woksele i skupisko), 5.19 (pole jako teren), 5.24 (kula efektu w Arenie); reszta płaska.

Ściągi: Python i SQL (BigQuery). Specyfikacje 5.1–5.8 powstały przed awarią i mają jeszcze punkt o C# — autor lekcji go pomija (pole `csharp` w `Sheet` jest opcjonalne); 5.9–5.24 i ten przegląd powstały po wznowieniu, bez C#.

**Termin „szacunek”.** Specyfikacje części 5 piszą „szacunek”, „szacunek Horvitza–Thompsona” itd. Hasło słownika to **„oszacowanie”** (0.1, lekcja zbudowana). W tekstach lekcji autor pisze „oszacowanie” (oszacowanie Horvitza–Thompsona, dokładność oszacowania, zakres oszacowania) — znaczenie bez zmian. Słowniki 5.2, 5.9, 5.20 są już poprawione.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 5.1 Populacja, próba, operat | R | Z czego właściwie liczysz? | populacja ≠ operat ≠ próba; niedopokrycie, nadpokrycie, spis pełny |
| 5.2 Błąd losowy i obciążenie | R 3D | Więcej danych — mniejszy błąd? | błąd losowy maleje z liczebnością, obciążenie nie |
| 5.3 Prosta próba losowa | R | Czy liczy się procent, czy liczba? | ze zwracaniem / bez; błąd standardowy średniej; poprawka na skończoną populację |
| 5.4 Próbkowanie systematyczne | R | Co trzydziesta klatka — co może pójść źle? | losowy start + krok; rytm zgodny z krokiem |
| 5.5 Procentowe i przez skrót | R | Miało być 500, jest 471 — sampler zepsuty? | liczebność losowa i jej rozrzut; skrót = spójność; jednostka losowania |
| 5.6 Na jakim poziomie losować | R | Zdarzenia, sesje czy użytkownicy? | metryka „na X” przeżywa losowanie na poziomie ≥ X |
| 5.7 Warstwowe | R | Jak rozdzielić 200 sesji między sprzęt? | warstwy; przydział proporcjonalny i optymalny; wagi udziałów |
| 5.8 Grupowe i wielostopniowe | R 3D | 10 000 próbek z 20 sesji — ile to obserwacji? | korelacja wewnątrzgrupowa, efekt schematu, efektywna liczebność |
| 5.9 Nierówne szanse i wagi | R | Ile zdarzeń było, skoro błędy zapisujemy wszystkie? | waga = 1 / szansa; Horvitz–Thompson; średnia ważona; Kish |
| 5.10 Rzadkie zdarzenia | P | Zero zawieszeń w 400 sesjach — problem zniknął? | nadpróbkowanie z wagami; reguła trzech |
| 5.11 Adaptacyjne | P | Przycięć ubyło pięć razy — poprawka czy sampler? | zmienna szansa w czasie; limit zapisu; decyzja na początku/końcu śladu; szansa w rekordzie |
| 5.12 Obciążenia doboru | R | Pięć źródeł, pięć średnich — które kłamie? | przeżywalność, samodobór, utrata logów, obcięcie, cenzurowanie, inspekcja, próba wygodna |
| 5.13 Częstość i aliasing | R 3D | Dlaczego karuzela kręci się wstecz? | częstotliwość, aliasing, reguła Nyquista, zapis zagregowany |
| 5.14 Trajektoria z próbek | R 3D | Ile metrów, skoro zapis co 4 s? | ścinanie zakrętów, przejścia przez ściany, zgubione wizyty, granice interpolacji |
| 5.15 Co klatkę czy co czas | R | 2,5 czy 4 minuty w Arenie? | zapis co klatkę = szansa ∝ FPS; średnia ważona czasem |
| 5.16 Okresowe a zdarzeniowe | P | Co pół sekundy czy przy zmianie? | zapis przy zmianie, próg zapisu, bicie serca, drżenie zegara, dobór schematu |
| 5.17 Próbkowanie w 3D | R 3D | Gdzie postawić 50 sond? | siatka / losowo / z drganiem / dysk Poissona / Halton; warstwy w przestrzeni; objętość vs trajektoria |
| 5.18 Rozmiar woksela, MAUP | R 3D | Gorący punkt prawdziwy czy z siatki? | gorący punkt, problem zmiennej jednostki, efekt brzegu, typowe maksimum szumu |
| 5.19 Autokorelacja przestrzenna | P 3D | 1 000 w grupkach czy 100 rozrzuconych? | autokorelacja przestrzenna, zasięg korelacji, efektywna liczebność chmury |
| 5.20 Ile próbek potrzeba | R | Ile sesji do ±0,5 pkt odsetka awarii? | prawo pierwiastka; odwrócony wzór; dokładność; kalkulator (percentyle, rzadkie, różnica) |
| 5.21 Podpróbka z dużej bazy | R | `RAND() < 0.01` — co przeżyje? | 4 sposoby w BigQuery; co się skaluje, a co nie; TABLESAMPLE = bloki |
| 5.22 Skalowanie do całości | R | 184 błędy w próbie 2% — ile w bazie? | liczba / szansa i jej błąd standardowy (zdarzenia vs sesje); szkice |
| 5.23 Reprezentatywność | R | Jak poznać, że sampler się psuje? | SRM, chi-kwadrat zgodności, odstęp KS, wykres kontrolny z sumą dni |
| 5.24 Monte Carlo | P 3D | Losować dokładniej, a taniej? | zmniejszanie rozrzutu: warstwy, pary przeciwstawne, losowanie ważone |

**Nić.** (A) **5.1–5.3 — fundament:** o czym mówimy (populacja i operat), dwa rodzaje błędu (losowy i obciążenie), wzorcowy schemat (prosta próba losowa) i pierwszy wzór na błąd standardowy. (B) **5.4–5.8 — schematy próbkowania jednostek:** systematyczne, procentowe/skrót, wybór jednostki, warstwy, grupy — każdy porównany z prostą próbą losową tą samą miarą (błąd standardowy, efektywna liczebność). (C) **5.9–5.11 — nierówne szanse:** waga `1 / szansa` jako jeden przepis odwracający każdy schemat (warstwy z 5.7, nadpróbkowanie, zmiana częstości). (D) **5.12 — gdy szansy nie znamy:** obciążenia doboru, których wagi z samych danych nie naprawią. (E) **5.13–5.16 — próbkowanie w czasie:** częstość, droga z próbek, zapis co klatkę jako ukryte nierówne szanse (powrót do C), zapis przy zmianie. (F) **5.17–5.19 — próbkowanie w przestrzeni:** rozmieszczenie punktów (warstwy z 5.7 w 3D), komórki mapy, podobieństwo sąsiadów (efekt schematu z 5.8 w 3D). (G) **5.20–5.23 — praktyka analityka:** ile danych, jak brać podpróbkę z bazy, jak skalować z niepewnością, jak kontrolować sampler. (H) **5.24 — losowanie jako narzędzie obliczeń**, ze wszystkimi trikami części.

Rdzeń (R) da się przejść bez lekcji P: 5.1 → 5.2 → 5.3 → 5.4 → 5.5 → 5.6 → 5.7 → 5.8 → 5.9 → 5.12 → 5.13 → 5.14 → 5.15 → 5.17 → 5.18 → 5.20 → 5.21 → 5.22 → 5.23. Lekcje P dokładają: 5.10 (rzadkie — potrzebne 5.22 tylko przez regułę trzech, którą 5.22 przypomina), 5.11, 5.16, 5.19, 5.24. Trudność rośnie: do 5.8 jeden schemat naraz; od 5.9 wagi łączą schematy; 5.20–5.23 wymagają już kilku narzędzi naraz (poprawka, efekt schematu, wagi, rozrzut liczebności).

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja |
|---|---|---|
| populacja, operat, niedopokrycie, nadpokrycie, spis pełny | population, sampling frame, undercoverage, overcoverage, census | 5.1 |
| błąd losowy, obciążenie | random (sampling) error, bias | 5.2 |
| prosta próba losowa, losowanie ze zwracaniem / bez zwracania, frakcja próbkowania, poprawka na skończoną populację | simple random sample, with / without replacement, sampling fraction, finite population correction | 5.3 |
| próbkowanie systematyczne, krok losowania, losowy start | systematic sampling, sampling interval, random start | 5.4 |
| próbkowanie procentowe, próbkowanie przez skrót, próbkowanie spójne, jednostka losowania | Bernoulli sampling, hash-based sampling, consistent sampling, sampling unit | 5.5 |
| poziom losowania | sampling level | 5.6 |
| warstwa, próbkowanie warstwowe, przydział proporcjonalny, przydział optymalny | stratum, stratified sampling, proportional / optimal (Neyman) allocation | 5.7 |
| próbkowanie grupowe, próbkowanie wielostopniowe, korelacja wewnątrzgrupowa, efekt schematu, efektywna liczebność | cluster, multistage sampling, intraclass correlation, design effect, effective sample size | 5.8 |
| szansa wylosowania, oszacowanie Horvitza–Thompsona, efektywna liczebność Kisha (+ znaczenie „waga = 1 / szansa” dopisane do hasła „waga” z 1.13) | inclusion probability, Horvitz–Thompson estimator, Kish effective sample size | 5.9 |
| nadpróbkowanie, reguła trzech | oversampling, rule of three | 5.10 |
| próbkowanie adaptacyjne, limit zapisu, ślad, decyzja na początku / na końcu śladu | adaptive sampling, rate limiting, trace, head- / tail-based sampling | 5.11 |
| przeżywalność, samodobór, utrata logów przy awarii, obcięcie, cenzurowanie, próba wygodna | survivorship bias, self-selection, crash log loss, truncation, censoring, convenience sample | 5.12 |
| częstotliwość, częstość próbkowania, aliasing, reguła Nyquista, zapis zagregowany | frequency, sampling rate, aliasing, Nyquist criterion, aggregated logging | 5.13 |
| ścinanie zakrętów, interpolacja liniowa | corner cutting, linear interpolation | 5.14 |
| zapis co klatkę, średnia ważona czasem | per-frame logging, time-weighted average | 5.15 |
| próbkowanie okresowe, zapis przy zmianie, próg zapisu, bicie serca, drżenie zegara | periodic sampling, event-driven logging, deadband, heartbeat, clock jitter | 5.16 |
| (brak nowych — nazwy rozmieszczeń ma 4.18; jeśli 4.18 ich nie wprowadziła: warstwowo z drganiem, dysk Poissona, ciąg Haltona) | jittered sampling, Poisson disk, Halton sequence | 5.17 |
| gorący punkt, problem zmiennej jednostki, efekt brzegu | hotspot, MAUP, edge effect | 5.18 |
| autokorelacja przestrzenna, zasięg korelacji | spatial autocorrelation, correlation range | 5.19 |
| dokładność oszacowania | margin of error | 5.20 |
| podpróbka, próbkowanie bloków | subsample, block (system) sampling | 5.21 |
| szkic przybliżony | sketch | 5.22 |
| reprezentatywność, niezgodność proporcji próby, statystyka chi-kwadrat zgodności (jeśli 4.19 nie ma „statystyki chi-kwadrat”), statystyka Kołmogorowa–Smirnowa, wykres kontrolny | representativeness, sample ratio mismatch, chi-squared GOF statistic, Kolmogorov–Smirnov statistic, control chart | 5.23 |
| zmniejszanie rozrzutu, pary przeciwstawne, losowanie ważone | variance reduction, antithetic variates, importance sampling | 5.24 |

**Terminy z wcześniejszych części, których lekcje tylko używają:** oszacowanie (0.1); jednostka analizy, próbka (0.3); koszyk (0.4); średnia, odchylenie, wariancja, percentyl (1.1–1.4, 1.2); stopnie swobody (1.5); dystrybuanta empiryczna (1.8); średnia ważona, waga (1.13); woksel, gęstość jądrowa (1.15); szereg czasowy, rytm (1.16); próba, błąd standardowy (2.1 — właściciel treści 6.2); obciążenie doboru (2.4); „co najmniej raz” (2.6); metoda Monte Carlo, punkt jednostajnie losowy (2.12); paradoks inspekcji (2.15); rozkład dwumianowy (3.2); proces Poissona w przestrzeni (3.6); skrót, sól (4.12); tasowanie (4.14); zbiornik (4.15); ciąg o niskiej rozbieżności, dysk Poissona (4.18); statystyka chi-kwadrat (4.19 — założenie).

**Terminy celowo NIE nazywane w części 5** (właściciel później): przedział ufności (6.5 — w 5.10 „najpewniej poniżej”, w 5.20–5.22 „dokładność” i „zakres oszacowania” = oszacowanie ± 2 błędy standardowe); estymator nieobciążony, błąd łączny (6.4); test, hipoteza zerowa, wartość p (7.1–7.2 — w 5.5 i 5.23 „szansa tak dużego wyniku przy zdrowym samplerze”); moc (7.3 — w 5.20 „skąd 16 — 7.7”); wiele porównań (7.8 — tylko odsyłacz z 5.18); autokorelacja w czasie (10.2 — 5.8 i 5.19 tylko wzmianka); wariogram, kriging (12.x); analiza przeżycia (12.10 — 5.12 tylko zapowiedź).

## Wspólne dane

- **„Dzień Stacji” (5.1–5.12, 5.20–5.23):** 10 000 sesji w trybie dokładnym (`generateSessions({ sessions: 10 000, hardwareShares: HARDWARE_SHARES })` daje to wprost): sprzęt **2 500 / 4 500 / 3 000**; awarie 27 / 14 / 7% → **1 515 (15,15%)**; lejek 6 000 → 3 000 → 1 200 (5.6). Do tego (do dopisania w generatorze — patrz „Funkcje”):
  - **2 000 użytkowników** o stałym rozkładzie sesji 800 × 1, 500 × 3, 400 × 6, 200 × 12, 100 × 29 (suma kwadratów 132 600; 5.5, 5.6, 5.20, 5.21);
  - **średni czas klatki sesji w Arenie** standaryzowany w klasach: 25 / 20 / 16 ms, odchylenia 8 / 3 / 1,5 ms → prawda 20,05 ms, odchylenie 5,64 ms (5.2, 5.7, 5.20). Uwaga: część 6 używa innego tygodnia Areny (2 000 sesji, szum sesji 2 ms, odchylenie 3,88) — to inna populacja, nie sprzeczność; nie mieszać w jednej lekcji;
  - **wersja klienta** (stary bez telemetrii: 40 / 10 / 0% sesji w klasach) i **boty** `is_test` (250 wierszy) — 5.1; **kanał beta** ze składem 10 / 30 / 60% — 5.2;
  - **zdarzenia:** 63 na sesję = 630 000 dziennie, w tym 3 000 błędów (5.9), 40 `teleport_fail` (5.21); **zawieszenia** 30 (20 / 8 / 2) — 5.10;
  - **długość sesji** logarytmiczno-normalna, mediana 12 min, σ 0,9 (`DEFAULT_BEFORE_AFTER`, średnia 18,0) — 5.12, 5.21, 5.23 (spójnie z częścią 6); starty sesji z rytmem dobowym (5.3 pułapka 3, 5.11 krok 3, 5.12 krok 5).
- **Tydzień / miesiąc:** 70 000 sesji (5.20); 300 000 sesji i 18,9 mln zdarzeń, w tym 9 000 `render_error` (5.21, 5.22).
- **Mniejsze populacje lekcji:** 400 sesji Warsztatu (5.3, standaryzowane 15,0 / 4,0 min); minuta klatek Areny 3 600 z rytmem co 30 klatek (5.4); przycięcia 48 000 dziennie przez 28 dni (5.11).
- **Ruch:** `generateTrajectory` z ustawieniami domyślnymi (600 s, prawda co 0,05 s) — 5.14, 5.16; sesja wzorcowa 4 min Arena (20 ms) + 6 min Taras (10 ms) — 5.15; karuzela 0,9 obrotu/s — 5.13.
- **Przestrzeń Areny:** pudełko x −4…10, y 0…6, z −10…−4 (504 m³). Pole czasu klatki z dwiema połowami 18 / 26 ms i odchyleniami 1,5 / 6 (5.17); warstwa graczy y 0…2 m (168 m³) z tłem 2 przycięcia/m³ i skupiskiem 40 punktów (5.18); podłoga 14 × 6 m z polem gaussowskim, zasięg 2 m (5.19); kula efektu r = 3 m wokół (7; 1,5; −7) — 95,43 m³ (5.24).
- **Tabele SQL w ściągach:** `sessions` (wiersz = sesja: `session_id`, `user_id`, `day`, `hardware_class`, `crashed`, `hang`, `is_test`, `channel`, `duration_min`, `end_ts`), `events` / `events_sampled` (wiersz = zdarzenie: `event_id`, `session_id`, `user_id`, `ts`, `type`, `zone`, `frame_ms`, `sample_p`), `frames` (wiersz = klatka: `session_id`, `ts`, `zone`, `frame_ms`, `fps`), `positions` (wiersz = próbka pozycji: `session_id`, `ts`, `x`, `y`, `z`, `zone`), `auth_log` (serwer logowania — wszystkie sesje). Nazwy angielskie jak w specyfikacjach 5.1–5.8; część 6 używa polskich (`projekt.stacja.sesje`) — autor lekcji zostaje przy nazwach ze swojej specyfikacji; ujednolicenie to decyzja nadzorcy.
- **Zasada liczb:** każda specyfikacja podaje kotwice niezależne od ziarna (rachunek albo duża symulacja, opisana jako taka) i mówi, co pochodzi z ziarna. Liczby z symulacji (5.14, 5.16, 5.17, 5.19, 5.24) testować z tolerancją ok. ±10% na co najmniej 1 000 powtórzeniach (5.14, 5.16: na średnich ze 100–200 sesji).

## Wspólne znaczenie kolorów w części 5

- **Niebieski** — populacja / pełne dane / to, co jest w tabeli przed losowaniem.
- **Pomarańczowy** — w próbie / zapisane / wynik z próby (oszacowanie, linia odtworzenia, rozmieszczone sondy).
- **Szary (`muted`)** — poza operatem, odrzucone przez mechanizm doboru, postoje bez zapisu.
- **`ink` przerywana** — prawda znana tylko generatorowi (średnia populacji, prawdziwa trajektoria, prawdziwa liczba).
- **`accent`** — zaznaczenie, predykcja, granice (pas kontrolny, płaszczyzna warstw, lampki przejść przez ściany, woksele ponad typowym maksimum).
- Awaria / błąd / zawieszenie = wyższy klocek (nie kolor) — kolor zostaje dla przynależności do próby.
- **Wyjątki (z legendą na scenie):** 5.8 — pomarańczowy = próbka w Arenie (wszystkie próbki są w próbie); 5.15 — niebieski / pomarańczowy = dwie metody liczenia (po wierszach / ważone czasem); 5.18 — wszystkie zdarzenia niebieskie (to nie próba); 5.13 — prawda jako helisa `ink`, odtworzenie pomarańczowe.

## Powiązania z innymi częściami

- **Zakładamy:** jednostka i poziomy tabel (0.3); średnia ważona (1.13 — 5.7, 5.9, 5.15); dystrybuanta empiryczna (1.8 — 5.23); woksele i gęstość jądrowa (1.15 — 5.17, 5.18); rytm w szeregu (1.16 — 5.4, 5.13); prawdopodobieństwo jako częstość i lejek pierwiastka (2.1 — 5.2, 5.3); obciążenie doboru i lejek (2.4 — 5.6, 5.12); „co najmniej raz” (2.6 — 5.10); Monte Carlo (2.12 — 5.24); paradoks inspekcji (2.15 — 5.12); rozkład dwumianowy (3.2 — 5.5, 5.10); proces Poissona w przestrzeni (3.6 — 5.18); skrót i sól (4.12 — 5.5, 5.21); tasowanie (4.14 — 5.3); zbiornik (4.15 — 5.5, 5.11); ciągi o niskiej rozbieżności i dysk Poissona (4.18 — 5.17, 5.24); losowe kierunki (4.17 — 5.24); statystyka chi-kwadrat (4.19 — 5.23).
- **Zapowiadamy:** rozkład z prób i błąd standardowy jako obiekt (6.1–6.2 — z 5.2, 5.3, 5.20); dobry estymator (6.4 — z 5.2); przedział ufności (6.5 — z 5.10, 5.20, 5.22); przedział dla odsetka przy rzadkich zdarzeniach (6.6 — z 5.10); przedziały percentyli (6.7 — z 5.20); bootstrap grupowy i blokowy (6.9 — z 5.8, 5.19, 5.22); test permutacyjny i „fałszywa liczebność” (7.1 — z 5.8); planowanie mocy (7.7 — z 5.20); wiele porównań (7.8 — z 5.18); podglądanie i kontrola codzienna (7.10 — z 5.23); niezależność jako założenie (7.11 — z 5.19); „nie gorzej niż” (7.12 — z 5.10); karty testów chi-kwadrat zgodności i KS (część 8 — z 5.23); rytmy i autokorelacja w czasie (10.x — z 5.13, 5.8); progi alarmów (10.6 — z 5.23); zmiana pomiaru a zmiana w świecie, wyrównanie składu (11.7, 11.11 — z 5.1, 5.11, 5.14); pseudoreplikacja (12.1 — z 5.8); mapy z normalizacją (12.2 — z 5.17, 5.18); miary trajektorii (12.5 — z 5.14); skupiska (12.7 — z 5.18, 5.19); FPS i czas klatki (12.8 — z 5.15); przeżycie i retencja (12.10 — z 5.12); jakość danych (12.11 — z 5.1, 5.12).

## Funkcje potrzebne z `src/stats` i `src/world`

- **`src/stats/sampling.ts` (planowany, fala B) — zestaw dla całej części:** `srsIndices(N, n, rng, { replace })`, `fpc(n, N)`, `seMean(sd, n, N?)`, `expectedDistinct(N, draws)` (5.3); `systematicIndices(N, k, start)`, `gcd` (5.4; `gcd` jest w `generators.ts`); `bernoulliMask(N, p, rng)`, `hashToUnit(key, salt)` (5.5; `inHashSample`, `hashString32` są w `generators.ts`); `sampleByUnit(rows, unitKey, p, rng | salt)` (5.6); `proportionalAllocation`, `neymanAllocation` (zaokrąglanie `largestRemainder` z `world/util.ts`), `stratifiedMean`, `stratifiedSE` (5.7, 5.17, 5.24); `designEffect(m, icc)`, `effectiveN(n, deff)`, `iccFromGroups(values, groups)` (5.8, 5.19); `horvitzThompsonTotal(values, chance)`, `htVarianceBernoulli(values, p)`, `kishEffectiveN(weights)` (5.9, 5.11, 5.22); `ruleOfThree(n)`, `zeroEventUpperBound(n, level)` (5.10, 5.22); `sampleSizeProportion(p, E, N?)`, `sampleSizeMean(sd, E, N?)`, `sampleSizeQuantile(dist, q, E)` (5.20); `blockSample(blocks, p, rng)` (5.21); `ksDistance(sample, reference)`, `chiSquareGoodnessOfFit(obs, shares)` (5.23 — albo w `htest.ts`).
- **Istniejące w `src/stats`:** `describe.ts` — `mean`, `sd`, `weightedMean`, `histogram`, `ecdf`, `timeBinMeans`; `dist.ts` — `sampleBeta` (5.8), `poissonCdf` (5.18), `chi2Sf` (5.23), `logNormalDist` (5.20), `choleskyDecomposition` (5.19); `prob.ts` — `probNone`, `probAtLeastOnce`, `binomialBetween`; `estimate.ts` — `standardErrorMean`, `standardErrorProportion`; `generators.ts` — `chiSquareCounts`, `sampleWithoutReplacement`, `reservoirSample`; `sequences.ts` — `haltonSequence`, `jitteredGrid`, `poissonDisk`, `regularGrid`, `scalePoints`.
- **`src/world` — istniejące:** `sessions.ts` (`generateSessions` — sprzęt, awarie, lejek w trybie dokładnym); `selection.ts` (cały zestaw obciążeń 5.12, `samplingRateChange`, `inverseChanceTotal`, `brokenSampler`, `srmChiSquare`, `crashLogLoss`); `trajectories.ts` (`generateTrajectory`, `sampleEveryInterval` z drżeniem, `sampleEveryFrame`, `sampleOnMovement` z pulsem, `trackPathLength`, `trackMeanSpeed`, `trackTimeInZones`, `trackVisitCounts`, `trackWallCrossings`); `space.ts` (`zoneBox`, pola `waveField`/`sumFields`/`fieldAtPoints`, woksele `makeVoxelGrid`/`countInVoxels`/`boxIntersectionVolume`, rozmieszczenia `jitteredPointsInBox`/`haltonPointsInBox`/`poissonDiskPointsInBox`, `monteCarloVolumes`, `randomPointInBox`, `randomUnitVector`); `events.ts` (`homogeneousPoissonEvents`, `clusteredEvents`, `iccTruth`, `designEffectTruth`); `telemetry.ts` (`generateFrameSeries`, `generateClusteredSamples`, `sessionsPerUser`); `defaults.ts` (`HARDWARE_SHARES`, `CRASH_CHANCE`, `BASE_FRAME_MS`, `FRAME_FACTOR`, `ZONES`, `DEFAULT_BEFORE_AFTER`, `DEFAULT_TELEMETRY`).
- **`src/world` — do dopisania (jedna wspólna funkcja dla części, np. `stationDay(config, rng)` w nowym `src/world/day.ts` albo w `sessions.ts`):** do tabeli z `generateSessions` dodać `userId` (stały rozkład sesji na użytkownika), `arenaFrameMs` standaryzowany w klasach (25 / 20 / 16; 8 / 3 / 1,5), `clientVersion` (udział starego zależny od sprzętu), `isTest` (boty dopisane), `channel` (beta ze składem), `hang` (tryb dokładny 20 / 8 / 2), `durationMin` (log-normalna 12 / 0,9), `startMin` (z rytmem dobowym), `eventsCount` (63 na sesję, z liczbą błędów i rzadkich typów jako liczniki — bez generowania 630 000 wierszy), wersja dwudniowa (powroty — 5.6). Bez tej funkcji każda lekcja zbuduje to w swoim `model.ts` — wykonalne, ale grozi rozjazdem liczb między lekcjami.

## Życzenia do silnika

- **Brak koniecznych zmian.** Wszystkie lekcje mieszczą się w obecnym kontrakcie: aktorzy `blocks` / `lines` / `axis` / `labels` / `plane`, nakładki `table`, akcje `run` w piaskownicy, predykcje (także z `revealAt`), zadania ośmiu rodzajów z `mistakes`.
- Ułatwienia, nie warunki: (1) powierzchnia-teren (5.19) — da się narysować siatką linii albo klockami, ale aktor „powierzchnia z wysokości” byłby czytelniejszy; (2) `NumericTask.demo` (HANDOFF 10.3) przydałby się w 5.14 zadanie 2 (rysunek okręgu przed odpowiedzią); (3) pokazy „1 000 powtórzeń” liczone porcjami w akcjach — jak w części 6.

## Odstępstwa od planu i decyzje

- **5.13:** plan nie podaje wymagań wstępnych; specyfikacja zakłada 5.4 i 1.16. Koło „kręcące się wstecz” przebrane w karuzelę w Arenie (odtworzenie sesji z telemetrii), drugi przykład — rytm doczytu w czasie klatki.
- **5.10:** w świecie Stacji awarie są częste (15%), więc rzadkim zdarzeniem jest „zawieszenie klienta” (0,3%); główne zadanie planu („0 awarii w 400 sesjach”) brzmi „0 zawieszeń (awarii klienta) w 400 sesjach”.
- **5.12:** plan wymienia siedem obciążeń, zadanie — sześć opisów; obcięcie zostaje w zadaniu jako dystraktor. Obcięcie i cenzurowanie pokazane w jednym kroku z przełącznikiem (najczęściej mylona para).
- **5.17:** linijka planu wymienia też „quasi-losowe” — pokazane jako ciąg Haltona z losowym przesunięciem; „po powierzchni” — jako średnia na podłodze (pole ma składnik pionowy).
- **5.18:** gorący punkt „prawdziwy” rozstrzyga test trwałości (rozmiar × przesunięcie) i porównanie z typowym maksimum szumu, nie test statystyczny (ten — 12.7).
- **5.20:** „wykrycie różnicy” tylko jako reguła `16 × odchylenie² / różnica²` z odesłaniem do 7.7 (moc jeszcze nie wprowadzona).
- **5.21:** rozmiar bloku `TABLESAMPLE` to założenie modelu lekcji (dokumentacja BigQuery mówi tylko o losowaniu bloków danych); tak to podpisujemy.
- **5.22:** „przedział” z planu podany jako „oszacowanie ± dokładność” (termin z 5.20) — pełny sens przedziału ufności ma 6.5. t-digest opisany ogólnie; nie twierdzimy, że używa go BigQuery (`APPROX_QUANTILES` ma własny algorytm).
- **5.23:** bez słów „test” i „wartość p”; KS pokazany razem ze swoją słabością w ogonach (przy 500 sesjach nie widzi utraty sesji > 60 min, prosty licznik ogona — tak).
- **5.24:** pole widzenia tylko jako liczba porównawcza (2,32%), bez rozwijania kąta bryłowego; główne zadanie liczone dla połów Areny (2,61 raza), siatka komórek z drganiem — z symulacji (3,1 raza).
- **Spójność terminów w specyfikacjach 5.1–5.8** (napisanych przed awarią): „szacunek” → hasło „oszacowanie” (patrz wyżej); „jednostka losowania” wprowadza 5.5, 5.6 rozwija; pozostałe terminy zgodne z tabelą.
