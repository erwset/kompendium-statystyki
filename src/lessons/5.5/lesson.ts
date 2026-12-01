/**
 * LEKCJA 5.5 „Próbkowanie procentowe i przez skrót” (specyfikacja: docs/specs/5.5.md).
 *
 * Układ plików: model.ts (stałe, decyzje, symulacja dni, rachunki), scene.ts (obraz), ten plik (stan,
 * osiem kroków, animacje), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki losowań: liczby 0–1 wszystkich 10 000 sesji dnia (klient), liczba sesji w próbie
 * przez 1 000 dni przy decyzji po sesji i przez 1 000 losowań przy decyzji po użytkowniku. Decyzje przez skrót
 * nie zależą od ziarna (tylko od soli), więc są stałymi modułu.
 */
import { ease } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AXIS,
  BUCKETS,
  DAYS,
  GUESS_HIT,
  GUESS_NEAR,
  LEVEL,
  N_SESSIONS,
  N_USERS,
  RATE,
  SALT,
  SESSION_BAND,
  SESSION_ID0,
  STEP_ORDER,
  STREAM_DAY,
  STREAM_DAYS,
  STREAM_DAYS_USER,
  SUM_SQ,
  USER_BAND,
  USER_GROUPS,
  YESTERDAY,
  ZOOM,
  clientNumbers,
  countBeyond,
  countIn,
  expected,
  hashNumbers,
  sdCount,
  sdUsers,
  shown,
  simBand,
  simulateDays,
  simulateUserDays,
  tailBeyond,
  userSampleSessions,
  userSizes,
  type StepId,
} from './model';
import { dni, histPeak, sesji, sessionCells, stage, userBlocks, uzytkDop, type InsetRow, type StageOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stałe dnia (bez ziarna) ─────────────────────────────

export const E = expected(N_SESSIONS, RATE);
/** Rozrzut pokazany z jednym miejscem (21,8) — rachunki w tekstach liczone z tej liczby. */
export const SD = shown(sdCount(N_SESSIONS, RATE), 1);
export const SD_USER = shown(sdUsers(USER_GROUPS, RATE), 1);
/** Odległość wczorajszego wyniku w rozrzutach (z pokazanych liczb). */
export const DIST = shown((E - YESTERDAY) / SD, 2);
/** Szansa wyniku co najmniej tak daleko od oczekiwanej (rachunek dokładny). */
export const TAIL = tailBeyond(N_SESSIONS, RATE, E - YESTERDAY);
/** Decyzje przez skrót: sesje (identyfikatory od SESSION_ID0) i użytkownicy (od 0), sól SALT. */
export const SESSION_HASH = hashNumbers(N_SESSIONS, SALT, SESSION_ID0);
export const USER_HASH = hashNumbers(N_USERS, SALT);
const SIZES = userSizes();
export const USER_SAMPLE = userSampleSessions(USER_HASH, SIZES, RATE);
const USER_WHOLE = Uint8Array.from(USER_HASH, (v) => (v < RATE ? 1 : 0));

const indicesBelow = (xs: ArrayLike<number>): number[] => {
  const out: number[] = [];
  for (let i = 0; i < xs.length; i++) if (xs[i] < RATE) out.push(i);
  return out;
};
const HASH_SAMPLED = indicesBelow(SESSION_HASH);
const PLAIN_USERS = userBlocks(null);
const WHOLE_USERS = userBlocks(USER_WHOLE);

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Liczby 0–1 wylosowane w kliencie przez każdą sesję dnia. */
  client: Float64Array;
  /** Liczba sesji w próbie przez DAYS dni (decyzja po sesji). */
  days: Int32Array;
  /** To samo przy decyzji po użytkowniku (DAYS różnych soli). */
  daysUser: Int32Array;
}

export const PREDICT_RANGE = '5.5-p-zakres';

function setup(env: Env): State {
  return {
    phase: 'pytanie',
    client: clientNumbers(N_SESSIONS, env.rng(STREAM_DAY)),
    days: simulateDays(DAYS, N_SESSIONS, RATE, env.rng(STREAM_DAYS)),
    daysUser: simulateUserDays(DAYS, USER_GROUPS, RATE, env.rng(STREAM_DAYS_USER)),
  };
}

/** Sesje w próbie w kliencie (numery rosnąco). */
const sampledCache = new WeakMap<Float64Array, number[]>();
export function clientSampled(s: State): number[] {
  let v = sampledCache.get(s.client);
  if (!v) {
    v = indicesBelow(s.client);
    sampledCache.set(s.client, v);
  }
  return v;
}

