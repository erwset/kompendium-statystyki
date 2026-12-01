/**
 * Lekcja 4.8 — Rejestr przesuwny i xorshift. Stan: numer fazy (ile kroków za nami) i drugi stan bazowy z kroku 5
 * (jedyny element zależny od ziarna). Wszystkie liczby kroków są stałe — to temat lekcji (deterministyczne generatory).
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { bitAt } from '../../stats/generators';
import {
  AV_BASE, AV_ALL, AV_STEPS, BOTS, D_FIVE, D_ONE, DEFAULT_SEED_48, EVEN_PAIRS, EXP_ARENA, GROUPS_FIVE, HALF, HALF_PAIRS, LFSR_CYCLE,
  LFSR_HISTORY, LFSR_PERIOD, LFSR_PRED_NAMED, LFSR_PRED_START, LFSR_PRED_TRUTH, LFSR_STATES, LFSR_TAP_VALUES, LFSR_VISITED, LFSR_W, MIX_K, MIX_MEAN,
  MIX_SUM, PAIRS, PATTERN_FIVE_LIT, SD_ARENA, SHIFTS, STATS_FIVE, STATS_NUM, STATS_ONE, STATS_SPLIT, TAPS, TOP_DIFF_PAIRS, TWO32, arenaZ, WORD, XS_FIRST, XS_PERIOD,
  XS_START, XS_SUBSTEPS, diffAfter, diffLamps, drawBase, fmixMean, lampMask, lampsVerdict, litLamps, pairsVerdict, stateVerdict, stepNo, stepsFor,
  topDiffBots, avTrace, type StepId,
} from './model';
import {
  chartScene, diagramScene, nibbles, patternScene, registerGhosts, registerScene, scatterScene, SC_BIG, topLampTable, wordScene,
  type PatternRow, type WordRow,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Drugi stan bazowy kroku 5 (null przed tym krokiem). */
  base: number | null;
}

const n = fmtInt;
const f2 = (v: number): string => fmtFixed(v, 2);
const bin = (x: number, w: number = LFSR_W): string => `\`${nibbles(x, w)}\``;

// ───────────────────────────── parametry ─────────────────────────────

const params: ParamDef[] = [
  { id: 'zero', label: 'Zacznij od ziarna 0', help: 'Rejestr startuje z samych zgaszonych lampek.', kind: 'toggle', default: false },
  { id: 'lamp', label: 'Która lampka ziarna się różni', kind: 'slider', default: 0, min: 0, max: WORD - 1, step: 1, format: (v) => n(v) },
  { id: 'avg', label: `Pokaż średnią po wszystkich ${WORD} lampkach`, kind: 'toggle', default: true },
];
const zeroOf = (env: Env): boolean => env.params.zero === true;
export const lampOf = (env: Env): number => Math.min(WORD - 1, Math.max(0, Math.round(Number(env.params.lamp ?? 0))));
const avgOf = (env: Env): boolean => env.params.avg !== false;
const otherSeed = (lamp: number): number => (AV_BASE ^ lampMask(lamp)) >>> 0;

// ───────────────────────────── obrazy faz ─────────────────────────────

const TAIL = LFSR_CYCLE.slice(LFSR_PERIOD - 10, LFSR_PERIOD + 1);
const ZERO_TAPE = new Array<number>(11).fill(0);
const FIRST_TAPE = [...LFSR_HISTORY, LFSR_PRED_TRUTH];

function wordRows(): WordRow[] {
  const [a, b, c] = SHIFTS, [s1, s2, s3] = XS_SUBSTEPS;
  return [
    { name: 'stan na początku', value: XS_START },
    { name: `kopia w lewo o ${n(a)}`, value: s1.shifted },
    { name: `stan po podkroku ${n(1)}`, value: s1.state, against: XS_START },
    { name: `kopia w prawo o ${n(b)}`, value: s2.shifted },
    { name: `stan po podkroku ${n(2)}`, value: s2.state, against: s1.state },
    { name: `kopia w lewo o ${n(c)}`, value: s3.shifted },
    { name: `stan po podkroku ${n(3)}`, value: s3.state, against: s2.state },
  ];
}
const WORD_CAPTION = 'Trzy podkroki na całym słowie: stan, kopia przesunięta, wynik XOR. Pomarańczowe lampki to te, które XOR przełączył.';

const patternRows = (): PatternRow[] => {
  const pick = [GROUPS_FIVE[0], GROUPS_FIVE[1], GROUPS_FIVE[GROUPS_FIVE.length - 3]];
  return pick.map((g) => ({ diff: g.diff, pairs: g.pairs, lampsChanged: Math.round(Math.log2(g.mask + 1)) }));
};

