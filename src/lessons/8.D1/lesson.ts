/**
 * LEKCJA 8.D1 „Analiza wariancji jednoczynnikowa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.D1.md. Kluczowy obraz (tory buildów w 3D, kwadraty, wieże) — scene.ts.
 * Ponad szablon: w kroku „Średnie kwadraty” druga nakładka — klasyczna tabela analizy wariancji (pas dolny, który
 * do kroku ze światem bez efektu jest pusty).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, term, type CardCtx, type CardState, type CardStep } from '../../engine/testCard';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, TableOverlay } from '../../engine/types';
import type { TestResult } from '../../stats/htest';
import { ALPHA, BUILDS, BUILD_LABELS, DOMAIN, RESAMPLES, anova, expectedNullF, fCrit, lessonData, parts, shuffleDraw, type Data } from './model';
import { CARD_REGION, CARD_UPP, THETA_MAX, lanes, mixPose, type Pose } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const f1 = (v: number): string => fmtFixed(v, 1);
const f2 = (v: number): string => fmtFixed(v, 2);
const f3 = (v: number): string => fmtFixed(v, 3);

/** Liczby kroków (z danych; sumy kwadratów z 1 miejscem, w torach z 2, średnie kwadraty z 3, F z 2). */
export function nums(d: Data, r: TestResult) {
  const p = parts(d.groups);
  const k = d.groups.length;
  const n = p.sizes.reduce((a, b) => a + b, 0);
  const eta = r.effects.find((e) => e.key === 'etaSquared')?.value ?? p.between / p.total;
  return { ...p, k, n, perGroup: p.sizes[0], eta, pValue: r.pValue, crit: fCrit(p.dfBetween, p.dfWithin) };
}
const numsOf = (c: C) => nums(c.data, c.result);

const meansText = (c: C): string => numsOf(c).means.map(f1).join(' / ');

// ───────────────────────────── obraz ─────────────────────────────

function poseOf(c: C): Pose {
  const q = numsOf(c);
  const r = (id: string): number => (c.reached(id) ? 1 : 0);
  const front = c.reached('calkowita') && !c.reached('wewnatrz');
  const summary = c.reached('miedzy')
    ? `całkowita ${f1(q.total)} = między ${f1(q.between)} + wewnątrz ${f1(q.within)}`
    : c.reached('wewnatrz')
      ? `całkowita ${f1(q.total)}, z tego wewnątrz ${f1(q.within)}`
      : c.reached('calkowita')
        ? `suma kwadratów całkowita ${f1(q.total)}`
        : c.reached('dane')
          ? `średnia ogólna ${f1(q.grand)} ms`
          : `${fmtCount(q.n, 'sesja', 'sesje', 'sesji')}, ${fmtCount(q.k, 'build', 'buildy', 'buildów')}`;
  return {
    theta: front ? 0 : THETA_MAX,
    means: r('dane'),
    own: r('wewnatrz'),
    ownAlpha: r('calkowita'),
    between: r('miedzy'),
    towers: { total: r('calkowita'), within: r('wewnatrz'), between: r('miedzy') },
    summary,
  };
}

const sceneOf = (d: Data, pose: Pose) => lanes(d.groups, { region: CARD_REGION, upp: CARD_UPP, names: BUILD_LABELS, domain: DOMAIN, squareRoom: true, ...pose });

const poseAnimation = (duration: number, lead: string): CardStep<Data>['animate'] => ({
  duration,
  lead,
  frame: (prev, next, t) => sceneOf(next.data, mixPose(poseOf(prev), poseOf(next), ease(t))),
});

// ───────────────────────────── wzory ─────────────────────────────

function laneMeanFormulas(c: C): LiveFormula[] {
  const q = numsOf(c);
  return c.data.groups.map((g, j) =>
    formula(term(`średnia buildu ${BUILDS[j]}`, q.means[j], 1, 'srednia-toru'), [term('suma czasów sesji toru', g.reduce((a, b) => a + b, 0), 1, 'sesje'), '/', term('liczba sesji w torze', g.length, 0)]),
  );
}

