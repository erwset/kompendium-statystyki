/**
 * Lekcja 3.16 — zadania: 1. liczbowe (t z podanych liczb), 2. predykcja na scenie (fałszywe alarmy przy 10 sesjach),
 * 3. manipulacja (najmniejsza liczba sesji, przy której granica 95% t spada poniżej progu), 4. dobierz rozkład do opisu.
 * Klucze policzone w Pythonie (scipy): t = 2,3717; granica t(19) = 2,0930, t(18) = 2,1009; 8,2% dla 9 stopni (z2).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import { N_SLIDER, N5, STREAM, Z_LIMIT, MU, countAbs, simulate, smallestSessions, tTheory, type Sim } from './model';
import { LIM, dfLoc, SMALL_CAM, SMALL_TOP, frame, label, limitActors, pct1, plainHistScene, BOX_SMALL, sesji, type Marker, type PlainHist } from './scene';

const F3 = (x: number): string => fmtFixed(x, 3);
const T_Z = fmtNum(Z_LIMIT, 2);
const T_DF = (df: number): string => fmtCount(df, 'stopień swobody', 'stopnie swobody', 'stopni swobody');

// ───────────────────────────── z1: t z liczb ─────────────────────────────

export const Z1 = { n: 10, mean: 13.4, sd: 1.2, norm: MU };
const Z1_NUM = Z1.mean - Z1.norm;
const Z1_DEN = Z1.sd / Math.sqrt(Z1.n);
const Z1_T = Z1_NUM / Z1_DEN;
const Z1_LIMIT = tTheory(Z1.n - 1).limit;
const Z1_NUM_TXT = fmtNum(Z1_NUM, 2);
const Z1_DEN_TXT = fmtNum(Z1_DEN, 4);

const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.16-z1',
  title: 'Wynik t z dziesięciu sesji',
  prompt: `Po zmianie w Holu analityk ma ${fmtCount(Z1.n, 'sesję', 'sesje', 'sesji')}. Ich średni czas klatki to ${fmtNum(Z1.mean, 1)} ms, odchylenie policzone z tych sesji (przez (liczba sesji − 1)) to ${fmtNum(Z1.sd, 1)} ms, a norma wynosi ${fmtNum(Z1.norm, 1)} ms. **Ile wynosi t?**`,
  answer: Z1_T,
  tolerance: 0.02,
  answerText: fmtFixed(Z1_T, 2),
  mistakes: [
    { value: Z1_NUM / Z1.sd, tolerance: 0.02, message: 'Licznik jest dobry, ale mianownik to samo odchylenie z próby. Trzeba je jeszcze podzielić przez pierwiastek z liczby sesji.' },
    { value: Z1_NUM / (Z1.sd / Z1.n), tolerance: 0.02, message: 'Odchylenie dzielisz przez liczbę sesji, a w mianowniku ma być jej pierwiastek.' },
    { value: Z1_NUM / Z1.sd / Math.sqrt(Z1.n), tolerance: 0.02, message: 'Pierwiastek z liczby sesji dzieli samo odchylenie, a wynik dzielimy dopiero przez taki mianownik. Dzielisz dwa razy pod rząd.' },
  ],
  hints: [
    `Licznik to różnica między średnią a normą, mianownik to rozrzut średniej liczony z odchylenia z próby.`,
    `Mianownik: odchylenie z próby / pierwiastek z liczby sesji = ${fmtNum(Z1.sd, 1)} / √${fmtInt(Z1.n)} = ${Z1_DEN_TXT}.`,
    `t = (średnia − norma) / (odchylenie z próby / pierwiastek z liczby sesji) = (${fmtNum(Z1.mean, 1)} − ${fmtNum(Z1.norm, 1)}) / (${fmtNum(Z1.sd, 1)} / √${fmtInt(Z1.n)}) = ${Z1_NUM_TXT} / ${Z1_DEN_TXT} = ${fmtFixed(Z1_T, 2)}`,
  ],
  solution: [
    `licznik = średnia − norma = ${fmtNum(Z1.mean, 1)} − ${fmtNum(Z1.norm, 1)} = ${Z1_NUM_TXT} ms`,
    `mianownik = odchylenie z próby / pierwiastek z liczby sesji = ${fmtNum(Z1.sd, 1)} / √${fmtInt(Z1.n)} = ${Z1_DEN_TXT} ms`,
    `t = licznik / mianownik = ${Z1_NUM_TXT} / ${Z1_DEN_TXT} = ${fmtFixed(Z1_T, 2)}`,
  ],
  explanation: `Przy ${dfLoc(Z1.n - 1)} granica, za którą jest 5%, to ${F3(Z1_LIMIT)}, a wynik ${fmtFixed(Z1_T, 2)} ją przekracza. Co z tym zrobić, pokazuje część 8; tu liczy się to, skąd bierze się liczba i z jaką tablicą ją porównujemy.`,
  samples: { correct: fmtFixed(Z1_T, 2), wrong: fmtFixed(Z1_NUM / Z1.sd, 2) },
};

// ───────────────────────────── z2: predykcja na scenie ─────────────────────────────

const REPS_PRED = 1000;
/** Odstępstwo od specyfikacji (5 sesji): predykcja kroku 3 pyta już o 5 sesji, więc zadanie przenosi regułę na 10. */
export const N_Z2 = 10;
interface PredState {
  sim: Sim;
}
const predictDemo: Demo<PredState> = {
  params: [],
  init: (env) => ({ sim: simulate(env, 't', 'normalne', N_Z2, N_Z2, 1.5, REPS_PRED, STREAM.zadanie) }),
  view: (s) => {
    const markers: Marker[] = [
      { key: 'z-', value: -Z_LIMIT, text: fmtFixed(-Z_LIMIT, 2), row: 0, color: 'muted' },
      { key: 'z+', value: Z_LIMIT, text: fmtFixed(Z_LIMIT, 2), row: 0, color: 'muted' },
    ];
    const h: PlainHist = {
      key: 'z2',
      values: s.sim.values,
      domain: [-6, 6],
      width: 0.25,
      collect: true,
      cuts: [-Z_LIMIT, Z_LIMIT],
      orange: () => false,
      curves: [],
      markers,
      xTicks: [-6, -4, -2, 0, 2, 4, 6],
      xTitle: 'wynik t; skrajne słupki zbierają wszystko poza ±6',
      unit: 't',
    };
    return plainHistScene(
      h,
      SMALL_CAM,
      BOX_SMALL,
      SMALL_TOP,
      `Wynik t z ${fmtCountCase(N_Z2, 'sesji', 'sesji')} po poprawce, która nic nie zmieniła`,
      `słupki: t z ${fmtInt(REPS_PRED)} powtórzeń · kreski: ±${T_Z}`,
      `Histogram ${fmtInt(REPS_PRED)} wyników t; kreski wyznaczają granicę ${T_Z} w obie strony.`,
    );
  },
};