function view(s: State, env: Env): SceneSpec {
  const p = s.phase, lamp = lampOf(env);
  if (p === 0) return registerScene({ value: LFSR_PRED_START, tape: LFSR_HISTORY, tapeTitle: 'taśma: kolejne stany od jedynki', caption: `Rząd ośmiu lampek w stanie ${n(LFSR_PRED_START)}. Co krok: przesunięcie w prawo i nowa lampka z bramki XOR.` });
  if (p === 1) return registerScene({ value: LFSR_PRED_TRUTH, tape: FIRST_TAPE, tapeTitle: 'taśma: kolejne stany od jedynki', showNew: true, caption: 'Nowa lampka z lewej to XOR lampek-odczepów (niebieskie linie).' });
  if (p === 2) {
    return zeroOf(env)
      ? registerScene({ value: 0, tape: ZERO_TAPE, tapeTitle: 'taśma: stan po każdym kroku', dead: true, caption: 'Z samych zer XOR daje zero: rejestr stoi w miejscu.' })
      : registerScene({ value: 1, tape: TAIL, tapeTitle: 'taśma: ostatnie stany jednego obiegu', caption: `Po ${n(LFSR_PERIOD)} krokach rejestr wraca do stanu ${n(1)}.` });
  }
  if (p === 3) return wordScene(wordRows(), WORD_CAPTION, 7);
  if (p === 4) return diagramScene({ mode: 'states', a: avTrace(lamp) }, AV_STEPS + 1, 'Górny wiersz: stan A, dolny: stan B. Pomarańczowe lampki są różne; z prawej liczba różnych lampek i słupek.');
  if (p === 5) {
    if (avgOf(env)) return chartScene({ counts: AV_ALL.counts, mean: AV_ALL.mean, lamp, threshold: HALF, fmix: fmixMean(), strongK: MIX_K }, 'Szare linie: pojedyncze lampki. Niebieska: średnia po wszystkich lampkach. Pomarańczowa kropka: fmix32 po jednym wywołaniu.');
    return diagramScene({ mode: 'diff', a: avTrace(lamp), b: avTrace(lamp, s.base ?? AV_BASE) }, AV_STEPS + 1, 'Wzory różnic dla dwóch zupełnie różnych stanów bazowych: wiersz A i wiersz B są takie same.');
  }
  if (p === 6) return patternScene(patternRows(), `Wzór różnic po ${n(stepsFor(D_FIVE))} krokach dla trzech układów zmienionych lampek (ramka: najwyższa lampka).`, [topLampTable(STATS_FIVE)]);
  return scatterScene(
    [{ stats: STATS_NUM, color: 'orange', name: 'ziarno = numer bota' }, { stats: STATS_SPLIT, color: 'blue', name: 'ziarno = SplitMix(numer bota)' }], SC_BIG,
    'Każdy punkt to jeden bot. Pomarańczowe: wszystkie przy zerze. Niebieskie: rozsiane. Tabela: trzy sposoby siania i dwa sprawdziany.',
    [summaryTable()],
  );
}

function summaryTable(): NonNullable<SceneSpec['overlays']>[number] {
  const rows: Array<[string, typeof STATS_NUM]> = [
    ['ziarno = numer', STATS_NUM], [`numer, ${n(D_ONE)} liczba odrzucona`, STATS_ONE], [`numer, ${n(D_FIVE)} liczb odrzuconych`, STATS_FIVE], ['ziarno = SplitMix(numer)', STATS_SPLIT],
  ];
  return {
    kind: 'table', id: 'podsumowanie', title: 'Dwa sprawdziany trzech sposobów siania', placement: 'bottom',
    columns: ['', `boty w Arenie (z ${n(BOTS)})`, `ta sama najwyższa lampka (z ${n(PAIRS)} par)`],
    rows: rows.map(([h, st]) => ({ header: h, cells: [{ text: n(st.arena) }, { text: n(st.same), strong: st === STATS_FIVE || st === STATS_SPLIT }] })),
  };
}

// ───────────────────────────── animacje ─────────────────────────────

function regFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1 || t > 0.88) return view(next, env);
  if (t < 0.12) return view(prev, env);
  return registerScene({
    value: LFSR_PRED_START, tape: LFSR_HISTORY, tapeTitle: 'taśma: kolejne stany od jedynki', blank: true, ghosts: registerGhosts(LFSR_PRED_START, phase(t, 0.15, 0.85)),
    caption: 'Lampki ruszają w prawo, nowa lampka z bramki XOR wchodzi z lewej.',
  });
}
function periodFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1 || zeroOf(env)) return view(next, env);
  const i = Math.min(LFSR_PERIOD - 1, Math.floor(t * LFSR_PERIOD));
  return registerScene({ value: LFSR_CYCLE[i], tape: LFSR_CYCLE.slice(Math.max(0, i - 10), i + 1), tapeTitle: 'taśma: kolejne stany od jedynki', caption: `Krok ${n(i)} z ${n(LFSR_PERIOD)}.` });
}
function wordFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return wordScene(wordRows(), WORD_CAPTION, 1 + Math.floor(t * 6));
}
function avalancheFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  return diagramScene({ mode: 'states', a: avTrace(lampOf(env)) }, t * (AV_STEPS + 1), 'Diagram rośnie wiersz po wierszu: kolejne kroki xorshift32.');
}
function pairsFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const rows = patternRows();
  return patternScene(rows, 'Zliczamy pary sąsiednich botów według najwyższej lampki obu liczb.', [topLampTable(STATS_FIVE, phase(t, 0.35, 1))], 1 + Math.floor(Math.min(0.999, phase(t, 0, 0.45)) * (rows.length)));
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: n(value), tag });
const litWeights = (x: number): number[] => Array.from({ length: LFSR_W }, (_, i) => LFSR_W - 1 - i).filter((b) => bitAt(x, b) === 1).map((b) => 2 ** b);

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_REGISTER = '4.8-p-rejestr';
export const PREDICT_ONE_STEP = '4.8-p-jeden-krok';
export const PREDICT_PAIRS = '4.8-p-pary';
const stepLink = (id: StepId): string => n(stepNo(id));
const tapList = fmtList(TAPS.map(n));
const sumText = (v: number): string => litWeights(v).map(n).join(' + ');
const predictRegister: PredictTask = {
  kind: 'predykcja', id: PREDICT_REGISTER, title: 'jeden krok rzędu lampek',
  prompt: `Rząd ${n(LFSR_W)} lampek ma stan ${bin(LFSR_PRED_START)} (${n(LFSR_PRED_START)}). Jeden krok: wszystkie lampki przesuwają się o jedno miejsce w prawo, lampka z prawego końca wypada, a z lewej wchodzi nowa lampka. Nowa lampka powstaje z lampek ${tapList} (numerujemy od prawej, od 0): liczymy ich XOR po kolei, wynik świeci, gdy świeci nieparzyście wiele z nich. **Jaki stan będzie po jednym kroku?** Wpisz liczbę od 0 do ${n(LFSR_STATES - 1)}.`,
  input: { type: 'number', min: 0, max: LFSR_STATES - 1, step: 1 },
  hints: [
    'Najpierw ustal, które z lampek-odczepów świecą. Dopiero potem przesuń cały rząd.',
    `Lampki ${tapList} w stanie ${bin(LFSR_PRED_START)} mają wartości ${LFSR_TAP_VALUES.map(n).join(', ')}. Z nich liczysz nową lampkę.`,
    `nowa lampka = ${LFSR_TAP_VALUES.map(n).join(' XOR ')} = ${n(LFSR_TAP_VALUES.reduce((a, b) => a ^ b, 0))}; reszta rzędu przesunięta w prawo daje ${bin(LFSR_PRED_START >>> 1)}, a z lewej wchodzi ${n(LFSR_PRED_TRUTH >>> 7)}: ${bin(LFSR_PRED_TRUTH)} = ${sumText(LFSR_PRED_TRUTH)} = ${n(LFSR_PRED_TRUTH)}`,
  ],
  explanation: `Nowa lampka to ${LFSR_TAP_VALUES.map(n).join(' XOR ')} = ${n(LFSR_TAP_VALUES.reduce((a, b) => a ^ b, 0))}. Reszta rzędu przesuwa się w prawo, z lewej wchodzi nowa lampka: ${bin(LFSR_PRED_TRUTH)}, czyli ${n(LFSR_PRED_TRUTH)}.`,
  reveal: (answer) => {
    const a = Number(answer), verdict = stateVerdict(a, LFSR_PRED_TRUTH, LFSR_PRED_NAMED);
    const comment = a === LFSR_PRED_NAMED[0] ? 'To samo przesunięcie, bez nowej lampki. Z lewej zawsze wchodzi nowa lampka, a tu świeci jedna z lampek-odczepów, więc nowa lampka też.'
      : a === LFSR_PRED_NAMED[1] ? 'Nowa lampka wchodzi z lewej, nie z prawej. Z prawej lampka wypada.'
      : verdict === 'trafione' ? `Dobrze: nowa lampka to ${LFSR_TAP_VALUES.map(n).join(' XOR ')} = ${n(LFSR_PRED_TRUTH >>> 7)}, a reszta przesunęła się w prawo.`
      : verdict === 'blisko' ? `Jedna lampka się nie zgadza. Po kroku jest ${bin(LFSR_PRED_TRUTH)}, czyli ${n(LFSR_PRED_TRUTH)}.`
      : `Po kroku jest ${bin(LFSR_PRED_TRUTH)}, czyli ${n(LFSR_PRED_TRUTH)}: przesunięty rząd i nowa lampka z lewej.`;
    return { truthText: `${n(LFSR_PRED_TRUTH)} (${nibbles(LFSR_PRED_TRUTH, LFSR_W)})`, verdict, comment };
  },
  samples: { correct: LFSR_PRED_TRUTH, wrong: LFSR_PRED_NAMED[0] },
};

