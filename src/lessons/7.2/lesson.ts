/**
 * Lekcja 7.2 — Wartość p: czym jest, a czym nie.
 * Stan = faza + wyniki symulacji (serie liczone raz na ziarno, pamięć podręczna w model.ts).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BINS, BIN_WIDTH, DANCE_N, DANCE_RESAMPLES, EFFECT, EXPERIMENTS, MEDIAN_P, PER_GROUP, POWER, P_REPORTED, RESAMPLES,
  SD_SHOWN, SHARE_DEFAULT, SHARE_MAX, SHARE_MIN, SHARE_STEP, SIZES, SMALL_EFFECT, STATEMENT_COUNT, countBelow, danceSeries,
  effectSeries, firstResult, medianOf, mixResult, nullSeries, powerVerdict, series, MEAN_ARENA, P_MID, sizeRow, stepNo, STREAM_NULL,
  type Experiment, type Series,
} from './model';
import { STATEMENTS, fmtMs, fmtPv, rightMax, sceneOf, statementsTable, type Layer, type Left, type Right, type SceneInput } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  first: Experiment | null;
  nul: Series | null;
  eff: Series | null;
  dance: Series | null;
}

const setup = (_env: Env): State => ({ phase: 0, first: null, nul: null, eff: null, dance: null });

export const shareOf = (env: Env): number => Number(env.params.czesc ?? SHARE_DEFAULT) / 100;
export const sizeOf = (env: Env): number => Number(env.params.n ?? SIZES[0]);

const ALPHA_TXT = fmtNum(ALPHA);
const binText = (p: number): string => {
  const lo = Math.min(BINS - 1, Math.floor(p * BINS)) * BIN_WIDTH;
  return `od ${fmtFixed(lo, 2)} do ${fmtFixed(lo + BIN_WIDTH, 2)}`;
};
const maxOf = (xs: ArrayLike<number>): number => { let m = -Infinity; for (let i = 0; i < xs.length; i++) m = Math.max(m, xs[i]); return m; };
const minOf = (xs: ArrayLike<number>): number => { let m = Infinity; for (let i = 0; i < xs.length; i++) m = Math.min(m, xs[i]); return m; };

/** Krok 7: najmniejsze p przy DANCE_RESAMPLES tasowaniach to 1 / (tasowania + 1) — to granica metody, nie pomiar. */
const P_FLOOR = 1 / (DANCE_RESAMPLES + 1);
function minText(ps: ArrayLike<number>): string {
  let k = 0;
  for (let i = 0; i < ps.length; i++) if (ps[i] <= P_FLOOR * (1 + 1e-9)) k++;
  const floor = `Najmniejsze możliwe p przy ${fmtInt(DANCE_RESAMPLES)} tasowaniach to 1 / ${fmtInt(DANCE_RESAMPLES + 1)} ≈ ${fmtPv(P_FLOOR)}.`;
  return k > 0
    ? `${floor} W tym losowaniu tyle ${verbFor(k, 'dostało', 'dostały', 'dostało')} ${fmtCount(k, 'powtórzenie', 'powtórzenia', 'powtórzeń')}: żadne tasowanie nie dorównało ${k === 1 ? 'jego' : 'ich'} różnicy.`
    : `${floor} W tym losowaniu najmniejsze p to ${fmtPv(minOf(ps))}.`;
}

const blue = (s: Series, count: number = EXPERIMENTS): Layer => ({ key: 'bez', ps: s.pValues, count, color: 'blue' });
const orange = (s: Series, count: number = EXPERIMENTS): Layer => ({ key: 'z', ps: s.pValues, count, color: 'orange' });
const alarm = (n: number): string => `p < ${ALPHA_TXT}: ${fmtInt(n)}`;

