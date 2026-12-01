import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import { DEFAULT_DETECTOR, countDetector, detectorTruth, generateDetector } from '../../src/world';
import { seShare } from './helpers';

describe('Detektor: tryb dokładnych udziałów', () => {
  it('liczby kontrolne lekcji 2.7: 2000 sesji, 1%, 95%, 5% → 20 problemów, 19 alarmów prawdziwych, 99 fałszywych', () => {
    expect(DEFAULT_DETECTOR).toMatchObject({ sessions: 2000, problemRate: 0.01, sensitivity: 0.95, falseAlarmRate: 0.05, mode: 'exact' });
    for (const seed of [0, 1, 2, 3, 42, 1234567]) {
      const data = generateDetector({}, new Rng(seed));
      const c = countDetector(data);
      expect(c.sessions).toBe(2000);
      expect(c.problems).toBe(20);
      expect(c.healthy).toBe(1980);
      expect(c.trueAlarms).toBe(19);
      expect(c.falseAlarms).toBe(99);
      expect(c.missed).toBe(1);
      expect(c.quiet).toBe(1881);
      expect(c.alarms).toBe(118);
      expect(Math.round((100 * c.trueAlarms) / c.alarms)).toBe(16); // 19 / 118 ≈ 16%
      expect(data.alarm).toBe(data.alarms[0]);
    }
  });

  it('losowe jest tylko KTÓRE sesje', () => {
    const a = generateDetector({}, new Rng(1));
    const b = generateDetector({}, new Rng(2));
    expect(Array.from(a.problem)).not.toEqual(Array.from(b.problem));
    expect(Array.from(a.alarm)).not.toEqual(Array.from(b.alarm));
    expect(Array.from(generateDetector({}, new Rng(1)).alarm)).toEqual(Array.from(a.alarm));
  });

  it('suwak częstości problemu z kroku 7: 1% → 16%, 10% → 68%, 50% → 95%', () => {
    const posterior = (problemRate: number) => {
      const c = countDetector(generateDetector({ problemRate }, new Rng(7)));
      return c.trueAlarms / c.alarms;
    };
    expect(Math.round(100 * posterior(0.01))).toBe(16);
    expect(Math.round(100 * posterior(0.1))).toBe(68);
    expect(Math.round(100 * posterior(0.5))).toBe(95);
  });

  it('zadanie 1 lekcji 2.7 (problem 2%, czułość 90%, fałszywe alarmy 3%) na 10 000 sesji', () => {
    const c = countDetector(generateDetector({ sessions: 10_000, problemRate: 0.02, sensitivity: 0.9, falseAlarmRate: 0.03 }, new Rng(3)));
    expect([c.problems, c.trueAlarms, c.falseAlarms]).toEqual([200, 180, 294]);
    expect(c.trueAlarms / c.alarms).toBeCloseTo(180 / 474, 12);
  });

  it('suwaki nie losują świata od nowa: chore sesje zostają, a ich zestaw tylko rośnie', () => {
    const base = generateDetector({}, new Rng(9));
    const lessSensitive = generateDetector({ sensitivity: 0.5 }, new Rng(9));
    expect(Array.from(lessSensitive.problem)).toEqual(Array.from(base.problem));
    for (let i = 0; i < base.n; i++) if (lessSensitive.alarm[i] && base.problem[i]) expect(base.alarm[i]).toBe(1);
    const moreProblems = generateDetector({ problemRate: 0.05 }, new Rng(9));
    for (let i = 0; i < base.n; i++) if (base.problem[i]) expect(moreProblems.problem[i]).toBe(1);
    const moreFalseAlarms = generateDetector({ falseAlarmRate: 0.2 }, new Rng(9));
    for (let i = 0; i < base.n; i++) if (base.alarm[i]) expect(moreFalseAlarms.alarm[i]).toBe(1);
  });

  it('drugi, niezależny alarm: z 19 prawdziwych zostaje 18, z 99 fałszywych 5 → 18 / 23', () => {
    const data = generateDetector({ scans: 2 }, new Rng(5));
    expect(countDetector(data, 0)).toMatchObject({ trueAlarms: 19, falseAlarms: 99 });
    const second = countDetector(data, 1, data.alarms[0]); // świat zawężony do sesji z pierwszym alarmem
    expect(second.sessions).toBe(118);
    expect(second.problems).toBe(19);
    expect(second.trueAlarms).toBe(18);
    expect(second.falseAlarms).toBe(5);
    // pierwsze sprawdzenie jest takie samo, czy sprawdzeń jest jedno, czy dwa
    expect(Array.from(data.alarms[0])).toEqual(Array.from(generateDetector({}, new Rng(5)).alarm));
  });

  it('odrzuca złe ustawienia', () => {
    expect(() => generateDetector({ problemRate: 2 }, new Rng(1))).toThrow();
    expect(() => generateDetector({ scans: 0 }, new Rng(1))).toThrow();
    expect(() => generateDetector({ scans: 99 }, new Rng(1))).toThrow();
    expect(() => generateDetector({ sessions: 1.5 }, new Rng(1))).toThrow();
    expect(() => countDetector(generateDetector({}, new Rng(1)), 3)).toThrow();
  });
});

