import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import type { Vec3, ZoneId } from '../../src/world/defaults';
import { ZONE_IDS, ZONE_NEIGHBORS, boxContains, doorBetween, isInDoorway, renderLoadField, vecDot, vecLength, zoneBox, zoneIdAt } from '../../src/world/space';
import {
  DEFAULT_ZONE_CHAIN,
  chainMatrix,
  chainTruth,
  generateTrajectory,
  sampleEveryFrame,
  sampleEveryInterval,
  sampleOnMovement,
  segmentWallCrossings,
  simulateZoneWalk,
  stationaryDistribution,
  stepDistributions,
  trackMeanSpeed,
  trackPathLength,
  trackSegmentSpeeds,
  trackStopTime,
  trackTimeInZones,
  trackTortuosity,
  trackVisitCounts,
  trackWallCrossings,
  trackZoneVisits,
  trueZoneAt,
  truePositionAt,
  withTransition,
  type Track,
  type TrueTrajectory,
} from '../../src/world/trajectories';
import fixtureJson from '../fixtures/trajectories.json';

/** Wartości wzorcowe z numpy — tests/fixtures/generate_trajectories.py. */
interface TrajFixture {
  chain: {
    matrix: number[][];
    visit_shares: number[];
    time_shares: number[];
    mean_visit_seconds: number;
    visits_per_hour: number[];
    step_distributions_from_hol: Record<string, number[]>;
    modified_hol_taras_06: { matrix: number[][]; visit_shares: number[]; time_shares: number[] };
    generic4: { matrix: number[][]; stationary: number[]; after_3_from_0: number[] };
  };
  track: {
    times: number[];
    positions: number[][];
    duration: number;
    zones: (ZoneId | null)[];
    path_length: number;
    speeds: number[];
    mean_speed: number;
    tortuosity: number;
    tortuosity_window: number;
    tortuosity_windowed: number;
    stop_time_02: number;
    time_weighted: { seconds: Record<ZoneId, number>; shares: Record<ZoneId, number>; outside_share: number };
    per_sample: { seconds: Record<ZoneId, number>; shares: Record<ZoneId, number> };
    visits: Array<{ zone: ZoneId; enter: number; exit: number }>;
    crossings: Array<{ kind: 'wall' | 'outside'; from: ZoneId | null; to: ZoneId | null; point: number[]; segment: number }>;
  };
}
const fx = fixtureJson as unknown as TrajFixture;

function expectClose(actual: number, expected: number, rel = 1e-12): void {
  const tolerance = rel * Math.max(1, Math.abs(expected));
  if (!(Math.abs(actual - expected) <= tolerance)) expect.fail(`oczekiwano ${expected}, dostałem ${actual} (tolerancja ${tolerance})`);
}

const fixtureTrack: Track = {
  times: Float64Array.from(fx.track.times),
  positions: fx.track.positions.map((p) => [p[0], p[1], p[2]] as Vec3),
  zones: fx.track.positions.map((p) => zoneIdAt([p[0], p[1], p[2]])),
  duration: fx.track.duration,
  scheme: 'wzorzec',
};