function input(s: State, env: Env): SceneInput {
  const right: Right = { layers: [], alpha: ALPHA, alarmText: null };
  let left: Left = { kind: 'pusto' };
  let caption = 'Lewa część: jeden eksperyment. Prawa: wartości p z wielu eksperymentów.';
  if (s.phase === 1 && s.first) {
    left = { kind: 'tasowania', exp: s.first, title: `jak w lekcji 7.1: ${fmtInt(RESAMPLES)} tasowań` };
    caption = 'Niebieskie słupki: różnice z tasowań. Fioletowa kreska: zmierzona różnica.';
  } else if ((s.phase === 2 || s.phase === 3 || s.phase === 4) && s.nul) {
    left = { kind: 'tasowania', exp: s.nul.first, title: 'tydzień bez efektu' };
    const count = s.phase === 2 ? 1 : EXPERIMENTS;
    right.layers = [blue(s.nul, count)];
    if (s.phase > 2) right.alarmText = alarm(countBelow(s.nul.pValues, ALPHA));
    caption = s.phase === 2
      ? 'Jeden eksperyment ze świata bez efektu = jeden niebieski klocek w koszyku swojej wartości p.'
      : `Niebieskie: ${fmtInt(EXPERIMENTS)} eksperymentów bez efektu. Przerywana ramka: p < ${ALPHA_TXT}; świecą wyniki istotne.`;
  } else if (s.phase === 5 && s.eff) {
    left = { kind: 'tasowania', exp: s.eff.first, title: 'tydzień z efektem' };
    right.layers = [orange(s.eff)];
    right.alarmText = alarm(countBelow(s.eff.pValues, ALPHA));
    caption = `Pomarańczowe: ${fmtInt(EXPERIMENTS)} eksperymentów, w których build naprawdę skraca klatkę o ${fmtNum(-EFFECT)} ms.`;
  } else if (s.phase === 6 && s.nul && s.eff) {
    const m = mixResult(s.eff.pValues, s.nul.pValues, shareOf(env));
    left = { kind: 'tasowania', exp: s.eff.first, title: 'tydzień z efektem' };
    right.layers = [blue(s.nul, m.idle), orange(s.eff, m.works)];
    right.alarmText = alarm(m.truePos + m.falsePos);
    caption = 'Mieszanka zmian: pomarańczowe działają, niebieskie nie. Klocki ułożone jeden na drugim.';
  } else if (s.phase >= 7 && s.eff && s.dance) {
    left = s.phase === 7
      ? { kind: 'taniec', ps: s.dance.pValues, shown: DANCE_N }
      : { kind: 'dzwon', n: sizeOf(env), effect: SMALL_EFFECT, p: sizeRow(sizeOf(env)).p };
    right.layers = [orange(s.eff)];
    right.alarmText = alarm(countBelow(s.eff.pValues, ALPHA));
    caption = s.phase === 7
      ? `Kropki: wartości p z powtórzeń jednego świata z efektem. Świecą te poniżej ${ALPHA_TXT}.`
      : `Dzwon: różnice średnich, gdyby build nic nie robił. Fioletowa kreska: efekt ${fmtNum(SMALL_EFFECT)} ms.`;
  }
  return { left, right, caption, ...(s.phase === 9 ? { overlays: [statementsTable()] } : {}) };
}

const view = (s: State, env: Env): SceneSpec => sceneOf(input(s, env));

/** Klatka narastającego histogramu: pierwsze `p` z serii, skala osi stała (końcowa). */
function growFrame(next: State, env: Env, t: number): SceneSpec {
  const base = input(next, env);
  const yMax = rightMax(base.right.layers);
  const layers = base.right.layers.map((l) => ({ ...l, count: Math.round(ease(t) * l.count) }));
  const shown = layers.reduce((a, l) => a + l.count, 0);
  const below = layers.reduce((a, l) => a + countBelow(l.ps, ALPHA, l.count), 0);
  return sceneOf({ ...base, right: { ...base.right, layers, yMax, alarmText: shown > 0 ? alarm(below) : null } });
}

// ───────────────────────────── wzory ─────────────────────────────

export function pFormula(e: Experiment): LiveFormula {
  return {
    result: { label: 'wartość p', value: e.pValue, text: fmtFixed(e.pValue, 3), tag: 'wynik' },
    expr: ['(', { label: 'liczba tasowań co najmniej tak skrajnych', value: e.extreme, text: fmtInt(e.extreme), tag: 'tasowania' }, '+ 1) / (', { label: 'liczba tasowań', value: e.diffs.length, text: fmtInt(e.diffs.length) }, '+ 1)'],
  };
}

export function shareFormula(count: number, total: number, label: string): LiveFormula {
  return {
    result: { label, value: count / total, text: fmtPct(count / total, 1), tag: 'istotne' },
    expr: [{ label: 'eksperymenty spełniające warunek', value: count, text: fmtInt(count), tag: 'istotne' }, '/', { label: 'wszystkie eksperymenty', value: total, text: fmtInt(total) }],
  };
}

