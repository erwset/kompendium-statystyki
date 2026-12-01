/**
 * LEKCJA 1.14 „Lepiej na każdym sprzęcie, gorzej razem?” — paradoks Simpsona (spis: „Paradoks Simpsona”).
 *
 * Układ plików:
 *   model.ts   — stałe świata (DEFAULT_SIMPSON), dane z szumem kwantylowym, porównanie przed/po na liczbach pokazanych,
 *   scene.ts   — dwa panele histogramów z klockami-sesjami, warstwy w głąb, tabela składu, słupki rozkładu,
 *   lesson.ts  — stan, dziewięć kroków, obraz i animacja rozjazdu warstw (ten plik),
 *   sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane (klasa i czas klatki każdej sesji). Liczby we wzorach i tekstach liczone z danych
 * (`compare`) albo ze stałych model.ts.
 */
import { ease, lerp, lerp3, lerpCamera, mixBlocks } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUILD_NEW,
  DEFAULT_CFG,
  IMPROVE,
  MIN_SHARE_PARADOX,
  SHARE_AFTER,
  SHARE_BEFORE,
  SHARE_STEP,
  STEP_ORDER,
  STREAM_MAIN,
  STRONG_MS,
  THRESHOLD,
  WEAK_MS,
  ZONE_NAME,
  EMPTY_LAYER_TEXT,
  compare,
  hasEmptyLayer,
  drawData,
  r1,
  r3,
  stepNo,
  type Compare,
  type Data,
  type StepId,
} from './model';
import { CAM_FRONT, CAM_OBLIQUE, T, f1, fc, fixedFormula, fw, mainScene, meanT, overallFormula, pct, pp, sc, share, signed, sesji, totalFormula } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Dane przebiegu: 200 sesji przed, 200 po. */
  data: Data;
  /** Warstwy złożone z powrotem (przełącznik „złóż warstwy”, od kroku 3). */
  folded: boolean;
  /** Krok 8: udział słabego po z suwaka i dane dla niego (ta sama kolejka sesji). Poza krokiem 8 — null. */
  slider: { share: number; data: Data } | null;
}

export const PREDICT_SPLIT = '1.14-p-rozbicie';

function setup(env: Env): State {
  return { phase: 'pytanie', data: drawData(DEFAULT_CFG, env.rng(STREAM_MAIN)), folded: false, slider: null };
}

const cmpCache = new WeakMap<Data, Compare>();
/** Porównanie przed/po dla danych (raz na zestaw danych). */
export function cmpOfData(d: Data): Compare {
  let c = cmpCache.get(d);
  if (!c) {
    c = compare(d, DEFAULT_CFG);
    cmpCache.set(d, c);
  }
  return c;
}
export const cmpOf = (s: State): Compare => cmpOfData(s.slider?.data ?? s.data);

const foldedParam = (env: Env): boolean => env.params.zloz === true;
function shareParam(env: Env): number {
  const v = env.params.udzialPo;
  return typeof v === 'number' ? v : SHARE_AFTER;
}

const krok = (id: StepId): string => String(stepNo(id));

// ───────────────────────────── obraz ─────────────────────────────

const PHASE_AT: Record<Phase, number> = Object.fromEntries([['pytanie', 0], ...STEP_ORDER.map((id, k) => [id, k + 1])]) as Record<Phase, number>;
const after = (s: State, id: StepId): boolean => PHASE_AT[s.phase] >= stepNo(id);

function caption(s: State, c: Compare): string {
  if (!after(s, 'warstwy')) return 'Z lewej sesje przed wdrożeniem (niebieskie klocki), z prawej po wdrożeniu (pomarańczowe). Każdy klocek to jedna sesja; trójkąty pod osiami to średnie.';
  const layers = s.folded ? 'Warstwy są złożone: obie klasy sprzętu stoją w jednym histogramie.' : 'Warstwa tylna to słaby sprzęt, przednia — mocny. Kamerę można obracać.';
  if (s.phase === 'rozklad') return `${layers} Nad panelami: efekt składu, zmiana wewnątrz warstw i klamra zmiany całości.`;
  if (s.phase === 'prog') return `${layers} Udział słabego sprzętu po wdrożeniu: ${pct(c.wA)}.`;
  return layers;
}

