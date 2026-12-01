/**
 * LEKCJA 2.14 „Prawo wielkich liczb — i jego granice” (docs/specs/2.14.md).
 *
 * Układ plików lekcji:
 *   model.ts   — stałe, symulacja światów (statystyki bieżące w punktach osi), odczyty,
 *   scene.ts   — budowa obrazu: osie, pas ±10%, linie światów, paski udziału, podpisy,
 *   lesson.ts  — stan, sześć kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + statystyki bieżące 20 światów czasu klatki i 20 światów przestojów (średnia przy wykładniku
 * 1,2 i 0,9, mediana przy 1,2), zapisane w punktach osi. Wszystkie liczby kroków są liczone z tych tablic.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, LabelItem, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  ALPHA,
  ALPHA_HEAVY,
  BAND,
  FRAME_MEAN,
  JUMP,
  JUMP_FROM,
  NARROW_FRAMES,
  NARROW_STALLS,
  N_FACTOR,
  N_MAX,
  N_MIN,
  POINTS,
  REF,
  STALL_MEAN,
  STALL_MEDIAN,
  STALL_MIN_S,
  STEP_ORDER,
  TAIL_EXAMPLES,
  WORLDS,
  tailProb,
  countBelow,
  countInBand,
  lessonFrames,
  lessonStalls,
  roundTo,
  slim,
  spreadAt,
  stepNo,
  typicalIndex,
  type StepId,
  type SlimLine,
  type SlimSet,
} from './model';
import {
  CAM_MAIN,
  MAIN,
  bandLabel,
  hline,
  label,
  grownPoints,
  linePoints,
  mixPoints,
  msec,
  ofWorlds,
  plotScene,
  pomiarow,
  przestojow,
  sec,
  series,
  shareBars,
  skokow,
  swiatow,
  truthLine,
  xOf,
  yRatio,
  ySec,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Czas klatki (ms): średnie bieżące 20 światów. */
  frames: SlimSet;
  /** Czas przestoju (s), wykładnik 1,2: średnie bieżące. */
  stalls: SlimSet;
  /** Te same liczby losowe, wykładnik 0,9: średnie bieżące. */
  heavy: SlimSet;
  /** Wykładnik 1,2: mediany bieżące. */
  median: SlimSet;
}

export const PREDICT_BAND = '2.14-p-pas';

function setup(env: Env): State {
  const st = lessonStalls(env);
  return { phase: 'pytanie', frames: slim(lessonFrames(env)), stalls: slim(st.mean), heavy: slim(st.heavy), median: slim(st.median) };
}

// ───────────────────────────── liczby kroków ─────────────────────────────

const N = N_MAX;
const last = (L: SlimLine): number => L.run[L.run.length - 1];
const lastSum = (L: SlimLine): number => L.sum;
const lastMax = (L: SlimLine): number => L.max;

/** Świat pokazywany w krokach 1, 3 i 5: typowy udział największego przestoju. */
const typ = (s: State): number => typicalIndex(s.stalls.lines.map((L) => L.max / L.sum));
const inBand = (s: State): number => countInBand(s.stalls, N, STALL_MEAN);
const below = (s: State): number => countBelow(s.stalls, N, STALL_MEAN);
const medInBand = (s: State): number => countInBand(s.median, N, STALL_MEDIAN);
/** „Zwykle ok. k z 20” z rachunku referencyjnego. */
const refCount = (p: number): number => Math.round(p * WORLDS);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const przestojach = (n: number): string => fmtCountCase(n, 'przestoju', 'przestojach');
const pomiarach = (n: number): string => fmtCountCase(n, 'pomiarze', 'pomiarach');
const klatkach = (n: number): string => fmtCountCase(n, 'klatce', 'klatkach');
/** Odsetek z liczbą miejsc dobraną do wielkości (udziały bywają ułamkiem promila). */
const pctAuto = (x: number): string => fmtPct(x, x < 0.0001 ? 4 : x < 0.01 ? 2 : 1);
const pctDigits = (x: number): number => (x < 0.0001 ? 4 : x < 0.01 ? 2 : 1);
/** Szansa z ogona: pełne procenty, poniżej 1% — jedno miejsce. */
const tailPct = (p: number): string => fmtPct(p, p < 0.01 ? 1 : 0);
/** Tempo zwężania lejka przestojów wobec lejka klatek (bez losowania). */
const SLOW_FUNNEL = `Lejek zwęża się bardzo wolno: przy ${fmtInt(N_FACTOR)} razy większej liczbie pomiarów robi się węższy tylko ok. ${krotnie(roundTo(NARROW_STALLS, 1))}, a lejek czasu klatki — ${krotnie(NARROW_FRAMES)}.`;

/** Średnia po N z pokazanej sumy (jedno miejsce) — wynik zgodny z pokazanymi składnikami. */
function meanFromSum(L: SlimLine): { sum: number; mean: number } {
  const sum = roundTo(lastSum(L), 1);
  return { sum, mean: sum / N };
}
/** Udział największego z pokazanych liczb (jedno miejsce każda). */
function shareShown(L: SlimLine): { max: number; sum: number; share: number } {
  const max = roundTo(lastMax(L), 1);
  const sum = roundTo(lastSum(L), 1);
  return { max, sum, share: max / sum };
}
/** Najmniejszy i największy udział największego przestoju wśród światów. */
function shareRange(set: SlimSet): [number, number] {
  const v = set.lines.map((L) => L.max / L.sum);
  return [Math.min(...v), Math.max(...v)];
}

