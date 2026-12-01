import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { SPAWN_POINTS, ZONES, type Vec3, type ZoneId } from '../../src/world/defaults';
import { zoneAt } from '../../src/world/station';
import {
  DOORS,
  STATION_BOX,
  ZONE_IDS,
  ZONE_NEIGHBORS,
  adjacencyMatrix,
  boxContains,
  boxIntersectionVolume,
  boxSurfaceArea,
  boxVolume,
  countInVoxels,
  doorBetween,
  fieldAtPoints,
  fieldIntegralInZone,
  fieldMeanInBox,
  fieldOnVoxels,
  gridPointsInBox,
  haltonPointsInBox,
  hotspotField,
  hotspotIntegral,
  isInDoorway,
  isInsideStation,
  jitteredPointsInBox,
  linearField,
  makeVoxelGrid,
  monteCarloVolumes,
  poissonDiskPointsInBox,
  radicalInverse,
  randomPointInBall,
  randomPointInBox,
  randomPointInStation,
  randomPointInStationByRejection,
  randomPointInTriangle,
  randomPointInZone,
  randomPointOnZoneFloor,
  randomPointOnZoneSurface,
  randomUnitVector,
  randomUnitVectorNaive,
  randomVonMisesFisher,
  renderLoadField,
  shrinkBox,
  stationVolume,
  sumFields,
  vecCross,
  vecDistance,
  vecDot,
  vecLength,
  vecLerp,
  vecNormalize,
  voxelBox,
  voxelCenter,
  voxelCoords,
  voxelIndex,
  voxelStationFraction,
  voxelZoneIndex,
  vonMisesFisherMeanLength,
  waveField,
  zoneBox,
  zoneFloorArea,
  zoneIdAt,
  zoneIndexAt,
  zoneIndexOf,
  zoneSurfaceArea,
  zoneVolumeShares,
} from '../../src/world/space';
import fixtureJson from '../fixtures/space.json';

/** Wartości wzorcowe z numpy/scipy — tests/fixtures/generate_space.py. */
interface SpaceFixture {
  zones: Array<{ id: ZoneId; center: number[]; size: number[]; load: number; min: number[]; max: number[]; volume: number; surface: number; floor: number }>;
  station_volume: number;
  volume_shares: Record<ZoneId, number>;
  station_box: { min: number[]; max: number[] };
  doors: Array<{ zones: [ZoneId, ZoneId]; axis: number; plane: number; min: number[]; max: number[]; width: number; height: number }>;
  voxels: {
    points: number[][];
    point_zone: number[];
    grids: Array<{ size: number; offset: number[]; origin: number[]; dims: number[]; counts: number[]; fractions: number[]; center_zone: number[] }>;
  };
  halton: { unit: number[][]; arena_box: { min: number[]; max: number[] }; arena: number[][] };
  fields: {
    hotspot_mass: Array<{ peak: number; radius: number; integral: number }>;
    hotspot_inside: { center: number[]; radius: number; peak: number; base: number; box: ZoneId; mean: number };
    hotspot_edge: { center: number[]; radius: number; peak: number; base: number; box: ZoneId; mean: number; mean_tplquad: number };
    render_load_arena_mean: number;
    render_load_points: Array<{ p: number[]; value: number }>;
  };
  vmf: { kappas: number[]; mean_length: number[]; scipy_samples: Record<string, { mean_cos: number; mean_cos_sq: number }> };
}
const fx = fixtureJson as unknown as SpaceFixture;
const v3 = (a: number[]): Vec3 => [a[0], a[1], a[2]];

