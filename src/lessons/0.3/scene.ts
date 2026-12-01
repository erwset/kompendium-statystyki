/**
 * Lekcja 0.3 — budowa obrazu. Czyste funkcje: świat → kawałki SceneSpec.
 *
 * Scena płaska (kamera ortograficzna): sześć poziomych torów graczy (U1…U6, podpisy z lewej) i trzy kolumny
 * dni (pt, sob, nd) rozdzielone liniami północy. Sesja to szary pasek w kolumnie dnia startu; długość paska
 * jest proporcjonalna do czasu trwania (wspólna podziałka, skala na dole). Sesje jednego gracza z jednego
 * dnia stoją jedna za drugą w kolejności startu — pora dnia nie jest rysowana (patrz raport: odstępstwo),
 * bo na prawdziwej osi doby 12-minutowa sesja miałaby 2 piksele.
 *
 * Próbka = wąski klocek na pasku (niebieski poza Areną, pomarańczowy w Arenie), zdarzenie z logu = cienka
 * pionowa kreska nad paskiem. Po zwinięciu: klocek sesji, klocek gracza, klocek dnia.
 */
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, OverlaySpec } from '../../engine/types';
import { ZONES } from '../../world';
import { EVENT_KIND_NAMES } from '../../world/events';
import {
  DAY_NAME,
  DAY_SHORT,
  DAYS,
  DOTS_MIN_INTERVAL,
  USERS,
  dayRows,
  sessionRows,
  sessionSamples,
  userRows,
  zoneAt,
  type Level,
  type Session,
  type World,
} from './model';

// ───────────────────────────── odmiany i drobne napisy ─────────────────────────────

export const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
export const graczy = (n: number): string => fmtCount(n, 'gracz', 'graczy', 'graczy');
export const probek = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
export const zdarzen = (n: number): string => fmtCount(n, 'zdarzenie', 'zdarzenia', 'zdarzeń');
export const wierszy = (n: number): string => fmtCount(n, 'wiersz', 'wiersze', 'wierszy');
export const bledow = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
export const dni = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
export const minut = (n: number): string => fmtCount(n, 'minuta', 'minuty', 'minut');
export const sekund = (n: number): string => fmtCount(n, 'sekunda', 'sekundy', 'sekund');
/** Odstęp zapisu: „co 10 s". */
export const everyText = (interval: number): string => `co ${fmtInt(interval)} s`;
export const userName = (u: number): string => `U${u + 1}`;
export const sessionName = (id: number): string => `S${id + 1}`;
/** Czas od początku sesji: „2:05". */
export const clock = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const ZONE_NAME = Object.fromEntries(ZONES.map((z) => [z.id, z.name])) as Record<string, string>;
export const zoneName = (id: string): string => ZONE_NAME[id] ?? id;
export const ARENA_NAME = zoneName('arena');

// ───────────────────────────── układ ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 20.6, viewWidth: 22.8 };
/** Lewa i prawa krawędź kolumn dni. */
export const X0 = -9.9;
export const X1 = 11;
export const COL_W = (X1 - X0) / DAYS;
const PAD = 0.25;
const GAP = 0.12;
export const LABEL_X = -11.15;
export const laneY = (u: number): number => 3.4 - u * 1.9;
export const BAR_H = 0.5;
const DOT_H = 0.36;
const TICK = { w: 0.045, h: 0.34 };
export const ROW = { title: 9.5, counter: 8.3, dayLabel: -7.6, scale: -9.0, dayBlock: -1.2, dayInfo: -2.5 };
export const colCenter = (d: number): number => X0 + (d + 0.5) * COL_W;
export const CENTER_X = (X0 + X1) / 2;
const SESSION_BLOCK = 0.55;
const USER_BLOCK = 0.8;
const DAY_BLOCK = 1.1;

export interface Layout {
  /** Jednostki sceny na minutę gry. */
  scale: number;
  /** Lewa krawędź paska sesji. */
  left: number[];
}

/** Wspólna podziałka: najdłuższy ciąg sesji jednego gracza w jednym dniu wypełnia kolumnę. */
const layoutCache = new WeakMap<World, Layout>();

export function layoutOf(w: World): Layout {
  const hit = layoutCache.get(w);
  if (hit) return hit;
  const out = computeLayout(w);
  layoutCache.set(w, out);
  return out;
}

