/**
 * Lekcja 1.8 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „schodki z 20 pomiarów to dokładny obraz” — próba z generatora na tle prawdy i akcja „20 nowych losowań”,
 *   2. „końce QQ odjechały od przekątnej, więc rozkłady są różne” — dwie próby po 20 z TEGO SAMEGO generatora.
 * Liczby „zwykle ok. …” to stałe TYPICAL z model.ts, sprawdzane testem na wielu ziarnach.
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { median, sortedCopy } from '../../stats/describe';
import { DRAWS, N_BIG, N_SMALL, STREAM_TRAP1, STREAM_TRAP1_DRAWS, STREAM_TRAP2, TYPICAL, drawFrames, stepGap, truthGap } from './model';
import { drawLines, setLine } from './sandbox';
import { MS_DOMAIN, TRAP_VIEW, diagonal, frac2, legend, ms, msTicks, pomiarow, pomiarowLoc, qqDots, stairAxes, titleLabel, truthLine, xAxis, yAxis, type Chart } from './scene';

const ceil5 = (v: number): number => 5 * Math.ceil(v / 5);

// ───────────────────────────── 1. schodki z 20 pomiarów ─────────────────────────────

interface NoiseState {
  n: number;
  sample: Float64Array;
  draws: Float64Array[] | null;
}

const T1: Chart = { x0: -7.6, x1: 8.2, y0: -4.6, y1: 4.6, dx: MS_DOMAIN, dy: [0, 1] };
const T_TITLE = 6.3;

const noiseDemo: Demo<NoiseState> = {
  params: [
    {
      id: 'n',
      label: 'Pomiarów w próbie',
      kind: 'choice',
      default: String(N_SMALL),
      options: [
        { value: String(N_SMALL), label: pomiarow(N_SMALL) },
        { value: String(N_BIG), label: pomiarow(N_BIG) },
      ],
    },
  ],
  intro: `Jedna próba czasów klatki z generatora (niebieskie schodki) na tle prawdy generatora (szara krzywa). Przycisk dokłada ${fmtInt(DRAWS)} nowych prób tej samej wielkości.`,
  init(env) {
    const n = String(env.params.n) === String(N_BIG) ? N_BIG : N_SMALL;
    return { n, sample: sortedCopy(drawFrames(env.rng(STREAM_TRAP1), n)), draws: null };
  },
  view(s): SceneSpec {
    return {
      camera: TRAP_VIEW.cam,
      actors: [
        ...stairAxes(T1),
        { kind: 'lines', id: 'schodki', series: [truthLine(T1), ...drawLines(T1, s.draws), setLine(T1, s.sample, 'proba', 'blue', ['proba'])] },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            titleLabel(`Schodki z ${fmtInt(s.n)} ${s.n === 1 ? 'pomiaru' : 'pomiarów'} na tle prawdy`, T_TITLE),
            ...legend(T1, [
              { text: 'jedna próba', color: 'blue', tag: 'proba' },
              { text: 'prawda generatora', color: 'muted', tag: 'prawda' },
            ]),
          ],
        },
      ],
      caption: `Niebieskie schodki: jedna próba. Szara krzywa: prawda generatora.${s.draws ? ` Cienkie półprzezroczyste linie: ${fmtInt(s.draws.length)} nowych prób.` : ''}`,
    };
  },
  formulas(s): LiveFormula[] {
    return [{ result: { label: 'wysokość jednego stopnia', value: 1 / s.n, text: fmtNum(1 / s.n, 3) }, expr: ['1', '/', { label: 'liczba pomiarów', value: s.n, text: fmtInt(s.n) }] }];
  },
  readouts(s): Readout[] {
    const out: Readout[] = [{ label: 'największa odległość tej próby od prawdy', text: frac2(truthGap(s.sample)), value: truthGap(s.sample), tag: 'proba' }];
    if (s.draws && s.draws.length > 0) {
      const m = median(s.draws.map(truthGap));
      out.push({ label: `typowa odległość od prawdy (mediana z ${fmtInt(s.draws.length)} prób)`, text: frac2(m), value: m, strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'losowania',
      label: `${fmtInt(DRAWS)} nowych losowań`,
      *run(start, env) {
        const rng = env.rng(STREAM_TRAP1_DRAWS);
        const draws: Float64Array[] = [];
        for (let i = 0; i < DRAWS; i++) {
          draws.push(sortedCopy(drawFrames(rng.fork(), start.n)));
          if (i + 1 < DRAWS) yield { ...start, draws: [...draws] };
        }
        return { ...start, draws };
      },
      progress: (s) => (s.draws ? s.draws.length / DRAWS : 0),
    },
  ],
};

// ───────────────────────────── 2. końce QQ ─────────────────────────────

interface TwinState {
  a: Float64Array;
  b: Float64Array;
}

const twinChart = (maxV: number): Chart => {
  const hi = Math.max(45, ceil5(maxV));
  return { x0: -6.2, x1: 3.6, y0: -5.4, y1: 4.4, dx: [10, hi], dy: [10, hi] };
};

/** Dwie próby po 20 z tego samego generatora (dwa potomki jednego strumienia). */
export function twinSamples(rng: import('../../stats/rng').Rng): TwinState {
  return { a: sortedCopy(drawFrames(rng.fork(), N_SMALL)), b: sortedCopy(drawFrames(rng.fork(), N_SMALL)) };
}

