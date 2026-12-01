/**
 * Lekcja 1.16 — pułapki (sceny płaskie):
 *   1. wygładzona linia pokazuje zmianę z opóźnieniem (okno wsteczne) albo przed czasem (okno wyśrodkowane),
 *   2. jeden wyskok robi tygodniowy „płaskowyż” w średniej kroczącej (mediana krocząca prawie go nie widzi),
 *   3. niepełny dzisiejszy dzień zaniża ostatni punkt, bo czas klatki ma rytm dobowy.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { timeBinMeans, type WindowAlign } from '../../stats/describe';
import { generateSeries } from '../../world';
import {
  ALPHA_DEMO,
  SHARE_99,
  daysToShare,
  shareEW,
  SPIKE_DAY,
  SPIKE_SIZE,
  STEP_AT,
  STREAM_TRAP3,
  TRAP3_CFG,
  TRAP3_DAYS,
  TRAP3_HOUR_DEFAULT,
  WEEK,
  WINDOW_GOOD,
  WINDOW_WIDE,
  EXPECTED,
  HOURS,
  drawDaily,
  futurePoints,
  partialRhythm,
  rollingMedian,
  round2,
  smoothMA,
  transitionMA,
} from './model';
import { CAM_SMALL, ROW_SMALL, SMALL_CHART, dni, dniDop, dniMsc, fitDomain, pt, timeScene, type Chart, type LegendItem } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const godzGen = (n: number): string => fmtCountCase(n, 'godziny', 'godzin');
const alignName = (a: WindowAlign): string => (a === 'centered' ? 'wyśrodkowane' : 'wsteczne');

function smallScene(o: {
  chart?: Chart;
  title: string;
  legend: LegendItem[];
  raw: ArrayLike<number>;
  smooth: ArrayLike<number>;
  smooth2?: ArrayLike<number>;
  window?: { from: number; to: number };
  highlight?: (d: number) => 'orange' | null;
  buildDay: number | null;
  weekLabels?: number;
  extra?: LabelItem[];
  caption: string;
}): SceneSpec {
  return timeScene({
    chart: o.chart ?? SMALL_CHART,
    cam: CAM_SMALL,
    rows: ROW_SMALL,
    title: o.title,
    legend: o.legend,
    raw: o.raw,
    dots: { highlight: o.highlight },
    smooth: { xs: o.smooth },
    smooth2: o.smooth2 ? { xs: o.smooth2 } : null,
    window: o.window ?? null,
    bands: 1,
    buildDay: o.buildDay,
    weekLabels: o.weekLabels ?? 1,
    extra: o.extra,
    caption: o.caption,
  });
}

const RAW: LegendItem = { key: 'surowe', text: 'pomiar dzienny', tags: ['surowe'] };

// ───────────────────────────── 1. opóźnienie i zaglądanie w przyszłość ─────────────────────────────

interface LagState {
  window: number;
  align: WindowAlign;
  daily: Float64Array;
}

const lagDemo: Demo<LagState> = {
  params: [
    { id: 'okno', label: 'Długość okna', kind: 'slider', default: WINDOW_GOOD, values: [WINDOW_GOOD, WINDOW_WIDE], format: (v) => dni(v, 0) },
    {
      id: 'wyrownanie',
      label: 'Okno',
      kind: 'choice',
      default: 'trailing',
      options: [
        { value: 'trailing', label: 'wsteczne' },
        { value: 'centered', label: 'wyśrodkowane' },
      ],
    },
  ],
  intro: `Ten sam szereg, wdrożenie w dniu ${fmtInt(STEP_AT)}. Przełączaj okno wsteczne i wyśrodkowane przy ${fmtInt(WINDOW_GOOD)} i ${fmtInt(WINDOW_WIDE)} dniach i patrz, w którym dniu gruba linia zaczyna spadać.`,
  init(env) {
    const w = Math.round(num(env.params.okno, WINDOW_GOOD));
    return { window: w === WINDOW_WIDE ? WINDOW_WIDE : WINDOW_GOOD, align: env.params.wyrownanie === 'centered' ? 'centered' : 'trailing', daily: drawDaily(env) };
  },
  view(s) {
    const m = smoothMA(s.daily, s.window, s.align);
    const t = transitionMA(s.window, s.align);
    const from = STEP_AT - s.window + 1;
    const p = pt(SMALL_CHART, t.first, smoothMA(EXPECTED, s.window, s.align)[t.first], 0.15);
    return smallScene({
      title: `średnia krocząca z ${dniDop(s.window, 0)}, okno ${alignName(s.align)}`,
      legend: [RAW, { key: 'wygladzona', text: `średnia krocząca (${alignName(s.align)})`, color: 'accent', tags: ['wygladzona'] }],
      raw: s.daily,
      smooth: m,
      window: { from, to: STEP_AT },
      highlight: (d) => (d >= from && d <= STEP_AT ? 'orange' : null),
      buildDay: STEP_AT,
      extra: [{ key: 'start', pos: [p[0], p[1] + 0.45, 0.15], text: `pierwszy spadek: dzień ${fmtInt(t.first)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['wygladzona'] }],
      caption: `Prostokąt: pierwsze okno, w którym jest dzień wdrożenia. Okno ${alignName(s.align)} zapisuje jego średnią w dniu ${fmtInt(t.first)}.`,
    });
  },
  readouts(s): Readout[] {
    const t = transitionMA(s.window, s.align);
    return [
      { label: 'wdrożenie', text: `dzień ${fmtInt(STEP_AT)}` },
      { label: 'linia zaczyna spadać', text: `dzień ${fmtInt(t.first)}`, strong: true, tag: 'wygladzona' },
      { label: 'linia kończy spadać', text: `dzień ${fmtInt(t.last)}`, tag: 'wygladzona' },
      { label: 'dni z przyszłości w oknie', text: dni(futurePoints(s.window, s.align), 0) },
    ];
  },
  formulas(s): LiveFormula[] {
    const f = futurePoints(s.window, s.align);
    const t = transitionMA(s.window, s.align);
    return [
      {
        result: { label: 'pierwszy dzień spadku linii', value: t.first, text: fmtInt(t.first), tag: 'wygladzona' },
        expr: [{ label: 'dzień wdrożenia', value: STEP_AT, text: fmtInt(STEP_AT) }, '−', { label: 'dni z przyszłości w oknie', value: f, text: fmtInt(f), tag: 'okno' }],
      },
      {
        result: { label: 'ostatni dzień spadku linii', value: t.last, text: fmtInt(t.last), tag: 'wygladzona' },
        expr: [{ label: 'pierwszy dzień spadku', value: t.first, text: fmtInt(t.first) }, '+', { label: 'długość okna', value: s.window, text: fmtInt(s.window), tag: 'okno' }, '−', '1'],
      },
    ];
  },
};

// ───────────────────────────── 2. jeden wyskok ─────────────────────────────

interface SpikeState {
  spike: boolean;
  size: number;
  daily: Float64Array;
  clean: Float64Array;
}

/** Szereg lekcji z jednym wyskokiem w dniu SPIKE_DAY. */
export function withSpike(xs: Float64Array, size = SPIKE_SIZE): Float64Array {
  return xs.map((v, d) => (d === SPIKE_DAY ? round2(v + size) : v));
}

