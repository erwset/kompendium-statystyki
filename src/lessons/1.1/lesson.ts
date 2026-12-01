/**
 * LEKCJA 1.1 „Średnia” — średnia jako punkt podparcia belki (specyfikacja: docs/specs/1.1.md).
 *
 * Układ plików: model.ts (stałe i obliczenia), scene.ts (obraz belki), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + przesunięcie klocka z suwaka (krok 5) + przełącznik widoku z góry (kroki 6–8) + „inny dzień”
 * z generatora Stacji (100 długości sesji, zdanie kontrolne w kroku 8). Kroki 1–8 liczą na stałym zestawie
 * z model.ts; wszystko, co widać, jest liczone z tego zestawu albo ze stanu.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { median } from '../../stats/describe';
import {
  AXIS_BIG,
  AXIS_SMALL,
  DAY_N,
  EXAMPLE_K,
  EXTRA,
  EXTRA_FACTOR,
  GUESS3,
  GUESS3_FALLBACK,
  GUESS7,
  HALL,
  MOVED,
  SHIFT_DEFAULT,
  SHIFT_SLIDER,
  STEP_ORDER,
  STREAM_DAY,
  axisFor,
  countBelow,
  drawDurations,
  guessVerdict,
  hallValues,
  meanOf,
  runningMeans,
  tiltDeg,
  total,
  type StepId,
} from './model';
import { CAM_FRONT, CAM_TOP, beamScene, minTxt, sesjachMsc, sesji, sesjiDop, valTxt, type BeamLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks, testerFormulas, testerReveal } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 5: przesunięcie najdłuższej sesji (min); poza krokiem 5 — null. */
  shift: number | null;
  /** Kroki 6–8: ślad oglądany z góry. */
  top: boolean;
  /** Inny dzień w Holu z generatora Stacji (min) — zależy od ziarna. */
  day: number[];
}

export const PREDICT_BELKA = '1.1-p-belka';
export const PREDICT_TESTER = '1.1-p-tester';

