/**
 * Lekcja 1.10 — czyste obliczenia. Bez sceny, bez tekstów.
 *
 * Dane:
 *   - pięć sesji (stałe SMALL_X, SMALL_Y) — liczone ręcznie w krokach 1–6,
 *   - 200 sesji z generatora Stacji (`generateRelatedPair`, DEFAULT_PAIR) — krok 7 i 9, piaskownica,
 *   - czwórka Anscombe’a przebrana na obiekty (setki) i czas klatki (y + 10 ms) — krok 8, zadanie 3,
 *   - trzy klasy sprzętu niezależne wewnątrz klas (pułapka 1), litera U (pułapka 2),
 *     30 sesji bez związku + bot (pułapka 3, zadanie 4), chmura o ukrytej sile 0,45 (zadanie 1).
 * Wszystkie odchylenia i kowariancje dzielą przez liczbę (ddof 0), jak w lekcjach 1.4 i 1.9.
 */
import { covariance, mean, pearson, sdPopulation, sum } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { ANSCOMBE_QUARTET, DEFAULT_PAIR, generateRelatedPair, relatedPairTruth, type PairShape } from '../../world';

// ───────────────────────────── stałe przebiegu ─────────────────────────────

/** Ziarno domyślne (wybrane skryptem: przebieg typowy, zob. test „przebieg domyślny”). */
export const DEFAULT_SEED_1_10 = 8;

/** Ile obiektów w jednej „setce” na osi x. */
export const UNIT = 100;

/** Pięć sesji z kroków 1–6: obiekty w kadrze (setki) i czas klatki (ms). */
export const SMALL_X: readonly number[] = [2, 4, 5, 6, 8];
export const SMALL_Y: readonly number[] = [15, 19, 17, 18, 21];

/** 200 sesji z generatora: liczba, prawdziwa siła, suwak kroku 7. */
export const BIG_N = DEFAULT_PAIR.n;
export const BIG_STRENGTH = DEFAULT_PAIR.strength;
export const STRENGTH_SLIDER = { min: -0.9, max: 0.9, step: 0.1 };
/** Zakres osi chmury 200 sesji: średnia ± 4 odchylenia (x w setkach). */
export const BIG_SD_SPAN = 4;
export const BIG_X_DOMAIN: [number, number] = [
  (DEFAULT_PAIR.xMean - BIG_SD_SPAN * DEFAULT_PAIR.xSd) / UNIT,
  (DEFAULT_PAIR.xMean + BIG_SD_SPAN * DEFAULT_PAIR.xSd) / UNIT,
];
export const BIG_Y_DOMAIN: [number, number] = [DEFAULT_PAIR.yMean - BIG_SD_SPAN * DEFAULT_PAIR.ySd, DEFAULT_PAIR.yMean + BIG_SD_SPAN * DEFAULT_PAIR.ySd];
/** Siatka koszyków „góry gęstości”: BINS × BINS. */
export const BINS = 8;

/** Czwórka Anscombe’a: przesunięcie y (ms), żeby czas klatki wypadł w 13–23 ms. */
export const ANSCOMBE_SHIFT = 10;
export const ANSCOMBE_NAMES = ANSCOMBE_QUARTET.map((q) => q.name);
/** Indeks zbioru, w którym korelacja dobrze opisuje związek (I — zwykła chmura). */
export const ANSCOMBE_GOOD = 0;

/** Pułapka 3 / zadanie 4: sesje bez związku i bot. */
export const BOT_BASE_N = 30;
export const BOT_MS = 60;
export const BOT_SLIDER = { min: 500, max: 5000, step: 100 };
/** Piaskownica: liczba obiektów bota 0–5000. */
export const BOT_SANDBOX = { min: 0, max: 5000, step: 100, default: 1000 };
export const BOT_R_LIMIT = 0.5;

/** Zadanie 1: ukryta siła zależności, ocena „trafione” i pas typowego błędu. */
export const TASK1_STRENGTH = 0.45;
export const TASK1_HIT = 0.1;
export const TASK1_LOW: [number, number] = [0.1, 0.25];
/** Zadanie 1, podpowiedzi: korelacje do porównania wyglądu chmury (umiarkowana, wyraźna smuga, wąska smuga). */
export const GUESS_REF = { mid: 0.5, smear: 0.8, narrow: 0.9 };

/** Pułapka 1: trzy klasy sprzętu (słaby, średni, mocny), niezależne wewnątrz klas. */
export const HW = { n: 100, xMean: [350, 500, 650], xSd: 60, yMean: [18, 20, 22], ySd: 1.5 } as const;

