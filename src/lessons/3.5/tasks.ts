/**
 * Lekcja 3.5 — pięć zadań ze specyfikacji:
 *   1 liczbowe: 0,5 awarii na godzinę, 8-godzinna zmiana bez awarii (e^(−4) = 0,0183);
 *   2 predykcja na scenie: tempo 4 / min, ile minut na dobę z co najmniej 10 błędami (ok. 11,7);
 *   3 manipulacja „dopasuj tempo do histogramu teleportów w Holu” (zadanie stałe części 3);
 *   4 dobierz metodę: Poisson / dwumianowy / nadmierna zmienność / zero-jedynkowy (zadanie stałe);
 *   5 znajdź błąd: liczby błędów o 20:00 i o 4:00 bez podziału przez ruch.
 * Klucze liczone z tych samych stałych co lekcja (model.ts → src/stats/dist.ts).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, krotnie, plural } from '../../engine/format';
import type { Demo, Env, LabelItem, LiveFormula, SceneSpec, Task } from '../../engine/types';
import { HOURLY_RHYTHM } from '../../world';
import { DAY, DEFAULT_SEED, EVENING_HOUR, NIGHT_HOUR, STREAM_TASK_DAY, STREAM_TASK_FIT, Z1, Z1_ANSWER, Z1_MEAN, Z2, Z2_P, Z2_TRUTH, Z3, Z4, Z5, binsFor, stepNo, countAtLeast, dataStats, drawUniforms, round, windowCounts, z3Fits } from './model';
import { type Box, type Layout, histActors, histTop, minut, minutGen, minutNum, p4, rateText, term } from './scene';

const LAYOUT: Pick<Layout, 'cam' | 'left' | 'titleY' | 'legendY'> = {
  cam: { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 },
  left: -11,
  titleY: 7.85,
  legendY: 7.15,
};
const BOX: Box = { x0: -9.3, x1: 10.4, y0: -5.9, h: 10.3 };
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const hourText = (h: number): string => `${fmtInt(h)}:00`;

function scene(actors: SceneSpec['actors'], labels: LabelItem[], title: string, legend: string, caption: string): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    { key: 'tytul', pos: [LAYOUT.left, LAYOUT.titleY, 0], text: title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'legenda', pos: [LAYOUT.left, LAYOUT.legendY, 0], text: legend, style: 'muted', anchor: 'left' },
  ];
  return { camera: LAYOUT.cam, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}

const range = (v: Int32Array): [number, number] => {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < v.length; i++) {
    lo = Math.min(lo, v[i]);
    hi = Math.max(hi, v[i]);
  }
  return [lo, hi];
};

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_WRONG_WINDOW = Math.exp(-Z1.rate);
const Z1_WRONG_POWER = Z1.rate ** Z1.hours;

// ───────────────────────────── zadanie 2: doba przy tempie 4 ─────────────────────────────

export const Z2_ID = '3.5-z2';
export interface DayState {
  values: Int32Array;
}
export const z2Values = (env: Env): Int32Array => windowCounts(drawUniforms(env, DAY, STREAM_TASK_DAY), DAY, Z2.rate, 1);
const Z2_BELOW = round(1 - Z2_P, 4);
const Z2_SHOWN = round(DAY * round(Z2_P, 4), 1);

const dayDemo: Demo<DayState> = {
  params: [],
  init: (env) => ({ values: z2Values(env) }),
  view(s) {
    const [lo, hi] = range(s.values);
    const bins = binsFor(Z2.rate, lo, Math.max(hi, Z2.k));
    const poisson = { n: DAY, mean: Z2.rate };
    const h = histActors(BOX, { bins, values: s.values, shown: DAY, top: histTop(s.values, bins, DAY, [poisson]), poisson, orangeFrom: Z2.k, markers: [], xTitle: 'liczba błędów w minucie', yTitle: 'liczba minut' });
    return scene(h.actors, h.labels, `Symulacja doby: ${minut(DAY)}, tempo ${rateText(Z2.rate)} / min`, `klocki: minuty tej doby; obrys: Poisson; pomarańczowe: co najmniej ${fmtInt(Z2.k)} błędów`, `Pomarańczowe klocki: minuty, w których alarm „≥ ${fmtInt(Z2.k)}” by zadzwonił.`);
  },
  formulas(s): LiveFormula[] {
    const x = countAtLeast(s.values, Z2.k);
    return [
      { result: term(`szansa co najmniej ${fmtInt(Z2.k)} błędów w minucie`, round(Z2_P, 4), p4(Z2_P), 'ogon'), expr: ['1', '−', term(`suma słupków od 0 do ${fmtInt(Z2.k - 1)}`, Z2_BELOW, p4(Z2_BELOW))] },
      { result: term('oczekiwana liczba takich minut na dobę', Z2_SHOWN, fmtFixed(Z2_SHOWN, 1), 'ogon'), expr: [term('minuty doby', DAY, fmtInt(DAY)), '×', term(`szansa co najmniej ${fmtInt(Z2.k)}`, round(Z2_P, 4), p4(Z2_P), 'ogon')] },
      { result: term('odsetek takich minut w tej dobie', x / DAY, p4(x / DAY), 'ogon'), expr: [term('takie minuty w tej dobie', x, fmtInt(x), 'ogon'), '/', term('minuty doby', DAY, fmtInt(DAY))] },
    ];
  },
};

export function z2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= Z2.lo && g <= Z2.hi) return 'trafione';
  if (g > 0 && g >= Z2.lo / 2 && g <= Z2.hi * 1.5) return 'blisko';
  return 'daleko';
}

// ───────────────────────────── zadanie 3: dopasuj tempo ─────────────────────────────

export const Z3_ID = '3.5-z3';
export interface FitState {
  rate: number;
  values: Int32Array;
}
export const z3Values = (env: Env): Int32Array => windowCounts(drawUniforms(env, Z3.minutes, STREAM_TASK_FIT), Z3.minutes, Z3.rate, 1);
const onGrid = (r: number): number => Math.round(r * 20) / 20;

/** Status zadania 3 przy danym tempie (eksport do testów). */
export function z3Check(s: FitState): { ok: boolean; status: string } {
  const sum = dataStats(s.values).sum;
  const head = `Tempo modelu ${fmtFixed(s.rate, 2)} / min — obrys ma średnią ${fmtFixed(s.rate, 2)}`;
  if (z3Fits(s.rate, sum)) return { ok: true, status: `${head}: pasuje do klocków, średnia z danych różni się od niego najwyżej o ${fmtNum(Z3.tol)}.` };
  return Math.round(s.rate * 20) * Z3.minutes > 20 * sum
    ? { ok: false, status: `${head}: obrys stoi na prawo od klocków, w danych teleportów jest mniej. Zmniejsz tempo.` }
    : { ok: false, status: `${head}: obrys stoi na lewo od klocków, w danych teleportów jest więcej. Zwiększ tempo.` };
}