// ───────────────────────────── linie i podpisy ─────────────────────────────

const yBlue = (v: number): number => yRatio(MAIN, v / FRAME_MEAN);
const yStall = (v: number): number => yRatio(MAIN, v / STALL_MEAN);
const yMed = (v: number): number => yRatio(MAIN, v / STALL_MEDIAN);
const yS = (v: number): number => ySec(MAIN, v);

interface LineLook {
  opacity?: number;
  width?: number;
  upTo?: number;
  /** Indeks świata wyróżnionego (pełny, gruby); pozostałe dostają `dim`. */
  focus?: number;
  dim?: number;
}

/** Pełne punkty linii zestawu dla danej skali (liczone raz — obrazy i klatki animacji tylko je przycinają). */
const fullCache = new WeakMap<SlimSet, Map<(v: number) => number, Vec3[][]>>();
function fullLines(set: SlimSet, y: (v: number) => number): Vec3[][] {
  let bySet = fullCache.get(set);
  if (!bySet) fullCache.set(set, (bySet = new Map()));
  let pts = bySet.get(y);
  if (!pts) {
    pts = set.lines.map((L) => linePoints(MAIN, L, y));
    bySet.set(y, pts);
  }
  return pts;
}

function bundle(set: SlimSet, prefix: string, color: 'blue' | 'orange', y: (v: number) => number, look: LineLook = {}): LineSeries[] {
  const full = fullLines(set, y);
  return set.lines.map((_, i) => {
    const on = look.focus === i;
    return series(`${prefix}${i}`, look.upTo === undefined ? full[i] : grownPoints(full[i], look.upTo), color, {
      opacity: look.focus === undefined ? look.opacity ?? 0.75 : on ? 1 : look.dim ?? 0.15,
      width: on ? 2.6 : look.width ?? 1.5,
      tags: on ? ['swiat'] : undefined,
    });
  });
}

const blue = (s: State, look: LineLook = {}): LineSeries[] => bundle(s.frames, 'k', 'blue', yBlue, look);
const orange = (s: State, look: LineLook = {}): LineSeries[] => bundle(s.stalls, 'p', 'orange', yStall, look);

const LEGEND_BOTH = 'niebieskie: czas klatki · pomarańczowe: czas przestoju';

function bandNote(): LabelItem {
  return label('pas', MAIN.x1, yRatio(MAIN, 1 - BAND) - 0.4, `pas ±${fmtPct(BAND)}`, { style: 'muted', anchor: 'right', tags: ['pas'], keepLit: true });
}

function ratioScene(lines: LineSeries[], labels: LabelItem[], caption: string, opts: { title?: string; truth?: string; dots?: BlockItem[]; bars?: BlockItem[] } = {}): SceneSpec {
  const t = truthLine(MAIN, opts.truth ?? 'wartość oczekiwana');
  return plotScene({
    camera: CAM_MAIN,
    f: MAIN,
    ratio: 1,
    sec: 0,
    ratioTitle: opts.title ?? 'średnia / wartość oczekiwana',
    band: 1,
    lines: [t.line, ...lines],
    dots: opts.dots,
    bars: opts.bars,
    labels: [t.label, bandNote(), ...labels],
    caption,
  });
}

/** Kropki skoków na linii wyróżnionego świata przestojów. */
function jumpDots(s: State, i: number) {
  const L = s.stalls.lines[i];
  return L.jumps.map((j) => ({
    key: `skok${j}`,
    pos: [xOf(MAIN, POINTS[j]), yStall(L.run[j]), 0.5] as [number, number, number],
    size: 0.3,
    color: 'accent' as const,
    tags: ['skok'],
    info: `około ${pomiarow(POINTS[j])}: jeden przestój podniósł średnią bieżącą o ponad ${fmtPct(JUMP)}`,
  }));
}

/** Paski udziału największego pomiaru (krok 3) dla świata i. */
function bars(s: State, i: number, opacity = 1) {
  const f = shareShown(s.frames.lines[i]);
  const p = shareShown(s.stalls.lines[i]);
  return shareBars(
    MAIN,
    [
      { key: 'k', share: f.share, color: 'blue', text: `czas klatki: największa klatka to ${pctAuto(f.share)} sumy`, tag: 'udzial-klatki' },
      { key: 'p', share: p.share, color: 'orange', text: `czas przestoju: największy przestój to ${pctAuto(p.share)} sumy`, tag: 'udzial-przestoju' },
    ],
    opacity,
  );
}

// ───────────────────────────── obraz dla dowolnego stanu ─────────────────────────────

const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let spec = viewCache.get(s);
  if (!spec) {
    spec = buildView(s);
    viewCache.set(s, spec);
  }
  return spec;
}

/** Krok 5: wykres w sekundach (log), linie przy wykładniku 0,9 i przerywana linia 1,2 s. */
function heavyScene(lines: LineSeries[], labels: LabelItem[], caption: string, ratio = 0, refOpacity = 1): SceneSpec {
  const y12 = yS(STALL_MEAN);
  const t = truthLine(MAIN, 'wartość oczekiwana', ratio);
  return plotScene({
    camera: CAM_MAIN,
    f: MAIN,
    ratio,
    sec: refOpacity,
    ratioTitle: 'średnia / wartość oczekiwana',
    secTitle: 'średnia bieżąca [s]',
    band: ratio,
    lines: [t.line, hline('ref', MAIN, y12, 'accent', { width: 1.5, opacity: 0.8 * refOpacity, dashed: true, tags: ['prawda'] }), ...lines],
    labels: [
      t.label,
      label('ref', MAIN.x0 + 0.2, y12 + 0.45, `${sec(STALL_MEAN, 1)}: wartość oczekiwana przy wykładniku ${fmtNum(ALPHA)}`, { style: 'muted', anchor: 'left', color: 'accent', opacity: refOpacity, tags: ['prawda'], keepLit: true }),
      ...labels,
    ],
    caption,
  });
}

