/**
 * LEKCJA 8.J1 „Test Grubbsa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.J1.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 * Kolejność kroków: pytanie → miara G → światy bez awarii (histogram z symulacji) → krzywa, granica i p → założenia → efekt → odpowiedź.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, formula, term, type Assumption, type CardCtx, type CardState, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { MAD_TO_SD } from '../../stats/describe';
import { normalSf, tSf } from '../../stats/dist';
import { grubbsTest } from '../../stats/htest-survival';
import { ALPHA, BUILD, FENCE_K, FRAME_SIGMA, G_PROBE, N, N_BIG, N_SMALL, ROBUST_LIMIT, SESSIONS, SESSION_ALARM_REF, STREAM_FRAMES, WORLDS, Z_RULE, drawWorld, gToT, grubbsCritical, keyNumbers, lessonData, nullG, pGrubbs, pSingle, PDF_WORLDS as NULL_PDF_WORLDS, type Data } from './model';
import { NULL_DIST, SHOW_ALL, SHOW_DATA, SHOW_GREY, STEP_BANDS, critActors, keyImage, showAt, type ImageOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_WORLDS = '8.J1-p-swiaty';
const GENITIVE: Record<number, string> = { 12: 'dwunastu' };
const key = (c: C) => keyNumbers(c.data.sessions);
const ms1 = (v: number): string => `${fmtFixed(v, 1)} ms`;
const ASSUME_LETTERS = 'abc';

// ───────────────────────────── scena ─────────────────────────────

const frames = (c: C): number[] => drawWorld(c.env.rng(STREAM_FRAMES), N, 'klatki', FRAME_SIGMA, 0);
const framesOn = (c: C): boolean => c.stage === 'zalozenia' && c.env.params.klatki === true;

function imageOptions(c: C, fence: boolean): ImageOptions {
  return { bands: STEP_BANDS, unit: framesOn(c) ? 'klatka' : 'sesja', title: framesOn(c) ? `${fmtInt(N)} pojedynczych klatek (z długim ogonem)` : `${fmtInt(N)} sesji Holu, średni sprzęt, build ${BUILD}`, ...(fence && !framesOn(c) ? { fence: key(c).fence } : {}) };
}

function sceneOf(c: C, animTime?: number): ReturnType<typeof keyImage> {
  const on = framesOn(c);
  const show = animTime !== undefined ? showAt(animTime) : on || c.reached('miara') ? SHOW_ALL : c.reached('dane') ? SHOW_GREY : SHOW_DATA;
  return [...keyImage(on ? frames(c) : c.data.sessions, show, imageOptions(c, true)), ...critActors(c.result, c.reached('swiat') ? 1 : 0)];
}

// ───────────────────────────── liczby i wzory ─────────────────────────────

function greyFormulas(c: C): LiveFormula[] {
  const k = key(c);
  return [
    formula(term('wynik z (dzielnik: liczba sesji)', k.z0, 2, 'wynik'), [term('odległość od średniej', k.suspect.dev, 2, 'odleglosc'), '/', term('odchylenie (dzielnik: liczba sesji)', k.sd0, 3)], 'Tak liczy wynik z lekcja 1.6; poniżej progu, więc reguła milczy.'),
    formula(term('górny płotek', k.fence, 2, 'plotek'), [term('trzeci kwartyl', k.q3, 3), '+', term('mnożnik', FENCE_K, 1), '×', term('IQR', k.iqr, 3)], 'Podejrzana leży za płotkiem.'),
    formula(term('odporny wynik z', k.robustZ, 2), [term('odległość od mediany', k.robustDev, 1), '/', term('MAD w skali odchylenia', k.madScaled, 3)], `MAD w skali odchylenia = ${fmtNum(MAD_TO_SD, 4)} × ${fmtNum(k.madRaw, 1)}; powyżej progu ${fmtNum(ROBUST_LIMIT, 1)}.`),
  ];
}

function measureFormulas(c: C): LiveFormula[] {
  const k = key(c);
  const s = k.suspect;
  return [
    formula(term('średnia', s.mean, 2, 'srednia'), [term('suma czasów', k.total, 1), '/', term('liczba sesji', k.n, 0)]),
    formula(term('wariancja', k.variance, 3), [term('suma kwadratów odchyłek od średniej', k.ss, 2), '/', term('(liczba sesji − 1)', k.n - 1, 0)], 'Wariancja to kwadrat odchylenia; dzielnik liczba sesji − 1, jak w testach części 8.'),
    formula(term('odchylenie', s.sd, 3), ['pierwiastek z', term('wariancji', k.variance, 3)]),
    formula(term('odległość podejrzanej od średniej', s.dev, 2, 'odleglosc'), [term('podejrzana', s.value, 1, 'podejrzana'), '−', term('średnia', s.mean, 2, 'srednia')]),
    formula(term('G', s.g, 2, 'wynik'), [term('odległość od średniej', s.dev, 2, 'odleglosc'), '/', term('odchylenie', s.sd, 3)]),
    formula(term('największy możliwy G', k.ceiling, 2, 'sufit'), [term('(liczba sesji − 1)', k.n - 1, 0), '/', term('pierwiastek z liczby sesji', Math.sqrt(k.n), 3)], 'Wzór dla liczby wartości w zbiorze; G nie może go przekroczyć.'),
  ];
}

function pFormulas(c: C): LiveFormula[] {
  const n = c.data.sessions.length;
  const g = c.result.statistic;
  const t = gToT(g, n);
  return [
    formula(term('wartość p', c.result.pValue, 3, 'p'), [term('liczba sesji', n, 0), '×', term('dwie strony', 2, 0), '×', term(`szansa, że t o ${fmtInt(n - 2)} stopniach przekroczy ${fmtFixed(t, 2)}`, tSf(t, n - 2), 6, 'ogon')], `t = ${fmtFixed(t, 2)} wychodzi z G wzorem ze ściągi; liczba sesji razy dwie strony to „dwanaście porównań naraz”.`),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = key(c);
  return [
    formula(term('średnia pozostałych', k.restMean, 2), [term('suma pozostałych', k.restTotal, 1), '/', term('liczba pozostałych', k.n - 1, 0)]),
    formula(term('nadwyżka', k.excess, 2, 'podejrzana'), [term('podejrzana', k.suspect.value, 1), '−', term('średnia pozostałych', k.restMean, 2)]),
    formula(term('nadwyżka w odchyleniach pozostałych', k.excessInSd, 1), [term('nadwyżka', k.excess, 2), '/', term('odchylenie pozostałych', k.restSd, 3)]),
    formula(term('przesunięcie średniej Holu', k.shift, 2, 'srednia'), [term('średnia wszystkich', k.suspect.mean, 2), '−', term('średnia pozostałych', k.restMean, 2)]),
  ];
}

// ───────────────────────────── predykcja: ile światów da G powyżej dwóch ─────────────────────────────

const SINGLE_PCT = pSingle(G_PROBE, N);
/** Ogon dzwonu za dwoma odchyleniami (obie strony) — typowa pomyłka „2 odchylenia to 5%”. */
const NORMAL_TAIL = 2 * normalSf(G_PROBE);
/** Przybliżenie „szanse się sumują” z pokazanego, zaokrąglonego odsetka. */
const SINGLE_SHOWN = Number(SINGLE_PCT.toFixed(3));
/** Ile światów bez awarii przy N_BIG wartościach daje G powyżej stałego progu (wzór ze ściągi). */
const FIXED_RULE_BIG = pGrubbs(Z_RULE, N_BIG);
const share = (xs: Float64Array, above: number): number => {
  let k = 0;
  for (let i = 0; i < xs.length; i++) if (xs[i] > above) k++;
  return k / xs.length;
};