const TH5 = tTheory(N5 - 1);
const THZ2 = tTheory(N_Z2 - 1);
const PRED_TRUTH = Math.round(REPS_PRED * THZ2.outside);
const PRED_FIVE = Math.round(REPS_PRED * TH5.outside);
const PRED_KNOWN = Math.round(REPS_PRED * 0.05);
/** Werdykt z2: znane odchylenie (ok. 50) i wynik dla 5 sesji (ok. 122) są nazwanymi pomyłkami → zawsze „daleko”. */
export function z2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 57) return 'daleko';
  if (g >= 65 && g <= 100) return 'trafione';
  if (g < 65 || g <= 110) return 'blisko';
  return 'daleko';
}
const z2: PredictTask = {
  kind: 'predykcja',
  id: '3.16-z2',
  title: `Ile razy |t| przekroczy ${T_Z} przy ${fmtCountCase(N_Z2, 'sesji', 'sesjach')}`,
  prompt: `Poprawka w Holu nic nie zmieniła. Losujemy ${sesji(N_Z2)} z jednego dzwonu, liczymy t z odchyleniem policzonym z tych ${fmtInt(N_Z2)} sesji i powtarzamy to ${fmtInt(REPS_PRED)} razy. **W ilu powtórzeniach |t| (wynik bez względu na znak) przekroczy ${T_Z}?** Wpisz liczbę od 0 do ${fmtInt(REPS_PRED)}.`,
  input: { type: 'number', min: 0, max: REPS_PRED, step: 1, format: (v) => `${fmtInt(v)} z ${fmtInt(REPS_PRED)}` },
  demo: predictDemo,
  hints: [
    'Odchylenie w mianowniku nie jest tu znane, tylko policzone z sesji, więc samo się waha. Im więcej sesji, tym mniej.',
    `Ogony są grubsze niż w dzwonie, ale cieńsze niż przy ${fmtCountCase(N5, 'sesji', 'sesjach')}: liczba stopni swobody to liczba sesji − 1 = ${fmtInt(N_Z2 - 1)}.`,
    `Szansa = 2 × (pole rozkładu t o ${dfLoc(N_Z2 - 1)} na prawo od ${T_Z}) = ${pct1(THZ2.outside)}, czyli ${fmtInt(REPS_PRED)} × ${fmtFixed(THZ2.outside, 3)} ≈ ${fmtInt(PRED_TRUTH)}.`,
  ],
  explanation: `Rozkład t o ${dfLoc(N_Z2 - 1)} ma grubsze ogony niż dzwon, ale cieńsze niż przy ${dfLoc(N5 - 1)}. Granica ${T_Z} jest przekraczana w ${pct1(THZ2.outside)} powtórzeń: mniej niż ${pct1(TH5.outside)} przy ${fmtCountCase(N5, 'sesji', 'sesjach')}, ale więcej niż ${fmtNum(5, 0)}% przy znanym odchyleniu.`,
  reveal: (answer, state) => {
    const g = Number(answer);
    const data = countAbs((state as PredState).sim.values, Z_LIMIT);
    const verdict = z2Verdict(g);
    const comment =
      g <= 57
        ? `${fmtInt(PRED_KNOWN)} z ${fmtInt(REPS_PRED)} to odpowiedź dla znanego odchylenia. Tu odchylenie jest policzone z ${fmtInt(N_Z2)} sesji i czasem wychodzi małe, więc wynik częściej ucieka poza ${T_Z}.`
        : verdict === 'trafione'
          ? `Dobrze: ze wzoru ${pct1(THZ2.outside)}. Ogony t przy ${dfLoc(N_Z2 - 1)} są grubsze niż w dzwonie, ale cieńsze niż przy ${dfLoc(N5 - 1)}.`
          : g > 110 && g <= 140
            ? `Ok. ${fmtInt(PRED_FIVE)} z ${fmtInt(REPS_PRED)} to wynik dla ${fmtCountCase(N5, 'sesji', 'sesji')}. Przy ${fmtCountCase(N_Z2, 'sesji', 'sesjach')} odchylenie z próby waha się mniej, więc ogony są cieńsze: ze wzoru ${pct1(THZ2.outside)}.`
            : `Ze wzoru wychodzi ${pct1(THZ2.outside)}, czyli ok. ${fmtInt(PRED_TRUTH)} z ${fmtInt(REPS_PRED)}. Wynik zależy też od losowania: w tym losowaniu jest ${fmtInt(data)}.`;
    return { truthText: `ze wzoru ${fmtInt(PRED_TRUTH)} z ${fmtInt(REPS_PRED)} (${pct1(THZ2.outside)}); w tym losowaniu ${fmtInt(data)}`, verdict, comment };
  },
  samples: { correct: PRED_TRUTH, wrong: PRED_FIVE },
};

