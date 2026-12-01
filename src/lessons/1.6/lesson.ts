/**
 * LEKCJA 1.6 „Wykres pudełkowy i wartości odstające” — które pomiary odstają i co z nimi zrobić.
 *
 * Układ plików lekcji:
 *   model.ts   — stały zestaw 20 pomiarów (z 1.2), trzy reguły, generator czasów klatki, rundy usuwania,
 *   scene.ts   — słupki w szeregu, wykres pudełkowy, osie wyników z, przenikanie obrazów,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacja kroku 2 (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowanie: 1000 czasów klatki z generatora (uwaga w kroku 9). Kroki 1–8 liczą wszystko
 * ze stałego zestawu FRAMES (w krokach 6–8 z dołożonym pomiarem 45 ms).
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtInt, fmtList, fmtPct, verbFor } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sdPopulation, sum } from '../../stats/describe';
import {
  DEFAULT_RULES,
  DEFAULT_SEED_1_6,
  EXTRA_MS,
  FENCE_K,
  FRAMES,
  FRAMES_PLUS,
  MAD_K,
  MAD_K_DIGITS,
  N_BIG,
  N_SMALL_NOTE,
  ROBUST_THR,
  STEP_ORDER,
  STREAM_BIG,
  Z_THR,
  applyRules,
  bellShare,
  drawFrames,
  maxZ,
  sortOrder,
  stepNo,
  worldShare,
  type Rules,
  type StepId,
} from './model';
import { STEPS_VIEW, Y_MAX, barX, boxScene, cachedView, crossfade, fx, ms, num, pomiarow, pomiarowGen, type SceneData, type Stage, type ZRow } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** 1000 czasów klatki z generatora świata (krok 9: te same reguły na długim ogonie). */
  big: number[];
}

export const PREDICT_Z = '1.6-p-z';

function setup(env: Env): State {
  return { phase: 'pytanie', big: drawFrames(env.rng(STREAM_BIG), N_BIG) };
}

// ───────────────────────────── liczby kroków ─────────────────────────────

const N = FRAMES.length;
const N2 = FRAMES_PLUS.length;
const R20: Rules = applyRules(FRAMES);
const R21: Rules = applyRules(FRAMES_PLUS);
const ORDER20 = sortOrder(FRAMES);
const ORDER21 = sortOrder(FRAMES_PLUS);
const rankOf = (order: number[]): number[] => {
  const out = new Array<number>(order.length);
  order.forEach((i, k) => (out[i] = k + 1));
  return out;
};
const RANK20 = rankOf(ORDER20);
const RANK21 = rankOf(ORDER21);
const SORTED = ORDER20.map((i) => FRAMES[i]);
const MIN = SORTED[0];
const MAX = SORTED[N - 1];
const SUM20 = sum(FRAMES);
const SUM21 = sum(FRAMES_PLUS);
const IQR20 = R20.q3 - R20.q1;
const IQR21 = R21.q3 - R21.q1;
/** Wartości wskazane przez regułę, rosnąco. */
const flaggedValues = (values: readonly number[], flags: readonly boolean[]): number[] => values.filter((_, i) => flags[i]).sort((a, b) => a - b);
const OUT20 = flaggedValues(FRAMES, R20.byIqr);
const OUT21 = flaggedValues(FRAMES_PLUS, R21.byIqr);
/** „34 i 41 ms”; pusta lista — „nikogo”. */
const msList = (xs: readonly number[], none = 'nikt'): string => (xs.length === 0 ? none : `${fmtList(xs.map((x) => num(x)))} ms`);
const idx20 = (v: number): number => FRAMES.indexOf(v);
const idx21 = (v: number): number => FRAMES_PLUS.indexOf(v);
/** Trzy największe pomiary zestawu 20: TOP[0] największy. */
const TOP = [...SORTED].reverse().slice(0, 3);
const Z20 = (v: number): number => R20.z[idx20(v)];
const Z21 = (v: number): number => R21.z[idx21(v)];
const RZ20 = (v: number): number => R20.rz[idx20(v)];
const RZ21 = (v: number): number => R21.rz[idx21(v)];
/** Średnia i odchylenie na ekranie (dwa miejsca) — z nich liczone są rachunki w tekstach. */
const MEAN20 = R20.mean;
const SD20 = R20.sd;
const MEAN21 = R21.mean;
const SD21 = R21.sd;
const KTXT = fx(MAD_K, MAD_K_DIGITS);
const SCALE20 = R20.scale;
const SCALE21 = R21.scale;
const NO_OUT = FRAMES.filter((_, i) => !R20.byIqr[i]);
const SD_NO_OUT = sdPopulation(NO_OUT);
const BELL = bellShare();
const krok = (id: StepId): string => fmtInt(stepNo(id));
const z2 = (x: number): string => fx(x, 2);

