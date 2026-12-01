/**
 * Lekcja 4.4 — pięć zadań ze specyfikacji:
 *   1 manipulacja (główne zadanie planu: pełny okres na zegarze 64, mnożnik inny niż 1),
 *   2 liczbowe (ile przyrostów daje pełny okres przy mnożniku 21), 3 wybór wielokrotny (zakres 100),
 *   4 predykcja (generator bez przyrostu, ziarno 2), 5 znajdź błąd (zakres milion).
 * Klucze liczone z model.ts (okresy przejściem po pętli, warunki z hullDobell) — nic nie jest przepisane ręcznie.
 */
import { fmtInt, fmtList } from '../../engine/format';
import type { BlockItem, Color, Demo, LabelItem, Task } from '../../engine/types';
import { A, BIG, C, EXAMPLES, FRIEND, M, MULT0, SEED0, Z3, bigPeriod, conditions, goodMults, loops, orbit, period64, periodFrom, step } from './model';
import { CAM_TASK, OK, BAD, card, chords, dialBlocks, dialNumbers, dialPos, recipe, ringLabels, ringLayout, ringLines, stanow, type Dial } from './scene';

const TASK_TOP = (CAM_TASK.viewHeight ?? 16) / 2;
const LEFT = -10.8;
const mark = (b: boolean): string => (b ? OK : BAD);

// ───────────────────────────── zadanie 1: manipulacja ─────────────────────────────

export interface ManipState {
  a: number;
  c: number;
  period: number;
}

const DIAL: Dial = { cx: -5.1, cy: -1.2, r: 4.4, m: M, size: 0.38 };
const sliderInt = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < M ? v : fallback);

