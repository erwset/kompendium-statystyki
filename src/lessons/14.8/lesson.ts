/**
 * 14.8 Wartość gracza w czasie (LTV). Świat: 30 kohort po 20 graczy, dziś = dzień 30, retencja prawdziwa
 * 0,40 × dzień^(−0,5), przychód aktywnego 0,15 zł. Ziarno zmienia wylosowane dni aktywności graczy.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARPDAU, type Boot, HIGH_PCT, LOW_PCT, type Counts, DEFAULT_SEED_X, EXTRA_DAYS, type Fit, HORIZON, MANUAL_DAYS, N, NAIVE_TRUTH, PER_DAY, RESAMPLES, STEP_CFG,
  STREAM_BOOT, STREAM_LATER, TODAY, type World, YEAR, YOUNG_LIMIT, activeDaysOf, bootstrapChunk, countsOf, curveAt, fitFromCounts, fitGap,
  expectedFit, retentionBand, ltvInterval, ltvOf, naiveAverage, stepNo, truthActiveDays, truthLtv, truthRetention, worldFor, youngPlayers,
} from './model';
import { type ChartOpts, bandDays, LEG_AREA, LEG_BAND, LEG_DATA, LEG_EXP, LEG_EXT, LEG_POWER, LEG_TRUTH, d3, pct1, range2, sceneOf, zl } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; world: World; boot: Boot | null; later: Boot | null }

export const PREDICT_NAIVE = '14.8-p-naiwnie';
export const PREDICT_SHAPE = '14.8-p-ksztalt';
export const HORIZON_PARAM = 'horyzont';
const LAST_DAY = TODAY - 1, LEVEL_PCT = HIGH_PCT - LOW_PCT, DAY_25 = 25, SOLID_TO = LAST_DAY;

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

interface Derived { counts: Counts; power: Fit; exp: Fit }
const derivedMemo = new WeakMap<World, Derived>();
export function derived(w: World): Derived {
  let d = derivedMemo.get(w);
  if (!d) {
    const counts = countsOf(w, TODAY);
    d = { counts, power: fitFromCounts(counts.atRisk, counts.active, 'power')!, exp: fitFromCounts(counts.atRisk, counts.active, 'exponential')! };
    derivedMemo.set(w, d);
  }
  return d;
}

export const horizonOf = (env: Env): number => Math.round(Number(env.params[HORIZON_PARAM] ?? HORIZON));
const HORIZON_DEF: ParamDef = { id: HORIZON_PARAM, label: 'Horyzont [dni]', kind: 'slider', default: HORIZON, min: 30, max: YEAR, step: 5, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') };

// ───────────────────────────── liczby ze stanu ─────────────────────────────

const manualRetention = (t: number): number => Math.round(truthRetention(STEP_CFG, t) * 1000) / 1000;
const MANUAL_TERMS = Array.from({ length: MANUAL_DAYS - 1 }, (_, i) => manualRetention(i + 1));
const MANUAL_DAYS_SUM = Math.round((1 + MANUAL_TERMS.reduce((a, b) => a + b, 0)) * 1000) / 1000;
const MANUAL_LTV = ARPDAU * MANUAL_DAYS_SUM;
const manualPcts = (): string[] => [fmtFixed(100, 1), ...MANUAL_TERMS.map((r) => fmtFixed(r * 100, 1))].map((t) => `${t}%`);

const ltvPair = (s: State, h: number) => {
  const dv = derived(s.world);
  const [pl, pu] = ltvInterval(s.boot!.power, 'power', h, ARPDAU), [el, eu] = ltvInterval(s.boot!.exp, 'exponential', h, ARPDAU);
  return { p: ltvOf(dv.power, h, ARPDAU), e: ltvOf(dv.exp, h, ARPDAU), pl, pu, el, eu };
};
const width = (b: Boot, h: number): number => { const [l, u] = ltvInterval(b.power, 'power', h, ARPDAU); return u - l; };
const gaps = (s: State) => { const dv = derived(s.world); return { gp: fitGap(dv.counts, dv.power), ge: fitGap(dv.counts, dv.exp) }; };

// ───────────────────────────── sceny ─────────────────────────────

/** Obraz po `phase` krokach; `ext` ∈ [0, 1] — jak daleko doszła krzywa w animacji kroku „przedłużenie”. */
export function sceneAt(s: State, env: Env, ext: number = 1): SceneSpec {
  const dv = derived(s.world), ph = s.phase, base: ChartOpts = { w: s.world, today: TODAY, xMax: TODAY, caption: '' };
  if (ph <= 1) {
    return sceneOf({ ...base, lines: ph === 1 ? ['wartość gracza', 'suma po dniach', `szansa × ${zl(ARPDAU)}`] : [],
      caption: ph === 0 ? 'Każdy wiersz to jedna kohorta. Im ciemniejsza komórka, tym więcej aktywnych graczy.' : 'Dolny wykres będzie pokazywał szansę, że gracz gra w danym dniu od startu.' });
  }
  if (ph === 2) {
    return sceneOf({ ...base, xMax: MANUAL_DAYS, centerTicks: true, area: { fn: (t) => (t === 0 ? 1 : manualRetention(t)), days: MANUAL_DAYS, opacity: 0.7, labels: true },
      lines: [`${fmtCount(MANUAL_DAYS, 'dzień', 'dni', 'dni')}:`, `dni aktywne ${d3(MANUAL_DAYS_SUM)}`, `× ${zl(ARPDAU)} = ${fmtFixed(MANUAL_LTV, 3)} zł`],
      caption: 'Słupek to szansa, że gracz gra w danym dniu. Dzień 0 ma 100%, więc jego słupek jest ucięty u góry.' });
  }
  if (ph === 3) {
    const nv = naiveAverage(s.world, TODAY, ARPDAU);
    return sceneOf({ ...base, frame: { c0: TODAY - YOUNG_LIMIT, c1: TODAY - 1, a0: 0, a1: YOUNG_LIMIT - 1 }, lines: ['średnio do dziś', `${zl(nv.mean)} na gracza`],
      caption: `Ramka: ${fmtCount(youngPlayers(s.world, TODAY, YOUNG_LIMIT), 'gracz', 'graczy', 'graczy')} z obserwacją krótszą niż ${fmtCount(YOUNG_LIMIT, 'dzień', 'dni', 'dni')}.` });
  }
  const c = dv.counts;
  const data = { ...base, counts: c, legend: [LEG_DATA] as ChartOpts['legend'] };
  if (ph === 4) {
    return sceneOf({ ...data, frame: { c0: 0, c1: TODAY - 1 - DAY_25, a0: DAY_25, a1: DAY_25 }, lines: ['graczy widać w dniu:', `dzień 1: ${fmtInt(c.atRisk[1])}`, `dzień ${DAY_25}: ${fmtInt(c.atRisk[DAY_25])}`, `dzień ${LAST_DAY}: ${fmtInt(c.atRisk[LAST_DAY])}`],
      caption: `Kropka to retencja jednego dnia, policzona tylko z graczy, którzy ten dzień już przeżyli. Ramka: kolumna dnia ${DAY_25}.` });
  }
  const a2 = Math.round(dv.power.a * 100) / 100, b2 = Math.round(dv.power.b * 100) / 100;
  const power = { fit: dv.power, color: 'orange' as const, solidTo: SOLID_TO, key: 'potegowa' };
  if (ph === 5) {
    return sceneOf({ ...data, curves: [{ ...power, to: SOLID_TO }], legend: [LEG_DATA, LEG_POWER], lines: ['krzywa potęgowa', `a = ${fmtFixed(a2, 2)}`, `b = ${fmtFixed(b2, 2)}`],
      caption: `Pomarańczowa krzywa jest dopasowana do dni 1–${LAST_DAY}, z wagą równą liczbie graczy w danym dniu.` });
  }
  const bt = s.boot!;
  if (ph === 6) {
    const h = horizonOf(env), xEnd = Math.max(h, TODAY), x = TODAY + (xEnd - TODAY) * ext, to = SOLID_TO + (Math.max(h - 1, SOLID_TO) - SOLID_TO) * ext;
    const days = activeDaysOf((t) => curveAt(dv.power, t), h), [lo, hi] = ltvInterval(bt.power, 'power', h, ARPDAU);
    return sceneOf({ ...data, xMax: x, curves: [{ ...power, to }], bands: [{ key: 'pas', params: bt.power, model: 'power', color: 'orangeSoft', opacity: 0.8 * ext, to, full: Math.max(h - 1, SOLID_TO) }],
      area: { fn: (t) => curveAt(dv.power, t), days: h, opacity: 0.45 * ext }, legend: [LEG_DATA, LEG_POWER, LEG_EXT, LEG_BAND, LEG_AREA],
      lines: [`LTV ${fmtCount(h, 'dzień', 'dni', 'dni')}`, `dni aktywne ${d3(days)}`, `LTV = ${zl(ARPDAU * days)}`, range2(lo, hi)],
      caption: 'Linia ciągła: dni zmierzone. Przerywana: dni przewidziane. Niebieskie pole pod krzywą to dni aktywne, pomarańczowy pas to niepewność.' });
  }
  const exp = { fit: dv.exp, color: 'neutral' as const, solidTo: SOLID_TO, key: 'wykladnicza' };
  const lp = ltvPair(s, HORIZON);
  if (ph === 7) {
    return sceneOf({ ...data, xMax: YEAR, curves: [{ ...power, to: YEAR - 1 }, { ...exp, to: YEAR - 1 }],
      bands: [{ key: 'pas', params: bt.power, model: 'power', color: 'orangeSoft', opacity: 0.8, to: YEAR - 1 }, { key: 'pas2', params: bt.exp, model: 'exponential', color: 'neutral', opacity: 0.3, to: YEAR - 1 }],
      vline: { day: HORIZON, text: `dzień ${HORIZON}` }, legend: [LEG_DATA, LEG_POWER, LEG_EXP, { text: '▮ pas każdej krzywej', color: 'orange' }],
      lines: [`LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')}`, `potęgowa ${zl(lp.p)}`, `wykładnicza ${zl(lp.e)}`],
      caption: `Obie krzywe mijają kropki podobnie, a po dniu ${LAST_DAY} rozchodzą się. Przerywana pionowa linia: horyzont.` });
  }
  return sceneOf({ ...data, xMax: HORIZON, curves: [{ ...power, to: HORIZON - 1 }, { ...exp, to: HORIZON - 1 }],
    bands: [{ key: 'pas', params: bt.power, model: 'power', color: 'orangeSoft', opacity: 0.8, to: HORIZON - 1 }, { key: 'pas2', params: bt.exp, model: 'exponential', color: 'neutral', opacity: 0.3, to: HORIZON - 1 }],
    truth: { cfg: STEP_CFG, to: HORIZON - 1 }, legend: [LEG_DATA, LEG_POWER, LEG_EXP, LEG_TRUTH],
    lines: [`LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')}`, `potęgowa ${zl(lp.p)}`, `wykładnicza ${zl(lp.e)}`, `prawda ${zl(truthLtv(STEP_CFG, HORIZON, ARPDAU))}`],
    caption: 'Linia prawdy (znamy ją tylko dlatego, że świat jest symulowany) leży między krzywymi albo przy jednej z nich.' });
}

