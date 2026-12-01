/**
 * Lekcja 3.13 — zadania: 1. udział czołówki ze wzoru, 2. wykładnik z danych, 3. dopasuj prostą (manipulacja), 4. dobierz rozkład do opisu.
 * Liczby i klucze policzone w Pythonie (scipy / numpy), patrz tests/lessons/3.13.test.ts.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { CameraSpec, Env, Demo, LabelItem, ManipulationTask, MethodTask, NumericTask, SceneSpec, Task } from '../../engine/types';
import {
  ALPHA, DEFAULT_SEED_X, MIN, REF_ALPHA, PILOT_N, STREAM_Z3, Z1, Z2_LOGS, Z3, activities, sortedDesc, survivalPoints, tailIndex, thinRanks, topShareTheory, uniforms,
} from './model';
import { type Box, labelsActor, label, logLogActors, title, toSeries } from './scene';

const pct1 = (v: number): string => `${fmtNum(v * 100, 1)}%`;

// ───────────────────────────── 1. udział czołówki ─────────────────────────────

const Z1_SHARE = topShareTheory(Z1.fraction, Z1.alpha); // 0,464
const Z1_EXP = 1 - 1 / Z1.alpha;
const z1: NumericTask = {
  kind: 'liczbowe',
  id: '3.13-z1',
  title: 'Udział najpopularniejszych map',
  unit: '%',
  prompt: `Pobrania map w Warsztacie mają rozkład Pareto z wykładnikiem ${fmtNum(Z1.alpha, 1)}. **Jaką część wszystkich pobrań robi ${fmtNum(Z1.fraction * 100)}% najpopularniejszych map?** Podaj odpowiedź w procentach.`,
  answer: Z1_SHARE * 100,
  tolerance: 0.5,
  answerText: pct1(Z1_SHARE),
  mistakes: [
    { value: Z1.fraction * 100, message: 'To udział, gdy każda mapa jest pobierana tak samo często. Tu popularne mapy są pobierane o wiele częściej.' },
    { value: Math.pow(Z1.fraction, 1 / Z1.alpha) * 100, message: 'Wykładnik potęgi to „1 − 1 / wykładnik”, a nie samo „1 / wykładnik”.' },
    { value: Math.pow(Z1.fraction, Z1.alpha) * 100, message: 'To szansa, że mapa jest powyżej progu (ułamek do potęgi wykładnik), a pytanie dotyczy udziału czołówki w pobraniach.' },
  ],
  hints: [
    'Przypomnij sobie wzór na udział najaktywniejszego ułamka w całym ruchu. Zależy od ułamka i od wykładnika ogona.',
    `Wykładnik potęgi to 1 − 1 / wykładnik = 1 − 1 / ${fmtNum(Z1.alpha, 1)} = ${fmtFixed(Z1_EXP, 3)}, czyli jedna trzecia.`,
    `udział = ułamek do potęgi (1 − 1 / wykładnik) = ${fmtNum(Z1.fraction, 1)} do potęgi ${fmtFixed(Z1_EXP, 3)} = pierwiastek trzeciego stopnia z ${fmtNum(Z1.fraction, 1)} = ${fmtFixed(Z1_SHARE, 3)}, czyli ${pct1(Z1_SHARE)}.`,
  ],
  solution: [
    `udział najaktywniejszego ułamka = ułamek do potęgi (1 − 1 / wykładnik)`,
    `wykładnik potęgi = 1 − 1 / ${fmtNum(Z1.alpha, 1)} = ${fmtFixed(Z1_EXP, 3)}`,
    `udział = ${fmtNum(Z1.fraction, 1)} do potęgi ${fmtFixed(Z1_EXP, 3)} = ${fmtFixed(Z1_SHARE, 3)}, czyli ${pct1(Z1_SHARE)}`,
  ],
  explanation: `Dziesiąta część map daje prawie połowę pobrań. Przy wykładniku ${fmtNum(Z1.alpha, 1)} koncentracja jest słabsza niż przy ${fmtNum(ALPHA, 2)} z lekcji: im większy wykładnik, tym lżejszy ogon i tym mniej ruchu w czołówce.`,
  samples: { correct: fmtFixed(Z1_SHARE * 100, 1).replace('.', ','), wrong: fmtNum(Math.pow(Z1.fraction, 1 / Z1.alpha) * 100, 1) },
};

// ───────────────────────────── 2. wykładnik z danych ─────────────────────────────

const Z2_SUM = Z2_LOGS.reduce((a, v) => a + v, 0);
const Z2_ALPHA = Z2_LOGS.length / Z2_SUM;
const z2: NumericTask = {
  kind: 'liczbowe',
  id: '3.13-z2',
  title: 'Wykładnik z pięciu użytkowników',
  prompt: `Pięciu użytkowników ma aktywność powyżej minimum ${fmtInt(MIN)} interakcji w tygodniu. Dla każdego policzono ln(aktywność / ${fmtInt(MIN)}): ${Z2_LOGS.map((v) => fmtNum(v, 1)).join('; ')}. **Oszacuj wykładnik ogona.**`,
  answer: Z2_ALPHA,
  tolerance: 0.02,
  answerText: fmtFixed(Z2_ALPHA, 2),
  mistakes: [
    { value: Z2_SUM / Z2_LOGS.length, message: 'Dzielenie jest odwrócone: wyszła średnia logarytmów, a wykładnik to jej odwrotność.' },
    { value: Z2_SUM, message: 'To sama suma logarytmów. Brakuje podzielenia liczby użytkowników przez tę sumę.' },
  ],
  hints: [
    'Użyj wzoru na wykładnik z danych z ostatniego kroku lekcji. Potrzebujesz liczby użytkowników i sumy podanych logarytmów.',
    `Suma logarytmów: ${Z2_LOGS.map((v) => fmtNum(v, 1)).join(' + ')} = ${fmtNum(Z2_SUM, 1)}. Liczba użytkowników to ${fmtInt(Z2_LOGS.length)}.`,
    `wykładnik z danych = liczba użytkowników / suma ln(aktywność / minimum) = ${fmtInt(Z2_LOGS.length)} / ${fmtNum(Z2_SUM, 1)} = ${fmtFixed(Z2_ALPHA, 2)}`,
  ],
  solution: [
    `wykładnik z danych = liczba użytkowników / suma ln(aktywność / minimum)`,
    `suma = ${Z2_LOGS.map((v) => fmtNum(v, 1)).join(' + ')} = ${fmtNum(Z2_SUM, 1)}`,
    `wykładnik = ${fmtInt(Z2_LOGS.length)} / ${fmtNum(Z2_SUM, 1)} = ${fmtFixed(Z2_ALPHA, 2)}`,
  ],
  explanation: `Średnia z tych logarytmów to 1 / wykładnik, więc wykładnik to jej odwrotność. Przy ${fmtInt(Z2_LOGS.length)} użytkownikach to oszacowanie jest bardzo niepewne: przy ${fmtInt(PILOT_N)} użytkownikach potrafi wyjść od ok. ${fmtNum(REF_ALPHA[PILOT_N][0], 2)} do ${fmtNum(REF_ALPHA[PILOT_N][1], 2)}.`,
  samples: { correct: fmtFixed(Z2_ALPHA, 2).replace('.', ','), wrong: fmtFixed(Z2_SUM / Z2_LOGS.length, 1).replace('.', ',') },
};

// ───────────────────────────── 3. dopasuj prostą ─────────────────────────────

interface Z3State {
  alpha: number;
  desc: Float64Array;
}
const CAM_Z: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 20 };
const BOX_Z: Box = { x0: -7.4, x1: 9, y0: -5, y1: 5.2 };
const z3Data = (env: Env): Float64Array => sortedDesc(activities(uniforms(env.rng(STREAM_Z3), Z3.n), Z3.n, Z3.alpha, MIN));
const clampAlpha = (v: unknown): number => {
  const x = typeof v === 'number' && Number.isFinite(v) ? v : Z3.start;
  return Math.round(Math.min(Z3.max, Math.max(Z3.min, x)) * 100) / 100;
};

function z3View(s: Z3State): SceneSpec {
  const ll = logLogActors({ box: BOX_Z, xMax: 20_000, min: MIN, series: [toSeries('pkt', survivalPoints(s.desc, thinRanks(s.desc.length)), s.desc.length, 0.01, 'blue')], alpha: s.alpha, yTitle: 'odsetek powyżej x' });
  const labels: LabelItem[] = [
    title('z3-t', -9.8, 6.9, `Nowa strefa: aktywność ${fmtInt(s.desc.length)} użytkowników`),
    label('z3-l0', [BOX_Z.x1, BOX_Z.y1 - 0.3, 0], `prosta: wykładnik ${fmtFixed(s.alpha, 2)}`, { style: 'muted', anchor: 'right', color: 'ink' }),
    label('z3-l1', [BOX_Z.x1, BOX_Z.y1 - 0.9, 0], 'niebieskie: użytkownicy', { style: 'muted', anchor: 'right', color: 'blue' }),
  ];
  return { camera: CAM_Z, actors: [...ll, labelsActor(labels)], caption: 'Prosta ma iść po punktach: nachylenie prostej to minus wykładnik.' };
}

const z3Demo: Demo<Z3State> = {
  params: [{ id: 'alfa', label: 'Wykładnik ogona', kind: 'slider', default: Z3.start, min: Z3.min, max: Z3.max, step: Z3.step, format: (v) => fmtFixed(v, 2) }],
  init: (env) => ({ alpha: clampAlpha(env.params.alfa), desc: z3Data(env) }),
  view: z3View,
};

export function z3Check(s: Z3State): { ok: boolean; status: string } {
  const hat = tailIndex(s.desc, MIN);
  if (Math.abs(s.alpha - hat) <= Z3.tol) return { ok: true, status: `Pasuje: prosta z wykładnikiem ${fmtFixed(s.alpha, 2)} idzie po punktach.` };
  if (s.alpha > hat) return { ok: false, status: 'Prosta jest zbyt stroma: punkty opadają wolniej niż ona.' };
  return { ok: false, status: 'Prosta jest zbyt płaska: punkty opadają szybciej niż ona.' };
}

/** Ustawienie suwaka najbliższe wykładnikowi z danych (do próbek). */
const Z3_FIT = clampAlpha(tailIndex(z3Data(makeEnv(DEFAULT_SEED_X, {})), MIN));
const z3: ManipulationTask = {
  kind: 'manipulacja',
  id: '3.13-z3',
  title: 'Dopasuj prostą do nowej strefy',
  prompt: `Wykres log–log pokazuje aktywność ${fmtInt(Z3.n)} użytkowników nowej strefy (minimum ${fmtInt(MIN)} interakcji w tygodniu). Wykładnika z danych nie podajemy.\n\n**Ustaw wykładnik ogona tak, by prosta pasowała do punktów**: najwyżej ${fmtNum(Z3.tol, 2)} od wykładnika policzonego z danych.`,
  demo: z3Demo,
  hints: [
    'Nachylenie prostej na wykresie log–log to minus wykładnik. Im stromsza prosta, tym większy wykładnik.',
    'Odczytaj, ile razy odsetek spada na jedną dekadę osi x (np. od 100 do 1 000): spadek na dekadę = 10 do potęgi wykładnik.',
    `Spadek na dekadę: wykładnik 1,2 daje ${krotnie(Math.pow(10, 1.2), 1)}, wykładnik 1,4 daje ${krotnie(Math.pow(10, 1.4), 1)}, wykładnik 2 daje ${krotnie(100, 0)}. Wybierz ten, przy którym prosta pokrywa punkty, i dopracuj według statusu.`,
  ],
  explanation: 'Wykładnik z danych liczysz wzorem: liczba użytkowników / suma ln(aktywność / minimum). Dane powstały ze świata o pewnym prawdziwym wykładniku, ale dopasowujemy prostą do tych punktów, a ich wykładnik różni się od prawdziwego o kilka setnych.',
  check: (state) => z3Check(state as Z3State),
  samples: { correct: { alfa: Z3_FIT }, wrong: { alfa: Z3.start } },
};

