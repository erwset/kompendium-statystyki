/**
 * LEKCJA 3.7 „Rozkład wielomianowy” — ile startów trafia do każdej z pięciu stref, gdy awatar startuje w losowym
 * z sześciu punktów (dwa w Holu).
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki losowania (model.ts: World — liczby startów w strefach przez 1000 dni i liczby u
 * dnia 1) + drganie punktów wykresu rozrzutu. Wszystko inne (histogramy, korelacja z danych, dni poza ±2) liczone
 * z tych tablic. Liczby o rozkładzie — ze wzoru; liczby z danych z dopiskiem „w tych … dniach”.
 */
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { multinomialDist } from '../../stats/dist';
import {
  ARENA,
  CORR,
  DAYS,
  DEFAULT_SEED,
  HOL,
  JITTER,
  MEANS,
  N_DAY,
  N_POINTS,
  PERMS_SHOWN,
  POINTS_IN,
  POINT_ZONE,
  PROBS,
  P_ANY_OUT,
  P_HOL_YESTERDAY,
  P_OUT_ZONE,
  SD_K,
  SDS,
  SMALL,
  SMALL_N,
  STEP_ORDER,
  YESTERDAY,
  ZONE_NAMES,
  dataCov,
  dayVector,
  drawJitter,
  drawWorld,
  factorial,
  firstCounts,
  orderings,
  outside,
  outsideZones,
  pointOf,
  round,
  stepNo,
  zoneSeries,
  zoneStats,
  type StepId,
  type World,
} from './model';
import { AX, LETTERS, SDK, STEP_BINS, awatarow, dni, f2, histActors, histTop, p3, p4, sceneOf, signed2, startow, STEP_BOXES, term, zoneBins, zoneTag, type HistLook, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  w: World;
  jit: Float64Array;
}

export const PREDICT_LINK = '3.7-p-powiazanie';

function setup(env: Env): State {
  return { phase: 'pytanie', w: drawWorld(env), jit: drawJitter(env) };
}

// ───────────────────────────── liczby ze stanu ─────────────────────────────

const flagCache = new WeakMap<World, Uint8Array>();
/** 1 dla dni, w których któraś strefa wyszła poza ±2 odchylenia. */
export function dayFlags(w: World): Uint8Array {
  let f = flagCache.get(w);
  if (!f) {
    f = new Uint8Array(w.days);
    for (let d = 0; d < w.days; d++) f[d] = outsideZones(w.counts, d, w.n, PROBS).length > 0 ? 1 : 0;
    flagCache.set(w, f);
  }
  return f;
}
export const alarmDays = (w: World, upto = w.days): number => {
  const f = dayFlags(w);
  let s = 0;
  for (let d = 0; d < upto; d++) s += f[d];
  return s;
};
export const day1 = (s: State): number[] => dayVector(s.w.counts, 0);
export const lastDay = (s: State): number[] => dayVector(s.w.counts, s.w.days - 1);

/** Korelacja z danych z POKAZANYCH liczb: kowariancja / (odchylenie Holu × odchylenie Areny), wszystko do dwóch miejsc. */
export function corrShown(w: World): { cov: number; sdH: number; sdA: number; r: number } {
  const st = zoneStats(w.counts);
  const cov = round(dataCov(w.counts, HOL, ARENA), 2);
  const sdH = round(st[HOL].sd, 2);
  const sdA = round(st[ARENA].sd, 2);
  return { cov, sdH, sdA, r: cov / (sdH * sdA) };
}

// ───────────────────────────── stałe tekstów ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));
const N = fmtInt(N_DAY);
const D = fmtInt(DAYS);
const P_TEXT = PROBS.map(p4);
const Q_TEXT = PROBS.map((p) => p4(1 - p));
const VAR_SHOWN = PROBS.map((p) => round(N_DAY * round(p, 4) * round(1 - p, 4), 2));
const OTHER = 1;
const SD3 = SDS.map((s) => round(s, 3));
const Z_SHOWN = YESTERDAY.map((y, z) => (y - MEANS[z]) / SD3[z]);
const OUT_YESTERDAY = YESTERDAY.map((_, z) => z).filter((z) => outside(YESTERDAY[z], N_DAY, PROBS[z]));
/** Krok 3: przykład „Hol ma 50” i część reszty, która przypada Arenie. */
const HOL_EX = 50;
const ARENA_PART = round(round(PROBS[ARENA], 4) / round(1 - PROBS[HOL], 4), 2);
const COV_SHOWN = round(-N_DAY * round(PROBS[HOL], 4) * round(PROBS[ARENA], 4), 2);
const CORR_NUM = round(PROBS[HOL] * PROBS[ARENA], 4);
const CORR_DEN = round((1 - PROBS[HOL]) * (1 - PROBS[ARENA]), 4);
/** Krok 4: mały zestaw. */
const SMALL_FACT = factorial(SMALL_N);
const SMALL_DEN = SMALL.reduce((a, x) => a * factorial(x), 1);
const SMALL_ARR_SHOWN = SMALL_FACT / SMALL_DEN;
const POW_HOL = round(PROBS[HOL] ** SMALL[HOL], 5);
const POW_REST = round(PROBS[OTHER] ** (SMALL_N - SMALL[HOL]), 7);
const ONE_QUEUE = round(POW_HOL * POW_REST, 7);
const SMALL_SHOWN = round(SMALL_ARR_SHOWN * ONE_QUEUE, 3);
if (SMALL.some((x, z) => z !== HOL && x !== SMALL[OTHER]) || PROBS.some((p, z) => z !== HOL && p !== PROBS[OTHER])) {
  throw new Error('Lekcja 3.7: krok 4 zakłada równe szanse i równe liczby w strefach poza Holem.');
}
const MODE = MEANS.map((m) => Math.round(m));
const P_MODE = multinomialDist(N_DAY, PROBS).pmf(MODE);
const P_YESTERDAY_SET = multinomialDist(N_DAY, PROBS).pmf(YESTERDAY);
/** Krok 5: szansa „co najwyżej wczoraj − 1” w Holu. */
const BELOW_HOL = round(1 - P_HOL_YESTERDAY, 4);
const P_ANY_IN = round(1 - P_ANY_OUT, 4);
const p7 = (x: number): string => fmtFixed(round(x, 7), 7);
const p5 = (x: number): string => fmtFixed(round(x, 5), 5);

