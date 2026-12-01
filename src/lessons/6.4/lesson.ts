/**
 * LEKCJA 6.4 „Który przepis lepiej trafia w wadliwy fragment podłogi?” — dobry estymator (docs/specs/6.4.md).
 *
 * Układ plików: model.ts (stałe, losowanie zdarzeń, miary przepisu), scene.ts (trzy tarcze), lesson.ts (stan,
 * kroki, animacja — ten plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: strzały przepisów A (średnia) i B (mediana) z DAYS dni przy n zdarzeniach dziennie
 * oraz zdarzenia pierwszego dnia. Strzały C, obciążenie, rozrzut i błąd łączny liczone są z tych tablic.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sortedCopy } from '../../stats/describe';
import {
  ANCHORS,
  ARENA_CENTER,
  CELL,
  DAYS,
  ESTS,
  N0,
  N_STEP5,
  N_VALUES,
  OFFSET,
  PATCH,
  RING,
  SCATTER_SHARE,
  SHRINK,
  STEP_ORDER,
  bestOf,
  distOf,
  meanBiasLimit,
  scoreOf,
  shown,
  shrinkShots,
  simsFor,
  stepNo,
  truthAt,
  type Est,
  type Score,
  type StepId,
} from './model';
import { NAME, RECIPE, biasFormula, dni, m, peakOf, przyZdarzeniach, rmseChain, rmseFormula, spreadFormula, t2, targetsScene, zdarzen, type TargetsOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Zdarzeń dziennie. */
  n: number;
  /** Strzały A i B ze wszystkich dni (względem prawdy) i zdarzenia pierwszego dnia. */
  a: Float64Array;
  b: Float64Array;
  day0: Float64Array;
  /** Ile dni pokazujemy (0 — sama tarcza, 1 — jeden dzień, DAYS — wszystkie). */
  days: number;
}

export const PREDICT_BEST = '6.4-p-najblizej';
const TRUTH = truthAt(OFFSET);

function withN(s: State, n: number, env: Env): State {
  const sims = simsFor(env, n);
  return { ...s, n, a: sims.a, b: sims.b, day0: sims.day0 };
}

function setup(env: Env): State {
  const sims = simsFor(env, N0);
  return { phase: 'pytanie', n: N0, a: sims.a, b: sims.b, day0: sims.day0, days: 0 };
}

// ───────────────────────────── wartości pochodne ─────────────────────────────

const shotsCache = new WeakMap<Float64Array, Record<Est, Float64Array>>();

/** Strzały trzech przepisów (C liczony ze strzałów A). */
export function shotsOf(s: Pick<State, 'a' | 'b'>): Record<Est, Float64Array> {
  let r = shotsCache.get(s.a);
  if (!r) {
    r = { A: s.a, B: s.b, C: shrinkShots(s.a, SHRINK, OFFSET) };
    shotsCache.set(s.a, r);
  }
  return r;
}

const scoreCache = new WeakMap<Float64Array, Record<Est, Score>>();

/** Obciążenie, rozrzut i błąd łączny trzech przepisów ze wszystkich DAYS dni. */
export function scoresOf(s: Pick<State, 'a' | 'b'>): Record<Est, Score> {
  let r = scoreCache.get(s.a);
  if (!r) {
    const sh = shotsOf(s);
    r = { A: scoreOf(sh.A), B: scoreOf(sh.B), C: scoreOf(sh.C) };
    scoreCache.set(s.a, r);
  }
  return r;
}

/** Odległość pierwszego strzału przepisu od prawdy (m). */
export const firstMiss = (s: Pick<State, 'a' | 'b'>, e: Est): number => {
  const sh = shotsOf(s)[e];
  return distOf(sh[0], sh[1]);
};

const after = (s: State, id: StepId): boolean => s.phase !== 'pytanie' && stepNo(s.phase) >= stepNo(id);

/** „przepis B (mediana)”, „przepisy A (średnia) i B (mediana)”. */
const recipes = (es: Est[]): string => `${es.length === 1 ? 'przepis' : 'przepisy'} ${fmtList(es.map((e) => `${e} (${NAME[e]})`))}`;

/** Ile zdarzeń dnia leży poza wycinkiem PATCH × PATCH. */
function eventsOutside(day0: Float64Array): number {
  let k = 0;
  for (let i = 0; i < day0.length / 2; i++) if (Math.abs(day0[2 * i]) >= PATCH / 2 || Math.abs(day0[2 * i + 1]) >= PATCH / 2) k++;
  return k;
}

