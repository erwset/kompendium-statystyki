/**
 * LEKCJA 1.4 „Rozrzut: rozstęp, IQR, wariancja, odchylenie standardowe, MAD” — dlaczego w Arenie szarpie,
 * skoro średnia jest taka sama.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe zestawy, miary rozrzutu (spreadOf), generatory czasów klatki i ładowania,
 *   scene.ts   — pasy z klockami, odcinkami i kwadratami, mieszanie wyglądów, histogram,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + 1000 czasów klatki z generatora (sprawdzenie w kroku 8). Kroki 1–7 i 9 liczą ze stałych zestawów.
 */
import { phase as phaseOf } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA,
  DEFAULT_SEED_1_4,
  ERR_INDEX,
  ERR_VALUE,
  HOL,
  HOL_ERR,
  N_BIG,
  RULE_PCT,
  STEP_ORDER,
  STREAM_BIG,
  S_ARENA,
  S_ERR,
  S_HOL,
  ZERO_FACTOR,
  BIG_ERR_INDEX,
  drawFrameTimes,
  spreadOf,
  stepNo,
  withZero,
  type Spread,
  type StepId,
} from './model';
import { STEPS_VIEW, TRACK, baseLane, fx, lanesScene, mixLane, sesji, type LaneLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Krok 8: czasy klatki 1000 sesji z generatora, w kolejności zapisu (bez błędu). */
  big: number[];
}

export const PREDICT_ERR = '1.4-p-blad';

if (S_HOL.mean !== S_ARENA.mean) throw new Error('Lekcja 1.4: średnie Holu i Areny mają być równe.');

function setup(env: Env): State {
  return { phase: 'pytanie', big: drawFrameTimes(env.rng(STREAM_BIG), N_BIG) };
}

const krok = (id: StepId): string => fmtInt(stepNo(id));
const ms = (x: number, d = 2): string => `${fx(x, d)} ms`;
const ms2 = (x: number, d = 2): string => `${fx(x, d)} ms²`;
const list = (xs: readonly number[]): string => xs.map((v) => fx(v)).join(', ');
const signedList = (xs: readonly number[]): string => xs.map((v) => (v > 0 ? `+${fx(v)}` : fx(v))).join(', ');
/** Dwie liczby obok siebie z tą samą liczbą miejsc: całkowite bez przecinka, inaczej dwa miejsca. */
const pair = (a: number, b: number): [string, string] => {
  const d = Number.isInteger(a) && Number.isInteger(b) ? 0 : 2;
  return [fmtFixed(a, d), fmtFixed(b, d)];
};
const f2 = (x: number): string => fmtFixed(x, 2);
/** Zaokrąglenie do 0,01 tak jak w fmtFixed (połówki w górę), żeby wzory i tabela pokazywały te same liczby. */
const round2 = (x: number): number => Math.sign(x) * (Math.round(Math.abs(x) * 100 * (1 + Number.EPSILON)) / 100);

// ───────────────────────────── wygląd kroków ─────────────────────────────

const TOP = 2.2;
const BOT = -5.6;
const REF_Y = 5.2;
const ERR_Y = -0.6;
const STACK_AT = 32;

type Looks = [LaneLook, LaneLook, LaneLook];

const errOrange = HOL.map((_, i) => i === ERR_INDEX);

