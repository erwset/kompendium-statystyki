import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/stats/rng';
import {
  CounterGenerator,
  GENERATOR_CATALOG,
  LCG_PRESETS,
  Lcg,
  MersenneTwister,
  MiddleSquare,
  Pcg32,
  SplitMix64,
  Xoroshiro128Plus,
  Xorshift32,
  Xorshift64,
  Xoshiro256StarStar,
  addMod,
  aliasDraw,
  aliasPick,
  aliasProbabilities,
  andBits,
  avalancheMatrix,
  bigToBits,
  birthdaySpacingsTest,
  bitAt,
  bitColumn,
  boxMuller,
  buildAliasTable,
  chiSquareCounts,
  chiSquareSurvival,
  chiSquareUniformity,
  clockWalk,
  consecutiveTuples,
  countRepeatedSpacings,
  createGenerator,
  diffusionTrace,
  discreteInverseTransform,
  exponentialFromUniform,
  findCycle,
  fisherYatesTrace,
  float32From,
  float53From,
  float53FromBig,
  fmix32,
  formatBinary,
  formatHex,
  fromBits,
  functionalGraph,
  gapTest,
  gcd,
  generateFloats,
  generateUint32,
  hammingDistance,
  hashBucket,
  hashPair32,
  hashString32,
  hullDobell,
  inHashSample,
  intByModulo,
  inverseTransform,
  latticeTest,
  lcgNextState,
  lcgPeriod,
  lcgTheoreticalPeriod,
  linearRelationFraction,
  maskOf,
  middleSquareGraph,
  middleSquareOrbit,
  middleSquareSequence,
  middleSquareStep,
  mod,
  moduloBiasTable,
  mtRecoverState,
  mtTemper,
  mtUntemper,
  mulMod,
  multiplicativeOrder,
  naiveShuffle,
  naiveShuffleExactMatrix,
  normalPair,
  notBits,
  orBits,
  pcgOutputTrace,
  pcgStateStep,
  planesCovering,
  pointInBall,
  pointInBallNaive,
  pointInBox,
  pointInDisk,
  pointInDiskNaive,
  pointInTriangle,
  pointInTriangleNaive,
  pointOnSphere,
  pointOnSphereNaiveAngles,
  pointOnSphereNormalizedCube,
  poissonAtLeast,
  popCount,
  positionFrequencies,
  powMod,
  primeFactors,
  randomBelow,
  randomComparatorSort,
  randomDirection2d,
  randomDirection3d,
  randomInt,
  randomnessBattery,
  randuRelation,
  rejectionIntTrace,
  rejectionSampling,
  replaySwaps,
  reservoirInclusionChance,
  reservoirSample,
  rotateLeftBits,
  rotateRightBits,
  rotl64,
  runsTest,
  sampleIndices,
  sampleWithoutReplacement,
  seedXoroshiro128,
  seedXoshiro256,
  serialCorrelation,
  serialTest,
  shiftLeftBits,
  shiftRightBits,
  sortByRandomKey,
  splitmix64Step,
  toBits,
  xorBits,
  xorShiftTrace,
  xorshift32Substeps,
  type GeneratorId,
  type Prng,
  type Uint32Source,
} from '../../src/stats/generators';
import fixtureJson from '../fixtures/generators.json';

/** Wartości wzorcowe — tests/fixtures/generate_generators.py (numpy, scipy, kod wzorcowy przepisany z C). */
const F = fixtureJson.generators;
const big = (hex: string): bigint => BigInt('0x' + hex);
const close = (actual: number, expected: number, rel = 1e-12, abs = 1e-300): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.max(abs, rel * Math.abs(expected)));
};

/** Wspólny kontrakt: step(stan) to dokładnie to, co robi nextOutput() na tym stanie. */
function checkStepContract(gen: Prng, steps: number): void {
  for (let i = 0; i < steps; i++) {
    const before = gen.getState();
    const expected = gen.step(before);
    // step nie zmienia obiektu
    expect(gen.getState()).toEqual(before);
    expect(gen.nextOutput()).toEqual(expected.output);
    expect(gen.getState()).toEqual(expected.state);
  }
}

// ═════════════════════════════ arytmetyka zegarowa ═════════════════════════════

describe('arytmetyka zegarowa', () => {
  it('mod daje zawsze resztę nieujemną', () => {
    expect(mod(-3, 16)).toBe(13);
    expect(mod(19, 16)).toBe(3);
    expect(mod(0, 7)).toBe(0);
    expect(mod(-16, 16)).toBe(0);
  });

  it('gcd, addMod, mulMod i powMod — także dla iloczynów większych niż 2^53', () => {
    expect(gcd(12, 18)).toBe(6);
    expect(gcd(0, 5)).toBe(5);
    expect(gcd(-4, 6)).toBe(2);
    expect(addMod(15, 3, 16)).toBe(2);
    // 1103515245 × (2^31 − 1) przekracza 2^53 — porównanie z BigInt
    const a = 1103515245;
    const x = 2 ** 31 - 1;
    expect(mulMod(a, x, 2 ** 31)).toBe(Number((BigInt(a) * BigInt(x)) % 2n ** 31n));
    expect(mulMod(2 ** 52 - 1, 2 ** 52 - 3, 2 ** 52 - 5)).toBe(Number(((2n ** 52n - 1n) * (2n ** 52n - 3n)) % (2n ** 52n - 5n)));
    expect(powMod(3, 0, 7)).toBe(1);
    expect(powMod(16807, 2 ** 31 - 2, 2 ** 31 - 1)).toBe(1);
    expect(powMod(5, 3, 1)).toBe(0);
  });

  it('rozkład na czynniki pierwsze', () => {
    expect(primeFactors(360)).toEqual([
      { prime: 2, power: 3 },
      { prime: 3, power: 2 },
      { prime: 5, power: 1 },
    ]);
    expect(primeFactors(1)).toEqual([]);
    expect(primeFactors(2 ** 31 - 1)).toEqual([{ prime: 2147483647, power: 1 }]);
    expect(primeFactors(2 ** 31 - 2).map((f) => f.prime)).toEqual([2, 3, 7, 11, 31, 151, 331]);
  });

  it('rząd mnożnika: znane okresy minstd i RANDU, małe zakresy z przeglądu zupełnego', () => {
    for (const k of F.known_orders) expect(multiplicativeOrder(k.a, k.m)).toBe(k.order);
    for (const s of F.small_lcg) {
      if (s.m < 2) continue;
      expect(multiplicativeOrder(s.a, s.m), `a=${s.a} m=${s.m}`).toBe(s.order);
    }
  });

  it('clockWalk rozpisuje kroki słownie', () => {
    const walk = clockWalk(1, 5, 3, 16, 5);
    expect(walk[0].words).toBe('5 × 1 + 3 = 8 → 8 modulo 16 = 8');
    expect(walk.map((w) => w.to)).toEqual([8, 11, 10, 5, 12]);
  });
});

// ═════════════════════════════ pętle ═════════════════════════════

describe('pętle i graf przejść', () => {
  it('findCycle: dobieg i pętla', () => {
    const info = findCycle(7, (x) => middleSquareStep(x, 2).next);
    expect(info).toEqual({ sequence: [7, 4, 1, 0], tailLength: 3, cycleLength: 1, firstRepeat: 0 });
    const none = findCycle(0, (x) => x + 1, 10);
    expect(none.cycleLength).toBeNull();
  });

  it('functionalGraph dla środka kwadratu na 2 cyfrach zgadza się z przeglądem zupełnym', () => {
    const g = middleSquareGraph(2);
    const ref = F.middle_square.graph2;
    expect(Array.from(g.next)).toEqual(ref.next);
    expect(Array.from(g.tailLength)).toEqual(ref.tails);
    expect(Array.from(g.cycleLength)).toEqual(ref.cycles);
    // każdy stan na pętli ma dobieg 0, a pętle są rozłączne i pokrywają wszystkie stany z dobiegiem 0
    const onCycles = g.cycles.flat();
    expect(new Set(onCycles).size).toBe(onCycles.length);
    expect(onCycles.length).toBe(ref.tails.filter((t) => t === 0).length);
  });

  it('functionalGraph odrzuca przejścia poza zakres', () => {
    expect(() => functionalGraph(4, (x) => x + 1)).toThrow();
  });
});

