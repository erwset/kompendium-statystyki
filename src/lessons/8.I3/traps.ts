/**
 * Lekcja 8.I3 — pułapki:
 *   1. iloraz ryzyk ≠ stosunek odsetków odeszłych (prawdziwe krzywe generatora: 1 − S² / 1 − S, suwak dnia),
 *   2. jeden iloraz z tabeli ≠ wpływ stały w czasie (wpływ samouczka zanika po tygodniu; ten sam model, jedna liczba).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import {
  BUILD_B, DAY2, DEFAULT_SETUP, FADE_DAY, FADE_EARLY, FADE_LATE, FADE_SETUP, HR_BUILD, HR_WEAK, STREAM_COHORT, TRAP_DAYS,
  FADE_AVG_OFFLINE, AVG_COHORTS, N_ALL, TRAP_LONG_DAY, defaultTable, drawRaw, fitModel, leftShares, observe, shownRow, trueSurvival, type Cohort, type Fit,
} from './model';
import { TRAP_FRAME, forestActors, forestRow, fourCurves, kmActors, legendLabels, type Mark, type Rect } from './scene';

const hr2 = (x: number): string => fmtFixed(x, 2);
const SHOWN_DAYS = 90;

// ───────────────────────────── pułapka 1: iloraz ≠ odsetki ─────────────────────────────
interface RatioState {
  day: number;
  hr: number;
}
const PLOT1: Rect = { x0: 70, x1: 370, y0: 90, y1: 330 };
const BAR_BASE = 330;
const BAR_H = 240;
const smooth = (hr: number): Array<[number, number]> => Array.from({ length: 61 }, (_, k) => [k * 1.5, trueSurvival(k * 1.5, hr)] as [number, number]);

export const ratioDemo: Demo<RatioState> = {
  params: [
    { id: 'dzien', label: 'dzień od dołączenia', kind: 'slider', default: DAY2, values: TRAP_DAYS, format: (v) => fmtInt(v) },
    { id: 'hr', label: 'iloraz ryzyk słabego sprzętu', kind: 'slider', default: HR_WEAK, min: 1, max: 4, step: 0.5, format: (v) => `× ${fmtFixed(v, 1)}` },
  ],
  init: (env) => ({ day: Number(env.params.dzien), hr: Number(env.params.hr) }),
  view: (s) => {
    const f = TRAP_FRAME;
    const sh = leftShares(s.day, s.hr);
    // podpis pod słupkiem krótki (słupki leżą 110 px od siebie); pełna nazwa w info i w tytule
    const bars = ([['mocniejszy sprzęt', 'mocniejszy', sh.strong, 485, 'blueSoft'], ['słaby sprzęt', 'słaby', sh.weak, 595, 'blue']] as const).map(([name, short, v, cx, color], i) => ({ name, short, v, cx, color, key: i === 0 ? 'b-mocny' : 'b-slaby' }));
    const labels: LabelItem[] = [
      { key: 'zbiorcze', pos: [f.X(14), f.Y(18), 0], text: `stosunek odsetków odeszłych ${fmtFixed(sh.ratio, 2)} · iloraz ryzyk ${fmtFixed(s.hr, 1)}`, style: 'value', color: 'accent', anchor: 'left', keepLit: true },
      { key: 'tytul', pos: [f.X(540), f.Y(52), 0], text: `odeszli do dnia ${fmtInt(s.day)}, sprzęt:`, style: 'normal', anchor: 'center', keepLit: true },
      ...bars.flatMap((b) => [
        { key: `v-${b.key}`, pos: [f.X(b.cx), f.Y(BAR_BASE - b.v * BAR_H - 14), 0] as [number, number, number], text: fmtPct(b.v, 1), style: 'value' as const, anchor: 'center' as const },
        { key: `n-${b.key}`, pos: [f.X(b.cx), f.Y(BAR_BASE + 16), 0] as [number, number, number], text: b.short, style: 'normal' as const, anchor: 'center' as const },
      ]),
    ];
    return {
      camera: f.cam,
      actors: [
        ...kmActors(f, 't1', [
          { key: 'km-a', pts: smooth(1), color: 'blue' },
          { key: 'km-aw', pts: smooth(s.hr), color: 'blue', dashed: true },
        ], PLOT1, SHOWN_DAYS, 'dzień od dołączenia', s.day),
        { kind: 'blocks', id: 't1-slupki', shape: 'box', items: bars.map((b) => ({ key: b.key, pos: [f.X(b.cx), f.Y(BAR_BASE - (b.v * BAR_H) / 2), 0] as [number, number, number], size: [70 / 30, Math.max(0.001, (b.v * BAR_H) / 30), 0.1] as [number, number, number], color: b.color, info: `${b.name}: odeszło ${fmtPct(b.v, 1)}` })) },
        { kind: 'lines', id: 't1-podloga', series: [{ key: 'baza', points: [[f.X(440), f.Y(BAR_BASE), 0], [f.X(640), f.Y(BAR_BASE), 0]], color: 'grid', width: 1 }] },
        { kind: 'labels', id: 't1-podpisy', items: labels },
      ],
      caption: `Ciągła linia: przetrwanie na mocniejszym sprzęcie, przerywana: przetrwanie na słabym (iloraz ryzyk × ${fmtFixed(s.hr, 1)}). Słupki: odsetek odeszłych w wybranym dniu.`,
    };
  },
  readouts: (s) => {
    const sh = leftShares(s.day, s.hr);
    return [
      { label: 'odeszli: mocniejszy / słaby sprzęt', text: `${fmtPct(sh.strong, 1)} / ${fmtPct(sh.weak, 1)}` },
      { label: 'stosunek odsetków odeszłych', text: fmtFixed(sh.ratio, 2), value: sh.ratio, strong: true },
      { label: 'iloraz ryzyk (w każdym dniu)', text: fmtFixed(s.hr, 1), value: s.hr },
    ];
  },
  intro: `Mocniejszy sprzęt ma prawdziwą krzywą przetrwania z generatora, słaby — tę krzywą podniesioną do potęgi ilorazu. Przesuwaj „dzień od dołączenia” i patrz, jak stosunek odsetków odeszłych odchodzi od ilorazu ryzyk, który stoi w miejscu.`,
};

// ───────────────────────────── pułapka 2: jeden iloraz ─────────────────────────────
interface FadeState {
  cohort: Cohort;
  fit: Fit;
  fade: boolean;
}
const KM2: Rect = { x0: 62, x1: 350, y0: 70, y1: 330 };
const FOREST2: Rect = { x0: 400, x1: 640, y0: 70, y1: 330 };
const fadeSetup = (on: boolean) => (on ? FADE_SETUP : DEFAULT_SETUP);

export const fadeDemo: Demo<FadeState> = {
  params: [{ id: 'fade', label: `wpływ samouczka zanika po ${fmtInt(FADE_DAY)} dniach`, kind: 'toggle', default: false }],
  init: (env: Env) => {
    const on = Number(env.params.fade) === 1;
    const setup = fadeSetup(on);
    const cohort = observe(drawRaw(env.rng(STREAM_COHORT), setup), setup);
    return { cohort, fit: fitModel(cohort, true), fade: on };
  },
  view: (s) => {
    const f = TRAP_FRAME;
    const b = shownRow(s.fit, 1);
    const marks: Mark[] = s.fade
      ? [
          { key: 'prawda-1', hr: FADE_EARLY, label: `pierwszy tydzień: ${fmtFixed(FADE_EARLY, 1)}`, color: 'orange', row: 0, dy: 34 },
          { key: 'prawda-2', hr: FADE_LATE, label: `później: ${fmtFixed(FADE_LATE, 1)}`, color: 'blue', row: 0, dy: 56 },
        ]
      : [{ key: 'prawda-1', hr: HR_BUILD, label: `prawda: ${fmtFixed(HR_BUILD, 1)} cały czas`, color: 'orange', row: 0, dy: 34 }];
    return {
      camera: f.cam,
      actors: [
        ...kmActors(f, 't2', fourCurves(s.cohort), KM2, 30),
        { kind: 'labels', id: 't2-legenda', items: legendLabels(f, true) },
        ...forestActors(f, 't2-mn', [forestRow('f-build', `build ${BUILD_B} (jedna liczba)`, b, false, 1, 'hr-build')], FOREST2, { marks }),
      ],
      caption: s.fade
        ? `Samouczek pomaga przez ${fmtInt(FADE_DAY)} dni, potem ryzyko jest takie samo w obu buildach. Model podaje jedną liczbę (kropka); znaczniki pod nią to prawda z generatora.`
        : 'Wpływ samouczka stały w czasie: jedna liczba z modelu opisuje cały okres. Znacznik pod kropką to prawda z generatora.',
    };
  },
  readouts: (s) => {
    const b = shownRow(s.fit, 1);
    const out: Readout[] = [
      { label: `iloraz buildu ${BUILD_B} w modelu (jedna liczba)`, text: `${hr2(b.hr)} (${hr2(b.lower)}–${hr2(b.upper)}), ${b.p < 0.001 ? 'p < 0,001' : `p = ${fmtP(b.p)}`}`, strong: true },
      { label: 'prawdziwy iloraz buildu', text: s.fade ? `${fmtFixed(FADE_EARLY, 1)} w pierwszym tygodniu, ${fmtFixed(FADE_LATE, 1)} później` : `${fmtFixed(HR_BUILD, 1)} cały czas` },
    ];
    if (s.fade) out.push({ label: `średni iloraz z ${fmtInt(AVG_COHORTS)} kohort`, text: hr2(FADE_AVG_OFFLINE), value: FADE_AVG_OFFLINE });
    return out;
  },
  intro: `Włącz „wpływ samouczka zanika po ${fmtInt(FADE_DAY)} dniach”: ryzyko w buildzie ${BUILD_B} jest mnożone przez ${fmtFixed(FADE_EARLY, 1)} tylko w pierwszym tygodniu, potem przez ${fmtFixed(FADE_LATE, 1)}. Tabela nadal podaje jedną liczbę.`,
};

export const traps: Trap[] = [
  {
    id: 'iloraz-to-nie-odsetki',
    title: 'Iloraz ryzyk to nie stosunek odsetków odeszłych',
    claim: `„Iloraz ${fmtFixed(HR_WEAK, 1)} — gracze na słabym sprzęcie odchodzą dwa razy częściej.”`,
    body: (() => {
      const a = leftShares(DAY2, HR_WEAK);
      const b = leftShares(TRAP_LONG_DAY, HR_WEAK);
      return `Iloraz ryzyk dotyczy ryzyka w każdej chwili, a odsetek odeszłych jest skutkiem wszystkich dni do tej chwili. Przy ilorazie ${fmtFixed(HR_WEAK, 1)} po ${fmtInt(DAY2)} dniach odeszło ${fmtPct(a.strong, 1)} graczy na mocniejszym sprzęcie i ${fmtPct(a.weak, 1)} na słabym: stosunek ${fmtFixed(a.ratio, 2)}, nie ${fmtFixed(HR_WEAK, 1)}. Po ${fmtInt(TRAP_LONG_DAY)} dniach to ${fmtPct(b.strong, 1)} i ${fmtPct(b.weak, 1)}, stosunek ${fmtFixed(b.ratio, 2)}: prawie wszyscy już odeszli. To też nie jest [[ryzyko względne]] z lekcji 7.5, czyli stosunek odsetków w ustalonym czasie: iloraz ryzyk jest jeden i działa w każdej chwili.`;
    })(),
    watch: `Przesuwaj „dzień od dołączenia” od ${fmtInt(TRAP_DAYS[0])} do ${fmtInt(TRAP_DAYS[TRAP_DAYS.length - 1])}: stosunek odsetków odeszłych spada z ${fmtFixed(leftShares(TRAP_DAYS[0], HR_WEAK).ratio, 2)} do ${fmtFixed(leftShares(TRAP_DAYS[TRAP_DAYS.length - 1], HR_WEAK).ratio, 2)}, a iloraz ryzyk stoi przy ${fmtFixed(HR_WEAK, 1)}.`,
    demo: ratioDemo,
    fix: { lessonId: '7.5', text: 'Ryzyko względne i stosunek odsetków' },
  },
  {
    id: 'jeden-iloraz',
    title: 'Jeden iloraz nie opisuje całego okresu',
    claim: `„Iloraz buildu ${hr2(defaultTable().build.hr)} — samouczek działa przez cały okres tak samo.”`,
    body: `Liczba z tabeli jest jedna, więc wygląda na stałą. Gdy samouczek pomaga tylko w pierwszym tygodniu (ryzyko × ${fmtFixed(FADE_EARLY, 1)}), a potem nic (× ${fmtFixed(FADE_LATE, 1)}), model nadal podaje jeden uśredniony iloraz: średnio z ${fmtInt(AVG_COHORTS)} kohort po ${fmtInt(N_ALL)} graczy ok. ${hr2(FADE_AVG_OFFLINE)}. Najwięcej ważą w nim odejścia z początku, bo w pierwszych dniach odchodzi najwięcej graczy. Ta liczba nie opisuje ani pierwszego tygodnia (${fmtFixed(FADE_EARLY, 1)}), ani późniejszych (${fmtFixed(FADE_LATE, 1)}). Zanim uwierzysz jednej liczbie, sprawdź, czy wpływ cechy jest podobny w każdym tygodniu: krzywe nie powinny się krzyżować (zob. 8.I2), a check_assumptions w lifelines (reszty Schoenfelda) nie powinno zgłaszać zmiany ilorazu w czasie. Same krzywe przetrwania nie muszą być równoległe: przy stałym ilorazie też się w końcu zbliżają, bo obie dążą do zera. Równoległe mają być dopiero na skali log(−log przetrwania).`,
    watch: `Włącz przełącznik: samo zbliżanie się krzywych niczego nie rozstrzyga (przy stałym ilorazie też się w końcu zbliżają), ale tabela nadal podaje jedną liczbę, choć wpływ zniknął po tygodniu: średnio z wielu kohort leży ona między ${fmtFixed(FADE_EARLY, 1)} a ${fmtFixed(FADE_LATE, 1)}, bliżej ${fmtFixed(FADE_EARLY, 1)}.`,
    demo: fadeDemo,
    fix: { lessonId: '8.I2', text: 'Proporcjonalne ryzyka i krzyżowanie krzywych' },
  },
];
