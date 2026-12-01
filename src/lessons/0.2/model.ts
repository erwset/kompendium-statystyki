/**
 * Lekcja 0.2 „Rodzaje danych" — stałe przebiegu i czyste obliczenia (bez sceny i bez tekstów).
 *
 * Dane: tabela `sesje` z dziesięcioma kolumnami, każdy wiersz z generatora Stacji (strefa startu z punktów
 * startowych, klasa sprzętu z udziałów klas, czas klatki ze strefy i sprzętu, awaria z szansy klasy, start
 * z rytmu doby, pozycja końca w strefie, kierunek patrzenia skupiony wokół północy). Gotowej tabeli z tymi
 * kolumnami w src/world nie ma (generateColumnCatalog ma inne kolumny i kąty bez skupienia), więc wiersz
 * składamy tu z funkcji i stałych świata — patrz raport („życzenia").
 *
 * Liczby trzymamy jako całe dziesiąte części (czas klatki, pozycja), żeby sumy były dokładne i pokazane
 * składniki dawały pokazany wynik co do cyfry.
 */
import type { Env, Vec3 } from '../../engine/types';
import {
  CRASH_CHANCE,
  DEFAULT_SESSIONS,
  HARDWARE,
  HARDWARE_SHARES,
  HOURLY_RHYTHM,
  SPAWN_POINTS,
  ZONES,
  zoneBounds,
  zoneFrameMs,
  zoneVolume,
} from '../../world';
import { drawPoisson } from '../../world/telemetry';
import { cumulative, normalizeShares, pickCategory } from '../../world/util';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Liczba sesji (wierszy) w krokach. */
export const ROWS = 10;
/** Ile wierszy pokazuje tabela przy pytaniu i ile wartości stoi na karcie kolumny. */
export const PREVIEW_ROWS = 5;
export const CARD_VALUES = 3;
/** Strumień generatora tabeli (kroki i piaskownica — przy 10 sesjach te same wiersze). */
export const STREAM_MAIN = 0;

/** Parametry wiersza, których nie ma w src/world (życzenie w raporcie). */
export const STUTTERS_PER_MIN = 0.05;
export const FRAME_SPREAD = 0.12;
export const SESSION_MEDIAN_MIN = 12;
export const SESSION_LOG_SD = 0.9;
export const BUILD_NEW_SHARE = 0.5;
export const RETURN_CHANCE = DEFAULT_SESSIONS.returnChanceIfNoArena;
/** Rozrzut kierunku patrzenia wokół północy (stopnie). */
export const YAW_SPREAD = 8;

/** Krok 5: suwak kodu klasy „mocny" (kody słaby = 0, średni = 1). */
export const CLASS_CODES = [0, 1, 2] as const;
export const STRONG_SLIDER = { min: 2, max: 10, step: 1 };
/** Krok 5: wersje buildu, które jako tekst sortują się w złej kolejności. */
export const BUILD_TEXT = { older: 'v1.9', newer: 'v1.10' };
export const BUILD_NAMES = ['v1.4', 'v1.5'];

/** Krok 6: przykład ilorazu godzin i przesunięcie strefy czasowej (godziny). */
export const HOUR_A = 10;
export const HOUR_B = 20;
export const TZ_SHIFT = 1;

/** Krok 7: nowy początek układu współrzędnych (w starym układzie, metry). */
export const ORIGIN_SHIFT: Vec3 = [-10, 0, 10];
/** Krok 8: obrót „zera" tarczy (stopnie), para godzin doby po dwóch stronach północy, para kątów do różnicy po kole. */
export const ROT = 20;
export const CLOCK_PAIR = [23, 1] as const;
export const GAP_PAIR = [350, 10] as const;
/** Krok 8: rozjazd zwykłej średniej i średniej strzałek (stopnie) — powyżej GAP_OPPOSITE „prawie odwrotnie”, powyżej GAP_OTHER „zupełnie inny kierunek”. */
export const GAP_OPPOSITE = 135;
export const GAP_OTHER = 45;

// ───────────────────────────── rodzaje, kolumny, działania ─────────────────────────────

