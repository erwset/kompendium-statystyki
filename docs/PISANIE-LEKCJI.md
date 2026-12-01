# Jak pisać lekcje — wskazówki dla autorów

Zebrane przy budowie i przeglądzie lekcji 2.1 (lekcja-wzorzec: `src/lessons/2.1/`). Kontrakt lekcji: `src/engine/types.ts`. Pomocnik testów: `tests/engine/lessonHarness.ts`. Galeria możliwości silnika: `src/lessons/_demo/lesson.ts` (w aplikacji `#/lekcja/_demo`).

## Podstawy silnika

- Lekcja to dane i czyste funkcje: `setup(env)` daje stan, `steps[i].apply(state, env)` zwraca nowy stan, `view(state, env)` zwraca opis obrazu (`SceneSpec`). Lekcja nie importuje Three.js ani DOM, więc cała jest testowalna w Node.
- Folder lekcji = jej identyfikator (`src/lessons/2.4/lesson.ts`, eksport domyślny typu `Lesson`); lekcje są wykrywane automatycznie. Hasła słownika lekcji: `src/lessons/<id>/glossary.ts` (eksport domyślny `GlossaryEntry[]`), scalane w `src/content/glossary.ts`.
- Zawsze podawaj `camera.viewWidth`. Kamera z góry ma „górę" ekranu w kierunku −z. Rozmiar płaszczyzny (`plane`): normalna 'y' → [x, z], 'z' → [x, y], 'x' → [z, y].
- Jeden aktor = jeden kształt; linie do ok. 2 000 punktów na serię; 2 000 klocków w jednym aktorze działa płynnie.
- Suwaki działają w krokach tylko tam, gdzie krok je wystawia przez `Step.controls`. Pytanie-predykcja kroku pojawia się po kliknięciu „Dalej".
- `FormulaTerm.text` i `Readout.text`, jeśli dają się odczytać jako jedna liczba, muszą zgadzać się z `value` (sprawdza to test dymny). Test „inne ziarno → inny stan" wymaga, żeby stan kroków zależał od ziarna.