// ───────────────────────────── obraz ─────────────────────────────

function options(s: State): TargetsOptions {
  const many = s.days > 1;
  const scored = many && after(s, 'skladniki');
  return {
    shots: shotsOf(s),
    count: many ? s.days : 0,
    single: s.days === 1 ? 1 : undefined,
    events: s.phase === 'dzien' ? s.day0 : null,
    centers: scored ? scoresOf(s) : null,
    readouts: scored ? scoresOf(s) : null,
    withRmse: after(s, 'laczny'),
    truth: true,
    truthXZ: TRUTH,
    caption: captionOf(s),
  };
}

function captionOf(s: State): string {
  const tail = `Pierścienie co ${fmtNum(RING)} m wokół prawdziwego środka usterki, pionowy pręt w środku pierścieni — prawda.`;
  switch (s.phase) {
    case 'pytanie':
      return `Trzy tarcze: wycinki podłogi Areny ${fmtNum(PATCH)} × ${fmtNum(PATCH)} m wokół usterki, jeden na przepis. ${tail}`;
    case 'dzien': {
      const out = eventsOutside(s.day0);
      const extra = out > 0 ? ` ${zdarzen(out)} z tego dnia ${verbFor(out, 'leży', 'leżą', 'leży')} poza wycinkiem.` : '';
      return `Niebieskie kulki na środkowej tarczy: zdarzenia jednego dnia. Pomarańczowe kulki: strzał każdego przepisu.${extra}`;
    }
    case 'tysiac':
      return `Słupek nad kratką ${fmtNum(CELL)} × ${fmtNum(CELL)} m rośnie z każdym strzałem, który w nią trafi. ${tail}`;
    default:
      return `Pomarańczowy pręt: środek grupy strzałów. Pod tarczami: liczby z ${fmtInt(DAYS)} dni po ${zdarzen(s.n)}. ${tail}`;
  }
}

function view(s: State): SceneSpec {
  return targetsScene(options(s));
}

// ───────────────────────────── animacja: tysiąc dni ─────────────────────────────

/** Ile dni pokazane w chwili t: pierwsze 20 powoli, potem coraz szybciej. */
export function daysAt(t: number): number {
  const slow = 20;
  const mid = 0.4;
  if (t <= mid) return Math.max(1, Math.min(slow, 1 + Math.floor(((slow - 1) * t) / mid)));
  return Math.min(DAYS, slow + Math.floor((DAYS - slow) * ((t - mid) / (1 - mid)) ** 2));
}

const peakCache = new WeakMap<Float64Array, number>();
function finalPeak(s: State): number {
  let p = peakCache.get(s.a);
  if (p === undefined) {
    p = peakOf(shotsOf(s), DAYS);
    peakCache.set(s.a, p);
  }
  return p;
}

function manyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const d = daysAt(t);
  const fade = 1 - phase(t, 0, 0.15);
  return targetsScene({
    ...options(next),
    count: d,
    peak: finalPeak(next),
    single: fade > 0 ? fade : undefined,
    events: fade > 0 ? next.day0 : null,
    caption: `Dzień ${fmtInt(d)} z ${fmtInt(DAYS)}: każdy przepis liczy strzał ze zdarzeń tego dnia.`,
  });
}

// ───────────────────────────── wzory ─────────────────────────────


/** Średnia x zdarzeń pierwszego dnia: suma (pokazana z dwoma miejscami) / liczba. */
export function day0MeanX(s: Pick<State, 'day0'>): { sum: number; n: number; mean: number } {
  const n = s.day0.length / 2;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += TRUTH[0] + s.day0[2 * i];
  const total = shown(sum, 2);
  return { sum: total, n, mean: total / n };
}

/** Wartości x zdarzeń pierwszego dnia (bezwzględne, z dwoma miejscami), rosnąco. */
export function day0SortedX(s: Pick<State, 'day0'>): Float64Array {
  const n = s.day0.length / 2;
  const xs = new Float64Array(n);
  for (let i = 0; i < n; i++) xs[i] = shown(TRUTH[0] + s.day0[2 * i], 2);
  return sortedCopy(xs);
}