describe('łańcuch stref — zgodność z numpy', () => {
  it('macierz przejść, udziały wizyt i czasu, wizyty na godzinę', () => {
    const P = chainMatrix(DEFAULT_ZONE_CHAIN);
    P.forEach((row, i) => row.forEach((p, j) => expectClose(p, fx.chain.matrix[i][j])));
    const truth = chainTruth();
    ZONE_IDS.forEach((id, k) => {
      expectClose(truth.visitShares[id], fx.chain.visit_shares[k], 1e-10);
      expectClose(truth.timeShares[id], fx.chain.time_shares[k], 1e-10);
      expectClose(truth.visitsPerHour[id], fx.chain.visits_per_hour[k], 1e-10);
    });
    expectClose(truth.meanVisitSeconds, fx.chain.mean_visit_seconds, 1e-10);
    expectClose(Object.values(truth.timeShares).reduce((a, b) => a + b, 0), 1);
  });

  it('rozkład po k krokach (potęga macierzy) i zbieżność do stacjonarnego', () => {
    const P = chainMatrix(DEFAULT_ZONE_CHAIN);
    const dists = stepDistributions(P, 0, 30);
    for (const [k, ref] of Object.entries(fx.chain.step_distributions_from_hol)) {
      ref.forEach((x, j) => expectClose(dists[Number(k)][j], x, 1e-10));
    }
    expect(stepDistributions(P, dists[5], 0)).toEqual([dists[5]]);
    expect(() => stepDistributions(P, 9, 1)).toThrow();
  });

  it('zmiana jednego przejścia (Hol → Taras = 0,6)', () => {
    const changed = withTransition(DEFAULT_ZONE_CHAIN, 'hol', 'taras', 0.6);
    const P = chainMatrix(changed);
    P.forEach((row, i) => row.forEach((p, j) => expectClose(p, fx.chain.modified_hol_taras_06.matrix[i][j], 1e-14)));
    const t = chainTruth(changed);
    ZONE_IDS.forEach((id, k) => expectClose(t.timeShares[id], fx.chain.modified_hol_taras_06.time_shares[k], 1e-10));
    expect(chainTruth().timeShares.taras).toBeLessThan(t.timeShares.taras);
    expect(DEFAULT_ZONE_CHAIN.next.hol.taras).toBe(0.25); // oryginał nietknięty
    expect(() => withTransition(DEFAULT_ZONE_CHAIN, 'hol', 'arena', 0.5)).toThrow();
    expect(() => withTransition(DEFAULT_ZONE_CHAIN, 'taras', 'hol', 0.5)).toThrow(); // z Tarasu nie ma dokąd oddać szansy
    expect(chainMatrix(withTransition(DEFAULT_ZONE_CHAIN, 'hol', 'tunel', 1))[0]).toEqual([0, 0, 0, 0, 1, 0]);
    expect(chainMatrix(withTransition(DEFAULT_ZONE_CHAIN, 'hol', 'tunel', 0))[0][4]).toBe(0);
  });

  it('dowolna macierz z pętlami w miejscu; błędne macierze', () => {
    const G = fx.chain.generic4.matrix;
    stationaryDistribution(G).forEach((x, i) => expectClose(x, fx.chain.generic4.stationary[i], 1e-10));
    stepDistributions(G, 0, 3)[3].forEach((x, i) => expectClose(x, fx.chain.generic4.after_3_from_0[i], 1e-12));
    expect(stationaryDistribution([[1]])).toEqual([1]);
    expect(() => stationaryDistribution([[1, 0], [0, 1]])).toThrow(); // przywiedlny: dwa osobne stany
    expect(() => stationaryDistribution([[0.5, 0.4], [0.5, 0.5]])).toThrow();
    expect(() => stationaryDistribution([])).toThrow();
  });

  it('błędne łańcuchy: przejście bez drzwi, brak wyjścia, zły czas wizyty', () => {
    const bad = { ...DEFAULT_ZONE_CHAIN, next: { ...DEFAULT_ZONE_CHAIN.next, taras: { arena: 1 } } };
    expect(() => chainMatrix(bad)).toThrow();
    const stuck = { ...DEFAULT_ZONE_CHAIN, next: { ...DEFAULT_ZONE_CHAIN.next, taras: {} } };
    expect(() => chainMatrix(stuck)).toThrow();
    const dwell = { ...DEFAULT_ZONE_CHAIN, dwell: { ...DEFAULT_ZONE_CHAIN.dwell, hol: { min: 10, mean: 5 } } };
    expect(() => chainMatrix(dwell)).toThrow();
  });

  it('błądzenie: tylko przez drzwi, długofalowe udziały kroków = rozkład stacjonarny', () => {
    const P = chainMatrix(DEFAULT_ZONE_CHAIN);
    const steps = 200_000;
    const walk = simulateZoneWalk(P, 0, steps, new Rng(1));
    expect(walk).toHaveLength(steps + 1);
    const counts = new Array<number>(6).fill(0);
    let throughWall = 0;
    for (let s = 1; s <= steps; s++) {
      if (!ZONE_NEIGHBORS[ZONE_IDS[walk[s - 1]]].includes(ZONE_IDS[walk[s]])) throughWall++;
      counts[walk[s]]++;
    }
    expect(throughWall).toBe(0);
    // kroki są zależne — tolerancja szersza niż dla niezależnych losowań
    counts.forEach((c, k) => expect(Math.abs(c / steps - fx.chain.visit_shares[k])).toBeLessThan(0.01));
    expect(Array.from(simulateZoneWalk(P, 3, 3, new Rng(2)).slice(0, 2))).toEqual([3, 0]); // z Tarasu tylko do Holu
  });
});

