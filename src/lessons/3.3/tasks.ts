/**
 * Lekcja 3.3 — cztery zadania ze specyfikacji:
 *   1 liczbowe (pierwsze przycięcie dopiero przy czwartym wejściu do Tunelu),
 *   2 manipulacja „dopasuj p do histogramu prób teleportu” (zadanie stałe części 3),
 *   3 dobierz metodę: zero-jedynkowy / dwumianowy / geometryczny / ujemny dwumianowy (zadanie stałe),
 *   4 predykcja na scenie: zakres od 10. do 90. percentyla czekania na 3 błędy (1000 testerów).
 * Klucze liczone z tych samych funkcji co lekcja (model.ts → src/stats/dist.ts).
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { CameraSpec, Demo, Env, LabelItem, LiveFormula, PlaneSpec, SceneSpec, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { DEFAULT_SEED, K0, P0, Q10, Q90, STREAM_TASK_RANGE, Z1_ANSWER, Z1_ENTRY, Z1_P, Z2, Z4, cdfTrials, drawTeleports, drawTesters, evenBins, meanOf, onGrid, quantileTrials, round, sdOf, totalsOf, z2Fits } from './model';
import { type Box, bledow, bledowGen, densityPeak, histActors, meanFormula, one, pText, prob4, sesji, term, testerow } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 };
const BOX: Box = { x0: -9.6, x1: 8.4, y0: -5.6, h: 9.6, gap: 1.3 };
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const prob = (x: number): string => `${fmtNum(x, 2)} ${plural(round(x, 2), 'próba', 'próby', 'prób', 'próby')}`;
const sesjiGen = (n: number): string => `${fmtInt(n)} sesji`;

function scene(actors: SceneSpec['actors'], labels: LabelItem[], axisTitle: string, caption: string, extra: SceneSpec['actors'] = []): SceneSpec {
  return {
    camera: CAM,
    actors: [...extra, ...actors.map((a) => (a.kind === 'axis' && a.id === 'os-x' ? { ...a, title: axisTitle } : a)), { kind: 'labels', id: 'podpisy', items: labels }],
    caption,
  };
}

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_Q = 1 - Z1_P;
const Z1_CLEAN = round(Z1_Q ** (Z1_ENTRY - 1), 4);
const Z1_GOOD = Z1_ENTRY - 1;

// ───────────────────────────── zadanie 2: dopasuj p ─────────────────────────────

export interface FitState {
  p: number;
  tries: Int32Array;
}

const Z2_BINS = evenBins(Z2.fine, 1);
export const Z2_ID = '3.3-z2';

/** Status zadania 2 przy danym p (eksport do testów). */
export function z2Check(s: FitState): { ok: boolean; status: string } {
  const m = mean(s.tries);
  const head = `Przy p = ${pText(s.p)} model przewiduje średnio 1 / ${pText(s.p)} = ${prob(1 / s.p)}`;
  if (z2Fits(s.p, m)) return { ok: true, status: `${head} — obrys pasuje do danych: p różni się od 1 / średnia z danych najwyżej o ${fmtNum(Z2.tol)}.` };
  return onGrid(s.p) > 1 / m
    ? { ok: false, status: `${head} — za mało: w danych czeka się średnio dłużej. Zmniejsz p.` }
    : { ok: false, status: `${head} — za dużo: w danych czeka się średnio krócej. Zwiększ p.` };
}

const fitDemo: Demo<FitState> = {
  params: [{ id: 'p', label: 'Parametr p modelu', kind: 'slider', default: 0.15, min: Z2.slider.min, max: Z2.slider.max, step: Z2.slider.step, format: (v) => pText(v) }],
  intro: `${fmtInt(Z2.users)} użytkowników: ile prób teleportu potrzebował każdy do pierwszej udanej (łącznie z udaną). Obrys to rozkład geometryczny z p z suwaka.`,
  init: (env) => ({ p: onGrid(Math.min(Z2.slider.max, Math.max(Z2.slider.min, num(env.params.p, 0.15)))), tries: drawTeleports(env) }),
  view(s) {
    const model = { n: Z2.users, k: 1, p: s.p };
    const h = histActors({ box: BOX, bins: Z2_BINS, values: s.tries, model, top: densityPeak(s.tries, Z2_BINS, model), markers: [{ key: 'srednia', value: 1 / s.p, text: `średnia modelu ${fmtNum(1 / s.p, 2)}`, row: 0, tag: 'model' }] });
    const labels: LabelItem[] = [
      ...h.labels,
      { key: 'tytul', pos: [-10.4, 7.7, 0], text: `${fmtInt(Z2.users)} użytkowników: próby teleportu do pierwszej udanej`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'legenda', pos: [-10.4, 6.95, 0], text: `klocki: dane; obrys: model, p = ${pText(s.p)}`, style: 'muted', anchor: 'left', tags: ['model'] },
    ];
    return scene(h.actors, labels, 'liczba prób do pierwszej udanej', 'Klocki: dane. Obrys i kreska: model z suwaka p.');
  },
};

