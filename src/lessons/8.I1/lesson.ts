/**
 * LEKCJA 8.I1 „Krzywa Kaplana–Meiera” — karta na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.I1.md. Kroki 1–6: 12 graczy z premiery (stałe); od kroku 7 kohorta 400 graczy z ziarna.
 * Szablon wymaga „świata bez efektu”: pytamy, czy tydzień zostaje dokładnie połowa (z = (odsetek − 50%) / błąd).
 */
import { ease, lerp } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, normalNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { medianSurvival } from '../../stats/survival';
import {
  BOOT_RESAMPLES,
  CHECK_DAYS,
  COHORT_N,
  DAY,
  DEFAULT_SEED_I1,
  HALF,
  LEVEL,
  STREAM_COHORT,
  WINDOW,
  bootstrapper,
  cohortData,
  countCensored,
  kmTest,
  naiveDropped,
  naiveLost,
  pointAt,
  zParts,
  type Data,
} from './model';
import { CARD_FRAME_12, CARD_FRAME_30, KM7_12, NAIVE_DROP12, NAIVE_LOST12, ROWS12, S12, curtain, curve, lifelines, table12, tableCohort } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;
export const BUILD = '1.5';

// ───────────────────────────── liczby ─────────────────────────────
const cens12 = S12.events.filter((e) => e === 0).length;
const left12 = S12.events.length - cens12;
const lostBy7 = S12.times.filter((t, i) => t <= DAY && S12.events[i] === 1).length;
const censBy7 = S12.times.filter((t, i) => t < DAY && S12.events[i] === 0).length;
const MEDIAN12 = medianSurvival(S12.times, S12.events).time;

/** Liczby kohorty pokazywane w krokach (z bieżącego stanu). */
export function cohortNums(d: Data) {
  const c = d.cohort;
  const p7 = pointAt(c, DAY);
  const rows = CHECK_DAYS.map((day) => {
    const p = pointAt(c, day);
    return { day, survival: p.survival, lower: p.lower, upper: p.upper, atRisk: p.atRisk };
  });
  return { n: c.times.length, cens: countCensored(c), p7, rows, last: rows[rows.length - 1], lost: naiveLost(c), dropped: naiveDropped(c), median: medianSurvival(c.times, c.events).time };
}

const frac = (label: string, a: number, b: number): FormulaTerm => ({ label, value: a / b, text: `${fmtInt(a)} / ${fmtInt(b)}` });
const num = (label: string, value: number, digits: number, tag?: string): FormulaTerm => ({ label, value, text: fmtFixed(value, digits), ...(tag ? { tag } : {}) });
const pctTerm = (label: string, value: number, digits = 1, tag?: string): FormulaTerm => ({ label, value, text: fmtPct(value, digits), ...(tag ? { tag } : {}) });

/** Wzór „szansa przetrwania dnia = 1 − odeszli / narażeni” dla wiersza tabeli 12 graczy. */
const dayFormula = (k: number): LiveFormula => {
  const r = ROWS12[k];
  return { result: num(`szansa przetrwania dnia ${fmtInt(r.time)}`, 1 - r.events / r.atRisk, 3, 'szansa'), expr: ['1', '−', frac('odeszli / narażeni', r.events, r.atRisk)] };
};
/** Odsetek po wierszu k jako iloczyn ułamków (narażeni − odeszli) / narażeni. */
const productFormula = (k: number): LiveFormula => {
  const expr: LiveFormula['expr'] = [];
  for (let j = 0; j <= k; j++) {
    const r = ROWS12[j];
    if (j > 0) expr.push('×');
    expr.push(frac(`szansa przetrwania dnia ${fmtInt(r.time)}`, r.atRisk - r.events, r.atRisk));
  }
  return { result: num(`odsetek przetrwałych do dnia ${fmtInt(ROWS12[k].time)}`, ROWS12[k].survival, 3, 'krzywa'), expr };
};
const rowIndex = (day: number): number => ROWS12.findIndex((r) => r.time === day);
const dayText = (k: number): string => {
  const r = ROWS12[k];
  return `dzień ${fmtInt(r.time)}: ${fmtCount(r.atRisk, 'narażony', 'narażonych', 'narażonych')}, szansa = 1 − ${fmtInt(r.events)} / ${fmtInt(r.atRisk)} = ${fmtFixed(1 - r.events / r.atRisk, 3)}`;
};