function view(s: State, _env: Env): SceneSpec {
  const c = cmpOf(s);
  const split = after(s, 'warstwy') && !s.folded;
  return mainScene({
    data: s.slider?.data ?? s.data,
    cmp: c,
    split,
    means: after(s, 'warstwy') ? 'warstwy' : 'calosc',
    counts: after(s, 'sklad') && s.phase !== 'rozklad',
    table: !after(s, 'sklad') || s.phase === 'rozklad' ? 'brak' : after(s, 'staly-sklad') && s.phase !== 'prog' ? 'staly' : 'sklad',
    waterfall: s.phase === 'rozklad',
    camera: after(s, 'warstwy') ? CAM_OBLIQUE : CAM_FRONT,
    caption: caption(s, c),
  });
}

// ───────────────────────────── animacja kroku 3: rozjazd warstw i obrót kamery ─────────────────────────────

function fadeActor(a: ActorSpec, k: number): ActorSpec {
  switch (a.kind) {
    case 'blocks':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'labels':
      return { ...a, items: a.items.map((it) => ({ ...it, opacity: (it.opacity ?? 1) * k })) };
    case 'lines':
      return { ...a, series: a.series.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * k })) };
    default:
      return { ...a, opacity: (a.opacity ?? 1) * k };
  }
}

function mixSeries(from: LineSeries[], to: LineSeries[], p: number): LineSeries[] {
  return [...from.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * (1 - p) })), ...to.map((x) => ({ ...x, opacity: (x.opacity ?? 1) * p }))];
}

/** Obraz pośredni: klocki i osie jadą, trójkąty przenikają, podpisy gasną w pierwszej połowie i wracają w drugiej. */
function mixScene(a: SceneSpec, b: SceneSpec, t: number): SceneSpec {
  const p = ease(t);
  const prev = new Map(a.actors.map((x) => [`${x.kind}:${x.id}`, x]));
  const seen = new Set<string>();
  const actors: ActorSpec[] = b.actors.map((y) => {
    const id = `${y.kind}:${y.id}`;
    seen.add(id);
    const x = prev.get(id);
    if (!x) return fadeActor(y, y.kind === 'labels' ? Math.max(0, 2 * t - 1) : p);
    if (x.kind === 'blocks' && y.kind === 'blocks') return { ...y, items: mixBlocks(x.items, y.items, p) };
    if (x.kind === 'axis' && y.kind === 'axis') return { ...y, from: lerp3(x.from, y.from, p), to: lerp3(x.to, y.to, p), opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) };
    if (x.kind === 'lines' && y.kind === 'lines') return { ...y, series: mixSeries(x.series, y.series, p) };
    if (x.kind === 'labels' && y.kind === 'labels') return t < 0.5 ? fadeActor(x, 1 - 2 * t) : fadeActor(y, 2 * t - 1);
    return y;
  });
  for (const x of a.actors) if (!seen.has(`${x.kind}:${x.id}`)) actors.push(fadeActor(x, x.kind === 'labels' ? Math.max(0, 1 - 2 * t) : 1 - p));
  return { ...b, camera: lerpCamera(a.camera, b.camera, p), actors, caption: 'Klocki rozjeżdżają się w głąb według sprzętu, kamera obraca się na widok z ukosa.' };
}

const frameCache = new WeakMap<State, { prev: State; a: SceneSpec; b: SceneSpec }>();
function splitFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  let c = frameCache.get(next);
  if (!c || c.prev !== prev) {
    c = { prev, a: view(prev, env), b: view(next, env) };
    frameCache.set(next, c);
  }
  if (t <= 0) return c.a;
  if (t >= 1) return c.b;
  return mixScene(c.a, c.b, t);
}

// ───────────────────────────── składniki wzorów ─────────────────────────────

function layerFormula(c: Compare, weak: boolean): LiveFormula {
  const d = weak ? c.dW : c.dS;
  return {
    result: T(`zmiana w warstwie ${weak ? 'słabego' : 'mocnego'} sprzętu`, d, signed(d, 1), weak ? 'slaby' : 'mocny'),
    expr: [meanT(c, 1, weak), '−', meanT(c, 0, weak)],
  };
}