// ═════════════════════════════ środek kwadratu ═════════════════════════════

describe('środek kwadratu', () => {
  it('krok rozpisany: 1234² = 01522756 → 5227', () => {
    const s = middleSquareStep(1234, 4);
    expect(s.squareText).toBe('01522756');
    expect(s.cutFrom).toBe(2);
    expect(s.next).toBe(5227);
  });

  it('orbity zgodne z Pythonem (dobieg, pętla, powtórzony stan)', () => {
    for (const o of F.middle_square.orbits) {
      const info = middleSquareOrbit(o.seed, o.digits);
      expect(info.sequence).toEqual(o.sequence);
      expect(info.tailLength).toBe(o.tail);
      expect(info.cycleLength).toBe(o.cycle);
      expect(info.firstRepeat).toBe(o.repeat);
    }
  });

  it('długie liczby (8–10 cyfr, kwadrat ponad 2^53) — ścieżka BigInt', () => {
    for (const o of F.middle_square.long) {
      expect(middleSquareSequence(o.seed, o.digits, o.sequence.length)).toEqual(o.sequence);
    }
  });

  it('generator: stan, przepis, kontrakt step/next, zła liczba cyfr', () => {
    const g = new MiddleSquare(1234, 4);
    expect(g.nextOutput()).toBe(5227);
    expect(g.nextFloat()).toBeCloseTo(0.3215, 12);
    checkStepContract(g, 20);
    expect(() => new MiddleSquare(1, 3)).toThrow();
    expect(() => middleSquareStep(10000, 4)).toThrow();
  });
});

// ═════════════════════════════ LCG ═════════════════════════════

describe('generator liniowy kongruencyjny', () => {
  it('ciągi stanów klasycznych zestawów zgodne z arytmetyką Pythona (wszystkie tryby mnożenia)', () => {
    const presets = LCG_PRESETS as Record<string, { multiplier: number; increment: number; modulus: number; outputShift?: number }>;
    for (const [name, ref] of Object.entries(F.lcg)) {
      const params = presets[name];
      expect(params.multiplier).toBe(ref.a);
      for (const seq of ref.sequences) {
        const fast = new Lcg(params, seq.seed);
        const slow: number[] = [];
        let x = seq.seed;
        for (let i = 0; i < seq.states.length; i++) {
          x = lcgNextState(x, params);
          slow.push(x);
        }
        const fastStates = seq.states.map(() => {
          fast.nextOutput();
          return fast.getState();
        });
        expect(fastStates, name).toEqual(seq.states);
        expect(slow, name).toEqual(seq.states);
      }
    }
  });

  it('Java: wyjście = stan bez 16 najmłodszych bitów (górne 32 bity z 48)', () => {
    const g = new Lcg(LCG_PRESETS.java, 12345);
    const st = F.lcg.java.sequences[1].states;
    expect(g.nextOutput()).toBe(Math.floor(st[0] / 65536));
    expect(g.next()).toBe(Math.floor(st[1] / 65536));
    expect(g.outputBits).toBe(32);
  });

  it('Hull–Dobell zgadza się z przeglądem zupełnym małych zakresów', () => {
    for (const s of F.small_lcg) {
      const hd = hullDobell(s.a, s.c, s.m);
      expect(hd.fullPeriod, `a=${s.a} c=${s.c} m=${s.m}`).toBe(s.full);
      expect(hd.failed.length === 0).toBe(s.full);
    }
  });

  it('Hull–Dobell mówi słownie, który warunek zawiódł', () => {
    const evenIncrement = hullDobell(5, 2, 16);
    expect(evenIncrement.fullPeriod).toBe(false);
    expect(evenIncrement.failed.join(' ')).toContain('wspólny dzielnik 2');
    const notBy4 = hullDobell(3, 3, 16);
    expect(notBy4.conditions.find((c) => c.id === 'divisible-by-4')?.holds).toBe(false);
    expect(notBy4.failed.join(' ')).toContain('3 − 1 = 2 nie dzieli się przez 4');
    const prime = hullDobell(11, 3, 30);
    expect(prime.failed.join(' ')).toContain('11 − 1 = 10 nie dzieli się przez 3');
    expect(hullDobell(2, 1, 15).failed.join(' ')).toContain('nie dzieli się przez 3, 5');
    expect(hullDobell(5, 3, 16).summary).toContain('Pełny okres');
    expect(hullDobell(7, 0, 31).failed[0]).toContain('przyrost wynosi 0');
    expect(hullDobell(0, 0, 1).fullPeriod).toBe(true);
  });

  it('lcgPeriod: dobieg i pętla od każdego ziarna jak w przeglądzie zupełnym', () => {
    for (const s of F.small_lcg) {
      const params = { multiplier: s.a, increment: s.c, modulus: s.m };
      for (let seed = 0; seed < s.m; seed++) {
        const p = lcgPeriod(params, seed);
        expect(p.tailLength, `a=${s.a} c=${s.c} m=${s.m} ziarno ${seed}`).toBe(s.tails[seed]);
        expect(p.cycleLength).toBe(s.cycles[seed]);
      }
    }
  });

  it('okres z teorii: RANDU 2^29, minstd 2^31 − 2, glibc 2^31, Numerical Recipes 2^32, Java 2^48', () => {
    expect(lcgTheoreticalPeriod(LCG_PRESETS.randu).length).toBe(2n ** 29n);
    expect(lcgTheoreticalPeriod(LCG_PRESETS.minstd).length).toBe(2n ** 31n - 2n);
    expect(lcgTheoreticalPeriod(LCG_PRESETS.glibc).length).toBe(2n ** 31n);
    expect(lcgTheoreticalPeriod(LCG_PRESETS.numericalRecipes).length).toBe(2n ** 32n);
    expect(lcgTheoreticalPeriod(LCG_PRESETS.java).length).toBe(2n ** 48n);
    expect(lcgTheoreticalPeriod({ multiplier: 5, increment: 2, modulus: 16 }).length).toBeNull();
    // okres z teorii = okres zmierzony (zegar 64 i mały LCG bez przyrostu)
    expect(lcgPeriod(LCG_PRESETS.clock64, 5).cycleLength).toBe(64);
    expect(lcgPeriod({ multiplier: 3, increment: 0, modulus: 31 }, 1).cycleLength).toBe(Number(lcgTheoreticalPeriod({ multiplier: 3, increment: 0, modulus: 31 }).length));
  });

  it('słabe niskie bity (lekcja 4.6): najmłodszy bit LCG modulo 2^32 zmienia się na przemian', () => {
    const g = new Lcg(LCG_PRESETS.numericalRecipes, 7);
    const states = Array.from({ length: 64 }, () => {
      g.nextOutput();
      return g.getState();
    });
    const low = bitColumn(states, 0);
    for (let i = 1; i < low.length; i++) expect(low[i]).not.toBe(low[i - 1]);
    // drugi bit ma okres 4
    const second = bitColumn(states, 1);
    for (let i = 4; i < second.length; i++) expect(second[i]).toBe(second[i - 4]);
  });

  it('kontrakt step/next i złe parametry', () => {
    checkStepContract(new Lcg(LCG_PRESETS.minstd, 1), 50);
    checkStepContract(new Lcg(LCG_PRESETS.java, 99), 50);
    expect(() => new Lcg({ multiplier: 3, increment: 1, modulus: 0 }, 1)).toThrow();
    expect(() => new Lcg({ multiplier: 3, increment: 1, modulus: 2 ** 53 }, 1)).toThrow();
    // ziarno 0 bez przyrostu stoi w miejscu
    const stuck = new Lcg(LCG_PRESETS.minstd, 0);
    expect([stuck.nextOutput(), stuck.nextOutput()]).toEqual([0, 0]);
  });
});