describe('Detektor: tryb losowy', () => {
  const n = 400_000;
  const data = generateDetector({ mode: 'random', sessions: n, scans: 2 }, new Rng(77));
  const c = countDetector(data);
  const truth = detectorTruth({ scans: 2 });
  const near = (observed: number, expected: number, size: number) =>
    expect(Math.abs(observed - expected)).toBeLessThan(5 * seShare(expected, size));

  it('odzyskuje częstość problemu, czułość i odsetek fałszywych alarmów', () => {
    near(c.problems / n, 0.01, n);
    near(c.trueAlarms / c.problems, 0.95, c.problems);
    near(c.falseAlarms / c.healthy, 0.05, c.healthy);
    near(c.alarms / n, truth.alarm, n);
    near(c.trueAlarms / c.alarms, truth.problemGivenAlarm, c.alarms);
  });

  it('drugie sprawdzenie jest niezależne od pierwszego przy ustalonym stanie sesji', () => {
    const second = countDetector(data, 1, data.alarms[0]);
    near(second.trueAlarms / second.problems, 0.95, second.problems);
    near(second.falseAlarms / second.healthy, 0.05, second.healthy);
    // szansa problemu po dwóch alarmach
    near(second.trueAlarms / second.alarms, truth.problemGivenAlarms[1], second.alarms);
  });

  it('liczby odbiegają od rachunku na papierze i zmieniają się z ziarnem', () => {
    const counts = [1, 2, 3, 4, 5, 6].map((seed) => countDetector(generateDetector({ mode: 'random' }, new Rng(seed))));
    expect(new Set(counts.map((x) => `${x.problems}/${x.trueAlarms}/${x.falseAlarms}`)).size).toBeGreaterThan(1);
    // …ale to samo ziarno daje to samo
    const again = countDetector(generateDetector({ mode: 'random' }, new Rng(1)));
    expect(again).toEqual(counts[0]);
  });
});

describe('Detektor: prawda z samych ustawień (wzór Bayesa)', () => {
  it('ustawienia domyślne: 0,0095 / (0,0095 + 0,0495) ≈ 16%', () => {
    const truth = detectorTruth();
    expect(truth.problemAndAlarm).toBeCloseTo(0.0095, 12);
    expect(truth.healthyAndAlarm).toBeCloseTo(0.0495, 12);
    expect(truth.alarm).toBeCloseTo(0.059, 12);
    expect(truth.problemGivenAlarm).toBeCloseTo(19 / 118, 12);
    expect(truth.problemGivenAlarms).toHaveLength(1);
    expect(truth.problemGivenAlarms[0]).toBeCloseTo(19 / 118, 12);
  });

  it('inne częstości problemu i zadanie 1', () => {
    expect(detectorTruth({ problemRate: 0.1 }).problemGivenAlarm).toBeCloseTo(0.095 / 0.14, 12);
    expect(detectorTruth({ problemRate: 0.5 }).problemGivenAlarm).toBeCloseTo(0.95, 12);
    expect(detectorTruth({ problemRate: 0.02, sensitivity: 0.9, falseAlarmRate: 0.03 }).problemGivenAlarm).toBeCloseTo(0.018 / 0.0474, 12);
  });

  it('drugi alarm: wynik pierwszego kroku jest punktem wyjścia drugiego', () => {
    const truth = detectorTruth({ scans: 2 });
    const first = 19 / 118;
    const second = (first * 0.95) / (first * 0.95 + (1 - first) * 0.05);
    expect(truth.problemGivenAlarms[0]).toBeCloseTo(first, 12);
    expect(truth.problemGivenAlarms[1]).toBeCloseTo(second, 12);
    expect(second).toBeGreaterThan(0.78);
  });

  it('zadanie 2: żeby 4 z 5 alarmów były prawdziwe przy częstości 1%, fałszywych alarmów może być najwyżej ok. 0,24%', () => {
    // 0,0095 / (0,0095 + 0,99 × f) = 0,8  →  f = 0,0095 × 0,25 / 0,99
    const f = (0.0095 * 0.25) / 0.99;
    expect(detectorTruth({ falseAlarmRate: f }).problemGivenAlarm).toBeCloseTo(0.8, 12);
  });
});