describe('miary trajektorii — zgodność z numpy na śladzie wzorcowym', () => {
  const t = fixtureTrack;
  it('strefy próbek (pierwsza pasująca strefa, null poza Stacją)', () => {
    expect(t.zones).toEqual(fx.track.zones);
  });

  it('droga, prędkości, krętość, postój', () => {
    expectClose(trackPathLength(t), fx.track.path_length);
    Array.from(trackSegmentSpeeds(t)).forEach((v, i) => expectClose(v, fx.track.speeds[i]));
    expectClose(trackMeanSpeed(t), fx.track.mean_speed);
    expectClose(trackTortuosity(t), fx.track.tortuosity);
    expectClose(trackTortuosity(t, fx.track.tortuosity_window), fx.track.tortuosity_windowed);
    expectClose(trackStopTime(t, 0.2), fx.track.stop_time_02);
  });

  it('czas w strefach: ważony czasem i po próbkach', () => {
    const tw = trackTimeInZones(t, 'timeWeighted');
    const ps = trackTimeInZones(t, 'perSample');
    for (const id of ZONE_IDS) {
      expectClose(tw.seconds[id], fx.track.time_weighted.seconds[id]);
      expectClose(tw.shares[id], fx.track.time_weighted.shares[id]);
      expectClose(ps.seconds[id], fx.track.per_sample.seconds[id]);
      expectClose(ps.shares[id], fx.track.per_sample.shares[id]);
    }
    expectClose(tw.outsideShare, fx.track.time_weighted.outside_share);
    expectClose(Object.values(tw.shares).reduce((a, b) => a + b, 0) + tw.outsideShare, 1);
    expectClose(Object.values(ps.shares).reduce((a, b) => a + b, 0) + ps.outsideShare, 1);
  });

  it('wizyty i ich liczba', () => {
    const visits = trackZoneVisits(t);
    expect(visits.length).toBe(fx.track.visits.length);
    visits.forEach((v, i) => {
      expect(v.zone).toBe(fx.track.visits[i].zone);
      expectClose(v.enter, fx.track.visits[i].enter);
      expectClose(v.exit, fx.track.visits[i].exit);
    });
    const counts = trackVisitCounts(t);
    expect(counts.hol).toBe(4);
    expect(counts.taras).toBe(2);
    expect(counts.tunel).toBe(1);
  });

  it('przejścia przez ściany: dokładne przycinanie zgadza się z gęstym kroczeniem', () => {
    const got = trackWallCrossings(t);
    expect(got.map((c) => [c.segment, c.kind, c.from, c.to])).toEqual(fx.track.crossings.map((c) => [c.segment, c.kind, c.from, c.to]));
    got.forEach((c, i) => {
      if (c.kind === 'wall') for (let k = 0; k < 3; k++) expect(Math.abs(c.point[k] - fx.track.crossings[i].point[k])).toBeLessThan(2e-3);
    });
  });

  it('pojedyncze odcinki: przez drzwi, przez ścianę, przez Tunel „na skróty"', () => {
    expect(segmentWallCrossings([0, 1.6, 6], [-7, 1.6, 6])).toEqual([]); // przez drzwi Hol–Galeria
    const wall = segmentWallCrossings([0, 1.6, 3], [-7, 1.6, 3]);
    expect(wall).toHaveLength(1);
    expect(wall[0].kind).toBe('wall');
    expect(wall[0].point[0]).toBeCloseTo(-4, 12);
    expect(segmentWallCrossings([0, 1.6, 8], [0, 1.6, -8])).toEqual([]); // Hol → Tunel → Arena
    expect(segmentWallCrossings([0, 3, 8], [0, 3, -8]).map((c) => c.kind)).toEqual(['outside']); // nad Tunelem
    expect(segmentWallCrossings([1, 1, 1], [1, 1, 1])).toEqual([]); // punkt poza Stacją? (1,1,1) leży w Tunelu
    expect(segmentWallCrossings([20, 1, 1], [21, 1, 1]).map((c) => c.kind)).toEqual(['outside']);
  });

  it('przypadki brzegowe: pusty ślad i jedna próbka', () => {
    const empty: Track = { times: new Float64Array(0), positions: [], zones: [], duration: 10, scheme: 'pusty' };
    expect(trackPathLength(empty)).toBe(0);
    expect(Number.isNaN(trackMeanSpeed(empty))).toBe(true);
    expect(Number.isNaN(trackTortuosity(empty))).toBe(true);
    expect(trackStopTime(empty)).toBe(0);
    expect(trackZoneVisits(empty)).toEqual([]);
    expect(trackWallCrossings(empty)).toEqual([]);
    expect(trackTimeInZones(empty).outsideShare).toBe(0);
    const one: Track = { times: Float64Array.from([2]), positions: [[0, 1.6, 6]], zones: ['hol'], duration: 10, scheme: 'jedna' };
    expect(trackTimeInZones(one).seconds.hol).toBe(8);
    expect(trackTimeInZones(one, 'perSample').shares.hol).toBe(1);
    expect(trackZoneVisits(one)).toEqual([{ zone: 'hol', enter: 2, exit: 10 }]);
    expect(trackSegmentSpeeds(one)).toHaveLength(0);
    // odcinek o zerowym czasie: prędkość NaN, pomijany w postoju
    const dup: Track = { times: Float64Array.from([1, 1]), positions: [[0, 1.6, 6], [0, 1.6, 6]], zones: ['hol', 'hol'], duration: 2, scheme: 'dup' };
    expect(Number.isNaN(trackSegmentSpeeds(dup)[0])).toBe(true);
    expect(trackStopTime(dup)).toBe(0);
  });
});

