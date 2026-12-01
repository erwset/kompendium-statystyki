# Część 7 — Logika testowania hipotez. Przegląd specyfikacji

Czternaście lekcji: gotowy pilot 7.1 (rozdz. 4.4 planu, `src/lessons/7.1/`) i trzynaście specyfikacji w tym katalogu: `7.2.md` … `7.14.md`. Jedyna scena [3D]: 7.8 (las słupków-sektorów na planie Stacji, płaszczyzny progów tną słupki); reszta płaska. Ściągi: Python i SQL (BigQuery), bez C#. Wszystkie specyfikacje części 7 powstały po wznowieniu (przed awarią nie było żadnej).

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 7.1 Test permutacyjny przed/po (pilot) | R 3D | Build 1.5: −1,8 ms — poprawa czy przypadek? | hipoteza zerowa, tasowanie, wartość p, jedno-/dwustronnie, wymienialność, pułapki czasu |
| 7.2 Wartość p — czym jest, a czym nie | R | Co naprawdę mówi „p = 0,04”? | rozkład wartości p (płaski bez efektu, tłok przy zerze z efektem), poziom istotności, mieszanka zmian = Bayes z 2.7, taniec wartości p, 12 zdań |
| 7.3 Dwa rodzaje błędów i moc | R | Jak często test przeoczy prawdziwą poprawę? | dwa dzwony, miara testowa, granica odrzucenia, błąd I i II rodzaju, moc 55% dla −1,8 ms przy 40 sesjach |
| 7.4 Jednostronnie czy dwustronnie | R | Wolno liczyć tylko jeden ogon? | obszar odrzucenia, reguła wyboru strony, strona po danych = 10% fałszywych alarmów |
| 7.5 Wielkość efektu | R | Istotne — ale czy ważne? | różnica w jednostkach, d Cohena, szansa przewagi, różnica ryzyk, ryzyko względne, kurs, iloraz szans, próg ważności |
| 7.6 Test i przedział to to samo | R | Czy z przedziału da się odczytać test? | krzywa wartości p; zero poza 95% ⇔ p < 0,05; 90% ⇔ jednostronny; nakładające się przedziały grup |
| 7.7 Planowanie | R | Ile sesji zebrać? | analiza mocy, `2 × 2,80² × σ² / Δ²` (reguła 16), najmniejszy wykrywalny efekt, moc po fakcie |
| 7.8 Wiele porównań naraz | R 3D | 3 z 60 sektorów świecą — sygnał? | rodzinny odsetek błędów, Bonferroni, Holm, odsetek fałszywych odkryć, Benjamini–Hochberg |
| 7.9 Ogród rozwidlających się ścieżek | R | Ile analiz kryje jedno zdanie raportu? | ścieżki analizy jako ukryte wielokrotne porównania; plan ustalony z góry; eksploracja kontra potwierdzenie |
| 7.10 Podglądanie wyników | R | Codzienne sprawdzanie testu — co w tym złego? | podglądanie (5% → 22% przy 20 spojrzeniach), test sekwencyjny (idea) |
| 7.11 Założenia i ich sprawdzanie | R | Kiedy test przestaje dotrzymywać 5%? | rzeczywisty odsetek fałszywych alarmów; ranking: niezależność > rozrzuty przy nierównych grupach > kształt |
| 7.12 Równoważność i „nie gorzej niż” | R | Jak wykazać, że build *nie* pogorszył? | margines równoważności, test „nie gorzej niż”, TOST, cztery wyniki |
| 7.13 Alternatywy bayesowskie | D | Jaka szansa, że nowy build jest lepszy? | szansa, że zmiana jest poprawą; czynnik Bayesa (idea); zależność od przekonania wstępnego |
| 7.14 Drzewo wyboru testu | R | Który test do moich danych? | pięć pytań → karta części 8; test parametryczny / nieparametryczny |

