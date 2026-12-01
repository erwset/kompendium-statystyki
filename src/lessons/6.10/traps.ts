/**
 * Lekcja 6.10 — pułapki (sceny płaskie):
 *   1. „wiarygodność to szansa, że parametr jest prawdziwy” — 0…3 awarie na 30 sesji, szczyt w zerze przy zerze awarii,
 *   2. „szczyt jest zawsze bez wad” — odchylenie ze szczytu w 1 000 prób przy 3…200 sesjach: przy małych próbach zaniża.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { BlockItem, Demo, Readout, Trap } from '../../engine/types';
import { logGamma } from '../../stats/special';
import { DATA, DROP, DROP_EXACT, STREAM_BIAS, TRUE_SD, ZERO, biasRun, dropInterval, llProp, meanOf, roundTo } from './model';
import { CAM_FLAT, curveChart, ll2, sesji } from './scene';

// ───────────────────────────── 1. wiarygodność ≠ szansa parametru ─────────────────────────────

interface ZeroState {
  k: number;
}

const P_MAX = 0.2;
const K_VALUES = [0, 1, 2, 3];
const pct1 = (p: number): string => fmtPct(p, 1);
/** Miejscownik: „przy 5 sesjach”. */
const przy = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');

/** Kandydaci mniej niż 1,92 pod szczytem dla k awarii na n sesji. */
export function zeroBand(k: number, n: number): [number, number] {
  const f = (p: number): number => llProp(k, n, p);
  return dropInterval(f, k / n, 1e-9, 1 - 1e-9, DROP_EXACT);
}

/** Obraz krzywej log-wiarygodności odsetka awarii (k na n sesji) — pułapka 1 i zadanie 3. */
export function zeroView(k: number, n: number, intro: string) {
  const grid = Array.from({ length: 101 }, (_, i) => (P_MAX * i) / 100);
  const pk = k / n;
  const band = zeroBand(k, n);
  const c = curveChart({
    grid,
    values: grid.map((p) => llProp(k, n, p)),
    toX: linearScale([0, P_MAX], [-8.2, 9]),
    ticks: axisTicks([0, P_MAX], 5, (v) => fmtPct(v)),
    xTitle: 'odsetek awarii (kandydat)',
    yTitle: 'log-wiarygodność',
    peak: { at: pk, value: llProp(k, n, pk), text: `szczyt: ${pct1(pk)}` },
    band: [band[0], Math.min(P_MAX, band[1])],
    y: { y0: -5.5, y1: 5 },
  });
  return {
    camera: CAM_FLAT,
    actors: [...c.actors, { kind: 'labels' as const, id: 'etykiety', items: [...c.labels, { key: 'opis', pos: [0.4, 7.4, 0] as [number, number, number], text: intro, style: 'title' as const }] }],
    caption: `Gruby pasek u dołu: odsetki mniej niż ${fmtNum(DROP, 2)} pod szczytem — od ${pct1(band[0])} do ${pct1(band[1])}.`,
  };
}

const zeroDemo: Demo<ZeroState> = {
  params: [{ id: 'k', label: `Awarie na ${fmtInt(ZERO.n)} sesji`, kind: 'slider', default: ZERO.k, values: K_VALUES, format: (v) => fmtInt(v) }],
  intro: 'Zacznij od zera awarii. Gdzie leży szczyt, a jak daleko w prawo sięgają odsetki prawie tak samo dobre jak szczyt?',
  init: (env) => ({ k: typeof env.params.k === 'number' && K_VALUES.includes(env.params.k) ? env.params.k : ZERO.k }),
  view: (s) => zeroView(s.k, ZERO.n, `${sesji(ZERO.n)}, awarie: ${fmtInt(s.k)}`),
  readouts(s): Readout[] {
    const b = zeroBand(s.k, ZERO.n);
    return [
      { label: 'szczyt wiarygodności', text: pct1(s.k / ZERO.n), value: s.k / ZERO.n, tag: 'szczyt', strong: true },
      { label: `odsetki mniej niż ${fmtNum(DROP, 2)} pod szczytem`, text: `${pct1(b[0])} … ${pct1(b[1])}`, tag: 'przedzial' },
      { label: 'log-wiarygodność szczytu', text: ll2(llProp(s.k, ZERO.n, s.k / ZERO.n)), value: roundTo(llProp(s.k, ZERO.n, s.k / ZERO.n), 2) },
    ];
  },
};

// ───────────────────────────── 2. szczyt bywa obciążony ─────────────────────────────

const N_VALUES = [3, 5, 10, 20, 50, 200];
const REPS = 1000;
const SD_AXIS: [number, number] = [0, 4];
const BIN = 0.1;

