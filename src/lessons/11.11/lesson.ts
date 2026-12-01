import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BLOCKS, CFG, CFG_HETERO, DEFAULT_SEED_X, EFFECT, EFFECT_HETERO, HW_NAMES, N, NEW_SHARE, SHARES_AFTER, SHARES_BEFORE, ULTRA_AFTER, ULTRA_BEFORE, ULTRA_MS,
  cfgMeans, r2, r3, results, stepNo, truthOf, weightsOf, worldOf, type Cfg, type Result, type World,
} from './model';
import { METHODS, ms2, mixScenes, tableScene, type Method, type Mode } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export type Limit = 'nowa' | 'ultra' | 'brak';
export interface State { phase: number; hetero: boolean; limit: Limit; w0: World; w1: World; w2: World }
export const BUILD = '1.6';
export const CFG_LIMIT: Record<Limit, Cfg> = { nowa: { ...CFG, newClass: true }, ultra: { ...CFG, ultra: true }, brak: CFG };

const setup = (env: Env): State => { const w0 = worldOf(CFG, env); return { phase: 0, hetero: false, limit: 'brak', w0, w1: worldOf(CFG_HETERO, env), w2: w0 }; };
export function current(s: State): { w: World; cfg: Cfg } {
  if (s.phase === 6 && s.hetero) return { w: s.w1, cfg: CFG_HETERO };
  if (s.phase === 7) return { w: s.w2, cfg: CFG_LIMIT[s.limit] };
  return { w: s.w0, cfg: CFG };
}
export const resOf = (s: State): Result => { const c = current(s); return results(c.w, c.cfg); };

const MODES: Mode[] = ['raw', 'raw', 'diff', 'restd', 'weights', 'pairs', 'diff', 'raw', 'raw'];
const SHOWN: Method[][] = [[], ['raw'], ['raw', 'strata'], ['raw', 'restd', 'strata'], ['raw', 'restd', 'strata', 'ipw'], [...METHODS], [...METHODS], [...METHODS], [...METHODS]];
const CAPTIONS = [
  `Tablica składu: kolumny to klasy sprzętu, niebieskie klocki — tydzień przed, pomarańczowe — po; 1 klocek = ${fmtInt(N / BLOCKS)} sesji.`,
  'Klamra z lewej to surowa różnica średnich. Słupek „surowo” na dole pokazuje ją jako wynik.',
  'Nad środkiem kolumn: różnica „po − przed” w każdej klasie.',
  'Stosy „po” mają teraz udziały „przed”; półprzezroczyste klocki dołożyło przeliczenie.',
  'Pole klocka rośnie z wagą sesji; pod stosem: liczba sesji × waga.',
  'Linie łączą każdy klocek „po” z klockiem „przed” tej samej klasy (pary sesji).',
  'Różnice w klasach są teraz różne albo równe — zależnie od przełącznika.',
  'Granica wyrównania wybrana przełącznikiem. Kreski przerywane: prawda z generatora.',
  'Wszystkie techniki obok siebie, z prawdą z generatora.',
];
const sceneAt = (s: State, mode: Mode = MODES[s.phase], p = 1, shown: Method[] = SHOWN[s.phase]): SceneSpec =>
  tableScene({ res: resOf(s), mode, p, shown, caption: CAPTIONS[s.phase] });
const view = (s: State): SceneSpec => sceneAt(s);

// ───────────── wzory ─────────────
const T = (label: string, value: number, d = 2, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, d), tag });
const shareB = (r: Result, h: number): number => r.cells[h].nB / r.cells.reduce((a, c) => a + c.nB, 0);
const shareA = (r: Result, h: number): number => r.cells[h].nA / r.cells.reduce((a, c) => a + c.nA, 0);
const diffOf = (r: Result, h: number): number => r2(r.cells[h].mA) - r2(r.cells[h].mB);
const HW3 = [0, 1, 2];

