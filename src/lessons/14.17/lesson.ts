import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ASK_MS, BLOCK, DEFAULT_SEED_X, FPS, GRID_EXCESS, LEVELS, N_FRAMES, PER, REQUIRED, SIGMA_TRUE, STREAM_BLOCKS, STREAM_BOOT, STREAM_REC, TAIL_RATE, THRESHOLD, THRESHOLD_HIGH, XI_TRUE,
  bellOf, bellPerMillion, blockFit, countAbove, excessPoints, expOdds, expPerMillion, expSigma, fitTail, generate, intervalOf, levelOf, longest, meanExcessTheory, oddsPieces, perMillion,
  round, stepNo, truePerMillion,
  type BlockResult, type Boot, type ExcessPoint, type Recording, type TailFit,
} from './model';
import { NO_LAYERS, perText, sceneOf, type Layers, type SceneData } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** phase = ile kroków wykonano (0…7); reszta pól wypełnia się w kolejnych krokach. */
export interface State {
  phase: number;
  rec: Recording;
  fit: TailFit | null;
  excess: ExcessPoint[] | null;
  boot: Boot | null;
  gev: BlockResult | null;
}

const fx = (x: number, d = 1): string => fmtFixed(x, d);
const cnt = (n: number): string => fmtCount(n, 'klatka', 'klatki', 'klatek');
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const sig = (x: number): string => fmtNum(x, 8);
const PER_FRAME = PER / N_FRAMES;

const setup = (env: Env): State => ({ phase: 0, rec: generate(N_FRAMES, env.rng(STREAM_REC), XI_TRUE, SIGMA_TRUE), fit: null, excess: null, boot: null, gev: null });

// ───────────────────────────── widok ─────────────────────────────

