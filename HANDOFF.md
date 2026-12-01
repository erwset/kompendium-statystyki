# HANDOFF — kompendium statystyki dla telemetrii 3D

## ZACZNIJ TUTAJ — stan na 2026-12-01

Projekt jest **skończony i opublikowany**. Niżej: co jest, gdzie leży, czego nie robić i co zostało do zrobienia (tylko na prośbę użytkownika). Sekcje 0–10 pod spodem to historia budowy, czytaj je tylko w razie potrzeby.

### Co jest gotowe

- **278 lekcji** w częściach 0–14 i galeria silnika `_demo`. Każda lekcja ma zakładki: Kroki, Piaskownica, Pułapki, Zadania i Ściąga.
- **Kontrola merytoryczna** (agent Fable): 6 błędów i 62 nieścisłości, wszystkie poprawione. Raport: `docs/KONTROLA-MERYTORYCZNA.md`.
- **8 narzędzi przekrojowych** w `src/tools/<id>/`, pod adresami `#/narzedzia` i `#/narzedzie/<id>[/<arg>]`: drzewo testów, ściąga wzorów, piaskownica rozkładów, kalkulator liczebności, laboratorium samplera, laboratorium generatorów, powtórki, własne dane.
- **Wersja na telefon i tablet** (Galaxy S23+, Tab S7 FE), działająca offline jako PWA.
  - Przegląd wszystkich lekcji w 4 rozmiarach: 0 przepełnień i 0 błędów konsoli.
  - Szczegóły: `docs/PLAN-MOBILNA.md`, sekcja „Wynik etapu 5”.
- **Opublikowane:** https://erwset.github.io/kompendium-statystyki/, repozytorium publiczne `erwset/kompendium-statystyki`.
  - Licencje: `LICENSE` (kod, MIT) i `LICENSE-CONTENT` (treść, CC BY 4.0).
  - `README.md` jest dla odwiedzających.

### Gdzie co leży

| Co | Gdzie |
|---|---|
| Lekcje (dane, sceny, kroki, zadania, ściągi, słowniki) | `src/lessons/<id>/`, spis w `src/lessons/registry.ts`, ładowanie w `src/lessons/loaders.ts` |
| Silnik (scena Three.js, odtwarzacz kroków, zadania, podpisy, karta testu) | `src/engine/` (podpisy na wąskiej scenie: `labelFit.ts`) |
| Powłoka (router, spis treści, strona startowa, słownik, narzędzia) | `src/shell/` |
| Funkcje statystyczne i generator z ziarnem | `src/stats/` (`rng.ts`) |
| Service worker i manifest | `build/swCore.ts`, `build/swPlugin.ts` (sw.js powstaje przy `vite build`), `public/`, `src/shell/pwa.ts` |
| Plan całości i specyfikacje | `docs/PLAN.md`, `docs/specs/`, `docs/PISANIE-LEKCJI.md`, `docs/KARTA-TESTU.md` |
| Testy | `tests/` (lekcje: `tests/lessons/<id>.test.ts`, narzędzia: `tests/narzedzia/`, silnik: `tests/engine/`) |
| Skrypty workflow, lokalne i nieśledzone | `.check/workflow/kompendium-produkcja-2.js`, `.check/workflow/narzedzia-mobilna.js` |
| Przegląd układu w przeglądarce | `.check/sweep.js` |

### Uruchamianie

- `npm run dev`: http://localhost:5183. Konfiguracja podglądu `kompendium-statystyki` jest w `../.claude/launch.json`.
- Podgląd zbudowanej wersji (offline, service worker): `npm run build`, potem konfiguracja `kompendium-statystyki-offline` (port 5184).
- `start.bat` uruchamia aplikację lokalnie. `start-telefon.bat` buduje ją i udostępnia w Wi‑Fi na porcie 5184. Przez http w sieci domowej aplikacja nie instaluje się offline, bo service worker wymaga https albo localhost.

### NIE RÓB TEGO

1. **Nie uruchamiaj pełnego zestawu testów** (`npm test` / `npx vitest run`, ok. 16 tys. testów). Dwa razy wywołał BSOD na laptopie użytkownika.
   - Uruchamiaj tylko pliki dotknięte zmianą: `npx vitest run --maxWorkers=1 tests/<ścieżki>`, do tego `npx tsc --noEmit`.
   - Skrypty w `.check/workflow/` mają w promptach „pełne testy”. Przed ponownym użyciem trzeba to zmienić.
2. **Historia git jest jedna i publiczna** (od 2026-12-01 lokalna `main` = `origin/main`; dawnych ok. 455 commitów na życzenie użytkownika usunięto). Commituj jako `erwset` z adresem noreply GitHuba, nie jako „Ernest”.
3. **Push to publikacja publiczna.** Wypychaj tylko wtedy, gdy użytkownik o to prosi.
4. Projekt leży w `E:\Projects\kompendium-statystyki` (wcześniej `E:\Analityka\kompendium-statystyki\kompendium-statystyki`). Pracuj tylko w folderze projektu.
5. Bez `Math.random()` (tylko `src/stats/rng.ts`), bez liczb wpisanych na sztywno na ekranie i bez nowych zależności. Teksty po polsku, z przecinkiem dziesiętnym, wzory najpierw słownie. Pozostałe zasady są w `CLAUDE.md`.

### Aktualizacja opublikowanej strony (na prośbę użytkownika)

```
git commit -am "Aktualizacja: …"
git push                     # GitHub Actions buduje i publikuje (ok. 1 min)
```

- Budowanie: `.github/workflows/pages.yml` (npm ci → npm run build → Pages), bez testów w CI.
- Telefony z zainstalowaną aplikacją dostaną pasek „Jest nowa wersja — Odśwież”.
- Lokalny `git config user.name` to `erwset`, a e‑mail to adres noreply GitHuba. Nie zmieniaj tego.

### Praca z agentami (jeśli użytkownik zleci większą robotę)

- Pilnuj limitów: 5-godzinnego i tygodniowego (`get_usage`). Przy 99% któregokolwiek zatrzymaj pracę i wznów po odnowieniu limitu.
- Najwyżej 8 agentów naraz, Opus. W promptach zakazuj agentom uruchamiania własnych pomocników (forków).
- Agent Fable z effort high zużywa ok. 5–7% limitu 5-godzinnego na minutę przy 8 agentach.
- Na czas długiej pracy blokuj usypianie laptopa: proces z `SetThreadExecutionState`, wyłączony po pracy.
- Przegląd układu w przeglądarce:
  - na serwerze deweloperskim: `await import('/.check/sweep.js')`, potem `__runSweep('S384', await __allHashes())`;
  - aplikacja Claude zdejmuje emulację rozmiaru okna po końcu tury, więc cały przegląd trzeba zrobić w jednej turze (czekać przez `javascript_tool`, po ok. 43 s na wywołanie).

### Użytkownik

- Odpowiadaj po polsku, krótko.
- Użytkownik nie chce list kontrolnych do ręcznego testowania: wystarcza Twoja weryfikacja.
- Przy zamykaniu spraw: „nie komplikuj”, czyli szybko i bez rozbudowanych procedur.
- Profil nauki (wzory słowne, krok po kroku, przykłady z telemetrii 3D) opisują `CLAUDE.md` i `docs/PLAN.md`.

### Co zostało (opcjonalne, tylko na prośbę użytkownika)

- **107 sugestii** z kontroli merytorycznej: `docs/KONTROLA-MERYTORYCZNA.md` i `docs/kontrola-merytoryczna/grupa-*.md`.
- **Pełny audyt bezpieczeństwa** z etapu 7 `docs/PLAN-MOBILNA.md`. Użytkownik go pominął; przed publikacją był tylko szybki skan danych wrażliwych, czysty. Zakres:
  - polityka treści (CSP) w `index.html`;
  - przegląd `innerHTML`;
  - `npm audit`;
  - ustawienia repozytorium: push protection, Dependabot, ochrona gałęzi.
- **GitHub Actions:** ostrzeżenie o wycofywaniu Node 20 w `actions/*@v4/v5`. Działa, ale warto podbić wersje akcji, gdy wyjdą nowsze.
- **Życzenia do szablonu karty testu** (`src/engine/testCard`):
  - napis „p = < 0,001” (`nullScene.ts:112`, `simulation.ts:90`);
  - nazwa jednostki symulacji (tasowania, losowania) w ściądze i we wzorze p;
  - `breakAssumptionTask` zawsze startuje od `values[0]`.
  - Szczegóły: sekcja 10.6.
- **Specyfikacje do poprawy:** 8.H3 (17% → ok. 13% fałszywych alarmów) i 14.19 („efekt uczenia się” → „efekt oswajania się”).
- **Testy czasowe**, które pod obciążeniem przekraczały limit (na wolnym komputerze przechodzą): 8.F2, 8.G6, 4.18, 5.6, 7.10.
- **Wydajność:** propozycje z raportu agenta „dotyk”:
  - `demoView.recompute` liczyć kawałkami, jeśli na tablecie `init` przekracza ok. 200 ms;
  - `stepsView` przebudowuje kropki kroków przy każdym kroku.
- **Paczka offline na Windows (ZIP)** albo APK: opisane w `docs/PLAN-MOBILNA.md`; użytkownik o nie nie prosił.

---


_Historia budowy (od pilota)._ Data przekazania: 2026-11-10 (planowanie). **Stan na 2026-11-11: pilot jest zbudowany** — silnik, cztery lekcje, spis treści, słownik, testy. Co zrobiono, odstępstwa od planu i rzeczy niesprawdzone: sekcja 9. Sekcje 0 i 2–6 opisują zadanie sesji wdrożeniowej i zostają jako tło.

## 0. Jak zacząć

Przeczytaj w tej kolejności:
1. ten plik w całości,
2. `CLAUDE.md` (stałe zasady projektu),
3. `docs/PLAN.md` — rozdziały **1–4 i 8** uważnie (to jest specyfikacja pilota); rozdziały 5–7 przejrzyj, bo z nich powstaje spis treści.

Potem wdrażaj. Plan jest zaakceptowany przez użytkownika — nie planuj od nowa i nie pytaj o rzeczy, które plan rozstrzyga.

## 1. Stan