function computeLayout(w: World): Layout {
  const inner = COL_W - 2 * PAD;
  let scale = Infinity;
  const left = new Array<number>(w.sessions.length).fill(0);
  for (let u = 0; u < USERS; u++) {
    for (let d = 0; d < DAYS; d++) {
      const mine = w.sessions.filter((s) => s.user === u && s.day === d);
      if (mine.length === 0) continue;
      const minutes = mine.reduce((a, s) => a + s.dur / 60, 0);
      scale = Math.min(scale, (inner - GAP * (mine.length - 1)) / minutes);
    }
  }
  for (let u = 0; u < USERS; u++) {
    for (let d = 0; d < DAYS; d++) {
      let x = X0 + d * COL_W + PAD;
      for (const s of w.sessions.filter((q) => q.user === u && q.day === d)) {
        left[s.id] = x;
        x += (s.dur / 60) * scale + GAP;
      }
    }
  }
  return { scale, left };
}

export const barWidth = (s: Session, L: Layout): number => (s.dur / 60) * L.scale;
export const barCenter = (s: Session, L: Layout): number => L.left[s.id] + barWidth(s, L) / 2;
/** Położenie chwili t (s) sesji na scenie. */
export const timeX = (s: Session, L: Layout, t: number): number => L.left[s.id] + (t / 60) * L.scale;

// ───────────────────────────── klocki ─────────────────────────────

const sessionInfo = (s: Session): string => `${userName(s.user)}, sesja ${sessionName(s.id)}: ${DAY_NAME[s.day]}, ${fmtNum(s.dur / 60, 1)} min, ${zdarzen(s.events.length)}`;

/** Paski sesji (szare). `shift` — przesunięcie w lewo (wjazd z lewej), `opacity` — krycie. */
export function barItems(w: World, L: Layout, shift = 0, opacity = 1): BlockItem[] {
  return w.sessions.map((s) => ({
    key: `b${s.id}`,
    pos: [barCenter(s, L) - shift, laneY(s.user), 0],
    size: [barWidth(s, L), BAR_H, 0.1],
    color: 'neutral',
    opacity,
    tags: ['sesje', `gracz-${s.user}`],
    info: sessionInfo(s),
  }));
}

/** Klocki-sesje po zwinięciu: w środku paska, pomarańczowe, gdy sesja była w Arenie. */
export function sessionBlockItems(w: World, L: Layout, interval: number): BlockItem[] {
  const rows = sessionRows(w, interval);
  return w.sessions.map((s) => {
    const a = rows[s.id].arena;
    return {
      key: `b${s.id}`,
      pos: [barCenter(s, L), laneY(s.user), 0.1],
      size: [SESSION_BLOCK, SESSION_BLOCK, 0.2],
      color: a ? 'orange' : 'blue',
      tags: ['sesje', a ? 'sesje-arena' : 'sesje-poza'],
      info: `${sessionInfo(s)}; ${a ? `była w Arenie (${probek(rows[s.id].arenaSamples)} w Arenie)` : 'bez Areny'}`,
    };
  });
}

/**
 * Próbki pozycji jako wąskie klocki na pasku: próbka k zajmuje czas od kΔ do (k+1)Δ (ostatnia — do końca sesji).
 * `upTo` — rysuj tylko próbki, których lewy brzeg leży na lewo od tego x (animacja zapisu).
 */
export function dotItems(w: World, L: Layout, interval: number, upTo = Infinity): BlockItem[] {
  if (interval < DOTS_MIN_INTERVAL) return [];
  const out: BlockItem[] = [];
  for (const s of w.sessions) {
    const n = sessionSamples(s, interval).all;
    let v = 0;
    for (let k = 0; k < n; k++) {
      const t0 = k * interval;
      const t1 = Math.min(s.dur, t0 + interval);
      const x0 = timeX(s, L, t0);
      if (x0 > upTo) break;
      while (v < s.visits.length - 1 && t0 >= s.visits[v].to) v++;
      const zone = s.visits[v].zone;
      const a = zone === 'arena';
      out.push({
        key: `p${s.id}-${k}`,
        pos: [(x0 + timeX(s, L, t1)) / 2, laneY(s.user), 0.05],
        size: [timeX(s, L, t1) - x0, DOT_H, 0.1],
        color: a ? 'orange' : 'blue',
        tags: ['probki', a ? 'arena' : 'poza'],
        info: `${userName(s.user)}, ${sessionName(s.id)}, ${clock(t0)}: ${zoneName(zone)}`,
      });
    }
  }
  return out;
}

