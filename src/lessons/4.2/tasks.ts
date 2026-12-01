/**
 * Lekcja 4.2 — zadania: manipulacja (ziarno, które zapętla się najszybciej), liczbowe (krok z ziarna 6239),
 * wybór (dlaczego tyle ziaren kończy w zerze).
 */
import { fmtCountCase, fmtInt, fmtList } from '../../engine/format';
import type { Demo, Env, SceneSpec, Task } from '../../engine/types';
import type { CycleInfo } from '../../stats/generators';
import { DIGITS, SEED0, stepNo, TASK_SEED, digitStats, fixedPoints, orbit, pad, stateCount, trace } from './model';
import { CALC_FULL, CAM_TASK, calcActors, tapeActors, tapeCells } from './scene';

const p4 = (x: number): string => pad(x, DIGITS);
const N4 = stateCount(DIGITS);

// ───────────────────────────── 1. manipulacja ─────────────────────────────

interface ManState {
  seed: number;
  orbit: CycleInfo;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d);
export const manSeed = (p: Record<string, unknown>): number => num(p.gora, Math.floor(SEED0 / 100)) * 100 + num(p.dol, SEED0 % 100);

const manDemo: Demo<ManState> = {
  intro: 'Suwaki ustawiają ziarno po dwie cyfry. U góry pierwszy krok przepisu, niżej cały ciąg.',
  params: [
    { id: 'gora', label: 'Pierwsze dwie cyfry', kind: 'slider', default: Math.floor(SEED0 / 100), min: 0, max: 99, step: 1, format: (v) => pad(v, 2) },
    { id: 'dol', label: 'Ostatnie dwie cyfry', kind: 'slider', default: SEED0 % 100, min: 0, max: 99, step: 1, format: (v) => pad(v, 2) },
  ],
  init(env: Env): ManState {
    const seed = manSeed(env.params);
    return { seed, orbit: orbit(seed, DIGITS) };
  },
  view(s): SceneSpec {
    const { cells, skipped } = tapeCells(s.orbit);
    return {
      camera: CAM_TASK,
      actors: [...calcActors(trace(s.seed, DIGITS), DIGITS, CALC_FULL), ...tapeActors(cells, skipped, { digits: DIGITS, top: 3.0 })],
      caption: 'Niebieskie klocki: dobieg. Pomarańczowe: pętla i powtórka.',
    };
  },
};

/** Rozwiązania: stany różne od zera, które przechodzą same w siebie. */
export const FIXED = fixedPoints(DIGITS).filter((x) => x !== 0);
const EXAMPLE = FIXED.includes(2500) ? 2500 : FIXED[0];
const EX = trace(EXAMPLE, DIGITS);
/** Podpowiedź 2: liczba z dwoma zerami na końcu, która NIE przechodzi sama w siebie (częściowe rozwiązanie). */
const HINT_HEAD = 12;
const HINT_X = HINT_HEAD * 100;
const HX = trace(HINT_X, DIGITS);

