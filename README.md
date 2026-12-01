# Kompendium statystyki dla telemetrii 3D

Interaktywna nauka prawdopodobieństwa, statystyki, próbkowania, generatorów liczb pseudolosowych i wnioskowania przyczynowego, w 278 lekcjach i 15 częściach. Wszystkie przykłady pochodzą z „Stacji”, fikcyjnej przestrzeni 3D z graczami, sesjami i czasem klatki.

Każdy wzór jest najpierw zapisany słowami, z podstawionymi liczbami. Każdy algorytm wykonujesz krok po kroku: przy każdym kroku jest pole „Co robimy” i pole „Po co”. Do tego piaskownica z suwakami, pułapki, zadania z predykcją i ściąga z kodem w Pythonie i SQL.

**Otwórz: https://erwset.github.io/kompendium-statystyki/**

## Na telefonie i tablecie, także bez internetu

1. Otwórz link w Chrome.
2. Poczekaj na komunikat „Gotowe: kompendium działa bez internetu”.
3. Opcjonalnie: przycisk „Zainstaluj aplikację” albo menu ⋮ → „Dodaj do ekranu głównego”.

Od tej chwili kompendium działa w trybie samolotowym. Gdy pojawi się nowa wersja, na dole ekranu wyświetli się pasek „Jest nowa wersja — Odśwież”.

## Uruchomienie u siebie

```
npm install
npm run dev      # http://localhost:5183
npm run build    # wersja do publikacji w dist/
```

Stack: Vite, TypeScript, Three.js i KaTeX, bez frameworka UI. Cała losowość pochodzi z generatora z ziarnem (`src/stats/rng.ts`), więc każdy krok można powtórzyć.

## Licencje

- Kod (silnik, powłoka, narzędzia, funkcje statystyczne): [MIT](LICENSE).
- Treść (teksty lekcji, zadania, ściągi, słownik, dokumentacja): [CC BY 4.0](LICENSE-CONTENT). Wolno kopiować i zmieniać, podając autora.
