/**
 * Lekcja 0.5 — zadania (specyfikacja, sekcja „Zadania”):
 *   1 studium (trzy odczyty z osi logarytmicznej), 2 predykcja na scenie (gdzie stanie najwyższy słupek),
 *   3 wybór wielokrotny (kiedy oś logarytmiczna), 4 znajdź błąd, 5 liczbowe (środek osi 2–200 ms).
 * Klucze liczone z tych samych funkcji co lekcja (reading, geoMid, logBins).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, Task } from '../../engine/types';
import { LIN, LOG, MEDIAN, N, SPAN, binCenter, binTotal, drawZ, durations, geoMid, logBins, peakBins, reading, roundTo, type Bins } from './model';
import { CAM_FLAT, FLAT, axisActors, barItems, edgeText, logAxisTitle, rugItems, sesji, tickText, xOf } from './scene';

// ───────────────────────────── zadanie 1: studium ─────────────────────────────

/** Trzy znaczniki: ułamek drogi i dolna kreska. */
export const Z1 = [
  { id: 'a', frac: 0.3, lower: 1, tol: 0.1 },
  { id: 'b', frac: 0.7, lower: 10, tol: 1.5 },
  { id: 'c', frac: 0.5, lower: 100, tol: 5 },
] as const;

/** Odczyt dokładny i liniowy (pomyłka) dla znacznika. */
const exact = (z: (typeof Z1)[number]): number => z.lower * 10 ** z.frac;
const linear = (z: (typeof Z1)[number]): number => z.lower + z.frac * (z.lower * 10 - z.lower);
const posText = (f: number): string => (f === 0.5 ? 'dokładnie w połowie drogi' : `w ${fmtPct(f)} drogi`);

function z1Stage(z: (typeof Z1)[number]): Task {
  const upper = z.lower * 10;
  const r = reading(exact(z));
  const factor = fmtFixed(r.factor, 2);
  const val = fmtFixed(r.shown, r.digits);
  const lin = linear(z);
  return {
    kind: 'liczbowe',
    id: `0.5-z1${z.id}`,
    title: `Znacznik między ${tickText(z.lower)} a ${tickText(upper)}`,
    prompt: `Znacznik stoi ${posText(z.frac)} od kreski **${tickText(z.lower)} min** do kreski **${tickText(upper)} min**. **Jaką długość sesji pokazuje?** Wpisz liczbę minut.`,
    answer: exact(z),
    tolerance: z.tol,
    unit: 'min',
    answerText: `${z.lower >= 100 ? fmtInt(exact(z)) : fmtFixed(exact(z), 1)} min`,
    mistakes: [{ value: lin, tolerance: z.tol, message: 'To odczyt liniowy: ułamek drogi razy różnica kresek, dodany do dolnej kreski. Na osi logarytmicznej ułamek drogi jest wykładnikiem: mówi, jaką część mnożenia „razy 10” przeszedł znacznik.' }],
    solution: [
      `Odcinek: od kreski ${tickText(z.lower)} do kreski ${tickText(upper)}, czyli jedno „razy 10”. Ułamek drogi: ${frac(z.frac)}.`,
      `10 do potęgi ${frac(z.frac)} ≈ ${factor}`,
      `wartość = dolna kreska × 10 do potęgi ułamek drogi = ${tickText(z.lower)} × ${factor} = ${val} min`,
    ],
    hints: [
      `Który to odcinek i ile to „razy”? Od ${tickText(z.lower)} do ${tickText(upper)} to jedno mnożenie przez 10; znacznik przeszedł tylko część tej drogi.`,
      'wartość = dolna kreska × 10 do potęgi ułamek drogi. Policz najpierw 10 do potęgi ułamka — kalkulatorem albo w Pythonie (`10 ** ułamek`).',
      `10 do potęgi ${frac(z.frac)} ≈ ${factor}, więc ${tickText(z.lower)} × ${factor} = ${val} min.`,
    ],
    explanation: `${val} min, a nie ${fmtNum(lin, 1)} min, jak wyszłoby na osi liniowej. ${z.frac === 0.5 ? `Połowa drogi to pierwiastek z iloczynu końców: √(${tickText(z.lower)} × ${tickText(upper)}) ≈ ${fmtInt(Math.sqrt(z.lower * upper))}.` : `Znacznik w ${fmtPct(z.frac)} drogi to „${krotnie(r.factor, 2)} więcej niż dolna kreska”.`}`,
    samples: { correct: fmtNum(exact(z), 1), wrong: fmtNum(lin, 1) },
  };
}
const frac = (f: number): string => fmtFixed(f, 1);

