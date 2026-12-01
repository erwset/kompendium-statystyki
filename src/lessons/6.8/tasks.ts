/**
 * Lekcja 6.8 — pięć zadań ze specyfikacji: 1 kolejność (kroki bootstrapu), 2 studium (mediana jednego losowania,
 * ile odciąć, co raportować), 3 predykcja na scenie (ile razy węższy przy 160 sesjach), 4 wybór (co znaczy
 * odchylenie wyników), 5 znajdź błąd (bootstrap w Pythonie). Liczby w treściach: stałe z model.ts.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LabelItem, LineSeries, LiveFormula, Readout, Task } from '../../engine/types';
import { median } from '../../stats/describe';
import { normalQuantile } from '../../stats/dist';
import { linearScale } from '../../engine/scales';
import {
  B,
  BIG_N,
  LEVEL,
  N,
  PCT,
  STREAM_BOOT,
  STREAM_SAMPLE,
  TRUTH,
  Z2,
  Z3_HIT,
  Z4_SD,
  Z5_SMALL,
  bootResults,
  cutRanks,
  drawSample,
  measureOf,
  memo,
  percentileInterval,
  shown,
  stepNo,
} from './model';
import { FLAT, HX0, HX1, bracket, flatAxis, flatHist, losowan, minutes, przySesjach, sesji, type Domain } from './scene';

const krok = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));
const TAIL = (100 - LEVEL) / 200;

// ───────────────────────────── zadanie 2: stałe ─────────────────────────────

const Z2_VALUES = Z2.picks.map((p) => Z2.data[p - 1]);
const Z2_SORTED = [...Z2_VALUES].sort((a, b) => a - b);
const Z2_MID = (Z2.data.length + 1) / 2;
const Z2_ANSWER = median(Z2_VALUES);
const Z2_DATA_MEDIAN = median([...Z2.data]);
/** Środkowa wartość bez sortowania (pomyłka). */
const Z2_UNSORTED = Z2_VALUES[Z2_MID - 1];
/** Mediana numerów zamiast długości (pomyłka). */
const Z2_NUMBERS = median([...Z2.picks]);
const Z2_CUT = TAIL * Z2.draws;
const Z2_RANKS = cutRanks(Z2.draws, LEVEL);
const Z2_BOTH = (2 * TAIL) * Z2.draws;
const Z2_TWICE = Z2.data.map((_, i) => i + 1).filter((k) => Z2.picks.filter((p) => p === k).length > 1);
const Z2_NEVER = Z2.data.map((_, i) => i + 1).filter((k) => !Z2.picks.some((p) => p === k));
const nrList = (ks: number[]): string => fmtList(ks.map((k) => fmtInt(k)));
const Z2_REPEAT_TEXT = `${Z2_TWICE.length === 1 ? 'Sesja' : 'Sesje'} nr ${nrList(Z2_TWICE)} ${Z2_TWICE.length === 1 ? 'trafiła' : 'trafiły'} więcej niż raz, a ${Z2_NEVER.length === 1 ? 'sesja' : 'sesje'} nr ${nrList(Z2_NEVER)} — ani razu.`;
const Z95 = fmtFixed(normalQuantile(1 - TAIL), 2);

// ───────────────────────────── zadanie 3: predykcja na scenie ─────────────────────────────

const DOMAIN: Domain = [4, 22];
const BIN = 0.25;
const x = linearScale(DOMAIN, [HX0, HX1]);

export interface WidthState {
  small: Float64Array;
  big: Float64Array;
  medSmall: number;
  medBig: number;
}

const ivOf = (r: Float64Array): { lo: number; hi: number } => percentileInterval(r, LEVEL);
export const widthRatio = (s: WidthState): number => {
  const a = ivOf(s.small);
  const b = ivOf(s.big);
  return (a.hi - a.lo) / (b.hi - b.lo);
};

const widthCache = new Map<string, WidthState>();

