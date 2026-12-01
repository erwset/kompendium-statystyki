/**
 * Lekcja 1.12 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat kroków: 1000 sesji z wejściem do Tunelu, trzy klasy sprzętu (słaby / średni / mocny) w trybie dokładnym
 * (`drawCategories('exact', …)`), w każdej klasie flaga „przycięcie” z dokładną liczbą sesji (`drawFlags('exact', …)`).
 * Liczby tabeli (60 / 75 / 15 przycięć) od ziarna nie zależą; ziarno zmienia tylko to, KTÓRE sesje je dostały.
 * Tabela jest zawsze liczona z wylosowanych flag (`crossTable` ze src/stats), nie przepisywana ze stałych.
 */
import { crossTable } from '../../stats/describe';
import { sampleBinomial } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import { drawCategories, drawFlags } from '../../world';

// ───────────────────────────── świat kroków ─────────────────────────────

/** Klasy sprzętu: mianownik, miejscownik, dopełniacz. */
export const CLASSES = ['słaby', 'średni', 'mocny'] as const;
export const CLASSES_LOC = ['słabym', 'średnim', 'mocnym'] as const;
export const CLASSES_GEN = ['słabego', 'średniego', 'mocnego'] as const;
export const WEAK = 0;
export const MID = 1;
export const STRONG = 2;

/** Liczba sesji w krokach. */
export const N = 1000;
/** Udziały klas sprzętu w sesjach. */
export const SHARES: readonly number[] = [0.2, 0.5, 0.3];
/** Szansa przycięcia w każdej klasie. */
export const CLIP_RATES: readonly number[] = [0.3, 0.15, 0.05];
/** Ile zdarzeń przycięcia ma każda sesja z przycięciem. */
export const EVENTS_PER_CLIP = 2;
/** Średnia długość sesji w każdej klasie (minuty). */
export const MINUTES: readonly number[] = [30, 45, 60];
/** Liczby sesji w klasach (dokładne, jak w trybie 'exact'). */
export const COUNTS: readonly number[] = SHARES.map((s) => Math.round(N * s));

/** Strumienie generatora. */
export const STREAM_MAIN = 0;
export const STREAM_TRAP_ZONES = 200;
export const STREAM_TRAP_EVENTS = 300;

/** Predykcja kroku 4: typ trafiony, gdy najwyżej tyle punktów procentowych od wyniku; bliski — do drugiej liczby. */
export const GUESS_HIT = 3;
export const GUESS_NEAR = 10;

// ───────────────────────────── losowanie i tabela ─────────────────────────────

export interface Sessions {
  /** Klasa sprzętu każdej sesji (0 słaby, 1 średni, 2 mocny). */
  hw: Uint8Array;
  /** Czy sesja miała przycięcie (1/0). */
  clip: Uint8Array;
}

/** Sesje o podanych liczbach w klasach i szansach przycięcia (tryb dokładny). Zero sesji → puste tablice. */
export function drawSessions(rng: Rng, counts: readonly number[], rates: readonly number[]): Sessions {
  const n = counts.reduce((a, b) => a + b, 0);
  if (n === 0) return { hw: new Uint8Array(0), clip: new Uint8Array(0) };
  const hw = drawCategories(
    'exact',
    n,
    counts.map((c) => c / n),
    rng.fork(),
  );
  const clip = drawFlags('exact', hw, rates, rng.fork());
  return { hw, clip };
}

/** Tabela krzyżowa sprzęt × przycięcie i jej liczby brzegowe. */
export interface Table {
  /** Sesje w klasie (suma wiersza). */
  n: number[];
  /** Sesje z przycięciem w klasie (komórka „z przycięciem”). */
  clip: number[];
  /** Sesje bez przycięcia w klasie. */
  smooth: number[];
  total: number;
  totalClip: number;
  totalSmooth: number;
}

export function tableOf(s: Sessions): Table {
  const t = crossTable(s.hw, s.clip, { rowLabels: [0, 1, 2], columnLabels: [1, 0] });
  return {
    n: t.rowTotals,
    clip: t.counts.map((r) => r[0]),
    smooth: t.counts.map((r) => r[1]),
    total: t.total,
    totalClip: t.columnTotals[0],
    totalSmooth: t.columnTotals[1],
  };
}

/** Iloraz z NaN przy zerowym mianowniku. */
export const ratio = (a: number, b: number): number => (b > 0 ? a / b : NaN);

/** Odsetek z całości: komórka / wszystkie sesje. */
export const pctTotal = (t: Table, k: number): number => ratio(t.clip[k], t.total);
/** Odsetek z wiersza: komórka / suma wiersza. */
export const pctRow = (t: Table, k: number): number => ratio(t.clip[k], t.n[k]);
/** Odsetek z kolumny: komórka / suma kolumny „z przycięciem”. */
export const pctCol = (t: Table, k: number): number => ratio(t.clip[k], t.totalClip);
/** Udział klasy w sesjach. */
export const shareOf = (t: Table, k: number): number => ratio(t.n[k], t.total);

/** Godziny gry klasy: sesje × minuty / 60. */
/** Minut w godzinie (przeliczanie czasu gry). */
export const MIN_PER_HOUR = 60;
export const hoursOf = (sessions: number, minutes: number): number => (sessions * minutes) / MIN_PER_HOUR;
/** Zdarzenia przycięcia klasy: sesje z przycięciem × zdarzenia na taką sesję. */
export const eventsOf = (clipped: number, perClip: number = EVENTS_PER_CLIP): number => clipped * perClip;

