/**
 * ŚWIAT „STACJA" — generator syntetycznej telemetrii (rozdz. 3.4 planu), zakres pilota.
 *
 * CO JEST PRAWDĄ W TYM ŚWIECIE
 * (wszystkie liczby leżą w defaults.ts i każdą lekcja może nadpisać suwakiem)
 *
 * Miejsce. Sześć stref-prostopadłościanów: Hol, Galeria, Warsztat, Taras, Tunel, Arena.
 *   Każda ma położenie, rozmiar i obciążenie (ile razy dłużej niż w Holu rysuje się klatka;
 *   Arena 1,6 — najcięższa, Taras 0,8 — najlżejszy). Jest sześć punktów startowych, każdy równie
 *   prawdopodobny; dokładnie dwa leżą w Holu, więc szansa startu w Holu = 2 / 6.
 *
 * Sprzęt. Trzy klasy: słaby 25%, średni 45%, mocny 30% sesji. Lekcja 2.4 patrzy na uproszczony
 *   świat dwóch klas: słaby 10%, mocny 90%.
 *
 * Przycięcie w Tunelu (lekcja 2.1). Każde wejście kończy się przycięciem z szansą 30%.
 *   Wejścia są niezależne — chyba że włączony jest wariant „seriami": wtedy po przycięciu następne
 *   przycięcie ma szansę 86%, a po gładkim wejściu 6%. Długofalowa częstość dalej wynosi 30%.
 *
 * Awarie i zachowanie (lekcja 2.4). Szansa awarii zależy tylko od sprzętu: słaby 27%, średni 14%,
 *   mocny 7%. Lejek: 60% sesji wchodzi do Galerii, połowa z nich dociera do Warsztatu, 40% z tych
 *   kończy zadanie (razem 12%). Arenę odwiedza 60% sesji, następnego dnia wraca 25% — tak samo
 *   wśród tych, którzy byli w Arenie, i tych, którzy nie byli: Arena NIE wpływa na powrót.
 *
 * Detektor (lekcja 2.7). Problem z wydajnością ma 1% sesji. Detektor alarmuje przy 95% sesji
 *   z problemem i przy 5% sesji bez problemu; kolejne sprawdzenia tej samej sesji są niezależne.
 *
 * Czas klatki (lekcja 7.1). czas klatki = 12,5 ms × obciążenie strefy × mnożnik sprzętu
 *   (słaby ×1,25, średni ×1, mocny ×0,8) + efekt buildu + szum sesji. W Arenie: 25 / 20 / 16 ms.
 *   Build 1.5 naprawdę zmienia czas klatki o „efekt buildu" (domyślnie −1,8 ms; lekcja może
 *   ustawić 0). Sesje startują według rytmu tygodnia (w weekend więcej) i doby (szczyt o 20),
 *   a ich długość ma długi ogon (mediana 12 min, średnia ok. 18 min).
 *
 * Psucie danych (lekcja 7.1). Domyślnie wyłączone — wtedy „przed" i „po" różnią się wyłącznie
 *   efektem buildu. Cztery przełączniki, z których każdy tworzy pozorną różnicę przy efekcie 0:
 *     trend        — czas klatki i tak spada o 0,25 ms dziennie,
 *     weekday      — „przed" to weekend (tłok: +1,5 ms), „po" to dni robocze,
 *     mix          — po wdrożeniu przybywa mocnego sprzętu (30% → 55%),
 *     manySamples  — 400 próbek z 8 sesji: próbki z jednej sesji są do siebie podobne.
 *
 * ZASADY
 *   - Generatory to czyste funkcje (ustawienia, Rng) → dane. To samo ziarno → te same dane.
 *   - Cała losowość pochodzi z Rng (src/stats/rng.ts); nigdy Math.random().
 *   - Do każdego generatora jest funkcja „…Truth", która z samych ustawień liczy prawdę
 *     (szanse, średnie, oczekiwaną różnicę) — do pokazania obok tego, co widać z próby.
 *   - Tryb 'exact' („dokładne udziały"): liczby zgadzają się z rachunkiem na papierze, losowe jest
 *     tylko to, KTÓRE sesje mają daną cechę. Tryb 'random': każda sesja losowana osobno.
 */
export * from './defaults';
export * from './util';
export * from './station';
export * from './tunnel';
export * from './sessions';
export * from './detector';
export * from './beforeAfter';
export * from './space';
export * from './trajectories';
export * from './events';
export * from './telemetry';
export * from './timeline';
export * from './selection';
export * from './sessionLog';

/*
 * Nazwy, które występują w dwóch modułach. Bez rozstrzygnięcia „export *" pominąłby je po cichu.
 *   EventKind, EVENT_KINDS     — z events.ts (polskie: 'interakcja' | 'teleport' | 'blad' | 'przyciecie');
 *                                wersja z telemetry.ts (angielska) jako TelemetryEventKind, TELEMETRY_EVENT_KINDS.
 *   DEFAULT_CLUSTERED          — z events.ts (skupiska punktów w przestrzeni);
 *                                wersja z telemetry.ts (wiele próbek na sesję) jako DEFAULT_CLUSTERED_SAMPLES.
 *   ZONE_NEIGHBORS             — z space.ts (wyliczone z drzwi); telemetry.ts ma tę samą listę wpisaną ręcznie.
 * Całe moduły są też dostępne jako przestrzenie nazw: worldEvents.EventKind, worldTelemetry.EventKind itd.
 */
export { type EventKind, EVENT_KINDS, DEFAULT_CLUSTERED } from './events';
export { ZONE_NEIGHBORS } from './space';
export {
  type EventKind as TelemetryEventKind,
  EVENT_KINDS as TELEMETRY_EVENT_KINDS,
  DEFAULT_CLUSTERED as DEFAULT_CLUSTERED_SAMPLES,
} from './telemetry';
export * as worldEvents from './events';
export * as worldTelemetry from './telemetry';
