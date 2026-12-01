/**
 * Lekcja 7.4 — Jednostronnie czy dwustronnie. Stan, kroki, widok.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { ease } from '../../engine/anim';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA,
  BUILD_74,
  DEFAULT_SEED_74,
  EXPERIMENTS,
  PER_GROUP,
  POWER_EFFECT,
  RESAMPLES,
  SD_TRUTH,
  STREAM_SIM,
  type Data,
  type Shuffles,
  type Sim,
  type Variant,
  alarms,
  bands,
  boundary,
  countFor,
  counts,
  drawData,
  isAlarm,
  isVariant,
  power,
  powerParts,
  pFor,
  seShown,
  seTruth,
  shownMeans,
  shuffle,
  simulate,
  spreadOf,
  stepNo,
  zShown,
} from './model';
import { L_STEPS, type SceneOpts, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  data: Data;
  t: Shuffles;
  sim: Sim | null;
}

export const VARIANT_LABEL: Record<Variant, string> = {
  two: 'inaczej (dwustronny)',
  less: 'szybciej (jednostronny, lewy ogon)',
  greater: 'wolniej (jednostronny, prawy ogon)',
};
export const variantParam: ParamDef = {
  id: 'wariant',
  label: 'Wariant testu',
  kind: 'choice',
  default: 'two',
  options: (['two', 'less', 'greater'] as const).map((v) => ({ value: v, label: VARIANT_LABEL[v] })),
};
const variantOf = (env: Env): Variant => (isVariant(env.params.wariant) ? env.params.wariant : 'two');

const B2 = boundary(ALPHA, true);
const B1 = boundary(ALPHA, false);
const SE = seShown(PER_GROUP);
const p3 = (p: number): string => fmtFixed(p, 3);
const r3 = (p: number): number => Math.round(p * 1000) / 1000;
const ms = (x: number): string => `${fmtSigned(x, 2)} ms`;
const verdict = (p: number): string => (p < ALPHA ? '„istotne”' : '„nieistotne”');
const diffOf = (s: State): number => shownMeans(s.data).diff;

// ───────────────────────────── widok ─────────────────────────────

function shuffleHist(s: State, variant: Variant | null, at: number, grow = 1): SceneOpts['hist'] {
  const { diffs, tolerance } = s.t;
  return { values: diffs, hit: variant ? (i) => counts(diffs[i], variant, at, tolerance) : () => false, scaleN: RESAMPLES, sd: spreadOf(diffs), bell: true, grow, what: 'tasowania' };
}

function simScene(sim: Sim, k: number): SceneSpec {
  const a = alarms(sim, 'chosen', ALPHA, k);
  return sceneOf(L_STEPS, {
    hist: { values: sim.diff, k, hit: (i) => isAlarm(sim.z[i], 'chosen'), scaleN: EXPERIMENTS, sd: seTruth(PER_GROUP), bell: true, what: 'eksperymenty' },
    bands: { left: -B1, right: B1 },
    caption: `Każdy klocek to jeden eksperyment bez efektu (${fmtInt(k)} z ${fmtInt(EXPERIMENTS)}). Świecą fałszywe alarmy testu jednostronnego w stronę znaku wyniku: ${fmtInt(a.total)}.`,
  });
}

function view(s: State, env: Env): SceneSpec {
  const d = diffOf(s);
  const obs = s.t.observed;
  const marker = { at: d, text: `wynik: ${ms(d)}` };
  switch (s.phase) {
    case 0:
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, null, obs, 0), caption: 'Sesje Areny przed i po wdrożeniu buildu. Histogram tasowań pojawi się w kroku 1.' });
    case 1:
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, null, obs), marker, caption: `Histogram ${fmtInt(RESAMPLES)} tasowań: różnice, jakie daje sam przypadek. Fioletowa kreska to wynik z danych.` });
    case 2:
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, 'two', obs), bands: bands('two', ALPHA), marker, caption: 'Dwa pasy obszaru odrzucenia. Świecą tasowania co najmniej tak dalekie od zera jak wynik, po obu stronach.' });
    case 3:
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, 'less', obs), bands: bands('less', ALPHA), marker, caption: 'Jeden pas po lewej. Świecą tylko tasowania z różnicą nie większą niż wynik.' });
    case 4:
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, 'less', -obs), bands: bands('less', ALPHA), marker: { at: -d, text: `wynik odwrócony: ${ms(-d)}` }, caption: 'Wynik odwrócony na drugą stronę. Test „czy szybciej” liczy wszystko, co leży na lewo od znacznika.' });
    case 5: {
      const v = variantOf(env);
      return sceneOf(L_STEPS, {
        bells: { se: seTruth(PER_GROUP), effect: POWER_EFFECT, variant: v, alpha: ALPHA, bands: bands(v, ALPHA) },
        caption: `Wariant „${VARIANT_LABEL[v]}”. Zamalowane części dzwonów efektu to moc: szansa alarmu, gdy efekt jest prawdziwy.`,
      });
    }
    case 6:
    case 7:
      return simScene(s.sim!, EXPERIMENTS);
    default: {
      return sceneOf(L_STEPS, { rows: s.data, hist: shuffleHist(s, 'two', obs), bands: bands('two', ALPHA), marker, ci: [d - B2, d + B2], caption: 'Test dwustronny, jak wymaga pytanie. Pomarańczowy odcinek u góry to przedział 95%.' });
    }
  }
}

// ───────────────────────────── wzory ─────────────────────────────

function pFormula(s: State, variant: Variant, at: number, label: string, countLabel: string): LiveFormula {
  const k = countFor(s.t, variant, at);
  const p = pFor(s.t, variant, at);
  return {
    result: { label, value: p, text: p3(p), tag: 'skrajne' },
    expr: ['(', { label: countLabel, value: k, text: fmtInt(k), tag: 'skrajne' }, '+', '1', ')', '/', '(', { label: 'liczba tasowań', value: RESAMPLES, text: fmtInt(RESAMPLES), tag: 'tasowania' }, '+', '1', ')'],
  };
}

function boundaryFormula(twoSided: boolean): LiveFormula {
  const z = zShown(ALPHA, twoSided);
  const b = boundary(ALPHA, twoSided);
  return {
    result: { label: twoSided ? 'granica dwustronna (ms)' : 'granica jednostronna (ms)', value: b, text: fmtFixed(b, 2), tag: 'granica' },
    expr: [{ label: twoSided ? 'mnożnik dwustronny' : 'mnożnik jednostronny', value: z, text: fmtNum(z, 3) }, '×', { label: 'błąd standardowy różnicy (ms)', value: SE, text: fmtFixed(SE, 3) }],
    note: `Z dzwonu dla świata Areny: rozrzut sesji ${fmtFixed(SD_TRUTH, 2)} ms, ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji. ${twoSided ? `Po ${fmtPct(ALPHA / 2, 1)} w każdym ogonie.` : `Całe ${fmtPct(ALPHA)} w jednym ogonie.`}`,
  };
}

function powerFormula(effect: number, v: Variant): LiveFormula {
  const se = seTruth(PER_GROUP);
  const [l, r] = powerParts(effect, se, ALPHA, v);
  return {
    result: { label: `moc dla efektu ${fmtSigned(effect, 1)} ms`, value: l + r, text: fmtPct(l + r), tag: 'moc' },
    expr: [{ label: 'część dzwonu efektu w lewym pasie', value: l, text: fmtPct(l), tag: 'moc' }, '+', { label: 'część dzwonu efektu w prawym pasie', value: r, text: fmtPct(r), tag: 'moc' }],
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_FLIP = '7.4-p-odwrotnie';
const predictFlip: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_FLIP,
  title: 'wynik w drugą stronę',
  prompt: 'Build wyszedł o tyle samo milisekund *wolniejszy*, ile w danych był szybszy. **Ile wynosi p testu jednostronnego „czy szybciej”?**',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'tyle samo co p jednostronne z kroku 3' },
      { id: 'b', text: 'tyle co p dwustronne z kroku 2' },
      { id: 'c', text: '1 − (p jednostronne z kroku 3)' },
      { id: 'd', text: '0,5' },
    ],
  },
  hints: ['Test „czy szybciej” zawsze liczy tasowania po lewej stronie wyniku.', 'Gdzie teraz stoi wynik i co leży na lewo od niego?', 'Na lewo od wyniku odwróconego leży prawie cały histogram poza prawym ogonem, czyli 1 − p jednostronne.'],
  explanation: 'Test „czy szybciej” liczy tasowania z różnicą nie większą niż wynik. Gdy wynik leży po prawej, prawie wszystkie tasowania są od niego mniejsze, więc p jest bliskie 1.',
  reveal: (answer, state) => {
    const s = state as State;
    const p = pFor(s.t, 'less', -s.t.observed);
    const truthText = `p = ${p3(p)}`;
    if (answer === 'c') {
      const p1 = r3(pFor(s.t, 'less'));
      const same = p3(p) === p3(1 - p1);
      return { truthText, verdict: 'trafione', comment: `Tak: test patrzy tylko w lewo, a wynik wylądował po prawej. 1 − ${p3(p1)} = ${p3(1 - p1)}, a z tasowań wyszło ${p3(p)}: ${same ? 'tyle samo' : 'prawie to samo, bo histogram jest prawie symetryczny'}.` };
    }
    if (answer === 'a') return { truthText, verdict: 'daleko', comment: 'Kusi symetria, ale test jednostronny nie jest symetryczny: liczy tylko lewy ogon, a wynik stoi teraz po prawej.' };
    if (answer === 'b') return { truthText, verdict: 'daleko', comment: 'p dwustronne liczy oba ogony; test „czy szybciej” liczy wszystko na lewo od wyniku — prawie cały histogram.' };
    return { truthText, verdict: 'daleko', comment: 'Połowa wyszłaby dla wyniku równego zeru. Wynik leży daleko po prawej, więc na lewo od niego jest prawie wszystko.' };
  },
  samples: { correct: 'c', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const setup = (env: Env): State => {
  const data = drawData(env);
  return { phase: 0, data, t: shuffle(data, env), sim: null };
};

const steps: Array<Step<State>> = [
  {
    id: 'pytania',
    title: 'Dwa pytania z 7.1',
    what: (s) => {
      const m = shownMeans(s.data);
      return `Na górze ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po; kreski to średnie. Różnica „po − przed” w tym losowaniu: ${fmtFixed(m.after, 2)} − ${fmtFixed(m.before, 2)} = ${fmtFixed(m.diff, 2)} ms. Pod spodem histogram ${fmtInt(RESAMPLES)} tasowań, jak w lekcji 7.1: takie różnice daje sam przypadek, gdy etykiety „przed/po” nic nie znaczą. Cienka krzywa to dzwon, który ten histogram przybliża.\n\nDo tego wyniku pasują dwa różne pytania z kroku 7 lekcji 7.1: „czy jest *inaczej*?” i „czy jest *lepiej*?”.`;
    },
    why: `Wybór między [[test dwustronny|testem dwustronnym]] a [[test jednostronny|testem jednostronnym]] to treść pytania, nie szczegół techniczny. Kroki ${stepNo('dwustronnie')} i ${stepNo('jednostronnie')} zadają oba pytania tym samym danym.`,
    formulas: (s) => {
      const m = shownMeans(s.data);
      return [{ result: { label: 'różnica (ms)', value: m.diff, text: fmtFixed(m.diff, 2), tag: 'wynik' }, expr: [{ label: 'średnia „po” (ms)', value: m.after, text: fmtFixed(m.after, 2), tag: 'po' }, '−', { label: 'średnia „przed” (ms)', value: m.before, text: fmtFixed(m.before, 2), tag: 'przed' }] }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 1.2,
      lead: 'Wpuszczamy tasowania na histogram.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(L_STEPS, { rows: next.data, hist: shuffleHist(next, null, next.t.observed, ease(t)), caption: 'Tasowania układają się w histogram.' })),
    },
  },
  {
    id: 'dwustronnie',
    title: 'Dwustronnie',
    what: (s) => {
      const d = diffOf(s);
      return `Pytanie „czy jest inaczej?”. Pod osią dwa pomarańczowe pasy: wyniki dalej niż ${fmtFixed(B2, 2)} ms od zera, w lewo albo w prawo. To [[obszar odrzucenia]] (rejection region): wszystkie wyniki, przy których test ogłasza alarm. Każdy pas leży pod skrajnym kawałkiem histogramu po jednej stronie — to tak zwany ogon (tail) histogramu tasowań.\n\nWynik ${ms(d)} ${Math.abs(d) < B2 ? 'leży między pasami' : 'wpada w pas'}. Świecą tasowania co najmniej tak dalekie od zera jak wynik, po obu stronach: z nich liczymy [[wartość p]].`;
    },
    why: (s) => {
      const p = pFor(s.t, 'two');
      return `Przy pytaniu „inaczej” niespodzianka w obie strony jest tak samo ważna, więc ${fmtPct(ALPHA)} szansy na [[fałszywy alarm]] dzielimy po równo na oba ogony. W tym losowaniu p dwustronne = ${p3(p)} ${p < ALPHA ? 'jest poniżej' : 'nie schodzi poniżej'} ${fmtNum(ALPHA)}.`;
    },
    formulas: (s) => [boundaryFormula(true), pFormula(s, 'two', s.t.observed, 'p dwustronne', 'tasowania co najmniej tak dalekie od zera')],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'jednostronnie',
    title: 'Jednostronnie „czy szybciej”',
    what: (s) => {
      const d = diffOf(s);
      return `Pytanie „czy jest szybciej?”. Całe ${fmtPct(ALPHA)} przechodzi na lewy ogon: jeden pas, granica ${ms(-B1)}. Wynik ${ms(d)} ${d <= -B1 ? 'leży za nią' : 'nie sięga granicy'}. Świecą tylko tasowania z różnicą nie większą niż wynik; prawy ogon przestał się liczyć.`;
    },
    why: (s) => {
      const p2 = pFor(s.t, 'two');
      const p1 = pFor(s.t, 'less');
      const differ = p2 < ALPHA !== p1 < ALPHA;
      return `${differ ? `Ten sam wynik, inne pytanie, inny werdykt: dwustronnie ${verdict(p2)}, jednostronnie ${verdict(p1)}.` : `Ten sam wynik, inne pytanie, inna liczba: p ${p3(p2)} kontra ${p3(p1)}. Przy innym wyniku mógłby się zmienić werdykt.`} Dlatego pytanie musi być ustalone, zanim zobaczymy wynik.`;
    },
    formulas: (s) => {
      const p2 = r3(pFor(s.t, 'two'));
      const p1 = pFor(s.t, 'less');
      return [
        boundaryFormula(false),
        pFormula(s, 'less', s.t.observed, 'p jednostronne „czy szybciej”', 'tasowania z różnicą ≤ wynik'),
        {
          result: { label: 'połowa p dwustronnego', value: p2 / 2, text: fmtNum(p2 / 2, 4) },
          expr: [{ label: 'p dwustronne', value: p2, text: p3(p2), tag: 'skrajne' }, '/', '2'],
          note: `Przy symetrycznym histogramie p jednostronne to mniej więcej połowa dwustronnego. Z tasowań wyszło ${p3(p1)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'odwrotnie',
    title: 'Wynik w drugą stronę',
    predict: predictFlip,
    what: (s) => {
      const d = diffOf(s);
      const pf = pFor(s.t, 'less', -s.t.observed);
      const part = pf >= 0.9 ? 'prawie cały histogram' : pf >= 0.5 ? 'większość histogramu' : 'mniejsza część histogramu';
      return `Odwracamy znak wyniku: zamiast ${ms(d)} mamy ${ms(-d)}${d < 0 ? ' — build wyszedł wolniejszy' : ''}. Test „czy szybciej” dalej liczy tasowania z różnicą nie większą niż wynik, czyli wszystko na lewo od znacznika. Świeci ${part}.`;
    },
    why: 'Test jednostronny jest ślepy na drugą stronę: pogorszenie wygląda dla niego jak „brak poprawy”. Nie ogłosi alarmu, choćby build spowolnił Arenę bardzo.',
    formulas: (s) => {
      const p1 = r3(pFor(s.t, 'less'));
      return [
        pFormula(s, 'less', -s.t.observed, 'p „czy szybciej” dla wyniku odwróconego', 'tasowania z różnicą ≤ wynik odwrócony'),
        { result: { label: 'dopełnienie p jednostronnego', value: 1 - p1, text: p3(1 - p1) }, expr: ['1', '−', { label: 'p jednostronne z kroku 3', value: p1, text: p3(p1) }], note: 'Mniej więcej to samo: histogram jest prawie symetryczny.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'cena',
    title: 'Cena i zysk',
    controls: ['wariant'],
    what: (_s, env) =>
      `Trzy dzwony z lekcji 7.3: niebieski — świat bez efektu, pomarańczowy — build szybszy o ${fmtNum(POWER_EFFECT)} ms, blady pomarańczowy — wolniejszy o ${fmtNum(POWER_EFFECT)} ms. Pasy pod osią to obszar odrzucenia wariantu „${VARIANT_LABEL[variantOf(env)]}”. Zamalowana część dzwonu efektu, która leży nad pasami, to [[moc testu]] (power): szansa, że test ogłosi alarm. Przełączaj wariant nad sceną.`,
    why: () => {
      const se = seTruth(PER_GROUP);
      return `Dwustronnie moc dla efektu ${fmtSigned(-POWER_EFFECT, 1)} ms wynosi ${fmtPct(power(-POWER_EFFECT, se, ALPHA, 'two'))}, jednostronnie „szybciej” ${fmtPct(power(-POWER_EFFECT, se, ALPHA, 'less'))}. Ale przy pogorszeniu o ${fmtNum(POWER_EFFECT)} ms jednostronny „szybciej” ma moc ${fmtPct(power(POWER_EFFECT, se, ALPHA, 'less'))}. Jednostronny kupuje czułość w jedną stronę za ślepotę w drugą.`;
    },
    formulas: (_s, env) => [powerFormula(-POWER_EFFECT, variantOf(env)), powerFormula(POWER_EFFECT, variantOf(env))],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'po-danych',
    title: 'Wybór strony po danych',
    what: (s) => {
      const a = alarms(s.sim!, 'chosen');
      return `${fmtInt(EXPERIMENTS)} eksperymentów w świecie bez efektu (build nic nie zmienia), po ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji. Analityk patrzy na znak różnicy i liczy test jednostronny w tę stronę: ujemna — „czy szybciej”, dodatnia — „czy wolniej”. Każdy eksperyment liczymy testem z dzwonu (różnica / błąd standardowy różnicy z jego danych), bo tasowanie w tysiącu światów trwałoby za długo.\n\nŚwiecą fałszywe alarmy: w tym losowaniu ${fmtInt(a.total)} z ${fmtInt(EXPERIMENTS)}.`;
    },
    why: `Rachunek bez losowania: ${fmtPct(ALPHA)} (lewy ogon) + ${fmtPct(ALPHA)} (prawy ogon) = ${fmtPct(2 * ALPHA)}. Tak „wybrany” test jednostronny to po cichu dwustronny z progiem ${fmtFixed(2 * ALPHA, 2)}.`,
    formulas: (s) => {
      const a = alarms(s.sim!, 'chosen');
      return [
        { result: { label: 'fałszywe alarmy', value: a.total, text: fmtInt(a.total), tag: 'skrajne' }, expr: [{ label: 'alarmy z ujemną różnicą', value: a.left, text: fmtInt(a.left), tag: 'skrajne' }, '+', { label: 'alarmy z dodatnią różnicą', value: a.right, text: fmtInt(a.right), tag: 'skrajne' }] },
        { result: { label: 'odsetek fałszywych alarmów', value: a.total / EXPERIMENTS, text: fmtPct(a.total / EXPERIMENTS, 1) }, expr: [{ label: 'fałszywe alarmy', value: a.total, text: fmtInt(a.total), tag: 'skrajne' }, '/', { label: 'eksperymenty', value: EXPERIMENTS, text: fmtInt(EXPERIMENTS) }], note: `Rachunek: ok. ${fmtPct(2 * ALPHA)}.` },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 6, sim: simulate(env.rng(STREAM_SIM), PER_GROUP, 0) }),
    animate: {
      duration: 2.5,
      lead: 'Puszczamy tysiąc eksperymentów bez efektu.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : simScene(next.sim!, Math.max(1, Math.floor(t * EXPERIMENTS)))),
    },
  },
  {
    id: 'regula',
    title: 'Reguła',
    what: 'Test jednostronny wolno wybrać tylko wtedy, gdy spełnione są **oba** warunki:\n\n(1) kierunek zapisano przed zebraniem danych;\n\n(2) wynik w drugą stronę prowadziłby do tej samej decyzji co brak efektu.\n\nPrzykłady: strażnik wydania „blokuj, jeśli czas ładowania wzrósł” (spadek i brak zmiany kończą się tak samo: wypuszczamy); test „nie gorzej niż” z lekcji 7.12. W pozostałych przypadkach — test dwustronny.',
    why: `To kryterium do sprawdzenia, nie kwestia gustu: na oba pytania da się odpowiedzieć „tak” albo „nie”, zanim ktokolwiek zobaczy dane. Warunek (1) zamyka drogę z kroku ${stepNo('po-danych')}, warunek (2) — ślepotę z kroku ${stepNo('odwrotnie')}.`,
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const d = diffOf(s);
      const p = pFor(s.t, 'two');
      const lo = d - B2;
      const hi = d + B2;
      return `Optymalizacja Areny: gdyby spowolniła, cofnęlibyśmy ją, więc wynik w drugą stronę zmienia decyzję — warunek (2) nie jest spełniony. Zostaje test dwustronny: p = ${p3(p)}, ${p < ALPHA ? 'test ogłasza zmianę' : 'dane nie wystarczają, żeby ogłosić poprawę'}. Przejście na jednostronny po zobaczeniu wyniku podwaja fałszywe alarmy (krok ${stepNo('po-danych')}).\n\n[[przedział ufności|Przedział ufności]] 95% (lekcja 7.6): od ${ms(lo)} do ${ms(hi)}; ${lo < 0 && hi > 0 ? 'obejmuje zero' : 'nie obejmuje zera'}.`;
    },
    why: (s) => {
      const p = pFor(s.t, 'two');
      return p < ALPHA
        ? 'Alarm jest uczciwy, bo wariant testu wynika z pytania, nie z danych.'
        : `Brak alarmu to nie dowód braku poprawy: przy ${fmtInt(PER_GROUP)} sesjach na grupę moc dwustronna dla ${fmtNum(POWER_EFFECT)} ms to tylko ${fmtPct(power(-POWER_EFFECT, seTruth(PER_GROUP), ALPHA, 'two'))} (krok ${stepNo('cena')}). Lekarstwem jest więcej sesji, nie inna strona testu.`;
    },
    formulas: (s) => {
      const d = diffOf(s);
      return [
        { result: { label: 'dolny koniec przedziału (ms)', value: d - B2, text: fmtFixed(d - B2, 2), tag: 'przedzial' }, expr: [{ label: 'różnica (ms)', value: d, text: fmtFixed(d, 2), tag: 'wynik' }, '−', { label: 'granica dwustronna (ms)', value: B2, text: fmtFixed(B2, 2), tag: 'granica' }] },
        { result: { label: 'górny koniec przedziału (ms)', value: d + B2, text: fmtFixed(d + B2, 2), tag: 'przedzial' }, expr: [{ label: 'różnica (ms)', value: d, text: fmtFixed(d, 2), tag: 'wynik' }, '+', { label: 'granica dwustronna (ms)', value: B2, text: fmtFixed(B2, 2), tag: 'granica' }] },
      ];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.4',
  title: 'Wolno liczyć tylko jeden ogon?',
  part: 7,
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: DEFAULT_SEED_74,
  question: (s) => {
    const d = diffOf(s);
    const p2 = pFor(s.t, 'two');
    const p1 = pFor(s.t, 'less');
    return `Build ${BUILD_74} (poprawka wydana po buildzie z lekcji 7.1) miał przyspieszyć Arenę. Wynik: ${ms(d)} przy ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesjach. [[test dwustronny|Test dwustronny]] daje p = ${p3(p2)} — ${verdict(p2)}. Analityk przelicza: „przecież sprawdzamy poprawę, więc [[test jednostronny]]” — p = ${p3(p1)}, ${verdict(p1)}. Wolno tak? A gdyby build okazał się o ${fmtFixed(Math.abs(d), 2)} ms *wolniejszy*?`;
  },
  params: [variantParam],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
