/**
 * ZDARZENIA W PRZESTRZENI STACJI i próbki pozycji wielu sesji
 * (plan: 3.6, 5.8, 5.19, 8.H, 12.1–12.4, 12.7; studium przypadku 3).
 *
 * Każdy generator zwraca dane RAZEM z prawdą (parametry i liczby oczekiwane), żeby lekcja mogła
 * pokazać „prawdę" obok obrazu z próby. Pozycje to [x, y, z] w metrach, czasy w sekundach.
 *
 * SPIS FUNKCJI
 *   Rodzaje zdarzeń
 *     EVENT_KINDS, EVENT_KIND_NAMES — interakcja, teleport, błąd, przycięcie.
 *     regionVolume(region)          — objętość obszaru (lista stref albo cała Stacja).
 *     randomPointInRegion(region, rng) — punkt jednostajnie w obszarze.
 *   Procesy punktowe (do zadania „który rozkład punktów jest naprawdę losowy", 3.6, 8.H)
 *     homogeneousPoissonEvents(config, rng) — jednorodny proces Poissona: zdarzenia całkiem losowo w objętości.
 *     zonePoissonEvents(config, rng)  — niejednorodny: każda strefa ma własną intensywność.
 *     fieldPoissonEvents(config, rng) — niejednorodny: intensywność z pola skalarnego (metoda przerzedzania).
 *     clusteredEvents(config, rng)    — skupiskowy: każde zdarzenie-rodzic rodzi zdarzenia w pobliżu.
 *     regularEvents(config, rng)      — regularny: zdarzenia odpychają się (żadne dwa bliżej niż próg).
 *     pointPatternTrio(config, rng)   — trzy wzory o tej samej liczbie punktów: losowy, skupiskowy, regularny.
 *   Zdarzenia zależne od ekspozycji (12.7)
 *     DEFAULT_EXPOSURE                — domyślne sesje, udziały czasu i tempa zdarzeń.
 *     tunnelScenario(variant, k)      — „Tunel naprawdę bardziej awaryjny" kontra „po prostu więcej ruchu".
 *     exposureEvents(config, rng)     — liczba zdarzeń w strefie rośnie z czasem spędzonym w strefie.
 *   Próbki pozycji wielu sesji (pseudoreplikacja, 5.8, 12.1, 12.2)
 *     DEFAULT_MULTI_SESSION           — domyślne ustawienia.
 *     iccTruth(userIcc, sessionIcc)   — korelacja wewnątrzgrupowa w sesji i w użytkowniku (wzór dokładny).
 *     designEffectTruth(...)          — efekt schematu i efektywna liczba obserwacji.
 *     generateMultiSessionPositions(config, rng) — N sesji × M próbek z numerem sesji i użytkownika.
 *     generateBeforeAfterPositions(config, rng)  — para zbiorów „przed/po" z prawdziwym przesunięciem ruchu albo bez.
 *
 * Konwencje:
 *   - Intensywność procesu przestrzennego = oczekiwana liczba zdarzeń na 1 m³ w CAŁYM oknie czasu
 *     (nie na sekundę). Czas zdarzenia jest jednostajny w oknie 0…duration.
 *   - Zdarzenia losowane są w objętości stref (także pod sufitem). Pozycje próbek awatarów — na wysokości głowy.
 */
import type { Rng } from '../stats/rng';
import type { Vec3, ZoneId } from './defaults';
import {
  ZONE_IDS,
  boxVolume,
  fieldIntegralInZone,
  randomPointInBox,
  shrinkBox,
  vecDistance,
  zoneBox,
  zoneIndexAt,
  zoneIndexOf,
  type Box3,
  type ScalarField,
} from './space';
import { chainTruth } from './trajectories';

// ───────────────────────────── rodzaje zdarzeń, obszary ─────────────────────────────

export type EventKind = 'interakcja' | 'teleport' | 'blad' | 'przyciecie';
export const EVENT_KINDS: EventKind[] = ['interakcja', 'teleport', 'blad', 'przyciecie'];
export const EVENT_KIND_NAMES: Record<EventKind, string> = {
  interakcja: 'interakcja',
  teleport: 'teleport',
  blad: 'błąd',
  przyciecie: 'przycięcie',
};

/** Zdarzenie punktowe: gdzie, kiedy, w jakiej strefie, jakie. */
export interface PointEvent {
  pos: Vec3;
  /** Chwila zdarzenia (s) — w oknie procesu albo od początku sesji (exposureEvents). */
  t: number;
  zone: ZoneId;
  kind: EventKind;
  /** Numer sesji (−1, gdy zdarzenie nie należy do żadnej sesji). */
  session: number;
  /** Proces skupiskowy: numer zdarzenia-rodzica na tej samej liście (−1 = brak rodzica). */
  parent: number;
}

/** Obszar: lista stref albo cała Stacja. */
export type Region = ZoneId[] | 'station';

function regionZones(region: Region): ZoneId[] {
  const zones = region === 'station' ? ZONE_IDS : region;
  if (zones.length === 0) throw new Error('Zdarzenia: obszar musi zawierać co najmniej jedną strefę');
  for (const z of zones) zoneIndexOf(z);
  return [...zones];
}

/** Objętość obszaru = suma objętości jego stref (m³). */
export function regionVolume(region: Region): number {
  return regionZones(region).reduce((acc, z) => acc + boxVolume(zoneBox(z)), 0);
}

/** Pomocnik losowania w obszarze: pudełka stref i sumy narastające ich objętości. */
interface RegionSampler {
  zones: ZoneId[];
  boxes: Box3[];
  cumulative: number[];
  volume: number;
}

function makeRegionSampler(region: Region): RegionSampler {
  const zones = regionZones(region);
  const boxes = zones.map((z) => zoneBox(z));
  const volumes = boxes.map(boxVolume);
  const volume = volumes.reduce((a, b) => a + b, 0);
  const cumulative: number[] = [];
  let acc = 0;
  for (const v of volumes) cumulative.push((acc += v / volume));
  cumulative[cumulative.length - 1] = 1;
  return { zones, boxes, cumulative, volume };
}

/** Punkt jednostajnie w obszarze: strefa z szansą proporcjonalną do objętości, potem punkt w niej. */
function drawInRegion(s: RegionSampler, rng: Rng): { pos: Vec3; zone: ZoneId } {
  const u = rng.float();
  let k = 0;
  while (k < s.cumulative.length - 1 && u >= s.cumulative[k]) k++;
  return { pos: randomPointInBox(s.boxes[k], rng), zone: s.zones[k] };
}

