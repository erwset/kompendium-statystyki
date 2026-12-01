import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  CRASH_CHANCE,
  DEFAULT_SESSIONS,
  HARDWARE_SHARES,
  countSessions,
  generateSessions,
  sessionsTruth,
  twoClassShares,
  type SessionTable,
} from '../../src/world';
import { seShare } from './helpers';

function columns(t: SessionTable): number[][] {
  return [t.hardware, t.crash, t.gallery, t.workshop, t.task, t.arena, t.returned].map((c) => Array.from(c));
}

describe('Sesje: powtarzalność', () => {
  it('to samo ziarno → te same dane; inne ziarno → inne (oba tryby)', () => {
    for (const mode of ['exact', 'random'] as const) {
      const a = generateSessions({ mode }, new Rng(3));
      const b = generateSessions({ mode }, new Rng(3));
      const c = generateSessions({ mode }, new Rng(4));
      expect(columns(b)).toEqual(columns(a));
      expect(columns(c)).not.toEqual(columns(a));
    }
  });

  it('nie zmienia ustawień domyślnych i zwraca ustawienia, z których powstały dane', () => {
    const before = JSON.stringify(DEFAULT_SESSIONS);
    const t = generateSessions({ sessions: 50, hardwareShares: [1, 0, 9] }, new Rng(1));
    expect(JSON.stringify(DEFAULT_SESSIONS)).toBe(before);
    expect(t.n).toBe(50);
    expect(t.config.hardwareShares).toEqual([0.1, 0, 0.9]); // udziały sprowadzone do sumy 1
    expect(t.config.mode).toBe('exact');
  });

  it('odrzuca złe ustawienia', () => {
    expect(() => generateSessions({ sessions: -5 }, new Rng(1))).toThrow();
    expect(() => generateSessions({ sessions: 2.5 }, new Rng(1))).toThrow();
    expect(() => generateSessions({ crashChance: [0.1, 0.2, 1.3] }, new Rng(1))).toThrow();
    expect(() => generateSessions({ hardwareShares: [0, 0, 0] }, new Rng(1))).toThrow();
    expect(() => generateSessions({ galleryChance: -0.1 }, new Rng(1))).toThrow();
    expect(() => twoClassShares(1.5)).toThrow();
  });
});

describe('Sesje: tryb dokładnych udziałów', () => {
  it('ustawienia domyślne dają historię lekcji 2.4: 70% awarii na mocnym, bo 90% sesji jest na mocnym', () => {
    for (const seed of [1, 2, 3, 99]) {
      const c = countSessions(generateSessions({}, new Rng(seed)));
      expect(c.sessions).toBe(1000);
      expect(c.byHardware).toEqual([100, 0, 900]);
      expect(c.crashByHardware).toEqual([27, 0, 63]);
      expect(c.crashes).toBe(90);
      expect(c.crashByHardware[2] / c.crashes).toBeCloseTo(0.7, 12); // szansa mocnego pod warunkiem awarii
      expect(c.crashByHardware[2] / c.byHardware[2]).toBeCloseTo(0.07, 12); // szansa awarii wśród mocnych
      expect(c.crashByHardware[0] / c.byHardware[0]).toBeCloseTo(0.27, 12); // szansa awarii wśród słabych
      expect(c.funnel).toEqual([600, 300, 120]);
      expect(c.arena).toBe(600);
      expect(c.returned).toBe(250);
      expect(c.arenaAndReturned).toBe(150); // 150 / 250 = 60% wracających było w Arenie
    }
  });

  it('losowe jest tylko KTÓRE sesje: różne ziarna dają inne układy przy tych samych liczbach', () => {
    const a = generateSessions({}, new Rng(1));
    const b = generateSessions({}, new Rng(2));
    expect(Array.from(a.hardware)).not.toEqual(Array.from(b.hardware));
    expect(Array.from(a.crash)).not.toEqual(Array.from(b.crash));
  });

  it('liczebności klas zawsze sumują się do liczby sesji (największe reszty)', () => {
    for (const sessions of [1, 7, 10, 33, 101, 999]) {
      const c = countSessions(generateSessions({ sessions, hardwareShares: HARDWARE_SHARES }, new Rng(5)));
      expect(c.byHardware[0] + c.byHardware[1] + c.byHardware[2]).toBe(sessions);
      for (let k = 0; k < 3; k++) expect(Math.abs(c.byHardware[k] - sessions * HARDWARE_SHARES[k])).toBeLessThan(1);
    }
  });

  it('suwak awarii nie przestawia sprzętu, lejka ani powrotów; zestaw awarii rośnie, a nie losuje się od nowa', () => {
    const low = generateSessions({ crashChance: [0.2, 0.14, 0.07] }, new Rng(8));
    const high = generateSessions({ crashChance: [0.4, 0.14, 0.07] }, new Rng(8));
    expect(Array.from(high.hardware)).toEqual(Array.from(low.hardware));
    expect(Array.from(high.gallery)).toEqual(Array.from(low.gallery));
    expect(Array.from(high.task)).toEqual(Array.from(low.task));
    expect(Array.from(high.returned)).toEqual(Array.from(low.returned));
    for (let i = 0; i < low.n; i++) if (low.crash[i]) expect(high.crash[i]).toBe(1);
    expect(countSessions(high).crashByHardware).toEqual([40, 0, 63]);
  });
});

describe('Sesje: lejek', () => {
  it('do Warsztatu docierają tylko sesje z Galerii, zadanie kończą tylko sesje z Warsztatu (oba tryby)', () => {
    for (const mode of ['exact', 'random'] as const) {
      const t = generateSessions({ mode, sessions: 5000 }, new Rng(13));
      for (let i = 0; i < t.n; i++) {
        if (t.workshop[i]) expect(t.gallery[i]).toBe(1);
        if (t.task[i]) expect(t.workshop[i]).toBe(1);
      }
    }
  });
});

