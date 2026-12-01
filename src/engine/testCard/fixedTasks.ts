/**
 * SZABLON KARTY TESTU — fabryki trzech zadań stałych (każda karta części 8 ma je wszystkie):
 *
 *   byHandTask          (stałe 1) liczbowe: policz miarę ręcznie na małym zbiorze; rozwiązanie dopełnione krokami z TestResult,
 *   findErrorTask       (stałe 2) znajdź błąd w notatce analityka (zwykle 4 zdania, 2 błędne); id i samples liczone same,
 *   breakAssumptionTask (stałe 3) manipulacja: złam założenie suwakiem o kilku ustawieniach i znajdź najmniejsze/największe
 *                       ustawienie, przy którym odsetek alarmów przekracza próg. Odsetki dla WSZYSTKICH ustawień liczy
 *                       funkcja autora `rates(env)` (wspólne liczby losowe) — raz na ziarno, zapamiętane.
 */
import type { TestResult } from '../../stats/htest';
import { fmtFixed, fmtInt, fmtPct } from '../format';
import type { BlockItem, Env, FindErrorTask, Hints, LabelItem, ManipulationTask, NumericTask, Readout, RichText } from '../types';
import { flatCamera } from './layout';
import { autoDigits } from './formulas';

// ───────────────────────────── stałe 1: policz ręcznie ─────────────────────────────

export interface ByHandOptions {
  id: string;
  title?: string;
  prompt: RichText;
  /** Wynik testu na danych zadania (ta sama funkcja z htest co w karcie). */
  result: TestResult;
  /** Odpowiedź (domyślnie result.statistic). */
  answer?: number;
  digits: number;
  tolerance: number;
  unit?: string;
  /** Rozwiązanie słowami (wzór → podstawienie → wynik). */
  solution: RichText[];
  /** Kroki rachunku z TestResult dopisane na końcu rozwiązania jako „nazwa = liczba”. */
  showSteps?: Array<{ key: string; label?: string; digits?: number }>;
  mistakes: Array<{ value: number; message: RichText; tolerance?: number }>;
  hints: Hints;
  explanation: RichText;
}

export function byHandTask(o: ByHandOptions): NumericTask {
  const answer = o.answer ?? o.result.statistic;
  const answerText = fmtFixed(answer, o.digits);
  const extra = (o.showSteps ?? []).map((s) => {
    const st = o.result.steps.find((x) => x.key === s.key);
    const v = st && typeof st.value === 'number' ? st.value : NaN;
    return `${s.label ?? st?.label ?? s.key} = ${fmtFixed(v, s.digits ?? autoDigits(v))}`;
  });
  const wrong = o.mistakes.length > 0 ? o.mistakes[0].value : answer + 10 * Math.max(o.tolerance, 0.01);
  const task: NumericTask = {
    kind: 'liczbowe',
    id: o.id,
    title: o.title ?? 'Policz miarę ręcznie',
    prompt: o.prompt,
    answer,
    tolerance: o.tolerance,
    answerText,
    mistakes: o.mistakes,
    solution: extra.length > 0 ? [...o.solution, `Rachunek: ${extra.join('; ')}.`] : o.solution,
    hints: o.hints,
    explanation: o.explanation,
    samples: { correct: answerText, wrong: fmtFixed(wrong, o.digits) },
  };
  if (o.unit !== undefined) task.unit = o.unit;
  return task;
}

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

export interface FindErrorOptions {
  id: string;
  title?: string;
  prompt?: RichText;
  context?: RichText;
  segments: Array<{ text: string; isError: boolean; why: RichText }>;
  correctReasoning: RichText;
  hints: Hints;
  explanation: RichText;
}

export function findErrorTask(o: FindErrorOptions): FindErrorTask {
  const segments = o.segments.map((s, i) => ({ id: `s${i + 1}`, ...s }));
  const errors = segments.filter((s) => s.isError).map((s) => s.id);
  const firstOk = segments.find((s) => !s.isError);
  if (errors.length === 0 || !firstOk) throw new Error(`Zadanie ${o.id}: notatka potrzebuje zdań błędnych i poprawnych.`);
  const task: FindErrorTask = {
    kind: 'znajdz-blad',
    id: o.id,
    title: o.title ?? 'Znajdź błąd w notatce',
    prompt: o.prompt ?? 'Zaznacz zdania notatki, które są błędne.',
    segments,
    correctReasoning: o.correctReasoning,
    hints: o.hints,
    explanation: o.explanation,
    samples: { correct: errors, wrong: [firstOk.id] },
  };
  if (o.context !== undefined) task.context = o.context;
  return task;
}

// ───────────────────────────── stałe 3: złam założenie ─────────────────────────────

export interface BreakAssumptionOptions {
  id: string;
  title?: string;
  prompt: RichText;
  intro?: RichText;
  param: { id: string; label: string; values: number[]; format(v: number): string; help?: string };
  /** Odsetek (0…1) dla KAŻDEGO ustawienia z `param.values`, w tej samej kolejności. Losowość tylko z env.rng. */
  rates(env: Env): number[];
  /** Próg odsetka (np. 0,07). Warunek: odsetek > próg. */
  threshold: number;
  /** Która wartość spełniająca warunek jest odpowiedzią. */
  pick: 'smallest' | 'largest';
  /** Wartość oczekiwana przy ziarnie domyślnym (do samples). */
  expected: number;
  /** Ile światów stoi za odsetkiem (do tekstów). */
  worlds: number;
  /** Nazwa odsetka, np. „fałszywe alarmy”. */
  rateName: string;
  /** Dodatkowe odczyty (np. „alarmy w jedną stronę”) — pokazane zawsze. */
  readouts?(value: number, env: Env): Readout[];
  hints: Hints;
  explanation: RichText;
}

