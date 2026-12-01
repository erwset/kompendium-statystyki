/**
 * LEKCJA 1.9 „Standaryzacja” — co było bardziej nietypowe: klatka czy ładowanie?
 *
 * Układ plików lekcji:
 *   model.ts   — stałe zestawy 10 sesji odniesienia, sesja zgłoszona, generatory dużych zbiorów, prawda bez losowania,
 *   scene.ts   — dwie osie z kulkami (tryby: jednostki / odległość od średniej / wynik z), histogramy, przenikanie,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + surowe losowanie: 1000 czasów ładowania z generatora (krok 8). Kroki 1–7 liczą wszystko
 * ze stałych zestawów FRAME i LOAD z model.ts.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { skewness } from '../../stats/describe';
import {
  BELL_Z_TOP,
  DEFAULT_SEED_1_9,
  FLAG_FRAME,
  FLAG_LOAD,
  FRAME,
  LOAD,
  LOAD_Z_TOP,
  N_BIG,
  STREAM_DATA,
  TOP_SHARE,
  Z_ALARM,
  Z_SLIDER,
  bellAboveTruth,
  countAbove,
  countBelow,
  dataForks,
  drawLoads,
  loadAboveTruth,
  stdOf,
} from './model';
import { ROWS, STEP_CAM, clean, crossfade, f1, f2, fadeActor, histPanel, ladowania, num, pct1, rowsScene, sesje, stretchOf, type Mode, type Panel } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export const STEP_ORDER = ['kolumny', 'predykcja', 'przesuniecie', 'rozciagniecie', 'nowa-os', 'odpowiedz', 'jednostki', 'ksztalt'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export type Phase = 'pytanie' | StepId;
const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export interface State {
  phase: Phase;
  /** 1000 czasów ładowania z generatora (s), krok 8. */
  loads: number[];
}

export const PREDICT_ID = '1.9-p-nietypowe';

function setup(env: Env): State {
  return { phase: 'pytanie', loads: drawLoads(N_BIG, dataForks(env.rng(STREAM_DATA)).loads) };
}

// ───────────────────────────── liczby kroków ─────────────────────────────

const [RF, RL] = ROWS;
const Z_F = (FLAG_FRAME - FRAME.mean) / FRAME.sd;
const Z_L = (FLAG_LOAD - LOAD.mean) / LOAD.sd;
const BELOW_F = countBelow(FRAME.values, FLAG_FRAME);
const BELOW_L = countBelow(LOAD.values, FLAG_LOAD);
const N = FRAME.n;
const ms = (x: number): string => `${num(x)} ms`;
const sec = (x: number): string => `${num(x)} s`;
const zList = (z: readonly number[]): string => z.map((v) => f2(clean(v))).join('; ');
const sumZ = (z: readonly number[]): number => clean(z.reduce((a, v) => a + v, 0));
const sumZ2 = (z: readonly number[]): number => z.reduce((a, v) => a + v * v, 0);
const LEFT_HIST_MAX = 20;
const LEFT_BINS = 40;

/** Krok 8: liczby z 1000 ładowań. */
export function shapeInfo(loads: readonly number[]) {
  const st = stdOf(loads);
  const z = Array.from(st.z);
  const above = countAbove(z, Z_ALARM);
  return { mean: st.mean, sd: st.sd, z, above, share: above / loads.length, thrS: st.mean + Z_ALARM * st.sd, skewBefore: skewness(loads), skewAfter: skewness(z), outside: countAbove(loads, LEFT_HIST_MAX) };
}

const thrOf = (env: Env): number => (typeof env.params.prog === 'number' && Number.isFinite(env.params.prog) ? env.params.prog : Z_ALARM);

// ───────────────────────────── obraz ─────────────────────────────

