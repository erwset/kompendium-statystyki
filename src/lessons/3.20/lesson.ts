/**
 * LEKCJA 3.20 „Przekształcenia” — Średnia +12%, logarytmy −5% — szybciej czy wolniej?
 *
 * Stan = faza + z-wyniki 1 000 + 1 000 ładowań (wartości powstają ze wzoru mediana × e^(σ × z)) + zliczenia przycięć
 * w trzech strefach + wybrane przekształcenie i σ po buildzie (suwak kroku 3). Liczby „ze wzoru” to model
 * (5 s / 0,4 przed, 4,75 s / 0,7 po); liczby z tabeli i sceny to dane „w tym losowaniu”.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  COUNT_MEANS, DEFAULT_SEED_X, MED_AFTER, MED_BEFORE, N, N_COUNTS, SIG_AFTER, SIG_BEFORE, SIG_SLIDER, Z95,
  chanceFromRanks, change, drawCounts, drawZs, ginv, loadsOf, modelDefault, modelMean, prepare, sqrtSdExact, stepNo,
  type Mode, type Prep, type StepId,
} from './model';
import { countsScene, loadsScene, mixScenes } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { answerTable, fmtRank, lg, logTable, pc, rangiTable, regulaTable, sec } from './tables';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** przekształcenie osi ładowań */
  mode: Mode;
  /** odchylenie logarytmów po buildzie (suwak kroku 3; w krokach 4–6 znów wartość buildu) */
  sigA: number;
  zB: Float64Array;
  zA: Float64Array;
  /** zliczenia przycięć na sesję: strefy o średnich 4, 16, 64 */
  counts: Float64Array[];
}

export const PREDICT_LOG = '3.20-p-srednia-log';

const setup = (env: Env): State => {
  const { zB, zA } = drawZs(env, N);
  const s: State = { phase: 'pytanie', mode: 'sek', sigA: SIG_AFTER, zB, zA, counts: drawCounts(env, N_COUNTS) };
  view(s);
  return s;
};

// ───────────────────────────── dane i obrazy z pamięcią podręczną ─────────────────────────────

interface Cache {
  before: Float64Array;
  after: Float64Array;
  prep: Partial<Record<Mode, Prep>>;
  scenes: Map<string, SceneSpec>;
}
const caches = new WeakMap<object, Cache>();
function cacheOf(s: State): Cache {
  let c = caches.get(s);
  if (!c) {
    c = { before: loadsOf(s.zB, MED_BEFORE, SIG_BEFORE), after: loadsOf(s.zA, MED_AFTER, s.sigA), prep: {}, scenes: new Map() };
    caches.set(s, c);
  }
  return c;
}
export const prepOf = (s: State, mode: Mode): Prep => {
  const c = cacheOf(s);
  return (c.prep[mode] ??= prepare(mode, c.before, c.after));
};
const loadsData = (s: State): { before: Float64Array; after: Float64Array } => cacheOf(s);
function memo(s: State, key: string, build: () => SceneSpec): SceneSpec {
  const c = cacheOf(s);
  let v = c.scenes.get(key);
  if (!v) {
    v = build();
    c.scenes.set(key, v);
  }
  return v;
}

const CAPTION_PLAIN = 'Każdy klocek to jedno ładowanie: niebieskie przed buildem, pomarańczowe po buildzie. Wysokość stosu to liczba sesji o podobnym czasie.';
const MODE_CAPTION: Record<Mode, string> = {
  sek: CAPTION_PLAIN,
  log: 'Ta sama oś w skali logarytmicznej: długi ogon jest ściśnięty, gęsty początek rozciągnięty. Podpisy osi nadal w sekundach.',
  pierw: 'Oś z położeniem równym pierwiastkowi z czasu: ogon ściśnięty łagodniej niż przy logarytmie.',
  log1p: CAPTION_PLAIN,
  rangi: 'Oś rang: klocki ustawione według miejsca w szeregu wszystkich ładowań, więc rozkładają się równo.',
};

