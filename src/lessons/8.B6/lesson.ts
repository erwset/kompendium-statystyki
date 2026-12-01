/**
 * LEKCJA 8.B6 „Test Brunnera–Munzela” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B6.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { phase, ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { BANDS, buildTestCard, drawPerData, formula, permutationDraw, tCritical, term, tNull, type CardCtx, type CardStep } from '../../engine/testCard';
import type { ActorSpec, FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import { median, sd } from '../../stats/describe';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA,
  DEFAULT_CONFIG,
  DEFAULT_SEED_B6,
  LEVEL,
  MEDIAN_MS,
  NO_ADVANTAGE,
  N_AFTER,
  OFFLINE_WORLDS,
  N_BEFORE,
  OFFLINE,
  RATIO,
  SD_BEFORE,
  SIM_RESAMPLES,
  SMALL_GROUP,
  STREAM_DATA,
  SWAPPED_CONFIG,
  WORLDS_STEP,
  bm,
  bmW,
  lessonData,
  mw,
  mwAssumedSe,
  shownOf,
  stepWorlds,
  winsOf,
  type Data,
  type Rates,
  type Wins,
} from './model';
import { alarmActors, dataBand, sideOf, winsActors, type AlarmBar } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

// ───────────────────────────── liczby kroków (pamięć podręczna na obiekt danych) ─────────────────────────────

const winsCache = new WeakMap<Data, Wins>();
const mwCache = new WeakMap<Data, TestResult>();
export const winsFor = (d: Data): Wins => {
  let w = winsCache.get(d);
  if (!w) winsCache.set(d, (w = winsOf(d.before, d.after)));
  return w;
};
export const mwFor = (d: Data): TestResult => {
  let r = mwCache.get(d);
  if (!r) mwCache.set(d, (r = mw(d)));
  return r;
};

export function nums(c: C) {
  const r = c.result;
  const w = winsFor(c.data);
  const sh = shownOf(r);
  const pHat = Math.round((r.estimate ?? NaN) * 1000) / 1000;
  const crit = Math.round(tCritical(r.df ?? NaN, LEVEL) * 1000) / 1000;
  const margin = Math.round(crit * sh.se * 1000) / 1000;
  return { r, w, sh, pHat, df: r.df ?? NaN, p: r.pValue, crit, margin, lo: Math.round((pHat - margin) * 1000) / 1000, hi: Math.round((pHat + margin) * 1000) / 1000 };
}

const SEC = 'sesji';
const HALF = fmtNum(NO_ADVANTAGE, 1);
const sessions = (n: number): string => fmtCount(n, 'sesję', 'sesje', SEC);
const winDigits = (x: number): number => (Number.isInteger(x) ? 0 : 1);
const names = (d: Data): [string, string] => [`przed: ${fmtInt(d.before.length)} ${SEC}`, `po: ${fmtInt(d.after.length)} ${SEC}`];
const frac = (x: number): string => fmtFixed(x, 2);
const minMax = (xs: number[]): string => `od ${frac(Math.min(...xs))} do ${frac(Math.max(...xs))}`;
const sdOf = (v: number): string => fmtFixed(Math.sqrt(v), 2);

// ───────────────────────────── wzory ─────────────────────────────

function pHatFormula(c: C): LiveFormula {
  const { w, pHat } = nums(c);
  return formula(term('szansa przewagi', pHat, 3, 'sygnal'), [term('pary, w których „po” jest wolniejsze', w.pairsWon, winDigits(w.pairsWon)), '/', term('wszystkie pary (liczba sesji przed × liczba sesji po)', w.pairs, 0)]);
}

function barsFormulas(c: C): LiveFormula[] {
  const { w, pHat } = nums(c);
  const [nb, na] = [c.data.before.length, c.data.after.length];
  const sumAfter = w.after.reduce((a, b) => a + b, 0);
  return [
    formula(term('szansa przewagi', pHat, 3, 'sygnal'), [term('suma słupków „po”', sumAfter, 3, 'wygrane'), '/', term('liczba sesji „po”', na, 0)], 'Szansa przewagi to średnia słupków sesji „po”.'),
    formula(term('szum według Manna–Whitneya', mwAssumedSe(nb, na), 3, 'szum'), ['pierwiastek z (', term('(liczba sesji przed + liczba sesji po + 1)', nb + na + 1, 0), '/', term('(12 × liczba sesji przed × liczba sesji po)', 12 * nb * na, 0), ')'], 'Ten szum nie zależy od rozrzutu danych.'),
  ];
}

/** Zaokrąglenie „połówki w górę” tak, jak liczy kontrola działań (dzielenie 4-miejscowej liczby przez 20 czy 60 często daje połówkę). */
const r5 = (x: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 1e5 * (1 + Number.EPSILON))) / 1e5;
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;

