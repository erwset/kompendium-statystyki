/**
 * SZABLON KARTY TESTU — rozmiar nakładki „karta testu” i kontrola, czy scena nie wchodzi pod nią (bez DOM).
 *
 *   estimateTableSize(t)            szacunek rozmiaru panelu-tabeli w px z reguł scene.css
 *                                   (.ov: font 0,86rem = 13,76 px, wysokość linii 1,5, padding 8/10 px, ramka 1 px;
 *                                   komórki: padding 4/9 px + ramka; tytuł 0,86em × 1,5 + 6 px odstępu)
 *   cardIntrusions(spec, area?)     lista elementów sceny (podpisy, kreski i podpisy osi, klocki, punkty linii, płaszczyzny),
 *                                   które leżą w prostokącie zarezerwowanym na nakładkę (cardRectPx) — pusta = dobrze
 * Szacunek szerokości znaku jest z zapasem (7,6 px przy 13,76 px), żeby polskie litery i cyfry się mieściły.
 */
import { pixelsPerUnit } from '../pixels';
import type { PixelArea } from '../pixels';
import type { Env, Lesson, SceneSpec, TableOverlay, Vec3 } from '../types';
import { CARD_AREA, CARD_RESERVED_PX, cardRectPx } from './layout';

const CELL_CHAR = 7.6;
const CELL_PAD_X = 18;
const ROW_H = 13.76 * 1.5 + 8 + 1;
const TITLE_CHAR = 6.7;
const TITLE_H = 13.76 * 0.86 * 1.5 + 6;
const PANEL_PAD = { x: 20 + 2, y: 16 + 2 };

/** Szacowany rozmiar panelu-tabeli (px). Każda komórka w jednej linii. */
export function estimateTableSize(t: TableOverlay): { w: number; h: number } {
  const colChars = [Math.max(0, ...t.rows.map((r) => r.header.length))];
  t.columns.forEach((c, i) => colChars.push(Math.max(c.length, ...t.rows.map((r) => r.cells[i]?.text.length ?? 0))));
  const tableW = colChars.reduce((a, n) => a + n * CELL_CHAR + CELL_PAD_X + 1, 0) + 1;
  const titleW = t.title ? t.title.length * TITLE_CHAR : 0;
  const w = Math.max(tableW, titleW) + PANEL_PAD.x;
  const h = (t.title ? TITLE_H : 0) + (t.rows.length + 1) * ROW_H + 1 + PANEL_PAD.y;
  return { w, h };
}

