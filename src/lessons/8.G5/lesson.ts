/**
 * LEKCJA 8.G5 „Testy stacjonarności (ADF, KPSS)” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G5.md. Karta liczy test ADF dla szeregu B (liczba graczy); szereg A, KPSS i tabela 2 × 2 to jej dopiski
 * w kluczowym obrazie (scene.ts). Ten plik: kroki, wiersze nakładki, predykcja; liczby — model.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { ADF_LEVELS, ALPHA, DIGITS_ETA, DIGITS_G, DIGITS_P, DIGITS_SE, DIGITS_TAU, KPSS_LEVELS, N_DAYS, NULL_WALKS, RESAMPLES, SERIES_A, SERIES_B, analyse, lessonData, simpleAdf, walkTauDraw, type Analysis, type Data } from './model';
import { NULL_DIST, keyImage, levelText, pAdfText as pAdf, pKpssText as pKpss } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const g3 = (v: number): string => fmtFixed(v, DIGITS_G);
const se4 = (v: number): string => fmtFixed(v, DIGITS_SE);
const tau2 = (v: number): string => fmtFixed(v, DIGITS_TAU);
const eta3 = (v: number): string => fmtFixed(v, DIGITS_ETA);
const p2 = (v: number): string => fmtFixed(v, DIGITS_P);
const round = (v: number, d: number): number => Math.round(v * 10 ** d) / 10 ** d;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Liczby kroków (z danych i obliczeń modelu). */
export function nums(c: C) {
  const a = analyse(c.data.a);
  const b = analyse(c.data.b);
  return {
    a,
    b,
    n: a.n,
    crit: a.critical,
    firstB: c.data.b[0],
    lastB: c.data.b[c.data.b.length - 1],
    kcrit: a.kpssCritical,
  };
}

/** Pierwszych kilka dni szeregu leży po jednej stronie średniej: długość tej serii (do podpowiedzi). */
export function leadRun(y: readonly number[]): number {
  const m = y.reduce((s, v) => s + v, 0) / y.length;
  const side = Math.sign(y[0] - m);
  let k = 0;
  while (k < y.length && Math.sign(y[k] - m) === side) k++;
  return k;
}

// ───────────────────────────── wzory ─────────────────────────────

function meanFormula(an: Analysis, name: string, unit: string, digits: number): LiveFormula {
  return formula(term(`średnia ${name}`, an.mean, 2), [term(`suma ${unit}`, round(an.sum, digits), digits), '/', term('liczba dni', an.n, 0)]);
}

function gammaFormulas(an: Analysis, name: string): LiveFormula[] {
  return [
    formula(term(`γ ${name}`, an.gamma, DIGITS_G, 'gamma'), [term('suma iloczynów odchylenie × zmiana', an.sumProducts, 2), '/', term('suma kwadratów odchyleń', an.sumSquares, 2)]),
    formula(term(`tau ${name}`, an.tau, DIGITS_TAU, 'tau'), [term(`γ ${name}`, an.gamma, DIGITS_G), '/', term('błąd γ', an.se, DIGITS_SE)]),
  ];
}

function etaFormulas(an: Analysis, name: string): LiveFormula[] {
  const lr = round(an.longRunScaled, 4);
  const den = an.n * an.n * lr;
  return [
    formula(term(`mianownik ${name}`, den, 0), [term('liczba dni', an.n, 0), '×', term('liczba dni', an.n, 0), '×', term('wariancja długookresowa (w rozrzutach dnia do kwadratu)', lr, 4)]),
    formula(term(`η ${name}`, an.eta, DIGITS_ETA, 'eta'), [term('suma kwadratów narastających sum (w rozrzutach dnia do kwadratu)', round(an.sumS2Scaled, 1), 1, 'sumy'), '/', term('mianownik', den, 0)]),
  ];
}

// ───────────────────────────── predykcja: który szereg da duże η ─────────────────────────────