const minMax = (xs: ArrayLike<number>): [number, number] => {
  let a = Infinity;
  let b = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    a = Math.min(a, xs[i]);
    b = Math.max(b, xs[i]);
  }
  return [a, b];
};
const simSd = (xs: ArrayLike<number>): number => {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let ss = 0;
  for (let i = 0; i < xs.length; i++) ss += (xs[i] - m) ** 2;
  return Math.sqrt(ss / xs.length);
};

/** Powiększenie: pierwsze sesje dnia; jeśli żadna z nich nie jest w próbie, ostatni wiersz to pierwsza sesja w próbie. */
export function insetSessions(values: ArrayLike<number>): number[] {
  const out = Array.from({ length: ZOOM - 1 }, (_, i) => i);
  let first = -1;
  for (let i = 0; i < values.length; i++)
    if (values[i] < RATE) {
      first = i;
      break;
    }
  out.push(first >= 0 && first >= ZOOM - 1 && !out.some((i) => values[i] < RATE) ? first : ZOOM - 1);
  return out;
}

const insetRows = (values: ArrayLike<number>, hash: boolean): InsetRow[] =>
  insetSessions(values).map((i, k, arr) => {
    const gap = k === arr.length - 1 && i !== arr[k - 1] + 1 ? '… ' : '';
    const v = values[i];
    return { text: `${gap}sesja ${fmtInt(i + 1)}: ${hash ? 'skrót → ' : ''}${fmtFixed(v, 4)} → ${v < RATE ? 'w próbie' : 'poza próbą'}`, inSample: v < RATE };
  });

// ───────────────────────────── obraz ─────────────────────────────

const TITLE = `dzień Stacji: ${sesji(N_SESSIONS)} od ${uzytkDop(N_USERS)}`;
const HIST_TITLE = `liczba sesji w próbie: ${dni(DAYS)}`;
const BAND_TEXT = `${fmtPct(LEVEL)} dni: ${fmtInt(SESSION_BAND[0])}–${fmtInt(SESSION_BAND[1])}`;
const counterOf = (k: number): string => `w próbie: ${sesji(k)}`;

function base(s: State): StageOptions {
  return {
    title: TITLE,
    counter: `szansa: ${fmtPct(RATE)} sesji`,
    whole: null,
    sampled: [],
    inset: null,
    main: null,
    back: null,
    peak: histPeak(s.days),
    histTitle: HIST_TITLE,
    axis: 0,
    band: null,
    wideBand: null,
    expected: null,
    marker: null,
    fixed: null,
    guess: null,
    legend: '',
    caption: '',
    userItems: PLAIN_USERS,
  };
}

function clientOptions(s: State): StageOptions {
  return { ...base(s), sampled: clientSampled(s), counter: counterOf(clientSampled(s).length) };
}

function histOptions(s: State): StageOptions {
  return {
    ...clientOptions(s),
    axis: 1,
    main: { values: s.days, count: s.days.length, color: 'orange', tag: 'dni' },
    band: SESSION_BAND,
    bandText: BAND_TEXT,
    expected: E,
    legend: `przerywana kreska: oczekiwana liczba; pas: ${fmtPct(LEVEL)} dni`,
  };
}

const markerOf = { value: YESTERDAY, text: `wczoraj: ${fmtInt(YESTERDAY)}` };

function guessOf(env: Env): [number, number] | null {
  const a = env.answers[PREDICT_RANGE];
  if (!Array.isArray(a) || a.length !== 2) return null;
  const lo = Math.max(AXIS[0], Math.min(Number(a[0]), Number(a[1])));
  const hi = Math.min(AXIS[1], Math.max(Number(a[0]), Number(a[1])));
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
}

