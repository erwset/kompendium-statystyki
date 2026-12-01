/**
 * Lekcja 13.S4 — model studium „Nowy samouczek zwiększył powroty?”. Jeden wiersz = jeden nowy gracz (gracze niezależni).
 * Kohorty dzienne: dni −28…27 (osiem tygodni −4…3), nowi gracze równo w dniach: PC 2 000, VR 1 000 tygodniowo.
 * Czas do powrotu: szansa powrotu do dnia d = R∞ × (1 − e^(−d / TAU)), R∞ = 1,4 × D7; TAU dobrane tak, by do dnia 7 wróciło D7.
 * Każdy gracz losuje trzy liczby (reklama, czy wróci, kiedy) — przełączniki zmieniają tylko progi, gracze zostają ci sami.
 * Weterani (grupa placebo): na tygodniową kohortę losujemy „wrócił w ciągu 7 dni” z szansą VET (+ ferie).
 * Dane i fakty w pamięci podręcznej (klucz: ziarno + ustawienia) — stan lekcji to tylko etap.
 */
import type { Env, Params } from '../../engine/types';
import { parallelTrends } from '../../stats/causal';
import { survivalAt } from '../../stats/survival';

export const R_INF_RATIO = 1.4;
export const TAU = -7 / Math.log(1 - 1 / R_INF_RATIO); // 5,59
export const D7_BASE = { pc: 30, vr: 24 } as const;     // prawdziwe D7 przed (%)
export const TUTORIAL = 4, HOLIDAY = 2;                  // punkty procentowe
export const WEEKLY = { pc: 2000, vr: 1000 } as const;
export const WEEKS = [-4, -3, -2, -1, 0, 1, 2, 3] as const;
export const FIRST_DAY = -28, LAST_DAY = 27, EXPORT_DAY = 28, HORIZON = 7;
export const AD_SHARE = 35, AD_SHARE_AFTER = 55, AD_GAP = 10;  // udział z reklam (%) i o ile niższe D7 graczy z reklam
export const VET = { pc: 55, vr: 50 } as const;                  // weterani: wrócił w ciągu 7 dni (%)
export const VET_WEEKLY = { pc: 10000, vr: 5000 } as const;       // weteranów jest więcej niż nowych graczy
export const FAKE_WEEK = -2;
export const Z95 = 1.96;
export const DEFAULT_SEED_S4 = 14;
const STREAM_PC = 1, STREAM_VR = 2, STREAM_VET = 3;

export const STEP_ORDER = ['panel', 'horyzont', 'vr', 'roznica', 'sprawdziany', 'odpowiedz'] as const;
export type StepId = (typeof STEP_ORDER)[number];
export const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;

export type Plat = 'pc' | 'vr';
export interface Config { tutorial: number; holiday: number; exportDay: number; horizon: number; holidayPcOnly: boolean; ads: boolean; volume: number }
export const DEFAULT_CONFIG: Config = { tutorial: TUTORIAL, holiday: HOLIDAY, exportDay: EXPORT_DAY, horizon: HORIZON, holidayPcOnly: false, ads: false, volume: 1 };
export function configOf(p: Params): Config {
  const num = (k: string, d: number): number => (typeof p[k] === 'number' ? (p[k] as number) : d);
  const flag = (k: string, d: boolean): boolean => (typeof p[k] === 'boolean' ? (p[k] as boolean) : d);
  const h = p.horizon === undefined ? HORIZON : Number(p.horizon);
  return { tutorial: num('tutorial', TUTORIAL), holiday: num('holiday', HOLIDAY), exportDay: num('exportDay', EXPORT_DAY), horizon: h,
    holidayPcOnly: flag('holidayPcOnly', false), ads: flag('ads', false), volume: num('volume', 1) };
}

/** Prawdziwe D7 (%) gracza bez podziału na źródło: platforma, okres. */
export function trueD7(pl: Plat, after: boolean, c: Config): number {
  if (!after) return D7_BASE[pl];
  return D7_BASE[pl] + (pl === 'pc' ? c.tutorial + c.holiday : c.holidayPcOnly ? 0 : c.holiday);
}
/** Szansa, że gracz wróci do dnia d (wartość oczekiwana modelu). */
export const returnBy = (d7: number, d: number): number => R_INF_RATIO * (d7 / 100) * (1 - Math.exp(-d / TAU));
/** Oczekiwany odsetek „wrócił do dziś” (%) dla kohort w podanych wiekach (dni). */
export const expectedToday = (d7: number, ages: readonly number[]): number => (100 * ages.reduce((a, g) => a + returnBy(d7, g), 0)) / ages.length;
export const range = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ───────────── dane ─────────────
export interface Players { day: Int16Array; ad: Uint8Array; t: Float64Array } // t = Infinity: nie wróci nigdy
export interface Data { pc: Players; vr: Players; vet: Record<Plat, Array<{ x: number; n: number }>> }