const ONE_STEP = diffLamps(0, 1);
const SUB1 = litLamps(diffAfter(1, 0) ^ (1 << SHIFTS[0]));
const predictOneStep: PredictTask = {
  kind: 'predykcja', id: PREDICT_ONE_STEP, title: 'różnica po jednym kroku',
  prompt: `Dwa ziarna xorshift32, ${n(AV_BASE)} i ${n(AV_BASE + 1)}, różnią się jedną lampką (lampką 0). Oba generatory robią jeden krok. **Na ilu z ${n(WORD)} lampek będą się różnić ich stany po jednym kroku?** Wpisz liczbę od 0 do ${n(WORD)}.`,
  input: { type: 'number', min: 0, max: WORD, step: 1 },
  hints: [
    'Każdy podkrok kopiuje zmienioną lampkę w nowe miejsce. Pytanie, czy przy tym coś miesza się z resztą słowa.',
    `Śledź tylko lampki, którymi różnią się stany. Po pierwszym podkroku (przesunięcie w lewo o ${n(SHIFTS[0])}) jest ich ${n(SUB1.length)}: lampka 0 i lampka ${n(SHIFTS[0])}.`,
    `Podkrok 1: lampki ${fmtList([...SUB1].reverse().map(n))}; podkrok 2: przesunięcie w prawo o ${n(SHIFTS[1])} daje samo zero, nic się nie zmienia; podkrok 3: dochodzą dwie kopie przesunięte w lewo o ${n(SHIFTS[2])}. Razem ${n(SUB1.length)} + ${n(ONE_STEP.length - SUB1.length)} = ${n(ONE_STEP.length)}.`,
  ],
  explanation: `Po jednym kroku różnią się tylko lampki ${fmtList([...ONE_STEP].reverse().map(n))}, czyli ${n(ONE_STEP.length)}: każdy podkrok tylko kopiuje różnicę w nowe miejsca. Do połowy słowa (${n(HALF)}) daleko.`,
  reveal: (answer) => {
    const a = Number(answer), verdict = lampsVerdict(a, ONE_STEP.length, [HALF], 2);
    const comment = a === HALF ? 'To wynik idealnego mieszania, jakiego oczekuje się od funkcji z mnożeniami. Xorshift po jednym kroku zmienia tylko kilka lampek.'
      : verdict === 'trafione' ? `Dobrze: lampki ${fmtList([...ONE_STEP].reverse().map(n))}. Różnica tylko się skopiowała, nie rozlała.`
      : verdict === 'blisko' ? `Blisko, ale dokładnie ${n(ONE_STEP.length)}: lampki ${fmtList([...ONE_STEP].reverse().map(n))}.`
      : `Po jednym kroku różnią się tylko ${n(ONE_STEP.length)} lampki (${fmtList([...ONE_STEP].reverse().map(n))}). Lawina potrzebuje kilku kroków.`;
    return { truthText: `${n(ONE_STEP.length)} lampki`, verdict, comment };
  },
  samples: { correct: ONE_STEP.length, wrong: HALF },
};

const predictPairs: PredictTask = {
  kind: 'predykcja', id: PREDICT_PAIRS, title: 'sąsiedzi po odrzuceniu liczb',
  prompt: `Odrzucamy ${n(D_FIVE)} pierwszych liczb każdego bota; jego liczbą jest wynik po ${n(stepsFor(D_FIVE))} krokach xorshift32 z ziarnem równym numerowi bota. Bierzemy ${n(PAIRS)} par sąsiednich botów, n i n + 1, dla n od 1 do ${n(PAIRS)}. **W ilu parach najwyższa lampka (lampka ${n(WORD - 1)}) liczby obu botów jest taka sama?** Wpisz liczbę od 0 do ${n(PAIRS)}.`,
  input: { type: 'number', min: 0, max: PAIRS, step: 1 },
  hints: [
    'Zastanów się, czy liczby sąsiednich botów są od siebie niezależne. Od czego zależy ich różnica?',
    `Z kroku ${stepLink('mieszanie')}: różnica dwóch stanów po kroku zależy tylko od różnicy przed krokiem. Sąsiednie ziarna różnią się kilkoma najniższymi lampkami, więc ich różnica po kilku krokach to zawsze ten sam wzór.`,
    `Dla ${n(EVEN_PAIRS)} par (n parzyste) różni się sama lampka 0, a jej wzór po ${n(stepsFor(D_FIVE))} krokach ma najwyższą lampkę zgaszoną. Podobnie dla prawie wszystkich pozostałych; wyjątkiem są ${n(TOP_DIFF_PAIRS)} pary. ${n(PAIRS)} − ${n(TOP_DIFF_PAIRS)} = ${n(STATS_FIVE.same)}.`,
  ],
  explanation: `Taka sama najwyższa lampka jest u ${n(STATS_FIVE.same)} z ${n(PAIRS)} par: ${n(STATS_FIVE.table[0][0])} par ma obie zgaszone, ${n(STATS_FIVE.table[1][1])} obie zapalone. Niezależne boty dałyby ok. ${n(HALF_PAIRS)}.`,
  reveal: (answer) => {
    const a = Number(answer), verdict = pairsVerdict(a, STATS_FIVE.same);
    const comment = a >= HALF_PAIRS - 100 && a <= HALF_PAIRS + 100 ? `To rachunek dla niezależnych botów. Lampki sąsiednich botów są powiązane: ich różnica zależy tylko od różnicy ziaren, a ta jest prawie zawsze mała.`
      : verdict === 'trafione' ? `Dobrze. Lawina po ${n(stepsFor(D_FIVE))} krokach jest pełna, a sąsiedzi i tak mają wspólny wzór.`
      : verdict === 'blisko' ? 'Kierunek dobry: prawie wszystkie pary.'
      : 'Prawie wszystkie pary mają taką samą najwyższą lampkę: różnica sąsiednich ziaren przechodzi przez generator tym samym wzorem.';
    return { truthText: `${n(STATS_FIVE.same)} z ${n(PAIRS)}`, verdict, comment };
  },
  samples: { correct: STATS_FIVE.same, wrong: HALF_PAIRS },
};