**Nić:** 7.1 pokazuje cały algorytm testu na jednym przykładzie. 7.2–7.4 rozbierają jego **wynik i decyzję**: co znaczy wartość p, jakie są dwa błędy i moc, jak wybrać stronę. 7.5–7.6 mówią, **co raportować obok p** (wielkość efektu, przedział) i dlaczego test i przedział to jedno. 7.7 **odwraca** logikę mocy w plan badania. 7.8–7.10 to trzy twarze **jednego problemu — wielu szans na fałszywy alarm**: wiele testów naraz, wiele ścieżek analizy, wiele spojrzeń w czasie (stąd kolejność: 7.8 daje rachunek, 7.9 i 7.10 go używają). 7.11 sprawdza **fundament** (założenia), 7.12 odpowiada na pytanie odwrotne niż zwykle (**brak pogorszenia**), 7.13 daje **inną szkołę** odpowiedzi, 7.14 **domyka** część narzędziem do wyboru testu z części 8. Trudność rośnie łagodnie: 7.2–7.4 bez nowych wzorów poza dzwonem, 7.5–7.7 proste wzory z kilkoma składnikami, 7.8 algorytmy krok po kroku na liście, 7.9–7.11 symulacje, 7.12 łączy 7.4 + 7.6 + 7.7.

**Rdzeń bez dodatków:** wszystko oprócz 7.13. Kolejność wymagań w spisie dopuszcza 7.4, 7.5, 7.11 zaraz po 7.1; specyfikacje zakładają jednak kolejność czytania ze spisu (7.4 korzysta z „granicy odrzucenia” i „mocy” z 7.3, 7.11 z „miary testowej” z 7.3) — przy lekturze poza kolejnością wystarczy przypis „zob. 7.3”.

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja |
|---|---|---|
| test permutacyjny, hipoteza zerowa, istotność statystyczna, test jednostronny, test dwustronny, wymienialność (hasła pilota) | permutation test, null hypothesis, statistical significance, one-/two-sided test, exchangeability | 7.1 |
| wartość p (hasło z listy bazowej; pełne wyjaśnienie w 7.2) | p-value | 7.1 / 7.2 |
| moc testu (hasło pilota; pełne wyjaśnienie w 7.3) | statistical power | 7.1 / 7.3 |
| rozkład wartości p, poziom istotności | p-value distribution, significance level (α) | 7.2 |
| błąd pierwszego rodzaju, błąd drugiego rodzaju, hipoteza alternatywna, miara testowa, granica odrzucenia | type I error, type II error, alternative hypothesis, test statistic, rejection threshold | 7.3 |
| obszar odrzucenia | rejection region | 7.4 |
| wielkość efektu, d Cohena, szansa przewagi, różnica ryzyk, ryzyko względne, kurs, iloraz szans, próg ważności | effect size, Cohen's d, probability of superiority, risk difference, relative risk, odds, odds ratio, smallest effect size of interest | 7.5 |
| krzywa wartości p | p-value function | 7.6 |
| analiza mocy, najmniejszy wykrywalny efekt, moc po fakcie | power analysis, minimum detectable effect, post-hoc power | 7.7 |
| problem wielokrotnych porównań, rodzinny odsetek błędów, poprawka Bonferroniego, procedura Holma, odsetek fałszywych odkryć, procedura Benjaminiego–Hochberga | multiple comparisons problem, FWER, Bonferroni correction, Holm procedure, FDR, Benjamini–Hochberg procedure | 7.8 |
| ogród rozwidlających się ścieżek, łowienie wartości p, plan analizy ustalony z góry, analiza eksploracyjna | garden of forking paths, p-hacking, pre-registration, exploratory analysis | 7.9 |
| podglądanie wyników, test sekwencyjny | peeking (optional stopping), sequential test | 7.10 |
| założenie testu, rzeczywisty odsetek fałszywych alarmów, odporność testu, równość rozrzutów | test assumption, actual type I error rate, robustness, homogeneity of variance | 7.11 |
| margines równoważności, test „nie gorzej niż”, test równoważności (TOST) | equivalence margin, non-inferiority test, equivalence test | 7.12 |
| szansa, że zmiana jest poprawą; czynnik Bayesa | posterior probability of improvement, Bayes factor | 7.13 |
| test parametryczny, test nieparametryczny | parametric test, nonparametric test | 7.14 |

