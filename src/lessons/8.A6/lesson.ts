/**
 * LEKCJA 8.A6 „Test z dla odsetka” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.A6.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, plural } from '../../engine/format';
import { buildTestCard, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import type { TestResult } from '../../stats/htest';
import {
  ALPHA, ENTRIES, MIN_EXPECTED, RARE_K, RARE_N, RARE_P0, REF, SIM_AXIS_WIDTH, STREAM_DATA, WEEKS,
  bellGap, centre, countOf, drawWeek, exactIn, exactMirrorFrom, lessonData, spread, symmetricP, zResult, zScore, type Data,
} from './model';
import { MAIN_NULL, authorActors, pText, type Extra } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Extra>;

export const PREDICT_BELL = '8.A6-p-dzwon';
export const PREDICT_RARE = '8.A6-p-rzadki';

/** Kolejność kroków (numery do odsyłaczy „w kroku N”). */
const ORDER = ['dane', 'dzwon', 'miara', 'rzadki', 'zalozenia', 'efekt', 'symulacja', 'odpowiedz'] as const;
type StepId = (typeof ORDER)[number];
const stepNo = (id: StepId): number => ORDER.indexOf(id) + 1;

const refPct = fmtPct(REF);
const refNum = fmtNum(REF, 1);
const smoothNum = fmtNum(1 - REF, 1);
const rareNum = fmtNum(RARE_P0, 2);
const entriesW = (n: number): string => fmtCount(n, 'wejście', 'wejścia', 'wejść');
const sessionsW = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const errorsW = (k: number): string => fmtCount(k, 'błąd', 'błędy', 'błędów');
/** „W 200 sesjach” — miejscownik po „w/przy”. */
const sessionsAt = (n: number): string => fmtCountCase(n, 'sesji', 'sesjach');
const minE = fmtInt(MIN_EXPECTED);
const alphaTxt = fmtFixed(ALPHA, 2);

/** Liczby kroków głównych (z danych i wyniku testu). */
export function nums(c: { data: Data; result: TestResult }) {
  const n = c.data.entries.length;
  const k = countOf(c.data.entries);
  const share = k / n;
  const z = zScore(k, n, REF);
  const zc = zScore(k, n, REF, { continuity: true });
  const ci = c.result.ci ?? { lower: NaN, upper: NaN, level: 0.95 };
  return {
    n, k, share, z: z.z, se: z.se, p: z.p, sf: normalSf(Math.abs(z.z)), pc: zc.p, zc: zc.z,
    exact: exactIn(c.result), mirror: exactMirrorFrom(k, n, REF), sym: symmetricP(k, n, REF),
    mu: centre(n, REF), sd: spread(n, REF), variance: n * REF * (1 - REF), under: (REF * (1 - REF)) / n,
    diff: share - REF, rr: share / REF, lo: ci.lower, hi: ci.upper, level: ci.level, gap: bellGap(n, REF),
  };
}

/** Liczby przypadku rzadkiego (stałe). */
const R = (() => {
  const z = zScore(RARE_K, RARE_N, RARE_P0);
  const zc = zScore(RARE_K, RARE_N, RARE_P0, { continuity: true });
  return {
    phat: RARE_K / RARE_N, se: z.se, z: z.z, p: z.p, sf: normalSf(Math.abs(z.z)), pc: zc.p,
    exact: exactIn(zResult(RARE_K, RARE_N, RARE_P0)), expected: RARE_N * RARE_P0, smooth: RARE_N * (1 - RARE_P0),
  };
})();

// ───────────────────────────── wzory ─────────────────────────────

const TAILS = 2;

function pFormula(z: number, p: number): LiveFormula {
  return formula(term('wartość p z dzwonu', p, 4, 'p'), [term('liczba ogonów', TAILS, 0), '×', term('pole jednego ogona dzwonu za z', normalSf(Math.abs(z)), 5, 'ogon')], 'Dzwon standardowy, obie strony.');
}