function summaryTable(): OverlaySpec {
  const yes = 'tak';
  const no = 'nie';
  return {
    kind: 'table',
    id: 'podsumowanie',
    title: 'Cztery schematy próbkowania',
    placement: 'full',
    columns: ['liczebność losowa?', 'decyzja w kliencie?', 'spójne między systemami?', 'śledzi użytkownika?'],
    rows: [
      { header: 'procentowe w kliencie', cells: [{ text: `${yes}, rozrzut ${fmtFixed(SD, 1)}` }, { text: yes }, { text: `${no}, każdy system losuje sam` }, { text: no }] },
      { header: `stała liczba (${fmtInt(E)})`, cells: [{ text: no }, { text: `${no}, potrzebna cała lista dnia` }, { text: `${no}, chyba że zapiszesz listę` }, { text: no }] },
      { header: 'skrót sesji', cells: [{ text: `${yes}, rozrzut ${fmtFixed(SD, 1)}` }, { text: yes }, { text: yes, strong: true }, { text: no }] },
      { header: 'skrót użytkownika', cells: [{ text: `${yes}, rozrzut ${fmtFixed(SD_USER, 1)}` }, { text: yes }, { text: yes }, { text: yes, strong: true }] },
    ],
  };
}

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return stage({ ...base(s), caption: `Kolumna = użytkownik, wysokość kolumny = liczba jego sesji. Cała mozaika to ${sesji(N_SESSIONS)} jednego dnia.` });
    case 'rzut':
      return stage({ ...clientOptions(s), inset: { title: 'pierwsze sesje dnia i ich liczby 0–1', rows: insetRows(s.client, false) }, caption: `Pomarańczowa komórka = sesja, której liczba wypadła poniżej ${fmtNum(RATE)}: zapisuje pełną telemetrię.` });
    case 'zakres':
      return stage({ ...clientOptions(s), axis: 1, expected: E, guess: guessOf(env), legend: 'przerywana kreska: oczekiwana liczba', caption: 'Pusta oś czeka na wyniki wielu dni. Pas na osi to Twój zakres.' });
    case 'tysiac':
      return stage({ ...histOptions(s), caption: `Każdy dzień dokłada kawałek słupka. Pas obejmuje ${fmtPct(LEVEL)} dni z rachunku.` });
    case 'odpowiedz':
      return stage({ ...histOptions(s), marker: markerOf, caption: `Pomarańczowa kreska: wczorajsze ${fmtInt(YESTERDAY)}. Leży w pasie.` });
    case 'stala':
      return stage({
        ...histOptions(s),
        main: null,
        back: { values: s.days, count: s.days.length, color: 'muted', opacity: 0.5, tag: 'dni' },
        bandOpacity: 0.1,
        fixed: { value: E, text: `stała liczba: ${dni(DAYS)} na ${fmtInt(E)}` },
        caption: `Szare słupki: próbkowanie procentowe. Pomarańczowa kolumna: losowanie dokładnie ${sesji(E)} — wszystkie dni na jednej liczbie.`,
      });
    case 'skrot':
      return stage({
        ...base(s),
        sampled: HASH_SAMPLED,
        counter: counterOf(HASH_SAMPLED.length),
        inset: { title: `te same sesje, liczba 0–1 ze skrótu (sól ${SALT})`, rows: insetRows(SESSION_HASH, true) },
        caption: 'Liczba 0–1 pochodzi teraz ze skrótu identyfikatora sesji, a nie z losowania. Inny zestaw sesji, ten sam mechanizm progu.',
      });
    case 'uzytkownik':
    case 'podsumowanie':
      return stage({
        ...histOptions(s),
        sampled: [],
        userItems: WHOLE_USERS,
        counter: counterOf(USER_SAMPLE.sessions),
        main: { values: s.daysUser, count: s.daysUser.length, color: 'orange', tag: 'dni-uzytkownik' },
        back: { values: s.days, count: s.days.length, color: 'muted', opacity: 0.5, tag: 'dni' },
        histTitle: `liczba sesji w próbie: ${fmtInt(DAYS)} losowań`,
        wideBand: USER_BAND,
        wideText: `po użytkownikach ${fmtPct(LEVEL)}: ${fmtInt(USER_BAND[0])}–${fmtInt(USER_BAND[1])}`,
        marker: markerOf,
        legend: 'szare: klucz sesja; pomarańczowe: klucz użytkownik',
        caption: 'Cała kolumna użytkownika jest pomarańczowa albo niebieska. Pomarańczowy histogram jest dużo szerszy niż szary.',
        ...(s.phase === 'podsumowanie' ? { overlay: summaryTable() } : {}),
      });
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Kolejność „przychodzenia” sesji w animacji kroku 1 (stała permutacja: i × 6007 modulo liczba sesji). */
const arrival = (i: number): number => ((i * 6007) % N_SESSIONS) / N_SESSIONS;

const rzutCache = new WeakMap<State, { order: number[]; rows: InsetRow[] }>();

function rzutFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  let c = rzutCache.get(next);
  if (!c) {
    c = { order: [...clientSampled(next)].sort((a, b) => arrival(a) - arrival(b)), rows: insetRows(next.client, false) };
    rzutCache.set(next, c);
  }
  const p = ease(t / 0.85);
  let k = 0;
  while (k < c.order.length && arrival(c.order[k]) < p) k++;
  const seen = Math.min(N_SESSIONS, Math.round(p * N_SESSIONS));
  const shownRows = Math.min(c.rows.length, Math.floor((t / 0.6) * c.rows.length));
  return stage({
    ...base(next),
    sampled: c.order.slice(0, k),
    counter: `sprawdzone: ${fmtInt(seen)} · w próbie: ${fmtInt(k)}`,
    inset: { title: 'pierwsze sesje dnia i ich liczby 0–1', rows: c.rows.slice(0, shownRows) },
    caption: 'Sesje startują jedna po drugiej i każda losuje swoją liczbę.',
  });
}

