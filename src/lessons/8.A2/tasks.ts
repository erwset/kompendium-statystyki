/**
 * Lekcja 8.A2 — zadania: trzy stałe (policz t, znajdź błąd, złam założenie) + predykcja i dobór metody.
 * Liczby z danych zadań liczone tutaj z tych samych stałych (żadnych wyników na sztywno).
 * Zadanie 3 (złam założenie): odsetek alarmów z wzoru, nie z losowania — „najmniejsze ustawienie” jednoznaczne przy każdym ziarnie,
 * więc scena jest własna (fabryka szablonu podpisuje odsetek liczbą światów).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { byHandTask, findErrorTask, flatCamera, tCritical, type FixedTasks } from '../../engine/testCard';
import type { BlockItem, LabelItem, ManipulationTask, MethodTask, PredictTask, Task } from '../../engine/types';
import { oneSampleTTest, pValueT } from '../../stats/htest';
import { ALPHA, FRAME_SD, FRAME_THRESHOLD, FRAME_VALUES, HOL, LEVEL, N_SIGNIFICANT, REFERENCE, SIGMA_KNOWN, T_HELD, Z_CRIT, frameAlarmRate, pHeld } from './model';
import { tailBand } from './scene';

const list = (xs: readonly number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz t ręcznie ─────────────────────────────

const Z1 = [13.0, 14.5, 12.0, 15.0, 13.5];
const z1r = oneSampleTTest(Z1, REFERENCE, 'two-sided', LEVEL);
const z1n = Z1.length;
const z1sum = Z1.reduce((a, b) => a + b, 0);
const z1m = z1sum / z1n;
const z1sq = Z1.map((x) => (x - z1m) ** 2);
const z1ss = z1sq.reduce((a, b) => a + b, 0);
const z1sd = Math.sqrt(z1ss / (z1n - 1));
const z1sdPop = Math.sqrt(z1ss / z1n);
const z1root = Math.sqrt(z1n);
const z1se = z1sd / z1root;
const z1diff = z1m - REFERENCE;

const byHand = byHandTask({
  id: '8.A2-z1',
  title: 'Policz t ręcznie',
  prompt: `${fmtCount(z1n, 'sesja', 'sesje', 'sesji')} Holu: ${list(Z1)} ms. Wartość odniesienia (norma) to ${fmtNum(REFERENCE, 1)} ms. Ile wynosi t (dwa miejsca po przecinku)?`,
  result: z1r,
  digits: 2,
  tolerance: 0.02,
  solution: [
    `Średnia = ${fmtFixed(z1sum, 1)} / ${fmtInt(z1n)} = ${fmtFixed(z1m, 1)} ms.`,
    `Kwadraty odchyleń: ${z1sq.map((v) => fmtFixed(v, 2)).join(' + ')} = ${fmtFixed(z1ss, 2)}.`,
    `Odchylenie z próby: ${fmtFixed(z1ss, 2)} / ${fmtInt(z1n - 1)} = ${fmtFixed(z1ss / (z1n - 1), 3)}, pierwiastek z tego to ${fmtFixed(z1sd, 3)} ms.`,
    `Błąd standardowy: ${fmtFixed(z1sd, 3)} / ${fmtFixed(z1root, 3)} = ${fmtFixed(z1se, 3)} ms (pierwiastek z ${fmtInt(z1n)} to ${fmtFixed(z1root, 3)}).`,
    `t = ${fmtFixed(z1diff, 1)} / ${fmtFixed(z1se, 3)} = ${fmtFixed(z1diff / z1se, 2)}.`,
  ],
  mistakes: [
    { value: z1diff / z1sd, message: 'Podzielono różnicę przez samo odchylenie. Brakuje dzielenia odchylenia przez pierwiastek z liczby sesji — szum średniej jest mniejszy niż rozrzut sesji.' },
    { value: z1diff / (z1sdPop / z1root), message: 'Odchylenie policzone z dzielnikiem n zamiast (n − 1). Szacując z próby, dzielimy przez liczbę sesji minus 1.' },
    { value: z1diff / (z1sd / z1n), message: 'Odchylenie podzielono przez liczbę sesji zamiast przez jej pierwiastek.' },
  ],
  hints: [
    'Kolejność: średnia → odchylenie z próby (dzielnik n − 1) → błąd standardowy → t.',
    `Odchylenie wychodzi ${fmtFixed(z1sd, 3)} ms, błąd standardowy ${fmtFixed(z1se, 3)} ms.`,
    `t = (${fmtFixed(z1m, 1)} − ${fmtNum(REFERENCE, 1)}) / ${fmtFixed(z1se, 3)} = ${fmtFixed(z1diff, 1)} / ${fmtFixed(z1se, 3)}.`,
  ],
  explanation: `Przy ${fmtCountCase(z1n, 'sesji', 'sesjach')} rozkład t ma ${fmtCount(z1n - 1, 'stopień', 'stopnie', 'stopni')} swobody: granica ${fmtPct(ALPHA)} to ${fmtFixed(tCritical(z1n - 1, LEVEL), 3)}, a p = ${fmtP(z1r.pValue)}. Mimo t powyżej ${fmtFixed(Z_CRIT, 2)} wynik nie jest istotny — przy tak małej próbie ogony rozkładu t są grube.`,
});

// ───────────────────────────── predykcja: od ilu sesji p < 0,05 ─────────────────────────────

const CHOICES = [10, 30, 60];
const nearest = CHOICES.reduce((best, c) => (Math.abs(c - N_SIGNIFICANT) < Math.abs(best - N_SIGNIFICANT) ? c : best), CHOICES[0]);
const CORRECT_ID = `ok${nearest}`;

const predictSessions: PredictTask = {
  kind: 'predykcja',
  id: '8.A2-z2',
  title: `Od ilu sesji t = ${fmtNum(T_HELD)} wystarczy?`,
  prompt: `Wynik testu t to stale t = ${fmtFixed(T_HELD, 2)}; zmienia się tylko liczba sesji. **Od ilu sesji ta sama miara da p poniżej ${fmtNum(ALPHA, 2)}?** Scena pokazuje prawy ogon rozkładu t przy ${fmtCountCase(HOL.length, 'sesji', 'sesjach')}.`,
  input: { type: 'choice', options: [...CHOICES.map((c) => ({ id: `ok${c}`, text: `ok. ${fmtInt(c)} sesji` })), { id: 'nigdy', text: `nigdy — t = ${fmtNum(T_HELD)} to zawsze za mało` }] },
  hints: [
    `Z każdą sesją rozkład t chudnie w stronę dzwonu, a jego granica schodzi w stronę ${fmtFixed(Z_CRIT, 2)}.`,
    `Dzwon dałby dla t = ${fmtFixed(T_HELD, 2)} wartość p tuż poniżej ${fmtNum(ALPHA, 2)} — rozkład t musi być bardzo bliski dzwonu.`,
    `Granica rozkładu t schodzi poniżej ${fmtFixed(T_HELD, 2)} dopiero przy kilkudziesięciu stopniach swobody — więcej niż ${fmtInt(CHOICES[1])}.`,
  ],
  explanation: `p spada poniżej ${fmtNum(ALPHA, 2)} dopiero przy ${fmtCountCase(N_SIGNIFICANT, 'sesji', 'sesjach')} (${fmtCount(N_SIGNIFICANT - 1, 'stopień', 'stopnie', 'stopni')} swobody: p = ${fmtFixed(pHeld(N_SIGNIFICANT), 5)}; przy ${fmtCountCase(N_SIGNIFICANT - 1, 'sesji', 'sesjach')} jeszcze ${fmtFixed(pHeld(N_SIGNIFICANT - 1), 5)}). Reguła „od ${fmtInt(CHOICES[1])} to już dzwon” mówi o kształcie rozkładu średniej, nie o progu istotności.`,
  reveal: (answer) => {
    const truthText = `ok. ${fmtInt(nearest)} (${fmtCount(N_SIGNIFICANT, 'sesja', 'sesje', 'sesji')}: p = ${fmtFixed(pHeld(N_SIGNIFICANT), 5)})`;
    if (answer === CORRECT_ID) return { truthText, verdict: 'trafione', comment: `Tak: przy ${fmtCountCase(N_SIGNIFICANT - 1, 'sesji', 'sesjach')} p wynosi jeszcze ${fmtFixed(pHeld(N_SIGNIFICANT - 1), 5)}, a przy ${fmtCountCase(N_SIGNIFICANT, 'sesji', 'sesjach')} spada do ${fmtFixed(pHeld(N_SIGNIFICANT), 5)}.` };
    if (answer === `ok${CHOICES[1]}`) return { truthText, verdict: 'daleko', comment: `Przy ${fmtInt(CHOICES[1])} sesjach p = ${fmtP(pHeld(CHOICES[1]))} — blisko, ale ponad ${fmtNum(ALPHA, 2)}. Reguła „${fmtInt(CHOICES[1])}” mówi o kształcie, nie o progu.` };
    if (answer === 'nigdy') return { truthText, verdict: 'daleko', comment: `Rozkład t zbliża się do dzwonu, a dzwon daje dla t = ${fmtFixed(T_HELD, 2)} wartość p poniżej ${fmtNum(ALPHA, 2)} — więc przy dość dużej liczbie sesji i t to wystarczy.` };
    return { truthText, verdict: 'daleko', comment: `Przy ${fmtInt(CHOICES[0])} sesjach p = ${fmtP(pHeld(CHOICES[0]))}: ogony rozkładu t są jeszcze grube.` };
  },
  demo: {
    params: [],
    init: () => ({ n: HOL.length }),
    view: (s: { n: number }) => ({
      camera: flatCamera(14, 6, [0, 0, 0]),
      actors: tailBand(s.n, { x0: -6.6, x1: 6.6, y0: -2.2, y1: 2.6 }),
      caption: `Prawy ogon rozkładu t przy ${fmtCountCase(s.n, 'sesji', 'sesjach')} i przerywany dzwon.`,
    }),
  },
  samples: { correct: CORRECT_ID, wrong: `ok${CHOICES[1]}` },
};

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_N = 6;
const E_SD = 1.2;
const E_T = 2.2;
const E_FRAMES = 2400;

const findError = findErrorTask({
  id: '8.A2-z3',
  context: `Notatka analityka po teście t dla ${fmtCountCase(E_N, 'sesji', 'sesji')} Holu po poprawce (norma ${fmtNum(REFERENCE, 1)} ms).`,
  segments: [
    { text: `Odchylenie z ${fmtInt(E_N)} sesji to ${fmtNum(E_SD, 1)} ms, więc błąd standardowy = ${fmtNum(E_SD, 1)} / pierwiastek z ${fmtInt(E_N)} = ${fmtFixed(E_SD / Math.sqrt(E_N), 2)} ms.`, isError: false, why: 'Dobrze: błąd standardowy średniej to odchylenie z próby podzielone przez pierwiastek z liczby sesji.' },
    {
      text: `t = ${fmtNum(E_T, 1)}, a granica to ${fmtFixed(Z_CRIT, 2)}, więc wynik jest istotny.`,
      isError: true,
      why: `${fmtFixed(Z_CRIT, 2)} to granica dzwonu. Przy ${fmtInt(E_N)} sesjach rozkład t ma ${fmtCount(E_N - 1, 'stopień', 'stopnie', 'stopni')} swobody i granicę ${fmtFixed(tCritical(E_N - 1, LEVEL), 3)}; p = ${fmtP(pValueT(E_T, E_N - 1, 'two-sided'))}, więc wynik nie jest istotny.`,
    },
    { text: `Wzięliśmy ${fmtInt(E_FRAMES)} klatek z tych ${fmtInt(E_N)} sesji, żeby t było pewniejsze.`, isError: true, why: `Klatki jednej sesji dzielą jej poziom: niezależnych jednostek jest ${fmtInt(E_N)}, nie ${fmtInt(E_FRAMES)}. Test po klatkach ma fałszywie mały błąd standardowy (pseudoreplikacja).` },
    { text: `Przedział z mnożnikiem t obejmuje normę, co zgadza się z p powyżej ${fmtNum(ALPHA, 2)}.`, isError: false, why: `Dobrze: przedział z rozkładu t obejmuje wartość odniesienia dokładnie wtedy, gdy dwustronne p jest powyżej ${fmtPct(ALPHA)} (zob. 7.6).` },
  ],
  correctReasoning: `Przy ${fmtInt(E_N)} sesjach granica to ${fmtFixed(tCritical(E_N - 1, LEVEL), 3)}, więc t = ${fmtNum(E_T, 1)} nie wystarcza (p = ${fmtP(pValueT(E_T, E_N - 1, 'two-sided'))}); test liczymy na ${fmtInt(E_N)} średnich sesji, nie na klatkach. Reszta notatki jest poprawna.`,
  hints: [
    `Jaka jest granica ${fmtPct(ALPHA)} rozkładu t przy ${fmtCount(E_N - 1, 'stopniu', 'stopniach', 'stopniach')} swobody?`,
    'Co jest niezależną jednostką: sesja czy klatka?',
    'Błędne są zdania o granicy i o klatkach.',
  ],
  explanation: 'Dwa typowe skróty: granica dzwonu zamiast granicy rozkładu t przy małej próbie i liczenie klatek jako niezależnych obserwacji.',
});

// ───────────────────────────── stałe 3: złam założenie (wzór) ─────────────────────────────

interface BreakState {
  value: number;
}

const rateAt = (v: number): number => frameAlarmRate(v);
const ANSWER_FRAMES = Math.min(...FRAME_VALUES.filter((v) => rateAt(v) > FRAME_THRESHOLD));
const framesLabel = (v: number): string => fmtCount(v, 'próbka', 'próbki', 'próbek');

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.A2-z4',
  title: 'Złam założenie: klatki zamiast sesji',
  prompt: `Świat bez efektu, ${fmtInt(HOL.length)} sesji Holu (rozrzut sesji ${fmtNum(SIGMA_KNOWN, 1)} ms, szum klatki ${fmtNum(FRAME_SD, 1)} ms), test t liczony **po klatkach**. Znajdź najmniejszą liczbę próbek na sesję, przy której test alarmuje w ponad ${fmtPct(FRAME_THRESHOLD)} światów.`,
  demo: {
    params: [{ id: 'probki', label: 'próbek na sesję', kind: 'slider', default: FRAME_VALUES[0], values: FRAME_VALUES, format: (v) => fmtInt(v) }],
    intro: 'Odsetek fałszywych alarmów liczony wzorem (dla bardzo wielu światów): błąd standardowy liczony po klatkach jest za mały o czynnik, który rośnie z liczbą próbek.',
    init: (env): BreakState => {
      const v = Number(env.params.probki);
      return { value: FRAME_VALUES.includes(v) ? v : FRAME_VALUES[0] };
    },
    view: (s: BreakState) => {
      const rate = rateAt(s.value);
      const h = (v: number): number => Math.min(v, 1) * 6;
      const base = -2.4;
      const bar: BlockItem = { key: 'bar', pos: [0, base + Math.max(h(rate), 0.001) / 2, 0], size: [3, Math.max(h(rate), 0.001), 0.1], color: rate > FRAME_THRESHOLD ? 'orange' : 'blue' };
      const labels: LabelItem[] = [
        { key: 'rate', pos: [0, base + h(rate) + 0.5, 0], text: fmtPct(rate, 1), style: 'value', anchor: 'center' },
        { key: 'thr', pos: [3.4, base + h(FRAME_THRESHOLD), 0], text: `próg ${fmtPct(FRAME_THRESHOLD)}`, style: 'muted', anchor: 'left' },
        { key: 'set', pos: [0, base - 0.6, 0], text: `${framesLabel(s.value)} na sesję`, style: 'title', anchor: 'center', keepLit: true },
        { key: 'name', pos: [0, base + 6.9, 0], text: 'fałszywe alarmy testu po klatkach (wzór)', style: 'muted', anchor: 'center' },
      ];
      return {
        camera: flatCamera(14, 9.6, [0, 0.6, 0]),
        actors: [
          { kind: 'blocks', id: 'break-bar', shape: 'box', items: [bar] },
          { kind: 'lines', id: 'break-thr', series: [{ key: 'thr', points: [[-3, base + h(FRAME_THRESHOLD), 0.1], [3.2, base + h(FRAME_THRESHOLD), 0.1]], color: 'ink', dashed: true, width: 2 }] },
          { kind: 'labels', id: 'break-labels', items: labels },
        ],
        caption: `Odsetek alarmów przy ${fmtInt(s.value)} próbkach na sesję na tle progu.`,
      };
    },
    readouts: (s: BreakState) => [
      { label: 'fałszywe alarmy (wzór)', text: fmtPct(rateAt(s.value), 1), value: rateAt(s.value), strong: true },
      { label: 'obserwacji w teście', text: fmtInt(HOL.length * s.value), value: HOL.length * s.value },
    ],
  },
  check: (state: unknown) => {
    const s = state as BreakState;
    const rate = rateAt(s.value);
    const head = `Przy ${fmtInt(s.value)} próbkach na sesję: ${fmtPct(rate, 1)} (próg ${fmtPct(FRAME_THRESHOLD)}) —`;
    if (rate <= FRAME_THRESHOLD) return { ok: false, status: `${head} nie przekracza progu.` };
    if (s.value === ANSWER_FRAMES) return { ok: true, status: `${head} powyżej progu i to najmniejsze takie ustawienie.` };
    return { ok: false, status: `${head} powyżej progu, ale mniejsze ustawienie też go przekracza.` };
  },
  hints: [
    `Przy jednej próbce na sesję test jest poprawny: alarmuje w ok. ${fmtPct(ALPHA)} światów.`,
    'Każda dodatkowa próbka zwęża fałszywie przedział: klatki jednej sesji nie są niezależne.',
    `Próg przekraczamy między ${fmtInt(FRAME_VALUES[FRAME_VALUES.indexOf(ANSWER_FRAMES) - 1])} a ${fmtInt(ANSWER_FRAMES)} próbkami.`,
  ],
  explanation: `Odsetek: ${FRAME_VALUES.map((v) => `${fmtInt(v)} → ${fmtPct(rateAt(v), 1)}`).join('; ')}. Klatki jednej sesji dzielą jej poziom, więc test po klatkach udaje, że ma więcej niezależnych obserwacji, niż ma.`,
  samples: { correct: { probki: ANSWER_FRAMES }, wrong: { probki: FRAME_VALUES[FRAME_VALUES.indexOf(ANSWER_FRAMES) - 1] } },
};

// ───────────────────────────── dobierz metodę ─────────────────────────────

const BIG_N = 400;
const HISTORY_N = 50_000;
const LOAD_NORM_S = 3;

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.A2-z5',
  title: 'Test z, test t czy test znaków?',
  prompt: 'Dobierz test do każdej sytuacji.',
  options: [
    { id: 'z', label: 'test z (zob. 8.A1)' },
    { id: 't', label: 'test t dla jednej próby' },
    { id: 'znakow', label: 'test znaków (zob. 8.A3)' },
  ],
  scenarios: [
    { id: 'a', text: `${fmtInt(HOL.length)} sesji Holu po poprawce, rozrzut nieznany, dane bliskie dzwonu; pytanie o średni czas klatki.`, correct: 't', why: 'Rozrzut trzeba oszacować z tych samych sesji, a próba jest mała — rozkład t wlicza tę niepewność.' },
    {
      id: 'b',
      text: `${fmtInt(BIG_N)} sesji tej samej wersji; rozrzut znany z ${fmtInt(HISTORY_N)} sesji tej samej wersji i sprzętu; pytanie o średnią.`,
      correct: 'z',
      why: `Rozrzut jest naprawdę znany, więc test z jest uczciwy. Przy ${fmtInt(BIG_N)} sesjach t i z dają praktycznie to samo (granice ${fmtFixed(tCritical(BIG_N - 1, LEVEL), 3)} i ${fmtFixed(Z_CRIT, 3)}).`,
    },
    { id: 'c', text: `Czasy ładowania z długim ogonem; norma dotyczy **mediany** (${fmtNum(LOAD_NORM_S)} s).`, correct: 'znakow', why: 'Test t pyta o średnią, a norma — o medianę. Test znaków liczy, ile sesji leży powyżej normy, i nie boi się ogona.' },
  ],
  hints: ['Skąd pochodzi odchylenie: z tych samych danych czy z historii?', 'O jaką miarę pyta norma: średnią czy medianę?', 'Rozrzut z próby → t; rozrzut znany → z; mediana → test znaków.'],
  explanation: 'Wybór testu to tłumaczenie pytania na miarę (średnia czy mediana) i uczciwość co do tego, co znamy (rozrzut z historii czy z próby).',
  samples: { correct: { a: 't', b: 'z', c: 'znakow' }, wrong: { a: 'z', b: 'z', c: 'znakow' } },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictSessions, method];
export const TASK_ORDER = ['8.A2-z1', '8.A2-z2', '8.A2-z3', '8.A2-z4', '8.A2-z5'];
