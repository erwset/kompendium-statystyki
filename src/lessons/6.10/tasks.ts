/**
 * Lekcja 6.10 — cztery zadania ze specyfikacji:
 *   1. manipulacja: znajdź szczyt wzgórza ręcznie (10 nowych sesji, scena przestrzenna),
 *   2. liczbowe: tempo awarii z przerw (rozkład wykładniczy),
 *   3. predykcja: szczyt wiarygodności odsetka awarii przy 0 awarii na 30 sesji,
 *   4. wybór: 2,00 a 2,11 ms — szczyt a dzielenie przez n − 1.
 */
import { makeEnv } from '../../engine/env';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, Task } from '../../engine/types';
import {
  DATA,
  DEFAULT_SEED_6_10,
  DROP_EXACT,
  MEAN_RANGE,
  MEAN_STEP,
  SD_RANGE,
  SD_STEP,
  STREAM_TASK,
  TASK_GAP,
  TASK_GAPS,
  TASK_N,
  ZERO,
  llNormal,
  normalPeak,
  ratePeak,
  roundTo,
  strongSessions,
  sum,
  type NormalPeak,
} from './model';
import { CAM_HILL, NORMAL_AXES, hillScene, ms1, ms2, sesji } from './scene';
import { zeroView } from './traps';

// ───────────────────────────── zadanie 1: manipulacja ─────────────────────────────

interface ManipState {
  xs: Float64Array;
  mean: number;
  sd: number;
}

/** 10 nowych sesji, których szczyt leży wewnątrz zakresu suwaków (inaczej kolejne losowanie z tego samego strumienia). */
export function taskData(env: Env): Float64Array {
  const parent = env.rng(STREAM_TASK);
  for (let k = 0; k < 50; k++) {
    const xs = strongSessions(TASK_N, parent.fork());
    const pk = normalPeak(xs);
    if (pk.mean > MEAN_RANGE[0] + 0.05 && pk.mean < MEAN_RANGE[1] - 0.05 && pk.sd > SD_RANGE[0] + 0.05 && pk.sd < SD_RANGE[1] - 0.05) return xs;
  }
  throw new Error('Lekcja 6.10: nie udało się wylosować danych zadania 1.');
}

const peakCache = new WeakMap<Float64Array, NormalPeak>();
const peakOf = (xs: Float64Array): NormalPeak => {
  let p = peakCache.get(xs);
  if (!p) peakCache.set(xs, (p = normalPeak(xs)));
  return p;
};

/** Brak do szczytu (z 3 miejscami, tak jak pokazujemy). */
export const gapOf = (s: ManipState): number => roundTo(peakOf(s.xs).ll - llNormal(s.xs, s.mean, s.sd), 3);

const snap = (v: unknown, r: [number, number], step: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? roundTo(Math.min(r[1], Math.max(r[0], Math.round(v / step) * step)), 2) : fallback;

const manipDemo: Demo<ManipState> = {
  params: [
    { id: 'mean', label: 'Średnia kandydata', kind: 'slider', default: 15, min: MEAN_RANGE[0], max: MEAN_RANGE[1], step: MEAN_STEP, format: (v) => ms1(v) },
    { id: 'sd', label: 'Odchylenie kandydata', kind: 'slider', default: 3, min: SD_RANGE[0], max: SD_RANGE[1], step: SD_STEP, format: (v) => ms2(v) },
  ],
  intro: `${sesji(TASK_N)} mocnego sprzętu w Arenie. Wzgórze: log-wiarygodność każdej pary (średnia, odchylenie). Kulka: Twój kandydat.`,
  init: (env) => ({ xs: taskData(env), mean: snap(env.params.mean, MEAN_RANGE, MEAN_STEP, 15), sd: snap(env.params.sd, SD_RANGE, SD_STEP, 3) }),
  view(s) {
    const pk = peakOf(s.xs);
    const h = hillScene({ ...NORMAL_AXES, f: (a, b) => llNormal(s.xs, a, b), key: s.xs, peak: [pk.mean, pk.sd], peakLL: pk.ll, cand: [s.mean, s.sd], showPeak: false });
    return { camera: CAM_HILL, actors: [...h.actors, { kind: 'labels', id: 'etykiety', items: h.labels }], caption: 'Szczyt nie jest zaznaczony — znajdź go suwakami. Pomarańczowa kulka: kandydat.' };
  },
  readouts(s): Readout[] {
    const ll = roundTo(llNormal(s.xs, s.mean, s.sd), 3);
    return [{ label: 'log-wiarygodność kandydata', text: fmtFixed(ll, 3), value: ll, tag: 'kandydat', strong: true }];
  },
};

/** Ustawienia trafiające w szczyt dla ziarna domyślnego (do samples). */
const DEFAULT_PEAK = normalPeak(taskData(makeEnv(DEFAULT_SEED_6_10, {})));
const onGrid = (v: number, step: number): number => roundTo(Math.round(v / step) * step, 2);

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

const GAP_SUM = sum(TASK_GAPS);
const RATE = ratePeak(TASK_GAPS);
const MEAN_GAP = GAP_SUM / TASK_GAPS.length;

// ───────────────────────────── zadanie 3: predykcja ─────────────────────────────

/** Reguła trzech (lekcja 5.10): górna granica 95% przy zerze zdarzeń = 3 / liczba. */
const RULE3 = 3 / ZERO.n;
/** Jedna awaria na ZERO.n sesji. */
const ONE = 1 / ZERO.n;
const pct1 = (p: number): string => fmtPct(p, 1);

const zeroDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => zeroView(ZERO.k, ZERO.n, `${sesji(ZERO.n)} na Tarasie, awarie: ${fmtInt(ZERO.k)}`),
  formulas: (): LiveFormula[] => [
    { result: { label: 'szczyt: odsetek awarii', value: ZERO.k / ZERO.n, text: fmtFixed(ZERO.k / ZERO.n, 2), tag: 'szczyt' }, expr: [{ label: 'sesje z awarią', value: ZERO.k, text: fmtInt(ZERO.k) }, '/', { label: 'wszystkie sesje', value: ZERO.n, text: fmtInt(ZERO.n) }] },
  ],
};