/** Gęsty wzór paska, gdy kropek jest za dużo: jeden klocek na wizytę (jaśniejsze barwy). */
export function denseItems(w: World, L: Layout): BlockItem[] {
  const out: BlockItem[] = [];
  for (const s of w.sessions) {
    s.visits.forEach((v, j) => {
      const a = v.zone === 'arena';
      const x0 = timeX(s, L, v.from);
      const x1 = timeX(s, L, v.to);
      out.push({
        key: `v${s.id}-${j}`,
        pos: [(x0 + x1) / 2, laneY(s.user), 0.05],
        size: [x1 - x0, DOT_H, 0.1],
        color: a ? 'orangeSoft' : 'blueSoft',
        tags: ['probki', a ? 'arena' : 'poza'],
        info: `${userName(s.user)}, ${sessionName(s.id)}: ${zoneName(v.zone)} od ${clock(v.from)} do ${clock(v.to)}`,
      });
    });
  }
  return out;
}

/** Zdarzenia z logu: cienkie kreski nad paskiem. `glowZero` — nic; `upTo` jak w dotItems. */
export function eventItems(w: World, L: Layout, upTo = Infinity): BlockItem[] {
  const out: BlockItem[] = [];
  for (const s of w.sessions) {
    s.events.forEach((e, j) => {
      const x = timeX(s, L, e.t);
      if (x > upTo) return;
      out.push({
        key: `e${s.id}-${j}`,
        pos: [x, laneY(s.user) + BAR_H / 2 + 0.06 + TICK.h / 2, 0],
        size: [TICK.w, TICK.h, 0.05],
        color: e.kind === 'blad' ? 'orange' : 'ink',
        opacity: e.kind === 'blad' ? 1 : 0.55,
        tags: ['zdarzenia', e.kind === 'blad' ? 'bledy' : 'inne'],
        info: `${userName(s.user)}, ${sessionName(s.id)}, ${clock(e.t)}: ${EVENT_KIND_NAMES[e.kind]}`,
      });
    });
  }
  return out;
}

export const userPos = (u: number): [number, number, number] => [CENTER_X, laneY(u), 0.15];
export const dayPos = (d: number): [number, number, number] => [colCenter(d), ROW.dayBlock, 0.15];

export function userBlockItems(w: World, interval: number): BlockItem[] {
  return userRows(w, interval).map((g) => ({
    key: `u${g.key}`,
    pos: userPos(g.key),
    size: [USER_BLOCK, USER_BLOCK, 0.3],
    color: g.arena ? 'orange' : 'blue',
    tags: ['gracze', g.arena ? 'gracze-arena' : 'gracze-poza'],
    info: `${userName(g.key)}: ${sesji(g.sessions)}, ${probek(g.samples)}; ${g.arena ? `w Arenie w ${fmtInt(g.arenaSessions)} z ${fmtInt(g.sessions)}` : 'ani razu w Arenie'}`,
  }));
}

export function dayBlockItems(w: World, interval: number): BlockItem[] {
  return dayRows(w, interval).map((g) => ({
    key: `d${g.key}`,
    pos: dayPos(g.key),
    size: [DAY_BLOCK, DAY_BLOCK, 0.3],
    color: g.arena ? 'orange' : g.sessions > 0 ? 'blue' : 'muted',
    tags: ['dni', g.arena ? 'dni-arena' : 'dni-poza'],
    info: `${DAY_NAME[g.key]}: ${graczy(g.users)}, ${sesji(g.sessions)}`,
  }));
}

// ───────────────────────────── podpisy, linie, nakładki ─────────────────────────────

export function titleLabels(title: string, counter: string): LabelItem[] {
  return [
    { key: 'tytul', pos: [LABEL_X, ROW.title, 0.3], text: title, style: 'title', anchor: 'left', keepLit: true },
    { key: 'licznik', pos: [LABEL_X, ROW.counter, 0.3], text: counter, style: 'value', color: 'accent', anchor: 'left', keepLit: true },
  ];
}

export function laneLabels(opacity = 1): LabelItem[] {
  return Array.from({ length: USERS }, (_, u) => ({
    key: `tor-${u}`,
    pos: [LABEL_X, laneY(u), 0.3] as [number, number, number],
    text: userName(u),
    style: 'value' as const,
    anchor: 'left' as const,
    opacity,
    keepLit: true,
  }));
}

export function dayLabels(): LabelItem[] {
  return Array.from({ length: DAYS }, (_, d) => ({
    key: `dzien-${d}`,
    pos: [colCenter(d), ROW.dayLabel, 0.3] as [number, number, number],
    text: DAY_NAME[d],
    style: 'title' as const,
    keepLit: true,
  }));
}

