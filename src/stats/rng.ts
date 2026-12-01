/**
 * Generator liczb pseudolosowych PCG32 (wariant XSH-RR, stan 64-bitowy, wyjście 32-bitowe).
 * Jedyne źródło losowości w całym kompendium — nigdy Math.random().
 *
 * Przepis na jedną liczbę (słownie):
 *   1. zapamiętaj stary stan,
 *   2. nowy stan = stary stan × mnożnik + przyrost (wszystko modulo 2^64),
 *   3. ze STAREGO stanu zrób wyjście: wymieszaj bity (przesunięcie i XOR),
 *      weź 32 bity, a potem obróć je o liczbę pozycji zapisaną w 5 najwyższych bitach stanu.
 *
 * JavaScript nie ma szybkich liczb 64-bitowych, więc stan trzymamy w dwóch połówkach
 * po 32 bity (hi, lo), a mnożenie składamy z kawałków 16-bitowych.
 * Zgodność z implementacją wzorcową (pcg-random.org, pcg32 z parametrami 42 i 54)
 * sprawdza tests/stats/rng.test.ts.
 */

const MUL_HI = 0x5851f42d; // mnożnik 6364136223846793005 = 0x5851F42D4C957F2D
const MUL_LO = 0x4c957f2d;
const TWO32 = 4294967296;

/** Rozbija nieujemną liczbę całkowitą (do 2^53) na połówki 32-bitowe. */
function split64(x: number): [number, number] {
  if (!Number.isFinite(x) || x < 0 || Math.floor(x) !== x) {
    throw new Error(`Rng: ziarno musi być nieujemną liczbą całkowitą, dostałem ${x}`);
  }
  return [Math.floor(x / TWO32) >>> 0, x >>> 0];
}

