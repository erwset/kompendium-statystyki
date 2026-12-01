/** Zadania 9.11: ile razy szerszy przedział, predykcja „300 sesji”, poziom gracza z dwiema sesjami, raport do poprawki. */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BUDGET, D_DEFF, D_HALF, D_ICC, D_MS, G0, M0, MU0, PLAYER_17, SIGMA2_0, TAU0, TAU2_0, SIGMA0,
  P17_DENOM, buildEqual, confidenceOf, designEffect, fitOf, levelOf, refFit, type Dataset, type Fit,
} from './model';
import { compareScene, rangeText, sessionsScene } from './scene';

const players = (g: number): string => fmtCount(g, 'gracz', 'graczy', 'graczy');
const sessions = (m: number): string => fmtCount(m, 'sesja', 'sesje', 'sesji');
const half = (v: number): string => `±${fmtFixed(v, D_HALF)}`;
const BASE = refFit(G0, M0);
const T_M = 300, MORE = refFit(G0, T_M);

// ───────────── zadanie 1: ile razy szerszy ─────────────

const Z1_G = 30, Z1_M = 20, Z1_ICC = 0.25;
const Z1_DEFF = designEffect(Z1_M, Z1_ICC), Z1_ANS = Math.sqrt(Z1_DEFF);
const WRONG_NO_ONE = Math.sqrt(Z1_M * Z1_ICC), WRONG_M = Math.sqrt(Z1_M);
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.11-z1', title: 'Ile razy szerszy przedział grupowy', unit: 'razy',
  prompt: `Test: ${players(Z1_G)} po ${sessions(Z1_M)}, korelacja wewnątrzgrupowa czasu klatki wynosi ${fmtFixed(Z1_ICC, 2)}. Ile razy przedział grupowy dla średniej jest szerszy od naiwnego? Różnicę między mnożnikiem t a 1,96 pomiń.`,
  answer: Z1_ANS, tolerance: 0.02, answerText: `${fmtFixed(Z1_ANS, 2)} raza`,
  mistakes: [
    { value: WRONG_NO_ONE, tolerance: 0.02, message: 'Efekt schematu to 1 + (sesji na gracza − 1) × korelacja. Tu pominięto jedynkę i odjęcie jednej sesji.' },
    { value: WRONG_M, tolerance: 0.02, message: 'Użyto samej liczby sesji gracza. Efekt schematu zależy też od korelacji wewnątrzgrupowej: przy korelacji równej zero sesje byłyby niezależne i przedziały równe.' },
    { value: Z1_DEFF, tolerance: 0.05, message: 'To stosunek wariancji (efekt schematu). Szerokość przedziału rośnie z pierwiastkiem z wariancji, więc potrzebny jest jeszcze jeden krok.' },
  ],
  hints: [
    'Szerokość przedziału grupowego do naiwnego zależy od efektu schematu z lekcji 5.8, czyli od liczby sesji gracza i korelacji wewnątrzgrupowej.',
    `efekt schematu = 1 + (sesji na gracza − 1) × korelacja = 1 + (${fmtInt(Z1_M)} − 1) × ${fmtFixed(Z1_ICC, 2)}. Przedział rośnie z pierwiastkiem z tej liczby, nie z nią samą.`,
    `efekt schematu = 1 + ${fmtInt(Z1_M - 1)} × ${fmtFixed(Z1_ICC, 2)} = ${fmtFixed(Z1_DEFF, 2)}; szerokość × pierwiastek z ${fmtFixed(Z1_DEFF, 2)} = ${fmtFixed(Z1_ANS, 2)}`,
  ],
  solution: [
    `efekt schematu = 1 + (sesji na gracza − 1) × korelacja wewnątrzgrupowa = 1 + (${fmtInt(Z1_M)} − 1) × ${fmtFixed(Z1_ICC, 2)} = ${fmtFixed(Z1_DEFF, 2)}`,
    `przedział grupowy jest szerszy tyle razy, ile wynosi pierwiastek z efektu schematu: pierwiastek z ${fmtFixed(Z1_DEFF, 2)} = ${fmtFixed(Z1_ANS, 2)}`,
  ],
  explanation: `Przedział grupowy jest szerszy od naiwnego o pierwiastek z efektu schematu, bo błąd średniej rośnie z pierwiastkiem z wariancji. Przy ${fmtFixed(Z1_ICC, 2)} korelacji i ${sessions(Z1_M)} na gracza wychodzi ${krotnie(Z1_ANS, 2)}. Liczba graczy (${fmtInt(Z1_G)}) nie wchodzi do tego stosunku, bo oba błędy dzielą się przez nią tak samo.`,
  samples: { correct: fmtFixed(Z1_ANS, 2), wrong: fmtFixed(Z1_DEFF, 2) },
};

