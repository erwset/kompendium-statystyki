/**
 * Lekcja 1.6 — pułapki („kiedy to kłamie”), obie na 1000 czasach klatki z generatora (długi ogon):
 *   1. „długi ogon pełen odstających” — reguła 1,5 × IQR na ms i na logarytmach ms,
 *   2. „usuń i sprawdź jeszcze raz” — rundy usuwania aż do skutku.
 * Liczby w treści to prawda o świecie generatora (bez losowania, „ok.”) albo zakresy „zwykle” sprawdzone
 * w tests/lessons/1.6.test.ts na wielu ziarnach; pokaz liczy z bieżącego losowania.
 */
import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, DemoAction, Readout, SceneSpec, Trap } from '../../engine/types';
import { percentile } from '../../stats/describe';
import {
  DEFAULT_RULES,
  FENCE_K,
  FLOOR_MS,
  N_BIG,
  P_TOP,
  STREAM_BIG,
  STREAM_TRAP2,
  applyRules,
  bellShare,
  drawFrames,
  worldPercentile,
  worldShare,
  type Rules,
} from './model';
import { TRAP_VIEW, boxScene, fx, ms, num, pomiarow, pomiarowLoc, yMaxFor } from './scene';

const keysOf = (n: number): string[] => Array.from({ length: n }, (_, i) => `g${i}`);

// ───────────────────────────── 1. długi ogon ─────────────────────────────

interface TailState {
  values: number[];
  log: boolean;
  rules: Rules;
}

export const TAIL_SHARE = worldShare(false);
export const TAIL_SHARE_LOG = worldShare(true);
export const BELL_SHARE = bellShare();

const tailDemo: Demo<TailState> = {
  params: [
    {
      id: 'skala',
      label: 'Reguła liczona na',
      kind: 'choice',
      default: 'liniowa',
      options: [
        { value: 'liniowa', label: 'ms (skala liniowa)' },
        { value: 'log', label: 'logarytmach ms (skala logarytmiczna)' },
      ],
    },
  ],
  intro: `${pomiarow(N_BIG)} czasu klatki z generatora świata. Pomarańczowe kropki leżą za płotkami ${num(FENCE_K)} × IQR. Przełącz skalę i porównaj odsetek wskazanych.`,
  init(env) {
    const values = drawFrames(env.rng(STREAM_BIG), N_BIG);
    const log = env.params.skala === 'log';
    return { values, log, rules: applyRules(values, { ...DEFAULT_RULES, log }) };
  },
  view(s): SceneSpec {
    const c = s.rules.count.iqr;
    return boxScene(TRAP_VIEW, {
      values: s.values,
      keys: keysOf(s.values.length),
      places: null,
      rules: s.rules,
      stage: 3,
      log: s.log,
      yMax: yMaxFor(s.values),
      rows: [],
      title: `${pomiarow(N_BIG)} z generatora: ${fmtInt(c)} (${fmtPct(c / N_BIG, 1)}) poza płotkami`,
      caption: s.log ? 'Oś w skali logarytmicznej; płotki policzone z kwartyli logarytmów i przeliczone na ms.' : 'Kropki z lewej: pomiary na osi czasu klatki. Pomarańczowe: za płotkami. Z prawej wykres pudełkowy.',
    });
  },
  readouts(s): Readout[] {
    const r = s.rules;
    return [
      { label: 'poza płotkami', text: `${fmtInt(r.count.iqr)} z ${fmtInt(N_BIG)}`, tag: 'poza', strong: true },
      { label: 'odsetek poza płotkami', text: fmtPct(r.count.iqr / N_BIG, 1), value: r.count.iqr / N_BIG },
      { label: 'górny płotek (ms)', text: num(r.fenceHi, s.log ? 1 : 2), value: r.fenceHi, tag: 'plotek' },
      { label: 'przy dzwonie byłoby', text: fmtPct(BELL_SHARE, 1), value: BELL_SHARE },
    ];
  },
};

