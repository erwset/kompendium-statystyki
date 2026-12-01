/**
 * Wspólne pomocniki testów lekcji (wcześniej każda lekcja pisała własne kopie):
 *
 *   labelProblems(spec, W, H, gdzie)        — podpisy wychodzące poza kadr albo nachodzące na siebie
 *   expectArithmetic(tekst, gdzie)          — „a × b = c”, „a + b − c = d”… w tekstach: wynik z POKAZANYCH liczb
 *   animationContinuityProblems(lekcja, z)  — aktorzy, którzy na początku/końcu animacji kroku znikają skokiem
 *
 * Szerokości podpisów są SZACOWANE z liczby znaków (średnia szerokość znaku dla stylu z scene.css,
 * Segoe UI) — w Node nie ma metryk fontów. Zapas: ±10% na typowym tekście; wynik traktuj jako sito,
 * a podejrzane miejsca sprawdzaj w przeglądarce.
 */
import { expect } from 'vitest';
import { parseNumber } from '../../src/engine/format';
import type { AxisSpec, CameraSpec, LabelItem, Lesson, SceneSpec, Vec3 } from '../../src/engine/types';
import { SCENE_AREA } from '../../src/engine/pixels';
import { runSteps } from './lessonHarness';

/** Obszar sceny przy oknie 1440×900 (docs/PISANIE-LEKCJI.md, pkt 15) — ta sama stała, z której liczą lekcje. */
export const AREA = SCENE_AREA;

/** Rozmiar fontu (px) i średnia szerokość znaku (px) dla stylów podpisów (src/styles/scene.css). */
export const LABEL_STYLE: Record<string, { font: number; char: number }> = {
  normal: { font: 13, char: 7 },
  value: { font: 15, char: 8.8 },
  title: { font: 14, char: 8 },
  muted: { font: 12, char: 6.6 },
  tick: { font: 12, char: 6.6 },
  axisTitle: { font: 12.5, char: 7 },
};