function day0Formulas(s: State): LiveFormula[] {
  const mx = day0MeanX(s);
  const meanShown = shown(mx.mean, 2);
  const xs = day0SortedX(s);
  const n = xs.length;
  const lo = (n - 1) >> 1;
  const hi = n >> 1;
  const med = n % 2 === 1 ? xs[lo] : (xs[lo] + xs[hi]) / 2;
  const cx = (1 - SHRINK) * meanShown + SHRINK * ARENA_CENTER[0];
  const out: LiveFormula[] = [
    {
      result: { label: 'A: średnia x (m)', value: mx.mean, text: fmtFixed(mx.mean, 2), tag: 'A' },
      expr: [t2('suma x wszystkich zdarzeń dnia (m)', mx.sum, 'zdarzenia'), '/', { label: 'liczba zdarzeń', value: n, text: fmtInt(n) }],
    },
  ];
  out.push(
    n % 2 === 1
      ? { result: { label: 'B: mediana x (m)', value: med, text: fmtFixed(med, 2), tag: 'B' }, expr: [t2(`${fmtInt(lo + 1)}. x od najmniejszej`, xs[lo], 'zdarzenia')] }
      : {
          result: { label: 'B: mediana x (m)', value: med, text: fmtFixed(med, 3), tag: 'B' },
          expr: ['(', t2(`${fmtInt(lo + 1)}. x od najmniejszej`, xs[lo], 'zdarzenia'), '+', t2(`${fmtInt(hi + 1)}. x od najmniejszej`, xs[hi], 'zdarzenia'), ')', '/', { label: 'liczba środkowych wartości', value: 2, text: '2' }],
          note: `Ustawiamy ${fmtInt(n)} wartości x rosnąco; przy parzystej liczbie mediana to średnia dwóch środkowych. To samo osobno dla z.`,
        },
  );
  out.push({
    result: { label: 'C: x strzału (m)', value: cx, text: fmtFixed(cx, 3), tag: 'C' },
    expr: [
      { label: 'waga średniej', value: 1 - SHRINK, text: fmtNum(1 - SHRINK, 2) },
      '×',
      t2('średnia x', meanShown, 'A'),
      '+',
      { label: 'waga środka Areny', value: SHRINK, text: fmtNum(SHRINK, 2) },
      '×',
      t2('x środka Areny', ARENA_CENTER[0]),
    ],
  });
  return out;
}

// ───────────────────────────── predykcja ─────────────────────────────

const ONE_THIRD = fmtPct(SCATTER_SHARE);
const PULL = SHRINK * OFFSET;
/** Stałe obciążenie A (ucięte rozproszone zdarzenia), bez losowania. */
const BIAS_A = meanBiasLimit();

const predictBest: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BEST,
  title: 'który przepis średnio najbliżej',
  prompt: `Każdy przepis będzie strzelał raz dziennie przez ${dni(DAYS)}. **Który przepis będzie średnio najbliżej usterki?**`,
  input: { type: 'choice', options: ESTS.map((e) => ({ id: e, text: `${e} — ${RECIPE[e]}` })) },
  revealAt: 'laczny',
  hints: [
    'Przypomnij sobie tarczę z lekcji 5.2: strzały mogą chybiać na dwa sposoby. Który przepis ma który kłopot?',
    `Około ${ONE_THIRD} zdarzeń to przycięcia rozsiane po okolicy, często metry od usterki. Średnia przesuwa się za każdym z nich, mediana — prawie wcale. C przyciąga każdy strzał do środka Areny, a usterka tam nie leży.`,
    `A: strzały wokół prawdy, ale szeroko. C: ciasno, ale cała grupa przesunięta o połowę odległości usterki od środka Areny, czyli ${m(PULL, 1)}. B: wokół prawdy i ciaśniej niż A. Średnio najbliżej będzie B.`,
  ],
  explanation: `Najbliżej średnio trafia B, mediana współrzędnych: nie jest przesunięta, a rozproszone przycięcia prawie jej nie ruszają. A też nie jest przesunięta, ale strzela szerzej; C strzela najciaśniej, tyle że stale obok usterki.`,
  reveal(answer, state) {
    const s = state as State;
    const sc = scoresOf(s);
    const best = bestOf(sc);
    const pick = (typeof answer === 'string' && (ESTS as readonly string[]).includes(answer) ? answer : 'A') as Est;
    const hit = best.includes(pick);
    const close = !hit && sc[pick].rmse <= 1.1 * Math.min(...ESTS.map((e) => sc[e].rmse));
    const why: Record<Est, string> = {
      A: `Średnia nie jest przesunięta (obciążenie ${m(sc.A.bias)}), ale rozproszone przycięcia szarpią nią w każdym dniu: rozrzut ${m(sc.A.spread)}.`,
      B: `Mediana nie jest przesunięta (obciążenie ${m(sc.B.bias)}), a pojedyncze dalekie zdarzenia prawie jej nie ruszają: rozrzut ${m(sc.B.spread)}.`,
      C: `C ma najciaśniejszą grupę (rozrzut ${m(sc.C.spread)}), ale cała grupa stoi ${m(sc.C.bias)} od usterki — ten błąd powtarza się każdego dnia.`,
    };
    const order = ESTS.map((e) => `${e} ${m(sc[e].rmse)}`).join(', ');
    return {
      truthText: `średnio najbliżej: ${fmtList(best.map((e) => `${e} (${NAME[e]})`))}`,
      verdict: hit ? 'trafione' : close ? 'blisko' : 'daleko',
      comment: `Typowa odległość strzału od prawdy w tym losowaniu: ${order}. ${why[pick]}${hit ? '' : ` ${why[best[0]]}`}`,
    };
  },
  samples: { correct: 'B', wrong: 'C' },
};