/** z i jego składniki w punktach procentowych. */
function zFormulas(c: C): LiveFormula[] {
  const p = pointAt(c.data.cohort, DAY);
  const { pct, diff, se } = zParts(p.survival, p.standardError, HALF);
  return [
    { result: num('odległość od połowy [punkty procentowe]', diff, 1, 'sygnal'), expr: [num(`odsetek w dniu ${fmtInt(DAY)} [%]`, pct, 1, 'krzywa'), '−', num('połowa [%]', HALF * 100, 0)] },
    { result: num('z', c.result.statistic, 2, 'wynik'), expr: [num('odległość od połowy', diff, 1, 'sygnal'), '/', num('błąd (Greenwood) [punkty procentowe]', se, 2, 'szum')] },
  ];
}

// ───────────────────────────── scena ─────────────────────────────
function curtainDay(c: C): number | null {
  if (c.reached('urwani')) return MEDIAN12;
  if (c.reached('iloczyn')) return DAY;
  if (c.reached('lancuch')) return ROWS12[0].time;
  return null;
}

function keyImage(c: C, day?: number): ActorSpec[] {
  if (c.reached('kohorta')) {
    const f = CARD_FRAME_30;
    const coh = c.data.cohort;
    const actors = [...lifelines(f, coh), ...curve(f, coh, { band: true, mark: DAY }), ...curtain(f, coh, null)];
    if (!c.reached('swiat')) {
      const k = cohortNums(c.data);
      actors.push(...tableCohort(k.rows, k.lost.value, k.dropped.value, k.p7.survival, k.n));
    }
    return actors;
  }
  const f = CARD_FRAME_12;
  const cur = day ?? curtainDay(c);
  const drop = c.stepId === 'naiwnie-wyrzuc';
  const mark = c.reached('naiwnie-odszedl') && !c.reached('lancuch') ? DAY : null;
  const ways = c.reached('iloczyn') ? 3 : c.reached('naiwnie-wyrzuc') ? 2 : c.reached('naiwnie-odszedl') ? 1 : 0;
  return [
    ...lifelines(f, S12, { curtain: cur, fade: drop ? (i) => (S12.events[i] === 0 && S12.times[i] < DAY ? 0.12 : 1) : undefined }),
    ...curve(f, S12, { clip: cur ?? 0, visible: cur !== null, ticks: true, median: c.reached('urwani') ? MEDIAN12 : null, mark }),
    ...curtain(f, S12, cur),
    ...table12(cur, ways, naiveLost(c.data.cohort).value),
  ];
}

