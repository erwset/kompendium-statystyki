import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { zoneBounds, zoneById } from '../../src/world/station';
import { ZONES, type ZoneId } from '../../src/world/defaults';
import {
  ANSCOMBE_QUARTET,
  DATA_KINDS,
  DATA_KIND_RULES,
  DEFAULT_TELEMETRY,
  EVENT_KINDS,
  THREE_SEGMENTS,
  ZONE_NEIGHBORS,
  clusteredSamplesTruth,
  drawPoisson,
  fpsBySegment,
  frameSeriesTruth,
  frameStats,
  generateClusteredSamples,
  generateColumnCatalog,
  generateFrameSeries,
  generateMixture,
  generateObservationLevels,
  generateRelatedPair,
  generateSimpson,
  generateTelemetry,
  logFactorial,
  logistic,
  logit,
  mixtureCdf,
  mixtureDensity,
  mixtureTruth,
  normalQuantile,
  paretoTopShare,
  relatedPairTruth,
  sessionsPerUser,
  simpsonTruth,
  telemetryTruth,
  topUsersShare,
  type RelatedPairConfig,
  type TelemetryConfig,
} from '../../src/world/telemetry';
import fixture from '../fixtures/telemetry.json';
import { mean, sd } from './helpers';

// ───────────────────────────── drobne rachunki do testów ─────────────────────────────

function close(actual: number, expected: number, rel = 1e-12, abs = 1e-12): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(abs + rel * Math.abs(expected));
}

