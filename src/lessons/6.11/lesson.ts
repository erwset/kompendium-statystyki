/**
 * LEKCJA 6.11 „Dopasować rozkład w minutę: zrównaj średnią i rozrzut” — metoda momentów (dodatek).
 *
 * Układ plików lekcji:
 *   model.ts   — dane kroków (doczyty, udziały), wzory metody momentów, dopasowanie największą wiarygodnością,
 *   scene.ts   — histogram z krzywymi, oś z przerwą dla odstającego doczytu, tabela, legenda,
 *   lesson.ts  — stan, pięć kroków, obraz, animacja kroku 5 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — metoda momentów, moment.
 *
 * Stan = faza + surowe dane (50 doczytów, 400 udziałów) + kształt i skala z suwaków kroku 2.
 * Liczby kroków są stałe (dane przeskalowane do podsumowań ze specyfikacji); żywe są tylko dopasowanie
 * największą wiarygodnością i liczby krzywej przy suwakach.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Env, LiveFormula, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import { gammaDist } from '../../stats/dist';
import {
  BETA,
  DEFAULT_SEED_6_11,
  FIT,
  LOAD_AXIS,
  LOAD_BIN,
  LOAD_MEAN,
  LOAD_SD,
  LOAD_VAR,
  N_LOAD,
  N_USERS,
  OUT,
  OUTLIER,
  SHARE_AXIS,
  SHARE_BIN,
  SHARE_MEAN,
  SHARE_VAR,
  SIM,
  STEP_ORDER,
  TAIL_FIT,
  TAIL_OUT,
  TAIL_TRUE,
  THRESHOLD,
  TRUE_A,
  TRUE_B,
  TRUE_SCALE,
  TRUE_SHAPE,
  OUT_SHOWN,
  loadData,
  mleOf,
  momentsOf,
  rmseOf,
  roundTo,
  shareData,
  stepNo,
  type StepId,
} from './model';
import { L_STEPS, doczytow, f2, f3, pct1, pomiarow, scene, sec, table, term, uzytkownikow, yLoad, yShare, type Look } from './scene';
import { betaDist } from '../../stats/dist';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** 50 doczytów (s). */
  load: Float64Array;
  /** 400 udziałów ukończonych zadań. */
  share: Float64Array;
  /** Kształt i skala z suwaków kroku 2. */
  shape: number;
  scale: number;
}

export const PREDICT_BETTER = '6.11-p-blizej';

/** Wartości domyślne suwaków kroku 2 = wynik metody momentów (zaokrąglony jak w tekście). */
export const SHAPE_DEFAULT = roundTo(FIT.shape, 2);
export const SCALE_DEFAULT = roundTo(FIT.scale, 3);

function setup(env: Env): State {
  return { phase: 'pytanie', load: loadData(env), share: shareData(env), shape: SHAPE_DEFAULT, scale: SCALE_DEFAULT };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));

// ───────────────────────────── obraz ─────────────────────────────

const LOAD_TITLE = 'czas doczytu przy wejściu do Tunelu (s)';
const SHARE_TITLE = 'udział ukończonych zadań użytkownika';

/** Komórka „dane / krzywa” z wyróżnieniem zgodnych. */
function pairRow(header: string, data: number, curve: number | null, d: number, tag: string): { header: string; cells: Array<{ text: string; strong?: boolean; tag?: string }> } {
  const same = curve !== null && fmtFixed(data, d) === fmtFixed(curve, d);
  return { header, cells: [{ text: fmtFixed(data, d), strong: same, tag: 'dane' }, { text: curve === null ? '—' : fmtFixed(curve, d), strong: same, tag }] };
}

function loadTable(s: State, curve: { shape: number; scale: number } | null): Look['table'] {
  const m = momentsOf(s.load);
  return table('Doczyty: dane i krzywa', ['dane', 'krzywa'], [
    pairRow('średnia (s)', m.mean, curve ? curve.shape * curve.scale : null, 2, 'krzywa'),
    pairRow('wariancja (s²)', m.variance, curve ? curve.shape * curve.scale * curve.scale : null, 2, 'krzywa'),
  ]);
}