function measureFormulas(c: C): LiveFormula[] {
  const { w, sh, pHat } = nums(c);
  const [nb, na] = [c.data.before.length, c.data.after.length];
  const vb = r4(w.varBefore);
  const va = r4(w.varAfter);
  const tb = r5(vb / nb);
  const ta = r5(va / na);
  const termB: FormulaTerm = { label: 'składnik szumu przed', value: tb, text: fmtFixed(tb, 5), tag: 'szum0' };
  const termA: FormulaTerm = { label: 'składnik szumu po', value: ta, text: fmtFixed(ta, 5), tag: 'szum1' };
  return [
    formula(termB, [term('wariancja słupków przed', vb, 4, 'wygrane'), '/', term('liczba sesji przed', nb, 0)]),
    formula(termA, [term('wariancja słupków po', va, 4, 'wygrane'), '/', term('liczba sesji po', na, 0)]),
    formula(term('błąd standardowy szansy przewagi', sh.se, 4, 'szum'), ['pierwiastek z (', termB, '+', termA, ')'], 'Jak w teście t Welcha (8.B3): pod pierwiastkiem dodają się wariancje policzone osobno w każdej grupie.'),
    formula(term('przewaga ponad połowę', sh.num, 3, 'sygnal'), [term('szansa przewagi', pHat, 3, 'sygnal'), '−', term('połowa', 0.5, 1)]),
    wFormula(c),
  ];
}

function wFormula(c: C): LiveFormula {
  const { sh } = nums(c);
  return formula(term('miara W', sh.w, 2, 't'), [term('przewaga ponad połowę', sh.num, 3, 'sygnal'), '/', term('błąd standardowy szansy przewagi', sh.se, 4, 'szum')]);
}

const countOf = (rate: number): number => Math.round(rate * WORLDS_STEP);
function alarmFormula(label: string, rate: number): LiveFormula {
  return formula({ label, value: rate, text: fmtPct(rate, 1), tag: 'alarmy' }, [term('światy z alarmem', countOf(rate), 0), '/', term('wszystkie światy', WORLDS_STEP, 0)]);
}

function effectFormulas(c: C): LiveFormula[] {
  const { sh, pHat, crit, margin, lo, hi } = nums(c);
  return [
    formula(term('margines', margin, 3), [term('granica rozkładu t', crit, 3), '×', term('błąd standardowy szansy przewagi', sh.se, 4, 'szum')]),
    formula(term('dolny koniec przedziału', lo, 3, 'przedzial'), [term('szansa przewagi', pHat, 3, 'sygnal'), '−', term('margines', margin, 3)]),
    formula(term('górny koniec przedziału', hi, 3, 'przedzial'), [term('szansa przewagi', pHat, 3, 'sygnal'), '+', term('margines', margin, 3)]),
  ];
}

// ───────────────────────────── scena ─────────────────────────────

const swapped = (c: C): boolean => c.env.params.zamien === true;

function alarmBars(c: C, on: boolean): AlarmBar[] {
  const rates: Rates | null = on ? (swapped(c) ? stepWorlds(c.env.seed, c.env.rng).swapped : stepWorlds(c.env.seed, c.env.rng).normal) : null;
  return [
    { key: 'mw', name: 'Mann–Whitney', color: 'neutral', rate: rates ? rates.mw : null },
    { key: 'bm', name: 'Brunner–Munzel', color: 'orange', rate: rates ? rates.bm : null },
  ];
}

