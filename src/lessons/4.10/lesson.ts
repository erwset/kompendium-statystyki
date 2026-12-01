/**
 * Lekcja 4.10 — Mersenne Twister (pogłębienie, scena płaska). Sześć kroków: tablica 624 słów, przekręcenie,
 * wygładzanie wyjścia, wolne wychodzenie z zer, atak 624 wynikami, odpowiedź.
 * Stan lekcji: tablica słów (po zasianiu i pierwszym przekręceniu — z niej wychodzi pierwsza paczka 624 wyników),
 * a po kroku 5 wynik ataku. Krzywa z kroku 4 nie zależy od ziarna i jest liczona raz (model.ts).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtInt, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BATCH_LAMPS, BYTES_PER_WORD, COLS, CURVE_BATCHES, DEFAULT_SEED_MT, DEMO_WORD, KEY_BATCHES, LEVEL_NEAR, MASK_B, MASK_C, MATRIX, MEM_BYTES, PERIOD_DIGITS,
  PREDICTED, ROWS, SHIFTS, STATE_LAMPS, TAP, WORDS, WORD_BITS, attack, firstBatchAtLeast, hex, lampCurve, ones, resultsBefore, seedKey, snapFor, stepNo, temper,
  temperTrace, twistKey, twistParts, untemper,
} from './model';
import { PERIOD, TEMPER_NAMES, nextIdsText, resultsText, attackScene, boardScene, shareText, temperScene, warmScene, type Note, type RowSpec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** 0 = start, 1…6 = po kroku o tym numerze. */
  phase: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Tablica na scenie: po zasianiu i pierwszym przekręceniu (fazy 0–1), po drugim przekręceniu (od fazy 2). */
  key: Uint32Array;
  /** Tablica sprzed przekręcenia z kroku 2. */
  old: Uint32Array | null;
  /** Stan odtworzony przez napastnika (od fazy 5). */
  recovered: Uint32Array | null;
  predicted: number[];
  actual: number[];
}
const setup = (env: Env): State => ({ phase: 0, key: twistKey(seedKey(env.seed)), old: null, recovered: null, predicted: [], actual: [] });

const n = fmtInt;
const popsOf = (key: Uint32Array): Uint8Array => Uint8Array.from(key, (w) => ones(w));
const ROW_Y = [-3, -4.55, -6.1, -7.65];

// ───────────────────────────── obrazy ─────────────────────────────

