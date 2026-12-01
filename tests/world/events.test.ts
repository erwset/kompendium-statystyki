import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import type { Vec3, ZoneId } from '../../src/world/defaults';
import { ZONE_IDS, boxContains, boxVolume, hotspotField, shrinkBox, vecDistance, zoneBox, zoneIdAt } from '../../src/world/space';
import {
  EVENT_KINDS,
  clusteredEvents,
  designEffectTruth,
  exposureEvents,
  fieldPoissonEvents,
  generateBeforeAfterPositions,
  generateMultiSessionPositions,
  homogeneousPoissonEvents,
  iccTruth,
  pointPatternTrio,
  randomPointInRegion,
  regionVolume,
  regularEvents,
  tunnelScenario,
  zonePoissonEvents,
  type PointEvent,
} from '../../src/world/events';
import fixtureJson from '../fixtures/events.json';

/** Wartości wzorcowe z numpy/scipy — tests/fixtures/generate_events.py. */
interface EventsFixture {
  poisson: { mean: number; k: number[]; pmf: number[] }[];
  nearest_neighbour: { intensity: number; mean_nn: number }[];
  icc: { user_icc: number; session_icc: number; shares: number[]; mc_within_session: number; mc_within_user: number; formula_within_session: number }[];
  design_effect: { sessions: number; users: number; samples: number; user_icc: number; session_icc: number; mc_design_effect: number }[];
}
const fx = fixtureJson as unknown as EventsFixture;

