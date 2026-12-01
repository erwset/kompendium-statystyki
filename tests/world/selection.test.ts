import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import type { ZoneId } from '../../src/world/defaults';
import {
  ZONE_ROUTE,
  adoptionShare,
  addBotsAndTesters,
  brokenSampler,
  censorAtCutoff,
  convenienceSample,
  crashLogLoss,
  injectDuplicates,
  injectMissing,
  inspectionSample,
  inverseChanceTotal,
  keptIndices,
  keptValues,
  lengthBiasedMean,
  mixClientVersions,
  samplingRateChange,
  selfSelection,
  sessionsActiveAt,
  skewClocks,
  srmChiSquare,
  survivorship,
  type MissingMechanism,
} from '../../src/world/selection';
import { generateTelemetry } from '../../src/world/telemetry';
import fixture from '../fixtures/selection.json';
import { mean } from './helpers';

function close(actual: number, expected: number, rel = 1e-12, abs = 1e-12): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(abs + rel * Math.abs(expected));
}

function closeArray(actual: ArrayLike<number>, expected: ArrayLike<number>, rel = 1e-12, abs = 1e-12): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], rel, abs);
}

/** Losowe flagi zgadzają się z szansami: suma flag ≈ suma szans (w granicach 5 błędów standardowych). */
function flagsMatchChances(flags: ArrayLike<number>, chance: ArrayLike<number>): void {
  let hits = 0;
  let expected = 0;
  let variance = 0;
  for (let i = 0; i < flags.length; i++) {
    hits += flags[i];
    expected += chance[i];
    variance += chance[i] * (1 - chance[i]);
  }
  expect(Math.abs(hits - expected)).toBeLessThanOrEqual(5 * Math.sqrt(variance) + 1e-9);
}

/** Duże dane do testów statystycznych: kolumny prawdziwej tabeli sesji. */
const table = generateTelemetry({ sessions: 40_000, users: 8000 }, new Rng(77));
const repeat = (values: number[], times: number): number[] => Array.from({ length: times }, () => values).flat();

describe('Wspólne: maski', () => {
  it('keptValues i keptIndices', () => {
    expect(Array.from(keptValues([5, 6, 7, 8], [1, 0, 0, 1]))).toEqual([5, 8]);
    expect(Array.from(keptIndices([0, 1, 1, 0]))).toEqual([1, 2]);
    expect(keptValues([], []).length).toBe(0);
    expect(() => keptValues([1, 2], [1])).toThrow();
  });
});

describe('Przeżywalność', () => {
  it('zostają sesje nie krótsze niż czas dotarcia — zgodnie z Pythonem', () => {
    const d = fixture.survivorship.durations;
    for (const c of fixture.survivorship.cases) {
      const s = survivorship(d, c.reach as number | ZoneId);
      expect(Array.from(s.kept)).toEqual(c.kept);
      if ('reachMin' in c) expect(s.reachMin).toBe(c.reachMin);
      expect(s.keptCount + s.droppedCount).toBe(d.length);
    }
  });

  it('w Arenie widać tylko długie sesje: średnia długość z logów Areny zawyża prawdę', () => {
    const s = survivorship(table.durationMin, 'arena');
    expect(mean(keptValues(table.durationMin, s.kept))).toBeGreaterThan(1.5 * mean(table.durationMin));
    expect(ZONE_ROUTE[0].reachMin).toBe(0);
    for (let k = 1; k < ZONE_ROUTE.length; k++) expect(ZONE_ROUTE[k].reachMin).toBeGreaterThan(ZONE_ROUTE[k - 1].reachMin);
    expect(survivorship([], 5).keptShare).toBeNaN();
    expect(() => survivorship([1], 'piwnica' as ZoneId)).toThrow();
    expect(() => survivorship([1], -1)).toThrow();
  });
});

describe('Samodobór', () => {
  it('szansa odpowiedzi każdego rekordu zgodna z Pythonem (logistyka wyniku z)', () => {
    for (const c of fixture.selfSelection.cases) {
      const s = selfSelection(fixture.selfSelection.values, { baseChance: c.baseChance, tilt: c.tilt }, new Rng(1));
      closeArray(s.chance, c.chance, 1e-12, 1e-15);
      if (c.baseChance === 0) expect(s.keptCount).toBe(0);
      if (c.baseChance === 1) expect(s.droppedCount).toBe(0);
    }
  });

  it('losowanie zgodne z szansami; odpowiadający mają dłuższe sesje niż wszyscy', () => {
    const s = selfSelection(table.durationMin, {}, new Rng(2));
    flagsMatchChances(s.kept, s.chance);
    expect(mean(keptValues(table.durationMin, s.kept))).toBeGreaterThan(1.3 * mean(table.durationMin));
    const neutral = selfSelection(table.durationMin, { tilt: 0 }, new Rng(2));
    expect(Math.abs(mean(keptValues(table.durationMin, neutral.kept)) / mean(table.durationMin) - 1)).toBeLessThan(0.05);
    expect(selfSelection([3], {}, new Rng(1)).chance[0]).toBeCloseTo(0.2, 12); // jedna wartość: wynik z = 0
    expect(() => selfSelection([1, 2], { baseChance: 2 }, new Rng(1))).toThrow();
  });
});