const fitDemo: Demo<FitState> = {
  params: [{ id: 'tempo', label: 'Tempo modelu (teleportów na minutę)', kind: 'slider', default: Z3.start, min: Z3.slider.min, max: Z3.slider.max, step: Z3.slider.step, format: (v) => fmtFixed(v, 2) }],
  intro: `Hol, ${minut(Z3.minutes)}: ile teleportów wypadło w każdej minucie. Obrys to rozkład Poissona z tempem z suwaka.`,
  init: (env) => ({ rate: onGrid(Math.min(Z3.slider.max, Math.max(Z3.slider.min, num(env.params.tempo, Z3.start)))), values: z3Values(env) }),
  view(s) {
    const [lo, hi] = range(s.values);
    const bins = binsFor(Z3.slider.max, lo, hi);
    const poisson = { n: Z3.minutes, mean: s.rate };
    const h = histActors(BOX, {
      bins,
      values: s.values,
      shown: Z3.minutes,
      top: histTop(s.values, bins, Z3.minutes, [poisson]),
      poisson,
      markers: [{ key: 'model', value: s.rate, text: `średnia modelu ${fmtFixed(s.rate, 2)}`, row: 0, tag: 'wzor' }],
      xTitle: 'liczba teleportów w minucie',
      yTitle: 'liczba minut',
    });
    return scene(h.actors, h.labels, `Hol: teleporty w ${fmtInt(Z3.minutes)} minutach`, `klocki: dane; obrys: Poisson, tempo ${fmtFixed(s.rate, 2)} / min`, 'Klocki: dane. Obrys i kreska: model z suwaka.');
  },
};