function rawFormula(r: Result): LiveFormula {
  return { result: T('efekt surowy', r2(r.meanA) - r2(r.meanB), 2, 'po'), expr: [T('średnia po', r2(r.meanA), 2, 'po'), '−', T('średnia przed', r2(r.meanB), 2, 'przed')] };
}
/** suma (udział klasy × różnica w klasie); udziały: przed (2 miejsca) albo po. */
function layersFormula(r: Result, label: string, share: (r: Result, h: number) => number, who: string): LiveFormula {
  const expr: (string | FormulaTerm)[] = [];
  let total = 0;
  HW3.forEach((h) => {
    const sh = r2(share(r, h)), d = diffOf(r, h);
    total += sh * d;
    if (h > 0) expr.push('+');
    expr.push(T(`udział ${HW_NAMES[h]} ${who}`, sh), '×', '(', T(`różnica ${HW_NAMES[h]}`, d, 2, `k${h}`), ')');
  });
  return { result: T(label, r2(total)), expr };
}
function restdFormulas(r: Result): LiveFormula[] {
  const expr: (string | FormulaTerm)[] = [];
  let m = 0;
  HW3.forEach((h) => {
    const sh = r2(shareB(r, h)), ma = r2(r.cells[h].mA);
    m += sh * ma;
    if (h > 0) expr.push('+');
    expr.push(T(`udział ${HW_NAMES[h]} przed`, sh), '×', T(`średnia ${HW_NAMES[h]} po`, ma, 2, `k${h}`));
  });
  const adj = r2(m) - r2(r.meanB), raw = r2(r.meanA) - r2(r.meanB);
  return [
    { result: T('średnia po w składzie przed', r2(m), 2, 'po'), expr },
    { result: T('efekt wyrównany', adj), expr: [T('średnia po w składzie przed', r2(m)), '−', T('średnia przed', r2(r.meanB), 2, 'przed')] },
    { result: T('część od składu', raw - adj), expr: [T('efekt surowy', raw), '−', '(', T('efekt wyrównany', adj), ')'] },
  ];
}
function weightFormulas(r: Result): LiveFormula[] {
  const c = r.cells[0], e = r3(c.nA / (c.nA + c.nB));
  return [
    { result: T('szansa przynależności, słaby', e, 3, 'k0'), expr: [T('sesje po, słaby', c.nA, 0), '/', T('sesje słabe w obu tygodniach', c.nA + c.nB, 0)] },
    { result: T('waga sesji po, słaby', r2(1 / e), 2, 'po'), expr: ['1', '/', T('szansa przynależności', e, 3)] },
    { result: T('waga sesji przed, słaby', r2(1 / (1 - e)), 2, 'przed'), expr: ['1', '/', '(', '1', '−', T('szansa przynależności', e, 3), ')'] },
    { result: T('efekt po ważeniu', r2(r3(r.ipwMeanA) - r3(r.ipwMeanB))), expr: [T('ważona średnia po', r3(r.ipwMeanA), 3, 'po'), '−', T('ważona średnia przed', r3(r.ipwMeanB), 3, 'przed')] },
  ];
}
function pairsFormula(r: Result): LiveFormula {
  const total = r2((r.pairs ?? 0) * r.matched);
  return { result: T('efekt z par', r2(total / r.matched)), expr: [T('suma różnic „po − para”', total), '/', T('liczba par', r.matched, 0)] };
}
function bothFormula(r: Result): LiveFormula {
  const expr: (string | FormulaTerm)[] = ['('];
  let s = 0, n = 0;
  HW3.forEach((h) => {
    const k = r.cells[h].nA + r.cells[h].nB, d = diffOf(r, h);
    s += k * d; n += k;
    if (h > 0) expr.push('+');
    expr.push(T(`sesje ${HW_NAMES[h]}, oba tygodnie`, k, 0), '×', '(', T(`różnica ${HW_NAMES[h]}`, d, 2, `k${h}`), ')');
  });
  expr.push(')', '/', T('wszystkie sesje', n, 0));
  return { result: T('efekt w składzie obu tygodni', r2(s / n)), expr };
}

// ───────────── teksty ─────────────
const signedMs = (x: number | null): string => ms2(x);
const classDiffs = (r: Result): string =>
  HW3.map((h) => `${HW_NAMES[h]} ${fmtFixed(r2(r.cells[h].mA), 2)} − ${fmtFixed(r2(r.cells[h].mB), 2)} = ${fmtFixed(diffOf(r, h), 2)}`).join(', ');