// ───────────────────────────── kroki ─────────────────────────────

const tapsText = (): string => LFSR_TAP_VALUES.map(n).join(' XOR ');
const counts = (lamp: number): number[] => avTrace(lamp).counts;
const topBots = topDiffBots();

const steps: Array<Step<State>> = [
  {
    id: 'rejestr', title: 'Rejestr przesuwny', predict: predictRegister,
    what: `Rząd ${n(LFSR_W)} lampek ma stan ${bin(LFSR_PRED_START)}. Wszystkie lampki przesuwają się o jedno miejsce w prawo, lampka z prawego końca wypada. Nowa lampka z lewej powstaje w bramce XOR z lampek-odczepów ${tapList} (niebieskie linie): ${tapsText()} = ${n(LFSR_PRED_TRUTH >>> 7)}. Z przesuniętego rzędu ${bin(LFSR_PRED_START >>> 1)} i nowej lampki wychodzi ${bin(LFSR_PRED_TRUTH)}, czyli ${n(LFSR_PRED_TRUTH)}.\n\nTaki rząd lampek, w którym nową lampkę liczy XOR kilku starych, to [[rejestr przesuwny]] (linear feedback shift register, LFSR). Na taśmie leżą kolejne stany od jedynki: ${fmtList(FIRST_TAPE.map(n))}.`,
    why: `To najprostsza maszyna z lampek: stan to rząd lampek, przepis to „przesuń i dopisz XOR”. Od takiej maszyny wywodzi się generator z kroku ${stepLink('xorshift')}. W kroku ${stepLink('okres')} sprawdzimy, jak długo rejestr potrafi się nie powtarzać.`,
    formulas: () => [
      { result: { label: 'nowa lampka', value: LFSR_PRED_TRUTH >>> 7, text: n(LFSR_PRED_TRUTH >>> 7) }, expr: TAPS.flatMap((t, i): Array<string | FormulaTerm> => [...(i ? ['XOR'] : []), term(`lampka ${n(t)}`, LFSR_TAP_VALUES[i])]) },
      { result: { label: 'nowy stan', value: LFSR_PRED_TRUTH, text: n(LFSR_PRED_TRUTH) }, expr: litWeights(LFSR_PRED_TRUTH).flatMap((w, i): Array<string | FormulaTerm> => [...(i ? ['+'] : []), term(`waga lampki ${n(Math.log2(w))}`, w)]) },
    ],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 3, frame: regFrame, lead: `Lampki ${bin(LFSR_PRED_START)} ruszają w prawo, a bramka XOR zbiera lampki ${tapList}.` },
  },
  {
    id: 'okres', title: 'Okres i martwe zero', controls: ['zero'],
    what: (_s, env) => zeroOf(env)
      ? `Ziarno 0: wszystkie lampki zgaszone, więc wszystkie odczepy mają 0, a XOR samych zer to 0. Nowa lampka jest zgaszona i po przesunięciu znów same zera: stan 0 przechodzi sam w siebie. Taśma pokazuje w kółko to samo. Wyłącz przełącznik „Zacznij od ziarna 0”, żeby wrócić do obiegu od jedynki.`
      : `Puszczamy rejestr od stanu ${n(1)} i patrzymy na taśmę. Po ${n(LFSR_PERIOD)} krokach stan wraca do ${n(1)}, a po drodze rejestr odwiedza ${n(LFSR_VISITED)} różnych niezerowych stanów, czyli wszystkie. Tyle trwa [[okres]] (period): liczba kroków do powtórzenia. Ośmiu lampkom wolno ułożyć się na ${n(LFSR_STATES)} sposobów, a zera zakazane, więc okres = liczba stanów − 1 = ${n(LFSR_STATES)} − 1 = ${n(LFSR_PERIOD)}. To największy okres, jaki taki rejestr może mieć: obejmuje wszystkie stany oprócz zera. (W lekcji 4.4 [[pełny okres]] (full period) obejmował wszystkie stany; tu zero musi zostać poza obiegiem, bo stoi w miejscu.) Przełącznik „Zacznij od ziarna 0” pokazuje, co robi zero.`,
    why: `Generator zasiany zerem stałby w miejscu i zwracał w kółko zero, więc przy ziarnie 0 trzeba je podmienić. Ten sam rachunek na ${n(WORD)} lampkach da okres ponad cztery miliardy, co sprawdzimy w kroku ${stepLink('xorshift')}.`,
    formulas: () => [{ result: { label: 'okres', value: LFSR_PERIOD, text: n(LFSR_PERIOD) }, expr: [term('liczba stanów', LFSR_STATES), '−', term('stan zerowy', 1)] }],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 4, frame: periodFrame, lead: `Rejestr od stanu ${n(1)} robi krok za krokiem; taśma zapisuje kolejne stany.` },
  },
  {
    id: 'xorshift', title: 'xorshift32: całe słowo naraz',
    what: `Zamiast przesuwać o jedno miejsce, przesuwamy cały rząd ${n(WORD)} lampek naraz i nakładamy XOR-em kopię. Trzy podkroki od stanu ${n(XS_START)}: (1) stan XOR (stan przesunięty w lewo o ${n(SHIFTS[0])}): ${n(XS_START)} XOR ${n(XS_SUBSTEPS[0].shifted)} = ${n(XS_SUBSTEPS[0].state)}; (2) stan XOR (stan przesunięty w prawo o ${n(SHIFTS[1])}): ${n(XS_SUBSTEPS[0].state)} przesunięte w prawo o ${n(SHIFTS[1])} daje ${n(XS_SUBSTEPS[1].shifted)}, więc stan zostaje ${n(XS_SUBSTEPS[1].state)}; (3) stan XOR (stan przesunięty w lewo o ${n(SHIFTS[2])}): ${n(XS_SUBSTEPS[1].state)} XOR ${n(XS_SUBSTEPS[2].shifted)} = ${n(XS_SUBSTEPS[2].state)}.\n\nGenerator, którego przepis to kilka razy „stan XOR przesunięta kopia stanu”, to [[xorshift]] (xorshift). Ten, z przesunięciami ${fmtList(SHIFTS.map(n))}, ma ${fmtCount(WORD, 'lampkę', 'lampki', 'lampek')} i okres ${n(XS_PERIOD)}. Z ziaren ${fmtList(XS_FIRST.map((_, i) => n(i + 1)))} wychodzą pierwsze liczby ${fmtList(XS_FIRST.map(n))}.`,
    why: `Przesunięcie o wiele miejsc to jedno działanie procesora, więc całe mieszanie to kilka działań na liczbę. Stan nigdy nie jest zerem, a każdy niezerowy stan wypada raz. Zwróć uwagę, że pierwsze liczby małych ziaren są drobne wobec zakresu ${n(TWO32)}. W kroku ${stepLink('lawina')} zmierzymy, jak bardzo generator miesza.`,
    formulas: () => XS_SUBSTEPS.map((sub, i) => {
      const before = i === 0 ? XS_START : XS_SUBSTEPS[i - 1].state;
      return { result: { label: `stan po podkroku ${n(i + 1)}`, value: sub.state, text: n(sub.state) }, expr: [term('stan', before), 'XOR', term(`stan przesunięty o ${n(SHIFTS[i])}`, sub.shifted)] };
    }),
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 4, frame: wordFrame, lead: 'Trzy razy przesuwamy kopię słowa i nakładamy ją XOR-em.' },
  },
  {
    id: 'lawina', title: 'Lawina: jedna lampka ziarna', predict: predictOneStep, controls: ['lamp'],
    what: (_s, env) => {
      const lamp = lampOf(env), c = counts(lamp);
      return `Ziarno A to ${n(AV_BASE)}, ziarno B to ${n(otherSeed(lamp))}: różnią się jedną lampką, lampką ${n(lamp)}. Wiersze diagramu to kolejne kroki xorshift32 (krok 0 to same ziarna); lampki różne świecą na pomarańczowo, a z prawej stoi liczba różnych lampek. Po krokach 0 do ${n(AV_STEPS)} różnych lampek jest: ${c.map(n).join(', ')}.\n\nTak mierzy się [[lawina]] (avalanche effect): zmiana jednej lampki na wejściu powinna zmienić średnio połowę lampek wyniku, czyli ${n(HALF)} z ${n(WORD)} (kreska „połowa”). Suwak „Która lampka ziarna się różni” przestawia zmienioną lampkę.`;
    },
    why: (_s, env) => `To miara mieszania: długi okres o niej nic nie mówi, bo okres liczy stany, a nie sprawdza, jak szybko zmiana ziarna rozlewa się po liczbie. Tu po jednym kroku różnią się ${n(counts(lampOf(env))[1])} z ${n(WORD)} lampek. Czy po kilku krokach będzie pół słowa, zależy od zmienionej lampki: w kroku ${stepLink('mieszanie')} uśrednimy po wszystkich.`,
    formulas: (_s, env) => {
      const lamp = lampOf(env), lit = diffLamps(lamp, 1);
      return [{ result: { label: 'różnych lampek po 1 kroku', value: lit.length, text: n(lit.length) }, expr: [...lit].reverse().flatMap((l, i): Array<string | FormulaTerm> => [...(i ? ['+'] : []), term(`lampka ${n(l)} różna`, 1)]) }];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 4.5, frame: avalancheFrame, lead: (_s, env) => `Ziarna ${n(AV_BASE)} i ${n(otherSeed(lampOf(env)))} idą przez kolejne kroki, a diagram zapisuje, na ilu lampkach się różnią.` },
  },
  {
    id: 'mieszanie', title: 'Ile kroków do wymieszania?', controls: ['avg', 'lamp'],
    what: (s, env) => `Dla jednej lampki wynik zależy od tego, którą lampkę zmieniliśmy, więc liczymy średnią po wszystkich ${n(WORD)} możliwych zmienionych lampkach. Średnio różnych lampek po krokach 1 do ${n(MIX_K)}: ${AV_ALL.mean.slice(1, MIX_K + 1).map(f2).join('; ')}. Po ${n(MIX_K)} krokach średnia sięga ${f2(MIX_MEAN)}, blisko połowy słowa (${n(HALF)}); po ${n(MIX_K - 1)} krokach (${f2(AV_ALL.mean[MIX_K - 1])}) jeszcze nie.\n\nśrednio różnych lampek po ${n(MIX_K)} krokach = suma po ${n(WORD)} lampkach / liczba lampek = ${n(MIX_SUM)} / ${n(WORD)} = ${f2(MIX_MEAN)}\n\nDla porównania funkcja mieszająca fmix32 (lekcja 4.12) po jednym wywołaniu zmienia średnio ${fmtFixed(fmixMean(), 1)} z ${n(WORD)} lampek. ${avgOf(env)
      ? `Wyłącz przełącznik „Pokaż średnią po wszystkich ${n(WORD)} lampkach”: zobaczysz wzory różnic dla dwóch zupełnie różnych stanów, A = ${n(AV_BASE)} i B = ${n(s.base ?? AV_BASE)} (w tym losowaniu), z tą samą zmienioną lampką.`
      : `Wzory różnic dla stanów A = ${n(AV_BASE)} i B = ${n(s.base ?? AV_BASE)} (w tym losowaniu) są identyczne: po kroku różnica zależy tylko od różnicy przed krokiem, nie od samych stanów. Włącz przełącznik „Pokaż średnią po wszystkich ${n(WORD)} lampkach”, żeby wrócić do wykresu.`}`,
    why: `Xorshift miesza powoli i zawsze tak samo: dopiero po ${n(MIX_K)} krokach średnia zbliża się do połowy słowa, a funkcja z mnożeniami robi to w jednym wywołaniu. Średnia mówi jednak, ile lampek się zmienia, a nie które. Czy to wystarcza, żeby sąsiednie ziarna dawały niezależne liczby, sprawdzimy w kroku ${stepLink('sasiedzi')}.`,
    formulas: () => [{ result: { label: `średnio różnych lampek po ${n(MIX_K)} krokach`, value: MIX_MEAN, text: f2(MIX_MEAN) }, expr: [term(`suma po ${n(WORD)} lampkach`, MIX_SUM), '/', term('liczba lampek', WORD)] }],
    apply: (s, env) => ({ ...s, phase: 5, base: drawBase(env) }),
  },
  {
    id: 'sasiedzi', title: 'Czy odrzucenie liczb wystarczy?', predict: predictPairs,
    what: `Dla każdej pary botów n i n + 1 patrzymy na najwyższą lampkę liczby po ${n(stepsFor(D_FIVE))} krokach (${n(D_FIVE)} odrzuconych liczb i liczba użyta). Tabela zlicza ${n(PAIRS)} par: obie lampki zgaszone u ${n(STATS_FIVE.table[0][0])}, obie zapalone u ${n(STATS_FIVE.table[1][1])}, różne tylko u ${n(STATS_FIVE.table[0][1])} i ${n(STATS_FIVE.table[1][0])}. Taką samą lampkę ma ${n(STATS_FIVE.same)} z ${n(PAIRS)} par (przekątna); przy niezależnych botach spodziewalibyśmy się ok. ${n(HALF_PAIRS)}.\n\nDlaczego? Sąsiednie ziarna różnią się kilkoma najniższymi lampkami: ${n(EVEN_PAIRS)} par samą lampką 0, ${n(GROUPS_FIVE[1].pairs)} par lampkami 0 i 1, i tak dalej, razem ${n(GROUPS_FIVE.length)} układów. Różnica po kroku zależy tylko od różnicy przed krokiem, więc każdy układ daje po ${n(stepsFor(D_FIVE))} krokach zawsze ten sam wzór różnic (rzędy na scenie). Wzór po zmianie samej lampki 0 ma ${n(PATTERN_FIVE_LIT)} zapalonych lampek, ale najwyższa jest zgaszona, więc liczby obu botów mają ją taką samą. Inaczej jest tylko w ${n(TOP_DIFF_PAIRS)} parach, w których zmienia się osiem najniższych lampek (n = ${fmtList(topBots.map(n))}).`,
    why: 'Liczba różnych lampek (lawina) to za mało: liczy się też, czy wzór różnicy jest za każdym razem inny. W xorshift jest zawsze ten sam, zależny tylko od różnicy ziaren, więc sąsiednie boty zostają ze sobą powiązane. Samo odrzucanie liczb tego nie rozwiąże; wniosek zbierzemy w ostatnim kroku.',
    formulas: () => [{ result: { label: 'pary z tą samą najwyższą lampką', value: STATS_FIVE.same, text: n(STATS_FIVE.same) }, expr: [term('obie zgaszone', STATS_FIVE.table[0][0]), '+', term('obie zapalone', STATS_FIVE.table[1][1])] }],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: { duration: 3.5, frame: pairsFrame, lead: `Zliczamy pary sąsiednich botów po ${n(stepsFor(D_FIVE))} krokach generatora.` },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: małe ziarna i powiązani sąsiedzi',
    what: `Ziarna 1 do ${n(BOTS)} to małe liczby: zapalone są tylko lampki przy dole słowa. Jeden krok xorshift32 kopiuje je kilka miejsc w górę (${n(XS_START)} → ${n(XS_SUBSTEPS[0].state)} → ${n(XS_SUBSTEPS[2].state)}), więc pierwsza liczba też jest mała (${fmtList(XS_FIRST.map(n))}) i każdy bot trafia w „ułamek < 0,2”: ${n(STATS_NUM.arena)} z ${n(BOTS)} w Arenie. Po jednej odrzuconej liczbie w Arenie jest ${n(STATS_ONE.arena)} botów, po ${n(D_FIVE)} odrzuconych — ${n(STATS_FIVE.arena)}, przy ziarnie przez SplitMix — ${n(STATS_SPLIT.arena)} (spodziewane ${n(EXP_ARENA)}, typowy rozrzut ${n(Math.round(SD_ARENA))}; ostatni wynik leży ${fmtFixed(Math.abs(arenaZ(STATS_SPLIT.arena)), 1)} typowego rozrzutu ${arenaZ(STATS_SPLIT.arena) < 0 ? 'poniżej' : 'powyżej'} oczekiwanej).\n\nPo ${n(MIX_K)} krokach lawina jest pełna (${f2(MIX_MEAN)} z ${n(WORD)}), a mimo to ${n(STATS_FIVE.same)} z ${n(PAIRS)} par sąsiadów ma tę samą najwyższą lampkę, bo xorshift tylko przesuwa i nakłada XOR. Naprawa: ziarno bota = funkcja mieszająca z mnożeniem (SplitMix, lekcja 4.11) od numeru bota. Wtedy tabela par wyrównuje się do ${n(STATS_SPLIT.table[0][0])} / ${n(STATS_SPLIT.table[0][1])} / ${n(STATS_SPLIT.table[1][0])} / ${n(STATS_SPLIT.table[1][1])}, a taką samą lampkę ma ${n(STATS_SPLIT.same)} z ${n(PAIRS)} par, czyli mniej więcej połowa.`,
    why: 'Reguła do zapamiętania: sąsiednie ziarna zawsze przepuszczaj przez mieszanie, zanim oddasz je generatorowi. Odrzucanie pierwszych liczb to łata na powolną lawinę, nie na powiązanie sąsiadów.',
    formulas: () => [
      { result: { label: 'xorshift32 bez mieszania ziarna: ta sama lampka', value: STATS_FIVE.same, text: n(STATS_FIVE.same) }, expr: [term('obie zgaszone', STATS_FIVE.table[0][0]), '+', term('obie zapalone', STATS_FIVE.table[1][1])] },
      { result: { label: 'ziarno przez SplitMix: ta sama lampka', value: STATS_SPLIT.same, text: n(STATS_SPLIT.same) }, expr: [term('obie zgaszone', STATS_SPLIT.table[0][0]), '+', term('obie zapalone', STATS_SPLIT.table[1][1])] },
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.8',
  title: `Dlaczego wszystkie boty z ziarnami 1–${n(BOTS)} zaczęły w Arenie?`,
  part: 4,
  level: 'pogłębienie',
  requires: ['4.7'],
  defaultSeed: DEFAULT_SEED_48,
  question: `Symulator nadaje botom ziarna równe ich numerom (1, 2, …, ${n(BOTS)}) i używa generatora [[xorshift|xorshift32]]. Pierwsza liczba decyduje o strefie startowej: bot zaczyna w Arenie, gdy liczba / 2^32 < 0,2, więc spodziewamy się ok. ${n(EXP_ARENA)} botów w Arenie. Zaczęło wszystkie ${n(BOTS)}: bot 1 dostał ${n(XS_FIRST[0])} (ułamek ${fmtFixed(XS_FIRST[0] / 2 ** 32, 6)}), bot 2 — ${n(XS_FIRST[1])}, bot 3 — ${n(XS_FIRST[2])}. Generator ma okres ponad cztery miliardy i przechodzi przez wszystkie niezerowe stany. Co poszło nie tak i ile liczb trzeba odrzucić na starcie, zanim sąsiednie ziarna przestaną dawać podobne wyniki?`,
  params,
  setup: () => ({ phase: 0, base: null }),
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
