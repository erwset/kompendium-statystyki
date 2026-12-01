/**
 * Lekcja 3.7 — piaskownica: liczba startów n w dniu (10…2000, log), udział Holu (0…0,8; reszta stref po równo),
 * liczba dni (100…2000), ziarno. Odczyty: średnie i odchylenia ze wzoru i z danych (Hol i Arena), korelacja
 * Hol–Arena (wzór / dane), odsetek dni z którąkolwiek strefą poza ±2 odchylenia.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { ARENA, HOL, PROBS, SB_DAYS, SB_N, SB_SHARE, STREAM_SB, ZONE_NAMES, corrOf, dataCorr, daysAnyOutside, drawDays, meanOf, round, sdOf, zoneShares, zoneStats } from './model';
import { type Box, CAM, SDK, LEFT, LEGEND_Y, STEP_BOXES, TITLE_Y, binsFor, dni, f2, histActors, histTop, p4, startow, term, zoneBins } from './scene';

export interface SandboxState {
  n: number;
  share: number;
  days: number;
  counts: Int32Array;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const BOXES: Box[] = STEP_BOXES.map((b) => ({ ...b, y0: -8.3, h: 13.4 }));
/** Udziały Holu na suwaku: siatka co 0,01 plus 1/3 (jak na Stacji). */
const SHARES = [...Array.from({ length: Math.round((SB_SHARE.max - SB_SHARE.min) / SB_SHARE.step) + 1 }, (_, i) => round(SB_SHARE.min + i * SB_SHARE.step, 2)), PROBS[HOL]].sort((a, b) => a - b);
/** Szansa jako napis: ułamek szóstych, gdy nie mieści się w czterech miejscach (1/3, 1/6…), inaczej liczba. */
export function shareText(v: number): string {
  if (Math.abs(round(v, 4) - v) < 1e-12) return fmtNum(v, 4);
  const k = Math.round(v * 6);
  return k % 2 === 0 ? `${fmtInt(k / 2)}/3` : `${fmtInt(k)}/6`;
}
/** Udział Holu na suwaku i w tytule: dwa miejsca albo ułamek. */
const holText = (v: number): string => (Math.abs(round(v, 2) - v) < 1e-12 ? fmtFixed(v, 2) : shareText(v));
/** Wartość pokazana we wzorze: dokładna dla ułamka, inaczej z czterema miejscami. */
const shown = (v: number): number => (Math.abs(round(v, 4) - v) < 1e-12 ? round(v, 4) : v);
const nearest = (xs: number[], v: number): number => xs.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), xs[0]);

/** Krok osi: 1, 2, 5 × 10^k, tak żeby było ok. trzech podpisów. */
function tickStep(span: number): number {
  const raw = Math.max(1, span / 3);
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
}

export const sbProbs = (s: SandboxState): number[] => zoneShares(s.share);