const Z3_DEFAULT = onGrid(dataStats(z3Values(makeEnv(DEFAULT_SEED, {}))).mean);

// ───────────────────────────── zadanie 5 ─────────────────────────────

const TRAFFIC = HOURLY_RHYTHM[EVENING_HOUR] / HOURLY_RHYTHM[NIGHT_HOUR];
const PER_EVENING = Z5.evening / TRAFFIC;
const PER_NIGHT = Z5.night / 1;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.5-z1',
    title: 'Zmiana bez awarii',
    prompt: `Serwer Areny ma średnio ${rateText(Z1.rate)} awarii na godzinę; awarie są niezależne, a tempo stałe.\n\n**Jaka jest szansa, że ${fmtInt(Z1.hours)}-godzinna zmiana minie bez żadnej awarii?** Podaj ułamek z czterema miejscami po przecinku.`,
    answer: Z1_ANSWER,
    tolerance: 0.001,
    answerText: p4(Z1_ANSWER),
    mistakes: [
      { value: Z1_WRONG_WINDOW, tolerance: 0.01, message: 'To szansa ciszy przez jedną godzinę. Zmiana trwa dłużej — średnią trzeba przeliczyć na całe okno.' },
      { value: Z1_WRONG_POWER, tolerance: 0.0005, message: 'To tempo podniesione do potęgi liczby godzin. Tempo to nie szansa: do potęgi można podnieść szansę ciszy w jednej godzinie, nie liczbę awarii.' },
    ],
    solution: [
      'średnia w oknie = tempo × długość okna',
      `średnia = ${rateText(Z1.rate)} × ${fmtInt(Z1.hours)} = ${fmtInt(Z1_MEAN)}`,
      `szansa ciszy = e do potęgi (−średnia) = e^(−${fmtInt(Z1_MEAN)}) = ${p4(Z1_ANSWER)}`,
    ],
    hints: [
      'Najpierw przelicz średnią z godziny na całe okno — zmianę.',
      'średnia w oknie = tempo × długość okna. Zmiana bez awarii to wynik 0, czyli szansa ciszy = e do potęgi (−średnia).',
      `średnia = ${rateText(Z1.rate)} × ${fmtInt(Z1.hours)} = ${fmtInt(Z1_MEAN)}. Szansa ciszy = e^(−${fmtInt(Z1_MEAN)}) = ${p4(Z1_ANSWER)}, czyli niecałe ${fmtInt(Math.ceil(Z1_ANSWER * 100))}%.`,
    ],
    explanation: `średnia w oknie = ${rateText(Z1.rate)} × ${fmtInt(Z1.hours)} = ${fmtInt(Z1_MEAN)}, szansa ciszy = e^(−${fmtInt(Z1_MEAN)}) = ${p4(Z1_ANSWER)}. Ta sama liczba wychodzi inną drogą: szansa ciszy w jednej godzinie to e^(−${rateText(Z1.rate)}) = ${fmtFixed(Z1_WRONG_WINDOW, 3)}, a godziny są niezależne, więc ${fmtFixed(Z1_WRONG_WINDOW, 3)} do potęgi ${fmtInt(Z1.hours)} ≈ ${p4(Z1_ANSWER)}. Obie drogi są dobre.`,
    samples: { correct: p4(Z1_ANSWER), wrong: fmtFixed(Z1_WRONG_WINDOW, 3) },
  },
  {
    kind: 'predykcja',
    id: Z2_ID,
    title: `Próg ${fmtInt(Z2.k)} przy tempie ${fmtInt(Z2.rate)}`,
    prompt: `Inny serwer ma tempo ${rateText(Z2.rate)} ${plural(Z2.rate, 'błąd', 'błędy', 'błędów', 'błędu')} na minutę. Alarm dzwoni, gdy w minucie przyjdzie co najmniej ${fmtInt(Z2.k)} błędów.\n\n**Ile minut na dobę będzie miało co najmniej ${fmtInt(Z2.k)} błędów, gdy serwer jest zdrowy?** Potem symulacja puści dobę.`,
    input: { type: 'number', min: 0, max: DAY, step: 1, format: (v) => minut(v) },
    demo: dayDemo,
    hints: [
      `Zacznij od jednej minuty: jaka jest szansa co najmniej ${fmtInt(Z2.k)} błędów, gdy średnia to ${rateText(Z2.rate)}? Potem pomnóż przez liczbę minut doby.`,
      `szansa co najmniej ${fmtInt(Z2.k)} = 1 − suma słupków od 0 do ${fmtInt(Z2.k - 1)}; słupek k = ${rateText(Z2.rate)} do potęgi k / (k silnia) × e^(−${rateText(Z2.rate)}). W Pythonie: \`poisson(${fmtInt(Z2.rate)}).sf(${fmtInt(Z2.k - 1)})\`.`,
      `Suma słupków od 0 do ${fmtInt(Z2.k - 1)} = ${p4(Z2_BELOW)}, więc szansa co najmniej ${fmtInt(Z2.k)} = 1 − ${p4(Z2_BELOW)} = ${p4(Z2_P)}. Minut na dobę: ${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}, czyli ok. ${minut(Math.round(Z2_TRUTH))}.`,
    ],
    explanation: `${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}: ok. ${minut(Math.round(Z2_TRUTH))} na dobę. ${fmtInt(Z2.k)} to ponad dwa razy średnia, a jednak w dobie jest tyle minut, że rzadki wynik zdarza się kilka razy dziennie.`,
    reveal(answer, state) {
      const s = state as DayState;
      const g = Math.round(Number(answer));
      const x = countAtLeast(s.values, Z2.k);
      const truthText = `ze wzoru ${minutNum(Z2_SHOWN)}; w tej dobie ${minut(x)}`;
      const data = ` W tej symulowanej dobie: ${minut(x)} z alarmem — liczba z jednej doby skacze wokół ${fmtNum(Z2_SHOWN, 1)}.`;
      const verdict = z2Verdict(g);
      let comment: string;
      if (g <= 0) comment = `„${fmtInt(Z2.k)} to ponad dwa razy średnia, więc się nie zdarza” — dla jednej minuty to rzadkie (${p4(Z2_P)}), ale doba ma ${minut(DAY)}: ${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}.`;
      else if (verdict === 'trafione') comment = `Trafione: ze wzoru ${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}.`;
      else if (g > Z2_TRUTH) comment = `Za dużo: szansa co najmniej ${fmtInt(Z2.k)} w minucie to tylko ${p4(Z2_P)}; ${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}.`;
      else comment = `Za mało: ${fmtInt(DAY)} × ${p4(Z2_P)} = ${fmtNum(Z2_SHOWN, 1)}. Rzadkie zdarzenie w jednej minucie wraca kilka razy w ciągu doby.`;
      return { truthText, verdict, comment: comment + data };
    },
    samples: { correct: Math.round(Z2_TRUTH), wrong: 0 },
  },
  {
    kind: 'manipulacja',
    id: Z3_ID,
    title: 'Dopasuj tempo do teleportów w Holu',
    prompt: `Histogram pokazuje liczbę teleportów w każdej z ${fmtInt(Z3.minutes)} minut w Holu. Tempa nie podajemy.\n\n**Ustaw tempo tak, żeby obrys Poissona pasował do danych:** tempo ma się różnić od średniej z danych najwyżej o ${fmtNum(Z3.tol)}.`,
    demo: fitDemo,
    hints: [
      'Gdzie leży środek klocków? Obrys Poissona ma środek w swojej średniej, a jego średnia to tempo.',
      'Dla Poissona tempo na minutę = średnia liczba teleportów w minucie. Wystarczy oszacować średnią z histogramu.',
      `średnia z danych = suma teleportów / ${fmtInt(Z3.minutes)} minut: dla każdego koszyka liczba minut × liczba teleportów, zsumuj i podziel przez ${fmtInt(Z3.minutes)}. Wyjdzie ok. ${fmtNum(Z3.rate, 1)} — ustaw tyle i dopracuj według statusu.`,
    ],
    explanation: `Rozkład Poissona ma jeden parametr, więc [[dopasowanie rozkładu|dopasowanie]] to jedno działanie: tempo = średnia z danych. Dane powstały z tempa ${fmtNum(Z3.rate, 1)}, ale średnia z ${minutGen(Z3.minutes)} jest trochę inna — model dopasowujemy do danych, nie do prawdy, której nie znamy. Sprawdź jeszcze wskaźnik rozproszenia: jeśli wyjdzie ok. 1, Poisson pasuje także kształtem.`,
    check: (state) => z3Check(state as FitState),
    samples: { correct: { tempo: Z3_DEFAULT }, wrong: { tempo: Z3.start } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.5-z4',
    title: 'Który rozkład',
    prompt: '**Do każdej wielkości z telemetrii dobierz rozkład.**',
    options: [
      { id: 'poisson', label: 'Poissona' },
      { id: 'dwum', label: 'dwumianowy' },
      { id: 'nadm', label: 'nadmierna zmienność (ujemny dwumianowy)' },
      { id: 'zj', label: 'zero-jedynkowy' },
    ],
    scenarios: [
      { id: 'teleporty', text: 'Teleporty na minutę w Holu; w danych wariancja jest prawie równa średniej.', correct: 'poisson', why: 'Zliczenia w oknach czasu, wskaźnik rozproszenia ok. 1 — dokładnie to, co przewiduje Poisson.' },
      { id: 'bledy', text: `Błędy na minutę na serwerze; w danych wariancja to ok. ${krotnie(Z4.ratio)} średnia.`, correct: 'nadm', why: `Wskaźnik rozproszenia ok. ${fmtInt(Z4.ratio)} — zliczenia rozrzucone dużo bardziej niż w Poissonie (np. błędy w seriach). Lepiej pasuje ujemny dwumianowy.` },
      { id: 'sesje', text: `Liczba sesji z awarią wśród ${fmtInt(Z4.small)} sesji.`, correct: 'dwum', why: `Ustalona liczba powtórzeń (${fmtInt(Z4.small)} sesji), w każdej tak albo nie — rozkład dwumianowy z lekcji 3.2.` },
      { id: 'czy', text: 'Czy w danej minucie był jakikolwiek błąd.', correct: 'zj', why: 'Jedna minuta, odpowiedź tak albo nie — rozkład zero-jedynkowy (lekcja 3.1). Szansa „tak” to 1 − e^(−średnia).' },
      { id: 'rzadki', text: `${fmtInt(Z4.sessions)} sesji dziennie, błąd w 1 sesji na ${fmtInt(Z4.per)}; liczba sesji z błędem w ciągu dnia.`, correct: 'poisson', why: `Formalnie dwumianowy, ale powtórzeń jest bardzo dużo, a szansa bardzo mała — praktycznie Poisson ze średnią ${fmtInt(Z4.sessions)} / ${fmtInt(Z4.per)} = ${fmtInt(Z4.sessions / Z4.per)}.` },
    ],
    hints: [
      'Przy każdym opisie zapytaj: czy liczymy zdarzenia w oknie czasu, czy sukcesy w ustalonej liczbie powtórzeń? I co mówią dane o wariancji?',
      'Zliczenia w oknie przy wariancji ≈ średniej → Poisson; przy wariancji dużo większej → nadmierna zmienność. Ustalona, niewielka liczba powtórzeń → dwumianowy; jedno powtórzenie → zero-jedynkowy. Tysiące powtórzeń z maleńką szansą → Poisson jako przybliżenie.',
      `Teleporty: Poisson. Błędy z wariancją ${krotnie(Z4.ratio)} średnia: nadmierna zmienność. Sesje z awarią wśród ${fmtInt(Z4.small)}: dwumianowy. Czy był błąd: zero-jedynkowy. ${fmtInt(Z4.sessions)} sesji i błąd 1 na ${fmtInt(Z4.per)}: Poisson (średnia ${fmtInt(Z4.sessions / Z4.per)}).`,
    ],
    explanation: `Zliczenia w oknie czasu sprawdzamy wskaźnikiem rozproszenia: ok. 1 — Poisson, wyraźnie więcej — nadmierna zmienność. Dwumianowy liczy sukcesy w ustalonej liczbie powtórzeń; przy bardzo wielu powtórzeniach i rzadkim sukcesie przechodzi w Poissona (krok ${fmtInt(stepNo('plasterki'))} lekcji). Pytanie „czy w ogóle” to zawsze jedno tak/nie.`,
    samples: {
      correct: { teleporty: 'poisson', bledy: 'nadm', sesje: 'dwum', czy: 'zj', rzadki: 'poisson' },
      wrong: { teleporty: 'poisson', bledy: 'poisson', sesje: 'dwum', czy: 'zj', rzadki: 'dwum' },
    },
  },
  {
    kind: 'znajdz-blad',
    id: '3.5-z5',
    title: 'Wieczór kontra noc',
    prompt: '**Wskaż fragmenty wniosku, które są błędne.**',
    context: `Rytm dobowy Stacji: o ${hourText(EVENING_HOUR)} sesji jest ok. ${fmtInt(TRAFFIC)} razy więcej niż o ${hourText(NIGHT_HOUR)}. Analityk porównuje błędy serwera w tych dwóch godzinach.`,
    segments: [
      { id: 'liczby', text: `O ${hourText(EVENING_HOUR)} było ${fmtInt(Z5.evening)} błędów, a o ${hourText(NIGHT_HOUR)} tylko ${fmtInt(Z5.night)},`, isError: false, why: 'To fakty z logu — same liczby są w porządku.' },
      {
        id: 'czesciej',
        text: `więc wieczorem serwer psuje się ${krotnie(Z5.evening / Z5.night)} częściej`,
        isError: true,
        why: `Porównano liczby błędów, a nie tempa na jednostkę ruchu. Wieczorem ruch jest ${fmtInt(TRAFFIC)} razy większy: ${fmtInt(Z5.evening)} / ${fmtInt(TRAFFIC)} = ${fmtNum(PER_EVENING, 1)} błędu na jednostkę ruchu z ${hourText(NIGHT_HOUR)}, a w nocy ${fmtInt(Z5.night)} / 1 = ${fmtInt(PER_NIGHT)}. Na sesję błędów jest więcej w nocy.`,
      },
      { id: 'przyczyna', text: 'i trzeba szukać przyczyny wieczornej.', isError: true, why: `Po podzieleniu przez ruch to noc wypada gorzej (${fmtInt(PER_NIGHT)} kontra ${fmtNum(PER_EVENING, 1)}). Jeśli czegoś szukać, to przyczyny nocnej.` },
    ],
    correctReasoning: `Liczby zdarzeń porównuje się po podzieleniu przez ekspozycję, czyli [[czas obserwacji]]: liczbę sesji albo sesjo-minut (lekcja 1.12). W jednostkach ruchu z ${hourText(NIGHT_HOUR)}: wieczorem ${fmtInt(Z5.evening)} / ${fmtInt(TRAFFIC)} = ${fmtNum(PER_EVENING, 1)}, w nocy ${fmtInt(Z5.night)} / 1 = ${fmtInt(PER_NIGHT)}. Na sesję błędów jest w nocy ${krotnie(PER_NIGHT / PER_EVENING)} więcej — to noc wymaga wyjaśnienia. Tempa zdarzeń na ekspozycję porównuje też lekcja 12.7.`,
    hints: [
      `Co jeszcze, poza liczbą błędów, różni godzinę ${hourText(EVENING_HOUR)} od ${hourText(NIGHT_HOUR)}? Spójrz na kontekst.`,
      'Porównuj tempa: błędy podzielone przez ruch (liczbę sesji) w tej godzinie, a nie gołe liczby.',
      `Wieczorem: ${fmtInt(Z5.evening)} / ${fmtInt(TRAFFIC)} = ${fmtNum(PER_EVENING, 1)}; w nocy: ${fmtInt(Z5.night)} / 1 = ${fmtInt(PER_NIGHT)} (w jednostkach ruchu z ${hourText(NIGHT_HOUR)}). Na sesję w nocy jest ${krotnie(PER_NIGHT / PER_EVENING)} więcej błędów, więc oba wnioski analityka są błędne.`,
    ],
    explanation: `Wniosek „${krotnie(Z5.evening / Z5.night)} częściej” porównuje liczby, nie tempa. Po podzieleniu przez ruch noc ma więcej błędów na sesję (${fmtInt(PER_NIGHT)} kontra ${fmtNum(PER_EVENING, 1)}), więc przyczyny trzeba szukać w nocy.`,
    samples: { correct: ['czesciej', 'przyczyna'], wrong: ['liczby'] },
  },
];

/** Do testów. */
export const _forTests = { Z3_DEFAULT, TRAFFIC };
