# Kompendium statystyki dla telemetrii 3D — zasady projektu

Interaktywna aplikacja do nauki prawdopodobieństwa, statystyki, próbkowania i wnioskowania przyczynowego. Źródło prawdy o zakresie: `docs/PLAN.md`. Stan prac i następny krok: `HANDOFF.md`.

## Granice

- Pracuj **wyłącznie** w `E:\Analityka\kompendium-statystyki\kompendium-statystyki`. W katalogu nadrzędnym działa równolegle inny agent z innym projektem: nie czytaj, nie zmieniaj i nie usuwaj niczego poza tym folderem.
- Jedyny wyjątek: `E:\Analityka\kompendium-statystyki\.claude\launch.json` (konfiguracja podglądu w przeglądarce). Jeśli plik istnieje, **dopisz** własną konfigurację, nie nadpisuj cudzych.
- Nie wykonuj `git init` ani żadnych operacji git w katalogu nadrzędnym. Repozytorium w folderze projektu zakładaj tylko po zgodzie użytkownika; commituj tylko na prośbę.
- Serwer deweloperski na porcie **5183** (nie 5173 — może go używać drugi projekt).

## Dla kogo to jest

Użytkownik uczy się statystyki od podstaw i notacja matematyczna jest mu obca. Rozumie wzory słowne i uczy się przez wykonywanie algorytmu krok po kroku z wyjaśnieniem „po co".

- Każdy wzór najpierw **słownie**, z podstawionymi liczbami: `średnia = suma wszystkich / liczba wszystkich = 412 / 10 = 41,2`. Symbole tylko jako opcjonalny widok na końcu lekcji.
- Każdy krok ma dwa pola: **Co robimy** i **Po co**.
- Teksty w aplikacji po polsku, krótkie, bez żargonu. Przy pierwszym użyciu terminu podaj nazwę angielską w nawiasie.
- Liczby po polsku: przecinek dziesiętny, spacja jako separator tysięcy.
- Przykłady zawsze ze świata „Stacji" (wirtualna przestrzeń 3D, rozdz. 3.4 planu), nigdy monety, urny i kostki, chyba że plan mówi inaczej.
- Zadania mają zmuszać do myślenia: predykcja przed pokazaniem wyniku, odpowiedź i wyjaśnienie wbudowane, trzy poziomy podpowiedzi.

## Zasady techniczne

- Vite + TypeScript + Three.js, bez frameworka UI. Nowe zależności tylko, gdy plan je wymienia albo są nie do uniknięcia.
- Cała losowość z `src/stats/rng.ts` (generator z ziarnem). **Nigdy `Math.random()`** — krok wstecz i testy wymagają powtarzalności.
- Żadna liczba pokazana na ekranie nie jest wpisana na sztywno: wszystko liczone z bieżącego stanu sceny.
- Lekcja to dane + funkcje sceny według kontraktu z rozdz. 3.2 planu. Kroki są czystymi funkcjami stanu; krok wstecz = odtworzenie od początku.
- 3D tylko tam, gdzie plan oznacza scenę `[3D]`. Sceny płaskie: kamera ortograficzna w tym samym silniku.
- Kolory: niebieski/pomarańczowy (bezpieczne dla daltonistów), nigdy czerwony/zielony jako jedyne rozróżnienie.
- Funkcje w `src/stats/` mają testy względem wartości wzorcowych ze `scipy` (`tests/fixtures/`).
- Wspólne pliki (`src/engine/`, `src/stats/`, `src/lessons/registry.ts`) zmienia naraz tylko jedna sesja.

## Polecenia

```
npm install
npm run dev      # http://localhost:5183
npm test         # vitest — NIE uruchamiaj całości (patrz niżej)
npm run build
```

**Testy:** pełny zestaw (`npm test`, ok. 16 tys. testów) dwa razy wywołał BSOD na laptopie użytkownika. Uruchamiaj tylko pliki dotknięte zmianą, jednym wątkiem: `npx vitest run --maxWorkers=1 tests/<ścieżki>`, do tego `npx tsc --noEmit`.
