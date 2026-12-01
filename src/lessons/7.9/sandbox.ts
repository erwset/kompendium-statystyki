/**
 * Lekcja 7.9 — piaskownica: które gałęzie, strefy, strona testu, sesje na grupę, prawdziwy efekt.
 * Przy ustawieniach domyślnych tydzień na scenie = tydzień z kroków, a akcja „200 tygodni” = krok 5.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { BlockItem, Demo, Env, LiveFormula, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { ZONES, type ZoneId } from '../../world';
import {
  ALPHA, HARDWARE, MEASURES, NH, NM, NW, PATHS, PER_GROUP, RESAMPLES_SIM, RESAMPLES_TREE, STREAM_PERM, STREAM_WEEK, WEEKS, WINDOWS,
  drawWeek, findsTotal, independentChance, pathIndex, pathName, simulateWeeks, testWeek, weekHasFind, weeksWithFind, type SimResult,
} from './model';
import { CAM, fmtPv, weeksActors } from './scene';

export interface SandboxState {
  /** p jednego tygodnia: strefa po strefie, po 48 ścieżek (z 200 tasowaniami). */
  week: Float64Array;
  sim: SimResult | null;
}

/** Odczyt „gdyby ścieżki były niezależne”; powyżej 99,95% „ponad 99,9%” (zaokrąglenie do 100,0% sugerowałoby pewność). */
export function independentReadout(chance: number): Readout {
  return chance > 0.9995
    ? { label: 'gdyby ścieżki były niezależne', text: 'ponad 99,9%', tag: 'niezalezne' }
    : { label: 'gdyby ścieżki były niezależne', text: fmtPct(chance, 1), value: chance, tag: 'niezalezne' };
}

const ZONE_ORDER: ZoneId[] = ['arena', ...ZONES.map((z) => z.id).filter((id) => id !== 'arena')];
const on = (env: Env, id: string): boolean => env.params[id] !== false;
const zonesOf = (env: Env): ZoneId[] => (env.params.strefy === 'wszystkie' ? ZONE_ORDER : ['arena']);
const sideOf = (env: Env): boolean => env.params.strona === 'po-danych';
const nOf = (env: Env): number => Number(env.params.n ?? PER_GROUP);
const effOf = (env: Env): number => Math.round(Number(env.params.efekt ?? 0) * 10) / 10;

const pick = (env: Env, prefix: string, items: ReadonlyArray<{ id: string }>): number[] => items.map((_, i) => i).filter((i) => on(env, `${prefix}${items[i].id}`));
/** Wybrane ścieżki w obrębie jednej strefy (indeksy 0…47). */
export function selected(env: Env): number[] {
  const ms = pick(env, 'm_', MEASURES), hs = pick(env, 'h_', HARDWARE), ws = pick(env, 'w_', WINDOWS);
  const out: number[] = [];
  for (const m of ms) for (const h of hs) for (const w of ws) out.push(pathIndex(m, h, w));
  return out;
}
/** Wybrane ścieżki we wszystkich strefach (indeksy w wierszu tygodnia). */
const selectedAll = (env: Env): number[] => zonesOf(env).flatMap((_, z) => selected(env).map((k) => z * PATHS + k));
/** Liczba ścieżek analizy = iloczyn liczby opcji (strona wybrana po danych liczy się jak druga ścieżka). */
const pathCount = (env: Env): number => selected(env).length * zonesOf(env).length * (sideOf(env) ? 2 : 1);

const toggles = (prefix: string, items: ReadonlyArray<{ id: string; name: string }>, group: string): ParamDef[] =>
  items.map((it) => ({ id: `${prefix}${it.id}`, label: `${group}: ${it.name}`, kind: 'toggle' as const, default: true }));

function oneWeek(env: Env): Float64Array {
  const zones = zonesOf(env), out = new Float64Array(zones.length * PATHS);
  zones.forEach((zone, z) => {
    const data = drawWeek(z === 0 ? env.rng(STREAM_WEEK) : env.rng(STREAM_WEEK).fork(z), nOf(env), effOf(env), zone);
    out.set(testWeek(data, RESAMPLES_TREE, z === 0 ? env.rng(STREAM_PERM) : env.rng(STREAM_PERM).fork(z), sideOf(env)).p, z * PATHS);
  });
  return out;
}

/** Siatka ścieżek jednego tygodnia: wiersz = strefa × miara, kolumna = sprzęt × okno. */
function gridActors(s: SandboxState, env: Env): BlockItem[] {
  const sel = new Set(selected(env)), zones = zonesOf(env), rows = zones.length * NM, pitch = Math.min(0.42, 5.2 / rows);
  const items: BlockItem[] = [];
  zones.forEach((zone, z) => {
    for (let k = 0; k < PATHS; k++) {
      const m = Math.floor(k / (NH * NW)), col = k % (NH * NW), row = z * NM + m;
      const p = s.week[z * PATHS + k], use = sel.has(k), few = Number.isNaN(p), hit = use && !few && p < ALPHA;
      items.push({
        key: `${z}-${k}`, pos: [(col - (NH * NW - 1) / 2) * 0.62 + (Math.floor(col / NW) - 1.5) * 0.25, 5.2 - (row + 0.5) * pitch, 0], size: Math.min(0.34, pitch * 0.8),
        color: !use ? 'neutral' : few ? 'muted' : hit ? 'accent' : 'blue', opacity: use ? 1 : 0.25, glow: hit, tags: hit ? ['alarm'] : [],
        info: `${ZONES.find((x) => x.id === zone)!.name}: ${pathName(k)} — ${!use ? 'wyłączona' : few ? 'za mało sesji' : `p = ${fmtPv(p)}`}`,
      });
    }
  });
  return items;
}