// ───────────────────────────── zadanie 4: wybór ─────────────────────────────

const PK10 = normalPeak(Float64Array.from(DATA));

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'manipulacja',
    id: '6.10-z1',
    title: 'Znajdź szczyt ręcznie',
    prompt: `Nowe ${sesji(TASK_N)} mocnego sprzętu w Arenie. **Ustaw suwaki średniej (co ${fmtNum(MEAN_STEP, 1)} ms) i odchylenia (co ${fmtNum(SD_STEP, 2)} ms) tak, żeby log-wiarygodność kandydata była najwyżej ${fmtNum(TASK_GAP, 2)} poniżej szczytu.** Szczyt nie jest zaznaczony; informacja zwrotna mówi, jak blisko jesteś, ale nie w którą stronę iść.`,
    demo: manipDemo,
    check(state) {
      const s = state as ManipState;
      const pk = peakOf(s.xs);
      const ll = roundTo(llNormal(s.xs, s.mean, s.sd), 3);
      const gap = gapOf(s);
      const ok = gap <= TASK_GAP;
      return {
        ok,
        status: ok
          ? `Log-wiarygodność ${fmtFixed(ll, 3)}; do szczytu brakuje ${fmtFixed(gap, 3)}, czyli nie więcej niż ${fmtNum(TASK_GAP, 2)}. Szczyt: ${ms1(pk.mean)} i ${ms2(pk.sd)}.`
          : `Log-wiarygodność ${fmtFixed(ll, 3)}; do szczytu brakuje ${fmtFixed(gap, 3)}.`,
      };
    },
    hints: [
      'Najpierw ustaw średnią przy stałym odchyleniu: przesuwaj ją, dopóki log-wiarygodność rośnie. Potem to samo z odchyleniem.',
      'Średnia w szczycie to średnia danych. Odchylenie szczytu nie zależy od tego, gdzie stoi średnia — liczy się od średniej danych.',
      'Krok po kroku: (1) ustaw odchylenie gdzieś w środku zakresu i przesuwaj średnią — brak do szczytu maleje, a potem znów rośnie; zostaw średnią tam, gdzie był najmniejszy (to średnia danych). (2) Przy tej średniej przesuwaj odchylenie tak samo; najmniejszy brak wypada przy pierwiastku z (suma kwadratów odchyleń / liczba sesji). (3) Sprawdź jeszcze średnią o jeden krok w każdą stronę — gdy nic nie zmniejsza braku, stoisz na szczycie.',
    ],
    explanation: 'Szczyt to średnia danych i odchylenie z dzieleniem przez liczbę sesji. Przy kroku suwaka co dziesiątą część milisekundy spadek od szczytu jest malutki, bo wzgórze przy szczycie jest płaskie: spadek rośnie z kwadratem odległości.',
    samples: { correct: { mean: onGrid(DEFAULT_PEAK.mean, MEAN_STEP), sd: onGrid(DEFAULT_PEAK.sd, SD_STEP) }, wrong: { mean: MEAN_RANGE[0], sd: SD_RANGE[1] } },
  },
  {
    kind: 'liczbowe',
    id: '6.10-z2',
    title: 'Tempo awarii z przerw',
    prompt: `Przerwy między kolejnymi awariami serwera Areny: ${TASK_GAPS.map((g) => fmtInt(g)).join(', ')} h. Czas do awarii opisuje rozkład wykładniczy (lekcja 3.10). **Jakie tempo awarii (na godzinę) ma największą wiarygodność?**`,
    answer: RATE,
    tolerance: 0.005,
    answerText: `${fmtNum(RATE, 2)} awarii na godzinę`,
    mistakes: [
      { value: MEAN_GAP, message: 'To średnia przerwa w godzinach. Tempo to jej odwrotność: ile awarii przypada na godzinę.' },
      { value: GAP_SUM, message: 'To suma przerw w godzinach, a pytanie jest o tempo: liczbę awarii na godzinę.' },
    ],
    solution: [
      'W rozkładzie wykładniczym szczyt wiarygodności to tempo = liczba przerw / suma przerw.',
      `suma przerw = ${TASK_GAPS.map((g) => fmtInt(g)).join(' + ')} = ${fmtInt(GAP_SUM)} h`,
      `tempo = ${fmtInt(TASK_GAPS.length)} / ${fmtInt(GAP_SUM)} = ${fmtNum(RATE, 2)} awarii na godzinę`,
    ],
    hints: [
      'W rozkładzie wykładniczym parametrem jest tempo; średnia przerwa = 1 / tempo. Szczyt wiarygodności ma prosty wzór z kroku 4.',
      'Szczyt: tempo = liczba przerw / suma przerw. Policz najpierw sumę przerw.',
      `Suma przerw: ${TASK_GAPS.map((g) => fmtInt(g)).join(' + ')} = ${fmtInt(GAP_SUM)} h. Przerw jest ${fmtInt(TASK_GAPS.length)}. Tempo = ${fmtInt(TASK_GAPS.length)} / ${fmtInt(GAP_SUM)} = ${fmtNum(RATE, 2)} awarii na godzinę.`,
    ],
    explanation: `tempo = ${fmtInt(TASK_GAPS.length)} / ${fmtInt(GAP_SUM)} = ${fmtNum(RATE, 2)} awarii na godzinę, czyli średnio jedna awaria co ${fmtNum(MEAN_GAP, 1)} h. Szczyt wiarygodności dla tempa to odwrotność średniej przerwy.`,
    samples: { correct: fmtNum(RATE, 2), wrong: fmtNum(MEAN_GAP, 1) },
  },
  {
    kind: 'predykcja',
    id: '6.10-z3',
    title: 'Zero awarii na nowym Tarasie',
    prompt: `${sesji(ZERO.n)} na nowym Tarasie, ani jednej awarii. **Gdzie leży szczyt wiarygodności odsetka awarii?**`,
    input: { type: 'slider', min: 0, max: 10, step: 0.1, format: (v) => `${fmtNum(v, 1)}%` },
    demo: zeroDemo,
    hints: [
      'Wiarygodność odsetka to odsetek do potęgi „awarie” razy (1 − odsetek) do potęgi „sesje bez awarii”. Ile tu jest awarii?',
      'Przy zerze awarii zostaje sam czynnik (1 − odsetek) do potęgi „liczba sesji”. Jak zmienia się, gdy odsetek rośnie od zera?',
      'Czynnik (1 − odsetek) maleje, gdy odsetek rośnie, a potęga tego nie zmienia. Krzywa jest najwyżej na samym początku: szczyt = awarie / sesje = 0.',
    ],
    explanation: `Szczyt leży w ${pct1(0)}: ${fmtInt(ZERO.k)} / ${fmtInt(ZERO.n)} = 0. Krzywa (1 − odsetek) do potęgi ${fmtInt(ZERO.n)} maleje od zera. Szczyt nie mówi jednak, że awarie są niemożliwe: dane zgadzają się też z kilkoma procentami.`,
    reveal(answer) {
      const a = Number(answer) / 100;
      const verdict = a <= 0.005 + 1e-9 ? 'trafione' : a <= 0.02 + 1e-9 ? 'blisko' : 'daleko';
      const near1 = Math.abs(a - ONE) <= 0.006;
      const near3 = a >= RULE3 - 0.012;
      const comment =
        verdict === 'trafione'
          ? `Szczyt mówi „zero”, ale przy ${fmtCountCase(ZERO.n, 'sesji', 'sesjach')} dane zgadzają się też z kilkoma procentami — pasek u dołu wykresu sięga ok. ${pct1(dropTop())}. Lekcja 6.12 pokaże, jak to wyrazić.`
          : near3
            ? `${pct1(RULE3)} to reguła trzech (lekcja 5.10): górna granica rozsądnych odsetków, nie szczyt. Szczyt to awarie / sesje = ${fmtInt(ZERO.k)} / ${fmtInt(ZERO.n)}.`
            : near1
              ? `${pct1(ONE)} to jedna awaria na ${sesji(ZERO.n)}: tam leżałby szczyt, gdyby padła jedna awaria. Przy zerze awarii szczyt to ${fmtInt(ZERO.k)} / ${fmtInt(ZERO.n)}.`
            : `Szczyt to awarie / sesje = ${fmtInt(ZERO.k)} / ${fmtInt(ZERO.n)}. Odsetek ${pct1(a)} też nie jest wykluczony, ale krzywa stoi tam niżej niż w zerze.`;
      return { truthText: pct1(0), verdict, comment };
    },
    samples: { correct: 0, wrong: roundTo(ONE * 100, 1) },
  },
  {
    kind: 'wybor',
    id: '6.10-z4',
    title: 'Dwa odchylenia z tych samych sesji',
    prompt: `Szczyt wiarygodności dla odchylenia czasu klatki z ${sesji(PK10.n)} to ${ms2(PK10.sd)}, a odchylenie z lekcji 1.5 (dzielenie przez n − 1) — ${ms2(PK10.sd1)}. **Co jest prawdą?**`,
    options: [
      {
        id: 'obciazenie',
        text: 'Szczyt dzieli przez n i przy małej próbie średnio lekko zaniża rozrzut; przy dużej próbie różnica znika.',
        correct: true,
        why: `Szczyt dzieli sumę kwadratów przez ${fmtInt(PK10.n)}, wersja z lekcji 1.5 przez ${fmtInt(PK10.n - 1)}. Iloraz dzielników ${fmtInt(PK10.n)} / ${fmtInt(PK10.n - 1)} zbliża się do jedności, gdy sesji przybywa.`,
      },
      {
        id: 'blad',
        text: `${ms2(PK10.sd1)} to błąd, bo nie leży na szczycie.`,
        correct: false,
        why: 'Kusi, bo szczyt to „najlepsze tłumaczenie” danych. Ale lekcja 1.5 zmienia dzielnik celowo: chce, żeby kwadrat oszacowania (wariancja) średnio trafiał w prawdziwą wariancję. To inny cel niż szczyt wiarygodności, a nie pomyłka.',
      },
      {
        id: 'dane',
        text: 'Różnica oznacza błąd w danych.',
        correct: false,
        why: 'Kusi, bo dwie liczby z tych samych danych powinny się zgadzać. Ale obie są policzone z tej samej sumy kwadratów — różnią się tylko dzielnikiem, więc dane nie mają tu nic do rzeczy.',
      },
      {
        id: 'co-innego',
        text: 'Obie liczby dotyczą czego innego: odchylenia średniej i odchylenia sesji.',
        correct: false,
        why: 'Kusi, bo w lekcji 6.2 było odchylenie średniej (błąd standardowy). Ale tu obie liczby opisują rozrzut pojedynczych sesji; błąd standardowy byłby dużo mniejszy.',
      },
    ],
    hints: [
      'Porównaj oba wzory: co jest w liczniku, a co w mianowniku?',
      `Obie liczby to pierwiastek z (suma kwadratów odchyleń / dzielnik). Dzielnik to ${fmtInt(PK10.n)} albo ${fmtInt(PK10.n - 1)}.`,
      `Szczyt: √(${fmtFixed(PK10.ss, 1)} / ${fmtInt(PK10.n)}) = ${ms2(PK10.sd)}; lekcja 1.5: √(${fmtFixed(PK10.ss, 1)} / ${fmtInt(PK10.n - 1)}) = ${ms2(PK10.sd1)}. Mniejszy dzielnik daje większą liczbę. Lekcja 1.5 dzieli przez n − 1, bo dzielenie przez n średnio zaniża rozrzut — szczyt jest więc lekko obciążony, a przy dużej liczbie sesji oba dzielniki są prawie równe.`,
    ],
    explanation: `Dobrze: szczyt dzieli sumę kwadratów przez liczbę sesji i przy małej próbie średnio zaniża rozrzut — jest obciążony, ale zgodny. Przy ${fmtCountCase(PK10.n, 'sesji', 'sesjach')} to ${ms2(PK10.sd)} wobec ${ms2(PK10.sd1)}; przy setkach sesji różnica jest niezauważalna.`,
    samples: { correct: ['obciazenie'], wrong: ['blad'] },
  },
];

/** Górna granica odsetków mniej niż 1,92 pod szczytem przy 0 awarii na 30 sesji. */
function dropTop(): number {
  // (1 − p)^n spada o 1,92 w logarytmie: n × ln(1 − p) = −1,92
  return 1 - Math.exp(-DROP_EXACT / ZERO.n);
}

/** Do testów. */
export const _test = { DEFAULT_PEAK, RATE, MEAN_GAP, RULE3, dropTop };
