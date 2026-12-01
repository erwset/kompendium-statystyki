/**
 * Lekcja 1.16 — zadania:
 *   1. manipulacja: okno, które usuwa rytm tygodniowy i najmniej rozmywa skok,
 *   2. liczbowe: jeden krok wygładzania wykładniczego,
 *   3. predykcja na scenie: o ile wyskok podnosi średnią kroczącą z 7 dni,
 *   4. dobierz metodę: średnia krocząca, wykładnicze, profil dobowy, surowe dane,
 *   5. znajdź błąd: wnioski z linii średniej kroczącej z 28 dni.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, ManipulationTask, PredictTask, Readout, SceneSpec, Task } from '../../engine/types';
import {
  ALPHA_DEMO,
  DAYS,
  HOURLY_DAYS,
  LOW_HOUR,
  PEAK_HOUR,
  SHARE_90,
  SPIKE_DAY,
  SPIKE_SIZE,
  STEP_AT,
  STEP_SIZE,
  WEEK,
  WINDOW_GOOD,
  WINDOW_SLIDER,
  WINDOW_WIDE,
  EARLY_DAYS,
  daysTo90,
  shareEW,
  shareMA,
  drawDaily,
  guessVerdict,
  hourlyTruth,
  shownRange,
  smallestCleanWindow,
  smoothMA,
  transitionMA,
  weeklyRangeEW,
  weeklyRangeMA,
} from './model';
import { CAM_SMALL, ROW_SMALL, SMALL_CHART, dni, dniDop, dniMsc, fitDomain, pt, WEEK_SUM_TEXT, timeScene, type Chart } from './scene';
import { withSpike } from './traps';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const rangeMA = (k: number): number => shownRange(weeklyRangeMA(k));

// ───────────────────────────── 1. manipulacja: okno ─────────────────────────────

interface WindowState {
  window: number;
  daily: Float64Array;
}

const CLEAN = smallestCleanWindow();

const windowDemo: Demo<WindowState> = {
  params: [{ id: 'okno', label: 'Długość okna', kind: 'slider', default: 1, min: WINDOW_SLIDER.min, max: WINDOW_SLIDER.max, step: WINDOW_SLIDER.step, format: (v) => dni(v, 0) }],
  init(env) {
    return { window: Math.round(num(env.params.okno, 1)), daily: drawDaily(env) };
  },
  view(s): SceneSpec {
    const t = STEP_AT - 1;
    return timeScene({
      chart: SMALL_CHART,
      cam: CAM_SMALL,
      rows: ROW_SMALL,
      title: `średnia krocząca z ${dniDop(s.window, 0)}, okno wsteczne`,
      legend: [{ key: 'surowe', text: 'pomiar dzienny', tags: ['surowe'] }, { key: 'wygladzona', text: 'średnia krocząca', color: 'accent', tags: ['wygladzona'] }],
      raw: s.daily,
      smooth: { xs: smoothMA(s.daily, s.window) },
      window: { from: t - s.window + 1, to: t },
      bands: 1,
      buildDay: STEP_AT,
      weekLabels: 1,
      caption: `Prostokąt: okno kończące się dzień przed wdrożeniem. Szare pasy: weekendy.`,
    });
  },
  readouts(s): Readout[] {
    const tr = transitionMA(s.window);
    return [
      { label: 'pozostałe wahanie tygodniowe (część przewidywalna)', text: `${fmtFixed(rangeMA(s.window), 2)} ms`, value: rangeMA(s.window), strong: true },
      { label: 'przejście przez skok', text: `${dni(tr.days, 0)} (dni ${fmtInt(tr.first)}–${fmtInt(tr.last)})` },
    ];
  },
};

const windowTask: ManipulationTask = {
  kind: 'manipulacja',
  id: '1.16-z1',
  title: 'Okno, które usuwa rytm i nie zamazuje skoku',
  prompt: '**Ustaw okno, przy którym rytm tygodniowy znika całkowicie, a skok po wdrożeniu rozkłada się na jak najmniej dni.** Okno jest wsteczne, jak na żywym pulpicie.',
  demo: windowDemo,
  check(state) {
    const s = state as WindowState;
    const r = rangeMA(s.window);
    const tr = transitionMA(s.window);
    const now = `Pozostałe wahanie tygodniowe: **${fmtFixed(r, 2)} ms**; przejście przez skok: **${dni(tr.days, 0)}**.`;
    if (r > 1e-9) return { ok: false, status: `${now} Rytm tygodnia jeszcze widać.` };
    if (s.window !== CLEAN) return { ok: false, status: `${now} Rytm usunięty, ale skok rozmyty na ${dni(tr.days, 0)} — da się krócej.` };
    return { ok: true, status: `${now} Rytm usunięty, a krótszego okna bez wahania nie ma.` };
  },
  hints: [
    'Ile dni ma pełny okres rytmu, który chcesz usunąć?',
    'Okno będące wielokrotnością tego okresu usuwa rytm do zera, bo każdy dzień tygodnia jest w nim tyle samo razy. Która wielokrotność rozmywa skok najmniej?',
    `Najmniejsza wielokrotność tygodnia to sam tydzień: ${dni(WEEK, 0)}. Wtedy suma rytmu w oknie to ${WEEK_SUM_TEXT}, a skok rozkłada się na ${dni(WEEK, 0)}: od dnia ${fmtInt(STEP_AT)} do dnia ${fmtInt(STEP_AT + WEEK - 1)}.`,
  ],
  explanation: `Okno ${dni(CLEAN, 0)} to jeden pełny tydzień: rytm znika, a skok rozkłada się na ${dni(CLEAN, 0)}. Okna ${fmtInt(2 * WEEK)}, ${fmtInt(3 * WEEK)} i ${fmtInt(WINDOW_WIDE)} dni też usuwają rytm, ale rozmywają zmianę na dwa, trzy i cztery tygodnie. Pozostałe okna zostawiają falowanie, np. ${fmtInt(10)} dni — ${fmtFixed(rangeMA(10), 2)} ms.`,
  samples: { correct: { okno: CLEAN }, wrong: { okno: WINDOW_WIDE } },
};

// ───────────────────────────── 2. liczbowe: wygładzanie wykładnicze ─────────────────────────────

export const Z2 = { alpha: ALPHA_DEMO, today: 18, yesterday: 20 };
const z2 = (a: number, today: number, yesterday: number): number => a * today + (1 - a) * yesterday;
const Z2_ANSWER = z2(Z2.alpha, Z2.today, Z2.yesterday);
const Z2_SWAPPED = z2(1 - Z2.alpha, Z2.today, Z2.yesterday);
const Z2_PLAIN = (Z2.today + Z2.yesterday) / 2;
const a1 = fmtNum(Z2.alpha, 2);
const a0 = fmtNum(1 - Z2.alpha, 2);

// ───────────────────────────── 3. predykcja: wyskok ─────────────────────────────

interface SpikeTaskState {
  clean: Float64Array;
}

const spikeTaskDemo: Demo<SpikeTaskState> = {
  params: [],
  init(env) {
    return { clean: drawDaily(env) };
  },
  view(s): SceneSpec {
    const xs = withSpike(s.clean);
    const m = smoothMA(xs, WINDOW_GOOD);
    const chart: Chart = { ...SMALL_CHART, yDomain: fitDomain([xs]) };
    const mid = SPIKE_DAY + Math.floor(WINDOW_GOOD / 2);
    const p = pt(chart, mid, m[mid], 0.15);
    return timeScene({
      chart,
      cam: CAM_SMALL,
      rows: ROW_SMALL,
      title: `awaria w dniu ${fmtInt(SPIKE_DAY)}: +${fmtInt(SPIKE_SIZE)} ms`,
      legend: [{ key: 'surowe', text: 'pomiar dzienny', tags: ['surowe'] }, { key: 'wygladzona', text: `średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}`, color: 'accent', tags: ['wygladzona'] }],
      raw: xs,
      dots: { highlight: (d) => (d === SPIKE_DAY ? 'orange' : null) },
      smooth: { xs: m },
      window: { from: SPIKE_DAY, to: SPIKE_DAY + WINDOW_GOOD - 1 },
      bands: 1,
      buildDay: STEP_AT,
      weekLabels: 1,
      extra: [{ key: 'plaskowyz', pos: [p[0], p[1] + 0.5, 0.15], text: `+${fmtFixed(SPIKE_SIZE / WINDOW_GOOD, 2)} ms przez ${dni(WINDOW_GOOD, 0)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['wygladzona'] }],
      caption: `Prostokąt: dni ${fmtInt(SPIKE_DAY)}–${fmtInt(SPIKE_DAY + WINDOW_GOOD - 1)}, w których okno średniej zawiera wyskok. Linia stoi tam wyżej — „płaskowyż”.`,
    });
  },
  readouts(s): Readout[] {
    const a = smoothMA(withSpike(s.clean), WINDOW_GOOD);
    const b = smoothMA(s.clean, WINDOW_GOOD);
    return [{ label: `średnia krocząca z wyskokiem − bez wyskoku, dzień ${fmtInt(SPIKE_DAY)}`, text: `${fmtFixed(a[SPIKE_DAY] - b[SPIKE_DAY], 2)} ms`, value: a[SPIKE_DAY] - b[SPIKE_DAY], tag: 'wygladzona' }];
  },
};

const SPIKE_TRUTH = SPIKE_SIZE / WINDOW_GOOD;

const spikeTask: PredictTask = {
  kind: 'predykcja',
  id: '1.16-z3',
  title: 'Jeden dzień awarii',
  prompt: `W dniu ${fmtInt(SPIKE_DAY)} serwer miał awarię i średni czas klatki tego dnia skoczył o ${fmtInt(SPIKE_SIZE)} ms. Następnego dnia wszystko wróciło do normy.\n\n**O ile podniesie się średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}?** Wpisz liczbę w ms. Zastanów się też, przez ile dni.`,
  input: { type: 'number', min: 0, max: SPIKE_SIZE, step: 0.01, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  demo: spikeTaskDemo,
  hints: [
    'Średnia krocząca to suma wartości z okna podzielona przez długość okna. O ile zmienia się suma, gdy jeden dzień w oknie rośnie?',
    `Suma rośnie o całą wielkość wyskoku, ale dzielimy ją przez ${fmtInt(WINDOW_GOOD)}. Ile okien zawiera dzień ${fmtInt(SPIKE_DAY)}?`,
    `wzrost średniej = wyskok / długość okna = ${fmtInt(SPIKE_SIZE)} / ${fmtInt(WINDOW_GOOD)} = ${fmtFixed(SPIKE_TRUTH, 2)} ms. Dzień ${fmtInt(SPIKE_DAY)} jest w oknach kończących się w dniach ${fmtInt(SPIKE_DAY)}–${fmtInt(SPIKE_DAY + WINDOW_GOOD - 1)}, czyli przez ${dni(WINDOW_GOOD, 0)}.`,
  ],
  explanation: `Wygładzanie nie usuwa wyskoku, tylko rozsmarowuje go na okno: ${fmtFixed(SPIKE_TRUTH, 2)} ms przez ${dni(WINDOW_GOOD, 0)} zamiast ${fmtInt(SPIKE_SIZE)} ms przez jeden dzień. Taki płaskowyż łatwo wziąć za tydzień pogorszenia.`,
  reveal(answer, state) {
    const s = state as SpikeTaskState;
    const g = Number(answer);
    const a = smoothMA(withSpike(s.clean), WINDOW_GOOD);
    const b = smoothMA(s.clean, WINDOW_GOOD);
    const data = a[SPIKE_DAY] - b[SPIKE_DAY];
    const v = guessVerdict(g, SPIKE_TRUTH, 0.05, 0.3);
    const extra =
      v !== 'daleko'
        ? ''
        : g > SPIKE_TRUTH
          ? ` Cały wyskok przeszedłby do linii tylko przy oknie z ${dniDop(1, 0)}: w średniej z ${dniDop(WINDOW_GOOD, 0)} dzieli się przez ${fmtInt(WINDOW_GOOD)}.`
          : ` Wyskok nie znika: dokłada ${fmtInt(SPIKE_SIZE)} ms do sumy każdego okna, które go zawiera.`;
    return {
      truthText: `${fmtFixed(SPIKE_TRUTH, 2)} ms przez ${dni(WINDOW_GOOD, 0)} (dni ${fmtInt(SPIKE_DAY)}–${fmtInt(SPIKE_DAY + WINDOW_GOOD - 1)})`,
      verdict: v,
      comment: `${fmtInt(SPIKE_SIZE)} / ${fmtInt(WINDOW_GOOD)} = ${fmtFixed(SPIKE_TRUTH, 2)} ms. Na tych danych różnica linii z wyskokiem i bez niego wynosi ${fmtFixed(data, 2)} ms w każdym z ${dniDop(WINDOW_GOOD, 0)}.${extra}`,
    };
  },
  samples: { correct: Math.round(SPIKE_TRUTH * 100) / 100, wrong: SPIKE_SIZE },
};

// ───────────────────────────── 4 i 5 — liczby do tekstów ─────────────────────────────

const EW_RANGE = shownRange(weeklyRangeEW(ALPHA_DEMO));
const EW_DAYS = daysTo90(ALPHA_DEMO);
/** Pierwszy sygnał: część skoku w dniu zmiany i po EARLY_DAYS dniach (w procentach) — wykładnicze vs średnia z tygodnia. */
const pct = (x: number): string => `${fmtInt(x * 100)}%`;
const EW_FIRST = shareEW(ALPHA_DEMO, 1);
const MA_FIRST = shareMA(WINDOW_GOOD, 1);
const EW_EARLY = shareEW(ALPHA_DEMO, EARLY_DAYS);
const MA_EARLY = shareMA(WINDOW_GOOD, EARLY_DAYS);
const Z5_DAY = 40;
const Z5_FROM = Z5_DAY - WINDOW_WIDE + 1;
const Z5_BEFORE = STEP_AT - Z5_FROM;

