/**
 * LEKCJA 2.16 „Gdzie będzie tłok, gdy zmienimy jedno przejście?" — błądzenie losowe i łańcuchy Markowa
 * (specyfikacja: docs/specs/2.16.md).
 *
 * Układ plików:
 *   model.ts   — stałe przebiegu i czyste obliczenia (rozkłady po k krokach, rozkład stacjonarny, tłok),
 *   scene.ts   — plan Stacji: płyty stref, strzałki przejść, stosy awatarów, ślad jednego awatara, tabele,
 *   lesson.ts  — stan, siedem kroków, obraz i animacje (ten plik),
 *   sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + ślad jednego awatara (jedyna rzecz zależna od ziarna) + start wybrany w kroku 4.
 * Wszystkie inne liczby są dokładne i nie zależą od ziarna.
 */
import { mixBlocks, mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtSigned } from '../../engine/format';
import type { BlockItem, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import {
  ARENA,
  AVATARS,
  GALERIA,
  WARSZTAT,
  BIG,
  CHANGE_Q,
  CROWD0,
  CROWD_Q,
  DISTS_ARENA,
  DISTS_HOL,
  DWELL0,
  FROM_K,
  HOL,
  MANY_STEPS,
  NAMES,
  N_ZONES,
  P0,
  P_Q,
  SETTLE_ARENA,
  SETTLE_HOL,
  STATIONARY,
  STEP_ORDER,
  TABLE_KS,
  TARAS,
  TOL,
  TUNEL,
  WALK_STEPS,
  argmaxAll,
  blocksOf,
  distsFrom,
  drawWalk,
  guessVerdict,
  ratioDigits,
  roundTo,
  shownDiff,
  stepNo,
  sumDigits,
  sumProductDigits,
  type StepId,
} from './model';
import {
  CAM,
  NO_BLOCKS,
  STACK,
  av1,
  centerOf,
  pText,
  pct1,
  perBlockOf,
  planScene,
  plainArrow,
  share3,
  stackItems,
  stackPos,
  tracePointCount,
  tracePoints,
  traceUpTo,
  transitionTable,
  valueLabels,
  zoneTable,
  type ArrowStyle,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Strefy jednego awatara po 0…WALK_STEPS przejściach (zależy od ziarna). */
  walk: number[];
  /** Krok 4: skąd startują wszyscy awatary (HOL albo ARENA). */
  start: number;
}

function setup(env: Env): State {
  return { phase: 'pytanie', walk: drawWalk(env), start: HOL };
}

const startOf = (env: Env): number => (env.params.start === 'arena' ? ARENA : HOL);

// ───────────────────────────── drobne teksty ─────────────────────────────

const krok = (id: StepId): string => fmtInt(stepNo(id));
const awatarow = (n: number): string => fmtCount(n, 'awatar', 'awatary', 'awatarów');
/** Ułamek awatarów: „79,4 awatara". */
const awatara = (x: number): string => `${av1(x)} awatara`;
/** Stosy z 1 000 awatarów: liczby całkowite bez przecinka, inaczej wszystkie z jednym miejscem. */
const avTexts = (xs: readonly number[]): string[] => (xs.every((x) => Math.abs(x - Math.round(x)) < 1e-9) ? xs.map(fmtInt) : xs.map(av1));
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const pTerm = (i: number, j: number, P: number[][] = P0): FormulaTerm => term(`szansa ${NAMES[i]} → ${NAMES[j]}`, P[i][j], pText(P[i][j]), `przejscie-${ZONE_IDS[i]}-${ZONE_IDS[j]}`);
const BIG_PER = perBlockOf(BIG);
const SMALL_PER = perBlockOf(AVATARS);

/** Wzór „udział strefy j po kroku = suma (udział strefy i × szansa i → j)" z liczbami, które dają pokazany wynik. */
function inflowFormula(d: readonly number[], j: number, result: string, P: number[][] = P0): LiveFormula {
  const from = d.flatMap((x, i) => (x > 0 && P[i][j] > 0 ? [i] : []));
  const next = from.reduce((s, i) => s + d[i] * P[i][j], 0);
  const dig = sumProductDigits(
    from.map((i) => d[i]),
    from.map((i) => P[i][j]),
    next,
    3,
    2,
  );
  const expr: Array<string | FormulaTerm> = [];
  from.forEach((i, n) => {
    if (n > 0) expr.push('+');
    expr.push(term(`udział: ${NAMES[i]}`, d[i], fmtFixed(d[i], dig), `stos-${ZONE_IDS[i]}`), '×', pTerm(i, j, P));
  });
  return { result: term(result, next, share3(next), `stos-${ZONE_IDS[j]}`), expr };
}

/** „Galeria 23,0%, Tunel 22,3% …" */
const shareList = (xs: readonly number[]): string => xs.map((x, k) => `${NAMES[k]} ${pct1(x)}`).join(', ');

// ───────────────────────────── obrazy kroków ─────────────────────────────

const BASE_TABLE = transitionTable(P0, 'Tabela przejść: wiersz = skąd, kolumna = dokąd');
const CROWD0_BLOCKS = blocksOf(CROWD0.time);
const CROWD_Q_BLOCKS = blocksOf(CROWD_Q.time);
const STAT_BLOCKS = blocksOf(STATIONARY);

function distTable(ks: number[]): OverlaySpec {
  return zoneTable(
    'Rozkład położenia po k krokach (start: Hol)',
    ks.map((k) => ({ header: `po ${fmtCountCase(k, 'kroku', 'krokach')}`, values: DISTS_HOL[k].map(share3), strong: k === ks[ks.length - 1] })),
  );
}

function holTable(): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'Udział Holu po k krokach',
    placement: 'bottom',
    columns: TABLE_KS.map((k) => `k = ${fmtInt(k)}`),
    rows: [
      { header: 'start: Hol', cells: TABLE_KS.map((k) => ({ text: share3(DISTS_HOL[k][HOL]), tag: 'stos-hol' })) },
      { header: 'start: Arena', cells: TABLE_KS.map((k) => ({ text: share3(DISTS_ARENA[k][HOL]), tag: 'stos-hol' })) },
    ],
  };
}