// ───────────────────────────── z3: manipulacja ─────────────────────────────

const BOUND = 2.1;
const BEST = smallestSessions(BOUND);
const limitOf = (n: number): number => tQuantile(0.975, n - 1);
interface ManState {
  n: number;
}
const manDemo: Demo<ManState> = {
  params: [{ id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: N5, min: N_SLIDER.min, max: N_SLIDER.max, step: 1, scale: 'log', format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Math.min(N_SLIDER.max, Math.max(N_SLIDER.min, Math.round(Number(env.params.sesje) || N5))) }),
  view: (s) => {
    const lay = { x0: -7.5, x1: 8.5 };
    const lim = limitActors(s.n, limitOf, `${sesji(s.n)}: ${F3(limitOf(s.n))}`, true, Z_LIMIT, lay);
    const y = (v: number): number => LIM.y0 + ((v - LIM.vLo) / (LIM.vHi - LIM.vLo)) * LIM.h;
    const goal: ActorSpec = { kind: 'lines', id: 'cel', series: [{ key: 'cel', points: [[lay.x0, y(BOUND), 0.3], [lay.x1, y(BOUND), 0.3]], color: 'orange', width: 2.5, dashed: true, tags: ['cel'] }] };
    const labels = [...lim.labels, label('cel', [lay.x0 + 0.3, y(BOUND) - 0.45, 0], `próg ${fmtNum(BOUND, 1)}`, { style: 'muted', color: 'orange', anchor: 'left', tags: ['cel'] })];
    return frame(SMALL_CAM, [...lim.actors, goal], labels, 'Granica 95% a liczba sesji', 'krzywa: granica t · szara przerywana: dzwon · pomarańczowa: próg', 'Punkt pokazuje granicę dla wybranej liczby sesji; przerywana pomarańczowa linia to próg z polecenia.', SMALL_TOP);
  },
  readouts: (s) => [
    { label: 'Stopnie swobody', text: fmtInt(s.n - 1), value: s.n - 1 },
    { label: 'Granica 95%', text: F3(limitOf(s.n)), value: Math.round(limitOf(s.n) * 1000) / 1000, strong: true },
  ],
  intro: 'Suwak „Liczba sesji” przesuwa punkt po krzywej granicy 95%. Szukasz pierwszego miejsca, w którym punkt leży poniżej pomarańczowej linii.',
};

