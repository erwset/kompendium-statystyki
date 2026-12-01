/**
 * LEKCJA 3.12 „Rozkład logarytmiczno-normalny” — ile trwa typowa sesja: 12 czy 16,5 minuty?
 *
 * Stan = faza + surowe logarytmy mnożników wszystkich sesji (10 000 × 12) + ustawienia suwaków kroku 4
 * (mediana, σ). Długości sesji, histogramy i odczyty z danych liczone z surowych liczb. Liczby o rozkładzie —
 * ze wzoru (potęgi e z 3 miejscami, wyniki z pokazanych liczb); liczby z danych z dopiskiem „w tym losowaniu”.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BIN,
  DEFAULT_SEED,
  DIST,
  E_HALF_SQ,
  E_S,
  E_Z95,
  HALF,
  HALF_SQ,
  HALF_SQ_BIG,
  HI68,
  K_MAX,
  LN_EX,
  LN_EX_SHOWN,
  LN_RATIO,
  LOAD_SIGMA,
  LO68,
  MED,
  MED_SLIDER,
  MEAN_SHOWN,
  MULT_HI,
  MULT_LO,
  N,
  N_ANIM,
  OVER,
  P60,
  P60_COUNT_SD,
  P60_SHOWN,
  P95_SHOWN,
  RATIO_BIG,
  SD_ONE,
  SIGMA,
  SIG_BIG,
  SIG_SLIDER,
  STEP_ORDER,
  STREAM_MACHINE,
  THRESH,
  TOTAL_GAP,
  TOTAL_MEAN,
  TOTAL_MED,
  TOTAL_N,
  TWELVE,
  Z60,
  Z95,
  Z95_S,
  countAbove,
  dataStats,
  drawLogMult,
  eShown,
  multsOf,
  onGrid,
  productOf,
  ratioVerdict,
  round,
  sessions,
  stepNo,
  type StepId,
} from './model';
import { BOX_FRAME, STEP_CAM, Z_AXIS_Y, chartActors, chartGeom, frame, machineActors, min1, mult, onAxis, pct1, sesji, sessionChart, term, type Marker, type Span } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Logarytmy mnożników sesji: wiersz sesji = 12 kolejnych liczb. */
  w: Float64Array;
  /** Mediana (min) i σ krzywej oraz danych (krok 4). */
  med: number;
  sig: number;
}

export const PREDICT_SHAPE = '3.12-p-ksztalt';
export const PREDICT_RATIO = '3.12-p-razy';
/** Sesja pokazywana na maszynie po kroku 1 (ostatnia z animowanych). */
export const SHOWN_SESSION = N_ANIM - 1;

const setup = (env: Env): State => ({ phase: 'pytanie', w: drawLogMult(env, STREAM_MACHINE), med: MED, sig: SIGMA });

const krok = (id: StepId): string => fmtInt(stepNo(id));
const F2 = (x: number): string => fmtNum(x, 2);
const F3 = (x: number): string => fmtFixed(x, 3);
const T_MED = fmtInt(MED);
const T_SIG = fmtNum(SIGMA, 2);
const T_MEAN = fmtFixed(MEAN_SHOWN, 1);
const T_N = fmtInt(N);
const T_THR = fmtInt(THRESH);
const T_P60 = fmtFixed(P60_SHOWN, 4);
const T_P60PCT = pct1(P60);
const T_COUNT = fmtInt(N * P60_SHOWN);
const T_P95 = fmtFixed(P95_SHOWN, 1);

// ───────────────────────────── dane pokazywane ─────────────────────────────

export const base = (s: State): Float64Array => sessions(s.w);
export const sessOf = (s: State): Float64Array => sessions(s.w, s.med, s.sig);
const mults = (s: State, i = SHOWN_SESSION): number[] => multsOf(s.w, i);
const longest = (v: Float64Array): number => v.reduce((a, b) => Math.max(a, b), 0);
const shortest = (v: Float64Array): number => v.reduce((a, b) => Math.min(a, b), Infinity);

// ───────────────────────────── obraz ─────────────────────────────

const UNIT_H = 0.45;
const TOP_BLOCKS = BOX_FRAME.h / UNIT_H;
const logPhase = (p: Phase): boolean => p === 'log' || p === 'parametry';
const tailPhase = (p: Phase): boolean => p === 'odpowiedz' || p === 'pokrewne';

function markersOf(p: Phase, med: number): Marker[] {
  if (p === 'pytanie' || p === 'maszyna') return [];
  const m: Marker[] = [{ key: 'mediana', value: med, text: `mediana ${fmtNum(med, 1)} min`, row: 0, tag: 'mediana' }];
  if (logPhase(p)) return m;
  m.push({ key: 'srednia', value: MEAN_SHOWN, text: `średnia ${T_MEAN} min`, row: 1, tag: 'srednia' });
  if (tailPhase(p)) m.push({ key: 'p95', value: P95_SHOWN, text: `p95 ${T_P95} min`, row: 2, tag: 'p95' }, { key: 'prog', value: THRESH, text: `${T_THR} min`, row: 0, tag: 'ogon' });
  return m;
}
function spansOf(s: State): Span[] {
  if (s.phase !== 'parametry') return [];
  const lm = Math.log(s.med);
  return [
    { key: 'r68', lo: lm - s.sig, hi: lm + s.sig, y: 0.84, text: `68%: ÷ i × ${F3(eShown(s.sig))}`, tag: 'pas68' },
    { key: 'r95', lo: lm - 2 * s.sig, hi: lm + 2 * s.sig, y: 0.95, text: `95%: ÷ i × ${F3(eShown(2 * s.sig))}`, tag: 'pas95' },
  ];
}