const inflowTo = (d: readonly number[], j: number): number => d.reduce((s, x, i) => s + x * P0[i][j], 0);

function equilibriumTable(): OverlaySpec {
  return zoneTable('Jeden krok przenosi rozkład stacjonarny sam na siebie', [
    { header: 'udział strefy', values: STATIONARY.map(share3) },
    { header: 'wpływa w jednym kroku', values: STATIONARY.map((_, j) => share3(inflowTo(STATIONARY, j))), strong: true },
  ]);
}

function timeTable(): OverlaySpec {
  return zoneTable('Z wizyt na czas', [
    { header: 'udział wizyt', values: CROWD0.visits.map(pct1) },
    { header: 'średni czas wizyty', values: CROWD0.dwell.map((d) => `${fmtInt(d)} s`) },
    { header: 'udział czasu', values: CROWD0.time.map(pct1), strong: true },
  ]);
}

const DIFFS = CROWD_Q.avatars.map((a, z) => shownDiff(a, CROWD0.avatars[z]));

function changeTable(): OverlaySpec {
  return zoneTable(`Awatary w strefach (z ${fmtInt(AVATARS)})`, [
    { header: 'przed zmianą', values: CROWD0.avatars.map(av1) },
    { header: 'po zmianie', values: CROWD_Q.avatars.map(av1) },
    { header: 'różnica', values: DIFFS.map((d) => fmtSigned(d, 1)), strong: true },
  ]);
}

/** Strzałki po zmianie z pytania: zmienione przejście pomarańczowe. */
const changedArrow =
  (P: number[][]) =>
  (i: number, j: number): ArrowStyle =>
    i === ZONE_IDS.indexOf(CHANGE_Q.from) && j === ZONE_IDS.indexOf(CHANGE_Q.to)
      ? { color: 'orange', text: pText(P[i][j]), textColor: 'orange', tags: ['zmiana', `przejscie-${ZONE_IDS[i]}-${ZONE_IDS[j]}`] }
      : { color: 'blue', text: pText(P[i][j]) };

/** Krok 5: strzałki do Holu z przepływem, reszta przygaszona i bez podpisu. */
const flowArrow = (i: number, j: number): ArrowStyle =>
  j === HOL ? { color: 'accent', text: share3(STATIONARY[i] * P0[i][j]), textColor: 'accent', tags: ['doplyw'] } : { color: 'blue', opacity: 0.35, text: null };

const TRACE_N = tracePointCount(WALK_STEPS);

function walkScene(s: State, upTo: number, caption: string, opacity = 1): SceneSpec {
  const t = traceUpTo(tracePoints(s.walk), upTo);
  return planScene({ P: P0, arrow: plainArrow(P0), counts: NO_BLOCKS, perBlock: 1, avatar: { trace: t.points, head: t.head, opacity }, overlay: BASE_TABLE, caption });
}

function stepsScene(dist: readonly number[], overlay: OverlaySpec, caption: string): SceneSpec {
  return planScene({ P: P0, arrow: plainArrow(P0), counts: blocksOf(dist), perBlock: BIG_PER, values: avTexts(dist.map((x) => x * BIG)), overlay, caption });
}

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 'pytanie':
      return planScene({
        P: P0,
        arrow: plainArrow(P0),
        counts: CROWD0_BLOCKS,
        perBlock: SMALL_PER,
        values: CROWD0.avatars.map(av1),
        overlay: BASE_TABLE,
        caption: `Plan Stacji: strzałki to drzwi z szansą przejścia (grubsza = większa szansa), stosy — ${awatarow(AVATARS)} obecnych naraz.`,
      });
    case 'jeden':
      return walkScene(s, TRACE_N - 1, `Ślad jednego awatara po ${fmtInt(WALK_STEPS)} przejściach. Kolejne drzwi losował z wiersza tabeli strefy, w której akurat był.`);
    case 'tysiac':
      return stepsScene(DISTS_HOL[1], distTable([0, 1]), `Po jednym kroku: ${fmtInt(BIG)} awatarów rozeszło się z Holu według jego wiersza tabeli (1 klocek = ${fmtInt(BIG_PER)} awatarów).`);
    case 'drugi':
      return stepsScene(DISTS_HOL[2], distTable([0, 1, 2]), 'Po dwóch krokach: każda grupa ruszyła według wiersza swojej strefy, wyniki zsumowane po strefach.');
    case 'wiele': {
      const d = distsFrom(s.start);
      return stepsScene(d[MANY_STEPS], holTable(), `Po ${fmtInt(MANY_STEPS)} krokach (start: ${NAMES[s.start]}). Tabela: udział Holu przy obu startach.`);
    }
    case 'rownowaga':
      return planScene({
        P: P0,
        arrow: flowArrow,
        counts: STAT_BLOCKS,
        perBlock: BIG_PER,
        values: STATIONARY.map(pct1),
        overlay: equilibriumTable(),
        caption: 'Rozkład stacjonarny. Na strzałkach do Holu: przepływ w jednym kroku (udział sąsiada × szansa przejścia).',
        emphasize: ['doplyw', 'stos-hol'],
      });
    case 'czas':
      return planScene({
        P: P0,
        arrow: plainArrow(P0),
        counts: CROWD0_BLOCKS,
        perBlock: SMALL_PER,
        values: CROWD0.avatars.map(av1),
        overlay: timeTable(),
        caption: `Stosy według czasu: ${awatarow(AVATARS)} obecnych naraz (1 klocek = 1 awatar).`,
      });
    case 'zmiana':
      return changeScene(P_Q, CHANGE_ITEMS.after, CHANGE_ITEMS.afterLabels, true);
  }
}