function buildView(s: State): SceneSpec {
  const t = typ(s);
  switch (s.phase) {
    case 'pytanie':
      return ratioScene([], [bandLabel(MAIN, 'legenda', 'left', 1, `${swiatow(WORLDS)} po ${pomiarow(N)}`)], `Pusty wykres: oś pozioma to liczba pomiarów, pionowa — średnia podzielona przez wartość oczekiwaną. Pas to ±${fmtPct(BAND)} wokół prawdy.`);
    case 'spokojna': {
      const [lo, hi] = spreadAt(s.frames, N);
      return ratioScene(
        blue(s, { focus: t, dim: 0.6 }),
        [bandLabel(MAIN, 'legenda', 'left', 1, `niebieskie: czas klatki, ${swiatow(WORLDS)}`, { color: 'blue' }), bandLabel(MAIN, 'wynik', 'right', 2, `po ${fmtInt(N)}: od ${msec(lo)} do ${msec(hi)}`)],
        `Średnia bieżąca czasu klatki w ${fmtCountCase(WORLDS, 'świecie', 'światach')}. Linie zwężają się w lejek wokół linii wartości oczekiwanej.`,
      );
    }
    case 'ogon':
      return ratioScene(
        [...blue(s, { opacity: 0.3 }), ...orange(s)],
        [bandLabel(MAIN, 'legenda', 'left', 1, LEGEND_BOTH), bandLabel(MAIN, 'wynik', 'right', 2, `pomarańczowe w pasie: ${ofWorlds(inBand(s), WORLDS)}`, { color: 'orange' })],
        'Pomarańczowe linie (przestoje) idą schodkami: długo opadają i nagle skaczą. Niebieskie (klatki) przygaszone.',
      );
    case 'udzial': {
      const b = bars(s, t);
      const j = s.stalls.lines[t].jumps.length;
      return ratioScene(
        [...blue(s, { focus: t, dim: 0.12 }), ...orange(s, { focus: t, dim: 0.15 })],
        [bandLabel(MAIN, 'legenda', 'left', 1, LEGEND_BOTH), bandLabel(MAIN, 'wynik', 'right', 2, `świat nr ${fmtInt(t + 1)}: ${skokow(j)} o ponad ${fmtPct(JUMP)}`, { color: 'orange' }), ...b.labels],
        `Wyróżniony świat nr ${fmtInt(t + 1)}. Kropki: skoki średniej. Paski pod wykresem: cała suma pomiarów i kawałek, który daje największy pomiar.`,
        { dots: jumpDots(s, t), bars: b.blocks },
      );
    }
    case 'zaniza': {
      const lines = s.stalls.lines.map((L, i) => {
        const low = last(L) < STALL_MEAN;
        return series(`p${i}`, linePoints(MAIN, L, yStall), low ? 'orange' : 'orangeSoft', { opacity: low ? 0.85 : 0.9, width: low ? 1.8 : 1.5, tags: [low ? 'ponizej' : 'powyzej'] });
      });
      return ratioScene(
        lines,
        [bandLabel(MAIN, 'legenda', 'left', 1, 'pełne: kończą poniżej prawdy · blade: powyżej', { color: 'orange' }), bandLabel(MAIN, 'wynik', 'right', 2, `poniżej prawdy: ${ofWorlds(below(s), WORLDS)}`, { color: 'orange', tags: ['ponizej'] })],
        'Pomarańczowe linie przestojów. Pełne kończą się pod linią wartości oczekiwanej, blade — nad nią.',
      );
    }
    case 'bez-sredniej': {
      const [lo, hi] = spreadAt(s.heavy, N);
      return heavyScene(
        bundle(s.heavy, 'p', 'orange', yS, { focus: t, dim: 0.6 }),
        [bandLabel(MAIN, 'legenda', 'left', 1, `wykładnik ogona: ${fmtNum(ALPHA_HEAVY)}`, { color: 'orange' }), bandLabel(MAIN, 'wynik', 'right', 2, `po ${fmtInt(N)}: od ${sec(lo, 1)} do ${sec(hi, 1)}`, { color: 'orange' })],
        'Oś pionowa w sekundach, skala logarytmiczna. Średnie przestojów przy cięższym ogonie rosną skokami.',
      );
    }
    case 'odpowiedz':
      return ratioScene(
        [...blue(s, { opacity: 0.45 }), ...bundle(s.median, 'p', 'orange', yMed)],
        [bandLabel(MAIN, 'legenda', 'left', 1, 'niebieskie: średnia klatki · pomarańczowe: mediana przestoju'), bandLabel(MAIN, 'wynik', 'right', 2, `mediany w pasie: ${ofWorlds(medInBand(s), WORLDS)}`, { color: 'orange' })],
        `Mediana bieżąca przestojów (pomarańczowe, prawda: ${sec(STALL_MEDIAN, 3)}) zwęża się w lejek jak średnia czasu klatki.`,
        { title: 'bieżąca / prawdziwa wartość', truth: 'prawdziwa wartość' },
      );
  }
}