interface Frame {
  shown?: number;
  curve?: boolean;
  blocks?: BlockItem[];
  machine?: Array<number | null>;
  machineSession?: number;
  /** Przejście osi: wymuszona skala i krycie wykresu. */
  log?: boolean;
  opacity?: number;
  phase?: Phase;
}

const TITLES: Record<Phase, string> = {
  pytanie: 'Sprzęt średni: maszyna długości sesji',
  maszyna: `Maszyna: ${fmtInt(K_MAX)} mnożników na każdą sesję`,
  ogon: `${sesji(N)} z maszyny`,
  log: 'Skala logarytmiczna: dzwon wraca',
  parametry: 'Mediana i rozrzut w skali logarytmicznej',
  srednia: 'Średnia a mediana',
  odpowiedz: `Odpowiedź: ponad ${T_THR} min i p95`,
  gdzie: 'Jak rozpoznać ten kształt',
  pokrewne: 'Pokrewne rozkłady',
};

function legendOf(p: Phase): string {
  if (p === 'pytanie' || p === 'maszyna') return 'wskaźnik pomarańczowy: mnożnik wydłuża sesję · niebieski: skraca · klocek: jedna sesja';
  if (p === 'ogon') return `słupki: sesje w koszykach po ${fmtInt(BIN)} min · krzywa: model maszyny · kreski: mediana i średnia`;
  if (p === 'log') return 'słupki: koszyki równej szerokości na skali logarytmicznej · krzywa: dzwon';
  if (p === 'parametry') return 'odcinki: mediana ÷ i × e^σ (68% sesji) oraz e^(2σ) (95%)';
  if (tailPhase(p)) return `pomarańczowe pole: sesje dłuższe niż ${T_THR} min · kreski: mediana, średnia, p95, próg`;
  return 'krzywa: rozkład logarytmiczno-normalny · kreski: mediana i średnia';
}

function captionOf(s: State): string {
  switch (s.phase) {
    case 'pytanie':
      return 'Z lewej maszyna z dwunastoma mnożnikami, z prawej pusty histogram długości sesji.';
    case 'maszyna':
      return `Na histogramie ${sesji(N_ANIM)} jako pojedyncze klocki.`;
    case 'log':
      return 'Te same sesje na skali logarytmicznej: równe odstępy to równe krotności.';
    case 'parametry':
      return `Mediana ${fmtNum(s.med, 1)} min, σ = ${F2(s.sig)}; pod osią druga podziałka: wynik z.`;
    default:
      return `Histogram ${sesji(N)} z maszyny; słupek „> ${fmtInt(OVER)}” zbiera wszystkie dłuższe sesje.`;
  }
}

function resultText(i: number, ms: Array<number | null>): string {
  const on = ms.filter((m): m is number => m !== null);
  return `sesja ${fmtInt(i + 1)}: ${T_MED} min × mnożniki = ${min1(productOf(on))}`;
}

function build(s: State, f: Frame = {}): SceneSpec {
  const p = f.phase ?? s.phase;
  const i = f.machineSession ?? SHOWN_SESSION;
  const ms = f.machine ?? (s.phase === 'pytanie' ? new Array<null>(K_MAX).fill(null) : mults(s));
  const m = machineActors({ mults: ms, result: s.phase === 'pytanie' && !f.machine ? `sesja = ${T_MED} min × ${fmtInt(K_MAX)} mnożników` : resultText(i, ms), visible: true });
  const single = p === 'pytanie' || p === 'maszyna';
  const log = f.log ?? logPhase(p);
  const chart = sessionChart({
    id: 'h-',
    box: BOX_FRAME,
    v: single ? base(s) : sessOf(s),
    med: s.med,
    sig: s.sig,
    log,
    shown: f.shown ?? (single ? 0 : N),
    scaleN: f.shown ?? N,
    curve: f.curve ?? !single,
    tail: tailPhase(p) ? THRESH : null,
    markers: onAxis(log, markersOf(p, s.med)),
    spans: spansOf(s),
    blocks: f.blocks ?? (p === 'maszyna' ? sessionBlocks(s, N_ANIM) : undefined),
    zY: Z_AXIS_Y,
    zShow: p === 'parametry',
    opacity: f.opacity,
    minTop: single ? TOP_BLOCKS : 10,
  });
  const c = chartActors(chart);
  const labels: LabelItem[] = [...m.labels, ...c.labels];
  const actors: ActorSpec[] = [...m.actors, ...c.actors];
  return frame(STEP_CAM, actors, labels, TITLES[s.phase], legendOf(s.phase), captionOf(s));
}

const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) viewCache.set(s, (v = build(s)));
  return v;
}