export type KindId = 'ciagla' | 'zliczenie' | 'taknie' | 'kategoria' | 'porzadkowa' | 'czas' | 'pozycja' | 'kierunek';
export const KINDS: KindId[] = ['ciagla', 'zliczenie', 'taknie', 'kategoria', 'porzadkowa', 'czas', 'pozycja', 'kierunek'];
/** Krótka nazwa rodzaju (wiersz karty dozwolonych działań). */
export const KIND_NAME: Record<KindId, string> = {
  ciagla: 'ciągła',
  zliczenie: 'zliczenie',
  taknie: 'tak/nie',
  kategoria: 'kategoria',
  porzadkowa: 'porządkowa',
  czas: 'znacznik czasu',
  pozycja: 'pozycja 3D',
  kierunek: 'kierunek',
};

export type ColId =
  | 'czas_klatki_ms'
  | 'liczba_przyciec'
  | 'awaria'
  | 'powrot'
  | 'strefa_startu'
  | 'klasa_sprzetu'
  | 'build'
  | 'czas_startu'
  | 'pozycja_konca'
  | 'kierunek_patrzenia_deg';
export const COLUMNS: Array<{ id: ColId; kind: KindId }> = [
  { id: 'czas_klatki_ms', kind: 'ciagla' },
  { id: 'liczba_przyciec', kind: 'zliczenie' },
  { id: 'awaria', kind: 'taknie' },
  { id: 'powrot', kind: 'taknie' },
  { id: 'strefa_startu', kind: 'kategoria' },
  { id: 'klasa_sprzetu', kind: 'porzadkowa' },
  { id: 'build', kind: 'porzadkowa' },
  { id: 'czas_startu', kind: 'czas' },
  { id: 'pozycja_konca', kind: 'pozycja' },
  { id: 'kierunek_patrzenia_deg', kind: 'kierunek' },
];
export const kindOf = (c: ColId): KindId => COLUMNS.find((x) => x.id === c)!.kind;

/** Kolumny karty dozwolonych działań. */
export const OPS = ['równe?', 'kolejność', 'różnica', 'ile razy', 'średnia', 'najczęstsza'] as const;

export type Mark = 'tak' | 'nie' | 'uwaga';
export interface Rule {
  mark: Mark;
  /** Zapis w scenie (krótki). */
  short: string;
  /** Zapis w pełnej tabeli i ściądze. */
  full: string;
}
const Y: Rule = { mark: 'tak', short: '✓', full: '✓' };
const N: Rule = { mark: 'nie', short: '✗', full: '✗' };
const W = (full: string): Rule => ({ mark: 'uwaga', short: 'uwaga', full });

/** Karta dozwolonych działań: dla rodzaju — sześć ocen w kolejności OPS. */
export const RULES: Record<KindId, Rule[]> = {
  ciagla: [Y, Y, Y, Y, Y, W('uwaga: dopiero po koszykach (lekcja 0.4)')],
  zliczenie: [Y, Y, Y, Y, Y, Y],
  taknie: [Y, N, N, N, { mark: 'tak', short: '✓ odsetek', full: '✓ = odsetek' }, Y],
  kategoria: [Y, N, N, N, N, Y],
  porzadkowa: [Y, Y, N, N, W('uwaga: zakłada równe odstępy'), Y],
  czas: [Y, Y, { mark: 'tak', short: '✓', full: '✓ (= czas trwania)' }, N, W('uwaga: jako chwila na osi'), N],
  pozycja: [Y, N, { mark: 'tak', short: '✓', full: '✓ (przesunięcie, odległość)' }, N, W('uwaga: może wypaść poza strefy'), N],
  kierunek: [Y, N, { mark: 'tak', short: '✓', full: '✓ (różnica kątów na kole)' }, N, { mark: 'uwaga', short: '✓ strzałki', full: '✗ zwykła; ✓ przez strzałki' }, W('uwaga: dopiero po koszykach')],
};

