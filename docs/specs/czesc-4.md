# Część 4 — Generatory liczb pseudolosowych: przegląd specyfikacji

Dwadzieścia lekcji, każda ze specyfikacją w tym katalogu: `4.1.md` … `4.20.md`. Sceny [3D]: **4.5** (trójki RANDU w sześcianie — płaszczyzny), **4.17** (punkty w kuli, kierunki na sferze), **4.18** (64 sondy w bryle Areny); reszta płaska. Ściągi: Python i SQL (BigQuery) — bez C# (4.20 wymienia `System.Random` i Unity tylko jako nazwy w treści, bo plan każe o nich mówić). Specyfikacje 4.1–4.5 powstały przed awarią (sprawdzone, zostawione bez zmian); 4.6–4.20 i ten przegląd — po wznowieniu.

Ta część to „z ciekawości” użytkownika, ale jej wyniki są potrzebne dalej: skrót z solą (próbkowanie spójne, 5.5, 5.21), tasowanie (test permutacyjny 7.1, próba 5.3), zbiornik (5.5, 5.11), ciągi o niskiej rozbieżności (5.17, 5.24), losowe kierunki (5.24), statystyka chi-kwadrat (5.23) i to, że cała losowość kompendium to PCG32 z `rng.ts`.

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 4.1 Losowość z maszyny | R | Dlaczego dwa przebiegi symulatora dały to samo? | stan → przepis → nowy stan → wyjście; ziarno; okres |
| 4.2 Środek kwadratu | D | Na ile losowań starczy „kwadrat i środkowe cyfry”? | dobieg i pętla; graf przejść; okres zależy od przepisu |
| 4.3 Arytmetyka zegarowa | R | Licznik klatek spadł — restart czy przekręcenie? | modulo, NWD, przepełnienie; liczby komputera to zegar 2^32 |
| 4.4 LCG | R | Jak dobrać mnożnik i przyrost? | LCG; pełny okres; warunki Hulla–Dobella słownie |
| 4.5 Płaszczyzny [3D] | R | Czy sondy z RANDU wypełniają halę? | struktura kratowa; 15 płaszczyzn; rzuty kłamią |
| 4.6 Słabe niskie bity | P | Dlaczego boty skaczą na przemian między trójkami stref? | reszta z 2^k to mały zegar; `stan % 6` dziedziczy parzystość; bierz wysokie bity |
| 4.7 Bity od zera | R | Co znaczy `flagi = 178` i `stan ^= stan << 13`? | lampki: AND/maska, przesunięcie, obrót, XOR (odwracalny), odległość Hamminga |
| 4.8 Rejestr przesuwny i xorshift | P | Dlaczego boty z ziarnami 1–1000 zaczęły w Arenie? | LFSR, xorshift, martwe zero; lawina (5 kroków); liniowość — odrzucanie nie rozprzęga sąsiednich ziaren |
| 4.9 xoshiro/xoroshiro | D | Czy farma może wyczerpać okres? | okres → czas; nakładanie się strumieni (paradoks urodzin); mieszanie wyjścia |
| 4.10 Mersenne Twister | P | Okres 2^19 937 − 1, a identyfikatory da się przewidzieć? | 624 słowa, przekręcenie, wygładzanie; przewidywalność po 624 wynikach; wolne wychodzenie z zer |
| 4.11 PCG i SplitMix | R | W kompendium siedzi LCG — dlaczego nie widać płaszczyzn? | silnik + mieszanie wyjścia; który etap naprawia którą wadę; strumienie; SplitMix |
| 4.12 Licznik i skrót | R | Próba telemetrii i eksperyment jednym skrótem? | skrót, sól, generator licznikowy; zagnieżdżenie prób; `MOD` z liczby ujemnej |
| 4.13 Z bitów na zakres | R | Czy wiersz 100 ma szansę wiersza miliard? | ułamek 0–1; obciążenie modulo; metoda odrzucania |
| 4.14 Tasowanie | R | Dlaczego Galeria częściej na początku trasy? | Fisher–Yates; liczenie ścieżek; macierz częstości; błąd o jeden; losowe porównanie |
| 4.15 Bez zwracania i ze strumienia | R | Czy ostatni błąd godziny ma szansę pierwszego? | przerwany Fisher–Yates; zbiornik; `k / i` → `k / n` |
| 4.16 Na dowolny rozkład | P | Jak z liczby 0–1 zrobić przerwę między błędami? | odwracanie dystrybuanty, kategorie, aliasy, odrzucanie pod krzywą, Box–Muller |
| 4.17 Punkty i kierunki [3D] | R | Czy 16,7% promieni trafia w świetlik? | kula (∛u), sfera (wysokość równomiernie), trójkąt (odbicie); kąt bryłowy |
| 4.18 Niska rozbieżność [3D] | P | Jak rozstawić 64 sondy bez dziur? | z drganiem, Halton, Sobol, dysk Poissona; pokrycie i tempo zbiegania |
| 4.19 Jak się bada generator | R | Histogram równy — generator dobry? | test generatora; chi-kwadrat; serie, odstępy, korelacja, trójki, urodziny; baterie; wiele testów |
| 4.20 Losowość w praktyce | R | Który generator do tokenów, symulacji, próby? | kryptograficzny; entropia ziarna; kolizje ziaren; co stoi w narzędziach |