const SIM_CENTER: [number, number] = [0, -3.4];
function view(s: SandboxState, env: Env): SceneSpec {
  const sel = selectedAll(env), hits = sel.filter((k) => s.week[k] < ALPHA).length;
  const actors: SceneSpec['actors'] = [
    { kind: 'blocks', id: 'siatka', shape: 'box', items: gridActors(s, env), glowMinSize: 0.3 },
    { kind: 'labels', id: 'siatka-podpisy', items: [
      { key: 'tytul', pos: [0, 5.85, 0], text: `jeden tydzień: ${fmtCount(sel.length, "ścieżka", "ścieżki", "ścieżek")}, ${verbFor(hits, "świeci", "świecą", "świeci")} ${fmtInt(hits)}`, style: 'title' },
      { key: 'kolumny', pos: [0, -0.35, 0], text: 'kolumny: sprzęt (wszystkie, słaby, średni, mocny) × okno; wiersze: strefa × miara', style: 'muted' },
    ] },
  ];
  if (s.sim) {
    const n = s.sim.weeks, found = weeksWithFind(s.sim, sel);
    actors.push(...weeksActors({ sim: s.sim, find: (j) => weekHasFind(s.sim!, j, sel), shown: n, title: 'tygodnie: kropka świeci, gdy coś wyszło',
      counter: `${fmtInt(found)} z ${fmtInt(n)} (${fmtPct(found / n, 1)})`, center: SIM_CENTER, pitch: 0.4, idPrefix: 'p-' }));
  }
  return { camera: CAM, actors, caption: s.sim ? 'Na górze jeden tydzień, na dole symulacja. Przygaszone ścieżki są wyłączone.' : `Kliknij „${fmtInt(WEEKS)} tygodni”, żeby sprawdzić, jak często przy tych ustawieniach coś wychodzi.` };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    ...toggles('m_', MEASURES, 'miara'),
    ...toggles('h_', HARDWARE, 'sprzęt'),
    ...toggles('w_', WINDOWS, 'okno'),
    { id: 'strefy', label: 'Strefy', kind: 'choice', default: 'arena', options: [{ value: 'arena', label: 'tylko Arena' }, { value: 'wszystkie', label: `wszystkie ${fmtInt(ZONES.length)}` }] },
    { id: 'strona', label: 'Strona testu', kind: 'choice', default: 'dwustronnie', options: [{ value: 'dwustronnie', label: 'dwustronnie' }, { value: 'po-danych', label: 'wybrana po danych' }] },
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: PER_GROUP, min: 40, max: 400, step: 20, format: (v) => fmtInt(v) },
    { id: 'efekt', label: 'Prawdziwy efekt (poprawa)', kind: 'slider', default: 0, min: 0, max: 2, step: 0.2, format: (v) => `${fmtFixed(v, 1)} ms` },
  ],
  init: (env) => ({ week: oneWeek(env), sim: null }),
  view,
  formulas: (_s, env) => {
    const parts = [
      { label: 'miary', v: pick(env, 'm_', MEASURES).length }, { label: 'podgrupy sprzętu', v: pick(env, 'h_', HARDWARE).length },
      { label: 'okna', v: pick(env, 'w_', WINDOWS).length }, { label: 'strefy', v: zonesOf(env).length }, { label: 'strony testu', v: sideOf(env) ? 2 : 1 },
    ];
    const expr: LiveFormula['expr'] = [];
    parts.forEach((p, i) => { if (i) expr.push('×'); expr.push({ label: p.label, value: p.v, text: fmtInt(p.v) }); });
    return [{ result: { label: 'liczba ścieżek', value: pathCount(env), text: fmtInt(pathCount(env)) }, expr }];
  },
  readouts: (s, env): Readout[] => {
    const k = pathCount(env), sel = selectedAll(env);
    const out: Readout[] = [
      independentReadout(independentChance(k)),
    ];
    if (s.sim) {
      const found = weeksWithFind(s.sim, sel);
      out.unshift(
        { label: 'tygodnie z „odkryciem”', text: `${fmtPct(found / s.sim.weeks, 1)} (${fmtInt(found)} z ${fmtInt(s.sim.weeks)})`, value: found / s.sim.weeks, tag: 'alarm', strong: true },
        { label: 'średnio „istotnych” ścieżek w tygodniu', text: fmtNum(findsTotal(s.sim, sel) / s.sim.weeks, 2) },
      );
    } else out.unshift({ label: 'tygodnie z „odkryciem”', text: `kliknij „${fmtInt(WEEKS)} tygodni”` });
    if (sel.some((j) => Number.isNaN(s.week[j]))) out.push({ label: 'uwaga', text: 'część ścieżek pominięta: za mało sesji w podgrupie' });
    return out;
  },
  actions: [{
    id: 'tygodnie', label: `${fmtInt(WEEKS)} tygodni`,
    *run(s, env) {
      const zones = zonesOf(env);
      const gen = simulateWeeks(env, { perGroup: nOf(env), effectMs: effOf(env), zones, sideAfterData: sideOf(env), resamples: RESAMPLES_SIM }, WEEKS, zones.length > 1 || nOf(env) > 200 ? 1 : 10);
      let st = gen.next();
      while (!st.done) { yield { ...s, sim: st.value }; st = gen.next(); }
      return { ...s, sim: st.value };
    },
    progress: (s) => (s.sim ? s.sim.weeks / WEEKS : 0),
  }],
  intro: `Wyłączaj gałęzie, dokładaj strefy i stronę testu wybraną po danych, potem kliknij „${fmtInt(WEEKS)} tygodni”. Przy efekcie 0 każdy „odkryty” tydzień to fałszywy alarm. Przy ustawieniach domyślnych zobaczysz tydzień i symulację z kroków.`,
};
