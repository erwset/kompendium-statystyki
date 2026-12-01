/**
 * Lekcja 8.D4 — zadania: trzy stałe (policz próg ręcznie, znajdź błąd, złam założenie równych rozrzutów),
 * dobierz metodę i predykcja progu przy większej liczbie sesji.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { Env, MethodTask, PredictTask, Task } from '../../engine/types';
import { makeResult } from '../../stats/htest';
import { ALPHA, BUILDS, GH_BUILDS, GH_SDS, GH_SIZES, LEVEL, STREAM_Z3, Z3_SDS, Z3_THRESHOLD, Z3_WORLDS, Z5_N, ghWorldRates, lessonData, numsOf, pairsOf, rangeQuantile, z5Numbers } from './model';

const f2 = (x: number): string => fmtFixed(x, 2);
const round2 = (x: number): number => Math.round(x * 100) / 100;

// ───────────── stałe 1: próg Tukeya ręcznie ─────────────

export const Z1 = { k: 3, n: 8, msw: 4.0 };
export const Z1_Q = round2(rangeQuantile(LEVEL, Z1.k, Z1.k * Z1.n - Z1.k));
const Z1_NOISE = Math.sqrt(Z1.msw / Z1.n);
export const Z1_ANSWER = Z1_Q * Z1_NOISE;
const Z1_DF = Z1.k * Z1.n - Z1.k;

const byHand = byHandTask({
  id: '8.D4-z1',
  title: 'Próg Tukeya ręcznie',
  prompt: `${fmtInt(Z1.k)} strefy po ${fmtInt(Z1.n)} sesji, średni kwadrat wewnątrz ${fmtNum(Z1.msw, 1)} ms², mnożnik rozstępu studentyzowanego (${fmtCount(Z1.k, 'grupa', 'grupy', 'grup')}, ${fmtCount(Z1_DF, 'stopień', 'stopnie', 'stopni')}) ${f2(Z1_Q)}. **Ile wynosi próg Tukeya w ms?**`,
  result: makeResult({ test: 'tukey-threshold', name: 'próg Tukeya', statistic: Z1_ANSWER, statisticName: 'próg', pValue: NaN }),
  answer: Z1_ANSWER,
  digits: 2,
  tolerance: 0.02,
  unit: 'ms',
  solution: [
    `szum średniej = √(średni kwadrat wewnątrz / liczba w grupie) = √(${fmtNum(Z1.msw, 1)} / ${fmtInt(Z1.n)}) = ${fmtFixed(Z1_NOISE, 3)} ms`,
    `próg = mnożnik × szum średniej = ${f2(Z1_Q)} × ${fmtFixed(Z1_NOISE, 3)} = ${f2(Z1_ANSWER)} ms`,
  ],
  mistakes: [
    { value: (Z1_Q * Z1.msw) / Z1.n, message: 'Zabrakło pierwiastka: szum średniej to pierwiastek z (średni kwadrat / liczba w grupie).' },
    { value: Z1_Q * Math.sqrt((Z1.msw / Z1.n) * 2), message: Math.abs(Math.sqrt((2 * Z1.msw) / Z1.n) - 1) < 1e-9
      ? `To sam mnożnik: tyle wychodzi, gdy pominiesz szum albo pomnożysz mnożnik przez szum różnicy √(2 × średni kwadrat / liczba w grupie), który tu akurat wynosi ${fmtNum(Math.sqrt((2 * Z1.msw) / Z1.n), 2)}. Próg Tukeya to mnożnik razy szum JEDNEJ średniej: √(średni kwadrat wewnątrz / liczba w grupie).`
      : 'To wzór dla różnicy w teście t; w progu Tukeya dzieli się średni kwadrat tylko przez liczbę w grupie.' },
  ],
  hints: [
    'Szum średniej = pierwiastek z (średni kwadrat wewnątrz / liczba w grupie).',
    `√(${fmtNum(Z1.msw, 1)} / ${fmtInt(Z1.n)}) = √${fmtNum(Z1.msw / Z1.n, 1)} = ${fmtFixed(Z1_NOISE, 3)}.`,
    `próg = ${f2(Z1_Q)} × ${fmtFixed(Z1_NOISE, 3)} = ${f2(Z1_ANSWER)} ms`,
  ],
  explanation: 'Próg Tukeya to mnożnik rozstępu razy szum JEDNEJ średniej. Pierwiastek z dwóch, który w teście t siedzi w szumie różnicy, jest już schowany w mnożniku.',
});

// ───────────── stałe 2: znajdź błąd ─────────────

const Z2_ZONES = 5;
const Z2_P = 0.4;
const findError = findErrorTask({
  id: '8.D4-z2',
  context: `Notatka analityka po porównaniu średniego czasu klatki w ${fmtInt(Z2_ZONES)} strefach.`,
  segments: [
    { text: `${fmtInt(Z2_ZONES)} stref, analiza wariancji: F istotne.`, isError: false, why: 'Test ogólny przed porównaniami par to dobry początek.' },
    {
      text: `Potem ${fmtInt(pairsOf(Z2_ZONES))} testów t, każdy na poziomie ${fmtNum(ALPHA)}; istotne trzy pary.`,
      isError: true,
      why: `${fmtInt(pairsOf(Z2_ZONES))} testów bez poprawki: w świecie bez efektu choć jeden alarm pada dużo częściej niż w ${fmtPct(ALPHA)} przypadków. Potrzebny test Tukeya albo poprawka Holma.`,
    },
    {
      text: `Galeria i Taras nie różnią się (p = ${fmtNum(Z2_P)}), więc mają ten sam czas klatki.`,
      isError: true,
      why: `Wartość p = ${fmtNum(Z2_P)} znaczy tylko, że dane nie rozstrzygają. Przedział różnicy może sięgać daleko w obie strony; brak dowodu różnicy to nie dowód równości (zob. 7.12).`,
    },
    { text: 'Podaję przedziały dla każdej pary.', isError: false, why: 'Przedziały pokazują, jak duże różnice są zgodne z danymi — to dobra praktyka.' },
  ],
  correctReasoning: `Po istotnym F porównujemy wszystkie ${fmtInt(pairsOf(Z2_ZONES))} par testem Tukeya (albo testami t z poprawką Holma), a pary bez istotnej różnicy opisujemy jako nierozstrzygnięte, z przedziałem różnicy.`,
  hints: [
    `Ile okazji do fałszywego alarmu daje ${fmtInt(pairsOf(Z2_ZONES))} testów?`,
    `Co mówi wartość p = ${fmtNum(Z2_P)} o tym, czy dwie strefy są równe?`,
    `Błędne są: testy bez poprawki (potrzebny Tukey albo Holm) i wniosek „ten sam czas klatki” z p = ${fmtNum(Z2_P)}.`,
  ],
  explanation: 'Dwa błędy z tej lekcji: wiele par bez poprawki i „nieistotne” czytane jako „równe”.',
});

// ───────────── stałe 3: złam założenie równych rozrzutów ─────────────

const Z3_MEMO = new Map<number, { tukey: number[]; gh: number[] }>();
function z3Rates(env: Env): { tukey: number[]; gh: number[] } {
  let r = Z3_MEMO.get(env.seed);
  if (!r) (r = ghWorldRates(env.rng(STREAM_Z3), Z3_WORLDS)), Z3_MEMO.set(env.seed, r);
  return r;
}
const sdText = (v: number): string => `${fmtNum(v, 1)} ms`;

const breakAssumption = breakAssumptionTask({
  id: '8.D4-z3',
  title: 'Tukey przy różnych rozrzutach',
  prompt: `Dane z 8.D2 w świecie bez efektu: build ${GH_BUILDS[0]} i build ${GH_BUILDS[1]} po ${fmtInt(GH_SIZES[0])} sesji (odchylenie ${sdText(GH_SDS[0])}), beta — ${fmtInt(GH_SIZES[2])} sesji. Suwak zmienia odchylenie bety. **Znajdź najmniejsze odchylenie bety, przy którym Tukey ogłasza choć jedną różnicę w ponad ${fmtPct(Z3_THRESHOLD)} światów.** Odczyt obok podaje ten sam odsetek dla Gamesa–Howella.`,
  param: { id: 'sdBeta', label: 'odchylenie bety', values: Z3_SDS, format: sdText },
  rates: (env) => z3Rates(env).tukey,
  threshold: Z3_THRESHOLD,
  pick: 'smallest',
  expected: Z3_SDS[1],
  worlds: Z3_WORLDS,
  rateName: 'choć jeden alarm Tukeya',
  readouts: (value, env) => {
    const r = z3Rates(env).gh[Z3_SDS.indexOf(value)];
    return [{ label: 'choć jeden alarm, Games–Howell', text: fmtPct(r, 1), value: r }];
  },
  hints: [
    `Przy ${sdText(Z3_SDS[0])} rozrzuty wszystkich trzech buildów są równe.`,
    'Wspólny szum to średnia rozrzutów: dwie liczne, spokojne grupy zaniżają szum bety, więc jej różnice wyglądają na pewniejsze.',
    `Już pierwszy krok suwaka (${sdText(Z3_SDS[1])}) przekracza próg ${fmtPct(Z3_THRESHOLD)}; Games–Howell trzyma się blisko ${fmtPct(ALPHA)} przy każdym ustawieniu.`,
  ],
  explanation: `Gdy mała grupa ma większy rozrzut, Tukey ze wspólnym szumem ogłasza fałszywe różnice dużo częściej niż w ${fmtPct(ALPHA)} światów. Games–Howell daje każdej parze własny szum i własne stopnie swobody, więc trzyma obiecany poziom.`,
});

// ───────────── dobierz metodę ─────────────

const Z4 = { builds: 5, sessions: 30, sdLo: 1.4, sdHi: 1.6, zoneN: [200, 150, 12, 9], zoneSd: [2, 2, 6, 7], zones: 4 };
const chooseMethod: MethodTask = {
  kind: 'dobierz-metode',
  id: '8.D4-z4',
  title: 'Który test po fakcie?',
  prompt: 'Do każdej sytuacji dobierz porównania po fakcie.',
  options: [
    { id: 'tukey', label: 'test Tukeya' },
    { id: 'gh', label: 'test Gamesa–Howella' },
    { id: 'dunn', label: 'test Dunna z poprawką Holma' },
  ],
  scenarios: [
    {
      id: 'a',
      text: `${fmtInt(Z4.builds)} buildów po ${fmtInt(Z4.sessions)} sesji, odchylenia sesji podobne (od ${fmtNum(Z4.sdLo, 1)} do ${fmtNum(Z4.sdHi, 1)} ms), po analizie wariancji.`,
      correct: 'tukey',
      why: 'Równe grupy i podobne rozrzuty: wspólny szum jest uczciwy, a jeden próg w milisekundach najczytelniejszy.',
    },
    {
      id: 'b',
      text: `${fmtInt(Z4.zones)} strefy: ${fmtList(Z4.zoneN.map((n) => fmtInt(n)))} sesji, odchylenia ${fmtList(Z4.zoneSd.map((v) => fmtInt(v)))} ms, po analizie wariancji Welcha.`,
      correct: 'gh',
      why: 'Małe strefy mają duży rozrzut — wspólny szum zaniżyłby ich niepewność. Games–Howell liczy szum i stopnie swobody dla każdej pary osobno.',
    },
    {
      id: 'c',
      text: `Czas ładowania w ${fmtInt(Z4.zones)} strefach, długi prawy ogon (kilka zawieszonych ładowań), po teście Kruskala–Wallisa.`,
      correct: 'dunn',
      why: 'Test ogólny był na rangach, więc pary porównujemy na tych samych rangach; zawieszone ładowania nie rozdmuchują szumu.',
    },
  ],
  hints: [
    'Najpierw sprawdź, jaki był test ogólny: zwykła analiza wariancji, Welcha czy na rangach.',
    'Różne rozrzuty i liczebności → wariant z osobnym szumem dla każdej pary.',
    'a — Tukey (równe grupy, podobne rozrzuty); b — Games–Howell (różne rozrzuty i liczebności); c — Dunn (rangi po Kruskalu–Wallisie).',
  ],
  explanation: 'Porównania po fakcie idą za testem ogólnym: Tukey po zwykłej analizie wariancji, Games–Howell po analizie Welcha, Dunn po teście Kruskala–Wallisa.',
  samples: { correct: { a: 'tukey', b: 'gh', c: 'dunn' }, wrong: { a: 'gh', b: 'tukey', c: 'tukey' } },
};

// ───────────── predykcja: próg przy większej liczbie sesji ─────────────

const BASE = numsOf(lessonData());
const Z5 = z5Numbers(lessonData());
const Z5_OVER = BASE.tukey.filter((p) => Math.abs(p.diff) > Z5.threshold);
const Z5_UNDER = BASE.tukey.filter((p) => Math.abs(p.diff) <= Z5.threshold);
const pairName = (p: { a: number; b: number }): string => `build ${BUILDS[p.a]} − build ${BUILDS[p.b]}`;
const Z5_DF = BASE.k * Z5_N - BASE.k;
const Z5_RATIO = Z5_N / BASE.n;

export function z5Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - Z5.threshold) <= 0.01) return 'trafione';
  if (Math.abs(g - Z5.quarter) <= 0.02) return 'daleko';
  return Math.abs(g - Z5.threshold) <= 0.05 ? 'blisko' : 'daleko';
}

const predictThreshold: PredictTask = {
  kind: 'predykcja',
  id: '8.D4-z5',
  title: 'Próg przy większej liczbie sesji',
  prompt: `Każdy build ma ${fmtInt(Z5_N)} sesji zamiast ${fmtInt(BASE.n)}. Średni kwadrat wewnątrz bez zmian (${f2(BASE.msw)}), mnożnik rozstępu dla ${fmtInt(Z5_DF)} stopni swobody: ${f2(Z5.qCrit)}. **Ile wyniesie próg Tukeya w ms?**`,
  input: { type: 'number', min: 0, max: 3, step: 0.01, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Próg = mnożnik × szum średniej; zmieniają się oba składniki.',
    `Szum średniej = √(średni kwadrat / liczba w grupie) = √(${f2(BASE.msw)} / ${fmtInt(Z5_N)}) = ${fmtFixed(Z5.noise, 3)} ms.`,
    `próg = ${f2(Z5.qCrit)} × ${fmtFixed(Z5.noise, 3)} = ${f2(Z5.threshold)} ms`,
  ],
  explanation: 'Próg Tukeya maleje jak pierwiastek z liczby sesji (szum średniej), a mnożnik dodatkowo trochę spada, bo stopni swobody jest więcej.',
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = z5Verdict(g);
    const rest = `Przy tych samych średnich ponad próg są: ${fmtList(Z5_OVER.map(pairName))}; nierozstrzygnięta zostaje tylko ${fmtList(Z5_UNDER.map(pairName))}.`;
    const base = `${krotnie(Z5_RATIO)} więcej sesji zmniejsza szum średniej tylko ${krotnie(Math.sqrt(Z5_RATIO))} (pierwiastek z ${fmtInt(Z5_RATIO)}), a mnożnik spada z ${f2(BASE.qCrit)} na ${f2(Z5.qCrit)}, bo stopni swobody jest więcej.`;
    let comment = `${base} ${rest}`;
    if (Math.abs(g - Z5.quarter) <= 0.02) comment = `${krotnie(Z5_RATIO)} więcej danych to nie ${krotnie(Z5_RATIO)} mniejszy próg. ${comment}`;
    else if (Math.abs(g - Z5.half) <= 0.01) comment = `Dobrze, że szum średniej zmalał ${krotnie(Math.sqrt(Z5_RATIO))}. Zabrakło tylko mniejszego mnożnika. ${rest}`;
    return { truthText: `${f2(Z5.threshold)} ms`, verdict, comment };
  },
  samples: { correct: round2(Z5.threshold), wrong: round2(Z5.quarter) },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [chooseMethod, predictThreshold];
export const TASK_ORDER = ['8.D4-z1', '8.D4-z2', '8.D4-z3', '8.D4-z4', '8.D4-z5'];
