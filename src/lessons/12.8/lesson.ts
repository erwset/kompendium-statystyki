/** Lekcja 12.8 — Wydajność: średni FPS = klatki / czas, „1% najgorszych”, przycięcia jako zdarzenia, warstwy. */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step, TableOverlay } from '../../engine/types';
import {
  ARENA_MS, DEFAULT_SEED_12_8, EXPECTED_DROP, FLIGHT_FPS, FLIGHT_FRAMES, FLIGHT_SECONDS, FLIGHT_SEG_MEAN, LAYERS, SEG_FPS, SEGMENTS, STUTTER_CHANCE, STUTTER_MS, TARAS_MS, THRESHOLD_MS,
  type Arena, type Methods, arenaMinute, countAbove, dropOption, expectedMs, flight, guessVerdict, methods, perMinute, perMinuteNaive, round, smoothness, stepNo, zoneName,
} from './model';
import { LAYERS_CAPTION, arenaScene, flightScene, fps1, layersScene, segmentTable } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; arena: Arena | null }

let mCache: Methods | null = null;
export const flightMethods = (env: Env): Methods => (mCache ??= methods(flight(env)));
const f1 = (v: number): string => fmtFixed(v, 1);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const NAMES = SEGMENTS.map((s) => zoneName(s.zone));
/** „Taras 0,01 × 60 000 / (10 + 0,01 × 100) = 600 / 11 ≈ 55” — przycięcia na minutę z doliczonym czasem przycięć. */
export function withStutterTime(name: string, baseMs: number): string {
  const num = STUTTER_CHANCE * 60000, den = expectedMs(baseMs, STUTTER_CHANCE, STUTTER_MS);
  return `${name} ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(60000)} / (${fmtNum(baseMs)} + ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(STUTTER_MS)}) = ${fmtNum(num)} / ${fmtNum(den)} ≈ ${fmtInt(perMinute(baseMs, STUTTER_CHANCE, STUTTER_MS))}`;
}

// ───────────── widoki ─────────────

const CAPTIONS: Record<number, string> = {
  0: 'Pasek: odcinki przelotu na osi czasu. Kreski nad nim to co setna klatka — gęściej tam, gdzie klatki są krótsze.',
  1: 'Pasek: odcinki przelotu. Kreski: co setna klatka. Tabela: klatki i FPS każdego odcinka.',
  2: 'Szary słupek: średnia trzech FPS odcinków (narzędzie A).',
  3: 'Słupek w kolorze wyniku: klatki przez łączny czas (narzędzie B).',
  4: 'Ten sam słupek: 1 000 przez średni czas klatki daje tę samą liczbę.',
  5: 'Pomarańczowe kreski: chwilowy FPS każdej klatki. Pomarańczowy słupek: ich zwykła średnia (skrypt kolegi).',
  9: 'Dobra średnia to słupek „klatki / czas”; szary i pomarańczowy to dwie złe średnie.',
};
const EMPH: Record<number, string[]> = { 2: ['srednia-odcinkow'], 3: ['srednia-dobra'], 4: ['srednia-dobra'], 5: ['srednia-chwilowych', 'klatki'], 9: ['srednia-dobra'] };

function flightView(phase: number, env: Env, comb = phase >= 5 ? 1 : 0, barGrow = 1): SceneSpec {
  const m = flightMethods(env);
  const bars = phase >= 5 ? 3 : phase >= 3 ? 2 : phase >= 2 ? 1 : 0;
  return flightScene(flight(env), m, { bars, barGrow, comb, table: phase >= 1 ? segmentTable(m, phase >= 3, 'Trzy odcinki przelotu') : null, emphasize: EMPH[phase], caption: CAPTIONS[phase] });
}

