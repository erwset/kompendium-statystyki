/**
 * Lekcja 6.8 — pułapki (sceny płaskie, kamera ortograficzna):
 *   1. „więcej losowań — węższy przedział” — B wygładza i uspokaja granice, liczebność próby zwęża,
 *   2. „bez zwracania, żeby nie dublować” — 40 z 40 bez zwracania to zawsze te same sesje: szerokość zero,
 *   3. „bootstrap działa dla każdych danych” — średnia z 10 sesji: 100 przedziałów z nowych prób, licznik trafień.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { BlockItem, Demo, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { mean, sd } from '../../stats/describe';
import {
  B_VALUES,
  BIG_N,
  COVER_B,
  COVER_TRIES,
  LEVEL,
  N,
  STREAM_BOOT,
  STREAM_SAMPLE,
  T3_N,
  TRUTH,
  bootResults,
  distinctIn,
  drawIndices,
  drawSample,
  measureOf,
  memo,
  percentileInterval,
  type Measure,
} from './model';
import { FLAT, HX0, HX1, MEASURE_TEXT, bracket, flatAxis, flatHist, losowan, minutes, prob, rozneSesje, sesji, type Domain } from './scene';

const DOMAIN: Domain = [4, 22];
const BIN = 0.25;
const x = linearScale(DOMAIN, [HX0, HX1]);
const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);

// ───────────────────────────── 1. liczba losowań a szerokość ─────────────────────────────

const T1_N = [N, BIG_N];
/** Ile razy powtarzamy cały bootstrap (rozrzut granic między powtórzeniami). */
export const T1_REPEATS = 6;
const STREAM_T1 = 21;

export interface RepsState {
  b: number;
  n: number;
  median: number;
  /** Wyniki pierwszego powtórzenia (histogram). */
  results: Float64Array;
  /** Granice z każdego powtórzenia całego bootstrapu. */
  intervals: Array<{ lo: number; hi: number }>;
}

const repsCache = new Map<string, RepsState>();
const coverCache = new Map<string, CoverState>();

const widths = (s: RepsState): number[] => s.intervals.map((iv) => iv.hi - iv.lo);

