# Karta testu — jak zbudować lekcję części 8 na szablonie

Szablon: `src/engine/testCard/` (import z `'../../engine/testCard'`). Lekcja-wzorzec: `src/lessons/8.B3/` z testem `tests/lessons/8.B3.test.ts`. Czytasz: ten dokument, `docs/KARTA-AUTORA.md` i swoją specyfikację `docs/specs/8.<id>.md`.

Karta to zwykła lekcja: `lesson.ts` eksportuje domyślnie `buildTestCard({...})`, a wynik jest obiektem `Lesson` zgodnym z kontraktem. Piszesz głównie dane, teksty kroków i ewentualnie jedną własną scenę z „kluczowym obrazem” karty.

## 1. Co robi szablon, a co piszesz Ty

| Szablon (nie piszesz) | Ty |
|---|---|
| stan `{ index, data, result, sim, extra }`; `result = spec.test(data)` liczony raz w `setup` | `data(env)` — dane ze świata Stacji (losowość tylko z `env.rng(k)`), `test(data)` — funkcja z `src/stats/htest.ts` |
| nakładka „karta testu” (`corner`, 8 wierszy: pytanie, dane, miara, bez efektu, wartość p, założenia, efekt, symulacja) wypełniana krok po kroku; wiersz właśnie wypełniony jest pogrubiony | wartości wierszy `pytanie`, `dane`, `miara` — **najwyżej 20 znaków** (reszta ma krótką treść domyślną) |
| pas BOTTOM: świat bez efektu — krzywa/słupki, ogony `accent`, kreska wyniku (+ lustrzana przy dwóch stronach), podpis `p = …` | wybór rozkładu: `tNull()`, `normalNull()`, `chi2Null()`, `fNull()` albo własny `ContinuousNull` / `DiscreteNull` |
| odpowiednik symulacyjny: liczony raz w kroku etapu `symulacja` (strumień 801, przedział — 802), histogram narastający w animacji 4 s, na osi świata bez efektu (gęstość w skali krzywej) albo na własnej osi; p = (skrajne + 1) / (losowania + 1) | `simulation.draw(data, rng)` — jedno tasowanie/losowanie; zwykle `drawPerData(d => permutationDraw(a, b, miara))` |
| treść domyślna kroków `swiat`, `zalozenia`, `efekt`, `symulacja`; wstawia brakujące kroki tych etapów; bez kroków `miara` — krok „Algorytm krok po kroku” z wzorami z `TestResult.steps` | kroki `pytanie` (pierwszy), `miara` (algorytm), `odpowiedz` (ostatni) — zawsze z własnym `what` i `why`; inne etapy nadpisujesz, gdy specyfikacja mówi więcej |
| fabryki trzech zadań stałych; kolejność zadań | treść zadań, dodatkowe zadania, `taskOrder` |
| ściąga: Twoje wzory + „świat bez efektu i wartość p”, „założenia”, „odpowiednik symulacyjny” | wzory słowne, symbole, PL–EN, Python, SQL (BigQuery), odnośniki; **bez C#** |
| — | piaskownica, pułapki (Demo jak w zwykłej lekcji), `glossary.ts` |

## 2. Pola opisu karty (`TestCardSpec<D, X>`, plik `types.ts`)