**Terminy z wcześniejszych części, których lekcje tylko używają:** odsetek, rodzaje danych (0.2); próbka, jednostka analizy (0.3); histogram, rozkład, długi ogon, skala logarytmiczna (0.4–0.5); średnia, mediana, percentyl, odchylenie standardowe, standaryzacja, wykres kwantyl–kwantyl, rangi (1.x); punkty procentowe kontra zmiana względna (1.12); efekt składu, warstwa (1.14); co najmniej raz (2.6); częstość bazowa, czułość, fałszywy alarm, odsetek fałszywych alarmów, wartość predykcyjna dodatnia, wzór Bayesa, aktualizacja przekonania (2.7); rozkład dwumianowy, beta (3.2, 3.15); efekt schematu, korelacja wewnątrzgrupowa, efektywna liczebność (5.8); dokładność (5.20); błąd standardowy (6.2), centralne twierdzenie graniczne (6.3), przedział ufności, poziom ufności, mnożnik przedziału, pokrycie (6.5), błąd standardowy różnicy (6.6), bootstrap, przedział percentylowy (6.8), bootstrap grupowy (6.9), przekonanie wstępne / zaktualizowane, przedział wiarygodności (6.12), przedział jednostronny (6.14).

**Terminy celowo NIE nazywane w części 7** (właściciel później): test t, Welch, Mann–Whitney, Shapiro–Wilk i inne nazwy testów (część 8 — w części 7 tylko odsyłacze; w lekcjach „test z dzwonu” = miara testowa porównana z 1,96, „test z osobnymi błędami standardowymi”); pary kontra grupy (8.C0 — 7.14 używa „pary” opisowo); autokorelacja i efektywna liczba obserwacji w czasie (10.2 — 7.11 mówi „szereg z pamięcią”); test A/A (11.6, 11.15 — 7.11 mówi „świat bez efektu”); karty kontrolne (10.6); lista zagrożeń przed/po (11.4).

**Kolizje nazw rozstrzygnięte w części 7:**
- **„szansa” = prawdopodobieństwo** w całym kompendium; odds nazywamy **kursem** (7.5). Utarta nazwa „iloraz szans” zostaje z dopiskiem „mimo nazwy — iloraz kursów”.
- **„szansa przewagi”** (7.5) dotyczy losowej *pary obserwacji*; **„szansa, że zmiana jest poprawą”** (7.13) — prawdziwej wartości po danych. Zakaz skrótu „szansa, że B lepsze” bez dopowiedzenia.
- **„mnożnik przedziału”** (6.5, critical value) i **„granica odrzucenia”** (7.3, rejection threshold): ta sama liczba 1,96 w dwóch rolach; 7.3 i 7.6 mówią to wprost. Angielskie „critical value” zostaje przy 6.5.
- **„ogon”**: w 7.4 „ogon histogramu tasowań” (skrajny kawałek), nie „długi ogon” danych (0.5) — 7.4 to zaznacza.
- **„odsetek fałszywych alarmów”** (2.7) — 7.11 dokłada tylko przymiotnik „rzeczywisty” (sprawdzony symulacją), bez synonimu „rzeczywisty poziom istotności”.

## Wspólne dane