/** Efekt składu według specyfikacji kroku 6: różnica średnich warstw PRZED (przy równej zmianie w warstwach to ta sama liczba co po). */
export const compStep = (c: Compare): number => r3((c.wA - c.wB) * r1(c.mBw - c.mBs));

function compFormula(c: Compare): LiveFormula {
  const v = compStep(c);
  const same = Math.abs(r1(c.mAw - c.mAs) - r1(c.mBw - c.mBs)) < 1e-9;
  return {
    result: T('efekt składu', v, signed(v, 1), 'efekt-skladu'),
    expr: ['(', share(c, 1, true), '−', share(c, 0, true), ')', '×', '(', meanT(c, 0, true), '−', meanT(c, 0, false), ')'],
    note: same
      ? `Zmiana w obu warstwach jest taka sama, więc różnica średnich warstw po jest ta sama co przed: ${f1(c.mAw)} − ${f1(c.mAs)} = ${f1(r1(c.mAw - c.mAs))} ms.`
      : 'Zmiany w warstwach są różne: ten rachunek jest tylko przybliżeniem (piaskownica liczy rozkład dokładnie).',
  };
}

function withinFormula(c: Compare): LiveFormula {
  return {
    result: T('zmiana wewnątrz warstw', c.within, signed(c.within, 1), 'wewnatrz'),
    expr: [share(c, 0, true), '×', T('zmiana słabego', c.dW, f1(c.dW), 'slaby'), '+', share(c, 0, false), '×', T('zmiana mocnego', c.dS, f1(c.dS), 'mocny')],
    note: 'Zmiany w warstwach ważone udziałami sprzed wdrożenia — tym samym składem przed i po.',
  };
}

const thresholdFormula = (): LiveFormula => ({
  result: T('próg (wzrost udziału słabego)', THRESHOLD, fmtFixed(THRESHOLD, 3)),
  expr: [T('poprawa w każdej warstwie', IMPROVE, f1(IMPROVE)), '/', '(', T('średnia słabego przed', WEAK_MS, f1(WEAK_MS), 'przed-slaby'), '−', T('średnia mocnego przed', STRONG_MS, f1(STRONG_MS), 'przed-mocny'), ')'],
  note: `Czyli ${pp(THRESHOLD * 100)}.`,
});

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

/** „w obu klasach −1,0 ms” albo „słaby −1,0, mocny −0,5 ms”. */
function layerChanges(c: Compare): string {
  return Math.abs(c.dW - c.dS) < 1e-9 ? `w obu klasach ${signed(c.dW, 1)} ms` : `słaby ${signed(c.dW, 1)} ms, mocny ${signed(c.dS, 1)} ms`;
}

const direction = (x: number): string => (x > 1e-9 ? 'pogorszenie' : x < -1e-9 ? 'poprawa' : 'brak zmiany');

// ───────────────────────────── predykcja (krok 2) ─────────────────────────────

const OPT = { both: 'obie-gorzej', one: 'jedna-gorzej', better: 'obie-lepiej', unknown: 'nie-wiadomo' };

