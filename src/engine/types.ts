/**
 * KONTRAKT LEKCJI — wspólny dla wszystkich lekcji kompendium (rozdz. 3.2 planu).
 *
 * Główna zasada: lekcja to DANE + CZYSTE FUNKCJE. Lekcja nigdy nie dotyka Three.js ani DOM.
 *   stan      = setup(env), potem kolejno steps[i].apply(stan, env)      — czyste funkcje
 *   obraz     = view(stan, env) → SceneSpec (deklaratywny opis sceny)     — czysta funkcja
 *   silnik    = porównuje nowy SceneSpec z poprzednim i płynnie przechodzi między nimi
 *
 * Skutki:
 *   - krok wstecz = policz stan od początku do kroku n−1 i narysuj (bez odwracania animacji),
 *   - to samo ziarno i te same ustawienia → identyczny stan i obraz,
 *   - lekcję da się przetestować w Node bez WebGL (tests/lessons.smoke.test.ts).
 *
 * Wymogi wobec stanu: zwykłe dane (liczby, napisy, tablice, obiekty, tablice typowane),
 * NIGDY nie modyfikowany w miejscu — apply zwraca nowy obiekt (wolno współdzielić niezmienione części).
 *
 * Uwaga do planu: plan zapisuje `apply(state, stage, tl)`. Tu scena i animacja są oddzielone
 * (`view` oraz opcjonalne `animate`), żeby kroki były naprawdę czystymi funkcjami stanu.
 */
import type { Rng } from '../stats/rng';

// ───────────────────────────── podstawy ─────────────────────────────

export type Level = 'rdzeń' | 'pogłębienie' | 'dodatek';
export type LessonTab = 'kroki' | 'piaskownica' | 'pulapki' | 'zadania' | 'sciaga';

/** Współrzędne sceny: x w prawo, y w górę, z do widza. Jednostki dowolne (typowa scena ~20×12×20). */
export type Vec3 = [number, number, number];

/**
 * Kolor: rola z palety motywu (zalecane — działa w obu motywach) albo '#rrggbb'.
 * Paleta bezpieczna dla daltonistów: niebieski/pomarańczowy. Nigdy czerwony/zielony jako jedyne rozróżnienie.
 */
export type ColorRole =
  | 'blue' // „zwykły / przed / gładko"
  | 'orange' // „wyróżniony / po / przycięcie / awaria"
  | 'blueSoft'
  | 'orangeSoft'
  | 'neutral' // klocek bez znaczenia
  | 'muted' // wygaszony
  | 'ink' // kolor tekstu i osi
  | 'grid'
  | 'floor'
  | 'accent' // znacznik, na który ma paść wzrok (np. prawdziwy wynik na histogramie)
  | 'highlight';
export type Color = ColorRole | `#${string}`;

export type ParamValue = number | boolean | string;
export type Params = Record<string, ParamValue>;

/** Suwak, przełącznik albo wybór z listy. Wartości bieżące trafiają do `env.params[id]`. */
export interface ParamDef {
  id: string;
  label: string;
  help?: string;
  kind: 'slider' | 'toggle' | 'choice';
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  /** 'log' — suwak przesuwa się po skali logarytmicznej (np. liczba wejść 10…10 000). */
  scale?: 'linear' | 'log';
  /** Dozwolone wartości suwaka, gdy nie tworzą równego kroku (np. [10, 100, 1000, 10000]). */
  values?: number[];
  options?: Array<{ value: string; label: string }>;
  /** Jak pokazać wartość obok suwaka (np. v => fmtPct(v)). */
  format?: (v: number) => string;
}

/**
 * Środowisko przebiegu. Stan lekcji jest funkcją (seed, numer kroku, params).
 * `rng(stream)` zawsze zwraca ŚWIEŻY generator dla (seed, stream) — wołany dwa razy z tym samym
 * numerem strumienia daje ten sam ciąg. Używaj osobnych strumieni dla różnych rzeczy, żeby zmiana jednej
 * nie przestawiała drugiej. Uwaga: strumienie z tym samym ziarnem nie są w pełni niezależne (liczby na tych
 * samych pozycjach bywają lekko skorelowane, src/stats/rng.ts). Dla wielu „światów", które mają być naprawdę
 * niezależne, bierz potomków jednego strumienia: `const r = env.rng(0); światy = [r.fork(), r.fork(), …]`.
 */
