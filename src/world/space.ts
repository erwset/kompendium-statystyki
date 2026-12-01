/**
 * PRZESTRZEŃ STACJI — geometria 3D dla lekcji o danych przestrzennych
 * (plan: 1.15, 2.12, 2.16, 3.6, 3.18, 4.17, 4.18, 5.17–5.19, 5.24, część 12).
 *
 * Geometria jest TA SAMA co w defaults.ts / station.ts (jedno źródło prawdy): sześć stref-
 * prostopadłościanów, cała Stacja mieści się w pudełku 20 × 6 × 20 m (x od −10 do 10, y od 0 do 6,
 * z od −10 do 10). Jednostka: metr. Układ: x w prawo, y w górę, z do widza, podłoga na y = 0.
 * Pozycje to zawsze Vec3 = [x, y, z] — można je podać wprost do sceny.
 *
 * Konwencja brzegów: punkt na wspólnej ścianie dwóch stref należy do strefy wcześniejszej
 * w kolejności ZONES (Hol, Galeria, Warsztat, Taras, Tunel, Arena) — tak samo jak zoneAt w station.ts.
 *
 * SPIS FUNKCJI
 *   Strefy i pudełka
 *     ZONE_IDS                  — identyfikatory stref w kolejności ZONES (numer strefy = pozycja na tej liście).
 *     zoneIndexOf(id)           — numer strefy (0…5) dla identyfikatora.
 *     zoneBox(id)               — prostopadłościan strefy {min, max}.
 *     STATION_BOX               — najmniejsze pudełko obejmujące całą Stację.
 *     boxVolume / boxSurfaceArea / boxContains / boxIntersectionVolume — rachunki na pudełkach.
 *     zoneFloorArea(id)         — pole podłogi strefy = szerokość × głębokość.
 *     zoneSurfaceArea(id)       — pole całej powierzchni strefy (6 ścian).
 *     stationVolume()           — objętość Stacji = suma objętości stref.
 *     zoneVolumeShares()        — udział objętości każdej strefy w całej Stacji (prawda dla lekcji 2.12).
 *     zoneIndexAt(p) / zoneIdAt(p) — w której strefie leży punkt (−1 / null poza Stacją).
 *     isInsideStation(p)        — czy punkt leży w którejś strefie.
 *   Przejścia
 *     DOORS                     — wszystkie „drzwi" (otwory w wspólnych ścianach sąsiednich stref).
 *     ZONE_NEIGHBORS            — graf sąsiedztwa: do których stref da się przejść z danej.
 *     doorBetween(a, b)         — drzwi między dwiema strefami albo undefined.
 *     adjacencyMatrix()         — macierz 6 × 6: 1, gdy strefy mają wspólne drzwi.
 *     isInDoorway(door, p, tol) — czy punkt leży w otworze drzwi.
 *   Losowe punkty i kierunki
 *     randomPointInBox(box, rng)            — punkt jednostajnie w pudełku.
 *     shrinkBox(box, margin)                — pudełko pomniejszone o odstęp z każdej strony.
 *     randomPointInZone(id, rng, margin)    — punkt jednostajnie w strefie (opcjonalnie z odstępem od ścian).
 *     randomPointInStation(rng)             — punkt jednostajnie w całej Stacji (strefa losowana według objętości).
 *     randomPointInStationByRejection(rng)  — to samo metodą odrzucania; zwraca też liczbę prób.
 *     randomPointOnZoneSurface(id, rng)     — punkt jednostajnie na powierzchni strefy.
 *     randomPointOnZoneFloor(id, rng)       — punkt jednostajnie na podłodze strefy.
 *     monteCarloVolumes(n, rng)             — szacunek objętości stref rzucaniem punktów w pudełko Stacji.
 *     randomUnitVector(rng)                 — losowy kierunek, każdy równie prawdopodobny.
 *     randomUnitVectorNaive(rng)            — WADLIWY losowy kierunek (losowe kąty) — zagęszcza bieguny (4.17).
 *     randomPointInBall(center, r, rng)     — punkt jednostajnie w kuli.
 *     randomPointInTriangle(a, b, c, rng)   — punkt jednostajnie w trójkącie.
 *     randomVonMisesFisher(mean, kappa, rng) — kierunek skupiony wokół zadanego (rozkład von Misesa–Fishera).
 *     vonMisesFisherMeanLength(kappa)       — oczekiwana długość średniej strzałki przy skupieniu kappa (prawda).
 *   Wektory
 *     vecAdd, vecSub, vecScale, vecDot, vecLength, vecDistance, vecNormalize, vecLerp, vecCross.
 *   Woksele
 *     makeVoxelGrid(size, options)  — siatka sześciennych wokseli nad Stacją (z możliwym przesunięciem).
 *     voxelIndex(grid, p)           — numer woksela, w którym leży punkt (−1 poza siatką).
 *     voxelCoords / voxelCenter / voxelBox — położenie woksela o danym numerze.
 *     countInVoxels(grid, points, weights?) — liczba (albo suma wag) punktów w każdym wokselu.
 *     voxelStationFraction(grid)    — jaka część objętości woksela leży w Stacji (efekt brzegu).
 *     voxelZoneIndex(grid)          — numer strefy w środku każdego woksela (−1 poza).
 *   Rozmieszczenia sond (5.17, 4.18)
 *     gridPointsInBox(box, perAxis)            — środki komórek regularnej siatki.
 *     jitteredPointsInBox(box, perAxis, rng)   — siatka z drganiem: jeden losowy punkt w każdej komórce.
 *     radicalInverse(index, base)              — odwrócenie cyfr (podstawa ciągu Haltona).
 *     haltonPointsInBox(box, count, skip)      — ciąg Haltona (bazy 2, 3, 5) przeskalowany do pudełka.
 *     poissonDiskPointsInBox(box, minDist, rng, options) — „dysk Poissona": losowe punkty nie bliżej niż minDist.
 *   Pola skalarne o znanym kształcie
 *     ScalarField                    — funkcja: punkt → liczba.
 *     renderLoadField(options)       — obciążenie renderowania: obciążenie strefy, w Arenie rośnie w głąb.
 *     hotspotField(options)          — „gorący punkt": gładki garb o zadanym promieniu.
 *     hotspotIntegral(peak, radius)  — dokładna „masa" garbu (całka po kuli).
 *     linearField(base, gradient)    — pole liniowe: base + gradient · punkt.
 *     waveField(options)             — fala wzdłuż jednej osi (do aliasingu w przestrzeni).
 *     sumFields(...fields)           — suma pól.
 *     fieldAtPoints(field, points)   — wartości pola w podanych punktach.
 *     fieldOnVoxels(grid, field)     — wartość pola w środku każdego woksela.
 *     fieldMeanInBox(field, box, cells) — średnia pola w pudełku (metoda środków komórek).
 *     fieldIntegralInZone(field, id, cells) — całka pola po strefie = średnia × objętość.
 *
 * Cała losowość z przekazanego Rng; te same argumenty i to samo ziarno dają ten sam wynik.
 */
