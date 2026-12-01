import { describe, expect, it } from 'vitest';
import { Rng, streamSeed } from '../../src/stats/rng';

/** Wzorzec na BigInt: dosłowny zapis algorytmu pcg32 (pcg_basic.c) — wolny, ale oczywisty. */
function referencePcg32(seed: bigint, seq: bigint): () => number {
  const MASK = (1n << 64n) - 1n;
  const MUL = 6364136223846793005n;
  let state = 0n;
  const inc = ((seq << 1n) | 1n) & MASK;
  const step = (): number => {
    const old = state;
    state = (old * MUL + inc) & MASK;
    const xorshifted = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
    const rot = Number(old >> 59n);
    return ((xorshifted >>> rot) | (xorshifted << (-rot & 31))) >>> 0;
  };
  step();
  state = (state + seed) & MASK;
  step();
  return step;
}

describe('Rng (PCG32)', () => {
  it('odtwarza wektor wzorcowy pcg32-demo (ziarno 42, strumień 54)', () => {
    // Pierwsza runda programu pcg32-demo z pcg-c-basic (pcg-random.org).
    // Potwierdzone u źródła 2026-11-10: github.com/imneme/pcg-c, plik test-high/expected/check-pcg32.out
    // (wiersz „32bit:" rundy 1; ziarna 42u, 54u w test-high/check-pcg32.c).
    const expected = [0xa15c02b7, 0x7b47f409, 0xba1d3330, 0x83d2f293, 0xbfa4784b, 0xcbed606e];
    const rng = new Rng(42, 54);
    expect(expected.map(() => rng.next())).toEqual(expected);
  });

  it('odtwarza całą rundę 1 i początek rundy 2 programu wzorcowego: monety, kości, tasowanie talii', () => {
    // Te same oczekiwane wyjścia (check-pcg32.out). Sprawdza naraz next() i int():
    // pcg32_boundedrand_r(bound) z pcg_basic.c to dokładnie int(0, bound − 1) — z tym samym progiem odrzucania.
    const rng = new Rng(42, 54);
    for (let i = 0; i < 6; i++) rng.next(); // wiersz „32bit:" (wiersz „Again:" cofa generator i powtarza te same liczby)

    let coins = '';
    for (let i = 0; i < 65; i++) coins += rng.int(0, 1) ? 'H' : 'T';
    expect(coins).toBe('HHTTTHTHHHTHTTTHHHHHTTTHHHTHTHTHTTHTTTHHHHHHTTTTHHTTTTTHTTTTTTTHT');

    const rolls: number[] = [];
    for (let i = 0; i < 33; i++) rolls.push(rng.int(0, 5) + 1);
    expect(rolls.join(' ')).toBe('3 4 1 1 2 2 3 2 4 3 2 4 3 3 5 2 3 1 3 1 5 1 4 1 5 6 4 6 6 2 6 3 3');

    // tasowanie talii jak we wzorcu: od końca, karta zamienia się z losową spośród jeszcze nieustalonych
    const cards = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 52; i > 1; i--) {
      const chosen = rng.int(0, i - 1);
      const card = cards[chosen];
      cards[chosen] = cards[i - 1];
      cards[i - 1] = card;
    }
    const names = cards.map((c) => 'A23456789TJQK'[c >> 2] + 'hcds'[c % 4]).join(' ');
    expect(names).toBe(
      'Qd Ks 6d 3s 3d 4c 3h Td Kc 5c Jh Kd Jd As 4s 4h Ad Th Ac Jc 7s Qs ' +
        '2s 7h Kh 2d 6c Ah 4d Qh 9h 6s 5s 2c 9c Ts 8d 9s 3c 8c Js 5d 2h 6h ' +
        '7d 8s 9d 5h 8h Qc 7c Tc',
    );

    // runda 2 zaczyna się tam, gdzie skończyła się runda 1
    const round2 = [0x74ab93ad, 0x1c1da000, 0x494ff896, 0x34462f2f, 0xd308a3e5, 0x0fa83bab];
    expect(round2.map(() => rng.next())).toEqual(round2);
  });

  it('shuffle() to ten sam algorytm co tasowanie talii we wzorcu (te same losowania → ta sama talia)', () => {
    const a = new Rng(42, 54);
    const b = new Rng(42, 54);
    const byHand = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) {
      const j = a.int(0, i);
      [byHand[i], byHand[j]] = [byHand[j], byHand[i]];
    }
    expect(b.shuffle(Array.from({ length: 52 }, (_, i) => i))).toEqual(byHand);
  });

  it('zgadza się z wzorcem na BigInt dla wielu ziaren i długich ciągów', () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [1, 1],
      [42, 54],
      [123456789, 987654321],
      [2 ** 32 + 7, 2 ** 31 + 3],
      [2 ** 53 - 1, 2 ** 40 + 12345],
    ];
    for (const [seed, seq] of cases) {
      const rng = new Rng(seed, seq);
      const ref = referencePcg32(BigInt(seed), BigInt(seq));
      for (let i = 0; i < 2000; i++) expect(rng.next()).toBe(ref());
    }
  });

  it('to samo ziarno daje ten sam ciąg, inne ziarno lub strumień — inny', () => {
    const a = new Rng(7);
    const b = new Rng(7);
    const c = new Rng(8);
    const d = new Rng(7, 1);
    const seqA = Array.from({ length: 20 }, () => a.next());
    expect(Array.from({ length: 20 }, () => b.next())).toEqual(seqA);
    expect(Array.from({ length: 20 }, () => c.next())).not.toEqual(seqA);
    expect(Array.from({ length: 20 }, () => d.next())).not.toEqual(seqA);
  });

  it('float() mieści się w [0, 1) i ma średnią bliską 0,5', () => {
    const rng = new Rng(2024);
    let sum = 0;
    const n = 200_000;
    for (let i = 0; i < n; i++) {
      const x = rng.float();
      expect(x >= 0 && x < 1).toBe(true);
      sum += x;
    }
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.005);
  });

  it('int() trzyma się zakresu i nie ma obciążenia modulo', () => {
    const rng = new Rng(99);
    const counts = [0, 0, 0];
    const n = 300_000;
    for (let i = 0; i < n; i++) counts[rng.int(0, 2)]++;
    // odchylenie standardowe liczebności ≈ sqrt(n·1/3·2/3) ≈ 258; próg 5 odchyleń
    for (const c of counts) expect(Math.abs(c - n / 3)).toBeLessThan(1300);
    for (let i = 0; i < 1000; i++) {
      const v = rng.int(-5, 5);
      expect(v >= -5 && v <= 5 && Number.isInteger(v)).toBe(true);
    }
    expect(rng.int(3, 3)).toBe(3);
    expect(() => rng.int(2, 1)).toThrow();
  });

  it('shuffle() daje każde ułożenie równie często (3 elementy → 6 ułożeń)', () => {
    const rng = new Rng(5);
    const counts = new Map<string, number>();
    const n = 120_000;
    for (let i = 0; i < n; i++) {
      const key = rng.shuffle([0, 1, 2]).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    // oczekiwane 20 000 na ułożenie; odchylenie ≈ 129; próg 5 odchyleń
    for (const c of counts.values()) expect(Math.abs(c - n / 6)).toBeLessThan(650);
  });

  it('shuffle() działa także na tablicach typowanych i zachowuje elementy', () => {
    const rng = new Rng(11);
    const arr = Float64Array.from({ length: 50 }, (_, i) => i);
    rng.shuffle(arr);
    expect(Array.from(arr).sort((x, y) => x - y)).toEqual(Array.from({ length: 50 }, (_, i) => i));
  });

  it('normal() ma zadaną średnią i odchylenie', () => {
    const rng = new Rng(314);
    const n = 200_000;
    let s = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) {
      const x = rng.normal(10, 2);
      s += x;
      s2 += x * x;
    }
    const mean = s / n;
    const sd = Math.sqrt(s2 / n - mean * mean);
    expect(Math.abs(mean - 10)).toBeLessThan(0.03);
    expect(Math.abs(sd - 2)).toBeLessThan(0.03);
  });

  it('clone() kontynuuje identycznie, fork() daje inny ciąg', () => {
    const a = new Rng(1234);
    a.next();
    const b = a.clone();
    expect(b.next()).toBe(a.next());
    const f = a.fork(3);
    const g = a.fork(3);
    expect(f.next()).not.toBe(g.next());
  });

  it('jest wystarczająco szybki: milion liczb poniżej 250 ms', () => {
    const rng = new Rng(1);
    const t0 = performance.now();
    let acc = 0;
    for (let i = 0; i < 1_000_000; i++) acc ^= rng.next();
    const ms = performance.now() - t0;
    expect(acc).toBeTypeOf('number');
    expect(ms).toBeLessThan(250);
  });
});