// ───────────────────────────── animacje ─────────────────────────────

/** Krok 1: awatar idzie po śladzie od Holu przez kolejne drzwi. */
function walkFrame(prev: State, next: State, t: number, _env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  return walkScene(next, t * (TRACE_N - 1), 'Awatar losuje kolejne drzwi.');
}

/** Krok 2: tysiąc awatarów w Holu, potem każdy klocek leci do strefy z wiersza Holu. */
const FLIGHT = (() => {
  const after = blocksOf(DISTS_HOL[1]);
  const targets: Array<{ zone: number; k: number }> = [];
  after.forEach((c, z) => {
    for (let k = 0; k < c; k++) targets.push({ zone: z, k });
  });
  return { after, targets };
})();

function flightFrame(prev: State, next: State, t: number, _env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const fade = phase(t, 0, 0.25);
  const fly = phase(t, 0.3, 1);
  const hol = centerOf(HOL);
  const items: BlockItem[] = FLIGHT.targets.map(({ zone, k }, i) => {
    const a = stackPos(hol, i);
    const b = stackPos(centerOf(zone), k);
    const lift = 3 * Math.sin(Math.PI * fly);
    return {
      key: `${ZONE_IDS[zone]}-${k}`,
      pos: [a[0] + (b[0] - a[0]) * fly, a[1] + (b[1] - a[1]) * fly + lift, a[2] + (b[2] - a[2]) * fly],
      size: [STACK.size, STACK.h, STACK.size],
      color: 'blue',
      opacity: fade,
      tags: ['awatary'],
    };
  });
  const tr = traceUpTo(tracePoints(prev.walk), TRACE_N - 1);
  return planScene({
    P: P0,
    arrow: plainArrow(P0),
    counts: NO_BLOCKS,
    perBlock: BIG_PER,
    items,
    avatar: fade < 1 ? { trace: tr.points, head: tr.head, opacity: 1 - fade } : undefined,
    overlay: distTable([0, 1]),
    caption: fly > 0 ? 'Każdy awatar przechodzi przez jedne drzwi z Holu.' : `${fmtInt(BIG)} awatarów w Holu.`,
  });
}

/** Krok 4: rozkład po kolejnych krokach FROM_K…MANY_STEPS — stosy kołyszą się i stają. */
function manyFrame(prev: State, next: State, t: number, _env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const d = distsFrom(next.start);
  const kf = FROM_K + t * (MANY_STEPS - FROM_K);
  const k0 = Math.min(Math.floor(kf), MANY_STEPS - 1);
  const p = phase(kf - k0, 0.15, 0.85);
  const dist = d[k0].map((x, z) => x + (d[k0 + 1][z] - x) * p);
  return stepsScene(dist, holTable(), `Krok ${fmtInt(Math.round(kf))} z ${fmtInt(MANY_STEPS)} (start: ${NAMES[next.start]}).`);
}

/** Krok 7: klocki i podpisy przed zmianą i po niej (liczone raz). */
const CHANGE_ITEMS = (() => {
  const before = stackItems(CROWD0_BLOCKS, SMALL_PER);
  const after = stackItems(CROWD_Q_BLOCKS, SMALL_PER, CROWD0_BLOCKS);
  const beforeLabels = valueLabels(CROWD0_BLOCKS, CROWD0.avatars.map(av1));
  const afterLabels = valueLabels(
    CROWD_Q_BLOCKS,
    CROWD_Q.avatars.map((a, z) => `${av1(a)} (${fmtSigned(DIFFS[z], 1)})`),
    'accent',
    CROWD0_BLOCKS,
  );
  return { before, after, beforeLabels, afterLabels };
})();

function changeScene(P: number[][], items: BlockItem[], valueItems: LabelItem[], done: boolean): SceneSpec {
  return planScene({
    P,
    arrow: changedArrow(P),
    counts: CROWD_Q_BLOCKS,
    perBlock: SMALL_PER,
    base: done ? CROWD0_BLOCKS : undefined,
    items,
    valueItems,
    overlay: changeTable(),
    caption: done
      ? 'Po zmianie: pomarańczowe klocki to przyrost, szara kreska — dawna wysokość stosu, który zmalał. W nawiasie różnica w awatarach.'
      : `Szansa ${NAMES[HOL]} → ${NAMES[TARAS]} maleje, stosy przeliczają się.`,
  });
}

function changeFrame(prev: State, next: State, t: number, _env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const a = phase(t, 0, 0.35);
  const b = phase(t, 0.4, 1);
  const P = P0.map((row, i) => row.map((p, j) => p + (P_Q[i][j] - p) * a));
  const items = mixBlocks(CHANGE_ITEMS.before, CHANGE_ITEMS.after, b);
  const labels = mixLabels(CHANGE_ITEMS.beforeLabels, CHANGE_ITEMS.afterLabels, b);
  return changeScene(P, items, labels, false);
}

// ───────────────────────────── predykcje ─────────────────────────────

const HOL2 = DISTS_HOL[2][HOL];