const setup = (env: Env): State => ({ phase: 0, world: worldFor(env), boot: null, later: null });
const view = (s: State, env: Env): SceneSpec => sceneAt(s, env);

// ───────────────────────────── predykcje ─────────────────────────────

type Choice3 = 'mniejsza' | 'podobna' | 'wieksza';
const classOf = (ratio: number): Choice3 => (ratio >= 1.2 ? 'wieksza' : ratio <= 0.8 ? 'mniejsza' : 'podobna');
const NAIVE_DAYS = NAIVE_TRUTH / ARPDAU;

const predictNaive: PredictTask = {
  kind: 'predykcja', id: PREDICT_NAIVE, title: 'LTV na tle średniej do dziś', revealAt: 'przedluzenie',
  prompt: `Średni przychód dotychczasowych graczy do dziś (suma przychodu podzielona przez liczbę graczy) wynosi w tym świecie około ${fmtFixed(NAIVE_TRUTH, 1)} zł na gracza. **Jaka będzie wartość gracza po ${HORIZON} dniach (LTV ${HORIZON} dni) w porównaniu z tą liczbą?** Wybierz bez liczenia.`,
  input: { type: 'choice', options: [
    { id: 'mniejsza', text: 'mniejsza' }, { id: 'podobna', text: `podobna, około ${fmtFixed(NAIVE_TRUTH, 1)} zł` }, { id: 'wieksza', text: 'większa' },
  ] },
  hints: [
    'Zastanów się, ile dni gry przypada na jednego gracza w średniej do dziś, a ile w pełnych dniach horyzontu.',
    `Połowa graczy ma od startu mniej niż ${YOUNG_LIMIT} dni, a nawet najstarsi nie dobijają do ${TODAY} dni. Horyzont to ${HORIZON} dni.`,
    `Wartości oczekiwane tego świata (w Twoim losowaniu wyjdzie nieco inaczej): do dziś gracz ma średnio ${fmtFixed(NAIVE_DAYS, 3)} dnia aktywnego: ${fmtFixed(ARPDAU, 2)} × ${fmtFixed(NAIVE_DAYS, 3)} = ${fmtFixed(NAIVE_TRUTH, 2)} zł. W ${HORIZON} dniach prawdziwy gracz gra średnio ${d3(truthActiveDays(STEP_CFG, HORIZON))} dnia: ${fmtFixed(ARPDAU, 2)} × ${d3(truthActiveDays(STEP_CFG, HORIZON))} = ${fmtFixed(truthLtv(STEP_CFG, HORIZON, ARPDAU), 2)} zł.`,
  ],
  explanation: 'Średnia do dziś liczy tylko dni, które już minęły, więc mierzy długość obserwacji, a nie wartość gracza. LTV dolicza dni, w których gracze jeszcze zagrają.',
  reveal: (answer, state) => {
    const s = state as State, nv = naiveAverage(s.world, TODAY, ARPDAU).mean, v = ltvOf(derived(s.world).power, HORIZON, ARPDAU), cls = classOf(v / nv);
    const comment: Record<string, string> = {
      wieksza: `Dobrze. Młodzi gracze mieli po kilka dni na wydanie pieniędzy, a w ${HORIZON} dniach zdążą zagrać znacznie więcej.`,
      podobna: `Kusi, bo to jedyna liczba, którą widać w danych. Ale to średnia z dni, które już minęły: połowa graczy ma od startu mniej niż ${YOUNG_LIMIT} dni. LTV dolicza dni, które dopiero nastąpią.`,
      mniejsza: 'LTV zawiera cały dotychczasowy przychód i jeszcze dni, w których gracze zagrają, więc nie może być mniejsze od średniej do dziś.',
    };
    return { truthText: `LTV ${HORIZON} dni z dopasowanej krzywej: ${zl(v)}, czyli ${krotnie(v / nv)} średniej do dziś (${zl(nv)})`, verdict: String(answer) === cls ? 'trafione' : 'daleko', comment: comment[String(answer)] ?? comment.wieksza };
  },
  samples: { correct: 'wieksza', wrong: 'podobna' },
};