export function arenaTable(a: Arena): TableOverlay {
  const w = smoothness(a.ms), b = smoothness(a.smooth);
  return {
    kind: 'table', id: 'arena', columns: ['z przycięciami', 'bez przycięć'],
    rows: [
      { header: 'średni FPS', cells: [{ text: f1(w.fps), tag: 'sredni-fps' }, { text: f1(b.fps) }] },
      { header: 'mediana [ms]', cells: [{ text: f1(w.median), tag: 'mediana' }, { text: f1(b.median) }] },
      { header: 'p95 [ms]', cells: [{ text: f1(w.p95) }, { text: f1(b.p95) }] },
      { header: '1% najgorszych [FPS]', cells: [{ text: f1(w.low), tag: 'najgorsze', strong: true }, { text: f1(b.low) }] },
    ],
  };
}

function arenaView(a: Arena, showThreshold: boolean): SceneSpec {
  const w = smoothness(a.ms);
  return arenaScene(a.ms, {
    threshold: THRESHOLD_MS, showThreshold, median: w.median, worstMs: w.worstMs, table: arenaTable(a),
    emphasize: showThreshold ? ['przyciecia', 'prog'] : ['najgorsze'],
    caption: showThreshold ? `Pomarańczowe kropki: przycięcia, czyli klatki ponad progiem ${fmtInt(THRESHOLD_MS)} ms (przerywana linia w kolorze wyniku).` : 'Niebieska linia: czas każdej klatki (co druga, wszystkie długie). Pomarańczowe kropki: przycięte klatki. Z prawej histogram.',
  });
}

const view = (s: State, env: Env): SceneSpec => {
  if ((s.phase === 6 || s.phase === 7) && s.arena) return arenaView(s.arena, s.phase === 7);
  if (s.phase === 8) return layersScene(LAYERS, { caption: LAYERS_CAPTION, emphasize: ['calosc'] });
  return flightView(s.phase, env);
};

// ───────────── liczby kroków ─────────────

export function arenaNumbers(a: Arena): { n: number; flagged: number; count: number; w: ReturnType<typeof smoothness>; b: ReturnType<typeof smoothness>; drop: number } {
  const w = smoothness(a.ms), b = smoothness(a.smooth);
  let flagged = 0;
  for (let i = 0; i < a.ms.length; i++) if (a.ms[i] > a.smooth[i]) flagged++;
  return { n: a.ms.length, flagged, count: countAbove(a.ms, THRESHOLD_MS), w, b, drop: 1 - round(w.fps, 1) / round(b.fps, 1) };
}

const segFormulas = (m: Methods): LiveFormula[] => m.rows.map((r, k) => ({
  result: term(`FPS odcinka: ${NAMES[k]}`, r.fps, f1(r.fps), `odcinek-${k}`),
  expr: [term('klatki odcinka', r.frames, fmtInt(r.frames), 'klatki'), '/', term('sekundy odcinka', r.seconds, fmtInt(r.seconds))],
}));

const segMeanFormula = (m: Methods): LiveFormula => ({
  result: term('średnia odcinków', m.segMean, f1(m.segMean), 'srednia-odcinkow'),
  expr: ['(', ...m.rows.flatMap((r, k) => [...(k > 0 ? ['+'] : []), term(`FPS: ${NAMES[k]}`, r.fps, f1(r.fps), `odcinek-${k}`)]), ')', '/', term('liczba odcinków', m.rows.length, fmtInt(m.rows.length))],
});

const overallFormula = (m: Methods): LiveFormula => ({
  result: term('średni FPS', m.overall, f1(m.overall), 'srednia-dobra'),
  expr: [term('liczba klatek', m.frames, fmtInt(m.frames), 'klatki'), '/', term('łączny czas [s]', m.seconds, fmtInt(m.seconds))],
});

const weightedFormula = (m: Methods): LiveFormula => ({
  result: term('średnia ważona czasem', m.overall, f1(m.overall), 'srednia-dobra'),
  expr: ['(', ...m.rows.flatMap((r, k) => [...(k > 0 ? ['+'] : []), term(`czas: ${NAMES[k]} [s]`, r.seconds, fmtInt(r.seconds)), '×', term(`FPS: ${NAMES[k]}`, r.fps, f1(r.fps), `odcinek-${k}`)]), ')', '/', term('łączny czas [s]', m.seconds, fmtInt(m.seconds))],
  note: 'Każdy odcinek waży tyle, ile trwał.',
});

