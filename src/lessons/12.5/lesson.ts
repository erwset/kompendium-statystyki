/**
 * Lekcja 12.5 — Trajektorie: które miary trasy zależą od kroku zapisu pozycji, jak je sprowadzić
 * do wspólnego kroku i jak porównać kształt dwóch tras (Fréchet, DTW — idea).
 */
import { ease, lerp3, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtSigned } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, OverlaySpec, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { Track, TrueTrajectory, Vec3 } from '../../world';
import {
  ANCHOR, ANCHOR_STEPS, ANCHOR_STOP_TRUE, ANCHOR_T_ALIGNED, DEFAULT_SEED_X, DIGITS, DTW, DURATION, DT, FRECHET, MANY, PAIRS, ROUTE_A, ROUTE_B, STEPS, STEP_A, STEP_B, STOP_THR, WALK, WINDOW,
  chancesOf, measures, recordOf, resampled, showcaseWindow, slowSegments, stepNo, stopsOf, trajectoryFor, type Row,
} from './model';
import { LIFT, leashScene, stationScene, type RecordLayer } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number; // 0 = pytanie, k = po kroku k
  /** krok zapisu z suwaka w kroku 5 (s) */
  h: number;
  /** wynik losowania sesji: droga z zapisu co 0,05 s, co 0,2 s i co 1 s (m) */
  lengths: readonly [number, number, number];
}

// ───────────────────────────── liczby i napisy ─────────────────────────────

const rd = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
export const sec = (h: number): string => `${fmtNum(h)} s`;
export const m = (x: number): string => `${fmtFixed(x, DIGITS.L)} m`;
export const mps = (x: number): string => `${fmtFixed(x, DIGITS.V)} m/s`;
export const tt = (x: number): string => fmtFixed(x, DIGITS.T);
export const st = (x: number): string => `${fmtFixed(x, DIGITS.S)} s`;
/** zmiana w procentach liczona z POKAZANYCH liczb (d miejsc) */
export const pct = (a: number, b: number, d: number): string => `${fmtSigned((rd(b, d) / rd(a, d) - 1) * 100, 1)}%`;
/** wielkość spadku w procentach (bez znaku), z pokazanych liczb */
export const drop = (a: number, b: number, d: number): string => `${fmtFixed(Math.abs((rd(b, d) / rd(a, d) - 1) * 100), 1)}%`;
const WALK_PART = 0.4; // przykład: tyle sekundy odcinka gracz idzie
const odcinkow = (n: number): string => fmtCount(n, 'odcinek', 'odcinki', 'odcinków');

export const KROK = 'krok', TOP = 'zgory';
const params: ParamDef[] = [
  { id: TOP, label: 'Widok z góry', kind: 'toggle', default: false, help: 'Wyłączone: Stacja pod kątem, widać wysokość trasy.' },
  { id: KROK, label: 'Krok zapisu', kind: 'slider', default: 4, values: [...STEPS], help: 'Co ile sekund zapisujemy pozycję (wiersz „ta sesja” w tabeli).', format: (v) => sec(v) },
];
const stepOf = (env: Env): number => {
  const v = Number(env.params[KROK] ?? 4);
  return (STEPS as readonly number[]).includes(v) ? v : 4;
};
const topOf = (env: Env): boolean => env.params[TOP] === true;

/** Wszystko o sesji z ziarna: trasa, zapisy 1.5 i 1.6, miary. */
export interface Session {
  traj: TrueTrajectory;
  T05: Track; A: Track; B: Track; Ar: Track;
}
const sessCache = new Map<number, Session>();
export function session(seed: number): Session {
  let s = sessCache.get(seed);
  if (!s) {
    const traj = trajectoryFor(seed), A = recordOf(traj, STEP_A);
    s = { traj, T05: recordOf(traj, DT), A, B: recordOf(traj, STEP_B), Ar: resampled(A, STEP_B) };
    if (sessCache.size > 8) sessCache.clear();
    sessCache.set(seed, s);
  }
  return s;
}

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
function speedFormula(label: string, L: number, tag: string): LiveFormula {
  const v = rd(L, DIGITS.L) / DURATION;
  return { result: term(label, v, mps(v), tag), expr: [term('długość drogi', rd(L, DIGITS.L), m(L), tag), '/', term('czas sesji', DURATION, sec(DURATION))] };
}
function stopFormula(label: string, track: Track, h: number, tag: string): LiveFormula {
  const c = slowSegments(track).count;
  return { result: term(label, c * h, st(c * h), tag), expr: [term('liczba wolnych odcinków', c, fmtInt(c), tag), '×', term('krok zapisu', h, sec(h))] };
}
function windowFormula(label: string, w: { path: number; straight: number }, tag: string): LiveFormula {
  const p = rd(w.path, 2), q = rd(w.straight, 2), v = p / q;
  return { result: term(label, v, tt(v), tag), expr: [term('droga w oknie', p, `${fmtFixed(p, 2)} m`, tag), '/', term('przemieszczenie w oknie', q, `${fmtFixed(q, 2)} m`, 'okno')] };
}
function windowText(w: { path: number; straight: number }): string {
  const p = rd(w.path, 2), q = rd(w.straight, 2);
  return `${fmtFixed(p, 2)} / ${fmtFixed(q, 2)} = ${tt(p / q)}`;
}