function rowsOf(s: State): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  if (s.phase >= 1) rows.push([`ponad ${ASK_MS} ms w nagraniu`, cnt(countAbove(s.rec, ASK_MS))]);
  if (s.phase >= 2) rows.push(['próg', `${fmtInt(THRESHOLD)} ms`], ['przekroczeń', fmtInt(countAbove(s.rec, THRESHOLD))]);
  if (s.phase >= 4 && s.fit) rows.push(['kształt ξ', fx(s.fit.xi, 3)], ['skala σ', `${fx(s.fit.sigma, 2)} ms`], [`na milion ponad ${ASK_MS} ms`, fx(perMillion(s.fit, ASK_MS), 1)]);
  if (s.phase >= 6 && s.boot) rows.push(['przedział 95%', `${fx(s.boot.lower, 1)} – ${fx(s.boot.upper, 1)}`]);
  return rows;
}
const captions = [
  'Histogram: ile klatek ma dany czas. Skala pionowa logarytmiczna.',
  'Każda kropka to jedna klatka. Kropki kończą się na najdłuższej klatce.',
  'Pomarańczowe klatki leżą ponad progiem.',
  'Średnia nadwyżka ponad próg, z wąsami 95%.',
  'Pomarańczowa krzywa: model ogona. Linia przerywana: poza zakresem nagrania.',
  'Ten sam punkt trzema ogonami. Przełącznik „Ogon” pod sceną.',
  'Pas: środkowe 95% wyników z przelosowań. Kropki: raz na N klatek.',
  'Przedział obejmuje wymaganie albo nie. Od tego zależy wniosek.',
];
function dataOf(s: State): SceneData {
  return {
    rec: s.rec, threshold: THRESHOLD, ask: ASK_MS, fit: s.fit, excess: s.excess, boot: s.boot,
    expSigma: s.phase >= 5 && s.fit ? expSigma(s.rec, THRESHOLD) : null, bell: s.phase >= 5 ? bellOf(s.rec) : null,
    truth: null, gev: s.gev, reps: null, rows: rowsOf(s),
  };
}
function layersOf(s: State, env: Env): Layers {
  const p = s.phase, tail = String(env.params.tail);
  return {
    ...NO_LAYERS, split: p >= 2, emp: p >= 1, thr: p >= 2, excess: p === 3, model: p >= 4, band: p >= 6, levels: p >= 6, requirement: p >= 7, ask: p >= 1,
    alt: p === 5 && (tail === 'wykladniczy' || tail === 'dzwon') ? tail : null,
  };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(dataOf(s), layersOf(s, env), captions[s.phase]);

// ───────────────────────────── wzory ─────────────────────────────

const parts = (f: TailFit, x: number): { base: FormulaTerm; odds: FormulaTerm } => {
  const o = oddsPieces(f, x);
  return { base: term('podstawa', o.base, fx(o.base, 3)), odds: term('ile razy rzadziej ponad progiem', o.odds, fx(o.odds, 2)) };
};
/** „Przekroczenia progu na milion klatek / ile razy rzadziej = klatek ponad x na milion". */
function perMillionFormula(f: TailFit, x: number, oddsTerm: FormulaTerm, label = `klatek ponad ${fmtInt(x)} ms na milion`, value = perMillion(f, x)): LiveFormula {
  const K = Math.round(f.rate * PER);
  return { result: term(label, value, fx(value, 1)), expr: [term('przekroczeń progu na milion klatek', K, fmtInt(K), 'przekroczenia'), '/', oddsTerm] };
}
function paretoFormulas(f: TailFit, x: number): LiveFormula[] {
  const o = oddsPieces(f, x), p = parts(f, x);
  const powerFormula: LiveFormula = o.exp
    ? { result: p.odds, expr: ['e do potęgi', term('(czas − próg) / skala σ', o.base, fx(o.base, 3))], note: 'e to stała 2,718…: podstawa logarytmu naturalnego.' }
    : { result: p.odds, expr: [p.base, 'do potęgi', term('1 / ξ', o.power, fx(o.power, 3))] };
  const out: LiveFormula[] = [];
  if (!o.exp) out.push({ result: p.base, expr: ['1', '+', term('kształt ξ', f.xi, fx(f.xi, 3)), '×', term('(czas − próg) [ms]', x - f.threshold, fmtInt(x - f.threshold)), '/', term('skala σ [ms]', f.sigma, fx(f.sigma, 2))] });
  out.push(powerFormula, perMillionFormula(f, x, p.odds));
  return out;
}

const compare = (a: number, b: number): string => {
  const r = a / b;
  if (r >= 1.5) return `${krotnie(r, 0)} za mało`;
  if (r <= 1 / 1.5) return `${krotnie(1 / r, 0)} za dużo`;
  return 'niewiele inaczej';
};

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_COUNT = '14.17-p-zliczenie';
const predictCount: PredictTask = {
  kind: 'predykcja', id: PREDICT_COUNT, title: 'co mówi samo zliczenie',
  prompt: `Wydawca pyta o klatki dłuższe niż ${ASK_MS} ms na ${fmtInt(PER)} klatek. Zespół zliczył takie klatki w nagraniu ${fmtInt(N_FRAMES)} klatek i przeliczył wynik na milion. **Co z samego zliczenia wynika o liczbie takich przycięć na milion klatek?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'zliczenie', text: 'Tyle, ile daje przeliczenie zliczonych klatek na milion. Jeśli w nagraniu nie ma takiej klatki, to zero.' },
      { id: 'zapas', text: `Mniej niż ${fmtInt(REQUIRED)} na milion: takich klatek jest w nagraniu tak mało, że wymaganie jest spełnione z zapasem.` },
      { id: 'nie-da-sie', text: `Z samego zliczenia nie da się tego rozstrzygnąć: garstka klatek na ${fmtInt(N_FRAMES)} (albo żadna) pasuje do bardzo różnych wartości na milion.` },
    ],
  },
  hints: [
    'Spytaj, czy kolejne nagranie tego samego buildu dałoby dokładnie ten sam wynik.',
    'Zdarzenie, które trafia się średnio raz na kilkadziesiąt tysięcy klatek, w jednym nagraniu bywa raz, a bywa wcale.',
    `${fmtInt(PER)} / ${fmtInt(N_FRAMES)} = ${fmtInt(PER_FRAME)}: każda klatka w nagraniu to ${fmtInt(PER_FRAME)} na milion. Zero klatek daje 0, jedna ${fmtInt(PER_FRAME)}, dwie ${fmtInt(2 * PER_FRAME)}, a prawdziwa częstość może leżeć między tymi wartościami i wyżej.`,
  ],
  explanation: 'Zliczenie bardzo rzadkiego zdarzenia to jeden z wielu możliwych wyników. Przy tej samej prawdziwej częstości inne nagranie dałoby inną liczbę klatek, także zero. Dlatego „nie było, więc ich nie ma” jest błędem.',
  reveal: (answer, state) => {
    const s = state as State, n = countAbove(s.rec, ASK_MS), per = n * PER_FRAME;
    const text = `w tym nagraniu ${n === 0 ? 'nie ma takiej klatki' : `jest ${cnt(n)} ponad ${fmtInt(ASK_MS)} ms`}, czyli ${fmtInt(per)} na milion, ale to nie jest prawdziwa częstość`;
    if (answer === 'nie-da-sie') return { truthText: text, verdict: 'trafione', comment: `Dokładnie. Zliczenie ma rozdzielczość jednej klatki, czyli skoku o ${fmtInt(PER_FRAME)} na milion, więc rzadszych zdarzeń nie odróżni od zera.` };
    if (answer === 'zapas') return { truthText: text, verdict: 'daleko', comment: `Mała liczba klatek w nagraniu nie dowodzi małej częstości: przedział jest bardzo szeroki, a wymaganie leży w jego zasięgu. Policzymy go w krokach ${stepNo('gpd')}–${stepNo('poziom')}.` };
    return { truthText: text, verdict: 'daleko', comment: 'To właśnie błąd „w danych nie było, więc nie będzie”: zliczenie odpowiada tylko na pytanie o to jedno nagranie.' };
  },
  samples: { correct: 'nie-da-sie', wrong: 'zliczenie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  { id: 'brak', title: 'W danych tego nie ma', predict: predictCount,
    what: (s) => {
      const n = countAbove(s.rec, ASK_MS);
      return `Na wykresie u dołu każda kropka to jedna klatka nagrania. Poziomo jest jej czas, pionowo **szansa przekroczenia**: jaki odsetek klatek jest nie krótszy od niej (skala pionowa jest [[skala logarytmiczna|logarytmiczna]]: kolejna kreska to dziesięć razy rzadziej). Kropki kończą się na najdłuższej klatce nagrania: ${fx(longest(s.rec), 1)} ms. Ponad ${fmtInt(ASK_MS)} ms ${n === 0 ? 'nie ma żadnej klatki' : `jest ${cnt(n)}`}.`;
    },
    why: (s) => {
      const n = countAbove(s.rec, ASK_MS);
      return `Zliczenie daje ${fmtInt(n * PER_FRAME)} na milion klatek, ale każda klatka więcej to skok o ${fmtInt(PER_FRAME)}, więc różnic mniejszych niż ${fmtInt(PER_FRAME)} na milion nagranie nie widzi. Poziomy typu „raz na milion” leżą poza danymi i trzeba je wyliczyć z modelu ogona.`;
    },
    formulas: (s) => {
      const n = countAbove(s.rec, ASK_MS);
      return [{ result: term('na milion ze zliczenia', n * PER_FRAME, fmtInt(n * PER_FRAME)), expr: [term(`klatek ponad ${fmtInt(ASK_MS)} ms`, n, fmtInt(n)), '×', term('na milion za każdą klatkę', PER_FRAME, fmtInt(PER_FRAME))] }];
    },
    apply: (s) => ({ ...s, phase: 1 }) },
  { id: 'nadwyzki', title: 'Tylko nadwyżki ponad próg',
    what: (s) => {
      const c = countAbove(s.rec, THRESHOLD);
      return `Wybieramy próg ${fmtInt(THRESHOLD)} ms. Ponad nim jest ${cnt(c)}, pomarańczowe na obu wykresach. Udział klatek ponad próg to ich odsetek wśród wszystkich klatek: ${fmtInt(c)} / ${fmtInt(s.rec.n)} = ${fx(c / s.rec.n, 5)}. Dla każdej liczymy nadwyżkę: czas minus próg. Najdłuższa klatka ma ${fx(longest(s.rec), 1)} ms, więc jej nadwyżka to ${fx(round(longest(s.rec) - THRESHOLD, 1), 1)} ms. To [[przekroczenie progu]] (threshold exceedance, peaks over threshold).`;
    },
    why: 'O ogonie mówią tylko najdłuższe klatki. Ciało rozkładu, czyli klatki po kilkanaście milisekund, nic o nim nie wie, a często mu przeszkadza. Zostają same nadwyżki. Zanim zbudujemy z nich model, sprawdzimy w kroku ' + `${stepNo('prog')}, czy ten próg jest dobrze wybrany.`,
    formulas: (s) => {
      const c = countAbove(s.rec, THRESHOLD), L = longest(s.rec);
      return [
        { result: term('udział klatek ponad próg', c / s.rec.n, fx(c / s.rec.n, 5)), expr: [term('przekroczeń', c, fmtInt(c), 'przekroczenia'), '/', term('klatek w nagraniu', s.rec.n, fmtInt(s.rec.n))] },
        { result: term('największa nadwyżka [ms]', round(L - THRESHOLD, 1), fx(round(L - THRESHOLD, 1), 1)), expr: [term('najdłuższa klatka [ms]', L, fx(L, 1)), '−', term('próg [ms]', THRESHOLD, fmtInt(THRESHOLD), 'prog')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }) },
  { id: 'prog', title: 'Jak wybrać próg',
    what: (s) => {
      const pts = s.excess!, at = (u: number): ExcessPoint => pts.find((p) => p.threshold === u)!;
      return `Dla progów od ${fmtInt(GRID_EXCESS[0])} do ${fmtInt(GRID_EXCESS[GRID_EXCESS.length - 1])} ms liczymy średnią nadwyżkę: średnią z (czas − próg) wśród klatek ponad progiem. Przy ${fmtInt(THRESHOLD)} ms wychodzi ${fx(at(THRESHOLD).mean, 2)} ms, przy ${fmtInt(THRESHOLD_HIGH)} ms ${fx(at(THRESHOLD_HIGH).mean, 2)} ms (wąsy to przedział 95%). Gdyby znać prawdziwy ogon, byłoby to ${fx(meanExcessTheory(XI_TRUE, SIGMA_TRUE, THRESHOLD), 2)} ms i ${fx(meanExcessTheory(XI_TRUE, SIGMA_TRUE, THRESHOLD_HIGH), 2)} ms.`;
    },
    why: (s) => {
      const pts = s.excess!, at = (u: number): ExcessPoint => pts.find((p) => p.threshold === u)!, lo = GRID_EXCESS[0];
      return `Od ok. ${fmtInt(THRESHOLD)} ms punkty układają się mniej więcej wzdłuż prostej, a to znak, że od tego progu ogon zachowuje się jak rozkład z kroku ${stepNo('gpd')}. Poniżej ${fmtInt(THRESHOLD)} ms jest inaczej: przy ${fmtInt(lo)} ms średnia nadwyżka wynosi ${fx(at(lo).mean, 2)} ms, przy ${fmtInt(THRESHOLD)} ms ${fx(at(THRESHOLD).mean, 2)} ms. Przycięcia zaczynają się dopiero od ${fmtInt(THRESHOLD)} ms, więc przy niższym progu każde dostaje dodatkowo pustą przerwę między ciałem a ogonem, a do tego wpada garstka zwykłych klatek z ciała. Taki próg miesza ciało z ogonem. Za wysoki próg zostawia za mało klatek i wąsy się rozjeżdżają. Zostajemy przy ${fmtInt(THRESHOLD)} ms.`;
    },
    formulas: (s) => {
      const p = s.excess!.find((q) => q.threshold === THRESHOLD)!, sum = round(p.mean * p.count, 2);
      return [{ result: term(`średnia nadwyżka ponad ${fmtInt(THRESHOLD)} ms [ms]`, sum / p.count, fx(sum / p.count, 2)), expr: [term('suma nadwyżek [ms]', sum, fx(sum, 2)), '/', term('przekroczeń', p.count, fmtInt(p.count), 'przekroczenia')] }];
    },
    apply: (s) => ({ ...s, phase: 3, excess: excessPoints(s.rec, GRID_EXCESS) }) },
  { id: 'gpd', title: 'Rozkład uogólniony Pareto',
    what: (s) => {
      const f = s.fit!, n = countAbove(s.rec, ASK_MS), pm = perMillion(f, ASK_MS);
      return `Do ${fmtInt(f.count)} nadwyżek dopasowujemy [[rozkład uogólniony Pareto]] (generalized Pareto distribution) [[estymator największej wiarygodności|metodą największej wiarygodności]]. Wychodzi **kształt ξ = ${fx(f.xi, 3)}** (grecka litera ksi; im większy, tym wolniej maleje szansa na długie klatki, jak w [[prawo potęgowe|prawie potęgowym]]) i **skala σ = ${fx(f.sigma, 2)} ms** (im większa, tym większe nadwyżki). Pomarańczowa krzywa na wykresie to ten model, przerywana część leży poza zakresem nagrania. Dla ${fmtInt(ASK_MS)} ms daje **${fx(pm, 1)} na milion klatek**, a samo zliczenie dawało ${fmtInt(n * PER_FRAME)}.`;
    },
    why: `Ten sam kształt ogona pasuje do przekroczeń niemal każdego rozkładu, więc wolno go przedłużyć poza dane, ale ostrożnie. W tym świecie prawdziwy ogon ma kształt ${fx(XI_TRUE, 1)} i skalę ${fmtInt(SIGMA_TRUE)} ms, więc ${fmtInt(TAIL_RATE * PER)} przycięć na milion klatek dzieli się przez to, ile razy klatka ponad ${fmtInt(ASK_MS)} ms jest rzadsza od klatki ponad próg: ${fmtInt(TAIL_RATE * PER)} / ${fmtInt(Math.round(oddsPieces({ threshold: THRESHOLD, xi: XI_TRUE, sigma: SIGMA_TRUE }, ASK_MS).odds))} = ${fx(truePerMillion(XI_TRUE, SIGMA_TRUE, ASK_MS), 1)} na milion. Model z nagrania ma przybliżyć tę liczbę, nie znając jej.`,
    formulas: (s) => paretoFormulas(s.fit!, ASK_MS),
    apply: (s) => ({ ...s, phase: 4, fit: fitTail(s.rec, THRESHOLD) }) },
  { id: 'dzwon', title: 'Dzwon i wykładniczy kłamią', controls: ['tail'],
    what: (s) => {
      const f = s.fit!, sg = expSigma(s.rec, THRESHOLD), b = bellOf(s.rec), pm = perMillion(f, ASK_MS), em = expPerMillion(f, sg, ASK_MS), bm = perText(bellPerMillion(b, ASK_MS));
      return `W punkcie ${fmtInt(ASK_MS)} ms porównujemy trzy ogony dopasowane do tych samych klatek. Uogólniony Pareto: ${fx(pm, 1)} na milion. [[rozkład wykładniczy|Ogon wykładniczy]] (ξ = 0, skala równa średniej nadwyżce ${fx(sg, 2)} ms): ${perText(em)} na milion, czyli ${compare(pm, em)}. [[rozkład normalny|Dzwon]] dopasowany do wszystkich klatek (średnia ${fx(b.mean, 1)} ms, odchylenie standardowe ${fx(b.sd, 1)} ms, liczone przez liczbę klatek): ${bm} na milion. Przełącznik „Ogon” pod sceną wybiera, którą krzywą pokazać obok pomarańczowej.`;
    },
    why: (s) => {
      const f = s.fit!, r = perMillion(f, ASK_MS) / expPerMillion(f, expSigma(s.rec, THRESHOLD), ASK_MS);
      return `${r >= 1.5 ? `Pareto i wykładniczy dopasowano do tych samych nadwyżek, więc tam, gdzie leży większość nadwyżek (do ok. ${fmtInt(2 * THRESHOLD)} ms), prawie się pokrywają. Przy najdłuższych klatkach już się rozjeżdżają (w punkcie ${fmtInt(ASK_MS)} ms ${krotnie(r, 0)}), a za końcem nagrania różnią się o rzędy wielkości.` : 'W tym nagraniu kształt ogona wyszedł bliski zera, więc Pareto i wykładniczy dają podobny wynik. Przy cięższym ogonie rozjazd byłby duży.'} Dzwon słucha głównie ciała, które ma ${fmtPct(1 - TAIL_RATE, 1)} klatek, i mija się z kropkami ogona już dużo wcześniej. Gdy ogon jest ciężki, o odpowiedzi decyduje wybór kształtu, a nie liczba danych.`;
    },
    formulas: (s, env) => {
      const f = s.fit!, tail = String(env.params.tail);
      if (tail === 'wykladniczy') {
        const sg = expSigma(s.rec, THRESHOLD), z = round((ASK_MS - f.threshold) / round(sg, 2), 3), o = expOdds(f, sg, ASK_MS), em = expPerMillion(f, sg, ASK_MS);
        const pmf = perMillionFormula(f, ASK_MS, term('ile razy rzadziej (wykładniczy)', o, fx(o, 2)), `ogon wykładniczy: klatek ponad ${fmtInt(ASK_MS)} ms na milion`, em);
        return [
          { result: term('(czas − próg) / średnia nadwyżka', z, fx(z, 3)), expr: [term('(czas − próg) [ms]', ASK_MS - f.threshold, fmtInt(ASK_MS - f.threshold)), '/', term('średnia nadwyżka [ms]', sg, fx(sg, 2))] },
          { result: term('ile razy rzadziej (wykładniczy)', o, fx(o, 2)), expr: ['e do potęgi', term('(czas − próg) / średnia nadwyżka', z, fx(z, 3))], note: 'e to stała 2,718…: podstawa logarytmu naturalnego.' },
          { ...pmf, result: { ...pmf.result, text: fx(em, em < 10 ? 2 : 1) } },
        ];
      }
      if (tail === 'dzwon') {
        const b = bellOf(s.rec), mean = round(b.mean, 1), sd = round(b.sd, 1), diff = round(ASK_MS - mean, 1), zs = round(diff / sd, 1);
        return [{ result: term('odległość od średniej w odchyleniach', zs, fx(zs, 1)), expr: [term('czas − średnia [ms]', diff, fx(diff, 1)), '/', term('odchylenie standardowe [ms]', sd, fx(sd, 1))] }];
      }
      return [perMillionFormula(f, ASK_MS, parts(f, ASK_MS).odds)];
    },
    apply: (s) => ({ ...s, phase: 5 }) },
  { id: 'poziom', title: '„Raz na N klatek” i niepewność',
    what: (s) => {
      const f = s.fit!, b = s.boot!, g = s.gev, lv = LEVELS.map((N) => levelOf(f, N)!.level);
      const gev = g ? ` Dla porównania [[maksimum z bloku|maksima z bloków]] (block maximum): ${fmtCount(g.blocks, 'blok', 'bloki', 'bloków')} po ${fmtInt(BLOCK)} klatek daje dla poziomu raz na milion ${fx(g.level, 1)} ms, a model z progu ${fx(lv[2], 1)} ms.` : '';
      return `Odwracamy pytanie: jaki czas zdarza się raz na N klatek? To [[poziom zwrotu]] (return level): raz na ${fmtInt(LEVELS[0])} klatek ${fx(lv[0], 1)} ms, raz na ${fmtInt(LEVELS[1])} ${fx(lv[1], 1)} ms, raz na milion ${fx(lv[2], 1)} ms (kropki na krzywej). Pas na wykresie to wynik [[bootstrap|bootstrapu]]: ${b.method === 'bootstrap' ? `${fmtCount(b.resamples, 'raz', 'razy', 'razy')} przelosowaliśmy nadwyżki ze zwracaniem (z losową liczbą przekroczeń)` : 'wylosowaliśmy parametry z przybliżenia normalnego'}, dopasowaliśmy ogon od nowa i policzyliśmy klatki ponad ${fmtInt(ASK_MS)} ms na milion. Środkowe 95% wyników to od ${fx(b.lower, 1)} do ${fx(b.upper, 1)} na milion klatek.${gev}`;
    },
    why: 'Im dalej od danych, tym szerszy przedział: pas rozszerza się za końcem nagrania. Maksima z bloków to druga droga do tego samego poziomu. Zgoda dwóch dróg dodaje wiary, a duża różnica przy kilkudziesięciu maksimach pokazuje, ile waży mała próba.',
    formulas: (s) => {
      const f = s.fit!, N = LEVELS[0], lv = levelOf(f, N)!;
      return [
        { result: term('udział × N', lv.udzialN, fx(lv.udzialN, 1)), expr: [term('udział klatek ponad próg', f.rate, fx(f.rate, 5)), '×', term('N: raz na tyle klatek', N, fmtInt(N))] },
        lv.expForm
          ? { result: term('ln(udział × N)', lv.b, fx(lv.b, 3)), expr: ['ln', term('udział × N', lv.udzialN, fx(lv.udzialN, 1))], note: 'ln to logarytm naturalny.' }
          : { result: term('czynnik', lv.b, sig(lv.b)), expr: ['(', term('udział × N', lv.udzialN, fx(lv.udzialN, 1)), 'do potęgi', term('kształt ξ', f.xi, fx(f.xi, 3)), ')', '−', '1'] },
        { result: term(`poziom raz na ${fmtInt(N)} klatek [ms]`, lv.level, fx(lv.level, 1)), expr: [term('próg [ms]', f.threshold, fmtInt(f.threshold), 'prog'), '+', term(lv.expForm ? 'skala σ [ms]' : 'σ / ξ [ms]', lv.a, sig(lv.a)), '×', term(lv.expForm ? 'ln(udział × N)' : 'czynnik', lv.b, lv.expForm ? fx(lv.b, 3) : sig(lv.b))] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 6, boot: intervalOf(s.rec, s.fit!, ASK_MS, env.rng(STREAM_BOOT)), gev: blockFit(s.rec, BLOCK, env.rng(STREAM_BLOCKS)) }) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const f = s.fit!, b = s.boot!, pm = perMillion(f, ASK_MS);
      const verdict = b.upper <= REQUIRED ? `**spełnione**: cały przedział leży poniżej ${fmtInt(REQUIRED)}`
        : b.lower > REQUIRED ? `**niespełnione**: cały przedział leży powyżej ${fmtInt(REQUIRED)}`
        : `**${pm <= REQUIRED ? 'najpewniej spełnione' : 'najpewniej niespełnione'}, ale nie wykazane**: przedział obejmuje ${fmtInt(REQUIRED)}`;
      return `Oczekujemy ok. **${fx(pm, 1)} przycięć dłuższych niż ${fmtInt(ASK_MS)} ms na milion klatek**, przedział 95% od ${fx(b.lower, 1)} do ${fx(b.upper, 1)} (szerokość: ${fx(b.upper, 1)} − ${fx(b.lower, 1)} = ${fx(round(round(b.upper, 1) - round(b.lower, 1), 1), 1)}). Wymaganie „nie więcej niż ${fmtInt(REQUIRED)} na milion” jest ${verdict}. Do raportu idą: oszacowanie, przedział, próg ${fmtInt(THRESHOLD)} ms i kształt ogona ${fx(f.xi, 3)}. Zdanie „0, bo nie było” do raportu się nie nadaje.`;
    },
    why: (s) => `${s.boot!.lower <= REQUIRED && s.boot!.upper >= REQUIRED ? 'Żeby rozstrzygnąć, potrzeba dłuższego nagrania (przedział zwęża się z liczbą przekroczeń, nie z liczbą klatek) albo poprawki, która przesunie ogon. ' : ''}Raport z samym zerem udawałby pewność, której dane nie dają. Najdłuższa klatka nagrania ma ${fx(longest(s.rec), 1)} ms, a poziom raz na milion klatek leży aż przy ${fx(levelOf(s.fit!, LEVELS[2])!.level, 1)} ms, daleko poza danymi: tam pas niepewności na wykresie jest najszerszy.`,
    formulas: (s) => {
      const hi = round(s.boot!.upper, 1), lo = round(s.boot!.lower, 1), w = round(hi - lo, 1);
      return [{ result: term('szerokość przedziału', w, fx(w, 1)), expr: [term('górna granica', hi, fx(hi, 1)), '−', term('dolna granica', lo, fx(lo, 1))] }];
    },
    apply: (s) => ({ ...s, phase: 7 }) },
];

const lesson: Lesson<State> = {
  id: '14.17', title: `W nagraniu prawie nie ma klatek powyżej ${ASK_MS} ms. Ile ich będzie w milionie?`, part: 14, level: 'pogłębienie', requires: ['3.13', '6.7'], defaultSeed: DEFAULT_SEED_X,
  question: (s) => {
    const n = countAbove(s.rec, ASK_MS);
    return `Przed wydaniem buildu 1.8 zespół nagrał w Tunelu **${fmtInt(N_FRAMES)} klatek** (ok. ${fmtCount(Math.round(N_FRAMES / FPS / 60), 'minuta', 'minuty', 'minut')} przy ${fmtInt(FPS)} klatkach na sekundę). Wymaganie wydawcy: „[[przycięcie|przycięcia]] **powyżej ${fmtInt(ASK_MS)} ms** — nie więcej niż ${fmtInt(REQUIRED)} na milion klatek”. W nagraniu jest ${cnt(countAbove(s.rec, THRESHOLD))} dłuższych niż ${fmtInt(THRESHOLD)} ms, najdłuższa ma ${fx(longest(s.rec), 1)} ms, a powyżej ${fmtInt(ASK_MS)} ms ${n === 0 ? 'nie ma ani jednej' : `jest ${cnt(n)}`}. Ile takich przycięć będzie na milion klatek, z przedziałem, i czy wymaganie jest spełnione?`;
  },
  params: [{ id: 'tail', label: 'Ogon', help: 'Którą krzywą pokazać obok pomarańczowej: wykładniczą albo dzwon.', kind: 'choice', default: 'wykladniczy', options: [
    { value: 'pareto', label: 'tylko uogólniony Pareto' }, { value: 'wykladniczy', label: 'wykładniczy' }, { value: 'dzwon', label: 'dzwon' }] }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
