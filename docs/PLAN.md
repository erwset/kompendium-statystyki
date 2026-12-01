# Kompendium: prawdopodobieństwo, statystyka, próbkowanie i przyczynowość dla telemetrii 3D

## 1. Kontekst

Użytkownik analizuje telemetrię z wirtualnych przestrzeni 3D (pozycje i trajektorie, zdarzenia w punktach, wydajność, zachowanie w sesji). Deklaruje słabą matematykę i obcość notacji; rozumie wzory słowne typu `średnia = suma wszystkich / liczba wszystkich` i uczy się najlepiej, gdy algorytm jest wykonywany krok po kroku z wyjaśnieniem „po co" i „dlaczego to działa".

Potrzeby zawodowe, w kolejności ważności:
1. **Próbkowanie** we wszystkich czterech znaczeniach: część sesji/użytkowników, zapis co jakiś czas, punkty w przestrzeni 3D, podzbiór z dużej bazy.
2. **Porównania przed/po w czasie** (nie równoległe A/B) i szukanie **przyczynowości**.
3. Testy statystyczne jako narzędzie do obu powyższych.
4. Z ciekawości: jak działają generatory liczb pseudolosowych.

Liczy w praktyce w: Python, SQL/BigQuery, C#.

Cel: lokalna, interaktywna aplikacja-kompendium po polsku. Ma zmuszać do myślenia (zadania z wbudowanymi odpowiedziami), a nie tylko pokazywać animacje.

**Ten plan obejmuje dwie rzeczy:**
- pełną specyfikację kompendium (rozdziały 5–6) — do zbudowania *po* feedbacku,
- **pilota** (rozdział 4) — jedyną rzecz do wdrożenia w następnej sesji: silnik + 3 lekcje o prawdopodobieństwie + 1 lekcja o teście permutacyjnym przed/po.

Stan wyjściowy: katalog projektu to `E:\Analityka\kompendium-statystyki\kompendium-statystyki` (zawiera tylko dokumenty startowe, bez gita). W katalogu nadrzędnym `E:\Analityka\kompendium-statystyki` równolegle pracuje inny agent nad innym projektem — poza katalog projektu nie wychodzimy (szczegóły w `HANDOFF.md`). Dostępne: Node 22.17, npm 10.9, Python 3.13.

---

## 2. Decyzje projektowe

| Obszar | Decyzja | Dlaczego |
|---|---|---|
| Forma | Aplikacja w przeglądarce uruchamiana lokalnie (`npm run dev`, plus `start.bat`) | Interaktywność; Manim daje tylko filmy |
| Stos | Vite + TypeScript + Three.js; bez frameworka UI; KaTeX tylko do opcjonalnego widoku „w symbolach" | Jeden silnik renderujący, mało zależności |
| 2D i 3D | Wszystko renderuje Three.js. Sceny płaskie używają kamery ortograficznej, przestrzenne perspektywicznej z obracaniem. Te same klocki w obu | Kamera może „obrócić" płaski wykres w 3D, gdy trzeci wymiar zaczyna coś znaczyć |
| Kiedy 3D | Tylko gdy trzeci wymiar niesie treść (lista scen 3D oznaczona `[3D]` w rozdz. 5). Reszta 2D | 3D zasłania i zniekształca odczyt wartości |
| Losowość | Własny generator z ziarnem (PCG32) używany przez wszystkie symulacje; przycisk „nowe ziarno" | Powtarzalne kroki wstecz/naprzód; ten sam generator jest potem rozbierany w części 4 |
| Obliczenia | Własny moduł `stats/` w TS, testowany jednostkowo względem wartości wzorcowych z `scipy` | Kod lekcji ma być czytelnym wzorcem algorytmu |
| Język | Polski; przy każdym terminie nazwa angielska w nawiasie | Dokumentacja narzędzi jest po angielsku |
| Notacja | Najpierw wzór słowny z podstawionymi liczbami; symbole jako opcjonalna zakładka na końcu lekcji + globalny „tłumacz symboli" | Stopniowe oswajanie notacji |
| Przykłady | Jeden spójny fikcyjny świat (rozdz. 3.4) z syntetyczną telemetrią | Każdy przykład wygląda jak jego praca |
| Postęp | `localStorage`: ukończone kroki, wyniki zadań, kolejka powtórek | Bez backendu |

---

## 3. Architektura

### 3.1 Struktura katalogów

```
E:\Analityka\kompendium-statystyki\kompendium-statystyki\
  HANDOFF.md  CLAUDE.md   dokumenty startowe (już istnieją)
  package.json  vite.config.ts  tsconfig.json  index.html  start.bat
  docs/PLAN.md            ten plan (źródło prawdy dla kolejnych sesji)
  docs/FEEDBACK.md        notatki użytkownika po pilocie
  src/
    main.ts               router po hashu (#/lekcja/<id>), start powłoki
    shell/                spis treści, panel lekcji, pasek kroków, postęp
    engine/
      stage.ts            scena Three.js, kamery orto/persp, OrbitControls, etykiety CSS2D, motyw, resize
      actors.ts           klocki (InstancedMesh), osie, siatki, histogram, belka-waga, strefy 3D, znaczniki
      timeline.ts         animacje; prędkość; tryb „bez animacji"
      stepper.ts          kroki lekcji, naprzód/wstecz, odtwarzanie stanu z ziarna
      formula.ts          żywy wzór słowny: podstawione liczby + podświetlanie obiektów w scenie
      tasks.ts            typy zadań, sprawdzanie, drabinka podpowiedzi
      controls.ts         suwaki, przełączniki, ziarno
    stats/                rng.ts, sample.ts, describe.ts, dist.ts, permutation.ts, ...
    world/                generator syntetycznej telemetrii (rozdz. 3.4)
    lessons/
      registry.ts         CAŁY spis kompendium jako dane (id, część, tytuł, poziom, wymagania, status)
      <id>/lesson.ts      kroki + sceny;  <id>/tasks.ts;  <id>/sheet.ts (ściąga + kod)
    content/glossary.ts   słownik PL/EN, symbol → słowa
  tests/                  vitest: stats/* względem wzorców; test dymny każdej lekcji
```

### 3.2 Kontrakt lekcji (wspólny dla wszystkich ~150 lekcji)

Lekcja to dane + małe funkcje sceny, nie osobna aplikacja:

```ts
type Lesson = {
  id; title; part; level: 'rdzeń'|'pogłębienie'|'dodatek'; requires: string[];
  question: string;                 // pytanie z praktyki telemetrycznej
  setup(stage, world, rng): State;
  steps: Step[];                    // kolejne kroki algorytmu
  sandbox?: Control[];              // suwaki dostępne po przejściu kroków
  traps: Trap[];                    // „kiedy to kłamie"
  tasks: Task[];
  sheet: { words; symbols?; english; python; sql; csharp; links };
};
type Step = {
  title; what: string; why: string; // „co robimy" / „po co"
  formula?: LiveFormula;            // wzór słowny z podstawionymi liczbami
  predict?: Task;                   // „zgadnij, zanim klikniesz" – blokuje przejście dalej
  apply(state, stage, tl): State;   // czysta funkcja stanu → krok wstecz = odtworzenie od początku
};
```

Wymogi: krok wstecz zawsze działa; ten sam seed daje ten sam przebieg; każda liczba we wzorze jest policzona z bieżącej sceny, nigdy wpisana na sztywno.

### 3.3 Układ ekranu

- **Lewa kolumna**: spis treści całego kompendium (lekcje niezbudowane wyszarzone — użytkownik widzi mapę całości już w pilocie).
- **Środek**: scena.
- **Prawa kolumna**: karta kroku — „Co robimy", „Po co", żywy wzór słowny. Najechanie na składnik wzoru podświetla odpowiadające mu obiekty w scenie i odwrotnie.
- **Dół**: wstecz / dalej / odtwórz, prędkość, suwaki, ziarno. Klawisze: ←/→ kroki, spacja odtwarzanie.
- Zakładki lekcji: **Kroki → Piaskownica → Pułapki → Zadania → Ściąga**.
- Motyw jasny/ciemny, paleta bezpieczna dla daltonistów (niebieski/pomarańczowy, nie czerwony/zielony), opcja ograniczenia animacji.

### 3.4 Wspólny świat przykładów (`world/`)

Fikcyjna wirtualna przestrzeń „Stacja" z sześcioma strefami o różnej wielkości i obciążeniu (Hol, Galeria, Warsztat, Taras, Tunel, Arena). Generator z ziarnem produkuje:
- **sesje**: użytkownik, klasa sprzętu (słaby/średni/mocny), wersja buildu, czas startu (z rytmem dobowym i tygodniowym), długość (rozkład z długim ogonem);
- **próbki pozycji** co ustalony interwał (trajektorie z preferencją stref);
- **zdarzenia punktowe** z pozycją (interakcja, teleport, błąd, przycięcie);
- **czasy klatek** zależne od strefy i sprzętu;
- **wynik sesji** (ukończone zadanie, powrót następnego dnia).

Każdy parametr generatora jest znany, więc lekcja może pokazać „prawdę" obok tego, co widać z próby. Generator ma przełączniki psucia danych: trend, sezonowość, zmiana składu sprzętu, zmiana częstotliwości próbkowania, utrata logów przy awarii.

### 3.5 Typy zadań (`engine/tasks.ts`)

Wszystkie mają wbudowaną odpowiedź, wyjaśnienie i trzystopniową drabinkę: wskazówka → częściowe rozwiązanie → pełne rozwiązanie krok po kroku.

| Typ | Opis | Sprawdzanie |
|---|---|---|
| **Predykcja** | „Zgadnij, zanim klikniesz": zaznacz wartość/zakres na osi, potem symulacja pokazuje prawdę | odległość od wyniku; zawsze komentarz, skąd rozbieżność |
| **Wybór** | Jedna/wiele odpowiedzi | każda błędna opcja ma własne wyjaśnienie, dlaczego kusi |
| **Liczbowe** | Policz ze wzoru słownego | tolerancja; rozwiązanie rozpisane na kroki |
| **Manipulacja** | „Ustaw suwaki tak, żeby…" | warunek na stanie sceny, sprawdzany na żywo |
| **Kolejność** | Ułóż kroki algorytmu | porównanie z kolejnością wzorcową + po co każdy krok |
| **Znajdź błąd** | Wniosek analityka z błędem do wskazania | lista błędów; wyjaśnienie poprawnego rozumowania |
| **Dobierz metodę** | Scenariusz → wybór testu/schematu próbkowania | ścieżka w drzewie decyzyjnym |
| **Studium przypadku** | Wieloetapowe, na danych ze „Stacji" | etapy odblokowują się po kolei |

Błędne odpowiedzi trafiają do kolejki powtórek (ponowne pytanie po 1, 3, 7 dniach, w innym przebraniu liczbowym).

---

## 4. PILOT — do wdrożenia w następnej sesji

Zakres: silnik z rozdz. 3 (w zakresie potrzebnym czterem lekcjom) + cztery lekcje poniżej + spis treści całości + słownik dla użytych terminów.

### 4.1 Lekcja 2.1 „Co to znaczy 30% szans?" — prawdopodobieństwo jako częstość

**Pytanie:** Przy wejściu do Tunelu czasem jest przycięcie obrazu. Ktoś mówi „szansa przycięcia to 30%". Co to zdanie właściwie obiecuje?

**Scena [3D]:** Awatary (kulki) wchodzą kolejno do Tunelu. Każdy wychodzi pomarańczowy (przycięcie) albo niebieski (gładko) i odkłada się na jednej z dwóch wież. Za wieżami rośnie wykres „odsetek przycięć do tej pory" w funkcji liczby wejść.

**Kroki:**
1. Jedno wejście. Wynik jest jeden z dwóch — pojedyncze zdarzenie nie „ma 30%". Po co: oddzielić pojedynczy wynik od skłonności.
2. Dziesięć wejść. Wzór: `częstość = liczba wejść z przycięciem / liczba wszystkich wejść`.
3. *Predykcja:* „Ile przycięć będzie w następnej dziesiątce?" Potem 30 dziesiątek naraz: wyniki od 0 do 7. Po co: zobaczyć, że małe próby skaczą.
4. 100 → 1000 → 10 000 wejść. Linia częstości uspokaja się przy 0,30. Definicja: prawdopodobieństwo to wartość, do której zmierza częstość przy powtarzaniu (prawo wielkich liczb, *law of large numbers*).
5. Dwadzieścia równoległych „światów" naraz: wiązka linii zwęża się w lejek. *Predykcja:* „Ile razy więcej wejść trzeba, żeby lejek był dwa razy węższy?" (cztery razy — zapowiedź błędu standardowego).
6. Prawdopodobieństwo liczone bez symulacji: gdy wszystkie wyniki są równie możliwe, `szansa = liczba pasujących wyników / liczba wszystkich wyników`. Przykład: awatar pojawia się w losowym z 6 punktów startowych, 2 są w Holu.

