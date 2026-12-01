import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { probAtLeastOnce } from '../../stats/prob';
import {
  DEFAULT_N, DEFAULT_SEED_X, RULE_MIN_N, SMALL_N, HANGS, HANGS_BY, LEVEL, N, N_BETA, N_MAX, N_MIN, P_HANG, RATE, RULE, SAMPLE_N, SIZES, WEIGHT, CLASS_NAMES,
  drawHangs, drawOver, drawSrs, exactBound, hangsIn, hypergeomZero, overStats, ruleBound, sessionsExact, sessionsRule, shareNoWeights, shareWeighted,
  stepNo, trueShare, weightSum, zeroChance,
} from './model';
import { sandbox } from './sandbox';
import { XR, chance, chartScene, gridScene, oldBuildText, pct, type Mark } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Numery sesji z zawieszeniem (cały dzień). */
  hangs: readonly number[];
  /** Próba równomierna 2% (krok 1) i próba z nadpróbkowaniem (kroki 2–3): numery sesji. */
  srs: readonly number[];
  over: readonly number[];
  /** Liczba sesji z suwaka kroku 6. */
  n: number;
}

const clampN = (v: number): number => Math.min(N_MAX, Math.max(N_MIN, Math.round(v)));
const setup = (env: Env): State => ({ phase: 0, hangs: drawHangs(env), srs: [], over: [], n: clampN(Number(env.params.n ?? DEFAULT_N)) });

const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const hangsPhrase = (k: number): string => (k === 0 ? 'nie ma ani jednego zawieszenia' : `${verbFor(k, 'jest', 'są', 'jest')} ${fmtCount(k, 'zawieszenie', 'zawieszenia', 'zawieszeń')}`);
const chanceTerm = (label: string, p: number): FormulaTerm => T(label, p, fmtNum(p, 4));

// ───────────── znaczniki na osi szans ─────────────

const oldMark = (n: number): Mark => ({ key: 'stary', p: P_HANG, color: 'ink', text: oldBuildText(n), dy: 0.55 });
const newMark = (p: number, extra: Partial<Mark> = {}): Mark => ({ key: 'nowy', p, color: 'accent', text: `${chance(p)}: zero w ${pct(zeroChance(p, N_BETA))} prób`, dy: 0.7, textColor: 'accent', ...extra });
const BOUND = ruleBound(N_BETA);
const X_MAX = 0.02;

const chartZero = (caption: string, marks: Mark[], extra: { band?: number } = {}): SceneSpec =>
  chartScene({ n: N_BETA, xMax: X_MAX, marks, caption, ...extra });

const view = (s: State): SceneSpec => {
  switch (s.phase) {
    case 0: return gridScene({ hangs: s.hangs, sample: null, caption: 'Niebieskie klocki to sesje dnia, wyższe lampki to zawieszenia.' });
    case 1: return gridScene({ hangs: s.hangs, sample: s.srs, caption: 'Pomarańczowe klocki z prawej to sesje wylosowane do próby.' });
    case 2: return gridScene({ hangs: s.hangs, sample: s.over, caption: 'W próbie są wszystkie zawieszenia i niewielka część pozostałych sesji.' });
    case 3: return gridScene({ hangs: s.hangs, sample: s.over, table: overStats(s.over, s.hangs), caption: 'Tabela pod sceną: ta sama próba według klas sprzętu.' });
    case 4: return chartZero(`Krzywa: szansa zera zawieszeń w teście przy każdej możliwej szansie zawieszenia. Kreska: ${fmtPct(LEVEL)}.`, [oldMark(N_BETA)]);
    case 5: return chartZero(`Znacznik stoi na krzywej tuż pod kreską ${fmtPct(LEVEL)}.`, [oldMark(N_BETA), newMark(BOUND)]);
    case 6: {
      const n = s.n, p = ruleBound(n);
      return chartScene({
        n, xMax: X_MAX, marks: [oldMark(n), { key: 'regula', p, color: 'accent' }],
        labels: [{ key: 'regula', pos: [XR, 4.3, 0.2], text: `reguła trzech: ${fmtInt(RULE)} / ${fmtInt(n)} = ${chance(p)}`, style: 'normal', color: 'accent', anchor: 'right', tags: ['regula'] }],
        caption: `Suwak zmienia liczbę sesji: im więcej sesji, tym szybciej krzywa opada pod kreskę ${fmtPct(LEVEL)}.`,
      });
    }
    default: return chartZero('Pogrubiony odcinek: szanse zawieszenia, które zero w próbie jeszcze dopuszcza.', [oldMark(N_BETA), newMark(BOUND)], { band: BOUND });
  }
};

