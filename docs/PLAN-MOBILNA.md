# Plan: kompendium na telefonie i tablecie, publicznie i offline

Stan (2026-11-30, 23:30): etapy 1–5 zrobione. Próbę na prawdziwych urządzeniach użytkownik uznał za zbędną (wystarczy przegląd w przeglądarce). Zostają: publikacja (etap 6) i audyt przed pierwszym wysłaniem (etap 7). Na końcu są decyzje, które musi podjąć użytkownik.

## Cel

1. Kompendium działa wygodnie na Galaxy S23+ (telefon) i Galaxy Tab S7 FE (tablet), w Chrome.
2. Leży publicznie na GitHub Pages, tak jak `erwset/jak-dziala-komputer`.
3. Da się je zainstalować jak aplikację. Po pierwszym otwarciu działa bez internetu, a link można podać dalej.

## Wzór: „Jak działa komputer”

Tam zadziałało tak:
- publiczne repozytorium i GitHub Pages;
- wszystkie ścieżki względne, bo strona leży w podkatalogu;
- PWA, czyli strona instalowana jak aplikacja: generowany `sw.js` zapamiętuje wszystkie pliki i po pierwszym otwarciu strona działa offline;
- układ pod telefon: wysuwany spis treści, szerokie rysunki przewijane w bok, przyciski przypięte do dołu;
- urządzenia sprawdzane przez sieć Wi‑Fi (`start-telefon.bat`).

Tutaj robimy to samo. Różnica: kompendium wymaga budowania (Vite), więc stronę buduje GitHub Actions z publicznych źródeł.

## Co już sprzyja (przegląd kodu)

- Adresy lekcji idą przez `#` (`src/shell/app.ts`), więc GitHub Pages nie potrzebuje żadnych sztuczek z adresami.
- Lekcje ładują się dopiero przy otwarciu (`src/lessons/loaders.ts`), KaTeX tak samo (`src/engine/katex.ts`).
- Obracanie sceny (`OrbitControls` w `src/engine/stage.ts`) obsługuje dotyk.
- Są progi szerokości 1100, 1040, 880 i 760 px, ale nie ma układu telefonu (ok. 384 px).
- `index.html` ma ustawienia ekranu (viewport), ale nie ma manifestu ani service workera.
- `git config user.email` to adres noreply, więc historia commitów nie ujawni prywatnego adresu.

## Urządzenia

| Urządzenie | Ekran | Szerokość dla strony (ok.) | Uwagi |
|---|---|---|---|
| Galaxy S23+ pionowo | 6,6″, 1080 × 2340 | 384 × 832 | szybki procesor |
| Galaxy S23+ poziomo | | 832 × 384 | mało wysokości |
| Tab S7 FE pionowo | 12,4″, 2560 × 1600 | 800 × 1280 | średni procesor graficzny, **to on wyznacza budżet wydajności** |
| Tab S7 FE poziomo | | 1280 × 800 | układ jak na komputerze |

Rzeczywiste szerokości trzeba odczytać na urządzeniach (`window.innerWidth`).

## Etapy

### 1. Budowanie pod podkatalog

- W `vite.config.ts` ustawić `base: './'`, żeby ścieżki były względne. Sprawdzić, że `dist` działa z podkatalogu.
- Publikować tylko z commita, w którym przechodzą `npm run build` i `npm test`. Niedokończona lekcja może wywrócić `tsc`.
- Po pełnym buildzie zmierzyć wielkość `dist`. Słownik ładuje od razu `glossary.ts` wszystkich lekcji (`src/content/glossary.ts`), więc trzeba sprawdzić, ile waży główny plik.

### 2. Aplikacja offline (PWA), bez nowych zależności

