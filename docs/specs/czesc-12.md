# Część 12 — Telemetria przestrzeni 3D. Przegląd specyfikacji

Jedenaście lekcji (`12.1.md` … `12.11.md`): 10 rdzeniowych, 1 pogłębienie (12.9). Sceny [3D] tam, gdzie oznacza je plan: 12.1–12.7 i 12.9; płaskie: 12.8, 12.10, 12.11. W każdej scenie 3D trzeci wymiar niesie treść: poziom hierarchii danych (12.1), wielkość nad planem Stacji (12.2, 12.3), piętro, na które przeniósł się ruch (12.4), trasa w przestrzeni (12.5), przepływy między strefami ułożonymi jak w Stacji (12.6), objętość i skupianie w Arenie (12.7), kierunek patrzenia na sferze (12.9). Ściągi: Python i SQL (BigQuery), bez C#.

Część jest „zastosowaniem” — prawie nie wprowadza nowej matematyki. Bierze narzędzia z części 1–11 (efekt schematu, bootstrap grupowy, tasowanie sesji, Kaplan–Meier, średnia ważona, dane kołowe) i pokazuje, w którym miejscu codziennej analizy telemetrii 3D każde z nich ratuje wynik. Każda lekcja zaczyna się od liczby z panelu, która jest błędna albo myląca, i kończy się poprawioną liczbą gotową do raportu.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 12.1 Pseudoreplikacja | R [3D] | Milion próbek pozycji — ile to naprawdę obserwacji? | dane zagnieżdżone próbka → sesja → gracz; efekt schematu na dwóch piętrach (680,7); fałszywe alarmy 94% / 21% / 5%; reguła wyboru jednostki |
| 12.2 Mapy gęstości | R [3D] | Dlaczego połowa mapy ciepła to Taras? | dominacja sesji; cztery sposoby łączenia map (suma, każda sesja tyle samo, obecność, limit); mapa tempa z progiem obecności |
| 12.3 Niepewność mapy | R [3D] | Które gorące miejsca na mapie Areny są prawdziwe? | bootstrap po sesjach → mapa niepewności, mapa ostrożna (dolna granica), powtarzalność gorącego punktu |
| 12.4 Porównanie map przed/po | R [3D] | Tablicę przeniesiono na balkon — czy ruch poszedł za nią? | mapa różnic kontra iloraz map; test w każdym wokselu tasowaniem sesji; 800 testów naraz; poprawka maksimum i skupiskowa w 3D |
| 12.5 Trajektorie | R [3D] | Po buildzie 1.6 gracze chodzą wolniej i prościej — czy na pewno? | droga, prędkość, krętość, czas postoju — każda zależy od kroku zapisu; przepróbkowanie do wspólnego, rzadszego kroku; Fréchet i DTW (idea) |
| 12.6 Przepływy między strefami | R [3D] | Ile gracze naprawdę zostają w Arenie, skoro sesje się urywają? | wizyty z próbek; tabela przejść i diagram przepływów; czas przebywania z urwaniem → Kaplan–Meier (65,5 s zamiast 55 s); pamięć ruchu |
| 12.7 Skupiska zdarzeń | R [3D] | Błędy skupiają się w Tunelu — czy po prostu jest tam więcej ruchu? | intensywność na m³ kontra na godzinę obecności; punkty kontrolne z ruchu graczy jako świat odniesienia dla K Ripleya i gorących miejsc |
| 12.8 Wydajność | R | 76,7 czy 82,5 — ile naprawdę FPS miał przelot testowy? | średni FPS = klatki / czas (średnia harmoniczna); 1% najgorszych klatek; przycięcia jako zdarzenia z tempem; warstwy strefa × sprzęt |
| 12.9 Kierunki | P [3D] | Średni kierunek patrzenia 137,5° — gracze odwracają się od widoku? | średni kierunek przez strzałki; wariancja i odchylenie kołowe; von Mises i κ; średnia wektorów w 3D |
| 12.10 Zachowanie w sesji | R | Build 1.6 ma gorszą retencję — czy po prostu krócej go oglądamy? | lejek (odsetek z poprzedniego kroku); retencja z definicją horyzontu; kohorta i dojrzałość; krzywa powrotów z urwaniem |
| 12.11 Jakość danych | R | Zanim cokolwiek policzysz: co jest nie tak z tą tabelą? | lista kontrolna: kompletność, duplikaty, ruch testowy, zegary, braki, mieszanie wersji, proporcje próby — każda usterka przesuwa wynik w jedną stronę |