const manTask: Task = {
  kind: 'manipulacja',
  id: '4.2-z1-najszybsza-petla',
  title: 'Ziarno, które zapętla się najszybciej',
  prompt: `Ustaw ziarno różne od ${p4(0)}, które zapętla się najszybciej: **już następny stan jest powtórką**. Suwaki ustawiają ziarno o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')} po dwie cyfry.`,
  demo: manDemo,
  check(state) {
    const s = state as ManState;
    const d = s.orbit.tailLength;
    const c = s.orbit.cycleLength ?? 0;
    const head = `Ziarno ${p4(s.seed)}: dobieg ${fmtInt(d)}, pętla ${fmtInt(c)}.`;
    if (s.seed === 0) return { ok: false, status: `${head} Zero przechodzi samo w siebie, ale szukamy ziarna różnego od zera.` };
    if (d === 0 && c === 1) return { ok: true, status: `${head} Następny stan to znowu ${p4(s.seed)}: powtórka od razu.` };
    if (d === 0) return { ok: false, status: `${head} Ziarno leży na pętli, ale wraca dopiero po ${fmtCountCase(c, 'kroku', 'krokach')}.` };
    return { ok: false, status: `${head} Następny stan jest inny — pierwsza powtórka dopiero po ${fmtCountCase(d + c, 'kroku', 'krokach')}.` };
  },
  hints: [
    'Szukasz stanu, który przechodzi sam w siebie: środek jego kwadratu to on sam. Spróbuj liczb z dwoma zerami na końcu.',
    `Policz liczbę z dwoma zerami na końcu, np. ${p4(HINT_X)}: ${p4(HINT_X)} × ${p4(HINT_X)} = ${fmtInt(HX.square)} → \`${HX.squareText}\` → środek ${p4(HX.next)}. Środek to dwie ostatnie cyfry z ${fmtInt(HINT_HEAD)} × ${fmtInt(HINT_HEAD)} = ${fmtInt(HINT_HEAD * HINT_HEAD)} i dwa zera. Szukasz dwóch pierwszych cyfr, których kwadrat kończy się nimi samymi.`,
    `Rachunek dla ${p4(EXAMPLE)}: kwadrat ${p4(EXAMPLE)} × ${p4(EXAMPLE)} = ${fmtInt(EX.square)}; zapis ${fmtCountCase(2 * DIGITS, 'cyfrą', 'cyframi')}: \`${EX.squareText}\`; środkowe ${fmtInt(DIGITS)} cyfry: ${p4(EX.next)} — to samo ziarno, więc dobieg ${fmtInt(0)}, pętla ${fmtInt(1)}. Wszystkie takie ziarna różne od zera: ${fmtList(FIXED.map(p4))}.`,
  ],
  explanation: `Ziarno, które przechodzi samo w siebie, ma dobieg ${fmtInt(0)} i pętlę długości ${fmtInt(1)}: bot dostaje w kółko tę samą liczbę od pierwszego losowania. Takich ziaren różnych od zera jest ${fmtInt(FIXED.length)}: ${fmtList(FIXED.map(p4))}. Nie ma ich wiele, ale do nich i do zera spływa duża część wszystkich ziaren.`,
  samples: { correct: { gora: Math.floor(EXAMPLE / 100), dol: EXAMPLE % 100 }, wrong: { gora: Math.floor(SEED0 / 100), dol: SEED0 % 100 } },
};

// ───────────────────────────── 2. liczbowe ─────────────────────────────

const T6 = trace(TASK_SEED, DIGITS);
const S4 = digitStats(DIGITS);
const EVERY_N = ['', '', 'drugie', 'trzecie', 'czwarte', 'piąte', 'szóste', 'siódme', 'ósme', 'dziewiąte', 'dziesiąte'];
/** „prawie co piąte” / „co piąte” / „nieco ponad co piąte” — z części ziaren (liczby całkowite, bez zaokrągleń). */
export function roughlyEvery(part: number, whole: number): string {
  const k = Math.round(whole / part);
  if (k < 2 || k >= EVERY_N.length) return 'mniej więcej co któreś';
  const how = part * k === whole ? '' : part * k < whole ? 'prawie ' : 'nieco ponad ';
  return `${how}co ${EVERY_N[k]}`;
}
/** Typowe pomyłki: cztery cyfry wycięte o jedną pozycję za wcześnie i pierwsze cztery cyfry. */
export const WRONG_EARLY = Number(T6.squareText.slice(T6.cutFrom - 1, T6.cutFrom - 1 + DIGITS));
export const WRONG_FIRST = Number(T6.squareText.slice(0, DIGITS));

const numTask: Task = {
  kind: 'liczbowe',
  id: '4.2-z2-nastepny-stan',
  title: 'Następny stan po ziarnie z najdłuższym ciągiem',
  prompt: `Ziarno ${p4(TASK_SEED)} daje najdłuższy ciąg ze wszystkich ${fmtCountCase(N4, 'ziarna', 'ziaren')} o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')}. **Jaki jest następny stan?** Policz ręcznie albo na kalkulatorze.`,
  answer: T6.next,
  tolerance: 0,
  answerText: p4(T6.next),
  mistakes: [
    { value: WRONG_EARLY, message: 'Wycięte cztery cyfry zaczynają się o jedną pozycję za wcześnie. Środek zaczyna się po odcięciu dwóch cyfr z lewej.' },
    { value: WRONG_FIRST, message: 'To pierwsze cztery cyfry kwadratu. Przepis bierze środek: odcina tyle samo cyfr z lewej, co z prawej.' },
    ...(T6.square !== T6.next ? [{ value: T6.square, message: 'To cały kwadrat. Nowy stan ma mieć cztery cyfry: środkowe cyfry zapisu ośmiocyfrowego.' }] : []),
  ],
  solution: [
    `kwadrat = ${p4(TASK_SEED)} × ${p4(TASK_SEED)} = ${fmtInt(T6.square)}`,
    `zapis ${fmtCountCase(2 * DIGITS, 'cyfrą', 'cyframi')}: \`${T6.squareText}\`${T6.zeros ? '' : ' (zer nie trzeba dopisywać)'}`,
    `odcinamy po ${fmtInt(T6.cutFrom)} cyfry z lewej i z prawej: zostaje ${p4(T6.next)}`,
  ],
  hints: [
    `Najpierw kwadrat: ${p4(TASK_SEED)} × ${p4(TASK_SEED)}.`,
    `Kwadrat zapisz ${fmtCountCase(2 * DIGITS, 'cyfrą', 'cyframi')} (z zerami z przodu, jeśli trzeba). Środek to cyfry od trzeciej do szóstej.`,
    `${p4(TASK_SEED)} × ${p4(TASK_SEED)} = ${fmtInt(T6.square)} → \`${T6.squareText}\` → odcinamy ${fmtInt(T6.cutFrom)} cyfry z lewej i ${fmtInt(T6.cutFrom)} z prawej → ${p4(T6.next)}.`,
  ],
  explanation: `${p4(TASK_SEED)} × ${p4(TASK_SEED)} = ${fmtInt(T6.square)}, zapis \`${T6.squareText}\`, środek ${p4(T6.next)}. Nawet to „najlepsze” ziarno daje tylko ${fmtInt(S4.max)} różnych stanów z ${fmtInt(N4)}.`,
  samples: { correct: String(T6.next), wrong: String(WRONG_EARLY) },
};