// ═════════════════════════════ płaszczyzny ═════════════════════════════

describe('test płaszczyzn', () => {
  /** Wektory z Pythona bez wielokrotności wektorów, które same są na liście (ta sama rodzina płaszczyzn). */
  function primitive(vectors: Array<{ h: number[]; planes: number }>): Array<{ h: number[]; planes: number }> {
    const keys = new Set(vectors.map((v) => v.h.join(',')));
    return vectors.filter((v) => {
      const g = v.h.reduce((acc, x) => gcd(acc, x), 0);
      return !(g > 1 && keys.has(v.h.map((x) => x / g).join(',')));
    });
  }

  it('małe LCG o pełnym okresie: dokładnie te same rodziny płaszczyzn co przegląd zupełny, ta sama liczba płaszczyzn', () => {
    for (const ref of F.planes.filter((p) => p.m <= 4096)) {
      const found = latticeTest(ref.a, ref.m, 3, ref.maxCoef, 100_000);
      const expected = primitive(ref.vectors);
      expect(new Set(found.map((v) => v.h.join(','))), `a=${ref.a}`).toEqual(new Set(expected.map((v) => v.h.join(','))));
      // trójki z całego okresu
      const params = { multiplier: ref.a, increment: ref.c, modulus: ref.m };
      const states: number[] = [];
      let x = 0;
      for (let i = 0; i < ref.m + 2; i++) {
        x = lcgNextState(x, params);
        states.push(x);
      }
      const triples = consecutiveTuples(states, 3);
      for (const e of expected) {
        const cover = planesCovering(triples, e.h, ref.m);
        expect(cover.sameResidue).toBe(true);
        expect(cover.planes, `h=${e.h}`).toBe(e.planes);
      }
      // oszacowanie |h1| + |h2| + |h3| nigdy nie jest mniejsze od prawdziwej liczby płaszczyzn
      for (const v of found) expect(v.planesBound).toBeGreaterThanOrEqual(planesCovering(triples, v.h, ref.m).planes);
    }
  });

  it('RANDU: najlepszy wektor (9, −6, 1), 15 płaszczyzn, relacja 9x − 6y + z ≡ 0 zawsze', () => {
    const best = latticeTest(65539, 2 ** 31, 3, 20)[0];
    expect(best.h).toEqual([9, -6, 1]);
    expect(best.planesBound).toBe(16);
    expect(best.spacing).toBeCloseTo(1 / Math.sqrt(118), 12);
    const g = createGenerator('randu', 1);
    const states = Array.from({ length: 10_002 }, () => (g as Lcg).nextOutput());
    expect(planesCovering(consecutiveTuples(states, 3), [9, -6, 1], 2 ** 31).planes).toBe(F.planes[3].vectors[0].planes);
    expect(F.randu_relation_holds).toBe(true);
    expect(linearRelationFraction(states, [9, -6, 1], 2 ** 31)).toBe(1);
    expect(randuRelation(states[0], states[1], states[2])).toBe(0);
    // ten sam test na PCG: relacja praktycznie nigdy nie zachodzi
    const pcg = new Pcg32(1);
    const p = Array.from({ length: 10_002 }, () => pcg.next() >>> 1);
    expect(linearRelationFraction(p, [9, -6, 1], 2 ** 31)).toBeLessThan(0.001);
  });

  it('pary (dim 2) i zła długość ciągu', () => {
    const lines = latticeTest(5, 256, 2, 30);
    expect(lines.length).toBeGreaterThan(0);
    for (const v of lines) expect(mod(v.h[0] + v.h[1] * 5, 256)).toBe(0);
    expect(Number.isNaN(linearRelationFraction([1], [1, 1, 1], 7))).toBe(true);
  });
});

// ═════════════════════════════ bity ═════════════════════════════

describe('bity i lampki', () => {
  it('toBits / fromBits / bigToBits / formaty', () => {
    expect(toBits(5, 4)).toEqual([0, 1, 0, 1]);
    expect(toBits(0xffffffff, 32).every((b) => b === 1)).toBe(true);
    expect(fromBits([1, 0, 1, 1])).toBe(11);
    for (const x of [0, 1, 0x80000000, 0xdeadbeef]) expect(fromBits(toBits(x, 32))).toBe(x);
    expect(bigToBits(2n ** 63n + 1n, 64)[0]).toBe(1);
    expect(bigToBits(2n ** 63n + 1n, 64)[63]).toBe(1);
    expect(formatHex(255, 16)).toBe('00ff');
    expect(formatHex(2n ** 64n - 1n, 64)).toBe('ffffffffffffffff');
    expect(formatBinary(5, 8)).toBe('00000101');
    expect(() => toBits(1, 33)).toThrow();
  });

  it('przesunięcia, obroty, XOR/AND/OR/NOT na słowie o zadanej szerokości', () => {
    expect(shiftLeftBits(0b1011, 2, 4)).toBe(0b1100);
    expect(shiftRightBits(0b1011, 2, 4)).toBe(0b0010);
    expect(shiftLeftBits(1, 8, 8)).toBe(0);
    expect(rotateLeftBits(0b1001, 1, 4)).toBe(0b0011);
    expect(rotateRightBits(0b1001, 1, 4)).toBe(0b1100);
    expect(rotateLeftBits(0x80000001, 4, 32)).toBe(0x00000018);
    const rng = new Rng(3);
    for (let i = 0; i < 200; i++) {
      const x = rng.next();
      const k = rng.int(0, 40);
      expect(rotateRightBits(rotateLeftBits(x, k, 32), k, 32)).toBe(x);
      const r = k % 32;
      expect(rotateLeftBits(x, k, 32)).toBe(((x << r) | (r === 0 ? 0 : x >>> (32 - r))) >>> 0);
    }
    expect(xorBits(0b1100, 0b1010, 4)).toBe(0b0110);
    expect(andBits(0b1100, 0b1010, 4)).toBe(0b1000);
    expect(orBits(0b1100, 0b1010, 4)).toBe(0b1110);
    expect(notBits(0b1100, 4)).toBe(0b0011);
    expect(notBits(0, 32)).toBe(0xffffffff);
    expect(maskOf(1)).toBe(1);
  });

  it('popCount, Hamming, bitAt, xorShiftTrace, rotl64', () => {
    expect(popCount(0)).toBe(0);
    expect(popCount(0xffffffff)).toBe(32);
    expect(popCount(0b1011)).toBe(3);
    expect(hammingDistance(0b1100, 0b1010)).toBe(2);
    expect(bitAt(0b100, 2)).toBe(1);
    const t = xorShiftTrace(0b10110010, 3, 'left', 8);
    expect(t.shifted).toEqual(toBits(0b10010000, 8));
    expect(t.value).toBe(0b10110010 ^ 0b10010000);
    expect(rotl64(1n, 63)).toBe(2n ** 63n);
    expect(rotl64(2n ** 63n, 1)).toBe(1n);
    expect(rotl64(5n, 0)).toBe(5n);
  });
});

// ═════════════════════════════ xorshift, xoshiro, SplitMix ═════════════════════════════