const POWER_SHOWN = Number(POWER.toFixed(3));
export function mixAnchor(share: number): { works: number; idle: number; t: number; f: number; ppv: number } {
  const works = Math.round(share * EXPERIMENTS);
  const idle = EXPERIMENTS - works;
  const t = Math.round(works * POWER_SHOWN * 10) / 10;
  const f = Math.round(idle * ALPHA * 100) / 100;
  return { works, idle, t, f, ppv: t / (t + f) };
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_SHAPE = 'x72-p-ksztalt';
export const PREDICT_POWER = 'x72-p-moc';

const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'kształt histogramu wartości p bez efektu',
  prompt: `Build nic nie robi. Powtarzamy eksperyment (nowe ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji i test) ${fmtInt(EXPERIMENTS)} razy i układamy wartości p w histogram. **Jak będzie wyglądał?**`,
  input: { type: 'choice', options: [
    { id: 'A', text: 'A) stłoczony przy 1' },
    { id: 'B', text: 'B) płaski: wszędzie mniej więcej tyle samo' },
    { id: 'C', text: 'C) dzwon wokół 0,5' },
    { id: 'D', text: 'D) stłoczony przy 0' },
  ] },
  hints: [
    `Zapytaj, jak często przy braku efektu wychodzi p < ${ALPHA_TXT}, a jak często p < 0,5.`,
    `Wartość p jest tak zbudowana, że przy braku efektu wynik „p < ${ALPHA_TXT}” zdarza się w ${fmtPct(ALPHA)} eksperymentów.`,
    `Skoro „p < ${ALPHA_TXT}” wypada w ${fmtPct(ALPHA)}, „p < 0,5” w 50%, a „p < 0,8” w 80%, każdy kawałek osi o tej samej długości dostaje tyle samo eksperymentów — histogram jest płaski.`,
  ],
  explanation: 'Przy braku efektu wartość p rozkłada się płasko od 0 do 1: każdy koszyk o szerokości 0,05 dostaje ok. 5% eksperymentów.',
  reveal: (answer, state) => {
    const s = state as State;
    const c = s.nul ? countBelow(s.nul.pValues, ALPHA) : 0;
    const tail = ` W tym losowaniu p < ${ALPHA_TXT} wyszło w ${fmtInt(c)} na ${fmtInt(EXPERIMENTS)} eksperymentów.`;
    if (answer === 'B') return { truthText: 'płaski (B)', verdict: 'trafione', comment: `Tak: przy braku efektu każdy koszyk dostaje mniej więcej tyle samo klocków.${tail}` };
    const why: Record<string, string> = {
      A: 'Kusi, bo „brak efektu” kojarzy się z „p bliskim 1”. Ale p bliskie 1 jest tak samo rzadkie jak p bliskie 0.',
      C: 'Kusi myśl „typowe p to 0,5”. Ale wartość p nie skupia się wokół środka: koszyk przy 0,5 nie jest wyższy od koszyka przy 0,05.',
      D: `Tłok przy zerze to znak prawdziwego efektu (zobaczysz go w kroku ${stepNo('efekt')}). Bez efektu pierwszy koszyk ma tylko ok. ${fmtPct(ALPHA)} klocków.`,
    };
    return { truthText: 'płaski (B)', verdict: 'daleko', comment: `${why[String(answer)] ?? ''}${tail}` };
  },
  samples: { correct: 'B', wrong: 'C' },
};