**Nić.** (A) **4.1–4.5 — maszyna i jej pierwsza rodzina:** co to jest generator (4.1), że przepis decyduje o okresie (4.2), arytmetyka, na której stoi LCG (4.3), LCG i pełny okres (4.4), jego wada w trzech wymiarach (4.5). (B) **4.6–4.11 — wady i naprawy:** druga wada LCG (niskie bity, 4.6), język lampek (4.7), generatory z przesunięć i XOR i ich powolna lawina (4.8), większy stan i co znaczy ogromny okres (4.9), Mersenne Twister — ogromny okres, ale przewidywalny (4.10), PCG — LCG z mieszaniem wyjścia, czyli generator samego kompendium (4.11). Każda lekcja tej grupy odpowiada na wadę z poprzedniej: płaszczyzny i niskie bity (4.5, 4.6) → mieszanie wyjścia (4.9, 4.11); powolna lawina xorshift (4.8) → mnożenia w mieszaniu (4.9, 4.11, 4.12). (C) **4.12 — losowość bez stanu** (skrót): most do próbkowania w BigQuery. (D) **4.13–4.18 — od liczb generatora do tego, czego potrzebuje analityk:** liczba z zakresu (4.13), tasowanie (4.14), wybór k i zbiornik (4.15), dowolny rozkład (4.16), punkty i kierunki w 3D (4.17), równe pokrycie przestrzeni (4.18). (E) **4.19–4.20 — ocena i wybór:** jak się bada generator (4.19) i który wziąć do czego (4.20).

**Rdzeń bez lekcji P i D:** 4.1 → 4.3 → 4.4 → 4.5 → 4.7 → 4.11 → 4.12 → 4.13 → 4.14 → 4.15 → 4.17 → 4.19 → 4.20. Przy takiej ścieżce hasła z lekcji P/D używane w rdzeniu (niskie bity z 4.6, lawina z 4.8, mieszanie wyjścia z 4.9, Mersenne Twister i przewidywalność z 4.10) czytelnik zna ze słownika — specyfikacje rdzenia używają ich z odnośnikiem [[…]] i jednym zdaniem objaśnienia w miejscu użycia.

**Trudność:** 4.1–4.4 to rachunki na liczbach do 100 i zegarach 16–64; 4.5 pierwszy rachunek „przepis zastosowany dwa razy” i scena 3D; 4.6–4.8 przechodzą na lampki (reszty z potęg dwójki, potem zapis dwójkowy); 4.9–4.11 łączą wszystko w prawdziwe generatory (rachunki szesnastkowe tylko do odczytu); 4.12–4.18 to narzędzia z rachunkami słownymi (ilorazy, liczenie ścieżek, iloczyny skracające się, objętości); 4.19 wprowadza miary niezgodności przed częścią 7; 4.20 — decyzje.

## Terminy — która lekcja wprowadza