const EXP_FIT = expectedFit('exponential');
const predictShape: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHAPE, title: 'drugi kształt krzywej',
  prompt: `Dopasowujemy teraz drugą krzywą, wykładniczą, do tych samych dni 1–${LAST_DAY}. Obie krzywe przechodzą blisko kropek: mijają je średnio o najwyżej kilka punktów procentowych. **Jakie będzie LTV ${HORIZON} dni z krzywej wykładniczej w porównaniu z potęgową?**`,
  input: { type: 'choice', options: [{ id: 'podobna', text: 'prawie takie samo' }, { id: 'mniejsza', text: 'wyraźnie mniejsze' }, { id: 'wieksza', text: 'wyraźnie większe' }] },
  hints: [
    `Zastanów się, co robią obie krzywe po dniu ${LAST_DAY}, gdzie nie ma już kropek.`,
    'Krzywa potęgowa spada coraz wolniej i ma długi ogon. Krzywa wykładnicza traci co dzień ten sam procent.',
    `W dniu ${HORIZON - 1} krzywa potęgowa z danych świata daje ${fmtFixed(truthRetention(STEP_CFG, HORIZON - 1) * 100, 1)}%, a wykładnicza dopasowana do oczekiwanych odsetków dni 1–${LAST_DAY} tylko ${fmtFixed(curveAt(EXP_FIT, HORIZON - 1) * 100, 1)}%. Stąd ${fmtFixed(ARPDAU, 2)} × ${d3(truthActiveDays(STEP_CFG, HORIZON))} = ${fmtFixed(truthLtv(STEP_CFG, HORIZON, ARPDAU), 2)} zł wobec ${fmtFixed(ARPDAU, 2)} × ${d3(activeDaysOf((t) => curveAt(EXP_FIT, t), HORIZON))} = ${fmtFixed(ltvOf(EXP_FIT, HORIZON, ARPDAU), 2)} zł.`,
  ],
  explanation: `Do dnia ${LAST_DAY} obie krzywe wyglądają podobnie, ale poza danymi decyduje kształt. Wykładnicza „wygasa” szybko, potęgowa ma długi ogon, więc LTV różni się wyraźnie.`,
  reveal: (answer, state) => {
    const s = state as State, { p, e } = ltvPair(s, HORIZON), cls = classOf(e / p);
    const comment: Record<string, string> = {
      mniejsza: 'Dobrze. Krzywa wykładnicza traci co dzień ten sam procent, więc jej ogon prawie znika, a krzywa potęgowa wciąż dokłada dni.',
      podobna: `Kusi, bo kropki pasują do obu krzywych. Ale LTV zależy głównie od dni ${TODAY}–${HORIZON - 1}, w których nie mamy żadnej kropki, a tam obie krzywe mówią co innego.`,
      wieksza: 'Wykładnicza zaczyna niżej w dniu 1 i spada szybciej, więc w dalekim ogonie jest niżej, nie wyżej.',
    };
    return { truthText: `${zl(e)} z krzywej wykładniczej wobec ${zl(p)} z potęgowej`, verdict: String(answer) === cls ? 'trafione' : 'daleko', comment: comment[String(answer)] ?? comment.mniejsza };
  },
  samples: { correct: 'mniejsza', wrong: 'podobna' },
};

