/**
 * PRAWDA O „STACJI" — wszystkie parametry świata i wszystkie wartości domyślne generatorów.
 *
 * To jedyne miejsce, w którym wolno wpisać liczbę opisującą świat. Generatory (tunnel.ts,
 * sessions.ts, detector.ts, beforeAfter.ts) biorą stąd ustawienia domyślne, a lekcja może
 * nadpisać dowolne z nich (suwaki). Dzięki temu lekcja zawsze zna „prawdę" i może ją pokazać
 * obok tego, co widać z próby.
 *
 * Układ współrzędnych: x w prawo, y w górę, z do widza; podłoga na y = 0.
 */

/** Punkt lub rozmiar [x, y, z] — zgodny z Vec3 silnika. */
export type Vec3 = [number, number, number];

// ───────────────────────────── strefy ─────────────────────────────

export type ZoneId = 'hol' | 'galeria' | 'warsztat' | 'taras' | 'tunel' | 'arena';

export interface Zone {
  id: ZoneId;
  /** Nazwa do wyświetlenia. */
  name: string;
  /** Środek prostopadłościanu. */
  center: Vec3;
  /** Rozmiar [szerokość (x), wysokość (y), głębokość (z)]. */
  size: Vec3;
  /**
   * Obciążenie: ile razy dłużej niż w Holu rysuje się jedna klatka (Hol = 1).
   * czas klatki = BASE_FRAME_MS × obciążenie strefy × mnożnik klasy sprzętu.
   */
  load: number;
  /** Jedno zdanie o strefie. */
  note: string;
}

/**
 * Sześć stref. Rzut z góry (widz stoi od strony dodatniego z, czyli na dole rysunku):
 *
 *   z = −10          ┌──────────────────────────┐
 *                    │          ARENA           │
 *   z = −8  ┌────────┤                          │
 *           │        │                          │
 *   z = −4  │WARSZTAT├──────┬──┬────────────────┘
 *           │        │      │TU│
 *   z = 0   ├────────┤      │NE│     ┌──────────┐
 *           │        │      │L │     │          │
 *   z = 2   │        ├──────┴──┴─────┤          │
 *           │GALERIA │      HOL      │  TARAS   │
 *   z = 10  └────────┴───────────────┴──────────┘
 *          x=−10    −4     −1  1     4         10
 *
 * Strefy się nie nakładają (pilnuje tego test). Tunel łączy Hol z Areną.
 * Arena jest największa i najwyższa (6 w górę), Taras najniższy (2).
 */
export const ZONES: Zone[] = [
  { id: 'hol', name: 'Hol', center: [0, 2, 6], size: [8, 4, 8], load: 1.0, note: 'Wejście do Stacji; tu pojawia się najwięcej awatarów.' },
  { id: 'galeria', name: 'Galeria', center: [-7, 1.5, 5], size: [6, 3, 10], load: 1.1, note: 'Długa sala z eksponatami; początek ścieżki do Warsztatu.' },
  { id: 'warsztat', name: 'Warsztat', center: [-7, 1.5, -4], size: [6, 3, 8], load: 1.25, note: 'Tu wykonuje się zadanie; dużo interaktywnych obiektów.' },
  { id: 'taras', name: 'Taras', center: [7, 1, 5], size: [6, 2, 10], load: 0.8, note: 'Otwarta, prawie pusta przestrzeń — najlżejsza dla sprzętu.' },
  { id: 'tunel', name: 'Tunel', center: [0, 1, -1], size: [2, 2, 6], load: 0.9, note: 'Wąskie przejście z Holu do Areny; przy wejściu doczytują się zasoby i bywa przycięcie.' },
  { id: 'arena', name: 'Arena', center: [3, 3, -7], size: [14, 6, 6], load: 1.6, note: 'Największa i najbardziej obciążona strefa; tu mierzymy czas klatki.' },
];

export interface SpawnPoint {
  id: string;
  zone: ZoneId;
  /** Położenie na podłodze strefy. */
  pos: Vec3;
}

