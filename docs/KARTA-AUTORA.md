# Karta autora lekcji

Jedyny dokument, który czytasz w całości przed pisaniem. Do tego: swoja specyfikacja `docs/specs/<id>.md`, przegląd części `docs/specs/czesc-<n>.md` i spisy funkcji potrzebnych modułów (Grep `^export` w `src/stats/<moduł>.ts`, `src/world/<moduł>.ts`). Inne pliki otwieraj tylko punktowo (Grep albo fragment `offset/limit`), gdy karta odsyła po szczegół. Lekcje części 8 (karty testów): przeczytaj też `docs/KARTA-TESTU.md`.

## 1. Dyscyplina pracy

1. **Kolejność:** `model.ts` → `scene.ts` → `lesson.ts` (kroki) → `sandbox.ts` → `traps.ts` → `tasks.ts` → `sheet.ts` → `glossary.ts` → test. Każdy plik zapisuj od razu (Write), potem tylko Edit — nie przepisuj pliku w całości, gdy wystarczy Edit.
2. **Test lekcji najwyżej 3 razy** w całej pracy: po krokach, po całości, po poprawkach. Zawsze zwięźle — pokazuje tylko błędy i podsumowanie (sprawdzone w vitest 5.1):
   `npx vitest run tests/lessons/<id>.test.ts --reporter=agent`
   (`--reporter=dot` — kropki + błędy; pojedynczy upadły test: dopisz `-t "fragment nazwy"`).
3. **Test dymny jest zbędny** — Twój test woła `describeLesson`, czyli te same kontrole. Jeśli już: `npx vitest run tests/lessons.smoke.test.ts -t "<id> \(" --reporter=agent`.
4. **`npx tsc --noEmit` najwyżej 2 razy**, wynik filtruj do swoich plików (inne lekcje w budowie mają własne błędy): `npx tsc --noEmit 2>&1 | grep -E "lessons/<id>(/|\.test)"`.
5. **Narzędzie kontroli raz, na końcu:** `KONTROLA=<id> npx vitest run tests/tools --maxWorkers=1` (PowerShell: `$env:KONTROLA='<id>'; npx vitest run tests/tools --maxWorkers=1; Remove-Item Env:KONTROLA`). Potem: `.check/sito/<id>.md` — usterek „pewnych” ma być 0, „do oceny” przejrzyj; w `.check/teksty/<id>.md` przeczytaj sekcję „CO ZMIENIA ZIARNO” (Grep). Szczegóły reguł: `tests/tools/README.md`.
6. Gdy zmienisz `glossary.ts`: raz `npx vitest run tests/glossary.test.ts --reporter=agent`.
7. Nie czytaj całych dużych plików (`types.ts`, cudze `lesson.ts`, harness): Grep po nazwie i fragment. Jedno polecenie naraz; testy tylko własnych plików.
8. Liczby i klucze **przelicz w Pythonie** (`python -c` / skrypt w scratchpadzie, numpy/scipy); fragmenty Pythona ze ściągi uruchom.
9. Ziarno domyślne: tymczasowy test `tests/tmp-<id>-ziarno.test.ts` przeszukujący ziarna; wynik wyprowadź komunikatem nieudanej asercji (`expect(JSON.stringify(wyniki)).toBe('')` — reporter agent go pokaże), potem plik usuń. Kryteria zapisz w teście lekcji jako „przebieg domyślny”.
10. Pliki z końcami LF (Write tak zapisuje; nie używaj `Set-Content`). Bash heredoc zjada `\` — pliki tylko przez Write/Edit.

## 2. Kontrakt w pigułce (`src/engine/types.ts`)

Pliki lekcji `src/lessons/<id>/`: `model.ts` (stałe, czyste obliczenia, bez tekstów), `scene.ts` (budowa `SceneSpec`, pomocniki tekstów), `lesson.ts` (stan, kroki, `view`, animacje; **eksport domyślny** `Lesson`), `sandbox.ts` (`export const sandbox: Demo`), `traps.ts` (`export const traps: Trap[]`), `tasks.ts` (`export const tasks: Task[]`), `sheet.ts` (`export const sheet: Sheet`), `glossary.ts` (**eksport domyślny** `GlossaryEntry[]`). `lesson.ts` importuje resztę, nigdy odwrotnie. Folder = id; lekcja pojawia się sama, gdy ma folder i pozycję w `src/lessons/registry.ts`.

```
Lesson<S>  { id; title (= tytuł-pytanie ze specyfikacji); part; level: 'rdzeń'|'pogłębienie'|'dodatek'; requires: string[];
             defaultSeed?; question: Dyn<S,RichText>; params: ParamDef[]; setup(env): S; steps: Step<S>[];
             view(s, env): SceneSpec; sandbox: Demo; traps: Trap[]; tasks: Task[]; sheet: Sheet }
Env        { seed; params; answers (tylko do rysowania); rng(stream?): Rng }   // Rng: float() int(lo,hi) normal(m,sd) bool(p) fork()
Dyn<S,T> = T | ((state: S, env: Env) => T)        RichText: **pogr.**, *wyr.*, `kod`, [[termin]] / [[termin|tekst]], pusta linia = akapit
Step<S>    { id; title; what: Dyn (Co robimy); why: Dyn (Po co); formulas?(s, env): LiveFormula[]  // stan PO kroku
             predict?: PredictTask (przed krokiem); controls?: string[] (id z Lesson.params); apply(s, env): S;
             animate?: { duration (s); frame(prev, next, t, env): SceneSpec; lead?: Dyn — zdanie ze stanu PRZED, bez wyniku } }
ParamDef   { id; label; help?; kind: 'slider'|'toggle'|'choice'; default; min?; max?; step?; scale?: 'log'; values?: number[];
             options?: {value,label}[]; format?(v) }
