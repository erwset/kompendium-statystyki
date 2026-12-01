/**
 * Lekcja 4.20 — zadania: dobór generatora (główne), entropia ziarna z milisekund, kolizje 50 000 ziaren,
 * błędy w skrypcie symulacji, prawdziwe zdania o narzędziach.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { ChoiceTask, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  CLOCKS, N_TRAP, RATE_FAST, RATE_SLOW, SAMPLE_PCT, SEC_DAY, SEC_HOUR, SIM_PROCS,
  collisionChance, entropyBits, expectedCollisions, pairsOf, simulateDuplicates,
} from './model';
import { fmtBits, fmtChance, fmtDuration, fmtSig } from './scene';
import { collisionTrapDemo } from './traps';

// ───────────── 1. dobierz generator ─────────────

const z1: MethodTask = {
  kind: 'dobierz-metode', id: '4.20-z1', title: 'Generator do pięciu zastosowań',
  prompt: 'Wybierz generator do każdego z pięciu zastosowań w projekcie Stacji.',
  options: [
    { id: 'krypto', label: 'generator kryptograficzny (secrets, os.urandom, RandomNumberGenerator)' },
    { id: 'pcg', label: 'PCG64 lub xoshiro z zapisanym ziarnem i SeedSequence' },
    { id: 'skrot', label: 'skrót z solą (FARM_FINGERPRINT)' },
    { id: 'silnik', label: 'wbudowany generator silnika gry' },
    { id: 'rand', label: 'RAND() bez ziarna' },
  ],
  scenarios: [
    { id: 'tokeny', text: 'Tokeny sesji wydawane przez serwer logowania.', correct: 'krypto',
      why: 'Ktoś zyska na zgadnięciu tokenu. Przewidywalny generator (PCG, Mersenne Twister, ziarno z zegara) pozwala przejąć cudzą sesję.' },
    { id: 'symulacja', text: `Nocna symulacja obciążenia na ${fmtInt(SIM_PROCS)} procesach, którą trzeba odtworzyć co do liczby.`, correct: 'pcg',
      why: 'Jedno ziarno w logu odtwarza przebieg, a `spawn` daje niezależnych potomków. Z `RAND()` albo generatorem kryptograficznym przebiegu nie da się powtórzyć; z ziarnami z zegara procesy kolidują.' },
    { id: 'proba', text: `Stała próba ${SAMPLE_PCT}% graczy liczona w BigQuery.`, correct: 'skrot',
      why: 'Ten sam gracz zawsze trafia tak samo, bez tabeli przydziałów. `RAND()` dałby przy każdym zapytaniu inną próbę.' },
    { id: 'iskry', text: 'Rozrzut iskier w kliencie Unity.', correct: 'silnik',
      why: 'Liczy się szybkość, a nikt nie zyska na zgadnięciu iskry. Generator kryptograficzny tylko by spowolnił klatkę.' },
    { id: 'eksploracja', text: 'Jednorazowa podpróba tabeli zdarzeń do szybkiej eksploracji.', correct: 'rand',
      why: 'Powtarzalność nie jest potrzebna, więc wystarczy `RAND()`. Wynik zapisz, bo ponowne zapytanie da inną próbę. Skrót z solą też by zadziałał, ale to więcej pracy bez zysku.' },
  ],
  hints: [
    'Do każdego zastosowania zadaj dwa pytania: czy ktoś zyska na zgadnięciu i czy trzeba odtworzyć wynik.',
    'Tylko jedno zastosowanie ma kogoś, kto zyska na zgadnięciu. Tylko jedno potrzebuje przydziału stałego dla identyfikatora.',
    'Tokeny → kryptograficzny; symulacja → PCG64 + SeedSequence; próba graczy → skrót z solą; iskry → generator silnika; eksploracja → RAND().',
  ],
  explanation: 'Reguła: kto zyska na zgadnięciu → generator kryptograficzny; trzeba odtworzyć → zapisane ziarno i `spawn`; stały dla identyfikatora → skrót z solą; reszta → najprostszy szybki generator.',
  samples: {
    correct: { tokeny: 'krypto', symulacja: 'pcg', proba: 'skrot', iskry: 'silnik', eksploracja: 'rand' },
    wrong: { tokeny: 'pcg', symulacja: 'pcg', proba: 'rand', iskry: 'silnik', eksploracja: 'rand' },
  },
};

// ───────────── 2. entropia ziarna z milisekund w godzinie ─────────────

const PER_MS = CLOCKS.ms.perSec, Z2_COUNT = SEC_HOUR * PER_MS, Z2_BITS = entropyBits(Z2_COUNT);
const z2: NumericTask = {
  kind: 'liczbowe', id: '4.20-z2', title: 'Entropia ziarna z milisekund', unit: 'bitu',
  prompt: 'Ziarno generatora tokenów to milisekunda startu serwera. Atakujący wie, że serwer wystartował między 12:00 a 13:00. **Ile bitów entropii ma ziarno?** Podaj z jednym miejscem po przecinku.',
  answer: Z2_BITS, tolerance: 0.1, answerText: fmtBits(Z2_BITS),
  mistakes: [
    { value: entropyBits(SEC_DAY * PER_MS), message: 'To entropia dla całej doby. Atakujący zna godzinę startu, więc możliwości jest mniej.' },
    { value: entropyBits(SEC_HOUR), message: 'To wynik dla sekund. Ziarno to milisekunda, więc każda sekunda daje tysiąc możliwości.' },
    { value: Z2_COUNT, tolerance: 1, message: 'To liczba możliwych ziaren. Entropia to log₂ z tej liczby.' },
  ],
  hints: [
    'Policz najpierw, ile różnych ziaren jest możliwych w tej godzinie.',
    `${fmtInt(SEC_HOUR)} sekund × ${fmtInt(PER_MS)} milisekund w sekundzie: ${fmtInt(SEC_HOUR)} × ${fmtInt(PER_MS)} = ${fmtInt(Z2_COUNT)} możliwych ziaren.`,
    `entropia = log₂ ${fmtInt(Z2_COUNT)} ≈ ${fmtBits(Z2_BITS)}; przy miliardzie prób na sekundę przeszukanie trwa ${fmtDuration(Z2_COUNT / RATE_FAST)}.`,
  ],
  solution: [
    `liczba możliwych ziaren = sekundy w godzinie × milisekundy w sekundzie = ${fmtInt(SEC_HOUR)} × ${fmtInt(PER_MS)} = ${fmtInt(Z2_COUNT)}`,
    `entropia = log₂(liczba możliwych ziaren) = log₂ ${fmtInt(Z2_COUNT)} ≈ ${fmtBits(Z2_BITS)}`,
    `Przeszukanie: przy milionie prób na sekundę ${fmtDuration(Z2_COUNT / RATE_SLOW)}, przy miliardzie ${fmtDuration(Z2_COUNT / RATE_FAST)}.`,
  ],
  explanation: `Milisekundy zamiast sekund dodają tylko ok. ${fmtCount(Math.round(entropyBits(PER_MS)), 'bit', 'bity', 'bitów')}. Ziarno z zegara pozostaje do przeszukania w kilka sekund.`,
  samples: { correct: fmtFixed(Z2_BITS, 1), wrong: fmtFixed(entropyBits(SEC_DAY * PER_MS), 1) },
};

// ───────────── 3. predykcja: kolizje 50 000 ziaren ─────────────

const P50K = collisionChance(N_TRAP, 32);
const z3: PredictTask = {
  kind: 'predykcja', id: '4.20-z3', title: `Kolizja wśród ${fmtInt(N_TRAP)} ziaren`,
  prompt: `${fmtInt(N_TRAP)} procesów losuje ziarna 32-bitowe z dobrego źródła. **Jaka jest szansa, że co najmniej dwa dostaną to samo ziarno?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Kolizję tworzy para procesów. Ile jest par?',
    'Par jest ok. procesy × procesy / 2, a każda koliduje z szansą 1 na liczbę możliwych ziaren.',
    `${fmtInt(pairsOf(N_TRAP))} par / ${fmtInt(2 ** 32)} ≈ ${fmtSig(expectedCollisions(N_TRAP, 32))} spodziewanej kolizji; szansa ≈ 1 − e^(−${fmtSig(expectedCollisions(N_TRAP, 32))}) ≈ ${fmtChance(P50K)}.`,
  ],
  explanation: `Par procesów jest ok. ${fmtFixed(pairsOf(N_TRAP) / 1e9, 2)} miliarda, a każda para ma szansę 1 na ${fmtFixed(2 ** 32 / 1e9, 1)} miliarda. Razem daje to ok. ${fmtSig(expectedCollisions(N_TRAP, 32))} spodziewanej kolizji i szansę ok. ${fmtChance(P50K)}.`,
  reveal: (answer) => {
    const a = Number(answer), truthText = `ok. ${fmtChance(P50K)}`;
    if (a >= 20 && a <= 30) return { truthText, verdict: 'trafione', comment: 'Dobrze: liczy się liczba par, a nie procesów.' };
    if (a >= 10 && a <= 40) return { truthText, verdict: 'blisko', comment: `Kierunek dobry. Dokładnie: ${fmtSig(expectedCollisions(N_TRAP, 32))} spodziewanej kolizji daje ${fmtChance(P50K)}.` };
    return { truthText, verdict: 'daleko', comment: a < 10
      ? `Kusi, bo ${fmtInt(N_TRAP)} to mało przy ${fmtFixed(2 ** 32 / 1e9, 1)} miliarda ziaren. Ale par jest ok. ${fmtFixed(pairsOf(N_TRAP) / 1e9, 2)} miliarda — i to one się liczą.`
      : `Za dużo: spodziewana liczba kolizji to tylko ${fmtSig(expectedCollisions(N_TRAP, 32))}.` };
  },
  demo: {
    params: [],
    init: (env) => ({ n: N_TRAP, dup: simulateDuplicates(env, N_TRAP) }),
    view: collisionTrapDemo.view,
    readouts: collisionTrapDemo.readouts,
  },
  samples: { correct: 25, wrong: 0 },
};

// ───────────── 4. znajdź błąd w skrypcie ─────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '4.20-z4', title: 'Skrypt nocnej symulacji',
  prompt: 'Zaznacz fragmenty skryptu, które są błędne (całkiem albo częściowo).',
  context: `Skrypt uruchamia nocną symulację obciążenia na ${fmtInt(SIM_PROCS)} procesach. Przebieg ma się dać odtworzyć, a identyfikatory sesji testowych nie mogą być do zgadnięcia.`,
  segments: [
    { id: 'a', text: '`seed = int(time.time())` i zapis ziarna w logu.', isError: true,
      why: 'Zapis w logu jest dobry, ale ziarno z zegara już nie: dwa przebiegi w tej samej sekundzie dostaną to samo ziarno. Lepiej `SeedSequence().entropy` i zapis tej liczby.' },
    { id: 'b', text: '`ss = np.random.SeedSequence(seed); dzieci = ss.spawn(1000)`', isError: false,
      why: 'Poprawne: jedno ziarno, wymieszane i rozdzielone na niezależnych potomków.' },
    { id: 'c', text: 'Workery uruchamiane przez `multiprocessing` (klonowanie procesu) losują `np.random.rand()` z globalnego generatora.', isError: true,
      why: 'Każdy worker dziedziczy ten sam stan rodzica i losuje te same liczby. Trzeba przekazać każdemu własny `Generator` z `spawn`.' },
    { id: 'd', text: 'Identyfikatory sesji testowych: `random.getrandbits(64)`.', isError: true,
      why: 'To Mersenne Twister — z jego wyników da się przewidzieć następne (lekcja 4.10). Do identyfikatorów, których nie wolno zgadnąć: `secrets.randbits(64)` albo `uuid.uuid4()`.' },
  ],
  correctReasoning: 'Jedno ziarno z porządnego źródła (`SeedSequence().entropy`) zapisane w logu, potomkowie przez `spawn` przekazani do workerów, a do rzeczy, których nie wolno zgadnąć — generator kryptograficzny.',
  hints: [
    'Sprawdź każdy fragment dwoma pytaniami: czy da się odtworzyć przebieg i czy ktoś zgadnie identyfikator.',
    'Jeden fragment jest całkiem poprawny. Jeden jest poprawny tylko w połowie.',
    'Błędy: ziarno z zegara (a), globalny generator w sklonowanych workerach (c), Mersenne Twister do identyfikatorów (d).',
  ],
  explanation: 'Powtarzalność daje zapisane ziarno, niezależność — `spawn`, nieprzewidywalność — generator kryptograficzny. Skrypt myli te trzy rzeczy.',
  samples: { correct: ['a', 'c', 'd'], wrong: ['b'] },
};

// ───────────── 5. prawdziwe zdania o narzędziach ─────────────

const z5: ChoiceTask = {
  kind: 'wybor', id: '4.20-z5', title: 'Co robią narzędzia', multiple: true,
  prompt: 'Które zdania są prawdziwe? Zaznacz wszystkie.',
  options: [
    { id: 'a', text: '`RAND()` w BigQuery da tę samą próbę przy ponownym uruchomieniu zapytania.', correct: false,
      why: 'Kusi, bo to ta sama tabela. Ale `RAND()` nie ma ziarna: każde wykonanie losuje od nowa.' },
    { id: 'b', text: '`FARM_FINGERPRINT` jest powtarzalny, ale nie nadaje się do tajnych tokenów.', correct: true,
      why: 'Tak: ten sam napis daje zawsze ten sam skrót, a skrót niekryptograficzny z jawnego identyfikatora każdy może policzyć.' },
    { id: 'c', text: '`np.random.default_rng()` bez argumentu bierze ziarno z systemowego źródła entropii.', correct: true,
      why: 'Tak: bez ziarna `SeedSequence` pobiera entropię z systemu (jak `os.urandom`).' },
    { id: 'd', text: '`System.Random` z podanym ziarnem używa w .NET 6 tego samego algorytmu co bez ziarna.', correct: false,
      why: 'Kusi, bo to ta sama klasa. Ale z ziarnem działa stary algorytm Knutha, żeby stare programy dawały te same liczby; bez ziarna — xoshiro256**.' },
    { id: 'e', text: '`Unity.Mathematics.Random` przyjmie ziarno 0.', correct: false,
      why: 'Kusi, bo ziarno to „dowolna liczba”. Ale to xorshift, a xorshift ze stanem 0 stoi w miejscu (lekcja 4.8), więc ziarno 0 jest zabronione.' },
  ],
  hints: [
    'Przy każdym zdaniu zapytaj: czy narzędzie ma ziarno i czy jego wynik da się przewidzieć.',
    'Dwa zdania są prawdziwe.',
    'Prawdziwe: b (skrót jest powtarzalny i jawny) i c (default_rng bez ziarna sięga po entropię systemu).',
  ],
  explanation: '`RAND()` nie ma ziarna, `System.Random` z ziarnem to inny algorytm, a xorshift nie może startować od zera. Powtarzalny skrót i `default_rng()` z entropią systemu — to prawda.',
  samples: { correct: ['b', 'c'], wrong: ['a', 'b'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