function wordRows(key: Uint32Array, p: number): RowSpec[] {
  return [
    { id: 'a', y: ROW_Y[0], value: key[p], name: `słowo stanu ${p}` },
    { id: 'b', y: ROW_Y[1], value: temper(key[p]), name: 'jego wynik po obróbce' },
  ];
}
/** Rzędy przekręcenia słowa 0: trzy składniki XOR i wynik (od 1 do 4 rzędów — w animacji pojawiają się po kolei). */
function twistRows(old: Uint32Array, key: Uint32Array, count: number): RowSpec[] {
  const p = twistParts(old, 0);
  return [
    { id: 'a', y: ROW_Y[0], value: p.far, name: `słowo ${TAP}` },
    { id: 'b', y: ROW_Y[1], value: p.half, name: 'XOR sklejka, w prawo o 1' },
    { id: 'c', y: ROW_Y[2], value: p.constant, name: p.constant ? `XOR stała ${hex(MATRIX)}` : 'XOR stała: tu zero' },
    { id: 'd', y: ROW_Y[3], value: key[0], name: '= nowe słowo 0' },
  ].slice(0, count);
}
function boardNotes(pointer: number, last: boolean, extra: Note[] = []): Note[] {
  return [
    { text: `Stan: ${n(WORDS)} słowa po ${WORD_BITS} lampki`, style: 'title' },
    { text: 'klocek = słowo, mocniejszy kolor = więcej lampek', style: 'muted' },
    { text: last ? `ostatnie słowo: ${pointer}` : `następne słowo: ${pointer}`, style: 'value', color: 'accent' },
    { text: last ? 'tablica wyczerpana — czas ją odnowić' : 'każdy wynik zabiera jedno słowo', style: 'muted' },
    ...extra,
  ];
}
function sweepView(s: State, pointer: number): SceneSpec {
  return boardScene({
    pops: popsOf(s.key), pointer, rows: wordRows(s.key, pointer), notes: boardNotes(pointer, pointer === WORDS - 1),
    caption: pointer === WORDS - 1 ? 'Wskaźnik doszedł do końca tablicy.' : 'Wskaźnik „następne słowo” czeka na początku tablicy.',
  });
}
const SOURCES = { 0: 'highlight', 1: 'highlight', [TAP]: 'highlight' } as const;
function twistView(s: State): SceneSpec {
  return boardScene({
    pops: popsOf(s.key), pointer: 0, rows: twistRows(s.old!, s.key, 4),
    notes: boardNotes(0, false, [{ text: `słowa 0, 1 i ${TAP} dały nowe słowo 0`, style: 'normal' }]),
    caption: 'Po przekręceniu wszystkie słowa są nowe, a wskaźnik wrócił na początek.',
  });
}
/** Klatka kroku 2: najpierw trzy słowa źródłowe i kreski, potem fala odnawiania przez całą tablicę. */
function twistFrame(prev: State, next: State, t: number): SceneSpec {
  const before = popsOf(prev.key);
  const after = popsOf(next.key);
  if (t < 0.35) {
    const rows = 1 + Math.min(2, Math.floor(phase(t, 0, 0.3) * 3));
    return boardScene({
      pops: before, pointer: 0, marks: SOURCES, links: ease(phase(t, 0, 0.2)), rows: twistRows(next.old!, next.key, rows),
      notes: boardNotes(0, false, [{ text: `słowa 0, 1 i ${TAP} dają nowe słowo 0`, style: 'normal' }]),
      caption: 'Nowe słowo 0 powstaje z trzech starych słów.',
    });
  }
  const k = Math.min(WORDS - 1, Math.floor(phase(t, 0.35, 1) * WORDS));
  const pops = before.map((v, i) => (i < k ? after[i] : v));
  return boardScene({
    pops, pointer: k, rows: twistRows(next.old!, next.key, 4),
    notes: boardNotes(k, false, [{ text: `odnowione słowa: ${n(k)} z ${n(WORDS)}`, style: 'normal' }]),
    caption: 'Fala odnawiania przechodzi przez całą tablicę.',
  });
}

const temperView = (): SceneSpec => temperScene({ words: temperTrace(DEMO_WORD).stages, names: TEMPER_NAMES, caption: 'Pomarańczowa obwódka: lampki zmienione w danym kroku.' });

// ───────────────────────────── krzywa z kroku 4 ─────────────────────────────

const B49 = (): number => firstBatchAtLeast(lampCurve().shares, LEVEL_NEAR)!;
function warmNotes(b: number): Note[] {
  const run = lampCurve();
  const notes: Note[] = [
    { text: 'start: jedna zapalona lampka', style: 'title' },
    { text: `paczka ${n(b)}: ${shareText(run.shares[b])}`, style: 'value', color: 'accent' },
  ];
  for (const k of KEY_BATCHES) if (b >= k) notes.push({ text: `paczka ${n(k)}: ${shareText(run.shares[k])}` });
  if (b >= B49()) {
    notes.push({ text: `${fmtPct(LEVEL_NEAR)} po raz pierwszy w paczce ${n(B49())}`, style: 'normal', color: 'accent' });
    notes.push({ text: `czyli po ${n(resultsBefore(B49()))} wynikach`, style: 'muted' });
  }
  return notes;
}
function warmView(b: number): SceneSpec {
  const run = lampCurve();
  return warmScene({
    wide: true, xMax: CURVE_BATCHES, shares: run.shares, upto: b, pops: snapFor(run, b), color: 'orange',
    levels: [{ pct: 50, label: '50%' }], notes: warmNotes(b), xTitle: `numer paczki (każda to ${resultsText(WORDS)})`,
    caption: b >= CURVE_BATCHES ? 'Krzywa: udział jedynek w kolejnych paczkach wyników.' : 'Liczymy kolejne paczki wyników.',
  });
}

// ───────────────────────────── atak ─────────────────────────────

