/**
 * LEKCJA 3.2 „Dwumianowy" — deska Galtona: kulka = dzień, rząd kołków = sesja, koszyk = liczba awarii.
 *
 * Układ plików: model.ts (stałe, maszyna, rachunki), scene.ts (obraz), lesson.ts (stan, kroki, animacje),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe wyniki sesji (0/1, dzień po dniu) + ustawienia suwaków z kroków, które je wystawiają.
 * Liczby awarii dni, stosy w koszykach i wszystko, co widać, liczone z tych wyników.
 */
import { phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DAYS,
  DEFAULT_SEED,
  EX,
  K_ALARM,
  MONTH_DAYS,
  N0,
  N_QUARTER,
  N_SLIDER,
  P0,
  P_SLIDER,
  SLOW_DAYS,
  STEP_ORDER,
  STREAM_DAYS,
  atLeast,
  binTotals,
  dataStats,
  dayCounts,
  drawSessions,
  paths,
  pmf,
  shareSd,
  slownie,
  stepNo,
  sumDigits,
  theoryMean,
  theoryModes,
  theorySd,
  theoryVar,
  topBins,
  stackIndex,
  type StepId,
} from './model';
import { awarii, awariami, awariiD, boardScene, dni, sesji, stackUnit, term, type BoardLook, type ViewMode } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Wyniki sesji: DAYS × N0 zer i jedynek (1 = awaria). */
  flags: Uint8Array;
  /** Suwaki kroku 5 (poza nim N0 i P0). */
  n: number;
  p: number;
  /** Widok deski (przełącznik w krokach 3 i 9). */
  view: ViewMode;
}

export const PREDICT_PEAK = '3.2-p-najwiecej';
export const PREDICT_QUARTER = '3.2-p-sesje';

/** Najwyższy słupek przy n = 20, p = 0,15 (koszyk 3) i przykładowe ścieżki do niego (krok 4). */
export const K_PEAK = theoryModes(N0, P0)[0];
const EXAMPLE_PATHS = 4;

