/**
 * Lekcja 0.5 — piaskownica: skala osi, szerokość koszyków (liniowych i logarytmicznych), długość ogona,
 * znacznik z odczytem na żywo i wybór danych (długości sesji albo liczba przycięć w sesji, z zerami).
 * Przy ustawieniach domyślnych to te same sesje co w krokach (ten sam strumień losowości).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { LIN, LOG, MARKER_DEFAULT, N, SIGMA, TAIL_MIN, drawCuts, drawZ, durations, linBins, linDomainMax, logAt, logBins, roundTo, summary, theoryMean, type Bins } from './model';
import { CAM, TITLE_Y, axisActors, axisValue, barItems, hm, logAxisTitle, markerDot, markerLabel, markerLine, minut, readingFormulas, rugItems, sesji, xOf, type Frame } from './scene';

export interface SandboxState {
  scale: 'lin' | 'log';
  linWidth: number;
  logWidth: number;
  sigma: number;
  marker: number;
  data: 'czas' | 'przyciecia';
  /** Wartości z dzwonu (długość sesji = mediana × e^(odchylenie × z)) i liczba przycięć w każdej sesji. */
  z: Float64Array;
  cuts: Uint16Array;
}

const LIN_VALUES = [1, 2, 5, 10, 20, 30, 60];
/** Wykres piaskownicy: cała wysokość sceny. */
const SBX: Frame = { x0: -9.3, x1: 10.4, y0: -6.2, h: 13.8, rug: [-6.95, -6.35], axisY: -7.1 };
/** Oś liczby przycięć: co najmniej od 1 do 10 (log) i od 0 do 10 (lin). */
const CUT_LOG = { lo: 0, hi: 1 };
const CUT_LIN = { max: 10, tick: 5 };

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const przyciec = (n: number): string => fmtCount(n, 'przycięcie', 'przycięcia', 'przycięć');

function values(s: SandboxState): Float64Array {
  if (s.data === 'czas') return durations(s.z, s.sigma);
  return Float64Array.from(s.cuts);
}

function binsOf(s: SandboxState, v: ArrayLike<number>): Bins {
  if (s.data === 'czas') return s.scale === 'lin' ? linBins(v, s.linWidth, linDomainMax(v)) : logBins(v, s.logWidth);
  return s.scale === 'lin' ? linBins(v, 1, linDomainMax(v, CUT_LIN.max, CUT_LIN.tick)) : logBins(v, s.logWidth, CUT_LOG);
}

