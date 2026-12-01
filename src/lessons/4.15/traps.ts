/**
 * Lekcja 4.15 — pułapki: „pierwsze 10 też jest losowe", „każde z szansą 1%", „nowe z szansą 1/2".
 * Godzina z wdrożeniem (pułapka 1) to scenariusz generowany w lekcji, nie dane świata.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Color, Demo, Trap } from '../../engine/types';
import { reservoirSample } from '../../stats/generators';
import {
  DEPLOY_MIN, EARLY, HALF, LATE, HOUR_MIN, K, LATE_BURST, N_HOUR, N_HOUR2, STREAM_TRAP1, STREAM_TRAP2, STREAM_TRAP3, TRAP_HOURS, type Sim,
  binHi, binLo, binMean, deployHour, endChance, runHour, simulateCached,
} from './model';
import { barsScene } from './scene';

// ───────── 1. pierwsze 10 ─────────

const BIN_MIN = 5, NB1 = HOUR_MIN / BIN_MIN;
export interface DeployState { times: number[]; kept: number[]; method: 'pierwsze' | 'zbiornik' }
export const afterDeploy = (s: DeployState): number => s.kept.filter((i) => s.times[i] >= DEPLOY_MIN).length;
const deployDemo: Demo<DeployState> = {
  params: [{ id: 'metoda', label: 'metoda', kind: 'choice', default: 'pierwsze', options: [{ value: 'pierwsze', label: `pierwsze ${K}` }, { value: 'zbiornik', label: 'zbiornik' }] }],
  init: (env) => {
    const times = deployHour(env.rng(STREAM_TRAP1)), method = env.params.metoda === 'zbiornik' ? 'zbiornik' : 'pierwsze';
    const kept = method === 'pierwsze' ? Array.from({ length: K }, (_, i) => i) : reservoirSample(times.map((_, i) => i), K, env.rng(STREAM_TRAP1 + 100)).sample;
    return { times, kept, method };
  },
  view: (s) => {
    const counts = Array.from({ length: NB1 }, (_, b) => s.times.filter((t) => t >= b * BIN_MIN && t < (b + 1) * BIN_MIN).length);
    return barsScene({
      values: counts, colors: counts.map((_, b) => (b * BIN_MIN >= DEPLOY_MIN ? 'orange' : 'blue')),
      labels: counts.map((_, b) => `${b * BIN_MIN}`), infos: counts.map((c, b) => `minuty ${b * BIN_MIN}–${(b + 1) * BIN_MIN}: ${fmtInt(c)} zgłoszeń`),
      yMax: Math.max(...counts) * 1.2, yTitle: 'zgłoszeń w 5 minut', xTitle: 'minuta godziny',
      heading: `${s.method === 'pierwsze' ? `pierwsze ${K}` : 'zbiornik'}: po wdrożeniu ${fmtInt(afterDeploy(s))} z ${fmtInt(K)} zachowanych`,
      marks: [...s.kept].sort((a, b) => s.times[a] - s.times[b]).map((i) => ({ at: s.times[i] / BIN_MIN, color: 'accent' as Color, info: `zachowane zgłoszenie ${i + 1}: minuta ${fmtFixed(s.times[i], 1)}` })),
    }, `Słupki: zgłoszenia w kolejnych 5 minutach (pomarańczowe — po wdrożeniu w minucie ${DEPLOY_MIN}). Kropki nad wykresem: kiedy przyszły zachowane zgłoszenia.`);
  },
  readouts: (s) => [
    { label: 'zachowane po wdrożeniu', text: `${fmtInt(afterDeploy(s))} z ${fmtInt(K)}`, strong: true },
    { label: 'zbiornik średnio', text: `${fmtInt(K)} × ${fmtInt(LATE_BURST)} / ${fmtInt(EARLY + LATE_BURST)} = ${fmtInt((K * LATE_BURST) / (EARLY + LATE_BURST))}` },
  ],
};

// ───────── 2. każde z szansą 1% ─────────

const P1 = K / N_HOUR;
export interface EachState { n: number; counts: number[] }
const eachDemo: Demo<EachState> = {
  params: [{ id: 'n', label: 'zgłoszeń w godzinie', kind: 'slider', default: N_HOUR, min: N_HOUR / 2, max: N_HOUR2, step: N_HOUR / 2, format: (v) => fmtInt(v) }],
  init: (env) => {
    const n = Math.round(Number(env.params.n ?? N_HOUR)), rng = env.rng(STREAM_TRAP2), slots = new Int32Array(K);
    return { n, counts: Array.from({ length: TRAP_HOURS }, () => runHour('kazdy', K, n, rng, slots, P1)) };
  },
  view: (s) => barsScene({
    values: s.counts, colors: s.counts.map((c) => (c > K ? 'orange' : 'blue')), labels: s.counts.map((_, h) => `${h + 1}`),
    infos: s.counts.map((c, h) => `godzina ${h + 1}: zachowano ${fmtInt(c)}${c > K ? ' — nie mieści się w pamięci' : ''}`),
    line: K, lineText: `pamięć: ${fmtInt(K)} zrzutów`, yMax: Math.max(K * 2, ...s.counts) * 1.15, yTitle: 'zachowanych zrzutów', xTitle: 'godzina',
    heading: `każde z ${fmtInt(s.n)} zgłoszeń z szansą ${fmtPct(P1)}, ${fmtInt(TRAP_HOURS)} godzin`,
  }, 'Słupek: ile zgłoszeń zachowano w danej godzinie. Pomarańczowe: więcej, niż mieści pamięć.'),
  readouts: (s) => {
    const mean = s.n * P1, sd = Math.sqrt(s.n * P1 * (1 - P1)), over = s.counts.filter((c) => c > K).length;
    return [
      { label: 'średnio zachowanych', text: `${fmtInt(s.n)} × ${fmtNum(P1, 2)} = ${fmtInt(mean)}`, strong: true },
      { label: 'typowy rozrzut', text: `± ${fmtFixed(sd, 1)}` },
      { label: 'godziny ponad pamięć', text: `${fmtInt(over)} z ${fmtInt(TRAP_HOURS)}`, ...(over > 0 ? { tag: 'obciazenie' } : {}) },
    ];
  },
};

// ───────── 3. nowe z szansą 1/2 ─────────

export const TRAP3_HOURS = 1000;
export interface HalfState { method: 'polowa' | 'zbiornik'; sim: Sim }
const halfDemo: Demo<HalfState> = {
  params: [{ id: 'metoda', label: 'metoda', kind: 'choice', default: 'polowa', options: [{ value: 'polowa', label: 'nowe z szansą 1/2' }, { value: 'zbiornik', label: 'zbiornik' }] }],
  init: (env) => {
    const method = env.params.metoda === 'zbiornik' ? 'zbiornik' : 'polowa';
    return { method, sim: simulateCached(env, STREAM_TRAP3, method, K, N_HOUR, TRAP3_HOURS) };
  },
  view: (s) => {
    const bins = s.sim.binsAt[0], means = bins.map((_, b) => binMean(bins, b, N_HOUR)), fair = (TRAP3_HOURS * K) / N_HOUR;
    return barsScene({
      values: means, colors: means.map(() => (s.method === 'polowa' ? 'orange' : 'blue')), labels: means.map((_, b) => fmtInt(binLo(b, N_HOUR))),
      infos: means.map((m, b) => `numery ${fmtInt(binLo(b, N_HOUR))}–${fmtInt(binHi(b, N_HOUR))}: średnio ${fmtFixed(m, 1)} zachowania`),
      line: fair, lineText: `uczciwie: ${fmtInt(fair)} na numer`, yMax: Math.max(fair * 2, ...means) * 1.1, yTitle: 'zachowań na numer', xTitle: 'numer zgłoszenia (początek koszyka)',
      heading: `${s.method === 'polowa' ? 'nowe z szansą 1/2' : 'zbiornik'}: ${fmtInt(TRAP3_HOURS)} godzin po ${fmtInt(N_HOUR)} zgłoszeń`,
    }, 'Słupek: średnia liczba zachowań numeru w koszyku 50 kolejnych numerów. Kreska: poziom uczciwy.');
  },
  readouts: (s) => [N_HOUR - 10, N_HOUR - 50, LATE].map((i) => {
    const c = endChance(s.method, K, N_HOUR, i);
    return { label: `szansa na końcu, numer ${fmtInt(i)}`, text: c < 0.00005 ? 'praktycznie 0' : fmtPct(c, 1), ...(c < 0.00005 ? {} : { value: c }) };
  }),
};

const stay = 1 - HALF / K;

export const traps: Trap[] = [
  {
    id: 'pierwsze-losowe', title: `„Pierwsze ${K}” jako próba`,
    claim: `„Błędy przychodzą losowo, więc pierwsze ${K} zgłoszeń godziny to dobra próba.”`,
    body: `Kolejność w strumieniu danych nie jest przypadkowa. Tempo i rodzaj błędów zmieniają się w czasie: wdrożenie nowego buildu w ${DEPLOY_MIN}. minucie, nocny ruch botów, awaria jednej strefy. Pokaz to scenariusz (nie dane świata): ${fmtInt(EARLY)} zgłoszeń przychodzi równo w minutach 0–${DEPLOY_MIN}, a ${fmtInt(LATE_BURST)} skupia się w minutach ${DEPLOY_MIN}–${HOUR_MIN}, po wdrożeniu. „Pierwsze ${K}” pochodzi z pierwszych minut godziny i nie zawiera ani jednego błędu po wdrożeniu. Zbiornik bierze ich średnio ${fmtInt(K)} × ${fmtInt(LATE_BURST)} / ${fmtInt(EARLY + LATE_BURST)} = ${fmtInt((K * LATE_BURST) / (EARLY + LATE_BURST))}, bo każde zgłoszenie ma tę samą szansę.`,
    watch: `Przełącz metodę na „zbiornik” i porównaj kropki nad wykresem. Zmień ziarno: liczba zachowanych po wdrożeniu skacze wokół ${fmtInt((K * LATE_BURST) / (EARLY + LATE_BURST))}, a przy „pierwszych ${K}” zawsze wynosi 0.`,
    demo: deployDemo,
    fix: { lessonId: '5.12', text: 'Obciążenia doboru' },
  },
  {
    id: 'kazdy-procent', title: `Każde z szansą ${fmtPct(P1)}`,
    claim: `„Prościej: dla każdego zgłoszenia rzucam z szansą ${fmtPct(P1)} — wyjdzie ${K}.”`,
    body: `Liczba zachowanych jest wtedy losowa: przy ${fmtInt(N_HOUR)} zgłoszeniach średnio ${fmtInt(N_HOUR)} × ${fmtNum(P1, 2)} = ${fmtInt(N_HOUR * P1)}, z typowym rozrzutem ok. ${fmtFixed(Math.sqrt(N_HOUR * P1 * (1 - P1)), 1)} w górę lub w dół. Rośnie też z ruchem: przy ${fmtInt(N_HOUR2)} zgłoszeniach średnio ${fmtInt(N_HOUR2)} × ${fmtNum(P1, 2)} = ${fmtInt(N_HOUR2 * P1)}, a pamięci jest na ${K}. Żeby wyszło średnio ${K}, szansę trzeba ustalić przed godziną, czyli znać liczbę zgłoszeń z góry — a jej nie znamy.`,
    watch: `Licznik zachowanych w kolejnych godzinach skacze wokół ${K}. Przesuń suwak na ${fmtInt(N_HOUR2)} zgłoszeń: prawie każda godzina przepełnia pamięć (pomarańczowe słupki).`,
    demo: eachDemo,
    fix: { lessonId: '5.5', text: 'Próbkowanie procentowe i przez skrót' },
  },
  {
    id: 'polowa', title: 'Nowe z szansą 1/2',
    claim: '„Stała szansa wejścia, np. 1/2, jest prostsza niż pojemność / numer — i próba będzie świeża.”',
    body: `Każde nowe zgłoszenie wchodzi z szansą ${fmtNum(HALF, 1)} i trafia w jedną z ${K} przegródek, więc zgłoszenie już siedzące w zbiorniku przeżywa jedno następne z szansą 1 − ${fmtNum(HALF, 1)} / ${K} = ${fmtNum(stay, 2)}. Stare zgłoszenia znikają wykładniczo: na końcu godziny z ${fmtInt(N_HOUR)} zgłoszeń numer ${fmtInt(N_HOUR)} ma ${fmtPct(endChance('polowa', K, N_HOUR, N_HOUR))}, numer ${fmtInt(N_HOUR - 50)} — ${fmtPct(endChance('polowa', K, N_HOUR, N_HOUR - 50), 1)}, numer ${fmtInt(LATE)} — praktycznie zero. To ta sama krzywa wag co w [[wygładzanie wykładnicze|wygładzaniu wykładniczym]]: próba opisuje ostatnie minuty, nie godzinę.`,
    watch: 'Histogram jest pusty prawie na całej długości, a przy końcu stoi ostry pomarańczowy szczyt. Przełącz na „zbiornik”: słupki wyrównują się przy kresce.',
    demo: halfDemo,
    fix: { lessonId: '1.16', text: 'Wygładzanie wykładnicze' },
  },
];