- `id`, `title` (nagłówek-pytanie ze specyfikacji), `cardName` (krótko do tytułu nakładki: „t Welcha”), `level`, `requires`, `defaultSeed`.
- `question: CardText` — tekst albo `(c) => tekst`; liczby z `c.result` / `c.data`.
- `data(env): D` — zwykłe dane (tablice, liczby; bez klas). `D` to typ Twoich danych.
- `test(data): TestResult`.
- `card` — `{ pytanie, dane, miara, swiat?, p?, zalozenia?, efekt?, symulacja? }`; każde pole to `CardText` albo `{ value, at?: idKroku }` (`at` — od którego kroku wiersz jest wypełniony). Wartości **≤ 20 znaków** („40 + 40 sesji”, „t = −2,09”, „−1,8 ms, d = −0,47”) — dłuższe rozpychają nakładkę poza rezerwę i test układu pada; pełne zdania należą do kroków. Domyślnie: `pytanie` od ekranu pytania, `dane` od kroku 1, `miara` od ostatniego kroku etapu `miara`, reszta od pierwszego kroku swojego etapu (`p` razem ze `swiat`).
- `nullDist: NullDistSpec` — patrz §4.
- `simulation: SimulationSpec<D>` — `kind: 'permutation' | 'bootstrap'`, `name` („tasowanie etykiet”), `resamples`, `draw`, `axis: 'null' | { domain, title }`, opcjonalnie `observed`, `tails`, `center`, `lead`, `unit` (odmiana do licznika na scenie), `interval: { resamples, level, draw, estimate }` — drugi rachunek w tym samym kroku (np. bootstrap przedziału obok permutacji).
- `assumptions: { short, text }[]` — `short` do karty i ściągi, `text` do kroku „Założenia” (litery a), b)… dokłada szablon).
- `steps: CardStep[]` — patrz §3.
- `params?` — suwaki kroków (`CardStep.controls`).
- `scene?(c): ActorSpec[]` — Twoja scena (pasy TOP i MIDDLE), `caption?`.
- `sandbox`, `traps`, `fixedTasks: { byHand, findError, breakAssumption }`, `tasks?`, `taskOrder?`, `sheet`.

`CardCtx` (argument wszystkich Twoich funkcji): `data`, `result`, `sim`, `extra`, `index` (0 = ekran pytania), `stage`, `stepId`, `env`, `reached(idKrokuAlboEtap)` — czy karta już tam doszła (włącznie z bieżącym krokiem).

## 3. Kroki (`CardStep`)

Pola: `id`, `stage` (`'pytanie' | 'miara' | 'swiat' | 'zalozenia' | 'efekt' | 'symulacja' | 'odpowiedz'`), `title`, `what?`, `why?`, `formulas?(c)`, `predict?`, `controls?`, `apply?(c) → X` (własny stan, np. wybrany wariant), `animate?`, `emphasize?(c)`, `caption?`.

- Kolejność etapów w środku jest dowolna (8.B10 ma założenia po symulacji) — szablon pilnuje tylko pierwszego (`pytanie`) i ostatniego (`odpowiedz`) kroku i unikalnych id. Kroków jednego etapu może być kilka (8.B3: trzy kroki `miara`).
- Krok bez `what`/`why` na etapie z treścią domyślną dostaje tekst szablonu (`{ id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' }` wystarczy).
- `animate.frame(prev, next, t)` zwraca **tylko aktorów Twojej sceny**; resztę obrazu (świat bez efektu, nakładkę) szablon bierze ze stanu przed krokiem, a dla t ≤ 0 i t ≥ 1 zwraca całe `view(prev)` / `view(next)`. `lead` — zdanie bez wyniku.
- Pierwszy krok etapu `symulacja` ma animację szablonu (chyba że podasz własną).
- Wzory: `term(nazwa, wartość, miejsca, tag?)`, `formula(wynik, expr, uwaga?)`, `resultTerm(r, klucz)`, `stepOf(r, klucz)` — klucze to `TestResult.steps[].key` (np. `'standardError'`, `'df'`) albo `'statistic' | 'pValue' | 'df' | 'estimate'`. Liczbę miejsc dobierz tak, żeby **pokazane składniki dawały pokazany wynik** (8.B3: szum różnicy 3 miejsca, margines 3 miejsca, końce przedziału we wzorze 3 miejsca, w zdaniu 2).

## 4. Świat bez efektu