const markerAt = (s: SandboxState, b: Bins): number => (b.scale === 'lin' ? b.domain[0] + (s.marker / 100) * (b.domain[1] - b.domain[0]) : logAt(s.marker / 100, b.domain[0], b.domain[1]));

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'skala',
      label: 'Skala osi',
      kind: 'choice',
      default: 'lin',
      options: [
        { value: 'lin', label: 'liniowa' },
        { value: 'log', label: 'logarytmiczna' },
      ],
    },
    { id: 'szerLin', label: 'Szerokość koszyka liniowego', kind: 'slider', default: LIN.width, values: LIN_VALUES, format: (v) => `${fmtInt(v)} min` },
    { id: 'szerLog', label: 'Szerokość koszyka logarytmicznego', kind: 'slider', default: LOG.width, min: 0.05, max: 0.5, step: 0.05, format: (v) => `${fmtNum(v)} dekady: każdy koszyk × ${fmtFixed(10 ** v, 2)}` },
    { id: 'sigma', label: 'Odchylenie w skali logarytmicznej (długość ogona)', kind: 'slider', default: SIGMA, min: 0.3, max: 1.5, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'znacznik', label: 'Położenie znacznika', kind: 'slider', default: MARKER_DEFAULT, min: 0, max: 100, step: 1, format: (v) => `${fmtPct(v / 100)} szerokości osi` },
    {
      id: 'dane',
      label: 'Dane',
      kind: 'choice',
      default: 'czas',
      options: [
        { value: 'czas', label: 'długości sesji' },
        { value: 'przyciecia', label: 'liczba przycięć w sesji (z zerami)' },
      ],
    },
  ],
  intro: `Te same ${sesji(N)} co w krokach. Przełącz skalę osi i porównaj kształt. Zmień szerokość koszyków na obu osiach. Wydłuż ogon suwakiem odchylenia i zobacz, kiedy oś liniowa przestaje cokolwiek pokazywać. Przesuwaj znacznik i licz odczyt sam, zanim spojrzysz na wzór. Na koniec wybierz dane „liczba przycięć”: część sesji ma zero przycięć — co się z nimi dzieje na osi logarytmicznej?`,
  init(env) {
    const sigma = num(env.params.sigma, SIGMA);
    const z = drawZ(env);
    const sk = env.params.skala === 'log' ? 'log' : 'lin';
    const data = env.params.dane === 'przyciecia' ? 'przyciecia' : 'czas';
    return {
      scale: sk,
      linWidth: num(env.params.szerLin, LIN.width),
      logWidth: roundTo(num(env.params.szerLog, LOG.width), 2),
      sigma,
      marker: num(env.params.znacznik, MARKER_DEFAULT),
      data,
      z,
      cuts: drawCuts(env, durations(z, sigma)),
    };
  },
  view(s): SceneSpec {
    const v = values(s);
    const b = binsOf(s, v);
    const time = s.data === 'czas';
    const what = time ? 'długość sesji (min)' : 'liczba przycięć w sesji';
    const unit = time ? 'min' : 'przycięć';
    const bars = barItems(SBX, b, { tail: time, prefix: s.scale, unit });
    const rug = rugItems(SBX, b, v, time, (i) => `sesja ${fmtInt(i + 1)}: ${time ? minut(v[i]) : przyciec(v[i])}`);
    const xm = xOf(SBX, b)(markerAt(s, b));
    const m = markerAt(s, b);
    const shown = s.scale === 'log' ? readingFormulas(m)[1].result.value : roundTo(m, 1);
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [0, TITLE_Y, 0], text: `${sesji(v.length)}: ${time ? 'długości' : 'liczba przycięć'}, oś ${s.scale === 'lin' ? 'liniowa' : 'logarytmiczna'}`, style: 'title', keepLit: true },
      markerLabel(SBX, xm, `${axisValue(shown)}${time ? ' min' : ''}`),
    ];
    const zeros = summary(v).zeros;
    if (s.scale === 'log' && zeros > 0) {
      labels.push({ key: 'zera', pos: [SBX.x0 + 0.3, SBX.y0 + SBX.h * 0.75, 0.3], text: `niewidoczne (zero): ${sesji(zeros)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['zera'] });
    }
    const actors: ActorSpec[] = [
      ...axisActors(SBX, b, { id: s.scale, title: s.scale === 'lin' ? what : logAxisTitle(what, b.domain), yTitle: 'liczba sesji', linTick: time ? LIN.tick : CUT_LIN.tick }),
      { kind: 'blocks', id: `slupki-${s.scale}`, shape: 'box', items: bars },
      { kind: 'blocks', id: 'dywanik', shape: 'box', items: rug },
      { kind: 'lines', id: 'linie', series: [markerLine(SBX, xm)] },
      { kind: 'blocks', id: 'kropki', shape: 'sphere', items: [markerDot(xm, SBX.axisY)] },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return {
      camera: CAM,
      actors,
      caption: time
        ? `Słupki: liczba sesji w koszyku; pomarańczowe — dłuższe niż ${fmtInt(TAIL_MIN)} min. Pod słupkami dywanik: każda kreska to jedna sesja. Znacznik: odczyt wartości z osi.`
        : 'Liczba przycięć w każdej sesji (koszyki liniowe co 1 przycięcie). Na osi logarytmicznej sesje bez przycięć nie mają miejsca.',
    };
  },
  readouts(s): Readout[] {
    const v = values(s);
    const sm = summary(v);
    const time = s.data === 'czas';
    const fmtV = (x: number): string => (time ? minut(x) : `${fmtNum(x, 1)}`);
    const out: Readout[] = [
      time
        ? { label: 'połowa sesji krótsza niż (lekcja 1.2)', text: minut(sm.median), value: sm.median }
        : { label: 'połowa sesji ma najwyżej (lekcja 1.2)', text: przyciec(sm.median), value: sm.median },
      { label: 'średnia', text: fmtV(sm.mean), value: roundTo(sm.mean, 1) },
    ];
    if (time) {
      out.push({ label: 'średnia w świecie przy tym odchyleniu (bez losowania)', text: minut(theoryMean(s.sigma)), value: roundTo(theoryMean(s.sigma), 1) });
      out.push({ label: 'najdłuższa sesja', text: hm(sm.max) });
      out.push({ label: `sesje dłuższe niż ${fmtInt(TAIL_MIN)} min`, text: `${fmtInt(sm.tail)} z ${fmtInt(sm.n)}`, tag: 'ogon' });
    } else {
      out.push({ label: 'najwięcej przycięć w jednej sesji', text: przyciec(sm.max) });
    }
    out.push({ label: 'niewidoczne na osi logarytmicznej (zero)', text: `${fmtInt(sm.zeros)} z ${fmtInt(sm.n)} (${fmtPct(sm.zeros / sm.n)})`, strong: !time, tag: 'zera' });
    out.push({ label: 'koszyk logarytmiczny', text: `każdy ${krotnie(10 ** s.logWidth, 2)} szerszy od poprzedniego` });
    return out;
  },
  formulas(s): LiveFormula[] {
    const v = values(s);
    const b = binsOf(s, v);
    const m = markerAt(s, b);
    if (s.scale === 'log') {
      return [
        ...readingFormulas(m, s.data === 'czas' ? 'min' : 'przycięcia'),
        {
          result: { label: 'mnożnik koszyka', value: roundTo(10 ** s.logWidth, 3), text: fmtFixed(10 ** s.logWidth, 3) },
          expr: ['10', 'do potęgi', { label: 'szerokość koszyka (w dekadach)', value: s.logWidth, text: fmtNum(s.logWidth) }],
        },
      ];
    }
    const p = roundTo(s.marker / 100, 2);
    return [
      {
        result: { label: 'wartość pod znacznikiem', value: roundTo(p * b.domain[1], 2), text: fmtNum(p * b.domain[1], 2), tag: 'znacznik' },
        expr: [{ label: 'ułamek szerokości osi', value: p, text: fmtFixed(p, 2), tag: 'znacznik' }, '×', { label: 'prawy koniec osi', value: b.domain[1], text: fmtInt(b.domain[1]) }],
        note: 'Na osi liniowej ułamek szerokości mnożymy przez długość osi: równe odcinki to równe różnice.',
      },
    ];
  },
};