describe('rodzina xorshift i SplitMix64 — zgodność z kodem wzorcowym', () => {
  it('xorshift32: wektory wzorcowe, podkroki, kontrakt', () => {
    for (const ref of F.xorshift32) {
      const g = new Xorshift32(ref.seed);
      expect(ref.outputs.map(() => g.next())).toEqual(ref.outputs);
    }
    expect(F.xorshift32[0].outputs[0]).toBe(270369); // Marsaglia, ziarno 1
    expect(xorshift32Substeps(1)[2].state).toBe(270369);
    checkStepContract(new Xorshift32(12345), 200);
    expect(() => new Xorshift32(0)).toThrow();
  });

  it('xorshift64: wektory wzorcowe; szybka ścieżka = BigInt', () => {
    for (const ref of F.xorshift64) {
      const g = new Xorshift64(big(ref.seed));
      expect(ref.outputs.map(() => g.nextOutput())).toEqual(ref.outputs.map(big));
    }
    const g = new Xorshift64(123456789n);
    checkStepContract(g, 2000);
    const h = new Xorshift64(987654321n);
    const ref = h.clone();
    for (let i = 0; i < 1000; i++) {
      const out = ref.nextOutput();
      expect(h.nextFloat()).toBe(float53FromBig(out));
    }
    expect(() => new Xorshift64(0)).toThrow();
  });

  it('SplitMix64: wektory wzorcowe, stan końcowy, szybka ścieżka', () => {
    for (const ref of F.splitmix64) {
      const g = new SplitMix64(big(ref.seed));
      expect(ref.outputs.map(() => g.nextOutput())).toEqual(ref.outputs.map(big));
      expect(g.getState()).toBe(big(ref.final_state));
    }
    let s = 0n;
    const g = new SplitMix64(0);
    for (let i = 0; i < 2000; i++) {
      const r = splitmix64Step(s);
      s = r.state;
      expect(g.next()).toBe(Number(r.output >> 32n));
    }
  });

  it('xoshiro256**: sianie z SplitMix64, wektory wzorcowe, stan podany wprost, kontrakt', () => {
    for (const ref of F.xoshiro256ss) {
      const state = ref.state.map(big) as [bigint, bigint, bigint, bigint];
      if (ref.seed !== null) expect(seedXoshiro256(ref.seed)).toEqual(state);
      const g = new Xoshiro256StarStar(state);
      expect(ref.outputs.map(() => g.nextOutput())).toEqual(ref.outputs.map(big));
    }
    checkStepContract(new Xoshiro256StarStar(7), 3000);
    const a = new Xoshiro256StarStar(11);
    const b = a.clone();
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(Number(b.nextOutput() >> 32n));
    expect(() => new Xoshiro256StarStar([0n, 0n, 0n, 0n])).toThrow();
  });

  it('xoroshiro128+: sianie, wektory wzorcowe, kontrakt', () => {
    for (const ref of F.xoroshiro128p) {
      const state = ref.state.map(big) as [bigint, bigint];
      if (ref.seed !== null) expect(seedXoroshiro128(ref.seed)).toEqual(state);
      const g = new Xoroshiro128Plus(state);
      expect(ref.outputs.map(() => g.nextOutput())).toEqual(ref.outputs.map(big));
    }
    checkStepContract(new Xoroshiro128Plus(5), 3000);
    expect(() => new Xoroshiro128Plus([0n, 0n])).toThrow();
  });
});

// ═════════════════════════════ Mersenne Twister ═════════════════════════════

describe('Mersenne Twister — zgodność z numpy.random.RandomState', () => {
  it('stan po sianiu, pierwsze wyniki, wyniki po dwóch przekręceniach, random_sample', () => {
    for (const ref of F.mt19937) {
      const g = new MersenneTwister(ref.seed);
      const st = g.getState();
      expect(Array.from(st.key.slice(0, 5))).toEqual(ref.key_head);
      expect(st.key[623]).toBe(ref.key_tail);
      expect(st.pos).toBe(624);
      const outs = Array.from({ length: 1300 }, () => g.next());
      expect(outs.slice(0, 20)).toEqual(ref.first);
      expect(outs[999]).toBe(ref.at_1000);
      expect(outs[1299]).toBe(ref.at_1299);
      const h = new MersenneTwister(ref.seed);
      for (const v of ref.random_sample) expect(h.randomSample()).toBe(v);
    }
    expect(F.mt19937[0].first[0]).toBe(3499211612); // mt19937ar, ziarno 5489
  });

  it('sianie tablicą (init_by_array) jak RandomState([0x123, 0x234, 0x345, 0x456])', () => {
    const g = new MersenneTwister(F.mt19937_array.key);
    expect(F.mt19937_array.first.map(() => g.next())).toEqual(F.mt19937_array.first);
    expect(F.mt19937_array.first[0]).toBe(1067595299); // mt19937ar.out
    expect(() => new MersenneTwister([])).toThrow();
  });

  it('wygładzanie się odwraca, a z 624 wyników da się przewidzieć przyszłość', () => {
    const rng = new Rng(8);
    for (let i = 0; i < 2000; i++) {
      const y = rng.next();
      expect(mtUntemper(mtTemper(y))).toBe(y);
    }
    const victim = new MersenneTwister(20261111);
    for (let i = 0; i < 100; i++) victim.next(); // nie od początku bloku
    const seen = Array.from({ length: 624 }, () => victim.next());
    const copy = new MersenneTwister(0);
    copy.setState(mtRecoverState(seen));
    for (let i = 0; i < 1000; i++) expect(copy.next()).toBe(victim.next());
  });

  it('kontrakt step/next (także przez przekręcenie)', () => {
    const g = new MersenneTwister(1);
    for (let i = 0; i < 620; i++) g.next();
    checkStepContract(g, 10);
  });
});

// ═════════════════════════════ PCG ═════════════════════════════

describe('PCG32 w rozbiciu na etapy', () => {
  it('etap wyjścia XSH-RR i krok LCG zgodne z pcg_basic.c', () => {
    const inc = big(F.pcg_increment);
    for (const ref of F.pcg_output) {
      const s = big(ref.state);
      const t = pcgOutputTrace(s);
      expect(t.output).toBe(ref.output);
      expect(t.rotation).toBe(Number(s >> 59n));
      expect(t.xored).toBe((s >> 18n) ^ s);
      expect(pcgStateStep(s, inc)).toBe(big(ref.next_state));
    }
  });

  it('Pcg32 daje ten sam ciąg co Rng; stan BigInt i kontrakt step/next', () => {
    for (const [seed, stream] of [
      [42, 54],
      [0, 0],
      [2 ** 40 + 5, 7],
    ]) {
      const p = new Pcg32(seed, stream);
      const r = new Rng(seed, stream);
      for (let i = 0; i < 500; i++) expect(p.next()).toBe(r.next());
    }
    checkStepContract(new Pcg32(42, 54), 500);
    const p = new Pcg32(42, 54);
    // pierwsze wyjście pcg32-demo (ziarno 42, strumień 54)
    expect(p.step(p.getState()).output).toBe(0xa15c02b7);
    const q = new Pcg32(1);
    q.setState(p.getState());
    expect(q.next()).toBe(p.next());
  });
});

// ═════════════════════════════ skróty ═════════════════════════════

