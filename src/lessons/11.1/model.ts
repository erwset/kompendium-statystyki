/**
 * Lekcja 11.1 — pięć światów, które dają tę samą tabelę 10 / 30 kontra 30 / 60.
 * Generatory na liczbach całkowitych: tryb dokładny (zaokrąglone oczekiwane liczebności) i losowy (dwumiany).
 */
import { binomialPmf, sampleBinomial } from '../../stats/dist';
import { fisherExact } from '../../stats/htest-tables';
import type { Rng } from '../../stats/rng';

// ───────────── tabela obserwowana (Warsztat, jeden dzień) ─────────────
export const N_DAY = 90;
export const MAP_N = 30;
export const MAP_DONE = 10;
export const NO_N = N_DAY - MAP_N;
export const NO_DONE = 30;
export const STREAM_CELLS = 1;
export const STREAM_DAYS = 2;
export const STREAM_SANDBOX = 3;
export const DAYS = 1000;
export const BIG = 10; // „wszystko × 10”: 900 sesji
export const DEFAULT_SEED_111 = 5; // 154 z 1 000 dni (bez losowania 15,4%), przy 900 sesjach 0

export const WORLDS = ['A', 'B', 'C', 'D', 'E'] as const;
export type World = (typeof WORLDS)[number];
export const WORLD_NAME: Record<World, string> = {
  A: 'przyczyna', B: 'odwrócona przyczyna', C: 'wspólna przyczyna', D: 'selekcja', E: 'przypadek',
};

// ───────────── przepisy światów (liczby dokładne) ─────────────
export const A_MAP_SHARE = 1 / 3;
export const A_BASE = 1 / 2; // szansa ukończenia bez mapy
export const A_DROP_PTS = 100 / 6; // o ile punktów mapa obniża szansę (16,7)
export const B_DONE_SHARE = 4 / 9; // 40 z 90 ukończy
export const B_MAP_STUCK = 0.4; // utknięci otwierają mapę w 40%
export const B_MAP_DONE = 0.25; // idący gładko — w 25%
export const B_MINUTES = 5; // mapa po co najmniej 5 minutach bez postępu
export const C_NEW_SHARE = 1 / 3;
export const C_NEW_MAP = 0.6;
export const C_NEW_DONE = 1 / 6;
export const C_VET_MAP = 0.2;
export const C_VET_DONE = 7 / 12;
export const D_STATION_FACTOR = 4 / 3; // cała Stacja: 120 sesji przy 90 w zbiorze
export const D_MAP_SHARE = 1 / 4;
export const D_DONE = 1 / 3;
export const D_KEEP = 0.5; // z pozostałych sesji co druga
export const E_DONE = 4 / 9;

/** Tabela 2 × 2: ukończone i sesje z mapą oraz bez mapy. */
export interface Tab { mapDone: number; mapN: number; noDone: number; noN: number }
export interface WorldData {
  world: World;
  tab: Tab;
  /** Świat C: pasy [nowi, weterani]. Świat D: staż niezależny od wszystkiego (pułapka 2). */
  strata: [Tab, Tab];
  /** Świat D: cała Stacja (przed filtrem). */
  station?: Tab;
}
export interface WorldParams { n: number; dropPts: number; mapStuck: number; newShare: number; keep: number }
export const DEFAULT_PARAMS: WorldParams = { n: N_DAY, dropPts: A_DROP_PTS, mapStuck: B_MAP_STUCK, newShare: C_NEW_SHARE, keep: D_KEEP };

export const OBSERVED: Tab = { mapDone: MAP_DONE, mapN: MAP_N, noDone: NO_DONE, noN: NO_N };
export const rate = (k: number, n: number): number => (n > 0 ? k / n : 0);
export const mapRate = (t: Tab): number => rate(t.mapDone, t.mapN);
export const noRate = (t: Tab): number => rate(t.noDone, t.noN);
/** Różnica odsetków (z mapą − bez mapy) w punktach procentowych. */
export const diffPts = (t: Tab): number => (mapRate(t) - noRate(t)) * 100;
export const addTab = (a: Tab, b: Tab): Tab => ({ mapDone: a.mapDone + b.mapDone, mapN: a.mapN + b.mapN, noDone: a.noDone + b.noDone, noN: a.noN + b.noN });
export const scaleTab = (t: Tab, k: number): Tab => ({ mapDone: t.mapDone * k, mapN: t.mapN * k, noDone: t.noDone * k, noN: t.noN * k });
export const total = (t: Tab): number => t.mapN + t.noN;
export function fisherP(t: Tab): number {
  return fisherExact([[t.mapDone, t.mapN - t.mapDone], [t.noDone, t.noN - t.noDone]]).pValue;
}

/** Losowanie albo zaokrąglona wartość oczekiwana — jedna funkcja dla obu trybów. */
type Draw = (n: number, p: number) => number;
const exactDraw: Draw = (n, p) => Math.round(n * p);
const rngDraw = (rng: Rng): Draw => (n, p) => (n > 0 ? sampleBinomial(rng, n, Math.min(1, Math.max(0, p))) : 0);

function tabFrom(mapN: number, mapDone: number, noN: number, noDone: number): Tab {
  return { mapDone, mapN, noDone, noN };
}

