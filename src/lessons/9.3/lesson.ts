/**
 * Lekcja 9.3 — Niepewność w regresji. Stan: faza + jedna próba bootstrapowa (krok 2) + podsumowanie 10 000 prób (krok 3).
 * Liczby kroków 4–8 są stałe (tablica Tarasu, `SHOWN` w model.ts); od ziarna zależy tylko bootstrap.
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BOOT_N, BUNDLE, DEFAULT_SEED_93, FIT, HIST, N, SHOWN, STREAM_BOOT, STREAM_ONE, X, X_PLAN, Y,
  bootSummary, narrowestX, oneResample, singleCounts, stepNo, type BootSummary, type OneResample,
} from './model';
import { ciText, f2, f3, pmText, sceneOf, type Hist, type Look, type Marker } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; one: OneResample | null; boot: BootSummary | null }

const XD: [number, number] = [1, 11], YD: [number, number] = [4, 22];
const FIT_LINE = { a: FIT.intercept, b: FIT.slope };
const DF = N - 2;
const OBJ = (setki: number): string => `${fmtInt(Math.round(setki * 100))} obiektów`;
const AT = (setki: number): string => `${fmtInt(Math.round(setki * 100))} obiektach`;   // „przy …”
const WITH = (setki: number): string => `${fmtInt(Math.round(setki * 100))} obiektami`; // „z …”

const setup = (_env: Env): State => ({ phase: 0, one: null, boot: null });

const histTitle = (n: number): string => (n === 1 ? 'nachylenie tej jednej próby' : `nachylenia z ${fmtInt(n)} prób`);
function singleHist(b: number, grow: number): Hist {
  return { lo: HIST.lo, hi: HIST.hi, counts: singleCounts(b), scaleMax: 3, grow, zero: 0, title: histTitle(1) };
}
function bootHist(b: BootSummary, p: number, grow = 1, pctOpacity = 1): Hist {
  return {
    lo: HIST.lo, hi: HIST.hi, counts: b.counts, scaleMax: Math.max(...b.counts) * 1.1, grow, zero: p >= stepNo('zero') ? 1 : 0,
    pct: { ci: b.ci, text: `percentylowy: ${ciText(b.ci)}`, opacity: pctOpacity },
    tci: p >= stepNo('wzor') ? { ci: [SHOWN.lo, SHOWN.hi], text: `ze wzoru: ${ciText([SHOWN.lo, SHOWN.hi])}`, opacity: 1 } : undefined,
    title: histTitle(b.total),
  };
}
const marker = (meanOpacity: number, predOpacity: number): Marker => ({
  x0: X_PLAN, yHat: FIT.intercept + FIT.slope * X_PLAN, mean: [SHOWN.meanLo, SHOWN.meanHi], pred: [SHOWN.predLo, SHOWN.predHi],
  meanText: pmText('średnio', SHOWN.yHat, SHOWN.meanHalf), predText: pmText('jedna sesja', SHOWN.yHat, SHOWN.predHalf), meanOpacity, predOpacity,
});

const CAPTIONS = [
  'Każda kulka to jedna sesja z Tarasu.',
  `Pomarańczowa prosta: dopasowana do ${N} sesji.`,
  'Próba bootstrapowa: duże kulki trafiły do niej więcej niż raz, przygaszone wcale.',
  `Wiązka ${fmtInt(BUNDLE)} prostych z prób i histogram nachyleń wszystkich prób.`,
  'Dwie klamry: przedział z prób (pomarańczowa) i ze wzoru.',
  'Pionowa kreska to zero: wyróżnione klocki to próby z nachyleniem ≤ 0.',
  `Pas ufności prostej i przedział średniego czasu przy ${AT(X_PLAN)}.`,
  'Przerywany obrys: przedział predykcji dla pojedynczej sesji.',
  `Prosta, jej niepewność i oba przedziały przy ${AT(X_PLAN)}.`,
];

function look(s: State, o: Partial<Look> = {}): Look {
  const p = s.phase;
  const L: Look = { x: X, y: Y, xd: XD, yd: YD, caption: CAPTIONS[p] };
  if (p >= 1) L.fit = FIT_LINE;
  if (p === 2 && s.one) Object.assign(L, { times: s.one.times, timesMix: 1, single: s.one, singleOpacity: 1, hist: singleHist(s.one.b, 1) });
  if (p >= 3 && s.boot) Object.assign(L, { bundle: s.boot.lines, bundleShown: BUNDLE, bundleOpacity: p >= 6 ? 0.07 : 0.15, hist: bootHist(s.boot, p) });
  if (p >= 6) Object.assign(L, { band: { at: (x: number) => FIT.predict(x), from: XD[0], to: XD[1], conf: 1, pred: p >= 7 ? 1 : 0 }, marker: marker(1, p >= 7 ? 1 : 0) });
  return { ...L, ...o };
}
const view = (s: State): SceneSpec => sceneOf(look(s));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
const slopeTerm = () => term('nachylenie', SHOWN.slope, f3(SHOWN.slope), 'prosta');
const sTerm = () => term('odchylenie reszt', SHOWN.s, f3(SHOWN.s));
const tTerm = () => term(`mnożnik t (${DF} stopni swobody)`, SHOWN.t, f3(SHOWN.t));
const seTerm = () => term('błąd standardowy nachylenia', SHOWN.se, f3(SHOWN.se));
const SXY = Math.round(FIT.sxy * 100) / 100, MEAN_Y = Math.round(FIT.meanY * 100) / 100;

const fSlope = (): LiveFormula => ({ result: slopeTerm(), expr: [term('suma iloczynów odchyleń', SXY, fmtFixed(SXY, 2)), '/', term('suma kwadratów odchyleń obiektów', FIT.sxx, fmtFixed(FIT.sxx, 2))] });
const fIntercept = (): LiveFormula => ({
  result: term('przesunięcie', SHOWN.a, f2(SHOWN.a)),
  expr: [term('średni czas', MEAN_Y, f2(MEAN_Y)), '−', slopeTerm(), '×', term('średnia obiektów [setki]', FIT.meanX, fmtFixed(FIT.meanX, 2))],
});
const fResSd = (): LiveFormula[] => [
  { result: sTerm(), expr: ['√(', term('suma kwadratów reszt', SHOWN.rss, f2(SHOWN.rss)), '/', term('(liczba sesji − 2)', DF, fmtInt(DF)), ')'], note: 'Przez (liczba sesji − 2): tak liczymy przy przedziałach i testach.' },
  { result: term('odchylenie reszt przez liczbę sesji', SHOWN.sByN, f2(SHOWN.sByN)), expr: ['√(', term('suma kwadratów reszt', SHOWN.rss, f2(SHOWN.rss)), '/', term('liczba sesji', N, fmtInt(N)), ')'], note: 'Tak liczyła lekcja 9.2 — do opisu tych sesji.' },
];
const fSe = (): LiveFormula => ({ result: seTerm(), expr: [sTerm(), '/', term('√(suma kwadratów odchyleń obiektów)', SHOWN.sqrtSxx, f3(SHOWN.sqrtSxx))] });
const fHalf = (): LiveFormula => ({ result: term('połowa przedziału', SHOWN.half, f3(SHOWN.half)), expr: [tTerm(), '×', seTerm()] });
const fEnds = (): LiveFormula[] => [
  { result: term('dolny koniec', SHOWN.lo, f3(SHOWN.lo), 'przedzial-t'), expr: [slopeTerm(), '−', term('połowa przedziału', SHOWN.half, f3(SHOWN.half))] },
  { result: term('górny koniec', SHOWN.hi, f3(SHOWN.hi), 'przedzial-t'), expr: [slopeTerm(), '+', term('połowa przedziału', SHOWN.half, f3(SHOWN.half))] },
];
const fT = (): LiveFormula => ({ result: term('t', SHOWN.tStat, f2(SHOWN.tStat)), expr: [slopeTerm(), '/', seTerm()], note: `Wartość p dla ${DF} stopni swobody: ${fmtP(SHOWN.p)}.` });
const fPredict = (): LiveFormula => ({ result: term('przewidywanie [ms]', SHOWN.yHat, f2(SHOWN.yHat)), expr: [term('przesunięcie', SHOWN.a, f2(SHOWN.a)), '+', slopeTerm(), '×', term('obiekty [setki]', X_PLAN, fmtInt(X_PLAN))] });
const fRootMean = (): LiveFormula => ({
  result: term('pierwiastek', SHOWN.rootMean, f3(SHOWN.rootMean)),
  expr: ['√(1 /', term('liczba sesji', N, fmtInt(N)), '+', term('udział odległości od środka', SHOWN.devShare, f3(SHOWN.devShare)), ')'],
});
const fDevShare = (): LiveFormula => ({ result: term('udział odległości od środka', SHOWN.devShare, f3(SHOWN.devShare)), expr: [term(`(${X_PLAN} − ${fmtFixed(FIT.meanX, 2)})²`, SHOWN.dev, fmtNum(SHOWN.dev, 4)), '/', term('suma kwadratów odchyleń obiektów', FIT.sxx, fmtFixed(FIT.sxx, 2))] });
const fMeanHalf = (): LiveFormula => ({ result: term('połowa przedziału [ms]', SHOWN.meanHalf, f2(SHOWN.meanHalf), 'pas-ufnosci'), expr: [tTerm(), '×', sTerm(), '×', term('pierwiastek', SHOWN.rootMean, f3(SHOWN.rootMean))] });
const fRootPred = (): LiveFormula => ({
  result: term('pierwiastek z „1 +”', SHOWN.rootPred, f3(SHOWN.rootPred)),
  expr: ['√(1 + 1 /', term('liczba sesji', N, fmtInt(N)), '+', term('udział odległości od środka', SHOWN.devShare, f3(SHOWN.devShare)), ')'],
});
const fPredHalf = (): LiveFormula => ({ result: term('połowa przedziału [ms]', SHOWN.predHalf, f2(SHOWN.predHalf), 'pas-predykcji'), expr: [tTerm(), '×', sTerm(), '×', term('pierwiastek z „1 +”', SHOWN.rootPred, f3(SHOWN.rootPred))] });

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_NARROW = '9.3-p-wiazka', PREDICT_SESSION = '9.3-p-sesja';
const X_MIN = Math.min(...X), X_MAX = Math.max(...X);

/** Która opcja opisuje miejsce najwęższej wiązki: środkowa trzecia część zakresu obiektów → „w środku”. */
export function narrowOption(x0: number): 'a' | 'b' | 'c' {
  const third = (X_MAX - X_MIN) / 3;
  return x0 < X_MIN + third ? 'a' : x0 > X_MAX - third ? 'c' : 'b';
}
const predictNarrow: PredictTask = {
  kind: 'predykcja', id: PREDICT_NARROW, title: 'Gdzie wiązka jest najwęższa',
  prompt: `Za chwilę narysujemy ${fmtInt(BUNDLE)} prostych z kolejnych prób bootstrapowych. **Gdzie wiązka prostych będzie najwęższa?**`,
  input: { type: 'choice', options: [
    { id: 'a', text: `przy najmniejszej liczbie obiektów (${OBJ(X_MIN)})` },
    { id: 'b', text: `w środku chmury (ok. ${OBJ(FIT.meanX)})` },
    { id: 'c', text: `przy największej liczbie obiektów (${OBJ(X_MAX)})` },
    { id: 'd', text: 'wszędzie jednakowo' },
  ] },
  hints: [
    'Pomyśl, przez jaki punkt przechodzi każda prosta dopasowana metodą najmniejszych kwadratów.',
    'Każda prosta przechodzi przez średnią obiektów i średni czas swojej próby, a te średnie mało się zmieniają między próbami.',
    'Proste różnią się głównie nachyleniem, więc obracają się wokół środka chmury: tam rozrzut jest najmniejszy, na końcach największy.',
  ],
  explanation: 'Każda prosta przechodzi przez środek swojej próby, a środki prób leżą blisko środka chmury. Niepewne jest głównie nachylenie, więc proste obracają się wokół środka — wiązka ma kształt muszki.',
  reveal: (answer, state) => {
    const s = state as State, x0 = narrowestX(s.boot!.lines, X_MIN, X_MAX), truth = narrowOption(x0);
    const ok = answer === truth;
    return {
      truthText: `w tym losowaniu najwęższa przy ok. ${AT(x0)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Proste obracają się wokół środka chmury, więc tam są najbliżej siebie.'
        : answer === 'd' ? 'Gdyby proste różniły się tylko przesunięciem, wiązka byłaby wszędzie równa. Różnią się jednak głównie nachyleniem, więc rozchodzą się ku końcom.'
          : 'Na końcach zakresu proste rozchodzą się najbardziej: tam małe różnice nachylenia dają duże różnice czasu.',
    };
  },
  samples: { correct: 'b', wrong: 'd' },
};

/** Ocena zakresu dla jednej sesji: pas ufności zamiast predykcji (nazwana pomyłka) zawsze „daleko”. */
export function sessionVerdict(answer: readonly [number, number]): 'trafione' | 'blisko' | 'daleko' {
  const lo = Math.min(answer[0], answer[1]), hi = Math.max(answer[0], answer[1]);
  if (Math.abs(lo - SHOWN.meanLo) <= 1 && Math.abs(hi - SHOWN.meanHi) <= 1) return 'daleko';
  const d = Math.max(Math.abs(lo - SHOWN.predLo), Math.abs(hi - SHOWN.predHi));
  return d <= 1.5 ? 'trafione' : d <= 3 ? 'blisko' : 'daleko';
}
const predictSession: PredictTask = {
  kind: 'predykcja', id: PREDICT_SESSION, title: 'Gdzie wypadnie jedna sesja',
  prompt: `Średni czas przy ${AT(X_PLAN)} już znamy. **Zaznacz na osi, gdzie wypadnie czas klatki następnej pojedynczej sesji z ${WITH(X_PLAN)}** (z ufnością 95%).`,
  input: { type: 'range', min: 5, max: 25, step: 0.5, unit: 'ms', format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    'Pojedyncza sesja to nie średnia wielu sesji.',
    'Do niepewności prostej dochodzi szum samej sesji, typowo o odchylenie reszt w górę albo w dół.',
    'Pod pierwiastkiem dochodzi „1 +”, więc połowa szerokości przedziału rośnie ponad dwukrotnie.',
  ],
  explanation: 'Przedział predykcji dodaje do niepewności prostej szum pojedynczej sesji. Ten szum zostaje nawet przy tysiącach sesji.',
  reveal: (answer) => {
    const a = Array.isArray(answer) ? (answer as [number, number]) : [Number(answer), Number(answer)] as [number, number];
    const verdict = sessionVerdict(a);
    const mistake = Math.abs(Math.min(...a) - SHOWN.meanLo) <= 1 && Math.abs(Math.max(...a) - SHOWN.meanHi) <= 1;
    return {
      truthText: `od ${f2(SHOWN.predLo)} do ${f2(SHOWN.predHi)} ms`,
      verdict,
      comment: mistake ? 'To przedział dla średniego czasu wielu sesji, nie dla jednej. Pojedyncza sesja dokłada własny szum.'
        : verdict === 'trafione' ? 'Przedział dla jednej sesji jest dużo szerszy niż dla średniej.'
          : 'Połowa szerokości to mnożnik t × odchylenie reszt × pierwiastek z „1 +”: szum jednej sesji dominuje.',
    };
  },
  samples: { correct: [9.5, 19.5], wrong: [12, 17] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'prosta', title: `Prosta z ${N} sesji`,
    what: `Każda kulka to jedna sesja z Tarasu: liczba obiektów w kadrze i średni czas klatki. [[prosta regresji|Prosta regresji]] (pomarańczowa) ma [[nachylenie]] = suma iloczynów odchyleń / suma kwadratów odchyleń obiektów = ${fmtFixed(SXY, 2)} / ${fmtFixed(FIT.sxx, 2)} = ${f3(SHOWN.slope)} ms na 100 obiektów, a przesunięcie ${f2(SHOWN.a)} ms.`,
    why: `Ta prosta pochodzi z jednej próby ${N} sesji. Inne ${N} sesji z tego samego Tarasu dałoby inną prostą. Pytanie: jak bardzo inną?`,
    formulas: () => [fSlope(), fIntercept()],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'jedna', title: 'Jedna próba bootstrapowa',
    what: (s) => {
      const t = s.one!.times, dup = t.filter((k) => k >= 2).length, miss = t.filter((k) => k === 0).length;
      const who = miss === 0 ? 'każda sesja trafiła do próby dokładnie raz'
        : `${fmtCount(dup, 'sesja', 'sesje', 'sesji')} ${verbFor(dup, 'trafiła', 'trafiły', 'trafiło')} do próby więcej niż raz (duże kulki), a ${fmtCount(miss, 'sesja', 'sesje', 'sesji')} ${verbFor(miss, 'nie trafiła', 'nie trafiły', 'nie trafiło')} wcale (przygaszone)`;
      return `To [[próba bootstrapowa]]: losujemy ${N} sesji ze zwracaniem, zawsze całą parę (obiekty, czas). W tym losowaniu ${who}. Prosta tej próby (niebieska) ma nachylenie ${f3(s.one!.b)} ms na 100 obiektów; na histogramie pod wykresem to pierwszy klocek.`;
    },
    why: 'Ten sam [[bootstrap]] co w lekcji 6.8, tylko miarą jest teraz nachylenie. Losujemy całe pary: gdybyśmy losowali obiekty i czasy osobno, zniszczylibyśmy związek, który mierzymy.',
    apply: (s, env) => ({ ...s, phase: 2, one: oneResample(X, Y, env.rng(STREAM_ONE)) }),
    animate: {
      duration: 2, lead: `Losujemy ${N} sesji ze zwracaniem.`,
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : sceneOf(look(next, { timesMix: ease(phase(t, 0, 0.4)), singleOpacity: ease(phase(t, 0.4, 0.7)), hist: singleHist(next.one!.b, ease(phase(t, 0.7, 1))) }))),
    },
  },
  {
    id: 'wiazka', title: `Wiązka ${fmtInt(BUNDLE)} prostych, histogram ${fmtInt(BOOT_N)} nachyleń`, predict: predictNarrow,
    what: (s) => {
      const b = s.boot!, x0 = narrowestX(b.lines, X_MIN, X_MAX);
      return `Powtarzamy próbę ${fmtInt(BOOT_N)} razy. Pierwsze ${fmtInt(BUNDLE)} prostych rysujemy cienko — to wiązka; nachylenia wszystkich prób trafiają do histogramu. Rozrzut wiązki to [[niepewność nachylenia]] (slope uncertainty). W tym losowaniu: średnie nachylenie ${f3(b.mean)}, odchylenie standardowe nachyleń (przez liczbę prób − 1) ${f3(b.sd)}. Środkowe 95% nachyleń leży od ${f3(b.ci[0])} do ${f3(b.ci[1])} — to [[przedział percentylowy]]. Wiązka jest najwęższa przy ok. ${AT(x0)}, a na końcach się rozchodzi.`;
    },
    why: `Niepewne jest głównie nachylenie, a każda prosta przechodzi przez środek swojej próby, blisko środka chmury (${OBJ(FIT.meanX)}, ${f2(FIT.meanY)} ms). Proste obracają się więc wokół tego punktu: w środku wiązka jest wąska, na końcach szeroka.`,
    apply: (s, env) => ({ ...s, phase: 3, boot: bootSummary(X, Y, env.rng(STREAM_BOOT)) }),
    animate: {
      duration: 2.5, lead: 'Dokładamy kolejne próby: proste do wiązki, nachylenia do histogramu.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const back = ease(phase(t, 0, 0.3));
        return sceneOf(look(next, {
          times: prev.one!.times, timesMix: 1 - back, single: prev.one!, singleOpacity: 1 - back,
          bundleShown: BUNDLE * phase(t, 0.1, 0.7),
          hist: t < 0.3 ? singleHist(prev.one!.b, 1 - back) : bootHist(next.boot!, 3, ease(phase(t, 0.3, 0.9)), phase(t, 0.85, 1)),
        }));
      },
    },
  },
  {
    id: 'wzor', title: 'Ten sam przedział ze wzoru',
    what: `Teraz bez losowania. Najpierw [[odchylenie reszt]], tym razem przez (liczba sesji − 2): √(${f2(SHOWN.rss)} / ${DF}) = ${f3(SHOWN.s)} ms. W lekcji 9.2 dzieliliśmy przez liczbę sesji: √(${f2(SHOWN.rss)} / ${N}) = ${f2(SHOWN.sByN)} ms. Potem [[błąd standardowy nachylenia]] (standard error of the slope) = odchylenie reszt / √(suma kwadratów odchyleń obiektów) = ${f3(SHOWN.s)} / ${f3(SHOWN.sqrtSxx)} = ${f3(SHOWN.se)}. Mnożnik t dla 95% z [[rozkład t|rozkładu t]] o ${DF} [[stopnie swobody|stopniach swobody]] wynosi ${f3(SHOWN.t)}. Przedział = nachylenie ± mnożnik t × błąd standardowy: ${f3(SHOWN.slope)} ± ${f3(SHOWN.half)}, czyli od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)} (klamra „ze wzoru”).`,
    why: `Dzielimy przez ${DF}, nie przez ${N}, bo dwie liczby — nachylenie i przesunięcie — wzięliśmy z tych samych danych i prosta jest do nich „przyciągnięta”; reszty wychodzą przez to trochę za małe. Bez losowania wychodzi prawie to samo co z bootstrapu. Wzór pokazuje też, co zawęża przedział: mniejszy szum i szerszy zakres obiektów.`,
    formulas: () => [...fResSd(), fSe(), fHalf(), ...fEnds()],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'zero', title: 'Czy nachylenie różni się od zera',
    what: (s) => {
      const b = s.boot!, share = b.atMostZero / b.total;
      const pctZero = b.ci[0] > 0 ? 'Zero leży też poza przedziałem percentylowym.' : 'W tym losowaniu zero wpada jednak do przedziału percentylowego — wynik jest na granicy.';
      return `Zero leży poza przedziałem ze wzoru, tuż pod jego dolnym końcem. Ten sam wniosek daje test: t = nachylenie / błąd standardowy = ${f3(SHOWN.slope)} / ${f3(SHOWN.se)} = ${f2(SHOWN.tStat)}, czyli nachylenie leży ${fmtNum(SHOWN.tStat, 2)} błędu standardowego od zera. [[wartość p|Wartość p]] z rozkładu t o ${DF} stopniach swobody: ${fmtP(SHOWN.p)}. Na histogramie: w tym losowaniu ${fmtInt(b.atMostZero)} z ${fmtInt(b.total)} prób (${fmtPct(share, 1)}) ma nachylenie ≤ 0 (wyróżnione klocki). ${pctZero}`;
    },
    why: (s) => `To odpowiedź na pierwsze pytanie: związek prawdopodobnie jest — test i przedział mówią to samo, jak w lekcji 7.6. Ale jego wielkość znamy słabo: od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)} ms na 100 obiektów.${s.boot!.ci[0] > 0 ? '' : ' Przy granicznym wyniku metody mogą się różnić w ostatnim miejscu.'}`,
    formulas: () => [fT()],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'srednia', title: `Średni czas przy ${AT(X_PLAN)}`,
    what: `Planowana scena ma ${OBJ(X_PLAN)}. Prosta przewiduje ${f2(SHOWN.a)} + ${f3(SHOWN.slope)} × ${X_PLAN} = ${f2(SHOWN.yHat)} ms (${X_PLAN} setek obiektów). Prosta jest jednak niepewna, więc niepewny jest też średni czas. [[pas ufności prostej|Pas ufności prostej]] (confidence band) ma przy każdej liczbie obiektów połowę szerokości = mnożnik t × odchylenie reszt × √(1 / liczba sesji + kwadrat odległości od średniej obiektów / suma kwadratów odchyleń obiektów). Przy ${AT(X_PLAN)}: ${f3(SHOWN.t)} × ${f3(SHOWN.s)} × ${f3(SHOWN.rootMean)} = ${f2(SHOWN.meanHalf)} ms, czyli od ${f2(SHOWN.meanLo)} do ${f2(SHOWN.meanHi)} ms.`,
    why: `Tyle wiemy o przeciętnej sesji z ${WITH(X_PLAN)}. Dalej od środka chmury pas jest szerszy: przy ${AT(FIT.meanX)} połowa szerokości to tylko ${f3(SHOWN.t)} × ${f3(SHOWN.s)} × ${f3(SHOWN.rootCenter)} = ${f2(SHOWN.centerHalf)} ms.`,
    formulas: () => [fPredict(), fDevShare(), fRootMean(), fMeanHalf()],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'sesja', title: `Jedna sesja przy ${AT(X_PLAN)}`, predict: predictSession,
    what: `Pojedyncza sesja ma jeszcze własny szum, typowo ${f3(SHOWN.s)} ms wokół średniej. [[przedział predykcji|Przedział predykcji]] dokłada go pod pierwiastkiem jako „1 +”: √(1 + 1 / ${N} + ${f3(SHOWN.devShare)}) = ${f3(SHOWN.rootPred)}. Połowa szerokości: ${f3(SHOWN.t)} × ${f3(SHOWN.s)} × ${f3(SHOWN.rootPred)} = ${f2(SHOWN.predHalf)} ms. Pojedyncza sesja z ${WITH(X_PLAN)}: od ${f2(SHOWN.predLo)} do ${f2(SHOWN.predHi)} ms (przerywany obrys).`,
    why: `Pas ufności zwęża się, gdy sesji przybywa; szum pojedynczej sesji zostaje. Dlatego przedział dla jednej sesji jest ${krotnie(SHOWN.predHalf / SHOWN.meanHalf)} szerszy niż dla średniej.`,
    formulas: () => [fRootPred(), fPredHalf()],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `(1) Nachylenie ${f3(SHOWN.slope)} ms na 100 obiektów, przedział od ${f3(SHOWN.lo)} do ${f3(SHOWN.hi)}: prawdopodobnie dodatnie, ale może być zarówno bliskie zera, jak i ${krotnie(SHOWN.hi / SHOWN.slope)} większe. (2) Przy ${AT(X_PLAN)}: średnio ${f2(SHOWN.yHat)} ms (od ${f2(SHOWN.meanLo)} do ${f2(SHOWN.meanHi)} ms), pojedyncza sesja od ${f2(SHOWN.predLo)} do ${f2(SHOWN.predHi)} ms.`,
    why: `Błąd standardowy maleje jak 1 / √(liczba sesji). Żeby zawęzić przedział nachylenia o połowę, potrzeba ok. czterech razy więcej sesji: ${N} × 4 = ${N * 4}. Albo sesji o szerszym zakresie obiektów.`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '9.3', title: `${fmtNum(Math.round(FIT.slope * 10) / 10, 1)} ms na 100 obiektów z ${N} sesji — związek czy przypadek?`, part: 9, level: 'rdzeń', requires: ['9.1', '6.8'],
  defaultSeed: DEFAULT_SEED_93,
  question: `Na Tarasie zebrano tylko ${N} sesji. Prosta regresji mówi: sesje ze 100 obiektami więcej mają średnio o ${f3(SHOWN.slope)} ms dłuższą klatkę. Producent chce wiedzieć dwie rzeczy. (1) Czy to nachylenie może być zerem, a wynik przypadkiem ${N} sesji? (2) Jaki czas klatki będzie przy planowanej scenie z ${WITH(X_PLAN)} — średnio i w pojedynczej sesji?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