function caption(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'przepis':
      return `Niebieskie słupki: ${doczytow(N_LOAD)} przy wejściu do Tunelu, koszyki po ${fmtFixed(LOAD_BIN, 2)} s.`;
    case 'gamma':
      return 'Pomarańczowa krzywa: gamma z suwaków. Cienka przerywana: prawdziwy rozkład doczytów.';
    case 'beta':
      return `Niebieskie słupki: udziały ukończonych zadań ${fmtInt(N_USERS)} użytkowników. Pomarańczowa krzywa: beta z metody momentów.`;
    case 'porownanie':
      return 'Pomarańczowa: metoda momentów. Szara przerywana: największa wiarygodność. Cienka przerywana: prawda.';
    default:
      return `Pomarańczowy klocek za przerwą osi: jeden zerwany doczyt ${sec(OUTLIER, 0)}. Krzywe dopasowane do ${pomiarow(N_LOAD + 1)}.`;
  }
}

function loadLook(s: State, extra: Partial<Look>): Look {
  return { kind: 'czas', data: s.load, axis: LOAD_AXIS, bin: LOAD_BIN, axisTitle: LOAD_TITLE, outlier: null, curves: {}, yMax: yLoad(s.load), table: loadTable(s, null), caption: caption(s), ...extra };
}

function compareTable(s: State): Look['table'] {
  const ml = mleOf(s.load).clean;
  return table('Kształt i skala', ['momenty', 'wiarygodność', 'prawda'], [
    { header: 'kształt', cells: [{ text: f2(FIT.shape), tag: 'krzywa' }, { text: f2(ml.shape), tag: 'mle' }, { text: f2(TRUE_SHAPE), tag: 'prawda' }] },
    { header: 'skala (s)', cells: [{ text: f3(FIT.scale), tag: 'krzywa' }, { text: f3(ml.scale), tag: 'mle' }, { text: f3(TRUE_SCALE), tag: 'prawda' }] },
  ]);
}

function outTable(): Look['table'] {
  return table('Bez i z zerwanym doczytem', [doczytow(N_LOAD), `+ ${sec(OUTLIER, 0)}`], [
    { header: 'średnia (s)', cells: [{ text: f2(LOAD_MEAN) }, { text: fmtFixed(OUT_SHOWN.mean, 3), tag: 'odstajacy' }] },
    { header: 'wariancja (s²)', cells: [{ text: f2(LOAD_VAR) }, { text: f2(OUT_SHOWN.variance), tag: 'odstajacy', strong: true }] },
    { header: 'kształt', cells: [{ text: f2(FIT.shape) }, { text: f2(OUT_SHOWN.shape), tag: 'krzywa', strong: true }] },
    { header: `szansa > ${fmtInt(THRESHOLD)} s`, cells: [{ text: pct1(TAIL_FIT.over) }, { text: pct1(TAIL_OUT.over), tag: 'krzywa' }] },
  ]);
}

function outLook(s: State, t = 1): Look {
  const ml = mleOf(s.load);
  const p = ease(phase(t, 0.45, 1));
  const g = (a: { shape: number; scale: number }, b: { shape: number; scale: number }) => gammaDist(lerp(a.shape, b.shape, p), lerp(a.scale, b.scale, p));
  return loadLook(s, {
    outlier: OUTLIER,
    split: ease(phase(t, 0, 0.35)),
    outlierOpacity: phase(t, 0.25, 0.45),
    curves: { prawda: gammaDist(TRUE_SHAPE, TRUE_SCALE), mle: g(ml.clean, ml.out), fit: g(FIT, OUT) },
    table: outTable(),
  });
}