function generate(world: World, p: WorldParams, draw: Draw, exact: boolean): WorldData {
  const n = p.n;
  if (world === 'A') {
    const mapN = draw(n, A_MAP_SHARE), noN = n - mapN;
    const tab = tabFrom(mapN, draw(mapN, A_BASE - p.dropPts / 100), noN, draw(noN, A_BASE));
    return { world, tab, strata: splitHalf(tab) };
  }
  if (world === 'B') {
    const done = draw(n, B_DONE_SHARE), stuck = n - done;
    const mapStuck = draw(stuck, p.mapStuck), mapDone = draw(done, B_MAP_DONE);
    const tab = tabFrom(mapStuck + mapDone, mapDone, n - mapStuck - mapDone, done - mapDone);
    return { world, tab, strata: splitHalf(tab) };
  }
  if (world === 'C') {
    const nNew = draw(n, p.newShare), nVet = n - nNew;
    const band = (m: number, mapShare: number, done: number): Tab => {
      const mapN = draw(m, mapShare);
      return tabFrom(mapN, draw(mapN, done), m - mapN, draw(m - mapN, done));
    };
    const strata: [Tab, Tab] = [band(nNew, C_NEW_MAP, C_NEW_DONE), band(nVet, C_VET_MAP, C_VET_DONE)];
    return { world, tab: addTab(strata[0], strata[1]), strata };
  }
  if (world === 'D') {
    const T = Math.round(n * D_STATION_FACTOR);
    const mapN = draw(T, D_MAP_SHARE), noN = T - mapN;
    const station = tabFrom(mapN, draw(mapN, D_DONE), noN, draw(noN, D_DONE));
    const kept = draw(noN - station.noDone, p.keep);
    const tab = tabFrom(mapN, station.mapDone, station.noDone + kept, station.noDone);
    return { world, tab, strata: splitHalf(tab), station };
  }
  // E: niezależność. Tryb dokładny: przy 90 sesjach nasz dzień (jeden z możliwych losowych dni),
  // przy innej liczbie — tabela oczekiwana przy niezależności (różnica ≈ 0). Tryb losowy: zwykły dzień.
  const mapN = Math.round(n * A_MAP_SHARE), noN = n - mapN;
  const tab = exact && n === N_DAY ? { ...OBSERVED } : tabFrom(mapN, draw(mapN, E_DONE), noN, draw(noN, E_DONE));
  return { world, tab, strata: splitHalf(tab) };
}

/** Staż niezależny od mapy i wyniku: każda komórka po połowie (reszta do weteranów). */
function splitHalf(t: Tab): [Tab, Tab] {
  const h = (x: number): number => Math.floor(x / 2);
  const nowi: Tab = { mapDone: h(t.mapDone), mapN: h(t.mapDone) + h(t.mapN - t.mapDone), noDone: h(t.noDone), noN: h(t.noDone) + h(t.noN - t.noDone) };
  return [nowi, { mapDone: t.mapDone - nowi.mapDone, mapN: t.mapN - nowi.mapN, noDone: t.noDone - nowi.noDone, noN: t.noN - nowi.noN }];
}

export const exactWorld = (world: World, p: WorldParams = DEFAULT_PARAMS): WorldData => generate(world, p, exactDraw, true);
export const drawWorld = (world: World, p: WorldParams, rng: Rng): WorldData => generate(world, p, rngDraw(rng), false);

/** Różnice (punkty) z wielu losowych dni danego świata. */
export function drawDays(world: World, p: WorldParams, rng: Rng, days: number = DAYS): number[] {
  return Array.from({ length: days }, () => diffPts(drawWorld(world, p, rng).tab));
}

const EPS = 1e-9;
/** Czy różnica dnia jest co najmniej tak duża (w którąkolwiek stronę) jak próg. */
export const atLeast = (d: number, thresholdPts: number): boolean => Math.abs(d) >= Math.abs(thresholdPts) - EPS;
export const countAtLeast = (ds: readonly number[], thresholdPts: number): number => ds.filter((d) => atLeast(d, thresholdPts)).length;

/** Świat E bez losowania: szansa dnia z różnicą co najmniej progu (dwa dwumiany). */
export function chanceAtLeast(n: number = N_DAY, thresholdPts: number = diffPts(OBSERVED)): number {
  const mapN = Math.round(n * A_MAP_SHARE), noN = n - mapN;
  const pm = Array.from({ length: mapN + 1 }, (_, k) => binomialPmf(k, mapN, E_DONE));
  const pn = Array.from({ length: noN + 1 }, (_, k) => binomialPmf(k, noN, E_DONE));
  let s = 0;
  for (let a = 0; a <= mapN; a++) for (let b = 0; b <= noN; b++) if (atLeast((a / mapN - b / noN) * 100, thresholdPts)) s += pm[a] * pn[b];
  return s;
}

/** Ocena predykcji „ile dni na 100”: trafione 10–21, blisko 6–28; 1–5 („17 punktów to dużo”) zawsze daleko. */
export function daysVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= 10 && g <= 21) return 'trafione';
  if (g >= 6 && g <= 28) return 'blisko';
  return 'daleko';
}

/** Kolejność klocków w prostokątach: które miejsca siatki są ukończone (zależy tylko od ziarna). */
export function shuffled(n: number, rng: Rng): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