```ts
nullDist: tNull({ domain: [-5, 5] })          // rozkład t o r.df stopniach + przerywany dzwon; ogony wg r.alternative
nullDist: chi2Null()                          // prawy ogon; fNull() analogicznie (r.df, r.df2)
nullDist: { kind: 'discrete', name: (r) => 'rozkład dwumianowy (25; 0,3)', axisTitle: 'przycięcia',
            pmf: (r) => [...{ x, p }], observed: () => 2,
            extreme: (x, r) => pmf(x) <= pmf(obs) * (1 + 1e-7) }   // reguła „słupki nie wyższe” (8.A5, 8.B12)
```

Pola wspólne: `name(r)`, `short?(r)` (do nakładki, ≤ 20 znaków; gotowe rozkłady go mają), `axisTitle`, `statLabel?`, `observed?(r)`, `tails?`, `center?` (środek dla dwóch stron, domyślnie 0), `digits?`, `showFrom?` (id kroku, od którego widać rozkład). `nullActors(spec, r, band)` możesz też wołać w piaskownicy i pułapkach.

## 5. Własna scena i układ kadru

Układ jest liczony w pikselach obszaru kroków (684 × 631, `SCENE_AREA.kroki`) i przeliczany na jednostki przez `pixels.ts` (`bandFromPx`). Nakładka ma zarezerwowany prawy górny prostokąt `CARD_RESERVED_PX` = 290 × 330 px (10 px od góry i od prawej; `cardRectPx()`); jej faktyczny rozmiar szacuje `estimateTableSize` z reguł `scene.css` (8 wierszy + nagłówek + tytuł ≈ 310 px wysokości; szerokość ≈ 137 px + 7,6 px × najdłuższa wartość).

| pas | piksele (od lewej / od góry) | kto rysuje |
|---|---|---|
| `BANDS.top` | x 14–368, y 40–196 (oś pasa na 0,9 jednostki nad dołem; tytuł osi schodzi ok. 45 px niżej) | autor: dane, kluczowy obraz |
| `BANDS.middle` | x 14–368, y 240–336 | autor: druga część obrazu (trójkąt, mozaika, schodki) |
| `BANDS.bottom` | x 24–660, y 352–592 | szablon: świat bez efektu i symulacja |
| nakładka | x 384–674, y 10–340 | szablon |

Rysuj **tylko w swoich pasach** — także podpisy (ich szerokość: ok. 8,8 px na znak w stylu `value`, 8 px `title`, 7 px `normal`). Lewa kolumna ma tylko ok. 354 px szerokości (12 jednostek): podpisy krótkie, zbiorcze podpisy zamiast osobnych przy każdym znaczniku. Ids aktorów stałe, bez przedrostków `null-`, `sim-`, `karta-`. Gotowiec: `dotRows({ id, groups: [{ values, color, name }], domain, band, axisTitle })` — rzędy klocków-sesji z osią (zwraca też `x(v)`, `rowBase`, `rowTop`, `axisY`). Kamera kroków `CARD_CAMERA`; dla piaskownicy, pułapek i zadań (bez nakładki — tam cały kadr jest Twój) `flatCamera(szer, wys, środek)`. To, co ma się pojawić później, rysuj od początku z `opacity: 0` (stałe klucze) albo dokładaj, gdy `c.reached('idKroku')`.

**Test układu (obowiązkowy w teście karty):** `expect(cardLayoutProblems(lesson, makeEnv(ziarno, {}))).toEqual([])` — na każdym kroku i w klatkach animacji sprawdza, że nakładka mieści się w rezerwie i że żaden podpis, kreska ani podpis osi, klocek, punkt linii czy płaszczyzna nie wchodzi w jej prostokąt (`cardIntrusions`).

## 6. Zadania stałe (`fixedTasks.ts`)