Dodane po przeglądzie silnika (wszystko opcjonalne, stare lekcje działają bez zmian):
- **Karta w trakcie animacji kroku** nie pokazuje „Co robimy" ani „Po co" (są liczone ze stanu PO kroku i zdradzałyby wynik). Zamiast nich stoi `Step.animate.lead` — zdanie liczone ze stanu PRZED krokiem, bez wyniku („Wpuszczamy jednego awatara") — albo ogólne „Patrz na scenę…". Pełna karta pojawia się po animacji albo po „Pomiń".
- **Odtwarzanie** czeka na przeczytanie karty: ok. 0,3 s na słowo „Co robimy" + „Po co" (2,2…45 s), z odliczaniem na przycisku.
- **Predykcja z wynikiem odłożonym**: `PredictTask.revealAt = '<id kroku>'` — zestawienie „Twoje przewidywanie a wynik" pojawia się w tamtym kroku, a `reveal` dostaje stan PO nim; wcześniej karta pokazuje samo przewidywanie i „Zestawimy je z wynikiem w kroku N". Harness i `validate` to uwzględniają.
- **Pole liczby w predykcji**: `format` (jak w suwaku) — do odmiany w zestawieniu („1 raz", „4 razy"); jednostka dopisana przez użytkownika jest pomijana; Enter zatwierdza; liczba spoza `min…max` dostaje komunikat.
- **Zadanie liczbowe z `unit: '%'`**: `answer` i `tolerance` w punktach procentowych (`answer: 16` = 16%); „16%" i „16" są dobre, „0,16" dostaje podpowiedź „100 razy za mały". Bez `unit` „16%" znaczy 0,16 — jak dotąd.
- **Błędna odpowiedź w zadaniu** nie pokazuje już poprawnej odpowiedzi, `solution` ani `explanation` — tylko informację zwrotną (wyjaśnienia zaznaczonych opcji, diagnozę) i przycisk „Pokaż rozwiązanie". Podejrzenie rozwiązania liczy się jak trzy podpowiedzi („◐ rozwiązane z podpowiedziami"). `explanation` może więc mówić wprost, co jest dobrze. W `wybor.why` błędnych opcji nie zdradzaj, która opcja jest dobra.
- **Podpisy i osie**: `LabelItem.opacity` i `AxisSpec.opacity` (płynne pojawianie się w klatkach animacji), `LabelItem.keepLit` (nie przygasa przy `emphasize`). Kolory ról 'orange' i 'neutral' mają na literach ciemniejszy odcień (kontrast ≥ 4,5:1), klocki bez zmian.
- **Lampki**: `BlocksSpec.glowMinSize` — najmniejsza średnica lampki w jednostkach sceny (przy tysiącach wąskich klocków).
- **Wzory**: liczba ujemna zaraz po działaniu dostaje nawias na ekranie („5 − (−2)"); własny nawias autora ('(' przed składnikiem) zostaje bez zmian.
- **Pomocniki** (zamiast kopii w lekcjach): `src/engine/anim.ts` — `ease`, `phase`, `lerp`, `lerp3`, `mixBlocks`, `mixLabels`, `lerpCamera`; `src/engine/format.ts` — `krotnie` („1,9 raza", „2 razy", „1 raz"), `plural(n, 1, 2–4, 5+, ułamek)` z formą dla ułamków („1,5 wejścia"), `stripUnit`; `src/stats/permutation.ts` — `drawSplit` (jedno tasowanie bez budowania układu); `src/stats/rng.ts` — `streamSeed`.
- **Losowość**: strumienie `env.rng(k)` z tym samym ziarnem nie są w pełni niezależne (korelacje do ok. 0,27 na tych samych pozycjach przy niektórych parach). Dla wielu niezależnych „światów" bierz potomków jednego strumienia: `const r = env.rng(S); r.fork(), r.fork(), …` (albo `new Rng(streamSeed(env.seed, k), k)`).
- **Pomocniki testów** w `tests/engine/sceneChecks.ts`: `labelProblems(spec, W, H, gdzie)` (podpisy poza kadrem i nachodzące — szacunek z liczby znaków), `AREA` (rozmiary obszaru sceny), `expectArithmetic(tekst, gdzie)` („a × b = c" w tekstach liczone z pokazanych liczb), `animationContinuityProblems(lekcja, ziarno)` (aktorzy znikający skokiem na końcach animacji).
- **Znane pomyłki w zadaniu liczbowym**: `NumericTask.mistakes = [{ value, tolerance?, message }]` (te same jednostki co `answer`; przy `unit: '%'` — punkty procentowe; bez `tolerance` obowiązuje tolerancja zadania). Gdy wpis trafia w pomyłkę, pod „Wpisana wartość to…” stoi `message` zamiast ogólnej diagnozy. `message` mówi, co poszło nie tak (odwrócony warunek, odwrócone dzielenie, liczba zamiast odsetka), ale nie podaje wyniku. Walidator odrzuca pomyłkę, której przedział zachodzi na poprawną odpowiedź, i komunikat zawierający `answerText`. Wartość pomyłki licz tą samą funkcją co odpowiedź (z tych samych stałych), nie wpisuj jej na sztywno. Przykład: zadanie `demo-liczbowe` w `_demo`.
- **Informacja zwrotna po błędzie** nie zdradza już odpowiedzi także w zadaniach „dobierz metodę” (wymienia tylko źle dobrane scenariusze, bez `why`; `why` jest przy trafieniu i w „Pokaż rozwiązanie”) i „kolejność” (mówi, co stoi na pierwszym złym miejscu i że ten krok przychodzi później; nie mówi, co powinno tam stać). `why` scenariusza może więc mówić wprost, co pasuje.
- **Cytowanie opcji**: tekst, który sam zaczyna się od „ i kończy na ”, silnik cytuje bez drugiego cudzysłowu.
- **Długie wzory** zawijają się tylko przed znakiem działania: nawias otwierający trzyma się następnego składnika, zamykający poprzedniego, nawias z najwyżej jednym składnikiem z nazwą („(1 − częstość)”, „(liczba tasowań + 1)”) nie jest rozrywany, a „( … ) / ( … )” po zawinięciu stoi jak ułamek: licznik w jednej linii, „/ mianownik” w następnej; linia zaczynająca się w nawiasie ma wcięcie. Nazwa wyniku dostaje cały pierwszy wiersz. Wzór mieszczący się w jednej linii wygląda jak dotąd. Nie trzeba już skracać nazw składników tylko po to, żeby wzór się zmieścił. Słowne „działanie” (np. `'do potęgi'`) też jest miejscem łamania; napis kończący się na „(” (np. `'pierwiastek z ('`) działa jak nawias otwierający.
- **Przejście sceny**: znikający podpis gaśnie w pierwszych 35% przejścia, a nowy pojawia się dopiero potem (także podpisy kresek i tytuł znikającej osi) — przy cofaniu kroku stare i nowe podpisy nie stoją na sobie. W trybie „Ogranicz animacje” podmiana jest natychmiastowa.
- **Przygaszone podpisy** (`emphasize`, wskazany składnik wzoru) są mocniejsze niż wcześniej (krycie 0,75 w jasnym, 0,55 w ciemnym motywie; kontrast ≥ 3:1) — zostają czytelne. To, które podpisy przygasają, nadal ustala lekcja (`keepLit`).
- Plik z dysku w teście: projekt nie ma typów Node, a Vitest nie przetwarza CSS (`?raw` daje pusty napis) — wzór w `tests/engine/tokens.test.ts` (dynamiczny `import('node:fs')` z własnym typem).

Dodane po części 0 (wszystko opcjonalne, istniejące lekcje działają bez zmian):
- **Scena w zadaniu liczbowym**: `NumericTask.demo?: Demo` — rysunek pokazywany OD RAZU, przed odpowiedzią (to samo miejsce co scena predykcji/manipulacji), bez pola ziarna (odpowiedź jest stała, scena idzie z `defaultSeed`). Wzory i odczyty sceny są widoczne przed odpowiedzią — nie dawaj w nich wyniku. `validate`, harness, zrzut (`scena przed odpowiedzią`) i sito ją widzą. Przykład: `{ kind: 'liczbowe', …, demo: { params: [], init, view } }`.
- **Wzór z jednym składnikiem**: gdy `expr` to jeden składnik o tym samym napisie co wynik, wzór kończy się na podstawieniu („x₃ = czas klatki sesji numer 3 = 20,6”), bez drugiego „= 20,6” (`formulaRepeatsResult(f)` w `src/engine/formula.ts`).
- **Położenie panelu**: `OverlaySpec.placement` — `'corner'` (prawy górny róg, jak dotąd), `'corner-left'` (lewy górny róg), `'bottom'` (pas u dołu sceny na całą szerokość, najwyżej 45% wysokości; scena go nie omija — zostaw miejsce pod wykresem), `'full'`.
- **Oś logarytmiczna** (`src/engine/scales.ts`): `logMinorTicks(domain, { multipliers?: [2, 3, 5], skip? })` — kreski pośrednie bez podpisu; `logAxisTicks(domain, approxCount, format, multipliers?)` — podpisane jak `axisTicks(…, 'log')` plus pośrednie bez dublowania; gdy podpisana jest co druga potęga dziesiątki, pozostałe potęgi (także na końcu osi) dostają kreskę bez podpisu. Przykład: `ticks: logAxisTicks([1, 1000], 4, fmtInt)`. Kreski pośrednie mają tę samą długość co podpisane, a przy `grid` każda dostaje linię siatki.
- **Formaty** (`src/engine/format.ts`; stałą liczbę miejsc z zerami daje istniejące `fmtFixed(x, d)`):
  - `fmtCountCase(n, sg, pl, fraction?, digits?)` — przypadki zależne: „przy ${fmtCountCase(n, 'sesji', 'sesjach')}” → „przy 1 sesji”, „przy 10 sesjach”; ułamek: `fmtCountCase(1.5, 'świecie', 'światach', 'świata', 1)` → „1,5 świata”.
  - `verbFor(n, one, few, many)` — czasownik przy liczbie: „5 sesji ${verbFor(5, 'trwała', 'trwały', 'trwało')}” → „trwało”; liczba z błędem zaokrąglenia (0,1 × 30) odmienia się jak całkowita, tak jak w `fmtCount`.
  - `fmtList(items, conj = 'i')` — „a, b i c”.
  - `fmtDeg(x, digits = 1, { wrap? })` — „12,3°”; kąt tuż pod 360°, zaokrąglony do 360, → „0°” (samo 360 zostaje „360°”); z `wrap: true` najpierw do 0…360 (−10 → „350°”).
  - `fmtPctPair(part, digits = 0)` — dwa odsetki dające razem 100%: `fmtPctPair(0.6666)` → [„67%”, „33%”].
  - `gridRuns(values, grid)` + `fmtRuns(runs, { unit?, fmt?, conj? })` — `fmtRuns(gridRuns([2, 3, 4.5, 6], [1, 2, 3, 4.5, 5, 6]), { unit: 'ms' })` → „od 2 do 4,5 ms i 6 ms”.
- **Podpisy w pikselach** (`src/engine/pixels.ts`, bez DOM): `pixelsPerUnit(cam, area)`, `unitsPerPixel(cam, area)`, `visibleHeight`, `frameBounds`, `framePoint(cam, area, { left|right?, top|bottom? }, z?)` i `SCENE_AREA` (kroki, piaskownica, pułapki, zadania). Przykład: `pos: framePoint(cam, SCENE_AREA.kroki, { left: 16, top: 24 })` — 16 px od lewej i 24 px od górnej krawędzi kadru (scena płaska, kamera wzdłuż osi z).
- **Testy**: `expectArithmetic` rozumie wynik w procentach: pasuje wartość działania albo wartość razy 100 („2 808 / 4 320 = 65%”, „100 × 13 / 20 = 65%”, „0,30 × 0,50 = 15%”); iloraz bez czynnika „× 100” musi pasować po pomnożeniu („60 / 200 = 0,3%” to błąd). `labelProblems` zgłasza podpisy schowane pod panelem `'bottom'` (wysokość szacowana z liczby wierszy tabeli; drzewo — 45% sceny). `AREA` w `tests/engine/sceneChecks.ts` to teraz `SCENE_AREA` z `src/engine/pixels.ts`. Zrzut podaje położenie panelu: „tabela (bottom)”.
- **Zadanie liczbowe ze sceną**: scena stoi nad polem odpowiedzi, pole tuż nad „Sprawdź”.
- **Sito** mniej szumi: numer lekcji w nawiasie z dwukropkiem („(5.6: …)”, „(zob. 2.7)”), wersje („build 1.4”, „v1.4”), `kod` w każdym tekście; w „liczbie na sztywno” pomija numerację „(1)…(5)”, „1. …; 2. …”, „/ 2” po nawiasie, „§:00” i napisy w wartości `code:` ściągi.
- **Słownik**: `lessons` scalonego hasła są w kolejności spisu (`compareLessonIds` w `src/content/glossary.ts` porównuje pozycje w `entries` z `src/lessons/registry.ts`: 0.5 przed 2.1, 2.9 przed 2.10, 8.B9 przed 8.B10, część 8 przed 13.S1; id spoza spisu, np. `_demo`, na końcu). W tej samej kolejności scalane są pliki `glossary.ts` lekcji.
- **Świat i statystyka** — NOWE W `src/world` (import z `'../../world'`). Wszystkie funkcje biorą jawny rng, np. `env.rng(STREAM)`; nie pisz lokalnych generatorów w `model.ts`.
  - `drawSessionFrames(n, rng, { zone?, hardwareShares?, sdMs?, decimals?, minMs? })` → `{ hardware, frameMs }`. Sesje z klasą sprzętu i czasem klatki w ms. Prawda bez losowania: `sessionFramesTruth(cfg)` → `{ classMs, mean, spreadSq, sd }`.
  - `drawSessionLog(n, rng, cfg?)` → pełna tabela `sesje`: `zone` (indeks w `ZONES`), `hardware`, `frameMs`, `stutters`, `crash`, `returned`, `build`, `startMin`, `minutes`, `endPos` [x, 0, z] w m, `yawDeg`. Kierunek patrzenia skupiony wokół `cfg.yawCenterDeg` (domyślnie 0 = północ). Pierwsze wiersze nie zależą od n. `hourlyRhythm` musi mieć 24 wartości.
  - `drawPlayerWorld(cfg, rng)` → `{ sessions: [{ id, user, day, startMin, dur (s), visits: [{ zone, from, to }], events: [{ kind, t }] }], arenaUser }`. Ustawienia: `DEFAULT_PLAYER_WORLD` (`sessionsPerUser`, `days`, `eventRates`, `clipChance`, `arenaUserChance`, `arenaSessionChance`, `chain`). Łańcuch stref musi mieć z każdej strefy wyjście poza Arenę (sesje bez Areny), inaczej czytelny błąd. Próbki co Δ: `sampleCount(durS, dtS)`, `sessionZoneSamples(s, dtS, 'arena')` → `{ all, inZone }`. Strefa w chwili t: `playerSessionZoneAt(s, t)`.
  - `addStutterSessions(values, rng, { share: 0.02, factor: 2.5, mode: 'exact' })` → `{ values, stutter }`.
  - Długości sesji: `drawStandardNormals(n, rng)`, `durationsFromZ(z, median = 12, sigma = 0.9)`, `drawSessionDurations(n, rng)`. Przycięcia: `drawCutCounts(durMin, rng, rate)`. Bez losowania: `zeroEventShare(median, sigma, rate)` (część sesji bez zdarzenia) i `meanDuration(median, sigma)`. Kąty: `wrapDegrees(deg)`.
  - Nowe stałe świata (`defaults.ts`): `STUTTER_RATE_PER_MIN` (0,05/min), `SESSION_FRAME_LOG_SD` (0,12), `NEW_BUILD_SHARE` (0,5), `YAW_SPREAD_DEG` (8°).
  - `index.ts` eksportuje teraz też space, trajectories, events, telemetry, timeline, selection, util i sessionLog. `EventKind` i `EVENT_KINDS` pochodzą z `events.ts` (nazwy po polsku). Wersje z `telemetry.ts`: `TelemetryEventKind`, `TELEMETRY_EVENT_KINDS`, `DEFAULT_CLUSTERED_SAMPLES`. Całe moduły są też dostępne jako `worldEvents` i `worldTelemetry`.
  - NOWE W `src/stats/describe.ts`: `histogramPeaks(counts, minProminence = 0)` → `[{ index, height, prominence, leftBase, rightBase }]` — garby histogramu, jak scipy `find_peaks`; za krawędziami wykresu przyjmuje zera. Reguła garbu z lekcji 0.4: `histogramPeaks(c, Math.max(3, 0.15 * najwyższy słupek))`. `modes(xs)` → `{ values, count }` — wszystkie najczęstsze wartości przy remisie, rosnąco.
  - Przykład: `const { frameMs } = drawSessionFrames(10, env.rng(1)); const peaks = histogramPeaks(histogram(frameMs, { min: 6, max: 36, bins: 15 }).counts, 3);`
- **Strona startowa** pokazuje wszystkie zbudowane lekcje pogrupowane częściami w kolejności spisu, z postępem; dopisek „pilot” zniknął. Lekcja pojawia się tam sama, gdy ma folder i pozycję w spisie.

## Wskazówki po przeglądzie lekcji 2.1

Układ plików
1. model.ts (stałe + czyste obliczenia), scene.ts (obraz i wspólne teksty-pomocniki), lesson.ts (stan, kroki, animacje), sandbox/traps/tasks/sheet osobno. lesson.ts importuje pozostałe, nigdy odwrotnie.
2. Każda liczba przebiegu to stała w model.ts. Dotyczy też tytułów kroków i predykcji, liczb pisanych słownie i ściągi — buduj je z tych samych stałych (`fmtInt`, `fmtCount`). Prawda o świecie tylko ze src/world.
3. Stan = faza + surowe wyniki losowań. Wszystko inne liczone w view/formulas, żeby test mógł przeliczyć wartości z surowych danych.

Liczby i losowość
4. Każde zdanie musi być prawdziwe przy KAŻDYM ziarnie, nie tylko domyślnym. Zanim napiszesz „około 2”, „trochę więcej”, „nie rośnie”, przeskanuj 200–400 ziaren. Jeśli wynik skacze, napisz „średnio”, podaj powód i daj test na wielu ziarnach.
5. Statystyki chwiejne (rozstęp z 20 światów, częstość z małej podpróby) pokazuj z miarą szumu („typowy rozrzut ±…”) albo licz z większej próby. Obok wyniku z losowania dawaj rachunek bez losowania jako kotwicę niezależną od ziarna.
6. Pokazane składniki muszą dawać pokazany wynik. Dobierz liczbę miejsc tak, żeby zapis był dokładny (`exactDigits`/`widthDigits` w model.ts lekcji 2.1), albo licz na liczbach całkowitych i zaokrąglaj raz. Różnicę dwóch pokazanych liczb licz z pokazanych liczb. Harness wymaga, żeby `text` zgadzał się z `value` do pół ostatniego miejsca. Dodaj test na ziarnach 1–50.
7. Remisy: nigdy `indexOf(Math.max(...))`. Zbierz wszystkie wyniki najlepsze i obsłuż osobno „jedyny”, „remis”, „typ użytkownika wśród najlepszych”.
8. Werdykt predykcji: typ zgodny z rachunkiem jest trafiony także wtedy, gdy los wypadł inaczej — powiedz to w komentarzu. „Zwykle od…do” licz z rozkładu (`binomialBetween`).
9. Zadanie-manipulacja: status musi być prawdziwy przy każdym ustawieniu suwaka, także gdy warunek był spełniony niżej i przestał (nawrót). Sprawdź testem wszystkie ustawienia na kilku ziarnach.

Teksty
10. Liczba ważna dla rozumowania zawsze ze wzorem słownym i podstawieniem. Trzecia podpowiedź to rachunek krok po kroku, nie reguła.
11. Jeden termin = jedno znaczenie w całej lekcji, słowniku i ściądze. Pierwsze użycie: [[termin]] + nazwa angielska. Podpis osi używa terminu dopiero od kroku, w którym termin pada (w animacji prowadzącej do tego kroku — jeszcze opis potoczny).
12. Podpowiedzi i treść predykcji to napisy stałe (nie `Dyn`), a w trakcie predykcji wzory poprzedniego kroku są schowane. Odsyłaj do tego, co widać na scenie.
13. Odmiana: `fmtCount` do mianownika; osobne pomocniki do dopełniacza i miejscownika; „1,9 raza”, ale „2 razy” (`krotnie`); porównania przez `mniejNiz` (obsługuje iloraz < 1); suwak predykcji przez `format`, nie `unit`.
14. „Po co” mówi, co z kroku wynika dla następnego. Nie utożsamiaj tego, co liczysz z danych, z prawdą o świecie. Opisy kolorów niezależne od motywu.

Scena i animacje
15. Obszar sceny przy 1440×900: 684×631 px (Kroki, Piaskownica), ok. 667×450 (Pułapki), ok. 624×470 (Zadania). Zawsze podawaj `viewWidth`. Tytuł osi pionowej ma ok. 175 px i jest wyśrodkowany nad osią; podpis „szansa 30%” ok. 75 px na prawo od wykresu. Przy wykresie na całą szerokość ustaw `viewWidth` 23,2–23,6. Podpisy nad wysokimi słupkami/kreskami mogą wejść na tytuł osi.
16. Stałe id aktorów i stałe klucze elementów między fazami; pułapki i zadania płaskie (kamera ortograficzna); niebieski/pomarańczowy tylko dla gładko/przycięcie, „pasuje/nie pasuje” przez `accent`/`neutral`.
17. `Step.animate.frame`: `view(prev)` dla t ≤ 0, `view(next)` dla t ≥ 1; linie ze stałą liczbą punktów; `mixBlocks` do mieszania układów; animację licz z `next`.
18. Tytuł osi logarytmicznej licz z kresek (`entryAxisTitle`), nie wpisuj „10 razy więcej”.

Testy i przeglądarka
19. Testy wieloziarnowe: `runSteps` raz na ziarno i trzeci argument `LESSON_TEST_TIMEOUT` (domyślne 5 s nie wystarcza na 50 ziaren).
20. Sprawdzaj teksty całym fragmentem ze znakiem po liczbie, nie samym `toContain('0,01')`.
21. Gdy panel przeglądarki jest ukryty: zrzuty nie działają, `requestAnimationFrame` i `ResizeObserver` stoją (scena nowej pułapki/zadania w ogóle się nie rysuje), `getBoundingClientRect` etykiet kłamie. Podmień w stronie rAF na `setTimeout` i ResizeObserver na odpytywanie, wejdź na inny adres i wróć (powstaje nowa scena), a pozycje etykiet czytaj z ich inline `transform`. Zmiana pliku przeładowuje stronę i kasuje podmiany — kończ edycje przed przejściem.
22. Po testach przywróć motyw, tryb animacji i postęp lekcji w localStorage (`kompendium.postep.v1`).

## Dodatkowe uwagi z budowy lekcji 2.1

Zadania
20. Manipulacja: stan sceny musi zawierać dane dla WSZYSTKICH ustawień suwaka (nie tylko bieżącego) — wtedy `check` może wymusić „najmniejsze". Porównania na brzegach rób na liczbach całkowitych.
21. `samples.correct` predykcji i manipulacji zależą od defaultSeed — ustaw je po wyborze ziarna.
22. Błędne opcje wyboru: „Kusi, bo… Ale…", z liczbą policzoną funkcją ze src/stats.
23. Scena predykcji-zadania pokazuje się dopiero po odpowiedzi; dopisz do niej wzory z rachunkiem.

Testy i ziarno
24. Ziarno domyślne wybieraj skryptem: tymczasowy test przeszukujący ziarna, wynik do pliku (vitest nie pokazuje `console.log`), potem usuń. Kryteria zapisz jako test „przebieg domyślny".
25. Progi losowe w testach licz w błędach standardowych albo uśredniaj po kilkunastu ziarnach.
26. W testach nie używaj funkcji z model.ts lekcji — licz inną drogą.
27. Uwaga na wyrażenia regularne po polsku: „kości" pasuje do „wysokości"; dziel tekst na słowa.

Pułapki narzędzi
28. `navigate` na adres różniący się tylko fragmentem po # nie przeładowuje strony; po edycji modułu lekcji Vite przeładowuje sam i gubi zmienne z konsoli.
29. Pierwszy zrzut po zmianie stanu zwykle się nie udaje — powtórz.
30. Ukryte zakładki zostają w DOM: zawężaj selektory (`.tasks .side-item`).
31. Bash heredoc w tym środowisku zjada odwrotne ukośniki — łatki z `\\` pisz przez Write/Edit.
32. Testowanie w przeglądarce zapisuje postęp w localStorage (`kompendium.postep.v1`) — usuń wpis lekcji po testach.