export interface Box {
  key: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Rzut punktu sceny na piksele obszaru W × H — ta sama logika dopasowania kamery co w src/engine/stage.ts. */
export function projector(cam: CameraSpec, W: number, H: number): { at: (p: Vec3) => [number, number]; viewSize: number } {
  const aspect = W / H;
  let pos: Vec3 = [...cam.position];
  const target: Vec3 = [...cam.target];
  const fov = ((cam.fov ?? 40) * Math.PI) / 180;
  let vh = cam.viewHeight ?? 12;
  if (cam.mode === 'ortho') {
    if (cam.viewWidth) vh = Math.max(vh, cam.viewWidth / aspect);
  } else if (cam.viewWidth) {
    const visible = 2 * Math.hypot(...sub(pos, target)) * Math.tan(fov / 2) * aspect;
    if (visible < cam.viewWidth) {
      const k = cam.viewWidth / visible;
      pos = [target[0] + (pos[0] - target[0]) * k, target[1] + (pos[1] - target[1]) * k, target[2] + (pos[2] - target[2]) * k];
    }
  }
  // patrzenie dokładnie z góry: silnik przesuwa kamerę odrobinę w stronę +z
  if (Math.hypot(pos[0] - target[0], pos[2] - target[2]) < Math.abs(pos[1] - target[1]) * 1e-4) pos[2] += Math.max(Math.abs(pos[1] - target[1]), 1) * 2e-4;
  const f = unit(sub(target, pos));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const dist = Math.hypot(...sub(pos, target));
  const viewSize = cam.mode === 'ortho' ? vh : 2 * dist * Math.tan(fov / 2);
  return {
    viewSize,
    at: (p) => {
      const d = sub(p, pos);
      if (cam.mode === 'ortho') {
        const ppu = H / vh;
        return [W / 2 + dot(d, r) * ppu, H / 2 - dot(d, u) * ppu];
      }
      const z = dot(d, f);
      const t = Math.tan(fov / 2);
      return [W / 2 + (dot(d, r) / (z * t * aspect)) * (W / 2), H / 2 - (dot(d, u) / (z * t)) * (H / 2)];
    },
  };
}

function anchorForDir(dir: Vec3): string {
  const [ax, ay, az] = dir.map(Math.abs);
  if (ax > ay && ax > az) return dir[0] < 0 ? 'right' : 'left';
  if (ay >= az) return dir[1] <= 0 ? 'top' : 'bottom';
  return 'top';
}

/** Prostokąt podpisu (px) wokół punktu zaczepienia, z wcięciami jak w scene.css. */
export function labelBox(key: string, [px, py]: [number, number], text: string, style: string, anchor: string): Box {
  const s = LABEL_STYLE[style] ?? LABEL_STYLE.normal;
  const w = text.length * s.char + 10;
  const h = s.font * 1.25 + 2;
  let x0 = px - w / 2;
  let y0 = py - h / 2;
  if (anchor === 'left') x0 = px + 4;
  if (anchor === 'right') x0 = px - 4 - w;
  if (anchor === 'top') y0 = py + 3;
  if (anchor === 'bottom') y0 = py - 3 - h;
  return { key, x0, y0, x1: x0 + w, y1: y0 + h };
}

/** Prostokąty wszystkich podpisów obrazu: etykiety, podpisy kresek i tytuły osi (niewidoczne — pominięte). */
export function labelBoxes(spec: SceneSpec, W: number, H: number): Box[] {
  const pr = projector(spec.camera, W, H);
  const out: Box[] = [];
  for (const a of spec.actors) {
    if (a.kind === 'labels') {
      for (const l of a.items as LabelItem[]) {
        if ((l.opacity ?? 1) < 0.05) continue;
        out.push(labelBox(`${a.id}/${l.key}`, pr.at(l.pos), l.text, l.style ?? 'normal', l.anchor ?? 'center'));
      }
    }
    if (a.kind === 'axis') {
      const ax = a as AxisSpec;
      if ((ax.opacity ?? 1) < 0.05) continue;
      const d = (ax.tickDir ?? [0, -1, 0]) as Vec3;
      const tl = pr.viewSize * 0.012;
      ax.ticks.forEach((t, i) => {
        if (!t.label) return;
        const p = [0, 1, 2].map((k) => ax.from[k] + (ax.to[k] - ax.from[k]) * t.t + d[k] * tl * 1.6) as Vec3;
        out.push(labelBox(`${ax.id}/kreska-${i}`, pr.at(p), t.label, 'tick', anchorForDir(d)));
      });
      if (ax.title) {
        const anchor = anchorForDir(d);
        if (anchor === 'left' || anchor === 'right') {
          const dir = unit(sub(ax.to, ax.from));
          const off = pr.viewSize * 0.03;
          out.push(labelBox(`${ax.id}/tytul`, pr.at([0, 1, 2].map((k) => ax.to[k] + dir[k] * off) as Vec3), ax.title, 'axisTitle', dir[1] >= 0 ? 'bottom' : 'top'));
        } else {
          const off = pr.viewSize * 0.07;
          out.push(labelBox(`${ax.id}/tytul`, pr.at([0, 1, 2].map((k) => (ax.from[k] + ax.to[k]) / 2 + d[k] * off) as Vec3), ax.title, 'axisTitle', anchor));
        }
      }
    }
  }
  return out;
}

/**
 * Szacowana wysokość (px) panelu w pasie u dołu sceny (placement 'bottom', najwyżej 45% wysokości):
 * tabela — wiersz nagłówka + wiersze po ok. 27 px, tytuł 22 px, wcięcia; drzewo — przyjmujemy cały limit.
 */
export function bottomPanelHeight(spec: SceneSpec, H: number): number {
  let h = 0;
  for (const o of spec.overlays ?? []) {
    if (o.placement !== 'bottom') continue;
    const est = o.kind === 'table' ? Math.min(0.45 * H, 16 + (o.title ? 22 : 0) + (o.rows.length + 1) * 27) + 10 : 0.45 * H;
    h = Math.max(h, est);
  }
  return h;
}

/**
 * Problemy z podpisami jednego obrazu: wyjście poza kadr, nachodzenie na siebie i podpisy schowane
 * pod panelem w pasie u dołu (lista zdań, pusta = dobrze).
 */
export function labelProblems(spec: SceneSpec, W: number, H: number, where: string): string[] {
  if (spec.overlays?.some((o) => o.placement === 'full')) return []; // podpisy schowane pod panelem
  const boxes = labelBoxes(spec, W, H);
  const out: string[] = [];
  const panelTop = H - bottomPanelHeight(spec, H);
  for (const b of boxes) {
    if (!(b.x0 >= 0 && b.x1 <= W && b.y0 >= 0 && b.y1 <= H)) {
      out.push(`${where}: podpis ${b.key} wychodzi poza kadr (${Math.round(b.x0)}…${Math.round(b.x1)} × ${Math.round(b.y0)}…${Math.round(b.y1)})`);
    } else if (panelTop < H && b.y1 > panelTop) {
      out.push(`${where}: podpis ${b.key} pod panelem u dołu (sięga do ${Math.round(b.y1)} px, panel od ${Math.round(panelTop)} px)`);
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) {
        out.push(`${where}: podpisy ${a.key} i ${b.key} nachodzą na siebie`);
      }
    }
  }
  return out;
}

// ───────────────────────────── działania w tekstach ─────────────────────────────

