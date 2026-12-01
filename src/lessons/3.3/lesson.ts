/**
 * LEKCJA 3.3 „Geometryczny i ujemny dwumianowy” — czekanie na pierwszy i na k-ty błąd.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe liczby z generatora (KMAX na testera) + szansa p i liczba błędów k tej fazy.
 * Wyniki testerów, histogram, odczyty z danych — wszystko liczone z tych liczb (model.ts: totalsOf).
 * Liczby w tekstach o rozkładzie (średnia, mediana, percentyle) — ze wzoru; liczby z danych z dopiskiem „w tym losowaniu”.
 */
import { mixBlocks, mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean as dataMean, median as dataMedian, modes } from '../../stats/describe';
import {
  DEFAULT_SEED,
  K0,
  K_SLIDER,
  N_TESTERS,
  P0,
  P_SLIDER,
  PLAN,
  Q50,
  Q90,
  SLOW,
  STEP_ORDER,
  TAPE_TESTER,
  cdfTrials,
  countAtMost,
  drawTesters,
  meanOf,
  onGrid,
  quantileTrials,
  round,
  sdOf,
  stepBins,
  stepNo,
  totalsOf,
  waitsOf,
  type StepId,
} from './model';
import {
  STEP_BOX,
  TAPE_CAP,
  axisTitle,
  bledow,
  bledowGen,
  densityPeak,
  doBledu,
  enoughFormula,
  enoughText,
  fadeLines,
  meanFormula,
  one,
  pText,
  prob4,
  histActors,
  sceneOf,
  sdFormula,
  sesji,
  term,
  testerow,
  type Look,
  type Marker,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Liczby z generatora: N_TESTERS × KMAX. */
  u: Float64Array;
  /** Szansa błędu w sesji w tej fazie (suwak w kroku 2). */
  p: number;
  /** Ile błędów zbiera tester (suwak w kroku 5). */
  k: number;
}

export const PREDICT_MODE = '3.3-p-najczestsza';
export const PREDICT_PLAN = '3.3-p-plan';

const BINS = stepBins();
const T_NO = TAPE_TESTER + 1;

function setup(env: Env): State {
  return { phase: 'pytanie', u: drawTesters(env, N_TESTERS), p: P0, k: 1 };
}

function sliderP(env: Env): number {
  const v = env.params.p;
  return typeof v === 'number' && Number.isFinite(v) ? onGrid(Math.min(P_SLIDER.max, Math.max(P_SLIDER.min, v))) : P0;
}
function sliderK(env: Env): number {
  const v = env.params.k;
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(K_SLIDER.max, Math.max(K_SLIDER.min, v))) : K0;
}

/** Wyniki wszystkich testerów w tej fazie. */
export const totals = (s: State): Int32Array => totalsOf(s.u, s.p, s.k);
/** Czekania testera z taśmy. */
export const tapeWaits = (s: State, k: number = s.k): number[] => waitsOf(s.u, TAPE_TESTER, s.p, k);

const sesjiGen = (n: number): string => `${fmtInt(n)} sesji`;
const krok = (id: StepId): string => fmtInt(stepNo(id));
const ORDINAL: Record<number, string> = { 2: 'drugim', 3: 'trzecim', 4: 'czwartym', 5: 'piątym' };

/** Najczęstsze wyniki w danych (wszystkie przy remisie) i liczba testerów przy każdym. */
export function dataModes(s: State): { values: number[]; count: number; ones: number } {
  const t = totals(s);
  const m = modes(t);
  return { values: m.values, count: m.count, ones: countAtMost(t, 1) };
}

/** Zdanie o najwyższym słupku w danych — prawdziwe przy każdym ziarnie (remisy osobno). */
function modeSentence(s: State): string {
  const m = dataModes(s);
  const why = `Według wzoru każdy kolejny słupek jest niższy tylko o ${fmtPct(s.p)}, a przy ${fmtInt(N_TESTERS)} testerach każdy słupek skacze w górę i w dół o kilku testerów. Dlatego w danych najwyższy bywa inny z pierwszych słupków. Obrys pokazuje, że według wzoru najwyższy jest słupek 1.`;
  if (m.values.length === 1 && m.values[0] === 1) return `W tym losowaniu też najwyższy jest słupek 1 (${testerow(m.count)}).`;
  if (m.values.includes(1)) {
    const rest = m.values.filter((v) => v !== 1);
    return `W tym losowaniu słupek 1 remisuje ${rest.length === 1 ? 'ze słupkiem' : 'ze słupkami'} ${fmtList(rest.map(fmtInt))} (po ${fmtInt(m.count)}). ${why}`;
  }
  const head = m.values.length === 1 ? `najwyższy wyszedł słupek ${fmtInt(m.values[0])} (${fmtInt(m.count)})` : `najwyższe wyszły słupki ${fmtList(m.values.map(fmtInt))} (po ${fmtInt(m.count)})`;
  return `W tym losowaniu ${head}, a słupek 1 ma ${fmtInt(m.ones)}. ${why}`;
}