// ───────────────────────────── zadanie 2: predykcja na scenie ─────────────────────────────

/** Opcje: ok. 1, ok. 12 (typowa sesja), ok. 60, ok. 250 min. */
export const Z2_OPTIONS = [
  { id: 'a', v: 1 },
  { id: 'b', v: MEDIAN },
  { id: 'c', v: 60 },
  { id: 'd', v: 250 },
] as const;

export interface Z2State {
  z: Float64Array;
}

const z2Bins = (s: Z2State): Bins => logBins(durations(s.z), LOG.width);

/** Opcje najbliższe (na osi logarytmicznej) środkowi najwyższego słupka — przy remisie słupków każda pasująca. */
export function z2Correct(b: Bins): string[] {
  const out = new Set<string>();
  for (const k of peakBins(b)) {
    const c = Math.log10(binCenter(b, k));
    let best = Infinity;
    for (const o of Z2_OPTIONS) best = Math.min(best, Math.abs(Math.log10(o.v) - c));
    for (const o of Z2_OPTIONS) if (Math.abs(Math.abs(Math.log10(o.v) - c) - best) < 1e-12) out.add(o.id);
  }
  return [...out];
}

const peakDesc = (b: Bins): string =>
  peakBins(b)
    .map((k) => `${edgeText(b.edges[k])}–${edgeText(b.edges[k + 1])} min (${sesji(binTotal(b, k))})`)
    .join(' i ');

