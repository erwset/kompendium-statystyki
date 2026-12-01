/**
 * Lekcja 2.1 — wejścia do Tunelu (przycięcie: tak/nie) i losowy punkt startowy.
 *
 * Wariant niezależny: każde wejście to osobne losowanie z tą samą szansą.
 * Wariant seryjny („przycięcia chodzą seriami"): łańcuch dwóch stanów — szansa przycięcia zależy
 * od wyniku poprzedniego wejścia, ale tak, że długofalowa częstość jest TA SAMA co w wariancie
 * niezależnym. Zmienia się tylko to, jak bardzo częstość z krótkiej próby skacze (lejek jest szerszy).
 */
import type { Rng } from '../stats/rng';
import { DEFAULT_TUNNEL, SPAWN_POINTS, type SpawnPoint, type TunnelConfig, type ZoneId } from './defaults';
import { checkChance, checkCount, streamRng, type RngSource } from './util';

function resolveTunnel(config: Partial<TunnelConfig>): TunnelConfig {
  const cfg = { ...DEFAULT_TUNNEL, ...config };
  checkChance('szansa przycięcia', cfg.stutterChance);
  checkChance('siła serii', cfg.burstStickiness);
  if (cfg.bursty && cfg.burstStickiness >= 1) throw new Error('Stacja: siła serii musi być mniejsza niż 1');
  return cfg;
}

export interface TunnelTruth {
  /** Szansa przycięcia przy dowolnym wejściu = długofalowa częstość. */
  chance: number;
  /** Szansa przycięcia, gdy poprzednie wejście miało przycięcie. */
  chanceAfterStutter: number;
  /** Szansa przycięcia, gdy poprzednie wejście było gładkie. */
  chanceAfterSmooth: number;
  /** Na ile sąsiednie wejścia są do siebie podobne: 0 = niezależne, blisko 1 = długie serie. */
  stickiness: number;
  /** Średnia długość serii przycięć (liczba przycięć pod rząd). */
  meanStutterRun: number;
}

/** Prawda o wejściach do Tunelu dla podanych ustawień. */
export function tunnelTruth(config: Partial<TunnelConfig> = {}): TunnelTruth {
  const cfg = resolveTunnel(config);
  const p = cfg.stutterChance;
  const rho = cfg.bursty ? cfg.burstStickiness : 0;
  const chanceAfterStutter = p + rho * (1 - p);
  return {
    chance: p,
    chanceAfterStutter,
    chanceAfterSmooth: p * (1 - rho),
    stickiness: rho,
    // seria trwa, dopóki po przycięciu wypada kolejne: średnio 1 / (szansa przerwania serii)
    meanStutterRun: chanceAfterStutter < 1 ? 1 / (1 - chanceAfterStutter) : Infinity,
  };
}

/**
 * Ciąg n wejść do Tunelu: 1 = przycięcie, 0 = gładko.
 *
 * Każde wejście zużywa dokładnie jedną liczbę z generatora, więc dłuższy ciąg z tego samego
 * ziarna zaczyna się tak samo jak krótszy (100 → 1000 → 10 000 wejść to ciąg dalszy, nie nowy los).
 */
export function tunnelEntries(n: number, config: Partial<TunnelConfig>, rng: Rng): Uint8Array {
  checkCount('liczba wejść', n);
  const truth = tunnelTruth(config);
  const out = new Uint8Array(n);
  if (n === 0) return out;
  // Pierwsze wejście: zwykła szansa (łańcuch startuje od razu w stanie długofalowym).
  let prev = rng.float() < truth.chance ? 1 : 0;
  out[0] = prev;
  for (let i = 1; i < n; i++) {
    prev = rng.float() < (prev === 1 ? truth.chanceAfterStutter : truth.chanceAfterSmooth) ? 1 : 0;
    out[i] = prev;
  }
  return out;
}

/**
 * Wiele niezależnych „światów": każdy to osobny ciąg n wejść z własnego strumienia losowości.
 * Świat numer k zależy tylko od k (i ziarna) — dołożenie kolejnych światów nie zmienia poprzednich.
 *
 * @param source generator (światy dostają strumienie potomne) albo funkcja numer → generator, np. env.rng
 */
export function tunnelWorlds(worlds: number, n: number, config: Partial<TunnelConfig>, source: RngSource): Uint8Array[] {
  checkCount('liczba światów', worlds);
  const out: Uint8Array[] = [];
  for (let k = 0; k < worlds; k++) out.push(tunnelEntries(n, config, streamRng(source, k)));
  return out;
}

/**
 * Jak bardzo skacze częstość policzona z n wejść: odchylenie standardowe częstości między światami.
 *
 * Wejścia niezależne:  pierwiastek z ( szansa × (1 − szansa) / n ).
 * Wejścia seryjne:     to samo razy pierwiastek z „mnożnika serii". Dla długich ciągów mnożnik
 *                      to (1 + siła) / (1 − siła): przy sile 0,8 lejek jest 3 razy szerszy.
 */
export function frequencySd(n: number, config: Partial<TunnelConfig> = {}): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`Stacja: liczba wejść musi być dodatnią liczbą całkowitą, dostałem ${n}`);
  const { chance: p, stickiness: rho } = tunnelTruth(config);
  // Dokładny mnożnik dla łańcucha dwóch stanów: suma podobieństw wejść odległych o 1, 2, … n−1 kroków.
  const inflation = rho === 0 ? 1 : (1 + rho) / (1 - rho) - (2 * rho * (1 - Math.pow(rho, n))) / (n * (1 - rho) * (1 - rho));
  return Math.sqrt((p * (1 - p) * inflation) / n);
}

/** Losowy punkt startowy: każdy z sześciu równie prawdopodobny. */
export function randomSpawnPoint(rng: Rng): SpawnPoint {
  return SPAWN_POINTS[rng.int(0, SPAWN_POINTS.length - 1)];
}

/**
 * Szansa startu w strefie liczona bez symulacji:
 * szansa = liczba pasujących punktów startowych / liczba wszystkich punktów startowych.
 */
export function spawnChance(zone: ZoneId): { matching: number; all: number; chance: number } {
  const matching = SPAWN_POINTS.filter((p) => p.zone === zone).length;
  const all = SPAWN_POINTS.length;
  return { matching, all, chance: matching / all };
}