const fullDemo: Demo<ManipState> = {
  params: [
    { id: 'mnoznik', label: 'Mnożnik', kind: 'slider', default: FRIEND.a, min: 0, max: M - 1, step: 1, format: (v) => fmtInt(v) },
    { id: 'przyrost', label: 'Przyrost', kind: 'slider', default: FRIEND.c, min: 0, max: M - 1, step: 1, format: (v) => fmtInt(v) },
  ],
  intro: `Zegar ${fmtInt(M)}, ziarno ${fmtInt(SEED0)}. Tarcza pokazuje drogę od ziarna, karta — trzy warunki.`,
  init(env) {
    const a = sliderInt(env.params.mnoznik, FRIEND.a);
    const c = sliderInt(env.params.przyrost, FRIEND.c);
    return { a, c, period: period64(a, c) };
  },
  view(s) {
    const path = orbit(SEED0, s.a, s.c);
    const repeat = step(path[path.length - 1], s.a, s.c);
    const tail = path.indexOf(repeat);
    const seen = new Set(path);
    const color = (x: number): Color => (x === repeat ? 'orange' : !seen.has(x) ? 'muted' : path.indexOf(x) < tail ? 'blueSoft' : 'blue');
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [LEFT, TASK_TOP - 0.7, 0], text: `przepis: ${recipe(s.a, s.c)}`, style: 'title', anchor: 'left', keepLit: true },
      ...dialNumbers(DIAL),
      { key: 'okres', pos: [DIAL.cx, DIAL.cy - DIAL.r - 1.9, 0], text: `okres = ${fmtInt(s.period)}`, style: 'value', color: s.period === M ? 'blue' : 'orange' },
      ...card(conditions(s.a, s.c, M), { id: 'k', x0: 0.4, yTop: 5.6, header: `karta: ${fmtInt(s.a)} × stan + ${fmtInt(s.c)}` }),
    ];
    return {
      camera: CAM_TASK,
      actors: [
        { kind: 'lines', id: 'linie', series: [chords('droga', [...path, repeat], (x) => dialPos(DIAL, x), 'blue', M + 1)] },
        { kind: 'blocks', id: 'stany', shape: 'box', items: dialBlocks(DIAL, color) },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Niebieskie: stany odwiedzone z ziarna ${fmtInt(SEED0)}; pomarańczowy: pierwszy powtórzony stan.`,
    };
  },
};

function manipStatus(s: ManipState): { ok: boolean; status: string } {
  const k = conditions(s.a, s.c, M);
  const conds = `warunki: przyrost ${mark(k.inc)}, mnożnik − 1 przez 2 ${mark(k.prime)}, przez 4 ${mark(k.four)}`;
  if (s.period === M && s.a === 1) return { ok: false, status: `Pełny okres, ale mnożnik 1 to tylko liczenie co ${fmtInt(s.c)} — zobacz pułapkę 1. Weź inny mnożnik.` };
  if (s.period === M) return { ok: true, status: `Okres ${fmtInt(s.period)}: pełny, a mnożnik jest inny niż 1. ${conds[0].toUpperCase()}${conds.slice(1)}.` };
  return { ok: false, status: `Okres ${fmtInt(s.period)}; ${conds}.` };
}

// ───────────────────────────── zadanie 2: liczbowe ─────────────────────────────

/** Ile przyrostów 0–63 daje pełny okres przy mnożniku A (przejściem po pętli dla każdego). */
export const Z2_ANSWER = Array.from({ length: M }, (_, c) => c).filter((c) => period64(A, c) === M).length;

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

const z3 = Object.fromEntries(
  Z3.options.map((o) => {
    const k = conditions(o.a, o.c, Z3.m);
    return [o.id, { ...o, k, period: periodFrom(SEED0, o.a, o.c, Z3.m) }];
  }),
);
const optText = (id: string): string => `mnożnik ${fmtInt(z3[id].a)}, przyrost ${fmtInt(z3[id].c)}`;
const primes100 = conditions(1, 1, Z3.m).primes.map((p) => fmtInt(p.p));
/** Przez ile musi dzielić się mnożnik − 1 przy zakresach 100 i milion: 4 × 5. */
const LCM100 = 4 * 5;

// ───────────────────────────── zadanie 4: predykcja ─────────────────────────────

export interface ZeroState {
  periods: number[];
}

const [Z4_SEED_A, Z4_SEED_B] = MULT0.seeds;
const Z4_TRUTH = periodFrom(Z4_SEED_B, MULT0.a, MULT0.c);
const Z4_GIVEN = periodFrom(Z4_SEED_A, MULT0.a, MULT0.c);

const zeroDemo: Demo<ZeroState> = {
  params: [],
  intro: `Pętle przepisu ${recipe(MULT0.a, MULT0.c)}. Niebieski pierścień: ziarno ${fmtInt(Z4_SEED_A)}, przygaszony niebieski: ziarno ${fmtInt(Z4_SEED_B)}.`,
  init: () => ({ periods: [periodFrom(Z4_SEED_A, MULT0.a, MULT0.c), periodFrom(Z4_SEED_B, MULT0.a, MULT0.c)] }),
  view(s) {
    const L = loops(MULT0.a, MULT0.c);
    const lay = ringLayout(L.cycles, LEFT, -LEFT, TASK_TOP - 1.8);
    const ringColor = (i: number): Color => (i === L.ringOf[Z4_SEED_A] ? 'blue' : i === L.ringOf[Z4_SEED_B] ? 'blueSoft' : 'muted');
    const blocks: BlockItem[] = Array.from({ length: M }, (_, x) => ({
      key: `s-${x}`,
      pos: lay.pos.get(x)!,
      size: [0.5, 0.5, 0.2],
      color: x === Z4_SEED_A || x === Z4_SEED_B ? 'accent' : ringColor(L.ringOf[x]),
      tags: ['petle'],
      info: `stan ${fmtInt(x)}`,
    }));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [LEFT, TASK_TOP - 0.7, 0], text: `pętle przepisu ${recipe(MULT0.a, MULT0.c)}`, style: 'title', anchor: 'left', keepLit: true },
      ...ringLabels(lay.rings, (i) => (ringColor(i) === 'muted' ? 'ink' : 'blue')),
      { key: 'z1', pos: [LEFT, lay.bottom - 0.6, 0], text: `ziarno ${fmtInt(Z4_SEED_A)}: okres ${fmtInt(s.periods[0])} (stany nieparzyste)`, style: 'normal', color: 'blue', anchor: 'left' },
      { key: 'z2', pos: [LEFT, lay.bottom - 1.3, 0], text: `ziarno ${fmtInt(Z4_SEED_B)}: okres ${fmtInt(s.periods[1])} (stany parzyste)`, style: 'normal', color: 'blue', anchor: 'left' },
    ];
    return {
      camera: CAM_TASK,
      actors: [
        { kind: 'lines', id: 'linie', series: ringLines(L.cycles, lay.pos, ringColor) },
        { kind: 'blocks', id: 'stany', shape: 'box', items: blocks },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Każdy pierścień to jedna pętla, od najdłuższej; liczba pod nim to jego długość. Ziarna mają kolor wyróżnienia.',
    };
  },
};

// ───────────────────────────── lista zadań ─────────────────────────────

const BIG_K = conditions(BIG.a, BIG.c, BIG.m);
const BIG_FIX_K = conditions(BIG.fixA, BIG.c, BIG.m);

export const tasks: Task[] = [
  {
    kind: 'manipulacja',
    id: '4.4-z1',
    title: `Pełny okres na zegarze ${fmtInt(M)}`,
    prompt: `Ustaw mnożnik i przyrost tak, żeby generator na zegarze ${fmtInt(M)} miał pełny okres — i żeby mnożnik był inny niż 1. Ziarno ${fmtInt(SEED0)}.`,
    demo: fullDemo,
    check: (state) => manipStatus(state as ManipState),
    hints: [
      `Zacznij od przyrostu: przy zakresie ${fmtInt(M)} musi być nieparzysty.`,
      `Mnożnik − 1 musi dzielić się przez 4. Spróbuj mnożników ${goodMults(4).slice(1).map(fmtInt).join(', ')}…`,
      `Na przykład mnożnik ${fmtInt(A)} i przyrost ${fmtInt(C)}: ${fmtInt(C)} jest nieparzyste, ${fmtInt(A)} − 1 = ${fmtInt(A - 1)} dzieli się przez 2 i przez 4. Działają też pary ${EXAMPLES.map((e) => `${fmtInt(e.a)} i ${fmtInt(e.c)}`).join(' albo ')}.`,
    ],
    explanation: `Na zegarze ${fmtInt(M)} wystarczą dwie rzeczy: przyrost nieparzysty i mnożnik z resztą 1 z dzielenia przez 4 (${goodMults(5).map(fmtInt).join(', ')}, …). Mnożnik 1 też spełnia warunki, ale daje zwykłe liczenie co przyrost — stąd dodatkowy wymóg w zadaniu.`,
    samples: { correct: { mnoznik: A, przyrost: C }, wrong: { mnoznik: 1, przyrost: 1 } },
  },
  {
    kind: 'liczbowe',
    id: '4.4-z2',
    title: 'Ile dobrych przyrostów',
    prompt: `Mnożnik ${fmtInt(A)} i zakres ${fmtInt(M)}. **Ile spośród przyrostów 0, 1, …, ${fmtInt(M - 1)} daje pełny okres?**`,
    answer: Z2_ANSWER,
    tolerance: 0,
    answerText: fmtInt(Z2_ANSWER),
    mistakes: [
      { value: M, message: 'To liczba wszystkich przyrostów. Nie każdy działa: jeden z trzech warunków dotyczy właśnie przyrostu.' },
      { value: Z2_ANSWER - 1, message: `Prawie. Sprawdź jeszcze raz brzegi zakresu: które liczby od 0 do ${fmtInt(M - 1)} spełniają warunek przyrostu, a które nie.` },
      { value: Z2_ANSWER / 2, message: `Wygląda na to, że odrzuciłeś połowę dobrych przyrostów. Przy zakresie ${fmtInt(M)} warunek przyrostu jest jeden i prosty — nie trzeba nic więcej dzielić.` },
    ],
    solution: [
      `Mnożnik ${fmtInt(A)}: ${fmtInt(A)} − 1 = ${fmtInt(A - 1)} dzieli się przez 2 i przez 4, więc warunki 2 i 3 są spełnione bez względu na przyrost.`,
      `Zostaje warunek 1: przyrost nie może mieć wspólnego dzielnika z ${fmtInt(M)}. ${fmtInt(M)} to sama dwójka pomnożona przez siebie, więc przyrost musi być nieparzysty.`,
      `Liczb nieparzystych od 0 do ${fmtInt(M - 1)} jest ${fmtInt(M)} / 2 = ${fmtInt(M / 2)}. Odpowiedź: ${fmtInt(Z2_ANSWER)}.`,
    ],
    hints: [
      'Sprawdź, który z trzech warunków zależy od przyrostu, a które tylko od mnożnika.',
      `Przyrost nie może mieć wspólnego dzielnika z ${fmtInt(M)}, czyli nie może być parzysty. Warunki o mnożniku przy ${fmtInt(A)} są spełnione.`,
      `Nieparzyste przyrosty to 1, 3, 5, …, ${fmtInt(M - 1)}. Jest ich ${fmtInt(M)} / 2 = ${fmtInt(M / 2)}, więc odpowiedź to ${fmtInt(Z2_ANSWER)}.`,
    ],
    explanation: `Przy mnożniku ${fmtInt(A)} o pełnym okresie decyduje tylko przyrost: każdy nieparzysty działa, każdy parzysty (także 0) nie. Policzone też wprost, przejściem po pętli dla każdego z ${fmtInt(M)} przyrostów: ${fmtInt(Z2_ANSWER)}.`,
    samples: { correct: fmtInt(Z2_ANSWER), wrong: fmtInt(M) },
  },
  {
    kind: 'wybor',
    id: '4.4-z3',
    title: `Zakres ${fmtInt(Z3.m)}`,
    prompt: `**Które generatory na zakresie ${fmtInt(Z3.m)} mają pełny okres?** Zaznacz wszystkie.`,
    multiple: true,
    options: [
      { id: 'a', text: optText('a'), correct: z3.a.k.full, why: `Tak: ${fmtInt(z3.a.c)} i ${fmtInt(Z3.m)} nie mają wspólnego dzielnika poza 1, ${fmtInt(z3.a.a)} − 1 = ${fmtInt(z3.a.k.am1)} dzieli się przez 4 oraz przez ${fmtList(primes100)}. To generator z lekcji 4.1.` },
      {
        id: 'b',
        text: optText('b'),
        correct: z3.b.k.full,
        why: `Kusi, bo to przepis z piaskownicy lekcji 4.1, a ${fmtInt(z3.b.a)} − 1 = ${fmtInt(z3.b.k.am1)} dzieli się przez 2 i przez 4. Ale ${fmtInt(z3.b.k.am1)} nie dzieli się przez 5, a przyrost ${fmtInt(z3.b.c)} ma z zakresem wspólny dzielnik ${fmtInt(z3.b.k.g)} — z ziarna ${fmtInt(SEED0)} okres to tylko ${fmtInt(z3.b.period)}.`,
      },
      { id: 'c', text: optText('c'), correct: z3.c.k.full, why: `Tak: ${fmtInt(z3.c.a)} − 1 = ${fmtInt(z3.c.k.am1)} dzieli się przez 2, przez 4 i przez 5, a przyrost ${fmtInt(z3.c.c)} nie ma wspólnego dzielnika z ${fmtInt(Z3.m)}.` },
      {
        id: 'd',
        text: optText('d'),
        correct: z3.d.k.full,
        why: `Kusi, bo ${fmtInt(z3.d.a)} − 1 = ${fmtInt(z3.d.k.am1)} dzieli się przez 2 i przez 5. Ale przyrost ${fmtInt(z3.d.c)} ma z ${fmtInt(Z3.m)} wspólny dzielnik ${fmtInt(z3.d.k.g)}, a ${fmtInt(z3.d.k.am1)} nie dzieli się przez 4 — z ziarna ${fmtInt(SEED0)} okres to ${fmtInt(z3.d.period)}.`,
      },
      {
        id: 'e',
        text: optText('e'),
        correct: z3.e.k.full,
        why: `Kusi, bo ${fmtInt(z3.e.a)} − 1 = ${fmtInt(z3.e.k.am1)} dzieli się przez 2 i przez 5, a przyrost ${fmtInt(z3.e.c)} jest w porządku. Ale ${fmtInt(Z3.m)} dzieli się przez 4, a ${fmtInt(z3.e.k.am1)} nie — z ziarna ${fmtInt(SEED0)} okres to ${fmtInt(z3.e.period)}.`,
      },
    ],
    hints: [
      `Rozłóż ${fmtInt(Z3.m)} na czynniki pierwsze i przy każdej parze sprawdź po kolei trzy warunki.`,
      `${fmtInt(Z3.m)} = 2 × 2 × 5 × 5: mnożnik − 1 musi dzielić się przez 2, przez 5 i (bo ${fmtInt(Z3.m)} dzieli się przez 4) przez 4, czyli przez 4 × 5 = ${fmtInt(LCM100)}. Przyrost nie może być parzysty ani podzielny przez 5.`,
      `Mnożnik − 1 dla kolejnych par: ${Z3.options.map((o) => fmtInt(o.a - 1)).join(', ')}. Przez ${fmtInt(LCM100)} dzielą się tylko ${fmtInt(z3.a.k.am1)} i ${fmtInt(z3.c.k.am1)} (pary pierwsza i trzecia). Ich przyrosty ${fmtInt(z3.a.c)} i ${fmtInt(z3.c.c)} nie dzielą się ani przez 2, ani przez 5. Pełny okres mają więc pary pierwsza i trzecia.`,
    ],
    explanation: `Dla zakresu ${fmtInt(Z3.m)} reguła skraca się do: mnożnik − 1 podzielny przez ${fmtInt(LCM100)}, przyrost niepodzielny ani przez 2, ani przez 5. Spełniają ją tylko pary (${fmtInt(z3.a.a)}, ${fmtInt(z3.a.c)}) i (${fmtInt(z3.c.a)}, ${fmtInt(z3.c.c)}).`,
    samples: { correct: Z3.options.filter((o) => z3[o.id].k.full).map((o) => o.id), wrong: ['a', 'e'] },
  },
  {
    kind: 'predykcja',
    id: '4.4-z4',
    title: 'Generator bez przyrostu',
    prompt: `Generator bez przyrostu: \`${recipe(MULT0.a, MULT0.c)}\`. Z ziarna ${fmtInt(Z4_SEED_A)} okres wynosi ${fmtInt(Z4_GIVEN)}. **A z ziarna ${fmtInt(Z4_SEED_B)}?** Wpisz liczbę od 1 do ${fmtInt(M)}.`,
    input: { type: 'number', min: 1, max: M, step: 1, format: (v) => stanow(v) },
    demo: zeroDemo,
    hints: [
      `Bez przyrostu stan tylko się mnoży. Czy z parzystego ziarna da się kiedyś dojść do liczby nieparzystej?`,
      `Z ziarna ${fmtInt(Z4_SEED_B)} wszystkie stany są parzyste, czyli generator ma do dyspozycji najwyżej połowę tarczy. Policz kilka kroków: ${orbit(Z4_SEED_B, MULT0.a, MULT0.c).slice(0, 3).map(fmtInt).join(', ')}…`,
      `Kolejne stany z ziarna ${fmtInt(Z4_SEED_B)}: ${orbit(Z4_SEED_B, MULT0.a, MULT0.c).map(fmtInt).join(', ')}, a potem znowu ${fmtInt(Z4_SEED_B)}. To ${fmtInt(Z4_TRUTH)} różnych stanów, więc okres to ${fmtInt(Z4_TRUTH)}.`,
    ],
    explanation: `Przy przyroście 0 parzyste ziarno zostaje parzyste na zawsze — połowa tarczy jest dla niego niedostępna, a pętla jest krótsza niż z ziarna ${fmtInt(Z4_SEED_A)}.`,
    reveal(answer, state) {
      const [pa, pb] = (state as ZeroState).periods;
      const a = Math.round(Number(answer));
      const truth = stanow(pb);
      if (a === pb) return { truthText: truth, verdict: 'trafione', comment: `Tak. Z ziarna ${fmtInt(Z4_SEED_B)} stany są parzyste, a pętla ma ${stanow(pb)} wobec ${fmtInt(pa)} z ziarna ${fmtInt(Z4_SEED_A)}. Przy przyroście 0 parzyste ziarno zostaje parzyste na zawsze.` };
      if (a === pa) return { truthText: truth, verdict: 'daleko', comment: `${fmtInt(pa)} to okres z ziarna ${fmtInt(Z4_SEED_A)}. Okres zależy od ziarna: parzyste ziarno zostaje parzyste, więc ma do dyspozycji tylko połowę tarczy i krótszą pętlę — ${stanow(pb)}. Scena pokazuje obie pętle.` };
      if (a === pb / 2) return { truthText: truth, verdict: 'blisko', comment: `Blisko, ale pętla z ziarna ${fmtInt(Z4_SEED_B)} ma ${stanow(pb)}, a z ziarna ${fmtInt(Z4_SEED_A)} — ${stanow(pa)}. Parzyste ziarno zostaje parzyste, więc ma do dyspozycji tylko połowę tarczy. Scena pokazuje obie pętle.` };
      return { truthText: truth, verdict: 'daleko', comment: `Bez przyrostu stan tylko się mnoży, więc z parzystego ziarna nie da się dojść do liczby nieparzystej. Połowa tarczy jest niedostępna, a pętla z ziarna ${fmtInt(Z4_SEED_B)} ma ${stanow(pb)}.` };
    },
    samples: { correct: Z4_TRUTH, wrong: M },
  },
  {
    kind: 'znajdz-blad',
    id: '4.4-z5',
    title: 'Numery sesji testowych',
    prompt: '**Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `Analityk dobiera generator do numerowania testowych sesji: zakres ${fmtInt(BIG.m)}, mnożnik ${fmtInt(BIG.a)}, przyrost ${fmtInt(BIG.c)}.`,
    segments: [
      { id: 's1', text: `Przyrost ${fmtInt(BIG.c)} nie ma wspólnego dzielnika z milionem.`, isError: false, why: `Dobrze: milion to iloczyn samych dwójek i piątek, a ${fmtInt(BIG.c)} nie dzieli się ani przez 2, ani przez 5.` },
      { id: 's2', text: `Mnożnik − 1 = ${fmtInt(BIG_K.am1)} dzieli się przez 2 i przez 5, czyli przez wszystkie liczby pierwsze zakresu.`, isError: false, why: 'Dobrze: jedyne liczby pierwsze dzielące milion to 2 i 5.' },
      {
        id: 's3',
        text: 'Więc generator ma pełny okres: milion numerów bez powtórzeń.',
        isError: true,
        why: `Pominięty warunek 3: milion dzieli się przez 4, a ${fmtInt(BIG_K.am1)} nie. Okres wynosi ${fmtInt(bigPeriod(BIG.a))}, czyli połowę zakresu.`,
      },
      {
        id: 's4',
        text: 'Gdyby okres był za krótki, wystarczyłoby zmienić ziarno.',
        isError: true,
        why: `Przy pełnym okresie ziarno nie ma znaczenia, a przy tym przepisie każde ziarno leży na pętli długości ${fmtInt(bigPeriod(BIG.a))}. Zmiana ziarna niczego nie naprawi — trzeba zmienić mnożnik.`,
      },
    ],
    correctReasoning: `Warunki 1 i 2 są spełnione, ale zawodzi warunek 3: ${fmtInt(BIG.m)} dzieli się przez 4, a ${fmtInt(BIG_K.am1)} nie, więc okres to ${fmtInt(bigPeriod(BIG.a))}. Poprawka: mnożnik z resztą 1 z dzielenia przez ${fmtInt(LCM100)}, na przykład ${fmtInt(BIG.fixA)} (${fmtInt(BIG.fixA)} − 1 = ${fmtInt(BIG_FIX_K.am1)} dzieli się przez 2, 4 i 5). Wtedy wszystkie trzy warunki są spełnione${BIG_FIX_K.full ? ' i okres wynosi pełny milion' : ''}.`,
    hints: [
      'Przy każdym fragmencie sprawdź, który z trzech warunków dotyczy — i czy żaden nie został pominięty.',
      'Milion dzieli się przez 4. Co wtedy mówi trzeci warunek o mnożniku − 1? A czy przy złym przepisie ziarno coś zmienia?',
      `Błędne są fragmenty trzeci i czwarty. Trzeci: ${fmtInt(BIG_K.am1)} nie dzieli się przez 4, więc okres to ${fmtInt(bigPeriod(BIG.a))}, nie milion. Czwarty: przy tym przepisie wszystkie ziarna leżą na pętlach tej samej długości, więc zmiana ziarna nic nie da. Pierwsze dwa fragmenty są poprawne.`,
    ],
    explanation: 'Trzy warunki trzeba sprawdzić wszystkie: dwa spełnione nie wystarczą. A krótki okres z powodu złego mnożnika naprawia się mnożnikiem, nie ziarnem.',
    samples: { correct: ['s3', 's4'], wrong: ['s3'] },
  },
];
