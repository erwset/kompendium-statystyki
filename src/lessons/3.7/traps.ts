/**
 * Lekcja 3.7 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „Hol w górę, Arena w dół — dwa odkrycia” — przełącznik „tylko dni z Holem ≥ 48”: histogramy pozostałych
 *      stref przesuwają się w lewo, średnia każdej spada do ok. (120 − średnia Holu) × 0,25;
 *   2. „Sprawdzam każdą strefę osobno” — akcja „kolejne 100 dni”: lampka nad dniem, w którym którakolwiek strefa
 *      przekroczyła ±2 odchylenia; słupki: odsetek dni z alarmem w każdej strefie i w którejkolwiek.
 * Dni losowane od razu wektorem (rozkład wielomianowy), każdy dzień z potomka jednego strumienia.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import { HOL, K, MEANS, N_DAY, PROBS, P_ANY_OUT, P_HOL_TRAP, P_OUT_ZONE, SD_K, STREAM_TRAP_MANY, STREAM_TRAP_SELECT, TRAP_DAYS, TRAP_HOL_MIN, TRAP_MAX_ROUNDS, TRAP_POOL, ZONE_NAMES, drawDays, outsideZones, round } from './model';
import { AX, ONE_PCT, SDK, type Box, STEP_BINS, dni, f2, histActors, histTop, p3, startow, term, zoneBins, zoneTag } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const LEFT = -11;
const TITLE_Y = 7.05;
const LEGEND_Y = 6.4;
const N = fmtInt(N_DAY);
const OTHER = 1;
const label = (key: string, pos: [number, number, number], text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

// ───────────────────────────── 1. dni z dużym Holem ─────────────────────────────

const BOXES: Box[] = Array.from({ length: K }, (_, i) => ({ x0: -10.6 + i * 4.45, x1: -10.6 + i * 4.45 + 3.95, y0: -5.2, h: 8.6 }));
/** Część reszty startów, która przypada jednej innej strefie: szansa strefy / (1 − szansa Holu). */
const PART = round(round(PROBS[OTHER], 4) / round(1 - PROBS[HOL], 4), 2);
/** Średnia Holu w dniach z Holem ≥ próg — rachunek bez losowania (ogon dwumianowy). */
let tailSum = 0;
for (let h = TRAP_HOL_MIN; h <= N_DAY; h++) tailSum += h * binomialPmf(h, N_DAY, PROBS[HOL]);
const HOL_SEL_MEAN = round(tailSum / P_HOL_TRAP, 1);
const OTHER_SEL_MEAN = round((N_DAY - HOL_SEL_MEAN) * PART, 1);

export interface SelectState {
  select: boolean;
  pool: Int32Array;
}

export const isPicked = (pool: ArrayLike<number>, d: number): boolean => pool[d * K + HOL] >= TRAP_HOL_MIN;
/** Liczba wybranych dni i średnie stref w nich (albo we wszystkich dniach). */
export function selectStats(s: SelectState): { days: number; means: number[] } {
  const sums = new Array(K).fill(0);
  let days = 0;
  for (let d = 0; d < TRAP_POOL; d++) {
    if (s.select && !isPicked(s.pool, d)) continue;
    days++;
    for (let z = 0; z < K; z++) sums[z] += s.pool[d * K + z];
  }
  return { days, means: sums.map((x) => (days > 0 ? x / days : 0)) };
}