import type { Rng } from '../stats/rng';
import { ZONES, type Vec3, type ZoneId } from './defaults';

// ───────────────────────────── pudełka ─────────────────────────────

/** Prostopadłościan o ścianach równoległych do osi: najmniejsze i największe współrzędne. */
export interface Box3 {
  min: Vec3;
  max: Vec3;
}

/** Identyfikatory stref w kolejności ZONES. Numer strefy w tablicach danych = pozycja na tej liście. */
export const ZONE_IDS: ZoneId[] = ZONES.map((z) => z.id);

/** Numer strefy (0…5) dla identyfikatora. */
export function zoneIndexOf(id: ZoneId): number {
  const k = ZONE_IDS.indexOf(id);
  if (k < 0) throw new Error(`Przestrzeń: nieznana strefa ${String(id)}`);
  return k;
}

/** Pudełka stref policzone raz: środek ± połowa rozmiaru. */
const ZONE_BOXES: Box3[] = ZONES.map((z) => ({
  min: [z.center[0] - z.size[0] / 2, z.center[1] - z.size[1] / 2, z.center[2] - z.size[2] / 2],
  max: [z.center[0] + z.size[0] / 2, z.center[1] + z.size[1] / 2, z.center[2] + z.size[2] / 2],
}));

function copyBox(b: Box3): Box3 {
  return { min: [b.min[0], b.min[1], b.min[2]], max: [b.max[0], b.max[1], b.max[2]] };
}

/** Prostopadłościan strefy (kopia — można ją zmieniać bez szkody dla Stacji). */
export function zoneBox(id: ZoneId): Box3 {
  return copyBox(ZONE_BOXES[zoneIndexOf(id)]);
}

/** Najmniejsze pudełko obejmujące wszystkie strefy: 20 × 6 × 20 m. */
export const STATION_BOX: Box3 = {
  min: [0, 1, 2].map((k) => Math.min(...ZONE_BOXES.map((b) => b.min[k]))) as Vec3,
  max: [0, 1, 2].map((k) => Math.max(...ZONE_BOXES.map((b) => b.max[k]))) as Vec3,
};

/** Objętość pudełka = szerokość × wysokość × głębokość. */
export function boxVolume(b: Box3): number {
  return (b.max[0] - b.min[0]) * (b.max[1] - b.min[1]) * (b.max[2] - b.min[2]);
}

/** Pole powierzchni pudełka = 2 × (szer. × wys. + wys. × głęb. + głęb. × szer.). */
export function boxSurfaceArea(b: Box3): number {
  const sx = b.max[0] - b.min[0];
  const sy = b.max[1] - b.min[1];
  const sz = b.max[2] - b.min[2];
  return 2 * (sx * sy + sy * sz + sz * sx);
}

/** Czy punkt leży w pudełku (ściany wliczone). */
export function boxContains(b: Box3, p: Vec3): boolean {
  return p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1] && p[2] >= b.min[2] && p[2] <= b.max[2];
}

/**
 * Objętość części wspólnej dwóch pudełek.
 * Na każdej osi część wspólna to odcinek od większego z początków do mniejszego z końców
 * (albo nic, gdy się nie zachodzą); objętość = iloczyn trzech długości.
 */
export function boxIntersectionVolume(a: Box3, b: Box3): number {
  let volume = 1;
  for (let k = 0; k < 3; k++) {
    const length = Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]);
    if (length <= 0) return 0;
    volume *= length;
  }
  return volume;
}

/** Pole podłogi strefy = szerokość × głębokość (m²). */
export function zoneFloorArea(id: ZoneId): number {
  const b = ZONE_BOXES[zoneIndexOf(id)];
  return (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]);
}

/** Pole całej powierzchni strefy: podłoga, sufit i cztery ściany (m²). */
export function zoneSurfaceArea(id: ZoneId): number {
  return boxSurfaceArea(ZONE_BOXES[zoneIndexOf(id)]);
}

const ZONE_VOLUMES: number[] = ZONE_BOXES.map(boxVolume);
const STATION_VOLUME = ZONE_VOLUMES.reduce((a, b) => a + b, 0);

/** Objętość Stacji = suma objętości stref (strefy się nie nakładają): 1228 m³. */
export function stationVolume(): number {
  return STATION_VOLUME;
}

/**
 * Udział objętości każdej strefy: objętość strefy / objętość całej Stacji.
 * To jest PRAWDA dla lekcji 2.12: szansa, że losowy punkt Stacji trafi w strefę.
 */
export function zoneVolumeShares(): Record<ZoneId, number> {
  const out = {} as Record<ZoneId, number>;
  ZONE_IDS.forEach((id, k) => (out[id] = ZONE_VOLUMES[k] / STATION_VOLUME));
  return out;
}

/** Numer strefy, w której leży punkt, albo −1 poza Stacją. Na wspólnej ścianie wygrywa strefa wcześniejsza w ZONES. */
export function zoneIndexAt(p: Vec3): number {
  for (let k = 0; k < ZONE_BOXES.length; k++) if (boxContains(ZONE_BOXES[k], p)) return k;
  return -1;
}

/** Identyfikator strefy, w której leży punkt, albo null poza Stacją. */
export function zoneIdAt(p: Vec3): ZoneId | null {
  const k = zoneIndexAt(p);
  return k < 0 ? null : ZONE_IDS[k];
}

/** Czy punkt leży w którejś strefie. */
export function isInsideStation(p: Vec3): boolean {
  return zoneIndexAt(p) >= 0;
}

// ───────────────────────────── przejścia (drzwi) ─────────────────────────────

/** Największa szerokość i wysokość otworu drzwi (m). Węższe przejścia (Tunel) mają otwór na całą ścianę. */
export const DOOR_MAX_WIDTH = 2;
export const DOOR_MAX_HEIGHT = 2.5;

