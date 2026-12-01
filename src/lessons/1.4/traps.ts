/**
 * Lekcja 1.4 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „w średnia ± jedno odchylenie mieści się 68% danych” — 1000 czasów ładowania z długim ogonem
 *      (przełącznik „dzwon”: czasy bez ogona, rozkład normalny),
 *   2. „numpy i pandas dają to samo odchylenie” — dzielenie przez liczbę i przez liczbę − 1.
 * Liczby w treści to prawda o świecie generatora (bez losowania, „ok.”); pokaz liczy z bieżącego losowania.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { BlockItem, Demo, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import {
  HOL,
  LOAD_MEDIAN_S,
  LOAD_SIGMA,
  LOAD_TRUE_MEAN,
  LOAD_TRUE_SD,
  K2,
  N_BIG,
  RULE_PCT,
  STREAM_TRAP1,
  STREAM_TRAP2,
  countIn,
  drawBellLoadTimes,
  drawFrameTimes,
  drawLoadTimes,
  spreadOf,
} from './model';
import { TRAP_VIEW, TRACK, fx, histogramScene, sesji, withUnit, xOf, type Track } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const round2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────────────────────── 1. reguła 68% ─────────────────────────────

/** Prawda o świecie generatora: jaka część czasów ładowania leży w średnia ± odchylenie. */
const lnCdf = (x: number): number => (x <= 0 ? 0 : normalCdf((Math.log(x) - Math.log(LOAD_MEDIAN_S)) / LOAD_SIGMA));
export const TRUE_SHARE_TAIL = lnCdf(LOAD_TRUE_MEAN + LOAD_TRUE_SD) - lnCdf(LOAD_TRUE_MEAN - LOAD_TRUE_SD);
export const TRUE_SHARE_BELL = normalCdf(1) - normalCdf(-1);
export const TRUE_LOW2 = LOAD_TRUE_MEAN - K2 * LOAD_TRUE_SD;

interface RuleState {
  bell: boolean;
  values: number[];
}

/** Liczby pokazu 1: średnia, odchylenie (oba do 0,01 s, jak na ekranie), część w przedziale, dolny koniec ± 2. */
export function ruleNumbers(values: readonly number[]) {
  const s = spreadOf(values);
  const m = round2(s.mean);
  const sd = round2(s.sd);
  const inside = countIn(values, m - sd, m + sd);
  return { m, sd, inside, share: inside / values.length, low2: round2(m - K2 * sd) };
}

const RULE_BINS = 50;
const LOAD_TRACK: Track = { d0: -5, d1: 20, x0: -7, x1: 9.6, unit: 's' };

