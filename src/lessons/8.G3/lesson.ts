/**
 * LEKCJA 8.G3 „Test Durbina–Watsona” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G3.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalPdf, stepOf, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { PredictTask } from '../../engine/types';
import {
  ALPHA,
  DW_LOWER,
  DW_NO_MEMORY,
  DW_SD,
  DW_UPPER,
  LEVEL,
  N,
  P_FLOOR,
  RESAMPLES,
  SKUTEK_WORLDS,
  WORLD,
  dwParts,
  dwTest,
  fitLine,
  honestOf,
  lessonData,
  signPattern,
  type Data,
  type Fit,
} from './model';
import { stepImage } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const fitMemo = new WeakMap<Data, Fit>();
const fitOf = (d: Data): Fit => {
  let f = fitMemo.get(d);
  if (!f) {
    f = fitLine(d.players, d.ms);
    fitMemo.set(d, f);
  }
  return f;
};

const r = (x: number, digits: number): number => Number(x.toFixed(digits));

/** Liczby z wyniku testu: DW krok po kroku. */
function dwNums(c: C) {
  const e = c.data.residuals;
  const parts = dwParts(e);
  const r1 = stepOf(c.result, 'acf1');
  const sqrtN = Math.sqrt(N);
  return { e, parts, r1, approx: DW_NO_MEMORY * (1 - r1), sqrtN, z: r1 * sqrtN, y0: c.data.ms[0] };
}

const min = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => Math.min(a, b), Infinity);
const max = (xs: ArrayLike<number>): number => Array.from(xs).reduce((a, b) => Math.max(a, b), -Infinity);

// ───────────────────────────── predykcja w kroku DW ─────────────────────────────

export const PREDICT_NO_MEMORY = '8.G3-p-bez-pamieci';

