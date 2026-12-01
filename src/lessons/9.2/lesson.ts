/**
 * Lekcja 9.2 „R² = 0,93 — czyli model jest dobry?” (Reszty i R²).
 *
 * Kroki 1–4: pięć sesji z 9.1 — reszty, całkowita suma kwadratów, suma kwadratów reszt, R².
 * Krok 5: odchylenie reszt; predykcja na 200 sesjach (losowanie strumieniem STREAM_PAIR).
 * Krok 6: wykres reszt 200 sesji. Krok 7: Arena (awatary) — wysokie R², łuk w resztach, przełącznik awatary².
 * Krok 8: odpowiedź — przewidywanie dla 80 awatarów poza danymi.
 */
import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { mean } from '../../stats/describe';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA_AVATARS, ARENA_BASE, ARENA_CURVE, DEFAULT_SEED_92, FAR_AVATARS, FIVE_X, FIVE_Y, HALF_GUESS, PAIR_N, PAIR_SD_Y, PAIR_TRUE_R2, PAIR_TRUE_RES_SD,
  arenaScaled, arenaTruth, errorDrop, fitModel, pairOf, predictAt, residualGuessVerdict, round, runCount, signString, type Data, type Fit,
} from './model';
import { baseLook, r2Text, sceneOf, sdText, sesji, shownR2, shownResSd, ssText, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** 200 sesji (obiekty w setkach) — losowane w kroku 5. */
  pair: Data | null;
}

// ───────────────────────────── dane i dopasowania stałe ─────────────────────────────

const FIVE: Data = { x: [...FIVE_X], y: [...FIVE_Y] };
export const FIVE_FIT = fitModel(FIVE);
const ARENA = arenaScaled();
export const ARENA_LINE = fitModel(ARENA);
export const ARENA_QUAD = fitModel(ARENA, true);
const FAR_LINE = predictAt(ARENA_LINE, FAR_AVATARS, false);
const FAR_TRUTH = arenaTruth(FAR_AVATARS);
/** Druga sesja z pięciu (przykład reszty). */
const EX = 1;

const pairCache = new WeakMap<Data, Fit>();
export function pairFit(d: Data): Fit {
  let f = pairCache.get(d);
  if (!f) pairCache.set(d, (f = fitModel(d)));
  return f;
}

const quadOn = (env: Env): boolean => env.params.awatary2 === true;

// ───────────────────────────── opis serii znaków ─────────────────────────────

/** „4 dodatnie, 12 ujemnych i 4 dodatnie” — kolejne serie znaków reszt (w kolejności x). */
export function runsText(signs: string): string {
  const runs: Array<{ c: string; n: number }> = [];
  for (const c of signs) {
    const last = runs[runs.length - 1];
    if (last && last.c === c) last.n++;
    else runs.push({ c, n: 1 });
  }
  return fmtList(runs.map((r) => (r.c === '+' ? fmtCount(r.n, 'dodatnia', 'dodatnie', 'dodatnich') : r.c === '−' ? fmtCount(r.n, 'ujemna', 'ujemne', 'ujemnych') : fmtCount(r.n, 'zerowa', 'zerowe', 'zerowych'))));
}

// ───────────────────────────── widoki ─────────────────────────────

