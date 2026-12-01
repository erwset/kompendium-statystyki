import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  CONFOUND_PRESETS,
  DEFAULT_BEFORE_AFTER,
  HARDWARE_SHARES,
  WEEKLY_RHYTHM,
  beforeAfterTruth,
  generateBeforeAfter,
  generateExperiments,
  groupFrameMs,
  groupSamples,
  isWeekend,
  sessionAt,
  sessionSamples,
  weekdayOf,
  withConfounds,
  type BeforeAfterConfig,
  type BeforeAfterData,
} from '../../src/world';
import { mean, median, sd, seShare, skewness } from './helpers';

/** różnica = średnia po − średnia przed (na średnich czasach klatki sesji). */
function diffOfMeans(data: BeforeAfterData): number {
  return mean(groupFrameMs(data, 1)) - mean(groupFrameMs(data, 0));
}

/** Różnice z wielu niezależnych eksperymentów o tych samych ustawieniach. */
function manyDiffs(count: number, config: Partial<BeforeAfterConfig>, seed: number): number[] {
  return generateExperiments(count, config, (k) => new Rng(seed, k)).map(diffOfMeans);
}

const NO_EFFECT: Partial<BeforeAfterConfig> = { buildEffectMs: 0 };

describe('Przed/po: powtarzalność i budowa danych', () => {
  it('to samo ziarno → te same dane; inne ziarno → inne', () => {
    const cfg = { samplesPerSession: 5 };
    const a = generateBeforeAfter(cfg, new Rng(10));
    const b = generateBeforeAfter(cfg, new Rng(10));
    const c = generateBeforeAfter(cfg, new Rng(11));
    for (const key of ['group', 'day', 'weekday', 'hour', 'hardware', 'durationMin', 'levelMs', 'frameMs', 'samples'] as const) {
      expect(Array.from(b[key])).toEqual(Array.from(a[key]));
    }
    expect(Array.from(c.frameMs)).not.toEqual(Array.from(a.frameMs));
    expect(Array.from(c.samples)).not.toEqual(Array.from(a.samples));
  });

  it('ustawienia domyślne: 40 sesji przed i 40 po, pełny tydzień po każdej stronie wdrożenia', () => {
    const data = generateBeforeAfter({}, new Rng(1));
    expect(data.n).toBe(80);
    expect(data.perGroup).toBe(40);
    expect(data.samples).toHaveLength(0);
    expect(groupFrameMs(data, 0)).toHaveLength(40);
    expect(groupFrameMs(data, 1)).toHaveLength(40);
    for (let i = 0; i < data.n; i++) {
      const s = sessionAt(data, i);
      expect(s.group).toBe(i < 40 ? 0 : 1);
      expect(s.build).toBe(i < 40 ? '1.4' : '1.5');
      if (s.group === 0) expect(s.day >= -7 && s.day <= -1).toBe(true);
      else expect(s.day >= 0 && s.day <= 6).toBe(true);
      expect(s.weekday).toBe(weekdayOf(s.day));
      expect(Number.isInteger(s.hour) && s.hour >= 0 && s.hour <= 23).toBe(true);
      expect([0, 1, 2]).toContain(s.hardware);
      expect(s.durationMin).toBeGreaterThan(0);
      expect(s.frameMs).toBe(data.levelMs[i]); // bez próbek czas klatki sesji to jej poziom
      expect(s.frameMs).toBeGreaterThan(0);
    }
    expect(() => sessionAt(data, 80)).toThrow();
  });

  it('dzień wdrożenia to poniedziałek: dzień −1 to niedziela, dzień −2 to sobota', () => {
    expect(weekdayOf(0)).toBe(0);
    expect(weekdayOf(-1)).toBe(6);
    expect(weekdayOf(-2)).toBe(5);
    expect(weekdayOf(6)).toBe(6);
    expect(weekdayOf(-7)).toBe(0);
    expect(isWeekend(5) && isWeekend(6) && !isWeekend(4)).toBe(true);
  });

  it('nie zmienia ustawień domyślnych; odrzuca złe ustawienia', () => {
    const before = JSON.stringify(DEFAULT_BEFORE_AFTER);
    generateBeforeAfter(withConfounds(NO_EFFECT, { trend: true, weekday: true, mix: true, manySamples: true }), new Rng(1));
    expect(JSON.stringify(DEFAULT_BEFORE_AFTER)).toBe(before);
    expect(() => generateBeforeAfter({ sessionsPerGroup: 0 }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ sessionSdMs: -1 }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ shape: 'kwadrat' as never }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ zone: 'piwnica' as never }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ hardwareShares: [0, 0, 0] }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ samplesPerSession: 2.5 }, new Rng(1))).toThrow();
    expect(() => generateBeforeAfter({ deployWeekday: 7 }, new Rng(1))).toThrow();
  });

  it('eksperyment numer k nie zależy od liczby eksperymentów', () => {
    const few = generateExperiments(3, {}, (k) => new Rng(4, k));
    const many = generateExperiments(10, {}, (k) => new Rng(4, k));
    for (let k = 0; k < 3; k++) expect(Array.from(many[k].frameMs)).toEqual(Array.from(few[k].frameMs));
    expect(new Set(many.map(diffOfMeans)).size).toBe(10);
    // to samo z jednym generatorem jako źródłem
    const forked = generateExperiments(3, {}, new Rng(4));
    expect(Array.from(generateExperiments(3, {}, new Rng(4))[2].frameMs)).toEqual(Array.from(forked[2].frameMs));
  });

  it('jest szybki: 100 eksperymentów × 80 sesji w milisekundach', () => {
    generateExperiments(20, {}, new Rng(1)); // rozgrzewka
    const t0 = performance.now();
    const all = generateExperiments(100, {}, new Rng(2));
    const ms = performance.now() - t0;
    expect(all).toHaveLength(100);
    expect(all[99].n).toBe(80);
    expect(ms).toBeLessThan(50);
  });
});