const predictPower: PredictTask = {
  kind: 'predykcja', id: PREDICT_POWER, title: 'jak często wyjdzie p < 0,05 przy efekcie',
  prompt: `Build naprawdę skraca klatkę o ${fmtNum(-EFFECT)} ms. Znów ${fmtInt(EXPERIMENTS)} eksperymentów po ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji. **W jakim odsetku eksperymentów wyjdzie p < ${ALPHA_TXT}?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    `Porównaj efekt z typowym rozrzutem samej różnicy średnich przy ${fmtInt(PER_GROUP)} sesjach na grupę.`,
    `Błąd standardowy różnicy to ${fmtFixed(SD_SHOWN, 2)} × pierwiastek z (2 / ${fmtInt(PER_GROUP)}) ≈ ${fmtFixed(sizeRow(PER_GROUP).se, 3)} ms, więc efekt to tylko ok. ${fmtFixed(-EFFECT / sizeRow(PER_GROUP).se, 1)} takiego rozrzutu.`,
    `Wynik jest istotny, gdy zmierzona różnica wypadnie dalej niż 1,96 rozrzutu od zera. Prawdziwy efekt leży ok. ${fmtFixed(-EFFECT / sizeRow(PER_GROUP).se, 1)} rozrzutu od zera, czyli tuż za granicą. Przypadek przesuwa zmierzoną różnicę raz w jedną, raz w drugą stronę, więc za granicą ląduje ona mniej więcej co drugi raz: z dzwonu ${fmtPct(POWER)}.`,
  ],
  explanation: `Z dzwonu: ok. ${fmtPct(POWER)}. Prawdziwy efekt tej wielkości przy ${fmtInt(PER_GROUP)} sesjach na grupę test przeocza prawie co drugi raz.`,
  reveal: (answer, state) => {
    const s = state as State;
    const c = s.eff ? countBelow(s.eff.pValues, ALPHA) : 0;
    const g = Number(answer);
    const verdict = powerVerdict(g);
    const sim = `w tym losowaniu ${fmtPct(c / EXPERIMENTS, 1)}, z dzwonu ${fmtPct(POWER)}`;
    const comment = g >= 85
      ? `To typowa pomyłka: „p < ${ALPHA_TXT}” nie znaczy „95% pewności wykrycia”. ${ALPHA_TXT} dotyczy świata bez efektu; w świecie z efektem odsetek wykryć zależy od wielkości efektu i liczby sesji.`
      : verdict === 'trafione' ? 'Dobre wyczucie: test wykrywa ten efekt mniej więcej co drugi raz.' : `Efekt ${fmtNum(EFFECT)} ms to tylko ok. ${fmtFixed(-EFFECT / sizeRow(PER_GROUP).se, 1)} typowego rozrzutu różnicy, więc wykrycie wypada mniej więcej co drugi raz.`;
    return { truthText: `ok. ${fmtPct(POWER)} (${sim})`, verdict, comment };
  },
  samples: { correct: Math.round(POWER * 100), wrong: 95 },
};

// ───────────────────────────── kroki ─────────────────────────────

const k = stepNo;

const steps: Array<Step<State>> = [
  {
    id: 'definicja', title: 'Definicja na znanym wyniku',
    what: (s) => {
      const e = s.first!;
      return `Odtwarzamy porównanie jak w lekcji 7.1: nowe ${fmtInt(PER_GROUP)} sesji przed i ${fmtInt(PER_GROUP)} po z tej samej Areny (build skraca klatkę o ${fmtNum(-EFFECT)} ms). W tym losowaniu różnica średnich wynosi ${fmtMs(e.observed)}. [[test permutacyjny|Test permutacyjny]] (permutation test) tasuje etykiety „przed/po” — tu ${fmtInt(RESAMPLES)} razy, w lekcji 7.1 było ich więcej. Co najmniej tak daleko od zera jak zmierzona różnica (w którąkolwiek stronę) ${verbFor(e.extreme, 'leży', 'leżą', 'leży')} ${fmtInt(e.extreme)} z ${fmtInt(RESAMPLES)} tasowań. Stąd [[wartość p]] (p-value) = (${fmtInt(e.extreme)} + 1) / (${fmtInt(RESAMPLES)} + 1) = ${fmtInt(e.extreme + 1)} / ${fmtInt(RESAMPLES + 1)} = ${fmtFixed(e.pValue, 3)}. Słowami: gdyby build nic nie zmieniał, taka lub większa różnica zdarzałaby się w ok. ${fmtPct(e.pValue, 1)} powtórzeń.`;
    },
    why: 'Każde zdanie z porannego spotkania porównamy z tym jednym. Wartość p to szansa liczona przy założeniu, że build nic nie robi — to założenie to [[hipoteza zerowa]] (null hypothesis). Rachunek zaczyna się od niego, więc nie może go potwierdzić ani obalić wprost.',
    formulas: (s) => [pFormula(s.first!)],
    apply: (s, env) => ({ ...s, phase: 1, first: firstResult(env) }),
  },
  {
    id: 'klocek', title: 'Jeden eksperyment = jeden klocek',
    what: (s) => {
      const e = s.nul!.first;
      return `Losujemy nowy tydzień: ${fmtInt(PER_GROUP)} + ${fmtInt(PER_GROUP)} sesji ze świata, w którym build nic nie robi (efekt 0 ms). Test daje różnicę ${fmtMs(e.observed)} i p = ${fmtPv(e.pValue)}. Klocek spada na prawym wykresie do koszyka ${binText(e.pValue)}.`;
    },
    why: `Wartość p sama jest wynikiem losowania: inny tydzień to inne sesje, inna różnica i inne p — tak jak inna próba daje inną średnią. Skoro tak, ma swój [[rozkład]] (distribution). W kroku ${k('bez-efektu')} zobaczymy go w całości.`,
    formulas: (s) => [pFormula(s.nul!.first)],
    apply: (s, env) => ({ ...s, phase: 2, nul: series(env, STREAM_NULL, 0, 1) }),
    animate: {
      duration: 3, lead: 'Losujemy nowy tydzień w świecie bez efektu, tasujemy i patrzymy, gdzie spadnie klocek.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const base = input(next, env);
        const grow = Math.min(1, t / 0.45);
        const left: Left = base.left.kind === 'tasowania' ? { ...base.left, grow, marker: t >= 0.45 } : base.left;
        const drop = t < 0.6 ? 0 : ease((t - 0.6) / 0.4);
        return sceneOf({ ...base, left, right: { ...base.right, layers: t < 0.6 ? [] : base.right.layers, drop } });
      },
    },
  },
  {
    id: 'bez-efektu', title: 'Tysiąc eksperymentów bez efektu', predict: predictShape,
    what: (s) => {
      const c = countBelow(s.nul!.pValues, ALPHA);
      return `${fmtInt(EXPERIMENTS)} eksperymentów w świecie bez efektu, każdy z nowymi sesjami i własnym testem. Klocki rozkładają się mniej więcej równo po wszystkich ${fmtInt(BINS)} koszykach. To [[rozkład wartości p]] (p-value distribution) przy braku efektu: płaski. Poziom płaski to ${fmtInt(EXPERIMENTS)} / ${fmtInt(BINS)} = ${fmtInt(EXPERIMENTS / BINS)} eksperymentów na koszyk. W pierwszym koszyku (p < ${ALPHA_TXT}) ${verbFor(c, 'leży', 'leżą', 'leży')} w tym losowaniu ${fmtCount(c, 'klocek', 'klocki', 'klocków')}.`;
    },
    why: (s) => {
      const c20 = countBelow(s.nul!.pValues, P_MID);
      return `Płaskość wynika z definicji wartości p: przy braku efektu wynik „p < ${ALPHA_TXT}” ma szansę ${fmtPct(ALPHA)}, „p < ${fmtFixed(P_MID, 2)}” — ${fmtPct(P_MID)}, i tak dla każdego progu (w tym losowaniu p < ${fmtFixed(P_MID, 2)} wyszło w ${fmtInt(c20)} na ${fmtInt(EXPERIMENTS)}). Żadna wartość p nie jest więc „typowa” dla świata bez efektu: 0,03 i 0,93 są równie częste.`;
    },
    formulas: (s) => [shareFormula(countBelow(s.nul!.pValues, ALPHA), EXPERIMENTS, `odsetek p < ${ALPHA_TXT}`), shareFormula(countBelow(s.nul!.pValues, P_MID), EXPERIMENTS, `odsetek p < ${fmtFixed(P_MID, 2)}`)],
    apply: (s, env) => ({ ...s, phase: 3, nul: nullSeries(env) }),
    animate: {
      duration: 3.5, lead: `Powtarzamy eksperyment w świecie bez efektu ${fmtInt(EXPERIMENTS)} razy; każdy dokłada klocek.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : growFrame(next, env, t)),
    },
  },
  {
    id: 'prog', title: 'Próg ustalony z góry',
    what: (s) => `Próg ${ALPHA_TXT} wybiera się, zanim spojrzy się w dane. Ten próg to [[poziom istotności]] (significance level, α). Wynik z p poniżej progu nazywamy istotnym — to [[istotność statystyczna]] (statistical significance) z lekcji 7.1. W świecie bez efektu każdy istotny wynik jest [[fałszywy alarm|fałszywym alarmem]] (false positive, lekcja 2.7), więc poziom istotności to zarazem [[odsetek fałszywych alarmów]] (false positive rate) testu. Na ${fmtInt(EXPERIMENTS)} eksperymentów spodziewamy się ${fmtInt(EXPERIMENTS)} × ${ALPHA_TXT} = ${fmtInt(EXPERIMENTS * ALPHA)} fałszywych alarmów; w tym losowaniu wyszło ${fmtInt(countBelow(s.nul!.pValues, ALPHA))}.`,
    why: (s) => `Poziom istotności to cecha procedury, a nie jednego wyniku: mówi, jak często procedura podnosi alarm w świecie bez efektu. O pojedynczym wyniku „p = ${fmtPv(s.first!.pValue)}” nie mówi, z jaką szansą jest pomyłką — to pytanie wróci w kroku ${k('mieszanka')}.`,
    formulas: () => [{
      result: { label: 'oczekiwane fałszywe alarmy', value: EXPERIMENTS * ALPHA, text: fmtInt(EXPERIMENTS * ALPHA), tag: 'istotne' },
      expr: [{ label: 'liczba eksperymentów', value: EXPERIMENTS, text: fmtInt(EXPERIMENTS) }, '×', { label: 'poziom istotności', value: ALPHA, text: ALPHA_TXT, tag: 'istotne' }],
    }],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'efekt', title: 'Świat z efektem', predict: predictPower,
    what: (s) => {
      const ps = s.eff!.pValues;
      const c = countBelow(ps, ALPHA);
      return `Teraz ${fmtInt(EXPERIMENTS)} eksperymentów w świecie, w którym build skraca klatkę o ${fmtNum(-EFFECT)} ms. Klocki tłoczą się przy zerze, ale ogon sięga daleko w prawo: największa wartość p w tym losowaniu to ${fmtPv(maxOf(ps))}. Wynik p < ${ALPHA_TXT} dało ${fmtInt(c)} eksperymentów. Mediana wartości p wynosi w tym losowaniu ${fmtFixed(medianOf(ps), 3)}, a z dzwonu ${fmtFixed(MEDIAN_P, 3)}. Wynik z lekcji 7.1 (p ≈ ${fmtNum(P_REPORTED)}) był więc typowy dla świata z takim efektem, a nie szczęśliwy.`;
    },
    why: `Odsetek istotnych wyników mówi, jak często test wykrywa prawdziwy efekt tej wielkości — w lekcji 7.3 nazwiemy to [[moc testu|mocą testu]] (statistical power). Tu wychodzi mniej więcej co drugi raz (z dzwonu ${fmtPct(POWER)}). Prawie połowa eksperymentów z prawdziwym efektem kończy się wynikiem „nieistotnym”.`,
    formulas: (s) => [{ ...shareFormula(countBelow(s.eff!.pValues, ALPHA), EXPERIMENTS, `odsetek p < ${ALPHA_TXT}`), note: `Rachunek z dzwonu: ${fmtPct(POWER)}.` }],
    apply: (s, env) => ({ ...s, phase: 5, eff: effectSeries(env) }),
    animate: {
      duration: 3.5, lead: `${fmtInt(EXPERIMENTS)} eksperymentów w świecie, w którym build naprawdę działa.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : growFrame(next, env, t)),
    },
  },
  {
    id: 'mieszanka', title: 'Ile istotnych wyników jest prawdziwych', controls: ['czesc'],
    what: (s, env) => {
      const share = shareOf(env);
      const m = mixResult(s.eff!.pValues, s.nul!.pValues, share);
      const a = mixAnchor(share);
      const all = m.truePos + m.falsePos;
      const sim = all > 0
        ? `Szansa, że istotny wynik jest prawdziwy, to [[wartość predykcyjna dodatnia]] (positive predictive value) z lekcji 2.7: w tym losowaniu ${fmtInt(m.truePos)} / ${fmtInt(all)} = ${fmtFixed(m.truePos / all, 2)}.`
        : 'W tym losowaniu żaden wynik nie wyszedł istotny.';
      return `Z ${fmtInt(EXPERIMENTS)} zmian w buildach ${fmtPct(share)} naprawdę działa (${fmtNum(EFFECT)} ms), reszta nic nie robi. Bierzemy ${fmtInt(m.works)} pierwszych eksperymentów ze świata z efektem (pomarańczowe) i ${fmtInt(m.idle)} ze świata bez efektu (niebieskie) — te same, co w krokach ${k('bez-efektu')} i ${k('efekt')}. W pierwszym koszyku są klocki pomarańczowe (${fmtInt(m.truePos)}) i niebieskie (${fmtInt(m.falsePos)}). ${sim} Rachunek bez losowania: ${fmtInt(a.works)} × ${fmtFixed(POWER_SHOWN, 3)} = ${fmtNum(a.t, 1)} prawdziwych i ${fmtInt(a.idle)} × ${ALPHA_TXT} = ${fmtNum(a.f, 2)} fałszywych, czyli ${fmtFixed(a.ppv, 2)}.`;
    },
    why: `„p = ${fmtNum(P_REPORTED)}, więc jest ${fmtPct(P_REPORTED)} szans, że to przypadek” — to zdanie jest fałszywe. Szansa, że istotny wynik jest prawdziwy, zależy od [[częstość bazowa|częstości bazowej]] (base rate): jaka część zmian w ogóle działa. Wartość p jej nie zna. Przesuń suwak „Jaka część zmian działa”: skład pierwszego koszyka się zmienia, choć test jest ten sam.`,
    formulas: (s, env) => {
      const m = mixResult(s.eff!.pValues, s.nul!.pValues, shareOf(env));
      const all = m.truePos + m.falsePos;
      const a = mixAnchor(shareOf(env));
      if (all === 0) return [];
      return [{
        result: { label: 'szansa, że istotny wynik jest prawdziwy', value: m.truePos / all, text: fmtFixed(m.truePos / all, 2), tag: 'istotne' },
        expr: [{ label: 'istotne prawdziwe', value: m.truePos, text: fmtInt(m.truePos), tag: 'z' }, '/', { label: 'wszystkie istotne', value: all, text: fmtInt(all), tag: 'istotne' }],
        note: `W tym losowaniu: ${fmtInt(m.truePos)} pomarańczowych + ${fmtInt(m.falsePos)} niebieskich. Rachunek: ${fmtNum(a.t, 1)} / (${fmtNum(a.t, 1)} + ${fmtNum(a.f, 2)}) = ${fmtFixed(a.ppv, 2)}.`,
      }];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'taniec', title: 'Taniec wartości p',
    what: (s) => {
      const ps = s.dance!.pValues;
      const below = countBelow(ps, ALPHA);
      return `${fmtInt(DANCE_N)} nowych powtórzeń świata z efektem ${fmtNum(EFFECT)} ms, każde z ${fmtInt(DANCE_RESAMPLES)} tasowaniami (żeby rozróżnić bardzo małe p). Oś jest logarytmiczna ([[skala logarytmiczna]] (logarithmic scale), lekcja 0.5): każdy podpis to sto razy mniej niż sąsiedni po prawej, a kreska bez podpisu między nimi to dziesięć razy mniej. ${minText(ps)} Największe p: ${fmtPv(maxOf(ps))}. Poniżej ${ALPHA_TXT}: ${fmtInt(below)} z ${fmtInt(DANCE_N)}; z dzwonu spodziewamy się ${fmtInt(DANCE_N)} × ${fmtFixed(POWER_SHOWN, 3)} = ${fmtNum(DANCE_N * POWER_SHOWN, 1)}.`;
    },
    why: `Wartości tak różne jak 0,04 i 0,30 mogą wyjść z tego samego świata. Jedna wartość p mało mówi o tym, jaka wyjdzie następna — także w powtórzeniu tego samego badania. Próg ${ALPHA_TXT} dzieli te kropki na „istotne” i „nieistotne”, choć wszystkie pochodzą z jednego świata.`,
    formulas: (s) => [
      { ...shareFormula(countBelow(s.dance!.pValues, ALPHA), DANCE_N, `odsetek p < ${ALPHA_TXT} w tańcu`), note: 'W tym losowaniu.' },
      {
        result: { label: `spodziewana liczba p < ${ALPHA_TXT}`, value: DANCE_N * POWER_SHOWN, text: fmtNum(DANCE_N * POWER_SHOWN, 1), tag: 'istotne' },
        expr: [{ label: 'liczba powtórzeń', value: DANCE_N, text: fmtInt(DANCE_N) }, '×', { label: 'jak często test wykrywa efekt (z dzwonu)', value: POWER_SHOWN, text: fmtFixed(POWER_SHOWN, 3), tag: 'z' }],
      },
    ],
    apply: (s, env) => ({ ...s, phase: 7, dance: danceSeries(env) }),
    animate: {
      duration: 3, lead: `Powtarzamy ${fmtInt(DANCE_N)} razy to samo badanie w tym samym świecie z efektem.`,
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const base = input(next, env);
        const left: Left = base.left.kind === 'taniec' ? { ...base.left, shown: Math.ceil(t * DANCE_N) } : base.left;
        return sceneOf({ ...base, left });
      },
    },
  },
  {
    id: 'wielkosc', title: 'Wartość p a wielkość efektu', controls: ['n'],
    what: (_s, env) => {
      const n = sizeOf(env);
      const r = sizeRow(n);
      const list = SIZES.map((m) => fmtPv(sizeRow(m).p)).join(' / ');
      return `Inny build skraca klatkę tylko o ${fmtNum(-SMALL_EFFECT)} ms (${fmtPct(-SMALL_EFFECT / MEAN_ARENA)} czasu klatki). Wartość p liczymy z dzwonu (przybliżenie histogramu tasowań, lekcja 6.3; przy dziesiątkach tysięcy sesji tasowanie trwałoby za długo). Przy ${fmtInt(n)} + ${fmtInt(n)} sesji [[błąd standardowy różnicy]] (standard error of the difference) = ${fmtFixed(SD_SHOWN, 2)} × pierwiastek z (2 / ${fmtInt(n)}) = ${fmtNum(r.se, 4)} ms. Różnica / błąd standardowy różnicy = ${fmtNum(-SMALL_EFFECT)} / ${fmtNum(r.se, 4)} = ${fmtFixed(r.z, 2)}, więc p = ${fmtPv(r.p)}. Dla ${SIZES.map((m) => fmtInt(m)).join(' / ')} sesji na grupę: p = ${list}.`;
    },
    why: 'Ten sam drobny efekt staje się „istotny”, gdy danych przybywa. Małe p nie znaczy „duży efekt”: wartość p miesza wielkość efektu z ilością danych. Wielkość efektu podaje się osobno, w milisekundach (lekcja 7.5).',
    formulas: (_s, env) => {
      const r = sizeRow(sizeOf(env));
      return [{
        result: { label: 'różnica w błędach standardowych', value: r.z, text: fmtFixed(r.z, 2), tag: 'wynik' },
        expr: [{ label: 'różnica', value: -SMALL_EFFECT, text: fmtNum(-SMALL_EFFECT), tag: 'wynik' }, '/', { label: 'błąd standardowy różnicy', value: r.se, text: fmtNum(r.se, 4), tag: 'dzwon' }],
        note: `p z dzwonu = ${fmtPv(r.p)}`,
      }];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const nTrue = STATEMENTS.filter((x) => x.correct).length;
      return `Tabela pokazuje werdykty ${fmtInt(STATEMENT_COUNT)} zdań: ${fmtInt(nTrue)} prawdziwych, ${fmtInt(STATEMENT_COUNT - nTrue)} fałszywych, każde z odsyłaczem do kroku lub pułapki. Zdanie do raportu: „gdyby build nic nie zmieniał, spadek o ${fmtNum(-EFFECT)} ms lub większy (w którąkolwiek stronę) zdarzałby się w ok. ${fmtPct(P_REPORTED)} powtórzeń; wielkość efektu i jej niepewność podajemy obok (przedział, lekcja 7.6)”.`;
    },
    why: 'Każde fałszywe zdanie albo odwraca warunek (szansa założenia zamiast szansy wyniku), albo myli wartość p z wielkością efektu, albo obiecuje coś o powtórzeniu. Wartość p odpowiada na jedno wąskie pytanie; resztę raportu niosą wielkość efektu i [[przedział ufności]] (confidence interval).',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.2', title: `Co naprawdę mówi „p = ${fmtNum(P_REPORTED)}”?`, part: 7, level: 'rdzeń', requires: ['7.1'], defaultSeed: 338,
  question: `W lekcji 7.1 build 1.5 skrócił średni czas klatki w Arenie o ${fmtNum(-EFFECT)} ms (${fmtInt(PER_GROUP)} sesji przed, ${fmtInt(PER_GROUP)} po), a test permutacyjny dał p ≈ ${fmtNum(P_REPORTED)}. Na porannym spotkaniu padło ${fmtInt(STATEMENT_COUNT)} zdań o tym wyniku — od „jest ${fmtPct(P_REPORTED)} szans, że build nic nie dał” po „jak powtórzymy test, na ${fmtPct(1 - P_REPORTED)} znów wyjdzie istotnie”. Które z nich są prawdziwe?`,
  params: [
    { id: 'czesc', label: 'Jaka część zmian działa', kind: 'slider', default: SHARE_DEFAULT, min: SHARE_MIN, max: SHARE_MAX, step: SHARE_STEP, format: (v) => `${fmtInt(v)}%` },
    { id: 'n', label: 'Sesji na grupę', kind: 'choice', default: String(SIZES[0]), options: SIZES.map((v) => ({ value: String(v), label: fmtInt(v) })) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};

export const stepIndex = (id: string): number => steps.findIndex((s) => s.id === id);
export default lesson;