const sharesTxt = (xs: readonly number[]): string => `${xs.map((s) => fmtNum(s * 100, 1)).join(' / ')}%`;
const M0 = cfgMeans(CFG);
const W = weightsOf(CFG);
const effTxt = (xs: readonly number[]): string => `słaby ${fmtNum(xs[0])}, średni ${fmtNum(xs[1])}, mocny ${fmtNum(xs[2])} ms`;
const TRUTH_H = { przed: truthOf(CFG_HETERO, 'przed'), razem: truthOf(CFG_HETERO, 'razem'), po: truthOf(CFG_HETERO, 'po') };

export const PREDICT_WEIGHT = '11.11-p-waga', PREDICT_SAME = '11.11-p-sklad';
const predictWeight: PredictTask = {
  kind: 'predykcja', id: PREDICT_WEIGHT, title: 'waga mocnego sprzętu',
  prompt: 'Każda sesja dostanie wagę zależną od tego, jaka część sesji jej klasy sprzętu (z obu tygodni razem) przypada na jej tydzień. **Sesja mocnego sprzętu po buildzie dostanie wagę większą czy mniejszą niż sesja słabego sprzętu po buildzie?**',
  input: { type: 'choice', options: [{ id: 'wieksza', text: 'większą' }, { id: 'mniejsza', text: 'mniejszą' }, { id: 'rowna', text: 'taką samą' }] },
  hints: [
    'Pomyśl, w której klasie sesji „po” jest mało w porównaniu z sesjami „przed”, a w której dużo.',
    'Mocnego sprzętu po buildzie przybyło, słabego ubyło. Rzadka sesja ma „reprezentować” więcej podobnych.',
    `waga = 1 / szansa, szansa = odsetek sesji „po” w klasie: słaby ${fmtInt(CFG.n * SHARES_AFTER[0])} / ${fmtInt(CFG.n * (SHARES_AFTER[0] + SHARES_BEFORE[0]))}, mocny ${fmtInt(CFG.n * SHARES_AFTER[2])} / ${fmtInt(CFG.n * (SHARES_AFTER[2] + SHARES_BEFORE[2]))}.`,
  ],
  explanation: 'Waga = 1 / szansa trafienia do swojego tygodnia. Mocnego sprzętu po buildzie przybyło, więc jego sesje mają dużą szansę „po” i małą wagę; słabego ubyło, więc jego sesje „po” mają małą szansę i dużą wagę.',
  reveal: (answer) => {
    const ok = answer === 'mniejsza';
    return {
      truthText: `mniejszą: ${fmtFixed(W[2].wA, 2)} wobec ${fmtFixed(W[0].wA, 2)}`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak. Mocnego sprzętu po buildzie przybyło, więc jego sesje „po” mają dużą szansę i każda liczy się za mniej; słabego ubyło, więc jego sesje „po” liczą się za kilka.'
        : 'Kusi myśl „mocnych jest więcej, więc ważą więcej”. Jest odwrotnie: waga = 1 / szansa, a klasa, której w tygodniu „po” przybyło względem „przed”, ma dużą szansę „po”, więc małą wagę.',
    };
  },
  samples: { correct: 'mniejsza', wrong: 'wieksza' },
};
const predictSame: PredictTask = {
  kind: 'predykcja', id: PREDICT_SAME, title: 'czy techniki się zgodzą',
  prompt: `Build pomaga teraz różnie: ${effTxt(EFFECT_HETERO)}. **Cztery techniki dadzą to samo czy różne liczby?**`,
  input: { type: 'choice', options: [{ id: 'to-samo', text: 'to samo' }, { id: 'rozne', text: 'różne liczby' }] },
  hints: [
    'Każda technika to średnia różnic w klasach. Z jakimi wagami?',
    'Przeliczenie bierze udziały sprzed buildu, ważenie — obu tygodni razem, pary — udziały po buildzie.',
    `skład przed: ${fmtNum(SHARES_BEFORE[0])} × (${fmtNum(EFFECT_HETERO[0])}) + ${fmtNum(SHARES_BEFORE[1])} × (${fmtNum(EFFECT_HETERO[1])}) + ${fmtNum(SHARES_BEFORE[2])} × (${fmtNum(EFFECT_HETERO[2])}) = ${fmtFixed(TRUTH_H.przed, 2)}; skład po: ${fmtNum(SHARES_AFTER[0])} × (${fmtNum(EFFECT_HETERO[0])}) + ${fmtNum(SHARES_AFTER[1])} × (${fmtNum(EFFECT_HETERO[1])}) + ${fmtNum(SHARES_AFTER[2])} × (${fmtNum(EFFECT_HETERO[2])}) = ${fmtFixed(TRUTH_H.po, 2)}.`,
  ],
  explanation: 'Przy różnym efekcie w klasach średnia różnic zależy od wag klas, a każda technika bierze wagi z innego składu graczy.',
  reveal: (answer) => {
    const ok = answer === 'rozne';
    return {
      truthText: `różne: skład przed ${fmtFixed(TRUTH_H.przed, 2)}, obu tygodni ${fmtFixed(TRUTH_H.razem, 2)}, po ${fmtFixed(TRUTH_H.po, 2)} ms`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak. Żadna nie jest „błędna”: każda odpowiada na pytanie o inny skład graczy.'
        : `Kusi, bo w krokach ${stepNo('warstwy')}–${stepNo('pary')} wszystkie dały to samo. Ale to wynikało z równego efektu w klasach; teraz słabe klasy zyskują więcej, więc liczy się, ile słabych jest w składzie.`,
    };
  },
  samples: { correct: 'rozne', wrong: 'to-samo' },
};