/** Pułapka 2: litera U — odległość kamery od sceny (m) a czas klatki. */
export const U_CFG = { n: 200, xMean: 25, xSd: 6, strength: 0.9, yMean: 20, ySd: 4 } as const;
export const U_SLIDER = { min: 0, max: 0.95, step: 0.05 };

/** Zadanie 2: Tunel, cztery pomiary — awatary i czas klatki. */
export const TUNNEL_X: readonly number[] = [2, 4, 6, 8];
export const TUNNEL_Y: readonly number[] = [12, 11, 14, 15];

/** Zadanie 5 (raport): liczby wpisane w zdania raportu. */
export const REPORT = { r: 0.7, cov: 280 };

/** Strumienie generatora. Piaskownica bierze ten sam co kroki: przy ustawieniach domyślnych ta sama chmura. */
export const STREAM_BIG = 1;
export const STREAM_HW = 300;
export const STREAM_U = 310;
export const STREAM_BOT = 320;
export const STREAM_TASK1 = 400;

/** Kolejność kroków (id). */
export const STEP_ORDER = ['sesje', 'srodek', 'prostokaty', 'kowariancja', 'jednostki', 'korelacja', 'gora', 'anscombe', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

// ───────────────────────────── rachunek na parze kolumn ─────────────────────────────

export interface PairStats {
  n: number;
  mx: number;
  my: number;
  /** Odchylenia od średnich. */
  dx: number[];
  dy: number[];
  /** Pola prostokątów ze znakiem: odchylenie x × odchylenie y. */
  areas: number[];
  sumAreas: number;
  /** Kowariancja przez liczbę. */
  cov: number;
  /** Odchylenia standardowe przez liczbę. */
  sx: number;
  sy: number;
  /** Sumy kwadratów odchyleń. */
  ssx: number;
  ssy: number;
  /** Wyniki z i ich iloczyny. */
  zx: number[];
  zy: number[];
  zprod: number[];
  sumZ: number;
  /** Korelacja Pearsona (NaN, gdy jedna kolumna jest stała). */
  r: number;
  /** Suma pól dodatnich i ujemnych (ta druga ≤ 0). */
  posSum: number;
  negSum: number;
}

export function pairStats(x: ArrayLike<number>, y: ArrayLike<number>): PairStats {
  const n = x.length;
  const mx = mean(x);
  const my = mean(y);
  const dx = Array.from(x, (v) => v - mx);
  const dy = Array.from(y, (v) => v - my);
  const areas = dx.map((d, i) => d * dy[i]);
  const sx = sdPopulation(x);
  const sy = sdPopulation(y);
  const zx = dx.map((d) => (sx > 0 ? d / sx : NaN));
  const zy = dy.map((d) => (sy > 0 ? d / sy : NaN));
  const zprod = zx.map((z, i) => z * zy[i]);
  return {
    n,
    mx,
    my,
    dx,
    dy,
    areas,
    sumAreas: sum(areas),
    cov: covariance(x, y, 0),
    sx,
    sy,
    ssx: sum(dx.map((d) => d * d)),
    ssy: sum(dy.map((d) => d * d)),
    zx,
    zy,
    zprod,
    sumZ: sum(zprod),
    r: pearson(x, y),
    posSum: sum(areas.filter((a) => a > 0)),
    negSum: sum(areas.filter((a) => a < 0)),
  };
}

/** Zaokrąglenie do d miejsc (połówki od zera). */
export function roundTo(x: number, d: number): number {
  const k = 10 ** d;
  return (Math.sign(x) * Math.round(Math.abs(x) * k * (1 + Number.EPSILON))) / k;
}

/**
 * Iloraz „pokazana suma / liczba”: sumę zaokrąglamy do d miejsc tak, jak stoi na ekranie, i dopiero ją dzielimy.
 * Wynik różni się od dokładnego o mniej niż pół jednostki d-tego miejsca podzielone przez liczbę, a pokazane
 * składniki zawsze dają pokazany wynik.
 */
export const shownQuot = (total: number, n: number, d: number): number => roundTo(total, d) / n;

/** Korelacja „z danych” tak, jak ją pokazujemy: suma iloczynów wyników z (2 miejsca) / liczba sesji. */
export const shownR = (ps: PairStats): number => shownQuot(ps.sumZ, ps.n, 2);

/** Pięć sesji: wszystko policzone raz. */
export const SMALL = pairStats(SMALL_X, SMALL_Y);
/** Pięć sesji w sztukach obiektów. */
export const SMALL_UNITS = pairStats(
  SMALL_X.map((v) => v * UNIT),
  SMALL_Y,
);
/** Zadanie 2: Tunel. */
export const TUNNEL = pairStats(TUNNEL_X, TUNNEL_Y);
/** Zadanie 2, pomyłka: kowariancja przez liczbę − 1, odchylenia przez liczbę. */
export const TUNNEL_MIXED = covariance(TUNNEL_X, TUNNEL_Y, 1) / (TUNNEL.sx * TUNNEL.sy);

// ───────────────────────────── dane z generatora ─────────────────────────────

export interface Pair {
  /** Obiekty w kadrze (sztuki). */
  x: Float64Array;
  /** Czas klatki (ms). */
  y: Float64Array;
}

export interface PairCfg {
  n: number;
  strength: number;
  shape: PairShape;
}

/** Pary z generatora Stacji. Ten sam strumień przy innej sile daje te same ukryte losowania (płynny suwak). */
export function drawPair(rng: Rng, cfg: PairCfg): Pair {
  const p = generateRelatedPair({ n: cfg.n, strength: cfg.strength, shape: cfg.shape }, rng);
  return { x: p.x, y: p.y };
}

/** Prawdziwa korelacja Pearsona dla ustawień generatora. */
export const truePearson = (strength: number, shape: PairShape = 'linear'): number => relatedPairTruth({ strength, shape }).pearson;

/** x w setkach. */
export const inHundreds = (x: ArrayLike<number>): number[] => Array.from(x, (v) => v / UNIT);

/**
 * Liczebności w siatce bins × bins (indeks = wiersz y × bins + kolumna x). Wartości spoza zakresu
 * trafiają do skrajnego koszyka, żeby żadna sesja nie znikła z „góry”.
 */
export function grid2d(x: ArrayLike<number>, y: ArrayLike<number>, xd: [number, number], yd: [number, number], bins: number = BINS): number[] {
  const out = new Array<number>(bins * bins).fill(0);
  const cell = (v: number, d: [number, number]): number => Math.min(bins - 1, Math.max(0, Math.floor(((v - d[0]) / (d[1] - d[0])) * bins)));
  for (let i = 0; i < x.length; i++) out[cell(y[i], yd) * bins + cell(x[i], xd)] += 1;
  return out;
}

// ───────────────────────────── czwórka Anscombe’a ─────────────────────────────

export interface AnscombeSet {
  name: string;
  x: number[];
  y: number[];
  r: number;
}

export const ANSCOMBE: AnscombeSet[] = ANSCOMBE_QUARTET.map((q) => {
  const y = q.y.map((v) => v + ANSCOMBE_SHIFT);
  return { name: q.name, x: [...q.x], y, r: pearson(q.x, y) };
});

/** Korelacja zbioru IV po usunięciu najdalszego punktu (x stałe → NaN). */
export function withoutFarthest(set: AnscombeSet): number {
  const mx = mean(set.x);
  let far = 0;
  set.x.forEach((v, i) => {
    if (Math.abs(v - mx) > Math.abs(set.x[far] - mx)) far = i;
  });
  return pearson(
    set.x.filter((_, i) => i !== far),
    set.y.filter((_, i) => i !== far),
  );
}

/** Zbiór III: korelacja bez punktu najdalszego od prostej przez pozostałe (odstający w y). */
export function withoutOutlierY(set: AnscombeSet): number {
  let best = -Infinity;
  set.x.forEach((_, k) => {
    const r = pearson(
      set.x.filter((__, i) => i !== k),
      set.y.filter((__, i) => i !== k),
    );
    if (r > best) best = r;
  });
  return best;
}

// ───────────────────────────── pułapka 1: trzy klasy sprzętu ─────────────────────────────

export interface HwWorld {
  /** Obiekty (sztuki) i czas klatki dla każdej klasy: 0 słaby, 1 średni, 2 mocny. */
  classes: Pair[];
  x: number[];
  y: number[];
  cls: number[];
}

export function drawHw(rng: Rng): HwWorld {
  const classes: Pair[] = [0, 1, 2].map((k) => {
    const p = generateRelatedPair({ n: HW.n, shape: 'none', xMean: HW.xMean[k], xSd: HW.xSd, yMean: HW.yMean[k], ySd: HW.ySd }, rng.fork());
    return { x: p.x, y: p.y };
  });
  return {
    classes,
    x: classes.flatMap((c) => Array.from(c.x)),
    y: classes.flatMap((c) => Array.from(c.y)),
    cls: classes.flatMap((c, k) => Array.from(c.x, () => k)),
  };
}

/** Prawdziwa korelacja całości trzech klas (bez losowania): kowariancja średnich / (odchylenie x × odchylenie y). */
export function hwTruth(): number {
  const mx = mean(HW.xMean);
  const my = mean(HW.yMean);
  const covMeans = mean(HW.xMean.map((v, k) => (v - mx) * (HW.yMean[k] - my)));
  const vx = HW.xSd ** 2 + mean(HW.xMean.map((v) => (v - mx) ** 2));
  const vy = HW.ySd ** 2 + mean(HW.yMean.map((v) => (v - my) ** 2));
  return covMeans / Math.sqrt(vx * vy);
}

// ───────────────────────────── pułapka 2: litera U ─────────────────────────────

export function drawU(rng: Rng, strength: number = U_CFG.strength): Pair {
  const p = generateRelatedPair({ n: U_CFG.n, shape: 'uShape', strength, xMean: U_CFG.xMean, xSd: U_CFG.xSd, yMean: U_CFG.yMean, ySd: U_CFG.ySd }, rng);
  return { x: p.x, y: p.y };
}

/** Korelacja w lewej (x poniżej średniej) i prawej połowie chmury. */
export function halvesR(p: Pair): [number, number] {
  const mx = mean(p.x);
  const pick = (left: boolean): [number[], number[]] => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < p.x.length; i++) {
      if (p.x[i] < mx === left) {
        xs.push(p.x[i]);
        ys.push(p.y[i]);
      }
    }
    return [xs, ys];
  };
  const [lx, ly] = pick(true);
  const [rx, ry] = pick(false);
  return [pearson(lx, ly), pearson(rx, ry)];
}