LiveFormula{ result: FormulaTerm; expr: (string | FormulaTerm)[]; note? }   FormulaTerm { label; value; text; tag? }
Readout    { label; text; value?; tag?; strong? }        // text = value do pół ostatniego miejsca (harness)
SceneSpec  { camera: CameraSpec; actors: ActorSpec[]; overlays?: OverlaySpec[]; emphasize?: string[]; caption?; transition? }
CameraSpec { mode: 'ortho'|'persp'; position; target; viewHeight?; viewWidth? (ZAWSZE); fov?; orbit? }  // z góry: „góra” = −z
Aktorzy:   blocks { id; shape: 'box'|'sphere'|'cylinder'; items: BlockItem{key,pos,size,color,opacity?,tags?,glow?,info?}[]; glowMinSize? }
           lines  { id; series: { key; points: Vec3[]; color; width?; opacity?; dashed?; tags? }[] }
           axis   { id; from; to; ticks: {t: 0…1, label?}[]; title?; tickDir?; grid?: {dir,length}; opacity? }
           labels { id; items: { key; pos; text; style?: 'normal'|'value'|'title'|'muted'; color?; anchor?; tags?; opacity?; keepLit? }[] }
           plane  { id; center; size: [a,b]; normal: 'x'|'y'|'z' ('y'→[x,z], 'z'→[x,y], 'x'→[z,y]); color; opacity?; outline?; tags? }
Nakładki:  table { id; title?; columns; rows: { header; cells: {text, tag?, strong?}[] }[] } | tree { id; title?; root: TreeNode }
           + placement?: 'corner' (domyślnie, prawy górny) | 'corner-left' | 'bottom' (pas ≤ 45% wys., zostaw miejsce) | 'full'
