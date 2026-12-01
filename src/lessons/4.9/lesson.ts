/**
 * Lekcja 4.9 — Rodzina xoshiro/xoroshiro. Stan: numer fazy + prawdziwe lampki xoshiro256** (z ziarna) + stan xorshift32 +
 * dwa układy pierścienia (losowy i po skokach). Rachunki okresu i nakładania się nie zależą od ziarna (to temat lekcji).
 */
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DAY_S, DEFAULT_SEED_49, FARM_RATE, GENS, MACHINES, MUL_A, MUL_B, PIECE, RATE, ROT_A, ROT_S3, SHIFT_T, STREAM_JUMP, STREAM_RING, SUBSTEPS,
  UNIVERSE_YEARS, WORDS, WORD_BITS, exhaustLog10, exhaustYearsLog10, floorLog10, jumpRing, pairsLog10, randomRing, startWords, stepNo,
  wordHex, wordsFromHex, xoshiroStages, xs32Start, type GenKey, type Stage,
} from './model';
import { SUBSTEP_TEXT, farmXs64Text, fmtPairs, fmtTime, genTimeText, lampScene, pairsFormula, pairsScene, pieceFormula, periodText, pow10, pow2, rateText, ringsScene, sci, timeFormula, timeScene, universeText } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: 0 | 1 | 2 | 3 | 4;
  /** Cztery słowa stanu xoshiro256** (szesnastkowo) wyliczone z ziarna. */
  words: readonly string[];
  /** Stan xorshift32 (do rzędu dla skali). */
  xs32: number;
  /** Osiem początków kawałków w losowych miejscach (z nałożeniem) i po skokach. */
  ring: readonly number[];
  jumps: readonly number[];
}

const setup = (env: Env): State => ({
  phase: 0,
  words: startWords(env.seed).map(wordHex),
  xs32: xs32Start(env.seed),
  ring: randomRing(env.rng(STREAM_RING)),
  jumps: jumpRing(env.rng(STREAM_JUMP).float()),
});

const stageCache = new Map<string, Stage[]>();
export function stagesOf(words: readonly string[]): Stage[] {
  const key = words.join('');
  let st = stageCache.get(key);
  if (!st) {
    st = xoshiroStages(wordsFromHex(words));
    if (stageCache.size > 50) stageCache.clear();
    stageCache.set(key, st);
  }
  return st;
}

const N_SUB = SUBSTEPS.length;
const stateHeader = `xoshiro256**: ${fmtCount(WORDS, 'słowo', 'słowa', 'słów')} po ${fmtCount(WORD_BITS, 'lampka', 'lampki', 'lampek')}, razem ${fmtInt(WORDS * WORD_BITS)} lampek`;

function view(s: State): SceneSpec {
  if (s.phase === 0) return lampScene(stagesOf(s.words)[0], s.xs32, { header: stateHeader, caption: 'Każda lampka to jeden bit: świeci jedynka. Pomarańczowy rząd to cały stan xorshift32 — dla skali.' });
  if (s.phase === 1) return lampScene(stagesOf(s.words)[N_SUB], s.xs32, { header: 'stan po jednym kroku generatora', caption: 'Stan po jednym kroku: wiele lampek zmieniło się, bo każde słowo zmieszało się z innymi.' });
  if (s.phase === 2) return timeScene();
  if (s.phase === 3) return pairsScene();
  return ringsScene(s.ring, s.jumps);
}

// ───────────────────────────── predykcja przed krokiem 2 ─────────────────────────────
export const PREDICT_PERIOD = '4.9-p-okres';
const xs32Text = fmtTime(exhaustLog10(GENS.xs32.log2));
const predictPeriod: PredictTask = {
  kind: 'predykcja', id: PREDICT_PERIOD, title: 'po jakim czasie powtórzy się xorshift32',
  prompt: `Okres xorshift32 to ${periodText(GENS.xs32.log2)} liczb (${pow2(GENS.xs32.log2)} − 1, lekcja 4.8). Maszyna losuje ${rateText(RATE)} liczb na sekundę. **Po jakim czasie xorshift32 zacznie się powtarzać?**`,
  input: { type: 'choice', options: [{ id: 'sek', text: 'po kilku sekundach' }, { id: 'dni', text: 'po kilku dniach' }, { id: 'lata', text: 'po kilkuset latach' }, { id: 'nigdy', text: 'nigdy w praktyce' }] },
  hints: [
    'Policz, ile sekund zajmie wylosowanie całego okresu, i porównaj wynik z jednostkami czasu.',
    `Okres to około ${fmtNum(2 ** GENS.xs32.log2 / 1e9, 1)} miliarda liczb, a maszyna losuje miliard liczb w każdej sekundzie.`,
    `czas wyczerpania = okres / tempo = ${fmtInt(2 ** GENS.xs32.log2 - 1)} / ${fmtInt(RATE)} = ${xs32Text}`,
  ],
  explanation: `Okres dzielimy przez tempo losowania: ${fmtInt(2 ** GENS.xs32.log2 - 1)} / ${fmtInt(RATE)} = ${xs32Text}. Kilka miliardów brzmi dużo tylko do chwili, gdy podzielimy je przez tempo jednej maszyny.`,
  reveal: (answer) => {
    const a = String(answer);
    const verdict = a === 'sek' ? 'trafione' : 'daleko';
    const comment = a === 'sek'
      ? `Tak: ${fmtInt(2 ** GENS.xs32.log2 - 1)} / ${fmtInt(RATE)} = ${xs32Text}. Krótki okres kończy się, zanim test na dobre ruszy.`
      : a === 'nigdy'
        ? `To najczęstsza pomyłka: ${periodText(GENS.xs32.log2)} brzmi jak nieskończoność, ale maszyna zjada ${rateText(RATE)} liczb na sekundę, więc cały okres to ${xs32Text}.`
        : `Za długo: okres podzielony przez tempo daje ${xs32Text}. Dni i lata wychodzą dopiero przy okresach wielokrotnie dłuższych (krok ${stepNo('okres')} pokazuje, jakich).`;
    return { truthText: xs32Text, verdict, comment };
  },
  samples: { correct: 'sek', wrong: 'nigdy' },
};