export const twinNumbers = (s: TwinState) => ({
  maxDiff: Math.round((s.b[s.b.length - 1] - s.a[s.a.length - 1]) * 10) / 10,
  medDiff: Math.round((median(s.b) - median(s.a)) * 100) / 100,
  gap: stepGap(s.a, s.b).gap,
});

const twinDemo: Demo<TwinState> = {
  params: [],
  intro: `Próba A i próba B: po ${pomiarow(N_SMALL)} z tego samego generatora czasu klatki. Między nimi nie ma żadnej prawdziwej różnicy. Zmieniaj ziarno pod sceną.`,
  init: (env) => twinSamples(env.rng(STREAM_TRAP2)),
  view(s): SceneSpec {
    const c = twinChart(Math.max(s.a[s.a.length - 1], s.b[s.b.length - 1]));
    const n = s.a.length;
    return {
      camera: TRAP_VIEW.cam,
      actors: [
        yAxis(c, 'qq-y', 'próba B (ms)', msTicks(c.dy, 6)),
        xAxis(c, 'qq-x', 'próba A (ms)', msTicks(c.dx, 6)),
        { kind: 'blocks', id: 'punkty', shape: 'sphere', items: qqDots(c, s.a, s.b, 'q', 'neutral', 0.22, (i) => `${fmtInt(i + 1)}. para: ${ms(s.a[i], 1)} i ${ms(s.b[i], 1)}`, (i) => (i >= n - 2 ? ['pary', 'koniec'] : ['pary'])) },
        { kind: 'lines', id: 'miary', series: [diagonal(c)] },
        { kind: 'labels', id: 'podpisy', items: [titleLabel(`QQ dwóch prób po ${pomiarow(N_SMALL)} z jednego generatora`, T_TITLE)] },
      ],
      caption: 'Punkt = para pomiarów z tego samego miejsca w szeregu obu prób. Szara przekątna: tu leżałyby punkty, gdyby próby były takie same.',
    };
  },
  formulas(s): LiveFormula[] {
    const n = s.a.length;
    const t = twinNumbers(s);
    const a = s.a[n - 1];
    const b = s.b[n - 1];
    return [
      {
        result: { label: 'różnica największych pomiarów (ms)', value: t.maxDiff, text: fmtFixed(t.maxDiff, 1), tag: 'koniec' },
        expr: [{ label: 'największy w B', value: b, text: fmtFixed(b, 1), tag: 'koniec' }, '−', { label: 'największy w A', value: a, text: fmtFixed(a, 1), tag: 'koniec' }],
      },
    ];
  },
  readouts(s): Readout[] {
    const t = twinNumbers(s);
    return [
      { label: 'różnica median B − A (ms)', text: fmtSigned(t.medDiff, 2), value: t.medDiff },
      { label: 'różnica największych B − A (ms)', text: fmtSigned(t.maxDiff, 1), value: t.maxDiff, tag: 'koniec', strong: true },
      { label: 'największa pionowa odległość między schodkami', text: frac2(t.gap), value: t.gap },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const STEP_PP = 100 / N_SMALL;

export const traps: Trap[] = [
  {
    id: 'dokladny-obraz',
    title: `Schodki z ${fmtInt(N_SMALL)} pomiarów to dokładny obraz`,
    claim: `„Schodki mają ostre stopnie, widać każdy pomiar. Z ${fmtInt(N_SMALL)} klatek odczytam, ile procent przekracza budżet, i to jest wynik.”`,
    body: `Kusi, bo wykres wygląda precyzyjnie. Ale przy ${pomiarowLoc(N_SMALL)} każdy stopień to 1 / ${fmtInt(N_SMALL)} = ${fmtFixed(1 / N_SMALL, 2)}, czyli ${fmtInt(STEP_PP)} punktów procentowych, a cały kształt skacze z próbą. Największa pionowa odległość schodków od prawdy generatora wynosi przy ${pomiarowLoc(N_SMALL)} zwykle ok. ${frac2(TYPICAL.gapSmall)}, przy ${pomiarowLoc(N_BIG)} — ok. ${frac2(TYPICAL.gapBig)}. Odsetek ponad budżetem odczytany z ${pomiarowGenText(N_SMALL)} może się więc mylić o kilkanaście punktów procentowych.\n\nOdczyt ze schodków podawaj razem z liczbą pomiarów, a przy małej próbie traktuj go jako przybliżenie. Jak zamienić ten rozrzut na przedział, pokazuje lekcja 6.7.`,
    watch: `Kliknij „${fmtInt(DRAWS)} nowych losowań” przy ${pomiarowLoc(N_SMALL)}, potem przełącz na ${fmtInt(N_BIG)} i kliknij jeszcze raz. Porównaj szerokość pasa cienkich linii wokół szarej prawdy i odczyt „typowa odległość od prawdy”.`,
    demo: noiseDemo,
    fix: { lessonId: '6.7', text: 'Przedziały dla percentyli i odsetków' },
  },
  {
    id: 'konce-qq',
    title: 'Końce QQ odjechały, więc rozkłady są różne',
    claim: '„Na QQ dwa ostatnie punkty leżą daleko od przekątnej. To zagięcie na końcu, czyli ogon — rozkłady się różnią.”',
    body: `Kusi, bo zagięcie na końcu to podręcznikowy znak ogona. Ale dwie próby po ${pomiarow(N_SMALL)} z TEGO SAMEGO generatora też mają skrajne pary daleko od siebie: największe pomiary różnią się zwykle o ok. ${ms(TYPICAL.maxDiff, 1)}, a mniej więcej co dziesiąte losowanie — o ponad ${ms(TYPICAL.bigMaxDiff)}. Mediany różnią się tylko o ok. ${ms(TYPICAL.medDiff, 1)}. Na końcu szeregu stoi jeden pomiar, więc koniec QQ zależy od jednej–dwóch liczb, a środek — od wielu.\n\nPrzy małych zbiorach patrz na środek wykresu, a o końcach mów ostrożnie. Czy dwa zbiory naprawdę się różnią, sprawdza test Kołmogorowa–Smirnowa z lekcji 5.23: opiera się na największej pionowej odległości między schodkami.`,
    watch: 'Zmieniaj ziarno pod sceną. Środek chmury trzyma się przekątnej, a dwa–trzy ostatnie punkty skaczą raz nad nią, raz pod nią.',
    demo: twinDemo,
    fix: { lessonId: '5.23', text: 'Test Kołmogorowa–Smirnowa: czy dwa rozkłady się różnią' },
  },
];

function pomiarowGenText(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'pomiaru' : 'pomiarów'}`;
}
