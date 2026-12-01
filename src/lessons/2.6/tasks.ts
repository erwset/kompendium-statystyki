/**
 * Lekcja 2.6 — pięć zadań ze specyfikacji:
 *   1 liczbowe (inny błąd, inny ruch), 2 manipulacja (ile sesji przejrzeć dla 95%), 3 wybór (fałszywe alarmy
 *   z 20 metryk), 4 znajdź błąd (tester i 200 sesji), 5 predykcja (miesiąc z błędami w paczkach).
 * Wszystkie liczby z tych samych funkcji co lekcja (probNone / probAtLeastOnce przez model.ts).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec, Task } from '../../engine/types';
import { BATCH_DEMO, DAY_SESSIONS, MONTH_DAYS, MONTH_HIT, MONTH_NEAR, N_HIGH, ONE_IN, P_ERR, STREAM_TASK, TESTER_N, T_HIGH, atLeast, blocksOf, dayNoneBatched, drawDays, none, roundTo, zeroDays } from './model';
import { CAL_MONTH, CAM_TASK, CHART_TASK, P4, assemble, calendarBlocks, calendarCols, curveSeries, dni, fp, legendLabel, markerParts, pair, sesjachLoc, sesji, thresholdParts, titleLabel } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const P = fp(P_ERR);
const Q = fp(1 - P_ERR);

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

/** Błąd 1 na 2 000 sesji, 3 000 sesji dziennie. */
export const Z1 = { oneIn: 2000, n: 3000 };
const Z1_P = 1 / Z1.oneIn;
const Z1_NONE = roundTo(none(Z1_P, Z1.n), 3);
export const Z1_ANSWER = atLeast(Z1_P, Z1.n);
const Z1_LEAST = roundTo(1 - Z1_NONE, 3);

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

export const Z2_SLIDER = { min: 50, max: 6000, step: 50 };
export const Z2_SETTINGS: number[] = Array.from({ length: (Z2_SLIDER.max - Z2_SLIDER.min) / Z2_SLIDER.step + 1 }, (_, i) => Z2_SLIDER.min + i * Z2_SLIDER.step);
/** Czy przy n sesjach szansa zobaczenia błędu osiąga cel. */
export const z2Enough = (n: number): boolean => atLeast(P_ERR, n) >= T_HIGH;
/** Odpowiedź: najmniejsze ustawienie suwaka, przy którym cel jest osiągnięty. */
export const Z2_ANSWER = Z2_SETTINGS.find(z2Enough)!;
const Z2_BELOW = Z2_ANSWER - Z2_SLIDER.step;
/** Dzielenie progu przez szansę (typowa pomyłka). */
const Z2_DIVIDE = Math.round(T_HIGH / P_ERR);

interface Z2State {
  n: number;
}

const z2Demo: Demo<Z2State> = {
  params: [{ id: 'n', label: 'Przejrzane sesje', kind: 'slider', default: ONE_IN, min: Z2_SLIDER.min, max: Z2_SLIDER.max, step: Z2_SLIDER.step, format: (v) => sesji(v) }],
  intro: `Błąd trafia ${P} sesji. Pomarańczowa krzywa: szansa, że wśród przejrzanych sesji błąd pokaże się co najmniej raz. Pozioma kreska — cel ${fmtPct(T_HIGH)}.`,
  init: (env) => {
    const v = num(env.params.n, ONE_IN);
    const n = Math.min(Z2_SLIDER.max, Math.max(Z2_SLIDER.min, Math.round(v / Z2_SLIDER.step) * Z2_SLIDER.step));
    return { n };
  },
  view(s): SceneSpec {
    const f = CHART_TASK;
    const pr = pair(none(P_ERR, s.n), P4);
    const mk = markerParts(f, { n: s.n, ...pr });
    const th = thresholdParts(f, T_HIGH, 'cel', fmtPct(T_HIGH));
    return assemble({
      camera: CAM_TASK,
      frame: f,
      nTitle: 'przejrzane sesje',
      series: [...curveSeries(f, { p: P_ERR, none: false }), th.series, ...mk.series],
      dots: mk.dots.filter((d) => d.key !== 'k-ani'),
      labels: [titleLabel('ile sesji przejrzeć, żeby zobaczyć błąd', 7.0), th.label, ...mk.labels.filter((l) => l.key !== 'w-ani')],
      caption: `Przy ${fmtInt(s.n)} przejrzanych sesjach błąd pokaże się co najmniej raz z szansą ${pr.leastText}.`,
    });
  },
  readouts(s): Readout[] {
    const pr = pair(none(P_ERR, s.n), P4);
    return [{ label: 'szansa zobaczenia błędu', text: pr.leastText, value: pr.least, tag: 'co-najmniej', strong: true }];
  },
  formulas(s): LiveFormula[] {
    const pr = pair(none(P_ERR, s.n), P4);
    return [
      {
        result: { label: 'szansa zobaczenia błędu', value: atLeast(P_ERR, s.n), text: pr.leastText, tag: 'co-najmniej' },
        expr: ['1', '−', { label: 'szansa sesji bez błędu', value: 1 - P_ERR, text: Q }, 'do potęgi', { label: 'przejrzane sesje', value: s.n, text: fmtInt(s.n), tag: 'n' }],
      },
    ];
  },
};

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