function looksFor(p: Phase): Looks {
  const hol = baseLane('hol', 'Hol', HOL, TOP);
  const arena = baseLane('arena', 'Arena', ARENA, BOT);
  const ref: LaneLook = { ...baseLane('ref', 'Hol: przed', HOL, TOP), alpha: 0 };
  const both = (f: Partial<LaneLook>): Looks => [{ ...hol, ...f }, { ...arena, ...f }, ref];
  switch (p) {
    case 'pytanie':
      return [hol, arena, ref];
    case 'srednia':
      return both({ meanVis: 1 });
    case 'rozstep':
      return both({ meanVis: 1, range: 1 });
    case 'odchylenia':
      return both({ meanVis: 1, segs: 1 });
    case 'kwadraty':
      return both({ meanVis: 1, grow: 1, areaLabels: 1 });
    case 'bok':
      return both({ meanVis: 1, grow: 1, areaLabels: 1, stack: 1, sdSeg: 1 });
    case 'mediany':
      return both({ meanVis: 1, grow: 1, stack: 1, sqAlpha: 0, quart: 1, mad: 1 });
    case 'blad':
      return [
        { ...hol, name: 'Hol: błąd', values: [...HOL_ERR], shown: [...HOL_ERR], orange: errOrange, y: BOT, meanVis: 1, grow: 1, areaLabels: 1 },
        { ...arena, alpha: 0, meanVis: 1 },
        { ...ref, y: REF_Y },
      ];
    case 'przezyl': {
      const f: Partial<LaneLook> = { meanVis: 1, range: 1, quart: 1, sdSeg: 1, grow: 1, sqAlpha: 0 };
      return [
        { ...hol, ...f, name: 'Hol: po', values: [...HOL_ERR], shown: [...HOL_ERR], orange: errOrange, y: ERR_Y },
        { ...arena, alpha: 0, meanVis: 1 },
        { ...ref, ...f, y: REF_Y, alpha: 1 },
      ];
    }
    case 'odpowiedz': {
      const f: Partial<LaneLook> = { meanVis: 1, sdSeg: 1, quart: 1, grow: 1, sqAlpha: 0 };
      return [{ ...hol, ...f }, { ...arena, ...f }, { ...ref, ...f, y: REF_Y }];
    }
  }
}

const OPTS = { track: TRACK, view: STEPS_VIEW, stackAt: STACK_AT };

const CAPTIONS: Record<Phase, string> = {
  pytanie: 'Każdy klocek to jedna sesja, położenie na osi to jej średni czas klatki. U góry Hol, na dole Arena.',
  srednia: 'Trójkąt pod osią: średnia pasa. W obu pasach stoi w tym samym miejscu.',
  rozstep: 'Klamra nad pasem łączy najmniejszą i największą wartość: to rozstęp.',
  odchylenia: 'Niebieskie odcinki biegną od klocka do średniej. Liczby nad klockami to odchylenia ze znakiem.',
  kwadraty: 'Na każdym odcinku stoi kwadrat. Podpis to jego pole w ms².',
  bok: 'Obok osi stoi średni kwadrat. Gruby niebieski odcinek na osi to średnia ± odchylenie standardowe.',
  mediany: 'Przerywane linie: p25, mediana i p75. Liczby nad klockami to odległości od mediany bez znaku.',
  blad: 'Pomarańczowy klocek to sesja z błędnym zapisem. Jej kwadrat przykrywa resztę.',
  przezyl: 'U góry Hol przed błędem, na dole po. Tabela u dołu zestawia miary rozrzutu.',
  odpowiedz: 'Gruby niebieski odcinek: średnia ± odchylenie standardowe. Klamra między przerywanymi liniami: IQR.',
};

const cell = (text: string) => ({ text });

function overlayFor(s: State): OverlaySpec[] {
  const a = spreadOf(s.big);
  const b = spreadOf(withZero(s.big));
  const rows: Array<[string, (x: Spread) => number, string]> = [
    ['rozstęp', (x) => x.range, 'ms'],
    ['wariancja', (x) => x.variance, 'ms²'],
    ['odchylenie standardowe', (x) => x.sd, 'ms'],
    ['IQR', (x) => x.iqr, 'ms'],
    ['MAD', (x) => x.mad, 'ms'],
  ];
  return [
    {
      kind: 'table',
      id: 'przezyl',
      placement: 'bottom',
      columns: ['miara', 'Hol: przed', 'Hol: po', `${fmtInt(N_BIG)} sesji: przed`, 'po'],
      rows: rows.map(([name, f, unit]) => {
        const [p0, p1] = pair(f(S_HOL), f(S_ERR));
        return { header: name, cells: [cell(`${p0} ${unit}`), cell(`${p1} ${unit}`), cell(`${fmtFixed(f(a), 2)} ${unit}`), cell(`${fmtFixed(f(b), 2)} ${unit}`)] };
      }),
    },
  ];
}

function sceneOf(looks: LaneLook[], s: State, p: Phase): SceneSpec {
  return lanesScene(looks, { ...OPTS, caption: CAPTIONS[p], ...(p === 'przezyl' ? { overlays: overlayFor(s) } : {}) });
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  const hit = memo.get(s);
  if (hit) return hit;
  const spec = sceneOf(looksFor(s.phase), s, s.phase);
  memo.set(s, spec);
  return spec;
}