/** Mieszanie bitów liczby 32-bitowej (lowbias32): sąsiednie wejścia dają niepodobne wyjścia. */
function mix32(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

/**
 * Ziarno dla strumienia: miesza (ziarno, numer strumienia) tak, żeby strumienie z tym samym ziarnem
 * nie startowały ze stanów powiązanych stałą różnicą (patrz uwaga przy konstruktorze Rng).
 *   new Rng(streamSeed(seed, k), k) — k-ty niezależny generator dla danego ziarna.
 * Wynik: nieujemna liczba całkowita < 2^53; ten sam (seed, stream) → zawsze to samo ziarno.
 */
export function streamSeed(seed: number, stream: number): number {
  const [hi, lo] = split64(seed);
  const [sHi, sLo] = split64(stream);
  const a = mix32(lo ^ mix32(sLo ^ mix32(sHi + 0x632be5ab)));
  const b = mix32(hi ^ a ^ 0x9e3779b9);
  return (b & 0x1fffff) * TWO32 + a;
}

export class Rng {
  private hi = 0;
  private lo = 0;
  private incHi: number;
  private incLo: number;

  /**
   * @param seed   ziarno (nieujemna liczba całkowita) — to samo ziarno daje ten sam ciąg
   * @param stream numer strumienia — różne strumienie z tym samym ziarnem dają RÓŻNE ciągi, ale nie w pełni
   *               niezależne: w PCG32 stany startowe strumieni a i b różnią się o stałą zależną tylko od (b − a),
   *               więc liczby na tych samych pozycjach bywają skorelowane (do ok. 0,27 przy niektórych parach).
   *               Do niezależnych „światów" użyj `rng.fork()` albo ziarna wymieszanego `streamSeed(seed, k)`.
   */
  constructor(seed: number, stream = 0) {
    const [seedHi, seedLo] = split64(seed);
    const [seqHi, seqLo] = split64(stream);
    // przyrost = (strumień << 1) | 1 — musi być nieparzysty
    this.incHi = ((seqHi << 1) | (seqLo >>> 31)) >>> 0;
    this.incLo = ((seqLo << 1) | 1) >>> 0;
    // Procedura startowa wzorcowej implementacji: stan = 0, krok, stan += ziarno, krok.
    this.next();
    const lo = this.lo + seedLo;
    this.hi = (this.hi + seedHi + (lo >= TWO32 ? 1 : 0)) >>> 0;
    this.lo = lo >>> 0;
    this.next();
  }

  /** Następna liczba całkowita 32-bitowa bez znaku (0 … 4 294 967 295). */
  next(): number {
    const oh = this.hi;
    const ol = this.lo;

    // --- nowy stan = stary × mnożnik + przyrost (mod 2^64) ---
    // pełny iloczyn 64-bitowy dolnych połówek: ol × MUL_LO
    const a0 = ol & 0xffff;
    const a1 = ol >>> 16;
    const b0 = MUL_LO & 0xffff;
    const b1 = MUL_LO >>> 16;
    const p00 = a0 * b0;
    const p01 = a0 * b1;
    const p10 = a1 * b0;
    const p11 = a1 * b1;
    const mid = (p00 >>> 16) + (p01 & 0xffff) + (p10 & 0xffff);
    const prodLo = (((mid & 0xffff) << 16) | (p00 & 0xffff)) >>> 0;
    const prodHi = p11 + (p01 >>> 16) + (p10 >>> 16) + (mid >>> 16);
    // górna połówka: przeniesienie z dołu + iloczyny krzyżowe (tylko ich dolne 32 bity)
    const crossed = (Math.imul(oh, MUL_LO) + Math.imul(ol, MUL_HI)) >>> 0;
    const newLo = prodLo + this.incLo;
    this.lo = newLo >>> 0;
    this.hi = (prodHi + crossed + this.incHi + (newLo >= TWO32 ? 1 : 0)) >>> 0;

    // --- wyjście ze starego stanu: ((stan >> 18) ^ stan) >> 27, obrót o (stan >> 59) ---
    const xh = ((oh >>> 18) ^ oh) >>> 0;
    const xl = ((((ol >>> 18) | (oh << 14)) >>> 0) ^ ol) >>> 0;
    const xorshifted = ((xl >>> 27) | (xh << 5)) >>> 0;
    const rot = oh >>> 27;
    return ((xorshifted >>> rot) | (xorshifted << (-rot & 31))) >>> 0;
  }

  /** Liczba z przedziału [0, 1) — nigdy dokładnie 1. */
  float(): number {
    return this.next() / TWO32;
  }

  /** Prawda z szansą p. */
  bool(p: number): boolean {
    return this.float() < p;
  }

  /**
   * Liczba całkowita z zakresu lo…hi (oba końce włącznie), każda równie prawdopodobna.
   * Zwykłe „liczba modulo zakres" faworyzuje małe wyniki, gdy 2^32 nie dzieli się równo
   * przez zakres. Naprawa: odrzucamy początkowy „nadmiarowy" kawałek i losujemy ponownie.
   */
  int(lo: number, hi: number): number {
    const bound = hi - lo + 1;
    if (!(bound >= 1) || bound > TWO32 || Math.floor(lo) !== lo || Math.floor(hi) !== hi) {
      throw new Error(`Rng.int: zły zakres ${lo}…${hi}`);
    }
    if (bound === 1) return lo;
    const threshold = (TWO32 - bound) % bound; // tyle wartości trzeba odrzucić
    for (;;) {
      const r = this.next();
      if (r >= threshold) return lo + (r % bound);
    }
  }

  /**
   * Tasowanie Fishera–Yatesa w miejscu: idziemy od końca, każdy element zamieniamy
   * z losowym spośród tych, które jeszcze nie zostały ustalone (łącznie z nim samym).
   * Każde ułożenie jest równie prawdopodobne. Zwraca tę samą tablicę.
   */
  shuffle<T extends { [i: number]: unknown; length: number }>(arr: T): T {
    const a = arr as unknown as unknown[];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return arr;
  }

  /** Liczba z rozkładu normalnego (dzwonu) o podanej średniej i odchyleniu — metoda Boxa–Mullera. */
  normal(mean = 0, sd = 1): number {
    const u1 = 1 - this.float(); // (0, 1] — logarytm z zera nie istnieje
    const u2 = this.float();
    return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /** Niezależny generator potomny (np. osobny dla każdego „świata"); zużywa dwie liczby rodzica. */
  fork(stream = 0): Rng {
    const hi = this.next() & 0x1fffff; // 21 bitów + 32 bity = 53 bity: mieści się w liczbie JS
    const lo = this.next();
    return new Rng(hi * TWO32 + lo, stream);
  }

  /** Kopia w tym samym stanie (dalej oba generatory dają ten sam ciąg). */
  clone(): Rng {
    const c = new Rng(0, 0);
    c.setState(this.getState());
    return c;
  }

  /** Stan wewnętrzny jako cztery połówki 32-bitowe: [stanHi, stanLo, przyrostHi, przyrostLo]. */
  getState(): [number, number, number, number] {
    return [this.hi, this.lo, this.incHi, this.incLo];
  }

  setState(s: readonly [number, number, number, number]): void {
    this.hi = s[0] >>> 0;
    this.lo = s[1] >>> 0;
    this.incHi = s[2] >>> 0;
    this.incLo = (s[3] | 1) >>> 0;
  }
}