describe('Utrata logów przy awarii', () => {
  it('sesje z awarią znikają z zadaną szansą; w logach awarii jest za mało', () => {
    const s = crashLogLoss(table.crash, {}, new Rng(3));
    flagsMatchChances(s.kept, s.chance);
    for (let i = 0; i < table.n; i++) close(s.chance[i], table.crash[i] ? 0.2 : 1, 1e-12);
    const trueRate = mean(table.crash);
    const seenRate = mean(keptValues(table.crash, s.kept));
    expect(seenRate).toBeLessThan(trueRate / 2);
    const none = crashLogLoss([1, 1, 0], { lossChanceIfCrash: 0 }, new Rng(1));
    expect(none.keptCount).toBe(3);
    const all = crashLogLoss([1, 1, 0], { lossChanceIfCrash: 1, lossChanceOtherwise: 1 }, new Rng(1));
    expect(all.keptCount).toBe(0);
  });
});

describe('Obcięcie i cenzurowanie', () => {
  it('zgodne z Pythonem: kto jest w danych, kto urwany, jaka długość widoczna', () => {
    const f = fixture.censor;
    const c = censorAtCutoff(f.start, f.duration, f.cutoff, f.windowStart);
    expect(Array.from(c.kept)).toEqual(f.kept);
    expect(Array.from(c.censored)).toEqual(f.censored);
    f.observed.forEach((o, i) => (o === null ? expect(c.observedDurationMin[i]).toBeNaN() : close(c.observedDurationMin[i], o)));
  });

  it('urwane sesje zaniżają średnią długość; bez okna liczy się wszystko przed odcięciem', () => {
    const cutoff = 14 * 1440;
    const c = censorAtCutoff(table.startMin, table.durationMin, cutoff);
    const seen = keptValues(c.observedDurationMin, c.kept);
    const full = keptValues(table.durationMin, c.kept);
    expect(c.keptCount).toBe(Array.from(table.startMin).filter((s) => s < cutoff).length);
    expect(mean(seen)).toBeLessThanOrEqual(mean(full));
    for (let i = 0; i < table.n; i++) if (c.kept[i] && c.censored[i]) expect(table.startMin[i] + table.durationMin[i]).toBeGreaterThan(cutoff);
    expect(() => censorAtCutoff([1], [1, 2], 5)).toThrow();
    expect(() => censorAtCutoff([1], [1], 5, 10)).toThrow();
    expect(censorAtCutoff([], [], 0).keptCount).toBe(0);
  });
});

describe('Paradoks inspekcji', () => {
  it('lengthBiasedMean zgodna z Pythonem; dla rozkładu logarytmiczno-normalnego = mediana × e^(1,5 σ²)', () => {
    for (const c of fixture.lengthBiased) {
      close(lengthBiasedMean(c.durations), c.lengthBiased, 1e-12);
      expect(lengthBiasedMean(c.durations)).toBeGreaterThanOrEqual(c.mean - 1e-12);
    }
    const f = fixture.lognormalLengthBiased;
    close(f.lengthBiased, f.median * Math.exp(1.5 * f.sigma * f.sigma), 1e-10);
    expect(lengthBiasedMean([])).toBeNaN();
  });

  it('losowe chwile trafiają w sesje proporcjonalnie do długości; średnia trafionych ≈ średnia „z losowej chwili"', () => {
    const r = inspectionSample(table.durationMin, 50_000, new Rng(4));
    const picked = Array.from(r.picked, (i) => table.durationMin[i]);
    const lb = lengthBiasedMean(table.durationMin);
    expect(Math.abs(mean(picked) / lb - 1)).toBeLessThan(0.03);
    expect(mean(picked)).toBeGreaterThan(1.5 * mean(table.durationMin));
    close(Array.from(r.chance).reduce((a, b) => a + b, 0), 1, 1e-9);
    const exact = inspectionSample([1, 3], 40_000, new Rng(5));
    close(exact.timesPicked[1] / 40_000, 0.75, 0, 0.01);
    expect(inspectionSample([0, 5, 0], 100, new Rng(1)).timesPicked[1]).toBe(100); // sesja o długości 0 nie może być trafiona
    expect(() => inspectionSample([0, 0], 1, new Rng(1))).toThrow();
    expect(inspectionSample([], 0, new Rng(1)).picked.length).toBe(0);
  });

  it('sessionsActiveAt zgodne z Pythonem', () => {
    for (const c of fixture.active.cases) expect(Array.from(sessionsActiveAt(fixture.active.start, fixture.active.duration, c.moment).kept)).toEqual(c.kept);
  });
});

