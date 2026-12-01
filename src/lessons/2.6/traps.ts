/**
 * Lekcja 2.6 — pułapki („kiedy to kłamie”), każda z pokazem (scena płaska):
 *   1. szanse się dodają — prosta n × p kontra krzywa „co najmniej raz”,
 *   2. błędy chodzą paczkami — ta sama średnia, a dni bez błędu dużo częstsze (kalendarz roku),
 *   3. brak zdarzenia jako dowód — szansa, że przegląd n sesji nie zobaczy istniejącego błędu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { binomialBetween } from '../../stats/prob';
import { BATCH_DEMO, BATCH_SIZES, DAY_SESSIONS, ONE_IN, P_ERR, STREAM_TRAP, TESTER_N, YEAR_DAYS, atLeast, blocksOf, dayNoneBatched, drawDays, none, roundTo, zeroDays } from './model';
import { CAL_TRAP, CAM_TRAP, CHART_TRAP, P4, assemble, calendarBlocks, calendarCols, curveSeries, dni, fp, fadd, legendLabel, markerParts, pair, sesji, sesjachLoc, titleLabel, withDomain } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const P = fp(P_ERR);
const Q = fp(1 - P_ERR);
const nearest = (v: number, xs: readonly number[]): number => xs.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), xs[0]);

// ───────────────────────────── 1. szanse się dodają ─────────────────────────────

export const ADD_N_VALUES = [10, 20, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000];
export const ADD_DEFAULT = 100;
const ADD_SHOWCASE = 1000;
const TRAP_TITLE_Y = 6.9;
const TRAP_LEGEND_Y = -7.2;

interface NState {
  n: number;
}

/** Pokazane liczby: dodawanie i „co najmniej raz” (cztery miejsca), różnica z pokazanych liczb. */
export function addNumbers(n: number): { add: number; addText: string; least: number; leastText: string; diff: number; diffText: string } {
  const add = roundTo(n * P_ERR, P4);
  const pr = pair(none(P_ERR, n), P4);
  const diff = roundTo(add - pr.least, P4);
  return { add, addText: fmtFixed(add, P4), least: pr.least, leastText: pr.leastText, diff, diffText: fmtFixed(diff, P4) };
}

