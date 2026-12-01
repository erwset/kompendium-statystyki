/**
 * Lekcja 2.12 — stałe przebiegu i czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Geometria Stacji (sześć stref-prostopadłościanów i obrys 20 × 6 × 20 m) pochodzi ze src/world.
 * Szansa trafienia losowego punktu w strefę = objętość strefy / objętość obrysu — nic tu nie zależy
 * od ziarna. Z losowania są tylko punkty: 1 000 sond w obrysie (krok 4), 10 000 punktów w Arenie
 * (krok 5) i 20 światów po 10 000 punktów (kroki 6–7, potomkowie jednego strumienia).
 */
import type { Env } from '../../engine/types';
import { frequencyStandardError } from '../../stats/prob';
import type { Rng } from '../../stats/rng';
import {
  STATION_BOX,
  ZONES,
  ZONE_IDS,
  boxContains,
  boxVolume,
  generateTrajectory,
  randomPointInBox,
  randomPointInZone,
  vecDistance,
  zoneBox,
  zoneFloorArea,
  zoneIndexAt,
  zoneIndexOf,
  zoneVolume,
  type Box3,
  type Vec3,
  type ZoneId,
} from '../../world';

// ───────────────────────────── geometria (ze src/world) ─────────────────────────────

/** Obrys Stacji: najmniejsze pudełko obejmujące wszystkie strefy. */
export const BOX: Box3 = STATION_BOX;
/** Wymiary obrysu [szerokość, wysokość, głębokość] w metrach. */
export const BOX_SIZE: Vec3 = [0, 1, 2].map((k) => BOX.max[k] - BOX.min[k]) as Vec3;
/** Objętość obrysu (m³). */
export const BOX_VOL = boxVolume(BOX);
/** Pole obrysu na mapie z góry (m²) = szerokość × głębokość. */
export const BOX_FLOOR = BOX_SIZE[0] * BOX_SIZE[2];
/** Wysokość obrysu (m). */
export const BOX_H = BOX_SIZE[1];

export const ZONE_COUNT = ZONES.length;
export const NAMES: string[] = ZONES.map((z) => z.name);
/** Objętość każdej strefy (m³), w kolejności ZONES. */
export const VOL: number[] = ZONES.map(zoneVolume);
/** Pole podłogi każdej strefy (m²) — jej udział na mapie z góry. */
export const FLOOR: number[] = ZONES.map((z) => zoneFloorArea(z.id));
/** Wysokość każdej strefy (m). */
export const HEIGHT: number[] = ZONES.map((z) => z.size[1]);
/** Łączna objętość stref (m³). */
export const ZONES_VOL = VOL.reduce((a, b) => a + b, 0);
/** Pudełka stref. */
export const BOXES: Box3[] = ZONE_IDS.map((id) => zoneBox(id));

export const idx = (id: ZoneId): number => zoneIndexOf(id);
export const ARENA = idx('arena');
export const HOL = idx('hol');
export const GALERIA = idx('galeria');
export const TARAS = idx('taras');
export const TUNEL = idx('tunel');

/** Szansa trafienia losowego punktu obrysu w strefę k = objętość strefy / objętość obrysu. */
export const volShare = (k: number): number => VOL[k] / BOX_VOL;
/** Udział strefy k na mapie z góry = pole podłogi / pole obrysu. */
export const mapShare = (k: number): number => FLOOR[k] / BOX_FLOOR;
/** Szansa trafienia w jakąkolwiek strefę. */
export const IN_ZONES = ZONES_VOL / BOX_VOL;
/** Udział strefy k w objętości samych stref. */
export const zonesShare = (k: number): number => VOL[k] / ZONES_VOL;

// ───────────────────────────── kształt bez wzoru: zasięg dwóch głośników ─────────────────────────────

/** Środki kul zasięgu dwóch głośników w Arenie (m) i ich promień. */
export const SPEAKERS: [Vec3, Vec3] = [
  [1, 3, -7],
  [5, 3, -7],
];
export const RADIUS = 3;
/** Odległość między głośnikami (m). */
export const SPK_DIST = vecDistance(SPEAKERS[0], SPEAKERS[1]);
/** Objętość kuli = 4/3 × π × promień³. */
export const ballVolume = (r: number): number => (4 / 3) * Math.PI * r ** 3;
/** Objętość soczewki — części wspólnej dwóch kul o promieniu r i środkach odległych o d (wzór geometrii). */
export const lensVolume = (r: number, d: number): number => (d >= 2 * r ? 0 : (Math.PI * (4 * r + d) * (2 * r - d) ** 2) / 12);
export const BALL_VOL = ballVolume(RADIUS);
export const LENS_VOL = lensVolume(RADIUS, SPK_DIST);
/** Objętość zasięgu (suma kul) — prawda do porównania z Monte Carlo. */
export const SPK_TRUE = 2 * BALL_VOL - LENS_VOL;
/** Czy punkt jest bliżej niż promień od któregoś głośnika. */
export const inRange = (p: Vec3): boolean => vecDistance(p, SPEAKERS[0]) <= RADIUS || vecDistance(p, SPEAKERS[1]) <= RADIUS;