const LEGEND_MACHINE = 'pasek: sześć odcinków po jednym na punkt startu · kubełki: starty w strefach';
const FOOTER = `oś pozioma: starty w strefie w dniu (${AX}) · wysokość słupka: liczba dni · kreska: średnia ze wzoru`;

// ───────────────────────────── obraz ─────────────────────────────

const lookCache = new WeakMap<State, Look>();
function look(s: State): Look {
  let l = lookCache.get(s);
  if (!l) lookCache.set(s, (l = buildLook(s)));
  return l;
}

function daysHist(s: State, shown: number, extra: Partial<HistLook> = {}): HistLook {
  const heights = ZONE_NAMES.map((_, z) => zoneBins(s.w.counts, z, STEP_BINS, shown));
  const outline = { days: shown, n: N_DAY, probs: PROBS };
  return {
    bins: STEP_BINS,
    heights,
    top: histTop(heights, outline, STEP_BINS),
    outline,
    markers: MEANS.map((m, z) => ({ z, value: m, dashed: true, tag: 'srednia' })),
    titles: [...ZONE_NAMES],
    ...extra,
  };
}

const firstU = (s: State): string => `u = ${p3(s.w.first[0])}`;

function answerLook(s: State): Look {
  const flags = dayFlags(s.w);
  const x = alarmDays(s.w);
  const tails = (z: number, v: number): boolean => outside(v, N_DAY, PROBS[z]);
  return {
    title: `Wczoraj na tle ${fmtInt(DAYS)} zwyczajnych dni`,
    legend: `kalendarz: dzień poza ±${SDK} odchylenia pomarańczowy · słupki pomarańczowe: poza ±${SDK} odchylenia`,
    counter: `dni z alarmem: ${fmtInt(x)} z ${D}`,
    caption: `Kalendarz u góry: ${fmtInt(DAYS)} dni ze zwyczajnym losowaniem. Kreski z liczbą: wczorajszy dzień. Pomarańczowe: wyniki dalej niż ${fmtInt(SD_K)} odchylenia od średniej.`,
    machine: { bar: false, pointer: null, flights: [], buckets: YESTERDAY, bucketColors: YESTERDAY.map((_, z) => (OUT_YESTERDAY.includes(z) ? 'orange' : undefined)), bucketNote: 'wczoraj' },
    calendar: { flags, shown: DAYS },
    hist: daysHist(s, DAYS, {
      orange: tails,
      markers: YESTERDAY.map((y, z) => ({ z, value: y, text: fmtInt(y), tag: 'wczoraj' })),
      titles: ZONE_NAMES.map((n, z) => `${n}: ${signed2(Z_SHOWN[z])}`),
      titleColors: ZONE_NAMES.map((_, z) => (OUT_YESTERDAY.includes(z) ? 'orange' : undefined)),
    }),
    scatter: null,
    queues: null,
    footer: `oś pozioma: starty w strefie w dniu (${AX}) · w tytule: wczoraj, odległość w odchyleniach`,
  };
}

