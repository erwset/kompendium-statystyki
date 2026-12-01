/**
 * Lekcja 3.5 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „błędy przychodzą pojedynczo” — przełącznik „paczki po 5”: na osi czasu kreski w grupach, histogram z dziurami
 *      (0, 5, 10…), wskaźnik rozproszenia ok. 5, minut z co najmniej 7 ok. 130 zamiast 20;
 *   2. „tempo jest stałe przez całą dobę” — przełącznik „rytm dobowy”: oś 24 godzin, słupki tempa i lampki alarmów
 *      nad godzinami; minut z co najmniej 7 ok. 110, prawie wszystkie wieczorem, a o 4:00 żadnej.
 * Ta sama średnia dobowa 2,5 błędu na minutę w obu pokazach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { BATCH, DAY, EVENING_HOUR, HOUR, K_ALARM, NIGHT_HOUR, RATE0, STEP_BINS, STREAM_TRAP, STREAM_TRAP_RHYTHM, atLeast, atLeastBatch, countAtLeast, dataStats, drawMain, expectedShareAtLeast, rhythmFactor, round, windowCounts, windowMeans, type Draws } from './model';
import { type Layout, type HistLook, histActors, histTop, minut, p4, rateText, sceneOf, term } from './scene';

export const TRAP_LAYOUT: Layout = {
  cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 },
  left: -11,
  right: 11,
  titleY: 7.05,
  legendY: 6.4,
  tl: { x0: -10, x1: 10, y: 4.4, colTop: 3.55, colBottom: 1.05 },
  stripY: 5.6,
  box: { x0: -9.3, x1: 10.4, y0: -5.5, h: 5.0 },
};
const L = TRAP_LAYOUT;
const R = rateText(RATE0);
const hourText = (h: number): string => `${fmtInt(h)}:00`;

function dayHist(v: Int32Array): HistLook {
  const poisson = { n: DAY, mean: RATE0 };
  return { bins: STEP_BINS, values: v, shown: DAY, top: histTop(v, STEP_BINS, DAY, [poisson]), poisson, orangeFrom: K_ALARM, markers: [], xTitle: 'liczba błędów w minucie (doba)', yTitle: 'liczba minut' };
}

// ───────────────────────────── 1. paczki ─────────────────────────────

export interface BatchState {
  batch: number;
  d: Draws;
}

export const batchValues = (s: BatchState): Int32Array => windowCounts(s.d.u, DAY, RATE0, 1, { batch: s.batch });
const NEED = Math.ceil(K_ALARM / BATCH);
const BATCH_RATE = RATE0 / BATCH;
const BELOW_NEED = round(1 - atLeast(NEED, BATCH_RATE), 4);

const batchDemo: Demo<BatchState> = {
  params: [{ id: 'paczki', label: `Błędy w paczkach po ${fmtInt(BATCH)}`, kind: 'toggle', default: false }],
  intro: `Ta sama średnia: ${R} błędu na minutę. Bez paczek każdy błąd przychodzi osobno; z paczkami przychodzi ${rateText(BATCH_RATE)} paczki na minutę, a w każdej ${fmtInt(BATCH)} błędów naraz.`,
  init: (env) => ({ batch: env.params.paczki === true ? BATCH : 1, d: drawMain(env, DAY, STREAM_TRAP) }),
  view(s) {
    const v = batchValues(s);
    const spec = sceneOf(
      {
        title: s.batch > 1 ? `Paczki po ${fmtInt(BATCH)}: pierwsza godzina i cała doba` : 'Błędy pojedynczo: pierwsza godzina i cała doba',
        legend: s.batch > 1 ? `kreski jedna nad drugą: ${fmtInt(BATCH)} błędów w tej samej chwili · obrys: Poisson` : 'kreska: błąd · pod osią: błędy minuty · obrys: Poisson',
        counter: `wskaźnik rozproszenia: ${fmtFixed(dataStats(v).index, 2)}`,
        caption: `Pomarańczowe: minuty z co najmniej ${fmtInt(K_ALARM)} błędami. Obrys: Poisson ze średnią ${R} — taki sam w obu wariantach.`,
        timeline: { counts: v, pos: s.d.pos, until: HOUR, batch: s.batch },
        strip: null,
        hist: dayHist(v),
      },
      L,
    );
    return spec;
  },
  readouts(s): Readout[] {
    const v = batchValues(s);
    const st = dataStats(v);
    const x = countAtLeast(v, K_ALARM);
    const theory = DAY * atLeastBatch(K_ALARM, RATE0, s.batch);
    return [
      { label: 'średnia z danych', text: fmtFixed(st.mean, 2), value: round(st.mean, 2) },
      { label: 'wariancja z danych', text: fmtFixed(st.variance, 2), value: round(st.variance, 2) },
      { label: 'wskaźnik rozproszenia', text: fmtFixed(st.index, 2), value: round(st.index, 2), strong: true },
      { label: `minut z co najmniej ${fmtInt(K_ALARM)} — w tej dobie`, text: fmtInt(x), value: x, tag: 'ogon', strong: true },
      { label: `minut z co najmniej ${fmtInt(K_ALARM)} — ze wzoru dla tego świata`, text: fmtFixed(theory, 1), value: round(theory, 1), tag: 'ogon' },
    ];
  },
  formulas(s): LiveFormula[] {
    if (s.batch === 1) {
      const tail = round(atLeast(K_ALARM, RATE0), 4);
      return [
        { result: term('wariancja (Poisson)', RATE0, R), expr: [term('średnia', RATE0, R)], note: 'Błędy pojedynczo: wariancja równa średniej.' },
        { result: term(`minut z co najmniej ${fmtInt(K_ALARM)} na dobę`, DAY * tail, fmtFixed(DAY * tail, 1), 'ogon'), expr: [term('minuty doby', DAY, fmtInt(DAY)), '×', term(`szansa co najmniej ${fmtInt(K_ALARM)}`, tail, p4(tail))] },
      ];
    }
    const tail = round(1 - BELOW_NEED, 4);
    return [
      { result: term('wariancja przy paczkach', BATCH_RATE * BATCH * BATCH, fmtNum(BATCH_RATE * BATCH * BATCH, 2)), expr: [term('paczki na minutę', BATCH_RATE, rateText(BATCH_RATE)), '×', term('rozmiar paczki do kwadratu', BATCH * BATCH, fmtInt(BATCH * BATCH))], note: `Średnia dalej ${rateText(BATCH_RATE)} × ${fmtInt(BATCH)} = ${R}, ale wariancja jest ${fmtInt(BATCH)} razy większa.` },
      { result: term(`szansa co najmniej ${fmtInt(K_ALARM)} błędów (co najmniej ${fmtCount(NEED, 'paczka', 'paczki', 'paczek')})`, tail, p4(tail), 'ogon'), expr: ['1', '−', term(`szansa mniej niż ${fmtCount(NEED, 'paczka', 'paczki', 'paczek')} (Poisson ze średnią ${rateText(BATCH_RATE)})`, BELOW_NEED, p4(BELOW_NEED))] },
      { result: term(`minut z co najmniej ${fmtInt(K_ALARM)} na dobę`, DAY * tail, fmtFixed(DAY * tail, 1), 'ogon'), expr: [term('minuty doby', DAY, fmtInt(DAY)), '×', term(`szansa co najmniej ${fmtInt(K_ALARM)}`, tail, p4(tail), 'ogon')] },
    ];
  },
};

// ───────────────────────────── 2. rytm dobowy ─────────────────────────────

export interface RhythmState {
  rhythm: boolean;
  u: Float64Array;
}

export const rhythmValues = (s: RhythmState): Int32Array => windowCounts(s.u, DAY, RATE0, 1, { rhythm: s.rhythm });
/** Minuty z alarmem w każdej godzinie doby. */
export function alarmsByHour(v: ArrayLike<number>): number[] {
  const out = new Array(24).fill(0);
  for (let i = 0; i < DAY; i++) if (v[i] >= K_ALARM) out[Math.floor(i / HOUR)]++;
  return out;
}
const MEANS_RHYTHM = windowMeans(DAY, RATE0, 1, true);
const RHYTHM_TOTAL = DAY * expectedShareAtLeast(K_ALARM, MEANS_RHYTHM);
const hourRate = (h: number, on: boolean): number => (on ? RATE0 * rhythmFactor(h) : RATE0);