const predictNoMemory: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NO_MEMORY,
  title: 'Ile wyniesie ten ułamek bez pamięci reszt?',
  prompt:
    'Liczymy ułamek: suma kwadratów zmian reszt z minuty na minutę podzielona przez sumę kwadratów samych reszt. **Ile wyniesie ten ułamek, gdy reszty kolejnych minut nie mają żadnej pamięci** (każda to niezależny los)? Wpisz liczbę od 0 do 4.',
  input: { type: 'number', min: 0, max: 4, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: [
    'Zmiana reszty to różnica dwóch reszt. Bez pamięci obie są niezależne.',
    'Kwadrat różnicy dwóch niezależnych liczb o tym samym rozrzucie jest średnio kilka razy większy niż kwadrat jednej z nich.',
    'Różnica dwóch niezależnych liczb ma wariancję równą sumie dwóch wariancji, czyli 2 × wariancja jednej. Licznik jest więc średnio dwa razy większy od mianownika.',
  ],
  explanation: `Bez pamięci kwadrat zmiany (różnicy dwóch niezależnych reszt) jest średnio ${fmtInt(DW_NO_MEMORY)} razy większy niż kwadrat jednej reszty, więc ułamek wychodzi ok. ${fmtInt(DW_NO_MEMORY)}. Gdy sąsiednie reszty są podobne, zmiany są małe i ułamek spada w stronę zera; gdy się naprzemiennie mijają, rośnie w stronę czterech.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const off = Math.abs(a - DW_NO_MEMORY);
    const verdict = off <= 0.25 ? 'trafione' : off <= 0.6 ? 'blisko' : 'daleko';
    const comment =
      a < 0.5
        ? 'Zero oznaczałoby, że reszta nie zmienia się z minuty na minutę, czyli najsilniejszą pamięć dodatnią. Brak związku to środek skali, nie jej początek.'
        : a > 3.5
          ? 'Cztery to skrajna naprzemienność: każda reszta po przeciwnej stronie zera niż poprzednia. Brak pamięci leży w środku skali.'
          : verdict === 'trafione'
            ? 'Dobrze: kwadrat różnicy dwóch niezależnych reszt jest średnio dwa razy większy niż kwadrat jednej.'
            : 'Kierunek dobry, ale rachunek jest prosty: licznik jest średnio dwa razy większy od mianownika, więc wychodzi ok. 2.';
    return { truthText: `ok. ${fmtInt(DW_NO_MEMORY)}`, verdict, comment };
  },
  samples: { correct: DW_NO_MEMORY, wrong: 0 },
};

// ───────────────────────────── świat bez efektu: dzwon wokół 2 ─────────────────────────────

const nullDist: ContinuousNull = {
  kind: 'continuous',
  name: () => `przybliżenie dzwonem wokół ${fmtInt(DW_NO_MEMORY)}`,
  short: () => `dzwon wokół ${fmtInt(DW_NO_MEMORY)}`,
  axisTitle: 'miara DW',
  statLabel: 'DW',
  digits: 3,
  center: DW_NO_MEMORY,
  tails: 'two-sided',
  domain: () => [0, 4],
  pdf: (x) => normalPdf((x - DW_NO_MEMORY) / DW_SD) / DW_SD,
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const f = fitOf(c.data);
      return `${fmtInt(N)} kolejnych minut w Arenie: w każdej liczba graczy i średni czas klatki. Przez te punkty przechodzi [[prosta regresji]] (zob. 9.1): czas klatki = ${fmtFixed(f.intercept, 2)} + ${fmtFixed(f.slope, 3)} × gracze. Jej [[nachylenie]] to ${fmtFixed(f.slope, 3)} ms na gracza. Wzór na [[błąd standardowy]] daje ${fmtFixed(f.se, 4)}, a [[przedział ufności]] ${fmtInt(LEVEL * 100)}% to ${fmtFixed(f.slope, 3)} ± ${fmtFixed(f.margin, 3)} ms (p < ${fmtFixed(P_FLOOR, 6)}).`;
    },
    why: 'Ten przedział zakłada, że reszty kolejnych minut są niezależne, czyli że każda minuta to osobne losowanie. Wzór nie wie, że minuty idą po kolei. Sprawdzamy, czy to założenie stoi.',
    formulas: (c) => {
      const f = fitOf(c.data);
      const slope = r(f.slope, 3);
      const margin = r(f.margin, 3);
      return [
        formula(term('margines przedziału', margin, 3, 'wzor'), [term(`granica rozkładu t (${fmtCount(f.df, 'stopień', 'stopnie', 'stopni')} swobody)`, f.crit, 3), '×', term('błąd standardowy nachylenia', f.se, 4)]),
        formula(term('dolny koniec przedziału', r(slope - margin, 3), 3, 'wzor'), [term('nachylenie', slope, 3, 'prosta'), '−', term('margines przedziału', margin, 3)]),
        formula(term('górny koniec przedziału', r(slope + margin, 3), 3, 'wzor'), [term('nachylenie', slope, 3, 'prosta'), '+', term('margines przedziału', margin, 3)]),
      ];
    },
    emphasize: () => ['prosta', 'wzor'],
  },
  {
    id: 'reszty',
    stage: 'miara',
    title: 'Reszty w kolejności czasu',
    what: (c) => {
      const f = fitOf(c.data);
      const e0 = c.data.residuals[0];
      const s = signPattern(c.data.residuals);
      return `Reszta to czas klatki minus przewidywanie z prostej: odległość punktu od prostej (zob. 9.2). W minucie 1 prosta daje ${fmtFixed(f.fitted[0], 2)} ms, a było ${fmtFixed(c.data.ms[0], 1)} ms, więc reszta = ${fmtFixed(c.data.ms[0], 1)} − ${fmtFixed(f.fitted[0], 2)} = ${fmtFixed(e0, 2)} ms. Układamy wszystkie ${fmtInt(N)} reszt w kolejności minut. Znak reszty zmienia się tylko ${fmtCount(s.changes, 'raz', 'razy', 'razy')} na ${fmtInt(N - 1)} przejść (bez pamięci byłoby ok. ${fmtNum((N - 1) / 2, 1)}), a najdłuższa seria jednego znaku trwa ${fmtCount(s.longest, 'minutę', 'minuty', 'minut')}: reszty układają się w fale.`;
    },
    why: `Reszty to to, czego prosta nie wyjaśniła. Gdyby były niezależne, znak zmieniałby się mniej więcej co drugą minutę. Długie fale znaczą, że minuta pamięta poprzednią, a wtedy ${fmtInt(N)} punktów niesie mniej informacji, niż wzór zakłada.`,
    formulas: (c) => {
      const f = fitOf(c.data);
      return [formula(term('reszta w minucie 1', c.data.residuals[0], 2, 'reszty'), [term('czas klatki w minucie 1', c.data.ms[0], 1), '−', term('przewidywanie z prostej (przesunięcie + nachylenie × gracze)', f.fitted[0], 2)])];
    },
    emphasize: () => ['reszty'],
  },
  {
    id: 'dw',
    stage: 'miara',
    title: 'Statystyka Durbina–Watsona',
    predict: predictNoMemory,
    what: (c) => {
      const { e, parts, r1, approx } = dwNums(c);
      return `Dla każdej pary sąsiednich minut liczymy zmianę reszty (reszta w minucie t − reszta w minucie t − 1), np. z minuty 1 na 2: ${fmtFixed(e[1], 2)} − (${fmtFixed(e[0], 2)}) = ${fmtFixed(parts.changes[0], 2)} ms. Podnosimy zmiany do kwadratu i dodajemy. [[Statystyka Durbina–Watsona]] (Durbin–Watson statistic) to suma kwadratów zmian reszt podzielona przez sumę kwadratów reszt: DW = ${fmtFixed(parts.num, 2)} / ${fmtFixed(parts.den, 2)} = ${fmtFixed(parts.dw, 3)}. Wiąże się z [[autokorelacja|autokorelacją]] (autocorrelation) reszt przy opóźnieniu 1 (lag 1), czyli z korelacją reszty z poprzednią minutą: DW ≈ 2 × (1 − autokorelacja reszt przy opóźnieniu 1) = 2 × (1 − ${fmtFixed(r1, 3)}) = ${fmtFixed(approx, 2)}.`;
    },
    why: 'Gdy reszty pamiętają, sąsiednie są podobne, zmiany są małe i licznik maleje: DW spada poniżej 2. Gdy się naprzemiennie mijają, zmiany są duże i DW rośnie w stronę 4. Bez pamięci wychodzi ok. 2, bo kwadrat zmiany jest średnio dwa razy większy od kwadratu reszty.',
    formulas: (c) => {
      const { parts, r1, approx } = dwNums(c);
      return [
        formula(term('DW', parts.dw, 3, 'dw'), [term('suma kwadratów zmian reszt', parts.num, 2, 'zmiany'), '/', term('suma kwadratów reszt', parts.den, 2, 'reszty')]),
        formula(term('DW przybliżone', approx, 2, 'dw'), [term('dwa', DW_NO_MEMORY, 0), '×', '(', term('jeden', 1, 0), '−', term('autokorelacja reszt przy opóźnieniu 1', r1, 3), ')'], 'Przybliżenie jest dobre przy wielu punktach; brzegi szeregu je lekko psują.'),
      ];
    },
    animate: {
      duration: 4,
      lead: 'Między sąsiednimi słupkami reszt pojawiają się pomarańczowe schodki: każdy to jedna zmiana reszty z minuty na minutę.',
      frame: (_prev, next, t) => stepImage(next.data, fitOf(next.data), next.result.statistic, { top: 'bars', clamps: t, middle: 'znaki', signsOp: 1 - phase(t, 0, 0.25), ratioOp: phase(t, 0.75, 1) }),
    },
    emphasize: () => ['zmiany', 'reszty', 'dw'],
  },
  {
    id: 'tablica',
    stage: 'swiat',
    title: 'Odczyt z tablicy',
    what: (c) => {
      const { r1, sqrtN, z } = dwNums(c);
      const p = c.result.pValue;
      return `Dokładny rozkład DW zależy od wartości cechy (tu: liczby graczy), więc tablica podaje dla ${fmtInt(N)} punktów, jednej cechy i poziomu ${fmtPct(ALPHA)} dwie granice: dolną ${fmtFixed(DW_LOWER, 2)} i górną ${fmtFixed(DW_UPPER, 2)}. DW poniżej dolnej granicy potwierdza dodatnią pamięć reszt, między granicami test nie rozstrzyga, powyżej górnej nie ma dowodu pamięci; lustrzane granice dla naprzemienności to ${fmtFixed(4 - DW_UPPER, 2)} i ${fmtFixed(4 - DW_LOWER, 2)}. Nasze DW = ${fmtFixed(c.result.statistic, 3)} leży głęboko poniżej ${fmtFixed(DW_LOWER, 2)}. Przybliżona [[wartość p]] z dzwonu: z = autokorelacja × pierwiastek z liczby punktów = ${fmtFixed(r1, 3)} × ${fmtFixed(sqrtN, 2)} = ${fmtFixed(z, 2)}, p ≈ ${fmtFixed(p, 5)}.`;
    },
    why: 'Tablica podaje dwie granice, bo nie zna Twojej cechy, a między nimi uczciwie mówi „nie wiem”. Krzywa na dole to przybliżenie dzwonem wokół 2, z którego wychodzi wartość p. Przy tak małej wartości DW wniosek jest ten sam.',
    formulas: (c) => {
      const { r1, sqrtN, z } = dwNums(c);
      return [
        formula(term('z', z, 2, 'wynik'), [term('autokorelacja reszt przy opóźnieniu 1', r1, 3), '×', term('pierwiastek z liczby punktów', sqrtN, 2)]),
        formula(term('wartość p (przybliżona)', c.result.pValue, 5, 'p'), [term('pole obu ogonów dzwonu za z', c.result.pValue, 5, 'ogon')], 'Przybliżenie z dzwonu; dokładne p zależy od wartości cechy.'),
      ];
    },
    emphasize: () => ['dw', 'strefa', 'wynik', 'ogon', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Założenia (a), (b), (d) i (e) decydują, czy odczyt z tablicy jest uczciwy. Założenie (c) mówi, czego DW nie widzi: rytm co kilka punktów może istnieć mimo DW blisko 2 (pułapka 2).',
  },
  {
    id: 'skutek',
    stage: 'efekt',
    title: 'Skutek dla nachylenia',
    what: (c) => {
      const h = honestOf(fitOf(c.data));
      return `Ile to kosztuje? W świecie, z którego pochodzą te minuty (gracze i szum pamiętają poprzednią minutę z siłą ${fmtFixed(WORLD.phiX, 1)} i ${fmtFixed(WORLD.phiE, 1)}), wylosowaliśmy ${fmtInt(SKUTEK_WORLDS)} takich ${fmtInt(N)}-minutowych światów i w każdym dopasowaliśmy prostą. Typowy rozrzut nachylenia między światami to ${fmtFixed(h.s.spread, 4)} ms na gracza, a wzór na błąd standardowy obiecywał średnio ${fmtFixed(h.s.naive, 4)}: ${fmtFixed(h.s.spread, 4)} / ${fmtFixed(h.s.naive, 4)} = ${fmtFixed(h.factor, 2)} raza za mało. Margines z pamięcią: ${fmtFixed(h.factor, 2)} × ${fmtFixed(h.margin, 3)} = ${fmtFixed(h.margin2, 3)}, więc uczciwy przedział to ${fmtFixed(h.slope, 3)} − ${fmtFixed(h.margin2, 3)} = ${fmtFixed(h.lo, 3)} do ${fmtFixed(h.slope, 3)} + ${fmtFixed(h.margin2, 3)} = ${fmtFixed(h.hi, 3)}, czyli ok. ${fmtFixed(h.lo, 2)} … ${fmtFixed(h.hi, 2)} ms na gracza. Rozrzut jest ${fmtFixed(h.factor, 2)} raza większy, a wariancja ${fmtFixed(h.factor, 2)} × ${fmtFixed(h.factor, 2)} = ${fmtFixed(h.square, 2)} raza większa; to tak, jakby ${fmtInt(N)} minut niosło informację ${fmtInt(N)} / ${fmtFixed(h.square, 2)} = ${fmtFixed(h.nEff, 1)} niezależnych minut ([[efektywna liczebność]], effective sample size).`;
    },
    why: () => {
      const pq = WORLD.phiX * WORLD.phiE;
      return `Małe p nie naprawia zbyt wąskiego przedziału. Ale samo niskie DW nie mówi, o ile przedział jest za wąski: pamięć reszt szkodzi nachyleniu tylko wtedy, gdy liczba graczy też zmienia się płynnie w czasie. Przybliżenie: wariancja nachylenia rośnie ok. (1 + pamięć graczy × pamięć szumu) / (1 − pamięć graczy × pamięć szumu) = (1 + ${fmtFixed(WORLD.phiX, 1)} × ${fmtFixed(WORLD.phiE, 1)}) / (1 − ${fmtFixed(WORLD.phiX, 1)} × ${fmtFixed(WORLD.phiE, 1)}) = ${fmtFixed((1 + pq) / (1 - pq), 2)} raza, a rozrzut o pierwiastek z tego. Gdyby liczba graczy skakała z minuty na minutę bez pamięci, mnożnik byłby bliski 1 mimo tak samo niskiego DW (sprawdź suwakiem w piaskownicy). Dlatego mnożnik bierzemy z symulacji mechanizmu świata, a nie z samego DW. Znak wniosku się nie zmienia (nawet szeroki przedział nie obejmuje zera), ale margines ze wzoru obiecywał za dużo pewności.`;
    },
    formulas: (c) => {
      const h = honestOf(fitOf(c.data));
      return [
        formula(term('mnożnik', h.factor, 2, 'uczciwy'), [term('typowy rozrzut nachylenia między światami', h.s.spread, 4), '/', term('średni błąd standardowy ze wzoru', h.s.naive, 4)]),
        formula(term('margines z pamięcią', h.margin2, 3, 'uczciwy'), [term('mnożnik', h.factor, 2), '×', term('margines ze wzoru', h.margin, 3, 'wzor')]),
        formula(term('dolny koniec przedziału z pamięcią', h.lo, 3, 'uczciwy'), [term('nachylenie', h.slope, 3, 'prosta'), '−', term('margines z pamięcią', h.margin2, 3)]),
        formula(term('górny koniec przedziału z pamięcią', h.hi, 3, 'uczciwy'), [term('nachylenie', h.slope, 3, 'prosta'), '+', term('margines z pamięcią', h.margin2, 3)]),
      ];
    },
    emphasize: () => ['wzor', 'uczciwy'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Mieszamy kolejność ${fmtInt(N)} reszt losowo (te same liczby, ale bez pamięci w czasie) i liczymy DW od nowa. ${fmtInt(sim.values.length)} tasowań dało DW od ${fmtFixed(min(sim.values), 2)} do ${fmtFixed(max(sim.values), 2)}, wokół ${fmtInt(DW_NO_MEMORY)}. Wyników co najmniej tak odległych od ${fmtInt(DW_NO_MEMORY)} jak nasz (${fmtFixed(sim.observed, 3)}) było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtFixed(sim.pValue, 4)} (wzór: ${fmtFixed(c.result.pValue, 5)}).`;
    },
    why: 'Tasowanie nie potrzebuje tablicy ani przybliżenia dzwonem. Gdy daje ten sam wniosek, wzór był dobrym skrótem. Mówi tylko, że sama kolejność robi różnicę, a nie jak bardzo przedział nachylenia jest za wąski (to pokazał krok o skutku).',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const h = honestOf(fitOf(c.data));
      const m = fitOf(c.data).margin;
      return `Reszty kolejnych minut są silnie powiązane: DW = ${fmtFixed(c.result.statistic, 3)}, poniżej dolnej granicy ${fmtFixed(DW_LOWER, 2)}. Związek z liczbą graczy jest prawdziwy (nawet uczciwy przedział ${fmtFixed(h.lo, 2)} … ${fmtFixed(h.hi, 2)} ms na gracza nie obejmuje zera), ale „± ${fmtFixed(m, 3)}” było ok. ${fmtFixed(h.factor, 2)} raza za wąskie. Niskie DW znaczy, że błędowi ze wzoru nie można ufać; za mały jest wtedy, gdy cecha też zmienia się płynnie w czasie (w szeregach czasowych prawie zawsze — tu liczba graczy), i tym bardziej, im silniejsza pamięć obu.`;
    },
    why: 'Lekarstwa: dane zagregowane do dłuższych bloków, błędy standardowe odporne na autokorelację (HAC, Newey–West) albo [[bootstrap blokowy]] (zob. 6.9 i lekcja 9.3). Gęstszy zapis tego nie naprawia (zadanie 3), a DW widzi tylko sąsiednie minuty (pułapka 2).',
    formulas: (c) => {
      const { parts } = dwNums(c);
      return [formula(term('DW', parts.dw, 3, 'dw'), [term('suma kwadratów zmian reszt', parts.num, 2), '/', term('suma kwadratów reszt', parts.den, 2)])];
    },
    emphasize: () => ['dw', 'uczciwy', 'wzor'],
  },
];

