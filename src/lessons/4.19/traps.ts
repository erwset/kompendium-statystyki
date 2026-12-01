/**
 * Lekcja 4.19 — pułapki: „oblał jeden test, więc jest zły”, „przeszedł wszystkie, więc bezpieczny”,
 * „mało danych wystarczy”.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Env, SceneSpec, Trap, Vec3 } from '../../engine/types';
import {
  ALPHA, BIAS, BINS, CELLS_AXIS, EXPECTED_FAILS, N_BIG, N_DEFAULT, N_MAX, N_MIN, RANDU_CHUNK, SERIAL_THRESHOLD, STREAM_TRAP, TESTS, THRESHOLD,
  biasMeanStat, chiStat, detectChance, drawByteCounts, hundredPcgStats, hundredRanduStats,
} from './model';
import { FLAT, fmtStat, pct1 } from './scene';

// ───────────── 1: oblał jeden test ─────────────
interface HundredState { kto: string; ratios: number[] }
const CAP = 3;
const exceeded = (s: HundredState): number => s.ratios.filter((r) => r > 1).length;

function hundredView(s: HundredState): SceneSpec {
  const x0 = -8.2, dx = 0.18, base = -4.6, k = 3, y = (r: number): number => base + Math.min(r, CAP) * k;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'sto-y', from: [x0 - 0.5, base, 0], to: [x0 - 0.5, base + CAP * k, 0], ticks: [0, 1, 2, 3].map((v) => ({ t: v / CAP, label: String(v) })), tickDir: [-1, 0, 0], title: 'względem progu' },
    { kind: 'axis', id: 'sto-x', from: [x0 - dx / 2, base, 0], to: [x0 + (TESTS - 0.5) * dx, base, 0], ticks: [1, 50, 100].map((v) => ({ t: (v - 0.5) / TESTS, label: String(v) })), title: 'powtórzenie' },
    { kind: 'blocks', id: 'sto-kreski', shape: 'box', items: s.ratios.map((r, i) => { const h = Math.max(0.001, y(r) - base); return { key: `k${i}`, pos: [x0 + i * dx, base + h / 2, 0], size: [dx * 0.7, h, 0.1], color: r > 1 ? 'orange' : 'blue', opacity: 0.85, info: `powtórzenie ${i + 1}: statystyka / próg = ${fmtFixed(r, 2)}` }; }) },
    { kind: 'lines', id: 'sto-prog', series: [{ key: 'p', points: [[x0 - dx / 2, y(1), 0.2], [x0 + (TESTS - 0.5) * dx, y(1), 0.2]], color: 'accent', width: 3 }] },
    { kind: 'labels', id: 'sto-podpisy', items: [
      { key: 'p', pos: [x0 + (TESTS - 0.5) * dx, y(1) + 0.4, 0.2], text: 'próg', color: 'accent', anchor: 'right' },
      { key: 'n', pos: [x0 + (TESTS - 0.5) * dx, base + CAP * k + 0.6, 0.2], text: `ponad próg: ${fmtInt(exceeded(s))} na ${fmtInt(TESTS)}`, style: 'value', color: 'orange', anchor: 'right' },
    ] },
  ];
  return { camera: FLAT, actors, caption: s.kto === 'pcg' ? `PCG32: ${fmtInt(TESTS)} razy chi-kwadrat równomierności, za każdym razem nowe liczby.` : `RANDU: ${fmtInt(TESTS)} razy test trójek (${CELLS_AXIS} × ${CELLS_AXIS} × ${CELLS_AXIS} kratek, kawałki po ${fmtInt(RANDU_CHUNK)} liczb). Kreski powyżej 3 ucięte.` };
}
const hundredDemo: Demo<HundredState> = {
  params: [{ id: 'kto', label: 'generator i test', kind: 'choice', default: 'pcg', options: [{ value: 'pcg', label: 'PCG32 · chi-kwadrat' }, { value: 'randu', label: 'RANDU · trójki' }] }],
  init: (env: Env) => {
    const kto = String(env.params.kto);
    const ratios = kto === 'pcg' ? hundredPcgStats(env, STREAM_TRAP).map((v) => v / THRESHOLD) : hundredRanduStats().map((v) => v / SERIAL_THRESHOLD);
    return { kto, ratios };
  },
  view: hundredView,
  readouts: (s) => [{ label: 'przekroczenia progu', text: `${fmtInt(exceeded(s))} na ${fmtInt(TESTS)}`, value: exceeded(s), strong: true }, { label: 'u doskonałego średnio', text: `${fmtNum(EXPECTED_FAILS)} na ${fmtInt(TESTS)}`, value: EXPECTED_FAILS }],
  intro: `Każda kreska to jeden test na nowych danych. Przy PCG32 ponad próg wychodzi kilka kresek, rozsianych bez wzoru; zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inną setkę. Potem przełącz na RANDU i test trójek.`,
};

// ───────────── 2: przeszedł wszystkie ─────────────
const predictDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => ({
    camera: FLAT, actors: [],
    overlays: [{
      kind: 'table', id: 'przewidywalnosc', placement: 'full', title: 'Losowy wygląd to nie bezpieczeństwo',
      columns: ['przechodzi BigCrush', 'da się przewidzieć z wyników'],
      rows: [
        { header: 'Mersenne Twister', cells: [{ text: 'prawie (2 porażki z 106)' }, { text: 'tak: stan z 624 kolejnych wyników (lekcja 4.10)', strong: true }] },
        { header: 'PCG32', cells: [{ text: 'tak' }, { text: 'tak: stan da się odtworzyć z kilku wyników', strong: true }] },
        { header: 'generator kryptograficzny', cells: [{ text: 'tak' }, { text: 'nie (lekcja 4.20)' }] },
      ],
    }],
    caption: 'Bateria pyta, czy liczby wyglądają losowo. Nie pyta, czy ktoś, kto widział część wyników, zgadnie następne.',
  }),
};

// ───────────── 3: mało danych ─────────────
export const TRAP_N = [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000];
interface DetectState { n: number; stat: number }
const LX0 = -8, LX1 = 9, LB = -4.4, LH = 8.6;
const lx = (n: number): number => LX0 + ((Math.log10(n) - 3) / 3) * (LX1 - LX0), ly = (p: number): number => LB + p * LH;
let curveCache: Vec3[] | null = null;
function curvePoints(): Vec3[] {
  if (!curveCache) curveCache = Array.from({ length: 31 }, (_, i) => { const n = 10 ** (3 + i / 10); return [lx(n), ly(detectChance(n)), 0] as Vec3; });
  return curveCache;
}
function detectView(s: DetectState): SceneSpec {
  const p = detectChance(s.n);
  return {
    camera: FLAT,
    actors: [
      { kind: 'axis', id: 'wyk-y', from: [LX0, LB, 0], to: [LX0, LB + LH, 0], ticks: [0, 0.25, 0.5, 0.75, 1].map((v) => ({ t: v, label: fmtPct(v) })), tickDir: [-1, 0, 0], title: 'szansa wykrycia' },
      { kind: 'axis', id: 'wyk-x', from: [LX0, LB, 0], to: [LX1, LB, 0], ticks: [1000, 10_000, 100_000, 1_000_000].map((v, i) => ({ t: i / 3, label: fmtInt(v) })), title: 'liczba losowań (skala logarytmiczna)' },
      { kind: 'lines', id: 'wyk-krzywa', series: [
        { key: 'moc', points: curvePoints(), color: 'blue', width: 3 },
        { key: 'falszywe', points: [[LX0, ly(ALPHA), 0.1], [LX1, ly(ALPHA), 0.1]], color: 'accent', width: 2, dashed: true },
      ] },
      { kind: 'blocks', id: 'wyk-punkt', shape: 'sphere', items: [{ key: 'n', pos: [lx(s.n), ly(p), 0.3], size: [0.4, 0.4, 0.4], color: s.stat > THRESHOLD ? 'orange' : 'blue' }] },
      { kind: 'labels', id: 'wyk-podpisy', items: [
        { key: 'n', pos: [lx(s.n) + (s.n > 100_000 ? -0.4 : 0.4), ly(p) + (p > 0.5 ? -0.6 : 0.6), 0.3], text: `${fmtInt(s.n)}: ${pct1(p)}`, style: 'value', anchor: s.n > 100_000 ? 'right' : 'left' },
        { key: 'f', pos: [LX1, ly(ALPHA) + 0.4, 0.1], text: `doskonały generator: ${fmtPct(ALPHA)}`, color: 'accent', anchor: 'right' },
      ] },
    ],
    caption: `Krzywa: jak często chi-kwadrat równomierności (próg ${fmtStat(THRESHOLD)}) wykrywa wadę „bajt → ${BINS} punktów”. Przerywana linia: tak często próg przekracza generator bez wady.`,
  };
}
const detectDemo: Demo<DetectState> = {
  params: [{ id: 'losowania', label: 'liczba losowań', kind: 'slider', default: N_DEFAULT, min: N_MIN, max: N_MAX, scale: 'log', values: TRAP_N, format: (v) => fmtInt(v) }],
  init: (env) => { const n = Number(env.params.losowania); return { n, stat: chiStat(drawByteCounts(env.rng(STREAM_TRAP + 1), n)) }; },
  view: detectView,
  readouts: (s) => [
    { label: 'szansa wykrycia', text: pct1(detectChance(s.n)), value: detectChance(s.n), strong: true },
    { label: 'średnia statystyka', text: fmtNum(biasMeanStat(s.n), 1), value: biasMeanStat(s.n) },
    { label: 'w tym losowaniu', text: `${fmtStat(s.stat)}: ${s.stat > THRESHOLD ? 'wykryto' : 'nie wykryto'}`, value: s.stat },
  ],
  intro: `Przesuwaj liczbę losowań. Przy ${fmtInt(N_DEFAULT)} wada wychodzi w ok. ${fmtPct(detectChance(N_DEFAULT))} przebiegów, przy ${fmtInt(N_BIG)} w ${pct1(detectChance(N_BIG))}. Zmieniaj ziarno, żeby zobaczyć, jak często „w tym losowaniu” wychodzi „nie wykryto”.`,
};

export const traps: Trap[] = [
  {
    id: 'jeden-test', title: 'Oblał jeden test, więc jest zły',
    claim: '„PCG32 przekroczył próg w teście odstępów, wyrzucamy go.”',
    body: `Próg ${fmtPct(ALPHA)} jest ustawiony tak, że doskonały generator przekracza go w ${fmtPct(ALPHA)} przebiegów. Na ${fmtInt(TESTS)} testów to średnio ${fmtNum(EXPECTED_FAILS)} przekroczeń, rozsianych bez wzoru. Pojedyncze przekroczenie bez powtórzenia nic nie znaczy. Wadę zdradza wynik skrajny (u doskonałego generatora skrajnie rzadki) albo przekroczenie, które wraca przy każdych nowych danych, jak RANDU w teście trójek.`,
    watch: 'Porównaj liczbę pomarańczowych kresek przy PCG32 (kilka, w różnych miejscach) i przy RANDU (wszystkie).',
    demo: hundredDemo,
    fix: { lessonId: '7.8', text: 'Wiele porównań naraz' },
  },
  {
    id: 'bezpieczny', title: 'Przeszedł wszystkie testy, więc jest bezpieczny',
    claim: '„Mersenne Twister przechodzi prawie cały BigCrush, użyję go do tokenów sesji.”',
    body: 'Testy sprawdzają, czy liczby wyglądają losowo, a nie czy da się je przewidzieć. Mersenne Twister odtwarza się z 624 kolejnych wyników (lekcja 4.10), a potem zna się wszystkie następne. PCG32 też nie jest kryptograficzny: z kilku wyników da się odtworzyć jego stan. Do tokenów, haseł i losowań z nagrodą potrzebny jest generator kryptograficzny.',
    watch: 'Przeczytaj obie kolumny: „przechodzi BigCrush” nie mówi nic o drugiej.',
    demo: predictDemo,
    fix: { lessonId: '4.20', text: 'Który generator do czego' },
  },
  {
    id: 'malo-danych', title: 'Mało danych wystarczy',
    claim: `„${fmtInt(N_DEFAULT)} liczb w chi-kwadrat, przeszedł, obciążenia nie ma.”`,
    body: `Obciążenie modulo „bajt → ${BINS} punktów” (część punktów wypada o ${fmtPct(BIAS.maxRatio - 1)} częściej) przy ${fmtInt(N_DEFAULT)} losowaniach wychodzi tylko w ok. ${fmtPct(detectChance(N_DEFAULT))} przebiegów. Brak wykrycia to nie dowód braku wady: test mógł mieć za mało danych, żeby ją zobaczyć. Przy ${fmtInt(N_BIG)} losowaniach ta sama wada wychodzi w ${pct1(detectChance(N_BIG))}. Zanim uznasz „wady nie ma”, sprawdź, czy przy tej ilości danych test w ogóle miał szansę ją wykryć.`,
    watch: `Przesuń liczbę losowań od ${fmtInt(N_MIN)} do ${fmtInt(N_MAX)} i patrz na krzywą szansy wykrycia.`,
    demo: detectDemo,
    fix: { lessonId: '7.3', text: 'Moc testu' },
  },
];