const repsDemo: Demo<RepsState> = {
  params: [
    { id: 'b', label: 'Liczba losowań B', kind: 'slider', default: 100, values: [...B_VALUES], scale: 'log', format: (v) => losowan(v) },
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: N, values: T1_N, format: (v) => sesji(v) },
  ],
  intro: `Ta sama próba, cały bootstrap powtórzony ${fmtInt(T1_REPEATS)} razy. Pod histogramem — granice z każdego powtórzenia.`,
  init(env) {
    const b = pick(env.params.b, B_VALUES, 100);
    const n = pick(env.params.n, T1_N, N);
    return memo(repsCache, `${env.seed}|${b}|${n}`, () => {
      const sample = drawSample(n, env.rng(STREAM_SAMPLE));
      const parent = env.rng(STREAM_T1);
      let results: Float64Array = new Float64Array(0);
      const intervals: Array<{ lo: number; hi: number }> = [];
      for (let r = 0; r < T1_REPEATS; r++) {
        const res = bootResults(sample, 'median', b, r === 0 ? env.rng(STREAM_BOOT) : parent.fork());
        if (r === 0) results = res;
        const iv = percentileInterval(res, LEVEL);
        intervals.push({ lo: iv.lo, hi: iv.hi });
      }
      return { b, n, median: measureOf(sample, 'median'), results, intervals };
    });
  },
  view(s) {
    const y0 = -1.2;
    const top = 3.4;
    const w = widths(s);
    const lines: LineSeries[] = [];
    s.intervals.forEach((iv, r) => {
      const y = y0 - 1.3 - r * 0.55;
      lines.push({ key: `g${r}`, points: [[x(iv.lo), y, 0.3], [x(iv.hi), y, 0.3]], color: 'orange', width: 3, tags: ['granice'] });
    });
    lines.push({ key: 'mediana', points: [[x(s.median), y0, 0.3], [x(s.median), top + 0.3, 0.3]], color: 'ink', width: 2, dashed: true, tags: ['mediana-proby'] });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [HX0, top + 1.2, 0], text: `${losowan(s.b)} z próby ${sesji(s.n)}: mediany`, style: 'title', anchor: 'left' },
      { key: 'powt', pos: [HX0, y0 - 1.3 - (T1_REPEATS - 1) * 0.55 - 0.7, 0], text: `granice ${fmtInt(LEVEL)}% w ${fmtInt(T1_REPEATS)} powtórzeniach: szerokość od ${minutes(Math.min(...w))} do ${minutes(Math.max(...w))}`, style: 'muted', anchor: 'left', tags: ['granice'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'histogram', shape: 'box', items: flatHist({ id: 'h', values: s.results, domain: DOMAIN, bin: BIN, y0, height: top - y0, color: () => 'orange', tag: 'wyniki', unit: 'min' }) },
        flatAxis('os', DOMAIN, y0, 'mediana losowania (min)'),
        { kind: 'lines', id: 'kreski', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Histogram median z jednego bootstrapu (${losowan(s.b)}). Pomarańczowe kreski pod osią: przedział z każdego z ${fmtInt(T1_REPEATS)} powtórzeń całego bootstrapu.`,
    };
  },
  readouts(s): Readout[] {
    const w = widths(s);
    return [
      { label: `średnia szerokość przedziału (min)`, text: fmtFixed(mean(w), 2), value: mean(w), tag: 'granice', strong: true },
      { label: `rozrzut szerokości między powtórzeniami (odchylenie, min)`, text: fmtFixed(sd(w), 2), value: sd(w), tag: 'granice' },
      { label: 'liczebność próby', text: fmtInt(s.n), value: s.n },
    ];
  },
};

// ───────────────────────────── 2. bez zwracania ─────────────────────────────

const T2_B = 1000;

export interface ReplaceState {
  replace: boolean;
  median: number;
  results: Float64Array;
  distinct: number;
}

const replaceDemo: Demo<ReplaceState> = {
  params: [{ id: 'replace', label: 'Losowanie ze zwracaniem', kind: 'toggle', default: true }],
  intro: `Ta sama próba ${sesji(N)} i ${losowan(T2_B)}. Wyłącz zwracanie.`,
  init(env) {
    const replace = env.params.replace !== false;
    const sample = drawSample(N, env.rng(STREAM_SAMPLE));
    const results = bootResults(sample, 'median', T2_B, env.rng(STREAM_BOOT), replace);
    const first = drawIndices(N, 1, env.rng(STREAM_BOOT), replace);
    return { replace, median: measureOf(sample, 'median'), results, distinct: distinctIn(first, N, 0) };
  },
  view(s) {
    const y0 = -3.2;
    const top = 2.8;
    const iv = percentileInterval(s.results, LEVEL);
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'histogram', shape: 'box', items: flatHist({ id: 'h', values: s.results, domain: DOMAIN, bin: BIN, y0, height: top - y0, color: () => 'orange', tag: 'wyniki', unit: 'min' }) },
        flatAxis('os', DOMAIN, y0, 'mediana losowania (min)'),
        { kind: 'lines', id: 'kreski', series: bracket('przedzial', x(iv.lo), x(iv.hi), top + 0.6, 'orange', 'granice') },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            { key: 'tytul', pos: [HX0, top + 1.5, 0], text: `${losowan(T2_B)} ${s.replace ? 'ze zwracaniem' : 'bez zwracania'}`, style: 'title', anchor: 'left' },
            { key: 'przedzial', pos: [x(iv.hi) + 0.3, top + 0.6, 0.3], text: `szerokość: ${minutes(iv.hi - iv.lo)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['granice'] },
          ],
        },
      ],
      caption: s.replace
        ? `Ze zwracaniem: w pierwszym losowaniu ${rozneSesje(s.distinct)}, mediany losowań się rozchodzą.`
        : `Bez zwracania: każde losowanie to wszystkie ${sesji(N)} w innej kolejności, więc każda mediana wychodzi taka sama.`,
    };
  },
  readouts(s): Readout[] {
    const iv = percentileInterval(s.results, LEVEL);
    return [
      { label: 'różne sesje w pierwszym losowaniu', text: fmtInt(s.distinct), value: s.distinct, tag: 'losowanie' },
      { label: 'szerokość przedziału (min)', text: fmtFixed(iv.hi - iv.lo, 2), value: iv.hi - iv.lo, tag: 'granice', strong: true },
    ];
  },
};