- **Świat Areny z 7.1** (`generateBeforeAfter` z `DEFAULT_BEFORE_AFTER`): sprzęt losowany 25 / 45 / 30%, poziomy klas `zoneFrameMs('arena', k)` = 25 / 20 / 16 ms, szum sesji 2 ms, efekt buildu −1,8 ms (albo 0). Prawda bez losowania: średnia **20,05 ms**, odchylenie sesji **3,88 ms** (`√(0,25 × 4,95² + 0,45 × 0,05² + 0,30 × 4,05² + 2²)`) — ta sama liczba co populacja Areny części 6 (6.1). Część 5 (5.2, 5.20) używa innej populacji (odchylenie 5,64) — 7.7 to zaznacza.
- **Kotwice wspólne (dzwon):** 40 + 40 sesji → błąd standardowy różnicy **0,87 ms**, granica odrzucenia **±1,70 ms**, miara testowa wyniku 7.1 **2,07**, p **0,038**, moc dla −1,8 ms **55%** (80% przy 73 sesjach na grupę), najmniejszy wykrywalny efekt **2,43 ms**, 95% przedział **−3,50 … −0,10**. Używają ich 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.12 — liczyć jedną wspólną funkcją, nie przepisywać.
- **Inne populacje części:** 60 sektorów × 30 + 30 sesji (7.8); tydzień 120 + 120 sesji z dniami tygodnia (7.9); „przed” 800 sesji + „po” 40 dziennie (7.10); próbki w sesjach (szum próbki 4 ms, `sampleSdMs`), szereg z autokorelacją 0,8, długości sesji log-normalne (mediana 12, σ 0,9) (7.11); 5 000 + 5 000 sesji i Galeria (średnia 13,8 ms, odchylenie 3,0) (7.12); awarie 60/400 i 45/400 (7.13); odsetek awarii ok. 15% (7.5, 7.7, 7.13 — zgodnie z 15,15% części 5).
- **Test w lekcjach:** wszędzie, gdzie stać na tasowanie — test permutacyjny z 7.1 (`runExperiments`, 200–10 000 tasowań, liczba podana w specyfikacji); gdzie symulacja tysięcy światów byłaby za droga — „test z dzwonu” z 7.3 (różnica / błąd standardowy różnicy), z jednym zdaniem, że to przybliżenie histogramu tasowań (6.3). Każda specyfikacja mówi, która wersja gdzie.
- **Tabele SQL:** jak w ściądze 7.1 — `projekt.stacja.klatki` (wiersz = próbka: `sesja_id`, `build`, `strefa`, `czas`, `czas_klatki_ms`) i `projekt.stacja.sesje` (wiersz = sesja: `sesja_id`, `build`, `strefa`, `sektor`, `sprzet`, `dzien`, `sredni_czas_klatki_ms`, `awaria`, `czas_sesji_min`); wyniki testów: `projekt.stacja.testy`, `projekt.stacja.testy_sektorow`. Część 6 pisze `session_id` w `projekt.stacja.sesje` — ujednolicenie nazw kolumn to decyzja nadzorcy (część 7 trzyma się pilota 7.1).
- **Zasada liczb:** liczby w krokach są albo stałe (rachunek z dzwonu do powtórzenia ręcznie), albo żywe z ziarnem domyślnym dobranym skryptem pod kryteria z sekcji „Dane”; wyniki symulacji zawsze z dopiskiem „ok.” / „w tym losowaniu” i kotwicą offline podaną w specyfikacji.

## Wspólne znaczenie kolorów w części 7

- **Niebieski** — „przed” / świat bez efektu / sceptyk (hipoteza zerowa); histogram tasowań; sektory bez prawdziwego efektu (7.8).
- **Pomarańczowy** — „po” / świat z efektem (hipoteza alternatywna); przedziały i oszacowania z próby (jak w części 6); wybrana ścieżka (7.9, 7.14); przy wynikach tak/nie — awaria (jak w części 2).
- **Fioletowy (`accent`) ze świeceniem** — alarm (p poniżej progu) i wynik zaobserwowany na tle świata bez efektu (jak w 7.1); zaznaczenie z predykcji.
- **Szary (`neutral`)** — odrzucone gałęzie, płaszczyzna surowego progu 0,05 (7.8), pas „za mało, żeby się liczyło” (7.5), metoda odradzana.
- **Przerywana `ink`** — zero („brak zmiany”), granice odrzucenia, prawda znana tylko generatorowi.
- Wyjątki z legendą w specyfikacjach: 7.12 — pas marginesu niebieski blady („równoważne”); 7.13 — kolory przekonań z 6.12 (wstępne szare przerywane).