/**
 * Drzwi: prostokątny otwór we wspólnej ścianie dwóch sąsiednich stref.
 * Otwór stoi na podłodze, jest wyśrodkowany na wspólnym odcinku ściany, ma szerokość
 * min(2 m, długość wspólnego odcinka) i wysokość min(2,5 m, wysokość niższej strefy).
 */
export interface Door {
  /** Np. 'hol|galeria' — strefy w kolejności ZONE_IDS. */
  id: string;
  zones: [ZoneId, ZoneId];
  /** Oś prostopadła do ściany: 0 = ściana w poprzek osi x, 2 = w poprzek osi z. */
  axis: 0 | 2;
  /** Współrzędna ściany na osi `axis`. */
  plane: number;
  /** Narożniki otworu (na osi `axis` oba równe `plane`). */
  min: Vec3;
  max: Vec3;
  /** Środek otworu. */
  center: Vec3;
  width: number;
  height: number;
}

/** Szuka wspólnej ściany pudełek a i b na osi poziomej (x albo z) i buduje w niej drzwi. */
function doorFor(ia: number, ib: number): Door | undefined {
  const A = ZONE_BOXES[ia];
  const B = ZONE_BOXES[ib];
  for (const axis of [0, 2] as const) {
    let plane: number | undefined;
    if (Math.abs(A.max[axis] - B.min[axis]) < 1e-9) plane = A.max[axis];
    else if (Math.abs(B.max[axis] - A.min[axis]) < 1e-9) plane = B.max[axis];
    if (plane === undefined) continue;
    const side = axis === 0 ? 2 : 0; // druga oś pozioma, wzdłuż której biegnie ściana
    const lo = Math.max(A.min[side], B.min[side]);
    const hi = Math.min(A.max[side], B.max[side]);
    const top = Math.min(A.max[1], B.max[1]);
    const bottom = Math.max(A.min[1], B.min[1]);
    if (hi - lo <= 1e-9 || top - bottom <= 1e-9) continue; // stykają się tylko krawędzią
    const width = Math.min(DOOR_MAX_WIDTH, hi - lo);
    const height = Math.min(DOOR_MAX_HEIGHT, top - bottom);
    const mid = (lo + hi) / 2;
    const min: Vec3 = [0, bottom, 0];
    const max: Vec3 = [0, bottom + height, 0];
    min[axis] = plane;
    max[axis] = plane;
    min[side] = mid - width / 2;
    max[side] = mid + width / 2;
    const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    return { id: `${ZONE_IDS[ia]}|${ZONE_IDS[ib]}`, zones: [ZONE_IDS[ia], ZONE_IDS[ib]], axis, plane, min, max, center, width, height };
  }
  return undefined;
}

/** Wszystkie drzwi Stacji (6): Hol–Galeria, Hol–Taras, Hol–Tunel, Galeria–Warsztat, Warsztat–Arena, Tunel–Arena. */
export const DOORS: Door[] = (() => {
  const doors: Door[] = [];
  for (let a = 0; a < ZONE_BOXES.length; a++) {
    for (let b = a + 1; b < ZONE_BOXES.length; b++) {
      const door = doorFor(a, b);
      if (door) doors.push(door);
    }
  }
  return doors;
})();

/** Graf sąsiedztwa: dla każdej strefy lista stref, do których prowadzą drzwi (w kolejności ZONE_IDS). */
export const ZONE_NEIGHBORS: Record<ZoneId, ZoneId[]> = (() => {
  const out = {} as Record<ZoneId, ZoneId[]>;
  for (const id of ZONE_IDS) out[id] = [];
  for (const d of DOORS) {
    out[d.zones[0]].push(d.zones[1]);
    out[d.zones[1]].push(d.zones[0]);
  }
  for (const id of ZONE_IDS) out[id].sort((x, y) => zoneIndexOf(x) - zoneIndexOf(y));
  return out;
})();

/** Drzwi między strefami a i b (kolejność bez znaczenia) albo undefined, gdy strefy nie sąsiadują. */
export function doorBetween(a: ZoneId, b: ZoneId): Door | undefined {
  return DOORS.find((d) => (d.zones[0] === a && d.zones[1] === b) || (d.zones[0] === b && d.zones[1] === a));
}

/** Macierz sąsiedztwa 6 × 6 (kolejność ZONE_IDS): 1, gdy między strefami są drzwi, inaczej 0. */
export function adjacencyMatrix(): number[][] {
  return ZONE_IDS.map((a) => ZONE_IDS.map((b) => (a !== b && doorBetween(a, b) ? 1 : 0)));
}

/** Czy punkt leży w otworze drzwi (na płaszczyźnie ściany, z tolerancją tol metrów). */
export function isInDoorway(door: Door, p: Vec3, tol = 1e-6): boolean {
  for (let k = 0; k < 3; k++) {
    if (p[k] < door.min[k] - tol || p[k] > door.max[k] + tol) return false;
  }
  return true;
}

// ───────────────────────────── wektory ─────────────────────────────

export function vecAdd(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function vecSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function vecScale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}
/** Iloczyn skalarny = suma iloczynów współrzędnych. */
export function vecDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
/** Iloczyn wektorowy (kierunek prostopadły do obu). */
export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
/** Długość = pierwiastek z sumy kwadratów współrzędnych. */
export function vecLength(a: Vec3): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}
/** Odległość dwóch punktów = długość ich różnicy. */
export function vecDistance(a: Vec3, b: Vec3): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
/** Wektor o tym samym kierunku i długości 1. Wektor zerowy zostaje zerowy. */
export function vecNormalize(a: Vec3): Vec3 {
  const len = vecLength(a);
  return len > 0 ? [a[0] / len, a[1] / len, a[2] / len] : [0, 0, 0];
}
/** Punkt na odcinku a→b: a + u × (b − a); u = 0 daje a, u = 1 daje b. */
export function vecLerp(a: Vec3, b: Vec3, u: number): Vec3 {
  return [a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1]), a[2] + u * (b[2] - a[2])];
}

// ───────────────────────────── losowe punkty ─────────────────────────────

/** Punkt jednostajnie w pudełku: każda współrzędna = początek + losowy ułamek × długość. */
export function randomPointInBox(b: Box3, rng: Rng): Vec3 {
  return [
    b.min[0] + rng.float() * (b.max[0] - b.min[0]),
    b.min[1] + rng.float() * (b.max[1] - b.min[1]),
    b.min[2] + rng.float() * (b.max[2] - b.min[2]),
  ];
}