const ruleDemo: Demo<RuleState> = {
  params: [
    {
      id: 'ksztalt',
      label: 'Kształt danych',
      kind: 'choice',
      default: 'ogon',
      options: [
        { value: 'ogon', label: 'czasy ładowania (długi ogon)' },
        { value: 'dzwon', label: 'dzwon (czasy bez ogona)' },
      ],
    },
  ],
  intro: `${sesji(N_BIG)} z generatora. Niebieska klamra: średnia ± odchylenie; pomarańczowa: średnia ± ${fmtInt(K2)} odchylenia. Porównaj odsetek sesji w niebieskiej klamrze przy obu kształtach.`,
  init(env) {
    const bell = env.params.ksztalt === 'dzwon';
    const r = env.rng(STREAM_TRAP1);
    return { bell, values: bell ? drawBellLoadTimes(r, N_BIG) : drawLoadTimes(r, N_BIG) };
  },
  view(st): SceneSpec {
    const k = ruleNumbers(st.values);
    return histogramScene(
      st.values,
      {
        view: TRAP_VIEW,
        track: LOAD_TRACK,
        y0: -4.9,
        y1: 5.9,
        bins: RULE_BINS,
        title: st.bell ? `${sesji(N_BIG)}: czasy ładowania w kształcie dzwonu` : `${sesji(N_BIG)}: czasy ładowania z długim ogonem`,
        intervals: [
          { key: 'jedno', lo: k.m - k.sd, hi: k.m + k.sd, label: `średnia ± odchylenie: ${fmtPct(k.share)} sesji`, color: 'blue' },
          { key: 'dwa', lo: k.m - K2 * k.sd, hi: k.m + K2 * k.sd, label: `średnia − ${fmtInt(K2)} odchylenia = ${withUnit(k.low2, 's')}`, color: 'orange' },
        ],
        mean: k.m,
        meanLabel: `średnia ${withUnit(k.m, 's')}`,
        axisTitle: 'czas ładowania (s)',
      },
      `Słupki: liczba sesji w koszykach po ${withUnit((LOAD_TRACK.d1 - LOAD_TRACK.d0) / RULE_BINS, 's')}. ` + (st.bell ? 'Dzwon: słupki symetryczne wokół średniej.' : 'Długi ogon w prawo. Pomarańczowa klamra zaczyna się poniżej zera, choć ujemnych czasów ładowania nie ma.'),
    );
  },
  readouts(st): Readout[] {
    const k = ruleNumbers(st.values);
    return [
      { label: 'średnia (s)', text: fx(k.m), value: k.m, tag: 'srednia' },
      { label: 'odchylenie standardowe (s)', text: fx(k.sd), value: k.sd, tag: 'jedno' },
      { label: 'sesje w średnia ± odchylenie', text: `${fmtInt(k.inside)} z ${fmtInt(st.values.length)} (${fmtPct(k.share)}); reguła mówi ${fmtInt(RULE_PCT)}%`, tag: 'jedno', strong: true },
      { label: `średnia − ${fmtInt(K2)} odchylenia (s)`, text: fx(k.low2), value: k.low2, tag: 'dwa', strong: !st.bell },
    ];
  },
  formulas(st): LiveFormula[] {
    const k = ruleNumbers(st.values);
    const t = (label: string, value: number, d = 2, tag?: string) => ({ label, value, text: fx(value, d), ...(tag ? { tag } : {}) });
    return [
      { result: t('dolny koniec przedziału (s)', round2(k.m - k.sd), 2, 'jedno'), expr: [t('średnia', k.m, 2, 'srednia'), '−', t('odchylenie', k.sd, 2, 'jedno')] },
      { result: t('górny koniec przedziału (s)', round2(k.m + k.sd), 2, 'jedno'), expr: [t('średnia', k.m, 2, 'srednia'), '+', t('odchylenie', k.sd, 2, 'jedno')] },
      { result: t('odsetek sesji w przedziale (%)', round2((100 * k.inside) / st.values.length), 1, 'jedno'), expr: ['100', '×', t('sesje w przedziale', k.inside, 0, 'jedno'), '/', t('liczba sesji', st.values.length, 0)] },
    ];
  },
};

// ───────────────────────────── 2. numpy a pandas ─────────────────────────────

export const N2_VALUES = [5, 10, 20, 50, 100, 1000];

interface DdofState {
  values: number[];
  lesson: boolean;
}

/** Liczby pokazu 2 liczone z pokazanej sumy kwadratów (do 0,01). */
export function ddofNumbers(values: readonly number[]) {
  const s = spreadOf(values);
  const sumSq = round2(s.sumSq);
  const np = Math.sqrt(sumSq / s.n);
  const pd = Math.sqrt(sumSq / (s.n - 1));
  return { s, sumSq, np, pd, ratio: Math.sqrt(s.n / (s.n - 1)) };
}

const f3 = (x: number): string => fmtFixed(x, 3);