// ───────────────────────────── 2. rundy usuwania ─────────────────────────────

export interface RoundsState {
  start: number[];
  /** Pozostałe pomiary po kolejnych rundach (klucze g{numer w losowaniu}). */
  ids: number[];
  /** Ile usunęła każda runda. */
  removed: number[];
  /** Ostatnia runda nic nie usunęła. */
  done: boolean;
}

/** Jedna runda: usuń pomiary za płotkami policzonymi z tego, co zostało. */
export function nextRound(s: RoundsState): RoundsState {
  if (s.done) return s;
  const b = applyRules(s.ids.map((i) => s.start[i]));
  const ids = s.ids.filter((_, k) => !b.byIqr[k]);
  if (ids.length === s.ids.length) return { ...s, done: true };
  return { ...s, ids, removed: [...s.removed, s.ids.length - ids.length] };
}

/** Zakresy „zwykle” z tekstu pułapki (sprawdzone testem na ziarnach 1–40; skan 1–60 w raporcie lekcji). */
export const TYPICAL = { first: [30, 65], total: [45, 95], rounds: [2, 5], p99After: [20, 23] } as const;
export const P99_WORLD = worldPercentile(P_TOP);

function* roundAction(s: RoundsState): Generator<RoundsState, RoundsState, void> {
  return nextRound(s);
}

function* allRounds(s: RoundsState): Generator<RoundsState, RoundsState, void> {
  let cur = s;
  for (let k = 0; k < 50 && !cur.done; k++) {
    cur = nextRound(cur);
    if (!cur.done) yield cur;
  }
  return cur;
}

const roundsOf = (s: RoundsState): number => s.removed.length;
const valuesOf = (s: RoundsState): number[] => s.ids.map((i) => s.start[i]);

