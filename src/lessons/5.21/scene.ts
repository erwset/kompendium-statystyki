/**
 * Lekcja 5.21 — scena płaska: z lewej tabela zdarzeń (10 000 sesji w 20 kolumnach po 500; sesja = kreska,
 * pomarańczowa, gdy choć jedno jej zdarzenie jest w podpróbce; poziome kreski = granice bloków), z prawej panel
 * „co przeżyło” (wiersze-metryki: pełna tabela niebieska, podpróbka pomarańczowa, stosunek), pod panelem cechy metody.
 * Tu też pomocniki tekstów: nazwy metod, formaty wartości metryk.
 */
import { NO_VALUE, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, LabelItem, LineSeries, SceneSpec } from '../../engine/types';
import {
  EVENTS_PER_SESSION, N_SESSIONS, blockCount,
  type Draw, type KeyId, type MethodId, type MetricId, fullValue, subValue,
} from './model';

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

/** Ułamek szansy w zapisie SQL (kropka, bo to literał zapytania). */
export const sqlRate = (rate: number): string => String(Number(rate.toPrecision(6)));
export const KEY_SQL: Record<KeyId, string> = { sesja: 'sesja_id', gracz: 'uzytkownik', zdarzenie: 'id zdarzenia' };
export const KEY_NAME: Record<KeyId, string> = { sesja: 'sesja', gracz: 'gracz', zdarzenie: 'zdarzenie' };

/** Warunek RAND() w podpisie sceny (zwykły tekst, bez kropki dziesiętnej): „WHERE RAND() < 1%” = `RAND() < 0.01`. */
const randSql = (rate: number): string => `WHERE RAND() < ${fmtPct(rate)}`;

/** Krótki zapis metody (podpis na scenie). */
export function methodSql(method: MethodId, rate: number, key: KeyId = 'sesja', rows = 0): string {
  switch (method) {
    case 'rand': return randSql(rate);
    case 'order': return `ORDER BY RAND() LIMIT ${rows}`;
    case 'tablesample': return `TABLESAMPLE SYSTEM (${sqlRate(rate * 100)} PERCENT)`;
    case 'hash': return `skrót FARM_FINGERPRINT(${KEY_SQL[key]})`;
  }
}

export interface Badges { repeatable: string; readsAll: string; unit: string }
export function badgesOf(method: MethodId, key: KeyId = 'sesja'): Badges {
  switch (method) {
    case 'rand': return { repeatable: 'nie', readsAll: 'tak', unit: 'wiersz' };
    case 'order': return { repeatable: 'nie', readsAll: 'tak, i sortuje', unit: 'wiersz (dokładnie n)' };
    case 'tablesample': return { repeatable: 'nie', readsAll: 'nie, tylko bloki', unit: 'blok danych' };
    case 'hash': return { repeatable: 'tak', readsAll: 'tak', unit: `klucz: ${KEY_NAME[key]}` };
  }
}

export const METRIC_TITLE: Record<MetricId, string> = {
  srednia: 'średnia długość sesji',
  odsetek: 'odsetek zdarzeń typu błąd',
  unikalni: 'unikalni gracze ÷ szansa',
  maksimum: 'najdłuższa sesja',
  rzadka: 'nieudane teleporty ÷ szansa',
  zlaczenie: 'zdarzeń na sesję (złączenie)',
};

/** Wartość metryki w zapisie (jedna liczba miejsc na wielkość w całej lekcji). */
export function fmtMetric(m: MetricId, v: number | null): string {
  if (v === null) return NO_VALUE;
  switch (m) {
    case 'srednia': return `${fmtFixed(v, 1)} min`;
    case 'odsetek': return fmtPct(v, 3);
    case 'unikalni': return fmtInt(Math.round(v));
    case 'maksimum': return `${fmtInt(Math.round(v))} min`;
    case 'rzadka': return fmtInt(Math.round(v));
    case 'zlaczenie': return fmtFixed(v, 2);
  }
}
export const fmtRatio = (r: number | null): string => (r === null ? NO_VALUE : fmtFixed(r, 2));

// ───────────────────────────── geometria ─────────────────────────────

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
const COLS = 20;
const PER_COL = N_SESSIONS / COLS;
const TX0 = -10.7;
const COL_W = 0.36;
const STRIP = 0.3;
const TOP = 8.2;
const TABLE_H = 17;
const SH = TABLE_H / PER_COL;
const colX = (c: number): number => TX0 + c * COL_W + STRIP / 2;
const sessionY = (r: number): number => TOP - r * SH;