const instantFormula = (m: Methods): LiveFormula => ({
  result: term('średnia chwilowych FPS', m.instant, f1(m.instant), 'srednia-chwilowych'),
  expr: ['(', ...m.rows.flatMap((r, k) => [...(k > 0 ? ['+'] : []), term(`klatki: ${NAMES[k]}`, r.frames, fmtInt(r.frames), 'klatki'), '×', term(`FPS: ${NAMES[k]}`, r.fps, f1(r.fps))]), ')', '/', term('liczba klatek', m.frames, fmtInt(m.frames))],
  note: 'Każda klatka to jeden głos, więc szybkie odcinki głosują częściej.',
});

const instantSum = (m: Methods): number => m.rows.reduce((a, r) => a + r.frames * r.fps, 0);
const rowsText = (m: Methods, f: (r: Methods['rows'][number]) => string): string => m.rows.map(f).join(' + ');

// ───────────── predykcje ─────────────

export const PREDICT_FPS = '12.8-p-sredni-fps';
export const PREDICT_DROP = '12.8-p-spadek';

const predictFps: PredictTask = {
  kind: 'predykcja', id: PREDICT_FPS, title: 'średnia z całego przelotu',
  prompt: `Przelot trwał ${fmtInt(FLIGHT_SECONDS)} s: ${SEGMENTS.map((s, k) => `${NAMES[k]} ${fmtInt(s.seconds)} s przy ${fmtNum(SEG_FPS[k], 1)} FPS`).join(', ')}. **Ile klatek na sekundę wyszło średnio w całym przelocie?**`,
  input: { type: 'number', min: 0, max: 200, step: 0.1, unit: 'FPS', format: (v) => `${fmtNum(v, 1)} FPS` },
  hints: [
    'Zastanów się, czy każdy odcinek powinien ważyć tyle samo, skoro trwały różnie długo.',
    'Policz, ile klatek powstało w całym przelocie i ile sekund trwał.',
    `Klatki: ${SEGMENTS.map((s, k) => fmtInt(s.seconds * SEG_FPS[k])).join(' + ')} = ${fmtInt(FLIGHT_FRAMES)}; czas: ${fmtInt(FLIGHT_SECONDS)} s; średnio ${fmtInt(FLIGHT_FRAMES)} / ${fmtInt(FLIGHT_SECONDS)} = ${f1(FLIGHT_FPS)} FPS.`,
  ],
  explanation: 'Średnia z całego przelotu to wszystkie klatki podzielone przez cały czas. Odcinki ważą tyle, ile trwały.',
  revealAt: 'klatki-czas',
  reveal: (answer, _state, env) => {
    const m = flightMethods(env), g = Number(answer), v = guessVerdict(g, m);
    const comment = v === 'trafione' ? 'Tak: wszystkie klatki przez cały czas.'
      : Math.abs(g - m.segMean) <= 1.5 ? `To średnia trzech FPS odcinków (${f1(m.segMean)}): każdy odcinek dostał ten sam głos, choć ${NAMES[0]} trwał ${krotnie(m.rows[0].seconds / m.rows[1].seconds)} dłużej niż ${NAMES[1]}.`
        : Math.abs(g - m.instant) <= 1.5 ? `To średnia chwilowych FPS po klatkach (${f1(m.instant)}): szybkie klatki głosują częściej. Wrócimy do niej w kroku ${stepNo('chwilowe')}.`
          : 'Policz wszystkie klatki i podziel przez wszystkie sekundy.';
    return { truthText: fps1(m.overall), verdict: v, comment };
  },
  samples: { correct: round(FLIGHT_FPS, 1), wrong: round(FLIGHT_SEG_MEAN, 1) },
};