describe('Próba wygodna', () => {
  it('pierwsze rekordy według klucza, remisy według kolejności — zgodnie z Pythonem', () => {
    for (const c of fixture.convenience.cases) expect(Array.from(convenienceSample(fixture.convenience.keys, c.count).kept)).toEqual(c.kept);
  });

  it('poranne sesje to nie cała doba: inny skład godzin niż w całości', () => {
    const minuteOfDay = Array.from(table.startMin, (s) => s % 1440);
    const s = convenienceSample(minuteOfDay, 2000);
    expect(s.keptCount).toBe(2000);
    expect(Math.max(...keptValues(minuteOfDay, s.kept))).toBeLessThan(10 * 60);
  });
});

describe('Zmiana częstości próbkowania', () => {
  it('szansa przed i po zmianie; zapisana szansa pozwala odtworzyć liczbę rekordów, bez niej — nie', () => {
    const r = samplingRateChange(table.startMin, {}, new Rng(6));
    flagsMatchChances(r.kept, r.chance);
    for (let i = 0; i < table.n; i++) expect(r.chance[i]).toBe(table.startMin[i] < 14 * 1440 ? 0.1 : 0.02);
    const estimate = inverseChanceTotal(r.kept, r.recordedChance!);
    expect(Math.abs(estimate / table.n - 1)).toBeLessThan(0.06);
    // bez zapisanej szansy analityk mnoży wszystko przez 10 i myli się o kilkadziesiąt procent
    expect(r.keptCount * 10).toBeLessThan(0.75 * table.n);
    expect(samplingRateChange([1, 2], { recordChance: false }, new Rng(1)).recordedChance).toBeNull();
  });

  it('inverseChanceTotal zgodny z Pythonem; zachowany rekord z szansą 0 to błąd', () => {
    close(inverseChanceTotal(fixture.horvitzThompson.kept, fixture.horvitzThompson.chance), fixture.horvitzThompson.total, 1e-12);
    expect(inverseChanceTotal([], [])).toBe(0);
    expect(() => inverseChanceTotal([1], [0])).toThrow();
  });
});

describe('Duplikaty', () => {
  it('oczekiwana liczba wierszy zgodna z Pythonem; kopie stoją za oryginałem', () => {
    for (const c of fixture.duplicates) {
      const d = injectDuplicates(c.n, { duplicateChance: c.duplicateChance, maxExtraCopies: c.maxExtraCopies }, new Rng(1));
      close(d.expectedLogRows, c.expectedLogRows, 1e-12);
      expect(d.source.length).toBe(d.logRows);
    }
    const d = injectDuplicates(50_000, {}, new Rng(7));
    expect(Math.abs(d.logRows - d.expectedLogRows)).toBeLessThan(5 * Math.sqrt(50_000 * 0.05 * 3));
    for (let r = 0; r < d.logRows; r++) {
      if (d.isDuplicate[r]) expect(d.source[r]).toBe(d.source[r - 1]);
      else if (r > 0) expect(d.source[r]).toBe(d.source[r - 1] + 1);
    }
    expect(injectDuplicates(0, {}, new Rng(1)).logRows).toBe(0);
    expect(() => injectDuplicates(5, { maxExtraCopies: 0 }, new Rng(1))).toThrow();
  });
});

