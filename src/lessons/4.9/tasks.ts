/**
 * Lekcja 4.9 — zadania: wykładnik czasu wyczerpania okresu całej farmy (liczbowe), ryzyko nakładania się strumieni na scenie
 * (predykcja), co wynika z okresu 2^256 − 1 (wybór wielokrotny).
 */
import { fmtInt } from '../../engine/format';
import type { ChoiceTask, Demo, NumericTask, PredictTask, Task } from '../../engine/types';
import { FARM_RATE, GENS, MACHINES, PIECE, RATE, YEAR_S, exhaustLog10, exhaustYearsLog10, floorLog10, log10Period, pairsLog10 } from './model';
import { DEFAULT_FARM, farmScene, fmtPairs, pow10, pow2, rateText, sci } from './scene';
import { initFarm, type SandboxState } from './sandbox';

const g128 = GENS.xor128.log2;
const sciP = (lg: number, d = 1): string => sci(lg, d);

// ───────────────────────────── 1. wykładnik czasu ─────────────────────────────
const Z1_YEARS_LG = exhaustYearsLog10(g128, FARM_RATE);
const Z1_ANSWER = floorLog10(10 ** Z1_YEARS_LG);
const Z1_SECONDS_EXP = floorLog10(10 ** exhaustLog10(g128, FARM_RATE));
const Z1_ONE_MACHINE_EXP = floorLog10(10 ** exhaustYearsLog10(g128, RATE));
const Z1_PERIOD_EXP = floorLog10(10 ** log10Period(g128));
const z1: NumericTask = {
  kind: 'liczbowe', id: '4.9-z1', title: 'Wykładnik czasu wyczerpania okresu',
  prompt: `Cała farma (${rateText(FARM_RATE)} liczb na sekundę) liczy na xoroshiro128+ z okresem ${pow2(g128)} − 1, czyli około ${sciP(log10Period(g128))}. Po ilu latach wyczerpie okres? Podaj sam wykładnik: wynik to około 10 do potęgi … lat.`,
  answer: Z1_ANSWER, tolerance: 0.5, answerText: `${Z1_ANSWER} (około ${sciP(Z1_YEARS_LG)} lat)`,
  mistakes: [
    { value: Z1_SECONDS_EXP, message: 'To wykładnik czasu w sekundach. Brakuje zamiany sekund na lata.' },
    { value: Z1_ONE_MACHINE_EXP, message: 'To czas dla jednej maszyny. Cała farma losuje wielokrotnie szybciej.' },
    { value: Z1_PERIOD_EXP, message: 'To wykładnik samego okresu. Okres trzeba jeszcze podzielić przez tempo losowania i przez liczbę sekund w roku.' },
  ],
  hints: [
    'Czas = okres / tempo, a potem zamień sekundy na lata.',
    `${sciP(log10Period(g128))} / ${pow10(Math.round(Math.log10(FARM_RATE)))} = ${sciP(exhaustLog10(g128, FARM_RATE))} s, a rok to około ${sciP(Math.log10(YEAR_S))} s.`,
    `${sciP(exhaustLog10(g128, FARM_RATE))} / ${sciP(Math.log10(YEAR_S))} ≈ ${sciP(Z1_YEARS_LG)} lat, więc wykładnik to ${Z1_ANSWER}.`,
  ],
  solution: [
    `czas w sekundach = okres / tempo = ${sciP(log10Period(g128))} / ${pow10(Math.round(Math.log10(FARM_RATE)))} = ${sciP(exhaustLog10(g128, FARM_RATE))} s`,
    `czas w latach = czas w sekundach / sekundy w roku = ${sciP(exhaustLog10(g128, FARM_RATE))} / ${sciP(Math.log10(YEAR_S))} ≈ ${sciP(Z1_YEARS_LG)} lat, czyli wykładnik ${Z1_ANSWER}`,
  ],
  explanation: `Nawet cała farma potrzebowałaby około ${sciP(Z1_YEARS_LG)} lat, a wszechświat ma ich około ${sciP(Math.log10(1.38e10), 2)}. Okresu ${pow2(g128)} nikt nie wyczerpie.`,
  samples: { correct: String(Z1_ANSWER), wrong: String(Z1_SECONDS_EXP) },
};