const addDemo: Demo<NState> = {
  params: [{ id: 'n', label: 'Liczba sesji', kind: 'slider', default: ADD_DEFAULT, values: ADD_N_VALUES, scale: 'log', format: (v) => sesji(v) }],
  intro: `Błąd w ${P} sesji, każda sesja niezależnie. Szara przerywana prosta to dodawanie n × ${P}, pomarańczowa krzywa — prawdziwa szansa co najmniej jednego błędu.`,
  init: (env) => ({ n: nearest(num(env.params.n, ADD_DEFAULT), ADD_N_VALUES) }),
  view(s): SceneSpec {
    const f = CHART_TRAP;
    const pr = pair(none(P_ERR, s.n), P4);
    const a = addNumbers(s.n);
    const mk = markerParts(f, { n: s.n, ...pr, add: { value: s.n * P_ERR, text: fadd(s.n * P_ERR) } });
    return assemble({
      camera: CAM_TRAP,
      frame: f,
      series: [...curveSeries(f, { p: P_ERR, none: false, line: true }), ...mk.series],
      dots: mk.dots.filter((d) => d.key !== 'k-ani'),
      labels: [titleLabel('dodawanie szans kontra co najmniej raz', TRAP_TITLE_Y), ...mk.labels.filter((l) => l.key !== 'w-ani'), legendLabel(`pomarańczowa: co najmniej raz · szara przerywana: n × ${P}`, TRAP_LEGEND_Y)],
      caption: `Przy ${sesjachLoc(s.n)} dodawanie daje ${fadd(s.n * P_ERR)}, a prawdziwa szansa to ${pr.leastText}; różnica ${a.diffText}.`,
    });
  },
  readouts(s): Readout[] {
    const a = addNumbers(s.n);
    return [
      { label: 'dodawanie n × p', text: fadd(s.n * P_ERR), value: s.n * P_ERR, tag: 'dodawanie' },
      { label: 'co najmniej raz', text: a.leastText, value: a.least, tag: 'co-najmniej' },
      { label: 'różnica', text: a.diffText, value: a.diff, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const a = addNumbers(s.n);
    return [
      {
        result: { label: 'o tyle dodawanie zawyża', value: a.diff, text: a.diffText },
        expr: [{ label: 'dodawanie n × p', value: a.add, text: a.addText, tag: 'dodawanie' }, '−', { label: 'co najmniej raz', value: a.least, text: a.leastText, tag: 'co-najmniej' }],
        note: s.n * P_ERR > 1 ? 'Dodawanie przekracza 1 — takiej szansy nie ma.' : `co najmniej raz = 1 − ${Q} do potęgi ${fmtInt(s.n)}.`,
      },
    ];
  },
};

// ───────────────────────────── 2. błędy chodzą paczkami ─────────────────────────────

interface BatchState {
  k: number;
  days: number[];
}

/** Zwykły zakres odsetka dni bez błędu przy paczkach z zadania (ok. 95% lat), z rozkładu dwumianowego. */
export function typicalBlue(k: number): [number, number] {
  const q = dayNoneBatched(k);
  let lo = 0;
  while (binomialBetween(0, lo, YEAR_DAYS, q) < 0.025) lo++;
  let hi = YEAR_DAYS;
  while (binomialBetween(hi, YEAR_DAYS, YEAR_DAYS, q) < 0.025) hi--;
  return [lo, hi];
}

const BATCH_TITLE_Y = 4.9;
const BATCH_SUB_Y = 3.6;
const BATCH_COUNT_Y = -1.7;

const batchDemo: Demo<BatchState> = {
  params: [{ id: 'k', label: 'Sesje w jednej paczce', kind: 'slider', default: BATCH_DEMO, values: [...BATCH_SIZES], format: (v) => sesji(v) }],
  intro: `Rok: ${dni(YEAR_DAYS)} po ${sesji(DAY_SESSIONS)}. Błąd psuje naraz całą paczkę sesji (jedną instancję serwera), paczka pada z szansą ${P}. Średnio błąd ma wciąż ${P} sesji, czyli ${fmtNum(DAY_SESSIONS * P_ERR)} sesji dziennie — zmienia się tylko to, jak błędy przychodzą.`,
  init(env) {
    const k = nearest(num(env.params.k, BATCH_DEMO), BATCH_SIZES);
    return { k, days: drawDays(env.rng(STREAM_TRAP), YEAR_DAYS, P_ERR, DAY_SESSIONS, k) };
  },
  view(s): SceneSpec {
    const blue = zeroDays(s.days);
    const x1 = CAL_TRAP.x0 + calendarCols(CAL_TRAP, YEAR_DAYS) * CAL_TRAP.pitch;
    const labels: LabelItem[] = [
      titleLabel(`rok w kalendarzu, paczka = ${sesji(s.k)}`, BATCH_TITLE_Y),
      { key: 'pod', pos: [0, BATCH_SUB_Y, 0.1], text: `niezależnych paczek dziennie: ${fmtInt(blocksOf(DAY_SESSIONS, s.k))}`, style: 'muted', keepLit: true },
      { key: 'bez', pos: [CAL_TRAP.x0, BATCH_COUNT_Y, 0.1], text: `bez błędu: ${dni(blue)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['bez-bledu'], keepLit: true },
      { key: 'z', pos: [x1, BATCH_COUNT_Y, 0.1], text: `z błędem: ${dni(YEAR_DAYS - blue)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['z-bledem'], keepLit: true },
      legendLabel('klocek = dzień · pomarańczowy: co najmniej jeden błąd · niebieski: dzień bez błędu', -3.2),
    ];
    return assemble({ camera: CAM_TRAP, frame: null, blocks: calendarBlocks(CAL_TRAP, YEAR_DAYS, s.days), labels, caption: `Paczka = ${sesji(s.k)}: ${dni(blue)} bez błędu z ${fmtInt(YEAR_DAYS)}.` });
  },
  readouts(s): Readout[] {
    const blue = zeroDays(s.days);
    const q = dayNoneBatched(s.k);
    const errSessions = s.days.reduce((a, b) => a + b, 0);
    return [
      { label: 'szansa dnia bez błędu (rachunek)', text: fmtFixed(q, 3), value: q, tag: 'bez-bledu', strong: true },
      { label: 'dni bez błędu w symulacji', text: `${fmtInt(blue)} z ${fmtInt(YEAR_DAYS)} (${fmtPct(blue / YEAR_DAYS)})`, tag: 'bez-bledu' },
      { label: 'sesje z błędem dziennie, średnio w symulacji', text: fmtFixed(errSessions / YEAR_DAYS, 1), value: errSessions / YEAR_DAYS },
      { label: 'sesje z błędem dziennie, z rachunku', text: fmtFixed(DAY_SESSIONS * P_ERR, 1), value: DAY_SESSIONS * P_ERR },
    ];
  },
  formulas(s): LiveFormula[] {
    const m = blocksOf(DAY_SESSIONS, s.k);
    const q = dayNoneBatched(s.k);
    return [
      {
        result: { label: 'niezależne paczki dnia', value: m, text: fmtInt(m) },
        expr: [{ label: 'sesje dnia', value: DAY_SESSIONS, text: fmtInt(DAY_SESSIONS) }, '/', { label: 'sesje w paczce', value: s.k, text: fmtInt(s.k) }],
      },
      {
        result: { label: 'szansa dnia bez błędu', value: q, text: fmtFixed(q, 3), tag: 'bez-bledu' },
        expr: ['(', '1', '−', { label: 'szansa awarii paczki', value: P_ERR, text: P }, ')', 'do potęgi', { label: 'niezależne paczki dnia', value: m, text: fmtInt(m) }],
        note: `Średnio dni bez błędu w roku: ${fmtInt(YEAR_DAYS)} × ${fmtFixed(q, 3)} ≈ ${fmtNum(YEAR_DAYS * roundTo(q, 3), 0)}.`,
      },
    ];
  },
};

// ───────────────────────────── 3. brak zdarzenia jako dowód ─────────────────────────────

export const MISS_N_VALUES = [50, 100, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 4000, 5000];
const MISS_FRAME = withDomain(CHART_TRAP, [0, 5000]);
/** Punkty orientacyjne z treści pułapki. */
const MISS_SHOW = [TESTER_N, ONE_IN, 3 * ONE_IN];

const missDemo: Demo<NState> = {
  params: [{ id: 'n', label: 'Przejrzane sesje', kind: 'slider', default: TESTER_N, values: MISS_N_VALUES, scale: 'log', format: (v) => sesji(v) }],
  intro: `Błąd istnieje i trafia ${P} sesji. Przeglądasz n sesji. Niebieska krzywa to szansa, że w żadnej z nich błąd się nie pokaże — czyli że przegląd skończy się słowami „nie było błędu”.`,
  init: (env) => ({ n: nearest(num(env.params.n, TESTER_N), MISS_N_VALUES) }),
  view(s): SceneSpec {
    const f = MISS_FRAME;
    const pr = pair(none(P_ERR, s.n), P4);
    const mk = markerParts(f, { n: s.n, ...pr, nText: `przejrzane: ${sesji(s.n)}` });
    return assemble({
      camera: CAM_TRAP,
      frame: f,
      nTitle: 'przejrzane sesje',
      series: [...curveSeries(f, { p: P_ERR }), ...mk.series],
      dots: mk.dots,
      labels: [titleLabel('przegląd bez błędu: czy błąd zniknął?', TRAP_TITLE_Y), ...mk.labels, legendLabel('niebieska: błąd ani razu się nie pokaże · pomarańczowa: pokaże się co najmniej raz', TRAP_LEGEND_Y)],
      caption: `Przegląd ${sesji(s.n)} nie zobaczy istniejącego błędu z szansą ${pr.noneText}.`,
    });
  },
  readouts(s): Readout[] {
    const pr = pair(none(P_ERR, s.n), P4);
    return [
      { label: 'szansa, że nie zobaczysz istniejącego błędu', text: pr.noneText, value: pr.none, tag: 'ani-razu', strong: true },
      { label: 'szansa, że go zobaczysz', text: pr.leastText, value: pr.least, tag: 'co-najmniej' },
    ];
  },
  formulas(s): LiveFormula[] {
    const pr = pair(none(P_ERR, s.n), P4);
    return [
      {
        result: { label: 'szansa przeoczenia', value: none(P_ERR, s.n), text: pr.noneText, tag: 'ani-razu' },
        expr: [{ label: 'szansa sesji bez błędu', value: 1 - P_ERR, text: Q }, 'do potęgi', { label: 'przejrzane sesje', value: s.n, text: fmtInt(s.n), tag: 'n' }],
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const A100 = addNumbers(ADD_DEFAULT);
const A1000 = addNumbers(ADD_SHOWCASE);
const Q10 = dayNoneBatched(BATCH_DEMO);
const T10 = typicalBlue(BATCH_DEMO);
const missText = MISS_SHOW.map((n) => `${fmtInt(n)} → ${pair(none(P_ERR, n), 2).noneText}`).join(', ');

export const traps: Trap[] = [
  {
    id: 'dodawanie',
    title: 'Szanse się dodają',
    claim: `„Błąd 1 na ${fmtInt(ONE_IN)}, sesji ${fmtInt(DAY_SESSIONS)} — szansa błędu to ${fmtInt(DAY_SESSIONS)} × ${P}, czyli pewność z nawiązką.”`,
    body: `Dodawanie szans liczy kilka razy te dni, w których błąd trafił dwie albo więcej sesji. Przy małym iloczynie n × p takich dni prawie nie ma i dodawanie jest niegroźnym przybliżeniem. Przy dużym wynik dodawania przekracza 1, a szansa większa niż 1 nie istnieje.\n\nPoprawnie: co najmniej raz = 1 − (1 − szansa w jednej sesji) do potęgi liczba sesji. Przy ${sesjachLoc(DAY_SESSIONS)} to ${fmtFixed(atLeast(P_ERR, DAY_SESSIONS), 4)}, bardzo blisko pewności — ale nigdy ponad nią.`,
    watch: `Przesuwaj suwak liczby sesji i patrz na odczyt „różnica”. Przy ${sesjachLoc(ADD_DEFAULT)} to ${A100.diffText}, przy ${sesjachLoc(ADD_SHOWCASE)} już ${A1000.diffText}. Przy ${sesjachLoc(ONE_IN)} szara prosta dochodzi do 1 i dalej jej nie ma, a krzywa tylko się do 1 zbliża.`,
    demo: addDemo,
    fix: { lessonId: '2.3', text: 'reguła dodawania: część wspólną odejmujemy raz' },
  },
  {
    id: 'paczki',
    title: 'Błędy chodzą paczkami',
    claim: `„Średnio 1 sesja na ${fmtInt(ONE_IN)} ma błąd, więc szansa dnia bez błędu to ${fmtPct(dayNoneBatched(1), 1)} niezależnie od tego, jak błędy przychodzą.”`,
    body: `Rachunek „co najmniej raz” wymaga niezależnych powtórzeń. Jeśli błąd psuje naraz cały blok ${sesji(BATCH_DEMO)} (jedną instancję serwera), to niezależnych powtórzeń jest ${fmtInt(blocksOf(DAY_SESSIONS, BATCH_DEMO))}, nie ${fmtInt(DAY_SESSIONS)}. Szansa dnia bez błędu = ${Q} do potęgi ${fmtInt(blocksOf(DAY_SESSIONS, BATCH_DEMO))} = ${fmtFixed(Q10, 3)}, choć średnia liczba błędnych sesji jest ta sama: ${fmtNum(DAY_SESSIONS * P_ERR)} dziennie.\n\nBłędy w paczkach przychodzą rzadziej, ale po kilka naraz. Dni z błędem jest mniej, a w każdym z nich błędnych sesji jest więcej.`,
    watch: `Zmieniaj rozmiar paczki i patrz na kalendarz. Gdy w paczce jest ${sesji(1)}, niebieskich klocków prawie nie ma. Przy paczkach po ${sesji(BATCH_DEMO)} niebieskich jest średnio ${fmtPct(Q10)} — w symulowanym roku zwykle od ${fmtInt(T10[0])} do ${fmtInt(T10[1])} dni. Średnia liczba błędnych sesji dziennie z rachunku się nie zmienia; ta z symulacji skacze wokół niej tym mocniej, im większe paczki.`,
    demo: batchDemo,
    fix: { lessonId: '5.8', text: 'próbkowanie grupowe: sesje z jednej grupy nie są niezależne' },
  },
  {
    id: 'brak-dowodem',
    title: 'Brak zdarzenia jako dowód',
    claim: `„Przejrzałem ${sesji(TESTER_N)}, błędu nie było — błąd jest naprawiony.”`,
    body: `Przy błędzie 1 na ${fmtInt(ONE_IN)} przegląd ${sesji(TESTER_N)} kończy się bez znaleziska z szansą ${Q} do potęgi ${fmtInt(TESTER_N)} = ${pair(none(P_ERR, TESTER_N), 2).noneText}. Czyli ${fmtPct(roundTo(none(P_ERR, TESTER_N), 2))} takich przeglądów niczego nie znajdzie, nawet gdy błąd wciąż jest. Brak błędu w małej próbie prawie nic nie mówi.\n\nŻeby brak coś znaczył, trzeba przejrzeć tyle sesji, by przeoczenie było mało prawdopodobne. Ile dokładnie, mówi reguła trzech.`,
    watch: `Przesuwaj suwak przejrzanych sesji i patrz na niebieską kropkę: to szansa przeoczenia istniejącego błędu. Punkty orientacyjne: ${missText}.`,
    demo: missDemo,
    fix: { lessonId: '5.10', text: 'reguła trzech: zero zdarzeń w n powtórzeniach' },
  },
];