const curtainAnim = (lead: string) => ({
  duration: 2.5,
  lead,
  frame: (prev: C, next: C, t: number) => keyImage(next, lerp(curtainDay(prev) ?? 0, curtainDay(next) ?? 0, ease(t))),
});

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────
export const PREDICT_DROP = '8.I1-p-wyrzuc';
const predictDrop: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_DROP,
  title: 'Wyrzucić urwanych?',
  prompt: `Wyrzucamy graczy, których obserwacja urwała się przed dniem ${fmtInt(DAY)}. Czy wynik wyjdzie wyższy czy niższy od rachunku, który wykorzysta wszystkich graczy (zrobimy go dwa kroki dalej)?`,
  input: {
    type: 'choice',
    options: [
      { id: 'nizszy', text: 'niższy' },
      { id: 'prawdziwy', text: 'taki sam — wyrzucamy tylko niepewnych' },
      { id: 'wyzszy', text: 'wyższy' },
    ],
  },
  hints: ['Pomyśl, co wiemy o wyrzuconych graczach do dnia, w którym się urwali.', `Wyrzuceni już przetrwali kilka dni. Czy ich szansa na dotrwanie do dnia ${fmtInt(DAY)} była niższa, czy wyższa niż gracza, który dopiero zaczyna?`, `Porównaj ${fmtInt(NAIVE_DROP12.alive)} / ${fmtInt(NAIVE_DROP12.kept)} z iloczynem szans przetrwania kolejnych dni.`],
  explanation: 'Wyrzucenie traci informację, że urwani przetrwali do swojego dnia. Iloczyn szans wykorzystuje ją w każdym dniu, który przetrwali.',
  revealAt: 'iloczyn',
  reveal: (answer) => {
    const truthText = `niższy: ${fmtPct(NAIVE_DROP12.value)} wobec ${fmtPct(KM7_12, 1)}`;
    if (answer === 'nizszy') return { truthText, verdict: 'trafione', comment: 'Tak: wyrzucenie urwanych nadal zaniża wynik, choć mniej niż liczenie ich jako odejść.' };
    if (answer === 'prawdziwy') return { truthText, verdict: 'daleko', comment: 'Wyrzucamy graczy, którzy już przetrwali pierwsze dni, więc mieli lepsze widoki niż przeciętny gracz od dnia 0. Bez nich wynik jest za niski.' };
    return { truthText, verdict: 'daleko', comment: 'Wyrzuceni nie byli „gorszymi” graczami: przetrwali do swojego dnia. Bez nich wynik spada, nie rośnie.' };
  },
  samples: { correct: 'nizszy', wrong: 'prawdziwy' },
};

