/**
 * Lekcja 8.C4 — pułapki: (1) „sprawdzę trzy miary i pokażę tę, która wyszła” (akcja: światy bez efektu, najmniejsze z trzech p),
 * (2) „drugi raz zawsze lepiej” — efekt uczenia przy zerowym efekcie buildu (te same światy co zadanie 3).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Color, Demo, LabelItem, Trap } from '../../engine/types';
import {
  ALPHA,
  DIRTY_RESULTS,
  LEARN_VALUES,
  LEARN_WORLDS,
  MEASURES,
  MEASURE_IDS,
  N,
  PICK_CHUNK,
  PICK_N,
  PLAYER,
  PICK_SPIKE_SHARE,
  PICK_WORLDS,
  STREAM_LEARN,
  STREAM_PICK,
  learningFor,
  pickWorld,
} from './model';

const CAM = flatCamera(16, 10.8, [0, 0, 0]);
const BASE = -3.4;
const SCALE_MAX = 0.4;
const H = 5;
const hOf = (r: number): number => (Math.min(r, SCALE_MAX) / SCALE_MAX) * H;

/** Słupki odsetków z linią progu 5%. */
function bars(rows: Array<{ key: string; x: number; rate: number | null; name: string; color: Color }>, title: string): ActorSpec[] {
  const items: BlockItem[] = rows.map((r) => {
    const h = Math.max(hOf(r.rate ?? 0), 0.001);
    return { key: r.key, pos: [r.x, BASE + h / 2, 0], size: [1.7, h, 0.1], color: r.color, opacity: r.rate === null ? 0 : 1 };
  });
  const labels: LabelItem[] = rows.flatMap((r) => [
    { key: `${r.key}-v`, pos: [r.x, BASE + hOf(r.rate ?? 0) + 0.35, 0], text: r.rate === null ? '…' : fmtPct(r.rate, 1), style: 'value', anchor: 'center' },
    { key: `${r.key}-n`, pos: [r.x, BASE - 0.5, 0], text: r.name, style: 'normal', anchor: 'center' },
  ]);
  labels.push(
    { key: 'prog', pos: [7.6, BASE + hOf(ALPHA) + 0.3, 0], text: `próg ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'right' },
    { key: 'tytul', pos: [-7.6, 4.9, 0], text: title, style: 'title', anchor: 'left', keepLit: true },
  );
  return [
    { kind: 'blocks', id: 'pulapka-slupki', shape: 'box', items },
    { kind: 'lines', id: 'pulapka-prog', series: [{ key: 'p', points: [[-7.6, BASE + hOf(ALPHA), 0.1], [7.6, BASE + hOf(ALPHA), 0.1]], color: 'ink', width: 2, dashed: true }] },
    { kind: 'labels', id: 'pulapka-podpisy', items: labels },
  ];
}

// ───────────────────────────── pułapka 1 ─────────────────────────────

interface PickState {
  done: number;
  hits: number[];
}
const PICK_NAMES = ['średnia', 'mediana', 'ucinana', 'najmniejsze p'];
const tableLine = (): string => MEASURE_IDS.map((m) => `${MEASURES[m].short}: p = ${fmtFixed(DIRTY_RESULTS[m].pValue, 4)}`).join(' · ');

const pickDemo: Demo<PickState> = {
  intro: `Każdy świat: ${fmtInt(PICK_N)} par bez efektu buildu; w ${fmtPct(PICK_SPIKE_SHARE)} par jeden z dwóch tygodni ma przycięcia. W każdym świecie liczymy trzy testy (losowe odwrócenia znaków) i alarm „najmniejszego z trzech p”.`,
  params: [],
  init: () => ({ done: 0, hits: [0, 0, 0, 0] }),
  view: (s) => {
    const rate = (k: number): number | null => (s.done > 0 ? s.hits[k] / s.done : null);
    const actors = bars(
      PICK_NAMES.map((name, k) => ({ key: `b${k}`, x: -6 + k * 3.4, rate: rate(k), name, color: k === 3 ? 'orange' : 'blueSoft' })),
      s.done > 0 ? `alarmy w ${fmtCountCase(s.done, 'świecie', 'światach')} bez efektu` : 'alarmy w światach bez efektu',
    );
    actors.push({ kind: 'labels', id: 'pulapka-dane', items: [{ key: 'd', pos: [-7.6, 4.1, 0], text: `gracz ${fmtInt(PLAYER + 1)}: ${tableLine()}`, style: 'normal', anchor: 'left' }] });
    return { camera: CAM, actors, caption: s.done > 0 ? `Pomarańczowy słupek: alarm, gdy którakolwiek z trzech miar dała p ≤ ${fmtPct(ALPHA)}.` : 'Uruchom akcję pod sceną.' };
  },
  readouts: (s) => (s.done > 0 ? [{ label: 'alarmy „najmniejsze z trzech p”', text: fmtPct(s.hits[3] / s.done, 1), value: s.hits[3] / s.done, strong: true }] : []),
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(PICK_WORLDS)} światów bez efektu`,
      run: function* (_s, env) {
        const rng = env.rng(STREAM_PICK);
        const hits = [0, 0, 0, 0];
        for (let w = 1; w <= PICK_WORLDS; w++) {
          pickWorld(rng).forEach((a, k) => (hits[k] += a ? 1 : 0));
          if (w % PICK_CHUNK === 0 && w < PICK_WORLDS) yield { done: w, hits: [...hits] };
        }
        return { done: PICK_WORLDS, hits };
      },
    },
  ],
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface LearnState {
  value: number;
  random: boolean;
  fixed: number[];
  rnd: number[];
}

const learnDemo: Demo<LearnState> = {
  intro: `${fmtCount(N, 'para', 'pary', 'par')} na świat, build bez żadnego efektu; jedyna zmiana w czasie to uczenie się trasy. Każde ustawienie to ${fmtInt(LEARN_WORLDS)} światów na tych samych liczbach losowych; test: dokładne odwracanie znaków, miara średnia.`,
  params: [
    { id: 'learn', label: 'efekt uczenia', kind: 'slider', default: LEARN_VALUES[0], values: LEARN_VALUES, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'random', label: 'losowa kolejność buildów', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const r = learningFor(env.seed, () => env.rng(STREAM_LEARN));
    const v = Number(env.params.learn);
    return { value: LEARN_VALUES.includes(v) ? v : LEARN_VALUES[0], random: env.params.random === true, fixed: r.fixed, rnd: r.random };
  },
  view: (s) => {
    const rates = s.random ? s.rnd : s.fixed;
    const actors = bars(
      LEARN_VALUES.map((v, k) => ({ key: `b${k}`, x: -6.6 + k * 2.8, rate: rates[k], name: `${fmtNum(v, 1)} ms`, color: v === s.value ? 'orange' : 'blueSoft' })),
      `alarmy w ${fmtInt(LEARN_WORLDS)} światach bez efektu buildu`,
    );
    return { camera: CAM, actors, caption: s.random ? 'Losowa kolejność: uczenie skraca raz „przed”, raz „po” — znak różnicy znów jest losowy.' : 'Drugi pomiar zawsze później: uczenie skraca zawsze „po”.' };
  },
  readouts: (s) => {
    const k = LEARN_VALUES.indexOf(s.value);
    return [
      { label: 'alarmy przy tym ustawieniu', text: fmtPct((s.random ? s.rnd : s.fixed)[k], 1), value: (s.random ? s.rnd : s.fixed)[k], strong: true },
      { label: s.random ? 'gdyby drugi pomiar był zawsze później' : 'przy losowej kolejności buildów', text: fmtPct((s.random ? s.fixed : s.rnd)[k], 1) },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'trzy-miary',
    title: 'Sprawdzę trzy miary i pokażę tę, która wyszła',
    claim: '„Test permutacyjny działa dla każdej miary, więc wybiorę tę, która najlepiej pasuje do danych”.',
    body: `Każda miara to osobny test z własnym ryzykiem fałszywego alarmu. Kto liczy trzy i raportuje najlepszą, alarmuje, gdy zaalarmuje którykolwiek z trzech — w świecie bez efektu częściej niż w ${fmtPct(ALPHA)} przypadków ([[ogród rozwidlających się ścieżek]]). Na danych z graczem ${fmtInt(PLAYER + 1)} te same różnice dają p od ${fmtFixed(DIRTY_RESULTS.ucinana.pValue, 4)} do ${fmtFixed(DIRTY_RESULTS.srednia.pValue, 4)}, zależnie od miary.`,
    watch: `Uruchom akcję „${fmtInt(PICK_WORLDS)} światów bez efektu” i porównaj pomarańczowy słupek z progiem ${fmtPct(ALPHA)} i z pojedynczymi miarami.`,
    demo: pickDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
  {
    id: 'drugi-raz',
    title: 'Drugi raz zawsze lepiej',
    claim: '„Ci sami gracze, więc wszystko poza buildem jest stałe”.',
    body: 'W porównaniu w czasie drugi pomiar jest zawsze później. Gracze uczą się trasy i mniej eksplorują, więc „po” bywa szybsze bez udziału buildu. Przy braku efektu znak różnicy przestaje być losowy, a odwracanie znaków zakłada, że jest. Lekarstwo: losowa kolejność buildów u testerów (część gra najpierw nowy build) albo grupa bez zmiany.',
    watch: `Przesuwaj suwak efektu uczenia: przy 0 alarmów jest ok. ${fmtPct(ALPHA)}, przy ${fmtNum(LEARN_VALUES[3], 1)} ms kilka razy więcej. Potem włącz „losową kolejność buildów” — odsetek wraca w okolice ${fmtPct(ALPHA)}.`,
    demo: learnDemo,
    fix: { lessonId: '11.4', text: 'Uczenie się użytkowników i inne zagrożenia porównań przed/po' },
  },
];