**Piaskownica:** suwak prawdziwej szansy, liczba wejść, liczba światów, ziarno.

**Pułapki:**
- *Złudzenie gracza:* „po pięciu gładkich wejściach przycięcie jest bardziej należne". Scena wybiera wszystkie wejścia następujące po pięciu gładkich i liczy ich częstość: dalej 30%.
- *Mała próba:* 2 przycięcia na 4 wejścia to nie „50%".
- *Wejścia nie zawsze są niezależne:* przełącznik „przycięcia chodzą seriami" — częstość końcowa ta sama, ale lejek dużo szerszy (zapowiedź części 5.7).

**Zadania:**
1. Liczbowe: 18 przycięć na 60 wejść — jaka częstość?
2. Wybór: co bardziej zaskakuje przy szansie 30% — 6 na 10 czy 600 na 1000? Dlaczego?
3. Manipulacja: znajdź najmniejszą liczbę wejść, przy której 19 z 20 światów mieści się w 0,25–0,35.
4. Znajdź błąd: „wczoraj 2 z 4 sesji miały przycięcie, więc szansa wzrosła z 30% do 50%".
5. Predykcja: szansa 1%, 100 wejść — w ilu światach na 20 nie będzie ani jednego przycięcia? (ok. 7; rzadkie zdarzenia łatwo przeoczyć).

### 4.2 Lekcja 2.4 „Zawężanie świata" — prawdopodobieństwo warunkowe i niezależność

**Pytanie:** 70% awarii zgłaszają sesje na mocnym sprzęcie. Czy mocny sprzęt jest bardziej awaryjny?

**Scena [3D]:** 1000 sesji jako klocki na podłodze, pogrupowane według sprzętu (słaby/mocny); klocki z awarią są pomarańczowe i wyższe. Kamera może przejść do widoku z góry, w którym układ staje się kwadratem jednostkowym: szerokość paska = udział grupy, zapełnienie = udział awarii, pole = szansa „i".

**Kroki:**
1. Cały świat. `szansa awarii = sesje z awarią / wszystkie sesje`.
2. „I": `szansa (awaria i słaby sprzęt) = sesje spełniające oba / wszystkie sesje`.
3. „Lub": suma dwóch grup minus część wspólna, bo inaczej liczymy ją dwa razy (część wspólna miga).
4. „Nie": `szansa braku awarii = 1 − szansa awarii`.
5. Warunek: „wśród sesji na słabym sprzęcie". Klocki mocnego sprzętu zapadają się pod podłogę — świat się zawęził. `szansa awarii pod warunkiem słabego sprzętu = sesje (awaria i słaby) / sesje słabe`.
6. *Predykcja:* „Czy szansa słabego sprzętu pod warunkiem awarii jest taka sama?" Teraz zapadają się sesje bez awarii. Dwie różne liczby, bo dzielimy przez co innego.
7. Odpowiedź na pytanie: 70% awarii jest na mocnym sprzęcie, bo 90% sesji jest na mocnym sprzęcie; szansa awarii *wśród* mocnych jest niższa.
8. Niezależność: gdyby sprzęt nie miał znaczenia, udział awarii byłby identyczny w obu grupach. Tylko wtedy `szansa (A i B) = szansa A × szansa B`.
9. Łańcuch warunków jako lejek: wszedł do Galerii → dotarł do Warsztatu → ukończył zadanie.

**Piaskownica:** suwaki udziału słabego sprzętu i szansy awarii w każdej grupie; przełącznik widoku 3D / kwadrat jednostkowy / tabela 2×2 / drzewo — cztery zapisy tych samych liczb.

**Pułapki:** mylenie kierunku warunku; mnożenie szans zdarzeń zależnych; „wśród tych, których widzimy" jako ukryty warunek (zapowiedź obciążeń doboru, 5.10).

**Zadania:**
1. Liczbowe: z tabeli 2×2 wylicz obie szanse warunkowe.
2. Manipulacja: ustaw suwaki tak, żeby awaria i sprzęt były niezależne.
3. Manipulacja: ustaw świat, w którym 80% awarii jest na mocnym sprzęcie, a mimo to słaby jest trzy razy bardziej awaryjny.
4. Znajdź błąd: „60% użytkowników, którzy wrócili następnego dnia, odwiedziło Arenę, więc Arena powoduje powroty".
5. Liczbowe: lejek trzech kroków z podanymi szansami warunkowymi — jaka szansa przejścia całości?

### 4.3 Lekcja 2.7 „Alarm zadzwonił" — wzór Bayesa na klockach

**Pytanie:** Detektor problemów z wydajnością wykrywa 95% prawdziwych problemów i fałszywie alarmuje przy 5% zdrowych sesji. Problem dotyczy 1% sesji. Alarm właśnie zadzwonił — jaka szansa, że problem jest prawdziwy?

**Scena [3D]:** 2000 klocków-sesji; 20 ma pomarańczowy rdzeń (prawdziwy problem). Płaszczyzna skanera przejeżdża przez scenę i zapala lampkę nad klockami z alarmem: 19 z 20 chorych i 99 z 1980 zdrowych.

**Kroki:**
1. *Predykcja* przed czymkolwiek: suwak 0–100%. (Typowa odpowiedź: 95%.)
2. Rozdaj problemy: 1% z 2000 = 20 klocków.
3. Skaner na chorych: 95% z 20 = 19 alarmów prawdziwych.
4. Skaner na zdrowych: 5% z 1980 = 99 alarmów fałszywych.
5. Zawęź świat do klocków z lampką (reszta się zapada): 118 alarmów, z czego 19 prawdziwych. `szansa problemu pod warunkiem alarmu = alarmy prawdziwe / wszystkie alarmy = 19 / 118 ≈ 16%`.
6. Dlaczego tak mało: zdrowych jest tak dużo, że nawet rzadka pomyłka daje więcej alarmów niż wszystkie prawdziwe problemy razem (*base rate*).
7. Suwak częstości problemu: 1% → 16%, 10% → 68%, 50% → 95%.
8. Drugi, niezależny alarm na tej samej sesji: wynik pierwszego kroku staje się punktem wyjścia drugiego (aktualizacja przekonania).
9. Ten sam rachunek jako jeden wzór słowny, potem — opcjonalnie — w symbolach.

**Piaskownica:** częstość problemu, czułość, odsetek fałszywych alarmów, liczba klocków; widoki: klocki / drzewo / tabela.

**Pułapki:** ignorowanie częstości bazowej; mylenie „szansy alarmu przy problemie" z „szansą problemu przy alarmie"; zapowiedź: wartość p to *nie* szansa, że hipoteza jest prawdziwa (7.2).

**Zadania:**
1. Liczbowe: inne liczby (problem 2%, czułość 90%, fałszywe alarmy 3%).
2. Manipulacja: jak nisko trzeba zbić odsetek fałszywych alarmów, żeby 4 na 5 alarmów były prawdziwe przy częstości 1%?
3. Wybór: co bardziej poprawi wiarygodność alarmu — czułość 95→99% czy fałszywe alarmy 5→1%?
4. Znajdź błąd: „detektor ma 95% skuteczności, więc 95% alarmów to prawdziwe problemy".
5. Studium: detektor sprawdza 50 stref na godzinę przez dobę — ile fałszywych alarmów dziennie? (zapowiedź wielokrotnych porównań, 7.8).

### 4.4 Lekcja 7.1 „Czy po zmianie jest naprawdę inaczej?" — test permutacyjny przed/po

**Pytanie:** Po wdrożeniu buildu 1.5 średni czas klatki w Arenie spadł o 1,8 ms (40 sesji przed, 40 po). Poprawa czy przypadek?

**Scena [3D]:** Z przodu dwa rzędy klocków-sesji na osi wartości: niebieskie „przed", pomarańczowe „po", ze znacznikami średnich i klamrą różnicy. W głębi sceny rośnie histogram „różnic z tasowań"; każde tasowanie dokłada do niego jeden klocek.

**Kroki:**
1. Dane i miara. `różnica = średnia po − średnia przed`.
2. Sceptyk: „build nic nie zmienił; etykiety przed/po są bez znaczenia". Jeśli ma rację, każdy przydział etykiet do tych samych 80 wartości był równie możliwy. Po co: nazwać świat, z którym będziemy się porównywać (hipoteza zerowa, *null hypothesis*).
3. Jedno tasowanie ręcznie: kolory odpadają, mieszają się i wracają losowo, 40 i 40. Nowa różnica nie jest zerem — sam przypadek tworzy różnice.
4. *Predykcja:* zaznacz na osi zakres, w którym zmieści się większość różnic z tasowań.
5. 10 tasowań powoli, potem 1000 i 10 000 szybko. Histogram to „co potrafi sam przypadek".
6. Wstaw prawdziwy wynik na histogram. Policz tasowania co najmniej tak skrajne. `wartość p = (liczba tasowań co najmniej tak skrajnych + 1) / (liczba tasowań + 1)`.
7. Jedna strona czy dwie: „lepiej" kontra „inaczej".
8. Co znaczy wynik: „gdyby build nic nie zmieniał, taka lub większa różnica zdarzałaby się w X% przypadków". Czego nie znaczy: to nie jest szansa, że build działa (powrót do lekcji 2.7).
9. Sama wartość p nie mówi, *jak duża* jest zmiana: obok podajemy różnicę i jej przedział (zapowiedź 6.5 i 7.5).
10. Inna miara bez zmiany algorytmu: przełącz na medianę lub 95. percentyl — tasowanie działa tak samo.

**Piaskownica:** prawdziwy efekt, liczba sesji na grupę, rozrzut, kształt rozkładu (dzwon / długi ogon), miara, liczba tasowań. Tryb „100 eksperymentów": przy zerowym efekcie ok. 5 na 100 daje p < 0,05 (fałszywe alarmy); przy niezerowym widać, jak często test efekt wykrywa (moc).

**Pułapki — sedno dla porównań w czasie:**
- *Trend:* przełącznik „metryka i tak powoli się poprawiała". Zerowy efekt buildu, a test krzyczy „istotne". Tasowanie zakłada wymienialność (*exchangeability*): sesja „przed" mogłaby równie dobrze być sesją „po". Czas tę wymienialność łamie.
- *Dzień tygodnia:* „przed" to weekend, „po" to dni robocze.
- *Zmiana składu:* po wdrożeniu przybyło mocnego sprzętu.
- *Fałszywa liczebność:* 400 próbek z 8 sesji. Tasowanie próbek daje p bliskie zera; tasowanie sesji — nie. Zasada: tasuj to, co było naprawdę niezależne (sesje, użytkownicy, dni), nie pojedyncze próbki.
- Każda pułapka kończy się odnośnikiem do metody, która ją naprawia (część 11).

**Zadania:**
1. Kolejność: ułóż kroki testu permutacyjnego.
2. Liczbowe: 12 z 999 tasowań dało różnicę co najmniej tak skrajną — ile wynosi p? (13/1000)
3. Predykcja: cztery razy więcej sesji — jak zmieni się szerokość histogramu tasowań?
4. Manipulacja: najmniejszy efekt wykrywany w 80 na 100 eksperymentów przy 40 sesjach na grupę.
5. Znajdź błąd: „p = 0,03, czyli na 97% build poprawił wydajność".
6. Dobierz jednostkę tasowania: trzy scenariusze (próbki pozycji / sesje / dni).
7. Studium: wynik istotny, ale w danych widać trend — co sprawdzić, zanim ogłosisz sukces? (lista kontrolna z 11.4)

**Ściąga — kod:** Python (`scipy.stats.permutation_test` oraz wersja ręczna w numpy, w tym tasowanie po sesjach), BigQuery (agregacja do poziomu sesji w SQL, tasowanie w Pythonie; osobno wariant w czystym SQL z `GENERATE_ARRAY` i `RAND()` z uwagą o koszcie), C# (pętla z Fisherem–Yatesem i jawnym ziarnem).