- `public/manifest.webmanifest`: nazwa, krótka nazwa („Statystyka”), kolory niebieski i pomarańczowy, `display: standalone`, `start_url` i `scope` względne.
- Ikony PNG 192 i 512 px, także wersja „maskable”. Generowane własnym skryptem, na przykład przez canvas w przeglądarce.
- `sw.js` generowany po buildzie przez małą własną wtyczkę w `vite.config.ts`: lista wszystkich plików z `dist` i numer wersji. Bez `vite-plugin-pwa`, bo CLAUDE.md zakazuje nowych zależności.
- Strategia:
  - przy instalacji service worker zapamiętuje **całość**, z paskiem postępu („Pobieram do offline: 120 z 412 plików”), a potem pokazuje znak „Działa offline ✓”;
  - pliki podaje z pamięci, a sieć jest tylko zapasem.
- Aktualizacja: gdy jest nowa wersja, pojawia się pasek „Jest nowa wersja — Odśwież”, a stara pamięć jest usuwana.
- Przycisk „Zainstaluj aplikację” (zdarzenie `beforeinstallprompt`) i krótka instrukcja: Chrome → ⋮ → „Dodaj do ekranu głównego”.
- Postęp nauki zapisuje się na każdym urządzeniu osobno. Sprawdzić, jak robią to `src/shell/progress.ts` i `prefs.ts`. Opcjonalnie: eksport i import postępu (plik albo kod) między telefonem a tabletem.

### 3. Układ pod telefon i tablet

Zmiany dotyczą powłoki i silnika (`src/shell`, `src/engine`, `src/styles`), a nie 278 lekcji. Lekcje korzystają ze wspólnych widoków: kroków, piaskownicy, pułapek, zadań i ściągi.

- **Telefon pionowo:**
  - scena na górze, na ok. 40–45% wysokości;
  - pod nią tekst kroku;
  - przyciski kroków przypięte do dołu;
  - spis treści jako wysuwany panel;
  - zakładki lekcji przewijane w bok.
- **Telefon poziomo:** scena po lewej, tekst po prawej.
- **Tablet:** pionowo jak duży telefon z szerszym tekstem, poziomo układ komputerowy.
- **Szerokie elementy** (wzory KaTeX, tabele, kod w ściągach): ramka przewijana w bok i przycisk „Kopiuj” przy kodzie.
- **Dotyk:**
  - podpowiedzi i hasła słownika pokazywane po najechaniu myszą: stuknięcie pokazuje, stuknięcie obok chowa;
  - suwaki i przyciski z celem co najmniej 44 px;
  - `touch-action: none` na scenie, żeby obracanie palcem nie przewijało strony;
  - dwa palce przybliżają scenę.
- **Pola liczbowe:** `inputmode="decimal"`, przyjmować przecinek i kropkę.
- **Wycięcie aparatu i pasek gestów:** `viewport-fit=cover` i `env(safe-area-inset-*)`.

### 4. Wydajność (miarą jest tablet)

- `renderer.setPixelRatio(min(devicePixelRatio, 2))`.
- Wstrzymywanie rysowania, gdy scena jest poza ekranem albo karta jest w tle.
- Obsługa utraty kontekstu WebGL (`webglcontextlost`).
- Zwalnianie zasobów przy zmianie lekcji. Sprawdzić przejście przez 20 lekcji pod rząd bez wzrostu pamięci.
- Zmierzyć na tablecie ciężkie obliczenia (10 000 tasowań, bootstrap, Monte Carlo). Jeśli interfejs zacina się dłużej niż ok. 0,2 s, liczyć kawałkami z przerwami dla interfejsu. Mniejsza liczba powtórzeń na telefonie wolno tylko wtedy, gdy tekst liczy się z niej, bez liczb na sztywno.
- Najcięższe sceny do testów:
  - 2.5 (2 000 klocków, już na komputerze 12–14 ms na klatkę);
  - część 5;
  - 8.H;
  - część 12;
  - 14.2 i 14.10.

### 5. Sprawdzenie

- **Przegląd automatyczny wszystkich lekcji:**
  - przy szerokościach 384 × 832, 800 × 1280 i 1280 × 800;
  - kryteria: strona nie przewija się w bok, konsola bez błędów, scena się rysuje;
  - raport dla każdej lekcji, poprawki partiami.
- **Prawdziwe urządzenia przed publikacją:**
  - `vite preview --host` w tej samej sieci Wi‑Fi, jak `start-telefon.bat`;
  - około 10-minutowa lista kontrolna dla użytkownika na S23+ i Tab S7 FE.