function setup(env: Env): State {
  return { phase: 'pytanie', shift: null, top: false, day: drawDurations(DAY_N, env.rng(STREAM_DAY)) };
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const N = HALL.length;
const M0 = meanOf(HALL);
const RM = runningMeans(HALL);
const ALL = hallValues(null, true);
const M1 = meanOf(ALL);
const RM_ALL = runningMeans(ALL);
const MIN0 = Math.min(...HALL);
const MAX0 = Math.max(...HALL);
const MID_RANGE = (MIN0 + MAX0) / 2;
const MEDIAN0 = median(HALL);
/** Krok 6: przesunięcia średniej bieżącej przez sesje 2…n (RUN_STEPS[k − 2] = zmiana po k-tej sesji). */
export const RUN_STEPS = RM.slice(1).map((m, i) => m - RM[i]);
/** Tyle ostatnich sesji opisuje zdanie „ruszyły podparciem o mniej niż …”. */
const RUN_LAST = 4;
/** Górna granica ich przesunięć, zaokrąglona w górę do 0,1 min. */
export const RUN_LAST_BOUND = Math.ceil((Math.max(...RUN_STEPS.slice(-RUN_LAST).map(Math.abs)) + 1e-9) * 10) / 10;
/** Numer sesji (od 1), która przesunęła średnią bieżącą najmocniej. */
export const RUN_BIG_K = RUN_STEPS.reduce((best, d, i) => (Math.abs(d) > Math.abs(RUN_STEPS[best]) ? i : best), 0) + 2;
/** Klocki bez dwóch skrajnych i ich podział względem środka rozstępu (komentarz do predykcji w kroku 3). */
const INNER = HALL.filter((v) => v !== MIN0 && v !== MAX0);
const INNER_LEFT = INNER.filter((v) => v < MID_RANGE);
const INNER_RIGHT = INNER.filter((v) => v > MID_RANGE);

const guessOf = (env: Env, id: string): number | null => {
  const v = env.answers[id];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

// ───────────────────────────── co jest na scenie w danej fazie ─────────────────────────────

interface Config {
  values: number[];
  D: number;
  /** Położenie podparcia (null = belka leży na podpórkach). */
  fulcrum: number | null;
  trail: number;
  extra: boolean;
}

function config(s: State): Config {
  switch (s.phase) {
    case 'pytanie':
      return { values: [], D: AXIS_SMALL, fulcrum: null, trail: 0, extra: false };
    case 'sesje':
    case 'rachunek':
      return { values: [...HALL], D: AXIS_SMALL, fulcrum: null, trail: 0, extra: false };
    case 'belka':
    case 'odchylenia':
      return { values: [...HALL], D: AXIS_SMALL, fulcrum: M0, trail: 0, extra: false };
    case 'klocek': {
      const v = hallValues(s.shift ?? SHIFT_DEFAULT, false);
      return { values: v, D: axisFor(Math.max(...v)), fulcrum: meanOf(v), trail: 0, extra: false };
    }
    case 'biezaca':
      return { values: [...HALL], D: AXIS_SMALL, fulcrum: M0, trail: N, extra: false };
    case 'tester':
    case 'odpowiedz':
      return { values: [...ALL], D: AXIS_BIG, fulcrum: M1, trail: N + 1, extra: true };
  }
}

/** Wartości pokazane na belce w danym stanie (do testów). */
export const valuesOf = (s: State): number[] => config(s).values;

const footerOf = (c: Config): string => (c.extra ? `${sesji(c.values.length)}: ${sesjiDop(N)} z Holu i sesja testera` : `${sesji(N)} z Holu`);

function look(s: State, _env: Env, over: Partial<BeamLook> = {}): BeamLook {
  const c = config(s);
  const hasFulcrum = c.fulcrum !== null;
  const top = s.top && c.trail > 0;
  const base: BeamLook = {
    values: c.values,
    D: c.D,
    fulcrum: c.fulcrum ?? GUESS3_FALLBACK,
    fulcrumOpacity: hasFulcrum ? 1 : 0,
    tilt: 0,
    posts: hasFulcrum ? 0 : 1,
    orange: (i) => (s.phase === 'klocek' && i === MOVED) || (c.extra && i === N),
    showValues: c.D === AXIS_SMALL && !top,
    footer: c.values.length > 0 && !top ? footerOf(c) : undefined,
    fulcrumText: hasFulcrum && !top ? `podparcie: ${minTxt(c.fulcrum!)}` : undefined,
    trail: c.trail > 0 ? { means: c.extra ? RM_ALL : RM, count: c.trail, cap: N + 1, labels: top ? 'all' : 'last' } : undefined,
    topView: top,
    camera: top ? CAM_TOP : CAM_FRONT,
    caption: '',
  };
  return { ...base, ...over };
}

function view(s: State, env: Env): SceneSpec {
  const c = config(s);
  switch (s.phase) {
    case 'pytanie':
      return beamScene(look(s, env, { caption: 'Pusta belka leży na dwóch podpórkach nad osią długości sesji. Klocki-sesje spadną na nią w pierwszym kroku.' }));
    case 'sesje':
      return beamScene(look(s, env, { caption: 'Każdy niebieski klocek to jedna sesja. Stoi nad swoją długością na osi.' }));
    case 'rachunek':
      return beamScene(look(s, env, { caption: 'Najedź na składnik wzoru: podświetlą się klocki, które liczy.' }));
    case 'belka': {
      const g = guessOf(env, PREDICT_BELKA);
      return beamScene(
        look(s, env, {
          guess: g === null ? undefined : { value: g, text: `Twój typ: ${minTxt(g)}` },
          caption: 'Podpórki zniknęły. Belka stoi na jednym punkcie podparcia (trójkąt w kolorze średniej) i jest pozioma.',
        }),
      );
    }
    case 'odchylenia':
      return beamScene(
        look(s, env, {
          deviations: { opacity: 1 },
          caption: 'Nad belką od każdego klocka do linii średniej biegnie odcinek: pomarańczowy z lewej (sesja krótsza), niebieski z prawej (dłuższa).',
        }),
      );
    case 'klocek':
      return beamScene(look(s, env, { caption: `Pomarańczowy klocek to przesunięta sesja. Podparcie stoi w nowej średniej, więc belka znów jest pozioma.` }));
    case 'biezaca':
      return beamScene(
        look(s, env, {
          caption: s.top
            ? 'Widok z góry: każda kulka to średnia po kolejnych sesjach; numer sesji rośnie w górę, średnia w prawo.'
            : 'W głąb sceny: kulka po każdej kolejnej sesji stoi w miejscu ówczesnej średniej. Ślad uspokaja się przy podparciu.',
        }),
      );
    case 'tester': {
      const g = guessOf(env, PREDICT_TESTER);
      return beamScene(
        look(s, env, {
          guess: g === null || s.top ? undefined : { value: g, text: `Twój typ: ${minTxt(g)}` },
          caption: s.top
            ? 'Widok z góry: ostatnia kulka, po sesji testera, odskakuje daleko w prawo.'
            : `Oś sięga teraz ${fmtInt(AXIS_BIG)} minut. Pomarańczowy klocek to sesja testera; ślad w głębi robi skok.`,
        }),
      );
    }
    case 'odpowiedz': {
      const below = countBelow(c.values, c.fulcrum!);
      return beamScene(
        look(s, env, {
          tagsOf: (i) => [c.values[i] < c.fulcrum! ? 'krotsze' : 'dluzsze'],
          counter: s.top ? undefined : { text: `krótszych od średniej: ${fmtInt(below)} z ${fmtInt(c.values.length)}`, opacity: 1 },
          emphasize: ['krotsze', 'srednia'],
          caption: `Wyróżnione są sesje krótsze od średniej. Na prawo od podparcia ${verbFor(c.values.length - below, 'została', 'zostały', 'zostało')} tylko ${sesji(c.values.length - below)}.`,
        }),
      );
    }
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: klocki spadają po kolei, w kolejności zapisu. */
function dropFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const p = (i: number): number => phase(t, 0.08 * i, 0.08 * i + 0.24);
  return beamScene(
    look(next, env, {
      drop: (i) => ({ dy: (1 - p(i)) * 6, opacity: Math.min(1, p(i) * 4) }),
      footer: footerOf(config(next)),
      caption: 'Sesje spadają na belkę po kolei, w kolejności zapisu.',
    }),
  );
}

/** Krok 3: podparcie pojawia się w miejscu typu (belka się przechyla), potem jedzie do średniej. */
function balanceFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const g = guessOf(env, PREDICT_BELKA) ?? GUESS3_FALLBACK;
  const a = phase(t, 0, 0.3);
  const b = phase(t, 0.38, 1);
  const f = lerp(g, M0, b);
  return beamScene(
    look(next, env, {
      fulcrum: f,
      fulcrumOpacity: a,
      posts: 1 - a,
      tilt: tiltDeg(M0, f) * a,
      fulcrumText: undefined,
      caption: b <= 0 ? 'Podpórki znikają; podparcie staje tam, gdzie wskazał Twój typ.' : 'Podparcie jedzie, aż belka stanie poziomo.',
    }),
  );
}

/** Krok 5: (oś się wydłuża,) klocek odjeżdża, belka się przechyla, podparcie dojeżdża do nowej średniej. */
function moveFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const c = config(next);
  const shift = next.shift ?? SHIFT_DEFAULT;
  const a = phase(t, 0, 0.2);
  const b = phase(t, 0.22, 0.55);
  const d = phase(t, 0.62, 1);
  const values = hallValues(shift * b, false);
  const f = lerp(M0, c.fulcrum!, d);
  return beamScene(
    look(next, env, {
      values,
      D: lerp(AXIS_SMALL, c.D, a),
      fulcrum: f,
      tilt: tiltDeg(meanOf(values), f),
      showValues: c.D === AXIS_SMALL,
      fulcrumText: undefined,
      caption: d <= 0 ? 'Klocek odjeżdża; podparcie zostaje na miejscu, więc belka się przechyla.' : 'Podparcie jedzie do nowej średniej.',
    }),
  );
}

/** Krok 6: klocek wraca, sesje dochodzą jeszcze raz po kolei, a w głąb rośnie ślad średniej bieżącej. */
function runningFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const back = phase(t, 0, 0.12);
  const lift = phase(t, 0.14, 0.24);
  const shiftPrev = prev.shift ?? 0;
  const pc = config(prev);
  const values = hallValues(shiftPrev * (1 - back), false);
  const D = lerp(pc.D, AXIS_SMALL, back);
  if (lift < 1) {
    const f = lerp(pc.fulcrum ?? M0, M0, back);
    return beamScene(
      look(next, env, {
        values,
        D,
        fulcrum: f,
        drop: () => ({ dy: lift * 5, opacity: 1 - 0.75 * lift }),
        trail: undefined,
        showValues: D <= AXIS_SMALL + 1e-9,
        orange: (i) => i === MOVED && back < 1 && shiftPrev !== 0,
        fulcrumText: undefined,
        caption: 'Klocek wraca na swoje miejsce; sesje unoszą się, żeby dojść jeszcze raz po kolei.',
      }),
    );
  }
  const slot = (i: number): number => phase(t, 0.26 + 0.072 * i, 0.26 + 0.072 * i + 0.06);
  let landed = 0;
  for (let i = 0; i < N; i++) if (slot(i) >= 1) landed = i + 1;
  const moving = landed < N ? slot(landed) : 0;
  const fFrom = landed > 0 ? RM[landed - 1] : M0;
  const fTo = landed < N ? RM[landed] : M0;
  const f = landed === 0 ? lerp(M0, RM[0], moving) : lerp(fFrom, fTo, moving);
  return beamScene(
    look(next, env, {
      fulcrum: f,
      showValues: false,
      drop: (i) => ({ dy: (1 - slot(i)) * 5, opacity: 0.25 + 0.75 * slot(i) }),
      trail: { means: RM, count: landed, cap: N + 1, labels: 'last' },
      fulcrumText: undefined,
      caption: 'Sesje dochodzą po kolei. Po każdej podparcie staje w średniej dotychczasowych sesji, a w głębi przybywa kulka.',
    }),
  );
}