const widthDemo: Demo<WidthState> = {
  params: [],
  init(env) {
    return memo(widthCache, String(env.seed), () => {
      const big = drawSample(BIG_N, env.rng(STREAM_SAMPLE));
      const small = big.slice(0, N);
      return {
        small: bootResults(small, 'median', B, env.rng(STREAM_BOOT)),
        big: bootResults(big, 'median', B, env.rng(STREAM_BOOT)),
        medSmall: measureOf(small, 'median'),
        medBig: measureOf(big, 'median'),
      };
    });
  },
  view(s) {
    const rows: Array<{ id: string; res: Float64Array; n: number; y0: number }> = [
      { id: 'a', res: s.small, n: N, y0: 0.6 },
      { id: 'b', res: s.big, n: BIG_N, y0: -4.6 },
    ];
    const lines: LineSeries[] = [];
    const labels: LabelItem[] = [];
    for (const r of rows) {
      const iv = ivOf(r.res);
      const top = r.y0 + 3;
      lines.push(...bracket(`p${r.id}`, x(iv.lo), x(iv.hi), top + 0.45, 'orange', 'granice'));
      labels.push(
        { key: `t${r.id}`, pos: [HX0, top + 0.45, 0], text: `próba ${sesji(r.n)}`, style: 'title', anchor: 'left' },
        { key: `w${r.id}`, pos: [x(iv.hi) + 0.3, top + 0.45, 0.3], text: `szerokość: ${minutes(iv.hi - iv.lo)}`, style: 'value', color: 'orange', anchor: 'left', tags: ['granice'] },
      );
    }
    return {
      camera: FLAT,
      actors: [
        ...rows.map((r) => ({ kind: 'blocks' as const, id: `hist-${r.id}`, shape: 'box' as const, items: flatHist({ id: r.id, values: r.res, domain: DOMAIN, bin: BIN, y0: r.y0, height: 2.8, color: () => 'orange' as const, tag: 'wyniki', unit: 'min' }) })),
        flatAxis('os', DOMAIN, -4.6, 'mediana losowania (min)'),
        { kind: 'lines', id: 'kreski', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Mediany z ${losowan(B)}: u góry z próby ${sesji(N)}, u dołu z próby ${sesji(BIG_N)} (pierwsze ${fmtInt(N)} to te same sesje). Klamry: przedziały ${fmtInt(LEVEL)}%.`,
    };
  },
  formulas(s): LiveFormula[] {
    const a = ivOf(s.small);
    const b = ivOf(s.big);
    const wa = shown(a.hi - a.lo, 2);
    const wb = shown(b.hi - b.lo, 2);
    return [
      {
        result: { label: 'ile razy węższy przedział', value: wa / wb, text: fmtFixed(wa / wb, 2) },
        expr: [{ label: `szerokość przy ${przySesjach(N)} (min)`, value: wa, text: fmtFixed(wa, 2), tag: 'granice' }, '/', { label: `szerokość przy ${przySesjach(BIG_N)} (min)`, value: wb, text: fmtFixed(wb, 2), tag: 'granice' }],
      },
      {
        result: { label: 'rachunek z pierwiastków', value: Math.sqrt(BIG_N / N), text: fmtNum(Math.sqrt(BIG_N / N), 2) },
        expr: ['pierwiastek z (', { label: 'ile razy więcej sesji', value: BIG_N / N, text: fmtInt(BIG_N / N) }, ')'],
      },
    ];
  },
  readouts(s): Readout[] {
    const r = widthRatio(s);
    return [{ label: 'iloraz szerokości', text: fmtFixed(r, 2), value: r, strong: true }];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'kolejnosc',
    id: '6.8-z1',
    title: 'Kroki bootstrapu',
    prompt: 'Masz jedną próbę sesji i chcesz zaraportować medianę z przedziałem. **Ułóż kroki bootstrapu w kolejności.**',
    items: [
      { id: 'szacunek', text: 'Policz medianę na całej próbie — to oszacowanie do raportu.', why: `To liczba, o którą pyta raport (krok ${krok('proba')}). Bootstrap jej nie zastępuje, tylko mówi, jak bardzo jest pewna.` },
      { id: 'losuj', text: 'Wylosuj ze zwracaniem tyle sesji, ile jest w próbie.', why: `Próba gra rolę populacji (krok ${krok('pomysl')}); losowanie ze zwracaniem daje próbę trochę inną niż oryginał (krok ${krok('jedno')}).` },
      { id: 'policz', text: 'Policz medianę wylosowanych sesji.', why: 'Ta sama miara co na danych — inaczej rozkład opisywałby coś innego.' },
      { id: 'zapisz', text: 'Zapisz wynik.', why: `Jeden wynik to jeden klocek na histogramie (krok ${krok('odloz')}).` },
      { id: 'powtorz', text: `Powtórz losowanie, liczenie i zapis wiele razy (np. ${fmtInt(B)}).`, why: `Tysiące wyników tworzą rozkład bootstrapowy; jego szerokość szacuje błąd standardowy (krok ${krok('tysiace')}).` },
      { id: 'odetnij', text: `Posortuj wyniki i odetnij po ${fmtPct(TAIL, 1)} z każdej strony.`, why: `Zostaje środkowe ${fmtInt(LEVEL)}% wyników: granice przedziału percentylowego (krok ${krok('przedzial')}).` },
      { id: 'raport', text: 'Zaraportuj medianę z pierwszego kroku i przedział z poprzedniego.', why: 'Oszacowaniem jest mediana próby, a przedział mówi, jak daleko mogłaby leżeć przy innej próbie.' },
    ],
    hints: [
      'Co trafi do raportu jako sama liczba — i czy do jej policzenia potrzeba jakiegokolwiek losowania?',
      'Losowanie, liczenie i zapis tworzą pętlę, którą się powtarza; sortowanie i odcinanie mają sens dopiero, gdy wszystkie wyniki są gotowe.',
      `Pełna kolejność: (1) mediana całej próby; (2) losuj ze zwracaniem tyle sesji, ile jest w próbie; (3) policz medianę; (4) zapisz; (5) powtórz kroki 2–4 wiele razy, np. ${fmtInt(B)}; (6) posortuj i odetnij po ${fmtPct(TAIL, 1)}; (7) raport: mediana z (1), przedział z (6).`,
    ],
    explanation: 'Oszacowanie liczymy raz, na całych danych; bootstrap dokłada tylko przedział. Częsta pomyłka: raportować średnią z wyników bootstrapu zamiast mediany próby — wyniki losowań opisują rozrzut, a nie lepszą wartość.',
    samples: { correct: ['szacunek', 'losuj', 'policz', 'zapisz', 'powtorz', 'odetnij', 'raport'], wrong: ['losuj', 'policz', 'zapisz', 'powtorz', 'szacunek', 'odetnij', 'raport'] },
  },
  {
    kind: 'studium',
    id: '6.8-z2',
    title: 'Przedział dla mediany na małej próbie',
    prompt: `Policz bootstrap ręcznie na małej próbie: jedno losowanie, liczba odciętych wyników i raport.`,
    intro: `Taras, mała próba ${sesji(Z2.data.length)} (długości w minutach, już posortowane): ${fmtList(Z2.data.map((v) => fmtInt(v)))}. Sesje mają numery od 1 do ${fmtInt(Z2.data.length)} w tej kolejności.`,
    hints: [
      'Każdy etap to jeden krok bootstrapu: losowanie, odcięcie ogonów, raport.',
      'Mediana losowania liczona jest z długości, nie z numerów; odcinamy tę samą część z każdej strony.',
      `Losowanie daje medianę ${fmtInt(Z2_ANSWER)} min, odcinamy po ${fmtInt(Z2_CUT)} wyników, raport: mediana próby ${fmtInt(Z2_DATA_MEDIAN)} min i przedział ${fmtInt(Z2.lo)}–${fmtInt(Z2.hi)} min.`,
    ],
    explanation: 'Cały bootstrap to te trzy ruchy powtórzone na komputerze tysiące razy.',
    stages: [
      {
        kind: 'liczbowe',
        id: '6.8-z2a',
        title: 'Mediana jednego losowania',
        prompt: `Generator wskazał numery ${fmtList(Z2.picks.map((p) => fmtInt(p)))}. **Jaka jest mediana tego losowania?** Podaj w minutach.`,
        answer: Z2_ANSWER,
        tolerance: 0,
        answerText: `${fmtInt(Z2_ANSWER)} min`,
        unit: 'min',
        mistakes: [
          { value: Z2_DATA_MEDIAN, message: 'To mediana oryginalnej próby, a pytanie dotyczy losowania: w nim jedne sesje się powtarzają, a innych brak.' },
          { value: Z2_UNSORTED, message: 'To środkowa wartość w kolejności losowania. Przed wybraniem środka trzeba posortować długości.' },
          { value: Z2_NUMBERS, message: 'To mediana numerów sesji. Numery trzeba najpierw zamienić na długości.' },
        ],
        solution: [
          `numery → długości: ${fmtList(Z2_VALUES.map((v) => fmtInt(v)))}`,
          `po posortowaniu: ${fmtList(Z2_SORTED.map((v) => fmtInt(v)))}`,
          `mediana = ${fmtInt(Z2_MID)}. wartość z ${fmtInt(Z2.data.length)} = ${fmtInt(Z2_ANSWER)} min`,
        ],
        hints: [
          'Zamień każdy numer na długość sesji z listy. Ten sam numer dwa razy to ta sama długość dwa razy.',
          `Długości w kolejności losowania: ${fmtList(Z2_VALUES.map((v) => fmtInt(v)))}. Co trzeba zrobić, zanim wskażesz środek?`,
          `Po posortowaniu: ${fmtList(Z2_SORTED.map((v) => fmtInt(v)))}. Przy ${przySesjach(Z2.data.length)} mediana to ${fmtInt(Z2_MID)}. wartość: ${fmtInt(Z2_ANSWER)} min.`,
        ],
        explanation: `${Z2_REPEAT_TEXT} Dlatego mediana losowania (${fmtInt(Z2_ANSWER)} min) różni się od mediany próby (${fmtInt(Z2_DATA_MEDIAN)} min) — i o to w bootstrapie chodzi.`,
        samples: { correct: fmtInt(Z2_ANSWER), wrong: fmtInt(Z2_DATA_MEDIAN) },
      },
      {
        kind: 'liczbowe',
        id: '6.8-z2b',
        title: 'Ile odciąć',
        prompt: `Po ${losowan(Z2.draws)} masz ${fmtInt(Z2.draws)} median. **Ile wyników trzeba odciąć z każdej strony, żeby dostać ${fmtInt(LEVEL)}% przedział?**`,
        answer: Z2_CUT,
        tolerance: 0,
        answerText: `${fmtInt(Z2_CUT)} wyników z każdej strony`,
        mistakes: [{ value: Z2_BOTH, message: `To ${fmtPct(2 * TAIL)} wyników — tyle trzeba odciąć łącznie, z obu stron razem.` }],
        solution: [
          `poza przedziałem zostaje ${fmtInt(100 - LEVEL)}% wyników, po równo z każdej strony: ${fmtPct(TAIL, 1)}`,
          `odcięte z jednej strony = ${fmtFixed(TAIL, 3)} × ${fmtInt(Z2.draws)} = ${fmtInt(Z2_CUT)}`,
        ],
        hints: [
          `Ile procent wyników zostaje poza ${fmtInt(LEVEL)}% przedziałem? Jak dzieli się to między dwie strony?`,
          `Z każdej strony odcinamy ${fmtPct(TAIL, 1)}. Teraz pomnóż przez liczbę wyników.`,
          `${fmtFixed(TAIL, 3)} × ${fmtInt(Z2.draws)} = ${fmtInt(Z2_CUT)}. Granice to wynik nr ${fmtInt(Z2_RANKS.lo)} i nr ${fmtInt(Z2_RANKS.hi)} w szeregu.`,
        ],
        explanation: `Po ${fmtInt(Z2_CUT)} z każdej strony: dolna granica to wynik nr ${fmtInt(Z2_RANKS.lo)}, górna — wynik nr ${fmtInt(Z2_RANKS.hi)} (${fmtFixed(1 - TAIL, 3)} × ${fmtInt(Z2.draws)}).`,
        samples: { correct: fmtInt(Z2_CUT), wrong: fmtInt(Z2_BOTH) },
      },
      {
        kind: 'wybor',
        id: '6.8-z2c',
        title: 'Co raportujesz',
        prompt: `Z ${fmtInt(Z2.draws)} median wynik nr ${fmtInt(Z2_RANKS.lo)} = ${fmtInt(Z2.lo)} min, wynik nr ${fmtInt(Z2_RANKS.hi)} = ${fmtInt(Z2.hi)} min. **Co wpisujesz do raportu?**`,
        options: [
          { id: 'dobrze', text: `mediana ${fmtInt(Z2_DATA_MEDIAN)} min, ${fmtInt(LEVEL)}% przedział ${fmtInt(Z2.lo)}–${fmtInt(Z2.hi)} min`, correct: true, why: 'Oszacowaniem jest mediana całej próby; przedział to granice z posortowanych wyników bootstrapu.' },
          {
            id: 'srednia',
            text: `mediana = średnia z ${fmtInt(Z2.draws)} median z losowań, ${fmtInt(LEVEL)}% przedział ${fmtInt(Z2.lo)}–${fmtInt(Z2.hi)} min`,
            correct: false,
            why: `Kusi, bo ${fmtInt(Z2.draws)} wyników wygląda na „więcej danych” niż ${sesji(Z2.data.length)}. Ale losowania składają się z tych samych sesji — nie niosą nowej wiedzy o Tarasie, opisują tylko rozrzut. Do raportu idzie miara policzona na danych.`,
          },
          {
            id: 'rozstep',
            text: `mediana ${fmtInt(Z2_DATA_MEDIAN)} min, przedział ${fmtInt(Z2.data[0])}–${fmtInt(Z2.data[Z2.data.length - 1])} min`,
            correct: false,
            why: 'Kusi, bo to „cały zakres”, w którym cokolwiek się działo. Ale to rozstęp danych — gdzie leżą pojedyncze sesje — a nie niepewność mediany. Przy większej próbie rozstęp by rósł, a niepewność mediany maleje.',
          },
        ],
        hints: [
          'Która liczba to oszacowanie, a która mówi o jego niepewności?',
          'Oszacowanie liczymy na całych danych. Przedział bierzemy z wyników bootstrapu, nie z danych.',
          `Mediana próby ${fmtList(Z2.data.map((v) => fmtInt(v)))} to ${fmtInt(Z2_DATA_MEDIAN)} min; przedział: wynik nr ${fmtInt(Z2_RANKS.lo)} i nr ${fmtInt(Z2_RANKS.hi)}, czyli ${fmtInt(Z2.lo)}–${fmtInt(Z2.hi)} min.`,
        ],
        explanation: `Raport: mediana ${fmtInt(Z2_DATA_MEDIAN)} min (z danych), ${fmtInt(LEVEL)}% przedział ${fmtInt(Z2.lo)}–${fmtInt(Z2.hi)} min (z bootstrapu).`,
        samples: { correct: ['dobrze'], wrong: ['srednia'] },
      },
    ],
  },
  {
    kind: 'predykcja',
    id: '6.8-z3',
    title: `${fmtInt(BIG_N)} sesji zamiast ${fmtInt(N)}`,
    prompt: `Bootstrap mediany z próby ${sesji(N)} dał przedział o pewnej szerokości. Próba urosła do ${sesji(BIG_N)} (te same ${fmtInt(N)} plus nowe).\n\n**Ile razy węższy będzie przedział bootstrapowy dla mediany?**`,
    input: { type: 'number', min: 0.5, max: 10, step: 0.1, format: (v) => krotnie(v) },
    demo: widthDemo,
    hints: [
      'Przypomnij sobie lekcję 6.1: jak szerokość rozkładu z prób zależała od liczebności próby?',
      `Sesji jest ${krotnie(BIG_N / N)} więcej. Szerokość nie maleje tak szybko, jak przybywa danych.`,
      `Szerokość maleje jak 1 / pierwiastek z liczebności: pierwiastek z (${fmtInt(BIG_N)} / ${fmtInt(N)}) = pierwiastek z ${fmtInt(BIG_N / N)} = ${fmtNum(Math.sqrt(BIG_N / N))}.`,
    ],
    explanation: `${krotnie(BIG_N / N)} więcej sesji daje przedział ok. ${krotnie(Math.sqrt(BIG_N / N))} węższy — tak samo jak w lekcji 6.1, także dla mediany. Liczba losowań B nie ma tu nic do rzeczy.`,
    reveal(answer, state) {
      const s = state as WidthState;
      const r = widthRatio(s);
      const v = Number(answer);
      const lin = BIG_N / N;
      const verdict = v >= Z3_HIT[0] && v <= Z3_HIT[1] ? 'trafione' : Math.abs(v - lin) <= 0.5 || v < 1.1 ? 'daleko' : 'blisko';
      const note =
        Math.abs(v - lin) <= 0.5
          ? ` ${krotnie(lin)} to myślenie „liniowe”: szerokość maleje jak 1 / pierwiastek z liczebności — także dla mediany.`
          : v < 1.1
            ? ' Przedział się zwęża, bo z większej próby mediana skacze mniej; liczba losowań się nie zmieniła.'
            : '';
      const odd = verdict === 'trafione' && Math.abs(r - Math.sqrt(lin)) > 0.6 ? ` Typ zgodny z rachunkiem. W tym losowaniu iloraz odbiega od pierwiastka, bo szerokość z jednej próby ${sesji(N)} sama jest chwiejna: mediana z losowań przeskakuje między kilkoma środkowymi sesjami.` : '';
      return {
        truthText: `w tym losowaniu ${krotnie(r, 2)} (rachunek: ok. ${krotnie(Math.sqrt(lin))})`,
        verdict,
        comment: `Szerokość przy ${przySesjach(N)}: ${minutes(ivOf(s.small).hi - ivOf(s.small).lo)}, przy ${przySesjach(BIG_N)}: ${minutes(ivOf(s.big).hi - ivOf(s.big).lo)}. Pierwiastek z ${fmtInt(lin)} to ${fmtNum(Math.sqrt(lin))}.${note}${odd}`,
      };
    },
    samples: { correct: 2, wrong: 4 },
  },
  {
    kind: 'wybor',
    id: '6.8-z4',
    title: 'Co znaczy odchylenie wyników',
    prompt: `Bootstrap mediany z ${sesji(N)} Tarasu dał odchylenie wyników **${minutes(Z4_SD, 1)}**. **Co to jest?**`,
    options: [
      {
        id: 'blad',
        text: `szacunek błędu standardowego mediany — typowa odległość mediany z ${sesji(N)} od prawdy`,
        correct: true,
        why: 'Odchylenie rozkładu bootstrapowego udaje odchylenie rozkładu z prób, a to jest błąd standardowy.',
      },
      {
        id: 'sesje',
        text: 'rozrzut długości sesji na Tarasie',
        correct: false,
        why: `Kusi, bo liczone jest z sesji. Ale to rozrzut median z losowań, a nie pojedynczych sesji: sesje rozrzucają się dużo szerzej, prawdziwe odchylenie długości to ok. ${minutes(TRUTH.sd, 0)}.`,
      },
      {
        id: 'b',
        text: 'błąd samego bootstrapu, który zniknie przy większej liczbie losowań',
        correct: false,
        why: 'Kusi, bo wynik pochodzi z losowania. Ale więcej losowań tylko wygładza histogram i uspokaja tę liczbę — sama szerokość zostaje, bo ustala ją liczba sesji w próbie.',
      },
    ],
    hints: [
      'Z czego jest histogram, którego odchylenie policzono — z sesji czy z wyników losowań?',
      'Rozkład bootstrapowy gra rolę rozkładu z prób z lekcji 6.1. Jak nazywa się szerokość rozkładu z prób (lekcja 6.2)?',
      `Histogram to mediany z losowań; jego odchylenie szacuje odchylenie rozkładu z prób mediany, czyli błąd standardowy: mediana z ${sesji(N)} chybia typowo o ok. ${minutes(Z4_SD, 1)}.`,
    ],
    explanation: `${minutes(Z4_SD, 1)} to szacunek błędu standardowego mediany. Rozrzut sesji jest kilka razy większy, a liczba losowań go nie zmniejsza.`,
    samples: { correct: ['blad'], wrong: ['sesje'] },
  },
  {
    kind: 'znajdz-blad',
    id: '6.8-z5',
    title: 'Bootstrap w Pythonie',
    prompt: '**Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Analityk przygotował bootstrap ${fmtInt(PCT)}. percentyla długości sesji z ${sesji(N)} jednego dnia w Pythonie.`,
    segments: [
      { id: 's1', text: `Losuję \`rng.choice(x, size=len(x), replace=True)\` ${fmtInt(B)} razy.`, isError: false, why: 'Tak: ze zwracaniem i tyle sesji, ile w danych.' },
      { id: 's2', text: `W każdym losowaniu liczę ${fmtInt(PCT)}. percentyl i zapisuję wynik.`, isError: false, why: 'Tak: ta sama miara co na danych, wynik do rozkładu bootstrapowego.' },
      {
        id: 's3',
        text: `Żeby było szybciej, losuję po ${fmtInt(Z5_SMALL)} sesji zamiast ${fmtInt(N)}.`,
        isError: true,
        why: `Próba bootstrapowa musi mieć tyle sesji co dane. Losowanie po ${fmtInt(Z5_SMALL)} udaje próbę ${sesji(Z5_SMALL)} i daje za szeroki przedział — mniej więcej ${krotnie(Math.sqrt(N / Z5_SMALL))} za szeroki.`,
      },
      {
        id: 's4',
        text: `Przedział podaję jako średnia wyników ± ${Z95} × ich odchylenie.`,
        isError: true,
        why: `Przedział percentylowy to wynik nr ${fmtFixed(TAIL, 3)} × B i nr ${fmtFixed(1 - TAIL, 3)} × B w szeregu wyników. Wersja „± ${Z95}” zakłada dzwon, a rozkład ${fmtInt(PCT)}. percentyla z ${sesji(N)} jest krzywy; do tego środkiem byłaby średnia wyników zamiast percentyla z danych.`,
      },
      { id: 's5', text: 'Mam sesje z jednego dnia, więc wniosek dotyczy tego dnia.', isError: false, why: 'Tak: bootstrap mówi o populacji, z której pochodzi próba — tu o tym dniu, nie o każdym.' },
    ],
    correctReasoning: `Losowania po ${sesji(N)} ze zwracaniem, w każdym ${fmtInt(PCT)}. percentyl, ${fmtInt(B)} razy; przedział to ${fmtFixed(TAIL * 100, 1)}. i ${fmtFixed((1 - TAIL) * 100, 1)}. percentyl wyników, a oszacowaniem jest percentyl z całych danych. Wniosek dotyczy dnia, z którego są sesje.`,
    hints: [
      'Przy każdym fragmencie zapytaj: czy maszyna bootstrapu dalej udaje losowanie takiej samej próby jak nasza?',
      'Jeden fragment zmienia wielkość próby bootstrapowej, drugi sposób odczytania granic.',
      `Błędne są fragmenty trzeci i czwarty. Losowanie po ${fmtInt(Z5_SMALL)} zamiast ${fmtInt(N)} poszerza przedział ok. pierwiastek z (${fmtInt(N)} / ${fmtInt(Z5_SMALL)}) = ${fmtNum(Math.sqrt(N / Z5_SMALL))} razy; „± ${Z95} × odchylenie” zakłada dzwon, a przedział percentylowy bierze granice wprost z posortowanych wyników.`,
    ],
    explanation: 'Dwie zasady bootstrapu: próba bootstrapowa ma tyle sesji co dane, a granice bierze się z percentyli wyników, bez założenia dzwonu.',
    samples: { correct: ['s3', 's4'], wrong: ['s3'] },
  },
];