/** Klocki tabeli: tło kolumn i pomarańczowe odcinki kolejnych sesji w podpróbce. */
function tableActors(draw: Draw | null, blockSessions: number | null, litColor: 'orange' | 'accent' = 'orange'): ActorSpec[] {
  const bg: BlockItem[] = [];
  for (let c = 0; c < COLS; c++) bg.push({ key: `k${c}`, pos: [colX(c), TOP - TABLE_H / 2, -0.05], size: [STRIP, TABLE_H, 0.02], color: 'blueSoft', opacity: 0.45, tags: ['pelna'] });
  const lit: BlockItem[] = [];
  const runs = draw?.runs ?? [];
  for (let i = 0; i < runs.length; i += 2) {
    let s = runs[i];
    let left = runs[i + 1];
    while (left > 0) {
      const c = Math.floor(s / PER_COL);
      const r = s % PER_COL;
      const len = Math.min(left, PER_COL - r);
      lit.push({ key: `p${s}`, pos: [colX(c), sessionY(r + len / 2), 0], size: [STRIP, Math.max(len * SH, 0.03), 0.04], color: litColor, tags: ['proba'] });
      s += len;
      left -= len;
    }
  }
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'tabela', shape: 'box', items: bg },
    { kind: 'blocks', id: 'podprobka', shape: 'box', items: lit },
  ];
  const series: LineSeries[] = [];
  if (blockSessions !== null && blockCount(blockSessions) <= 600) {
    const blocks = blockCount(blockSessions);
    for (let b = 1; b < blocks; b++) {
      const s = Math.floor((b * N_SESSIONS) / blocks);
      if (s % PER_COL === 0) continue;
      const c = Math.floor(s / PER_COL);
      const y = sessionY(s % PER_COL);
      series.push({ key: `g${b}`, points: [[colX(c) - STRIP / 2, y, 0.06], [colX(c) + STRIP / 2, y, 0.06]], color: 'ink', width: 1, opacity: 0.55, tags: ['bloki'] });
    }
  }
  actors.push({ kind: 'lines', id: 'granice', series });
  actors.push({ kind: 'labels', id: 'tabela-podpisy', items: [
    { key: 't', pos: [TX0 + (COLS * COL_W) / 2 - 0.03, 9.1, 0], text: 'tabela zdarzeń', style: 'title' },
    { key: 'p', pos: [TX0 + (COLS * COL_W) / 2 - 0.03, -9.45, 0], text: `kolumna = ${fmtInt(PER_COL)} sesji`, style: 'muted' },
  ] });
  return actors;
}

/** Jeden wiersz panelu: nazwa, dwa słupki, odczyty; `hidden` — sama nazwa (wynik w późniejszym kroku). */
export interface PanelRow {
  id: string;
  title: string;
  full: number;
  sub: number | null;
  fullText: string;
  subText: string;
  ratioText: string;
  hidden?: boolean;
}

export function metricRow(m: MetricId, d: Draw | null, hidden = false): PanelRow {
  const full = fullValue(m);
  const sub = d ? subValue(m, d) : null;
  return {
    id: m, title: METRIC_TITLE[m], full, sub, hidden,
    fullText: fmtMetric(m, full), subText: fmtMetric(m, sub), ratioText: `stosunek ${fmtRatio(sub === null ? null : sub / full)}`,
  };
}

export interface PanelGeom { x0: number; x1: number; top: number; rowH: number; barMax: number }
const MAIN_PANEL: PanelGeom = { x0: -2.6, x1: 10.7, top: 7.9, rowH: 2.0, barMax: 9 };

/** Aktorzy panelu: słupki (niebieski — pełna, pomarańczowy — podpróbka) i podpisy. */
export function panelActors(rows: readonly PanelRow[], g: PanelGeom = MAIN_PANEL, title = 'co przeżyło: pełna tabela i podpróbka'): ActorSpec[] {
  const bars: BlockItem[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [g.x0, g.top + 1.25, 0], text: title, style: 'title', anchor: 'left' }];
  rows.forEach((row, i) => {
    const y = g.top - i * g.rowH;
    const tag = `m-${row.id}`;
    labels.push({ key: `n-${row.id}`, pos: [g.x0, y, 0], text: row.title, style: row.hidden ? 'muted' : 'normal', anchor: 'left', tags: [tag] });
    if (row.hidden) return;
    labels.push({ key: `r-${row.id}`, pos: [g.x1, y, 0], text: row.ratioText, style: 'value', anchor: 'right', tags: [tag] });
    const top = Math.max(row.full, row.sub ?? 0) || 1;
    ([['f', row.full, row.fullText, 'blue'], ['s', row.sub ?? 0, row.subText, 'orange']] as const).forEach(([k, v, text, color], j) => {
      const yy = y - 0.66 - j * 0.62;
      const len = Math.max(0.02, (v / top) * g.barMax);
      bars.push({ key: `${k}-${row.id}`, pos: [g.x0 + len / 2, yy, 0], size: [len, 0.36, 0.04], color, tags: [tag] });
      labels.push({ key: `${k}v-${row.id}`, pos: [g.x0 + len + 0.1, yy, 0], text, style: 'muted', anchor: 'left', tags: [tag] });
    });
  });
  return [
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'labels', id: 'panel', items: labels },
  ];
}

