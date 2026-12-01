/**
 * Geometria Stacji: pytania o strefy i punkty startowe. Same dane (położenia, rozmiary, obciążenia)
 * leżą w defaults.ts.
 */
import { HARDWARE, SPAWN_POINTS, ZONES, type HardwareClass, type HardwareIndex, type SpawnPoint, type Vec3, type Zone, type ZoneId } from './defaults';

/** Strefa o podanym identyfikatorze. */
export function zoneById(id: ZoneId): Zone {
  const zone = ZONES.find((z) => z.id === id);
  if (!zone) throw new Error(`Stacja: nieznana strefa ${String(id)}`);
  return zone;
}

/** Narożniki strefy: najmniejsze i największe współrzędne. */
export function zoneBounds(zone: Zone): { min: Vec3; max: Vec3 } {
  const [cx, cy, cz] = zone.center;
  const [sx, sy, sz] = zone.size;
  return { min: [cx - sx / 2, cy - sy / 2, cz - sz / 2], max: [cx + sx / 2, cy + sy / 2, cz + sz / 2] };
}

/** Objętość strefy = szerokość × wysokość × głębokość. */
export function zoneVolume(zone: Zone): number {
  return zone.size[0] * zone.size[1] * zone.size[2];
}

/** Czy punkt leży w strefie (ściany i podłoga wliczone). */
export function zoneContains(zone: Zone, p: Vec3): boolean {
  const { min, max } = zoneBounds(zone);
  return p[0] >= min[0] && p[0] <= max[0] && p[1] >= min[1] && p[1] <= max[1] && p[2] >= min[2] && p[2] <= max[2];
}

/** Strefa, w której leży punkt, albo undefined, gdy punkt jest poza Stacją. */
export function zoneAt(p: Vec3): Zone | undefined {
  return ZONES.find((z) => zoneContains(z, p));
}

/** Punkty startowe leżące w strefie. */
export function spawnPointsIn(zone: ZoneId): SpawnPoint[] {
  return SPAWN_POINTS.filter((s) => s.zone === zone);
}

/** Opis klasy sprzętu dla numeru zapisanego w danych (0 = słaby, 1 = średni, 2 = mocny). */
export function hardwareClass(index: number): HardwareClass {
  const hw = HARDWARE[index as HardwareIndex];
  if (!hw) throw new Error(`Stacja: nieznana klasa sprzętu ${index}`);
  return hw;
}