describe('trajektoria prawdziwa', () => {
  const traj = generateTrajectory({ duration: 900 }, new Rng(2024));

  it('ten sam seed → ta sama trajektoria; inny seed → inna', () => {
    const again = generateTrajectory({ duration: 900 }, new Rng(2024));
    expect(again.positions).toEqual(traj.positions);
    expect(again.gaze).toEqual(traj.gaze);
    expect(generateTrajectory({ duration: 900 }, new Rng(2025)).positions[100]).not.toEqual(traj.positions[100]);
  });

  it('gęsty zapis: równe kroki, każda pozycja w swojej strefie, przejścia tylko przez drzwi', () => {
    const n = traj.times.length;
    expect(n).toBe(Math.floor(900 / 0.05 + 1e-9) + 1);
    expect(traj.times[n - 1]).toBeCloseTo(900, 9);
    for (let i = 0; i < n; i++) expect(boxContains(zoneBox(traj.zones[i] as ZoneId), traj.positions[i])).toBe(true);
    expect(trackWallCrossings(traj)).toEqual([]);
    for (let i = 1; i < traj.truth.visits.length; i++) {
      const a = traj.truth.visits[i - 1];
      const b = traj.truth.visits[i];
      expect(a.exit).toBe(b.enter);
      const door = doorBetween(a.zone, b.zone)!;
      expect(door).toBeDefined();
      if (b.enter < 900) expect(isInDoorway(door, truePositionAt(traj, b.enter), 1e-9)).toBe(true);
    }
  });

  it('prawda: czasy wizyt sumują się do długości sesji; postoje; droga z gęstego zapisu ≈ prawdziwa', () => {
    const total = Object.values(traj.truth.timeInZone).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(900, 9);
    expect(traj.truth.visits[0].enter).toBe(0);
    expect(traj.truth.visits[traj.truth.visits.length - 1].exit).toBe(900);
    const dense = trackPathLength(traj);
    expect(dense).toBeLessThanOrEqual(traj.truth.pathLength + 1e-9);
    expect(dense / traj.truth.pathLength).toBeGreaterThan(0.995);
    expect(traj.truth.stopTime).toBeGreaterThan(0);
    expect(Math.abs(trackStopTime(traj, 0.05) - traj.truth.stopTime) / traj.truth.stopTime).toBeLessThan(0.05);
    const tw = trackTimeInZones(traj);
    for (const id of ZONE_IDS) expect(Math.abs(tw.seconds[id] - traj.truth.timeInZone[id])).toBeLessThan(0.05 * traj.truth.visitCount[id] + 1e-9);
    expect(trackVisitCounts(traj)).toEqual(traj.truth.visitCount);
    // prędkość marszu w zakresie (przyspieszenie najwyżej 3 ×)
    const speeds = trackSegmentSpeeds(traj);
    for (const v of speeds) expect(v).toBeLessThanOrEqual(1.4 * 3 + 1e-6);
  });

  it('kierunek patrzenia: długość 1, skupiony wokół kierunku ruchu zgodnie z kappa', () => {
    let cos = 0;
    let count = 0;
    for (let i = 1; i < traj.times.length; i++) {
      expect(Math.abs(vecLength(traj.gaze[i]) - 1)).toBeLessThan(1e-12);
      const a = traj.positions[i - 1];
      const b = traj.positions[i];
      const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = vecLength(d);
      if (len < 1e-3) continue; // postój
      // kierunek odcinka gęstego zapisu ≈ kierunek ruchu (poza miejscami zakrętów łamanej)
      cos += vecDot(traj.gaze[i], [d[0] / len, d[1] / len, d[2] / len]);
      count++;
    }
    expect(Math.abs(cos / count - (1 / Math.tanh(10) - 1 / 10))).toBeLessThan(0.02);
  });

  it('długie sesje: średni czas wizyty i udziały czasu zgodne z prawdą łańcucha', () => {
    // 10 sesji po 6 h; rozrzut udziału czasu Areny między sesjami 6-godzinnymi ≈ 0,033 (sprawdzone symulacją)
    const sessions = 10;
    const shares: Record<string, number> = {};
    const dwellSum: Record<string, number> = {};
    const dwellSq: Record<string, number> = {};
    const dwellCount: Record<string, number> = {};
    for (const id of ZONE_IDS) shares[id] = dwellSum[id] = dwellSq[id] = dwellCount[id] = 0;
    let chain = chainTruth();
    for (let s = 0; s < sessions; s++) {
      const long = generateTrajectory({ duration: 6 * 3600, dt: 1 }, new Rng(700 + s));
      chain = long.truth.chain;
      for (const id of ZONE_IDS) shares[id] += long.truth.timeShares[id] / sessions;
      // pełne wizyty (bez ostatniej, urwanej końcem sesji)
      for (const v of long.truth.visits.slice(0, -1)) {
        const d = v.exit - v.enter;
        dwellSum[v.zone] += d;
        dwellSq[v.zone] += d * d;
        dwellCount[v.zone]++;
      }
    }
    for (const id of ZONE_IDS) {
      expect(Math.abs(shares[id] - chain.timeShares[id])).toBeLessThan(0.035);
      const n = dwellCount[id];
      const mean = dwellSum[id] / n;
      const sd = Math.sqrt(dwellSq[id] / n - mean * mean);
      expect(Math.abs(mean - chain.meanDwell[id])).toBeLessThan((5 * sd) / Math.sqrt(n));
      expect(mean).toBeGreaterThanOrEqual(DEFAULT_ZONE_CHAIN.dwell[id].min);
    }
  });

  it('start w strefie, sesja zerowej długości, błędne ustawienia', () => {
    const inArena = generateTrajectory({ start: 'arena', duration: 30 }, new Rng(3));
    expect(inArena.zones[0]).toBe('arena');
    const zero = generateTrajectory({ duration: 0 }, new Rng(3));
    expect(zero.times.length).toBe(1);
    expect(zero.truth.pathLength).toBe(0);
    expect(() => generateTrajectory({ dt: 0 }, new Rng(3))).toThrow();
    expect(() => generateTrajectory({ duration: -1 }, new Rng(3))).toThrow();
    expect(() => generateTrajectory({ pauseChance: 2 }, new Rng(3))).toThrow();
    expect(() => generateTrajectory({ start: 'kuchnia' as ZoneId }, new Rng(3))).toThrow();
    // bez postojów: czas postoju to tylko „zapas" przed wyjściem ze strefy
    const noPause = generateTrajectory({ duration: 300, pauseChance: 0 }, new Rng(3));
    expect(noPause.truth.stopTime).toBeLessThan(300);
  });
});