/** Kolejność kroków; numery kroków w tekstach liczone z tej listy. */
export const STEP_ORDER = ['kartoteka', 'liczby', 'taknie', 'kategoria', 'porzadek', 'czas', 'pozycja', 'kierunek', 'karta'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
/** Rodzaje rozpatrzone w danym kroku. */
export const STEP_KINDS: Partial<Record<StepId, KindId[]>> = {
  liczby: ['ciagla', 'zliczenie'],
  taknie: ['taknie'],
  kategoria: ['kategoria'],
  porzadek: ['porzadkowa'],
  czas: ['czas'],
  pozycja: ['pozycja'],
  kierunek: ['kierunek'],
};
/** Rodzaje rozpatrzone do kroku `phase` włącznie. */
export function kindsDone(phase: string): KindId[] {
  const k = STEP_ORDER.indexOf(phase as StepId);
  if (k < 0) return [];
  return STEP_ORDER.slice(0, k + 1).flatMap((s) => STEP_KINDS[s] ?? []);
}

// ───────────────────────────── strefy i klasy ─────────────────────────────

export type Numbering = 'stacja' | 'alfabet' | 'wielkosc';
export const NUMBERINGS: Numbering[] = ['stacja', 'alfabet', 'wielkosc'];
export const ZONE_NAMES = ZONES.map((z) => z.name);

function codesFromOrder(order: number[]): number[] {
  const codes = new Array<number>(ZONES.length);
  order.forEach((z, k) => (codes[z] = k + 1));
  return codes;
}
/** ZONE_CODES[numeracja][indeks strefy w ZONES] = numer strefy 1…6. */
export const ZONE_CODES: Record<Numbering, number[]> = {
  stacja: ZONES.map((_, k) => k + 1),
  alfabet: codesFromOrder(ZONES.map((_, k) => k).sort((a, b) => ZONES[a].name.localeCompare(ZONES[b].name, 'pl'))),
  wielkosc: codesFromOrder(ZONES.map((_, k) => k).sort((a, b) => zoneVolume(ZONES[b]) - zoneVolume(ZONES[a]))),
};

export const CLASS_NAMES = HARDWARE.map((h) => h.name);

// ───────────────────────────── dane ─────────────────────────────

export interface Table {
  /** Czas klatki w dziesiątych częściach milisekundy. */
  frameT: number[];
  stutters: number[];
  crash: number[];
  ret: number[];
  /** Strefa startu: indeks w ZONES. */
  zone: number[];
  /** Klasa sprzętu 0 / 1 / 2. */
  hw: number[];
  /** Build: 0 = 1.4, 1 = 1.5. */
  build: number[];
  /** Start: minuty od północy UTC jednego dnia. */
  start: number[];
  /** Długość sesji w minutach. */
  minutes: number[];
  /** Pozycja końca [x, y, z] w dziesiątych częściach metra. */
  posT: Vec3[];
  /** Kierunek patrzenia, całe stopnie 0…359 (0 = północ, zgodnie z ruchem wskazówek). */
  yaw: number[];
}

const HOUR_CUM = cumulative(normalizeShares('rytm doby', HOURLY_RHYTHM));
const HW_CUM = cumulative(normalizeShares('klasy sprzętu', HARDWARE_SHARES));
export const mod360 = (a: number): number => ((a % 360) + 360) % 360;

/** n wierszy tabeli `sesje` z jednego strumienia generatora. Pierwsze wiersze nie zależą od n. */
export function drawTable(env: Env, n: number, stream: number = STREAM_MAIN): Table {
  const rng = env.rng(stream);
  const t: Table = { frameT: [], stutters: [], crash: [], ret: [], zone: [], hw: [], build: [], start: [], minutes: [], posT: [], yaw: [] };
  for (let i = 0; i < n; i++) {
    const spawn = SPAWN_POINTS[rng.int(0, SPAWN_POINTS.length - 1)];
    const z = ZONES.findIndex((q) => q.id === spawn.zone);
    const hw = pickCategory(rng.float(), HW_CUM) as 0 | 1 | 2;
    const minutes = Math.max(1, Math.round(SESSION_MEDIAN_MIN * Math.exp(SESSION_LOG_SD * rng.normal())));
    t.zone.push(z);
    t.hw.push(hw);
    t.minutes.push(minutes);
    t.frameT.push(Math.round(zoneFrameMs(ZONES[z].id, hw) * Math.exp(FRAME_SPREAD * rng.normal()) * 10));
    t.stutters.push(drawPoisson(STUTTERS_PER_MIN * minutes, rng));
    t.crash.push(rng.float() < CRASH_CHANCE[hw] ? 1 : 0);
    t.ret.push(rng.float() < RETURN_CHANCE ? 1 : 0);
    t.build.push(rng.float() < BUILD_NEW_SHARE ? 1 : 0);
    t.start.push(pickCategory(rng.float(), HOUR_CUM) * 60 + rng.int(0, 59));
    const { min, max } = zoneBounds(ZONES[rng.int(0, ZONES.length - 1)]);
    t.posT.push([Math.round((min[0] + (max[0] - min[0]) * rng.float()) * 10), 0, Math.round((min[2] + (max[2] - min[2]) * rng.float()) * 10)]);
    t.yaw.push(mod360(Math.round(rng.normal(0, YAW_SPREAD))));
  }
  return t;
}

// ───────────────────────────── obliczenia ─────────────────────────────

export const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
export const avg = (xs: readonly number[]): number => (xs.length > 0 ? total(xs) / xs.length : NaN);
export const countOf = (xs: readonly number[], v: number): number => xs.filter((x) => x === v).length;

/** Wartości najczęstsze (wszystkie przy remisie) i ich liczność. */
export function modes(xs: readonly number[]): { values: number[]; count: number } {
  const m = new Map<number, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  const count = Math.max(0, ...m.values());
  return { values: [...m.keys()].filter((k) => m.get(k) === count).sort((a, b) => a - b), count };
}

/** Numery stref sesji w danej numeracji. */
export const zoneCodes = (t: Pick<Table, 'zone'>, nb: Numbering): number[] => t.zone.map((z) => ZONE_CODES[nb][z]);

/** Strefy (indeksy w ZONES), których numer leży najbliżej średniej numerów; dwie przy remisie. */
export function nearestZones(meanCode: number, nb: Numbering): number[] {
  const dist = ZONE_CODES[nb].map((c) => Math.abs(c - meanCode));
  const best = Math.min(...dist);
  return ZONE_CODES[nb]
    .map((c, z) => ({ c, z }))
    .filter(({ z }) => Math.abs(dist[z] - best) < 1e-9)
    .sort((a, b) => a.c - b.c)
    .map(({ z }) => z);
}

/** Kody klas przy danym kodzie klasy „mocny". */
export const classCodes = (strong: number): number[] => [CLASS_CODES[0], CLASS_CODES[1], strong];

/** Klasa (albo dwie sąsiednie) w środku szeregu od najsłabszej do najmocniejszej. */
export function middleClasses(hw: readonly number[]): number[] {
  const s = [...hw].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return [];
  if (n % 2 === 1) return [s[(n - 1) / 2]];
  return s[n / 2 - 1] === s[n / 2] ? [s[n / 2]] : [s[n / 2 - 1], s[n / 2]];
}

/** Wartość środkowa liczb (dla parzystej liczby — połowa drogi między dwiema środkowymi). */
export function middleValue(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return NaN;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/**
 * Średnia strzałek: dodaj strzałki o długości 1 i odczytaj kierunek wypadkowej (w stopniach 0…359,
 * 0 = północ). `length` — długość wypadkowej podzielona przez liczbę strzałek (0…1); przy ~0 strzałki
 * się znoszą i kierunku średniego nie ma (deg = null). Zgodne ze scipy.stats.circmean(…, high=360, low=0).
 */
export function arrowMean(deg: readonly number[]): { deg: number | null; length: number } {
  let s = 0;
  let c = 0;
  for (const a of deg) {
    s += Math.sin((a * Math.PI) / 180);
    c += Math.cos((a * Math.PI) / 180);
  }
  const length = deg.length > 0 ? Math.hypot(s, c) / deg.length : 0;
  if (length < 1e-9) return { deg: null, length: 0 };
  return { deg: mod360((Math.atan2(s, c) * 180) / Math.PI), length };
}

/** Odległość dwóch kierunków na kole (0…180°). */
export function angleGap(a: number, b: number): number {
  const d = mod360(a - b);
  return Math.min(d, 360 - d);
}

/** Kąty zapisane względem „zera" obróconego o r stopni. */
export const rotate = (deg: readonly number[], r: number): number[] => deg.map((a) => mod360(a + r));

/** Średnia pozycja w dziesiątych częściach metra (suma / liczba). */
export function meanPosT(pos: readonly Vec3[]): Vec3 {
  return [0, 1, 2].map((k) => avg(pos.map((p) => p[k]))) as Vec3;
}

/** Zegar „hh:mm" z minut od północy (powyżej doby — z dopiskiem). */
export function fmtClock(minutes: number): string {
  const m = Math.round(minutes);
  const day = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}${day > 0 ? ' następnego dnia' : ''}`;
}