const LAMP_Y = 3.9;
const BAR_Y0 = 1.9;
const BAR_H = 1.6;
const H_X0 = -10;
const H_X1 = 10;
const hx = (h: number): number => H_X0 + ((h + 0.5) * (H_X1 - H_X0)) / 24;
const MAX_RATE = RATE0 * Math.max(...Array.from({ length: 24 }, (_, h) => rhythmFactor(h)));

function rhythmView(s: RhythmState): SceneSpec {
  const v = rhythmValues(s);
  const byHour = alarmsByHour(v);
  const lamps: BlockItem[] = [];
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [];
  for (let h = 0; h < 24; h++) {
    const on = byHour[h] > 0;
    lamps.push({ key: h, pos: [hx(h), LAMP_Y, 0.2], size: [0.42, 0.42, 0.2], color: on ? 'orange' : 'muted', glow: on, tags: [on ? 'ogon' : 'cisza'], info: `${hourText(h)}: ${minut(byHour[h])} z alarmem` });
    if (on) labels.push({ key: `l${h}`, pos: [hx(h), LAMP_Y + 0.55, 0], text: fmtInt(byHour[h]), style: 'muted', anchor: 'bottom', tags: ['ogon'] });
    const r = hourRate(h, s.rhythm);
    const hh = (BAR_H * r) / MAX_RATE;
    bars.push({ key: h, pos: [hx(h), BAR_Y0 + hh / 2, 0], size: [0.6, hh, 0.2], color: 'blueSoft', tags: ['tempo'], info: `${hourText(h)}: tempo ${rateText(round(r, 2))} / min` });
  }
  const h = histActors(L.box, dayHist(v));
  labels.push(
    ...h.labels,
    { key: 'tytul', pos: [L.left, L.titleY, 0], text: s.rhythm ? 'Rytm dobowy: tempo zmienia się z godziną' : 'Tempo stałe przez całą dobę', style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [L.left, L.legendY, 0], text: 'lampka: godzina z alarmem (liczba minut nad nią) · słupek: tempo w tej godzinie', style: 'muted', anchor: 'left' },
    { key: 'licznik', pos: [L.right, L.titleY, 0], text: `alarmów w tej dobie: ${fmtInt(byHour.reduce((a, b) => a + b, 0))}`, style: 'value', color: 'orange', anchor: 'right', tags: ['ogon'] },
  );
  const ticks = Array.from({ length: 25 }, (_, k) => ({ t: k / 24, ...(k % 4 === 0 ? { label: hourText(k % 24 === 0 && k > 0 ? 24 : k) } : {}) }));
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: 0.5 },
    { kind: 'blocks', id: 'tempo', shape: 'box', items: bars },
    { kind: 'axis', id: 'os-doby', from: [H_X0, BAR_Y0 - 0.05, 0], to: [H_X1, BAR_Y0 - 0.05, 0], ticks },
    ...h.actors,
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: `Lampki: godziny, w których choć jedna minuta miała co najmniej ${fmtInt(K_ALARM)} błędów. Histogram: cała doba, obrys Poisson ze średnią ${R}.` };
}