| Termin (PL) | EN | Lekcja |
|---|---|---|
| generator liczb pseudolosowych, stan generatora, przepis przejścia, wyjście generatora, okres | PRNG, state, transition function, output function, period | 4.1 |
| metoda środka kwadratu, dobieg, pętla, graf przejść | middle-square method, tail, cycle, functional graph | 4.2 |
| modulo, arytmetyka zegarowa, największy wspólny dzielnik, przepełnienie | modulo, modular arithmetic, gcd, overflow | 4.3 |
| generator liniowy kongruencyjny, mnożnik, przyrost, zakres generatora, pełny okres | LCG, multiplier, increment, modulus, full period | 4.4 |
| struktura kratowa, RANDU | lattice structure, RANDU | 4.5 |
| niskie bity, wysokie bity | low-order bits, high-order bits | 4.6 |
| bit, zapis dwójkowy, słowo, zapis szesnastkowy, AND, maska bitowa, przesunięcie bitowe, obrót bitowy, XOR, odległość Hamminga | bit, binary, word, hexadecimal, AND, bit mask, shift, rotation, XOR, Hamming distance | 4.7 |
| rejestr przesuwny, xorshift, lawina | LFSR, xorshift, avalanche effect | 4.8 |
| xoshiro, mieszanie wyjścia, nakładanie się strumieni | xoshiro/xoroshiro, output scrambler, stream overlap | 4.9 |
| Mersenne Twister, przekręcenie, wygładzanie wyjścia, przewidywalność | MT19937, twist, tempering, predictability | 4.10 |
| PCG, obrót zależny od stanu, strumień generatora, SplitMix | PCG, random rotation, generator stream, SplitMix64 | 4.11 |
| skrót, sól, generator licznikowy | hash, salt, counter-based generator | 4.12 |
| obciążenie modulo, metoda odrzucania | modulo bias, rejection method | 4.13 |
| tasowanie, algorytm Fishera–Yatesa, macierz częstości | shuffle, Fisher–Yates, position frequency matrix | 4.14 |
| strumień danych, próbkowanie zbiornikowe, zbiornik | data stream, reservoir sampling, reservoir | 4.15 |
| odwracanie dystrybuanty, metoda aliasów, Box–Muller | inverse transform sampling, alias method, Box–Muller | 4.16 |
| losowy kierunek, kąt bryłowy | random direction, solid angle | 4.17 |
| ciąg o niskiej rozbieżności, rozbieżność, ciąg Haltona, ciąg Sobola, warstwowo z drganiem, dysk Poissona, szum niebieski | low-discrepancy sequence, discrepancy, Halton, Sobol, jittered sampling, Poisson disk, blue noise | 4.18 |
| test generatora, statystyka chi-kwadrat, test serii, test odstępów, korelacja kolejnych wyników, test par i trójek, test odstępów urodzinowych, bateria testów | randomness test, chi-squared statistic, runs test, gap test, serial correlation, serial test, birthday spacings, test battery | 4.19 |
| generator kryptograficzny, entropia | CSPRNG, entropy | 4.20 |

**Terminy z wcześniejszych części, których lekcje tylko używają:** ziarno (0.1); histogram, koszyk (0.4); skala logarytmiczna (0.5); korelacja (1.10); stopnie swobody (1.5); wygładzanie wykładnicze (1.16 — 4.15); częstość (2.1); gęstość (2.11); punkt jednostajnie losowy, metoda Monte Carlo (2.12); kolizja, paradoks urodzin (2.15); liczenie możliwości, silnia (2.8); losowanie bez zwracania / ze zwracaniem (3.4); proces Poissona (3.6); rozkład jednostajny, dystrybuanta (3.8); normalny (3.9); wykładniczy (3.10); logarytm naturalny (3.12); rozkład chi-kwadrat (3.16).

**Ujednolicenia, których pilnować:**
- **„strumień”** ma w tej części dwa hasła: *strumień generatora* (4.11 — osobny ciąg liczb tego samego generatora; `env.rng(k)`) i *strumień danych* (4.15 — dane przychodzące po kolei). W tekstach zawsze z dopowiedzeniem. 4.9 (przed 4.11) mówi o „nakładaniu się strumieni” w znaczeniu „kawałków tego samego ciągu liczonych przez różne maszyny” — zgodnie ze znaczeniem z 4.11.
- **„mieszanie wyjścia”** (4.9) = to, co plan w 4.11 nazywa „przetasowaniem wyjścia” — jedno hasło; „tasowanie” zostaje wyłącznie dla ułożenia listy (4.14).
- **„metoda odrzucania”** (4.13) — jedno znaczenie: losuj, odrzuć spoza obszaru, powtórz; 4.16 i 4.17 używają jej dla krzywej i kuli.
- **„obciążenie”** jako termin należy do 5.2; tu tylko w złożeniu „obciążenie modulo” i potocznie.
- **„test”**: 4.19 wprowadza „test generatora” bez słów „hipoteza zerowa”, „wartość p”, „istotność” — mówi „szansa tak dużej niezgodności u doskonałego generatora” (tak samo jak 5.23; część 7 nazwie to wartością p).
- **„oszacowanie”** (hasło 0.1): 4.17 i 4.18 piszą miejscami „szacunek” (za planem: „tempo zbiegania szacunku”) — w tekstach lekcji używaj „oszacowanie”, tak jak ustalił przegląd części 5.
- „koszyk” (0.4) to przedział histogramu — w 4.12 reszty skrótu nazywamy „resztą z 100”, nie koszykiem.