function measureFormulas(c: C): LiveFormula[] {
  const v = nums(c);
  return [
    formula(term('odsetek przycięć', v.share, 3, 'przyciecie'), [term('przycięcia', v.k, 0), '/', term('wejścia', v.n, 0)]),
    formula(term('różnica od wartości odniesienia', v.diff, 3, 'sygnal'), [term('odsetek', v.share, 3), '−', term('wartość odniesienia', REF, 3)]),
    formula(term('liczba pod pierwiastkiem', v.under, 6, 'szum'), [term('wartość odniesienia', REF, 1), '×', term('(1 − wartość odniesienia)', 1 - REF, 1), '/', term('wejścia', v.n, 0)]),
    formula(term('błąd standardowy', v.se, 5, 'szum'), ['√', term('liczba pod pierwiastkiem', v.under, 6)], 'Z wartości odniesienia, nie z wyniku.'),
    formula(term('z', v.z, 2, 'sygnal'), [term('różnica', v.diff, 3), '/', term('błąd standardowy', v.se, 5)]),
    pFormula(v.z, v.p),
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

const BELL_GAP = bellGap(ENTRIES, REF);
const MU = centre(ENTRIES, REF);

const predictBell: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BELL,
  title: 'jak dobrze dzwon nakryje słupki',
  prompt: `Pod spodem stoją słupki: szansa każdej liczby przycięć na ${entriesW(ENTRIES)}, gdyby szansa przycięcia nadal wynosiła ${refPct}. Zaraz nałożymy na nie dzwon o tym samym środku i rozrzucie. **Jak dobrze dzwon nakryje słupki?**`,
  input: { type: 'choice', options: [{ id: 'ideal', text: 'prawie idealnie' }, { id: 'krzywo', text: 'widocznie krzywo' }, { id: 'nie', text: 'zupełnie nie' }] },
  hints: [
    'Przy dużej liczbie wejść liczba przycięć zbiera się wokół swojego środka symetrycznie.',
    'Pytanie brzmi, czy po obu stronach środka są duże liczby: i przycięć, i gładkich wejść.',
    `Spodziewamy się ${fmtInt(ENTRIES)} × ${refNum} = ${fmtInt(MU)} przycięć i ${fmtInt(ENTRIES)} × ${smoothNum} = ${fmtInt(ENTRIES - MU)} gładkich wejść; obu jest dużo.`,
  ],
  explanation: 'Gdy w obu kategoriach spodziewamy się dużo wejść, rozkład dwumianowy jest prawie symetryczny i dzwon go dobrze przybliża.',
  reveal: (answer) => {
    const gap = fmtPct(BELL_GAP, 1);
    const ok = answer === 'ideal';
    return {
      truthText: 'prawie idealnie',
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? `Tak: największa różnica między słupkiem a dzwonem to ${gap} wysokości najwyższego słupka. Spodziewamy się ${fmtInt(MU)} przycięć i ${fmtInt(ENTRIES - MU)} gładkich wejść, więc obu jest dużo.`
        : `Różnice istnieją, ale są drobne: największa to ${gap} wysokości najwyższego słupka. Spodziewamy się ${fmtInt(MU)} przycięć i ${fmtInt(ENTRIES - MU)} gładkich wejść, więc słupki są prawie symetryczne.`,
    };
  },
  samples: { correct: 'ideal', wrong: 'nie' },
};

const predictRare: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RARE,
  title: 'dzwon kontra test dokładny',
  prompt: `Błąd ładowania sceny zdarza się według normy w ${fmtPct(RARE_P0)} sesji. W ${sessionsAt(RARE_N)} padło ${errorsW(RARE_K)}. Policzymy wartość p dwa razy: dzwonem (jak w poprzednim kroku) i testem dokładnym ze słupków. **Jak wyjdzie p z dzwonu w porównaniu z p z testu dokładnego?**`,
  input: { type: 'choice', options: [{ id: 'mniejsze', text: 'z dzwonu mniejsze' }, { id: 'wieksze', text: 'z dzwonu większe' }, { id: 'takie', text: 'praktycznie takie samo' }] },
  hints: [
    'Dzwon jest symetryczny, a słupki przy rzadkim zdarzeniu leżą przy zerze i mają długi ogon w prawo.',
    `Słupek zera jest wysoki, a dzwon kładzie część swojej masy poniżej zera, gdzie wyników nie ma. Porównaj, ile szansy zostawiają za wynikiem ${fmtInt(RARE_K)} słupki, a ile ogon dzwonu za tym samym miejscem.`,
    `Dzwon liczy ogon wyniku ${fmtInt(RARE_K)} jako cieńszy niż naprawdę, więc wynik wydaje mu się rzadszy, niż jest.`,
  ],
  explanation: 'Dzwon niedoszacowuje grubego prawego ogona słupków, więc wynik wygląda na rzadszy, niż naprawdę jest: p z dzwonu wychodzi za małe.',
  reveal: (answer) => {
    const pz = pText(R.p);
    const pe = pText(R.exact);
    const verdict = answer === 'mniejsze' ? 'trafione' : 'daleko';
    const comment =
      answer === 'mniejsze'
        ? `Tak: dzwon daje p = ${pz}, test dokładny p = ${pe}. Dzwon ogłasza alarm (poniżej ${alphaTxt}), a test dokładny nie.`
        : answer === 'takie'
          ? `Nie: ${fmtInt(RARE_N)} sesji wygląda na dużo, ale liczy się liczba spodziewanych błędów (${fmtInt(R.expected)}). Dzwon daje p = ${pz}, test dokładny p = ${pe}.`
          : `Odwrotnie: dzwon daje p = ${pz}, czyli mniej niż test dokładny (${pe}). Dzwon niedoszacowuje prawego ogona słupków.`;
    return { truthText: `dzwon ${pz}, dokładnie ${pe}`, verdict, comment };
  },
  samples: { correct: 'mniejsze', wrong: 'takie' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const v = nums(c);
      return `Produkcja przysłała ${entriesW(v.n)} do Tunelu, po jednym losowym wejściu z ${fmtInt(v.n)} różnych sesji (to zapewnia niezależność wejść, zob. 8.A5). Przycięcie wystąpiło ${fmtCount(v.k, 'raz', 'razy', 'razy')}. Odsetek = przycięcia / wejścia = ${fmtInt(v.k)} / ${fmtInt(v.n)} = ${fmtPct(v.share, 1)}. [[wartość odniesienia|Wartością odniesienia]] (reference value) jest dawna szansa przycięcia, ${refPct}: przy niej spodziewalibyśmy się ${fmtInt(v.n)} × ${refNum} = ${fmtInt(v.mu)} przycięć. Na scenie wejścia leżą w siatce (pomarańczowe: przycięcie), a pod spodem stoi już świat bez efektu ze słupkami; podpis „p = ${fmtP(c.result.pValue)}” pod słupkami to [[wartość p]] policzona skrótem z kroku ${stepNo('miara')}. Zapalone słupki to wyniki co najmniej tak skrajne według testu dokładnego (zob. 8.A5): ich pole wynosi ${pText(v.exact)}.`;
    },
    why: (c) => `Przy ${fmtInt(nums(c).n)} niezależnych wejściach możliwych wyników jest ${fmtInt(nums(c).n + 1)}: liczba przycięć od 0 do ${fmtInt(nums(c).n)}, każda z własnym słupkiem. Szukamy skrótu, który zastąpi dodawanie słupków jedną liczbą.`,
    formulas: (c) => {
      const v = nums(c);
      return [
        formula(term('odsetek przycięć', v.share, 3, 'przyciecie'), [term('przycięcia', v.k, 0, 'przyciecie'), '/', term('wejścia', v.n, 0)]),
        formula(term(`oczekiwane przycięcia przy ${refPct}`, v.mu, 0, 'norma'), [term('wejścia', v.n, 0), '×', term('wartość odniesienia', REF, 1, 'norma')]),
      ];
    },
    emphasize: () => ['zdarzenie', 'gladko'],
  },
  {
    id: 'dzwon',
    stage: 'swiat',
    title: 'Słupki wyglądają jak dzwon',
    predict: predictBell,
    what: (c) => {
      const v = nums(c);
      return `Gdyby szansa przycięcia nadal wynosiła ${refPct}, liczba przycięć na ${entriesW(v.n)} miałaby [[rozkład dwumianowy]] (zob. 3.2). To [[rozkład zerowy]] testu (zob. 8.A1): słupki pokazują szansę każdej liczby przycięć. Nakładamy na nie szary dzwon, czyli [[rozkład normalny]] (zob. 3.19), o tym samym środku i odchyleniu. Środek = wejścia × wartość odniesienia = ${fmtInt(v.n)} × ${refNum} = ${fmtInt(v.mu)}. Odchylenie = pierwiastek z (wejścia × wartość odniesienia × (1 − wartość odniesienia)): ${fmtInt(v.n)} × ${refNum} × ${smoothNum} = ${fmtInt(v.variance)}, a √${fmtInt(v.variance)} = ${fmtFixed(v.sd, 2)}. Największa różnica między słupkiem a dzwonem to ${fmtPct(v.gap, 1)} wysokości najwyższego słupka.`;
    },
    why: `Gdy w obu kategoriach, przyciętych i gładkich, spodziewamy się dużo wejść, dzwon prawie nie różni się od słupków. Wtedy zamiast dodawać słupki można mierzyć wynik w odchyleniach od środka dzwonu: to robi krok ${stepNo('miara')}.`,
    formulas: (c) => {
      const v = nums(c);
      return [
        formula(term('środek dzwonu', v.mu, 0, 'norma'), [term('wejścia', v.n, 0), '×', term('wartość odniesienia', REF, 1)]),
        formula(term('wariancja liczby przycięć', v.variance, 0, 'szum'), [term('wejścia', v.n, 0), '×', term('wartość odniesienia', REF, 1), '×', term('(1 − wartość odniesienia)', 1 - REF, 1)]),
        formula(term('odchylenie dzwonu', v.sd, 2, 'szum'), ['√', term('wariancja liczby przycięć', v.variance, 0)]),
      ];
    },
    animate: {
      duration: 2.5,
      lead: 'Rysujemy szary dzwon od lewej do prawej na tych samych słupkach.',
      frame: (prev, _next, t) => authorActors(prev, ease(t)),
    },
    emphasize: () => ['dzwon'],
    caption: 'Dolny pas: słupki dwumianowe i szary dzwon o tym samym środku i odchyleniu.',
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara testowa z',
    what: (c) => {
      const v = nums(c);
      return `[[test z dla odsetka|Test z dla odsetka]] (one-proportion z-test) mierzy, o ile błędów standardowych wynik leży od normy: z = (odsetek − wartość odniesienia) / błąd standardowy. [[błąd standardowy|Błąd standardowy]] (standard error) odsetka liczymy z **wartości odniesienia**, nie z wyniku: test pyta, jak wygląda świat bez efektu, więc rozrzut bierzemy z niego ([[przedział naiwny]] (zob. 6.6) liczy błąd z wyniku, bo szacuje, a nie testuje). Błąd standardowy = pierwiastek z (wartość odniesienia × (1 − wartość odniesienia) / wejścia) = √(${refNum} × ${smoothNum} / ${fmtInt(v.n)}) = √${fmtFixed(v.under, 6)} = ${fmtFixed(v.se, 5)}. Różnica = ${fmtFixed(v.share, 3)} − ${fmtFixed(REF, 3)} = ${fmtFixed(v.diff, 3)}, więc z = ${fmtFixed(v.diff, 3)} / ${fmtFixed(v.se, 5)} = ${fmtFixed(v.z, 2)}. Wartość p z dzwonu (obie strony) = ${fmtInt(TAILS)} × ${fmtFixed(v.sf, 5)} = ${pText(v.p)}. [[test dokładny|Test dokładny]] (zob. 8.A5) daje ${pText(v.exact)}.`;
    },
    why: (c) => `To ten sam wzór co w 8.A1: różnica od normy podzielona przez błąd standardowy. Zmienia się tylko błąd standardowy: tu to błąd odsetka (zob. 6.2). Jedna liczba z zastępuje dodawanie słupków, a wartość p ${pText(nums(c).p)} jest bardzo bliska ${pText(nums(c).exact)} z testu dokładnego.`,
    formulas: measureFormulas,
    emphasize: () => ['sygnal', 'szum'],
    caption: 'Środkowy pas: norma, wynik i kreski co jeden błąd standardowy; wynik leży tyle kresek od normy, ile wynosi |z|.',
  },
  {
    id: 'rzadki',
    stage: 'swiat',
    title: 'Gdzie się psuje',
    predict: predictRare,
    apply: () => ({ rare: true }),
    what: () =>
      `Przełączamy się na rzadsze zdarzenie: błąd ładowania sceny, który według normy zdarza się w ${fmtPct(RARE_P0)} sesji. Mamy ${sessionsW(RARE_N)} i ${errorsW(RARE_K)} (${fmtPct(R.phat, 1)}). Ten sam wzór: z = (${fmtFixed(R.phat, 3)} − ${fmtFixed(RARE_P0, 3)}) / ${fmtFixed(R.se, 5)} = ${fmtFixed(R.z, 2)}, więc dzwon daje p = ${pText(R.p)}, poniżej ${alphaTxt}. Test dokładny ze słupków daje p = ${pText(R.exact)}, powyżej ${alphaTxt}: dzwon ogłasza alarm, a test dokładny nie. Górny pas pokazuje powód: spodziewamy się tylko ${fmtInt(RARE_N)} × ${rareNum} = ${fmtInt(R.expected)} błędów, więc słupki są krzywe, słupek zera jest wysoki, a dzwon sięga poniżej zera, czyli w liczby błędów, których nie ma. Z [[poprawka na ciągłość|poprawką na ciągłość]] (zob. 3.19) dzwon daje p = ${pText(R.pc)}. Reguła: dzwon wolno stosować, gdy wejścia × wartość odniesienia ≥ ${minE} oraz wejścia × (1 − wartość odniesienia) ≥ ${minE}; tu ${fmtInt(RARE_N)} × ${rareNum} = ${fmtInt(R.expected)} i ${fmtInt(RARE_N)} × ${fmtNum(1 - RARE_P0, 2)} = ${fmtInt(R.smooth)}. Dolny pas zostaje z poprzedniego kroku dla porównania.`,
    why: `Liczy się liczba zdarzeń, nie liczba wierszy: ${sessionsW(RARE_N)} to dużo wierszy, ale przy normie ${fmtPct(RARE_P0)} spodziewamy się tylko ${fmtInt(R.expected)} błędów. Do takich słupków dzwon nie pasuje, więc wartość p z dzwonu nie jest wiarygodna.`,
    formulas: () => [
      formula(term('oczekiwane błędy', R.expected, 0, 'norma'), [term('sesje', RARE_N, 0), '×', term('wartość odniesienia', RARE_P0, 2)]),
      formula(term('z', R.z, 2, 'sygnal'), [term('różnica', R.phat - RARE_P0, 3), '/', term('błąd standardowy', R.se, 5)]),
      pFormula(R.z, R.p),
    ],
    emphasize: () => ['rzadki', 'sygnal', 'szum'],
    caption: 'Górny pas: błąd ładowania sceny, słupki i dzwon. Dolny pas: świat z poprzednich kroków, dla porównania.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    apply: () => ({ rare: false }),
    formulas: () => [
      formula(term('oczekiwane przycięcia', MU, 0, 'norma'), [term('wejścia', ENTRIES, 0), '×', term('wartość odniesienia', REF, 1)]),
      formula(term('oczekiwane gładkie wejścia', ENTRIES - MU, 0, 'norma'), [term('wejścia', ENTRIES, 0), '×', term('(1 − wartość odniesienia)', 1 - REF, 1)]),
    ],
    why: `Dzwon jest skrótem i skrót ma warunki: niezależność, ta sama szansa dla każdego wejścia, a przede wszystkim co najmniej ${minE} spodziewanych zdarzeń i tyle samo „nie-zdarzeń”. Tu ${fmtInt(MU)} i ${fmtInt(ENTRIES - MU)}, więc warunek stoi.`,
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const v = nums(c);
      const pp = v.diff * 100;
      return `Różnica = odsetek − wartość odniesienia = ${fmtNum(v.share * 100, 1)} − ${fmtNum(REF * 100, 1)} = ${fmtNum(pp, 1)} ${plural(pp, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')} ([[punkt procentowy]]). [[ryzyko względne|Ryzyko względne]] (relative risk) = odsetek / wartość odniesienia = ${fmtFixed(v.share, 3)} / ${fmtFixed(REF, 3)} = ${fmtFixed(v.rr, 2)}: szansa przycięcia to ok. ${fmtFixed(v.rr, 2)} dawnej. [[przedział wilsona|Przedział Wilsona]] ${fmtInt(v.level * 100)}% (zob. 6.6): ${fmtFixed(v.lo * 100, 2)} … ${fmtFixed(v.hi * 100, 2)}%. To zbiór wartości odniesienia, których ten sam test z nie odrzuca na poziomie ${fmtPct(ALPHA)}, więc górny koniec leży tuż pod normą ${fmtNum(REF * 100, 1)}%: wynik stoi na granicy.`;
    },
    why: (c) => {
      const v = nums(c);
      return `Poprawka mogła zmienić niewiele, a przedział mówi, że szansa przycięcia wynosi teraz od ok. ${fmtInt(Math.round(v.lo * 100))}% do ok. ${fmtInt(Math.round(v.hi * 100))}%. Sama wartość p tego nie pokaże.`;
    },
    formulas: (c) => {
      const v = nums(c);
      return [
        formula(term('różnica (punkty procentowe)', v.diff * 100, 1, 'sygnal'), [term('odsetek (%)', v.share * 100, 1), '−', term('wartość odniesienia (%)', REF * 100, 1)]),
        formula(term('ryzyko względne', v.rr, 2), [term('odsetek', v.share, 3), '/', term('wartość odniesienia', REF, 3)]),
      ];
    },
    emphasize: () => ['sygnal'],
    caption: 'Środkowy pas: różnica między wynikiem a normą.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const v = nums(c);
      const away = Math.round(Math.abs(v.k - v.mu));
      return `Zamiast dodawać słupki, losujemy: ${fmtInt(sim.values.length)} tygodni po ${entriesW(v.n)}, w każdym szansa przycięcia ${refPct}. Liczymy tygodnie, w których liczba przycięć leży co najmniej ${fmtInt(away)} od środka ${fmtInt(v.mu)}, czyli wynosi ${fmtInt(v.k)} lub mniej albo ${fmtInt(v.mu + away)} lub więcej. Takich tygodni było ${fmtInt(sim.extreme)}, czyli ${fmtPct(sim.extreme / sim.values.length, 2)}: wartość p z symulacji to ok. ${pText(sim.pValue)} (rachunek ze słupków dla tej samej reguły: ${pText(v.sym)}). Dla porównania: dzwon bez poprawki daje ${pText(v.p)}, dzwon z poprawką na ciągłość ${pText(v.pc)}, a test dokładny z 8.A5 ${pText(v.exact)}: liczy skrajne inaczej, bo bierze słupki nie wyższe niż słupek wyniku (${fmtInt(v.k)} lub mniej albo ${fmtInt(v.mirror)} lub więcej).`;
    },
    why: (c) => {
      const v = nums(c);
      return `Symulacja liczy słupek graniczny w całości, a dzwon bez poprawki tylko do połowy, dlatego dzwon bez poprawki daje mniej (${pText(v.p)}), a z poprawką prawie tyle co symulacja (${pText(v.pc)}). Przy wyniku na granicy ${alphaTxt} nawet konwencja liczenia brzegu zmienia decyzję, więc uczciwie piszemy: p ≈ ${alphaTxt}.`;
    },
    caption: 'Dolny pas: histogram wylosowanych tygodni; pomarańczowe słupki to tygodnie co najmniej tak odległe od środka jak wynik.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const v = nums(c);
      return `Odsetek przycięć w produkcji wyszedł niższy niż norma: ${fmtPct(v.share, 1)} wobec ${refPct} (przedział Wilsona ${fmtFixed(v.lo * 100, 2)} … ${fmtFixed(v.hi * 100, 2)}%), ale dowód stoi na granicy. Test z daje p = ${pText(v.p)}, z poprawką na ciągłość ${pText(v.pc)}, test dokładny ${pText(v.exact)}: uczciwy zapis to p ≈ ${alphaTxt}. Wcześniejsza próba testerów (zob. 8.A5) była mniejsza, a testerzy to nie produkcja. Dla rzadkich zdarzeń, takich jak błąd ładowania sceny (${fmtPct(RARE_P0)} sesji), dzwonu nie używamy: spodziewane ${errorsW(R.expected)} to za mało, a odpowiedź daje test dokładny.`;
    },
    why: 'Odpowiedź ma trzy części: wielkość z przedziałem, wartość p z nazwaną konwencją i warunek, przy którym dzwon w ogóle wolno stosować.',
    formulas: (c) => [pFormula(nums(c).z, nums(c).p)],
    emphasize: () => ['sygnal'],
  },
];