// ───────────── predykcje ─────────────

export const PREDICT_SAMPLE = 'p510-p-proba';
export const PREDICT_ZERO = 'p510-p-zero';
const EXPECTED_SAMPLE = SAMPLE_N * P_HANG;

export function sampleVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - EXPECTED_SAMPLE);
  return d <= 1 ? 'trafione' : d <= 3 ? 'blisko' : 'daleko';
}
export function zeroVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - 100 * zeroChance(P_HANG, N_BETA));
  return d <= 3 ? 'trafione' : d <= 10 ? 'blisko' : 'daleko';
}

const predictSample: PredictTask = {
  kind: 'predykcja', id: PREDICT_SAMPLE, title: 'ile zawieszeń w zwykłej próbie',
  prompt: `Losujemy ${fmtPct(RATE)} sesji dnia, czyli ${fmtInt(SAMPLE_N)} sesji, każdą z taką samą szansą. **Ile zawieszeń zobaczysz w tej próbie?** Wpisz liczbę. Może być ułamek: tyle wychodzi średnio przy wielu takich próbach.`,
  input: { type: 'number', min: 0, max: HANGS, step: 0.1, format: (v) => fmtNum(v, 1) },
  hints: [
    'Próba bierze tę samą część sesji, co część zawieszeń. Zawieszenia nie mają w niej żadnego pierwszeństwa.',
    'Policz, jaki ułamek dnia trafia do próby, i zastosuj go do wszystkich zawieszeń dnia.',
    `oczekiwane zawieszenia = liczba sesji w próbie × szansa zawieszenia = ${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(EXPECTED_SAMPLE, 1)}`,
  ],
  explanation: `Próba o ${fmtInt(SAMPLE_N)} sesjach ma średnio ${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(EXPECTED_SAMPLE, 1)} zawieszenia.`,
  reveal: (answer, state) => {
    const st = state as State, k = hangsIn(st.srs, st.hangs), verdict = sampleVerdict(Number(answer));
    const lucky = `W tym losowaniu ${hangsPhrase(k)}, ale to wynik jednej próby. Rachunek mówi, ile wychodzi średnio.`;
    const comment = verdict === 'trafione' ? `Zgadza się z rachunkiem: ${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(EXPECTED_SAMPLE, 1)}. ${lucky}`
      : verdict === 'blisko' ? `Blisko, ale rachunek daje mniej: ${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(EXPECTED_SAMPLE, 1)}. ${lucky}`
        : `To za dużo: próba bierze ${fmtPct(RATE)} sesji, więc średnio też ok. ${fmtPct(RATE)} zawieszeń: ${fmtPct(RATE)} z ${fmtInt(HANGS)} to ${fmtNum(RATE * HANGS, 1)}.${Math.abs(Number(answer) - SAMPLE_N * P_HANG * 10) <= 0.5 ? ` ${fmtNum(SAMPLE_N * P_HANG * 10, 0)} wychodzi, gdy szansę ${chance(P_HANG)} potraktujesz jak ${chance(P_HANG * 10)} (${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG * 10, 2)} = ${fmtNum(SAMPLE_N * P_HANG * 10, 0)}).` : ''} ${lucky}`;
    return { truthText: `średnio ${fmtNum(EXPECTED_SAMPLE, 1)}; w tym losowaniu ${fmtInt(k)}`, verdict, comment };
  },
  samples: { correct: 0.5, wrong: 6 },
};

