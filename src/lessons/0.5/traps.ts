/**
 * Lekcja 0.5 — pułapki („kiedy to kłamie”), sceny płaskie:
 *   1. równe strzałki na osi logarytmicznej to równe ilorazy, nie równe różnice,
 *   2. zera znikają z osi logarytmicznej (liczba przycięć w sesji), ratunek: log z (liczba + 1).
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { linearScale, logScale } from '../../engine/scales';
import type { ActorSpec, Demo, LabelItem, LineSeries, LiveFormula, Readout, Trap } from '../../engine/types';
import { DEFAULT_BEFORE_AFTER } from '../../world';
import { N, drawCuts, drawZ, durations, linBins, linDomainMax, logBins, roundTo, summary, zeroCutShare, type Bins } from './model';
import { CAM_FLAT, FLAT, axisActors, barItems, logAxisTitle, logTicks, rugItems, sesji } from './scene';

const isLog = (v: unknown): boolean => v !== 'lin';
const SCALE_PARAM = {
  id: 'skala',
  label: 'Skala osi',
  kind: 'choice' as const,
  default: 'log',
  options: [
    { value: 'lin', label: 'liniowa' },
    { value: 'log', label: 'logarytmiczna' },
  ],
};

// ───────────────────────────── 1. równe strzałki ─────────────────────────────

/** Build z kuszącej myśli i dwie zmiany: krótkie sesje 10 → 20 min, długie 100 → 200 min. */
const BUILD = DEFAULT_BEFORE_AFTER.builds[1];
export const ARROWS = [
  { key: 'krotkie', name: 'krótkie sesje', from: 10, to: 20, y: 1.2 },
  { key: 'dlugie', name: 'długie sesje', from: 100, to: 200, y: 4.4 },
] as const;
const ARROW_LOG: [number, number] = [5, 400];
const ARROW_LIN: [number, number] = [0, 220];
const ARROW_AXIS_Y = -2.6;

export interface ArrowState {
  log: boolean;
}

function arrowX(log: boolean): (v: number) => number {
  return log ? logScale(ARROW_LOG, [FLAT.x0, FLAT.x1]) : linearScale(ARROW_LIN, [FLAT.x0, FLAT.x1]);
}

/** Długość strzałki długich sesji / krótkich na ekranie. */
export const arrowRatio = (log: boolean): number => {
  const x = arrowX(log);
  return (x(ARROWS[1].to) - x(ARROWS[1].from)) / (x(ARROWS[0].to) - x(ARROWS[0].from));
};