const TITLES: Record<Phase, string> = {
  pytanie: 'Dwie kolumny, dwie jednostki',
  kolumny: 'Średnia każdej kolumny',
  predykcja: 'Odchylenie każdej kolumny',
  przesuniecie: 'Przesunięcie: średnia trafia w zero',
  rozciagniecie: 'Rozciągnięcie: odchylenie ma długość 1',
  'nowa-os': 'Obie kolumny na jednej podziałce',
  odpowiedz: 'Która sesja stoi dalej od średniej?',
  jednostki: 'Próg w wynikach z, zapis w jednostkach',
  ksztalt: `${ladowania(N_BIG)}: przed i po standaryzacji`,
};

const MODE: Record<Exclude<Phase, 'ksztalt'>, Mode> = {
  pytanie: 'raw',
  kolumny: 'raw',
  predykcja: 'raw',
  przesuniecie: 'shift',
  rozciagniecie: 'z',
  'nowa-os': 'z',
  odpowiedz: 'z',
  jednostki: 'z',
};

const CAPTIONS: Record<Exclude<Phase, 'ksztalt'>, string> = {
  pytanie: 'Kulki to sesje odniesienia, pomarańczowa kulka to sesja zgłoszona. Równe wartości stoją jedna na drugiej.',
  kolumny: 'Pionowa kreska w kolorze akcentu: średnia kolumny.',
  predykcja: 'Pozioma klamra od średniej w prawo: jedno odchylenie standardowe.',
  przesuniecie: 'Zero każdej osi stoi teraz pod średnią. Podpisy to odległości od średniej.',
  rozciagniecie: 'Klamra odchylenia w obu kolumnach ma tę samą długość: jedną działkę.',
  'nowa-os': 'Pionowe linie siatki biegną przez obie osie: ta sama podziałka wyników z.',
  odpowiedz: 'Przerywane pomarańczowe kreski: wynik z sesji zgłoszonej w każdej kolumnie.',
  jednostki: 'Przerywana kreska w kolorze akcentu: próg alarmu. Suwak go przesuwa.',
};

function rowsOf(s: State, env: Env, from?: Mode, p?: number): SceneSpec {
  const ph = s.phase as Exclude<Phase, 'ksztalt'>;
  const k = ph === 'pytanie' ? 0 : stepNo(ph);
  return rowsScene({
    title: TITLES[ph],
    caption: CAPTIONS[ph],
    mode: MODE[ph],
    ...(from !== undefined ? { from, p } : {}),
    mean: k >= 1,
    sd: k >= 2,
    grid: k >= stepNo('nowa-os'),
    flagLines: ph === 'odpowiedz',
    ...(ph === 'jednostki' ? { thr: thrOf(env) } : {}),
  });
}

const DX = 11.2;
function shapeScene(s: State): SceneSpec {
  const info = shapeInfo(s.loads);
  const slot = { base: -4.2, h: 8.4 };
  const common = { values: s.loads, lo: 0, hi: LEFT_HIST_MAX, bins: LEFT_BINS, above: info.thrS };
  const left: Panel = {
    ...common,
    key: 'L',
    title: 'w sekundach',
    axisTitle: 'czas ładowania (s)',
    ticks: [0, 5, 10, 15, 20].map((v) => ({ v, label: fmtInt(v) })),
    markers: [{ key: 'prog', v: info.thrS, label: `${f1(info.thrS)} s`, color: 'accent', tag: 'prog' }],
    x0: -10.4,
    x1: -10.4 + 9.6,
  };
  const zs: Array<{ v: number; label: string }> = [];
  for (let z = Math.ceil(-info.mean / info.sd); info.mean + z * info.sd <= LEFT_HIST_MAX; z++) zs.push({ v: info.mean + z * info.sd, label: num(z) });
  const right: Panel = {
    ...common,
    key: 'R',
    title: 'po standaryzacji',
    axisTitle: 'wynik z',
    ticks: zs,
    markers: [{ key: 'prog', v: info.thrS, label: `z = ${num(Z_ALARM)}`, color: 'accent', tag: 'prog' }],
    x0: -10.4 + DX,
    x1: -10.4 + 9.6 + DX,
  };
  return {
    camera: STEP_CAM,
    actors: [...histPanel(left, slot), ...histPanel(right, slot), { kind: 'labels', id: 'tytul-h', items: [{ key: 'tytul', pos: [0, 8.6, 0], text: TITLES.ksztalt, style: 'title', keepLit: true }] }],
    caption: `Te same słupki z obu stron; inne są tylko podpisy osi. Słupki powyżej z = ${num(Z_ALARM)} mają inny odcień niebieskiego. Dalej niż ${fmtInt(LEFT_HIST_MAX)} s (poza wykresem): ${ladowania(info.outside)}.`,
  };
}