function totalFormula(c: C): LiveFormula {
  const q = numsOf(c);
  const laneTotals = c.data.groups.map((g) => g.reduce((a, v) => a + (v - q.grand) ** 2, 0));
  const expr: LiveFormula['expr'] = [];
  laneTotals.forEach((v, j) => {
    if (j > 0) expr.push('+');
    expr.push(term(`kwadraty od średniej ogólnej, build ${BUILDS[j]}`, v, 2));
  });
  return formula(term('suma kwadratów całkowita', q.total, 1, 'calkowita'), expr);
}

function withinFormula(c: C): LiveFormula {
  const q = numsOf(c);
  const expr: LiveFormula['expr'] = [];
  q.withinByGroup.forEach((v, j) => {
    if (j > 0) expr.push('+');
    expr.push(term(`kwadraty od średniej toru, build ${BUILDS[j]}`, v, 2, 'wewnatrz'));
  });
  return formula(term('suma kwadratów wewnątrz', q.within, 1, 'wewnatrz'), expr);
}

function betweenFormulas(c: C): LiveFormula[] {
  const q = numsOf(c);
  const expr: LiveFormula['expr'] = [];
  q.means.forEach((m, j) => {
    if (j > 0) expr.push('+');
    expr.push(term(`(średnia buildu ${BUILDS[j]} − średnia ogólna)²`, (m - q.grand) ** 2, 2, 'miedzy'));
  });
  return [
    formula(term('suma (średnia toru − średnia ogólna)²', q.meanDevSq, 2), expr),
    formula(term('suma kwadratów między', q.between, 1, 'miedzy'), [term('liczba sesji w torze', q.perGroup, 0), '×', term('suma (średnia toru − średnia ogólna)²', q.meanDevSq, 2)]),
    formula(term('suma kwadratów całkowita', q.total, 1, 'calkowita'), [term('suma kwadratów między', q.between, 1, 'miedzy'), '+', term('suma kwadratów wewnątrz', q.within, 1, 'wewnatrz')]),
  ];
}

function msFormulas(c: C): LiveFormula[] {
  const q = numsOf(c);
  return [
    formula(term('stopnie swobody między', q.dfBetween, 0), [term('liczba grup', q.k, 0), '−', '1']),
    formula(term('stopnie swobody wewnątrz', q.dfWithin, 0), [term('liczba sesji', q.n, 0), '−', term('liczba grup', q.k, 0)]),
    formula(term('średni kwadrat między', q.msBetween, 3, 'miedzy'), [term('suma kwadratów między', q.between, 1, 'miedzy'), '/', term('stopnie swobody między', q.dfBetween, 0)]),
    formula(term('średni kwadrat wewnątrz', q.msWithin, 3, 'wewnatrz'), [term('suma kwadratów wewnątrz', q.within, 1, 'wewnatrz'), '/', term('stopnie swobody wewnątrz', q.dfWithin, 0)]),
  ];
}

const fFormula = (c: C): LiveFormula => {
  const q = numsOf(c);
  return formula(term('F', q.F, 2, 'F'), [term('średni kwadrat między', q.msBetween, 3, 'miedzy'), '/', term('średni kwadrat wewnątrz', q.msWithin, 3, 'wewnatrz')]);
};

// ───────────────────────────── predykcja przed krokiem F ─────────────────────────────

export const PREDICT_NULL_F = '8.D1-p-bez-efektu';
const P_DF = parts(lessonData().groups).dfWithin;
const P_TRUTH = expectedNullF(P_DF);
const P_N = lessonData().groups[0].length;

export function nullFVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(a - P_TRUTH);
  if (d <= 0.15) return 'trafione';
  if (a <= 0.3) return 'daleko'; // „bez efektu nie ma różnic średnich” — nazwana pomyłka
  return d <= 0.6 ? 'blisko' : 'daleko';
}