const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.16-z3',
  title: 'Ile sesji, żeby granica spadła poniżej progu',
  prompt: `Ustaw **najmniejszą** liczbę sesji (suwak „Liczba sesji”), przy której granica 95% rozkładu t spada poniżej ${fmtNum(BOUND, 1)}.`,
  demo: manDemo,
  check: (state) => {
    const s = state as ManState;
    const lim = limitOf(s.n);
    const below = lim < BOUND;
    const ok = below && s.n === BEST;
    return {
      ok,
      status: `${fmtCount(s.n, 'sesja', 'sesje', 'sesji')} to ${T_DF(s.n - 1)} i granica ${F3(lim)}. ${!below ? `To jeszcze nie poniżej ${fmtNum(BOUND, 1)}.` : ok ? 'To spełnia warunek i nie da się mniejszą liczbą sesji.' : 'Spełnione, ale da się mniejszą liczbą sesji.'}`,
    };
  },
  hints: [
    'Stopnie swobody to liczba sesji minus jeden; im ich więcej, tym granica niższa.',
    `Przy ${dfLoc(BEST - 2)} granica to ${F3(limitOf(BEST - 1))}, czyli jeszcze nie poniżej ${fmtNum(BOUND, 1)}.`,
    `${T_DF(BEST - 1)} dają granicę ${F3(limitOf(BEST))}, a to już poniżej ${fmtNum(BOUND, 1)}. ${T_DF(BEST - 1)} to ${fmtCount(BEST, 'sesja', 'sesje', 'sesji')}.`,
  ],
  explanation: `Granica 95% rozkładu t maleje z liczbą stopni swobody. Przy ${fmtCountCase(BEST - 1, 'sesji', 'sesjach')} wynosi ${F3(limitOf(BEST - 1))}, a przy ${fmtCountCase(BEST, 'sesji', 'sesjach')} ${F3(limitOf(BEST))}: dopiero ta druga liczba jest poniżej ${fmtNum(BOUND, 1)}. Dzwon daje ${T_Z}, więc granica t zbliża się do niego, ale go nie dotyka.`,
  samples: { correct: { sesje: BEST }, wrong: { sesje: N5 } },
};