function sceneOf(s: State): SceneSpec {
  const truth = gammaDist(TRUE_SHAPE, TRUE_SCALE);
  switch (s.phase) {
    case 'pytanie':
    case 'przepis':
      return scene(L_STEPS, loadLook(s, {}));
    case 'gamma':
      return scene(L_STEPS, loadLook(s, { fitLegend: 'pomarańczowa linia: gamma z suwaków', curves: { prawda: truth, fit: gammaDist(s.shape, s.scale) }, table: loadTable(s, { shape: s.shape, scale: s.scale }) }));
    case 'beta': {
      const m = momentsOf(s.share);
      const b = BETA;
      const curveMean = b.a / (b.a + b.b);
      const curveVar = (curveMean * (1 - curveMean)) / (b.a + b.b + 1);
      return scene(L_STEPS, {
        kind: 'udzial',
        data: s.share,
        axis: SHARE_AXIS,
        bin: SHARE_BIN,
        axisTitle: SHARE_TITLE,
        outlier: null,
        curves: { prawda: betaDist(TRUE_A, TRUE_B), fit: betaDist(b.a, b.b) },
        yMax: yShare(s.share),
        table: table('Udziały: dane i krzywa', ['dane', 'krzywa'], [pairRow('średnia', m.mean, curveMean, 2, 'krzywa'), pairRow('wariancja', m.variance, curveVar, 3, 'krzywa')]),
        caption: caption(s),
      });
    }
    case 'porownanie':
      return scene(L_STEPS, loadLook(s, { curves: { prawda: truth, mle: gammaDist(mleOf(s.load).clean.shape, mleOf(s.load).clean.scale), fit: gammaDist(FIT.shape, FIT.scale) }, table: compareTable(s) }));
    default:
      return scene(L_STEPS, outLook(s));
  }
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Krok 5: oś się rozcina, wpada zerwany doczyt, krzywe przechodzą do nowych dopasowań. */
function outlierFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return scene(L_STEPS, outLook(next, t));
}

// ───────────────────────────── wzory ─────────────────────────────

const nLoad = term('liczba doczytów', N_LOAD, fmtInt(N_LOAD));
const meanT = term('średnia', LOAD_MEAN, f2(LOAD_MEAN), 'dane');
const varT = term('wariancja', LOAD_VAR, f2(LOAD_VAR), 'dane');
const scaleT = term('skala', roundTo(FIT.scale, 3), f3(FIT.scale), 'krzywa');

function dataFormulas(s: State): LiveFormula[] {
  const m = momentsOf(s.load);
  const sum = m.mean * N_LOAD;
  const sq = m.variance * N_LOAD;
  return [
    { result: term('średnia (s)', sum / N_LOAD, f2(m.mean), 'dane'), expr: [term('suma doczytów (s)', roundTo(sum, 1), fmtFixed(sum, 1), 'dane'), '/', nLoad] },
    {
      result: term('wariancja (s²)', sq / N_LOAD, f2(m.variance), 'dane'),
      expr: [term('suma kwadratów odległości od średniej (s²)', roundTo(sq, 1), fmtFixed(sq, 1), 'dane'), '/', nLoad],
      note: 'Dzielimy przez liczbę doczytów — tak liczy się moment.',
    },
  ];
}

function fitFormulas(s: State): LiveFormula[] {
  const shp = term('kształt', s.shape, f2(s.shape), 'krzywa');
  const scl = term('skala', s.scale, f3(s.scale), 'krzywa');
  return [
    { result: term('skala (s)', LOAD_VAR / LOAD_MEAN, f3(FIT.scale), 'krzywa'), expr: [varT, '/', meanT] },
    { result: term('kształt', LOAD_MEAN / roundTo(FIT.scale, 3), f2(LOAD_MEAN / roundTo(FIT.scale, 3)), 'krzywa'), expr: [meanT, '/', scaleT] },
    { result: term('średnia krzywej z suwaków (s)', s.shape * s.scale, f2(s.shape * s.scale), 'krzywa'), expr: [shp, '×', scl] },
    { result: term('wariancja krzywej z suwaków (s²)', s.shape * s.scale * s.scale, f2(s.shape * s.scale * s.scale), 'krzywa'), expr: [shp, '×', scl, '×', scl] },
  ];
}

