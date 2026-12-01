/**
 * Lekcja 8.G3 — pułapki: (1) „DW na resztach posortowanych po liczbie graczy, prawie w porządku”,
 * (2) „DW = 2,1, więc reszt nic nie łączy” (rytm co tydzień przy DW blisko 2).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { acfBands } from '../../stats/timeseries';
import {
  ALPHA,
  DW_NO_MEMORY,
  SUN_ACF7_CLAIM,
  SUN_BACKUP_MS,
  SUN_DW_CLAIM,
  SUN_LAGS,
  SUN_LB_CLAIM,
  SUN_PERIOD,
  SUN_SERIES,
  ZONE_TEXT,
  dwOf,
  lessonData,
  orderByPlayers,
  reorder,
  shuffled,
  sundaySeries,
  sundayStats,
  zoneOf,
  type SundayStats,
} from './model';
import { barsActors, correlogramActors, seriesActors } from './scene';

const CAM = flatCamera(22, 12, [0, 0, 0]);
const DATA = lessonData();
const DW_SORTED = dwOf(reorder(DATA.residuals, orderByPlayers(DATA.players)));
const DW_MINUTES = dwOf(DATA.residuals);

// ───────────────────────────── pułapka 1: kolejność reszt ─────────────────────────────

type Order = 'minuty' | 'gracze' | 'losowo';
const ORDER_TEXT: Record<Order, string> = { minuty: 'według minut', gracze: 'według liczby graczy', losowo: 'losowo' };
const ORDER_AXIS: Record<Order, string> = { minuty: 'minuta (kolejność w czasie)', gracze: 'miejsce po posortowaniu według graczy', losowo: 'miejsce po losowym przetasowaniu' };

const BAND_ORDER = { x0: -10.6, x1: 10.6, y0: -6.6, y1: 4.8 };
const SHUFFLES = 1000;
const SHUFFLE_CHUNK = 100;
const STREAM_ORDER = 21;
const STREAM_SHUFFLES = 22;

interface Shuffles {
  done: number;
  sum: number;
  min: number;
  max: number;
}

interface OrderState {
  order: Order;
  e: number[];
  dw: number;
  shuffles: Shuffles | null;
}

const orderDemo: Demo<OrderState> = {
  intro: `Te same reszty w trzech kolejnościach. Pomarańczowe schodki to zmiany między sąsiadami, czyli to, co trafia do licznika DW. Przy ustawieniu „losowo” zmień ziarno (pole „Ziarno” pod sceną) albo puść ${fmtInt(SHUFFLES)} przetasowań naraz.`,
  params: [{ id: 'kolejnosc', label: 'kolejność reszt', kind: 'choice', default: 'minuty', options: (Object.keys(ORDER_TEXT) as Order[]).map((v) => ({ value: v, label: ORDER_TEXT[v] })) }],
  init: (env: Env) => {
    const order = (['minuty', 'gracze', 'losowo'].includes(String(env.params.kolejnosc)) ? env.params.kolejnosc : 'minuty') as Order;
    const e = order === 'minuty' ? [...DATA.residuals] : order === 'gracze' ? reorder(DATA.residuals, orderByPlayers(DATA.players)) : shuffled(DATA.residuals, env.rng(STREAM_ORDER));
    return { order, e, dw: dwOf(e), shuffles: null };
  },
  view: (s) => {
    const labels: LabelItem[] = [
      { key: 'dw', pos: [-10.6, 6.75, 0], text: `DW = ${fmtFixed(s.dw, 3)} (reszty ${ORDER_TEXT[s.order]})`, style: 'value', color: 'accent', anchor: 'left' },
    ];
    if (s.shuffles) labels.push({ key: 'tas', pos: [-10.6, 6.1, 0], text: `${fmtInt(s.shuffles.done)} przetasowań: DW od ${fmtFixed(s.shuffles.min, 2)} do ${fmtFixed(s.shuffles.max, 2)}, średnio ${fmtFixed(s.shuffles.sum / s.shuffles.done, 2)}`, style: 'normal', anchor: 'left' });
    return { camera: CAM, actors: [...barsActors({ id: 'p1', band: BAND_ORDER, e: s.e, xTitle: ORDER_AXIS[s.order], clamps: 1 }), { kind: 'labels', id: 'p1-podpisy', items: labels }], caption: `Słupki to te same ${fmtInt(s.e.length)} reszt; zmienia się tylko ich kolejność.` };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'kolejność reszt', text: ORDER_TEXT[s.order] },
      { label: 'statystyka DW w tej kolejności', text: fmtFixed(s.dw, 3), value: s.dw, strong: true },
      { label: `odczyt z tablicy (${fmtInt(s.e.length)} punktów, ${fmtInt(1)} cecha)`, text: ZONE_TEXT[zoneOf(s.dw)] },
    ];
    if (s.shuffles) out.push({ label: 'średnie DW z przetasowań', text: fmtFixed(s.shuffles.sum / s.shuffles.done, 2), value: s.shuffles.sum / s.shuffles.done, strong: true });
    return out;
  },
  actions: [
    {
      id: 'tasowania',
      label: `${fmtInt(SHUFFLES)} przetasowań`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_SHUFFLES);
        let w: Shuffles = { done: 0, sum: 0, min: Infinity, max: -Infinity };
        for (let i = 0; i < SHUFFLES; i++) {
          const dw = dwOf(shuffled(DATA.residuals, rng));
          w = { done: w.done + 1, sum: w.sum + dw, min: Math.min(w.min, dw), max: Math.max(w.max, dw) };
          if ((i + 1) % SHUFFLE_CHUNK === 0 && i + 1 < SHUFFLES) yield { ...s, shuffles: w };
        }
        return { ...s, shuffles: w };
      },
      progress: (s) => (s.shuffles ? s.shuffles.done / SHUFFLES : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: kopia zapasowa co niedzielę ─────────────────────────────

const BAND_SERIES = { x0: -10.6, x1: 10.6, y0: 0.2, y1: 6.0 };
const BAND_CORR = { x0: -10.6, x1: 10.6, y0: -6.4, y1: -1.2 };
const SUN_CHUNK = 200;
const STREAM_SUNDAY = 23;
const STREAM_SERIES = 24;

interface SundayRuns {
  done: number;
  dw: number[];
  acf7: number[];
  alarms: number;
}

interface SundayState {
  backup: number;
  series: number[];
  stats: SundayStats;
  runs: SundayRuns | null;
}

const median = (xs: readonly number[]): number => {
  const a = [...xs].sort((p, q) => p - q);
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.ceil((a.length - 1) / 2)]) / 2;
};
const quantile = (xs: readonly number[], q: number): number => {
  const a = [...xs].sort((p, q2) => p - q2);
  return a[Math.round(q * (a.length - 1))];
};

const sundayDemo: Demo<SundayState> = {
  intro: `Co niedzielę kopia zapasowa dokłada do czasu klatki stałą liczbę ms. Szereg ma ${fmtInt(SUN_PERIOD)}-dniowy rytm, a sąsiednie dni wcale nie są podobne. Puść ${fmtInt(SUN_SERIES)} takich szeregów, potem ustaw kopię na zero i puść jeszcze raz.`,
  params: [{ id: 'kopia', label: 'kopia zapasowa w niedzielę (ms)', kind: 'slider', default: SUN_BACKUP_MS, min: 0, max: 2, step: 0.2, format: (v) => fmtFixed(v, 1) }],
  init: (env) => {
    const backup = Number(env.params.kopia);
    const series = sundaySeries(env.rng(STREAM_SERIES), backup);
    return { backup, series, stats: sundayStats(series), runs: null };
  },
  view: (s) => {
    const labels: LabelItem[] = [{ key: 'dw', pos: [10.6, 6.9, 0], text: `DW = ${fmtFixed(s.stats.dw, 3)}, autokorelacja przy opóźnieniu ${fmtInt(SUN_PERIOD)}: ${fmtFixed(s.stats.acf7, 2)}`, style: 'value', color: 'accent', anchor: 'right' }];
    return {
      camera: CAM,
      actors: [
        ...seriesActors({ id: 'p2', band: BAND_SERIES, y: s.series, domain: [18, 24], every: SUN_PERIOD }),
        ...correlogramActors({ id: 'p2k', band: BAND_CORR, acf: s.stats.acf, noiseBand: acfBands(s.series.length), mark: SUN_PERIOD }),
        { kind: 'labels', id: 'p2-podpisy', items: labels },
      ],
      caption: 'Góra: jeden szereg (pomarańczowe — dni z kopią). Dół: jego korelogram; wyróżniony słupek to opóźnienie tygodniowe.',
    };
  },
  readouts: (s) => {
    const out: Readout[] = [
      { label: 'DW (reszty od średniej szeregu)', text: fmtFixed(s.stats.dw, 3), value: s.stats.dw, strong: true },
      { label: 'autokorelacja przy opóźnieniu 1', text: fmtFixed(s.stats.acf1, 2), value: s.stats.acf1 },
      { label: `autokorelacja przy opóźnieniu ${fmtInt(SUN_PERIOD)}`, text: fmtFixed(s.stats.acf7, 2), value: s.stats.acf7, strong: true },
      { label: `Ljung–Box do opóźnienia ${fmtInt(SUN_LAGS)}: wartość p`, text: fmtP(s.stats.lbP), value: s.stats.lbP },
    ];
    if (s.runs) {
      out.push({ label: `DW, mediana z ${fmtInt(s.runs.done)} szeregów`, text: `${fmtFixed(median(s.runs.dw), 3)} (${fmtPct(0.9)} szeregów od ${fmtFixed(quantile(s.runs.dw, 0.05), 3)} do ${fmtFixed(quantile(s.runs.dw, 0.95), 3)})` });
      out.push({ label: `autokorelacja przy opóźnieniu ${fmtInt(SUN_PERIOD)}, mediana`, text: fmtFixed(median(s.runs.acf7), 2) });
      out.push({ label: 'szeregi, w których Ljung–Box alarmuje', text: fmtPct(s.runs.alarms / s.runs.done, 0), value: s.runs.alarms / s.runs.done, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'szeregi',
      label: `${fmtInt(SUN_SERIES)} szeregów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_SUNDAY);
        let r: SundayRuns = { done: 0, dw: [], acf7: [], alarms: 0 };
        for (let i = 0; i < SUN_SERIES; i++) {
          const st = sundayStats(sundaySeries(rng, s.backup));
          r = { done: r.done + 1, dw: [...r.dw, st.dw], acf7: [...r.acf7, st.acf7], alarms: r.alarms + (st.lbP < ALPHA ? 1 : 0) };
          if ((i + 1) % SUN_CHUNK === 0 && i + 1 < SUN_SERIES) yield { ...s, runs: r };
        }
        return { ...s, runs: r };
      },
      progress: (s) => (s.runs ? s.runs.done / SUN_SERIES : 0),
    },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.G3-t1',
    title: 'DW na resztach posortowanych po liczbie graczy',
    claim: `„Policzyłem DW na resztach posortowanych po liczbie graczy: ${fmtFixed(DW_SORTED, 3)}, prawie w porządku.”`,
    body: `DW mierzy podobieństwo **sąsiadów w czasie**: licznik to zmiany reszty z minuty na minutę. Po posortowaniu według liczby graczy sąsiadami są minuty o podobnej liczbie graczy, a nie z podobnej chwili, więc liczba odpowiada już na inne pytanie (u nas ${fmtFixed(DW_SORTED, 3)} zamiast ${fmtFixed(DW_MINUTES, 3)}). Po losowym przetasowaniu DW zawsze krąży wokół ${fmtInt(DW_NO_MEMORY)}, bo kolejność przestaje cokolwiek znaczyć.`,
    watch: `Przełączaj kolejność: „według minut” daje ${fmtFixed(DW_MINUTES, 3)}, „według liczby graczy” ${fmtFixed(DW_SORTED, 3)}, a „losowo” wychodzi wokół ${fmtInt(DW_NO_MEMORY)}. Puść ${fmtInt(SHUFFLES)} przetasowań.`,
    demo: orderDemo,
    fix: { lessonId: '8.G2', text: 'Autokorelacja liczona na danych ułożonych w kolejności czasu.' },
  },
  {
    id: '8.G3-t2',
    title: 'DW blisko 2, więc reszt nic nie łączy',
    claim: `„DW = ${fmtFixed(SUN_DW_CLAIM, 1)}, więc nic nie łączy reszt.”`,
    body: `DW patrzy tylko na sąsiednie punkty. W szeregu z kopią zapasową co ${fmtInt(SUN_PERIOD)} dni sąsiednie dni nie są do siebie podobne, więc DW wychodzi ok. ${fmtFixed(SUN_DW_CLAIM, 1)}, a autokorelacja przy opóźnieniu ${fmtInt(SUN_PERIOD)} to ok. ${fmtFixed(SUN_ACF7_CLAIM, 2)}. Test Ljunga–Boxa, który sprawdza wiele opóźnień naraz, alarmuje w ponad ${fmtInt(Math.round(SUN_LB_CLAIM * 10))} na 10 takich szeregów.`,
    watch: `Puść ${fmtInt(SUN_SERIES)} szeregów: mediana DW tuż przy ${fmtInt(DW_NO_MEMORY)}, a korelogram i Ljung–Box widzą rytm. Ustaw kopię na zero i puść jeszcze raz: autokorelacja przy opóźnieniu ${fmtInt(SUN_PERIOD)} znika.`,
    demo: sundayDemo,
    fix: { lessonId: '8.G2', text: 'Korelogram i test Ljunga–Boxa: pamięć przy każdym opóźnieniu, nie tylko przy pierwszym.' },
  },
];