const z2Demo: Demo<Z2State> = {
  params: [],
  intro: `${sesji(N)} z lekcji na osi logarytmicznej, koszyki co ${fmtNum(LOG.width)} dekady.`,
  init: (env) => ({ z: drawZ(env) }),
  view(s) {
    const b = z2Bins(s);
    const dur = durations(s.z);
    const x = xOf(FLAT, b);
    const k = peakBins(b)[0];
    const labels: LabelItem[] = [{ key: 'szczyt', pos: [x(binCenter(b, k)), FLAT.y0 + FLAT.h + 0.25, 0.3], text: `najwyższy słupek: ${edgeText(b.edges[k])}–${edgeText(b.edges[k + 1])} min`, style: 'value', anchor: 'bottom', tags: ['szczyt'] }];
    const peaks = new Set(peakBins(b));
    const actors: ActorSpec[] = [
      ...axisActors(FLAT, b, { id: 'log', title: logAxisTitle('długość sesji (min)', b.domain), yTitle: 'liczba sesji' }),
      { kind: 'blocks', id: 'slupki-log', shape: 'box', items: barItems(FLAT, b, { tail: true, prefix: 'log', tags: (j) => (peaks.has(j) ? ['szczyt'] : []) }) },
      { kind: 'blocks', id: 'dywanik', shape: 'box', items: rugItems(FLAT, b, dur, true, (i) => `sesja ${fmtInt(i + 1)}: ${fmtNum(dur[i], 1)} min`) },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return { camera: CAM_FLAT, actors, caption: `Ten sam dzień na osi logarytmicznej. Koszyki co ${fmtNum(LOG.width)} dekady: im dalej w prawo, tym więcej minut obejmuje koszyk.` };
  },
  formulas(s): LiveFormula[] {
    const b = z2Bins(s);
    const k = peakBins(b)[0];
    const lo = roundTo(b.edges[k], 2);
    const hi = roundTo(b.edges[k + 1], 2);
    return [
      {
        result: { label: 'szerokość najwyższego koszyka (min)', value: roundTo(hi - lo, 2), text: fmtFixed(hi - lo, 2), tag: 'szczyt' },
        expr: [{ label: 'prawa krawędź (min)', value: hi, text: fmtFixed(hi, 2) }, '−', { label: 'lewa krawędź (min)', value: lo, text: fmtFixed(lo, 2) }],
        note: `Koszyk przy 1 min obejmuje tylko ${fmtNum(10 ** LOG.width - 1, 2)} min, a koszyk przy ${fmtInt(MEDIAN)} min — kilka minut. Wysokość słupka zależy od tego, ile minut obejmuje koszyk.`,
      },
    ];
  },
};

const z2Text = (id: string): string => {
  const o = Z2_OPTIONS.find((x) => x.id === id)!;
  return `ok. ${fmtInt(o.v)} min`;
};

// ───────────────────────────── zadanie 5: środek osi ─────────────────────────────

export const Z5 = { lo: 2, hi: 200 };
const Z5_MID = geoMid(Z5.lo, Z5.hi);
const Z5_ARITH = (Z5.lo + Z5.hi) / 2;
const Z5_RATIO = Math.sqrt(Z5.hi / Z5.lo);

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const Z4 = { lo: 10, hi: 100, first: [1, 10] as const };

export const tasks: Task[] = [
  {
    kind: 'studium',
    id: '0.5-z1',
    title: 'Odczytaj wartości z osi logarytmicznej',
    prompt: 'Trzy znaczniki na tej samej osi. Etapy odblokowują się po kolei.',
    intro: `Raport pokazuje długości sesji na osi logarytmicznej z kreskami ${[1, 10, 100, 1000].map(tickText).join(', ')} min. Odczytaj wartości trzech znaczników. Nie licz „na oko”: użyj algorytmu z lekcji.`,
    stages: Z1.map(z1Stage) as Array<Exclude<Task, { kind: 'studium' }>>,
    hints: [
      'Każdy etap ma własne podpowiedzi. Algorytm jest ten sam: kreski po obu stronach, ułamek drogi, mnożenie.',
      'wartość = dolna kreska × 10 do potęgi ułamek drogi.',
      `Odpowiedzi: ${Z1.map((z) => `${tickText(z.lower)} × ${fmtFixed(reading(exact(z)).factor, 2)} = ${fmtFixed(reading(exact(z)).shown, reading(exact(z)).digits)} min`).join('; ')}.`,
    ],
    explanation: 'Za każdym razem ten sam rachunek: dolna kreska razy 10 do potęgi ułamek drogi. Odczyt liniowy daje za każdym razem za dużo, bo na osi logarytmicznej pierwsza część odcinka obejmuje mało minut, a ostatnia — dużo.',
  },
  {
    kind: 'predykcja',
    id: '0.5-z2',
    title: 'Gdzie stanie najwyższy słupek',
    prompt: `Na osi liniowej najwyższy słupek to koszyk 0–${fmtInt(LIN.width)} min. **Po przełączeniu na oś logarytmiczną (koszyki co ${fmtNum(LOG.width)} dekady) najwyższy słupek będzie przy…**`,
    input: { type: 'choice', options: Z2_OPTIONS.map((o) => ({ id: o.id, text: z2Text(o.id) })) },
    hints: [
      `Wysokość słupka to liczba sesji w koszyku. Ile minut obejmuje koszyk przy 1 min, a ile przy ${fmtInt(MEDIAN)} min?`,
      `Koszyk logarytmiczny przy 1 min ma ${fmtNum(10 ** LOG.width - 1, 2)} min szerokości, przy ${fmtInt(SPAN.lo)} min — ${fmtNum(SPAN.lo * (10 ** LOG.width - 1), 1)} min. Ile sesji mieści się w tak wąskim koszyku przy lewym brzegu osi?`,
      `Po zlogarytmowaniu najwięcej sesji wpada w koszyki wokół typowej długości: połowa sesji jest krótsza niż ok. ${fmtInt(MEDIAN)} min, połowa dłuższa, a koszyki po obu stronach mają podobną liczbę sesji. Szczyt stoi przy ok. ${fmtInt(MEDIAN)} min.`,
    ],
    explanation: `Najwyższy słupek na osi logarytmicznej stoi przy typowej długości sesji, ok. ${fmtInt(MEDIAN)} min. Na osi liniowej pierwszy koszyk ma ${fmtInt(10)} min szerokości, a na logarytmicznej koszyk 1–${fmtNum(10 ** LOG.width, 2)} min ma tylko ${fmtNum(10 ** LOG.width - 1, 2)} min. Wysokość słupka zależy od tego, ile minut obejmuje koszyk.`,
    demo: z2Demo,
    reveal(answer, state) {
      const b = z2Bins(state as Z2State);
      const good = z2Correct(b);
      const ok = good.includes(String(answer));
      let comment: string;
      if (ok) comment = `Trafione. Po zlogarytmowaniu garb stoi przy typowej długości sesji, a krótkie sesje rozkładają się na wąskie koszyki: koszyk przy 1 min obejmuje ${fmtNum(10 ** LOG.width - 1, 2)} min.`;
      else if (answer === 'a') comment = `„Najwięcej było najkrótszych, więc szczyt zostanie przy lewym brzegu” — to złudzenie osi liniowej. Tam pierwszy koszyk ma ${fmtInt(10)} min szerokości, a na logarytmicznej koszyk 1–${fmtNum(10 ** LOG.width, 2)} min tylko ${fmtNum(10 ** LOG.width - 1, 2)} min. Wysokość słupka zależy od tego, ile minut obejmuje koszyk.`;
      else comment = 'Ogon na osi logarytmicznej jest wreszcie widoczny, ale słupki ogona są niskie: sesji dłuższych niż godzina jest kilka procent. Garb stoi tam, gdzie leży typowa sesja.';
      return { truthText: `najwyższy słupek: ${peakDesc(b)}`, verdict: ok ? 'trafione' : 'daleko', comment };
    },
    samples: { correct: 'b', wrong: 'a' },
  },
  {
    kind: 'wybor',
    id: '0.5-z3',
    multiple: true,
    title: 'Kiedy oś logarytmiczna',
    prompt: '**Do których wykresów oś logarytmiczna to dobry wybór?** Zaznacz wszystkie pasujące.',
    options: [
      {
        id: 'ladowanie',
        text: 'Czasy ładowania strefy: od 0,5 do 60 s.',
        correct: true,
        why: `Zakres to 60 / 0,5 = ${fmtInt(60 / 0.5)} razy, ponad dwa rzędy wielkości. Czasy są dodatnie i rosną „razy”: oś logarytmiczna pokaże i szybkie, i bardzo wolne ładowania.`,
      },
      {
        id: 'zdarzenia',
        text: `Liczba zdarzeń na użytkownika: od 1 do ${fmtInt(5000)}.`,
        correct: true,
        why: `Od 1 do ${fmtInt(5000)} to ${fmtNum(Math.log10(5000), 1)} rzędu wielkości. Na osi liniowej prawie wszyscy użytkownicy zlaliby się w jeden słupek przy zerze.`,
      },
      {
        id: 'sesje-dzien',
        text: `Liczba sesji dziennie: od ${fmtInt(1800)} do ${fmtInt(2400)}.`,
        correct: false,
        why: `Kusi, bo to duże liczby, a oś logarytmiczna kojarzy się z dużymi liczbami. Ale zakres to tylko ${fmtInt(2400)} / ${fmtInt(1800)} = ${fmtNum(2400 / 1800, 2)} — ułamek jednej dekady. Oś wygląda prawie jak liniowa, tylko trudniej z niej odczytać różnice.`,
      },
      {
        id: 'awarie',
        text: 'Odsetek sesji z awarią dzień po dniu, w tym dni z 0%.',
        correct: false,
        why: 'Kusi, bo odsetki bywają bardzo małe i dużo większe, więc zakres wydaje się szeroki. Ale dni z 0% nie mają logarytmu: znikną z wykresu, a to akurat najlepsze dni.',
      },
      {
        id: 'zmiana',
        text: 'Zmiana czasu klatki przed i po buildzie: od −3 do +3 ms.',
        correct: false,
        why: 'Kusi, bo to „zmiana”, a oś logarytmiczna dobrze pokazuje zmiany „razy”. Ale tu połowa wartości jest ujemna, a zero i liczby ujemne nie mają logarytmu. Różnice pokazuje się na osi liniowej z zerem pośrodku.',
      },
    ],
    hints: [
      'Dla każdego wykresu zadaj dwa pytania: czy są zera albo liczby ujemne? Ile razy największa wartość jest większa od najmniejszej?',
      'Oś logarytmiczna potrzebuje wartości dodatnich i zakresu na co najmniej kilka „razy 10”. Gdy zakres to ułamek jednej dekady, nic nie zyskasz.',
      `Ładowanie: 60 / 0,5 = ${fmtInt(120)} razy, wartości dodatnie — tak. Zdarzenia: ${fmtInt(5000)} / 1 = ${fmtInt(5000)} razy — tak. Sesje dziennie: ${fmtInt(2400)} / ${fmtInt(1800)} = ${fmtNum(2400 / 1800, 2)} — nie. Awarie: są zera — nie. Zmiana czasu klatki: wartości ujemne — nie.`,
    ],
    explanation: 'Oś logarytmiczna pomaga, gdy wartości są dodatnie i rozciągają się na kilka rzędów wielkości (czasy, liczby zdarzeń na użytkownika). Szkodzi przy zerach i wartościach ujemnych (znikają) oraz przy wąskim zakresie (nic nie zyskuje, a utrudnia odczyt).',
    samples: { correct: ['ladowanie', 'zdarzenia'], wrong: ['ladowanie', 'sesje-dzien'] },
  },
  {
    kind: 'znajdz-blad',
    id: '0.5-z4',
    title: 'Opis wykresu logarytmicznego',
    prompt: 'Analityk opisał wykres czasów sesji na osi logarytmicznej. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Histogram długości sesji, oś logarytmiczna z kreskami ${[1, 10, 100].map(tickText).join(', ')} min; garb przy ok. ${fmtInt(MEDIAN)} min.`,
    segments: [
      { id: 's1', text: `Kolejne kreski ${[1, 10, 100].map(tickText).join(', ')} oznaczają mnożenie przez 10.`, isError: false, why: 'Tak: na osi logarytmicznej każdy taki sam odcinek to to samo mnożenie.' },
      {
        id: 's2',
        text: `Znacznik w połowie drogi między ${fmtInt(Z4.lo)} a ${fmtInt(Z4.hi)} to ${fmtInt((Z4.lo + Z4.hi) / 2)} min.`,
        isError: true,
        why: `${fmtInt((Z4.lo + Z4.hi) / 2)} to średnia z końców — środek osi liniowej. Na osi logarytmicznej połowa drogi to √(${fmtInt(Z4.lo)} × ${fmtInt(Z4.hi)}) ≈ ${fmtNum(geoMid(Z4.lo, Z4.hi), 1)} min.`,
      },
      {
        id: 's3',
        text: `Słupki ${fmtInt(Z4.first[0])}–${fmtInt(Z4.first[1])} min i ${fmtInt(Z4.lo)}–${fmtInt(Z4.hi)} min są równej szerokości, więc obejmują tyle samo minut.`,
        isError: true,
        why: `Równa szerokość na osi logarytmicznej to równe mnożenie (× 10), nie równa liczba minut. Pierwszy obejmuje ${fmtInt(Z4.first[1])} − ${fmtInt(Z4.first[0])} = ${fmtInt(Z4.first[1] - Z4.first[0])} min, drugi ${fmtInt(Z4.hi)} − ${fmtInt(Z4.lo)} = ${fmtInt(Z4.hi - Z4.lo)} min.`,
      },
      {
        id: 's4',
        text: 'Na wykresie nie ma sesji o długości 0, więc żadna sesja nie przerwała się przy starcie.',
        isError: true,
        why: 'Zero nie mieści się na osi logarytmicznej. Sesje o długości 0 mogły być w danych — wykres ich po prostu nie pokazuje albo narzędzie je odrzuciło. Trzeba je policzyć osobno.',
      },
      { id: 's5', text: `Garb przy ok. ${fmtInt(MEDIAN)} min to typowa długość sesji.`, isError: false, why: 'Tak: na osi logarytmicznej garb stoi przy typowej długości — mniej więcej połowa sesji jest krótsza, połowa dłuższa.' },
    ],
    correctReasoning: `Kreski ${[1, 10, 100].map(tickText).join(', ')} to kolejne mnożenia przez 10. Połowa drogi między ${fmtInt(Z4.lo)} a ${fmtInt(Z4.hi)} to √(${fmtInt(Z4.lo)} × ${fmtInt(Z4.hi)}) ≈ ${fmtNum(geoMid(Z4.lo, Z4.hi), 1)} min. Koszyk ${fmtInt(Z4.lo)}–${fmtInt(Z4.hi)} min obejmuje ${krotnie((Z4.hi - Z4.lo) / (Z4.first[1] - Z4.first[0]))} więcej minut niż ${fmtInt(Z4.first[0])}–${fmtInt(Z4.first[1])} min, choć na osi jest tak samo szeroki. Zer na tej osi nie widać, więc o sesjach przerwanych przy starcie wykres nic nie mówi. Garb przy ok. ${fmtInt(MEDIAN)} min to typowa sesja.`,
    hints: [
      'Przy każdym zdaniu zapytaj: czy autor czyta oś jak liniową? I czy wnioskuje z tego, czego wykres w ogóle nie może pokazać?',
      'Sprawdź połowę drogi (pierwiastek z iloczynu), liczbę minut w koszykach (odejmij krawędzie) i to, gdzie na takiej osi leży zero.',
      `Błędne są fragmenty drugi, trzeci i czwarty. Drugi: połowa drogi to ${fmtNum(geoMid(Z4.lo, Z4.hi), 1)}, nie ${fmtInt((Z4.lo + Z4.hi) / 2)}. Trzeci: ${fmtInt(Z4.first[1] - Z4.first[0])} min kontra ${fmtInt(Z4.hi - Z4.lo)} min. Czwarty: zero nie ma położenia na osi logarytmicznej.`,
    ],
    explanation: 'Trzy błędy z tej lekcji naraz: środek osi liczony jak na liniowej, równa szerokość koszyków wzięta za równą liczbę minut i wniosek z braku zer, których oś logarytmiczna i tak nie pokaże.',
    samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
  },
  {
    kind: 'liczbowe',
    id: '0.5-z5',
    title: 'Środek osi czasu klatki',
    prompt: `Oś logarytmiczna czasu klatki biegnie od **${fmtInt(Z5.lo)} ms** do **${fmtInt(Z5.hi)} ms**. **Jaka wartość leży dokładnie na środku osi?**`,
    answer: Z5_MID,
    tolerance: 0.5,
    unit: 'ms',
    answerText: `${fmtInt(Z5_MID)} ms`,
    mistakes: [
      { value: Z5_ARITH, tolerance: 1, message: 'To średnia z końców — środek osi liniowej („tyle samo milisekund w obie strony”). Na osi logarytmicznej środek jest tyle samo *razy* większy od lewego końca, ile razy mniejszy od prawego.' },
      { value: Z5_RATIO, tolerance: 0.5, message: 'To pierwiastek z ilorazu końców — mówi, ile razy środek jest większy od lewego końca, ale sam nie jest środkiem. Pomnóż końce zamiast je dzielić.' },
    ],
    solution: [
      'środek osi logarytmicznej = pierwiastek z (lewy koniec × prawy koniec)',
      `= √(${fmtInt(Z5.lo)} × ${fmtInt(Z5.hi)}) = √${fmtInt(Z5.lo * Z5.hi)} = ${fmtInt(Z5_MID)} ms`,
      `sprawdzenie: ${fmtInt(Z5_MID)} / ${fmtInt(Z5.lo)} = ${fmtInt(Z5_MID / Z5.lo)} i ${fmtInt(Z5.hi)} / ${fmtInt(Z5_MID)} = ${fmtInt(Z5.hi / Z5_MID)} — tyle samo razy w obie strony`,
    ],
    hints: [
      'Na środku osi logarytmicznej wartość jest tyle samo razy większa od lewego końca, ile razy mniejsza od prawego.',
      'środek = pierwiastek z iloczynu końców.',
      `√(${fmtInt(Z5.lo)} × ${fmtInt(Z5.hi)}) = √${fmtInt(Z5.lo * Z5.hi)} = ${fmtInt(Z5_MID)}. Sprawdzenie: ${fmtInt(Z5_MID)} / ${fmtInt(Z5.lo)} = ${fmtInt(Z5_MID / Z5.lo)} i ${fmtInt(Z5.hi)} / ${fmtInt(Z5_MID)} = ${fmtInt(Z5.hi / Z5_MID)}.`,
    ],
    explanation: `Środek osi logarytmicznej to średnia geometryczna końców: ${fmtInt(Z5_MID)} ms, ${fmtCount(Z5.hi / Z5_MID, 'raz', 'razy', 'razy')} od każdego końca. Średnia z końców (${fmtInt(Z5_ARITH)} ms) leży dużo bliżej prawego końca osi.`,
    samples: { correct: fmtInt(Z5_MID), wrong: fmtInt(Z5_ARITH) },
  },
];