/** Dopisek do komentarza predykcji, gdy w danych najwyższy nie jest sam słupek 1 (pusty, gdy jest). */
function dataNote(m: { values: number[]; count: number }, p: number): string {
  if (m.values.length === 1 && m.values[0] === 1) return '';
  const rest = m.values.filter((v) => v !== 1);
  const head = m.values.includes(1)
    ? `słupek 1 remisuje ${rest.length === 1 ? 'ze słupkiem' : 'ze słupkami'} ${fmtList(rest.map(fmtInt))}`
    : m.values.length === 1 ? `najwyższy wyszedł słupek ${fmtInt(m.values[0])}` : `najwyższe wyszły słupki ${fmtList(m.values.map(fmtInt))}`;
  return ` W tym losowaniu ${head} — to przypadek: według wzoru każdy kolejny słupek jest niższy tylko o ${fmtPct(p)}, a najwyższy jest słupek 1.`;
}

// ───────────────────────────── obraz ─────────────────────────────

function markersFor(k: number, p: number): Marker[] {
  return [
    { key: 'mediana', value: quantileTrials(k, p, Q50), text: `mediana ${fmtInt(quantileTrials(k, p, Q50))}`, row: 0 },
    { key: 'srednia', value: meanOf(k, p), text: `średnia ${fmtNum(round(meanOf(k, p), 1), 1)}`, row: 1 },
    { key: 'q90', value: quantileTrials(k, p, Q90), text: `${fmtInt(Q90 * 100)}. percentyl ${fmtInt(quantileTrials(k, p, Q90))}`, row: 2 },
  ];
}

/** Skala wspólna dla fazy: obrys dla N_TESTERS i wszystkie dane (także w kroku 1, gdzie widać tylko pięciu). */
const topFor = (s: State, k: number = s.k): number => densityPeak(totalsOf(s.u, s.p, k), BINS, { n: N_TESTERS, k, p: s.p });

const lookCache = new WeakMap<State, Look>();

function look(s: State): Look {
  const hit = lookCache.get(s);
  if (hit) return hit;
  const out = buildLook(s);
  lookCache.set(s, out);
  return out;
}

function buildLook(s: State): Look {
  const all = totals(s);
  const k = s.k;
  const base = { box: STEP_BOX, bins: BINS, top: topFor(s), markers: [] as Marker[], model: { n: N_TESTERS, k, p: s.p } as { n: number; k: number; p: number } | null, values: all as ArrayLike<number> };
  const w = tapeWaits(s);
  const tape = { waits: w, lit: w.reduce((a, b) => a + b, 0), segments: k > 1 };
  const counter = k === 1 ? `tester ${fmtInt(T_NO)}: ${sesji(w[0])} do pierwszego błędu` : `tester ${fmtInt(T_NO)}: ${k <= 5 ? `${w.map(fmtInt).join(' + ')} = ` : ''}${sesji(tape.lit)} ${doBledu(k)}${tape.lit > TAPE_CAP ? ` (taśma mieści ${fmtInt(TAPE_CAP)})` : ''}`;
  const title = `${testerow(N_TESTERS)}: liczba sesji ${doBledu(k)}`;
  switch (s.phase) {
    case 'pytanie':
      return { hist: { ...base, values: [], model: null }, tape: null, counter: '', title: `histogram: liczba sesji ${doBledu(1)}`, caption: 'Pusta taśma sesji u góry i pusty histogram na dole. Nikt jeszcze nie grał.' };
    case 'maszyna':
      return { hist: { ...base, values: all.slice(0, SLOW), model: null }, tape, counter, title: `${testerow(SLOW)}: liczba sesji ${doBledu(1)}`, caption: `Taśma: sesje testera ${fmtInt(T_NO)}. Histogram: wyniki ${fmtCountCase(SLOW, 'testera', 'testerów')}.` };
    case 'ksztalt':
      return { hist: base, tape, counter, title, caption: `Klocki: wyniki ${fmtCountCase(N_TESTERS, 'testera', 'testerów')}. Obrys: ile testerów wypada na każdą liczbę sesji według wzoru.` };
    case 'srednia':
      return { hist: { ...base, markers: markersFor(1, s.p) }, tape, counter, title, caption: `Kreski: mediana, średnia i ${fmtInt(Q90 * 100)}. percentyl policzone ze wzoru.` };
    case 'plan':
      return {
        hist: { ...base, budget: PLAN, markers: [{ key: 'budzet', value: PLAN + 0.5, text: `budżet ${sesjiGen(PLAN)}`, row: 0, dashed: true, tag: 'ponad' }, markersFor(1, s.p)[2]] },
        tape,
        counter,
        title,
        caption: `Pomarańczowe słupki: testerzy, którym budżet ${sesjiGen(PLAN)} nie wystarczył.`,
      };
    case 'ktego':
      return { hist: { ...base, markers: markersFor(k, s.p) }, tape, counter, title, caption: `Taśma podzielona na odcinki zakończone błędami. Histogram: liczba sesji ${doBledu(k)}.` };
    default:
      return { hist: { ...base, markers: markersFor(k, s.p) }, tape: null, counter: '', title, caption: `Tabela: plan na średnią i plan na ${fmtPct(Q90)} dla jednego i dla trzech nagrań.` };
  }
}