const sm = term('średnia', SHARE_MEAN, f2(SHARE_MEAN), 'dane');
const sv = term('wariancja', SHARE_VAR, f3(SHARE_VAR), 'dane');
const betaFormulas = (): LiveFormula[] => [
  {
    result: term('wspólny czynnik a + b', BETA.sum, fmtFixed(BETA.sum, 2), 'krzywa'),
    expr: [sm, '×', term('(1 − średnia)', 1 - SHARE_MEAN, f2(1 - SHARE_MEAN), 'dane'), '/', sv, '−', term('1', 1, '1')],
  },
  { result: term('a', BETA.a, fmtFixed(BETA.a, 2), 'krzywa'), expr: [sm, '×', term('(a + b)', BETA.sum, fmtFixed(BETA.sum, 2), 'krzywa')] },
  { result: term('b', BETA.b, fmtFixed(BETA.b, 2), 'krzywa'), expr: [term('(1 − średnia)', 1 - SHARE_MEAN, f2(1 - SHARE_MEAN), 'dane'), '×', term('(a + b)', BETA.sum, fmtFixed(BETA.sum, 2), 'krzywa')] },
];

function rmseFormula(name: string, r: { bias: number; spread: number }, tag: string): LiveFormula {
  const b = term('obciążenie', r.bias, f2(r.bias), tag);
  const sp = term('rozrzut', r.spread, f2(r.spread), tag);
  return { result: term(`błąd łączny: ${name}`, rmseOf(r), f2(rmseOf(r)), tag), expr: ['pierwiastek z (', b, '×', b, '+', sp, '×', sp, ')'] };
}

function outFormulas(): LiveFormula[] {
  const o = OUT_SHOWN;
  const mean = term('średnia z odstającym (s)', o.mean, fmtFixed(o.mean, 3), 'odstajacy');
  const v = term('wariancja z odstającym', o.variance, f2(o.variance), 'odstajacy');
  return [
    {
      result: term('średnia z odstającym (s)', OUT.mean, fmtFixed(o.mean, 3), 'odstajacy'),
      expr: ['(', term('liczba czystych doczytów', N_LOAD, fmtInt(N_LOAD)), '×', meanT, '+', term('zerwany doczyt (s)', OUTLIER, fmtInt(OUTLIER), 'odstajacy'), ')', '/', term('liczba doczytów z zerwanym', N_LOAD + 1, fmtInt(N_LOAD + 1))],
    },
    { result: term('wariancja z odstającym (s²)', o.sq - o.mean * o.mean, f2(o.variance), 'odstajacy'), expr: [term('średni kwadrat (s²)', o.sq, fmtFixed(o.sq, 3), 'odstajacy'), '−', mean, '×', mean] },
    { result: term('kształt z odstającym', (o.mean * o.mean) / o.variance, f2(o.shape), 'krzywa'), expr: [mean, '×', mean, '/', v] },
    { result: term('skala z odstającym (s)', o.variance / o.mean, f2(o.scale), 'krzywa'), expr: [v, '/', mean] },
  ];
}

// ───────────────────────────── predykcja ─────────────────────────────

const MOM_RMSE = rmseOf(SIM.mom);
const MLE_RMSE = rmseOf(SIM.mle);
const simTail = `W ${fmtInt(SIM.trials)} próbach po ${doczytow(N_LOAD)} błąd łączny kształtu wyszedł ${f2(MOM_RMSE)} dla metody momentów i ${f2(MLE_RMSE)} dla największej wiarygodności.`;

