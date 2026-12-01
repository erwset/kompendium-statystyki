import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, percentile } from '../../stats/describe';
import {
  ARRIVAL, CLOCK_MIN, CLOCK_S, DEFAULT_SEED_X, FEW, FIRST_S, HISTORY_DAYS, LIMIT_S, LOAD, LONG_REPS, MIN_S, PEAK_HOURS, PERCENT, SERVICE_RATE, SERVICE_S, SHARE,
  SIM_PLAYERS, WALL_U, WALL_SERVERS, breakShareTruth, designRate, hoursBreaking, longRun, maxRate, percentilePlace, qcalc, queueSim, ratesOf, serversFor,
  simSummary, snapshot, stepNo, wallWaitS, type LongRun, type QCalc, type SimSummary,
} from './model';
import { BOX_BIG, CAM, CY_FREE, CY_TOP, barsActors, curveActors, fmtSec, fmtShare, histActors, players, queueActors, servers, serversAt, serversOf, tableOverlay, vb } from './scene';
import { f4, loadFormula, longWaitFormula, term, utilFormula, wallFormula, waitFormula } from './formulas';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

const C4 = FEW + 1, C5 = FEW + 2, C6 = FEW + 3;

export interface State {
  phase: number;
  /** Tempa napływu w kolejnych godzinach szczytu z historii (świat). */
  rates: readonly number[];
  /** Krok 2: czekanie gracza z ostatniej minuty przy 100% wykorzystania. */
  long: LongRun | null;
  /** Krok 4: symulacja dla C4 i C5 serwerów przy średnim napływie. */
  sims: { c4: SimSummary; c5: SimSummary } | null;
  /** Krok 5: tempo projektowe (zaokrąglone w górę). */
  design: number;
}

const setup = (env: Env): State => ({ phase: 0, rates: ratesOf(env), long: null, sims: null, design: 0 });
const go = (p: number) => (s: State): State => ({ ...s, phase: p });

// ───────────────────────────── scena ─────────────────────────────

const param = (env: Env, id: string, fallback: number): number => Number(env.params[id] ?? fallback);
const utilParam = (env: Env): number => param(env, 'wykorzystanie', 80) / 100;
const serversParam = (env: Env): number => Math.max(1, Math.round(param(env, 'serwery', C5)));

interface Frame { tS?: number; cy?: number; fade?: number; u?: number; shown?: number; noLines?: boolean }
const cell = (a: QCalc, b?: SimSummary): string[] => [
  `${fmtPct(a.util)}${b ? ` (${fmtPct(b.util)})` : ''}`, `${f4(a.waitProb)}${b ? ` (${f4(b.waitProb)})` : ''}`,
  `${a.stable ? fmtSec(a.meanWaitS) : 'bez końca'}${b ? ` (${fmtSec(b.meanWaitS)})` : ''}`, `${fmtShare(a.pLong)}${b ? ` (${fmtShare(b.pLong)})` : ''}`,
];
const HEADERS = ['wykorzystanie', 'szansa czekania', 'średnie czekanie [s]', `czeka dłużej niż ${LIMIT_S} s`];
const rows4 = (cols: string[][]): Array<{ header: string; cells: string[]; strong?: boolean }> => HEADERS.map((header, i) => ({ header, cells: cols.map((c) => c[i]), strong: i === 3 }));
const CAPTIONS = [
  `Za chwilę: gracze przychodzą do ${fmtCountCase(FEW, 'serwera wejścia', 'serwerów wejścia')}, a każdy serwer obsługuje jedno wejście naraz.`,
  `Pierwsza minuta szczytu. Szare klocki czekają, niebieskie są obsługiwane, pomarańczowe czekają już dłużej niż ${fmtInt(LIMIT_S)} s, a pasek pokazuje postęp wejścia.`,
  `Po ${fmtInt(CLOCK_MIN)} minutach szczytu przy ${fmtCountCase(FEW, 'serwerze wejścia', 'serwerach wejścia')}. Pomarańczowe klocki czekają dłużej niż ${fmtInt(LIMIT_S)} s.`,
  'Jeden serwer wejścia: krzywa pokazuje, jak średnie czekanie rośnie z wykorzystaniem. Kropka stoi na wybranym wykorzystaniu.',
  `Słupki: szansa, że gracz czeka dłużej niż ${fmtInt(LIMIT_S)} s, przy średnim napływie. Przerywana kreska to cel.`,
  `Każdy słupek to liczba godzin szczytu z danym tempem napływu. Linie: średnia i percentyl ${PERCENT}.`,
  'Przy wybranej liczbie serwerów pomarańczowe słupki to godziny historii, w których cel byłby złamany.',
];