function withAxisTitle(spec: SceneSpec, k: number): SceneSpec {
  return { ...spec, actors: spec.actors.map((a) => (a.kind === 'axis' && a.id === 'os-x' ? { ...a, title: axisTitle(k) } : a)) };
}

function view(s: State): SceneSpec {
  const spec = withAxisTitle(sceneOf(look(s)), s.k);
  if (s.phase !== 'odpowiedz') return spec;
  const row = (k: number) => ({ header: `${fmtCount(k, 'nagranie', 'nagrania', 'nagrań')}`, cells: [{ text: fmtNum(meanOf(k, s.p), 1) }, { text: fmtInt(quantileTrials(k, s.p, Q90)), strong: true }] });
  return { ...spec, overlays: [{ kind: 'table', id: 'odpowiedz', title: 'ile sesji zaplanować', columns: ['', 'średnio', `${fmtPct(Q90)} pewności`], rows: [row(1), row(K0)] }] };
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: pięciu testerów po kolei — taśma zapala się, wynik spada na histogram. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const seg = 1 / SLOW;
  const i = Math.min(SLOW - 1, Math.floor(t / seg));
  const tau = (t - i * seg) / seg;
  const all = totals(next);
  const w = waitsOf(next.u, i, next.p, 1)[0];
  const lit = Math.max(1, Math.min(w, Math.ceil((tau / 0.6) * w)));
  const landed = tau >= 0.95;
  const falling = tau >= 0.64 && !landed ? { value: w, fall: phase(tau, 0.64, 0.95) } : null;
  const base = look(next);
  const counter = tau < 0.62 ? `tester ${fmtInt(i + 1)}: sesja ${fmtInt(lit)}` : `tester ${fmtInt(i + 1)}: ${sesji(w)} do pierwszego błędu`;
  return withAxisTitle(
    sceneOf({ ...base, hist: { ...base.hist, values: all.slice(0, i + (landed ? 1 : 0)) }, tape: { waits: [w], lit, segments: false }, counter, falling, caption: `Tester ${fmtInt(i + 1)} z ${fmtInt(SLOW)} gra sesję za sesją.` }),
    1,
  );
}

/** Przenikanie dwóch obrazów: klocki i podpisy jadą, linie się przenikają, osie przełączają w połowie. */
function mixScenes(a: SceneSpec, b: SceneSpec, q: number): SceneSpec {
  const byId = new Map(a.actors.map((x) => [`${x.kind}:${x.id}`, x]));
  const actors = b.actors.map((y): ActorSpec => {
    const x = byId.get(`${y.kind}:${y.id}`);
    if (!x) return y;
    if (y.kind === 'blocks' && x.kind === 'blocks') return { ...y, items: mixBlocks(x.items as BlockItem[], y.items, q) };
    if (y.kind === 'labels' && x.kind === 'labels') return { ...y, items: mixLabels(x.items as LabelItem[], y.items, q) };
    if (y.kind === 'lines' && x.kind === 'lines') return { ...y, series: fadeLines(x.series as LineSeries[], y.series, q) };
    return q < 0.5 ? x : y;
  });
  return { ...b, actors, caption: q < 0.5 ? a.caption : b.caption };
}

const ktegoCache = new WeakMap<State, { from: SceneSpec; to: SceneSpec; hist: ReturnType<typeof histActors>; waits: number[]; total: number }>();

/** Krok 5: taśma biegnie dalej do k-tego błędu, potem histogram przechodzi w nowy kształt. Części stałe liczone raz. */
function ktegoFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let c = ktegoCache.get(next);
  if (!c) {
    const waits = tapeWaits(next);
    const total = waits.reduce((x, y) => x + y, 0);
    const lp = look(prev);
    const hist = histActors(lp.hist);
    c = { from: withAxisTitle(sceneOf({ ...lp, histCache: hist, tape: { waits, lit: total, segments: true }, counter: look(next).counter }), 1), to: view(next), hist, waits, total };
    ktegoCache.set(next, c);
  }
  const { waits, total } = c;
  if (t < 0.6) {
    const lit = Math.round(waits[0] + (total - waits[0]) * (t / 0.6));
    let errs = 0;
    let acc = 0;
    for (const w of waits) if ((acc += w) <= lit) errs++;
    return withAxisTitle(sceneOf({ ...look(prev), histCache: c.hist, tape: { waits, lit, segments: true }, counter: `tester ${fmtInt(T_NO)}: sesja ${fmtInt(lit)}, ${bledow(errs)}`, caption: 'Taśma biegnie dalej po pierwszym błędzie.' }), 1);
  }
  return mixScenes(c.from, c.to, phase(t, 0.6, 1));
}

// ───────────────────────────── predykcje ─────────────────────────────

const pmf = (p: number, n: number): number => (1 - p) ** (n - 1) * p;