### 4.5 Kryteria ukończenia pilota

- Cztery lekcje przechodzą się w obie strony bez błędów w konsoli; ten sam seed daje ten sam przebieg.
- Każda liczba we wzorach zgadza się z niezależnym przeliczeniem w testach (`vitest`), a test permutacyjny z `scipy` na tych samych danych.
- Każde zadanie ma odpowiedź, wyjaśnienie i trzy poziomy podpowiedzi.
- Spis treści pokazuje całe kompendium z rozdz. 5.
- `docs/FEEDBACK.md` z pytaniami do użytkownika: tempo, ilość tekstu, przydatność 3D w każdej scenie, trudność zadań, czego brakowało.

---

## 5. Pełny spis kompendium

Każda lekcja ma budowę z rozdz. 3.2 (pytanie → kroki → piaskownica → pułapki → zadania → ściąga z kodem w Pythonie, SQL i C#). Poniżej dla każdej: **co pokazuje scena** i **główne zadanie**. Oznaczenia: `R` rdzeń, `P` pogłębienie, `D` dodatek; `[3D]` scena przestrzenna.

### Część 0 — Start

- **0.1 Jak czytać to kompendium** `R` — Wzór słowny, żywe liczby, tłumacz symboli (Σ = „dodaj wszystkie", kreska nad literą = „średnia z", daszek = „oszacowanie", indeks = „numer kolejny"). Zadanie: przetłumacz trzy wzory z symboli na słowa.
- **0.2 Rodzaje danych** `R` — Kartoteka kolumn telemetrii: liczba ciągła, zliczenie, tak/nie, kategoria, kolejność, czas, pozycja 3D, kierunek. Zadanie: przypisz typ do dziesięciu kolumn; dla każdej dozwolone działania (czy wolno uśredniać?).
- **0.3 Co jest jednym wierszem** `R` — Ten sam ruch w Stacji jako próbki, zdarzenia, sesje, użytkownicy, dni. Liczba wierszy ≠ ilość informacji. Zadanie: dla pięciu pytań wskaż właściwą jednostkę.
- **0.4 Histogram** `R` — Klocki-pomiary spadają do koszyków. Suwak szerokości koszyka: za wąskie = szum, za szerokie = zatarty kształt. Zadanie (manipulacja): znajdź szerokość, przy której widać dwa garby.
- **0.5 Skala liniowa i logarytmiczna** `R` — Czasy sesji z długim ogonem; przełącznik skali. „Krok na osi = razy 10". Zadanie: odczytaj wartości z osi logarytmicznej.

### Część 1 — Statystyka opisowa

- **1.1 Średnia** `R` `[3D]` — Klocki na belce-wadze; średnia to punkt podparcia, w którym belka stoi poziomo. Przesunięcie jednego klocka daleko przechyla całość. Zadanie: gdzie przesunie się punkt po dołożeniu sesji 10× dłuższej?
- **1.2 Mediana i percentyle** `R` — Klocki ustawiają się w szeregu od najmniejszego; mediana to środkowy, p95 to ten, za którym stoi 5%. Zadanie: policz p90 dla 20 wartości; dlaczego p99 z 50 pomiarów jest bez sensu.
- **1.3 Średnia kontra mediana** `R` — Suwak długości ogona; obie miary rozjeżdżają się. Średnia ucinana i winsoryzowana. Zadanie (wybór): którą miarę zaraportować dla czasu ładowania i dlaczego.
- **1.4 Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD** `R` — Od każdego klocka do średniej rysuje się odcinek; odcinek staje się kwadratem; `wariancja = suma pól kwadratów / liczba`; odchylenie to bok kwadratu o średnim polu. Zadanie: policz ręcznie dla 5 wartości; który rozrzut przeżyje jedną wartość odstającą.
- **1.5 Dlaczego dzielimy przez n − 1** `P` — Eksperyment: 10 000 małych prób, wariancja liczona przez n i przez n − 1 kontra prawda. Zadanie (predykcja): w którą stronę myli się dzielenie przez n.
- **1.6 Wykres pudełkowy i wartości odstające** `R` — Pudełko rośnie z posortowanych klocków. Reguła 1,5 × IQR, wynik z, odporny wynik z (na medianie i MAD). Zadanie: usunąć czy zostawić — pięć przypadków (błąd pomiaru, bot, prawdziwy rekordzista…).
- **1.7 Kształt rozkładu** `P` — Skośność, „ciężkość ogona", wiele garbów jako mieszanka (dwa typy sprzętu). Zadanie: rozbij dwugarbny histogram czasów klatki na grupy.
- **1.8 Dystrybuanta empiryczna i wykres kwantyl–kwantyl** `P` — Schodki „jaki odsetek jest poniżej x"; QQ jako zestawienie posortowanych klocków dwóch zbiorów. Zadanie: odczytaj p95 ze schodków; rozpoznaj długi ogon na QQ.
- **1.9 Standaryzacja** `R` — Przesunięcie i rozciągnięcie osi: „ile odchyleń od średniej". Zadanie: porównaj nietypowość czasu klatki i czasu ładowania.
- **1.10 Dwie zmienne: rozrzut, kowariancja, korelacja** `R` `[3D]` — Punkty na płaszczyźnie; prostokąty od środka chmury (dodatnie i ujemne) sumują się w kowariancję; korelacja to to samo po standaryzacji. Obrót kamery pokazuje „górę" gęstości. Zadanie (predykcja): zgadnij korelację z chmury; czwórka Anscombe'a.
- **1.11 Korelacja rangowa (Spearman, Kendall)** `P` — Zamiana wartości na miejsca w szeregu; zależność krzywa, ale stale rosnąca. Zadanie: kiedy Pearson zaniża zależność.
- **1.12 Tabele krzyżowe, odsetki, wskaźniki** `R` — Tabela jako mozaika. Odsetek, stosunek, tempo (zdarzenia na godzinę). Zadanie: procent z wiersza czy z kolumny — cztery zdania do dopasowania.
- **1.13 Średnia ważona i średnia ze średnich** `R` — Średnia po próbkach, po sesjach i po użytkownikach dają trzy różne liczby; belka z klockami różnej masy. Zadanie: policz wszystkie trzy i powiedz, na jakie pytanie odpowiada każda.
- **1.14 Paradoks Simpsona** `R` `[3D]` — Dwie grupy sprzętu, w każdej poprawa, razem pogorszenie; obrót kamery rozdziela warstwy. Zadanie (manipulacja): wywołaj i zlikwiduj paradoks zmianą składu.
- **1.15 Opis danych przestrzennych** `R` `[3D]` — Środek ciężkości chmury pozycji, elipsoida rozrzutu, woksele, wygładzona gęstość (jądrowa, 1D → 2D → 3D). Zadanie: dobierz rozmiar woksela/szerokość wygładzania.
- **1.16 Opis danych w czasie** `R` — Linia, średnia krocząca, wygładzanie wykładnicze, rytm dobowy. Zadanie: dobierz okno, które usuwa rytm tygodniowy i nie zamazuje skoku.

### Część 2 — Prawdopodobieństwo

- **2.1 Prawdopodobieństwo jako częstość** `R` `[3D]` — **PILOT**, rozdz. 4.1.
- **2.2 Wszystkie możliwe wyniki** `R` — Wyniki jako klocki; zdarzenie = podzbiór; liczenie przez wypisanie. Zadanie: dwa losowe punkty startowe z sześciu — szansa, że oba w tej samej strefie.
- **2.3 Reguły: nie, lub, i** `R` — Pola na kwadracie jednostkowym; część wspólna liczona raz. Zadanie: szansa „błąd lub przycięcie" z trzech liczb.
- **2.4 Prawdopodobieństwo warunkowe i niezależność** `R` `[3D]` — **PILOT**, rozdz. 4.2.
- **2.5 Prawdopodobieństwo całkowite** `R` — Drzewo: gałęzie grup × szanse w grupach sumują się w szansę ogólną. Zadanie: ogólny odsetek awarii z odsetków dla trzech klas sprzętu; co się stanie po zmianie składu.
- **2.6 Co najmniej raz** `R` — Szansa, że rzadkie zdarzenie wystąpi choć raz w n próbach: `1 − (szansa braku)^n`. Zadanie: błąd 1 na 1000 sesji, 5000 sesji dziennie.
- **2.7 Wzór Bayesa** `R` `[3D]` — **PILOT**, rozdz. 4.3.
- **2.8 Liczenie możliwości** `P` — Ustawienia w kolejce, wybory bez kolejności, trójkąt Pascala jako drogi kulki. Tylko tyle, ile trzeba do rozkładu dwumianowego i testów permutacyjnych. Zadanie: na ile sposobów podzielić 8 sesji na 4 i 4.
- **2.9 Zmienna losowa i wartość oczekiwana** `R` `[3D]` — Belka-waga z klockami o masie równej szansie; wartość oczekiwana to punkt podparcia. Zadanie: oczekiwana liczba błędów na sesję z tabeli szans.
- **2.10 Wariancja zmiennej losowej; sumy** `P` — Średnie zawsze się dodają; rozrzuty dodają się tylko dla niezależnych. Zadanie (predykcja): rozrzut sumy dwóch zależnych składników.
- **2.11 Wielkości ciągłe: gęstość** `R` — Histogram z coraz węższymi koszykami zamienia się w krzywą; szansa to pole pod nią; szansa trafienia dokładnie w punkt wynosi zero. Zadanie: zaznacz obszar odpowiadający „między 10 a 20 ms".
- **2.12 Prawdopodobieństwo geometryczne** `R` `[3D]` — Losowy punkt w Stacji: `szansa trafienia w strefę = objętość strefy / objętość całości`. Szacowanie objętości rzucaniem punktów (Monte Carlo). Zadanie: ile punktów, żeby błąd był poniżej 1%.
- **2.13 Rozkład łączny, brzegowy, warunkowy** `R` `[3D]` — Góra z klocków nad płaszczyzną dwóch zmiennych; rzut na ścianę daje rozkład jednej zmiennej, przekrój nożem — warunkowy. Zadanie: rozpoznaj niezależność po przekrojach.
- **2.14 Prawo wielkich liczb — i jego granice** `P` — Średnia bieżąca dla rozkładu spokojnego i dla rozkładu z ciężkim ogonem, który nigdy się nie uspokaja. Zadanie: który wskaźnik telemetrii może się tak zachowywać.
- **2.15 Paradoksy** `P` — Urodziny (kolizje identyfikatorów i ziaren), Monty Hall, paradoks inspekcji (losowa chwila częściej trafia w długą sesję), Berkson (selekcja tworzy pozorną zależność). Każdy jako symulacja z predykcją na początku.
- **2.16 Błądzenie losowe i łańcuchy Markowa** `P` `[3D]` — Awatar przechodzi między strefami według tabeli szans przejścia; długofalowy udział czasu w strefach. Zadanie: przewidź, gdzie będzie tłok po zmianie jednego przejścia.

### Część 3 — Rozkłady

Każda karta: **mechanizm, który go wytwarza** (animowana „maszyna") → kształt i suwaki parametrów → średnia i rozrzut słownie → gdzie występuje w telemetrii → jak rozpoznać w danych → pokrewne rozkłady. Zadanie stałe: dopasuj rozkład do opisu sytuacji; ustaw suwaki tak, by krzywa pasowała do danych.

- **3.1 Zero-jedynkowy (Bernoulli)** `R` — jedno tak/nie: awaria w sesji.
- **3.2 Dwumianowy** `R` `[3D]` — deska Galtona: liczba sukcesów w n próbach; odsetek awarii w próbie.
- **3.3 Geometryczny i ujemny dwumianowy** `P` — ile prób do pierwszego / k-tego sukcesu; liczba wejść do pierwszego przycięcia.
- **3.4 Hipergeometryczny** `P` — losowanie bez zwracania z małej puli; różnica względem dwumianowego.
- **3.5 Poissona** `R` — zdarzenia padające losowo na oś czasu; liczba błędów na minutę. Związek z dwumianowym przy rzadkich zdarzeniach.
- **3.6 Proces Poissona w czasie i przestrzeni** `R` `[3D]` — punkty rozsiane całkiem losowo w objętości; jak wygląda prawdziwy przypadek (skupiska i dziury pojawiają się same). Zadanie: który z trzech rozkładów punktów jest naprawdę losowy.
- **3.7 Wielomianowy** `P` — wybór strefy startowej z sześciu.
- **3.8 Jednostajny** `R` — wyjście generatora losowego.
- **3.9 Normalny** `R` — suma wielu drobnych wpływów; reguła 68–95–99,7; kiedy *nie* zakładać (czasy, kwoty, liczniki).
- **3.10 Wykładniczy** `R` — czas do następnego zdarzenia; brak pamięci (demonstracja: czekanie nie skraca dalszego czekania).
- **3.11 Gamma i Erlang** `P` — czas do k-tego zdarzenia.
- **3.12 Logarytmiczno-normalny** `R` — iloczyn wielu wpływów; czasy sesji, czasy ładowania; po zlogarytmowaniu robi się dzwon.
- **3.13 Pareto i prawa potęgowe** `P` — „1% użytkowników generuje połowę ruchu"; średnia, która nie chce się ustabilizować.
- **3.14 Weibulla** `P` — czas do odejścia, gdy ryzyko rośnie albo maleje z czasem.
- **3.15 Beta** `P` — niepewność co do odsetka; aktualizacja po każdej obserwacji.
- **3.16 Rozkłady „testowe": t, chi-kwadrat, F** `P` — skąd się biorą: budowane na oczach z próbek normalnych (suma kwadratów, iloraz).
- **3.17 Mieszanki** `R` — dwa dzwony pod jednym histogramem; sprzęt słaby i mocny.
- **3.18 Normalny wielowymiarowy** `P` `[3D]` — chmura pozycji i jej elipsoida; korelacja jako pochylenie.
- **3.19 Mapa pokrewieństw** `R` — interaktywny graf: który rozkład przechodzi w który i przy jakim suwaku.
- **3.20 Przekształcenia** `P` — logarytm, pierwiastek, rangi: jak oswoić długi ogon i co wtedy znaczy średnia.

### Część 4 — Generatory liczb pseudolosowych

- **4.1 Losowość z maszyny, która nie umie losować** `R` — Stan → przepis → nowy stan → liczba. Ziarno: to samo ziarno, ten sam ciąg. Zadanie: przewidź trzecią liczbę prostego generatora.
- **4.2 Środek kwadratu (von Neumann)** `D` — Pierwsza historyczna próba; graf przejść pokazuje, jak ciąg wpada w krótką pętlę albo zero. Zadanie: znajdź ziarno, które zapętla się najszybciej.
- **4.3 Arytmetyka zegarowa** `R` — Reszta z dzielenia jako tarcza zegara: wskazówka przeskakuje i zawija się. Zadanie: policz pięć kroków „razy 5 plus 3 na zegarze 16".
- **4.4 Generator liniowy kongruencyjny (LCG)** `R` — `nowy stan = (mnożnik × stan + przyrost) modulo zakres`. Suwaki parametrów; okres jako długość pętli na zegarze; warunki pełnego okresu opisane słownie. Zadanie (manipulacja): dobierz parametry dające pełny okres dla zakresu 64.
- **4.5 Dlaczego LCG zawodzi: płaszczyzny** `R` `[3D]` — **Scena sztandarowa.** Trójki kolejnych liczb generatora RANDU jako punkty w sześcianie: z większości kątów chmura, przy obrocie wszystkie punkty układają się na 15 płaszczyznach. Porównanie z PCG. Zadanie: znajdź kąt, pod którym widać płaszczyzny; który z trzech generatorów jest wadliwy.
- **4.6 Słabe niskie bity** `P` — Ostatni bit LCG zmienia się na przemian 0, 1, 0, 1. Skutek: `liczba modulo 2` do rzutu monetą. Zadanie: wskaż błąd w kodzie losującym parzyste/nieparzyste.
- **4.7 Bity od zera** `R` — Rząd lampek; przesunięcie, obrót, XOR jako nakładanie masek. Wszystko, czego wymagają następne lekcje. Zadanie: wykonaj ręcznie XOR i przesunięcie na 8 lampkach.
- **4.8 Rejestr przesuwny i xorshift** `P` — Lampki mieszane przez przesunięcie i XOR; diagram lawiny: zmiana jednego bitu ziarna rozlewa się po całym stanie. Zadanie: ile kroków do pełnego wymieszania.
- **4.9 Rodzina xoshiro/xoroshiro** `D` — Większy stan, lepsze mieszanie; co znaczy „okres 2^128".
- **4.10 Mersenne Twister** `P` — Idea: 624 liczby stanu, „przekręcenie", wygładzanie wyjścia. Zalety (ogromny okres) i wady (ciężki stan, wolne rozgrzewanie po słabym ziarnie, przewidywalność po 624 wynikach).
- **4.11 PCG i SplitMix** `R` — LCG jako silnik + przetasowanie wyjścia zależne od stanu; dlaczego to naprawia płaszczyzny. To generator używany w samym kompendium. Zadanie: wskaż, który etap usuwa wadę niskich bitów.
- **4.12 Generatory licznikowe i losowość z funkcji skrótu** `R` — `losowa liczba = skrót(identyfikator, numer)`; brak stanu. Zastosowanie: stałe przypisanie użytkownika do próby (`skrót(id użytkownika) modulo 100 < 5`). Zadanie: dlaczego nie wolno użyć tego samego skrótu do dwóch niezależnych losowań.
- **4.13 Z bitów na liczbę z zakresu** `R` — Ułamek z przedziału 0–1; liczba całkowita z zakresu; **obciążenie modulo** (słupki nierównej wysokości, gdy zakres nie dzieli się równo) i naprawa przez odrzucanie. Zadanie: policz, o ile częściej wypada 0 przy losowaniu 0–2 z 8 możliwości.
- **4.14 Tasowanie** `R` — Fisher–Yates krok po kroku; tasowanie naiwne i macierz częstości pokazująca jego obciążenie; „sortuj po losowej liczbie". Zadanie: znajdź błąd w trzech implementacjach.
- **4.15 Losowanie bez zwracania i ze strumienia** `R` — Wybór k z n; próbkowanie zbiornikowe (*reservoir sampling*): każdy element strumienia ma tę samą szansę zostać. Zadanie (predykcja): szansa, że 1000. element trafi do zbiornika o pojemności 10.
- **4.16 Z jednostajnego na dowolny rozkład** `P` — Odwracanie dystrybuanty (rzut z osi pionowej na poziomą), Box–Muller, metoda odrzucania (punkty pod krzywą), metoda aliasów. Zadanie: wygeneruj czasy wykładnicze z liczb 0–1.
- **4.17 Losowe punkty i kierunki w 3D** `R` `[3D]` — Punkt w kuli, na sferze, w trójkącie, losowy kierunek. Błędna metoda (losowe kąty) zagęszcza punkty przy biegunach — widać po obrocie. Zadanie: rozpoznaj wadliwy generator kierunków po rozkładzie punktów.
- **4.18 Ciągi o niskiej rozbieżności i szum niebieski** `P` `[3D]` — Losowe, Haltona, Sobola, z drganiem w komórkach, dysk Poissona: pokrycie objętości i tempo zbiegania szacunku. Zadanie: który ciąg wybrać do rozmieszczenia sond w strefie.
- **4.19 Jak się bada generator** `R` — Test chi-kwadrat równomierności, test serii, test odstępów, korelacja kolejnych wyników, test płaszczyzn, odstępy urodzinowe; zestawy TestU01, PractRand, Dieharder. Zadanie: dopasuj wadę generatora do testu, który ją wykryje.
- **4.20 Losowość w praktyce** `R` — Kryptograficzna kontra zwykła; źródła prawdziwej entropii; ziarna w systemach równoległych (kolizje, zależne strumienie); czego używają `System.Random`, Unity, `numpy.random.Generator`, `RAND()` i `FARM_FINGERPRINT` w BigQuery. Zadanie: wybierz generator do pięciu zastosowań.

### Część 5 — Próbkowanie

- **5.1 Populacja, próba, operat** `R` — Cała Stacja kontra to, co trafiło do logów; lista, z której losujemy, może nie pokrywać populacji. Zadanie: nazwij populację i operat w pięciu sytuacjach.
- **5.2 Błąd losowy i obciążenie** `R` `[3D]` — Tarcza: rozrzut strzałów kontra przesunięcie całej grupy. Więcej danych zmniejsza rozrzut, nie przesunięcie. Zadanie (predykcja): co się stanie z błędem po 10× większej, ale obciążonej próbie.
- **5.3 Prosta próba losowa** `R` — Ze zwracaniem i bez; poprawka dla populacji skończonej (gdy losujemy sporą jej część). Zadanie: kiedy poprawka ma znaczenie.
- **5.4 Próbkowanie systematyczne** `R` — Co k-ty element; pułapka, gdy dane mają rytm zgodny z krokiem. Zadanie (manipulacja): dobierz krok, który trafia zawsze w szczyt rytmu.
- **5.5 Próbkowanie procentowe i przez skrót** `R` — Każdy rekord z szansą p (liczebność próby jest losowa) kontra stała liczba; przypisanie przez skrót identyfikatora. Zadanie: dlaczego 5% z 10 000 sesji to nie zawsze 500.
- **5.6 Na jakim poziomie losować** `R` — Zdarzenia, sesje czy użytkownicy: losowanie zdarzeń rozrywa sesje i niszczy lejki, trajektorie i liczniki „na użytkownika". Zadanie: wskaż, które metryki przeżyją każdy poziom losowania.
- **5.7 Próbkowanie warstwowe** `R` — Podział na klasy sprzętu, losowanie w każdej; przydział proporcjonalny i optymalny (więcej tam, gdzie większy rozrzut). Zadanie (manipulacja): rozdziel 200 sesji między warstwy tak, by błąd był najmniejszy.
- **5.8 Próbkowanie grupowe i wielostopniowe** `R` `[3D]` — Losujemy sesje, a z nich próbki pozycji. Próbki z jednej sesji są do siebie podobne, więc niosą mniej informacji. `efektywna liczebność = liczba próbek / efekt schematu`. Zadanie: 10 000 próbek z 20 sesji — ile to „naprawdę" obserwacji.
- **5.9 Nierówne szanse i wagi** `R` — `waga = 1 / szansa wylosowania`; szacowanie sumy i średniej z wagami (Horvitz–Thompson); efektywna liczebność przy nierównych wagach (Kish). Zadanie: odtwórz liczbę zdarzeń z próby 10% zwykłych i 100% rzadkich.
- **5.10 Próbkowanie rzadkich zdarzeń** `P` — Nadpróbkowanie błędów z korektą wagami; reguła trzech (zero zdarzeń w n próbach ⇒ szansa najpewniej poniżej 3/n). Zadanie: 0 awarii w 400 sesjach — co wolno powiedzieć.
- **5.11 Próbkowanie adaptacyjne** `P` — Zmienna częstość przy dużym ruchu, limity, decyzja na początku lub końcu śladu; jak zapisywać szansę wylosowania przy rekordzie, żeby dało się to odwrócić. Zadanie: napraw wykres, który „spadł", bo zmieniono częstość próbkowania.
- **5.12 Obciążenia doboru** `R` — Przeżywalność, samodobór, utrata logów przy awarii, obcięcie, cenzurowanie, paradoks inspekcji, próba wygodna. Każde jako przełącznik w generatorze świata, pokazujący prawdę obok obrazu z próby. Zadanie: dopasuj sześć opisów sytuacji do nazw obciążeń.
- **5.13 Próbkowanie w czasie: częstość i aliasing** `R` `[3D]` — Sygnał okresowy próbkowany za rzadko udaje wolniejszy (koło, które kręci się wstecz). Reguła: próbkuj ponad dwa razy częściej niż najszybsza zmiana, którą chcesz zobaczyć. Zadanie (manipulacja): znajdź najrzadsze próbkowanie, które zachowuje kształt.
- **5.14 Trajektoria z próbek** `R` `[3D]` — Rzadkie próbkowanie ścina zakręty: zaniżona długość drogi, przejścia przez ściany, zgubione krótkie wizyty w strefie. Interpolacja i jej granice. Zadanie (predykcja): o ile skróci się zmierzona droga przy 4× rzadszym zapisie.
- **5.15 Co klatkę czy co czas** `R` — Zapis co klatkę daje szybkim maszynom więcej próbek, a w wolnych miejscach mniej — obciążenie ukryte w samym schemacie. Średnia ważona czasem kontra średnia po próbkach. Zadanie: policz czas spędzony w strefie obiema metodami.
- **5.16 Próbkowanie okresowe a zdarzeniowe** `P` — Stały krok, „przy zmianie", z progiem ruchu; drżenie zegara; nierówne odstępy. Zadanie: dobierz schemat do pozycji, FPS i interakcji.
- **5.17 Próbkowanie w przestrzeni 3D** `R` `[3D]` — Siatka, losowe, warstwowe z drganiem, dysk Poissona, quasi-losowe; próbkowanie po objętości, po powierzchni i wzdłuż trajektorii dają różne obrazy. Zadanie: rozmieść 50 sond w strefie o nierównej zmienności.
- **5.18 Rozmiar woksela i problem zmiennej jednostki** `R` `[3D]` — Mały woksel = szum, duży = zatarte szczegóły; przesunięcie siatki zmienia mapę. Efekt brzegu. Zadanie (manipulacja): znajdź rozmiar, przy którym „gorący punkt" znika, i zdecyduj, czy był prawdziwy.
- **5.19 Autokorelacja przestrzenna a liczebność** `P` `[3D]` — Sąsiednie punkty mówią prawie to samo; ile jest niezależnych informacji w gęstej chmurze. Zadanie: porównaj 1000 punktów skupionych i 100 rozproszonych.
- **5.20 Ile próbek potrzeba** `R` — `błąd standardowy maleje jak 1 / pierwiastek z liczebności`: cztery razy więcej danych, dwa razy mniejszy błąd. Kalkulator dla średniej, odsetka, percentyla (p99 wymaga wielokrotnie więcej), rzadkiego zdarzenia, wykrycia różnicy. Zadanie: jaka częstość próbkowania sesji wystarczy, żeby zmierzyć odsetek awarii z dokładnością ±0,5 punktu.
- **5.21 Podpróbka z dużej bazy** `R` — Losowe wiersze, losowe bloki (`TABLESAMPLE` to próbkowanie grupowe), `ORDER BY RAND()`, skrót modulo. Co przeżywa (średnie, odsetki), a co nie (maksima, liczba unikalnych, rzadkie kategorie, skrajne percentyle, złączenia dwóch osobno próbkowanych tabel). Zadanie: wskaż błędne zapytania wśród pięciu.
- **5.22 Skalowanie z próby do całości** `R` — `szacunek liczby = liczba w próbie / szansa wylosowania` i jego niepewność; szkice przybliżone (HyperLogLog, t-digest) w dwóch zdaniach. Zadanie: przedział dla liczby błędów w całej bazie na podstawie próby 2%.
- **5.23 Czy próba jest reprezentatywna** `R` — Porównanie składu próby z całością (chi-kwadrat zgodności, Kołmogorow–Smirnow), niezgodność proporcji próby (*sample ratio mismatch*), stała kontrola samplera. Zadanie: wykryj popsuty sampler na trzech wykresach.
- **5.24 Monte Carlo** `P` `[3D]` — Szacowanie objętości, pola widzenia, czasu przejścia przez losowanie; zmniejszanie rozrzutu (warstwy, pary przeciwstawne, losowanie ważone). Zadanie: ile razy mniej próbek potrzeba po warstwowaniu.

### Część 6 — Od próby do wniosku: estymacja

- **6.1 Rozkład wyników z prób** `R` `[3D]` — Maszyna: wylosuj próbę → policz średnią → odłóż klocek na histogramie w głębi sceny. Powtórz tysiące razy. To jest obiekt, na którym stoi całe wnioskowanie. Zadanie (predykcja): kształt i szerokość histogramu średnich.
- **6.2 Błąd standardowy** `R` — Szerokość histogramu z 6.1. `błąd standardowy średniej = odchylenie standardowe / pierwiastek z liczebności`; dla odsetka osobny wzór słowny. Zadanie: policz i porównaj z symulacją.
- **6.3 Centralne twierdzenie graniczne** `R` — Średnie z dowolnego rozkładu układają się w dzwon — suwak liczebności; kiedy to trwa długo (długie ogony) i kiedy nie zachodzi (bardzo ciężkie ogony, dane zależne). Zadanie: przy jakiej liczebności średnia czasów sesji zaczyna wyglądać jak dzwon.
- **6.4 Dobry estymator** `P` `[3D]` — Tarcza: obciążenie, rozrzut, błąd łączny; zgodność (zbieganie przy rosnącej próbie). Zadanie: wybierz estymator z trzech tarcz.
- **6.5 Przedział ufności — co znaczy** `R` — 100 prób, 100 przedziałów, około 95 łapie prawdę; pojedynczy przedział albo łapie, albo nie. Zadanie (znajdź błąd): cztery popularne błędne odczytania.
- **6.6 Przedziały: średnia, odsetek, różnica, tempo** `R` — Średnia (z rozkładem t), odsetek (Wilson zamiast naiwnego, który zawodzi przy rzadkich zdarzeniach), różnica dwóch grup, tempo zdarzeń. Zadanie: przedział dla 3 awarii na 200 sesji dwiema metodami.
- **6.7 Przedziały dla mediany i percentyli** `R` — Z pozycji w szeregu; dlaczego p99 ma szeroki przedział. Zadanie: przedział dla p95 czasu klatki.
- **6.8 Bootstrap** `R` `[3D]` — Losuj z własnej próby ze zwracaniem → policz → odłóż klocek → powtórz; przedział z percentyli. Algorytm identyczny dla każdej miary. Zadanie (kolejność): ułóż kroki; policz przedział dla mediany.
- **6.9 Bootstrap dla danych zależnych** `R` — Po sesjach/użytkownikach (grupowy) i po blokach czasu (blokowy); bootstrap po próbkach zaniża niepewność. Kiedy bootstrap zawodzi (maksimum, bardzo mała próba). Zadanie: wybierz jednostkę losowania w trzech scenariuszach.
- **6.10 Największa wiarygodność** `P` `[3D]` — Suwak parametru przesuwa krzywą nad danymi; „jak dobrze ta krzywa tłumaczy dane" jako wysokość; dla dwóch parametrów — wzgórze do obejścia. Zadanie (manipulacja): znajdź szczyt ręcznie.
- **6.11 Metoda momentów** `D` — Dopasowanie przez zrównanie średniej i rozrzutu.
- **6.12 Podejście bayesowskie w pigułce** `P` — Przekonanie wstępne → dane → przekonanie zaktualizowane, klocek po klocku (odsetek awarii). Przedział wiarygodności kontra ufności. Zadanie: jak zmieni się wynik przy mocnym i słabym przekonaniu wstępnym.
- **6.13 Niepewność ilorazu** `P` — Zdarzenia na sesję, czas na użytkownika: licznik i mianownik są oba losowe; bootstrap po użytkownikach i metoda delta opisana słownie. Zadanie: dlaczego nie wolno traktować zdarzeń jako niezależnych.
- **6.14 Przedział ufności, predykcji i tolerancji** `P` — Gdzie leży średnia / następna obserwacja / 95% populacji. Zadanie: który przedział podać w wymaganiu „czas klatki poniżej X".

### Część 7 — Logika testowania hipotez

- **7.1 Test permutacyjny przed/po** `R` `[3D]` — **PILOT**, rozdz. 4.4.
- **7.2 Wartość p — czym jest, a czym nie** `R` — Dwanaście zdań do oceny prawda/fałsz, każde z symulacją pokazującą, dlaczego. Rozkład wartości p, gdy efektu nie ma (płaski) i gdy jest (stłoczony przy zerze).
- **7.3 Dwa rodzaje błędów i moc** `R` — Dwa dzwony (świat bez efektu i z efektem) i próg; suwaki efektu, liczebności, progu przesuwają cztery pola. Zadanie (manipulacja): uzyskaj moc 80% przy 5% fałszywych alarmów.
- **7.4 Jednostronnie czy dwustronnie** `R` — Jeden ogon kontra dwa; decyzja przed spojrzeniem w dane. Zadanie: wybierz wariant dla czterech pytań.
- **7.5 Wielkość efektu** `R` — Różnica w jednostkach, różnica standaryzowana (d Cohena), „szansa, że losowy z B przewyższa losowego z A", iloraz szans, ryzyko względne. Przy ogromnej próbie istotne staje się wszystko. Zadanie: istotne statystycznie, ale czy warte uwagi — pięć wyników.
- **7.6 Test i przedział to to samo** `R` — Przedział dla różnicy nie zawiera zera ⇔ test odrzuca. Zadanie: odczytaj wynik testu z przedziału.
- **7.7 Planowanie: moc, liczebność, najmniejszy wykrywalny efekt** `R` — Kalkulator z symulacją w tle. Zadanie: ile sesji przed i po, żeby wykryć 2% zmianę czasu klatki.
- **7.8 Wiele porównań naraz** `R` `[3D]` — 60 stref testowanych jednocześnie przy zerowym efekcie: kilka „świeci". Poprawki Bonferroniego, Holma, Benjaminiego–Hochberga (kontrola odsetka fałszywych odkryć). Zadanie: zastosuj trzy poprawki do listy 10 wartości p.
- **7.9 Ogród rozwidlających się ścieżek** `R` — Ta sama baza, różne miary, filtry i okna: zawsze da się coś „znaleźć". Zadanie: policz, ile analiz kryje się w jednym niewinnym raporcie.
- **7.10 Podglądanie wyników** `R` — Sprawdzanie testu codziennie i zatrzymanie przy pierwszym p < 0,05 podnosi fałszywe alarmy z 5% do ponad 20%. Testy sekwencyjne jako lekarstwo (idea). Zadanie (predykcja): odsetek fałszywych alarmów po 20 podejrzeniach.
- **7.11 Założenia i ich sprawdzanie** `R` — Niezależność (najważniejsza i najczęściej łamana w telemetrii), kształt rozkładu, równość rozrzutów; co się dzieje z fałszywymi alarmami, gdy każde jest złamane. Zadanie: uszereguj założenia według szkodliwości złamania.
- **7.12 Testy równoważności i „nie gorzej niż"** `R` — Brak istotnej różnicy to nie dowód braku różnicy. Dwa testy jednostronne z marginesem (TOST): „czy na pewno nie pogorszyliśmy FPS o więcej niż 1%". Zadanie: ustal margines i odczytaj wynik.
- **7.13 Alternatywy bayesowskie** `D` — Szansa, że B jest lepsze od A; czynnik Bayesa.
- **7.14 Drzewo wyboru testu** `R` — Interaktywne: typ danych → liczba grup → pary czy niezależne → kształt → jednostka. Kończy się kartą testu z części 8. Zadanie: dwanaście scenariuszy do przejścia.

### Część 8 — Katalog testów

Każdy test to karta-lekcja o stałej budowie: **pytanie, na które odpowiada → dane wejściowe → miara testowa słownie → świat „bez efektu" → algorytm krok po kroku → założenia → pułapki → wielkość efektu do podania obok → odpowiednik symulacyjny (permutacja/bootstrap) na tych samych danych → kod.** Zadania stałe: (1) policz miarę ręcznie na małym zbiorze, (2) znajdź błąd w zastosowaniu, (3) manipulacja: złam założenie i zobacz skutek.

**A. Jedna próba kontra wartość odniesienia**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| z (znany rozrzut) `P` | Czy średnia różni się od normy? | Dzwon średnich z zaznaczonym wynikiem; test „szkolny", wstęp do t |
| t dla jednej próby `R` | To samo, rozrzut szacowany z próby | Dzwon o grubszych ogonach przy małej próbie |
| Znaków `P` | Czy mediana różni się od normy? | Klocki powyżej/poniżej linii jako rzuty monetą |
| Wilcoxona (rangowanych znaków) `P` | Jw., z uwzględnieniem wielkości odchyleń | Odchylenia zamienione na miejsca w szeregu |
| Dwumianowy dokładny `R` | Czy odsetek różni się od zakładanego? | Słupki rozkładu dwumianowego, zaznaczone ogony |
| z dla odsetka `P` | Jw. dla dużych prób | Przybliżenie dzwonem i gdzie się psuje |
| Tempa Poissona `P` | Czy liczba zdarzeń na godzinę odbiega od normy? | Słupki Poissona |
| Chi-kwadrat dla wariancji `D` | Czy rozrzut odbiega od normy? | Rozkład sumy kwadratów |

**B. Dwie niezależne grupy (w tym „przed" i „po" na różnych sesjach)**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Permutacyjny `R` | Dowolna miara: czy różnica jest większa niż z tasowania? | Pilot 4.4 |
| Bootstrapowy `R` | Przedział dla różnicy dowolnej miary | Dwa bootstrapy, histogram różnic |
| t Welcha `R` | Czy średnie się różnią (rozrzuty mogą być różne)? | `różnica średnich / błąd standardowy różnicy` jako „sygnał przez szum" |
| t Studenta `P` | Jw. przy równych rozrzutach | Dlaczego domyślnie lepiej Welch |
| Manna–Whitneya `R` | Czy wartości z jednej grupy są zwykle większe? | Wszystkie pary „jeden z A, jeden z B": odsetek wygranych; to nie jest test median |
| Brunnera–Munzela `D` | Jw. przy różnych kształtach | Poprawiona wersja powyższego |
| Mediany Mooda `D` | Czy mediany się różnią? | Tabela powyżej/poniżej wspólnej mediany |
| Kołmogorowa–Smirnowa (2 próby) `R` | Czy całe rozkłady się różnią? | Największy pionowy odstęp między schodkami |
| Dla percentyli `R` | Czy p95/p99 się różni? | Bootstrap różnicy percentyli; regresja kwantylowa jako alternatywa |
| Dwóch odsetków `R` | Czy odsetek awarii się zmienił? | Dwa słupki z przedziałami |
| Chi-kwadrat 2×2 `R` | Jw. jako tabela | `suma (zaobserwowane − oczekiwane)² / oczekiwane` na klockach |
| Fishera dokładny `R` | Jw. dla małych liczb | Wszystkie możliwe tabele o tych samych sumach |
| Ilorazu temp Poissona `P` | Czy tempo błędów się zmieniło przy różnym czasie obserwacji? | Zdarzenia na osiach czasu różnej długości |
| F / Levene'a / Browna–Forsythe'a `P` | Czy rozrzuty się różnią? | Stabilność czasu klatki jako osobna metryka |

**C. Pary: te same jednostki przed i po**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| t dla par `R` | Czy średnia zmiana na jednostkę różni się od zera? | Nitki łączące „przed" i „po" tego samego użytkownika/strefy; test na różnicach |
| Wilcoxona dla par `R` | Jw., odporny | Rangi różnic |
| Znaków `P` | Ilu się poprawiło, ilu pogorszyło? | Rzuty monetą |
| Permutacyjny dla par `R` | Jw. dla dowolnej miary | Losowe odwracanie znaku różnic |
| McNemara `P` | Tak/nie przed i po | Liczą się tylko ci, którzy zmienili stan |

Lekcja wprowadzająca **8.C0 „Pary kontra grupy"** `R`: te same dane analizowane oboma sposobami — pary usuwają zmienność między jednostkami i potrafią wykryć efekt niewidoczny dla testu grup.

**D. Więcej niż dwie grupy**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Analiza wariancji jednoczynnikowa `R` | Czy któraś grupa odstaje? | `[3D]` Rozrzut całkowity rozcięty na „między grupami" i „wewnątrz grup" |
| Analiza wariancji Welcha `P` | Jw., różne rozrzuty | |
| Kruskala–Wallisa `R` | Jw. na rangach | |
| Porównania po fakcie: Tukey, Dunn, Games–Howell `R` | Które pary się różnią? | Macierz par z poprawką na wielokrotność |
| Dwuczynnikowa i interakcje `P` | Czy efekt buildu zależy od sprzętu? | `[3D]` Powierzchnia średnich; nierównoległe linie = interakcja |
| Z powtarzanymi pomiarami / Friedmana `P` | Te same jednostki w wielu warunkach | Nitki przez wiele punktów |
| Q Cochrana `D` | Tak/nie w wielu warunkach | |
| Chi-kwadrat niezależności (tabela dowolna) `R` | Czy dwie cechy kategoryczne są powiązane? | Tabela oczekiwana „gdyby nie było związku" obok zaobserwowanej; V Craméra jako siła |
| Trendu Cochrana–Armitage'a `D` | Czy odsetek rośnie z poziomem? | |

**E. Zgodność z rozkładem**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Chi-kwadrat zgodności `R` | Czy liczebności w kategoriach pasują do oczekiwanych? | Słupki zaobserwowane kontra oczekiwane; użycie: reprezentatywność próby, równomierność generatora |
| Kołmogorowa–Smirnowa (1 próba) `R` | Czy dane pochodzą z danego rozkładu? | Schodki kontra krzywa |
| Andersona–Darlinga `P` | Jw., czuły na ogony | |
| Shapiro–Wilka, Lillieforsa `P` | Czy dane są „normalne"? | QQ; uwaga: przy dużej próbie odrzuca zawsze — ważniejsze, *jak bardzo* odbiegają |

**F. Zależność**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Korelacji Pearsona `R` | Czy zależność liniowa jest różna od zera? | Tasowanie jednej kolumny niszczy związek |
| Spearmana, Kendalla `R` | Jw. dla zależności rosnącej | |
| Permutacyjny zależności `R` | Dowolna miara związku | |
| Punktowo-dwuseryjna `D` | Liczba kontra tak/nie | Równoważna testowi t |
| Mantela `D` | Czy bliskość w przestrzeni wiąże się z podobieństwem wartości? | Dwie macierze odległości |

**G. Kolejność, czas, losowość ciągu**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Serii (Walda–Wolfowitza) `R` | Czy kolejność wygląda na losową? | Liczba „ciągów" tego samego znaku |
| Autokorelacji, Ljunga–Boxa `R` | Czy sąsiednie pomiary są powiązane? | Szereg przesunięty względem siebie |
| Durbina–Watsona `P` | Jw. dla reszt regresji | |
| Manna–Kendalla `R` | Czy jest trend? | Pary „późniejszy większy od wcześniejszego" |
| Stacjonarności (ADF, KPSS) `D` | Czy szereg ma stały poziom? | Idea i odczyt wyniku |
| Punktu zmiany: CUSUM, Pettitta `R` | Czy i kiedy poziom się zmienił? | Skumulowane odchylenia od średniej tworzą „daszek" w miejscu zmiany |
| Chowa `P` | Czy zależność zmieniła się w znanej dacie? | Dwie linie kontra jedna |

**H. Przestrzeń 3D i kierunki**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Zliczeń w komórkach `R` | Czy punkty są rozsiane czysto losowo? | `[3D]` Woksele: rozkład liczebności kontra Poisson |
| Najbliższego sąsiada (Clarka–Evansa) `R` | Skupione, losowe czy równomierne? | `[3D]` Odcinki do najbliższego sąsiada |
| Funkcja K Ripleya z kopertą Monte Carlo `P` | W jakiej skali występuje skupianie? | `[3D]` Kule rosnące wokół punktów; pas z symulacji |
| I Morana `R` | Czy wartości sąsiadów są podobne? | `[3D]` Wartość strefy kontra średnia sąsiadów |
| Getisa–Orda `P` | Gdzie są istotne gorące/zimne miejsca? | `[3D]` Mapa po poprawce na wielokrotność |
| Porównanie dwóch map gęstości `R` | Czy rozkład ruchu się zmienił? | `[3D]` Tasowanie *sesji* między „przed" i „po"; poprawka skupiskowa |
| Dwie próby wielowymiarowe: Hotellinga, odległość energetyczna `P` | Czy chmury pozycji się różnią? | `[3D]` Dwie elipsoidy; wersja permutacyjna |
| Rayleigha (kierunki) `P` | Czy kierunki patrzenia/ruchu mają wyróżniony zwrot? | `[3D]` Strzałki na sferze i ich wypadkowa |

**I. Czas do zdarzenia**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Krzywa Kaplana–Meiera `R` | Jaki odsetek „przetrwał" do chwili t, gdy część obserwacji jest urwana? | Schodki z jednostkami cenzurowanymi |
| Log-rank `R` | Czy dwie krzywe przetrwania się różnią? | Oczekiwane kontra zaobserwowane odejścia w każdym momencie |
| Model Coxa `D` | Wpływ cech na ryzyko odejścia | Idea i odczyt |

**J. Wartości odstające**

| Test | Pytanie | Kluczowy obraz |
|---|---|---|
| Grubbsa `D` | Czy skrajna wartość jest odstająca? | Wymaga normalności — w telemetrii zwykle lepsze reguły odporne z 1.6 |

### Część 9 — Zależności i modele

- **9.1 Regresja liniowa** `R` `[3D]` — Linia przez chmurę; od każdego punktu kwadrat błędu; suwaki nachylenia i przesunięcia. Obrót sceny pokazuje „miskę błędu": każde ustawienie linii to punkt na powierzchni, najlepsza linia leży na dnie. Zadanie (manipulacja): znajdź dno ręcznie.
- **9.2 Reszty i R²** `R` — Co model wyjaśnił, a co zostało. Zadanie: rozpoznaj zły model po wykresie reszt.
- **9.3 Niepewność w regresji** `R` — Wiązka linii z bootstrapu; przedział dla nachylenia i dla przewidywania. Zadanie: czy nachylenie różni się od zera.
- **9.4 Regresja wieloraka** `R` `[3D]` — Płaszczyzna przez chmurę w 3D; „wpływ jednej zmiennej przy ustalonych pozostałych"; zmienna zakłócająca odwraca znak. Zadanie: przewidź zmianę współczynnika po dodaniu klasy sprzętu.
- **9.5 Diagnostyka** `P` — Nierówny rozrzut, punkty wpływowe, współliniowość, zbiory o identycznych statystykach i różnych kształtach. Zadanie: usuń jeden punkt, który zmienia wniosek.
- **9.6 Zmienne kategoryczne i interakcje** `P` — Osobne linie dla grup; nierównoległość.
- **9.7 Regresja do średniej** `R` — Skrajne wyniki w pierwszym pomiarze są w drugim bliżej środka bez żadnej interwencji. Symulacja: „naprawiamy" dziesięć najgorszych stref i nic nie robimy — poprawiają się same. Zadanie (predykcja): wynik najgorszej strefy w kolejnym tygodniu.
- **9.8 Regresja logistyczna** `P` — Tak/nie jako krzywa S; iloraz szans. Zadanie: szansa powrotu w zależności od czasu pierwszej sesji.
- **9.9 Regresja Poissona i uogólnione modele liniowe** `P` — Zliczenia z czasem ekspozycji.
- **9.10 Regresja kwantylowa** `P` — Model dla p95 zamiast średniej.
- **9.11 Modele wielopoziomowe** `P` — Powtarzane pomiary na użytkownika: każdy ma własny poziom; błędy standardowe uwzględniające grupy. Zadanie: porównaj przedział naiwny i grupowy.
- **9.12 Wygładzanie** `D` — Lokalna regresja, krzywe sklejane.
- **9.13 Przeuczenie i walidacja krzyżowa** `P` — Wielomian coraz wyższego stopnia: błąd na danych uczących spada, na nowych rośnie. Zadanie: wybierz stopień.

### Część 10 — Szeregi czasowe

- **10.1 Składniki szeregu** `R` `[3D]` — Trend, rytm dobowy i tygodniowy, szum jako warstwy rozkładane w głąb sceny i składane z powrotem. Zadanie: rozłóż szereg liczby sesji.
- **10.2 Autokorelacja** `R` — Szereg przesuwany względem samego siebie; `efektywna liczba obserwacji` dużo mniejsza od liczby punktów. Zadanie: ile „naprawdę" obserwacji jest w 1440 pomiarach minutowych.
- **10.3 Wygładzanie i opóźnienie** `R` — Średnia krocząca i wykładnicza: im gładziej, tym później widać zmianę. Zadanie (manipulacja): kompromis między szumem a opóźnieniem.
- **10.4 Stacjonarność i różnicowanie** `P` — Dwa błądzenia losowe „korelują" bez żadnego związku; zamiana poziomów na zmiany. Zadanie: znajdź pozorną korelację i ją usuń.
- **10.5 Prognoza jako „co by było, gdyby nic się nie zmieniło"** `R` — Prognoza naiwna sezonowa, wygładzanie wykładnicze, ARIMA (idea); pas niepewności rosnący w czasie. Zadanie: czy obserwacja po zmianie wychodzi poza pas.
- **10.6 Wykrywanie anomalii** `R` — Karty kontrolne, CUSUM, progi sezonowe, odporny wynik z; rachunek fałszywych alarmów z lekcji 2.7. Zadanie: ustaw próg dający nie więcej niż jeden fałszywy alarm tygodniowo.
- **10.7 Wykrywanie punktu zmiany** `R` — Kiedy poziom się przesunął, z niepewnością co do daty. Zadanie: wskaż datę zmiany, zanim pokaże ją algorytm.
- **10.8 Higiena okien czasowych** `R` — Pełne tygodnie, niepełne dni, dane docierające z opóźnieniem, strefy czasowe, święta. Zadanie (znajdź błąd): porównanie, w którym „po" obejmuje niepełny dzień.

### Część 11 — Przed i po: wnioskowanie przyczynowe

- **11.1 Pięć wyjaśnień zależności** `R` — Przyczyna, odwrócona przyczyna, wspólna przyczyna, selekcja, przypadek. Każde jako mały świat generujący te same dane. Zadanie: dopasuj wykres do mechanizmu — i zobacz, że się nie da bez dodatkowej wiedzy.
- **11.2 Świat, którego nie widać** `R` `[3D]` — Dwie równoległe linie czasu: z wdrożeniem i bez. Efekt to różnica między nimi; obserwujemy tylko jedną. Każda metoda z tej części to inny sposób odtworzenia tej drugiej. Zadanie: wskaż, co w danym badaniu udaje świat bez zmiany.
- **11.3 Dlaczego losowanie działa** `R` — Losowy przydział wyrównuje wszystko, także to, czego nie mierzymy; w przed/po przydziału dokonał kalendarz. Zadanie: co musiałoby być prawdą, by kalendarz był „jak losowanie".
- **11.4 Lista zagrożeń porównania przed/po** `R` — Jedenaście przełączników w generatorze świata, każdy wytwarza pozorny efekt przy zerowym prawdziwym: trend, sezonowość, inne zdarzenie w tym samym czasie, regresja do średniej, zmiana składu (sprzęt, nowi użytkownicy), zmiana pomiaru lub próbkowania, efekt nowości, uczenie się użytkowników, moment wdrożenia wybrany po złym okresie, niepełne przyjęcie wersji, przeżywalność. Zadanie (studium): w raporcie wskaż, które zagrożenia są możliwe, i dla każdego podaj sprawdzian.
- **11.5 Diagramy przyczynowe** `R` `[3D]` — Strzałki między zmiennymi; zmienna zakłócająca (kontrolować), pośrednik (zależy od pytania), zderzak (nie kontrolować — kontrola tworzy fałszywy związek). Symulacja pokazuje skutek każdej decyzji. Zadanie: dla trzech diagramów wybierz zmienne do kontroli.
- **11.6 Naiwny test przed/po i jego fałszywe alarmy** `R` — Test „A/A w czasie": te same dane bez żadnej zmiany, dzielone w losowych datach, dają „istotny" wynik w 30–50% przypadków zamiast 5%. Zadanie (predykcja): odsetek fałszywych alarmów.
- **11.7 Przerwany szereg czasowy** `R` — Linia dopasowana do okresu „przed" przedłużona w „po" jako świat bez zmiany; efekt = skok poziomu i zmiana nachylenia; poprawka na autokorelację i rytm tygodniowy. Zadanie: oszacuj skok z przedziałem; test z fałszywą datą.
- **11.8 Różnica w różnicach** `R` `[3D]` — Grupa, która zmiany nie dostała (inna strefa, platforma, region), pokazuje, co działo się „i tak". `efekt = (zmiana w grupie ze zmianą) − (zmiana w grupie bez zmiany)`. Założenie równoległych trendów i jak je obejrzeć. Zadanie: policz efekt z czterech liczb; oceń równoległość.
- **11.9 Syntetyczna grupa kontrolna** `P` — „Sobowtór" metryki zbudowany jako mieszanka innych szeregów dopasowana w okresie „przed"; podejście CausalImpact. Zadanie (manipulacja): dobierz wagi sobowtóra.
- **11.10 Nieciągłość w czasie** `P` — Porównanie tuż przed i tuż po progu; dlaczego wąskie okno ogranicza wpływ trendu, a co nadal mu zagraża.
- **11.11 Wyrównywanie składu** `R` — Standaryzacja (przeliczenie „po" na skład sprzętu z „przed"), warstwowanie, dopasowywanie par, ważenie odwrotnością szansy przynależności. Zadanie: policz efekt po wyrównaniu składu i porównaj z surowym.
- **11.12 Rozkład zmiany metryki** `R` — Ile zmiany to „inny skład", a ile „zmiana wewnątrz grup" — wodospad z dwóch składników. Zadanie: rozłóż spadek średniego FPS.
- **11.13 Pary i korekta pomiarem sprzed zmiany** `R` — Ci sami użytkownicy lub te same strefy przed i po; wykorzystanie wartości „przed" do zmniejszenia szumu (CUPED). Zadanie: o ile zawęził się przedział.
- **11.14 Sprawdziany wiarygodności** `R` — Fałszywa data zmiany, metryka, która nie powinna drgnąć, grupa, której zmiana nie dotyczy, analiza wrażliwości na długość okna, zależność dawka–efekt przy stopniowym wdrożeniu. Zadanie: zaplanuj trzy sprawdziany dla danego wniosku.
- **11.15 Jak wdrażać, żeby dało się wnioskować** `R` — Wdrożenie stopniowe i schodkowe, grupa wstrzymana, przełączanie na zmianę, testy A/A, okna pełnych tygodni, metryki ustalone z góry. Zadanie: zaprojektuj wdrożenie dla zmiany w jednej strefie.
- **11.16 Zmienne instrumentalne i eksperymenty naturalne** `D` — Idea na jednym przykładzie.
- **11.17 Jak pisać wniosek** `R` — Skala pewności: „zgodne z", „sugeruje", „wykazano"; kryteria Bradforda Hilla; łączenie kilku słabych dowodów. Zadanie: przepisz trzy zbyt mocne zdania z raportu.

### Część 12 — Telemetria przestrzeni 3D

- **12.1 Pseudoreplikacja** `R` `[3D]` — Milion próbek pozycji od 200 użytkowników to 200 obserwacji. Symulacja fałszywych alarmów przy liczeniu po próbkach. Zadanie: wskaż jednostkę w pięciu analizach.
- **12.2 Mapy gęstości** `R` `[3D]` — Woksele i wygładzanie; normalizacja przez liczbę sesji i czas ekspozycji (`zdarzenia w strefie / czas spędzony w strefie`); dominacja jednej długiej sesji. Zadanie: napraw mapę zdominowaną przez jednego użytkownika.
- **12.3 Niepewność mapy** `R` `[3D]` — Bootstrap po sesjach: druga mapa pokazująca, gdzie obraz jest pewny, a gdzie to szum. Zadanie: które z pięciu „gorących miejsc" są wiarygodne.
- **12.4 Porównanie map przed/po** `R` `[3D]` — Różnica i iloraz; test permutacyjny po sesjach; tysiące wokseli naraz i poprawka skupiskowa. Zadanie: odróżnij prawdziwe przesunięcie ruchu od szumu.
- **12.5 Trajektorie** `R` `[3D]` — Długość, prędkość, krętość, czas postoju; zależność każdej miary od częstości próbkowania (powrót do 5.14); podobieństwo dwóch tras (idea). Zadanie: która miara jest porównywalna między buildami o różnym kroku zapisu.
- **12.6 Przepływy między strefami** `R` `[3D]` — Tabela przejść, diagram przepływów, czas przebywania z obserwacjami urwanymi przez koniec sesji. Zadanie: policz medianę czasu w strefie z cenzurowaniem.
- **12.7 Skupiska zdarzeń** `R` `[3D]` — Intensywność na jednostkę objętości i na jednostkę ekspozycji; skupianie w różnych skalach; gorące miejsca z poprawką. Zadanie: czy błędy skupiają się w Tunelu, czy po prostu jest tam więcej ruchu.
- **12.8 Wydajność** `R` — Uśredniaj czasy klatek, nie FPS (`średni FPS = liczba klatek / łączny czas`); percentyle i „1% najgorszych"; przycięcia jako zdarzenia; rozbicie na strefę i sprzęt (powrót do 1.14). Zadanie: policz średni FPS z trzech odcinków dwiema metodami i wyjaśnij różnicę.
- **12.9 Kierunki** `P` `[3D]` — Średnia z kątów 350° i 10° to nie 180°: uśrednianie przez strzałki; rozrzut kierunków; dane na sferze. Zadanie: średni kierunek patrzenia z pięciu pomiarów.
- **12.10 Zachowanie w sesji** `R` — Lejki, powroty, krzywe przetrwania, cenzurowanie. Zadanie: porównaj retencję dwóch buildów o różnym czasie obserwacji.
- **12.11 Jakość danych** `R` — Braki, duplikaty, zegary klienta, opóźnienia, boty i testerzy, mieszanie wersji klienta, kontrola proporcji próby. Zadanie: lista kontrolna przed każdą analizą.

### Część 13 — Warsztat i studia przypadków

- **13.1 Od pytania do metryki** `R` — Co dokładnie mierzymy, w jakiej jednostce, w jakim oknie.
- **13.2 Plan analizy przed spojrzeniem w dane** `R` — Miara, test, jednostka, próg, sprawdziany.
- **13.3 Raportowanie** `R` — Efekt + przedział + założenia + ograniczenia; wykresy, które nie kłamią.
- **13.4 Katalog typowych błędów** `R` — Indeks wszystkich pułapek z kompendium z odnośnikami.
- **Studia przypadków** (wieloetapowe, na danych ze Stacji, z etapami odblokowywanymi po kolei):
  1. „Build 1.5 poprawił wydajność w Arenie?" — przed/po z trendem i zmianą składu sprzętu.
  2. „Czy 5% sesji wystarczy?" — projekt samplera, liczebność, kontrola reprezentatywności.
  3. „Ruch przeniósł się z Galerii na Taras?" — porównanie map i przepływów.
  4. „Nowy samouczek zwiększył powroty?" — retencja, cenzurowanie, różnica w różnicach.
  5. „Zmieniliśmy krok zapisu pozycji i metryki się rozjechały" — skutki próbkowania w czasie.
  6. „Czy nasz generator ziaren jest w porządku?" — testy losowości w praktyce.

### Część 14 — Uzupełnienia analityka

Dopisana 2026-11-18 na prośbę użytkownika: tematy z codziennej pracy analityka, których części 0–13 nie obejmują albo tylko sygnalizują. Każda lekcja ma budowę z rozdz. 3.2 i przykłady ze Stacji.

**Segmentacja graczy**

- **14.1 Segmentacja: klastrowanie k-średnich** `R` `[3D]` — Gracze jako punkty w trzech cechach (czas w Arenie, liczba teleportów, długość sesji); środki skupisk przesuwają się krok po kroku, punkty przechodzą do najbliższego środka. Wybór liczby skupisk (łokieć, sylwetka); zmiana skali jednej cechy przestawia całe skupiska. Zadanie: czy skupiska istnieją w danych bez żadnej struktury?
- **14.2 Redukcja wymiaru: składowe główne (PCA)** `P` `[3D]` — Chmura obraca się do osi największego rozrzutu; `udział składowej = jej rozrzut / rozrzut całości`; ładunki jako przepis „ile każdej cechy”. Zadanie: ile składowych zostawić i co znaczy pierwsza.
- **14.3 Czy segmenty są prawdziwe** `P` — Stabilność skupisk przy losowaniu bootstrapowym; skupiska wycięte z jednego garbu; segment wyznaczony po wyniku, który potem „wyjaśnia” wynik. Zadanie: rozpoznaj segmentację, która tylko kroi szum.

**Braki danych**

- **14.4 Dlaczego brakuje danych** `R` — Trzy mechanizmy: braki zupełnie losowe, zależne od innej widocznej kolumny (słaby sprzęt rzadziej wysyła telemetrię) i zależne od samej brakującej wartości (sesja z awarią nie wysyła logu). Co robi usunięcie wierszy z brakami w każdym z nich. Zadanie: dopasuj trzy historie do mechanizmów.
- **14.5 Uzupełnianie braków** `P` — Wstawienie średniej (zaniża rozrzut), wstawienie z modelu, wielokrotne uzupełnianie (`niepewność = rozrzut w każdej wersji + rozrzut między wersjami`), wagi; analiza wrażliwości „co, jeśli brakujące są gorsze”. Zadanie: porównaj przedziały po trzech metodach.

**Metryki z mnóstwem zer, kohorty, wartość gracza**

- **14.6 Metryki z mnóstwem zer i długim ogonem** `R` — Zakupy w grze: większość graczy 0, nieliczni bardzo dużo. Rozbicie `średnia na gracza = odsetek płacących × średnia na płacącego`; jedna duża wpłata przesuwa średnią; test na takiej metryce (bootstrap, ucinanie, model dwuczęściowy). Zadanie: która część rozbicia zmieniła się po buildzie.
- **14.7 Analiza kohort** `R` — Tabela: dzień pierwszej sesji × dzień od startu; odczyt po wierszach, kolumnach i przekątnych; efekt kohorty kontra efekt kalendarza (święto, build). Zadanie: odróżnij gorszą kohortę od złego dnia.
- **14.8 Wartość gracza w czasie (LTV)** `P` — `wartość = suma po dniach (szansa, że gracz jeszcze gra × średni przychód aktywnego gracza)`; dopasowanie krzywej retencji, przedłużenie poza dane, niepewność rosnąca z horyzontem; młode kohorty są ucięte. Zadanie: wartość gracza po 90 dniach z przedziałem.

**Ranking małych grup**

- **14.9 Ranking małych grup i ściąganie do średniej** `R` — Poziomy i strefy z 20 i z 20 000 sesji: najlepsze i najgorsze wyniki prawie zawsze mają małe grupy (wykres lejka). Empiryczny Bayes: `wynik ściągnięty = waga × wynik grupy + (1 − waga) × średnia wszystkich`, waga rośnie z liczbą sesji. Zadanie: który poziom będzie „najtrudniejszy” po zebraniu 10 razy więcej danych.

**Gracze wpływają na siebie**

- **14.10 Efekty sieciowe w grze wieloosobowej** `P` `[3D]` — Zmiana u części graczy zmienia wynik także u pozostałych (wspólne mecze, kolejki, gospodarka); porównanie grup myli się w obie strony. Losowanie całych meczów, serwerów albo drużyn; efekt bezpośredni i efekt przelewający się. Zadanie: wskaż jednostkę losowania w czterech planach testu.

**Modele predykcyjne**

- **14.11 Przewidywanie odejścia gracza** `R` — Model daje szansę odejścia; próg zamienia szansę na decyzję; tabela pomyłek, precyzja i czułość; koszt pomyłki każdego rodzaju. Zadanie: dobierz próg przy podanych kosztach.
- **14.12 Krzywa ROC i AUC** `R` — Przesuwany próg rysuje krzywą; AUC to szansa, że losowy odchodzący gracz ma wyższy wynik niż losowy zostający (powrót do szansy przewyższenia z części 7). Przy rzadkim odejściu lepiej mówi krzywa precyzja–czułość. Zadanie: dlaczego AUC 0,9 przy 1% odchodzących może być mało warte.
- **14.13 Kalibracja** `P` — Czy „70%” znaczy 70%: przewidywane kontra zaobserwowane w koszykach; model zbyt pewny i zbyt ostrożny; poprawianie kalibracji. Zadanie: rozpoznaj model zbyt pewny siebie.
- **14.14 Regularyzacja** `P` — Kara za duże współczynniki (grzbietowa i lasso); ścieżka współczynników przy rosnącej karze; wybór kary walidacją krzyżową (powrót do 9.13). Zadanie: które cechy lasso wyrzuca pierwsze i dlaczego.
- **14.15 Drzewa decyzyjne i lasy** `P` — Podziały pytaniami tak/nie; samotne drzewo przeucza się, las uśrednia wiele drzew; ważność cech i jej pułapki. Zadanie: zbuduj drzewo ręcznie na 12 graczach.
- **14.16 Przeciek danych i uczciwa ocena modelu** `R` — Cechy z przyszłości, podział po czasie i po graczach zamiast po wierszach, zbiór testowy oglądany tylko raz. Zadanie: znajdź przeciek w opisie modelu.

**Wartości skrajne**

- **14.17 Najgorsze przypadki: wartości skrajne** `P` — Maksima z bloków i przekroczenia progu; ogon opisany rozkładem uogólnionym Pareto; szacowanie p99,9 i „raz na 10 000 klatek” poza zakresem danych, z przedziałem. Zadanie: ile przycięć powyżej 200 ms w milionie klatek.

**Eksperymenty A/B**

- **14.18 Eksperyment A/B od początku do końca** `R` — Jednostka losowania, przydział przez skrót identyfikatora, kontrola proporcji, okno, metryka główna i metryki zabezpieczające, analiza i wniosek; co łączy części 5, 7 i 11. Zadanie: zaplanuj test nowego samouczka.
- **14.19 Efekt nowości i skutki długoterminowe** `P` — Efekt słabnie z dniami ekspozycji; analiza po dniu od pierwszego kontaktu ze zmianą; grupa trzymana długo bez zmiany. Zadanie: czy różnica z pierwszego tygodnia przetrwa miesiąc.
- **14.20 Komu zmiana pomogła: efekty zróżnicowane** `P` — Efekt w segmentach sprzętu i stażu; interakcja; „wygrane” segmenty znalezione po fakcie a wiele porównań (powrót do 7.8); ściąganie efektów segmentów do średniej. Zadanie: który z 12 „wygranych” segmentów jest prawdziwy.
- **14.21 Bandyci: adaptacyjny przydział** `D` — Losowanie Thompsona kieruje więcej graczy do lepszego wariantu; zysk w trakcie testu kontra trudniejsze wnioskowanie. Zadanie: porównaj stratę przy równym podziale i przy bandycie.

**Prognozowanie**

- **14.22 Prognozowanie metryk** `R` — Trend + rytm tygodniowy + pas niepewności; model prosty kontra złożony; prognoza liczby sesji na tydzień i na serwer. Zadanie: prognoza na 4 tygodnie z pasem.
- **14.23 Ocena prognoz na historii** `R` — Kroczące okno (prognozuj, odsłoń, porównaj); błąd bezwzględny i procentowy (i jego pułapka przy małych wartościach); porównanie z prognozą naiwną; czy pasy obejmują tyle, ile obiecują. Zadanie: która z trzech prognoz jest naprawdę lepsza.
- **14.24 Planowanie obciążenia serwerów** `P` — Napływ graczy jak proces Poissona, czas obsługi, wykorzystanie serwera; czekanie rośnie gwałtownie przy obciążeniu bliskim 100%; zapas na szczyt z percentyla szczytu. Zadanie: ile serwerów na wieczorny szczyt.

**Łączenie wyników**

- **14.25 Metaanaliza: łączenie wielu testów i buildów** `P` — Średnia ważona odwrotnością wariancji; efekt stały kontra efekty różne między testami; wykres „lasu”; „szuflada”: raportowane tylko udane testy zawyżają efekt. Zadanie: połącz sześć testów i oceń, czy efekty są spójne.

---

## 6. Narzędzia przekrojowe (dostępne z każdej lekcji)

| Narzędzie | Funkcja |
|---|---|
| **Drzewo wyboru testu** | Od opisu sytuacji do karty testu (lekcja 7.14) |
| **Słownik** | Termin PL/EN, definicja jednym zdaniem, odnośnik do lekcji; symbol → słowa |
| **Ściąga wzorów słownych** | Wszystkie wzory z kompendium na jednej stronie, z przełącznikiem słowa/symbole |
| **Piaskownica rozkładów** | Dowolny rozkład z części 3 z suwakami i losowaniem prób |
| **Kalkulator liczebności** | Średnia, odsetek, percentyl, rzadkie zdarzenie, różnica; z symulacją potwierdzającą |
| **Laboratorium samplera** | Wybór schematu próbkowania na danych ze Stacji i porównanie z prawdą |
| **Laboratorium generatorów** | Dowolny generator z części 4: widok stanu, sześcian 3D, bateria testów |
| **Powtórki** | Kolejka zadań, w których padła błędna odpowiedź |
| **Własne dane** (późna faza) | Wklejenie CSV i uruchomienie wybranych lekcji (opis, bootstrap, permutacja, przed/po) na własnych liczbach, lokalnie w przeglądarce |

---

## 7. Kolejność budowy

| Faza | Zakres | Uwagi |
|---|---|---|
| **1. Pilot** | Silnik, lekcje 2.1, 2.4, 2.7, 7.1, spis treści, słownik | Następna sesja. Koniec: feedback użytkownika |
| 2. Korekta formatu | Zmiany w silniku i szablonie według `docs/FEEDBACK.md` | Przed masową produkcją lekcji |
| 3. Fundament | Części 0, 1, reszta 2, rdzeń 3, rdzeń 6 | Wymagane przez wszystko dalej |
| 4. Próbkowanie i generatory | Części 5 i 4 | Pierwsza potrzeba zawodowa + ciekawość |
| 5. Logika testów i katalog | Część 7, potem 8 (najpierw `R`) | |
| 6. Czas i przyczynowość | Części 10, 11, rdzeń 9 | Druga potrzeba zawodowa |
| 7. Przestrzeń 3D i warsztat | Części 12, 13, studia przypadków | |
| 7a. Uzupełnienia analityka | Część 14 (najpierw `R`); przed nią trzecia fala bibliotek w `src/stats` (klastrowanie, PCA, uzupełnianie braków, modele dwuczęściowe, empiryczny Bayes, ROC i kalibracja, regularyzacja, drzewa, wartości skrajne, bandyci, ocena prognoz, kolejki, metaanaliza) | Dopisana 2026-11-18 na prośbę użytkownika |
| 8. Uzupełnienia | Lekcje `P` i `D`, narzędzie własnych danych | |

W fazach 3–8 lekcje jednej części nie dzielą plików, więc mogą powstawać równolegle; pliki `engine/`, `stats/` i `registry.ts` zmienia naraz tylko jedna sesja.

---

## 8. Weryfikacja pilota

1. `npm install`, `npm run dev`; otwarcie w panelu przeglądarki.
2. `npm test` — `stats/*` względem wartości wzorcowych wygenerowanych jednorazowo w Pythonie (`scipy`) i zapisanych w `tests/fixtures/`; w szczególności wartość p testu permutacyjnego przy tym samym zestawie tasowań oraz rachunek Bayesa.
3. Test dymny każdej lekcji: przejście wszystkich kroków naprzód i wstecz bez wyjątków; stan po „naprzód–wstecz–naprzód" identyczny.
4. Ręczne przejście czterech lekcji w przeglądarce: każdy krok, każdy suwak na skrajnych wartościach, każde zadanie z odpowiedzią poprawną i błędną, wszystkie trzy poziomy podpowiedzi; konsola bez błędów; zrzuty ekranu scen 3D w obu motywach.
5. Sprawdzenie liczb widocznych na ekranie z ręcznym przeliczeniem (lekcja 2.7: 19/118; lekcja 7.1: zadanie 13/1000).
6. Płynność: scena z 2000 klocków i 10 000 tasowań bez zacięć (klocki jako instancje, tasowania liczone poza pętlą rysowania).

---

## 9. Przekazanie następnej sesji

1. Plan został zaakceptowany i leży w `E:\Analityka\kompendium-statystyki\kompendium-statystyki\docs\PLAN.md`. Instrukcja startowa dla sesji wdrożeniowej: `HANDOFF.md` w katalogu projektu; stałe zasady: `CLAUDE.md` tamże.
2. Zadanie następnej sesji: wdrożyć pilota według rozdziałów 2, 3, 4 i 8. Rozdziały 5–7 służą tylko do wypełnienia spisu treści w `lessons/registry.ts`. Nie budować lekcji spoza pilota.
3. Git nie jest zainicjowany; decyzja o repozytorium należy do użytkownika (patrz `HANDOFF.md`).
4. Po pilocie użytkownik przechodzi cztery lekcje i wypełnia `docs/FEEDBACK.md` (szablon już istnieje); dopiero potem faza 2 i dalsze.

