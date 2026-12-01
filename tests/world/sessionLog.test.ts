import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  CRASH_CHANCE,
  DEFAULT_PLAYER_WORLD,
  HARDWARE_SHARES,
  HOURLY_RHYTHM,
  NEW_BUILD_SHARE,
  SESSION_FRAME_LOG_SD,
  STUTTER_RATE_PER_MIN,
  ZONES,
  addStutterSessions,
  drawCutCounts,
  drawPlayerWorld,
  drawSessionDurations,
  drawSessionFrames,
  drawSessionLog,
  drawStandardNormals,
  durationsFromZ,
  meanDuration,
  playerSessionZoneAt,
  sampleCount,
  sessionFramesTruth,
  sessionZoneSamples,
  wrapDegrees,
  zeroEventShare,
  zoneBounds,
  zoneFrameMs,
} from '../../src/world';
import { mean, median, sd, seShare } from './helpers';

const share = (xs: ArrayLike<number>, v: number): number => Array.from(xs).filter((x) => x === v).length / xs.length;

describe('drawSessionFrames — czas klatki sesji (lekcja 0.1)', () => {
  it('to samo ziarno → te same dane; inne → inne', () => {
    const a = drawSessionFrames(50, new Rng(1));
    const b = drawSessionFrames(50, new Rng(1));
    const c = drawSessionFrames(50, new Rng(2));
    expect(Array.from(b.frameMs)).toEqual(Array.from(a.frameMs));
    expect(Array.from(b.hardware)).toEqual(Array.from(a.hardware));
    expect(Array.from(c.frameMs)).not.toEqual(Array.from(a.frameMs));
  });

  it('pierwsze sesje nie zależą od n; wartości zaokrąglone do 0,1 ms i nie mniejsze niż minimum', () => {
    const small = drawSessionFrames(10, new Rng(5));
    const big = drawSessionFrames(100, new Rng(5));
    expect(Array.from(big.frameMs.slice(0, 10))).toEqual(Array.from(small.frameMs));
    for (const v of big.frameMs) {
      expect(Math.abs(v * 10 - Math.round(v * 10))).toBeLessThan(1e-9);
      expect(v).toBeGreaterThanOrEqual(0.1);
    }
  });

  it('udziały klas, średnia i odchylenie zgodne z prawdą przy wielu losowaniach', () => {
    const n = 40000;
    const d = drawSessionFrames(n, new Rng(11), { decimals: null });
    for (const k of [0, 1, 2]) expect(Math.abs(share(d.hardware, k) - HARDWARE_SHARES[k])).toBeLessThan(4 * seShare(HARDWARE_SHARES[k], n));
    const truth = sessionFramesTruth();
    expect(truth.classMs).toEqual([zoneFrameMs('arena', 0), zoneFrameMs('arena', 1), zoneFrameMs('arena', 2)]);
    expect(Math.abs(mean(d.frameMs) - truth.mean)).toBeLessThan((4 * truth.sd) / Math.sqrt(n));
    expect(sd(d.frameMs)).toBeCloseTo(truth.sd, 1);
    // średnia w klasie słabej ≈ czas klasy
    const weak = Array.from(d.frameMs).filter((_, i) => d.hardware[i] === 0);
    expect(Math.abs(mean(weak) - truth.classMs[0])).toBeLessThan(0.1);
  });

  it('prawda dla domyślnych ustawień: średnia 19,05 ms, kwadrat rozrzutu 15,05', () => {
    const t = sessionFramesTruth();
    expect(t.mean).toBeCloseTo(0.25 * 25 + 0.45 * 20 + 0.3 * 16, 10);
    expect(t.spreadSq).toBeCloseTo(15.0475, 3);
  });
});

