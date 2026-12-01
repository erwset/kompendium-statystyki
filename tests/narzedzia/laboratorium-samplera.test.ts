import { describe, expect, it } from 'vitest';
import { getEntry } from '../../src/lessons/registry';
import { TOOLS } from '../../src/tools/registry';
import {
  METRICS,
  N_PLAYERS,
  N_SESSIONS,
  REPS,
  SAMPLE_SIZES,
  SCHEMES,
  SESSIONS_PER_PLAYER,
  allocationFor,
  biasNoise,
  biasThreshold,
  clusterDeffWords,
  commonRange,
  compareSchemes,
  drawOnce,
  drawPopulation,
  drawRng,
  fmtDiff,
  fmtValue,
  histogram,
  isBiased,
  middleRange,
  parseSeed,
  populationTruth,
  repeatScheme,
  summaryWords,
  unequalProbabilities,
  type SchemeId,
} from '../../src/tools/laboratorium-samplera/model';

/*
 * Wartości wzorcowe policzone niezależnie w Pythonie (numpy + scipy.stats) na populacji z ziarnem 2026
 * i próbach z ziarnem losowania 7, n = 200 (zrzut numerów sesji z modelu → przeliczenie wzorów od zera):
 *   prosta / systematyczna / procentowa / bez wag: średnia, odchylenie (n − 1) / √n × √(1 − n / N), kwantyl t(n − 1);
 *   warstwowa: suma W_h × średnia_h, błąd √(suma W_h² (1 − n_h / N_h) s_h² / n_h), z = 1,96;
 *   grupowa: suma / n, błąd z sum na gracza z poprawką 1 − k / 500, kwantyl t(k − 1);
 *   z wagami (Hájek): suma (x / π) / suma (1 / π), błąd √(suma (1 − π) / π² (x − średnia)²) / suma (1 / π).
 */
const POP = drawPopulation(2026);
const PY = {
  truth: { frame: 13.701775, arena: 0.14004, crash: 0.158 },
  sd: { frame: 3.266832464234277, arena: 0.18149269516980565, crash: 0.36474100400146947 },
  neyman: { frame: [54, 93, 53], arena: [50, 92, 58], crash: [62, 94, 44] },
  frame: {
    srs: [200, 13.5425, 0.226562],
    systematic: [200, 13.6895, 0.20837],
    bernoulli: [216, 13.709722, 0.213846],
    'unequal-naive': [203, 14.97734, 0.242558],
    'strat-prop': [200, 13.577, 0.149383],
    'strat-neyman': [200, 13.662368, 0.1501],
    cluster: [200, 15.452, 0.526215],
    'unequal-weighted': [187, 13.710283, 0.264208],
  } as Record<SchemeId, [number, number, number]>,
  crash: {
    srs: [200, 0.215, 0.028385],
    'strat-neyman': [200, 0.124749, 0.021234],
    cluster: [200, 0.21, 0.032782],
    'unequal-weighted': [187, 0.141388, 0.025957],
  } as Partial<Record<SchemeId, [number, number, number]>>,
};