// ───────────────────────────── przebieg ─────────────────────────────

/** Krok 4: liczba sond rzuconych w obrys. */
export const N_THROW = 1000;
/** Krok 5: liczba punktów w Arenie. */
export const N_SPK = 10_000;
/** Kroki 6–7: liczba światów i największa liczba punktów w świecie. */
export const WORLDS = 20;
export const N_MIN = 100;
export const N_MAX = 10_000;
/** Krok 6: liczby punktów, przy których mierzymy lejek (druga jest 4 razy większa). */
export const FUNNEL_N: [number, number] = [1000, 4000];
/** Zasięg błędu „w 19 z 20 powtórzeń” = tyle typowych rozrzutów częstości. */
export const SE_MULT = 2;
export const COVER = { k: 19, of: 20 };
/** Krok 7: żądany błąd (ułamek, czyli 1 punkt procentowy). */
export const TARGET_ERR = 0.01;
/** Krok 7 i Tunel: żądany błąd jako część objętości małej strefy (±10%). */
export const SMALL_REL = 0.1;
/** Predykcja kroku 3: typ trafiony, gdy najwyżej tyle punktów procentowych od prawdy; bliski — gdy najwyżej tyle. */
export const GUESS_HIT = 1;
export const GUESS_NEAR = 4;

/** Zasięg błędu częstości (19 z 20 powtórzeń) = 2 × pierwiastek z (p × (1 − p) / n). */
export const errReach = (p: number, n: number): number => SE_MULT * frequencyStandardError(p, n);
/** Ile punktów potrzeba, żeby zasięg błędu spadł do `err`: 4 × p × (1 − p) / err². */
export const neededPoints = (p: number, err: number): number => (SE_MULT * SE_MULT * p * (1 - p)) / (err * err);
/** Błąd w punktach procentowych zaokrąglony do jednego miejsca (tak, jak go podaje tekst: „2,6”). */
export const pp1 = (x: number): number => Math.round(x * 1000) / 10;

export const ARENA_P = volShare(ARENA);
/** Krok 7: zasięg błędu przy 1 000 punktów w punktach procentowych, zaokrąglony („2,6”). */
export const ERR1000_PP = pp1(errReach(ARENA_P, FUNNEL_N[0]));
/** Reguła „4 razy więcej → 2 razy mniejszy błąd”: 1 000 × (2,6 / 1)². */
export const NEED_ROUGH = FUNNEL_N[0] * (ERR1000_PP / (TARGET_ERR * 100)) ** 2;
/** Dokładny rachunek: 4 × 0,21 × 0,79 / 0,01². */
export const NEED_EXACT = Math.round(neededPoints(ARENA_P, TARGET_ERR));
/** Tunel: ±10% jego objętości. */
export const TUNNEL_P = volShare(TUNEL);
export const NEED_TUNNEL = Math.round(neededPoints(TUNNEL_P, SMALL_REL * TUNNEL_P));

/** Krok 7: wartości suwaka liczby punktów (z dokładną odpowiedzią). */
export const N_SLIDER: number[] = [1000, 2000, 3000, 4000, 5000, NEED_EXACT, 8000, N_MAX].sort((a, b) => a - b);

/** Miejsca pomiaru w każdym świecie: rozłożone równo w skali logarytmicznej plus wszystkie liczby z tekstów. */
export const CHECKS: number[] = (() => {
  const set = new Set<number>([...FUNNEL_N, ...N_SLIDER, N_MIN, N_MAX]);
  const k = 60;
  for (let j = 0; j <= k; j++) set.add(Math.round(N_MIN * (N_MAX / N_MIN) ** (j / k)));
  return [...set].sort((a, b) => a - b);
})();
export const checkIndex = (n: number): number => CHECKS.indexOf(n);

/** Strumienie losowania. */
export const S_PROBE = 1;
export const S_THROW = 2;
export const S_SPK = 3;
export const S_WORLDS = 4;
export const S_SANDBOX = 10;
export const S_AVATARS = 11;
export const S_TRAP = 20;
export const S_TASK = 30;

/** Kolejność kroków (id); teksty liczą numery kroków z tej listy. */
export const STEP_ORDER = ['jedna', 'szansa', 'mapa', 'rzut', 'glosniki', 'dokladnosc', 'ile'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── losowanie punktów ─────────────────────────────

/** n punktów jednostajnie w pudełku: [x0, y0, z0, x1, y1, z1, …]. */
export function pointsInBox(n: number, box: Box3, rng: Rng): Float64Array {
  const out = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    const p = randomPointInBox(box, rng);
    out[3 * i] = p[0];
    out[3 * i + 1] = p[1];
    out[3 * i + 2] = p[2];
  }
  return out;
}