describe('drawSessionLog — pełny wiersz sesji (lekcja 0.2)', () => {
  it('to samo ziarno → te same wiersze; pierwsze wiersze nie zależą od n', () => {
    const a = drawSessionLog(30, new Rng(3));
    const b = drawSessionLog(30, new Rng(3));
    const c = drawSessionLog(10, new Rng(3));
    expect(b).toEqual(a);
    expect(Array.from(a.frameMs.slice(0, 10))).toEqual(Array.from(c.frameMs));
    expect(a.endPos.slice(0, 10)).toEqual(c.endPos);
    expect(drawSessionLog(30, new Rng(4)).frameMs).not.toEqual(a.frameMs);
  });

  it('zakresy kolumn', () => {
    const t = drawSessionLog(2000, new Rng(8));
    expect(t.n).toBe(2000);
    for (let i = 0; i < t.n; i++) {
      expect(t.zone[i]).toBeLessThan(ZONES.length);
      expect(t.hardware[i]).toBeLessThanOrEqual(2);
      expect(t.frameMs[i]).toBeGreaterThan(0);
      expect(t.minutes[i]).toBeGreaterThanOrEqual(1);
      expect(t.startMin[i]).toBeLessThan(1440);
      expect(t.yawDeg[i]).toBeLessThan(360);
      expect([0, 1]).toContain(t.crash[i]);
      expect([0, 1]).toContain(t.build[i]);
      const p = t.endPos[i];
      expect(p[1]).toBe(0);
      const inside = ZONES.some((z) => {
        const { min, max } = zoneBounds(z);
        return p[0] >= min[0] - 0.05 && p[0] <= max[0] + 0.05 && p[2] >= min[2] - 0.05 && p[2] <= max[2] + 0.05;
      });
      expect(inside).toBe(true);
    }
  });

  it('udziały, tempa i rozrzuty zgodne z parametrami świata', () => {
    const n = 30000;
    const t = drawSessionLog(n, new Rng(21));
    for (const k of [0, 1, 2]) expect(Math.abs(share(t.hardware, k) - HARDWARE_SHARES[k])).toBeLessThan(4 * seShare(HARDWARE_SHARES[k], n));
    // szansa startu w Holu = 2 / 6 punktów startowych
    expect(Math.abs(share(t.zone, 0) - 2 / 6)).toBeLessThan(4 * seShare(2 / 6, n));
    expect(Math.abs(mean(t.build) - NEW_BUILD_SHARE)).toBeLessThan(4 * seShare(NEW_BUILD_SHARE, n));
    // awaria w klasie słabej
    const weakCrash = Array.from(t.crash).filter((_, i) => t.hardware[i] === 0);
    expect(Math.abs(mean(weakCrash) - CRASH_CHANCE[0])).toBeLessThan(4 * seShare(CRASH_CHANCE[0], weakCrash.length));
    // przycięcia: średnio tempo × minuty
    const ratio = mean(t.stutters) / mean(t.minutes);
    expect(ratio).toBeGreaterThan(STUTTER_RATE_PER_MIN * 0.9);
    expect(ratio).toBeLessThan(STUTTER_RATE_PER_MIN * 1.1);
    // długość: mediana 12 min
    expect(median(t.minutes)).toBeGreaterThanOrEqual(11);
    expect(median(t.minutes)).toBeLessThanOrEqual(13);
    // czas klatki: logarytm stosunku do czasu strefy ma odchylenie ≈ 0,12
    const logRatio = Array.from(t.frameMs).map((v, i) => Math.log(v / zoneFrameMs(ZONES[t.zone[i]].id, t.hardware[i] as 0 | 1 | 2)));
    expect(Math.abs(mean(logRatio))).toBeLessThan(0.005);
    expect(sd(logRatio)).toBeCloseTo(SESSION_FRAME_LOG_SD, 2);
    // kierunek skupiony wokół północy: kąty po stronie zachodniej zapisane jako 352°, 355° …
    const signed = Array.from(t.yawDeg).map((a) => (a > 180 ? a - 360 : a));
    expect(Math.abs(mean(signed))).toBeLessThan(0.3);
    expect(sd(signed)).toBeCloseTo(8, 0);
    // godzina startu według rytmu doby: szczyt o 20, dołek nad ranem
    const hour = Array.from(t.startMin).map((m) => Math.floor(m / 60));
    const total = HOURLY_RHYTHM.reduce((a, b) => a + b, 0);
    expect(Math.abs(share(hour, 20) - HOURLY_RHYTHM[20] / total)).toBeLessThan(4 * seShare(HOURLY_RHYTHM[20] / total, n));
  });

  it('kierunek wokół zadanego kąta i wrapDegrees', () => {
    const t = drawSessionLog(5000, new Rng(2), { yawCenterDeg: 90, yawSpreadDeg: 5 });
    expect(Math.abs(mean(t.yawDeg) - 90)).toBeLessThan(0.5);
    expect(wrapDegrees(-10)).toBe(350);
    expect(wrapDegrees(370)).toBe(10);
    expect(wrapDegrees(360)).toBe(0);
  });

  it('zły parametr → błąd', () => {
    expect(() => drawSessionLog(5, new Rng(1), { returnChance: 1.5 })).toThrow();
    expect(() => drawSessionLog(-1, new Rng(1))).toThrow();
    expect(() => drawSessionLog(5, new Rng(1), { hourlyRhythm: [...HOURLY_RHYTHM, 1] })).toThrow(/24 wartości/);
    expect(() => drawPlayerWorld({ hourlyRhythm: HOURLY_RHYTHM.slice(0, 23) }, new Rng(1))).toThrow(/24 wartości/);
  });

  it('drawPlayerWorld: strefa z wyjściem tylko do Areny w sesji bez Areny daje czytelny błąd', () => {
    const chain = { ...DEFAULT_PLAYER_WORLD.chain, next: { ...DEFAULT_PLAYER_WORLD.chain.next, tunel: { arena: 1 } } };
    expect(() => drawPlayerWorld({ chain, arenaUserChance: 0, sessionsPerUser: [30] }, new Rng(1))).toThrow(/ze strefy tunel nie ma wyjścia poza Arenę/);
  });
});