export const tasks: Task[] = [
  windowTask,
  {
    kind: 'liczbowe',
    id: '1.16-z2',
    title: 'Jeden krok wygładzania',
    prompt: `Pulpit wygładza czas klatki wykładniczo ze współczynnikiem ${a1}. Wczoraj wartość wygładzona wynosiła ${fmtFixed(Z2.yesterday, 1)} ms, dziś zmierzono ${fmtFixed(Z2.today, 1)} ms.\n\n**Ile pokaże pulpit dziś?**`,
    answer: Z2_ANSWER,
    tolerance: 0.02,
    answerText: `${fmtFixed(Z2_ANSWER, 1)} ms`,
    unit: 'ms',
    mistakes: [
      { value: Z2_SWAPPED, message: `Współczynnik stoi przy złej wartości: ${a1} należy do dzisiejszego pomiaru, a ${a0} do wczorajszej wartości wygładzonej.` },
      { value: Z2_PLAIN, message: 'To zwykła średnia z wczoraj i dziś — wagi po połowie. Wygładzanie daje dzisiejszemu pomiarowi wagę równą współczynnikowi.' },
    ],
    solution: [
      'wartość wygładzona dziś = współczynnik × pomiar dziś + (1 − współczynnik) × wartość wygładzona wczoraj',
      `= ${a1} × ${fmtFixed(Z2.today, 1)} + ${a0} × ${fmtFixed(Z2.yesterday, 1)}`,
      `= ${fmtFixed(Z2.alpha * Z2.today, 1)} + ${fmtFixed((1 - Z2.alpha) * Z2.yesterday, 1)}`,
      `= ${fmtFixed(Z2_ANSWER, 1)} ms`,
    ],
    hints: [
      'wartość wygładzona dziś = współczynnik × pomiar dziś + (1 − współczynnik) × wartość wygładzona wczoraj. Który składnik dostaje dzisiejszy pomiar?',
      `${a1} × ${fmtFixed(Z2.today, 1)} = ${fmtFixed(Z2.alpha * Z2.today, 1)}; ${a0} × ${fmtFixed(Z2.yesterday, 1)} = ${fmtFixed((1 - Z2.alpha) * Z2.yesterday, 1)}.`,
      `Dzisiejszy pomiar: ${a1} × ${fmtFixed(Z2.today, 1)} = ${fmtFixed(Z2.alpha * Z2.today, 1)}. Wczorajsza wartość wygładzona: ${a0} × ${fmtFixed(Z2.yesterday, 1)} = ${fmtFixed((1 - Z2.alpha) * Z2.yesterday, 1)}. Razem: ${fmtFixed(Z2.alpha * Z2.today, 1)} + ${fmtFixed((1 - Z2.alpha) * Z2.yesterday, 1)} = ${fmtFixed(Z2_ANSWER, 1)} ms.`,
    ],
    explanation: `Dzisiejszy pomiar ma wagę ${a1}, więc linia przesuwa się tylko o ${a1} drogi do nowego pomiaru: z ${fmtFixed(Z2.yesterday, 1)} w stronę ${fmtFixed(Z2.today, 1)}, czyli do ${fmtFixed(Z2_ANSWER, 1)} ms. Dlatego wygładzanie wykładnicze spóźnia się przy zmianach: ${fmtInt(SHARE_90 * 100)}% skoku widać dopiero po ${dniMsc(EW_DAYS)}.`,
    samples: { correct: fmtNum(Z2_ANSWER, 2), wrong: fmtNum(Z2_SWAPPED, 2) },
  },
  spikeTask,
  {
    kind: 'dobierz-metode',
    id: '1.16-z4',
    title: 'Która metoda do czego',
    prompt: 'Do każdego scenariusza dobierz sposób opisu danych w czasie.',
    options: [
      { id: 'ma7', label: `średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}` },
      { id: 'ew', label: `wygładzanie wykładnicze ze współczynnikiem ${fmtNum(ALPHA_DEMO, 2)}` },
      { id: 'profil', label: 'średnia dla każdej godziny doby (profil dobowy)' },
      { id: 'surowe', label: 'surowe dane bez wygładzania' },
    ],
    scenarios: [
      {
        id: 'raport',
        text: 'Cotygodniowy raport dla zespołu: czy czas klatki w Arenie się zmienia?',
        correct: 'ma7',
        why: `Okno ${dni(WINDOW_GOOD, 0)} usuwa rytm tygodnia do zera (suma rytmu w tygodniu wynosi 0), a zmianę rozmywa tylko na ${dni(WINDOW_GOOD, 0)}.`,
      },
      {
        id: 'dyzur',
        text: 'Pulpit dyżurny, który ma szybko pokazać pogorszenie. Lekkie falowanie linii nikomu nie przeszkadza.',
        correct: 'ew',
        why: `Wykładnicze ze współczynnikiem ${fmtNum(ALPHA_DEMO, 2)} reaguje od pierwszego dnia. W dniu zmiany pokazuje już ${pct(EW_FIRST)} skoku, a średnia krocząca z ${dniDop(WINDOW_GOOD, 0)} tylko 1/${fmtInt(WINDOW_GOOD)}, czyli ${pct(MA_FIRST)}. Po ${dniMsc(EARLY_DAYS, 0)} (licząc dzień zmiany): ${pct(EW_EARLY)} wobec ${pct(MA_EARLY)}. Do pełnego poziomu dochodzi wolniej (${fmtInt(SHARE_90 * 100)}% po ok. ${dniMsc(EW_DAYS)}), ale dyżurnemu wystarczy pierwszy sygnał. Na danych godzinowych liczy się to w godzinach. Zostaje wahanie ok. ${fmtFixed(EW_RANGE, 2)} ms, które tu nie przeszkadza.`,
      },
      {
        id: 'dyzury',
        text: 'Plan dyżurów serwerowni: o której godzinie jest najwięcej sesji?',
        correct: 'profil',
        why: `Profil dobowy z ${dniDop(HOURLY_DAYS, 0)} pokazuje sam rytm doby: w generatorze ok. ${fmtInt(hourlyTruth(PEAK_HOUR))} sesji na godzinę o ${fmtInt(PEAK_HOUR)}:00 i ok. ${fmtInt(hourlyTruth(LOW_HOUR))} o ${fmtInt(LOW_HOUR)}:00. Wygładzanie w czasie właśnie ten rytm by usunęło.`,
      },
      {
        id: 'data',
        text: 'Ustalenie, którego dnia zaczęło się pogorszenie.',
        correct: 'surowe',
        why: `Wygładzanie przesuwa i rozmywa datę: średnia krocząca z ${dniDop(WINDOW_GOOD, 0)} rozkłada zmianę na ${dni(WINDOW_GOOD, 0)}, wyśrodkowana zaczyna spadać przed zmianą, a wykładnicze potrzebuje ok. ${dniDop(EW_DAYS)} do ${fmtInt(SHARE_90 * 100)}% zmiany. Datę czyta się z surowych danych.`,
      },
    ],
    hints: [
      'Przy każdym scenariuszu zapytaj: co ma zostać na wykresie — zmiana poziomu, szybka reakcja, sam rytm czy dokładna data?',
      `Średnia krocząca z pełnego tygodnia usuwa rytm całkowicie, wykładnicze szybciej daje pierwszy sygnał (w dniu zmiany ${pct(EW_FIRST)} skoku zamiast ${pct(MA_FIRST)}), ale faluje. Profil nie wygładza w czasie, tylko uśrednia te same godziny różnych dni.`,
      `Raport tygodniowy → średnia krocząca z ${dniDop(WINDOW_GOOD, 0)}. Pulpit dyżurny → wykładnicze. Najbardziej obciążona godzina → profil dobowy. Data początku zmiany → surowe dane.`,
    ],
    explanation: 'Każda metoda coś usuwa: średnia krocząca — rytm i ostrość daty, wykładnicze — część rytmu i szybkość reakcji, profil — cały przebieg w czasie. Wybór zależy od tego, co ma zostać.',
    samples: { correct: { raport: 'ma7', dyzur: 'ew', dyzury: 'profil', data: 'surowe' }, wrong: { raport: 'ma7', dyzur: 'ew', dyzury: 'profil', data: 'ma7' } },
  },
  {
    kind: 'znajdz-blad',
    id: '1.16-z5',
    title: 'Wnioski z gładkiej linii',
    prompt: '**Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Wykres z lekcji: średni czas klatki w Arenie przez ${dni(DAYS, 0)}, wdrożenie buildu w dniu ${fmtInt(STEP_AT)}. Analityk wygładził go średnią kroczącą z ${dniDop(WINDOW_WIDE, 0)} (okno wsteczne) i napisał:`,
    segments: [
      { id: 's1', text: 'Linia jest gładka, rytm weekendów zniknął.', isError: false, why: `Słusznie: ${fmtInt(WINDOW_WIDE)} dni to ${fmtInt(WINDOW_WIDE / WEEK)} pełne tygodnie, więc rytm tygodnia się znosi.` },
      {
        id: 's2',
        text: 'Czas klatki spadał powoli przez cztery tygodnie po wdrożeniu.',
        isError: true,
        why: `Spadek był skokowy (${fmtNum(STEP_SIZE, 1)} ms od dnia ${fmtInt(STEP_AT)}). To okno z ${dniDop(WINDOW_WIDE, 0)} rozłożyło go na ${dni(WINDOW_WIDE, 0)}: każdego dnia jeden dzień sprzed zmiany wypada z okna.`,
      },
      { id: 's3', text: 'Spadek zaczął się w dniu wdrożenia.', isError: false, why: 'Słusznie: okno wsteczne zaczyna spadać w dniu, w którym pierwszy dzień po zmianie wchodzi do okna. (Wyśrodkowane zaczęłoby wcześniej.)' },
      {
        id: 's4',
        text: `Poziom po zmianie odczytam z linii wygładzonej w dniu ${fmtInt(Z5_DAY)}.`,
        isError: true,
        why: `W dniu ${fmtInt(Z5_DAY)} okno z ${dniDop(WINDOW_WIDE, 0)} sięga do dnia ${fmtInt(Z5_FROM)}, więc obejmuje jeszcze ${dni(Z5_BEFORE, 0)} sprzed wdrożenia. Linia nie doszła jeszcze do nowego poziomu.`,
      },
    ],
    correctReasoning: `Do takiego wykresu wystarczy okno ${dni(WINDOW_GOOD, 0)} — najkrótsze, które usuwa rytm. Poziomy przed i po czytaj z dni, których okno nie przecina daty zmiany: przy oknie ${fmtInt(WINDOW_GOOD)} to dzień ${fmtInt(STEP_AT - 1)} (dni ${fmtInt(STEP_AT - WINDOW_GOOD)}–${fmtInt(STEP_AT - 1)}) i dzień ${fmtInt(STEP_AT + WINDOW_GOOD - 1)} (dni ${fmtInt(STEP_AT)}–${fmtInt(STEP_AT + WINDOW_GOOD - 1)}). Kształt zmiany (skok czy powolny spadek) i jej datę czytaj z surowych danych.`,
    hints: [
      'Przy każdym fragmencie zapytaj: ile dni sprzed zmiany obejmuje okno w dniu, o którym mowa?',
      `Okno z ${dniDop(WINDOW_WIDE, 0)} kończące się w dniu ${fmtInt(Z5_DAY)} zaczyna się w dniu ${fmtInt(Z5_DAY)} − ${fmtInt(WINDOW_WIDE)} + 1 = ${fmtInt(Z5_FROM)}.`,
      `Błędne są fragmenty drugi i czwarty. Drugi bierze rozmycie przez okno za powolny spadek. Czwarty czyta poziom z dnia, którego okno (dni ${fmtInt(Z5_FROM)}–${fmtInt(Z5_DAY)}) ma jeszcze ${dni(Z5_BEFORE, 0)} sprzed wdrożenia: ${fmtInt(STEP_AT)} − ${fmtInt(Z5_FROM)} = ${fmtInt(Z5_BEFORE)}. Linia przy oknie ${fmtInt(WINDOW_WIDE)} dochodzi do nowego poziomu dopiero w dniu ${fmtInt(transitionMA(WINDOW_WIDE).last)}.`,
    ],
    explanation: `Szerokie okno usuwa rytm, ale zmienia kształt zmiany: skok wygląda jak trend, a „poziom po” można czytać dopiero od dnia ${fmtInt(transitionMA(WINDOW_WIDE).last)}.`,
    samples: { correct: ['s2', 's4'], wrong: ['s2'] },
  },
];

/** Do testów. */
export const TASK_NUMBERS = { Z2_ANSWER, Z2_SWAPPED, Z2_PLAIN, SPIKE_TRUTH, Z5_FROM, Z5_BEFORE, EW_RANGE, EW_DAYS, EW_FIRST, MA_FIRST, EW_EARLY, MA_EARLY, CLEAN };