interface BiasState {
  n: number;
  reps: number;
  mle: Float64Array;
  unb: Float64Array;
}

const sdX = linearScale(SD_AXIS, [-8.6, 9.4]);
const Y0 = -6;
const H = 10;

function biasView(s: BiasState) {
  const bins = Math.round((SD_AXIS[1] - SD_AXIS[0]) / BIN);
  const counts = new Array<number>(bins).fill(0);
  for (const v of s.mle) counts[Math.min(bins - 1, Math.max(0, Math.floor((v - SD_AXIS[0]) / BIN)))]++;
  const max = Math.max(...counts);
  const w = sdX(BIN) - sdX(0);
  const items: BlockItem[] = counts.map((c, i) => {
    const h = Math.max(0.001, (c / max) * H);
    return { key: i, pos: [sdX(SD_AXIS[0] + (i + 0.5) * BIN), Y0 + h / 2, 0], size: [w * 0.9, h, 0.3], color: 'orange', opacity: c > 0 ? 1 : 0, tags: ['szczyty'], info: `${fmtNum(i * BIN, 1)}–${fmtNum((i + 1) * BIN, 1)} ms: ${fmtCount(c, 'próba', 'próby', 'prób')}` };
  });
  const avg = meanOf(s.mle);
  const top = Y0 + H + 0.8;
  return {
    camera: CAM_FLAT,
    actors: [
      { kind: 'axis' as const, id: 'os', from: [sdX(SD_AXIS[0]), Y0, 0] as [number, number, number], to: [sdX(SD_AXIS[1]), Y0, 0] as [number, number, number], ticks: axisTicks(SD_AXIS, 5, fmtInt), title: 'odchylenie ze szczytu w jednej próbie (ms)' },
      { kind: 'blocks' as const, id: 'slupki', shape: 'box' as const, items },
      {
        kind: 'lines' as const,
        id: 'kreski',
        series: [
          { key: 'prawda', points: [[sdX(TRUE_SD), Y0, 0.3], [sdX(TRUE_SD), top, 0.3]] as Array<[number, number, number]>, color: 'blue' as const, width: 2.5, tags: ['prawda'] },
          { key: 'srednia', points: [[sdX(avg), Y0, 0.3], [sdX(avg), top - 1, 0.3]] as Array<[number, number, number]>, color: 'ink' as const, width: 2, dashed: true, tags: ['srednia'] },
        ],
      },
      {
        kind: 'labels' as const,
        id: 'etykiety',
        items: [
          { key: 'prawda', pos: [sdX(TRUE_SD) + 0.15, top, 0.3] as [number, number, number], text: `prawda: ${fmtFixed(TRUE_SD, 2)} ms`, style: 'value' as const, color: 'blue' as const, anchor: 'left' as const },
          { key: 'srednia', pos: [sdX(avg) - 0.15, top - 1, 0.3] as [number, number, number], text: `średnio: ${fmtFixed(avg, 2)} ms`, style: 'value' as const, anchor: 'right' as const },
        ],
      },
    ],
    caption: `${fmtCount(s.reps, 'próba', 'próby', 'prób')} po ${sesji(s.n)}. Słupki: odchylenie ze szczytu w każdej próbie. Ciągła niebieska kreska: prawda; przerywana: średnia słupków.`,
  };
}

const biasDemo: Demo<BiasState> = {
  params: [{ id: 'n', label: 'Sesji w próbie', kind: 'slider', default: 5, values: N_VALUES, format: (v) => sesji(v) }],
  intro: `Każda próba to nowe sesje z populacji, w której prawdziwe odchylenie wynosi ${fmtFixed(TRUE_SD, 2)} ms. Z każdej liczymy odchylenie ze szczytu (dzielenie przez liczbę sesji).`,
  init(env) {
    const n = typeof env.params.n === 'number' && N_VALUES.includes(env.params.n) ? env.params.n : 5;
    const r = biasRun(n, REPS, env.rng(STREAM_BIAS));
    return { n, reps: REPS, mle: r.mle, unb: r.unb };
  },
  view: biasView,
  readouts(s): Readout[] {
    const a = meanOf(s.mle);
    const b = meanOf(s.unb);
    return [
      { label: 'średnie odchylenie ze szczytu (przez n)', text: `${fmtFixed(a, 2)} ms`, value: a, tag: 'srednia', strong: true },
      { label: 'średnie odchylenie przez n − 1', text: `${fmtFixed(b, 2)} ms`, value: b },
      { label: 'prawdziwe odchylenie', text: `${fmtFixed(TRUE_SD, 2)} ms`, value: TRUE_SD, tag: 'prawda' },
      { label: 'liczba prób', text: fmtInt(s.reps), value: s.reps },
    ];
  },
  actions: [
    {
      id: 'proby',
      label: `kolejne ${fmtInt(REPS)} prób`,
      *run(start, env) {
        const r = biasRun(start.n, start.reps + REPS, env.rng(STREAM_BIAS));
        return { ...start, reps: start.reps + REPS, mle: r.mle, unb: r.unb };
      },
    },
  ],
};