export const Z3 = { metrics: 20, alpha: 0.05 };
const Z3_QUIET = roundTo(none(Z3.alpha, Z3.metrics), 3);
export const Z3_ANSWER = atLeast(Z3.alpha, Z3.metrics);
/** Zera po przecinku w 0,05 do potęgi 20 (przed pierwszą cyfrą różną od zera). */
const Z3_ZEROS = -Math.floor(Math.log10(Z3.alpha ** Z3.metrics)) - 1;

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const Z4_SEE = pair(none(P_ERR, TESTER_N), 3);
const Z4_ADD = TESTER_N * P_ERR;
/** Ile sesji trzeba przejrzeć dla 95% (najmniejsze n), zaokrąglone do setek — „około” w czwartym fragmencie. */
const Z4_NEED_ROUND = Math.round(N_HIGH / 100) * 100;

// ───────────────────────────── zadanie 5: predykcja ─────────────────────────────

const Z5_BLOCKS = blocksOf(DAY_SESSIONS, BATCH_DEMO);
const Z5_Q = roundTo(dayNoneBatched(BATCH_DEMO), 3);
/** Średnia liczba dni bez błędu w miesiącu z pokazanej szansy (30 × 0,606). */
export const Z5_EXPECTED = MONTH_DAYS * Z5_Q;
const Z5_SINGLE = roundTo(dayNoneBatched(1), 4);

interface Z5State {
  days: number[];
}

