/**
 * Lekcja 2.4 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Świat lekcji to tabela 1000 sesji ze src/world (tryb dokładny: liczby jak w rachunku na papierze,
 * losowe jest tylko to, KTÓRE sesje mają daną cechę). Wszystkie liczby kroków (100 słabych, 27 awarii
 * na słabym sprzęcie, lejek 600 / 300 / 120…) liczymy z tej tabeli — żadna nie jest tu wpisana.
 * Liczby zadań 3 i 5 oraz granice tolerancji to stałe modelu poniżej.
 */
import type { Env } from '../../engine/types';
import { Rng } from '../../stats/rng';
import {
  CRASH_CHANCE,
  DEFAULT_SESSIONS,
  HW_STRONG,
  HW_WEAK,
  generateSessions,
  twoClassShares,
  type SessionsConfig,
} from '../../world';

// ───────────────────────────── świat ─────────────────────────────

/** Strumień generatora dla tabeli sesji (kroki i piaskownica losują ten sam świat). */
export const STREAM_WORLD = 0;

/** Tabela sesji — tylko kolumny potrzebne lekcji. 1 = tak, 0 = nie; sprzęt: 0 = słaby, 2 = mocny. */
export interface World {
  hardware: Uint8Array;
  crash: Uint8Array;
  gallery: Uint8Array;
  workshop: Uint8Array;
  task: Uint8Array;
  arena: Uint8Array;
  returned: Uint8Array;
}

/** Ustawienia świata: domyślne ze src/world, nadpisane podanymi (np. suwakami piaskownicy). */
export function worldConfig(over: Partial<SessionsConfig> = {}): SessionsConfig {
  return { ...DEFAULT_SESSIONS, ...over };
}

/** Losuje tabelę sesji z podanego generatora. */
export function drawWorldFrom(rng: Rng, over: Partial<SessionsConfig> = {}): World {
  const t = generateSessions(worldConfig(over), rng);
  return { hardware: t.hardware, crash: t.crash, gallery: t.gallery, workshop: t.workshop, task: t.task, arena: t.arena, returned: t.returned };
}

/** Tabela sesji przebiegu (ziarno z env). */
export function drawWorld(env: Env, over: Partial<SessionsConfig> = {}): World {
  return drawWorldFrom(env.rng(STREAM_WORLD), over);
}

/** Ustawienia świata dwóch klas: udział słabego sprzętu i szanse awarii w obu grupach. */
export function twoClassConfig(weakShare: number, crashWeak: number, crashStrong: number): Partial<SessionsConfig> {
  return { hardwareShares: twoClassShares(weakShare), crashChance: [crashWeak, CRASH_CHANCE[1], crashStrong] };
}

/** Zliczenia z tabeli sesji. Każda liczba to liczba sesji. */
export interface Counts {
  n: number;
  weak: number;
  strong: number;
  crashWeak: number;
  crashStrong: number;
  crash: number;
  gallery: number;
  workshop: number;
  task: number;
  arena: number;
  returned: number;
  arenaReturned: number;
}

export function countsOf(w: World): Counts {
  const c: Counts = { n: w.hardware.length, weak: 0, strong: 0, crashWeak: 0, crashStrong: 0, crash: 0, gallery: 0, workshop: 0, task: 0, arena: 0, returned: 0, arenaReturned: 0 };
  for (let i = 0; i < c.n; i++) {
    const weak = w.hardware[i] === HW_WEAK;
    if (weak) c.weak++;
    else if (w.hardware[i] === HW_STRONG) c.strong++;
    if (w.crash[i]) {
      c.crash++;
      if (weak) c.crashWeak++;
      else c.crashStrong++;
    }
    c.gallery += w.gallery[i];
    c.workshop += w.workshop[i];
    c.task += w.task[i];
    c.arena += w.arena[i];
    c.returned += w.returned[i];
    c.arenaReturned += w.arena[i] & w.returned[i];
  }
  return c;
}

/**
 * Zliczenia świata domyślnego. W trybie dokładnym nie zależą od ziarna (losowe jest tylko to, które
 * sesje mają cechę), więc teksty stałe — treści predykcji, podpowiedzi, zadań — mogą je cytować.
 * Test lekcji sprawdza, że przy każdym ziarnie wychodzą te same liczby.
 */
export const BASE: Counts = countsOf(drawWorldFrom(new Rng(0, STREAM_WORLD)));

/** Iloraz; dla pustego mianownika NaN (nie ma świata, do którego można zawęzić). */
export function ratio(part: number, whole: number): number {
  return whole > 0 ? part / whole : NaN;
}

// ───────────────────────────── zadanie 2: niezależność ─────────────────────────────