```ts
byHandTask({ id, prompt, result: welchTTest(PRZED, PO), digits: 2, tolerance: 0.02, solution: [...],
             showSteps?: [{ key: 'standardError', digits: 3 }], mistakes: [{ value, message }], hints, explanation })
findErrorTask({ id, context?, segments: [{ text, isError, why }], correctReasoning, hints, explanation })   // id s1…, samples same
breakAssumptionTask({ id, prompt, param: { id, label, values, format }, rates: (env) => number[] /* dla KAŻDEGO ustawienia */,
                      threshold, pick: 'smallest' | 'largest', expected, worlds, rateName, readouts?, hints, explanation })
```

- `byHand`: odpowiedź = `result.statistic` (albo `answer`), `answerText` i `samples` liczone same; pomyłki licz tą samą drogą co odpowiedź.
- `breakAssumption`: `rates(env)` liczy odsetki dla wszystkich ustawień na **wspólnych liczbach losowych** (jeden `env.rng(k)`), wynik jest zapamiętany na ziarno; scena pokazuje tylko bieżące ustawienie (słupek + próg), status jest prawdziwy przy każdym ustawieniu. Liczbę światów dobierz tak, żeby odpowiedź była ta sama na kilku ziarnach (8.B3: 10 000 światów, różnica od progu ≥ 3,5 błędu standardowego) i żeby `init` trwał < 300 ms.

## 7. Szkielet `src/lessons/8.X/lesson.ts`

```ts
import { buildTestCard, drawPerData, permutationDraw, tNull, formula, term, type CardStep } from '../../engine/testCard';
import { welchTTest } from '../../stats/htest';
import { lessonData, myStat, STREAM_DATA, RESAMPLES, type Data } from './model';
import { keyImage } from './scene';
import { sandbox } from './sandbox';  import { traps } from './traps';  import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';

const steps: Array<CardStep<Data>> = [
  { id: 'dane', stage: 'pytanie', title: 'Pytanie i dane wejściowe', what: (c) => `…${…}…`, why: '…', formulas: (c) => [ … ] },
  { id: 'miara', stage: 'miara', title: '…', what: (c) => `miara = … = ${…}`, why: '…', formulas: (c) => [ formula(term(…), [ … ]) ] },
  { id: 'swiat', stage: 'swiat', title: 'Świat bez efektu', what: (c) => …, why: … },   // albo bez what/why → tekst szablonu
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  { id: 'efekt', stage: 'efekt', title: 'Wielkość efektu', what: …, why: …, formulas: … },
  { id: 'symulacja', stage: 'symulacja', title: 'Odpowiednik symulacyjny' },
  { id: 'odpowiedz', stage: 'odpowiedz', title: 'Odpowiedź', what: (c) => …, why: '…' },
];

export default buildTestCard<Data>({
  id: '8.X', title: '…?', cardName: '…', level: 'rdzeń', requires: ['…'], defaultSeed: 1,
  question: (c) => `…`, data: (env) => lessonData(env.rng(STREAM_DATA)), test: (d) => welchTTest(d.before, d.after),
  card: { pytanie: '…?', dane: (c) => `…`, miara: (c) => `…` },
  nullDist: tNull(),
  simulation: { kind: 'permutation', name: 'tasowanie etykiet', resamples: RESAMPLES, axis: 'null',
                draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, myStat)) },
  assumptions: [{ short: '…', text: '…;' }],
  steps, scene: (c) => keyImage(c), sandbox, traps, fixedTasks, tasks: extraTasks, taskOrder: TASK_ORDER, sheet,
});
```

`sheet.ts` eksportuje `CardSheetSpec` (bez pól dokładanych przez szablon), `tasks.ts` — `fixedTasks: FixedTasks`, dodatkowe zadania i kolejność id.

## 8. Szkielet testu `tests/lessons/8.X.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import lesson from '../../src/lessons/8.X/lesson';
import { describeLesson, LESSON_TEST_TIMEOUT, resolveText, runSteps } from '../engine/lessonHarness';
import { cardLayoutProblems } from '../../src/engine/testCard';
import { makeEnv } from '../../src/engine/env';
import { expectArithmetic } from '../engine/sceneChecks';
import { richToPlain } from '../../src/engine/rich';