const predictBetter: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BETTER,
  title: 'Który przepis trafia bliżej',
  prompt: `Oba przepisy dopasowują gammę do tych samych ${doczytow(N_LOAD)}. **Który zwykle trafia bliżej prawdziwego kształtu, gdy powtórzymy to na wielu nowych zestawach po ${doczytow(N_LOAD)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'momenty', text: 'metoda momentów' },
      { id: 'wiarygodnosc', text: 'największa wiarygodność' },
      { id: 'tak-samo', text: 'tak samo — oba dopasowania pasują do danych' },
    ],
  },
  hints: [
    'Metoda momentów korzysta tylko ze średniej i wariancji. Czy w danych jest coś więcej?',
    'Największa wiarygodność patrzy na każdy pomiar z osobna (lekcja 6.10), także na to, ile doczytów jest bardzo krótkich.',
    'Przepis, który wykorzystuje więcej informacji z danych, zwykle ma mniejszy rozrzut w wielu próbach — ale tylko trochę mniejszy, gdy dane są czyste.',
  ],
  explanation: `Największa wiarygodność, choć niewiele. ${simTail}`,
  reveal(answer) {
    const truthText = `największa wiarygodność: błąd łączny ${f2(MLE_RMSE)} wobec ${f2(MOM_RMSE)}`;
    if (answer === 'wiarygodnosc') return { truthText, verdict: 'trafione', comment: `Tak. ${simTail} Różnica jest niewielka, bo dane są czyste.` };
    if (answer === 'tak-samo')
      return { truthText, verdict: 'blisko', comment: `Prawie: różnica jest mała. ${simTail} Oba dopasowania „pasują do danych”, ale każde inaczej — momenty patrzą tylko na średnią i wariancję.` };
    return { truthText, verdict: 'daleko', comment: `${simTail} Metoda momentów wyrzuca część informacji: liczy tylko średnią i wariancję, więc jej oszacowanie skacze między próbami bardziej.` };
  },
  samples: { correct: 'wiarygodnosc', wrong: 'momenty' },
};

// ───────────────────────────── kroki ─────────────────────────────

const varRatio = OUT_SHOWN.variance / LOAD_VAR;
/** Średni kwadrat 50 czystych doczytów: wariancja + średnia² (z dwoma miejscami, jak na ekranie). */
const CLEAN_SQ = roundTo(LOAD_VAR + LOAD_MEAN * LOAD_MEAN, 2);

const steps: Array<Step<State>> = [
  {
    id: 'przepis',
    title: 'Przepis',
    what: (s) => {
      const m = momentsOf(s.load);
      return `Z karty rozkładu gamma (lekcja 3.11) bierzemy dwa wzory: średnia = kształt × skala, odchylenie = pierwiastek z kształtu × skala. Po podniesieniu drugiego do kwadratu: [[wariancja]] = kształt × skala². Te same dwie liczby liczymy z danych: średnia = suma / liczba = ${fmtFixed(m.mean * N_LOAD, 1)} / ${fmtInt(N_LOAD)} = ${f2(m.mean)} s, wariancja = suma kwadratów odległości od średniej / liczba = ${fmtFixed(m.variance * N_LOAD, 1)} / ${fmtInt(N_LOAD)} = ${f2(m.variance)} s².\n\nPrzepis: średnią rozkładu przyrównujemy do średniej z danych, wariancję rozkładu — do wariancji z danych, i rozwiązujemy dwa równania na dwa [[parametr|parametry]]. To [[metoda momentów]] (method of moments). Średnia i wariancja to dwa pierwsze [[moment|momenty]] (moments) rozkładu. Moment dzielimy przez liczbę pomiarów, nie przez liczbę − 1; przy ${fmtCountCase(N_LOAD, 'pomiarze', 'pomiarach')} różnica to ${fmtInt(N_LOAD)} / ${fmtInt(N_LOAD - 1)} = ${f2(N_LOAD / (N_LOAD - 1))}, czyli ${fmtPct(N_LOAD / (N_LOAD - 1) - 1)}.`;
    },
    why: `Dwa nieznane parametry i dwa równania: wynik wychodzi z rachunku na kartce, bez wspinaczki po wzgórzu wiarygodności z lekcji 6.10. Krok ${krok('gamma')} rozwiązuje te równania dla doczytów.`,
    formulas: (s) => dataFormulas(s),
    apply: (s) => ({ ...s, phase: 'przepis' }),
  },
  {
    id: 'gamma',
    title: 'Gamma dla doczytów',
    controls: ['ksztalt', 'skala'],
    what: (s) => {
      const cm = s.shape * s.scale;
      const cv = cm * s.scale;
      const okM = f2(cm) === f2(LOAD_MEAN);
      const okV = f2(cv) === f2(LOAD_VAR);
      const status = okM && okV ? 'Przy tych suwakach krzywa ma średnią i wariancję danych.' : okM ? 'Zgadza się średnia, ale wariancja już nie.' : okV ? 'Zgadza się wariancja, ale średnia już nie.' : 'Nie zgadza się ani średnia, ani wariancja.';
      return `Dzielimy wariancję przez średnią: kształt × skala² podzielone przez kształt × skala to sama skala — kształt się skraca. Skala = wariancja / średnia = ${f2(LOAD_VAR)} / ${f2(LOAD_MEAN)} = ${f3(FIT.scale)} s. Potem kształt = średnia / skala = ${f2(LOAD_MEAN)} / ${f3(FIT.scale)} = ${f2(LOAD_MEAN / roundTo(FIT.scale, 3))}; to samo daje średnia² / wariancja = ${f2(LOAD_MEAN * LOAD_MEAN)} / ${f2(LOAD_VAR)} = ${f2(FIT.shape)}.\n\nPomarańczowa krzywa ma kształt i skalę z suwaków: teraz ${f2(s.shape)} i ${f3(s.scale)} s. Cienka przerywana to prawdziwa gamma (kształt ${fmtInt(TRUE_SHAPE)}, skala ${f1s(TRUE_SCALE)}), znana tylko generatorowi. Tabela pokazuje średnią i wariancję krzywej obok danych; pogrubione są zgodne. ${status}`;
    },
    why: `To odpowiedź na pierwszą część pytania: do generatora wpisujemy kształt ${f2(FIT.shape)} i skalę ${f3(FIT.scale)} s. To samo „odwrócenie dwóch wzorów” co w lekcji 3.11, teraz z nazwą. Szansa doczytu dłuższego niż ${fmtInt(THRESHOLD)} s z tej krzywej: ${pct1(TAIL_FIT.over)}, z prawdziwej: ${pct1(TAIL_TRUE.over)}. Krok ${krok('beta')} sprawdza ten sam przepis na innej rodzinie rozkładów.`,
    formulas: (s) => fitFormulas(s),
    apply: (s, env) => ({ ...s, phase: 'gamma', shape: numOr(env.params.ksztalt, SHAPE_DEFAULT), scale: numOr(env.params.skala, SCALE_DEFAULT) }),
  },
  {
    id: 'beta',
    title: 'Beta dla udziałów',
    what: (s) => {
      const m = momentsOf(s.share);
      return `Inne dane: dla każdego z ${uzytkownikow(N_USERS)} liczymy udział ukończonych zadań (każdy ma własny odsetek, jak w lekcji 3.15). Średnia ${f2(m.mean)}, odchylenie ${f2(m.sd)}, więc wariancja = ${f2(m.sd)} × ${f2(m.sd)} = ${f3(m.variance)}. Karta rozkładu beta (lekcja 3.15): średnia = a / (a + b), wariancja = średnia × (1 − średnia) / (a + b + 1).\n\nZ drugiego wzoru wyliczamy wspólny czynnik: a + b = średnia × (1 − średnia) / wariancja − 1 = ${f2(SHARE_MEAN)} × ${f2(1 - SHARE_MEAN)} / ${f3(SHARE_VAR)} − 1 = ${fmtInt(BETA.sum)}. Z pierwszego: a = średnia × (a + b) = ${f2(SHARE_MEAN)} × ${fmtInt(BETA.sum)} = ${fmtInt(BETA.a)}, b = (1 − średnia) × (a + b) = ${f2(1 - SHARE_MEAN)} × ${fmtInt(BETA.sum)} = ${fmtInt(BETA.b)}. Pomarańczowa krzywa beta(${fmtInt(BETA.a)}, ${fmtInt(BETA.b)}) ma dokładnie średnią i wariancję danych. Pokrywa się z przerywaną, bo udziały pochodzą właśnie z takiej bety.`;
    },
    why: `Przepis jest ten sam dla każdej rodziny rozkładów: wzory z karty na średnią i wariancję, przyrównanie do danych, rozwiązanie. Zmienia się tylko algebra. Czy to najlepszy przepis na dopasowanie — sprawdza krok ${krok('porownanie')}.`,
    formulas: () => betaFormulas(),
    apply: (s) => ({ ...s, phase: 'beta' }),
  },
  {
    id: 'porownanie',
    title: 'Momenty a największa wiarygodność',
    predict: predictBetter,
    what: (s) => {
      const ml = mleOf(s.load).clean;
      // odległości od prawdy w setnych, z liczb pokazanych (bez błędów zaokrąglenia przy porównaniu)
      const dm = Math.abs(Math.round(100 * FIT.shape) - 100 * TRUE_SHAPE);
      const dl = Math.abs(Math.round(100 * ml.shape) - 100 * TRUE_SHAPE);
      const here =
        dl < dm
          ? 'W tym zestawie wiarygodność trafiła bliżej prawdziwego kształtu.'
          : dl > dm
            ? 'W tym zestawie metoda momentów trafiła bliżej prawdziwego kształtu — to przypadek jednej próby.'
            : 'W tym zestawie oba przepisy trafiły równie blisko prawdziwego kształtu.';
      return `Wracamy do doczytów. Szara przerywana krzywa to dopasowanie największą wiarygodnością z lekcji 6.10 (wspinaczka po kształcie): kształt ${f2(ml.shape)}, skala ${f3(ml.scale)} s. Metoda momentów dała ${f2(FIT.shape)}, prawda to ${fmtInt(TRUE_SHAPE)}. ${here} O jakości [[estymator|przepisu]] mówi jednak to, jak trafia w wielu próbach (lekcja 6.4).\n\nSymulacja: ${fmtInt(SIM.trials)} razy po ${doczytow(N_LOAD)} z prawdziwej gammy, za każdym razem kształt z obu przepisów. Metoda momentów: średnio ${f2(TRUE_SHAPE + SIM.mom.bias)} (obciążenie ${f2(SIM.mom.bias)}), rozrzut ${f2(SIM.mom.spread)}, [[błąd łączny]] ${f2(MOM_RMSE)}. Największa wiarygodność: średnio ${f2(TRUE_SHAPE + SIM.mle.bias)}, rozrzut ${f2(SIM.mle.spread)}, błąd łączny ${f2(MLE_RMSE)}.`;
    },
    why: `Wiarygodność trafia zwykle trochę bliżej (${f2(MLE_RMSE)} wobec ${f2(MOM_RMSE)}). Metoda momentów to szybki szkic: liczba z kartki albo z jednego zapytania SQL i dobry punkt startu dla wspinaczki z lekcji 6.10. Do raportu — wiarygodność. Krok ${krok('odstajacy')} sprawdza, co z obydwoma przepisami robi jeden zerwany doczyt.`,
    formulas: () => [rmseFormula('metoda momentów', SIM.mom, 'krzywa'), rmseFormula('największa wiarygodność', SIM.mle, 'mle')],
    apply: (s) => ({ ...s, phase: 'porownanie' }),
  },
  {
    id: 'odstajacy',
    title: 'Jeden zerwany doczyt',
    what: (s) => {
      const o = OUT_SHOWN;
      const ml = mleOf(s.load).out;
      const mlTail = gammaDist(ml.shape, ml.scale).sf(THRESHOLD);
      return `Dokładamy jeden doczyt ${sec(OUTLIER, 0)} (zerwane połączenie) — pomarańczowy klocek za przerwą osi. Pozostałe ${pomiarow(N_LOAD)} się nie zmienia. Średnia = (liczba czystych doczytów × ich średnia + zerwany doczyt) / liczba doczytów z zerwanym = (${fmtInt(N_LOAD)} × ${f2(LOAD_MEAN)} + ${fmtInt(OUTLIER)}) / ${fmtInt(N_LOAD + 1)} = ${fmtInt(OUT.sum)} / ${fmtInt(N_LOAD + 1)} = ${fmtFixed(o.mean, 3)} s.\n\nŚredni kwadrat to średnia z kwadratów pomiarów. Dla ${fmtInt(N_LOAD)} czystych doczytów wynosi wariancja + średnia² = ${f2(LOAD_VAR)} + ${f2(LOAD_MEAN)}² = ${f2(CLEAN_SQ)} (to wzór „wariancja = średni kwadrat − średnia²” czytany od drugiej strony). Z zerwanym doczytem: średni kwadrat = (${fmtInt(N_LOAD)} × ${f2(CLEAN_SQ)} + ${fmtInt(OUTLIER)}²) / ${fmtInt(N_LOAD + 1)} = ${fmtInt(N_LOAD * CLEAN_SQ + OUTLIER * OUTLIER)} / ${fmtInt(N_LOAD + 1)} = ${fmtFixed(o.sq, 3)}, a wariancja = średni kwadrat − średnia² = ${fmtFixed(o.sq, 3)} − ${fmtFixed(o.mean2, 3)} = ${f2(o.variance)} s² — ${krotnie(varRatio)} więcej niż ${f2(LOAD_VAR)}.\n\nKształt = ${fmtFixed(o.mean2, 3)} / ${f2(o.variance)} = ${f2(o.shape)} (było ${f2(FIT.shape)}), skala = ${f2(o.variance)} / ${fmtFixed(o.mean, 3)} = ${f2(o.scale)} s. Kształt poniżej 1 zmienia charakter krzywej: najwyżej stoi przy zerze, jakby najczęstszy doczyt trwał „natychmiast”. Szansa doczytu dłuższego niż ${fmtInt(THRESHOLD)} s rośnie z ${pct1(TAIL_FIT.over)} do ${pct1(TAIL_OUT.over)}, p95 z ${sec(TAIL_FIT.p95)} do ${sec(TAIL_OUT.p95)}. Największa wiarygodność na tych samych ${fmtCountCase(N_LOAD + 1, 'pomiarze', 'pomiarach')} daje w tym losowaniu kształt ${f2(ml.shape)} (szara przerywana): psuje się mniej, ale i ona podnosi szansę doczytu ponad ${fmtInt(THRESHOLD)} s do ${pct1(mlTail)}.`;
    },
    why: `Odpowiedź na drugą część pytania: tak, jeden zerwany doczyt na ${fmtInt(N_LOAD + 1)} psuje dopasowanie momentami. Wariancja sumuje kwadraty odległości, a ${sec(OUTLIER, 0)} leży bardzo daleko od średniej. Największa wiarygodność dla gammy patrzy na średnią i na średnią z logarytmów pomiarów, a nie na kwadraty odległości. Logarytm z ${fmtInt(OUTLIER)} to tylko ok. ${fmtFixed(Math.log(OUTLIER), 1)}, więc daleki pomiar waży w niej mniej. Przed metodą momentów przejrzyj dane pod kątem [[wartość odstająca|wartości odstających]] (lekcja 1.6) — zerwanych połączeń nie wpisuje się do generatora ruchu.`,
    formulas: () => outFormulas(),
    apply: (s) => ({ ...s, phase: 'odstajacy' }),
    animate: { duration: 4, lead: `Dokładamy jeden zerwany doczyt ${sec(OUTLIER, 0)} i dopasowujemy krzywe od nowa.`, frame: outlierFrame },
  },
];

function numOr(v: unknown, d: number): number {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? x : d;
}
function f1s(x: number): string {
  return sec(x, 1);
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.11: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.11',
  title: 'Dopasować rozkład w minutę: zrównaj średnią i rozrzut',
  part: 6,
  level: 'dodatek',
  requires: ['3.11', '3.15', '6.10'],
  defaultSeed: DEFAULT_SEED_6_11,
  question: `Generator ruchu do testów obciążeniowych ma losować czasy doczytywania zasobów przy wejściu do Tunelu z rozkładu gamma (lekcja 3.11). Z ${pomiarow(N_LOAD)}: średnia ${sec(LOAD_MEAN)}, [[odchylenie standardowe|odchylenie]] ${sec(LOAD_SD)}. Jaki kształt i jaką skalę wpisać — bez „wspinaczki” po wzgórzu wiarygodności z lekcji 6.10, choćby w arkuszu albo w SQL? I czy jeden zerwany doczyt ${sec(OUTLIER, 0)} może popsuć wynik?`,
  params: [
    { id: 'ksztalt', label: 'Kształt krzywej', kind: 'slider', default: SHAPE_DEFAULT, min: 0.5, max: 6, step: 0.02, format: (v) => f2(v) },
    { id: 'skala', label: 'Skala krzywej', kind: 'slider', default: SCALE_DEFAULT, min: 0.3, max: 2, step: 0.001, format: (v) => sec(v, 3) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