function drawPlayers(pl: Plat, c: Config, env: Env): Players {
  const rng = env.rng(pl === 'pc' ? STREAM_PC : STREAM_VR), perWeek = Math.max(7, Math.round(WEEKLY[pl] * c.volume));
  const n = perWeek * WEEKS.length, day = new Int16Array(n), ad = new Uint8Array(n), t = new Float64Array(n);
  let k = 0;
  for (const w of WEEKS) for (let i = 0; i < perWeek; i++, k++) {
    const d = 7 * w + Math.floor((i * 7) / perWeek), after = d >= 0;
    const u1 = rng.float(), u2 = rng.float(), u3 = rng.float();
    let d7 = trueD7(pl, after, c);
    if (pl === 'pc') {
      ad[k] = u1 < ((c.ads && after ? AD_SHARE_AFTER : AD_SHARE) / 100) ? 1 : 0;
      d7 += (AD_SHARE / 100) * AD_GAP - (ad[k] ? AD_GAP : 0);   // mieszanka 35% daje dokładnie trueD7
    }
    day[k] = d;
    t[k] = u2 < returnBy(d7, Infinity) ? -TAU * Math.log(1 - u3) : Infinity;
  }
  return { day, ad, t };
}
function drawVeterans(c: Config, env: Env): Data['vet'] {
  const rng = env.rng(STREAM_VET), out = { pc: [], vr: [] } as Data['vet'];
  for (const pl of ['pc', 'vr'] as const) {
    const n = Math.max(7, Math.round(VET_WEEKLY[pl] * c.volume));
    for (const w of WEEKS) {
      const p = (VET[pl] + (w >= 0 && (pl === 'pc' || !c.holidayPcOnly) ? c.holiday : 0)) / 100;
      let x = 0; for (let i = 0; i < n; i++) if (rng.float() < p) x++;
      out[pl].push({ x, n });
    }
  }
  return out;
}

/** Mała pamięć podręczna (ostatnie wpisy). */
function memo<K, V>(f: (k: K, key: string) => V, size = 12): (k: K, key: string) => V {
  const cache = new Map<string, V>();
  return (k, key) => {
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const v = f(k, key);
    cache.set(key, v);
    if (cache.size > size) cache.delete(cache.keys().next().value as string);
    return v;
  };
}
const dataMemo = memo((a: { c: Config; env: Env }) => ({ pc: drawPlayers('pc', a.c, a.env), vr: drawPlayers('vr', a.c, a.env), vet: drawVeterans(a.c, a.env) }));
export const dataOf = (c: Config, env: Env): Data =>
  dataMemo({ c, env }, `${env.seed}|${c.tutorial}|${c.holiday}|${c.holidayPcOnly}|${c.ads}|${c.volume}`);

// ───────────── fakty ─────────────
const r1 = (v: number): number => Math.round(10 * v) / 10;
/** Komórka odsetka: zliczenia i odsetek pokazywany z jednym miejscem (%); `q` = ten sam odsetek jako ułamek z trzema miejscami. */
export interface Cell { x: number; n: number; pct: number; q: number }
const cell = (x: number, n: number): Cell => { const pct = n > 0 ? r1((100 * x) / n) : NaN; return { x, n, pct, q: pct / 100 }; };
/** Porównanie „różnica w różnicach” czterech komórek: liczby z pokazanych odsetków. */
export interface DiD { tb: Cell; ta: Cell; cb: Cell; ca: Cell; chT: number; chC: number; did: number; se: number; sePts: number; half: number; lo: number; hi: number }
export function didOf(tb: Cell, ta: Cell, cb: Cell, ca: Cell): DiD {
  const chT = r1(ta.pct - tb.pct), chC = r1(ca.pct - cb.pct), did = r1(chT - chC);
  const v = (c: Cell): number => (c.q * (1 - c.q)) / c.n;
  const se = Math.round(1e4 * Math.sqrt(v(tb) + v(ta) + v(cb) + v(ca))) / 1e4, sePts = Math.round(1e4 * se) / 100;
  const half = r1(Z95 * sePts);
  return { tb, ta, cb, ca, chT, chC, did, se, sePts, half, lo: r1(did - half), hi: r1(did + half) };
}
/** Przed/po w jednej grupie (naiwne). */
export interface Change { b: Cell; a: Cell; ch: number; se: number; sePts: number; half: number }
function changeOf(b: Cell, a: Cell): Change {
  const se = Math.round(1e4 * Math.sqrt((b.q * (1 - b.q)) / b.n + (a.q * (1 - a.q)) / a.n)) / 1e4, sePts = Math.round(1e4 * se) / 100;
  return { b, a, ch: r1(a.pct - b.pct), se, sePts, half: r1(Z95 * sePts) };
}

