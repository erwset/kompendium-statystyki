/**
 * Zadania 4.5: dwie manipulacje kamerą (RANDU; trzy generatory A/B/C), rachunek z zależności RANDU,
 * wybór „dlaczego 15 płaszczyzn”, predykcja odstępu płaszczyzn na scenie z miarką.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, ChoiceTask, Env, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task, Vec3 } from '../../engine/types';
import {
  A, ANGLE_STEP, B_EDGE_AZ, H_LEN, H_SUMSQ, B_EDGE_AZ_GRID, B_GEN, B_LAT, DEFAULT_VIEW, EDGE, EDGE_AZ, EDGE_AZ_GRID, HALF, M, MAX_DEV, MINSTD,
  N_TRIPLES, RANDU_LAT, RANDU_PERIOD_EXP, SPACING_M, deviationDeg, edgeDirInts, fromRelation, lcgStates, pcgWords, randuStates,
  randuTriples, stepNo, unitTriples, TWO32,
} from './model';
import { ORIGIN, axisTitles, cubeActors, dotsActor, orthoCam, planesActor, screenRight } from './scene';

const H = RANDU_LAT.h;
const deg = (v: number): string => `${fmtNum(v, 1)}°`;
const angleParams = [
  { id: 'az', label: 'Azymut kamery', kind: 'slider' as const, default: DEFAULT_VIEW.az, min: 0, max: 360, step: ANGLE_STEP, format: deg },
  { id: 'el', label: 'Elewacja kamery', kind: 'slider' as const, default: DEFAULT_VIEW.el, min: -90, max: 90, step: ANGLE_STEP, format: deg },
];
/** Odchylenie zaokrąglone tak jak w odczycie (jedno miejsce). */
const shownDev = (az: number, el: number, h: readonly number[]): number => Math.round(deviationDeg(az, el, h) * 10) / 10;
const DIR = edgeDirInts(H);
const B_DIR = edgeDirInts(B_LAT.h);
const fmtVec = (v: Vec3): string => `(${v.map((x) => fmtInt(x)).join(', ')})`;
const PLANES = RANDU_LAT.planes;

// ───────────────────────────── 1. manipulacja: RANDU ─────────────────────────────

interface CamState { az: number; el: number }
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '4.5-z1', title: 'Znajdź warstwy RANDU',
  prompt: `Sześcian zawiera ${fmtInt(N_TRIPLES)} sond RANDU. **Ustaw kamerę tak, żeby sondy ułożyły się w widoczne warstwy.** Zalicza odchylenie kierunku patrzenia od płaszczyzn najwyżej ${fmtInt(MAX_DEV)}°.`,
  demo: {
    params: angleParams,
    init: (env) => ({ az: Number(env.params.az), el: Number(env.params.el) }),
    view: (s: CamState): SceneSpec => ({ camera: orthoCam(s.az, s.el), actors: [...cubeActors('kostka'), dotsActor('sondy', randuTriples()), axisTitles('kostka', s.az, s.el)], caption: 'Kamera bez perspektywy, sterowana suwakami.' }),
    readouts: (s: CamState) => [{ label: 'odchylenie od płaszczyzn', text: `${fmtFixed(deviationDeg(s.az, s.el, H), 1)}°` }],
  },
  check: (state) => {
    const s = state as CamState;
    const d = shownDev(s.az, s.el, H);
    return { ok: d <= MAX_DEV, status: `odchylenie od płaszczyzn: ${fmtFixed(d, 1)}°${d <= MAX_DEV ? ' — warstwy widać' : ''}` };
  },
  hints: [
    'Płaszczyzny widać na kant, gdy patrzysz wzdłuż nich. Zacznij od widoku poziomego (elewacja 0°) i obracaj azymut.',
    'Szukaj azymutu między 30° a 40°.',
    `Azymut ${deg(EDGE_AZ_GRID)} (albo ${deg(EDGE_AZ_GRID + 180)}), elewacja 0°. Kierunek ${fmtVec(DIR)} leży w płaszczyznach, bo 9 × ${fmtInt(DIR[0])} − 6 × ${fmtInt(DIR[2])} = ${fmtInt(9 * DIR[0] - 6 * DIR[2])}.`,
  ],
  explanation: `Dokładny kierunek to azymut ${deg(EDGE_AZ)} przy elewacji 0° (i przeciwny, ${deg(EDGE_AZ + 180)}). Warstwy widać tylko wtedy, gdy patrzysz niemal dokładnie wzdłuż płaszczyzn; z większości kierunków chmura wygląda równo, dlatego na zwykłych wykresach łatwo tę wadę przegapić.`,
  samples: { correct: { az: EDGE_AZ_GRID, el: 0 }, wrong: { az: DEFAULT_VIEW.az, el: DEFAULT_VIEW.el } },
};