/** Klocki pojedynczych sesji w koszykach po 2 min; sesja `fall` spada z góry (u: 0 → 1). */
function sessionBlocks(s: State, count: number, fall?: { i: number; u: number }): BlockItem[] {
  const { X } = chartGeom({ box: BOX_FRAME, domain: [0, OVER + BIN], top: TOP_BLOCKS });
  const heights = new Map<number, number>();
  const out: BlockItem[] = [];
  const n = fall ? fall.i + 1 : count;
  for (let i = 0; i < n; i++) {
    const v = productOf(mults(s, i));
    const b = Math.min(Math.floor(v / BIN), OVER / BIN);
    const j = heights.get(b) ?? 0;
    heights.set(b, j + 1);
    const slot = BOX_FRAME.y0 + (j + 0.5) * UNIT_H;
    const top = BOX_FRAME.y0 + BOX_FRAME.h - UNIT_H;
    const y = fall && i === fall.i ? lerp(top, slot, ease(fall.u)) : slot;
    out.push({ key: `k${i}`, pos: [X((b + 0.5) * BIN), y, 0.2], size: [(X(BIN) - X(0)) * 0.86, UNIT_H * 0.9, 0.3], color: 'blue', tags: ['sesja'], info: `sesja ${fmtInt(i + 1)}: ${min1(v)}` });
  }
  return out;
}

// ───────────────────────────── animacje ─────────────────────────────

function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const pos = t * N_ANIM;
  const f = Math.min(N_ANIM - 1, Math.floor(pos));
  const u = pos - f;
  const all = mults(next, f);
  const j = Math.min(K_MAX, Math.floor((u / 0.7) * K_MAX) + 1);
  const ms = all.map((m, k) => (k < j ? m : null));
  const blocks = u < 0.75 ? sessionBlocks(next, f) : sessionBlocks(next, f, { i: f, u: (u - 0.75) / 0.25 });
  return build(next, { machine: ms, machineSession: f, blocks });
}

function tailFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const shown = N_ANIM + Math.round((N - N_ANIM) * t * t);
  return build(next, { shown, curve: t > 0.8 });
}

function axisFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return t < 0.5 ? build(next, { phase: 'ogon', log: false, opacity: 1 - 2 * t }) : build(next, { log: true, opacity: 2 * t - 1 });
}

// ───────────────────────────── predykcje ─────────────────────────────

const FIVE = 5;
/** Para mnożników równie częstych (ln −0,223 i +0,223), sesja „długa” i trzy liczby co dwa razy (oś logarytmiczna). */
const PAIR = [0.8, 1.25] as const;
const LONG_SESSION = 40;
const OCT = [5, 10, 20] as const;
const UP5 = MED * round(MULT_HI, 2) ** FIVE;
const DOWN5 = MED * round(MULT_LO, 2) ** FIVE;
const dataRange = (s: State): string => {
  const v = base(s);
  return ` W tym losowaniu najkrótsza sesja trwa ${min1(shortest(v))}, a najdłuższa ${min1(longest(v))}.`;
};