const twoPhase = (prev: State, next: State, t: number, mode: Mode): SceneSpec => {
  const start = sceneAt(next, mode, 0, SHOWN[prev.phase]);
  if (t < 0.3) return mixScenes(view(prev), start, ease(phase(t, 0, 0.3)));
  return sceneAt(next, mode, ease(phase(t, 0.3, 1)), SHOWN[prev.phase]);
};

const steps: Array<Step<State>> = [
  {
    id: 'surowo', title: 'Surowa różnica',
    what: (s) => {
      const r = resOf(s);
      return `Zestawiamy oba tygodnie: efekt surowy = średnia po − średnia przed = ${fmtFixed(r2(r.meanA), 2)} − ${fmtFixed(r2(r.meanB), 2)} = ${fmtFixed(r2(r.meanA) - r2(r.meanB), 2)} ms. Tablica składu pokazuje, kto grał: mocny sprzęt to ${fmtPct(shareB(r, 2))} sesji przed buildem i ${fmtPct(shareA(r, 2))} po.`;
    },
    why: 'Widać od razu, że „po” to inni gracze — lekcja 11.4 nazwała to zmianą składu. Mocny sprzęt ma krótsze klatki, więc część spadku mógł zrobić sam nowy skład.',
    formulas: (s) => [rawFormula(resOf(s))],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'warstwy', title: 'Warstwy',
    what: (s) => {
      const r = resOf(s), f = layersFormula(r, 'efekt', shareB, 'przed');
      const sub = HW3.map((h) => `${fmtFixed(r2(shareB(r, h)), 2)} × (${fmtFixed(diffOf(r, h), 2)})`).join(' + ');
      return `Porównujemy każdą klasę sprzętu osobno: ${classDiffs(r)} ms. To [[warstwowanie]] (stratification), pierwsza technika [[wyrównanie składu|wyrównania składu]] (covariate adjustment), czyli porównania „przed” i „po” przy tym samym składzie cech sprzed zmiany. Różnice składamy średnią ważoną udziałami klas sprzed buildu: efekt = suma po klasach (udział klasy × różnica w klasie) = ${sub} = ${f.result.text} ms.`;
    },
    why: `Porównujemy podobnych z podobnymi: w jednej klasie skład sprzętu się nie zmienia, więc różnica w klasie nie zawiera zmiany składu. To rachunek z lekcji 1.14 i 11.5 ([[kontrolowanie zmiennej]] zakłócającej), od teraz pod nazwą techniki. W kroku ${stepNo('przeliczenie')} zapiszemy go inaczej.`,
    formulas: (s) => [layersFormula(resOf(s), 'efekt z warstw', shareB, 'przed')],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'przeliczenie', title: 'Przeliczenie na skład „przed”',
    what: (s) => {
      const r = resOf(s), f = restdFormulas(r);
      const sub = HW3.map((h) => `${fmtFixed(r2(shareB(r, h)), 2)} × ${fmtFixed(r2(r.cells[h].mA), 2)}`).join(' + ');
      return `Stosy „po” przyjęły udziały „przed”. To [[przeliczenie na wspólny skład]] (direct standardization): średnia po w składzie przed = suma (udział klasy przed × średnia klasy po) = ${sub} = ${f[0].result.text} ms. Efekt = ${f[0].result.text} − ${fmtFixed(r2(r.meanB), 2)} = ${f[1].result.text} ms, a część od składu = ${(f[2].expr[0] as FormulaTerm).text} − (${f[1].result.text}) = ${f[2].result.text} ms.`;
    },
    why: 'Przeliczenie odpowiada na pytanie: o ile zmieniłaby się średnia, gdyby po buildzie grali ci sami gracze co przed. Wychodzi to samo co w warstwach, bo to ten sam rachunek zapisany w innej kolejności.',
    formulas: (s) => restdFormulas(resOf(s)),
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 2, lead: 'Stosy „po” zmieniają wysokość do udziałów sprzed buildu.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : mixScenes(view(prev), sceneAt(next, 'restd', 1, SHOWN[prev.phase]), ease(t))),
    },
  },
  {
    id: 'wazenie', title: 'Ważenie odwrotnością szansy', predict: predictWeight,
    what: (s) => {
      const r = resOf(s), c = r.cells[0], e = r3(c.nA / (c.nA + c.nB));
      const both = r.cells.map((x) => (x.nA + x.nB) / r.cells.reduce((a, y) => a + y.nA + y.nB, 0));
      return `Dla każdej sesji liczymy [[szansa przynależności|szansę przynależności]] (propensity score) do tygodnia „po”: odsetek sesji „po” w jej klasie, np. słaby ${fmtInt(c.nA)} / ${fmtInt(c.nA + c.nB)} = ${fmtFixed(e, 3)}. Każda sesja liczy się z wagą 1 / szansa trafienia do swojej grupy — to [[ważenie odwrotnością szansy przynależności]] (inverse probability weighting): waga sesji po = 1 / ${fmtFixed(e, 3)} = ${fmtFixed(r2(1 / e), 2)}, waga sesji przed = 1 / (1 − ${fmtFixed(e, 3)}) = ${fmtFixed(r2(1 / (1 - e)), 2)}. Po ważeniu oba tygodnie mają skład ${sharesTxt(both)}, a efekt = ${fmtFixed(r3(r.ipwMeanA), 3)} − ${fmtFixed(r3(r.ipwMeanB), 3)} = ${fmtFixed(r2(r3(r.ipwMeanA) - r3(r.ipwMeanB)), 2)} ms.`;
    },
    why: 'To ta sama waga = 1 / szansa co w lekcji 5.9: sesje klasy, której w ich tygodniu jest mniej niż w drugim, liczą się za kilka, a klasy, której jest więcej — niewiele ponad jedną. Ważenie działa też, gdy cech jest wiele: wtedy szansę przynależności liczy model (regresja logistyczna), a reszta rachunku się nie zmienia.',
    formulas: (s) => weightFormulas(resOf(s)),
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 2.5, lead: 'Klocki rosną albo maleją według wag sesji.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : twoPhase(prev, next, t, 'weights')) },
  },
  {
    id: 'pary', title: 'Dopasowywanie par',
    what: (s) => {
      const r = resOf(s), f = pairsFormula(r), gap = Math.abs((r.pairs ?? 0) - (r.strata ?? 0));
      const noise = r2(gap) < 0.005 ? 'W tym losowaniu wychodzi tyle samo co w warstwach.' : `W tym losowaniu wynik różni się od warstw o ${fmtFixed(r2(gap), 2)} ms — to los doboru par.`;
      return `Każdej sesji „po” dobieramy najbardziej podobną sesję „przed”: tu losową sesję z tej samej klasy sprzętu (przy cechach ciągłych byłaby to najbliższa). To [[dopasowywanie par]] (matching). Efekt = średnia (czas sesji po − czas jej pary) = suma różnic / liczba par = ${(f.expr[0] as FormulaTerm).text} / ${fmtInt(r.matched)} = ${f.result.text} ms. ${noise} To pary zbudowane z różnych sesji, a nie [[dane sparowane]] z lekcji 8.C0 (te same jednostki zmierzone dwa razy wrócą w lekcji 11.13).`;
    },
    why: 'Najprostsza technika do wyjaśnienia: „porównuję każdą sesję z jej bliźniakiem”. Pary odpowiadają na pytanie o skład tygodnia „po” — przy równym efekcie w klasach to bez znaczenia, w następnym kroku już nie.',
    formulas: (s) => [pairsFormula(resOf(s))],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 2.5, lead: 'Linie łączą każdą sesję „po” z jej parą „przed”.', frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : twoPhase(prev, next, t, 'pairs')) },
  },
  {
    id: 'dla-kogo', title: 'Dla kogo jest efekt', predict: predictSame, controls: ['hetero'],
    what: (s) => {
      const r = resOf(s);
      const intro = s.hetero
        ? `Build pomaga teraz różnie: ${classDiffs(r)} ms. Każda technika uśrednia te różnice, ale z innym składem: przeliczenie i warstwy — skład przed (${signedMs(r.restd)}), ważenie — skład obu tygodni razem (${signedMs(r.ipw)}), pary — skład po (${signedMs(r.pairs)} w tym losowaniu). Surowo: ${signedMs(r2(r.meanA) - r2(r.meanB))}.`
        : `Przełącznik „efekt zależny od sprzętu” jest wyłączony: ${classDiffs(r)} ms, więc przeliczenie, warstwy i ważenie dają ${signedMs(r.restd)}, a pary ${signedMs(r.pairs)} w tym losowaniu.`;
      return `${intro} Skład graczy, dla którego podajemy wyrównany efekt, to [[skład odniesienia]] (reference population)${s.hetero ? '.' : ' — przy równym efekcie w klasach nie ma on znaczenia.'}`;
    },
    why: 'Gdy build pomaga różnie różnym klasom, „efekt” zależy od tego, dla jakiego składu graczy go liczymy. W raporcie podaj skład odniesienia razem z liczbą.',
    formulas: (s) => {
      const r = resOf(s);
      return [layersFormula(r, 'efekt w składzie przed', shareB, 'przed'), bothFormula(r), layersFormula(r, 'efekt w składzie po', shareA, 'po'), rawFormula(r)];
    },
    apply: (s, env) => ({ ...s, phase: 6, hetero: env.params.hetero !== false }),
  },
  {
    id: 'granice', title: 'Granice wyrównania', controls: ['granica'],
    what: (s) => {
      const r = resOf(s);
      const head = 'Wyrównanie działa tylko dla cech zmierzonych, sprzed zmiany i występujących w obu okresach.';
      const body = s.limit === 'nowa'
        ? `Teraz ${fmtPct(NEW_SHARE)} sesji „po” ma nową klasę sprzętu, której przed buildem nie było. Brakuje [[nakładanie się grup|nakładania się grup]] (overlap): przeliczenie na skład przed pomija te sesje (${signedMs(r.restd)}), ważenie dostaje dla nich szansę 1, czyli wagę przed 1 / (1 − 1) — dzielenie przez zero, a ${fmtInt(r.unmatched)} sesji „po” nie ma pary.`
        : s.limit === 'ultra'
          ? `Teraz część graczy ma cechę ultra, której nie zapisujemy (przed ${fmtPct(ULTRA_BEFORE)}, po ${fmtPct(ULTRA_AFTER)} sesji, +${fmtNum(ULTRA_MS)} ms). Każda klasa występuje w obu tygodniach, więc jest [[nakładanie się grup]] (overlap), ale ultra nie ma w tabeli: przeliczenie daje ${signedMs(r.restd)}, ważenie ${signedMs(r.ipw)}, a build dalej daje ${signedMs(r.truth.przed)}.`
          : `Przełącznik ustawiony na „bez kłopotu”: sprzęt to jedyna cecha, która różni tygodnie, a każda klasa występuje przed i po — to [[nakładanie się grup]] (overlap). Przeliczenie daje ${signedMs(r.restd)}, ważenie ${signedMs(r.ipw)}.`;
      return `${head} ${body} Warunek „sprzed zmiany” pokazuje pułapka z przycięciami: nie wyrównuj [[pośrednik|pośredników]] (lekcja 11.5).`;
    },
    why: 'Każda technika zastępuje losowy przydział z lekcji 11.3 tylko w zakresie tego, co jest w tabeli. Czego nie zapisano albo czego brakuje w jednym z tygodni, tego nie wyrównasz.',
    formulas: (s) => {
      const r = resOf(s);
      if (s.limit === 'ultra') {
        const gap = r2(ULTRA_AFTER - ULTRA_BEFORE), base = r2(r.truth.przed);
        return [{ result: T('efekt z ukrytą cechą (w przybliżeniu)', base + gap * ULTRA_MS), expr: [T('efekt buildu', base), '+', T('przyrost udziału ultra', gap), '×', T('dodatek ultra [ms]', ULTRA_MS, 0)], note: 'Techniki pokazują tę liczbę zamiast efektu buildu, bo ultra nie ma w tabeli.' }];
      }
      if (s.limit === 'nowa') {
        const nNew = r.cells[3]?.nA ?? 0, nA = r.cells.reduce((a, c) => a + c.nA, 0);
        return [{ result: { label: 'pominięte przez przeliczenie', value: nNew / nA, text: fmtPct(nNew / nA) }, expr: [T('sesje nowej klasy', nNew, 0, 'k3'), '/', T('wszystkie sesje po', nA, 0, 'po')] }];
      }
      return [rawFormula(r)];
    },
    apply: (s, env) => {
      const limit = (['nowa', 'ultra', 'brak'].includes(String(env.params.granica)) ? env.params.granica : 'nowa') as Limit;
      return { ...s, phase: 7, limit, w2: worldOf(CFG_LIMIT[limit], env) };
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const r = resOf(s), raw = r2(r.meanA) - r2(r.meanB), adj = r2(r.restd ?? NaN);
      return `Z ${signedMs(raw)} build zrobił ${signedMs(adj)} (w każdej klasie sprzętu), a ${signedMs(raw - adj)} to nowy skład graczy z kampanii. Przeliczenie, warstwy i ważenie dają tu dokładnie tę samą liczbę, a pary — tę samą z dokładnością do losu doboru (${signedMs(r.pairs)}), bo efekt jest równy w klasach. Gdyby nie był, trzeba powiedzieć, dla jakiego składu liczymy.`;
    },
    why: 'Wynik jest wolny od zmiany składu sprzętu, ale nie od trendu, zdarzeń w tym tygodniu ani cech, których nie zapisujemy (lekcje 11.4, 11.8, 11.14).',
    formulas: (s) => {
      const r = resOf(s), raw = r2(r.meanA) - r2(r.meanB), adj = r2(r.restd ?? NaN);
      return [{ result: T('efekt surowy', raw), expr: [T('efekt buildu (wyrównany)', adj), '+', '(', T('część od składu', raw - adj), ')'] }];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.11', title: 'Po buildzie przyszło więcej mocnego sprzętu — ile z poprawy zrobił build?', part: 11, level: 'rdzeń', requires: ['1.14'], defaultSeed: DEFAULT_SEED_X,
  question: `Tydzień przed buildem ${BUILD} w Arenie grało ${fmtInt(N)} sesji (słaby / średni / mocny sprzęt: ${sharesTxt(SHARES_BEFORE)}), średni czas klatki ${fmtFixed(r2(M0.before), 2)} ms. Tydzień po — znów ${fmtInt(N)} sesji, ale po kampanii u producenta kart graficznych skład to ${sharesTxt(SHARES_AFTER)}, a średnia spadła do ${fmtFixed(r2(M0.after), 2)} ms. Zespół ogłasza „${fmtFixed(M0.raw, 2)} ms”. Ile z tego zrobił build, a ile sam nowy skład graczy — i jak to policzyć czterema sposobami, które spotkasz w narzędziach?`,
  params: [
    { id: 'hetero', label: 'Efekt zależny od sprzętu', help: `Włączony: ${effTxt(EFFECT_HETERO)}. Wyłączony: ${fmtNum(EFFECT)} ms w każdej klasie.`, kind: 'toggle', default: true },
    { id: 'granica', label: 'Granica wyrównania', kind: 'choice', default: 'nowa', options: [{ value: 'nowa', label: 'nowa klasa tylko po' }, { value: 'ultra', label: 'ukryta cecha ultra' }, { value: 'brak', label: 'bez kłopotu' }] },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