export interface Env {
  seed: number;
  params: Params;
  /** Odpowiedzi użytkownika na predykcje (id zadania → odpowiedź). TYLKO do rysowania (np. zaznaczony zakres). */
  answers: Record<string, unknown>;
  rng(stream?: number): Rng;
}

/** Wartość stała albo wyliczana ze stanu — do tekstów zawierających żywe liczby. */
export type Dyn<S, T> = T | ((state: S, env: Env) => T);

/**
 * Teksty (what, why, treści zadań, pułapek…) to zwykłe napisy z lekkim znakowaniem:
 *   **pogrubienie**, *wyróżnienie*, `kod`, [[termin]] lub [[termin|tekst widoczny]] — odnośnik do słownika,
 *   pusta linia = nowy akapit. Renderuje je silnik (src/engine/rich.ts).
 */
export type RichText = string;

// ───────────────────────────── scena ─────────────────────────────

export interface CameraSpec {
  /** 'ortho' — scena płaska (bez perspektywy); 'persp' — przestrzenna z obracaniem. */
  mode: 'ortho' | 'persp';
  position: Vec3;
  target: Vec3;
  /** ortho: wysokość widocznego obszaru w jednostkach sceny. */
  viewHeight?: number;
  /**
   * (opcjonalne) Najmniejsza szerokość, jaka ma być widoczna na głębokości celu, w jednostkach sceny.
   * Obszar sceny bywa wąski (otwarty spis treści, małe okno) — silnik w razie potrzeby pokaże więcej:
   * ortho powiększa widoczny obszar, persp odsuwa kamerę od celu. Bez tego pola boki mogą zostać ucięte.
   */
  viewWidth?: number;
  /** persp: kąt widzenia w stopniach (domyślnie 40). */
  fov?: number;
  /** Czy użytkownik może obracać kamerę (domyślnie: tak dla persp, nie dla ortho). */
  orbit?: boolean;
}

export interface BlockItem {
  /** Stała tożsamość klocka między kolejnymi obrazami — po niej silnik animuje przejście. */
  key: string | number;
  /** Środek klocka. */
  pos: Vec3;
  /** Rozmiar [szer, wys, głęb] albo jedna liczba (sześcian / średnica kuli). */
  size: Vec3 | number;
  color: Color;
  /** 0…1; domyślnie 1. */
  opacity?: number;
  /** Etykiety logiczne (np. 'przyciecie', 'slaby'): łączą klocek ze składnikami żywego wzoru. */
  tags?: string[];
  /** Świecąca „lampka" (np. alarm). */
  glow?: boolean;
  /** Krótki opis pokazywany po najechaniu (np. „sesja 17: awaria, słaby sprzęt"). */
  info?: string;
}

/** Klocki rysowane jako instancje jednej siatki (InstancedMesh) — tysiące sztuk bez spadku płynności. */
export interface BlocksSpec {
  kind: 'blocks';
  id: string;
  shape: 'box' | 'sphere' | 'cylinder';
  items: BlockItem[];
  /**
   * Najmniejsza średnica lampki (`glow`) w jednostkach sceny. Lampka ma zwykle ok. 0,48 szerokości klocka,
   * więc przy tysiącach wąskich klocków robi się niewidoczna — to pole ją powiększa (np. viewHeight × 0,012).
   */
  glowMinSize?: number;
}

export interface LineSeries {
  key: string | number;
  points: Vec3[];
  color: Color;
  /** Grubość w pikselach (domyślnie 2). */
  width?: number;
  opacity?: number;
  dashed?: boolean;
  tags?: string[];
}

export interface LinesSpec {
  kind: 'lines';
  id: string;
  series: LineSeries[];
}