const rawCounts = (s: State): SceneSpec => memo(s, 'zl-raw', () => countsScene({ area: 'kroki', counts: s.counts, mode: 'raw', means: COUNT_MEANS, caption: 'Przycięcia na sesję w trzech strefach. Wąsy to średnia ± odchylenie z tego losowania: rosną razem ze średnią.' }));
const sqrtCounts = (s: State): SceneSpec => memo(s, 'zl-sqrt', () => countsScene({ area: 'kroki', counts: s.counts, mode: 'sqrt', means: COUNT_MEANS, caption: 'Po wzięciu pierwiastka z każdej liczby wąsy mają podobną długość w każdej strefie.' }));
const plainLoads = (s: State, mode: Mode): SceneSpec => memo(s, `plain-${mode}`, () => loadsScene({ area: 'kroki', prep: prepOf(s, mode), caption: MODE_CAPTION[mode] }));

function buildView(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return plainLoads(s, 'sek');
    case 'maszyna':
      return plainLoads(s, s.mode);
    case 'regula':
      return loadsScene({ area: 'kroki', prep: prepOf(s, 'log'), markers: true, table: regulaTable(prepOf(s, 'log'), prepOf(s, 'sek')), caption: 'Znaczniki średniej, mediany i p95 (przerywany) w skali logarytmicznej; podpisy osi w sekundach.' });
    case 'log':
      return loadsScene({ area: 'kroki', prep: prepOf(s, 'log'), markers: true, table: logTable(prepOf(s, 'log'), prepOf(s, 'sek')), caption: 'Skala logarytmiczna: równe odstępy na osi to równe ilorazy czasu.' });
    case 'pierwiastek':
      return sqrtCounts(s);
    case 'rangi':
      return loadsScene({ area: 'kroki', prep: prepOf(s, 'rangi'), markers: true, table: rangiTable(prepOf(s, 'rangi'), loadsData(s).before, loadsData(s).after), caption: MODE_CAPTION.rangi });
    case 'odpowiedz':
      return loadsScene({ area: 'kroki', prep: prepOf(s, 'sek'), markers: true, table: answerTable(prepOf(s, 'sek'), loadsData(s).before, loadsData(s).after), caption: 'Te same dane w sekundach: średnia, mediana i p95 (przerywany) odpowiadają na różne pytania.' });
  }
}
const view = (s: State): SceneSpec => memo(s, 'view', () => buildView(s));

// ───────────────────────────── liczby do tekstów ─────────────────────────────

const M = modelDefault();
const LN_B = Math.log(MED_BEFORE);
const LN_A = Math.log(MED_AFTER);
const r2 = (x: number): number => Math.round(x * 100) / 100;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const D_LN = r3(LN_A) - r3(LN_B);
const MED_CHANGE = Math.exp(D_LN) - 1;
const MEAN_CHANGE = change(r2(M.mean[0]), r2(M.mean[1]));
const P95_CHANGE = change(r2(M.p95[0]), r2(M.p95[1]));
const T_N2 = fmtInt(2 * N);
const T_SIG_B = fmtFixed(SIG_BEFORE, 2);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const ZONE_SD = COUNT_MEANS.map((m) => Math.sqrt(m));
const SQRT_SD = COUNT_MEANS.map((m) => sqrtSdExact(m));

export const TITLE = `Średnia ${pc(MEAN_CHANGE)}, logarytmy ${pc(MED_CHANGE)} — szybciej czy wolniej?`;
const QUESTION =
  `Czasy ładowania sceny na sprzęcie średnim: ${fmtInt(N)} sesji przed buildem 1.5 i ${fmtInt(N)} po. Trzy osoby policzyły zmianę na trzy sposoby (liczby ze wzorów modelu; z losowanych sesji wyjdą bliskie, nie identyczne). ` +
  `[[średnia|Średnia]] arytmetyczna wzrosła z ${sec(M.mean[0])} do ${sec(M.mean[1])} (${pc(MEAN_CHANGE)}). Średnia logarytmów spadła z ${lg(LN_B)} do ${lg(LN_A)}, czyli „ładowanie skróciło się o ${fmtPct(-MED_CHANGE)}”. ` +
  `Porównanie na [[ranga|rangach]] mówi, że losowe ładowanie „po” jest krótsze od losowego „przed” w ${fmtPct(M.chance, 1)} par.\n\n` +
  'Czy build przyspieszył, czy spowolnił ładowanie? Co znaczy „średnia” po logarytmie, pierwiastku i rangach i którą liczbę wpisać do raportu?';