describe('skróty i generator licznikowy', () => {
  it('fmix32, hashPair32, hashString32, hashBucket zgodne z wzorcem', () => {
    for (const r of F.fmix32) expect(fmix32(r.x)).toBe(r.value);
    for (const r of F.hash_pair32) expect(hashPair32(r.key, r.counter)).toBe(r.value);
    for (const r of F.hash_string32) expect(hashString32(r.text)).toBe(r.value);
    for (const r of F.hash_bucket) expect(hashBucket(r.id, 100, r.salt)).toBe(r.bucket);
    expect(hashBucket('user-42', 100)).toBe(hashPair32(hashString32('user-42'), 0) % 100);
    expect(() => hashBucket(1, 0)).toThrow();
  });

  it('próba przez skrót: ok. 5%, zagnieżdżona przy tej samej soli, niezależna przy innej', () => {
    let in5 = 0;
    let in10 = 0;
    let nestedViolations = 0;
    let both = 0;
    const n = 100_000;
    for (let id = 0; id < n; id++) {
      const a = inHashSample(id, 5);
      const b = inHashSample(id, 10);
      if (a) in5++;
      if (b) in10++;
      if (a && !b) nestedViolations++;
      if (a && inHashSample(id, 5, 1)) both++;
    }
    expect(Math.abs(in5 / n - 0.05)).toBeLessThan(0.004);
    expect(Math.abs(in10 / n - 0.1)).toBeLessThan(0.005);
    expect(nestedViolations).toBe(0);
    // inna sól: część wspólna ≈ 5% × 5% = 0,25%
    expect(Math.abs(both / n - 0.0025)).toBeLessThan(0.001);
    expect(inHashSample(7, 0)).toBe(false);
    expect(inHashSample(7, 100)).toBe(true);
  });

  it('CounterGenerator: wynik n = skrót(klucz, n), skok do dowolnego numeru', () => {
    const g = new CounterGenerator(99);
    const seq = Array.from({ length: 10 }, () => g.next());
    expect(seq).toEqual(Array.from({ length: 10 }, (_, i) => hashPair32(99, i)));
    expect(g.at(1_000_000_000)).toBe(hashPair32(99, 1_000_000_000));
    checkStepContract(g, 20);
  });
});

// ═════════════════════════════ lawina ═════════════════════════════

describe('lawina', () => {
  it('fmix32 ma dobrą lawinę, tożsamość — żadną', () => {
    const good = avalancheMatrix(fmix32, { samples: 3000, src: new Rng(1) });
    expect(Math.abs(good.overallMeanFlipped - 16)).toBeLessThan(0.3);
    expect(good.worstBias).toBeLessThan(0.07);
    const bad = avalancheMatrix((x) => x, { samples: 100, src: new Rng(1) });
    expect(bad.worstBias).toBe(0.5);
    expect(bad.overallMeanFlipped).toBe(1);
    // jeden krok xorshift32 miesza słabo
    const xs = new Xorshift32(1);
    const weak = avalancheMatrix((x) => xs.step(x || 1).output, { samples: 500, src: new Rng(2) });
    expect(weak.overallMeanFlipped).toBeLessThan(6);
  });

  it('diffusionTrace: zmiana jednego bitu w xorshift32 rozlewa się w kilku krokach', () => {
    const g = new Xorshift32(1);
    const trace = diffusionTrace((x) => g.step(x).output, 0x12345678, 0, 12);
    expect(trace[0].differentBits).toBe(1);
    expect(trace[1].differentBits).toBeGreaterThan(1);
    const late = trace.slice(6).map((t) => t.differentBits);
    expect(late.reduce((s, v) => s + v, 0) / late.length).toBeGreaterThan(10);
  });
});

// ═════════════════════════════ z bitów na liczby ═════════════════════════════

describe('z bitów na liczby', () => {
  it('ułamki z 32 i 53 bitów nigdy nie dają 1', () => {
    expect(float32From(0)).toBe(0);
    expect(float32From(0xffffffff)).toBeLessThan(1);
    expect(float53From(0xffffffff, 0xffffffff)).toBe(1 - 2 ** -53);
    expect(float53FromBig(2n ** 64n - 1n)).toBe(1 - 2 ** -53);
    expect(float53From(0, 0)).toBe(0);
  });

  it('obciążenie modulo: tabela szans jak w przeglądzie zupełnym', () => {
    for (const ref of F.modulo_bias) {
      const t = moduloBiasTable(ref.sourceSize, ref.n);
      expect(t.rows.map((r) => r.sources)).toEqual(ref.sources);
      const total = t.rows.reduce((s, r) => s + r.probability, 0);
      expect(total).toBeCloseTo(1, 12);
    }
    const lesson = moduloBiasTable(8, 3);
    expect(lesson.maxRatio).toBe(1.5);
    expect(lesson.words).toContain('8 = 3 × 2 + 2');
    expect(moduloBiasTable(10, 10).maxRatio).toBe(1);
    expect(moduloBiasTable(7, 10).maxRatio).toBe(Infinity);
    expect(intByModulo(17, 5)).toBe(2);
  });

  it('randomBelow to dokładnie Rng.int; randomInt w zakresie; brak obciążenia', () => {
    const a = new Rng(42, 54);
    const b = new Rng(42, 54);
    for (let i = 0; i < 2000; i++) {
      const n = 1 + (i % 1000);
      expect(randomBelow(a, n)).toBe(b.int(0, n - 1));
    }
    const rng = new Rng(5);
    for (let i = 0; i < 1000; i++) {
      const v = randomInt(rng, -3, 3);
      expect(v >= -3 && v <= 3).toBe(true);
    }
    expect(randomBelow(rng, 1)).toBe(0);
    expect(() => randomBelow(rng, 0)).toThrow();
  });

  it('metoda odrzucania krok po kroku (8 możliwości, zakres 0–2)', () => {
    const draws = [7, 6, 2];
    let i = 0;
    const t = rejectionIntTrace(() => draws[i++], 8, 3);
    expect(t.limit).toBe(6);
    expect(t.draws).toEqual([
      { raw: 7, accepted: false },
      { raw: 6, accepted: false },
      { raw: 2, accepted: true },
    ]);
    expect(t.value).toBe(2);
    expect(() => rejectionIntTrace(() => 7, 8, 3, 5)).toThrow();
  });
});

// ═════════════════════════════ tasowanie ═════════════════════════════

describe('tasowanie', () => {
  it('Fisher–Yates ze śladem = Rng.shuffle; replaySwaps odtwarza kroki', () => {
    const items = Array.from({ length: 52 }, (_, i) => i);
    const t = fisherYatesTrace(items, new Rng(42, 54));
    expect(t.result).toEqual(new Rng(42, 54).shuffle(items.slice()));
    expect(t.swaps.length).toBe(51);
    expect(t.swaps[0].i).toBe(51);
    expect(replaySwaps(items, t.swaps)).toEqual(t.result);
    expect(replaySwaps(items, t.swaps, 0)).toEqual(items);
    expect(fisherYatesTrace([], new Rng(1)).result).toEqual([]);
    expect(fisherYatesTrace(['a'], new Rng(1)).result).toEqual(['a']);
  });

  it('tasowanie naiwne: dokładne szanse zgodne z przeglądem zupełnym', () => {
    for (const ref of F.naive_shuffle) {
      const m = naiveShuffleExactMatrix(ref.n);
      for (let e = 0; e < ref.n; e++) {
        for (let p = 0; p < ref.n; p++) expect(m[e * ref.n + p]).toBeCloseTo(ref.matrix_counts[e][p] / ref.total, 14);
      }
    }
    // n = 3: 27 ścieżek, 6 ułożeń — liczności 4, 4, 4, 5, 5, 5
    expect(F.naive_shuffle[0].permutation_counts).toEqual([4, 4, 4, 5, 5, 5]);
    expect(() => naiveShuffleExactMatrix(8)).toThrow();
  });

  it('macierz częstości: Fisher–Yates równy, naiwne zgodne z dokładnymi szansami, losowe porównanie obciążone', () => {
    const n = 4;
    const trials = 60_000;
    const fy = positionFrequencies((items, src) => fisherYatesTrace(items, src).result, n, trials, new Rng(10));
    for (const c of fy.counts) expect(Math.abs(c - trials / n)).toBeLessThan(600); // odchylenie ≈ 106
    const naive = positionFrequencies((items, src) => naiveShuffle(items, src).result, n, trials, new Rng(11));
    const exact = naiveShuffleExactMatrix(n);
    for (let k = 0; k < n * n; k++) expect(Math.abs(naive.counts[k] / trials - exact[k])).toBeLessThan(0.01);
    const cmp = positionFrequencies((items, src) => randomComparatorSort(items, src), 5, 20_000, new Rng(12));
    const chi = chiSquareCounts(Array.from(cmp.counts));
    expect(chi.pValue).toBeLessThan(1e-6);
    // sortowanie po losowym kluczu 32-bitowym — bez obciążenia
    const key = positionFrequencies((items, src) => sortByRandomKey(items, src).result, n, trials, new Rng(13));
    for (const c of key.counts) expect(Math.abs(c - trials / n)).toBeLessThan(600);
    // z kluczami 0/1 remisy zostawiają element 0 częściej na początku
    const ties = positionFrequencies((items, src) => sortByRandomKey(items, src, 2).result, n, 20_000, new Rng(14));
    expect(ties.counts[0] / 20_000).toBeGreaterThan(0.35);
  });

  it('randomComparatorSort zachowuje elementy', () => {
    const out = randomComparatorSort([5, 1, 4, 2, 3], new Rng(1));
    expect(out.slice().sort()).toEqual([1, 2, 3, 4, 5]);
    expect(randomComparatorSort([], new Rng(1))).toEqual([]);
  });
});