/** Krok 7: oś 0–25 → 0–130, spada sesja testera, belka się przechyla, podparcie jedzie do nowej średniej. */
function testerFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const a = phase(t, 0, 0.25);
  const b = phase(t, 0.27, 0.45);
  const c = phase(t, 0.47, 0.6);
  const d = phase(t, 0.62, 1);
  const f = lerp(M0, M1, d);
  const tiltFull = tiltDeg(M1, M0);
  const means = [...RM, f];
  return beamScene(
    look(next, env, {
      D: lerp(AXIS_SMALL, AXIS_BIG, a),
      fulcrum: f,
      tilt: d > 0 ? tiltDeg(M1, f) : tiltFull * c,
      drop: (i) => (i === N ? { dy: (1 - b) * 6, opacity: Math.min(1, b * 4) } : { dy: 0, opacity: 1 }),
      showValues: false,
      trail: { means, count: d > 0 ? N + 1 : N, cap: N + 1, labels: 'last' },
      fulcrumText: undefined,
      guess: undefined,
      caption: d <= 0 ? 'Oś się wydłuża i spada sesja testera; podparcie jeszcze stoi w starej średniej.' : 'Podparcie jedzie do nowej średniej, ślad w głębi skacze.',
    }),
  );
}

// ───────────────────────────── wzory ─────────────────────────────