// ───────────────────────────── 4. dobierz rozkład ─────────────────────────────

const z4: MethodTask = {
  kind: 'dobierz-metode',
  id: '3.13-z4',
  title: 'Który rozkład stoi za tą wielkością',
  prompt: '**Do każdej wielkości z telemetrii dobierz rozkład**, patrząc na mechanizm, który ją wytwarza.',
  options: [
    { id: 'pareto', label: 'Pareto' },
    { id: 'lognorm', label: 'logarytmiczno-normalny' },
    { id: 'wyk', label: 'wykładniczy' },
    { id: 'norm', label: 'normalny' },
  ],
  scenarios: [
    { id: 'aktywnosc', text: 'Liczba interakcji na użytkownika w tygodniu, gdy aktywność rośnie ze stażem.', correct: 'pareto', why: 'Wzrost mnożony przez czas trwania bez pamięci (maszyna z kroków 1–3) daje prawo potęgowe: prosta na wykresie log–log.' },
    { id: 'zapis', text: 'Rozmiar zapisu stanu gry: iloczyn wielu czynników; na wykresie log–log ogon się wygina.', correct: 'lognorm', why: 'Iloczyn wielu niezależnych czynników to rozkład logarytmiczno-normalny. Wygięcie na wykresie log–log odróżnia go od Pareto (pułapka 1).' },
    { id: 'serwer', text: 'Czas między błędami stabilnego serwera.', correct: 'wyk', why: 'Stałe tempo, zdarzenia niezależne, brak pamięci: czas do zdarzenia ma rozkład wykładniczy (lekcja 3.10), bez ciężkiego ogona.' },
    { id: 'czujnik', text: 'Błąd pomiaru pozycji czujnika.', correct: 'norm', why: 'Błąd to suma wielu drobnych, niezależnych wpływów, a taka suma układa się w dzwon: rozkład normalny.' },
    { id: 'mapy', text: 'Pobrania map w Warsztacie, gdy popularne mapy są częściej polecane.', correct: 'pareto', why: 'Popularność rośnie z popularnością, więc nieliczne mapy zbierają większość pobrań: prawo potęgowe.' },
  ],
  hints: [
    'Zapytaj, co wytwarza wartość: mnożenie przez czas trwania, iloczyn wielu czynników, stałe tempo czy suma drobnych wpływów.',
    'Mnożenie wzrostu przez czas bez pamięci i popularność rosnąca z popularnością dają Pareto; iloczyn wielu czynników — logarytmiczno-normalny; stałe tempo — wykładniczy; suma drobnych wpływów — normalny.',
    'Aktywność ze stażem i pobrania polecanych map: Pareto. Rozmiar zapisu: logarytmiczno-normalny. Czas między błędami: wykładniczy. Błąd czujnika: normalny.',
  ],
  explanation: 'Każdy z czterech rozkładów ma swój mechanizm: mnożenie przez czas trwania bez pamięci (Pareto), iloczyn wielu czynników (logarytmiczno-normalny), stałe tempo (wykładniczy), suma drobnych wpływów (normalny). Sam kształt wykresu nie wystarcza, bo na wykresie log–log Pareto i logarytmiczno-normalny wyglądają podobnie.',
  samples: {
    correct: { aktywnosc: 'pareto', zapis: 'lognorm', serwer: 'wyk', czujnik: 'norm', mapy: 'pareto' },
    wrong: { aktywnosc: 'lognorm', zapis: 'pareto', serwer: 'wyk', czujnik: 'norm', mapy: 'pareto' },
  },
};

export const tasks: Task[] = [z1, z2, z3, z4];