const selectDemo: Demo<SelectState> = {
  params: [{ id: 'wybor', label: `Tylko dni z Holem ≥ ${fmtInt(TRAP_HOL_MIN)}`, kind: 'toggle', default: false }],
  intro: `${dni(TRAP_POOL)} zwyczajnych, po ${startow(N_DAY)}; losowanie punktu startu działa dobrze. Przełącznik zostawia tylko dni, w których Hol miał co najmniej ${fmtInt(TRAP_HOL_MIN)} startów — takie, które raport nazwałby „wzrostem w Holu”.`,
  init: (env) => ({ select: env.params.wybor === true, pool: drawDays(env.rng(STREAM_TRAP_SELECT), TRAP_POOL, N_DAY, PROBS) }),
  view(s) {
    const pick = s.select ? (d: number) => isPicked(s.pool, d) : undefined;
    const heights = ZONE_NAMES.map((_, z) => zoneBins(s.pool, z, STEP_BINS, TRAP_POOL, pick));
    const st = selectStats(s);
    const outline = { days: st.days, n: N_DAY, probs: PROBS, only: ZONE_NAMES.map((_, z) => !s.select || z !== HOL) };
    const h = histActors(BOXES, {
      bins: STEP_BINS,
      heights,
      top: histTop(heights.map((x, z) => (s.select && z === HOL ? [] : x)), outline, STEP_BINS),
      outline,
      orange: (z, v) => z === HOL && v >= TRAP_HOL_MIN,
      markers: ZONE_NAMES.map((_, z) => ({ z, value: st.means[z], text: s.select ? fmtFixed(st.means[z], 1) : undefined, tag: 'srednia' })),
      titles: [...ZONE_NAMES],
    });
    const labels: LabelItem[] = [
      ...h.labels,
      label('tytul', [LEFT, TITLE_Y, 0], s.select ? `Tylko dni z Holem ≥ ${fmtInt(TRAP_HOL_MIN)}: ${fmtInt(st.days)} z ${fmtInt(TRAP_POOL)}` : `Wszystkie dni: ${fmtInt(TRAP_POOL)}`, { style: 'title', anchor: 'left', keepLit: true }),
      label('legenda', [LEFT, LEGEND_Y, 0], 'klocki: wybrane dni · obrys: dwumianowy dla zwykłego dnia · kreska: średnia klocków', { style: 'muted', anchor: 'left' }),
      label('stopka', [LEFT, -7.0, 0], `oś pozioma: starty w strefie w dniu (${AX}) · pomarańczowe: Hol ≥ ${fmtInt(TRAP_HOL_MIN)}`, { style: 'muted', anchor: 'left' }),
    ];
    return {
      camera: CAM,
      actors: [...h.actors, { kind: 'labels', id: 'podpisy', items: labels }],
      caption: s.select ? 'Zostały dni z dużym Holem. Klocki pozostałych stref leżą na lewo od obrysu zwykłego dnia.' : 'Wszystkie dni: klocki każdej strefy pokrywają się z obrysem.',
    };
  },
  readouts(s): Readout[] {
    const st = selectStats(s);
    return [
      { label: s.select ? 'wybrane dni' : 'wszystkie dni', text: fmtInt(st.days), value: st.days },
      ...ZONE_NAMES.map((n, z): Readout => ({ label: `${n}: średnia ${s.select ? 'w wybranych dniach' : 'we wszystkich dniach'}`, text: f2(st.means[z]), value: round(st.means[z], 2), tag: zoneTag(z), strong: z !== HOL && s.select })),
    ];
  },
  formulas(s): LiveFormula[] {
    const st = selectStats(s);
    const hm = round(st.means[HOL], 2);
    return [
      {
        result: term('średnia jednej innej strefy, gdy Hol ma tyle', (N_DAY - hm) * PART, f2((N_DAY - hm) * PART)),
        expr: ['(', term('starty w dniu', N_DAY, N), '−', term('średnia Holu w tych dniach', hm, f2(hm), zoneTag(HOL)), ')', '×', term('część reszty dla jednej strefy', PART, fmtFixed(PART, 2))],
        note: 'Porównaj ze średnimi pozostałych stref w odczytach: zgadzają się, bo to jedno zjawisko — starty zabrane przez Hol.',
      },
    ];
  },
};

// ───────────────────────────── 2. pięć stref, jeden próg ─────────────────────────────