const predictHol2: PredictTask = {
  kind: 'predykcja',
  id: '2.16-p-hol2',
  title: 'udział Holu po dwóch krokach',
  prompt: 'Po pierwszym kroku nikogo nie ma w Holu: wszyscy są w Galerii, na Tarasie albo w Tunelu.\n\n**Jaka część awatarów będzie w Holu po dwóch krokach?** Wpisz liczbę od 0 do 1.',
  input: { type: 'number', min: 0, max: 1, step: 0.01, format: (v) => fmtNum(v, 3) },
  hints: [
    'Do Holu można wrócić z każdej z trzech stref, w których stoją awatary. Spójrz na tabelę przejść: kolumna Holu.',
    'Dla każdej strefy pomnóż: jaka część awatarów tam stoi × szansa przejścia z tej strefy do Holu. Potem dodaj.',
    'Galeria: udział × szansa Galeria → Hol; Taras: udział × szansa Taras → Hol (z Tarasu jest tylko jedno wyjście); Tunel: udział × szansa Tunel → Hol. Suma tych trzech iloczynów to odpowiedź.',
  ],
  explanation: 'Krok łańcucha to prawdopodobieństwo całkowite: rozbijamy na strefy, w których awatar jest teraz, i sumujemy „udział strefy × szansa przejścia do Holu”.',
  reveal(answer) {
    const g = Number(answer);
    const v = guessVerdict(g, HOL2);
    const statLike = Math.abs(g - STATIONARY[HOL]) <= 0.015;
    const equal = Math.abs(g - 1 / N_ZONES) <= 0.015;
    const comment =
      v === 'trafione'
        ? 'Trafione: z Tarasu wracają wszyscy, z Galerii połowa, z Tunelu niecała połowa — to dużo jak na jedną strefę.'
        : statLike
          ? `${fmtNum(g, 3)} to długofalowy udział Holu (rozkład z kroku ${krok('wiele')}). Po dwóch krokach awatary jeszcze „pamiętają” start: prawie wszyscy są o jedne drzwi od Holu.`
          : equal
            ? 'Równy podział na sześć stref zakłada, że start nie ma znaczenia. Po dwóch krokach ma ogromne: wszyscy stoją tuż obok Holu, a Taras odsyła do Holu każdego.'
            : g < HOL2
              ? 'Za mało: zauważ, że Taras ma jedno wyjście — każdy, kto tam stoi, wraca do Holu.'
              : 'Za dużo: część awatarów idzie dalej w głąb Stacji, do Warsztatu i Areny.';
    return { truthText: fmtFixed(HOL2, 3), verdict: v, comment };
  },
  samples: { correct: roundTo(HOL2, 2), wrong: roundTo(STATIONARY[HOL], 2) },
};

const D30_DIFF = Math.max(...DISTS_HOL[MANY_STEPS].map((x, z) => Math.abs(x - DISTS_ARENA[MANY_STEPS][z])));

const predictStart: PredictTask = {
  kind: 'predykcja',
  id: '2.16-p-start',
  title: 'start w Arenie',
  prompt: `Puścimy awatary dalej, aż do kroku ${fmtInt(MANY_STEPS)}.\n\n**Gdyby wszyscy startowali w Arenie zamiast w Holu, czy po ${fmtInt(MANY_STEPS)} krokach rozkład byłby inny?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'inny', text: 'Inny — start z Areny zostawi więcej awatarów w głębi Stacji.' },
      { id: 'taki-sam', text: 'Taki sam — po tylu krokach start przestaje mieć znaczenie.' },
    ],
  },
  hints: [
    'Pomyśl, czego awatar „używa”, wybierając drzwi: drogi, którą przyszedł, czy tylko strefy, w której jest teraz?',
    `Z Areny do Holu da się dojść przez Tunel w kilku przejściach. W ${fmtInt(MANY_STEPS)} krokach awatar może wiele razy obejść całą Stację.`,
    'Każdy krok miesza położenia według tej samej tabeli. Po wielu krokach zostaje tylko to, co wynika z tabeli.',
  ],
  explanation: 'Łańcuch zapomina start: po kilkudziesięciu krokach rozkład zależy tylko od tabeli przejść. Działa to, bo w Stacji z każdej strefy da się dojść do każdej, a ruch nie jest sztywno naprzemienny.',
  reveal(answer) {
    const ok = answer === 'taki-sam';
    return {
      truthText: `taki sam: po ${fmtInt(MANY_STEPS)} krokach udziały różnią się najwyżej o ${fmtFixed(D30_DIFF, 4)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? `Tak. Przy starcie z Holu udziały stoją najwyżej ${fmtNum(TOL, 2)} od granicy od kroku ${fmtInt(SETTLE_HOL)}, przy starcie z Areny — od kroku ${fmtInt(SETTLE_ARENA)}.`
        : `Start ma znaczenie tylko na początku: przy starcie z Areny udziały stoją najwyżej ${fmtNum(TOL, 2)} od granicy od kroku ${fmtInt(SETTLE_ARENA)}, a z Holu — od kroku ${fmtInt(SETTLE_HOL)}. Przełącz start pod kartą i porównaj stosy.`,
    };
  },
  samples: { correct: 'taki-sam', wrong: 'inny' },
};

const BEST_Q = argmaxAll(CROWD_Q.avatars.map((a, z) => a - CROWD0.avatars[z]));

