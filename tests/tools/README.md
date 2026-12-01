# Kontrola lekcji: zrzut tekstów i sito usterek

Narzędzie dla recenzenta partii lekcji. Nie trzeba czytać źródeł: dla każdej lekcji powstają dwa pliki.

- `.check/teksty/<id>.md` to zrzut tekstów. Zawiera całą treść lekcji tak, jak zobaczy ją użytkownik, z podstawionymi liczbami.
- `.check/sito/<id>.md` to sito usterek. Każda usterka ma rodzaj, pewność (**pewne** / **do oceny**), miejsce i cytat.
- `.check/sito/_podsumowanie.md` to tabela: lekcja → liczba usterek każdego rodzaju (pewne/do oceny).

Folder `.check/` jest w `.gitignore`.

## Uruchomienie

PowerShell:

```powershell
$env:KONTROLA='2.1,2.4,2.7,7.1'; npx vitest run tests/tools --maxWorkers=1; Remove-Item Env:KONTROLA
$env:KONTROLA='wszystkie'; npx vitest run tests/tools --maxWorkers=1; Remove-Item Env:KONTROLA
```

Bash:

```bash
KONTROLA=2.1,2.4,2.7,7.1 npx vitest run tests/tools --maxWorkers=1
KONTROLA=wszystkie npx vitest run tests/tools --maxWorkers=1
```

`--maxWorkers=1` jest zalecane, bo sprawdzanie lekcji mocno obciąża procesor. Bez zmiennej `KONTROLA` plik zawiera jeden pominięty test, więc zwykłe `npx vitest run` nie zwalnia.

Test **nie pada z powodu usterek treści**, bo sito to raport, a nie bramka. Pada tylko w trzech przypadkach: lekcji nie da się wczytać, nie ma takiej lekcji albo `setup`/`apply` któregoś kroku rzuca wyjątek. Wyjątki w innych miejscach (tekst, scena, piaskownica, pułapka, zadanie, ściąga) nie przerywają pracy. Każdy taki wyjątek trafia do sita jako usterka „wyjątek”, a przebieg idzie dalej.

## Co zawiera zrzut (`lessonDump.ts`)

Zrzut powstaje dla ziarna domyślnego lekcji. Odpowiedzi na predykcje to `samples.correct`. Znakowanie `[[termin]]` zostaje w tekście, żeby było widać odnośniki do słownika. Zrzut zawiera po kolei:

- **Lekcja**: tytuł, id, część, poziom, wymagania, ziarno, suwaki kroków, pytanie lekcji, podpis sceny i podpisy na scenie.
- **Każdy krok**:
  - predykcja przed krokiem: pytanie, opcje albo zakres, podpowiedzi, wyjaśnienie oraz komentarz po odpowiedzi poprawnej i błędnej;
  - czas animacji i zdanie lead;
  - „Co robimy” i „Po co”;
  - wzory w postaci `nazwa = słowa = liczby = wynik` z uwagami;
  - podpis sceny, podpisy na scenie, tabele i drzewa.
- **Piaskownica**: wstęp, ustawienia (zakres, krok, domyślna wartość) i przyciski. Odczyty, wzory i podpisy są pokazane przy ustawieniach domyślnych i przy każdym suwaku na obu skrajach, a także po każdej akcji.
- **Pułapki**: kusząca myśl, treść, „na co patrzeć”, „co to naprawia”. Pokaz jest przy każdym położeniu przełączników i po akcjach.
- **Zadania**:
  - rodzaj, treść, opcje z uzasadnieniem (✓/✗), odpowiedź z tolerancją, znane pomyłki, rozwiązanie, trzy podpowiedzi, wyjaśnienie;
  - przy manipulacji: status przy skrajach suwaków oraz przy ustawieniach `samples.correct` i `samples.wrong`;
  - przy studium: wszystkie etapy.
- **Ściąga**: wzory słowne z uwagami, symbole ze słowami, terminy PL–EN, fragmenty Python i SQL (tytuł, uwaga, kod), odnośniki. Fragmenty C# są tylko policzone, bo są opcjonalne.
- **Słownik**: hasła z `glossary.ts` lekcji.
- **CO ZMIENIA ZIARNO**: przy dwóch innych ziarnach (2 i 12345) tylko te zdania, które różnią się od domyślnych, obok wersji domyślnej. Na nich trzeba sprawdzić, czy zdania są prawdziwe przy każdym ziarnie.

## Reguły sita (`lessonLint.ts`)

**Pewne.** To prawie na pewno błąd:

| rodzaj | co sprawdza |
|---|---|
| wyjątek | wyjątek w dowolnej funkcji lekcji (tekst, scena, akcja, ocena) albo w samej regule sita; brak piaskownicy |
| kontrakt, scena | `validateLesson` oraz `validateScene` na każdym obrazie: kroki, klatki, piaskownica, pułapki, zadania |
| zapis liczb | `NaN`, `undefined`, `Infinity`, `null` (nie liczy „null hypothesis”), `[object …]`; kropka dziesiętna (pomija numery lekcji, wersje „build 1.5” i id typu „7.1-z3”); liczba ≥ 10 000 bez spacji (pomija ziarno); łącznik „-” zamiast minusa „−” |
| odmiana | „1 razy”, „razów”, „5 raz”, „2 raza”, „2,5 razy” |
| słowa | moneta, urna, wykrzyknik, „warto zauważyć”, „należy pamiętać” |
| arytmetyka | każde działanie `a op b … = c` w tekstach i wzorach daje pokazany wynik po zaokrągleniu, sprawdzane na ziarnach domyślnym, 1–10, 2 i 12345. Wynik w procentach liczy się jako ×100, a w łańcuchu `a × b = c × d = e` sprawdzany jest tylko ostatni krok |
| tekst ≠ wartość | `FormulaTerm.text` i tekst odczytu zgadzają się z `value` |
| słownik | odnośnik `[[…]]`, który nie trafia w żadne hasło |
| zadania | trzy niepuste podpowiedzi i wyjaśnienie (także w predykcjach kroków); `samples.correct` zalicza, a `samples.wrong` nie (także w predykcjach kroków i manipulacjach); błędna opcja wyboru bez `why` |
| kroki | brak albo puste „Co robimy” / „Po co” |
| ściąga | brak ściągi, brak Python, brak SQL, pusty kod, brak tytułu, brak odnośników, wzorów słownych albo PL–EN (C# nie jest wymagany) |
| czystość źródeł | `Math.random`, `Date.now`, `new Date(`, `document.`/`window.`, import z `three`, z cudzego folderu lekcji albo z części silnika, która dotyka DOM |
| determinizm | naprzód–wstecz–naprzód daje ten sam stan; to samo ziarno daje ten sam przebieg i te same teksty |

**Do oceny.** To podejrzenie, które trzeba obejrzeć:

| rodzaj | co sprawdza |
|---|---|
| liczba na sztywno | cyfry w napisach źródeł lekcji poza `${…}`, komentarzami, importami, identyfikatorami i numerami lekcji |
| podpisy | `labelProblems` (nachodzenie, wyjście poza kadr) dla obszaru z `AREA`: każdy krok, klatki animacji, piaskownica na skrajach, pułapki, sceny zadań. Więcej niż 3 pary nachodzących podpisów w jednej scenie dają jeden zbiorczy wpis |
| słownik | termin z hasła tej lekcji użyty bez odnośnika przy pierwszym użyciu; brak nazwy angielskiej przy pierwszym użyciu terminu, który lekcja wprowadza; hasło, które nie pada w tekstach; definicja dłuższa niż jedno zdanie |
| zadania | zadanie liczbowe bez `mistakes`; podpowiedź 1 zawiera odpowiedź albo tekst poprawnej opcji |
| kroki | „Po co” prawie powtarza „Co robimy” (≥ 70% wspólnych słów); krok z animacją bez lead; kroki bez wzoru i bez predykcji w lekcji, która liczy |
| słowa | kostka, czerwony/zielony, czarny/biały/ciemny/jasny przy elemencie sceny, „kluczowe”, angielskie the/and/of/is/are/with/for poza nawiasem i cudzysłowem |
| odmiana | „1 …ów” |
| czas | klatka animacji > 8 ms, krok > 300 ms, setup > 300 ms, przeliczenie sceny z suwakami > 300 ms, porcja akcji > 50 ms, cała akcja > 10 s |

Czasy zależą od obciążenia komputera, więc ostrzeżenia „czas” na granicy progu mogą się zmieniać między przebiegami.

## Ograniczenia

- Reguły słownika i odmiany to heurystyki: rdzeń słowa, bez prawdziwej fleksji. Fałszywe trafienia trafiają do „do oceny”.
- Kod Python i SQL w ściądze nie jest uruchamiany.
- Sito nie oceni, czy zdanie jest **prawdziwe**. Do tego służą zrzut i sekcja „CO ZMIENIA ZIARNO”.