/** Punkt jednostajnie w obszarze (lista stref albo cała Stacja). */
export function randomPointInRegion(region: Region, rng: Rng): Vec3 {
  return drawInRegion(makeRegionSampler(region), rng).pos;
}

/** Strefa punktu, jeśli należy do obszaru (inaczej null). */
function zoneInRegion(p: Vec3, s: RegionSampler): ZoneId | null {
  const k = zoneIndexAt(p);
  if (k < 0) return null;
  const id = ZONE_IDS[k];
  return s.zones.includes(id) ? id : null;
}

// ───────────────────────────── prywatne losowania ─────────────────────────────
// (Te rozkłady pojawią się też w src/stats — tu są małe prywatne kopie, żeby moduł nie zależał
//  od plików pisanych równolegle.)

/**
 * Liczba z rozkładu Poissona o średniej `mean` (metoda Knutha): mnożymy losowe ułamki, aż iloczyn
 * spadnie poniżej e^(−średnia); wynik = liczba mnożeń − 1. Dużą średnią rozbijamy na kawałki
 * po najwyżej 30 — suma niezależnych liczb Poissona jest liczbą Poissona o sumie średnich.
 */
function poissonCount(mean: number, rng: Rng): number {
  if (!(mean >= 0) || !Number.isFinite(mean)) throw new Error(`Zdarzenia: średnia liczby zdarzeń musi być nieujemna, dostałem ${mean}`);
  let total = 0;
  let left = mean;
  while (left > 0) {
    const chunk = Math.min(left, 30);
    left -= chunk;
    const limit = Math.exp(-chunk);
    let product = rng.float();
    let k = 0;
    while (product > limit) {
      k++;
      product *= rng.float();
    }
    total += k;
  }
  return total;
}

/**
 * Liczba z rozkładu gamma o kształcie `shape` (skala 1), metoda Marsaglii–Tsanga.
 * Dla kształtu < 1: gamma(kształt + 1) × u^(1 / kształt). Kształt 0 daje 0.
 */
function gammaDraw(shape: number, rng: Rng): number {
  if (shape <= 0) return 0;
  if (shape < 1) return gammaDraw(shape + 1, rng) * Math.pow(1 - rng.float(), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const z = rng.normal();
    const v = Math.pow(1 + c * z, 3);
    if (v <= 0) continue;
    const u = 1 - rng.float();
    if (Math.log(u) < 0.5 * z * z + d - d * v + d * Math.log(v)) return d * v;
  }
}

/** Jedna kategoria wylosowana według udziałów (udziały sumują się do 1). */
function pickShare(shares: readonly number[], u: number): number {
  let acc = 0;
  let last = 0;
  for (let k = 0; k < shares.length; k++) {
    if (shares[k] > 0) last = k;
    acc += shares[k];
    if (u < acc) return k;
  }
  return last;
}

/**
 * Udziały losowane wokół `mean` z korelacją `icc` (rozkład Dirichleta o koncentracji 1 / icc − 1):
 *   icc = 0 → dokładnie `mean`; icc = 1 → cała masa w jednej kategorii (wybranej według `mean`);
 *   pomiędzy: średnio `mean`, a rozrzut udziału kategorii = mean × (1 − mean) × icc.
 */
function sharesAround(mean: readonly number[], icc: number, rng: Rng): number[] {
  if (icc <= 0) return [...mean];
  if (icc >= 1) {
    const out = new Array<number>(mean.length).fill(0);
    out[pickShare(mean, rng.float())] = 1;
    return out;
  }
  const concentration = 1 / icc - 1;
  const g = mean.map((m) => gammaDraw(concentration * m, rng));
  const sum = g.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) {
    const out = new Array<number>(mean.length).fill(0);
    out[pickShare(mean, rng.float())] = 1;
    return out;
  }
  return g.map((x) => x / sum);
}

function sharesArray(shares: Record<ZoneId, number>, name: string): number[] {
  const arr = ZONE_IDS.map((id) => shares[id] ?? 0);
  let sum = 0;
  for (const s of arr) {
    if (!(s >= 0) || !Number.isFinite(s)) throw new Error(`Zdarzenia: ${name} — udział musi być nieujemny, dostałem ${s}`);
    sum += s;
  }
  if (!(sum > 0)) throw new Error(`Zdarzenia: ${name} — przynajmniej jeden udział musi być dodatni`);
  return arr.map((s) => s / sum);
}

function toRecord(arr: readonly number[]): Record<ZoneId, number> {
  const out = {} as Record<ZoneId, number>;
  ZONE_IDS.forEach((id, k) => (out[id] = arr[k]));
  return out;
}

function zeroRecord(): Record<ZoneId, number> {
  return toRecord(ZONE_IDS.map(() => 0));
}

function checkNonNegative(name: string, x: number): void {
  if (!(x >= 0) || !Number.isFinite(x)) throw new Error(`Zdarzenia: ${name} musi być liczbą nieujemną, dostałem ${x}`);
}