const BILANS = [
  ['okres', `${PERIOD} — zaleta`],
  ['równomierność lampek', 'dobra — zaleta'],
  ['pamięć stanu', `${n(MEM_BYTES)} B — wada`],
  ['wychodzenie z zer', 'powolne — wada'],
  ['przewidywalność', `po ${n(WORDS)} wynikach — wada`],
  ['testy liniowości (BigCrush)', 'dwa oblane — wada'],
] as const;
function attackView(s: State, bilans = false): SceneSpec {
  return attackScene({
    wide: true, hexLabels: true, observed: WORDS, known: () => true, knownCount: WORDS, recovered: s.recovered!, actual: s.actual, predicted: s.predicted,
    shown: PREDICTED, full: true, info: !bilans, caption: bilans ? 'Bilans Mersenne Twistera w tabeli.' : 'Niebieskie klocki w obu rzędach: zgodne identyfikatory.',
    overlays: bilans ? [{ kind: 'table', id: 'bilans', title: 'Mersenne Twister', columns: ['bilans'], rows: BILANS.map(([header, text]) => ({ header, cells: [{ text }] })) }] : undefined,
  });
}
function attackFrame(next: State, t: number): SceneSpec {
  const f = Math.floor(phase(t, 0, 0.7) * WORDS);
  const shown = Math.ceil(phase(t, 0.85, 1) * PREDICTED);
  return attackScene({
    wide: true, hexLabels: true, observed: f, known: (j) => j < f, knownCount: f, recovered: next.recovered!, actual: next.actual, predicted: next.predicted,
    shown, full: t > 0.7, info: true,
    caption: t < 0.7 ? 'Identyfikatory wpadają do tablicy, każdy odwrócony z wygładzania.' : shown === 0 ? 'Tablica pełna: przekręcamy ją i liczymy dalej.' : 'Przewidziane identyfikatory zestawione z prawdziwymi.',
  });
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return sweepView(s, 0);
    case 1: return sweepView(s, WORDS - 1);
    case 2: return twistView(s);
    case 3: return temperView();
    case 4: return warmView(CURVE_BATCHES);
    case 5: return attackView(s);
    default: return attackView(s, true);
  }
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_UNTEMPER = 'mt-p-wygladzanie';
export const PREDICT_ZERO = 'mt-p-zera';
const predictUntemper: PredictTask = {
  kind: 'predykcja', id: PREDICT_UNTEMPER, title: 'czy wygładzanie ukrywa słowo stanu',
  prompt: `Każdy wynik generatora to słowo stanu po obróbce: cztery razy „liczba XOR jej przesunięta kopia”, tak jak w lekcji 4.7. Przed Tobą wynik ${hex(temper(DEMO_WORD))}. **Czy z samego wyniku da się odtworzyć słowo stanu, z którego powstał?**`,
  input: { type: 'choice', options: [{ id: 'czasem', text: 'Tylko czasem' }, { id: 'tak', text: 'Tak, zawsze' }, { id: 'nie', text: 'Nie, bo lampki są wymieszane' }] },
  hints: [
    'Przypomnij sobie z lekcji o lampkach, co robi drugi XOR z tą samą liczbą.',
    'Każdy z czterech kroków to „x XOR przesunięte x”. Zacznij od lampek, których przesunięcie w ogóle nie dotknęło.',
    `Krok 4 przesuwa w prawo o ${SHIFTS[3]}, więc ${SHIFTS[3]} najwyższych lampek wyniku jest nietkniętych: z nich odczytujesz kolejne lampki i cofasz krok 4. To samo robisz dla kroków 3, 2 i 1, aż wróci słowo stanu.`,
  ],
  explanation: 'Każdy krok wygładzania da się cofnąć, bo zaczyna się od lampek, których przesunięcie nie dotknęło. Cztery cofnięcia po kolei oddają słowo stanu.',
  reveal: (answer) => {
    const out = temper(DEMO_WORD);
    const verdict = answer === 'tak' ? 'trafione' : 'daleko';
    const comment = answer === 'tak'
      ? 'Tak: wygładzanie to makijaż, a nie zamek.'
      : answer === 'nie'
        ? 'Wymieszane lampki wyglądają na zgubione, ale każdy krok można cofnąć. Wrażenie bałaganu to jeszcze nie utrata informacji.'
        : 'Nie ma tu wyjątków: każdy z czterech kroków jest odwracalny dla każdego słowa, więc odwrócenie działa zawsze.';
    return { truthText: `tak: odwrócenie ${hex(out)} daje z powrotem ${hex(untemper(out))}`, verdict, comment };
  },
  samples: { correct: 'tak', wrong: 'nie' },
};

