/**
 * Lekcja 12.4 — Porównanie map przed/po. Stan = faza + surowe losowania (świat z danymi, świat bez zmiany);
 * mapy, tasowania i skupiska liczy (raz, z pamięcią) analyze() z model.ts.
 */
import { makeEnv } from '../../engine/env';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, verbFor } from '../../engine/format';
import type { BlockItem, Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { ease, mixBlocks } from '../../engine/anim';
import {
  ALPHA, APPROX_ACTIVE, CELL, DEFAULT_SEED_124, PER_GROUP, PERMS, PRESENCE, REGIONS, SAMPLES, SAMPLE_EVERY_S, SHIFT, STREAM_DATA, STREAM_NULL,
  STREAM_NULL_PERM, STREAM_PERM, CLUSTER_THR, analyze, gridOf, bestPresentRatio, cornerRatio, countBelow, drawWorld, ratioStats, regionOf, regionShift, stepNo,
  type Analysis, type Cluster, type World,
} from './model';
import {
  REGION_AT, WIDOK_OPTIONS, absView, clusterView, diffView, massText, pText, pView, pct, ppAbs, ppShown, probek, ratioView, regionOfCells, sceneOf,
  sesji, shownDiff, shownPct, tasowan, tvText, voxelTv, wokseli, zoneTv, type Widok,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; world: World | null; nullWorld: World | null }

// ───────────────────────────── parametry ─────────────────────────────

export const params: ParamDef[] = [
  { id: 'widok', label: 'Widok', kind: 'choice', default: '3d', options: WIDOK_OPTIONS },
  { id: 'okres', label: 'Okres', kind: 'choice', default: 'przed', options: [{ value: 'przed', label: 'przed (build 1.6)' }, { value: 'po', label: 'po (build 1.7)' }] },
  { id: 'swiat', label: 'Świat', kind: 'choice', default: 'dane', options: [{ value: 'dane', label: 'nasze dane' }, { value: 'zero', label: 'świat bez zmiany' }] },
  { id: 'prog', label: 'Próg skupiska', help: 'Najmniejsza |różnica| woksela, od której należy do skupiska.', kind: 'slider', default: 0.2, min: 0.1, max: 0.5, step: 0.05, format: (v) => `${fmtFixed(v, 2)} punktu procentowego` },
];
const widokOf = (env: Env): Widok => (env.params.widok as Widok) ?? '3d';
export const thrOf = (env: Env): number => Math.round(Number(env.params.prog ?? 0.2) * 100) / 10000;
const nullShown = (env: Env): boolean => env.params.swiat === 'zero';

// ───────────────────────────── wyniki ze stanu ─────────────────────────────

export const dataOf = (s: State, env: Env): Analysis => analyze(s.world!, PERMS, env.seed, STREAM_PERM);
export const nullOf = (s: State, env: Env): Analysis => analyze(s.nullWorld!, PERMS, env.seed, STREAM_NULL_PERM);
const groupSamples = PER_GROUP * SAMPLES;

/** Skupiska istotne (p < 0,05) od największej masy. */
export const sigClusters = (a: Analysis, thr: number): Cluster[] => a.clustersAt(thr).clusters.filter((c) => c.p < ALPHA);
const bestP = (a: Analysis, thr: number): number | null => {
  const cs = a.clustersAt(thr).clusters;
  return cs.length ? Math.min(...cs.map((c) => c.p)) : null;
};
/** Liczba wokseli z p < 0,05 w każdej strefie → „5 przy starej tablicy i 3 przy nowej tablicy”. */
function regionList(a: Analysis, p: Float64Array): string {
  const n = REGIONS.map(() => 0);
  for (const c of a.active) if (p[c] < ALPHA) n[regionOf(a.grid, c)]++;
  const parts = [3, 4, 0, 1, 2].filter((r) => n[r] > 0).map((r) => `${fmtInt(n[r])} ${REGION_AT[r]}`);
  return parts.length ? fmtList(parts) : 'żadnego';
}
const clusterLine = (a: Analysis, cl: Cluster): string =>
  `${REGION_AT[regionOfCells(a.grid, cl.cells)]}: ${massText(cl.mass, cl.sign)}, ${wokseli(cl.cells.length)}, p = ${pText(cl.p)}`;
// ───────────────────────────── widok ─────────────────────────────

const setup = (_env: Env): State => ({ phase: 0, world: null, nullWorld: null });
/** Ten sam świat dla tego samego ziarna (losowanie jest deterministyczne) — wtedy tasowania liczą się raz. */
const worldCache = new Map<string, World>();
function cachedWorld(env: Env, stream: number, shift?: number): World {
  const key = `${env.seed}|${stream}`;
  let w = worldCache.get(key);
  if (!w) {
    w = drawWorld(env.rng(stream), shift === undefined ? {} : { shift });
    worldCache.set(key, w);
    if (worldCache.size > 24) worldCache.delete(worldCache.keys().next().value!);
  }
  return w;
}

/** Obrazy końców animacji kroku 6 liczone raz na parę stanów (klatki zmieniają tylko krycie i położenia klocków). */
let frameCache: { prev: State; next: State; key: string; from: SceneSpec; to: SceneSpec } | null = null;
function frameEnds(prev: State, next: State, env: Env): { from: SceneSpec; to: SceneSpec } {
  const key = `${env.seed}|${JSON.stringify(env.params)}`;
  if (!frameCache || frameCache.prev !== prev || frameCache.next !== next || frameCache.key !== key) frameCache = { prev, next, key, from: view(prev, env), to: view(next, env) };
  return frameCache;
}

function view(s: State, env: Env, fade = 1): SceneSpec {
  const w = widokOf(env);
  if (s.phase === 0 || !s.world) return sceneOf({ grid: analyzeEmpty().grid, widok: w, cubes: [], caption: 'Arena: podłoga, balkon przy tylnej ścianie, schody i dwie tablice.' });
  const a = dataOf(s, env);
  const pick = (): { a: Analysis; label: string } => (nullShown(env) && s.nullWorld ? { a: nullOf(s, env), label: 'Świat bez zmiany' } : { a, label: 'Nasze dane' });
  switch (s.phase) {
    case 1: return sceneOf(absView(a, env.params.okres === 'po' ? 'po' : 'przed', w));
    case 2: return sceneOf(diffView(a, w));
    case 3: return sceneOf(ratioView(a, PRESENCE, w));
    case 4: { const q = pick(); return sceneOf(pView(q.a, 'unc', w, `${q.label}, bez poprawki`)); }
    case 5: { const q = pick(); return sceneOf(pView(q.a, 'max', w, `${q.label}, poprawka maksimum`)); }
    case 6: { const q = pick(); return sceneOf(clusterView(q.a, thrOf(env), w, q.label, fade)); }
    case 7: return sceneOf(diffView(a, w, tvTable(s, env)));
    default: return sceneOf(clusterView(a, thrOf(env), w, 'Odpowiedź'));
  }
}
let emptyGridCache: Analysis | null = null;
function analyzeEmpty(): Analysis {
  if (!emptyGridCache) emptyGridCache = analyze({ cell: CELL, samples: 1, before: [], after: [] }, 0, 1, 1, false);
  return emptyGridCache;
}

function tvTable(s: State, env: Env) {
  const a = dataOf(s, env), z = nullOf(s, env), r = regionShift(a);
  return {
    kind: 'table' as const, id: 'strefy', title: 'Udział czasu w strefach', placement: 'corner-left' as const,
    columns: ['przed', 'po', 'różnica'],
    rows: [
      ...REGIONS.map((name, i) => ({ header: name, cells: [{ text: pct(r.before[i]) }, { text: pct(r.after[i]) }, { text: ppShort(shownPct(r.after[i]) - shownPct(r.before[i])), tag: r.after[i] > r.before[i] ? 'wiecej' : 'mniej' }] })),
      { header: 'przesunięty ruch: strefy', cells: [{ text: '' }, { text: '' }, { text: tvText(zoneTv(a).tv), strong: true }] },
      { header: 'strefy, świat bez zmiany', cells: [{ text: '' }, { text: '' }, { text: tvText(zoneTv(z).tv) }] },
      { header: 'woksele, nasze dane', cells: [{ text: '' }, { text: '' }, { text: tvText(voxelTv(a).tv) }] },
      { header: 'woksele, świat bez zmiany', cells: [{ text: '' }, { text: '' }, { text: tvText(voxelTv(z).tv) }] },
    ],
  };
}
const ppShort = (x: number): string => fmtFixed(Math.round(x * 100) / 100, 2);

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_RATIO = '12.4-p-iloraz';
export const PREDICT_NULL = '12.4-p-szum';

/** Gdzie leży największy iloraz: woksel z „∞” albo najwyższym ilorazem; „rzadki” = udział przed poniżej progu obecności. */
export function topRatioIsRare(a: Analysis): boolean {
  let best = -1, rare = false;
  for (const c of a.active) {
    const r = a.countB[c] > 0 ? a.countA[c] / a.countB[c] : a.countA[c] > 0 ? Infinity : 0;
    if (r > best) { best = r; rare = a.before[c] < PRESENCE; } else if (r === best && a.before[c] < PRESENCE) rare = true;
  }
  return rare;
}

const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'gdzie wybuchnie iloraz',
  prompt: 'Zamiast odejmować, podzielimy: udział po / udział przed w każdym wokselu. **Gdzie będą największe ilorazy?**',
  input: { type: 'choice', options: [
    { id: 'nowa', text: 'przy nowej tablicy na balkonie' },
    { id: 'stara', text: 'przy starej tablicy' },
    { id: 'katy', text: 'w rzadko odwiedzanych miejscach (kąty, brzegi)' },
  ] },
  hints: ['Pomyśl, co dzieje się z ilorazem, gdy mianownik jest bardzo mały.', 'Przy nowej tablicy „przed” było już sporo czasu z balkonu, więc mianownik jest duży.', 'Jedna próbka „przed” i kilka „po” daje iloraz kilka razy większy; zero „przed” daje „∞”.'],
  explanation: 'Iloraz wybucha tam, gdzie „przed” jest prawie zerem: w kątach i na brzegach, które ktoś odwiedził raz czy dwa.',
  reveal: (answer, state, env) => {
    const a = dataOf(state as State, env), rs = ratioStats(a), rare = topRatioIsRare(a);
    const ok = (answer === 'katy') === rare;
    return {
      truthText: rare ? `w rzadkich miejscach — ${wokseli(rs.infinite)} z ilorazem „∞”, bo „przed” nie było tam ani jednej próbki` : 'przy tablicach',
      verdict: ok ? 'trafione' : 'daleko',
      comment: answer === 'nowa'
        ? 'Przy nowej tablicy wzrost jest prawdziwy, ale mianownik duży, więc iloraz umiarkowany. Największe ilorazy dają woksele, w których „przed” było jedną próbką albo zerem.'
        : answer === 'stara' ? 'Przy starej tablicy czasu ubyło — iloraz jest tam poniżej 1.' : 'Tak: tam mianownik to jedna, dwie próbki albo zero.',
    };
  },
  samples: { correct: 'katy', wrong: 'nowa' },
};

