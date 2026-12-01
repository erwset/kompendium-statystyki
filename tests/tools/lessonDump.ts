/**
 * ZRZUT TEKSTÓW LEKCJI — wszystko, co zobaczy użytkownik, czystym tekstem w jednym zwartym pliku.
 *
 *   walkLesson(lekcja, ziarno)   — przejście lekcji jak w harnessie (kroki, piaskownica, pułapki, zadania,
 *                                  ściąga) i zebranie tekstów, scen, wzorów, odczytów, wyjątków i czasów;
 *   renderDump(lekcja, przebiegi, hasła) — plik .md dla recenzenta (pierwszy przebieg = ziarno domyślne,
 *                                  pozostałe tylko do sekcji „CO ZMIENIA ZIARNO").
 *
 * Narzędzie nie może się wywrócić na zepsutej lekcji: każda sekcja jest w try/catch, a wyjątek trafia
 * do `faults` (sito wypisuje go jako usterkę „wyjątek”). Uruchamia je tests/tools/check.test.ts.
 */
import { DEFAULT_SEED, defaultParams, makeEnv } from '../../src/engine/env';
import { fmtNum } from '../../src/engine/format';
import { formulaRepeatsResult, formulaTermTexts } from '../../src/engine/formula';
import { formatPredictAnswer } from '../../src/engine/predictInput';
import { predictRevealPosition } from '../../src/engine/stepsModel';
import { gradeManipulation, gradePredict } from '../../src/engine/tasks';
import type {
  CodeSnippet,
  Demo,
  Dyn,
  Env,
  GlossaryEntry,
  Lesson,
  LiveFormula,
  ManipulationTask,
  OverlaySpec,
  ParamDef,
  ParamValue,
  Params,
  PredictAnswer,
  PredictInput,
  PredictTask,
  Readout,
  SceneSpec,
  Task,
  TreeNode,
} from '../../src/engine/types';
import { paramExtremes } from '../engine/lessonHarness';
import { AREA } from '../engine/sceneChecks';

// ───────────────────────────── typy ─────────────────────────────

/**
 * Rodzaj tekstu — od niego zależy, które reguły sita go sprawdzają:
 * rich — zdania lekcji (znakowanie [[…]]), plain — inne napisy dla użytkownika (odczyty, tabele),
 * formula — wzór słowny z liczbami, label — podpisy na scenie, code — kod i TeX, meta — opis struktury.
 */
export type Kind = 'rich' | 'plain' | 'formula' | 'label' | 'code' | 'meta';
export interface Entry {
  /** Stały klucz (sekcja | etykieta | numer) — po nim porównujemy teksty z różnych ziaren. */
  key: string;
  sec: string;
  label: string;
  text: string;
  kind: Kind;
}
export type AreaName = keyof typeof AREA;
export interface SceneShot {
  where: string;
  area: AreaName;
  spec: SceneSpec;
}
export interface FormulaShot {
  where: string;
  formula: LiveFormula;
}
export interface ReadoutShot {
  where: string;
  readout: Readout;
}
export interface Fault {
  where: string;
  message: string;
}
export interface Timing {
  what: 'setup' | 'krok' | 'klatka' | 'suwak' | 'akcja' | 'porcja akcji';
  where: string;
  ms: number;
}
export interface Walk {
  seed: number;
  entries: Entry[];
  scenes: SceneShot[];
  formulas: FormulaShot[];
  readouts: ReadoutShot[];
  faults: Fault[];
  timings: Timing[];
  /** Czy setup i wszystkie kroki dały się policzyć (inaczej lekcji „nie da się przejść”). */
  stepsOk: boolean;
}
export interface WalkOptions {
  /** Tylko kroki i sceny przy ustawieniach domyślnych (bez skrajów suwaków, akcji, klatek, ściągi) — do przeglądu wielu ziaren. */
  light?: boolean;
}

/** Klatki animacji kroku sprawdzane na scenie (końce to obrazy kroków). */
export const FRAME_TS = [0.25, 0.5, 0.75];
/** Bezpiecznik akcji piaskownicy. */
const MAX_YIELDS = 200_000;

export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).split('\n')[0].slice(0, 300);
const now = (): number => globalThis.performance.now();
const resolve = <S, T>(v: Dyn<S, T>, s: S, env: Env): T => (typeof v === 'function' ? (v as (s: S, e: Env) => T)(s, env) : v);