const predictShape: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SHAPE,
  title: 'kształt iloczynu',
  prompt: `Każda sesja to ${T_MED} min razy ${fmtInt(K_MAX)} niezależnych mnożników. Każdy mnożnik leży między ${mult(MULT_LO)} a ${mult(MULT_HI)} i tak samo często skraca sesję, jak ją wydłuża.\n\n**Jaki kształt da histogram ${sesji(N)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'dzwon', text: 'symetryczny dzwon' },
      { id: 'prawo', text: 'garb z lewej i długi ogon w prawo' },
      { id: 'lewo', text: 'garb z prawej i długi ogon w lewo' },
      { id: 'plaski', text: 'płaski prostokąt' },
    ],
  },
  hints: [
    'Porównaj, ile minut dodaje mnożnik wydłużający, a ile zabiera skracający — przy krótkiej i przy długiej sesji.',
    `Pięć największych mnożników z rzędu: ${T_MED} × ${fmtNum(round(MULT_HI, 2), 2)} × … ≈ ${min1(UP5)}. Pięć najmniejszych: ${T_MED} × ${fmtNum(round(MULT_LO, 2), 2)} × … ≈ ${min1(DOWN5)}. W którą stronę sesja może odjechać dalej?`,
    `Mnożenie nie zejdzie poniżej zera, ale w górę może rosnąć bez końca. Środek zostaje przy ${T_MED} min (mnożniki skracają tak często, jak wydłużają), a w prawo ciągnie się długi ogon.`,
  ],
  explanation: `Mnożniki działają „razy”, więc wydłużenia nakręcają się nawzajem: pięć największych z rzędu daje ok. ${min1(UP5)}, pięć najmniejszych — ok. ${min1(DOWN5)}. Sesje nie spadną poniżej zera, ale mogą być bardzo długie: garb z lewej, długi ogon w prawo.`,
  reveal(answer, state) {
    const data = dataRange(state as State);
    const truthText = 'garb z lewej i długi ogon w prawo';
    if (answer === 'prawo') return { truthText, verdict: 'trafione', comment: `Trafione: mnożenie ciągnie długie sesje coraz dalej w prawo, a krótkie tylko zbliża do zera.${data}` };
    if (answer === 'dzwon') return { truthText, verdict: 'daleko', comment: `Kusi, bo jak w lekcji 3.9 działa wiele drobnych wpływów. Ale tam się dodawały, a tu mnożą: pięć dużych mnożników z rzędu wydłuża sesję do ok. ${min1(UP5)}, pięć małych skraca ją tylko do ok. ${min1(DOWN5)}.${data}` };
    if (answer === 'lewo') return { truthText, verdict: 'daleko', comment: `Odwrotnie: w lewo sesja nie zejdzie poniżej zera, a w prawo może rosnąć bez końca.${data}` };
    return { truthText, verdict: 'daleko', comment: `Płaski jest pojedynczy mnożnik na swojej skali, ale iloczyn dwunastu skupia się koło ${T_MED} min i ma długi ogon w prawo.${data}` };
  },
  samples: { correct: 'prawo', wrong: 'dzwon' },
};

const predictRatio: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RATIO,
  title: `średnia przy σ = ${F2(SIG_BIG)}`,
  prompt: `W kroku ${krok('parametry')} σ rozciągało dzwon na skali logarytmicznej. Przy σ = ${T_SIG} średnia sesja trwa ${T_MEAN} min, czyli ${krotnie(MEAN_SHOWN / MED, 2)} więcej niż mediana.\n\n**Przy σ = ${F2(SIG_BIG)} ile razy średnia przewyższy medianę?** Wpisz liczbę.`,
  input: { type: 'number', min: 1, max: 30, step: 0.01, format: (v) => krotnie(v, 2) },
  hints: [
    'Większe σ to dłuższy ogon w prawo. Jak ogon wpływa na średnią, a jak na medianę?',
    `Stosunek średnia / mediana zależy tylko od σ: przy σ = ${T_SIG} wynosi e^(${T_SIG} × ${T_SIG} / 2) = e^${fmtNum(HALF_SQ, 2)}.`,
    `σ × σ / 2 = ${F2(SIG_BIG)} × ${F2(SIG_BIG)} / 2 = ${fmtNum(HALF_SQ_BIG, 3)}, a e^${fmtNum(HALF_SQ_BIG, 3)} = ${F3(RATIO_BIG)}.`,
  ],
  explanation: `Średnia = mediana × e^(σ² / 2). Przy σ = ${F2(SIG_BIG)}: e^${fmtNum(HALF_SQ_BIG, 3)} = ${F3(RATIO_BIG)}, więc średnia jest ${krotnie(RATIO_BIG)} większa od mediany. Rośnie z kwadratem σ, nie proporcjonalnie do niego.`,
  reveal(answer) {
    const g = Number(answer);
    const verdict = ratioVerdict(g);
    const truthText = `${F3(RATIO_BIG)} raza`;
    let comment: string;
    if (verdict === 'trafione') comment = `Trafione: e^(σ² / 2) = e^${fmtNum(HALF_SQ_BIG, 3)} = ${F3(RATIO_BIG)}.`;
    else if (Math.abs(g - SIG_BIG) <= Math.abs(g - RATIO_BIG)) comment = `Kusi, żeby stosunek rósł jak σ. Ale σ siedzi w wykładniku i to do kwadratu: ogon wydłuża się dużo szybciej, niż rośnie σ.`;
    else if (g > RATIO_BIG) comment = `Za dużo: w wykładniku jest σ² podzielone przez 2, czyli ${fmtNum(HALF_SQ_BIG, 3)}.`;
    else comment = `Za mało: w wykładniku jest σ² / 2 = ${fmtNum(HALF_SQ_BIG, 3)}, a e do tej potęgi to już ponad 3.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: RATIO_BIG, wrong: SIG_BIG },
};

// ───────────────────────────── kroki ─────────────────────────────