// ───────────────────────────── pułapka 3 / zadanie 4: bot ─────────────────────────────

export const drawBotBase = (rng: Rng): Pair => {
  const p = generateRelatedPair({ n: BOT_BASE_N, shape: 'none' }, rng);
  return { x: p.x, y: p.y };
};

/** Dokłada sesję bota (botX obiektów, BOT_MS ms). */
export function withBot(base: Pair, botX: number): Pair {
  return { x: Float64Array.from([...base.x, botX]), y: Float64Array.from([...base.y, BOT_MS]) };
}

/** Wszystkie ustawienia suwaka bota (od min do max co step). */
export const BOT_GRID: number[] = Array.from({ length: Math.round((BOT_SLIDER.max - BOT_SLIDER.min) / BOT_SLIDER.step) + 1 }, (_, k) => BOT_SLIDER.min + k * BOT_SLIDER.step);

export interface BotScan {
  /** Korelacja bez bota. */
  r0: number;
  /** Korelacja z botem dla każdego ustawienia BOT_GRID. */
  rs: number[];
  /** Najmniejsze ustawienie, przy którym korelacja przekracza BOT_R_LIMIT (null — żadne). */
  threshold: number | null;
}

export function scanBot(base: Pair): BotScan {
  const rs = BOT_GRID.map((b) => {
    const p = withBot(base, b);
    return pearson(p.x, p.y);
  });
  const k = rs.findIndex((r) => r > BOT_R_LIMIT);
  return { r0: pearson(base.x, base.y), rs, threshold: k < 0 ? null : BOT_GRID[k] };
}

