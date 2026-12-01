# Część 8 C–E — Katalog testów: pary, więcej niż dwie grupy, zgodność z rozkładem. Przegląd specyfikacji

Dwadzieścia jeden kart-lekcji: tabela C (`8.C0.md` … `8.C5.md`), tabela D (`8.D1.md` … `8.D9.md`) i tabela E (`8.E1.md` … `8.E4.md`). Sceny `[3D]`: tylko 8.D1 i 8.D5 (zgodnie z planem); reszta płaska. Ściągi: Python i SQL (BigQuery); C# usunięty z zakresu na prośbę użytkownika — nie występuje w żadnej z tych specyfikacji.

## Stała budowa karty
Jak w części 8 A–B (`czesc-8AB.md`): **pytanie → dane wejściowe → miara testowa słownie → świat „bez efektu” → algorytm krok po kroku → założenia → pułapki → wielkość efektu → odpowiednik symulacyjny → kod**. Nakładka „karta testu” (`TableOverlay`, `corner`) wypełniana w krokach; druga tabela w `corner-left` (8.D1, 8.D6). Pierwszy krok zawsze „Pytanie i dane wejściowe” (z szarym odczytem testu, który tu nie pasuje albo odpowiada na inne pytanie), ostatni — odpowiedź. Trzy zadania stałe oznaczone „(stałe 1/2/3)”: (1) policz miarę ręcznie na małym zbiorze, (2) znajdź błąd w notatce analityka (4 zdania, 2 błędne), (3) manipulacja — złam założenie suwakiem o 4–5 ustawieniach, warunek „najmniejsze ustawienie, przy którym…”, odsetki z akcji na wspólnych liczbach losowych (offline podane w specyfikacjach). Lekcja 8.C0 jest wprowadzeniem (`lek`, nie karta testu) — nie ma karty, ale ma zadania tego samego rodzaju.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Nagłówek | Co dokłada |
|---|---|---|---|
| 8.C0 Pary kontra grupy | R | Ci sami gracze przed i po — dlaczego test grup nic nie widzi? | dane sparowane, różnica w parze, zmienność między jednostkami; `wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja` |
| 8.C1 Test t dla par | R | O ile zmienił się czas klatki każdego gracza? | test t na różnicach, d dla różnic, przedział |
| 8.C2 Wilcoxon dla par | R | Jeden gracz miał tydzień przycięć… | rangi różnic; odporność na jedną parę |
| 8.C3 Znaków dla par | P | 26 „płynniej”, 10 „gorzej” — wystarczy? | tylko kierunek zmiany; dwumian ½ |
| 8.C4 Permutacyjny dla par | R | Odwróć „przed” i „po” u losowych graczy | odwracanie znaków; dowolna miara ustalona z góry |
| 8.C5 McNemar | P | Awaria tak/nie u tych samych graczy | tabela zmian, pary niezgodne |
| 8.D1 Analiza wariancji jednoczynnikowa | R [3D] | Cztery buildy — czy któryś odstaje? | sumy kwadratów między/wewnątrz, F, eta kwadrat |
| 8.D2 Analiza wariancji Welcha | P | Build z 6 rozrzuconymi sesjami | wagi grup przy różnych rozrzutach |
| 8.D3 Kruskal–Wallis | R | Jedno zawieszone ładowanie psuje analizę wariancji | analiza wariancji na rangach, epsilon kwadrat |
| 8.D4 Porównania po fakcie | R | Który od którego? | Tukey, Games–Howell, Dunn; macierz par |
| 8.D5 Dwuczynnikowa i interakcje | P [3D] | Build 1.5 przyspieszył — ale komu? | czynnik, efekt główny, interakcja |
| 8.D6 Powtarzane pomiary / Friedman | P | Ośmiu testerów, trzy buildy | wycięcie zmienności jednostek, rangi w wierszu, sferyczność |
| 8.D7 Q Cochrana | D | Przycięcie tak/nie u tych samych testerów w trzech buildach | McNemar dla > 2 warunków |
| 8.D8 Chi-kwadrat niezależności | R | Słaby sprzęt pada na pamięci, mocny na sieci | tabela oczekiwana dowolnego rozmiaru, V Craméra, reszty skorygowane |
| 8.D9 Trend Cochrana–Armitage’a | D | Im wyższe ustawienia grafiki, tym więcej awarii? | punktacja poziomów; węższe pytanie = większa moc |
| 8.E1 Chi-kwadrat zgodności | R | Taras dostaje za dużo startów | stopnie swobody z parametrami z danych, w Cohena |
| 8.E2 KS (1 próba) | R | Zrzuty mają przychodzić losowo co 30 s | schodki kontra krzywa ustalona z góry |
| 8.E3 Anderson–Darling | P | Środek pasuje, ogon nie | waga ogonów; dopasowanie parametrów odbiera czułość |
| 8.E4 Shapiro–Wilk, Lilliefors | P | „Dane nienormalne, p < 0,001” — i co z tego? | W jako prostość wykresu QQ; Lilliefors; duża próba |