/** Sześć punktów startowych, każdy równie prawdopodobny. Dokładnie 2 leżą w Holu (lekcja 2.1, krok 6). */
export const SPAWN_POINTS: SpawnPoint[] = [
  { id: 'start-1', zone: 'hol', pos: [-2, 0, 8] },
  { id: 'start-2', zone: 'hol', pos: [2, 0, 8] },
  { id: 'start-3', zone: 'galeria', pos: [-7, 0, 6] },
  { id: 'start-4', zone: 'taras', pos: [7, 0, 6] },
  { id: 'start-5', zone: 'warsztat', pos: [-7, 0, -4] },
  { id: 'start-6', zone: 'arena', pos: [4, 0, -7] },
];

// ───────────────────────────── sprzęt ─────────────────────────────

/** Klasa sprzętu jako numer: 0 = słaby, 1 = średni, 2 = mocny (tak jest zapisana w tablicach danych). */
export type HardwareIndex = 0 | 1 | 2;
export const HW_WEAK = 0;
export const HW_MID = 1;
export const HW_STRONG = 2;

/** Trzy liczby, po jednej na klasę sprzętu, w kolejności [słaby, średni, mocny]. */
export type PerHardware = [number, number, number];

export interface HardwareClass {
  index: HardwareIndex;
  id: 'slaby' | 'sredni' | 'mocny';
  name: string;
  /** Udział klasy wśród sesji w pełnym świecie trzech klas. */
  share: number;
  /** Mnożnik czasu klatki względem sprzętu średniego (większy = wolniej). */
  frameFactor: number;
  /** Szansa awarii w jednej sesji. */
  crashChance: number;
}

export const HARDWARE: [HardwareClass, HardwareClass, HardwareClass] = [
  { index: 0, id: 'slaby', name: 'słaby', share: 0.25, frameFactor: 1.25, crashChance: 0.27 },
  { index: 1, id: 'sredni', name: 'średni', share: 0.45, frameFactor: 1.0, crashChance: 0.14 },
  { index: 2, id: 'mocny', name: 'mocny', share: 0.3, frameFactor: 0.8, crashChance: 0.07 },
];

/** Udziały klas w pełnym świecie: 25% słaby, 45% średni, 30% mocny. */
export const HARDWARE_SHARES: PerHardware = [HARDWARE[0].share, HARDWARE[1].share, HARDWARE[2].share];

/**
 * Uproszczony świat dwóch klas (lekcja 2.4): 10% słaby, 90% mocny, średniego brak.
 * Z szansami awarii 27% i 7% daje historię z lekcji: 70% awarii jest na mocnym sprzęcie
 * (63 z 90 na 1000 sesji), choć słaby psuje się prawie cztery razy częściej.
 */
export const HARDWARE_SHARES_TWO: PerHardware = [0.1, 0, 0.9];

/** Szanse awarii w sesji według klasy: 27% / 14% / 7%. */
export const CRASH_CHANCE: PerHardware = [HARDWARE[0].crashChance, HARDWARE[1].crashChance, HARDWARE[2].crashChance];

// ───────────────────────────── czas klatki ─────────────────────────────

/** Średni czas klatki (ms) na sprzęcie średnim w strefie o obciążeniu 1 (Hol). 12,5 ms = 80 klatek na sekundę. */
export const BASE_FRAME_MS = 12.5;

/** Mnożniki czasu klatki według klasy: słaby ×1,25, średni ×1, mocny ×0,8. */
export const FRAME_FACTOR: PerHardware = [HARDWARE[0].frameFactor, HARDWARE[1].frameFactor, HARDWARE[2].frameFactor];

// ───────────────────────────── rytm tygodnia i doby ─────────────────────────────

/** Dzień tygodnia jako numer: 0 = poniedziałek … 6 = niedziela. */
export const WEEKDAY_NAMES = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];
export const WEEKDAY_SHORT = ['pn', 'wt', 'śr', 'cz', 'pt', 'sob', 'nd'];

/** Rytm tygodniowy: względna liczba sesji w kolejne dni (pn…nd). W weekend ruch jest o połowę większy. */
export const WEEKLY_RHYTHM = [1.0, 1.0, 1.0, 1.0, 1.2, 1.6, 1.5];