const predictNullF: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_NULL_F,
  title: 'Iloraz bez efektu',
  prompt: 'Gdyby buildy nie różniły się wcale, ile wynosiłby iloraz „średni kwadrat między / średni kwadrat wewnątrz” — średnio, w wielu takich badaniach?',
  input: { type: 'number', min: 0, max: 10, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'Bez efektu średnie torów i tak trochę pływają.',
    'Oba średnie kwadraty mierzą wtedy ten sam szum sesji, tylko innymi drogami.',
    `Iloraz dwóch miar tego samego szumu wynosi średnio ok. 1 (dokładnie stopnie wewnątrz / (stopnie wewnątrz − 2) = ${fmtInt(P_DF)} / ${fmtInt(P_DF - 2)} = ${f2(P_TRUTH)}).`,
  ],
  explanation: `Bez efektu średni kwadrat między nie jest zerem: średnie z ${fmtInt(P_N)} sesji pływają o tyle, ile pozwala szum. Mierzy więc ten sam szum co średni kwadrat wewnątrz i iloraz kręci się wokół 1.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const verdict = nullFVerdict(a);
    const comment =
      a <= 0.3
        ? `Bez efektu średnie torów nie są równe — każda pływa o tyle, ile pozwala szum ${fmtInt(P_N)} sesji. Średni kwadrat między mierzy wtedy ten sam szum co wewnątrz, więc iloraz kręci się wokół 1, nie wokół 0.`
        : verdict === 'trafione'
          ? 'Tak: bez efektu oba średnie kwadraty mierzą ten sam szum, więc iloraz kręci się wokół 1. Dopiero wynik wyraźnie większy od 1 coś mówi.'
          : 'Bez efektu oba średnie kwadraty mierzą ten sam szum sesji — iloraz kręci się wokół 1.';
    return { truthText: `ok. 1 (dokładnie ${fmtInt(P_DF)} / ${fmtInt(P_DF - 2)} = ${f2(P_TRUTH)})`, verdict, comment };
  },
  samples: { correct: 1, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const q = numsOf(c);
      const j = q.means.indexOf(Math.min(...q.means));
      const sum = c.data.groups[j].reduce((a, b) => a + b, 0);
      const hi = Math.max(...q.means);
      const lo = Math.min(...q.means);
      return `${fmtInt(q.n)} klocków w ${fmtInt(q.k)} torach — klocek to sesja, tor to build. Średnia toru = suma czasów sesji / ${fmtInt(q.perGroup)}, np. build ${BUILDS[j]}: ${f1(sum)} / ${fmtInt(q.perGroup)} = ${f1(q.means[j])} ms. Średnie torów: ${meansText(c)} ms. Najwolniejszy i najszybszy build dzieli ${f1(hi)} − ${f1(lo)} = ${f1(hi - lo)} ms.`;
    },
    why: (c) => `Pytamy o wszystkie ${fmtInt(numsOf(c).k)} buildy naraz — jednym testem. Test t dla dwóch grup (zob. 8.B3, 8.B4) tu nie pasuje: porównuje tylko jedną parę, a par jest ${fmtInt((numsOf(c).k * (numsOf(c).k - 1)) / 2)}.`,
    formulas: laneMeanFormulas,
    emphasize: () => ['srednia-toru'],
  },
  {
    id: 'calkowita',
    stage: 'miara',
    title: 'Rozrzut całkowity',
    what: (c) => {
      const q = numsOf(c);
      let far = c.data.groups[0][0];
      for (const g of c.data.groups) for (const v of g) if (Math.abs(v - q.grand) > Math.abs(far - q.grand)) far = v;
      return `Kamera patrzy z przodu: tory zlewają się w jedną oś, jakby buildów nie było. Nad każdym klockiem stoi kwadrat o boku „odległość od średniej ogólnej ${f1(q.grand)} ms”. Suma pól tych kwadratów to [[suma kwadratów]] (sum of squares) całkowita = suma po wszystkich sesjach (czas − średnia ogólna)² = ${f1(q.total)}. Największy kwadrat ma sesja ${f1(far)} ms: (${f1(far)} − ${f1(q.grand)})² = ${f2((far - q.grand) ** 2)}.`;
    },
    why: 'To cały rozrzut sesji, który chcemy wyjaśnić. To licznik [[wariancja|wariancji]] (zob. 1.4): przed podzieleniem przez liczbę sesji, a przy szacowaniu z próby przez (liczba sesji − 1) (zob. 1.5).',
    formulas: (c) => [totalFormula(c)],
    animate: poseAnimation(2.5, 'Kamera obraca się do widoku z przodu, a nad klockami wyrastają kwadraty.'),
    emphasize: () => ['calkowita'],
  },
  {
    id: 'wewnatrz',
    stage: 'miara',
    title: 'Wewnątrz grup',
    what: (c) => {
      const q = numsOf(c);
      return `Kamera wraca na skos i tory się rozsuwają. Teraz kwadrat stoi między klockiem a średnią jego toru (niebieski). Suma kwadratów wewnątrz = ${q.withinByGroup.map(f2).join(' + ')} = ${f1(q.within)}.`;
    },
    why: 'To szum sesji, którego build nie tłumaczy: sesje tego samego buildu też się różnią (zob. 3.17: [[zmienność wewnątrz grup]]).',
    formulas: (c) => [withinFormula(c)],
    animate: poseAnimation(2.5, 'Kamera wraca na skos, a kwadraty przesuwają się do średnich torów.'),
    emphasize: () => ['wewnatrz'],
  },
  {
    id: 'miedzy',
    stage: 'miara',
    title: 'Między grupami',
    what: (c) => {
      const q = numsOf(c);
      const parts2 = q.means.map((m) => f2((m - q.grand) ** 2)).join(' + ');
      return `Pomarańczowy kwadrat ma bok „średnia toru − średnia ogólna”, po jednym na każdą sesję toru. Suma kwadratów między = liczba sesji w torze × suma (średnia toru − średnia ogólna)² = ${fmtInt(q.perGroup)} × (${parts2}) = ${fmtInt(q.perGroup)} × ${f2(q.meanDevSq)} = ${f1(q.between)}. Wieże: ${f1(q.between)} + ${f1(q.within)} = ${f1(q.total)}. Tak działa [[analiza wariancji]] (analysis of variance, ANOVA): test, który rozcina rozrzut wszystkich wartości na część między grupami i część wewnątrz grup i sprawdza, czy pierwsza jest większa, niż dałby sam szum.`;
    },
    why: 'Pojedynczy kwadrat całkowity nie jest sumą dwóch mniejszych, ale w każdym torze sumy pól już tak: odchylenia od średniej toru sumują się w nim do zera (nadwyżki znoszą niedobory). Dlatego obie wieże są równe.',
    formulas: betweenFormulas,
    animate: poseAnimation(2.5, 'Wyrastają pomarańczowe kwadraty, a druga wieża rośnie o część „między”.'),
    emphasize: () => ['miedzy', 'wewnatrz', 'calkowita'],
  },
  {
    id: 'srednie-kwadraty',
    stage: 'miara',
    title: 'Średnie kwadraty',
    what: (c) => {
      const q = numsOf(c);
      return `Sum nie da się porównać wprost: między grupami liczą się tylko ${fmtInt(q.k)} średnie, wewnątrz — ${fmtInt(q.n)} sesji. Każdą sumę dzielimy przez jej [[stopnie swobody]] (zob. 1.5: tyle liczb może się swobodnie zmieniać). [[średni kwadrat|Średni kwadrat]] (mean square) między = suma między / (grupy − 1) = ${f1(q.between)} / ${fmtInt(q.dfBetween)} = ${f3(q.msBetween)}; wewnątrz = suma wewnątrz / (sesje − grupy) = ${f1(q.within)} / ${fmtInt(q.dfWithin)} = ${f3(q.msWithin)}.`;
    },
    why: 'Bez efektu średnie torów też pływają — o tyle, ile pozwala szum sesji. Średni kwadrat wewnątrz mierzy sam szum, średni kwadrat między — szum plus ewentualny efekt buildu.',
    formulas: msFormulas,
    emphasize: () => ['miedzy', 'wewnatrz'],
  },
  {
    id: 'f',
    stage: 'swiat',
    title: 'Miara testowa i świat bez efektu',
    predict: predictNullF,
    what: (c) => {
      const q = numsOf(c);
      return `[[statystyka F]] (F statistic) = średni kwadrat między / średni kwadrat wewnątrz = ${f3(q.msBetween)} / ${f3(q.msWithin)} = ${f2(q.F)}: średni kwadrat między jest ok. ${krotnie(q.F, 0)} większy, niż dałby sam szum sesji (F liczy kwadraty; w zwykłych ms rozrzut średnich torów jest ok. ${krotnie(Math.sqrt(q.F), 0)} większy od szumu). Bez efektu F skakałoby według [[rozkład F|rozkładu F]] (zob. 3.16) o ${fmtInt(q.dfBetween)} i ${fmtInt(q.dfWithin)} stopniach swobody. Pole na prawo od wyniku to [[wartość p]] = ${fmtP(q.pValue)}; granica ${fmtPct(ALPHA)} wynosi ${f2(q.crit)}.`;
    },
    why: (c) => `Świat bez efektu daje F co najmniej tak duże mniej więcej raz na ${fmtInt(Math.round(1 / numsOf(c).pValue))} takich badań — to rzadkie.`,
    formulas: (c) => {
      const q = numsOf(c);
      return [fFormula(c), formula(term('wartość p', q.pValue, 3, 'p'), [term('pole rozkładu F na prawo od wyniku', q.pValue, 3, 'ogon')], `Granica ${fmtPct(ALPHA)} przy tych stopniach swobody: ${f2(q.crit)}.`)];
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const q = numsOf(c);
      return `[[eta kwadrat]] (eta squared) = suma między / suma całkowita = ${f1(q.between)} / ${f1(q.total)} = ${f2(q.eta)}: build tłumaczy ok. ${fmtPct(q.eta)} rozrzutu sesji w tej próbie.`;
    },
    why: 'Eta kwadrat mówi, ile; wartość p — czy w ogóle. W małej próbie eta kwadrat trochę zawyża efekt; wersję z poprawką na przypadek ma ściąga.',
    formulas: (c) => {
      const q = numsOf(c);
      return [formula(term('eta kwadrat', q.eta, 2, 'miedzy'), [term('suma kwadratów między', q.between, 1, 'miedzy'), '/', term('suma kwadratów całkowita', q.total, 1, 'calkowita')])];
    },
    emphasize: () => ['miedzy', 'calkowita'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Dla dwóch grup F = t² testu t Studenta (zob. 8.B4) — to ten sam test. Najłatwiej łamie się założenie równych rozrzutów: zadanie 3 pokazuje, co się wtedy dzieje.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const q = numsOf(c);
      return `Sceptyk: „build nic nie zmienia, etykiety torów są przypadkowe”. Tasujemy ${fmtInt(q.n)} sesji między torami (po ${fmtInt(q.perGroup)}) ${fmtInt(sim.values.length)} razy i za każdym razem liczymy F — to [[test permutacyjny]]. F co najmniej ${f2(sim.observed)} wyszło ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(q.pValue)}).`;
    },
    why: 'Ten sam rachunek co w teście permutacyjnym dla dwóch grup (zob. 7.1), tylko miarą jest F zamiast różnicy dwóch średnich.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const q = numsOf(c);
      const head = q.pValue < ALPHA ? 'Któryś build odstaje' : 'Nie widać, żeby któryś build odstawał';
      return `${head}: F = ${f2(q.F)} przy ${fmtInt(q.dfBetween)} i ${fmtInt(q.dfWithin)} stopniach swobody, p = ${fmtP(q.pValue)}; buildy tłumaczą ok. ${fmtPct(q.eta)} rozrzutu sesji. **Którego** buildu dotyczy różnica, analiza wariancji nie mówi — to porównania po fakcie (zob. 8.D4).`;
    },
    why: (c) => `Jeden test zamiast ${fmtInt((numsOf(c).k * (numsOf(c).k - 1)) / 2)} testów t chroni przed fałszywymi alarmami (pułapka 2).`,
    formulas: (c) => [fFormula(c)],
    emphasize: () => ['wynik', 'miedzy'],
  },
];

const card = buildTestCard<Data>({
  id: '8.D1',
  title: 'Cztery buildy testowe — czy któryś odstaje, czy to szum sesji?',
  cardName: 'analiza wariancji',
  level: 'rdzeń',
  requires: [],
  defaultSeed: 1,
  question: (c) => {
    const q = numsOf(c);
    return `Zespół wypuścił ${fmtInt(q.k)} buildy testowe (od buildu ${BUILDS[0]} do buildu ${BUILDS[BUILDS.length - 1]}) i z każdego zmierzył ${fmtInt(q.perGroup)} sesji w Arenie na średnim sprzęcie. Średnie czasy klatki: **${meansText(c)} ms**; sesje w każdym buildzie rozrzucone o ok. ${fmtNum(Math.sqrt(q.msWithin), 1)} ms. Najlepszy i najgorszy build dzieli ${f1(Math.max(...q.means) - Math.min(...q.means))} ms. Czy któryś build naprawdę odstaje — czy takie różnice między średnimi z ${fmtInt(q.perGroup)} sesji daje sam szum? I dlaczego nie zrobić po prostu testów t dla każdej pary?`;
  },
  data: () => lessonData(),
  test: anova,
  card: {
    pytanie: 'czy któraś odstaje?',
    dane: (c) => `${fmtInt(c.data.groups.length)} × ${fmtInt(c.data.groups[0].length)} sesji`,
    miara: { value: (c) => `F = ${f2(c.result.statistic)}`, at: 'f' },
    efekt: (c) => `eta kwadrat ${f2(numsOf(c).eta)}`,
  },
  nullDist: fNull(),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie sesji między torami',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => shuffleDraw(d.groups)),
    axis: 'null',
    tails: 'greater',
    lead: 'Tasujemy sesje między torami i liczymy F od nowa — histogram rośnie na tle krzywej rozkładu F.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja, nie klatka — klatki jednej sesji nie są niezależne (zob. 12.1);' },
    { short: 'dzwon albo dość sesji', text: 'w każdej grupie rozkład bliski dzwonu albo dość sesji, żeby średnie były bliskie dzwonu (zob. 6.3);' },
    { short: 'równe rozrzuty', text: '**równe rozrzuty w grupach** — przy różnych rozrzutach i różnych liczebnościach test myli się mocno (zadanie 3; wersja odporna: 8.D2).' },
  ],
  steps,
  scene: (c) => sceneOf(c.data, poseOf(c)),
  caption: (c) =>
    c.reached('swiat')
      ? 'Górna część: tory buildów i wieże sum kwadratów; dolna: świat bez efektu.'
      : c.reached('miedzy')
        ? 'Niebieskie kwadraty: wewnątrz grup (szum). Pomarańczowe: między grupami (sygnał). Wieże: całkowita obok sumy obu części.'
        : c.reached('wewnatrz')
          ? 'Niebieskie kwadraty: od klocka do średniej jego toru.'
          : c.reached('calkowita')
            ? 'Widok z przodu: tory zlane w jedną oś. Kwadraty od średniej ogólnej.'
            : 'Klocek to sesja; tory jeden za drugim to buildy. Pionowa kreska przez wszystkie tory: średnia ogólna.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

// ───────────────────────────── druga nakładka: tabela analizy wariancji ─────────────────────────────

const TABLE_AT = steps.findIndex((s) => s.id === 'srednie-kwadraty') + 1;

export function anovaTable(d: Data, r: TestResult): TableOverlay & { placement: 'bottom' } {
  const q = nums(d, r);
  const cell = (text: string, strong = false) => ({ text, strong });
  return {
    kind: 'table',
    id: 'tabela-anova',
    placement: 'bottom',
    title: 'Tabela analizy wariancji',
    columns: ['suma kwadratów', 'stopnie swobody', 'średni kwadrat', 'F', 'p'],
    rows: [
      { header: 'między', cells: [cell(f1(q.between)), cell(fmtInt(q.dfBetween)), cell(f3(q.msBetween)), cell(f2(q.F), true), cell(fmtP(q.pValue), true)] },
      { header: 'wewnątrz', cells: [cell(f1(q.within)), cell(fmtInt(q.dfWithin)), cell(f3(q.msWithin)), cell(''), cell('')] },
      { header: 'całkowita', cells: [cell(f1(q.total)), cell(fmtInt(q.n - 1)), cell(''), cell(''), cell('')] },
    ],
  };
}

type S = CardState<Data>;
const withTable = (v: SceneSpec, s: S): SceneSpec => (s.index === TABLE_AT ? { ...v, overlays: [...(v.overlays ?? []), anovaTable(s.data, s.result)] } : v);

const lesson: Lesson<S> = {
  ...card,
  view: (s, env) => withTable(card.view(s, env), s),
  steps: card.steps.map((st) => {
    const a = st.animate;
    if (!a) return st;
    return { ...st, animate: { ...a, frame: (prev: S, next: S, t: number, env: Env) => withTable(a.frame(prev, next, t, env), t >= 1 ? next : prev) } };
  }),
};

export default lesson;