// ═════════════════════════════ losowanie bez zwracania ═════════════════════════════

describe('losowanie bez zwracania i zbiornik', () => {
  /** Wersja wzorcowa: pełna tablica, przerwany Fisher–Yates od przodu. */
  function denseReference(n: number, k: number, src: Uint32Source): number[] {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = 0; i < k; i++) {
      const j = i + randomBelow(src, n - i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, k);
  }

  it('sampleIndices: ścieżka „wirtualnej tablicy" daje to samo co pełna tablica', () => {
    for (const [n, k] of [
      [1000, 10],
      [100_000, 50],
      [100, 10],
      [10, 10],
      [5, 0],
    ]) {
      expect(sampleIndices(n, k, new Rng(n + k))).toEqual(denseReference(n, k, new Rng(n + k)));
    }
    const s = sampleIndices(1_000_000, 100, new Rng(2));
    expect(new Set(s).size).toBe(100);
    expect(s.every((v) => v >= 0 && v < 1_000_000)).toBe(true);
    expect(() => sampleIndices(5, 6, new Rng(1))).toThrow();
    expect(sampleWithoutReplacement(['a', 'b', 'c'], 3, new Rng(1)).sort()).toEqual(['a', 'b', 'c']);
  });

  it('każdy element ma szansę k/n trafienia do próby', () => {
    const n = 20;
    const k = 5;
    const counts = new Array(n).fill(0);
    const rng = new Rng(77);
    const trials = 40_000;
    for (let t = 0; t < trials; t++) for (const i of sampleIndices(n, k, rng)) counts[i]++;
    for (const c of counts) expect(Math.abs(c / trials - k / n)).toBeLessThan(0.01);
  });

  it('próbkowanie zbiornikowe: ślad decyzji i równe szanse k/n', () => {
    const r = reservoirSample('abcdefgh', 3, new Rng(5), true);
    expect(r.seen).toBe(8);
    expect(r.sample.length).toBe(3);
    expect(r.decisions[0]).toEqual({ index: 0, item: 'a', chance: 1, draw: -1, slot: 0 });
    expect(r.decisions[5].chance).toBe(3 / 6);
    for (const d of r.decisions.slice(3)) expect(d.slot).toBe(d.draw < 3 ? d.draw : -1);
    const n = 30;
    const counts = new Array(n).fill(0);
    const rng = new Rng(6);
    const trials = 30_000;
    const stream = Array.from({ length: n }, (_, i) => i);
    for (let t = 0; t < trials; t++) for (const v of reservoirSample(stream, 4, rng).sample) counts[v]++;
    for (const c of counts) expect(Math.abs(c / trials - 4 / n)).toBeLessThan(0.012);
    expect(reservoirSample([1, 2], 5, rng).sample).toEqual([1, 2]);
    expect(reservoirInclusionChance(10, 1000)).toBe(0.01);
    expect(reservoirInclusionChance(10, 5)).toBe(1);
    expect(reservoirInclusionChance(10, 0)).toBe(0);
  });
});

// ═════════════════════════════ rozkłady z jednostajnego ═════════════════════════════

