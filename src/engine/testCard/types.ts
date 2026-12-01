/**
 * SZABLON KARTY TESTU (część 8 planu) — typy opisu karty.
 *
 * Autor karty pisze obiekt `TestCardSpec` (dane, funkcja testu z src/stats/htest.ts, teksty, kroki, ewentualnie
 * własną scenę), a `buildTestCard(spec)` (card.ts) robi z niego zwykły obiekt `Lesson` zgodny z kontraktem
 * src/engine/types.ts. Przewodnik dla autora: docs/KARTA-TESTU.md.
 *
 * Stała budowa karty: pytanie → dane → miara testowa → świat „bez efektu” → założenia → wielkość efektu →
 * odpowiednik symulacyjny → odpowiedź. Każdy krok ma etap (`CardStage`); etap decyduje, które wiersze
 * nakładki „karta testu” są już wypełnione i od kiedy widać rozkład świata bez efektu.
 */
import type { Rng } from '../../stats/rng';
import type { Alternative, TestResult } from '../../stats/htest';
import type {
  ActorSpec,
  Demo,
  Env,
  FindErrorTask,
  Level,
  LiveFormula,
  ManipulationTask,
  NumericTask,
  ParamDef,
  PredictTask,
  RichText,
  Sheet,
  Task,
  Trap,
} from '../types';

/** Etap karty. Kolejność w karcie jest dowolna poza pierwszym ('pytanie') i ostatnim ('odpowiedz'). */
export type CardStage = 'pytanie' | 'miara' | 'swiat' | 'zalozenia' | 'efekt' | 'symulacja' | 'odpowiedz';

/** Wiersze nakładki „karta testu” (zawsze w tej kolejności). */
export type CardRowId = 'pytanie' | 'dane' | 'miara' | 'swiat' | 'p' | 'zalozenia' | 'efekt' | 'symulacja';

/** Wynik odpowiednika symulacyjnego, policzony RAZ w kroku etapu 'symulacja' (env.rng). */
export interface SimState {
  /** Wartości miary z kolejnych tasowań / losowań (kolejność losowania — histogram narasta od początku). */
  values: Float64Array;
  /** Wartość z prawdziwych danych. */
  observed: number;
  /** Ile wyników co najmniej tak skrajnych jak `observed` (względem `center`, strona z `tails`). */
  extreme: number;
  /** (skrajne + 1) / (losowania + 1). */
  pValue: number;
  /** Przedział z drugiej symulacji (np. bootstrap różnicy), jeśli karta go chce. */
  interval: { lower: number; upper: number; level: number; estimate: number } | null;
}

/** Stan lekcji-karty. Zwykłe dane; `index` 0 = ekran pytania, k = po k-tym kroku. */
export interface CardState<D, X = null> {
  index: number;
  data: D;
  result: TestResult;
  sim: SimState | null;
  /** Własny stan autora (z `CardStep.apply`); null, dopóki żaden krok go nie ustawił. */
  extra: X | null;
}

/** To, co dostają funkcje autora: dane, wynik testu, symulacja i miejsce w karcie. */
export interface CardCtx<D, X = null> {
  data: D;
  result: TestResult;
  sim: SimState | null;
  extra: X | null;
  index: number;
  /** Etap bieżącego kroku ('pytanie' także na ekranie przed pierwszym krokiem). */
  stage: CardStage;
  /** Id bieżącego kroku (null na ekranie pytania). */
  stepId: string | null;
  env: Env;
  /** Czy krok o danym id albo pierwszy krok danego etapu jest już za nami (włącznie z bieżącym). */
  reached(stageOrStepId: CardStage | string): boolean;
}

export type CardText<D, X = null> = RichText | ((c: CardCtx<D, X>) => RichText);