const Z2_DEFAULT_P = onGrid(1 / mean(drawTeleports(makeEnv(DEFAULT_SEED, {}))));

// ───────────────────────────── zadanie 4: zakres 80% ─────────────────────────────

export const Z4_ID = '3.3-z4';
const Z4_LO = quantileTrials(K0, P0, Q10);
const Z4_HI = quantileTrials(K0, P0, Q90);
const Z4_MEAN = meanOf(K0, P0);
const Z4_BINS = evenBins(Z4.axis, Z4.bin);

export interface RangeState {
  values: Int32Array;
}

const inRange = (v: ArrayLike<number>, lo: number, hi: number): number => {
  let c = 0;
  for (let i = 0; i < v.length; i++) if (v[i] >= lo && v[i] <= hi) c++;
  return c;
};

function answerRange(a: unknown): [number, number] | null {
  if (!Array.isArray(a) || a.length !== 2) return null;
  const x = Number(a[0]);
  const y = Number(a[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? [Math.min(x, y), Math.max(x, y)] : null;
}

const rangeDemo: Demo<RangeState> = {
  params: [],
  init: (env) => ({ values: totalsOf(drawTesters(env, Z4.testers, STREAM_TASK_RANGE), P0, K0) }),
  view(s, env) {
    const model = { n: Z4.testers, k: K0, p: P0 };
    const h = histActors({
      box: BOX,
      bins: Z4_BINS,
      values: s.values,
      model,
      top: densityPeak(s.values, Z4_BINS, model),
      markers: [
        { key: 'q10', value: Z4_LO, text: `${fmtInt(Q10 * 100)}. percentyl ${fmtInt(Z4_LO)}`, row: 0 },
        { key: 'q90', value: Z4_HI, text: `${fmtInt(Q90 * 100)}. percentyl ${fmtInt(Z4_HI)}`, row: 1 },
      ],
    });
    const extra: SceneSpec['actors'] = [];
    const r = answerRange(env.answers[Z4_ID]);
    const unit = (BOX.x1 - BOX.x0) / Z4.axis;
    const xs = (v: number): number => BOX.x0 + (Math.min(Z4.axis, Math.max(0, v)) - 0.5) * unit;
    const labels: LabelItem[] = [
      ...h.labels,
      { key: 'tytul', pos: [-10.4, 7.7, 0], text: `${testerow(Z4.testers)}: liczba sesji do zebrania ${bledowGen(K0)}`, style: 'title', anchor: 'left', keepLit: true },
      { key: 'legenda', pos: [-10.4, 6.95, 0], text: r ? 'kreski: prawda ze wzoru; jasny pas: Twój zakres' : 'kreski: prawda ze wzoru', style: 'muted', anchor: 'left' },
    ];
    if (r) {
      const plane: PlaneSpec = { kind: 'plane', id: 'zakres', center: [(xs(r[0]) + xs(r[1])) / 2, BOX.y0 + BOX.h / 2, -0.4], size: [Math.max(0.05, xs(r[1]) - xs(r[0])), BOX.h], normal: 'z', color: 'orangeSoft', opacity: 0.35, tags: ['zakres'] };
      extra.push(plane);
    }
    return scene(h.actors, labels, `liczba sesji do zebrania ${bledowGen(K0)}`, `Klocki: symulacja ${fmtCountCase(Z4.testers, 'testera', 'testerów')}. Obrys: wzór. Kreski: ${fmtInt(Q10 * 100)}. i ${fmtInt(Q90 * 100)}. percentyl.`, extra);
  },
  formulas(s): LiveFormula[] {
    const c = inRange(s.values, Z4_LO, Z4_HI);
    return [
      meanFormula(K0, P0),
      { result: term(`część testerów od ${fmtInt(Z4_LO)} do ${fmtInt(Z4_HI)} sesji w tym losowaniu`, c / Z4.testers, fmtFixed(c / Z4.testers, 3)), expr: [term('testerzy w zakresie', c, fmtInt(c)), '/', term('wszyscy testerzy', Z4.testers, fmtInt(Z4.testers))] },
    ];
  },
};

/** Ocena zadania 4 (eksport do testów). */
export function z4Verdict(lo: number, hi: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.max(Math.abs(lo - Z4_LO), Math.abs(hi - Z4_HI));
  return d <= Z4.hit ? 'trafione' : d <= Z4.near ? 'blisko' : 'daleko';
}

// ───────────────────────────── zadanie 3 ─────────────────────────────

const Z3_N = 50;
const Z3_K = 5;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.3-z1',
    title: 'Pierwsze przycięcie w Tunelu',
    prompt: `Przy każdym wejściu do Tunelu szansa przycięcia wynosi ${pText(Z1_P)}, niezależnie od innych wejść.\n\n**Jaka jest szansa, że pierwsze przycięcie trafi się dopiero przy wejściu numer ${fmtInt(Z1_ENTRY)}?** Podaj ułamek z czterema miejscami po przecinku.`,
    answer: Z1_ANSWER,
    tolerance: 0.002,
    answerText: prob4(Z1_ANSWER),
    mistakes: [
      { value: Z1_P, message: 'To szansa przycięcia przy jednym wejściu. Pytanie dotyczy całej historii: najpierw gładkie wejścia, dopiero potem przycięcie.' },
      { value: Z1_CLEAN, message: `To szansa, że ${fmtCount(Z1_GOOD, 'wejście będzie gładkie', 'wejścia będą gładkie', 'wejść będzie gładkich')}. Brakuje jeszcze samego przycięcia przy wejściu numer ${fmtInt(Z1_ENTRY)}.` },
      { value: Z1_P ** Z1_ENTRY, tolerance: 0.0015, message: `To szansa przycięcia przy każdym z ${fmtInt(Z1_ENTRY)} wejść. „Pierwsze przycięcie” znaczy, że wcześniejsze wejścia były gładkie.` },
    ],
    solution: [
      `Pierwsze przycięcie przy wejściu ${fmtInt(Z1_ENTRY)} = ${fmtCount(Z1_GOOD, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')}, potem przycięcie. Wejścia są niezależne, więc szanse się mnożą.`,
      `szansa gładkiego wejścia = 1 − ${pText(Z1_P)} = ${pText(Z1_Q)}`,
      `${Array(Z1_GOOD).fill(pText(Z1_Q)).join(' × ')} = ${fmtFixed(Z1_CLEAN, 3)}`,
      `${fmtFixed(Z1_CLEAN, 3)} × ${pText(Z1_P)} = ${prob4(Z1_ANSWER)}`,
    ],
    hints: [
      `Co musi się stać przy wejściach przed numerem ${fmtInt(Z1_ENTRY)}, a co przy wejściu ${fmtInt(Z1_ENTRY)}?`,
      `Najpierw ${fmtCount(Z1_GOOD, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')}, potem przycięcie. Szanse niezależnych wejść się mnożą (lekcja 2.4); szansa gładkiego wejścia = 1 − ${pText(Z1_P)}.`,
      `szansa gładkiego = 1 − ${pText(Z1_P)} = ${pText(Z1_Q)}. ${fmtCount(Z1_GOOD, 'gładkie wejście', 'gładkie wejścia', 'gładkich wejść')}: ${Array(Z1_GOOD).fill(pText(Z1_Q)).join(' × ')} = ${fmtFixed(Z1_CLEAN, 3)}. Potem przycięcie: ${fmtFixed(Z1_CLEAN, 3)} × ${pText(Z1_P)} = ${prob4(Z1_ANSWER)}.`,
    ],
    explanation: `To jeden słupek rozkładu geometrycznego: szansa, że pierwszy sukces w powtórzeniu n = (1 − p) do potęgi (n − 1) × p = ${[...Array(Z1_GOOD).fill(pText(Z1_Q)), pText(Z1_P)].join(' × ')} = ${prob4(Z1_ANSWER)}. Przy szansie ${pText(Z1_P)} najczęstsze jest przycięcie już przy pierwszym wejściu.`,
    samples: { correct: prob4(Z1_ANSWER), wrong: fmtFixed(Z1_CLEAN, 3) },
  },
  {
    kind: 'manipulacja',
    id: Z2_ID,
    title: 'Dopasuj p do prób teleportu',
    prompt: `Histogram pokazuje ${fmtInt(Z2.users)} użytkowników: ile prób teleportu potrzebował każdy do pierwszej udanej. Szansy udanej próby nie podajemy.\n\n**Ustaw p tak, żeby rozkład geometryczny pasował do danych:** p ma się różnić od 1 / średnia z danych najwyżej o ${fmtNum(Z2.tol)}.`,
    demo: fitDemo,
    hints: [
      'Najwyższy słupek, przy 1 próbie, ma wysokość liczba użytkowników × p — tylu udaje się za pierwszym razem. Ustaw obrys przy 1 na wysokości klocków.',
      'Średnia rozkładu geometrycznego = 1 / p, więc p = 1 / średnia. Oszacuj średnią liczbę prób z histogramu: gdzie leżałby punkt podparcia?',
      `Średnia z danych wychodzi ok. ${fmtNum(1 / Z2.p, 1)} próby, więc p ≈ 1 / ${fmtNum(1 / Z2.p, 1)} = ${pText(Z2.p)}. Dopracuj suwakiem — status mówi, w którą stronę.`,
    ],
    explanation: `[[dopasowanie rozkładu|Dopasowanie]] rozkładu geometrycznego to jedno działanie: p = 1 / średnia z danych. Dane powstały z p = ${pText(Z2.p)}, ale średnia z jednego losowania jest trochę inna niż ${fmtNum(1 / Z2.p, 1)} — model dopasowujemy do danych, nie do prawdy, której nie znamy.`,
    check: (state) => z2Check(state as FitState),
    samples: { correct: { p: Z2_DEFAULT_P }, wrong: { p: 0.15 } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.3-z3',
    title: 'Który rozkład',
    prompt: '**Do każdej wielkości z telemetrii dobierz rozkład.** Wszystkie opisy dotyczą tych samych sesji z tą samą szansą awarii.',
    options: [
      { id: 'zj', label: 'zero-jedynkowy' },
      { id: 'dwum', label: 'dwumianowy' },
      { id: 'geom', label: 'geometryczny' },
      { id: 'ujemny', label: 'ujemny dwumianowy' },
    ],
    scenarios: [
      { id: 'pierwsza', text: 'Liczba sesji użytkownika do pierwszej awarii (łącznie z sesją z awarią).', correct: 'geom', why: 'Ustalona jest liczba sukcesów — jedna awaria; losowa jest liczba sesji potrzebnych, żeby na nią trafić.' },
      { id: 'w-sesjach', text: `Liczba awarii w ${fmtInt(Z3_N)} sesjach.`, correct: 'dwum', why: `Ustalona jest liczba powtórzeń — ${sesji(Z3_N)}; losowa jest liczba awarii wśród nich (lekcja 3.2).` },
      { id: 'prog', text: `Liczba sesji, po której użytkownik zbierze ${fmtCount(Z3_K, 'awarię', 'awarie', 'awarii')} (próg zgłoszenia).`, correct: 'ujemny', why: `Ustalona jest liczba sukcesów — ${fmtCount(Z3_K, 'awaria', 'awarie', 'awarii')}; losowa jest liczba sesji. To suma ${fmtInt(Z3_K)} czekań na kolejną awarię.` },
      { id: 'czy', text: 'Czy sesja zakończyła się awarią.', correct: 'zj', why: 'Jedno powtórzenie, wynik tak albo nie (lekcja 3.1). Ani liczba sesji, ani liczba awarii nie jest tu zmienna.' },
    ],
    hints: [
      'Przy każdym opisie zapytaj: co jest ustalone z góry — liczba sesji czy liczba awarii?',
      'Ustalona liczba sesji, liczymy awarie → dwumianowy (a przy jednej sesji — zero-jedynkowy). Ustalona liczba awarii, liczymy sesje → geometryczny (jedna awaria) albo ujemny dwumianowy (kilka).',
      `Do pierwszej awarii: geometryczny. Awarie w ${fmtCountCase(Z3_N, 'sesji', 'sesjach')}: dwumianowy. Sesje do zebrania ${fmtCount(Z3_K, 'awarii', 'awarii', 'awarii')}: ujemny dwumianowy. Czy sesja miała awarię: zero-jedynkowy.`,
    ],
    explanation: 'Te cztery rozkłady opisują tę samą maszynę tak/nie. Różnią się tym, co ustalamy: liczbę powtórzeń (zero-jedynkowy, dwumianowy) albo liczbę sukcesów, na którą czekamy (geometryczny, ujemny dwumianowy).',
    samples: {
      correct: { pierwsza: 'geom', 'w-sesjach': 'dwum', prog: 'ujemny', czy: 'zj' },
      wrong: { pierwsza: 'geom', 'w-sesjach': 'ujemny', prog: 'dwum', czy: 'zj' },
    },
  },
  {
    kind: 'predykcja',
    id: Z4_ID,
    title: `Środkowe ${fmtPct(Q90 - Q10)} czekania na ${bledow(K0)}`,
    prompt: `Szansa błędu w sesji to ${fmtPct(P0)}, a tester czeka, aż zbierze ${bledow(K0)}. Symulacja puści ${testerow(Z4.testers)}.\n\n**Zaznacz zakres, w którym zmieści się ${fmtPct(Q90 - Q10)} testerów: od ${fmtInt(Q10 * 100)}. do ${fmtInt(Q90 * 100)}. percentyla liczby sesji.**`,
    input: { type: 'range', min: 0, max: Z4.axis, step: 1, format: (v) => sesji(v) },
    demo: rangeDemo,
    hints: [
      'Zacznij od średniej: k / p. Czy ten rozkład jest symetryczny wokół średniej, czy jeden ogon jest dłuższy?',
      `Średnia = ${fmtInt(K0)} / ${pText(P0)} = ${fmtNum(Z4_MEAN, 1)}, odchylenie ≈ ${one(sdOf(K0, P0))}. Ogon w prawo jest dłuższy, więc górny koniec leży dalej od średniej niż dolny.`,
      `Szukamy najmniejszej liczby sesji, przy której szansa zebrania ${bledowGen(K0)} osiąga próg. Dolny koniec: ${sesji(Z4_LO - 1)} — ${prob4(cdfTrials(K0, P0, Z4_LO - 1))}, ${sesji(Z4_LO)} — ${prob4(cdfTrials(K0, P0, Z4_LO))} ≥ ${fmtNum(Q10)}, więc ${fmtInt(Z4_LO)}. Górny: ${sesji(Z4_HI - 1)} — ${prob4(cdfTrials(K0, P0, Z4_HI - 1))}, ${sesji(Z4_HI)} — ${prob4(cdfTrials(K0, P0, Z4_HI))} ≥ ${fmtNum(Q90)}, więc ${fmtInt(Z4_HI)}. Zakres: od ${fmtInt(Z4_LO)} do ${sesjiGen(Z4_HI)} — ${fmtInt(Z4_MEAN - Z4_LO)} w lewo od średniej i ${fmtInt(Z4_HI - Z4_MEAN)} w prawo.`,
    ],
    explanation: `Środkowe ${fmtPct(Q90 - Q10)} leży od ${fmtInt(Z4_LO)} do ${sesjiGen(Z4_HI)}. Pas nie jest symetryczny wokół średniej ${fmtNum(Z4_MEAN, 1)}: ogon w prawo jest dłuższy, więc górny koniec odsuwa się dalej. Szanse zebrania ${bledowGen(K0)} w n sesjach liczy dystrybuanta rozkładu ujemnego dwumianowego (w Pythonie \`nbinom(${fmtInt(K0)}, p).cdf(n − ${fmtInt(K0)})\`).`,
    reveal(answer, state) {
      const s = state as RangeState;
      const r = answerRange(answer) ?? [Number(answer), Number(answer)];
      const [lo, hi] = r;
      const verdict = z4Verdict(lo, hi);
      const c = inRange(s.values, lo, hi);
      const share = ` W Twoim zakresie (od ${fmtInt(lo)} do ${sesjiGen(hi)}) w tym losowaniu mieści się ${testerow(c)} — ${fmtPct(c / Z4.testers)}.`;
      let note: string;
      if (verdict === 'trafione') note = 'Trafione: oba końce najwyżej ' + `${sesjiGen(Z4.hit)} od prawdy.`;
      else if (hi < Z4_HI - Z4.hit && Math.abs((lo + hi) / 2 - Z4_MEAN) <= 10) note = `Pas wokół średniej ${fmtNum(Z4_MEAN, 1)} ucina długi ogon w prawo: górny koniec musi sięgać dalej niż dolny.`;
      else if (hi < Z4_HI - Z4.hit) note = 'Górny koniec jest za nisko — ogon w prawo ciągnie się dłużej, niż się wydaje.';
      else if (lo > Z4_LO + Z4.hit) note = 'Dolny koniec jest za wysoko: część testerów zbiera błędy szybko.';
      else note = `Zakres jest za szeroki: obejmuje więcej niż środkowe ${fmtPct(Q90 - Q10)} testerów.`;
      return { truthText: `od ${fmtInt(Z4_LO)} do ${sesjiGen(Z4_HI)} (${fmtInt(Q10 * 100)}. i ${fmtInt(Q90 * 100)}. percentyl ze wzoru)`, verdict, comment: note + share };
    },
    samples: { correct: [25, 100], wrong: [40, 80] },
  },
];

/** Do testów: dane zadania 4 i 2 przy dowolnym ziarnie. */
export const _forTests = { Z4_LO, Z4_HI, Z2_DEFAULT_P, rangeValues: (env: Env) => rangeDemo.init(env).values };