// ───────────────────────────── zbieranie ─────────────────────────────

class Collector {
  entries: Entry[] = [];
  scenes: SceneShot[] = [];
  formulas: FormulaShot[] = [];
  readouts: ReadoutShot[] = [];
  faults: Fault[] = [];
  timings: Timing[] = [];
  sec = '';
  private counts = new Map<string, number>();

  section(name: string): void {
    this.sec = name;
  }

  /** Dopisuje tekst. `optional` — brak pola (undefined) pomijany; inaczej pokazany jako „(brak)”. */
  add(label: string, text: unknown, kind: Kind = 'rich', optional = false): void {
    if ((text === undefined || text === null) && optional) return;
    const t = typeof text === 'string' ? text : text === undefined || text === null ? '(brak)' : typeof text === 'function' ? '(funkcja w polu, które przyjmuje tylko tekst)' : String(text);
    const base = `${this.sec}|${label}`;
    const n = (this.counts.get(base) ?? 0) + 1;
    this.counts.set(base, n);
    this.entries.push({ key: `${base}|${n}`, sec: this.sec, label, text: t, kind });
  }

  guard<T>(what: string, fn: () => T): T | undefined {
    try {
      return fn();
    } catch (e) {
      this.faults.push({ where: `${this.sec} › ${what}`, message: errText(e) });
      return undefined;
    }
  }

  timed<T>(what: Timing['what'], where: string, fn: () => T): T {
    const t0 = now();
    try {
      return fn();
    } finally {
      this.timings.push({ what, where, ms: now() - t0 });
    }
  }
}

// ───────────────────────────── zapis drobnych rzeczy ─────────────────────────────

/** Wzór słowny: nazwy składników i liczby, tak jak stoją na ekranie. */
export function formulaParts(f: LiveFormula): { names: string; numbers: string } {
  const texts = formulaTermTexts(f.expr);
  let i = 0;
  const join = (xs: string[]): string => xs.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  const names = join(f.expr.map((t) => (typeof t === 'string' ? t : t.label)));
  const numbers = join(f.expr.map((t) => (typeof t === 'string' ? t : texts[i++])));
  return { names, numbers };
}

export function formulaLine(f: LiveFormula): string {
  const { names, numbers } = formulaParts(f);
  return formulaRepeatsResult(f) ? `${f.result.label} = ${names} = ${numbers}` : `${f.result.label} = ${names} = ${numbers} = ${f.result.text}`;
}

export function paramValueText(def: ParamDef, v: ParamValue): string {
  if (typeof v === 'boolean') return v ? 'wł.' : 'wył.';
  if (typeof v === 'number') return def.format ? def.format(v) : fmtNum(v, 6);
  return def.options?.find((o) => o.value === v)?.label ?? v;
}

function paramText(def: ParamDef): string {
  const f = (v: ParamValue): string => paramValueText(def, v);
  if (def.kind === 'slider') {
    const [lo, hi] = paramExtremes(def);
    const grid = def.values ? ` (wartości: ${def.values.map(f).join(', ')})` : def.step ? `, co ${fmtNum(def.step, 6)}` : '';
    return `„${def.label}” — suwak od ${f(lo)} do ${f(hi)}${grid}${def.scale === 'log' ? ', skala log.' : ''}; domyślnie ${f(def.default)}`;
  }
  if (def.kind === 'toggle') return `„${def.label}” — przełącznik; domyślnie ${f(def.default)}`;
  return `„${def.label}” — wybór: ${(def.options ?? []).map((o) => o.label).join(' / ')}; domyślnie ${f(def.default)}`;
}

function inputText(input: PredictInput): string {
  if (input.type === 'choice') return input.options.map((o, i) => `${String.fromCharCode(97 + i)}) ${o.text}`).join(' | ');
  const f = (v: number | undefined): string => (v === undefined ? '…' : input.format ? input.format(v) : fmtNum(v, 6));
  const unit = input.unit ? ` [${input.unit}]` : '';
  if (input.type === 'number') return `liczba od ${f(input.min)} do ${f(input.max)}${unit}`;
  return `${input.type === 'range' ? 'zakres' : 'suwak'} od ${f(input.min)} do ${f(input.max)}, co ${fmtNum(input.step, 6)}${unit}`;
}