function meanOf(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Średnia odległość do najbliższego sąsiada, liczona tylko dla zdarzeń daleko od ścian ich strefy (korekta brzegu „minus"). */
function meanNearestNeighbour(events: readonly PointEvent[], margin: number): number {
  const inner = new Map<ZoneId, ReturnType<typeof zoneBox>>();
  for (const id of ZONE_IDS) inner.set(id, shrinkBox(zoneBox(id), margin));
  const distances: number[] = [];
  for (let i = 0; i < events.length; i++) {
    if (!boxContains(inner.get(events[i].zone)!, events[i].pos)) continue;
    let best = Infinity;
    for (let j = 0; j < events.length; j++) {
      if (j === i) continue;
      const d = vecDistance(events[i].pos, events[j].pos);
      if (d < best) best = d;
    }
    distances.push(best);
  }
  return meanOf(distances);
}

function expectInsideOwnZone(events: readonly PointEvent[]): void {
  for (const e of events) {
    expect(boxContains(zoneBox(e.zone), e.pos)).toBe(true);
  }
}

describe('obszary', () => {
  it('objętość obszaru = suma objętości stref', () => {
    const total = ZONE_IDS.reduce((a, id) => a + boxVolume(zoneBox(id)), 0);
    expect(regionVolume('station')).toBeCloseTo(total, 9);
    expect(regionVolume(['hol', 'tunel'])).toBeCloseTo(boxVolume(zoneBox('hol')) + boxVolume(zoneBox('tunel')), 9);
  });

  it('pusty obszar i nieznana strefa → błąd', () => {
    expect(() => regionVolume([])).toThrow();
    expect(() => regionVolume(['nie-ma' as ZoneId])).toThrow();
  });

  it('punkt w obszarze leży w jednej z jego stref, z szansą proporcjonalną do objętości', () => {
    const rng = new Rng(5);
    const region: ZoneId[] = ['hol', 'arena'];
    let inArena = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const p = randomPointInRegion(region, rng);
      const z = zoneIdAt(p);
      expect(z === 'hol' || z === 'arena').toBe(true);
      if (z === 'arena') inArena++;
    }
    const share = boxVolume(zoneBox('arena')) / regionVolume(region);
    expect(Math.abs(inArena / n - share)).toBeLessThan(4 * Math.sqrt((share * (1 - share)) / n));
  });
});

describe('jednorodny proces Poissona', () => {
  it('liczba zdarzeń ma rozkład Poissona (scipy.stats.poisson)', () => {
    const rng = new Rng(11);
    for (const { mean, k, pmf } of fx.poisson) {
      const intensity = mean / regionVolume(['tunel']);
      const reps = 6000;
      const counts = new Array<number>(k.length + 200).fill(0);
      for (let r = 0; r < reps; r++) {
        const n = homogeneousPoissonEvents({ intensity, region: ['tunel'] }, rng).events.length;
        counts[n]++;
      }
      // każda częstość w granicach 4 błędów standardowych od prawdopodobieństwa scipy (+ mały zapas)
      for (let i = 0; i < k.length; i++) {
        const se = Math.sqrt((pmf[i] * (1 - pmf[i])) / reps);
        expect(Math.abs(counts[i] / reps - pmf[i])).toBeLessThan(4 * se + 1e-3);
      }
    }
  });

  it('prawda: oczekiwana liczba = intensywność × objętość, także w każdej strefie', () => {
    const out = homogeneousPoissonEvents({ intensity: 0.2 }, new Rng(1));
    expect(out.truth.expectedCount).toBeCloseTo(0.2 * regionVolume('station'), 9);
    for (const id of ZONE_IDS) expect(out.truth.expectedByZone[id]).toBeCloseTo(0.2 * boxVolume(zoneBox(id)), 9);
    const sum = ZONE_IDS.reduce((a, id) => a + out.countsByZone[id], 0);
    expect(sum).toBe(out.events.length);
    expectInsideOwnZone(out.events);
    for (const e of out.events) {
      expect(e.t).toBeGreaterThanOrEqual(0);
      expect(e.t).toBeLessThan(out.duration);
      expect(e.session).toBe(-1);
      expect(e.parent).toBe(-1);
    }
  });

  it('ustalona liczba: dokładnie tyle zdarzeń; 0 i 1 działają', () => {
    expect(homogeneousPoissonEvents({ fixedCount: 0 }, new Rng(2)).events).toHaveLength(0);
    expect(homogeneousPoissonEvents({ fixedCount: 1 }, new Rng(2)).events).toHaveLength(1);
    expect(homogeneousPoissonEvents({ fixedCount: 250 }, new Rng(2)).events).toHaveLength(250);
    expect(homogeneousPoissonEvents({ intensity: 0 }, new Rng(2)).events).toHaveLength(0);
  });

  it('błędne parametry → błąd', () => {
    expect(() => homogeneousPoissonEvents({ intensity: -1 }, new Rng(1))).toThrow();
    expect(() => homogeneousPoissonEvents({ fixedCount: 1.5 }, new Rng(1))).toThrow();
  });

  it('średnia odległość do najbliższego sąsiada zgadza się ze wzorem Γ(4/3)·(3 / (4π λ))^(1/3)', () => {
    const { intensity, mean_nn } = fx.nearest_neighbour.find((r) => r.intensity === 2.0)!;
    const out = homogeneousPoissonEvents({ intensity }, new Rng(7));
    const nn = meanNearestNeighbour(out.events, 1.5);
    expect(Math.abs(nn - mean_nn) / mean_nn).toBeLessThan(0.05);
  });

  it('to samo ziarno → te same zdarzenia', () => {
    const a = homogeneousPoissonEvents({}, new Rng(42));
    const b = homogeneousPoissonEvents({}, new Rng(42));
    expect(a.events).toEqual(b.events);
  });
});

describe('niejednorodne procesy Poissona', () => {
  it('intensywność strefowa: średnie liczby zgadzają się z prawdą, strefy z zerem są puste', () => {
    const rng = new Rng(3);
    const zoneIntensity = { tunel: 0.5, arena: 0.05 };
    const reps = 300;
    const sums: Record<string, number> = {};
    for (let r = 0; r < reps; r++) {
      const out = zonePoissonEvents({ zoneIntensity }, rng);
      for (const id of ZONE_IDS) sums[id] = (sums[id] ?? 0) + out.countsByZone[id];
      expect(out.countsByZone.hol).toBe(0);
      expectInsideOwnZone(out.events);
    }
    const truth = zonePoissonEvents({ zoneIntensity }, rng).truth;
    for (const id of ['tunel', 'arena'] as ZoneId[]) {
      const expected = truth.expectedByZone[id];
      expect(Math.abs(sums[id] / reps - expected)).toBeLessThan(4 * Math.sqrt(expected / reps));
    }
    expect(truth.expectedCount).toBeCloseTo(truth.expectedByZone.tunel + truth.expectedByZone.arena, 9);
  });

  it('intensywność z pola (przerzedzanie): średnia liczba ≈ całka pola', () => {
    const center: Vec3 = [zoneBox('warsztat').min[0] + 2, 1.5, zoneBox('warsztat').min[2] + 2];
    const field = hotspotField({ center, radius: 4, peak: 3, base: 0.02 });
    const rng = new Rng(9);
    const reps = 200;
    let total = 0;
    let expected = 0;
    for (let r = 0; r < reps; r++) {
      const out = fieldPoissonEvents({ field, maxIntensity: 3.02, truthCells: 16 }, rng);
      total += out.events.length;
      expected = out.truth.expectedCount;
      expect(out.truth.candidates).toBeGreaterThanOrEqual(out.events.length);
    }
    // całka numeryczna ma własny błąd (siatka 16³), stąd zapas 3 %
    expect(Math.abs(total / reps - expected)).toBeLessThan(4 * Math.sqrt(expected / reps) + 0.03 * expected);
  });

  it('pole większe niż maxIntensity → błąd', () => {
    expect(() => fieldPoissonEvents({ field: () => 1, maxIntensity: 0.5 }, new Rng(1))).toThrow();
  });
});

describe('proces skupiskowy i regularny', () => {
  it('skupiskowy: dzieci w obszarze, rodzice wskazani poprawnie, dzieci blisko rodzica', () => {
    const out = clusteredEvents({ parentIntensity: 0.02, meanChildren: 6, spread: 0.5 }, new Rng(4));
    expectInsideOwnZone(out.events);
    const parents = out.events.filter((e) => e.parent === -1).length;
    expect(parents).toBe(out.truth.parents);
    const childDistances: number[] = [];
    for (const e of out.events) {
      if (e.parent < 0) continue;
      const p = out.events[e.parent];
      expect(p.parent).toBe(-1);
      expect(e.t).toBeGreaterThanOrEqual(p.t);
      childDistances.push(vecDistance(e.pos, p.pos));
    }
    // odległość od rodzica w 3D przy rozrzucie σ na osi: średnio σ × 2√2/√π ≈ 1,596 σ (rozkład Maxwella)
    expect(Math.abs(meanOf(childDistances) - 0.5 * 1.5958)).toBeLessThan(0.1);
    expect(out.truth.expectedCountIgnoringEdges).toBeCloseTo(0.02 * regionVolume('station') * 7, 9);
  });

  it('skupiskowy: bez rodziców i bez dzieci → pusto', () => {
    expect(clusteredEvents({ parentIntensity: 0 }, new Rng(1)).events).toHaveLength(0);
    const onlyParents = clusteredEvents({ meanChildren: 0 }, new Rng(1));
    expect(onlyParents.events.every((e) => e.parent === -1)).toBe(true);
  });

  it('regularny: żadne dwa zdarzenia bliżej niż próg; niemożliwe zadanie → complete = false', () => {
    const out = regularEvents({ count: 150, minDistance: 1.5 }, new Rng(6));
    expect(out.truth.complete).toBe(true);
    expect(out.events).toHaveLength(150);
    for (let i = 0; i < out.events.length; i++) {
      for (let j = i + 1; j < out.events.length; j++) expect(vecDistance(out.events[i].pos, out.events[j].pos)).toBeGreaterThanOrEqual(1.5);
    }
    const impossible = regularEvents({ count: 50, minDistance: 30, region: ['tunel'], maxTries: 2000 }, new Rng(6));
    expect(impossible.truth.complete).toBe(false);
    expect(impossible.truth.placed).toBeLessThan(50);
    expect(regularEvents({ count: 0 }, new Rng(1)).events).toHaveLength(0);
  });

  it('trójka wzorów: ta sama liczba punktów; najbliższy sąsiad skupiskowy < losowy < regularny', () => {
    const trio = pointPatternTrio({ count: 300 }, new Rng(8));
    expect(trio.random.events).toHaveLength(300);
    expect(trio.clustered.events).toHaveLength(300);
    expect(trio.regular.events).toHaveLength(300);
    const nn = (evs: readonly PointEvent[]) => meanNearestNeighbour(evs, 0);
    expect(nn(trio.clustered.events)).toBeLessThan(nn(trio.random.events));
    expect(nn(trio.random.events)).toBeLessThan(nn(trio.regular.events));
  });

  it('każdy rodzaj zdarzenia jest dozwolony', () => {
    for (const kind of EVENT_KINDS) {
      const out = homogeneousPoissonEvents({ kind, fixedCount: 3 }, new Rng(1));
      expect(out.events.every((e) => e.kind === kind)).toBe(true);
    }
  });
});

describe('zdarzenia zależne od ekspozycji', () => {
  it('liczba zdarzeń ≈ tempo × godziny w strefie; zdarzenia w strefie i w czasie sesji', () => {
    const out = exposureEvents({ sessions: 2000 }, new Rng(12));
    expectInsideOwnZone(out.events);
    for (const e of out.events) {
      expect(e.t).toBeLessThanOrEqual(out.sessionSeconds[e.session]);
    }
    for (const id of ZONE_IDS) {
      const expected = out.truth.expectedByZone[id];
      expect(Math.abs(out.countsByZone[id] - expected)).toBeLessThan(4 * Math.sqrt(expected) + 1);
    }
  });

  it('Tunel „bardziej awaryjny" kontra „więcej ruchu": tyle samo błędów, inne tempo na godzinę', () => {
    const riskier = tunnelScenario('riskier', 3);
    const busier = tunnelScenario('busier', 3);
    const shareSum = ZONE_IDS.reduce((a, id) => a + busier.exposureShares[id], 0);
    expect(shareSum).toBeCloseTo(1, 12);
    const expectedTunnel = (cfg: typeof riskier) => {
      const total = ZONE_IDS.reduce((a, id) => a + cfg.exposureShares[id], 0);
      return (cfg.exposureShares.tunel / total) * cfg.ratePerHour.tunel;
    };
    expect(expectedTunnel(riskier)).toBeCloseTo(expectedTunnel(busier), 12);

    const a = exposureEvents({ ...riskier, sessions: 3000 }, new Rng(13));
    const b = exposureEvents({ ...busier, sessions: 3000 }, new Rng(13));
    expect(a.truth.observedRatePerHour.tunel).toBeGreaterThan(4);
    expect(Math.abs(b.truth.observedRatePerHour.tunel - 2)).toBeLessThan(0.6);
    expect(() => tunnelScenario('riskier', 0)).toThrow();
  });

  it('zero sesji → zero zdarzeń', () => {
    const out = exposureEvents({ sessions: 0 }, new Rng(1));
    expect(out.events).toHaveLength(0);
    expect(out.sessionSeconds).toHaveLength(0);
  });
});

describe('próbki pozycji wielu sesji', () => {
  it('ICC: wzór dokładny zgadza się z symulacją numpy (Dirichlet)', () => {
    for (const r of fx.icc) {
      const icc = iccTruth(r.user_icc, r.session_icc);
      expect(icc.withinSession).toBeCloseTo(r.formula_within_session, 12);
      expect(Math.abs(icc.withinSession - r.mc_within_session)).toBeLessThan(0.01);
      expect(Math.abs(icc.withinUser - r.mc_within_user)).toBeLessThan(0.01);
    }
    expect(() => iccTruth(-0.1, 0)).toThrow();
    expect(() => iccTruth(0, 1.1)).toThrow();
  });

  it('efekt schematu zgadza się z symulacją numpy (wariancja odsetka)', () => {
    for (const r of fx.design_effect) {
      const d = designEffectTruth(r.sessions, r.users, r.samples, iccTruth(r.user_icc, r.session_icc));
      expect(Math.abs(d.designEffect - r.mc_design_effect) / r.mc_design_effect).toBeLessThan(0.04);
      expect(d.effectiveSamples).toBeCloseTo(d.totalSamples / d.designEffect, 9);
    }
  });

  it('wygenerowane próbki mają zadaną korelację wewnątrz sesji', () => {
    const M = 20;
    const out = generateMultiSessionPositions({ sessions: 3000, users: 3000, samplesPerSession: M, userIcc: 0, sessionIcc: 0.3 }, new Rng(21));
    // estymator ANOVA: wariancja odsetka sesji = p(1 − p) × (ICC + (1 − ICC) / M)
    const iccs: number[] = [];
    for (const id of ZONE_IDS) {
      const props: number[] = [];
      for (let s = 0; s < 3000; s++) {
        let c = 0;
        for (let m = 0; m < M; m++) if (out.zones[s * M + m] === id) c++;
        props.push(c / M);
      }
      const p = out.truth.zoneShares[id];
      const mean = meanOf(props);
      const variance = props.reduce((a, x) => a + (x - mean) ** 2, 0) / (props.length - 1);
      iccs.push((variance / (p * (1 - p)) - 1 / M) / (1 - 1 / M));
    }
    expect(Math.abs(meanOf(iccs) - out.truth.icc.withinSession)).toBeLessThan(0.03);
  });

  it('numery sesji i użytkowników, chwile, pozycje w swojej strefie', () => {
    const out = generateMultiSessionPositions({ sessions: 12, users: 4, samplesPerSession: 5, withinZoneSpread: 1 }, new Rng(2));
    expect(out.positions).toHaveLength(60);
    expect(out.session[7]).toBe(1);
    expect(out.user[7]).toBe(1);
    expect(out.user[4 * 5]).toBe(0); // sesja 4 → użytkownik 4 mod 4 = 0
    expect(out.times[6]).toBe(10);
    for (let i = 0; i < out.positions.length; i++) expect(zoneIdAt(out.positions[i])).toBe(out.zones[i]);
    expect(() => generateMultiSessionPositions({ sessions: 3, users: 5 }, new Rng(1))).toThrow();
    expect(generateMultiSessionPositions({ sessions: 0, users: 0 }, new Rng(1)).positions).toHaveLength(0);
  });

  it('jedna bardzo długa sesja dominuje mapę', () => {
    const out = generateMultiSessionPositions(
      { sessions: 40, users: 40, samplesPerSession: 50, dominantSession: { samples: 2000, zone: 'tunel', spread: 0.5 } },
      new Rng(3),
    );
    const dominant = out.sessions[out.sessions.length - 1];
    expect(dominant.dominant).toBe(true);
    expect(dominant.id).toBe(40);
    const inTunnel = out.zones.filter((z) => z === 'tunel').length / out.zones.length;
    expect(inTunnel).toBeGreaterThan(0.45); // próbek w Tunelu ponad połowę mapy, choć w populacji ok. kilku %
    expect(out.truth.zoneShares.tunel).toBeLessThan(0.2);
  });

  it('przed/po: prawdziwe przesunięcie zmienia udziały o zadaną wartość; bez przesunięcia udziały te same', () => {
    const shifted = generateBeforeAfterPositions({ shift: { from: 'galeria', to: 'taras', amount: 0.05 } }, new Rng(4));
    expect(shifted.truth.sharesAfter.galeria).toBeCloseTo(shifted.truth.sharesBefore.galeria - 0.05, 12);
    expect(shifted.truth.sharesAfter.taras).toBeCloseTo(shifted.truth.sharesBefore.taras + 0.05, 12);
    expect(shifted.after.session[0]).toBe(shifted.before.config.sessions);
    const none = generateBeforeAfterPositions({}, new Rng(4));
    expect(none.truth.sharesAfter).toEqual(none.truth.sharesBefore);
    expect(() => generateBeforeAfterPositions({ shift: { from: 'hol', to: 'hol', amount: 0 } }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfterPositions({ shift: { from: 'hol', to: 'arena', amount: 2 } }, new Rng(1))).toThrow();
  });
});

describe('wydajność', () => {
  it('generatory są szybkie', () => {
    const rng = new Rng(1);
    let t0 = performance.now();
    for (let i = 0; i < 1000; i++) homogeneousPoissonEvents({}, rng);
    const tPoisson = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 100; i++) pointPatternTrio({}, rng);
    const tTrio = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 100; i++) generateMultiSessionPositions({}, rng);
    const tMulti = performance.now() - t0;
    t0 = performance.now();
    for (let i = 0; i < 100; i++) exposureEvents({}, rng);
    const tExposure = performance.now() - t0;
    console.log(
      `Poisson (~123 zdarzeń) ×1000: ${tPoisson.toFixed(0)} ms; trójka wzorów ×100: ${tTrio.toFixed(0)} ms; ` +
        `40×50 próbek sesji ×100: ${tMulti.toFixed(0)} ms; ekspozycja 300 sesji ×100: ${tExposure.toFixed(0)} ms`,
    );
    expect(tPoisson + tTrio + tMulti + tExposure).toBeLessThan(10000);
  });
});