export interface Week { w: number; n: number; mature: boolean; d: number | null; partial: number | null; today: number | null }
export interface Facts {
  c: Config;
  matureWeeks: { before: number[]; after: number[] };
  today: Record<Plat, { b: Cell; a: Cell }>;
  ages: { before: [number, number]; after: [number, number] | null };
  cells: Record<Plat, { b: Cell; a: Cell }> | null;
  km: Record<Plat, { b: number | null; a: number | null }>;
  weeks: Record<Plat, Week[]>;
  naive: Change | null;
  did: DiD | null;
  /** Różnica PC − VR (pokazane odsetki) w okresie przed i „PC bez samouczka” = VR po + ta różnica. */
  gap: number | null; counterfactual: number | null;
  trends: { gaps: number[]; slope: number; lo: number; hi: number } | null;
  fake: DiD | null;
  vet: DiD | null;
  adShare: { b: number; a: number; ch: number };
  curves: { b: number[]; a: number[] };
}
/** Tygodnie, w których KAŻDY gracz miał co najmniej `horizon` dni obserwacji: 7 × tydzień + 6 ≤ dzień eksportu − horyzont. */
export const isMature = (w: number, c: Config): boolean => 7 * w + 6 <= c.exportDay - c.horizon;
const weekOf = (d: number): number => Math.floor(d / 7);

