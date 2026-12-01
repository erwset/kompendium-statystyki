/**
 * Lekcja 8.A1 — pułapki: (1) „odchylenie znam z historii, koniec”, (2) „znam odchylenie klatek, mam tysiące klatek”.
 * Pokaz obu to światy bez efektu: pomarańczowy dzwon to prawdziwy rozkład średnich, pionowe kreski to granice alarmu testu.
 */
import { fmtFixed, fmtInt, fmtList, fmtPct, krotnie } from '../../engine/format';
import { formula, term } from '../../engine/testCard';
import type { Demo, LiveFormula, Readout, Trap } from '../../engine/types';
import { ALPHA, FRAMES_PER_SESSION, FRAME_NOISE_MS, N, REFERENCE_MS, SIGMA, STREAM_TRAP, Z_TWO, alarmRate, falseAlarmRate, seenSeFrames, trueSeFrames } from './model';
import { FLAT_CAM, SE0, alarmScene } from './scene';

const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;
const ROOT_N = Math.sqrt(N);
const WORLDS = 1000;
const CHUNK = 50;
const tenth = (v: number): number => Math.round(v * 10) / 10;

interface Worlds {
  done: number;
  alarms: number;
}

// ───────────────────────────── pułapka 1: rozrzut nieaktualny ─────────────────────────────

const SD_MIN = 1.0;
const SD_MAX = 3.0;
const SD_DEFAULT = 2.0;
const SD_EXAMPLES = [2.0, 2.5, 3.0];

interface SdState {
  sd: number;
  worlds: Worlds | null;
}

