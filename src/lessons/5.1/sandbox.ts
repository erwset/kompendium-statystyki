/**
 * Lekcja 5.1 — piaskownica: udział starego klienta w każdej klasie sprzętu, liczba botów, filtr `czy_test`,
 * wielkość próby (0 = spis pełny) i akcja „losuj 20 prób”. Odczyty: odsetek w Stacji, w operacie, w próbie
 * i rozjazd operatu. Te same trzy pola co w krokach; przy ustawieniach domyślnych — ten sam dzień.
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned, NO_VALUE } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import {
  BOTS,
  OLD_SHARE,
  PCT_DIGITS,
  REPEATS,
  SAMPLE_N,
  STREAM_SAMPLE,
  dayCounts,
  drawDay,
  drawSample,
  rates,
  realRows,
  repeatCrashes,
  sampleCrashes,
  shownPts,
  type Counts,
} from './model';
import { CAM, assemble, pct, stationParts, wierszy } from './scene';
import type { PerHardware } from '../../world';

export interface SandboxState {
  oldShare: PerHardware;
  bots: number;
  filter: boolean;
  /** Wielkość próby; 0 = spis pełny. */
  n: number;
  hardware: Uint8Array;
  crash: Uint8Array;
  old: Uint8Array;
  /** Wiersze tabeli (po filtrze) w próbie; null przy spisie pełnym albo pustej tabeli. */
  sample: Uint32Array | null;
  /** Awarie w kolejnych losowaniach (po akcji „losuj 20 prób”). */
  repeats: number[] | null;
}

export const SAMPLE_VALUES = [0, 100, 200, 500, 1000, 2000, 5000];
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

/** Zliczenia piaskownicy (boty liczone tylko bez filtra). */
export function sandboxCounts(s: SandboxState): Counts {
  return dayCounts(s, s.filter ? 0 : s.bots);
}

/** Wynik próby albo null (spis pełny, pusta tabela). */
export function sandboxSample(s: SandboxState): { n: number; k: number } | null {
  if (!s.sample || s.sample.length === 0) return null;
  return { n: s.sample.length, k: sampleCrashes(s, realRows(s), s.sample) };
}