describe('laboratorium samplera — populacja', () => {
  it('500 graczy po 8 sesji, klasy sprzętu dokładnie 25 / 45 / 30%', () => {
    expect(POP.n).toBe(N_SESSIONS);
    expect(N_SESSIONS).toBe(N_PLAYERS * SESSIONS_PER_PLAYER);
    expect(POP.strataSizes).toEqual([1000, 1800, 1200]);
    // sesje jednego gracza leżą obok siebie i mają tę samą klasę
    for (let i = 0; i < POP.n; i++) {
      expect(POP.player[i]).toBe(Math.floor(i / SESSIONS_PER_PLAYER));
      expect(POP.hardware[i]).toBe(POP.hardware[POP.player[i] * SESSIONS_PER_PLAYER]);
    }
  });

  it('to samo ziarno → ta sama populacja; inne ziarno → inna', () => {
    const again = drawPopulation(2026);
    expect(Array.from(again.frameMs)).toEqual(Array.from(POP.frameMs));
    expect(Array.from(drawPopulation(2027).frameMs)).not.toEqual(Array.from(POP.frameMs));
  });

  it('prawda z całej populacji zgadza się z Pythonem', () => {
    for (const m of ['frame', 'arena', 'crash'] as const) {
      const t = populationTruth(POP, m);
      expect(t.mean).toBeCloseTo(PY.truth[m], 9);
      expect(t.sd).toBeCloseTo(PY.sd[m], 9);
    }
  });

  it('wartości w sensownych granicach', () => {
    for (let i = 0; i < POP.n; i++) {
      expect(POP.frameMs[i]).toBeGreaterThan(0);
      expect(POP.arenaShare[i]).toBeGreaterThanOrEqual(0);
      expect(POP.arenaShare[i]).toBeLessThanOrEqual(0.9);
      expect([0, 1]).toContain(POP.crash[i]);
    }
    // słaby sprzęt: wolniejsze klatki i częstsze awarie
    const f = populationTruth(POP, 'frame').stratumMeans;
    const c = populationTruth(POP, 'crash').stratumMeans;
    expect(f[0]).toBeGreaterThan(f[1]);
    expect(f[1]).toBeGreaterThan(f[2]);
    expect(c[0]).toBeGreaterThan(c[2]);
  });
});

describe('laboratorium samplera — jedno losowanie (wzorce z Pythona)', () => {
  it('czas klatki: wszystkie schematy', () => {
    for (const s of SCHEMES) {
      const [size, mean, se] = PY.frame[s.id];
      const e = drawOnce(POP, 'frame', s.id, 200, drawRng(7, s.id, 0));
      expect(e.size, s.id).toBe(size);
      expect(e.mean, s.id).toBeCloseTo(mean, 5);
      expect(e.standardError, s.id).toBeCloseTo(se, 5);
      expect(e.lower).toBeLessThan(e.mean);
      expect(e.upper).toBeGreaterThan(e.mean);
      expect(e.covered).toBe(e.lower <= PY.truth.frame && PY.truth.frame <= e.upper);
    }
  });

  it('odsetek awarii: wybrane schematy', () => {
    for (const [id, v] of Object.entries(PY.crash) as Array<[SchemeId, [number, number, number]]>) {
      const e = drawOnce(POP, 'crash', id, 200, drawRng(7, id, 0));
      expect(e.size).toBe(v[0]);
      expect(e.mean).toBeCloseTo(v[1], 5);
      expect(e.standardError).toBeCloseTo(v[2], 5);
    }
  });

  it('przydział Neymana z odchyleń warstw', () => {
    for (const m of ['frame', 'arena', 'crash'] as const) {
      const a = allocationFor(POP, m, 'strat-neyman', 200).allocation;
      expect(a).toEqual(PY.neyman[m]);
      expect(a.reduce((x, y) => x + y, 0)).toBe(200);
    }
    expect(allocationFor(POP, 'frame', 'strat-prop', 200).allocation).toEqual([50, 90, 60]);
  });

  it('próba grupowa bierze całych graczy; systematyczna ma stały krok', () => {
    const g = drawOnce(POP, 'frame', 'cluster', 80, drawRng(3, 'cluster', 0));
    const players = new Set(g.indices.map((i) => POP.player[i]));
    expect(players.size).toBe(10);
    expect(g.size).toBe(80);
    const sys = drawOnce(POP, 'frame', 'systematic', 400, drawRng(3, 'systematic', 0));
    const steps = new Set(sys.indices.slice(1).map((v, j) => v - sys.indices[j]));
    expect([...steps]).toEqual([10]);
  });

  it('szanse nierówne: słaby sprzęt 3× chętniej, suma szans = n', () => {
    const p = unequalProbabilities(POP, 200);
    const sum = p.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(200, 9);
    expect(p[POP.hardware.indexOf(0)] / p[POP.hardware.indexOf(2)]).toBeCloseTo(3, 9);
  });

  it('wzory słowne z przecinkiem dziesiętnym i przedziałem', () => {
    for (const s of SCHEMES) {
      const e = drawOnce(POP, 'crash', s.id, 200, drawRng(7, s.id, 0));
      const text = e.steps.join('\n');
      expect(text).toContain('przedział 95%');
      expect(text).toContain('różnica od prawdy');
      expect(text).not.toMatch(/\d\.\d/);
      expect(text).not.toContain('NaN');
    }
  });

  it('to samo ziarno losowania → ta sama próba', () => {
    const a = drawOnce(POP, 'arena', 'srs', 80, drawRng(11, 'srs', 0));
    const b = drawOnce(POP, 'arena', 'srs', 80, drawRng(11, 'srs', 0));
    const c = drawOnce(POP, 'arena', 'srs', 80, drawRng(12, 'srs', 0));
    expect(a.indices).toEqual(b.indices);
    expect(a.indices).not.toEqual(c.indices);
  });
});