export interface Exposure {
  events: number[];
  hours: number[];
  /** Tempo: zdarzenia na godzinę. */
  perHour: number[];
  /** Zdarzenia na sesję. */
  perSession: number[];
  totalEvents: number;
  totalHours: number;
  totalPerHour: number;
  totalPerSession: number;
}

export function exposureOf(t: Table, minutes: readonly number[] = MINUTES, perClip: number = EVENTS_PER_CLIP): Exposure {
  const events = t.clip.map((c) => eventsOf(c, perClip));
  const hours = t.n.map((n, k) => hoursOf(n, minutes[k]));
  const totalEvents = events.reduce((a, b) => a + b, 0);
  const totalHours = hours.reduce((a, b) => a + b, 0);
  return {
    events,
    hours,
    perHour: events.map((e, k) => ratio(e, hours[k])),
    perSession: events.map((e, k) => ratio(e, t.n[k])),
    totalEvents,
    totalHours,
    totalPerHour: ratio(totalEvents, totalHours),
    totalPerSession: ratio(totalEvents, t.total),
  };
}

/**
 * Najmniejsza liczba miejsc po przecinku (0…max), przy której wszystkie odsetki (ułamki) zapisują się w procentach
 * dokładnie — żeby obok siebie stały liczby z tą samą liczbą miejsc („6,0%, 7,5%, 1,5%”).
 */
export function pctDigits(values: readonly number[], max = 1): number {
  const finite = values.filter((v) => Number.isFinite(v));
  for (let d = 0; d < max; d++) {
    if (finite.every((v) => Math.abs(v * 100 * 10 ** d - Math.round(v * 100 * 10 ** d)) < 1e-9)) return d;
  }
  return max;
}

/** Indeksy wszystkich największych wartości (remisy razem), z pominięciem NaN. */
export function argMaxAll(values: readonly number[]): number[] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return [];
  const best = Math.max(...finite);
  return values.flatMap((v, k) => (Number.isFinite(v) && Math.abs(v - best) < 1e-12 ? [k] : []));
}

/** Ocena typu (w punktach procentowych) względem wyniku (ułamek). */
export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(Math.round(guessPct) - Math.round(truth * 100));
  return miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR ? 'blisko' : 'daleko';
}

/** „Co trzecia”, „co siódma” — liczebnik porządkowy dla 1 / odsetek (2…10), inaczej null. */
const ORDINALS: Record<number, string> = { 2: 'druga', 3: 'trzecia', 4: 'czwarta', 5: 'piąta', 6: 'szósta', 7: 'siódma', 8: 'ósma', 9: 'dziewiąta', 10: 'dziesiąta' };
export function everyNth(p: number): string | null {
  if (!(p > 0)) return null;
  return ORDINALS[Math.round(1 / p)] ?? null;
}

// ───────────────────────────── pułapka 2: małe mianowniki ─────────────────────────────

/** Sześć stref, ich liczby sesji i jedna wspólna prawdziwa szansa przycięcia. */
export const ZONE_SESSIONS: ReadonlyArray<{ name: string; n: number }> = [
  { name: 'Hol', n: 400 },
  { name: 'Galeria', n: 250 },
  { name: 'Warsztat', n: 150 },
  { name: 'Arena', n: 150 },
  { name: 'Tunel', n: 46 },
  { name: 'Taras', n: 4 },
];
export const ZONE_RATE = 0.15;
/** Przykład z treści pułapki: przycięcia na Tarasie. */
export const ZONE_CLAIM_CLIPS = 2;

/** Liczba sesji z przycięciem w każdej strefie (tryb losowy: każda sesja osobno, losowanie dwumianowe). */
export function drawZoneClips(rng: Rng): number[] {
  return ZONE_SESSIONS.map((z) => sampleBinomial(rng.fork(), z.n, ZONE_RATE));
}

/** Kolejność rankingu: odsetek malejąco, przy remisie większa strefa wyżej (stabilnie). */
export function zoneRanking(clips: readonly number[]): number[] {
  const pct = clips.map((c, k) => c / ZONE_SESSIONS[k].n);
  return ZONE_SESSIONS.map((_, k) => k).sort((a, b) => pct[b] - pct[a] || ZONE_SESSIONS[b].n - ZONE_SESSIONS[a].n || a - b);
}

// ───────────────────────────── pułapka 1, pułapka 3, zadania ─────────────────────────────

/** Pułapka 1: odsetek przed i po zmianie oraz drugi przykład z treści. */
export const T1 = { before: 0.15, after: 0.12, smallBefore: 0.01, smallAfter: 0.005 };
/** Pułapka 3: zakres suwaka „zdarzeń na sesję z przycięciem”. */
export const T3 = { min: 1, max: 5 };

/** Zadanie 2: błędy i godziny gry w dwóch strefach. */
export const Z2 = { workshop: { errors: 18, hours: 45 }, gallery: { errors: 12, hours: 15 } };
/** Zadanie 3: odsetek przed i po poprawce. */
export const Z3 = { before: 0.15, after: 0.12 };
/** Zadanie 4: suwak sesji na słabym sprzęcie i cel (udział słabego w przycięciach). */
export const Z4 = { min: 0, max: 1000, step: 50, goal: 0.5 };

/** Ustawienia suwaka zadania 4 (rosnąco). */
export const Z4_SETTINGS: number[] = Array.from({ length: (Z4.max - Z4.min) / Z4.step + 1 }, (_, k) => Z4.min + k * Z4.step);