function sceneOf(s: State, env: Env, f: Frame = {}): SceneSpec {
  const p = s.phase, n = s.rates.length, caption = CAPTIONS[Math.min(p, CAPTIONS.length - 1)];
  const q = (lam: number, c: number, cy: number, tS: number) => queueActors(env, { lam, c, tS: f.tS ?? tS, cy });
  if (p <= 2) {
    const tab = p === 0 ? [] : [tableOverlay('liczby', 'Liczby szczytu', ['wartość'], [
      { header: 'napływ [graczy / min]', cells: [fmtNum(ARRIVAL)] }, { header: 'czas obsługi [s]', cells: [fmtNum(SERVICE_S)] },
      { header: 'obciążenie', cells: [fmtNum(LOAD, 1)] }, ...(p >= 2 ? [{ header: 'liczba serwerów', cells: [fmtInt(FEW)] }, { header: 'wykorzystanie', cells: [fmtPct(LOAD / FEW)], strong: true }] : []),
    ])];
    return { camera: CAM, actors: q(ARRIVAL, FEW, CY_FREE, p === 0 ? 0 : p === 1 ? FIRST_S : CLOCK_S), overlays: tab, caption };
  }
  if (p === 3) {
    const u = utilParam(env), lam = u * SERVICE_RATE, shown = f.u ?? u;
    return {
      camera: CAM, caption, overlays: [tableOverlay('liczby', 'Jeden serwer wejścia', ['wartość'], [
        { header: 'wykorzystanie', cells: [fmtPct(u)] }, { header: 'średnie czekanie [s]', cells: [fmtSec(wallWaitS(u))], strong: true }])],
      actors: [...queueActors(env, { lam, c: 1, tS: CLOCK_S, cy: f.cy ?? CY_TOP }), ...curveActors(BOX_BIG, { dots: [{ key: 'd1', u: shown }], line: shown, five: true, fade: f.fade })],
    };
  }
  if (p === 4) {
    const a4 = qcalc(ARRIVAL, C4), a5 = qcalc(ARRIVAL, C5), m = s.sims!;
    return {
      camera: CAM, caption, overlays: [tableOverlay('liczby', 'kalkulator (w nawiasie symulacja)', [servers(C4), servers(C5)], rows4([cell(a4, m.c4), cell(a5, m.c5)]))],
      actors: [...q(ARRIVAL, C4, CY_TOP, CLOCK_S), ...barsActors(BOX_BIG, [FEW, C4, C5, C6].map((c) => ({ c, p: qcalc(ARRIVAL, c).pLong })))],
    };
  }
  const c = p === 5 ? C5 : serversParam(env), a = qcalc(ARRIVAL, c), d = qcalc(s.design, c), a6 = qcalc(s.design, C6);
  const hist = histActors(BOX_BIG, {
    rates: s.rates, shown: f.shown ?? n, threshold: p === 6 ? maxRate(c) : undefined,
    lines: f.noLines ? [] : [
      { key: 'srednia', v: mean(s.rates), color: 'neutral', text: `średnia ${fmtFixed(mean(s.rates), 1)}`, anchor: 'right', yFrac: 0.9 },
      { key: 'p95', v: percentile(s.rates, PERCENT), color: 'accent', text: `percentyl ${PERCENT}: ${fmtFixed(percentile(s.rates, PERCENT), 1)}`, anchor: 'left', yFrac: 0.97 },
    ],
  });
  const tab = p === 5
    ? tableOverlay('liczby', `przy tempie projektowym ${fmtInt(s.design)} na minutę`, [servers(C5), servers(C6)], rows4([cell(d), cell(a6)]))
    : tableOverlay('liczby', servers(c), ['średni napływ', `tempo projektowe`], rows4([cell(a), cell(d)]));
  return { camera: CAM, caption, overlays: [tab], actors: [...q(s.design, c, CY_TOP, CLOCK_S), ...hist] };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(s, env);

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_THREE = '14.24-p-trzy';
const predictThree: PredictTask = {
  kind: 'predykcja', id: PREDICT_THREE, title: 'czy trzy serwery wystarczą',
  prompt: `Napływ to ${fmtInt(ARRIVAL)} graczy na minutę, jedno wejście trwa średnio ${fmtInt(SERVICE_S)} s, więc obciążenie wynosi ${fmtNum(LOAD)}. Mamy dokładnie ${servers(FEW)}. **Co stanie się z kolejką w czasie szczytu?**`,
  input: { type: 'choice', options: [
    { id: 'akurat', text: `${servers(FEW)} wystarczą akurat: kolejka nie powstanie.` },
    { id: 'drobne', text: `Wystarczą, ale gracze będą trochę czekać, a czekanie się ustali.` },
    { id: 'bez-konca', text: `Nie wystarczą: kolejka będzie rosła bez końca.` },
  ] },
  hints: [
    'Zastanów się, co dzieje się z czasem, w którym serwer wejścia nie ma kogo obsłużyć.',
    'Serwer, który chwilę stał bez pracy, nie może tej chwili odrobić później.',
    `Obciążenie ${fmtNum(LOAD)} jest równe liczbie serwerów, więc nie ma żadnego zapasu mocy: ${fmtNum(LOAD)} / ${fmtInt(FEW)} = ${fmtPct(LOAD / FEW)}.`,
  ],
  explanation: 'Przy obciążeniu równym liczbie serwerów nie ma zapasu mocy. Nic nie ściąga kolejki z powrotem do zera: każda seria przyjść ją wydłuża, a chwila, w której serwer nie ma kogo obsłużyć, przepada. Kolejka błądzi i z czasem zapuszcza się coraz dalej.',
  reveal: (answer, state) => {
    const l = (state as State).long!, ok = answer === 'bez-konca';
    const tail = `Średnie czekanie gracza z ostatniej minuty (średnia z ${fmtInt(LONG_REPS)} powtórek): ${fmtInt(l.minutes[0])}. minuta ${fmtSec(l.waitS[0])} s, ${fmtInt(l.minutes[1])}. minuta ${fmtSec(l.waitS[1])} s, ${fmtInt(l.minutes[2])}. minuta ${fmtSec(l.waitS[2])} s.`;
    return {
      truthText: `wykorzystanie ${fmtPct(LOAD / FEW)}, więc czekanie nie ustala się`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Tak: bez zapasu mocy czekanie rośnie z czasem. ${tail}`
        : answer === 'akurat' ? `„Akurat” dotyczy średniej, a średnia się tu nie wyrównuje: przerwa w napływie przepada, a seria przyjść wydłuża kolejkę, której nic nie skraca. ${tail}`
          : `Czekanie ustala się tylko wtedy, gdy serwerom zostaje zapas mocy. Przy ${fmtPct(LOAD / FEW)} wykorzystania go nie ma. ${tail}`,
    };
  },
  samples: { correct: 'bez-konca', wrong: 'akurat' },
};

// ───────────────────────────── kroki ─────────────────────────────

const pctOf = (k: number, n: number): string => fmtPct(k / n, 1);
const verdict = (p: number): string => (p > SHARE ? 'cel złamany' : 'cel spełniony');

const steps: Array<Step<State>> = [
  {
    id: 'naplyw', title: 'Napływ i obsługa',
    what: (_s, env) => {
      const n1 = snapshot(queueSim(env, ARRIVAL, FEW, SERVICE_RATE, CLOCK_S), FIRST_S).arrived;
      return `Gracze przychodzą jak w [[proces poissona|procesie Poissona]] z [[intensywność|intensywnością]] ${fmtInt(ARRIVAL)} na minutę, czyli średnio co ${fmtNum(60 / ARRIVAL, 1)} s. Odstępy są losowe i mają [[rozkład wykładniczy]]. Na scenie widać pierwszą minutę: w tym losowaniu przyszło ${players(n1)}. Każdy trafia do serwera wejścia, który wczytuje stan gracza i przydziela instancję strefy. Serwer obsługuje jedno wejście naraz, średnio ${fmtInt(SERVICE_S)} s. Obciążenie = napływ × czas obsługi = ${fmtInt(ARRIVAL)} × ${fmtNum(SERVICE_S / 60, 1)} = ${fmtNum(LOAD)} (napływ w graczach na minutę, czas obsługi w minutach). Średnio ${servers(LOAD)} ${verbFor(LOAD, 'ma', 'mają', 'ma')} więc naraz pracę.`;
    },
    why: `To są jedyne dwie liczby potrzebne do opisu kolejki: napływ i czas obsługi. Obie da się odczytać z logów wejść (zapytanie jest w ściądze). Obciążenie mówi, ile serwerów wejścia pracuje średnio naraz, ale jeszcze nie mówi, ile ich wystarczy. Czy ${servers(FEW)} to dość, sprawdzisz w kroku ${stepNo('trzy')}.`,
    formulas: () => [loadFormula()],
    apply: go(1),
    animate: { duration: 8, lead: 'Wpuszczamy graczy na scenę, jednego po drugim.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { tS: FIRST_S * t })) },
  },
  {
    id: 'trzy', title: `${servers(FEW)}: czy wystarczą`, predict: predictThree,
    what: (s, env) => {
      const sn = snapshot(queueSim(env, ARRIVAL, FEW, SERVICE_RATE, CLOCK_S), CLOCK_S), l = s.long!;
      return `Obciążenie ${fmtNum(LOAD)} rozłożone na ${servers(FEW)} daje [[wykorzystanie serwera]] (utilization): wykorzystanie = obciążenie / liczba serwerów = ${fmtNum(LOAD)} / ${fmtInt(FEW)} = ${fmtPct(LOAD / FEW)}. Serwery nie mają żadnego zapasu. Po ${fmtInt(CLOCK_MIN)} minutach szczytu w tym losowaniu w kolejce stoi ${players(sn.waiting.length)} (przyszło ${fmtInt(sn.arrived)}), a ${fmtInt(sn.longWait)} czekało dłużej niż ${fmtInt(LIMIT_S)} s. To jedno losowanie, więc powtarzamy je ${fmtInt(LONG_REPS)} razy. Gracz z pierwszej minuty czeka średnio ${fmtSec(l.firstMinuteS)} s, a z ${fmtInt(l.minutes[0])}. minuty ${fmtSec(l.waitS[0])} s, z ${fmtInt(l.minutes[1])}. minuty ${fmtSec(l.waitS[1])} s i z ${fmtInt(l.minutes[2])}. minuty (koniec czterogodzinnego szczytu) ${fmtSec(l.waitS[2])} s.`;
    },
    why: 'Przy 100% każda przerwa w napływie przepada: serwer, który stał bez pracy, nie nadrabia tego później. Seria przyjść wydłuża kolejkę, a nie ma zapasu mocy, który by ją zjadł. Średnia więc się nie wyrównuje: czekanie nie ustala się na żadnym poziomie, tylko rośnie z czasem. Ile zapasu trzeba, pokazuje krok następny.',
    formulas: () => [utilFormula(ARRIVAL, FEW)],
    apply: (s, env) => ({ ...s, phase: 2, long: longRun(env) }),
    animate: { duration: 14, lead: 'Puszczamy szczyt dalej, minuta po minucie.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { tS: FIRST_S + (CLOCK_S - FIRST_S) * t })) },
  },
  {
    id: 'sciana', title: 'Ściana przy 100%', controls: ['wykorzystanie'],
    what: (_s, env) => {
      const u = utilParam(env), w = (x: number): string => fmtNum(wallWaitS(x));
      const ex = WALL_U.map((x, i) => `${i === 0 ? 'Przy' : 'przy'} ${fmtPct(x)}: ${fmtNum(SERVICE_S)} × ${fmtNum(x, 2)} / (1 − ${fmtNum(x, 2)}) = ${w(x)} s`);
      return `Zostawiamy jeden serwer wejścia i zmieniamy tylko wykorzystanie. To [[kolejka M/M/c]] (M/M/c queue): napływ jak w procesie Poissona, losowy (wykładniczy) czas obsługi i c serwerów, tu c = 1. Dla jednego serwera: średnie czekanie = czas obsługi × wykorzystanie / (1 − wykorzystanie). ${ex[0]}, ${ex[1]}, ${ex[2]}. Suwak „Wykorzystanie” stawia kropkę na krzywej: przy ${fmtPct(u)} średnie czekanie wynosi ${fmtSec(wallWaitS(u))} s. Niebieska krzywa to ${servers(WALL_SERVERS)}: przy tym samym wykorzystaniu czeka się krócej, ale przy 100% też uderza w ścianę.`;
    },
    why: `Ruch większy o kilkanaście procent przy wysokim wykorzystaniu wydłuża czekanie kilkakrotnie, a przy niskim prawie wcale. Z ${fmtPct(WALL_U[0])} na ${fmtPct(WALL_U[2])} (ruch większy o ${fmtPct(WALL_U[2] / WALL_U[0] - 1)}) czekanie rośnie ${krotnie(wallWaitS(WALL_U[2]) / wallWaitS(WALL_U[0]), 2)} (${fmtNum(wallWaitS(WALL_U[2]))} / ${fmtNum(wallWaitS(WALL_U[0]))} = ${fmtNum(wallWaitS(WALL_U[2]) / wallWaitS(WALL_U[0]), 2)}), choć wykorzystanie wzrosło tylko o ${fmtInt((WALL_U[2] - WALL_U[0]) * 100)} punktów procentowych. Dlatego serwery planuje się z zapasem, a nie na styk.`,
    formulas: (_s, env) => [wallFormula(utilParam(env))],
    apply: go(3),
    animate: { duration: 4, lead: 'Kropka startuje przy niskim wykorzystaniu i sunie po krzywej.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, {
        cy: lerp(CY_FREE, CY_TOP, ease(phase(t, 0, 0.3))), fade: phase(t, 0, 0.3), u: lerp(0.1, utilParam(env), ease(phase(t, 0.2, 1))) })) },
  },
  {
    id: 'erlang', title: 'Wiele serwerów: kalkulator Erlanga',
    what: (s) => {
      const a4 = qcalc(ARRIVAL, C4), a5 = qcalc(ARRIVAL, C5), m = s.sims!;
      return `Dla c serwerów wejścia biblioteka liczy [[szansa czekania|szansę czekania]] (probability of waiting, w literaturze Erlang C): szansę, że wszystkie serwery są zajęte, gdy gracz przychodzi. Tempo obsługi jednego serwera = ${fmtInt(MIN_S)} / czas obsługi = ${fmtInt(MIN_S)} / ${fmtInt(SERVICE_S)} = ${fmtInt(SERVICE_RATE)} wejść na minutę. Dalej: średnie czekanie = szansa czekania × czas obsługi / (c × (1 − wykorzystanie)), a szansa czekania dłużej niż ${fmtInt(LIMIT_S)} s = szansa czekania × e^(−(c × tempo obsługi − napływ) × ${fmtInt(LIMIT_S)} / ${fmtInt(MIN_S)}). Tu e to liczba Eulera, około ${fmtNum(Math.E, 3)}; im większy zapas mocy (c × tempo obsługi − napływ), tym szybciej maleje szansa na długie czekanie. Dla ${serversOf(C4)}: szansa czekania ${f4(a4.waitProb)}, średnie czekanie ${fmtSec(a4.meanWaitS)} s, dłużej niż ${fmtInt(LIMIT_S)} s czeka ${fmtShare(a4.pLong)} graczy (${verdict(a4.pLong)}). Dla ${serversOf(C5)}: szansa czekania ${f4(a5.waitProb)}, średnie czekanie ${fmtSec(a5.meanWaitS)} s, dłużej niż ${fmtInt(LIMIT_S)} s czeka ${fmtShare(a5.pLong)} graczy (${verdict(a5.pLong)}). Symulacja ${fmtInt(SIM_PLAYERS)} graczy to jedno losowanie: dała ${fmtShare(m.c4.pLong)} i ${fmtShare(m.c5.pLong)}.`;
    },
    why: (s) => `Cel to najwyżej ${fmtPct(SHARE)} graczy czekających dłużej niż ${fmtInt(LIMIT_S)} s. Zapas ${fmtPct(C4 / LOAD - 1)} nad obciążeniem (${servers(C4)} przy obciążeniu ${fmtNum(LOAD)}) wygląda rozsądnie, a cel łamie. Dopiero ${servers(C5)} ${vb(C5, 'mieści', 'mieszczą')} przeciętny wieczór w celu. Symulacja zwykle wychodzi nieco inaczej niż kalkulator (tu ${fmtShare(s.sims!.c4.pLong)} wobec ${fmtShare(qcalc(ARRIVAL, C4).pLong)}), bo liczy jedną serię graczy, a kalkulator wynik długiego biegu. To jednak przeciętny wieczór. Jaki napływ planować, sprawdzimy w kroku ${stepNo('szczyt')}.`,
    formulas: () => {
      const f = longWaitFormula(ARRIVAL, C4)!;
      return [utilFormula(ARRIVAL, C4), waitFormula(ARRIVAL, C4), f];
    },
    apply: (s, env) => ({ ...s, phase: 4, sims: { c4: simSummary(env, ARRIVAL, C4), c5: simSummary(env, ARRIVAL, C5) } }),
  },
  {
    id: 'szczyt', title: 'Szczyt nie jest stały: percentyl tempa',
    what: (s) => {
      const n = s.rates.length, p = percentile(s.rates, PERCENT), above = s.rates.filter((r) => r > p).length;
      const a5 = qcalc(s.design, C5), a6 = qcalc(s.design, C6);
      return `Tempo napływu zmienia się z godziny na godzinę. Mamy ${fmtInt(n)} godzin szczytu z ${fmtCount(HISTORY_DAYS, 'dnia', 'dni', 'dni')}: średnio ${fmtFixed(mean(s.rates), 1)} na minutę, w tych danych od ${fmtFixed(Math.min(...s.rates), 1)} do ${fmtFixed(Math.max(...s.rates), 1)}. Tempo szczytu ma [[rozkład logarytmiczno-normalny]]: nie schodzi poniżej zera, a mocne wieczory leżą dalej od średniej niż słabe. [[percentyl|Percentyl]] ${PERCENT}: miejsce = 1 + (liczba godzin − 1) × percentyl / ${fmtInt(100)} = 1 + ${fmtInt(n - 1)} × ${PERCENT} / ${fmtInt(100)} = ${fmtNum(percentilePlace(n), 2)}, wartość ${fmtFixed(p, 1)} na minutę: wyższe tempo miało ${fmtInt(above)} z ${fmtInt(n)} godzin. Zaokrąglamy w górę do ${fmtInt(s.design)} na minutę i to jest [[tempo projektowe]] (design arrival rate): tempo, na które dobieramy serwery, wzięte z wysokiego percentyla historii (albo z górnego końca [[pas prognozy|pasa prognozy]] z lekcji 14.22). Przy ${fmtInt(s.design)} na minutę ${servers(C5)} ${vb(C5, 'daje', 'dają')} wykorzystanie ${fmtPct(a5.util)} i ${fmtShare(a5.pLong)} graczy czekających dłużej niż ${fmtInt(LIMIT_S)} s (${verdict(a5.pLong)}), a ${servers(C6)}: ${fmtPct(a6.util)} i ${fmtShare(a6.pLong)} (${verdict(a6.pLong)}).`;
    },
    why: (s) => {
      const n = s.rates.length, k = hoursBreaking(s.rates, C5), thr = maxRate(C5);
      return `Serwery dobrane na średni szczyt zawiodą w każdy mocniejszy wieczór. ${servers(C5)} ${vb(C5, 'mieści', 'mieszczą')} się w celu do napływu ${fmtFixed(thr, 1)} na minutę, a więcej miało ${fmtInt(k)} z ${fmtInt(n)} godzin w tych danych (${pctOf(k, n)}). Przy prawdziwym rozkładzie byłoby to ${fmtPct(breakShareTruth(C5), 1)} godzin. Dlatego w kroku ${stepNo('odpowiedz')} liczymy serwery dla tempa projektowego, a nie dla średniej.`;
    },
    formulas: (s) => {
      const n = s.rates.length;
      return [
        { result: term('miejsce percentyla', percentilePlace(n), fmtNum(percentilePlace(n), 2)), expr: [term('1', 1, '1'), '+', term('(liczba godzin − 1)', n - 1, fmtInt(n - 1)), '×', term('percentyl', PERCENT, fmtInt(PERCENT)), '/', term('100', 100, fmtInt(100))], note: 'Najpierw mnożenie i dzielenie, potem dodanie jedynki (numeru pierwszej pozycji).' },
        longWaitFormula(s.design, C5), longWaitFormula(s.design, C6),
      ].filter((f): f is LiveFormula => f !== null);
    },
    apply: (s) => ({ ...s, phase: 5, design: designRate(s.rates) }),
    animate: { duration: 4, lead: 'Godziny szczytu wpadają do histogramu, jedna po drugiej.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { shown: Math.round(next.rates.length * ease(t)), noLines: t < 0.9 })) },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: ile serwerów wejścia', controls: ['serwery'],
    what: (s, env) => {
      const c = serversParam(env), ans = serversFor(s.design), below = qcalc(s.design, ans - 1), a = qcalc(ARRIVAL, c), d = qcalc(s.design, c);
      const n = s.rates.length, k = hoursBreaking(s.rates, c);
      return `Na wieczorny szczyt trzeba **${servers(ans)}**: tyle to najmniej, przy ilu tempo projektowe ${fmtInt(s.design)} na minutę mieści się w celu (czeka dłużej niż ${fmtInt(LIMIT_S)} s najwyżej ${fmtPct(SHARE)} graczy). ${servers(ans - 1)} ${vb(ans - 1, 'daje', 'dają')} przy tym tempie ${fmtShare(below.pLong)}, czyli za dużo. Na średni napływ ${fmtInt(ARRIVAL)} na minutę wystarczyłoby ${servers(serversFor(ARRIVAL))}, ale to tylko pierwsze przybliżenie. Suwak „Liczba serwerów” pokazuje wybraną liczbę, teraz ${servers(c)}: wykorzystanie ${fmtPct(a.util)} przy średnim napływie i ${fmtPct(d.util)} przy projektowym. Cel byłby złamany w ${fmtInt(k)} z ${fmtInt(n)} godzin historii (${pctOf(k, n)}), a przy prawdziwym rozkładzie w ${fmtPct(breakShareTruth(c), 1)} godzin.`;
    },
    why: (s) => {
      const ans = serversFor(s.design), u = qcalc(ARRIVAL, ans).util, ud = qcalc(s.design, ans).util;
      return `Liczbę serwerów wyznaczają trzy rzeczy: cel czekania, krzywa kolejki i percentyl szczytu, a nie samo obciążenie ${fmtNum(LOAD)}. Przy ${serversAt(ans)} serwery stoją bez pracy przez ${fmtPct(1 - ud)}–${fmtPct(1 - u)} czasu. To cena krótkiej kolejki, a nie marnotrawstwo. Model zakłada wykładniczy czas obsługi i napływ czysto losowy, jak w procesie Poissona. Gdy czasy obsługi są mniej zmienne, kolejka jest krótsza. Gdy gracze przychodzą falami gęściej niż w procesie Poissona (na przykład po ogłoszeniu wydarzenia), kolejka jest dłuższa.`;
    },
    formulas: (s, env) => {
      const c = serversParam(env), f = longWaitFormula(s.design, c);
      return f ? [utilFormula(s.design, c), f] : [];
    },
    apply: go(6),
  },
];

const lesson: Lesson<State> = {
  id: '14.24',
  title: `${fmtCount(ARRIVAL, 'gracz', 'gracze', 'graczy')} na minutę, wejście trwa ${fmtCount(SERVICE_S, 'sekundę', 'sekundy', 'sekund')}. ${servers(FEW)} to akurat — czy na pewno?`,
  part: 14, level: 'pogłębienie', requires: ['3.6', '3.10', '14.22'], defaultSeed: DEFAULT_SEED_X,
  question: `Każdy gracz wchodzący do Stacji przechodzi przez **serwer wejścia**: wczytanie stanu gracza i przydział instancji strefy trwa średnio **${fmtCount(SERVICE_S, 'sekundę', 'sekundy', 'sekund')}**, a jeden serwer obsługuje jedno wejście naraz. W wieczornym szczycie (${PEAK_HOURS[0]}:00–${PEAK_HOURS[PEAK_HOURS.length - 1] + 1}:00) przychodzi średnio **${fmtCount(ARRIVAL, 'gracz', 'gracze', 'graczy')} na minutę**. Cel z umowy z zespołem gry: **co najwyżej ${fmtPct(SHARE)} graczy czeka w kolejce dłużej niż ${fmtCount(LIMIT_S, 'sekundę', 'sekundy', 'sekund')}**. Ile serwerów wejścia trzeba uruchomić na wieczorny szczyt?`,
  params: [
    { id: 'wykorzystanie', label: 'Wykorzystanie', help: 'Jak duża część czasu jedyny serwer wejścia jest zajęta.', kind: 'slider', default: 80, min: 10, max: 99, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'serwery', label: 'Liczba serwerów', help: 'Ile serwerów wejścia uruchamiamy na szczyt.', kind: 'slider', default: C5, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