- **Test offline:** po instalacji włączyć tryb samolotowy i przejść kilka lekcji.

**Wynik etapu 5 (2026-11-30):**
- Przegląd pętlą JS w przeglądarce (skrypt `.check/sweep.js`, ładowany przez `import('/.check/sweep.js')` na serwerze deweloperskim):
  - 384 × 832: wszystkie 278 lekcji i galeria silnika × 5 zakładek + strona startowa, lista narzędzi, słownik, 8 narzędzi (1406 widoków);
  - 832 × 384: Kroki i Piaskownica wszystkich lekcji + narzędzia (569);
  - 800 × 1280 i 1280 × 800: Kroki wszystkich lekcji + narzędzia (po 290).
  - Kryteria: brak przewijania strony w bok, brak błędów konsoli, płótno sceny jest i ma rozmiar, podpisy sceny nie nachodzą na siebie.
  - Wynik: 0 przepełnień, 0 błędów, każda scena się rysuje.
- Co poprawiłem po drodze:
  - podpisy sceny: `src/engine/labelFit.ts` — na wąskiej scenie pomniejszone (do 80%, pełny rozmiar od 560 px), a nachodzące mniej ważne ukryte (najpierw podziałki osi, tytuły i wartości zostają); działa przy każdej szerokości;
  - panele HTML na scenie (tabele) do 600 px szerokości ekranu są zwinięte pod przyciskiem „▤ Pokaż panel” (kropka = nowa treść), bo zasłaniały scenę;
  - warstwa podpisów ma własny kontekst warstw (z-index 1), więc podpisy nie przebijają przez panele;
  - service worker: `cache.match(…, { ignoreVary: true })` — bez tego moduły lekcji ładowane przez import() nie pasowały do pamięci przy „Vary: Origin” i offline lekcje się nie wczytywały; logika workera wchodzi też do wersji pamięci.
- Test offline (podgląd zbudowanej wersji na porcie 5184, potem serwer zatrzymany): lekcja ze sceną 3D, narzędzie i wzory KaTeX wczytują się z pamięci; pasek „Jest nowa wersja — Odśwież” działa i po odświeżeniu zostaje jedna pamięć.
- **Uwaga do prób na telefonie przez Wi‑Fi:** service worker działa tylko na HTTPS albo na `localhost`. Pod adresem `http://192.168.…` aplikacja się otworzy, ale nie zainstaluje offline. Instalację offline sprawdzimy po publikacji (GitHub Pages ma HTTPS) albo przez kabel USB i przekierowanie portów w `chrome://inspect` (telefon widzi wtedy `localhost:5184`).

### 6. Publikacja na GitHub Pages

- Repozytorium publiczne, propozycja nazwy: `erwset/kompendium-statystyki`.
- **Decyzja użytkownika z 2026-11-29: publiczny jest także kod źródłowy.** Z gałęzi `main` wypychane jest repozytorium projektu razem z historią.
- **Budowanie i publikacja przez GitHub Actions:**
  - plik `.github/workflows/pages.yml`, uruchamiany przy każdym wypchnięciu na `main`;
  - kroki: `npm ci`, `npm test`, `npm run build`, a potem publikacja `dist` na Pages (`actions/upload-pages-artifact`, `actions/deploy-pages`);
  - to narzędzia GitHuba, a nie nowe zależności npm;
  - czerwone testy zatrzymują publikację, więc na stronę nie trafi zepsuta wersja;
  - w ustawieniach repozytorium trzeba włączyć Pages ze źródłem „GitHub Actions”.
- **Przegląd prywatności przed pierwszym wypchnięciem.** Wstępnie sprawdzone 2026-11-29:
  - wszystkie 376 commitów mają jednego autora z adresem noreply;
  - w śledzonych plikach nie ma adresów e‑mail ani nazwy firmy;
  - ścieżki z dysku (z nazwą konta Windows) są w `CLAUDE.md` (2), `HANDOFF.md` (5) i `docs/PLAN.md` (3). Do zamiany na ścieżki względne albo opisowe (historia i tak je zawiera, ale to tylko imię i układ dysku).
  - Do decyzji: czy `HANDOFF.md` (dziennik budowy z limitami i przebiegami agentów) i `CLAUDE.md` mają zostać publicznie. Proponuję zostawić: pokazują, jak powstał projekt, i nie zawierają danych prywatnych.