/** Krok karty. Pola tekstowe kroków etapów 'swiat', 'zalozenia', 'efekt', 'symulacja' mają domyślne treści szablonu. */
export interface CardStep<D, X = null> {
  id: string;
  stage: CardStage;
  title: string;
  /** „Co robimy” (dla etapów z treścią domyślną — opcjonalne). */
  what?: CardText<D, X>;
  /** „Po co”. */
  why?: CardText<D, X>;
  formulas?(c: CardCtx<D, X>): LiveFormula[];
  predict?: PredictTask;
  controls?: string[];
  /** Własny stan autora po tym kroku (czysta funkcja). Bez `apply` stan autora przechodzi bez zmian. */
  apply?(c: CardCtx<D, X>): X | null;
  /**
   * Własna animacja: AKTORZY SCENY AUTORA w chwili t ∈ (0, 1). Resztę obrazu (rozkład bez efektu, nakładkę)
   * szablon bierze ze stanu przed krokiem; dla t ≤ 0 cały obraz = view(prev), dla t ≥ 1 = view(next).
   */
  animate?: { duration: number; lead?: CardText<D, X>; frame(prev: CardCtx<D, X>, next: CardCtx<D, X>, t: number): ActorSpec[] };
  /** Etykiety wyróżnione w tym kroku (reszta lekko przygasa). */
  emphasize?(c: CardCtx<D, X>): string[];
  caption?: CardText<D, X>;
}

/** Wiersz nakładki: wartość (krótko, NAJWYŻEJ 20 znaków — rezerwa CARD_RESERVED_PX) i — opcjonalnie — id kroku, od którego jest wypełniony. */
export interface CardRow<D, X = null> {
  value: CardText<D, X>;
  at?: string;
}

/** Rozkład świata bez efektu — ciągły (krzywa) albo dyskretny (słupki). */
interface NullBase {
  /** Nazwa do karty i tekstów, np. „rozkład t (71,2 stopnia swobody)”. */
  name(r: TestResult): string;
  /** Krótko do nakładki karty (≤ 20 znaków), np. „t (71,2 stopnia)”. Domyślnie `name`. */
  short?(r: TestResult): string;
  /** Tytuł osi, np. „miara t”. */
  axisTitle: string;
  /** Krótka nazwa miary do podpisu znacznika, np. „t”. Domyślnie r.statisticName. */
  statLabel?: string;
  /** Wartość z danych (domyślnie r.statistic). */
  observed?(r: TestResult): number;
  /** Strona testu (domyślnie r.alternative). */
  tails?: Alternative;
  /** Środek rozkładu dla strony dwustronnej (domyślnie 0). */
  center?: number;
  /** Liczba miejsc po przecinku w podpisie wyniku (domyślnie 2). */
  digits?: number;
  /** Id kroku, od którego widać rozkład (domyślnie pierwszy krok etapu 'swiat'). */
  showFrom?: string;
}

export interface ContinuousNull extends NullBase {
  kind: 'continuous';
  domain(r: TestResult): [number, number];
  pdf(x: number, r: TestResult): number;
  /** Druga krzywa do porównania (przerywana, wygaszona), np. dzwon obok rozkładu t. */
  reference?: { name: string; pdf(x: number, r: TestResult): number };
}

export interface DiscreteNull extends NullBase {
  kind: 'discrete';
  /** Wszystkie możliwe wartości miary z ich szansą w świecie bez efektu. */
  pmf(r: TestResult): Array<{ x: number; p: number }>;
  /** Czy wartość x jest „co najmniej tak skrajna” (domyślnie: odległość od środka ≥ odległości wyniku). */
  extreme?(x: number, r: TestResult): boolean;
}

export type NullDistSpec = ContinuousNull | DiscreteNull;