// ───────────────────────────── predykcja przed krokiem 2 ─────────────────────────────

const predictLog: PredictTask = {
  kind: 'predykcja', id: PREDICT_LOG, title: 'średnia logarytmów',
  prompt: 'Mediana logarytmów ładowań to logarytm mediany ładowań. A **średnia logarytmów** — czy to logarytm średniej?',
  input: { type: 'choice', options: [
    { id: 'tak', text: 'Tak: średnia logarytmów to logarytm średniej' },
    { id: 'mniejsza', text: 'Nie: średnia logarytmów jest mniejsza niż logarytm średniej' },
    { id: 'wieksza', text: 'Nie: średnia logarytmów jest większa niż logarytm średniej' },
  ] },
  hints: [
    'Mediana zależy tylko od kolejności wartości. Średnia dodaje odległości.',
    'Logarytm ściska duże wartości mocniej niż małe. Zastanów się, co to robi z sumą.',
    'Długie ładowania podnoszą zwykłą średnią o całą swoją długość, a średnią logarytmów tylko o jej logarytm, więc średnia logarytmów jest mniejsza niż logarytm średniej.',
  ],
  explanation: 'Średnia logarytmów jest mniejsza niż logarytm średniej, jeśli ładowania nie są identyczne. Mediana przechodzi przez logarytm bez zmian, średnia nie.',
  reveal: (answer, state) => {
    const s = state as State;
    const pl = prepOf(s, 'log');
    const ml = pl.stB.mean;
    const lm = Math.log(prepOf(s, 'sek').stB.mean);
    const verdict = answer === 'mniejsza' ? 'trafione' : 'daleko';
    const comment = answer === 'mniejsza'
      ? 'Zgadza się. Długie ładowania podnoszą zwykłą średnią o całą swoją długość, a średnią logarytmów tylko o logarytm tej długości.'
      : answer === 'tak'
        ? 'To typowa pułapka: mediana przechodzi przez logarytm, bo zależy od kolejności, ale średnia dodaje odległości, a logarytm je zmienia.'
        : 'Kierunek jest odwrotny: logarytm ściska długie ładowania, więc średnia logarytmów jest mniejsza niż logarytm średniej.';
    return { truthText: `średnia logarytmów ${lg(ml)}, logarytm średniej ${lg(lm)} (w tym losowaniu, ładowania przed buildem)`, verdict, comment };
  },
  samples: { correct: 'mniejsza', wrong: 'tak' },
};

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, ...(tag ? { tag } : {}) });

function formulasRegula(): LiveFormula[] {
  const p95ln = r3(LN_B) + r3(Z95) * SIG_BEFORE;
  return [
    {
      result: term('średnia geometryczna przed', Math.exp(r3(LN_B)), sec(Math.exp(r3(LN_B))), 'przed'),
      expr: ['e do potęgi', '(', term('średnia logarytmów przed', LN_B, lg(LN_B), 'przed'), ')'],
      note: 'To samo, co mediana przed buildem — nie zwykła średnia.',
    },
    { result: term('p95 logarytmów przed', p95ln, lg(p95ln), 'p95'), expr: [term('średnia logarytmów przed', LN_B, lg(LN_B)), '+', term('wynik z dla 95%', Z95, fmtFixed(Z95, 3)), '×', term('rozrzut logarytmów przed', SIG_BEFORE, T_SIG_B)] },
    { result: term('p95 przed', Math.exp(p95ln), sec(Math.exp(p95ln)), 'p95'), expr: ['e do potęgi', '(', term('p95 logarytmów przed', p95ln, lg(p95ln)), ')'], note: 'p95 logarytmów odwrócone do sekund daje p95 w sekundach.' },
    {
      result: term('średnia przed', M.mean[0], sec(M.mean[0]), 'srednia'),
      expr: [term('mediana przed (s)', MED_BEFORE, fmtFixed(MED_BEFORE, 2)), '×', term('e do potęgi (rozrzut × rozrzut / 2)', Math.exp((SIG_BEFORE * SIG_BEFORE) / 2), fmtFixed(Math.exp((SIG_BEFORE * SIG_BEFORE) / 2), 3))],
      note: 'Zwykła średnia jest większa od mediany o ten mnożnik; po przekształceniu i odwróceniu go nie ma.',
    },
  ];
}