## Wspólne dane i kolory

- **Kolory części 4 (wszystkie lekcje):** niebieski = zwykły przebieg, punkty, wynik uczciwy; pomarańczowy = wada, powtórka, obciążenie, to, co tracone albo odrzucane; `accent` = bieżący krok / bieżąca liczba, poziom uczciwy (kreska oczekiwanej wartości), obszar, w którym liczymy. Odstępstwa opisane w specyfikacjach: 4.6 (pas botów — parzystość strefy; rozważyć `neutral` dla stref nieparzystych), 4.12 (dwie grupy — telemetria niebieska, eksperyment pomarańczowy, część wspólna `accent`), 4.7 (zapalona lampka = `accent`).
- **Świat:** część jest prawie bez świata — generatory liczy się bez niego. Ze `src/world` potrzebne tylko: `ZONES` (nazwy i kolejność stref: Hol, Galeria, Warsztat, Taras, Tunel, Arena — 4.6, 4.13, 4.14, 4.16, 4.19), `zoneBox` (Arena i inne strefy — 4.5, 4.17, 4.18), `HARDWARE` (udziały sprzętu — 4.16, zadanie). Boty, sondy, zgłoszenia, gracze i flagi to opisy w lekcjach (numery), **nie** dopisujemy ich do świata.
- **Stałe przewijające się przez część:** generator-zabawka `21 × stan + 7` modulo 100 (4.1, 4.4, 4.6, 4.19); `LCG_PRESETS.glibc` z ziarnem 2026 (4.6, 4.19); RANDU z ziarnem 1 (4.5, 4.11, 4.19); PCG32 `Rng(42, 54)` (4.11 — zgodność z implementacją wzorcową); sześć stref w kolejności z `ZONES`.
- **Ziarno:** wiele lekcji liczy rzeczy deterministyczne (to temat części). Test „inne ziarno → inny stan” spełniać przez losowy element piaskownicy albo kroku (4.12 krok 1, 4.10 identyfikatory z `env.seed`, 4.9 lampki stanu `Xoshiro256StarStar(env.seed)`), a gdzie się nie da — uzasadniony wyjątek jak w 4.1 i 4.3.

## Powiązania z innymi częściami

- **Zakładamy:** ziarno i wzór słowny (0.1); histogram (0.4); skala logarytmiczna (0.5 — 4.9, 4.16); korelacja (1.10 — 4.19); częstość (2.1); liczenie możliwości (2.8 — 4.14); gęstość (2.11); punkt jednostajnie losowy i Monte Carlo (2.12 — 4.17, 4.18); kolizje i paradoks urodzin (2.15 — 4.9, 4.12, 4.18, 4.19, 4.20); losowanie bez zwracania (3.4 — 4.15); proces Poissona (3.6 — 4.18); rozkłady jednostajny, normalny, wykładniczy, chi-kwadrat (3.8, 3.9, 3.10, 3.16 — 4.13, 4.16, 4.19).
- **Zapowiadamy / dostarczamy:** skrót, sól, `MOD(ABS(FARM_FINGERPRINT(...)), 100)` (5.5, 5.21, 5.22); tasowanie (5.3, 7.1 — test permutacyjny); zbiornik (5.5, 5.11); ciągi o niskiej rozbieżności, dysk Poissona, warstwowo z drganiem (5.17, 5.24); losowe kierunki i kąt bryłowy (5.24); statystyka chi-kwadrat (5.23); moc i wiele porównań (4.19 → 7.3, 7.8); przewidywalność i generatory kryptograficzne (12.11, 13.S6 — studium „Czy nasz generator ziaren jest w porządku?” korzysta z 4.19 i 4.20).

