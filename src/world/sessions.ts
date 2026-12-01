/**
 * Lekcja 2.4 — sesje z klasą sprzętu i awarią, lejek Galeria → Warsztat → zadanie,
 * oraz cechy „odwiedził Arenę" i „wrócił następnego dnia".
 *
 * Co od czego zależy (prawda):
 *   - szansa awarii zależy TYLKO od klasy sprzętu,
 *   - lejek: do Warsztatu docierają tylko sesje z Galerii, zadanie kończą tylko sesje z Warsztatu,
 *   - powrót następnego dnia zależy od Areny tylko wtedy, gdy obie szanse powrotu są różne
 *     (domyślnie są równe: Arena nie ma na powrót żadnego wpływu),
 *   - sprzęt, lejek i para Arena/powrót są od siebie niezależne.
 */
import type { Rng } from '../stats/rng';
import { DEFAULT_SESSIONS, type PerHardware, type SessionsConfig } from './defaults';
import { checkChance, checkCount, countOnes, drawCategories, drawFlags, normalizeShares } from './util';

/** Udziały dla świata dwóch klas: podany udział sprzętu słabego, reszta mocny, średniego brak. */
export function twoClassShares(weakShare: number): PerHardware {
  checkChance('udział słabego sprzętu', weakShare);
  return [weakShare, 0, 1 - weakShare];
}

function resolveSessions(config: Partial<SessionsConfig>): SessionsConfig {
  const cfg = { ...DEFAULT_SESSIONS, ...config };
  checkCount('liczba sesji', cfg.sessions);
  if (cfg.mode !== 'random' && cfg.mode !== 'exact') throw new Error(`Stacja: nieznany tryb losowania ${String(cfg.mode)}`);
  cfg.hardwareShares = normalizeShares('udziały sprzętu', cfg.hardwareShares) as PerHardware;
  cfg.crashChance.forEach((p) => checkChance('szansa awarii', p));
  checkChance('szansa wejścia do Galerii', cfg.galleryChance);
  checkChance('szansa dotarcia do Warsztatu', cfg.workshopChanceGivenGallery);
  checkChance('szansa ukończenia zadania', cfg.taskChanceGivenWorkshop);
  checkChance('szansa odwiedzenia Areny', cfg.arenaChance);
  checkChance('szansa powrotu po Arenie', cfg.returnChanceIfArena);
  checkChance('szansa powrotu bez Areny', cfg.returnChanceIfNoArena);
  return cfg;
}

/** Tabela sesji: jedna pozycja w każdej tablicy = jedna sesja. Wartości tak/nie zapisane jako 1/0. */
export interface SessionTable {
  /** Liczba sesji. */
  n: number;
  /** Ustawienia, z których powstały dane (po uzupełnieniu domyślnymi; udziały znormowane). */
  config: SessionsConfig;
  /** Klasa sprzętu: 0 = słaby, 1 = średni, 2 = mocny. */
  hardware: Uint8Array;
  /** Czy w sesji była awaria. */
  crash: Uint8Array;
  /** Czy sesja weszła do Galerii. */
  gallery: Uint8Array;
  /** Czy sesja dotarła do Warsztatu (tylko spośród tych z Galerii). */
  workshop: Uint8Array;
  /** Czy sesja ukończyła zadanie (tylko spośród tych z Warsztatu). */
  task: Uint8Array;
  /** Czy sesja odwiedziła Arenę. */
  arena: Uint8Array;
  /** Czy użytkownik wrócił następnego dnia. */
  returned: Uint8Array;
}

/**
 * Generuje tabelę sesji. Sprzęt z awariami, lejek oraz para Arena/powrót korzystają z osobnych
 * strumieni losowości — zmiana suwaka awarii nie przestawia lejka ani powrotów.
 */
export function generateSessions(config: Partial<SessionsConfig>, rng: Rng): SessionTable {
  const cfg = resolveSessions(config);
  const n = cfg.sessions;
  const { mode } = cfg;
  const rHardware = rng.fork(1);
  const rCrash = rng.fork(2);
  const rGallery = rng.fork(3);
  const rWorkshop = rng.fork(4);
  const rTask = rng.fork(5);
  const rArena = rng.fork(6);
  const rReturn = rng.fork(7);

  const everyone = new Uint8Array(n); // jedna grupa „wszyscy" (numer 0)
  const hardware = drawCategories(mode, n, cfg.hardwareShares, rHardware);
  const crash = drawFlags(mode, hardware, cfg.crashChance, rCrash);
  const gallery = drawFlags(mode, everyone, [cfg.galleryChance], rGallery);
  // grupa 0 = nie był w Galerii (szansa 0), grupa 1 = był
  const workshop = drawFlags(mode, gallery, [0, cfg.workshopChanceGivenGallery], rWorkshop);
  const task = drawFlags(mode, workshop, [0, cfg.taskChanceGivenWorkshop], rTask);
  const arena = drawFlags(mode, everyone, [cfg.arenaChance], rArena);
  const returned = drawFlags(mode, arena, [cfg.returnChanceIfNoArena, cfg.returnChanceIfArena], rReturn);

  return { n, config: cfg, hardware, crash, gallery, workshop, task, arena, returned };
}

