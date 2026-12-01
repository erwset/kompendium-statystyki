// Lekcja 10.4 — pułapki: nadmierne różnicowanie i wspólny rytm tygodniowy, który przeżywa różnicowanie dzień do dnia.
import { fmtFixed, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, Readout, Trap } from '../../engine/types';
import { sd } from '../../stats/describe';
import { acf, acfBands } from '../../stats/timeseries';
import {
  LAG_OF, OFFLINE_RHYTHM, OVERDIFF_ACF, OVERDIFF_SD, RHYTHM_DAYS, STREAM_TRAP1, STREAM_TRAP2, TRAP1_DAYS, TRAP1_LAGS, TRAP1_LEVEL, TRAP1_SD, VIEW_OPTIONS,
  asView, corrOf, drawRhythm, memorySeries, shown, stepNo, WEEK, type View,
} from './model';
import { CAM_TRAP, type Box, changesPanel, correlogramPanel, fmtR, linesPanel, scatterPanel, singleLine } from './scene';

const TOP_T: Box = { x0: -8.5, x1: 11, y0: 1.6, y1: 6.6 };
const BOTTOM_T: Box = { x0: -8.5, x1: 11, y0: -6.2, y1: -1 };
const LINES_T: Box = { x0: -8.5, x1: 2.2, y0: -4.8, y1: 5 };
const SCATTER_T: Box = { x0: 6.6, x1: 11.4, y0: -2.2, y1: 3.4 };

// ───────────── pułapka 1: różnicowanie szeregu o stałym poziomie ─────────────
interface OverState { xs: number[] }
const overDemo: Demo<OverState> = {
  params: [
    { id: 'pamiec', label: 'pamięć', kind: 'slider', default: 0, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'zmiany', label: 'zmiany dzień do dnia', kind: 'toggle', default: false },
  ],
  init: (env) => ({ xs: memorySeries(TRAP1_DAYS, Number(env.params.pamiec), TRAP1_SD, TRAP1_LEVEL, env.rng(STREAM_TRAP1)) }),
  view: (s, env) => {
    const diff = Boolean(env.params.zmiany), xs = diff ? shown(s.xs, 'dzien') : s.xs;
    const actors: ActorSpec[] = [
      ...singleLine('t-', xs, TOP_T, { title: diff ? 'zmiana czasu klatki (ms)' : 'dzienny czas klatki (ms)', zeroLine: diff }),
      ...correlogramPanel('k-', Array.from(acf(xs, TRAP1_LAGS)), BOTTOM_T, acfBands(xs.length)),
    ];
    return { camera: CAM_TRAP, actors, caption: 'Na górze szereg (albo jego zmiany), na dole jego korelogram: słupek dla każdego opóźnienia, pas to rozrzut szumu. Fioletowy słupek: opóźnienie 1.' };
  },
  readouts: (s, env): Readout[] => {
    const xs = env.params.zmiany ? shown(s.xs, 'dzien') : s.xs, a = acf(xs, 1)[1], spread = sd(xs, 0);
    return [
      { label: 'odchylenie szeregu', text: `${fmtFixed(spread, 2)} ms`, value: spread, tag: 'szereg' },
      { label: 'autokorelacja(1)', text: fmtR(a), value: a, tag: 'korelogram', strong: true },
    ];
  },
};

// ───────────── pułapka 2: wspólny rytm tygodniowy ─────────────
interface RhythmState { time: number[]; sessions: number[] }
const rhythmDemo: Demo<RhythmState> = {
  params: [
    { id: 'rytm', label: 'wspólny rytm tygodniowy', kind: 'toggle', default: false },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'poziomy', options: VIEW_OPTIONS },
  ],
  init: (env) => drawRhythm(env.rng(STREAM_TRAP2), RHYTHM_DAYS, Boolean(env.params.rytm)),
  view: (s, env) => {
    const v: View = asView(env.params.widok), lag = LAG_OF[v], xs = shown(s.time, v), ys = shown(s.sessions, v);
    const actors: ActorSpec[] = v === 'poziomy'
      ? linesPanel('g-', s.time, s.sessions, LINES_T, { n: RHYTHM_DAYS, titleA: 'czas klatki w Arenie (ms)', titleB: 'sesje na dobę', color2: 'blueSoft', labelColor2: 'blue' })
      : changesPanel('g-', xs, ys, LINES_T, { n: RHYTHM_DAYS, lag, titleA: 'zmiana czasu klatki (ms)', titleB: 'zmiana sesji', color2: 'blueSoft', labelColor2: 'blue' });
    actors.push(...scatterPanel('s-', xs, ys, SCATTER_T, {
      xTitle: v === 'poziomy' ? 'czas klatki (ms)' : 'zmiana czasu klatki', yTitle: v === 'poziomy' ? 'sesje na dobę' : 'zmiana sesji', color: 'blue', sym: v !== 'poziomy', lag,
      label: `korelacja ${fmtR(corrOf(s.time, s.sessions, v))}`, r: corrOf(s.time, s.sessions, v),
    }));
    return { camera: CAM_TRAP, actors, caption: 'Czas klatki w Arenie i liczba sesji na dobę: poza kalendarzem nic ich nie łączy. Cienka linia: czas klatki (oś po lewej), gruba: sesje (oś po prawej).' };
  },
  readouts: (s): Readout[] => (['poziomy', 'dzien', 'tydzien'] as View[]).map((v, i) => {
    const r = corrOf(s.time, s.sessions, v);
    return { label: ['korelacja poziomów', 'korelacja zmian dzień do dnia', 'korelacja zmian tydzień do tygodnia'][i], text: fmtR(r), value: r, tag: 'korelacja', strong: i === 1 };
  }),
};