/** Odpowiednik symulacyjny: permutacja (świat bez efektu z tasowania) albo bootstrap. */
export interface SimulationSpec<D> {
  kind: 'permutation' | 'bootstrap';
  /** Nazwa do karty i tekstów, np. „tasowanie etykiet”. */
  name: string;
  resamples: number;
  /** Jedno tasowanie / losowanie: wartość miary w nowym zbiorze. Losowość tylko z `rng`. */
  draw(data: D, rng: Rng): number;
  /** Wartość z prawdziwych danych (domyślnie r.statistic). */
  observed?(data: D, r: TestResult): number;
  /** 'null' — histogram na osi świata bez efektu (miara w tych samych jednostkach co test); inaczej własna oś. */
  axis: 'null' | { domain: [number, number]; title: string };
  /** Strona i środek do liczenia skrajnych (domyślnie jak w teście; środek 0). */
  tails?: Alternative;
  center?: number;
  /** Drugi rachunek w tym samym kroku: przedział z losowań (np. bootstrap różnicy średnich). */
  interval?: { resamples: number; level: number; draw(data: D, rng: Rng): number; estimate(data: D): number };
  /** Zdanie w trakcie animacji (bez wyniku). */
  lead?: string;
  /** Odmiana nazwy jednego losowania do licznika na scenie (domyślnie tasowanie / losowanie). */
  unit?: [string, string, string];
}

/** Założenie: krótko do karty, pełniej do kroku 'zalozenia' i ściągi. */
export interface Assumption {
  short: string;
  text: RichText;
}

/** Trzy zadania stałe (fixedTasks.ts) — gotowe obiekty zadań, zwykle z fabryk szablonu. */
export interface FixedTasks {
  byHand: NumericTask;
  findError: FindErrorTask;
  breakAssumption: ManipulationTask;
}

/** Ściąga: to, czego szablon nie wyliczy sam. Założenia, rozkład i symulację dokłada szablon. */
export interface CardSheetSpec {
  words: Sheet['words'];
  symbols?: Sheet['symbols'];
  english: Sheet['english'];
  python: Sheet['python'];
  sql: Sheet['sql'];
  links: Sheet['links'];
}

export interface TestCardSpec<D, X = null> {
  id: string;
  title: string;
  level: Level;
  requires: string[];
  defaultSeed?: number;
  /** Krótka nazwa testu do tytułu nakładki („Karta testu: t Welcha”). Domyślnie `title`. */
  cardName?: string;
  question: CardText<D, X>;
  /** Dane wejściowe ze świata Stacji. Losowość tylko z env.rng(…); wynik — zwykłe dane. */
  data(env: Env): D;
  /** Test z src/stats/htest.ts na tych danych. */
  test(data: D): TestResult;
  /** Wartości wierszy nakładki. 'pytanie', 'dane', 'miara' są obowiązkowe; reszta ma treść domyślną. */
  card: { pytanie: CardRow<D, X> | CardText<D, X>; dane: CardRow<D, X> | CardText<D, X>; miara: CardRow<D, X> | CardText<D, X> } & Partial<
    Record<'swiat' | 'p' | 'zalozenia' | 'efekt' | 'symulacja', CardRow<D, X> | CardText<D, X>>
  >;
  nullDist: NullDistSpec;
  simulation: SimulationSpec<D>;
  assumptions: Assumption[];
  steps: Array<CardStep<D, X>>;
  /** Suwaki używane w krokach (`CardStep.controls`). */
  params?: ParamDef[];
  /** Własna scena z „kluczowym obrazem” karty (pasy TOP i MIDDLE z layout.ts). Ids aktorów bez przedrostków 'null-', 'sim-'. */
  scene?(c: CardCtx<D, X>): ActorSpec[];
  /** Podpis pod sceną, gdy krok nie ma własnego. */
  caption?: CardText<D, X>;
  sandbox: Demo<any>;
  traps: Trap[];
  fixedTasks: FixedTasks;
  /** Zadania ponad trzy stałe. `order` — id w kolejności wyświetlania (domyślnie: trzy stałe, potem dodatkowe). */
  tasks?: Task[];
  taskOrder?: string[];
  sheet: CardSheetSpec;
}