function buildLook(s: State): Look {
  const d1 = day1(s);
  const base = { calendar: null, hist: null, scatter: null, queues: null } as const;
  switch (s.phase) {
    case 'pytanie':
      return {
        ...base,
        title: `Wczoraj: ${startow(N_DAY)} w pięciu strefach`,
        legend: LEGEND_MACHINE,
        caption: 'Pasek: każdy z sześciu odcinków to jeden punkt startu; dwa odcinki należą do Holu. Kubełki: wczorajsze liczby startów.',
        machine: { bar: true, pointer: null, flights: [], buckets: YESTERDAY, bucketNote: 'wczoraj' },
      };
    case 'maszyna':
      return {
        ...base,
        title: `Dzień 1: ${startow(N_DAY)}`,
        legend: LEGEND_MACHINE,
        caption: `Wskaźnik: pierwsza liczba u z generatora i odcinek, w który wpadła. Kubełki: starty w strefach w dniu 1.`,
        machine: { bar: true, pointer: { u: s.w.first[0], text: firstU(s) }, flights: [], buckets: d1, bucketNote: 'dzień 1' },
      };
    case 'strefy':
      return {
        ...base,
        title: `${dni(DAYS)} po ${startow(N_DAY)}`,
        legend: LEGEND_MACHINE,
        caption: 'Klocki: dni z tego losowania. Obrys: rozkład dwumianowy dla każdej strefy osobno. Kreska przerywana: średnia ze wzoru.',
        machine: { bar: true, pointer: null, flights: [], buckets: lastDay(s), bucketNote: `dzień ${fmtInt(DAYS)}` },
        hist: daysHist(s, DAYS),
        footer: FOOTER,
      };
    case 'powiazanie': {
      const c = corrShown(s.w);
      return {
        ...base,
        title: `Hol kontra Arena: ${dni(DAYS)}`,
        legend: `kropka: jeden dzień, przesunięta losowo o najwyżej ${fmtFixed(JITTER, 1)}, żeby kropki nie stały na sobie`,
        caption: `Kropki: dni z tego losowania. Linia przerywana: średnia liczba startów w Arenie przy danym Holu, (${N} − Hol) × ${fmtFixed(ARENA_PART, 2)}.`,
        machine: { bar: true, pointer: null, flights: [], buckets: lastDay(s), bucketNote: `dzień ${fmtInt(DAYS)}` },
        scatter: {
          xs: zoneSeries(s.w.counts, HOL),
          ys: zoneSeries(s.w.counts, ARENA),
          jitter: s.jit,
          line: { n: N_DAY, a: ARENA_PART },
          notes: [`korelacja z danych: ${f2(c.r)}`, `ze wzoru: ${f2(CORR)}`, `linia: (${N} − Hol) × ${fmtFixed(ARENA_PART, 2)}`],
          xTitle: 'starty w Holu w dniu',
          yTitle: 'starty w Arenie w dniu',
        },
      };
    }
    case 'zestaw':
      return {
        ...base,
        title: `Mały zestaw: ${awatarow(SMALL_N)}`,
        legend: 'kubełki: zestaw, o który pytamy · na dole: różne kolejki, które dają ten sam zestaw',
        caption: `Każdy wiersz to jedna kolejka ${awatarow(SMALL_N)} (litera = strefa startu). Wszystkie dają ten sam zestaw w kubełkach.`,
        machine: { bar: true, pointer: null, flights: [], buckets: SMALL, bucketNote: 'zestaw' },
        queues: {
          list: orderings(SMALL, SMALL_ARR_SHOWN).filter((_, i) => i % Math.floor(SMALL_ARR_SHOWN / PERMS_SHOWN) === 0).slice(0, PERMS_SHOWN),
          head: `${fmtInt(PERMS_SHOWN)} z ${fmtInt(SMALL_ARR_SHOWN)} kolejek dających ten zestaw`,
          key: ZONE_NAMES.map((n, z) => `${LETTERS[z]} — ${n}`).join(', '),
        },
      };
    default:
      return answerLook(s);
  }
}

function view(s: State): SceneSpec {
  return sceneOf(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

const FIRST_END = 0.4;
const FLY = 0.06;
const launch = (i: number): number => FIRST_END + ((0.93 - FIRST_END) * (i - 1)) / (N_DAY - 2);

/** Krok 1: pierwszy start powoli (wskaźnik spada, kulka leci), potem pozostałe starty dnia szybko. */
function machineFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const w = next.w;
  const drop = phaseOf(t, 0, 0.12);
  const flights = [];
  let landed = 0;
  if (t < 0.34) {
    const f = phaseOf(t, 0.14, 0.34);
    if (f > 0) flights.push({ key: 0, u: w.first[0], f: ease(f) });
  } else landed = 1;
  let launched = 1;
  for (let i = 1; i < w.n; i++) {
    const f = (t - launch(i)) / FLY;
    if (f <= 0) break;
    launched++;
    if (f >= 1) landed++;
    else flights.push({ key: i, u: w.first[i], f });
  }
  return sceneOf({
    ...base,
    counter: `start ${fmtInt(t < FIRST_END ? 1 : launched)} z ${N}`,
    machine: { ...base.machine, pointer: { u: w.first[0], text: firstU(next), drop }, flights, buckets: firstCounts(w, landed) },
    caption: 'Generator daje liczbę u; odcinek, w który wpada, wybiera punkt startu, a punkt — strefę.',
  });
}

/** Krok 2: dni wpadają do histogramów, skala i obrys rosną razem z liczbą dni. */
function daysFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  const q = phaseOf(t, 0, 0.85);
  const shown = Math.max(1, Math.round(1 + (DAYS - 1) * q * q));
  const hist = daysHist(next, shown);
  hist.outline = { ...hist.outline!, opacity: phaseOf(t, 0.3, 0.8) };
  return sceneOf({ ...base, counter: `dzień ${fmtInt(shown)} z ${D}`, machine: { ...base.machine, buckets: dayVector(next.w.counts, shown - 1), bucketNote: `dzień ${fmtInt(shown)}` }, hist });
}