export interface ManyState {
  shown: number;
  pool: Int32Array;
}
const MAX_DAYS = TRAP_DAYS * TRAP_MAX_ROUNDS;

export function manyStats(s: ManyState): { any: number; zone: number[] } {
  const zone = new Array(K).fill(0);
  let any = 0;
  for (let d = 0; d < s.shown; d++) {
    const out = outsideZones(s.pool, d, N_DAY, PROBS);
    if (out.length > 0) any++;
    for (const z of out) zone[z]++;
  }
  return { any, zone };
}

const LAMPS = { x0: -10, x1: 10, y0: 2.4, y1: 5.3, cols: 20 };
/** Odsetek fałszywych alarmów, który analityk „pamięta” dla progu 2 odchyleń (reguła kciuka z rozkładu normalnego). */
const RULE = 0.05;
const BARS = { x0: -9.2, pitch: 3.6, w: 2.0, y0: -5.0, h: 5.4, max: 0.25 };

function manyView(s: ManyState): SceneSpec {
  const st = manyStats(s);
  const from = Math.max(0, Math.ceil(s.shown / TRAP_DAYS) - 1) * TRAP_DAYS;
  const lamps: BlockItem[] = [];
  const cw = (LAMPS.x1 - LAMPS.x0) / LAMPS.cols;
  const rows = TRAP_DAYS / LAMPS.cols;
  const rh = (LAMPS.y1 - LAMPS.y0) / rows;
  for (let i = 0; i < TRAP_DAYS; i++) {
    const d = from + i;
    const seen = d < s.shown;
    const out = seen ? outsideZones(s.pool, d, N_DAY, PROBS) : [];
    const hit = out.length > 0;
    lamps.push({
      key: i,
      pos: [LAMPS.x0 + ((i % LAMPS.cols) + 0.5) * cw, LAMPS.y1 - (Math.floor(i / LAMPS.cols) + 0.5) * rh, 0],
      size: [0.36, 0.36, 0.2],
      color: hit ? 'orange' : seen ? 'blueSoft' : 'muted',
      opacity: seen ? 1 : 0.25,
      glow: hit,
      tags: [hit ? 'alarm' : 'dzien'],
      info: seen ? `dzień ${fmtInt(d + 1)}: ${hit ? `poza ±${SDK} — ${out.map((z) => ZONE_NAMES[z]).join(', ')}` : 'wszystkie strefy w paśmie'}` : `dzień ${fmtInt(d + 1)}: jeszcze nie losowany`,
    });
  }
  const shares = [...st.zone.map((x) => x / s.shown), st.any / s.shown];
  const names = [...ZONE_NAMES, 'którakolwiek'];
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [];
  shares.forEach((v, i) => {
    const x = BARS.x0 + i * BARS.pitch;
    const hh = Math.max(0.02, Math.min(BARS.h, (BARS.h * v) / BARS.max));
    const isAny = i === K;
    bars.push({ key: i, pos: [x, BARS.y0 + hh / 2, 0], size: [BARS.w, hh, 0.2], color: isAny ? 'orange' : 'blue', tags: [isAny ? 'alarm' : zoneTag(i)], info: `${names[i]}: ${fmtPct(v, 1)} dni z alarmem` });
    labels.push(label(`w-${i}`, [x, BARS.y0 + hh + 0.4, 0], fmtPct(v, 1), { style: 'value', color: isAny ? 'orange' : undefined, tags: [isAny ? 'alarm' : zoneTag(i)] }));
    labels.push(label(`n-${i}`, [x, BARS.y0 - 0.45, 0], names[i], { style: 'muted' }));
  });
  const y5 = BARS.y0 + (BARS.h * RULE) / BARS.max;
  labels.push(
    label('piec', [BARS.x0 + K * BARS.pitch + BARS.w / 2 + 0.2, y5, 0], fmtPct(RULE), { style: 'muted', anchor: 'left' }),
    label('tytul', [LEFT, TITLE_Y, 0], `Zwyczajne dni: ${fmtInt(s.shown)}, w nich z alarmem ${fmtInt(st.any)}`, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], `lampki: ostatnie ${fmtInt(TRAP_DAYS)} dni, pomarańczowa = alarm · słupki: odsetek dni z alarmem`, { style: 'muted', anchor: 'left' }),
  );
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: 0.45 },
    { kind: 'blocks', id: 'odsetki', shape: 'box', items: bars },
    { kind: 'lines', id: 'prog', series: [{ key: 'piec', points: [[BARS.x0 - BARS.w / 2 - 0.2, y5, 0.5], [BARS.x0 + K * BARS.pitch + BARS.w / 2 + 0.1, y5, 0.5]], color: 'muted', dashed: true, width: 1.5 }] },
    { kind: 'axis', id: 'os-odsetki', from: [BARS.x0 - BARS.w / 2 - 0.2, BARS.y0, 0], to: [BARS.x0 + K * BARS.pitch + BARS.w / 2 + 0.2, BARS.y0, 0], ticks: [] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: `Losowanie działa dobrze w każdym dniu. Lampki i pomarańczowy słupek: dni, w których alarm „któraś strefa poza ±${SDK} odchylenia” by zadzwonił.` };
}