/**
 * Pudełko strefy pomniejszone o `margin` z każdej strony (np. żeby awatar nie ocierał się o ściany).
 * Gdy strefa jest za wąska na taki odstęp, na tej osi zostaje tylko jej środek.
 */
export function shrinkBox(b: Box3, margin: number): Box3 {
  const out = copyBox(b);
  for (let k = 0; k < 3; k++) {
    if (b.max[k] - b.min[k] > 2 * margin) {
      out.min[k] = b.min[k] + margin;
      out.max[k] = b.max[k] - margin;
    } else {
      const mid = (b.min[k] + b.max[k]) / 2;
      out.min[k] = mid;
      out.max[k] = mid;
    }
  }
  return out;
}

/** Punkt jednostajnie w strefie; `margin` (m) trzyma punkt z dala od ścian, podłogi i sufitu. */
export function randomPointInZone(id: ZoneId, rng: Rng, margin = 0): Vec3 {
  const box = ZONE_BOXES[zoneIndexOf(id)];
  return randomPointInBox(margin > 0 ? shrinkBox(box, margin) : box, rng);
}

/** Sumy narastające udziałów objętości — do wyboru strefy proporcjonalnie do objętości. */
const VOLUME_CUMULATIVE: number[] = (() => {
  const cum: number[] = [];
  let acc = 0;
  for (const v of ZONE_VOLUMES) {
    acc += v / STATION_VOLUME;
    cum.push(acc);
  }
  cum[cum.length - 1] = 1;
  return cum;
})();

/**
 * Punkt jednostajnie w całej Stacji.
 * Krok 1: wybierz strefę z szansą = objętość strefy / objętość Stacji.
 * Krok 2: wybierz punkt jednostajnie w tej strefie.
 * Strefy się nie nakładają, więc każdy metr sześcienny Stacji ma tę samą szansę.
 */
export function randomPointInStation(rng: Rng): Vec3 {
  const u = rng.float();
  let k = 0;
  while (k < VOLUME_CUMULATIVE.length - 1 && u >= VOLUME_CUMULATIVE[k]) k++;
  return randomPointInBox(ZONE_BOXES[k], rng);
}

/**
 * Punkt jednostajnie w Stacji metodą odrzucania: rzucaj w całe pudełko Stacji, aż trafisz w strefę.
 * Średnia liczba prób = objętość pudełka / objętość Stacji = 2400 / 1228 ≈ 1,95.
 */
export function randomPointInStationByRejection(rng: Rng): { point: Vec3; tries: number } {
  for (let tries = 1; ; tries++) {
    const p = randomPointInBox(STATION_BOX, rng);
    if (zoneIndexAt(p) >= 0) return { point: p, tries };
  }
}

/**
 * Punkt jednostajnie na powierzchni strefy (podłoga, sufit, cztery ściany — także ściany wspólne z sąsiadami).
 * Krok 1: wybierz ścianę z szansą = pole ściany / pole całej powierzchni. Krok 2: punkt jednostajnie na ścianie.
 */
export function randomPointOnZoneSurface(id: ZoneId, rng: Rng): Vec3 {
  const b = ZONE_BOXES[zoneIndexOf(id)];
  const size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  // ściana prostopadła do osi k ma pole = iloczyn dwóch pozostałych wymiarów; każda oś ma dwie takie ściany
  const faceArea = [size[1] * size[2], size[0] * size[2], size[0] * size[1]];
  // sześć ścian: [oś, czy górna], kolejno dolna i górna ściana każdej osi
  const faces: Array<[number, boolean]> = [
    [0, false], [0, true], [1, false], [1, true], [2, false], [2, true],
  ];
  const total = 2 * (faceArea[0] + faceArea[1] + faceArea[2]);
  let u = rng.float() * total;
  let chosen = faces[faces.length - 1]; // zostaje tylko przy błędzie zaokrągleń na samym końcu
  for (const face of faces) {
    if (u < faceArea[face[0]]) {
      chosen = face;
      break;
    }
    u -= faceArea[face[0]];
  }
  const [axis, high] = chosen;
  const p = randomPointInBox(b, rng);
  p[axis] = high ? b.max[axis] : b.min[axis];
  return p;
}

/** Punkt jednostajnie na podłodze strefy (y = 0). */
export function randomPointOnZoneFloor(id: ZoneId, rng: Rng): Vec3 {
  const b = ZONE_BOXES[zoneIndexOf(id)];
  return [b.min[0] + rng.float() * (b.max[0] - b.min[0]), b.min[1], b.min[2] + rng.float() * (b.max[2] - b.min[2])];
}

/** Wynik szacowania objętości rzucaniem punktów. */
export interface MonteCarloVolumes {
  /** Liczba rzuconych punktów. */
  n: number;
  /** Objętość pudełka, w które rzucamy (2400 m³). */
  boxVolume: number;
  /** Ile punktów trafiło w każdą strefę. */
  hits: Record<ZoneId, number>;
  /** Ile punktów trafiło poza Stację. */
  outside: number;
  /** Szacunek objętości strefy = objętość pudełka × trafienia w strefę / wszystkie punkty. */
  estimates: Record<ZoneId, number>;
  /** Szacunek objętości całej Stacji. */
  stationEstimate: number;
  /** Prawdziwe objętości (do pokazania obok). */
  truth: Record<ZoneId, number>;
}

/**
 * Monte Carlo (lekcje 2.12 i 5.24): rzuć n punktów jednostajnie w pudełko Stacji i policz trafienia.
 * szacunek objętości strefy = objętość pudełka × (trafienia w strefę / liczba punktów).
 * Błąd standardowy szacunku = objętość pudełka × pierwiastek z (udział × (1 − udział) / n).
 */