// ───────────────────────────── tabela ─────────────────────────────

const COLS = ['krok zapisu', 'droga [m]', 'prędkość [m/s]', 'krętość', 'postój [s]', 'w Arenie [s]', 'przemieszczenie [m]'];
const cells = (r: Row, tag?: string) => [
  fmtFixed(r.L, DIGITS.L), fmtFixed(r.V, DIGITS.V), fmtFixed(r.T, DIGITS.T), fmtFixed(r.S, DIGITS.S), fmtFixed(r.A, DIGITS.A), fmtFixed(r.D, DIGITS.D),
].map((text) => ({ text, ...(tag ? { tag } : {}) }));
export function sessionRowAt(s: Session, h: number): Row {
  const r = recordOf(s.traj, h), mm = measures(r), c = chancesOf(r);
  return { L: mm.L, V: rd(mm.L, DIGITS.L) / DURATION, T: mm.T, S: mm.S, A: c.A, D: c.D }; // prędkość z pokazanej drogi
}
function stepsTable(s: Session, h: number, rows: number = ANCHOR_STEPS.length + 1): OverlaySpec {
  const all = [
    ...ANCHOR_STEPS.map((k) => ({ header: `co ${sec(k)}`, cells: cells(ANCHOR[k]) })),
    { header: `ta sesja, co ${sec(h)}`, cells: cells(sessionRowAt(s, h), 'zapis').map((c) => ({ ...c, strong: true })) },
  ];
  return { kind: 'table', id: 'kroki', title: `Średnie z ${fmtInt(MANY)} sesji i ta sesja`, columns: COLS, rows: all.slice(0, rows), placement: 'bottom' };
}
function answerTable(s: Session): OverlaySpec {
  const a = measures(s.A), b = measures(s.B), r = measures(s.Ar);
  const row = (header: string, f: (x: typeof a) => number, d: number) => ({ header, cells: [f(a), f(b), f(r)].map((v, i) => ({ text: fmtFixed(v, d), tag: i === 1 ? 'po' : 'przed' })) });
  return { kind: 'table', id: 'odpowiedz', title: 'Ta sesja: surowe zapisy i po przepróbkowaniu do 1 s', columns: ['miara', `build 1.5 (co ${sec(STEP_A)})`, `build 1.6 (co ${sec(STEP_B)})`, 'build 1.5 przepróbkowany'],
    rows: [row('droga [m]', (x) => x.L, DIGITS.L), row('prędkość [m/s]', (x) => rd(x.L, DIGITS.L) / DURATION, DIGITS.V), row('krętość', (x) => x.T, DIGITS.T), row('postój [s]', (x) => x.S, DIGITS.S)], placement: 'bottom' };
}

// ───────────────────────────── obraz ─────────────────────────────

const blue = (track: Track, extra: Partial<RecordLayer> = {}): RecordLayer => ({ track, color: 'blue', id: 'a', ...extra });
const orange = (track: Track): RecordLayer => ({ track, color: 'orange', id: 'b' });

function windowLayer(s: Session) {
  const w = showcaseWindow(s.traj), t0 = s.A.times[w.a.from], t1 = s.A.times[w.a.to];
  const path = s.T05.positions.filter((_, i) => s.T05.times[i] >= t0 - 1e-9 && s.T05.times[i] <= t1 + 1e-9);
  return { path, from: s.A.positions[w.a.from], to: s.A.positions[w.a.to] };
}