function formulasLog(s: State): LiveFormula[] {
  const ma = r2(modelMean(MED_AFTER, s.sigA));
  const mb = r2(M.mean[0]);
  return [
    { result: term('różnica średnich logarytmów', D_LN, fmtSigned(D_LN, 3)), expr: [term('średnia logarytmów po', LN_A, lg(LN_A), 'po'), '−', term('średnia logarytmów przed', LN_B, lg(LN_B), 'przed')] },
    { result: term('zmiana typowego ładowania', MED_CHANGE, pc(MED_CHANGE), 'mediana'), expr: ['e do potęgi', '(', term('różnica średnich logarytmów', D_LN, fmtSigned(D_LN, 3)), ')', '−', '1'], note: 'Różnica logarytmów to logarytm ilorazu wartości typowych, więc e do jej potęgi daje sam iloraz.' },
    {
      result: term('zmiana zwykłej średniej', ma / mb - 1, pc(ma / mb - 1), 'srednia'),
      expr: [term('średnia po (s)', ma, fmtFixed(ma, 2), 'po'), '/', term('średnia przed (s)', mb, fmtFixed(mb, 2), 'przed'), 'minus 1'],
      note: `Średnia po buildzie ze wzoru modelu przy rozrzucie logarytmów po buildzie równym ${fmtFixed(s.sigA, 2)}.`,
    },
  ];
}

function formulasPierw(): LiveFormula[] {
  return COUNT_MEANS.map((m, i) => ({
    result: term(`odchylenie po pierwiastku, strefa ze średnią ${fmtInt(m)}`, ZONE_SD[i] / (2 * Math.sqrt(m)), fmtFixed(ZONE_SD[i] / (2 * Math.sqrt(m)), 2)),
    expr: [term('odchylenie przed', ZONE_SD[i], fmtFixed(ZONE_SD[i], 1)), '/', term('dwa razy pierwiastek ze średniej', 2 * Math.sqrt(m), fmtFixed(2 * Math.sqrt(m), 1))],
    note: `Przybliżenie. Dokładnie ${fmtFixed(SQRT_SD[i], 2)}.`,
  }));
}