export function monteCarloVolumes(n: number, rng: Rng): MonteCarloVolumes {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Przestrzeń: liczba punktów musi być nieujemną liczbą całkowitą, dostałem ${n}`);
  const counts = new Array<number>(ZONE_IDS.length).fill(0);
  let outside = 0;
  const p: Vec3 = [0, 0, 0];
  const b = STATION_BOX;
  for (let i = 0; i < n; i++) {
    p[0] = b.min[0] + rng.float() * (b.max[0] - b.min[0]);
    p[1] = b.min[1] + rng.float() * (b.max[1] - b.min[1]);
    p[2] = b.min[2] + rng.float() * (b.max[2] - b.min[2]);
    const k = zoneIndexAt(p);
    if (k < 0) outside++;
    else counts[k]++;
  }
  const box = boxVolume(STATION_BOX);
  const hits = {} as Record<ZoneId, number>;
  const estimates = {} as Record<ZoneId, number>;
  const truth = {} as Record<ZoneId, number>;
  let inside = 0;
  ZONE_IDS.forEach((id, k) => {
    hits[id] = counts[k];
    estimates[id] = n > 0 ? (box * counts[k]) / n : NaN;
    truth[id] = ZONE_VOLUMES[k];
    inside += counts[k];
  });
  return { n, boxVolume: box, hits, outside, estimates, stationEstimate: n > 0 ? (box * inside) / n : NaN, truth };
}

// ───────────────────────────── losowe kierunki ─────────────────────────────

/**
 * Losowy kierunek (punkt na sferze jednostkowej), każdy równie prawdopodobny.
 * Sposób Archimedesa: wysokość z jest jednostajna od −1 do 1, kąt dookoła osi jednostajny od 0 do 2π;
 * promień okręgu na wysokości z = pierwiastek z (1 − z²). Pas sfery o danej grubości ma zawsze to samo pole,
 * więc jednostajne z daje jednostajny rozkład na sferze.
 */
export function randomUnitVector(rng: Rng): Vec3 {
  const z = 2 * rng.float() - 1;
  const angle = 2 * Math.PI * rng.float();
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return [r * Math.cos(angle), z, r * Math.sin(angle)];
}

/**
 * WADLIWY losowy kierunek (lekcja 4.17): kąt od bieguna jednostajny od 0 do π, kąt dookoła jednostajny.
 * Wygląda niewinnie, ale okręgi przy biegunach są krótkie, a dostają tyle samo punktów co równik —
 * punkty zagęszczają się przy biegunach (oś y). Nie używać do niczego poza pokazaniem błędu.
 */
export function randomUnitVectorNaive(rng: Rng): Vec3 {
  const polar = Math.PI * rng.float();
  const angle = 2 * Math.PI * rng.float();
  return [Math.sin(polar) * Math.cos(angle), Math.cos(polar), Math.sin(polar) * Math.sin(angle)];
}

/**
 * Punkt jednostajnie w kuli: losowy kierunek × promień × pierwiastek sześcienny z losowego ułamka.
 * Pierwiastek sześcienny, bo objętość kuli rośnie jak promień do potęgi 3 — bez niego punkty
 * zbijałyby się przy środku.
 */
export function randomPointInBall(center: Vec3, radius: number, rng: Rng): Vec3 {
  const dir = randomUnitVector(rng);
  const r = radius * Math.cbrt(rng.float());
  return [center[0] + r * dir[0], center[1] + r * dir[1], center[2] + r * dir[2]];
}

/**
 * Punkt jednostajnie w trójkącie abc: punkt = a + u × (b − a) + v × (c − a) dla losowych u, v;
 * gdy u + v > 1, punkt wypadł w „drugą połowę równoległoboku" — odbijamy go (u → 1 − u, v → 1 − v).
 */
export function randomPointInTriangle(a: Vec3, b: Vec3, c: Vec3, rng: Rng): Vec3 {
  let u = rng.float();
  let v = rng.float();
  if (u + v > 1) {
    u = 1 - u;
    v = 1 - v;
  }
  return [
    a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]),
    a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]),
    a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]),
  ];
}

/** Dwa wektory jednostkowe prostopadłe do kierunku d i do siebie (baza płaszczyzny „w poprzek" d). */
function perpendicularBasis(d: Vec3): [Vec3, Vec3] {
  // pomocnik: oś najmniej równoległa do d
  const helper: Vec3 = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = vecNormalize(vecCross(d, helper));
  const e2 = vecCross(d, e1);
  return [e1, e2];
}

/**
 * Kierunek skupiony wokół `mean` (rozkład von Misesa–Fishera na sferze; kierunek patrzenia, lekcja 12.9).
 * kappa = skupienie: 0 → kierunek całkiem losowy; im większe, tym ciaśniej wokół `mean`
 * (dla dużego kappa typowe odchylenie kąta ≈ 1 / pierwiastek z kappa radiana; kappa = 10 → ok. 18°).
 * Przepis (Wood 1994, w 3D dokładny):
 *   w = cosinus kąta od `mean` = 1 + ln(u + (1 − u) × e^(−2 × kappa)) / kappa,  u losowe z (0, 1],
 *   kąt dookoła `mean` jednostajny,
 *   kierunek = w × mean + pierwiastek z (1 − w²) × (cos kąta × e1 + sin kąta × e2).
 * `mean` nie musi mieć długości 1 (jest normalizowany); wektor zerowy daje kierunek całkiem losowy.
 */
export function randomVonMisesFisher(mean: Vec3, kappa: number, rng: Rng): Vec3 {
  if (!(kappa >= 0)) throw new Error(`Przestrzeń: skupienie kappa musi być nieujemne, dostałem ${kappa}`);
  const mu = vecNormalize(mean);
  if (kappa === 0 || (mu[0] === 0 && mu[1] === 0 && mu[2] === 0)) return randomUnitVector(rng);
  const u = 1 - rng.float();
  const w = Math.max(-1, Math.min(1, 1 + Math.log(u + (1 - u) * Math.exp(-2 * kappa)) / kappa));
  const angle = 2 * Math.PI * rng.float();
  const across = Math.sqrt(Math.max(0, 1 - w * w));
  const [e1, e2] = perpendicularBasis(mu);
  const c = across * Math.cos(angle);
  const s = across * Math.sin(angle);
  return [w * mu[0] + c * e1[0] + s * e2[0], w * mu[1] + c * e1[1] + s * e2[1], w * mu[2] + c * e1[2] + s * e2[2]];
}

/**
 * Oczekiwana długość średniej strzałki (średnia z wektorów jednostkowych) dla rozkładu von Misesa–Fishera
 * w 3D: długość = 1 / tgh(kappa) − 1 / kappa. 0 przy kappa = 0 (kierunki całkiem losowe), dąży do 1
 * przy rosnącym skupieniu. Dla bardzo małego kappa liczymy z przybliżenia kappa / 3 (wzór dokładny
 * odejmowałby dwie prawie równe, ogromne liczby).
 */
export function vonMisesFisherMeanLength(kappa: number): number {
  if (!(kappa >= 0)) throw new Error(`Przestrzeń: skupienie kappa musi być nieujemne, dostałem ${kappa}`);
  if (kappa < 1e-4) return kappa / 3;
  return 1 / Math.tanh(kappa) - 1 / kappa;
}

// ───────────────────────────── woksele ─────────────────────────────

/** Siatka sześciennych wokseli. Numer woksela = ix + nx × (iy + ny × iz). */
export interface VoxelGrid {
  /** Narożnik siatki o najmniejszych współrzędnych. */
  origin: Vec3;
  /** Bok jednego woksela (m). */
  size: number;
  /** Liczba wokseli wzdłuż osi [nx, ny, nz]. */
  dims: [number, number, number];
  /** Liczba wszystkich wokseli = nx × ny × nz. */
  count: number;
}

export interface VoxelGridOptions {
  /**
   * Przesunięcie siatki (m): granice wokseli leżą w bounds.min + offset + k × bok.
   * Do lekcji 5.18 — ta sama chmura w przesuniętej siatce daje inną mapę. Domyślnie [0, 0, 0].
   */
  offset?: Vec3;
  /** Obszar, który siatka ma przykryć. Domyślnie całe pudełko Stacji. */
  bounds?: Box3;
}

/**
 * Siatka wokseli o boku `size`, przykrywająca `bounds` (domyślnie Stację).
 * Gdy wymiar nie dzieli się przez bok, ostatnia warstwa wokseli wystaje poza obszar.
 */
export function makeVoxelGrid(size: number, options: VoxelGridOptions = {}): VoxelGrid {
  if (!(size > 0) || !Number.isFinite(size)) throw new Error(`Przestrzeń: bok woksela musi być dodatni, dostałem ${size}`);
  const bounds = options.bounds ?? STATION_BOX;
  const offset = options.offset ?? [0, 0, 0];
  const origin: Vec3 = [0, 0, 0];
  const dims: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    // przesunięcie sprowadzone do zakresu 0…bok; dodatnie przesunięcie wymaga dodatkowej warstwy z przodu
    const shift = ((offset[k] % size) + size) % size;
    origin[k] = shift > 1e-12 ? bounds.min[k] + shift - size : bounds.min[k];
    dims[k] = Math.max(1, Math.ceil((bounds.max[k] - origin[k]) / size - 1e-9));
  }
  return { origin, size, dims, count: dims[0] * dims[1] * dims[2] };
}

/**
 * Numer woksela, w którym leży punkt, albo −1 poza siatką.
 * Numer na osi = część całkowita z (współrzędna − początek siatki) / bok. Punkt na granicy dwóch wokseli
 * należy do dalszego; punkt na samej końcowej ścianie siatki — do ostatniego (jak w numpy.histogramdd).
 */
export function voxelIndex(grid: VoxelGrid, p: Vec3): number {
  const { origin, size, dims } = grid;
  let index = 0;
  let stride = 1;
  for (let k = 0; k < 3; k++) {
    let i = Math.floor((p[k] - origin[k]) / size);
    if (i === dims[k] && p[k] <= origin[k] + dims[k] * size) i = dims[k] - 1;
    if (i < 0 || i >= dims[k]) return -1;
    index += i * stride;
    stride *= dims[k];
  }
  return index;
}

/** Numery woksela na osiach [ix, iy, iz]. */
export function voxelCoords(grid: VoxelGrid, index: number): [number, number, number] {
  const [nx, ny] = grid.dims;
  const ix = index % nx;
  const iy = Math.floor(index / nx) % ny;
  const iz = Math.floor(index / (nx * ny));
  return [ix, iy, iz];
}

/** Środek woksela. */
export function voxelCenter(grid: VoxelGrid, index: number): Vec3 {
  const c = voxelCoords(grid, index);
  return [0, 1, 2].map((k) => grid.origin[k] + (c[k] + 0.5) * grid.size) as Vec3;
}

/** Pudełko woksela. */
export function voxelBox(grid: VoxelGrid, index: number): Box3 {
  const c = voxelCoords(grid, index);
  const min = [0, 1, 2].map((k) => grid.origin[k] + c[k] * grid.size) as Vec3;
  return { min, max: [min[0] + grid.size, min[1] + grid.size, min[2] + grid.size] };
}

/**
 * Ile punktów wpadło do każdego woksela (albo suma ich wag, gdy podano `weights` — np. 1 / liczba
 * próbek sesji, żeby każda sesja ważyła tyle samo). Punkty poza siatką są pomijane.
 */
export function countInVoxels(grid: VoxelGrid, points: readonly Vec3[], weights?: ArrayLike<number>): Float64Array {
  if (weights && weights.length !== points.length) throw new Error('Przestrzeń: wag musi być tyle, ile punktów');
  const counts = new Float64Array(grid.count);
  for (let i = 0; i < points.length; i++) {
    const v = voxelIndex(grid, points[i]);
    if (v >= 0) counts[v] += weights ? weights[i] : 1;
  }
  return counts;
}

/**
 * Jaka część objętości każdego woksela leży w Stacji (0…1): suma części wspólnych woksela ze strefami
 * / objętość woksela. Woksele przy ścianach mają mniej niż 1 — mniej „miejsca" na zdarzenia (efekt brzegu).
 */
export function voxelStationFraction(grid: VoxelGrid): Float64Array {
  const out = new Float64Array(grid.count);
  const volume = grid.size * grid.size * grid.size;
  for (let v = 0; v < grid.count; v++) {
    const box = voxelBox(grid, v);
    let inside = 0;
    for (const zone of ZONE_BOXES) inside += boxIntersectionVolume(box, zone);
    out[v] = inside / volume;
  }
  return out;
}

/** Numer strefy w środku każdego woksela (−1, gdy środek leży poza Stacją). */
export function voxelZoneIndex(grid: VoxelGrid): Int8Array {
  const out = new Int8Array(grid.count);
  for (let v = 0; v < grid.count; v++) out[v] = zoneIndexAt(voxelCenter(grid, v));
  return out;
}

// ───────────────────────────── rozmieszczenia sond ─────────────────────────────

/** Środki komórek regularnej siatki perAxis = [nx, ny, nz] w pudełku (nx × ny × nz punktów). */
export function gridPointsInBox(box: Box3, perAxis: [number, number, number]): Vec3[] {
  const [nx, ny, nz] = perAxis;
  const out: Vec3[] = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        out.push([
          box.min[0] + ((ix + 0.5) / nx) * (box.max[0] - box.min[0]),
          box.min[1] + ((iy + 0.5) / ny) * (box.max[1] - box.min[1]),
          box.min[2] + ((iz + 0.5) / nz) * (box.max[2] - box.min[2]),
        ]);
      }
    }
  }
  return out;
}

/** Siatka z drganiem (jittered / stratified): pudełko dzielimy na komórki i w każdej losujemy JEDEN punkt. */
export function jitteredPointsInBox(box: Box3, perAxis: [number, number, number], rng: Rng): Vec3[] {
  const [nx, ny, nz] = perAxis;
  const out: Vec3[] = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        out.push([
          box.min[0] + ((ix + rng.float()) / nx) * (box.max[0] - box.min[0]),
          box.min[1] + ((iy + rng.float()) / ny) * (box.max[1] - box.min[1]),
          box.min[2] + ((iz + rng.float()) / nz) * (box.max[2] - box.min[2]),
        ]);
      }
    }
  }
  return out;
}

/**
 * Odwrócenie cyfr (radical inverse): zapisz numer w systemie o podstawie `base` i przepisz cyfry
 * w odwrotnej kolejności za przecinkiem. Podstawa 2: 1 → 0,1₂ = 0,5; 2 → 0,01₂ = 0,25; 3 → 0,11₂ = 0,75.
 */
export function radicalInverse(index: number, base: number): number {
  let result = 0;
  let digitValue = 1 / base;
  let n = index;
  while (n > 0) {
    result += (n % base) * digitValue;
    n = Math.floor(n / base);
    digitValue /= base;
  }
  return result;
}

/**
 * Ciąg Haltona w 3D (podstawy 2, 3, 5) przeskalowany do pudełka: punkt numer i ma współrzędne
 * (odwrócenie cyfr i w podstawie 2, w podstawie 3, w podstawie 5). Kolejne punkty wypełniają luki
 * między poprzednimi — pokrycie równiejsze niż losowe.
 * `skip` — od którego numeru zacząć; domyślnie 1, bo punkt numer 0 to sam narożnik pudełka.
 * Różnica względem scipy.stats.qmc.Halton(d=3, scramble=False): scipy zaczyna od numeru 0 (skip = 0).
 */
export function haltonPointsInBox(box: Box3, count: number, skip = 1): Vec3[] {
  const out: Vec3[] = [];
  const bases = [2, 3, 5];
  for (let i = 0; i < count; i++) {
    const p = [0, 1, 2].map((k) => box.min[k] + radicalInverse(i + skip, bases[k]) * (box.max[k] - box.min[k])) as Vec3;
    out.push(p);
  }
  return out;
}

export interface PoissonDiskOptions {
  /** Najwięcej punktów (domyślnie bez limitu). */
  maxPoints?: number;
  /** Po tylu nieudanych próbach z rzędu kończymy — pudełko jest „pełne". Domyślnie 500. */
  maxFailures?: number;
}

/**
 * „Dysk Poissona" (szum niebieski) metodą rzucania strzałek: losuj punkt w pudełku; przyjmij go tylko wtedy,
 * gdy żaden przyjęty punkt nie leży bliżej niż `minDistance`; kończ po `maxFailures` porażkach z rzędu.
 * Do sprawdzania sąsiadów używamy siatki pomocniczej o boku minDistance / √3 (w komórce mieści się
 * najwyżej jeden punkt), więc koszt rośnie liniowo z liczbą punktów.
 */
export function poissonDiskPointsInBox(box: Box3, minDistance: number, rng: Rng, options: PoissonDiskOptions = {}): Vec3[] {
  if (!(minDistance > 0)) throw new Error(`Przestrzeń: odstęp musi być dodatni, dostałem ${minDistance}`);
  const maxPoints = options.maxPoints ?? Infinity;
  const maxFailures = options.maxFailures ?? 500;
  const cell = minDistance / Math.sqrt(3);
  const dims = [0, 1, 2].map((k) => Math.max(1, Math.ceil((box.max[k] - box.min[k]) / cell)));
  const occupant = new Int32Array(dims[0] * dims[1] * dims[2]).fill(-1);
  const out: Vec3[] = [];
  const cellOf = (p: Vec3, k: number) => Math.min(dims[k] - 1, Math.floor((p[k] - box.min[k]) / cell));
  const minSq = minDistance * minDistance;
  let failures = 0;
  while (out.length < maxPoints && failures < maxFailures) {
    const p = randomPointInBox(box, rng);
    const c = [cellOf(p, 0), cellOf(p, 1), cellOf(p, 2)];
    let ok = true;
    // sąsiad bliżej niż minDistance może leżeć najwyżej 2 komórki dalej (bo minDistance = √3 × bok < 2 × bok)
    for (let dz = -2; dz <= 2 && ok; dz++) {
      const z = c[2] + dz;
      if (z < 0 || z >= dims[2]) continue;
      for (let dy = -2; dy <= 2 && ok; dy++) {
        const y = c[1] + dy;
        if (y < 0 || y >= dims[1]) continue;
        for (let dx = -2; dx <= 2 && ok; dx++) {
          const x = c[0] + dx;
          if (x < 0 || x >= dims[0]) continue;
          const j = occupant[x + dims[0] * (y + dims[1] * z)];
          if (j >= 0) {
            const q = out[j];
            const d0 = p[0] - q[0];
            const d1 = p[1] - q[1];
            const d2 = p[2] - q[2];
            if (d0 * d0 + d1 * d1 + d2 * d2 < minSq) ok = false;
          }
        }
      }
    }
    if (ok) {
      occupant[c[0] + dims[0] * (c[1] + dims[1] * c[2])] = out.length;
      out.push(p);
      failures = 0;
    } else {
      failures++;
    }
  }
  return out;
}

// ───────────────────────────── pola skalarne ─────────────────────────────

/**
 * Pole skalarne: dla każdego punktu Stacji jedna liczba (obciążenie, temperatura „gorącego punktu"…).
 * Pole nie może zapamiętywać przekazanej tablicy punktu — fieldMeanInBox podaje tę samą tablicę wiele razy.
 */
export type ScalarField = (p: Vec3) => number;

export interface RenderLoadOptions {
  /**
   * O ile rośnie obciążenie Areny od wejścia (od strony Tunelu, z = −4) do tylnej ściany (z = −10):
   * obciążenie = obciążenie Areny × (1 + depthGain × głębokość / głębokość Areny). Domyślnie 0,5:
   * przy wejściu 1,6, przy tylnej ścianie 2,4, średnio w Arenie 2,0.
   */
  depthGain?: number;
}

/**
 * Obciążenie renderowania w punkcie (ile razy dłużej niż w Holu rysuje się klatka):
 * poza Areną — stałe obciążenie strefy z defaults.ts; w Arenie rośnie liniowo w głąb; poza Stacją 0.
 * Czas klatki = 12,5 ms × to obciążenie × mnożnik sprzętu.
 */
export function renderLoadField(options: RenderLoadOptions = {}): ScalarField {
  const depthGain = options.depthGain ?? 0.5;
  const arena = ZONE_BOXES[zoneIndexOf('arena')];
  const arenaDepth = arena.max[2] - arena.min[2];
  const arenaIndex = zoneIndexOf('arena');
  return (p) => {
    const k = zoneIndexAt(p);
    if (k < 0) return 0;
    const load = ZONES[k].load;
    if (k !== arenaIndex) return load;
    const depth = (arena.max[2] - p[2]) / arenaDepth; // 0 przy wejściu, 1 przy tylnej ścianie
    return load * (1 + depthGain * depth);
  };
}

export interface HotspotOptions {
  /** Środek gorącego punktu. */
  center: Vec3;
  /** Promień (m): dalej niż promień pole równa się tłu. */
  radius: number;
  /** Wysokość garbu w środku (ponad tło). */
  peak: number;
  /** Tło — wartość daleko od gorącego punktu. Domyślnie 0. */
  base?: number;
}

/**
 * „Gorący punkt": gładki garb o zadanym promieniu.
 * wartość = tło + szczyt × (1 − (odległość / promień)²)²  dla odległości < promień, dalej samo tło.
 * W środku: tło + szczyt; na brzegu kuli garb gładko schodzi do zera (bez skoku).
 */
export function hotspotField(options: HotspotOptions): ScalarField {
  const { center, radius, peak } = options;
  const base = options.base ?? 0;
  if (!(radius > 0)) throw new Error(`Przestrzeń: promień gorącego punktu musi być dodatni, dostałem ${radius}`);
  const r2 = radius * radius;
  return (p) => {
    const dx = p[0] - center[0];
    const dy = p[1] - center[1];
    const dz = p[2] - center[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r2) return base;
    const s = 1 - d2 / r2;
    return base + peak * s * s;
  };
}

/**
 * „Masa" garbu (całka garbu po całej kuli, bez tła) = szczyt × 32π × promień³ / 105
 * (≈ 0,957 × promień³ × szczyt). Prawdziwa, gdy cała kula leży w obszarze, po którym liczymy.
 */
export function hotspotIntegral(peak: number, radius: number): number {
  return (peak * 32 * Math.PI * radius * radius * radius) / 105;
}

/** Pole liniowe: wartość = base + gradient[0] × x + gradient[1] × y + gradient[2] × z. */
export function linearField(base: number, gradient: Vec3): ScalarField {
  return (p) => base + gradient[0] * p[0] + gradient[1] * p[1] + gradient[2] * p[2];
}

export interface WaveOptions {
  /** Oś fali: 0 = x, 1 = y, 2 = z. */
  axis: 0 | 1 | 2;
  /** Długość fali (m) — odległość między sąsiednimi grzbietami. */
  wavelength: number;
  /** Amplituda (wysokość grzbietu ponad poziom średni). */
  amplitude: number;
  /** Przesunięcie fazy (m). Domyślnie 0. */
  phase?: number;
}

/** Fala wzdłuż jednej osi: amplituda × sin(2π × (współrzędna − faza) / długość fali). Do aliasingu w przestrzeni. */
export function waveField(options: WaveOptions): ScalarField {
  const { axis, wavelength, amplitude } = options;
  const phase = options.phase ?? 0;
  if (!(wavelength > 0)) throw new Error(`Przestrzeń: długość fali musi być dodatnia, dostałem ${wavelength}`);
  return (p) => amplitude * Math.sin((2 * Math.PI * (p[axis] - phase)) / wavelength);
}

/** Suma pól: wartość w punkcie = suma wartości wszystkich pól. */
export function sumFields(...fields: ScalarField[]): ScalarField {
  return (p) => {
    let total = 0;
    for (const f of fields) total += f(p);
    return total;
  };
}

/** Wartości pola w podanych punktach (np. w sondach). */
export function fieldAtPoints(field: ScalarField, points: readonly Vec3[]): Float64Array {
  const out = new Float64Array(points.length);
  for (let i = 0; i < points.length; i++) out[i] = field(points[i]);
  return out;
}

/** Wartość pola w środku każdego woksela. */
export function fieldOnVoxels(grid: VoxelGrid, field: ScalarField): Float64Array {
  const out = new Float64Array(grid.count);
  for (let v = 0; v < grid.count; v++) out[v] = field(voxelCenter(grid, v));
  return out;
}

/**
 * Średnia pola w pudełku metodą środków komórek: podziel pudełko na cells × cells × cells komórek,
 * weź wartość w środku każdej i uśrednij. Dla pola liniowego wynik jest dokładny; dla gładkich pól
 * błąd maleje jak 1 / cells². To „prawda" do porównania z szacunkiem z losowych sond.
 */
export function fieldMeanInBox(field: ScalarField, box: Box3, cells = 24): number {
  if (!Number.isInteger(cells) || cells < 1) throw new Error(`Przestrzeń: liczba komórek musi być dodatnią liczbą całkowitą, dostałem ${cells}`);
  let total = 0;
  const p: Vec3 = [0, 0, 0];
  for (let iz = 0; iz < cells; iz++) {
    p[2] = box.min[2] + ((iz + 0.5) / cells) * (box.max[2] - box.min[2]);
    for (let iy = 0; iy < cells; iy++) {
      p[1] = box.min[1] + ((iy + 0.5) / cells) * (box.max[1] - box.min[1]);
      for (let ix = 0; ix < cells; ix++) {
        p[0] = box.min[0] + ((ix + 0.5) / cells) * (box.max[0] - box.min[0]);
        total += field(p);
      }
    }
  }
  return total / (cells * cells * cells);
}

/** Całka pola po strefie = średnia pola w strefie × objętość strefy (np. oczekiwana liczba zdarzeń). */
export function fieldIntegralInZone(field: ScalarField, id: ZoneId, cells = 24): number {
  const k = zoneIndexOf(id);
  return fieldMeanInBox(field, ZONE_BOXES[k], cells) * ZONE_VOLUMES[k];
}