**Nić przewodnia.** (A) **12.1 — fundament:** w danych 3D wierszy jest milion, a obserwacji tyle, ile graczy (albo sesji); każda dalsza lekcja liczy niepewność po sesjach lub graczach i odsyła tu. (B) **12.2–12.4 — mapy:** jak zbudować mapę, która odpowiada na zadane pytanie (12.2), jak pokazać, gdzie jest pewna (12.3), jak porównać dwie mapy bez fałszywych alarmów w tysiącach wokseli (12.4). Wszystkie trzy losują i tasują **całe sesje**. (C) **12.5–12.7 — ruch i zdarzenia:** miary trasy zależne od zapisu (12.5), ruch jako przejścia i czasy pobytu z urwaniem (12.6), zdarzenia mierzone względem ruchu, nie względem pustej przestrzeni (12.7). Wspólna myśl: najpierw ustal, ile było „okazji” (czasu obecności, kroku zapisu, czasu obserwacji), potem licz. (D) **12.8–12.9 — szczególne wielkości:** liczby, których nie wolno uśredniać zwykłą średnią (FPS — przez odwrotność, kąty — przez koło). (E) **12.10–12.11 — sesja i tabela jako całość:** zachowanie w czasie z urwaniem (12.10, powtarza mechanizm 12.6 na dniach zamiast sekund), a na końcu lista kontrolna, która zbiera pułapki całej części w jedną procedurę (12.11).

**Trudność.** 12.1 — jeden wzór (efekt schematu) i symulacja; 12.2 — udziały i ilorazy; 12.3–12.4 — symulacyjne (bootstrap, tasowanie), najtrudniejsza 12.4 (poprawki na wiele testów w 3D); 12.5 — geometria tras, bez nowych testów; 12.6 i 12.10 — Kaplan–Meier ręcznie (12.6 na 10 wizytach, 12.10 na kohortach); 12.7 — procesy punktowe (wymaga 8.H1–8.H3); 12.8 — najprostsza rachunkowo, można ją czytać zaraz po 12.1; 12.9 (P) — trygonometria tylko jako „cosinus = w przód, sinus = w prawo”; 12.11 — synteza bez nowej matematyki. Rdzeń bez pogłębienia: 12.1 → 12.2 → 12.3 → 12.4 → 12.5 → 12.6 → 12.7 → 12.8 → 12.10 → 12.11.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| pseudoreplikacja, dane zagnieżdżone | pseudoreplication, nested data | 12.1 |
| dominacja sesji, mapa obecności, limit na sesję, mapa tempa, próg obecności | session dominance, presence map, per-session cap, rate map, minimum exposure | 12.2 |
| mapa niepewności, powtarzalność gorącego punktu | uncertainty map, hotspot reproducibility | 12.3 |
| mapa różnic, iloraz map | difference map, ratio map | 12.4 |
| krętość, przemieszczenie, czas postoju, próg postoju, przepróbkowanie, odległość Frécheta, dopasowanie DTW | tortuosity, net displacement, stop time, stop speed threshold, resampling to a common step, Fréchet distance, dynamic time warping | 12.5 |
| wizyta, czas przebywania, diagram przepływów, tabela przejść drugiego rzędu | visit, dwell time, flow diagram, second-order transition table | 12.6 |
| punkty kontrolne, intensywność odniesienia | control points, reference intensity | 12.7 |
| średni FPS, chwilowy FPS, średnia harmoniczna, 1% najgorszych klatek, przycięcie (definicja z progiem) | average FPS, instantaneous FPS, harmonic mean, 1% low, stutter | 12.8 |
| średni kierunek, wariancja kołowa, odchylenie kołowe, rozkład von Misesa, parametr skupienia | mean direction, circular variance, circular standard deviation, von Mises distribution, concentration parameter κ | 12.9 |
| lejek, retencja, kohorta, czas do powrotu, dojrzałość kohorty | funnel, retention, cohort, time to return, cohort maturity | 12.10 |
| duplikat, klucz deduplikacji, ruch testowy, czas klienta, czas serwera, brak danych, mieszanie wersji klienta | duplicate record, deduplication key, bot and tester traffic, client timestamp, server timestamp, missing value, client version mixing | 12.11 |