/** Generator „najpierw losowa strefa (każda z szansą 1/6), potem punkt w niej” (pułapka 3). */
export function pointsZoneFirst(n: number, rng: Rng): Float64Array {
  const out = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    const k = Math.min(ZONE_COUNT - 1, Math.floor(rng.float() * ZONE_COUNT));
    const p = randomPointInZone(ZONE_IDS[k], rng);
    out[3 * i] = p[0];
    out[3 * i + 1] = p[1];
    out[3 * i + 2] = p[2];
  }
  return out;
}

/** Długość jednej trajektorii awatara (s) i odstęp próbek pozycji (s) — pułapka 2 i piaskownica. */
export const AVATAR_TRACK = { duration: 600, dt: 2 };
/** Najwięcej próbek pozycji awatarów (trajektorie są droższe od punktów jednostajnych). */
export const AVATAR_MAX = 20_000;

/** n próbek pozycji awatarów: kolejne trajektorie z generatora ruchu, próbka co AVATAR_TRACK.dt sekund. */
export function avatarPoints(n: number, rng: Rng): Float64Array {
  const out = new Float64Array(3 * n);
  let i = 0;
  while (i < n) {
    const tr = generateTrajectory({ duration: AVATAR_TRACK.duration, dt: AVATAR_TRACK.dt }, rng.fork());
    for (let j = 0; j < tr.positions.length && i < n; j++, i++) {
      out[3 * i] = tr.positions[j][0];
      out[3 * i + 1] = tr.positions[j][1];
      out[3 * i + 2] = tr.positions[j][2];
    }
  }
  return out;
}

export const pointAt = (pts: ArrayLike<number>, i: number): Vec3 => [pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]];
export const countOf = (pts: ArrayLike<number>): number => Math.floor(pts.length / 3);

/** Numer strefy każdego punktu (−1 poza strefami). */
export function zonesOf(pts: ArrayLike<number>, n = countOf(pts)): Int8Array {
  const out = new Int8Array(n);
  for (let i = 0; i < n; i++) out[i] = zoneIndexAt(pointAt(pts, i));
  return out;
}

/** Liczba punktów w każdej strefie (indeks ZONE_COUNT = poza strefami). */
export function zoneCounts(zones: ArrayLike<number>, n = zones.length): number[] {
  const out = new Array<number>(ZONE_COUNT + 1).fill(0);
  for (let i = 0; i < n; i++) out[zones[i] < 0 ? ZONE_COUNT : zones[i]] += 1;
  return out;
}

/** Ile z pierwszych n punktów jest w zasięgu głośników. */
export function rangeHits(pts: ArrayLike<number>, n = countOf(pts)): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (inRange(pointAt(pts, i))) k += 1;
  return k;
}

/**
 * Światy kroków 6–7: każdy świat rzuca N_MAX punktów w obrys i zapisuje, ile z pierwszych n trafiło w Arenę,
 * dla każdego n z CHECKS. Wynik: tablica WORLDS × CHECKS.length (wiersz = świat).
 */
export function drawWorlds(env: Env, worlds = WORLDS, nMax = N_MAX, checks: readonly number[] = CHECKS, stream = S_WORLDS): Int32Array {
  const root = env.rng(stream);
  const out = new Int32Array(worlds * checks.length);
  const arena = BOXES[ARENA];
  // to samo co boxContains(arena, randomPointInBox(BOX, r)), bez tworzenia tablicy dla każdego punktu
  const [x0, y0, z0] = BOX.min;
  const [sx, sy, sz] = BOX_SIZE;
  const p: Vec3 = [0, 0, 0];
  for (let w = 0; w < worlds; w++) {
    const r = root.fork();
    let hits = 0;
    let c = 0;
    for (let i = 1; i <= nMax; i++) {
      p[0] = x0 + r.float() * sx;
      p[1] = y0 + r.float() * sy;
      p[2] = z0 + r.float() * sz;
      if (boxContains(arena, p)) hits += 1;
      while (c < checks.length && checks[c] === i) out[w * checks.length + c++] = hits;
    }
  }
  return out;
}

/** Częstość trafień w Arenę świata w przy n-tym miejscu pomiaru. */
export const worldShare = (worlds: Int32Array, w: number, c: number, checks: readonly number[] = CHECKS): number => worlds[w * checks.length + c] / checks[c];

/** Ile światów mieści się w pasie prawda ± zasięg przy miejscu pomiaru c (porównanie na liczbach całkowitych trafień). */
export function worldsInside(worlds: Int32Array, c: number, p: number, reach: number, count = WORLDS, checks: readonly number[] = CHECKS): number {
  const n = checks[c];
  let k = 0;
  for (let w = 0; w < count; w++) if (Math.abs(worlds[w * checks.length + c] - p * n) <= reach * n + 1e-9) k += 1;
  return k;
}

/** Ocena typu w punktach procentowych względem prawdy (ułamek), na całych punktach procentowych. */
export function guessVerdict(guessPct: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const miss = Math.abs(guessPct - truth * 100);
  return miss <= GUESS_HIT + 1e-9 ? 'trafione' : miss <= GUESS_NEAR + 1e-9 ? 'blisko' : 'daleko';
}