describe('drawPlayerWorld — gracze, sesje, wizyty, zdarzenia (lekcja 0.3)', () => {
  it('to samo ziarno → ten sam świat', () => {
    expect(drawPlayerWorld({}, new Rng(9))).toEqual(drawPlayerWorld({}, new Rng(9)));
    expect(drawPlayerWorld({}, new Rng(10))).not.toEqual(drawPlayerWorld({}, new Rng(9)));
  });

  it('struktura: liczba sesji graczy, kolejność, wizyty bez przerw, zdarzenia w czasie sesji', () => {
    for (let seed = 0; seed < 20; seed++) {
      const w = drawPlayerWorld({}, new Rng(seed));
      const per = DEFAULT_PLAYER_WORLD.sessionsPerUser;
      expect(w.sessions.length).toBe(per.reduce((a, b) => a + b, 0));
      expect(w.arenaUser.length).toBe(per.length);
      per.forEach((c, u) => expect(w.sessions.filter((s) => s.user === u).length).toBe(c));
      w.sessions.forEach((s, id) => {
        expect(s.id).toBe(id);
        expect(s.day).toBeGreaterThanOrEqual(0);
        expect(s.day).toBeLessThan(DEFAULT_PLAYER_WORLD.days);
        expect(s.startMin).toBeLessThan(1440);
        expect(s.dur).toBeGreaterThanOrEqual(DEFAULT_PLAYER_WORLD.durationMinMin * 60);
        expect(s.dur).toBeLessThanOrEqual(DEFAULT_PLAYER_WORLD.durationMaxMin * 60);
        expect(s.visits[0].from).toBe(0);
        expect(s.visits[s.visits.length - 1].to).toBe(s.dur);
        for (let k = 1; k < s.visits.length; k++) expect(s.visits[k].from).toBe(s.visits[k - 1].to);
        for (let k = 1; k < s.events.length; k++) expect(s.events[k].t).toBeGreaterThanOrEqual(s.events[k - 1].t);
        for (const e of s.events) {
          expect(e.t).toBeGreaterThanOrEqual(0);
          expect(e.t).toBeLessThanOrEqual(s.dur);
          if (e.kind === 'przyciecie') expect(playerSessionZoneAt(s, e.t)).toBe('tunel');
        }
        // gracz, który nie lubi Areny, nigdy w niej nie jest
        if (!w.arenaUser[s.user]) expect(s.visits.some((v) => v.zone === 'arena')).toBe(false);
      });
    }
  });

  it('tempa zdarzeń i szansa przycięcia zgodne z parametrami (dużo sesji)', () => {
    const cfg = { sessionsPerUser: new Array(400).fill(5), arenaUserChance: 1 };
    const w = drawPlayerWorld(cfg, new Rng(42));
    let minutes = 0;
    let interactions = 0;
    let errors = 0;
    let tunnelEntries = 0;
    let clips = 0;
    for (const s of w.sessions) {
      minutes += s.dur / 60;
      interactions += s.events.filter((e) => e.kind === 'interakcja').length;
      errors += s.events.filter((e) => e.kind === 'blad').length;
      tunnelEntries += s.visits.filter((v) => v.zone === 'tunel').length;
      clips += s.events.filter((e) => e.kind === 'przyciecie').length;
    }
    expect(interactions / minutes).toBeGreaterThan(DEFAULT_PLAYER_WORLD.eventRates.interakcja * 0.95);
    expect(interactions / minutes).toBeLessThan(DEFAULT_PLAYER_WORLD.eventRates.interakcja * 1.05);
    expect(errors / minutes).toBeGreaterThan(DEFAULT_PLAYER_WORLD.eventRates.blad * 0.85);
    expect(errors / minutes).toBeLessThan(DEFAULT_PLAYER_WORLD.eventRates.blad * 1.15);
    expect(Math.abs(clips / tunnelEntries - DEFAULT_PLAYER_WORLD.clipChance)).toBeLessThan(4 * seShare(DEFAULT_PLAYER_WORLD.clipChance, tunnelEntries));
    // wszyscy lubią Arenę → Arena w planie w ok. 75% sesji; sesja z Areną prawie zawsze ją odwiedza
    const withArena = w.sessions.filter((s) => s.visits.some((v) => v.zone === 'arena')).length / w.sessions.length;
    expect(withArena).toBeLessThanOrEqual(0.75 + 4 * seShare(0.75, w.sessions.length));
    expect(withArena).toBeGreaterThan(0.6);
  });

  it('próbki co Δ: liczba = sufit(długość / Δ), próbki w strefie sumują się do wszystkich', () => {
    expect(sampleCount(95, 10)).toBe(10);
    expect(sampleCount(100, 10)).toBe(10);
    expect(() => sampleCount(10, 0)).toThrow();
    const w = drawPlayerWorld({}, new Rng(7));
    for (const s of w.sessions) {
      for (const dt of [1, 5, 10, 30]) {
        const zones = ['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena'] as const;
        const parts = zones.map((z) => sessionZoneSamples(s, dt, z).inZone);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(sessionZoneSamples(s, dt).all);
        // policz wprost: chwile 0, Δ, 2Δ, … przed końcem
        let direct = 0;
        for (let t = 0; t < s.dur; t += dt) if (playerSessionZoneAt(s, t) === 'arena') direct++;
        expect(sessionZoneSamples(s, dt).inZone).toBe(direct);
      }
    }
  });
});