function setup(env: Env): State {
  return { phase: 'pytanie', flags: drawSessions(env, DAYS, N0, P0, STREAM_DAYS), n: N0, p: P0, view: 'przod' };
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const sliderN = (env: Env): number => Math.round(Math.min(N_SLIDER.max, Math.max(N_SLIDER.min, num(env.params.n, N0))));
const sliderP = (env: Env): number => Math.round(Math.min(P_SLIDER.max, Math.max(P_SLIDER.min, num(env.params.p, P0))) * 100) / 100;
const viewParam = (env: Env): ViewMode => (env.params.widok === 'gora' ? 'gora' : 'przod');

interface Derived {
  counts: number[];
  stack: number[];
  unit: number;
}
const cache = new WeakMap<Uint8Array, Derived>();
/** Liczby awarii dni, numery w stosach i skala wysokości — liczone raz na tablicę wyników. */
export function derived(flags: Uint8Array): Derived {
  let d = cache.get(flags);
  if (!d) {
    const counts = dayCounts(flags, N0);
    const top = Math.max(...binTotals(counts, N0));
    d = { counts, stack: stackIndex(counts), unit: stackUnit(top, DAYS * pmf(K_PEAK, N0, P0)) };
    cache.set(flags, d);
  }
  return d;
}

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const kulek = (n: number): string => fmtCount(n, 'kulka', 'kulki', 'kulek');
const odbic = (n: number): string => fmtCount(n, 'odbicie', 'odbicia', 'odbić');
const razy = (n: number): string => fmtCount(n, 'raz', 'razy', 'razy');

// ───────────────────────────── stałe rachunki (bez losowania) ─────────────────────────────

const MEAN0 = theoryMean(N0, P0);
const VAR1 = P0 * (1 - P0);
const VAR0 = theoryVar(N0, P0);
const SD0 = theorySd(N0, P0);
const TAIL0 = atLeast(K_ALARM, N0, P0);
const TAIL_TERMS = Array.from({ length: N0 - K_ALARM + 1 }, (_, i) => pmf(K_ALARM + i, N0, P0));
/** Pokazujemy pierwsze słupki ogona osobno, resztę jednym składnikiem. */
const TAIL_SHOWN = 3;
const TAIL_PARTS = [...TAIL_TERMS.slice(0, TAIL_SHOWN), TAIL_TERMS.slice(TAIL_SHOWN).reduce((a, b) => a + b, 0)];
const TAIL_DIGITS = sumDigits(TAIL_PARTS, 3);
/** Krok 8 i zadania: szansa ogona do pokazania i „raz na ile dni". */
const TAIL4 = fmtFixed(TAIL0, 4);
const ONE_IN = Math.round(1 / TAIL0);

// ───────────────────────────── obraz ─────────────────────────────

function look(s: State): BoardLook {
  const d = derived(s.flags);
  const base = { n: N0, p: P0, counts: d.counts, stack: d.stack, unit: d.unit, top: 0, pegs: true };
  const full = { ...base, shown: DAYS, outlineDays: DAYS };
  const title = `deska: ${fmtInt(N0)} rzędów kołków, ${dni(DAYS)}`;
  switch (s.phase) {
    case 'pytanie':
      return { ...base, shown: 0, title: `deska: ${fmtInt(N0)} rzędów kołków = ${sesji(N0)} dnia`, caption: 'Deska Galtona: każdy rząd kołków to jedna sesja z dziennej próby. Koszyki u dołu: liczba awarii w dniu.' };
    case 'dzien':
      return { ...base, shown: 1, counter: `awarie: ${fmtInt(d.counts[0])}`, dayLabel: `dzień ${fmtInt(1)}`, title: `dzień ${fmtInt(1)}: ${sesji(N0)}`, caption: 'Kulka pierwszego dnia leży w koszyku równym liczbie sesji z awarią.' };
    case 'dziesiec':
      return { ...base, shown: SLOW_DAYS, dayLabel: `${dni(SLOW_DAYS)}`, title: `pierwsze ${dni(SLOW_DAYS)}`, caption: 'Każda kulka to jeden dzień. Stosy w koszykach to liczba dni z daną liczbą awarii.' };
    case 'dwiescie':
      return { ...full, top: s.view === 'gora' ? 1 : 0, title, caption: s.view === 'gora' ? 'Widok z góry: każdy rząd to jeden dzień, kulka leży w kolumnie liczby awarii.' : 'Stosy: dane z kolejnych dni. Obrys: liczba dni ze wzoru dwumianowego.' };
    case 'slupek':
      return { ...full, bin: K_PEAK, title, caption: `Linie na desce: ${fmtInt(EXAMPLE_PATHS)} z ${fmtInt(paths(N0, K_PEAK))} ścieżek do koszyka ${fmtInt(K_PEAK)}. Każda ma tę samą szansę.` };
    case 'ksztalt': {
      const unit = stackUnit(0, DAYS * pmf(theoryModes(s.n, s.p)[0], s.n, s.p));
      return { ...base, n: s.n, p: s.p, unit, pegs: s.n === N0, shown: 0, theoryOnly: true, outlineDays: DAYS, title: `wzór: n = ${fmtInt(s.n)}, p = ${fmtNum(s.p)}`, caption: `Słupki ze wzoru dla n = ${fmtInt(s.n)} i p = ${fmtNum(s.p)}: oczekiwana liczba dni z ${fmtInt(DAYS)} w każdym koszyku.` };
    }
    case 'srednia':
      return { ...full, meanMarks: true, title, caption: 'Pionowa kreska: średnia ze wzoru. Przerywany odcinek: średnia ± odchylenie.' };
    case 'odsetek':
      return { ...full, shares: [K_PEAK, K_ALARM], title, caption: `Ta sama deska w odsetkach: koszyk k to odsetek k / ${fmtInt(N0)} awarii w próbie.` };
    case 'odpowiedz':
      return { ...full, orangeFrom: K_ALARM, title, caption: `Pomarańczowe kulki: dni z co najmniej ${awariami(K_ALARM)}.` };
    default:
      return { ...full, orangeFrom: K_ALARM, top: s.view === 'gora' ? 1 : 0, title, caption: 'Deska, obrys ze wzoru i dni z co najmniej tyloma awariami co w pytaniu.' };
  }
}

function view(s: State): SceneSpec {
  return boardScene(look(s));
}

// ───────────────────────────── animacje ─────────────────────────────

/** Ile pierwszych rzędów kulka już minęła przy postępie s (do licznika awarii). */
function rightsAt(flags: ArrayLike<number>, day: number, s: number): number {
  const passed = Math.min(N0, Math.max(0, Math.floor((s / 0.85) * (N0 + 1)) - 1));
  let r = 0;
  for (let i = 0; i < passed; i++) r += flags[day * N0 + i];
  return r;
}

function dayFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const L = look(next);
  return boardScene({ ...L, shown: 0, flight: { day: 0, flags: next.flags, s: t }, counter: `awarie: ${fmtInt(rightsAt(next.flags, 0, t))}` });
}

function tenFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const L = look(next);
  const flights = SLOW_DAYS - 1;
  const u = Math.min(flights - 1e-9, t * flights);
  const i = Math.floor(u);
  const day = 1 + i;
  return boardScene({ ...L, shown: day, flight: { day, flags: next.flags, s: u - i }, counter: `awarie: ${fmtInt(rightsAt(next.flags, day, u - i))}`, dayLabel: `dzień ${fmtInt(day + 1)} z ${fmtInt(SLOW_DAYS)}` });
}

function manyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const L = look(next);
  const grow = phase(t, 0, 0.55);
  const shown = SLOW_DAYS + Math.round((DAYS - SLOW_DAYS) * grow);
  // na chwilę z góry: obrót w [0,62; 0,74], powrót w [0,88; 1] (chyba że przełącznik każe zostać)
  const up = phase(t, 0.62, 0.74);
  const down = next.view === 'gora' ? 0 : phase(t, 0.88, 1);
  return boardScene({ ...L, shown, top: up - down, outlineOpacity: phase(t, 0.45, 0.6) });
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictPeak: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PEAK,
  title: 'najwięcej kulek',
  prompt: `Puścimy ${dni(SLOW_DAYS)}. Każdego dnia kulka odbija się w prawo tylko przy sesji z awarią, a awaria zdarza się w ${fmtPct(P0)} sesji.\n\n**W którym koszyku wyląduje najwięcej kulek?**`,
  input: { type: 'number', min: 0, max: N0, step: 1, format: (v) => `koszyk ${fmtInt(v)}` },
  hints: [
    'Ile razy w ciągu dnia kulka odbija się w prawo? Tyle, ile było sesji z awarią.',
    `Awaria zdarza się w ${fmtPct(P0)} sesji. Ile to awarii na ${sesji(N0)}?`,
    `Średnio ${fmtInt(N0)} × ${fmtNum(P0)} = ${odbic(MEAN0)} w prawo. Najwięcej kulek zbierze koszyk przy tej liczbie, a nie środek deski.`,
  ],
  explanation: `Kulka odbija się w prawo tylko przy awarii, a ta zdarza się rzadko. Średnio wychodzi ${fmtInt(N0)} × ${fmtNum(P0)} = ${odbic(MEAN0)} w prawo, więc kulki zbierają się przy lewej stronie deski.`,
  reveal(answer, state) {
    const s = state as State;
    const totals = binTotals(derived(s.flags).counts, N0, SLOW_DAYS);
    const top = topBins(totals);
    const g = Math.round(Number(answer));
    const where = top.length === 1 ? `koszyk ${fmtInt(top[0])} (${kulek(totals[top[0]])})` : `koszyki ${fmtList(top.map(fmtInt))} (po ${kulek(totals[top[0]])})`;
    const truthText = `w tym losowaniu: ${where}; ze wzoru najwyższy słupek nad koszykiem ${fmtInt(K_PEAK)}`;
    const inData = top.includes(g);
    if (g === K_PEAK) {
      const extra = inData ? '' : ` W tych ${fmtInt(SLOW_DAYS)} dniach los przesunął szczyt — przy tak małej liczbie dni to normalne.`;
      return { truthText, verdict: 'trafione', comment: `Trafione: średnio ${fmtInt(N0)} × ${fmtNum(P0)} = ${awarii(MEAN0)} dziennie, więc tam zbiera się najwięcej kulek.${extra}` };
    }
    if (g === N0 / 2) {
      return { truthText, verdict: 'daleko', comment: `Koszyk ${fmtInt(g)} to środek deski. Zwykła deska Galtona odbija kulkę w prawo z szansą ${fmtNum(0.5)} i wtedy środek wygrywa. Tu w prawo odbija tylko awaria, z szansą ${fmtNum(P0)}, więc kulki trzymają się lewej strony.` };
    }
    if (inData) return { truthText, verdict: 'blisko', comment: `W tym losowaniu tak wyszło, ale to los. Ze wzoru najwyższy jest jednak słupek nad koszykiem ${fmtInt(K_PEAK)} — przy ${fmtInt(DAYS)} dniach zobaczysz go wyraźnie.` };
    const verdict = Math.abs(g - K_PEAK) <= 1 ? 'blisko' : 'daleko';
    return { truthText, verdict, comment: `Typ ${g > K_PEAK ? 'za wysoki' : 'za niski'}. Kulka odbija się w prawo przy każdej awarii, a średnio jest ich ${fmtInt(N0)} × ${fmtNum(P0)} = ${fmtNum(MEAN0)} na dzień.` };
  },
  samples: { correct: K_PEAK, wrong: N0 / 2 },
};

const SHARE_SD0 = shareSd(N0, P0);
/** Ile razy więcej sesji daje połowę rozrzutu. */
const Q = N_QUARTER / N0;
const SHARE_TARGET = SHARE_SD0 / Math.sqrt(Q);

const predictQuarter: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_QUARTER,
  title: 'ile sesji na dzień',
  prompt: `Odsetek awarii w dziennej próbie ${sesji(N0)} skacze z dnia na dzień o ok. ${fmtNum(Math.round(SHARE_SD0 * 100))} punktów procentowych.\n\n**Ile sesji dziennie trzeba sprawdzać, żeby ten rozrzut spadł do ${fmtNum(Math.round(SHARE_TARGET * 100))} punktów?**`,
  input: { type: 'number', min: 1, max: 2000, step: 1, format: (v) => sesji(v) },
  hints: [
    'Więcej sesji to mniejszy rozrzut odsetka. Pytanie, czy rozrzut maleje tak samo szybko, jak rośnie liczba sesji.',
    'Odchylenie odsetka = pierwiastek z (p × (1 − p) / n). Liczba sesji siedzi pod pierwiastkiem.',
    `Żeby pierwiastek zmalał o połowę, to, co pod nim, musi zmaleć ${krotnie(Q)}. Czyli n musi wzrosnąć ${krotnie(Q)}: ${fmtInt(N0)} × ${fmtInt(Q)}.`,
  ],
  explanation: `Liczba sesji stoi pod pierwiastkiem, więc połowa rozrzutu kosztuje ${krotnie(Q)} więcej sesji: ${fmtInt(N0)} × ${fmtInt(Q)} = ${fmtInt(N_QUARTER)}.`,
  reveal(answer) {
    const g = Math.round(Number(answer));
    const truthText = `${sesji(N_QUARTER)} (odchylenie odsetka ≈ ${fmtFixed(shareSd(N_QUARTER, P0), 3)})`;
    const at = g >= 1 ? `Przy ${fmtInt(g)} odchylenie odsetka = pierwiastek z (${fmtFixed(VAR1, 4)} / ${fmtInt(g)}) ≈ ${fmtFixed(shareSd(g, P0), 3)}.` : '';
    if (Math.abs(g - N_QUARTER) <= 4) return { truthText, verdict: 'trafione', comment: `Trafione. ${at} ${cap(krotnie(Q))} więcej sesji daje ${krotnie(Math.sqrt(Q))} mniejszy rozrzut.` };
    if (g === 2 * N0) return { truthText, verdict: 'daleko', comment: `${at} ${cap(krotnie(2))} więcej sesji zmniejsza rozrzut tylko ${krotnie(Math.SQRT2)}, bo liczba sesji stoi pod pierwiastkiem. To lejek z lekcji 2.1.` };
    const verdict = g >= N_QUARTER / 2 && g <= N_QUARTER * 2 ? 'blisko' : 'daleko';
    return { truthText, verdict, comment: `${at} Rozrzut maleje jak 1 / pierwiastek z liczby sesji.` };
  },
  samples: { correct: N_QUARTER, wrong: 2 * N0 },
};