// ───────────── zadanie 2: predykcja „300 sesji” ─────────────

export const Z2_ID = '9.11-z2';
interface Z2State { few: Dataset; fitFew: Fit; fitMany: Fit }
const z2Init = (env: Env): Z2State => {
  const few = buildEqual(env, G0, M0, MU0, TAU0, SIGMA0);
  return { few, fitFew: fitOf(few), fitMany: fitOf(buildEqual(env, G0, T_M, MU0, TAU0, SIGMA0)) };
};
const narrowing = (f: Fit, g: Fit): number => (1 - g.groupedHalf / f.groupedHalf) * 100;
const NAIVE_NARROWING = (1 - 1 / Math.sqrt(T_M / M0)) * 100;
const Z2_TRUTH = narrowing(BASE, MORE);
const z2: PredictTask = {
  kind: 'predykcja', id: Z2_ID, title: `Przedział po ${fmtInt(T_M)} sesjach na gracza`,
  prompt: `Widok „gracze”: ${players(G0)} po ${sessions(M0)}, przedział grupowy ${half(BASE.groupedHalf)} ms. **O ile procent zwęzi się przedział grupowy, gdy każdy gracz rozegra ${fmtInt(T_M)} sesji zamiast ${fmtInt(M0)}?** Wpisz liczbę od 0 do 100.`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtNum(v, 0)}%` },
  hints: [
    'Dodatkowe sesje tych samych graczy nie zmieniają tego, którzy gracze trafili do testu.',
    'Przedział grupowy składa się z dwóch części: rozrzutu poziomów graczy (między) i szumu sesji podzielonego przez liczbę sesji gracza. Która z nich się kurczy?',
    `błąd grupowy = pierwiastek z ((między + wewnątrz / sesji na gracza) / liczba graczy): przy ${fmtInt(M0)} sesjach pierwiastek z ((${fmtFixed(BASE.between, 2)} + ${fmtFixed(BASE.within, 2)} / ${fmtInt(M0)}) / ${fmtInt(G0)}) = ${fmtFixed(BASE.groupedSe, 4)}, przy ${fmtInt(T_M)} sesjach pierwiastek z ((${fmtFixed(BASE.between, 2)} + ${fmtFixed(BASE.within, 2)} / ${fmtInt(T_M)}) / ${fmtInt(G0)}) = ${fmtFixed(MORE.groupedSe, 4)}`,
  ],
  explanation: `Przedział grupowy zwęża się tylko o szum sesji (wewnątrz / sesji na gracza); rozrzut poziomów graczy (między) dzieli się wciąż przez ${fmtInt(G0)} graczy.`,
  demo: {
    params: [],
    init: z2Init,
    view: (d: Z2State, env) => (env.answers[Z2_ID] === undefined
      ? sessionsScene(d.few, d.fitFew, { blend: 1, grow: 1, over: 1, dash: 1, labels: false, brackets: [], caption: `Kolumny to gracze, od najniższej średniej do najwyższej. Każdy ma ${sessions(M0)}.` })
      : compareScene(d.fitFew, d.fitMany, `${players(G0)} × ${sessions(M0)}`, `${players(G0)} × ${sessions(T_M)}`, 'Cienka klamra: przedział naiwny. Gruba pomarańczowa: przedział grupowy.')),
  },
  reveal: (answer, state) => {
    const d = state as Z2State, g = Number(answer), truth = narrowing(d.fitFew, d.fitMany), err = Math.abs(g - truth);
    const verdict = err <= 3 ? 'trafione' : err <= 10 ? 'blisko' : 'daleko';
    const anchor = `Przedział grupowy: ${half(d.fitFew.groupedHalf)} → ${half(d.fitMany.groupedHalf)} ms; naiwny: ${half(d.fitFew.naiveHalf)} → ${half(d.fitMany.naiveHalf)} ms.`;
    const comment = g >= 50
      ? `Kusi, bo o tyle (ok. ${fmtPct(NAIVE_NARROWING / 100, 0)}) zmalałby przedział naiwny. Przedział grupowy ogranicza liczba graczy: rozrzut ich poziomów (między = ${fmtFixed(d.fitFew.between, 2)}) dzieli się tylko przez ${fmtInt(G0)}. ${anchor}`
      : verdict === 'trafione' ? `Tak: więcej sesji kurczy tylko szum wewnątrz gracza. ${anchor}`
        : verdict === 'blisko' ? `Kierunek dobry: zwężenie jest małe, bo rozrzut poziomów graczy dzieli się tylko przez liczbę graczy. ${anchor}`
          : `Za dużo. Przedział grupowy zwęża się dużo mniej, bo dodatkowe sesje kurczą tylko szum wewnątrz gracza, a rozrzut poziomów graczy dzieli się wciąż przez ${fmtInt(G0)}. ${anchor}`;
    return { truthText: `${fmtFixed(truth, 1)}%`, verdict, comment };
  },
  samples: { correct: Math.round(Z2_TRUTH), wrong: Math.round(NAIVE_NARROWING) },
};

// ───────────── zadanie 3: poziom gracza z dwiema sesjami ─────────────

const Z3_M = PLAYER_17.sessions, Z3_MEAN = PLAYER_17.mean;
const Z3_CONF = confidenceOf(TAU2_0, SIGMA2_0, Z3_M), Z3_ANS = levelOf(MU0, Z3_CONF, Z3_MEAN);
const Z3_WRONG_FULL = levelOf(MU0, confidenceOf(TAU2_0, SIGMA2_0, M0), Z3_MEAN);
/** Pomyłka: odchylenie szumu (ms) w miejscu wariancji (ms²). */
export const Z3_WRONG_SD = levelOf(MU0, confidenceOf(TAU2_0, SIGMA0, Z3_M), Z3_MEAN);
const withSessions = (m: number): string => `${fmtInt(m)} ${m === 1 ? 'sesją' : 'sesjami'}`;
const z3: NumericTask = {
  kind: 'liczbowe', id: '9.11-z3', title: 'Poziom gracza z dwiema sesjami', unit: 'ms',
  prompt: `Rozrzut między graczami (wariancja poziomów graczy) wynosi ${fmtFixed(TAU2_0, 2)} ms², rozrzut wewnątrz gracza (wariancja szumu sesji) ${fmtFixed(SIGMA2_0, 2)} ms², średnia ogólna ${fmtFixed(MU0, 1)} ms. Gracz ma ${sessions(Z3_M)} ze średnią ${fmtFixed(Z3_MEAN, 1)} ms. Jaki poziom przypisze mu model wielopoziomowy?`,
  answer: Z3_ANS, tolerance: 0.05, answerText: `${fmtFixed(Z3_ANS, 2)} ms`,
  mistakes: [
    { value: Z3_MEAN, message: 'To własna średnia gracza, bez ściągania. Przy dwóch sesjach duża jej część to szum, więc model nie ufa jej w pełni.' },
    { value: MU0, message: 'To sama średnia ogólna. Model jednak trochę ufa graczowi: jego sesje coś o nim mówią.' },
    { value: Z3_WRONG_FULL, message: `Użyto ufności dla ${sessions(M0)}. Ufność zależy od liczby sesji danego gracza, tu jest ich mniej.` },
    { value: Z3_WRONG_SD, message: `Wzięto odchylenie szumu (${fmtNum(SIGMA0)} ms) zamiast wariancji (${fmtNum(SIGMA2_0)} ms²). Ufność liczy się z wariancji.` },
  ],
  hints: [
    'Model nie ufa w pełni średniej gracza z tak małej liczby sesji, więc wynik leży między średnią ogólną a średnią gracza.',
    'ufność = między / (między + wewnątrz / liczba sesji gracza); poziom z modelu = średnia ogólna + ufność × (średnia gracza − średnia ogólna).',
    `ufność = ${fmtFixed(TAU2_0, 2)} / (${fmtFixed(TAU2_0, 2)} + ${fmtFixed(SIGMA2_0, 2)} / ${fmtInt(Z3_M)}) = 1/${fmtInt(P17_DENOM)}; poziom = ${fmtFixed(MU0, 1)} + 1/${fmtInt(P17_DENOM)} × (${fmtFixed(Z3_MEAN, 1)} − ${fmtFixed(MU0, 1)}) = ${fmtFixed(Z3_ANS, 2)} ms`,
  ],
  solution: [
    `ufność = między / (między + wewnątrz / liczba sesji gracza) = ${fmtFixed(TAU2_0, 2)} / (${fmtFixed(TAU2_0, 2)} + ${fmtFixed(SIGMA2_0, 2)} / ${fmtInt(Z3_M)}) = ${fmtFixed(TAU2_0, 2)} / ${fmtFixed(TAU2_0 + SIGMA2_0 / Z3_M, 2)}, czyli 1/${fmtInt(P17_DENOM)}`,
    `poziom = średnia ogólna + ufność × (średnia gracza − średnia ogólna) = ${fmtFixed(MU0, 1)} + 1/${fmtInt(P17_DENOM)} × (${fmtFixed(Z3_MEAN, 1)} − ${fmtFixed(MU0, 1)}) = ${fmtFixed(MU0, 1)} + ${fmtFixed((Z3_MEAN - MU0) / P17_DENOM, 2)} = ${fmtFixed(Z3_ANS, 2)} ms`,
  ],
  explanation: `Model ufa średniej gracza w jednej trzeciej, bo przy ${fmtCountCase(Z3_M, 'sesji', 'sesjach')} szum sesji (${fmtFixed(SIGMA2_0, 2)} / ${fmtInt(Z3_M)} = ${fmtFixed(SIGMA2_0 / Z3_M, 2)}) jest ${krotnie(SIGMA2_0 / Z3_M / TAU2_0, 1)} większy niż rozrzut poziomów graczy (${fmtFixed(TAU2_0, 2)}). Gracz z ${withSessions(M0)} dostałby ufność ${fmtFixed(confidenceOf(TAU2_0, SIGMA2_0, M0), 2)}.`,
  samples: { correct: fmtFixed(Z3_ANS, 2), wrong: fmtFixed(Z3_MEAN, 1) },
};

// ───────────── zadanie 4: znajdź błąd ─────────────

const SHRINK_MORE = narrowing(BASE, MORE);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.11-z4', title: 'Raport testu buildu 1.6',
  prompt: 'Zaznacz fragmenty raportu z błędem w rozumowaniu.',
  context: `Raport testu buildu 1.6: ${players(G0)}, ${fmtInt(G0 * M0)} sesji.`,
  segments: [
    { id: 's1', text: `Średni czas klatki ${fmtFixed(BASE.mean, D_MS)} ms, przedział ${rangeText(BASE.naiveLo, BASE.naiveHi)} z ${fmtInt(BASE.n)} sesji — budżet ${fmtInt(BUDGET)} ms dotrzymany.`, isError: true,
      why: `To przedział naiwny: sesje jednego gracza nie są niezależne. Przedział grupowy to ${rangeText(BASE.groupedLo, BASE.groupedHi)} i budżet leży wewnątrz niego.` },
    { id: 's2', text: `Korelacja wewnątrzgrupowa ${fmtFixed(BASE.icc, D_ICC)} i ${fmtInt(M0)} sesji na gracza dają efekt schematu ${fmtFixed(BASE.deff, D_DEFF)}.`, isError: false,
      why: `Dobrze: 1 + (${fmtInt(M0)} − 1) × ${fmtFixed(BASE.icc, D_ICC)} = ${fmtFixed(BASE.deff, D_DEFF)}.` },
    { id: 's3', text: `Następny test: ci sami gracze, ale ${fmtInt(T_M / M0)} razy więcej sesji — przedział zmaleje ponad trzy razy.`, isError: true,
      why: `To prawda tylko dla przedziału naiwnego. Przedział grupowy zmaleje o ok. ${fmtPct(SHRINK_MORE / 100, 0)} (${half(BASE.groupedHalf)} → ${half(MORE.groupedHalf)} ms), bo rozrzut poziomów graczy dzieli się wciąż przez ${fmtInt(G0)} graczy.` },
    { id: 's4', text: 'Wpływ sprzętu podajemy z błędem standardowym grupowym, bo sprzęt zmienia się tylko między graczami.', isError: false,
      why: 'Dobrze: wszystkie sesje gracza mają ten sam sprzęt, więc o współczynniku decyduje liczba graczy, a nie sesji.' },
    { id: 's5', text: `Gracz z ${withSessions(PLAYER_17.sessions)} i średnią ${fmtFixed(PLAYER_17.mean, 1)} ms trafia na listę najgorszych konfiguracji.`, isError: true,
      why: `Dwie sesje to za mało: skrajna średnia z małej liczby pomiarów to w dużej części szum. Model przypisuje temu graczowi ok. ${fmtFixed(Z3_ANS, 1)} ms.` },
  ],
  correctReasoning: `Przedział z ${fmtInt(BASE.n)} sesji jest naiwny; uczciwy przedział grupowy ${rangeText(BASE.groupedLo, BASE.groupedHi)} nie rozstrzyga budżetu. Więcej sesji tych samych graczy zwęża go tylko o ok. ${fmtPct(SHRINK_MORE / 100, 0)}, a skrajna średnia gracza z dwóch sesji nie dowodzi, że jego sprzęt jest najgorszy.`,
  hints: [
    'Co w danych jest jednostką niezależną: sesja czy gracz?',
    'Co zmniejsza się po dodaniu sesji tych samych graczy, a co zostaje bez zmiany?',
    'Błędy: przedział naiwny (s1), oczekiwanie, że dziesięć razy więcej sesji zwęzi przedział grupowy ponad trzy razy (s3), i ranking według średniej z dwóch sesji (s5). Efekt schematu i błąd grupowy dla sprzętu są opisane dobrze.',
  ],
  explanation: 'Trzy błędy: przedział naiwny, nadzieja na więcej sesji zamiast więcej graczy i zaufanie do skrajnej średniej z dwóch sesji. Poprawnie: przedział grupowy, więcej graczy i poziomy z modelu.',
  samples: { correct: ['s1', 's3', 's5'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
