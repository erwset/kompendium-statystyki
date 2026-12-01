/**
 * Lekcja 8.B13 — pułapki: (1) „błędów mniej: 24 → 15, czyli poprawa” (liczby zamiast temp),
 * (2) „każdy błąd to osobna, niezależna próba” (gracze o różnym tempie, nadmierna zmienność).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Trap } from '../../engine/types';
import { poissonRatioTest } from '../../stats/htest';
import {
  ALPHA, BUILD_AFTER, BUILD_BEFORE, CV_VALUES, HOURS_AFTER, HOURS_BEFORE, HOURS_EACH_AFTER, HOURS_EACH_BEFORE, K_AFTER, K_BEFORE, LEVEL, NORM,
  PLAYERS_AFTER, PLAYERS_BEFORE, STREAM_TRAP_SHOW, STREAM_TRAP_WORLDS, alarmRule, dispersion, dispersionFormula, falseAlarm, playerCounts, playerTimes, shareOf,
} from './model';
import { errs, tapesActors, type TapeSet } from './scene';

const CAM = flatCamera(24, 16.2, [0, 0, 0]);
const WORLDS = 1000;
const CHUNK = 50;
const hrs = (n: number): string => fmtCount(n, 'godzina', 'godziny', 'godzin');
const rate = (k: number, h: number): string => fmtFixed(k / h, 2);

// ───────────────────────────── pułapka 1: liczby zamiast temp ─────────────────────────────

/** Godziny gry „po”, przy których tempo „po” zrówna się z tempem „przed” (tyle samo błędów na godzinę). */
const EQUAL_HOURS = (K_AFTER * HOURS_BEFORE) / K_BEFORE;
const BAR_UNIT = 0.2;
const STRIP_UNIT = 0.12;
const X0 = -11;

interface CountsState {
  tapes: boolean;
  h2: number;
}

const direction = (h2: number): 'wzrosło' | 'spadło' | 'bez zmiany' => {
  const up = K_AFTER * HOURS_BEFORE - K_BEFORE * h2;
  return up > 0 ? 'wzrosło' : up < 0 ? 'spadło' : 'bez zmiany';
};