// ───────────────────────────── kroki ─────────────────────────────
const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const k = cohortNums(c.data);
      return `Na scenie ${fmtInt(S12.times.length)} linii życia graczy z pierwszego dnia premiery. ${fmtInt(left12)} kończy się pomarańczową kulką — gracz odszedł. ${fmtInt(cens12)} kończy się niebieską kreską — to obserwacja urwana ([[cenzurowanie]], censored observation). Arkusz z kohorty: ${fmtInt(k.lost.alive)} / ${fmtInt(k.n)} = ${fmtPct(k.lost.value, 1)}.`;
    },
    why: 'Urwana obserwacja to dzień, do którego gracz na pewno grał — i nic więcej (zob. 5.12). Nie wiemy, czy potem odszedł.',
    formulas: (c) => {
      const k = cohortNums(c.data);
      return [{ result: pctTerm('arkusz (urwany liczony jak odejście)', k.lost.value, 1, 'arkusz'), expr: [frac(`gracze z obserwacją dłuższą niż ${fmtInt(DAY)} dni / wszyscy`, k.lost.alive, k.n)] }];
    },
  },
  {
    id: 'naiwnie-odszedl',
    stage: 'miara',
    title: 'Naiwnie 1: urwany = odszedł',
    what: `Do dnia ${fmtInt(DAY)} ${verbFor(lostBy7, 'odszedł', 'odeszli', 'odeszło')} ${fmtCount(lostBy7, 'gracz', 'gracze', 'graczy')}, a ${fmtCount(censBy7, 'obserwacja', 'obserwacje', 'obserwacji')} ${verbFor(censBy7, 'urwała', 'urwały', 'urwało')} się wcześniej. Arkusz liczy urwanych jak odejścia: przetrwało ${fmtInt(NAIVE_LOST12.alive)} / ${fmtInt(NAIVE_LOST12.n)} = ${fmtPct(NAIVE_LOST12.value)}.`,
    why: 'Ten sposób traktuje „nie wiemy” jak „odszedł”, więc zaniża wynik: urwany gracz mógł grać jeszcze długo.',
    formulas: () => [{ result: pctTerm('odsetek, gdy urwany liczy się jak odejście', NAIVE_LOST12.value, 0), expr: [frac(`przetrwali dzień ${fmtInt(DAY)} / wszyscy`, NAIVE_LOST12.alive, NAIVE_LOST12.n)] }],
    emphasize: () => ['dzien7', 'urwany'],
  },
  {
    id: 'naiwnie-wyrzuc',
    stage: 'miara',
    title: 'Naiwnie 2: urwanych wyrzucamy',
    predict: predictDrop,
    what: `Wyrzucamy ${fmtInt(censBy7)} graczy urwanych przed dniem ${fmtInt(DAY)}. Zostaje ${fmtInt(NAIVE_DROP12.kept)}, z nich przetrwało ${fmtInt(NAIVE_DROP12.alive)}: ${fmtInt(NAIVE_DROP12.alive)} / ${fmtInt(NAIVE_DROP12.kept)} = ${fmtPct(NAIVE_DROP12.value)}.`,
    why: `Wyrzucenie działa tak, jakby wyrzuceni mieli takie same szanse jak wszyscy od dnia 0. A oni już przetrwali swoje pierwsze dni, więc ich szansa na dotrwanie do dnia ${fmtInt(DAY)} była wyższa niż przeciętna. Bez nich wynik jest za niski. Żadne proste dzielenie nie wykorzystuje tego, że urwany gracz przetrwał do swojego dnia.`,
    formulas: () => [{ result: pctTerm('wyrzuć urwanych', NAIVE_DROP12.value, 0), expr: [frac(`przetrwali dzień ${fmtInt(DAY)} / (przetrwali + odeszli do dnia ${fmtInt(DAY)})`, NAIVE_DROP12.alive, NAIVE_DROP12.kept)] }],
  },
  {
    id: 'lancuch',
    stage: 'miara',
    title: 'Pomysł: łańcuch szans',
    what: () => {
      const r = ROWS12[0];
      return `Kurtyna sunie po osi dni i staje w pierwszym dniu z odejściem (dzień ${fmtInt(r.time)}). Na prawo od niej są [[narażeni]] (risk set): gracze, których linia sięga co najmniej tego dnia — ${fmtInt(r.atRisk)}. Odszedł ${fmtInt(r.events)}, więc szansa przetrwania dnia = 1 − odeszli / narażeni = 1 − ${fmtInt(r.events)} / ${fmtInt(r.atRisk)} = ${fmtFixed(1 - r.events / r.atRisk, 3)}.`;
    },
    why: 'Jak lejek z lekcji o [[prawdopodobieństwo warunkowe|szansie warunkowej]] (zob. 2.4): „przetrwał dzień 2”, potem „pod warunkiem tego przetrwał dzień 3” i tak dalej. W każdym dniu liczymy tylko tych, o których wiemy, że jeszcze grają.',
    formulas: () => [dayFormula(0)],
    animate: curtainAnim('Kurtyna przesuwa się po osi dni do pierwszego odejścia.'),
    emphasize: () => ['kurtyna', 'narazeni'],
  },
  {
    id: 'iloczyn',
    stage: 'miara',
    title: 'Iloczyn i schodki',
    what: () => {
      const k7 = rowIndex(DAY);
      const parts = ROWS12.slice(1, k7 + 1).map((_, j) => dayText(j + 1));
      const fr = ROWS12.slice(0, k7 + 1).map((r) => `${fmtInt(r.atRisk - r.events)} / ${fmtInt(r.atRisk)}`).join(' × ');
      return `Kurtyna staje w kolejnych dniach z odejściem: ${parts.join('; ')}. Odsetek przetrwałych to iloczyn tych szans: ${fr} = ${fmtFixed(KM7_12, 3)}. Tak liczy [[krzywa Kaplana–Meiera]] (Kaplan–Meier estimator): schodzi stopniem tylko w dniu odejścia.`;
    },
    why: 'Odsetek przetrwałych = iloczyn szans przetrwania wszystkich dotychczasowych dni z odejściem. Tak wykorzystujemy całą informację: urwany gracz był w mianowniku każdego dnia, który przetrwał.',
    formulas: () => {
      const k7 = rowIndex(DAY);
      return [...ROWS12.slice(1, k7 + 1).map((_, j) => dayFormula(j + 1)), productFormula(k7)];
    },
    animate: curtainAnim('Kurtyna przechodzi przez kolejne dni z odejściem, a krzywa schodzi za nią.'),
    emphasize: () => ['krzywa', 'wiersz'],
  },
  {
    id: 'urwani',
    stage: 'miara',
    title: 'Urwani znikają bez schodka',
    what: () => {
      const k7 = rowIndex(DAY);
      const r7 = ROWS12[k7];
      const before = ROWS12[k7 - 1];
      const rest = ROWS12.slice(k7 + 1).map((r, j) => {
        const prev = ROWS12[k7 + j];
        return `dzień ${fmtInt(r.time)} (${fmtCount(r.atRisk, 'narażony', 'narażonych', 'narażonych')}): ${fmtFixed(prev.survival, 3)} × ${fmtInt(r.atRisk - r.events)} / ${fmtInt(r.atRisk)} = ${fmtFixed(r.survival, 3)}`;
      });
      return `Gracz urwany między dniem ${fmtInt(before.time)} a ${fmtInt(r7.time)} nie robi schodka, ale znika z narażonych: w dniu ${fmtInt(r7.time)} jest ich ${fmtInt(r7.atRisk)}, nie ${fmtInt(before.atRisk - before.events)}, więc jedno odejście waży 1 / ${fmtInt(r7.atRisk)}. Dalej: ${rest.join('; ')}. [[mediana przetrwania|Mediana przetrwania]] (median survival time) to pierwszy dzień, w którym krzywa spada do ${fmtFixed(HALF, 1)} lub niżej: dzień ${fmtInt(MEDIAN12)}.`;
    },
    why: 'Im dalej w prawo, tym mniej narażonych i tym większe schodki. Rachunek zakłada, że urwanie nie zależy od tego, czy gracz zaraz odejdzie — to założenie wpisujemy na kartę (pułapka 1).',
    formulas: () => {
      const k7 = rowIndex(DAY);
      return ROWS12.slice(k7 + 1).map((r, j) => {
        const prev = ROWS12[k7 + j];
        return { result: num(`odsetek przetrwałych do dnia ${fmtInt(r.time)}`, r.survival, 3, 'krzywa'), expr: [num(`odsetek do dnia ${fmtInt(prev.time)}`, prev.survival, 3), '×', frac(`szansa przetrwania dnia ${fmtInt(r.time)}`, r.atRisk - r.events, r.atRisk)] };
      });
    },
    animate: curtainAnim('Kurtyna idzie dalej; patrz, ilu narażonych zostaje przy każdym schodku.'),
    emphasize: () => ['mediana', 'urwany'],
  },
  {
    id: 'kohorta',
    stage: 'efekt',
    title: 'Cała kohorta i niepewność',
    what: (c) => {
      const k = cohortNums(c.data);
      return `Ten sam rachunek na całej kohorcie: ${fmtCount(k.n, 'gracz', 'graczy', 'graczy')}, w tym ${fmtCount(k.cens, 'urwany', 'urwanych', 'urwanych')}. Krzywa gładnieje, a pas niepewności ${fmtPct(LEVEL)} ([[przedział ufności]] Greenwooda) jest wąski na początku: dzień ${fmtInt(DAY)} — ${fmtPct(k.p7.survival, 1)} (${fmtPct(k.p7.lower, 1)} – ${fmtPct(k.p7.upper, 1)}) przy ${fmtCount(k.p7.atRisk, 'narażonym', 'narażonych', 'narażonych')}. W ogonie za odczytem stoi garstka graczy: dzień ${fmtInt(k.last.day)} — ${fmtPct(k.last.survival, 1)} (${fmtPct(k.last.lower, 1)} – ${fmtPct(k.last.upper, 1)}) przy ${fmtCount(k.last.atRisk, 'narażonym', 'narażonych', 'narażonych')}; przedział jest tam szeroki w stosunku do samego odsetka. Pas liczymy na przekształconej skali (log-log), która pilnuje granic 0 i 1, więc pas nie jest symetryczny i zawsze mieści się między 0 a 1.`;
    },
    why: 'Odsetek z krzywej podajemy z przedziałem. W ogonie zostają tylko gracze, którzy dołączyli w pierwszych dniach, więc ogon czytamy ostrożnie (pułapka 2).',
    emphasize: () => ['pas', 'krzywa'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu: czy zostaje połowa?',
    what: (c) => {
      const p = pointAt(c.data.cohort, DAY);
      const { pct, diff, se } = zParts(p.survival, p.standardError, HALF);
      const verdict = c.result.pValue < 1 - LEVEL ? 'Świat „dokładnie połowa” słabo pasuje do danych.' : 'Dane nie odróżniają wyniku od połowy.';
      return `Pytanie z raportu: czy tydzień zostaje dokładnie połowa nowych graczy, czy inny odsetek? Świat bez efektu ([[hipoteza zerowa]]): zostaje dokładnie ${fmtPct(HALF)}. Miara z = (odsetek − 50) / błąd = (${fmtFixed(pct, 1)} − 50) / ${fmtFixed(se, 2)} = ${fmtFixed(diff, 1)} / ${fmtFixed(se, 2)} = ${fmtFixed(c.result.statistic, 2)}. W świecie bez efektu z skacze według dzwonu, więc [[wartość p]] (pole obu ogonów) = ${fmtP(c.result.pValue)}. ${verdict}`;
    },
    why: (c) => `Dzwon jest dobrym skrótem, bo w dniu ${fmtInt(DAY)} narażonych jest ${fmtInt(pointAt(c.data.cohort, DAY).atRisk)}. To samo pytanie dotyczy mediany: odsetek w dniu ${fmtInt(DAY)} powyżej połowy znaczy, że mediana przetrwania jest dłuższa niż ${fmtCount(DAY, 'dzień', 'dni', 'dni')}.`,
    formulas: zFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny: bootstrap graczy',
    what: (c) => {
      const sim = c.sim;
      if (!sim || !sim.interval) return 'Symulacja jeszcze nie ruszyła.';
      const p = pointAt(c.data.cohort, DAY);
      return `[[bootstrap|Bootstrap]]: ${fmtInt(sim.values.length)} razy losujemy ze zwracaniem ${fmtCount(c.data.cohort.times.length, 'gracza', 'graczy', 'graczy')} — każdego razem z jego urwaniem — i liczymy krzywą od nowa. Przedział z losowań: ${fmtPct(sim.interval.lower, 1)} – ${fmtPct(sim.interval.upper, 1)}; wzór Greenwooda: ${fmtPct(p.lower, 1)} – ${fmtPct(p.upper, 1)}.`;
    },
    why: 'Losujemy graczy, nie dni ani pojedyncze odejścia — jednostką jest gracz. Gdy bootstrap i wzór dają podobny przedział, wzór był dobrym skrótem.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = cohortNums(c.data);
      return `Co najmniej ${fmtCount(DAY, 'dzień', 'dni', 'dni')} zostaje ok. ${fmtPct(k.p7.survival)} nowych graczy (przedział ${fmtPct(k.p7.lower)} – ${fmtPct(k.p7.upper)}), nie ${fmtPct(k.lost.value)} z pierwszego arkusza i nie ${fmtPct(k.dropped.value)} z drugiego. Mediana czasu w grze: ok. ${fmtCount(Math.round(k.median), 'dzień', 'dni', 'dni')}. W raporcie obok odsetka podajemy liczbę narażonych w dniu ${fmtInt(DAY)}: ${fmtInt(k.p7.atRisk)}.`;
    },
    why: 'Urwanych nie liczymy jako odejść i nie wyrzucamy — każdy liczy się do swojego dnia. Czy nowy build zatrzymuje graczy dłużej, sprawdza porównanie dwóch krzywych (zob. 8.I2).',
    emphasize: () => ['krzywa', 'pas'],
  },
];