function lookOf(s: State, env: Env): Look {
  const p = s.phase;
  if (p <= 4) {
    const l = baseLook('piec', FIVE, FIVE_FIT, '');
    if (p <= 1) return { ...l, segments: p === 1 ? 1 : 0, caption: p === 0 ? 'Pięć sesji z lekcji 9.1 i ich prosta regresji (pomarańczowa).' : 'Pomarańczowe odcinki to reszty: od prostej do kulki.' };
    return { ...l, meanLine: 1, tssSquares: 1, bar: 1, rssShrink: p >= 3 ? 1 : null, barOrange: p >= 3 ? FIVE_FIT.rss / FIVE_FIT.tss : 1, barR2: p >= 4,
      caption: p === 2 ? 'Kwadraty odstępów od średniej i pasek: tyle rozrzutu jest na starcie.' : p === 3 ? 'Wypełnione kwadraty to kwadraty reszt: tyle zostało po prostej.' : 'Niebieska część paska zniknęła dzięki prostej.' };
  }
  if (p <= 6) {
    const d = s.pair!, fit = pairFit(d), l = baseLook('para', d, fit, '');
    if (p === 5) return { ...l, meanLine: 1, band: 1, bar: 1, barOrange: round(fit.rss, 1) / round(fit.tss, 1), barR2: true, caption: `${sesji(d.x.length)}: przerywane linie leżą o jedno odchylenie reszt nad i pod prostą.` };
    return { ...l, resid: 1, drop: 1, caption: 'Dolny panel: wykres reszt. Każda kulka stoi na wysokości swojej reszty.' };
  }
  if (p === 7) {
    const q = quadOn(env);
    return { ...baseLook('arena', ARENA, q ? ARENA_QUAD : ARENA_LINE, ''), quad: q, prior: q ? ARENA_LINE : undefined, resid: 1, drop: 1,
      caption: q ? 'Krzywa z kolumną awatary²: reszty bez wzoru. Jasna linia to dawna prosta.' : `Arena: prosta przez ${sesji(ARENA.x.length)}. W dolnym panelu reszty układają się w łuk.` };
  }
  return { ...baseLook('daleko', ARENA, ARENA_LINE, `Prosta i prawda generatora przedłużone do ${fmtInt(FAR_AVATARS)} awatarów.`), resid: 1, drop: 1, far: { x: FAR_AVATARS, line: FAR_LINE, truth: FAR_TRUTH } };
}

const setup = (_env: Env): State => ({ phase: 0, pair: null });
const view = (s: State, env: Env): SceneSpec => sceneOf(lookOf(s, env));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const n5 = (v: number): string => fmtNum(v, 4);

function sumFormula(label: string, values: number[], total: number, tag: string, totalText: string): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  values.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`${label}, sesja ${i + 1}`, v, n5(v), tag));
  });
  return { result: term(totalText, total, n5(total), tag), expr };
}

export function r2Formula(fit: Fit, exact: boolean): LiveFormula {
  const rss = exact ? fit.rss : round(fit.rss, 1), tss = exact ? fit.tss : round(fit.tss, 1), r2 = 1 - rss / tss;
  return { result: term('R²', r2, r2Text(r2, exact), 'wyjasnione'),
    expr: ['1 −', term('suma kwadratów reszt', rss, ssText(rss, exact), 'zostalo'), '/', term('całkowita suma kwadratów', tss, ssText(tss, exact), 'calosc')] };
}