// ───────────────────────────── animacje kroków ─────────────────────────────

/** Liczba pomiarów „do tej pory” w chwili t (rośnie po skali logarytmicznej). */
const grow = (t: number): number => N_MIN * Math.pow(N_MAX / N_MIN, phase(t, 0.03, 0.95));

const replaceActor = (spec: SceneSpec, id: string, patch: Partial<SceneSpec['actors'][number]>): SceneSpec => ({
  ...spec,
  actors: spec.actors.map((a) => (a.id === id ? ({ ...a, ...patch } as SceneSpec['actors'][number]) : a)),
});
const withLabels = (spec: SceneSpec, keep: (l: LabelItem) => boolean): SceneSpec => {
  const a = spec.actors.find((x) => x.id === 'podpisy');
  return a && a.kind === 'labels' ? replaceActor(spec, 'podpisy', { items: a.items.filter(keep) }) : spec;
};
const linesOf = (spec: SceneSpec): LineSeries[] => {
  const a = spec.actors.find((x) => x.id === 'linie');
  return a && a.kind === 'lines' ? a.series : [];
};


function calmFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = view(next);
  const truth = linesOf(base).filter((x) => x.key === 'prawda');
  const ti = typ(next);
  const up = grow(t);
  const lines = fullLines(next.frames, yBlue).map((p, i) => series(`k${i}`, grownPoints(p, up), 'blue', { opacity: i === ti ? 1 : 0.6, width: i === ti ? 2.6 : 1.5, tags: i === ti ? ['swiat'] : undefined }));
  const spec = replaceActor(base, 'linie', { series: [...truth, ...lines] });
  return { ...withLabels(spec, (l) => l.key !== 'wynik'), caption: `Pomiarów do tej pory: ok. ${fmtInt(Math.round(up))}.` };
}

function tailFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const base = view(next);
  const truth = linesOf(base).filter((x) => x.key === 'prawda');
  const fade = phase(t, 0, 0.15);
  const ti = typ(next);
  const up = grow(t);
  const blues = fullLines(next.frames, yBlue).map((p, i) => series(`k${i}`, p, 'blue', { opacity: lerp(i === ti ? 1 : 0.6, 0.3, fade), width: lerp(i === ti ? 2.6 : 1.5, 1.5, fade) }));
  const oranges = fullLines(next.stalls, yStall).map((p, i) => series(`p${i}`, grownPoints(p, up), 'orange'));
  const spec = replaceActor(base, 'linie', { series: [...truth, ...blues, ...oranges] });
  return { ...withLabels(spec, (l) => l.key !== 'wynik'), caption: `Przestojów do tej pory: ok. ${fmtInt(Math.round(up))}.` };
}

/** Krok 5: najpierw oś stosunku → oś sekund (linie przy 1,2 jadą razem z nią), potem linie przechodzą w wykładnik 0,9. */
const heavyCache = new WeakMap<State, { r12: Array<ReturnType<typeof linePoints>>; s12: Array<ReturnType<typeof linePoints>>; s09: Array<ReturnType<typeof linePoints>> }>();
function heavyFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let c = heavyCache.get(next);
  if (!c) {
    c = {
      r12: next.stalls.lines.map((L) => linePoints(MAIN, L, yStall)),
      s12: next.stalls.lines.map((L) => linePoints(MAIN, L, yS)),
      s09: next.heavy.lines.map((L) => linePoints(MAIN, L, yS)),
    };
    heavyCache.set(next, c);
  }
  const a = phase(t, 0.02, 0.35);
  const b = phase(t, 0.45, 0.95);
  const ti = typ(next);
  const lines = c.r12.map((r, i) => series(`p${i}`, mixPoints(mixPoints(r, c!.s12[i], a), c!.s09[i], b), 'orange', { opacity: i === ti ? 1 : lerp(0.85, 0.6, a), width: i === ti ? 2.6 : 1.5, tags: i === ti ? ['swiat'] : undefined }));
  return heavyScene(lines, [bandLabel(MAIN, 'legenda', 'left', 1, `wykładnik ogona: ${fmtNum(ALPHA)} → ${fmtNum(ALPHA_HEAVY)}`, { color: 'orange' })], 'Oś pionowa przechodzi na sekundy, a potem ogon robi się cięższy.', 1 - phase(t, 0.02, 0.16), phase(t, 0.19, 0.35));
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (lbl: string, value: number, text: string, tag?: string): FormulaTerm => ({ label: lbl, value, text, ...(tag ? { tag } : {}) });

/** Odsetek światów: część / wszystkie, wynik w procentach (bez miejsc po przecinku — 20 światów daje pełne 5%). */
function shareOfWorlds(label: string, k: number, kLabel: string, tag?: string): LiveFormula {
  return { result: term(label, k / WORLDS, fmtPct(k / WORLDS), tag), expr: [term(kLabel, k, fmtInt(k), tag), '/', term('wszystkie światy', WORLDS, fmtInt(WORLDS))] };
}

/** Wartość oczekiwana przestoju z wykładnika i najkrótszego przestoju. */
function stallMeanFormula(): LiveFormula {
  return {
    result: term('wartość oczekiwana czasu przestoju (s)', STALL_MEAN, fmtNum(STALL_MEAN), 'prawda'),
    expr: [term('wykładnik ogona', ALPHA, fmtNum(ALPHA)), '×', term('najkrótszy przestój (s)', STALL_MIN_S, fmtNum(STALL_MIN_S)), '/', '(', term('wykładnik ogona', ALPHA, fmtNum(ALPHA)), '−', '1', ')'],
    note: `Tak liczy się wartość oczekiwaną dla tego kształtu ogona (pełny opis: lekcja 3.13). Działa tylko dla wykładnika większego niż 1.`,
  };
}