**Ustalenia o terminach (dla autorów i innych części):**
- **„czas obecności”** = [[czas obserwacji]] (1.12) liczony dla jednego miejsca; plan pisze „czas ekspozycji” — w tekstach części 12 zawsze „czas obecności”, link do hasła z 1.12 (bez nowego hasła). Używają: 12.2, 12.4, 12.7.
- **„mapa gęstości”** — właściciel 1.15. Jeśli w `src/lessons/1.15/glossary.ts` hasła nadal brak, dodaje je 12.2 z 1.15 jako pierwszą lekcją w `lessons` (uwaga w 12.2).
- **„przycięcie”** pada od 2.1 jako słowo potoczne (flaga w sesji); hasło słownika z mierzalną definicją (klatka > 50 ms) daje 12.8. Jeśli hasło już istnieje w innym `glossary.ts` — 12.8 tylko dopisuje próg.
- **„tabela przejść”, „łańcuch Markowa”** — 2.16; 12.6 dokłada tylko „drugiego rzędu”. **„krzywa Kaplana–Meiera”, „narażeni”** — 8.I1; 12.6 i 12.10 używają, nie wyprowadzają.
- **„wypadkowa”, „średnia długość wypadkowej”, „dane osiowe”, „test Rayleigha”** — 8.H8; 12.9 używa.
- **„mapa udziałów”, „przesunięty ruch”, „poprawka maksimum”, „poprawka skupiskowa”, „masa skupiska”** — 8.H6; 12.2 i 12.4 używają.
- **„mechanizmy braków”** (zupełnie losowe / zależne od innej kolumny / od wartości) — 14.4; 12.11 ich nie nazywa.
- **„retencja”** zawsze z horyzontem („w ciągu 7 dni od pierwszej sesji”); w 12.10 retencja = `1 − przetrwanie`, bo zdarzeniem jest powrót.

## Wspólne dane i kolory

**Dane.** Wszystkie lekcje biorą liczby ze świata Stacji; każda ma własny, mały model w `model.ts` z liczbami dobranymi do czytelnych rachunków (kotwice przeliczone w specyfikacjach) i z ziarnem domyślnym wybieranym skryptem tam, gdzie zdania kroków zależą od losowania (12.1, 12.2, 12.3, 12.4, 12.6). Wspólne elementy:
- udziały czasu stref z łańcucha `DEFAULT_ZONE_CHAIN` (Hol 15,1 / Galeria 14,3 / Warsztat 21,9 / Taras 5,0 / Tunel 3,9 / Arena 39,7%) — 12.2, 12.6, 12.7, 12.10;
- pudełko Areny x −4…10, y 0…6, z −10…−4 (`zoneBox('arena')`) — 12.1, 12.3, 12.4, 12.7 (zgodne z częścią 5);
- sesje logarytmiczno-normalne (mediana 12 min, rozrzut logarytmu 0,9, średnio 18,0 min) — 12.7, 12.11; w 12.6 krótsze (mediana 6 min), żeby urwań było dużo;
- czasy klatek Areny 25 / 20 / 16 ms (słaby / średni / mocny; `zoneFrameMs`) — 12.8, 12.11; sprzęt 25 / 45 / 30%, awarie 27 / 14 / 7% (`generateSessions`) — 12.11;
- buildy: 1.5 → 1.6 (12.5 — zmiana kroku zapisu; 12.10 — kohorty), 1.7 (12.4 — tablica na balkonie; 12.7 — kolejka do Areny; 12.11 — wdrożenie w połowie tygodnia). Te same numery buildów oznaczają w różnych lekcjach różne zmiany — każda lekcja mówi, co zmienił „jej” build; nie wiązać ich fabularnie.