describe('addStutterSessions — sesje z zacięciem (lekcja 0.4)', () => {
  const base = Float64Array.from({ length: 500 }, (_, i) => 10 + (i % 7));

  it('tryb dokładny: dokładnie round(udział × n) sesji, czas × mnożnik; wejście bez zmian', () => {
    const copy = Array.from(base);
    const r = addStutterSessions(base, new Rng(1), { share: 0.02, factor: 2.5 });
    expect(Array.from(base)).toEqual(copy);
    expect(r.stutter.reduce((a, b) => a + b, 0)).toBe(10);
    for (let i = 0; i < base.length; i++) expect(r.values[i]).toBeCloseTo(r.stutter[i] ? base[i] * 2.5 : base[i], 12);
    expect(addStutterSessions(base, new Rng(1))).toEqual(r);
  });

  it('tryb losowy: udział zgodny z parametrem przy wielu sesjach', () => {
    const n = 50000;
    const r = addStutterSessions(new Float64Array(n).fill(20), new Rng(3), { share: 0.1, mode: 'random' });
    expect(Math.abs(mean(r.stutter) - 0.1)).toBeLessThan(4 * seShare(0.1, n));
    expect(mean(r.values)).toBeCloseTo(20 * (0.9 + 0.1 * 2.5), 0);
  });
});

