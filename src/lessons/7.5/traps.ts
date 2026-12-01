/**
 * Lekcja 7.5 — pułapki: „mniejsze p = większy efekt”, iloraz szans czytany jak ryzyko względne, tabelka progów d.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Env, SceneSpec, Trap } from '../../engine/types';
import { COMMON_P0, DIFF_A, DIFF_B, DURATION_SD, N_A, N_B, RARE_P0, RR_FIXED, SD, THRESH_MS, bigSample, odds, pOfZ, round, seDiff } from './model';
import { CAM_TRAP, ciText, diffScene, pText, ratioChart } from './scene';

// ───────────────────────────── 1. mniejsze p ─────────────────────────────

/** d z trzema miejscami, jak w krokach (0,013); liczby przy n sesjach tą samą funkcją co krok 6. */
const D_B = round(Math.abs(DIFF_B) / SD, 3);
const trap1 = bigSample;
const nOf = (env: Env): number => Math.min(N_B, Math.max(N_A, Math.round(Number(env.params.n) || N_A)));
const demo1: Demo<Record<string, never>> = {
  params: [{ id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N_A, min: N_A, max: N_B, step: 1, scale: 'log', format: (v) => fmtInt(Math.round(v)) }],
  init: () => ({}),
  view: (_d, env) => {
    const n = nOf(env), t = trap1(n);
    return diffScene({
      camera: CAM_TRAP, domain: [-2, 2], x0: -8, x1: 8, axisY: -3.5, bandTop: 4, thr: THRESH_MS, ticks: 4,
      rows: [{ key: 'c', title: `${fmtFixed(DIFF_B, 2)} ms przy ${fmtInt(n)} + ${fmtInt(n)} sesji: przedział ${ciText(t.lo, t.hi)}`, diff: DIFF_B, lo: t.lo, hi: t.hi, y: 0.6, note: `p = ${pText(t.p)}, d = ${fmtFixed(D_B, 3)}`, noteColor: 'orange' }],
      caption: `Ten sam efekt ${fmtFixed(DIFF_B, 2)} ms przy coraz większej liczbie sesji.`,
      bandText: 'za mało, żeby się liczyło',
    });
  },
  readouts: (_d, env) => {
    const t = trap1(nOf(env));
    return [
      { label: 'd Cohena', text: `${fmtFixed(D_B, 3)} — d się nie zmienia`, strong: true },
      { label: 'miara testowa', text: fmtFixed(t.z, 2), value: t.z },
      { label: 'wartość p', text: pText(t.p), strong: true },
    ];
  },
  intro: `Przesuwaj liczbę sesji od ${fmtInt(N_A)} do ${fmtInt(N_B)}.`,
};

// ───────────────────────────── 2. iloraz szans jak ryzyko względne ─────────────────────────────

const p0Of = (env: Env): number => Math.min(COMMON_P0, Math.max(RARE_P0, Number(env.params.p0) || COMMON_P0));
const orOf = (p0: number): number => odds(RR_FIXED * p0) / odds(p0);
const demo2: Demo<Record<string, never>> = {
  params: [{ id: 'p0', label: 'Odsetek awarii przed', kind: 'slider', default: COMMON_P0, min: RARE_P0, max: COMMON_P0, step: 0.01, format: (v) => fmtPct(v) }],
  init: () => ({}),
  view: (_d, env): SceneSpec => ({ camera: CAM_TRAP, actors: ratioChart(p0Of(env), RR_FIXED, { x0: -7, x1: 8.5, y0: -4.5, y1: 5 }), caption: 'Niebieska linia: ryzyko względne. Pomarańczowa: iloraz szans.' }),
  readouts: (_d, env) => {
    const p0 = p0Of(env), or = orOf(p0);
    return [
      { label: 'odsetek awarii przed → po', text: `${fmtPct(p0, 1)} → ${fmtPct(RR_FIXED * p0, 1)}` },
      { label: 'ryzyko względne (naprawdę mniej awarii o)', text: `${fmtFixed(RR_FIXED, 2)} (${fmtPct(1 - RR_FIXED)})`, strong: true },
      { label: 'iloraz szans', text: fmtFixed(or, 2), value: or, strong: true },
      { label: '„1 − iloraz szans” — tyle mniej wynosi kurs', text: fmtPct(1 - round(or, 2)), value: 1 - round(or, 2) },
    ];
  },
  intro: `Zacznij od ${fmtPct(COMMON_P0)} i zjeżdżaj w dół do ${fmtPct(RARE_P0)}.`,
};

// ───────────────────────────── 3. tabelka progów ─────────────────────────────