const zeroNow = zeroChance(P_HANG, N_BETA);
const predictZero: PredictTask = {
  kind: 'predykcja', id: PREDICT_ZERO, title: 'szansa zera przy niezmienionej szansie',
  prompt: `Build 1.5 sprawdzono na ${fmtInt(N_BETA)} sesjach i nie zanotowano żadnego zawieszenia. **Gdyby poprawka niczego nie zmieniła (szansa zawieszenia nadal ${chance(P_HANG)}), jaka byłaby szansa zobaczenia zera zawieszeń w ${fmtInt(N_BETA)} sesjach?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Zero zawieszeń oznacza, że każda z kolejnych sesji musiała się obejść bez zawieszenia.',
    'Szansa, że jedna sesja obejdzie się bez zawieszenia, to 1 − szansa zawieszenia. Taka szansa musi się spełnić w każdej sesji testu.',
    `szansa zera = (1 − szansa zawieszenia) do potęgi liczba sesji = (1 − ${fmtNum(P_HANG, 3)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroNow)}`,
  ],
  explanation: `Szansa zera to (1 − ${fmtNum(P_HANG, 3)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroNow)}.`,
  reveal: (answer) => {
    const verdict = zeroVerdict(Number(answer));
    const comment = verdict === 'trafione' ? `Zgadza się. Przy niezmienionej szansie test ma średnio ${fmtInt(N_BETA)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(N_BETA * P_HANG, 1)} zawieszenia, więc zero zdarza się często: w mniej więcej co trzecim takim teście.`
      : verdict === 'blisko' ? `Blisko. Dokładny rachunek: (1 − ${fmtNum(P_HANG, 3)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroNow)}, czyli mniej więcej co trzeci test kończy się zerem.`
        : Number(answer) < 100 * zeroNow ? `To za mało. Test ma średnio ${fmtInt(N_BETA)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(N_BETA * P_HANG, 1)} zawieszenia, więc zero nie jest rzadkością: wypada w ${pct(zeroNow)} testów.`
          : `To za dużo. Zero zdarza się często, ale nie prawie zawsze: wypada w ${pct(zeroNow)} testów.`;
    return { truthText: pct(zeroNow), verdict, comment };
  },
  samples: { correct: Math.round(100 * zeroNow), wrong: 1 },
};

// ───────────── kroki ─────────────

const expectedCommon = RATE * (N - HANGS);

const steps: Array<Step<State>> = [
  {
    id: 'rzadkie', title: 'Rzadkie w zwykłej próbie', predict: predictSample,
    what: (s) => `Losujemy ${fmtPct(RATE)} sesji dnia, czyli ${fmtInt(SAMPLE_N)} sesji. W tym losowaniu w próbie ${hangsPhrase(hangsIn(s.srs, s.hangs))}. Średnio wychodzi ${fmtInt(SAMPLE_N)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(EXPECTED_SAMPLE, 1)} zawieszenia.`,
    why: `Zwykła próba prawie nie zawiera rzadkich przypadków: zwykle jest w niej jeden albo żaden. Szansa, że nie będzie ani jednego, to ok. ${pct(zeroChance(P_HANG, SAMPLE_N))}, czyli mniej więcej co druga taka próba nie ma żadnego zawieszenia (dokładnie, bo losujemy bez zwracania: ${pct(hypergeomZero(SAMPLE_N))}). Z takiej próby nie opiszemy, gdzie i kiedy klient się zawiesza.`,
    formulas: (): LiveFormula[] => [
      { result: T('oczekiwane zawieszenia', EXPECTED_SAMPLE, fmtNum(EXPECTED_SAMPLE, 1), 'zawieszenie'), expr: [T('sesji w próbie', SAMPLE_N, fmtInt(SAMPLE_N), 'proba'), '×', chanceTerm('szansa zawieszenia', P_HANG)] },
      { result: T('szansa zera zawieszeń', zeroChance(P_HANG, SAMPLE_N), pct(zeroChance(P_HANG, SAMPLE_N)), 'proba'), expr: ['(1 −', chanceTerm('szansa zawieszenia', P_HANG), ') do potęgi', T('sesji w próbie', SAMPLE_N, fmtInt(SAMPLE_N), 'proba')] },
    ],
    apply: (s, env) => ({ ...s, phase: 1, srs: drawSrs(env) }),
    animate: {
      duration: 1.5, lead: 'Losujemy sesje do próby i układamy je po prawej.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : gridScene({ hangs: next.hangs, sample: next.srs, grow: ease(t), caption: 'Pomarańczowe klocki z prawej to sesje wylosowane do próby.' })),
    },
  },
  {
    id: 'nadprobkowanie', title: 'Nadpróbkowanie',
    what: (s) => {
      const st = overStats(s.over, s.hangs);
      return `Zostawiamy wszystkie ${fmtInt(HANGS)} zawieszeń i dokładamy ${fmtPct(RATE)} pozostałych sesji, każdą losowo. To [[nadpróbkowanie]] (oversampling): rzadki przypadek trafia do próby z większą szansą niż reszta. Średnio próba ma ${fmtInt(HANGS)} + ${fmtNum(expectedCommon, 1)} = ${fmtNum(HANGS + expectedCommon, 1)} sesji; w tym losowaniu ma ich ${fmtInt(st.rows)}, w tym ${fmtInt(st.hang)} z zawieszeniem. Bez wag zawieszenia to ${fmtInt(st.hang)} / ${fmtInt(st.rows)} = ${pct(shareNoWeights(st.hang, st.common))} próby.`;
    },
    why: (s) => {
      const st = overStats(s.over, s.hangs), w = weightSum(st.hang, st.common);
      return `Mamy komplet zawieszeń do opisu, ale proporcje są przekłamane: ${pct(shareNoWeights(st.hang, st.common))} zamiast ${pct(P_HANG)}. Dlatego każdy wiersz dostaje [[waga|wagę]] (weight) = 1 / [[szansa wylosowania]]. Zawieszenie: 1 / 1 = 1. Zwykła sesja: 1 / ${fmtNum(RATE, 2)} = ${fmtInt(WEIGHT)}. Suma wag = ${fmtInt(st.hang)} × 1 + ${fmtInt(st.common)} × ${fmtInt(WEIGHT)} = ${fmtInt(w)}, a odsetek z wagami = ${fmtInt(st.hang)} / ${fmtInt(w)} = ${pct(shareWeighted(st.hang, st.common))}. Prawda w całości to ${fmtInt(HANGS)} / ${fmtInt(N)} = ${pct(P_HANG)}; różnica to szum losowania zwykłych sesji.`;
    },
    formulas: (s): LiveFormula[] => {
      const st = overStats(s.over, s.hangs), w = weightSum(st.hang, st.common);
      return [
        { result: T('odsetek bez wag', shareNoWeights(st.hang, st.common), pct(shareNoWeights(st.hang, st.common)), 'zawieszenie'), expr: [T('zawieszeń w próbie', st.hang, fmtInt(st.hang), 'zawieszenie'), '/', T('sesji w próbie', st.rows, fmtInt(st.rows), 'proba')] },
        { result: T('odsetek z wagami', shareWeighted(st.hang, st.common), pct(shareWeighted(st.hang, st.common)), 'zawieszenie'), expr: [T('zawieszeń w próbie', st.hang, fmtInt(st.hang), 'zawieszenie'), '/', T('suma wag próby', w, fmtInt(w), 'proba')] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 2, over: drawOver(env, s.hangs) }),
  },
  {
    id: 'klasy', title: 'Gdzie się zawiesza',
    what: (s) => {
      const st = overStats(s.over, s.hangs), [a, b, c] = st.byClass;
      const f = (x: { hang: number; common: number }): string => `${fmtInt(x.hang)} / (${fmtInt(x.hang)} + ${fmtInt(x.common)} × ${fmtInt(WEIGHT)}) = ${fmtInt(x.hang)} / ${fmtInt(weightSum(x.hang, x.common))} = ${pct(shareWeighted(x.hang, x.common))}`;
      return `Rozbijamy tę samą próbę na klasy sprzętu (tabela pod sceną). Słaby sprzęt: odsetek = ${f(a)}. Średni: ${pct(shareWeighted(b.hang, b.common))}, mocny: ${pct(shareWeighted(c.hang, c.common))}. Prawda w całości: ${fmtInt(HANGS_BY[0])} / ${fmtInt(SIZES[0])} = ${pct(trueShare(0))}, ${fmtInt(HANGS_BY[1])} / ${fmtInt(SIZES[1])} = ${pct(trueShare(1))}, ${fmtInt(HANGS_BY[2])} / ${fmtInt(SIZES[2])} = ${pct(trueShare(2))}.`;
    },
    why: `Z równomiernej próby ${fmtPct(RATE)} na słabym sprzęcie zobaczylibyśmy średnio ${fmtInt(HANGS_BY[0])} × ${fmtNum(RATE, 2)} = ${fmtNum(HANGS_BY[0] * RATE, 1)} zawieszenia, czyli żadnego opisu. Z nadpróbkowania mamy wszystkie ${fmtInt(HANGS_BY[0])} i jednocześnie uczciwy odsetek. Różnice od prawdy to szum losowania zwykłych sesji: im mniej ich w klasie, tym większy.`,
    formulas: (s): LiveFormula[] => {
      const st = overStats(s.over, s.hangs);
      return CLASS_NAMES.map((name, c) => {
        const x = st.byClass[c];
        return {
          result: T(`odsetek: ${name} sprzęt`, shareWeighted(x.hang, x.common), pct(shareWeighted(x.hang, x.common)), 'zawieszenie'),
          expr: [T('zawieszeń', x.hang, fmtInt(x.hang), 'zawieszenie'), '/ (', T('zawieszeń', x.hang, fmtInt(x.hang), 'zawieszenie'), '+', T('sesji bez zawieszenia', x.common, fmtInt(x.common), 'proba'), '×', T('waga', WEIGHT, fmtInt(WEIGHT)), ')'],
        };
      });
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'zero', title: `Zero w ${fmtInt(N_BETA)} sesjach`, predict: predictZero,
    what: `Przełączamy scenę na oś szans. Gdyby build 1.5 niczego nie zmienił, szansa zawieszenia nadal wynosiłaby ${chance(P_HANG)}. Szansa zera zawieszeń w ${fmtInt(N_BETA)} sesjach to dopełnienie szansy, że zawieszenie pojawi się [[co najmniej raz]]: ${fmtInt(100)}% − ${pct(probAtLeastOnce(P_HANG, N_BETA))} = ${pct(zeroNow)}. Pomarańczowa krzywa pokazuje tę szansę dla każdej możliwej szansy zawieszenia, znacznik to stary build.`,
    why: `Zero nie dowodzi poprawy: przy niezmienionej szansie taki wynik zdarza się w ${pct(zeroNow)} testów, mniej więcej co trzeci raz. Wynik „0 z ${fmtInt(N_BETA)}” trzeba więc przeliczyć na to, jakie szanse zawieszenia jeszcze z nim pasują. Robimy to w kroku ${stepNo('regula')}.`,
    formulas: (): LiveFormula[] => [
      { result: T('szansa zera zawieszeń', zeroNow, pct(zeroNow), 'krzywa'), expr: ['(1 −', chanceTerm('szansa zawieszenia', P_HANG), ') do potęgi', T('sesji w teście', N_BETA, fmtInt(N_BETA))] },
    ],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'regula', title: 'Reguła trzech',
    what: `Szukamy największej szansy zawieszenia, przy której zero w ${fmtInt(N_BETA)} sesjach zdarza się jeszcze w co najmniej ${fmtPct(LEVEL)} testów: (1 − szansa) do potęgi ${fmtInt(N_BETA)} = ${fmtNum(LEVEL, 2)}. Dokładny rachunek daje ${chance(exactBound(N_BETA))}, a [[reguła trzech]] (rule of three) jednym dzieleniem: ${fmtInt(RULE)} / ${fmtInt(N_BETA)} = ${chance(BOUND)}. Sprawdzenie: (1 − ${fmtNum(BOUND, 4)}) do potęgi ${fmtInt(N_BETA)} = ${pct(zeroChance(BOUND, N_BETA))}.`,
    why: `Zero w ${fmtInt(N_BETA)} sesjach nie wskazuje jednej szansy, ale ucina górę: szansa zawieszenia jest najpewniej poniżej ${chance(BOUND)}. „Najpewniej” znaczy tu: przy większej szansie takie zero zdarzałoby się w mniej niż ${fmtPct(LEVEL)} testów. To granica, nie oszacowanie: nie wiemy, czy szansa wynosi ${chance(BOUND)}, ${chance(P_HANG)} czy mniej. Reguła działa dobrze, gdy liczba sesji jest większa niż ok. ${fmtInt(RULE_MIN_N)}; przy ${fmtInt(SMALL_N)} sesjach daje ${fmtNum(100 * ruleBound(SMALL_N), 1)}% wobec dokładnych ${fmtNum(100 * exactBound(SMALL_N), 1)}%.`,
    formulas: (): LiveFormula[] => [
      { result: T('granica z reguły trzech', BOUND, chance(BOUND), 'granica'), expr: [T('licznik reguły', RULE, fmtInt(RULE)), '/', T('sesji w teście', N_BETA, fmtInt(N_BETA))] },
      { result: T('granica dokładna', exactBound(N_BETA), chance(exactBound(N_BETA)), 'granica'), expr: ['1 −', T('poziom', LEVEL, fmtNum(LEVEL, 2)), 'do potęgi (1 /', T('sesji w teście', N_BETA, fmtInt(N_BETA)), ')'] },
      { result: T('szansa zera przy tej granicy', zeroChance(BOUND, N_BETA), pct(zeroChance(BOUND, N_BETA)), 'granica'), expr: ['(1 −', chanceTerm('szansa zawieszenia', BOUND), ') do potęgi', T('sesji w teście', N_BETA, fmtInt(N_BETA))] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.4, lead: 'Przesuwamy znacznik po krzywej od zera w prawo, aż szansa zera spadnie do kreski.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p = lerp(0, BOUND, ease(t));
        return chartZero(`Znacznik stoi na krzywej tuż pod kreską ${fmtPct(LEVEL)}.`, [oldMark(N_BETA), newMark(p, { grow: phase(t, 0, 0.1), textOpacity: phase(t, 0.7, 1) })]);
      },
    },
  },
  {
    id: 'ile', title: `Ile sesji, żeby wykluczyć ${chance(P_HANG)}`, controls: ['n'],
    what: (s) => `Odwracamy pytanie: ile sesji bez zawieszenia trzeba, żeby wykluczyć szansę ${chance(P_HANG)}? Z reguły: liczba sesji = ${fmtInt(RULE)} / szansa = ${fmtInt(RULE)} / ${fmtNum(P_HANG, 3)} = ${fmtInt(sessionsRule(P_HANG))} (dokładnie ${fmtInt(sessionsExact(P_HANG))}). Przy ${fmtInt(sessionsRule(P_HANG))} sesjach i niezmienionej szansie zero wypada jeszcze w ${pct(zeroChance(P_HANG, sessionsRule(P_HANG)))} testów, tuż pod ${fmtPct(LEVEL)}. Suwak „Liczba sesji w teście” pokazuje, jak szansa zera przy ${chance(P_HANG)} maleje z liczbą sesji: teraz ${fmtInt(s.n)} sesji daje ${pct(zeroChance(P_HANG, s.n))}.`,
    why: `To plan testu w liczbach: żeby wykluczyć szansę p, trzeba ok. ${fmtInt(RULE)} / p sesji bez żadnego zawieszenia. Im rzadsze zdarzenie, tym więcej sesji: przy szansie ${fmtInt(10)} razy mniejszej trzeba ${fmtInt(10)} razy więcej. Samo „zero” niczego nie rozstrzyga, jeśli sesji jest za mało.`,
    formulas: (s): LiveFormula[] => [
      { result: T('sesji do wykluczenia', sessionsRule(P_HANG), fmtInt(sessionsRule(P_HANG)), 'granica'), expr: [T('licznik reguły', RULE, fmtInt(RULE)), '/', chanceTerm('szansa starego buildu', P_HANG)] },
      { result: T('szansa zera przy tej szansie', zeroChance(P_HANG, s.n), pct(zeroChance(P_HANG, s.n)), 'krzywa'), expr: ['(1 −', chanceTerm('szansa starego buildu', P_HANG), ') do potęgi', T('sesji w teście', s.n, fmtInt(s.n))] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Zdanie do raportu: „w ${fmtInt(N_BETA)} sesjach build 1.5 nie miał ani jednego zawieszenia; szansa zawieszenia jest najpewniej poniżej ${chance(BOUND)}, a to nie wyklucza dawnych ${chance(P_HANG)}”. Pogrubiony odcinek na osi pokazuje, które szanse zero w próbie jeszcze dopuszcza. Żeby wykluczyć ${chance(P_HANG)}, trzeba ok. ${fmtInt(sessionsRule(P_HANG))} sesji bez żadnego zawieszenia.`,
    why: 'Takie zdanie nie przesadza w żadną stronę: nie twierdzi, że zawieszeń nie ma (zero w próbie to nie zero w świecie), i nie twierdzi, że poprawka nie działa. Do opisu samych zawieszeń, czyli gdzie i na jakim sprzęcie, służy nadpróbkowanie z wagami.',
    formulas: (): LiveFormula[] => [
      { result: T('granica z reguły trzech', BOUND, chance(BOUND), 'granica'), expr: [T('licznik reguły', RULE, fmtInt(RULE)), '/', T('sesji w teście', N_BETA, fmtInt(N_BETA))] },
      { result: T('sesji do wykluczenia', sessionsRule(P_HANG), fmtInt(sessionsRule(P_HANG)), 'granica'), expr: [T('licznik reguły', RULE, fmtInt(RULE)), '/', chanceTerm('szansa starego buildu', P_HANG)] },
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.10',
  title: `Zero zawieszeń w ${fmtInt(N_BETA)} sesjach — czyli problem zniknął?`,
  part: 5, level: 'pogłębienie', requires: ['5.9'], defaultSeed: DEFAULT_SEED_X,
  question: `Zawieszenie klienta (klient przestaje odpowiadać i trzeba go zabić) zdarza się w ${chance(P_HANG)} sesji, czyli ok. ${fmtInt(HANGS)} razy na ${fmtInt(N)} sesji dziennie. Build 1.5 z poprawką sprawdzono na ${fmtInt(N_BETA)} sesjach kanału beta: zero zawieszeń. Kierownik pyta: „czyli build 1.5 nie ma już zawieszeń?”. Co wolno powiedzieć? I jak w ogóle badać tak rzadkie zdarzenie?`,
  params: [{ id: 'n', label: 'Liczba sesji w teście', kind: 'slider', default: DEFAULT_N, min: N_MIN, max: N_MAX, step: 100, format: (v) => fmtInt(v) }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