describe('długości sesji i przycięcia (lekcja 0.5)', () => {
  it('powtarzalność i długości = mediana × e^(odchylenie × z)', () => {
    const z = drawStandardNormals(100, new Rng(4));
    expect(Array.from(drawStandardNormals(100, new Rng(4)))).toEqual(Array.from(z));
    const d = durationsFromZ(z, 12, 0.9);
    for (let i = 0; i < z.length; i++) expect(d[i]).toBeCloseTo(12 * Math.exp(0.9 * z[i]), 12);
    expect(Array.from(drawSessionDurations(100, new Rng(4), 12, 0.9))).toEqual(Array.from(d));
  });

  it('mediana i średnia zgodne z parametrami; z ma średnią 0 i odchylenie 1', () => {
    const n = 40000;
    const z = drawStandardNormals(n, new Rng(13));
    expect(Math.abs(mean(z))).toBeLessThan(4 / Math.sqrt(n));
    expect(sd(z)).toBeCloseTo(1, 1);
    const d = durationsFromZ(z);
    expect(median(d)).toBeGreaterThan(11.5);
    expect(median(d)).toBeLessThan(12.5);
    expect(mean(d) / meanDuration()).toBeGreaterThan(0.97);
    expect(mean(d) / meanDuration()).toBeLessThan(1.03);
    expect(meanDuration(12, 0.9)).toBeCloseTo(12 * Math.exp(0.405), 10);
  });

  it('przycięcia: średnio tempo × minuty, a część sesji bez przycięcia ≈ zeroEventShare', () => {
    const n = 40000;
    const d = drawSessionDurations(n, new Rng(17));
    const cuts = drawCutCounts(d, new Rng(18), 0.035);
    expect(Array.from(drawCutCounts(d, new Rng(18), 0.035))).toEqual(Array.from(cuts));
    expect(mean(cuts) / (0.035 * mean(d))).toBeGreaterThan(0.95);
    expect(mean(cuts) / (0.035 * mean(d))).toBeLessThan(1.05);
    const zero = share(cuts, 0);
    const truth = zeroEventShare(12, 0.9, 0.035);
    expect(truth).toBeGreaterThan(0.55);
    expect(truth).toBeLessThan(0.65);
    expect(Math.abs(zero - truth)).toBeLessThan(4 * seShare(truth, n));
  });

  it('zeroEventShare: brak zdarzeń przy tempie 0, e^(−tempo × mediana) przy odchyleniu 0', () => {
    expect(zeroEventShare(12, 0.9, 0)).toBeCloseTo(1, 12);
    expect(zeroEventShare(12, 0, 0.05)).toBeCloseTo(Math.exp(-0.6), 10);
  });
});