export interface AxisTick {
  /** Położenie na osi jako ułamek 0…1 między `from` a `to`. */
  t: number;
  label?: string;
}

export interface AxisSpec {
  kind: 'axis';
  id: string;
  from: Vec3;
  to: Vec3;
  ticks: AxisTick[];
  title?: string;
  /** Kierunek, w którym odstają kreski i podpisy (domyślnie w dół: [0,-1,0]). */
  tickDir?: Vec3;
  /** Linie siatki przy każdej kresce: wektor i długość, np. [0,1,0] × 10. */
  grid?: { dir: Vec3; length: number };
  /** 0…1, domyślnie 1 — cała oś razem z podpisami (płynne pojawianie się w klatkach animacji). */
  opacity?: number;
}

export interface LabelItem {
  key: string | number;
  pos: Vec3;
  text: string;
  /** 'value' — liczba wyróżniona; 'title' — nagłówek grupy; 'muted' — drugi plan. */
  style?: 'normal' | 'value' | 'title' | 'muted';
  /** Kolor tekstu. Role 'orange' i 'neutral' dostają ciemniejszy odcień dla liter (czytelny na tle sceny). */
  color?: Color;
  anchor?: 'center' | 'left' | 'right' | 'top' | 'bottom';
  tags?: string[];
  /** 0…1, domyślnie 1. W klatkach animacji kroku pozwala podpisowi płynnie pojawić się albo zgasnąć. */
  opacity?: number;
  /** Nie przygasaj przy wyróżnianiu (SceneSpec.emphasize, wskazany składnik wzoru) — np. tytuły pasów. */
  keepLit?: boolean;
}

/** Podpisy jako elementy HTML przypięte do punktów sceny (CSS2DRenderer) — zawsze ostre. */
export interface LabelsSpec {
  kind: 'labels';
  id: string;
  items: LabelItem[];
}

/** Płaski prostokąt: podłoga, płaszczyzna skanera, zaznaczony zakres, tło kwadratu jednostkowego. */
export interface PlaneSpec {
  kind: 'plane';
  id: string;
  center: Vec3;
  /** Rozmiar [a, b] w płaszczyźnie prostopadłej do `normal`. */
  size: [number, number];
  /** Oś prostopadła do prostokąta. */
  normal: 'x' | 'y' | 'z';
  color: Color;
  opacity?: number;
  outline?: boolean;
  tags?: string[];
}

export type ActorSpec = BlocksSpec | LinesSpec | AxisSpec | LabelsSpec | PlaneSpec;

export interface TableOverlay {
  kind: 'table';
  id: string;
  title?: string;
  columns: string[];
  rows: Array<{ header: string; cells: Array<{ text: string; tag?: string; strong?: boolean }> }>;
}

export interface TreeNode {
  label: string;
  /** Liczba przy węźle, już sformatowana (np. „900 sesji"). */
  value?: string;
  /** Podpis gałęzi prowadzącej do węzła (np. „× 0,05"). */
  edge?: string;
  tag?: string;
  color?: Color;
  children?: TreeNode[];
}

export interface TreeOverlay {
  kind: 'tree';
  id: string;
  title?: string;
  root: TreeNode;
}

/** Panel HTML obok lub zamiast sceny 3D: inny zapis tych samych liczb (tabela 2×2, drzewo). */
export type OverlaySpec = (TableOverlay | TreeOverlay) & {
  /**
   * 'corner' (domyślnie) — mały panel w prawym górnym rogu sceny (najwyżej 60% szerokości);
   * 'corner-left' — to samo w lewym górnym rogu (gdy prawy róg zajmuje wykres);
   * 'bottom' — pas u dołu sceny na pełną szerokość (szerokie tabele; zostaw pod wykresem miejsce, scena go nie odsuwa);
   * 'full' — zamiast sceny.
   */
  placement?: OverlayPlacement;
};
export type OverlayPlacement = 'corner' | 'corner-left' | 'bottom' | 'full';