// ───────────────────────────── obraz ─────────────────────────────

const V = STEPS_VIEW;
const X_LOG = 'numer pomiaru w kolejności zapisu';
const TITLE20 = `${pomiarow(N)} czasu klatki z Areny`;
const TITLE21 = `${pomiarow(N2)}: dochodzi ${ms(EXTRA_MS)}`;
const keys = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${i}`);
const zRow = (title: string, scores: ArrayLike<number>, thr: number): ZRow => ({ title, scores, thr, domain: [-4, 8], labelTop: 3 });

const DECISION_TABLE: OverlaySpec = {
  kind: 'table',
  id: 'drogi',
  placement: 'bottom',
  columns: ['co ustaliłeś', 'co zrobić', 'co zapisać'],
  rows: [
    { header: 'błąd pomiaru', cells: [{ text: 'wartość niemożliwa: 0 ms, czas ujemny' }, { text: 'usuń', strong: true }, { text: 'ile usunięto' }] },
    { header: 'nie ta populacja', cells: [{ text: 'bot, tester, sesja serwisowa' }, { text: 'wyklucz według reguły', strong: true }, { text: 'regułę, zanim spojrzysz na wartości' }] },
    { header: 'prawdziwy gracz', cells: [{ text: 'słaby sprzęt, zatłoczona Arena' }, { text: 'zostaw', strong: true }, { text: 'wynik z nim i bez niego' }] },
  ],
};

const SUMMARY_TABLE: OverlaySpec = {
  kind: 'table',
  id: 'reguly',
  placement: 'bottom',
  columns: ['reguła', pomiarow(N), `z pomiarem ${ms(EXTRA_MS)}`],
  rows: [
    { header: `${num(FENCE_K)} × IQR`, cells: [{ text: msList(OUT20) }, { text: msList(OUT21) }] },
    { header: `wynik z, próg ${num(Z_THR)}`, cells: [{ text: msList(flaggedValues(FRAMES, R20.byZ)) }, { text: msList(flaggedValues(FRAMES_PLUS, R21.byZ)), strong: true }] },
    { header: `odporny wynik z, próg ${num(ROBUST_THR)}`, cells: [{ text: msList(flaggedValues(FRAMES, R20.byRobust)) }, { text: msList(flaggedValues(FRAMES_PLUS, R21.byRobust)) }] },
  ],
};

function data20(stage: Stage, order: 'zapis' | 'szereg', extra: Partial<SceneData> = {}): SceneData {
  return {
    values: FRAMES,
    keys: keys(N),
    places: order === 'zapis' ? FRAMES.map((_, i) => i + 1) : RANK20,
    xTitle: order === 'zapis' ? X_LOG : 'miejsce w szeregu',
    rules: R20,
    stage,
    log: false,
    yMax: Y_MAX,
    rows: [],
    title: TITLE20,
    caption: '',
    outlierLabels: true,
    ...extra,
  };
}

function data21(extra: Partial<SceneData> = {}): SceneData {
  return { ...data20(3, 'szereg'), values: FRAMES_PLUS, keys: keys(N2), places: RANK21, rules: R21, title: TITLE21, ...extra };
}

function viewRaw(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return boxScene(V, data20(0, 'zapis', { caption: 'Słupki w kolejności, w jakiej pomiary trafiły do logu. Wysokość słupka to czas klatki.' }));
    case 'szereg':
      return boxScene(V, data20(0, 'szereg', { caption: 'Te same słupki ustawione od najkrótszej do najdłuższej klatki.' }));
    case 'pudelko':
      return boxScene(V, data20(1, 'szereg', { caption: 'Niebieski prostokąt z prawej: pudełko od p25 do p75. Przerywana kreska w pudełku: mediana.' }));
    case 'plotki':
      return boxScene(V, data20(2, 'szereg', { caption: 'Ciągłe linie od pudełka to wąsy. Cienkie przerywane linie to płotki.' }));
    case 'poza':
      return boxScene(V, data20(3, 'szereg', { caption: 'Pomarańczowe słupki i kropki: pomiary za płotkami.' }));
    case 'wynikz':
      return boxScene(V, data20(3, 'szereg', { rows: [zRow(`wynik z (pas: dalej niż ${num(Z_THR)} od zera)`, R20.z, Z_THR)], caption: 'Pod wykresem: wynik z każdego pomiaru. Kropka w pomarańczowym pasie przekracza próg.' }));
    case 'maskowanie':
      return boxScene(V, data21({ rows: [zRow(`wynik z (pas: dalej niż ${num(Z_THR)} od zera)`, R21.z, Z_THR)], caption: `Doszedł słupek ${ms(EXTRA_MS)}. Kropki wyniku z w pomarańczowym pasie: ${fmtInt(R21.count.z)}.` }));
    case 'odporny':
      return boxScene(V, data21({ rows: [zRow(`odporny wynik z (pas: dalej niż ${num(ROBUST_THR)} od zera)`, R21.rz, ROBUST_THR)], caption: `Pod wykresem: odporny wynik z. Kropki w pomarańczowym pasie: ${fmtInt(R21.count.robust)}.` }));
    case 'decyzja':
      return boxScene(V, data21({ overlays: [DECISION_TABLE], caption: 'Tabela: trzy drogi dla pomiaru wskazanego przez regułę.' }));
    case 'odpowiedz':
      return boxScene(V, data20(3, 'szereg', { overlays: [SUMMARY_TABLE], caption: 'Tabela: kogo wskazuje każda z trzech reguł.' }));
  }
}

const view = cachedView((s: State, _env: Env) => viewRaw(s));

/** Krok 2: słupki ze środkowej połowy zsuwają się do pudełka (znaczniki na ich szczytach), potem pojawia się pudełko. */
function slideFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const base = crossfade(view(prev, env), view(next, env), phaseOf(t, 0.6, 1));
  const f = V.frame;
  const yAt = (v: number): number => f.y0 + (v / Y_MAX) * (f.y1 - f.y0);
  const mid = FRAMES.map((v, i) => ({ v, i })).filter((o) => o.v >= R20.q1 && o.v <= R20.q3);
  const pMove = phaseOf(t, 0.12, 0.6);
  const alpha = phaseOf(t, 0, 0.12) * (1 - phaseOf(t, 0.65, 1));
  const items: BlockItem[] = mid.map((o, k) => {
    const x0 = barX(V, N, RANK20[o.i]);
    const x1 = V.boxX + (mid.length > 1 ? k / (mid.length - 1) - 0.5 : 0) * V.boxW * 0.8;
    return { key: `zs${o.i}`, pos: [x0 + (x1 - x0) * pMove, yAt(o.v), 0.35], size: [0.4, 0.14, 0.2], color: 'blue', opacity: alpha, tags: ['pudelko'] };
  });
  return { ...base, actors: base.actors.map((a) => (a.kind === 'blocks' && a.id === 'zsuw' ? { ...a, items } : a)) };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const t4 = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, num(value), tag);
const t2 = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, z2(value), tag);
const nTerm = (n: number): FormulaTerm => term('liczba pomiarów', n, fmtInt(n), 'pomiary');

const iqrFormula = (r: Rules): LiveFormula => ({ result: t4('IQR (wysokość pudełka)', r.q3 - r.q1, 'pudelko'), expr: [t4('p75', r.q3, 'pudelko'), '−', t4('p25', r.q1, 'pudelko')] });
const fenceFormulas = (r: Rules): LiveFormula[] => [
  { result: t4('górny płotek', r.fenceHi, 'plotek'), expr: [t4('p75', r.q3, 'pudelko'), '+', t4('mnożnik', FENCE_K), '×', t4('IQR', r.q3 - r.q1, 'pudelko')] },
  { result: t4('dolny płotek', r.fenceLo, 'plotek'), expr: [t4('p25', r.q1, 'pudelko'), '−', t4('mnożnik', FENCE_K), '×', t4('IQR', r.q3 - r.q1, 'pudelko')] },
];
/** wynik z = (wartość − średnia) / odchylenie */
const zFormula = (v: number, m: number, sd: number, z: number): LiveFormula => ({
  result: t2(`wynik z dla ${ms(v)}`, z, z > Z_THR ? 'ponad-prog' : 'pod-progiem'),
  expr: ['(', t4('wartość', v), '−', t2('średnia', m), ')', '/', t2('odchylenie', sd)],
});
/** skala = 1,4826 × MAD */
const scaleFormula = (r: Rules): LiveFormula => ({ result: term('skala odporna', r.scale, fx(r.scale, MAD_K_DIGITS)), expr: [term('stała', MAD_K, KTXT), '×', t4('MAD', r.mad)] });
/** odporny wynik z = (wartość − mediana) / skala */
const rzFormula = (v: number, r: Rules, rz: number): LiveFormula => ({
  result: t2(`odporny wynik z dla ${ms(v)}`, rz, rz > ROBUST_THR ? 'ponad-prog' : 'pod-progiem'),
  expr: ['(', t4('wartość', v), '−', t4('mediana', r.center, 'mediana'), ')', '/', term('skala odporna', r.scale, fx(r.scale, MAD_K_DIGITS))],
});

// ───────────────────────────── predykcja ─────────────────────────────

const ZTOP = Z20(MAX);

const predictZ: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_Z,
  title: `ile odchyleń dzieli ${ms(MAX)} od średniej`,
  prompt: `Odchylenie standardowe to typowa odległość pomiaru od średniej (lekcja 1.4). Najdłuższa klatka trwa ${ms(MAX)}.\n\n**Ile odchyleń standardowych nad średnią leży ten pomiar?** Oceń z wykresu, zanim policzysz.`,
  input: { type: 'slider', min: 0, max: 8, step: 0.1, format: (v) => `${fx(v, 1)} odchylenia` },
  hints: [
    'Odchylenie liczy się ze wszystkich pomiarów — także z tych dwóch najwyższych słupków.',
    `Średnia ${pomiarowGen(N)} wynosi ${z2(MEAN20)} ms, odchylenie (przez liczbę pomiarów) ${z2(SD20)} ms. Policz, ile razy odchylenie mieści się w odległości ${ms(MAX)} od średniej.`,
    `Odległość od średniej: ${num(MAX)} − ${z2(MEAN20)} = ${z2(MAX - MEAN20)} ms. Dzielimy przez odchylenie: ${z2(MAX - MEAN20)} / ${z2(SD20)} = ${z2((MAX - MEAN20) / SD20)}.`,
  ],
  explanation: `${ms(MAX)} leży ${z2(ZTOP)} odchylenia nad średnią. Mniej, niż sugeruje wykres, bo dwa najwyższe pomiary same podnoszą odchylenie.`,
  reveal(answer) {
    const a = Number(answer);
    const truthText = `(${num(MAX)} − ${z2(MEAN20)}) / ${z2(SD20)} = ${z2(ZTOP)}`;
    if (Math.abs(a - ZTOP) <= 0.35) return { truthText, verdict: 'trafione', comment: `Tak, ${z2(ZTOP)} odchylenia. Ten pomiar przekracza próg ${num(Z_THR)} tylko odrobinę, choć na wykresie wygląda na bardzo daleki od reszty.` };
    if (a > ZTOP)
      return {
        truthText,
        verdict: Math.abs(a - ZTOP) <= 1 ? 'blisko' : 'daleko',
        comment: `Za dużo. To najczęstsza odpowiedź: „to tak daleko od reszty”. Ale odchylenie liczy się ze wszystkich pomiarów, także z ${fmtList(OUT20.map((v) => num(v)))} ms. Bez nich wynosiłoby ${z2(SD_NO_OUT)} ms, z nimi ${z2(SD20)} ms. Odstające rozdmuchują miarę, którą je mierzymy.`,
      };
    return {
      truthText,
      verdict: Math.abs(a - ZTOP) <= 1 ? 'blisko' : 'daleko',
      comment: `Za mało: ${ms(MAX)} leży ${z2(MAX - MEAN20)} ms nad średnią, a odchylenie to ${z2(SD20)} ms — mieści się w tej odległości ${z2(ZTOP)} raza.`,
    };
  },
  samples: { correct: Math.round(ZTOP * 10) / 10, wrong: 5.5 },
};

// ───────────────────────────── kroki ─────────────────────────────

const outCount = (k: number, verb: [string, string, string]): string => `${verbFor(k, ...verb)} ${pomiarow(k)}`;
const BIG_RULES = DEFAULT_RULES;

const steps: Array<Step<State>> = [
  {
    id: 'szereg',
    title: 'Szereg',
    what: `Przestawiamy ${pomiarow(N)} czasu klatki z Areny od najkrótszej do najdłuższej klatki, tak jak w lekcji 1.2. Najkrótsza trwa ${ms(MIN)}, najdłuższa ${ms(MAX)}. Dwa najwyższe słupki, ${ms(TOP[1])} i ${ms(TOP[0])}, wyraźnie odstają: następny pomiar ma ${ms(TOP[2])}.`,
    why: `Wszystko w tej lekcji czyta się z szeregu: kwartyle, mediana i granice dla podejrzanych pomiarów. Na oko widać dwie [[wartość odstająca|wartości odstające]] (outliers), ale oko nie powie, gdzie kończy się zwykła klatka. Potrzebna jest granica policzona z danych, więc zaczynamy od środka szeregu.`,
    apply: (s) => ({ ...s, phase: 'szereg' }),
  },
  {
    id: 'pudelko',
    title: 'Pudełko',
    what: `Bierzemy kwartyle z lekcji 1.2: p25 = ${fx(R20.q1)} ms, mediana = ${fx(R20.med)} ms, p75 = ${fx(R20.q3)} ms. Słupki od p25 do p75 zsuwają się w prostokąt. To pudełko: mieści środkową połowę pomiarów, ${fmtInt(FRAMES.filter((v) => v >= R20.q1 && v <= R20.q3).length)} z ${fmtInt(N)}. Mediana zostaje w nim przerywaną kreską. Wysokość pudełka to [[rozstęp międzykwartylowy]] (IQR) z lekcji 1.4: ${num(R20.q3)} − ${num(R20.q1)} = ${num(IQR20)} ms. Tak powstaje [[wykres pudełkowy]] (box plot).`,
    why: `Jeden rzut oka mówi, gdzie leży typowa klatka (kreska) i jak szeroko rozkłada się środkowa połowa pomiarów (wysokość pudełka). Skrajne pomiary nie ruszają kwartyli: gdyby ${ms(MAX)} urosło do ${ms(2 * MAX)}, pudełko stałoby w tym samym miejscu. Dlatego z pudełka zbudujemy granice dla podejrzanych pomiarów.`,
    formulas: () => [iqrFormula(R20)],
    apply: (s) => ({ ...s, phase: 'pudelko' }),
    animate: { duration: 3.5, lead: 'Słupki ze środkowej połowy szeregu zsuwają się w jeden prostokąt.', frame: slideFrame },
  },
  {
    id: 'plotki',
    title: 'Płotki i wąsy',
    what: `Od brzegów pudełka odmierzamy w górę i w dół po ${num(FENCE_K)} × IQR i stawiamy tam [[płotek|płotki]] (fences). Górny płotek = p75 + ${num(FENCE_K)} × IQR = ${num(R20.q3)} + ${num(FENCE_K)} × ${num(IQR20)} = ${num(R20.fenceHi)} ms. Dolny płotek = p25 − ${num(FENCE_K)} × IQR = ${num(R20.q1)} − ${num(FENCE_K * IQR20)} = ${num(R20.fenceLo)} ms. [[wąs|Wąsy]] (whiskers) sięgają od pudełka do najdalszego pomiaru wewnątrz płotków: w górę do ${ms(R20.whiskHi)}, w dół do ${ms(R20.whiskLo)}.`,
    why: `Płotki liczymy z kwartyli, więc skrajne pomiary ich nie przesuną: ani ${ms(MAX)}, ani ${ms(2 * MAX)} nie zmieni górnego płotka. Mnożnik ${num(FENCE_K)} to umowa: przy danych w kształcie dzwonu za płotkami zostaje ok. ${fmtPct(BELL, 1)} pomiarów. Teraz wystarczy sprawdzić, kto stoi za płotkami.`,
    formulas: () => fenceFormulas(R20),
    apply: (s) => ({ ...s, phase: 'plotki' }),
  },
  {
    id: 'poza',
    title: 'Poza płotkami',
    what: (() => {
      const hi = OUT20.filter((v) => v > R20.fenceHi);
      const lo = OUT20.filter((v) => v < R20.fenceLo);
      return `Za górnym płotkiem (${ms(R20.fenceHi)}) ${outCount(hi.length, ['stoi', 'stoją', 'stoi'])}: ${msList(hi)}. Zmieniają się w pomarańczowe kropki nad wąsem. Za dolnym płotkiem (${ms(R20.fenceLo)}) ${lo.length === 0 ? 'nie ma nikogo' : `${outCount(lo.length, ['stoi', 'stoją', 'stoi'])}: ${msList(lo)}`}. Tak działa [[reguła 1,5 × IQR]] (Tukey’s fences): pomiar poza płotkami to kandydat na wartość odstającą.`;
    })(),
    why: `Mamy listę ${fmtCount(OUT20.length, 'kandydata', 'kandydatów', 'kandydatów')} do sprawdzenia, a nie wyrok. Reguła mówi tylko, że te pomiary leżą daleko od środkowej połowy. Nie mówi, skąd się wzięły. Do tego wrócimy w kroku ${krok('decyzja')}, a najpierw sprawdzimy drugą popularną regułę: odległość od średniej.`,
    formulas: () => [
      {
        result: term('odsetek wskazanych (%)', (100 * OUT20.length) / N, num((100 * OUT20.length) / N, 1), 'poza'),
        expr: ['100', '×', term('pomiary poza płotkami', OUT20.length, fmtInt(OUT20.length), 'poza'), '/', nTerm(N)],
      },
    ],
    apply: (s) => ({ ...s, phase: 'poza' }),
  },
  {
    id: 'wynikz',
    title: 'Wynik z',
    predict: predictZ,
    what: `Liczymy, ile odchyleń standardowych dzieli każdy pomiar od średniej. To [[wynik z]] (z-score): wynik z = (wartość − średnia) / odchylenie, odchylenie przez liczbę pomiarów, jak w lekcji 1.4. Średnia wynosi ${z2(MEAN20)} ms, odchylenie ${z2(SD20)} ms. Dla ${ms(TOP[0])}: ${z2(TOP[0] - MEAN20)} / ${z2(SD20)} = ${z2(Z20(TOP[0]))}. Dla ${ms(TOP[1])}: ${z2(TOP[1] - MEAN20)} / ${z2(SD20)} = ${z2(Z20(TOP[1]))}, dla ${ms(TOP[2])}: ${z2(Z20(TOP[2]))}. Pod wykresem każdy pomiar to kropka na osi wyników z, a pomarańczowy pas to wyniki dalej niż ${num(Z_THR)} od zera. Przy progu ${num(Z_THR)} wskazany jest ${msList(flaggedValues(FRAMES, R20.byZ), 'nikt')}.`,
    why: `${ms(TOP[0])} leży tylko ${z2(Z20(TOP[0]))} odchylenia nad średnią, choć na wykresie wygląda na bardzo daleki. Powód: odstające same rozdmuchują odchylenie, którym je mierzymy. Bez ${fmtList(OUT20.map((v) => num(v)))} ms odchylenie wynosiłoby ${z2(SD_NO_OUT)} ms, z nimi wynosi ${z2(SD20)} ms.\n\nWynik z ma też sufit: przy n pomiarach nie przekroczy pierwiastka z (n − 1). Przy ${fmtInt(N_SMALL_NOTE)} pomiarach to ${num(maxZ(N_SMALL_NOTE), 2)}, więc reguła „wynik z ponad ${num(Z_THR)}” nie wskaże nikogo, choćby jeden pomiar był absurdalny. Co się stanie, gdy podejrzanych będzie więcej?`,
    formulas: () => [
      zFormula(TOP[0], MEAN20, SD20, Z20(TOP[0])),
      zFormula(TOP[1], MEAN20, SD20, Z20(TOP[1])),
      { result: t2('największy możliwy wynik z', maxZ(N)), expr: ['pierwiastek z (', nTerm(N), '−', '1', ')'], note: `Przy ${fmtInt(N_SMALL_NOTE)} pomiarach: pierwiastek z ${fmtInt(N_SMALL_NOTE - 1)} = ${num(maxZ(N_SMALL_NOTE), 2)}.` },
    ],
    apply: (s) => ({ ...s, phase: 'wynikz' }),
  },
  {
    id: 'maskowanie',
    title: 'Maskowanie',
    what: (() => {
      const zBy = flaggedValues(FRAMES_PLUS, R21.byZ);
      return `Do szeregu dochodzi trzeci podejrzany pomiar: ${ms(EXTRA_MS)}. Średnia rośnie z ${z2(MEAN20)} do ${z2(MEAN21)} ms, odchylenie z ${z2(SD20)} do ${z2(SD21)} ms. Wynik z dla ${ms(TOP[0])}: (${num(TOP[0])} − ${z2(MEAN21)}) / ${z2(SD21)} = ${z2(Z21(TOP[0]))}, dla ${ms(EXTRA_MS)}: (${num(EXTRA_MS)} − ${z2(MEAN21)}) / ${z2(SD21)} = ${z2(Z21(EXTRA_MS))}. Reguła z progiem ${num(Z_THR)} ${zBy.length === 0 ? 'nie wskazuje już nikogo' : `wskazuje ${msList(zBy)}`}. To [[maskowanie]] (masking): odstające chowają się nawzajem. Pudełko prawie się nie ruszyło: górny płotek przesunął się z ${ms(R20.fenceHi)} na ${ms(R21.fenceHi)}, a reguła ${num(FENCE_K)} × IQR wskazuje ${msList(OUT21)}.`;
    })(),
    why: `Każdy kolejny odstający podnosi i średnią, i odchylenie, więc wszystkie wyglądają na bliższe środka. Im więcej odstających, tym gorzej je widać na średniej i odchyleniu. Potrzebny jest środek i rozrzut, których kilka skrajnych pomiarów nie ruszy: mediana i [[mad|MAD]] z lekcji 1.4.`,
    formulas: () => [
      { result: t2('średnia', MEAN21, 'srednia'), expr: [term('suma wszystkich pomiarów', SUM21, fmtInt(SUM21), 'pomiary'), '/', nTerm(N2)] },
      zFormula(TOP[0], MEAN21, SD21, Z21(TOP[0])),
      zFormula(EXTRA_MS, MEAN21, SD21, Z21(EXTRA_MS)),
    ],
    apply: (s) => ({ ...s, phase: 'maskowanie' }),
  },
  {
    id: 'odporny',
    title: 'Odporny wynik z',
    what: `Zamiast średniej bierzemy medianę, zamiast odchylenia — MAD pomnożone przez ${KTXT}. Dla danych w kształcie dzwonu ${KTXT} × MAD wychodzi mniej więcej tyle samo co odchylenie standardowe (tym dokładniej, im więcej pomiarów), ale kilka skrajnych pomiarów go nie rozdmuchuje. To [[odporny wynik z]] (robust z-score): odporny wynik z = (wartość − mediana) / (${KTXT} × MAD).\n\nBez pomiaru ${ms(EXTRA_MS)}: mediana ${ms(R20.center)}, MAD ${ms(R20.mad)}, skala ${KTXT} × ${num(R20.mad)} = ${fx(SCALE20, MAD_K_DIGITS)}. Dla ${ms(TOP[0])}: ${num(TOP[0] - R20.center)} / ${fx(SCALE20, MAD_K_DIGITS)} = ${z2(RZ20(TOP[0]))}, dla ${ms(TOP[1])}: ${num(TOP[1] - R20.center)} / ${fx(SCALE20, MAD_K_DIGITS)} = ${z2(RZ20(TOP[1]))}, dla ${ms(TOP[2])}: ${z2(RZ20(TOP[2]))}.\n\nZ pomiarem ${ms(EXTRA_MS)} (oś pod wykresem): mediana ${ms(R21.center)}, MAD ${ms(R21.mad)}, skala ${KTXT} × ${num(R21.mad)} = ${fx(SCALE21, MAD_K_DIGITS)}. Dla ${ms(TOP[0])}: ${num(TOP[0] - R21.center)} / ${fx(SCALE21, MAD_K_DIGITS)} = ${z2(RZ21(TOP[0]))}. Próg ${num(ROBUST_THR)} wskazuje ${msList(flaggedValues(FRAMES_PLUS, R21.byRobust))}.`,
    why: `Mediana i MAD liczą się ze środka szeregu, więc kolejny odstający przesuwa je tylko odrobinę: mediana z ${ms(R20.center)} na ${ms(R21.center)}, MAD z ${ms(R20.mad)} na ${ms(R21.mad)}. Tej reguły kilka odstających nie oślepi; wskazuje tych samych kandydatów co płotki. Co z nimi zrobić, to osobna decyzja.`,
    formulas: () => [scaleFormula(R20), rzFormula(TOP[0], R20, RZ20(TOP[0])), scaleFormula(R21), rzFormula(TOP[0], R21, RZ21(TOP[0]))],
    apply: (s) => ({ ...s, phase: 'odporny' }),
  },
  {
    id: 'decyzja',
    title: 'Reguła to nie wyrok',
    what: `Reguła wskazała kandydatów. Zanim cokolwiek z nimi zrobisz, sprawdź źródło pomiaru: sesję, sprzęt, konto, log klienta. Tabela pod wykresem pokazuje trzy drogi. Błąd pomiaru (wartość niemożliwa, na przykład 0 ms albo czas ujemny): usuń i zapisz, ile usunięto. Nie ta populacja (bot, tester, sesja serwisowa): wyklucz według reguły zapisanej z góry, a nie według wartości. Prawdziwy gracz (słaby sprzęt, zatłoczona Arena): zostaw, bo to ogon, który chcesz widzieć, i raportuj wynik z nim i bez niego.`,
    why: `Metoda wskazuje, decyzja wymaga sprawdzenia źródła. Jeśli ${ms(TOP[0])} to gracz na słabym sprzęcie w zatłoczonej Arenie, to właśnie to szarpanie chcesz naprawić. Usunięcie takiego pomiaru poprawia wykres, a nie grę.`,
    apply: (s) => ({ ...s, phase: 'decyzja' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Według reguły ${num(FENCE_K)} × IQR i odpornego wyniku z odstają ${msList(OUT20)}. Wynik z wskazuje tylko ${msList(flaggedValues(FRAMES, R20.byZ))}, a po dojściu ${ms(EXTRA_MS)} — ${(() => {
      const z = flaggedValues(FRAMES_PLUS, R21.byZ);
      return z.length === 0 ? 'nikogo' : msList(z);
    })()}. Tabela pod wykresem zestawia trzy reguły. Zanim cokolwiek usuniesz, sprawdź, z jakich sesji i z jakiego sprzętu są te pomiary.`,
    why: (s) => {
      const r = applyRules(s.big, BIG_RULES);
      return `Jeszcze jedna przestroga. Ta sama reguła ${num(FENCE_K)} × IQR na ${fmtInt(N_BIG)} czasach klatki z generatora świata wskazuje ${pomiarow(r.count.iqr)} (${fmtPct(r.count.iqr / N_BIG, 1)}), choć żaden nie jest błędem: to zwykłe, rzadkie długie klatki z [[długi ogon|długiego ogona]]. W świecie generatora reguła wskazuje ok. ${fmtPct(worldShare(false), 1)} pomiarów, przy dzwonie ok. ${fmtPct(BELL, 1)}. Przy długim ogonie pisz „ogon”, a nie „odstające” — więcej w pierwszej pułapce. Reguły zakładają też jeden garb; co robić, gdy dane mieszają kilka grup, pokazuje lekcja 1.7.`;
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.6',
  title: 'Które pomiary odstają — i co z nimi zrobić?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.2', '1.4'],
  defaultSeed: DEFAULT_SEED_1_6,
  question: `Te same ${pomiarow(N)} czasu klatki z Areny co w lekcji 1.2. Dwa z nich, ${ms(TOP[1])} i ${ms(TOP[0])}, wyglądają podejrzanie. Które pomiary uznać za odstające według reguły, a nie „na oko”? I co dalej: usunąć, wykluczyć, zostawić?`,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów: reguły na zestawie 20 i 21 pomiarów, sumy i wartości z kroków. */
export const STEP_VALUES = { R20, R21, SUM20, SUM21, IQR20, IQR21, TOP, SD_NO_OUT };