const DROP_TEXT = { 'piec-procent': `o ok. ${fmtPct(EXPECTED_DROP)}`, polowa: 'o połowę', 'piec-razy': `ponad ${fmtInt(STUTTER_MS / ARENA_MS)} razy` } as const;
const predictDrop: PredictTask = {
  kind: 'predykcja', id: PREDICT_DROP, title: 'spadek średniego FPS',
  prompt: `Teraz jedna minuta Areny na średnim sprzęcie (${fmtNum(1000 / ARENA_MS, 1)} FPS). Dokładamy [[przycięcie|przycięcia]] (stutter): średnio raz na ${fmtInt(1 / STUTTER_CHANCE)} klatek jedna klatka trwa o ${fmtInt(STUTTER_MS)} ms dłużej. **O ile spadnie średni FPS?**`,
  input: { type: 'choice', options: (['piec-procent', 'polowa', 'piec-razy'] as const).map((id) => ({ id, text: DROP_TEXT[id] })) },
  hints: [
    'Pomyśl, jaką część wszystkich klatek dotyka zmiana.',
    'Średni czas klatki rośnie o szansę przycięcia × długość przycięcia.',
    `${fmtNum(ARENA_MS)} + ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(STUTTER_MS)} = ${fmtNum(ARENA_MS + STUTTER_CHANCE * STUTTER_MS)} ms, a ${fmtInt(1000)} / ${fmtNum(ARENA_MS + STUTTER_CHANCE * STUTTER_MS)} = ${f1(1000 / (ARENA_MS + STUTTER_CHANCE * STUTTER_MS))} FPS zamiast ${f1(1000 / ARENA_MS)}.`,
  ],
  explanation: `Przycięcia dokładają średnio ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(STUTTER_MS)} ms do każdej klatki, więc średni FPS spada tylko o kilka procent.`,
  reveal: (answer, state) => {
    const a = arenaNumbers((state as State).arena!);
    const right = dropOption(a.drop), v = answer === right ? 'trafione' : 'daleko';
    return {
      truthText: `spadek o ${fmtPct(a.drop)} (${fps1(a.b.fps)} → ${fps1(a.w.fps)})`, verdict: v,
      comment: v === 'trafione' ? 'Tak: średnia ledwo drgnęła. Zobacz za to, co dzieje się z najdłuższymi klatkami.'
        : 'Przycięta jest tylko jedna klatka na sto, a reszta trwa tyle co przedtem. Średnia prawie stoi — ale najdłuższe klatki zmieniają się ogromnie.',
    };
  },
  samples: { correct: 'piec-procent', wrong: 'polowa' },
};

// ───────────── kroki ─────────────

const flightStep = (phase: number) => (s: State): State => ({ ...s, phase });

