/**
 * Lekcja 8.E3 — pułapki: (1) „KS nie odrzucił, więc ogon jest zgodny”, (2) „AD odrzucił, więc mediana jest inna”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Readout, Trap } from '../../engine/types';
import { median } from '../../stats/describe';
import {
  CUTS, DOCZYT_MULT, DOCZYT_SHARE, LOADS, MEDIAN_SPEC, N, P99, POWER_AD, POWER_KS, SHIFT_DEMO, SIGMA, SPEC_CURVE, STREAM_TRAP1, STREAM_TRAP1_TRIALS, TAIL_SHARE,
  lessonData, tailCount,
} from './model';
import { SHARE_PARAM, SHIFT_PARAM, TRIALS, makeDemo } from './sandbox';
import { ZONE_HIGH, ZONE_LOW, camFor, numbers, stairsActors, weightActors } from './scene';

const AREA = SCENE_AREA.pulapki;

// ───────────────────────────── pułapka 1: KS nie widzi ogona ─────────────────────────────

const ksDemo = makeDemo({
  fixed: true,
  params: [SHARE_PARAM, SHIFT_PARAM],
  intro: `Ładowania losowane ze specyfikacji w próbach po ${fmtInt(N)}; „doczyt” wydłuża wybrany odsetek ładowań ${krotnie(DOCZYT_MULT, 1)}. Ustawienia startowe to opowieść lekcji: ${fmtPct(DOCZYT_SHARE)} doczytów, bez przesunięcia mediany. Kliknij „${fmtInt(TRIALS)} prób”.`,
  area: AREA,
  viewWidth: 22,
  stairs: { x0: -10.4, x1: 10.4, y0: -0.6, y1: 6.6 },
  weights: { x0: -10.4, x1: 10.4, y0: -6.8, y1: -2.5 },
  caption: 'Jedna próba: schodki i krzywa, niżej pole ważonych kwadratów odstępu.',
  stream: STREAM_TRAP1,
  trialStream: STREAM_TRAP1_TRIALS,
});

// ───────────────────────────── pułapka 2: AD nie mówi, gdzie ─────────────────────────────

interface BreakdownState {
  show: boolean;
}

const MED = median(LOADS);
const breakdownDemo: Demo<BreakdownState> = {
  intro: `Te same ${fmtCount(N, 'ładowanie', 'ładowania', 'ładowań')} co w krokach. Włącz „pokaż rozbicie A²”: pole ważonych kwadratów odstępu dzieli się na dolne ${fmtPct(CUTS[0])}, środek i górne ${fmtPct(1 - CUTS[1])} osi dystrybuanty.`,
  params: [{ id: 'rozbicie', label: 'pokaż rozbicie A²', kind: 'toggle', default: false }],
  init: (env) => ({ show: env.params.rozbicie === true }),
  view: (s) => {
    const sample = { xs: LOADS, curve: SPEC_CURVE };
    return {
      camera: camFor(AREA.W, AREA.H, 22),
      actors: [
        ...stairsActors(sample, { band: { x0: -10.4, x1: 10.4, y0: -0.6, y1: 6.6 }, tail: true, medians: true }),
        ...weightActors(sample, { band: { x0: -10.4, x1: 10.4, y0: -6.8, y1: -2.5 }, weight: 0, area: s.show ? 1 : 0, zones: s.show, hot: s.show, stagger: true }),
      ],
      caption: s.show ? `Pole ważonych kwadratów odstępu: ${ZONE_HIGH} osi dystrybuanty ma mocniejszy kolor.` : 'Kreski median: deklarowanej i z danych.',
    };
  },
  readouts: () => {
    const m = numbers(lessonData());
    const out: Readout[] = [
      { label: 'mediana danych', text: `${fmtFixed(MED, 2)} s`, value: MED },
      { label: 'mediana specyfikacji', text: `${fmtFixed(MEDIAN_SPEC, 1)} s`, value: MEDIAN_SPEC },
      { label: 'A²', text: fmtFixed(m.a2, 2), value: m.a2, strong: true },
      { label: 'wartość p (AD)', text: fmtP(m.p), value: m.p },
      { label: `A²: ${ZONE_LOW} osi dystrybuanty`, text: fmtFixed(m.pieces[0], 2), value: m.pieces[0] },
      { label: 'A²: środek', text: fmtFixed(m.pieces[1], 2), value: m.pieces[1] },
      { label: `A²: ${ZONE_HIGH}`, text: fmtFixed(m.pieces[2], 2), value: m.pieces[2], strong: true },
    ];
    return out;
  },
};

const dataMed = numbers(lessonData());
const medShift = Math.log(MED / MEDIAN_SPEC) / SIGMA;

export const traps: Trap[] = [
  {
    id: '8.E3-t1',
    title: 'KS nie odrzucił, więc ogon jest zgodny',
    claim: `„Test KS dał p = ${fmtFixed(dataMed.pKs, 2)}, więc specyfikacja jest potwierdzona, także w ogonie”`,
    body: `KS patrzy na największy pionowy odstęp w punktach procentowych i jest najczulszy w środku osi. Niezgodność w ogonie przesuwa schodki o kilka punktów procentowych i ginie wśród zwykłych wahań. Gdy ${fmtPct(DOCZYT_SHARE)} ładowań jest wydłużonych ${krotnie(DOCZYT_MULT, 1)}, w próbach po ${fmtInt(N)} ładowań KS alarmuje w ok. ${fmtPct(POWER_KS)} prób, a AD w ok. ${fmtPct(POWER_AD)}. Obie liczby są niskie, więc brak alarmu to „brak dowodu”, nie „dowód braku” (zob. 7.12). Przy przesunięciu całej mediany o ${fmtPct(SHIFT_DEMO)} oba testy alarmują w większości prób.`,
    watch: `Zostaw ${fmtPct(DOCZYT_SHARE)} doczytów i kliknij „${fmtInt(TRIALS)} prób”: alarmy KS ok. ${fmtPct(POWER_KS)}, AD ok. ${fmtPct(POWER_AD)}. Potem ustaw doczyt 0 i przesunięcie +${fmtPct(SHIFT_DEMO)}: oba testy alarmują w większości prób.`,
    demo: ksDemo,
    fix: { lessonId: '8.E2', text: 'Test Kołmogorowa–Smirnowa: co widzi, a czego nie widzi' },
  },
  {
    id: '8.E3-t2',
    title: 'AD odrzucił, więc mediana jest inna',
    claim: '„Anderson–Darling odrzucił zgodność, więc typowe ładowanie jest dłuższe niż w specyfikacji”',
    body: `Test zgodności mówi tylko, że coś się nie zgadza. Gdzie, pokazuje rozbicie A²: tu górne ${fmtPct(1 - CUTS[1])} osi daje ${fmtFixed(dataMed.pieces[2], 2)} z ${fmtFixed(dataMed.a2, 2)}. Mediana danych (${fmtFixed(MED, 2)} s) różni się od deklarowanych ${fmtFixed(MEDIAN_SPEC, 1)} s o ${fmtFixed(medShift, 1)} rozrzutu logarytmów, a ponad p99 (${fmtFixed(P99, 2)} s) jest ${fmtPct(tailCount(LOADS, P99) / N)} ładowań zamiast ${fmtPct(TAIL_SHARE)}. Typowe ładowanie jest w porządku, wlecze się co dziesiąte.`,
    watch: `Włącz „pokaż rozbicie A²”: trzy liczby i podświetlone ${ZONE_HIGH} osi. Porównaj dwie kreski median.`,
    demo: breakdownDemo,
    fix: { lessonId: '8.B9', text: 'Percentyle zamiast jednej miary: gdzie leży niezgodność' },
  },
];