// ───────────────────────────── 2. manipulacja: A / B / C ─────────────────────────────

interface AbcState { gen: string; az: number; el: number; verdict: string; xs: number[]; m: number }
const abcStates = (gen: string, env: Env): { xs: number[]; m: number } => {
  if (gen === 'A') return { xs: pcgWords(env, N_TRIPLES + 2), m: TWO32 };
  if (gen === 'B') return { xs: lcgStates(B_GEN.multiplier, M, N_TRIPLES + 2), m: M };
  return { xs: lcgStates(MINSTD.multiplier, MINSTD.modulus, N_TRIPLES + 2), m: MINSTD.modulus };
};
const abcCache = new WeakMap<readonly number[], Vec3[]>();
const abcTriples = (xs: readonly number[], m: number): Vec3[] => {
  let t = abcCache.get(xs);
  if (!t) {
    t = unitTriples(xs, m);
    abcCache.set(xs, t);
  }
  return t;
};
const ABC = [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' }];
const z2: ManipulationTask = {
  kind: 'manipulacja', id: '4.5-z2', title: 'Który generator jest wadliwy',
  prompt: `Trzy generatory A, B i C dały po ${fmtInt(N_TRIPLES)} trójek. Jeden z nich ma płaszczyzny tak rzadkie jak RANDU. **Wybierz go i ustaw kamerę tak, żeby było widać jego wadę.** Zalicza: werdykt wskazuje wadliwy generator, oglądasz właśnie jego, a kierunek patrzenia odchyla się od jego płaszczyzn najwyżej ${fmtInt(MAX_DEV)}°.`,
  demo: {
    params: [
      { id: 'gen', label: 'Generator do obejrzenia', kind: 'choice', default: 'A', options: ABC },
      ...angleParams,
      { id: 'werdykt', label: 'Mój werdykt: wadliwy jest', kind: 'choice', default: '-', options: [{ value: '-', label: 'jeszcze nie wiem' }, ...ABC] },
    ],
    init: (env) => {
      const gen = String(env.params.gen);
      return { gen, az: Number(env.params.az), el: Number(env.params.el), verdict: String(env.params.werdykt), ...abcStates(gen, env) };
    },
    view: (s: AbcState): SceneSpec => ({
      camera: orthoCam(s.az, s.el),
      actors: [...cubeActors('kostka'), dotsActor('sondy', abcTriples(s.xs, s.m)), axisTitles('kostka', s.az, s.el)],
      caption: `Generator ${s.gen}: ${fmtInt(N_TRIPLES)} trójek kolejnych liczb.`,
    }),
  },
  check: (state) => {
    const s = state as AbcState;
    const visible = s.gen === 'B' && shownDev(s.az, s.el, B_LAT.h) <= MAX_DEV;
    const ok = visible && s.verdict === 'B';
    const head = `oglądasz ${s.gen}; azymut ${deg(s.az)}, elewacja ${deg(s.el)}; werdykt: ${s.verdict === '-' ? 'jeszcze nie ma' : s.verdict}`;
    return { ok, status: visible ? `${head} — warstwy widać${ok ? '' : ', ale werdykt wskazuje inny generator'}` : head };
  },
  hints: [
    'Płaszczyzny RANDU widać było w widoku poziomym. Szukaj też w widokach poziomych, ale pod innym azymutem.',
    'Dla generatora B spróbuj azymutów między 140° a 150°.',
    `Generator B, azymut ${deg(B_EDGE_AZ_GRID)}, elewacja 0°. Kierunek ${fmtVec(B_DIR)} leży w płaszczyznach B, bo 9 × ${fmtInt(B_DIR[0])} + 6 × (${fmtInt(B_DIR[2])}) = ${fmtInt(9 * B_DIR[0] + 6 * B_DIR[2])}.`,
  ],
  explanation: `B to LCG ${fmtInt(B_GEN.multiplier)} × stan modulo ${fmtInt(M)} (${fmtInt(B_GEN.multiplier)} = 2^16 − 3). U niego trzecia = (−6 × druga − 9 × pierwsza) modulo ${fmtInt(M)}, więc 9 × pierwsza + 6 × druga + trzecia jest całkowite — znowu ${fmtInt(B_LAT.planes)} płaszczyzn, tylko pochylonych inaczej (widok pod azymutem ${deg(B_EDGE_AZ)}). A to PCG32, generator kompendium; C to minstd (${fmtInt(MINSTD.multiplier)} × stan modulo ${fmtInt(MINSTD.modulus)}): płaszczyzny ma, ale setki i gęste, więc przy ${fmtInt(N_TRIPLES)} punktach ich nie widać.`,
  samples: { correct: { gen: 'B', az: B_EDGE_AZ_GRID, el: 0, werdykt: 'B' }, wrong: { gen: 'B', az: B_EDGE_AZ_GRID, el: 0, werdykt: 'A' } },
};

// ───────────────────────────── 3. liczbowe: następna liczba ─────────────────────────────

const SEQ = randuStates(9);
export const Z3 = { first: SEQ[6], second: SEQ[7] };
export const Z3_ANSWER = fromRelation(Z3.first, Z3.second);
const SIXB = 6 * Z3.second;
const NINEA = 9 * Z3.first;
const z3: NumericTask = {
  kind: 'liczbowe', id: '4.5-z3', title: 'Następna liczba bez mnożnika',
  prompt: `RANDU wydał kolejno ${fmtInt(Z3.first)} i ${fmtInt(Z3.second)}. **Nie używając mnożnika ${fmtInt(A)}, policz następną liczbę.** Zakres to ${fmtInt(M)}.`,
  answer: Z3_ANSWER, tolerance: 0, answerText: fmtInt(Z3_ANSWER),
  mistakes: [
    { value: Z3_ANSWER - 1, message: 'Pomyłka o jeden w odejmowaniu — przelicz ostatnie cyfry.' },
    { value: -Z3_ANSWER, message: 'Odjęto w odwrotnej kolejności: od 6 × druga odejmujemy 9 × pierwsza.' },
    { value: SIXB, message: 'To samo 6 × druga. Brakuje odjęcia 9 × pierwsza.' },
    { value: M + 5e11, tolerance: 5e11, message: `Stan RANDU jest zawsze mniejszy od ${fmtInt(M)}. Sprawdź znak (9 × pierwsza odejmujemy) i zawinięcie na zegarze.` },
  ],
  hints: [
    `Użyj zależności z kroku ${stepNo('dlaczego')}: trzecia = (6 × druga − 9 × pierwsza) modulo zakres.`,
    `6 × ${fmtInt(Z3.second)} = ${fmtInt(SIXB)}, a 9 × ${fmtInt(Z3.first)} = ${fmtInt(NINEA)}.`,
    `6 × ${fmtInt(Z3.second)} = ${fmtInt(SIXB)}, 9 × ${fmtInt(Z3.first)} = ${fmtInt(NINEA)}. Różnica: ${fmtInt(SIXB)} − ${fmtInt(NINEA)} = ${fmtInt(SIXB - NINEA)}. To mniej niż ${fmtInt(M)}, więc modulo niczego nie zmienia: wynik to ${fmtInt(Z3_ANSWER)}.`,
  ],
  solution: [
    `trzecia = (6 × druga − 9 × pierwsza) modulo ${fmtInt(M)}`,
    `6 × ${fmtInt(Z3.second)} = ${fmtInt(SIXB)}; 9 × ${fmtInt(Z3.first)} = ${fmtInt(NINEA)}`,
    `${fmtInt(SIXB)} − ${fmtInt(NINEA)} = ${fmtInt(SIXB - NINEA)}`,
    `${fmtInt(SIXB - NINEA)} leży między 0 a ${fmtInt(M)}, więc to już wynik: ${fmtInt(Z3_ANSWER)}.`,
  ],
  explanation: `Mnożnik ${fmtInt(A)} zastosowany dwa razy daje na zegarze to samo co „6 razy druga minus 9 razy pierwsza”. Pełny przepis daje tę samą liczbę: ${fmtInt(A)} × ${fmtInt(Z3.second)} modulo ${fmtInt(M)} = ${fmtInt(SEQ[8])}.`,
  samples: { correct: fmtInt(Z3_ANSWER), wrong: String(SIXB) },
};

// ───────────────────────────── 4. wybór: dlaczego 15 ─────────────────────────────

const LO = H.reduce((s, v) => s + Math.min(v, 0), 0);
const HI = H.reduce((s, v) => s + Math.max(v, 0), 0);
const z4: ChoiceTask = {
  kind: 'wybor', id: '4.5-z4', title: `Dlaczego akurat ${fmtInt(PLANES)} płaszczyzn`,
  prompt: `Trójki RANDU leżą na ${fmtInt(PLANES)} płaszczyznach. **Dlaczego akurat tylu?**`,
  options: [
    { id: 'calkowite', correct: true, text: `9 × pierwsza − 6 × druga + trzecia jest zawsze liczbą całkowitą, a dla liczb od 0 do 1 może leżeć tylko ściśle między ${fmtInt(LO)} a ${fmtInt(HI)} — mieści się tam ${fmtInt(PLANES)} liczb całkowitych.`,
      why: `Tak. Każda z liczb od ${fmtInt(LO + 1)} do ${fmtInt(HI - 1)} wyznacza jedną płaszczyznę; innych wartości wyrażenie przyjąć nie może.` },
    { id: 'dzielnik', correct: false, text: `Bo ${fmtInt(M)} dzieli się przez ${fmtInt(PLANES)}.`,
      why: `Kusi skojarzenie z zegarem. Ale ${fmtInt(M)} to potęga dwójki — nie dzieli się przez ${fmtInt(PLANES)} (zostaje reszta ${fmtInt(M % PLANES)}).` },
    { id: 'okres', correct: false, text: 'Bo okres RANDU jest krótki.',
      why: `Kusi, bo okres RANDU rzeczywiście jest krótszy od zakresu: 2^${RANDU_PERIOD_EXP}. Ale z liczbą płaszczyzn nie ma to związku — płaszczyzny wynikają z mnożnika, a 2^${RANDU_PERIOD_EXP} to i tak ponad pół miliarda liczb.` },
    { id: 'ziarno', correct: false, text: 'To przypadek tego ziarna.',
      why: 'Kusi, bo oglądamy jeden przebieg. Ale zależność trzecia = 6 × druga − 9 × pierwsza (modulo zakres) wynika z samego mnożnika, więc zachodzi dla każdej trójki z każdego ziarna.' },
  ],
  hints: [`Pomyśl, jakie wartości może przyjąć wyrażenie z kroku ${stepNo('dlaczego')}.`, `Wyrażenie byłoby najmniejsze przy liczbach 0, 1, 0 (wtedy ${fmtInt(LO)}), a największe przy 1, 0, 1 (wtedy ${fmtInt(HI)}). Ale liczba z RANDU nigdy nie jest równa 1, więc same ${fmtInt(LO)} i ${fmtInt(HI)} nie wypadają.`, `Wyrażenie leży ściśle między ${fmtInt(LO)} a ${fmtInt(HI)} i jest całkowite: ${fmtInt(LO + 1)}, ${fmtInt(LO + 2)}, …, ${fmtInt(HI - 1)} — razem ${fmtInt(HI - LO - 1)} wartości.`],
  explanation: `Liczba płaszczyzn to liczba całkowitych wartości wyrażenia: ${fmtInt(HI)} − (${fmtInt(LO)}) − 1 = ${fmtInt(PLANES)}. Ogólnie: suma współczynników bez znaków minus 1 (9 + 6 + 1 − 1).`,
  samples: { correct: ['calkowite'], wrong: ['dzielnik'] },
};

// ───────────────────────────── 5. predykcja: odstęp płaszczyzn ─────────────────────────────

/** Typowa pomyłka: krawędź dzielona przez liczbę płaszczyzn. */
export const NAIVE_GAP = EDGE / PLANES;
const GAP_GRID = Math.round(SPACING_M / 0.05) * 0.05;
export function gapVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - NAIVE_GAP) <= 0.025 + 1e-9) return 'daleko';
  const d = Math.abs(g - GAP_GRID);
  if (d <= 0.05 + 1e-9) return 'trafione';
  return d <= 0.2 + 1e-9 ? 'blisko' : 'daleko';
}