const memo = new WeakMap<State, { env: Env; thr: number; spec: SceneSpec }>();
function view(s: State, env: Env): SceneSpec {
  const thr = thrOf(env);
  const hit = memo.get(s);
  if (hit && hit.env === env && hit.thr === thr) return hit.spec;
  const spec = s.phase === 'ksztalt' ? shapeScene(s) : rowsOf(s, env);
  memo.set(s, { env, thr, spec });
  return spec;
}

/** Kroki 3–4: oś przechodzi z trybu poprzedniego w następny, kreski liczone z bieżącego t. */
function axisFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return rowsOf(next, env, MODE[prev.phase as Exclude<Phase, 'ksztalt'>], phaseOf(t, 0, 1));
}

/** Krok 8: osie z kulkami gasną, wyrasta histogram w sekundach, a jego kopia jedzie w prawo pod oś wyników z. */
const shapeMemo = new WeakMap<State, { start: SceneSpec; end: SceneSpec }>();
function shapeFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  let m = shapeMemo.get(next);
  if (!m) {
    const end = view(next, env);
    const start: SceneSpec = {
      ...end,
      actors: end.actors.map((a) => {
        if (a.kind === 'blocks' && a.id === 'R-slupki') return { ...a, items: a.items.map((it) => ({ ...it, pos: [it.pos[0] - DX, it.pos[1], it.pos[2]] as typeof it.pos })) };
        return a.id.startsWith('R-') ? fadeActor(a, 0) : a;
      }),
    };
    m = { start, end };
    shapeMemo.set(next, m);
  }
  // najpierw gaśnie stary obraz, potem pojawia się histogram (podpisy nie stoją na sobie), na końcu kopia jedzie w prawo
  if (t < 0.45) {
    const out = 1 - phaseOf(t, 0, 0.2);
    const inn = phaseOf(t, 0.2, 0.45);
    return { ...m.start, actors: [...view(prev, env).actors.map((a) => fadeActor(a, out)), ...m.start.actors.map((a) => fadeActor(a, inn))] };
  }
  return crossfade(m.start, m.end, phaseOf(t, 0.45, 1));
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const tn = (label: string, value: number, tag?: string, d = 2): FormulaTerm => term(label, value, num(value, d), tag);
const t2 = (label: string, value: number, tag?: string): FormulaTerm => term(label, value, f2(value), tag);
const nTerm = (n: number): FormulaTerm => term('liczba sesji', n, fmtInt(n));

const meanFormula = (r: (typeof ROWS)[number]): LiveFormula => ({
  result: tn(`średnia (${r.name}, ${r.unit})`, r.st.mean, `srednia-${r.id}`),
  expr: [tn('suma wszystkich', r.st.sum, `ref-${r.id}`), '/', nTerm(r.st.n)],
});
const sdFormula = (r: (typeof ROWS)[number]): LiveFormula => ({
  result: tn(`odchylenie (${r.name}, ${r.unit})`, r.st.sd, `odchylenie-${r.id}`),
  expr: ['pierwiastek z (', tn('suma kwadratów odchyleń od średniej', r.st.sumSq), '/', nTerm(r.st.n), ')'],
});
const distFormula = (r: (typeof ROWS)[number]): LiveFormula => ({
  result: tn(`odległość od średniej (${r.unit})`, r.flag - r.st.mean, `flag-${r.id}`),
  expr: [tn('wartość', r.flag, `flag-${r.id}`), '−', tn('średnia', r.st.mean, `srednia-${r.id}`)],
});
const zFormula = (r: (typeof ROWS)[number]): LiveFormula => ({
  result: t2(`wynik z (${r.name})`, (r.flag - r.st.mean) / r.st.sd, `flag-${r.id}`),
  expr: ['(', tn('wartość', r.flag, `flag-${r.id}`), '−', tn('średnia', r.st.mean, `srednia-${r.id}`), ')', '/', tn('odchylenie', r.st.sd, `odchylenie-${r.id}`)],
});
const backFormula = (r: (typeof ROWS)[number], z: number): LiveFormula => ({
  result: tn(`próg (${r.name}, ${r.unit})`, r.st.mean + z * r.st.sd, 'prog', 1),
  expr: [tn('średnia', r.st.mean, `srednia-${r.id}`), '+', tn('wynik z', z, 'prog', 1), '×', tn('odchylenie', r.st.sd, `odchylenie-${r.id}`)],
});

