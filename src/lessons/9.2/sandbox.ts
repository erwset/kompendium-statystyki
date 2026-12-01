/**
 * Piaskownica 9.2: trzy zestawy (5 sesji / 200 sesji / Arena), kolumna x², kolumny czystego szumu, widok kwadratów.
 * Ustawienia domyślne dają te same liczby co kroki (200 sesji: ten sam strumień; Arena: szum 0,5 ms = stała tablica).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { ARENA_NOISE, FIVE_X, FIVE_Y, PAIR_N, PAIR_R, STREAM_NOISE, STREAM_PAIR, arenaScaled, drawPair, errorDrop, fitModel, noiseColumns, runCount, signString, type Data, type Fit } from './model';
import { baseLook, r2Text, sceneOf, sdText, sesji, ssText, type Kind } from './scene';

export interface SandboxState {
  kind: Kind;
  data: Data;
  fit: Fit;
  quad: boolean;
  /** Ile kolumn szumu naprawdę weszło do modelu (przy 5 sesjach mniej niż na suwaku). */
  k: number;
  kAsked: number;
  squares: boolean;
}

/** Najwięcej kolumn szumu: zostawiamy co najmniej jedną sesję ponad liczbę współczynników + 1. */
export const maxNoise = (n: number, quad: boolean): number => Math.max(0, n - 3 - (quad ? 1 : 0));

export function sandboxState(env: Env): SandboxState {
  const kind = String(env.params.zestaw) as Kind;
  const data: Data = kind === 'para' ? drawPair(env.rng(STREAM_PAIR), Number(env.params.sila)) : kind === 'arena' ? arenaScaled(Number(env.params.szum)) : { x: [...FIVE_X], y: [...FIVE_Y] };
  const quad = env.params.kwadrat === true, kAsked = Number(env.params.k);
  const k = Math.min(kAsked, maxNoise(data.x.length, quad));
  const fit = fitModel(data, quad, noiseColumns(env.rng(STREAM_NOISE), data.x.length, k));
  return { kind, data, fit, quad, k, kAsked, squares: env.params.kwadraty === true };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zestaw', label: 'Dane', kind: 'choice', default: 'piec', options: [{ value: 'piec', label: sesji(FIVE_X.length) }, { value: 'para', label: sesji(PAIR_N) }, { value: 'arena', label: 'Arena (awatary)' }] },
    { id: 'sila', label: `Siła zależności (${sesji(PAIR_N)})`, kind: 'slider', default: PAIR_R, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'szum', label: 'Szum w Arenie (ms)', kind: 'slider', default: ARENA_NOISE, min: 0.2, max: 3, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'kwadrat', label: 'dodaj awatary² (kolumna x²)', kind: 'toggle', default: false },
    { id: 'k', label: 'Kolumny czystego szumu', kind: 'slider', default: 0, min: 0, max: 15, step: 1, format: (v) => fmtInt(v) },
    { id: 'kwadraty', label: 'kwadraty i pasek zamiast wykresu reszt', kind: 'toggle', default: false },
  ],
  init: sandboxState,
  view: (s) => {
    const curve = s.k === 0;
    const l = baseLook(s.kind, s.data, s.fit, '');
    if (s.squares) {
      const five = s.kind === 'piec';
      return sceneOf({ ...l, quad: s.quad, scatterFit: !curve, meanLine: 1, tssSquares: five ? 1 : 0, rssShrink: five ? 1 : null, bar: 1, barOrange: s.fit.rss / s.fit.tss, barR2: true,
        caption: five ? 'Obrysy: kwadraty od średniej. Wypełnienia: kwadraty reszt.' : 'Pasek: cała długość to całkowita suma kwadratów, pomarańczowa część — suma kwadratów reszt.' });
    }
    return sceneOf({ ...l, quad: s.quad, scatterFit: !curve, resid: 1, drop: 1,
      caption: curve ? 'Górny panel: dane i model. Dolny: wykres reszt.' : 'Z kolumnami szumu model nie jest linią: pomarańczowe kropki to jego przewidywania.' });
  },
  readouts: (s) => {
    const f = s.fit, exact = s.kind === 'piec';
    const signs = signString(s.data.x, f.residuals);
    const out: Readout[] = [
      { label: 'całkowita suma kwadratów', text: ssText(f.tss, exact), value: f.tss, tag: 'calosc' },
      { label: 'suma kwadratów reszt', text: ssText(f.rss, exact), value: f.rss, tag: 'zostalo' },
      { label: 'R²', text: r2Text(f.r2, exact), value: f.r2, tag: 'wyjasnione', strong: true },
      { label: 'odchylenie y', text: `${sdText(f.sdY)} ms`, value: f.sdY },
      { label: 'odchylenie reszt', text: `${sdText(f.sdRes)} ms`, value: f.sdRes, tag: 'odchylenie', strong: true },
      { label: 'typowy błąd mniejszy o', text: fmtPct(errorDrop(f.r2)), value: errorDrop(f.r2) },
      { label: 'znaki reszt (od lewej)', text: signs.length <= 20 ? signs : `${fmtCount(runCount(signs), 'seria', 'serie', 'serii')} znaków na ${fmtInt(signs.length)} reszt` },
    ];
    if (s.k < s.kAsked) out.push({ label: 'kolumny szumu', text: `${fmtInt(s.k)} z ${fmtInt(s.kAsked)}: przy ${fmtInt(s.data.x.length)} sesjach więcej się nie zmieści` });
    return out;
  },
  intro: `Zmieniaj dane, siłę zależności i szum. Patrz na dwie rzeczy naraz: R² (ile rozrzutu zniknęło) i dolny panel (czy w resztach został wzór). Dodawaj kolumny szumu: R² rośnie, choć szum niczego nie wyjaśnia. Pięć sesji mieści najwyżej ${fmtNum(maxNoise(5, false))} takie kolumny.`,
};
