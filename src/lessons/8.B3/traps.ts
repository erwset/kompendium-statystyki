/**
 * Lekcja 8.B3 — pułapki: (1) „długi ogon, więc t odpada”, (2) „Welch istotny, więc typowa sesja przyspieszyła”,
 * (3) „duże t = ogromna zmiana”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { dotRows, flatCamera, normalPdf } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { axisTicks } from '../../engine/scales';
import { median } from '../../stats/describe';
import { pValueT, welchTTest } from '../../stats/htest';
import { exactPermutationTest } from '../../stats/permutation';
import { ALPHA, HUGE_EFFECT, HUGE_N_VALUES, HUGE_SD, MEAN_BEFORE, SD_BEFORE, TAIL_AFTER_VALUES, TAIL_BEFORE, TAIL_MEDIAN_MIN, TAIL_SIGMA, lessonData, meanOf, rescale } from './model';

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const BAND = { x0: -10, x1: 10, y0: -1.6, y1: 6.2 };

// ───────────────────────────── pułapka 1: długi ogon ─────────────────────────────

const T1_WORLDS = 1000;
const T1_CHUNK = 50;
const T1_DOMAIN: [number, number] = [0, 90];
const BELL_MEAN = TAIL_MEDIAN_MIN * Math.exp((TAIL_SIGMA * TAIL_SIGMA) / 2);
const BELL_SD = BELL_MEAN / 3;

interface TailState {
  n: number;
  tail: boolean;
  before: number[];
  after: number[];
  worlds: { done: number; alarms: number; low: number } | null;
}

function tailDraw(n: number, tail: boolean, rng: { normal(): number }): { before: number[]; after: number[] } {
  const one = (): number => (tail ? TAIL_MEDIAN_MIN * Math.exp(TAIL_SIGMA * rng.normal()) : Math.max(0, BELL_MEAN + BELL_SD * rng.normal()));
  return { before: Array.from({ length: TAIL_BEFORE }, one), after: Array.from({ length: n }, one) };
}

const clampShown = (xs: number[]): number[] => xs.map((x) => Math.min(x, T1_DOMAIN[1]));

const tailDemo: Demo<TailState> = {
  intro: `Świat bez efektu: obie grupy z tego samego rozkładu długości sesji. Wybierz kształt i liczebność „po”, potem puść ${fmtInt(T1_WORLDS)} światów.`,
  params: [
    { id: 'nPo', label: 'sesji po', kind: 'slider', default: TAIL_BEFORE, values: TAIL_AFTER_VALUES, format: (v) => fmtInt(v) },
    { id: 'ogon', label: 'długi ogon (log-normalny)', kind: 'toggle', default: true },
  ],
  init: (env: Env) => {
    const n = Number(env.params.nPo);
    const tail = env.params.ogon === true;
    return { n, tail, ...tailDraw(n, tail, env.rng(11)), worlds: null };
  },
  view: (s) => {
    const rows = dotRows({ id: 'p1', groups: [{ values: clampShown(s.before), color: 'blue', name: 'przed' }, { values: clampShown(s.after), color: 'orange', name: 'po' }], domain: T1_DOMAIN, band: BAND, axisTitle: 'długość sesji (min)' });
    const labels: LabelItem[] = s.worlds
      ? [{ key: 'w', pos: [BAND.x0, BAND.y0 - 1.3, 0], text: `${fmtInt(s.worlds.done)} światów: alarmy ${fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1)}, z tego „po krótsze” ${fmtPct(s.worlds.low / Math.max(1, s.worlds.done), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return { camera: CAM, actors: [...rows.actors, { kind: 'labels', id: 'p1-worlds', items: labels }], caption: 'Jeden świat bez efektu; długie sesje ucięte na brzegu osi.' };
  },
  readouts: (s) => {
    const r = welchTTest(s.before, s.after);
    const out: Readout[] = [
      { label: 't Welcha (ten świat)', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: 'wartość p (ten świat)', text: fmtP(r.pValue) },
    ];
    if (s.worlds) out.push({ label: 'odsetek fałszywych alarmów', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(T1_WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(12);
        let w = { done: 0, alarms: 0, low: 0 };
        for (let i = 0; i < T1_WORLDS; i++) {
          const d = tailDraw(s.n, s.tail, rng);
          const r = welchTTest(d.before, d.after);
          const alarm = r.pValue < ALPHA;
          w = { done: w.done + 1, alarms: w.alarms + (alarm ? 1 : 0), low: w.low + (alarm && r.statistic < 0 ? 1 : 0) };
          if ((i + 1) % T1_CHUNK === 0 && i + 1 < T1_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / T1_WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: średnia ≠ typowa sesja ─────────────────────────────

const WS_BEFORE = [19.4, 20.1, 20.6, 21.0, 21.5, 22.1, 22.8, 24.6];
const WS_AFTER = [16.8, 17.3, 17.9, 18.4, 18.9, 19.5, 20.3, 33.0];
const STUTTER_MS = 12;

interface MeanState {
  set: 'warsztat' | 'arena';
  before: number[];
  after: number[];
}

const meanDemo: Demo<MeanState> = {
  intro: 'Warsztat (8.B1): mediana spadła wyraźnie, a Welch nic nie widzi. Arena bez efektu: dokładaj sesje z przycięciami do grupy „po” — średnia i t jadą, mediana prawie stoi.',
  params: [
    { id: 'zestaw', label: 'dane', kind: 'choice', default: 'warsztat', options: [{ value: 'warsztat', label: `Warsztat, ${fmtInt(WS_BEFORE.length)} + ${fmtInt(WS_AFTER.length)}` }, { value: 'arena', label: 'Arena bez efektu' }] },
    { id: 'przyciecia', label: 'sesji z przycięciami w „po” (Arena)', kind: 'slider', default: 0, min: 0, max: 6, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    if (env.params.zestaw !== 'arena') return { set: 'warsztat', before: WS_BEFORE, after: WS_AFTER };
    const d = lessonData(env.rng(13));
    const after = rescale(d.after, MEAN_BEFORE, SD_BEFORE);
    const k = Number(env.params.przyciecia);
    return { set: 'arena', before: d.before, after: after.map((x, i) => (i < k ? x + STUTTER_MS : x)) };
  },
  view: (s) => {
    const hi = Math.max(34, ...s.before, ...s.after);
    const rows = dotRows({ id: 'p2', groups: [{ values: s.before, color: 'blue', name: 'przed' }, { values: s.after, color: 'orange', name: 'po' }], domain: [10, Math.ceil(hi / 2) * 2], band: BAND, axisTitle: 'średni czas klatki sesji (ms)' });
    return { camera: CAM, actors: rows.actors, caption: s.set === 'warsztat' ? 'Warsztat: jedna sesja „po” z serią przycięć.' : 'Arena bez efektu z dołożonymi sesjami z przycięciami.' };
  },
  readouts: (s) => {
    const r = welchTTest(s.before, s.after);
    const dMean = meanOf(s.after) - meanOf(s.before);
    const dMed = median(s.after) - median(s.before);
    const out: Readout[] = [
      { label: 'różnica średnich', text: `${fmtFixed(dMean, 2)} ms`, value: dMean },
      { label: 't Welcha', text: fmtFixed(r.statistic, 2), value: r.statistic },
      { label: 'wartość p Welcha', text: fmtP(r.pValue), strong: true },
      { label: 'różnica median', text: `${fmtFixed(dMed, 2)} ms`, value: dMed, strong: true },
    ];
    if (s.set === 'warsztat') {
      const perm = exactPermutationTest(s.before, s.after, { statistic: 'median' });
      out.push({ label: 'p permutacyjne dla mediany (dokładne)', text: fmtP(perm.pValue) });
    }
    return out;
  },
};

// ───────────────────────────── pułapka 3: ogromna próba ─────────────────────────────

interface HugeState {
  n: number;
}

const hugeDemo: Demo<HugeState> = {
  intro: `Stała różnica ${fmtNum(HUGE_EFFECT, 1)} ms przy odchyleniu sesji ${fmtNum(HUGE_SD, 2)} ms. Zwiększaj liczbę sesji w grupie i patrz na t, p i d.`,
  params: [{ id: 'n', label: 'sesji w każdej grupie', kind: 'slider', default: HUGE_N_VALUES[0], values: HUGE_N_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n) }),
  view: () => {
    const domain: [number, number] = [MEAN_BEFORE - 4 * HUGE_SD, MEAN_BEFORE + 4 * HUGE_SD];
    const pts = (mean: number): Array<[number, number, number]> =>
      Array.from({ length: 121 }, (_, i) => {
        const v = domain[0] + ((domain[1] - domain[0]) * i) / 120;
        return [BAND.x0 + ((v - domain[0]) / (domain[1] - domain[0])) * (BAND.x1 - BAND.x0), BAND.y0 + 1 + normalPdf((v - mean) / HUGE_SD) * 12, 0] as [number, number, number];
      });
    return {
      camera: CAM,
      actors: [
        { kind: 'lines', id: 'p3-curves', series: [{ key: 'przed', points: pts(MEAN_BEFORE), color: 'blue', width: 3 }, { key: 'po', points: pts(MEAN_BEFORE + HUGE_EFFECT), color: 'orange', width: 3, dashed: true }] },
        { kind: 'axis', id: 'p3-axis', from: [BAND.x0, BAND.y0 + 1, 0], to: [BAND.x1, BAND.y0 + 1, 0], ticks: axisTicks(domain, 4, fmtInt), title: 'czas klatki sesji (ms)' },
      ],
      caption: 'Rozkłady sesji przed i po: prawie się pokrywają, niezależnie od liczby sesji.',
    };
  },
  readouts: (s) => {
    const se = HUGE_SD * Math.sqrt(2 / s.n);
    const t = HUGE_EFFECT / se;
    return [
      { label: 'różnica', text: `${fmtNum(HUGE_EFFECT, 1)} ms`, value: HUGE_EFFECT },
      { label: 'błąd standardowy różnicy', text: `${fmtFixed(se, 3)} ms`, value: se },
      { label: 't', text: fmtFixed(t, 2), value: t, strong: true },
      { label: 'wartość p', text: fmtP(pValueT(t, 2 * s.n - 2, 'two-sided')), strong: true },
      { label: 'd Cohena', text: fmtFixed(HUGE_EFFECT / HUGE_SD, 2), value: HUGE_EFFECT / HUGE_SD },
    ];
  },
};

const hugeN = HUGE_N_VALUES[HUGE_N_VALUES.length - 1];
const hugeT = HUGE_EFFECT / (HUGE_SD * Math.sqrt(2 / hugeN));

export const traps: Trap[] = [
  {
    id: '8.B3-t1',
    title: 'Długi ogon, więc test t odpada',
    claim: 'Czasy klatki i długości sesji mają długi ogon, a test t zakłada normalność — więc t tu nie działa.',
    body: `Test t potrzebuje rozkładu bliskiego dzwonu dla **średnich**, nie dla danych. Przy ${fmtInt(TAIL_BEFORE)} + ${fmtInt(TAIL_BEFORE)} sesjach nawet długość sesji (log-normalna) daje fałszywe alarmy blisko nominalnych ${fmtPct(ALPHA)}. Kłopot zaczyna się dopiero przy małej grupie z długim ogonem — wtedy odsetek rośnie, i to prawie tylko w jedną stronę.`,
    watch: 'Ustaw mało sesji „po” z długim ogonem i puść światy: większość alarmów to „po krótsze”, bo mała grupa rzadko łapie długie sesje.',
    demo: tailDemo,
    fix: { lessonId: '8.B5', text: 'Gdy pytanie dotyczy kolejności („zwykle krótsze”), a nie średniej — test Manna–Whitneya.' },
  },
  {
    id: '8.B3-t2',
    title: 'Welch istotny, więc typowa sesja przyspieszyła',
    claim: 'Średnia spadła istotnie — czyli typowa sesja jest szybsza.',
    body: 'Welch pyta o średnią. Kilka sesji z przycięciami potrafi przesunąć średnią (i t) w każdą stronę, prawie nie ruszając typowej sesji. W Warsztacie jest odwrotnie: mediana spadła wyraźnie, a jedna sesja z serią przycięć schowała to przed Welchem.',
    watch: 'Porównaj różnicę średnich, t i różnicę median w obu zestawach.',
    demo: meanDemo,
    fix: { lessonId: '8.B1', text: 'Test permutacyjny z miarą dobraną do pytania (np. medianą).' },
  },
  {
    id: '8.B3-t3',
    title: 'Ogromne t to ogromna zmiana',
    claim: `t = ${fmtFixed(hugeT, 1)} — to musi być ogromna zmiana.`,
    body: `t rośnie z wielkością sygnału, ale też z pierwiastkiem z liczby sesji. Przy ${fmtInt(hugeN)} + ${fmtInt(hugeN)} sesjach różnica ${fmtNum(HUGE_EFFECT, 1)} ms daje t = ${fmtFixed(hugeT, 2)}, a d Cohena tylko ${fmtFixed(HUGE_EFFECT / HUGE_SD, 2)} — zmiana niewidoczna dla gracza.`,
    watch: 'Przesuwaj liczbę sesji: t i p zmieniają się mocno, różnica w ms i d Cohena stoją.',
    demo: hugeDemo,
    fix: { lessonId: '7.5', text: 'Wielkość efektu obok wartości p.' },
  },
];