/** Suwak udziału słabego sprzętu (piaskownica i zadanie 2): co 10 punktów, więc liczby sesji są pełnymi setkami. */
export const SHARE_SLIDER = { min: 0.1, max: 0.9, step: 0.1 };
/** Suwaki szans awarii: co 1 punkt procentowy. */
export const CHANCE_STEP = 0.01;
/** Zadanie 2: górna granica suwaka szansy awarii na mocnym sprzęcie. */
export const Z2_STRONG_MAX = 0.5;

/** Czy awaria i sprzęt są niezależne w danych: ten sam ułamek awarii w obu grupach (porównanie na liczbach całkowitych). */
export function independentCounts(c: Pick<Counts, 'weak' | 'strong' | 'crashWeak' | 'crashStrong'>): boolean {
  return c.crashWeak * c.strong === c.crashStrong * c.weak;
}

// ───────────────────────────── zadanie 3: 80% awarii na mocnym, słaby 3 razy gorszy ─────────────────────────────

/** Cel zadania 3 w procentach i jego tolerancja (z kroku suwaków: 1 punkt procentowy). */
export const Z3 = {
  /** Udział awarii na mocnym sprzęcie: cel i dopuszczalny zakres (procenty, brzegi wliczone). */
  sharePct: 80,
  shareLoPct: 79,
  shareHiPct: 81,
  /** Ile razy częściej psuje się słaby sprzęt: cel i zakres w dziesiątych (brzegi wliczone). */
  ratio: 3,
  ratioLoTenths: 29,
  ratioHiTenths: 31,
  /** Suwak udziału słabego sprzętu (procenty). */
  weakMinPct: 1,
  weakMaxPct: 30,
  /** Suwak szansy awarii na mocnym sprzęcie (procenty). */
  strongMaxPct: 50,
  /** Rozwiązanie podawane w trzeciej podpowiedzi (procenty). */
  solution: { weakPct: 8, crashWeakPct: 15, crashStrongPct: 5 },
};

export interface Z3Check {
  /** Udział awarii na mocnym sprzęcie (NaN, gdy awarii nie ma). */
  share: number;
  /** Ile razy szansa awarii na słabym jest większa niż na mocnym (NaN, gdy na mocnym jest 0). */
  times: number;
  shareOk: boolean;
  ratioOk: boolean;
  /** Czy w świecie jest jakakolwiek awaria. */
  anyCrash: boolean;
}

/**
 * Sprawdzenie zadania 3 wprost z ustawionych szans (bez zaokrąglania do całych sesji).
 * Argumenty to liczby całkowite w procentach — porównania robimy na liczbach całkowitych:
 *   część awarii na mocnym =(100 − słaby) × mocny / ((100 − słaby) × mocny + słaby × awaria na słabym).
 */
export function z3Check(weakPct: number, crashWeakPct: number, crashStrongPct: number): Z3Check {
  const strongArea = (100 - weakPct) * crashStrongPct;
  const weakArea = weakPct * crashWeakPct;
  const all = strongArea + weakArea;
  const anyCrash = all > 0;
  const shareOk = anyCrash && strongArea * 100 >= Z3.shareLoPct * all && strongArea * 100 <= Z3.shareHiPct * all;
  const ratioOk = crashStrongPct > 0 && crashWeakPct * 10 >= Z3.ratioLoTenths * crashStrongPct && crashWeakPct * 10 <= Z3.ratioHiTenths * crashStrongPct;
  return { share: anyCrash ? strongArea / all : NaN, times: crashStrongPct > 0 ? crashWeakPct / crashStrongPct : NaN, shareOk, ratioOk, anyCrash };
}

/** Wszystkie ustawienia suwaków zadania 3, które spełniają oba warunki: [słaby %, awaria na słabym %, awaria na mocnym %]. */
export function z3Solutions(): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let w = Z3.weakMinPct; w <= Z3.weakMaxPct; w++) {
    for (let a = 0; a <= 100; a++) {
      for (let b = 0; b <= Z3.strongMaxPct; b++) {
        const c = z3Check(w, a, b);
        if (c.shareOk && c.ratioOk) out.push([w, a, b]);
      }
    }
  }
  return out;
}

/** Udział słabego sprzętu, przy którym stosunek dokładnie 3 daje dokładnie 80% awarii na mocnym: 1 / 13. */
export function z3ExactWeakShare(): number {
  const s = Z3.sharePct / 100;
  // (1 − w) / ((1 − w) + 3w) = s  →  1 − w = s × (1 + 2w)  →  w = (1 − s) / (1 + 2s)
  return (1 - s) / (1 + (Z3.ratio - 1) * s);
}

// ───────────────────────────── zadanie 5: lejek po przebudowie ─────────────────────────────

/** Zadanie 5: szanse warunkowe lejka (dane zadania). */
export const Z5 = { gallery: 0.8, workshopGivenGallery: 0.45, taskGivenWorkshop: 0.5 };
/** Zadanie 5: na ilu sesjach pokazujemy rachunek „na klockach”. */
export const Z5_SESSIONS = 1000;