function shareFormula(L: SlimLine, what: string, nom: string, unit: string, tag: string): LiveFormula {
  const v = shareShown(L);
  return {
    result: term(`udział ${what} w sumie`, v.share, fmtPct(v.share, pctDigits(v.share)), tag),
    expr: [term(`${nom} (${unit})`, v.max, fmtFixed(v.max, 1), tag), '/', term(`suma wszystkich (${unit})`, v.sum, fmtFixed(v.sum, 1))],
  };
}

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

const REF_BAND = refCount(REF.inBand);

const predictBand: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BAND,
  title: 'ile średnich w pasie',
  prompt: `Teraz czas przestoju (zawieszenia gry): ${swiatow(WORLDS)} po ${przestojow(N)}. Wartość oczekiwana przestoju to ${fmtNum(STALL_MEAN)} s. **W ilu z ${fmtInt(WORLDS)} światów średnia po ${przestojach(N)} wyjdzie w pasie ±${fmtPct(BAND)} od ${fmtNum(STALL_MEAN)} s?**`,
  input: { type: 'number', min: 0, max: WORLDS, step: 1, unit: 'światów', format: (v) => swiatow(v) },
  hints: [
    `Przy czasie klatki po tylu pomiarach w pasie są wszystkie światy. Zastanów się, czym przestoje różnią się od klatek: czy mają górną granicę?`,
    `Przestój trwa najmniej ${fmtNum(STALL_MIN_S)} s, ale górnej granicy nie ma: trafiają się przestoje po kilkadziesiąt minut. Jeden taki waży w sumie tyle co tysiące krótkich, więc średnia zależy od tego, czy i kiedy się trafi.`,
    `Rachunek referencyjny (${fmtInt(REF.worlds)} światów policzonych w numpy): w pasie kończy ok. ${fmtPct(REF.inBand)} światów. Na ${fmtInt(WORLDS)} światów: ${fmtNum(REF.inBand)} × ${fmtInt(WORLDS)} = ${fmtNum(REF.inBand * WORLDS, 1)}, czyli ok. ${fmtInt(REF_BAND)}.`,
  ],
  explanation: `Przy ciężkim ogonie nawet ${fmtInt(N)} pomiarów to mało: większość światów kończy poza pasem ±${fmtPct(BAND)}, choć ta sama liczba klatek daje lejek węższy niż ułamek procenta.`,
  reveal(answer, state) {
    const s = state as State;
    const k = inBand(s);
    const a = Number(answer);
    const near = Math.min(Math.abs(a - k), Math.abs(a - REF_BAND));
    const verdict = near <= 3 ? 'trafione' : near <= 6 ? 'blisko' : 'daleko';
    const truthText = `${ofWorlds(k, WORLDS)} (zwykle ok. ${fmtInt(REF_BAND)})`;
    const typical = Math.abs(a - k) > 3 && Math.abs(a - REF_BAND) <= 3 ? ` W tym losowaniu wyszło ${ofWorlds(k, WORLDS)}, ale Twoja liczba zgadza się z rachunkiem: zwykle ok. ${fmtInt(REF_BAND)}.` : '';
    if (verdict === 'trafione') return { truthText, verdict, comment: `Dobrze: lejek przestojów zwęża się bardzo wolno.${typical} Przy czasie klatki w pasie byłyby wszystkie światy.` };
    if (a > k && a >= WORLDS - 3)
      return {
        truthText,
        verdict,
        comment: `Tak podpowiada lejek czasu klatki: po ${pomiarach(N)} wszystko w pasie. Przy przestojach jest inaczej — w pasie ${verbFor(k, 'skończył', 'skończyły', 'skończyło')} ${ofWorlds(k, WORLDS)}, zwykle ok. ${fmtInt(REF_BAND)}. Duża próba nie wystarcza, gdy pojedyncze pomiary bywają ogromne.`,
      };
    if (a > k) return { truthText, verdict, comment: `Za dużo: lejek przestojów zwęża się dużo wolniej niż lejek klatek — w pasie ${verbFor(k, 'skończył', 'skończyły', 'skończyło')} ${ofWorlds(k, WORLDS)}, zwykle ok. ${fmtInt(REF_BAND)}. Pojedyncze ogromne przestoje wciąż przesuwają średnie.` };
    return { truthText, verdict, comment: `Za mało: prawo wielkich liczb nadal działa, tylko wolno — w pasie ${verbFor(k, 'skończył', 'skończyły', 'skończyło')} ${ofWorlds(k, WORLDS)}, zwykle ok. ${fmtInt(REF_BAND)}.` };
  },
  samples: { correct: REF_BAND, wrong: WORLDS },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'spokojna',
    title: 'Spokojna średnia',
    what: (s) => {
      const [lo, hi] = spreadAt(s.frames, N);
      return `Na scenie ${swiatow(WORLDS)}: każdy to niezależna powtórka tego samego pomiaru. W każdym zbieramy ${pomiarow(N)} czasu klatki z Areny i po każdej klatce liczymy od nowa średnią ze wszystkich dotychczasowych — to [[średnia bieżąca]] (running mean). Oś pionowa pokazuje ją jako stosunek do wartości oczekiwanej czasu klatki (${msec(FRAME_MEAN)}): 1 znaczy „równo z prawdą”. Oś pozioma to liczba pomiarów na [[skala logarytmiczna|skali logarytmicznej]]. Po ${klatkach(N_MIN)} linie rozchodzą się szeroko, potem zwężają się w lejek. Po ${klatkach(N)} wszystkie średnie leżą między ${msec(lo)} a ${msec(hi)}.`;
    },
    why: (s) => {
      const [lo, hi] = spreadAt(s.frames, N);
      const dev = Math.max(Math.abs(lo / FRAME_MEAN - 1), Math.abs(hi / FRAME_MEAN - 1));
      return `To [[prawo wielkich liczb]] z lekcji 2.1, tylko dla średniej zamiast częstości. [[częstość|Częstość]] też była średnią: średnią z zer i jedynek (1 — przycięcie, 0 — gładko). Średnia czasów zachowuje się tak samo: im więcej pomiarów, tym bliżej [[wartość oczekiwana|wartości oczekiwanej]] z lekcji 2.9. Tu największe odchylenie od niej po ${klatkach(N)} to ${fmtPct(dev, 2)}, więc pas ±${fmtPct(BAND)} jest przy tym lejku bardzo szeroki. Sprawdźmy, czy przy innym wskaźniku taka sama próba wystarczy.`;
    },
    formulas: (s) => {
      const i = typ(s);
      const m = meanFromSum(s.frames.lines[i]);
      const m2 = roundTo(m.mean, 2);
      const e2 = roundTo(FRAME_MEAN, 2);
      return [
        {
          result: term(`średnia bieżąca po ${fmtInt(N)} (świat nr ${fmtInt(i + 1)}), ms`, m.mean, fmtFixed(m.mean, 2), 'swiat'),
          expr: [term(`suma pierwszych ${fmtInt(N)} czasów klatki (ms)`, m.sum, fmtFixed(m.sum, 1), 'swiat'), '/', term('liczba pomiarów', N, fmtInt(N))],
        },
        {
          result: term('wysokość na osi pionowej', m2 / e2, fmtFixed(m2 / e2, 3), 'swiat'),
          expr: [term('średnia bieżąca (ms)', m2, fmtFixed(m2, 2), 'swiat'), '/', term('wartość oczekiwana (ms)', e2, fmtFixed(e2, 2), 'prawda')],
          note: 'To wysokość końca wyróżnionej linii.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'spokojna' }),
    animate: {
      duration: 4.5,
      frame: (prev, next, t) => calmFrame(prev, next, t),
      lead: `Zbieramy klatki we wszystkich ${fmtCountCase(WORLDS, 'świecie', 'światach')} naraz; po każdej klatce każda linia dostaje nową średnią ze wszystkich dotychczasowych klatek.`,
    },
  },
  {
    id: 'ogon',
    title: 'Ciężki ogon',
    predict: predictBand,
    what: (s) => {
      const k = inBand(s);
      const [x1, x2] = TAIL_EXAMPLES;
      const tail = (x: number): string => `(${fmtNum(STALL_MIN_S)} / ${fmtNum(x)}) do potęgi ${fmtNum(ALPHA)}, czyli ok. ${tailPct(tailProb(x))}`;
      return `Teraz inny wskaźnik, liczony tym samym sposobem: czas przestoju (zawieszenia gry) w sekundach. Najkrótszy przestój trwa ${fmtNum(STALL_MIN_S)} s, górnej granicy nie ma. Długie przestoje są rzadkie, ale nie znikają: szansa przestoju dłuższego niż ${fmtNum(x1)} s to ${tail(x1)}, a dłuższego niż ${fmtNum(x2)} s — ${tail(x2)}. Liczba ${fmtNum(ALPHA)} w potędze to [[wykładnik ogona]] (tail index): im mniejsza, tym wolniej maleje szansa bardzo długich przestojów. Połowa przestojów trwa krócej niż ${sec(STALL_MEDIAN)}, a wartość oczekiwana to ${fmtNum(STALL_MEAN)} s. Pomarańczowe linie idą schodkami: długo opadają, aż jeden długi przestój podbije je w górę. ${SLOW_FUNNEL} Po ${przestojach(N)} w pasie ±${fmtPct(BAND)} ${verbFor(k, 'kończy', 'kończą', 'kończy')} ${ofWorlds(k, WORLDS)} — zwykle ok. ${fmtInt(REF_BAND)} (rachunek na ${fmtCountCase(REF.worlds, 'świecie', 'światach')}: ok. ${fmtPct(REF.inBand)}).`;
    },
    why: () =>
      `Ta sama definicja średniej, zupełnie inne zachowanie. Przestoje mają ciężki ogon (heavy tail, lekcja 1.7): rzadkie, ogromne wartości. Prawo wielkich liczb nadal obowiązuje, bo wartość oczekiwana istnieje, ale działa w ślimaczym tempie: z rachunku po ${pomiarach(N)} środkowe ${fmtPct(1 - 2 * REF.qLevel)} światów kończy aż między ${sec(REF.q05)} a ${sec(REF.q95)}. Dlaczego tak wolno? Następny krok sprawdzi, ile waży jeden pomiar.`,
    formulas: (s) => [stallMeanFormula(), shareOfWorlds('odsetek światów w pasie', inBand(s), 'światy w pasie', 'pas')],
    apply: (s) => ({ ...s, phase: 'ogon' }),
    animate: {
      duration: 5,
      frame: (prev, next, t) => tailFrame(prev, next, t),
      lead: 'Zbieramy przestoje we wszystkich światach naraz. Patrz na pomarańczowe linie.',
    },
  },
  {
    id: 'udzial',
    title: 'Jeden pomiar waży tyle co tysiące',
    what: (s) => {
      const i = typ(s);
      const f = shareShown(s.frames.lines[i]);
      const p = shareShown(s.stalls.lines[i]);
      const [lo, hi] = shareRange(s.stalls);
      const j = s.stalls.lines[i].jumps.length;
      const jumps =
        j === 0
          ? `Na tej linii od ${pomiarow(JUMP_FROM)} nie było ani jednego skoku o ponad ${fmtPct(JUMP)}.`
          : `Kropki na wyróżnionej linii to skoki: miejsca, gdzie jeden przestój podniósł średnią bieżącą o ponad ${fmtPct(JUMP)}. Od ${pomiarow(JUMP_FROM)} ${verbFor(j, 'był', 'były', 'było')} ${skokow(j)}.`;
      return `Bierzemy jeden świat, nr ${fmtInt(i + 1)} — środkowy z ${fmtInt(WORLDS)} pod względem udziału największego przestoju — i pytamy: jaką część sumy wszystkich pomiarów daje ten jeden największy? Pasek pod wykresem to cała suma, kolorowy kawałek — największy pomiar. Czas klatki: najdłuższa klatka trwała ${msec(f.max, 1)}, czyli ${pctAuto(f.share)} sumy — kawałka nie widać. Przestój: najdłuższy trwał ${sec(p.max, 1)}, czyli ${pctAuto(p.share)} sumy. W pozostałych światach ten udział wynosi od ${pctAuto(lo)} do ${pctAuto(hi)}; z rachunku zwykle ok. ${fmtPct(REF.shareMedian, 1)}, czasem kilkadziesiąt procent. ${jumps}`;
    },
    why: () =>
      `Przy ciężkim ogonie rzadkie olbrzymy niosą dużą część sumy. Dopóki żaden się nie trafi, średnia jest za niska i powoli opada; gdy się trafi — skacze. Przy czasie klatki nic takiego nie grozi: najdłuższa klatka to ułamek promila sumy, więc żadna pojedyncza klatka nie ruszy średniej. Stąd przewidywanie na następny krok: skoro olbrzymy są rzadkie, większość światów ich „nie dostała” i powinna kończyć poniżej prawdy.`,
    formulas: (s) => {
      const i = typ(s);
      return [
        { ...shareFormula(s.stalls.lines[i], 'najdłuższego przestoju', 'najdłuższy przestój', 's', 'udzial-przestoju'), note: `Świat nr ${fmtInt(i + 1)}, wszystkie ${przestojow(N)}.` },
        shareFormula(s.frames.lines[i], 'najdłuższej klatki', 'najdłuższa klatka', 'ms', 'udzial-klatki'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'udzial' }),
  },
  {
    id: 'zaniza',
    title: 'Większość światów zaniża',
    what: (s) => {
      const k = below(s);
      return `Liczymy, ile pomarańczowych linii kończy się pod linią wartości oczekiwanej (${fmtNum(STALL_MEAN)} s): ${ofWorlds(k, WORLDS)}. Te linie są pełne, linie kończące nad nią — blade. Rachunek na ${fmtCountCase(REF.worlds, 'świecie', 'światach')}: poniżej kończy ok. ${fmtPct(REF.below)}, czyli zwykle ok. ${fmtInt(refCount(REF.below))} z ${fmtInt(WORLDS)}.`;
    },
    why: () =>
      `Wartość oczekiwana ${fmtNum(STALL_MEAN)} s zawiera wkład olbrzymów: przestojów tak długich i rzadkich, że typowa próba, nawet ${pomiarow(N)}, nie trafia na odpowiednio duże. Średnia z takiej próby najczęściej wychodzi więc za mała, a rzadsze próby z olbrzymem — za duże. Objaw w telemetrii: „średnia rośnie, gdy zbierzemy więcej danych”. A co, jeśli ogon jest jeszcze cięższy?`,
    formulas: (s) => [shareOfWorlds('odsetek światów poniżej wartości oczekiwanej', below(s), 'światy poniżej', 'ponizej')],
    apply: (s) => ({ ...s, phase: 'zaniza' }),
  },
  {
    id: 'bez-sredniej',
    title: 'Gdy średniej nie ma',
    what: (s) => {
      const [lo, hi] = spreadAt(s.heavy, N);
      return `Ten sam przepis i te same liczby losowe, tylko wykładnik ogona spada z ${fmtNum(ALPHA)} do ${fmtNum(ALPHA_HEAVY)}: długie przestoje robią się jeszcze dłuższe. Stosunku do wartości oczekiwanej nie da się już policzyć, więc oś pionowa jest teraz w sekundach (skala logarytmiczna). Linie rosną skokami i nie uspokajają się: po ${przestojach(N)} średnie leżą między ${sec(lo, 1)} a ${sec(hi, 1)}. Przerywana linia na wysokości ${sec(STALL_MEAN, 1)} to dla porównania wartość oczekiwana przy wykładniku ${fmtNum(ALPHA)}.`;
    },
    why: () =>
      `Wzór z kroku ${krok('ogon')}, wykładnik × najkrótszy przestój / (wykładnik − 1), działa tylko dla wykładnika większego niż 1. Przy ${fmtNum(ALPHA_HEAVY)} mianownik wychodzi ujemny — to znak, że wartość oczekiwana nie istnieje: jest nieskończona, bo wkład coraz dłuższych przestojów w sumę nie ma końca. Prawo wielkich liczb nie ma wtedy do czego doprowadzić: każda średnia z danych mówi tylko, ile olbrzymów akurat się trafiło. To granica prawa — wymaga istniejącej wartości oczekiwanej. Co w takim razie raportować?`,
    formulas: (s) => {
      const i = typ(s);
      const m = meanFromSum(s.heavy.lines[i]);
      const m09 = roundTo(m.mean, 2);
      const m12 = roundTo(last(s.stalls.lines[i]), 2);
      return [
        {
          result: term(`średnia po ${fmtInt(N)} przy wykładniku ${fmtNum(ALPHA_HEAVY)} (świat nr ${fmtInt(i + 1)}), s`, m.mean, fmtFixed(m.mean, 2), 'swiat'),
          expr: [term('suma przestojów (s)', m.sum, fmtFixed(m.sum, 1), 'swiat'), '/', term('liczba pomiarów', N, fmtInt(N))],
        },
        {
          result: term(`ile razy więcej niż przy wykładniku ${fmtNum(ALPHA)} (ten sam świat)`, m09 / m12, fmtFixed(m09 / m12, 1), 'swiat'),
          expr: [term(`średnia przy wykładniku ${fmtNum(ALPHA_HEAVY)} (s)`, m09, fmtFixed(m09, 2), 'swiat'), '/', term(`średnia przy wykładniku ${fmtNum(ALPHA)} (s)`, m12, fmtFixed(m12, 2))],
          note: 'Te same liczby losowe, tylko cięższy ogon: każdy przestój jest dłuższy, a najdłuższe — wielokrotnie.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'bez-sredniej' }),
    animate: {
      duration: 5,
      frame: (prev, next, t) => heavyFrame(prev, next, t),
      lead: `Przełączamy oś pionową na sekundy, a potem przesuwamy wykładnik ogona z ${fmtNum(ALPHA)} na ${fmtNum(ALPHA_HEAVY)}.`,
    },
  },
  {
    id: 'odpowiedz',
    title: 'Co robić — odpowiedź',
    what: (s) => {
      const k = medInBand(s);
      return `Wracamy do przestojów z wykładnikiem ${fmtNum(ALPHA)}, tych samych ${fmtInt(WORLDS)} światów. Zamiast średniej liczymy medianę bieżącą: środkowy z dotychczasowych przestojów. Pomarańczowe linie pokazują ją jako stosunek do prawdziwej mediany (${sec(STALL_MEDIAN)}), niebieskie — jak wcześniej, średnią czasu klatki. Mediany zwężają się w lejek jak czas klatki: po ${przestojach(N)} w pasie ±${fmtPct(BAND)} ${verbFor(k, 'jest', 'są', 'jest')} ${ofWorlds(k, WORLDS)}.\n\nOdpowiedź na pytanie z początku: skoki średniej przestoju między ok. ${fmtFixed(REF.q05, 1)} a ${fmtFixed(REF.q95, 1)} s to nie błąd pomiaru, tylko natura ciężkiego ogona. Pojedyncze ogromne przestoje przesuwają średnią, która zbiega bardzo wolno, a przy jeszcze cięższym ogonie wcale.`;
    },
    why: () =>
      `Reguła do zapamiętania: duża próba nie gwarantuje stabilnej średniej. Zanim jej zaufasz, policz, ile ze średniej robią największe wartości (udział największego w sumie). Przy ciężkim ogonie raportuj [[mediana|medianę]] i wysokie percentyle, średnią ucinaną (lekcja 1.3) albo średnią z logarytmów (lekcja 3.20), a obok średniej — zawsze ten udział. Pełny opis kształtu przestojów i wykładnika ogona: lekcja 3.13.`,
    formulas: (s) => {
      const i = typ(s);
      const m = roundTo(last(s.median.lines[i]), 3);
      const t = roundTo(STALL_MEDIAN, 3);
      return [
        {
          result: term('wysokość na osi pionowej', m / t, fmtFixed(m / t, 3), 'swiat'),
          expr: [term(`mediana bieżąca po ${fmtInt(N)} (świat nr ${fmtInt(i + 1)}), s`, m, fmtFixed(m, 3)), '/', term('prawdziwa mediana (s)', t, fmtFixed(t, 3), 'prawda')],
        },
        shareOfWorlds('odsetek median w pasie', medInBand(s), 'mediany w pasie', 'pas'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.14: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (kryteria: tests/lessons/2.14.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_2_14 = 70;

const lesson: Lesson<State> = {
  id: '2.14',
  title: 'Kiedy średnia przestaje skakać?',
  part: 2,
  level: 'pogłębienie',
  requires: ['2.1', '2.9'],
  defaultSeed: DEFAULT_SEED_2_14,
  question: `Średni czas klatki w Arenie liczony z kolejnych klatek uspokaja się po kilkuset pomiarach. Ale średni czas przestoju (zawieszenia gry) skacze jeszcze po ${przestojach(N_MAX)}: raz wychodzi ${fmtFixed(REF.q05, 1)} s, raz ${fmtFixed(REF.q95, 1)} s. Czy to błąd pomiaru? **Kiedy wolno ufać średniej z dużej próby?**`,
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

/** Do testów. */
export const _test = { typ, inBand, below, medInBand };