// ───────────────────────────── zadanie 1: chmura o ukrytej sile ─────────────────────────────

export const drawTask1 = (rng: Rng): Pair => drawPair(rng, { n: BIG_N, strength: TASK1_STRENGTH, shape: 'linear' });

/** Korelacja chmury zadania 1 przy ziarnie domyślnym (odpowiedź jest stała, scena idzie z ziarna domyślnego). */
export const TASK1_R: number = (() => {
  const p = drawTask1(new Rng(DEFAULT_SEED_1_10, STREAM_TASK1));
  return pearson(p.x, p.y);
})();

/** Zadanie 4: próg bota przy ziarnie domyślnym (do samples). */
export const BOT_DEFAULT: BotScan = scanBot(drawBotBase(new Rng(DEFAULT_SEED_1_10, STREAM_BOT)));

/**
 * Typowy próg bota (bez losowania przy ziarnie użytkownika): progi dla ziaren 1…BOT_TYPICAL_SEEDS,
 * 10. i 90. percentyl (do tekstu pułapki 3 — „zwykle od … do … obiektów”).
 */
export const BOT_TYPICAL_SEEDS = 60;
export const BOT_TYPICAL: [number, number] = (() => {
  const t = Array.from({ length: BOT_TYPICAL_SEEDS }, (_, k) => scanBot(drawBotBase(new Rng(k + 1, STREAM_BOT))).threshold ?? BOT_SLIDER.max).sort((a, b) => a - b);
  return [t[Math.floor(0.1 * (t.length - 1))], t[Math.ceil(0.9 * (t.length - 1))]];
})();