export default buildTestCard<Data>({
  id: '8.I1',
  title: 'Ilu nowych graczy zostaje tydzień, skoro część jeszcze gra?',
  cardName: 'Kaplan–Meier',
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_I1,
  question: (c) => {
    const k = cohortNums(c.data);
    return `Eksport z dziś: ${fmtCount(k.n, 'nowy gracz', 'nowych graczy', 'nowych graczy')}, którzy dołączyli w ciągu ostatnich ${fmtCount(WINDOW, 'dnia', 'dni', 'dni')} po premierze buildu ${BUILD}. Dla każdego znamy liczbę dni od pierwszej sesji do odejścia (brak powrotu) — albo wiemy tylko, że gra nadal (${fmtCount(k.cens, 'gracz', 'graczy', 'graczy')}, zwykle dołączyli niedawno). Arkusz liczy „odsetek, który został ${fmtCount(DAY, 'dzień', 'dni', 'dni')}” jako \`1 − (odeszli w ciągu ${fmtInt(DAY)} dni lub jeszcze nie mieli ${fmtInt(DAY)} dni) / wszyscy\` i daje ok. **${fmtPct(k.lost.value)}**. Inny arkusz wyrzuca niedawnych i daje ok. **${fmtPct(k.dropped.value)}**. Ilu graczy naprawdę zostaje co najmniej tydzień?`;
  },
  data: (env) => cohortData(env.seed, env.rng(STREAM_COHORT)),
  test: (d) => kmTest(d.cohort),
  card: {
    pytanie: `ilu zostaje ${fmtInt(DAY)} dni?`,
    dane: (c) => (c.reached('kohorta') ? `${fmtInt(c.data.cohort.times.length)} graczy, ${fmtInt(countCensored(c.data.cohort))} urw.` : `${fmtInt(S12.times.length)} graczy, ${fmtCount(cens12, 'urwanie', 'urwania', 'urwań')}`),
    miara: (c) => (c.reached('kohorta') ? `odsetek ${fmtPct(c.result.estimate ?? NaN, 1)}` : `odsetek ${fmtFixed(KM7_12, 3)}`),
    swiat: 'połowa zostaje',
    efekt: (c) => `${fmtPct(c.result.estimate ?? NaN, 1)} (${fmtPct(c.result.ci?.lower ?? NaN)}–${fmtPct(c.result.ci?.upper ?? NaN)})`,
    symulacja: (c) => (c.sim?.interval ? `${fmtPct(c.sim.interval.lower, 1)} – ${fmtPct(c.sim.interval.upper, 1)}` : '…'),
  },
  nullDist: normalNull({ axisTitle: 'miara z', domain: [-4, 4] }),
  simulation: {
    kind: 'bootstrap',
    name: 'bootstrap graczy',
    resamples: BOOT_RESAMPLES,
    // Histogram w procentach (jak w całej lekcji): szablon pisze oś przez fmtNum, więc losowania mnożymy przez 100.
    draw: drawPerData((d: Data) => {
      const one = bootstrapper(d.cohort);
      return (rng) => one(rng) * 100;
    }),
    observed: (_d, r) => (r.estimate ?? NaN) * 100,
    axis: { domain: [30, 75], title: `odsetek w dniu ${fmtInt(DAY)} z losowań [%]` },
    lead: `Losujemy graczy ze zwracaniem i liczymy krzywą od nowa — patrz, jak rośnie histogram odsetka w dniu ${fmtInt(DAY)}.`,
    interval: { resamples: BOOT_RESAMPLES, level: LEVEL, draw: drawPerData((d: Data) => bootstrapper(d.cohort)), estimate: (d) => pointAt(d.cohort, DAY).survival },
  },
  assumptions: [
    { short: 'urwania niewinne', text: 'urwanie nie zależy od tego, czy gracz zaraz odejdzie: urwany ma takie same widoki na przetrwanie jak ci, którzy zostali w danych (pułapka 1, zadanie 3);' },
    { short: 'gracze niezależni', text: 'gracze są niezależni, a jednostką jest gracz, nie sesja;' },
    { short: 'dość narażonych', text: 'w dniu odczytu narażonych jest co najmniej kilkudziesięciu — wtedy błąd Greenwooda i dzwon są dobrym skrótem; w ogonie nie (pułapka 2).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('swiat')
      ? `Górny pas — linie życia kohorty; środkowy — krzywa z pasem ${fmtPct(LEVEL)}; dolny — świat bez efektu.`
      : c.reached('kohorta')
        ? `Kohorta ${fmtInt(COHORT_N)} graczy: linie życia, krzywa z pasem ${fmtPct(LEVEL)} i odczyty w kolejnych tygodniach.`
        : 'Linie życia: pomarańczowa kulka — odszedł, niebieska kreska — obserwacja urwana. Pod nimi krzywa przetrwania.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