// ───────────────────────────── wzory ─────────────────────────────

function meanSdFormulas(): LiveFormula[] {
  return [
    { result: term('średnia liczba awarii', MEAN0, fmtNum(MEAN0, 2), 'srednia'), expr: [term('liczba sesji n', N0, fmtInt(N0)), '×', term('szansa awarii p', P0, fmtNum(P0))] },
    { result: term('wariancja jednej sesji', VAR1, fmtFixed(VAR1, 4)), expr: [term('p', P0, fmtFixed(P0, 2)), '×', term('(1 − p)', 1 - P0, fmtFixed(1 - P0, 2))] },
    { result: term('wariancja liczby awarii', VAR0, fmtFixed(VAR0, 2), 'rozrzut'), expr: [term('liczba sesji n', N0, fmtInt(N0)), '×', term('wariancja jednej sesji', VAR1, fmtFixed(VAR1, 4))] },
    { result: term('odchylenie liczby awarii', SD0, fmtFixed(SD0, 2), 'rozrzut'), expr: ['pierwiastek z (', term('wariancja liczby awarii', VAR0, fmtFixed(VAR0, 2), 'rozrzut'), ')'] },
  ];
}

function dataFormulas(s: State): LiveFormula[] {
  const st = dataStats(derived(s.flags).counts);
  return [{ result: term(`średnia z ${dni(DAYS)} w danych`, st.mean, fmtFixed(st.mean, 3), 'kulki'), expr: [term('suma awarii ze wszystkich dni', st.sum, fmtInt(st.sum)), '/', term('liczba dni', DAYS, fmtInt(DAYS))] }];
}

function tailFormula(): LiveFormula {
  const d = TAIL_DIGITS;
  const expr: LiveFormula['expr'] = [];
  TAIL_PARTS.forEach((x, i) => {
    if (i > 0) expr.push('+');
    const label = i < TAIL_SHOWN ? `słupek ${fmtInt(K_ALARM + i)}` : `słupki od ${fmtInt(K_ALARM + TAIL_SHOWN)} do ${fmtInt(N0)} razem`;
    expr.push(term(label, x, fmtFixed(x, d), 'ogon'));
  });
  const sum = TAIL_PARTS.reduce((a, b) => a + b, 0);
  return { result: term(`szansa co najmniej ${awariiD(K_ALARM)}`, sum, fmtFixed(sum, d), 'ogon'), expr };
}