function treeText(n: TreeNode): string {
  const self = `${n.edge ? `[${n.edge}] ` : ''}${n.label}${n.value ? ` ${n.value}` : ''}`;
  return n.children?.length ? `${self} → (${n.children.map(treeText).join('; ')})` : self;
}

function overlayText(o: OverlaySpec): string {
  const title = o.title ? `„${o.title}” ` : '';
  if (o.kind === 'table') {
    const rows = o.rows.map((r) => `${r.header}: ${r.cells.map((c) => c.text).join(' | ')}`).join('; ');
    return `${title}kolumny: ${o.columns.join(' | ')}; ${rows}`;
  }
  return `${title}${treeText(o.root)}`;
}

type SceneTexts = 'all' | 'caption' | 'none';

function sceneEntries(c: Collector, spec: SceneSpec | undefined, where: string, area: AreaName, texts: SceneTexts): void {
  if (!spec) return;
  c.scenes.push({ where, area, spec });
  if (texts === 'none') return;
  c.add('podpis sceny', spec.caption, 'rich', true);
  if (texts === 'caption') return;
  const labels: string[] = [];
  for (const a of spec.actors ?? []) {
    if (a.kind === 'labels') for (const l of a.items ?? []) if ((l.opacity ?? 1) >= 0.05) labels.push(l.text);
    if (a.kind === 'axis' && (a.opacity ?? 1) >= 0.05) {
      const ticks = (a.ticks ?? []).map((t) => t.label).filter((t): t is string => !!t);
      labels.push(`oś${a.title ? ` „${a.title}”` : ''}${ticks.length ? `: ${ticks.join(' · ')}` : ''}`);
    }
  }
  if (labels.length > 0) c.add('na scenie', labels.join(' | '), 'label');
  for (const o of spec.overlays ?? []) c.add(`${o.kind === 'table' ? 'tabela' : 'drzewo'} (${o.placement ?? 'corner'})`, overlayText(o), 'plain');
}

function formulaEntries(c: Collector, list: LiveFormula[] | undefined, where: string): void {
  for (const f of list ?? []) {
    c.formulas.push({ where, formula: f });
    c.add('wzór', c.guard('zapis wzoru', () => formulaLine(f)), 'formula');
    c.add('uwaga do wzoru', f.note, 'rich', true);
  }
}

function readoutEntries(c: Collector, list: Readout[] | undefined, where: string): void {
  if (!list || list.length === 0) return;
  for (const r of list) c.readouts.push({ where, readout: r });
  c.add('odczyty', list.map((r) => `${r.label}: ${r.text}${r.strong ? ' (wyróżnione)' : ''}`).join(' | '), 'plain');
}

// ───────────────────────────── predykcje ─────────────────────────────

function predictEntries(c: Collector, p: PredictTask, state: unknown, env: Env, title: string): void {
  c.add(title, `${p.id} — ${p.title}`, 'plain');
  c.add('pytanie', p.prompt);
  c.add('pole odpowiedzi', c.guard('pole odpowiedzi', () => inputText(p.input)), p.input?.type === 'choice' ? 'plain' : 'meta');
  (p.hints ?? []).forEach((h, i) => c.add(`podpowiedź ${i + 1}`, h));
  c.add('wyjaśnienie', p.explanation);
  if (p.revealAt) c.add('wynik zestawiony w kroku', p.revealAt, 'meta');
  for (const key of ['correct', 'wrong'] as const) {
    const ans = p.samples?.[key] as PredictAnswer;
    const shown = c.guard('zapis odpowiedzi', () => formatPredictAnswer(p.input, ans)) ?? String(ans);
    const g = c.guard(`reveal (${key})`, () => gradePredict(p, ans, state, env));
    if (g) c.add(`po ${key === 'correct' ? 'poprawnej' : 'błędnej'} („${shown}”)`, `[${g.verdictKind}] naprawdę: ${g.truthText}. ${g.details[0] ?? ''}`);
  }
}

// ───────────────────────────── sceny sterowane suwakami ─────────────────────────────

interface Variant {
  label: string;
  params: Params;
}