## Powiązania z innymi częściami

- **Zakładamy:** rodzaje danych i jednostka (0.2, 0.3); opis rozkładu i rangi (1.x); paradoks Simpsona i efekt składu (1.14); „co najmniej raz” (2.6); Bayes i fałszywe alarmy detektora (2.7 — 7.2 domyka jego pułapkę 3, 7.8 jego zadanie 5); rozkład dwumianowy, beta (3.2, 3.15); efekt schematu (5.8); ile próbek potrzeba (5.20 — 7.7 wyjaśnia skąd „16”); cała część 6, zwłaszcza błąd standardowy różnicy (6.6), przedział (6.5), bootstrap (6.8–6.9), przekonanie bayesowskie (6.12), przedział jednostronny (6.14).
- **Zapowiadamy:** karty testów części 8 (7.14 kończy się na nich; 7.11 odsyła do 8.B3, 8.E4; 7.6 do 8.B2; 7.5 do 8.B5; 7.8 do 8.D4, 8.H5); autokorelacja i karty kontrolne (10.2, 10.6 — z 7.10, 7.11); cała część 11 — zagrożenia przed/po (11.4 z 7.14 pułapka 3), przerwany szereg (11.7 z 7.11), wdrażanie i okna pełnych tygodni (11.15 z 7.7, 7.10), jak pisać wniosek (11.17 z 7.9, 7.13); pseudoreplikacja i mapy przed/po (12.1, 12.4 z 7.7, 7.8, 7.11); plan analizy i raportowanie (13.2, 13.3 z 7.5, 7.9, 7.12); regresja logistyczna i interakcje (9.8, 9.6 z 7.5, 7.9).

## Funkcje potrzebne z `src/stats` i `src/world`

- **Istnieją:** `generateBeforeAfter`, `withConfounds`, `CONFOUND_PRESETS`, `DEFAULT_BEFORE_AFTER` (z `sessionsPerGroup`, `samplesPerSession`, `sampleSdMs`), `zoneFrameMs`, `ZONES`, `WEEKLY_RHYTHM` (world); `permutationTest` z `alternative` i `units`, `runExperiments`, `drawSplit` (permutation.ts); `normalCdf`, `normalSf`, `normalQuantile`, `tSf`, `binomialPmf`, `sampleBeta`, losowanie log-normalne (dist.ts / prob.ts); `mean`, `variance`, `sd`, `percentile`, `histogram`, `ranks` (describe.ts); `standardErrorDiffMeans`, `standardErrorDiffProportions`, `diffProportionsCI`, `bootstrap`, `bootstrapInterval`, `betaUpdate`, `betaBelief`, `betaCredibleInterval` (estimate.ts); ln Γ (special.ts); szereg z autokorelacją (`timeline.ts`).
- **Do dopisania w planowanym `src/stats/htest.ts`** (wszystkie czyste, testowane względem scipy/ręcznych rachunków ze specyfikacji): `zTestTwoSample(diff, se, sides)` → miara testowa i p; `powerTwoSampleZ(effect, sd, n, alpha, sides)`; `sampleSizeTwoMeans(effect, sd, alpha, power, sides)`; `sampleSizeTwoProportions(p1, p2, alpha, power)`; `minimumDetectableEffect(sd, n, alpha, power)`; `pValueFunction(diff, se, hs)`; `bonferroni`, `holm`, `benjaminiHochberg` (decyzje + progi do tabeli); `tost(diff, se, margin)`, `nonInferiority(diff, se, margin)`; `cohensD`, `probabilityOfSuperiority` (z par i z dzwonu), `riskRatio`, `oddsRatio`, `riskDifference`; `betaBinomialBayesFactor(k1, n1, k2, n2, prior)`; `posteriorProbabilityOfImprovement(k1, n1, k2, n2, prior, draws, rng)`.
- **Świat:** nic nowego koniecznego. Wygodne: wspólna funkcja „kotwic Areny” (średnia, odchylenie sesji z `DEFAULT_BEFORE_AFTER` bez losowania), żeby 7.2–7.12 nie liczyły 3,88 osobno.