const predictSplit: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SPLIT,
  title: 'co pokaże rozbicie na sprzęt',
  prompt: `Średni czas klatki w strefie ${ZONE_NAME} po wdrożeniu wzrósł. W Arenie grają dwie klasy sprzętu: słaby i mocny. **Co pokaże porównanie przed i po osobno w każdej klasie?**`,
  input: {
    type: 'choice',
    options: [
      { id: OPT.both, text: 'pogorszenie w obu klasach' },
      { id: OPT.one, text: 'pogorszenie w jednej klasie, w drugiej bez zmian albo poprawa' },
      { id: OPT.better, text: 'poprawa w obu klasach' },
      { id: OPT.unknown, text: 'z samej średniej całości nie da się tego przewidzieć' },
    ],
  },
  hints: [
    'Zastanów się, co poza buildem mogło się zmienić między tymi dwoma okresami.',
    'Średnia całości zależy od dwóch rzeczy: od średnich w klasach i od tego, ile sesji jest w każdej klasie.',
    'Słaby sprzęt ma dużo dłuższą klatkę niż mocny. Jeśli po wdrożeniu przybyło sesji na słabym sprzęcie, średnia całości mogła wzrosnąć, nawet gdy w każdej klasie klatka się skróciła. Rozbicie w następnym kroku pokaże, czy tak było.',
  ],
  explanation: 'Rozbicie według sprzętu pokazało, co dzieje się w każdej klasie osobno. Średnia całości tego nie mówi, bo miesza dwie klasy w proporcjach, które mogą się zmieniać.',
  revealAt: 'warstwy',
  reveal(answer, state) {
    const c = cmpOf(state as State);
    const truth = `słaby ${f1(c.mBw)} → ${f1(c.mAw)} ms, mocny ${f1(c.mBs)} → ${f1(c.mAs)} ms`;
    const bothBetter = c.dW < 0 && c.dS < 0;
    const actual = bothBetter ? OPT.better : c.dW > 0 && c.dS > 0 ? OPT.both : OPT.one;
    if (answer === actual) return { truthText: truth, verdict: 'trafione', comment: 'Trafione. Całość i klasy sprzętu mogą mówić co innego — kolejne kroki pokazują, skąd ta różnica.' };
    if (answer === OPT.unknown)
      return {
        truthText: truth,
        verdict: 'blisko',
        comment: `Uczciwa odpowiedź: sama średnia całości nie mówi, co dzieje się w klasach. Tutaj w klasach jest ${direction(c.dW)} i ${direction(c.dS)}, a całość pokazuje ${direction(c.total)}.`,
      };
    return {
      truthText: truth,
      verdict: 'daleko',
      comment: `To najczęstsze założenie: „razem jest gorzej, więc gdzieś musi być gorzej”. Tutaj ${bothBetter ? 'w obu klasach jest poprawa' : 'klasy zmieniają się inaczej, niż zakładałeś'}, a całość i tak pokazuje ${direction(c.total)}. Brakujący składnik to zmiana proporcji klas.`,
    };
  },
  samples: { correct: OPT.better, wrong: OPT.both },
};

// ───────────────────────────── kroki ─────────────────────────────

const SPLIT_CONTROLS = ['zloz'];