/** Ustawienia: domyślne, każdy parametr osobno na skrajach; `combos` — wszystkie układy przełączników i list (≤ 16). */
export function variantsOf(demo: Pick<Demo<unknown>, 'params'>, combos: boolean): Variant[] {
  const defs = demo.params ?? [];
  const base = defaultParams(defs);
  const out: Variant[] = [{ label: 'ustawienia domyślne', params: base }];
  const seen = new Set([JSON.stringify(base)]);
  const push = (params: Params, label: string): void => {
    const k = JSON.stringify(params);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ label, params });
  };
  const discrete = combos ? defs.filter((d) => d.kind !== 'slider') : [];
  let grid: Params[] = [{}];
  for (const d of discrete) grid = grid.flatMap((g) => paramExtremes(d).map((v) => ({ ...g, [d.id]: v })));
  if (grid.length <= 16) {
    for (const g of grid) {
      const label = discrete.map((d) => `${d.label} = ${paramValueText(d, g[d.id])}`).join(', ');
      if (label) push({ ...base, ...g }, label);
    }
  }
  for (const d of defs) {
    for (const v of paramExtremes(d)) push({ ...base, [d.id]: v }, `${d.label} = ${paramValueText(d, v)}`);
  }
  return out;
}

interface DemoOpts {
  where: string;
  area: AreaName;
  seed: number;
  light: boolean;
  combos: boolean;
  /** Podpisy sceny przy każdym ustawieniu (pułapki), a nie tylko przy domyślnym. */
  labelsEverywhere: boolean;
  /** Dodatkowe teksty przy każdym ustawieniu (np. status zadania-manipulacji). */
  onState?: (state: unknown, env: Env) => void;
  extraVariants?: Variant[];
}

function demoEntries(c: Collector, demo: Demo<unknown> | undefined, o: DemoOpts): void {
  const top = c.sec;
  if (!demo) {
    c.add('pokaz', '(brak sceny)', 'meta');
    return;
  }
  c.add('wstęp', demo.intro, 'rich', true);
  for (const def of demo.params ?? []) {
    c.add('ustawienie', c.guard(`opis suwaka ${def.id}`, () => paramText(def)), 'plain');
    c.add('pomoc do ustawienia', def.help, 'rich', true);
  }
  for (const a of demo.actions ?? []) c.add('przycisk', a.label, 'plain');
  const variants = o.light ? variantsOf(demo, false).slice(0, 1) : [...variantsOf(demo, o.combos), ...(o.extraVariants ?? [])];
  variants.forEach((v, i) => {
    c.section(i === 0 ? top : `${top} › ${v.label}`);
    const env = makeEnv(o.seed, v.params);
    const state = c.guard(`init (${v.label})`, () => c.timed('suwak', `${o.where}, ${v.label}`, () => demo.init(env)));
    if (state === undefined) return;
    const texts: SceneTexts = i === 0 || o.labelsEverywhere ? 'all' : 'caption';
    sceneEntries(c, c.guard(`view (${v.label})`, () => demo.view(state, env)), `${o.where}, ${v.label}`, o.area, texts);
    readoutEntries(c, c.guard(`readouts (${v.label})`, () => demo.readouts?.(state, env)), `${o.where}, ${v.label}`);
    formulaEntries(c, c.guard(`formulas (${v.label})`, () => demo.formulas?.(state, env)), `${o.where}, ${v.label}`);
    if (o.onState) c.guard(`status (${v.label})`, () => o.onState!(state, env));
  });
  if (o.light) {
    c.section(top);
    return;
  }
  for (const a of demo.actions ?? []) {
    c.section(`${top} › po akcji „${a.label}”`);
    const env = makeEnv(o.seed, defaultParams(demo.params ?? []));
    const final = c.guard(`akcja ${a.id}`, () => {
      const t0 = now();
      const run = a.run(demo.init(env), env);
      let yields = 0;
      let worst = 0;
      let t = now();
      let step = run.next();
      while (!step.done) {
        worst = Math.max(worst, now() - t);
        if (++yields > MAX_YIELDS) throw new Error(`akcja nie dobiega końca (ponad ${MAX_YIELDS} stanów pośrednich)`);
        t = now();
        step = run.next();
      }
      worst = Math.max(worst, now() - t);
      c.timings.push({ what: 'akcja', where: `${o.where}, akcja „${a.label}” (${yields} porcji)`, ms: now() - t0 });
      c.timings.push({ what: 'porcja akcji', where: `${o.where}, akcja „${a.label}”`, ms: worst });
      return step.value;
    });
    if (final === undefined) continue;
    sceneEntries(c, c.guard('view po akcji', () => demo.view(final, env)), `${o.where}, po akcji ${a.id}`, o.area, 'all');
    readoutEntries(c, c.guard('readouts po akcji', () => demo.readouts?.(final, env)), `${o.where}, po akcji ${a.id}`);
    formulaEntries(c, c.guard('formulas po akcji', () => demo.formulas?.(final, env)), `${o.where}, po akcji ${a.id}`);
  }
  c.section(top);
}