function factsFrom(data: Data, c: Config): Facts {
  const E = c.exportDay, H = c.horizon;
  const before = WEEKS.filter((w) => w < 0 && isMature(w, c)), after = WEEKS.filter((w) => w >= 0 && isMature(w, c));
  const count = (p: Players, keep: (d: number) => boolean, ok: (t: number, d: number) => boolean): Cell => {
    let x = 0, n = 0;
    for (let i = 0; i < p.day.length; i++) { const d = p.day[i]; if (!keep(d)) continue; n++; if (ok(p.t[i], d)) x++; }
    return cell(x, n);
  };
  const inWeeks = (ws: number[]) => (d: number): boolean => ws.includes(weekOf(d));
  const byH = (t: number): boolean => t <= H;
  const cellsFor = (p: Players) => ({ b: count(p, inWeeks(before), byH), a: count(p, inWeeks(after), byH) });
  const todayFor = (p: Players) => ({ b: count(p, (d) => d < 0 && d < E, (t, d) => t <= E - d), a: count(p, (d) => d >= 0 && d < E, (t, d) => t <= E - d) });
  const kmFor = (p: Players, aft: boolean): number | null => {
    const times: number[] = [], ev: number[] = [];
    let maxAge = 0;
    for (let i = 0; i < p.day.length; i++) {
      const d = p.day[i]; if (d >= E || (d >= 0) !== aft) continue;
      const age = E - d; maxAge = Math.max(maxAge, age);
      times.push(Math.min(p.t[i], age)); ev.push(p.t[i] <= age ? 1 : 0);
    }
    if (maxAge < H) return null;
    return r1(100 * (1 - survivalAt(times, ev, [H])[0].survival));
  };
  const weeksFor = (p: Players): Week[] => WEEKS.map((w) => {
    const all = count(p, (d) => weekOf(d) === w && d < E, () => true).n;
    if (all === 0) return { w, n: 0, mature: false, d: null, partial: null, today: null };
    const mature = isMature(w, c);
    const today = count(p, (d) => weekOf(d) === w && d < E, (t, d) => t <= E - d).pct;
    const partial = count(p, (d) => weekOf(d) === w && d < E, (t, d) => t <= Math.min(H, E - d)).pct;
    return { w, n: all, mature, d: mature ? count(p, (d) => weekOf(d) === w, byH).pct : null, partial: mature ? null : partial, today };
  });
  const curveFor = (p: Players, aft: boolean): number[] => {
    const out: number[] = [];
    for (let g = 0; g <= 56; g++) {
      let x = 0, n = 0;
      for (let i = 0; i < p.day.length; i++) { const d = p.day[i]; if (d >= E || (d >= 0) !== aft || E - d < g) continue; n++; if (p.t[i] <= g) x++; }
      if (n === 0) break;
      out.push((100 * x) / n);
    }
    return out;
  };
  const okCells = before.length > 0 && after.length > 0;
  const cells = okCells ? { pc: cellsFor(data.pc), vr: cellsFor(data.vr) } : null;
  const did = cells ? didOf(cells.pc.b, cells.pc.a, cells.vr.b, cells.vr.a) : null;
  const weeks = { pc: weeksFor(data.pc), vr: weeksFor(data.vr) };
  const preW = weeks.pc.filter((w) => w.w < 0 && w.d !== null).map((w) => w.w);
  let trends: Facts['trends'] = null;
  if (preW.length >= 3) {
    const t = preW.map((w) => weeks.pc[w + 4].d as number), v = preW.map((w) => weeks.vr[w + 4].d as number);
    const pt = parallelTrends(t, v, preW.length);
    trends = { gaps: preW.map((_, i) => r1(t[i] - v[i])), slope: r1(pt.gapSlope), lo: r1(pt.lower), hi: r1(pt.upper) };
  }
  const fb = [-4, -3].filter((w) => isMature(w, c)), fa = [-2, -1].filter((w) => isMature(w, c));
  const fake = fb.length && fa.length ? didOf(count(data.pc, inWeeks(fb), byH), count(data.pc, inWeeks(fa), byH), count(data.vr, inWeeks(fb), byH), count(data.vr, inWeeks(fa), byH)) : null;
  const vetCell = (pl: Plat, ws: number[]): Cell => { let x = 0, n = 0; for (const w of ws) { x += data.vet[pl][w + 4].x; n += data.vet[pl][w + 4].n; } return cell(x, n); };
  const vet = okCells ? didOf(vetCell('pc', before), vetCell('pc', after), vetCell('vr', before), vetCell('vr', after)) : null;
  const share = (aft: boolean): number => { let x = 0, n = 0; for (let i = 0; i < data.pc.day.length; i++) { const d = data.pc.day[i]; if (d >= E || (d >= 0) !== aft) continue; n++; x += data.pc.ad[i]; } return n ? r1((100 * x) / n) : NaN; };
  const adB = share(false), adA = share(true);
  const gap = cells ? r1(cells.pc.b.pct - cells.vr.b.pct) : null;
  return {
    c, matureWeeks: { before, after }, today: { pc: todayFor(data.pc), vr: todayFor(data.vr) },
    ages: { before: [E + 1, E - FIRST_DAY], after: E >= 1 ? [Math.max(1, E - LAST_DAY), E] : null },
    cells, km: { pc: { b: kmFor(data.pc, false), a: kmFor(data.pc, true) }, vr: { b: kmFor(data.vr, false), a: kmFor(data.vr, true) } },
    weeks, naive: cells ? changeOf(cells.pc.b, cells.pc.a) : null, did,
    gap, counterfactual: cells && gap !== null ? r1(cells.vr.a.pct + gap) : null,
    trends, fake, vet, adShare: { b: adB, a: adA, ch: r1(adA - adB) },
    curves: { b: curveFor(data.pc, false), a: curveFor(data.pc, true) },
  };
}
const factsMemo = memo((a: { c: Config; env: Env }) => factsFrom(dataOf(a.c, a.env), a.c), 16);
export const factsOf = (c: Config, env: Env): Facts => factsMemo({ c, env }, `${env.seed}|${JSON.stringify(c)}`);
export const lessonFacts = (env: Env): Facts => factsOf(DEFAULT_CONFIG, env);

/** Czy przedział zawiera zero (sprawdzian „bez efektu”). */
export const containsZero = (d: DiD): boolean => d.lo <= 0 && d.hi >= 0;