/** Deklaratywny opis całego obrazu dla jednego stanu. */
export interface SceneSpec {
  /** Kamera domyślna dla tego stanu; zmiana względem poprzedniego obrazu = płynny przejazd. */
  camera: CameraSpec;
  actors: ActorSpec[];
  overlays?: OverlaySpec[];
  /** Etykiety logiczne wyróżnione na stałe w tym stanie (reszta lekko przygasa). */
  emphasize?: string[];
  /** Jedno zdanie pod sceną: co widać. */
  caption?: string;
  /** Wskazówki dla przejścia z poprzedniego obrazu. */
  transition?: { duration?: number; stagger?: number };
}

// ───────────────────────────── żywy wzór słowny ─────────────────────────────

export interface FormulaTerm {
  /** Nazwa słowna składnika, np. „liczba wejść z przycięciem". */
  label: string;
  /** Wartość policzona z BIEŻĄCEGO stanu (testy porównują ją z niezależnym przeliczeniem). */
  value: number;
  /** Wartość sformatowana po polsku, np. „0,30" albo „16%". */
  text: string;
  /** Etykieta logiczna obiektów sceny, które ten składnik podświetla (i odwrotnie). */
  tag?: string;
}

/** Operator lub nawias jako napis ('/', '×', '+', '−', '(', ')', '=') albo składnik. */
export type FormulaToken = string | FormulaTerm;

/**
 * Wzór słowny z podstawionymi liczbami. Wyświetlany w dwóch wierszach:
 *   częstość = liczba wejść z przycięciem / liczba wszystkich wejść
 *            = 3 / 10 = 0,30
 */
export interface LiveFormula {
  result: FormulaTerm;
  expr: FormulaToken[];
  /** Zdanie pod wzorem, np. jak go czytać. */
  note?: RichText;
}

/** Kluczowa liczba pokazywana w karcie (piaskownica, pułapki), np. „wartość p = 0,013". */
export interface Readout {
  label: string;
  text: string;
  value?: number;
  tag?: string;
  /** Wyróżnij (np. wynik, o który chodzi w pułapce). */
  strong?: boolean;
}

// ───────────────────────────── zadania ─────────────────────────────

/** Trzy poziomy podpowiedzi: wskazówka → częściowe rozwiązanie → pełne rozwiązanie krok po kroku. */
export type Hints = [RichText, RichText, RichText];

interface TaskBase {
  id: string;
  title: string;
  prompt: RichText;
  hints: Hints;
  /**
   * Wyjaśnienie pokazywane po trafnej odpowiedzi, a po błędnej — razem z rozwiązaniem, na życzenie
   * (przycisk „Pokaż rozwiązanie”). Może więc mówić wprost, co jest dobrze.
   */
  explanation: RichText;
}

/** Wybór: każda opcja ma własne wyjaśnienie (dla błędnych: dlaczego kusi i dlaczego jest zła). */
export interface ChoiceTask extends TaskBase {
  kind: 'wybor';
  multiple?: boolean;
  options: Array<{ id: string; text: RichText; correct: boolean; why: RichText }>;
  samples: { correct: string[]; wrong: string[] };
}