// ───────────────────────────── zadania ─────────────────────────────

const KIND_NAME: Record<string, string> = {
  wybor: 'wybór',
  liczbowe: 'liczbowe',
  predykcja: 'predykcja',
  manipulacja: 'manipulacja',
  kolejnosc: 'kolejność',
  'znajdz-blad': 'znajdź błąd',
  'dobierz-metode': 'dobierz metodę',
  studium: 'studium przypadku',
};

function manipulationStatus(c: Collector, task: ManipulationTask): (state: unknown, env: Env) => void {
  return (state, env) => {
    const r = gradeManipulation(task, state, env);
    c.add(`status [${r.ok ? '✓ zaliczone' : 'jeszcze nie'}]`, r.status);
  };
}

function taskEntries(c: Collector, t: Task, name: string, seed: number, light: boolean): void {
  c.section(`${name} · ${t.id} — ${KIND_NAME[t.kind] ?? t.kind} — ${t.title}`);
  c.add('treść', t.prompt);
  switch (t.kind) {
    case 'wybor':
      c.add('rodzaj wyboru', t.multiple ? 'można zaznaczyć kilka' : 'jedna odpowiedź', 'meta');
      for (const o of t.options ?? []) {
        c.add(`${o.correct ? '✓' : '✗'} opcja ${o.id}`, o.text);
        c.add('   dlaczego', o.why);
      }
      break;
    case 'liczbowe': {
      const unit = t.unit ? `, jednostka „${t.unit}”` : '';
      c.add('odpowiedź', `${t.answerText} (answer = ${fmtNum(t.answer, 6)}, tolerancja ± ${fmtNum(t.tolerance, 6)}${unit})`, 'plain');
      for (const m of t.mistakes ?? []) {
        c.add(`znana pomyłka ≈ ${fmtNum(m.value, 4)}${m.tolerance !== undefined ? ` ± ${fmtNum(m.tolerance, 4)}` : ''}`, m.message);
      }
      if (!t.mistakes?.length) c.add('znane pomyłki', '(brak)', 'meta');
      (t.solution ?? []).forEach((s, i) => c.add(`rozwiązanie ${i + 1}`, s));
      if (t.demo) {
        const sec = c.sec;
        const env = makeEnv(seed, defaultParams(t.demo.params ?? []));
        const state = c.guard('init sceny zadania', () => t.demo!.init(env));
        c.add('scena przed odpowiedzią', '', 'meta');
        sceneEntries(c, c.guard('view sceny zadania', () => t.demo!.view(state, env)), `zadanie ${t.id}`, 'zadania', 'all');
        readoutEntries(c, c.guard('readouts', () => t.demo!.readouts?.(state, env)), `zadanie ${t.id}`);
        formulaEntries(c, c.guard('formulas', () => t.demo!.formulas?.(state, env)), `zadanie ${t.id}`);
        c.section(sec);
      }
      break;
    }
    case 'kolejnosc':
      (t.items ?? []).forEach((it, i) => {
        c.add(`${i + 1}. (${it.id})`, it.text);
        c.add('   dlaczego', it.why);
      });
      break;
    case 'znajdz-blad':
      c.add('kontekst', t.context, 'rich', true);
      for (const s of t.segments ?? []) {
        c.add(`${s.isError ? '✗ BŁĄD' : '✓'} fragment ${s.id}`, s.text);
        c.add('   dlaczego', s.why);
      }
      c.add('poprawne rozumowanie', t.correctReasoning);
      break;
    case 'dobierz-metode':
      c.add('metody', (t.options ?? []).map((o) => `${o.id}: ${o.label}`).join(' | '), 'plain');
      for (const s of t.scenarios ?? []) {
        c.add(`scenariusz ${s.id} → ${s.correct}`, s.text);
        c.add('   dlaczego', s.why);
      }
      break;
    case 'predykcja': {
      const sec = c.sec;
      let state: unknown;
      let env = makeEnv(seed, {});
      if (t.demo) {
        env = makeEnv(seed, defaultParams(t.demo.params ?? []));
        state = c.guard('init sceny zadania', () => t.demo!.init(env));
        c.add('scena po odpowiedzi', '', 'meta');
        sceneEntries(c, c.guard('view sceny zadania', () => t.demo!.view(state, env)), `zadanie ${t.id}`, 'zadania', 'all');
        readoutEntries(c, c.guard('readouts', () => t.demo!.readouts?.(state, env)), `zadanie ${t.id}`);
        formulaEntries(c, c.guard('formulas', () => t.demo!.formulas?.(state, env)), `zadanie ${t.id}`);
      }
      c.section(sec);
      predictEntries(c, t, state, env, 'predykcja');
      return;
    }
    case 'manipulacja': {
      const defaults = defaultParams(t.demo?.params ?? []);
      const extra: Variant[] = [
        { label: 'ustawienie zaliczające (samples.correct)', params: { ...defaults, ...(t.samples?.correct ?? {}) } },
        { label: 'ustawienie błędne (samples.wrong)', params: { ...defaults, ...(t.samples?.wrong ?? {}) } },
      ];
      demoEntries(c, t.demo, {
        where: `zadanie ${t.id}`,
        area: 'zadania',
        seed,
        light,
        combos: true,
        labelsEverywhere: false,
        onState: manipulationStatus(c, t),
        extraVariants: extra,
      });
      break;
    }
    case 'studium': {
      const sec = c.sec;
      c.add('wprowadzenie', t.intro);
      (t.hints ?? []).forEach((h, i) => c.add(`podpowiedź ${i + 1}`, h));
      c.add('wyjaśnienie', t.explanation);
      (t.stages ?? []).forEach((st, j) => taskEntries(c, st, `${name}, etap ${j + 1}`, seed, light));
      c.section(sec);
      return;
    }
  }
  (t.hints ?? []).forEach((h, i) => c.add(`podpowiedź ${i + 1}`, h));
  c.add('wyjaśnienie', t.explanation);
}