const manyDemo: Demo<ManyState> = {
  params: [],
  intro: `Każdy dzień ma ${startow(N_DAY)} i działające losowanie. Alarm dzwoni, gdy którakolwiek z pięciu stref odbiega od średniej o więcej niż ${fmtInt(SD_K)} odchylenia. Klikaj „Kolejne ${fmtInt(TRAP_DAYS)} dni bez żadnej zmiany” i patrz na pomarańczowy słupek.`,
  init: (env) => ({ shown: TRAP_DAYS, pool: drawDays(env.rng(STREAM_TRAP_MANY), MAX_DAYS, N_DAY, PROBS) }),
  view: manyView,
  actions: [
    {
      id: 'dni',
      label: `Kolejne ${fmtInt(TRAP_DAYS)} dni bez żadnej zmiany`,
      *run(s) {
        if (s.shown >= MAX_DAYS) return s;
        let cur = s;
        const target = Math.min(MAX_DAYS, s.shown + TRAP_DAYS);
        while (cur.shown < target) {
          cur = { ...cur, shown: Math.min(target, cur.shown + 10) };
          if (cur.shown < target) yield cur;
        }
        return cur;
      },
    },
  ],
  readouts(s): Readout[] {
    const st = manyStats(s);
    return [
      { label: 'dni z alarmem (którakolwiek strefa)', text: fmtInt(st.any), value: st.any, tag: 'alarm' },
      { label: 'odsetek dni z alarmem — w tych dniach', text: p3(st.any / s.shown), value: round(st.any / s.shown, 3), tag: 'alarm', strong: true },
      { label: 'odsetek dni z alarmem — ze wzoru', text: p3(P_ANY_OUT), value: round(P_ANY_OUT, 3), strong: true },
      { label: 'jedna strefa — ze wzoru (Hol)', text: p3(P_OUT_ZONE[HOL]), value: round(P_OUT_ZONE[HOL], 3) },
      { label: 'jedna strefa — ze wzoru (każda inna)', text: p3(P_OUT_ZONE[OTHER]), value: round(P_OUT_ZONE[OTHER], 3) },
    ];
  },
  formulas(s): LiveFormula[] {
    const st = manyStats(s);
    return [{ result: term('odsetek dni z alarmem', st.any / s.shown, p3(st.any / s.shown), 'alarm'), expr: [term('dni z alarmem', st.any, fmtInt(st.any), 'alarm'), '/', term('wszystkie dni', s.shown, fmtInt(s.shown))] }];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const SUM_ZONES = P_OUT_ZONE.reduce((a, b) => a + b, 0);

export const traps: Trap[] = [
  {
    id: 'dwa-odkrycia',
    title: 'Hol w górę, Arena w dół — dwa odkrycia',
    claim: '„Raport: wzrost w Holu i spadek w Galerii i Arenie — trzy zmiany ruchu.”',
    body: `Suma stref jest stała: każdego dnia ${startow(N_DAY)}. Jeśli przypadek dorzuci startów Holowi, innym strefom musi ich zabraknąć. W dniach z Holem ≥ ${fmtInt(TRAP_HOL_MIN)} Hol ma średnio ${fmtFixed(HOL_SEL_MEAN, 1)} startu, więc każdej z pozostałych stref przypada średnio (${N} − ${fmtFixed(HOL_SEL_MEAN, 1)}) × ${fmtFixed(PART, 2)} ≈ ${fmtFixed(OTHER_SEL_MEAN, 1)} zamiast ${fmtInt(MEANS[OTHER])}. „Spadek w Galerii i Arenie” to ten sam przypadek co „wzrost w Holu”, oglądany z drugiej strony — jedno zjawisko, nie trzy.\n\nGdy chcesz sprawdzić, czy skład stref się zmienił, zadaj jedno pytanie o wszystkie strefy naraz (test zgodności chi-kwadrat), a nie trzy osobne. Odsetki w wierszu tabeli zawsze sumują się do 100% — o tym, jak je czytać, mówi lekcja 1.12.`,
    watch: `Włącz przełącznik. Zostaną tylko dni z dużym Holem. Patrz na pozostałe cztery histogramy: klocki przesuną się w lewo od obrysu, a kreski średnich staną bliżej ${fmtFixed(OTHER_SEL_MEAN, 1)} niż ${fmtInt(MEANS[OTHER])}. Porównaj odczyty ze wzorem pod sceną.`,
    demo: selectDemo,
    fix: { lessonId: '8.E1', text: 'Test chi-kwadrat zgodności: wszystkie strefy w jednym pytaniu' },
  },
  {
    id: 'kazda-osobno',
    title: 'Sprawdzam każdą strefę osobno',
    claim: `„Próg ${SDK} odchylenia daje ${fmtPct(RULE)} fałszywych alarmów, więc sprawdzam nim każdą strefę.”`,
    body: `Dla jednej strefy alarm bez powodu dzwoni w ok. ${fmtPct(P_OUT_ZONE[HOL], 0)} zwyczajnych dni (Hol ${p3(P_OUT_ZONE[HOL])}, każda inna ${p3(P_OUT_ZONE[OTHER])}). Ale stref jest pięć, a alarm dzwoni, gdy przekroczy próg którakolwiek. Taki alarm dzwoni w ${fmtPct(P_ANY_OUT, 0)} zwyczajnych dni: średnio 1 dzień na ${fmtInt(Math.round(1 / P_ANY_OUT))}. To trochę mniej niż suma pięciu szans (${p3(SUM_ZONES)}), bo w dniu, w którym wystaje Hol, często wystaje też inna strefa — są związane sumą.\n\nIm więcej rzeczy sprawdzasz naraz, tym częściej któraś przekroczy próg z czystego przypadku. Lekcja 7.8 pokazuje, jak poprawić próg przy wielu porównaniach; dla zestawu stref lepszy jest jeden test zgodności dla wszystkich naraz.`,
    watch: `Klikaj „Kolejne ${fmtInt(TRAP_DAYS)} dni bez żadnej zmiany”. Po kilkuset dniach słupki pojedynczych stref ustawiają się w okolicy ${ONE_PCT}, poniżej przerywanej linii ${fmtPct(RULE)}. Pomarańczowy słupek „którakolwiek” stoi kilka razy wyżej.`,
    demo: manyDemo,
    fix: { lessonId: '7.8', text: 'Wiele porównań naraz: jak nie dać się przypadkowi' },
  },
];