interface BreakState {
  value: number;
  rates: number[];
}

export function breakAssumptionTask(o: BreakAssumptionOptions): ManipulationTask {
  const memo = new Map<number, number[]>();
  const ratesFor = (env: Env): number[] => {
    let r = memo.get(env.seed);
    if (!r) {
      r = o.rates(env);
      if (r.length !== o.param.values.length) throw new Error(`Zadanie ${o.id}: rates() zwraca ${r.length} odsetków przy ${o.param.values.length} ustawieniach.`);
      memo.set(env.seed, r);
    }
    return r;
  };
  const values = o.param.values;
  const valueOf = (env: Env): number => {
    const v = Number(env.params[o.param.id]);
    return values.includes(v) ? v : values[0];
  };
  const answerOf = (rates: number[]): number | null => {
    const ok = values.filter((_, i) => rates[i] > o.threshold);
    if (ok.length === 0) return null;
    return o.pick === 'smallest' ? Math.min(...ok) : Math.max(...ok);
  };
  const rateAt = (s: BreakState): number => s.rates[values.indexOf(s.value)];
  const cam = flatCamera(14, 9, [0, 0.6, 0]);
  const other = values.find((v) => v !== o.expected) ?? values[0];
  return {
    kind: 'manipulacja',
    id: o.id,
    title: o.title ?? 'Złam założenie',
    prompt: o.prompt,
    hints: o.hints,
    explanation: o.explanation,
    samples: { correct: { [o.param.id]: o.expected }, wrong: { [o.param.id]: other } },
    demo: {
      params: [{ id: o.param.id, label: o.param.label, kind: 'slider', default: values[0], values, format: o.param.format, ...(o.param.help ? { help: o.param.help } : {}) }],
      intro: o.intro ?? `Każde ustawienie to ${fmtInt(o.worlds)} światów na tych samych liczbach losowych; słupek pokazuje odsetek: ${o.rateName}.`,
      init: (env): BreakState => ({ value: valueOf(env), rates: ratesFor(env) }),
      view: (s: BreakState) => {
        const rate = rateAt(s);
        const scaleMax = Math.max(0.2, o.threshold * 3);
        const h = (v: number): number => (Math.min(v, scaleMax) / scaleMax) * 6;
        const base = -2.4;
        const bar: BlockItem = { key: 'bar', pos: [0, base + Math.max(h(rate), 0.001) / 2, 0], size: [3, Math.max(h(rate), 0.001), 0.1], color: rate > o.threshold ? 'orange' : 'blue' };
        const labels: LabelItem[] = [
          { key: 'rate', pos: [0, base + h(rate) + 0.5, 0], text: fmtPct(rate, 1), style: 'value', anchor: 'center' },
          { key: 'thr', pos: [3.4, base + h(o.threshold), 0], text: `próg ${fmtPct(o.threshold, 0)}`, style: 'muted', anchor: 'left' },
          { key: 'set', pos: [0, base - 0.6, 0], text: `${o.param.label}: ${o.param.format(s.value)}`, style: 'title', anchor: 'center', keepLit: true },
          { key: 'name', pos: [0, base + 7.2, 0], text: `${o.rateName} (${fmtInt(o.worlds)} światów)`, style: 'muted', anchor: 'center' },
        ];
        return {
          camera: cam,
          actors: [
            { kind: 'blocks', id: 'break-bar', shape: 'box', items: [bar] },
            { kind: 'lines', id: 'break-thr', series: [{ key: 'thr', points: [[-3, base + h(o.threshold), 0.1], [3.2, base + h(o.threshold), 0.1]], color: 'ink', dashed: true, width: 2 }] },
            { kind: 'labels', id: 'break-labels', items: labels },
          ],
          caption: `Odsetek przy ustawieniu „${o.param.format(s.value)}” na tle progu.`,
        };
      },
      readouts: (s: BreakState, env: Env) => [{ label: o.rateName, text: fmtPct(rateAt(s), 1), value: rateAt(s), strong: true }, ...(o.readouts?.(s.value, env) ?? [])],
    },
    check: (state: unknown) => {
      const s = state as BreakState;
      const rate = rateAt(s);
      const answer = answerOf(s.rates);
      const head = `Przy ustawieniu „${o.param.format(s.value)}”: ${fmtPct(rate, 1)} (próg ${fmtPct(o.threshold, 0)}) —`;
      if (rate <= o.threshold) return { ok: false, status: `${head} nie przekracza progu.` };
      if (answer === s.value) return { ok: true, status: `${head} powyżej progu i to ${o.pick === 'smallest' ? 'najmniejsze' : 'największe'} takie ustawienie.` };
      return { ok: false, status: `${head} powyżej progu, ale ${o.pick === 'smallest' ? 'mniejsze' : 'większe'} ustawienie też go przekracza.` };
    },
  };
}