const answerCache = new WeakMap<State, ReturnType<typeof histActors>>();
/** Krok 5: kalendarz zapala się dzień po dniu; histogramy liczone raz. */
function calendarFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = look(next);
  let h = answerCache.get(next);
  if (!h) answerCache.set(next, (h = histActors(STEP_BOXES, base.hist!)));
  const shown = Math.round(DAYS * phaseOf(t, 0, 0.9));
  return sceneOf({ ...base, histCache: h, calendar: { flags: base.calendar!.flags, shown }, counter: `dni z alarmem: ${fmtInt(alarmDays(next.w, shown))} z ${fmtInt(shown)}` });
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictLink: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_LINK,
  title: 'Hol i Arena w tym samym dniu',
  prompt: '**W dniu, w którym Hol ma dużo startów, co dzieje się z liczbą startów w Arenie?**',
  input: {
    type: 'choice',
    options: [
      { id: 'wiecej', text: 'Arena też ma więcej' },
      { id: 'bez', text: 'Bez związku — to różne punkty startu' },
      { id: 'mniej', text: 'Arena ma zwykle mniej' },
    ],
  },
  hints: [
    'Ile startów jest razem w jednym dniu? Czy ta liczba może się zmienić?',
    'Suma wszystkich stref jest stała. Jeśli Hol dostał więcej, skąd wzięły się te starty?',
    `Suma = ${N}. Hol z ${fmtInt(HOL_EX)} startami zostawia ${N} − ${fmtInt(HOL_EX)} = ${fmtInt(N_DAY - HOL_EX)} startów na cztery pozostałe strefy, a Arenie przypada średnio ${fmtFixed(ARENA_PART, 2)} z nich: ${fmtInt(N_DAY - HOL_EX)} × ${fmtFixed(ARENA_PART, 2)} = ${fmtFixed((N_DAY - HOL_EX) * ARENA_PART, 1)} zamiast ${fmtInt(MEANS[ARENA])}. W dniach z dużym Holem Arena ma więc zwykle mniej.`,
  ],
  explanation: `Suma stref jest stała (${N}), więc nadmiar w Holu musi zabraknąć gdzie indziej. Każdy pojedynczy start jest niezależny od innych, ale liczby w strefach — nie: korelacja Holu i Areny ze wzoru wynosi ${f2(CORR)}.`,
  reveal(answer, state) {
    const s = state as State;
    const c = corrShown(s.w);
    const truthText = `mniej: korelacja ze wzoru ${f2(CORR)}, w tych ${fmtInt(DAYS)} dniach ${f2(c.r)}`;
    const data = ` Chmura na dole opada: w tych ${fmtInt(DAYS)} dniach korelacja wyszła ${f2(c.r)}.`;
    if (answer === 'mniej') return { truthText, verdict: 'trafione', comment: `Trafione. Suma stref jest stała, więc dodatkowe starty w Holu zabierają miejsce innym strefom.${data}` };
    if (answer === 'bez')
      return { truthText, verdict: 'daleko', comment: `Każdy start z osobna nie zależy od innych — to prawda. Ale liczby w strefach są związane sumą: jeśli Hol dostał więcej z ${startow(N_DAY)}, na resztę zostało mniej. Związek jest słaby, ale zawsze ujemny.${data}` };
    return { truthText, verdict: 'daleko', comment: `Tak bywa, gdy w dniu przychodzi więcej graczy w ogóle — ale tu liczba startów jest stała (${N}). Więcej w Holu znaczy mniej dla innych stref.${data}` };
  },
  samples: { correct: 'mniej', wrong: 'bez' },
};

// ───────────────────────────── kroki ─────────────────────────────

const zoneList = (xs: number[]): string => ZONE_NAMES.map((n, z) => `${n} ${fmtInt(xs[z])}`).join(', ');