- `README.md` dla odwiedzających: czym jest kompendium, link do strony, jak zainstalować na telefonie, jak uruchomić lokalnie (`npm install`, `npm run dev`).
- **Licencja (decyzja użytkownika z 2026-11-29):**
  - kod na MIT;
  - treść lekcji (teksty, zadania, ściągi) na CC BY 4.0, czyli wolno kopiować i zmieniać, także komercyjnie, z podaniem autora;
  - w repozytorium trzeba dodać `LICENSE` (MIT) i `LICENSE-CONTENT` (CC BY 4.0) z opisem w README, który katalog podlega której licencji;
  - przy tworzeniu plików zapytać, jaką nazwę autora wpisać (np. login `erwset`).
- Wypchnięcie tylko za wyraźną zgodą użytkownika, bo to publikacja.
- Aktualizacja: `npm run build`, skrypt publikacji, wypchnięcie. Telefony i tablety dostaną pasek „Jest nowa wersja”.

### 7. Audyt bezpieczeństwa i danych wrażliwych — bramka przed publikacją

Wymóg użytkownika (2026-11-29): publiczne repozytorium i strona nie mogą mieć luk w bezpieczeństwie ani danych wrażliwych. Audyt przeprowadza się **na samym końcu**, po ostatniej zmianie kodu i tuż przed pierwszym wypchnięciem. Bez zaliczonego audytu nie ma publikacji. Wynik trafia do `docs/AUDYT-PUBLIKACJI.md` i użytkownik go widzi przed decyzją o wypchnięciu.

**Dane wrażliwe** (pliki i cała historia gita, wszystkie commity, nie tylko bieżąca wersja):
- Klucze, tokeny, hasła, klucze prywatne, pliki `.env`: przeszukać wzorcami cały kod i historię (`git grep` po `git rev-list --all`).
- Adresy e‑mail, imiona i nazwiska, nazwa firmy, ścieżki z dysku, nazwy kont, wewnętrzne adresy.
- Przed audytem poprosić użytkownika o listę słów, które nie mogą się pojawić: nazwy firmy, gier, projektów i zbiorów w BigQuery. Przykłady w ściągach (Python, SQL) mają używać tylko fikcyjnych nazw ze świata „Stacji”.
- Dane: świat „Stacji” jest syntetyczny. Sprawdzić, że `tests/fixtures/` i inne pliki danych nie zawierają prawdziwej telemetrii.
- Metadane commitów: autor z adresem noreply (stan 2026-11-29: wszystkie commity).
- `.gitignore`: `.check/`, `.venv/`, `node_modules/`, `dist/`, logi, `.claude/settings.local.json`, `.env*`.
- **Plan awaryjny:** jeśli coś wrażliwego jest w historii, a nie tylko w bieżących plikach, publikujemy repozytorium z nową historią (jeden początkowy commit), a pełna historia zostaje lokalnie.

**Bezpieczeństwo strony** (to statyczna strona bez serwera i kont, więc powierzchnia ataku jest mała, ale trzeba ją zamknąć):
- **Wstrzykiwanie kodu (XSS):**
  - przejrzeć każde `innerHTML`, `insertAdjacentHTML` i `outerHTML`; stan 2026-11-29: 10 wystąpień w 5 plikach;
  - nic, co przychodzi z adresu (`#`), z `localStorage`, z importu postępu albo z pól wpisywanych przez użytkownika, nie może trafić do HTML bez zamiany na tekst (`textContent`).