const predictWorlds: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WORLDS,
  title: `Ile światów da G powyżej ${fmtInt(G_PROBE)}`,
  prompt: `Losujemy ${fmtInt(N)} sesji z dzwonu, bez żadnej awarii, i liczymy G najdalszej z nich. **W ilu procentach takich światów G przekroczy ${fmtInt(G_PROBE)}?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 60, step: 1, format: (v) => `${fmtNum(v, 0)}%` },
  hints: [
    'Szukamy najdalszej z dwunastu sesji, a nie jednej wybranej z góry. Każda z dwunastu ma swoją szansę.',
    `Dla jednej z góry wybranej sesji szansa, że przekroczy ${fmtInt(G_PROBE)} odchylenia, to ok. ${fmtPct(SINGLE_PCT, 1)}. Co się dzieje, gdy takich szans jest dwanaście?`,
    `Przybliżenie: ${fmtInt(N)} × ${fmtPct(SINGLE_SHOWN, 1)} = ${fmtPct(N * SINGLE_SHOWN, 0)}. Dwie sesje rzadko wychylają się naraz, bo dzielą jedną średnią i jedno odchylenie, więc szanse prawie się sumują.`,
  ],
  explanation: `Najdalsza z ${GENITIVE[N] ?? fmtInt(N)} sesji ma ${fmtInt(N)} okazji, żeby się wychylić, więc wychyla się często. Szansa dla jednej z góry wybranej sesji (${fmtPct(SINGLE_PCT, 1)}) to zupełnie inne pytanie.`,
  reveal: (answer, state) => {
    const s = (state as CardState<Data>).sim;
    const truth = s ? share(s.values, G_PROBE) : NaN;
    const a = typeof answer === 'number' ? answer : NaN;
    const off = Math.abs(a - truth * 100);
    const verdict = off <= 3 ? 'trafione' : off <= 8 ? 'blisko' : 'daleko';
    const comment =
      verdict === 'trafione'
        ? 'Tak. Najdalsza z dwunastu wychyla się za dwa odchylenia w mniej więcej co trzecim świecie bez awarii. Dokładna liczba zależy od losowania.'
        : Math.abs(a - SINGLE_PCT * 100) <= 4 || Math.abs(a - NORMAL_TAIL * 100) <= 2
          ? `${fmtPct(NORMAL_TAIL, 0)} to ogon dzwonu za dwoma odchyleniami dla jednej, z góry wybranej wartości (przy odchyleniu liczonym z ${GENITIVE[N] ?? fmtInt(N)} sesji nawet mniej: ${fmtPct(SINGLE_PCT, 1)}). Tu liczy się najdalsza z dwunastu: każda ma swoją szansę, więc wynik jest wielokrotnie większy.`
          : 'Najdalsza z dwunastu sesji ma dwanaście okazji do wychylenia, więc „dwa odchylenia” nie jest rzadkością.';
    return { truthText: `w tym losowaniu ${fmtPct(truth, 1)}`, verdict, comment };
  },
  samples: { correct: 33, wrong: 5 },
};

// ───────────────────────────── założenia ─────────────────────────────

const ASSUMPTIONS: Assumption[] = [
  { short: 'wartości z dzwonu', text: `wartości pochodzą z rozkładu w kształcie dzwonu; tu to **średnie sesji**, a każda jest średnią z tysięcy klatek, więc dzwon wynika z [[centralne twierdzenie graniczne]] (zob. 6.3); w modelu świata test na takich średnich alarmuje w ${fmtPct(SESSION_ALARM_REF, 1)} światów bez awarii zamiast ${fmtPct(ALPHA)};` },
  { short: 'najwyżej jedna podejrzana', text: 'w zbiorze jest co najwyżej **jedna** podejrzana, bo druga zawyża średnią i odchylenie i zasłania pierwszą (maskowanie);' },
  { short: 'sesje niezależne', text: 'sesje są niezależne: jedna sesja to jeden wiersz, a nie klatki jednej sesji (zob. 7.1).' },
];

function framesNote(c: C): string {
  const xs = frames(c);
  const r = grubbsTest(xs);
  const alarm = r.pValue < ALPHA;
  return ` Przełącznik podmienia ${GENITIVE[N] ?? fmtInt(N)} średnich sesji na ${fmtInt(N)} pojedynczych klatek z długim ogonem (jak w 1.6). W tym losowaniu najdalsza klatka daje G = ${fmtFixed(r.statistic, 2)}, p = ${fmtP(r.pValue)}: ${alarm ? 'test alarmuje, choć żadnej awarii nie ma' : 'tym razem test milczy, ale to jedno losowanie'}. Jak często takie dane dają fałszywy alarm, liczy pułapka 1.`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie, dane i szary odczyt',
    what: (c) => {
      const k = key(c);
      return `${fmtCount(k.n, 'średnia sesja', 'średnie sesje', 'średnich sesji')} Holu na jednej osi; najdalej leży ostatnia, ${ms1(k.suspect.value)}. Reguły z lekcji 1.6 dają dwa wyroki: wynik z ${fmtFixed(k.z0, 2)} jest poniżej progu ${fmtInt(Z_RULE)}, więc „nie odstaje”, a górny płotek ${fmtFixed(k.fence, 2)} ms i odporny wynik z ${fmtFixed(k.robustZ, 2)} (próg ${fmtNum(ROBUST_LIMIT, 1)}) mówią „odstaje”.`;
    },
    why: 'Dwie reguły, dwa wyroki. Zanim którejś uwierzymy, trzeba wiedzieć, jak często tak skrajna sesja zdarza się sama, bez żadnej awarii.',
    formulas: greyFormulas,
    emphasize: () => ['podejrzana', 'plotek'],
  },
  {
    id: 'miara',
    stage: 'miara',
    title: 'Miara G: odległość w odchyleniach',
    what: (c) => {
      const k = key(c);
      const s = k.suspect;
      return `Mierzymy, jak daleko od średniej leży najdalsza sesja, w jednostkach odchylenia: G = odległość od średniej / odchylenie. Odległość = ${fmtNum(s.value, 1)} − ${fmtFixed(s.mean, 2)} = ${fmtFixed(s.dev, 2)} ms, odchylenie = ${fmtFixed(s.sd, 3)} ms, więc G = ${fmtFixed(s.dev, 2)} / ${fmtFixed(s.sd, 3)} = ${fmtFixed(s.g, 2)}. To [[test Grubbsa]] (Grubbs test). Odchylenie liczymy przez (liczba sesji − 1), jak w testach części 8, więc jest ${fmtFixed(s.sd, 3)} ms, a nie ${fmtFixed(k.sd0, 3)} ms z kroku 1; stąd G zamiast wyniku z ${fmtFixed(k.z0, 2)}.`;
    },
    why: (c) => {
      const k = key(c);
      return `G to po prostu największy wynik z w zbiorze. Ma sufit, czyli wartość, której nie przekroczy przy tej liczbie sesji: (liczba sesji − 1) / pierwiastek z liczby sesji = ${fmtInt(k.n - 1)} / ${fmtFixed(Math.sqrt(k.n), 3)} = ${fmtFixed(k.ceiling, 2)}, bo sama podejrzana podnosi odchylenie, którym ją mierzymy (zob. 1.6). Skoro G leży pod sufitem, trzeba jeszcze ocenić, czy ${fmtFixed(k.suspect.g, 2)} to dużo przy ${fmtInt(k.n)} sesjach.`;
    },
    formulas: measureFormulas,
    animate: {
      duration: 3,
      lead: 'Od średniej do podejrzanej odmierzamy odcinek i dzielimy go na odchylenia.',
      frame: (_prev, next, t) => sceneOf(next, t),
    },
    emphasize: () => ['podejrzana', 'srednia', 'odleglosc', 'sufit'],
  },
  {
    id: 'swiaty',
    stage: 'symulacja',
    title: 'Świat bez awarii: losowanie wielu światów',
    predict: predictWorlds,
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const all = sim.values.length;
      return `Losujemy ${fmtCount(all, 'świat', 'światy', 'światów')}: w każdym ${fmtInt(N)} wartości z dzwonu, bez żadnej awarii. Dla każdego świata liczymy G najdalszej wartości i dokładamy klocek do histogramu. G powyżej ${fmtInt(G_PROBE)} wyszło w ${fmtPct(share(sim.values, G_PROBE), 1)} światów, a G co najmniej ${fmtFixed(sim.observed, 2)} — w ${fmtCountCase(sim.extreme, 'świecie', 'światach')}, czyli p ≈ ${fmtP(sim.pValue)}.`;
    },
    why: (c) => {
      const sim = c.sim;
      let above = 0;
      if (sim) for (let i = 0; i < sim.values.length; i++) if (sim.values[i] > Z_RULE) above++;
      return `Szukając najdalszej z ${GENITIVE[N] ?? fmtInt(N)}, po cichu robimy ${fmtInt(N)} porównań naraz (zob. 7.8), więc „daleko” zdarza się często; dlatego granica rośnie z liczbą wartości. Stały próg ${fmtInt(Z_RULE)} jest przy ${fmtInt(N)} sesjach prawie nieosiągalny: G powyżej niego wyszło w ${fmtInt(above)} z ${fmtInt(sim?.values.length ?? WORLDS)} światów. Tasowania etykiet tu nie ma: mamy jedną próbę i pytamy o kształt, więc symulacja losuje całe światy.`;
    },
    emphasize: () => ['symulacja'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Krzywa, granica i wartość p',
    what: (c) => {
      const n = c.data.sessions.length;
      const crit = grubbsCritical(n);
      const g = c.result.statistic;
      const sim = c.sim;
      return `Na histogram nakładamy gładką krzywą rozkładu G z ${fmtInt(NULL_PDF_WORLDS)} światów bez awarii. Granicę i wartość p liczymy wzorem przez [[rozkład t]] o ${fmtCount(n - 2, 'stopniu', 'stopniach', 'stopniach')} swobody (szczegóły w ściądze). [[Granica odrzucenia]] ${fmtFixed(crit, 2)}: G większe od niej zdarza się tylko w ${fmtPct(ALPHA)} światów bez awarii. Nasze G = ${fmtFixed(g, 2)} leży za granicą, więc [[wartość p]] = ${fmtP(c.result.pValue)}${sim ? ` (w symulacji ${fmtP(sim.pValue)})` : ''}.`;
    },
    why: (c) => {
      const p = c.result.pValue;
      return `Tak skrajna sesja trafiłaby się sama raz na ok. ${fmtInt(Math.round(1 / p))} światów bez awarii. Granica rośnie z liczbą wartości: przy ${fmtInt(N_SMALL)} sesjach to ${fmtFixed(grubbsCritical(N_SMALL), 2)}, przy ${fmtInt(c.data.sessions.length)} to ${fmtFixed(grubbsCritical(c.data.sessions.length), 2)}, przy ${fmtInt(N_BIG)} to ${fmtFixed(grubbsCritical(N_BIG), 2)}. Stały próg ${fmtInt(Z_RULE)} jest więc przy ${fmtInt(c.data.sessions.length)} sesjach za surowy, a przy ${fmtInt(N_BIG)} sesjach za łagodny: tam G przekracza ${fmtInt(Z_RULE)} w ok. ${fmtPct(FIXED_RULE_BIG, 0)} światów bez awarii.`;
    },
    formulas: pFormulas,
    emphasize: () => ['wynik', 'ogon', 'p', 'granica'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    controls: ['klatki'],
    what: (c) => `Karta wymienia, kiedy wynikowi wierzyć: ${ASSUMPTIONS.map((a, i) => `(${ASSUME_LETTERS[i]}) ${a.text}`).join(' ')}${framesOn(c) ? framesNote(c) : ' Włącz pod sceną przełącznik „pojedyncze klatki zamiast średnich sesji”, żeby zobaczyć, co się dzieje, gdy dzwon znika.'}`,
    why: 'Wartość p jest uczciwa tylko wtedy, gdy założenia stoją. Pojedyncze klatki łamią pierwsze założenie (pierwsza pułapka), a druga podejrzana — drugie (druga pułapka).',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = key(c);
      return `Sama wartość p nie mówi, ile milisekund jest warta ta sesja. Średnia pozostałych ${fmtInt(k.n - 1)} sesji = ${fmtFixed(k.restTotal, 1)} / ${fmtInt(k.n - 1)} = ${fmtFixed(k.restMean, 2)} ms, więc nadwyżka = ${fmtNum(k.suspect.value, 1)} − ${fmtFixed(k.restMean, 2)} = ${fmtFixed(k.excess, 2)} ms, czyli ${fmtFixed(k.excess, 2)} / ${fmtFixed(k.restSd, 3)} = ${fmtFixed(k.excessInSd, 1)} odchylenia pozostałych sesji. Sama podejrzana podnosi średnią Holu o ${fmtFixed(k.suspect.mean, 2)} − ${fmtFixed(k.restMean, 2)} = ${fmtFixed(k.shift, 2)} ms.`;
    },
    why: 'Liczba w milisekundach mówi, ile ta jedna sesja zmienia średnią Holu, a odchylenia pozostałych sesji — jak bardzo odstaje na tle zwykłego rozrzutu. Z samej wartości p tego się nie odczyta.',
    formulas: effectFormulas,
    emphasize: () => ['podejrzana', 'srednia'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = key(c);
      return `Przy założeniu dzwonu sesja ${ms1(k.suspect.value)} odstaje: G = ${fmtFixed(k.suspect.g, 2)} jest większe niż granica ${fmtFixed(k.crit, 2)}, a p = ${fmtP(c.result.pValue)}. Leży o ${fmtFixed(k.excess, 2)} ms ponad pozostałe. To kandydat, nie wyrok: sprawdź jej źródło trzema drogami z lekcji 1.6 (błąd pomiaru, nie ta populacja, prawdziwy gracz).`;
    },
    why: 'Test Grubbsa działa na wąskim polu: średnie sesji i jedna podejrzana. Na surowych danych telemetrii (pojedyncze klatki, czasy ładowania) używaj odpornego wyniku z i płotków z lekcji 1.6 (zob. też lekcje 10.6 i 12.11).',
    formulas: (c) => [formula(term('G', c.result.statistic, 2, 'wynik'), [term('odległość od średniej', key(c).suspect.dev, 2, 'odleglosc'), '/', term('odchylenie', key(c).suspect.sd, 3)])],
    emphasize: () => ['wynik', 'podejrzana'],
  },
];

const lessonTitle = (): string => `Jedna sesja ${fmtNum(keyNumbers(SESSIONS).suspect.value, 1)} ms wśród ${GENITIVE[N] ?? fmtInt(N)} — odstaje czy tylko wygląda?`;

const card = buildTestCard<Data>({
  id: '8.J1',
  title: lessonTitle(),
  cardName: 'Grubbsa',
  level: 'dodatek',
  requires: ['1.6'],
  defaultSeed: 1,
  question: (c) => {
    const k = key(c);
    const values = c.data.sessions.map((v, i) => (i === k.suspect.index ? `**${fmtFixed(v, 1)}**` : fmtFixed(v, 1))).join('; ');
    return `Hol, średni sprzęt, build ${BUILD}: ${fmtInt(k.n)} sesji, średni czas klatki każdej (ms): ${values}. Ostatnia sesja wyraźnie odstaje od reszty. Reguła „wynik z ponad ${fmtInt(Z_RULE)}” z lekcji 1.6 jej nie wskazuje (wynik z ${fmtFixed(k.z0, 2)}), a reguła ${fmtNum(FENCE_K, 1)} × IQR i odporny wynik z — wskazują. Czy przy ${fmtInt(k.n)} sesjach z rozkładu w kształcie dzwonu taka sesja zdarza się sama, czy jest sygnałem do sprawdzenia?`;
  },
  data: () => lessonData(),
  test: (d) => grubbsTest(d.sessions),
  card: {
    pytanie: 'odstaje czy nie?',
    dane: (c) => `${fmtInt(c.data.sessions.length)} sesji Holu`,
    miara: (c) => `G = ${fmtFixed(c.result.statistic, 2)}`,
    efekt: (c) => `${fmtFixed(key(c).excess, 2)} ms = ${fmtFixed(key(c).excessInSd, 1)} odch.`,
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'światy bez awarii',
    resamples: WORLDS,
    draw: (_d, rng) => nullG(rng, N),
    axis: 'null',
    tails: 'greater',
    unit: ['świat', 'światy', 'światów'],
    lead: `W każdym świecie losujemy ${fmtInt(N)} wartości z dzwonu, bez żadnej awarii, i liczymy G. Histogram rośnie.`,
  },
  assumptions: ASSUMPTIONS,
  steps,
  params: [{ id: 'klatki', label: 'pojedyncze klatki zamiast średnich sesji', kind: 'toggle', default: false }],
  scene: (c) => sceneOf(c),
  caption: (c) => (c.reached('swiat') ? 'Górny pas — sesje; środkowy — G każdej sesji; dolny — świat bez awarii.' : 'Każdy klocek to średni czas klatki jednej sesji; pomarańczowy — podejrzana.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

/** Szablon pisze w ściądze „liczba tasowań”, a tu losujemy całe światy (krok 3: „Tasowania etykiet tu nie ma”) — poprawka wiersza (życzenie do szablonu). */
const lesson: typeof card = {
  ...card,
  sheet: { ...card.sheet, words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: w.formula.replace('liczba tasowań', 'liczba losowań') } : w)) },
};
export default lesson;