## Potrzebne z `src/stats` i `src/world`

Prawie wszystko już jest w `src/stats/generators.ts` i `src/stats/sequences.ts` (napisane pod tę część):
- `generators.ts`: `mod`, `gcd`, `mulMod`, `powMod`, `primeFactors`, `clockWalk`, `findCycle`, `functionalGraph`; `middleSquare*`; `LCG_PRESETS` (clock16, clock64, randu, minstd, glibc, numericalRecipes, java), `Lcg`, `lcgNextState`, `lcgPeriod`, `hullDobell`, `lcgTheoreticalPeriod`; `latticeTest`, `planesCovering`, `linearRelationFraction`, `randuRelation`, `consecutiveTuples`; operacje na lampkach (`toBits`, `fromBits`, `formatBinary`, `formatHex`, `shift*Bits`, `rotate*Bits`, `xorBits`, `andBits`, `orBits`, `notBits`, `popCount`, `hammingDistance`, `bitAt`, `bitColumn`, `xorShiftTrace`, `maskOf`); `Xorshift32`, `xorshift32Substeps`, `Xorshift64`, `SplitMix64`, `splitmix64Step`, `Xoshiro256StarStar`, `Xoroshiro128Plus`, `seedXoshiro256`, `seedXoroshiro128`, `rotl64`; `MersenneTwister`, `mtTemper`, `mtUntemper`, `mtRecoverState`; `Pcg32`, `pcgStateStep`, `pcgOutputTrace`; `fmix32`, `hashPair32`, `hashString32`, `hashBucket`, `inHashSample`, `CounterGenerator`; `avalancheMatrix`, `diffusionTrace`; `float32From`, `float53From`, `intByModulo`, `moduloBiasTable`, `randomBelow`, `randomInt`, `rejectionIntTrace`; `fisherYatesTrace`, `naiveShuffle`, `replaySwaps`, `sortByRandomKey`, `randomComparatorSort`, `positionFrequencies`, `naiveShuffleExactMatrix`; `sampleIndices`, `sampleWithoutReplacement`, `reservoirSample`, `reservoirInclusionChance`; `exponentialFromUniform`, `inverseTransform`, `discreteInverseTransform`, `boxMuller`, `normalPair`, `rejectionSampling`, `buildAliasTable`, `aliasPick`, `aliasDraw`, `aliasProbabilities`; `pointIn*` / `pointOnSphere*` / `randomDirection3d`; `chiSquareCounts`, `chiSquareUniformity`, `chiSquareSurvival`, `runsTest`, `gapTest`, `serialCorrelation`, `serialTest`, `birthdaySpacingsTest`, `countRepeatedSpacings`, `poissonAtLeast`, `randomnessBattery`; `GENERATOR_CATALOG`, `createGenerator`.
- `sequences.ts`: `radicalInverse`, `radicalInverseDigits`, `haltonSequence`, `sobolSequence`, `randomPoints`, `regularGrid`, `jitteredGrid`, `poissonDisk`, `scalePoints`, `nearestNeighborDistances`, `minPairDistance`, `starDiscrepancyGrid`, `runningEstimate`, `cellCounts`.
- `rng.ts`: `Rng` (`float`, `int`, `normal`, `shuffle`, `fork`), `streamSeed`.
- `dist.ts`: dystrybuanty i kwantyle (wykładniczy, normalny, chi-kwadrat, Pareto, logarytmiczno-normalny) — 4.16, 4.19.
- `src/world`: `ZONES`, `zoneBox`, `HARDWARE`.

## Życzenia do silnika i modułów (żadne nie jest warunkiem wykonania lekcji)

- Silnik: brak życzeń — wszystkie sceny projektowane pod istniejące klocki, linie, osie, podpisy, płaszczyzny, nakładki tabela/drzewo, kamery orto/persp (kamera ortograficzna sterowana suwakami azymutu i elewacji liczona w `view` — jak w 4.5).
- `sequences.ts` (opcjonalnie): przemieszany ciąg Sobola (przemieszanie cyfr Owena) — 4.18 zastępuje go losowym przesunięciem z zawinięciem (Cranley–Patterson), co wystarcza do pokazu niepewności.
- `generators.ts` (sprawdzić): czy `serialTest` przyjmuje 16 kratek na oś i zachodzące trójki (4.19, krok 7); jeśli nie — lekcja liczy kratki sama z `consecutiveTuples`.
- `sampling.ts` (dla części 5): `hashToUnit(klucz, sól) = hashPair32(klucz, sól) / 2^32` — mechanizm z 4.12, którego oczekuje 5.5.