function checkCount(name: string, n: number): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Zdarzenia: ${name} musi być nieujemną liczbą całkowitą, dostałem ${n}`);
}

function countByZone(events: readonly PointEvent[]): Record<ZoneId, number> {
  const out = zeroRecord();
  for (const e of events) out[e.zone]++;
  return out;
}

// ───────────────────────────── procesy punktowe ─────────────────────────────

/** Wynik procesu punktowego. */
export interface EventPattern<Truth> {
  events: PointEvent[];
  /** Strefy obszaru. */
  region: ZoneId[];
  /** Objętość obszaru (m³). */
  volume: number;
  /** Długość okna czasu (s). */
  duration: number;
  /** Liczba zdarzeń w każdej strefie (to, co widać). */
  countsByZone: Record<ZoneId, number>;
  truth: Truth;
}

export interface HomogeneousConfig {
  /** Oczekiwana liczba zdarzeń na 1 m³ w całym oknie czasu. */
  intensity: number;
  /** Okno czasu (s). */
  duration: number;
  region: Region;
  kind: EventKind;
  /** Gdy podane: dokładnie tyle zdarzeń (proces „warunkowy" — wtedy liczba nie jest losowa). */
  fixedCount: number | null;
}

export const DEFAULT_HOMOGENEOUS: HomogeneousConfig = {
  intensity: 0.1, // w całej Stacji (1228 m³) średnio 122,8 zdarzenia
  duration: 3600,
  region: 'station',
  kind: 'interakcja',
  fixedCount: null,
};

export interface HomogeneousTruth {
  intensity: number;
  /** Oczekiwana liczba zdarzeń = intensywność × objętość (przy fixedCount — sama ta liczba). */
  expectedCount: number;
  /** Oczekiwana liczba w każdej strefie = intensywność × objętość strefy. */
  expectedByZone: Record<ZoneId, number>;
}

/**
 * Jednorodny proces Poissona (całkowita losowość przestrzenna, CSR):
 *   1. liczba zdarzeń = losowa liczba Poissona o średniej intensywność × objętość,
 *   2. każde zdarzenie w niezależnym, jednostajnie losowym punkcie obszaru i chwili okna.
 * Skupiska i dziury pojawiają się same — to jest wygląd „prawdziwego przypadku".
 */
export function homogeneousPoissonEvents(config: Partial<HomogeneousConfig>, rng: Rng): EventPattern<HomogeneousTruth> {
  const cfg = { ...DEFAULT_HOMOGENEOUS, ...config };
  checkNonNegative('intensywność', cfg.intensity);
  checkNonNegative('okno czasu', cfg.duration);
  const s = makeRegionSampler(cfg.region);
  const expected = cfg.intensity * s.volume;
  let n: number;
  if (cfg.fixedCount !== null) {
    checkCount('liczba zdarzeń', cfg.fixedCount);
    n = cfg.fixedCount;
  } else {
    n = poissonCount(expected, rng);
  }
  const events: PointEvent[] = [];
  for (let i = 0; i < n; i++) {
    const { pos, zone } = drawInRegion(s, rng);
    events.push({ pos, t: rng.float() * cfg.duration, zone, kind: cfg.kind, session: -1, parent: -1 });
  }
  const expectedByZone = zeroRecord();
  const perVolume = cfg.fixedCount !== null ? cfg.fixedCount / s.volume : cfg.intensity;
  for (let k = 0; k < s.zones.length; k++) expectedByZone[s.zones[k]] = perVolume * boxVolume(s.boxes[k]);
  return {
    events,
    region: s.zones,
    volume: s.volume,
    duration: cfg.duration,
    countsByZone: countByZone(events),
    truth: { intensity: perVolume, expectedCount: cfg.fixedCount ?? expected, expectedByZone },
  };
}

export interface ZonePoissonConfig {
  /** Intensywność w każdej strefie (zdarzenia na m³ w całym oknie); brak wpisu = 0. */
  zoneIntensity: Partial<Record<ZoneId, number>>;
  duration: number;
  kind: EventKind;
}

export interface ZonePoissonTruth {
  zoneIntensity: Record<ZoneId, number>;
  /** Oczekiwana liczba w strefie = intensywność strefy × objętość strefy. */
  expectedByZone: Record<ZoneId, number>;
  expectedCount: number;
}

/** Niejednorodny proces Poissona ze stałą intensywnością w każdej strefie (w każdej strefie osobny proces jednorodny). */
export function zonePoissonEvents(config: Partial<ZonePoissonConfig> & Pick<ZonePoissonConfig, 'zoneIntensity'>, rng: Rng): EventPattern<ZonePoissonTruth> {
  const duration = config.duration ?? 3600;
  const kind = config.kind ?? 'blad';
  checkNonNegative('okno czasu', duration);
  const zoneIntensity = zeroRecord();
  const expectedByZone = zeroRecord();
  const events: PointEvent[] = [];
  let expectedCount = 0;
  for (const id of ZONE_IDS) {
    const lambda = config.zoneIntensity[id] ?? 0;
    checkNonNegative(`intensywność w strefie ${id}`, lambda);
    const box = zoneBox(id);
    zoneIntensity[id] = lambda;
    expectedByZone[id] = lambda * boxVolume(box);
    expectedCount += expectedByZone[id];
    const n = poissonCount(expectedByZone[id], rng);
    for (let i = 0; i < n; i++) events.push({ pos: randomPointInBox(box, rng), t: rng.float() * duration, zone: id, kind, session: -1, parent: -1 });
  }
  return {
    events,
    region: [...ZONE_IDS],
    volume: regionVolume('station'),
    duration,
    countsByZone: countByZone(events),
    truth: { zoneIntensity, expectedByZone, expectedCount },
  };
}

export interface FieldPoissonConfig {
  /** Intensywność w punkcie (zdarzenia na m³ w całym oknie), np. renderLoadField() × stała. */
  field: ScalarField;
  /** Górne ograniczenie intensywności w obszarze — musi być ≥ field(p) wszędzie. */
  maxIntensity: number;
  region: Region;
  duration: number;
  kind: EventKind;
  /** Dokładność rachunku prawdy (komórek na oś przy całkowaniu pola). Domyślnie 24. */
  truthCells: number;
}

export interface FieldPoissonTruth {
  maxIntensity: number;
  /** Ile zdarzeń-kandydatów wylosowano przed przerzedzeniem. */
  candidates: number;
  /** Oczekiwana liczba w strefie = całka intensywności po strefie (liczona numerycznie). */
  expectedByZone: Record<ZoneId, number>;
  expectedCount: number;
}

/**
 * Niejednorodny proces Poissona z intensywnością z pola — metoda przerzedzania (Lewisa–Shedlera):
 *   1. wylosuj jednorodny proces o intensywności maxIntensity,
 *   2. każde zdarzenie zostaw z szansą = intensywność w jego punkcie / maxIntensity.
 * Jeśli pole gdzieś przekracza maxIntensity, funkcja rzuca błąd (wynik byłby zaniżony).
 */
export function fieldPoissonEvents(config: Partial<FieldPoissonConfig> & Pick<FieldPoissonConfig, 'field' | 'maxIntensity'>, rng: Rng): EventPattern<FieldPoissonTruth> {
  const region = config.region ?? 'station';
  const duration = config.duration ?? 3600;
  const kind = config.kind ?? 'blad';
  const cells = config.truthCells ?? 24;
  checkNonNegative('największa intensywność', config.maxIntensity);
  const s = makeRegionSampler(region);
  const candidates = poissonCount(config.maxIntensity * s.volume, rng);
  const events: PointEvent[] = [];
  for (let i = 0; i < candidates; i++) {
    const { pos, zone } = drawInRegion(s, rng);
    const t = rng.float() * duration;
    const lambda = config.field(pos);
    if (lambda < 0 || lambda > config.maxIntensity * (1 + 1e-9)) {
      throw new Error(`Zdarzenia: intensywność ${lambda} w punkcie [${pos.join(', ')}] wychodzi poza 0…${config.maxIntensity}`);
    }
    if (rng.float() * config.maxIntensity < lambda) events.push({ pos, t, zone, kind, session: -1, parent: -1 });
  }
  const expectedByZone = zeroRecord();
  let expectedCount = 0;
  for (const z of s.zones) {
    expectedByZone[z] = fieldIntegralInZone(config.field, z, cells);
    expectedCount += expectedByZone[z];
  }
  return {
    events,
    region: s.zones,
    volume: s.volume,
    duration,
    countsByZone: countByZone(events),
    truth: { maxIntensity: config.maxIntensity, candidates, expectedByZone, expectedCount },
  };
}

export interface ClusteredConfig {
  /** Intensywność rodziców (na m³ w całym oknie). */
  parentIntensity: number;
  /** Średnia liczba dzieci jednego rodzica (rozkład Poissona). */
  meanChildren: number;
  /** Rozrzut dzieci wokół rodzica: odchylenie standardowe na każdej osi (m). */
  spread: number;
  /** Opóźnienie dziecka względem rodzica: |dzwon| o tym odchyleniu (s). */
  timeSpread: number;
  /** Czy rodzice też są zdarzeniami („zdarzenie rodzi zdarzenia"). false = klasyczny proces Thomasa. */
  includeParents: boolean;
  region: Region;
  duration: number;
  kind: EventKind;
}

export const DEFAULT_CLUSTERED: ClusteredConfig = {
  parentIntensity: 0.01, // ok. 12 rodziców w Stacji
  meanChildren: 9,
  spread: 0.8,
  timeSpread: 30,
  includeParents: true,
  region: 'station',
  duration: 3600,
  kind: 'blad',
};

export interface ClusteredTruth {
  parentIntensity: number;
  meanChildren: number;
  spread: number;
  /** Liczba rodziców (wylosowana). */
  parents: number;
  /** Dzieci, które wypadły poza obszar albo poza okno czasu, i zostały odrzucone. */
  childrenLost: number;
  /** Oczekiwana liczba zdarzeń bez strat na brzegach = intensywność rodziców × objętość × (1 [rodzic] + średnia dzieci). */
  expectedCountIgnoringEdges: number;
}

/**
 * Proces skupiskowy (Neymana–Scotta / Thomasa): rodzice jak w procesie Poissona; każdy rodzi
 * losową (Poissona) liczbę dzieci rozsianych wokół niego dzwonem o odchyleniu `spread` na każdej osi.
 * Dzieci poza obszarem albo poza oknem czasu przepadają (efekt brzegu — ta strata jest w prawdzie).
 * Różnica względem klasycznego procesu Thomasa (np. spatstat rThomas): domyślnie rodzice też są
 * zdarzeniami (includeParents = true).
 */
export function clusteredEvents(config: Partial<ClusteredConfig>, rng: Rng): EventPattern<ClusteredTruth> {
  const cfg = { ...DEFAULT_CLUSTERED, ...config };
  checkNonNegative('intensywność rodziców', cfg.parentIntensity);
  checkNonNegative('średnia liczba dzieci', cfg.meanChildren);
  checkNonNegative('rozrzut dzieci', cfg.spread);
  checkNonNegative('rozrzut czasu', cfg.timeSpread);
  const s = makeRegionSampler(cfg.region);
  const parents = poissonCount(cfg.parentIntensity * s.volume, rng);
  const { events, lost } = growClusters(parents, cfg, s, rng, Infinity);
  return {
    events,
    region: s.zones,
    volume: s.volume,
    duration: cfg.duration,
    countsByZone: countByZone(events),
    truth: {
      parentIntensity: cfg.parentIntensity,
      meanChildren: cfg.meanChildren,
      spread: cfg.spread,
      parents,
      childrenLost: lost,
      expectedCountIgnoringEdges: cfg.parentIntensity * s.volume * ((cfg.includeParents ? 1 : 0) + cfg.meanChildren),
    },
  };
}

/** Wspólny rdzeń procesu skupiskowego: `parents` skupisk (albo do osiągnięcia `limit` zdarzeń). */
function growClusters(parents: number, cfg: ClusteredConfig, s: RegionSampler, rng: Rng, limit: number): { events: PointEvent[]; lost: number } {
  const events: PointEvent[] = [];
  let lost = 0;
  for (let p = 0; p < parents && events.length < limit; p++) {
    const { pos, zone } = drawInRegion(s, rng);
    const t = rng.float() * cfg.duration;
    let parentIndex = -1;
    if (cfg.includeParents) {
      parentIndex = events.length;
      events.push({ pos, t, zone, kind: cfg.kind, session: -1, parent: -1 });
    }
    const children = poissonCount(cfg.meanChildren, rng);
    for (let c = 0; c < children; c++) {
      const child: Vec3 = [rng.normal(pos[0], cfg.spread), rng.normal(pos[1], cfg.spread), rng.normal(pos[2], cfg.spread)];
      const childT = t + Math.abs(rng.normal(0, cfg.timeSpread));
      const childZone = zoneInRegion(child, s);
      if (!childZone || childT > cfg.duration) {
        lost++;
        continue;
      }
      events.push({ pos: child, t: childT, zone: childZone, kind: cfg.kind, session: -1, parent: parentIndex });
    }
  }
  if (events.length > limit) events.length = limit;
  return { events, lost };
}

export interface RegularConfig {
  /** Ile zdarzeń chcemy rozmieścić. */
  count: number;
  /** Najmniejsza dozwolona odległość między zdarzeniami (m). */
  minDistance: number;
  region: Region;
  duration: number;
  kind: EventKind;
  /** Ile losowań punktu wolno zrobić łącznie, zanim się poddamy. Domyślnie 200 × count. */
  maxTries: number | null;
}

export const DEFAULT_REGULAR: RegularConfig = {
  count: 120,
  minDistance: 1.6,
  region: 'station',
  duration: 3600,
  kind: 'interakcja',
  maxTries: null,
};

export interface RegularTruth {
  minDistance: number;
  requested: number;
  placed: number;
  tries: number;
  /** Czy udało się rozmieścić wszystkie zdarzenia. */
  complete: boolean;
}

/**
 * Proces regularny (odpychanie; sekwencyjne odrzucanie, SSI): losuj punkt jak w procesie Poissona;
 * przyjmij go tylko wtedy, gdy żadne przyjęte zdarzenie nie leży bliżej niż minDistance.
 * Powtarzaj, aż będzie `count` zdarzeń albo skończą się próby (wtedy complete = false).
 * Odległości liczone w linii prostej, także przez ściany.
 */
export function regularEvents(config: Partial<RegularConfig>, rng: Rng): EventPattern<RegularTruth> {
  const cfg = { ...DEFAULT_REGULAR, ...config };
  checkCount('liczba zdarzeń', cfg.count);
  checkNonNegative('odstęp', cfg.minDistance);
  const s = makeRegionSampler(cfg.region);
  const maxTries = cfg.maxTries ?? 200 * cfg.count;
  const events: PointEvent[] = [];
  let tries = 0;
  while (events.length < cfg.count && tries < maxTries) {
    tries++;
    const { pos, zone } = drawInRegion(s, rng);
    let ok = true;
    for (let i = 0; i < events.length && ok; i++) if (vecDistance(pos, events[i].pos) < cfg.minDistance) ok = false;
    if (ok) events.push({ pos, t: rng.float() * cfg.duration, zone, kind: cfg.kind, session: -1, parent: -1 });
  }
  return {
    events,
    region: s.zones,
    volume: s.volume,
    duration: cfg.duration,
    countsByZone: countByZone(events),
    truth: { minDistance: cfg.minDistance, requested: cfg.count, placed: events.length, tries, complete: events.length === cfg.count },
  };
}

export interface PatternTrioConfig {
  /** Liczba zdarzeń w każdym z trzech wzorów. */
  count: number;
  region: Region;
  /** Średnia liczba dzieci rodzica we wzorze skupiskowym. */
  meanChildren: number;
  /** Rozrzut skupisk (m). */
  spread: number;
  /**
   * Odstęp we wzorze regularnym jako ułamek typowej odległości (objętość / liczba)^(1/3).
   * Domyślnie 0,7 — wyraźnie równiej niż przypadek, a wciąż da się rozmieścić wszystkie punkty.
   */
  spacingFraction: number;
}

export const DEFAULT_TRIO: PatternTrioConfig = { count: 120, region: 'station', meanChildren: 9, spread: 0.8, spacingFraction: 0.7 };

/**
 * Trzy wzory o tej samej liczbie punktów (lekcja 3.6: „który jest naprawdę losowy"):
 * losowy (Poisson z ustaloną liczbą), skupiskowy (rodzice + dzieci aż do `count`), regularny (odpychanie).
 */
export function pointPatternTrio(config: Partial<PatternTrioConfig>, rng: Rng): {
  random: EventPattern<HomogeneousTruth>;
  clustered: EventPattern<ClusteredTruth>;
  regular: EventPattern<RegularTruth>;
} {
  const cfg = { ...DEFAULT_TRIO, ...config };
  checkCount('liczba zdarzeń', cfg.count);
  const random = homogeneousPoissonEvents({ region: cfg.region, fixedCount: cfg.count }, rng.fork(1));
  const s = makeRegionSampler(cfg.region);
  const clusterCfg: ClusteredConfig = { ...DEFAULT_CLUSTERED, region: cfg.region, meanChildren: cfg.meanChildren, spread: cfg.spread };
  const { events, lost } = growClusters(Infinity, clusterCfg, s, rng.fork(2), cfg.count);
  const parents = events.filter((e) => e.parent < 0).length;
  const clustered: EventPattern<ClusteredTruth> = {
    events,
    region: s.zones,
    volume: s.volume,
    duration: clusterCfg.duration,
    countsByZone: countByZone(events),
    truth: {
      parentIntensity: parents / s.volume,
      meanChildren: cfg.meanChildren,
      spread: cfg.spread,
      parents,
      childrenLost: lost,
      expectedCountIgnoringEdges: cfg.count,
    },
  };
  const spacing = cfg.count > 0 ? cfg.spacingFraction * Math.cbrt(s.volume / cfg.count) : 0;
  const regular = regularEvents({ region: cfg.region, count: cfg.count, minDistance: spacing }, rng.fork(3));
  return { random, clustered, regular };
}

// ───────────────────────────── zdarzenia zależne od ekspozycji ─────────────────────────────

export interface ExposureConfig {
  /** Liczba sesji. */
  sessions: number;
  /** Długość sesji: mediana (min) rozkładu logarytmiczno-normalnego. */
  sessionMinutesMedian: number;
  /** Długość sesji: odchylenie w skali logarytmicznej. */
  sessionMinutesSigma: number;
  /** Jaka część czasu sesji przypada na każdą strefę (domyślnie udziały czasu z DEFAULT_ZONE_CHAIN). */
  exposureShares: Record<ZoneId, number>;
  /** Tempo zdarzeń: oczekiwana liczba zdarzeń na GODZINĘ spędzoną w strefie. */
  ratePerHour: Record<ZoneId, number>;
  kind: EventKind;
}

function sameForAll(x: number): Record<ZoneId, number> {
  return toRecord(ZONE_IDS.map(() => x));
}

export const DEFAULT_EXPOSURE: ExposureConfig = {
  sessions: 300,
  sessionMinutesMedian: 12,
  sessionMinutesSigma: 0.9,
  exposureShares: chainTruth().timeShares,
  ratePerHour: sameForAll(2), // 2 błędy na godzinę w każdej strefie
  kind: 'blad',
};

/**
 * Dwa światy, które dają tyle samo błędów w Tunelu (lekcja 12.7):
 *   'riskier' — Tunel NAPRAWDĘ bardziej awaryjny: tempo błędów w Tunelu × k, ruch jak zwykle;
 *   'busier'  — tempo wszędzie to samo, ale w Tunelu ludzie spędzają k razy więcej czasu
 *               (udział czasu Tunelu × k, pozostałe strefy proporcjonalnie mniej).
 * Oczekiwana liczba błędów w Tunelu = udział czasu Tunelu × tempo × czas sesji — w obu światach ta sama.
 * Rozróżnia je dopiero tempo NA GODZINĘ EKSPOZYCJI (błędy w strefie / czas w strefie).
 */
export function tunnelScenario(variant: 'riskier' | 'busier', k = 3, base: Partial<ExposureConfig> = {}): ExposureConfig {
  const cfg = { ...DEFAULT_EXPOSURE, ...base };
  if (!(k > 0)) throw new Error(`Zdarzenia: mnożnik musi być dodatni, dostałem ${k}`);
  if (variant === 'riskier') {
    return { ...cfg, ratePerHour: { ...cfg.ratePerHour, tunel: cfg.ratePerHour.tunel * k } };
  }
  const shares = sharesArray(cfg.exposureShares, 'udziały czasu');
  const t = zoneIndexOf('tunel');
  const tunnel = Math.min(1, shares[t] * k);
  const rest = 1 - shares[t];
  const busy = shares.map((s, i) => (i === t ? tunnel : rest > 0 ? (s / rest) * (1 - tunnel) : 0));
  return { ...cfg, exposureShares: toRecord(busy) };
}

export interface ExposureData {
  events: PointEvent[];
  /** Długość każdej sesji (s). */
  sessionSeconds: Float64Array;
  /** Czas w strefie dla każdej sesji: exposure[sesja][numer strefy] (s). */
  exposure: Float64Array[];
  /** Liczba zdarzeń w strefie (to, co widać). */
  countsByZone: Record<ZoneId, number>;
  config: ExposureConfig;
  truth: {
    ratePerHour: Record<ZoneId, number>;
    exposureShares: Record<ZoneId, number>;
    /** Łączny czas w strefie (s) — suma po sesjach. */
    exposureSeconds: Record<ZoneId, number>;
    /** Oczekiwana liczba zdarzeń przy TEJ ekspozycji = tempo × godziny w strefie. */
    expectedByZone: Record<ZoneId, number>;
    /** Tempo z próby = zdarzenia w strefie / godziny w strefie (szacunek prawdziwego tempa). */
    observedRatePerHour: Record<ZoneId, number>;
  };
}

/**
 * Zdarzenia zależne od ekspozycji: dla każdej sesji i strefy
 *   czas w strefie = długość sesji × udział czasu strefy,
 *   liczba zdarzeń = losowa liczba Poissona o średniej tempo strefy × czas w strefie (w godzinach),
 *   każde zdarzenie w losowym punkcie strefy i losowej chwili sesji.
 * Długość sesji: mediana × e^(σ × dzwon), jak w lekcji 7.1 — długi ogon.
 */
export function exposureEvents(config: Partial<ExposureConfig>, rng: Rng): ExposureData {
  const cfg = { ...DEFAULT_EXPOSURE, ...config };
  checkCount('liczba sesji', cfg.sessions);
  checkNonNegative('mediana długości sesji', cfg.sessionMinutesMedian);
  checkNonNegative('rozrzut długości sesji', cfg.sessionMinutesSigma);
  const shares = sharesArray(cfg.exposureShares, 'udziały czasu');
  const rates = ZONE_IDS.map((id) => {
    const r = cfg.ratePerHour[id] ?? 0;
    checkNonNegative(`tempo w strefie ${id}`, r);
    return r;
  });
  const boxes = ZONE_IDS.map((id) => zoneBox(id));
  const rLength = rng.fork(1);
  const rEvents = rng.fork(2);
  const sessionSeconds = new Float64Array(cfg.sessions);
  const exposure: Float64Array[] = [];
  const events: PointEvent[] = [];
  const total = new Array<number>(ZONE_IDS.length).fill(0);
  for (let s = 0; s < cfg.sessions; s++) {
    const seconds = 60 * cfg.sessionMinutesMedian * Math.exp(cfg.sessionMinutesSigma * rLength.normal());
    sessionSeconds[s] = seconds;
    const row = new Float64Array(ZONE_IDS.length);
    for (let z = 0; z < ZONE_IDS.length; z++) {
      row[z] = seconds * shares[z];
      total[z] += row[z];
      const n = poissonCount((rates[z] * row[z]) / 3600, rEvents);
      for (let i = 0; i < n; i++) {
        events.push({ pos: randomPointInBox(boxes[z], rEvents), t: rEvents.float() * seconds, zone: ZONE_IDS[z], kind: cfg.kind, session: s, parent: -1 });
      }
    }
    exposure.push(row);
  }
  const countsByZone = countByZone(events);
  const expected = ZONE_IDS.map((_id, z) => (rates[z] * total[z]) / 3600);
  const observedRate = ZONE_IDS.map((id, z) => (total[z] > 0 ? countsByZone[id] / (total[z] / 3600) : NaN));
  return {
    events,
    sessionSeconds,
    exposure,
    countsByZone,
    config: cfg,
    truth: {
      ratePerHour: toRecord(rates),
      exposureShares: toRecord(shares),
      exposureSeconds: toRecord(total),
      expectedByZone: toRecord(expected),
      observedRatePerHour: toRecord(observedRate),
    },
  };
}

// ───────────────────────────── próbki pozycji wielu sesji ─────────────────────────────

/** Jedna wyjątkowo długa sesja, która może zdominować mapę (lekcja 12.2). */
export interface DominantSession {
  /** Liczba jej próbek (np. 40 × więcej niż zwykła sesja). */
  samples: number;
  /** Strefa, w której cały czas siedzi. */
  zone: ZoneId;
  /** Rozrzut jej próbek wokół jednego miejsca (m). */
  spread: number;
}

export interface MultiSessionConfig {
  /** Liczba zwykłych sesji. */
  sessions: number;
  /** Liczba użytkowników (≤ sesji); sesja numer s należy do użytkownika s mod users. */
  users: number;
  /** Próbek na sesję. */
  samplesPerSession: number;
  /** Odstęp między próbkami sesji (s) — tylko do opisania chwil; kolejność próbek nie niesie informacji. */
  sampleInterval: number;
  /** Udziały stref w całej populacji (domyślnie udziały czasu z DEFAULT_ZONE_CHAIN). */
  zoneShares: Record<ZoneId, number>;
  /**
   * Podobieństwo sesji tego samego użytkownika: korelacja wewnątrzgrupowa (ICC) wskaźnika
   * „próbka w strefie z" między próbkami z RÓŻNYCH sesji jednego użytkownika. 0 = brak.
   */
  userIcc: number;
  /**
   * Dodatkowe podobieństwo próbek jednej sesji (przy ustalonych upodobaniach użytkownika).
   * Łączna korelacja próbek jednej sesji = userIcc + (1 − userIcc) × sessionIcc.
   */
  sessionIcc: number;
  /**
   * Rozrzut położenia w strefie (m): null = próbka w losowym miejscu strefy; liczba = każda sesja ma
   * w każdej strefie „swoje miejsce" i próbki leżą dzwonem wokół niego (podobieństwo także w przestrzeni).
   */
  withinZoneSpread: number | null;
  /** Jedna bardzo długa sesja (nowy użytkownik) dominująca mapę, albo null. */
  dominantSession: DominantSession | null;
}

export const DEFAULT_MULTI_SESSION: MultiSessionConfig = {
  sessions: 40,
  users: 40,
  samplesPerSession: 50,
  sampleInterval: 10,
  zoneShares: chainTruth().timeShares,
  userIcc: 0,
  sessionIcc: 0.3,
  withinZoneSpread: null,
  dominantSession: null,
};

/** Opis jednej sesji w danych wielu sesji. */
export interface SessionPositionsInfo {
  id: number;
  user: number;
  samples: number;
  /** Prawdziwe upodobania tej sesji: szansa, że jej próbka trafi w strefę. */
  zoneShares: Record<ZoneId, number>;
  dominant: boolean;
}

/** Korelacja wewnątrzgrupowa (wzory dokładne dla modelu z udziałami Dirichleta). */
export interface IccTruth {
  /** Korelacja wskaźnika strefy między dwiema próbkami tej samej sesji. */
  withinSession: number;
  /** Korelacja między próbkami dwóch różnych sesji tego samego użytkownika. */
  withinUser: number;
}

/**
 * Korelacja wewnątrzgrupowa (ICC) wskaźnika „próbka w strefie" — jednakowa dla każdej strefy:
 *   w użytkowniku (różne sesje) = userIcc,
 *   w sesji = userIcc + (1 − userIcc) × sessionIcc.
 * Skąd: rozrzut upodobań sesji = rozrzut upodobań użytkownika + średni rozrzut sesji wokół użytkownika.
 */
export function iccTruth(userIcc: number, sessionIcc: number): IccTruth {
  for (const [name, x] of [['userIcc', userIcc], ['sessionIcc', sessionIcc]] as const) {
    if (!(x >= 0 && x <= 1)) throw new Error(`Zdarzenia: ${name} musi być z przedziału 0…1, dostałem ${x}`);
  }
  return { withinSession: userIcc + (1 - userIcc) * sessionIcc, withinUser: userIcc };
}

/** Efekt schematu i efektywna liczba obserwacji. */
export interface DesignEffectTruth {
  /** Ile razy większa jest wariancja odsetka niż przy próbkach niezależnych. */
  designEffect: number;
  /** Efektywna liczba obserwacji = liczba próbek / efekt schematu. */
  effectiveSamples: number;
  totalSamples: number;
}

/**
 * Efekt schematu (lekcja 5.8) dla odsetka próbek w strefie, gdy grupą jest użytkownik:
 *   efekt = 1 + (M − 1) × ICC w sesji + (k − 1) × M × ICC w użytkowniku,
 * gdzie M = próbek na sesję, k = sesji na użytkownika (średnio). Przy jednej sesji na użytkownika:
 * efekt = 1 + (M − 1) × ICC. Efektywna liczba = liczba próbek / efekt.
 * (Dokładny, gdy każdy użytkownik ma tyle samo sesji; inaczej przybliżony średnią k.)
 */
export function designEffectTruth(sessions: number, users: number, samplesPerSession: number, icc: IccTruth): DesignEffectTruth {
  const M = samplesPerSession;
  const k = users > 0 ? sessions / users : 0;
  const designEffect = 1 + (M - 1) * icc.withinSession + Math.max(0, k - 1) * M * icc.withinUser;
  const totalSamples = sessions * M;
  return { designEffect, effectiveSamples: totalSamples / designEffect, totalSamples };
}

export interface MultiSessionPositions {
  /** Wszystkie próbki, sesja po sesji. */
  positions: Vec3[];
  zones: ZoneId[];
  /** Numer sesji każdej próbki. */
  session: Int32Array;
  /** Numer użytkownika każdej próbki. */
  user: Int32Array;
  /** Chwila próbki od początku jej sesji (s). */
  times: Float64Array;
  sessions: SessionPositionsInfo[];
  config: MultiSessionConfig;
  truth: {
    /** Udziały stref w populacji (bez sesji dominującej). */
    zoneShares: Record<ZoneId, number>;
    icc: IccTruth;
    /** Efekt schematu dla zwykłych sesji (bez dominującej). */
    design: DesignEffectTruth;
  };
}

function resolveMulti(config: Partial<MultiSessionConfig>): MultiSessionConfig {
  const cfg = { ...DEFAULT_MULTI_SESSION, ...config };
  checkCount('liczba sesji', cfg.sessions);
  checkCount('liczba użytkowników', cfg.users);
  checkCount('próbek na sesję', cfg.samplesPerSession);
  if (cfg.sessions > 0 && (cfg.users < 1 || cfg.users > cfg.sessions)) {
    throw new Error(`Zdarzenia: użytkowników musi być od 1 do liczby sesji, dostałem ${cfg.users}`);
  }
  checkNonNegative('odstęp próbek', cfg.sampleInterval);
  iccTruth(cfg.userIcc, cfg.sessionIcc);
  if (cfg.withinZoneSpread !== null) checkNonNegative('rozrzut w strefie', cfg.withinZoneSpread);
  if (cfg.dominantSession) {
    checkCount('próbek sesji dominującej', cfg.dominantSession.samples);
    zoneIndexOf(cfg.dominantSession.zone);
    checkNonNegative('rozrzut sesji dominującej', cfg.dominantSession.spread);
  }
  return cfg;
}

/** Wysokość głowy próbek pozycji (m) — jak w trajektoriach. */
const HEAD_MIN = 1.4;
const HEAD_MAX = 1.8;
const FLOOR_MARGIN = 0.4;

/** Obszar, w którym leżą głowy awatarów w strefie: podłoga bez pasa przy ścianach, wysokość 1,4–1,8 m. */
function headBox(zone: ZoneId): Box3 {
  const box = shrinkBox(zoneBox(zone), FLOOR_MARGIN);
  const top = zoneBox(zone).max[1] - 0.2;
  box.min[1] = Math.min(HEAD_MIN, top);
  box.max[1] = Math.min(HEAD_MAX, top);
  return box;
}

/** Punkt dzwonem wokół `center` (odchylenie `spread` na osiach x i z), losowany ponownie, aż trafi w pudełko. */
function nearSpot(center: Vec3, spread: number, box: Box3, rng: Rng): Vec3 {
  for (let attempt = 0; attempt < 20; attempt++) {
    const p: Vec3 = [rng.normal(center[0], spread), box.min[1] + rng.float() * (box.max[1] - box.min[1]), rng.normal(center[2], spread)];
    if (p[0] >= box.min[0] && p[0] <= box.max[0] && p[2] >= box.min[2] && p[2] <= box.max[2]) return p;
  }
  // po 20 nieudanych próbach dosuwamy punkt do najbliższego miejsca w pudełku
  return [Math.min(box.max[0], Math.max(box.min[0], center[0])), center[1], Math.min(box.max[2], Math.max(box.min[2], center[2]))];
}

/**
 * Próbki pozycji wielu sesji naraz (N sesji × M próbek), z numerem sesji i użytkownika.
 * Mechanizm podobieństwa (prawda):
 *   1. upodobania użytkownika = udziały populacji „rozmyte" z korelacją userIcc (Dirichlet),
 *   2. upodobania sesji = upodobania jej użytkownika „rozmyte" z korelacją sessionIcc,
 *   3. każda próbka: strefa losowana z upodobań sesji, miejsce w strefie losowe albo wokół „miejsca sesji".
 * Próbki jednej sesji są więc do siebie podobne (siedzą w tych samych strefach) — liczenie ich jak
 * niezależnych obserwacji to pseudoreplikacja.
 * Sesja dominująca (opcjonalna) ma numer `sessions` i użytkownika `users` — dodawana na końcu.
 */
export function generateMultiSessionPositions(config: Partial<MultiSessionConfig>, rng: Rng): MultiSessionPositions {
  return multiSession(resolveMulti(config), rng, 0, 0);
}

function multiSession(cfg: MultiSessionConfig, rng: Rng, firstSession: number, firstUser: number): MultiSessionPositions {
  const population = sharesArray(cfg.zoneShares, 'udziały stref');
  const rUsers = rng.fork(1);
  const rSessions = rng.fork(2);
  const rSamples = rng.fork(3);
  const headBoxes = ZONE_IDS.map((id) => headBox(id));
  const userPrefs: number[][] = [];
  for (let u = 0; u < cfg.users; u++) userPrefs.push(sharesAround(population, cfg.userIcc, rUsers));

  const positions: Vec3[] = [];
  const zones: ZoneId[] = [];
  const sessionIds: number[] = [];
  const userIds: number[] = [];
  const times: number[] = [];
  const sessions: SessionPositionsInfo[] = [];
  for (let s = 0; s < cfg.sessions; s++) {
    const user = s % cfg.users;
    const prefs = sharesAround(userPrefs[user], cfg.sessionIcc, rSessions);
    const spots = cfg.withinZoneSpread !== null ? headBoxes.map((b) => randomPointInBox(b, rSessions)) : null;
    for (let m = 0; m < cfg.samplesPerSession; m++) {
      const z = pickShare(prefs, rSamples.float());
      const p = spots && cfg.withinZoneSpread !== null ? nearSpot(spots[z], cfg.withinZoneSpread, headBoxes[z], rSamples) : randomPointInBox(headBoxes[z], rSamples);
      positions.push(p);
      zones.push(ZONE_IDS[z]);
      sessionIds.push(firstSession + s);
      userIds.push(firstUser + user);
      times.push(m * cfg.sampleInterval);
    }
    sessions.push({ id: firstSession + s, user: firstUser + user, samples: cfg.samplesPerSession, zoneShares: toRecord(prefs), dominant: false });
  }
  if (cfg.dominantSession) {
    const d = cfg.dominantSession;
    const z = zoneIndexOf(d.zone);
    const rDominant = rng.fork(4);
    const spot = randomPointInBox(headBoxes[z], rDominant);
    const id = firstSession + cfg.sessions;
    const user = firstUser + cfg.users;
    for (let m = 0; m < d.samples; m++) {
      positions.push(nearSpot(spot, d.spread, headBoxes[z], rDominant));
      zones.push(d.zone);
      sessionIds.push(id);
      userIds.push(user);
      times.push(m * cfg.sampleInterval);
    }
    const shares = ZONE_IDS.map((_, k) => (k === z ? 1 : 0));
    sessions.push({ id, user, samples: d.samples, zoneShares: toRecord(shares), dominant: true });
  }
  const icc = iccTruth(cfg.userIcc, cfg.sessionIcc);
  return {
    positions,
    zones,
    session: Int32Array.from(sessionIds),
    user: Int32Array.from(userIds),
    times: Float64Array.from(times),
    sessions,
    config: cfg,
    truth: { zoneShares: toRecord(population), icc, design: designEffectTruth(cfg.sessions, cfg.users, cfg.samplesPerSession, icc) },
  };
}

/** Prawdziwe przesunięcie ruchu: część czasu przenosi się z jednej strefy do drugiej. */
export interface TrafficShift {
  from: ZoneId;
  to: ZoneId;
  /** Ile udziału (bezwzględnie, 0…udział strefy `from`) przechodzi do strefy `to`; np. 0,05 = 5 punktów procentowych. */
  amount: number;
}

export interface BeforeAfterPositionsConfig extends MultiSessionConfig {
  /** Przesunięcie ruchu w grupie „po"; null = nic się nie zmieniło (różnice tylko z przypadku). */
  shift: TrafficShift | null;
}

export interface BeforeAfterPositions {
  before: MultiSessionPositions;
  /** Sesje „po" mają numery i użytkowników po „przed" (inni ludzie, inne sesje). */
  after: MultiSessionPositions;
  truth: {
    sharesBefore: Record<ZoneId, number>;
    sharesAfter: Record<ZoneId, number>;
    shift: TrafficShift | null;
  };
}

/**
 * Para zbiorów „przed/po" (studium 3: „Ruch przeniósł się z Galerii na Taras?").
 * Obie grupy mają ten sam schemat (sesje, użytkownicy, ICC); różnią się tylko udziałami stref:
 * po = przed, z przeniesieniem `amount` udziału ze strefy `from` do `to`. Bez przesunięcia każda
 * różnica map to przypadek (i pseudoreplikacja, jeśli liczyć po próbkach).
 */
export function generateBeforeAfterPositions(config: Partial<BeforeAfterPositionsConfig>, rng: Rng): BeforeAfterPositions {
  const cfg = resolveMulti(config);
  const shift = config.shift ?? null;
  const before = sharesArray(cfg.zoneShares, 'udziały stref');
  const after = [...before];
  if (shift) {
    const f = zoneIndexOf(shift.from);
    const t = zoneIndexOf(shift.to);
    if (f === t) throw new Error('Zdarzenia: przesunięcie musi łączyć dwie różne strefy');
    if (!(shift.amount >= 0 && shift.amount <= before[f] + 1e-12)) {
      throw new Error(`Zdarzenia: można przenieść od 0 do ${before[f]} udziału strefy ${shift.from}, dostałem ${shift.amount}`);
    }
    const moved = Math.min(shift.amount, before[f]);
    after[f] = before[f] - moved;
    after[t] = before[t] + moved;
  }
  const groupBefore = multiSession({ ...cfg, zoneShares: toRecord(before) }, rng.fork(1), 0, 0);
  const extraSession = cfg.dominantSession ? 1 : 0;
  const groupAfter = multiSession({ ...cfg, zoneShares: toRecord(after) }, rng.fork(2), cfg.sessions + extraSession, cfg.users + extraSession);
  return { before: groupBefore, after: groupAfter, truth: { sharesBefore: toRecord(before), sharesAfter: toRecord(after), shift } };
}