const steps: Array<Step<State>> = [
  {
    id: 'maszyna',
    title: 'Maszyna: jeden start, potem dzień',
    what: (s) => {
      const u = s.w.first[0];
      const pt = pointOf(u);
      const z = POINT_ZONE[pt];
      return `Generator daje liczbę u od 0 do 1, każda wartość równie prawdopodobna. Pasek jest pocięty na ${fmtInt(N_POINTS)} równych odcinków, po jednym na punkt startu; ${fmtInt(POINTS_IN[HOL])} odcinki Holu leżą obok siebie. Pierwszy awatar: ${firstU(s)} wpada w odcinek ${fmtInt(pt + 1)}, więc startuje w strefie ${ZONE_NAMES[z]}. Potem szybko reszta dnia. Po ${fmtCountCase(N_DAY, 'starcie', 'startach')}: ${zoneList(day1(s))}.\n\nJedno takie losowanie — jedna kategoria z kilku o ustalonych szansach — to [[rozkład kategoryczny]] (categorical distribution). Rozkład zero-jedynkowy z lekcji 3.1 to jego przypadek z dwiema kategoriami. Pięć liczb startów po n losowaniach, wszystkie razem, ma [[rozkład wielomianowy]] (multinomial distribution).`;
    },
    why: (s) => {
      const h = day1(s)[HOL];
      return `Pytanie dotyczy pięciu liczb naraz, a nie jednej. Rozkład wielomianowy opisuje cały zestaw: ile startów w każdej strefie i to, że razem zawsze dają ${N}. W dniu 1 Hol dostał ${startow(h)}, czyli ${fmtPct(h / N_DAY, 1)} startów, przy szansie ${fmtInt(POINTS_IN[HOL])} na ${fmtInt(N_POINTS)}. Z jednego dnia nie widać, jak bardzo liczby pływają — w następnym kroku puścimy ${fmtInt(DAYS)} dni.`;
    },
    formulas: (s) => {
      const h = day1(s)[HOL];
      return [
        { result: term('szansa Holu', PROBS[HOL], P_TEXT[HOL], zoneTag(HOL)), expr: [term('punkty startu w Holu', POINTS_IN[HOL], fmtInt(POINTS_IN[HOL])), '/', term('wszystkie punkty startu', N_POINTS, fmtInt(N_POINTS))] },
        { result: term('szansa każdej innej strefy', PROBS[OTHER], P_TEXT[OTHER]), expr: [term('punkty startu w strefie', POINTS_IN[OTHER], fmtInt(POINTS_IN[OTHER])), '/', term('wszystkie punkty startu', N_POINTS, fmtInt(N_POINTS))] },
        { result: term('odsetek Holu w dniu 1', h / N_DAY, p4(h / N_DAY), zoneTag(HOL)), expr: [term('starty w Holu w dniu 1', h, fmtInt(h), zoneTag(HOL)), '/', term('wszystkie starty dnia', N_DAY, N)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'maszyna' }),
    animate: { duration: 11, frame: machineFrame, lead: 'Generator losuje pierwszą liczbę u. Patrz, w który odcinek paska wpadnie — potem szybko reszta dnia.' },
  },
  {
    id: 'strefy',
    title: 'Każda strefa osobno jest dwumianowa',
    what: (s) => {
      const st = zoneStats(s.w.counts);
      return `Puszczamy ${fmtInt(DAYS)} dni po ${startow(N_DAY)}. Na dole pięć histogramów: ile dni miało daną liczbę startów w strefie. Patrząc na jedną strefę, start w niej to sukces, a start gdziekolwiek indziej to porażka. Liczba startów w jednej strefie ma więc [[rozkład dwumianowy]] z lekcji 3.2, z n = ${N}. Obrys to słupki dwumianowe, kreska przerywana — średnia ze wzoru.\n\nśrednia w strefie = n × szansa strefy: Hol ${N} × ${P_TEXT[HOL]} = ${fmtInt(MEANS[HOL])}, każda inna ${N} × ${P_TEXT[OTHER]} = ${fmtInt(MEANS[OTHER])}. [[wariancja|Wariancja]] = n × szansa × (1 − szansa): Hol ${N} × ${P_TEXT[HOL]} × ${Q_TEXT[HOL]} = ${f2(VAR_SHOWN[HOL])}, inne ${N} × ${P_TEXT[OTHER]} × ${Q_TEXT[OTHER]} = ${f2(VAR_SHOWN[OTHER])}. Odchylenie standardowe to pierwiastek z wariancji: ${f2(SDS[HOL])} i ${f2(SDS[OTHER])}.\n\nW tych ${fmtInt(DAYS)} dniach: Hol średnio ${f2(st[HOL].mean)} (odchylenie ${f2(st[HOL].sd)}), Arena ${f2(st[ARENA].mean)} (odchylenie ${f2(st[ARENA].sd)}).`;
    },
    why: () =>
      `Każda strefa z osobna zachowuje się jak w lekcji 3.2: garb wokół n × szansa, szerokość z n × szansa × (1 − szansa). Hol ma większą szansę, więc jego garb stoi dalej w prawo i jest szerszy (odchylenie ${f2(SDS[HOL])} kontra ${f2(SDS[OTHER])}). Klocki trzymają się obrysu, choć nie co do klocka. Pięć histogramów obok siebie to jednak nie wszystko: nie pokazują, jak liczby w strefach zachowują się względem siebie. To w następnym kroku.`,
    formulas: () =>
      [HOL, OTHER].flatMap((z): LiveFormula[] => {
        const who = z === HOL ? 'Hol' : 'każda inna strefa';
        return [
          { result: term(`średnia — ${who}`, MEANS[z], fmtInt(MEANS[z]), 'srednia'), expr: [term('starty w dniu n', N_DAY, N), '×', term('szansa strefy', round(PROBS[z], 4), P_TEXT[z])] },
          { result: term(`odchylenie standardowe — ${who}`, SDS[z], f2(SDS[z]), zoneTag(z)), expr: ['pierwiastek z (', term('n', N_DAY, N), '×', term('szansa strefy', round(PROBS[z], 4), P_TEXT[z]), '×', term('(1 − szansa)', round(1 - PROBS[z], 4), Q_TEXT[z]), ')'] },
        ];
      }),
    apply: (s) => ({ ...s, phase: 'strefy' }),
    animate: { duration: 8, frame: daysFrame, lead: `Puszczamy ${fmtInt(DAYS)} dni po ${startow(N_DAY)}; każdy dzień dokłada po jednym klocku do każdego z pięciu histogramów.` },
  },
  {
    id: 'powiazanie',
    title: 'Strefy są powiązane',
    predict: predictLink,
    what: (s) => {
      const c = corrShown(s.w);
      return `Na dole każdy z ${fmtInt(DAYS)} dni to jedna kropka: starty w Holu (oś pozioma) kontra starty w Arenie (oś pionowa). Liczby są całkowite, więc kropki stałyby jedna na drugiej — dlatego każdą przesuwamy losowo o najwyżej ${fmtFixed(JITTER, 1)} w każdą stronę. Chmura opada: dni z dużym Holem mają zwykle mniejszą Arenę.\n\nPowód: suma wszystkich stref = ${N}. Gdy Hol ma h startów, na cztery pozostałe strefy zostaje ${N} − h, a Arenie przypada z tego średnio taka część: szansa Areny / (1 − szansa Holu) = ${P_TEXT[ARENA]} / ${Q_TEXT[HOL]} = ${fmtFixed(ARENA_PART, 2)}. Przy Holu ${fmtInt(HOL_EX)}: ${fmtInt(N_DAY - HOL_EX)} × ${fmtFixed(ARENA_PART, 2)} = ${fmtFixed((N_DAY - HOL_EX) * ARENA_PART, 1)} zamiast ${fmtInt(MEANS[ARENA])}. Linia przerywana to właśnie (${N} − h) × ${fmtFixed(ARENA_PART, 2)}.\n\n[[korelacja|Korelacja]] liczby startów w Holu i w Arenie ze wzoru: ${f2(CORR)}. W tych ${fmtInt(DAYS)} dniach: ${f2(c.r)}.`;
    },
    why: () =>
      `Liczby w kategoriach nie są niezależne: nadmiar w jednej to niedobór w innych, bo suma jest stała. Dzień z dużym Holem i małą Areną to więc jedno zjawisko, nie dwa. Związek jest słaby (korelacja ${f2(CORR)}), ale zawsze ujemny; [[kowariancja]] ze wzoru = −n × szansa Holu × szansa Areny = −${N} × ${P_TEXT[HOL]} × ${P_TEXT[ARENA]} = ${f2(COV_SHOWN)}. Opis zestawu pięciu liczb to więc pięć średnich, pięć odchyleń i te ujemne związki. W następnym kroku policzymy szansę całego zestawu naraz.`,
    formulas: (s) => {
      const c = corrShown(s.w);
      return [
        {
          result: term('korelacja Hol–Arena ze wzoru', CORR, f2(CORR), 'korelacja'),
          expr: ['−', 'pierwiastek z (', term('iloczyn szans Holu i Areny', CORR_NUM, p4(CORR_NUM)), '/', term('iloczyn (1 − szansa) dla Holu i Areny', CORR_DEN, p4(CORR_DEN)), ')'],
        },
        {
          result: term(`korelacja Hol–Arena w tych ${fmtInt(DAYS)} dniach`, c.r, f2(c.r), 'dane'),
          expr: [term('kowariancja z danych', c.cov, f2(c.cov)), '/', '(', term('odchylenie Holu', c.sdH, f2(c.sdH), zoneTag(HOL)), '×', term('odchylenie Areny', c.sdA, f2(c.sdA), zoneTag(ARENA)), ')'],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'powiazanie' }),
  },
  {
    id: 'zestaw',
    title: 'Szansa całego zestawu (małe n)',
    what: () =>
      `Bierzemy mały zestaw: ${awatarow(SMALL_N)}. Jaka jest szansa, że dokładnie ${fmtInt(SMALL[HOL])} wystartują w Holu, a w każdej z pozostałych stref po ${fmtInt(SMALL[OTHER])}? Taki zestaw może przyjść w różnej kolejności: starty w Holu mogą stać na początku kolejki, na końcu albo między innymi. Na dole ${fmtInt(PERMS_SHOWN)} z ${fmtInt(SMALL_ARR_SHOWN)} takich kolejek.\n\nliczba ułożeń = ${fmtInt(SMALL_N)} [[silnia]] / (iloczyn silni liczb w strefach) = ${fmtInt(SMALL_FACT)} / ${fmtInt(SMALL_DEN)} = ${fmtInt(SMALL_ARR_SHOWN)}. To [[liczba kombinacji]] z lekcji 2.8 w wersji dla kilku kategorii. Każda kolejka ma tę samą szansę: szansa Holu do potęgi ${fmtInt(SMALL[HOL])} × szansa innej strefy do potęgi ${fmtInt(SMALL_N - SMALL[HOL])} = ${p5(POW_HOL)} × ${p7(POW_REST)} = ${p7(ONE_QUEUE)}. szansa zestawu = ${fmtInt(SMALL_ARR_SHOWN)} × ${p7(ONE_QUEUE)} = ${p3(SMALL_SHOWN)}.`,
    why: () =>
      `Wzór na szansę całego zestawu istnieje: liczba ułożeń × iloczyn szans. Przy ${fmtCountCase(N_DAY, 'starcie', 'startach')} każdy konkretny zestaw jest jednak rzadki: nawet najbardziej prawdopodobny (${MODE.map(fmtInt).join(', ')}) ma szansę ${p7(P_MODE)}, a wczorajszy ${p7(P_YESTERDAY_SET)}. Taka liczba nic nie mówi, bo każdy zestaw ma maleńką szansę. Dlatego w praktyce patrzymy na odchylenia z kroku ${krok('strefy')} — i tak odpowiemy na pytanie w następnym kroku.`,
    formulas: () => [
      { result: term('liczba ułożeń', SMALL_ARR_SHOWN, fmtInt(SMALL_ARR_SHOWN), 'kolejka'), expr: [term(`${fmtInt(SMALL_N)} silnia`, SMALL_FACT, fmtInt(SMALL_FACT)), '/', term('iloczyn silni liczb w strefach', SMALL_DEN, fmtInt(SMALL_DEN))] },
      { result: term('szansa jednej kolejki', ONE_QUEUE, p7(ONE_QUEUE)), expr: [term(`szansa Holu do potęgi ${fmtInt(SMALL[HOL])}`, POW_HOL, p5(POW_HOL)), '×', term(`szansa innej strefy do potęgi ${fmtInt(SMALL_N - SMALL[HOL])}`, POW_REST, p7(POW_REST))] },
      { result: term('szansa zestawu', SMALL_ARR_SHOWN * ONE_QUEUE, p3(SMALL_SHOWN)), expr: [term('liczba ułożeń', SMALL_ARR_SHOWN, fmtInt(SMALL_ARR_SHOWN), 'kolejka'), '×', term('szansa jednej kolejki', ONE_QUEUE, p7(ONE_QUEUE))] },
    ],
    apply: (s) => ({ ...s, phase: 'zestaw' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s) => {
      const x = alarmDays(s.w);
      const per = ZONE_NAMES.map((n, z) => `${n} (${fmtInt(YESTERDAY[z])} − ${fmtInt(MEANS[z])}) / ${fmtFixed(SD3[z], 3)} = ${signed2(Z_SHOWN[z])}`);
      const outNames = OUT_YESTERDAY.map((z) => ZONE_NAMES[z]);
      const outText = outNames.length === 0 ? `Żadna strefa nie wychodzi poza ±${SDK}.` : `Poza ±${SDK} ${verbFor(outNames.length, 'wychodzi', 'wychodzą', 'wychodzi')} tylko: ${fmtList(outNames)} — kubełek i tytuł są pomarańczowe.`;
      return `Wczorajsze liczby porównujemy z rozkładem: odległość w odchyleniach = (wczoraj − średnia) / odchylenie. ${per.join('; ')}. ${outText} Szansa, że Hol dostanie ${fmtInt(YESTERDAY[HOL])} lub więcej startów, gdy losowanie działa dobrze: 1 − ${p4(BELOW_HOL)} = ${p3(1 - BELOW_HOL)} (ok. ${fmtPct(P_HOL_YESTERDAY, 1)}).\n\nAle patrzymy na pięć stref naraz. Kalendarz u góry to ${fmtInt(DAYS)} dni ze zwyczajnym losowaniem z kroku ${krok('strefy')}: komórka pomarańczowa = dzień, w którym któraś strefa wyszła poza ±${SDK} odchylenia. Takich dni: ${fmtInt(x)} z ${D}, czyli ${p3(x / DAYS)}. Ze wzoru: ${p3(P_ANY_OUT)}.`;
    },
    why: () =>
      `Jedna wybrana strefa wychodzi poza ±${SDK} odchylenia w ok. ${fmtPct(P_OUT_ZONE[HOL], 0)} zwyczajnych dni (Hol ${p3(P_OUT_ZONE[HOL])}, każda inna ${p3(P_OUT_ZONE[OTHER])}). Stref jest jednak pięć, więc szansa, że wyjdzie którakolwiek, rośnie do ${fmtPct(P_ANY_OUT, 0)}: średnio 1 dzień na ${fmtInt(Math.round(1 / P_ANY_OUT))} wygląda „podejrzanie”, choć wszystko działa. Wniosek: jeden dzień z Holem ${signed2(Z_SHOWN[HOL])} odchylenia to słaby sygnał. Zanim uznamy losowanie punktu startu za zepsute, sprawdźmy kilka kolejnych dni albo zróbmy jeden test dla wszystkich stref naraz — test zgodności chi-kwadrat (lekcja 8.E1; kontrola samplera — lekcja 5.23). Ta sama pułapka wielu porównań wraca w lekcji 7.8.`,
    formulas: (s) => {
      const x = alarmDays(s.w);
      return [
        { result: term('odległość Holu w odchyleniach', Z_SHOWN[HOL], signed2(Z_SHOWN[HOL]), zoneTag(HOL)), expr: ['(', term('wczoraj w Holu', YESTERDAY[HOL], fmtInt(YESTERDAY[HOL]), 'wczoraj'), '−', term('średnia', MEANS[HOL], fmtInt(MEANS[HOL]), 'srednia'), ')', '/', term('odchylenie', SD3[HOL], fmtFixed(SD3[HOL], 3))] },
        { result: term(`szansa co najmniej ${fmtInt(YESTERDAY[HOL])} startów w Holu`, 1 - BELOW_HOL, p3(1 - BELOW_HOL), 'ogon'), expr: ['1', '−', term(`szansa co najwyżej ${fmtInt(YESTERDAY[HOL] - 1)} (dwumianowy)`, BELOW_HOL, p4(BELOW_HOL))] },
        { result: term(`szansa dnia z którąkolwiek strefą poza ±${SDK} — ze wzoru`, 1 - P_ANY_IN, p3(1 - P_ANY_IN), 'alarm'), expr: ['1', '−', term('szansa, że wszystkie strefy są w paśmie', P_ANY_IN, p4(P_ANY_IN))], note: 'Rachunek dokładny: Hol dwumianowy, a reszta startów dzieli się na cztery strefy.' },
        { result: term(`odsetek takich dni w tych ${fmtInt(DAYS)} dniach`, x / DAYS, p3(x / DAYS), 'alarm'), expr: [term('dni z alarmem', x, fmtInt(x), 'alarm'), '/', term('wszystkie dni', DAYS, D)] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
    animate: { duration: 7, frame: calendarFrame, lead: `Kalendarz: ${fmtInt(DAYS)} zwyczajnych dni po kolei. Komórka zapala się na pomarańczowo, gdy któraś strefa wyjdzie poza ±${SDK} odchylenia.` },
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    what: () =>
      'Telemetria: strefa startu, wybór trybu gry, klasa sprzętu w próbie sesji, platforma, kategoria błędu w logu. Rozpoznanie: stała liczba losowań n (startów, sesji, zgłoszeń), każde trafia do dokładnie jednej kategorii, szanse kategorii są stałe, a losowania od siebie niezależne. Wtedy liczby w kategoriach mają rozkład wielomianowy: każda osobno jest dwumianowa, a razem są związane sumą.',
    why: () =>
      `Pokrewne: rozkład zero-jedynkowy i kategoryczny opisują jedno losowanie (dwie albo kilka kategorii); dwumianowy — dwie kategorie albo jedną kategorię kontra resztę (krok ${krok('strefy')}). Gdy samo n jest losowe z rozkładu Poissona (lekcja 3.5), liczby w strefach stają się niezależne i znika ujemny związek z kroku ${krok('powiazanie')}. Liczby z oczekiwanymi porównuje test chi-kwadrat zgodności (lekcja 8.E1). Na pytanie z początku: spodziewamy się w Holu ${fmtInt(MEANS[HOL])} ± ${f2(SDS[HOL])}, w każdej innej strefie ${fmtInt(MEANS[OTHER])} ± ${f2(SDS[OTHER])}; wczorajsze ${fmtInt(YESTERDAY[HOL])} w Holu to rzadkość dla jednej strefy, ale przy pięciu strefach jakaś strefa wychodzi poza ±${SDK} odchylenia średnio raz na ${dni(Math.round(1 / P_ANY_OUT))}.`,
    formulas: () =>
      [HOL, OTHER].flatMap((z): LiveFormula[] => {
        const who = z === HOL ? 'Holu' : 'każdej innej strefy';
        const sd = round(SDS[z], 2);
        return (['−', '+'] as const).map((op) => ({
          result: term(`${op === '−' ? 'dolny' : 'górny'} brzeg pasma ${who}`, op === '−' ? MEANS[z] - SD_K * sd : MEANS[z] + SD_K * sd, f2(op === '−' ? MEANS[z] - SD_K * sd : MEANS[z] + SD_K * sd), zoneTag(z)),
          expr: [term('średnia', MEANS[z], fmtInt(MEANS[z]), 'srednia'), op, term('próg w odchyleniach', SD_K, SDK), '×', term('odchylenie', sd, f2(sd))],
        }));
      }),
    apply: (s) => ({ ...s, phase: 'gdzie' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.7: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const WORDS: Record<number, [string, string]> = { 2: ['Dwa', 'dwa'], 6: ['Sześć', 'sześciu'] };
function slownie(n: number, i: 0 | 1): string {
  const w = WORDS[n];
  if (!w) throw new Error(`Lekcja 3.7: brak zapisu słownego liczby ${n}`);
  return w[i];
}

const lesson: Lesson<State> = {
  id: '3.7',
  title: `${slownie(N_POINTS, 0)} punktów startu — ile awatarów trafi do każdej strefy?`,
  part: 3,
  level: 'pogłębienie',
  requires: ['3.2'],
  defaultSeed: DEFAULT_SEED,
  question: `Awatar startuje w losowym z ${slownie(N_POINTS, 1)} punktów startu: ${slownie(POINTS_IN[HOL], 1)} leżą w Holu, po jednym w Galerii, na Tarasie, w Warsztacie i w Arenie. Wczoraj było ${startow(N_DAY)}: ${zoneList(YESTERDAY)}. Hol miał o ${fmtInt(YESTERDAY[HOL] - MEANS[HOL])} startów więcej, niż wynika z szans. Ile startów można się spodziewać w każdej strefie i jak bardzo liczby mogą „pływać”, zanim zaczniemy podejrzewać losowanie punktu startu?`,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