/** Liczbowe: przyjmuje „0,3", „30%", „18/60", „13/1000" — wszystko zamieniane na liczbę. */
export interface NumericTask extends TaskBase {
  kind: 'liczbowe';
  answer: number;
  /** Dopuszczalna odchyłka bezwzględna. */
  tolerance: number;
  /** Jak pokazać poprawną odpowiedź, np. „0,30 (czyli 30%)". */
  answerText: string;
  /**
   * Jednostka pokazywana obok pola; dopisana do wpisu jest pomijana („1,8 ms" → 1,8).
   * '%' — answer i tolerance w punktach procentowych (answer: 16 znaczy 16%); „16%" i „16" dają 16,
   * a „0,16" dostaje podpowiedź „100 razy za mały". Bez unit „16%" czyta się jako 0,16.
   */
  unit?: string;
  /**
   * (opcjonalne) Znane, typowe pomyłki: gdy wpisana liczba trafia w `value ± tolerance` (te same jednostki co
   * `answer`; bez `tolerance` — tolerancja zadania), informacja zwrotna pokazuje `message` zamiast ogólnego
   * „spróbuj jeszcze raz". `message` mówi, co poszło nie tak (np. „to szansa alarmu pod warunkiem problemu,
   * a pytanie jest odwrotne"), ale NIE podaje poprawnego wyniku. Pierwsza pasująca pomyłka wygrywa.
   * Walidator pilnuje, żeby żadna pomyłka nie zachodziła na przedział poprawnej odpowiedzi.
   */
  mistakes?: Array<{ value: number; tolerance?: number; message: RichText }>;
  /** Rozwiązanie rozpisane na kroki (wzór słowny → podstawienie → wynik). */
  solution: RichText[];
  /**
   * (opcjonalne) Scena pokazywana OD RAZU, przed odpowiedzią — rysunek, z którego trzeba coś odczytać
   * (w tym samym miejscu co scena predykcji i manipulacji). Pole ziarna jest ukryte, bo `answer` jest stałe:
   * scena ma wychodzić z ziarna domyślnego lekcji. Suwaki są dozwolone, ale nie mogą zmieniać odpowiedzi.
   * Wzory i odczyty sceny są widoczne przed odpowiedzią — nie dawaj w nich wyniku.
   */
  demo?: Demo<any>;
  samples: { correct: string; wrong: string };
}

export type PredictInput =
  | {
      type: 'number';
      min?: number;
      max?: number;
      step?: number;
      /** Podpis obok pola (stały); dopisany przez użytkownika do liczby jest pomijany („16 razy" → 16). */
      unit?: string;
      /** Jak zapisać odpowiedź w zestawieniu „Twoje przewidywanie", np. z odmianą: v => fmtCount(v, 'raz', 'razy', 'razy'). */
      format?: (v: number) => string;
    }
  | { type: 'slider'; min: number; max: number; step: number; unit?: string; format?: (v: number) => string }
  | { type: 'range'; min: number; max: number; step: number; unit?: string; format?: (v: number) => string }
  | { type: 'choice'; options: Array<{ id: string; text: string }> };

export type PredictAnswer = number | [number, number] | string;

/**
 * Predykcja („zgadnij, zanim klikniesz"). Jako `Step.predict` blokuje przejście do kroku,
 * dopóki użytkownik czegoś nie zaznaczy; potem krok się wykonuje i `reveal` zestawia
 * przewidywanie z prawdą policzoną ze stanu PO kroku.
 */
export interface PredictTask extends TaskBase {
  kind: 'predykcja';
  input: PredictInput;
  /**
   * Prawda i ocena. `state` to stan po kroku (dla predykcji w krokach) albo stan sceny zadania.
   * `verdict`: 'trafione' | 'blisko' | 'daleko'; `comment` — zawsze: skąd rozbieżność / co z tego wynika.
   */
  reveal(
    answer: PredictAnswer,
    state: unknown,
    env: Env,
  ): { truthText: string; verdict: 'trafione' | 'blisko' | 'daleko'; comment: RichText };
  /** Scena, na której liczona jest prawda, gdy predykcja jest samodzielnym zadaniem (zakładka Zadania). */
  demo?: Demo<any>;
  /**
   * (tylko jako `Step.predict`) Id późniejszego kroku, w którym przewidywanie zestawić z wynikiem —
   * gdy wynik wychodzi dopiero z rachunku kilka kroków dalej. `reveal` dostaje wtedy stan PO tamtym kroku.
   * Do tego czasu karta pokazuje samo przewidywanie i zapowiedź „Zestawimy je z wynikiem w kroku N".
   */
  revealAt?: string;
  samples: { correct: PredictAnswer; wrong: PredictAnswer };
}