describe('z jednostajnego na dowolny rozkład', () => {
  it('odwracanie dystrybuanty wykładniczej = scipy.stats.expon.ppf', () => {
    for (const r of F.exponential) close(exponentialFromUniform(r.u, r.rate), r.value, 1e-13, 1e-300);
    expect(inverseTransform(0.3, (p) => 2 * p)).toBe(0.6);
    const rng = new Rng(9);
    const xs = Array.from({ length: 100_000 }, () => exponentialFromUniform(rng.float(), 2));
    expect(Math.abs(xs.reduce((s, v) => s + v, 0) / xs.length - 0.5)).toBeLessThan(0.01);
  });

  it('Box–Muller zgodny ze wzorem; normalPair = Rng.normal; średnia 0 i odchylenie 1', () => {
    for (const r of F.box_muller) {
      const [z0, z1] = boxMuller(r.u1, r.u2);
      close(z0, r.z0, 1e-13, 1e-15);
      close(z1, r.z1, 1e-13, 1e-15);
    }
    const a = new Rng(31);
    const b = new Rng(31);
    expect(normalPair(a)[0]).toBe(b.normal());
    const rng = new Rng(32);
    let s = 0;
    let s2 = 0;
    const n = 100_000;
    for (let i = 0; i < n / 2; i++) {
      const [x, y] = normalPair(rng);
      s += x + y;
      s2 += x * x + y * y;
    }
    expect(Math.abs(s / n)).toBeLessThan(0.02);
    expect(Math.abs(Math.sqrt(s2 / n) - 1)).toBeLessThan(0.02);
  });

  it('odwracanie dystrybuanty dyskretnej', () => {
    const r = discreteInverseTransform(0.55, [1, 2, 1]);
    expect(r.cumulative).toEqual([0.25, 0.75, 1]);
    expect(r.index).toBe(1);
    expect(discreteInverseTransform(0, [1, 2, 1]).index).toBe(0);
    expect(discreteInverseTransform(0.9999999, [1, 2, 1]).index).toBe(2);
  });

  it('metoda odrzucania: ślad punktów, odsetek przyjętych ≈ pole pod krzywą / pole prostokąta', () => {
    // gęstość trójkątna na [0, 1]: 2x; pole 1, prostokąt 1 × 2 → przyjmujemy ok. połowę; średnia 2/3
    const res = rejectionSampling({ density: (x) => 2 * x, xMin: 0, xMax: 1, ceiling: 2, count: 20_000, src: new Rng(3) });
    expect(res.samples.length).toBe(20_000);
    expect(Math.abs(res.acceptanceRate - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(res.samples.reduce((s, v) => s + v, 0) / res.samples.length - 2 / 3)).toBeLessThan(0.01);
    for (const p of res.points.slice(0, 200)) expect(p.accepted).toBe(p.y < 2 * p.x);
    expect(() => rejectionSampling({ density: () => 3, xMin: 0, xMax: 1, ceiling: 2, count: 1, src: new Rng(1) })).toThrow();
    expect(() => rejectionSampling({ density: () => 0, xMin: 0, xMax: 1, ceiling: 1, count: 1, src: new Rng(1), maxTries: 50 })).toThrow();
  });

  it('metoda aliasów: tabela odtwarza szanse dokładnie, losowanie daje właściwe częstości', () => {
    const weights = [0.1, 0.4, 0.05, 0.25, 0.2];
    const table = buildAliasTable(weights);
    const p = aliasProbabilities(table);
    weights.forEach((w, i) => expect(p[i]).toBeCloseTo(w, 14));
    expect(table.steps.length).toBeGreaterThan(0);
    const counts = new Array(5).fill(0);
    const rng = new Rng(4);
    const n = 100_000;
    for (let i = 0; i < n; i++) counts[aliasDraw(table, rng)]++;
    weights.forEach((w, i) => expect(Math.abs(counts[i] / n - w)).toBeLessThan(0.006));
    // aliasPick: kolumna z u1, decyzja z u2
    const col = 1;
    expect(aliasPick(table, (col + 0.5) / 5, 0)).toBe(col);
    // przypadki brzegowe: jedna waga, zerowe wagi, złe wagi
    expect(aliasProbabilities(buildAliasTable([3]))[0]).toBe(1);
    const z = aliasProbabilities(buildAliasTable([0, 1, 0, 1]));
    expect(Array.from(z)).toEqual([0, 0.5, 0, 0.5]);
    expect(() => buildAliasTable([])).toThrow();
    expect(() => buildAliasTable([0, 0])).toThrow();
    expect(() => buildAliasTable([1, -1])).toThrow();
  });
});

// ═════════════════════════════ punkty ═════════════════════════════

describe('losowe punkty i kierunki: poprawne kontra błędne', () => {
  const n = 40_000;
  const frac = (count: number): number => count / n;

  it('koło: poprawnie 25% punktów w połowie promienia, błędnie 50%', () => {
    const rng = new Rng(1);
    let good = 0;
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const [x, y] = pointInDisk(rng);
      expect(x * x + y * y).toBeLessThanOrEqual(1);
      if (Math.hypot(x, y) < 0.5) good++;
      const [u, v] = pointInDiskNaive(rng);
      if (Math.hypot(u, v) < 0.5) bad++;
    }
    expect(Math.abs(frac(good) - 0.25)).toBeLessThan(0.01);
    expect(Math.abs(frac(bad) - 0.5)).toBeLessThan(0.01);
  });

  it('sfera: poprawnie 10% punktów przy biegunach (|z| > 0,9), losowe kąty ok. 29%, rzut sześcianu nierówny', () => {
    const rng = new Rng(2);
    let good = 0;
    let bad = 0;
    let corners = 0;
    let goodCorners = 0;
    const c = 1 / Math.sqrt(3);
    for (let i = 0; i < n; i++) {
      const p = pointOnSphere(rng);
      expect(Math.abs(Math.hypot(...p) - 1)).toBeLessThan(1e-12);
      if (Math.abs(p[2]) > 0.9) good++;
      if (Math.abs(p[0]) * c + Math.abs(p[1]) * c + Math.abs(p[2]) * c > 0.95) goodCorners++;
      const q = pointOnSphereNaiveAngles(rng);
      if (Math.abs(q[2]) > 0.9) bad++;
      const r = pointOnSphereNormalizedCube(rng);
      expect(Math.abs(Math.hypot(...r) - 1)).toBeLessThan(1e-12);
      if (Math.abs(r[0]) * c + Math.abs(r[1]) * c + Math.abs(r[2]) * c > 0.95) corners++;
    }
    expect(Math.abs(frac(good) - 0.1)).toBeLessThan(0.008);
    // kąt od bieguna równomiernie z [0, π]: |z| > 0,9 gdy kąt < arccos(0,9) albo > π − arccos(0,9)
    expect(Math.abs(frac(bad) - (2 * Math.acos(0.9)) / Math.PI)).toBeLessThan(0.01);
    expect(frac(corners)).toBeGreaterThan(frac(goodCorners) * 1.3);
    const d = randomDirection3d(rng);
    expect(Math.abs(Math.hypot(...d) - 1)).toBeLessThan(1e-12);
    const d2 = randomDirection2d(rng);
    expect(Math.abs(Math.hypot(...d2) - 1)).toBeLessThan(1e-12);
  });

  it('kula: poprawnie 12,5% punktów w połowie promienia, błędnie 50%', () => {
    const rng = new Rng(3);
    let good = 0;
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const p = pointInBall(rng, 2);
      expect(Math.hypot(...p)).toBeLessThanOrEqual(2);
      if (Math.hypot(...p) < 1) good++;
      if (Math.hypot(...pointInBallNaive(rng, 2)) < 1) bad++;
    }
    expect(Math.abs(frac(good) - 0.125)).toBeLessThan(0.008);
    expect(Math.abs(frac(bad) - 0.5)).toBeLessThan(0.01);
  });

  it('trójkąt: poprawnie 25% punktów w trójkącie środkowym, wagi przez sumę — wyraźnie więcej', () => {
    const rng = new Rng(4);
    const A = [0, 0];
    const B = [4, 0];
    const C = [0, 2];
    // trójkąt środkowy: wierzchołki w środkach boków; punkt w nim ⇔ każda współrzędna barycentryczna < 1/2
    const inMiddle = (p: number[]): boolean => {
      const v = p[0] / 4;
      const w = p[1] / 2;
      const u = 1 - v - w;
      return u < 0.5 && v < 0.5 && w < 0.5;
    };
    let good = 0;
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const p = pointInTriangle(A, B, C, rng);
      expect(p[0] >= 0 && p[1] >= 0 && p[0] / 4 + p[1] / 2 <= 1 + 1e-12).toBe(true);
      if (inMiddle(p)) good++;
      if (inMiddle(pointInTriangleNaive(A, B, C, rng))) bad++;
    }
    expect(Math.abs(frac(good) - 0.25)).toBeLessThan(0.01);
    expect(frac(bad)).toBeGreaterThan(0.4);
    // działa też w 3D
    expect(pointInTriangle([0, 0, 0], [1, 0, 0], [0, 1, 1], rng).length).toBe(3);
  });

  it('pointInBox', () => {
    const p = pointInBox([1, 2, 3], [2, 4, 6], new Rng(1));
    expect(p[0] >= 1 && p[0] < 2 && p[1] >= 2 && p[1] < 4 && p[2] >= 3 && p[2] < 6).toBe(true);
  });
});

// ═════════════════════════════ testy losowości ═════════════════════════════

