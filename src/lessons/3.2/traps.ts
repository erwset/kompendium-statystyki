/**
 * Lekcja 3.2 — pułapki:
 *   1. „szansa jest co dzień ta sama" — deska z 200 dniami, przełącznik „weekendy inne" (5 dni z p = 0,11,
 *      2 dni z p = 0,25, średnio 0,15); z przodu histogram szerszy niż obrys, z góry rytm weekendów;
 *   2. „policzę to dzwonem" — słupki dwumianowe i dzwon o tej samej średniej i odchyleniu (scena płaska),
 *      suma słupków od progu kontra pole pod dzwonem od progu; suwak n pokazuje, że różnica maleje.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap, Vec3 } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import { normalPdf } from '../../stats/prob';
import {
  BELL_N_VALUES,
  DAYS,
  K_ALARM,
  N0,
  P0,
  STREAM_TRAP,
  WEEKEND,
  WEEK_MEAN,
  Z_ALARM,
  atLeast,
  bellThreshold,
  binTotals,
  dataStats,
  dayCounts,
  drawSessions,
  pmf,
  stackIndex,
  theoryMean,
  theorySd,
  weekTheory,
} from './model';
import { CAM_FRONT, CAM_TOP, awariami, awariiD, boardScene, dni, stackUnit, term, type ViewMode } from './scene';

// ───────────────────────────── 1. weekendy ─────────────────────────────

export interface WeekState {
  weekend: boolean;
  view: ViewMode;
  counts: number[];
}

const WT = weekTheory(N0);
const SD0 = theorySd(N0, P0);
const TAIL0 = atLeast(K_ALARM, N0, P0);
/** Kamera pułapek: obszar niższy (ok. 667 × 450 px). */
const CAM_TRAP: CameraSpec = { ...CAM_FRONT, viewWidth: 30 };

const weekDemo: Demo<WeekState> = {
  params: [
    { id: 'weekendy', label: 'Weekendy inne', kind: 'toggle', default: false },
    {
      id: 'widok',
      label: 'Widok deski',
      kind: 'choice',
      default: 'przod',
      options: [
        { value: 'przod', label: 'z przodu' },
        { value: 'gora', label: 'z góry' },
      ],
    },
  ],
  intro: `${dni(DAYS)} po ${fmtInt(N0)} sesji. Bez przełącznika każda sesja ma szansę awarii ${fmtNum(P0)}. Z przełącznikiem: ${fmtInt(WEEKEND.weekdays)} dni w tygodniu ${fmtNum(WEEKEND.weekday)}, ${fmtInt(WEEKEND.weekendDays)} dni weekendu ${fmtNum(WEEKEND.weekend)} — średnio dalej ${fmtNum(WEEK_MEAN, 2)}.`,
  init(env) {
    const weekend = env.params.weekendy === true;
    const flags = drawSessions(env, DAYS, N0, P0, STREAM_TRAP, weekend ? { weekend: { weekday: WEEKEND.weekday, weekend: WEEKEND.weekend } } : {});
    return { weekend, view: env.params.widok === 'gora' ? 'gora' : 'przod', counts: dayCounts(flags, N0) };
  },
  view(s) {
    const top = Math.max(...binTotals(s.counts, N0));
    return boardScene({
      n: N0,
      p: P0,
      counts: s.counts,
      stack: stackIndex(s.counts),
      shown: DAYS,
      unit: stackUnit(top, DAYS * pmf(3, N0, P0)),
      top: s.view === 'gora' ? 1 : 0,
      pegs: true,
      outlineDays: DAYS,
      orangeFrom: K_ALARM,
      tickEvery: 2,
      camFront: CAM_TRAP,
      camTop: { ...CAM_TOP, viewWidth: 36 },
      title: s.weekend ? 'weekendy z większą szansą awarii' : `każdy dzień z szansą ${fmtNum(P0)}`,
      caption: `Obrys: wzór dwumianowy z p = ${fmtNum(P0)}. Pomarańczowe: dni z co najmniej ${awariami(K_ALARM)}.`,
    });
  },
  readouts(s): Readout[] {
    const st = dataStats(s.counts);
    const x = s.counts.filter((c) => c >= K_ALARM).length;
    const out: Readout[] = [
      { label: 'odchylenie liczby awarii w danych', text: fmtFixed(st.sd, 2), value: st.sd, tag: 'kulki', strong: true },
      { label: `odchylenie ze wzoru dwumianowego (p = ${fmtNum(P0)})`, text: fmtFixed(SD0, 2), value: SD0, tag: 'wzor' },
      { label: `dni z co najmniej ${awariami(K_ALARM)} w danych`, text: `${fmtInt(x)} z ${fmtInt(DAYS)} (${fmtPct(x / DAYS, 1)})`, tag: 'ogon', strong: true },
      { label: 'ze wzoru dwumianowego', text: fmtPct(TAIL0, 1), value: TAIL0, tag: 'wzor' },
    ];
    if (s.weekend) {
      out.push({ label: 'odchylenie, gdy weekendy są inne (rachunek)', text: fmtFixed(WT.sd, 2), value: WT.sd });
      out.push({ label: `szansa co najmniej ${awariiD(K_ALARM)}, gdy weekendy są inne`, text: fmtPct(WT.atLeast, 1), value: WT.atLeast });
    }
    return out;
  },
  formulas(): LiveFormula[] {
    const w = WEEKEND;
    return [
      {
        result: term('średnia szansa w tygodniu', WEEK_MEAN, fmtFixed(WEEK_MEAN, 2)),
        expr: [
          '(',
          term('dni powszednie', w.weekdays, fmtInt(w.weekdays)),
          '×',
          term('szansa w dzień powszedni', w.weekday, fmtFixed(w.weekday, 2)),
          '+',
          term('dni weekendu', w.weekendDays, fmtInt(w.weekendDays)),
          '×',
          term('szansa w weekend', w.weekend, fmtFixed(w.weekend, 2)),
          ')',
          '/',
          term('dni tygodnia', w.weekdays + w.weekendDays, fmtInt(w.weekdays + w.weekendDays)),
        ],
        note: 'Ta sama średnia co bez weekendów — a rozrzut dni jest większy.',
      },
    ];
  },
};