Nić przewodnia:
- **C** zaczyna od pokazania, *dlaczego* pary są inne niż grupy (8.C0: te same 12 graczy, grupy p = 0,53, pary p = 0,0014), potem przechodzi przez te same dane różnymi miarami: średnia różnic (8.C1) → rangi (8.C2, z jednym „zepsutym” graczem) → sam kierunek (8.C3) → dowolna miara przez odwracanie znaków (8.C4) → dane tak/nie (8.C5). Każda karta C to test z części A zastosowany do różnic.
- **D** idzie od jednego czynnika (8.D1 → wersja odporna na różne rozrzuty 8.D2 → na rangach 8.D3 → „które pary” 8.D4) do dwóch czynników (8.D5) i do powtarzanych pomiarów (8.D6 — „8.C dla wielu warunków”; 8.D7 — „McNemar dla wielu warunków”). Ostatnie dwie karty D przechodzą do tabel: dowolna tabela kategorii (8.D8) i jej wersja dla uporządkowanych poziomów (8.D9).
- **E** odwraca pytanie: nie „czy grupy się różnią”, tylko „czy dane pasują do zakładanego rozkładu”. Kategorie (8.E1) → wartości ciągłe, rozkład ustalony z góry: KS (8.E2), czulszy w ogonach AD (8.E3) → rozkład normalny z parametrami z danych (8.E4). Motyw E: **skąd biorą się parametry** — z góry (specyfikacja) czy z tych samych danych (stopień swobody w 8.E1, przyleganie krzywej w 8.E2/8.E3, osobne tablice w 8.E4).
- **Motyw wspólny C–E: jednostka i niezależność.** Zadania stałe 3 w kilku kartach łamią niezależność na różne sposoby: stała kolejność warunków (8.D6, 8.D7), wiele awarii jednego gracza (8.D8), powielone starty po jednym losowaniu (8.E1), zaokrąglone znaczniki czasu (8.E2 — ciągłość), dopasowanie parametrów (8.E3), wielkość próby (8.E4). Każdy pokazuje inny mechanizm — nie dubluj ich w nowych zadaniach.
- **Trudność:** C i 8.D1–8.D4 liczą na kilkunastu–kilkudziesięciu liczbach; 8.D5–8.D7 dokładają drugi wymiar tabeli danych; 8.D8–8.D9 i 8.E1 to rachunek na liczebnościach (najprostszy arytmetycznie, ale z subtelnościami stopni swobody i wielu komórek); 8.E2–8.E4 wymagają schodków i dystrybuanty (1.8) — najbardziej abstrakcyjne, dlatego na końcu.

## Kto wprowadza który termin

| Termin (PL) | EN | Lekcja |
|---|---|---|
| dane sparowane, różnica w parze, zmienność między jednostkami | paired data, within-pair difference, between-unit variability | 8.C0 |
| test t dla par, d dla różnic | paired t-test, d_z | 8.C1 |
| test Wilcoxona dla par | Wilcoxon signed-rank test for paired data | 8.C2 |
| test znaków dla par | paired sign test | 8.C3 |
| odwracanie znaków, test permutacyjny dla par | sign-flipping, paired permutation test | 8.C4 |
| tabela zmian, pary niezgodne, test McNemara | paired 2 × 2 table, discordant pairs, McNemar's test | 8.C5 |
| analiza wariancji, suma kwadratów, średni kwadrat, statystyka F, eta kwadrat | ANOVA, sum of squares, mean square, F statistic, eta squared | 8.D1 |
| analiza wariancji Welcha | Welch's ANOVA | 8.D2 |
| test Kruskala–Wallisa, epsilon kwadrat | Kruskal–Wallis test, epsilon squared | 8.D3 |
| porównania po fakcie, rozkład rozstępu studentyzowanego, test Tukeya, Gamesa–Howella, Dunna | post hoc comparisons, studentized range, Tukey's HSD, Games–Howell, Dunn's test | 8.D4 |
| czynnik, analiza wariancji dwuczynnikowa, efekt główny, interakcja czynników | factor, two-way ANOVA, main effect, interaction | 8.D5 |
| powtarzane pomiary, analiza wariancji z powtarzanymi pomiarami, test Friedmana, sferyczność | repeated measures, RM-ANOVA, Friedman test, sphericity | 8.D6 |
| test Q Cochrana | Cochran's Q test | 8.D7 |
| test chi-kwadrat niezależności, tabela oczekiwana, V Craméra, reszta skorygowana | chi-squared test of independence, expected table, Cramér's V, adjusted residual | 8.D8 |
| test trendu Cochrana–Armitage’a, punktacja poziomów | Cochran–Armitage trend test, scores | 8.D9 |
| test chi-kwadrat zgodności, w Cohena | chi-squared goodness-of-fit test, Cohen's w | 8.E1 |
| test Kołmogorowa–Smirnowa dla jednej próby | one-sample KS test | 8.E2 |
| test Andersona–Darlinga | Anderson–Darling test | 8.E3 |
| test Shapiro–Wilka, test Lillieforsa | Shapiro–Wilk test, Lilliefors test | 8.E4 |