const steps: Array<Step<State>> = [
  {
    id: 'odcinki', title: 'Trzy odcinki',
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Przelot ma trzy odcinki. Na każdym liczymy [[fps|FPS]] odcinka: klatki podzielone przez sekundy. ${m.rows.map((r, k) => `${NAMES[k]}: ${fmtInt(r.frames)} / ${fmtInt(r.seconds)} = ${f1(r.fps)} FPS`).join('; ')}. Kreski nad paskiem czasu to co setna klatka: gdzie klatki są krótsze, stoją gęściej.`;
    },
    why: 'FPS jednego odcinka jest prosty: wszystkie klatki przez czas. Kłopot zaczyna się, gdy trzy liczby trzeba połączyć w jedną dla całego przelotu.',
    formulas: (_s, env) => segFormulas(flightMethods(env)),
    apply: flightStep(1),
  },
  {
    id: 'srednia-odcinkow', title: 'Średnia z trzech liczb', predict: predictFps,
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Narzędzie A dodaje trzy FPS odcinków i dzieli przez ich liczbę: (${rowsText(m, (r) => f1(r.fps))}) / ${fmtInt(m.rows.length)} = ${f1(m.segMean)} FPS. Szary słupek pokazuje tę liczbę.`;
    },
    why: `To liczba, którą zaraz odrzucimy. W kroku ${stepNo('klatki-czas')} policzymy wprost, ile klatek powstało i w jakim czasie.`,
    formulas: (_s, env) => [segMeanFormula(flightMethods(env))],
    apply: flightStep(2),
  },
  {
    id: 'klatki-czas', title: 'Klatki przez czas',
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Liczymy wprost: wszystkie klatki przez cały czas. (${rowsText(m, (r) => fmtInt(r.frames))}) / ${fmtInt(m.seconds)} s, czyli ${fmtInt(m.frames)} / ${fmtInt(m.seconds)} = ${f1(m.overall)} FPS. To [[średni FPS]] (average FPS). Tę samą liczbę daje [[średnia ważona]] FPS odcinków z wagą czasu: (${rowsText(m, (r) => `${fmtInt(r.seconds)} × ${f1(r.fps)}`)}) / ${fmtInt(m.seconds)} = ${f1(m.overall)}.`;
    },
    why: (_s, env) => {
      const m = flightMethods(env);
      return `${NAMES[0]} trwał ${krotnie(m.rows[0].seconds / m.rows[1].seconds)} dłużej niż ${NAMES[1]}, więc waży ${krotnie(m.rows[0].seconds / m.rows[1].seconds)} więcej. Narzędzie A dało każdemu odcinkowi ten sam głos, choć trwały różnie długo — stąd zaniżone ${f1(m.segMean)}.`;
    },
    formulas: (_s, env) => [overallFormula(flightMethods(env)), weightedFormula(flightMethods(env))],
    apply: flightStep(3),
  },
  {
    id: 'czasy-klatek', title: 'Uśredniaj czasy klatek, nie FPS',
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Ten sam wynik z drugiej strony. Średni [[czas klatki]] = łączny czas / liczba klatek: ${fmtInt(m.totalMs)} ms / ${fmtInt(m.frames)}, czyli ${fmtFixed(m.meanMs, 2)} ms. Zamieniamy go na FPS: ${fmtInt(1000)} / ${fmtFixed(m.meanMs, 2)} = ${f1(1000 / Number(m.meanMs.toFixed(2)))}.`;
    },
    why: 'Reguła: najpierw średnia z czasów klatek, dopiero potem zamiana na FPS. Odwrotność średniej to nie średnia odwrotności (lekcja 3.20), więc kolejność ma znaczenie. Ten przepis działa dla odcinków każdej długości.',
    formulas: (_s, env) => {
      const m = flightMethods(env), shown = Number(m.meanMs.toFixed(2));
      return [
        { result: term('średni czas klatki [ms]', m.meanMs, fmtFixed(m.meanMs, 2), 'srednia-dobra'), expr: [term('łączny czas [ms]', m.totalMs, fmtInt(m.totalMs)), '/', term('liczba klatek', m.frames, fmtInt(m.frames), 'klatki')] },
        { result: term('średni FPS', 1000 / shown, f1(1000 / shown), 'srednia-dobra'), expr: [term('milisekundy w sekundzie', 1000, fmtInt(1000)), '/', term('średni czas klatki [ms]', shown, fmtFixed(shown, 2))] },
      ];
    },
    apply: flightStep(4),
  },
  {
    id: 'chwilowe', title: 'Trzecia liczba: średnia chwilowych FPS',
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Skrypt kolegi zamienia każdą klatkę na [[chwilowy FPS]] (instantaneous FPS) = ${fmtInt(1000)} / czas tej klatki i uśrednia po klatkach: (${rowsText(m, (r) => `${fmtInt(r.frames)} × ${f1(r.fps)}`)}) / ${fmtInt(m.frames)}, czyli ${fmtInt(instantSum(m))} / ${fmtInt(m.frames)} = ${f1(m.instant)} FPS. Klatki szybkie są liczniejsze, więc „głosują” częściej.\n\nDobra liczba to [[średnia harmoniczna]] (harmonic mean) chwilowych FPS = liczba wartości / suma odwrotności. Odwrotność chwilowego FPS to czas klatki w sekundach, więc suma odwrotności to łączny czas: ${fmtInt(m.frames)} / ${fmtInt(m.seconds)} = ${f1(m.overall)}.`;
    },
    why: 'Tak rozpoznasz błąd w każdej tabeli z kolumną `fps`: wiersz to klatka, więc szybkie fragmenty mają więcej wierszy i zawyżają zwykłą średnią.',
    formulas: (_s, env) => {
      const m = flightMethods(env);
      return [instantFormula(m), {
        result: term('średnia harmoniczna', m.overall, f1(m.overall), 'srednia-dobra'),
        expr: [term('liczba wartości (klatek)', m.frames, fmtInt(m.frames), 'klatki'), '/', term('suma odwrotności chwilowych FPS [s]', m.seconds, fmtInt(m.seconds))],
      }];
    },
    apply: flightStep(5),
    animate: {
      duration: 2, lead: 'Każda kreska grzebienia dostaje swój FPS: im krótsza klatka, tym wyższa kreska.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : flightView(5, env, ease(Math.min(1, t * 1.6)), ease(Math.max(0, t * 1.6 - 0.6)))),
    },
  },
  {
    id: 'ogon', title: 'Płynność to ogon, nie średnia', predict: predictDrop,
    what: (s) => {
      const a = arenaNumbers(s.arena!);
      return `Minuta Areny z [[przycięcie|przycięciami]] (stutter): w tym losowaniu ${fmtCount(a.n, 'klatka', 'klatki', 'klatek')}, a ${fmtInt(a.flagged)} z nich ${verbFor(a.flagged, 'trwa', 'trwają', 'trwa')} o ${fmtInt(STUTTER_MS)} ms dłużej. Średni FPS spada z ${f1(a.b.fps)} do ${f1(a.w.fps)}, czyli o ${fmtPct(a.drop)}. [[mediana|Mediana]] czasu klatki prawie stoi: ${f1(a.b.median)} → ${f1(a.w.median)} ms; p95 (95. [[percentyl]]): ${f1(a.b.p95)} → ${f1(a.w.p95)} ms.\n\nZa to [[1% najgorszych klatek]] (1% low) — średnia z najdłuższego 1% klatek, tu ${fmtCount(a.w.worstCount, 'klatki', 'klatek', 'klatek')} — rośnie z ${f1(a.b.worstMs)} do ${f1(a.w.worstMs)} ms. W FPS: ${fmtInt(1000)} / ${f1(a.w.worstMs)} = ${f1(a.w.low)} zamiast ${f1(a.b.low)}.`;
    },
    why: (s) => {
      const a = arenaNumbers(s.arena!);
      return `Średnia prawie nie drgnęła, a gracz czuje szarpnięcie ${fmtCount(a.flagged, 'raz', 'razy', 'razy')} w ciągu minuty. O płynności mówi ogon rozkładu czasu klatki, nie jego środek.`;
    },
    formulas: (s) => {
      const a = arenaNumbers(s.arena!);
      return [
        { result: term('średni FPS z przycięciami', a.w.fps, f1(a.w.fps), 'sredni-fps'), expr: [term('liczba klatek', a.n, fmtInt(a.n), 'klatki'), '/', term('łączny czas [s]', a.w.seconds, fmtFixed(a.w.seconds, 2))] },
        { result: term('średni FPS bez przycięć', a.b.fps, f1(a.b.fps)), expr: [term('liczba klatek', a.n, fmtInt(a.n), 'klatki'), '/', term('łączny czas bez przycięć [s]', a.b.seconds, fmtFixed(a.b.seconds, 2))] },
        { result: term('1% najgorszych [FPS]', a.w.low, f1(a.w.low), 'najgorsze'), expr: [term('milisekundy w sekundzie', 1000, fmtInt(1000)), '/', term('średnia z najdłuższego 1% klatek [ms]', a.w.worstMs, f1(a.w.worstMs), 'najgorsze')] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 6, arena: arenaMinute(env) }),
  },
  {
    id: 'przyciecia', title: 'Przycięcia jako zdarzenia',
    what: (s) => {
      const a = arenaNumbers(s.arena!);
      return `Ustalamy definicję: [[przycięcie]] to klatka dłuższa niż próg ${fmtInt(THRESHOLD_MS)} ms. W tej minucie ${a.count === 1 ? 'jest jedno' : `jest ich ${fmtInt(a.count)}`}. Tempo przycięć = przycięcia / minuty gry = ${fmtInt(a.count)} / 1 = ${fmtInt(a.count)} na minutę. To [[tempo]] zdarzeń, jak w lekcji 1.12. Na ${fmtInt(1000)} klatek: ${fmtInt(a.count)} / ${fmtInt(a.n)} × ${fmtInt(1000)} = ${f1((a.count / a.n) * 1000)}.`;
    },
    why: `Przy tej samej szansie na klatkę szybka strefa ma więcej przycięć na minutę, bo ma więcej klatek: Taras (${fmtNum(1000 / TARAS_MS, 1)} FPS) ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(60000 / TARAS_MS)} = ${fmtInt(perMinuteNaive(TARAS_MS, STUTTER_CHANCE))} na minutę, Arena ${fmtNum(STUTTER_CHANCE)} × ${fmtInt(60000 / ARENA_MS)} = ${fmtInt(perMinuteNaive(ARENA_MS, STUTTER_CHANCE))}; po doliczeniu czasu samych przycięć: ${withStutterTime('Taras', TARAS_MS)}, ${withStutterTime('Arena', ARENA_MS)}. Porównując strefy, mów „na minutę gry” (co czuje gracz) albo „na ${fmtInt(1000)} klatek” (co robi silnik) — nigdy nie mieszaj tych dwóch.`,
    formulas: (s) => {
      const a = arenaNumbers(s.arena!);
      return [
        { result: term('tempo przycięć [na minutę]', a.count, fmtInt(a.count), 'przyciecia'), expr: [term('przycięcia', a.count, fmtInt(a.count), 'przyciecia'), '/', term('minuty gry', 1, '1')] },
        { result: term('przycięcia na 1 000 klatek', (a.count / a.n) * 1000, f1((a.count / a.n) * 1000), 'przyciecia'), expr: [term('przycięcia', a.count, fmtInt(a.count), 'przyciecia'), '/', term('liczba klatek', a.n, fmtInt(a.n), 'klatki'), '×', term('tysiąc', 1000, fmtInt(1000))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'warstwy', title: 'Rozbicie na warstwy',
    what: () => {
      const L = LAYERS, sh = (x: readonly number[]): string => x.map((v) => fmtFixed(v * 100, 0)).join(' / ');
      const sumText = (s: readonly number[], f: readonly number[]): string => s.map((v, k) => `${fmtFixed(v, 2)} × ${f1(f[k])}`).join(' + ');
      return `Build 1.6 poprawia każdą klasę sprzętu w Arenie o ${fmtNum(L.fpsAfter[0] - L.fpsBefore[0])} FPS: słaby ${f1(L.fpsBefore[0])} → ${f1(L.fpsAfter[0])}, średni ${f1(L.fpsBefore[1])} → ${f1(L.fpsAfter[1])}, mocny ${f1(L.fpsBefore[2])} → ${f1(L.fpsAfter[2])}. W tym samym tygodniu kampania na słabe laptopy zmienia udział czasu gry (słaby / średni / mocny) z ${sh(L.before)}% na ${sh(L.after)}%.\n\nŚredni FPS całości = suma (udział czasu gry klasy × FPS klasy). Przed: ${sumText(L.before, L.fpsBefore)} = ${fmtFixed(L.mBefore, 2)}. Po: ${sumText(L.after, L.fpsAfter)} = ${fmtFixed(L.mAfter, 2)}. ${L.mAfter < L.mBefore ? `Spadek o ${fmtFixed(L.mBefore - L.mAfter, 2)}` : `Zmiana o ${fmtSigned(L.mAfter - L.mBefore, 2)}`} mimo poprawy w każdej klasie. Przy składzie sprzed zmiany: ${sumText(L.before, L.fpsAfter)} = ${fmtFixed(L.mFixed, 2)} (${fmtSigned(L.mFixed - L.mBefore, 2)}).`;
    },
    why: 'Wagi to czas gry, nie liczba sesji: średni FPS to klatki przez czas, więc klasa, na której gra się dłużej, waży więcej. Zmiana składu przykryła poprawę — to [[efekt składu]] z lekcji 1.14. Porównania FPS przed i po rób w [[warstwa|warstwach]] strefa × sprzęt; rozkład zmiany na część od składu i część od wnętrza grup to lekcja 11.12.',
    formulas: () => {
      const L = LAYERS, cls = ['słaby', 'średni', 'mocny'];
      const f = (label: string, sh: readonly number[], fps: readonly number[], m: number, tag: string): LiveFormula => ({
        result: term(label, m, fmtFixed(m, 2), tag),
        expr: sh.flatMap((v, k) => [...(k > 0 ? ['+'] : []), term(`udział: ${cls[k]}`, v, fmtFixed(v, 2), tag), '×', term(`FPS: ${cls[k]}`, fps[k], f1(fps[k]), tag)]),
      });
      return [f('średni FPS przed', L.before, L.fpsBefore, L.mBefore, 'przed'), f('średni FPS po', L.after, L.fpsAfter, L.mAfter, 'po'), f('po, przy składzie sprzed', L.before, L.fpsAfter, L.mFixed, 'po')];
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const m = flightMethods(env);
      return `Średni FPS przelotu to **${f1(m.overall)}** (klatki przez czas). ${f1(m.segMean)} i ${f1(m.instant)} to dwie złe średnie: pierwsza daje każdemu odcinkowi ten sam głos bez względu na czas, druga daje głos każdej klatce, więc szybkie fragmenty liczą się wielokrotnie.`;
    },
    why: 'Do raportu wydajności: średni FPS (z czasów klatek), mediana i p95 czasu klatki, „1% najgorszych”, tempo przycięć na minutę — każde w warstwach strefa × sprzęt, z wagami czasu gry.',
    formulas: (_s, env) => [overallFormula(flightMethods(env))],
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.8', title: `${f1(FLIGHT_SEG_MEAN)} czy ${f1(FLIGHT_FPS)} — ile naprawdę FPS miał przelot testowy?`, part: 12, level: 'rdzeń', requires: ['1.14'], defaultSeed: DEFAULT_SEED_12_8,
  question: (_s, env) => {
    const m = flightMethods(env);
    return `Automatyczny przelot testowy przez Stację na średnim sprzęcie: **${m.rows.map((r, k) => `${NAMES[k]} ${fmtNum(r.seconds / 60)} min przy ${fmtNum(r.fps, 1)} FPS`).join(', ')}**. Raport z narzędzia A podaje „[[średni FPS]] (average FPS) = (${rowsText(m, (r) => fmtNum(r.fps, 1))}) / ${fmtInt(m.rows.length)} = ${f1(m.segMean)}”, narzędzie B — „${f1(m.overall)}”, a skrypt kolegi, który uśrednia kolumnę \`fps\` z tabeli klatek — „${f1(m.instant)}”. Trzy liczby z tych samych danych. Która jest średnim FPS przelotu i dlaczego? I co jeszcze powiedzieć o płynności, skoro w Arenie średnio raz na ${fmtInt(1 / STUTTER_CHANCE)} klatek coś przycina?`;
  },
  params: [], setup: () => ({ phase: 0, arena: null }), steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
