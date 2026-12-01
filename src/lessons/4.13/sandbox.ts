/**
 * Lekcja 4.13 — piaskownica: źródło z lampek, zakres (mały albo duży), cztery przepisy i histogram losowań.
 * Liczby źródeł każdej wartości są dokładne (model.ts); histogram losuje env.rng.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Color, Demo, Readout } from '../../engine/types';
import { HIST_BINS, METHODS, STREAM_SANDBOX, TWO31, assignment, drawHistogram, rejection, sourceCount, sourceCounts, split, type DrawHist, type Method } from './model';
import { countLegend, fanScene, fmtRatio } from './scene';

export const METHOD_LABELS: Record<Method, string> = {
  reszta: 'reszta: liczba % n',
  mnozenie: 'mnożenie: część całkowita z (ułamek × n)',
  zaokr: 'zaokrąglanie: round(ułamek × (n − 1))',
  odrzucanie: 'odrzucanie',
};
export const BIG_RANGES = [100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 500_000_000, 1_000_000_000, 1_500_000_000, TWO31];
const EXACT_MAX = 10_000;

interface SandboxState { bits: number; n: number; method: Method; hist: DrawHist; min: number; max: number; approx: boolean; counts: number[] | null }

/** Najmniejsza i największa liczba źródeł na wartość; przy zaokrąglaniu i ogromnym zakresie środek tylko w przybliżeniu. */
function countRange(method: Method, size: number, n: number): { min: number; max: number; approx: boolean; counts: number[] | null } {
  if (n <= EXACT_MAX) {
    const counts = n <= HIST_BINS ? sourceCounts(method, size, n) : Array.from({ length: n }, (_, v) => sourceCount(method, size, n, v));
    return { min: Math.min(...counts), max: Math.max(...counts), approx: false, counts: n <= HIST_BINS ? counts : null };
  }
  const sp = split(size, n);
  if (method === 'reszta') return { min: sp.full, max: sp.full + (sp.rest > 0 ? 1 : 0), approx: false, counts: null };
  if (method === 'odrzucanie') return { min: sp.full, max: sp.full, approx: false, counts: null };
  if (method === 'mnozenie') return { min: sp.full, max: sp.full + (sp.rest > 0 ? 1 : 0), approx: false, counts: null };
  const ends = [sourceCount(method, size, n, 0), sourceCount(method, size, n, n - 1)], mid = size / (n - 1);
  return { min: Math.min(...ends, Math.floor(mid)), max: Math.max(...ends, Math.ceil(mid)), approx: true, counts: null };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'lampki', label: 'Lampki źródła', kind: 'slider', default: 3, min: 3, max: 32, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Zakres n', kind: 'slider', default: 3, min: 2, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'duzy', label: 'Duży zakres (zamiast suwaka „Zakres n”)', kind: 'toggle', default: false },
    { id: 'nDuzy', label: 'Duży zakres n', kind: 'slider', default: 1_500_000_000, values: BIG_RANGES, format: (v) => fmtInt(v) },
    { id: 'losowania', label: 'Liczba losowań', kind: 'slider', default: 10_000, min: 100, max: 100_000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'metoda', label: 'Przepis', kind: 'choice', default: 'reszta', options: METHODS.map((m) => ({ value: m, label: METHOD_LABELS[m] })) },
  ],
  init: (env) => {
    const bits = Number(env.params.lampki), n = env.params.duzy ? Number(env.params.nDuzy) : Number(env.params.n);
    const method = String(env.params.metoda) as Method, size = 2 ** bits;
    const bins = Math.min(n, HIST_BINS), results = Math.round(Number(env.params.losowania));
    return { bits, n, method, hist: drawHistogram(env.rng(STREAM_SANDBOX), method, bits, n, results, bins), ...countRange(method, size, n) };
  },
  view: (s) => {
    const size = 2 ** s.bits, small = s.n <= HIST_BINS, bins = s.hist.counts.length;
    const fair = s.hist.results / bins, sp = split(size, s.n);
    const extra: boolean[] = small && s.counts
      ? s.counts.map((c) => c > s.min)
      : s.hist.counts.map((_, k) => s.method === 'reszta' && sp.full > 0 && sp.rest > 0 && Math.ceil((k * s.n) / bins) < sp.rest);
    const legend: Array<{ text: string; color: Color }> = small && s.counts ? countLegend(s.counts) : [{ text: `koszyki po ok. ${fmtInt(s.n / bins)} wartości`, color: 'blue' }];
    return fanScene({
      size, n: bins, names: small ? undefined : s.hist.counts.map(() => ''),
      target: small && size <= 256 ? assignment(s.method, size, s.n) : undefined,
      bars: s.hist.counts, barMax: Math.max(fair * 1.4, ...s.hist.counts, 1), extra,
      fair: s.hist.results > 0 ? fair : undefined, fairText: small ? `uczciwie: ${fmtInt(fair)}` : 'uczciwie', legend,
      reject: s.method === 'odrzucanie' && small && size <= 256 && sp.full > 0,
      caption: s.hist.results === 0
        ? 'Źródło ma mniej możliwości niż zakres: odrzucanie nie ma czego przyjąć.'
        : `Słupki: ${fmtInt(s.hist.results)} losowań. Pomarańczowe: wartości z większą liczbą źródeł. Kreska: uczciwy udział.`,
    });
  },
  readouts: (s) => {
    const size = 2 ** s.bits, sp = split(size, s.n), out: Readout[] = [
      { label: 'rozpisanie źródła', text: `${fmtInt(size)} = ${fmtInt(s.n)} × ${fmtInt(sp.full)} + ${fmtInt(sp.rest)}` },
      { label: 'źródła na wartość', text: s.min === s.max ? `każda po ${fmtInt(s.min)}` : `od ${fmtInt(s.min)} do ${fmtInt(s.max)}${s.approx ? ' (środek w przybliżeniu)' : ''}` },
    ];
    if (s.min === 0) out.push({ label: 'najczęstsza / najrzadsza', text: 'część wartości nie wypada wcale' });
    else {
      const r = s.max / s.min;
      out.push({ label: 'najczęstsza / najrzadsza', text: `${s.approx ? 'ok. ' : ''}${fmtRatio(r)}`, value: s.approx ? undefined : r, strong: true });
    }
    if (s.method === 'odrzucanie') {
      const rj = rejection(size, s.n);
      if (rj.limit === 0) out.push({ label: 'granica', text: '0: źródło mniejsze niż zakres' });
      else {
        out.push({ label: 'granica', text: fmtInt(rj.limit), value: rj.limit });
        out.push({ label: 'szansa odrzucenia', text: fmtPct(rj.rejectChance, 1), value: rj.rejectChance });
        out.push({ label: 'średnio losowań na wynik', text: fmtNum(rj.meanDraws, 3), value: rj.meanDraws });
        out.push({ label: 'w tym losowaniu', text: `${fmtNum(s.hist.draws / s.hist.results, 3)} losowania na wynik` });
      }
    }
    return out;
  },
  intro: `Ustaw lampki źródła i zakres, wybierz przepis. Słupki pokazują losowania, kolor: czy wartość ma więcej źródeł. Przełącznik „Duży zakres” bierze zakres z drugiego suwaka (do ${fmtInt(TWO31)}). Ustaw wtedy też lampki źródła na 31 albo 32, żeby zobaczyć tabelę z pytania lekcji. Pole „Ziarno” pod sceną losuje od nowa.`,
};