const z5Demo: Demo<Z5State> = {
  params: [],
  intro: `Miesiąc: ${dni(MONTH_DAYS)} po ${sesji(DAY_SESSIONS)}, błędy w paczkach po ${sesji(BATCH_DEMO)}.`,
  init: (env) => ({ days: drawDays(env.rng(STREAM_TASK), MONTH_DAYS, P_ERR, DAY_SESSIONS, BATCH_DEMO) }),
  view(s): SceneSpec {
    const blue = zeroDays(s.days);
    const x1 = CAL_MONTH.x0 + calendarCols(CAL_MONTH, MONTH_DAYS) * CAL_MONTH.pitch;
    const labels: LabelItem[] = [
      titleLabel(`${dni(MONTH_DAYS)}, paczki po ${sesji(BATCH_DEMO)}`, 5.6),
      { key: 'przelacznik', pos: [0, 4.3, 0.1], text: `błędy w paczkach: włączone, ${fmtInt(Z5_BLOCKS)} niezależnych paczek dziennie`, style: 'muted', keepLit: true },
      { key: 'bez', pos: [CAL_MONTH.x0, -2.4, 0.1], text: `bez błędu: ${dni(blue)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['bez-bledu'], keepLit: true },
      { key: 'z', pos: [x1, -2.4, 0.1], text: `z błędem: ${dni(MONTH_DAYS - blue)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['z-bledem'], keepLit: true },
      legendLabel('klocek = dzień · pomarańczowy: co najmniej jeden błąd · niebieski: dzień bez błędu', -4.0),
    ];
    return assemble({ camera: CAM_TASK, frame: null, blocks: calendarBlocks(CAL_MONTH, MONTH_DAYS, s.days), labels, caption: `Symulacja miesiąca: ${dni(blue)} bez błędu.` });
  },
  readouts(s): Readout[] {
    const blue = zeroDays(s.days);
    return [
      { label: 'dni bez błędu w symulacji', text: fmtInt(blue), value: blue, tag: 'bez-bledu', strong: true },
      { label: 'średnio z rachunku', text: fmtNum(Z5_EXPECTED, 2), value: Z5_EXPECTED },
    ];
  },
  formulas(): LiveFormula[] {
    return [
      {
        result: { label: 'szansa dnia bez błędu', value: dayNoneBatched(BATCH_DEMO), text: fmtFixed(Z5_Q, 3), tag: 'bez-bledu' },
        expr: ['(', '1', '−', { label: 'szansa awarii paczki', value: P_ERR, text: P }, ')', 'do potęgi', { label: 'niezależne paczki dnia', value: Z5_BLOCKS, text: fmtInt(Z5_BLOCKS) }],
      },
      {
        result: { label: 'dni bez błędu w miesiącu (średnio)', value: Z5_EXPECTED, text: fmtNum(Z5_EXPECTED, 2), tag: 'bez-bledu' },
        expr: [{ label: 'dni w miesiącu', value: MONTH_DAYS, text: fmtInt(MONTH_DAYS) }, '×', { label: 'szansa dnia bez błędu', value: Z5_Q, text: fmtFixed(Z5_Q, 3) }],
      },
    ];
  },
};

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.6-z1',
    title: 'Inny błąd, inny ruch',
    prompt: `Inny błąd trafia średnio **1 sesję na ${fmtInt(Z1.oneIn)}**, niezależnie od innych sesji. Dziennie jest **${sesji(Z1.n)}**.\n\n**Jaka jest szansa, że w danym dniu wystąpi co najmniej jeden taki błąd?** Wpisz ułamek albo procent.`,
    answer: Z1_ANSWER,
    tolerance: 0.005,
    answerText: `${fmtFixed(Z1_ANSWER, 3)} (czyli ${fmtPct(Z1_ANSWER, 1)})`,
    mistakes: [
      { value: Z1.n * Z1_P, tolerance: 0.05, message: 'To wynik dodawania szans sesji: liczba sesji razy szansa. Szansa nie może przekroczyć 1 — dodawanie liczy kilka razy dni z dwoma i więcej błędami.' },
      { value: none(Z1_P, Z1.n), message: 'To szansa dnia, w którym błąd nie pojawi się ani razu. Pytanie jest o drugą stronę.' },
      { value: Z1_P, tolerance: 0.0002, message: 'To szansa błędu w jednej sesji. Pytanie dotyczy całego dnia, czyli wszystkich sesji razem.' },
    ],
    solution: [
      `szansa sesji bez błędu = 1 − 1 / ${fmtInt(Z1.oneIn)} = 1 − ${fp(Z1_P)} = ${fp(1 - Z1_P)}`,
      `szansa dnia bez błędu = ${fp(1 - Z1_P)} do potęgi ${fmtInt(Z1.n)} ≈ ${fmtFixed(Z1_NONE, 3)}`,
      `szansa co najmniej jednego błędu = 1 − ${fmtFixed(Z1_NONE, 3)} = ${fmtFixed(Z1_LEAST, 3)}`,
    ],
    hints: [
      'Policz najpierw szansę dnia *bez* błędu: każda sesja po kolei musi przejść bez błędu.',
      `Sesja przechodzi bez błędu z szansą ${fp(1 - Z1_P)}. Dla całego dnia mnożysz tę liczbę przez siebie ${fmtInt(Z1.n)} razy: ${fp(1 - Z1_P)} do potęgi ${fmtInt(Z1.n)} ≈ ${fmtFixed(Z1_NONE, 3)}.`,
      `szansa dnia bez błędu = ${fp(1 - Z1_P)} do potęgi ${fmtInt(Z1.n)} ≈ ${fmtFixed(Z1_NONE, 3)}. szansa co najmniej jednego błędu = 1 − ${fmtFixed(Z1_NONE, 3)} = ${fmtFixed(Z1_LEAST, 3)}, czyli około ${fmtPct(Z1_LEAST, 1)}.`,
    ],
    explanation: `Dodawanie dałoby ${fmtInt(Z1.n)} × ${fp(Z1_P)} = ${fmtNum(Z1.n * Z1_P)} — więcej niż 1, czyli bzdurę. Iloczyn n × p = ${fmtNum(Z1.n * Z1_P)} jest daleko od małych wartości, przy których dodawanie jest niegroźnym przybliżeniem. Droga przez „ani razu” daje ${fmtFixed(Z1_ANSWER, 3)}: co najmniej jeden błąd ma mniej więcej ${fmtPct(Z1_ANSWER)} dni.`,
    samples: { correct: fmtFixed(Z1_ANSWER, 3), wrong: fmtNum(Z1.n * Z1_P) },
  },
  {
    kind: 'manipulacja',
    id: '2.6-z2',
    title: 'Ile sesji przejrzeć',
    prompt: `Błąd trafia średnio 1 sesję na ${fmtInt(ONE_IN)}. Po poprawce chcesz sprawdzić, czy zniknął. **Ustaw najmniejszą liczbę przejrzanych sesji, przy której masz co najmniej ${fmtPct(T_HIGH)} szansy zobaczyć błąd, jeśli on wciąż istnieje.** Suwak idzie co ${sesji(Z2_SLIDER.step)}.`,
    demo: z2Demo,
    hints: [
      'Chodzi o pomarańczową krzywą „co najmniej raz”, nie o dzielenie progu przez szansę jednej sesji.',
      `Przy ${sesjachLoc(ONE_IN)} krzywa jest dopiero na ${fmtPct(atLeast(P_ERR, ONE_IN))}. Przesuwaj suwak dalej i patrz, kiedy kropka przejdzie nad kreskę ${fmtPct(T_HIGH)}; potem sprawdź o jeden stopień niżej.`,
      `${Q} do potęgi ${fmtInt(Z2_BELOW)} ≈ ${fmtFixed(none(P_ERR, Z2_BELOW), 4)}, więc przy ${sesjachLoc(Z2_BELOW)} szansa to 1 − ${fmtFixed(none(P_ERR, Z2_BELOW), 4)} = ${fmtFixed(1 - roundTo(none(P_ERR, Z2_BELOW), 4), 4)} — za mało. ${Q} do potęgi ${fmtInt(Z2_ANSWER)} ≈ ${fmtFixed(none(P_ERR, Z2_ANSWER), 4)}, więc przy ${sesjachLoc(Z2_ANSWER)} szansa to 1 − ${fmtFixed(none(P_ERR, Z2_ANSWER), 4)} = ${fmtFixed(1 - roundTo(none(P_ERR, Z2_ANSWER), 4), 4)} — wystarcza. Odpowiedź: ${sesji(Z2_ANSWER)}.`,
    ],
    explanation: `Dzielenie ${fmtNum(T_HIGH)} / ${P} = ${fmtInt(Z2_DIVIDE)} zakłada, że szanse sesji się dodają. Przy ${sesjachLoc(Z2_DIVIDE)} szansa zobaczenia błędu to tylko ${fmtPct(atLeast(P_ERR, Z2_DIVIDE))}. Krzywa „co najmniej raz” przechodzi przez ${fmtPct(T_HIGH)} dopiero przy ${sesjachLoc(Z2_ANSWER)} — ${krotnie(Z2_ANSWER / Z2_DIVIDE)} później.`,
    check(state) {
      const s = state as Z2State;
      const v = pair(none(P_ERR, s.n), P4).leastText;
      const head = `Przy ${sesjachLoc(s.n)}: szansa zobaczenia błędu **${v}**`;
      if (!z2Enough(s.n)) {
        const why = s.n === Z2_DIVIDE ? ` To ${fmtNum(T_HIGH)} / ${P} — dzielenie zakłada dodawanie szans.` : '';
        return { ok: false, status: `${head} — poniżej ${fmtPct(T_HIGH)}.${why} Zwiększ liczbę sesji.` };
      }
      if (s.n - Z2_SLIDER.step >= Z2_SLIDER.min && z2Enough(s.n - Z2_SLIDER.step)) {
        return { ok: false, status: `${head} — cel osiągnięty, ale wystarczy mniej sesji. Przesuń suwak w lewo.` };
      }
      return { ok: true, status: `${head}. To najmniejsza liczba sesji na suwaku, przy której szansa przekracza ${fmtPct(T_HIGH)}.` };
    },
    samples: { correct: { n: Z2_ANSWER }, wrong: { n: Z2_DIVIDE } },
  },
  {
    kind: 'wybor',
    id: '2.6-z3',
    title: 'Dwadzieścia metryk',
    prompt: `Detektor regresji sprawdza codziennie **${fmtInt(Z3.metrics)} metryk**. Przy każdej, gdy nic się nie zmieniło, fałszywie alarmuje z szansą **${fmtPct(Z3.alpha)}**, niezależnie od pozostałych.\n\n**Jaka jest szansa, że dziś zadzwoni co najmniej jeden fałszywy alarm?**`,
    options: [
      { id: 'piec', text: `${fmtPct(Z3.alpha)}`, correct: false, why: `Kusi, bo to liczba z opisu detektora. Ale ${fmtPct(Z3.alpha)} dotyczy jednej metryki, a okazji do fałszywego alarmu jest ${fmtInt(Z3.metrics)} — każda kolejna metryka zwiększa szansę.` },
      { id: 'okolo', text: `około ${fmtPct(Z3_ANSWER)}`, correct: true, why: `Wszystkie metryki milczą z szansą ${fp(1 - Z3.alpha)} do potęgi ${fmtInt(Z3.metrics)} ≈ ${fmtFixed(Z3_QUIET, 3)}. Co najmniej jeden alarm: 1 − ${fmtFixed(Z3_QUIET, 3)} = ${fmtFixed(1 - Z3_QUIET, 3)}.` },
      { id: 'sto', text: '100%', correct: false, why: `Kusi, bo ${fmtInt(Z3.metrics)} × ${fmtPct(Z3.alpha)} = 100%. Ale to dodawanie szans: liczy kilka razy dni z dwoma i więcej alarmami. Każda metryka może przemilczeć, więc dzień bez żadnego alarmu jest możliwy — pewności nie ma.` },
      { id: 'wszystkie', text: `${fmtNum(Z3.alpha)} do potęgi ${fmtInt(Z3.metrics)}`, correct: false, why: `Kusi, bo przypomina mnożenie szans z lekcji. Ale ${fmtNum(Z3.alpha)} pomnożone przez siebie ${fmtInt(Z3.metrics)} razy to szansa, że zadzwonią *wszystkie* metryki naraz — liczba z ${fmtInt(Z3_ZEROS)} zerami po przecinku.` },
    ],
    hints: [
      'Łatwiej policzyć drugą stronę: szansę, że nie zadzwoni ani jeden alarm.',
      `Metryka milczy z szansą ${fp(1 - Z3.alpha)}. Metryki są niezależne, więc wszystkie milczą z szansą ${fp(1 - Z3.alpha)} pomnożone przez siebie ${fmtInt(Z3.metrics)} razy.`,
      `${fp(1 - Z3.alpha)} do potęgi ${fmtInt(Z3.metrics)} ≈ ${fmtFixed(Z3_QUIET, 3)}. Szansa co najmniej jednego fałszywego alarmu = 1 − ${fmtFixed(Z3_QUIET, 3)} = ${fmtFixed(1 - Z3_QUIET, 3)}, czyli około ${fmtPct(1 - Z3_QUIET)}.`,
    ],
    explanation: `Przy ${fmtInt(Z3.metrics)} niezależnych sprawdzeniach fałszywy alarm zdarza się mniej więcej w ${fmtPct(Z3_ANSWER)} dni, choć każda metryka myli się tylko w ${fmtPct(Z3.alpha)} przypadków. To ten sam rachunek co z błędem w sesjach. Jak się przed tym bronić przy wielu testach naraz, pokazuje lekcja 7.8.`,
    samples: { correct: ['okolo'], wrong: ['sto'] },
  },
  {
    kind: 'znajdz-blad',
    id: '2.6-z4',
    title: 'Przegląd po poprawce',
    prompt: 'Tester napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Błąd krytyczny trafiał 1 sesję na ${fmtInt(ONE_IN)}. Po poprawce tester przejrzał ${sesji(TESTER_N)}.`,
    segments: [
      { id: 's1', text: `Przejrzałem ${sesji(TESTER_N)} i nie było błędu.`, isError: false, why: 'To fakt z przeglądu — tu nic się nie psuje.' },
      {
        id: 's2',
        text: `Szansa, że przeoczyłem istniejący błąd, to ${fmtInt(TESTER_N)} × ${P} = ${fmtPct(Z4_ADD)}`,
        isError: true,
        why: `Iloczyn ${fmtInt(TESTER_N)} × ${P} przybliża szansę, że błąd się *pokaże* (dokładnie 1 − ${Q} do potęgi ${fmtInt(TESTER_N)} = ${Z4_SEE.leastText}). Szansa przeoczenia to druga strona: ${Q} do potęgi ${fmtInt(TESTER_N)} = ${Z4_SEE.noneText}.`,
      },
      {
        id: 's3',
        text: `— więc na ${fmtPct(1 - Z4_ADD)} błąd jest naprawiony.`,
        isError: true,
        why: 'Szansa, że przegląd coś zobaczy, gdy błąd jest, to inna liczba niż szansa, że błąd zniknął, gdy przegląd nic nie zobaczył — to odwrócenie warunku (lekcje 2.4 i 2.7). Z samych tych danych szansy naprawy nie da się policzyć.',
      },
      {
        id: 's4',
        text: `Żeby mieć ${fmtPct(T_HIGH)} szansy zobaczyć istniejący błąd, musiałbym przejrzeć około ${sesji(Z4_NEED_ROUND)}.`,
        isError: false,
        why: `To się zgadza: krzywa „co najmniej raz” przekracza ${fmtPct(T_HIGH)} przy ${sesjachLoc(N_HIGH)} (${Q} do potęgi ${fmtInt(N_HIGH)} ≈ ${fmtFixed(none(P_ERR, N_HIGH), 5)}, czyli mniej niż ${fmtNum(roundTo(1 - T_HIGH, 2))}).`,
      },
    ],
    correctReasoning: `Gdyby błąd wciąż był, przegląd ${sesji(TESTER_N)} nie zobaczyłby go z szansą ${Q} do potęgi ${fmtInt(TESTER_N)} = ${Z4_SEE.noneText}. Taki przegląd w ${fmtPct(Z4_SEE.none)} przypadków nic by nie znalazł nawet przy istniejącym błędzie, więc jego wynik prawie nic nie mówi o naprawie. Czwarty fragment liczy dobrze: dopiero przegląd ${sesji(N_HIGH)} daje ${fmtPct(T_HIGH)} szansy zobaczenia istniejącego błędu.`,
    hints: [
      'Pierwsze zdanie to fakt. Sprawdź, czy liczba w drugim fragmencie opisuje przeoczenie, czy zobaczenie błędu.',
      `Przeoczenie znaczy: błąd nie pokazał się w żadnej z ${fmtInt(TESTER_N)} sesji. To szansa „ani razu”, liczona mnożeniem. Trzeci fragment zamienia szansę wyniku przeglądu na szansę naprawy.`,
      `Błędne są fragmenty drugi i trzeci; pierwszy to fakt, czwarty to poprawny rachunek. Szansa przeoczenia = ${Q} do potęgi ${fmtInt(TESTER_N)} = ${Z4_SEE.noneText}, a nie ${fmtNum(Z4_ADD)}; ${fmtNum(Z4_ADD)} to w przybliżeniu szansa, że błąd się pokaże (dokładnie ${Z4_SEE.leastText}). Trzeci fragment odwraca warunek: z tych danych nie wynika szansa naprawy.`,
    ],
    explanation: 'Dwa błędy naraz: pomylenie stron („pokaże się” zamiast „przeoczę”) i odwrócenie warunku. Wniosek z przeglądu bez znaleziska: mała próba bez zdarzenia prawie nic nie dowodzi. Ile sesji bez błędu daje sensowny wniosek, mówi reguła trzech (lekcja 5.10).',
    samples: { correct: ['s2', 's3'], wrong: ['s1'] },
  },
  {
    kind: 'predykcja',
    id: '2.6-z5',
    title: 'Miesiąc z błędami w paczkach',
    prompt: `Błąd psuje naraz całą instancję serwera — ${sesji(BATCH_DEMO)}. Średnio dalej 1 sesja na ${fmtInt(ONE_IN)} ma błąd, dziennie jest ${sesji(DAY_SESSIONS)}.\n\n**Ile z ${dni(MONTH_DAYS)} będzie bez żadnego błędu?**`,
    input: { type: 'number', min: 0, max: MONTH_DAYS, step: 1, unit: 'dni', format: (v) => dni(v) },
    demo: z5Demo,
    hints: [
      'Policz, ile jest niezależnych powtórzeń w ciągu dnia, gdy błąd psuje kilka sesji naraz.',
      `${fmtInt(DAY_SESSIONS)} / ${fmtInt(BATCH_DEMO)} = ${fmtInt(Z5_BLOCKS)} instancji. Dzień bez błędu znaczy: żadna z ${fmtInt(Z5_BLOCKS)} nie padła.`,
      `szansa dnia bez błędu = ${Q} do potęgi ${fmtInt(Z5_BLOCKS)} ≈ ${fmtFixed(Z5_Q, 3)}. dni bez błędu ≈ ${fmtInt(MONTH_DAYS)} × ${fmtFixed(Z5_Q, 3)} = ${fmtNum(Z5_EXPECTED, 2)}, czyli około ${fmtInt(Math.round(Z5_EXPECTED))}.`,
    ],
    explanation: `Niezależnych powtórzeń jest ${fmtInt(Z5_BLOCKS)}, nie ${fmtInt(DAY_SESSIONS)}. Szansa dnia bez błędu rośnie z ${fmtPct(Z5_SINGLE, 1)} do ${fmtPct(Z5_Q)}, choć średnia liczba błędnych sesji jest ta sama.`,
    reveal(answer, state) {
      const a = Number(answer);
      const blue = zeroDays((state as Z5State).days);
      const miss = Math.abs(a - Z5_EXPECTED);
      const verdict = miss <= MONTH_HIT ? 'trafione' : miss <= MONTH_NEAR ? 'blisko' : 'daleko';
      const sim = `W tej symulacji wyszło ${dni(blue)} bez błędu.`;
      let comment: string;
      if (verdict === 'trafione') comment = `Tak. Rachunek daje średnio ${fmtInt(MONTH_DAYS)} × ${fmtFixed(Z5_Q, 3)} = ${fmtNum(Z5_EXPECTED, 2)} dnia. ${sim} Twój typ zgadza się z rachunkiem, nawet jeśli los wypadł trochę inaczej.`;
      else if (a <= 1) comment = `Tak byłoby bez paczek: przy ${fmtInt(DAY_SESSIONS)} niezależnych sesjach dzień bez błędu ma szansę ${fmtPct(Z5_SINGLE, 1)}. W paczkach niezależnych powtórzeń jest tylko ${fmtInt(Z5_BLOCKS)}, więc średnio ${fmtNum(Z5_EXPECTED, 2)} dnia w miesiącu jest bez błędu. ${sim}`;
      else comment = `Rachunek daje średnio ${fmtInt(MONTH_DAYS)} × ${fmtFixed(Z5_Q, 3)} = ${fmtNum(Z5_EXPECTED, 2)} dnia: niezależnych powtórzeń jest ${fmtInt(Z5_BLOCKS)}, nie ${fmtInt(DAY_SESSIONS)}. ${sim}`;
      return { truthText: `średnio ${fmtNum(Z5_EXPECTED, 1)} dnia`, verdict, comment };
    },
    samples: { correct: Math.round(Z5_EXPECTED), wrong: 0 },
  },
];