function badgeActor(method: MethodId, rate: number, key: KeyId, rows: number): ActorSpec {
  const b = badgesOf(method, key);
  const x = MAIN_PANEL.x0;
  return { kind: 'labels', id: 'cechy', items: [
    { key: 'm', pos: [x, -4.6, 0], text: methodSql(method, rate, key, rows), style: 'title', anchor: 'left', tags: ['metoda'] },
    { key: 'a', pos: [x, -5.45, 0], text: `powtarzalna? ${b.repeatable}`, anchor: 'left', tags: ['metoda'] },
    { key: 'b', pos: [x, -6.3, 0], text: `czyta całą tabelę? ${b.readsAll}`, anchor: 'left', tags: ['metoda'] },
    { key: 'c', pos: [x, -7.15, 0], text: `jednostka losowania: ${b.unit}`, anchor: 'left', tags: ['metoda'] },
  ] };
}

export interface MainSceneOpts {
  draw: Draw | null;
  rows: readonly PanelRow[];
  /** Granice bloków rysujemy dla TABLESAMPLE (sesji w bloku). */
  blockSessions: number | null;
  caption: string;
  emphasize?: string[];
}

/** Główna scena kroków i piaskownicy. */
export function mainScene(o: MainSceneOpts): SceneSpec {
  const d = o.draw;
  const actors: ActorSpec[] = [...tableActors(d, o.blockSessions), ...panelActors(o.rows)];
  if (d) actors.push(badgeActor(d.method, d.rate, d.key, Math.round(d.rate * N_SESSIONS * EVENTS_PER_SESSION)));
  return { camera: CAM, actors, caption: o.caption, ...(o.emphasize ? { emphasize: o.emphasize } : {}) };
}

// ───────────────────────────── sceny pułapek i zadań (kadr niższy) ─────────────────────────────

/** Kadr pułapek (667 × 450) i zadań (624 × 470): sam panel albo mała tabela + panel. */
export const CAM_LOW: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15.4, viewWidth: 22 };

/** Pułapka 1: sam panel na całą szerokość. */
export function panelOnlyScene(rows: readonly PanelRow[], title: string, caption: string, emphasize?: string[]): SceneSpec {
  const g: PanelGeom = { x0: -10.4, x1: 10.4, top: 5.4, rowH: 1.95, barMax: 15 };
  return { camera: CAM_LOW, actors: panelActors(rows, g, title), caption, ...(emphasize ? { emphasize } : {}) };
}

/** Mała tabela (lewa część kadru) — pułapka 2 i zadanie 3. */
function smallTable(draw: Draw | null, color: 'orange' | 'accent' = 'orange'): ActorSpec[] {
  const items: BlockItem[] = [];
  const cols = 20;
  const per = N_SESSIONS / cols;
  const x0 = -10.4;
  const w = 0.3;
  const top = 5.6;
  const h = 12.4;
  const sh = h / per;
  for (let c = 0; c < cols; c++) items.push({ key: `k${c}`, pos: [x0 + c * w + 0.12, top - h / 2, -0.05], size: [0.24, h, 0.02], color: 'blueSoft', opacity: 0.45, tags: ['pelna'] });
  const lit: BlockItem[] = [];
  const runs = draw?.runs ?? [];
  for (let i = 0; i < runs.length; i += 2) {
    let s = runs[i];
    let left = runs[i + 1];
    while (left > 0) {
      const c = Math.floor(s / per);
      const r = s % per;
      const len = Math.min(left, per - r);
      lit.push({ key: `p${s}`, pos: [x0 + c * w + 0.12, top - (r + len / 2) * sh, 0], size: [0.24, Math.max(len * sh, 0.03), 0.04], color, tags: ['proba'] });
      s += len;
      left -= len;
    }
  }
  return [
    { kind: 'blocks', id: 'tabela', shape: 'box', items },
    { kind: 'blocks', id: 'podprobka', shape: 'box', items: lit },
    { kind: 'labels', id: 'tabela-podpisy', items: [{ key: 't', pos: [x0 + (cols * w) / 2, 6.6, 0], text: 'tabela', style: 'title' }] },
  ];
}

/** Pułapka 2: tabela bieżącego uruchomienia + panel pięciu uruchomień. */
export function runsScene(draw: Draw, rows: readonly PanelRow[], title: string, caption: string, emphasize: string[]): SceneSpec {
  const g: PanelGeom = { x0: -3.6, x1: 10.6, top: 4.6, rowH: 2.0, barMax: 8.5 };
  return { camera: CAM_LOW, actors: [...smallTable(draw), ...panelActors(rows, g, title)], caption, emphasize };
}

/** Zadanie 3: tabela z wylosowanymi sesjami i podpis z prawdą pełnych danych (bez wyniku podpróbki). */
export function hashTaskScene(draw: Draw, lines: readonly string[], caption: string): SceneSpec {
  const labels: LabelItem[] = lines.map((text, i) => ({ key: `l${i}`, pos: [-3.6, 4.8 - i * 1.1, 0], text, style: i === 0 ? 'title' : 'normal', anchor: 'left' }));
  return { camera: CAM_LOW, actors: [...smallTable(draw), { kind: 'labels', id: 'opis', items: labels }], caption };
}

export const fmtMin = (v: number): string => `${fmtInt(Math.round(v))} min`;
export const fmtShare = (v: number): string => fmtPct(v, 3);
export const fmtSmall = (v: number, d = 2): string => fmtNum(v, d);