export function resSdFormula(fit: Fit, exact: boolean): LiveFormula {
  const rss = exact ? fit.rss : round(fit.rss, 1), v = Math.sqrt(rss / fit.n);
  return { result: term('odchylenie reszt (ms)', v, sdText(v), 'odchylenie'),
    expr: ['√(', term('suma kwadratów reszt', rss, ssText(rss, exact), 'zostalo'), '/', term('liczba sesji', fit.n, fmtInt(fit.n)), ')'] };
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_RES = '9.2-p-reszta';
const SAMPLE_TRUTH = shownResSd(pairFit(pairOf(makeEnv(DEFAULT_SEED_92, {}))));
const predictRes: PredictTask = {
  kind: 'predykcja', id: PREDICT_RES, title: 'typowy rozmiar reszty',
  prompt: `Teraz ${sesji(PAIR_N)} z wykresu obiektów. Prawdziwe R² prostej wynosi tu ${fmtNum(PAIR_TRUE_R2)}, a czas klatki ma odchylenie standardowe ${fmtNum(PAIR_SD_Y)} ms. **Jaki będzie typowy rozmiar reszty (w ms)?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 4, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'R² mówi o kwadratach odstępów, a typowy rozmiar reszty to zwykły odstęp w ms.',
    'Najpierw policz, jaka część sumy kwadratów zostaje: 1 − R². To ułamek kwadratów, nie odstępów.',
    `typowa reszta = odchylenie y × √(1 − R²) = ${fmtNum(PAIR_SD_Y)} × √${fmtNum(1 - PAIR_TRUE_R2)} = ${fmtNum(PAIR_TRUE_RES_SD, 2)} ms`,
  ],
  explanation: `Zostaje ${fmtPct(1 - PAIR_TRUE_R2)} sumy kwadratów, ale odstępy to pierwiastki kwadratów: √${fmtNum(1 - PAIR_TRUE_R2)} ≈ ${fmtNum(Math.sqrt(1 - PAIR_TRUE_R2), 2)}. Typowy błąd maleje więc tylko o ok. ${fmtPct(errorDrop(PAIR_TRUE_R2))}.`,
  reveal: (answer, state) => {
    const truth = shownResSd(pairFit((state as State).pair!)), g = Number(answer), verdict = residualGuessVerdict(g, truth);
    const half = Math.abs(g - HALF_GUESS) <= 0.25 || Math.abs(g - PAIR_SD_Y / 2) <= 0.25;
    return {
      truthText: `${sdText(truth)} ms w tym losowaniu (prawda generatora: ${fmtNum(PAIR_SD_Y)} × √${fmtNum(1 - PAIR_TRUE_R2)} ≈ ${fmtNum(PAIR_TRUE_RES_SD, 2)} ms)`,
      verdict,
      comment: verdict === 'trafione' ? 'Dobrze: pierwiastek z części, która została.'
        : half ? 'To „błąd o połowę mniejszy”. R² dotyczy kwadratów: zostaje połowa kwadratów, a odstęp maleje tylko do pierwiastka z tej połowy.'
        : `Typowa reszta = odchylenie y × √(1 − R²). Pierwiastek z ${fmtNum(1 - PAIR_TRUE_R2)} to ok. ${fmtNum(Math.sqrt(1 - PAIR_TRUE_R2), 1)}, nie ${fmtNum(1 - PAIR_TRUE_R2, 1)}.`,
    };
  },
  samples: { correct: Math.round(SAMPLE_TRUTH * 10) / 10, wrong: 2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const pred = FIVE_FIT.fitted, res = FIVE_FIT.residuals;
const resSum = res.map((v, i) => (i === 0 ? fmtFixed(v, 2) : `${v < 0 ? '−' : '+'} ${fmtFixed(Math.abs(v), 2)}`)).join(' ');
const MEAN5 = mean(FIVE_Y);
const tssParts = FIVE_Y.map((y) => (y - MEAN5) ** 2);

const steps: Array<Step<State>> = [
  {
    id: 'reszty', title: 'Reszty',
    what: `Nad pięcioma sesjami stoi prosta z lekcji 9.1: przewidywanie = ${fmtNum(FIVE_FIT.coef[0])} + ${fmtNum(FIVE_FIT.coef[1])} × obiekty (w setkach). Odstęp kulki od prostej to [[reszta]] (residual): reszta = czas klatki − przewidywanie. Sesja ${EX + 1}: ${fmtNum(FIVE_Y[EX])} − ${fmtNum(pred[EX])} = ${fmtNum(res[EX])} ms. Suma wszystkich reszt: ${resSum} = 0.`,
    why: 'Reszta to wszystko, czego prosta nie wytłumaczyła. Od teraz to ją oglądamy: z reszt policzymy, ile rozrzutu zostało i czy kształt modelu pasuje.',
    formulas: () => [{ result: term(`reszta sesji ${EX + 1} (ms)`, res[EX], fmtSigned(res[EX], 2), 'reszta'), expr: [term('czas klatki', FIVE_Y[EX], fmtNum(FIVE_Y[EX])), '−', term('przewidywanie', pred[EX], fmtNum(pred[EX], 2), 'model')] }],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'calkowita', title: 'Ile było do wytłumaczenia',
    what: `Pozioma linia to średnia czasu klatki, ${fmtNum(MEAN5)} ms. Przy każdej sesji rysujemy kwadrat o boku równym odstępowi od średniej. Pola kwadratów dodajemy: całkowita suma kwadratów = ${tssParts.map((v) => fmtNum(v)).join(' + ')} = ${fmtNum(FIVE_FIT.tss)}. Pasek pod wykresem ma tę długość.`,
    why: 'Model „bez x” przewiduje każdej sesji samą średnią. Jego suma kwadratów to punkt odniesienia: tyle rozrzutu jest na starcie, zanim spojrzymy na obiekty. To ta sama suma kwadratów od średniej, co w analizie wariancji (8.D1).',
    formulas: () => [sumFormula('kwadrat odstępu od średniej', tssParts, FIVE_FIT.tss, 'calosc', 'całkowita suma kwadratów')],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.6, lead: 'Od linii średniej wyrastają kwadraty odstępów.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const e = ease(t);
        return sceneOf({ ...baseLook('piec', FIVE, FIVE_FIT, 'Kwadraty odstępów od średniej rosną.'), segments: 1 - e, meanLine: e, tssSquares: e, bar: e, barGrow: e });
      } },
  },
  {
    id: 'zostalo', title: 'Ile zostało',
    what: `Kwadraty przesuwają się z linii średniej na prostą i kurczą do kwadratów reszt. Ich pola to [[suma kwadratów reszt]] (residual sum of squares): ${res.map((v) => n5(v * v)).join(' + ')} = ${fmtNum(FIVE_FIT.rss)}. Na pasku: z ${fmtNum(FIVE_FIT.tss)} zostało ${fmtNum(FIVE_FIT.rss)}.`,
    why: `Różnica ${fmtNum(FIVE_FIT.tss)} − ${fmtNum(FIVE_FIT.rss)} = ${fmtNum(FIVE_FIT.tss - FIVE_FIT.rss)} to część rozrzutu, która „poszła” na obiekty w kadrze. Prosta z lekcji 9.1 ma najmniejszą możliwą sumę kwadratów reszt, więc żadna inna prosta nie zostawi mniej.`,
    formulas: () => [sumFormula('kwadrat reszty', res.map((v) => v * v), FIVE_FIT.rss, 'zostalo', 'suma kwadratów reszt')],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 1.8, lead: 'Kwadraty przenoszą się ze średniej na prostą.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const e = ease(t);
        return sceneOf({ ...baseLook('piec', FIVE, FIVE_FIT, 'Kwadraty kurczą się do kwadratów reszt.'), meanLine: 1, tssSquares: 1, bar: 1, rssShrink: e, barOrange: 1 - e * (1 - FIVE_FIT.rss / FIVE_FIT.tss) });
      } },
  },
  {
    id: 'r2', title: 'R²',
    what: `Dzielimy to, co zostało, przez to, co było, i odejmujemy od 1: [[R²]] (coefficient of determination) = 1 − suma kwadratów reszt / całkowita suma kwadratów = 1 − ${fmtNum(FIVE_FIT.rss)} / ${fmtNum(FIVE_FIT.tss)} = ${n5(FIVE_FIT.r2)}. Przy jednej kolumnie x to samo daje kwadrat [[korelacja|korelacji]] z lekcji 1.10: ${fmtNum(FIVE_FIT.r2 ** 0.5)} × ${fmtNum(FIVE_FIT.r2 ** 0.5)} = ${n5(FIVE_FIT.r2)}.`,
    why: 'R² to jedna liczba (od 0 do 1 na danych, do których dopasowano prostą): jaka część rozrzutu czasu klatki wokół średniej przypada na różnice w liczbie obiektów. 0 — prosta nie lepsza od średniej, 1 — kulki leżą dokładnie na prostej. Na nowych danych R² może wyjść ujemne: prosta przewiduje tam gorzej niż sama średnia (lekcja 9.13).',
    formulas: () => [r2Formula(FIVE_FIT, true), { result: term('R²', FIVE_FIT.r2, n5(FIVE_FIT.r2), 'wyjasnione'), expr: [term('korelacja', FIVE_FIT.r2 ** 0.5, fmtNum(FIVE_FIT.r2 ** 0.5)), '×', term('korelacja', FIVE_FIT.r2 ** 0.5, fmtNum(FIVE_FIT.r2 ** 0.5))] }],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'odchylenie', title: 'Co R² znaczy dla przewidywania', predict: predictRes,
    what: (s) => {
      const fit = pairFit(s.pair!);
      return `Typowy rozmiar reszty to [[odchylenie reszt]] (residual standard deviation): √(suma kwadratów reszt / liczba sesji). Pięć sesji: √(${fmtNum(FIVE_FIT.rss)} / ${fmtInt(FIVE_FIT.n)}) = ${sdText(FIVE_FIT.sdRes)} ms, a odchylenie y wynosi ${sdText(FIVE_FIT.sdY)} ms. Teraz ${sesji(fit.n)} z wykresu obiektów: R² = ${r2Text(shownR2(fit))}, odchylenie reszt ${sdText(shownResSd(fit))} ms w tym losowaniu (bez losowania: ${fmtNum(PAIR_SD_Y)} × √${fmtNum(1 - PAIR_TRUE_R2)} ≈ ${fmtNum(PAIR_TRUE_RES_SD, 2)} ms).`;
    },
    why: `Ten sam wynik daje odchylenie y × √(1 − R²), bo R² mówi o kwadratach. Przy R² = ${fmtNum(PAIR_TRUE_R2)} typowy błąd przewidywania maleje tylko o ok. ${fmtPct(errorDrop(PAIR_TRUE_R2))}, nie o połowę. Odchylenia liczymy tu przez liczbę sesji, jak w lekcji 1.4 (w lekcji 9.3 przez liczbę − 2; przy kilkuset sesjach różnicy nie widać).`,
    formulas: (s) => {
      const fit = pairFit(s.pair!);
      return [
        resSdFormula(FIVE_FIT, true),
        { result: term('odchylenie reszt (ms)', FIVE_FIT.sdRes, sdText(FIVE_FIT.sdRes), 'odchylenie'), expr: [term('odchylenie y (ms)', FIVE_FIT.sdY, sdText(FIVE_FIT.sdY)), '× √(1 −', term('R²', FIVE_FIT.r2, n5(FIVE_FIT.r2), 'wyjasnione'), ')'] },
        { ...resSdFormula(fit, false), note: `${sesji(fit.n)}, w tym losowaniu. Odchylenie y: ${sdText(fit.sdY)} ms.` },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 5, pair: pairOf(env) }),
  },
  {
    id: 'wykres', title: 'Wykres reszt',
    what: (s) => {
      const fit = pairFit(s.pair!), pos = fit.residuals.filter((v) => v > 0).length;
      return `Kulki ${fmtCountCase(fit.n, 'sesji', 'sesji')} spadają do dolnego panelu: każda staje na wysokości swojej reszty, nad tym samym x. To [[wykres reszt]] (residual plot). W tym losowaniu ${fmtCount(pos, 'reszta jest dodatnia', 'reszty są dodatnie', 'reszt jest dodatnich')}, ${fmtCount(fit.n - pos, 'ujemna', 'ujemne', 'ujemnych')}.`;
    },
    why: 'Jeśli prosta złapała kształt związku, w resztach nie ma już wzoru: pozioma, bezładna wstęga wokół zera, bez łuku i bez lejka. Wzór w resztach to coś, czego model nie złapał.',
    formulas: (s) => [{ ...r2Formula(pairFit(s.pair!), false), note: 'R² tej samej prostej. Ile rozrzutu zniknęło, mówi R²; czy kształt pasuje, mówi dopiero wykres reszt.' }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 2, lead: 'Kulki spadają z górnego panelu na wysokość swoich reszt.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const e = ease(t), d = next.pair!, fit = pairFit(d), o = 1 - e;
        return sceneOf({ ...baseLook('para', d, fit, 'Kulki spadają do wykresu reszt.'), meanLine: o, band: o, bar: o, barOrange: round(fit.rss, 1) / round(fit.tss, 1), barR2: true, resid: e, drop: e });
      } },
  },
  {
    id: 'luk', title: 'Wysokie R² i zły kształt', controls: ['awatary2'],
    what: (_s, env) => {
      const sg = signString(ARENA.x, ARENA_LINE.residuals);
      const q = quadOn(env) ? ` Z kolumną awatary² (krzywa): R² = ${r2Text(shownR2(ARENA_QUAD))}, reszty bez wzoru (${fmtCount(runCount(signString(ARENA.x, ARENA_QUAD.residuals)), 'seria', 'serie', 'serii')} znaków).` : ' Włącz przełącznik „dodaj awatary²”.';
      return `Arena: ${sesji(ARENA.x.length)}, od ${fmtInt(ARENA_AVATARS[0])} do ${fmtInt(ARENA_AVATARS[ARENA_AVATARS.length - 1])} awatarów. Prosta: ${fmtFixed(ARENA_LINE.coef[0], 2)} + ${fmtFixed(ARENA_LINE.coef[1], 3)} × awatary, R² = ${r2Text(shownR2(ARENA_LINE))}. Reszty od lewej: ${runsText(sg)} — łuk.${q}`;
    },
    why: 'R² mówi „ile”, a wykres reszt — „czy kształt jest dobry”. Tu prosta systematycznie zaniża skraje i zawyża środek, choć R² jest bliskie 1.',
    formulas: (_s, env) => [r2Formula(quadOn(env) ? ARENA_QUAD : ARENA_LINE, false)],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const fit = pairFit(s.pair!);
      return `Model obiektów (R² = ${r2Text(shownR2(fit))} w tym losowaniu, prawda ${fmtNum(PAIR_TRUE_R2)}): kształt dobry, reszty bez wzoru, ale pojedynczą sesję przewiduje z typowym błędem ok. ${sdText(shownResSd(fit))} ms. Model awatarów (R² = ${r2Text(shownR2(ARENA_LINE))}): kształt zły. Dla ${fmtInt(FAR_AVATARS)} awatarów prosta przewidzi ${fmtFixed(ARENA_LINE.coef[0], 2)} + ${fmtFixed(ARENA_LINE.coef[1], 3)} × ${fmtInt(FAR_AVATARS)} = ${fmtFixed(round(ARENA_LINE.coef[0], 2) + round(ARENA_LINE.coef[1], 3) * FAR_AVATARS, 1)} ms, a prawda generatora ${fmtNum(ARENA_BASE)} + ${fmtNum(ARENA_CURVE, 3)} × ${fmtInt(FAR_AVATARS * FAR_AVATARS)} = ${fmtFixed(FAR_TRUTH, 1)} ms.`;
    },
    why: `Do przewidywania nie nadaje się model awatarów, mimo wyższego R²: łuk w resztach znaczy, że poza danymi prosta myli się coraz bardziej, tu o ${fmtFixed(FAR_TRUTH - FAR_LINE, 1)} ms. ${fmtInt(FAR_AVATARS)} awatarów leży poza danymi, więc nawet krzywa daje tylko wskazówkę (pułapka 2 w lekcji 9.1).`,
    formulas: () => [{ result: term('przewidywanie prostej (ms)', round(ARENA_LINE.coef[0], 2) + round(ARENA_LINE.coef[1], 3) * FAR_AVATARS, fmtFixed(round(ARENA_LINE.coef[0], 2) + round(ARENA_LINE.coef[1], 3) * FAR_AVATARS, 1), 'model'),
      expr: [term('przesunięcie', ARENA_LINE.coef[0], fmtFixed(ARENA_LINE.coef[0], 2)), '+', term('nachylenie', ARENA_LINE.coef[1], fmtFixed(ARENA_LINE.coef[1], 3)), '×', term('awatary', FAR_AVATARS, fmtInt(FAR_AVATARS))] }],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '9.2', title: 'R² = 0,93 — czyli model jest dobry?', part: 9, level: 'rdzeń', requires: ['9.1'], defaultSeed: DEFAULT_SEED_92,
  question: `Dwóch analityków przynosi proste dla czasu klatki. Pierwszy: obiekty w kadrze, ${sesji(PAIR_N)}, R² = ${fmtNum(PAIR_TRUE_R2)} — „słabo”. Drugi: liczba awatarów w Arenie, ${sesji(ARENA.x.length)}, R² = ${r2Text(shownR2(ARENA_LINE))} — „świetnie, przewidujemy czas klatki dla ${fmtInt(FAR_AVATARS)} awatarów”. Co właściwie mówi R², co zostało w danych po dopasowaniu prostej i który model naprawdę nie nadaje się do przewidywania?`,
  params: [{ id: 'awatary2', label: 'dodaj awatary²', kind: 'toggle', default: false, help: 'Druga kolumna: liczba awatarów do kwadratu. Model staje się krzywą.' }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