function view(s: SandboxState): SceneSpec {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < s.counts.length; i++) {
    lo = Math.min(lo, s.counts[i]);
    hi = Math.max(hi, s.counts[i]);
  }
  const bins = binsFor(lo, hi, 45);
  const probs = sbProbs(s);
  const heights = ZONE_NAMES.map((_, z) => zoneBins(s.counts, z, bins, s.days));
  const outline = { days: s.days, n: s.n, probs };
  const h = histActors(BOXES, {
    bins,
    heights,
    top: histTop(heights, outline, bins),
    outline,
    markers: probs.map((p, z) => ({ z, value: meanOf(s.n, p), dashed: true, tag: 'srednia' })),
    titles: ZONE_NAMES.map((n, z) => `${n} ${z === HOL ? holText(probs[z]) : shareText(probs[z])}`),
    tickStep: tickStep(bins.nb * bins.bw),
  });
  const labels: LabelItem[] = [
    ...h.labels,
    { key: 'tytul', pos: [LEFT, TITLE_Y, 0], text: `${dni(s.days)} po ${startow(s.n)}`, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [LEFT, LEGEND_Y, 0], text: 'w tytule: szansa strefy · klocki: dni · obrys: dwumianowy · kreska: średnia ze wzoru', style: 'muted', anchor: 'left' },
    { key: 'stopka', pos: [LEFT, -9.75, 0], text: 'oś pozioma: starty w strefie w dniu (wspólna dla pięciu stref) · wysokość: liczba dni', style: 'muted', anchor: 'left' },
  ];
  return { camera: CAM, actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }], caption: 'Pięć histogramów: liczba startów w każdej strefie w kolejnych dniach. Obrys: rozkład dwumianowy tej strefy.' };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Starty w dniu n', kind: 'slider', default: 120, values: SB_N, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'udzial', label: 'Udział Holu (reszta po równo)', kind: 'slider', default: PROBS[HOL], values: SHARES, format: holText },
    { id: 'dni', label: 'Liczba dni', kind: 'slider', default: 1000, values: SB_DAYS, scale: 'log', format: (v) => fmtInt(v) },
  ],
  intro: `Maszyna z kroków bez animacji: każdego dnia n startów rozdzielonych między pięć stref. Sprawdź trzy rzeczy: jak szerokość histogramów rośnie z n wolniej niż ich położenie; co dzieje się z korelacją Hol–Arena, gdy Hol dostaje coraz większy udział; ile dni z którąkolwiek strefą poza ±${SDK} odchylenia wypada przy różnych n.`,
  init(env) {
    const n = nearest(SB_N, num(env.params.n, 120));
    const share = nearest(SHARES, num(env.params.udzial, PROBS[HOL]));
    const days = nearest(SB_DAYS, num(env.params.dni, 1000));
    return { n, share, days, counts: drawDays(env.rng(STREAM_SB), days, n, zoneShares(share)) };
  },
  view,
  readouts(s): Readout[] {
    const probs = sbProbs(s);
    const st = zoneStats(s.counts);
    const out: Readout[] = [];
    for (const z of [HOL, ARENA]) {
      const m = meanOf(s.n, probs[z]);
      const sd = sdOf(s.n, probs[z]);
      out.push(
        { label: `${ZONE_NAMES[z]}: średnia ze wzoru`, text: f2(m), value: round(m, 2), tag: 'srednia' },
        { label: `${ZONE_NAMES[z]}: średnia z danych`, text: f2(st[z].mean), value: round(st[z].mean, 2) },
        { label: `${ZONE_NAMES[z]}: odchylenie ze wzoru`, text: f2(sd), value: round(sd, 2) },
        { label: `${ZONE_NAMES[z]}: odchylenie z danych`, text: f2(st[z].sd), value: round(st[z].sd, 2) },
      );
    }
    const c = dataCorr(s.counts);
    const cf = corrOf(probs[HOL], probs[ARENA]);
    out.push({ label: 'korelacja Hol–Arena ze wzoru', text: f2(cf) === '−0,00' ? '0,00' : f2(cf), value: round(cf, 2) === 0 ? 0 : round(cf, 2), tag: 'korelacja' });
    out.push(Number.isFinite(c) ? { label: 'korelacja Hol–Arena z danych', text: f2(c), value: round(c, 2), strong: true } : { label: 'korelacja Hol–Arena z danych', text: '— (jedna ze stref ma stałą liczbę startów)' });
    const x = daysAnyOutside(s.counts, s.n, probs);
    out.push({ label: `odsetek dni z którąkolwiek strefą poza ±${SDK} odchylenia — z danych`, text: fmtFixed(x / s.days, 3), value: round(x / s.days, 3), tag: 'alarm', strong: true });
    return out;
  },
  formulas(s): LiveFormula[] {
    const probs = sbProbs(s);
    const pH = shown(probs[HOL]);
    const pO = shown(probs[ARENA]);
    const out: LiveFormula[] = [
      { result: term('średnia w Holu', s.n * pH, f2(s.n * pH), 'srednia'), expr: [term('starty w dniu n', s.n, fmtInt(s.n)), '×', term('udział Holu', pH, shareText(pH))] },
      { result: term('odchylenie w Holu', Math.sqrt(s.n * pH * (1 - pH)), f2(Math.sqrt(s.n * pH * (1 - pH)))), expr: ['pierwiastek z (', term('n', s.n, fmtInt(s.n)), '×', term('udział Holu', pH, shareText(pH)), '×', term('(1 − udział)', shown(1 - pH), shareText(1 - pH)), ')'] },
      { result: term('średnia w każdej innej strefie', s.n * pO, f2(s.n * pO), 'srednia'), expr: [term('n', s.n, fmtInt(s.n)), '×', term('szansa innej strefy', pO, shareText(pO))] },
    ];
    if (pH > 0 && pO > 0) {
      const num1 = round(pH * pO, 4);
      const den = round((1 - pH) * (1 - pO), 4);
      out.push({ result: term('korelacja Hol–Arena ze wzoru', -Math.sqrt(num1 / den), f2(-Math.sqrt(num1 / den)), 'korelacja'), expr: ['−', 'pierwiastek z (', term('iloczyn szans Holu i Areny', num1, p4(num1)), '/', term('iloczyn (1 − szansa) dla Holu i Areny', den, p4(den)), ')'] });
    }
    return out;
  },
};