const sdDemo: Demo<SdState> = {
  intro: `Świat bez efektu: poprawka nic nie zmieniła w średniej, ale mogła zmienić rozrzut sesji. Test nadal dzieli przez ${ms(SIGMA)} (kreski alarmu stoją w miejscu). Ustaw prawdziwe odchylenie suwakiem i puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'sd', label: 'prawdziwe odchylenie po poprawce (ms)', kind: 'slider', default: SD_DEFAULT, min: SD_MIN, max: SD_MAX, step: 0.1, format: (v) => fmtFixed(v, 1) }],
  init: (env) => ({ sd: tenth(Number(env.params.sd)), worlds: null }),
  view: (s) => ({
    camera: FLAT_CAM,
    actors: alarmScene({
      seTest: SE0,
      seTrue: s.sd / ROOT_N,
      rate: falseAlarmRate(SIGMA, s.sd),
      curveLabel: `dzwon średnich naprawdę: szerokość ${ms(s.sd / ROOT_N, 2)}`,
      limitLabel: `granice alarmu testu: ${fmtFixed(REFERENCE_MS, 1)} ± ${fmtFixed(Z_TWO * SE0, 2)} ms`,
      simRate: s.worlds ? { done: s.worlds.done, rate: s.worlds.alarms / Math.max(1, s.worlds.done) } : null,
    }),
    caption: 'Pola poza kreskami to światy, w których test alarmuje, choć efektu nie ma.',
  }),
  readouts: (s): Readout[] => {
    const out: Readout[] = [
      { label: 'prawdziwe odchylenie', text: ms(s.sd), value: s.sd },
      { label: 'fałszywe alarmy (wzór)', text: fmtPct(falseAlarmRate(SIGMA, s.sd), 1), value: falseAlarmRate(SIGMA, s.sd), strong: true, tag: 'alarm' },
      { label: 'tyle zakłada test', text: fmtPct(ALPHA), value: ALPHA },
    ];
    if (s.worlds) out.push({ label: `alarmy w ${fmtInt(s.worlds.done)} światach`, text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  formulas: (s): LiveFormula[] => [
    formula(term('granice alarmu testu', Z_TWO * SE0, 2), [term('granica odrzucenia', Z_TWO, 2), '×', term('błąd standardowy w teście', SE0, 2, 'szum')]),
    formula(term('prawdziwy błąd standardowy', s.sd / ROOT_N, 2), [term('prawdziwe odchylenie', s.sd, 1), '/', term('pierwiastek z liczby sesji', ROOT_N, 0)]),
    formula(term('fałszywe alarmy', falseAlarmRate(SIGMA, s.sd), 3, 'alarm'), [term('pole dzwonu średnich poza granicami testu', falseAlarmRate(SIGMA, s.sd), 3)]),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP);
        let alarms = 0;
        for (let i = 0; i < WORLDS; i++) {
          let sum = 0;
          for (let k = 0; k < N; k++) sum += rng.normal(REFERENCE_MS, s.sd);
          if (Math.abs((sum / N - REFERENCE_MS) / SE0) >= Z_TWO) alarms++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: { done: i + 1, alarms } };
        }
        return { ...s, worlds: { done: WORLDS, alarms } };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: tysiące klatek ─────────────────────────────

const TOTAL_FRAMES = N * FRAMES_PER_SESSION;

interface FramesState {
  byFrames: boolean;
  worlds: Worlds | null;
}

/** Prawda nie zależy od tego, jak liczy test: w świecie z szumem klatek średnia sesji rozrzuca się zawsze o trueSeFrames. */
const seOf = (byFrames: boolean): { test: number; truth: number } => ({ test: byFrames ? seenSeFrames(SIGMA) : SE0, truth: trueSeFrames(SIGMA) });
/** Szum średniej z klatek jednej sesji (szum klatki / pierwiastek z liczby klatek). */
const SESSION_MEAN_NOISE = FRAME_NOISE_MS / Math.sqrt(FRAMES_PER_SESSION);

const framesDemo: Demo<FramesState> = {
  intro: `Świat bez efektu: ${fmtInt(N)} sesji, w każdej ${fmtInt(FRAMES_PER_SESSION)} klatek z szumem ${ms(FRAME_NOISE_MS)} wokół poziomu sesji. Przełącznik „licz po klatkach” każe testowi uśredniać wszystkie ${fmtInt(TOTAL_FRAMES)} klatek z ich własnym odchyleniem. Włącz go i puść ${fmtInt(WORLDS)} światów.`,
  params: [{ id: 'klatki', label: 'licz po klatkach', kind: 'toggle', default: false }],
  init: (env) => ({ byFrames: env.params.klatki === true, worlds: null }),
  view: (s) => {
    const se = seOf(s.byFrames);
    return {
      camera: FLAT_CAM,
      actors: alarmScene({
        seTest: se.test,
        seTrue: se.truth,
        rate: alarmRate(se.test, se.truth),
        curveLabel: `dzwon średnich naprawdę: szerokość ${ms(se.truth, 2)}`,
        limitLabel: `granice alarmu testu: ${fmtFixed(REFERENCE_MS, 1)} ± ${fmtFixed(Z_TWO * se.test, 2)} ms`,
        simRate: s.worlds ? { done: s.worlds.done, rate: s.worlds.alarms / Math.max(1, s.worlds.done) } : null,
      }),
      caption: s.byFrames ? 'Test po klatkach: granice alarmu ciasne, a średnie sesji rozrzucone szeroko.' : 'Test po sesjach: granice dopasowane do dzwonu.',
    };
  },
  readouts: (s): Readout[] => {
    const se = seOf(s.byFrames);
    const out: Readout[] = [
      { label: 'liczba obserwacji w teście', text: fmtInt(s.byFrames ? TOTAL_FRAMES : N), value: s.byFrames ? TOTAL_FRAMES : N },
      { label: 'błąd standardowy w teście', text: ms(se.test, 3), value: se.test },
      { label: 'prawdziwy błąd standardowy', text: ms(se.truth, 3), value: se.truth },
      { label: 'fałszywe alarmy (wzór)', text: fmtPct(alarmRate(se.test, se.truth), 1), value: alarmRate(se.test, se.truth), strong: true },
      { label: 'tyle zakłada test', text: fmtPct(ALPHA), value: ALPHA },
    ];
    if (s.worlds) out.push({ label: `alarmy w ${fmtInt(s.worlds.done)} światach`, text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done), strong: true });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP);
        let alarms = 0;
        for (let i = 0; i < WORLDS; i++) {
          let z: number;
          if (s.byFrames) {
            let sum = 0;
            let sumSq = 0;
            for (let k = 0; k < N; k++) {
              const level = rng.normal(REFERENCE_MS, SIGMA);
              for (let j = 0; j < FRAMES_PER_SESSION; j++) {
                const f = rng.normal(level, FRAME_NOISE_MS);
                sum += f;
                sumSq += f * f;
              }
            }
            const m = sum / TOTAL_FRAMES;
            const sd = Math.sqrt((sumSq - TOTAL_FRAMES * m * m) / (TOTAL_FRAMES - 1));
            z = (m - REFERENCE_MS) / (sd / Math.sqrt(TOTAL_FRAMES));
          } else {
            let sum = 0;
            for (let k = 0; k < N; k++) sum += rng.normal(rng.normal(REFERENCE_MS, SIGMA), SESSION_MEAN_NOISE);
            z = (sum / N - REFERENCE_MS) / SE0;
          }
          if (Math.abs(z) >= Z_TWO) alarms++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: { done: i + 1, alarms } };
        }
        return { ...s, worlds: { done: WORLDS, alarms } };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

const framesRate = alarmRate(seenSeFrames(SIGMA), trueSeFrames(SIGMA));

export const traps: Trap[] = [
  {
    id: '8.A1-t1',
    title: 'Rozrzut z historii jest pewnikiem',
    claim: `„Odchylenie znam z historii, ${ms(SIGMA)}, i koniec.”`,
    body: `Kusi, bo liczba z tysięcy sesji wygląda na pewną. Ale poprawka mogła zmienić rozrzut, a test z dzieli przez nieaktualną liczbę, więc źle ocenia, ile potrafi zrobić przypadek. Gdy prawdziwe odchylenie jest większe, dzwon średnich jest szerszy niż w teście i średnia wypada poza granice alarmu częściej niż w ${fmtPct(ALPHA)} światów bez efektu: przy odchyleniu ${fmtList(SD_EXAMPLES.map((v) => ms(v)), 'albo')} fałszywe alarmy to odpowiednio ${fmtList(SD_EXAMPLES.map((v) => fmtPct(falseAlarmRate(SIGMA, v))))}.`,
    watch: `Przesuń suwak „prawdziwe odchylenie po poprawce” od ${fmtFixed(SD_MIN, 1)} do ${fmtFixed(SD_MAX, 1)} ms i puść ${fmtInt(WORLDS)} światów: odsetek alarmów rośnie ponad ${fmtPct(ALPHA)}, choć efektu nie ma.`,
    demo: sdDemo,
    fix: { lessonId: '8.A2', text: 'Rozrzut liczony z samej próby, gdy znanego nie ma.' },
  },
  {
    id: '8.A1-t2',
    title: 'Więcej klatek, węższy dzwon',
    claim: `„Znam odchylenie klatek i mam ${fmtInt(TOTAL_FRAMES)} klatek — to dopiero dokładność.”`,
    body: `Kusi, bo więcej wierszy to węższy dzwon. Ale odchylenie w teście musi dotyczyć tego, co uśredniamy — sesji. Klatki jednej sesji dzielą jej poziom, więc ${fmtInt(N)} sesji to ${fmtInt(N)} niezależnych liczb, a nie ${fmtInt(TOTAL_FRAMES)}. Test po klatkach widzi błąd standardowy ${ms(seenSeFrames(SIGMA), 3)} zamiast prawdziwych ${ms(trueSeFrames(SIGMA), 3)} (${krotnie(trueSeFrames(SIGMA) / seenSeFrames(SIGMA))} za mało) i alarmuje w ok. ${fmtPct(framesRate)} światów bez efektu.`,
    watch: `Włącz „licz po klatkach” i puść ${fmtInt(WORLDS)} światów, potem wyłącz i puść jeszcze raz.`,
    demo: framesDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja: klatki jednej sesji to nie niezależne obserwacje.' },
  },
];