/** Średnie odchylenie ze szczytu bez losowania: 2 × c4(n) × pierwiastek z ((n − 1) / n) — do tekstów. */
function expectedMleSd(n: number): number {
  const c4 = Math.sqrt(2 / (n - 1)) * Math.exp(logGamma(n / 2) - logGamma((n - 1) / 2));
  return TRUE_SD * c4 * Math.sqrt((n - 1) / n);
}
/** Średnie odchylenie z dzieleniem przez n − 1 bez losowania: 2 × c4(n). */
const expectedUnbSd = (n: number): number => expectedMleSd(n) / Math.sqrt((n - 1) / n);

export const traps: Trap[] = [
  {
    id: 'szansa-parametru',
    title: 'Wiarygodność to szansa, że parametr jest prawdziwy',
    claim: `„Przy średniej ${fmtNum(meanOf(DATA), 1)} ms log-wiarygodność jest największa, więc średnia ${fmtNum(meanOf(DATA), 1)} ms jest najbardziej prawdopodobna.”`,
    body: `Wiarygodność mówi, jak prawdopodobne są **dane**, gdyby kandydat był prawdą. To ocena kandydata, a nie szansa, że kandydat jest prawdą. O szansie samego parametru mówi dopiero podejście bayesowskie, które dokłada przekonanie wstępne (lekcja 6.12). Przykład: ${sesji(ZERO.n)} na nowym Tarasie bez awarii. Szczyt wiarygodności leży w ${pct1(0)}, a nikt rozsądny nie twierdzi, że odsetek awarii „najpewniej wynosi zero”. Dane zgadzają się też z kilkoma procentami.`,
    watch: `Ustaw zero awarii. Odczytaj szczyt i przedział kandydatów mniej niż ${fmtNum(DROP, 2)} pod szczytem. Potem dodawaj awarie i patrz, jak szczyt przesuwa się do „awarie / ${fmtInt(ZERO.n)}”.`,
    demo: zeroDemo,
    fix: { lessonId: '6.12', text: 'Podejście bayesowskie: szansa parametru z przekonaniem wstępnym' },
  },
  {
    id: 'bez-wad',
    title: 'Szczyt jest zawsze bez wad',
    claim: '„To metoda największej wiarygodności, więc daje najlepsze oszacowanie.”',
    body: `Szczyt bywa obciążony przy małych próbach. Odchylenie ze szczytu dzieli przez liczbę sesji, a nie przez n − 1 (lekcja 1.5), więc średnio zaniża rozrzut. Przy ${przy(5)} średnio wychodzi ok. ${fmtFixed(expectedMleSd(5), 2)} ms zamiast ${fmtFixed(TRUE_SD, 2)}, przy ${przy(10)} — ok. ${fmtFixed(expectedMleSd(10), 2)}, przy ${przy(200)} — ok. ${fmtFixed(expectedMleSd(200), 2)}, praktycznie prawda. Dzielenie przez n − 1 poprawia wariancję, ale samo odchylenie, czyli pierwiastek, nadal wychodzi średnio trochę za małe: przy ${przy(5)} ok. ${fmtFixed(expectedUnbSd(5), 2)} ms. Luka obu wersji znika dopiero przy dużej próbie. To samo przy danych z wartościami odstającymi: dzwon dopasowany przez szczyt przesuwa się w ich stronę, bo dzwon nie przewiduje dalekich pomiarów. Szczyt to dobry przepis przy dużej próbie i dobrze dobranym rozkładzie; przy małej próbie sprawdzaj obciążenie.`,
    watch: `Przesuwaj liczbę sesji od ${fmtInt(N_VALUES[0])} do ${fmtInt(N_VALUES[N_VALUES.length - 1])} i porównuj przerywaną kreskę (średnia odchyleń ze szczytu) z ciągłą (prawda). Uruchom „kolejne ${fmtInt(REPS)} prób”, żeby sprawdzić, że luka to nie przypadek.`,
    demo: biasDemo,
    fix: { lessonId: '6.4', text: 'Obciążenie a zgodność estymatora' },
  },
];

/** Do testów. */
export const _test = { expectedMleSd, biasView };