const D_A = round(Math.abs(DIFF_A) / SD, 3);
/** Umowne progi Cohena: „mały / średni / duży” efekt. */
const COHEN_TABLE = [0.2, 0.5, 0.8] as const;
const METRICS = [
  { sd: SD, unit: 'ms', name: 'czas klatki', digits: 2 },
  { sd: round(DURATION_SD, 1), unit: 'min', name: 'długość sesji', digits: 1 },
] as const;
const metricOf = (env: Env) => METRICS[env.params.dlugosc === true ? 1 : 0];
const demo3: Demo<Record<string, never>> = {
  params: [{ id: 'dlugosc', label: 'Metryka: długość sesji (wyłączone: czas klatki)', kind: 'toggle', default: false }],
  init: () => ({}),
  view: (_d, env): SceneSpec => {
    const m = metricOf(env), max = 2 * m.sd, X0 = -8, X1 = 8, xOf = (v: number): number => X0 + (v / max) * (X1 - X0);
    const shift = D_A * m.sd;
    const actors: ActorSpec[] = [
      {
        kind: 'axis', id: 'os', from: [X0, -2, 0], to: [X1, -2, 0], tickDir: [0, -1, 0], title: `zmiana średniej (${m.unit})`,
        ticks: [0, 0.5, 1].map((tt) => ({ t: tt, label: `${fmtNum(tt * max, m.digits)} ${m.unit}` })),
      },
      { kind: 'lines', id: 'odcinki', series: [
        { key: 'sd', points: [[xOf(0), 3, 0], [xOf(m.sd), 3, 0]], color: 'blue', width: 4 },
        { key: 'efekt', points: [[xOf(0), 0.5, 0], [xOf(shift), 0.5, 0]], color: 'orange', width: 6, tags: ['efekt'] },
      ] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'sd', pos: [xOf(0), 3.8, 0.2], text: `jedno odchylenie sesji: ${fmtNum(m.sd, m.digits)} ${m.unit}`, anchor: 'left', color: 'blue' },
        { key: 'efekt', pos: [xOf(0), 1.3, 0.2], text: `d = ${fmtFixed(D_A, 3)} odchylenia = ${fmtFixed(shift, m.digits)} ${m.unit}`, anchor: 'left', color: 'orange', tags: ['efekt'] },
      ] },
    ];
    return { camera: CAM_TRAP, actors, caption: `To samo d, metryka: ${m.name}.` };
  },
  readouts: (_d, env) => {
    const m = metricOf(env), shift = D_A * m.sd;
    return [
      { label: 'd Cohena', text: fmtFixed(D_A, 3), value: D_A },
      { label: `zmiana w jednostkach (${m.name})`, text: `${fmtFixed(shift, m.digits)} ${m.unit}`, value: shift, strong: true },
    ];
  },
  intro: 'Przełącz metrykę: d to samo, zmiana w jednostkach zupełnie inna.',
};

const S3 = METRICS[1];
export const traps: Trap[] = [
  {
    id: '7.5-pulapka-p',
    title: 'Mniejsze p, silniejszy efekt',
    claim: `„p = ${fmtFixed(pOfZ(Math.abs(DIFF_B) / seDiff(SD, N_B)), 5)} to silniejszy efekt niż p = ${fmtFixed(pOfZ(Math.abs(DIFF_A) / seDiff(SD, N_A)), 2)}.”`,
    body: `Kusi, bo „bardziej istotne” brzmi jak „ważniejsze”. Ale [[wartość p]] zależy od dwóch rzeczy naraz: od wielkości efektu i od liczby sesji. Miara testowa = d × √(sesji / 2), więc ten sam maleńki d = ${fmtFixed(D_B, 3)} daje dowolnie małe p, jeśli tylko zbierzemy dość danych. Przy ${fmtInt(N_A)} sesjach na grupę p = ${pText(trap1(N_A).p)}, przy ${fmtInt(N_B)}: p = ${pText(trap1(N_B).p)}.`,
    watch: 'Przesuwaj liczbę sesji: p spada o rzędy wielkości, przedział się zwęża, a d stoi w miejscu. Przedział cały czas leży w pasie.',
    demo: demo1,
    fix: { lessonId: '7.6', text: 'Test i przedział to to samo' },
  },
  {
    id: '7.5-pulapka-iloraz',
    title: 'Iloraz szans czytany jak ryzyko względne',
    claim: `„Iloraz szans ${fmtFixed(orOf(COMMON_P0), 2)}: awarii jest o ${fmtPct(1 - round(orOf(COMMON_P0), 2))} mniej.”`,
    body: `Kusi, bo [[iloraz szans]] wygląda jak [[ryzyko względne]]. Przy częstym zdarzeniu (${fmtPct(COMMON_P0)} → ${fmtPct(RR_FIXED * COMMON_P0)}) awarii jest o ${fmtPct(1 - RR_FIXED)} mniej. ${fmtFixed(orOf(COMMON_P0), 2)} to zmiana [[kurs|kursu]] (z awarią / bez awarii), nie odsetka. Obie miary zgadzają się tylko przy rzadkich zdarzeniach.`,
    watch: 'Zjeżdżaj suwakiem w dół: przy kilku procentach linie prawie się pokrywają, a im częstsze awarie, tym bardziej pomarańczowa odjeżdża w dół.',
    demo: demo2,
    fix: { lessonId: '9.8', text: 'Regresja logistyczna' },
  },
  {
    id: '7.5-pulapka-tabelka',
    title: 'Tabelka progów zamiast produktu',
    claim: `„d = ${fmtFixed(D_A, 3)} to według tabelki «średni efekt», więc wystarczy.”`,
    body: `Kusi, bo tabelki z progami ${COHEN_TABLE.map((v) => fmtNum(v)).join(' / ')} są wszędzie. Ale umowne progi nic nie wiedzą o produkcie. ${fmtFixed(D_A, 3)} odchylenia czasu klatki to ${fmtFixed(D_A * SD, 2)} ms, czyli dużo. ${fmtFixed(D_A, 3)} odchylenia długości sesji (odchylenie ${fmtNum(S3.sd, 1)} min) to ${fmtFixed(D_A * S3.sd, 1)} min: czy to dużo, zależy od celu zmiany. O ważności decyduje [[próg ważności]] w jednostkach metryki.`,
    watch: 'Przełącz metrykę: d się nie zmienia, a zmiana w jednostkach skacze z milisekund na minuty.',
    demo: demo3,
    fix: { lessonId: '13.1', text: 'Od pytania do metryki' },
  },
];