const RULER_M = 2;
function rulerScene(): SceneSpec {
  const r = screenRight(EDGE_AZ);
  const y = HALF + 0.7;
  const at = (x: number): Vec3 => [r[0] * (x - RULER_M / 2), y, r[2] * (x - RULER_M / 2)];
  const ruler: ActorSpec = {
    kind: 'axis', id: 'miarka', from: at(0), to: at(RULER_M), tickDir: [0, 1, 0], title: 'miarka [m]',
    ticks: Array.from({ length: 2 * RULER_M + 1 }, (_, i) => i / 2).map((m) => ({ t: m / RULER_M, label: Number.isInteger(m) ? fmtInt(m) : undefined })),
  };
  return {
    camera: orthoCam(EDGE_AZ, 0, [0, 0.6, 0], 13, 14),
    actors: [...cubeActors('kostka'), dotsActor('sondy', randuTriples()), planesActor('plaszczyzny', H, ORIGIN), ruler],
    caption: `Widok wzdłuż płaszczyzn. Sześcian ma krawędź ${fmtInt(EDGE)} m; miarka ma ${fmtInt(RULER_M)} m.`,
  };
}

const z5: PredictTask = {
  kind: 'predykcja', id: '4.5-z5', title: 'Odstęp płaszczyzn',
  prompt: `Sześcian ma krawędź ${fmtInt(EDGE)} m. **Jaki jest odstęp między sąsiednimi płaszczyznami RANDU?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 2, step: 0.05, format: (v) => `${fmtNum(v, 2)} m` },
  demo: { params: [], init: () => ({}), view: () => rulerScene() },
  hints: [
    'Odstęp mierzymy prostopadle do płaszczyzn, nie wzdłuż krawędzi.',
    'Odstęp = krawędź / pierwiastek z sumy kwadratów współczynników 9, 6 i 1.',
    `${fmtInt(EDGE)} / √(9 × 9 + 6 × 6 + 1 × 1) = ${fmtInt(EDGE)} / √${fmtInt(H_SUMSQ)} ≈ ${fmtInt(EDGE)} / ${fmtFixed(H_LEN, 2)} ≈ ${fmtFixed(SPACING_M, 2)} m.`,
  ],
  explanation: `Odstęp to ${fmtInt(EDGE)} m / √${fmtInt(H_SUMSQ)} ≈ ${fmtFixed(SPACING_M, 2)} m. Na scenie widać go jako przerwę między pomarańczowymi kreskami.`,
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = gapVerdict(g);
    const naive = Math.abs(g - NAIVE_GAP) <= 0.025 + 1e-9;
    const comment = naive
      ? `To ${fmtInt(EDGE)} m / ${fmtInt(PLANES)} = ${fmtNum(NAIVE_GAP, 2)} m: tak byłoby dla płaszczyzn równoległych do ściany. Płaszczyzny RANDU są pochylone, przecinają sześcian ukośnie, a odstęp mierzymy prostopadle do nich.`
      : verdict === 'trafione' ? 'Dobrze. Pasy bez sond mają ponad pół metra.'
      : `Zmierz miarką odległość między sąsiednimi kreskami albo policz: krawędź / √${fmtInt(H_SUMSQ)}.`;
    return { truthText: `${fmtFixed(SPACING_M, 2)} m`, verdict, comment };
  },
  samples: { correct: GAP_GRID, wrong: NAIVE_GAP },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
