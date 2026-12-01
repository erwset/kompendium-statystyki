import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  CRASH_CHANCE,
  FRAME_FACTOR,
  HARDWARE,
  HARDWARE_SHARES,
  HARDWARE_SHARES_TWO,
  HOURLY_RHYTHM,
  SPAWN_POINTS,
  WEEKLY_RHYTHM,
  ZONES,
  hardwareClass,
  randomSpawnPoint,
  spawnChance,
  spawnPointsIn,
  zoneAt,
  zoneBounds,
  zoneById,
  zoneContains,
  zoneFrameMs,
  zoneVolume,
} from '../../src/world';
import { seShare } from './helpers';

describe('Stacja: strefy', () => {
  it('ma sześć stref o dodatnich rozmiarach i obciążeniach, stojących na podłodze', () => {
    expect(ZONES.map((z) => z.id)).toEqual(['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena']);
    for (const z of ZONES) {
      expect(z.size.every((s) => s > 0)).toBe(true);
      expect(z.load).toBeGreaterThan(0);
      expect(zoneBounds(z).min[1]).toBe(0);
      expect(zoneById(z.id)).toBe(z);
    }
  });

  it('strefy się nie nakładają', () => {
    for (let a = 0; a < ZONES.length; a++) {
      for (let b = a + 1; b < ZONES.length; b++) {
        const A = zoneBounds(ZONES[a]);
        const B = zoneBounds(ZONES[b]);
        // wspólna część wnętrz istnieje tylko, gdy zakresy zachodzą na siebie na WSZYSTKICH trzech osiach
        const overlap = [0, 1, 2].every((k) => Math.min(A.max[k], B.max[k]) - Math.max(A.min[k], B.min[k]) > 1e-9);
        expect(overlap, `${ZONES[a].id} × ${ZONES[b].id}`).toBe(false);
      }
    }
  });

  it('Arena jest największa i najbardziej obciążona, Tunel najmniejszy', () => {
    const byVolume = [...ZONES].sort((a, b) => zoneVolume(b) - zoneVolume(a));
    expect(byVolume[0].id).toBe('arena');
    expect(byVolume[byVolume.length - 1].id).toBe('tunel');
    expect([...ZONES].sort((a, b) => b.load - a.load)[0].id).toBe('arena');
    expect(zoneVolume(zoneById('arena'))).toBe(14 * 6 * 6);
  });

  it('Tunel styka się z Holem i z Areną', () => {
    const tunel = zoneBounds(zoneById('tunel'));
    expect(tunel.max[2]).toBe(zoneBounds(zoneById('hol')).min[2]);
    expect(tunel.min[2]).toBe(zoneBounds(zoneById('arena')).max[2]);
  });
});

describe('Stacja: punkty startowe', () => {
  it('jest ich sześć, dokładnie dwa w Holu, każdy leży w swojej strefie', () => {
    expect(SPAWN_POINTS).toHaveLength(6);
    expect(spawnPointsIn('hol')).toHaveLength(2);
    expect(new Set(SPAWN_POINTS.map((s) => s.id)).size).toBe(6);
    for (const s of SPAWN_POINTS) {
      expect(zoneContains(zoneById(s.zone), s.pos)).toBe(true);
      expect(zoneAt(s.pos)?.id).toBe(s.zone);
    }
    expect(zoneAt([100, 0, 0])).toBeUndefined();
  });

  it('szansa startu w Holu = 2 pasujące / 6 wszystkich', () => {
    expect(spawnChance('hol')).toEqual({ matching: 2, all: 6, chance: 2 / 6 });
    expect(spawnChance('tunel').chance).toBe(0);
  });

  it('losowy punkt startowy: każdy z sześciu równie często, Hol w 1/3 przypadków', () => {
    const rng = new Rng(2024);
    const n = 60_000;
    const counts = new Map<string, number>();
    let hol = 0;
    for (let i = 0; i < n; i++) {
      const s = randomSpawnPoint(rng);
      counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
      if (s.zone === 'hol') hol++;
    }
    expect(counts.size).toBe(6);
    for (const c of counts.values()) expect(Math.abs(c / n - 1 / 6)).toBeLessThan(5 * seShare(1 / 6, n));
    expect(Math.abs(hol / n - 1 / 3)).toBeLessThan(5 * seShare(1 / 3, n));
  });
});

describe('Stacja: sprzęt, czas klatki, rytm', () => {
  it('udziały klas sumują się do 1 (w świecie trzech i dwóch klas)', () => {
    expect(HARDWARE_SHARES.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(HARDWARE_SHARES_TWO.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(HARDWARE_SHARES_TWO[1]).toBe(0);
    expect(HARDWARE.map((h) => h.index)).toEqual([0, 1, 2]);
    expect(hardwareClass(2).name).toBe('mocny');
    expect(() => hardwareClass(3)).toThrow();
  });

  it('słabszy sprzęt jest wolniejszy i bardziej awaryjny', () => {
    expect(FRAME_FACTOR[0]).toBeGreaterThan(FRAME_FACTOR[1]);
    expect(FRAME_FACTOR[1]).toBeGreaterThan(FRAME_FACTOR[2]);
    expect(CRASH_CHANCE[0]).toBeGreaterThan(CRASH_CHANCE[1]);
    expect(CRASH_CHANCE[1]).toBeGreaterThan(CRASH_CHANCE[2]);
  });

  it('czas klatki = czas bazowy × obciążenie strefy × mnożnik sprzętu', () => {
    expect(zoneFrameMs('arena', 0)).toBeCloseTo(25, 10);
    expect(zoneFrameMs('arena', 1)).toBeCloseTo(20, 10);
    expect(zoneFrameMs('arena', 2)).toBeCloseTo(16, 10);
    expect(zoneFrameMs('hol', 1)).toBeCloseTo(12.5, 10);
    expect(zoneFrameMs('taras', 2)).toBeCloseTo(8, 10);
  });

  it('rytmy mają 7 dni i 24 godziny, szczyt w weekend i o 20', () => {
    expect(WEEKLY_RHYTHM).toHaveLength(7);
    expect(HOURLY_RHYTHM).toHaveLength(24);
    expect(HOURLY_RHYTHM.indexOf(Math.max(...HOURLY_RHYTHM))).toBe(20);
    expect(WEEKLY_RHYTHM.indexOf(Math.max(...WEEKLY_RHYTHM))).toBe(5);
  });
});