// ───────────────────────────── predykcja ─────────────────────────────

const dF = FLAG_FRAME - FRAME.mean;
const dL = FLAG_LOAD - LOAD.mean;
const RATIO_F = FLAG_FRAME / FRAME.mean;
const RATIO_L = FLAG_LOAD / LOAD.mean;

const predict: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ID,
  title: 'Co było bardziej nietypowe?',
  prompt: `Na scenie: ${sesje(N)} odniesienia w każdej kolumnie, średnie kolumn i pomarańczowa sesja zgłoszona.

**Co w zgłoszonej sesji było bardziej nietypowe: czas klatki czy czas ładowania?** Zgadnij, zanim policzysz.`,
  input: {
    type: 'choice',
    options: [
      { id: 'klatka', text: 'czas klatki' },
      { id: 'ladowanie', text: 'czas ładowania' },
      { id: 'tak-samo', text: 'tak samo' },
      { id: 'nie-da-sie', text: 'nie da się porównać' },
    ],
  },
  hints: [
    'Nietypowa to wartość, jakiej w swojej kolumnie prawie nie ma. Patrz, ile zwykłych sesji stoi blisko pomarańczowej kulki.',
    'Kulki czasu klatki stoją ciasno wokół średniej, kulki ładowania rozrzucają się szeroko. Ta sama odległość od średniej znaczy więc co innego w każdej kolumnie.',
    `Zmierz odległość od średniej w jednostkach rozrzutu kolumny: klatka jest ${ms(dF)} nad średnią przy odchyleniu ${ms(FRAME.sd)}, ładowanie ${sec(dL)} nad średnią przy odchyleniu ${sec(LOAD.sd)}.`,
  ],
  explanation: `Bardziej nietypowa była klatka: ${f2(Z_F)} odchylenia nad średnią wobec ${f2(Z_L)} przy ładowaniu.`,
  revealAt: 'odpowiedz',
  reveal(answer) {
    const truthText = `klatka: wynik z ${f2(Z_F)}; ładowanie: wynik z ${f2(Z_L)}`;
    if (answer === 'klatka') return { truthText, verdict: 'trafione', comment: `Tak. ${ms(FLAG_FRAME)} to ${f2(Z_F)} odchylenia nad średnią, ${sec(FLAG_LOAD)} — ${f2(Z_L)}. Klatka przewyższa wszystkie ${sesje(N)} odniesienia, ładowanie ${fmtInt(BELOW_L)} z ${fmtInt(N)}.` };
    if (answer === 'ladowanie')
      return {
        truthText,
        verdict: 'daleko',
        comment: `To najczęstsza odpowiedź: „ładowanie jest ${krotnie(RATIO_L)} dłuższe od średniej, a klatka tylko ${krotnie(RATIO_F)}”. Ale stosunek do średniej pomija rozrzut kolumny. Ładowania rozrzucają się szeroko (odchylenie ${sec(LOAD.sd)}), więc ${sec(FLAG_LOAD)} to tylko ${f2(Z_L)} odchylenia nad średnią; klatka jest ${f2(Z_F)} odchylenia nad swoją.`,
      };
    if (answer === 'tak-samo')
      return { truthText, verdict: 'daleko', comment: `Obie wartości leżą nad średnią o tę samą liczbę jednostek (${ms(dF)} i ${sec(dL)}), ale odchylenia są różne: ${ms(FRAME.sd)} i ${sec(LOAD.sd)}. W odchyleniach to ${f2(Z_F)} i ${f2(Z_L)}.` };
    return { truthText, verdict: 'daleko', comment: `Wprost się nie da, ale po przeliczeniu na „ile odchyleń od średniej” jednostki znikają: ${f2(Z_F)} dla klatki i ${f2(Z_L)} dla ładowania.` };
  },
  samples: { correct: 'klatka', wrong: 'ladowanie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const sF = stretchOf(RF);
const sL = stretchOf(RL);
const stretchWord = (k: number, name: string): string =>
  Math.abs(k - 1) < 0.05 ? `oś ${name} prawie się nie zmienia` : k > 1 ? `oś ${name} rozciąga się ${krotnie(k)}` : `oś ${name} ściska się do ${num(k)} dawnej długości`;

const steps: Array<Step<State>> = [
  {
    id: 'kolumny',
    title: 'Dwie kolumny, dwie jednostki',
    what: `Górna oś to czas klatki w ms, dolna czas ładowania w s, dla tych samych ${sesje(N)} odniesienia z Areny (średni sprzęt). To nasza [[grupa odniesienia]] (reference group): z niej weźmiemy średnią i rozrzut. Pomarańczowa kulka to sesja zgłoszona: ${ms(FLAG_FRAME)} i ${sec(FLAG_LOAD)}. Pionowa kreska to średnia kolumny: ${num(RF.st.sum)} / ${fmtInt(N)} = ${ms(RF.st.mean)} oraz ${num(RL.st.sum)} / ${fmtInt(N)} = ${sec(RL.st.mean)}.`,
    why: `Liczby ${num(FLAG_FRAME)} i ${num(FLAG_LOAD)} są w różnych jednostkach, więc nie da się ich zestawić. Stosunki do średniej też nie pomagają: ${num(FLAG_FRAME)} / ${num(FRAME.mean)} = ${num(RATIO_F, 1)} i ${num(FLAG_LOAD)} / ${num(LOAD.mean)} = ${num(RATIO_L, 1)}. Nie mówią, jak rzadka jest taka wartość w swojej kolumnie: tam, gdzie sesje i tak rozrzucają się szeroko, daleko od średniej to nic dziwnego. Brakuje miary rozrzutu.`,
    formulas: () => [meanFormula(RF), meanFormula(RL)],
    apply: (s) => ({ ...s, phase: 'kolumny' }),
  },
  {
    id: 'predykcja',
    title: 'Predykcja i odchylenie',
    predict,
    what: `Zapisaliśmy Twoje przewidywanie. Teraz dokładamy klamrę [[odchylenie standardowe|odchylenia standardowego]] z lekcji 1.4, liczonego przez liczbę sesji. Odchylenie = pierwiastek z (suma kwadratów odchyleń od średniej / liczba sesji). Klatka: kwadraty odległości od ${ms(FRAME.mean)} sumują się do ${num(FRAME.sumSq)}, ${num(FRAME.sumSq)} / ${fmtInt(N)} = ${num(FRAME.variance)}, pierwiastek: ${ms(FRAME.sd)}. Ładowanie: ${num(LOAD.sumSq)} / ${fmtInt(N)} = ${num(LOAD.variance)}, pierwiastek: ${sec(LOAD.sd)}. Klamra biegnie od średniej w prawo na długość jednego odchylenia.`,
    why: `Odchylenie to typowa odległość sesji od średniej w jej kolumnie. Klatki trzymają się blisko średniej (${ms(FRAME.sd)}), ładowania rozrzucają się szerzej (${sec(LOAD.sd)}). Z tych dwóch klamer zrobimy wspólną miarkę: najpierw przesuniemy osie, potem je rozciągniemy.`,
    formulas: () => [sdFormula(RF), sdFormula(RL)],
    apply: (s) => ({ ...s, phase: 'predykcja' }),
  },
  {
    id: 'przesuniecie',
    title: 'Przesunięcie',
    what: `Od każdej wartości odejmujemy średnią jej kolumny. Osie przesuwają się tak, że średnia trafia w zero, a podpisy mówią teraz, o ile sesja jest nad średnią albo pod nią. Sesja zgłoszona: ${num(FLAG_FRAME)} − ${num(FRAME.mean)} = ${num(dF)} ms oraz ${num(FLAG_LOAD)} − ${num(LOAD.mean)} = ${num(dL)} s.`,
    why: `Zero znaczy teraz „przeciętnie”: na prawo od zera są sesje wolniejsze od średniej, na lewo szybsze. ${dF === dL ? `Sesja zgłoszona stoi w obu kolumnach tyle samo nad zerem, ale` : 'Ale'} ${num(dF)} ms i ${num(dL)} s to dalej różne jednostki, a kolumny mają różny rozrzut. Następny krok zamieni odległość na liczbę odchyleń.`,
    formulas: () => [distFormula(RF), distFormula(RL)],
    apply: (s) => ({ ...s, phase: 'przesuniecie' }),
    animate: { duration: 3, lead: 'Od każdej wartości odejmujemy średnią jej kolumny.', frame: axisFrame },
  },
  {
    id: 'rozciagniecie',
    title: 'Rozciągnięcie',
    what: `Każdą odległość od średniej dzielimy przez odchylenie swojej kolumny. ${stretchWord(sF, 'klatek')[0].toUpperCase()}${stretchWord(sF, 'klatek').slice(1)}, ${stretchWord(sL, 'ładowań')}, aż klamra odchylenia w obu kolumnach ma długość jednej działki. Tak liczy się [[wynik z]] (z-score) z lekcji 1.6: wynik z = (wartość − średnia) / odchylenie. Klatka: ${num(dF)} / ${num(FRAME.sd)} = ${f2(Z_F)}. Ładowanie: ${num(dL)} / ${num(LOAD.sd)} = ${f2(Z_L)}. Jednostki się skracają (ms / ms, s / s), więc wynik z jest liczbą bez jednostki.`,
    why: `„Ile odchyleń od średniej” to miara, która bierze pod uwagę rozrzut kolumny i nie ma jednostki. Taką liczbę można policzyć dla każdej kolumny i zestawić z inną. Wynik z jednej sesji już mamy; teraz przeliczymy całe kolumny.`,
    formulas: () => [zFormula(RF), zFormula(RL)],
    apply: (s) => ({ ...s, phase: 'rozciagniecie' }),
    animate: { duration: 3, lead: 'Każdą odległość od średniej dzielimy przez odchylenie jej kolumny.', frame: axisFrame },
  },
  {
    id: 'nowa-os',
    title: 'Cały zbiór na nowej osi',
    what: `Wynik z liczymy dla każdej sesji odniesienia. Klatki: ${zList(FRAME.z)}. Ładowania: ${zList(LOAD.z)}. W obu kolumnach średnia wyników z wynosi ${num(sumZ(FRAME.z))} / ${fmtInt(N)} = ${num(sumZ(FRAME.z) / N)}, a ich odchylenie ${num(Math.sqrt(sumZ2(FRAME.z) / N))}. To jest [[standaryzacja]] (standardization): przeliczenie całej kolumny na wyniki z. Pionowe linie siatki biegną przez obie osie, bo podziałka jest teraz ta sama.`,
    why: `Po standaryzacji każda kolumna ma środek 0 i rozrzut 1, więc punkty z różnych kolumn stoją na jednej linijce. Kształt się nie zmienia: kulki stoją w tych samych odstępach względem siebie, a [[skośność]] (lekcja 1.7) zostaje ta sama: ${f2(FRAME.skew)} dla klatek i ${f2(LOAD.skew)} dla ładowań, przed i po. Na tej linijce zestawimy sesję zgłoszoną.`,
    formulas: () => [
      { result: tn('średnia wyników z (klatka)', sumZ(FRAME.z) / N), expr: [tn('suma wyników z', sumZ(FRAME.z), 'ref-f'), '/', nTerm(N)] },
      { result: tn('średnia wyników z (ładowanie)', sumZ(LOAD.z) / N), expr: [tn('suma wyników z', sumZ(LOAD.z), 'ref-l'), '/', nTerm(N)] },
      { result: tn('odchylenie wyników z (klatka)', Math.sqrt(sumZ2(FRAME.z) / N)), expr: ['pierwiastek z (', tn('suma kwadratów wyników z', sumZ2(FRAME.z), 'ref-f'), '/', nTerm(N), ')'] },
      { result: tn('odchylenie wyników z (ładowanie)', Math.sqrt(sumZ2(LOAD.z) / N)), expr: ['pierwiastek z (', tn('suma kwadratów wyników z', sumZ2(LOAD.z), 'ref-l'), '/', nTerm(N), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'nowa-os' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na predykcję',
    what: `Pomarańczowe kreski przechodzą przez obie sesje zgłoszone: klatka ma wynik z ${f2(Z_F)}, ładowanie ${f2(Z_L)}. ${Z_F > Z_L ? `${f2(Z_F)} > ${f2(Z_L)}, więc **bardziej nietypowa była klatka**` : `${f2(Z_L)} > ${f2(Z_F)}, więc **bardziej nietypowe było ładowanie**`}. Sprawdzian położeniem w szeregu (lekcja 1.8): ${ms(FLAG_FRAME)} przewyższa ${fmtInt(BELOW_F)} z ${fmtInt(N)} sesji odniesienia, ${sec(FLAG_LOAD)} — ${fmtInt(BELOW_L)} z ${fmtInt(N)}.`,
    why: 'Pytanie z początku lekcji jest zamknięte. Wynik z zgadza się tu z prostym liczeniem „ile sesji jest niżej”. Na dziesięciu sesjach można to policzyć palcem; na tysiącach wynik z wystarczy zapisać w jednym wierszu zapytania. Zespół zapyta teraz o próg alarmu.',
    formulas: () => [
      { result: term('część sesji niżej (klatka)', BELOW_F / N, fmtPct(BELOW_F / N), 'flag-f'), expr: [tn(`sesje poniżej ${ms(FLAG_FRAME)}`, BELOW_F, 'ref-f'), '/', nTerm(N)] },
      { result: term('część sesji niżej (ładowanie)', BELOW_L / N, fmtPct(BELOW_L / N), 'flag-l'), expr: [tn(`sesje poniżej ${sec(FLAG_LOAD)}`, BELOW_L, 'ref-l'), '/', nTerm(N)] },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
  {
    id: 'jednostki',
    title: 'Z powrotem do jednostek',
    controls: ['prog'],
    what: `Zespół chce alarmu od wyniku z = ${num(Z_ALARM)}. Zapytanie filtruje jednak milisekundy i sekundy, więc próg przeliczamy z powrotem: wartość = średnia + wynik z × odchylenie. Klatka: ${num(FRAME.mean)} + ${num(Z_ALARM)} × ${num(FRAME.sd)} = ${ms(FRAME.mean + Z_ALARM * FRAME.sd)}. Ładowanie: ${num(LOAD.mean)} + ${num(Z_ALARM)} × ${num(LOAD.sd)} = ${sec(LOAD.mean + Z_ALARM * LOAD.sd)}. Suwak „próg w wynikach z” przesuwa kreskę progu; wzory przeliczają go na ms i s.`,
    why: 'Próg ustala się w wynikach z, bo tam jest wspólny dla wszystkich kolumn. Do zapytania wpisuje się go w jednostkach kolumny. Ten sam próg w wynikach z daje w każdej kolumnie inną liczbę ms czy s, bo każda ma swoją średnią i swoje odchylenie.',
    formulas: (_s, env) => [backFormula(RF, thrOf(env)), backFormula(RL, thrOf(env))],
    apply: (s) => ({ ...s, phase: 'jednostki' }),
  },
  {
    id: 'ksztalt',
    title: 'Kształt zostaje',
    what: (s) => {
      const i = shapeInfo(s.loads);
      return `${ladowania(N_BIG)} z generatora świata, Arena. Z lewej histogram w sekundach. Z prawej te same ładowania po standaryzacji: od każdego odjęliśmy średnią ${f2(i.mean)} s, wynik podzieliliśmy przez odchylenie ${f2(i.sd)} s. Słupki są identyczne, zmieniły się tylko podpisy osi. Ten sam długi prawy ogon, ta sama skośność: ${f2(i.skewBefore)} przed i ${f2(i.skewAfter)} po. Powyżej z = ${num(Z_ALARM)}, czyli powyżej ${f1(i.thrS)} s, ${verbFor(i.above, 'jest', 'są', 'jest')} ${ladowania(i.above)}: ${pct1(i.share)}. W dzwonie byłoby ${pct1(bellAboveTruth(Z_ALARM))}, a w świecie generatora jest ok. ${pct1(loadAboveTruth(Z_ALARM))}.`;
    },
    why: `Standaryzacja zmienia podpisy osi, a nie dane. To, jak rzadkie jest „z = ${num(Z_ALARM)}”, zależy od kształtu kolumny: w dzwonie powyżej leży ${pct1(bellAboveTruth(Z_ALARM))} wartości, przy długim ogonie ładowań ${krotnie(loadAboveTruth(Z_ALARM) / bellAboveTruth(Z_ALARM))} więcej. ${fmtPct(TOP_SHARE)} najdłuższych ładowań zaczyna się dopiero przy z ≈ ${num(LOAD_Z_TOP, 1)}, w dzwonie przy ${num(BELL_Z_TOP)}. Dlatego progów z tablic dzwonu nie przenosi się na ładowania (pierwsza pułapka).`,
    formulas: (s) => {
      const i = shapeInfo(s.loads);
      return [
        {
          result: term(`ładowania powyżej z = ${num(Z_ALARM)} (%)`, (100 * i.above) / N_BIG, f1((100 * i.above) / N_BIG), 'ponad'),
          expr: ['100', '×', term('ładowania powyżej progu', i.above, fmtInt(i.above), 'ponad'), '/', term('wszystkie ładowania', N_BIG, fmtInt(N_BIG))],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'ksztalt' }),
    animate: { duration: 4, lead: `Standaryzujemy ${ladowania(N_BIG)} z generatora świata.`, frame: shapeFrame },
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) throw new Error('Lekcja 1.9: STEP_ORDER nie zgadza się z kolejnością kroków.');

// ───────────────────────────── lekcja ─────────────────────────────

const PARAMS: ParamDef[] = [{ id: 'prog', label: 'Próg w wynikach z', kind: 'slider', min: Z_SLIDER.min, max: Z_SLIDER.max, step: Z_SLIDER.step, default: Z_ALARM, format: (v) => f1(v) }];

const lesson: Lesson<State> = {
  id: '1.9',
  title: 'Co było bardziej nietypowe: klatka czy ładowanie?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.4', '1.6', '1.7', '1.8'],
  defaultSeed: DEFAULT_SEED_1_9,
  question: `Gracz zgłasza „dziwną” sesję w Arenie: średni czas klatki ${ms(FLAG_FRAME)}, a ładowanie trwało ${sec(FLAG_LOAD)}. Zwykle sesje na średnim sprzęcie mają klatkę ${ms(FRAME.mean)} ± ${ms(FRAME.sd)} i ładowanie ${sec(LOAD.mean)} ± ${sec(LOAD.sd)}. Milisekund klatki i sekund ładowania nie da się porównać wprost. Co w tej sesji było bardziej nietypowe?`,
  params: PARAMS,
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const STEP_VALUES = { Z_F, Z_L, BELOW_F, BELOW_L };
