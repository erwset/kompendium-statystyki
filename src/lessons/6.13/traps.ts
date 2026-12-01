/**
 * Lekcja 6.13 — pułapki (sceny płaskie, kamera ortograficzna):
 *   1. „każdy błąd to osobna obserwacja” — 100 tygodni z generatora i pokrycie trzech metod; suwak zróżnicowania,
 *   2. „średnia z temp graczy to to samo tempo” — tempa graczy na osi, iloraz sum, średnia i mediana ilorazów;
 *      suwak rozrzutu czasu gry.
 */
import { fmtFixed, fmtInt, krotnie } from '../../engine/format';
import { linearScale, axisTicks } from '../../engine/scales';
import type { BlockItem, Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  ANCHOR,
  HOURS_SIGMA,
  LEVEL,
  PLAYERS,
  SHAPE,
  STREAM_DATA,
  TRUE_RATE,
  WEEKS,
  analyze,
  covers,
  drawWeek,
  weekResult,
  type Week,
  type WeekResult,
} from './model';
import { SHAPE_VALUES } from './sandbox';
import { HX0, HX1, LEFT, RIGHT, compose, coverageScene, godz, graczy, label, rate, tygodni, bledow } from './scene';

// ───────────────────────────── 1. każdy błąd osobno ─────────────────────────────

const STREAM_T1 = 31;
/** Losowań bootstrapu w każdym tygodniu pokazu. */
export const T1_B = 200;

export interface CoverState {
  shape: number;
  weeks: WeekResult[];
}

const shapeOf = (v: unknown): number => (typeof v === 'number' && SHAPE_VALUES.includes(v) ? v : SHAPE);
const hitsOf = (weeks: readonly WeekResult[], m: 'poisson' | 'delta' | 'boot'): number => weeks.filter((w) => covers(w[m], TRUE_RATE)).length;

const coverDemo: Demo<CoverState> = {
  params: [
    {
      id: 'shape',
      label: 'Zróżnicowanie graczy (kształt mnożnika; duży = wszyscy podobni)',
      kind: 'slider',
      default: SHAPE,
      values: SHAPE_VALUES,
      scale: 'log',
      format: (v) => fmtFixed(v, v < 1 ? 1 : 0),
    },
  ],
  intro: `Każdy tydzień to ${graczy(PLAYERS)} z prawdziwym tempem ${rate(TRUE_RATE)}. Akcja robi ${tygodni(WEEKS)} i w każdym liczy trzy przedziały ${fmtInt(LEVEL)}%.`,
  init(env) {
    return { shape: shapeOf(env.params.shape), weeks: [] };
  },
  actions: [
    {
      id: 'tygodnie',
      label: tygodni(WEEKS),
      *run(s, env) {
        const parent = env.rng(STREAM_T1);
        let weeks: WeekResult[] = [];
        for (let k = 0; k < WEEKS; k++) {
          weeks = [...weeks, weekResult(parent.fork(), 'bledy', PLAYERS, s.shape, HOURS_SIGMA, T1_B)];
          if (k < WEEKS - 1) yield { ...s, weeks };
        }
        return { ...s, weeks };
      },
      progress: (s) => s.weeks.length / WEEKS,
    },
  ],
  view(s): SceneSpec {
    return coverageScene({
      weeks: s.weeks,
      total: WEEKS,
      truth: TRUE_RATE,
      bands: [
        { method: 'poisson', title: 'Poisson' },
        { method: 'delta', title: 'metoda delta' },
        { method: 'boot', title: 'bootstrap po graczach' },
      ],
      domain: [0.1, 0.7],
      caption: 'Każda pionowa kreska to przedział z jednego tygodnia. Grube objęły prawdziwe tempo (przerywana), cienkie z lampką — chybiły.',
      empty: 'kliknij akcję pod sceną',
    });
  },
  readouts(s): Readout[] {
    const n = s.weeks.length;
    if (n === 0) return [{ label: 'tygodnie z generatora', text: 'jeszcze brak' }];
    return [
      { label: 'Poisson: objął prawdę', text: `${fmtInt(hitsOf(s.weeks, 'poisson'))} z ${fmtInt(n)}`, value: hitsOf(s.weeks, 'poisson'), tag: 'poisson', strong: true },
      { label: 'metoda delta: objęła prawdę', text: `${fmtInt(hitsOf(s.weeks, 'delta'))} z ${fmtInt(n)}`, value: hitsOf(s.weeks, 'delta'), tag: 'delta' },
      { label: 'bootstrap po graczach: objął prawdę', text: `${fmtInt(hitsOf(s.weeks, 'boot'))} z ${fmtInt(n)}`, value: hitsOf(s.weeks, 'boot'), tag: 'bootstrap' },
    ];
  },
};