// ───────────────────────────── 3. małe próby ─────────────────────────────

const T3_DOMAIN: Domain = [0, 60];
const xc = linearScale(T3_DOMAIN, [HX0, HX1]);
const T3_N_VALUES = [T3_N, N];
const STREAM_T3 = 23;

export interface CoverState {
  measure: Measure;
  n: number;
  intervals: Array<{ lo: number; hi: number; hit: boolean }>;
}

export const coverHits = (s: CoverState): number => s.intervals.filter((iv) => iv.hit).length;

const coverDemo: Demo<CoverState> = {
  params: [
    { id: 'measure', label: 'Co liczymy', kind: 'choice', default: 'mean', options: (['mean', 'median'] as const).map((m) => ({ value: m, label: MEASURE_TEXT[m].name })) },
    { id: 'n', label: 'Liczebność próby', kind: 'slider', default: T3_N, values: T3_N_VALUES, format: (v) => sesji(v) },
  ],
  intro: `${prob(COVER_TRIES)} z prawdziwego Tarasu; z każdej przedział percentylowy ${fmtInt(LEVEL)}% (${losowan(COVER_B)}). Cienkie kreski objęły prawdę, grube z lampką — chybiły.`,
  init(env) {
    const measure: Measure = env.params.measure === 'median' ? 'median' : 'mean';
    const n = pick(env.params.n, T3_N_VALUES, T3_N);
    const parent = env.rng(STREAM_T3);
    const truth = TRUTH[measure];
    return memo(coverCache, `${env.seed}|${measure}|${n}`, () => {
      const intervals: CoverState['intervals'] = [];
      for (let k = 0; k < COVER_TRIES; k++) {
        const r = parent.fork();
        const iv = percentileInterval(bootResults(drawSample(n, r), measure, COVER_B, r), LEVEL);
        intervals.push({ lo: iv.lo, hi: iv.hi, hit: iv.lo <= truth && truth <= iv.hi });
      }
      return { measure, n, intervals };
    });
  },
  view(s) {
    const truth = TRUTH[s.measure];
    const y0 = -4.6;
    const pitch = 0.095;
    const lines: LineSeries[] = s.intervals.map((iv, k) => ({
      key: `p${k}`,
      points: [[xc(Math.min(iv.lo, T3_DOMAIN[1])), y0 + 0.4 + k * pitch, 0.2], [xc(Math.min(iv.hi, T3_DOMAIN[1])), y0 + 0.4 + k * pitch, 0.2]],
      color: 'orange',
      width: iv.hit ? 1 : 2.5,
      opacity: iv.hit ? 0.45 : 1,
      tags: [iv.hit ? 'trafienie' : 'chybienie'],
    }));
    const top = y0 + 0.4 + COVER_TRIES * pitch;
    lines.push({ key: 'prawda', points: [[xc(truth), y0, 0.3], [xc(truth), top + 0.2, 0.3]], color: 'neutral', width: 2.5, dashed: true, tags: ['prawda'] });
    const lamps: BlockItem[] = s.intervals.map((iv, k) => ({
      key: `l${k}`,
      pos: [HX1 + 0.35, y0 + 0.4 + k * pitch, 0.2],
      size: 0.12,
      color: 'orange',
      opacity: iv.hit ? 0 : 1,
      glow: !iv.hit,
      tags: ['chybienie'],
    }));
    const hits = coverHits(s);
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: 0.16 },
        flatAxis('os', T3_DOMAIN, y0, `${MEASURE_TEXT[s.measure].name} długości sesji (min)`, 7),
        { kind: 'lines', id: 'kreski', series: lines },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            { key: 'tytul', pos: [HX0, top + 0.9, 0], text: `${prob(COVER_TRIES)} po ${sesji(s.n)}: objęło prawdę ${fmtInt(hits)} z ${fmtInt(COVER_TRIES)}`, style: 'title', anchor: 'left' },
            { key: 'prawda', pos: [xc(truth) + 0.2, top + 0.2, 0.3], text: `prawda: ${minutes(truth, 1)}`, style: 'value', color: 'neutral', anchor: 'left', tags: ['prawda'] },
          ],
        },
      ],
      caption: `Każda pozioma kreska to przedział z jednej nowej próby ${sesji(s.n)}. Szara przerywana: prawdziwa ${MEASURE_TEXT[s.measure].name}, znana tylko generatorowi.`,
    };
  },
  readouts(s): Readout[] {
    const k = coverHits(s);
    return [
      { label: 'przedziały, które objęły prawdę', text: `${fmtInt(k)} z ${fmtInt(COVER_TRIES)}`, value: k, tag: 'trafienie', strong: true },
      { label: 'obiecane', text: `${fmtInt(LEVEL)} z ${fmtInt(COVER_TRIES)}`, value: LEVEL },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '6.8-t1',
    title: 'Więcej losowań nie zwęża przedziału',
    claim: `„Zrobię ${losowan(100_000)} zamiast ${fmtInt(1000)}, to wynik będzie dokładniejszy.”`,
    body: `Liczba losowań B tylko wygładza histogram i uspokaja granice: przy małym B granice skaczą między powtórzeniami całego bootstrapu, przy dużym stoją w miejscu. Szerokość przedziału zależy od czegoś innego — od liczby sesji w próbie. Bootstrap nie dodaje danych: każde losowanie składa się z tych samych ${sesji(N)}. Więcej losowań opisuje niepewność dokładniej, ale jej nie zmniejsza.`,
    watch: `Przełącz B ze ${fmtInt(100)} na ${fmtInt(10_000)}: średnia szerokość prawie stoi, maleje tylko rozrzut granic między powtórzeniami. Potem przestaw liczebność z ${fmtInt(N)} na ${fmtInt(BIG_N)} — przedział kurczy się mniej więcej ${krotnie(Math.sqrt(BIG_N / N))}.`,
    demo: repsDemo,
    fix: { lessonId: '6.1', text: 'rozkład z prób: ta sama pułapka dla maszyny prób' },
  },
  {
    id: '6.8-t2',
    title: 'Bez zwracania nie ma rozrzutu',
    claim: '„Losuję bez zwracania, żeby nie dublować sesji.”',
    body: `Powtórki wyglądają na błąd, ale to one robią całą robotę. ${fmtInt(N)} z ${fmtInt(N)} bez zwracania to zawsze te same ${sesji(N)} w innej kolejności: mediana się nie zmienia, a przedział ma szerokość zero. Losowanie ze zwracaniem udaje losowanie z dużej populacji, w której każda sesja ma wiele kopii — tylko wtedy kolejne próby się różnią.`,
    watch: 'Wyłącz zwracanie: wszystkie klocki lądują w jednym koszyku, a szerokość spada do zera. Odczytaj też, ile różnych sesji ma pierwsze losowanie w obu wersjach.',
    demo: replaceDemo,
    fix: { lessonId: '5.3', text: 'losowanie ze zwracaniem i bez' },
  },
  {
    id: '6.8-t3',
    title: 'Bootstrap też ma założenia',
    claim: '„Bootstrap nie zakłada dzwonu, więc nie zakłada niczego — działa dla każdych danych.”',
    body: `Bootstrap zakłada dwie rzeczy. Po pierwsze, że sesje są od siebie niezależne: klatki albo próbki z kilku sesji trzeba losować całymi sesjami. Po drugie, że próba dobrze oddaje populację. Przy bardzo małej próbie długi ogon długości sesji rzadko do niej trafia, więc losowania z próby nie widzą, jak bardzo średnia potrafi skoczyć — przedział wychodzi za wąski. Podobnie chybia przy maksimum: żadne losowanie nie da wartości większej niż największa sesja w próbie.`,
    watch: `${prob(COVER_TRIES)} po ${sesji(T3_N)}, średnia: policz grube kreski z lampką (chybione) i porównaj z obiecanymi ${fmtInt((COVER_TRIES * (100 - LEVEL)) / 100)} na ${fmtInt(COVER_TRIES)}. Potem przełącz na medianę albo ${fmtInt(N)} sesji.`,
    demo: coverDemo,
    fix: { lessonId: '6.9', text: 'bootstrap dla danych zależnych i kiedy bootstrap zawodzi' },
  },
];

/** Do testów. */
export const _demos = { repsDemo, replaceDemo, coverDemo };