/** Manipulacja: „ustaw suwaki tak, żeby…". Warunek sprawdzany na żywo na stanie sceny. */
export interface ManipulationTask extends TaskBase {
  kind: 'manipulacja';
  demo: Demo<any>;
  /** `status` — bieżąca informacja zwrotna na żywo (np. „teraz 17 z 20 światów mieści się w pasie"). */
  check(state: unknown, env: Env): { ok: boolean; status: RichText };
  samples: { correct: Params; wrong: Params };
}

/** Kolejność: ułóż kroki algorytmu. `items` podane w kolejności POPRAWNEJ; silnik tasuje je do wyświetlenia. */
export interface OrderTask extends TaskBase {
  kind: 'kolejnosc';
  items: Array<{ id: string; text: RichText; why: RichText }>;
  samples: { correct: string[]; wrong: string[] };
}

/** Znajdź błąd: wniosek analityka pocięty na fragmenty; użytkownik wskazuje błędne. */
export interface FindErrorTask extends TaskBase {
  kind: 'znajdz-blad';
  /** Kontekst nad wnioskiem (dane, sytuacja). */
  context?: RichText;
  segments: Array<{ id: string; text: string; isError: boolean; why: RichText }>;
  /** Poprawne rozumowanie w całości. */
  correctReasoning: RichText;
  samples: { correct: string[]; wrong: string[] };
}

/** Dobierz metodę: kilka scenariuszy, do każdego jedna opcja z listy. */
export interface MethodTask extends TaskBase {
  kind: 'dobierz-metode';
  options: Array<{ id: string; label: string }>;
  scenarios: Array<{ id: string; text: RichText; correct: string; why: RichText }>;
  samples: { correct: Record<string, string>; wrong: Record<string, string> };
}

/** Studium przypadku: etapy odblokowują się po kolei. */
export interface CaseStudyTask extends TaskBase {
  kind: 'studium';
  /** Wprowadzenie do sytuacji. */
  intro: RichText;
  stages: Array<Exclude<Task, CaseStudyTask>>;
}

export type Task =
  | ChoiceTask
  | NumericTask
  | PredictTask
  | ManipulationTask
  | OrderTask
  | FindErrorTask
  | MethodTask
  | CaseStudyTask;

export type TaskKind = Task['kind'];

/** Wynik oceny odpowiedzi (src/engine/tasks.ts → gradeTask). */
export interface Grade {
  correct: boolean;
  /** Krótki werdykt, np. „Dobrze" / „Jeszcze nie". */
  verdict: string;
  /**
   * Informacja zwrotna do tej odpowiedzi: wyjaśnienia wybranych opcji, diagnoza pomyłki.
   * Przy trafieniu także pełne rozwiązanie. Przy błędzie NIE zdradza poprawnej odpowiedzi.
   */
  details: RichText[];
  /**
   * (tylko przy błędnej odpowiedzi) Poprawna odpowiedź i rozwiązanie. Widok zadania pokazuje je
   * dopiero na życzenie (przycisk „Pokaż rozwiązanie”), żeby po pierwszej pomyłce zostało coś do myślenia.
   */
  solution?: RichText[];
}

// ───────────────────────────── scena sterowana suwakami ─────────────────────────────

/** Długie obliczenie uruchamiane przyciskiem (np. „100 eksperymentów"), liczone porcjami poza klatką rysowania. */
export interface DemoAction<D> {
  id: string;
  label: string;
  /** Generator: każde `yield` to stan pośredni do narysowania; wartość zwrócona = stan końcowy. */
  run(state: D, env: Env): Generator<D, D, void>;
  /**
   * (opcjonalne) Jaka część pracy jest już zrobiona w danym stanie pośrednim, 0…1 — dla paska postępu.
   * Bez tej funkcji pasek pokazuje tylko, że obliczenie trwa.
   */
  progress?(state: D, env: Env): number;
}

/**
 * Scena sterowana suwakami: piaskownica lekcji, pokaz pułapki, scena zadania-manipulacji.
 * Stan = init(env); każda zmiana suwaka lub ziarna liczy stan od nowa.
 */