describeLesson(lesson);                                   // komplet kontroli testu dymnego
const REF = { t: …, df: …, p: … };                        // ze scipy (python)
describe('8.X', () => {
  it('wynik testu = scipy, na kilku ziarnach', () => { const { states } = runSteps(lesson, 1); expect(states[0].result.statistic).toBeCloseTo(REF.t, 9); });
  it('pokazane składniki dają pokazany wynik', { timeout: LESSON_TEST_TIMEOUT }, () => { /* teksty kroków i wzory przez expectArithmetic, ziarna 1–5 */ });
  it('kluczowe liczby specyfikacji w tekstach', () => { /* toContain('… = −2,09.') — z sąsiednim znakiem */ });
  it('symulacja bliska wzorowi', () => { /* states.at(-1).sim.pValue w rozsądnym pasie */ });
  it('układ: nic pod nakładką', () => { expect(cardLayoutProblems(lesson, makeEnv(1, {}))).toEqual([]); });
  it('zadanie stałe 3: ta sama odpowiedź na kilku ziarnach', { timeout: LESSON_TEST_TIMEOUT }, () => { /* gradeManipulation dla każdego ustawienia */ });
});
```

Wzorzec pełny (z rozpisaniem wzoru na linię liczb): `tests/lessons/8.B3.test.ts`.

## 9. Typowe pułapki

- **Kierunek**: testy dwóch grup w htest liczą „b względem a” (`welchTTest(przed, po)` → różnica po − przed). Odwrotna kolejność zmienia znak t i stronę ogona.
- **Kroki `TestResult.steps`** mają nazwy techniczne („błąd różnicy”, „wariancja a”) — w krokach używaj własnych nazw (`term('błąd standardowy różnicy', stepOf(r, 'standardError'), 3)`); wzory automatyczne to tylko zapas.
- **Liczby w napisach**: zero cyfr wpisanych na sztywno poza numerami lekcji; numer lekcji w nawiasie zapisuj „(zob. 7.1)” — inaczej sito zgłasza „kropkę dziesiętną”. Próg 5% → `fmtPct(ALPHA)`.
- **Etykiety słownika**: `[[termin]]` tylko dla haseł, które już istnieją (Grep `id: '…'` w `src/content/glossary.ts` i `src/lessons/*/glossary.ts`) albo które wprowadza Twoja karta. Hasła z lekcji jeszcze niezbudowanych (np. „rozkład t”, „d Cohena”) pisz zwykłym tekstem z nazwą angielską; nie definiuj ich u siebie (pierwsza definicja wygrywa, a test słownika padnie, gdy właściciel je doda).
- **Symulacja w stanie**: `draw` musi używać wyłącznie przekazanego `rng`; nie losuj w `scene` ani w `formulas`. `drawPerData` pamięta przygotowanie dla obiektu danych (bez wpływu na stan).
- **Stan autora (`extra`)**: zwykłe dane; `apply` jest czystą funkcją `CardCtx → X`.
- **Podpisy**: prawy górny prostokąt należy do nakładki (§5) — `cardLayoutProblems` to łapie. Podpisy wyników przy znacznikach łatwo nachodzą na nazwy rzędów; zbiorczy podpis u góry pasa jest bezpieczniejszy. Uruchom sito (`KONTROLA=8.X`) i usuń „podpisy” z kroków.
- **Rozkład dyskretny**: `extreme` podaj jawnie, gdy reguła dwustronna nie jest „odległość od środka” (testy dokładne: „słupki nie wyższe niż zaobserwowany”, tolerancja 1e-7).
- **Test dymny** (`tests/lessons.smoke.test.ts`) ładuje wszystkie lekcje naraz — gdy cudza lekcja w budowie się nie kompiluje, padnie cały plik. `describeLesson` w Twoim teście robi te same kontrole.