function formulasRangi(s: State): LiveFormula[] {
  const { before, after } = loadsData(s);
  const { chance, meanRankBefore: mb, meanRankAfter: ma } = chanceFromRanks(before, after);
  const d = mb - ma;
  return [
    { result: term('różnica średnich rang', d, fmtRank(d)), expr: [term('średnia ranga przed', mb, fmtRank(mb), 'przed'), '−', term('średnia ranga po', ma, fmtRank(ma), 'po')] },
    {
      result: term('szansa, że losowe po jest krótsze od losowego przed', chance, fmtFixed(chance, 3)),
      expr: ['0,5', '+', term('różnica średnich rang', d, fmtRank(d)), '/', term('dwa razy liczba sesji w grupie', 2 * N, fmtInt(2 * N))],
      note: `W modelu ta szansa wynosi ${fmtFixed(M.chance, 3)}.`,
    },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const MODE_TEXT: Record<Mode, string> = {
  sek: 'tu zostajemy przy sekundach, więc klocki się nie ruszają',
  log: 'logarytm ściska [[długi ogon]], a gęsty początek rozciąga',
  pierw: 'pierwiastek ściska ogon łagodniej niż logarytm',
  log1p: 'log(x + 1)',
  rangi: 'rangi rozkładają klocki równo, bo liczy się tylko miejsce w szeregu',
};

const steps: Array<Step<State>> = [
  {
    id: 'maszyna', title: 'Maszyna: przekształcenie przesuwa klocki',
    controls: ['przeksztalcenie'],
    what: (s) => `Każde z ${T_N2} ładowań to jeden klocek (niebieskie — przed buildem, pomarańczowe — po). [[przekształcenie monotoniczne|Przekształcenie monotoniczne]] (monotonic transformation), tu rosnące, zamienia czas każdego ładowania na nową liczbę i ustawia klocek w nowym miejscu osi: ${MODE_TEXT[s.mode]}. Większa wartość zostaje większa, jak w [[zależność monotoniczna|zależności monotonicznej]] z korelacji rangowej, więc kolejność klocków się nie zmienia, zmieniają się odstępy.`,
    why: `Zanim cokolwiek policzymy, trzeba wiedzieć, co przekształcenie zachowuje (kolejność), a co zmienia (odległości). To rozstrzyga w kroku ${krok('regula')}, które liczby przechodzą przez przekształcenie bez zmian.`,
    apply: (s, env) => ({ ...s, phase: 'maszyna', mode: String(env.params.przeksztalcenie) as Mode }),
    animate: {
      duration: 2.5, lead: 'Klocki przesuwają się na nową oś. Patrz, które odstępy rosną, a które maleją.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : mixScenes(view(prev), view(next), ease(t))),
    },
  },
  {
    id: 'regula', title: 'Reguła: percentyle przechodzą, średnie nie', predict: predictLog,
    what: (s) => {
      const gm = ginv('log', prepOf(s, 'log').stB.mean);
      return `Tabela pokazuje te same ładowania w skali logarytmicznej i po odwróceniu z powrotem do sekund (e do potęgi wartości). **średnia geometryczna = e do potęgi (średnia logarytmów)**. W modelu przed buildem: średnia geometryczna przed = e do potęgi (średnia logarytmów przed) = e do potęgi ${lg(LN_B)} = ${sec(Math.exp(r3(LN_B)))}: [[średnia geometryczna]] (geometric mean), czyli mediana, a nie zwykła średnia (${sec(M.mean[0])}). W tym losowaniu wychodzi ${sec(gm)} i ${sec(prepOf(s, 'sek').stB.mean)}.\n\n` +
        `To samo dla p95: p95 logarytmów odwrócone do sekund daje p95 w sekundach (w modelu ${sec(M.p95[0])}). Reguła dla przekształcenia rosnącego: **percentyl po przekształceniu = przekształcenie percentyla**. Przy malejącym (np. czas klatki = 1 000 / FPS) kolejność się odwraca: p95 czasu klatki odpowiada p5 FPS, tylko mediana zostaje medianą. Średnia tak nie działa, podobnie jak w pułapce [[fps]] z lekcji 3.8: średni czas klatki to nie 1 000 / średni FPS.`;
    },
    why: 'Po przekształceniu wiemy, które liczby da się odwrócić z powrotem do sekund: percentyle (mediana, p95) tak, średnią nie, bo po odwróceniu dostajemy inną liczbę niż zwykła średnia.',
    formulas: () => formulasRegula(),
    apply: (s) => ({ ...s, phase: 'regula', mode: 'log' }),
  },
  {
    id: 'log', title: 'Logarytm: różnice stają się ilorazami', controls: ['sigmaPo'],
    what: (s) => {
      const ma = r2(modelMean(MED_AFTER, s.sigA));
      const mb = r2(M.mean[0]);
      return `Odejmujemy średnie logarytmów: ${lg(LN_A)} − ${lg(LN_B)} = ${fmtSigned(D_LN, 3)}. Różnica logarytmów to logarytm ilorazu wartości, więc iloraz typowych ładowań to e do potęgi różnicy: zmiana typowego ładowania = e do potęgi (różnica średnich logarytmów) − 1 = e do potęgi (${fmtSigned(D_LN, 3)}) − 1 = ${pc(MED_CHANGE)}. **Typowe ładowanie zmieniło się o ${pc(MED_CHANGE)}.** Dla małych zmian sama różnica logarytmów jest bliska zmianie procentowej (${fmtSigned(D_LN, 3)} to prawie ${pc(MED_CHANGE)}).\n\n` +
        `Zwykła średnia ${pc(ma / mb - 1) === pc(MED_CHANGE) ? 'mówi to samo' : 'mówi coś innego'}: przy rozrzucie logarytmów po buildzie równym ${fmtFixed(s.sigA, 2)} jej zmiana to ${pc(ma / mb - 1)} (${fmtFixed(ma, 2)} / ${fmtFixed(mb, 2)} minus 1). Obie miary zgadzają się dokładnie wtedy, gdy rozrzut po buildzie równa się rozrzutowi przed buildem (${T_SIG_B}). Przesuń suwak i sprawdź.`;
    },
    why: 'Logarytm oswaja [[długi ogon]], ale pytanie jest już inne: „o ile procent zmieniło się typowe ładowanie”. Gdy zwykła średnia i typowe ładowanie pokazują różne zmiany, rozbieżność bierze się ze zmiany rozrzutu, a nie z błędu w rachunku.',
    formulas: (s) => formulasLog(s),
    apply: (s, env) => ({ ...s, phase: 'log', mode: 'log', sigA: Number(env.params.sigmaPo) }),
  },
  {
    id: 'pierwiastek', title: 'Pierwiastek: wyrównanie rozrzutu zliczeń',
    what: () => `Trzy strefy po ${fmtInt(N_COUNTS)} sesji, w każdej liczymy przycięcia na sesję. W [[rozkład Poissona|rozkładzie Poissona]] odchylenie to pierwiastek ze średniej: ${COUNT_MEANS.map((m, i) => `${fmtNum(ZONE_SD[i], 0)} przy średniej ${fmtInt(m)}`).join(', ')}. Po wzięciu pierwiastka z każdej liczby odchylenia są podobne w każdej strefie: ok. 0,5, a policzone dokładnie ze wzoru (bez losowania) ${SQRT_SD.map((v) => fmtFixed(v, 2)).join(' / ')}. To [[stabilizacja wariancji]] (variance stabilization).`,
    why: 'Gdy porównujemy strefy o bardzo różnej liczbie zdarzeń, pierwiastek daje im podobny szum. Za to średnia pierwiastków, podniesiona z powrotem do kwadratu, nie jest zwykłą średnią liczby przycięć.',
    formulas: () => formulasPierw(),
    apply: (s) => ({ ...s, phase: 'pierwiastek', sigA: SIG_AFTER }),
    animate: {
      duration: 4, lead: 'Pokazujemy przycięcia na sesję w trzech strefach, a potem bierzemy pierwiastek z każdej liczby.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        if (t < 0.3) return mixScenes(view(prev), rawCounts(next), ease(t / 0.3));
        if (t < 0.4) return rawCounts(next);
        return mixScenes(rawCounts(next), view(next), ease((t - 0.4) / 0.6));
      },
    },
  },
  {
    id: 'rangi', title: 'Rangi: zostaje tylko kolejność',
    what: (s) => {
      const { before, after } = loadsData(s);
      const { chance, meanRankBefore: mb, meanRankAfter: ma } = chanceFromRanks(before, after);
      let longest = 0;
      for (const v of before) longest = Math.max(longest, v);
      for (const v of after) longest = Math.max(longest, v);
      return `Ustawiamy wszystkie ${T_N2} ładowań (przed i po razem) w jednym szeregu od najkrótszego i każdemu dajemy numer miejsca: [[ranga]] (rank) od 1 do ${T_N2}. Najdłuższe ładowanie ma rangę ${T_N2}, czy trwało ${sec(longest)} (tak w tym losowaniu), czy ${fmtInt(200)} s.\n\n` +
        `${mb >= ma ? 'Wyższą średnią rangę ma grupa przed: jej ładowania stoją zwykle dalej w szeregu, czyli są dłuższe.' : 'Wyższą średnią rangę ma grupa po: jej ładowania stoją zwykle dalej w szeregu, czyli są dłuższe.'} Równoważnie: szansa, że losowe ładowanie po jest krótsze od losowego przed, wynosi w tym losowaniu ${fmtFixed(chance, 3)}, a w modelu ${fmtFixed(M.chance, 3)}. To prawie remis.`;
    },
    why: 'Rangi są najodporniejsze na ogon i błędy pomiaru, ale odpowiadają na pytanie „jak często”, a nie „o ile sekund”. Prawie remis w kolejności nie znaczy, że nic się nie zmieniło. Pokaże to krok ' + krok('odpowiedz') + '.',
    formulas: (s) => formulasRangi(s),
    apply: (s) => ({ ...s, phase: 'rangi', mode: 'rangi', sigA: SIG_AFTER }),
    animate: {
      duration: 3.5, lead: 'Wszystkie ładowania stają w jednym szeregu i dostają numery miejsc.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        if (t < 0.3) return mixScenes(view(prev), plainLoads(next, 'sek'), ease(t / 0.3));
        return mixScenes(plainLoads(next, 'sek'), view(next), ease((t - 0.3) / 0.7));
      },
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: każda liczba odpowiada na inne pytanie',
    what: () => `Zmiana jest jedna, ale pytań o nią jest cztery. Łączny czas czekania wszystkich graczy (zwykła średnia): ${pc(MEAN_CHANGE)}, gorzej. Typowe ładowanie (mediana, średnia geometryczna): ${pc(MED_CHANGE)}, lepiej. „Jak często po wygrywa”: ${fmtPct(M.chance, 1)}, prawie remis. Najgorsze ładowania (p95): z ${sec(M.p95[0])} do ${sec(M.p95[1])}, czyli ${pc(P95_CHANGE)}, dużo gorzej. Tabela pokazuje liczby ze wzorów modelu i z tego losowania.`,
    why: `Do raportu: build skrócił typowe ładowanie o ${fmtPct(-MED_CHANGE)}, ale wydłużył długie ładowania tak, że łączny czas czekania wzrósł o ${fmtPct(MEAN_CHANGE)}. Podaj obie liczby razem z nazwą pytania. Pokrewne: logarytm i rozkład logarytmiczno-normalny (lekcja 3.12), Pareto (lekcja 3.13), rozkład t na danych z ogonem (lekcja 3.16), porównania na rangach (8.B i 8.C), wielkość efektu (lekcja 7.5) i uśrednianie FPS (lekcja 12.8).`,
    apply: (s) => ({ ...s, phase: 'odpowiedz', mode: 'sek', sigA: SIG_AFTER }),
  },
];

// Obrazy zapamiętujemy już przy liczeniu stanu (apply), żeby klatka animacji nie budowała sceny od zera.
const WARM: Partial<Record<StepId, (s: State) => void>> = {
  pierwiastek: (s) => { mixScenes(rawCounts(s), view(s), 0.5); }, // buduje też parowanie klocków przed i po pierwiastku
  rangi: (s) => { plainLoads(s, 'sek'); },
};
for (const st of steps) {
  const apply = st.apply;
  st.apply = (s, env) => {
    const next = apply(s, env);
    view(next);
    WARM[st.id as StepId]?.(next);
    return next;
  };
}

const lesson: Lesson<State> = {
  id: '3.20', title: TITLE, part: 3, level: 'pogłębienie', requires: ['3.12'], defaultSeed: DEFAULT_SEED_X,
  question: QUESTION,
  params: [
    { id: 'przeksztalcenie', label: 'Przekształcenie osi', kind: 'choice', default: 'log', options: [{ value: 'sek', label: 'sekundy' }, { value: 'log', label: 'logarytm' }, { value: 'pierw', label: 'pierwiastek' }, { value: 'rangi', label: 'rangi' }],
      help: 'Wybierz, jak klocki przeskoczą na nową oś. Kolejność zostaje, zmieniają się odstępy.' },
    { id: 'sigmaPo', label: 'Rozrzut ładowań po buildzie (odchylenie logarytmów)', kind: 'slider', default: SIG_AFTER, min: SIG_SLIDER.min, max: SIG_SLIDER.max, step: SIG_SLIDER.step, format: (v) => fmtFixed(v, 2),
      help: `Przed buildem rozrzut wynosi ${T_SIG_B}. Przy ${T_SIG_B} po buildzie średnia i mediana pokazują tę samą zmianę.` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
