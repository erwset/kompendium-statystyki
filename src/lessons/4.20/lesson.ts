/**
 * Lekcja 4.20 — Losowość w praktyce: który generator do tokenów, który do symulacji, a który do próby w BigQuery.
 * Kroki: dwa wymagania → entropia ziarna z zegara → kolizje ziaren → zależne strumienie → narzędzia → odpowiedź.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CLOCKS, CRYPTO_SEED_BITS, DEFAULT_SEED_X, FAN, MT_WORDS, N_BIG, N_STEP, RATE_SLOW, SAMPLE_PCT, SEC_DAY, SIM_PROCS, WINDOWS,
  clockOf, collisionChance, entropyBits, fanTapes, procsFor50, roundThousands, runSeed, seedCount,
  stepNo, windowOf, type ClockId, type WindowId,
} from './model';
import {
  CLOCK_PARAMS, collisionFormulas, collisionScene, entropyFormulas, entropyScene, fanScene, fmtBits, fmtChance, fmtDuration, mapCards, mapScene, toolsScene,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  clock: ClockId;
  win: WindowId;
  /** Ziarno przebiegu i taśmy (krok 4). */
  fan: { seed: number; spawn: number[][]; klon: number[][] } | null;
}

const SEC_DAY_BITS = entropyBits(SEC_DAY);
const N50_32 = roundThousands(procsFor50(32));

const setup = (_env: Env): State => ({ phase: 0, clock: 's', win: 'd', fan: null });

export function view(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return mapScene(mapCards('none', SEC_DAY_BITS), 'Mapa wyboru: dwa pytania i osobna kolumna na przydział stały dla gracza.');
    case 1: return mapScene(mapCards('start', SEC_DAY_BITS), 'Testy zdane to nie to samo co „nie do przewidzenia”.');
    case 2: return entropyScene(s.clock, s.win, RATE_SLOW);
    case 3: return collisionScene({
      dmin: 2, dmax: 6, curves: [32, 64], show50: 32,
      marks: [{ key: 'm1', n: N_STEP, bits: 32, text: fmtChance(collisionChance(N_STEP, 32)) }, { key: 'm2', n: N_BIG, bits: 32, text: fmtChance(collisionChance(N_BIG, 32)) }],
      caption: 'Pomarańczowa krzywa: ziarna 32-bitowe. Niebieska, przy samej osi: ziarna 64-bitowe.',
    });
    case 4: {
      const f = s.fan!;
      return fanScene([
        { prefix: 'lewy', cx: -3.8, mode: 'spawn', tapes: f.spawn, title: `jedno ziarno → mieszanie → ${FAN} potomków`, subtitle: `ziarno przebiegu: ${fmtInt(f.seed)}` },
        { prefix: 'prawy', cx: 4.3, mode: 'klon', tapes: f.klon, title: `${FAN} sklonowanych procesów`, subtitle: 'fork: kopia stanu rodzica' },
      ], 'Każdy wiersz to taśma liczb 0–99 jednego procesu.');
    }
    case 5: return toolsScene();
    default: return mapScene(mapCards('full', SEC_DAY_BITS), 'Niebieskie: dobry wybór. Pomarańczowe: ziarno z zegara. Kolor akcentu: generator kryptograficzny.');
  }
}

// ───────────── predykcje ─────────────

export const PREDICT_TOKENS = '4.20-p-tokeny';
export const PREDICT_N50 = '4.20-p-n50';

const predictTokens: PredictTask = {
  kind: 'predykcja', id: PREDICT_TOKENS, title: 'PCG32 na tokeny',
  prompt: '[[pcg|PCG32]] przechodzi BigCrush, najostrzejszą baterię testów generatorów. **Czy nadaje się do wydawania tokenów logowania?**',
  input: { type: 'choice', options: [{ id: 'tak', text: 'tak' }, { id: 'nie', text: 'nie' }] },
  hints: [
    'Pomyśl, co sprawdza test generatora, a czego chce atakujący.',
    'Testy oglądają rozkład liczb. Atakujący chce znać następny token.',
    'PCG32 ma prosty, znany przepis; z kilku wyników da się odtworzyć stan, a z niego wszystkie następne tokeny. Zatem: nie.',
  ],
  explanation: 'Testy sprawdzają, czy liczby wyglądają losowo. Nie sprawdzają, czy ktoś odtworzy stan generatora z kilku wyników.',
  reveal: (answer) => answer === 'nie'
    ? { truthText: 'nie', verdict: 'trafione', comment: 'Testy badają wygląd liczb, a tokenom potrzebna jest nieprzewidywalność. Stan PCG da się odtworzyć z niewielu wyników.' }
    : { truthText: 'nie', verdict: 'daleko', comment: 'Kusi, bo zdał najostrzejsze testy. Ale testy badają wygląd liczb, a nie to, czy z kilku tokenów da się wyliczyć następny — w PCG się da.' },
  samples: { correct: 'nie', wrong: 'tak' },
};