// ───────────────────────────── 3. wybór ─────────────────────────────

const choiceTask: Task = {
  kind: 'wybor',
  id: '4.2-z3-zero',
  title: 'Dlaczego tyle ziaren kończy w zerze',
  prompt: `W zerze kończy ${roughlyEvery(S4.zeroCount, N4)} ziarno o ${fmtCountCase(DIGITS, 'cyfrze', 'cyfrach')} (${fmtInt(S4.zeroCount)} z ${fmtInt(N4)}), i to na zawsze. **Dlaczego?**`,
  options: [
    {
      id: 'zero-w-siebie',
      text: `${fmtInt(0)} × ${fmtInt(0)} = ${fmtInt(0)}, więc zero przechodzi samo w siebie, a stany z wieloma zerami w środku kwadratu szybko do niego spływają.`,
      correct: true,
      why: 'Zero to pętla długości 1. Kwadrat liczby z małą liczbą niezerowych cyfr ma w środku dużo zer, więc kolejne stany maleją, aż zostaje samo zero. Stamtąd nie ma wyjścia.',
    },
    {
      id: 'zawiesza',
      text: 'Generator się zawiesza.',
      correct: false,
      why: 'Kusi, bo boty stoją w miejscu i wygląda to jak zawieszenie. Ale przepis działa dalej i w każdym kroku coś liczy — tylko wynik jest zawsze ten sam.',
    },
    {
      id: 'koniec-okresu',
      text: 'Zero oznacza koniec okresu; potem ciąg wróci do ziarna.',
      correct: false,
      why: 'Kusi przez analogię do lekcji 4.1, gdzie ciąg wracał do ziarna. Ale tu ziarno zwykle nie leży na pętli: stoi w dobiegu, a do dobiegu ciąg nigdy nie wraca.',
    },
    {
      id: 'zaokraglenie',
      text: 'To błąd zaokrąglenia.',
      correct: false,
      why: 'Kusi, bo przy dzieleniu i obcinaniu cyfr łatwo podejrzewać błąd rachunku. Ale wszystko liczy się dokładnie na liczbach całkowitych: kwadrat, zapis z zerami i wycięcie cyfr niczego nie zaokrąglają.',
    },
  ],
  hints: [
    'Policz jeden krok przepisu dla stanu zero.',
    `Spójrz na koniec taśmy z ziarna ${p4(SEED0)} w kroku ${stepNo('ciag')}: jak wyglądały stany tuż przed zerem?`,
    `${p4(0)} × ${p4(0)} = ${fmtInt(0)}, środek ${p4(0)} — zero przechodzi samo w siebie. Stany przed nim miały mało niezerowych cyfr, więc ich kwadraty miały zera w środku i wynik malał aż do zera.`,
  ],
  explanation: 'Zero to stały punkt przepisu, a stany z wieloma zerami do niego prowadzą. Przepis nie ma żadnego sposobu, żeby z zera wyjść — każdy bot, którego ciąg tam trafi, dostaje już tylko zera.',
  samples: { correct: ['zero-w-siebie'], wrong: ['koniec-okresu'] },
};

export const tasks: Task[] = [manTask, numTask, choiceTask];