- `eval` i `new Function`: jedno wystąpienie w `src`, do sprawdzenia i usunięcia, jeśli da się bez niego.
- **KaTeX:** zostaje `trust: false` (domyślne, nigdzie nie zmienione), aktualna wersja bez znanych luk.
- **Polityka treści (CSP):**
  - znacznik `<meta http-equiv="Content-Security-Policy">` w `index.html`;
  - zawartość: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `img-src 'self' data: blob:`, `connect-src 'self'`, `worker-src 'self'`, style tylko tyle, ile wymaga KaTeX;
  - sprawdzić w konsoli, że nic nie jest blokowane.
- **Zero zewnętrznych zapytań:** żadnych analityk, czcionek z sieci ani CDN. Sprawdzić w zakładce sieci, że strona pyta tylko własny adres (stan 2026-11-29: adresy `http` występują w 2 plikach `src`, do sprawdzenia, czy to tylko przestrzenie nazw SVG).
- **Service worker:** zapamiętuje tylko zapytania GET z własnego adresu, ma zakres ograniczony do katalogu aplikacji i usuwa stare wersje pamięci.
- **Zależności:** `npm audit` bez luk w zależnościach produkcyjnych (`three`, `katex`) i narzędziach budowania.

**Bezpieczeństwo repozytorium i GitHub Actions:**
- Plik akcji:
  - minimalne uprawnienia (`contents: read`, `pages: write`, `id-token: write`);
  - tylko oficjalne akcje `actions/*`, przypięte do wersji;
  - bez sekretów;
  - bez `pull_request_target`;
  - wyzwalanie tylko wypchnięciem na `main`.
- Ustawienia repozytorium:
  - skanowanie sekretów z blokadą wypchnięcia (push protection);
  - alerty Dependabota;
  - ochrona gałęzi `main` (bez wymuszonego nadpisywania historii);
  - akcje z forków bez dostępu do zapisu.
- Konto GitHub z włączonym logowaniem dwuskładnikowym: to sprawdza użytkownik.

**Wynik audytu:** lista punktów z oceną „zaliczone / poprawione / do decyzji” i dowodem (polecenie i wynik). Wypchnięcie dopiero po zgodzie użytkownika na podstawie tego raportu.

## Jak udostępniać offline

| Sposób | Dla kogo | Jak działa |
|---|---|---|
| **PWA (zalecane)** | telefony, tablety, komputery | Wysyłasz link. Odbiorca otwiera go raz z internetem i instaluje, potem działa bez sieci. |
| Paczka ZIP | komputery z Windowsem | `dist` i `start.bat` (mały serwer Pythona). Działa bez internetu. Na Androidzie samo otwarcie `index.html` z pliku nie działa, bo przeglądarka blokuje moduły z plików lokalnych. |
| APK | Android bez internetu od pierwszego uruchomienia | Plik do przesłania, np. przez Quick Share. Wymaga Capacitora i Android Studio, czyli nowych narzędzi i zależności. Tylko jeśli naprawdę potrzebny, na później. |

## Kolejność i koszt

Limit tygodniowy jest wyczerpany do resetu w pt 5.12 o 19:00. Potem:
1. **Okno 1:** dokończyć lekcje (8 agentów, jak dotąd).
2. **Okno 2:** etapy 1–4.
   - Powłokę i silnik zmienia 1–2 agentów naraz, bo to te same pliki.
   - Pozostali przeglądają lekcje części po części i poprawiają je.
3. **Okno 3:** 8 narzędzi przekrojowych, od razu z układem pod telefon, i etap 5.
4. Na samym końcu: etap 7 (audyt) i etap 6 (publikacja) po zgodzie użytkownika na podstawie raportu z audytu.

Wersję mobilną robimy przed narzędziami przekrojowymi, żeby narzędzia od razu powstały z układem pod telefon.

## Decyzje użytkownika

1. ~~Co ma być publiczne?~~ **Postanowione 2026-11-29: aplikacja i kod źródłowy.** Publikację buduje GitHub Actions.
2. Kiedy publikować: po ukończeniu wszystkich lekcji (rekomendacja) czy wcześniej, z ukrytymi niegotowymi?
3. Nazwa repozytorium. ~~Licencja~~ **postanowiona: MIT dla kodu i CC BY 4.0 dla treści.**
4. Czy potrzebny jest APK?