describe('Przed/po: odzyskiwanie prawdy przy dużej liczbie sesji', () => {
  const per = 100_000;
  const data = generateBeforeAfter({ sessionsPerGroup: per }, new Rng(2026));
  const truth = beforeAfterTruth({ sessionsPerGroup: per });
  const before = groupFrameMs(data, 0);
  const after = groupFrameMs(data, 1);

  it('prawda z ustawień domyślnych: Arena 25 / 20 / 16 ms, średnia przed 20,05 ms, efekt −1,8 ms', () => {
    expect(truth.frameMsByHardware[0]).toBeCloseTo(25, 10);
    expect(truth.frameMsByHardware[1]).toBeCloseTo(20, 10);
    expect(truth.frameMsByHardware[2]).toBeCloseTo(16, 10);
    expect(truth.meanBefore).toBeCloseTo(20.05, 10);
    expect(truth.meanAfter).toBeCloseTo(18.25, 10);
    expect(truth.expectedDiff).toBeCloseTo(-1.8, 10);
    expect(truth.parts.build).toBe(-1.8);
    expect(truth.parts.trend).toBeCloseTo(0, 12);
    expect(truth.parts.weekday).toBeCloseTo(0, 12);
    expect(truth.parts.mix).toBeCloseTo(0, 12);
    expect(truth.samples).toBeNull();
    expect(truth.days.before).toEqual([-7, -6, -5, -4, -3, -2, -1]);
    expect(truth.days.after).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('średnie grup i efekt buildu', () => {
    expect(Math.abs(mean(before) - truth.meanBefore)).toBeLessThan((5 * truth.sdBefore) / Math.sqrt(per));
    expect(Math.abs(mean(after) - truth.meanAfter)).toBeLessThan((5 * truth.sdAfter) / Math.sqrt(per));
    expect(Math.abs(diffOfMeans(data) - -1.8)).toBeLessThan(5 * truth.seDiff);
  });

  it('rozrzut między sesjami (sprzęt + szum sesji)', () => {
    expect(Math.abs(sd(before) - truth.sdBefore) / truth.sdBefore).toBeLessThan(0.02);
    expect(Math.abs(sd(after) - truth.sdAfter) / truth.sdAfter).toBeLessThan(0.02);
    expect(truth.sdBefore).toBeGreaterThan(DEFAULT_BEFORE_AFTER.sessionSdMs); // sprzęt dokłada rozrzutu
  });

  it('udziały klas sprzętu i czas klatki w każdej klasie', () => {
    for (let k = 0; k < 3; k++) {
      const values: number[] = [];
      for (let i = 0; i < per; i++) if (data.hardware[i] === k) values.push(data.frameMs[i]);
      expect(Math.abs(values.length / per - HARDWARE_SHARES[k])).toBeLessThan(5 * seShare(HARDWARE_SHARES[k], per));
      expect(Math.abs(mean(values) - truth.frameMsByHardware[k])).toBeLessThan((5 * 2.0) / Math.sqrt(values.length));
      expect(Math.abs(sd(values) - 2.0) / 2.0).toBeLessThan(0.03);
    }
  });

  it('rytm tygodniowy i dobowy startów', () => {
    const total = WEEKLY_RHYTHM.reduce((x, y) => x + y, 0);
    for (let w = 0; w < 7; w++) {
      let count = 0;
      for (let i = 0; i < data.n; i++) if (data.weekday[i] === w) count++;
      const expected = WEEKLY_RHYTHM[w] / total;
      expect(Math.abs(count / data.n - expected)).toBeLessThan(5 * seShare(expected, data.n));
    }
    const byHour = new Array<number>(24).fill(0);
    for (let i = 0; i < data.n; i++) byHour[data.hour[i]]++;
    expect(byHour.indexOf(Math.max(...byHour))).toBe(20);
    expect(byHour[4]).toBeLessThan(byHour[20] / 10);
  });

  it('długość sesji ma długi ogon: mediana 12 min, średnia ok. 18 min', () => {
    const med = median(data.durationMin);
    const avg = mean(data.durationMin);
    expect(Math.abs(med - 12) / 12).toBeLessThan(0.02);
    expect(Math.abs(avg - 12 * Math.exp((0.9 * 0.9) / 2)) / 18).toBeLessThan(0.03);
    expect(avg).toBeGreaterThan(1.3 * med);
    expect(skewness(data.durationMin)).toBeGreaterThan(2);
  });

  it('inna strefa → inny czas klatki (Taras: 12,5 / 10 / 8 ms)', () => {
    const taras = beforeAfterTruth({ zone: 'taras' });
    expect(taras.frameMsByHardware.map((x) => Math.round(x * 100) / 100)).toEqual([12.5, 10, 8]);
    const d = generateBeforeAfter({ zone: 'taras', sessionsPerGroup: 20_000, buildEffectMs: 0 }, new Rng(3));
    expect(Math.abs(mean(d.frameMs) - taras.meanBefore)).toBeLessThan((5 * taras.sdBefore) / Math.sqrt(d.n));
  });
});

describe('Przed/po: kształt rozkładu', () => {
  // jedna klasa sprzętu, żeby zobaczyć sam szum sesji
  const base: Partial<BeforeAfterConfig> = { sessionsPerGroup: 100_000, buildEffectMs: 0, hardwareShares: [0, 1, 0] };
  const bell = generateBeforeAfter({ ...base, shape: 'bell' }, new Rng(5)).frameMs;
  const tail = generateBeforeAfter({ ...base, shape: 'longTail' }, new Rng(5)).frameMs;

  it('oba kształty mają tę samą średnią i to samo odchylenie', () => {
    expect(Math.abs(mean(bell) - 20)).toBeLessThan((5 * 2) / Math.sqrt(bell.length));
    expect(Math.abs(mean(tail) - 20)).toBeLessThan((5 * 2) / Math.sqrt(tail.length));
    expect(Math.abs(sd(bell) - 2) / 2).toBeLessThan(0.02);
    expect(Math.abs(sd(tail) - 2) / 2).toBeLessThan(0.05); // długi ogon: rozrzut szacuje się trudniej
    expect(beforeAfterTruth({ ...base, shape: 'longTail' }).sdBefore).toBeCloseTo(2, 10);
  });

  it('dzwon jest symetryczny, długi ogon — skośny w prawo', () => {
    expect(Math.abs(skewness(bell))).toBeLessThan(0.05);
    expect(skewness(tail)).toBeGreaterThan(1.5);
    expect(Math.abs(median(bell) - mean(bell))).toBeLessThan(0.05);
    expect(median(tail)).toBeLessThan(mean(tail) - 0.3);
    // ogon w prawo: najdłuższa klatka jest dużo dalej od średniej niż najkrótsza
    const far = (xs: Float64Array) => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const x of xs) {
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      return (hi - 20) / (20 - lo);
    };
    expect(far(tail)).toBeGreaterThan(5);
    expect(far(bell)).toBeLessThan(1.5);
  });

  it('cięższy ogon → większa skośność', () => {
    const heavier = generateBeforeAfter({ ...base, shape: 'longTail', tailSigma: 1.1 }, new Rng(5)).frameMs;
    const lighter = generateBeforeAfter({ ...base, shape: 'longTail', tailSigma: 0.4 }, new Rng(5)).frameMs;
    expect(skewness(heavier)).toBeGreaterThan(skewness(tail));
    expect(skewness(lighter)).toBeLessThan(skewness(tail));
  });
});

describe('Przed/po: bez psucia danych różnica to sam efekt buildu', () => {
  const experiments = 400;

  it('zerowy efekt → średnia różnica ≈ 0, a jej rozrzut zgodny z prawdą', () => {
    const truth = beforeAfterTruth(NO_EFFECT);
    expect(truth.expectedDiff).toBeCloseTo(0, 12);
    const diffs = manyDiffs(experiments, NO_EFFECT, 100);
    expect(Math.abs(mean(diffs))).toBeLessThan((4 * truth.seDiff) / Math.sqrt(experiments));
    expect(Math.abs(sd(diffs) - truth.seDiff) / truth.seDiff).toBeLessThan(0.15);
    // różnice wypadają po obu stronach zera mniej więcej po równo
    const negative = diffs.filter((d) => d < 0).length / experiments;
    expect(Math.abs(negative - 0.5)).toBeLessThan(5 * seShare(0.5, experiments));
  });

  it('niezerowy efekt → średnia różnica ≈ efekt (także dodatni i przy długim ogonie)', () => {
    for (const cfg of [{ buildEffectMs: -1.8 }, { buildEffectMs: 2.5 }, { buildEffectMs: -1.8, shape: 'longTail' as const }]) {
      const truth = beforeAfterTruth(cfg);
      const diffs = manyDiffs(experiments, cfg, 200);
      expect(truth.expectedDiff).toBeCloseTo(cfg.buildEffectMs, 10);
      expect(Math.abs(mean(diffs) - cfg.buildEffectMs)).toBeLessThan((4 * truth.seDiff) / Math.sqrt(experiments));
    }
  });

  it('więcej sesji → cztery razy więcej daje dwa razy węższy rozrzut różnicy', () => {
    const small = beforeAfterTruth({ ...NO_EFFECT, sessionsPerGroup: 40 }).seDiff;
    const big = beforeAfterTruth({ ...NO_EFFECT, sessionsPerGroup: 160 }).seDiff;
    expect(big).toBeCloseTo(small / 2, 10);
  });
});

describe('Przed/po: przełączniki psucia danych przy ZEROWYM efekcie buildu', () => {
  const experiments = 400;

  /** Sprawdza, że średnia różnica z wielu eksperymentów ma przewidziany znak i wielkość. */
  function expectApparentDiff(config: Partial<BeforeAfterConfig>, expected: number, seed: number): void {
    const truth = beforeAfterTruth(config);
    expect(truth.parts.build).toBe(0);
    expect(truth.expectedDiff).toBeCloseTo(expected, 6);
    const diffs = manyDiffs(experiments, config, seed);
    const avg = mean(diffs);
    expect(Math.sign(avg)).toBe(Math.sign(expected));
    expect(Math.abs(avg - expected)).toBeLessThan((5 * truth.seDiff) / Math.sqrt(experiments));
    expect(Math.abs(avg - expected)).toBeLessThan(0.25 * Math.abs(expected));
  }

  it('trend: −0,25 ms dziennie × 7 dni odstępu między grupami = −1,75 ms', () => {
    const cfg = withConfounds(NO_EFFECT, { trend: true });
    expect(cfg.trendMsPerDay).toBe(-0.25);
    expectApparentDiff(cfg, -1.75, 300);
    const truth = beforeAfterTruth(cfg);
    expect(truth.parts.trend).toBeCloseTo(-1.75, 10);
    expect(truth.parts.weekday + truth.parts.mix).toBeCloseTo(0, 12);
    // trend w drugą stronę → pozorne pogorszenie
    expectApparentDiff({ ...NO_EFFECT, trendMsPerDay: 0.2 }, 1.4, 301);
  });

  it('trend nie przestawia sesji: każda przesuwa się dokładnie o trend × numer dnia', () => {
    const off = generateBeforeAfter(NO_EFFECT, new Rng(17));
    const on = generateBeforeAfter(withConfounds(NO_EFFECT, { trend: true }), new Rng(17));
    expect(Array.from(on.day)).toEqual(Array.from(off.day));
    expect(Array.from(on.hardware)).toEqual(Array.from(off.hardware));
    for (let i = 0; i < off.n; i++) expect(on.frameMs[i] - off.frameMs[i]).toBeCloseTo(-0.25 * off.day[i], 10);
  });

  it('dzień tygodnia: „przed" to weekend (+1,5 ms tłoku), „po" to dni robocze → −1,5 ms', () => {
    const cfg = withConfounds(NO_EFFECT, { weekday: true });
    expectApparentDiff(cfg, -1.5, 400);
    const truth = beforeAfterTruth(cfg);
    expect(truth.parts.weekday).toBeCloseTo(-1.5, 10);
    expect(truth.days.before).toEqual([-2, -1]);
    expect(truth.days.after).toEqual([0, 1, 2, 3, 4]);
    const data = generateBeforeAfter(cfg, new Rng(18));
    for (let i = 0; i < data.n; i++) expect(isWeekend(data.weekday[i])).toBe(data.group[i] === 0);
  });

  it('sama dopłata za weekend bez zmiany doboru dni NIE tworzy różnicy (pełne tygodnie po obu stronach)', () => {
    const cfg = { ...NO_EFFECT, weekendLoadMs: 1.5 };
    const truth = beforeAfterTruth(cfg);
    expect(truth.expectedDiff).toBeCloseTo(0, 12);
    const diffs = manyDiffs(experiments, cfg, 401);
    expect(Math.abs(mean(diffs))).toBeLessThan((4 * truth.seDiff) / Math.sqrt(experiments));
  });

  it('zmiana składu: po wdrożeniu przybywa mocnego sprzętu → −1,75 ms', () => {
    const cfg = withConfounds(NO_EFFECT, { mix: true });
    expectApparentDiff(cfg, -1.75, 500);
    expect(beforeAfterTruth(cfg).parts.mix).toBeCloseTo(-1.75, 10);
    const data = generateBeforeAfter({ ...cfg, sessionsPerGroup: 50_000 }, new Rng(19));
    const strongShare = (g: 0 | 1) => {
      let c = 0;
      for (let i = 0; i < data.n; i++) if (data.group[i] === g && data.hardware[i] === 2) c++;
      return c / data.perGroup;
    };
    expect(Math.abs(strongShare(0) - 0.3)).toBeLessThan(5 * seShare(0.3, data.perGroup));
    expect(Math.abs(strongShare(1) - 0.55)).toBeLessThan(5 * seShare(0.55, data.perGroup));
    // w KAŻDEJ klasie sprzętu z osobna nic się nie zmieniło
    for (let k = 0; k < 3; k++) {
      const pick = (g: number) => Array.from(data.frameMs).filter((_, i) => data.group[i] === g && data.hardware[i] === k);
      const b = pick(0);
      const a = pick(1);
      expect(Math.abs(mean(a) - mean(b))).toBeLessThan(5 * 2.0 * Math.sqrt(1 / a.length + 1 / b.length));
    }
  });

  it('składniki oczekiwanej różnicy dodają się, gdy włączyć wszystko naraz', () => {
    const cfg = withConfounds({ buildEffectMs: -0.5 }, { trend: true, weekday: true, mix: true });
    const truth = beforeAfterTruth(cfg);
    const { build, trend, weekday, mix } = truth.parts;
    expect(build).toBe(-0.5);
    expect(build + trend + weekday + mix).toBeCloseTo(truth.expectedDiff, 10);
    expect(truth.expectedDiff).toBeCloseTo(truth.meanAfter - truth.meanBefore, 10);
    expect(trend).toBeLessThan(0);
    expect(weekday).toBeCloseTo(-1.5, 10);
    expect(mix).toBeCloseTo(-1.75, 10);
    const diffs = manyDiffs(experiments, cfg, 600);
    expect(Math.abs(mean(diffs) - truth.expectedDiff)).toBeLessThan((5 * truth.seDiff) / Math.sqrt(experiments));
  });
});

describe('Przed/po: wiele próbek na sesję (fałszywa liczebność)', () => {
  const cfg = withConfounds(NO_EFFECT, { manySamples: true });

  it('400 próbek z 8 sesji; próbki ułożone sesja po sesji; czas klatki sesji = średnia jej próbek', () => {
    expect(CONFOUND_PRESETS.manySamples).toEqual({ sessionsPerGroup: 4, samplesPerSession: 50 });
    const data = generateBeforeAfter(cfg, new Rng(23));
    expect(data.n).toBe(8);
    expect(data.samplesPerSession).toBe(50);
    expect(data.samples).toHaveLength(400);
    expect(groupSamples(data, 0)).toHaveLength(200);
    expect(groupSamples(data, 1)).toHaveLength(200);
    for (let i = 0; i < data.n; i++) {
      const s = sessionSamples(data, i);
      expect(s).toHaveLength(50);
      expect(data.frameMs[i]).toBeCloseTo(mean(s), 10);
    }
    expect(mean(groupSamples(data, 1))).toBeCloseTo(mean(groupFrameMs(data, 1)), 10);
  });

  it('liczba próbek nie zmienia poziomów sesji (próbki mają osobny strumień losowości)', () => {
    const none = generateBeforeAfter({ ...cfg, samplesPerSession: 0 }, new Rng(24));
    const many = generateBeforeAfter(cfg, new Rng(24));
    expect(Array.from(many.levelMs)).toEqual(Array.from(none.levelMs));
    expect(Array.from(none.frameMs)).toEqual(Array.from(none.levelMs));
  });

  it('próbki z jednej sesji są do siebie podobne: rozrzut w sesji ≈ 4 ms, między sesjami dochodzi rozrzut poziomów', () => {
    const data = generateBeforeAfter({ ...cfg, sessionsPerGroup: 2000 }, new Rng(25));
    const truth = beforeAfterTruth({ ...cfg, sessionsPerGroup: 2000 });
    let within = 0;
    for (let i = 0; i < data.n; i++) within += sd(sessionSamples(data, i)) ** 2;
    within /= data.n; // średnia wariancja wewnątrz sesji
    expect(Math.abs(Math.sqrt(within) - 4.0) / 4.0).toBeLessThan(0.02);
    const total = sd(groupSamples(data, 0)) ** 2;
    const share = 1 - within / total; // jaka część rozrzutu próbek to różnice między sesjami
    expect(truth.samples).not.toBeNull();
    expect(Math.abs(share - truth.samples!.betweenSessionShare)).toBeLessThan(0.05);
    expect(truth.samples!.betweenSessionShare).toBeGreaterThan(0.4);
  });

  it('przy zerowym efekcie różnica średnich skacze kilka razy mocniej, niż obiecuje liczba próbek', () => {
    const experiments = 600;
    const truth = beforeAfterTruth(cfg);
    const s = truth.samples!;
    expect(s.samplesPerGroup).toBe(200);
    expect(s.effectiveSamplesPerGroup).toBeLessThan(12); // 200 próbek ≈ kilka niezależnych obserwacji
    expect(s.effectiveSamplesPerGroup).toBeGreaterThan(4);
    expect(truth.seDiff / s.naiveSeDiff).toBeGreaterThan(3);

    const all = generateExperiments(experiments, cfg, (k) => new Rng(700, k));
    const diffs = all.map((d) => mean(groupSamples(d, 1)) - mean(groupSamples(d, 0)));
    expect(Math.abs(mean(diffs))).toBeLessThan((4 * truth.seDiff) / Math.sqrt(experiments));
    expect(Math.abs(sd(diffs) - truth.seDiff) / truth.seDiff).toBeLessThan(0.15);

    // „Test" traktujący próbki jak niezależne: różnica / błąd z próbek. Przy zerowym efekcie
    // powinien krzyczeć „istotne" w ok. 5% eksperymentów — a krzyczy w większości.
    const alarms = all.filter((d) => {
      const b = groupSamples(d, 0);
      const a = groupSamples(d, 1);
      const se = Math.sqrt(sd(a) ** 2 / a.length + sd(b) ** 2 / b.length);
      return Math.abs(mean(a) - mean(b)) / se > 1.96;
    }).length;
    expect(alarms / experiments).toBeGreaterThan(0.5);

    // To samo na średnich sesji (4 i 4) trzyma się blisko 5% — próg 2,45 to wartość dla 6 stopni swobody.
    const honest = all.filter((d) => {
      const b = groupFrameMs(d, 0);
      const a = groupFrameMs(d, 1);
      const pooled = Math.sqrt(((sd(a) ** 2 + sd(b) ** 2) / 2) * (2 / a.length));
      return Math.abs(mean(a) - mean(b)) / pooled > 2.447;
    }).length;
    expect(honest / experiments).toBeLessThan(0.1);
  });
});