/** Rytm dobowy: względna liczba sesji startujących o godzinie 0…23. Dołek nad ranem, szczyt o 20. */
export const HOURLY_RHYTHM = [
  0.25, 0.15, 0.1, 0.08, 0.08, 0.1, 0.2, 0.35, 0.5, 0.6, 0.7, 0.8,
  0.9, 0.95, 1.0, 1.1, 1.25, 1.45, 1.7, 1.95, 2.0, 1.7, 1.1, 0.55,
];

// ───────────────────────────── wiersz sesji (część 0, sessionLog.ts) ─────────────────────────────

/** Tempo przycięć: średnio tyle przycięć na minutę gry (liczba w sesji ~ Poisson(tempo × minuty)). */
export const STUTTER_RATE_PER_MIN = 0.05;

/**
 * Rozrzut czasu klatki MIĘDZY sesjami w skali logarytmicznej: średni czas klatki sesji =
 * czas strefy i sprzętu × e^(0,12 × z), z ~ dzwon. Typowa sesja odbiega o ok. 12% w górę albo w dół.
 */
export const SESSION_FRAME_LOG_SD = 0.12;

/** Udział sesji na nowym buildzie (drugim z pary DEFAULT_BEFORE_AFTER.builds), gdy oba działają naraz. */
export const NEW_BUILD_SHARE = 0.5;

/** Rozrzut kierunku patrzenia wokół kierunku, w który gracze zwykle patrzą (odchylenie dzwonu, stopnie). */
export const YAW_SPREAD_DEG = 8;

// ───────────────────────────── tryb losowania ─────────────────────────────

/**
 * 'random' — każda sesja losowana niezależnie (liczby w próbie odbiegają od prawdy, jak w życiu).
 * 'exact'  — „dokładne udziały": liczby są zaokrąglone do całych sesji i zgadzają się z rachunkiem
 *            na papierze; losowe jest tylko to, KTÓRE sesje mają daną cechę.
 */
export type DrawMode = 'random' | 'exact';

// ───────────────────────────── lekcja 2.1: wejścia do Tunelu ─────────────────────────────

export interface TunnelConfig {
  /** Prawdziwa szansa przycięcia przy jednym wejściu (także długofalowa częstość w wariancie seryjnym). */
  stutterChance: number;
  /** „Przycięcia chodzą seriami": wynik wejścia zależy od wyniku poprzedniego. */
  bursty: boolean;
  /**
   * Siła serii, 0…1 (używana tylko przy bursty = true). Wejścia tworzą łańcuch dwóch stanów:
   *   szansa przycięcia PO przycięciu = szansa + siła × (1 − szansa)
   *   szansa przycięcia PO gładkim    = szansa × (1 − siła)
   * 0 = wejścia niezależne; im bliżej 1, tym dłuższe serie. Długofalowa częstość zostaje ta sama.
   */
  burstStickiness: number;
}

export const DEFAULT_TUNNEL: TunnelConfig = {
  stutterChance: 0.3, // „szansa przycięcia to 30%"
  bursty: false,
  burstStickiness: 0.8, // po przycięciu następne przycięcie ma szansę 86%, po gładkim 6%
};

// ───────────────────────────── lekcja 2.4: sesje, awarie, lejek ─────────────────────────────

export interface SessionsConfig {
  /** Liczba sesji. */
  sessions: number;
  mode: DrawMode;
  /** Udziały klas sprzętu [słaby, średni, mocny]; nie muszą sumować się do 1 (są normowane). */
  hardwareShares: PerHardware;
  /** Szansa awarii w sesji dla każdej klasy [słaby, średni, mocny]. */
  crashChance: PerHardware;
  /** Lejek: szansa, że sesja wejdzie do Galerii. */
  galleryChance: number;
  /** Lejek: szansa dotarcia do Warsztatu WŚRÓD sesji, które weszły do Galerii. */
  workshopChanceGivenGallery: number;
  /** Lejek: szansa ukończenia zadania WŚRÓD sesji, które dotarły do Warsztatu. */
  taskChanceGivenWorkshop: number;
  /** Szansa, że sesja odwiedzi Arenę. */
  arenaChance: number;
  /** Szansa powrotu następnego dnia wśród sesji, które odwiedziły Arenę. */
  returnChanceIfArena: number;
  /** Szansa powrotu następnego dnia wśród sesji, które Areny nie odwiedziły. */
  returnChanceIfNoArena: number;
}