/** Ile linia z wyskokiem stoi wyżej niż bez niego w dniach okna z wyskokiem: średnia (stale) i mediana (najwyżej). */
export function spikeRise(clean: Float64Array, size: number): { mean: number; median: number } {
  const a = smoothMA(withSpike(clean, size), WINDOW_GOOD);
  const b = smoothMA(clean, WINDOW_GOOD);
  const ma = rollingMedian(withSpike(clean, size), WINDOW_GOOD);
  const mb = rollingMedian(clean, WINDOW_GOOD);
  let median = 0;
  for (let d = SPIKE_DAY; d < SPIKE_DAY + WINDOW_GOOD; d++) median = Math.max(median, ma[d] - mb[d]);
  return { mean: a[SPIKE_DAY] - b[SPIKE_DAY], median };
}

const SPIKE_SLIDER = { min: SPIKE_SIZE, max: 5 * SPIKE_SIZE, step: 2 };

const spikeDemo: Demo<SpikeState> = {
  params: [
    { id: 'wyskok', label: `Jeden wyskok w dniu ${fmtInt(SPIKE_DAY)}`, kind: 'toggle', default: true },
    { id: 'wielkosc', label: 'Wielkość wyskoku', kind: 'slider', default: SPIKE_SIZE, ...SPIKE_SLIDER, format: (v) => `+${fmtInt(v)} ms` },
  ],
  intro: `Jeden dzień z awarią serwera. Gruba linia: średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}. Pomarańczowa przerywana: [[mediana]] krocząca z tych samych ${dniDop(WINDOW_GOOD, 0)}.`,
  init(env) {
    const clean = drawDaily(env);
    const spike = env.params.wyskok !== false;
    const size = Math.round(num(env.params.wielkosc, SPIKE_SIZE));
    return { spike, size, clean, daily: spike ? withSpike(clean, size) : clean };
  },
  view(s) {
    const chart: Chart = { ...SMALL_CHART, yDomain: fitDomain([withSpike(s.clean, s.size)]) };
    return smallScene({
      chart,
      title: s.spike ? `wyskok +${fmtInt(s.size)} ms w dniu ${fmtInt(SPIKE_DAY)}` : 'bez wyskoku',
      legend: [
        RAW,
        { key: 'wygladzona', text: `średnia z ${dniDop(WINDOW_GOOD, 0)}`, color: 'accent', tags: ['wygladzona'] },
        { key: 'wygladzona-2', text: 'mediana (przerywana)', color: 'orange', tags: ['wygladzona-2'] },
      ],
      raw: s.daily,
      smooth: smoothMA(s.daily, WINDOW_GOOD),
      smooth2: rollingMedian(s.daily, WINDOW_GOOD),
      highlight: (d) => (s.spike && d === SPIKE_DAY ? 'orange' : null),
      buildDay: STEP_AT,
      caption: s.spike
        ? `Wyskok w dniu ${fmtInt(SPIKE_DAY)} siedzi w oknie średniej przez ${dni(WINDOW_GOOD, 0)} (do dnia ${fmtInt(SPIKE_DAY + WINDOW_GOOD - 1)}) i podnosi ją przez cały ten czas.`
        : 'Szereg bez wyskoku: obie linie biegną prawie razem.',
    });
  },
  readouts(s): Readout[] {
    const r = spikeRise(s.clean, s.size);
    const off = s.spike ? '' : ' (gdy wyskok jest włączony)';
    return [
      { label: `średnia krocząca rośnie przez wyskok w dniach ${fmtInt(SPIKE_DAY)}–${fmtInt(SPIKE_DAY + WINDOW_GOOD - 1)}${off}`, text: `${fmtFixed(r.mean, 2)} ms`, value: r.mean, strong: true, tag: 'wygladzona' },
      { label: `mediana krocząca rośnie najwyżej o${off}`, text: `${fmtFixed(r.median, 2)} ms`, value: r.median, tag: 'wygladzona-2' },
    ];
  },
  formulas(s): LiveFormula[] {
    return [
      {
        result: { label: 'o tyle wyskok podnosi średnią z okna', value: s.size / WINDOW_GOOD, text: fmtFixed(s.size / WINDOW_GOOD, 2), tag: 'wygladzona' },
        expr: [{ label: 'wielkość wyskoku', value: s.size, text: fmtInt(s.size), tag: 'wyrozniony' }, '/', { label: 'długość okna', value: WINDOW_GOOD, text: fmtInt(WINDOW_GOOD) }],
        note: 'Wyskok dokłada się do sumy w każdym oknie, które go zawiera, a suma dzieli się przez długość okna.',
      },
    ];
  },
};