export interface Demo<D> {
  params: ParamDef[];
  init(env: Env): D;
  view(state: D, env: Env): SceneSpec;
  formulas?(state: D, env: Env): LiveFormula[];
  readouts?(state: D, env: Env): Readout[];
  actions?: Array<DemoAction<D>>;
  /** Krótka instrukcja: co tu można sprawdzić. */
  intro?: RichText;
}

/** Pułapka — „kiedy to kłamie". */
export interface Trap {
  id: string;
  title: string;
  /** Kusząca, błędna myśl — słowami analityka. */
  claim: RichText;
  /** Dlaczego to błąd i jak myśleć poprawnie. */
  body: RichText;
  /** Co zobaczyć w pokazie (jeśli jest). */
  watch?: RichText;
  demo?: Demo<any>;
  /** Odnośnik do lekcji z metodą, która naprawia problem (może być jeszcze niezbudowana). */
  fix?: { lessonId: string; text: string };
}

// ───────────────────────────── kroki i lekcja ─────────────────────────────

export interface StepAnimation<S> {
  /** Czas trwania w sekundach przy prędkości ×1. */
  duration: number;
  /**
   * Obraz w chwili t ∈ [0, 1] między stanem przed krokiem a stanem po kroku (np. skaner w połowie drogi,
   * awatary wchodzące po kolei, histogram po 300 z 1000 tasowań). Czysta funkcja.
   * Bez `animate` silnik sam płynnie przechodzi od view(prev) do view(next).
   */
  frame(prev: S, next: S, t: number, env: Env): SceneSpec;
  /**
   * (opcjonalne) Zdanie na karcie w trakcie animacji, liczone ze stanu PRZED krokiem — bez wyniku,
   * np. „Wpuszczamy jednego awatara". „Co robimy" i „Po co" (liczone ze stanu PO kroku) karta pokazuje
   * dopiero po animacji, żeby nie zdradzić wyniku, zanim pokaże go scena. Bez `lead` — ogólne „Patrz na scenę…".
   */
  lead?: Dyn<S, RichText>;
}

export interface Step<S> {
  id: string;
  title: string;
  /** „Co robimy". */
  what: Dyn<S, RichText>;
  /** „Po co". */
  why: Dyn<S, RichText>;
  /** Żywe wzory słowne dla stanu PO tym kroku. */
  formulas?(state: S, env: Env): LiveFormula[];
  /** Predykcja zadawana PRZED wykonaniem kroku. */
  predict?: PredictTask;
  /** Suwaki (id z `Lesson.params`) dostępne w tym kroku, np. częstość problemu w kroku 7 lekcji 2.7. */
  controls?: string[];
  /** Czysta funkcja: stan przed krokiem → stan po kroku. */
  apply(state: S, env: Env): S;
  animate?: StepAnimation<S>;
}

export interface CodeSnippet {
  title: string;
  code: string;
  note?: RichText;
}

export interface Sheet {
  /** Wzory słowne lekcji, np. { name: 'częstość', formula: 'liczba pasujących / liczba wszystkich' }. */
  words: Array<{ name: string; formula: string; note?: RichText }>;
  /** Opcjonalny widok „w symbolach": TeX (KaTeX) + ten sam wzór słowami. */
  symbols?: Array<{ tex: string; words: string }>;
  english: Array<{ pl: string; en: string }>;
  python: CodeSnippet[];
  sql: CodeSnippet[];
  /** Kod C# jest opcjonalny: lekcje spoza pilota go nie mają (zakładka C# wtedy znika). */
  csharp?: CodeSnippet[];
  links: Array<{ label: string; lessonId?: string; url?: string }>;
}

export interface Lesson<S = any> {
  id: string;
  title: string;
  part: number;
  level: Level;
  requires: string[];
  /** Ziarno, z którym lekcja startuje (domyślnie DEFAULT_SEED z src/engine/env.ts). */
  defaultSeed?: number;
  /** Pytanie z praktyki telemetrycznej, od którego zaczyna się lekcja (może zawierać żywe liczby ze stanu początkowego). */
  question: Dyn<S, RichText>;
  /** Suwaki i przełączniki używane w krokach (`Step.controls`). W krokach obowiązują wartości domyślne, póki krok ich nie udostępni. */
  params: ParamDef[];
  /** Stan początkowy (ekran z pytaniem, przed pierwszym krokiem). */
  setup(env: Env): S;
  steps: Array<Step<S>>;
  /** Obraz dla dowolnego stanu z kroków. */
  view(state: S, env: Env): SceneSpec;
  sandbox: Demo<any>;
  traps: Trap[];
  tasks: Task[];
  sheet: Sheet;
}