// ───────────────────────────── 2. dzwon ─────────────────────────────

export interface BellState {
  n: number;
}

const CAM_FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const CH = { x0: -9.5, x1: 9.5, y0: -4.6, h: 9 };

export function bellNumbers(n: number) {
  const m = theoryMean(n, P0);
  const sd = theorySd(n, P0);
  const k = bellThreshold(n);
  const bars = atLeast(k, n, P0);
  const bell = normalSf(k, m, sd);
  return { m, sd, k, bars, bell, ratio: bars / bell };
}

function bellView(s: BellState) {
  const { m, sd, k } = bellNumbers(s.n);
  const lo = Math.max(0, Math.floor(m - 4.5 * sd));
  const hi = Math.min(s.n, Math.ceil(m + 5.5 * sd));
  const cnt = hi - lo + 1;
  const bw = (CH.x1 - CH.x0) / cnt;
  const x = (v: number): number => CH.x0 + bw * (v - lo + 0.5);
  let top = normalPdf(m, m, sd);
  for (let j = lo; j <= hi; j++) top = Math.max(top, pmf(j, s.n, P0));
  const y = (v: number): number => CH.y0 + (CH.h * v) / (top * 1.08);
  const bars: BlockItem[] = [];
  for (let j = lo; j <= hi; j++) {
    const v = pmf(j, s.n, P0);
    const tail = j >= k;
    if (v > 0) bars.push({ key: j, pos: [x(j), (CH.y0 + y(v)) / 2, 0], size: [bw * 0.86, y(v) - CH.y0, 0.3], color: tail ? 'orange' : 'blue', tags: [tail ? 'ogon' : 'slupki'], info: `${fmtInt(j)}: ${fmtFixed(v, 4)}` });
  }
  // pole pod dzwonem od progu: wąskie paski
  const area: BlockItem[] = [];
  const xr = x(hi) + bw / 2;
  const xs = x(k) - bw / 2;
  const STRIPS = 60;
  for (let i = 0; i < STRIPS; i++) {
    const a = xs + ((xr - xs) * (i + 0.5)) / STRIPS;
    const v = lo + (a - CH.x0) / bw - 0.5;
    const h = y(normalPdf(v, m, sd)) - CH.y0;
    if (h > 0.01 && xs < xr) area.push({ key: i, pos: [a, CH.y0 + h / 2, -0.2], size: [(xr - xs) / STRIPS, h, 0.1], color: 'neutral', opacity: 0.45, tags: ['dzwon'] });
  }
  const curve: Vec3[] = [];
  for (let i = 0; i <= 160; i++) {
    const v = lo - 0.5 + ((cnt) * i) / 160;
    curve.push([CH.x0 + bw * (v - lo + 0.5), y(normalPdf(v, m, sd)), 0.4]);
  }
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [0, 6.6, 0], text: `n = ${fmtInt(s.n)}, p = ${fmtNum(P0)}: słupki i dzwon o tej samej średniej i odchyleniu`, style: 'title', keepLit: true },
    { key: 'prog', pos: [xs, CH.y0 + CH.h * 0.75, 0], text: `od ${fmtInt(k)} w górę`, style: 'normal', color: 'orange', anchor: 'left', tags: ['ogon'] },
  ];
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'pole', shape: 'box', items: area },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    {
      kind: 'lines',
      id: 'linie',
      series: [
        { key: 'dzwon', points: curve, color: 'muted', width: 2.5, dashed: true, tags: ['dzwon'] },
        { key: 'prog', points: [[xs, CH.y0, 0.5], [xs, CH.y0 + CH.h * 0.7, 0.5]], color: 'accent', width: 2, tags: ['ogon'] },
      ],
    },
    { kind: 'axis', id: 'os-x', from: [x(lo), CH.y0, 0], to: [x(hi), CH.y0, 0], ticks: axisTicks([lo, hi], 7, fmtInt).filter((t) => Number.isInteger(Math.round(t.t * (hi - lo) * 1e6) / 1e6)), title: 'liczba awarii w dniu' },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM_FLAT, actors, caption: 'Słupki: wzór dwumianowy (pomarańczowe — od progu w górę). Przerywana krzywa: dzwon; szare pole: pole pod dzwonem od progu.' };
}