| Co | Stan |
|---|---|
| `docs/PLAN.md` | Zaakceptowany plan całości (ok. 150 lekcji) i szczegółowa specyfikacja pilota |
| `CLAUDE.md` | Zasady projektu |
| `docs/FEEDBACK.md` | Gotowy szablon dla użytkownika — nie twórz go ponownie, najwyżej dopisz pytania |
| Kod, `package.json` | **Gotowe** (2026-11-11): `npx tsc --noEmit` czysto, `npm test` 30 plików / 1171 testów, `npm run build` przechodzi |
| Git | Repozytorium założone w folderze projektu za zgodą użytkownika (gałąź `main`); **nic nie jest zacommitowane** — commity tylko na prośbę |
| `docs/PISANIE-LEKCJI.md` | Wskazówki dla autorów kolejnych lekcji (wzorce, pułapki silnika, testy) — przeczytaj przed pisaniem lekcji |
| Środowisko | Windows 11, Node 22.17.1, npm 10.9.2, Python 3.13.5 z numpy, scipy, pandas (są); SDK .NET brak, jest kompilator Roslyn (C# 9) z VS 2019 BuildTools |

## 2. Zadanie

Zbudować **pilota**: działającą lokalnie aplikację z silnikiem lekcji i czterema lekcjami, po której użytkownik oceni format.

**W zakresie:**
- silnik z rozdz. 3 planu w zakresie potrzebnym czterem lekcjom (scena, klocki, kroki naprzód/wstecz, żywy wzór słowny, zadania, suwaki, ziarno, postęp);
- lekcje **2.1, 2.4, 2.7, 7.1** dokładnie według rozdz. 4.1–4.4 (kroki, piaskownica, pułapki, zadania, ściąga z kodem Python / BigQuery / C#);
- spis treści całego kompendium z rozdz. 5 jako dane w `src/lessons/registry.ts` (lekcje spoza pilota wyszarzone, nieklikalne);
- słownik dla terminów użytych w czterech lekcjach;
- generator świata „Stacja" w zakresie potrzebnym pilotowi (sesje, klasa sprzętu, awarie, przycięcia, czasy klatek, przełączniki: trend, dzień tygodnia, zmiana składu, wiele próbek na sesję);
- testy i weryfikacja z rozdz. 8 planu.

**Poza zakresem (nie rób, nawet jeśli wydaje się szybkie):**
- jakakolwiek piąta lekcja, narzędzia przekrojowe z rozdz. 6 poza słownikiem, wczytywanie własnych danych CSV;
- kolejka powtórek z odstępami w dniach — w pilocie wystarczy zapis wyników zadań;
- przebudowa planu; jeśli coś w planie okaże się niewykonalne lub błędne merytorycznie, zrób najprostszą poprawną wersję i **opisz odstępstwo** w sekcji 9 tego pliku.

## 3. Granice — ważne

- Pracuj tylko w `E:\Analityka\kompendium-statystyki\kompendium-statystyki`. W `E:\Analityka\kompendium-statystyki` równolegle działa **inny agent z innym projektem**. Nie dotykaj niczego poza tym folderem.
- Wyjątek: `E:\Analityka\kompendium-statystyki\.claude\launch.json` na potrzeby podglądu (sekcja 6). Jeśli istnieje — dopisz konfigurację, nie nadpisuj.
- **Git:** poprzednia sesja próbowała `git init` w katalogu nadrzędnym i użytkownik to odrzucił. Nie inicjuj repozytorium samodzielnie. Na początku zapytaj jednym pytaniem, czy założyć repozytorium *wewnątrz* folderu projektu; bez zgody pracuj bez gita. Commity tylko na prośbę.
- Zależności instaluj lokalnie w folderze projektu (`npm install` tutaj). Nic globalnie. Jeśli potrzebny `scipy`, a go nie ma: utwórz `.venv` w folderze projektu albo zapytaj.
- Port serwera: **5183**.

## 4. Użytkownik — co wiadomo

- Analizuje telemetrię z wirtualnych przestrzeni 3D: pozycje i trajektorie, zdarzenia z pozycją, wydajność (FPS, czas klatki), zachowanie w sesji.
- Matematyka jest jego słabą stroną; notacja obca poza podstawami (rozumie znak sumy). Najlepiej przyswaja wzory słowne (`średnia = suma wszystkich obiektów / liczba wszystkich obiektów`) z wyjaśnieniem dlaczego oraz algorytmy wykonywane krok po kroku z uzasadnieniem każdego kroku.
- Chce być zmuszany do myślenia, nie tylko oglądać; odpowiedzi mają być wbudowane.
- Potrzeby zawodowe: (1) próbkowanie — część sesji/użytkowników, zapis co jakiś czas, punkty w przestrzeni 3D, podzbiór z dużej bazy; (2) porównania **przed/po w czasie** (nie równoległe A/B) i przyczynowość; (3) testy statystyczne do obu.
- Z ciekawości: generatory liczb pseudolosowych.
- Liczy w Pythonie, SQL/BigQuery i C#.
- Rozmawia po polsku. Pilot służy ocenie formatu; po nim da feedback i wtedy powstaje reszta.

Wniosek dla pilota: **ważniejsza jest jakość wyjaśnień i zadań niż efektowność grafiki.** Lekcja 7.1 musi szczególnie dobrze pokazać pułapki porównań w czasie (sekcja „Pułapki" w rozdz. 4.4), bo to jego codzienny problem.

## 5. Kolejność prac

Każdy etap kończ działającym stanem i uruchomieniem testów.

1. **Szkielet.** Vite + TypeScript + Three.js + Vitest; `vite.config.ts` z portem 5183; `start.bat` (uruchamia `npm run dev` i otwiera przeglądarkę); powłoka z trzema kolumnami i paskiem dolnym (rozdz. 3.3); router po hashu; motyw jasny/ciemny.
2. **`src/stats/`.** `rng.ts` (PCG32 z ziarnem: liczba 0–1, liczba całkowita z zakresu bez obciążenia modulo, tasowanie Fishera–Yatesa), `describe.ts` (średnia, mediana, percentyl), `permutation.ts` (test permutacyjny dla dowolnej miary, tasowanie po jednostkach lub po grupach jednostek). Testy od razu.
3. **`src/world/`.** Generator „Stacji" dla pilota.
4. **`src/engine/`.** `stage` (kamery orto/persp, OrbitControls, etykiety CSS2D), `actors` (klocki jako `InstancedMesh`, osie, histogram), `timeline`, `stepper`, `formula`, `tasks`, `controls`.
5. **Lekcja 2.1 jako wzorzec.** Doprowadź ją do pełnej jakości (wszystkie zakładki), zanim zaczniesz następne — na niej ustala się kontrakt lekcji. Sprawdź w przeglądarce.
6. **Lekcje 2.4, 2.7, 7.1.**
7. **Spis treści** (`registry.ts`) i **słownik**.
8. **Weryfikacja** według rozdz. 8 planu i sekcji 7 poniżej.
9. **Aktualizacja tego pliku** (sekcja 9) i krótka instrukcja uruchomienia dla użytkownika.

## 6. Wskazówki techniczne

**Generator.** PCG32 ma 64-bitowy stan. W JavaScripcie: albo `BigInt` (proste, wolniejsze), albo dwie połówki 32-bitowe z `Math.imul` (szybkie). Lekcja 7.1 potrzebuje ok. miliona liczb na 10 000 tasowań — zmierz, zanim wybierzesz. Zweryfikuj implementację na wektorach wzorcowych z pcg-random.org (program demonstracyjny `pcg32` z parametrami 42 i 54; poprzednia sesja pamięta pierwsze wyjście jako `0xa15c02b7`, ale **sprawdź to w źródle**, nie ufaj pamięci).

**Krok wstecz.** Najprostsza poprawna metoda: stan lekcji = funkcja (ziarno, numer kroku, ustawienia suwaków). Cofnięcie = `setup` + zastosowanie kroków 1..n−1 bez animacji. Nie próbuj odwracać animacji.

**Wydajność.** Klocki wyłącznie jako instancje; rysuj na żądanie (po zmianie stanu lub w trakcie animacji), nie w ciągłej pętli. Tasowania licz porcjami poza klatką rysowania (albo w Web Workerze), histogram aktualizuj co porcję. Cel: 2000 klocków i 10 000 tasowań płynnie.

**Etykiety i osie.** `CSS2DRenderer` — tekst zostaje ostry i można go stylować w CSS. W scenach 3D pilnuj, żeby etykiety nie zasłaniały się po obrocie; dodaj przycisk „widok domyślny".

**Żywy wzór.** Wzór to lista składników `{etykieta, wartość, idObiektów}`. Najechanie na składnik podświetla obiekty i odwrotnie. To najważniejszy element dydaktyczny — zrób go porządnie w lekcji 2.1.

**Zadania.** Definicje jako dane (typ, treść, odpowiedź, tolerancja, wyjaśnienia dla błędnych opcji, trzy podpowiedzi). Zadanie typu „manipulacja" dostaje funkcję `check(state)`.

**Test permutacyjny a `scipy`.** Te same tasowania w dwóch językach się nie powtórzą. Porównuj tak: (a) dla małych grup (np. 6 i 6) policz test **dokładny** przez wyliczenie wszystkich podziałów i porównaj z `scipy.stats.permutation_test` w trybie dokładnym — wynik ma być identyczny; (b) dla wersji losowej sprawdź zgodność z wersją dokładną w granicach błędu Monte Carlo. Uwaga na definicję: plan używa `(liczba skrajnych + 1) / (liczba tasowań + 1)`; sprawdź, którą konwencję stosuje `scipy` w danym trybie, i porównuj zgodne wielkości.

**Podgląd w przeglądarce.** Katalog roboczy sesji to `E:\Analityka\kompendium-statystyki`, a projekt jest w podfolderze. Konfiguracja w `E:\Analityka\kompendium-statystyki\.claude\launch.json` powinna uruchamiać np. `npm --prefix kompendium-statystyki run dev` na porcie 5183 (na Windows może być potrzebne `npm.cmd`). W chwili przekazania w `.claude` jest tylko `settings.local.json`.

**Fragmenty kodu w ściągach.** Mają być krótkie i uruchamialne. Python sprawdź, uruchamiając. SQL dla BigQuery i C# przejrzyj starannie; jeśli czegoś nie da się uruchomić lokalnie, zaznacz to w sekcji 9, nie w aplikacji.

## 7. Kryteria ukończenia

Z rozdz. 4.5 i 8 planu, plus:

- [x] `npm run dev` startuje na 5183; `npm test` przechodzi; `npm run build` bez błędów.
- [x] Cztery lekcje: wszystkie kroki naprzód i wstecz, bez błędów w konsoli; „naprzód–wstecz–naprzód" daje identyczny stan. (Testy dymne + przejście każdej lekcji w przeglądarce.)
- [x] To samo ziarno → ten sam przebieg; „nowe ziarno" → inny.
- [x] Liczby kontrolne: lekcja 2.7 przy ustawieniach domyślnych daje 20 problemów, 19 alarmów prawdziwych, 99 fałszywych, 19/118 ≈ 16%; zadanie 2 w lekcji 7.1 ma odpowiedź 13/1000; zadanie 5 w lekcji 2.1 — ok. 7 światów z 20 (0,99^100 ≈ 0,366).
- [x] Lekcja 7.1, tryb „100 eksperymentów" przy zerowym efekcie: odsetek p < 0,05 bliski 5%; z włączonym trendem lub tasowaniem próbek zamiast sesji — wyraźnie wyższy. (W przeglądarce: 7, 7, 6 i 2 na 100 bez pułapki; 54, 45, 49 i 77 na 100 z pułapką.)
- [x] Każde zadanie: odpowiedź, wyjaśnienie, trzy podpowiedzi; sprawdzone odpowiedzią poprawną i błędną.
- [ ] Każda scena obejrzana w przeglądarce w obu motywach, suwaki na wartościach skrajnych. **Częściowo** — działanie i suwaki sprawdzone wszędzie; wygląd „na oko" w obu motywach tylko w części scen (szczegóły w sekcji 9.3).
- [x] Spis treści pokazuje wszystkie części 0–13.
- [x] Teksty po polsku, przecinek dziesiętny, bez niewyjaśnionego żargonu.

Jeśli czegoś nie udało się sprawdzić, napisz to wprost w sekcji 9 i w raporcie dla użytkownika.

## 8. Na koniec sesji

Przekaż użytkownikowi: jak uruchomić (`start.bat` albo `npm run dev`), od której lekcji zacząć, że po przejściu wypełnia `docs/FEEDBACK.md`, oraz listę odstępstw od planu i rzeczy niesprawdzonych.

## 9. Dziennik wdrożenia

Sesja wdrożeniowa: 2026-11-10 / 2026-11-11. Praca szła przez agentów w kilku przebiegach: fundament (5 agentów równolegle), lekcja 2.1 jako wzorzec (budowa, dwa przeglądy, poprawki), potem lekcje 2.4, 2.7 i 7.1 równolegle (każda: budowa, dwa przeglądy, poprawki), przegląd i poprawki fundamentu, przejście każdej lekcji w przeglądarce, audyt końcowy z poprawkami.

### 9.1 Co zrobione

- **Szkielet:** Vite 8 + TypeScript + Three.js + Vitest, port 5183 (`strictPort`), `start.bat`, powłoka ze spisem treści, router po hashu, motyw jasny/ciemny, tryb „Ogranicz animacje".
- **`src/stats/`:** `rng.ts` (PCG32 na dwóch połówkach 32-bitowych; zgodny z wektorami wzorcowymi pcg-c dla 42/54, pierwsze wyjście `0xa15c02b7` potwierdzone w źródle), `describe.ts`, `prob.ts`, `permutation.ts`. Wartości wzorcowe ze scipy w `tests/fixtures/`.
- **`src/world/`:** generator „Stacji" (sesje i sprzęt, detektor, przed/po, przełączniki: trend, dzień tygodnia, zmiana składu, wiele próbek na sesję).
- **`src/engine/`:** kontrakt lekcji (`types.ts`), scena, aktorzy, odtwarzacz kroków, żywy wzór, osiem rodzajów zadań, piaskownica i pokazy, ściąga, walidator, format liczb.
- **Lekcje 2.1, 2.4, 2.7, 7.1:** wszystkie pięć zakładek, każda z własnymi testami (`tests/lessons/`).
- **Spis treści:** `src/lessons/registry.ts`, części 0–13, 253 pozycje, test porównujący z rozdz. 5 planu.
- **Słownik:** lista bazowa w `src/content/glossary.ts` + hasła lekcji w `src/lessons/<id>/glossary.ts`, scalane automatycznie.
- **`docs/PISANIE-LEKCJI.md`:** wskazówki dla autorów następnych lekcji. **`docs/FEEDBACK.md`:** dopisane dwa pytania.
- **`E:\Analityka\kompendium-statystyki\.claude\launch.json`:** dopisana konfiguracja `kompendium-statystyki` (cudzej nie ruszano).

Wydajność zmierzona: 2 000 klocków 60 kl./s; 10 000 tasowań × 80 wartości ok. 25 ms; 100 eksperymentów × 1 000 tasowań ok. 200–280 ms z paskiem postępu.

### 9.2 Odstępstwa od planu

**Silnik i architektura**
1. Kontrakt lekcji jest deklaratywny: `setup(env)` → stan, `steps[i].apply(state, env)` → nowy stan, `view(state, env)` → opis obrazu (`SceneSpec`), opcjonalnie `animate.frame(prev, next, t)`. Plan (3.2) mówił o `apply(state, stage, tl)`. Powód: krok wstecz, powtarzalność i testy całej lekcji w Node bez przeglądarki.
2. Pytanie-predykcja kroku pojawia się po kliknięciu „Dalej", przed wykonaniem kroku. Wynik można odłożyć do późniejszego kroku (`revealAt`) — tak działa krok 1 lekcji 2.7.
3. W trakcie animacji kroku karta pokazuje jedno zdanie zapowiedzi (`animate.lead`), a „Po co" i wzory dopiero po animacji — inaczej tekst zdradzał wynik, zanim było go widać.
4. Zadania: po błędnej odpowiedzi nie widać rozwiązania; jest informacja zwrotna, podpowiedzi i przycisk „Pokaż rozwiązanie" (liczy się w postępie jak trzy podpowiedzi).
5. Lista pułapek i lista zadań to pasek nad treścią, nie kolumna z boku — scena pokazu była za wąska.
6. Każdy widok sceny ma własny renderer WebGL (do ok. 4 naraz).
7. Galeria silnika `_demo` jest dostępna tylko w trybie deweloperskim (`#/lekcja/_demo`).
8. Postęp: tylko zapis wyników zadań i najdalszego kroku (kolejka powtórek poza zakresem, zgodnie z sekcją 2).

**Statystyka**
9. Wartość p dwustronna liczona jak w planie (|różnica| ≥ |zaobserwowana|); scipy liczy 2 × mniejsza ze stron. Jest też `pValueDoubled`. Przy równych grupach różnica jest poniżej 0,005; ściąga 7.1 to opisuje.
10. Tolerancja remisów szersza niż w scipy.
11. „Te same tasowania w dwóch językach" zastąpione: test dokładny identyczny ze scipy + wersja losowa zgodna w granicach błędu Monte Carlo (jak radzi sekcja 6).
12. Strumienie `env.rng(0)`, `env.rng(1)`… są lekko skorelowane (wada kolejnych strumieni PCG32). Dodano `streamSeed` i zalecenie `env.rng(S).fork()`, ale `env.rng` zostało bez zmian, bo ziarna domyślne lekcji są dobrane skryptami pod konkretny przebieg. Dotyczy „światów" w 2.1.
13. Świat domyślny lekcji 2.4 i 2.7 jest w trybie dokładnym (liczby z planu wychodzą co do sesji przy każdym ziarnie; ziarno zmienia tylko układ).

**Spis treści**
14. Identyfikatory: grupy testów `8.A1`…, `8.C0`, studia `13.S1`–`13.S6`.

**Lekcja 2.1**
15. Pułapka „serie" odsyła do 5.8, nie 5.7.
16. Krok 5: wykres powiększony (częstości 0,1–0,5); iloraz szerokości lejka opisany jako „średnio około 2" z rachunkiem bez losowania obok, bo z 20 światów wychodzi od ok. 1,5 do 2,7.
17. Krok 6: oprócz rachunku 2/6 jest losowanie startu 6 000 awatarów jako sprawdzian.
18. Zadanie 1 podaje 60 wejść, 42 gładkie, 18 z przycięciem; zadanie 4 ma dwa błędne fragmenty.
19. Tytuł w nagłówku lekcji: „Co to znaczy 30% szans?" (w spisie tytuł z planu).

**Lekcja 2.4**
20. Zadanie 1 to studium w dwóch etapach (zadanie liczbowe przyjmuje jedną liczbę).
21. Pułapka 3 odsyła do 5.12 „Obciążenia doboru" — w planie 4.2 jest 5.10, ale w spisie (rozdz. 5) obciążenia doboru to 5.12.
22. Widok „z góry" to kamera perspektywiczna patrząca pionowo w dół (płynny przejazd); w piaskownicy tabela i drzewo zastępują scenę zamiast stać obok.
23. Lejek: ukończone zadanie = pomarańczowy, nieukończone = niebieski (fiolet i niebieski zlewały się przy daltonizmie).
24. Zadanie 3 liczy z ustawionych szans (siatka 1%), z tolerancją opisaną w treści; zadanie 5 ma własne liczby lejka, żeby nie powtarzać kroku 9.
25. Wysokość pomarańczowego nazywa się wszędzie „szansa awarii w grupie", nie „udział awarii".

**Lekcja 2.7**
26. Zadanie 2 szuka największego odsetka fałszywych alarmów, który jeszcze spełnia warunek (suwak co 0,1%, odpowiedź 0,2%).
27. Zadanie 5: „50 stref" to 50 działających kopii stref Stacji (Stacja ma sześć stref).
28. Pokaz pułapki z wartością p i pokaz częstości bazowej używają własnych stałych modelu (1 000 zmian w buildach; 100 000 sesji).
29. Słownik mówi „prawdziwy alarm" / „fałszywy alarm" (jedna kolejność słów w całej lekcji).

**Lekcja 7.1**
30. Krok 4 to „10 tasowań powoli", a predykcja-zakres jest przypięta do kroku 5 (1 000 → 10 000).
31. Liczba w pytaniu lekcji jest liczona ze stanu; ziarno domyślne 2148 daje „spadł o 1,8 ms" i p ok. 0,04 (pilnuje tego test).
32. Pułapka „fałszywa liczebność" odsyła do 6.9 (bootstrap dla danych zależnych), nie do części 11 — żadna lekcja części 11 jej nie naprawia. Pozostałe: trend → 11.7, dzień tygodnia → 11.15, skład → 11.11. Pytanie o to jest w `FEEDBACK.md`.
33. Krok 10: przełącznik miary startuje od mediany; piaskownica ma jedną klasę sprzętu, żeby suwak „rozrzut" sterował całym rozrzutem.
34. Zadanie 4: wspólne liczby losowe dla wszystkich ustawień efektu; przy ziarnie domyślnym odpowiedź to 2,7 ms. Zadanie 3: iloraz szerokości histogramów wychodzi „średnio 2" (w pojedynczym losowaniu 1,4–2,7).
35. Liczba tasowań na eksperyment: 1 000 w piaskownicy, 500 w pułapkach, 400 w zadaniu 4 (czas reakcji).

### 9.3 Niesprawdzone

- **Wygląd „na oko" w obu motywach** — tylko częściowo. Lekcja 7.1 obejrzana na zrzutach w obu motywach. Lekcje 2.4 i 2.7: część kroków na zrzutach, reszta tylko skryptem (nachodzenie podpisów, wyjście poza kadr, puste teksty), bo okno aplikacji było wtedy ukryte. Lekcja 2.1: skryptem + wyrywkowe zrzuty w obu motywach; użytkownik obejrzał ją i ocenił „wygląda dobrze".
- **Płynność animacji** — nikt nie ocenił jej w ruchu (zrzuty co kilka sekund albo ukryte okno). Pomiar klatek tylko w 2.4 przy widocznym panelu: typowo 17–19 ms, najdłuższa 108 ms.
- **Zmiany po audycie końcowym** (kolory lejka 2.4, nowe odnośniki do słownika, ujednolicone nazwy w 2.7 i 7.1) — sprawdzone testami, nieobejrzane w przeglądarce.
- **Lekcja 2.1 po poprawkach silnika** — tylko testy i wyrywkowe przejście (krok 1, zakładki Pułapki i Zadania).
- **SQL (BigQuery)** — żaden fragment nie był uruchamiany, tylko przegląd składni i semantyki.
- **C#** — skompilowany i uruchomiony Roslynem (C# 9) na .NET Framework; nie na .NET 6/8/9.
- **Silnik bez sprawdzenia w przeglądarce:** synchronizacja postępu między dwiema kartami, czytnik ekranu, odłączanie ResizeObservera.
- Okna węższe niż 1100 px, inne przeglądarki niż wbudowana, obracanie kamery myszą, przycisk „Kopiuj" w ściądze (schowek zablokowany w automacie).

### 9.4 Znane usterki

- Długie wzory (Bayes w 2.7 krok 9; wartość p w 7.1) zawijają się w karcie na kilka linii — czytelne, ale ciężkie.
- Przy cofaniu kroku i w trybie ograniczonych animacji przez ok. 0,7 s nakładają się podpisy starej i nowej sceny (przenikanie scen w silniku).
- 2.4: podpis „zadanie: 120" jest o kilka pikseli szerszy niż jego prostokąt; tytuł „słaby: 100 sesji" wystaje poza wąski pas w kroku 7; przyciemniony podpis „świat zawężony…" w kroku 5 jest słabo czytelny.
- 2.7: w rogu wykresu pułapki 1 stykają się pola podpisów „0,1%" i „0%"; zadanie 3 — wyjaśnienia błędnych opcji podają liczby z opcji poprawnej.
- 7.1: zadanie 6 (dobierz jednostkę) przy błędzie pokazuje uzasadnienie, które zdradza poprawną jednostkę; przeciąganie suwaka w najcięższym ustawieniu piaskownicy (160 sesji, 10 000 tasowań, mediana) to ok. 0,26 s na zdarzenie.
- Zadania liczbowe przy typowym błędzie (np. odwrócony warunek) mówią tylko „Wpisana wartość to…" — silnik nie ma pola na diagnozę konkretnej pomyłki.
- Teksty z własnym cudzysłowem cytowane przez silnik dają cudzysłów w cudzysłowie (7.1 zadanie 1, pułapka 1).
- Konsola panelu podglądu pokazuje stare wpisy z chwil, gdy pliki były w połowie zapisane („lerp is not defined", „500") — po przeładowaniu nowych nie przybywa.

### 9.5 Odłożone na fazę 2

- Silnik: diagnoza typowych błędów w zadaniach liczbowych; zadanie liczbowe z kilkoma polami; odwołania do kroków w tekstach (`{{krok:id}}`); `prepare(env)` w pokazach (ciężkie obliczenia raz); unikanie kolizji podpisów; płynne przejście kamery persp ↔ orto; żywe liczby w treści pytania-predykcji; lepszy układ długich wzorów.
- Przejście `env.rng` na niezależne strumienie (wymaga ponownego doboru ziaren domyślnych czterech lekcji).
- Uruchamianie kodu ze ściąg z poziomu testów (wymaga Pythona/.NET w teście) i testy DOM silnika (wymagają jsdom).
- Lekcje 2.1, 2.4, 2.7, 7.1 mogą uprościć obejścia, korzystając z nowości silnika (lista w `docs/PISANIE-LEKCJI.md`, blok „Dodane po przeglądzie silnika"); 2.4 i 7.1 częściowo już to zrobiły.
- Wszystko spoza zakresu pilota: narzędzia przekrojowe z rozdz. 6, import CSV, kolejka powtórek, pozostałe lekcje.

## 10. Budowa całego kompendium — stan na koniec 2026-11-11

Po pilocie użytkownik polecił budować całość bez czekania na feedback („leć z całym narzędziem”). Praca została **zatrzymana na jego prośbę przed częścią 2** („koniec na dziś”). Nic nie działa w tle; wszystko jest zacommitowane lokalnie na gałęzi `main` (nic nie jest wypchnięte).

### 10.1 Ustalenia użytkownika (obowiązują dalej)

- Podagenci na Opusie z wysiłkiem `medium`; model główny tylko zleca, nadzoruje i sprawdza.
- Jedna kontrola na partię lekcji (jeden recenzent na modelu głównym), potem poprawki.
- Bez kodu C# w nowych lekcjach: ściągi mają tylko Python i SQL (BigQuery). Pole `Sheet.csharp` jest opcjonalne.
- Praca zapisywana na bieżąco: commit co 10 minut (pętla w tle) plus commit po każdej partii.
- Komputer wyłącza się (BSOD CLOCK_WATCHDOG_TIMEOUT) przy kilkunastu agentach naraz. Limit: **4 agentów łącznie**, testy w najwyżej 2 procesach (`maxWorkers: 2` w `vite.config.ts`), serwer deweloperski tylko na życzenie.

### 10.2 Co jest gotowe

- **Lekcje:** pilot (2.1, 2.4, 2.7, 7.1) oraz **część 0 w całości (0.1–0.5)** — zbudowane, sprawdzone, poprawione (43 z 44 zgłoszeń recenzenta). `tsc` czysty, testy lekcji i słownika zielone.
- **Biblioteki, fala A:** `src/stats/special.ts`, `dist.ts`, `describe.ts`, `estimate.ts`, `generators.ts`, `sequences.ts`; `src/world/space.ts`, `trajectories.ts`, `events.ts`, `telemetry.ts`, `timeline.ts`, `selection.ts`. Każdy moduł ma na górze „SPIS FUNKCJI”.
- **Narzędzie kontroli:** `tests/tools/` (opis w `tests/tools/README.md`): zrzut tekstów lekcji do `.check/teksty/<id>.md` i sito usterek do `.check/sito/<id>.md`.
- **Specyfikacje lekcji** (`docs/specs/<id>.md` + przegląd `czesc-<n>.md`): części 0, 1, 2, 3 kompletne; część 6 w toku (6.1–6.13 napisane, brak reszty i przeglądu); części 4 i 5 zaczęte (4.1–4.2, 5.1–5.8); pozostałe nieruszone.

### 10.3 Następne kroki (w tej kolejności)

1. Budowa lekcji **części 2** (13 lekcji: 2.2, 2.3, 2.5, 2.6, 2.8–2.16; specyfikacje gotowe), potem części 1, 3, 6, dalej według rozdz. 7 planu.
2. Dokończenie specyfikacji (od części 6).
3. Druga fala bibliotek: `src/stats/sampling.ts`, `htest.ts`, `models.ts`, `timeseries.ts`, `causal.ts`, `spatial.ts`, `circular.ts`, `survival.ts` — potrzebna przed częściami 5 i 7–12.
4. Życzenia autorów do modułów wspólnych (do zrobienia jednym agentem, gdy żadna partia lekcji nie jest w budowie):
   - `NumericTask.demo` — scena pokazywana przed odpowiedzią (zadanie 1 w 0.5 czeka na rysunek osi);
   - generatory świata: sesje z klasą sprzętu i czasem klatki, pełny wiersz sesji, gracze → sesje → wizyty → próbki → zdarzenia (teraz lokalnie w `model.ts` lekcji 0.1–0.3);
   - `src/world/index.ts` nie eksportuje nowych modułów;
   - wzór z jednym składnikiem powtarza liczbę („= 20,6 = 20,6”); tabela-nakładka z lewej strony albo pasem u dołu; kreski pośrednie na osi logarytmicznej; `histogramPeaks` w `describe.ts`;
   - sito: numery lekcji w nawiasie, numery wersji i identyfikatory brane za źle zapisane liczby; `expectArithmetic` nie czyta wyniku w procentach.
5. Usterki pilota wskazane przez sito, nieobejrzane: 2.1 — tytuł osi częstości poza lewą krawędzią sceny, pięć animowanych kroków bez zdania zapowiedzi; 7.1 — podpis rzędu „przed” poza kadrem, tytuł histogramu w piaskownicy nachodzi na jednostkę.
6. Strona startowa nadal wymienia tylko lekcje pilota; nagłówek aplikacji ma dopisek „pilot”.

### 10.4 Jak wznowić

Skrypty przepływów leżą poza repozytorium, w katalogu sesji Claude (`workflows/scripts/`): `kompendium-produkcja.js` (budowa → kontrola → poprawki; argumenty `label`, `lessons`, `batchSize`, `limit`), `kompendium-specyfikacje-wf_11a12f6c-a83.js` (wznawiany przez `resumeFromRunId: 'wf_11a12f6c-a83'`), `kompendium-fundament-2-wf_4088b0c0-e68.js` (`wave: 'B'`). Jeśli ich nie ma, wystarczą: `docs/specs/`, `docs/PISANIE-LEKCJI.md`, `tests/tools/README.md` i lekcje części 0 jako wzorzec.

Po awarii komputera: przeszukać `src`, `tests`, `docs` pod kątem plików pustych lub wypełnionych bajtami zerowymi, zrobić commit, uruchomić pętlę zapisu, wznowić przerwane przepływy.

### 10.5 Niesprawdzone

- Lekcji 0.1–0.5 nikt nie oglądał w przeglądarce: sprawdzone są teksty, rachunki i układ podpisów w testach, nie rzeczywisty wygląd.
- SQL ze ściąg nie był uruchamiany.
- Pełnego zestawu testów (`npm test`) nie uruchamiałem po części 0 — tylko testy lekcji 0.1–0.5, 7.1, test dymny i test słownika.

### 10.6 Postęp 2026-11-12 – 11-15 (dopisane na bieżąco)

- **Życzenia autorów (pkt 4 z 10.3) zrobione** (commit 6183b63): `NumericTask.demo`, nakładki `placement`, kreski osi log, pomocniki odmiany i list w `format.ts`, `src/engine/pixels.ts`, `src/world/sessionLog.ts`, `histogramPeaks`, strona startowa ze wszystkimi lekcjami. Opis w `docs/PISANIE-LEKCJI.md` („Dodane po części 0”). Pełny zestaw testów zielony (2121).
- **Część 2 gotowa** (commit 80968fe): 2.2–2.16 zbudowane, skontrolowane partiami, poprawione. `tsc` czysty, testy 2.x + dymny + słownik zielone (1168).
- **Zatrzymane na prośbę użytkownika 2026-11-16 ok. 14:40** (nic nie działa w tle, stan zacommitowany):
  - **Część 1:** autorzy zbudowali 1.1–1.7 (status „gotowa”, każda z testem), ale **żadna nie przeszła jeszcze kontroli partii**. 1.8 jest niedokończona (brak `glossary.ts`, 2 błędy tsc w `lesson.ts`/`sandbox.ts`), 1.9 ma tylko `model.ts`. 1.10–1.16 nieruszone.
  - **Fala B bibliotek:** gotowe `sampling.ts`, `htest-*.ts` (części 7–8), `models.ts`, `timeseries.ts`, `causal.ts`, każdy z testami. Ostatni moduł (`spatial.ts`, `circular.ts`, `survival.ts`) przerwany w trakcie: są `circular.ts` i `survival.ts`, nie ma `spatial.ts` ani ich testów.
  - **Specyfikacje:** części 0–7 kompletne, część 8 doszła do 8.D6; dalej 8 (E–J), 10, 11, 9, 12, 13.
- **2026-11-16 po południu — wznowione na prośbę użytkownika z limitem 6 agentów** (próba; wcześniej 4): produkcja części 1 `limit: 4`, fala B `limit: 1`, specyfikacje `limit: 1`. Jeśli wrócą BSOD-y, cofnąć do 4.
- **Fala B bibliotek ukończona** (commit 530ad6f): `sampling.ts`, `htest*.ts`, `models.ts`, `timeseries.ts`, `causal.ts`, `spatial.ts`, `circular.ts`, `survival.ts`; testy `tests/stats` zielone (927). Zwolnione miejsce: budowa **części 3** (`label: 'część 3'`, `limit: 1`, przebieg `wf_446011f8-567`).
- **Podniesione do 8 agentów** (polecenie użytkownika, próba obciążenia procesora): dołożona budowa **części 6** (`label: 'część 6'`, `limit: 2`, przebieg `wf_e77081b8-c0b`). Zapis automatyczny co **5 minut**.
- **Koniec dnia 2026-11-16 ok. 22:10 — zatrzymane na prośbę użytkownika** (nic nie działa w tle, stan zacommitowany). 8 agentów działało stabilnie (procesor 16–54%, ok. 8 GB RAM wolne, bez awarii).
  - **Część 1:** zbudowane 1.1–1.13 (każda z testem). Kontrola partii 1.1–1.5 zrobiona (1.4 „dobra”, reszta „do poprawek”: 9/6/7/8 zgłoszeń); **poprawki tej partii przerwane w trakcie** — po wznowieniu agent poprawek zacznie od nowa (część zmian może już być w plikach). 1.14 bez `glossary.ts`, 1.15 niedokończona (3 błędy tsc w `lesson.ts`), 1.16 ledwo zaczęta. Kontrola 1.6–1.10 i dalszych jeszcze nie ruszyła.
  - **Część 3:** zbudowana 3.1; reszta nieruszona. Przebieg `wf_446011f8-567` (`label: 'część 3'`, `limit: 1`).
  - **Część 6:** zbudowane 6.1 i 6.2; reszta nieruszona. Przebieg `wf_e77081b8-c0b` (`label: 'część 6'`, `limit: 2`).
  - **Specyfikacje:** część 8 doszła do 8.F1.
  - Na wznowienie (8 agentów): część 1 `limit: 4`, część 3 `limit: 1`, część 6 `limit: 2`, specyfikacje `limit: 1`; listy lekcji jak przy pierwszym uruchomieniu (z `docs/PLAN.md`); pętla zapisu co 5 minut.
- **2026-11-17 — wznowione na prośbę użytkownika z 10 agentami** (próba): część 1 `limit: 4`, część 3 `limit: 2`, część 6 `limit: 3`, specyfikacje `limit: 1`; zapis co 5 minut. Przy BSOD zejść do 8 (sprawdzone stabilne).
- **Część 1 gotowa** (commit 4974937): 1.1–1.16 po kontroli i poprawkach; testy 1.x + dymny + słownik zielone (1335). Ujednolicone hasła „efekt składu” (1.14/2.5) i „średnia bieżąca” (1.1/2.14).
  - Odłożone z kontroli części 1: schemat tabel SQL do ujednolicenia (`klasa_sprzetu` kody kontra tekst; `sesja_id` kontra `sesja`; czas klatki w `projekt.stacja.klatki`); specyfikacje 1.8, 1.11, 1.12, 1.16 mają nieaktualne liczby/odsyłacze (lekcje są poprawione); życzenia autorów: generator „czas klatki z długim ogonem” w `src/world`, percentyle „najbliższe miejsce” i PERCENTILE.EXC w `describe.ts`, `crossfade` w `anim.ts`, test dymny odporny na jeden niedokończony folder.
- W zwolnione miejsca: budowa **części 5** (`wf_5649d8b0-494`, `limit: 2`) i **części 4** (`wf_8984b403-9df`, `limit: 2`). Razem 10 agentów: 1 (specyfikacje) + 2 (część 3) + 3 (część 6) + 2 + 2.
- **Koniec dnia 2026-11-17 ok. 20:50 — zatrzymane na prośbę użytkownika** (nic nie działa w tle, stan zacommitowany). 10 agentów działało bez awarii.
  - **Część 3:** zbudowane 3.1–3.5 (bez kontroli); 3.6 niedokończona (4 błędy tsc w `lesson.ts`, tymczasowy `tests/lessons/3.6.probe.test.ts` do usunięcia), 3.7 ledwo zaczęta. Przebieg `wf_446011f8-567`.
  - **Część 6:** zbudowane 6.1–6.8 (bez kontroli — kontrola partii czeka w kolejce za autorami); 6.9 i 6.10 zaczęte. Przebieg `wf_e77081b8-c0b`.
  - **Części 4 i 5:** dopiero uruchomione, nic jeszcze nie powstało. Przebiegi `wf_8984b403-9df` (część 4) i `wf_5649d8b0-494` (część 5).
  - **Specyfikacje:** część 8 doszła do 8.H1 (54 pliki, przeglądy A–B, C–E, F–G).
  - Na wznowienie (10 agentów): część 3 `limit: 2`, część 6 `limit: 3`, część 5 `limit: 2`, część 4 `limit: 2`, specyfikacje `limit: 1`; listy lekcji z `docs/PLAN.md` (poziom R → „rdzeń”, P → „pogłębienie”, D → „dodatek”); pętla zapisu co 5 minut.
- **2026-11-18 — wznowione na prośbę użytkownika z 11 agentami:** część 3 `limit: 2`, część 6 `limit: 3`, część 5 `limit: 3`, część 4 `limit: 2`, specyfikacje `limit: 1`; zapis co 5 minut. Przy BSOD zejść do 10 (sprawdzone stabilne).
- **Zatrzymane 2026-11-18 ok. 22:15 na prośbę użytkownika** (nic nie działa w tle, stan zacommitowany). 11 agentów działało bez awarii.
  - **Część 3:** zbudowane 3.1–3.8. Kontrola 3.1–3.5 zrobiona (3.1, 3.2, 3.5 „dobra”; 3.3 — 10 zgłoszeń, 3.4 — 2), **poprawki jeszcze nie ruszyły**. 3.9 i 3.10 niedokończone (błędy tsc w `lesson.ts`). Przebieg `wf_446011f8-567`.
  - **Część 6:** zbudowane 6.1–6.13. Kontrola 6.1–6.5 zrobiona (6.4 „dobra”; 6.1–6.3, 6.5 „do poprawek”, razem 19 zgłoszeń), poprawki jeszcze nie ruszyły. 6.14 niedokończona (błędy tsc). Przebieg `wf_e77081b8-c0b`.
  - **Część 5:** zbudowane 5.1–5.5, 5.6 prawie (pliki i test są). Bez kontroli. Przebieg `wf_5649d8b0-494`.
  - **Część 4:** zbudowane 4.1–4.4; 4.5 i 4.6 zaczęte. Bez kontroli. Przebieg `wf_8984b403-9df`.
  - **Specyfikacje:** część 8 doszła do 8.I3 (64 pliki); zostały 8.I (reszta), 8.J i przegląd, potem części 10, 11, 9, 12, 13.
  - Na wznowienie: jak 2026-11-18 (11 agentów: 3 → `limit: 2`, 6 → 3, 5 → 3, 4 → 2, specyfikacje → 1), pętla zapisu co 5 minut.
- **2026-11-18 — dopisana część 14 „Uzupełnienia analityka”** (prośba użytkownika; 25 lekcji, 14.1–14.25): segmentacja (k-średnich, PCA, czy segmenty są prawdziwe), braki danych (mechanizmy, uzupełnianie), metryki z zerami, kohorty, LTV, ranking małych grup (empiryczny Bayes), efekty sieciowe, modele predykcyjne (odejście, ROC/AUC, kalibracja, regularyzacja, drzewa, przeciek danych), wartości skrajne, eksperymenty A/B (od początku do końca, efekt nowości, efekty zróżnicowane, bandyci), prognozowanie (prognozy, ocena na historii, obciążenie serwerów), metaanaliza. Zmienione: `docs/PLAN.md` (rozdz. 5 i 7), `src/lessons/registry.ts`, `tests/registry.test.ts` (razem 278 pozycji).
  - Skrypt specyfikacji ma nowy zakres `14` (po części 13); wznowienie przebiegu `wf_11a12f6c-a83` obejmie go automatycznie.
  - Skrypt bibliotek ma **falę C** (`{wave:'C', limit:…}`, 3 agentów): `cluster.ts` + `predict.ts`; `missing.ts` + `shrink.ts` + `extremes.ts`; `experiments.ts` + `forecast.ts` + `meta.ts` + `src/world/players.ts`. Uruchomić przed budową części 14 (najlepiej wcześniej, w wolnym miejscu).
- **2026-11-20 — oszczędzanie tokenów i przyspieszenie (polecenie użytkownika: pkt 2–5):**
  - Pomiar z zapisów agentów: autorzy lekcji zużywają ok. 85% tokenów (ok. 140 wywołań narzędzi i ok. 20 mln tokenów odczytu z pamięci podręcznej na lekcję), kontrola ok. 8%, poprawki ok. 6%. Przerywanie w trakcie budowy dublowało starty autorów (część 1: 33 starty na 16 lekcji).
  - **`docs/KARTA-AUTORA.md`** (commit 69d978b): jedyny dokument czytany przez autora zamiast ok. 20 plików; dyscyplina pracy (test ≤ 3 razy z `--reporter=agent`, tsc ≤ 2 razy z filtrem, kontrola raz), lista kontrolna z ok. 180 zgłoszeń recenzentów, ustalenia spójności (SQL: `sesja_id`, `uzytkownik`, `klasa_sprzetu` INT64 0/1/2, strefy małymi literami; odchylenie przez n w opisie danych, przez n − 1 przy szacowaniu; tolerancje zadań; predykcje).
  - **Nowy skrypt produkcji `kompendium-produkcja-2.js`** (katalog skryptów sesji): kolejka z pierwszeństwem (poprawki > kontrole > budowy); autorzy lekcji `P`/`D` na Sonnecie (high), `R` na Opusie (medium); autor czyta kartę; argumenty `built` (lekcje zbudowane wcześniej — budowa pomijana) i `checkFiles` (kontrole zrobione wcześniej, w `.check/kontrole/kontrola-<id>.json` — od razu poprawki). Stary skrypt `kompendium-produkcja.js` zostaje tylko do wglądu.
  - Na wznowienie części 3–6 nowym skryptem: część 3 `built: 3.1–3.8`, `checkFiles: {'3.1': '.check/kontrole/kontrola-3.1.json'}`; część 4 `built: 4.1–4.4`; część 5 `built: 5.1–5.5`; część 6 `built: 6.1–6.13`, `checkFiles: {'6.1': '.check/kontrole/kontrola-6.1.json'}`. (`.check/` jest poza gitem — gdyby plików zabrakło, kontrole się powtórzą.)
  - **Szablon karty testu gotowy** (commit 94058ee): `src/engine/testCard/` (`buildTestCard`, nakładka karty w stałej rezerwie 290×330 px, pasy sceny liczone z pikseli, `cardLayoutProblems` pilnuje, żeby nic nie wchodziło pod nakładkę), `docs/KARTA-TESTU.md`, karta wzorcowa **8.B3** (t Welcha; zbudowana, przed kontrolą — przy budowie części 8 podać ją w `built`). Obejrzane w przeglądarce przy 1440×900: nakładka nie zasłania sceny. Drobiazg do kontroli: podpis pod osią symulacji w ostatnich krokach lekko ucięty u dołu kadru. Skrypt v2 sam podsuwa autorom kart `docs/KARTA-TESTU.md`.
- **2026-11-20 — wznowione skryptem v2 (11 agentów):** część 3 `wf_bdde978a-f6d` (`limit: 2`), część 6 `wf_3f94b9c7-760` (3), część 5 `wf_7623b7c7-967` (3), część 4 `wf_c60cf210-49b` (2), specyfikacje `wf_11a12f6c-a83` (1). Wznawianie przebiegu: cache działa tylko do pierwszego zmienionego/nowego wywołania w kolejności — przy przerwie lepiej uruchomić skrypt v2 od nowa z aktualnymi `built`/`checkFiles` niż liczyć na `resumeFromRunId`.
- **Zatrzymane 2026-11-20 ok. 13:35 — limit tygodniowy 99%** (polecenie użytkownika: stop przy 99%; reset 2026-11-21 ok. 19:00). Nic nie działa w tle, stan zacommitowany.
  - **Część 3:** 3.1–3.5 **gotowe** (kontrola + poprawki); zbudowane 3.6–3.10 (bez kontroli); 3.11, 3.12 zaczęte.
  - **Część 6:** 6.1–6.5 **gotowe**; zbudowane 6.6–6.14; kontrola 6.6–6.10 zrobiona (`.check/kontrole/kontrola-6.6.json`, 29 zgłoszeń), poprawki przerwane.
  - **Część 5:** zbudowane 5.1–5.7; kontrola 5.1–5.5 zrobiona (`.check/kontrole/kontrola-5.1.json`, 35 zgłoszeń), poprawki przerwane; 5.8, 5.9 zaczęte.
  - **Część 4:** zbudowane 4.1–4.6; 4.7, 4.8 zaczęte.
  - **Specyfikacje:** część 8 kompletna (do 8.J1); część 10 w toku.
  - **Wznowienie skryptem v2 (od nowa, nie `resumeFromRunId`):** lekcje GOTOWE pomiń w liście `lessons` (inaczej poprawki się powtórzą).
    - część 3: `lessons` 3.6–3.20, `built` 3.6–3.10;
    - część 6: `lessons` 6.6–6.14, `built` 6.6–6.14, `checkFiles: {'6.6': '.check/kontrole/kontrola-6.6.json'}` (partia 6.11–6.14 dostanie zwykłą kontrolę);
    - część 5: `lessons` 5.1–5.24, `built` 5.1–5.7, `checkFiles: {'5.1': '.check/kontrole/kontrola-5.1.json'}`;
    - część 4: `lessons` 4.1–4.20, `built` 4.1–4.6;
    - specyfikacje: `resumeFromRunId: 'wf_11a12f6c-a83'`, `{limit:1}`.
- **2026-11-22 — wznowione na 12 agentach (skrypt v2):** część 3 `wf_cc86afc2-6ee` (3), część 6 `wf_4327c176-2d0` (3), część 5 `wf_02b64c3a-f0d` (3), część 4 `wf_080e84c4-9cc` (2), specyfikacje `wf_11a12f6c-a83` (1). Limit tygodniowy na starcie 1% (reset 28.11 ok. 19:00); pilnowany co 30 min, stop przy 99%.
- **Część 6 gotowa** (commit 44beca0): 6.1–6.14 po kontroli i poprawkach; testy 6.x + słownik zielone (436). W jej miejsce: **część 7** (7.2–7.14) `wf_bd88f6f1-ab8` (`limit: 3`).
- **Zatrzymane 2026-11-22 ok. 22:22 — limit 5-godzinny 99%** (reset 23.11 ok. 02:10; automatyczne wznawianie wyłączone na prośbę użytkownika 2026-11-23 — wznawiać tylko na polecenie). Tygodniowy 18%.
  - Gotowe (kontrola + poprawki): 3.1–3.10, 4.1–4.5, 5.1–5.5, 6.1–6.14 (część 6 w całości), plus wcześniejsze. Razem 72 lekcje.
  - Zbudowane, przed kontrolą: 3.11–3.15, 4.6–4.9, 5.6–5.14 (kontrola 5.6–5.10 zrobiona: `.check/kontrole/kontrola-5.6.json`, poprawki przerwane), 7.2–7.4, 8.B3.
  - Specyfikacje: część 10 kompletna; część 11 w toku (6 z 17).
  - Wznowienie skryptem v2: część 3 `lessons` 3.11–3.20, `built` 3.11–3.15; część 4 `lessons` 4.6–4.20, `built` 4.6–4.9; część 5 `lessons` 5.6–5.24, `built` 5.6–5.14, `checkFiles: {'5.6': '.check/kontrole/kontrola-5.6.json'}`; część 7 `lessons` 7.2–7.14, `built` 7.2–7.4; specyfikacje `resumeFromRunId: 'wf_11a12f6c-a83'`.
- **2026-11-23 — wznowione na 12 agentach:** część 3 `wf_71cbefd6-875` (3), część 4 `wf_96b2d0ae-833` (2), część 5 `wf_3ec33008-5e8` (3), część 7 `wf_6e0c6303-69b` (3), specyfikacje `wf_11a12f6c-a83` (1). Limity na starcie: 5-godzinny 1%, tygodniowy 20%. Stan przebiegu: `python <scratchpad>/stan.py 3=<runId> …` (skrypt w katalogu roboczym sesji; zapisuje kontrole do `.check/kontrole`).
- **Zatrzymane 2026-11-23 ok. 15:45 — limit 5-godzinny 99%** (reset ok. 20:40; tygodniowy 37%). Nie wznawiać bez polecenia.
  - Gotowe (kontrola + poprawki): części 0, 1, 2, 6 w całości; 3.1–3.15; 4.1–4.5; 5.1–5.15; 7.1–7.6. Razem 92 lekcje.
  - Zbudowane, przed kontrolą: 3.16–3.19; 4.6–4.14 (kontrola 4.6–4.10 zrobiona: `.check/kontrole/kontrola-4.6.json`, poprawki przerwane); 5.16–5.18; 7.7–7.10; 8.B3.
  - Specyfikacje: część 11 kompletna; część 9 w toku (7 z 13).
  - Wznowienie skryptem v2: część 3 `lessons` 3.16–3.20, `built` 3.16–3.19; część 4 `lessons` 4.6–4.20, `built` 4.6–4.14, `checkFiles: {'4.6': '.check/kontrole/kontrola-4.6.json'}`; część 5 `lessons` 5.16–5.24, `built` 5.16–5.18; część 7 `lessons` 7.7–7.14, `built` 7.7–7.10; specyfikacje `resumeFromRunId: 'wf_11a12f6c-a83'`.
- **2026-11-23 wieczorem — wznowione na 12 agentach:** część 3 `wf_1fd5ab40-c7c` (2), część 4 `wf_3681321e-6a4` (3), część 5 `wf_f6856687-04f` (2), część 7 `wf_754bde4e-84c` (2), **część 8 na szablonie** `wf_0317f4f1-272` (2; 8.B3 w `built`), specyfikacje `wf_11a12f6c-a83` (1). Tygodniowy na starcie 37%.
- **Zatrzymane 2026-11-23 ok. 23:10 — limit 5-godzinny 100%** (reset 24.11 ok. 03:00; tygodniowy 53%). Na prośbę użytkownika komputer wyłączony po zapisie. Nie wznawiać bez polecenia.
  - Gotowe (kontrola + poprawki): części 0, 1, 2, **3**, 6 w całości; 4.1–4.10; 5.1–5.15; 7.1–7.11. Razem 107 lekcji.
  - Zbudowane, przed kontrolą lub poprawkami: 4.11–4.19 (kontrola 4.11–4.15: `.check/kontrole/kontrola-4.11.json`, poprawki przerwane); 5.16–5.23 (kontrola 5.16–5.20: `kontrola-5.16.json`, poprawki przerwane); 7.12–7.14; 8.A1–8.A4, 8.B3. W toku przerwane: 4.20, 5.24, 8.A5, 8.A6.
  - Specyfikacje: części 9 i 12 kompletne (24 pliki); dalej 13 i 14.
  - Wznowienie skryptem v2: część 4 `lessons` 4.11–4.20, `built` 4.11–4.19, `checkFiles: {'4.11': '.check/kontrole/kontrola-4.11.json'}`; część 5 `lessons` 5.16–5.24, `built` 5.16–5.23, `checkFiles: {'5.16': '.check/kontrole/kontrola-5.16.json'}`; część 7 `lessons` 7.12–7.14, `built` 7.12–7.14; część 8 `lessons` cała tabela 8.A1–8.J1, `built` 8.A1–8.A4 i 8.B3; specyfikacje `resumeFromRunId: 'wf_11a12f6c-a83'`. Wolne miejsca: część 10 albo 11 (specyfikacje gotowe), fala C bibliotek (`{wave:'C'}`).
- **2026-11-24 — wznowione na 12 agentach:** część 4 `wf_d6880b41-e40` (2), część 5 `wf_e2a12892-2b2` (2), część 7 `wf_b59079d4-ef2` (1), część 8 `wf_940c2c77-18d` (3), **część 10** `wf_e36e821d-76a` (2), **fala C bibliotek** `wf_2d5c5824-4c9` (1), specyfikacje `wf_11a12f6c-a83` (1). Tygodniowy na starcie 57%.
- **Część 7 gotowa** (7.1–7.14 po kontroli i poprawkach; testy 7.x zielone — test 7.10 bywa za wolny przy pełnym obciążeniu, sam przechodzi). W jej miejsce **część 11** `wf_fe762c35-260` (`limit: 1`).
- **Część 4 gotowa** (4.1–4.20; testy 4.x zielone, 699). W jej miejsce **część 9** `wf_d9706aff-38f` (`limit: 2`).
- **Zatrzymane 2026-11-24 ok. 21:00 — limit 5-godzinny 100%** (reset 25.11 ok. 00:50; tygodniowy 73% → do resetu 28.11 starczy na ok. 1,5 okna). Nie wznawiać bez polecenia.
  - Gotowe: części 0–7 w całości (129 lekcji) + 8.A1–8.A5 = **134**. Biblioteki: wszystkie trzy fale gotowe.
  - Zbudowane, przed kontrolą: 8.A6–8.A8, 8.B1–8.B3; 10.1–10.5; 11.1–11.2; 9.1–9.2.
  - Specyfikacje: część 13 kompletna; część 14 w toku (8 z 25).
  - Wznowienie skryptem v2: część 8 `lessons` 8.A6–8.J1 (bez 8.A1–8.A5), `built` 8.A6, 8.A7, 8.A8, 8.B1, 8.B2, 8.B3; część 10 `lessons` 10.1–10.8, `built` 10.1–10.5; część 11 `lessons` 11.1–11.17, `built` 11.1–11.2; część 9 `lessons` 9.1–9.13, `built` 9.1–9.2; specyfikacje `resumeFromRunId: 'wf_11a12f6c-a83'`. Wolne miejsca: część 12 (specyfikacje gotowe).
- **2026-11-25 — wznowione na 12 agentach (stop przy 90% limitu 5-godzinnego, potem wyłączenie komputera):** część 8 `wf_fccdad3a-d97` (3), część 10 `wf_429d01b7-3e4` (2), część 11 `wf_5101a6d1-a92` (2), część 9 `wf_4140189b-a19` (2), **część 12** `wf_759a377d-895` (2), specyfikacje `wf_11a12f6c-a83` (1). Tygodniowy na starcie 74%.
- **Zatrzymane 2026-11-25 ok. 07:30 — limit 5-godzinny 59% (próg użytkownika 60%)**; tygodniowy 83% (reset 28.11 ok. 19:00). Komputer wyłączony na prośbę użytkownika. Nie wznawiać bez polecenia.
  - Gotowe: części 0–7 w całości, 8.A1–8.A5, 10.1–10.4 = **138**.
  - Zbudowane, przed kontrolą lub poprawkami: 8.A6–8.A8, 8.B1–8.B5 (kontrola 8.A6–8.B2 zrobiona: `.check/kontrole/kontrola-8.A6.json`, poprawki nie ruszyły); 10.5–10.6; 11.1–11.4; 9.1–9.4; 12.1–12.2.
  - Specyfikacje: część 14 w toku (19 z 25).
  - Wznowienie skryptem v2: część 8 `lessons` 8.A6–8.J1, `built` 8.A6, 8.A7, 8.A8, 8.B1, 8.B2, 8.B3, 8.B4, 8.B5, `checkFiles: {'8.A6': '.check/kontrole/kontrola-8.A6.json'}`; część 10 `lessons` 10.5–10.8, `built` 10.5, 10.6; część 11 `lessons` 11.1–11.17, `built` 11.1–11.4; część 9 `lessons` 9.1–9.13, `built` 9.1–9.4; część 12 `lessons` 12.1–12.11, `built` 12.1, 12.2; specyfikacje `resumeFromRunId: 'wf_11a12f6c-a83'`.
- **2026-11-25 wieczorem — wznowione na 12 agentach (stop przy 95% tygodniowego / 99% sesji):** część 8 `wf_45f28f14-d1b` (3), część 10 `wf_60b2ca72-1a9` (2), część 11 `wf_0f6ddd21-3cc` (2), część 9 `wf_f79d3ccc-325` (2), część 12 `wf_f37ea975-94a` (2), specyfikacje `wf_11a12f6c-a83` (1). Tygodniowy na starcie 85%.
- **Zatrzymane 2026-11-25 ok. 21:25 — limit tygodniowy 95% (próg użytkownika)**; 5-godzinny 59%. Reset tygodniowego: pt 28.11 ok. 19:00. Nie wznawiać bez polecenia.
  - Gotowe: części 0–7 w całości, 8.A1–8.B2, 10.1–10.4 = **143**.
  - Zbudowane, przed kontrolą: 8.B3–8.B9; 10.5–10.8; 11.1–11.6; 9.1–9.7; 12.1–12.4 (kontrole tych partii były w toku — przerwane, trzeba je zrobić od nowa).
  - **Specyfikacje kompletne** (274 pliki + przeglądy, w tym cała część 14).
  - Wznowienie skryptem v2: część 8 `lessons` 8.B3–8.J1, `built` 8.B3–8.B9; część 10 `lessons` 10.5–10.8, `built` 10.5–10.8; część 11 `lessons` 11.1–11.17, `built` 11.1–11.6; część 9 `lessons` 9.1–9.13, `built` 9.1–9.7; część 12 `lessons` 12.1–12.11, `built` 12.1–12.4. Wolne miejsca: część 13 i 14 (specyfikacje i biblioteki gotowe), potem narzędzia przekrojowe.
- **2026-11-26 — krótka sesja przerwana zamknięciem aplikacji** (nic się nie zakończyło). **2026-11-28 ok. 19:05 — wznowione po resecie tygodniowym (0%) na 12 agentach:** część 8 `wf_721906b7-95f` (3), część 10 `wf_8b9d5ca7-232` (1), część 9 `wf_5ba2611b-1cc` (2), część 11 `wf_f0f00861-feb` (2), część 12 `wf_a22a44c8-b52` (2), **część 13** `wf_3070a0ef-8ad` (2). Stop przy 99% któregokolwiek limitu.
- **2026-11-28 ok. 19:45 — sesja z 19:05 przerwana po kilku minutach (zbudowane 11.7 i 12.5); wznowione na 8 agentach (polecenie użytkownika):** część 8 `wf_9cfb5442-2d3` (2), część 10 `wf_15e987e2-563` (1), część 9 `wf_f057eba4-dcf` (2), część 11 `wf_22d0fdc6-7a3` (1), część 12 `wf_57776878-997` (1), część 13 `wf_bef0464b-ffb` (1). Argumenty jak w poprzednim wpisie, `built` części 11 do 11.7, części 12 do 12.5. Limit 5-godzinny na starcie 30%, tygodniowy 5%.
- **Część 10 gotowa** (10.1–10.8; testy 10.x i słownika zielone, 267). Odłożone: zdanie w specyfikacji 10.7; reguła sita w `tests/tools/lessonLint.ts` nie pomija drugiego numeru lekcji po „i” („lekcje 8.G7 i 11.7”). W jej miejsce **część 14** `wf_4d5b043f-20e` (`limit: 1`, kolejność: najpierw 11 lekcji `R`, potem `P`, na końcu 14.21).
- **Zatrzymane 2026-11-28 ok. 20:40 — limit 5-godzinny 98% (próg 99%)**; tygodniowy 16% (reset pt 5.12 ok. 19:00, 5-godzinny o 00:00). Nie wznawiać bez polecenia.
  - Gotowe (kontrola + poprawki): części 0–7 i **10** w całości, 8.A1–8.B7, 9.1–9.5, 11.1–11.5 = **162**. Testy gotowych lekcji z tej sesji i słownika zielone (516).
  - Zbudowane, przed kontrolą lub poprawkami: 8.B8–8.B13 (kontrola 8.B8–8.B12 przerwana); 9.6–9.9; 11.6–11.8; 12.1–12.6 (kontrola 12.1–12.4 zrobiona: `.check/kontrole/kontrola-12.1.json`, poprawki przerwane w połowie); 13.1–13.2. Przerwane w trakcie budowy: 8.B14, 9.10, 9.11, 11.9, 13.3, 14.1.
  - Wznowienie skryptem v2 (listy lekcji z tytułami: poprzednie wpisy; część 14 w kolejności R → P → D jak przy starcie): część 8 `lessons` 8.B8–8.J1, `built` 8.B8–8.B13; część 9 `lessons` 9.6–9.13, `built` 9.6–9.9; część 11 `lessons` 11.6–11.17, `built` 11.6–11.8; część 12 `lessons` 12.1–12.11, `built` 12.1–12.6, `checkFiles: {'12.1': '.check/kontrole/kontrola-12.1.json'}`; część 13 `lessons` 13.1–13.S6, `built` 13.1, 13.2; część 14 `lessons` cała (R → P → D), bez `built`. Gotowe argumenty: `scratchpad/ostatnie_args.json` (może zniknąć) — w razie braku odtworzyć z rejestru.
- **2026-11-29 00:02 — projekt przeniesiony na inny komputer (`E:\Analityka\kompendium-statystyki\kompendium-statystyki`); wznowione na 8 agentach z automatycznym wznawianiem po każdym resecie limitu 5-godzinnego (polecenie użytkownika).** Skrypt: `.check/workflow/kompendium-produkcja-2.js` (kopia ze ścieżkami E:). Przebiegi: część 8 `wf_b1776b06-20b` (2), część 9 `wf_6e225432-b2e` (2), część 11 `wf_d56a287a-4f4` (1), część 12 `wf_ce15dbaf-17a` (1), część 13 `wf_765a5046-7f5` (1), część 14 `wf_f568b15d-c57` (1). Argumenty jak we wpisie wyżej.
- **Zatrzymane 2026-11-29 01:37 — limit 5-godzinny 98%**; tygodniowy 33%. Automatyczne wznowienie po resecie o 05:00.
  - Gotowe: części 0–7 i 10 w całości, 8.A1–8.B12, 9.1–9.10, 11.1–11.5, 12.1–12.4 = **176**.
  - Zbudowane, przed kontrolą lub poprawkami: 8.B13–8.C4 (kontrola 8.B13–8.C2 przerwana); 9.11–9.13 (kontrola: `kontrola-9.11.json`, poprawki przerwane); 11.6–11.10; 12.5–12.9 (kontrola 12.5–12.8 przerwana); 13.1–13.4, 13.S1 (kontrola: `kontrola-13.1.json`), 13.S2 (status „częściowa” tylko z powodu limitu uruchomień tsc; pliki i testy kompletne); 14.1, 14.4, 14.6, 14.7. Przerwane w budowie: 8.C5, 11.11, 13.S3, 14.9.
  - Wznowienie: część 8 `lessons` 8.B13–8.J1, `built` 8.B13, 8.B14, 8.C0–8.C4; część 9 `lessons` 9.11–9.13, `built` wszystkie, `checkFiles: {'9.11': '.check/kontrole/kontrola-9.11.json'}`; część 11 `lessons` 11.6–11.17, `built` 11.6–11.10; część 12 `lessons` 12.5–12.11, `built` 12.5–12.9; część 13 `lessons` cała, `built` 13.1–13.4, 13.S1, 13.S2, `checkFiles: {'13.1': '.check/kontrole/kontrola-13.1.json'}`; część 14 `lessons` R → P → D, `built` 14.1, 14.4, 14.6, 14.7.
- **2026-11-29 05:02 — automatyczne wznowienie po resecie (8 agentów):** część 8 `wf_325fe396-197` (2), część 9 `wf_70b8fb19-597` (1, tylko poprawki 9.11–9.13), część 11 `wf_f67f7ac4-12d` (1), część 12 `wf_6c7c03d7-761` (1), część 13 `wf_de885654-ca8` (1), część 14 `wf_22a0da65-64b` (2). Argumenty jak we wpisie wyżej.
- **Część 9 gotowa** (9.1–9.13; testy 9.x i słownika zielone, 455). Odłożone do specyfikacji: tytuł i zadanie 3 w `docs/specs/9.13.md`, zadanie 3 w `docs/specs/9.12.md`; życzenia do sita: reguły „${”, „cyfra,cyfra” w `code`, „fmtCount po przyimku”. W jej miejsce **końcówka części 8 osobno** `wf_178219e2-22f` (`limit: 1`, 8.H1–8.J1, najpierw rdzeń). **Uwaga:** główny przebieg części 8 nadal ma 8.H–8.J na liście — przy następnym wznowieniu usunąć je z jego `lessons`.
- **Zatrzymane 2026-11-29 06:27 — limit 5-godzinny 97%**; tygodniowy 49%. Automatyczne wznowienie po resecie o 10:00.
  - Gotowe: części 0–7, 9 i 10 w całości, 8.A1–8.C2, 11.1–11.10, 12.1–12.8, 13.1–13.4, 13.S1, 14.1, 14.4, 14.6, 14.7, 14.9 = **203**.
  - Zbudowane, przed kontrolą lub poprawkami: 8.C3–8.D3 (kontrola 8.C3–8.D2 przerwana); 8.H1, 8.H2, 8.H4; 11.11–11.12; 12.9–12.10; 13.S2–13.S4; 14.11, 14.12, 14.16, 14.18. Przerwane w budowie: 8.D4, 8.H6, 11.13, 12.11, 13.S5, 14.22, 14.23.
  - Wznowienie (8 agentów): część 8 `lessons` 8.C3–8.G7 (**bez H–J**), `built` 8.C3, 8.C4, 8.C5, 8.D1, 8.D2, 8.D3, `limit: 2`; część 8 H–J `lessons` 8.H1, 8.H2, 8.H4, 8.H6, 8.I1, 8.I2, 8.H3, 8.H5, 8.H7, 8.H8, 8.I3, 8.J1, `built` 8.H1, 8.H2, 8.H4; część 11 `lessons` 11.11–11.17, `built` 11.11, 11.12; część 12 `lessons` 12.9–12.11, `built` 12.9, 12.10; część 13 `lessons` 13.S2–13.S6, `built` 13.S2–13.S4; część 14 `lessons` od 14.11 (R → P → D), `built` 14.11, 14.12, 14.16, 14.18, `limit: 2`.
- **2026-11-29 10:02 — automatyczne wznowienie (8 agentów, tygodniowy 49%):** część 8 `wf_68b5c102-161` (2), część 8 H–J `wf_b9f93713-8e0` (1), część 11 `wf_d9333b76-400` (1), część 12 `wf_2ad2cd45-198` (1), część 13 `wf_f23fefb2-102` (1), część 14 `wf_c3b8303d-2c6` (2). Argumenty jak we wpisie wyżej.
- **Część 12 gotowa** (12.1–12.11; testy 12.x i słownika zielone, 344). Karta autora: demo zadania-predykcji widać dopiero po odpowiedzi; w „znajdź błąd” podpowiedź 2 wskazuje najwyżej jeden fragment. W jej miejsce **koniec części 14 osobno** `wf_846ee85b-e15` (`limit: 1`: 14.17, 14.19, 14.20, 14.24, 14.25, 14.21). **Uwaga:** przy następnym wznowieniu usunąć te 6 lekcji z `lessons` głównego przebiegu części 14.
- **Część 13 gotowa** (13.1–13.4 i 13.S1–13.S6; testy 13.x zielone, 285).
- **Zatrzymane 2026-11-29 11:28 — limit 5-godzinny 97%**; tygodniowy 65%. **Automatyczne wznawianie i blokada usypiania WYŁĄCZONE na prośbę użytkownika** — wznowienie ręczne, na polecenie.
  - Gotowe: części 0–7, 9, 10, 12, 13 w całości, 8.A1–8.D2, 11.1–11.10, 14.1, 14.4, 14.6, 14.7, 14.9, 14.11, 14.12, 14.16, 14.18, 14.22 = **221**.
  - Zbudowane, przed kontrolą lub poprawkami: 8.D3–8.D7; 8.H1, 8.H2, 8.H4, 8.H6 (kontrola: `kontrola-8.H1.json`, poprawki nie ruszyły), 8.I1; 11.11–11.16 (kontrola 11.11–11.15 przerwana); 14.2, 14.3, 14.5, 14.23; 14.17. Przerwane w budowie: 8.D8, 8.D9, 8.I2, 14.8, 14.10, 14.19.
  - Do zbudowania: 8.D8–8.G7 (bez H–J) i 8.H3, 8.H5, 8.H7, 8.H8, 8.I2, 8.I3, 8.J1; 11.17; 14.8, 14.10, 14.13, 14.14, 14.15, 14.19, 14.20, 14.24, 14.25, 14.21 — razem 36. Potem 8 narzędzi przekrojowych i przegląd końcowy.
  - Wznowienie (skrypt `.check/workflow/kompendium-produkcja-2.js`): część 8 `lessons` 8.D3–8.G7, `built` 8.D3–8.D7, `limit: 2`; część 8 H–J `lessons` 8.H1, 8.H2, 8.H4, 8.H6, 8.I1, 8.I2, 8.H3, 8.H5, 8.H7, 8.H8, 8.I3, 8.J1, `built` 8.H1, 8.H2, 8.H4, 8.H6, 8.I1, `checkFiles: {'8.H1': '.check/kontrole/kontrola-8.H1.json'}`; część 11 `lessons` 11.11–11.17, `built` 11.11–11.16; część 14 `lessons` 14.23, 14.2, 14.3, 14.5, 14.8, 14.10, 14.13, 14.14, 14.15, `built` 14.23, 14.2, 14.3, 14.5, `limit: 2`; koniec części 14 `lessons` 14.17, 14.19, 14.20, 14.24, 14.25, 14.21, `built` 14.17. Wolne miejsca: narzędzia przekrojowe (rozdz. 6 planu) — trzeba im napisać osobny skrypt.
  - Odłożone z raportów: test dymny ładuje wszystkie lekcje naraz (jedna niedokończona lekcja go wywraca) — życzenie leniwego ładowania; `TableOverlay` bez koloru komórki; reguły sita (numery buildów, „a / b − 1”).
- **2026-11-29 18:23 — wznowione ręcznie na polecenie (8 agentów; limit 5-godzinny już 46% przez inne użycie konta, reset 20:10; tygodniowy 72%; bez autowznawiania):** część 8 `wf_8f170e75-5b2` (3), część 8 H–J `wf_4b42361f-9b3` (1), część 11 `wf_3eee2053-b9e` (1), część 14 `wf_ba6fb36a-c5c` (2), koniec części 14 `wf_4d0069f4-ea3` (1). Argumenty jak we wpisie wyżej (część 8 z `limit: 3`).
- **Zatrzymane 2026-11-29 19:09 — limit 5-godzinny 98%** (reset 20:10); tygodniowy 81% (reset pt 5.12 19:00). Bez autowznawiania — wznowienie ręczne.
  - Gotowe: części 0–7, 9, 10, 12, 13 w całości, 8.A1–8.D7, 8.H1, 8.H2, 8.H4, 8.H6, 11.1–11.15, 14.1, 14.4, 14.6, 14.7, 14.9, 14.11, 14.12, 14.16, 14.18, 14.22 = **235**.
  - Zbudowane, przed kontrolą lub poprawkami: 8.D8–8.E3 (kontrola przerwana); 8.I1, 8.I2; 11.16, 11.17 (kontrola przerwana); 14.2, 14.3, 14.5, 14.8, 14.10, 14.23 (kontrola 14.23–14.8 przerwana); 14.17, 14.19. Przerwane w budowie: 8.E4, 8.F1, 8.H3, 14.13, 14.20.
  - Do zbudowania (26): 8.E4–8.G7, 8.H3, 8.H5, 8.H7, 8.H8, 8.I3, 8.J1; 14.13, 14.14, 14.15, 14.20, 14.24, 14.25, 14.21.
  - Wznowienie: część 8 `lessons` 8.D8–8.G7, `built` 8.D8, 8.D9, 8.E1, 8.E2, 8.E3, `limit: 3`; część 8 H–J `lessons` 8.I1, 8.I2, 8.H3, 8.H5, 8.H7, 8.H8, 8.I3, 8.J1, `built` 8.I1, 8.I2; część 11 `lessons` 11.16, 11.17, `built` obie; część 14 `lessons` 14.23, 14.2, 14.3, 14.5, 14.8, 14.10, 14.13, 14.14, 14.15, `built` 14.23, 14.2, 14.3, 14.5, 14.8, 14.10, `limit: 2`; koniec części 14 `lessons` 14.17, 14.19, 14.20, 14.24, 14.25, 14.21, `built` 14.17, 14.19.
- **2026-11-29 20:57 — wznowione ręcznie na polecenie (8 agentów; limit 5-godzinny 2%, tygodniowy 81%).** Przebiegi: część 8 `wf_2afd4ba3-0e2`, 8 H–J `wf_edb0c486-a66`, część 11 `wf_1550bcb4-3dc`, część 14 `wf_da9d901e-9aa`, koniec części 14 `wf_d48d5b0d-33c`; o 21:20 na miejsce części 11 dołożony ogon 8 G4–G7 `wf_68dcd9ae-4ee`.
- **Zatrzymane 2026-11-29 22:30 — limit 5-godzinny 98%, tygodniowy 97%** (reset tygodniowego pt 5.12 19:00, wcześniej praktycznie nie ma z czego pracować). Bez autowznawiania — wznowienie ręczne. Ostatni zapis `345db21`.
  - Gotowe: części 0–7 i 9–13 w całości, 8.A1–8.E3, 8.H1, 8.H2, 8.H4, 8.H6, 14.1–14.16, 14.18, 14.22, 14.23 = **251** (w tym oknie +16: 11.16, 11.17, 8.D8–8.E3, 14.23, 14.2, 14.3, 14.5, 14.8, 14.10, 14.13, 14.14, 14.15; testy sprawdzone ręcznie).
  - Zbudowane, przed kontrolą lub poprawkami (19): 8.E4, 8.F1–8.F4 (kontrola gotowa: `kontrola-8.E4.json`, poprawki nie ruszyły); 8.F5, 8.G1, 8.G2, 8.G4, 8.G5; 8.I1, 8.I2, 8.H3, 8.H5 (kontrola przerwana), 8.H7; 14.17, 14.19, 14.20 (kontrola gotowa: `kontrola-14.17.json`), 14.24.
  - Do zbudowania (8): 8.G3, 8.G6, 8.G7, 14.25 (przerwane w budowie — w folderach leżą niedokończone pliki), 8.H8, 8.I3, 8.J1, 14.21.
  - **Uwaga — zderzenie ogona z częścią główną:** część 8 budowała szybciej, niż zakładałem, i doszła do G4–G7, które budował równolegle ogon `8 G4–G7`. Przy 8.G4 i 8.G5 drugi autor zastał gotowe pliki i tylko je dokończył i sprawdził (testy 64/64 zielone), ale 8.G6 budowały dwa agenty naraz (oba przerwane). Wniosek: ogon wolno dokładać tylko z lekcji, do których przebieg główny na pewno nie dojdzie w tym oknie, albo od razu wznowić przebieg główny bez tych lekcji.
  - Wznowienie (skrypt `.check/workflow/kompendium-produkcja-2.js`, ogon G scalony z częścią 8): część 8 `lessons` 8.E4–8.G7, `built` 8.E4, 8.F1, 8.F2, 8.F3, 8.F4, 8.F5, 8.G1, 8.G2, 8.G4, 8.G5, `checkFiles` {"8.E4": ".check/kontrole/kontrola-8.E4.json"}, `batchSize: 5`, `limit: 4`; część 8 H–J `lessons` 8.I1, 8.I2, 8.H3, 8.H5, 8.H7, 8.H8, 8.I3, 8.J1, `built` 8.I1, 8.I2, 8.H3, 8.H5, 8.H7, `batchSize: 4`, `limit: 2`; koniec części 14 `lessons` 14.17, 14.19, 14.20, 14.24, 14.25, 14.21, `built` 14.17, 14.19, 14.20, 14.24, `checkFiles` {"14.17": ".check/kontrole/kontrola-14.17.json"}, `batchSize: 3`, `limit: 2`. Części 11 i 14 (główna) są skończone.
- **2026-11-29 22:45 — zaplanowana wersja na telefon i tablet (Galaxy S23+, Tab S7 FE) z publikacją na GitHub Pages i działaniem offline (PWA):** `docs/PLAN-MOBILNA.md`. Nic nie wdrożone; publiczne będą aplikacja i kod źródłowy (decyzja użytkownika), budowanie przez GitHub Actions; licencja MIT (kod) + CC BY 4.0 (treść); przed publikacją obowiązkowy audyt bezpieczeństwa i danych wrażliwych na samym końcu (etap 7, raport `docs/AUDYT-PUBLIKACJI.md`); czekają decyzje: kiedy, nazwa repozytorium, czy APK. Proponowana kolejność po resecie: lekcje → wersja mobilna → narzędzia przekrojowe → publikacja.
- **2026-11-29 23:46 — wznowione na polecenie** („kontynuuj, przy 99% koniec i wznawiaj po odnowieniu limitu; na sam koniec agent Fable z effort high do kontroli merytorycznej”). Limity po resecie: 5-godzinny 0%, tygodniowy 0%. Przebiegi: część 8 `wf_a3befd1c-8d9`, 8 H–J `wf_458b74b0-a80`, koniec 14 `wf_c5a142d1-76a`. Blokada usypiania: proces SetThreadExecutionState w tle + keep-awake aplikacji.
- **2026-11-30 01:23 — WSZYSTKIE 278 LEKCJI GOTOWE** (zbudowane, skontrolowane, poprawione; testy każdej partii sprawdzone ręcznie). W tym oknie +27: 8.E4–8.J1 i 14.17–14.25.
  - Odłożone do końcowego przebiegu przy wolnym komputerze: testy czasu w 8.F2 („zadanie 3 < 300 ms”, 480 ms pod obciążeniem) i 8.G6 („init < 300 ms”, 368 ms) — najpewniej obciążenie 8 agentami; 14.19 setup 450 ms (zamrożone drawPlayerPopulation).
  - Życzenia do szablonu karty testu (`src/engine/testCard`): napis „p = < 0,001” (nullScene.ts:112, simulation.ts:90); nazwa jednostki symulacji (tasowania / losowania / rozsiania) w ściądze i we wzorze p; `breakAssumptionTask` zawsze od values[0] i zawsze `fmtPct` (brak formatu punktów procentowych); domyślne „Co robimy” symulacji zaczyna się małą literą; domyślne „Po co” symulacji nie pasuje, gdy łamane jest założenie samego tasowania. Specyfikacje do poprawy: 8.H3 (17% → ok. 13% fałszywych alarmów), 14.19 („efekt uczenia się” → „efekt oswajania się”).
- **Kontrola merytoryczna Fable (effort high), od 2026-11-30 01:16:** 8 grup, raporty w `.check/merytoryka/grupa-N.md` (zapis po każdej lekcji, agent po wznowieniu kontynuuje od pierwszej lekcji, której w pliku nie ma). Grupy: 1 = części 0–2, 2 = 3–4, 3 = 5–6, 4 = 7 + 8.A–C, 5 = 8.D–8.J (jeszcze nie ruszyła), 6 = 9, 10, 12, 7 = 11 + 13, 8 = 14. Prompt agenta: ten sam dla każdej grupy (sprawdza tylko merytorykę: definicje, wzory, założenia, interpretacje, kod w ściągach, zadania, pułapki; nie zmienia plików).
  - **Zatrzymane 01:25 przy 97% limitu 5-godzinnego.** 7 agentów Fable zużywa ok. 5% limitu 5-godzinnego na minutę; w ok. 8 minut przejrzały 72 lekcje (Fable tygodniowy 0 → 14%, ogólny tygodniowy 8 → 16%). Szacunek na całość: ok. 2 okna 5-godzinne, ok. 55% tygodniowego Fable. Dotąd 0 „błędów”, 44 nieścisłości i sugestie.
  - Wznowienie po resecie (5-godzinny 04:40): nowi agenci Fable (model `fable`, effort `high`) z tym samym promptem dla grup 1–4 i 6–8 (kontynuują z plików) oraz grupa 5. Po zakończeniu: zebrać raport do `docs/KONTROLA-MERYTORYCZNA.md` i zaproponować poprawki.
  - **2026-11-30 04:43–04:57 runda 2** (8 agentów; niektóre same rozdzielały pracę na pomocników — grupa 3 pisała do grupa-3-czesci/, scalone skryptem do grupa-3.md): przejrzane 222/278. Gotowe grupy 6, 7, 8. Brakuje: g1 3 lekcji, g2 22, g3 2 (6.10, 6.14), g4 10, g5 19 (od 8.G1). Zatrzymane przy 87% limitu 5-godzinnego; Fable tygodniowy 39%, ogólny 31%. Wznowienie po 09:40, w promptach zakaz uruchamiania pomocników (żeby nie przekraczać 8 agentów).
  - **2026-11-30 16:05–16:20 runda 3 — KONTROLA MERYTORYCZNA ZAKOŃCZONA: 278/278 lekcji.** Wynik: 162 lekcje bez uwag, 6 błędów, 62 nieścisłości, 107 sugestii (plus uwagi przekrojowe w każdej grupie). Raport zbiorczy `docs/KONTROLA-MERYTORYCZNA.md`, pełne raporty z cytatami i proponowanymi poprawkami `docs/kontrola-merytoryczna/grupa-1..8.md` (surowe pliki zostają w `.check/merytoryka`). Błędy: 5.7-z3, 6.9-z4, 6.13-z1, 8.H2 z2, 8.H3 (krok „Odczyt skali”, pułapka 1, z2), 9.12 ściąga (linspace). Uwaga: sekcja C części 8 to 8.C0–8.C5 (nie C1–C6). Limity po kontroli: 5-godzinny 58%, tygodniowy 41%, Fable tygodniowy 57%.
  - Następny krok do decyzji użytkownika: przebieg poprawek według raportów (najpierw błędy i nieścisłości, potem sugestie i uwagi przekrojowe).
  - **2026-11-30 16:27–16:50 — POPRAWKI MERYTORYCZNE ZROBIONE** (na polecenie użytkownika: błędy i nieścisłości). Zgłoszenia z raportu zamienione skryptem na pliki `.check/kontrole/merytoryka-<id>.json` (57 lekcji, 68 zgłoszeń, 12 partii) i puszczone tym samym skryptem produkcji (`checkFiles`, wszystkie lekcje jako `built`), przebieg `wf_789bd171-17b`. Wspólne ustalenia dla partii: SRM przy p < 0,001; bez „pewny” przy wyniku istotnym; zastrzeżenie, gdy sesje dzielą gracza lub dzień; p dwustronne = 2 × ogon, najwyżej 1. Wynik: wszystkie 68 zgłoszeń uznane za prawdziwe i naprawione, 0 odrzuconych; 4 hasła słownika wspólne dla kilku lekcji (efekt schematu, dokładność oszacowania, reprezentatywność, błąd standardowy — także w `src/content/glossary.ts`) poprawione ręcznie we wszystkich plikach naraz.
  - **Pełny zestaw testów przy wolnym komputerze (16:50–17:09): 15 870 zielonych;** jedyne 3 porażki były w tymczasowych sondach agentów `tests/tmp-*.test.ts` — 5 takich plików usunięte. `npx tsc --noEmit` bez błędów. Testy czasu, które padały pod obciążeniem agentów (8.F2, 8.G6, 4.18, 5.6, 7.10), przy wolnym komputerze przechodzą.
  - Nie poprawiane (poza zakresem polecenia): 107 sugestii i część uwag przekrojowych z raportu — do decyzji użytkownika. Życzenia do szablonu karty testu (wpis z 01:23) też czekają.
- **2026-11-30 17:20 — NARZĘDZIA PRZEKROJOWE I WERSJA MOBILNA (polecenie użytkownika „Narzędzia i mobilna”).**
  - Kontrakt narzędzi: `src/tools/types.ts` (Tool, ToolContext, ToolId) i `src/tools/registry.ts` (TOOLS, loadTool przez import.meta.glob). Każde narzędzie w `src/tools/<id>/tool.ts`, testy w `tests/narzedzia/<id>.test.ts`. Trasa `#/narzedzie/<id>` dopiero w kroku „wpięcie”.
  - Skrypt: `.check/workflow/narzedzia-mobilna.js` (args: `limit`, `skip`). Kolejno: 3 agenci mobilni na rozdzielnych plikach (budowanie+PWA; układ i style; dotyk i wydajność) + 8 narzędzi w 2 partiach (budowa → kontrola → poprawki), na końcu jeden agent wpina narzędzia w powłokę i puszcza pełne testy.
  - Przebieg `wf_aecae773-676` (limit 3) zatrzymany 17:52 przy 97% limitu 5-godzinnego; skończony agent „budowanie i PWA” (base './', build/swPlugin.ts + swCore.ts, public/manifest i ikony, src/shell/pwa.ts). W toku byli: układ, dotyk, narzędzie sciaga-wzorow.
  - Wznowienie (automatyczne o 21:01): `Workflow({scriptPath: '.check/workflow/narzedzia-mobilna.js', resumeFromRunId: 'wf_aecae773-676', args: {limit: 8}})`. Potem: przegląd wszystkich lekcji w przeglądarce przy 384×832, 832×384, 800×1280, 1280×800 (etap 5 planu mobilnego) i poprawki.
- **2026-11-30 22:15 — przebieg `wf_aecae773-676` SKOŃCZONY (16/16 agentów, bez błędów).**
  - Mobilne: PWA (base './', `build/swCore.ts` + `build/swPlugin.ts` → `dist/sw.js`, `public/manifest.webmanifest`, `public/icons/`, `src/shell/pwa.ts` + `src/styles/pwa.css`); układ (style dotyku 44 px, pola 16 px, safe-area, spis jako panel, pasek kroków przypięty do dołu, `tests/engine/mobile-layout.test.ts`); dotyk (`stage.ts` touch-action, utrata kontekstu WebGL → `.stage-lost`, `tips.ts` stuknięcie, `tests/engine/mobile-dotyk-logika.test.ts`).
  - Narzędzia: wszystkie 8 w `src/tools/<id>/`. Kontrola: do poprawek drzewo-testow, sciaga-wzorow, kalkulator-liczebnosci, laboratorium-samplera; reszta dobra. Wszystkie uwagi poprawione.
  - Wpięcie: trasy `#/narzedzia` i `#/narzedzie/<id>[/<arg>]` (`src/shell/router.ts`), `src/shell/toolHost.ts` (montowanie/sprzątanie), `src/shell/toolsPage.ts`, przycisk ⚒ w nagłówku, sekcja „Narzędzia i słownik” w spisie, karty na stronie startowej.
  - Pełny vitest u agenta: 16 211 zielonych, 1 pominięty, 1 limit czasu (3.16 — dostał 30 s). tsc i vite build czyste.
  - Moje dopiski po przebiegu: `.stage-lost` i `.tip-more` w CSS, KaTeX .woff/.ttf poza pamięcią offline (`isCacheable`), h2 w samplerze, `tools.css` w kontrolach mobile-layout.
  - **Etap 5 planu mobilnego zrobiony (23:30)** — szczegóły w `docs/PLAN-MOBILNA.md`, „Wynik etapu 5”:
    - przegląd pętlą `.check/sweep.js` (w przeglądarce: `await import('/.check/sweep.js')`, potem `__runSweep(klucz, await __allHashes())`; wynik w localStorage, wznawia się po przeładowaniu): 384×832 całość (1406 widoków), 832×384 Kroki+Piaskownica, 800×1280 i 1280×800 Kroki — 0 przepełnień, 0 błędów konsoli, sceny się rysują;
    - UWAGA: aplikacja Claude zdejmuje emulację rozmiaru po zakończeniu tury — przegląd trzeba prowadzić w jednej turze (czekanie przez `javascript_tool` po ~43 s);
    - nowe: `src/engine/labelFit.ts` (pomniejszanie i przerzedzanie podpisów, test `tests/engine/labelFit.test.ts`), przycisk „▤ Pokaż panel” na scenie do 600 px (`stage.ts`, `scene.css`), `.stage-labels { z-index: 1 }`;
    - service worker: `ignoreVary` w `cache.match` (bez tego offline nie wczytywały się lekcje), wersja pamięci obejmuje też logikę workera; test offline na zbudowanej wersji (port 5184, konfiguracja `kompendium-statystyki-offline` w `../.claude/launch.json`) przeszedł;
    - strona startowa: zdanie o „wyszarzonych, niezbudowanych lekcjach” zastąpione liczbą części liczoną z rejestru.
  - **2026-12-01: pełny `npx vitest run` dwa razy wywołał BSOD — nie uruchamiać całości** (zasada dopisana do CLAUDE.md). Po ostatnich zmianach: testy plików dotkniętych zmianą (mobile-layout, labelFit, build, shell: 129 zielonych, jeden wątek) i tsc czyste; ostatni pełny przebieg (agent wpinający, przed moimi poprawkami): 16 211 zielonych.
  - Próby na prawdziwym S23+ / Tab S7 FE użytkownik uznał za zbędne („wystarczy, że ty sprawdziłeś”). `start-telefon.bat` zostaje do podglądu w Wi‑Fi.
- **2026-12-01 08:15 — OPUBLIKOWANE** (zgoda użytkownika: „Tak, publikuj”, „sprawdź szybko i wrzucaj”).
  - Strona: https://erwset.github.io/kompendium-statystyki/ · repozytorium publiczne `erwset/kompendium-statystyki`.
  - Szybki skan przed wysłaniem: brak kluczy/tokenów/.env, brak e‑maili i nazwy konta w plikach, SQL tylko `projekt.stacja.*`; jedyne ścieżki z dysku to `E:\Analityka\…` w CLAUDE.md, HANDOFF.md i docs/PLAN.md (bez danych osobowych). Pełnego audytu z etapu 7 (CSP, przegląd innerHTML, ustawienia repo) użytkownik nie chciał („nie komplikuj”).
  - Historia: stara, pełna historia (ok. 455 commitów, autor „Ernest”) została usunięta 2026-12-01 na prośbę użytkownika. Zostały commity z `publikacja` (jeden commit, autor `erwset`, adres noreply) i jeden commit aktualizacyjny; gałąź `publikacja` przemianowano na `main`.
  - Budowanie: `.github/workflows/pages.yml` (npm ci → npm run build → Pages), bez testów w CI.
  - **Aktualizacja strony:** zwykły commit na `main` i `git push`. Telefony dostaną pasek „Jest nowa wersja”.
  - Licencje: `LICENSE` (MIT, kod), `LICENSE-CONTENT` (CC BY 4.0, treść); `README.md` dla odwiedzających.
  - Potem w kolejce: narzędzia przekrojowe, wersja mobilna i publikacja (`docs/PLAN-MOBILNA.md`, z audytem bezpieczeństwa na końcu).
- **Wznowienie:** te same skrypty z `resumeFromRunId` (zakończeni agenci wracają z pamięci podręcznej): produkcja `wf_6a69e505-c79` (argumenty `label: 'część 1'`, `batchSize: 5`, `limit: 2`, lista 1.1–1.16), fala B `wf_a8ba88c9-07f` (`{wave:'B', limit:1}`), specyfikacje `wf_11a12f6c-a83` (`{limit:1}`). Przedtem pętla zapisu co 10 minut.
- **Odłożone z kontroli części 2:**
  - hasła „zdarzenie” i „kwadrat jednostkowy” trzeba zmienić naraz w 2.2/2.3 i 2.4, bo test słownika wymaga identycznej definicji;
  - po zbudowaniu 1.4, 1.10 i 1.13: dodać odnośniki [[wariancja]], [[odchylenie standardowe]], [[korelacja]], [[kowariancja]] w 2.10 oraz [[średnia ważona]] w 2.5;
  - w 2.5 dwa ostrzeżenia sita o czasie klatki animacji (12–14 ms) przy mieszaniu 2 000 klocków;
  - zadanie 1 w 0.5 nadal nie korzysta z `NumericTask.demo`.