## Życzenia do silnika

- **Brak koniecznych.** Wszystkie lekcje mieszczą się w obecnym kontrakcie: klocki (pola pod krzywymi jako cienkie słupki), linie, płaszczyzny (progi w 7.8), nakładki tabela/drzewo (7.8, 7.14), akcje z paskiem postępu (symulacje), predykcje z `revealAt`, `choice` w piaskownicy (drzewo 7.14).
- Ułatwiłoby (nie warunek): `prepare(env)` w pokazach (HANDOFF 9.5) — 7.2, 7.8, 7.9, 7.10 liczą ciężkie symulacje raz; zadanie „dobierz metodę” z 12 opcjami (7.14) — sprawdzić szerokość listy przy długich tytułach kart.

## Odstępstwa od planu i decyzje

- **7.8:** plan mówi „60 stref”, Stacja ma 6 stref — lekcja testuje **60 sektorów** (6 stref × 10 sektorów); ten sam wybór co w zadaniu 5 lekcji 2.7 („50 kopii stref”).
- **7.2:** „dwanaście zdań, każde z symulacją” — symulacje to kroki 3–8 i trzy pokazy pułapek; każde zdanie zadania 1 ma odsyłacz do kroku lub pokazu, który je rozstrzyga (zdania nie mają dwunastu osobnych scen).
- **7.3, 7.6, 7.7, 7.12:** rachunki prowadzone **dzwonem** (miara testowa = różnica / błąd standardowy różnicy) jako przybliżeniem histogramu tasowań z 7.1; test t i jego nazwa zostają w części 8.
- **7.5:** odds = **kurs** (kolizja ze „szansą” = prawdopodobieństwo); nazwa „iloraz szans” zachowana.
- **7.10:** „przed” zebrane z góry (800 sesji), „po” rośnie codziennie — naturalny układ przed/po; wynik 21,6% przy 20 spojrzeniach zgadza się z „ponad 20%” z planu (klasyczny układ obu rosnących grup: 25%, w ściądze).
- **7.12:** margines w czasie klatki (+1% ≈ +0,2 ms), nie w FPS — zgodnie z zasadą 12.8 (uśredniaj czasy klatek); 1% FPS ≈ 1% czasu klatki tylko dla małych procentów.
- **7.13:** „szansa, że B jest lepsze od A” nazwana **„szansa, że zmiana jest poprawą”** (odróżnienie od szansy przewagi z 7.5); czynnik Bayesa pokazany na dwóch przekonaniach wstępnych, bo przy płaskim daje mylące 0,20 — to treść pułapki 2, nie usterka.
- **7.14:** karty równoważne (8.B11 dla odsetków, 8.D2/8.D3 dla trzech grup) nie występują w opcjach zadania, żeby każdy scenariusz miał jedną odpowiedź; `why` je wymienia.
- **Hasła pilota:** 7.1 ma już w słowniku „moc testu”, „test jednostronny/dwustronny”, „przedział ufności”, „bootstrap” — 7.3 i 7.4 są właścicielami *treści* tych haseł, definicje z 7.1 zostają (przedział ufności i bootstrap należą treściowo do 6.5 i 6.8).
- **C#:** żadna specyfikacja części 7 nie opisuje C#.