**Używane, wprowadzane wcześniej (najważniejsze):** dystrybuanta empiryczna, wykres kwantyl–kwantyl (1.8), skośność (1.7), korelacja i kowariancja (1.10), rangi (1.11), tabela krzyżowa, odsetek z wiersza, punkt procentowy (1.12), paradoks Simpsona (1.14), wariancja sumy (2.10), rozkład dwumianowy (3.2), Poissona i nadmierna zmienność (3.5), proces Poissona (3.6), wielomianowy (3.7), normalny (3.9), wykładniczy (3.10), logarytmiczno-normalny (3.12), t / chi-kwadrat / F (3.16), zmienność między / wewnątrz grup (3.17), statystyka chi-kwadrat i test generatora (4.19), statystyka chi-kwadrat zgodności, statystyka KS, reprezentatywność (5.23), błąd standardowy (6.2), centralne twierdzenie graniczne (6.3), przedziały (6.6), bootstrap (6.8), cała część 7 (test permutacyjny, p, moc, wielkość efektu, wiele porównań, ogród ścieżek, założenia, równoważność, drzewo wyboru), oraz z 8.A–B: test t, test znaków, Wilcoxon rangowanych znaków, test dwumianowy, test z, test dwóch odsetków, chi-kwadrat 2 × 2 i liczebność oczekiwana, Fisher, KS dla dwóch prób, Levene.

## Wspólne dane w części

| Zestaw | Lekcje | Liczby |
|---|---|---|
| 12 graczy Areny przed/po buildzie 1.5 (przed 16,2…25,8 ms, różnice średnio −0,8 ms, korelacja 0,977) | 8.C0, 8.C1, 8.C2 i 8.C4 (gracz 9: +5,7 zamiast +0,4) | stałe w module wspólnym C |
| 40 testerów: płynniej / gorzej / bez różnicy 26 / 10 / 4 | 8.C3 | — |
| 400 graczy, awaria tak/nie w tygodniu przed i po: 30 / 38 / 18 / 314 | 8.C5 | — |
| 4 buildy × 10 sesji (średnie 20,0 / 19,0 / 21,2 / 20,2) | 8.D1, 8.D4 | stała tabela |
| 1.5 / 1.6 po 20 sesji, 1.7-beta 6 sesji z odch. 4 ms | 8.D2, 8.D4 (Games–Howell) | — |
| Czasy ładowania trzech stref po 6 sesji (Galeria z 14,8 s) | 8.D3, 8.D4 (Dunn) | — |
| Build 1.4 / 1.5 × sprzęt, po 8 sesji | 8.D5 | — |
| 8 testerów × 3 buildy (czas klatki) | 8.D6 | — |
| 12 testerów × 3 buildy (przycięcie tak/nie) | 8.D7 | — |
| 600 awarii: sprzęt × rodzaj (pamięć / GPU / sieć) | 8.D8 | — |
| 4 poziomy grafiki × 150 sesji, awarie 10 / 12 / 16 / 22 | 8.D9 | — |
| 600 startów z `SPAWN_POINTS` (1/3 Hol, 1/6 reszta); 200 sesji Tunelu — przycięcia 0–4 | 8.E1 | `SPAWN_POINTS` (3.7) |
| 20 odstępów zrzutów w Arenie, specyfikacja: wykładniczy, średnia 30 s | 8.E2 | proces Poissona (3.6/3.10) |
| 40 ładowań Tarasu, specyfikacja log-normalna (mediana 3,5 s, σ log 0,4) | 8.E3 | σ = `loadSigma` 0,4; mediana 3,5 s to deklaracja dostawcy (świat: `loadMedianSec` 8 / 5 / 3 s wg sprzętu) — dane lekcji stałe |
| 25 sesji Galerii (mieszanka sprzętu); 5 000 sesji log-normalnych | 8.E4 | `SESSION_FRAME_LOG_SD` |