**Kolory w całej części:**
- **niebieski** = obecność, czas, stan bazowy: kropki i słupki ruchu (12.1–12.3, 12.7), obserwacja urwana (12.6, 12.10), dane, jakie są (12.11);
- **pomarańczowy** = zdarzenie albo problem: próbka w Arenie / alarm (12.1), wkład jednej sesji (12.2 obwódka, 12.3), błąd (12.7), wyjście ze strefy (12.6), przycięcie (12.8), wiersze problematyczne (12.11), zła średnia (12.9);
- w porównaniach przed/po: **niebieski = przed (1.5), pomarańczowy = po (1.6)** (12.5, 12.8, 12.10); w mapie różnic 12.4 **pomarańczowy = więcej „po”, niebieski = mniej „po”** (jak 8.H6);
- `blueSoft` = świat bez efektu / niepewność / bootstrap; `accent` = wynik, próg, werdykt; `muted` = odrzucone, zła metoda.
Każda lekcja ma legendę; znaczenia w obrębie lekcji się nie zmieniają.

## Powiązania z innymi częściami

- **Zakładamy:** 0.2 (dane kołowe), 0.3 (jednostka analizy, agregacja), 1.12 (tempo, czas obserwacji), 1.13 (średnia ważona), 1.14 (warstwy, efekt składu), 1.15 (woksel, mapa gęstości, wygładzanie), 2.4 (łańcuch szans warunkowych), 2.16 (tabela przejść), 3.6 (proces Poissona), 3.14 (krzywa przetrwania), 5.8 (efekt schematu, efektywna liczebność), 5.12 (cenzurowanie), 5.13–5.15 (częstość próbkowania, ścinanie zakrętów, zapis co klatkę), 5.18 (gorący punkt), 5.23 (niezgodność proporcji próby), 6.6, 6.8, 6.9 (przedziały, bootstrap, bootstrap grupowy), 7.1 (tasowanie), 7.8 (wiele porównań), 8.H1–8.H3, 8.H6, 8.H8 (przestrzeń i kierunki), 8.I1 (Kaplan–Meier), 10.8 (dane spóźnione), 11.4 (niepełne przyjęcie).
- **Zapowiadamy:** 9.11 (modele wielopoziomowe — z 12.1), 11.11–11.12 (skład sesji, rozkład zmiany średniej — z 12.4 i 12.8), 8.I2–8.I3 (log-rank, Cox — z 12.6 i 12.10), 14.4 (mechanizmy braków — z 12.11), 14.7 (tabela kohort — z 12.10), 14.17 (wartości skrajne — z 12.8); studia 13.S3 (mapy i przepływy — 12.4, 12.6), 13.S4 (retencja — 12.10), 13.S5 (krok zapisu — 12.5).
- **Wymagania wstępne do dopisania w spisie** (registry ich nie podaje; proponowane w specyfikacjach): 12.6 `req: ['2.16', '8.I1']`, 12.9 `req: ['0.2', '8.H8']`, 12.10 `req: ['8.I1']`, 12.11 `req: ['5.23', '10.8']`.

## Funkcje potrzebne z src/stats i src/world