const manyCache = new WeakMap<State, StageOptions>();

function manyFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  let o = manyCache.get(next);
  if (!o) {
    const h = histOptions(next);
    o = { ...h, cellItems: sessionCells(h.sampled) };
    manyCache.set(next, o);
  }
  const count = Math.max(1, Math.round(DAYS * t * t));
  const band = Math.max(0, (t - 0.75) / 0.25);
  return stage({
    ...o,
    main: { values: next.days, count, color: 'orange', tag: 'dni' },
    band: band > 0 ? SESSION_BAND : null,
    bandOpacity: 0.22 * band,
    bandText: band >= 1 ? BAND_TEXT : undefined,
    counter: `dni: ${fmtInt(count)} z ${fmtInt(DAYS)}`,
    caption: 'Każdy dzień to nowe liczby wszystkich sesji i jedna nowa liczba sesji w próbie.',
  });
}

// ───────────────────────────── wzory i pomocniki tekstów ─────────────────────────────

const termN = { label: 'liczba sesji dnia', value: N_SESSIONS, text: fmtInt(N_SESSIONS), tag: 'uzytkownicy' };
const termP = { label: 'szansa', value: RATE, text: fmtNum(RATE, 3) };
const termQ = { label: '(1 − szansa)', value: 1 - RATE, text: fmtNum(1 - RATE, 3) };
const termE = { label: 'oczekiwana liczba', value: E, text: fmtInt(E), tag: 'oczekiwana' };
const termSd = { label: 'rozrzut liczby', value: SD, text: fmtFixed(SD, 1), tag: 'pas' };

export const expectedFormula = (): LiveFormula => ({ result: termE, expr: [termN, '×', termP] });
export const sdFormula = (): LiveFormula => ({
  result: termSd,
  expr: ['pierwiastek z (', termN, '×', termP, '×', termQ, ')'],
  note: `Pod pierwiastkiem: ${fmtInt(N_SESSIONS)} × ${fmtNum(RATE, 3)} × ${fmtNum(1 - RATE, 3)} = ${fmtNum(N_SESSIONS * RATE * (1 - RATE), 2)}. To rozrzut z [[rozkład dwumianowy|rozkładu dwumianowego]] (lekcja 3.2).`,
});

/** Ile dni z symulacji leży co najmniej tak daleko od oczekiwanej jak wczoraj. */
export const farDays = (s: State): number => countBeyond(s.days, E, E - YESTERDAY);
const share3 = (k: number): number => shown(k / DAYS, 3);

/** Odchylenie liczby dnia od oczekiwanej słowami. */
function dayVsExpected(k: number): string {
  if (k === E) return `akurat ${sesji(k)} — to przypadek, nikt tej liczby nie pilnował`;
  return `${sesji(k)}, o ${fmtInt(Math.abs(k - E))} ${k < E ? 'mniej' : 'więcej'} niż ${fmtInt(E)}`;
}

const rangeText = (r: [number, number]): string => `od ${fmtInt(r[0])} do ${fmtInt(r[1])}`;

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