// ───────────────────────────── ściąga ─────────────────────────────

function snippets(c: Collector, lang: string, list: CodeSnippet[] | undefined): void {
  if (!list || list.length === 0) {
    c.add(lang, '(brak fragmentów)', 'meta');
    return;
  }
  for (const s of list) {
    c.add(`${lang} · tytuł`, s.title, 'plain');
    c.add(`${lang} · uwaga`, s.note, 'rich', true);
    c.add(`${lang} · kod`, s.code, 'code');
  }
}

// ───────────────────────────── przejście lekcji ─────────────────────────────

export function walkLesson(lesson: Lesson, seed: number, opts: WalkOptions = {}): Walk {
  const c = new Collector();
  const light = opts.light === true;
  let stepsOk = false;

  c.section('Lekcja');
  c.add('tytuł', lesson.title, 'plain');
  c.add('id', `${lesson.id} · część ${lesson.part} · poziom: ${lesson.level} · wymaga: ${(lesson.requires ?? []).join(', ') || '—'} · ziarno: ${seed}`, 'meta');
  for (const def of lesson.params ?? []) c.add('suwak kroków', c.guard(`opis suwaka ${def.id}`, () => paramText(def)), 'plain');

  const steps = lesson.steps ?? [];
  const answers: Record<string, unknown> = {};
  for (const s of steps) if (s.predict) answers[s.predict.id] = s.predict.samples?.correct;
  const env = makeEnv(seed, defaultParams(lesson.params ?? []), answers);
  const states: unknown[] = [];
  const s0 = c.guard('setup', () => c.timed('setup', 'setup', () => lesson.setup(env)));
  if (s0 !== undefined) {
    states.push(s0);
    stepsOk = true;
    for (let k = 0; k < steps.length; k++) {
      c.section(`Krok ${k + 1} · ${steps[k].id}`);
      const t0 = now();
      const next = c.guard('apply', () => steps[k].apply(states[k], env));
      c.timings.push({ what: 'krok', where: `krok ${steps[k].id} (apply)`, ms: now() - t0 });
      if (next === undefined) {
        stepsOk = false;
        break;
      }
      states.push(next);
    }
  }

  c.section('Lekcja');
  if (states.length > 0) c.add('pytanie lekcji', c.guard('pytanie', () => resolve(lesson.question, states[0], env)));
  if (states.length > 0) sceneEntries(c, c.guard('view (pytanie)', () => lesson.view(states[0], env)), 'pytanie lekcji', 'kroki', light ? 'none' : 'all');

  steps.forEach((step, k) => c.guard(`krok ${k + 1}`, () => stepEntries(step, k)));
  function stepEntries(step: (typeof steps)[number], k: number): void {
    const prev = states[k];
    const next = states[k + 1];
    c.section(`Krok ${k + 1} · ${step.id} — ${step.title}`);
    if (step.controls?.length) c.add('suwaki w kroku', step.controls.join(', '), 'meta');
    if (step.predict && prev !== undefined) {
      const at = c.guard('predictRevealPosition', () => predictRevealPosition(lesson, k)) ?? k + 1;
      if (states[at] !== undefined) predictEntries(c, step.predict, states[at], env, 'predykcja przed krokiem');
    }
    if (next === undefined) {
      c.add('krok', '(nie dało się policzyć stanu — patrz usterki „wyjątek”)', 'meta');
      return;
    }
    if (step.animate) {
      c.add('animacja', `${fmtNum(step.animate.duration, 2)} s`, 'meta');
      if (step.animate.lead !== undefined) c.add('lead (w trakcie animacji)', c.guard('lead', () => resolve(step.animate!.lead!, prev, env)));
      if (!light) {
        for (const t of FRAME_TS) {
          const spec = c.guard(`klatka t = ${t}`, () => c.timed('klatka', `krok ${step.id}, klatka t = ${t}`, () => step.animate!.frame(prev, next, t, env)));
          sceneEntries(c, spec, `krok ${step.id}, animacja t = ${t}`, 'kroki', 'none');
        }
      }
    }
    const t0 = now();
    c.add('Co robimy', c.guard('what', () => resolve(step.what, next, env)));
    c.add('Po co', c.guard('why', () => resolve(step.why, next, env)));
    formulaEntries(c, c.guard('formulas', () => step.formulas?.(next, env)), `krok ${step.id}`);
    sceneEntries(c, c.guard('view', () => lesson.view(next, env)), `krok ${step.id}`, 'kroki', 'all');
    c.timings.push({ what: 'krok', where: `krok ${step.id} (teksty, wzory, view)`, ms: now() - t0 });
  }

  c.section('Piaskownica');
  if (!lesson.sandbox) c.faults.push({ where: 'Piaskownica', message: 'lekcja nie ma piaskownicy (sandbox)' });
  c.guard('piaskownica', () => demoEntries(c, lesson.sandbox, { where: 'piaskownica', area: 'piaskownica', seed, light, combos: false, labelsEverywhere: false }));

  (lesson.traps ?? []).forEach((trap, i) =>
    c.guard(`pułapka ${i + 1}`, () => {
      c.section(`Pułapka ${i + 1} · ${trap?.id} — ${trap?.title}`);
      c.add('kusząca myśl', trap.claim);
      c.add('treść', trap.body);
      c.add('na co patrzeć', trap.watch, 'rich', true);
      if (trap.fix) c.add('co to naprawia', `lekcja ${trap.fix.lessonId}: ${trap.fix.text}`);
      if (trap.demo) demoEntries(c, trap.demo, { where: `pułapka ${trap.id}`, area: 'pulapki', seed, light, combos: true, labelsEverywhere: true });
    }),
  );

  (lesson.tasks ?? []).forEach((task, i) => c.guard(`zadanie ${i + 1}`, () => taskEntries(c, task, `Zadanie ${i + 1}`, seed, light)));

  if (!light) c.guard('ściąga', () => sheetEntries());
  function sheetEntries(): void {
    c.section('Ściąga');
    const sh = lesson.sheet;
    if (!sh) c.add('ściąga', '(brak)', 'meta');
    else {
      for (const w of sh.words ?? []) {
        c.add('wzór słowny', `${w.name} = ${w.formula}`, 'plain');
        c.add('   uwaga', w.note, 'rich', true);
      }
      for (const s of sh.symbols ?? []) {
        c.add('symbole', s.tex, 'code');
        c.add('   słowami', s.words);
      }
      c.add('PL–EN', (sh.english ?? []).map((e) => `${e.pl} — ${e.en}`).join(' | '), 'code');
      snippets(c, 'Python', sh.python);
      snippets(c, 'SQL', sh.sql);
      if (sh.csharp?.length) c.add('C#', `${sh.csharp.length} fragm. (pominięte — kod C# jest opcjonalny)`, 'meta');
      c.add('odnośniki', (sh.links ?? []).map((l) => `${l.label}${l.lessonId ? ` → lekcja ${l.lessonId}` : ''}${l.url ? ` → ${l.url}` : ''}`).join(' | ') || '(brak)', 'plain');
    }
  }

  return { seed, entries: c.entries, scenes: c.scenes, formulas: c.formulas, readouts: c.readouts, faults: c.faults, timings: c.timings, stepsOk };
}