const predictMode: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MODE,
  title: 'najczęstszy wynik',
  prompt: `Teraz zagra ${testerow(N_TESTERS)}, każdy do pierwszego błędu. Szansa błędu w każdej sesji to ${fmtPct(P0)}.\n\n**Jaka liczba sesji do pierwszego błędu będzie najczęstsza?** Wpisz jedną liczbę.`,
  input: { type: 'number', min: 1, max: 300, step: 1, format: (v) => sesji(v) },
  hints: [
    'Porównaj dwie szanse: że pierwszy błąd wypadnie w sesji 1 i że wypadnie dopiero w sesji 2. Co musi się stać w drugim przypadku?',
    'Błąd dopiero w sesji 2 wymaga dwóch rzeczy naraz: sesja 1 bez błędu i błąd w sesji 2. Szanse niezależnych sesji się mnożą (lekcja 2.4).',
    `sesja 1: ${pText(P0)}. sesja 2: ${pText(1 - P0)} × ${pText(P0)} = ${prob4(pmf(P0, 2))}. sesja 3: ${pText(1 - P0)} × ${pText(1 - P0)} × ${pText(P0)} = ${prob4(pmf(P0, 3))}. Każda następna szansa jest mniejsza od poprzedniej, więc najczęstsza jest 1 sesja.`,
  ],
  explanation: `Najczęstsza jest 1 sesja: każda dalsza liczba wymaga jeszcze przejścia wszystkich wcześniejszych sesji bez błędu. „Średnio co ${fmtInt(meanOf(1, P0))} sesji” mówi o średniej, a nie o najczęstszej wartości.`,
  reveal(answer, state) {
    const s = state as State;
    const g = Math.round(Number(answer));
    const m = dataModes(s);
    const truthText = `1 sesja według wzoru; w tym losowaniu najwyższy słupek: ${fmtList(m.values.map(fmtInt))}`;
    const data = dataNote(m, s.p);
    if (g === 1) return { truthText, verdict: 'trafione', comment: `Trafione: każda sesja z osobna ma tę samą szansę ${fmtPct(s.p)}, a do dalszych trzeba najpierw dotrwać.${data}` };
    const mean = meanOf(1, s.p);
    if (Math.abs(g - mean) <= 2)
      return { truthText, verdict: 'daleko', comment: `${fmtInt(mean)} to średnia („średnio co ${fmtInt(mean)} sesji”), a nie najczęstsza wartość. Najwięcej testerów trafia na błąd od razu, w sesji 1; średnią podnoszą ci, którzy czekają bardzo długo.${data}` };
    if (g <= 3) return { truthText, verdict: 'blisko', comment: `Blisko: słupki ${fmtInt(g)} i 1 są podobne, ale słupek 1 jest najwyższy, bo nie wymaga przejścia żadnej sesji bez błędu.${data}` };
    return { truthText, verdict: 'daleko', comment: `Szansa, że pierwszy błąd wypadnie dopiero w sesji ${fmtInt(g)}, wymaga ${fmtCount(g - 1, 'sesji', 'sesji', 'sesji')} bez błędu przed nią — każda kolejna sesja mnoży szansę przez ${fmtNum(1 - s.p)}. Najwyżej jest słupek 1.${data}` };
  },
  samples: { correct: 1, wrong: meanOf(1, P0) },
};

const PLAN_TRUTH = cdfTrials(1, P0, PLAN);
const planVerdict = (v: number): 'trafione' | 'blisko' | 'daleko' => {
  const miss = Math.abs(v - PLAN_TRUTH * 100);
  return miss <= 5 ? 'trafione' : miss <= 12 ? 'blisko' : 'daleko';
};