// ───────────────────────────── postęp i powłoka ─────────────────────────────

export interface TaskRecord {
  correct: boolean;
  attempts: number;
  hintsUsed: number;
  /** Znacznik czasu ostatniej próby (ms). */
  at: number;
}

export interface LessonProgress {
  /** Najdalszy osiągnięty krok (0 = tylko pytanie). */
  maxStep: number;
  stepCount: number;
  tasks: Record<string, TaskRecord>;
}

/** Zapis postępu w localStorage (src/shell/progress.ts). Bez kolejki powtórek — pilot zapisuje tylko wyniki. */
export interface ProgressStore {
  get(lessonId: string): LessonProgress;
  markStep(lessonId: string, stepIndex: number, stepCount: number): void;
  /**
   * Zapis próby. `countAttempt: false` — tylko aktualizacja podpowiedzi/zaliczenia bez liczenia nowej próby
   * (np. użytkownik podejrzał rozwiązanie po błędnej odpowiedzi).
   */
  recordTask(lessonId: string, taskId: string, result: { correct: boolean; hintsUsed: number; countAttempt?: boolean }): void;
  reset(lessonId?: string): void;
  subscribe(listener: () => void): () => void;
  /**
   * (opcjonalne) Kolejka powtórek. Zgłoszenie ocenionej odpowiedzi: błędna dodaje zadanie do kolejki
   * (bez dubli — powtórna błędna tylko odświeża czas), poprawna usuwa je z kolejki.
   * `excerpt` — skrót treści zadania (zwykły tekst, magazyn sam go przycina).
   */
  noteAnswer?(lessonId: string, taskId: string, result: { correct: boolean; title: string; excerpt?: string }): void;
  /** (opcjonalne) Zadania w kolejce powtórek, najnowsze najpierw (kopia). */
  reviews?(): Array<{ lessonId: string; taskId: string; title: string; excerpt: string; at: number }>;
  /** (opcjonalne) Usuwa jedno zadanie z kolejki powtórek. */
  removeReview?(lessonId: string, taskId: string): void;
  /** (opcjonalne) Opróżnia kolejkę powtórek (postęp lekcji zostaje). */
  clearReviews?(): void;
}

export interface GlossaryEntry {
  /** Klucz używany w znakowaniu [[termin]] — małe litery, np. 'prawdopodobieństwo warunkowe'. */
  id: string;
  pl: string;
  en: string;
  /** Definicja jednym zdaniem, bez żargonu. */
  definition: string;
  /** Lekcje, w których termin się pojawia. */
  lessons: string[];
  /** Symbol → słowa (dla tłumacza symboli), np. { tex: 'P(A \\mid B)', words: 'szansa A pod warunkiem B' }. */
  symbol?: { tex: string; words: string };
}

/** To, czego odtwarzacz lekcji (src/engine/player.ts) potrzebuje od powłoki (src/shell/). */
export interface PlayerHost {
  progress: ProgressStore;
  glossary(termId: string): GlossaryEntry | undefined;
  /** Tytuł lekcji o danym id ze spisu treści (do odnośników, także do lekcji jeszcze niezbudowanych). */
  lessonTitle(lessonId: string): string | undefined;
  /** Czy lekcja jest zbudowana (odnośnik klikalny). */
  lessonAvailable(lessonId: string): boolean;
  /** Zmiana adresu, np. '#/lekcja/2.7/zadania'. */
  navigate(hash: string): void;
}

export interface LessonPlayer {
  setTab(tab: LessonTab): void;
  destroy(): void;
}