const ddofDemo: Demo<DdofState> = {
  params: [{ id: 'n', label: 'Liczba sesji', kind: 'slider', default: N2_VALUES[0], values: N2_VALUES, scale: 'log', format: (v) => fmtInt(v), help: `Przy ${fmtInt(N2_VALUES[0])} — zestaw Holu z lekcji, przy większych liczbach — czasy klatki z generatora.` }],
  intro: 'Te same dane, dwa dzielniki. Przesuń liczbę sesji i patrz, jak maleje różnica między odcinkami.',
  init(env) {
    const n = num(env.params.n, N2_VALUES[0]);
    const lesson = n <= HOL.length;
    return { lesson, values: lesson ? [...HOL] : drawFrameTimes(env.rng(STREAM_TRAP2), n) };
  },
  view(st): SceneSpec {
    const k = ddofNumbers(st.values);
    const tr: Track = TRACK;
    const y = -4.2;
    const dots: BlockItem[] = st.values.map((v, i) => ({
      key: `s${i}`,
      pos: [xOf(tr, Math.min(tr.d1, v)), y + 0.35 + (((i * 0.6180339887) % 1) * (st.values.length > 10 ? 2.4 : 0)), 0.2],
      size: st.values.length > 100 ? 0.14 : 0.3,
      color: 'blue',
      opacity: st.values.length > 100 ? 0.6 : 1,
      tags: ['sesje'],
      info: `sesja ${fmtInt(i + 1)}: ${withUnit(v, 'ms', 1)}`,
    }));
    const xm = xOf(tr, k.s.mean);
    const bar = (key: string, yy: number, sd: number, color: 'blue' | 'orange'): LineSeries => ({
      key,
      points: [
        [xOf(tr, k.s.mean - sd), yy - 0.15, 0.3],
        [xOf(tr, k.s.mean - sd), yy, 0.3],
        [xOf(tr, k.s.mean + sd), yy, 0.3],
        [xOf(tr, k.s.mean + sd), yy - 0.15, 0.3],
      ] as Vec3[],
      color,
      width: 3,
      tags: [key],
    });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [1.3, 6.3, 0], text: st.lesson ? `zestaw Holu: ${sesji(st.values.length)}` : `${sesji(st.values.length)} z generatora`, style: 'title', keepLit: true },
      { key: 'numpy', pos: [xm, 1.85, 0.3], text: `numpy.std (dzieli przez liczbę): ± ${f3(k.np)} ms`, color: 'blue', tags: ['numpy'] },
      { key: 'pandas', pos: [xm, 3.95, 0.3], text: `pandas std (dzieli przez liczbę − 1): ± ${f3(k.pd)} ms`, color: 'orange', tags: ['pandas'] },
      { key: 'srednia', pos: [xm + 0.35, y - 1.35, 0.3], text: `średnia ${withUnit(k.s.mean, 'ms')}`, style: 'muted', anchor: 'left', tags: ['srednia'] },
      { key: 'os', pos: [tr.x1, y - 1.35, 0], text: 'czas klatki (ms)', style: 'muted', anchor: 'right' },
    ];
    return {
      camera: TRAP_VIEW.cam,
      actors: [
        { kind: 'axis', id: 'os-x', from: [tr.x0, y, 0], to: [tr.x1, y, 0], ticks: axisTicks([tr.d0, tr.d1], 7, (v) => fx(v, 1)) },
        { kind: 'blocks', id: 'sesje', shape: 'sphere', items: dots },
        { kind: 'lines', id: 'odcinki', series: [bar('numpy', 1.4, k.np, 'blue'), bar('pandas', 3.5, k.pd, 'orange')] },
        {
          kind: 'lines',
          id: 'srednia',
          series: [
            {
              key: 'trojkat',
              points: [
                [xm, y - 1.1, 0.3],
                [xm + 0.24, y - 1.5, 0.3],
                [xm - 0.24, y - 1.5, 0.3],
                [xm, y - 1.1, 0.3],
              ],
              color: 'accent',
              width: 3,
              tags: ['srednia'],
            },
          ],
        },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Kropki to sesje. Dwie klamry wokół średniej: odchylenie z numpy (niebieska) i z pandas (pomarańczowa).',
    };
  },
  readouts(st): Readout[] {
    const k = ddofNumbers(st.values);
    return [
      { label: 'numpy.std(x) (ms)', text: f3(k.np), value: k.np, tag: 'numpy' },
      { label: 'pandas Series.std() (ms)', text: f3(k.pd), value: k.pd, tag: 'pandas' },
      { label: 'pandas większe o (%)', text: fmtFixed(100 * (k.ratio - 1), 2), value: 100 * (k.ratio - 1), strong: true },
    ];
  },
  formulas(st): LiveFormula[] {
    const k = ddofNumbers(st.values);
    const n = k.s.n;
    const sumT = { label: 'suma kwadratów odchyleń', value: k.sumSq, text: fx(k.sumSq), tag: 'sesje' };
    const nT = { label: 'liczba sesji', value: n, text: fmtInt(n) };
    return [
      { result: { label: 'odchylenie numpy', value: k.np, text: f3(k.np), tag: 'numpy' }, expr: ['pierwiastek z (', sumT, '/', nT, ')'] },
      { result: { label: 'odchylenie pandas', value: k.pd, text: f3(k.pd), tag: 'pandas' }, expr: ['pierwiastek z (', sumT, '/', '(', nT, '−', '1', ')', ')'] },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const HOL_DDOF = ddofNumbers(HOL);
const BIG_RATIO = Math.sqrt(N_BIG / (N_BIG - 1));

export const traps: Trap[] = [
  {
    id: '1.4-t1',
    title: `Reguła ${fmtInt(RULE_PCT)}% przy długim ogonie`,
    claim: `„W przedziale średnia ± jedno odchylenie mieści się ${fmtInt(RULE_PCT)}% danych.”`,
    body: `Kusi, bo to popularna reguła i często się sprawdza. Ale dotyczy danych w kształcie dzwonu: symetrycznych, z jednym garbem. Czasy ładowania mają [[długi ogon]]: rzadkie, bardzo długie ładowania podnoszą średnią i mocno podnoszą odchylenie. W świecie generatora (mediana ${withUnit(LOAD_MEDIAN_S, 's')}) średnia wynosi ok. ${withUnit(LOAD_TRUE_MEAN, 's', 1)}, odchylenie ok. ${withUnit(LOAD_TRUE_SD, 's', 1)}, a w przedziale średnia ± odchylenie leży ok. ${fmtPct(TRUE_SHARE_TAIL)} sesji, nie ${fmtInt(RULE_PCT)}%. Średnia − ${fmtInt(K2)} odchylenia wychodzi ok. ${withUnit(TRUE_LOW2, 's', 1)}: ujemny czas ładowania, którego nie ma. Przy długim ogonie opisuj rozrzut percentylami (p25–p75, p95).`,
    watch: `Przełącz kształt na dzwon i porównaj odsetek w niebieskiej klamrze: przy dzwonie wraca w okolice ${fmtPct(TRUE_SHARE_BELL)}. Przy długim ogonie spójrz, gdzie zaczyna się pomarańczowa klamra.`,
    demo: ruleDemo,
    fix: { lessonId: '3.9', text: 'Kiedy dane są dzwonem i jak to sprawdzić' },
  },
  {
    id: '1.4-t2',
    title: 'Dwa dzielniki pod jedną nazwą',
    claim: '„numpy i pandas dają to samo odchylenie, przecież obie funkcje nazywają się `std`.”',
    body: `Kusi, bo nazwa jest ta sama. Ale \`numpy.std\` domyślnie dzieli sumę kwadratów przez liczbę wartości, a \`pandas.Series.std\` przez liczbę − 1. Na zestawie Holu z lekcji numpy daje ${f3(HOL_DDOF.np)} ms, a pandas ${f3(HOL_DDOF.pd)} ms: pierwiastek z (${fx(HOL_DDOF.sumSq)} / ${fmtInt(HOL.length - 1)}). Przy ${fmtInt(N_BIG)} sesjach różnica spada do ${fmtFixed(100 * (BIG_RATIO - 1), 2)}%, więc ma znaczenie tylko przy małych próbach. W raporcie pisz, którym dzielnikiem liczysz, i ustaw go jawnie: \`np.std(x, ddof=1)\` albo \`s.std(ddof=0)\`.`,
    watch: 'Przesuń liczbę sesji od najmniejszej do największej i patrz na odczyt „pandas większe o”.',
    demo: ddofDemo,
    fix: { lessonId: '1.5', text: 'Dlaczego dzielimy przez n − 1' },
  },
];