const viewCache = new Map<string, SceneSpec>();
function sceneAt(phaseNo: number, h: number, env: Env): SceneSpec {
  const key = `${phaseNo}|${h}|${env.seed}|${topOf(env)}`;
  let v = viewCache.get(key);
  if (!v) {
    if (viewCache.size > 32) viewCache.clear();
    viewCache.set(key, (v = buildScene(phaseNo, h, env)));
  }
  return v;
}
function buildScene(phaseNo: number, h: number, env: Env): SceneSpec {
  const s = session(env.seed), top = topOf(env);
  const recs = [blue(s.A), orange(s.B)];
  switch (phaseNo) {
    case 0:
      return stationScene({}, `Stacja: strefy, ściany i przerwy na drzwi. Gracz chodzi tu przez ${fmtInt(DURATION / 60)} minut.`, top);
    case 1: case 2:
      return stationScene({ truth: s.T05, records: recs }, `Cienka linia: trasa z generatora. Niebieskie: zapis co ${sec(STEP_A)} (build 1.5). Pomarańczowe: zapis co ${sec(STEP_B)} (build 1.6).`, top);
    case 3:
      return stationScene({ truth: s.T05, records: recs, tube: windowLayer(s) }, `Tubus: okno ${sec(WINDOW)}. Przerywana linia: przemieszczenie w oknie.`, top);
    case 4:
      return stationScene({ truth: s.T05, records: recs, stops: [{ id: 'a', color: 'blue', items: stopsOf(s.A) }, { id: 'b', color: 'orange', items: stopsOf(s.B) }] },
        `Krążki na podłodze: postoje widoczne w zapisie co ${sec(STEP_A)} (niebieskie) i co ${sec(STEP_B)} (pomarańczowe).`, top);
    case 5:
      return stationScene({ truth: s.T05, records: [{ track: recordOf(s.traj, h), color: 'neutral', id: 'k' }], table: stepsTable(s, h) }, `Szare kulki: zapis tej sesji co ${sec(h)}.`, top);
    case 6:
      return stationScene({ truth: s.T05, records: [blue(s.Ar), orange(s.B)] }, 'Oba zapisy po przepróbkowaniu do 1 s: niebieskie i pomarańczowe kulki leżą w tych samych miejscach.', top);
    case 7:
      return leashScene();
    default:
      return stationScene({ truth: s.T05, records: [blue(s.Ar), orange(s.B)], table: answerTable(s) }, 'Po przepróbkowaniu do 1 s oba buildy dają te same miary.', top);
  }
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s.phase, s.h, env);

/** Aktorzy sceny z przezroczystością pomnożoną przez o (znikanie przy przejściu). */
function faded(actors: readonly ActorSpec[], o: number): ActorSpec[] {
  return actors.map((a) => {
    if (a.kind === 'lines') return { ...a, series: a.series.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * o })) };
    if (a.kind === 'blocks') return { ...a, items: a.items.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * o })) };
    if (a.kind === 'labels') return { ...a, items: a.items.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * o })) };
    return a;
  });
}
/** Obraz `next` plus aktorzy z `prev`, których w `next` nie ma, gasnący w pierwszej części animacji. */
function crossFade(prev: SceneSpec, next: SceneSpec, t: number, until = 0.3): SceneSpec {
  const ids = new Set(next.actors.map((a) => a.id));
  const gone = prev.actors.filter((a) => !ids.has(a.id));
  return { ...next, actors: [...next.actors, ...faded(gone, 1 - phase(t, 0, until))] };
}

/** Krok 5: tabela rośnie wiersz po wierszu. */
function tableFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  const after = sceneAt(next.phase, next.h, env);
  const rows = Math.max(1, Math.ceil(t * (ANCHOR_STEPS.length + 1)));
  return { ...crossFade(view(prev, env), after, t), overlays: [stepsTable(session(env.seed), next.h, rows)] };
}

/** Cel każdego punktu linii 0,2 s: to samo miejsce na odcinku między pełnymi sekundami (liczone raz na sesję). */
const targetCache = new WeakMap<Session, Vec3[]>();
function targetsOf(s: Session): Vec3[] {
  let g = targetCache.get(s);
  if (!g) {
    const k = Math.round(STEP_B / STEP_A), Q = s.Ar.positions;
    g = s.A.positions.map((_, i) => {
      const j = Math.floor(i / k), u = (i % k) / k;
      return j + 1 < Q.length ? lerp3(Q[j], Q[j + 1], u) : Q[Math.min(j, Q.length - 1)];
    });
    targetCache.set(s, g);
  }
  return g;
}