/** Rozmiar znaku podpisów sceny (jak tests/engine/sceneChecks.ts → scene.css). */
const LABEL: Record<string, { font: number; char: number }> = {
  normal: { font: 13, char: 7 },
  value: { font: 15, char: 8.8 },
  title: { font: 14, char: 8 },
  muted: { font: 12, char: 6.6 },
  tick: { font: 12, char: 6.6 },
  axisTitle: { font: 12.5, char: 7 },
};

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function labelRect(px: number, py: number, text: string, style: string, anchor: string): Rect {
  const s = LABEL[style] ?? LABEL.normal;
  const w = text.length * s.char + 10;
  const h = s.font * 1.25 + 2;
  let x0 = px - w / 2;
  let y0 = py - h / 2;
  if (anchor === 'left') x0 = px + 4;
  if (anchor === 'right') x0 = px - 4 - w;
  if (anchor === 'top') y0 = py + 3;
  if (anchor === 'bottom') y0 = py - 3 - h;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

const overlaps = (a: Rect, b: Rect): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5;

/** Elementy sceny (kamera ortograficzna patrząca wzdłuż z) leżące w prostokącie nakładki. */
export function cardIntrusions(spec: SceneSpec, area: PixelArea = CARD_AREA, where = 'scena'): string[] {
  const cam = spec.camera;
  if (cam.mode !== 'ortho') return [];
  const ppu = pixelsPerUnit(cam, area);
  const at = (p: Vec3): [number, number] => [area.W / 2 + (p[0] - cam.target[0]) * ppu, area.H / 2 - (p[1] - cam.target[1]) * ppu];
  const card = cardRectPx(area);
  const out: string[] = [];
  const hit = (r: Rect, what: string): void => {
    if (overlaps(r, card)) out.push(`${where}: ${what} pod nakładką karty`);
  };
  const point = (p: Vec3, what: string, pad = 1): void => {
    const [x, y] = at(p);
    hit({ x0: x - pad, y0: y - pad, x1: x + pad, y1: y + pad }, what);
  };
  const viewSize = area.H / ppu;
  for (const a of spec.actors) {
    if (a.kind === 'labels') {
      for (const l of a.items) {
        if ((l.opacity ?? 1) < 0.05) continue;
        const [x, y] = at(l.pos);
        hit(labelRect(x, y, l.text, l.style ?? 'normal', l.anchor ?? 'center'), `podpis ${a.id}/${l.key}`);
      }
    } else if (a.kind === 'blocks') {
      for (const b of a.items) {
        if ((b.opacity ?? 1) < 0.05) continue;
        const s = typeof b.size === 'number' ? [b.size, b.size] : b.size;
        const [x0, y0] = at([b.pos[0] - s[0] / 2, b.pos[1] + s[1] / 2, 0]);
        const [x1, y1] = at([b.pos[0] + s[0] / 2, b.pos[1] - s[1] / 2, 0]);
        hit({ x0, y0, x1, y1 }, `klocek ${a.id}/${b.key}`);
      }
    } else if (a.kind === 'lines') {
      for (const s of a.series) {
        if ((s.opacity ?? 1) < 0.05) continue;
        for (let i = 0; i < s.points.length; i++) {
          point(s.points[i], `linia ${a.id}/${s.key}`);
          if (i > 0) point(s.points[i].map((v, k) => (v + s.points[i - 1][k]) / 2) as Vec3, `linia ${a.id}/${s.key}`);
        }
      }
    } else if (a.kind === 'axis') {
      if ((a.opacity ?? 1) < 0.05) continue;
      const d = a.tickDir ?? [0, -1, 0];
      const lerp = (t: number): Vec3 => [0, 1, 2].map((k) => a.from[k] + (a.to[k] - a.from[k]) * t) as Vec3;
      for (let i = 0; i <= 10; i++) point(lerp(i / 10), `oś ${a.id}`);
      for (const tk of a.ticks) {
        if (!tk.label) continue;
        const p = lerp(tk.t);
        const [x, y] = at([p[0] + d[0] * viewSize * 0.012 * 1.6, p[1] + d[1] * viewSize * 0.012 * 1.6, 0]);
        hit(labelRect(x, y, tk.label, 'tick', 'top'), `podpis kreski osi ${a.id}`);
      }
      if (a.title) {
        const m = lerp(0.5);
        const [x, y] = at([m[0] + d[0] * viewSize * 0.07, m[1] + d[1] * viewSize * 0.07, 0]);
        hit(labelRect(x, y, a.title, 'axisTitle', 'top'), `tytuł osi ${a.id}`);
      }
    } else if (a.kind === 'plane') {
      if ((a.opacity ?? 1) < 0.05) continue;
      const [w, h] = a.normal === 'z' ? a.size : a.normal === 'y' ? [a.size[0], 0] : [0, a.size[1]];
      const [x0, y0] = at([a.center[0] - w / 2, a.center[1] + h / 2, 0]);
      const [x1, y1] = at([a.center[0] + w / 2, a.center[1] - h / 2, 0]);
      hit({ x0, y0, x1, y1 }, `płaszczyzna ${a.id}`);
    }
  }
  return [...new Set(out)];
}

/** Problemy z nakładką-tabelą sceny: większa niż rezerwa. */
export function cardOverlayTooBig(spec: SceneSpec, reserved: { w: number; h: number }, where = 'scena'): string[] {
  const out: string[] = [];
  for (const o of spec.overlays ?? []) {
    if (o.kind !== 'table' || (o.placement ?? 'corner') !== 'corner') continue;
    const s = estimateTableSize(o);
    if (s.w > reserved.w || s.h > reserved.h) out.push(`${where}: nakładka ${o.id} ma ok. ${Math.round(s.w)} × ${Math.round(s.h)} px, rezerwa ${reserved.w} × ${reserved.h} px`);
  }
  return out;
}

/**
 * Kontrola całej karty: każdy krok (i klatki animacji t = 0,25 / 0,5 / 0,75) — nakładka w rezerwie,
 * nic nie wchodzi pod nią. Do testów kart: `expect(cardLayoutProblems(lesson, env)).toEqual([])`.
 */
export function cardLayoutProblems<S>(lesson: Lesson<S>, env: Env, reserved: { w: number; h: number } = CARD_RESERVED_PX): string[] {
  const out: string[] = [];
  let state = lesson.setup(env);
  const check = (spec: SceneSpec, where: string): void => {
    out.push(...cardOverlayTooBig(spec, reserved, where), ...cardIntrusions(spec, CARD_AREA, where));
  };
  check(lesson.view(state, env), 'pytanie');
  for (const step of lesson.steps) {
    const next = step.apply(state, env);
    if (step.animate) for (const t of [0.25, 0.5, 0.75]) check(step.animate.frame(state, next, t, env), `krok ${step.id}, t = ${t}`);
    check(lesson.view(next, env), `krok ${step.id}`);
    state = next;
  }
  return out;
}