const steps: Array<Step<State>> = [
  {
    id: 'calosc',
    title: 'Całość',
    what: (s) => {
      const c = cmpOf(s);
      return `Na scenie dwa histogramy czasu klatki w strefie ${ZONE_NAME}: z lewej ${sesji(c.nB)} przed wdrożeniem buildu ${BUILD_NEW} (niebieskie klocki), z prawej ${sesji(c.nA)} po wdrożeniu (pomarańczowe). Każdy klocek to jedna sesja. Trójkąty pod osiami to średnie: ${fc(c, c.before)} ms przed i ${fc(c, c.after)} ms po.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Tak wygląda wynik w raporcie: jedna średnia przed, jedna po i różnica ${signed(c.total, 1)} ms. Wygląda na to, że build ${c.total > 0 ? 'wydłużył' : 'skrócił'} klatkę. Zespół wydajności twierdzi, że build skraca klatkę na każdym sprzęcie. Żeby to sprawdzić, trzeba zajrzeć do środka średnich.`;
    },
    formulas: (s) => [totalFormula(cmpOf(s))],
    apply: (s) => ({ ...s, phase: 'calosc' }),
  },
  {
    id: 'predykcja',
    title: 'Zgadnij, zanim rozbijemy',
    what: (s) =>
      `Zanim rozbijemy sesje według sprzętu, zapisujemy Twoje przewidywanie. W strefie ${ZONE_NAME} grają dwie klasy sprzętu: słaby i mocny. Średnia całości zmieniła się o ${signed(cmpOf(s).total, 1)} ms.`,
    why: () =>
      'Przewidywanie zapisane przed rozbiciem pokaże założenie, które zwykle robimy po cichu: „razem jest gorzej, więc gdzieś musi być gorzej”. Następny krok sprawdzi je na danych.',
    predict: predictSplit,
    apply: (s) => ({ ...s, phase: 'predykcja' }),
  },
  {
    id: 'warstwy',
    title: 'Warstwy',
    what: (s) => {
      const c = cmpOf(s);
      return `Klocki rozjeżdżają się w głąb sceny według sprzętu. Każda klasa sprzętu staje się osobną [[warstwa|warstwą]] (stratum): grupą, w której porównujemy przed i po osobno. Sesje na słabym sprzęcie idą na warstwę tylną, na mocnym — na przednią. Każda warstwa ma własny histogram i własną średnią. Słaby sprzęt: ${f1(c.mBw)} → ${f1(c.mAw)} ms, mocny: ${f1(c.mBs)} → ${f1(c.mAs)} ms. Kamerę możesz teraz obracać, a przełącznik „złóż warstwy” zsuwa je z powrotem.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      const both = c.dW < 0 && c.dS < 0;
      return `Zmiana ${layerChanges(c)}. ${both ? 'W każdej warstwie build skraca klatkę — zespół wydajności ma rację.' : ''} Skoro w warstwach jest ${direction(c.dW)}, a całość pokazuje ${direction(c.total)}, zmiana całości musi mieć jeszcze inne źródło niż build. Następny krok sprawdza, ile sesji stoi w każdej warstwie.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [layerFormula(c, true), layerFormula(c, false)];
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'warstwy', folded: foldedParam(env) }),
    animate: { duration: 4.5, frame: splitFrame, lead: 'Rozsuwamy klocki w głąb według klasy sprzętu i obracamy kamerę.' },
  },
  {
    id: 'sklad',
    title: 'Skład',
    what: (s) => {
      const c = cmpOf(s);
      const ratio = c.kA / c.kB;
      return `W rogu tabela, nad warstwami liczby sesji. Przed wdrożeniem słaby sprzęt miał ${c.kB} z ${c.nB} sesji (${pct(c.wB)}), po wdrożeniu ${c.kA} z ${c.nA} (${pct(c.wA)}). Klocków na tylnej warstwie panelu „po” jest ${krotnie(ratio >= 1 ? ratio : 1 / ratio)} ${ratio >= 1 ? 'więcej' : 'mniej'} niż w panelu „przed”.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Po wdrożeniu do strefy ${ZONE_NAME} przyszło dużo graczy na słabym sprzęcie — na przykład po kampanii reklamowej. Zmienił się więc skład: udział słabego sprzętu wzrósł z ${pct(c.wB)} do ${pct(c.wA)}. Między okresami zmienił się nie tylko build, ale też to, kto gra. Następny krok pokazuje, jak skład wchodzi do średniej całości.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [0, 1].map((p) => ({
        result: share(c, p as 0 | 1, true),
        expr: [T(`sesje na słabym sprzęcie ${p === 0 ? 'przed' : 'po'}`, p === 0 ? c.kB : c.kA, fmtInt(p === 0 ? c.kB : c.kA), p === 0 ? 'przed-slaby' : 'po-slaby'), '/', T(`wszystkie sesje ${p === 0 ? 'przed' : 'po'}`, p === 0 ? c.nB : c.nA, fmtInt(p === 0 ? c.nB : c.nA), p === 0 ? 'przed' : 'po')],
      }));
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'sklad', folded: foldedParam(env) }),
  },
  {
    id: 'rachunek',
    title: 'Całość z warstw',
    what: (s) => {
      const c = cmpOf(s);
      return `Liczymy średnią całości z dwóch warstw: średnia całości = udział słabego × średnia słabego + udział mocnego × średnia mocnego. Przed: ${fw(c.wB)} × ${f1(c.mBw)} + ${fw(1 - c.wB)} × ${f1(c.mBs)} = ${fc(c, c.before)} ms. Po: ${fw(c.wA)} × ${f1(c.mAw)} + ${fw(1 - c.wA)} × ${f1(c.mAs)} = ${fc(c, c.after)} ms. To te same liczby, które pokazały trójkąty w kroku ${krok('calosc')}.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Średnia całości to średnia ważona średnich warstw, a wagami są udziały (lekcja 1.13). Średnie warstw zmieniły się o ${signed(c.dW, 1)} ms, a waga słabego sprzętu — wolniejszego o ${f1(r1(c.mBw - c.mBs))} ms — wzrosła z ${fw(c.wB)} do ${fw(c.wA)}. Wagi zmieniły się mocniej niż wartości. Następny krok rozdziela te dwa ruchy i mierzy każdy osobno.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [overallFormula(c, 0), overallFormula(c, 1)];
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'rachunek', folded: foldedParam(env) }),
  },
  {
    id: 'rozklad',
    title: 'Rozkład zmiany',
    what: (s) => {
      const c = cmpOf(s);
      return `Nad panelami dwa słupki i klamra. Zmianę całości (${signed(c.total, 1)} ms) rozkładamy na dwie części. Pierwsza to [[efekt składu]] (composition effect): ile zmieniłaby się średnia całości od samej zmiany udziałów. Druga to zmiana wewnątrz warstw: ${signed(c.within, 1)} ms. Razem: ${fmtFixed(compStep(c), 1)} + (${fmtFixed(c.within, 1)}) = ${fmtFixed(c.total, 1)} ms.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Pogorszenie całości bierze się w całości ze zmiany wag: sam efekt składu daje ${signed(compStep(c), 1)} ms, a build odejmuje z tego ${fmtFixed(-c.within, 1)} ms. Gdy zależność widoczna w każdej warstwie odwraca się po złożeniu warstw razem, mówimy o [[paradoks Simpsona|paradoksie Simpsona]] (Simpson’s paradox). Rachunki są poprawne: całość i warstwy odpowiadają na różne pytania. Następny krok pokazuje porównanie, które odpowiada na pytanie o build.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [
        compFormula(c),
        withinFormula(c),
        { result: T('zmiana całości', c.total, signed(c.total, 1), 'razem'), expr: [T('efekt składu', compStep(c), fmtFixed(compStep(c), 1), 'efekt-skladu'), '+', T('zmiana wewnątrz warstw', c.within, fmtFixed(c.within, 1), 'wewnatrz')] },
      ];
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'rozklad', folded: foldedParam(env) }),
  },
  {
    id: 'staly-sklad',
    title: 'To samo porównanie przy tym samym składzie',
    what: (s) => {
      const c = cmpOf(s);
      return `Przeliczamy średnią „po” na skład sprzed wdrożenia: udziały jak przed (${fw(c.wB)} i ${fw(1 - c.wB)}), średnie warstw jak po. Wychodzi ${fw(c.wB)} × ${f1(c.mAw)} + ${fw(1 - c.wB)} × ${f1(c.mAs)} = ${fc(c, c.fixedMix)} ms — w tabeli ostatni wiersz. Zmiana przy tym samym składzie: ${fc(c, c.fixedMix)} − ${fc(c, c.before)} = ${fc(c, c.within)} ms.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Jeśli pytanie brzmi „czy build skraca klatkę”, porównujemy grupy o tym samym składzie. Wtedy zmiana proporcji sprzętu nie dokłada niczego do wyniku. Wychodzi ${signed(c.within, 1)} ms — tyle samo co ${Math.abs(c.dW - c.dS) < 1e-9 ? 'w każdej warstwie' : 'średnio w warstwach'}. Jak wyrównywać skład przy wielu warstwach naraz, pokazuje lekcja 11.11. Następny krok sprawdza, jak duża zmiana składu wystarcza, żeby odwrócić wynik całości.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [fixedFormula(c), { result: T('zmiana przy tym samym składzie', c.within, sc(c, c.within), 'staly'), expr: [T('po przy składzie przed', c.fixedMix, fc(c, c.fixedMix), 'staly'), '−', T('średnia całości przed', c.before, fc(c, c.before), 'przed')] }];
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'staly-sklad', folded: foldedParam(env) }),
  },
  {
    id: 'prog',
    title: 'Kiedy paradoks się pojawia',
    what: (s) => {
      const c = cmpOf(s);
      const verdict = c.paradox ? 'W każdej warstwie poprawa, a całość pokazuje pogorszenie: paradoks jest.' : hasEmptyLayer(c) ? `Paradoks: ${EMPTY_LAYER_TEXT}.` : c.total > 0 ? 'Całość pokazuje pogorszenie.' : 'Całość też pokazuje poprawę: paradoksu nie ma.';
      return `Suwakiem pod kartą zmieniasz udział słabego sprzętu po wdrożeniu — teraz ${pct(c.wA)}. Udział przed zostaje ${pct(c.wB)}, build ten sam. Średnia całości przed: ${fc(c, c.before)} ms, po: ${fc(c, c.after)} ms, zmiana całości: ${sc(c, c.total)} ms. ${verdict}`;
    },
    why: () => {
      const minShare = MIN_SHARE_PARADOX;
      return `Próg to poprawa podzielona przez różnicę średnich warstw: ${f1(IMPROVE)} / ${fmtNum(WEAK_MS - STRONG_MS, 1)} = ${fmtFixed(THRESHOLD, 3)}, czyli ${pp(THRESHOLD * 100)}. Gdy udział słabego sprzętu wzrośnie o więcej, całość pokaże pogorszenie mimo poprawy w każdej warstwie. Przy udziale przed ${pct(SHARE_BEFORE)} granica wypada na ${fmtPct(SHARE_BEFORE + THRESHOLD, 1)}, więc na suwaku co ${pct(SHARE_STEP)} pierwszy taki udział to ${pct(minShare)}. Paradoks nie jest rzadkim dziwactwem: wystarczy, że skład przesunie się bardziej, niż wynosi poprawa podzielona przez różnicę między warstwami.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [thresholdFormula(), overallFormula(c, 1), totalFormula(c)];
    },
    controls: ['udzialPo', 'zloz'],
    apply: (s, env) => {
      const w = shareParam(env);
      return { ...s, phase: 'prog', folded: foldedParam(env), slider: { share: w, data: drawData({ ...DEFAULT_CFG, shareA: w }, env.rng(STREAM_MAIN)) } };
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const c = cmpOf(s);
      return `Nikt nie kłamie. Zmiana czasu klatki przez build ${BUILD_NEW}: ${layerChanges(c)}. Średnia całości zmieniła się o ${signed(c.total, 1)} ms, bo udział słabego sprzętu skoczył z ${pct(c.wB)} do ${pct(c.wA)}: efekt składu to ${signed(compStep(c), 1)} ms.`;
    },
    why: (s) => {
      const c = cmpOf(s);
      return `Do raportu: zmiana w klasach (${signed(c.within, 1)} ms) jako efekt buildu, a osobno zmiana składu jako powód, dla którego przeciętna sesja w strefie ${ZONE_NAME} jest teraz ${c.total > 0 ? 'wolniejsza' : 'szybsza'}. Obie liczby są prawdziwe i odpowiadają na różne pytania: „co zrobił build” i „jak wygląda przeciętna sesja teraz”. Porównując okresy, zawsze sprawdzaj, czy skład grup się nie zmienił — lekcja 11.4 zbiera takie zagrożenia.`;
    },
    formulas: (s) => {
      const c = cmpOf(s);
      return [{ result: T('zmiana całości', c.total, signed(c.total, 1), 'razem'), expr: [T('efekt składu', c.comp, fmtFixed(c.comp, 1), 'efekt-skladu'), '+', T('zmiana wewnątrz warstw', c.within, fmtFixed(c.within, 1), 'wewnatrz')] }];
    },
    controls: SPLIT_CONTROLS,
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', folded: foldedParam(env), slider: null }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 1.14: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno domyślne — dobrane skryptem (kryteria: tests/lessons/1.14.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_1_14 = 3;

const lesson: Lesson<State> = {
  id: '1.14',
  title: 'Lepiej na każdym sprzęcie, gorzej razem?',
  part: 1,
  level: 'rdzeń',
  requires: ['1.13'],
  defaultSeed: DEFAULT_SEED_1_14,
  question: (s) => {
    const c = cmpOf(s);
    return `Po wdrożeniu buildu ${BUILD_NEW} średni czas klatki w strefie ${ZONE_NAME} wzrósł z **${fc(c, c.before)}** do **${fc(c, c.after)} ms** (${sesji(c.nB)} przed, ${fmtNum(c.nA)} po). Zespół wydajności przysięga, że build skraca klatkę o ${f1(IMPROVE)} ms na każdym sprzęcie. Czy ktoś kłamie? Co naprawdę się stało — i którą liczbę wpisać do raportu?`;
  },
  params: [
    { id: 'zloz', label: 'Złóż warstwy', help: 'Zsuwa obie warstwy sprzętu z powrotem w jeden histogram.', kind: 'toggle', default: false },
    {
      id: 'udzialPo',
      label: 'Udział słabego sprzętu po wdrożeniu',
      help: 'Jaka część sesji po wdrożeniu jest na słabym sprzęcie. Udział przed i build zostają bez zmian.',
      kind: 'slider',
      default: SHARE_AFTER,
      min: 0,
      max: 1,
      step: SHARE_STEP,
      format: (v) => fmtPct(v),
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