## Odstępstwa od planu i decyzje

- **4.6** wprowadza „niskie / wysokie bity” przed lekcją o bitach (4.7 jest później w spisie i nie wymaga 4.6): definicja przez reszty z dzielenia przez 2, 4, 8 i dzielenie przez potęgi dwójki, bez zapisu dwójkowego. Główne zadanie planu (znajdź błąd w kodzie parzyste/nieparzyste) zachowane; przykład z sześcioma strefami (`stan % 6`) dołożony jako pytanie lekcji.
- **4.8**: główne zadanie planu („ile kroków do pełnego wymieszania”) ma odpowiedź 5 (średnio ≥ 15 z 32 różnych lampek). Lekcja dokłada wniosek, który wyszedł z rachunków: ponieważ xorshift jest liniowy, sąsiednie ziarna pozostają sprzężone niezależnie od liczby odrzuconych kroków (995 z 999 par z tą samą najwyższą lampką po 5 odrzuconych) — naprawia to dopiero mieszanie ziarna (SplitMix). To rozwinięcie „diagramu lawiny”, nie nowy temat.
- **4.9, 4.10**: plan nie podaje głównego zadania — zaprojektowane w zakresie linijki (okres jako czas, nakładanie się strumieni; pamięć stanu, atak 624 wynikami, wychodzenie z zer). „Wolne rozgrzewanie po słabym ziarnie” z planu pokazane jako wychodzenie ze stanu prawie pełnego zer (przy zwykłym `seed()` MT jest rozgrzany od razu — lekcja mówi to wprost).
- **4.11**: „dlaczego to naprawia płaszczyzny” pokazane na modelu „PCG w miniaturze” na stanach RANDU (w prawdziwym 64-bitowym silniku płaszczyzny są zbyt gęste, żeby je zobaczyć); rachunki pokazują, że samo wzięcie górnych lampek naprawia niskie bity, ale nie płaszczyzny — robi to XOR z przesunięciem albo obrót. Odpowiedź na główne zadanie planu: „wzięcie 32 lampek z góry (odcięcie 27 najniższych)”.
- **4.13**: główne zadanie planu („o ile częściej wypada 0”) zadane jako „ile razy częściej” (1,5), bo zadanie liczbowe przyjmuje jedną postać odpowiedzi; wyjaśnienie dopowiada „o 50%”.
- **4.15**: główne zadanie (szansa wejścia elementu 1 000 do zbiornika 10 = 1%) jako predykcja na scenie; dołożone liczbowe „szansa na końcu przy 2 000 elementów” (0,5%), żeby odróżnić wejście od przetrwania.
- **4.17**: „losowy kierunek” na sferze; zadanie główne jako manipulacja z kamerą ortograficzną (jak 4.5) i ukrytą, pochyloną osią biegunów generatora wadliwego.
- **4.18**: „który ciąg wybrać” jako „dobierz metodę” z czterema celami (odpowiedź zależy od celu: pokrycie → dysk Poissona, oszacowanie średniej → Sobol/Halton, prostota → z drganiem, udawanie ruchu → losowe). Liczby pokrycia i błędów z obliczeń kontrolnych w Pythonie — w lekcji liczone na żywo z „ok.”.
- **4.19**: test odstępów urodzinowych pokazany na LCG o zakresie 2^24 (za mało powtórzonych odstępów: 0,55 zamiast 2) — w prostej wersji testu RANDU go nie oblewa; płaszczyzny RANDU łapie test trójek (przy 16³ kratkach i 300 000 liczb). Żadnego „wartość p”.
- **4.20**: zachowane wszystkie nazwy z planu (`System.Random`, Unity, numpy, `RAND()`, `FARM_FINGERPRINT`); kod w ściądze tylko Python i SQL.
- **Długość**: 4.2 (56 linii) i 4.9 (58 linii) są nieco poniżej 60 linii, ale to dodatki z długimi akapitami — treściowo pełne.