const predictChange: PredictTask = {
  kind: 'predykcja',
  id: '2.16-p-zmiana',
  title: 'gdzie przybędzie awatarów',
  prompt: `Szansę ${NAMES[HOL]} → ${NAMES[TARAS]} zmniejszamy z ${pText(P0[HOL][TARAS])} na ${pText(CHANGE_Q.p)}; resztę biorą Galeria i Tunel w dawnych proporcjach.\n\n**W której strefie przybędzie najwięcej awatarów?**`,
  input: { type: 'choice', options: ZONE_IDS.map((id, z) => ({ id, text: NAMES[z] })) },
  hints: [
    'Tłok to udział czasu, nie wizyt. Gdzie awatary zostają najdłużej?',
    'Awatar, który nie pójdzie na Taras, zostaje w obiegu głębiej w Stacji. Zastanów się, gdzie ten obieg spędza najwięcej czasu.',
    `Policz: nowy rozkład stacjonarny, potem iloczyny „udział wizyt × średni czas” i ich udziały. Porównaj z liczbami z kroku ${krok('czas')}.`,
  ],
  explanation: 'Zmiana jednego przejścia przesuwa cały rozkład stacjonarny, a tłok rośnie najbardziej tam, gdzie wizyty są długie.',
  reveal(answer) {
    const z = ZONE_IDS.indexOf(String(answer) as (typeof ZONE_IDS)[number]);
    const best = BEST_Q.map((k) => NAMES[k]);
    const hit = BEST_Q.includes(z);
    const truthText = BEST_Q.map((k) => `${NAMES[k]}: ${fmtSigned(DIFFS[k], 1)} (${av1(CROWD0.avatars[k])} → ${av1(CROWD_Q.avatars[k])})`).join('; ');
    if (hit) return { truthText, verdict: 'trafione', comment: `Tak — ${fmtList(best)} nawet nie sąsiaduje z Holem. Tłok ląduje tam, gdzie awatary długo zostają.` };
    const d = z >= 0 ? DIFFS[z] : 0;
    // druga co do przyrostu strefa (po najlepszych) — „blisko"
    const second = DIFFS.map((_, k) => k).filter((k) => !BEST_Q.includes(k)).sort((a, b) => DIFFS[b] - DIFFS[a])[0];
    if (z === second && d > 0) {
      return { truthText, verdict: 'blisko', comment: `Blisko: ${NAMES[z]} też zyskuje (${fmtSigned(d, 1)}), bo wizyty są tam długie (${fmtInt(DWELL0[z])} s). ${fmtList(best)} zyskuje więcej — wizyty trwają tam średnio ${fmtInt(DWELL0[BEST_Q[0]])} s.` };
    }
    const comment =
      z >= 0 && P0[HOL][z] > 0 && z !== TARAS
        ? `${NAMES[z]} bezpośrednio przejmuje ruch z Holu, ale zyskuje tylko ${fmtSigned(d, 1)}. Dodatkowe wizyty liczą się tyle, ile trwają${z === TUNEL ? ' — a wizyta w Tunelu trwa średnio ' + fmtInt(DWELL0[TUNEL]) + ' s' : ''}.`
        : `${z >= 0 ? `${NAMES[z]}: ${fmtSigned(d, 1)}.` : ''} Najwięcej zyskuje strefa, w której wizyty są najdłuższe.`;
    return { truthText, verdict: 'daleko', comment };
  },
  samples: { correct: ZONE_IDS[BEST_Q[0]], wrong: ZONE_IDS[TUNEL] },
};

// ───────────────────────────── kroki ─────────────────────────────

const pathText = (walk: readonly number[]): string => walk.map((z) => NAMES[z]).join(' → ');

/** Liczby po zmianie, posortowane od największego przyrostu: „Arena +6,3 (79,4 → 85,7), …". */
function changeList(): string {
  const order = DIFFS.map((_, z) => z).sort((a, b) => DIFFS[b] - DIFFS[a]);
  return order.map((z, n) => (n === 0 ? `${NAMES[z]} ${fmtSigned(DIFFS[z], 1)} (${av1(CROWD0.avatars[z])} → ${av1(CROWD_Q.avatars[z])})` : `${NAMES[z]} ${fmtSigned(DIFFS[z], 1)}`)).join(', ');
}

const sumD = sumDigits(CROWD0.prods, 2);