describe('testy losowości (lekcja 4.19)', () => {
  it('chi-kwadrat: statystyka i wartość p jak scipy.stats.chisquare', () => {
    const ref = F.chi_square;
    const res = chiSquareUniformity(ref.data, ref.bins);
    expect(res.observed).toEqual(ref.counts);
    close(res.statistic, ref.statistic, 1e-12);
    close(res.pValue, ref.pvalue, 1e-9);
    const fixed = chiSquareCounts(ref.fixed.observed, ref.fixed.weights);
    close(fixed.statistic, ref.fixed.statistic, 1e-12);
    close(fixed.pValue, ref.fixed.pvalue, 1e-9);
    expect(() => chiSquareCounts([5])).toThrow();
  });

  it('pomocnicze wartości p: chi-kwadrat i Poisson jak scipy (DO ZASTĄPIENIA przez dist.ts)', () => {
    for (const r of F.chi2_sf) close(chiSquareSurvival(r.x, r.df), r.value, 1e-9, 1e-300);
    for (const r of F.poisson_sf) close(poissonAtLeast(r.k, r.lambda), r.at_least, 1e-9, 1e-300);
    expect(chiSquareSurvival(0, 3)).toBe(1);
    expect(chiSquareSurvival(-1, 3)).toBe(1);
  });

  it('test serii zgodny ze wzorem (próg 0,5, mediana, błądzenie losowe, naprzemienność)', () => {
    for (const ref of F.runs) {
      const res = runsTest(ref.data, ref.cutoff as number | 'median');
      expect(res.above).toBe(ref.above);
      expect(res.below).toBe(ref.below);
      expect(res.runs).toBe(ref.runs);
      close(res.expectedRuns, ref.expected, 1e-12);
      close(res.z, ref.z, 1e-10, 1e-12);
      close(res.pValue, ref.pvalue, 1e-8, 1e-300);
    }
    expect(F.runs[2].pvalue).toBeLessThan(1e-6); // błądzenie losowe: serie za długie
    expect(F.runs[3].pvalue).toBeLessThan(1e-6); // naprzemienność: serii za dużo
    expect(Number.isNaN(runsTest([], 0.5).z)).toBe(true);
    expect(runsTest([1, 2, 3, 4, 5], 'mean').cutoff).toBe(3);
  });

  it('test odstępów zgodny z implementacją w Pythonie + scipy.chisquare', () => {
    for (const ref of F.gap) {
      const res = gapTest(F.chi_square.data, ref.lower, ref.upper, ref.maxGap);
      expect(res.observed).toEqual(ref.counts);
      close(res.statistic, ref.statistic, 1e-12);
      close(res.pValue, ref.pvalue, 1e-9);
    }
    expect(() => gapTest([0.1], 0.5, 0.5)).toThrow();
  });

  it('korelacja kolejnych wyników = numpy.corrcoef', () => {
    for (const s of F.serial_correlation) {
      for (const l of s.lags) close(serialCorrelation(s.data, l.lag).r, l.r, 1e-12, 1e-15);
    }
    expect(serialCorrelation(F.serial_correlation[1].data, 1).pValue).toBeLessThan(1e-6); // proces z pamięcią
    expect(Number.isNaN(serialCorrelation([1, 2], 1).r)).toBe(true);
  });

  it('odstępy urodzinowe: liczba powtórzeń jak w Pythonie; dobry generator przechodzi, licznik nie', () => {
    expect(countRepeatedSpacings(F.birthday.days)).toBe(F.birthday.repeats);
    expect(countRepeatedSpacings([5, 1, 3])).toBe(1); // urodziny 1, 3, 5 → odstępy 1, 2, 2 → jeden powtórzony
    expect(countRepeatedSpacings([4, 2, 6, 8])).toBe(3); // odstępy 2, 2, 2, 2
    const good = birthdaySpacingsTest(new Pcg32(1), { years: 30 });
    expect(good.lambdaPerYear).toBe(2);
    expect(good.pValue).toBeGreaterThan(1e-4);
    let i = 0;
    const counter: Uint32Source = { next: () => (i += 8_388_617) >>> 0 };
    expect(birthdaySpacingsTest(counter, { years: 5 }).pValue).toBeLessThan(1e-6);
  });

  it('test seryjny: RANDU oblewa trójki w sześcianie, PCG nie', () => {
    const randu = generateFloats(createGenerator('randu', 1), 300_000);
    const pcg = generateFloats(new Pcg32(1), 300_000);
    expect(serialTest(randu, 3, 32).pValue).toBeLessThan(1e-12);
    expect(serialTest(pcg, 3, 32).pValue).toBeGreaterThan(1e-4);
    // pary RANDU są w porządku — wada widać dopiero w trójkach
    expect(serialTest(randu, 2, 32).pValue).toBeGreaterThan(1e-4);
  });

  it('bateria: PCG, xoshiro i MT przechodzą; RANDU i środek kwadratu oblewają', () => {
    for (const id of ['pcg32', 'xoshiro256**', 'mt19937'] as GeneratorId[]) {
      const res = randomnessBattery(createGenerator(id, 2026), { count: 120_000 });
      expect(res.length).toBe(6);
      expect(res.filter((r) => r.verdict === 'oblany'), id).toEqual([]);
    }
    const randu = randomnessBattery(createGenerator('randu', 1), { count: 300_000 });
    expect(randu.some((r) => r.verdict === 'oblany')).toBe(true);
    const ms = randomnessBattery(createGenerator('middle-square', 1234), { count: 20_000 });
    expect(ms.some((r) => r.verdict === 'oblany')).toBe(true);
  });

  it('consecutiveTuples', () => {
    expect(consecutiveTuples([1, 2, 3, 4], 3)).toEqual([
      [1, 2, 3],
      [2, 3, 4],
    ]);
    expect(consecutiveTuples([1, 2, 3], 2)).toEqual([
      [1, 2],
      [2, 3],
    ]);
    expect(consecutiveTuples([1], 2)).toEqual([]);
  });
});

// ═════════════════════════════ katalog i kontrakt ═════════════════════════════

describe('katalog generatorów (laboratorium)', () => {
  it('każdy generator z katalogu: ziarno → powtarzalny ciąg, kontrakt step/next, klon, ułamki z [0, 1)', () => {
    for (const entry of GENERATOR_CATALOG) {
      const a = createGenerator(entry.id, 12345);
      const b = createGenerator(entry.id, 12345);
      expect(a.id).toBe(entry.id);
      expect(a.recipe.length).toBeGreaterThan(10);
      expect(a.period.words.length).toBeGreaterThan(3);
      const seqA = generateUint32(a, 50);
      expect(Array.from(generateUint32(b, 50))).toEqual(Array.from(seqA));
      for (const v of seqA) expect(Number.isInteger(v) && v >= 0 && v < 2 ** 32).toBe(true);
      checkStepContract(a, 30);
      const c = a.clone();
      expect(Array.from(generateUint32(c, 20))).toEqual(Array.from(generateUint32(a, 20)));
      for (const f of generateFloats(a, 200)) expect(f >= 0 && f < 1).toBe(true);
      expect(a.stateWords().length).toBeGreaterThan(0);
    }
  });

  it('nietypowe ziarna nie psują generatorów (0, parzyste dla RANDU)', () => {
    for (const entry of GENERATOR_CATALOG) {
      const g = createGenerator(entry.id, 0);
      const vals = Array.from(generateUint32(g, 10));
      if (entry.id !== 'middle-square') expect(new Set(vals).size).toBeGreaterThan(1);
    }
    expect((createGenerator('randu', 2) as Lcg).getState() % 2).toBe(1);
  });
});

// ═════════════════════════════ wydajność ═════════════════════════════

describe('wydajność', () => {
  it('milion liczb z każdego szybkiego generatora i zapis czasów', () => {
    const times: Record<string, number> = {};
    for (const id of ['pcg32', 'xorshift32', 'xorshift64', 'xoshiro256**', 'xoroshiro128+', 'splitmix64', 'mt19937', 'randu', 'minstd', 'java', 'counter-hash'] as GeneratorId[]) {
      const g = createGenerator(id, 1);
      const t0 = performance.now();
      let acc = 0;
      for (let i = 0; i < 1_000_000; i++) acc ^= g.next();
      times[id] = Math.round(performance.now() - t0);
      expect(acc).toBeTypeOf('number');
    }
    const rng = new Rng(1);
    let t0 = performance.now();
    for (let i = 0; i < 1_000_000; i++) randomBelow(rng, 1000);
    times['randomBelow ×1e6'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 0; i < 20_000; i++) fisherYatesTrace(deck, rng);
    times['fisherYatesTrace 52 ×2e4'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    for (let i = 0; i < 10_000; i++) sampleIndices(1_000_000, 100, rng);
    times['sampleIndices 100 z 1e6 ×1e4'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    for (let i = 0; i < 1_000_000; i++) pointOnSphere(rng);
    times['pointOnSphere ×1e6'] = Math.round(performance.now() - t0);
    t0 = performance.now();
    const pcg = new Pcg32(3);
    randomnessBattery(pcg, { count: 200_000 });
    times['bateria 2e5'] = Math.round(performance.now() - t0);
    console.info('czasy [ms]:', JSON.stringify(times));
    expect(times.pcg32).toBeLessThan(400);
    expect(times['xoshiro256**']).toBeLessThan(800);
    expect(times.mt19937).toBeLessThan(500);
  });
});