const predictRange: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RANGE,
  title: `zakres ${fmtPct(LEVEL)} dni`,
  prompt: `Powtarzamy dzień Stacji ${fmtInt(DAYS)} razy: ${sesji(N_SESSIONS)}, każda z szansą ${fmtPct(RATE)}, za każdym razem nowe liczby 0–1.\n\n**W jakim zakresie zmieści się ${fmtPct(LEVEL)} dziennych liczb sesji w próbie?** Zaznacz zakres na osi.`,
  input: { type: 'range', min: AXIS[0], max: AXIS[1], step: 1, format: (v) => fmtInt(v) },
  hints: [
    `Każda sesja decyduje osobno. Czy coś pilnuje, żeby razem wyszło dokładnie ${fmtInt(E)}?`,
    `Liczba sesji w próbie to liczba sukcesów w ${fmtInt(N_SESSIONS)} niezależnych próbach z szansą ${fmtNum(RATE, 3)} — rozkład dwumianowy z lekcji 3.2. Jego typowy rozrzut = pierwiastek z (liczba prób × szansa × (1 − szansa)).`,
    `${fmtInt(N_SESSIONS)} × ${fmtNum(RATE, 3)} × ${fmtNum(1 - RATE, 3)} = ${fmtNum(N_SESSIONS * RATE * (1 - RATE), 2)}; pierwiastek z tego to ${fmtFixed(SD, 1)}. ${fmtPct(LEVEL)} dni leży mniej więcej w ±2 rozrzutach: 2 × ${fmtFixed(SD, 1)} = ${fmtFixed(2 * SD, 1)}, czyli od ok. ${fmtInt(E - 2 * SD)} do ${fmtInt(E + 2 * SD)}.`,
  ],
  explanation: `Pas ${fmtPct(LEVEL)} dni sięga ${rangeText(SESSION_BAND)} — kilkadziesiąt sesji w każdą stronę. Zakres w rodzaju ${fmtInt(E - 5)}–${fmtInt(E + 5)} to najczęstsza pomyłka: zakłada, że stała szansa daje stałą liczbę.`,
  reveal(answer, state) {
    const s = state as State;
    const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
    const miss = Math.max(Math.abs(lo - SESSION_BAND[0]), Math.abs(hi - SESSION_BAND[1]));
    const inside = countIn(s.days, lo, hi);
    const width = hi - lo;
    const tw = SESSION_BAND[1] - SESSION_BAND[0];
    const badWidth = width < tw / 2 || width > 2 * tw;
    const verdict = miss <= GUESS_HIT ? 'trafione' : miss <= GUESS_NEAR && !badWidth ? 'blisko' : 'daleko';
    const note =
      width < tw / 2
        ? ` Zakres jest ${krotnie(tw / Math.max(1, width))} za wąski: stała szansa nie daje stałej liczby.`
        : width > 2 * tw
          ? ` Zakres jest ${krotnie(width / tw)} za szeroki: przy ${fmtInt(N_SESSIONS)} sesjach liczba skacze tylko o kilkadziesiąt.`
          : verdict === 'trafione'
            ? ' Dobre wyczucie rozrzutu.'
            : ' Szerokość jest bliska, ale zakres jest przesunięty albo nierówny.';
    return {
      truthText: `${fmtPct(LEVEL)} dni: ${rangeText(SESSION_BAND)} (rachunek); w tej symulacji ${rangeText(simBand(s.days))}`,
      verdict,
      comment: `W Twoim zakresie (${rangeText([lo, hi])}) leży ${fmtInt(inside)} z ${dni(DAYS)} (${fmtPct(inside / DAYS)}).${note}`,
    };
  },
  samples: { correct: [SESSION_BAND[0], SESSION_BAND[1]], wrong: [E - 5, E + 5] },
  revealAt: 'tysiac',
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'rzut',
    title: 'Każda sesja rzuca własną liczbą',
    what: (s) =>
      `Przy starcie każda z ${sesji(N_SESSIONS)} losuje w kliencie liczbę od 0 do 1. Gdy wypadnie poniżej ${fmtNum(RATE, 3)}, sesja zapisuje pełną telemetrię i jej komórka w mozaice robi się pomarańczowa. To [[próbkowanie procentowe]] (Bernoulli sampling): każdy rekord osobno, z tą samą szansą ${fmtPct(RATE)}. W tym dniu próba obejmuje ${dayVsExpected(clientSampled(s).length)}.`,
    why: () =>
      `Decyzja jest osobna dla każdej sesji i nikt nie pilnuje sumy, więc liczba w próbie wychodzi taka, jak wypadnie. Żeby ocenić wczorajsze ${fmtInt(YESTERDAY)}, trzeba wiedzieć, jak bardzo ta liczba skacze z dnia na dzień — to następny krok.`,
    formulas: (s) => {
      const k = clientSampled(s).length;
      return [
        {
          result: { label: 'udział sesji w próbie', value: k / N_SESSIONS, text: fmtFixed(k / N_SESSIONS, 4), tag: 'w-probie' },
          expr: [{ label: 'sesje w próbie', value: k, text: fmtInt(k), tag: 'w-probie' }, '/', termN],
          note: `Szansa wynosiła ${fmtNum(RATE, 3)}, a udział wyszedł ${fmtFixed(k / N_SESSIONS, 4)}: losowanie nie trafia w szansę co do cyfry.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'rzut' }),
    animate: { duration: 6, frame: rzutFrame, lead: `Każda z ${sesji(N_SESSIONS)} losuje swoją liczbę. Patrz, które komórki robią się pomarańczowe.` },
  },
  {
    id: 'zakres',
    title: 'Ten sam dzień wiele razy',
    predict: predictRange,
    what: () =>
      `Wyobraź sobie, że ten sam dzień powtarzamy ${fmtInt(DAYS)} razy: te same ${sesji(N_SESSIONS)}, ta sama szansa ${fmtPct(RATE)}, za każdym razem nowe liczby 0–1. Pod mozaiką stoi pusta oś liczby sesji w próbie. Przerywana kreska to [[wartość oczekiwana|liczba oczekiwana]] (expected value), a pas na osi — Twój zakres.`,
    why: () => `Typ zapisany przed rachunkiem pokaże, czy intuicja „stała szansa, więc stała liczba” trzyma się danych. Następny krok wypełni oś wynikami ${dni(DAYS)} i zestawi je z Twoim zakresem.`,
    formulas: () => [{ ...expectedFormula(), note: 'Średnio tyle sesji powinno trafiać do próby. Pytanie, jak daleko od tej liczby bywają pojedyncze dni.' }],
    apply: (s) => ({ ...s, phase: 'zakres' }),
  },
  {
    id: 'tysiac',
    title: `${fmtInt(DAYS)} dni`,
    what: (s) => {
      const [a, b] = minMax(s.days);
      return `Liczymy ${dni(DAYS)}. Każdy to nowe liczby wszystkich sesji i jedna nowa liczba sesji w próbie. Najmniej wyszło ${fmtInt(a)}, najwięcej ${fmtInt(b)}. Liczba sesji w próbie ma [[rozkład dwumianowy]] (binomial distribution): ${fmtPct(LEVEL)} dni leży ${rangeText(SESSION_BAND)} (rachunek dokładny), a w tej symulacji w pasie leży ${fmtInt(countIn(s.days, SESSION_BAND[0], SESSION_BAND[1]))} z ${dni(DAYS)}.`;
    },
    why: (s) =>
      `Liczebność próby procentowej jest losowa, tak jak wynik każdego losowania. Jej typowy rozrzut, czyli [[odchylenie standardowe]] (standard deviation) liczby sesji w próbie, wynosi ${fmtFixed(SD, 1)} i mówi, o ile typowo dzień odchyla się od ${fmtInt(E)}; z ${dni(DAYS)} symulacji wychodzi ${fmtFixed(simSd(s.days), 1)}. Tą miarą ocenimy wczorajsze ${fmtInt(YESTERDAY)}.`,
    formulas: (s) => [expectedFormula(), { ...sdFormula(), note: `${sdFormula().note} Rozrzut z ${dni(DAYS)} symulacji: ${fmtFixed(simSd(s.days), 1)}.` }],
    apply: (s) => ({ ...s, phase: 'tysiac' }),
    animate: { duration: 6, frame: manyFrame, lead: `Powtarzamy dzień ${fmtInt(DAYS)} razy i odkładamy liczbę sesji w próbie na osi.` },
  },
  {
    id: 'odpowiedz',
    title: `Czy ${fmtInt(YESTERDAY)} to alarm?`,
    what: (s) =>
      `Wczorajsze ${fmtInt(YESTERDAY)} stoi w pasie. Odległość od oczekiwanej mierzymy w rozrzutach: wychodzi ${fmtNum(DIST, 2)}. Wynik tak daleki od ${fmtInt(E)} albo dalszy, w którąkolwiek stronę, zdarza się w ${fmtPct(TAIL)} dni (rachunek dokładny); w symulacji ${wDays(farDays(s))}.`,
    why: () =>
      `Zdrowy sampler daje taki wynik mniej więcej raz na ${dni(Math.round(1 / TAIL))}, więc to nie powód do alarmu. Alarm ma sens dopiero przy wyniku daleko poza pasem — systematyczną kontrolę samplera pokazuje lekcja 5.23. Zostaje drugie pytanie: jak losować.`,
    formulas: (s) => {
      const k = farDays(s);
      return [
        {
          result: { label: 'odległość w rozrzutach', value: DIST, text: fmtNum(DIST, 2), tag: 'wczoraj' },
          expr: ['(', termE, '−', { label: 'wczoraj', value: YESTERDAY, text: fmtInt(YESTERDAY), tag: 'wczoraj' }, ')', '/', termSd],
        },
        {
          result: { label: 'udział dni co najmniej tak daleko', value: share3(k), text: fmtFixed(share3(k), 3) },
          expr: [{ label: `dni z wynikiem ${fmtInt(E - (E - YESTERDAY))} lub mniej albo ${fmtInt(E + (E - YESTERDAY))} lub więcej`, value: k, text: fmtInt(k), tag: 'dni' }, '/', { label: 'wszystkie dni', value: DAYS, text: fmtInt(DAYS) }],
          note: `Rachunek dokładny z rozkładu dwumianowego: ${fmtFixed(TAIL, 3)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
  {
    id: 'stala',
    title: 'Stała liczba zamiast procentu',
    what: () =>
      `Gdyby sampler miał dawać dokładnie ${sesji(E)}, wszystkie dni stałyby na jednej kresce. Ale żeby wybrać dokładnie ${fmtInt(E)} z ${fmtInt(N_SESSIONS)}, trzeba znać całą listę dnia: w nocy zapytaniem \`ORDER BY RAND() LIMIT ${E}\` albo w strumieniu przez zbiornik (reservoir sampling, lekcja 4.15). Klient w chwili startu sesji nie wie, ile sesji jeszcze będzie.`,
    why: () =>
      'Dlatego w kliencie zostaje próbkowanie procentowe: decyzja zapada od razu i nie czeka na koniec dnia. Wybór schematu zależy od tego, gdzie i kiedy zapada decyzja. Następny krok zmienia samo źródło liczby 0–1.',
    formulas: () => [
      {
        result: { label: 'szansa każdej sesji przy stałej liczbie', value: E / N_SESSIONS, text: fmtNum(E / N_SESSIONS, 3), tag: 'stala' },
        expr: [{ label: 'miejsca w próbie', value: E, text: fmtInt(E), tag: 'stala' }, '/', termN],
        note: 'Ta sama szansa co w próbkowaniu procentowym. Różni się tylko to, że liczba w próbie jest stała, a szansę zna się dopiero na końcu dnia.',
      },
    ],
    apply: (s) => ({ ...s, phase: 'stala' }),
  },
  {
    id: 'skrot',
    title: 'Decyzja przez skrót',
    what: (s) => {
      const k = HASH_SAMPLED.length;
      const c = clientSampled(s).length;
      const cmp = k === c ? `tyle samo co w kroku ${stepNo1()}, choć to inne sesje` : `o ${fmtInt(Math.abs(k - c))} ${k > c ? 'więcej' : 'mniej'} niż w kroku ${stepNo1()} i inne sesje`;
      return `Zamiast losować, liczymy liczbę 0–1 ze skrótu (hash, lekcja 4.12): skrót identyfikatora sesji i soli daje numer koszyka od 0 do ${fmtInt(BUCKETS - 1)}, a liczba = koszyk / ${fmtInt(BUCKETS)}. Poniżej ${fmtNum(RATE, 3)} — sesja w próbie. To [[próbkowanie przez skrót]] (hash-based sampling). Sól to dowolna stała (tu ${SALT}); inna sól daje inny zestaw. Próba obejmuje ${sesji(k)}: ${cmp}. Rozrzut z dnia na dzień jest ten sam, bo skrót zachowuje się jak losowanie.`;
    },
    why: () =>
      'Ta sama sesja na każdym serwerze i przy każdym ponownym przetworzeniu dostaje tę samą decyzję, bo liczy się ją tylko z identyfikatora i soli. To [[próbkowanie spójne]] (consistent sampling): tabele zdarzeń, klatek i pozycji z różnych systemów zawierają te same sesje, więc da się je złączyć. Zostaje pytanie, czyj identyfikator wkładamy do skrótu.',
    formulas: () => {
      const i = insetSessions(SESSION_HASH).find((j) => SESSION_HASH[j] < RATE) ?? HASH_SAMPLED[0];
      const bucket = Math.round(SESSION_HASH[i] * BUCKETS);
      return [
        {
          result: { label: `liczba 0–1 sesji ${fmtInt(i + 1)}`, value: bucket / BUCKETS, text: fmtFixed(bucket / BUCKETS, 4), tag: 'w-probie' },
          expr: [{ label: 'koszyk skrótu', value: bucket, text: fmtInt(bucket) }, '/', { label: 'liczba koszyków', value: BUCKETS, text: fmtInt(BUCKETS) }],
          note: `Poniżej ${fmtNum(RATE, 3)}, więc sesja jest w próbie — na każdym serwerze, dziś i przy każdym ponownym przeliczeniu.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'skrot' }),
  },
  {
    id: 'uzytkownik',
    title: 'Skrót z identyfikatora użytkownika',
    what: (s) =>
      `Teraz do skrótu wkładamy identyfikator użytkownika. Wszystkie sesje użytkownika dostają tę samą liczbę, więc kolumny wchodzą do próby w całości. Przy soli ${SALT} próba obejmuje ${fmtInt(USER_SAMPLE.users)} z ${uzytkDop(N_USERS)}, razem ${sesji(USER_SAMPLE.sessions)}. Pomarańczowy histogram to ${fmtInt(DAYS)} różnych soli (każda wybiera innych użytkowników), szary — dni z kluczem „sesja”. Oczekiwana liczba sesji to nadal ${fmtInt(E)}, ale ${fmtPct(LEVEL)} wyników leży ${rangeText(USER_BAND)} (rachunek dokładny; w symulacji ${rangeText(simBand(s.daysUser))}).`,
    why: () =>
      `Klucz skrótu wyznacza [[jednostka losowania|jednostkę losowania]] (sampling unit): to, co losujemy w całości. Zysk: tego samego użytkownika da się śledzić dzień po dniu. Koszt: jeden użytkownik z ${fmtCountCase(USER_GROUPS[USER_GROUPS.length - 1].sessions, 'sesją', 'sesjami')} przesuwa wynik o tyle sesji naraz, więc próba jest „grudkowata” (lekcja 5.8) i jej liczebność skacze ${krotnie(SD_USER / SD)} mocniej.`,
    formulas: (s) => {
      const inner = shown(RATE * (1 - RATE) * SUM_SQ, 2);
      return [
        {
          result: { label: 'rozrzut po użytkownikach', value: SD_USER, text: fmtFixed(SD_USER, 1), tag: 'dni-uzytkownik' },
          expr: ['pierwiastek z (', termP, '×', termQ, '×', { label: 'suma kwadratów liczby sesji użytkowników', value: SUM_SQ, text: fmtInt(SUM_SQ) }, ')'],
          note: `Suma kwadratów: ${USER_GROUPS.map((g) => `${fmtInt(g.users)} × ${fmtInt(g.sessions * g.sessions)}`).join(' + ')} = ${fmtInt(SUM_SQ)} (liczba użytkowników × kwadrat liczby ich sesji). Pod pierwiastkiem: ${fmtNum(RATE, 3)} × ${fmtNum(1 - RATE, 3)} × ${fmtInt(SUM_SQ)} = ${fmtNum(inner, 2)}. Z symulacji: ${fmtFixed(simSd(s.daysUser), 1)}.`,
        },
        {
          result: { label: 'ile razy większy rozrzut', value: shown(SD_USER / SD, 1), text: fmtFixed(SD_USER / SD, 1) },
          expr: [{ label: 'rozrzut po użytkownikach', value: SD_USER, text: fmtFixed(SD_USER, 1), tag: 'dni-uzytkownik' }, '/', termSd],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'uzytkownik' }),
  },
  {
    id: 'podsumowanie',
    title: 'Podsumowanie',
    what: () =>
      `Tabela zestawia cztery schematy. Wczorajsze ${fmtInt(YESTERDAY)} przy samplerze sesji to zwykły dzień: ${fmtNum(DIST, 2)} rozrzutu od ${fmtInt(E)}, w pasie ${rangeText(SESSION_BAND)}. Sampler nie jest zepsuty.`,
    why: () =>
      'Projektując sampler, odpowiadasz na cztery pytania z kolumn tabeli: czy liczba ma być stała, gdzie zapada decyzja, czy systemy mają się zgadzać i czy śledzisz użytkownika. Odpowiedzi wybierają schemat.',
    formulas: () => [
      {
        result: { label: 'odległość wczorajszego wyniku w rozrzutach', value: DIST, text: fmtNum(DIST, 2), tag: 'wczoraj' },
        expr: ['(', termE, '−', { label: 'wczoraj', value: YESTERDAY, text: fmtInt(YESTERDAY), tag: 'wczoraj' }, ')', '/', termSd],
        note: `Przy kluczu „użytkownik” ta sama odchyłka to (${fmtInt(E)} − ${fmtInt(YESTERDAY)}) / ${fmtFixed(SD_USER, 1)} = ${fmtNum(shown((E - YESTERDAY) / SD_USER, 2), 2)} rozrzutu.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 'podsumowanie' }),
  },
];

function stepNo1(): string {
  return fmtInt(STEP_ORDER.indexOf('rzut') + 1);
}
/** „w 191 dniach z 1 000”. */
function wDays(k: number): string {
  return `${k === 1 ? `w ${fmtInt(k)} dniu` : `w ${fmtInt(k)} dniach`} z ${fmtInt(DAYS)}`;
}

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 5.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/5.5.test.ts: „przebieg domyślny”). */
export const DEFAULT_SEED_5_5 = 2;

const lesson: Lesson<State> = {
  id: '5.5',
  title: `Miało być ${fmtInt(E)}, jest ${fmtInt(YESTERDAY)} — sampler zepsuty?`,
  part: 5,
  level: 'rdzeń',
  requires: ['5.3', '4.12'],
  defaultSeed: DEFAULT_SEED_5_5,
  question: () =>
    `Klient Stacji zapisuje pełną telemetrię dla **${fmtPct(RATE)} sesji**: przy starcie każda sesja „losuje”, czy wejść do próby. Wczoraj było **${sesji(N_SESSIONS)}**, a w tabeli pełnej telemetrii jest **${fmtInt(YESTERDAY)}**. Czy sampler jest zepsuty? I czy losować w kliencie, czy przez skrót identyfikatora?`,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