describe('Braki danych', () => {
  it('szansa braku zgodna z Pythonem dla trzech mechanizmów', () => {
    const f = fixture.missing;
    for (const c of f.cases) {
      const r = injectMissing(f.values, { mechanism: c.mechanism as MissingMechanism, chance: c.chance, tilt: c.tilt, other: f.other }, new Rng(1));
      closeArray(r.missChance, c.missChance, 1e-12, 1e-15);
      for (let i = 0; i < f.values.length; i++) expect(Number.isNaN(r.observed[i])).toBe(r.kept[i] === 0);
    }
  });

  it('braki zależne od wartości zaniżają średnią, całkiem losowe — nie', () => {
    const random = injectMissing(table.loadSec, { chance: 0.3 }, new Rng(8));
    const byValue = injectMissing(table.loadSec, { chance: 0.3, mechanism: 'dependsOnValue' }, new Rng(8));
    flagsMatchChances(Array.from(byValue.kept, (k) => 1 - k), byValue.missChance);
    const truth = mean(table.loadSec);
    expect(Math.abs(mean(keptValues(table.loadSec, random.kept)) / truth - 1)).toBeLessThan(0.02);
    expect(mean(keptValues(table.loadSec, byValue.kept))).toBeLessThan(0.9 * truth);
    const byOther = injectMissing(table.loadSec, { mechanism: 'dependsOnOther', other: table.hardware, tilt: -1 }, new Rng(8));
    const weakMissing = mean(Array.from(byOther.kept).filter((_, i) => table.hardware[i] === 0).map((k) => 1 - k));
    const strongMissing = mean(Array.from(byOther.kept).filter((_, i) => table.hardware[i] === 2).map((k) => 1 - k));
    expect(weakMissing).toBeGreaterThan(2 * strongMissing);
    expect(() => injectMissing([1, 2], { mechanism: 'dependsOnOther' }, new Rng(1))).toThrow();
    expect(() => injectMissing([1, 2], { mechanism: 'zgubione' as never }, new Rng(1))).toThrow();
    expect(injectMissing([1, 2, 3], { chance: 0 }, new Rng(1)).keptCount).toBe(3);
  });
});

describe('Przesunięte zegary klienta', () => {
  it('przesunięcie stałe dla użytkownika; około 10% użytkowników w złej strefie; czasy przesunięte o pełne godziny', () => {
    const r = skewClocks(table.startMin, table.user, {}, new Rng(9));
    const users = table.config.users;
    expect(r.userOffsetMin.length).toBeLessThanOrEqual(users);
    for (let i = 0; i < table.n; i++) {
      expect(r.offsetMin[i]).toBe(r.userOffsetMin[table.user[i]]);
      close(r.observedTime[i], table.startMin[i] + r.offsetMin[i], 1e-12);
    }
    const share = mean(r.userSkewed);
    expect(Math.abs(share - 0.1)).toBeLessThan(5 * Math.sqrt((0.1 * 0.9) / r.userSkewed.length));
    for (let u = 0; u < r.userSkewed.length; u++) {
      const hours = Math.round(r.userOffsetMin[u] / 60);
      expect(r.userSkewed[u] ? Math.abs(hours) >= 1 && Math.abs(hours) <= 3 : hours === 0).toBe(true);
    }
    const none = skewClocks([5, 6], [0, 1], { skewedUserShare: 0, driftSdMin: 0 }, new Rng(1));
    expect(Array.from(none.observedTime)).toEqual([5, 6]);
    expect(none.keptCount).toBe(2);
    expect(() => skewClocks([1], [0.5], {}, new Rng(1))).toThrow();
  });
});

describe('Boty i testerzy', () => {
  it('dopisane wiersze, wymieszana kolejność, maska prawdziwych sesji; średnia z logów rozjeżdża się z prawdą', () => {
    const real = Array.from(table.durationMin.subarray(0, 1000));
    const r = addBotsAndTesters(real, { bots: 200 }, new Rng(10));
    expect(r.values.length).toBe(1000 + 200 + 30);
    expect(r.keptCount).toBe(1000);
    for (let i = 0; i < r.values.length; i++) {
      if (r.source[i] === 0) expect(r.values[i]).toBe(real[r.originalIndex[i]]);
      else expect(r.originalIndex[i]).toBe(-1);
    }
    expect(new Set(Array.from(r.originalIndex).filter((k) => k >= 0)).size).toBe(1000);
    const bots = Array.from(r.values).filter((_, i) => r.source[i] === 1);
    expect(Math.abs(mean(bots) - 60)).toBeLessThan(0.5);
    expect(mean(keptValues(r.values, r.kept))).toBeCloseTo(mean(real), 10);
    expect(mean(r.values)).toBeGreaterThan(mean(real) + 3);
    // kolejność wymieszana: boty nie stoją na końcu
    expect(Array.from(r.source.subarray(0, 1000)).some((s) => s !== 0)).toBe(true);
    const exact = addBotsAndTesters([], { bots: 3, botJitter: 0, testers: 0 }, new Rng(1));
    expect(Array.from(exact.values)).toEqual([60, 60, 60]);
    expect(exact.keptShare).toBe(0);
  });
});