const ZERO_CHOICES = [600, 6000, 40000, 400000];
const predictZero: PredictTask = {
  kind: 'predykcja', id: PREDICT_ZERO, title: 'po ilu wynikach wyrówna się stan',
  prompt: `Stan generatora ma jedną zapaloną lampkę, reszta to zera. Wyniki liczymy w paczkach po ${n(WORDS)}. Udział jedynek to odsetek zapalonych lampek we wszystkich wynikach paczki; przy dobrze wymieszanym stanie wynosi ok. 50%. **Po ilu wynikach udział jedynek w paczce dojdzie do ${fmtPct(LEVEL_NEAR)}?**`,
  input: { type: 'choice', options: ZERO_CHOICES.map((v) => ({ id: `p${v}`, text: `ok. ${n(v)} wyników` })) },
  hints: [
    'Zapalone lampki rozchodzą się po stanie tylko przez przekręcenia, a każde dotyka kilku słów.',
    `Jedno przekręcenie to jedna paczka, czyli ${resultsText(WORDS)}. Pomyśl, ile paczek potrzeba, by z jednej lampki zapełnić ${n(STATE_LAMPS)}.`,
    'Zapalonych lampek przybywa mniej więcej wykładniczo, ale na początku bardzo wolno. Dojście do połowy to kilkaset paczek, czyli setki tysięcy wyników.',
  ],
  explanation: 'Każde przekręcenie rozlewa zapalone lampki tylko na sąsiednie słowa, więc do wyrównania całego stanu trzeba kilkuset przekręceń, czyli setek tysięcy wyników.',
  reveal: (answer) => {
    const run = lampCurve();
    const truth = resultsBefore(B49());
    const nearest = ZERO_CHOICES.reduce((best, v) => (Math.abs(Math.log(v / truth)) < Math.abs(Math.log(best / truth)) ? v : best));
    const verdict = answer === `p${nearest}` ? 'trafione' : 'daleko';
    const comment = answer === 'p600'
      ? `Jedno przekręcenie nie wystarcza: po pierwszej paczce (${resultsText(WORDS)}) udział jedynek to ${shareText(run.shares[1])}, bo zapalone lampki dotarły tylko do kilku słów.`
      : verdict === 'trafione'
        ? `Tak: ${fmtPct(LEVEL_NEAR)} osiąga dopiero paczka ${n(B49())}. Każde przekręcenie miesza tylko sąsiednie słowa, więc stan „prawie pusty” wraca do normy bardzo wolno.`
        : `Za mało albo za dużo: ${fmtPct(LEVEL_NEAR)} osiąga dopiero paczka ${n(B49())}. Zapalone lampki rozlewają się po stanie wolno, bo każde przekręcenie dotyka tylko kilku słów.`;
    return { truthText: `po ${n(truth)} wynikach (paczka ${n(B49())}, czyli ${n(B49() - 1)} pełnych paczek)`, verdict, comment };
  },
  samples: { correct: 'p400000', wrong: 'p600' },
};