const countsDemo: Demo<CountsState> = {
  intro: `Raport tygodniowy pokazuje tylko liczby błędów: ${fmtInt(K_BEFORE)} przed i ${fmtInt(K_AFTER)} po. Przełącznik dokłada taśmy czasu, a suwak zmienia, ile godzin gry miał okres „po” (na starcie ${fmtInt(HOURS_AFTER)}, tyle co w krokach).`,
  params: [
    { id: 'tasmy', label: 'pokaż taśmy czasu', kind: 'toggle', default: false },
    { id: 'hPo', label: 'godziny gry po', kind: 'slider', default: HOURS_AFTER, min: 5, max: 120, step: 5, format: (v) => `${fmtInt(v)} h` },
  ],
  init: (env) => ({ tapes: env.params.tasmy === true, h2: Math.max(1, Number(env.params.hPo)) }),
  view: (s) => {
    const t = s.tapes ? 1 : 0;
    const bar = (key: string, k: number, x: number, color: 'blue' | 'orange'): BlockItem => ({ key, pos: [x, 1.2 + (k * BAR_UNIT) / 2, 0], size: [2.4, k * BAR_UNIT, 0.1], color, tags: [key], info: errs(k) });
    const strip = (key: string, h: number, y: number, color: 'blue' | 'orange'): BlockItem => ({ key, pos: [X0 + (h * STRIP_UNIT) / 2, y, 0], size: [h * STRIP_UNIT, 0.5, 0.05], color, opacity: 0.6 * t, tags: [key], info: `${fmtInt(h)} h gry` });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [X0, 7.4, 0], text: 'raport tygodniowy: liczby błędów', style: 'title', anchor: 'left', keepLit: true },
      { key: 'l-przed', pos: [-7, 1.2 + K_BEFORE * BAR_UNIT + 0.5, 0], text: errs(K_BEFORE), style: 'value', color: 'blue', anchor: 'center' },
      { key: 'l-po', pos: [-3, 1.2 + K_AFTER * BAR_UNIT + 0.5, 0], text: errs(K_AFTER), style: 'value', color: 'orange', anchor: 'center' },
      { key: 'n-przed', pos: [-7, 0.55, 0], text: `build ${BUILD_BEFORE}`, style: 'normal', color: 'blue', anchor: 'center' },
      { key: 'n-po', pos: [-3, 0.55, 0], text: `build ${BUILD_AFTER}`, style: 'normal', color: 'orange', anchor: 'center' },
      { key: 'wniosek', pos: [0, 4.2, 0], text: `z liczb: spadek o ${fmtPct(1 - K_AFTER / K_BEFORE, 1)}`, style: 'value', anchor: 'left' },
      { key: 't-przed', pos: [X0, -1.7, 0], text: `${errs(K_BEFORE)} / ${fmtInt(HOURS_BEFORE)} h = ${rate(K_BEFORE, HOURS_BEFORE)} na h`, style: 'normal', color: 'blue', anchor: 'left', opacity: t },
      { key: 't-po', pos: [X0, -4.3, 0], text: `${errs(K_AFTER)} / ${fmtInt(s.h2)} h = ${rate(K_AFTER, s.h2)} na h`, style: 'normal', color: 'orange', anchor: 'left', opacity: t },
      { key: 't-wniosek', pos: [X0, -7.2, 0], text: `z temp: tempo ${direction(s.h2)}`, style: 'value', anchor: 'left', opacity: t },
    ];
    return {
      camera: CAM,
      actors: [
        { kind: 'blocks', id: 'p1-slupki', shape: 'box', items: [bar('s-przed', K_BEFORE, -7, 'blue'), bar('s-po', K_AFTER, -3, 'orange')] },
        { kind: 'blocks', id: 'p1-tasmy', shape: 'box', items: [strip('tp-przed', HOURS_BEFORE, -2.6, 'blue'), strip('tp-po', s.h2, -5.2, 'orange')] },
        { kind: 'labels', id: 'p1-podpisy', items: labels },
      ],
      caption: 'Górą: liczby błędów z raportu. Dołem (po włączeniu przełącznika): te same błędy na taśmach czasu w tej samej skali.',
    };
  },
  readouts: (s) => {
    const r = poissonRatioTest(K_BEFORE, HOURS_BEFORE, K_AFTER, s.h2, 'two-sided', LEVEL);
    return [
      { label: 'tempo przed', text: `${fmtInt(K_BEFORE)} / ${fmtInt(HOURS_BEFORE)} = ${rate(K_BEFORE, HOURS_BEFORE)} na godzinę`, value: K_BEFORE / HOURS_BEFORE },
      { label: 'tempo po', text: `${fmtInt(K_AFTER)} / ${fmtInt(s.h2)} = ${rate(K_AFTER, s.h2)} na godzinę`, value: K_AFTER / s.h2 },
      { label: 'iloraz temp (tempo po / tempo przed)', text: fmtFixed(r.estimate ?? NaN, 2), value: r.estimate ?? NaN },
      { label: 'wartość p', text: fmtP(r.pValue), value: r.pValue, strong: true },
      { label: 'kierunek zmiany tempa', text: `tempo ${direction(s.h2)}`, strong: true },
      { label: 'tempo po zrówna się z tempem przed przy czasie', text: `${fmtInt(K_AFTER)} × ${fmtInt(HOURS_BEFORE)} / ${fmtInt(K_BEFORE)} = ${fmtNum(EQUAL_HOURS, 1)} h`, value: EQUAL_HOURS },
    ];
  },
};

// ───────────────────────────── pułapka 2: gracze o różnym tempie ─────────────────────────────