/** Liczba po polsku: minus U+2212 (albo łącznik), spacja U+202F w tysiącach, przecinek dziesiętny. */
const NUM = '[−-]?\\d+(?:\\u202f\\d{3})*(?:,\\d+)?';
const ARITH = new RegExp(`(?<![\\d,/])(${NUM}(?: [×+−/] ${NUM})+) = (${NUM})(\\s?%)?(?!\\d|,\\d)`, 'g');

const roundTo = (x: number, d: number): number => (Math.sign(x) * Math.round(Math.abs(x) * 10 ** d * (1 + Number.EPSILON))) / 10 ** d;
const shownValue = (text: string): number => parseNumber(text)!;
const decimalsOf = (text: string): number => (/,(\d+)/.exec(text)?.[1] ?? '').length;

/**
 * Każde działanie zapisane w tekście („2,80 × 0,87 = 2,44”, „12 + 1 = 13”, „a − b + c = d”, „a / b = c”):
 * wynik policzony z POKAZANYCH liczb (× i / przed + i −), zaokrąglony do tylu miejsc, ile ma zapisany wynik,
 * musi się z nim zgadzać. Wynik w procentach („2 808 / 4 320 = 65%”, „60 / 200 × 100 = 30%”, „0,30 × 0,50 = 15%”)
 * zgadza się, gdy pasuje wartość działania albo wartość razy 100; iloraz bez czynnika „× 100” musi pasować po pomnożeniu.
 * Zwraca liczbę sprawdzonych działań (żeby test mógł wymagać, że coś znalazł).
 * Tekst podawaj bez znakowania (richToPlain).
 */
export function expectArithmetic(text: string, where: string): number {
  let found = 0;
  for (const m of text.matchAll(ARITH)) {
    const toks = m[1].split(' ');
    const vals: number[] = [shownValue(toks[0])];
    const ops: string[] = [];
    for (let i = 1; i < toks.length; i += 2) {
      const op = toks[i];
      const v = shownValue(toks[i + 1]);
      if (op === '×') vals[vals.length - 1] *= v;
      else if (op === '/') vals[vals.length - 1] /= v;
      else {
        ops.push(op);
        vals.push(v);
      }
    }
    let v = vals[0];
    ops.forEach((op, i) => (v = op === '+' ? v + vals[i + 1] : v - vals[i + 1]));
    // wynik w procentach: działanie daje ułamek pokazany w procentach („2 808 / 4 320 = 65%”, „0,30 × 0,50 = 15%”)
    // albo już procenty („12 + 3 = 15%”, „100 × 13 / 20 = 65%”). Wyjątek: iloraz bez czynnika „× 100”
    // nie może być procentami wprost — „60 / 200 = 0,3%” to typowy błąd (ułamek z doklejonym %).
    const c = m[2];
    const d = decimalsOf(c);
    const hasHundred = toks.some((t, i) => t === '100' && (toks[i - 1] === '×' || toks[i + 1] === '×'));
    const asIs = !toks.includes('/') || hasHundred;
    const candidates = m[3] ? (asIs ? [v, v * 100] : [v * 100]) : [v];
    expect(candidates.some((x) => Math.abs(roundTo(x, d) - shownValue(c)) < 1e-9), `${where}: „${m[0]}”`).toBe(true);
    found++;
  }
  return found;
}

// ───────────────────────────── ciągłość animacji ─────────────────────────────

const actorIds = (spec: SceneSpec): Set<string> => new Set(spec.actors.map((a) => `${a.kind}:${a.id}`));

/**
 * Animacja kroku rysuje każdą klatkę bez przejścia (czas 0), więc aktor obecny w obrazie sprzed kroku,
 * a nieobecny w pierwszej klatce, znika skokiem (miga); tak samo aktor z obrazu po kroku, którego nie ma
 * w ostatniej klatce. Zwraca listę takich aktorów (pusta = dobrze). `eps` — jak blisko końców sprawdzać.
 */
export function animationContinuityProblems<S>(lesson: Lesson<S>, seed: number, eps = 0.002): string[] {
  const { states, env, views } = runSteps(lesson, seed);
  const out: string[] = [];
  lesson.steps.forEach((step, k) => {
    if (!step.animate) return;
    const first = actorIds(step.animate.frame(states[k], states[k + 1], eps, env));
    const last = actorIds(step.animate.frame(states[k], states[k + 1], 1 - eps, env));
    for (const id of actorIds(views[k])) if (!first.has(id)) out.push(`krok ${step.id}: aktor ${id} z obrazu sprzed kroku znika na początku animacji`);
    for (const id of actorIds(views[k + 1])) if (!last.has(id)) out.push(`krok ${step.id}: aktor ${id} z obrazu po kroku pojawia się skokiem na końcu animacji`);
  });
  return out;
}