const tailCount = (s: State): number => derived(s.flags).counts.filter((k) => k >= K_ALARM).length;

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'dzien',
    title: 'Maszyna: jeden dzień',
    what: (s) => {
      const k = derived(s.flags).counts[0];
      return `Kulka to jeden dzień kontroli. Spada przez ${fmtInt(N0)} rzędów kołków, a każdy rząd to jedna sesja z próby. Sesja z awarią (szansa ${fmtNum(P0)}, maszyna z lekcji 3.1) odbija kulkę w prawo i kołek błyska na pomarańczowo. Sesja bez awarii odbija ją w lewo, a kołek błyska na niebiesko.\n\nPierwszego dnia kulka odbiła się w prawo ${razy(k)}, więc ląduje w koszyku ${fmtInt(k)}. Reguła: koszyk = liczba odbić w prawo = liczba sesji z awarią.`;
    },
    why: () =>
      `Wynik dnia to suma ${fmtInt(N0)} kolumn zero-jedynkowych z lekcji 3.1: każda sesja dokłada 1 albo 0. Kolejność odbić nie ma znaczenia, liczy się tylko, ile było w prawo. Teraz puścimy kolejne dni i zobaczymy, gdzie się zbierają.`,
    formulas: (s) => {
      const k = derived(s.flags).counts[0];
      return [
        {
          result: term('koszyk dnia = sesje z awarią', k, fmtInt(k), 'awaria'),
          expr: [term('liczba sesji', N0, fmtInt(N0)), '−', term('sesje bez awarii (odbicia w lewo)', N0 - k, fmtInt(N0 - k), 'bez')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dzien', n: N0, p: P0, view: 'przod' }),
    animate: { duration: 5, frame: dayFrame, lead: 'Kulka spada przez kołki. Każdy rząd to jedna sesja: awaria odbija w prawo, jej brak w lewo.' },
  },
  {
    id: 'dziesiec',
    title: `${dni(SLOW_DAYS)} powoli`,
    predict: predictPeak,
    what: (s) => {
      const c = derived(s.flags).counts.slice(0, SLOW_DAYS);
      const totals = binTotals(c, N0);
      const top = topBins(totals);
      const where = top.length === 1 ? `w koszyku ${fmtInt(top[0])} (${kulek(totals[top[0]])})` : `w koszykach ${fmtList(top.map(fmtInt))} (po ${kulek(totals[top[0]])})`;
      return `Puszczamy kolejne dni, aż w koszykach leży ${kulek(SLOW_DAYS)}. Liczby awarii dzień po dniu: ${c.map(fmtInt).join(', ')}. Najwięcej kulek leży ${where}.`;
    },
    why: (s) => {
      const c = derived(s.flags).counts.slice(0, SLOW_DAYS);
      const max = Math.max(...c);
      return `Przy szansie ${fmtNum(P0)} awarie są rzadkie, więc kulki trzymają się lewej strony deski. Koszyk ${fmtInt(N0 / 2)}, środek deski, wymagałby awarii w połowie sesji. Najwięcej awarii w jednym dniu: ${fmtInt(max)}.\n\n${fmtInt(SLOW_DAYS)} dni to za mało, żeby zobaczyć kształt. W następnym kroku puścimy ich ${fmtInt(DAYS)}.`;
    },
    formulas: (s) => {
      const st = dataStats(derived(s.flags).counts.slice(0, SLOW_DAYS));
      return [{ result: term(`średnia z ${dni(SLOW_DAYS)}`, st.mean, fmtNum(st.mean, 2), 'kulki'), expr: [term('suma awarii', st.sum, fmtInt(st.sum)), '/', term('liczba dni', SLOW_DAYS, fmtInt(SLOW_DAYS))] }];
    },
    apply: (s) => ({ ...s, phase: 'dziesiec', n: N0, p: P0, view: 'przod' }),
    animate: { duration: 9, frame: tenFrame, lead: () => `Puszczamy kolejne dni, jeden po drugim, aż będzie ich ${fmtInt(SLOW_DAYS)}.` },
  },
  {
    id: 'dwiescie',
    title: `${dni(DAYS)} szybko`,
    what: (s) => {
      const d = derived(s.flags);
      const totals = binTotals(d.counts, N0);
      const top = topBins(totals);
      return `Puszczamy pozostałe ${dni(DAYS - SLOW_DAYS)}; kulki od razu wskakują do koszyków. Najwyższy stos stoi nad ${top.length === 1 ? `koszykiem ${fmtInt(top[0])}` : `koszykami ${fmtList(top.map(fmtInt))}`}. Obrys pokazuje, ile dni powinno trafić do każdego koszyka według wzoru: liczba dni × szansa koszyka. Ma szczyt nad koszykiem ${fmtInt(K_PEAK)}, w prawo opada powoli, w lewo szybko.\n\nPrzełącznik widoku pod kartą obraca deskę. Z góry każdy rząd głębi to jeden dzień, a kulka leży w kolumnie swojej liczby awarii.`;
    },
    why: () =>
      `Liczba sukcesów w n niezależnych powtórzeniach, każde z tą samą szansą p, ma [[rozkład dwumianowy]] (binomial distribution). Tu [[sukces]] to awaria, n = ${fmtInt(N0)} sesji, p = ${fmtNum(P0)}. Stosy z danych trzymają się obrysu ze wzoru, ale nie co do kulki, bo to losowanie.\n\nZ góry dni z wieloma awariami są rozsiane bez porządku: każdy dzień losowano osobno. W następnym kroku policzymy wysokość jednego słupka obrysu.`,
    formulas: (s) => {
      const d = derived(s.flags);
      const inBin = binTotals(d.counts, N0)[K_PEAK];
      const h = Math.round(pmf(K_PEAK, N0, P0) * 1000) / 1000;
      return [
        {
          result: term(`oczekiwana liczba dni w koszyku ${fmtInt(K_PEAK)}`, DAYS * h, fmtNum(DAYS * h, 1), 'wzor'),
          expr: [term('liczba dni', DAYS, fmtInt(DAYS)), '×', term(`szansa koszyka ${fmtInt(K_PEAK)} (krok ${krok('slupek')})`, h, fmtFixed(h, 3), 'wzor')],
          note: `W tym losowaniu w koszyku ${fmtInt(K_PEAK)} leży ${kulek(inBin)}.`,
        },
      ];
    },
    controls: ['widok'],
    apply: (s, env) => ({ ...s, phase: 'dwiescie', n: N0, p: P0, view: viewParam(env) }),
    animate: { duration: 7, frame: manyFrame, lead: () => `Puszczamy pozostałe ${dni(DAYS - SLOW_DAYS)} naraz, a potem na chwilę patrzymy na deskę z góry.` },
  },
  {
    id: 'slupek',
    title: 'Wysokość jednego słupka',
    what: () => {
      const k = K_PEAK;
      return `Liczymy wysokość słupka nad koszykiem ${fmtInt(k)} bez symulacji. Każda ścieżka do niego to ${razy(k)} w prawo i ${razy(N0 - k)} w lewo, w dowolnej kolejności. Sesje są niezależne, więc szanse mnożymy: jedna ścieżka ma szansę ${fmtNum(P0)} do potęgi ${fmtInt(k)} × ${fmtNum(1 - P0)} do potęgi ${fmtInt(N0 - k)}. Na desce widać ${fmtInt(EXAMPLE_PATHS)} takie ścieżki, każda z tą samą szansą.\n\nIle jest ścieżek? Tyle, na ile sposobów da się wybrać ${fmtInt(k)} sesje z awarią spośród ${fmtInt(N0)}: to [[liczba kombinacji]] z lekcji 2.8, ${fmtInt(paths(N0, k))}.\n\nszansa dokładnie k awarii = liczba ścieżek do koszyka k × p do potęgi k × (1 − p) do potęgi (n − k).`;
    },
    why: () => {
      const v = pmf(K_PEAK, N0, P0);
      return `Słupek to suma szans wszystkich ścieżek do koszyka, a skoro są równe — liczba ścieżek razy szansa jednej. Wyszło ${fmtFixed(v, 3)}: tyle wynosi szansa, że w losowym dniu będą dokładnie ${awarii(K_PEAK)}. Obrys to ten sam rachunek dla każdego koszyka, pomnożony przez ${fmtInt(DAYS)} dni.\n\nSłupki da się więc policzyć bez żadnej symulacji. W następnym kroku zmienimy n i p, żeby zobaczyć, jak zmienia się cały kształt.`;
    },
    formulas: () => {
      const k = K_PEAK;
      const pk = P0 ** k;
      const qk = (1 - P0) ** (N0 - k);
      const c = paths(N0, k);
      const num: number[] = Array.from({ length: k }, (_, i) => N0 - i);
      const den: number[] = Array.from({ length: k }, (_, i) => k - i);
      const exprPaths: LiveFormula['expr'] = ['('];
      num.forEach((x, i) => exprPaths.push(...(i > 0 ? ['×'] : []), term(i === 0 ? 'n' : `(n − ${fmtInt(i)})`, x, fmtInt(x))));
      exprPaths.push(')', '/', '(');
      den.forEach((x, i) => exprPaths.push(...(i > 0 ? ['×'] : []), term(i === 0 ? 'k' : `(k − ${fmtInt(i)})`, x, fmtInt(x))));
      exprPaths.push(')');
      const qText = fmtFixed(qk, 4);
      const shownQ = Number(qText.replace(',', '.'));
      return [
        { result: term(`liczba ścieżek do koszyka ${fmtInt(k)}`, c, fmtInt(c), 'sciezki'), expr: exprPaths },
        {
          result: term(`szansa dokładnie ${awariiD(k)}`, c * pk * shownQ, fmtFixed(c * pk * shownQ, 3), 'kosz'),
          expr: [
            term('liczba ścieżek', c, fmtInt(c), 'sciezki'),
            '×',
            term(`${fmtNum(P0)} do potęgi ${fmtInt(k)}`, pk, fmtFixed(pk, 6)),
            '×',
            term(`${fmtNum(1 - P0)} do potęgi ${fmtInt(N0 - k)}`, shownQ, qText),
          ],
          note: `Wynik ze wzoru bez zaokrągleń: ${fmtFixed(pmf(k, N0, P0), 4)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'slupek', n: N0, p: P0, view: 'przod' }),
  },
  {
    id: 'ksztalt',
    title: 'Kształt i parametry',
    what: (s) => {
      const modes = theoryModes(s.n, s.p);
      const top = modes.length === 1 ? `nad koszykiem ${fmtInt(modes[0])}` : `nad koszykami ${fmtList(modes.map(fmtInt))}`;
      let shape: string;
      if (s.p === 0 || s.p === 1) shape = `wszystkie dni trafiają do jednego koszyka (${fmtInt(s.p === 0 ? 0 : s.n)}), bo wynik jest pewny`;
      else {
        const skew = (1 - 2 * s.p) / theorySd(s.n, s.p);
        shape = Math.abs(skew) < 0.05 ? 'słupki są prawie symetryczne' : skew > 0 ? 'dłuższy ogon ciągnie się w prawo' : 'dłuższy ogon ciągnie się w lewo';
        shape += `, najwyższy słupek stoi ${top}`;
      }
      return `Suwaki pod kartą zmieniają n (liczbę sesji w dniu) i p (szansę awarii). Teraz n = ${fmtInt(s.n)}, p = ${fmtNum(s.p)}: ${shape}.\n\nSprawdź trzy ustawienia: p = ${fmtNum(0.5)} — słupki symetryczne wokół środka; małe p — słupki przy lewej krawędzi i ogon w prawo; duże n — kształt coraz bardziej przypomina dzwon.`;
    },
    why: () =>
      `Rozkład dwumianowy to rodzina rozkładów: każda para n i p wybiera jeden z nich. Ma więc dwa [[parametr|parametry]], a nie jeden jak rozkład zero-jedynkowy z lekcji 3.1. Przy dużym n kształt zbliża się do dzwonu (lekcje 3.9 i 3.19), ale przy n = ${fmtInt(N0)} i p = ${fmtNum(P0)} jest wyraźnie [[skośność|skośny]] — to wróci w pułapce o dzwonie. W następnym kroku policzymy środek i szerokość słupków.`,
    formulas: (s) => [
      { result: term('średnia liczba sukcesów', theoryMean(s.n, s.p), fmtNum(theoryMean(s.n, s.p), 2), 'wzor'), expr: [term('n', s.n, fmtInt(s.n)), '×', term('p', s.p, fmtNum(s.p))] },
    ],
    controls: ['n', 'p'],
    apply: (s, env) => ({ ...s, phase: 'ksztalt', n: sliderN(env), p: sliderP(env), view: 'przod' }),
  },
  {
    id: 'srednia',
    title: 'Średnia i rozrzut słownie',
    what: (s) => {
      const st = dataStats(derived(s.flags).counts);
      return `Liczymy z dwóch wzorów słownych.\n\nśrednia liczba awarii = n × p = ${fmtInt(N0)} × ${fmtNum(P0)} = ${fmtNum(MEAN0, 2)}.\n\nodchylenie = pierwiastek z (n × p × (1 − p)) = pierwiastek z (${fmtInt(N0)} × ${fmtNum(P0)} × ${fmtNum(1 - P0)}) = pierwiastek z ${fmtNum(VAR0, 2)} ≈ ${fmtFixed(SD0, 2)}.\n\nNa desce: pionowa kreska w średniej i przerywany odcinek od średniej − odchylenie do średniej + odchylenie. W danych z ${dni(DAYS)} średnia wyszła ${fmtFixed(st.mean, 3)}, a odchylenie ${fmtFixed(st.sd, 3)}.`;
    },
    why: () =>
      `Dzień to ${fmtInt(N0)} kolumn 0/1. Średnie się dodają: każda sesja daje średnio ${fmtNum(P0)}, razem ${fmtInt(N0)} × ${fmtNum(P0)} = ${fmtNum(MEAN0, 2)}. [[wariancja sumy|Wariancje]] też się dodają, bo sesje są niezależne (lekcja 2.10): każda daje ${fmtFixed(P0, 2)} × ${fmtFixed(1 - P0, 2)} = ${fmtFixed(VAR1, 4)}, razem ${fmtInt(N0)} × ${fmtFixed(VAR1, 4)} = ${fmtFixed(VAR0, 2)}.\n\nTypowy dzień to więc ${fmtNum(MEAN0, 2)} ± ${fmtFixed(SD0, 2)} awarii. W następnym kroku przeliczymy to na odsetek.`,
    formulas: (s) => [...meanSdFormulas(), ...dataFormulas(s)],
    apply: (s) => ({ ...s, phase: 'srednia', n: N0, p: P0, view: 'przod' }),
  },
  {
    id: 'odsetek',
    title: 'Odsetek w próbie',
    predict: predictQuarter,
    what: () =>
      `Dzielimy liczbę awarii przez ${fmtInt(N0)}: odsetek = liczba awarii / ${fmtInt(N0)}. Dzień z pytania: ${fmtInt(K_ALARM)} / ${fmtInt(N0)} = ${fmtFixed(K_ALARM / N0, 2)}. Średnia odsetka = ${fmtNum(MEAN0, 2)} / ${fmtInt(N0)} = ${fmtFixed(MEAN0 / N0, 2)}, czyli tyle, ile p.\n\nRozrzut: odchylenie odsetka = pierwiastek z (p × (1 − p) / n) = pierwiastek z (${fmtFixed(VAR1, 4)} / ${fmtInt(N0)}) ≈ ${fmtFixed(SHARE_SD0, 3)}, czyli ok. ${fmtNum(Math.round(SHARE_SD0 * 100))} punktów procentowych. To ta sama liczba, którą lekcje 2.1 i 3.1 nazywały typowym rozrzutem częstości. Przy ${fmtInt(N_QUARTER)} sesjach: pierwiastek z (${fmtFixed(VAR1, 4)} / ${fmtInt(N_QUARTER)}) ≈ ${fmtFixed(shareSd(N_QUARTER, P0), 3)}.`,
    why: () => {
      const z = (K_ALARM / N0 - P0) / SHARE_SD0;
      return `Odsetek z ${sesji(N0)} skacze o kilka punktów w obie strony bez żadnej przyczyny. ${fmtPct(K_ALARM / N0)} leży ${fmtNum(z, 1)} odchylenia nad średnią — to dużo bliżej ${fmtPct(P0)}, niż sugeruje „${krotnie(K_ALARM / N0 / P0)} więcej”. Żeby rozrzut zmalał o połowę, trzeba ${krotnie(N_QUARTER / N0)} więcej sesji, bo liczba sesji stoi pod pierwiastkiem (lejek z lekcji 2.1). Ta miara wróci w lekcji 6.2. W następnym kroku odpowiemy na pytanie lekcji.`;
    },
    formulas: () => [
      { result: term('odsetek w dniu z pytania', K_ALARM / N0, fmtFixed(K_ALARM / N0, 2), 'odsetek'), expr: [term('liczba awarii', K_ALARM, fmtInt(K_ALARM)), '/', term('liczba sesji', N0, fmtInt(N0))] },
      { result: term('odchylenie odsetka', SHARE_SD0, fmtFixed(SHARE_SD0, 3), 'rozrzut'), expr: ['pierwiastek z (', term('p × (1 − p)', VAR1, fmtFixed(VAR1, 4)), '/', term('liczba sesji', N0, fmtInt(N0)), ')'] },
      { result: term(`odchylenie odsetka przy ${fmtInt(N_QUARTER)} sesjach`, shareSd(N_QUARTER, P0), fmtFixed(shareSd(N_QUARTER, P0), 3)), expr: ['pierwiastek z (', term('p × (1 − p)', VAR1, fmtFixed(VAR1, 4)), '/', term('liczba sesji', N_QUARTER, fmtInt(N_QUARTER)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 'odsetek', n: N0, p: P0, view: 'przod' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź na pytanie',
    what: (s) => {
      const x = tailCount(s);
      return `Koszyki od ${fmtInt(K_ALARM)} w górę są pomarańczowe. Sumujemy ich słupki: szansa co najmniej ${fmtInt(K_ALARM)} awarii = suma słupków od ${fmtInt(K_ALARM)} do ${fmtInt(N0)} ≈ ${TAIL4}.\n\nZe wzoru na ${fmtInt(DAYS)} dni przypada średnio ${fmtInt(DAYS)} × ${TAIL4} = ${fmtNum(DAYS * Number(TAIL4.replace(',', '.')), 1)} takich dni. W tym losowaniu ${verbFor(x, 'był', 'były', 'było')} ${dni(x)} z ${fmtInt(DAYS)}.`;
    },
    why: () =>
      `Taki dzień zdarza się mniej więcej raz na ${fmtInt(ONE_IN)} dni, czyli ok. ${razy(Math.round(MONTH_DAYS * TAIL0))} w miesiącu, bez żadnej zmiany w grze. ${fmtInt(K_ALARM)} awarii na ${fmtInt(N0)} to dzień rzadki, ale zwyczajny: sam w sobie nie jest sygnałem. Sygnałem byłoby, gdyby takie dni przychodziły wyraźnie częściej niż raz na ${fmtInt(ONE_IN)} albo seriami. W następnym kroku: gdzie jeszcze działa ten rachunek.`,
    formulas: (s) => {
      const x = tailCount(s);
      return [
        tailFormula(),
        { result: term(`odsetek takich dni w danych`, x / DAYS, fmtFixed(x / DAYS, 3), 'ogon'), expr: [term(`dni z co najmniej ${awariami(K_ALARM)}`, x, fmtInt(x), 'ogon'), '/', term('liczba dni', DAYS, fmtInt(DAYS))] },
        { result: term('takie dni w miesiącu, średnio', MONTH_DAYS * Number(TAIL4.replace(',', '.')), fmtNum(MONTH_DAYS * Number(TAIL4.replace(',', '.')), 1)), expr: [term('dni w miesiącu', MONTH_DAYS, fmtInt(MONTH_DAYS)), '×', term(`szansa co najmniej ${awariiD(K_ALARM)}`, Number(TAIL4.replace(',', '.')), TAIL4, 'ogon')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', n: N0, p: P0, view: 'przod' }),
  },
  {
    id: 'gdzie',
    title: 'Gdzie, jak rozpoznać, pokrewne',
    what: () =>
      `Gdzie w telemetrii: liczba awarii w próbie n sesji, liczba sesji z FPS poniżej ${fmtInt(EX.fps)} wśród ${fmtInt(EX.fpsSessions)}, liczba użytkowników, którzy wrócili, spośród ${fmtInt(EX.newUsers)} nowych.\n\nJak rozpoznać: stała liczba powtórzeń n, każde powtórzenie kończy się tak albo nie, ta sama szansa p w każdym, powtórzenia niezależne. Sprawdzian w danych: odchylenie liczby sukcesów bliskie pierwiastkowi z (n × p × (1 − p)).`,
    why: () =>
      `Pokrewne rozkłady: zero-jedynkowy to dwumianowy z n = 1 (lekcja 3.1). Przy dużym n i małym p — Poissona (lekcja 3.5). Losowanie bez zwracania z małej puli — hipergeometryczny (lekcja 3.4). Przy dużym n — normalny (lekcja 3.9). Niepewność co do samego p — beta (lekcja 3.15). Przełącznik widoku pod kartą pozwala jeszcze raz obejrzeć dni z góry.`,
    formulas: (s) => {
      const st = dataStats(derived(s.flags).counts);
      return [
        { result: term('odchylenie z danych', st.sd, fmtFixed(st.sd, 3), 'kulki'), expr: ['pierwiastek z (', term(`wariancja liczby awarii z ${dni(DAYS)}`, st.sd * st.sd, fmtFixed(st.sd * st.sd, 4)), ')'], note: `Ze wzoru: ${fmtFixed(SD0, 3)}. Bliskie — sesje zachowują się jak niezależne powtórzenia.` },
      ];
    },
    controls: ['widok'],
    apply: (s, env) => ({ ...s, phase: 'gdzie', n: N0, p: P0, view: viewParam(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 3.2: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '3.2',
  title: `${cap(slownie(K_ALARM))} awarii na ${slownie(N0)} — przypadek czy sygnał?`,
  part: 3,
  level: 'rdzeń',
  requires: ['3.1'],
  defaultSeed: DEFAULT_SEED,
  question: () =>
    `Codziennie losujemy do ręcznej kontroli ${sesji(N0)} z Areny. Szansa awarii w sesji wynosi ${fmtPct(P0)}. Dziś w próbie ${verbFor(K_ALARM, 'była', 'były', 'było')} ${awarii(K_ALARM)}, czyli ${fmtPct(K_ALARM / N0)} — ${krotnie(K_ALARM / N0 / P0)} więcej niż zwykle. **Jak często zdarza się taki dzień, kiedy nic się nie zmieniło?**`,
  params: [
    {
      id: 'widok',
      label: 'Widok deski',
      kind: 'choice',
      default: 'przod',
      options: [
        { value: 'przod', label: 'z przodu' },
        { value: 'gora', label: 'z góry' },
      ],
    },
    { id: 'n', label: 'Liczba sesji w dniu n', kind: 'slider', default: N0, min: N_SLIDER.min, max: N_SLIDER.max, step: N_SLIDER.step, format: fmtInt },
    { id: 'p', label: 'Szansa awarii p', kind: 'slider', default: P0, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