/** Aktorzy autora: `wins` — wzrost słupków wygranych (0…1), `alarm` — wzrost słupków alarmów (0…1). */
function sceneAt(c: C, wins: number, alarm: number): ActorSpec[] {
  const top = dataBand(c.data, { names: names(c.data) });
  const cfg = swapped(c) ? SWAPPED_CONFIG : DEFAULT_CONFIG;
  return [
    ...top.actors,
    ...winsActors(winsFor(c.data), top.x, c.data, BANDS.middle, wins),
    ...alarmActors(alarmBars(c, alarm > 0), BANDS.middle, {
      grow: alarm,
      scaleMax: 0.2,
      title: `fałszywe alarmy w ${fmtInt(WORLDS_STEP)} światów`,
      side: sideOf(cfg.nBefore, cfg.nAfter, cfg.ratio),
    }),
  ];
}

// ───────────────────────────── predykcja w kroku „świat bez efektu” ─────────────────────────────

function sampleCorrect(): number {
  const env = makeEnv(DEFAULT_SEED_B6, {});
  return Math.round(stepWorlds(env.seed, env.rng).normal.mw * 200) / 2;
}

export const PREDICT_ALARMS = '8.B6-p-alarmy';
const NAMED_MISTAKE = ALPHA * 100;

const predictAlarms: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ALARMS,
  title: 'Ile fałszywych alarmów?',
  prompt: `Świat bez efektu: ${sessions(N_BEFORE)} „przed” (odchylenie ${fmtNum(SD_BEFORE, 0)} ms) i ${sessions(N_AFTER)} „po” (odchylenie ${fmtNum(SD_BEFORE * RATIO, 0)} ms), obie grupy z tą samą medianą. W jakim odsetku takich światów test Manna–Whitneya (zob. 8.B5) ogłosi „istotną różnicę”, czyli da p poniżej ${fmtPct(ALPHA)}?`,
  input: { type: 'slider', min: 0, max: 25, step: 0.5, format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Test Manna–Whitneya zakłada, że w świecie bez efektu obie grupy mają ten sam rozkład. Czy tu mają?',
    `Gdyby założenie stało, odpowiedź byłaby równa dopuszczonemu odsetkowi fałszywych alarmów, czyli ${fmtPct(ALPHA)}. Pytanie, czy tu jest więcej, czy mniej.`,
    `Pełny rachunek: długa symulacja (${fmtInt(OFFLINE_WORLDS)} światów) daje ${fmtPct(OFFLINE.mw[3], 1)}; w tym kroku puszczamy ${fmtInt(WORLDS_STEP)} światów.`,
  ],
  explanation: 'Test Manna–Whitneya liczy szum szansy przewagi tak, jakby obie grupy miały ten sam rozkład. Gdy rozrzuty są różne, a grupy nierówne, prawdziwy szum jest większy, więc test bierze zwykłe wahania za istotne.',
  reveal: (answer, state, env) => {
    const rate = stepWorlds(env.seed, env.rng).normal.mw * 100;
    const a = typeof answer === 'number' ? answer : NaN;
    const off = Math.min(Math.abs(a - rate), Math.abs(a - OFFLINE.mw[3] * 100));
    const verdict = Math.abs(a - NAMED_MISTAKE) <= 0.5 ? 'daleko' : off <= 1.5 ? 'trafione' : off <= 4 ? 'blisko' : 'daleko';
    void state;
    const comment =
      Math.abs(a - NAMED_MISTAKE) <= 0.5
        ? `To dopuszczone ${fmtPct(ALPHA)}, czyli wynik świata, w którym założenie Manna–Whitneya stoi. Tu nie stoi: różne rozrzuty przy nierównych grupach dają ${fmtNum(rate, 1)}%.`
        : verdict === 'trafione'
          ? `Dobrze: długa symulacja daje ${fmtPct(OFFLINE.mw[3], 1)}, a w tych ${fmtInt(WORLDS_STEP)} światach wyszło ${fmtNum(rate, 1)}%. Alarmów jest za dużo, choć szansa przewagi w każdym świecie wynosi dokładnie ${fmtNum(NO_ADVANTAGE, 1)}.`
          : `W ${fmtInt(WORLDS_STEP)} światach wyszło ${fmtNum(rate, 1)}% zamiast dopuszczonych ${fmtPct(ALPHA)} (długa symulacja: ${fmtPct(OFFLINE.mw[3], 1)}). Alarmów jest za dużo, mimo że szansa przewagi w każdym świecie wynosi dokładnie ${fmtNum(NO_ADVANTAGE, 1)}.`;
    return { truthText: `${fmtNum(rate, 1)}%`, verdict, comment };
  },
  samples: { correct: sampleCorrect(), wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const { w, pHat } = nums(c);
      const d = c.data;
      const pw = mwFor(d).pValue;
      return `Hol, średni sprzęt: ${sessions(d.before.length)} przed zmianą streamingu tekstur i ${sessions(d.after.length)} po. W tym losowaniu mediany czasu klatki wynoszą ${fmtFixed(median(d.before), 1)} i ${fmtFixed(median(d.after), 1)} ms, odchylenia (przez liczbę sesji − 1) ${fmtFixed(sd(d.before, 1), 1)} i ${fmtFixed(sd(d.after, 1), 1)} ms. Sesja „po” jest wolniejsza od sesji „przed” w ${fmtNum(w.pairsWon, winDigits(w.pairsWon))} z ${fmtInt(w.pairs)} par: [[szansa przewagi]] = ${fmtNum(w.pairsWon, winDigits(w.pairsWon))} / ${fmtInt(w.pairs)} = ${fmtFixed(pHat, 3)}. Test Manna–Whitneya (Mann–Whitney test, zob. 8.B5) daje p = ${fmtP(pw)}${pw < ALPHA ? ': ogłasza alarm.' : ': w tym losowaniu bez alarmu.'}`;
    },
    why: (c) =>
      `Prawdziwa szansa przewagi w tym świecie wynosi dokładnie ${HALF}: obie grupy mają medianę ${fmtNum(MEDIAN_MS, 1)} ms i symetryczny rozkład, różnią się tylko rozrzutem. ${
        mwFor(c.data).pValue < ALPHA
          ? 'A jednak Mann–Whitney ogłosił różnicę. Najpierw zobaczymy tę sprzeczność, potem ją wyjaśnimy.'
          : `Tym razem Mann–Whitney nie alarmuje, ale w około ${fmtPct(OFFLINE.mw[3], 0)} takich losowań by zaalarmował. Zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć alarm.`
      }`,
    formulas: (c) => [pHatFormula(c)],
  },
  {
    id: 'wygrane',
    stage: 'miara',
    title: 'Gdzie Mann–Whitney się myli',
    what: (c) => {
      const { w } = nums(c);
      return `Nad każdą sesją rośnie słupek: jaką część sesji drugiej grupy ta sesja przewyższa, czyli ma od nich dłuższy czas klatki. Słupki sesji „przed” mają wysokości ${minMax(w.before)}, słupki sesji „po” — ${minMax(w.after)}. Rozrzut słupków (odchylenie standardowe): przed ${sdOf(w.varBefore)}, po ${sdOf(w.varAfter)}. Mann–Whitney zakłada, że w świecie bez efektu słupki obu grup rozrzucają się tak samo, i z tego liczy swój szum szansy przewagi: ${fmtFixed(mwAssumedSe(c.data.before.length, c.data.after.length), 3)}.`;
    },
    why: 'Tablica Manna–Whitneya zna jeden wspólny szum, a tu słupki obu grup rozrzucają się inaczej. Prawdziwy szum szansy przewagi jest więc inny, niż ta tablica zakłada. Następny krok liczy go z danych.',
    formulas: barsFormulas,
    animate: {
      duration: 3,
      lead: 'Nad każdą sesją rośnie słupek: ile sesji drugiej grupy ona przewyższa.',
      frame: (_prev, next, t) => sceneAt(next, ease(phase(t, 0.05, 0.95)), 0),
    },
    emphasize: () => ['wygrane'],
  },
  {
    id: 'miara-bm',
    stage: 'miara',
    title: 'Szum liczony osobno w grupach',
    what: (c) => {
      const { sh, df } = nums(c);
      return `To pomysł [[test Brunnera–Munzela|testu Brunnera–Munzela]] (Brunner–Munzel test): błąd standardowy szansy przewagi liczymy z rozrzutu słupków osobno w każdej grupie, a miarę W = (szansa przewagi − ${HALF}) / błąd standardowy = ${fmtFixed(sh.w, 2)}. Wartość p bierzemy z rozkładu t o stopniach swobody liczonych wzorem Welcha (zob. [[stopnie swobody Welcha]]; Welch–Satterthwaite degrees of freedom), tylko z wariancji słupków: ${fmtNum(df, 1)}.`;
    },
    why: (c) => {
      const se = nums(c).sh.se;
      const mwSe = mwAssumedSe(c.data.before.length, c.data.after.length);
      return `Ta sama idea co w teście t Welcha (8.B3): każda grupa ma własny szum. Tu wychodzi ${fmtFixed(se, 4)} zamiast ${fmtFixed(mwSe, 3)} u Manna–Whitneya, więc to samo odchylenie szansy przewagi od ${HALF} waży ${se > mwSe ? 'mniej' : 'więcej'}.`;
    },
    formulas: measureFormulas,
    emphasize: () => ['wygrane'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    predict: predictAlarms,
    controls: ['zamien'],
    what: (c) => {
      const sw = swapped(c);
      const cfg = sw ? SWAPPED_CONFIG : DEFAULT_CONFIG;
      const worlds = stepWorlds(c.env.seed, c.env.rng);
      const rates = sw ? worlds.swapped : worlds.normal;
      return `Puszczamy ${fmtInt(WORLDS_STEP)} światów bez efektu: w każdym ${sessions(cfg.nBefore)} „przed” (odchylenie ${fmtNum(SD_BEFORE, 0)} ms) i ${sessions(cfg.nAfter)} „po” (odchylenie ${fmtNum(SD_BEFORE * cfg.ratio, 0)} ms), obie grupy z medianą ${fmtNum(MEDIAN_MS, 1)} ms. ${sw ? 'Grupy zamienione: mała grupa jest wąska, duża szeroka.' : 'Mała grupa jest szeroka, duża wąska (przełącznik „zamień grupy” odwraca ten układ).'} W tej symulacji Mann–Whitney ogłasza alarm w ${fmtInt(countOf(rates.mw))} z ${fmtInt(WORLDS_STEP)} światów, Brunner–Munzel w ${fmtInt(countOf(rates.bm))}.`;
    },
    why: `Różne rozrzuty psują Manna–Whitneya w obie strony, jak test Studenta (zob. 8.B4): gdy mała grupa jest szeroka, alarmuje za często (długa symulacja: ${fmtPct(OFFLINE.mw[3], 1)}), a gdy szeroka jest duża grupa — za rzadko (${fmtPct(OFFLINE.swapped.mw, 1)}). Brunner–Munzel trzyma się blisko ${fmtPct(ALPHA)} w obu układach (${fmtPct(OFFLINE.bm[3], 1)} i ${fmtPct(OFFLINE.swapped.bm, 1)}) — to [[rzeczywisty odsetek fałszywych alarmów]], sprawdzony symulacją, a nie tylko obiecany.`,
    formulas: (c) => {
      const worlds = stepWorlds(c.env.seed, c.env.rng);
      const rates = swapped(c) ? worlds.swapped : worlds.normal;
      return [alarmFormula('odsetek alarmów Manna–Whitneya', rates.mw), alarmFormula('odsetek alarmów Brunnera–Munzela', rates.bm)];
    },
    animate: {
      duration: 4,
      lead: 'Słupki przewyższeń znikają, a w ich miejscu rosną odsetki fałszywych alarmów obu testów.',
      frame: (_prev, next, t) => sceneAt(next, 1 - ease(phase(t, 0, 0.3)), ease(phase(t, 0.3, 1))),
    },
    emphasize: () => ['alarmy'],
  },
  {
    id: 'rozklad',
    stage: 'swiat',
    title: 'Gdzie leży nasz wynik',
    what: (c) => {
      const { sh, df, p } = nums(c);
      return `Dolny pas to świat bez efektu dla Brunnera–Munzela: rozkład t o ${fmtNum(df, 1)} stopnia swobody Welcha. Nasze W = ${fmtFixed(sh.w, 2)} leży w nim tak, że [[wartość p]] (pole obu ogonów dalej od zera niż W) wynosi ${fmtP(p)}.`;
    },
    why: (c) => `W świecie bez efektu tak skrajne W albo skrajniejsze zdarza się w około ${fmtPct(c.result.pValue, 0)} przypadków. ${c.result.pValue < ALPHA ? `To poniżej ${fmtPct(ALPHA)}, więc Brunner–Munzel tym razem alarmuje.` : `To powyżej ${fmtPct(ALPHA)}, więc Brunner–Munzel nie alarmuje.${mwFor(c.data).pValue < ALPHA ? ' Mann–Whitney na tych samych danych alarmował.' : ''}`}`,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const { sh, pHat, crit, lo, hi } = nums(c);
      return `Wielkością efektu jest szansa przewagi „po wolniejsze niż przed”: ${fmtFixed(pHat, 3)}, przedział ${fmtInt(LEVEL * 100)}%: ${fmtFixed(pHat, 3)} ± ${fmtFixed(crit, 3)} × ${fmtFixed(sh.se, 4)}, czyli od ${fmtFixed(lo, 3)} do ${fmtFixed(hi, 3)}. Wartość ${HALF} oznacza brak przewagi; przedział ją ${lo <= 0.5 && 0.5 <= hi ? 'zawiera' : 'pomija'}.`;
    },
    why: 'Sama wartość p nie mówi, jak duża jest przewaga. To ta sama miara co w teście Manna–Whitneya (8.B5), tylko z szumem liczonym osobno w każdej grupie.',
    formulas: effectFormulas,
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Tasujemy etykiety „przed/po” ${fmtInt(sim.values.length)} razy (zob. 8.B1) i za każdym razem liczymy miarę W od nowa — to wersja permutacyjna testu. Wyników co najmniej tak skrajnych jak nasze W = ${fmtFixed(nums(c).sh.w, 2)} było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).`;
    },
    why: `Dzielimy przez szum policzony z danych, więc tasowanie W nie dziedziczy kłopotu Manna–Whitneya. Przy bardzo małych grupach (poniżej ok. ${fmtInt(SMALL_GROUP)} sesji) to lepsza droga niż rozkład t (pułapka 2).`,
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const { sh, pHat, lo, hi, p } = nums(c);
      const alarm = p < ALPHA;
      const d = c.data;
      return `${
        alarm
          ? `Brunner–Munzel tym razem alarmuje (W = ${fmtFixed(sh.w, 2)}, p = ${fmtP(p)}), choć prawdziwa szansa przewagi wynosi ${HALF}: to jedno z około ${fmtPct(ALPHA)} fałszywych alarmów, które dopuszcza każdy test.`
          : `Brunner–Munzel (W = ${fmtFixed(sh.w, 2)}, p = ${fmtP(p)}) nie daje podstaw, by uznać sesje po zmianie za zwykle wolniejsze: szansa przewagi ${fmtFixed(pHat, 3)}, przedział od ${fmtFixed(lo, 3)} do ${fmtFixed(hi, 3)}.`
      } ${mwFor(d).pValue < ALPHA ? 'Alarm Manna–Whitneya brał się z samego rozrzutu' : 'Mann–Whitney tym razem nie alarmował, ale przy takim układzie robi to często'} (odchylenia ${fmtNum(SD_BEFORE, 0)} i ${fmtNum(SD_BEFORE * RATIO, 0)} ms przy ${fmtInt(d.before.length)} i ${fmtInt(d.after.length)} sesjach). To, czy rozrzuty się różnią, jest osobnym pytaniem (8.B14).`;
    },
    why: `Reguła karty: gdy pytanie brzmi „zwykle większe?”, a rozrzuty mogą się różnić — Brunner–Munzel; przy bardzo małych grupach (poniżej ok. ${fmtInt(SMALL_GROUP)} sesji) — jego wersja permutacyjna (8.B1).`,
    formulas: (c) => [wFormula(c)],
    emphasize: () => ['wynik', 'sygnal'],
  },
];

const NULL_DIST = { ...tNull({ domain: [-5, 5], axisTitle: 'miara W' }), statLabel: 'W', observed: (r: TestResult) => shownOf(r).w, showFrom: 'rozklad' };
const NULL_SHORT = (r: TestResult): string => NULL_DIST.short!(r);

export default buildTestCard<Data>({
  id: '8.B6',
  title: 'Zwykle większe — gdy grupy mają różny rozrzut?',
  cardName: 'Brunnera–Munzela',
  level: 'dodatek',
  requires: ['8.B5'],
  defaultSeed: DEFAULT_SEED_B6,
  question: (c) =>
    `Hol, średni sprzęt. Przed zmianą streamingu tekstur: **${sessions(N_BEFORE)}**, czasy klatki skupione (odchylenie **${fmtNum(SD_BEFORE, 0)} ms**). Po zmianie: **${sessions(N_AFTER)} testowych**. W świecie, z którego losujemy, ta sama mediana ${fmtNum(MEDIAN_MS, 1)} ms, ale rozrzut **${fmtNum(SD_BEFORE * RATIO, 0)} ms**: część sesji szybsza, część wolniejsza. Test Manna–Whitneya (zob. 8.B5) ${
      mwFor(c.data).pValue < ALPHA ? 'ogłasza „istotną różnicę”' : 'potrafi tu ogłosić „istotną różnicę” (przy tym ziarnie jeszcze nie ogłasza)'
    }. Czy sesje po zmianie są „zwykle wolniejsze”? A jeśli nie — skąd alarm?`,
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: bm,
  params: [{ id: 'zamien', label: 'zamień grupy (wąska mniejsza, szeroka większa)', kind: 'toggle', default: false }],
  card: {
    pytanie: 'zwykle wolniejsze?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `W = ${fmtFixed(shownOf(c.result).w, 2)}`,
    swiat: { value: (c) => NULL_SHORT(c.result), at: 'rozklad' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'rozklad' },
    efekt: (c) => `szansa ${fmtFixed(nums(c).pHat, 3)}`,
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: SIM_RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, bmW)),
    axis: 'null',
    lead: 'Tasujemy etykiety „przed/po” i liczymy miarę W od nowa — histogram rośnie na tle rozkładu t.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja — próbki klatek najpierw agregujemy do sesji (zob. 7.1);' },
    { short: 'pytanie o „zwykle większe”', text: 'pytanie dotyczy tego, czy wartości jednej grupy są zwykle większe (szansa przewagi), a nie średniej ani mediany;' },
    { short: 'grupy nie za małe', text: `grupy mają co najmniej ok. ${fmtInt(SMALL_GROUP)} sesji — przy kilku sesjach przybliżenie rozkładem t bywa niedokładne (pułapka 2) i lepsza jest wersja permutacyjna (8.B1);` },
    { short: 'takie same rozkłady niepotrzebne', text: '**takie same rozkłady w obu grupach nie są potrzebne** — tym Brunner–Munzel różni się od Manna–Whitneya. Zdejmuje jedno założenie, nie wszystkie (zob. 7.11).' },
  ],
  steps,
  scene: (c) => sceneAt(c, c.reached('wygrane') && !c.reached('swiat') ? 1 : 0, c.reached('swiat') ? 1 : 0),
  caption: (c) => (c.reached('swiat') ? 'Górny pas — sesje; środkowy — fałszywe alarmy; dolny — świat bez efektu.' : c.reached('wygrane') ? 'Górny pas — sesje (niebieskie przed, pomarańczowe po); środkowy — jaką część drugiej grupy przewyższa każda sesja.' : 'Dwa rzędy sesji: niebieski przed zmianą, pomarańczowy po; kreska to mediana świata.'),
  sandbox,
  traps,
  fixedTasks,
  sheet,
});