describe('streamSeed — niezależne strumienie dla jednego ziarna', () => {
  /** Korelacja Pearsona liczb na pozycji `pos` między strumieniami a i b, po wielu ziarnach. */
  function corrAt(make: (seed: number, stream: number) => Rng, a: number, b: number, pos: number, seeds: number): number {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let s = 1; s <= seeds; s++) {
      const ra = make(s, a);
      const rb = make(s, b);
      let x = 0;
      let y = 0;
      for (let k = 0; k <= pos; k++) {
        x = ra.float();
        y = rb.float();
      }
      xs.push(x);
      ys.push(y);
    }
    const mean = (v: number[]): number => v.reduce((p, q) => p + q, 0) / v.length;
    const mx = mean(xs);
    const my = mean(ys);
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = 0; i < xs.length; i++) {
      sxy += (xs[i] - mx) * (ys[i] - my);
      sxx += (xs[i] - mx) ** 2;
      syy += (ys[i] - my) ** 2;
    }
    return sxy / Math.sqrt(sxx * syy);
  }

  it('zwykłe strumienie z tym samym ziarnem bywają skorelowane (powód istnienia streamSeed)', () => {
    // pozycja 22, strumienie 0 i 3 — największa korelacja ze zgłoszenia recenzenta (ok. 0,27)
    expect(Math.abs(corrAt((s, k) => new Rng(s, k), 0, 3, 21, 4000))).toBeGreaterThan(0.15);
  });

  it('z ziarnem wymieszanym przez streamSeed korelacja jest na poziomie szumu', () => {
    // błąd standardowy jednej korelacji przy 4000 ziarnach ≈ 0,016; próg ≈ 4 błędy
    const mixed = (s: number, k: number): Rng => new Rng(streamSeed(s, k), k);
    for (const [a, b, pos] of [
      [0, 3, 21],
      [14, 17, 21],
      [0, 2, 1],
      [0, 1, 0],
    ]) {
      expect(Math.abs(corrAt(mixed, a, b, pos, 4000)), `strumienie ${a} i ${b}, pozycja ${pos + 1}`).toBeLessThan(0.065);
    }
  });

  it('jest deterministyczne, mieści się w 2^53 i rozróżnia strumienie oraz ziarna', () => {
    expect(streamSeed(1, 0)).toBe(streamSeed(1, 0));
    const seen = new Set<number>();
    for (let s = 0; s < 50; s++) {
      for (let k = 0; k < 20; k++) {
        const v = streamSeed(s, k);
        expect(Number.isSafeInteger(v) && v >= 0).toBe(true);
        seen.add(v);
      }
    }
    expect(seen.size).toBe(1000);
    expect(streamSeed(2 ** 40 + 5, 3)).not.toBe(streamSeed(5, 3));
  });
});