const sumTerm = (v: number, label = 'suma długości') => ({ label, value: v, text: valTxt(v), tag: 'sesje' });
const countTerm = (n: number, label = 'liczba sesji') => ({ label, value: n, text: fmtInt(n), tag: 'sesje' });
const meanTerm = (v: number, label: string, tag = 'srednia') => ({ label, value: v, text: fmtNum(v, 2), tag });

function meanFormula(values: readonly number[], label: string): LiveFormula {
  const T = total(values);
  return { result: meanTerm(T / values.length, label), expr: [sumTerm(T), '/', countTerm(values.length)] };
}

function sumFormula(values: readonly number[]): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  values.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push({ label: `sesja ${fmtInt(i + 1)}`, value: v, text: valTxt(v), tag: `s${i + 1}` });
  });
  return { result: sumTerm(total(values)), expr };
}

/** Krok aktualizacji średniej bieżącej po k-tej wartości (k od 2). */
function updateFormula(values: readonly number[], k: number, label: string): LiveFormula {
  const rm = runningMeans(values);
  const old = rm[k - 2];
  const shownOld = Math.round(old * 100) / 100;
  const v = values[k - 1];
  return {
    result: { label, value: shownOld + (v - shownOld) / k, text: fmtNum(shownOld + (v - shownOld) / k, 2), tag: `slad-${k}` },
    expr: [
      { label: 'stara średnia', value: old, text: fmtNum(old, 2), tag: `slad-${k - 1}` },
      '+',
      '(',
      { label: 'nowa wartość', value: v, text: valTxt(v), tag: `s${k}` },
      '−',
      { label: 'stara średnia', value: old, text: fmtNum(old, 2), tag: `slad-${k - 1}` },
      ')',
      '/',
      { label: 'nowa liczba', value: k, text: fmtInt(k), tag: 'sesje' },
    ],
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const minFmt = (v: number): string => minTxt(v);

const predictBalance: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BELKA,
  title: 'gdzie postawić podparcie',
  prompt: 'Belka z klockami ma stanąć na jednym punkcie podparcia. **Gdzie postawić podparcie, żeby belka stała poziomo?** Ustaw suwak na osi długości sesji.',
  input: { type: 'slider', min: GUESS3.min, max: GUESS3.max, step: GUESS3.step, format: minFmt },
  hints: [
    'Belka stoi poziomo, gdy z lewej i z prawej ciągnie ją tyle samo. Liczy się nie liczba klocków po każdej stronie, tylko to, jak daleko stoją.',
    'Klocek daleko od podparcia ciągnie mocniej niż klocek tuż obok. Jeden daleki klocek z prawej może zrównoważyć kilka bliskich z lewej.',
    'Taki punkt policzyliśmy już w poprzednim kroku: to suma długości podzielona przez liczbę sesji.',
  ],
  explanation: 'Belka stoi poziomo dokładnie nad średnią. Środek między najkrótszą a najdłuższą sesją i środek szeregu klocków to inne punkty: każdy pomija część informacji o tym, jak daleko stoją pozostałe klocki.',
  reveal(answer) {
    const g = num(Number(answer), NaN);
    const verdict = Number.isFinite(g) ? guessVerdict(g, M0, GUESS3) : 'daleko';
    let comment: string;
    if (verdict === 'trafione') comment = `Tak: belka poziomuje się nad średnią. Każdy klocek ciągnie ją z siłą zależną od odległości od podparcia, a w średniej te siły się znoszą.`;
    else if (Math.abs(g - MID_RANGE) <= GUESS3.hit) comment = `${minTxt(MID_RANGE)} to środek między najkrótszą (${minTxt(MIN0)}) a najdłuższą sesją (${minTxt(MAX0)}). Ten punkt patrzy tylko na dwa skrajne klocki. Z pozostałych ${fmtInt(INNER.length)} klocków aż ${fmtInt(INNER_LEFT.length)} stoi na lewo od ${minTxt(MID_RANGE)}, a tylko ${fmtInt(INNER_RIGHT.length)} (${fmtList2(INNER_RIGHT)}) na prawo, więc lewa strona przeważa i belka przechyla się w lewo.`;
    else if (Math.abs(g - MEDIAN0) <= GUESS3.hit) comment = `${minTxt(MEDIAN0)} leży w połowie między dwoma środkowymi klockami. Taki środek szeregu liczy tylko, ile klocków stoi z każdej strony, a nie jak daleko — klocek ${minTxt(MAX0)} ciągnie belkę w prawo mocniej niż bliskie klocki z lewej. Środek szeregu ma własną nazwę ([[mediana]]) i własną lekcję 1.2.`;
    else if (g < M0) comment = 'Za bardzo w lewo: z prawej zostaje więcej „odległości” niż z lewej i belka przechyla się w prawo. Daleki klocek z prawej ciągnie mocno.';
    else comment = 'Za bardzo w prawo: klocki z lewej stoją razem dalej od podparcia niż te z prawej i belka przechyla się w lewo.';
    return { truthText: `${minTxt(M0)} — średnia z poprzedniego kroku`, verdict, comment };
  },
  samples: { correct: M0, wrong: MID_RANGE },
};

const predictTester: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TESTER,
  title: 'gdzie stanie podparcie po sesji testera',
  prompt: 'Do dziesięciu sesji z Holu dochodzi sesja testera, dziesięć razy dłuższa od średniej z raportu. **Gdzie stanie punkt podparcia?** Ustaw suwak na wydłużonej osi.',
  input: { type: 'slider', min: GUESS7.min, max: GUESS7.max, step: GUESS7.step, format: minFmt },
  hints: [
    'Średnia po dołożeniu wartości to nowa suma podzielona przez nową liczbę sesji.',
    'Nowa sesja nie waży tyle co wszystkie stare razem: jest jedną z jedenastu.',
    'Wzór z poprzedniego kroku: nowa średnia = stara średnia + (nowa wartość − stara średnia) / nowa liczba.',
  ],
  explanation: 'Jedna sesja przesuwa średnią o swoją odległość od starej średniej podzieloną przez nową liczbę sesji. Przy dalekiej wartości to dużo, nawet gdy sesji jest jedenaście.',
  reveal: (answer) => testerReveal(answer),
  samples: { correct: Math.round(M1 * 2) / 2, wrong: M0 + 1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const DEVS = HALL.map((v) => v - M0);
const SUM_NEG = DEVS.filter((d) => d < 0).reduce((a, d) => a + d, 0);
const SUM_POS = DEVS.filter((d) => d > 0).reduce((a, d) => a + d, 0);
const BELOW1 = countBelow(ALL, M1);

/** „9 sesji jest krótszych”, „1 sesja jest krótsza”. */

function dayStats(s: State): { n: number; m: number; below: number } {
  const m = meanOf(s.day);
  return { n: s.day.length, m, below: countBelow(s.day, m) };
}

const steps: Array<Step<State>> = [
  {
    id: 'sesje',
    title: `${fmtCount(N, 'sesja', 'sesje', 'sesji')} z Holu`,
    what: () =>
      `Na belkę po kolei spadają klocki: każdy to jedna sesja z raportu dziennego Holu, w kolejności zapisu. Klocek stoi nad swoją długością na osi: od ${minTxt(MIN0)} do ${minTxt(MAX0)}. Sesje różniące się o minutę stoją tuż obok siebie. Na razie belka leży na dwóch podpórkach na końcach.`,
    why: () => 'Najpierw dane, potem rachunek. Na belce widać od razu, gdzie sesji jest gęsto, a gdzie stoi jedna daleko. W następnym kroku policzymy średnią i zobaczymy, gdzie ta liczba wypada na osi.',
    apply: (s) => ({ ...s, phase: 'sesje' }),
    animate: { duration: 3.2, frame: dropFrame, lead: 'Sesje z raportu spadają na belkę po kolei.' },
  },
  {
    id: 'rachunek',
    title: 'Średnia jako rachunek',
    what: () =>
      `Dodajemy długości wszystkich ${sesjiDop(N)} i dzielimy przez ich liczbę: ${valTxt(total(HALL))} / ${fmtInt(N)} = ${fmtNum(M0, 2)}. To [[średnia]] (mean) z lekcji 0.1: ${minTxt(M0)}. Pod kartą ten sam rachunek jako wzór słowny; najedź na składnik, a podświetlą się klocki, które liczy.`,
    why: () => `Mamy liczbę. Za chwilę zobaczymy ją jako punkt na belce i sprawdzimy, co ją wyróżnia spośród innych „środków” tych samych danych.`,
    formulas: () => [sumFormula(HALL), { ...meanFormula(HALL, 'średnia'), note: 'Najedź na składnik wzoru: na scenie podświetlą się klocki, które liczy.' }],
    apply: (s) => ({ ...s, phase: 'rachunek' }),
  },
  {
    id: 'belka',
    title: 'Belka na jednym punkcie',
    what: (_s, env) => {
      const g = guessOf(env, PREDICT_BELKA);
      return `Podpórki znikają, a pod belką staje jeden punkt podparcia — najpierw tam, gdzie wskazał Twój typ${g === null ? '' : ` (${minTxt(g)})`}. Gdy podparcie nie stoi w średniej, belka się przechyla. Podparcie jedzie, aż belka stanie poziomo: w ${minTxt(M0)}, dokładnie w średniej.`;
    },
    why: () =>
      `Średnia to punkt równowagi (balance point) danych. Nie jest środkiem między najkrótszą a najdłuższą sesją (${minTxt(MID_RANGE)}) ani środkowym klockiem (${minTxt(MEDIAN0)}). W następnym kroku zobaczymy, dlaczego belka stoi akurat tutaj.`,
    predict: predictBalance,
    apply: (s) => ({ ...s, phase: 'belka' }),
    animate: { duration: 4, frame: balanceFrame, lead: 'Podpórki znikają; pod belką staje jeden punkt podparcia.' },
  },
  {
    id: 'odchylenia',
    title: 'Dlaczego właśnie tu',
    what: () =>
      `Nad belką od każdego klocka do linii średniej biegnie odcinek ze znakiem: [[odchylenie od średniej]] (deviation from the mean) = długość − średnia. Sesje krótsze mają odchylenie ujemne (pomarańczowe, z lewej), dłuższe — dodatnie (niebieskie, z prawej). Lewe razem dają ${fmtSigned(SUM_NEG, 0)}, prawe ${fmtSigned(SUM_POS, 0)}.`,
    why: () =>
      `„Równowaga” to po prostu zerowa suma odchyleń: z lewej brakuje tyle minut, ile z prawej zostaje w nadmiarze. Każdy klocek ciągnie belkę z siłą proporcjonalną do swojego odchylenia. Dlatego jeden daleki klocek z prawej równoważy kilka bliskich z lewej. Odchylenia wrócą w lekcji 1.4, gdzie mierzą rozrzut. W następnym kroku odsuniemy jeden klocek daleko.`,
    formulas: () => {
      const dv = HALL[MOVED] - M0;
      return [
        {
          result: { label: 'odchylenie najdłuższej sesji', value: dv, text: fmtSigned(dv, 0), tag: `s${MOVED + 1}` },
          expr: [
            { label: 'długość sesji', value: HALL[MOVED], text: valTxt(HALL[MOVED]), tag: `s${MOVED + 1}` },
            '−',
            meanTerm(M0, 'średnia'),
          ],
        },
        {
          result: { label: 'suma odchyleń', value: SUM_NEG + SUM_POS, text: fmtNum(SUM_NEG + SUM_POS, 0), tag: 'odchylenia' },
          expr: [{ label: 'odchylenia z lewej razem', value: SUM_NEG, text: fmtNum(SUM_NEG, 0), tag: 'lewe' }, '+', { label: 'odchylenia z prawej razem', value: SUM_POS, text: fmtNum(SUM_POS, 0), tag: 'prawe' }],
          note: 'Wynik zero nie jest przypadkiem tych danych: suma odchyleń od średniej wychodzi zero dla każdego zestawu liczb.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odchylenia' }),
  },
  {
    id: 'klocek',
    title: 'Jeden klocek daleko',
    what: (s) => {
      const sh = s.shift ?? SHIFT_DEFAULT;
      const v = hallValues(sh, false);
      const m = meanOf(v);
      const moved = sh === 0 ? `Klocek ${minTxt(HALL[MOVED])} stoi w miejscu (przesunięcie 0)` : `Klocek ${minTxt(HALL[MOVED])} jedzie do ${minTxt(v[MOVED])} (przesunięcie ${fmtSigned(sh, 0)} min)`;
      return `${moved}. Pomarańczowy kolor wyróżnia przesuniętą sesję. Podparcie najpierw zostaje w ${minTxt(M0)}, więc belka się przechyla; potem dojeżdża do nowej średniej: ${minTxt(m)}. Przesunięcie ustawiasz suwakiem pod kartą${axisFor(Math.max(...v)) === AXIS_SMALL ? '' : '; oś wydłuża się tak, żeby klocek się zmieścił'}.`;
    },
    why: (s) => {
      const sh = s.shift ?? SHIFT_DEFAULT;
      return `Suma rośnie dokładnie o przesunięcie klocka, a liczba sesji się nie zmienia, więc zmiana średniej = przesunięcie klocka / liczba sesji. Każda wartość ciągnie średnią proporcjonalnie do tego, jak daleko się odsunie${sh === 0 ? '' : `: ${fmtSigned(sh, 0)} min jednego klocka to ${sh > 0 ? '+' : ''}${fmtNum(sh / N, 1)} min średniej`}. Nie trzeba liczyć sumy od nowa. W następnym kroku policzymy średnią sesja po sesji.`;
    },
    controls: ['przesuniecie'],
    formulas: (s) => {
      const sh = s.shift ?? SHIFT_DEFAULT;
      const change = sh / N;
      return [
        {
          result: { label: 'zmiana średniej', value: change, text: fmtNum(change, 1), tag: 'srednia' },
          expr: [{ label: 'przesunięcie klocka', value: sh, text: fmtNum(sh, 0), tag: `s${MOVED + 1}` }, '/', countTerm(N)],
        },
        { result: meanTerm(M0 + change, 'nowa średnia'), expr: [meanTerm(M0, 'stara średnia', 'sesje'), '+', { label: 'zmiana średniej', value: change, text: fmtNum(change, 1), tag: 'srednia' }] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'klocek', shift: Math.round(num(env.params.przesuniecie, SHIFT_DEFAULT)) }),
    animate: { duration: 4.5, frame: moveFrame, lead: 'Jeden klocek odjeżdża daleko w prawo.' },
  },
  {
    id: 'biezaca',
    title: 'Średnia bieżąca',
    what: () =>
      `Klocek wraca na ${minTxt(HALL[MOVED])}. Sesje dochodzą jeszcze raz po kolei; po każdej podparcie staje w średniej sesji, które już są, a w głąb sceny przybywa kulka w tym miejscu. Po pierwszej sesji średnia to ${minTxt(RM[0])}, po drugiej ${minTxt(RM[1])}, … po ${sesjachMsc(N)} — ${minTxt(RM[N - 1])}. Przełącznik pod kartą pokazuje ślad z góry, jako wykres „numer sesji → średnia”.`,
    why: () =>
      `Tak liczy się średnią w strumieniu danych, sesja po sesji, bez trzymania wszystkich wartości: wystarczy stara średnia i liczba sesji. To [[średnia bieżąca]] (running mean). Waga nowej sesji maleje: przesuwa ona średnią o swoją odległość od niej podzieloną przez liczbę sesji. Dlatego ostatnie ${sesji(RUN_LAST)} ruszyły podparciem o mniej niż ${fmtNum(RUN_LAST_BOUND, 1)} min, choć ${fmtInt(RUN_BIG_K)}. sesja (${minTxt(HALL[RUN_BIG_K - 1])}) przesunęła je jeszcze o ${fmtNum(Math.abs(RUN_STEPS[RUN_BIG_K - 2]), 1)} min. Zostaje pytanie z raportu: co zrobi jedna bardzo długa sesja.`,
    controls: ['zGory'],
    formulas: () => [
      { ...updateFormula(HALL, EXAMPLE_K, `średnia po ${sesjachMsc(EXAMPLE_K)}`), note: `Po ${fmtInt(EXAMPLE_K)}. sesji (${minTxt(HALL[EXAMPLE_K - 1])}): nowa średnia = stara średnia + (nowa wartość − stara średnia) / nowa liczba.` },
      updateFormula(HALL, N, `średnia po ${sesjachMsc(N)}`),
    ],
    apply: (s, env) => ({ ...s, phase: 'biezaca', shift: null, top: env.params.zGory === true }),
    animate: { duration: 6, frame: runningFrame, lead: 'Sesje dochodzą jeszcze raz, po kolei.' },
  },
  {
    id: 'tester',
    title: 'Sesja testera',
    what: (_s, env) => {
      const g = guessOf(env, PREDICT_TESTER);
      return `Oś wydłuża się do ${fmtInt(AXIS_BIG)} min, a stare klocki zbijają się w lewo. Spada pomarańczowy klocek: sesja testera, ${minTxt(EXTRA)}. Podparcie stoi jeszcze w ${minTxt(M0)}, więc belka mocno się przechyla. Potem podparcie jedzie do ${minTxt(M1)}, a ślad w głębi robi skok.${g === null ? '' : ` Twój typ (${minTxt(g)}) stoi przy osi jako przerywana kreska.`}`;
    },
    why: () =>
      `Jedna sesja przesunęła średnią o ${minTxt(M1 - M0)}, choć jest jedną z ${fmtInt(ALL.length)}. Powód: stoi aż ${minTxt(EXTRA - M0)} od starej średniej, a tę odległość dzielimy tylko przez ${fmtInt(ALL.length)}. W następnym kroku sprawdzimy, czy nowa średnia dalej opisuje typową sesję.`,
    predict: predictTester,
    controls: ['zGory'],
    formulas: () => {
      const [update, direct] = testerFormulas();
      return [{ ...update, result: { ...update.result, tag: `slad-${N + 1}` } }, { ...direct, note: 'Ten sam wynik z nowej sumy i nowej liczby sesji.' }];
    },
    apply: (s, env) => ({ ...s, phase: 'tester', top: env.params.zGory === true }),
    animate: { duration: 5.5, frame: testerFrame, lead: 'Do sesji z Holu dochodzi sesja testera.' },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Licznik nad belką: krótszych od średniej jest ${fmtInt(BELOW1)} z ${fmtInt(ALL.length)} sesji; dłuższe są tylko ${fmtList2(ALL.filter((v) => v > M1))}. Jedna sesja ${M1 >= 1.8 * M0 ? 'prawie podwoiła' : 'mocno podniosła'} średnią: z ${minTxt(M0)} do ${minTxt(M1)}. Średnia odpowiada na pytanie „ile minut łącznie, rozłożone równo na sesje” (${fmtNum(M1, 2)} × ${fmtInt(ALL.length)} = ${valTxt(total(ALL))}), a nie „ile trwa typowa sesja”.`,
    why: (s) => {
      const d = dayStats(s);
      const most = d.below * 2 > d.n;
      return `Taka sesja to [[wartość odstająca]] (outlier): leży daleko od pozostałych. Co z nią zrobić, rozstrzyga lekcja 1.6; miarę dla typowej sesji dają lekcje 1.2 i 1.3. Granica jest taka: gdy dane mają długi ogon albo pojedyncze dalekie wartości, średnia przestaje opisywać typowy przypadek — ${fmtInt(BELOW1)} z ${sesjiDop(ALL.length)} ${verbFor(BELOW1, 'jest krótsza', 'są krótsze', 'jest krótszych')} od niej. To nie tylko jeden dzień: w ${sesjachMsc(d.n)} z innego dnia w Holu (generator Stacji) ${most ? 'też większość sesji była krótsza od średniej' : 'sesji krótszych od średniej było mniej niż połowa — tym razem nie większość'}: ${fmtInt(d.below)} z ${fmtInt(d.n)}.`;
    },
    controls: ['zGory'],
    formulas: (s) => {
      const d = dayStats(s);
      return [
        {
          result: { label: 'łączny czas sesji', value: total(ALL), text: valTxt(total(ALL)), tag: 'sesje' },
          expr: [meanTerm(M1, 'średnia'), '×', countTerm(ALL.length)],
        },
        {
          result: { label: 'odsetek sesji krótszych od średniej', value: BELOW1 / ALL.length, text: fmtPct(BELOW1 / ALL.length), tag: 'krotsze' },
          expr: [{ label: 'sesje krótsze od średniej', value: BELOW1, text: fmtInt(BELOW1), tag: 'krotsze' }, '/', countTerm(ALL.length)],
          note: `Inny dzień w Holu z generatora Stacji: średnia ${fmtFixed(d.m, 2)} min, krótszych od niej ${fmtInt(d.below)} z ${fmtInt(d.n)} (${fmtPct(d.below / d.n)}).`,
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', top: env.params.zGory === true }),
  },
];

/** „23 i 120”, „a, b i c” — długości z jednostką na końcu. */
function fmtList2(values: number[]): string {
  const t = values.map(valTxt);
  const body = t.length <= 1 ? t.join('') : `${t.slice(0, -1).join(', ')} i ${t[t.length - 1]}`;
  return `${body} min`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.1: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (kryteria: tests/lessons/1.1.test.ts, „przebieg domyślny”): w piaskownicy 10 sesji mieści się
 * na osi 0–25 min ze średnią typową dla Holu, „inny dzień” i pokaz pułapki 1 dają typowy odsetek sesji krótszych od średniej.
 * Kroki 1–8 od ziarna nie zależą.
 */
export const DEFAULT_SEED_1_1 = 23;

const lesson: Lesson<State> = {
  id: '1.1',
  title: 'Co jedna dwugodzinna sesja robi ze średnią?',
  part: 1,
  level: 'rdzeń',
  requires: ['0.1', '0.3'],
  defaultSeed: DEFAULT_SEED_1_1,
  question: () =>
    `W raporcie dziennym stoi: „średnia długość sesji w Holu = ${minTxt(M0)}” (${sesji(N)}). Wieczorem dochodzi jedna sesja testera, która trwała ${minTxt(EXTRA)} — ${fmtInt(EXTRA_FACTOR)} razy dłużej niż przeciętna. **Ile wynosi teraz średnia i czy dalej opisuje typową sesję?**`,
  params: [
    {
      id: 'przesuniecie',
      label: 'Przesunięcie klocka',
      help: `O ile minut przesunąć najdłuższą sesję (${minTxt(HALL[MOVED])}). Pozostałe sesje zostają na miejscu.`,
      kind: 'slider',
      default: SHIFT_DEFAULT,
      min: SHIFT_SLIDER.min,
      max: SHIFT_SLIDER.max,
      step: SHIFT_SLIDER.step,
      format: (v) => `${fmtSigned(v, 0)} min`,
    },
    { id: 'zGory', label: 'Ślad średniej z góry', help: 'Kamera nad sceną: ślad średniej bieżącej jako wykres „numer sesji → średnia”.', kind: 'toggle', default: false },
  ],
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
export { config as phaseConfig };