const mixAll = (a: Looks, b: Looks, p: number, over: Parameters<typeof mixLane>[3] = {}): LaneLook[] => a.map((l, i) => mixLane(l, b[i], p, over));

/** Klatka animacji: końce to dokładnie obrazy stanów, środek — mieszanka wyglądów. */
function frameWith(build: (t: number, a: Looks, b: Looks) => LaneLook[]) {
  return (prev: State, next: State, t: number): SceneSpec => {
    if (t <= 0) return view(prev);
    if (t >= 1) return view(next);
    return sceneOf(build(t, looksFor(prev.phase), looksFor(next.phase)), next, next.phase);
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, tag?: string, d = 2): FormulaTerm => ({ label, value, text: fx(value, d), ...(tag ? { tag } : {}) });
/** Składnik z dokładnie dwoma miejscami (liczby obok siebie w tym samym zapisie). */
const t2 = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value: round2(value), text: f2(value), ...(tag ? { tag } : {}) });
const countTerm = (n: number): FormulaTerm => ({ label: 'liczba sesji', value: n, text: fmtInt(n), tag: 'sesje' });

/**
 * Suma składników w kolejności sesji 1, 2, …, n (tak jak w tabeli i w kroku 4). Ujemny składnik po pierwszym
 * zapisujemy jako odejmowanie jego wartości bez minusa („−3 − 1 + 0 + 1 + 3”), a nie „+ (−1)”.
 */
function sumFormula(label: string, parts: readonly number[], what: string, total: number, tag: string): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  parts.forEach((v, i) => {
    const name = `${what} sesji ${fmtInt(i + 1)}`;
    if (i === 0) expr.push(term(name, v, `s${i}`));
    else if (v < 0) expr.push('−', term(`${name} (ujemne, bez minusa)`, -v, `s${i}`));
    else expr.push('+', term(name, v, `s${i}`));
  });
  return { result: term(label, total, tag), expr };
}

const meanFormula = (name: string, s: Spread): LiveFormula => ({ result: term(`średnia ${name}`, s.mean, 'srednia'), expr: [term('suma czasów klatki', s.sum, 'sesje'), '/', countTerm(s.n)] });
const rangeFormula = (name: string, s: Spread): LiveFormula => ({ result: term(`rozstęp ${name}`, s.range, 'rozstep'), expr: [term('największa wartość', s.max), '−', term('najmniejsza wartość', s.min)] });
const varFormula = (name: string, s: Spread): LiveFormula => ({ result: term(`wariancja ${name} (ms²)`, s.variance, 'kwadraty'), expr: [term('suma pól kwadratów', s.sumSq, 'kwadraty'), '/', countTerm(s.n)] });
const sdFormula = (name: string, s: Spread): LiveFormula => ({
  result: term(`odchylenie standardowe ${name} (ms)`, round2(s.sd), 'odchylenie'),
  expr: ['pierwiastek z (', term('wariancja', s.variance, 'kwadraty'), ')'],
});
const iqrFormula = (name: string, s: Spread): LiveFormula => ({ result: term(`IQR ${name}`, s.iqr, 'iqr'), expr: [term('p75', s.q3, 'iqr'), '−', term('p25', s.q1, 'iqr')] });
const madFormula = (name: string, s: Spread): LiveFormula => ({
  result: term(`MAD ${name}`, s.mad, 'mad'),
  expr: [term(`środkowa z odległości w szeregu ${list(s.distsSorted)}`, s.mad, 'mad')],
});

// ───────────────────────────── predykcja ─────────────────────────────

/** Granice odpowiedzi w predykcji kroku 7 (ile razy wzrośnie odchylenie). */
export const PRED_LOW = 2;
export const PRED_HIGH = 4;
const SD_RATIO = S_ERR.sd / S_HOL.sd;
const ratioClass = (r: number): string => (r < PRED_LOW ? 'mniej' : r <= PRED_HIGH ? 'kilka' : 'ponad');
const OLD_V = HOL[ERR_INDEX];