export const PREDICT_ETA = '8.G5-p-eta';
const predictEta: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ETA,
  title: 'Który szereg da większą miarę?',
  prompt: 'Za chwilę dla każdego dnia dodamy odchylenie od średniej do sumy z poprzednich dni (to „narastająca suma”). Szereg ze stałym poziomem kręci się wtedy przy zerze, a miara drugiego testu rośnie, gdy suma ucieka daleko od zera. **Który szereg da większą miarę: A (czas klatki) czy B (aktywni gracze)?**',
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'A — czas klatki' },
      { id: 'b', text: 'B — aktywni gracze' },
      { id: 'rowno', text: 'oba mniej więcej tak samo' },
    ],
  },
  hints: [
    'Narastająca suma rośnie w dni powyżej średniej i maleje w dni poniżej niej.',
    'Suma ucieka daleko od zera tylko wtedy, gdy szereg długo leży po jednej stronie swojej średniej.',
    `W A dni powyżej i poniżej średniej mieszają się, a w B pierwsze ${fmtInt(leadRun(SERIES_B))} dni z rzędu leżą powyżej średniej.`,
  ],
  explanation: 'KPSS patrzy na długie łuki narastających sum, a nie na skoki z dnia na dzień.',
  reveal: (answer, state) => {
    const data = (state as { data: Data }).data;
    const a = analyse(data.a);
    const b = analyse(data.b);
    const ok = answer === 'b';
    return {
      truthText: `B: η = ${eta3(b.eta)}, A: η = ${eta3(a.eta)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? 'Tak. B przez wiele dni z rzędu leży po jednej stronie średniej, więc jego suma robi wielki łuk. W A wychylenia w górę i w dół się znoszą.'
        : answer === 'a'
          ? `A skacze z dnia na dzień bardziej, ale KPSS tego nie liczy: patrzy na długie łuki sum. U A suma kręci się przy zerze (η = ${eta3(a.eta)}), u B robi wielki łuk (η = ${eta3(b.eta)}).`
          : `Miary różnią się wyraźnie: A ma η = ${eta3(a.eta)}, B aż ${eta3(b.eta)}. Różnicę robi nie rozrzut dzienny, tylko to, jak długo szereg leży po jednej stronie średniej.`,
    };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const { a, b, firstB, lastB } = nums(c);
      return `Dwa [[szereg czasowy|szeregi czasowe]] z ${fmtCount(a.n, 'dnia', 'dni', 'dni')}. Na górze A: średni dzienny czas klatki w Arenie, średnia ${fmtFixed(a.mean, 2)} ms (przerywana linia). Niżej B: liczba aktywnych graczy dziennie, średnia ${fmtFixed(b.mean, 2)} (przerywana linia); w pierwszym dniu ${fmtInt(firstB)}, w ostatnim ${fmtInt(lastB)}.\n\n[[szereg stacjonarny|Szereg stacjonarny]] (stationary series) ma stały poziom i rozrzut: po każdym wychyleniu wraca do tego samego poziomu. [[szereg błądzący|Szereg błądzący]] (unit-root series) jest jak [[błądzenie losowe]] z lekcji 2.16: nie ma poziomu, do którego wraca, a każda zmiana zostaje w nim na stałe. To coś innego niż [[rozkład stacjonarny|rozkład stacjonarny]] łańcucha z lekcji 2.16.`;
    },
    why: 'Średnia „przed” i „po” wdrożeniu ma sens tylko dla szeregu, który ma poziom. Dla szeregu bez poziomu różnica średnich bywa duża bez żadnej przyczyny. Dwa testy z tej lekcji sprawdzają to z dwóch stron.',
    formulas: (c) => {
      const { a, b } = nums(c);
      return [meanFormula(a, 'A', 'czasów klatki', 1), meanFormula(b, 'B', 'graczy', 0)];
    },
  },
  {
    id: 'adf',
    stage: 'miara',
    title: 'ADF: czy szereg wraca do poziomu?',
    what: (c) => {
      const { a, b, crit } = nums(c);
      return `Pod szeregami powstają dwa wykresy punktowe. Każdy dzień to punkt: w prawo **odchylenie wczoraj** = poziom wczoraj − średnia poziomów wczoraj, w górę **zmiana dziś** = dziś − wczoraj. Przez punkty prowadzimy prostą; jej nachylenie to γ (gamma): ile zmiany dziś przypada na jednostkę wczorajszego odchylenia. A: γ = ${g3(a.gamma)}, więc dzień po wychyleniu szereg oddaje około ${fmtPct(-a.gamma)} wychylenia. B: γ = ${g3(b.gamma)}, więc zmiany prawie nie zależą od poziomu i nic nie ciągnie B z powrotem.\n\nMiara tau = γ / błąd γ, gdzie błąd γ to niepewność nachylenia, więc tau mówi, ile razy γ jest większe od własnego błędu: A ${g3(a.gamma)} / ${se4(a.se)} = ${tau2(a.tau)}, B ${g3(b.gamma)} / ${se4(b.se)} = ${tau2(b.tau)}. [[test ADF]] (augmented Dickey–Fuller test) pyta, czy mamy dowód, że szereg wraca do poziomu; jego [[hipoteza zerowa]] to „szereg błądzi” (γ = 0). Miara tau nie ma rozkładu t, więc porównujemy ją ze specjalną tablicą Dickeya–Fullera: przy ${fmtInt(a.n)} dniach granica ${levelText(ALPHA)} to ${tau2(crit[1])}, a tau mniejsze od niej (bardziej ujemne) odrzuca błądzenie. A odrzuca, B nie. „Rozszerzony” (augmented) znaczy, że do prostej dokłada się kilka ostatnich zmian; tu pokazujemy wersję prostą, a z ${fmtInt(a.lags3)} opóźnionymi zmianami wychodzi A ${tau2(a.tau3)} i B ${tau2(b.tau3)}, czyli te same wnioski.`;
    },
    why: 'ADF pyta „czy mam dowód, że szereg wraca do poziomu”. U A taki dowód jest. U B brak odrzucenia to tylko brak dowodu (zob. 7.12), a nie dowód, że B błądzi; odwrotne pytanie zadaje drugi test, z następnego kroku.',
    formulas: (c) => {
      const { a, b } = nums(c);
      return [...gammaFormulas(a, 'A'), ...gammaFormulas(b, 'B')];
    },
    animate: {
      duration: 3,
      lead: 'Dni wskakują na wykresy punktowe jeden po drugim, na końcu pojawia się prosta γ.',
      frame: (_prev, next, t) => keyImage(next, { scatter: { opacity: clamp01(t / 0.15), shown: clamp01(t / 0.8), line: clamp01((t - 0.8) / 0.2) } }),
    },
  },
  {
    id: 'kpss',
    stage: 'miara',
    title: 'KPSS: odwrotne pytanie',
    predict: predictEta,
    what: (c) => {
      const { a, b } = nums(c);
      return `Dla każdego dnia dodajemy odchylenie od średniej do sumy z poprzednich dni. Powstaje linia narastających sum, pod szeregami z wypełnieniem (to ta sama [[suma skumulowana]] (cumulative sum), na której opiera się test punktu zmiany z 8.G6); narysowaliśmy ją w jednostkach rozrzutu dnia (odchylenia standardowego szeregu), żeby milisekundy i graczy dało się porównać. U A suma kręci się przy zerze i nie odchodzi dalej niż ${fmtFixed(a.maxPath, 1)} takich jednostek, u B robi wielki łuk do ${fmtFixed(b.maxPath, 1)}.\n\n[[test KPSS]] (KPSS test, od nazwisk autorów) zadaje pytanie odwrotne niż ADF: jego [[hipoteza zerowa]] to „szereg ma stały poziom”, a duża miara η (eta) ją odrzuca. η = suma kwadratów narastających sum / (liczba dni × liczba dni × wariancja długookresowa). Wariancja długookresowa (long-run variance) to zwykła wariancja szeregu z poprawką na pamięć: kolejne dni nie są niezależne (zob. 8.G2), więc do wariancji dokładamy ważone iloczyny odchyleń oddalonych o 1…${fmtInt(a.kpssLags)} dni. Wychodzi: A ${eta3(a.eta)}, B ${eta3(b.eta)}.\n\nObie sumy liczymy w tych samych jednostkach co wykres, czyli w rozrzutach dnia. Wtedy zwykła wariancja to 1, a wariancja długookresowa A wynosi ${fmtFixed(a.longRunScaled, 4)}, a B ${fmtFixed(b.longRunScaled, 4)}: ${b.longRunScaled > 1 ? `u B pamięć jest tak długa, że wariancja długookresowa jest ${krotnie(b.longRunScaled)} większa od zwykłej` : 'u B wariancja długookresowa nie przekracza zwykłej'}. η od jednostek nie zależy.`;
    },
    why: 'KPSS pyta „czy mam dowód, że szereg NIE ma stałego poziomu”. Patrzy na długie łuki narastających sum, a nie na skoki z dnia na dzień: duże skoki A nie podnoszą η, a spokojny, ale uciekający B tak.',
    formulas: (c) => {
      const { a, b } = nums(c);
      return [...etaFormulas(a, 'A'), ...etaFormulas(b, 'B')];
    },
    animate: {
      duration: 3,
      lead: 'Wykresy punktowe gasną, a linie narastających sum rosną od pierwszego dnia do ostatniego.',
      frame: (_prev, next, t) => keyImage(next, { scatter: { opacity: clamp01(1 - t / 0.25), shown: 1, line: 1 }, cusum: { opacity: clamp01((t - 0.25) / 0.15), shown: ease(clamp01((t - 0.25) / 0.7)) } }),
    },
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Dwa światy bez efektu',
    what: (c) => {
      const { a, b, crit, kcrit } = nums(c);
      return `Każdy test ma swój świat bez efektu. **ADF:** szereg błądzi (γ = 0). Gdy ${fmtCount(a.n, 'dzień', 'dni', 'dni')} szeregu błądzi, tau skacze według krzywej na dole. To nie jest rozkład t, tylko rozkład Dickeya–Fullera, policzony z ${fmtInt(NULL_WALKS)} błądzeń losowych. Nasze tau B = ${tau2(b.tau)} leży w grubej części krzywej, na prawo od jej szczytu: błądzący szereg daje tau tak samo albo bardziej ujemne w ${fmtPct(b.adfP)} przypadków, więc [[wartość p]] = ${p2(b.adfP)}. Dla A (tau = ${tau2(a.tau)}) wychodzi ${pAdf(a)}. Szare linie to granice z tablicy: ${ADF_LEVELS.map((l, i) => `${levelText(l)} ${tau2(crit[i])}`).join(', ')}.\n\n**KPSS:** szereg ma stały poziom. Granice tej miary z tablicy widać u góry: ${KPSS_LEVELS.map((l, i) => `${levelText(l)} ${eta3(kcrit[i])}`).join(', ')}. A (η = ${eta3(a.eta)}) nie dochodzi nawet do granicy ${levelText(KPSS_LEVELS[0])}, więc ${pKpss(a)} i nie odrzucamy stałego poziomu. B (η = ${eta3(b.eta)}) przekracza granicę ${levelText(KPSS_LEVELS[2])}, więc ${pKpss(b)} i odrzucamy.`;
    },
    why: (c) => {
      const { b } = nums(c);
      return `Wartość p mówi, jak często świat bez efektu dałby wynik co najmniej tak dobry (ADF) albo tak daleki od stałego poziomu (KPSS) jak nasz; nie jest szansą, że szereg błądzi. U B oba testy mówią to samo z dwóch stron: ADF nie ma dowodu na powrót do poziomu (${pAdf(b)}), a KPSS ma dowód na brak stałego poziomu (${pKpss(b)}).`;
    },
    formulas: (c) => {
      const { b } = nums(c);
      return [formula(term('wartość p ADF dla B', b.adfP, DIGITS_P, 'p'), [term('pole krzywej na lewo od tau B', b.adfP, DIGITS_P, 'ogon')])];
    },
    emphasize: () => ['wynik', 'ogon', 'p', 'tablica', 'eta'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny: błądzenia losowe',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const b = analyse(c.data.b);
      return `Losujemy ${fmtInt(sim.values.length)} błądzeń losowych po ${fmtCount(c.data.b.length, 'dzień', 'dni', 'dni')} i dla każdego liczymy tau tak samo jak dla B. Błądzeń z tau nie większym niż ${tau2(sim.observed)} było ${fmtInt(sim.extreme)}, więc wartość p z symulacji to ok. ${p2(sim.pValue)} (z tablicy: ${p2(b.adfP)}). Histogram leży na krzywej: tablica Dickeya–Fullera jest skrótem takiej symulacji.`;
    },
    why: 'Symulacja nie potrzebuje tablicy: wystarczy umieć losować błądzenia. Tak powstała tablica, a przy innej długości szeregu można ją zrobić od nowa.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Ile wychylenia wraca?',
    what: (c) => {
      const { a, b } = nums(c);
      return `Wartość p mówi, czy mamy dowód, a γ mówi, jak szybko szereg wraca: A oddaje następnego dnia ${fmtPct(-a.gamma)} wychylenia (−1 × (${g3(a.gamma)}) = ${g3(-a.gamma)}), B tylko ${fmtPct(-b.gamma)} (−1 × (${g3(b.gamma)}) = ${g3(-b.gamma)}). Szereg błądzący nie oddaje nic, a szereg o natychmiastowym powrocie oddaje całe wychylenie.`;
    },
    why: 'Raport podaje nie tylko „odrzucam” albo „nie odrzucam”, ale i tempo powrotu: u A dzień po wychyleniu zostaje mniej więcej połowa, u B prawie całe wychylenie zostaje na kolejne dni.',
    formulas: (c) => {
      const { a, b } = nums(c);
      return [
        formula(term('A: oddane następnego dnia', -a.gamma, DIGITS_G), ['−1 × (', term('γ A', a.gamma, DIGITS_G), ')']),
        formula(term('B: oddane następnego dnia', -b.gamma, DIGITS_G), ['−1 × (', term('γ B', b.gamma, DIGITS_G), ')']),
      ];
    },
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Dwa testy razem i odpowiedź',
    what: (c) => {
      const { a, b } = nums(c);
      return `Tabela „dwa testy, cztery wyniki”: ADF odrzuca i KPSS nie — stały poziom; ADF nie odrzuca i KPSS odrzuca — brak stałego poziomu: szereg błądzi albo ma trend lub skok poziomu (przy ${fmtCountCase(c.data.a.length, 'dniu', 'dniach')} wersja „ze stałą” ich nie odróżni, zob. zadanie 3 i 8.G6); oba odrzucają — sprzeczne sygnały, przy ${fmtCountCase(c.data.a.length, 'dniu', 'dniach')} rzadkie: obejrzyj wykres; żaden — za mało danych. **A** (tau ${tau2(a.tau)}, η ${eta3(a.eta)}) ma stały poziom: porównanie „przed” i „po” na średnich ma sens (z poprawką na pamięć, zob. 8.G2). **B** (tau ${tau2(b.tau)}, η ${eta3(b.eta)}) nie ma stałego poziomu: błądzi albo dryfuje, więc różnica średnich „przed” i „po” złapie dryf, a nie wdrożenie. Dla B porównujemy zmiany dzień do dnia, czyli [[różnicowanie|różnicowany]] szereg (zob. 10.4), albo szereg z grupą kontrolną (zob. 11.8).`;
    },
    why: (c) => `Jeden test to połowa odpowiedzi: ADF i KPSS mają odwrotne hipotezy, więc dopiero para wyników rozstrzyga. Przy ${fmtCountCase(c.data.a.length, 'dniu', 'dniach')} oba testy są słabe, więc wynik traktuj jako wskazówkę razem z wykresem (zob. pułapka 1).`,
    formulas: (c) => {
      const { a, b } = nums(c);
      return [gammaFormulas(a, 'A')[1], etaFormulas(a, 'A')[1], gammaFormulas(b, 'B')[1], etaFormulas(b, 'B')[1]];
    },
    emphasize: () => ['wynik'],
  },
];

const card = buildTestCard<Data>({
  id: '8.G5',
  title: 'Czas klatki wraca do poziomu, liczba graczy błądzi?',
  cardName: 'ADF i KPSS',
  level: 'dodatek',
  requires: [],
  defaultSeed: 1,
  question: (c) => {
    const { n, firstB, lastB } = nums(c);
    return `Dwa szeregi z ostatnich ${fmtCount(n, 'dnia', 'dni', 'dni')}: (A) średni dzienny czas klatki w Arenie, który skacze wokół ${fmtFixed(analyse(SERIES_A).mean, 2)} ms; (B) liczba aktywnych graczy dziennie, która zjechała z ${fmtInt(firstB)} do ${fmtInt(lastB)}. Analityk chce porównać „przed” i „po” wdrożeniu na obu. **Czy te szeregi mają stały poziom, do którego wracają, czy błądzą bez kotwicy?**`;
  },
  data: () => lessonData(),
  test: (d) => simpleAdf(d.b),
  card: {
    pytanie: 'wraca czy błądzi?',
    dane: (c) => `A i B po ${fmtInt(c.data.a.length)} dni`,
    miara: (c) => `tau B = ${tau2(c.result.statistic)}`,
    swiat: 'błądzenie losowe',
    p: (c) => `ADF ${p2(analyse(c.data.b).adfP)}; KPSS ${p2(analyse(c.data.b).kpssP)}`,
    efekt: (c) => `wraca: A ${fmtPct(-analyse(c.data.a).gamma)}, B ${fmtPct(-analyse(c.data.b).gamma)}`,
    symulacja: (c) => (c.sim ? `p ≈ ${p2(c.sim.pValue)}` : '…'),
  },
  nullDist: NULL_DIST,
  simulation: {
    kind: 'permutation',
    name: 'losowe błądzenia',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => walkTauDraw(d.b.length)),
    axis: 'null',
    lead: 'Losujemy błądzenia losowe i liczymy tau tak samo jak dla B: najpierw kilka powoli, potem tysiące naraz.',
    unit: ['błądzenie', 'błądzenia', 'błądzeń'],
  },
  assumptions: [
    { short: 'mało punktów, mała moc', text: `**mało punktów** — przy ${fmtInt(N_DAYS)} dniach oba testy są słabe: ADF często nie odrzuca błądzenia dla szeregu stacjonarnego z długą pamięcią (pułapka 1), więc wynik czytaj razem z wykresem i z drugim testem;` },
    { short: 'wersja zgodna z trendem', text: 'dobrana **wersja testu** — gdy szereg ma trend, użyj wersji „ze stałą i trendem”; wersja „ze stałą” bierze trend za brak powrotu do poziomu (zadanie 3);' },
    { short: 'bez skoku w środku', text: 'poziom nie zmienia się **skokiem** — jeden skok w środku szeregu udaje szereg błądzący (zob. 8.G6);' },
    { short: 'oba testy razem', text: `czytaj **oba testy razem** — ADF i KPSS mają odwrotne hipotezy zerowe, więc „nie odrzucam” w jednym z nich nie rozstrzyga; próg ${fmtPct(ALPHA)} jest umowny.` },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('odpowiedz')
      ? 'Pola, w które trafiają A i B, są zaznaczone; niżej świat bez efektu ADF z wynikami obu szeregów.'
      : c.reached('swiat')
        ? 'U góry oś KPSS: niebieskie pole — nie odrzucamy stałego poziomu, drugie pole — odrzucamy. Na dole krzywa ADF: zacieniony ogon to wartość p dla B.'
        : c.reached('kpss')
          ? 'Linie narastających sum odchyleń od średniej: A kręci się przy zerze, B robi wielki łuk.'
          : c.reached('adf')
            ? 'Każdy punkt to jeden dzień; gruba prosta ma nachylenie γ.'
            : 'Na górze A (czas klatki), niżej B (aktywni gracze); przerywana linia to średnia.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});

// Obejście szablonu: wzór ściągi „odpowiednik symulacyjny” mówi o tasowaniach, a tu losujemy błądzenia (życzenie: dopełniacz z simulation.unit w card.ts).
export const SIM_SHEET_FORMULA = `losowe błądzenia: ${fmtInt(RESAMPLES)} razy → wartość p = (liczba co najmniej tak skrajnych + 1) / (liczba błądzeń + 1)`;
export default {
  ...card,
  sheet: { ...card.sheet, words: card.sheet.words.map((w) => (w.name === 'odpowiednik symulacyjny' ? { ...w, formula: SIM_SHEET_FORMULA } : w)) },
};
