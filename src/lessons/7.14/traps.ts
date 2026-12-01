/**
 * Lekcja 7.14 — pułapki: test normalności jako bramka, „wezmę najmniejsze p”, „drzewo daje pewny wniosek”.
 * Symulacje lekkie: t z wariancjami grup, Mann–Whitney z rang (model.ts), Kołmogorow–Smirnow i Shapiro–Wilk z src/stats.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import { mean } from '../../stats/describe';
import type { Rng } from '../../stats/rng';
import { CONFOUND_PRESETS, beforeAfterTruth, drawSessionDurations, generateBeforeAfter, withConfounds, type BeforeAfterData } from '../../world';
import { ALPHA, Q, cardLabel, ksP, mannWhitneyP, normalityRejects, tTestP } from './model';
import { TRAP_CAM, barsActors, pairHistActors, trendActors, type Bar } from './scene';

const share = (xs: readonly boolean[]): number | null => (xs.length ? xs.filter(Boolean).length / xs.length : null);

// ───────────────────────────── 1. test normalności jako bramka ─────────────────────────────

export const T1 = { n: 500, median: 12, sigmaBefore: 0.9, sigmaAfter: 1.2, runs: 200 } as const;
export const T1_MEAN_BEFORE = T1.median * Math.exp(T1.sigmaBefore ** 2 / 2);
export const T1_MEAN_AFTER = T1.median * Math.exp(T1.sigmaAfter ** 2 / 2);
const STREAM_T1 = 21;
interface GateState {
  gate: boolean;
  a: number[];
  b: number[];
  norm: boolean[];
  hit: boolean[];
}
function drawT1(r: Rng): [Float64Array, Float64Array] {
  return [drawSessionDurations(T1.n, r, T1.median, T1.sigmaBefore), drawSessionDurations(T1.n, r, T1.median, T1.sigmaAfter)];
}
export const gateDemo: Demo<GateState> = {
  params: [{ id: 'bramka', label: 'Wybieraj po teście normalności', kind: 'toggle', default: true }],
  init: (env) => {
    const [a, b] = drawT1(env.rng(STREAM_T1));
    return { gate: env.params.bramka === true, a: Array.from(a), b: Array.from(b), norm: [], hit: [] };
  },
  view: (d): SceneSpec => {
    const bars: Bar[] = [
      { key: 'norm', label: 'normalność odrzucona', rate: share(d.norm), color: 'neutral' },
      { key: 'hit', label: 'wykryta zmiana średniej', rate: share(d.hit), color: 'orange' },
    ];
    return {
      camera: TRAP_CAM,
      actors: [...pairHistActors(d.a, d.b, 8, 12, -7.5, 1, 'długość sesji [min]'), ...barsActors(bars, 2.2, 10, 3.5, 1)],
      caption: `Jedno porównanie ${fmtInt(T1.n)} + ${fmtInt(T1.n)} sesji (ostatni słupek zbiera też dłuższe). Słupki po prawej: ${fmtInt(T1.runs)} takich porównań.`,
    };
  },
  readouts: (d) => {
    const out: Readout[] = [
      { label: 'mediana przed i po (prawda)', text: `${fmtNum(T1.median)} min` },
      { label: 'średnia przed → po (prawda)', text: `${fmtFixed(T1_MEAN_BEFORE, 1)} → ${fmtFixed(T1_MEAN_AFTER, 1)} min` },
      { label: 'procedura', text: d.gate ? 'test normalności, przy odrzuceniu Mann–Whitney' : `zawsze ${cardLabel('8.B3')}` },
    ];
    const h = share(d.hit);
    out.push({ label: `wykryta zmiana w ${fmtInt(T1.runs)} porównaniach`, text: h === null ? 'uruchom akcję' : fmtPct(h, 1), strong: true, tag: 'hit' });
    return out;
  },
  actions: [
    {
      id: 'porownania', label: `${fmtInt(T1.runs)} porównań`,
      *run(d, env) {
        const r = env.rng(STREAM_T1 + 1);
        let norm: boolean[] = [], hit: boolean[] = [];
        for (let i = 0; i < T1.runs; i++) {
          const [a, b] = drawT1(r.fork());
          const rejected = normalityRejects(a) || normalityRejects(b);
          const p = d.gate && rejected ? mannWhitneyP(a, b) : tTestP(a, b, false);
          norm = [...norm, rejected];
          hit = [...hit, p < ALPHA];
          if ((i + 1) % 10 === 0 && i + 1 < T1.runs) yield { ...d, norm, hit };
        }
        return { ...d, norm, hit };
      },
      progress: (d) => d.norm.length / T1.runs,
    },
  ],
  intro: 'Przełącznik wybiera procedurę. Uruchom porównania raz z bramką, raz bez niej i porównaj prawy dolny słupek.',
};

// ───────────────────────────── 2. najmniejsze p z trzech testów ─────────────────────────────

export const T2 = { runs: 1000 } as const;
const STREAM_T2 = 22;
interface MinPState {
  welch: boolean[];
  two: boolean[];
  three: boolean[];
}
export function t2World(r: Rng): [Float64Array, Float64Array] {
  const d = generateBeforeAfter({ sessionsPerGroup: Q.before, buildEffectMs: 0 }, r);
  return [d.frameMs.slice(0, Q.before), d.frameMs.slice(Q.before, Q.before + Q.after)];
}
export const minPDemo: Demo<MinPState> = {
  params: [],
  init: () => ({ welch: [], two: [], three: [] }),
  view: (d): SceneSpec => ({
    camera: TRAP_CAM,
    actors: barsActors(
      [
        { key: 'w', label: 'tylko Welch', rate: share(d.welch), color: 'blue' },
        { key: 'ws', label: 'mniejsze p z Welcha i Studenta', rate: share(d.two), color: 'blue' },
        { key: 'trzy', label: 'najmniejsze p z Welcha, Manna–Whitneya i KS', rate: share(d.three), color: 'accent' },
      ],
      -6, 9, 4, 0.2, ALPHA,
    ),
    caption: `Odsetek fałszywych alarmów w porównaniach ${fmtInt(Q.before)} + ${fmtInt(Q.after)} sesji bez efektu. Przerywana kreska: obiecane ${fmtPct(ALPHA)}.`,
  }),
  readouts: (d) => [
    { label: 'porównań bez efektu', text: fmtInt(d.welch.length) },
    { label: 'alarmy: tylko Welch', text: share(d.welch) === null ? 'uruchom akcję' : fmtPct(share(d.welch)!, 1) },
    { label: 'alarmy: najmniejsze p z trzech', text: share(d.three) === null ? 'uruchom akcję' : fmtPct(share(d.three)!, 1), strong: true, tag: 'trzy' },
  ],
  actions: [
    {
      id: 'porownania', label: `${fmtInt(T2.runs)} porównań bez efektu`,
      *run(_d, env) {
        const r = env.rng(STREAM_T2);
        let welch: boolean[] = [], two: boolean[] = [], three: boolean[] = [];
        for (let i = 0; i < T2.runs; i++) {
          const [a, b] = t2World(r.fork());
          const pw = tTestP(a, b, false), ps = tTestP(a, b, true), pm = mannWhitneyP(a, b), pk = ksP(a, b);
          welch = [...welch, pw < ALPHA];
          two = [...two, Math.min(pw, ps) < ALPHA];
          three = [...three, Math.min(pw, pm, pk) < ALPHA];
          if ((i + 1) % 10 === 0 && i + 1 < T2.runs) yield { welch, two, three };
        }
        return { welch, two, three };
      },
      progress: (d) => d.welch.length / T2.runs,
    },
  ],
  intro: 'Uruchom porównania. Każde porównanie to świat bez efektu, w którym liczymy trzy testy na tych samych danych.',
};

// ───────────────────────────── 3. drzewo nie daje przyczynowości ─────────────────────────────

export const T3_CONFIG = withConfounds({ buildEffectMs: 0 }, { trend: true });
export const T3_TRUTH = beforeAfterTruth(T3_CONFIG);
export const T3 = { runs: 200 } as const;
const STREAM_T3 = 23;
interface TrendState {
  data: BeforeAfterData;
  p: number;
  diff: number;
  alarms: boolean[];
}
const groupsOf = (d: BeforeAfterData): [Float64Array, Float64Array] => [d.frameMs.slice(0, d.perGroup), d.frameMs.slice(d.perGroup)];
export function t3Result(d: BeforeAfterData): { p: number; diff: number } {
  const [a, b] = groupsOf(d);
  return { p: tTestP(a, b, false), diff: mean(b) - mean(a) };
}
export const trendDemo: Demo<TrendState> = {
  params: [],
  init: (env) => {
    const data = generateBeforeAfter(T3_CONFIG, env.rng(STREAM_T3));
    return { data, ...t3Result(data), alarms: [] };
  },
  view: (d): SceneSpec => ({
    camera: TRAP_CAM,
    actors: trendActors(d.data.day, d.data.frameMs, d.data.group, (day) => T3_TRUTH.meanBefore + (CONFOUND_PRESETS.trend.trendMsPerDay ?? 0) * (day - mean(T3_TRUTH.days.before))),
    caption: 'Każda kropka to sesja. Linie: średnie grup. Przerywana: trend, który zna tylko generator; efekt buildu wynosi 0.',
  }),
  readouts: (d) => {
    const a = share(d.alarms);
    return [
      { label: 'różnica średnich (po − przed)', text: `${fmtSigned(d.diff, 2)} ms`, value: d.diff },
      { label: `${cardLabel('8.B3')}: wartość p w tym losowaniu`, text: fmtP(d.p), strong: true, tag: 'p' },
      { label: 'prawdziwy efekt buildu', text: `${fmtNum(T3_TRUTH.parts.build)} ms` },
      { label: 'przesunięcie z samego trendu (prawda)', text: `${fmtSigned(T3_TRUTH.parts.trend, 2)} ms` },
      { label: `alarmy w ${fmtInt(T3.runs)} losowaniach`, text: a === null ? 'uruchom akcję' : fmtPct(a, 1) },
    ];
  },
  actions: [
    {
      id: 'losowania', label: `${fmtInt(T3.runs)} losowań z tym trendem`,
      *run(d, env) {
        const r = env.rng(STREAM_T3 + 1);
        let alarms: boolean[] = [];
        for (let i = 0; i < T3.runs; i++) {
          alarms = [...alarms, t3Result(generateBeforeAfter(T3_CONFIG, r.fork())).p < ALPHA];
          if ((i + 1) % 50 === 0 && i + 1 < T3.runs) yield { ...d, alarms };
        }
        return { ...d, alarms };
      },
      progress: (d) => d.alarms.length / T3.runs,
    },
  ],
  intro: 'Test jest dobrany poprawnie: liczba ciągła, dwie niezależne grupy, średnia, sesje. Zmień ziarno albo uruchom losowania i patrz, jak często „wychodzi efekt”.',
};

const TREND_MS = Math.abs(CONFOUND_PRESETS.trend.trendMsPerDay ?? 0);

export const traps: Trap[] = [
  {
    id: 'bramka-normalnosci', title: 'Test normalności jako bramka',
    claim: '„Najpierw test normalności, potem wybiorę test.”',
    body: `Kusi, bo tak uczą schematy z internetu. Ale przy dużej próbie test normalności odrzuca prawie zawsze, a przy małej nie ma mocy. Gorzej: przełączenie z testu parametrycznego na rangowy zmienia **pytanie**, z „czy średnia się zmieniła” na „czy wartości po są zwykle większe”.

W pokazie długości sesji po wdrożeniu mają tę samą medianę (${fmtNum(T1.median)} min), ale większy rozrzut: przybywa i bardzo długich, i bardzo krótkich sesji. Średnia rośnie z ${fmtFixed(T1_MEAN_BEFORE, 1)} do ${fmtFixed(T1_MEAN_AFTER, 1)} min, bo długie sesje ciągną ją w górę mocniej, niż krótkie w dół. ${cardLabel('8.B3')} wykrywa ten wzrost prawie zawsze. Bramka przełącza na ${cardLabel('8.B5')}, który zmiany prawie nie widzi: losowa sesja po jest dłuższa od losowej sesji przed dokładnie w połowie par.`,
    watch: 'Uruchom porównania z bramką i bez niej. Patrz na odsetek odrzuceń normalności i na wykryte zmiany średniej.',
    demo: gateDemo,
    fix: { lessonId: '8.E4', text: 'Test normalności: czego nie mówi' },
  },
  {
    id: 'najmniejsze-p', title: 'Trzy testy i najmniejsze p',
    claim: '„Policzę Welcha, Manna–Whitneya i Kołmogorowa–Smirnowa i wezmę ten z najmniejszym p.”',
    body: `Kusi, bo „wszystkie są poprawne”. Ale to [[ogród rozwidlających się ścieżek]] (lekcja 7.9): wybór testu po wyniku podnosi odsetek fałszywych alarmów, a każdy z tych testów odpowiada na inne pytanie (średnia, kolejność, cały rozkład).

W pokazie każde porównanie to ${fmtInt(Q.before)} + ${fmtInt(Q.after)} sesji bez efektu. Testy liczone na tych samych danych są powiązane, ale każdy dokłada swoje alarmy. Welch i Student pytają o to samo, więc razem prawie nie podnoszą odsetka.`,
    watch: 'Uruchom porównania. Porównaj słupek „najmniejsze p z trzech” z przerywaną kreską obiecanego progu.',
    demo: minPDemo,
    fix: { lessonId: '13.2', text: 'Plan analizy przed spojrzeniem w dane' },
  },
  {
    id: 'pewny-wniosek', title: 'Drzewo nie daje przyczynowości',
    claim: '„Drzewo wskazało test, więc wniosek jest pewny.”',
    body: `Kusi, bo procedura wygląda na kompletną. Ale drzewo kontroluje losowość, nie przyczynowość. W porównaniu przed/po trend, dzień tygodnia i zmiana składu udają efekt nawet przy idealnie dobranym teście (lekcja 7.1).

W pokazie liść ${cardLabel('8.B3')} dostaje dane z pułapki „trend” z lekcji 7.1: build nic nie zmienia, ale czas klatki i tak spada o ${fmtNum(TREND_MS)} ms dziennie. Różnica przed/po to sam trend, a test często ogłasza ją istotną.`,
    watch: 'Spójrz na wartość p w tym losowaniu i na prawdziwy efekt buildu. Potem uruchom losowania: jak często test alarmuje, choć build nic nie zmienił?',
    demo: trendDemo,
    fix: { lessonId: '11.4', text: 'Lista zagrożeń porównania przed/po' },
  },
];