const roundsDemo: Demo<RoundsState> = {
  params: [],
  intro: `${pomiarow(N_BIG)} czasu klatki z generatora. „Następna runda” usuwa wszystko za płotkami ${num(FENCE_K)} × IQR i liczy płotki od nowa z tego, co zostało.`,
  init(env) {
    const start = drawFrames(env.rng(STREAM_TRAP2), N_BIG);
    return { start, ids: start.map((_, i) => i), removed: [], done: false };
  },
  view(s): SceneSpec {
    const values = valuesOf(s);
    const k = roundsOf(s);
    const rules = applyRules(values);
    return boxScene(TRAP_VIEW, {
      values,
      keys: s.ids.map((i) => `g${i}`),
      places: null,
      rules,
      stage: 3,
      log: false,
      yMax: yMaxFor(s.start),
      rows: [],
      title: k === 0 ? `${pomiarow(N_BIG)} przed usuwaniem` : `po ${fmtInt(k)}. rundzie: zostało ${pomiarow(values.length)}`,
      caption: s.done
        ? 'Za płotkami nie ma już nikogo: ogon został obcięty.'
        : `Pomarańczowe: kandydaci do usunięcia w następnej rundzie (${fmtInt(rules.count.iqr)}).`,
    });
  },
  readouts(s): Readout[] {
    const values = valuesOf(s);
    const total = N_BIG - values.length;
    const p0 = percentile(s.start, P_TOP);
    const p1 = percentile(values, P_TOP);
    return [
      { label: 'rundy z usunięciem', text: fmtInt(roundsOf(s)), value: roundsOf(s) },
      { label: 'usunięte w kolejnych rundach', text: s.removed.length === 0 ? 'jeszcze nic' : s.removed.map((x) => fmtInt(x)).join(', ') },
      { label: 'usunięte łącznie', text: `${fmtInt(total)} (${fmtPct(total / N_BIG, 1)})`, strong: true },
      { label: `p${fmtInt(P_TOP)} na starcie (ms)`, text: fx(p0, 1), value: p0 },
      { label: `p${fmtInt(P_TOP)} teraz (ms)`, text: fx(p1, 1), value: p1, strong: true },
    ];
  },
  actions: [
    { id: 'runda', label: 'Następna runda', run: roundAction },
    { id: 'wszystkie', label: 'Rundy aż do skutku', run: allRounds, progress: (s) => Math.min(1, roundsOf(s) / 6) },
  ] as Array<DemoAction<RoundsState>>,
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: '1.6-t1',
    title: 'Długi ogon to nie odstające',
    claim: `„Reguła ${num(FENCE_K)} × IQR wskazała dziesiątki czasów klatki. Trzeba je wyczyścić przed analizą.”`,
    body: `Kusi, bo reguła działa automatycznie i daje konkretną listę. Ale czasy klatki mają [[długi ogon]]: rzadkie, długie klatki są normalną częścią rozkładu, a nie błędem. W świecie generatora (podłoga ${ms(FLOOR_MS)} plus część z długim ogonem) za płotkami leży ok. ${fmtPct(TAIL_SHARE, 1)} pomiarów, choć żaden nie jest zepsuty. Przy danych w kształcie dzwonu byłoby to ok. ${fmtPct(BELL_SHARE, 1)}.\n\nReguła liczona na logarytmach (jak na [[skala logarytmiczna|skali logarytmicznej]]) wskazuje mniej, ok. ${fmtPct(TAIL_SHARE_LOG, 1)}. Do ${fmtPct(BELL_SHARE, 1)} nie wraca, bo podłoga ${ms(FLOOR_MS)} zostaje i po logarytmie ogon jest nadal skośny. Wniosek: przy długim ogonie pisz „ogon”, a nie „odstające”; regułę stosuj po logarytmie i traktuj jej wynik jako listę do sprawdzenia. Jak wygląda rozkład z długim ogonem, pokazuje lekcja 3.12.`,
    watch: 'Porównaj odsetek poza płotkami w obu skalach i z odczytem „przy dzwonie byłoby”. Zobacz, gdzie leżą pomarańczowe kropki: w gładkim przedłużeniu ogona, a nie osobno.',
    demo: tailDemo,
    fix: { lessonId: '0.5', text: 'Długi ogon i skala logarytmiczna' },
  },
  {
    id: '1.6-t2',
    title: 'Usuwanie w kółko',
    claim: '„Usunąłem odstające, policzyłem płotki jeszcze raz i znowu ktoś wystaje. Usuwam, aż będzie czysto.”',
    body: `Kusi, bo po usunięciu odstających pudełko się zwęża, płotki podchodzą bliżej i pojawiają się nowi kandydaci. Ale każda runda obcina ogon dalej, aż zostaje wygładzony obraz bez prawdziwych problemów. Na ${pomiarowLoc(N_BIG)} z generatora pierwsza runda zwykle usuwa od ${fmtInt(TYPICAL.first[0])} do ${fmtInt(TYPICAL.first[1])} pomiarów, a wszystkie rundy razem od ${fmtInt(TYPICAL.total[0])} do ${fmtInt(TYPICAL.total[1])}, w ${fmtInt(TYPICAL.rounds[0])}–${fmtInt(TYPICAL.rounds[1])} rundach. p${fmtInt(P_TOP)} spada z ok. ${ms(P99_WORLD, 1)} (prawda świata) do ${fmtInt(TYPICAL.p99After[0])}–${ms(TYPICAL.p99After[1])}. To „poprawa”, której w grze nie było.\n\nRegułę stosuj raz, ustaloną z góry, i zapisuj, ile pomiarów usunąłeś.`,
    watch: 'Klikaj „Następna runda” i patrz na odczyt p99 i na liczbę usuniętych. Albo od razu „Rundy aż do skutku”.',
    demo: roundsDemo,
    fix: { lessonId: '13.2', text: 'Plan analizy przed spojrzeniem w dane' },
  },
];