/** Ocena liczby „fałszywych” wokseli: 0 (typowa pomyłka) zawsze daleko; trafione w granicach ±30% prawdy. */
export function nullVerdict(g: number, truth: number, active: number): 'trafione' | 'blisko' | 'daleko' {
  if (g < 1) return 'daleko';
  if (Math.abs(g - truth) <= Math.max(3, 0.3 * truth)) return 'trafione';
  return g >= truth / 2 && g <= active * ALPHA * 1.2 ? 'blisko' : 'daleko';
}
const SAMPLE_NULL = (() => {
  const env = makeEnv(DEFAULT_SEED_124, {});
  const z = analyze(drawWorld(env.rng(STREAM_NULL), { shift: 0 }), PERMS, DEFAULT_SEED_124, STREAM_NULL_PERM);
  return countBelow(z, z.pUnc);
})();
const predictNull: PredictTask = {
  kind: 'predykcja', id: PREDICT_NULL, title: 'ile fałszywych alarmów',
  prompt: `Wyobraź sobie świat bez żadnej zmiany: przed i po gracze zachowują się tak samo. Testujemy każdy z około ${fmtInt(APPROX_ACTIVE)} wokseli z danymi osobno. **Ile wokseli dostanie p < 0,05?**`,
  input: { type: 'number', min: 0, max: 1000, step: 1, unit: 'wokseli', format: (v) => wokseli(v) },
  hints: ['Wartość p poniżej 0,05 zdarza się czasem nawet wtedy, gdy nic się nie zmieniło.', 'Przy jednym teście fałszywy alarm ma szansę najwyżej 0,05 — a testów są setki.', `Górna granica: ${fmtInt(APPROX_ACTIVE)} × 0,05 = ${fmtInt(APPROX_ACTIVE * ALPHA)}; w rzadkich wokselach tasowanie nie zejdzie tak nisko, więc wyjdzie mniej.`],
  explanation: 'Każdy test ma najwyżej 5% szans na fałszywy alarm; przy setkach testów fałszywych alarmów jest kilkanaście do kilkudziesięciu.',
  reveal: (answer, state, env) => {
    const z = nullOf(state as State, env), t = countBelow(z, z.pUnc), g = Number(answer), v = nullVerdict(g, t, z.active.length);
    return {
      truthText: wokseli(t), verdict: v,
      comment: g < 1 ? 'Zero to typowa pomyłka: przy setkach testów szum zawsze daje „istotne” woksele.' : v === 'trafione' ? 'Dobre wyczucie skali fałszywych alarmów.' : `Oczekiwanie: najwyżej ${fmtInt(z.active.length)} × 0,05; w rzadkich wokselach mniej, bo tasowanie nie da tam małego p.`,
    };
  },
  samples: { correct: SAMPLE_NULL, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const CTRL = ['widok'];
const pFormula = (exceed: number, label: string): LiveFormula => ({
  result: { label: 'p', value: (exceed + 1) / (PERMS + 1), text: pText((exceed + 1) / (PERMS + 1)) },
  expr: [{ label, value: exceed + 1, text: fmtInt(exceed + 1) }, '/', { label: 'tasowania + 1', value: PERMS + 1, text: fmtInt(PERMS + 1) }],
});

const steps: Array<Step<State>> = [
  {
    id: 'mapy', title: 'Dwie mapy', controls: [...CTRL, 'okres'],
    what: (s, env) => {
      const a = dataOf(s, env), [nx, ny, nz] = a.grid.shape;
      return `Losujemy po ${sesji(PER_GROUP)} sprzed buildu 1.7 i po nim. Każda ma ${probek(SAMPLES)} pozycji głowy (co ${fmtInt(SAMPLE_EVERY_S)} s). Arenę dzielimy na [[woksel|woksele]] o boku ${fmtNum(CELL)} m: ${fmtInt(nx)} × ${fmtInt(ny)} × ${fmtInt(nz)} = ${fmtInt(a.grid.cellCount)}. Z danymi ${verbFor(a.active.length, 'jest', 'są', 'jest')} ${wokseli(a.active.length)}: dwie warstwy głów nad podłogą, dwie na balkonie i schody.\n\nKażdą sesję zamieniamy na udziały: próbki sesji w wokselu / wszystkie jej próbki. Mapa grupy to średnia udziałów jej sesji — mapa udziałów z lekcji 8.H6, „każda sesja tyle samo” z 12.2. Przełącznik „Okres” pokazuje mapę przed albo po.`;
    },
    why: 'W prawdziwych danych sesje mają różną długość i jedna długa sesja przestawia mapę (lekcja 12.2). Udziały każdej sesji sumują się do 100%, więc każda sesja waży tyle samo, a mapy przed i po dają się porównać woksel po wokselu.',
    formulas: (s, env) => {
      const A = dataOf(s, env).active.length;
      return [{ result: { label: 'typowy woksel z danymi', value: 1 / A, text: pct(1 / A) }, expr: [{ label: 'cały czas gry', value: 1, text: '100%' }, '/', { label: 'woksele z danymi', value: A, text: fmtInt(A) }] }];
    },
    apply: (s, env) => ({ ...s, phase: 1, world: cachedWorld(env, STREAM_DATA) }),
  },
  {
    id: 'roznica', title: 'Mapa różnic', controls: CTRL,
    what: (s, env) => {
      const a = dataOf(s, env), act = Array.from(a.active);
      const hi = act.reduce((m, c) => (a.diff[c] > a.diff[m] ? c : m)), lo = act.reduce((m, c) => (a.diff[c] < a.diff[m] ? c : m));
      const abs = act.map((c) => Math.abs(a.diff[c])).sort((x, y) => x - y), med = abs[Math.floor((abs.length - 1) / 2)];
      return `W każdym wokselu odejmujemy: udział po − udział przed. To [[mapa różnic]] (difference map) w punktach procentowych. Największy wzrost: ${ppShown(shownDiff(a, hi))} ${REGION_AT[regionOf(a.grid, hi)]}; największy spadek: ${ppShown(shownDiff(a, lo))} ${REGION_AT[regionOf(a.grid, lo)]}. Połowa wokseli z danymi zmienia się najwyżej o ${ppAbs(med)} w jedną albo drugą stronę — to drobny szum.`;
    },
    why: `Punkty procentowe dają się dodawać: ile czasu ubyło w jednych wokselach, tyle przybyło w innych, więc cała mapa różnic sumuje się do zera. Dlatego zmianę można potem zsumować po bryle sąsiednich wokseli (krok ${stepNo('skupiska')}).`,
    formulas: (s, env) => {
      const a = dataOf(s, env), act = Array.from(a.active);
      return [act.reduce((m, c) => (a.diff[c] > a.diff[m] ? c : m)), act.reduce((m, c) => (a.diff[c] < a.diff[m] ? c : m))].map((c, i) => ({
        result: { label: i ? 'największy spadek (punkty procentowe)' : 'największy wzrost (punkty procentowe)', value: shownDiff(a, c), text: fmtFixed(shownDiff(a, c), 2), tag: i ? 'mniej' : 'wiecej' },
        expr: [{ label: 'udział po', value: shownPct(a.after[c]) / 100, text: pct(a.after[c]) }, '−', { label: 'udział przed', value: shownPct(a.before[c]) / 100, text: pct(a.before[c]) }],
        note: i ? `Suma różnic wszystkich wokseli: ${ppAbs(Math.abs(a.diff.reduce((x, y) => x + y, 0)))} — mapa różnic sumuje się do zera.` : undefined,
      }));
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'iloraz', title: 'Iloraz map', controls: CTRL, predict: predictRatio,
    what: (s, env) => {
      const a = dataOf(s, env), rs = ratioStats(a), cr = cornerRatio(a), bp = bestPresentRatio(a);
      const corner = cr ? ` W kącie podłogi: ${fmtInt(cr.after)} / ${fmtInt(cr.before)} = ${fmtFixed(cr.after / cr.before, 1)}, a „przed” ${cr.before === 1 ? 'była tam jedna próbka' : `były tam ${probek(cr.before)}`} z ${fmtInt(groupSamples)} (${pct(cr.before / groupSamples)} czasu).` : '';
      const present = bp ? ` Wśród wokseli powyżej progu obecności najwyższy iloraz to ${fmtFixed(bp.ratio, 1)} ${REGION_AT[regionOf(a.grid, bp.cell)]}.` : '';
      return `Teraz dzielimy: iloraz = udział po / udział przed. To [[iloraz map]] (ratio map). Obie grupy mają po ${probek(groupSamples)}, więc iloraz udziałów = iloraz liczby próbek. Iloraz ponad 3 ${verbFor(rs.above3, 'ma', 'mają', 'ma')} ${wokseli(rs.above3)}, w tym ${fmtInt(rs.infinite)} „∞” (przed = 0).${corner}${present}\n\nReguła: iloraz pokazujemy tylko tam, gdzie obie mapy przekraczają [[próg obecności]] (${pct(PRESENCE)} czasu); niżej zostaje sama różnica. Na scenie takie woksele są szare.`;
    },
    why: 'Iloraz mierzy zmianę względną. Gdy mianownik to jedna próbka albo zero, szum robi z ilorazu kilkukrotny „wzrost” albo „∞”, choć w czasie gry to setne części punktu procentowego. Próg obecności odcina te woksele.',
    formulas: (s, env) => {
      const cr = cornerRatio(dataOf(s, env));
      return cr ? [{ result: { label: 'iloraz w kącie', value: Number(fmtFixed(cr.after / cr.before, 1).replace(',', '.')), text: fmtFixed(cr.after / cr.before, 1) }, expr: [{ label: 'próbki po', value: cr.after, text: fmtInt(cr.after) }, '/', { label: 'próbki przed', value: cr.before, text: fmtInt(cr.before) }] }] : [];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'test', title: 'Test w każdym wokselu', controls: [...CTRL, 'swiat'], predict: predictNull,
    what: (s, env) => {
      const a = dataOf(s, env), z = nullOf(s, env), k = countBelow(a, a.pUnc), k0 = countBelow(z, z.pUnc), A = a.active.length;
      const more = k > k0
        ? `z ${fmtInt(k)} „istotnych” wokseli mniej więcej ${fmtInt(k0)} mógł dać sam szum — i nie wiadomo, które to są`
        : `z ${fmtInt(k)} „istotnych” wokseli mniej więcej tyle samo mógł dać sam szum`;
      return `Tasujemy całe sesje między „przed” i „po” (jak w lekcji 8.H6). Każda z ${fmtInt(2 * PER_GROUP)} sesji to inny gracz, więc sesja jest tu jednostką. Gdy gracz ma kilka sesji w jednym okresie, tasuje się całych graczy (lekcja 12.1). Gdy ten sam gracz gra i przed, i po, nie da się go przenieść w całości do jednej grupy: liczymy dla niego mapę różnic (po − przed) i losowo odwracamy jej znak (test permutacyjny dla par). Robimy ${tasowan(PERMS)}, w każdym liczymy mapę różnic od nowa. Dla każdego woksela: p = (tasowania z |różnicą| ≥ zaobserwowanej + 1) / (tasowania + 1); |różnica| to różnica bez znaku minus ([[wartość bezwzględna]]). Woksele bez danych w obu grupach pomijamy — nie zawyżają liczby testów.\n\nW naszych danych [[wartość p|p]] < 0,05 ma ${wokseli(k)} z ${fmtInt(A)}. W świecie bez zmiany (nowe losowanie z tym samym modelem, przełącznik „Świat”): ${wokseli(k0)}. Gdyby każdy test dawał fałszywy alarm z szansą 0,05, byłoby ich około ${fmtInt(A)} × 0,05 = ${fmtFixed(A * ALPHA, 1)}. Wychodzi mniej, bo w rzadkich wokselach, z próbkami jednej czy dwóch sesji, żadne tasowanie nie da tak małego p. To [[problem wielokrotnych porównań]]: ${more}.`;
    },
    why: 'Przy setkach testów naraz kilkanaście czy kilkadziesiąt „istotnych” wokseli pojawia się nawet wtedy, gdy nic się nie zmieniło. Pojedynczy „istotny woksel” bez poprawki nic nie znaczy — potrzebna jest ochrona całej mapy.',
    formulas: (s, env) => {
      const a = dataOf(s, env), A = a.active.length;
      return [{ result: { label: 'oczekiwane fałszywe alarmy (górna granica)', value: A * ALPHA, text: fmtFixed(A * ALPHA, 1) }, expr: [{ label: 'woksele z danymi', value: A, text: fmtInt(A) }, '×', { label: 'próg p', value: ALPHA, text: '0,05' }] }];
    },
    apply: (s, env) => ({ ...s, phase: 4, nullWorld: cachedWorld(env, STREAM_NULL, 0) }),
  },
  {
    id: 'maksimum', title: 'Poprawka maksimum', controls: [...CTRL, 'swiat'],
    what: (s, env) => {
      const a = dataOf(s, env), z = nullOf(s, env), k = countBelow(a, a.pMax), k0 = countBelow(z, z.pMax);
      return `Poprawka maksimum (lekcja 8.H6): w każdym tasowaniu zapisujemy największą |różnicę| na całej mapie (histogram w głębi sceny). p woksela = (tasowania z największą |różnicą| ≥ |różnica woksela| + 1) / (tasowania + 1). Zostaje ${wokseli(k)} z p < 0,05: ${regionList(a, a.pMax)}. W świecie bez zmiany: ${wokseli(k0)}.`;
    },
    why: 'Każdy woksel musi pobić największy szum z całej mapy, więc w świecie bez zmiany fałszywy alarm gdziekolwiek zdarza się najwyżej w 5% światów. Cena: słaba zmiana rozlana po wielu wokselach ginie.',
    formulas: (s, env) => {
      const a = dataOf(s, env);
      let c0 = -1;
      for (const c of a.active) if (regionOf(a.grid, c) < 3 && (c0 < 0 || a.pUnc[c] < a.pUnc[c0])) c0 = c;
      if (c0 < 0) return [];
      const exceed = Math.round(a.pMax[c0] * (PERMS + 1)) - 1;
      return [{ ...pFormula(exceed, 'tasowania z maksimum ≥ |różnica woksela| + 1'), note: `Woksel ${REGION_AT[regionOf(a.grid, c0)]} z najmniejszym p bez poprawki (${pText(a.pUnc[c0])}): po poprawce maksimum p = ${pText(a.pMax[c0])}.` }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'skupiska', title: 'Poprawka skupiskowa w 3D', controls: [...CTRL, 'swiat', 'prog'],
    what: (s, env) => {
      const a = dataOf(s, env), z = nullOf(s, env), thr = thrOf(env), sig = sigClusters(a, thr), all = a.clustersAt(thr).clusters;
      const rest = all.filter((c) => c.p >= ALPHA), b0 = bestP(z, thr);
      const lines = sig.length ? `Istotne skupiska w naszych danych: ${fmtList(sig.map((cl) => clusterLine(a, cl)), 'oraz')}.` : 'W naszych danych przy tym progu nie ma istotnego skupiska.';
      const others = rest.length ? ` Pozostałe skupiska: najmniejsze p = ${pText(Math.min(...rest.map((c) => c.p)))}.` : ' Innych skupisk nie ma.';
      const zero = b0 === null
        ? ' W świecie bez zmiany przy tym progu nie powstaje żadne skupisko.'
        : b0 < ALPHA
          ? ` W świecie bez zmiany najlepsze skupisko ma p = ${pText(b0)} — to fałszywy alarm. Poprawka skupiskowa dopuszcza go w ok. 5% światów bez zmiany, nie w zerze.`
          : ` W świecie bez zmiany najlepsze skupisko ma p = ${pText(b0)}.`;
      return `Próg ${ppAbs(thr)}: woksele z |różnicą| ponad progiem łączymy w skupiska. Sąsiedzi to woksele ze wspólną ścianką — 6 kierunków, także nad i pod — i z tym samym znakiem różnicy. Masa skupiska = suma |różnic| jego wokseli. W każdym tasowaniu zapisujemy największą masę na mapie (histogram w głębi); p skupiska = (tasowania z największą masą ≥ masa skupiska + 1) / (tasowania + 1).\n\n${lines}${others}${zero} Najmniejsze możliwe p przy ${fmtCountCase(PERMS, 'tasowaniu', 'tasowaniach')} to 1 / ${fmtInt(PERMS + 1)} = ${pText(1 / (PERMS + 1))}.`;
    },
    why: 'Zmiana ruchu obejmuje zwykle bryłę sąsiednich wokseli, a szum rzadko układa się w dużą bryłę. Masa bryły odróżnia zmianę od szumu czulej niż poprawka maksimum, a nadal chroni całą mapę.',
    formulas: (s, env) => {
      const a = dataOf(s, env), sig = sigClusters(a, thrOf(env));
      if (!sig.length) return [];
      const cl = sig[0], exceed = Math.round(cl.p * (PERMS + 1)) - 1;
      return [{ ...pFormula(exceed, 'tasowania z masą ≥ masa skupiska + 1'), note: `Skupisko ${REGION_AT[regionOfCells(a.grid, cl.cells)]}: masa ${massText(cl.mass, cl.sign)}.` }];
    },
    apply: (s, env) => {
      const next: State = { ...s, phase: 6 };
      frameEnds(s, next, env); // sceny końcowe (bryły, obrysy) liczymy raz tutaj — klatka tylko miesza krycie i położenie
      return next;
    },
    animate: {
      duration: 2, lead: 'Woksele ponad progiem zlewają się w bryły.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const { from, to } = frameEnds(prev, next, env), f = Math.max(0, (t - 0.5) * 2);
        const blocks = (sc: SceneSpec) => (sc.actors.find((x) => x.id === 'woksele') as { items: BlockItem[] }).items;
        return { ...to, actors: to.actors.map((x) => {
          if (x.id === 'woksele') return { ...x, items: mixBlocks(blocks(from), blocks(to), ease(Math.min(1, t * 2))) };
          if (x.kind === 'lines' && x.id === 'skupiska') return { ...x, series: x.series.map((q) => ({ ...q, opacity: f })) };
          if (x.kind === 'labels') return { ...x, items: x.items.map((l) => (l.tags?.includes('skupisko') ? { ...l, opacity: f } : l)) };
          return x;
        }) } as SceneSpec;
      },
    },
  },
  {
    id: 'zbiorczo', title: 'Jedna liczba dla całej mapy', controls: CTRL,
    what: (s, env) => {
      const a = dataOf(s, env), z = nullOf(s, env), v = voxelTv(a), v0 = voxelTv(z), r = zoneTv(a), r0 = zoneTv(z);
      return `Przesunięty ruch (lekcja 8.H6) = suma |różnic| wszystkich wokseli / 2 = ${tvText(v.tv)}. W świecie bez zmiany ta sama miara daje ${tvText(v0.tv)}: drobna siatka mierzy głównie szum, bo każdy woksel ma po kilka czy kilkanaście próbek, a ich losowe wahania sumują się po setkach wokseli.\n\nNa pięciu strefach (tabela: podłoga, balkon, schody, okolice starej i nowej tablicy) przesunięty ruch wynosi ${tvText(r.tv)}, a w świecie bez zmiany ${tvText(r0.tv)}. Prawdziwe przesunięcie w modelu: ${fmtInt(SHIFT * 100)} punktów procentowych czasu.`;
    },
    why: 'Miara zbiorcza na drobnych wokselach rośnie z szumem, na grubych strefach mierzy prawdziwe przesunięcie. Miarę zbiorczą licz więc na strefach, a pytanie „gdzie” rozstrzygaj na wokselach z poprawką.',
    formulas: (s, env) => {
      const v = voxelTv(dataOf(s, env)), r = zoneTv(dataOf(s, env));
      return [
        { result: { label: 'przesunięty ruch na wokselach', value: v.tv / 100, text: tvText(v.tv) }, expr: [{ label: 'suma |różnic| wokseli', value: v.sum / 100, text: `${fmtFixed(v.sum, 2)}%` }, '/', { label: 'dwa', value: 2, text: '2' }] },
        { result: { label: 'przesunięty ruch na strefach', value: r.tv / 100, text: tvText(r.tv) }, expr: [{ label: 'suma |różnic| stref', value: r.sum / 100, text: `${fmtFixed(r.sum, 2)}%` }, '/', { label: 'dwa', value: 2, text: '2' }] },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: [...CTRL, 'prog'],
    what: (s, env) => {
      const a = dataOf(s, env), thr = thrOf(env), sig = sigClusters(a, thr), k = countBelow(a, a.pUnc), rs = ratioStats(a);
      const old = sig.find((c) => c.sign < 0 && regionOfCells(a.grid, c.cells) === 3), neu = sig.find((c) => c.sign > 0 && regionOfCells(a.grid, c.cells) >= 1 && regionOfCells(a.grid, c.cells) !== 3);
      const where = old && neu
        ? `Ruch poszedł za tablicą. Przy starej tablicy ubyło ${massText(old.mass)} czasu (skupisko ${wokseli(old.cells.length)}, p = ${pText(old.p)}), na balkonie przy nowej przybyło ${massText(neu.mass)} (${wokseli(neu.cells.length)}, p = ${pText(neu.p)}).`
        : `Przy progu ${ppAbs(thr)} nie widać obu skupisk naraz${sig.length ? ` (istotne: ${fmtList(sig.map((cl) => clusterLine(a, cl)), 'oraz')})` : ''} — sprawdź próg ustalony przed analizą (${ppAbs(CLUSTER_THR)}).`;
      return `${where} Na strefach przesunięto ${tvText(zoneTv(a).tv)} czasu. Wysokie ilorazy w kątach (${fmtInt(rs.above3Rare)} wokseli z ilorazem ponad 3 poniżej progu obecności) i większość z ${wokseli(k)} „istotnych” bez poprawki to szum.\n\nCzy to skutek przeniesienia tablicy? Tylko jeśli skład sesji przed i po jest podobny (ci sami gracze, sprzęt, długość sesji) — 8.H6 i 11.11.`;
    },
    formulas: (s, env) => {
      const r = zoneTv(dataOf(s, env));
      return [{ result: { label: 'przesunięty ruch na strefach', value: r.tv / 100, text: tvText(r.tv) }, expr: [{ label: 'suma |różnic| stref', value: r.sum / 100, text: `${fmtFixed(r.sum, 2)}%` }, '/', { label: 'dwa', value: 2, text: '2' }] }];
    },
    why: 'Pełna odpowiedź ma trzy części: gdzie (skupiska z p po poprawce), ile (masa w punktach procentowych, przesunięcie na strefach) i czego dane nie rozstrzygają (przyczyna).',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.4', title: 'Tablicę przeniesiono na balkon — czy ruch poszedł za nią?', part: 12, level: 'rdzeń', requires: ['12.2', '7.1'], defaultSeed: DEFAULT_SEED_124,
  question: `W buildzie 1.7 tablicę wyników w Arenie przeniesiono z podłogi przy wschodniej ścianie na balkon nad zachodnią częścią Areny. Mamy po ${sesji(PER_GROUP)} sprzed i po (po ${probek(SAMPLES)} co ${fmtInt(SAMPLE_EVERY_S)} s) i mapę Areny w wokselach ${fmtNum(CELL)} m: ${wokseli(gridOf(CELL).cellCount)}, z czego około ${fmtInt(APPROX_ACTIVE)} ma jakiekolwiek dane. Mapa ilorazu „po / przed” świeci w kilkudziesięciu miejscach, a test w każdym wokselu daje kilkadziesiąt wokseli z p < 0,05. Czy ruch przeniósł się za tablicą — i gdzie dokładnie, a gdzie to szum?`,
  params, setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export { stepNo };
export default lesson;