export const traps: Trap[] = [
  {
    id: 'nadmierne-roznicowanie',
    title: 'Różnicowanie zawsze pomaga',
    claim: '„Różnicowanie usunęło pozorną korelację, więc zróżnicuję wszystkie szeregi na zapas.”',
    body: `Kusi, bo w krokach różnicowanie zadziałało. Ale szereg, który już ma stały poziom (na przykład dzienny czas klatki bez trendu), po różnicowaniu dostaje sztuczną pamięć: każdy wyskok daje „plus” dziś i „minus” jutro. Autokorelacja zmian przy opóźnieniu 1 wynosi ${fmtFixed(OVERDIFF_ACF, 1)}, a rozrzut rośnie ${fmtNum(OVERDIFF_SD, 2)} raza, z ${fmtNum(TRAP1_SD, 1)} ms do ${fmtNum(TRAP1_SD * OVERDIFF_SD, 2)} ms. To nadmierne różnicowanie (over-differencing). Różnicuj szereg błądzący, nie stacjonarny: najpierw sprawdź korelogram (lekcja 8.G2) i test na stały poziom (lekcja 8.G5).`,
    watch: `Zostaw „pamięć” na 0 i włącz „zmiany dzień do dnia”: na korelogramie wyrośnie słupek przy opóźnieniu 1 (teoria: ${fmtFixed(OVERDIFF_ACF, 1)}), a odczyt odchylenia wzrośnie z ok. ${fmtNum(TRAP1_SD, 1)} do ok. ${fmtNum(TRAP1_SD * OVERDIFF_SD, 2)} ms. Potem przesuń „pamięć” na 1: szereg błądzi, jego zmiany są szumem bez pamięci i tym razem różnicowanie pomaga.`,
    demo: overDemo,
    fix: { lessonId: '8.G5', text: 'szereg stacjonarny i błądzący' },
  },
  {
    id: 'rytm-zostaje',
    title: 'Korelacja po różnicowaniu to prawdziwy związek',
    claim: '„Po różnicowaniu korelacja zostaje, więc związek jest prawdziwy.”',
    body: `Kusi, bo w kroku ${stepNo('prawdziwy')} korelacja przeżyła różnicowanie i tam to był prawdziwy związek. Ale wspólny rytm tygodniowy (oba szeregi rosną w weekend) przechodzi przez różnicowanie dzień do dnia. Przy ${RHYTHM_DAYS} dniach korelacja poziomów czasu klatki w Arenie i sesji na dobę wynosi ok. ${fmtFixed(OFFLINE_RHYTHM.level, 2)}, a zmian dzień do dnia nadal ok. ${fmtFixed(OFFLINE_RHYTHM.day, 2)}, choć obie metryki łączy tylko kalendarz. Dopiero różnicowanie o pełny okres (zmiana tydzień do tygodnia = wartość dziś − wartość ${WEEK} dni temu) usuwa rytm: korelacja spada do ok. 0. Rytm usuń rozkładem na składniki (lekcja 10.1) albo różnicowaniem o pełny okres. Wspólna przyczyna (tu kalendarz) nie znaczy, że jeden szereg wpływa na drugi (lekcja 11.1).`,
    watch: `Włącz „wspólny rytm tygodniowy”, potem przełączaj „widok”: poziomy, zmiany dzień do dnia, zmiany tydzień do tygodnia. Odczyty pokażą korelacje z tego losowania; w typowym losowaniu przy ${RHYTHM_DAYS} dniach wychodzi ok. ${fmtFixed(OFFLINE_RHYTHM.level, 2)}; ${fmtFixed(OFFLINE_RHYTHM.day, 2)} i ${fmtFixed(OFFLINE_RHYTHM.week, 2)}.`,
    demo: rhythmDemo,
    fix: { lessonId: '10.1', text: 'składniki szeregu, rytm tygodniowy' },
  },
];