// ───────────────────────────── plik dla recenzenta ─────────────────────────────

function textBlock(text: string, kind: Kind): string {
  if (kind === 'code') return `\n${text.replace(/\s+$/, '').split('\n').map((l) => `    | ${l}`).join('\n')}`;
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
  return lines.length === 0 ? '' : ` ${lines.join('\n    ')}`;
}

function entryLines(entries: Entry[]): string[] {
  const out: string[] = [];
  let sec = '';
  let top = '';
  for (const e of entries) {
    if (e.sec !== sec) {
      sec = e.sec;
      const [head, ...sub] = sec.split(' › ');
      if (head !== top) {
        top = head;
        out.push('', `## ${head}`);
      }
      if (sub.length) out.push(`### ${sub.join(' › ')}`);
    }
    out.push(`${e.label}:${textBlock(e.text, e.kind)}`);
  }
  return out;
}

/** Plik zrzutu. walks[0] — ziarno domyślne (pełny przebieg), dalsze — inne ziarna do porównania zdań. */
export function renderDump(lesson: Lesson, walks: Walk[], glossaryEntries: GlossaryEntry[] = []): string {
  const [main, ...others] = walks;
  const lines: string[] = [
    `# Zrzut tekstów — lekcja ${lesson.id} „${lesson.title}”`,
    '',
    `Ziarno ${main.seed} (domyślne), wartości domyślne suwaków, odpowiedzi na predykcje = samples.correct. [[…]] = odnośnik do słownika, ✓/✗ = opcja poprawna/błędna, „na scenie” = podpisy i osie (rozdzielone |).`,
    ...entryLines(main.entries),
  ];

  if (glossaryEntries.length > 0) {
    lines.push('', '## Słownik (glossary.ts lekcji)');
    for (const g of glossaryEntries) {
      const sym = g.symbol ? ` · symbol ${g.symbol.tex} = ${g.symbol.words}` : '';
      lines.push(`${g.id} (${g.en}; lekcje: ${(g.lessons ?? []).join(', ')}): ${g.definition}${sym}`);
    }
  }

  if (main.faults.length > 0) {
    lines.push('', '## Wyjątki w trakcie zrzutu');
    for (const f of main.faults) lines.push(`- ${f.where}: ${f.message}`);
  }

  if (others.length > 0) {
    lines.push('', `## CO ZMIENIA ZIARNO (zdania różne przy ziarnach ${others.map((w) => w.seed).join(' i ')}; reszta zdań bez zmian)`);
    const maps = others.map((w) => new Map(w.entries.map((e) => [e.key, e.text])));
    let count = 0;
    for (const e of main.entries) {
      if (e.kind !== 'rich') continue;
      if (maps.every((m) => m.get(e.key) === e.text)) continue;
      count++;
      lines.push(`### ${e.sec} — ${e.label}`);
      const pad = Math.max(...walks.map((w) => String(w.seed).length));
      lines.push(`[${String(main.seed).padStart(pad)}]${textBlock(e.text, 'rich')}`);
      others.forEach((w, i) => lines.push(`[${String(w.seed).padStart(pad)}]${textBlock(maps[i].get(e.key) ?? '(brak)', 'rich')}`));
    }
    if (count === 0) lines.push('(żadne zdanie nie zależy od ziarna)');
  }
  return `${lines.join('\n')}\n`;
}

/** Ziarna zrzutu: domyślne lekcji i dwa inne (te same co w teście dymnym). */
export function dumpSeeds(lesson: Pick<Lesson, 'defaultSeed'>): number[] {
  return [...new Set([lesson.defaultSeed ?? DEFAULT_SEED, 2, 12345])];
}