// ───────────────────────────── kroki ─────────────────────────────

const nParam = (env: Env): number => {
  const v = env.params.n;
  return typeof v === 'number' && N_VALUES.includes(v) ? v : N_STEP5;
};

const fmtScores = (sc: Record<Est, Score>, key: 'bias' | 'spread' | 'rmse'): string => `A ${m(sc.A[key])}, B ${m(sc.B[key])}, C ${m(sc.C[key])}`;

/** „C wypada lepiej od A” / „gorzej od” / „tak samo jak”. */
function versus(x: number, y: number): string {
  if (x < y) return 'wypada lepiej od';
  if (x > y) return 'przegrywa z';
  return 'remisuje z';
}

function bestSentence(sc: Record<Est, Score>): string {
  const best = bestOf(sc);
  return best.length === 1 ? `Najmniejszy błąd łączny ma ${recipes(best)}: ${m(sc[best[0]].rmse)}.` : `Najmniejszy błąd łączny mają ex aequo ${recipes(best)}: ${m(sc[best[0]].rmse)}.`;
}

const steps: Array<Step<State>> = [
  {
    id: 'dzien',
    title: 'Jeden dzień, trzy przepisy',
    what: (s) => {
      const miss = ESTS.map((e) => `${e} o ${m(firstMiss(s, e))}`);
      return `Na środkowej tarczy niebieskie kulki to ${fmtCount(s.n, 'przycięcie', 'przycięcia', 'przycięć')} z jednego dnia. Każdy przepis liczy z nich jeden punkt, „strzał” — pomarańczową kulkę na swojej tarczy. A: ${RECIPE.A}. B: ${RECIPE.B}. C: ${RECIPE.C}, każda z wagą ${fmtNum(1 - SHRINK, 2)}. Przepis na liczenie oszacowania z próby to [[estymator]] (estimator); jego wynik na konkretnej próbie to [[oszacowanie]] (lekcja 0.1). Tego dnia strzały chybiają środka usterki: ${fmtList(miss)}.`;
    },
    why: (s) => {
      const d = ESTS.map((e) => shown(firstMiss(s, e), 2));
      const lo = Math.min(...d);
      const win = ESTS.filter((_, i) => d[i] === lo);
      return `Tego dnia najbliżej ${win.length === 1 ? 'trafił' : 'trafiły'} ${recipes(win)}. To jednak jeden dzień: inne zdarzenia dałyby inne strzały i może inną kolejność. Oceniamy przepis, a nie pojedynczy strzał — a z jednej próby przepisu ocenić się nie da. Dlatego w następnym kroku każdy przepis strzela przez ${dni(DAYS)}.`;
    },
    formulas: (s) => day0Formulas(s),
    apply: (s) => ({ ...s, phase: 'dzien', days: 1 }),
  },
  {
    id: 'tysiac',
    title: `${fmtInt(DAYS)} dni`,
    what: (s) =>
      `Każdy przepis strzela raz dziennie przez ${dni(DAYS)}, za każdym razem z ${zdarzen(s.n)} nowego dnia. Kulki już się nie mieszczą, więc podłogę tarczy dzielimy na kratki ${fmtNum(CELL)} × ${fmtNum(CELL)} m, a nad każdą kratką rośnie słupek: im wyższy, tym więcej dni trafiło w to miejsce. Skala słupków jest wspólna dla trzech tarcz.`,
    why: () =>
      `Każda górka to [[rozkład z prób]] (lekcja 6.1) jednego przepisu, tym razem rozłożony na płaszczyźnie. Wysoki, wąski szczyt znaczy, że przepis daje powtarzalne wyniki. Szczyt odsunięty od pręta w środku pierścieni znaczy, że przepis chybia stale w jedną stronę. Te dwie cechy zmierzymy w następnym kroku.`,
    predict: predictBest,
    apply: (s) => ({ ...s, phase: 'tysiac', days: DAYS }),
    animate: { duration: 7, frame: (p, n, t) => manyFrame(p, n, t), lead: `Każdy przepis strzela raz dziennie przez ${dni(DAYS)}; słupki zbierają trafienia.` },
  },
  {
    id: 'skladniki',
    title: 'Obciążenie i rozrzut',
    what: (s) => {
      const sc = scoresOf(s);
      return `Pomarańczowy pręt stoi w środku grupy strzałów (średnia ich pozycji). [[obciążenie|Obciążenie]] (bias, lekcja 5.2) to odległość tego środka od prawdy: ${fmtScores(sc, 'bias')}. Rozrzut to typowa odległość strzału od środka własnej grupy: pierwiastek ze średniego kwadratu tych odległości. Wynosi ${fmtScores(sc, 'spread')}.`;
    },
    why: (s) => {
      const sc = scoresOf(s);
      const tight = ESTS.filter((e) => sc[e].spread === Math.min(...ESTS.map((x) => sc[x].spread)));
      return `To dwa błędy z lekcji 5.2, teraz zmierzone dla przepisu, a nie dla jednej próby. Rozrzut to [[błąd standardowy]] z lekcji 6.2, tylko liczony w dwóch osiach naraz. A i B są prawie nieobciążone. A ma drobne stałe obciążenie ok. ${m(BIAS_A, 3)}: ściana Areny po stronie usterki stoi bliżej niż po przeciwnej i ucina więcej rozproszonych przycięć, więc ich środek leży trochę bliżej środka Areny. Resztę przesunięcia przy ${fmtInt(DAYS)} dniach dokłada sam los (setne części metra). C ściąga każdy strzał w stronę środka Areny, więc stoi ok. ${m(PULL, 1)} obok usterki. Najciaśniej strzela ${recipes(tight)}. Który błąd waży więcej? Następny krok łączy oba w jedną liczbę.`;
    },
    formulas: (s) => {
      const sc = scoresOf(s);
      return [biasFormula('C', sc.C), spreadFormula('A', sc.A), spreadFormula('B', sc.B), spreadFormula('C', sc.C)];
    },
    apply: (s) => ({ ...s, phase: 'skladniki' }),
  },
  {
    id: 'laczny',
    title: 'Błąd łączny',
    what: (s) => {
      const sc = scoresOf(s);
      return `Łączymy oba błędy w [[błąd łączny]] (root mean squared error, RMSE; jego kwadrat to mean squared error, MSE):pierwiastek ze średniego kwadratu odległości strzału od prawdy. Ten sam wynik daje pierwiastek z (obciążenie² + rozrzut²), bo kwadrat odległości od prawdy rozkłada się na część „środek grupy obok prawdy” i część „strzał obok środka grupy”. Dla C: ${rmseChain(sc.C)}. Dla A: ${m(sc.A.rmse)}, dla B: ${m(sc.B.rmse)}.`;
    },
    why: (s) => {
      const sc = scoresOf(s);
      const best = bestOf(sc);
      const bWins = best.length === 1 && best[0] === 'B';
      const reason = bWins ? ' Wygrywa mediana, bo rozproszone przycięcia szarpią średnią, a medianą prawie nie ruszają.' : '';
      return `Jedna liczba pozwala porównać przepisy. ${bestSentence(sc)}${reason} ${sc.C.rmse > sc.B.rmse ? `C przegrywa z B mimo najciaśniejszej grupy: przesunięcie o ${m(sc.C.bias)} powtarza się każdego dnia.` : `C ma najciaśniejszą grupę, ale przesunięcie o ${m(sc.C.bias)} powtarza się każdego dnia.`} W następnym kroku sprawdzimy, co się zmienia, gdy zdarzeń jest więcej.`;
    },
    formulas: (s) => {
      const sc = scoresOf(s);
      return ESTS.map((e) => rmseFormula(e, sc[e]));
    },
    apply: (s) => ({ ...s, phase: 'laczny' }),
  },
  {
    id: 'liczebnosc',
    title: 'Więcej zdarzeń dziennie',
    what: (s) => {
      const sc = scoresOf(s);
      return `Suwakiem pod kartą zmieniasz, ile zdarzeń przypada na dzień (${fmtList(N_VALUES.map((v) => fmtInt(v)), 'albo')}). Teraz: ${zdarzen(s.n)} dziennie, znowu ${dni(DAYS)}. Błąd łączny: ${fmtScores(sc, 'rmse')}. Obciążenie C: ${m(sc.C.bias)}.`;
    },
    why: (s) => {
      const sc = scoresOf(s);
      const a5 = ANCHORS[5];
      const now = `Przy ${przyZdarzeniach(s.n)} dziennie w tym losowaniu C ${versus(sc.C.rmse, sc.A.rmse)} A (${m(sc.C.rmse)} wobec ${m(sc.A.rmse)}).`;
      return `Grupy A i B kurczą się wokół pręta prawdy: przy coraz większej próbie wyniki przepisu skupiają się coraz ciaśniej wokół prawdy. Taka cecha przepisu to [[zgodność]] (consistency). Ściśle biorąc A celuje w środek wszystkich zdarzeń, a ten przez ucięte rozproszone przycięcia (krok ${stepNo('skladniki')}) leży ok. ${m(BIAS_A, 3)} od usterki. Błąd łączny A schodzi więc do ok. ${m(BIAS_A, 3)}, a nie do zera; B jest przesunięty jeszcze mniej. Grupa C kurczy się do punktu odsuniętego o ok. ${m(PULL, 1)}, więc jej błąd łączny nie spada poniżej tej odległości: C nie jest zgodny. Przy bardzo małych próbach bywa za to lepszy od średniej: przy ${przyZdarzeniach(5)} zwykle C ${m(a5.C[2])}, A ${m(a5.A[2])}, B ${m(a5.B[2])}. ${now}`;
    },
    formulas: (s) => {
      const sc = scoresOf(s);
      return ESTS.map((e) => rmseFormula(e, sc[e]));
    },
    controls: ['n'],
    apply: (s, env) => ({ ...withN(s, nParam(env), env), phase: 'liczebnosc' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const sc = scoresOf(s);
      const best = bestOf(sc);
      const head = best.length === 1 && best[0] === 'B' ? `Wybieramy medianę współrzędnych: błąd łączny ${m(sc.B.rmse)} wobec ${m(sc.A.rmse)} (średnia) i ${m(sc.C.rmse)} (pół na pół).` : `Przy ${przyZdarzeniach(N0)} dziennie: ${bestSentence(sc)}`;
      return `Wracamy do ok. ${zdarzen(N0)} dziennie, jak w pytaniu. ${head}`;
    },
    why: (s) => {
      const sc = scoresOf(s);
      return `Decyzję opieramy na błędzie łącznym, a nie na jednym z jego składników. Na samym obciążeniu A i B wyglądają równie dobrze (${m(sc.A.bias)} i ${m(sc.B.bias)}), na samym rozrzucie wygrywa C (${m(sc.C.spread)}). Mediana wygrywa tu dlatego, że ok. ${ONE_THIRD} zdarzeń to dalekie przycięcia. Bez nich lepsza byłaby średnia — sprawdź w piaskownicy.`;
    },
    formulas: (s) => {
      const sc = scoresOf(s);
      return [rmseFormula('B', sc.B)];
    },
    apply: (s, env) => ({ ...withN(s, N0, env), phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.4: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/6.4.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_4 = 13;

const lesson: Lesson<State> = {
  id: '6.4',
  title: 'Który przepis lepiej trafia w wadliwy fragment podłogi?',
  part: 6,
  level: 'pogłębienie',
  requires: ['5.2', '6.1', '6.2'],
  defaultSeed: DEFAULT_SEED_6_4,
  question: `W Arenie jest wadliwy fragment podłogi: awatary przenikają przez niego, a gra loguje przycięcie z pozycją. Dziennie mamy ok. ${zdarzen(N0)}, ale ok. ${ONE_THIRD} z nich to przycięcia rozsiane po okolicy (błędne pozycje, inne usterki). Trzech analityków proponuje trzy przepisy na „środek usterki” z jednego dnia: **A** — ${RECIPE.A}, **B** — ${RECIPE.B}, **C** — ${RECIPE.C}. Który przepis wybrać?`,
  params: [{ id: 'n', label: 'Zdarzeń dziennie', kind: 'slider', default: N_STEP5, values: [...N_VALUES], format: (v) => zdarzen(v), help: 'Ile zdarzeń przycięcia zbiera się jednego dnia.' }],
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
export const _test = { daysAt, manyFrame, eventsOutside };