const N50_SMALL = N50_32 / 100, HALF_SPACE = 2 ** 31;
const predictN50: PredictTask = {
  kind: 'predykcja', id: PREDICT_N50, title: 'ile procesów do 50%',
  prompt: `Każdy proces losuje ziarno 32-bitowe z dobrego źródła (${fmtInt(2 ** 32)} możliwości). **Ile procesów wystarczy, żeby szansa, że dwa dostaną to samo ziarno, przekroczyła 50%?**`,
  input: { type: 'choice', options: [
    { id: 'malo', text: `ok. ${fmtInt(N50_SMALL)}` },
    { id: 'dobrze', text: `ok. ${fmtInt(N50_32)}` },
    { id: 'polowa', text: `ok. ${fmtFixed(HALF_SPACE / 1e9, 1)} miliarda` },
  ] },
  hints: [
    'Kolizja to sprawa pary procesów, nie jednego procesu.',
    'Par jest mniej więcej tyle, ile procesy × procesy / 2. Szansa przekracza 50%, gdy spodziewana liczba kolizji (pary / liczba ziaren) dojdzie do ok. 0,69.',
    `Spodziewana liczba kolizji ≈ procesy × procesy / (2 × liczba ziaren). Wynik 0,69 daje procesy ≈ pierwiastek z (2 × 0,69 × ${fmtInt(2 ** 32)}) ≈ ${fmtInt(N50_32)}.`,
  ],
  explanation: `Liczba par rośnie jak kwadrat liczby procesów, więc 50% wypada przy ok. ${fmtInt(N50_32)} procesach — to paradoks urodzin.`,
  reveal: (answer) => {
    const truthText = `ok. ${fmtInt(N50_32)}`;
    if (answer === 'dobrze') return { truthText, verdict: 'trafione', comment: 'Tak. Liczy się liczba par, a nie procesów.' };
    if (answer === 'polowa') return { truthText, verdict: 'daleko', comment: 'Kusi, bo „połowa możliwych ziaren”. Ale kolizję tworzy każda para procesów, a par jest dużo więcej niż procesów.' };
    return { truthText, verdict: 'daleko', comment: `Za mało: przy ${fmtInt(N50_SMALL)} procesach szansa wynosi ${fmtChance(collisionChance(N50_SMALL, 32))}.` };
  },
  samples: { correct: 'dobrze', wrong: 'polowa' },
};

// ───────────── kroki ─────────────