/** Podpisy pod klockami dni: aktywni gracze i sesje. */
export function dayInfoLabels(w: World, interval: number, opacity = 1): LabelItem[] {
  return dayRows(w, interval).map((g) => ({
    key: `dzien-info-${g.key}`,
    pos: [colCenter(g.key), ROW.dayInfo, 0.3] as [number, number, number],
    text: `${graczy(g.users)}, ${sesji(g.sessions)}`,
    style: 'normal' as const,
    opacity,
    tags: ['dni'],
  }));
}

/** Pełna liczba minut na podziałce: największa z 60 / 30 / 15 / 10 / 5, która mieści się w ćwierci kolumny… i więcej. */
export function scaleMinutes(L: Layout): number {
  return [60, 30, 20, 10, 5].find((m) => m * L.scale <= COL_W * 0.6) ?? 5;
}

/** Linie północy, oś dni i podziałka czasu (opcjonalnie). */
export function gridLines(L: Layout | null): LineSeries[] {
  const top = laneY(0) + 1.2;
  const bottom = laneY(USERS - 1) - 0.9;
  const out: LineSeries[] = Array.from({ length: DAYS + 1 }, (_, k) => ({
    key: `polnoc-${k}`,
    points: [
      [X0 + k * COL_W, top, -0.1],
      [X0 + k * COL_W, bottom, -0.1],
    ],
    color: 'grid',
    width: 1.5,
    dashed: k > 0 && k < DAYS,
  }));
  if (L) {
    const m = scaleMinutes(L);
    out.push({
      key: 'podzialka',
      points: [
        [X0, ROW.scale, 0],
        [X0 + m * L.scale, ROW.scale, 0],
      ],
      color: 'ink',
      width: 3,
    });
  }
  return out;
}

export function scaleLabel(L: Layout, opacity = 1): LabelItem[] {
  const m = scaleMinutes(L);
  return [{ key: 'podzialka', pos: [X0 + m * L.scale + 0.15, ROW.scale, 0.3], text: `${minut(m)} gry`, style: 'muted', anchor: 'left', opacity }];
}

// ───────────────────────────── tabela w rogu ─────────────────────────────

const ROWS_SHOWN = 3;
const ellipsisRow = (cols: number) => ({ header: '…', cells: Array.from({ length: cols }, () => ({ text: '…' })) });

/** Kilka pierwszych wierszy tabeli bieżącego poziomu. */
export function levelTable(w: World, level: Level, interval: number, title: string): OverlaySpec {
  const head = { kind: 'table' as const, id: 'tabela', title, placement: 'corner' as const };
  if (level === 'probka') {
    const s = w.sessions[0];
    const rows = Array.from({ length: Math.min(ROWS_SHOWN, sessionSamples(s, interval).all) }, (_, k) => ({
      header: fmtInt(k + 1),
      cells: [{ text: userName(s.user) }, { text: sessionName(s.id) }, { text: clock(k * interval) }, { text: zoneName(zoneAt(s, k * interval)), tag: zoneAt(s, k * interval) === 'arena' ? 'arena' : 'poza' }],
    }));
    return { ...head, columns: ['gracz', 'sesja', 'czas', 'strefa'], rows: [...rows, ellipsisRow(4)] };
  }
  if (level === 'zdarzenie') {
    const evs = w.sessions.flatMap((s) => s.events.map((e) => ({ s, e }))).slice(0, ROWS_SHOWN);
    const rows = evs.map(({ s, e }, k) => ({ header: fmtInt(k + 1), cells: [{ text: userName(s.user) }, { text: sessionName(s.id) }, { text: clock(e.t) }, { text: EVENT_KIND_NAMES[e.kind], tag: e.kind === 'blad' ? 'bledy' : 'inne' }] }));
    return { ...head, columns: ['gracz', 'sesja', 'czas', 'typ'], rows: [...rows, ellipsisRow(4)] };
  }
  if (level === 'sesja') {
    const rows = sessionRows(w, interval)
      .slice(0, ROWS_SHOWN)
      .map((r) => ({
        header: sessionName(r.id),
        cells: [{ text: userName(r.user) }, { text: DAY_SHORT[r.day] }, { text: `${fmtNum(r.durMin, 1)} min` }, { text: fmtInt(r.events), tag: 'zdarzenia' }, { text: r.arena ? 'tak' : 'nie', tag: r.arena ? 'sesje-arena' : 'sesje-poza', strong: true }],
      }));
    return { ...head, columns: ['gracz', 'dzień', 'długość', 'zdarzenia', 'Arena'], rows: [...rows, ellipsisRow(5)] };
  }
  if (level === 'uzytkownik') {
    const all = userRows(w, interval);
    const rows = all.slice(0, ROWS_SHOWN).map((g) => ({
      header: userName(g.key),
      cells: [{ text: fmtInt(g.sessions), tag: 'sesje' }, { text: fmtInt(g.samples), tag: 'probki' }, { text: g.arena ? 'tak' : 'nie', tag: g.arena ? 'gracze-arena' : 'gracze-poza', strong: true }],
    }));
    return { ...head, columns: ['sesje', 'próbki', 'Arena'], rows: [...rows, ellipsisRow(3)] };
  }
  const rows = dayRows(w, interval).map((g) => ({
    header: DAY_SHORT[g.key],
    cells: [{ text: fmtInt(g.users), tag: 'gracze' }, { text: fmtInt(g.sessions), tag: 'sesje' }, { text: g.arena ? 'tak' : 'nie', tag: g.arena ? 'dni-arena' : 'dni-poza', strong: true }],
  }));
  return { ...head, columns: ['gracze', 'sesje', 'Arena'], rows };
}