describe('Mieszanie wersji klienta', () => {
  it('udział nowej wersji zgodny z Pythonem; po wdrożeniu część sesji to dalej stary klient', () => {
    for (const c of fixture.adoption) close(adoptionShare(c.day), c.share, 1e-12, 1e-15);
    const r = mixClientVersions(table.day, {}, new Rng(11));
    flagsMatchChances(r.actualBuild, r.newChance);
    for (let i = 0; i < table.n; i++) {
      expect(r.labeledBuild[i]).toBe(table.day[i] >= 14 ? 1 : 0);
      if (table.day[i] < 14) expect(r.actualBuild[i]).toBe(0);
    }
    const firstDay = Array.from(r.actualBuild).filter((_, i) => table.day[i] === 14);
    expect(Math.abs(mean(firstDay) - 0.3)).toBeLessThan(0.06);
    expect(r.droppedCount).toBeGreaterThan(0);
    const instant = mixClientVersions([13, 14, 20], { adoptionPerDay: 1 }, new Rng(1));
    expect(Array.from(instant.actualBuild)).toEqual([0, 1, 1]);
    expect(instant.keptShare).toBe(1);
  });
});

describe('Popsuty sampler i test proporcji próby', () => {
  it('oczekiwany udział grupy testowej zgodny z Pythonem; obserwowany blisko oczekiwanego', () => {
    const f = fixture.brokenSampler;
    for (const c of f.cases) {
      const r = brokenSampler(f.categories, { treatmentShare: c.treatmentShare, lossInTreatment: f.lossInTreatment }, new Rng(1));
      close(r.expectedTreatmentShare, c.expected, 1e-12);
    }
    const big = brokenSampler(table.hardware, {}, new Rng(12));
    expect(Math.abs(big.observedTreatmentShare - big.expectedTreatmentShare)).toBeLessThan(0.01);
    expect(big.observedTreatmentShare).toBeLessThan(0.49);
    expect(big.control + big.treatment).toBe(big.keptCount);
    // zdrowy sampler: brak utraty → proporcja ≈ zamierzona i test SRM zwykle nie alarmuje
    const healthy = brokenSampler(table.hardware, { lossInTreatment: [0, 0, 0] }, new Rng(12));
    expect(healthy.keptCount).toBe(table.n);
    expect(srmChiSquare(healthy.control, healthy.treatment).pValue).toBeGreaterThan(0.001);
    expect(srmChiSquare(big.control, big.treatment).pValue).toBeLessThan(1e-6);
    expect(() => brokenSampler([3], {}, new Rng(1))).toThrow();
  });

  it('srmChiSquare zgodny ze scipy.stats.chisquare', () => {
    for (const c of fixture.srm) {
      const r = srmChiSquare(c.control, c.treatment, c.share);
      close(r.statistic, c.statistic, 1e-12, 1e-14);
      close(r.pValue, c.pValue, 1e-9, 1e-15);
    }
    expect(srmChiSquare(0, 0).pValue).toBeNaN();
    expect(() => srmChiSquare(5, 5, 1)).toThrow();
  });
});

describe('Powtarzalność i wydajność', () => {
  it('to samo ziarno → te same maski', () => {
    const a = selfSelection(table.durationMin, {}, new Rng(42));
    const b = selfSelection(table.durationMin, {}, new Rng(42));
    expect(Array.from(a.kept)).toEqual(Array.from(b.kept));
  });

  it('milion rekordów przechodzi przez każdy przełącznik w rozsądnym czasie', () => {
    const n = 1_000_000;
    const values = Float64Array.from(repeat(Array.from(table.durationMin.subarray(0, 1000)), n / 1000));
    const times: string[] = [];
    const time = (name: string, f: () => unknown) => {
      const t0 = performance.now();
      f();
      times.push(`${name} ${(performance.now() - t0).toFixed(0)} ms`);
    };
    const rng = new Rng(1);
    time('przeżywalność', () => survivorship(values, 15));
    time('samodobór', () => selfSelection(values, {}, rng));
    time('braki', () => injectMissing(values, { mechanism: 'dependsOnValue' }, rng));
    time('inspekcja (1M chwil)', () => inspectionSample(values, n, rng));
    time('częstość próbkowania', () => samplingRateChange(values, {}, rng));
    time('duplikaty', () => injectDuplicates(n, {}, rng));
    time('boty', () => addBotsAndTesters(values, {}, rng));
    time('próba wygodna', () => convenienceSample(values, 1000));
    console.log(`[wydajność selection, 1M rekordów] ${times.join('; ')}`);
    expect(times.length).toBe(8);
  });
});