const sharePct = (v: number): string => fmtPct(v);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'old0', label: 'Stary klient na słabym sprzęcie', kind: 'slider', default: OLD_SHARE[0], min: 0, max: 1, step: 0.05, format: sharePct },
    { id: 'old1', label: 'Stary klient na średnim sprzęcie', kind: 'slider', default: OLD_SHARE[1], min: 0, max: 1, step: 0.05, format: sharePct },
    { id: 'old2', label: 'Stary klient na mocnym sprzęcie', kind: 'slider', default: OLD_SHARE[2], min: 0, max: 1, step: 0.05, format: sharePct },
    { id: 'bots', label: 'Wiersze botów w tabeli', kind: 'slider', default: BOTS, min: 0, max: 1000, step: 50, format: fmtInt },
    { id: 'filter', label: 'Filtr WHERE NOT czy_test', kind: 'toggle', default: false },
    { id: 'n', label: 'Wielkość próby (0 = spis pełny)', kind: 'slider', default: SAMPLE_N, values: SAMPLE_VALUES, format: (v) => (v === 0 ? 'spis pełny' : fmtInt(v)) },
  ],
  intro: `Ustaw, ile sesji starego klienta (bez telemetrii) jest w każdej klasie sprzętu, ile botów wpada do tabeli i jak dużą próbę losujesz. Sprawdź: przy równych udziałach starego klienta we wszystkich klasach i bez botów (albo z filtrem) rozjazd operatu prawie znika, choć brakuje wielu sesji. Większa próba przybliża wynik do tabeli, nie do Stacji. Filtr usuwa boty, ale pustych miejsc nie wypełnia.`,
  init(env) {
    const oldShare: PerHardware = [num(env.params.old0, OLD_SHARE[0]), num(env.params.old1, OLD_SHARE[1]), num(env.params.old2, OLD_SHARE[2])];
    const bots = num(env.params.bots, BOTS);
    const filter = env.params.filter === true;
    const n = num(env.params.n, SAMPLE_N);
    const day = drawDay(env, oldShare);
    const real = realRows(day);
    const rows = real.length + (filter ? 0 : bots);
    const sample = n > 0 && rows > 0 ? drawSample(rows, n, env.rng(STREAM_SAMPLE).fork()) : null;
    return { oldShare, bots, filter, n, ...day, sample, repeats: null };
  },
  view(s, env) {
    const c = sandboxCounts(s);
    const st = sandboxSample(s);
    const frameRate = rates(c).table;
    const census = s.n === 0;
    const reps = s.repeats && st ? s.repeats.map((k) => k / st.n) : null;
    const p = stationParts({
      day: s,
      seed: env.seed,
      counts: c,
      titles: ['Stacja (populacja)', 'tabela sesje (operat)', census ? 'spis pełny' : 'próba z tabeli'],
      revealMissing: true,
      table: true,
      bots: s.bots,
      botsMode: s.bots === 0 ? 'brak' : s.filter ? 'odfiltrowane' : 'w-tabeli',
      sample: st ? { n: st.n, k: st.k, reps, frameRate } : null,
      census,
      bars: [true, true, census ? c.rows > 0 : st !== null],
    });
    return {
      ...assemble(p, CAM),
      caption: census
        ? 'Spis pełny: liczymy każdy wiersz tabeli. Szare klocki w Stacji: sesje bez telemetrii; przerywana kreska: prawda w Stacji.'
        : 'Pomarańczowe: próba z tabeli. Szare klocki w Stacji: sesje bez telemetrii; przerywana kreska: prawda w Stacji, niebieska kreska w pasku próby: wynik całej tabeli.',
    };
  },
  readouts(s): Readout[] {
    const c = sandboxCounts(s);
    const r = rates(c);
    const st = sandboxSample(s);
    const out: Readout[] = [
      { label: 'odsetek awarii w Stacji', text: pct(r.pop), value: r.pop, tag: 'populacja' },
      Number.isFinite(r.table)
        ? { label: 'odsetek awarii w operacie', text: pct(r.table), value: r.table, tag: 'operat' }
        : { label: 'odsetek awarii w operacie', text: `${NO_VALUE} (tabela jest pusta)`, tag: 'operat' },
    ];
    if (s.n === 0) out.push({ label: 'spis pełny', text: Number.isFinite(r.table) ? `${pct(r.table)} (${wierszy(c.rows)})` : NO_VALUE });
    else if (st) out.push({ label: `odsetek awarii w próbie (${wierszy(st.n)})`, text: pct(st.k / st.n), value: st.k / st.n, tag: 'proba' });
    else out.push({ label: 'odsetek awarii w próbie', text: `${NO_VALUE} (nie ma z czego losować)` });
    if (Number.isFinite(r.table)) {
      const d = Math.round((shownPts(r.table) - shownPts(r.pop)) * 100) / 100;
      out.push({ label: 'rozjazd operatu (punkty procentowe)', text: fmtSigned(d, PCT_DIGITS), value: d, strong: true });
    }
    if (s.repeats && st) {
      const all = s.repeats.reduce((a, b) => a + b, 0) / (st.n * s.repeats.length);
      out.push({ label: `${fmtInt(s.repeats.length)} losowań razem`, text: pct(all), value: all, tag: 'powtorki' });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = sandboxCounts(s);
    const r = rates(c);
    if (!Number.isFinite(r.table)) return [];
    const out: LiveFormula[] = [
      {
        result: { label: 'odsetek w operacie', value: r.table, text: pct(r.table), tag: 'operat' },
        expr: [
          { label: 'pasujące wiersze operatu (z awarią)', value: c.realCrash, text: fmtInt(c.realCrash), tag: 'operat-awaria' },
          '/',
          { label: 'wszystkie wiersze operatu', value: c.rows, text: fmtInt(c.rows), tag: 'operat' },
        ],
      },
    ];
    const a = shownPts(r.table);
    const b = shownPts(r.pop);
    const d = Math.round((a - b) * 100) / 100;
    out.push({
      result: { label: 'rozjazd operatu (w punktach procentowych)', value: d, text: fmtSigned(d, PCT_DIGITS) },
      expr: [
        { label: 'odsetek w operacie (w %)', value: a, text: fmtFixed(a, PCT_DIGITS), tag: 'operat' },
        '−',
        { label: 'odsetek w Stacji (w %)', value: b, text: fmtFixed(b, PCT_DIGITS), tag: 'populacja' },
      ],
    });
    const st = sandboxSample(s);
    if (st && s.n > 0) {
      out.push({
        result: { label: 'odsetek w próbie', value: st.k / st.n, text: pct(st.k / st.n), tag: 'proba' },
        expr: [
          { label: 'awarie w próbie', value: st.k, text: fmtInt(st.k), tag: 'proba-awaria' },
          '/',
          { label: 'wiersze próby', value: st.n, text: fmtInt(st.n), tag: 'proba' },
        ],
      });
    }
    return out;
  },
  actions: [
    {
      id: 'powtorki',
      label: `losuj ${fmtInt(REPEATS)} prób`,
      *run(start, env) {
        const real = realRows(start);
        const rows = real.length + (start.filter ? 0 : start.bots);
        const n = start.n > 0 ? Math.min(start.n, rows) : 0;
        if (n === 0) return start;
        // ten sam strumień co krok „proba”: pierwsze rozgałęzienie to pojedyncza próba, drugie — powtórzenia
        const base = env.rng(STREAM_SAMPLE);
        base.fork();
        const rng = base.fork();
        const repeats: number[] = [];
        for (let k = 0; k < REPEATS; k++) {
          repeats.push(...repeatCrashes(start, real, rows, n, 1, rng)); // repeatCrashes sam rozgałęzia rng — jak w kroku
          if (k % 5 === 4 && k < REPEATS - 1) yield { ...start, repeats: [...repeats] };
        }
        return { ...start, repeats };
      },
      progress: (s) => (s.repeats ? s.repeats.length / REPEATS : 0),
    },
  ],
};