const bellDemo: Demo<BellState> = {
  params: [{ id: 'n', label: 'Liczba sesji w dniu n', kind: 'slider', default: N0, values: BELL_N_VALUES, scale: 'log', format: fmtInt }],
  intro: `Próg rośnie z n: to najmniejsza liczba awarii, która leży co najmniej ${fmtNum(Z_ALARM, 2)} odchylenia nad średnią — tak jak ${fmtInt(K_ALARM)} awarii przy ${fmtInt(N0)} sesjach. Porównaj sumę pomarańczowych słupków z polem pod dzwonem.`,
  init: (env) => ({ n: Math.round(typeof env.params.n === 'number' ? env.params.n : N0) }),
  view: bellView,
  readouts(s): Readout[] {
    const b = bellNumbers(s.n);
    return [
      { label: `suma słupków od ${fmtInt(b.k)} w górę`, text: fmtPct(b.bars, 1), value: b.bars, tag: 'ogon', strong: true },
      { label: `pole pod dzwonem od ${fmtInt(b.k)} w górę`, text: fmtPct(b.bell, 1), value: b.bell, tag: 'dzwon', strong: true },
      { label: 'ile razy dzwon zaniża', text: krotnie(b.ratio), value: b.ratio },
      { label: 'n × p', text: fmtNum(b.m, 1), value: b.m },
    ];
  },
  formulas(s): LiveFormula[] {
    const b = bellNumbers(s.n);
    const zShown = (b.k - Math.round(b.m * 100) / 100) / (Math.round(b.sd * 1000) / 1000);
    return [
      {
        result: term('odległość progu od średniej w odchyleniach', zShown, fmtFixed(zShown, 2)),
        expr: ['(', term('próg', b.k, fmtInt(b.k), 'ogon'), '−', term('średnia n × p', b.m, fmtFixed(b.m, 2)), ')', '/', term('odchylenie', b.sd, fmtFixed(b.sd, 3))],
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const B20 = bellNumbers(N0);

export const traps: Trap[] = [
  {
    id: 'ta-sama-szansa',
    title: 'Szansa jest co dzień ta sama?',
    claim: `„p = ${fmtPct(P0)}, więc dni z co najmniej ${awariami(K_ALARM)} to ${fmtPct(TAIL0, 1)}.”`,
    body: `Wzór dwumianowy zakłada, że każde powtórzenie ma tę samą szansę. A w weekend ruch jest inny: ${dni(WEEKEND.weekendDays)} z p = ${fmtNum(WEEKEND.weekend)} i ${dni(WEEKEND.weekdays)} z p = ${fmtNum(WEEKEND.weekday)}. Średnio wciąż (${fmtInt(WEEKEND.weekdays)} × ${fmtFixed(WEEKEND.weekday, 2)} + ${fmtInt(WEEKEND.weekendDays)} × ${fmtFixed(WEEKEND.weekend, 2)}) / ${fmtInt(WEEKEND.weekdays + WEEKEND.weekendDays)} = ${fmtFixed(WEEK_MEAN, 2)}, ale dni różnią się bardziej: odchylenie liczby awarii rośnie z ${fmtFixed(SD0, 2)} do ok. ${fmtFixed(WT.sd, 2)}, a dni z co najmniej ${awariami(K_ALARM)} jest ok. ${fmtPct(WT.atLeast, 1)} zamiast ${fmtPct(TAIL0, 1)}.\n\nSama średnia tego nie zdradzi. Zdradza to rozrzut większy niż pierwiastek z (n × p × (1 − p)) i rytm w czasie: dni z wieloma awariami wypadają w weekendy. Gdy szansa zmienia się z dnia na dzień, dni są bardziej rozrzucone, niż przewiduje wzór — tę nadmierną zmienność mierzy lekcja 3.5.`,
    watch: 'Włącz „weekendy inne” i porównaj stosy z obrysem. Potem obróć deskę z góry: patrz, czy kulki przesunięte w prawo wracają w równych odstępach.',
    demo: weekDemo,
    fix: { lessonId: '3.5', text: 'Poissona: wskaźnik rozproszenia i nadmierna zmienność' },
  },
  {
    id: 'dzwon',
    title: 'Policzę to dzwonem',
    claim: `„${fmtInt(K_ALARM)} awarii to (${fmtInt(K_ALARM)} − ${fmtNum(theoryMean(N0, P0))}) / ${fmtFixed(SD0, 1)} ≈ ${fmtFixed((K_ALARM - theoryMean(N0, P0)) / Number(fmtFixed(SD0, 1).replace(',', '.')), 2)} odchylenia nad średnią, z dzwonu wychodzi ${fmtPct(B20.bell, 0)}.”`,
    body: `Przy n × p = ${fmtNum(theoryMean(N0, P0))} rozkład dwumianowy jest skośny i schodkowy: z lewej ściana przy zerze, z prawej długi ogon. Dzwon o tej samej średniej i odchyleniu ma za cienki prawy ogon. Pole pod dzwonem od ${fmtInt(K_ALARM)} w górę to ${fmtPct(B20.bell, 1)}, a suma słupków od ${fmtInt(K_ALARM)} — ${fmtPct(B20.bars, 1)}: dzwon zaniża szansę ${krotnie(B20.ratio)}.\n\nPrzy dużym n × p kształt zbliża się do dzwonu i różnica maleje. Kiedy przybliżenie już wystarcza i jak je poprawić, mówi lekcja 3.19. Przy małych liczbach licz szansę wprost ze wzoru dwumianowego (\`binom.sf\`) — tak działa dokładny test dwumianowy z części 8.`,
    watch: `Porównaj odczyty „suma słupków” i „pole pod dzwonem”. Potem przesuń suwak n w górę i patrz, jak zmienia się „ile razy dzwon zaniża”.`,
    demo: bellDemo,
    fix: { lessonId: '3.19', text: 'Mapa pokrewieństw: kiedy przybliżenie działa' },
  },
];