// ───────────────────────────── kroki ─────────────────────────────

const f = (label: string, result: ReturnType<typeof term>, expr: LiveFormula['expr']): LiveFormula => ({ result: { ...result, label }, expr });

const steps: Array<Step<State>> = [
  {
    id: 'co', title: 'Co liczymy',
    what: `Marketing może zapłacić za pozyskanie gracza najwyżej tyle, ile gracz przyniesie przez ${HORIZON} dni. Mamy ${fmtInt(N)} nowych graczy z ostatnich ${TODAY} dni (po ${PER_DAY} dziennie), a aktywny gracz przynosi średnio ${zl(ARPDAU)} dziennie. Na scenie każdy wiersz to jedna [[kohorta]]: najstarsza (góra) ma za sobą ${fmtCount(LAST_DAY, 'dzień', 'dni', 'dni')}, najmłodsza (dół) dopiero zaczęła.

Wartość jednego dnia to szansa, że gracz tego dnia jeszcze gra, razy przychód aktywnego gracza. Sumujemy to po dniach: **wartość gracza = suma po dniach (szansa, że gracz jeszcze gra × przychód aktywnego gracza)**. Tak liczona [[wartość gracza w czasie]] (lifetime value, LTV) ma horyzont: „LTV ${HORIZON} dni” to suma po dniach 0–${HORIZON - 1}. Dzień 0 to dzień pierwszej sesji, więc szansa wynosi wtedy 1.`,
    why: 'Wartość gracza to [[wartość oczekiwana]] rozpisana dzień po dniu: suma „wartość × szansa”, gdzie szansa to szansa gry w danym dniu. Z danych widać szanse tylko dla dni, które już minęły, więc reszta będzie przewidywaniem.',
    formulas: () => [f('wartość dnia 0 [zł]', term('', ARPDAU, fmtFixed(ARPDAU, 2)), [term('szansa gry w dniu 0', 1, fmtFixed(1, 2)), '×', term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2))])],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'piec-dni', title: `${fmtCount(MANUAL_DAYS, 'dzień', 'dni', 'dni')} ręcznie`,
    what: `Załóżmy, że znamy szanse gry w pierwszych ${fmtCount(MANUAL_DAYS, 'dniu', 'dniach', 'dniach')}: ${fmtList(manualPcts())}. Na scenie każdy słupek to jeden dzień, a jego wysokość to szansa. Dodajemy szanse: ${['1', ...MANUAL_TERMS.map((r) => d3(r))].join(' + ')} = ${d3(MANUAL_DAYS_SUM)} dnia aktywnego w ${MANUAL_DAYS} dniach. Wartość jednego dnia to szansa × ${zl(ARPDAU)}, więc suma szans razy ${zl(ARPDAU)} daje wartość ${fmtCount(MANUAL_DAYS, 'dnia', 'dni', 'dni')}: ${fmtFixed(ARPDAU, 2)} × ${d3(MANUAL_DAYS_SUM)} = ${fmtFixed(MANUAL_LTV, 3)} zł.`,
    why: `Suma szans to oczekiwana liczba dni, w które gracz gra, a razem z przychodem aktywnego daje wartość gracza: pole pod słupkami razy ${zl(ARPDAU)}. Dla ${HORIZON} dni potrzebujemy szans z ${HORIZON} dni, a z danych znamy tylko ${TODAY}.`,
    formulas: () => [
      f(`dni aktywne (${MANUAL_DAYS} dni)`, term('', MANUAL_DAYS_SUM, d3(MANUAL_DAYS_SUM)), ['1', ...MANUAL_TERMS.flatMap((r, i) => ['+', term(`szansa w dniu ${i + 1}`, r, d3(r))])]),
      f(`LTV ${MANUAL_DAYS} dni [zł]`, term('', MANUAL_LTV, fmtFixed(MANUAL_LTV, 3)), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne', MANUAL_DAYS_SUM, d3(MANUAL_DAYS_SUM))]),
    ],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'naiwnie', title: 'Naiwnie: średnia z tego, co widać', predict: predictNaive,
    what: (s) => {
      const nv = naiveAverage(s.world, TODAY, ARPDAU), young = youngPlayers(s.world, TODAY, YOUNG_LIMIT);
      return `Spróbujmy najprostszego rachunku: ile do tej pory zarobiliśmy na jednym graczu. Zliczamy wszystkie dni, w których któryś gracz był aktywny i które już widać (${fmtInt(nv.days)}), mnożymy przez ${zl(ARPDAU)} i dzielimy przez liczbę graczy: ${fmtFixed(ARPDAU, 2)} × ${fmtInt(nv.days)} = ${fmtFixed(nv.total, 2)} zł, a ${fmtFixed(nv.total, 2)} / ${fmtInt(nv.players)} = ${fmtFixed(nv.mean, 2)} zł na gracza. Ramka na scenie obejmuje ${fmtCount(young, 'gracza', 'graczy', 'graczy')} (${fmtPct(young / N)} wszystkich), którzy mają od startu mniej niż ${fmtCount(YOUNG_LIMIT, 'dzień', 'dni', 'dni')}.`;
    },
    why: `Ta liczba mierzy, jak długo obserwujemy graczy, a nie ile gracz jest wart: młodzi gracze nie mieli jeszcze kiedy zagrać. Ich przyszłość nie jest zerem, tylko jeszcze nie nastąpiła (to [[cenzurowanie]]). Żeby policzyć ${HORIZON} dni, trzeba retencję zmierzyć uczciwie, w następnym kroku.`,
    formulas: (s) => {
      const nv = naiveAverage(s.world, TODAY, ARPDAU);
      return [
        f('łączny przychód do dziś [zł]', term('', nv.total, fmtFixed(nv.total, 2)), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne wszystkich graczy', nv.days, fmtInt(nv.days))]),
        f('średnio do dziś [zł]', term('', nv.mean, fmtFixed(nv.mean, 2)), [term('łączny przychód do dziś [zł]', nv.total, fmtFixed(nv.total, 2)), '/', term('liczba graczy', nv.players, fmtInt(nv.players))]),
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'retencja', title: 'Retencja z uciętych kohort',
    what: (s) => {
      const c = derived(s.world).counts, a = c.active[DAY_25], n = c.atRisk[DAY_25];
      return `Dla każdego dnia od startu liczymy odsetek aktywnych tylko wśród graczy, którzy ten dzień już przeżyli, czyli są obserwowani co najmniej do niego. Dzień 1 widzimy u ${fmtCount(c.atRisk[1], 'gracza', 'graczy', 'graczy')}, dzień ${DAY_25} u ${fmtCount(n, 'gracza', 'graczy', 'graczy')}, a dzień ${LAST_DAY} tylko u ${fmtCount(c.atRisk[LAST_DAY], 'gracza', 'graczy', 'graczy')} (najstarsza kohorta). W dniu ${DAY_25} było aktywnych ${fmtInt(a)} z ${fmtInt(n)}: ${fmtInt(a)} / ${fmtInt(n)} = ${pct1(a / n)}. Kropki na wykresie to takie odsetki dla dni 1–${LAST_DAY}; im więcej graczy, tym większa kropka.`;
    },
    why: `Każdy dzień oceniamy z tych, którzy mogli w nim być aktywni. Gdybyśmy dzielili przez wszystkich ${fmtInt(N)}, młode kohorty zaniżałyby każdy dzień ([[dojrzałość kohorty]]). Dalekie dni opierają się na garstce graczy, więc ich kropki są mniej pewne. Dopasowanie w następnym kroku zważy je liczbą graczy.`,
    formulas: (s) => {
      const c = derived(s.world).counts, a = c.active[DAY_25], n = c.atRisk[DAY_25];
      return [f(`retencja dnia ${DAY_25}`, term('', a / n, pct1(a / n), 'dane'), [term(`aktywni w dniu ${DAY_25}`, a, fmtInt(a)), '/', term(`gracze, którzy przeżyli dzień ${DAY_25}`, n, fmtInt(n))])];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'dopasowanie', title: 'Dopasowanie krzywej',
    what: (s) => {
      const dv = derived(s.world), a2 = Math.round(dv.power.a * 100) / 100, b2 = Math.round(dv.power.b * 100) / 100;
      const factor = Math.round(DAY_25 ** -b2 * 1000) / 1000, c = dv.counts, obs = c.active[DAY_25] / c.atRisk[DAY_25];
      return `Do kropek dopasowujemy [[krzywa retencji|krzywą retencji]] (retention curve), czyli retencję jako funkcję dnia. Wybieramy kształt potęgowy: retencja = a × dzień^(−b). Po zlogarytmowaniu obu stron ([[logarytm naturalny|ln]]) dostajemy prostą: ln retencja = ln a − b × ln dzień, więc dopasujemy ją [[metoda najmniejszych kwadratów|metodą najmniejszych kwadratów]], z wagą równą liczbie graczy w danym dniu (kropka z ${fmtInt(c.atRisk[1])} graczami liczy się ${krotnie(c.atRisk[1] / c.atRisk[LAST_DAY], 0)} mocniej niż kropka z ${fmtInt(c.atRisk[LAST_DAY])}).

Wyszło a = ${fmtFixed(a2, 2)} i b = ${fmtFixed(b2, 2)}: a to retencja w dniu 1, a b mówi, jak szybko retencja spada (większe b, szybszy spadek). Sprawdzenie dla dnia ${DAY_25}: ${fmtFixed(a2, 2)} × ${fmtFixed(factor, 3)} = ${fmtFixed(a2 * factor, 3)}, a w danych jest ${fmtFixed(obs, 3)}. Pojedyncza kropka z kilkudziesięciu graczy może odbiegać od krzywej, bo opiera się na garstce graczy.`;
    },
    why: `Dni ${TODAY}–${HORIZON - 1} trzeba przewidzieć, a do tego potrzebny jest kształt, który da się przedłużyć poza dane. Krzywa z dwiema liczbami jest takim kształtem. W kroku ${stepNo('przedluzenie')} ją przedłużymy.`,
    formulas: (s) => {
      const dv = derived(s.world), a2 = Math.round(dv.power.a * 100) / 100, b2 = Math.round(dv.power.b * 100) / 100, factor = Math.round(DAY_25 ** -b2 * 1000) / 1000;
      return [f(`retencja dnia ${DAY_25} z krzywej`, term('', a2 * factor, fmtFixed(a2 * factor, 3), 'krzywa'), [term('a', a2, fmtFixed(a2, 2)), '×', term(`dzień ${DAY_25} do potęgi −b`, factor, fmtFixed(factor, 3))])];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'przedluzenie', title: 'Przedłużenie i niepewność', controls: [HORIZON_PARAM],
    what: (s, env) => {
      const h = horizonOf(env), dv = derived(s.world), days = activeDaysOf((t) => curveAt(dv.power, t), h), [lo, hi] = ltvInterval(s.boot!.power, 'power', h, ARPDAU);
      return `Przedłużamy krzywą poza dane, do dnia ${h - 1}: to [[ekstrapolacja]] (extrapolation), czyli przewidywanie poza zakresem danych, z których dopasowano model. Linia ciągła to dni, które widzieliśmy, przerywana to dni, które przewidujemy. Wartość gracza liczymy jak w kroku ${stepNo('piec-dni')}: dni aktywne = 1 + ${d3(days - 1)} = ${d3(days)} (suma krzywej w dniach 1–${h - 1}), więc LTV ${fmtCount(h, 'dzień', 'dni', 'dni')} = ${fmtFixed(ARPDAU, 2)} × ${d3(days)} = ${fmtFixed(ARPDAU * days, 2)} zł.

Żeby ocenić niepewność, używamy [[bootstrap|bootstrapu]]: ${RESAMPLES} razy losujemy ze zwracaniem ${fmtInt(N)} graczy z własnych danych, dopasowujemy krzywą od nowa i liczymy LTV od nowa. Środkowe ${LEVEL_PCT}% wyników to przedział ${range2(lo, hi)} zł. Szerokość przedziału rośnie z horyzontem: dla ${fmtCount(30, 'dnia', 'dni', 'dni')} ${fmtFixed(width(s.boot!, 30), 2)} zł, dla ${HORIZON} dni ${fmtFixed(width(s.boot!, HORIZON), 2)} zł, dla roku ${fmtFixed(width(s.boot!, YEAR), 2)} zł.`;
    },
    why: `LTV to pole pod krzywą razy przychód aktywnego, więc im dalej poza dane, tym większa część pola pochodzi z przewidywania, a nie z pomiaru. Pas pokazuje tylko szum danych, czyli co by się zmieniło, gdyby gracze byli inni. Czy kształt krzywej jest dobry, sprawdzimy w kroku ${stepNo('ksztalt')}.`,
    formulas: (s, env) => {
      const h = horizonOf(env), days = activeDaysOf((t) => curveAt(derived(s.world).power, t), h);
      return [
        f(`dni aktywne (${fmtCount(h, 'dzień', 'dni', 'dni')})`, term('', days, d3(days), 'pole'), [term('dzień 0', 1, '1'), '+', term(`suma krzywej w dniach 1–${h - 1}`, days - 1, d3(days - 1), 'krzywa')]),
        f(`LTV ${fmtCount(h, 'dzień', 'dni', 'dni')} [zł]`, term('', ARPDAU * days, fmtFixed(ARPDAU * days, 2), 'pole'), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne', days, d3(days), 'pole')]),
      ];
    },
    apply: (s, env) => {
      const boot = bootstrapChunk(s.world, TODAY, env.rng(STREAM_BOOT), RESAMPLES);
      retentionBand(boot.power, 'power', bandDays(Math.max(horizonOf(env) - 1, SOLID_TO)));   // pas liczony raz, nie w klatce animacji
      return { ...s, phase: 6, boot };
    },
    animate: {
      duration: 2.6, lead: 'Wydłużamy krzywą poza dane, a pod nią rośnie pole dni aktywnych.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, ease(t))),
    },
  },
  {
    id: 'ksztalt', title: 'Niepewność kształtu', predict: predictShape,
    what: (s) => {
      const dv = derived(s.world), { p, e, el, eu, pl, pu } = ltvPair(s, HORIZON), g = gaps(s), b = dv.exp.b;
      const sep = eu < pl ? 'nie zachodzą na siebie' : 'częściowo się pokrywają';
      return `Dopasowujemy drugą krzywą: wykładniczą, retencja = a × e^(−b × dzień), gdzie e ≈ ${fmtFixed(Math.E, 3)} to stała, a e^(−b) mówi, jaką część retencji zostawia jeden dzień. Tu każdy dzień zostawia ${fmtFixed(Math.exp(-b) * 100, 1)}% poprzedniej wartości, czyli retencja maleje o stały procent. Obie krzywe przechodzą dość blisko kropek: potęgowa mija je średnio o ${fmtFixed(g.gp, 1)} punktu procentowego, wykładnicza o ${fmtFixed(g.ge, 1)}.

Po dniu ${LAST_DAY} krzywe się rozchodzą. LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')} z krzywej wykładniczej wynosi ${zl(e)} ${range2(el, eu)}, a z potęgowej ${zl(p)} ${range2(pl, pu)}; przedziały ${sep}. Na osi do ${fmtCount(YEAR, 'dnia', 'dni', 'dni')} widać, że to dopiero początek: LTV roku to ${zl(ltvOf(dv.power, YEAR, ARPDAU))} z krzywej potęgowej i ${zl(ltvOf(dv.exp, YEAR, ARPDAU))} z wykładniczej.`;
    },
    why: 'Bootstrap mierzy szum danych, a nie to, czy wybraliśmy dobry kształt krzywej. Błąd wyboru kształtu trzeba pokazać osobno: policzyć LTV dla kilku sensownych kształtów i podać wszystkie.',
    formulas: (s) => {
      const dv = derived(s.world), dp = activeDaysOf((t) => curveAt(dv.power, t), HORIZON), de = activeDaysOf((t) => curveAt(dv.exp, t), HORIZON);
      return [
        f('LTV potęgowa [zł]', term('', ARPDAU * dp, fmtFixed(ARPDAU * dp, 2), 'krzywa'), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne (potęgowa)', dp, d3(dp))]),
        f('LTV wykładnicza [zł]', term('', ARPDAU * de, fmtFixed(ARPDAU * de, 2), 'krzywa'), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne (wykładnicza)', de, d3(de))]),
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const { p, e, el, eu, pl, pu } = ltvPair(s, HORIZON), truth = truthLtv(STEP_CFG, HORIZON, ARPDAU);
      const inP = pl <= truth && truth <= pu, inE = el <= truth && truth <= eu;
      const w = widthRatio(s);
      const lo = Math.min(el, pl), hi = Math.max(pu, eu), loName = el <= pl ? 'wykładniczej' : 'potęgowej', hiName = pu >= eu ? 'potęgowej' : 'wykładniczej';
      return `LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')} wynosi około ${zl(p)} według krzywej potęgowej (przedział z danych ${range2(pl, pu)} zł), ale ${zl(e)} według krzywej wykładniczej (${range2(el, eu)} zł). W tym świecie znamy prawdę: ${fmtFixed(ARPDAU, 2)} × ${d3(truthActiveDays(STEP_CFG, HORIZON))} = ${zl(truth)}. Leży ona ${inP ? 'w przedziale' : 'poza przedziałem'} krzywej potęgowej i ${inE ? 'w przedziale' : 'poza przedziałem'} krzywej wykładniczej.

Uczciwy raport: „LTV ${fmtCount(HORIZON, 'dzień', 'dni', 'dni')} jest między ${zl(lo)} a ${zl(hi)}”: od dolnego końca przedziału krzywej ${loName} do górnego końca przedziału krzywej ${hiName}. Za ${fmtCount(EXTRA_DAYS, 'dzień', 'dni', 'dni')} (najstarsza kohorta będzie miała ${TODAY + EXTRA_DAYS - 1} dni) przedział krzywej potęgowej zwęziłby się z ${fmtFixed(w.before, 2)} zł do ${fmtFixed(w.after, 2)} zł, bo przewidywanie zamieni się w pomiar.`;
    },
    why: (s) => `Zamykamy pytanie liczbą z widełkami, które obejmują też niepewność modelu. Decyzja marketingu: płacić za pozyskanie najwyżej około ${zl(ltvPair(s, HORIZON).e)}, czyli tyle, ile daje ostrożniejsza krzywa, dopóki dane nie rozstrzygną kształtu.`,
    formulas: () => [f(`LTV ${HORIZON} dni (prawda) [zł]`, term('', truthLtv(STEP_CFG, HORIZON, ARPDAU), fmtFixed(truthLtv(STEP_CFG, HORIZON, ARPDAU), 2), 'prawda'), [term('przychód aktywnego [zł]', ARPDAU, fmtFixed(ARPDAU, 2)), '×', term('dni aktywne (prawda)', truthActiveDays(STEP_CFG, HORIZON), d3(truthActiveDays(STEP_CFG, HORIZON)))])],
    apply: (s, env) => ({ ...s, phase: 8, later: bootstrapChunk(s.world, TODAY + EXTRA_DAYS, env.rng(STREAM_LATER), RESAMPLES) }),
  },
];

/** Szerokość przedziału LTV (krzywa potęgowa) dziś i po dodatkowych dniach — ze stanu po kroku „odpowiedź”. */
function widthRatio(s: State): { before: number; after: number } {
  return { before: width(s.boot!, HORIZON), after: width(s.later!, HORIZON) };
}

const lesson: Lesson<State> = {
  id: '14.8', title: `Ile przyniesie nowy gracz przez ${HORIZON} dni, skoro widzieliśmy tylko ${TODAY}?`, part: 14, level: 'pogłębienie', requires: ['14.7', '6.8'], defaultSeed: DEFAULT_SEED_X,
  question: `Marketing może zapłacić za pozyskanie gracza najwyżej tyle, ile gracz przyniesie przez ${HORIZON} dni. Mamy ${fmtInt(N)} nowych graczy z ostatnich ${TODAY} dni (po ${PER_DAY} dziennie), najstarsza kohorta gra od ${fmtCount(LAST_DAY, 'dnia', 'dni', 'dni')}, najmłodsza dopiero zaczęła. Aktywny gracz przynosi średnio ${zl(ARPDAU)} dziennie. **Ile wynosi wartość gracza po ${HORIZON} dniach i jak bardzo możemy się mylić?**`,
  params: [HORIZON_DEF], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