Kolory:    role 'blue' 'orange' 'blueSoft' 'orangeSoft' 'neutral' 'muted' 'ink' 'grid' 'floor' 'accent' 'highlight' (zamiast #hex)
Demo<D>    { params; init(env): D; view(d, env); formulas?; readouts?; actions?: { id; label; run(d, env): Generator<D,D>; progress? }[]; intro? }
Trap       { id; title; claim (kusząca myśl w „…”); body; watch? (polecenie); demo?; fix?: { lessonId; text (sam temat) } }
Sheet      { words: {name, formula, note?}[]; symbols?: {tex, words}[]; english: {pl, en}[]; python: CodeSnippet[];
             sql: CodeSnippet[]; links: {label, lessonId? | url?}[] }       CodeSnippet { title; code; note? }  // bez csharp
GlossaryEntry { id (małe litery, = tekst w [[…]]); pl; en; definition (jedno zdanie); lessons: string[]; symbol?: {tex, words} }
```

Zadania — wspólne: `id`, `title`, `prompt`, `hints: [wskazówka, częściowe, pełny rachunek]`, `explanation` (po trafieniu albo na „Pokaż rozwiązanie”; może mówić wprost), `samples` (poprawna zalicza, błędna nie — sprawdza harness).
- `wybor`: `options: {id, text, correct, why}[]`, `multiple?`; `samples: {correct: id[], wrong: id[]}`.
- `liczbowe`: `answer`, `tolerance` (bezwzględna), `answerText`, `unit?` (`'%'` → answer/tolerance w punktach proc.), `mistakes?: {value, tolerance?, message}[]` (pierwsza pasująca wygrywa; nie może zachodzić na odpowiedź; message bez wyniku i bez `answerText`), `solution: RichText[]`, `demo?: Demo` (scena OD RAZU, przed odpowiedzią, z ziarna domyślnego — bez wyniku na scenie), `samples: {correct: string, wrong: string}`.
- `predykcja`: `input` (`number {min?,max?,step?,unit?,format?}` | `slider`/`range {min,max,step,unit?,format?}` | `choice {options}`), `reveal(answer, state, env) → {truthText, verdict: 'trafione'|'blisko'|'daleko', comment}`, `demo?` (jako zadanie), `revealAt?` (id późniejszego kroku), `samples: {correct, wrong}` (liczba, [a,b] albo id; zależą od `defaultSeed`).
- `manipulacja`: `demo`, `check(state, env) → {ok, status}`, `samples: {correct: Params, wrong: Params}`.
- `kolejnosc`: `items: {id, text, why}[]` w kolejności POPRAWNEJ. `znajdz-blad`: `context?`, `segments: {id, text, isError, why}[]`, `correctReasoning`. `dobierz-metode`: `options: {id, label}[]`, `scenarios: {id, text, correct, why}[]`. `studium`: `intro`, `stages: Task[]` (bez studium).

## 3. Szkielet minimalnej lekcji (sprawdzony: tsc + test zielone)

```ts
// model.ts
import { mean } from '../../stats/describe';
import type { Env } from '../../engine/types';
import { drawSessionFrames } from '../../world';
export const N = 10, STREAM_DATA = 1, DIGITS = 1, DEFAULT_SEED_X = 7;
export const STEP_ORDER = ['dane', 'srednia'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export function drawFrames(env: Env, n: number = N): number[] {
  return Array.from(drawSessionFrames(n, env.rng(STREAM_DATA), { decimals: DIGITS }).frameMs);
}
export const midRange = (xs: readonly number[]): number => (Math.max(...xs) + Math.min(...xs)) / 2; // typowa pomyłka
export function guessVerdict(g: number, xs: readonly number[]): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - mean(xs));
  if (d <= 1) return 'trafione';
  if (Math.abs(g - midRange(xs)) < d) return 'daleko'; // nazwana pomyłka nigdy nie jest „blisko”
  return d <= 3 ? 'blisko' : 'daleko';
}
```
```ts
// scene.ts — oś pionowa ≥ ok. 95 px od lewej krawędzi (tytuł osi ~175 px, wyśrodkowany nad osią)
import { fmtFixed, fmtInt } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, SceneSpec } from '../../engine/types';
import { DIGITS } from './model';
export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 };
const Y_MAX = 40, H = 8, X0 = -6.5, DX = 1.4, yOf = (ms: number): number => -4 + (ms / Y_MAX) * H;
export function sceneOf(xs: readonly number[], meanMs: number | null, grow = 1): SceneSpec {
  const right = X0 + Math.max(xs.length, 6) * DX;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-y', from: [X0 - 1, -4, 0], to: [X0 - 1, -4 + H, 0], ticks: axisTicks([0, Y_MAX], 4, fmtInt), tickDir: [-1, 0, 0], title: 'czas klatki [ms]' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: xs.map((ms, i) => {
      const h = Math.max(0.001, (ms / Y_MAX) * H * grow);
      return { key: `s${i}`, pos: [X0 + i * DX, -4 + h / 2, 0], size: [1, h, 0.2], color: 'blue', tags: ['sesja'], info: `sesja ${i + 1}: ${fmtFixed(ms, DIGITS)} ms` };
    }) },
  ];
  if (meanMs !== null) actors.push(
    { kind: 'lines', id: 'srednia', series: [{ key: 'm', points: [[X0 - 1, yOf(meanMs), 0.2], [right, yOf(meanMs), 0.2]], color: 'orange', width: 3, tags: ['srednia'] }] },
    { kind: 'labels', id: 'podpisy', items: [{ key: 'm', pos: [right, yOf(meanMs) + 0.5, 0.2], text: `średnia ${fmtFixed(meanMs, DIGITS + 1)} ms`, style: 'value', color: 'orange', anchor: 'right', tags: ['srednia'] }] });
  return { camera: CAM, actors, caption: meanMs === null ? 'Każdy słupek to jedna sesja.' : 'Pomarańczowa linia to średnia.' };
}
```
```ts
// lesson.ts
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, sum } from '../../stats/describe';
import { DEFAULT_SEED_X, DIGITS, N, drawFrames, guessVerdict, stepNo } from './model';
import { sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';
export interface State { phase: 0 | 1 | 2; frames: readonly number[] }   // faza + surowe wyniki losowań
const setup = (_env: Env): State => ({ phase: 0, frames: [] });
const view = (s: State): SceneSpec => sceneOf(s.frames, s.phase >= 2 ? mean(s.frames) : null);
export function meanFormula(s: State): LiveFormula {
  const total = sum(s.frames), m = total / s.frames.length;
  return { result: { label: 'średnia', value: m, text: fmtFixed(m, DIGITS + 1), tag: 'srednia' },
    expr: [{ label: 'suma czasów klatki', value: total, text: fmtFixed(total, DIGITS), tag: 'sesja' }, '/', { label: 'liczba sesji', value: s.frames.length, text: fmtInt(s.frames.length) }] };
}
export const PREDICT_MEAN = 'x-p-srednia';
const SAMPLE_MEAN = mean(drawFrames(makeEnv(DEFAULT_SEED_X, {})));   // samples liczone, nie wpisane
const predictMean: PredictTask = {
  kind: 'predykcja', id: PREDICT_MEAN, title: 'gdzie stanie średnia',
  prompt: `Słupki pokazują ${fmtCount(N, 'sesję', 'sesje', 'sesji')}. **Ile wyniesie średni czas klatki?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 40, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: ['Średnia leży między najniższym a najwyższym słupkiem.', 'Wysokie słupki ciągną średnią w górę, niskie w dół.', 'Dodaj wysokości słupków i podziel przez ich liczbę.'],
  explanation: 'Średnia to suma podzielona przez liczbę sesji.',
  reveal: (answer, state) => {
    const xs = (state as State).frames, verdict = guessVerdict(Number(answer), xs);
    return { truthText: `${fmtFixed(mean(xs), DIGITS + 1)} ms`, verdict, comment: verdict === 'trafione' ? 'Dobre oko.' : 'Średnia słucha wszystkich słupków, nie tylko skrajnych.' };
  },
  samples: { correct: Math.round(SAMPLE_MEAN * 2) / 2, wrong: 0 },
};
const steps: Array<Step<State>> = [
  { id: 'dane', title: `${fmtCount(N, 'sesja', 'sesje', 'sesji')} z Areny`,
    what: (s) => `Losujemy ${fmtCount(N, 'sesję', 'sesje', 'sesji')} z Areny. Najkrótsza klatka trwa ${fmtFixed(Math.min(...s.frames), DIGITS)} ms, najdłuższa ${fmtFixed(Math.max(...s.frames), DIGITS)} ms.`,
    why: `Widać, jak bardzo sesje się różnią. W kroku ${stepNo('srednia')} streścimy je jedną liczbą.`,
    apply: (s, env) => ({ ...s, phase: 1, frames: drawFrames(env) }),
    animate: { duration: 1.5, lead: 'Wpuszczamy sesje na scenę.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : sceneOf(next.frames, null, ease(t))) } },
  { id: 'srednia', title: 'Średnia', predict: predictMean,
    what: (s) => `Dodajemy czasy wszystkich sesji i dzielimy przez ich liczbę. To [[średnia]] (mean): ${fmtFixed(mean(s.frames), DIGITS + 1)} ms.`,
    why: `Jedna liczba zastępuje ${fmtInt(N)} słupków, więc można ją porównać z inną strefą.`,
    formulas: (s) => [meanFormula(s)], apply: (s) => ({ ...s, phase: 2 }) },
];
const lesson: Lesson<State> = { id: '<id>', title: 'Ile trwa typowa klatka?', part: 1, level: 'rdzeń', requires: [], defaultSeed: DEFAULT_SEED_X,
  question: 'Sesje w Arenie mają różne czasy klatki. Jaką jedną liczbą je streścić?', params: [], setup, steps, view, sandbox, traps, tasks, sheet };
export default lesson;
```
```ts
// sandbox.ts (podobnie pokaz pułapki: Demo z przełącznikiem kind: 'toggle', w traps.ts → { id, title, claim, body, watch, demo, fix })
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo } from '../../engine/types';
import { mean } from '../../stats/describe';
import { DIGITS, drawFrames } from './model';
import { sceneOf } from './scene';
export const sandbox: Demo<{ frames: number[] }> = {
  params: [{ id: 'n', label: 'Liczba sesji', kind: 'slider', default: 10, min: 2, max: 12, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ frames: drawFrames(env, Number(env.params.n)) }),
  view: (s) => sceneOf(s.frames, mean(s.frames)),
  readouts: (s) => [{ label: 'średnia', text: `${fmtFixed(mean(s.frames), DIGITS + 1)} ms`, value: mean(s.frames), tag: 'srednia', strong: true }],
  intro: 'Zmieniaj liczbę sesji i ziarno (pole „Ziarno” pod sceną). Patrz, jak skacze średnia przy małej liczbie sesji.',
};
```
```ts
// tasks.ts — zadanie liczbowe z pomyłkami i sceną przed odpowiedzią
import { fmtList, fmtNum } from '../../engine/format';
import type { NumericTask, Task } from '../../engine/types';
import { mean, median, sum } from '../../stats/describe';
import { sceneOf } from './scene';
export const Z1 = [18, 20, 22, 40] as const;
const z1: NumericTask = {
  kind: 'liczbowe', id: '<id>-z1', title: 'Średnia czterech sesji', unit: 'ms',
  prompt: `Cztery sesje mają czasy klatki ${fmtList(Z1.map((v) => `${fmtNum(v)} ms`))}. Ile wynosi średni czas klatki?`,
  answer: mean(Z1), tolerance: 0.05, answerText: `${fmtNum(mean(Z1))} ms`,
  mistakes: [
    { value: median(Z1), message: 'To środkowa wartość (mediana). Średnia bierze pod uwagę wszystkie czasy.' },
    { value: sum(Z1), message: 'To suma czasów. Brakuje dzielenia przez liczbę sesji.' },
  ],
  hints: ['Średnia to suma podzielona przez liczbę wartości.', `Suma czasów wynosi ${fmtNum(sum(Z1))} ms.`,
    `średnia = ${Z1.map((v) => fmtNum(v)).join(' + ')} / ${Z1.length} = ${fmtNum(sum(Z1))} / ${Z1.length} = ${fmtNum(mean(Z1))} ms`],
  solution: [`średnia = suma czasów / liczba sesji = ${fmtNum(sum(Z1))} / ${Z1.length} = ${fmtNum(mean(Z1))} ms`],
  explanation: 'Jedna długa sesja podnosi średnią powyżej trzech pozostałych czasów.',
  demo: { params: [], init: () => ({ frames: [...Z1] }), view: (s: { frames: number[] }) => sceneOf(s.frames, null) },
  samples: { correct: fmtNum(mean(Z1)), wrong: fmtNum(median(Z1)) },
};
export const tasks: Task[] = [z1];   // wybor: options [{ id, text, correct: false, why: 'Kusi, bo… Ale…' }], samples { correct: ['id'], wrong: ['id'] }
```
```ts
// sheet.ts
import type { Sheet } from '../../engine/types';
export const sheet: Sheet = {
  words: [{ name: 'średnia', formula: 'suma wszystkich wartości / liczba wartości' }],   // widok wstawia „ = ” między name i formula
  english: [{ pl: 'średnia', en: 'mean' }],
  python: [{ title: 'Średnia czasu klatki', code: 'import numpy as np\n\nczas_ms = np.array([18, 20, 22, 40])\nprint(czas_ms.mean())  # 25.0', note: 'Wynik: 25.0.' }],
  sql: [{ title: 'Średni czas klatki w Arenie', code: "SELECT AVG(sredni_czas_klatki_ms) AS srednia_ms\nFROM `projekt.stacja.sesje`\nWHERE strefa = 'arena';" }],
  links: [{ label: 'Mediana i średnia ucinana', lessonId: '1.3' }],
};
// glossary.ts: const entries: GlossaryEntry[] = [{ id, pl, en, definition, lessons: ['<id>'] }]; export default entries;
```

## 4. Pomocniki silnika (używaj zamiast własnych kopii)

`src/engine/format.ts` (liczby po polsku: przecinek, spacja tysięcy, minus „−”):
- `fmtNum(x, maxDigits = 2)` — bez zbędnych zer („0,3”); `fmtFixed(x, d)` — dokładnie d miejsc („0,30”; **dla liczb, które się zmieniają z suwakiem/ziarnem**); `fmtInt(n)` — „10 000”; `fmtPct(x, d = 0)` — ułamek → „16%”; `fmtSigned(x, d?)` — „+1,8”/„−1,8”; `fmtP(p)` — „0,013”/„< 0,001”; `fmtFraction(a, b)` — „19 / 118”.
- `plural(n, one, few, many, fraction?)` — sama forma; `fmtCount(n, 'sesja', 'sesje', 'sesji')` — „5 sesji” (mianownik/biernik); `fmtCountCase(n, 'sesji', 'sesjach', fraction?, digits?)` — przypadki zależne („przy 1 sesji”, „z 15 034 rund” → `fmtCountCase(n, 'rundy', 'rund')`); `verbFor(n, 'trwała', 'trwały', 'trwało')`; `krotnie(x, d = 1)` — „1,9 raza”, „2 razy”, „1 raz”.
- `fmtList(items, conj = 'i')` — „a, b i c”; `fmtDeg(x, d = 1, {wrap?})` — 360° → „0°”; `fmtPctPair(part, d = 0)` — dwa odsetki dające 100%; `gridRuns(values, grid)` + `fmtRuns(runs, {unit?, fmt?, conj?})` — „od 2 do 4,5 ms i 6 ms”; `stripUnit`, `parseNumber`; stałe `MINUS`, `THIN_NBSP`, `NO_VALUE`.

`src/engine/scales.ts`: `linearScale(domain, range)`, `logScale(…)` (z `.invert`); `niceTicks(min, max, n)` — okrągłe wartości; `axisTicks(domain, n, format, 'linear'|'log')` — gotowe `AxisTick[]` (**format musi mieć tyle miejsc, ile wymaga krok kresek**, inaczej „18 · 18 · 19”); `logMinorTicks(domain, {multipliers?, skip?})`; `logAxisTicks(domain, n, format, multipliers?)`; `binCounts(values, {min, max, bins, count?})`.

`src/engine/anim.ts`: `ease(p)`, `phase(t, a, b)` — postęp fazy [a, b], `lerp`, `lerp3`, `clamp01`, `mixBlocks(from, to, p)` — klocki po kluczach (gasną/pojawiają się), `mixLabels(from, to, p)`, `lerpCamera(a, b, p)`.

`src/engine/pixels.ts`: `SCENE_AREA` (kroki/piaskownica 684×631, pułapki 667×450, zadania 624×470), `framePoint(cam, area, {left|right, top|bottom}, z?)` — punkt w pikselach od krawędzi kadru, `pixelsPerUnit`, `unitsPerPixel`, `visibleHeight`, `frameBounds`.

`src/engine/formula.ts`: `formulaRepeatsResult(f)` — wzór z jednym składnikiem o napisie wyniku kończy się na podstawieniu (silnik robi to sam). `src/engine/env.ts`: `makeEnv(seed, params, answers?)`, `DEFAULT_SEED`. `src/engine/rich.ts`: `richToPlain`, `richTerms`.

Świat i statystyka: generatory z `'../../world'` (jawny rng: `env.rng(S)`; niezależne „światy”: `const r = env.rng(S); r.fork(), r.fork()…`); prawdę bez losowania dają funkcje `…Truth`. Często potrzebne: `drawSessionFrames(n, rng, {zone?, hardwareShares?, sdMs?, decimals?, minMs?})` → `{hardware (0 słaby, 1 średni, 2 mocny), frameMs}`, `sessionFramesTruth`, `drawSessionLog`, `drawPlayerWorld`, `drawSessionDurations`, `durationsFromZ`, `meanDuration`, `ZONES` (id małymi literami: 'hol', 'arena', …). `src/stats/describe.ts`: `mean`, `median`, `sum`, `variance(xs, ddof = 1)`, `sd(xs, ddof = 1)`, `histogram`, `histogramPeaks`, `modes`. Spis każdego modułu: Grep `^export` w pliku.

## 5. Szkielet testu `tests/lessons/<id>.test.ts` (cel ok. 300 linii, < 10 s)

```ts
import { expect, it } from 'vitest';         // describe(…) dodaj, gdy grupujesz testy
import { findTerm } from '../../src/content/glossary';
import { makeEnv } from '../../src/engine/env';
import { richToPlain } from '../../src/engine/rich';
import { gradeTask } from '../../src/engine/tasks';
import type { LiveFormula, NumericTask, PredictTask, Task } from '../../src/engine/types';
import lesson, { PREDICT_MEAN, type State } from '../../src/lessons/<id>/lesson';
import { AREA, animationContinuityProblems, expectArithmetic, labelProblems } from '../engine/sceneChecks';
import { LESSON_TEST_TIMEOUT, describeLesson, resolveText, runSteps } from '../engine/lessonHarness';

describeLesson(lesson);                        // kontrakt, kroki naprzód/wstecz, determinizm, predykcje, dema na skrajach, samples zadań
const DEFAULT = lesson.defaultSeed!, ANSWERS = { [PREDICT_MEAN]: 20 };
const idx = (id: string): number => lesson.steps.findIndex((s) => s.id === id);
const formulasAt = (k: number, st: State[], env: ReturnType<typeof makeEnv>): LiveFormula[] => lesson.steps[k].formulas?.(st[k + 1], env) ?? [];
const formulaText = (f: LiveFormula): string => `${f.expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${f.result.text}`;
const task = (id: string): Task => lesson.tasks.find((t) => t.id === id)!;

it('przeliczenie inną drogą (3 ziarna)', () => {             // NIE importuj funkcji z model.ts — licz pętlą z surowego stanu
  for (const seed of [DEFAULT, 2, 12345]) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const xs = states[idx('srednia') + 1].frames;
    let total = 0; for (const v of xs) total += v;
    expect(formulasAt(idx('srednia'), states, env)[0].result.value).toBeCloseTo(total / xs.length, 9);
  }
});
it('pokazane składniki dają pokazany wynik (ziarna 1–20)', { timeout: LESSON_TEST_TIMEOUT }, () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);   // runSteps raz na ziarno
    let found = 0;
    lesson.steps.forEach((step, k) => {
      for (const f of formulasAt(k, states, env)) found += expectArithmetic(formulaText(f), `ziarno ${seed}, ${step.id}`);
      found += expectArithmetic(richToPlain(resolveText(step.what, states[k + 1], env)), `ziarno ${seed}, ${step.id}, co robimy`);
    });
    expect(found).toBeGreaterThan(0);
  }
});
it('typowa pomyłka nigdy nie jest „blisko” (ziarna 1–20)', () => {
  const p = lesson.steps[idx('srednia')].predict as PredictTask;
  for (let seed = 1; seed <= 20; seed++) {
    const { states, env } = runSteps(lesson, seed, {}, ANSWERS);
    const xs = states[idx('srednia') + 1].frames, mid = (Math.max(...xs) + Math.min(...xs)) / 2, m = xs.reduce((a, b) => a + b, 0) / xs.length;
    if (Math.abs(mid - m) > 1) expect(p.reveal(mid, states[idx('srednia') + 1], env).verdict).toBe('daleko');
  }
});
it('klucze odpowiedzi, zaokrąglony wpis przyjęty, pomyłka odrzucona', () => {
  const z1 = task('<id>-z1') as NumericTask;
  expect(z1.answer).toBe(25);                  // liczba ze specyfikacji / z Pythona
  expect(gradeTask(z1, '25 ms').correct).toBe(true);
  expect(gradeTask(z1, '21').correct).toBe(false);
});
it('podpisy w kadrze: kroki (3 ziarna), piaskownica na skrajach, pułapki, sceny zadań', () => {
  for (const seed of [DEFAULT, 2, 12345]) runSteps(lesson, seed, {}, ANSWERS).views.forEach((v, i) => expect(labelProblems(v, AREA.kroki.W, AREA.kroki.H, `${seed}/${i}`)).toEqual([]));
  for (const n of [2, 12]) { const env = makeEnv(DEFAULT, { n }); expect(labelProblems(lesson.sandbox.view(lesson.sandbox.init(env), env), AREA.piaskownica.W, AREA.piaskownica.H, `n=${n}`)).toEqual([]); }
  // pułapki: AREA.pulapki przy każdym położeniu przełączników; zadania z demo: AREA.zadania
});
it('animacje: t=0 / t=1, ciągłość, klatka < 8 ms', () => {
  const { states, env, views } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    expect(step.animate.frame(states[k], states[k + 1], 0, env)).toEqual(views[k]);
    expect(step.animate.frame(states[k], states[k + 1], 1, env)).toEqual(views[k + 1]);
    const t0 = performance.now(); for (let i = 1; i < 20; i++) step.animate.frame(states[k], states[k + 1], i / 20, env);
    expect((performance.now() - t0) / 19).toBeLessThan(8);
  });
  expect(animationContinuityProblems(lesson, DEFAULT)).toEqual([]);
});
it('odnośniki [[…]] trafiają w słownik', () => {
  const { states, env } = runSteps(lesson, DEFAULT, {}, ANSWERS);
  const texts = [resolveText(lesson.question, states[0], env), ...lesson.steps.flatMap((s, k) => [resolveText(s.what, states[k + 1], env), resolveText(s.why, states[k + 1], env)])];
  for (const t of lesson.tasks) texts.push(t.prompt, t.explanation, ...t.hints);   // + pułapki, why opcji, predykcje
  for (const text of texts) for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)) expect(findTerm(m[1]), m[1]).toBeDefined();
});
```
Dopisz według lekcji: twierdzenia losowe na wielu ziarnach (progi w błędach standardowych albo „≥ 6 z 8 ziaren”), manipulacje na siatce wszystkich ustawień × kilka ziaren, „przebieg domyślny” (kryteria ziarna), teksty sprawdzaj całym fragmentem ze znakiem po liczbie (`toContain('0,30 ms')`), słowa dziel na wyrazy (regex „kości” łapie „wysokości”).

## 6. Lista kontrolna treści

**Liczby i losowość**
- Żadnej liczby na sztywno w tekście, tytule, predykcji, ściądze: stałe z `model.ts`/`src/world` + `format.ts`. Liczby słownie („dziesięć”) też z liczby.
- Każde zdanie prawdziwe przy KAŻDYM ziarnie. Zdanie zależne od losowania ma warianty (remis, odwrotny kierunek, „w tym losowaniu”) i test na wielu ziarnach; sprawdź też 2 i 12345. Wynik losowania podpisz „w tym losowaniu”, obok kotwica bez losowania.
- Słowa ogólne („zawsze”, „tylko wtedy”, „nigdy”, „połowa”, „większość”, „kilka” = 2–9) sprawdź na brzegach: n = 1, p = 0,5, równe grupy, skrajne suwaki. „Prawdziwe mniej więcej” = błąd.
- Pokazane składniki dają pokazany wynik; liczby stojące obok siebie (odczyt i wzór, scena i wzór, krok i piaskownica) z TYCH SAMYCH zaokrągleń. Dobierz liczbę miejsc tak, by zapis był dokładny, albo licz wynik z pokazanych liczb. Odsetki dopełniające: `fmtPctPair` albo dopełnienie z pokazanego. Wartości pośrednie licz z dokładnych, zaokrąglaj raz.
- Jedna wielkość = jedna liczba miejsc w całej lekcji i przy każdym położeniu suwaka (`fmtFixed`), tak samo w sąsiednich lekcjach (0,30 a nie raz 0,3).
- „Te same dane” w kroku, pułapce i piaskownicy = ta sama funkcja i strumień (albo wprost: „nowe losowanie”). Domyślne ustawienia piaskownicy równe krokom dają te same liczby.
- Prawda ≠ symulacja: „naprawdę: 1/2 (w symulacji 47,0%)”. „Zwykle/średnio” mówi o metodzie (wielu próbach), nie o jednej policzonej liczbie.
- Zadanie dopasowania do danych: warunek liczony z danych, a podpowiedzi i wyjaśnienie nie twierdzą stałej odpowiedzi.
- Skrajne suwaki: bez NaN i dzielenia przez zero; ciche przycięcie wartości opisz w odczycie; flagi i statusy z danych, nie z modelu. Wartości niefizyczne (ujemny czas) obetnij albo wyjaśnij.
- Remisy: nigdy `indexOf(Math.max(...))` — zbierz wszystkie najlepsze.
- Czas: setup i krok < 300 ms, przeliczenie dema < 300 ms, klatka < 8 ms — części niezależne od t licz raz (pamięć podręczna w module).

**Teksty i terminy**
- Polski, krótkie zdania; bez wykrzykników, „warto zauważyć”, „kluczowe jest”, „należy pamiętać”. Cudzysłowy zawsze „…”.
- Pierwsze użycie terminu: [[termin]] (nazwa angielska). Termin nie pada przed wprowadzeniem (także w predykcji przed krokiem i w podpisie osi). Jeden termin = jedno znaczenie w lekcji, słowniku i ściądze.
- Bez nieobjaśnionych liter i symboli (x, g, k, a, b, e^…): wzór słowny z podstawionymi liczbami; e objaśnij przy pierwszym użyciu. Nie odsyłaj do funkcji aplikacji (`stationaryDistribution`).
- „Co robimy” = co dzieje się na scenie; „Po co” = czemu służy i co wynika dla następnego kroku (nie powtarza „Co robimy”, nie przeskakuje ogniw rozumowania).
- Wzory: etykiety składników bez „=” w środku; podstawienie zostaje widoczne („4 × (5 − 1) / 5”, nie „4 × (4) / 5”); nawiasy w wierszu słownym („odsetek × (1 − odsetek)”); spacje wokół „=” i po „:”. Liczba ważna dla rozumowania zawsze ze wzorem.
- Odmiana przy każdej liczbie zmiennej: rzeczownik (`fmtCount`/`fmtCountCase`), czasownik (`verbFor`), krotność (`krotnie`), ułamek („1,5 sesji”), przyimek „z” → dopełniacz; rodzaj zgodny z pytaniem.
- Nazwy stref: ze zmiennej — „w strefie Arena” (bez odmiany); wpisane w zdanie — można odmienić („w Arenie”).
- Treść zadania zawiera wszystkie dane do rachunku; polecenie dotyczy tego, co widać PRZED odpowiedzią; pytanie jednoznaczne. Predykcja i zadanie nie mają odpowiedzi podanej wcześniej (w pytaniu lekcji, w poprzednim kroku).
- `demo` zadania-predykcji pojawia się dopiero PO odpowiedzi (`taskView` ukrywa scenę) — treść nie może pisać „na scenie widać…”. W „znajdź błąd” podpowiedź 2 wskazuje najwyżej jeden z błędnych fragmentów.
- Tekst obiecujący coś w piaskownicy/pokazie działa przy ustawieniach domyślnych albo mówi, co ustawić. „Zmień ziarno” = pole „Ziarno” / przycisk „Nowe ziarno” pod sceną.
- Nie komentuj przypadkowych zbieżności liczb jak reguły. Kolory opisuj bez motywu (bez „ciemny/jasny/czarny”); język kolorów jak w przeglądzie części.

**Kroki, predykcje, zadania**
- Krok z animacją ma `animate.lead` bez wyniku; `frame(t ≤ 0) = view(prev)`, `frame(t ≥ 1) = view(next)`; linie ze stałą liczbą punktów.
- Treść i podpowiedzi predykcji/zadań to stałe napisy bez liczb zależnych od ziarna.
- Podpowiedzi: 1 — kierunek, bez metody i wyniku; 2 — częściowe, nie rozstrzyga wszystkiego; 3 — pełny rachunek z liczbami. Nazwy w podpowiedziach = etykiety suwaków na ekranie.
- Błędne opcje: „Kusi, bo… Ale…”, bez zdradzania poprawnej; liczba w uzasadnieniu policzona funkcją.
- `mistakes`: wartość tą samą funkcją co odpowiedź; od najwęższych; przedziały nie zachodzą na siebie ani na odpowiedź; `message` mówi, co poszło nie tak, bez wyniku.
- Znajdź błąd: fragment „poprawny” nie może być pochopnym wnioskiem ani przeczyć innemu `why`.
- Manipulacja: `check` prawdziwy przy każdym ustawieniu (także nawrót); „najmniejsze/najlepsze” liczone po WSZYSTKICH ustawieniach (stan dema zawiera dane dla całej siatki); porównania brzegowe na liczbach całkowitych. Polecenie „aż odczyt spadnie poniżej X” — sprawdź zaokrąglenie odczytu.
- Pokaz po odpowiedzi nie przeczy poprawnej opcji przy żadnym ziarnie; odchyłkę od reguły (4,3 zamiast 4) tłumaczy.

**Ściąga, kod, granice**
- Ściąga: wzory słowne (para „name = formula” czyta się jak równanie; formula nie zaczyna się od „=” ani „≈”), symbole objaśnione słowami, PL–EN, Python (uruchomiony; `note` = prawdziwy wydruk przy podanym ziarnie; sensowne rozmiary danych, nie p99 z 10 wartości) i SQL BigQuery (przejrzany; `COUNT(kol)` pomija NULL). **Bez C#.** Etykiety odnośników = sam temat (numer dopisuje widok), `lessonId` z registry.
- Lekcja nie importuje Three.js, DOM ani cudzych folderów lekcji; bez `Math.random`, `Date`. Stan nigdy nie zmieniany w miejscu. Stałe id aktorów i klucze między fazami; pułapki i zadania płaskie (ortho).
- Moduły wspólne (`src/engine`, `src/shell`, `src/styles`, `src/stats`, `src/world`, `src/content`, `registry.ts`, `tests/engine`, `tests/tools`) tylko do czytania; brak → obejście w lekcji + życzenie w raporcie. Nie pisz lokalnych generatorów, gdy są w `src/world`.
- Specyfikacja mówi CO, Ty JAK; błędne/niewykonalne miejsce → najprostsza poprawna wersja + odstępstwo w raporcie (z rachunkiem).

## 7. Ustalenia spójności (dla całego kompendium)

- **SQL** (nowe lekcje; inne nazwy w specyfikacji → te i odstępstwo w raporcie): tabele `` `projekt.stacja.<tabela>` `` w odwróconych apostrofach. `sesje` — wiersz = sesja: `sesja_id`, `uzytkownik`, `dzien` (DATE), `build` (STRING, '1.5'), `strefa` (id małymi literami: 'hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena'), `klasa_sprzetu` (**INT64: 0 słaby, 1 średni, 2 mocny** — przy pierwszym użyciu komentarz `-- 0 słaby, 1 średni, 2 mocny`), `sredni_czas_klatki_ms`, `dlugosc_min`, `awaria` (BOOL), `przyciecie` (BOOL), `czas_startu` (TIMESTAMP). `klatki` — wiersz = klatka/próbka: `sesja_id`, `czas` (TIMESTAMP), `strefa`, `czas_klatki_ms`. `zdarzenia`: `sesja_id`, `czas`, `typ`, `x`, `y`, `z`. `probki_pozycji`: `sesja_id`, `czas`, `x`, `y`, `z`, `strefa`. Liczba sesji = `COUNT(DISTINCT sesja_id)`, liczba graczy = `COUNT(DISTINCT uzytkownik)` — sesja to nie gracz. Podstawa: `sesja_id` w 14 ściągach (0–2, 4, 5, 7.1) wobec 4 z `session_id`; `klasa_sprzetu` w 9 ściągach, kody jak w `src/world` (`hardware` 0/1/2), lekcji 0.2 i 1.5; strefy małymi literami w 44 z 50 zapytań; `sredni_czas_klatki_ms` w `sesje`, a `czas_klatki_ms` w `klatki` jak w pilocie 7.1 i części 6.
- **Odchylenie standardowe:** opis zebranych danych („rozrzut tych sesji”, części 0–3) → przez liczbę wartości: `sd(xs, 0)`, `np.std(x)`, `STDDEV_POP`. Szacowanie całości z próby (błąd standardowy, przedziały, testy; część 5+ i lekcja 1.5) → przez (liczba sesji − 1): `sd(xs, 1)`, `np.std(x, ddof=1)`, pandas `.std()`, `STDDEV_SAMP`. `sd`/`variance` w `src/stats` mają domyślnie ddof = 1 — **zawsze podawaj drugi argument**. Gdy lekcja używa obu, nazwij to wprost. Brzmienie: „przez (liczba sesji − 1)”. Podstawa: 1.4, 1.6, 1.9, 1.10 i 1.8 po kontroli liczą przez n; 1.5 uczy n − 1; część 6 estymuje przez n − 1.
- **Tolerancja zadań liczbowych:** co najmniej pół jednostki ostatniego miejsca, z jakim lekcja sama pokazuje tę wielkość (szanse z dwoma miejscami → ±0,005; ms z jednym → ±0,05; procenty całkowite z `unit: '%'` → ±0,5), chyba że treść wprost żąda większej dokładności. Wynik zaokrąglony „po ludzku” musi przejść.
- **„Trafione/blisko” w predykcjach:** trafione = w granicach dokładności odczytu; blisko = dobre rozumowanie z niedokładnym rachunkiem. Każda nazwana pomyłka ze specyfikacji (typowa intuicja, którą lekcja prostuje) dostaje „daleko” przy każdym ziarnie — sprawdzaj ją przed progiem „blisko” (wzór `guessVerdict`), test na ziarnach 1–20. Typ zgodny z rachunkiem jest trafiony, nawet gdy los wypadł inaczej — powiedz to w komentarzu.
- **Nazwy:** powtórzenie = trial, próba = sample; „typowy rozrzut” = jedno odchylenie wyniku losowania, „zasięg błędu (19 z 20)” = 2 typowe rozrzuty (bez trzeciej nazwy); pierwiastek z (p × (1 − p) / n) = „typowy rozrzut częstości”; „odchylenie standardowe” ≠ „odchylenie od średniej” (deviation from the mean); miejsce percentyla „1 + (liczba − 1) × p / 100”; „środkowe 90% wyników leży od … do …”; „punkt procentowy” zawsze w pełni.
- **Świat:** w Arenie mocny sprzęt szybszy (16 ms), słaby wolniejszy (25 ms), średni 20 ms; rozkład czasu klatki Areny ma jeden garb (ok. 19,6 ms), nie „trzy garby”. „Prawda” Areny liczona z populacji lekcji różni się o setne między lekcjami — powiedz to zdaniem albo bierz prawdę z funkcji `…Truth`.

## 8. Słownik

- Czy hasło istnieje: Grep `id: '<termin>'` w `src/content/glossary.ts` i `src/lessons/*/glossary.ts`.
- Istnieje → użyj `[[termin]]`. Chcesz być na liście lekcji hasła: dodaj wpis o tym samym `id` z definicją **identyczną co do znaku** i `lessons: ['<id>']` (scalanie łączy listy). Definicja nie pasuje do Twojej lekcji → nie zmieniaj cudzego pliku, zgłoś życzenie.
- Nowe hasło: `id` małymi literami = tekst w [[…]]; definicja jednym zdaniem (bez kropki w środku), bez żargonu, pojęciami znanymi w najwcześniejszej lekcji, która go używa (scalanie idzie w kolejności spisu, wygrywa pierwsza definicja).
- Po zmianie: `npx vitest run tests/glossary.test.ts --reporter=agent`.

## 9. Raport autora

Krótko: co zbudowane; ziarno i kryteria; liczby przeliczone w Pythonie; odstępstwa od specyfikacji z uzasadnieniem rachunkowym; życzenia do modułów wspólnych; wynik testu, tsc (filtr) i sita (pewne = 0).