// ───────────────────────────── wzory na żywo ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
function twistFormulas(s: State): LiveFormula[] {
  const p = twistParts(s.old!, 0);
  return [
    {
      result: term('sklejka', p.joined, hex(p.joined)),
      expr: [term('górna lampka słowa 0', p.upper, hex(p.upper)), '+', term(`${WORD_BITS - 1} dolnych lampek słowa 1`, p.lower, hex(p.lower))],
      note: 'Sklejka bierze jedną lampkę z jednego słowa i resztę z następnego.',
    },
    {
      result: term('nowe słowo 0', p.result, hex(p.result)),
      expr: [term(`słowo ${TAP}`, p.far, hex(p.far)), 'XOR', term('sklejka przesunięta o 1 lampkę w prawo', p.half, hex(p.half)), 'XOR', term('stała (tylko gdy najniższa lampka sklejki świeci)', p.constant, hex(p.constant))],
    },
    {
      result: term('lampek stanu', STATE_LAMPS, n(STATE_LAMPS)),
      expr: [term('liczba słów stanu', WORDS, n(WORDS)), '×', term('lampek w słowie', WORD_BITS, n(WORD_BITS)), '−', term('lampek pierwszego słowa poza stanem', WORD_BITS - 1, n(WORD_BITS - 1))],
      note: `Okres to 2 do potęgi tej liczby minus 1: ${PERIOD}.`,
    },
  ];
}
function temperFormulas(): LiveFormula[] {
  const t = temperTrace(DEMO_WORD);
  const names = ['słowo stanu', 'po kroku 1', 'po kroku 2', 'po kroku 3'];
  const shifted = [`to samo przesunięte w prawo o ${SHIFTS[0]}`, `przesunięte w lewo o ${SHIFTS[1]} i zamaskowane`, `przesunięte w lewo o ${SHIFTS[2]} i zamaskowane`, `przesunięte w prawo o ${SHIFTS[3]}`];
  return [0, 1, 2, 3].map((k) => ({
    result: term(`po kroku ${k + 1}`, t.stages[k + 1], hex(t.stages[k + 1])),
    expr: [term(names[k], t.stages[k], hex(t.stages[k])), 'XOR', term(shifted[k], t.shifted[k], hex(t.shifted[k]))],
    note: k === 1 ? `Maska: ${hex(MASK_B)}.` : k === 2 ? `Maska: ${hex(MASK_C)}.` : undefined,
  }));
}
function warmFormulas(): LiveFormula[] {
  const run = lampCurve();
  const b = KEY_BATCHES[2];
  return [
    {
      result: term(`udział jedynek w paczce ${b}`, run.shares[b], shareText(run.shares[b]), 'krzywa'),
      expr: [term(`jedynki w paczce ${b}`, run.ones[b], n(run.ones[b])), '/', term(`lampki w paczce (${WORDS} × ${WORD_BITS})`, BATCH_LAMPS, n(BATCH_LAMPS))],
    },
    {
      result: term('wyniki przed paczką z progiem', resultsBefore(B49()), n(resultsBefore(B49()))),
      expr: [term('pełne paczki przed nią', B49() - 1, n(B49() - 1)), '×', term('wyniki w paczce', WORDS, n(WORDS))],
    },
  ];
}
function attackFormulas(s: State): LiveFormula[] {
  const hits = s.predicted.filter((v, i) => v === s.actual[i]).length;
  return [
    { result: term('wyników potrzebnych do odtworzenia stanu', WORDS, n(WORDS)), expr: [term('liczba słów stanu', WORDS, n(WORDS))] },
    { result: term('zgodność', hits / PREDICTED, fmtPct(hits / PREDICTED)), expr: [term('zgodne wyniki', hits, n(hits)), '/', term('przewidziane wyniki', PREDICTED, n(PREDICTED))] },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'slowa', title: `${fmtCount(WORDS, 'słowo', 'słowa', 'słów')} stanu`,
    what: (_s, env) => `Generator zasiany ziarnem ${env.seed} trzyma w pamięci ${n(WORDS)} słowa po ${WORD_BITS} lampki. Ziarno wchodzi tu do generatora sposobem z kodu wzorcowego, tak samo jak w \`np.random.RandomState(${env.seed})\`. \`random.seed(${env.seed})\` w Pythonie przerabia ziarno inaczej, więc da inne liczby, ale budowa generatora i atak są te same (ściąga pokazuje atak na \`random\`). Na scenie każde słowo to jeden klocek tablicy ${COLS} × ${ROWS}; im mocniejszy niebieski klocka, tym więcej zapalonych lampek w słowie. Wyróżniony wskaźnik „następne słowo” idzie po kolei: każdy wynik generatora to jedno słowo stanu po obróbce (pod tablicą widać słowo i jego wynik; obróbkę rozbierzemy w kroku ${stepNo('wygladzanie')}). Zanim generator odda pierwszy wynik, raz odnawia tablicę (jak — w kroku ${stepNo('przekrecenie')}), więc na scenie jest tablica gotowa do oddawania wyników.\n\nPo słowie ${WORDS - 1} tablica jest wyczerpana i cały stan trzeba odnowić. To [[Mersenne Twister]] (\`MT19937\`). Pamięć stanu: ${fmtCount(WORDS, 'słowo', 'słowa', 'słów')} po ${BYTES_PER_WORD} bajty, razem ${n(MEM_BYTES)} B.`,
    why: `To zupełnie inny pomysł niż LCG: zamiast jednej liczby stanu jest ogromna tablica, a wyniki liczy się paczkami po ${n(WORDS)}. Taki generator jest domyślny w Pythonie (\`random\`), w starym numpy (\`RandomState\`), w R i w Excelu (od 2010), więc warto wiedzieć, jak działa i gdzie zawodzi.`,
    formulas: () => [{
      result: term('pamięć stanu', MEM_BYTES, `${n(MEM_BYTES)} B`),
      expr: [term('liczba słów stanu', WORDS, n(WORDS)), '×', term('bajtów w słowie (32 lampki)', BYTES_PER_WORD, n(BYTES_PER_WORD))],
    }],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 2.5, lead: 'Wskaźnik przechodzi po wszystkich słowach tablicy.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : sweepView(next, Math.min(WORDS - 1, Math.floor(ease(t) * WORDS)))),
    },
  },
  {
    id: 'przekrecenie', title: 'Przekręcenie',
    what: (s) => `Gdy wskaźnik dojdzie do końca, generator odnawia cały stan naraz. To [[przekręcenie]] (twist). Nowe słowo i powstaje z trzech starych: słowa i + ${TAP}, sklejki (górna lampka słowa i razem z ${WORD_BITS - 1} dolnymi lampkami słowa i + 1, przesunięta o jedną lampkę w prawo) i stałej ${hex(MATRIX)}, którą dokładamy [[xor|XOR]]-em tylko wtedy, gdy najniższa lampka sklejki świeci.\n\nDla słowa 0 najniższa lampka sklejki ${twistParts(s.old!, 0).constant ? 'świeci, więc stałą dokładamy' : 'jest zgaszona, więc stałej nie dokładamy (dokładamy zero)'}. Ta sama reguła odnawia po kolei wszystkie słowa. Dla słów od ${n(WORDS - TAP)} wzwyż słowo i + ${TAP} wypada za końcem tablicy, więc bierzemy je od początku, już odnowione.`,
    why: `Same przesunięcia i XOR to [[rejestr przesuwny]] z lekcji 4.8, tylko ogromny. Lampek stanu jest ${WORDS} × ${WORD_BITS} − ${WORD_BITS - 1} = ${n(STATE_LAMPS)}, bo z pierwszego słowa liczy się tylko najwyższa lampka. Stąd [[okres]] ${PERIOD}, liczba o ${n(PERIOD_DIGITS)} cyfrach. Zapamiętaj jeszcze, że stan zmienia się „liniowo”, czyli samymi XOR i przesunięciami: przyda się to w kroku ${stepNo('przewidywanie')}.`,
    formulas: twistFormulas,
    apply: (s) => ({ ...s, phase: 2, old: s.key, key: twistKey(s.key) }),
    animate: {
      duration: 4, lead: 'Najpierw trzy słowa, z których powstaje słowo 0, potem odnowienie całej tablicy.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : twistFrame(prev, next, t)),
    },
  },
  {
    id: 'wygladzanie', title: 'Wygładzanie wyjścia', predict: predictUntemper,
    what: () => `Słowo ${hex(DEMO_WORD)} przechodzi przez cztery kroki: w każdym bierzemy bieżące słowo i robimy XOR z jego przesuniętą kopią (w drugim i trzecim kroku kopię dodatkowo przepuszczamy przez maskę, czyli zostawiamy tylko wybrane lampki). Pomarańczowa obwódka pokazuje lampki zmienione w danym kroku. Po czterech krokach wychodzi ${hex(temper(DEMO_WORD))}; zapalonych lampek było ${ones(DEMO_WORD)}, jest ${ones(temper(DEMO_WORD))}. To [[wygładzanie wyjścia]] (tempering): rachunek na wyniku, który poprawia równomierność lampek.`,
    why: `Wygładzanie to makijaż: miesza wynik, żeby lampki były równomierne. Każdy z czterech kroków to „x XOR przesunięte x” z lekcji 4.7, więc da się go cofnąć, zaczynając od lampek, których przesunięcie nie dotknęło. Wygładzanie nie ukrywa więc stanu, a to klucz do kroku ${stepNo('przewidywanie')}.`,
    formulas: temperFormulas,
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'zera', title: 'Wolne wychodzenie z zer', predict: predictZero,
    what: () => {
      const run = lampCurve();
      return `Zaczynamy od stanu, w którym świeci jedna lampka (najwyższa lampka słowa 0), a wszystkie inne to zera. Liczymy kolejne paczki po ${resultsText(WORDS)} i dla każdej udział jedynek: zapalone lampki w wynikach paczki podzielone przez wszystkie lampki paczki. Tablica obok z bladej staje się coraz bardziej niebieska, gdy zapalone lampki rozlewają się po stanie.\n\nUdział jedynek wynosi: ${KEY_BATCHES.map((k) => `w paczce ${n(k)} — ${shareText(run.shares[k])}`).join(', ')}. Poziom ${fmtPct(LEVEL_NEAR)} osiąga po raz pierwszy paczka ${n(B49())}, czyli po ${fmtCountCase(B49() - 1, 'pełnej paczce', 'pełnych paczkach')}: ${n(B49() - 1)} × ${n(WORDS)} = ${n(resultsBefore(B49()))} wyników. Potem krzywa jeszcze się waha, bo stan wciąż się wyrównuje.`;
    },
    why: `Każde przekręcenie miesza tylko sąsiednie słowa (i, i + 1 oraz i + ${TAP}), więc zapalone lampki rozlewają się po stanie powoli, jak w lawinie z lekcji 4.8, tylko na ${n(STATE_LAMPS)} lampkach. Stan „prawie pusty” wraca do normy po setkach tysięcy wyników. Zwykłe sianie (\`random.seed\`) wypełnia stan od razu; kłopot jest wtedy, gdy ktoś wpisuje stan ręcznie.`,
    formulas: warmFormulas,
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 6, lead: 'Liczymy kolejne paczki wyników i zaznaczamy udział jedynek.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : warmView(Math.max(1, Math.round(CURVE_BATCHES * ease(t))))),
    },
  },
  {
    id: 'przewidywanie', title: `${n(WORDS)} wyniki wystarczą`,
    what: (s, env) => `Tester zebrał ${nextIdsText(WORDS)} z generatora zasianego ziarnem ${env.seed} (jak w kroku ${stepNo('slowa')}). Każdy identyfikator przepuszczamy przez odwrócenie wygładzania i wpisujemy do tablicy jako kolejne słowo stanu (kolejność ma znaczenie). Po ostatnim wyniku tablica jest taka sama jak w kroku ${stepNo('slowa')}. Potem robimy przekręcenie i wygładzamy kolejne słowa: dostajemy ${PREDICTED} przewidzianych identyfikatorów. Zgodnych z prawdziwymi jest ${s.predicted.filter((v, i) => v === s.actual[i]).length} z ${PREDICTED}.`,
    why: `Skoro ${resultsText(WORDS)} ${verbFor(WORDS, 'daje', 'dają', 'daje')} cały stan, wszystko, co generator da dalej, da się policzyć. To [[przewidywalność]] (predictability): możliwość wyliczenia przyszłych liczb z już zaobserwowanych. Do przewidzenia wszystkiego wystarczy tyle wyników, ile słów stanu.`,
    formulas: attackFormulas,
    apply: (s, env) => {
      const a = attack(env.seed, WORDS);
      return { ...s, phase: 5, recovered: a.recovered, predicted: a.predicted, actual: a.actual };
    },
    animate: {
      duration: 6, lead: 'Identyfikatory wpadają do tablicy stanu, każdy odwrócony z wygładzania.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : attackFrame(next, t)),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => `Tak, to możliwe. Każdy wynik \`getrandbits(32)\` to jedno słowo stanu po odwracalnym wygładzaniu, więc ${nextIdsText(WORDS)} to cały stan, a potem wystarczy liczyć dalej. [[okres|Okres]] ${PERIOD} nic tu nie pomaga: mówi tylko, kiedy ciąg się powtórzy, a nie ile wyników trzeba, żeby go odgadnąć.\n\nBilans Mersenne Twistera widać w tabeli na scenie.`,
    why: 'Do identyfikatorów, tokenów i wszystkiego, czego nikt nie powinien zgadnąć, służy moduł `secrets`, czyli generator kryptograficzny (lekcja 4.20). Do symulacji Monte Carlo z zapisanym ziarnem Mersenne Twister nadal się nadaje: tam nikt nie zgaduje liczb, a zwykłe sianie daje od razu dobry stan.',
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.10', title: `Okres ${PERIOD}, a identyfikatory da się przewidzieć?`, part: 4, level: 'pogłębienie', requires: ['4.8'], defaultSeed: DEFAULT_SEED_MT,
  question: `Skrypt symulatora nadaje sesjom testowym identyfikatory przez \`random.getrandbits(32)\`, a Python losuje je generatorem [[Mersenne Twister]] (\`MT19937\`) o [[okres|okresie]] ${PERIOD}. Tester twierdzi, że z ${n(WORDS)} kolejnych identyfikatorów wyliczył wszystkie następne i podrobił sesję, zanim powstała. Czy to możliwe przy takim okresie?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