function closeArray(actual: ArrayLike<number>, expected: ArrayLike<number>, rel = 1e-12, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

function pearson(x: ArrayLike<number>, y: ArrayLike<number>): number {
  const mx = mean(x);
  const my = mean(y);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

function ranks(x: ArrayLike<number>): Float64Array {
  const order = Array.from({ length: x.length }, (_, i) => i).sort((a, b) => x[a] - x[b]);
  const r = new Float64Array(x.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && x[order[j + 1]] === x[order[i]]) j++;
    for (let k = i; k <= j; k++) r[order[k]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

function kendall(x: ArrayLike<number>, y: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) s += Math.sign(x[i] - x[j]) * Math.sign(y[i] - y[j]);
  return (2 * s) / (x.length * (x.length - 1));
}

function lag1(x: ArrayLike<number>): number {
  const a = Array.from(x).slice(0, -1);
  const b = Array.from(x).slice(1);
  return pearson(a, b);
}

// ───────────────────────────── pomocniki ─────────────────────────────

describe('Pomocniki: logarytm silni, kwantyl, logistyka', () => {
  it('logFactorial zgadza się ze scipy.special.gammaln(k + 1)', () => {
    for (const c of fixture.helpers.logFactorial) close(logFactorial(c.k), c.value, 1e-13, 1e-13);
    expect(() => logFactorial(-1)).toThrow();
    expect(() => logFactorial(2.5)).toThrow();
  });

  it('normalQuantile zgadza się ze scipy.stats.norm.ppf, także w ogonach', () => {
    for (const c of fixture.helpers.normalQuantile) close(normalQuantile(c.p), c.value, 1e-9, 1e-12);
    expect(normalQuantile(0)).toBe(-Infinity);
    expect(normalQuantile(1)).toBe(Infinity);
    expect(() => normalQuantile(1.5)).toThrow();
  });

  it('logistic i logit zgadzają się ze scipy.special.expit/logit i są swoimi odwrotnościami', () => {
    for (const c of fixture.helpers.logistic) close(logistic(c.x), c.value, 1e-14, 1e-300);
    for (const c of fixture.helpers.logit) close(logit(c.p), c.value, 1e-13, 1e-13);
    for (const p of [0.01, 0.3, 0.5, 0.97]) close(logistic(logit(p)), p, 1e-13);
  });
});

describe('Pomocniki: losowanie z rozkładu Poissona', () => {
  it('częstości wyników zgadzają się z szansami scipy.stats.poisson (małe i duże średnie)', () => {
    const N = 200_000;
    for (const c of fixture.helpers.poisson) {
      const rng = new Rng(11);
      const counts = new Array<number>(c.pmf.length + 50).fill(0);
      let sum = 0;
      let squares = 0;
      for (let i = 0; i < N; i++) {
        const k = drawPoisson(c.rate, rng);
        if (!(Number.isInteger(k) && k >= 0)) throw new Error(`zły wynik ${k}`);
        counts[Math.min(k, counts.length - 1)]++;
        sum += k;
        squares += k * k;
      }
      const m = sum / N;
      const v = squares / N - m * m;
      expect(Math.abs(m - c.mean)).toBeLessThan(5 * Math.sqrt(c.var / N));
      expect(Math.abs(v / c.var - 1)).toBeLessThan(0.03);
      c.pmf.forEach((p, k) => {
        const freq = counts[k] / N;
        expect(Math.abs(freq - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / N) + 1e-5);
      });
    }
  }, 60_000);

  it('średnia 0 daje zawsze 0, złe średnie są odrzucane, to samo ziarno daje ten sam ciąg', () => {
    const rng = new Rng(1);
    for (let i = 0; i < 10; i++) expect(drawPoisson(0, rng)).toBe(0);
    expect(() => drawPoisson(-1, rng)).toThrow();
    expect(() => drawPoisson(NaN, rng)).toThrow();
    const a = new Rng(5);
    const b = new Rng(5);
    for (let i = 0; i < 100; i++) expect(drawPoisson(37.5, a)).toBe(drawPoisson(37.5, b));
  });
});

// ───────────────────────────── tabela sesji ─────────────────────────────

describe('Tabela sesji: prawda zgodna z Pythonem', () => {
  it('telemetryTruth dla ustawień domyślnych i innych', () => {
    for (const c of fixture.telemetry.configs) {
      const t = telemetryTruth(c.config as Partial<TelemetryConfig>);
      const e = c.truth;
      closeArray(t.hardwareShares, e.hardwareShares);
      closeArray(t.durationMeanMin, e.durationMeanMin, 1e-12);
      closeArray(t.durationP95Min, e.durationP95Min, 1e-10);
      close(t.durationMeanOverall, e.durationMeanOverall);
      closeArray(t.loadMeanSec, e.loadMeanSec);
      close(t.loadMeanOverall, e.loadMeanOverall);
      for (const k of EVENT_KINDS) {
        closeArray(t.eventsPerSession[k], e.eventsPerSession[k]);
        close(t.eventsPerSessionOverall[k], e.eventsPerSessionOverall[k]);
        close(t.eventsPerMinuteOverall[k], e.eventsPerMinuteOverall[k]);
      }
      close(t.crashOverall, e.crashOverall);
      close(t.sessionsPerUser, e.sessionsPerUser);
      close(t.topOnePercentShare, e.topOnePercentShare);
      closeArray(t.dayChance, e.dayChance);
      closeArray(t.hourChance, e.hourChance);
      if (e.taskChanceByHardware === null) expect(t.taskChanceByHardware).toBeNull();
      else closeArray(t.taskChanceByHardware!, e.taskChanceByHardware);
      if (e.returnChanceByHardware === null) expect(t.returnChanceByHardware).toBeNull();
      else closeArray(t.returnChanceByHardware!, e.returnChanceByHardware);
    }
  });

  it('topUsersShare i paretoTopShare zgodne z Pythonem', () => {
    for (const c of fixture.telemetry.topUsersShare.cases) close(topUsersShare(fixture.telemetry.topUsersShare.counts, c.fraction), c.share);
    for (const c of fixture.telemetry.paretoTopShare) close(paretoTopShare(c.fraction, c.alpha), c.share);
    expect(topUsersShare([], 0.1)).toBeNaN();
    expect(topUsersShare([0, 0, 0], 0.1)).toBeNaN();
    expect(topUsersShare([7], 0.01)).toBe(1);
    expect(paretoTopShare(0.01, 1)).toBe(1); // średnia nie istnieje
    expect(paretoTopShare(0, 2)).toBe(0);
  });
});

describe('Tabela sesji: dane', () => {
  const table = generateTelemetry({}, new Rng(2026));

  it('to samo ziarno → te same dane, inne ziarno → inne; ustawienia domyślne nietknięte', () => {
    const before = JSON.stringify(DEFAULT_TELEMETRY);
    const a = generateTelemetry({ sessions: 300 }, new Rng(3));
    const b = generateTelemetry({ sessions: 300 }, new Rng(3));
    const c = generateTelemetry({ sessions: 300 }, new Rng(4));
    expect(Array.from(b.durationMin)).toEqual(Array.from(a.durationMin));
    expect(Array.from(b.events.error)).toEqual(Array.from(a.events.error));
    expect(Array.from(b.user)).toEqual(Array.from(a.user));
    expect(Array.from(c.durationMin)).not.toEqual(Array.from(a.durationMin));
    expect(JSON.stringify(DEFAULT_TELEMETRY)).toBe(before);
  });

  it('kolumny są spójne: kolejność startów, dzień, godzina, build, sprzęt użytkownika', () => {
    const cfg = table.config;
    expect(table.n).toBe(cfg.sessions);
    for (let i = 0; i < table.n; i++) {
      if (i > 0) expect(table.startMin[i]).toBeGreaterThanOrEqual(table.startMin[i - 1]);
      expect(table.day[i]).toBe(Math.floor(table.startMin[i] / 1440));
      expect(table.hour[i]).toBe(Math.floor((table.startMin[i] % 1440) / 60));
      expect(table.weekday[i]).toBe((cfg.startWeekday + table.day[i]) % 7);
      expect(table.build[i]).toBe(table.day[i] >= cfg.deployDay ? 1 : 0);
      expect(table.hardware[i]).toBe(table.truth.userHardware[table.user[i]]);
      expect(table.durationMin[i]).toBeGreaterThan(0);
      expect(table.loadSec[i]).toBeGreaterThan(0);
      expect(table.day[i]).toBeLessThan(cfg.days);
    }
    // sprzęt użytkowników dokładnie 25 / 45 / 30% z 1000
    const hw = [0, 0, 0];
    table.truth.userHardware.forEach((h) => hw[h]++);
    expect(hw).toEqual([250, 450, 300]);
    close(Array.from(table.truth.userWeight).reduce((a, b) => a + b, 0), 1, 1e-12);
    expect(Array.from(sessionsPerUser(table)).reduce((a, b) => a + b, 0)).toBe(table.n);
  });

  it('duża próba: średnie długości, tempa zdarzeń, awarie i rytmy zgadzają się z prawdą', () => {
    const big = generateTelemetry({ sessions: 60_000, users: 20_000 }, new Rng(7));
    const truth = telemetryTruth({ sessions: 60_000, users: 20_000 });
    for (let h = 0; h < 3; h++) {
      const d = Array.from(big.durationMin).filter((_, i) => big.hardware[i] === h);
      const expectedSd = truth.durationMeanMin[h] * Math.sqrt(Math.expm1(0.64));
      expect(Math.abs(mean(d) - truth.durationMeanMin[h])).toBeLessThan(5 * (expectedSd / Math.sqrt(d.length)));
    }
    let minutes = 0;
    const totals = { interaction: 0, teleport: 0, error: 0, stutter: 0 };
    for (let i = 0; i < big.n; i++) {
      minutes += big.durationMin[i];
      for (const k of EVENT_KINDS) totals[k] += big.events[k][i];
    }
    // tempo na minutę jest ważone udziałami sprzętu wśród SESJI, które przy wagach użytkowników trochę skaczą
    const hwSessions = [0, 0, 0];
    big.hardware.forEach((h) => hwSessions[h]++);
    for (const k of EVENT_KINDS) {
      const expectedRate =
        [0, 1, 2].reduce((a, h) => a + hwSessions[h] * DEFAULT_TELEMETRY.eventRatePerMin[k][h] * truth.durationMeanMin[h], 0) /
        [0, 1, 2].reduce((a, h) => a + hwSessions[h] * truth.durationMeanMin[h], 0);
      expect(Math.abs(totals[k] / minutes / expectedRate - 1)).toBeLessThan(0.04);
    }
    const crashExpected = [0, 1, 2].reduce((a, h) => a + (hwSessions[h] / big.n) * DEFAULT_TELEMETRY.crashChance[h], 0);
    expect(Math.abs(mean(big.crash) - crashExpected)).toBeLessThan(0.01);
    expect(Math.abs(mean(big.task) - 0.4)).toBeLessThan(0.01);
    expect(Math.abs(mean(big.returned) - 0.25)).toBeLessThan(0.01);
    // dni tygodnia: udział sesji ≈ prawda
    const perWeekday = new Array(7).fill(0);
    big.weekday.forEach((w) => perWeekday[w]++);
    const chanceWeekday = new Array(7).fill(0);
    truth.dayChance.forEach((c, d) => (chanceWeekday[d % 7] += c));
    perWeekday.forEach((c, w) => expect(Math.abs(c / big.n - chanceWeekday[w])).toBeLessThan(0.01));
    const perHour = new Array(24).fill(0);
    big.hour.forEach((h) => perHour[h]++);
    perHour.forEach((c, h) => expect(Math.abs(c / big.n - truth.hourChance[h])).toBeLessThan(0.006));
  });

  it('długi ogon aktywności: 1% użytkowników robi dużą część ruchu, zgodnie z wagami', () => {
    const counts = sessionsPerUser(table);
    const shareSessions = topUsersShare(counts, 0.01);
    const shareWeights = topUsersShare(table.truth.userWeight, 0.01);
    expect(shareWeights).toBeGreaterThan(0.2);
    expect(Math.abs(shareSessions - shareWeights)).toBeLessThan(0.08);
    // wielu użytkowników ma po kilka sesji
    expect(Array.from(counts).filter((c) => c >= 3).length).toBeGreaterThan(100);
    // przy dużym α ruch jest prawie równy; teoria Pareto sprawdza się dla wielu użytkowników
    const even = generateTelemetry({ sessions: 1, users: 100_000, userActivityAlpha: 2 }, new Rng(1));
    expect(Math.abs(topUsersShare(even.truth.userWeight, 0.01) - paretoTopShare(0.01, 2))).toBeLessThan(0.02);
  });

  it('wynik sesji: przełącznik zależności (sprzęt, długość, awaria) działa, a „none" nic nie wiąże', () => {
    const n = 40_000;
    const byHw = generateTelemetry({ sessions: n, users: 10_000, taskDependsOn: 'hardware' }, new Rng(9));
    const t = telemetryTruth({ taskDependsOn: 'hardware' }).taskChanceByHardware!;
    for (let h = 0; h < 3; h++) {
      const flags = Array.from(byHw.task).filter((_, i) => byHw.hardware[i] === h);
      expect(Math.abs(mean(flags) - t[h])).toBeLessThan(5 * Math.sqrt((t[h] * (1 - t[h])) / flags.length));
      Array.from(byHw.truth.taskChance).forEach((p, i) => byHw.hardware[i] === h && close(p, t[h], 1e-12));
    }
    const byDuration = generateTelemetry({ sessions: n, users: 10_000, returnDependsOn: 'duration', outcomeStrength: 1 }, new Rng(9));
    expect(pearson(Array.from(byDuration.durationMin, Math.log), byDuration.returned)).toBeGreaterThan(0.15);
    const byCrash = generateTelemetry({ sessions: n, users: 10_000, taskDependsOn: 'crash', outcomeStrength: 1 }, new Rng(9));
    const pCrash = mean(Array.from(byCrash.task).filter((_, i) => byCrash.crash[i] === 1));
    const pOk = mean(Array.from(byCrash.task).filter((_, i) => byCrash.crash[i] === 0));
    close(pCrash, logistic(logit(0.4) - 1), 0, 0.03);
    close(pOk, 0.4, 0, 0.015);
    const none = generateTelemetry({ sessions: n, users: 10_000 }, new Rng(9));
    expect(Math.abs(pearson(Array.from(none.durationMin, Math.log), none.returned))).toBeLessThan(0.025);
  });

  it('przypadki brzegowe: zero sesji, szanse 0 i 1, złe ustawienia', () => {
    const empty = generateTelemetry({ sessions: 0, users: 0 }, new Rng(1));
    expect(empty.n).toBe(0);
    expect(empty.durationMin.length).toBe(0);
    expect(sessionsPerUser(empty).length).toBe(0);
    const sure = generateTelemetry({ sessions: 200, taskChance: 1, returnChance: 0, taskDependsOn: 'duration' }, new Rng(1));
    expect(mean(sure.task)).toBe(1);
    expect(mean(sure.returned)).toBe(0);
    const one = generateTelemetry({ sessions: 1, users: 1 }, new Rng(1));
    expect(one.user[0]).toBe(0);
    expect(() => generateTelemetry({ sessions: 5, users: 0 }, new Rng(1))).toThrow();
    expect(() => generateTelemetry({ days: 0 }, new Rng(1))).toThrow();
    expect(() => generateTelemetry({ durationMedianMin: [1, 0, 2] }, new Rng(1))).toThrow();
    expect(() => generateTelemetry({ taskDependsOn: 'zodiak' as never }, new Rng(1))).toThrow();
    expect(() => generateTelemetry({ hardwareShares: [0, 0, 0] }, new Rng(1))).toThrow();
  });
});

// ───────────────────────────── czasy klatek ─────────────────────────────

describe('Czasy klatek: FPS dobrze i źle, percentyle, „1% najgorszych"', () => {
  it('frameStats zgodne z numpy', () => {
    for (const c of fixture.frames.frameStats) {
      const s = frameStats(c.frameMs);
      expect(s.frames).toBe(c.frames);
      for (const key of ['totalMs', 'meanFrameMs', 'medianMs', 'p95Ms', 'p99Ms', 'fps', 'fpsMeanOfInstant', 'worstOnePercentMs', 'onePercentLowFps', 'fpsAtP99'] as const) {
        close(s[key], c[key], 1e-11);
      }
      expect(s.fpsMeanOfInstant).toBeGreaterThan(s.fps); // średnia z chwilowych FPS zawsze zawyża
    }
    const empty = frameStats([]);
    expect(empty.frames).toBe(0);
    expect(empty.fps).toBeNaN();
    const one = frameStats([20]);
    expect(one.fps).toBe(50);
    expect(one.worstOnePercentMs).toBe(20);
  });

  it('fpsBySegment zgodne z numpy; zła średnia odcinków ≠ dobra średnia całości', () => {
    for (const c of fixture.frames.fpsBySegment) {
      let frames: number[];
      let segment: number[];
      if ('runs' in c && c.runs) {
        frames = c.runs.flatMap((r) => new Array<number>(r.count).fill(r.frameMs));
        segment = c.runs.flatMap((r) => new Array<number>(r.count).fill(r.segment));
      } else {
        frames = (c as { frameMs: number[] }).frameMs;
        segment = (c as { segment: number[] }).segment;
      }
      const r = fpsBySegment(frames, segment);
      r.perSegment.forEach((s, k) => {
        expect(s.frames).toBe(c.perSegment[k].frames);
        close(s.totalMs, c.perSegment[k].totalMs, 1e-12);
        close(s.fps, c.perSegment[k].fps, 1e-12);
      });
      close(r.meanOfSegmentFps, c.meanOfSegmentFps, 1e-12);
      close(r.overallFps, c.overallFps, 1e-12);
    }
    // odcinki z lekcji 12.8 (2 min po 100 FPS, 1 min po 80, 1 min po 50): zła średnia 76,7, dobra 82,5
    const three = frameSeriesTruth({ segments: THREE_SEGMENTS, stutterChance: 0 });
    close(three.fpsOverall, 82.5, 1e-12);
    close(three.fpsMeanOfSegments, 230 / 3, 1e-12);
    expect(fpsBySegment([], []).overallFps).toBeNaN();
    expect(() => fpsBySegment([1, 2], [0])).toThrow();
  });

  it('frameSeriesTruth zgodne z Pythonem', () => {
    for (const c of fixture.frames.frameSeriesTruth) {
      const t = frameSeriesTruth(c.config as never);
      t.segments.forEach((s, k) => {
        const e = c.truth.segments[k];
        expect(s.zone).toBe(e.zone);
        for (const key of ['baseMs', 'medianSmoothMs', 'meanFrameMs', 'fps', 'expectedFrames'] as const) close(s[key], e[key], 1e-12);
      });
      close(t.fpsOverall, c.truth.fpsOverall, 1e-12);
      close(t.fpsMeanOfSegments, c.truth.fpsMeanOfSegments, 1e-12);
    }
  });
});

describe('Czasy klatek: generator', () => {
  it('powtarzalność, spójność kolumn, przycięcia = gładka klatka + długość przycięcia', () => {
    const a = generateFrameSeries({ segments: THREE_SEGMENTS }, new Rng(4));
    const b = generateFrameSeries({ segments: THREE_SEGMENTS }, new Rng(4));
    expect(Array.from(b.frameMs)).toEqual(Array.from(a.frameMs));
    let clock = 0;
    let ends = 0;
    const segEnd = THREE_SEGMENTS.map((s) => (ends += s.seconds * 1000));
    for (let i = 0; i < a.n; i++) {
      close(a.startMs[i], clock, 1e-12, 1e-9);
      expect(a.startMs[i]).toBeLessThan(segEnd[a.segment[i]]);
      if (i > 0) expect(a.segment[i]).toBeGreaterThanOrEqual(a.segment[i - 1]);
      close(a.frameMs[i] - a.smoothMs[i], a.stutter[i] ? 100 : 0, 1e-12, 1e-9);
      clock += a.frameMs[i];
    }
    expect(clock).toBeGreaterThanOrEqual(180_000);
    expect(new Set(a.segment).size).toBe(3);
  });

  it('długa seria: średnia gładkiej klatki = czas strefy, FPS = prawda, autokorelacja ≈ ustawiona, przycięcia ≈ 1%', () => {
    const cfg = { segments: [{ zone: 'arena' as ZoneId, seconds: 3600 }] };
    const s = generateFrameSeries(cfg, new Rng(8));
    const truth = frameSeriesTruth(cfg);
    close(mean(s.smoothMs), truth.segments[0].baseMs, 0.01);
    close(mean(s.stutter), 0.01, 0, 0.002);
    const stats = frameStats(s.frameMs);
    close(stats.fps, truth.fpsOverall, 0.01);
    close(lag1(Array.from(s.smoothMs, Math.log)), 0.9, 0, 0.01);
    expect(stats.fpsMeanOfInstant).toBeGreaterThan(stats.fps);
    expect(stats.worstOnePercentMs).toBeGreaterThan(100); // 1% najgorszych to przycięcia
  });

  it('przypadki brzegowe: bez drgania, bez autokorelacji, pusty odcinek, złe ustawienia', () => {
    const flat = generateFrameSeries({ jitter: 0, stutterChance: 0, segments: [{ zone: 'hol', seconds: 1 }] }, new Rng(1));
    expect(flat.n).toBe(80); // 12,5 ms → 80 klatek na sekundę
    expect(new Set(flat.frameMs).size).toBe(1);
    const indep = generateFrameSeries({ autocorrelation: 0, stutterChance: 0, segments: [{ zone: 'hol', seconds: 600 }] }, new Rng(2));
    expect(Math.abs(lag1(Array.from(indep.smoothMs, Math.log)))).toBeLessThan(0.02);
    const gap = generateFrameSeries({ segments: [{ zone: 'hol', seconds: 0 }, { zone: 'arena', seconds: 1 }] }, new Rng(3));
    expect(Array.from(gap.segment).every((k) => k === 1)).toBe(true);
    const always = generateFrameSeries({ stutterChance: 1, segments: [{ zone: 'hol', seconds: 2 }] }, new Rng(3));
    expect(mean(always.stutter)).toBe(1);
    expect(() => generateFrameSeries({ autocorrelation: 1 }, new Rng(1))).toThrow();
    expect(() => generateFrameSeries({ segments: [] }, new Rng(1))).toThrow();
    expect(() => generateFrameSeries({ segments: [{ zone: 'piwnica' as ZoneId, seconds: 1 }] }, new Rng(1))).toThrow();
  });
});

// ───────────────────────────── próbki, mieszanki, pary ─────────────────────────────

describe('Wiele próbek na sesję', () => {
  it('prawda zgodna z Pythonem (z pełnej macierzy kowariancji)', () => {
    for (const c of fixture.clustered) {
      const t = clusteredSamplesTruth(c.config);
      for (const key of ['designEffect', 'effectiveN', 'seMean', 'naiveSeMean'] as const) close(t[key], c.truth[key], 1e-12);
    }
  });

  it('rozrzut średniej między powtórzeniami ≈ prawdziwy błąd standardowy, nie naiwny', () => {
    const truth = clusteredSamplesTruth({});
    const means: number[] = [];
    for (let k = 0; k < 600; k++) means.push(mean(generateClusteredSamples({}, new Rng(1000 + k)).value));
    close(sd(means), truth.seMean, 0.12);
    expect(sd(means)).toBeGreaterThan(3 * truth.naiveSeMean);
  });

  it('kolumny i skrajne korelacje: 0 = sesje bez różnic, 1 = próbki w sesji identyczne', () => {
    const d = generateClusteredSamples({ sessions: 3, samplesPerSession: 4 }, new Rng(1));
    expect(Array.from(d.session)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]);
    const zero = generateClusteredSamples({ withinSessionCorrelation: 0 }, new Rng(1));
    expect(Array.from(zero.sessionLevel).every((x) => x === 20)).toBe(true);
    const one = generateClusteredSamples({ withinSessionCorrelation: 1, sessions: 3, samplesPerSession: 5 }, new Rng(1));
    for (let s = 0; s < 3; s++) expect(new Set(one.value.slice(s * 5, s * 5 + 5)).size).toBe(1);
    expect(generateClusteredSamples({ sessions: 0 }, new Rng(1)).n).toBe(0);
    expect(() => generateClusteredSamples({ withinSessionCorrelation: 1.2 }, new Rng(1))).toThrow();
  });
});

describe('Mieszanka dwóch garbów', () => {
  it('średnia, wariancja, gęstość i dystrybuanta zgodne ze scipy (całki numeryczne)', () => {
    for (const c of fixture.mixture) {
      const cfg = { zone: c.config.zone as ZoneId, weakShare: c.config.weakShare, sdMs: c.config.sdMs };
      const t = mixtureTruth(cfg);
      closeArray(t.means, c.means);
      close(t.mean, c.mean, 1e-9);
      close(t.variance, c.variance, 1e-8);
      for (const p of c.points) {
        close(mixtureDensity(p.x, cfg), p.density, 1e-10, 1e-15);
        close(mixtureCdf(p.x, cfg), p.cdf, 1e-10, 1e-15);
      }
    }
  });

  it('dystrybuanta rośnie od 0 do 1, a gęstość ma pole 1', () => {
    let prev = 0;
    let area = 0;
    for (let x = 0; x <= 45; x += 0.01) {
      const c = mixtureCdf(x);
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
      area += mixtureDensity(x) * 0.01;
    }
    close(area, 1, 0, 1e-4);
    expect(mixtureCdf(-100)).toBeLessThan(1e-12);
    close(mixtureCdf(100), 1, 0, 1e-12);
  });

  it('dane: dokładnie 400 słabych i 600 mocnych, średnia i rozrzut ≈ prawda', () => {
    const m = generateMixture({}, new Rng(3));
    expect(Array.from(m.hardware).filter((h) => h === 0).length).toBe(400);
    expect(Array.from(m.hardware).filter((h) => h === 2).length).toBe(600);
    const big = generateMixture({ n: 100_000, mode: 'random' }, new Rng(3));
    const t = mixtureTruth({});
    close(mean(big.value), t.mean, 0, 0.05);
    close(sd(big.value), t.totalSd, 0.01);
    expect(generateMixture({ n: 0 }, new Rng(1)).value.length).toBe(0);
    expect(() => generateMixture({ sdMs: 0 }, new Rng(1))).toThrow();
  });
});

describe('Pary powiązanych zmiennych', () => {
  it('prawdziwe korelacje zgodne z Pythonem (wzory sprawdzone tam na 400 000 punktów)', () => {
    for (const c of fixture.pairs) {
      const t = relatedPairTruth(c.config as never);
      close(t.pearson, c.truth.pearson, 1e-12, 1e-15);
      close(t.spearman, c.truth.spearman, 1e-12, 1e-15);
      close(t.kendall, c.truth.kendall, 1e-12, 1e-15);
    }
  });

  it('wylosowane pary mają korelacje bliskie prawdy dla każdego kształtu', () => {
    for (const c of fixture.pairs) {
      const p = generateRelatedPair({ ...(c.config as Partial<RelatedPairConfig>), n: 60_000 }, new Rng(21));
      expect(Math.abs(pearson(p.x, p.y) - c.truth.pearson)).toBeLessThan(0.02);
      expect(Math.abs(pearson(ranks(p.x), ranks(p.y)) - c.truth.spearman)).toBeLessThan(0.02);
      const small = generateRelatedPair({ ...(c.config as Partial<RelatedPairConfig>), n: 2500 }, new Rng(22));
      expect(Math.abs(kendall(small.x, small.y) - c.truth.kendall)).toBeLessThan(0.04);
    }
  });

  it('krzywa rosnąca: Pearson zaniża siłę, Spearman nie; litera U: korelacje ≈ 0 mimo silnej zależności', () => {
    const t = relatedPairTruth({ shape: 'curvedIncreasing', strength: 0.9, curvature: 1.5 });
    expect(t.pearson).toBeLessThan(t.spearman);
    const u = generateRelatedPair({ shape: 'uShape', strength: 0.95, n: 20_000 }, new Rng(5));
    const zx2 = Array.from(u.x, (x) => ((x - 500) / 100) ** 2);
    expect(pearson(zx2, u.y)).toBeGreaterThan(0.9);
    expect(Math.abs(pearson(u.x, u.y))).toBeLessThan(0.03);
  });

  it('siła 1 daje idealną prostą; złe ustawienia są odrzucane', () => {
    const p = generateRelatedPair({ strength: 1, n: 50 }, new Rng(1));
    close(pearson(p.x, p.y), 1, 0, 1e-12);
    const q = generateRelatedPair({ strength: -1, n: 50 }, new Rng(1));
    close(pearson(q.x, q.y), -1, 0, 1e-12);
    expect(generateRelatedPair({ n: 0 }, new Rng(1)).x.length).toBe(0);
    expect(() => generateRelatedPair({ strength: 1.1 }, new Rng(1))).toThrow();
    expect(() => generateRelatedPair({ shape: 'spirala' as never }, new Rng(1))).toThrow();
  });
});

describe('Czwórka Anscombe’a', () => {
  it('dane i statystyki zgodne z Pythonem (scipy.stats.linregress, pearsonr)', () => {
    fixture.anscombe.forEach((e, k) => {
      const d = ANSCOMBE_QUARTET[k];
      expect(d.name).toBe(e.name);
      expect(d.x).toEqual(e.x);
      expect(d.y).toEqual(e.y);
      close(mean(d.x), e.meanX);
      close(mean(d.y), e.meanY, 1e-13);
      close(sd(d.x) ** 2, e.varX, 1e-12);
      close(sd(d.y) ** 2, e.varY, 1e-12);
      const r = pearson(d.x, d.y);
      close(r, e.pearson, 1e-12);
      const slope = (r * sd(d.y)) / sd(d.x);
      close(slope, e.slope, 1e-12);
      close(mean(d.y) - slope * mean(d.x), e.intercept, 1e-12);
    });
  });
});

// ───────────────────────────── lekcje 0.2, 0.3, 1.14 ─────────────────────────────

describe('Kartoteka kolumn (lekcja 0.2)', () => {
  it('dwanaście kolumn, wszystkie rodzaje danych, wartości zgodne z rodzajem', () => {
    const cat = generateColumnCatalog(40, new Rng(6));
    expect(cat.columns.length).toBe(12);
    expect(new Set(cat.columns.map((c) => c.kind))).toEqual(new Set(DATA_KINDS));
    for (const kind of DATA_KINDS) expect(DATA_KIND_RULES[kind].name.length).toBeGreaterThan(0);
    for (const c of cat.columns) {
      expect(c.values.length).toBe(40);
      if (c.levels) for (const v of c.values) expect(c.levels).toContain(v);
      if (c.kind === 'binary') for (const v of c.values) expect([0, 1]).toContain(v);
      if (c.kind === 'count') for (const v of c.values as number[]) expect(Number.isInteger(v) && v >= 0).toBe(true);
      if (c.kind === 'direction') for (const v of c.values as number[]) expect(v >= 0 && v < 360).toBe(true);
      if (c.kind === 'time') for (let i = 1; i < 40; i++) expect((c.values as number[])[i]).toBeGreaterThan((c.values as number[])[i - 1]);
      if (c.kind === 'position3d') for (const p of c.values as [number, number, number][]) expect(ZONES.some((z) => {
        const b = zoneBounds(z);
        return p[0] >= b.min[0] - 0.01 && p[0] <= b.max[0] + 0.01 && p[2] >= b.min[2] - 0.01 && p[2] <= b.max[2] + 0.01;
      })).toBe(true);
    }
    expect(JSON.stringify(generateColumnCatalog(40, new Rng(6)))).toBe(JSON.stringify(cat));
    expect(generateColumnCatalog(0, new Rng(1)).columns.every((c) => c.values.length === 0)).toBe(true);
  });
});

describe('Poziomy obserwacji (lekcja 0.3)', () => {
  const lv = generateObservationLevels({}, new Rng(12));

  it('liczby wierszy na każdym poziomie się zgadzają', () => {
    const S = lv.sessions.n;
    expect(S).toBe(15);
    const sum = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0);
    expect(sum(lv.sessions.samples)).toBe(lv.samples.n);
    expect(sum(lv.sessions.events)).toBe(lv.events.n);
    expect(sum(lv.users.sessions)).toBe(S);
    expect(sum(lv.users.samples)).toBe(lv.samples.n);
    expect(sum(lv.days.sessions)).toBe(S);
    expect(sum(lv.days.events)).toBe(lv.events.n);
    expect(lv.rowCounts).toEqual({ samples: lv.samples.n, events: lv.events.n, sessions: S, users: lv.users.n, days: 3 });
    expect(lv.rowCounts.samples).toBeGreaterThan(10 * lv.rowCounts.sessions); // dużo wierszy, mało niezależnych jednostek
    for (let s = 0; s < S; s++) expect(lv.sessions.samples[s]).toBe(Math.ceil(lv.sessions.durationSec[s] / 10));
    for (let d = 0; d < 3; d++) expect(lv.days.users[d]).toBeLessThanOrEqual(lv.days.sessions[d]);
  });

  it('próbki i zdarzenia leżą w czasie sesji i w swoich strefach; sesje startują w Holu', () => {
    for (let i = 0; i < lv.samples.n; i++) {
      const s = lv.samples.session[i];
      expect(lv.samples.tSec[i]).toBeLessThan(lv.sessions.durationSec[s]);
      expect(lv.samples.user[i]).toBe(lv.sessions.user[s]);
      const b = zoneBounds(ZONES[lv.samples.zone[i]]);
      expect(lv.samples.x[i]).toBeGreaterThanOrEqual(b.min[0]);
      expect(lv.samples.x[i]).toBeLessThanOrEqual(b.max[0]);
      expect(lv.samples.z[i]).toBeGreaterThanOrEqual(b.min[2]);
      expect(lv.samples.z[i]).toBeLessThanOrEqual(b.max[2]);
      if (lv.samples.tSec[i] === 0) expect(ZONES[lv.samples.zone[i]].id).toBe('hol');
    }
    for (let i = 0; i < lv.events.n; i++) {
      expect(lv.events.tSec[i]).toBeLessThan(lv.sessions.durationSec[lv.events.session[i]]);
      expect(lv.events.kind[i]).toBeLessThan(EVENT_KINDS.length);
    }
    // sąsiedztwo stref jest symetryczne i dotyczy istniejących stref
    for (const [a, list] of Object.entries(ZONE_NEIGHBORS)) for (const b of list) expect(ZONE_NEIGHBORS[b]).toContain(a as ZoneId);
    expect(zoneById('hol')).toBeTruthy();
  });

  it('powtarzalność i przypadki brzegowe', () => {
    expect(JSON.stringify(generateObservationLevels({}, new Rng(12)).rowCounts)).toBe(JSON.stringify(lv.rowCounts));
    const none = generateObservationLevels({ sessions: 0, users: 0 }, new Rng(1));
    expect(none.rowCounts).toEqual({ samples: 0, events: 0, sessions: 0, users: 0, days: 3 });
    const quiet = generateObservationLevels({ eventRatePerMin: { interaction: 0, teleport: 0, error: 0, stutter: 0 } }, new Rng(1));
    expect(quiet.events.n).toBe(0);
    expect(() => generateObservationLevels({ sessions: 3, users: 0 }, new Rng(1))).toThrow();
    expect(() => generateObservationLevels({ sampleEverySec: 0 }, new Rng(1))).toThrow();
  });
});

describe('Paradoks Simpsona (lekcja 1.14)', () => {
  it('prawda zgodna z Pythonem', () => {
    for (const c of fixture.simpson) {
      const t = simpsonTruth(c.config as never);
      closeArray(t.weak, c.truth.weak);
      closeArray(t.strong, c.truth.strong);
      for (const key of ['overallBefore', 'overallAfter', 'overallDiff', 'shareShiftToReverse'] as const) close(t[key], c.truth[key], 1e-12, 1e-14);
      expect(t.paradox).toBe(c.truth.paradox);
    }
  });

  it('dane bez szumu dają dokładnie liczby z prawdy; skład jest dokładny', () => {
    const d = generateSimpson({ sdMs: 0 }, new Rng(1));
    const t = simpsonTruth({});
    const avg = (g: number, hw?: number) =>
      mean(Array.from(d.frameMs).filter((_, i) => d.group[i] === g && (hw === undefined || d.hardware[i] === hw)));
    close(avg(0), t.overallBefore, 1e-12);
    close(avg(1), t.overallAfter, 1e-12);
    close(avg(1, 0) - avg(0, 0), -1, 1e-12);
    close(avg(1, 2) - avg(0, 2), -1, 1e-12);
    expect(Array.from(d.hardware.slice(0, 200)).filter((h) => h === 0).length).toBe(40);
    expect(Array.from(d.hardware.slice(200)).filter((h) => h === 0).length).toBe(120);
    expect(avg(1)).toBeGreaterThan(avg(0)); // razem gorzej, choć w każdej klasie lepiej
  });

  it('bez zmiany składu paradoksu nie ma; złe ustawienia są odrzucane', () => {
    expect(simpsonTruth({ weakShareAfter: 0.2 }).paradox).toBe(false);
    expect(simpsonTruth({ weakShareAfter: 0.2 }).overallDiff).toBeCloseTo(-1, 12);
    expect(() => generateSimpson({ weakShareBefore: 2 }, new Rng(1))).toThrow();
  });
});

// ───────────────────────────── wydajność ─────────────────────────────

describe('Wydajność', () => {
  it('tabela 100 000 sesji, godzina klatek i milion losowań Poissona mieszczą się w rozsądnym czasie', () => {
    let t0 = performance.now();
    generateTelemetry({ sessions: 100_000, users: 20_000 }, new Rng(1));
    const tTable = performance.now() - t0;
    t0 = performance.now();
    const s = generateFrameSeries({ segments: [{ zone: 'arena', seconds: 3600 }] }, new Rng(1));
    const tFrames = performance.now() - t0;
    t0 = performance.now();
    frameStats(s.frameMs);
    const tStats = performance.now() - t0;
    const rng = new Rng(1);
    t0 = performance.now();
    let acc = 0;
    for (let i = 0; i < 1_000_000; i++) acc += drawPoisson(i % 2 ? 3 : 40, rng);
    const tPoisson = performance.now() - t0;
    console.log(
      `[wydajność telemetry] 100k sesji: ${tTable.toFixed(0)} ms; ${s.n} klatek (1 h): ${tFrames.toFixed(0)} ms; frameStats: ${tStats.toFixed(0)} ms; 1M × Poisson: ${tPoisson.toFixed(0)} ms (${acc > 0 ? 'ok' : ''})`,
    );
    expect(tTable).toBeLessThan(5000);
    expect(tFrames).toBeLessThan(2000);
    expect(tPoisson).toBeLessThan(3000);
  });
});
