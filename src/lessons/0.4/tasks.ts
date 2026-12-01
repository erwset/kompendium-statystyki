/**
 * Lekcja 0.4 — zadania: manipulacja szerokością (dwa garby według reguły), numer koszyka na papierze,
 * predykcja „więcej sesji przy wąskich koszykach", znajdź błąd w raporcie, kolejność budowy histogramu.
 */
import { fmtInt, fmtNum, krotnie, plural } from '../../engine/format';
import type { Demo, FindErrorTask, LiveFormula, ManipulationTask, NumericTask, OrderTask, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import {
  BUILDS,
  ORIGIN,
  PROM_MIN,
  PROM_PCT,
  STREAM_TASK,
  STREAM_TASK_PREDICT,
  T2,
  T3,
  WIDTH,
  WIDTHS,
  WIDTH_NARROW,
  WIDTH_SLIDER,
  drawDay,
  humps,
  humpsByWidth,
  leftEdgeOf,
  makeBins,
  tallest,
  type Bins,
} from './model';
import { CAM_TASK, TASK, domainFor, garbow, histScene, humpText, koszykow, ms, readLabel, sesjach, sesji, topText } from './scene';

const LABEL_Y = 3.6;

// ───────────────────────────── 1. manipulacja ─────────────────────────────

interface WidthState {
  width: number;
  values: Float64Array;
  /** Liczba garbów przy każdej szerokości z suwaka (WIDTHS) — status jest prawdziwy przy każdym ustawieniu. */
  byWidth: number[];
}

const widthOf = (env: { params: Record<string, unknown> }): number => {
  const v = env.params.szerokosc;
  return typeof v === 'number' && Number.isFinite(v) ? v : WIDTH_NARROW;
};
const taskBins = (s: WidthState): Bins => makeBins(s.values, ORIGIN, s.width);
/** Liczba garbów przy bieżącej szerokości — z tablicy wszystkich ustawień. */
const humpsAt = (s: WidthState): number => {
  const k = WIDTHS.findIndex((w) => Math.abs(w - s.width) < 1e-9);
  return k >= 0 ? s.byWidth[k] : humps(taskBins(s).counts).length;
};

const widthDemo: Demo<WidthState> = {
  params: [
    { id: 'szerokosc', label: 'Szerokość koszyka', kind: 'slider', default: WIDTH_NARROW, min: WIDTH_SLIDER.min, max: WIDTH_SLIDER.max, step: WIDTH_SLIDER.step, format: (v) => ms(v) },
  ],
  init(env) {
    const values = drawDay(env, STREAM_TASK, 0);
    return { width: widthOf(env), values, byWidth: humpsByWidth(values) };
  },
  view(s): SceneSpec {
    const b = taskBins(s);
    const peaks = humps(b.counts);
    return histScene({
      camera: CAM_TASK,
      frame: TASK,
      values: s.values,
      domain: domainFor(ORIGIN, b.end),
      bins: b,
      layout: 'columns',
      look: { highlight: -1 },
      yAxis: { title: 'liczba sesji' },
      peaks,
      labels: [readLabel('lewy', TASK.x0, LABEL_Y, humpText(peaks.length), 'left', 'accent', ['garby']), readLabel('prawy', TASK.x1, LABEL_Y, topText(tallest(b.counts)), 'right')],
      caption: `${sesji(s.values.length)} z Areny, koszyki po ${ms(s.width)} od ${ms(ORIGIN)}. Strzałki: garby według reguły.`,
    });
  },
  readouts(s): Readout[] {
    const b = taskBins(s);
    return [
      { label: 'garbów według reguły', text: fmtInt(humpsAt(s)), value: humpsAt(s), tag: 'garby', strong: true },
      { label: 'najwyższy słupek', text: sesji(tallest(b.counts)), value: tallest(b.counts) },
      { label: 'liczba koszyków', text: fmtInt(b.count), value: b.count },
    ];
  },
};

const manipulation: ManipulationTask = {
  kind: 'manipulacja',
  id: '0.4-z1-dwa-garby',
  title: 'Szerokość, przy której widać dwa garby',
  prompt: `Ustaw szerokość koszyka tak, żeby histogram pokazywał dwa garby — według reguły z odczytu: garb musi wystawać o co najmniej ${fmtInt(PROM_MIN)} sesje i o ${fmtInt(PROM_PCT)}% najwyższego słupka. Początek koszyków stoi na ${ms(ORIGIN)}.`,
  demo: widthDemo,
  check(state) {
    const s = state as WidthState;
    const k = humpsAt(s);
    const b = taskBins(s);
    const base = `garbów: ${fmtInt(k)}; najwyższy słupek: ${sesji(tallest(b.counts))}; ${koszykow(b.count)}.`;
    if (k === 2) return { ok: true, status: `${base} Dwa garby — tak wygląda kształt, który nie jest ani szumem, ani zatarciem.` };
    if (k > 2) return { ok: false, status: `${base} Za dużo garbów: koszyki są tak wąskie, że przypadek rzeźbi ząbki.` };
    return { ok: false, status: `${base} Tylko jeden garb: koszyki są tak szerokie, że dołek zniknął w środku koszyka.` };
  },
  hints: [
    `Zacznij od skrajnych ustawień: ${ms(WIDTH_SLIDER.min)} i ${ms(WIDTH_SLIDER.max)}. Zobacz, co psuje się na każdym końcu.`,
    'Szukaj szerokości, przy której słupki mają po kilkanaście, kilkadziesiąt sesji: dość, żeby przypadek nie rządził, i dość wąsko, żeby dołek między skupiskami nie wpadł w środek jednego koszyka.',
    `Ustaw ${ms(WIDTH)}. Koszyki to ${fmtNum(ORIGIN)}–${fmtNum(ORIGIN + WIDTH)}, ${fmtNum(ORIGIN + WIDTH)}–${fmtNum(ORIGIN + 2 * WIDTH)} ms i tak dalej. Najwyższe słupki tworzą dwa skupiska — szybsze sesje po lewej, wolniejsze po prawej — a między nimi jest dołek. Odczyt powinien pokazać dwa garby; jeśli nie, przesuń suwak o jeden krok w lewo albo w prawo i sprawdź jeszcze raz.`,
  ],
  explanation: 'Dobra szerokość leży między dwoma błędami: za wąsko — szum (wiele przypadkowych ząbków), za szeroko — zatarcie (dołek ginie w koszyku). Poprawny jest cały zakres szerokości, przy których reguła widzi dwa garby, a nie jedna „właściwa” liczba.',
  samples: { correct: { szerokosc: WIDTH }, wrong: { szerokosc: WIDTH_NARROW } },
};

// ───────────────────────────── 2. numer koszyka na papierze ─────────────────────────────

const t2Answer = leftEdgeOf(T2.origin, T2.width, T2.value);
const t2Quot = (T2.value - T2.origin) / T2.width;
const t2Full = Math.floor(t2Quot);

const numeric: NumericTask = {
  kind: 'liczbowe',
  id: '0.4-z2-krawedz',
  title: 'Lewa krawędź koszyka',
  prompt: `Koszyki mają szerokość ${ms(T2.width)} i zaczynają się od ${ms(T2.origin)}. Sesja ma średni czas klatki ${ms(T2.value)}. **Podaj lewą krawędź jej koszyka.**`,
  answer: t2Answer,
  tolerance: 0.01,
  unit: 'ms',
  answerText: `${ms(t2Answer)} (koszyk ${fmtNum(t2Answer)}–${ms(t2Answer + T2.width)})`,
  mistakes: [
    { value: Math.floor(T2.value / 10) * 10, message: `To zaokrąglenie do „okrągłej” liczby. Krawędzie leżą co ${ms(T2.width)} od ${ms(T2.origin)}, a nie na pełnych dziesiątkach.` },
    { value: t2Answer + T2.width, message: 'To prawa krawędź koszyka — zaokrągliłeś w górę. Pełnych koszyków przed sesją liczymy tyle, ile wynosi część całkowita.' },
    { value: T2.value, message: 'To sama wartość sesji. Pytanie jest o lewą krawędź koszyka, w którym ta wartość leży.' },
    { value: t2Quot, tolerance: 0.005, message: 'To liczba szerokości koszyka między początkiem a sesją — dopiero z niej wychodzi krawędź.' },
  ],
  solution: [
    `Odległość od początku: ${fmtNum(T2.value)} − ${fmtNum(T2.origin)} = ${fmtNum(T2.value - T2.origin)}.`,
    `Ile szerokości się w niej mieści: ${fmtNum(T2.value - T2.origin)} / ${fmtNum(T2.width)} = ${fmtNum(t2Quot, 3)} — pełnych ${fmtInt(t2Full)}.`,
    `Lewa krawędź = początek + pełne koszyki × szerokość = ${fmtNum(T2.origin)} + ${fmtInt(t2Full)} × ${fmtNum(T2.width)} = ${fmtNum(t2Answer)} ms.`,
    `Sprawdzenie: koszyk ${fmtNum(t2Answer)}–${ms(t2Answer + T2.width)} zawiera ${ms(T2.value)}.`,
  ],
  hints: [
    'Ile pełnych szerokości koszyka mieści się między początkiem a wartością sesji?',
    `${fmtNum(T2.value - T2.origin)} / ${fmtNum(T2.width)} = ${fmtNum(t2Quot, 3)} — pełnych jest ${fmtInt(t2Full)}.`,
    `Lewa krawędź = początek + pełne koszyki × szerokość = ${fmtNum(T2.origin)} + ${fmtInt(t2Full)} × ${fmtNum(T2.width)} = ${fmtNum(t2Answer)}.`,
  ],
  explanation: `Ten sam przepis, który przypisuje sesję do koszyka: odejmij początek, podziel przez szerokość, weź część całkowitą, a potem wróć na oś — początek + część całkowita × szerokość. Tak liczy \`FLOOR\` w SQL.`,
  samples: { correct: fmtNum(t2Answer), wrong: fmtNum(Math.floor(T2.value / 10) * 10) },
};

// ───────────────────────────── 3. predykcja: więcej sesji przy wąskich koszykach ─────────────────────────────

interface ManyState {
  /** Liczba garbów w kolejnych dniach dla małej i dużej liczby sesji. */
  small: number[];
  big: number[];
  /** Dzień z dużą liczbą sesji pokazany na scenie: pierwszy z dni o najczęstszej liczbie garbów. */
  values: Float64Array;
  /** Numer tego dnia (od 1). */
  day: number;
}

/**
 * Najczęstsza liczba garbów wśród dni; przy remisie wygrywa 2 (jeśli jest wśród najczęstszych), potem mniejsza.
 * Scena pokazuje dzień typowy, a nie przypadkowy dzień 1.
 */
export function typicalCount(counts: readonly number[]): number {
  const freq = new Map<number, number>();
  for (const k of counts) freq.set(k, (freq.get(k) ?? 0) + 1);
  const top = Math.max(...freq.values());
  const best = [...freq.entries()].filter(([, f]) => f === top).map(([k]) => k);
  return best.includes(2) ? 2 : Math.min(...best);
}

const meanOf = (xs: readonly number[]): number => xs.reduce((a, x) => a + x, 0) / xs.length;
const garbuFrac = (x: number): string => `${fmtNum(x, 1)} ${plural(Math.round(x * 10) / 10, 'garb', 'garby', 'garbów', 'garbu')}`;

const manyDemo: Demo<ManyState> = {
  params: [],
  init(env) {
    const small: number[] = [];
    const big: number[] = [];
    const days: Array<ReturnType<typeof drawDay>> = [];
    for (let d = 0; d < T3.days; d++) {
      const vs = drawDay(env, STREAM_TASK_PREDICT, d, T3.small);
      const vb = drawDay(env, STREAM_TASK_PREDICT + 1, d, T3.big);
      small.push(humps(makeBins(vs, ORIGIN, T3.width).counts).length);
      big.push(humps(makeBins(vb, ORIGIN, T3.width).counts).length);
      days.push(vb);
    }
    const k = big.indexOf(typicalCount(big));
    return { small, big, values: days[k], day: k + 1 };
  },
  view(s) {
    const b = makeBins(s.values, ORIGIN, T3.width);
    const peaks = humps(b.counts);
    return histScene({
      camera: CAM_TASK,
      frame: TASK,
      values: s.values,
      domain: domainFor(ORIGIN, b.end),
      bins: b,
      layout: 'bars',
      look: { highlight: -1 },
      yAxis: { title: 'liczba sesji' },
      peaks,
      labels: [
        readLabel('lewy', TASK.x0, LABEL_Y, `dzień ${fmtInt(s.day)} z ${fmtInt(T3.days)}: ${humpText(peaks.length)}`, 'left', 'accent', ['garby']),
        readLabel('prawy', TASK.x1, LABEL_Y + 1.1, `średnio z ${fmtInt(T3.days)} dni: ${garbuFrac(meanOf(s.big))}`, 'right'),
      ],
      caption: `Dzień ${fmtInt(s.day)} — ten z najczęstszą liczbą garbów: ${sesji(T3.big)}, koszyki po ${ms(T3.width)} — te same co przy ${fmtInt(T3.small)} sesjach.`,
    });
  },
  formulas(s): LiveFormula[] {
    const f = (label: string, xs: number[]): LiveFormula => {
      const sum = xs.reduce((a, x) => a + x, 0);
      return {
        result: { label, value: sum / xs.length, text: fmtNum(sum / xs.length, 1) },
        expr: [{ label: 'suma garbów ze wszystkich dni', value: sum, text: fmtInt(sum) }, '/', { label: 'liczba dni', value: xs.length, text: fmtInt(xs.length) }],
      };
    };
    return [f(`średnia liczba garbów przy ${fmtInt(T3.small)} sesjach`, s.small), f(`średnia liczba garbów przy ${fmtInt(T3.big)} sesjach`, s.big)];
  },
};

const predict: PredictTask = {
  kind: 'predykcja',
  id: '0.4-z3-wiecej-sesji',
  title: 'Więcej sesji, te same wąskie koszyki',
  prompt: `Przy szerokości ${ms(T3.width)} histogram ${sesji(T3.small)} jest poszarpany. **Co się stanie przy tej samej szerokości, gdy weźmiesz ${sesji(T3.big)}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: 'Zostanie tak samo poszarpany.' },
      { id: 'b', text: 'Uspokoi się: zostaną dwa garby, czasem z drobnym ząbkiem.' },
      { id: 'c', text: 'Pojawią się nowe garby.' },
    ],
  },
  demo: manyDemo,
  hints: [
    'Od czego zależało poszarpanie: od samej szerokości czy od tego, ile sesji wpada do koszyka?',
    `Przy ${sesjach(T3.big)} do każdego koszyka wpada średnio ${fmtInt(T3.big / T3.small)} razy więcej sesji niż przy ${fmtInt(T3.small)}.`,
    `Słupek z kilkoma sesjami skacze o dużą część swojej wysokości, gdy jedna sesja przyjdzie albo odejdzie. Słupek z kilkudziesięcioma — o małą. Przy ${fmtInt(T3.big / T3.small)} razy większych słupkach przypadkowe ząbki maleją względem wysokości, a zostaje kształt świata.`,
  ],
  explanation: `Szum to cecha liczby sesji w koszyku, a nie samej szerokości. Im więcej danych, tym węższe koszyki można sobie pozwolić — dlatego reguły automatyczne (w ściądze) dobierają szerokość do liczby sesji.`,
  reveal(answer, state) {
    const s = state as ManyState;
    const two = s.big.filter((k) => k === 2).length;
    const truthText = `przy ${sesjach(T3.big)} średnio ${garbuFrac(meanOf(s.big))} (dokładnie dwa w ${fmtInt(two)} z ${fmtInt(s.big.length)} dni), przy ${fmtInt(T3.small)} — średnio ${garbuFrac(meanOf(s.small))}`;
    if (answer === 'b') {
      return { truthText, verdict: 'trafione', comment: 'Tak: z większą liczbą sesji w koszyku przypadkowe ząbki maleją i zostaje kształt świata — dwa garby. Nie w każdym dniu reguła trafia dokładnie w dwa, ale średnia spada blisko dwóch.' };
    }
    if (answer === 'a') {
      return { truthText, verdict: 'daleko', comment: '„Szerokość koszyka to cecha wykresu, nie danych” — kusi, ale poszarpanie robi mała liczba sesji w koszyku. Ta sama szerokość przy dziesięć razy większej liczbie sesji daje dziesięć razy wyższe słupki, a przypadkowe skoki rosną dużo wolniej.' };
    }
    return { truthText, verdict: 'daleko', comment: 'Nowe garby to skutek przypadku, a przypadek przy większej liczbie sesji waży mniej, nie więcej. Garbów ubywa, a nie przybywa.' };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const T4 = { range: 10, wideBins: 3, narrow: 0.05, comb: 14 };

const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '0.4-z4-raport',
  title: 'Raport o czasach ładowania',
  context: `Kolega przygotował raport o czasie ładowania strefy po wejściu do Stacji, porównując build ${BUILDS.old.name} (${sesji(BUILDS.old.n)}) z buildem ${BUILDS.fresh.name} (${sesji(BUILDS.fresh.n)}). Wskaż zdania z błędem w rozumowaniu.`,
  prompt: 'Które fragmenty raportu są błędne? Zaznacz wszystkie.',
  segments: [
    { id: 's1', text: `Histogram 0–${fmtInt(T4.range)} s w ${fmtInt(T4.wideBins)} koszykach ma jeden garb, więc wszyscy gracze ładują się podobnie.`, isError: true, why: `Gdy są tylko ${koszykow(T4.wideBins)} po ${fmtNum(T4.range / T4.wideBins, 1)} s, dołek między grupami łatwo ginie w środku koszyka. Jeden garb przy zbyt szerokich koszykach nic nie mówi — trzeba obejrzeć kilka węższych.` },
    { id: 's2', text: `Przy koszykach ${fmtNum(T4.narrow)} s widać ${fmtInt(T4.comb)} garbów — to ${fmtInt(T4.comb)} typów sprzętu.`, isError: true, why: 'To szum: w tak wąskich koszykach jest po kilka sesji, a ząbki wypadają w innych miejscach przy innych danych. Garby trzeba sprawdzić na innym dniu i przy innej szerokości.' },
    { id: 's3', text: `Build ${BUILDS.fresh.name} ma niższe słupki niż build ${BUILDS.old.name}, więc ładuje się szybciej.`, isError: true, why: `Build ${BUILDS.fresh.name} ma ${krotnie(BUILDS.old.n / BUILDS.fresh.n)} mniej sesji, więc każdy jego słupek jest niższy niezależnie od czasu ładowania. Porównuje się odsetki, nie liczby.` },
    { id: 's4', text: 'Oba buildy narysowano na tych samych koszykach i tym samym zakresie.', isError: false, why: 'To dobra praktyka: przy różnych koszykach albo zakresach słupki dwóch grup nie dają się porównać.' },
  ],
  correctReasoning: 'Kształt sprawdzamy przy kilku szerokościach i kilku początkach koszyków oraz na innym dniu; grupy różnej wielkości porównujemy w odsetkach (sesje w koszyku / wszystkie sesje grupy), zawsze na wspólnych koszykach i wspólnym zakresie.',
  hints: [
    'Każde zdanie wyciąga wniosek z wyglądu histogramu. Zapytaj przy każdym: czy ten wygląd mógł zrobić sam wykres?',
    'Dwa zdania dotyczą szerokości koszyka (za szeroko i za wąsko), jedno — porównania grup różnej wielkości.',
    `s1: ${koszykow(T4.wideBins)} to za mało — zatarcie. s2: ${garbow(T4.comb)} przy ${fmtNum(T4.narrow)} s — szum. s3: wysokość w liczbach rośnie z liczbą sesji, a build ${BUILDS.fresh.name} ma ich mniej. s4: wspólne koszyki to warunek porównania — to zdanie jest dobre.`,
  ],
  explanation: 'Trzy pierwsze zdania biorą cechę wykresu za cechę danych: szerokość koszyka (zatarcie, szum) i liczbę sesji w grupie. Czwarte opisuje to, co trzeba zrobić, żeby porównanie w ogóle miało sens.',
  samples: { correct: ['s1', 's2', 's3'], wrong: ['s4'] },
};

// ───────────────────────────── 5. kolejność ─────────────────────────────

const order: OrderTask = {
  kind: 'kolejnosc',
  id: '0.4-z5-kolejnosc',
  title: 'Budowa histogramu krok po kroku',
  prompt: 'Ułóż kroki budowy histogramu w kolejności, w jakiej je wykonujesz.',
  items: [
    { id: 'zakres', text: 'Ustal zakres: najmniejsza i największa wartość, początek pierwszego koszyka.', why: 'Bez zakresu nie wiadomo, gdzie stoją koszyki — i czy jakaś wartość nie wypadnie poza nie.' },
    { id: 'szerokosc', text: 'Wybierz szerokość koszyka.', why: 'Szerokość razem z początkiem wyznacza wszystkie krawędzie.' },
    { id: 'numer', text: 'Dla każdej wartości policz numer koszyka.', why: 'Numer = część całkowita z (wartość − początek) / szerokość, plus 1 — wymaga początku i szerokości.' },
    { id: 'zlicz', text: 'Zlicz wartości w każdym koszyku.', why: 'Zliczać można dopiero, gdy każda wartość ma swój koszyk.' },
    { id: 'rysuj', text: 'Narysuj słupki o wysokości = liczba (albo odsetek).', why: 'Wysokości to zliczenia z poprzedniego kroku.' },
    { id: 'sprawdz', text: 'Sprawdź, czy kształt przeżywa inną szerokość i inny początek.', why: 'Dopiero gotowy histogram można porównać z innymi ustawieniami; garb, który znika, nie jest pewny.' },
  ],
  hints: [
    'Zacznij od tego, czego potrzebuje rachunek numeru koszyka.',
    'Numer koszyka potrzebuje początku i szerokości; zliczanie potrzebuje numerów; rysowanie — zliczeń.',
    'Zakres → szerokość → numer koszyka dla każdej wartości → zliczenie → słupki → sprawdzenie innych ustawień.',
  ],
  explanation: 'To ten sam algorytm, który wykonaliśmy w krokach lekcji. Ostatni krok — sprawdzenie, czy kształt przeżywa zmianę ustawień — odróżnia histogram, któremu można ufać, od przypadkowego obrazka.',
  samples: { correct: ['zakres', 'szerokosc', 'numer', 'zlicz', 'rysuj', 'sprawdz'], wrong: ['szerokosc', 'zakres', 'zlicz', 'numer', 'rysuj', 'sprawdz'] },
};

export const tasks: Task[] = [manipulation, numeric, predict, findError, order];