describe('laboratorium samplera — 200 powtórzeń', () => {
  const cmp = compareSchemes(POP, 'frame', 200, 7);
  const by = (id: SchemeId) => cmp.find((r) => r.scheme === id)!;

  it('powtórzenie 0 to „jedno losowanie”', () => {
    const r = repeatScheme(POP, 'frame', 'bernoulli', 200, 7, 3);
    const e = drawOnce(POP, 'frame', 'bernoulli', 200, drawRng(7, 'bernoulli', 0));
    const e2 = drawOnce(POP, 'frame', 'bernoulli', 200, drawRng(7, 'bernoulli', 2));
    expect(r.estimates[0]).toBe(e.mean);
    expect(r.estimates[2]).toBe(e2.mean);
  });

  it('wyniki zgodne z przeliczeniem w Pythonie (ta sama seria prób)', () => {
    expect(by('srs').empiricalSe).toBeCloseTo(0.2344, 3);
    expect(by('srs').coverage).toBeCloseTo(0.95, 9);
    expect(by('unequal-naive').bias).toBeCloseTo(1.1963, 3);
    expect(by('unequal-naive').coverage).toBe(0);
    expect(by('strat-prop').empiricalSe).toBeCloseTo(0.1554, 3);
    expect(by('cluster').empiricalSe).toBeCloseTo(0.6093, 3);
  });

  it('prawidłowości: bez wag obciążone, warstwy węższe, grupy szersze niż prosta próba', () => {
    expect(Math.abs(by('unequal-weighted').bias)).toBeLessThan(0.1);
    expect(by('strat-prop').empiricalSe).toBeLessThan(by('srs').empiricalSe);
    expect(by('cluster').empiricalSe).toBeGreaterThan(2 * by('srs').empiricalSe);
    expect(by('bernoulli').minSize).toBeLessThan(200);
    expect(by('bernoulli').maxSize).toBeGreaterThan(200);
    for (const r of cmp) {
      expect(r.reps).toBe(REPS);
      expect(r.rmse ** 2).toBeCloseTo(r.bias ** 2 + (r.empiricalSe ** 2 * (REPS - 1)) / REPS, 9);
    }
  });

  it('teksty podsumowania: wzory słowne i oceny', () => {
    const truth = populationTruth(POP, 'frame').mean;
    const bad = summaryWords(by('unequal-naive'), 'frame', truth);
    expect(bad.formulas[0]).toContain('obciążenie = średnia 200 oszacowań − prawda');
    expect(bad.verdicts.join(' ')).toContain('zawyża');
    const good = summaryWords(by('srs'), 'frame', truth);
    expect(good.verdicts[0]).toContain('Obciążenia praktycznie brak');
    expect(good.formulas[2]).toContain('190 / 200 = 95,0%');
  });
});