// ───────────────────────────── kroki ─────────────────────────────
const ratioExp = floorLog10(10 ** exhaustYearsLog10(GENS.xor128.log2) / UNIVERSE_YEARS);
const farmN = fmtInt(MACHINES);
const lampsTotal = fmtInt(WORDS * WORD_BITS);

const steps: Array<Step<State>> = [
  {
    id: 'stan', title: 'Większy stan, ta sama cegiełka',
    what: `Na scenie stoi stan generatora z rodziny [[xoshiro]] (nazwa od „xor, shift, rotate”: XOR, przesunięcie i obrót), a dokładniej \`xoshiro256**\`: ${fmtCount(WORDS, 'słowo', 'słowa', 'słów')} s0, s1, s2, s3 po ${fmtCount(WORD_BITS, 'lampka', 'lampki', 'lampek')}, razem ${lampsTotal} lampek. Pomarańczowy rząd pod spodem to cały stan xorshift32 z lekcji 4.8, dla skali. Jeden krok generatora ma ${fmtCount(N_SUB, 'podkrok', 'podkroki', 'podkroków')}. Z s1 powstaje wyjście, czyli liczba oddana użytkownikowi: **wyjście = obróć(s1 × ${MUL_A}, ${ROT_A}) × ${MUL_B}**. Potem słowa mieszają się przez [[xor]], [[przesunięcie bitowe|przesunięcie]] (t = s1 << ${SHIFT_T}) i [[obrót bitowy|obrót]] (s3 obrócone o ${ROT_S3}). Mnożenie i obrót na wyjściu to [[mieszanie wyjścia]] (output scrambler): rachunek na liczbie oddawanej na zewnątrz, który ukrywa prostą budowę stanu.`,
    why: `To xorshift z lekcji 4.8 rozciągnięty na cztery słowa, z dodanym obrotem. Więcej lampek znaczy dłuższy okres (krok ${stepNo('okres')}). Mnożenie na wyjściu daje to, czego xorshiftowi brakowało: samo XOR i przesunięcia tylko przełączają lampki, a przy mnożeniu zmiana jednej lampki może zmienić każdą wyższą.`,
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 9,
      lead: `Przechodzimy przez ${fmtCount(N_SUB, 'podkrok', 'podkroki', 'podkroków')} jednego kroku generatora. Podświetlone rzędy biorą udział w bieżącym podkroku.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const k = Math.min(N_SUB, Math.floor(t * N_SUB) + 1);
        return lampScene(stagesOf(next.words)[k], next.xs32, {
          header: `podkrok ${k} z ${N_SUB}: ${SUBSTEP_TEXT[k - 1]}`, substep: k,
          caption: 'Strzałka pokazuje, które słowo wpływa na które; w rzędzie t jest tymczasowa kopia s1.',
        });
      },
    },
  },
  {
    id: 'okres', title: `Co znaczy „okres ${pow2(GENS.xor128.log2)}”`, predict: predictPeriod,
    what: `Dzielimy okres przez tempo losowania i dostajemy czas, po którym generator zacznie się powtarzać. xorshift32: ${fmtInt(2 ** GENS.xs32.log2 - 1)} / ${fmtInt(RATE)} = ${xs32Text}. xorshift64 wystarcza na ${genTimeText('xs64')}, xoroshiro128+ na ${genTimeText('xor128')}, czyli ponad ${pow10(ratioExp)} razy dłużej, niż istnieje wszechświat (${universeText()}). Czasy leżą na osi w [[skala logarytmiczna|skali logarytmicznej]]: każda kreska to ${pow10(10)} razy więcej niż poprzednia.`,
    why: `Okres ${pow2(GENS.xs32.log2)} znika w sekundy. Okres ${pow2(GENS.xs64.log2)} jedna maszyna zużyje dopiero po ${genTimeText('xs64')}, ale cała farma ciągnąca jeden ciąg (${rateText(FARM_RATE)} liczb na sekundę) zużyłaby go w ${farmXs64Text}. Od ${pow2(GENS.xor128.log2)} w górę nie wyczerpie go nikt. Prawdziwy kłopot z dużym okresem leży gdzie indziej (krok ${stepNo('nakladanie')}).`,
    formulas: () => (['xs32', 'xs64', 'xor128'] as GenKey[]).map((k) => timeFormula(k)),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'nakladanie', title: 'Nakładające się strumienie',
    what: `${farmN} maszyn startuje z losowych ziaren, więc każda zaczyna w losowym miejscu tego samego ciągu, i przez dobę bierze kawałek ${sci(Math.log10(PIECE), 2)} liczb (${rateText(RATE)} liczb na sekundę × ${fmtInt(DAY_S)} s). Dwa kawałki nakładają się, gdy ich początki leżą bliżej siebie niż długość kawałka. To [[nakładanie się strumieni]] (stream overlap): obie maszyny liczą na wspólnym odcinku ciągu, więc ich liczby nie są niezależne. Różnych par maszyn jest ${fmtInt((MACHINES * (MACHINES - 1)) / 2)}, a każda nakłada się z szansą 2 × długość kawałka / okres. To [[paradoks urodzin]] dla kawałków ciągu: małe szanse, ale bardzo wiele par. Dla xorshift64 spodziewana liczba par wynosi ≈ ${fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), GENS.xs64.log2))} (prawie na pewno któraś para się nakłada), a dla xoroshiro128+ ${fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), GENS.xor128.log2))}.`,
    why: `Przy okresie ${pow2(GENS.xs64.log2)} losowe ziarna na farmie to realne ryzyko, przy okresie ${pow2(GENS.xor128.log2)} żadne. Zostaje pytanie, jak siać ziarna, gdy okres jest mały (krok ${stepNo('odpowiedz')}).`,
    formulas: () => [pieceFormula(), pairsFormula('xs64'), pairsFormula('xor128'), pairsFormula('xos256')],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `xorshift32 wyczerpie się w ${xs32Text} na jednej maszynie. xorshift64 się nie wyczerpie, ale przy losowych ziarnach na ${farmN} maszynach spodziewamy się ${fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), GENS.xs64.log2))} nakładającej się pary w ciągu doby. Okres ${pow2(GENS.xor128.log2)} i ${pow2(GENS.xos256.log2)} jest w praktyce nieskończony. Na pierścieniu po lewej kawałki startują z losowych miejsc, po prawej każda maszyna dostaje miejsce po **skoku**: przesunięciu stanu o ustaloną, ogromną liczbę kroków naraz.`,
    why: `Bezpieczna farma to jeden generator z dużym okresem i skoki albo osobne strumienie wyprowadzone z jednego ziarna (\`SeedSequence.spawn\` w numpy, lekcja 4.20). Uwaga na jakość: xoroshiro128+ ma słabą najniższą lampkę. Wyjście to suma s0 + s1, a najniższa lampka sumy to XOR najniższych lampek obu słów (nie dostaje przeniesienia), więc sama jest prostym rejestrem przesuwnym; jak w lekcji 4.6, bierz z niego górne lampki, np. do ułamków od 0 do 1. Okres nie mówi nic o jakości liczb.`,
    formulas: () => [timeFormula('xs32'), pairsFormula('xs64')],
    apply: (s) => ({ ...s, phase: 4 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.9', title: 'Czy farma symulatorów może wyczerpać okres generatora?', part: 4, level: 'dodatek', requires: ['4.8'], defaultSeed: DEFAULT_SEED_49,
  question: `Nocny test obciążenia Areny chodzi na ${farmN} maszynach, a każda losuje ${rateText(RATE)} liczb na sekundę. Kolega proponuje xorshift32 („szybki”), ktoś inny xorshift64, a .NET (od wersji 6) i Julia (od wersji 1.7) losują domyślnie generatorami z rodziny [[xoshiro]] (generatory xoshiro i xoroshiro), z [[okres|okresem]] ${pow2(GENS.xor128.log2)} − 1 albo ${pow2(GENS.xos256.log2)} − 1. Czy któryś z tych okresów da się wyczerpać? I czy ${farmN} maszyn, każda z losowym [[ziarno|ziarnem]], może przez dobę liczyć na nachodzących na siebie kawałkach tego samego ciągu?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