describe('próbkowanie trajektorii', () => {
  const traj = generateTrajectory({ duration: 1200 }, new Rng(99));

  it('co stały czas: rzadkie próbki ścinają zakręty i gubią krótkie wizyty', () => {
    const lengths = [0.05, 1, 4, 16].map((dt) => trackPathLength(sampleEveryInterval(traj, { interval: dt })));
    for (let i = 1; i < lengths.length; i++) expect(lengths[i]).toBeLessThan(lengths[i - 1]);
    expect(lengths[0]).toBeCloseTo(trackPathLength(traj), 6);
    const sparse = sampleEveryInterval(traj, { interval: 10 });
    expect(sparse.times.length).toBe(121);
    const sparseVisits = trackVisitCounts(sparse);
    const lost = ZONE_IDS.reduce((acc, id) => acc + traj.truth.visitCount[id] - sparseVisits[id], 0);
    expect(lost).toBeGreaterThan(0);
    expect(trackWallCrossings(sparse).length).toBeGreaterThan(0);
    expect(() => sampleEveryInterval(traj, { interval: 0 })).toThrow();
  });

  it('drżenie zegara: chwile nierówne, rosnące, w oknie sesji; wymaga Rng', () => {
    const s = sampleEveryInterval(traj, { interval: 1, phase: 0.3, clockJitterSd: 0.2 }, new Rng(5));
    for (let i = 1; i < s.times.length; i++) expect(s.times[i]).toBeGreaterThanOrEqual(s.times[i - 1]);
    expect(s.times[0]).toBeGreaterThanOrEqual(0);
    expect(s.times[s.times.length - 1]).toBeLessThanOrEqual(1200);
    const gaps = Array.from(s.times.slice(1)).map((t, i) => t - s.times[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    expect(Math.abs(mean - 1)).toBeLessThan(0.01);
    expect(Math.abs(sd - 0.2 * Math.SQRT2)).toBeLessThan(0.03); // różnica dwóch niezależnych drgań
    expect(() => sampleEveryInterval(traj, { interval: 1, clockJitterSd: 0.1 })).toThrow();
    expect(s.positions[5]).toEqual(truePositionAt(traj, s.times[5]));
  });

  it('co klatkę: więcej próbek na mocnym sprzęcie; „po próbkach" zaniża czas w Arenie', () => {
    const weak = sampleEveryFrame(traj, { hardware: 0 }, new Rng(6));
    const strong = sampleEveryFrame(traj, { hardware: 2 }, new Rng(6));
    expect(strong.times.length / weak.times.length).toBeGreaterThan(1.4); // 1,25 / 0,8 ≈ 1,56
    const truthArena = traj.truth.timeShares.arena;
    const weighted = trackTimeInZones(strong, 'timeWeighted').shares.arena;
    const perSample = trackTimeInZones(strong, 'perSample').shares.arena;
    expect(Math.abs(weighted - truthArena)).toBeLessThan(0.002);
    expect(perSample).toBeLessThan(weighted - 0.02);
    const every10 = sampleEveryFrame(traj, { hardware: 2, framesPerSample: 10, frameSdLog: 0 }, new Rng(6));
    expect(Math.abs(every10.times.length * 10 - strong.times.length) / strong.times.length).toBeLessThan(0.02);
    const withField = sampleEveryFrame(traj, { hardware: 1, load: renderLoadField() }, new Rng(6));
    expect(withField.times.length).toBeGreaterThan(0);
    expect(() => sampleEveryFrame(traj, { hardware: 1, framesPerSample: 0 }, new Rng(6))).toThrow();
  });

  it('przy ruchu: brak próbek na postojach, kolejne zapisy co najmniej o próg', () => {
    const s = sampleOnMovement(traj, { minDistance: 1 });
    for (let i = 1; i < s.positions.length; i++) {
      const d = Math.hypot(...([0, 1, 2].map((k) => s.positions[i][k] - s.positions[i - 1][k])) as [number, number, number]);
      expect(d).toBeGreaterThanOrEqual(1 - 1e-12);
    }
    expect(s.times.length).toBeLessThan(trackPathLength(traj) + 2);
    const hb = sampleOnMovement(traj, { minDistance: 1, heartbeat: 5 });
    for (let i = 1; i < hb.times.length; i++) expect(hb.times[i] - hb.times[i - 1]).toBeLessThanOrEqual(5 + 1e-9);
    expect(hb.times.length).toBeGreaterThan(s.times.length);
  });

  it('strefa w chwili = strefa wizyty', () => {
    for (const v of traj.truth.visits) {
      const mid = (v.enter + v.exit) / 2;
      expect(trueZoneAt(traj, mid)).toBe(v.zone);
    }
  });
});

describe('trajektorie — wydajność', () => {
  it('generowanie, próbkowanie i miary w rozsądnym czasie', () => {
    let t = performance.now();
    const traj: TrueTrajectory = generateTrajectory({ duration: 3600 }, new Rng(1)); // 72 001 punktów
    const tGen = performance.now() - t;
    t = performance.now();
    const frames = sampleEveryFrame(traj, { hardware: 2 }, new Rng(2));
    const tFrames = performance.now() - t;
    t = performance.now();
    for (const dt of [0.5, 1, 2, 5, 10]) trackPathLength(sampleEveryInterval(traj, { interval: dt }));
    const tIntervals = performance.now() - t;
    t = performance.now();
    const crossings = trackWallCrossings(sampleEveryInterval(traj, { interval: 2 }));
    const tCross = performance.now() - t;
    console.log(
      `[wydajność trajectories] 1 h trajektorii (72 001 punktów): ${tGen.toFixed(0)} ms; co klatkę (${frames.times.length} próbek): ${tFrames.toFixed(0)} ms; ` +
        `5 schematów co stały czas + droga: ${tIntervals.toFixed(0)} ms; przejścia przez ściany (1801 próbek, ${crossings.length} przejść): ${tCross.toFixed(0)} ms`,
    );
    expect(tGen).toBeLessThan(5000);
  });
});