// ───────────────────────────── 3. niepełny dzisiejszy dzień ─────────────────────────────

interface PartialState {
  hour: number;
  /** Średnie dni: pełne, a ostatni dzień z godzin 0…hour−1. */
  days: Float64Array;
  /** Średnia ostatniego dnia, gdyby był pełny. */
  fullLast: number;
}

const partialDemo: Demo<PartialState> = {
  params: [{ id: 'godzina', label: 'Godzina odczytu dzisiejszego dnia', kind: 'slider', default: TRAP3_HOUR_DEFAULT, min: 1, max: HOURS, step: 1, format: (v) => `${fmtInt(v)}:00` }],
  intro: `Ten sam czas klatki zapisywany co godzinę przez ${dni(TRAP3_DAYS, 0)}, bez żadnej zmiany. Każdy punkt to średnia z doby, ostatni (pomarańczowy) — z dzisiejszych godzin do chwili odczytu.`,
  init(env) {
    const h = Math.round(num(env.params.godzina, TRAP3_HOUR_DEFAULT));
    const s = generateSeries(TRAP3_CFG, env.rng(STREAM_TRAP3));
    const full = timeBinMeans(s.day, s.value, 1).means;
    const cut = (TRAP3_DAYS - 1) * HOURS + h;
    const part = timeBinMeans(s.day.subarray(0, cut), s.value.subarray(0, cut), 1).means;
    return { hour: h, days: Float64Array.from(part), fullLast: full[TRAP3_DAYS - 1] };
  },
  view(s) {
    const n = s.days.length;
    const chart: Chart = { ...SMALL_CHART, xDomain: [-0.5, n - 0.5], yDomain: fitDomain([s.days, [s.fullLast]], 0.6) };
    return smallScene({
      chart,
      title: `średnia z doby; dziś odczyt o ${fmtInt(s.hour)}:00`,
      legend: [{ key: 'surowe', text: 'średnia z doby', tags: ['surowe'] }, { key: 'wygladzona', text: `średnia z ${dniDop(WEEK, 0)}`, color: 'accent', tags: ['wygladzona'] }],
      raw: s.days,
      smooth: smoothMA(s.days, WEEK),
      highlight: (d) => (d === n - 1 ? 'orange' : null),
      buildDay: null,
      weekLabels: 0,
      caption: `Pomarańczowa kropka: dzisiejszy dzień liczony z ${godzGen(s.hour)}. Wdrożenia nie było — czas klatki się nie zmienił.`,
    });
  },
  readouts(s): Readout[] {
    const last = s.days[s.days.length - 1];
    const d = last - s.fullLast;
    return [
      { label: `dzisiejsza średnia z ${godzGen(s.hour)}`, text: `${fmtFixed(last, 2)} ms`, value: last, tag: 'wyrozniony' },
      { label: 'ta sama doba, gdyby była pełna', text: `${fmtFixed(s.fullLast, 2)} ms`, value: s.fullLast },
      { label: 'dzisiejsza średnia − pełna doba', text: `${fmtFixed(d, 2)} ms`, value: d, strong: true },
      { label: `zmiana średniej kroczącej z ${dniDop(WEEK, 0)} przez niepełny dzień`, text: `${fmtFixed(d / WEEK, 2)} ms`, value: d / WEEK, tag: 'wygladzona' },
    ];
  },
  formulas(s): LiveFormula[] {
    const r = round2(partialRhythm(s.hour));
    return [
      {
        result: { label: 'zmiana średniej kroczącej (z rytmu doby, bez szumu)', value: r / WEEK, text: fmtFixed(r / WEEK, 2), tag: 'wygladzona' },
        expr: [{ label: s.hour === 1 ? 'rytm doby w godzinie 0' : `średni rytm doby w godzinach 0–${fmtInt(s.hour - 1)}`, value: r, text: fmtFixed(r, 2) }, '/', { label: 'długość okna', value: WEEK, text: fmtInt(WEEK) }],
        note: 'Średni rytm doby wynosi zero dopiero po pełnej dobie. Nad ranem i przed południem rytm jest ujemny: na serwerze mało graczy, więc klatki są krótsze. Przy kilku pierwszych godzinach odczyt z danych może wyjść nawet na plus, bo o średniej z kilku godzin decyduje ich szum. Wzór pokazuje sam rytm.',
      },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'opoznienie',
    title: 'Wygładzona linia spóźnia się albo wyprzedza',
    claim: '„Wygładzona linia pokazuje zmianę w dniu, w którym się stała.”',
    body: `Kusi, bo linia wygląda jak dane. Ale średnia z ostatnich ${fmtInt(WINDOW_GOOD)} dni dochodzi do nowego poziomu dopiero po ${dniMsc(WINDOW_GOOD, 0)}: przy oknie wstecznym spada od dnia ${fmtInt(STEP_AT)} do ${fmtInt(transitionMA(WINDOW_GOOD).last)}, a przy oknie ${fmtInt(WINDOW_WIDE)} dni — aż do dnia ${fmtInt(transitionMA(WINDOW_WIDE).last)}. Wygładzanie wykładnicze też rusza w dniu ${fmtInt(STEP_AT)}, ale do nowego poziomu dochodzi jeszcze wolniej: przy współczynniku ${fmtNum(ALPHA_DEMO, 2)} po ${dniMsc(WINDOW_GOOD, 0)} ma ${fmtInt(shareEW(ALPHA_DEMO, WINDOW_GOOD) * 100)}% skoku, a ${fmtInt(SHARE_99 * 100)}% dopiero po ok. ${dniMsc(daysToShare(ALPHA_DEMO, SHARE_99), 0)}.\n\nOkno wyśrodkowane (centered) bierze dni z obu stron, więc zaczyna spadać PRZED wdrożeniem: ${dni(futurePoints(WINDOW_GOOD, 'centered'), 0)} wcześniej przy oknie ${fmtInt(WINDOW_GOOD)}, ${dni(futurePoints(WINDOW_WIDE, 'centered'), 0)} wcześniej przy oknie ${fmtInt(WINDOW_WIDE)}. Zagląda w przyszłość, której na żywym pulpicie jeszcze nie ma.\n\nDatę zmiany czytaj z surowych danych, a nie z linii wygładzonej.`,
    watch: 'Przełączaj okno wsteczne i wyśrodkowane, potem zmień długość okna. Patrz na podpis „pierwszy spadek” i porównaj go z przerywaną kreską wdrożenia.',
    demo: lagDemo,
    fix: { lessonId: '10.3', text: 'opóźnienie wygładzania i jak je uwzględnić' },
  },
  {
    id: 'wyskok',
    title: 'Jeden zły dzień robi zły tydzień',
    claim: '„Jeden zły dzień nie zmienia średniej tygodniowej.”',
    body: `Kusi, bo to tylko jeden dzień z siedmiu. Ale [[wartość odstająca]] wchodzi do każdego okna, które ją obejmuje. Wyskok o +${fmtInt(SPIKE_SIZE)} ms podnosi średnią kroczącą o ${fmtInt(SPIKE_SIZE)} / ${fmtInt(WINDOW_GOOD)} = ${fmtFixed(SPIKE_SIZE / WINDOW_GOOD, 2)} ms, i to przez całe ${dni(WINDOW_GOOD, 0)}. Na wykresie powstaje „płaskowyż”, który wygląda jak tydzień pogorszenia. Dwa razy większy wyskok — dwa razy wyższy płaskowyż.

Mediana krocząca z tych samych ${dniDop(WINDOW_GOOD, 0)} reaguje inaczej. Wyskok staje się największą liczbą w oknie, a mediana przesuwa się najwyżej o jedno miejsce na liście posortowanych wartości — do sąsiedniej liczby. Ile to jest, zależy od pozostałych dni w oknie, a nie od wielkości wyskoku. Mediana to [[miara odporna]]: gdy w danych zdarzają się awarie, wygładzaj nią albo usuń wyskok przed uśrednianiem i opisz go osobno.`,
    watch: `Włączaj i wyłączaj wyskok, potem zwiększaj jego wielkość. Gruba linia unosi się na ${dni(WINDOW_GOOD, 0)} i rośnie razem z wyskokiem. Pomarańczowa przerywana przy każdej wielkości zmienia się tak samo.`,
    demo: spikeDemo,
    fix: { lessonId: '10.6', text: 'anomalie w szeregach czasowych' },
  },
  {
    id: 'niepelny-dzien',
    title: 'Dzisiejszy punkt jest niepełny',
    claim: '„Dzisiejszy punkt spadł — już widać poprawę.”',
    body: `Kusi, bo ostatni punkt jest najświeższy. Ale dzisiejszy dzień jest niepełny. O ${fmtInt(TRAP3_HOUR_DEFAULT)}:00 są w nim tylko godziny nocne i poranne, a czas klatki ma rytm dobowy: wieczorem tłok i dłuższe klatki, nad ranem pusto. Średni rytm godzin 0–${fmtInt(TRAP3_HOUR_DEFAULT - 1)} wynosi ${fmtFixed(partialRhythm(TRAP3_HOUR_DEFAULT), 2)} ms, więc dzisiejsza średnia wychodzi o tyle za nisko, a średnia krocząca z ${dniDop(WEEK, 0)} opada o ${fmtFixed(-partialRhythm(TRAP3_HOUR_DEFAULT) / WEEK, 2)} ms — choć nic się nie zmieniło.\n\nNie wliczaj niepełnych dni albo porównuj te same godziny (dziś do ${fmtInt(TRAP3_HOUR_DEFAULT)}:00 z wczoraj do ${fmtInt(TRAP3_HOUR_DEFAULT)}:00).`,
    watch: 'Przesuwaj godzinę odczytu. Pomarańczowa kropka wraca na swoje miejsce dopiero wtedy, gdy dzień jest pełny.',
    demo: partialDemo,
    fix: { lessonId: '10.8', text: 'higiena okien czasowych' },
  },
];