const arrowDemo: Demo<ArrowState> = {
  params: [SCALE_PARAM],
  intro: `Dwie zmiany po buildzie ${BUILD}: krótkie sesje z ${fmtInt(ARROWS[0].from)} do ${fmtInt(ARROWS[0].to)} min, długie z ${fmtInt(ARROWS[1].from)} do ${fmtInt(ARROWS[1].to)} min. Przełącz skalę osi i porównaj długości strzałek.`,
  init: (env) => ({ log: isLog(env.params.skala) }),
  view(s) {
    const x = arrowX(s.log);
    const lines: LineSeries[] = [];
    const labels: LabelItem[] = [];
    for (const a of ARROWS) {
      const x0 = x(a.from);
      const x1 = x(a.to);
      const head = Math.min(0.35, (x1 - x0) / 2);
      lines.push(
        { key: a.key, points: [[x0, a.y, 0.2], [x1, a.y, 0.2]], color: 'accent', width: 4, tags: [a.key] },
        { key: `${a.key}-g`, points: [[x1 - head, a.y + 0.3, 0.2], [x1, a.y, 0.2]], color: 'accent', width: 4, tags: [a.key] },
        { key: `${a.key}-d`, points: [[x1 - head, a.y - 0.3, 0.2], [x1, a.y, 0.2]], color: 'accent', width: 4, tags: [a.key] },
        { key: `${a.key}-od`, points: [[x0, ARROW_AXIS_Y, 0.1], [x0, a.y, 0.1]], color: 'grid', width: 1.5, dashed: true, tags: [a.key] },
        { key: `${a.key}-do`, points: [[x1, ARROW_AXIS_Y, 0.1], [x1, a.y, 0.1]], color: 'grid', width: 1.5, dashed: true, tags: [a.key] },
      );
      const right = x0 > (FLAT.x0 + FLAT.x1) / 2;
      labels.push({ key: a.key, pos: [right ? x1 : x0, a.y + 0.55, 0.3], text: `${a.name}: ${fmtInt(a.from)} → ${fmtInt(a.to)} min`, style: 'value', anchor: right ? 'right' : 'left', tags: [a.key] });
    }
    const domain = s.log ? ARROW_LOG : ARROW_LIN;
    const ticks = s.log ? logTicks(ARROW_LOG) : linearTicks();
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'os-strzalek', from: [FLAT.x0, ARROW_AXIS_Y, 0], to: [FLAT.x1, ARROW_AXIS_Y, 0], ticks, title: s.log ? logAxisTitle('długość sesji (min)', domain) : 'długość sesji (min), skala liniowa' },
      { kind: 'lines', id: 'strzalki', series: lines },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_FLAT, actors, caption: `Dwie strzałki: zmiana krótkich i długich sesji po buildzie ${BUILD}. Oś ${s.log ? 'logarytmiczna' : 'liniowa'}.` };
  },
  readouts(s): Readout[] {
    const r = arrowRatio(s.log);
    return [
      { label: 'różnica: krótkie / długie', text: `${fmtInt(ARROWS[0].to - ARROWS[0].from)} min / ${fmtInt(ARROWS[1].to - ARROWS[1].from)} min` },
      { label: 'iloraz: krótkie / długie', text: `${fmtInt(ARROWS[0].to / ARROWS[0].from)} / ${fmtInt(ARROWS[1].to / ARROWS[1].from)}` },
      { label: 'strzałka długich sesji na ekranie', text: Math.abs(r - 1) < 0.05 ? 'tej samej długości co krótkich' : `${krotnie(r)} dłuższa niż krótkich`, strong: true },
    ];
  },
  formulas(): LiveFormula[] {
    return ARROWS.flatMap((a) => [
      {
        result: { label: `iloraz: ${a.name}`, value: a.to / a.from, text: fmtNum(a.to / a.from), tag: a.key },
        expr: [{ label: 'po buildzie (min)', value: a.to, text: fmtInt(a.to), tag: a.key }, '/', { label: 'przed buildem (min)', value: a.from, text: fmtInt(a.from), tag: a.key }],
      },
      {
        result: { label: `różnica: ${a.name} (min)`, value: a.to - a.from, text: fmtInt(a.to - a.from), tag: a.key },
        expr: [{ label: 'po buildzie (min)', value: a.to, text: fmtInt(a.to), tag: a.key }, '−', { label: 'przed buildem (min)', value: a.from, text: fmtInt(a.from), tag: a.key }],
      },
    ]);
  },
};

function linearTicks() {
  const x = linearScale(ARROW_LIN, [0, 1]);
  const out = [];
  for (let v = ARROW_LIN[0]; v <= ARROW_LIN[1]; v += 50) out.push({ t: x(v), label: fmtInt(v) });
  return out;
}

// ───────────────────────────── 2. zera znikają ─────────────────────────────

export interface ZeroState {
  log: boolean;
  shift: boolean;
  cuts: Uint16Array;
}

const zeroValues = (s: ZeroState): Float64Array => Float64Array.from(s.cuts, (c) => c + (s.shift ? 1 : 0));
/** Oś liczby przycięć: logarytmiczna co najmniej od 1 do 10, liniowa od 0 do 10. */
const zeroBins = (s: ZeroState, v: ArrayLike<number>): Bins => (s.log ? logBins(v, 0.1, { lo: 0, hi: 1 }) : linBins(v, 1, linDomainMax(v, 10, 5)));
export const ZERO_SHARE = zeroCutShare();