const card = buildTestCard<Data, Extra>({
  id: '8.A6',
  title: 'Kiedy słupki można zastąpić dzwonem — i kiedy dzwon kłamie?',
  cardName: 'z dla odsetka',
  level: 'pogłębienie',
  requires: ['8.A5'],
  defaultSeed: 1,
  question: (c) => {
    const v = nums(c);
    return `Tydzień po poprawce produkcja przysłała **${entriesW(v.n)} do Tunelu**, po jednym losowym wejściu z ${fmtInt(v.n)} różnych sesji. Przycięcie wystąpiło **${fmtCount(v.k, 'raz', 'razy', 'razy')}** (${fmtPct(v.share, 1)}). Norma sprzed poprawki: **${refPct}**. Przy ${fmtInt(v.n)} wejściach nikt nie sumuje słupków ręcznie: wystarczy dzwon? I czy ten sam skrót zadziała dla błędu ładowania sceny, który zdarza się w **${fmtPct(RARE_P0)}** sesji?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: (d) => zResult(countOf(d.entries), d.entries.length, REF, SIM_AXIS_WIDTH),
  card: {
    pytanie: `odsetek ≠ ${refPct}?`,
    dane: (c) => `${entriesW(c.data.entries.length)}, Tunel`,
    miara: (c) => `z = ${fmtFixed(nums(c).z, 2)}`,
    swiat: (c) => MAIN_NULL.short!(c.result),
    p: { value: (c) => `p = ${pText(nums(c).p)}`, at: 'miara' },
    efekt: (c) => `ryzyko względne ${fmtFixed(nums(c).rr, 2)}`,
  },
  nullDist: MAIN_NULL,
  simulation: {
    kind: 'permutation',
    name: `losowanie tygodni po ${fmtInt(ENTRIES)} wejść`,
    resamples: WEEKS,
    draw: (d, rng) => drawWeek(rng, d.entries.length, REF),
    observed: (d) => countOf(d.entries),
    axis: 'null',
    center: centre(ENTRIES, REF),
    lead: `Losujemy kolejne tygodnie po ${entriesW(ENTRIES)} z szansą przycięcia ${refPct} i liczymy przycięcia: histogram rośnie.`,
    unit: ['tydzień', 'tygodnie', 'tygodni'],
  },
  assumptions: [
    { short: 'wejścia niezależne, z jednej populacji', text: 'wejścia są niezależne i pochodzą z tej samej populacji: po jednym losowym wejściu z każdej sesji (zob. 8.A5);' },
    { short: `co najmniej ${minE} zdarzeń i ${minE} nie-zdarzeń`, text: `oczekujemy co najmniej ${minE} zdarzeń i tyle samo „nie-zdarzeń”: wejścia × wartość odniesienia ≥ ${minE} oraz wejścia × (1 − wartość odniesienia) ≥ ${minE} (tu ${fmtInt(MU)} i ${fmtInt(ENTRIES - MU)});` },
    { short: 'liczba wejść ustalona z góry', text: 'liczbę wejść ustalono z góry, a nie „liczymy, aż wyjdzie”.' },
  ],
  steps,
  scene: (c) => authorActors(c),
  caption: (c) =>
    c.reached('symulacja')
      ? 'Dolny pas: histogram wylosowanych tygodni; pomarańczowe słupki to tygodnie co najmniej tak odległe od środka jak wynik.'
      : c.reached('dzwon')
        ? 'Górny pas: wejścia; dolny: słupki świata bez efektu i szary dzwon.'
        : 'Wejścia do Tunelu po poprawce: pomarańczowe z przycięciem, niebieskie gładko; pod spodem słupki świata bez efektu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/** Szablon pisze w ściądze „(liczba tasowań + 1)”; tu nic się nie tasuje, losujemy tygodnie (życzenie do szablonu: dopełniacz jednostki symulacji). */
export const SIM_SHEET_UNIT = 'liczba wylosowanych tygodni';
export default {
  ...card,
  sheet: {
    ...card.sheet,
    words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', SIM_SHEET_UNIT) } : w)),
  },
};
