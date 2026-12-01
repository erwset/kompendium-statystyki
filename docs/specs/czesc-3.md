# Część 3 — Rozkłady: przegląd specyfikacji

Dwadzieścia kart, wszystkie ze specyfikacją w tym katalogu: `3.1.md` … `3.20.md`. Sceny [3D]: 3.2 (deska Galtona, głębia = dni), 3.6 (punkty w objętości Areny), 3.18 (chmura pozycji w Warsztacie); reszta płaska. Ściągi: Python i SQL (BigQuery). Wzmianki o C# w 3.1–3.10 są pozostałością sprzed zmiany zakresu — autor lekcji je pomija (pole `csharp` w `Sheet` jest opcjonalne).

## Stała budowa karty

Każda karta (plan, rozdz. 5, wstęp do części 3): **maszyna, która wytwarza rozkład** (animacja w kroku 1) → kształt i suwaki parametrów → średnia i rozrzut słownie → odpowiedź na pytanie lekcji → gdzie w telemetrii, jak rozpoznać w danych, pokrewne (ostatni krok). Zadania stałe w każdej karcie: **dobierz metodę** = „dopasuj rozkład do opisu sytuacji" i **manipulacja** = „ustaw suwaki tak, by krzywa pasowała do danych" (warunek liczony z danych bieżącego ziarna). Wyjątki: 3.19 (mapa — zamiast dopasowania krzywej szuka granicy przybliżenia), 3.18 (dopasowanie zastąpione szukaniem kąta widoku — zadanie 3D), 3.16 i 3.15 (manipulacja „najmniejsza liczba sesji, przy której…").

## Kolejność i nić przewodnia

| Lekcja | Poz. | Pytanie lekcji | Co dokłada |
|---|---|---|---|
| 3.1 Zero-jedynkowy | R | Co mówi średnia z kolumny tak/nie? | parametr, sukces, rozkład teoretyczny, dopasowanie; `wariancja = p(1 − p)` |
| 3.2 Dwumianowy | R 3D | 6 awarii na 20 — przypadek czy sygnał? | suma tak/nie; `n p`, `√(n p (1 − p))`; rozrzut odsetka w próbie |
| 3.3 Geometryczny i ujemny dwumianowy | P | Ile sesji, zanim błąd się pokaże? | czekanie na 1. / k-ty sukces; plan na percentyl, nie na średnią |
| 3.4 Hipergeometryczny | P | Mała pula — czy dwumianowy działa? | bez zwracania; czynnik części puli |
| 3.5 Poissona | R | 7 błędów w minutę — awaria? | `średnia = tempo × okno`; wariancja = średnia; wskaźnik rozproszenia |
| 3.6 Proces Poissona | R 3D | Jak wygląda czysty przypadek? | intensywność; skupiska i dziury z przypadku; trzy typy układów |
| 3.7 Wielomianowy | P | Ile startów w każdej strefie? | kategorie powiązane sumą; wiele stref naraz |
| 3.8 Jednostajny | R | O ile spóźnia się zapis co 100 ms? | szansa = długość; `szerokość / √12`; dystrybuanta |
| 3.9 Normalny | R | Ile klatek przekroczy 60 FPS? | suma drobnych wpływów; wynik z → szansa progu; kiedy NIE zakładać |
| 3.10 Wykładniczy | R | Minuta ciszy — błąd blisko? | czas do zdarzenia; brak pamięci; progi ciszy |
| 3.11 Gamma i Erlanga | P | 5 interakcji do celu — ile to potrwa? | suma czekań; lustro Poissona; parametr kształtu i skali |
| 3.12 Logarytmiczno-normalny | R | Typowa sesja: 12 czy 16,5 min? | iloczyn wpływów; logarytm naturalny; `średnia = mediana × e^(σ²/2)` |
| 3.13 Pareto | P | Czy ruch skupił się w rękach garstki? | prawo potęgowe; udział czołówki zależy od liczby użytkowników, wykładnik — nie |
| 3.14 Weibulla | P | Połowa odchodzi w 10 dni — ilu zostanie po miesiącu? | ryzyko chwilowe zmienne w czasie; krzywa przetrwania |
| 3.15 Beta | P | 3 przycięcia na 20 — ile wiemy o odsetku? | niepewność co do odsetka; aktualizacja po każdej sesji |
| 3.16 t, chi-kwadrat, F | P | Dlaczego przy 5 sesjach granica to nie 1,96? | rozkłady miar z prób normalnych; stopnie swobody w praktyce |
| 3.17 Mieszanki | R | Ile sesji przekracza budżet i czyje to sesje? | krzywa jako ważona suma; wariancja wewnątrz + między; percentyle się nie uśredniają |
| 3.18 Normalny wielowymiarowy | P 3D | Która pozycja jest naprawdę nietypowa? | pochylenie = wspólny składnik; przekrój; odległość Mahalanobisa; 74% w elipsoidzie 2σ |
| 3.19 Mapa pokrewieństw | R | Którym rozkładem wolno zastąpić który? | rodzaje związków; reguły przybliżeń; poprawka na ciągłość; ogony psują się pierwsze |
| 3.20 Przekształcenia | P | Średnia +12%, logarytmy −5% — szybciej czy wolniej? | przekształcenie zmienia pytanie; percentyle przechodzą, średnie nie |

**Nić:** 3.1–3.7 to rodzina **zliczeń** (tak/nie → suma → czekanie → bez zwracania → zdarzenia w oknie → w przestrzeni → wiele kategorii); 3.8–3.12 — **wielkości ciągłe**: od generatora (3.8) przez sumę (dzwon, 3.9), czekanie (3.10, 3.11) do iloczynu (3.12); 3.13–3.14 — **ogony i czas trwania** (ciężki ogon, ryzyko zmienne w czasie); 3.15–3.16 — rozkłady **niepewności i miar z prób** (pomost do części 6–8); 3.17–3.18 — **składanie** (grupy, wiele wymiarów); 3.19–3.20 — **narzędzia przekrojowe** (co w co przechodzi, jak przekształcać). Mechanizmy łączą karty: suma (3.2, 3.9, 3.11, 3.16), czekanie bez pamięci (3.3, 3.10, 3.13, 3.14), iloczyn i logarytm (3.12, 3.13, 3.20), wybór grupy (3.7, 3.17, pułapki 3.11 i 3.14). Rdzeń (R) da się przejść bez kart P: 3.1 → 3.2 → 3.5 → 3.6 → 3.8 → 3.9 → 3.10 → 3.12 → 3.17 → 3.19.

## Który termin wprowadza która lekcja

| Termin (PL) | EN | Lekcja |
|---|---|---|
| rozkład zero-jedynkowy, parametr, sukces, rozkład teoretyczny, dopasowanie rozkładu | Bernoulli distribution, parameter, success, theoretical distribution, distribution fitting | 3.1 |
| rozkład dwumianowy | binomial distribution | 3.2 |
| rozkład geometryczny, rozkład ujemny dwumianowy | geometric, negative binomial distribution | 3.3 |
| losowanie bez zwracania / ze zwracaniem, rozkład hipergeometryczny | sampling without / with replacement, hypergeometric distribution | 3.4 |
| rozkład Poissona, wskaźnik rozproszenia, nadmierna zmienność | Poisson distribution, index of dispersion, overdispersion | 3.5 |
| proces Poissona, intensywność, pełna losowość przestrzenna, skupianie, regularność | Poisson process, intensity, CSR, clustering, regularity | 3.6 |
| rozkład kategoryczny, rozkład wielomianowy | categorical, multinomial distribution | 3.7 |
| rozkład jednostajny, dystrybuanta | uniform distribution, cumulative distribution function | 3.8 |
| rozkład normalny, reguła 68–95–99,7 | normal distribution, 68–95–99.7 rule | 3.9 |
| rozkład wykładniczy, brak pamięci | exponential distribution, memorylessness | 3.10 |
| rozkład Erlanga, rozkład gamma, parametr kształtu, parametr skali | Erlang, gamma distribution, shape, scale parameter | 3.11 |
| rozkład logarytmiczno-normalny, logarytm naturalny, odchylenie w skali logarytmicznej | log-normal distribution, natural logarithm, log-scale SD | 3.12 |
| rozkład Pareto, prawo potęgowe, krzywa Lorenza | Pareto distribution, power law, Lorenz curve | 3.13 |
| rozkład Weibulla, ryzyko chwilowe, krzywa przetrwania | Weibull distribution, hazard rate, survival curve | 3.14 |
| rozkład beta | beta distribution | 3.15 |
| rozkład chi-kwadrat, rozkład t, rozkład F | chi-squared, Student's t, F distribution | 3.16 |
| składnik mieszanki, waga składnika, zmienność wewnątrz grup, zmienność między grupami | mixture component, mixing weight, within / between-group variance | 3.17 |
| rozkład normalny wielowymiarowy, odległość Mahalanobisa | multivariate normal, Mahalanobis distance | 3.18 |
| poprawka na ciągłość, rozkład graniczny | continuity correction, limiting distribution | 3.19 |
| przekształcenie monotoniczne, stabilizacja wariancji | monotonic transformation, variance stabilization | 3.20 |

**Terminy z wcześniejszych części, których karty tylko używają** (nie tworzyć drugiego hasła, dopisać lekcję do `lessons`): mieszanka, rozkład dwugarbny, ciężkość ogona, skośność (1.7); wykładnik ogona, średnia bieżąca (2.14); elipsoida rozrzutu, macierz kowariancji, woksel (1.15); rozkład łączny / brzegowy / warunkowy (2.13); stopnie swobody (1.5); wynik z, maskowanie (1.6); standaryzacja (1.9); ranga, zależność monotoniczna (1.11); średnia geometryczna, długi ogon, skala logarytmiczna (0.5); dominanta (0.2); gęstość (2.11); wartość oczekiwana, zmienna losowa (2.9); wariancja sumy (2.10); aktualizacja przekonania, wzór Bayesa (2.7); prawdopodobieństwo całkowite, efekt składu (2.5); złudzenie gracza (2.1); paradoks inspekcji (2.15).

**Terminy celowo NIE nazywane w części 3** (właściciel później): błąd standardowy (6.2 — w 3.2, 3.16 „odchylenie odsetka / średniej"), centralne twierdzenie graniczne (6.3 — tylko zapowiedź w 3.9, 3.11, 3.19), poprawka dla populacji skończonej (5.3 — w 3.4 „czynnik części puli"), cenzurowanie (5.12 — w 3.14 opis słowami), przekonanie wstępne i przedział wiarygodności (6.12 — w 3.15 „start płaski", „środkowe 90% pola"), wartość krytyczna i testy z nazwy (część 8 — w 3.16 „granica, za którą jest 5%"), metoda momentów (6.11 — w 3.11 „odwrócenie dwóch wzorów"), szansa przewagi (7.5 — w 3.20 opis słowami), test Kołmogorowa–Smirnowa (8.E — w 3.19 „największa różnica dystrybuant").

**Uwagi o kolejności terminów:** liczba e i potęgi e pojawiają się w 3.3, 3.5, 3.10 jako „przycisk kalkulatora"; nazwę „logarytm naturalny" daje dopiero 3.12; 3.13, 3.14 i 3.20 używają `ln` już z tą nazwą. „Dystrybuanta" (3.8) wraca w 3.17 i 3.19 — zgodnie z kolejnością. 3.18 korzysta z chi-kwadrat (3.16) — kolejność numerów zgodna z kolejnością czytania.

## Wspólne dane

- Sprzęt (`HARDWARE`): udziały 25 / 45 / 30%, szanse awarii 27 / 14 / 7%, mnożniki klatki 1,25 / 1 / 0,8. Arena: obciążenie 1,6 → słaby 25 ms, mocny 16 ms (3.17, zgodnie z 1.7); Hol: 12,5 ms (3.9, 3.16); Galeria: 13,75 ms (3.9 zadanie, 3.17 pułapka).
- Zliczenia: awaria w Arenie 15% (3.1–3.2, w zaokrągleniu pełnego świata), przycięcie przy wejściu do Tunelu 30% (3.1, 3.3), punkty startu `SPAWN_POINTS` (3.7), błędy serwera 2–2,5 / min (3.5, 3.10), interakcje 2 / min (3.11), teleporty 0,5 / min (3.11).
- Czasy: długość sesji log-normalna, mediana 10 / 12 / 15 min, σ 0,8 (3.12; `DEFAULT_TELEMETRY`); ładowanie mediana 8 / 5 / 3 s, σ 0,4 (3.12, 3.20); aktywność użytkowników Pareto z wykładnikiem 1,16 (3.13; `userActivityAlpha`).
- Przestrzeń: `ZONES` — Arena 14 × 6 × 6 m (3.6), Warsztat (3.18), Hol (3.6 zadanie).
- Liczby w krokach są rachunkami ze wzorów (testowane względem scipy); losowanie służy maszynie, pokazom i piaskownicy, a każde zdanie o wyniku losowania pochodzi ze stanu z dopiskiem „w tym losowaniu" / „zwykle ok.".

## Wspólne znaczenie kolorów w części 3

- **Pomarańczowy** — zdarzenie lub wyróżniony przypadek: awaria, przycięcie, błąd (1 w kolumnie tak/nie), ogon, o który pada pytanie, grupa „problemowa" (słaby sprzęt, czołówka 1%, glitch), „po" w porównaniach przed/po (jak w 7.1).
- **Niebieski** — dane i przypadki zwykłe: klocki histogramu, sesje bez zdarzenia, czekanie, grupa odniesienia, „przed".
- **`ink`** — model: krzywa lub słupki rozkładu teoretycznego.
- **`muted` przerywany** — model do porównania (dzwon o tej samej średniej i odchyleniu, wykładniczy o tej samej średniej lub medianie); w 3.19 także strzałki mieszania.
- **`accent`** — znacznik, na który ma paść wzrok: średnia, mediana, próg, największa różnica, wybrany węzeł.
- **`neutral`** — klocki, których grupa jest nieznana (3.17: tabela bez kolumny sprzętu).
- Wyjątek w 3.19: strzałki „granica" pomarańczowe (wyróżnione — o nich jest lekcja), „przypadek szczególny" niebieskie; legenda na scenie.

## Powiązania z innymi częściami

- **Zakładamy:** histogram i skale (0.4, 0.5), opis rozkładu — średnia, mediana, percentyle, wariancja, kształt, mieszanka (1.1–1.9), korelacja i chmury (1.10, 1.11, 1.15), szansa jako częstość, warunek, Bayes (2.1, 2.4, 2.7), prawdopodobieństwo całkowite (2.5), co najmniej raz (2.6), kombinacje (2.8), zmienna losowa i wartość oczekiwana (2.9), wariancja sumy (2.10), gęstość (2.11), rozkład łączny (2.13), prawo wielkich liczb i ciężkie ogony (2.14).
- **Zapowiadamy:** losowanie z rozkładów i generator jako maszyna (4.13, 4.16 — z 3.8, 3.10), próbkowanie bez zwracania i warstwy (5.3, 5.7 — z 3.4, 3.17), rzadkie zdarzenia (5.10 — z 3.15), obciążenia doboru i cenzurowanie (5.12 — z 3.14), rozkład średnich, błąd standardowy, CTG (6.1–6.3 — z 3.2, 3.9, 3.16, 3.19), przedziały t i dla odsetka (6.6 — z 3.16, 3.15), podejście bayesowskie (6.12 — z 3.15), wiele porównań (7.8 — z 3.6, 3.7), założenia testów (7.11 — z 3.16, 3.19), testy części 8 (dwumianowy dokładny, Poissona, chi-kwadrat, t, F, Manna–Whitneya, zliczeń w komórkach, Hotellinga, Kaplana–Meiera), regresja (9.1 — z 3.18), anomalie i progi (10.6 — z 3.5, 3.10, 3.19), zmiana składu (11.11, 11.12 — z 3.17, 3.14), mapy i skupiska (12.2, 12.7 — z 3.6), FPS (12.8 — z 3.8, 3.20), retencja (12.10 — z 3.14), jakość danych i boty (12.11 — z 3.13, 3.18).
- **Narzędzie przekrojowe „piaskownica rozkładów"** (rozdz. 6 planu) korzysta z `DISTRIBUTION_CATALOG` i panelu porównania z 3.19.

## Funkcje potrzebne z `src/stats` i `src/world`

- `src/stats/dist.ts` (istnieje): fabryki `bernoulliDist`, `binomialDist`, `geometricDist`, `negativeBinomialDist`, `hypergeometricDist`, `poissonDist`, `multinomialDist`, `discreteUniformDist`, `uniformDist`, `normalDist`, `exponentialDist`, `gammaDist`, `erlangDist`, `logNormalDist`, `paretoDist`, `weibullDist`, `betaDist`, `studentTDist`, `chiSquaredDist`, `fisherFDist`, `mixtureDist`, `multivariateNormalDist` (z `ellipsoid`, `mahalanobisSquared`, `marginal`); funkcje `tQuantile`, `tSf`, `chi2Cdf`, `chi2Quantile`, `fQuantileUpper`, `normalSf`, `poissonCdf/Sf`, `binomialSf`, `sampleBeta`, `sampleBinomial`, `samplePoisson`; `DISTRIBUTION_CATALOG`, `DISTRIBUTION_NODES`, `DISTRIBUTION_RELATIONS`, `makeDistribution`.
- `src/stats/prob.ts`: `choose`, `normalCdf`, `normalPdf`, `binomialAtLeast`, `probAtLeastOnce`. `src/stats/describe.ts`: `mean`, `median`, `percentile`, `variance`, `sdSample`, `sdPopulation`, `geometricMean`, `histogram`, `runningMean`. `src/stats/rng.ts`: `next`, `normal`, `shuffle`, `fork`.
- **Brakujące małe pomocniki** (lekcja może je mieć u siebie; jeśli wspólne — do `describe.ts`/`dist.ts`): wykładnik ogona z danych `n / suma ln(x / minimum)` (3.13); krzywa przetrwania i ryzyko dnia z listy czasów, z przycięciem okna (3.14; ewentualnie z `survival.ts`, który planują inni); percentyl mieszanki przez bisekcję (3.17); „największa różnica dystrybuant" dla par rozkładów (3.19); rangi z remisami (3.20, 1.11); zliczenia w wokselach z zerami (3.6 — `countInVoxels` jest w `space.ts`); zliczenia w oknach czasu z pustymi oknami (3.5).
- `src/world`: `HARDWARE`, `CRASH_CHANCE`, `BASE_FRAME_MS`, `FRAME_FACTOR`, `ZONES`, `zoneBox`, `SPAWN_POINTS`, `randomSpawnPoint`, `HOURLY_RHYTHM`, `DEFAULT_TELEMETRY` (`durationMedianMin`, `durationSigma`, `loadMedianSec`, `loadSigma`, `userActivityAlpha`, `eventRatePerMin`), `paretoTopShare`, `topUsersShare`, `generateMixture`, `mixtureTruth`, `mixtureCdf`, `zoneFrameMs`; z `events.ts`: `homogeneousPoissonEvents`, `clusteredEvents`, `regularEvents`, `pointPatternTrio`, `fieldPoissonEvents`; generator sesji w trybie `exact` (3.4).

## Życzenia do silnika

Brak koniecznych — wszystkie karty da się zbudować na obecnym kontrakcie. Uwagi projektowe, które specyfikacje już uwzględniają:
- 3.19: brak klikania w obiekty sceny → wybór strzałki przez `choice`; groty strzałek z `lines` + małych `blocks`.
- 3.18: zadanie wymagające kąta kamery → kąt jako `ParamDef` sterujący kamerą w `view` (`check` widzi tylko stan i parametry).
- Kilka kart liczy ciężkie maszyny (100 000 światów w 3.15, 2 mln losowań w 3.9/3.12, 3 × 20 prób po 10 000 w 3.13) — licz w `setup` albo w akcjach `run` porcjami; gdyby powstało `prepare(env)` z listy fazy 2 (HANDOFF 9.5), uprości to te lekcje, ale nie jest warunkiem.

## Odstępstwa od planu i decyzje

- **3.13:** plan łączy „1% robi połowę ruchu" i „średnią, która nie chce się ustabilizować". Drugie jest już całą lekcją 2.14 (z rozkładem Pareto bez nazwy), więc 3.13 tylko przywołuje je w jednym kroku, a sedno przenosi na to, czego 2.14 nie ma: udział czołówki zależy od liczby użytkowników (teoretyczne 53% to granica; przy 1 000 użytkowników zwykle ok. 32%), a wykładnik z danych jest stabilny. Mechanizm „maszyny" (staż wykładniczy × wzrost mnożony) dobrano tak, by dawał dokładnie wykładnik świata 1,16.
- **3.14:** świat nie ma generatora odejść — maszyna lekcji losuje dzień po dniu z ryzykiem Weibulla. Pułapka o liczeniu mediany tylko z tych, którzy już odeszli, opisuje cenzurowanie słowami; nazwę wprowadza 5.12 (pierwsza lekcja, która go potrzebuje jako pojęcia).
- **3.15:** „aktualizacja po każdej obserwacji" pokazana jako maszyna „zostają światy, które dały nasze dane" (zawężanie z 2.4) i licznik a, b; dyskusję o sile przekonania wstępnego i przedział wiarygodności zostawiono 6.12.
- **3.17:** termin „mieszanka" i przykład Areny 40/60 ma już 1.7 — karta 3.17 nie powtarza kolorowania histogramu, tylko dokłada maszynę, ważoną sumę krzywych, rozkład wariancji, szanse progów, przynależność (Bayes) i percentyle. Wprowadza „zmienność wewnątrz/między grupami", bo jest pierwsza w kolejności czytania (8.D i 11.12 użyją).
- **3.19:** w spisie nie ma wymagań; specyfikacja zaleca czytanie po kartach 3.1–3.18 i odpowiada na zapowiedzi z 3.2 (poprawka na ciągłość) i 3.5 (kiedy wolno przybliżać). „Interaktywny graf" = graf + wybór strzałki z listy + panel porównania z suwakiem.
- **3.20:** obok logarytmu, pierwiastka i rang dodano log(x + 1) jako pułapkę — naturalna część „oswajania ogona" przy danych z zerami; wątek FPS (odwrotność) tylko przywołany z 3.8, bo właścicielem reguły jest 12.8.
- **3.16, 3.18:** zadanie stałe „dopasuj krzywą suwakami" zastąpione zadaniem bardziej zgodnym z treścią (najmniejsza liczba sesji dla granicy t; kąt widoku, pod którym widać glitch), a „dopasuj rozkład do opisu" zostało.
- **Specyfikacje 3.1–3.12** powstały w poprzednim przebiegu (przed awarią) i są kompletne; mają po ok. 60 linii (dolna granica). Nie zmieniano ich poza tym przeglądem; spójność terminów i liczb z 3.13–3.20 sprawdzona (np. ładowanie 4 s / 3 s z 3.9 → mediana 3,2 s, σ 0,67 w 3.12; t z granicą 2,262 przy 9 stopniach zgodne z 6.6).