/** Prawda o sesjach: liczby wynikające wprost z ustawień, bez losowania. */
export interface SessionsTruth {
  /** Udziały klas sprzętu (sumują się do 1). */
  hardwareShares: PerHardware;
  /** Szansa awarii pod warunkiem klasy. */
  crashChance: PerHardware;
  /** Szansa (awaria i dana klasa) = udział klasy × szansa awarii w klasie. */
  crashAndHardware: PerHardware;
  /** Szansa awarii w całym świecie = suma powyższych. */
  crashOverall: number;
  /** Szansa klasy pod warunkiem awarii = (awaria i klasa) / awaria ogółem. */
  hardwareGivenCrash: PerHardware;
  /** Lejek: szansa dojścia do kolejnych etapów licząc od wszystkich sesji [Galeria, Warsztat, zadanie]. */
  funnel: [number, number, number];
  /** Szansa odwiedzenia Areny. */
  arena: number;
  /** Szansa powrotu następnego dnia w całym świecie. */
  returned: number;
  /** Szansa powrotu pod warunkiem Areny. */
  returnedGivenArena: number;
  /** Szansa powrotu pod warunkiem braku Areny. */
  returnedGivenNoArena: number;
  /** Szansa Areny pod warunkiem powrotu — „odwrócony" warunek z zadania o myleniu kierunku. */
  arenaGivenReturned: number;
}

export function sessionsTruth(config: Partial<SessionsConfig> = {}): SessionsTruth {
  const cfg = resolveSessions(config);
  const shares = cfg.hardwareShares;
  const crashAndHardware = shares.map((s, k) => s * cfg.crashChance[k]) as PerHardware;
  const crashOverall = crashAndHardware[0] + crashAndHardware[1] + crashAndHardware[2];
  const gallery = cfg.galleryChance;
  const workshop = gallery * cfg.workshopChanceGivenGallery;
  const task = workshop * cfg.taskChanceGivenWorkshop;
  const arenaAndReturned = cfg.arenaChance * cfg.returnChanceIfArena;
  const returned = arenaAndReturned + (1 - cfg.arenaChance) * cfg.returnChanceIfNoArena;
  return {
    hardwareShares: [shares[0], shares[1], shares[2]],
    crashChance: [cfg.crashChance[0], cfg.crashChance[1], cfg.crashChance[2]],
    crashAndHardware,
    crashOverall,
    hardwareGivenCrash: crashAndHardware.map((x) => (crashOverall > 0 ? x / crashOverall : NaN)) as PerHardware,
    funnel: [gallery, workshop, task],
    arena: cfg.arenaChance,
    returned,
    returnedGivenArena: cfg.returnChanceIfArena,
    returnedGivenNoArena: cfg.returnChanceIfNoArena,
    arenaGivenReturned: returned > 0 ? arenaAndReturned / returned : NaN,
  };
}

/** Zliczenia z tabeli sesji — to, co „widać z próby". Każda liczba to liczba sesji. */
export interface SessionCounts {
  sessions: number;
  /** Sesje w każdej klasie sprzętu. */
  byHardware: PerHardware;
  /** Sesje z awarią w każdej klasie sprzętu. */
  crashByHardware: PerHardware;
  /** Wszystkie sesje z awarią. */
  crashes: number;
  /** Lejek: [weszły do Galerii, dotarły do Warsztatu, ukończyły zadanie]. */
  funnel: [number, number, number];
  arena: number;
  returned: number;
  /** Sesje, które odwiedziły Arenę i wróciły. */
  arenaAndReturned: number;
}

export function countSessions(table: SessionTable): SessionCounts {
  const byHardware: PerHardware = [0, 0, 0];
  const crashByHardware: PerHardware = [0, 0, 0];
  let arenaAndReturned = 0;
  for (let i = 0; i < table.n; i++) {
    const h = table.hardware[i];
    byHardware[h]++;
    crashByHardware[h] += table.crash[i];
    arenaAndReturned += table.arena[i] & table.returned[i];
  }
  return {
    sessions: table.n,
    byHardware,
    crashByHardware,
    crashes: crashByHardware[0] + crashByHardware[1] + crashByHardware[2],
    funnel: [countOnes(table.gallery), countOnes(table.workshop), countOnes(table.task)],
    arena: countOnes(table.arena),
    returned: countOnes(table.returned),
    arenaAndReturned,
  };
}