// ───────────────────────────── z4: dobierz rozkład ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.16-z4',
  title: 'Dopasuj rozkład do opisu',
  prompt: 'Do każdej miary dobierz rozkład, który ją opisuje, gdy dane pochodzą z dzwonu.',
  options: [
    { id: 'normalny', label: 'rozkład normalny' },
    { id: 't', label: 'rozkład t' },
    { id: 'chi2', label: 'rozkład chi-kwadrat' },
    { id: 'f', label: 'rozkład F' },
  ],
  scenarios: [
    { id: 's1', text: 'Wynik z średniej z kilku sesji, gdy znamy prawdziwe odchylenie między sesjami.', correct: 'normalny', why: 'Dzielimy przez stałą, znaną liczbę, więc mianownik się nie waha: wynik to dzwon standardowy.' },
    { id: 's2', text: 'Wynik z średniej z kilku sesji, w którym odchylenie bierzemy z tych samych sesji.', correct: 't', why: 'Mianownik też jest losowy, bo odchylenie z małej próby się waha. To właśnie rozkład t, o grubszych ogonach niż dzwon.' },
    { id: 's3', text: 'Suma kwadratów sześciu niezależnych wyników z, po jednym z każdej strefy Stacji.', correct: 'chi2', why: 'Suma kwadratów niezależnych wyników z to definicja chi-kwadrat; tu ma sześć stopni swobody.' },
    { id: 's4', text: 'Iloraz wariancji czasu klatki z dziesięciu sesji przed poprawką i z dziesięciu sesji po niej, gdy nic się nie zmieniło.', correct: 'f', why: 'Iloraz dwóch wariancji z prób z tego samego dzwonu to rozkład F.' },
    { id: 's5', text: 'Wariancja z próby pomnożona przez (liczba sesji − 1) i podzielona przez prawdziwą wariancję.', correct: 'chi2', why: 'To suma kwadratów wyników z liczonych od średniej z próby, więc chi-kwadrat o (liczba sesji − 1) stopniach swobody.' },
  ],
  hints: [
    'Zapytaj, czy w mianowniku stoi coś znanego, czy coś zgadywanego z próby.',
    'Suma kwadratów daje chi-kwadrat, iloraz dwóch takich sum podzielonych przez swoje stopnie swobody daje F.',
    'Znane odchylenie: normalny. Odchylenie z próby: t. Suma kwadratów wyników z albo wariancja z próby pomnożona przez (sesje − 1) / prawdziwa wariancja: chi-kwadrat. Iloraz dwóch wariancji: F.',
  ],
  explanation: 'Trzy rozkłady „testowe” to trzy sposoby użycia tych samych sesji z dzwonu: suma kwadratów (chi-kwadrat), wynik z ze zgadywanym rozrzutem (t) i iloraz dwóch wariancji (F).',
  samples: { correct: { s1: 'normalny', s2: 't', s3: 'chi2', s4: 'f', s5: 'chi2' }, wrong: { s1: 't', s2: 'normalny', s3: 'f', s4: 'chi2', s5: 't' } },
};

export const tasks: Task[] = [z1, z2, z3, z4];