/** Pełna tabela graczy (krok 9). */
export function usersTable(w: World, interval: number, title: string): OverlaySpec {
  return {
    kind: 'table',
    id: 'gracze',
    title,
    placement: 'full',
    columns: ['sesje', 'sesje w Arenie', 'próbki', 'był w Arenie'],
    rows: userRows(w, interval).map((g) => ({
      header: userName(g.key),
      cells: [
        { text: fmtInt(g.sessions), tag: 'sesje' },
        { text: fmtInt(g.arenaSessions), tag: 'sesje-arena' },
        { text: fmtInt(g.samples), tag: 'probki' },
        { text: g.arena ? 'tak (1)' : 'nie (0)', tag: g.arena ? 'gracze-arena' : 'gracze-poza', strong: true },
      ],
    })),
  };
}

// ───────────────────────────── poziome paski udziałów ─────────────────────────────

export const SHARE = { x0: -9.9, w: 19.8, h: 0.8 };

/** Pasek 100%: z lewej część `a` (pomarańczowa), reszta niebieska. */
export function shareBar(key: string, y: number, a: number, all: number, tagA: string, tagB: string, infoA: string, infoB: string): BlockItem[] {
  if (all <= 0) return [];
  const wa = (a / all) * SHARE.w;
  const out: BlockItem[] = [];
  if (a > 0) out.push({ key: `${key}-a`, pos: [SHARE.x0 + wa / 2, y, 0], size: [wa, SHARE.h, 0.2], color: 'orange', tags: [tagA], info: infoA });
  if (a < all) out.push({ key: `${key}-b`, pos: [SHARE.x0 + wa + (SHARE.w - wa) / 2, y, 0], size: [SHARE.w - wa, SHARE.h, 0.2], color: 'blue', tags: [tagB], info: infoB });
  return out;
}

export function shareLabels(key: string, y: number, title: string, value: string, tags: string[]): LabelItem[] {
  return [
    { key: `${key}-t`, pos: [SHARE.x0 - 0.1, y + 0.85, 0.3], text: title, style: 'title', anchor: 'left', tags },
    { key: `${key}-v`, pos: [SHARE.x0 + SHARE.w + 0.1, y + 0.85, 0.3], text: value, style: 'value', color: 'orange', anchor: 'right', tags },
  ];
}

/** Zestaw aktorów sceny osi czasu w stałej kolejności i o stałych id. */
export function actors(parts: { bars: BlockItem[]; dots: BlockItem[]; events: BlockItem[]; units: BlockItem[]; extra?: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] }): ActorSpec[] {
  return [
    { kind: 'lines', id: 'linie', series: parts.lines },
    { kind: 'blocks', id: 'paski', shape: 'box', items: parts.bars },
    { kind: 'blocks', id: 'probki', shape: 'box', items: parts.dots },
    { kind: 'blocks', id: 'zdarzenia', shape: 'box', items: parts.events },
    { kind: 'blocks', id: 'jednostki', shape: 'box', items: parts.units },
    { kind: 'blocks', id: 'udzialy', shape: 'box', items: parts.extra ?? [] },
    { kind: 'labels', id: 'podpisy', items: parts.labels },
  ];
}