// ───────────────────────────── 2. średnia ilorazów ─────────────────────────────

export type Which = 'suma' | 'srednia' | 'mediana';

export interface RatioState {
  which: Which;
  sigma: number;
  week: Week;
}

const RDOMAIN: [number, number] = [0, 1.5];
const weekCache = new Map<string, Week>();

const ratioDemo: Demo<RatioState> = {
  params: [
    {
      id: 'which',
      label: 'Która liczba',
      kind: 'choice',
      default: 'srednia',
      options: [
        { value: 'suma', label: 'iloraz sum' },
        { value: 'srednia', label: 'średnia ilorazów graczy' },
        { value: 'mediana', label: 'mediana ilorazów graczy' },
      ],
    },
    { id: 'sigma', label: 'Rozrzut czasu gry (w skali log)', kind: 'slider', default: HOURS_SIGMA, min: 0, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  intro: `Gracze ci sami co w krokach (przy rozrzucie ${fmtFixed(HOURS_SIGMA, 1)}). Kropka = jeden gracz w miejscu jego własnego tempa; im dłużej grał, tym większa kropka.`,
  init(env) {
    const which: Which = env.params.which === 'suma' || env.params.which === 'mediana' ? env.params.which : 'srednia';
    const sigma = typeof env.params.sigma === 'number' && env.params.sigma >= 0 && env.params.sigma <= 1.5 ? Math.round(env.params.sigma * 10) / 10 : HOURS_SIGMA;
    const key = `${env.seed}|${sigma}`;
    let week = weekCache.get(key);
    if (!week) {
      week = drawWeek(env.rng(STREAM_DATA), PLAYERS, SHAPE, sigma);
      if (weekCache.size > 40) weekCache.clear();
      weekCache.set(key, week);
    }
    return { which, sigma, week };
  },
  view(s): SceneSpec {
    const a = analyze(s.week);
    const x = linearScale(RDOMAIN, [HX0, HX1]);
    const cl = (v: number): number => x(Math.min(RDOMAIN[1], Math.max(RDOMAIN[0], v)));
    const kropki: BlockItem[] = [];
    for (let i = 0; i < s.week.num.length; i++) {
      const r = s.week.num[i] / s.week.den[i];
      const h = s.week.den[i];
      kropki.push({
        key: `g${i}`,
        pos: [cl(r), -2.8 + (i % 10) * 0.8, 0.2],
        size: Math.min(0.75, 0.18 + 0.1 * Math.sqrt(h)),
        color: 'blue',
        opacity: 0.8,
        tags: ['gracze'],
        info: `gracz ${fmtInt(i + 1)}: ${bledow(s.week.num[i])} w ${godz(h)}, czyli ${rate(r)} na godzinę${r > RDOMAIN[1] ? ' (poza osią)' : ''}`,
      });
    }
    const marks: Array<{ id: Which | 'prawda'; v: number; text: string; color: 'orange' | 'neutral' | 'ink'; y: number }> = [
      { id: 'suma', v: a.R, text: `iloraz sum: ${rate(a.R)}`, color: 'orange', y: 8.5 },
      { id: 'srednia', v: a.meanOfRatios, text: `średnia ilorazów: ${rate(a.meanOfRatios)}`, color: 'neutral', y: 7.5 },
      { id: 'mediana', v: a.medianOfRatios, text: `mediana ilorazów: ${rate(a.medianOfRatios)}`, color: 'neutral', y: 6.5 },
    ];
    const lines: LineSeries[] = [];
    const labels: LabelItem[] = [];
    for (const m of marks) {
      const xm = cl(m.v);
      const chosen = m.id === s.which;
      lines.push({ key: m.id, points: [[xm, -3.4, 0.4], [xm, m.y - 0.35, 0.4]], color: m.color, width: chosen ? 3.5 : 1.5, tags: [m.id] });
      const right = xm + 0.15 + m.text.length * 0.38 <= RIGHT;
      labels.push(label(m.id, [right ? xm + 0.15 : xm - 0.15, m.y, 0.3], m.text, { style: chosen ? 'value' : 'normal', anchor: right ? 'left' : 'right', color: m.color === 'ink' ? 'ink' : m.color, tags: [m.id], keepLit: true }));
    }
    const xt = x(TRUE_RATE);
    lines.push({ key: 'prawda', points: [[xt, -3.4, 0.5], [xt, 5.6, 0.5]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    labels.push(label('prawda', [xt + 0.15, -4.2, 0.3], `prawdziwe tempo ${rate(TRUE_RATE)}`, { style: 'muted', anchor: 'left', tags: ['prawda'] }));
    labels.push(label('tytul', [LEFT, 9.7, 0], 'tempo każdego gracza: jego błędy / jego godziny', { style: 'title', anchor: 'left', keepLit: true }));
    return compose({
      kropki,
      osDol: { kind: 'axis', id: 'os-dol', from: [HX0, -5.2, 0], to: [HX1, -5.2, 0], ticks: axisTicks(RDOMAIN, 6, (v) => fmtFixed(v, 1)), title: 'błędy na godzinę gry' },
      lines,
      labels,
      caption: 'Niebieskie kropki: gracze (większa = dłuższa gra). Pionowe kreski: iloraz sum (pomarańczowa) oraz średnia i mediana ilorazów (szare). Przerywana: prawdziwe tempo.',
      emphasize: [s.which, 'prawda'],
    });
  },
  readouts(s): Readout[] {
    const a = analyze(s.week);
    return [
      { label: 'iloraz sum: suma błędów / suma godzin', text: rate(a.R), value: a.R, tag: 'suma', strong: s.which === 'suma' },
      { label: 'średnia ilorazów graczy', text: rate(a.meanOfRatios), value: a.meanOfRatios, tag: 'srednia', strong: s.which === 'srednia' },
      { label: 'mediana ilorazów graczy', text: rate(a.medianOfRatios), value: a.medianOfRatios, tag: 'mediana', strong: s.which === 'mediana' },
      { label: 'największe tempo jednego gracza', text: rate(a.maxRatio), value: a.maxRatio },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '6.13-t1',
    title: 'Błąd to nie obserwacja',
    claim: '„Mam sto kilkadziesiąt zdarzeń, więc Poisson daje mi przedział z tych zdarzeń.”',
    body: `Przedział z Poissona liczy szerokość z samej liczby błędów, jakby każdy błąd był osobnym, niezależnym losowaniem ze wspólnym tempem. Błędy jednego gracza mają wspólną przyczynę — sprzęt, konfigurację — a kilku graczy daje połowę wszystkich błędów. W innym tygodniu tych kilku mogłoby nie zagrać. Prawdziwą niepewność wyznacza liczba graczy, nie błędów, więc przedział Poissona jest ok. ${krotnie(ANCHOR.widthRatio, 1)} za wąski i obejmuje prawdę ok. ${fmtInt(ANCHOR.poisson)} razy na ${fmtInt(WEEKS)} zamiast ${fmtInt(LEVEL)}. Bootstrap po graczach i metoda delta trzymają się bliżej obietnicy (ok. ${fmtInt(ANCHOR.boot)} i ${fmtInt(ANCHOR.delta)}). Jak losować po jednostce, a nie po wierszu — lekcja 6.9.`,
    watch: `Uruchom „${tygodni(WEEKS)}” i policz grube kreski w każdym pasie. Potem przesuń zróżnicowanie na ${fmtInt(SHAPE_VALUES[SHAPE_VALUES.length - 1])} (gracze prawie jednakowi) i powtórz: liczniki się zrównują, bo wtedy założenie Poissona prawie zachodzi.`,
    demo: coverDemo,
    fix: { lessonId: '12.1', text: 'pseudoreplikacja: wiele pomiarów z kilku jednostek' },
  },
  {
    id: '6.13-t2',
    title: 'Średnia z temp to nie tempo',
    claim: '„Policzę błędy na godzinę każdego gracza i uśrednię — wyjdzie to samo tempo.”',
    body: 'To średnia ze średnich (lekcja 1.13): gracz, który grał kilkadziesiąt minut i miał jeden błąd, waży w niej tyle samo co gracz z kilkunastoma godzinami gry. Krótki czas gry daje tempa skrajne — zero albo kilka błędów na godzinę — i szarpie średnią. Mediana ilorazów wychodzi zwykle wyraźnie niżej, bo wielu graczy nie ma żadnego błędu. Obie liczby odpowiadają na inne pytanie: „jakie tempo ma typowy gracz”, a nie „ile błędów przypada na godzinę gry w całym buildzie”. Na to drugie odpowiada iloraz sum.',
    watch: `Przełączaj między ilorazem sum, średnią i medianą ilorazów i porównaj je z przerywaną kreską prawdy. Potem przesuń rozrzut czasu gry na ${fmtInt(0)} (wszyscy grają tyle samo): średnia ilorazów zrówna się z ilorazem sum, a mediana zostanie niżej.`,
    demo: ratioDemo,
    fix: { lessonId: '1.13', text: 'średnia ważona a średnia ze średnich' },
  },
];

/** Do testów. */
export const _demos = { coverDemo, ratioDemo };