const zeroDemo: Demo<ZeroState> = {
  params: [SCALE_PARAM, { id: 'przesun', label: 'Przesuń o 1: rysuj liczbę przycięć + 1', kind: 'toggle', default: false }],
  intro: `${sesji(N)} z lekcji, tym razem liczba przycięć w każdej sesji. Przełączaj skalę osi i patrz na odczyt „niewidoczne sesje”. Potem włącz przesunięcie o 1.`,
  init(env) {
    const z = drawZ(env);
    return { log: isLog(env.params.skala), shift: env.params.przesun === true, cuts: drawCuts(env, durations(z)) };
  },
  view(s) {
    const v = zeroValues(s);
    const b = zeroBins(s, v);
    const what = s.shift ? 'liczba przycięć + 1' : 'liczba przycięć w sesji';
    const unit = s.shift ? '(przycięcia + 1)' : 'przycięć';
    const zeros = summary(v).zeros;
    const labels: LabelItem[] = [];
    if (s.log && zeros > 0) {
      labels.push({ key: 'zera', pos: [FLAT.x1, FLAT.y0 + FLAT.h * 0.85, 0.3], text: `${sesji(zeros)} bez przycięć: brak miejsca na osi`, style: 'value', color: 'orange', anchor: 'right', tags: ['zera'] });
    }
    if (s.shift) labels.push({ key: 'przesun', pos: [FLAT.x1, FLAT.y0 + FLAT.h * 0.85, 0.3], text: 'oś pokazuje liczbę przycięć + 1', style: 'muted', anchor: 'right' });
    const actors: ActorSpec[] = [
      ...axisActors(FLAT, b, { id: s.log ? 'log' : 'lin', title: s.log ? logAxisTitle(what, b.domain) : `${what}, skala liniowa`, yTitle: 'liczba sesji', linTick: 5 }),
      { kind: 'blocks', id: `slupki-${s.log ? 'log' : 'lin'}`, shape: 'box', items: barItems(FLAT, b, { tail: false, prefix: s.log ? 'log' : 'lin', unit }) },
      { kind: 'blocks', id: 'dywanik', shape: 'box', items: rugItems(FLAT, b, v, false, (i) => `sesja ${fmtInt(i + 1)}: ${fmtCount(s.cuts[i], 'przycięcie', 'przycięcia', 'przycięć')}`) },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_FLAT, actors, caption: `Liczba przycięć w każdej sesji, oś ${s.log ? 'logarytmiczna' : 'liniowa'}${s.shift ? ', przesunięta o 1' : ''}.` };
  },
  readouts(s): Readout[] {
    const sm = summary(zeroValues(s));
    const zeros = summary(Float64Array.from(s.cuts)).zeros;
    return [
      { label: 'niewidoczne sesje', text: s.log ? `${fmtInt(sm.zeros)} z ${fmtInt(sm.n)}` : `0 z ${fmtInt(sm.n)} (oś liniowa mieści zero)`, strong: true, tag: 'zera' },
      { label: 'sesje bez przycięć', text: `${fmtInt(zeros)} z ${fmtInt(sm.n)}` },
      { label: 'to samo z rachunku bez losowania', text: fmtPct(ZERO_SHARE, 1), value: roundTo(ZERO_SHARE * 100, 1) / 100 },
    ];
  },
  formulas(s): LiveFormula[] {
    const zeros = summary(Float64Array.from(s.cuts)).zeros;
    const n = s.cuts.length;
    const lost = s.log && !s.shift ? zeros : 0;
    return [
      {
        result: { label: 'udział sesji niewidocznych na wykresie', value: roundTo((lost / n) * 100, 1) / 100, text: fmtPct(lost / n, 1), tag: 'zera' },
        expr: [{ label: 'sesje bez miejsca na osi', value: lost, text: fmtInt(lost), tag: 'zera' }, '/', { label: 'wszystkie sesje', value: n, text: fmtInt(n) }],
        note: s.shift ? 'Po przesunięciu zero przycięć leży na kresce 1. Oś mówi teraz o „liczba przycięć + 1”: kreska 10 to 9 przycięć.' : s.log ? 'Logarytm z zera nie istnieje, więc te sesje nie mają położenia na osi.' : 'Oś liniowa mieści zero — widać wszystkie sesje.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'rowne-strzalki',
    title: 'Ta sama długość na osi = ta sama zmiana',
    claim: `„Na wykresie logarytmicznym po buildzie ${BUILD} krótkie sesje przesunęły się z ${fmtInt(ARROWS[0].from)} do ${fmtInt(ARROWS[0].to)} min, a długie ze ${fmtInt(ARROWS[1].from)} do ${fmtInt(ARROWS[1].to)} min. Strzałki są równe, więc build wydłużył wszystkie sesje o tyle samo minut.”`,
    body: `Na osi logarytmicznej równe odcinki oznaczają równe ilorazy, a nie równe różnice. Obie strzałki to „razy ${fmtInt(ARROWS[0].to / ARROWS[0].from)}”: ${fmtInt(ARROWS[0].to)} / ${fmtInt(ARROWS[0].from)} = ${fmtInt(ARROWS[0].to / ARROWS[0].from)} i ${fmtInt(ARROWS[1].to)} / ${fmtInt(ARROWS[1].from)} = ${fmtInt(ARROWS[1].to / ARROWS[1].from)}. W minutach zmiany są różne: krótkie sesje zyskały ${fmtInt(ARROWS[0].to - ARROWS[0].from)} min, długie — ${fmtInt(ARROWS[1].to - ARROWS[1].from)} min.\n\nPoprawny wniosek: build wydłużył sesje mniej więcej tyle samo *razy*. Jeśli raport ma mówić o minutach, odczytaj z osi obie wartości i odejmij — długość strzałki tego nie powie.`,
    watch: `Przełącz skalę na liniową: strzałka długich sesji robi się ${krotnie(arrowRatio(false))} dłuższa od strzałki krótkich. Na logarytmicznej obie mają tę samą długość. Porównaj odczyty: różnice są różne, ilorazy równe.`,
    demo: arrowDemo,
    fix: { lessonId: '3.12', text: 'wielkości, które zmieniają się „razy”' },
  },
  {
    id: 'zera',
    title: 'Na osi logarytmicznej widać wszystkie sesje',
    claim: '„Przełączyłem liczbę przycięć na skalę logarytmiczną i wszystko widać.”',
    body: `Logarytm z zera nie istnieje: żadna potęga dziesiątki nie daje zera. Sesje bez przycięć — według rachunku bez losowania ok. ${fmtPct(ZERO_SHARE)} wszystkich — po cichu znikają z wykresu albo narzędzie zgłasza błąd. Wykres wygląda porządnie, a brakuje na nim ${ZERO_SHARE > 0.5 ? 'większości' : 'dużej części'} sesji.\n\nCzęsty ratunek to przesunięcie o 1: rysujemy log z (liczba + 1). Zero przycięć trafia wtedy na kreskę 1. Trzeba tylko pamiętać, że oś mówi o „liczba + 1”: kreska 10 to 9 przycięć. Przy wartościach ujemnych (np. zmiana czasu klatki) i to nie pomoże — taka oś się nie nadaje.`,
    watch: 'Przełączaj skalę i patrz na odczyt „niewidoczne sesje” oraz na to, czy na wykresie jest słupek przy zerze. Potem włącz przesunięcie o 1: wszystkie sesje wracają, a tytuł osi mówi już o „liczba przycięć + 1”.',
    demo: zeroDemo,
    fix: { lessonId: '3.20', text: 'przekształcenia danych: logarytm, log z (x + 1) i inne' },
  },
];