## Wspólne znaczenie kolorów
- **Tabela C:** niebieski = przed, pomarańczowy = po (jak pilot 7.1 i tabela B). Nitki par `ink` (poprawa) / `accent` (pogorszenie); różnice — szare `neutral`.
- **Tabela D (8.D1–8.D6):** pomarańczowy = **między grupami (sygnał)**, niebieski = **wewnątrz grup (szum)** — ustalone w 8.D1, obowiązuje w całej tabeli D.
- **Tabele kategorii (8.D7–8.D9, 8.E1):** zaobserwowane = pomarańczowe (kafle, klocki, słupki); oczekiwane = obrys `ink`; reszty: nadmiar pomarańczowy, niedobór niebieski (legenda w lekcji). W 8.D7 „tak” pomarańczowe, „nie” pusty obrys `neutral`; jednostki bez informacji przygaszone `muted`.
- **Tabela E (8.E2–8.E4):** dane (schodki, punkty QQ) pomarańczowe, krzywa / prosta modelu `ink`, odstęp D `accent`, krzywa wagi w 8.E3 `neutral`.
- Wszędzie: `blueSoft` = świat bez efektu (histogramy z tasowań i symulacji), `accent` = wynik z danych i ogony, metoda niepasująca do danych = szary odczyt.

## Powiązania z innymi częściami
- **Zakładamy:** opis (1.7, 1.8, 1.10, 1.11, 1.12, 1.14), rozkłady (3.2–3.17), generator i jego testy (4.19), reprezentatywność (5.23), estymację (6.2, 6.3, 6.6, 6.8), całą część 7 i karty 8.A–B.
- **Zapowiadamy:** 9.x (regresja — analiza wariancji jako regresja z czynnikami 9.6, regresja logistyczna dla trendu 9.8, modele wielopoziomowe dla wielu sesji gracza 9.11), 10.x (klatki jednej sesji nie są niezależne), 11.x (porównania przed/po: zagrożenia 11.4, kolejność i uczenie się), 12.1 (pseudoreplikacja — ta sama myśl co pułapki „licz po sesjach / po awariach”).
- **Uwaga dla architekta części 7:** 7.11 pułapka 1 i 7.14 zadanie 3 odsyłają do 8.E4 — liczby się zgadzają (5 000 sesji lekko skośnych: Shapiro–Wilk odrzuca, test średniej trzyma 5%).

## Czego część potrzebuje z `src/stats` i `src/world`
- **Już jest (sprawdzone w kodzie):** htest-one.ts — `pairedTTest`, `pairedWilcoxon`, `pairedSignTest`, `signFlipTest`, `pairedPermutationTest`, `mcNemarTest`, `binomialTest`, `oneSampleTTest`; htest-groups.ts — `oneWayAnova`, `welchAnova`, `kruskalWallis`, `tukeyHSD`, `gamesHowell`, `dunnTest`, `twoWayAnova`, `repeatedMeasuresAnova`, `friedmanTest`, `cochranQ`, `leveneTest`, `kGroupPermutationTest`, `groupMeanIntervals`; htest-tables.ts — `chiSquareIndependence` (z resztami Pearsona), `contingencyPermutationTest`, `cochranArmitageTrend`, `twoProportionZTest`; htest-fit.ts — `chiSquareGoodnessOfFit` (z `ddof`), `chiSquareGoodnessOfFitMonteCarlo`, `ksOneSample`, `kolmogorovExactCdf`, `andersonDarlingNormal`, `shapiroWilk`, `lillieforsTest`; htest-effect.ts — `cohensD`, `cohensW`, `cramersV`, `expectedCounts`, `etaSquared`, `omegaSquared`, `sumsOfSquares`; htest-multiple.ts — Holm; dist.ts — `chi2Sf`, `fSf`, `tSf`, `normalSf`, `binomialCdf`, `poissonPmf`, `logNormalDist`.
- **Do dopisania (stats):** `adjustedResiduals(table)` (8.D8); `cochranQExact(rows)` albo opcja `exact` w `cochranQ` (8.D7); nachylenie i rozkład chi-kwadrat na trend + resztę w `cochranArmitageTrend` (8.D9 — albo w `model.ts`); **`andersonDarling(xs, cdf, { rng })`** dla rozkładu ustalonego z góry, p z symulacji (8.E3 — bez tego karta niewykonalna); `skewness` w describe.ts, jeśli brak (8.E4); `sampleMultinomial`, jeśli brak (8.E1 — można zastąpić `drawCategories`).
- **Do dopisania (świat):** `generatePairedUnits` (jednostki × warunki, wartości ciągłe; 8.C0–8.C4, 8.D6), `generatePairedBinary` (jednostki × warunki tak/nie, skłonność jednostki z rozkładu beta, okna o zadanej długości, uczenie się na rundę i kolejność stała/losowa; 8.C5, 8.D7), generator awarii z rodzajem i graczem (8.D8; może być lokalny w `model.ts`), opcje w `randomSpawnPoint`: wadliwe udziały i „m odrodzeń w strefie” (8.E1), generator odstępów zdarzeń wykładniczy / jednostajny / mieszanka z zaokrąglaniem znaczników (8.E2), „doczyt” w czasach ładowania (8.E3), mieszanka sprzętu w średnich sesji (8.E4).