const TOP = { x0: -11.5, x1: 11.5, y0: 0.5, y1: 5.84 };
const BASE = -6.6;
const GAUGE_MAX = 0.2;
const GAUGE_H = 5.5;
const gaugeH = (v: number): number => (Math.min(v, GAUGE_MAX) / GAUGE_MAX) * GAUGE_H;

interface SpreadState {
  cv: number;
  before: number[][];
  after: number[][];
  worlds: { done: number; alarms: number; disp: number; dispN: number } | null;
}

const sumOf = (rows: readonly (readonly number[])[]): number => rows.reduce((a, r) => a + r.length, 0);

const spreadDemo: Demo<SpreadState> = {
  intro: `Świat bez zmiany: tempo błędów to nadal ${fmtNum(NORM, 1)} na godzinę w obu okresach, ale każdy gracz ma własne (sprzęt, sterowniki, styl gry). „Zmienność tempa między graczami” to odchylenie temp podzielone przez średnie tempo: 0 — wszyscy tacy sami, 1 — typowy gracz odbiega od średniej o całą średnią. Puść ${fmtInt(WORLDS)} światów i porównaj odsetek alarmów z obietnicą testu.`,
  params: [{ id: 'cv', label: 'zmienność tempa między graczami', kind: 'slider', default: CV_VALUES[0], values: CV_VALUES, format: (v) => fmtNum(v, 2) }],
  init: (env) => {
    const cv = Number(env.params.cv);
    const rng = env.rng(STREAM_TRAP_SHOW);
    return { cv, before: playerTimes(NORM, HOURS_EACH_BEFORE, PLAYERS_BEFORE, cv, rng), after: playerTimes(NORM, HOURS_EACH_AFTER, PLAYERS_AFTER, cv, rng), worlds: null };
  },
  view: (s) => {
    const set: TapeSet = { before: s.before, after: s.after, hoursBefore: HOURS_BEFORE, hoursAfter: HOURS_AFTER };
    const exact = falseAlarm(s.cv);
    const bars: BlockItem[] = [{ key: 'dokladnie', pos: [0, BASE + gaugeH(exact) / 2, 0], size: [2.4, Math.max(gaugeH(exact), 0.001), 0.1], color: 'blue', tags: ['alarm'] }];
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [-11.5, -1, 0], text: 'odsetek fałszywych alarmów', style: 'title', anchor: 'left', keepLit: true },
      { key: 'v-dokladnie', pos: [0, BASE + gaugeH(exact) + 0.5, 0], text: fmtPct(exact, 1), style: 'value', color: 'blue', anchor: 'center', tags: ['alarm'] },
      { key: 'n-dokladnie', pos: [0, BASE - 0.7, 0], text: 'rachunek dokładny', style: 'normal', anchor: 'center' },
      { key: 'obietnica', pos: [7.3, BASE + gaugeH(ALPHA), 0], text: `obietnica: ${fmtPct(ALPHA)}`, style: 'normal', color: 'ink', anchor: 'left' },
    ];
    if (s.worlds) {
      const done = Math.max(1, s.worlds.done);
      const rateNow = s.worlds.alarms / done;
      bars.push({ key: 'swiaty', pos: [5, BASE + gaugeH(rateNow) / 2, 0], size: [2.4, Math.max(gaugeH(rateNow), 0.001), 0.1], color: 'orange', tags: ['alarm'] });
      labels.push(
        { key: 'v-swiaty', pos: [5, BASE + gaugeH(rateNow) + 0.5, 0], text: fmtPct(rateNow, 1), style: 'value', color: 'orange', anchor: 'center', tags: ['alarm'] },
        { key: 'n-swiaty', pos: [5, BASE - 0.7, 0], text: `${fmtInt(s.worlds.done)} światów`, style: 'normal', anchor: 'center' },
      );
    }
    const promise: LineSeries[] = [{ key: 'obietnica', points: [[-2, BASE + gaugeH(ALPHA), 0.1], [7, BASE + gaugeH(ALPHA), 0.1]], color: 'ink', width: 2, dashed: true }];
    const actors: ActorSpec[] = [
      ...tapesActors(set, { grow: 1, dots: 1, labels: 1 }, TOP, ['przed', 'po']),
      { kind: 'blocks', id: 'p2-slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'p2-obietnica', series: promise },
      { kind: 'labels', id: 'p2-podpisy', items: labels },
    ];
    return { camera: CAM, actors, caption: 'Górą: jeden świat bez zmiany tempa (gracze o różnym tempie skupiają błędy). Dołem: jak często test ogłasza różnicę w takich światach, na tle obietnicy testu.' };
  },
  readouts: (s) => {
    const d = dispersion(s.before.map((t) => t.length), HOURS_EACH_BEFORE, s.after.map((t) => t.length), HOURS_EACH_AFTER);
    const formulaDisp = dispersionFormula(NORM * HOURS_EACH_BEFORE, s.cv);
    const out = [
      { label: 'zmienność tempa między graczami', text: fmtNum(s.cv, 2), value: s.cv },
      { label: 'błędy w tym świecie', text: `przed ${fmtInt(sumOf(s.before))}, po ${fmtInt(sumOf(s.after))}` },
      { label: 'wskaźnik rozproszenia w tym świecie', text: Number.isFinite(d) ? fmtFixed(d, 2) : 'brak (zero błędów)', ...(Number.isFinite(d) ? { value: d } : {}) },
      { label: `wskaźnik rozproszenia w okresie przed (rachunek: 1 + ${fmtNum(NORM, 1)} × ${fmtInt(HOURS_EACH_BEFORE)} × zmienność²)`, text: fmtFixed(formulaDisp, 2), value: formulaDisp },
      { label: 'alarmy dokładnie (z rachunku)', text: fmtPct(falseAlarm(s.cv), 1), value: falseAlarm(s.cv), strong: true },
    ];
    if (s.worlds) {
      const done = Math.max(1, s.worlds.done);
      out.push({ label: 'alarmy w światach', text: fmtPct(s.worlds.alarms / done, 1), value: s.worlds.alarms / done, strong: true });
      if (s.worlds.dispN > 0) out.push({ label: 'średni wskaźnik rozproszenia w światach', text: fmtFixed(s.worlds.disp / s.worlds.dispN, 2), value: s.worlds.disp / s.worlds.dispN });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_WORLDS);
        const rule = alarmRule(shareOf(HOURS_BEFORE, HOURS_AFTER));
        let acc = { done: 0, alarms: 0, disp: 0, dispN: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const c1 = playerCounts(NORM, HOURS_EACH_BEFORE, PLAYERS_BEFORE, s.cv, rng);
          const c2 = playerCounts(NORM, HOURS_EACH_AFTER, PLAYERS_AFTER, s.cv, rng);
          const k1 = c1.reduce((a, b) => a + b, 0);
          const k2 = c2.reduce((a, b) => a + b, 0);
          const d = dispersion(c1, HOURS_EACH_BEFORE, c2, HOURS_EACH_AFTER);
          acc = { done: acc.done + 1, alarms: acc.alarms + (rule(k2, k1 + k2) ? 1 : 0), disp: acc.disp + (Number.isFinite(d) ? d : 0), dispN: acc.dispN + (Number.isFinite(d) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: acc };
        }
        return { ...s, worlds: acc };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const CV_SHOWN = [CV_VALUES[0], CV_VALUES[2], CV_VALUES[3], CV_VALUES[4]];
/** „przy zmienności tempa między graczami 0 test alarmuje w 3,9% światów, przy 0,71 — w 7,5%, … a przy 1,41 — w 17,4%”. */
function cvList(): string {
  const [first, ...rest] = CV_SHOWN;
  const head = `przy zmienności tempa między graczami ${fmtNum(first, 2)} test alarmuje w ${fmtPct(falseAlarm(first), 1)} światów`;
  const tail = rest.map((cv, i) => `${i === rest.length - 1 ? 'a ' : ''}przy ${fmtNum(cv, 2)} — w ${fmtPct(falseAlarm(cv), 1)}`);
  return [head, ...tail].join(', ');
}

export const traps: Trap[] = [
  {
    id: '8.B13-t1',
    title: 'Liczby błędów zamiast temp',
    claim: `„Błędów mniej: ${fmtInt(K_BEFORE)} → ${fmtInt(K_AFTER)}, czyli poprawa.”`,
    body: `Kusi, bo ta liczba stoi w raporcie tygodniowym, a spadek wygląda jednoznacznie. Ale okres „po” miał ${hrs(HOURS_AFTER)} gry, a okres „przed” ${hrs(HOURS_BEFORE)}. Porównywalne są tempa: ${fmtInt(K_BEFORE)} / ${fmtInt(HOURS_BEFORE)} = ${rate(K_BEFORE, HOURS_BEFORE)} i ${fmtInt(K_AFTER)} / ${fmtInt(HOURS_AFTER)} = ${rate(K_AFTER, HOURS_AFTER)} na godzinę, czyli tempo wzrosło ${krotnie((K_AFTER / HOURS_AFTER) / (K_BEFORE / HOURS_BEFORE))}. Te same ${errs(K_AFTER)} oznaczałyby spadek tempa dopiero przy okresie „po” dłuższym niż ${fmtInt(K_AFTER)} × ${fmtInt(HOURS_BEFORE)} / ${fmtInt(K_BEFORE)} = ${fmtNum(EQUAL_HOURS, 1)} godzin gry. Liczby błędów porównuje się tylko przy równym czasie obserwacji.`,
    watch: `Włącz przełącznik taśm: tempo „po” liczone na godzinę gry wychodzi wyżej niż „przed”. Potem przesuwaj suwak „godziny gry po”: kierunek zmienia się dopiero przy ${fmtNum(EQUAL_HOURS, 0)} godzinach.`,
    demo: countsDemo,
    fix: { lessonId: '1.12', text: 'Tempo i czas obserwacji.' },
  },
  {
    id: '8.B13-t2',
    title: 'Błędy to nie niezależne próby',
    claim: '„Każdy błąd to osobna, niezależna próba, więc test liczy poprawnie.”',
    body: `Kusi, bo test liczy błędy jak kolejne losowania o tej samej szansie. Ale gracze różnią się tempem (sprzęt, sterowniki, styl gry), a błędy jednego gracza się skupiają: liczby błędów są bardziej rozrzucone, niż zakłada ten rachunek. To [[nadmierna zmienność]] (overdispersion), a rozkład zerowy z kroku „Świat bez efektu” jest wtedy za wąski. Rachunek dla świata, w którym tempo wcale się nie zmieniło (${fmtNum(NORM, 1)} na godzinę w obu okresach): ${cvList()}. Test obiecuje ${fmtPct(ALPHA)}, więc przy dużej zmienności alarmuje kilkukrotnie częściej. Sygnałem ostrzegawczym jest [[wskaźnik rozproszenia]] błędów na gracza wyraźnie powyżej 1.`,
    watch: `Ustaw zmienność ${fmtNum(CV_VALUES[3], 2)} i puść ${fmtInt(WORLDS)} światów: odsetek alarmów wyraźnie przekracza obiecane ${fmtPct(ALPHA)}. Porównaj z ${fmtNum(CV_VALUES[0], 2)} i ${fmtNum(CV_VALUES[4], 2)}.`,
    demo: spreadDemo,
    fix: { lessonId: '3.5', text: 'Nadmierna zmienność i rozkład Poissona.' },
  },
];