const rhythmDemo: Demo<RhythmState> = {
  params: [{ id: 'rytm', label: 'Rytm dobowy', kind: 'toggle', default: false }],
  intro: `Średnia dobowa w obu wariantach: ${R} błędu na minutę. Z rytmem tempo idzie za ruchem graczy: od ${fmtFixed(hourRate(NIGHT_HOUR, true), 2)} na minutę o ${hourText(NIGHT_HOUR)} do ${fmtFixed(hourRate(EVENING_HOUR, true), 2)} o ${hourText(EVENING_HOUR)}.`,
  init: (env) => ({ rhythm: env.params.rytm === true, u: drawMain(env, DAY, STREAM_TRAP_RHYTHM).u }),
  view: rhythmView,
  readouts(s): Readout[] {
    const v = rhythmValues(s);
    const by = alarmsByHour(v);
    const total = by.reduce((a, b) => a + b, 0);
    const theory = s.rhythm ? RHYTHM_TOTAL : DAY * atLeast(K_ALARM, RATE0);
    return [
      { label: `minut z co najmniej ${fmtInt(K_ALARM)} — w tej dobie`, text: fmtInt(total), value: total, tag: 'ogon', strong: true },
      { label: `minut z co najmniej ${fmtInt(K_ALARM)} — ze wzoru dla tego świata`, text: fmtFixed(theory, 1), value: round(theory, 1), tag: 'ogon' },
      { label: `z tego o ${hourText(EVENING_HOUR)} — w tej dobie`, text: fmtInt(by[EVENING_HOUR]), value: by[EVENING_HOUR] },
      { label: `z tego o ${hourText(NIGHT_HOUR)} — w tej dobie`, text: fmtInt(by[NIGHT_HOUR]), value: by[NIGHT_HOUR] },
      { label: 'wskaźnik rozproszenia', text: fmtFixed(dataStats(v).index, 2), value: round(dataStats(v).index, 2), strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    return [EVENING_HOUR, NIGHT_HOUR].map((h) => {
      const r = round(hourRate(h, s.rhythm), 2);
      const p = round(atLeast(K_ALARM, r), 4);
      return {
        result: term(`minut z alarmem o ${hourText(h)} (oczekiwana liczba)`, HOUR * p, fmtFixed(HOUR * p, 1), 'ogon'),
        expr: [term('minuty w godzinie', HOUR, fmtInt(HOUR)), '×', term(`szansa co najmniej ${fmtInt(K_ALARM)} przy tempie ${rateText(r)} / min`, p, p4(p))],
      };
    });
  },
};

// ───────────────────────────── lista ─────────────────────────────

const TAIL0 = DAY * atLeast(K_ALARM, RATE0);
const BATCH_TOTAL = DAY * atLeastBatch(K_ALARM, RATE0, BATCH);
const EVENING_ALARMS = HOUR * atLeast(K_ALARM, hourRate(EVENING_HOUR, true));

export const traps: Trap[] = [
  {
    id: 'paczki',
    title: 'Błędy przychodzą pojedynczo',
    claim: `„Średnio ${R} błędu na minutę, więc liczę z rozkładu Poissona.”`,
    body: `Poisson zakłada, że każdy błąd pada osobno. Tymczasem jedna awaria klienta potrafi wysłać serię ${fmtInt(BATCH)} błędów naraz. Średnia zostaje ta sama (${rateText(BATCH_RATE)} paczki × ${fmtInt(BATCH)} = ${R}), ale wariancja rośnie do ${rateText(BATCH_RATE)} × ${fmtInt(BATCH * BATCH)} = ${fmtNum(BATCH_RATE * BATCH * BATCH, 1)} zamiast ${R}. Minut z co najmniej ${fmtInt(K_ALARM)} błędami robi się ok. ${fmtInt(Math.round(BATCH_TOTAL))} na dobę zamiast ${fmtInt(Math.round(TAIL0))}: wystarczą ${fmtCount(NEED, 'paczka', 'paczki', 'paczek')} w jednej minucie.\n\nTakie dane rozpoznasz po wskaźniku rozproszenia wyraźnie powyżej 1. Zliczenia z nadmierną zmiennością opisuje lepiej rozkład ujemny dwumianowy, a progi anomalii dla takich danych — lekcja 10.6.`,
    watch: 'Włącz przełącznik. Na osi czasu kreski staną w grupach jedna nad drugą, histogram dostanie dziury (słupki tylko co kilka wartości), a wskaźnik rozproszenia skoczy z okolic 1 do okolic rozmiaru paczki. Porównaj minuty z alarmem w danych z obrysem Poissona.',
    demo: batchDemo,
    fix: { lessonId: '3.3', text: 'Rozkład ujemny dwumianowy: zliczenia rozrzucone bardziej niż Poisson' },
  },
  {
    id: 'rytm',
    title: 'Tempo jest stałe przez całą dobę',
    claim: '„Próg alarmu policzę ze średniej dobowej.”',
    body: `Błędy idą za ruchem graczy. Wieczorem tempo dochodzi do ${fmtFixed(hourRate(EVENING_HOUR, true), 2)} na minutę, w nocy spada do ${fmtFixed(hourRate(NIGHT_HOUR, true), 2)}. Minut z co najmniej ${fmtInt(K_ALARM)} błędami robi się ok. ${fmtInt(Math.round(RHYTHM_TOTAL))} zamiast ${fmtInt(Math.round(TAIL0))}, prawie wszystkie wieczorem (ok. ${fmtInt(Math.round(EVENING_ALARMS))} w samej godzinie ${hourText(EVENING_HOUR)}). W nocy alarm nie zadzwoni nigdy, choć ${fmtInt(K_ALARM)} błędów o ${hourText(NIGHT_HOUR)} przy tak małym ruchu to katastrofa.\n\nPróg trzeba liczyć z tempa w danej godzinie, a tempo — na ekspozycję, czyli na [[czas obserwacji]] (liczbę sesji albo sesjo-minut) — lekcja 1.12. Progi zależne od pory dnia buduje lekcja 10.6.`,
    watch: `Włącz przełącznik. Słupki tempa ułożą się w rytm doby, a lampki zapalą się prawie tylko wieczorem. Porównaj odczyty „o ${hourText(EVENING_HOUR)}” i „o ${hourText(NIGHT_HOUR)}”.`,
    demo: rhythmDemo,
    fix: { lessonId: '10.6', text: 'Wykrywanie anomalii: progi zależne od pory dnia' },
  },
];