describe('Sesje: odzyskiwanie prawdy w trybie losowym', () => {
  const n = 300_000;
  const cfg = { mode: 'random' as const, sessions: n, hardwareShares: HARDWARE_SHARES, returnChanceIfArena: 0.35, returnChanceIfNoArena: 0.15 };
  const t = generateSessions(cfg, new Rng(2026));
  const c = countSessions(t);
  const truth = sessionsTruth(cfg);
  const near = (observed: number, expected: number, size: number) =>
    expect(Math.abs(observed - expected)).toBeLessThan(5 * seShare(expected, size));

  it('udziały klas sprzętu', () => {
    for (let k = 0; k < 3; k++) near(c.byHardware[k] / n, HARDWARE_SHARES[k], n);
  });

  it('szansa awarii w każdej klasie i ogółem; szansa klasy pod warunkiem awarii', () => {
    for (let k = 0; k < 3; k++) near(c.crashByHardware[k] / c.byHardware[k], CRASH_CHANCE[k], c.byHardware[k]);
    near(c.crashes / n, truth.crashOverall, n);
    for (let k = 0; k < 3; k++) near(c.crashByHardware[k] / c.crashes, truth.hardwareGivenCrash[k], c.crashes);
  });

  it('szanse warunkowe w lejku i szansa przejścia całości', () => {
    near(c.funnel[0] / n, 0.6, n);
    near(c.funnel[1] / c.funnel[0], 0.5, c.funnel[0]);
    near(c.funnel[2] / c.funnel[1], 0.4, c.funnel[1]);
    near(c.funnel[2] / n, truth.funnel[2], n);
    expect(truth.funnel[2]).toBeCloseTo(0.12, 12);
  });

  it('Arena i powrót — w obu kierunkach warunku', () => {
    near(c.arena / n, 0.6, n);
    near(c.arenaAndReturned / c.arena, 0.35, c.arena); // szansa powrotu pod warunkiem Areny
    near((c.returned - c.arenaAndReturned) / (n - c.arena), 0.15, n - c.arena);
    near(c.returned / n, truth.returned, n);
    near(c.arenaAndReturned / c.returned, truth.arenaGivenReturned, c.returned); // szansa Areny pod warunkiem powrotu
  });

  it('sprzęt nie ma związku z lejkiem ani z powrotem', () => {
    for (let k = 0; k < 3; k++) {
      let gallery = 0;
      let returned = 0;
      for (let i = 0; i < n; i++) {
        if (t.hardware[i] !== k) continue;
        gallery += t.gallery[i];
        returned += t.returned[i];
      }
      near(gallery / c.byHardware[k], 0.6, c.byHardware[k]);
      near(returned / c.byHardware[k], truth.returned, c.byHardware[k]);
    }
  });

  it('liczby w trybie losowym nie są „okrągłe"', () => {
    const small = countSessions(generateSessions({ mode: 'random' }, new Rng(1)));
    const other = countSessions(generateSessions({ mode: 'random' }, new Rng(2)));
    expect(small.byHardware).not.toEqual(other.byHardware);
  });
});

describe('Sesje: prawda z samych ustawień', () => {
  it('świat domyślny (dwie klasy)', () => {
    const truth = sessionsTruth();
    expect(truth.hardwareShares).toEqual([0.1, 0, 0.9]);
    expect(truth.crashAndHardware[0]).toBeCloseTo(0.027, 12);
    expect(truth.crashAndHardware[2]).toBeCloseTo(0.063, 12);
    expect(truth.crashOverall).toBeCloseTo(0.09, 12);
    expect(truth.hardwareGivenCrash[2]).toBeCloseTo(0.7, 12);
    expect(truth.hardwareGivenCrash[0]).toBeCloseTo(0.3, 12);
    expect(truth.funnel[0]).toBeCloseTo(0.6, 12);
    expect(truth.funnel[1]).toBeCloseTo(0.3, 12);
    expect(truth.funnel[2]).toBeCloseTo(0.12, 12);
    // Arena nie wpływa na powrót: 60% wracających było w Arenie, bo 60% WSZYSTKICH było w Arenie
    expect(truth.returnedGivenArena).toBe(truth.returnedGivenNoArena);
    expect(truth.returned).toBeCloseTo(0.25, 12);
    expect(truth.arenaGivenReturned).toBeCloseTo(0.6, 12);
    expect(truth.arenaGivenReturned).toBeCloseTo(truth.arena, 12);
  });

  it('niezależność: równe szanse awarii → szansa (awaria i klasa) = szansa awarii × udział klasy', () => {
    const truth = sessionsTruth({ hardwareShares: twoClassShares(0.35), crashChance: [0.12, 0.12, 0.12] });
    expect(truth.crashOverall).toBeCloseTo(0.12, 12);
    for (const k of [0, 2]) expect(truth.crashAndHardware[k]).toBeCloseTo(truth.crashOverall * truth.hardwareShares[k], 12);
    expect(truth.hardwareGivenCrash[0]).toBeCloseTo(0.35, 12);
  });

  it('zadanie 3 lekcji 2.4: 80% awarii na mocnym, choć słaby jest trzy razy bardziej awaryjny', () => {
    const truth = sessionsTruth({ hardwareShares: twoClassShares(1 / 13), crashChance: [0.15, 0, 0.05] });
    expect(truth.hardwareGivenCrash[2]).toBeCloseTo(0.8, 12);
    expect(truth.crashChance[0] / truth.crashChance[2]).toBeCloseTo(3, 12);
  });
});
