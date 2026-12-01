/**
 * Lekcja 14.2 — piaskownica: trzy korelacje, odchylenie minut bez standaryzacji, liczba graczy i liczba zostawionych
 * składowych. Domyślne ustawienia dają te same dane i liczby co kroki (ten sam strumień danych).
 * Niemożliwa kombinacja korelacji (macierz nie jest dodatnio określona) jest skracana o wspólny czynnik, co opisuje odczyt.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { CORR, EQUAL_SHARE, K_DEFAULT, N, SD_MIN_DEFAULT, analyse, shownOf, type Analysis, type Corr } from './model';
import { cloudScene, pct1 } from './scene';

const corrOf = (env: Env): Corr => [Number(env.params.r12 ?? CORR[0]), Number(env.params.r13 ?? CORR[1]), Number(env.params.r23 ?? CORR[2])];
export const kOf = (env: Env): number => Math.min(3, Math.max(1, Math.round(Number(env.params.k ?? K_DEFAULT))));

/** Analiza dla bieżących ustawień (dane i składowe liczone raz na zestaw ustawień i ziarno — analyse ma pamięć podręczną). */
export function sandboxAnalysis(env: Env): Analysis {
  const p = env.params;
  return analyse(env, { n: Math.round(Number(p.n ?? N)), corr: corrOf(env), standardized: p.std !== false, sdMin: Number(p.sdmin ?? SD_MIN_DEFAULT) });
}

const p1 = (r: number): string => pct1(Math.round(r * 1000) / 10);
const three = (xs: readonly number[]): string => xs.map((x) => fmtFixed(x, 3)).join(' / ');
const two = (xs: readonly number[]): string => xs.map((x) => fmtFixed(x, 2)).join('; ');

export const sandbox: Demo<Record<string, never>> = {
  params: [
    { id: 'r12', label: 'Korelacja sesje–minuty', kind: 'slider', default: CORR[0], min: -0.9, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'r13', label: 'Korelacja sesje–strefy', kind: 'slider', default: CORR[1], min: -0.9, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'r23', label: 'Korelacja minuty–strefy', kind: 'slider', default: CORR[2], min: -0.9, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'std', label: 'Standaryzacja', help: 'Wyłączona: analiza na surowych cechach, w których minuty mają większe odchylenie.', kind: 'toggle', default: true },
    { id: 'sdmin', label: 'Odchylenie minut (pozostałe cechy mają 1)', help: 'Działa tylko przy wyłączonej standaryzacji.', kind: 'slider', default: SD_MIN_DEFAULT, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: N, min: 50, max: 2000, step: 1, scale: 'log', values: [50, 100, 200, 400, 800, 1000, 2000], format: (v) => fmtInt(v) },
    { id: 'k', label: 'Liczba składowych', kind: 'slider', default: K_DEFAULT, min: 1, max: 3, step: 1, format: (v) => fmtInt(v) },
  ],
  init: () => ({}),
  view: (_d, env) => {
    const a = sandboxAnalysis(env), k = kOf(env);
    const share = a.standardized ? shownOf(a).share : a.ratios.map((r) => Math.round(r * 1000) / 10);
    const caption = a.standardized ? `Cechy wystandaryzowane, zostawiamy ${fmtInt(k)} z 3 składowych (pełne słupki, reszta przygaszona).` : 'Cechy bez standaryzacji; scena zmniejszona, żeby mieściła cechę o dużym rozrzucie.';
    return cloudScene({ a, t: 1, arrows: 1, chart: { share }, keep: k, shadow: { k, p: 1 }, caption });
  },
  readouts: (_d, env) => {
    const a = sandboxAnalysis(env), k = kOf(env), t = a.truth;
    // przy standaryzacji te same pokazane liczby co w krokach (rozrzut do trzech miejsc, udział z pokazanego rozrzutu)
    const s = a.standardized ? shownOf(a) : null;
    const lam = s ? s.lam : a.values, share = s ? s.share : a.ratios.map((r) => Math.round(r * 1000) / 10), load = s ? s.load[0] : a.loadings[0];
    const kept = s ? s.cum[k - 1] : Math.round(a.ratios.slice(0, k).reduce((x, r) => x + r, 0) * 1000) / 10;
    const out: Readout[] = [];
    if (a.factor < 1) out.push({ label: 'uwaga', text: `Te trzy korelacje nie mogą wystąpić razem (macierz byłaby niemożliwa). Użyto ich skróconych o ten sam czynnik: ${two(a.corr)}.`, strong: true });
    out.push(
      { label: 'rozrzut składowych (z próby)', text: three(lam) },
      { label: 'rozrzut składowych (prawdziwy)', text: three(t.values) },
      { label: 'udział składowych (z próby)', text: share.map(pct1).join(' / ') },
      { label: 'udział składowych (prawdziwy)', text: t.ratios.map(p1).join(' / ') },
      { label: 'przepis 1. składowej (sesje; minuty; strefy)', text: two(a.vectors[0]) },
      { label: 'przepis 2. składowej', text: two(a.vectors[1]) },
      { label: 'ładunki 1. składowej', text: two(load) },
      { label: `zachowany rozrzut przy ${fmtInt(k)} z 3 składowych`, text: pct1(kept), value: kept / 100, tag: 'cienie', strong: true },
    );
    return out;
  },
  intro: `Ustaw trzy korelacje, liczbę graczy i liczbę zostawionych składowych. Sprawdź: wszystkie korelacje na 0 dają trzy udziały po ok. ${fmtInt(EQUAL_SHARE)}%, bo PCA nie ma czego skupiać. Wyłącz standaryzację i zwiększ „Odchylenie minut”: 1. składowa zrobi się prawie samymi minutami. Gdy korelacji nie da się ustawić razem, odczyt „uwaga” mówi, jakich użyto. Inne losowanie: pole „Ziarno” pod sceną.`,
};