export const DEFAULT_SESSIONS: SessionsConfig = {
  sessions: 1000,
  mode: 'exact', // liczby jak w rachunku na papierze: 100 słabych, 900 mocnych, 27 + 63 awarii
  hardwareShares: HARDWARE_SHARES_TWO,
  crashChance: CRASH_CHANCE,
  galleryChance: 0.6, // 600 z 1000 wchodzi do Galerii
  workshopChanceGivenGallery: 0.5, // 300 z nich dociera do Warsztatu
  taskChanceGivenWorkshop: 0.4, // 120 z nich kończy zadanie; cały lejek: 0,6 × 0,5 × 0,4 = 0,12
  arenaChance: 0.6, // Arenę odwiedza 60% WSZYSTKICH sesji…
  returnChanceIfArena: 0.25, // …a powrót nie zależy od Areny: 25% tu
  returnChanceIfNoArena: 0.25, // i 25% tu. Stąd „60% wracających było w Arenie" nic nie znaczy.
};

// ───────────────────────────── lekcja 2.7: detektor ─────────────────────────────

export interface DetectorConfig {
  /** Liczba sesji. */
  sessions: number;
  mode: DrawMode;
  /** Częstość problemu: jaka część sesji ma prawdziwy problem z wydajnością. */
  problemRate: number;
  /** Czułość: szansa alarmu, gdy problem jest. */
  sensitivity: number;
  /** Odsetek fałszywych alarmów: szansa alarmu, gdy problemu nie ma. */
  falseAlarmRate: number;
  /**
   * Ile razy detektor sprawdza każdą sesję. Kolejne sprawdzenia są niezależne od siebie
   * (przy ustalonym stanie sesji) — potrzebne do kroku „drugi alarm".
   */
  scans: number;
}

export const DEFAULT_DETECTOR: DetectorConfig = {
  sessions: 2000,
  mode: 'exact', // 20 problemów, 19 alarmów prawdziwych, 99 fałszywych
  problemRate: 0.01,
  sensitivity: 0.95,
  falseAlarmRate: 0.05,
  scans: 1,
};

/** Największa dozwolona liczba sprawdzeń jednej sesji. */
export const MAX_SCANS = 6;

// ───────────────────────────── lekcja 7.1: przed i po wdrożeniu ─────────────────────────────

/** 'bell' — dzwon (rozkład normalny); 'longTail' — długi ogon w prawo (przesunięty logarytmiczno-normalny). */
export type NoiseShape = 'bell' | 'longTail';

/**
 * Z jakich dni pochodzą sesje. Dzień 0 to dzień wdrożenia; „przed" ma dni ujemne.
 * 'fullWeeks'         — pełne tygodnie po obu stronach: każdy dzień tygodnia występuje w obu grupach.
 * 'weekendVsWorkdays' — „przed" to ostatni weekend przed wdrożeniem, „po" to pierwsze dni robocze po nim.
 */
export type DayWindow = 'fullWeeks' | 'weekendVsWorkdays';