const steps: Array<Step<State>> = [
  {
    id: 'jeden',
    title: 'Jeden awatar, jedna tabela',
    what: (s) => {
      const back = s.walk.slice(1).filter((z) => z === HOL).length;
      const seen = new Set(s.walk).size;
      return `Jeden awatar startuje w Holu. Przy każdym wyjściu losuje drzwi według wiersza strefy, w której jest: z Holu do Galerii ${pText(P0[HOL][GALERIA])}, na Taras ${pText(P0[HOL][TARAS])}, do Tunelu ${pText(P0[HOL][TUNEL])}. W nowej strefie losuje z jej wiersza i tak dalej. Po ${fmtInt(WALK_STEPS)} przejściach jego droga to: ${pathText(s.walk)}. Odwiedził ${fmtCount(seen, 'strefę', 'strefy', 'stref')}${back === 0 ? ' i ani razu nie wrócił do Holu' : `, do Holu wrócił ${fmtCount(back, 'raz', 'razy', 'razy')}`}.\n\nTaki ruch, złożony z kolejnych losowych kroków (nowe położenie = poprzednie położenie + jedno losowe przejście przez drzwi), to [[błądzenie losowe]] (random walk). Tabela szans u dołu to [[tabela przejść]] (transition matrix): wiersz mówi, skąd awatar wychodzi, kolumna — dokąd idzie.`;
    },
    why: () =>
      `Cały model to [[łańcuch Markowa]] (Markov chain): dokąd awatar pójdzie, zależy tylko od strefy, w której jest teraz, a nie od drogi, którą przyszedł. To założenie ma nazwę [[własność Markowa]] (Markov property). Dzięki niemu wiersz tabeli jest zwykłym [[prawdopodobieństwo warunkowe|prawdopodobieństwem warunkowym]]: szansą następnej strefy pod warunkiem obecnej.\n\nJeden awatar to jedna losowa droga. W następnym kroku puścimy ${awatarow(BIG)} naraz i zamiast losować, policzymy, jaka ich część trafi do każdej strefy.`,
    formulas: (s) => {
      const nx = s.walk[1];
      return [
        {
          result: term(`szansa (następna = ${NAMES[nx]}, gdy teraz ${NAMES[HOL]})`, P0[HOL][nx], pText(P0[HOL][nx]), `przejscie-hol-${ZONE_IDS[nx]}`),
          expr: [term(`tabela przejść: wiersz ${NAMES[HOL]}, kolumna ${NAMES[nx]}`, P0[HOL][nx], pText(P0[HOL][nx]), `przejscie-hol-${ZONE_IDS[nx]}`)],
          note: `Pierwsze przejście awatara: ${NAMES[HOL]} → ${NAMES[nx]}. Wiersz tabeli sumuje się do 1, bo awatar zawsze gdzieś wychodzi.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'jeden' }),
    animate: { duration: 6, frame: walkFrame, lead: 'Jeden awatar wychodzi z Holu. Patrz, jak przy każdym wyjściu losuje kolejne drzwi.' },
  },
  {
    id: 'tysiac',
    title: `${awatarow(BIG)}, krok pierwszy`,
    what: () => {
      const a = DISTS_HOL[1].map((x) => x * BIG);
      return `Wpuszczamy do Holu ${awatarow(BIG)} (jeden klocek = ${awatarow(BIG_PER)}). Każdy robi jedno przejście. Zamiast losować, bierzemy dokładne udziały z wiersza Holu: do Galerii idzie ${fmtInt(a[GALERIA])}, na Taras ${fmtInt(a[TARAS])}, do Tunelu ${fmtInt(a[TUNEL])}. Losowanie dałoby liczby blisko tych — sprawdzisz to w piaskownicy.`;
    },
    why: () =>
      `Gdy wszyscy startują z jednego miejsca, rozkład położenia po jednym kroku to po prostu wiersz tabeli tej strefy. Tabela u dołu zapisuje go w wierszu „po ${fmtCountCase(1, 'kroku', 'krokach')}”.\n\nTeraz każda z trzech grup stoi w innej strefie i w następnym kroku ruszy według innego wiersza. Wtedy wyniki trzeba będzie złożyć.`,
    formulas: () => [
      {
        result: term('udział w Tunelu po 1 kroku', DISTS_HOL[1][TUNEL], share3(DISTS_HOL[1][TUNEL]), 'stos-tunel'),
        expr: [term('udział w Holu na starcie', 1, fmtInt(1), 'stos-hol'), '×', pTerm(HOL, TUNEL)],
      },
      {
        result: term('awatary w Tunelu', DISTS_HOL[1][TUNEL] * BIG, fmtInt(DISTS_HOL[1][TUNEL] * BIG), 'stos-tunel'),
        expr: [term('wszystkie awatary', BIG, fmtInt(BIG)), '×', term('udział w Tunelu po 1 kroku', DISTS_HOL[1][TUNEL], share3(DISTS_HOL[1][TUNEL]), 'stos-tunel')],
      },
    ],
    apply: (s) => ({ ...s, phase: 'tysiac' }),
    animate: { duration: 4, frame: flightFrame, lead: `Do Holu wchodzi ${awatarow(BIG)}. Każdy przejdzie przez jedne drzwi.` },
  },
  {
    id: 'drugi',
    title: 'Krok drugi = prawdopodobieństwo całkowite',
    what: () => {
      const d1 = DISTS_HOL[1];
      const d2 = DISTS_HOL[2];
      return `Każda grupa z poprzedniego kroku rusza według wiersza swojej strefy. Do Holu wraca część każdej grupy: z Galerii ${pText(P0[GALERIA][HOL])}, z Tarasu ${pText(P0[TARAS][HOL])} (jedyne wyjście), z Tunelu ${pText(P0[TUNEL][HOL])}. Reszta idzie dalej: do Warsztatu i do Areny. Po dwóch krokach w Holu stoi ${share3(d2[HOL])} wszystkich, w Warsztacie ${share3(d2[WARSZTAT])}, w Arenie ${share3(d2[ARENA])}; Galeria, Taras i Tunel są puste (z grup w kroku pierwszym: ${share3(d1[GALERIA])}, ${share3(d1[TARAS])} i ${share3(d1[TUNEL])}).`;
    },
    why: () =>
      `Każdy krok to drzewo z lekcji 2.5: pierwsze gałęzie mówią „gdzie jestem”, drugie — „dokąd idę”. Udział strefy po kroku to suma iloczynów po wszystkich strefach — dokładnie [[prawdopodobieństwo całkowite]] (law of total probability).\n\nTen sam rachunek możemy powtarzać dowolnie długo: rozkład po kroku 3 liczymy z rozkładu po kroku 2 i tak dalej. Następny krok pokaże, co dzieje się po wielu krokach.`,
    formulas: () => {
      const d1 = DISTS_HOL[1];
      const d2 = DISTS_HOL[2];
      const others = d2.flatMap((x, j) => (x > 0 && j !== HOL ? [j] : []));
      const note = others
        .map((j) => {
          const parts = d1.flatMap((x, i) => (x > 0 && P0[i][j] > 0 ? [`${share3(x)} × ${pText(P0[i][j])}`] : []));
          return `${NAMES[j]}: ${parts.join(' + ')} = ${share3(d2[j])}`;
        })
        .join('; ');
      return [{ ...inflowFormula(d1, HOL, `udział w Holu po ${fmtCountCase(2, 'kroku', 'krokach')}`), note: `Tak samo dla pozostałych stref — ${note}.` }];
    },
    predict: predictHol2,
    apply: (s) => ({ ...s, phase: 'drugi' }),
  },
  {
    id: 'wiele',
    title: 'Wiele kroków: kołysanie wygasa',
    what: (s) => {
      const d = distsFrom(s.start);
      const settle = s.start === ARENA ? SETTLE_ARENA : SETTLE_HOL;
      const hol = [3, 4, 5, 6].map((k) => share3(DISTS_HOL[k][HOL]));
      return `Puszczamy awatary dalej, krok po kroku, do ${fmtInt(MANY_STEPS)}. Przy starcie z Holu udział Holu skacze: ${hol.join('; ')}; … — stosy kołyszą się. Z Holu po nieparzystej liczbie kroków trudno wrócić do Holu: droga powrotna ma parzystą liczbę przejść, chyba że awatar obejdzie całą pętlę Hol → Tunel → Arena → Warsztat → Galeria → Hol. Kołysanie wygasa: przy starcie z ${s.start === ARENA ? 'Areny' : 'Holu'} od kroku ${fmtInt(settle)} każdy udział stoi najwyżej ${fmtNum(TOL, 2)} od granicy. Po ${fmtInt(MANY_STEPS)} krokach: ${shareList(d[MANY_STEPS])}.\n\nPrzełącznik pod kartą zmienia start (Hol albo Arena) — liczby końcowe wychodzą prawie te same i dążą do tej samej granicy. Ta granica to [[rozkład stacjonarny]] (stationary distribution): ${shareList(STATIONARY)}.`;
    },
    why: () =>
      'Długofalowy udział nie zależy od startu — zależy tylko od tabeli przejść. Start decyduje tylko o początku, potem łańcuch go „zapomina”. Dwa warunki: z każdej strefy da się dojść do każdej (inaczej strefa bez wyjścia albo odcięte skrzydło zatrzymałyby awatary tam, gdzie zaczęły) i ruch nie jest sztywno naprzemienny (inaczej stosy kołysałyby się bez końca). W Stacji drugi warunek zapewnia opisana wyżej pętla o nieparzystej liczbie przejść.\n\nRozkład stacjonarny to udział **wizyt**: jaka część wszystkich przejść kończy się w danej strefie. W następnym kroku sprawdzimy, dlaczego ten rozkład stoi w miejscu.',
    formulas: (s) => {
      const d = distsFrom(s.start);
      return [{ ...inflowFormula(d[MANY_STEPS - 1], HOL, `udział w Holu po ${fmtInt(MANY_STEPS)} krokach`), note: `Ten sam rachunek co w kroku ${krok('drugi')}, tylko z rozkładu po ${fmtInt(MANY_STEPS - 1)} krokach (start: ${NAMES[s.start]}).` }];
    },
    predict: predictStart,
    controls: ['start'],
    apply: (s, env) => ({ ...s, phase: 'wiele', start: startOf(env) }),
    animate: { duration: 7, frame: manyFrame, lead: `Puszczamy awatary dalej: kroki od ${fmtInt(FROM_K + 1)} do ${fmtInt(MANY_STEPS)}. Patrz na wysokość stosów.` },
  },
  {
    id: 'rownowaga',
    title: 'Dlaczego stoi: równowaga przepływów',
    what: () => {
      const into = P0.flatMap((row, i) => (row[HOL] > 0 ? [i] : []));
      return `Stosy pokazują rozkład stacjonarny. Do Holu prowadzą trzy drzwi: ${fmtList(into.map((i) => `z ${i === GALERIA ? 'Galerii' : i === TARAS ? 'Tarasu' : 'Tunelu'}`))}. Na tych strzałkach stoją przepływy w jednym kroku: udział sąsiada × szansa przejścia do Holu. Razem dają ${share3(inflowTo(STATIONARY, HOL))} — dokładnie tyle, ile Hol ma (${pct1(STATIONARY[HOL])}).`;
    },
    why: () =>
      'Rozkład stacjonarny to ten, który jeden krok przenosi sam na siebie: do każdej strefy wpływa tyle, ile w niej jest. Tabela u dołu sprawdza to dla wszystkich stref naraz — oba wiersze są równe.\n\nDzięki temu da się go policzyć bez symulacji: szukamy takich udziałów, żeby dla każdej strefy zachodziło „udział strefy = suma (udział sąsiada × szansa sąsiad → strefa)”, a wszystkie razem dawały 1. Gotowy kod w Pythonie jest w ściądze. Następny krok: z udziału wizyt zrobimy tłok.',
    formulas: () => [{ ...inflowFormula(STATIONARY, HOL, 'do Holu wpływa w jednym kroku'), note: `Hol ma ${share3(STATIONARY[HOL])} — tyle samo, ile do niego wpływa.` }],
    apply: (s) => ({ ...s, phase: 'rownowaga' }),
  },
  {
    id: 'czas',
    title: 'Z wizyt na tłok',
    what: () => {
      const c = CROWD0;
      return `Wizyty mają różną długość: w Tunelu średnio ${fmtInt(c.dwell[TUNEL])} s, w Arenie ${fmtInt(c.dwell[ARENA])} s. Mnożymy udział wizyt każdej strefy przez średni czas wizyty i dzielimy przez sumę takich iloczynów. Stosy przebudowują się z wizyt na czas i pokazują ${awatarow(AVATARS)} obecnych naraz (jeden klocek = 1 awatar). Tunel spada z ${pct1(c.visits[TUNEL])} wizyt do ${pct1(c.time[TUNEL])} czasu, Arena rośnie z ${pct1(c.visits[ARENA])} do ${pct1(c.time[ARENA])}. W Arenie stoi ${awatara(c.avatars[ARENA])}.`;
    },
    why: () =>
      `Tłok w danej chwili to udział czasu, nie wizyt: kto zostaje długo, ten częściej jest „na zdjęciu”. To ta sama myśl co losowa chwila w lekcji 2.15 (paradoks inspekcji). Suma iloczynów, ${fmtFixed(CROWD0.sum, sumD)} s, to średni czas jednej wizyty w dowolnej strefie.\n\nMamy już cały przepis: tabela → rozkład stacjonarny → udział czasu → awatary. W następnym kroku użyjemy go do odpowiedzi na pytanie lekcji.`,
    formulas: () => {
      const c = CROWD0;
      const da = ratioDigits(c.visits[ARENA], c.dwell[ARENA], c.sum, sumD, c.time[ARENA], 3);
      const dt = (() => {
        for (let d = 3; d <= 6; d++) if (roundTo(roundTo(c.time[ARENA], d) * AVATARS, 1) === roundTo(c.avatars[ARENA], 1)) return d;
        return 6;
      })();
      return [
        {
          result: term('udział czasu: Arena', c.time[ARENA], fmtFixed(c.time[ARENA], 3), 'stos-arena'),
          expr: [
            '(',
            term('udział wizyt: Arena', c.visits[ARENA], fmtFixed(c.visits[ARENA], da), 'stos-arena'),
            '×',
            term('średni czas wizyty w Arenie [s]', c.dwell[ARENA], fmtInt(c.dwell[ARENA])),
            ')',
            '/',
            term('suma iloczynów wszystkich stref [s]', c.sum, fmtFixed(c.sum, sumD)),
          ],
          note: `Z ${awatarow(AVATARS)}: ${fmtInt(AVATARS)} × ${fmtFixed(c.time[ARENA], dt)} = ${av1(c.avatars[ARENA])}.`,
        },
        {
          result: term('suma iloczynów [s]', c.sum, fmtFixed(c.sum, sumD)),
          expr: c.prods.flatMap((x, z) => [...(z > 0 ? ['+'] : []), term(`${NAMES[z]}: udział wizyt × czas`, x, fmtFixed(x, sumD), `stos-${ZONE_IDS[z]}`)]),
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'czas' }),
  },
  {
    id: 'zmiana',
    title: 'Odpowiedź: zmiana jednego przejścia',
    what: () => {
      const rest = 1 - P0[HOL][TARAS];
      return `Zmieniamy jedno przejście: z Holu na Taras idzie ${pText(CHANGE_Q.p)} zamiast ${pText(P0[HOL][TARAS])}. Pozostałe ${pText(1 - CHANGE_Q.p)} dzielą Galeria i Tunel w dawnych proporcjach (${pText(P0[HOL][GALERIA])} : ${pText(P0[HOL][TUNEL])} z ${pText(rest)}), więc dostają ${pText(P_Q[HOL][GALERIA])} i ${pText(P_Q[HOL][TUNEL])}. Rozkład stacjonarny i udział czasu liczymy od nowa. Przyrost stosu jest pomarańczowy, ubytek to szara kreska na dawnej wysokości: ${changeList()}.`;
    },
    why: () => {
      const best = BEST_Q.map((k) => NAMES[k]);
      return `${fmtList(best)} nawet nie sąsiaduje z Holem, a zyskuje najwięcej. Zmiana rozchodzi się po całym łańcuchu: awatar, który nie poszedł na Taras, rusza w głąb Stacji, robi więcej obchodów i najwięcej czasu spędza tam, gdzie wizyty są długie (Arena ${fmtInt(DWELL0[ARENA])} s, Warsztat ${fmtInt(DWELL0[WARSZTAT])} s). Galeria i Tunel przejmują ruch bezpośrednio, ale Tunel zyskuje mało: wizyta w nim trwa średnio ${fmtInt(DWELL0[TUNEL])} s.\n\nWniosek do pracy: skutek zmiany w jednych drzwiach trzeba liczyć na całym łańcuchu i w czasie, a nie tylko w sąsiednich strefach.`;
    },
    formulas: () => {
      const rest = 1 - P0[HOL][TARAS];
      return [
        {
          result: term(`zmiana w strefie ${NAMES[BEST_Q[0]]} [awatary]`, DIFFS[BEST_Q[0]], fmtSigned(DIFFS[BEST_Q[0]], 1), `stos-${ZONE_IDS[BEST_Q[0]]}`),
          expr: [
            term('awatary po zmianie', roundTo(CROWD_Q.avatars[BEST_Q[0]], 1), av1(CROWD_Q.avatars[BEST_Q[0]]), `stos-${ZONE_IDS[BEST_Q[0]]}`),
            '−',
            term('awatary przed zmianą', roundTo(CROWD0.avatars[BEST_Q[0]], 1), av1(CROWD0.avatars[BEST_Q[0]]), `stos-${ZONE_IDS[BEST_Q[0]]}`),
          ],
        },
        {
          result: term(`nowa szansa ${NAMES[HOL]} → ${NAMES[GALERIA]}`, P_Q[HOL][GALERIA], fmtFixed(P_Q[HOL][GALERIA], 3), 'przejscie-hol-galeria'),
          expr: [pTerm(HOL, GALERIA), '/', term(`dawna reszta wiersza ${NAMES[HOL]} (bez Tarasu)`, rest, pText(rest)), '×', term('nowa reszta wiersza', 1 - CHANGE_Q.p, pText(1 - CHANGE_Q.p))],
          note: `Tunel tak samo: ${pText(P0[HOL][TUNEL])} / ${pText(rest)} × ${pText(1 - CHANGE_Q.p)} = ${fmtFixed(P_Q[HOL][TUNEL], 3)}.`,
        },
      ];
    },
    predict: predictChange,
    apply: (s) => ({ ...s, phase: 'zmiana' }),
    animate: { duration: 5, frame: changeFrame, lead: `Zmieniamy szansę ${NAMES[HOL]} → ${NAMES[TARAS]} i liczymy tłok od nowa.` },
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.16: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno dobrane skryptem (tests/lessons/2.16.test.ts, „przebieg domyślny"): ślad jednego awatara w kroku 1
 * odwiedza wszystkie strefy i wraca do Holu także długą pętlą przez Arenę (Hol → Tunel → Arena → Warsztat → Galeria → Hol).
 */
export const DEFAULT_SEED_2_16 = 14;

const lesson: Lesson<State> = {
  id: '2.16',
  title: 'Gdzie będzie tłok, gdy zmienimy jedno przejście?',
  part: 2,
  level: 'pogłębienie',
  requires: ['2.4', '2.5'],
  defaultSeed: DEFAULT_SEED_2_16,
  question: () =>
    `Projektanci chcą zamknąć połowę Tarasu: z Holu na Taras pójdzie **${fmtNum(CHANGE_Q.p * 100, 0)}%** wychodzących zamiast **${fmtNum(P0[HOL][TARAS] * 100, 0)}%** (reszta rozłoży się na Galerię i Tunel w dotychczasowych proporcjach). W Stacji jest naraz ok. **${fmtInt(AVATARS)}** awatarów. **W której strefie przybędzie ich najwięcej?**`,
  params: [
    {
      id: 'start',
      label: 'Start wszystkich awatarów',
      help: `Skąd startuje ${awatarow(BIG)} w kroku ${krok('wiele')}.`,
      kind: 'choice',
      default: 'hol',
      options: [
        { value: 'hol', label: 'Hol' },
        { value: 'arena', label: 'Arena' },
      ],
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export { CAM, view as lessonView };