const predictErr: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ERR,
  title: 'ile razy wzrośnie odchylenie',
  prompt: `W logu Holu sesja ${ms(OLD_V)} dostaje błędny zapis: ${ms(ERR_VALUE)}. Pozostałe ${fmtInt(HOL.length - 1)} sesje się nie zmieniają.\n\n**Ile razy wzrośnie odchylenie standardowe Holu?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'mniej', text: `mniej niż ${krotnie(PRED_LOW)}` },
      { id: 'kilka', text: `od ${fmtInt(PRED_LOW)} do ${krotnie(PRED_HIGH)}` },
      { id: 'ponad', text: `ponad ${krotnie(PRED_HIGH)}` },
    ],
  },
  hints: [
    'Zmienia się nie tylko jedna sesja: przesuwa się też średnia, więc zmieniają się wszystkie odchylenia.',
    'Policz nową średnią, potem odchylenie błędnej sesji od niej. Pomyśl, jak duży będzie jej kwadrat w porównaniu z resztą.',
    `Nowa średnia = ${fmtInt(S_ERR.sum)} / ${fmtInt(S_ERR.n)} = ${fx(S_ERR.mean)}. Odchylenie błędnej sesji: ${fmtInt(ERR_VALUE)} − ${fx(S_ERR.mean)} = ${fx(S_ERR.devs[ERR_INDEX])}, kwadrat ${fx(S_ERR.squares[ERR_INDEX])}. Suma pól ${fx(S_ERR.sumSq)}, wariancja = ${fx(S_ERR.sumSq)} / ${fmtInt(S_ERR.n)} = ${fx(S_ERR.variance)}, odchylenie ${fx(S_ERR.sd)} ms, czyli ${fx(S_ERR.sd)} / ${fx(S_HOL.sd)} = ${fx(SD_RATIO, 1)} raza więcej.`,
  ],
  explanation: `Odchylenie rośnie z ${ms(S_HOL.sd)} do ${ms(S_ERR.sd)}, czyli ${krotnie(SD_RATIO)}. Jedna sesja wystarcza, bo jej odchylenie wchodzi do wariancji w kwadracie.`,
  reveal(answer) {
    const a = String(answer);
    const truthText = `${krotnie(SD_RATIO)} (z ${ms(S_HOL.sd)} do ${ms(S_ERR.sd)})`;
    const facts = `Nowa średnia to ${ms(S_ERR.mean)}, błędna sesja odstaje o ${ms(S_ERR.devs[ERR_INDEX])}, a jej kwadrat ma ${ms2(S_ERR.squares[ERR_INDEX])} — więcej niż cała suma pól przed błędem (${ms2(S_HOL.sumSq)}).`;
    const truth = ratioClass(SD_RATIO);
    if (a === truth) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a === 'mniej')
      return { truthText, verdict: 'daleko', comment: `To najczęstsza odpowiedź: „to tylko jedna sesja z ${fmtInt(HOL.length)}”. Ale do wariancji sesja wchodzi kwadratem odchylenia. ${facts}` };
    return { truthText, verdict: 'blisko', comment: `Blisko, ale jeszcze więcej. ${facts}` };
  },
  samples: { correct: 'ponad', wrong: 'mniej' },
};

// ───────────────────────────── kroki ─────────────────────────────

const H = S_HOL;
const A = S_ARENA;
const E = S_ERR;
const edgeShare = (A.squares[0] + A.squares[A.n - 1]) / A.sumSq;

/** Zdanie o IQR i MAD przed i po dopisanym zerze (warianty: bez zmiany / prawie bez zmiany). */
function robust(i0: number, i1: number, m0: number, m1: number): string {
  const same = f2(i0) === f2(i1) && f2(m0) === f2(m1);
  return same
    ? `a IQR i MAD nie zmieniły się nawet na drugim miejscu po przecinku: IQR ${f2(i0)} ms, MAD ${f2(m0)} ms.`
    : `a IQR i MAD prawie stoją w miejscu: IQR ${f2(i0)} → ${f2(i1)} ms, MAD ${f2(m0)} → ${f2(m1)} ms.`;
}

const steps: Array<Step<State>> = [
  {
    id: 'srednia',
    title: 'Ta sama średnia',
    what: `Każdy klocek to jedna sesja: jej średni czas klatki w milisekundach. U góry ${sesji(H.n)} z Holu, na dole ${sesji(A.n)} z Areny. Trójkąt pod osią to [[średnia]] (mean) pasa: w Holu ${ms(H.mean)}, w Arenie też ${ms(A.mean)}. Klocki Areny leżą jednak szerzej: od ${fx(A.min)} do ${ms(A.max)}, w Holu od ${fx(H.min)} do ${ms(H.max)}.`,
    why: `Średnia mówi, gdzie leży środek, ale nie mówi, jak daleko od niego odchodzą sesje. Gracz w Arenie raz ma ${ms(A.min)} na klatkę, raz ${ms(A.max)}, i czuje to jako szarpanie. Potrzebna jest druga liczba: miara tego, jak bardzo sesje różnią się między sobą. Zaczniemy od najprostszej.`,
    formulas: () => [meanFormula('Hol', H), meanFormula('Arena', A)],
    apply: (s) => ({ ...s, phase: 'srednia' }),
  },
  {
    id: 'rozstep',
    title: 'Rozstęp',
    what: `To, jak bardzo wartości różnią się między sobą, to [[rozrzut]] (spread, dispersion). Najprostsza miara rozrzutu to [[rozstęp]] (range): największa wartość minus najmniejsza. Klamra nad pasem łączy dwa skrajne klocki. Hol: ${fx(H.max)} − ${fx(H.min)} = ${ms(H.range)}. Arena: ${fx(A.max)} − ${fx(A.min)} = ${ms(A.range)}.`,
    why: `Rozstęp Areny jest ${krotnie(A.range / H.range)} większy niż Holu, więc ta liczba już widzi różnicę. Patrzy jednak tylko na dwa skrajne klocki: trzy środkowe mogłyby stać gdziekolwiek między nimi, a rozstęp by się nie zmienił. W kroku ${krok('blad')} zobaczymy, co robi z nim jeden błędny zapis. Teraz miara, która patrzy na każdą sesję.`,
    formulas: () => [rangeFormula('Hol', H), rangeFormula('Arena', A)],
    apply: (s) => ({ ...s, phase: 'rozstep' }),
  },
  {
    id: 'odchylenia',
    title: 'Odcinki do średniej',
    what: `Od każdego klocka biegnie odcinek do średniej. Jego długość ze znakiem to [[odchylenie od średniej]] (deviation) z lekcji 1.1: wartość − średnia. Hol: ${signedList(H.devs)} ms. Arena: ${signedList(A.devs)} ms. Minus znaczy „na lewo od średniej”, plus — „na prawo”. Suma odchyleń wynosi ${fx(H.devs.reduce((x, y) => x + y, 0))} w obu pasach.`,
    why: `Średnia odległość ze znakiem zawsze wychodzi zero: średnia to punkt równowagi, więc odcinki w lewo i w prawo się znoszą. Żeby zmierzyć samą odległość, trzeba usunąć znak. Są dwa sposoby: podnieść odchylenie do kwadratu albo wziąć [[wartość bezwzględna|wartość bezwzględną]] (absolute value), czyli liczbę bez minusa. Najpierw kwadrat; wartość bezwzględna wróci w kroku ${krok('mediany')}.`,
    formulas: () => [sumFormula('suma odchyleń Holu', H.devs, 'odchylenie', 0, 'odchylenia'), sumFormula('suma odchyleń Areny', A.devs, 'odchylenie', 0, 'odchylenia')],
    apply: (s) => ({ ...s, phase: 'odchylenia' }),
  },
  {
    id: 'kwadraty',
    title: 'Kwadraty',
    what: `Na każdym odcinku budujemy kwadrat. Jego pole to odchylenie razy odchylenie, w ms² (milisekundach do kwadratu). W Holu pola wynoszą ${list(H.squares)} ms², razem ${ms2(H.sumSq)}. [[wariancja|Wariancja]] (variance) to średnie pole: suma pól / liczba sesji = ${fx(H.sumSq)} / ${fmtInt(H.n)} = ${ms2(H.variance)}. W Arenie: ${fx(A.sumSq)} / ${fmtInt(A.n)} = ${ms2(A.variance)}.`,
    why: `Kwadrat usuwa znak: odchylenie ${fx(H.devs[0])} daje to samo pole co ${fx(-H.devs[0])}. I robi coś jeszcze: duże odchylenia ważą nieproporcjonalnie dużo. Odchylenie ${ms(Math.abs(A.devs[0]))} w Arenie daje kwadrat ${ms2(A.squares[0])}, a nie ${fx(Math.abs(A.devs[0]))}. Dwa skrajne klocki Areny wnoszą ${fmtPct(edgeShare)} sumy pól. Wariancja Areny jest ${krotnie(A.variance / H.variance)} większa niż Holu, choć klocki leżą tylko ${krotnie(A.range / H.range)} szerzej. Wynik jest w ms², a to nie jest jednostka czasu klatki — w następnym kroku wracamy do milisekund.`,
    formulas: () => [sumFormula('suma pól Holu (ms²)', H.squares, 'pole kwadratu', H.sumSq, 'kwadraty'), varFormula('Holu', H), varFormula('Areny', A)],
    apply: (s) => ({ ...s, phase: 'kwadraty' }),
    animate: {
      duration: 3,
      lead: 'Każdy odcinek staje się podstawą kwadratu.',
      frame: (prev, next, t) => frameWith((tt, a, b) => mixAll(a, b, phaseOf(tt, 0.1, 0.75), { segs: phaseOf(tt, 0, 0.35), areaLabels: phaseOf(tt, 0.75, 1) }))(prev, next, t),
    },
  },
  {
    id: 'bok',
    title: 'Bok średniego kwadratu',
    what: `Kwadraty zlatują w stos obok osi i scalają się w jeden kwadrat o polu równym wariancji: ${ms2(H.variance)} w Holu, ${ms2(A.variance)} w Arenie. Jego bok to [[odchylenie standardowe]] (standard deviation, SD): pierwiastek z wariancji. Hol: √${fx(H.variance)} = ${ms(H.sd)}, Arena: √${fx(A.variance)} = ${ms(A.sd)}. Gruby niebieski odcinek na osi to średnia ± odchylenie: w Holu od ${fx(H.mean - H.sd)} do ${ms(H.mean + H.sd)}, w Arenie od ${fx(A.mean - A.sd)} do ${ms(A.mean + A.sd)}.`,
    why: `Bok wraca do milisekund, więc odchylenie standardowe czyta się jak „typową odległość sesji od średniej”. W Arenie jest ${krotnie(A.sd / H.sd)} większe niż w Holu. Uwaga na dzielnik: w tej lekcji dzielimy przez liczbę sesji. Wiele narzędzi dzieli przez liczbę − 1 i daje trochę większy wynik; dlaczego, pokazuje lekcja 1.5. Wariancja i odchylenie liczą się od średniej. Teraz dwie miary zbudowane z median.`,
    formulas: () => [sdFormula('Holu', H), sdFormula('Areny', A)],
    apply: (s) => ({ ...s, phase: 'bok' }),
    animate: {
      duration: 3.5,
      lead: 'Kwadraty zlatują w jeden stos obok osi.',
      frame: (prev, next, t) => frameWith((tt, a, b) => mixAll(a, b, phaseOf(tt, 0, 0.75), { sdSeg: phaseOf(tt, 0.75, 1) }))(prev, next, t),
    },
  },
  {
    id: 'mediany',
    title: 'Rozrzut z szeregu',
    what: `Przerywane linie to [[kwartyl|kwartyle]] z lekcji 1.2, p25 i p75, a między nimi [[mediana]]. [[rozstęp międzykwartylowy|Rozstęp międzykwartylowy]] (interquartile range, IQR) to szerokość środkowej połowy sesji: IQR = p75 − p25. Hol: ${fx(H.q3)} − ${fx(H.q1)} = ${ms(H.iqr)}, Arena: ${fx(A.q3)} − ${fx(A.q1)} = ${ms(A.iqr)}. Liczby nad klockami to odległości od mediany bez znaku, w Holu ${list(H.dists)}, w szeregu ${list(H.distsSorted)}. Ich mediana to [[mad|MAD]] (median absolute deviation): ${ms(H.mad)}. W Arenie MAD wynosi ${ms(A.mad)}.`,
    why: `IQR i MAD biorą środek szeregu, a nie średnią z kwadratów. Tu mówią to samo co odchylenie: IQR Areny jest ${krotnie(A.iqr / H.iqr)} większy niż Holu, MAD — ${krotnie(A.mad / H.mad)}. Różnica między miarami wyjdzie dopiero przy nietypowej wartości. W następnym kroku psujemy jeden zapis w Holu.`,
    formulas: () => [iqrFormula('Holu', H), madFormula('Holu', H), iqrFormula('Areny', A), madFormula('Areny', A)],
    apply: (s) => ({ ...s, phase: 'mediany' }),
  },
  {
    id: 'blad',
    title: 'Błędny zapis',
    predict: predictErr,
    what: `Klocek ${ms(OLD_V)} odjeżdża do ${ms(ERR_VALUE)} (pomarańczowy). Średnia przesuwa się z ${fx(H.mean)} do ${ms(E.mean)}, więc zmieniają się wszystkie odchylenia: ${signedList(E.devs)} ms. Kwadrat błędnej sesji ma pole ${fx(E.devs[ERR_INDEX])} × ${fx(E.devs[ERR_INDEX])} = ${ms2(E.squares[ERR_INDEX])} i przykrywa resztę. Suma pól ${ms2(E.sumSq)}, wariancja = ${fx(E.sumSq)} / ${fmtInt(E.n)} = ${ms2(E.variance)}, odchylenie = √${fx(E.variance)} = ${ms(E.sd)}. Rozstęp: ${fx(E.max)} − ${fx(E.min)} = ${ms(E.range)}.`,
    why: `Jedna sesja z ${fmtInt(E.n)} podniosła odchylenie standardowe ${krotnie(SD_RATIO)} (z ${fx(H.sd)} do ${ms(E.sd)}), a rozstęp ${krotnie(E.range / H.range)}. Sam kwadrat błędnej sesji to ${fmtPct(E.squares[ERR_INDEX] / E.sumSq)} sumy pól. Tak działa kwadrat: jedno odchylenie ${ms(E.devs[ERR_INDEX])} waży tyle, co ${fmtInt(E.squares[ERR_INDEX])} odchyleń po ${ms(1)}. A co z IQR i MAD? Zestawienie w następnym kroku.`,
    formulas: () => [sumFormula('suma pól (ms²)', E.squares, 'pole kwadratu', E.sumSq, 'kwadraty'), varFormula('po błędzie', E), sdFormula('po błędzie', E), rangeFormula('po błędzie', E)],
    apply: (s) => ({ ...s, phase: 'blad' }),
    animate: {
      duration: 4,
      lead: `W logu Holu sesja ${ms(OLD_V)} dostaje zapis ${ms(ERR_VALUE)}.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const a = looksFor(prev.phase);
        const b = looksFor(next.phase);
        // B: Hol zjeżdża na dół, Arena gaśnie, kwadraty schowane; C: klocek odjeżdża; potem kwadraty rosną
        const B: Looks = [{ ...a[0], ...b[0], values: [...HOL], shown: [...HOL], orange: HOL.map(() => false), grow: 0, areaLabels: 0, stack: 0 }, b[1], b[2]];
        const C: Looks = [{ ...b[0], grow: 0, areaLabels: 0 }, b[1], b[2]];
        const looks = t < 0.35 ? mixAll(a, B, phaseOf(t, 0, 0.35), { sqAlpha: 0, alpha: phaseOf(t, 0, 0.12) }) : t < 0.6 ? mixAll(B, C, phaseOf(t, 0.35, 0.6)) : mixAll(C, b, phaseOf(t, 0.6, 0.9), { areaLabels: phaseOf(t, 0.9, 1) });
        return sceneOf(looks, next, next.phase);
      },
    },
  },
  {
    id: 'przezyl',
    title: 'Kto przeżył',
    what: (s) => {
      const v0 = s.big[BIG_ERR_INDEX];
      const row = (name: string, a: number, b: number, unit: string): string => {
        const [x, y] = pair(a, b);
        return `${name} ${x} → ${y} ${unit}`;
      };
      return `Tabela u dołu zestawia miary przed błędnym zapisem i po nim: ${row('rozstęp', H.range, E.range, 'ms')}, ${row('wariancja', H.variance, E.variance, 'ms²')}, ${row('odchylenie', H.sd, E.sd, 'ms')}, ${row('IQR', H.iqr, E.iqr, 'ms')}, ${row('MAD', H.mad, E.mad, 'ms')}. Na scenie u góry Hol przed, na dole po: klamra rozstępu i niebieski odcinek się rozciągają, przerywane linie kwartyli stoją w miejscu. Dwie ostatnie kolumny to sprawdzenie na ${sesjachLoc(N_BIG)} z generatora świata, w których pierwszej sesji dopisano zero (${ms(v0, 1)} → ${ms(v0 * ZERO_FACTOR, 1)}).`;
    },
    why: (s) => {
      const a = spreadOf(s.big);
      const b = spreadOf(withZero(s.big));
      return `IQR i MAD liczą się ze środka szeregu. Błędny zapis przesunął się na koniec szeregu, a środek prawie się nie ruszył, więc te dwie miary go nie widzą. Na ${sesjachLoc(N_BIG)} jedna zła wartość zmieniła odchylenie ${krotnie(round2(b.sd) / round2(a.sd))} (z ${f2(a.sd)} do ${f2(b.sd)} ms), ${robust(a.iqr, b.iqr, a.mad, b.mad)} Rozstęp i odchylenie zależą od każdej wartości, także od tej jednej złej.`;
    },
    formulas: (s) => {
      const a = spreadOf(s.big);
      const b = spreadOf(withZero(s.big));
      const big = `${fmtInt(N_BIG)} sesji`;
      return [
        { result: term(`ile razy wzrosło odchylenie (${big})`, round2(b.sd) / round2(a.sd), 'odchylenie', 1), expr: [t2('odchylenie po', b.sd, 'odchylenie'), '/', t2('odchylenie przed', a.sd, 'odchylenie')] },
        { result: t2(`zmiana IQR (${big}, ms)`, round2(round2(b.iqr) - round2(a.iqr)), 'iqr'), expr: [t2('IQR po', b.iqr, 'iqr'), '−', t2('IQR przed', a.iqr, 'iqr')] },
        { result: t2(`zmiana MAD (${big}, ms)`, round2(round2(b.mad) - round2(a.mad)), 'mad'), expr: [t2('MAD po', b.mad, 'mad'), '−', t2('MAD przed', a.mad, 'mad')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'przezyl' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Wracamy do poprawnych logów. Arena ma ${krotnie(A.sd / H.sd)} większy rozrzut niż Hol: odchylenie standardowe ${fx(A.sd)} wobec ${ms(H.sd)}, IQR ${fx(A.iqr)} wobec ${ms(H.iqr)}. To jest „szarpanie”: przy tej samej średniej czas klatki w Arenie odchodzi dalej od środka.`,
    why: `Obok średniej zawsze podawaj rozrzut. Gdy w logach zdarzają się błędne zapisy, raportuj IQR albo MAD: jeden zły wiersz ich nie rusza. Odchylenie standardowe licz dopiero po sprawdzeniu wartości odstających; jak je znaleźć, pokazuje lekcja 1.6. Pułapki pokazują dwie kolejne granice: regułę „${fmtInt(RULE_PCT)}% w średniej ± odchyleniu” i różne dzielniki w numpy i pandas.`,
    formulas: () => [
      { result: term('ile razy większe odchylenie Areny', A.sd / H.sd, 'odchylenie'), expr: [term('odchylenie Areny', A.sd, 'odchylenie'), '/', term('odchylenie Holu', H.sd, 'odchylenie')] },
      { result: term('ile razy większy IQR Areny', A.iqr / H.iqr, 'iqr'), expr: [term('IQR Areny', A.iqr, 'iqr'), '/', term('IQR Holu', H.iqr, 'iqr')] },
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
    animate: {
      duration: 2.5,
      lead: 'Wracamy do poprawnego logu Holu i do Areny.',
      frame: (prev, next, t) => frameWith((tt, a, b) => mixAll(a, b, phaseOf(tt, 0, 1), { alpha: phaseOf(tt, 0, 0.3) }))(prev, next, t),
    },
  },
];

/** Miejscownik: „na 1 000 sesjach”. */
const sesjachLoc = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.4: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '1.4',
  title: 'Dlaczego w Arenie szarpie, skoro średnia jest taka sama?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.1', '1.2'],
  defaultSeed: DEFAULT_SEED_1_4,
  question: `W Holu i w Arenie średni czas klatki z ${sesji(H.n)} wynosi ${ms(H.mean)}. W Holu nikt nie narzeka, z Areny przychodzą zgłoszenia „szarpie”. Jak jedną liczbą opisać, czym różnią się te strefy? I której liczbie ufać, gdy w logu Holu jedna sesja ma błędny zapis ${ms(ERR_VALUE)} zamiast ${fx(OLD_V)}?`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