export interface BeforeAfterConfig {
  /** Strefa, w której mierzymy czas klatki. */
  zone: ZoneId;
  /** Liczba sesji w każdej grupie („przed" i „po"). */
  sessionsPerGroup: number;
  /** PRAWDZIWY efekt buildu w ms, dodawany do każdej sesji „po". Ujemny = build przyspiesza; 0 = nic nie zmienia. */
  buildEffectMs: number;
  /** Rozrzut między sesjami (odchylenie standardowe poziomu sesji, ms) — ponad to, co wynika ze sprzętu i dnia. */
  sessionSdMs: number;
  /** Kształt rozrzutu między sesjami. Oba kształty mają tę samą średnią (0) i to samo odchylenie. */
  shape: NoiseShape;
  /** Jak ciężki jest długi ogon (odchylenie w skali logarytmicznej); większe = dłuższy ogon. */
  tailSigma: number;
  /** Udziały klas sprzętu w grupie „przed" [słaby, średni, mocny]. */
  hardwareShares: PerHardware;
  /** Udziały klas sprzętu w grupie „po"; null = takie same jak „przed" (skład się nie zmienia). */
  hardwareSharesAfter: PerHardware | null;
  /** PSUCIE „trend": o tyle ms zmienia się czas klatki z każdym dniem, niezależnie od buildu (0 = brak trendu). */
  trendMsPerDay: number;
  /** PSUCIE „dzień tygodnia", część 1: o tyle ms dłuższa jest klatka w sobotę i niedzielę (tłok w strefie). */
  weekendLoadMs: number;
  /** PSUCIE „dzień tygodnia", część 2: z jakich dni pochodzą grupy. */
  window: DayWindow;
  /** Ile tygodni obejmuje każda grupa. */
  weeks: number;
  /** Dzień tygodnia wdrożenia (0 = poniedziałek). */
  deployWeekday: number;
  /**
   * PSUCIE „wiele próbek na sesję": liczba pojedynczych pomiarów czasu klatki w każdej sesji.
   * 0 = brak próbek, sesja ma tylko swój średni czas klatki.
   */
  samplesPerSession: number;
  /** Rozrzut pojedynczych próbek wokół poziomu sesji (odchylenie standardowe, ms; kształt: dzwon). */
  sampleSdMs: number;
  /** Długość sesji: mediana w minutach (rozkład z długim ogonem — logarytmiczno-normalny). */
  durationMedianMin: number;
  /** Długość sesji: odchylenie w skali logarytmicznej. */
  durationSigma: number;
  /** Wersje buildu [przed, po]. */
  builds: [string, string];
  /** Najkrótszy możliwy czas klatki (ms); wartości poniżej są do niego podnoszone. */
  minFrameMs: number;
}

export const DEFAULT_BEFORE_AFTER: BeforeAfterConfig = {
  zone: 'arena',
  sessionsPerGroup: 40,
  buildEffectMs: -1.8,
  sessionSdMs: 2.0,
  shape: 'bell',
  tailSigma: 0.8,
  hardwareShares: HARDWARE_SHARES,
  hardwareSharesAfter: null,
  trendMsPerDay: 0,
  weekendLoadMs: 0,
  window: 'fullWeeks',
  weeks: 1,
  deployWeekday: 0,
  samplesPerSession: 0,
  sampleSdMs: 4.0,
  durationMedianMin: 12, // połowa sesji trwa krócej niż 12 minut…
  durationSigma: 0.9, // …ale średnia to ok. 18 minut, bo nieliczne sesje trwają godzinami
  builds: ['1.4', '1.5'],
  minFrameMs: 1,
};

export type ConfoundName = 'trend' | 'weekday' | 'mix' | 'manySamples';

/**
 * Przełączniki psucia danych dla lekcji 7.1. Każdy — przy ZEROWYM efekcie buildu — wytwarza
 * pozorną różnicę przed/po. Trzy pierwsze przesuwają średnią „po" w dół o około 1,5–1,8 ms,
 * czyli tyle, ile „poprawa" z pytania lekcji. Czwarty niczego nie przesuwa: sprawia, że
 * przypadkowa różnica między kilkoma sesjami wygląda na pewną, bo próbek jest dużo.
 */
export const CONFOUND_PRESETS: Record<ConfoundName, Partial<BeforeAfterConfig>> = {
  /** Metryka i tak poprawia się o ćwierć milisekundy dziennie (np. stopniowe czyszczenie zasobów). */
  trend: { trendMsPerDay: -0.25 },
  /** „Przed" to weekend (tłok: +1,5 ms), „po" to dni robocze. */
  weekday: { window: 'weekendVsWorkdays', weekendLoadMs: 1.5 },
  /** Po wdrożeniu przybyło mocnego sprzętu: 10% słaby, 35% średni, 55% mocny (zamiast 25 / 45 / 30). */
  mix: { hardwareSharesAfter: [0.1, 0.35, 0.55] },
  /** 400 próbek z 8 sesji: po 4 sesje na grupę, 50 próbek w każdej. */
  manySamples: { sessionsPerGroup: 4, samplesPerSession: 50 },
};