describe('laboratorium samplera — pomocniki i spis', () => {
  it('histogram liczy wszystkie wartości', () => {
    const hgram = histogram([0, 0.5, 1, 1, 2], 0, 2, 4);
    expect(hgram.counts).toEqual([1, 1, 2, 1]);
    expect(hgram.edges).toEqual([0, 0.5, 1, 1.5, 2]);
    const [lo, hi] = commonRange([[1, 2], [3]], 5);
    expect(lo).toBeLessThan(1);
    expect(hi).toBeGreaterThan(5);
    expect(middleRange([1, 2, 3, 4, 5], 0.5)).toEqual([2, 4]);
  });

  it('formatowanie po polsku', () => {
    expect(fmtValue('frame', 13.7)).toBe('13,70 ms');
    expect(fmtValue('crash', 0.158)).toBe('15,8%');
    expect(fmtDiff('arena', 0.0123)).toBe('+1,2 pkt proc.');
    expect(fmtDiff('frame', -0.5)).toBe('−0,50 ms');
  });

  it('ziarno', () => {
    expect(parseSeed(' 42 ')).toBe(42);
    expect(parseSeed('2 026')).toBe(2026);
    expect(parseSeed('-1')).toBeNull();
    expect(parseSeed('1.5')).toBeNull();
    expect(parseSeed('99999999999')).toBeNull();
  });

  it('liczebności dzielą się przez 8, schematy wskazują istniejące lekcje części 5', () => {
    for (const n of SAMPLE_SIZES) expect(n % SESSIONS_PER_PLAYER).toBe(0);
    for (const s of SCHEMES) {
      expect(s.lesson.startsWith('5.')).toBe(true);
      expect(getEntry(s.lesson)).toBeTruthy();
    }
    expect(METRICS.map((m) => m.id)).toEqual(['frame', 'arena', 'crash']);
  });

  it('narzędzie jest w spisie TOOLS', () => {
    expect(TOOLS.find((t) => t.id === 'laboratorium-samplera')?.title).toBe('Laboratorium samplera');
  });
});

describe('laboratorium samplera — poprawki po recenzji', () => {
  const num = (t: string) => Number(t.replace(/\s/g, '').replace(',', '.'));

  it('efekt schematu próby grupowej: kwadrat liczby w nawiasie = wynik (z dokładnością formatu)', () => {
    for (const m of ['frame', 'arena', 'crash'] as const) {
      for (const n of [200, 800]) {
        const e = drawOnce(POP, m, 'cluster', n, drawRng(7, 'cluster', 0));
        const step = e.steps.find((t) => t.includes('efekt schematu'))!;
        const match = /\(([\d,]+)\)² = ([\d,]+)$/.exec(step);
        expect(match).not.toBeNull();
        const ratio = num(match![1]);
        const deff = num(match![2]);
        // stosunek pokazany z 3 miejscami → kwadrat może odbiegać o ~2 × stosunek × 0,0005 plus zaokrąglenie wyniku
        expect(Math.abs(ratio * ratio - deff)).toBeLessThanOrEqual(2 * ratio * 0.0005 + 0.005 + 1e-9);
        expect(step).toContain('bez poprawki na skończoną populację');
      }
    }
    expect(clusterDeffWords('frame', 0.1, 6.25)).toContain('(0,25 ms / 0,10 ms)² = (2,5)² = 6,25');
  });

  it('jedno kryterium obciążenia: werdykt i wybór najlepszego zgodne; tekst podaje użyty próg', () => {
    for (const m of ['frame', 'arena', 'crash'] as const) {
      const truth = populationTruth(POP, m).mean;
      for (const r of compareSchemes(POP, m, 200, 7)) {
        const w = summaryWords(r, m, truth).verdicts[0];
        expect(w.includes('zawyża') || w.includes('zaniża')).toBe(isBiased(r));
        expect(isBiased(r)).toBe(Math.abs(r.bias) > 3 * biasNoise(r) && Math.abs(r.bias) > 0.25 * r.empiricalSe);
        if (!isBiased(r)) {
          expect(w).toContain(`±${fmtValue(m, biasThreshold(r))}`);
          expect(Math.abs(r.bias)).toBeLessThanOrEqual(biasThreshold(r));
        }
      }
    }
  });

  it('odmiana „sesje” i spacja tysięcy w przydziale', () => {
    const e = drawOnce(POP, 'frame', 'bernoulli', 200, drawRng(7, 'bernoulli', 0));
    const text = e.steps.join(' ');
    expect(text).not.toMatch(/wyszło \d*[234] sesji/);
    expect(text).not.toMatch(/wyszło \d*1[234] sesje/);
    const words = allocationFor(POP, 'frame', 'strat-prop', 200).words.join(' ');
    expect(words).toContain('4 000');
    expect(words).not.toMatch(/\d{4}/);
    const ney = allocationFor(POP, 'frame', 'strat-neyman', 200).words.join(' ');
    expect(ney).not.toMatch(/\d\.\d/);
  });
});