// ───────────────────────────── 2. predykcja: ryzyko nakładania ─────────────────────────────
const g64 = GENS.xs64.log2;
const Z2_LG = pairsLog10(MACHINES, Math.log10(PIECE), g64);
const Z2_LG_128 = pairsLog10(MACHINES, Math.log10(PIECE), g128);
const demoZ2: Demo<SandboxState> = {
  params: [],
  init: (env) => initFarm(DEFAULT_FARM, 'xs64', 'los', env),
  view: (s) => farmScene({ sim: s.sim, mode: 'los', reveal: false, title: 'losowe miejsca startu', layout: { cx: 0, cy: -0.4, R: 4.3, zoomX: 0, zoomY: 0 } }),
};
const z2: PredictTask = {
  kind: 'predykcja', id: '4.9-z2', title: 'Ryzyko nakładania się strumieni',
  prompt: `${fmtInt(MACHINES)} maszyn, każda z losowym ziarnem, losuje przez dobę po ${rateText(RATE)} liczb na sekundę na generatorze o okresie ${pow2(g64)}. Punkty na scenie to miejsca startu maszyn na pierścieniu okresu. **Jak duże jest ryzyko, że wśród nich jakieś dwie maszyny nałożą swoje kawałki ciągu?**`,
  input: { type: 'choice', options: [
    { id: 'zero', text: 'praktycznie zerowe (poniżej jednej miliardowej)' },
    { id: 'male', text: 'małe (około 1%)' },
    { id: 'spore', text: 'spore (około 50%)' },
    { id: 'pewne', text: 'prawie pewne (spodziewamy się kilku par)' },
  ] },
  hints: [
    'Policz, ile jest par maszyn i jak długi kawałek zjada każda maszyna, a nie tylko jak duży jest okres.',
    'Szansa nałożenia dla jednej pary to 2 × długość kawałka / okres, a par jest prawie pół miliona.',
    `spodziewana liczba par = ${fmtInt(MACHINES)} × (${fmtInt(MACHINES)} − 1) × ${sciP(Math.log10(PIECE), 2)} / ${sciP(log10Period(g64), 3)} = ${fmtPairs(Z2_LG)}`,
  ],
  explanation: `Każda maszyna zjada ${sciP(Math.log10(PIECE), 2)} liczb, a różnych par maszyn jest ${fmtInt((MACHINES * (MACHINES - 1)) / 2)}: iloczyn przegania okres. Przy okresie ${pow2(g128)} ten sam rachunek daje ${fmtPairs(Z2_LG_128)}.`,
  demo: demoZ2,
  reveal: (answer, state) => {
    const a = String(answer), sim = (state as SandboxState).sim;
    const verdict = a === 'pewne' ? 'trafione' : a === 'spore' ? 'blisko' : 'daleko';
    const lead = a === 'zero' ? `To najczęstsza pomyłka: ${pow2(g64)} brzmi jak nieskończoność. ` : '';
    return {
      truthText: `prawie pewne: spodziewana liczba par ≈ ${fmtPairs(Z2_LG)}`,
      verdict,
      comment: `${lead}Spodziewana liczba nakładających się par to ${fmtInt(MACHINES)} × (${fmtInt(MACHINES)} − 1) × ${sciP(Math.log10(PIECE), 2)} / ${sciP(log10Period(g64), 3)} ≈ ${fmtPairs(Z2_LG)}, więc prawie na pewno któraś para się nakłada. Liczba nakładających się par w tym losowaniu: ${fmtInt(sim.pairs)}. Przy okresie ${pow2(g128)} ten sam rachunek daje ${fmtPairs(Z2_LG_128)}.`,
    };
  },
  samples: { correct: 'pewne', wrong: 'zero' },
};

// ───────────────────────────── 3. co wynika z okresu 2^256 − 1 ─────────────────────────────
const g256 = GENS.xos256.log2;
const z3: ChoiceTask = {
  kind: 'wybor', id: '4.9-z3', title: `Co wynika z okresu ${pow2(g256)} − 1`, multiple: true,
  prompt: `Co wynika z tego, że xoshiro256** ma okres ${pow2(g256)} − 1? Zaznacz wszystkie prawdziwe odpowiedzi.`,
  options: [
    { id: 'a', text: 'w praktyce nigdy się nie powtórzy', correct: true, why: `Tak: przy ${rateText(RATE)} liczb na sekundę okres starcza na około ${sciP(exhaustYearsLog10(g256))} lat.` },
    { id: 'b', text: 'jego liczby przejdą każdy test losowości', correct: false, why: 'Kusi, bo „ogromny” brzmi jak „doskonały”. Ale okres i jakość to osobne cechy: okres mówi, kiedy ciąg się powtórzy, a nie jak dobre są liczby (pułapka o okresie i jakości).' },
    { id: 'c', text: `${fmtInt(MACHINES)} maszyn z losowymi ziarnami praktycznie nie trafi na wspólne kawałki`, correct: true, why: `Tak: spodziewana liczba nakładających się par to ${fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), g256))}.` },
    { id: 'd', text: 'nie da się przewidzieć następnej liczby', correct: false, why: 'Kusi, bo stan jest duży. Ale przepis jest jawny: kto pozna stan, liczy dalej. Do ochrony przed przewidywaniem służą generatory kryptograficzne (lekcja 4.20).' },
    { id: 'e', text: 'ziarno 0 jest bezpieczne', correct: false, why: 'Kusi, bo „dowolne ziarno” brzmi jak „każde”. Ale stan złożony z samych zer jest martwy (jak w lekcji 4.8), więc ziarno przechodzi najpierw przez SplitMix64.' },
  ],
  hints: [
    'Okres mówi tylko, kiedy ciąg się powtórzy; nie mówi nic o jakości ani o bezpieczeństwie.',
    'Dwie odpowiedzi dotyczą samego okresu: czy da się go wyczerpać i czy kawałki maszyn się nałożą. Pozostałe trzy to cechy, których okres nie daje.',
    `Prawdziwe: okresu nie da się wyczerpać (około ${sciP(exhaustYearsLog10(g256))} lat) i farma nie trafi na wspólne kawałki (${fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), g256))} pary). Fałszywe: jakość testów, nieprzewidywalność i bezpieczne ziarno 0.`,
  ],
  explanation: 'Okres ma dwie konsekwencje: nie da się go wyczerpać i losowe ziarna na farmie nie dadzą wspólnych kawałków. Jakość liczb, odporność na przewidywanie i obsługa ziarna 0 to osobne sprawy.',
  samples: { correct: ['a', 'c'], wrong: ['b'] },
};

export const tasks: Task[] = [z1, z2, z3];