## Życzenia do silnika
Brak. Wszystkie karty mieszczą się w tym, co silnik potrafi: klocki, siatki kafli, słupki, schodki i krzywe, histogramy z akcji, nakładki tabel `corner` / `corner-left`, przełączniki i suwaki w krokach, predykcje. Najcięższe akcje (8.D8 zadanie 3: 3 000 światów × 600 awarii; 8.E4: Shapiro–Wilk na 5 000 wartościach × setki prób) liczyć porcjami poza klatką, jak w 8.B2.

## Odstępstwa od planu i decyzje
- **8.D7, 8.D9:** spis nie podaje wymagań wstępnych — specyfikacje zakładają 8.C5 / 8.D6 (dla 8.D7) i 8.D8 / 8.B10 (dla 8.D9); warto dopisać `req` w registry.ts (decyzja nadzorującego).
- **8.D8:** wprowadza „resztę skorygowaną” (spoza linijki planu) — bez niej pytanie „gdzie siedzi związek” nie ma poprawnej odpowiedzi, a reszty Pearsona z progiem 2 są zbyt ostrożne (w świecie bez związku przekroczenie w 3% tabel, reszty skorygowane — 27%, z poprawką na 9 komórek — 4%).
- **8.E1:** plan wymienia użycia „reprezentatywność próby, równomierność generatora”; obie mają już swoje lekcje (5.23, 4.19), więc karta skupia się na tym, czego tamte nie mają: stopnie swobody z parametrem z danych, p z symulacji, w Cohena, reszty; reprezentatywność wraca w zadaniu 2, generator w pytaniu (`SPAWN_POINTS` zamiast „sześciu stref po równo” — świat ma 6 punktów w 5 strefach, Tunel bez startu).
- **8.E3:** w kodzie jest tylko `andersonDarlingNormal` (normalność z parametrami z danych); karta wymaga wersji dla rozkładu ustalonego z góry (jak KS w 8.E2) — dopisać `andersonDarling`. Pokazany „ogon” to celowo dobrany przykład (zestaw z ziarna 96 modelu „10% doczytów × 2,5”): na typowym zestawie z tego modelu AD wykrywa niezgodność w 32%, KS w 15% — liczby mocy są w lekcji obok, żeby nie sugerować, że AD zawsze wygrywa.
- **8.E4:** zestaw A (25 sesji) jest dobrany z ziarna 27 modelu „20 sesji średniego + 5 słabego sprzętu”, żeby Shapiro–Wilk i Lilliefors dały różne werdykty (0,021 kontra 0,11) — to zamierzone (różna moc testów).
- **8.D9:** test w kształcie U jest pokazany jako zadanie stałe 3 („złam założenie monotoniczności”), bo klasyczne założenia (niezależność) są już łamane w 8.D8; pułapka 2 dotyczy wyboru punktacji (z = 2,43 dla 1–4, 1,57 dla 0–1–1–1).
- **Wznowienie po awarii:** specyfikacje 8.C0–8.C5 i 8.D1–8.D6 z poprzedniego przebiegu były kompletne (11 sekcji każda) i zostały bez zmian; 8.D7–8.D9, 8.E1–8.E4 i ten przegląd napisane teraz.