function expectClose(actual: number, expected: number, rel = 1e-12): void {
  const tolerance = rel * Math.max(1, Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tolerance)) expect.fail(`oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
}

describe('space — strefy zgodne z defaults.ts i z wzorcem', () => {
  it('ta sama geometria w Pythonie i w defaults.ts', () => {
    expect(fx.zones.map((z) => z.id)).toEqual(ZONE_IDS);
    ZONES.forEach((z, k) => {
      expect(z.center).toEqual(fx.zones[k].center);
      expect(z.size).toEqual(fx.zones[k].size);
      expect(z.load).toBe(fx.zones[k].load);
    });
  });

  it('pudełka, objętości, pola', () => {
    for (const z of fx.zones) {
      const b = zoneBox(z.id);
      expect(b.min).toEqual(z.min);
      expect(b.max).toEqual(z.max);
      expect(boxVolume(b)).toBe(z.volume);
      expect(zoneSurfaceArea(z.id)).toBe(z.surface);
      expect(zoneFloorArea(z.id)).toBe(z.floor);
      expect(boxSurfaceArea(b)).toBe(z.surface);
      expectClose(zoneVolumeShares()[z.id], fx.volume_shares[z.id]);
    }
    expect(stationVolume()).toBe(fx.station_volume);
    expect(STATION_BOX.min).toEqual(fx.station_box.min);
    expect(STATION_BOX.max).toEqual(fx.station_box.max);
    expectClose(Object.values(zoneVolumeShares()).reduce((a, b) => a + b, 0), 1);
  });

  it('zoneBox zwraca kopię — zmiana nie psuje Stacji', () => {
    const b = zoneBox('hol');
    b.min[0] = 999;
    expect(zoneBox('hol').min[0]).toBe(-4);
  });

  it('w której strefie jest punkt: zgodnie z Pythonem i z station.zoneAt', () => {
    fx.voxels.points.forEach((p, i) => {
      expect(zoneIndexAt(v3(p))).toBe(fx.voxels.point_zone[i]);
      expect(zoneIdAt(v3(p))).toBe(zoneAt(v3(p))?.id ?? null);
      expect(isInsideStation(v3(p))).toBe(fx.voxels.point_zone[i] >= 0);
    });
    // punkt na wspólnej ścianie Holu i Tunelu należy do Holu (wcześniejszy w ZONES)
    expect(zoneIdAt([0, 1, 2])).toBe('hol');
    expect(zoneIdAt([0, 1, -4])).toBe('tunel');
    expect(zoneIdAt([0, 7, 0])).toBeNull();
    expect(zoneIndexOf('arena')).toBe(5);
    expect(() => zoneIndexOf('kuchnia' as ZoneId)).toThrow();
  });

  it('punkty startowe leżą w swoich strefach', () => {
    for (const s of SPAWN_POINTS) expect(zoneIdAt(s.pos)).toBe(s.zone);
  });
});

describe('space — drzwi i sąsiedztwo', () => {
  it('sześć drzwi zgodnych z wzorcem', () => {
    expect(DOORS).toHaveLength(fx.doors.length);
    fx.doors.forEach((d, k) => {
      expect(DOORS[k].zones).toEqual(d.zones);
      expect(DOORS[k].axis).toBe(d.axis);
      expect(DOORS[k].plane).toBe(d.plane);
      expect(DOORS[k].min).toEqual(d.min);
      expect(DOORS[k].max).toEqual(d.max);
      expect(DOORS[k].width).toBe(d.width);
      expect(DOORS[k].height).toBe(d.height);
    });
  });

  it('graf sąsiedztwa jest symetryczny i spójny; Taras ma jednego sąsiada', () => {
    const A = adjacencyMatrix();
    for (let i = 0; i < 6; i++) {
      expect(A[i][i]).toBe(0);
      for (let j = 0; j < 6; j++) expect(A[i][j]).toBe(A[j][i]);
    }
    expect(ZONE_NEIGHBORS.taras).toEqual(['hol']);
    expect(ZONE_NEIGHBORS.hol).toEqual(['galeria', 'taras', 'tunel']);
    expect(ZONE_NEIGHBORS.tunel).toEqual(['hol', 'arena']);
    // spójność: z Holu dojdziemy wszędzie
    const seen = new Set<ZoneId>(['hol']);
    const queue: ZoneId[] = ['hol'];
    while (queue.length) for (const n of ZONE_NEIGHBORS[queue.shift()!]) if (!seen.has(n)) (seen.add(n), queue.push(n));
    expect(seen.size).toBe(6);
    expect(doorBetween('arena', 'tunel')?.id).toBe('tunel|arena');
    expect(doorBetween('hol', 'arena')).toBeUndefined();
  });

  it('środek drzwi leży w otworze i na styku obu stref', () => {
    for (const d of DOORS) {
      expect(isInDoorway(d, d.center)).toBe(true);
      expect(boxContains(zoneBox(d.zones[0]), d.center)).toBe(true);
      expect(boxContains(zoneBox(d.zones[1]), d.center)).toBe(true);
      const above: Vec3 = [d.center[0], d.max[1] + 0.1, d.center[2]];
      expect(isInDoorway(d, above)).toBe(false);
    }
  });
});

describe('space — pudełka i wektory', () => {
  it('część wspólna pudełek', () => {
    expect(boxIntersectionVolume(zoneBox('hol'), zoneBox('tunel'))).toBe(0); // tylko styk ścianą
    expect(boxIntersectionVolume({ min: [0, 0, 0], max: [2, 2, 2] }, { min: [1, 1, 1], max: [3, 3, 3] })).toBe(1);
    const s = shrinkBox(zoneBox('tunel'), 1.5); // tunel ma 2 m szerokości — na osi x zostaje środek
    expect(s.min[0]).toBe(0);
    expect(s.max[0]).toBe(0);
    expect(s.min[2]).toBe(-2.5);
  });

  it('wektory', () => {
    expect(vecDot([1, 2, 3], [4, 5, 6])).toBe(32);
    expect(vecCross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(vecLength([3, 4, 12])).toBe(13);
    expect(vecDistance([1, 1, 1], [4, 5, 1])).toBe(5);
    expect(vecNormalize([0, 0, 0])).toEqual([0, 0, 0]);
    expectClose(vecLength(vecNormalize([1, 2, 3])), 1);
    expect(vecLerp([0, 0, 0], [2, 4, 6], 0.5)).toEqual([1, 2, 3]);
  });
});

describe('space — losowe punkty', () => {
  it('punkty w strefie, z odstępem i na podłodze', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 2000; i++) {
      for (const id of ZONE_IDS) {
        expect(boxContains(zoneBox(id), randomPointInZone(id, rng))).toBe(true);
        expect(boxContains(shrinkBox(zoneBox(id), 0.4), randomPointInZone(id, rng, 0.4))).toBe(true);
        const f = randomPointOnZoneFloor(id, rng);
        expect(f[1]).toBe(0);
        expect(zoneIdAt(f) === id || zoneIndexAt(f) < zoneIndexOf(id)).toBe(true);
      }
    }
  });

  it('punkt w Stacji: strefy trafiane proporcjonalnie do objętości (oba sposoby)', () => {
    const rng = new Rng(2);
    const n = 120_000;
    const hits = new Array<number>(6).fill(0);
    const hitsRejection = new Array<number>(6).fill(0);
    let tries = 0;
    for (let i = 0; i < n; i++) {
      hits[zoneIndexAt(randomPointInStation(rng))]++;
      const r = randomPointInStationByRejection(rng);
      tries += r.tries;
      hitsRejection[zoneIndexAt(r.point)]++;
    }
    ZONE_IDS.forEach((id, k) => {
      const p = fx.volume_shares[id];
      const se = Math.sqrt((p * (1 - p)) / n);
      expect(Math.abs(hits[k] / n - p)).toBeLessThan(5 * se);
      expect(Math.abs(hitsRejection[k] / n - p)).toBeLessThan(5 * se);
    });
    // średnia liczba prób = 2400 / 1228; liczba prób ma rozkład geometryczny
    const q = 1228 / 2400;
    const seTries = Math.sqrt((1 - q) / (q * q) / n);
    expect(Math.abs(tries / n - 2400 / 1228)).toBeLessThan(5 * seTries);
  });

  it('jednostajność w pudełku: średnia i rozrzut każdej współrzędnej', () => {
    const rng = new Rng(3);
    const box = zoneBox('arena');
    const n = 50_000;
    const sums = [0, 0, 0];
    const sq = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const p = randomPointInBox(box, rng);
      for (let k = 0; k < 3; k++) {
        sums[k] += p[k];
        sq[k] += p[k] * p[k];
      }
    }
    for (let k = 0; k < 3; k++) {
      const L = box.max[k] - box.min[k];
      const mean = sums[k] / n;
      const variance = sq[k] / n - mean * mean;
      expect(Math.abs(mean - (box.min[k] + box.max[k]) / 2)).toBeLessThan((5 * L) / Math.sqrt(12 * n));
      expect(Math.abs(variance / ((L * L) / 12) - 1)).toBeLessThan(0.03);
    }
  });

  it('punkt na powierzchni: zawsze na ścianie; ściany trafiane proporcjonalnie do pola', () => {
    const rng = new Rng(4);
    const box = zoneBox('warsztat'); // 6 × 3 × 8
    const n = 60_000;
    let floor = 0;
    let sideX = 0;
    for (let i = 0; i < n; i++) {
      const p = randomPointOnZoneSurface('warsztat', rng);
      expect(boxContains(box, p)).toBe(true);
      const onFace = [0, 1, 2].some((k) => p[k] === box.min[k] || p[k] === box.max[k]);
      expect(onFace).toBe(true);
      if (p[1] === box.min[1]) floor++;
      if (p[0] === box.min[0]) sideX++;
    }
    const total = zoneSurfaceArea('warsztat'); // 2 × (18 + 24 + 48) = 180
    for (const [count, area] of [[floor, 48], [sideX, 24]] as const) {
      const p = area / total;
      expect(Math.abs(count / n - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / n));
    }
  });

  it('Monte Carlo: szacunek objętości w granicach błędu standardowego; n = 0 daje NaN', () => {
    const n = 100_000;
    const mc = monteCarloVolumes(n, new Rng(5));
    expect(mc.boxVolume).toBe(2400);
    expect(Object.values(mc.hits).reduce((a, b) => a + b, 0) + mc.outside).toBe(n);
    for (const id of ZONE_IDS) {
      const p = mc.truth[id] / 2400;
      const se = 2400 * Math.sqrt((p * (1 - p)) / n);
      expect(Math.abs(mc.estimates[id] - mc.truth[id])).toBeLessThan(5 * se);
    }
    expect(Number.isNaN(monteCarloVolumes(0, new Rng(5)).stationEstimate)).toBe(true);
    expect(() => monteCarloVolumes(-1, new Rng(5))).toThrow();
  });

  it('to samo ziarno → te same punkty', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(randomPointInStation(a)).toEqual(randomPointInStation(b));
  });
});

describe('space — kierunki', () => {
  it('losowy kierunek ma długość 1 i jest jednostajny (średnia 0, y² średnio 1/3)', () => {
    const rng = new Rng(6);
    const n = 60_000;
    const mean = [0, 0, 0];
    let y2 = 0;
    let nearPoleGood = 0;
    let nearPoleNaive = 0;
    for (let i = 0; i < n; i++) {
      const d = randomUnitVector(rng);
      expectClose(vecLength(d), 1, 1e-12);
      for (let k = 0; k < 3; k++) mean[k] += d[k] / n;
      y2 += (d[1] * d[1]) / n;
      if (Math.abs(d[1]) > 0.95) nearPoleGood++;
      if (Math.abs(randomUnitVectorNaive(rng)[1]) > 0.95) nearPoleNaive++;
    }
    for (let k = 0; k < 3; k++) expect(Math.abs(mean[k])).toBeLessThan(5 * Math.sqrt(1 / 3 / n));
    expect(Math.abs(y2 - 1 / 3)).toBeLessThan(0.01);
    // czapy |y| > 0,95 to 5% powierzchni sfery; wadliwa metoda daje tam ok. 2 × acos(0,95) / π ≈ 20%
    expect(Math.abs(nearPoleGood / n - 0.05)).toBeLessThan(0.006);
    expect(Math.abs(nearPoleNaive / n - (2 * Math.acos(0.95)) / Math.PI)).toBeLessThan(0.01);
  });

  it('punkt w kuli i w trójkącie', () => {
    const rng = new Rng(7);
    const n = 40_000;
    let inner = 0;
    for (let i = 0; i < n; i++) {
      const p = randomPointInBall([1, 2, 3], 2, rng);
      const r = vecDistance(p, [1, 2, 3]);
      expect(r).toBeLessThanOrEqual(2 + 1e-12);
      if (r < 1) inner++;
    }
    expect(Math.abs(inner / n - 1 / 8)).toBeLessThan(5 * Math.sqrt((1 / 8) * (7 / 8) / n)); // kula o połowie promienia = 1/8 objętości
    const a: Vec3 = [0, 0, 0];
    const b: Vec3 = [4, 0, 0];
    const c: Vec3 = [0, 0, 3];
    const centroid = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const p = randomPointInTriangle(a, b, c, rng);
      expect(p[0] / 4 + p[2] / 3).toBeLessThanOrEqual(1 + 1e-12);
      expect(p[0]).toBeGreaterThanOrEqual(0);
      expect(p[2]).toBeGreaterThanOrEqual(0);
      for (let k = 0; k < 3; k++) centroid[k] += p[k] / n;
    }
    expect(Math.abs(centroid[0] - 4 / 3)).toBeLessThan(0.02);
    expect(Math.abs(centroid[2] - 1)).toBeLessThan(0.02);
  });

  it('von Mises–Fisher: długość średniej strzałki = wzór (wzorzec numpy) i zgodność z próbkami scipy', () => {
    fx.vmf.kappas.forEach((k, i) => expectClose(vonMisesFisherMeanLength(k), fx.vmf.mean_length[i], 1e-9));
    expect(vonMisesFisherMeanLength(0)).toBe(0);
    expect(() => vonMisesFisherMeanLength(-1)).toThrow();
    const mu: Vec3 = [0, 0, -1];
    const rng = new Rng(8);
    const n = 100_000;
    for (const [kStr, ref] of Object.entries(fx.vmf.scipy_samples)) {
      const kappa = Number(kStr);
      let cos = 0;
      let cos2 = 0;
      for (let i = 0; i < n; i++) {
        const d = randomVonMisesFisher(mu, kappa, rng);
        const c = vecDot(d, mu);
        cos += c / n;
        cos2 += (c * c) / n;
      }
      const sd = Math.sqrt(Math.max(1e-6, ref.mean_cos_sq - ref.mean_cos * ref.mean_cos));
      expect(Math.abs(cos - vonMisesFisherMeanLength(kappa))).toBeLessThan((5 * sd) / Math.sqrt(n));
      expect(Math.abs(cos - ref.mean_cos)).toBeLessThan(5 * sd * Math.sqrt(2 / n));
      expect(Math.abs(cos2 - ref.mean_cos_sq)).toBeLessThan(0.01);
    }
  });

  it('von Mises–Fisher: kappa = 0 i wektor zerowy dają kierunek całkiem losowy; zawsze długość 1', () => {
    const rng = new Rng(9);
    for (let i = 0; i < 1000; i++) {
      expectClose(vecLength(randomVonMisesFisher([0, 0, 0], 5, rng)), 1, 1e-12);
      expectClose(vecLength(randomVonMisesFisher([1, 1, 0], 0, rng)), 1, 1e-12);
      expectClose(vecLength(randomVonMisesFisher([3, 0, 0], 1e6, rng)), 1, 1e-12);
    }
    expect(() => randomVonMisesFisher([1, 0, 0], -1, rng)).toThrow();
  });
});

describe('space — woksele (wzorzec: numpy.histogramdd)', () => {
  for (const g of fx.voxels.grids) {
    it(`bok ${g.size}, przesunięcie [${g.offset.join(', ')}]`, () => {
      const grid = makeVoxelGrid(g.size, { offset: v3(g.offset) });
      for (let k = 0; k < 3; k++) expectClose(grid.origin[k], g.origin[k]);
      expect(grid.dims).toEqual(g.dims);
      expect(grid.count).toBe(g.dims[0] * g.dims[1] * g.dims[2]);
      const counts = countInVoxels(grid, fx.voxels.points.map(v3));
      expect(Array.from(counts)).toEqual(g.counts);
      const fractions = voxelStationFraction(grid);
      g.fractions.forEach((f, v) => expectClose(fractions[v], f, 1e-12));
      expect(Array.from(voxelZoneIndex(grid))).toEqual(g.center_zone);
    });
  }

  it('numer ↔ położenie woksela; brzegi siatki', () => {
    const grid = makeVoxelGrid(2);
    for (let v = 0; v < grid.count; v += 37) {
      expect(voxelIndex(grid, voxelCenter(grid, v))).toBe(v);
      const [ix, iy, iz] = voxelCoords(grid, v);
      expect(ix + grid.dims[0] * (iy + grid.dims[1] * iz)).toBe(v);
      const b = voxelBox(grid, v);
      expect(b.max[0] - b.min[0]).toBe(2);
    }
    expect(voxelIndex(grid, [10, 6, 10])).toBe(grid.count - 1); // końcowa ściana siatki należy do ostatniego woksela
    expect(voxelIndex(grid, [-10, 0, -10])).toBe(0);
    expect(voxelIndex(grid, [10.01, 0, 0])).toBe(-1);
    expect(() => makeVoxelGrid(0)).toThrow();
  });

  it('wagi: suma wag zamiast liczby; puste dane dają zera', () => {
    const grid = makeVoxelGrid(5);
    const pts: Vec3[] = [[0, 1, 6], [0.5, 1, 6.5], [7, 1, 5]];
    const w = countInVoxels(grid, pts, [0.5, 0.25, 2]);
    expect(w.reduce((a, b) => a + b, 0)).toBe(2.75);
    expect(countInVoxels(grid, []).every((x) => x === 0)).toBe(true);
    expect(() => countInVoxels(grid, pts, [1])).toThrow();
  });

  it('suma ułamków objętości = objętość Stacji / objętość woksela', () => {
    for (const size of [0.7, 1.3, 3]) {
      const grid = makeVoxelGrid(size, { offset: [0.2, 0.1, 0.4] });
      const total = voxelStationFraction(grid).reduce((a, b) => a + b, 0) * size ** 3;
      expectClose(total, 1228, 1e-9);
    }
  });
});

describe('space — rozmieszczenia sond', () => {
  it('ciąg Haltona zgodny ze scipy.stats.qmc.Halton (skip = 0)', () => {
    const unit = haltonPointsInBox({ min: [0, 0, 0], max: [1, 1, 1] }, fx.halton.unit.length, 0);
    unit.forEach((p, i) => p.forEach((x, k) => expectClose(x, fx.halton.unit[i][k], 1e-14)));
    const box = { min: v3(fx.halton.arena_box.min), max: v3(fx.halton.arena_box.max) };
    haltonPointsInBox(box, fx.halton.arena.length, 0).forEach((p, i) => p.forEach((x, k) => expectClose(x, fx.halton.arena[i][k], 1e-12)));
    // domyślnie od numeru 1 — pomijamy narożnik
    expect(haltonPointsInBox(box, 1)[0]).toEqual(box.min.map((m, k) => m + [0.5, 1 / 3, 0.2][k] * (box.max[k] - m)));
    expect(radicalInverse(0, 2)).toBe(0);
    expect(radicalInverse(6, 2)).toBe(0.375); // 110₂ → 0,011₂
    expect(radicalInverse(5, 3)).toBeCloseTo(7 / 9, 15); // 12₃ → 0,21₃
  });

  it('siatka i siatka z drganiem: jeden punkt w każdej komórce', () => {
    const box = zoneBox('hol');
    const grid = gridPointsInBox(box, [4, 2, 4]);
    expect(grid).toHaveLength(32);
    expect(grid[0]).toEqual([-3, 1, 3]);
    const vox = makeVoxelGrid(2, { bounds: box });
    const counts = countInVoxels(vox, jitteredPointsInBox(box, [4, 2, 4], new Rng(10)));
    expect(Array.from(counts).every((c) => c === 1)).toBe(true);
  });

  it('dysk Poissona: żadne dwa punkty bliżej niż próg; pudełko gęsto wypełnione', () => {
    const box = zoneBox('arena');
    const pts = poissonDiskPointsInBox(box, 1.5, new Rng(11));
    for (let i = 0; i < pts.length; i++) {
      expect(boxContains(box, pts[i])).toBe(true);
      for (let j = i + 1; j < pts.length; j++) expect(vecDistance(pts[i], pts[j])).toBeGreaterThanOrEqual(1.5);
    }
    // gęstość upakowania losowego (RSA) w 3D ≈ 0,38 objętości kul o promieniu 0,75: ok. 504 × 0,38 / 1,77 ≈ 108
    expect(pts.length).toBeGreaterThan(80);
    expect(poissonDiskPointsInBox(box, 1.5, new Rng(11), { maxPoints: 10 })).toHaveLength(10);
    expect(() => poissonDiskPointsInBox(box, 0, new Rng(11))).toThrow();
  });
});

describe('space — pola skalarne (wzorzec: scipy.integrate)', () => {
  it('„masa" gorącego punktu = 32π r³ / 105 × szczyt', () => {
    for (const m of fx.fields.hotspot_mass) expectClose(hotspotIntegral(m.peak, m.radius), m.integral, 1e-9);
  });

  it('gorący punkt: wartości w środku, na brzegu i dalej', () => {
    const f = hotspotField({ center: [0, 2, 6], radius: 2, peak: 3, base: 1 });
    expect(f([0, 2, 6])).toBe(4);
    expect(f([2, 2, 6])).toBe(1);
    expect(f([1, 2, 6])).toBeCloseTo(1 + 3 * 0.75 * 0.75, 12);
    expect(f([5, 2, 6])).toBe(1);
    expect(() => hotspotField({ center: [0, 0, 0], radius: 0, peak: 1 })).toThrow();
  });

  it('średnia pola w strefie: garb w środku Areny i ćwierć garbu w narożniku Warsztatu', () => {
    const inside = fx.fields.hotspot_inside;
    const fIn = hotspotField({ center: v3(inside.center), radius: inside.radius, peak: inside.peak, base: inside.base });
    expectClose(fieldMeanInBox(fIn, zoneBox('arena'), 80), inside.mean, 2e-4);
    const edge = fx.fields.hotspot_edge;
    expectClose(edge.mean_tplquad, edge.mean, 1e-4); // sam wzorzec: całka numeryczna = rachunek „ćwierć kuli"
    const fEdge = hotspotField({ center: v3(edge.center), radius: edge.radius, peak: edge.peak, base: edge.base });
    expectClose(fieldMeanInBox(fEdge, zoneBox('warsztat'), 120), edge.mean, 3e-3);
    expectClose(fieldIntegralInZone(fEdge, 'warsztat', 120), edge.mean * 144, 3e-3);
  });

  it('obciążenie renderowania: obciążenia stref, w Arenie rośnie w głąb, średnio 2,0', () => {
    const f = renderLoadField();
    for (const { p, value } of fx.fields.render_load_points) expectClose(f(v3(p)), value);
    expectClose(fieldMeanInBox(f, zoneBox('arena'), 24), fx.fields.render_load_arena_mean, 1e-12); // pole liniowe — metoda środków dokładna
    expect(renderLoadField({ depthGain: 0 })([3, 3, -10])).toBe(1.6);
  });

  it('pole liniowe: średnia dokładna; fala ma średnią 0 po pełnych okresach; suma pól', () => {
    const lin = linearField(2, [0.5, -1, 0.25]);
    expectClose(fieldMeanInBox(lin, zoneBox('hol'), 3), 2 + 0.5 * 0 - 1 * 2 + 0.25 * 6);
    const wave = waveField({ axis: 0, wavelength: 2, amplitude: 3 });
    expect(Math.abs(fieldMeanInBox(wave, zoneBox('hol'), 40))).toBeLessThan(1e-12);
    expect(wave([0.5, 0, 0])).toBeCloseTo(3, 12);
    const s = sumFields(lin, wave, () => 1);
    expect(s([0.5, 0, 0])).toBeCloseTo(lin([0.5, 0, 0]) + 3 + 1, 12);
    expect(Array.from(fieldAtPoints(lin, [[0, 0, 0], [2, 0, 0]]))).toEqual([2, 3]);
    const grid = makeVoxelGrid(5);
    const onVox = fieldOnVoxels(grid, lin);
    expect(onVox[0]).toBe(lin(voxelCenter(grid, 0)));
    expect(() => fieldMeanInBox(lin, zoneBox('hol'), 0)).toThrow();
  });
});

describe('space — wydajność', () => {
  it('milion punktów w Stacji i milion testów „w której strefie" w rozsądnym czasie', () => {
    const rng = new Rng(12);
    let t = performance.now();
    let acc = 0;
    for (let i = 0; i < 1_000_000; i++) acc += randomPointInStation(rng)[0];
    const tPoints = performance.now() - t;
    const p: Vec3 = [0, 0, 0];
    t = performance.now();
    for (let i = 0; i < 1_000_000; i++) {
      p[0] = -10 + (i % 200) * 0.1;
      p[2] = -10 + ((i * 7) % 200) * 0.1;
      p[1] = 1.5;
      acc += zoneIndexAt(p);
    }
    const tZone = performance.now() - t;
    t = performance.now();
    const grid = makeVoxelGrid(0.5);
    const pts: Vec3[] = [];
    for (let i = 0; i < 200_000; i++) pts.push(randomPointInStation(rng));
    countInVoxels(grid, pts);
    const tVox = performance.now() - t;
    console.log(`[wydajność space] 1e6 randomPointInStation: ${tPoints.toFixed(0)} ms; 1e6 zoneIndexAt: ${tZone.toFixed(0)} ms; 2e5 punktów → woksele 0,5 m: ${tVox.toFixed(0)} ms`);
    expect(Number.isFinite(acc)).toBe(true);
    expect(tPoints).toBeLessThan(3000);
    expect(tZone).toBeLessThan(3000);
  });
});