const T_SD1 = F3(round(SD_ONE, 3));
const T_SQ = F3(round(Math.sqrt(TWELVE), 3));
const SIG_SHOWN = round(round(SD_ONE, 3) * round(Math.sqrt(K_MAX), 3), 2);
const Q25 = DIST.quantile(0.25);
const Q75 = DIST.quantile(0.75);
/** Średnia i mediana z danych (1 miejsce) i ich stosunek z pokazanych liczb. */
function ratioData(v: Float64Array): { a: number; b: number; r: number } {
  const st = dataStats(v);
  const a = round(st.mean, 1);
  const b = round(st.median, 1);
  return { a, b, r: round(a / b, 2) };
}

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: mnożenie zamiast dodawania',
    what: (s) => {
      const v = Array.from({ length: N_ANIM }, (_, i) => productOf(mults(s, i)));
      const longer = v.filter((x) => x > MED).length;
      return `Długość sesji na sprzęcie średnim powstaje w maszynie. Start: ${T_MED} min. Potem ${fmtInt(K_MAX)} niezależnych mnożników: nastrój, czas wolny, znajomi online, wydarzenie w grze i inne. Każdy mnożnik leży między ${mult(MULT_LO)} a ${mult(MULT_HI)} i tak samo często skraca sesję, jak ją wydłuża: ${mult(PAIR[0])} zdarza się równie często jak ${mult(PAIR[1])}. Pomarańczowy wskaźnik wydłuża, niebieski skraca, a pasek „długość” zmienia się po każdym mnożeniu.\n\nPuściliśmy ${sesji(N_ANIM)}: ${fmtInt(longer)} z ${fmtInt(N_ANIM)} ${verbFor(longer, 'wyszła dłuższa', 'wyszły dłuższe', 'wyszło dłuższych')} niż ${T_MED} min. Ostatnią rozpisuje wzór poniżej.`;
    },
    why: `W lekcji 3.9 wpływy się dodawały: każdy przesuwał klatkę o ułamek milisekundy w górę albo w dół, zawsze o tyle samo. Tu działają „razy”: ten sam mnożnik ${mult(round(MULT_HI, 2))} wydłuża sesję ${T_MED}-minutową o ${fmtNum(MED * (round(MULT_HI, 2) - 1), 1)} min, a ${fmtInt(LONG_SESSION)}-minutową aż o ${fmtNum(LONG_SESSION * (round(MULT_HI, 2) - 1), 1)} min. Wpływy, które działają „razy”, a nie „plus”, dadzą inny kształt. W następnym kroku puścimy ${sesji(N)}.`,
    formulas: (s) => {
      const ms = mults(s);
      const v = productOf(ms);
      return [{ result: term('długość tej sesji (min)', v, fmtFixed(v, 1), 'sesja'), expr: [term('start (min)', MED, T_MED), ...ms.flatMap((m, j) => ['×', term(`mnożnik ${j + 1}`, m, fmtFixed(m, 2), 'mnoznik')])] }];
    },
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: { duration: 10, frame: machineFrame, lead: 'Puszczamy kilka sesji przez maszynę. Patrz, jak pasek długości rośnie i kurczy się po każdym mnożeniu.' },
  },
  {
    id: 'ogon',
    title: `${sesji(N)}: ogon w prawo`,
    predict: predictShape,
    what: (s) => {
      const v = base(s);
      const r = ratioData(v);
      const over = countAbove(v, OVER);
      return `Puściliśmy ${sesji(N)}. Środkowa połowa sesji (ze wzoru) trwa od ${min1(Q25)} do ${min1(Q75)}, a w prawo ciągnie się [[długi ogon]] (lekcja 0.5): w tym losowaniu ${sesji(over)} ${verbFor(over, 'trwała', 'trwały', 'trwało')} ponad ${fmtInt(OVER)} min (słupek „> ${fmtInt(OVER)}”). To [[rozkład prawoskośny]] z lekcji 1.7.\n\n[[mediana|Mediana]] maszyny to ${T_MED} min: mnożniki tak samo często skracają, jak wydłużają, więc połowa sesji wychodzi krótsza. Średnia stoi na prawo od mediany, ok. ${T_MEAN} min, bo ciągnie ją ogon. W tym losowaniu mediana ${min1(r.b)}, średnia ${min1(r.a)}.`;
    },
    why: () => `Ten sam mechanizm „wielu drobnych wpływów” co w lekcji 3.9 daje tu zupełnie inny kształt. Wydłużenia nakręcają się nawzajem i sesja może rosnąć bez końca, a skrócenia tylko zbliżają ją do zera. W następnym kroku zmienimy oś i zobaczymy, co maszyna robi „pod spodem”.`,
    formulas: (s) => {
      const r = ratioData(base(s));
      return [{ result: term('średnia / mediana w tym losowaniu', r.r, fmtFixed(r.r, 2)), expr: [term('średnia (min)', r.a, fmtFixed(r.a, 1), 'srednia'), '/', term('mediana (min)', r.b, fmtFixed(r.b, 1), 'mediana')], note: 'Większe od 1: ogon w prawo podnosi średnią.' }];
    },
    apply: (s) => ({ ...s, phase: 'ogon', med: MED, sig: SIGMA }),
    animate: { duration: 8, frame: tailFrame, lead: `Puszczamy przez maszynę ${sesji(N)}. Patrz, jaki kształt układa histogram.` },
  },
  {
    id: 'log',
    title: 'Skala logarytmiczna: dzwon wraca',
    what: (s) => {
      const [a, b, c] = LN_EX_SHOWN;
      return `Przełączamy oś poziomą na [[skala logarytmiczna|skalę logarytmiczną]] (lekcja 0.5): równe odstępy to równe krotności, od ${fmtInt(OCT[0])} do ${fmtInt(OCT[1])} min jest tyle samo miejsca, co od ${fmtInt(OCT[1])} do ${fmtInt(OCT[2])}. Koszyki mają równą szerokość na tej skali. Histogram prostuje się w symetryczny dzwon.\n\n[[logarytm naturalny|Logarytm naturalny]] (natural logarithm, ln) to potęga, do której trzeba podnieść liczbę e ≈ 2,718, żeby dostać daną liczbę: ln ${T_MED} = ${F3(a)}, bo e^${F3(a)} ≈ ${T_MED}. Oś z lekcji 0.5 (logarytm dziesiętny) i ln dają ten sam obraz, różnią się tylko podziałką. Od tej lekcji liczymy na ln.\n\nLogarytm zamienia iloczyn w sumę: ln(${LN_EX.map((x) => fmtNum(x, 1)).join(' × ')}) = ln ${fmtNum(LN_EX[0], 1)} + ln ${fmtNum(LN_EX[1], 1)} + ln ${fmtNum(LN_EX[2], 1)} = ${F3(a)} + ${F3(b)} − ${F3(-c)} = ${F3(a + b + c)}. Logarytm każdego mnożnika maszyny jest płaski: od −${fmtNum(HALF, 1)} (${mult(MULT_LO)}) do +${fmtNum(HALF, 1)} (${mult(MULT_HI)}). ln długości sesji = ln ${T_MED} + suma ${fmtInt(K_MAX)} takich logarytmów, a suma wielu drobnych, niezależnych wpływów to dzwon z lekcji 3.9 — [[rozkład normalny]]. Rozkład, którego logarytm jest dzwonem, to [[rozkład logarytmiczno-normalny]] (log-normal distribution).\n\nOdchylenie tego dzwonu wychodzi z rachunku jak w lekcji 3.9: ${T_SIG}. W tym losowaniu odchylenie logarytmów długości to ${F3(dataStats(base(s)).sdLog)}.`;
    },
    why: () => `Znana z lekcji 3.9 maszyna pracuje „pod spodem”, na logarytmach. Wszystko, co umiemy o dzwonie (wynik z, reguła 68–95, pola ogonów), działa na osi logarytmicznej, a wynik wraca do minut przez e. W następnym kroku nazwiemy dwa parametry, które ustawiają ten dzwon.`,
    formulas: () => [
      { result: term('odchylenie logarytmu jednego mnożnika', round(SD_ONE, 3), T_SD1), expr: [term(`szerokość przedziału logarytmów mnożnika (od −${fmtNum(HALF, 1)} do +${fmtNum(HALF, 1)})`, 2 * HALF, fmtNum(2 * HALF, 1)), '/', term(`pierwiastek z ${fmtInt(TWELVE)}`, round(Math.sqrt(TWELVE), 3), T_SQ)], note: `Wzór dla płaskiego rozkładu z lekcji 3.8. Ta ${fmtInt(TWELVE)} nie ma związku z liczbą mnożników: liczby maszyny dobrano tak, żeby odchylenie sumy wyszło równo ${fmtNum(SIG_SHOWN, 1)}.` },
      { result: term(`odchylenie sumy ${fmtInt(K_MAX)} logarytmów`, SIG_SHOWN, fmtFixed(SIG_SHOWN, 2)), expr: [term('odchylenie jednego', round(SD_ONE, 3), T_SD1), '×', term(`pierwiastek z liczby mnożników (${fmtInt(K_MAX)})`, round(Math.sqrt(K_MAX), 3), T_SQ)], note: 'Odchylenie sumy niezależnych składników rośnie jak pierwiastek z ich liczby (lekcja 2.10).' },
    ],
    apply: (s) => ({ ...s, phase: 'log', med: MED, sig: SIGMA }),
    animate: { duration: 4, frame: axisFrame, lead: 'Przełączamy oś poziomą z minut na skalę logarytmiczną. Patrz, co dzieje się z ogonem.' },
  },
  {
    id: 'parametry',
    title: 'Dwa parametry: mediana i rozrzut logarytmiczny',
    controls: ['mediana', 'sigma'],
    what: (s) => {
      const e1 = eShown(s.sig);
      const e2 = eShown(2 * s.sig);
      const m = fmtNum(s.med, 1);
      return `Suwaki: mediana ${m} min, σ = ${F2(s.sig)}. Te same sesje przeliczamy na nowe ustawienia. Mediana przesuwa dzwon po osi logarytmicznej: pomnożenie wszystkich sesji przez tę samą liczbę to na ln dodanie stałej. σ to [[odchylenie w skali logarytmicznej]] (log-scale standard deviation), czyli odchylenie logarytmów długości. Rozciąga dzwon.\n\n[[reguła 68–95–99,7|Reguła 68–95]] z lekcji 3.9 działa na logarytmach, a po powrocie do minut staje się regułą „razy”. e^σ to e podniesione do potęgi σ: e^${F2(s.sig)} = ${F3(e1)}. 68% sesji leży między mediana / e^σ a mediana × e^σ: od ${m} / ${F3(e1)} = ${fmtFixed(s.med / e1, 1)} do ${m} × ${F3(e1)} = ${fmtFixed(s.med * e1, 1)} min. 95% — z e^(2σ) = ${F3(e2)}: od ${m} / ${F3(e2)} = ${fmtFixed(s.med / e2, 1)} do ${m} × ${F3(e2)} = ${fmtFixed(s.med * e2, 1)} min.\n\nPod osią druga podziałka: [[wynik z]] = (ln wartości − ln mediany) / σ.`;
    },
    why: `Rozrzut takich danych opisuje się mnożnikiem, nie minutami: przy medianie ${T_MED} min i σ = ${T_SIG} typowa sesja jest do ${krotnie(E_S)} krótsza albo dłuższa od mediany, więc w minutach pas jest krzywy (od ${fmtFixed(LO68, 1)} do ${fmtFixed(HI68, 1)}). „± tyle minut” tu nie pasuje. W następnym kroku policzymy z tych dwóch liczb średnią.`,
    formulas: (s) => {
      const e1 = eShown(s.sig);
      return [
        { result: term('mnożnik e^σ', e1, F3(e1)), expr: ['e do potęgi', term('σ', s.sig, F2(s.sig))] },
        { result: term('dolna granica 68% (min)', s.med / e1, fmtFixed(s.med / e1, 1), 'pas68'), expr: [term('mediana (min)', s.med, fmtNum(s.med, 1), 'mediana'), '/', term('e^σ', e1, F3(e1))] },
        { result: term('górna granica 68% (min)', s.med * e1, fmtFixed(s.med * e1, 1), 'pas68'), expr: [term('mediana (min)', s.med, fmtNum(s.med, 1), 'mediana'), '×', term('e^σ', e1, F3(e1))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'parametry', med: onGrid(env.params.mediana, MED_SLIDER, MED), sig: onGrid(env.params.sigma, SIG_SLIDER, SIGMA) }),
  },
  {
    id: 'srednia',
    title: 'Średnia słownie',
    predict: predictRatio,
    what: (s) => {
      const st = dataStats(base(s));
      return `Wracamy do maszyny: mediana ${T_MED} min, σ = ${T_SIG}. Średnia = mediana × e^(σ² / 2). Słownie: podnieś σ do kwadratu, podziel przez 2, weź e do tej potęgi i pomnóż przez medianę. Przy σ = ${T_SIG}: σ² / 2 = ${fmtNum(SIGMA * SIGMA, 2)} / 2 = ${fmtNum(HALF_SQ, 2)}, więc średnia = ${T_MED} × e^${fmtNum(HALF_SQ, 2)} = ${T_MED} × ${F3(E_HALF_SQ)} = ${T_MEAN} min.\n\nPrzy σ = ${F2(SIG_BIG)}: σ² / 2 = ${fmtNum(SIG_BIG * SIG_BIG, 2)} / 2 = ${fmtNum(HALF_SQ_BIG, 3)}, a e^${fmtNum(HALF_SQ_BIG, 3)} = ${F3(RATIO_BIG)}: średnia jest ${krotnie(RATIO_BIG)} większa od mediany.\n\nMediana to zarazem [[średnia geometryczna]] (lekcja 0.5): weź ln każdej sesji, policz średnią logarytmów i wróć przez e. W tym losowaniu e^(średnia z ln) = ${min1(st.geo)}, mediana ${min1(st.median)}, średnia ${min1(st.mean)}.`;
    },
    why: 'Średnią napędza ogon: kilka bardzo długich sesji podnosi ją tym bardziej, im dłuższy ogon, czyli im większe σ. Mediana na ogon nie reaguje. W następnym kroku odpowiemy na pytanie lekcji.',
    formulas: () => [
      { result: term('σ² / 2', HALF_SQ, fmtNum(HALF_SQ, 2)), expr: [term('σ', SIGMA, T_SIG), '×', term('σ', SIGMA, T_SIG), '/', '2'] },
      { result: term('średnia (min)', MEAN_SHOWN, T_MEAN, 'srednia'), expr: [term('mediana (min)', MED, T_MED, 'mediana'), '×', term(`e^${fmtNum(HALF_SQ, 2)}`, E_HALF_SQ, F3(E_HALF_SQ))] },
    ],
    apply: (s) => ({ ...s, phase: 'srednia', med: MED, sig: SIGMA }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź: progi i percentyle na skali logarytmicznej',
    what: (s) => {
      const v = base(s);
      const c = countAbove(v, THRESH);
      const st = dataStats(v);
      return `Ponad godzinę: przechodzimy na logarytmy. Wynik z = (ln ${T_THR} − ln ${T_MED}) / ${T_SIG} = ln(${T_THR} / ${T_MED}) / ${T_SIG} = ${F3(LN_RATIO)} / ${T_SIG} = ${fmtFixed(Z60, 2)}. Pole dzwonu na prawo od ${fmtFixed(Z60, 2)} to ${T_P60} (pomarańczowe pole): ponad godzinę gra ok. ${T_P60PCT} sesji, czyli ${T_N} × ${T_P60} = ${T_COUNT} z ${T_N}. W tym losowaniu: ${sesji(c)}. Liczba z jednego losowania skacze zwykle o ok. ${fmtInt(P60_COUNT_SD)} wokół ${T_COUNT}.\n\np95: wartość = mediana × e^(wynik z × σ), a dla p95 wynik z = ${F3(Z95)}. ${F3(Z95)} × ${T_SIG} = ${F3(Z95_S)}, więc p95 = ${T_MED} × e^${F3(Z95_S)} = ${T_MED} × ${F3(E_Z95)} = ${T_P95} min. W tym losowaniu p95 z danych: ${min1(st.p95)}.\n\nTypowa sesja trwa ok. ${T_MED} min — to mediana. ${T_MEAN} min to średnia: potrzebna, gdy liczymy łączny czas gry. Łączny czas = liczba sesji × średnia = ${fmtInt(TOTAL_N)} × ${T_MEAN} = ${fmtInt(TOTAL_MEAN)} min, a mediana dałaby ${fmtInt(TOTAL_N)} × ${T_MED} = ${fmtInt(TOTAL_MED)} min, o ${fmtInt(Math.round(100 * TOTAL_GAP))}% za mało.`;
    },
    why: `To odpowiedź na pytanie lekcji. Zdanie „typowa sesja trwa ${T_MEAN} minuty” myli średnią z wartością typową: typowa jest mediana, ${T_MED} min, a średnia ${T_MEAN} min służy do sum i łącznego czasu. Progi i percentyle liczymy na logarytmach, a wynik wraca do minut przez e. W następnym kroku: jak rozpoznać, że ten rachunek wolno zastosować.`,
    formulas: (s) => {
      const c = countAbove(base(s), THRESH);
      return [
        { result: term('wynik z progu', Z60, fmtFixed(Z60, 2), 'ogon'), expr: [term(`ln(${T_THR} / ${T_MED})`, LN_RATIO, F3(LN_RATIO)), '/', term('σ', SIGMA, T_SIG)] },
        { result: term(`sesji ponad ${T_THR} min (wzór)`, N * P60_SHOWN, T_COUNT, 'ogon'), expr: [term('liczba sesji', N, T_N), '×', term(`pole dzwonu na prawo od z = ${fmtFixed(Z60, 2)}`, P60_SHOWN, T_P60, 'ogon')] },
        { result: term(`część ponad ${T_THR} min w tym losowaniu`, c / N, fmtFixed(c / N, 4), 'ogon'), expr: [term(`sesje ponad ${T_THR} min`, c, fmtInt(c), 'ogon'), '/', term('wszystkie sesje', N, T_N)] },
        { result: term('p95 (min)', P95_SHOWN, T_P95, 'p95'), expr: [term('mediana', MED, T_MED, 'mediana'), '×', term(`e^${F3(Z95_S)}`, E_Z95, F3(E_Z95))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', med: MED, sig: SIGMA }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie i jak rozpoznać',
    what: (s) => {
      const r = ratioData(base(s));
      return `W telemetrii logarytmiczno-normalne bywają: długość sesji, czas ładowania (σ ok. ${fmtNum(LOAD_SIGMA, 1)}), czas odpowiedzi serwera, rozmiar zapisu stanu, droga przebyta w sesji. Wszędzie tam wynik składa się z wielu mnożników.\n\nRozpoznanie: wartości tylko dodatnie, ogon w prawo, średnia > mediana. Po logarytmie histogram jest symetryczny, a [[wykres kwantyl–kwantyl]] logarytmów (lekcja 1.8) układa się w prostą. Sprawdzian liczbowy: średnia / mediana ≈ e^(σ² / 2). W tym losowaniu ${fmtFixed(r.a, 1)} / ${fmtFixed(r.b, 1)} = ${fmtFixed(r.r, 2)}, a ze wzoru e^${fmtNum(HALF_SQ, 2)} = ${F3(E_HALF_SQ)}.`;
    },
    formulas: (s) => {
      const r = ratioData(base(s));
      return [{ result: term('średnia / mediana w tym losowaniu', r.r, fmtFixed(r.r, 2)), expr: [term('średnia (min)', r.a, fmtFixed(r.a, 1), 'srednia'), '/', term('mediana (min)', r.b, fmtFixed(r.b, 1), 'mediana')], note: `Ze wzoru: e^${fmtNum(HALF_SQ, 2)} = ${F3(E_HALF_SQ)}.` }];
    },
    why: () => `To lista kontrolna przed rachunkiem z kroku ${krok('odpowiedz')}. Gdy dane nie są dodatnie albo logarytmy nie układają się w dzwon, wzory z tej lekcji dają złe progi. W ostatnim kroku: krewni tego rozkładu.`,
    apply: (s) => ({ ...s, phase: 'gdzie', med: MED, sig: SIGMA }),
  },
  {
    id: 'pokrewne',
    title: 'Pokrewne',
    what: () =>
      'Normalny: logarytm tego rozkładu (lekcja 3.9). Gamma: podobny garb, lżejszy ogon i inny mechanizm — suma etapów (lekcja 3.11). Weibulla: czas do zdarzenia z ryzykiem zmiennym w czasie (lekcja 3.14). Pareto: dużo cięższy ogon (lekcja 3.13). Mieszanki: sesje z trzech klas sprzętu o różnych medianach pod jednym histogramem (lekcja 3.17). Przekształcenia i znaczenie średniej po logarytmie (lekcja 3.20).',
    why: () => `Na pytanie z początku: typowa sesja trwa ok. ${T_MED} min (mediana), średnia ${T_MEAN} min wynika z długiego ogona. Ponad godzinę gra ok. ${T_P60PCT} sesji, a p95 to ${T_P95} min.`,
    apply: (s) => ({ ...s, phase: 'pokrewne', med: MED, sig: SIGMA }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.12: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.12',
  title: `Ile trwa typowa sesja — ${T_MED} czy ${fmtNum(MEAN_SHOWN, 1)} minuty?`,
  part: 3,
  level: 'rdzeń',
  requires: ['3.9'],
  defaultSeed: DEFAULT_SEED,
  question: `Długość sesji na sprzęcie średnim: mediana ${T_MED} min, średnia ${T_MEAN} min. Jaki odsetek sesji trwa ponad godzinę, ile wynosi p95 i co właściwie znaczy zdanie z raportu „typowa sesja trwa ${T_MEAN} minuty”?`,
  params: [
    { id: 'mediana', label: 'Mediana (min)', kind: 'slider', default: MED, min: MED_SLIDER.min, max: MED_SLIDER.max, step: MED_SLIDER.step, format: (v) => `${fmtNum(v, 1)} min` },
    { id: 'sigma', label: 'σ (odchylenie w skali logarytmicznej)', kind: 'slider', default: SIGMA, min: SIG_SLIDER.min, max: SIG_SLIDER.max, step: SIG_SLIDER.step, format: (v) => fmtNum(v, 2) },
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