export default buildTestCard<Data>({
  id: '8.G3',
  title: `Prosta przez ${N} minut — czy reszty pamiętają?`,
  cardName: 'Durbina–Watsona',
  level: 'pogłębienie',
  requires: ['8.G2'],
  defaultSeed: 1,
  question: (c) => {
    const f = fitOf(c.data);
    return `Analityk dopasował prostą do ${fmtInt(N)} kolejnych minut w Arenie: czas klatki kontra liczba graczy. Wyszło **czas klatki = ${fmtFixed(f.intercept, 2)} + ${fmtFixed(f.slope, 3)} × gracze**, nachylenie **${fmtFixed(f.slope, 3)} ± ${fmtFixed(f.margin, 3)} ms** na gracza (p < ${fmtFixed(P_FLOOR, 6)}). Reszty (odległości punktów od prostej) układają się w kolejności czasu w długie fale nad i pod zerem. Czy reszty kolejnych minut są ze sobą powiązane, a jeśli tak, ile warte jest to „± ${fmtFixed(f.margin, 3)}”?`;
  },
  data: () => lessonData(),
  test: dwTest,
  card: {
    pytanie: 'reszty pamiętają?',
    dane: () => `${fmtInt(N)} minut, ${fmtCount(1, 'cecha', 'cechy', 'cech')}`,
    miara: (c) => `DW = ${fmtFixed(c.result.statistic, 3)}`,
    p: (c) => `p ≈ ${fmtFixed(c.result.pValue, 5)}`,
    efekt: (c) => `${krotnie(honestOf(fitOf(c.data)).factor, 2)} za wąski`,
    symulacja: (c) => (c.sim ? `p ≈ ${fmtFixed(c.sim.pValue, 4)}` : '…'),
  },
  nullDist,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie reszt w czasie',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const buf = new Float64Array(d.residuals.length);
      return (rng) => {
        buf.set(d.residuals);
        rng.shuffle(buf);
        return dwParts(buf).dw;
      };
    }),
    axis: 'null',
    tails: 'two-sided',
    center: DW_NO_MEMORY,
    lead: `Mieszamy kolejność reszt w czasie i liczymy DW od nowa: histogram rośnie wokół ${fmtInt(DW_NO_MEMORY)}.`,
  },
  assumptions: [
    { short: 'prosta z przesunięciem', text: 'w modelu jest przesunięcie (wyraz wolny), a zależność od liczby graczy jest naprawdę prosta, bo krzywizna sama daje reszty o długich seriach;' },
    { short: 'równe odstępy w czasie', text: 'punkty leżą w równych odstępach czasu i są ułożone w kolejności czasu (wiersze posortowane po minucie), bo DW porównuje sąsiadów w czasie, a nie w tabeli (pułapka 1);' },
    { short: 'tylko sąsiednie minuty', text: 'test widzi tylko pamięć między sąsiednimi punktami, więc rytm co kilka minut czy dni może mu umknąć (pułapka 2);' },
    { short: 'bez wcześniejszych wartości', text: 'wśród cech nie ma wcześniejszych wartości czasu klatki (wtedy DW zaniża pamięć), a granice tablicy dotyczą jednej cechy i podanej liczby punktów;' },
    { short: 'reszty bliskie dzwonu', text: 'reszty mają rozkład bliski dzwonu; przy innym kształcie granice tablicy są tylko przybliżone.' },
  ],
  steps,
  scene: (c) => {
    const top = c.reached('reszty') ? 'bars' : 'scatter';
    const middle = c.reached('skutek') ? 'uczciwy' : c.reached('tablica') ? 'strefy' : c.reached('dw') ? 'ulamek' : c.reached('reszty') ? 'znaki' : 'wzor';
    return stepImage(c.data, fitOf(c.data), c.result.statistic, { top, clamps: c.reached('dw') ? 1 : 0, middle });
  },
  caption: (c) => (c.reached('swiat') ? 'Górny pas: reszty w czasie. Środkowy: odczyt z tablicy i przedział nachylenia. Dolny: świat bez pamięci.' : c.reached('reszty') ? 'Słupki to reszty kolejnych minut: nad zerem i pod zerem.' : 'Każda kropka to jedna minuta w Arenie.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