const steps: Array<Step<State>> = [
  {
    id: 'wymagania', title: 'Dwa różne wymagania', predict: predictTokens,
    what: `[[mersenne twister|Mersenne Twister]] z lekcji 4.10 przechodzi prawie wszystkie testy z lekcji 4.19. Mimo to z ${fmtInt(MT_WORDS)} kolejnych identyfikatorów da się odtworzyć jego stan i [[przewidywalność|przewidzieć]] wszystkie następne.

Mapa stawia dwa pytania: czy ktoś zyska na zgadnięciu następnej liczby i czy trzeba odtworzyć przebieg. Do kolumny „tak, ktoś zyska” potrzebny jest [[generator kryptograficzny]] (cryptographically secure PRNG, CSPRNG): generator, którego następnej ani poprzedniej liczby nie da się praktycznie wyliczyć nawet ze wszystkich dotychczasowych wyników. Jego mieszanie jest tak silne, że odwrócenie wymagałoby złamania szyfru.`,
    why: `„Wygląda losowo” (wystarcza symulacjom) i „nie do przewidzenia” (potrzebne bezpieczeństwu) to dwa różne sprawdziany. W kroku ${stepNo('entropia')} policzymy, ile niepewności daje ziarno z zegara.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'entropia', title: 'Entropia ziarna', controls: ['zegar', 'okno'],
    what: (s) => {
      const sec = WINDOWS[s.win].sec, per = CLOCKS[s.clock].perSec, n = seedCount(s.clock, s.win);
      return `Ziarno to numer ${CLOCKS[s.clock].gen} startu serwera liczony od początku ${WINDOWS[s.win].gen}, a atakujący zna ${WINDOWS[s.win].acc} startu. Liczba możliwych ziaren = sekundy w oknie × odczyty zegara na sekundę = ${fmtInt(sec)} × ${fmtInt(per)} = ${fmtInt(n)}.

[[entropia|Entropia]] (entropy) mówi, ile niepewności niesie wartość, liczona w [[bit|bitach]]: entropia = log₂(liczba równie możliwych wartości). log₂ odpowiada na pytanie „ile razy trzeba podwoić 1, żeby dojść do tej liczby”. Tu: log₂ ${fmtInt(n)} ≈ ${fmtBits(entropyBits(n))}. Przy milionie prób na sekundę atakujący sprawdzi wszystkie ziarna w ${fmtDuration(n / RATE_SLOW)} i odtworzy każdy token.`;
    },
    why: `Zegar to bardzo słabe źródło niepewności: każdy bit więcej podwaja pracę atakującego, a \`secrets.randbits(${CRYPTO_SEED_BITS})\` daje ${fmtCount(CRYPTO_SEED_BITS, 'bit', 'bity', 'bitów')}. Prawdziwa niepewność pochodzi z szumu sprzętu (drgania zegara, przerwania, układy w procesorze). System operacyjny miesza go w puli entropii i udostępnia przez generator kryptograficzny (\`os.urandom\`, \`secrets\`).`,
    formulas: (s) => entropyFormulas(s.clock, s.win),
    apply: (s, env) => ({ ...s, phase: 2, clock: clockOf(env.params.zegar), win: windowOf(env.params.okno) }),
  },
  {
    id: 'kolizje', title: 'Kolizje ziaren w systemach równoległych', predict: predictN50,
    what: () => {
      const f = collisionFormulas(N_STEP, 32);
      return `${fmtCount(N_STEP, 'proces', 'procesy', 'procesów')} losuje ziarna 32-bitowe. Liczba par procesów = procesy × (procesy − 1) / 2 = ${fmtInt(N_STEP)} × ${fmtInt(N_STEP - 1)} / 2 = ${f[0].result.text}. Każda para ma to samo ziarno z szansą 1 na ${fmtInt(2 ** 32)}, więc spodziewana liczba kolizji = ${f[0].result.text} / ${fmtInt(2 ** 32)} = ${f[1].result.text}.

Szansa co najmniej jednej [[kolizja|kolizji]] ≈ 1 − e^(−spodziewana liczba kolizji) = 1 − e^(−${f[1].result.text}) ≈ ${f[2].result.text}. Litera e to liczba ok. 2,718, podstawa [[logarytm naturalny|logarytmu naturalnego]]. Przy ${fmtCountCase(N_BIG, 'procesie', 'procesach')} szansa rośnie do ${fmtChance(collisionChance(N_BIG, 32))}, a 50% przekracza już przy ok. ${fmtCountCase(N50_32, 'procesie', 'procesach')}.`;
    },
    why: `Dwa procesy z tym samym ziarnem liczą identyczne „niezależne” wyniki, więc symulacja ma po cichu mniej danych, niż się wydaje. Liczba par rośnie jak kwadrat liczby procesów — to [[paradoks urodzin]] z lekcji 2.15. Ziarna 64-bitowe przy ${fmtCountCase(N_BIG, 'procesie', 'procesach')} dają szansę kolizji ${fmtChance(collisionChance(N_BIG, 64))}.`,
    formulas: () => collisionFormulas(N_STEP, 32),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'strumienie', title: 'Zależne strumienie i jak ich uniknąć',
    what: (s) => `Po lewej jedno [[ziarno]] przebiegu (w tym losowaniu ${fmtInt(s.fan!.seed)}) przechodzi przez mieszanie, które daje ${fmtCount(FAN, 'potomka', 'potomków', 'potomków')}: każdy proces dostaje własną taśmę liczb. Po prawej ${fmtCount(FAN, 'proces', 'procesy', 'procesów')} sklonowanych z rodzica: każdy dziedziczy ten sam stan generatora i losuje te same liczby.

Inne źródła zależnych strumieni: sąsiednie ziarna bez mieszania (lekcje 4.1 i 4.8), ziarno z zegara przy starcie w tej samej sekundzie (lekcja 4.1) i [[strumień generatora|strumienie generatora]] PCG o tym samym ziarnie, lekko skorelowane (lekcja 4.11).`,
    why: `Rozwiązanie łączy dwie rzeczy. Jedno ziarno zapisane w logu daje powtarzalność: z niego odtworzysz cały przebieg. Mieszanie (\`SeedSequence\` w numpy, [[splitmix|SplitMix]]) daje niezależność: każdy potomek (\`spawn\`) startuje z niepodobnego stanu. Zamiast potomków można użyć [[generator licznikowy|generatora licznikowego]] z kluczem = numer procesu (lekcja 4.12).`,
    apply: (s, env) => {
      const seed = runSeed(env);
      return { ...s, phase: 4, fan: { seed, spawn: fanTapes('spawn', seed), klon: fanTapes('klon', seed) } };
    },
  },
  {
    id: 'narzedzia', title: 'Co stoi w narzędziach',
    what: `Tabela zbiera generatory stojące za popularnymi nazwami w Pythonie, numpy, .NET, Unity i BigQuery. [[pcg|PCG]] i [[xoshiro]] dają liczbę w ok. 1 ns. Generator kryptograficzny systemu jest kilkadziesiąt razy wolniejszy, ale wciąż daje setki milionów bajtów na sekundę — za wolny tylko do bardzo dużych symulacji.`,
    why: 'Nazwa funkcji nie mówi, jaki generator działa w środku. `System.Random` z ziarnem i bez ziarna to dwa różne algorytmy, a `RAND()` w BigQuery nie da się powtórzyć.',
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `(1) Tokeny sesji — generator kryptograficzny (\`secrets.token_urlsafe\`). \`random\` z ziarnem z zegara to dziura: ${fmtBits(SEC_DAY_BITS)} — to jest groźne. (2) Nocna symulacja — PCG64 albo xoshiro z jednym zapisanym ziarnem i \`SeedSequence.spawn(${SIM_PROCS})\`. Ziarno z zegara nie grozi tu bezpieczeństwu, ale psuje wyniki: procesy startujące w tej samej sekundzie liczą to samo, a bez ziarna w logu przebiegu nie odtworzysz. (3) Stała próba ${SAMPLE_PCT}% graczy w BigQuery — [[skrót]] z [[sól|solą]] (\`FARM_FINGERPRINT\`, lekcja 4.12); \`random\` z zegara dawałby przy każdym przeliczeniu inną próbę, a to jest tylko niewygodne. (4) Iskry i kroki w Unity — wbudowany generator gry, bo nikt nie zyska na zgadnięciu iskry; ziarno z zegara tu nie szkodzi. (5) Jednorazowa podpróba — \`RAND()\` albo \`TABLESAMPLE\`. Powtarzalność nie jest potrzebna, ale wynik zapisz, bo drugi raz nie wyjdzie to samo (lekcja 5.21).`,
    why: 'Reguła na całą część 4: najpierw dwa pytania — kto zyska na zgadnięciu i czy trzeba odtworzyć przebieg. Przewidywalny generator tam, gdzie ktoś zyska na zgadnięciu, to dziura w bezpieczeństwie. W pozostałych polach zły wybór kosztuje powtarzalność albo niezależność wyników.',
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.20', title: 'Który generator do tokenów, który do symulacji, a który do próby w BigQuery?', part: 4, level: 'rdzeń', requires: ['4.11'],
  defaultSeed: DEFAULT_SEED_X,
  question: `W projekcie Stacji losowość pojawia się w pięciu miejscach: (1) tokeny sesji z serwera logowania; (2) nocna symulacja obciążenia na ${fmtInt(SIM_PROCS)} równoległych procesach, którą trzeba umieć odtworzyć co do liczby; (3) stała próba ${SAMPLE_PCT}% graczy liczona w BigQuery; (4) drobne efekty w kliencie Unity (rozrzut iskier, losowy dźwięk kroków); (5) jednorazowa podpróba tabeli zdarzeń do szybkiej eksploracji.

Wszędzie stoi \`random\` z Pythona z ziarnem równym czasowi startu w sekundach. **Co tu jest groźne, co tylko niewygodne i który generator wybrać do każdego zastosowania?**`,
  params: CLOCK_PARAMS, setup, steps, view: (s) => view(s), sandbox, traps, tasks, sheet,
};
export default lesson;