const predictPlan: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PLAN,
  title: 'plan na średnią',
  prompt: `Każdy tester dostaje budżet równy średniej: **${sesjiGen(PLAN)}**.\n\n**Jaki odsetek testerów znajdzie błąd w ${fmtCountCase(PLAN, 'sesji', 'sesjach')}?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    `Patrz na kreski z poprzedniego kroku. Gdzie stała mediana, a gdzie średnia ${fmtInt(PLAN)}? Ile testerów kończy przed medianą?`,
    `Wzór z kroku ${krok('srednia')}: szansa, że wystarczy n sesji = 1 − (1 − p) do potęgi n. Tu p = ${pText(P0)}, n = ${fmtInt(PLAN)}.`,
    `${pText(1 - P0)} do potęgi ${fmtInt(PLAN)} = ${prob4((1 - P0) ** PLAN)} — tyle wynosi szansa, że ${sesji(PLAN)} minie bez błędu. ${enoughText(P0, PLAN)}, czyli ok. ${fmtPct(PLAN_TRUTH)}.`,
  ],
  explanation: `Budżet równy średniej wystarcza tylko ${fmtPct(PLAN_TRUTH)} testerów: ${enoughText(P0, PLAN)}. Mediana (${fmtInt(quantileTrials(1, P0, Q50))}) leży przed średnią, więc ponad połowa kończy w budżecie, ale długi ogon zostawia resztę z pustymi rękami.`,
  reveal(answer, state) {
    const s = state as State;
    const v = Number(answer);
    const c = countAtMost(totals(s), PLAN);
    const data = ` W tym losowaniu budżet wystarczył ${fmtInt(c)} z ${fmtCountCase(N_TESTERS, 'testera', 'testerów')} (${fmtPct(c / N_TESTERS, 1)}).`;
    const verdict = planVerdict(v);
    let comment: string;
    if (verdict === 'trafione') comment = `Trafione: ze wzoru ${fmtPct(PLAN_TRUTH)}.`;
    else if (v >= 95) comment = `Średnia to nie górna granica. Część testerów czeka dużo dłużej niż ${sesjiGen(PLAN)} — z nimi średnia wychodzi ${fmtInt(PLAN)}, a bez nich byłaby niższa.`;
    else if (Math.abs(v - 50) <= 5) comment = `${fmtPct(Q50)} to odpowiedź dla mediany, nie dla średniej. Mediana to ${sesji(quantileTrials(1, P0, Q50))}, a średnia leży na prawo od niej, bo ciągnie ją długi ogon — dlatego budżet równy średniej wystarcza więcej niż połowie.`;
    else comment = `Typ był ${v > PLAN_TRUTH * 100 ? 'za wysoki' : 'za niski'}. Ze wzoru: ${enoughText(P0, PLAN)}.`;
    return { truthText: `${fmtPct(PLAN_TRUTH)} (${enoughText(P0, PLAN)})`, verdict, comment: comment + data };
  },
  samples: { correct: Math.round(PLAN_TRUTH * 100), wrong: 50 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna',
    what: (s) => {
      const res = Array.from(totals(s).slice(0, SLOW));
      return `Każda sesja to jedna decyzja maszyny z lekcji 3.1: błąd z szansą ${fmtPct(s.p)}, inaczej sesja bez błędu. Tester gra sesję za sesją, aż trafi na pierwszy błąd, i zapisuje, ile sesji to trwało — łącznie z sesją z błędem, więc najmniejszy możliwy wynik to 1. Wynik spada jako klocek na histogram.\n\nWyniki ${fmtCountCase(SLOW, 'testera', 'testerów')} w tym losowaniu (liczba sesji): ${fmtList(res.map(fmtInt))}.`;
    },
    why: (s) => {
      const res = Array.from(totals(s).slice(0, SLOW));
      const lo = Math.min(...res);
      const hi = Math.max(...res);
      const spread = lo === hi ? 'Tym razem wszyscy skończyli po tyle samo sesji, ale to przypadek.' : `Wyniki skaczą od ${sesjiGen(lo)} do ${sesjiGen(hi)}, choć każdy tester ma tę samą szansę błędu.`;
      return `To ta sama kolumna tak/nie co w lekcji 3.1, tylko czytana inaczej: zamiast liczyć błędy w ustalonej liczbie sesji, liczymy sesje do pierwszego błędu. ${spread} Z ${fmtCountCase(SLOW, 'testera', 'testerów')} kształtu nie widać — w następnym kroku zagra ${testerow(N_TESTERS)}.`;
    },
    formulas: (s) => [
      {
        result: term('szansa sesji bez błędu', 1 - s.p, pText(1 - s.p), 'bez-bledu'),
        expr: ['1', '−', term('szansa błędu w sesji p', s.p, pText(s.p), 'blad')],
        note: 'Z tą szansą tester przechodzi każdą sesję dalej — przyda się w następnym kroku.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'maszyna', p: P0, k: 1 }),
    animate: { duration: 12, frame: machineFrame, lead: `${testerow(SLOW)} gra po kolei, sesja za sesją. Każdy kończy na pierwszej sesji z błędem.` },
  },
  {
    id: 'ksztalt',
    title: `${fmtInt(N_TESTERS)} testerów i kształt`,
    predict: predictMode,
    what: (s) => {
      const q = pText(1 - s.p);
      return `Gra ${testerow(N_TESTERS)}, a wyniki układamy w histogram. Słupek przy liczbie n to testerzy, u których pierwszy błąd wypadł w sesji n. Wzór: szansa, że pierwszy błąd w sesji n = (1 − p) do potęgi (n − 1) × p. Dla n = 3: ${q} × ${q} × ${pText(s.p)} = ${prob4(pmf(s.p, 3))}.\n\nNajwyższy jest słupek 1, a każdy następny jest niższy o ten sam czynnik ${q}. ${modeSentence(s)}\n\nSuwak p pod kartą zmienia szansę błędu. Liczby z generatora zostają te same, więc widać, jak ten sam los układa się przy innym p.`;
    },
    why: (s) =>
      `Liczba sesji do pierwszego błędu ma [[rozkład geometryczny]] (geometric distribution). „1 sesja” jest najczęstsza, bo każda sesja z osobna ma tę samą szansę ${fmtPct(s.p)}, a żeby błąd wypadł dopiero w sesji n, trzeba najpierw przejść wszystkie wcześniejsze bez błędu. Szanse niezależnych sesji się mnożą (lekcja 2.4), więc każdy krok w prawo mnoży słupek przez ${fmtNum(1 - s.p)}. Słupki maleją powoli i ciągną się daleko — w następnym kroku sprawdzimy, gdzie przez ten ogon wypada średnia.`,
    formulas: (s) => {
      const q = 1 - s.p;
      const p2 = round(pmf(s.p, 2), 4);
      return [
        { result: term('szansa, że pierwszy błąd w sesji 2', p2, prob4(p2)), expr: [term('szansa sesji bez błędu', q, pText(q)), '×', term('szansa błędu', s.p, pText(s.p))] },
        { result: term('szansa, że pierwszy błąd w sesji 3', pmf(s.p, 3), prob4(pmf(s.p, 3))), expr: [term('szansa sesji bez błędu', q, pText(q)), '×', term('szansa sesji bez błędu', q, pText(q)), '×', term('szansa błędu', s.p, pText(s.p))] },
        {
          result: term('oczekiwana wysokość słupka 1', N_TESTERS * s.p, fmtNum(round(N_TESTERS * s.p, 2), 2), 'model'),
          expr: [term('liczba testerów', N_TESTERS, fmtInt(N_TESTERS)), '×', term('szansa, że pierwszy błąd w sesji 1', s.p, pText(s.p))],
        },
        {
          result: term('oczekiwana wysokość słupka 2', N_TESTERS * p2, fmtNum(round(N_TESTERS * p2, 2), 2), 'model'),
          expr: [term('liczba testerów', N_TESTERS, fmtInt(N_TESTERS)), '×', term('szansa, że pierwszy błąd w sesji 2', p2, prob4(p2))],
          note: 'Obrys rysuje takie wysokości dla każdej liczby sesji; klocki to dane z tego losowania.',
        },
      ];
    },
    controls: ['p'],
    apply: (s, env) => ({ ...s, phase: 'ksztalt', p: sliderP(env), k: 1 }),
  },
  {
    id: 'srednia',
    title: 'Średnia, mediana, ogon',
    what: (s) => {
      const med = quantileTrials(1, s.p, Q50);
      const q90 = quantileTrials(1, s.p, Q90);
      const all = totals(s);
      return `Średnia = 1 / p = 1 / ${pText(s.p)} = ${fmtNum(meanOf(1, s.p), 1)} sesji. Odchylenie standardowe = pierwiastek z (1 − p), podzielony przez p = ${fmtFixed(Math.sqrt(1 - s.p), 3)} / ${pText(s.p)} ≈ ${one(sdOf(1, s.p))}.\n\nMedianę i percentyle liczymy wzorem z lekcji 2.6 czytanym inaczej: szansa, że wystarczy n sesji = 1 − (1 − p) do potęgi n — to część testerów, którzy skończą najpóźniej w sesji n. Przy ${fmtCountCase(med - 1, 'sesji', 'sesjach')}: ${enoughText(s.p, med - 1)}, mniej niż połowa; przy ${fmtCountCase(med, 'sesji', 'sesjach')}: ${enoughText(s.p, med)}. [[mediana|Mediana]] to więc ${sesji(med)}. Tak samo ${fmtInt(Q90 * 100)}. [[percentyl]]: przy ${fmtCountCase(q90 - 1, 'sesji', 'sesjach')} wychodzi ${prob4(cdfTrials(1, s.p, q90 - 1))}, przy ${fmtCountCase(q90, 'sesji', 'sesjach')} — ${prob4(cdfTrials(1, s.p, q90))}, więc ${fmtInt(q90)}.\n\nW tym losowaniu: średnia z ${fmtCountCase(N_TESTERS, 'wyniku', 'wyników')} ${fmtNum(dataMean(all), 1)}, mediana ${fmtNum(dataMedian(all), 1)}.`;
    },
    why: (s) => {
      const med = quantileTrials(1, s.p, Q50);
      const q90 = quantileTrials(1, s.p, Q90);
      return `Średnia (${fmtNum(meanOf(1, s.p), 1)}) leży daleko na prawo od najczęstszej wartości 1, a nawet od mediany (${fmtInt(med)}): wyniki po kilkadziesiąt i więcej sesji ciągną ją w górę. To [[długi ogon]] w prawo. Połowa testerów kończy w ${fmtCountCase(med, 'sesji', 'sesjach')}, a mniej więcej co dziesiąty potrzebuje ponad ${sesjiGen(q90)}. Przy małym p odchylenie jest prawie równe średniej — to znak rozpoznawczy takiego czekania. W następnym kroku sprawdzimy, co to znaczy dla planu testów.`;
    },
    formulas: (s) => [meanFormula(1, s.p, false), sdFormula(1, s.p, false), enoughFormula(s.p, quantileTrials(1, s.p, Q50), 'mediana'), enoughFormula(s.p, quantileTrials(1, s.p, Q90), 'q90')],
    apply: (s) => ({ ...s, phase: 'srednia', p: P0, k: 1 }),
  },
  {
    id: 'plan',
    title: 'Plan „na średnią”',
    predict: predictPlan,
    what: (s) => {
      const c = countAtMost(totals(s), PLAN);
      const q90 = quantileTrials(1, s.p, Q90);
      return `Każdy tester dostaje budżet ${sesjiGen(PLAN)}, czyli średnią. Słupki na prawo od budżetu są pomarańczowe — tym testerom budżet nie wystarczył. Ze wzoru wystarcza ${enoughText(s.p, PLAN)}, czyli ${fmtPct(cdfTrials(1, s.p, PLAN))} testerów. W tym losowaniu: ${fmtInt(c)} / ${fmtInt(N_TESTERS)} = ${fmtPct(c / N_TESTERS, 1)}.\n\nŻeby błąd znalazło ${fmtPct(Q90)} testerów, trzeba ${sesjiGen(q90)}: ${enoughText(s.p, q90)}. To ${krotnie(q90 / PLAN)} więcej niż średnia.`;
    },
    why: (s) => {
      const fail = 1 - cdfTrials(1, s.p, PLAN);
      const every = Math.round(1 / fail);
      const which = ORDINAL[every] ? ` — mniej więcej w co ${ORDINAL[every]} przypadku` : '';
      return `Plan na średnią zawodzi u ${fmtPct(fail)} testerów${which}. Średnia odpowiada na pytanie „ile sesji zużyjemy łącznie na wielu testerów”. Plan dla jednego testera to pytanie o percentyl: ile sesji wystarczy w ${fmtInt(Q90 * 10)} przypadkach na 10. Do planowania bierz percentyl, nie średnią. W następnym kroku wracamy do pytania o ${fmtCount(K0, 'nagranie', 'nagrania', 'nagrań')}.`;
    },
    formulas: (s) => {
      const c = countAtMost(totals(s), PLAN);
      return [
        enoughFormula(s.p, PLAN, 'dane'),
        { result: term('odsetek w tym losowaniu', c / N_TESTERS, fmtFixed(c / N_TESTERS, 3), 'dane'), expr: [term(`testerzy z wynikiem najwyżej ${fmtInt(PLAN)}`, c, fmtInt(c), 'dane'), '/', term('wszyscy testerzy', N_TESTERS, fmtInt(N_TESTERS))] },
        enoughFormula(s.p, quantileTrials(1, s.p, Q90), 'q90'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'plan', p: P0, k: 1 }),
  },
  {
    id: 'ktego',
    title: 'Do k-tego błędu',
    what: (s) => {
      const w = tapeWaits(s);
      const sum = w.reduce((a, b) => a + b, 0);
      const theory = `Średnia = k / p = ${fmtInt(s.k)} / ${pText(s.p)} = ${fmtNum(meanOf(s.k, s.p), 1)} sesji, odchylenie = pierwiastek z (k × (1 − p)) / p ≈ ${one(sdOf(s.k, s.p))}.`;
      if (s.k === 1)
        return `Suwak k ustawiony na 1: to znowu czekanie na pierwszy błąd, czyli rozkład geometryczny. Tester ${fmtInt(T_NO)} trafił na błąd w sesji ${fmtInt(w[0])}. Rozkład liczby sesji do k-tego błędu to [[rozkład ujemny dwumianowy]] (negative binomial distribution) — przesuń suwak, żeby go zobaczyć. ${theory}`;
      return `Do zgłoszenia potrzeba ${bledowGen(s.k)}. Tester gra dalej po pierwszym błędzie i liczy od nowa, aż trafi następny: czas do błędu numer ${fmtInt(s.k)} to suma ${fmtCountCase(s.k, 'czekania', 'czekań')}. Tester ${fmtInt(T_NO)}: ${w.map(fmtInt).join(' + ')} = ${sesji(sum)}.\n\nLiczba sesji do zebrania k błędów ma [[rozkład ujemny dwumianowy]] (negative binomial distribution). ${theory}`;
    },
    why: (s) => {
      const sd1 = round(sdOf(1, s.p), 1);
      const m1 = round(meanOf(1, s.p), 1);
      const sdk = round(sdOf(s.k, s.p), 1);
      const mk = round(meanOf(s.k, s.p), 1);
      if (s.k === 1) return `Przy k = 1 odchylenie (${one(sd1)}) jest prawie równe średniej (${fmtNum(m1, 1)}). Przesuń suwak k: garb odsunie się od zera, a ogon skróci się w stosunku do średniej. Właśnie ten rozkład odpowiada na pytanie o ${fmtCount(K0, 'nagranie', 'nagrania', 'nagrań')}.`;
      return `Garb odsunął się od zera: zebranie ${bledowGen(s.k)} w kilku sesjach wymaga kilku trafień prawie z rzędu, więc zdarza się rzadko. Ogon jest krótszy w stosunku do średniej: odchylenie to ${one(sdk)} / ${fmtNum(mk, 1)} ≈ ${fmtFixed(round(sdk / mk, 2), 2)} średniej, a przy jednym błędzie ${one(sd1)} / ${fmtNum(m1, 1)} ≈ ${fmtFixed(round(sd1 / m1, 2), 2)}. Długie i krótkie czekania częściowo się wyrównują w sumie. Ten rozkład odpowiada na pytanie o ${fmtCount(K0, 'nagranie', 'nagrania', 'nagrań')} — zbierzemy odpowiedź w następnym kroku.`;
    },
    formulas: (s) => {
      const w = tapeWaits(s);
      const sum = w.reduce((a, b) => a + b, 0);
      const parts: LiveFormula['expr'] = [];
      w.forEach((x, j) => {
        if (j > 0) parts.push('+');
        parts.push(term(`czekanie na błąd numer ${fmtInt(j + 1)}`, x, fmtInt(x), 'blad'));
      });
      return [meanFormula(s.k, s.p), sdFormula(s.k, s.p), { result: term(`sesje testera ${fmtInt(T_NO)} ${doBledu(s.k)}`, sum, fmtInt(sum), 'blad'), expr: parts }];
    },
    controls: ['k'],
    apply: (s, env) => ({ ...s, phase: 'ktego', p: P0, k: sliderK(env) }),
    animate: { duration: 7, frame: ktegoFrame, lead: (_s, env) => `Taśma testera ${fmtInt(T_NO)} biegnie dalej po pierwszym błędzie, aż zbierze ${bledow(sliderK(env))}.` },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź, telemetria, pokrewne',
    what: (s) => {
      const m1 = meanOf(1, s.p);
      const mk = meanOf(K0, s.p);
      return `Odpowiedź na pytanie. Jedno nagranie: średnio ${fmtNum(m1, 1)} sesji, a ${sesjiGen(quantileTrials(1, s.p, Q90))}, żeby wystarczyło w ${fmtInt(Q90 * 10)} przypadkach na 10. ${fmtCount(K0, 'nagranie', 'nagrania', 'nagrań')}: średnio ${fmtNum(mk, 1)}, a ${sesjiGen(quantileTrials(K0, s.p, Q90))} dla ${fmtPct(Q90)} pewności. Plan na średnią (${fmtInt(K0)} × ${fmtNum(m1, 1)} = ${fmtNum(mk, 1)} sesji) wystarczy tylko w ${fmtPct(cdfTrials(K0, s.p, Math.round(mk)))} przypadków.\n\nTo samo czekanie w telemetrii: liczba wejść do Tunelu do pierwszego przycięcia, liczba prób teleportu do pierwszej udanej, liczba sesji użytkownika do pierwszej awarii. Jak rozpoznać je w danych: słupki maleją od 1 w prawo, a sąsiednie mają stały iloraz (ok. 1 − p). Przy małym p maleją tak powoli, że pierwsze słupki bywają w danych zamienione. Przy małym p odchylenie jest też prawie równe średniej.`;
    },
    why: () =>
      'Pokrewne rozkłady: zero-jedynkowy to jedna sesja z tej taśmy (lekcja 3.1); wykładniczy to to samo czekanie w ciągłym czasie (lekcja 3.10), a rozkład Erlanga — ciągły odpowiednik czekania na k-te zdarzenie (lekcja 3.11). Ujemny dwumianowy wróci w lekcji 3.5 jako model zliczeń bardziej rozrzuconych, niż przewiduje rozkład Poissona. Do planu testów bierz wysoki percentyl rozkładu czekania, nie średnią.',
    formulas: (s) => [
      {
        result: term(`plan na średnią: ${fmtCount(K0, 'nagranie', 'nagrania', 'nagrań')}`, meanOf(K0, s.p), fmtNum(meanOf(K0, s.p), 1), 'srednia'),
        expr: [term('liczba nagrań', K0, fmtInt(K0)), '×', term('średnia na jedno nagranie', meanOf(1, s.p), fmtNum(meanOf(1, s.p), 1))],
        note: `Wystarcza tylko w ${fmtPct(cdfTrials(K0, s.p, Math.round(meanOf(K0, s.p))))} przypadków; plan na ${fmtPct(Q90)} to ${sesjiGen(quantileTrials(K0, s.p, Q90))}.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz', p: P0, k: K0 }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.3',
  title: 'Ile sesji, zanim błąd się pokaże?',
  part: 3,
  level: 'pogłębienie',
  requires: ['3.1'],
  defaultSeed: DEFAULT_SEED,
  question: `Błąd „zawieszenie przy teleporcie” występuje w ${fmtPct(P0)} sesji. Tester ma go odtworzyć i nagrać ${fmtCount(K0, 'raz', 'razy', 'razy')} do zgłoszenia. Ile sesji testowych zaplanować: średnio, a ile, żeby w ${fmtInt(Q90 * 10)} przypadkach na 10 wystarczyło? A jeśli wystarczy jedno nagranie?`,
  params: [
    { id: 'p', label: 'Szansa błędu w sesji p', help: 'Te same liczby z generatora, inna szansa błędu.', kind: 'slider', default: P0, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => pText(v) },
    { id: 'k', label: 'Liczba błędów do zebrania k', kind: 'slider', default: K0, min: K_SLIDER.min, max: K_SLIDER.max, step: K_SLIDER.step, format: (v) => fmtInt(v) },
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
