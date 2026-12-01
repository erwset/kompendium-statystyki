/**
 * Lekcja 8.F2 — pułapki: (1) „tau mniejsze niż rho = słabszy dowód”, (2) „Spearman nic nie znalazł = brak wpływu” (garb w Tunelu).
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Readout, Trap } from '../../engine/types';
import { kendallTest, pearsonTest, spearmanTest, type TestResult } from '../../stats/htest';
import { relatedPairTruth } from '../../world';
import { PAIR, STREAM_TRAP, TRAP_N, TRAP_R, TUNNEL_X, TUNNEL_Y, kendallOf, lessonData, spearmanOf, trapPairs, type Data } from './model';
import { pairPlots, pSci, pText, type Box } from './scene';

const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const BOX_A: Box = { x0: -7.4, x1: -0.6, y0: -4.6, y1: 4.2 };
const BOX_B: Box = { x0: 2.4, x1: 9.2, y0: -4.6, y1: 2.2 };
const LABEL_POS: [number, number] = [-8.8, 6.1];

// ───────────────────────────── pułapka 1: tau mniejsze niż rho ─────────────────────────────

const TRUTH = relatedPairTruth({ shape: 'linear', strength: TRAP_R, ...PAIR });
const LESSON = lessonData();
const L_SPEAR = spearmanOf(LESSON);
const L_KEND = kendallOf(LESSON);

interface ScaleState {
  lesson: boolean;
  data: Data;
  spear: TestResult;
  kend: TestResult;
}

const scaleDemo: Demo<ScaleState> = {
  params: [{ id: 'lekcja', label: 'pokaż dane z kroków (12 sesji Holu)', kind: 'toggle', default: false }],
  init: (env) => {
    const lesson = env.params.lekcja === true;
    const data = lesson ? LESSON : trapPairs(env.rng(STREAM_TRAP));
    return { lesson, data, spear: lesson ? L_SPEAR : spearmanTest(data.x, data.y), kend: lesson ? L_KEND : kendallTest(data.x, data.y) };
  },
  view: (s) => ({
    camera: CAM,
    actors: pairPlots({
      id: 'p1', x: s.data.x, y: s.data.y, boxA: BOX_A, boxB: BOX_B, xTitle: 'gracze w strefie', yTitle: 'czas klatki (ms)', pairs: s.lesson,
      label: `${fmtInt(s.data.x.length)} sesji: rho = ${fmtFixed(s.spear.statistic, 3)}, tau = ${fmtFixed(s.kend.statistic, 3)}`, labelPos: LABEL_POS,
    }),
    caption: s.lesson ? 'Dane z kroków: tau mniejsze niż rho, a p Kendalla mniejsze.' : `Nowe losowanie: ${fmtInt(TRAP_N)} sesji, prawdziwa korelacja ${fmtFixed(TRAP_R, 1)}.`,
  }),
  readouts: (s): Readout[] => [
    { label: 'rho Spearmana', text: fmtFixed(s.spear.statistic, 3), value: s.spear.statistic, strong: true },
    { label: 'p (Spearman)', text: pSci(s.spear.pValue) },
    { label: 'tau Kendalla', text: fmtFixed(s.kend.statistic, 3), value: s.kend.statistic, strong: true },
    { label: 'p (Kendall)', text: pSci(s.kend.pValue) },
    { label: 'tau / rho', text: fmtFixed(s.kend.statistic / s.spear.statistic, 2), value: s.kend.statistic / s.spear.statistic },
  ],
};

// ───────────────────────────── pułapka 2: garb w Tunelu ─────────────────────────────

const T_PEAR = pearsonTest(TUNNEL_X, TUNNEL_Y);
const T_SPEAR = spearmanTest(TUNNEL_X, TUNNEL_Y);
const T_KEND = kendallTest(TUNNEL_X, TUNNEL_Y);

const tunnelDemo: Demo<{ ranks: boolean }> = {
  params: [{ id: 'rangi', label: 'pokaż rangi', kind: 'toggle', default: false }],
  init: (env) => ({ ranks: env.params.rangi === true }),
  view: (s) => ({
    camera: CAM,
    actors: pairPlots({
      id: 'p2', x: TUNNEL_X, y: TUNNEL_Y, boxA: BOX_A, boxB: BOX_B, xTitle: 'pozycja w Tunelu (m)', rankXTitle: 'ranga pozycji', yTitle: 'czas klatki (ms)', pairs: false, ranks: s.ranks,
      label: `${fmtInt(TUNNEL_X.length)} sesji: rho = ${fmtFixed(T_SPEAR.statistic, 3)}, p = ${fmtFixed(T_SPEAR.pValue, 2)}`, labelPos: LABEL_POS,
    }),
    caption: s.ranks ? 'W rangach garb zostaje garbem: połowa idzie w górę, połowa w dół — korelacja rang bliska zera.' : 'Czas klatki rośnie do środka Tunelu i spada przy wyjściu.',
  }),
  readouts: () => [
    { label: 'rho Spearmana', text: fmtFixed(T_SPEAR.statistic, 3), value: T_SPEAR.statistic, strong: true },
    { label: 'p (Spearman)', text: fmtFixed(T_SPEAR.pValue, 2), value: T_SPEAR.pValue },
    { label: 'tau Kendalla', text: fmtFixed(T_KEND.statistic, 3), value: T_KEND.statistic },
    { label: 'r Pearsona', text: fmtFixed(T_PEAR.statistic, 3), value: T_PEAR.statistic },
  ],
};

export const traps: Trap[] = [
  {
    id: 'tau-slabszy',
    title: 'Mniejsze tau, więc słabszy dowód',
    claim: `„tau = ${fmtFixed(TRUTH.kendall, 2)}, a rho = ${fmtFixed(TRUTH.spearman, 2)} — Kendall słabiej potwierdza związek.”`,
    body: `Myśl: mniejsza liczba = słabszy dowód. Ale tau i rho mierzą w innych skalach: tau to nadwyżka par zgodnych nad niezgodnymi (na liczbę par), rho — korelacja rang. Przy tym samym związku tau wychodzi zwykle ok. dwóch trzecich rho: przy prawdziwej korelacji ${fmtFixed(TRAP_R, 1)} (dzwon) prawdziwe rho to ${fmtFixed(TRUTH.spearman, 3)}, a tau ${fmtFixed(TRUTH.kendall, 3)}. Wartości p obu testów wychodzą przy tym podobne. W danych z kroków też: tau ${fmtFixed(L_KEND.statistic, 3)} < rho ${fmtFixed(L_SPEAR.statistic, 3)}, a p Kendalla mniejsze (${pText(L_KEND.pValue)} wobec ${pText(L_SPEAR.pValue)}). Wielkości efektu porównuj w tej samej skali.`,
    watch: `Porównaj rho, tau i oba p w losowaniu ${fmtInt(TRAP_N)} sesji, potem włącz „pokaż dane z kroków”.`,
    demo: scaleDemo,
    fix: { lessonId: '1.11', text: 'korelacja rang Spearmana i Kendalla' },
  },
  {
    id: 'rangi-wszystko',
    title: 'Spearman nic nie znalazł, więc związku nie ma',
    claim: '„Spearman nic nie znalazł, więc pozycja w Tunelu nie wpływa na klatkę.”',
    body: `Myśl: testy rangowe widzą każdą zależność. Ale pytają tylko o „stale rośnie albo stale maleje”. ${fmtInt(TUNNEL_X.length)} sesji QA wzdłuż Tunelu (te same co w 8.F3): najwolniej w środku, szybciej przy wejściu i wyjściu. rho = ${fmtFixed(T_SPEAR.statistic, 3)}, p = ${fmtFixed(T_SPEAR.pValue, 2)}; tau = ${fmtFixed(T_KEND.statistic, 3)}. Wzrost w pierwszej połowie i spadek w drugiej znoszą się w rangach. Do garbu potrzebna jest miara dobrana do pytania, np. różnice średnich po odcinkach Tunelu.`,
    watch: 'Spójrz na kształt chmury, potem włącz „pokaż rangi”.',
    demo: tunnelDemo,
    fix: { lessonId: '8.F3', text: 'test permutacyjny zależności z miarą dobraną do pytania' },
  },
];