- **world/events.ts:** `iccTruth`, `designEffectTruth`, `generateMultiSessionPositions`, `exposureEvents`, `tunnelScenario`, `DEFAULT_EXPOSURE`.
- **world/space.ts:** `zoneBox`, `boxVolume`, `randomPointInZone`, `randomVonMisesFisher`.
- **world/trajectories.ts:** `generateTrajectory`, `sampleEveryInterval`, `trackPathLength`, `trackMeanSpeed`, `trackTortuosity`, `trackStopTime`, `trackTimeInZones`, `DEFAULT_ZONE_CHAIN`, `chainMatrix`, `chainTruth`; **world/defaults.ts:** `SPAWN_POINTS`.
- **world/telemetry.ts:** `generateFrameSeries`, `frameStats`, `fpsBySegment`, `zoneFrameMs`, `HARDWARE`.
- **world/sessions.ts / selection.ts:** `generateSessions`, `drawPlayerWorld`, `injectDuplicates`, `addBotsAndTesters`, `skewClocks`, `injectMissing`, `mixClientVersions`, `adoptionShare`, `srmChiSquare`, `brokenSampler`.
- **stats/spatial.ts:** `makeGrid`, `sessionMaps`, `densityMap` (z normalizacją), `sessionDominance`, `exposureRateMap`, `smoothMap`, `bootstrapDensityMap`, `compareDensityMaps`, `gridClusters`, `gridNeighbors`, `regionIntensities`, `ripleyKCorrected`, `countPointsInGrid`, `resampleTrackByTime`, `trackSummaryAtStep`, `discreteFrechet`, `dynamicTimeWarping`, `zoneVisitsFromSamples`, `transitionTable`, `dwellTimeData`, `dwellTimeSummary`.
- **stats/circular.ts:** `circularMean`, `naiveMeanAngle`, `meanResultantLength`, `circularVariance`, `circularStd`, `vonMisesPdf`, `vonMisesSamples`, `vonMisesFit`, `yawPitchToVector`, `sphericalMean`.
- **stats/survival.ts, htest-survival.ts:** `kaplanMeier`, `medianSurvival`, `censorAtHorizon`, `survivalAt`, `naiveRetention`, `compareSurvivalAt`.
- **stats (testy i rozkłady):** `welchTTest`, `poissonRatioTest` (htest-two.ts), `adjustPValues` (htest-multiple.ts), `densityMapComparison` (htest-spatial.ts), losowanie beta, dwumianowe, wielomianowe, Dirichleta (albo przez znormalizowane gamma), `poissonSf` (dist.ts).

Konwencje, na które uważać (opisane w uwagach lekcji): `trackSummaryAtStep` podaje prostoliniowość i próg postoju 0,1 m/s — 12.5 używa krętości i 0,2 m/s; `circular.ts` liczy w radianach przeciwnie do wskazówek zegara — 12.9 mówi „zgodnie z ruchem wskazówek, 0° = widok”; funkcje przetrwania liczą „koniec”, a 12.10 liczy powrót (retencja = 1 − przetrwanie).

## Życzenia do silnika

Brak. Wszystkie lekcje mieszczą się w obecnych aktorach sceny, nakładkach i ośmiu rodzajach zadań. Ciężkie rachunki (1 000 światów w 12.1, 999 tasowań × 800 wokseli w 12.4, 200 tras w 12.5) liczone porcjami w `DemoAction` albo raz w `apply` z mniejszą liczbą powtórzeń — opisane w uwagach lekcji. Zadanie 1 w 12.9 obchodzi porównywanie kątów prośbą o wynik z zakresu −180…180.

## Odstępstwa od planu i decyzje

- **12.2:** „czas ekspozycji” z linijki planu → „czas obecności” (alias czasu obserwacji z 1.12), żeby nie wprowadzać drugiego hasła na to samo pojęcie. Oprócz normalizacji z planu lekcja pokazuje, że dzielenie przez liczbę sesji **nie** zmienia kształtu mapy; naprawą są: każda sesja tyle samo, limit na sesję albo mapa obecności.
- **12.5:** w danych lekcji build 1.6 nie zmienia zachowania, tylko krok zapisu (0,2 s → 1 s) — dzięki temu każda różnica w raporcie jest artefaktem zapisu i da się to pokazać czysto. Podobieństwo tras (Fréchet, DTW) tylko na poziomie idei, jak w planie.
- **12.6:** spis nie podaje wymagań; lekcja opiera się na 2.16 i 8.I1 (propozycja wpisu wyżej).
- **12.8:** „przycięcie” dostaje mierzalną definicję (klatka > 50 ms) i hasło słownika, choć słowo pada od 2.1.
- **12.9:** „dane na sferze” zrealizowane jako średnia wektorów kierunku w 3D (Arena, hologram) i nazwa rozkładu von Misesa–Fishera; bez testów na sferze.
- **12.10:** „powroty” z linijki planu = retencja i czas do powrotu; „krzywe przetrwania” liczone dla zdarzenia „powrót”. Bez log-rank i Coxa (8.I2, 8.I3).
- **12.11:** mechanizmy braków tylko opisowo („braki zależą od sprzętu”), nazwy zostają dla 14.4; spóźnione dane tylko odsyłaczem do 10.8.