/** Krok 6: niebieskie kulki gasną poza pełnymi sekundami, niebieska linia przechodzi w odcinki co 1 s. */
function commonFrame(prev: State, _next: State, t: number, env: Env): SceneSpec {
  const s = session(env.seed), p = ease(phase(t, 0.2, 1)), k = Math.round(STEP_B / STEP_A);
  const P = s.A.positions, G = targetsOf(s);
  const line: Vec3[] = P.map((pt, i) => lerp3(pt, G[i], p));
  const after = stationScene({ truth: s.T05, records: [blue(s.A, { opacity: (i) => (i % k === 0 ? 1 : 1 - p), line }), orange(s.B)] }, `Przepróbkowanie do ${sec(STEP_B)}: z zapisu co ${sec(STEP_A)} zostają pełne sekundy.`, topOf(env));
  return crossFade(view(prev, env), after, t, 0.2);
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_MOST = 'p-najczulsza';
const MEASURE_OPTIONS = [
  { id: 'droga', text: 'długość drogi' },
  { id: 'predkosc', text: 'średnia prędkość' },
  { id: 'kretosc', text: `krętość w oknie ${sec(WINDOW)}` },
  { id: 'arena', text: 'czas w Arenie' },
];
const A2 = ANCHOR[STEP_A], A1 = ANCHOR[STEP_B];
const dropsList = (): string =>
  `krętość ${pct(A2.T, A1.T, DIGITS.T)}, droga ${pct(A2.L, A1.L, DIGITS.L)}, prędkość ${pct(A2.V, A1.V, DIGITS.V)}, czas w Arenie ${pct(A2.A, A1.A, DIGITS.A)}`;
const anchorDrops = (): string => `średnio w ${fmtInt(MANY)} sesjach: ${dropsList()}`;
/** spadek krętości (w procentach, całkowity), gdy okna obu zapisów kończą się w tej samej chwili */
const ALIGNED_DROP = fmtInt(Math.abs((A1.T / ANCHOR_T_ALIGNED - 1) * 100));
/** Komentarz do krętości jednej sesji: traci więcej niż droga, mniej niż droga albo rośnie. */
export function tortuosityLuck(a: { T: number; L: number }, b: { T: number; L: number }): string {
  const ta = rd(a.T, DIGITS.T), tb = rd(b.T, DIGITS.T);
  const here = `W tej sesji: krętość ${pct(a.T, b.T, DIGITS.T)}, droga ${pct(a.L, b.L, DIGITS.L)}.`;
  if (tb > ta) return `${here} Akurat w tej sesji krętość wzrosła: średnią z okien potrafi pociągnąć jedno okno z bardzo małym przemieszczeniem. Reguła mówi o średniej z wielu sesji.`;
  if (tb / ta >= rd(b.L, DIGITS.L) / rd(a.L, DIGITS.L)) return `${here} Akurat w tej sesji krętość straciła nie więcej niż droga: średnią z okien potrafi pociągnąć jedno okno z bardzo małym przemieszczeniem. Reguła mówi o średniej z wielu sesji.`;
  return here;
}
const predictMost: PredictTask = {
  kind: 'predykcja', id: PREDICT_MOST, title: 'która miara straci najwięcej',
  prompt: `Przechodzimy z zapisu co ${sec(STEP_A)} na zapis co ${sec(STEP_B)}. Gracz chodzi tak samo. **Która miara straci najwięcej (w procentach)?** Odpowiedz z rozumowania, nie licz z raportu.`,
  input: { type: 'choice', options: MEASURE_OPTIONS },
  hints: [
    'Pomyśl, która miara liczy drogę w krótkich oknach, a nie w całej sesji.',
    `Droga z zapisu co ${sec(STEP_B)} traci ścięte zakręty. Sprawdź też, na której próbce kończy się okno ${sec(WINDOW)} w każdym z dwóch zapisów.`,
    `Krętość okna = droga w oknie / odległość w linii prostej od pierwszej do ostatniej próbki okna. Przy zapisie co ${sec(STEP_B)} licznik gubi ścięte zakręty, a ostatnia próbka okna wypada na pełnej sekundzie, więc okno obejmuje krótszy kawałek marszu.`,
  ],
  explanation: 'Krętość traci z dwóch powodów: licznik gubi ścięte zakręty (jak droga), a okno z rzadszego zapisu kończy się wcześniej i obejmuje krótszy kawałek marszu, w którym gracz mniej kluczy. Czas w Arenie liczy się z chwil, nie z odległości: stoi w miejscu.',
  reveal: (answer, _state, env) => {
    const s = session(env.seed), a = measures(s.A), b = measures(s.B);
    const here = `W tej sesji: krętość ${pct(a.T, b.T, DIGITS.T)}, droga ${pct(a.L, b.L, DIGITS.L)}.`;
    const verdict = answer === 'kretosc' ? 'trafione' : 'daleko';
    const comment: Record<string, string> = {
      kretosc: `Tak. ${tortuosityLuck(a, b)}`,
      droga: `Droga traci tylko ścięte zakręty. Krętość traci je także, a do tego okno z zapisu co ${sec(STEP_B)} kończy się na pełnej sekundzie i obejmuje krótszy kawałek marszu, więc traci więcej. ${here}`,
      predkosc: `Prędkość = droga / czas sesji, więc traci dokładnie tyle samo procent co droga, nie więcej. ${here}`,
      arena: 'Czas w Arenie liczy się z chwil, w których gracz był w Arenie, a nie z odległości między próbkami. Przy zapisie co sekundę zmienia się najwyżej o ułamek sekundy na każde wejście i wyjście.',
    };
    return { truthText: anchorDrops(), verdict, comment: comment[String(answer)] ?? comment.droga };
  },
  samples: { correct: 'kretosc', wrong: 'droga' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'probki', title: 'Trasa jako próbki', controls: [TOP],
    what: (_s, env) => {
      const s = session(env.seed), t = measures(s.T05), a = measures(s.A), b = measures(s.B);
      return `Ta sama ${fmtInt(DURATION / 60)}-minutowa sesja w dwóch zapisach. Cienka linia: trasa z generatora co ${sec(DT)} (${fmtInt(s.T05.times.length)} punktów, rysujemy co kilka). Niebieskie kulki: zapis co ${sec(STEP_A)}, jak w buildzie 1.5 (${fmtInt(s.A.times.length)} próbek). Pomarańczowe kulki: zapis co ${sec(STEP_B)}, jak w buildzie 1.6 (${fmtInt(s.B.times.length)} próbek), uniesione o ${fmtInt(Math.round(LIFT * 100))} cm, żeby się nie zlewały.\n\nDługość drogi = suma odległości między kolejnymi próbkami. Liczymy w 3D, więc zmiany wysokości głowy też są drogą. Wychodzi ${m(t.L)} z zapisu co ${sec(DT)}, ${m(a.L)} z zapisu co ${sec(STEP_A)} i ${m(b.L)} z zapisu co ${sec(STEP_B)}. To [[ścinanie zakrętów]] (corner cutting): odcinek prosty między próbkami jest krótszy od łuku, który gracz przeszedł.`;
    },
    why: (_s, env) => `Gracz w obu zapisach chodził identycznie, a drogi się różnią. To punkt wyjścia: różnica bez żadnej zmiany zachowania. Dokładna droga z planu generatora to ${m(session(env.seed).traj.truth.pathLength)}; zapis co ${sec(DT)} jest od niej krótszy minimalnie, więc traktujemy go jak prawdę.`,
    formulas: (_s, env) => {
      const s = session(env.seed), a = rd(measures(s.A).L, DIGITS.L), b = rd(measures(s.B).L, DIGITS.L);
      return [{ result: term('różnica dróg', a - b, m(a - b), 'wynik'), expr: [term(`droga z zapisu co ${sec(STEP_A)}`, a, m(a), 'przed'), '−', term(`droga z zapisu co ${sec(STEP_B)}`, b, m(b), 'po')] }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'predkosc', title: 'Prędkość', controls: [TOP],
    what: (_s, env) => {
      const s = session(env.seed), a = rd(measures(s.A).L, DIGITS.L), b = rd(measures(s.B).L, DIGITS.L);
      return `Średnia prędkość = długość drogi / czas sesji. Zapis co ${sec(STEP_A)}: ${fmtFixed(a, DIGITS.L)} / ${fmtInt(DURATION)} = ${mps(a / DURATION)}. Zapis co ${sec(STEP_B)}: ${fmtFixed(b, DIGITS.L)} / ${fmtInt(DURATION)} = ${mps(b / DURATION)}.`;
    },
    why: (_s, env) => {
      const s = session(env.seed);
      return `Czas sesji jest w obu zapisach ten sam, więc prędkość dziedziczy błąd drogi w tej samej proporcji: obie spadają o ${drop(measures(s.A).L, measures(s.B).L, DIGITS.L)}. Raport „gracze chodzą wolniej” powtarza więc tylko „droga krótsza”.`;
    },
    formulas: (_s, env) => {
      const s = session(env.seed);
      return [speedFormula(`prędkość, zapis co ${sec(STEP_A)}`, measures(s.A).L, 'przed'), speedFormula(`prędkość, zapis co ${sec(STEP_B)}`, measures(s.B).L, 'po')];
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'kretosc', title: 'Krętość', controls: [TOP], predict: predictMost,
    what: (_s, env) => {
      const s = session(env.seed), w = showcaseWindow(s.traj), a = measures(s.A), b = measures(s.B);
      return `[[krętość]] (tortuosity) mówi, ile razy droga jest dłuższa od odcinka prostego. Dzielimy sesję na okna po ${sec(WINDOW)}. Krętość okna = droga w oknie / odległość w linii prostej od pierwszej do ostatniej próbki okna. Tę odległość nazywamy [[przemieszczenie]] (net displacement). 1 znaczy, że gracz szedł prosto.\n\nTubus na scenie to okno od ${sec(w.k * WINDOW)} do ${sec((w.k + 1) * WINDOW)}. Zapis co ${sec(STEP_A)}: ${windowText(w.a)}. Zapis co ${sec(STEP_B)}: ${windowText(w.b)}. Krętość sesji = średnia z krętości wszystkich okien: ${tt(a.T)} z zapisu co ${sec(STEP_A)} i ${tt(b.T)} z zapisu co ${sec(STEP_B)}.`;
    },
    why: (_s, env) => {
      const w = showcaseWindow(session(env.seed).traj), end = (w.k + 1) * WINDOW;
      return `Krętość traci z dwóch powodów. Licznik gubi ścięte zakręty, tak jak droga. Do tego okno z zapisu co ${sec(STEP_B)} kończy się na próbce ${sec(end - STEP_B)}, a z zapisu co ${sec(STEP_A)} na ${sec(end - STEP_A)}. Rzadszy zapis liczy więc krótszy kawałek marszu, a w krótszym kawałku gracz zwykle mniej kluczy. Dlatego w tym oknie zmienia się też przemieszczenie (${fmtFixed(rd(w.a.straight, 2), 2)} m → ${fmtFixed(rd(w.b.straight, 2), 2)} m). Średnio w ${fmtInt(MANY)} sesjach: ${dropsList()}. Gdyby okna obu zapisów kończyły się w tej samej chwili, krętość straciłaby ok. ${ALIGNED_DROP}%, niewiele więcej niż droga. Miary liczone w oknach są najbardziej czułe na zapis.`;
    },
    formulas: (_s, env) => {
      const w = showcaseWindow(session(env.seed).traj);
      return [windowFormula(`krętość okna, zapis co ${sec(STEP_A)}`, w.a, 'przed'), windowFormula(`krętość okna, zapis co ${sec(STEP_B)}`, w.b, 'po')];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'postoj', title: 'Czas postoju', controls: [TOP],
    what: (_s, env) => {
      const s = session(env.seed), ca = slowSegments(s.A).count, cb = slowSegments(s.B).count;
      return `[[próg postoju]] (stop speed threshold) to ${fmtNum(STOP_THR)} m/s. Na każdym odcinku między próbkami prędkość = odległość / czas; odcinek wolniejszy niż próg liczymy jako stanie. [[czas postoju]] (stop time) = suma czasu takich odcinków. Zapis co ${sec(STEP_A)}: ${odcinkow(ca)} × ${sec(STEP_A)} = ${st(ca * STEP_A)}. Zapis co ${sec(STEP_B)}: ${odcinkow(cb)} × ${sec(STEP_B)} = ${st(cb * STEP_B)}. Prawdziwe postoje z planu generatora: ${st(s.traj.truth.stopTime)}. Krążki na podłodze to postoje widoczne w zapisach; po najechaniu widać ich czas.`;
    },
    why: `Odcinek ${sec(STEP_B)}, w którym gracz stał ${fmtNum(STEP_B - WALK_PART)} s i szedł ${fmtNum(WALK_PART)} s z prędkością ${fmtNum(WALK, 1)} m/s, ma średnią prędkość ${fmtNum(WALK_PART)} × ${fmtNum(WALK, 1)} / ${fmtNum(STEP_B)} = ${fmtNum((WALK_PART * WALK) / STEP_B, 2)} m/s, ponad próg ${fmtNum(STOP_THR)} m/s, więc ten postój znika. Krótkie postoje giną w rzadkim zapisie. Średnio w ${fmtInt(MANY)} sesjach: ${st(ANCHOR_STOP_TRUE)} naprawdę, ${st(A2.S)} z zapisu co ${sec(STEP_A)}, ${st(A1.S)} z zapisu co ${sec(STEP_B)}.`,
    formulas: (_s, env) => {
      const s = session(env.seed);
      return [stopFormula(`czas postoju, zapis co ${sec(STEP_A)}`, s.A, STEP_A, 'przed'), stopFormula(`czas postoju, zapis co ${sec(STEP_B)}`, s.B, STEP_B, 'po')];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'tabela', title: 'Tabela kroków zapisu', controls: [TOP, KROK],
    what: (s) => {
      const lo = ANCHOR[ANCHOR_STEPS[0]], hi = ANCHOR[ANCHOR_STEPS[ANCHOR_STEPS.length - 1]];
      return `Ten sam rachunek dla wielu kroków zapisu. Wiersze „co … s” to średnie z ${fmtInt(MANY)} sesji generatora; każda sesja jest zapisana każdym krokiem. Ostatni wiersz to ta sesja przy kroku z suwaka „Krok zapisu” (teraz ${sec(s.h)}). Między krokiem ${sec(ANCHOR_STEPS[0])} a ${sec(ANCHOR_STEPS[ANCHOR_STEPS.length - 1])} czas w Arenie zmienia się z ${st(lo.A)} na ${st(hi.A)}, przemieszczenie stoi na ${m(lo.D)}. Droga spada z ${m(lo.L)} do ${m(hi.L)}, krętość z ${tt(lo.T)} do ${tt(hi.T)}, postój z ${st(lo.S)} do ${st(hi.S)}.`;
    },
    why: 'Wzór każdej miary jest ten sam, zmienia się tylko krok. Miary liczone z odległości między kolejnymi próbkami (droga, prędkość, krętość, postój) zależą od kroku. Miary liczone z chwil (czas w strefie) albo z dwóch skrajnych punktów (przemieszczenie) prawie nie: to one są „odporne”.',
    formulas: (s, env) => {
      const ss = session(env.seed), a = rd(sessionRowAt(ss, s.h).L, DIGITS.L), t = rd(measures(ss.T05).L, DIGITS.L), v = a / t;
      return [{ result: term('część drogi, która zostaje', v, fmtFixed(v, 3), 'zapis'), expr: [term(`droga z zapisu co ${sec(s.h)}`, a, m(a), 'zapis'), '/', term(`droga z zapisu co ${sec(DT)}`, t, m(t), 'prawda')] }];
    },
    apply: (s, env) => ({ ...s, phase: 5, h: stepOf(env) }),
    animate: { duration: 2.5, lead: 'Tabela rośnie wiersz po wierszu: od najgęstszego zapisu do najrzadszego.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : tableFrame(prev, next, t, env)) },
  },
  {
    id: 'wspolny', title: 'Wspólny krok', controls: [TOP],
    what: (_s, env) => {
      const s = session(env.seed), r = measures(s.Ar), b = measures(s.B);
      return `[[przepróbkowanie]] (resampling to a common step) = położenia w chwilach co ustalony krok, wyznaczone z zapisu interpolacją liniową. Obie sesje sprowadzamy do kroku ${sec(STEP_B)}, rzadszego z dwóch. Z zapisu co ${sec(STEP_A)} zostają pełne sekundy; reszta niebieskich kulek gaśnie. Po przepróbkowaniu: droga ${m(r.L)} i ${m(b.L)}, krętość ${tt(r.T)} i ${tt(b.T)}, czas postoju ${st(r.S)} i ${st(b.S)}.`;
    },
    why: `Siatka co ${sec(STEP_B)} jest częścią siatki co ${sec(STEP_A)}, więc przepróbkowany zapis z buildu 1.5 to te same punkty co zapis z buildu 1.6. Teraz różnica w mierze byłaby różnicą w zachowaniu, nie w zapisie. W tych danych build 1.6 nie zmienił chodzenia, więc różnice znikają.`,
    formulas: (_s, env) => {
      const s = session(env.seed), a = rd(measures(s.Ar).L, DIGITS.L), b = rd(measures(s.B).L, DIGITS.L);
      return [
        { result: term('różnica dróg', a - b, m(a - b), 'wynik'), expr: [term('droga z buildu 1.5 po przepróbkowaniu', a, m(a), 'przed'), '−', term('droga z buildu 1.6', b, m(b), 'po')] },
        stopFormula('czas postoju z buildu 1.5 po przepróbkowaniu', s.Ar, STEP_B, 'przed'),
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 2.5, lead: 'Zostawiamy z niebieskiego zapisu tylko pełne sekundy.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : commonFrame(prev, next, t, env)) },
  },
  {
    id: 'podobienstwo', title: 'Podobieństwo tras',
    what: () => {
      const ds = PAIRS.map((p) => fmtNum(p.d)), sum = PAIRS.reduce((acc, p) => acc + p.d, 0);
      const far = ROUTE_B[PAIRS.reduce((b, p) => (p.d > b.d ? p : b)).j], gap = ROUTE_A[1][0] - ROUTE_A[0][0];
      return `Wstawka na płasko: trasy A i B, po ${fmtCount(PAIRS.length, 'punkt', 'punkty', 'punktów')} co ${fmtNum(gap)} m. [[odległość Frécheta]] (Fréchet distance): dwie osoby idą swoimi trasami, każda tylko naprzód (wolno chwilę poczekać), połączone smyczą. Szukamy takiego marszu, przy którym najdłuższa potrzebna smycz jest najkrótsza. Tu najlepiej iść punkt w punkt: smycz ma kolejno ${fmtList(ds)} m, najdłuższa ${fmtNum(FRECHET)} m, przy punkcie (${fmtNum(far[0])}; ${fmtNum(far[1])}) trasy B.\n\n[[dopasowanie DTW]] (dynamic time warping): punkty łączymy w pary (jedna trasa może „poczekać”, czyli jej punkt trafia do kilku par) tak, żeby suma odległości par była najmniejsza. Tu ${fmtNum(sum)} m przy ${fmtInt(DTW.pathLength)} parach, średnio ${fmtNum(DTW.meanDistance)} m.`;
    },
    why: 'Pytanie „czy gracze chodzą tą samą drogą” ma dwie odpowiedzi. Fréchet łapie jedno odejście od trasy (najgorszy moment), DTW mówi, jak blisko są trasy średnio. Obie liczą odległości między punktami tras, a gęstszy zapis daje więcej punktów i inne pary, więc obie porównuj tylko przy tym samym kroku zapisu.',
    formulas: () => [{
      result: term('DTW: średnia odległość pary', DTW.meanDistance, `${fmtNum(DTW.meanDistance)} m`, 'wynik'),
      expr: ['(', ...PAIRS.flatMap((p, k) => [...(k ? ['+'] : []), term(`para ${k + 1}`, p.d, fmtNum(p.d), p.d === FRECHET ? 'wynik' : 'smycz')]), ')', '/', term('liczba par', DTW.pathLength, fmtInt(DTW.pathLength))],
    }],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: [TOP],
    what: (_s, env) => {
      const s = session(env.seed), ca = chancesOf(s.A), cb = chancesOf(s.B);
      const arena = ca.A === 0 && cb.A === 0 ? 'w tej sesji gracz nie wszedł do Areny w żadnym zapisie' : `w tej sesji Arena: ${st(ca.A)} z zapisu co ${sec(STEP_A)} i ${st(cb.A)} z zapisu co ${sec(STEP_B)}`;
      return `Porównywalne bez zmian: czas w strefach (${arena}), przemieszczenie start–koniec (${m(ca.D)} w obu zapisach) i liczby wizyt w długich strefach. Porównywalne dopiero po przepróbkowaniu do ${sec(STEP_B)}: droga, prędkość, krętość, czas postoju. Tabela pokazuje tę sesję: po przepróbkowaniu kolumny „build 1.6” i „build 1.5 przepróbkowany” są równe. „Wolniej i prościej” to zmiana zapisu, nie graczy.`;
    },
    why: `Zasada: najpierw ustal krok zapisu w obu okresach, potem sprowadź każdą sesję do wspólnego, rzadszego kroku, a dopiero potem porównuj rozkłady miar sesji (jednostką jest sesja, lekcja 12.1). Zagęszczanie rzadszego zapisu interpolacją nie pomaga (pułapka „Zagęszczę zapis”). Krok ${stepNo('podobienstwo')} dodaje to samo dla podobieństwa tras.`,
    formulas: (_s, env) => {
      const s = session(env.seed), r = rd(measures(s.Ar).T, DIGITS.T), b = rd(measures(s.B).T, DIGITS.T), a = rd(measures(s.A).T, DIGITS.T);
      return [
        { result: term('iloraz krętości, surowo', b / a, fmtFixed(b / a, 3), 'po'), expr: [term('krętość z buildu 1.6', b, tt(b), 'po'), '/', term(`krętość z buildu 1.5 co ${sec(STEP_A)}`, a, tt(a), 'przed')] },
        { result: term('iloraz krętości, wspólny krok', b / r, fmtFixed(b / r, 3), 'wynik'), expr: [term('krętość z buildu 1.6', b, tt(b), 'po'), '/', term('krętość z buildu 1.5 po przepróbkowaniu', r, tt(r), 'przed')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

if (steps.length !== 8) throw new Error('Lekcja 12.5: zła liczba kroków.');

const setup = (env: Env): State => {
  const s = session(env.seed);
  return { phase: 0, h: stepOf(env), lengths: [measures(s.T05).L, measures(s.A).L, measures(s.B).L] };
};

const lesson: Lesson<State> = {
  id: '12.5',
  title: 'Po buildzie 1.6 gracze chodzą wolniej i prościej — czy na pewno?',
  part: 12,
  level: 'rdzeń',
  requires: ['5.14'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Raport porównuje tydzień na buildzie 1.5 i tydzień na buildzie 1.6. Średnie na sesję: droga ${m(A2.L)} → ${m(A1.L)}, prędkość ${mps(A2.V)} → ${mps(A1.V)}, [[krętość]] (tortuosity: ile razy droga jest dłuższa od odcinka prostego) ${tt(A2.T)} → ${tt(A1.T)}, [[czas postoju]] (stop time: ile sekund gracz stał) ${st(A2.S)} → ${st(A1.S)}. Wniosek z raportu: „po buildzie 1.6 gracze chodzą wolniej, prościej i krócej stoją”. Jest jeden szczegół: w buildzie 1.6 zmieniono też krok zapisu pozycji z ${sec(STEP_A)} na ${sec(STEP_B)}. **Które miary dają się porównać między buildami, a które trzeba najpierw sprowadzić do wspólnego kroku?**`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
