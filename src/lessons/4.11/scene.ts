/**
 * Lekcja 4.11 — sceny: taśma etapów PCG32 (rzędy lampek), histogram 9 × pierwsza − 6 × druga + trzecia,
 * wachlarz strumieni z wykresem punktów, licznik SplitMix, rzut sześcianu (pułapka 1).
 * Lampki: najstarsza lampka po lewej; rząd 64 lampek = dwa rzędy po 32 (górna i dolna połowa).
 */
import { THIN_NBSP, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, SceneSpec } from '../../engine/types';
import { bigToBits, formatHex, toBits } from '../../stats/generators';
import {
  BINS, BIN, CORR_A, CORR_B, CORR_POS, DROP, FAN, H_MAX, H_MIN, NEXT_STATE, RANDOM_SHARE, ROT_BITS, SM, SM_SEEDS, START, STRIP, TRACE, XSH,
  SEED, STREAM, lowBits, type PlaneStats, type StreamPairs,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { ...CAM, viewHeight: 14.8 };
export const CAM_TASK: CameraSpec = { ...CAM, viewHeight: 16.6 };

/** Zapis szesnastkowy w grupach po 4 znaki (jak 4.10): 0x1857 06B8 2C2E 03F8. */
export const hex = (x: number | bigint, w: number): string => `0x${formatHex(x, w).toUpperCase().replace(/\B(?=(.{4})+$)/g, THIN_NBSP)}`;
export const pct2 = (x: number): string => fmtPct(x, 2);
/** Liczba BigInt po polsku (spacje tysięcy jak w fmtInt). */
export const fmtBig = (x: bigint): string => x.toString().replace(/\B(?=(\d{3})+(?!\d))/g, THIN_NBSP);

const X0 = -10.4, HEX_X = 3.6, TITLE_X = -10.5;
/** Środek lampki c w rzędzie n lampek (32 albo 64), przerwa co 8. */
export function colX(c: number, n = 32): number {
  const dx = n === 32 ? 0.42 : 0.2, gap = n === 32 ? 0.14 : 0.066;
  return X0 + c * dx + Math.floor(c / 8) * gap;
}
const LAMP = 0.32, LAMP64 = 0.16;

export type Paint = (i: number, bit: number) => { color: Color; opacity?: number };
export const plain: Paint = (_i, b) => ({ color: b ? 'blue' : 'muted', opacity: b ? 1 : 0.35 });

/** Rząd lampek: bits najstarszy pierwszy; `offset` — od której kolumny siatki 32 zacząć (wyrównanie do prawej). */
export function lamps(prefix: string, bits: number[], y: number, paint: Paint = plain, n = 32, offset = 0, fade = 1): BlockItem[] {
  return bits.map((b, i) => {
    const p = paint(i, b);
    return { key: `${prefix}${i}`, pos: [colX(i + offset, n), y, 0], size: n === 32 ? LAMP : LAMP64, color: p.color, opacity: (p.opacity ?? 1) * fade };
  });
}
/** Słowo 64-lampkowe jako dwa rzędy po 32; paint dostaje numer lampki od lewej 0…63. */
function word64(prefix: string, x: bigint, yHi: number, yLo: number, paint: Paint = plain, fade = 1): BlockItem[] {
  const bits = bigToBits(x, 64);
  return [
    ...lamps(`${prefix}h`, bits.slice(0, 32), yHi, (i, b) => paint(i, b), 32, 0, fade),
    ...lamps(`${prefix}l`, bits.slice(32), yLo, (i, b) => paint(i + 32, b), 32, 0, fade),
  ];
}
export const title = (key: string, y: number, text: string, color?: Color, opacity = 1): LabelItem => ({ key, pos: [TITLE_X, y, 0], text, style: 'title', anchor: 'left', color, opacity, keepLit: true });
export const value = (key: string, y: number, text: string, color?: Color, opacity = 1): LabelItem => ({ key, pos: [HEX_X, y, 0], text, style: 'value', anchor: 'left', color, opacity });

// ───────────── taśma etapów (kroki 1–5 i 9) ─────────────
const Y = { a: [8.6, 7.95, 7.45], b: [6.5, 5.85, 5.35], c: [4.4, 3.75, 3.25], d: [2.3, 1.65], e: [0.6, -0.05], f: [-1.6, -2.25, -2.75], g: [-3.7, -4.35, -4.85] };
const mid = (a: number, b: number): number => (a + b) / 2;

/** Taśma po fazie `phase` (0 = sam stan, 5 = wszystkie etapy); `reveal` — przejście najnowszego rzędu (animacja). */
export function tapeScene(phase: number, reveal = 1, flight = 0): SceneSpec {
  const low = lowBits();
  const actors: ActorSpec[] = [];
  const labels: LabelItem[] = [];
  const isLow = (i: number): boolean => i === 63;
  const top5 = (i: number): boolean => i < ROT_BITS;
  const statePaint: Paint = (i, b) => (phase >= 5 && top5(i) ? { color: 'accent' } : phase >= 2 && isLow(i) ? { color: 'orange', opacity: b ? 1 : 0.55 } : plain(i, b));
  actors.push({ kind: 'blocks', id: 'stan', shape: 'sphere', items: word64('s', START, Y.a[1], Y.a[2], statePaint) });
  labels.push(title('t-stan', Y.a[0], 'stan przed wynikiem (64 lampki)', phase === 0 ? 'accent' : undefined), value('v-stan', mid(Y.a[1], Y.a[2]), hex(START, 64)));
  const f = (k: number): number => (phase === k ? reveal : 1);
  if (phase >= 1) {
    actors.push({ kind: 'blocks', id: 'nowy', shape: 'sphere', items: word64('n', NEXT_STATE, Y.b[1], Y.b[2], (i, b) => (phase >= 2 && isLow(i) ? { color: 'orange', opacity: b ? 1 : 0.55 } : plain(i, b)), f(1)) });
    actors.push({ kind: 'lines', id: 'petla', series: [{ key: 'p', points: [[-10.65, mid(Y.b[1], Y.b[2]), 0], [-10.9, mid(Y.b[1], Y.b[2]), 0], [-10.9, mid(Y.a[1], Y.a[2]), 0], [-10.65, mid(Y.a[1], Y.a[2]), 0]], color: 'blue', width: 2, dashed: true, opacity: f(1) }] });
    labels.push(title('t-nowy', Y.b[0], 'silnik: nowy stan = stan × mnożnik + przyrost', phase === 1 ? 'accent' : undefined, f(1)), value('v-nowy', mid(Y.b[1], Y.b[2]), hex(NEXT_STATE, 64), undefined, f(1)));
  }
  if (phase >= 2) {
    const sb = low.state.slice(0, STRIP);
    actors.push({ kind: 'blocks', id: 'pasek-stan', shape: 'sphere', items: [...lamps('ps', sb.slice(0, 32), Y.f[1], (_i, b) => ({ color: b ? 'orange' : 'muted', opacity: b ? f(2) : 0.35 * f(2) })), ...lamps('pt', sb.slice(32), Y.f[2], (_i, b) => ({ color: b ? 'orange' : 'muted', opacity: b ? f(2) : 0.35 * f(2) }))] });
    labels.push(title('t-pasek-stan', Y.f[0], `najniższa lampka stanu w ${fmtInt(STRIP)} kolejnych krokach`, phase === 2 ? 'accent' : undefined, f(2)), { key: 'v-okres', pos: [HEX_X, mid(Y.f[1], Y.f[2]), 0], text: 'okres 2: 0, 1, 0, 1…', style: 'value', color: 'orange', anchor: 'left', opacity: f(2) });
  }
  if (phase >= 3) {
    const xPaint: Paint = (i, b) => {
      const bit = 63 - i;
      if (phase >= 4 && bit < DROP) return { color: b ? 'orange' : 'orangeSoft', opacity: b ? 0.9 : 0.4 };
      if (phase >= 4 && bit >= DROP + 32) return { color: 'muted', opacity: b ? 0.6 : 0.2 };
      return plain(i, b);
    };
    actors.push({ kind: 'blocks', id: 'x', shape: 'sphere', items: word64('x', TRACE.xored, Y.c[1], Y.c[2], xPaint, f(3)) });
    labels.push(title('t-x', Y.c[0], `x = (stan >> ${XSH}) XOR stan`, phase === 3 ? 'accent' : undefined, f(3)), value('v-x', mid(Y.c[1], Y.c[2]), hex(TRACE.xored, 64), undefined, f(3)));
  }
  if (phase >= 4) {
    actors.push({ kind: 'blocks', id: 'wziete', shape: 'sphere', items: lamps('w', toBits(TRACE.taken, 32), Y.d[1], plain, 32, 0, f(4)) });
    labels.push(title('t-wziete', Y.d[0], `weź 32 lampki x od lampki ${DROP} w górę; ${DROP} najniższych odpada`, phase === 4 ? 'accent' : undefined, f(4)), value('v-wziete', Y.d[1], hex(TRACE.taken, 32), undefined, f(4)));
    if (flight > 0 && flight < 1) {
      const bits = bigToBits(TRACE.xored, 64).slice(32 + (32 - DROP));
      actors.push({ kind: 'blocks', id: 'odlot', shape: 'sphere', items: bits.map((b, i) => ({ key: `o${i}`, pos: [colX(32 - DROP + i) + flight * 1.5, Y.c[2] - flight * 2.2, 0.2], size: LAMP, color: b ? 'orange' : 'orangeSoft', opacity: 1 - flight })) });
    }
  }
  if (phase >= 5) {
    actors.push({ kind: 'blocks', id: 'wynik', shape: 'sphere', items: lamps('r', toBits(TRACE.output, 32), Y.e[1], plain, 32, 0, f(5)) });
    labels.push(title('t-wynik', Y.e[0], `wynik = obróć w prawo o ${fmtInt(TRACE.rotation)} (5 najwyższych lampek stanu)`, phase === 5 ? 'accent' : undefined, f(5)), value('v-wynik', Y.e[1], hex(TRACE.output, 32), undefined, f(5)));
    const ob = low.out.slice(0, STRIP);
    actors.push({ kind: 'blocks', id: 'pasek-wynik', shape: 'sphere', items: [...lamps('qs', ob.slice(0, 32), Y.g[1], plain, 32, 0, f(5)), ...lamps('qt', ob.slice(32), Y.g[2], plain, 32, 0, f(5))] });
    labels.push(title('t-pasek-wynik', Y.g[0], `najniższa lampka wyniku w ${fmtInt(STRIP)} kolejnych krokach`, undefined, f(5)), { key: 'v-serie', pos: [HEX_X, mid(Y.g[1], Y.g[2]), 0], text: `serie: ${fmtInt(low.outRuns)} na ${fmtInt(low.out.length)}`, style: 'value', color: 'blue', anchor: 'left', opacity: f(5) });
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  const captions = [
    `Stan PCG32 dla ziarna ${fmtInt(SEED)} i strumienia ${fmtInt(STREAM)}, tuż przed pierwszym wynikiem.`,
    'Silnik to zwykły krok LCG; przerywana linia: nowy stan staje się stanem.',
    'Najniższa lampka stanu przełącza się w każdym kroku.',
    'XOR z przesunięciem: wysokie lampki zjeżdżają w dół i mieszają się ze środkowymi.',
    `Pomarańczowe lampki odpadają; wynik powstaje z lampek od ${fmtInt(DROP)}. w górę.`,
    'Pięć najwyższych lampek stanu (wyróżnione) mówi, o ile obrócić wynik.',
  ];
  return { camera: CAM, actors, caption: captions[Math.min(phase, 5)] };
}

// ───────────── histogram 9 × pierwsza − 6 × druga + trzecia ─────────────
export interface Box { x0: number; x1: number; y0: number; y1: number }
export const HIST_STEP: Box = { x0: -8.4, x1: 9.6, y0: -7.6, y1: 5.6 };
export const HIST_SANDBOX: Box = { x0: -8.4, x1: 9.6, y0: -7.9, y1: 1.2 };
export const HIST_TRAP: Box = { x0: -8.4, x1: 9.6, y0: -4.8, y1: 3.4 };
export const HIST_TASK: Box = { x0: -8.4, x1: 9.6, y0: -5.6, y1: 4.0 };

export function histActors(st: PlaneStats, b: Box): ActorSpec[] {
  const xOf = (v: number): number => b.x0 + ((v - H_MIN) / (H_MAX - H_MIN)) * (b.x1 - b.x0);
  const h = b.y1 - b.y0, color: Color = st.share > 10 * RANDOM_SHARE ? 'orange' : 'blue';
  const items: BlockItem[] = [];
  for (let i = 0; i < BINS; i++) {
    if (st.hist[i] === 0) continue;
    const hh = (st.hist[i] / st.maxBin) * h;
    items.push({ key: `k${i}`, pos: [xOf(H_MIN + (i + 0.5) * BIN), b.y0 + hh / 2, 0], size: [0.1, hh, 0.1], color, info: `${fmtInt(st.hist[i])} trójek` });
  }
  const xTicks = [];
  for (let v = H_MIN; v <= H_MAX; v += 2) xTicks.push({ t: (v - H_MIN) / (H_MAX - H_MIN), label: fmtInt(v) });
  return [
    { kind: 'axis', id: 'os-x', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks: xTicks, tickDir: [0, -1, 0], title: '9 × pierwsza − 6 × druga + trzecia' },
    { kind: 'axis', id: 'os-y', from: [b.x0 - 0.3, b.y0, 0], to: [b.x0 - 0.3, b.y1, 0], ticks: axisTicks([0, st.maxBin], 4, fmtInt), tickDir: [-1, 0, 0], title: 'trójki w koszyku' },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
  ];
}
export const mixState = (xor: boolean, rot: boolean): string => `XOR: ${xor ? 'wł.' : 'wył.'} · obrót: ${rot ? 'wł.' : 'wył.'}`;
export function histScene(st: PlaneStats, cam: CameraSpec, b: Box, head: string[], caption: string): SceneSpec {
  const labels: LabelItem[] = head.map((t, i) => ({ key: `h${i}`, pos: [TITLE_X, b.y1 + 1.75 + (head.length - 1 - i) * 0.85, 0], text: t, style: i === 0 ? 'title' : 'value', color: i === 0 ? undefined : st.share > 10 * RANDOM_SHARE ? 'orange' : 'blue', anchor: 'left', keepLit: true }));
  return { camera: cam, actors: [...histActors(st, b), { kind: 'labels', id: 'naglowek', items: labels }], caption };
}
export const shareLine = (st: PlaneStats): string => `przy płaszczyznach: ${pct2(st.share)} trójek (bez płaszczyzn ok. ${fmtPct(RANDOM_SHARE)})`;

// ───────────── wykres punktów (strumienie) ─────────────
export function scatterActors(p: StreamPairs, b: Box, color: Color): ActorSpec[] {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, ticks = [0, 0.5, 1].map((t) => ({ t, label: fmtFixed(t, 1) }));
  return [
    { kind: 'axis', id: 'sx', from: [b.x0, b.y0, 0], to: [b.x1, b.y0, 0], ticks, tickDir: [0, -1, 0], title: `liczba nr ${fmtInt(CORR_POS)}, strumień ${fmtInt(CORR_A)}` },
    { kind: 'axis', id: 'sy', from: [b.x0, b.y0, 0], to: [b.x0, b.y1, 0], ticks, tickDir: [-1, 0, 0], title: `strumień ${fmtInt(CORR_B)}` },
    { kind: 'blocks', id: 'punkty', shape: 'sphere', items: p.xs.map((x, i) => ({ key: i, pos: [b.x0 + x * w, b.y0 + p.ys[i] * h, 0], size: 0.09, color })) },
  ];
}

// ───────────── wachlarz strumieni (krok 7) ─────────────
export function fanScene(outs: readonly number[], pairs: StreamPairs): SceneSpec {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [];
  for (let k = 0; k < FAN; k++) {
    const y = 9.3 - k * 1.75, out = outs[k];
    labels.push(title(`t${k}`, y, `strumień ${fmtInt(k)} (przyrost ${fmtInt(2 * k + 1)}): pierwszy wynik`, k === CORR_A || k === CORR_B ? 'accent' : undefined), value(`v${k}`, y - 0.65, hex(out, 32)));
    blocks.push(...lamps(`f${k}-`, toBits(out, 32), y - 0.65));
  }
  labels.push({ key: 'r', pos: [5.2, -3.2, 0], text: `korelacja: ${fmtFixed(pairs.r, 2)}`, style: 'value', color: 'orange', anchor: 'left' });
  return {
    camera: CAM,
    actors: [{ kind: 'blocks', id: 'wachlarz', shape: 'sphere', items: blocks }, ...scatterActors(pairs, { x0: -4, x1: 3.6, y0: -7.6, y1: -0.6 }, 'orange'), { kind: 'labels', id: 'podpisy', items: labels }],
    caption: `Każdy punkt to jedno ziarno: liczba nr ${fmtInt(CORR_POS)} ze strumienia ${fmtInt(CORR_A)} i ze strumienia ${fmtInt(CORR_B)}.`,
  };
}

// ───────────── SplitMix (krok 8) ─────────────
export function splitmixScene(): SceneSpec {
  const blocks: BlockItem[] = [], labels: LabelItem[] = [];
  SM.forEach((s, k) => {
    const y = 9.4 - k * 2.45;
    const prev = k > 0 ? bigToBits(SM[k - 1].output, 64) : null;
    labels.push(title(`t${k}`, y, `ziarno ${fmtInt(SM_SEEDS[k])}: licznik, pod nim wynik`));
    blocks.push(...lamps(`c${k}-`, bigToBits(s.state, 64), y - 0.65, plain, 64));
    blocks.push(...lamps(`o${k}-`, bigToBits(s.output, 64), y - 1.4, (i, b) => (prev && prev[i] !== b ? { color: b ? 'orange' : 'orangeSoft', opacity: b ? 1 : 0.6 } : plain(i, b)), 64));
    labels.push(value(`c${k}`, y - 0.65, hex(s.state, 64)), value(`o${k}`, y - 1.4, hex(s.output, 64), k > 0 ? 'orange' : undefined));
  });
  return { camera: CAM, actors: [{ kind: 'blocks', id: 'splitmix', shape: 'sphere', items: blocks }, { kind: 'labels', id: 'podpisy', items: labels }], caption: 'Pomarańczowe lampki wyniku różnią się od wyniku dla poprzedniego ziarna.' };
}

// ───────────── pasek najniższych lampek wyniku (zadanie 3) ─────────────
export function stripScene(stream: number = STREAM): SceneSpec {
  const ob = lowBits(SEED, stream).out.slice(0, STRIP);
  return {
    camera: CAM_TASK,
    actors: [
      { kind: 'blocks', id: 'pasek', shape: 'sphere', items: [...lamps('a', ob.slice(0, 32), 2, plain), ...lamps('b', ob.slice(32), 1, plain)] },
      { kind: 'labels', id: 'podpisy', items: [title('t', 3.4, `najniższa lampka pierwszych ${fmtInt(STRIP)} wyników PCG32 (ziarno ${fmtInt(SEED)}, strumień ${fmtInt(stream)})`)] },
    ],
    caption: 'Zapalona lampka = 1, zgaszona = 0. Pierwszy rząd to wyniki 1–32, drugi 33–64.',
  };
}

// ───────────── rzut sześcianu pod kątem płaszczyzn RANDU (pułapka 1) ─────────────
/** Trójka (pierwsza, druga, trzecia) → punkt (3 × pierwsza − 2 × druga, trzecia): płaszczyzny RANDU stają się kreskami. */
export function projScene(triples: ReadonlyArray<readonly [number, number, number]>, color: Color, head: string): SceneSpec {
  const X0P = -8.5, X1P = 8.5, Y0P = -5, Y1P = 4.6;
  const xOf = (w: number): number => X0P + ((w + 2) / 5) * (X1P - X0P), yOf = (z: number): number => Y0P + z * (Y1P - Y0P);
  const ticks = [-2, -1, 0, 1, 2, 3].map((w) => ({ t: (w + 2) / 5, label: fmtInt(w) }));
  return {
    camera: CAM_TRAP,
    actors: [
      { kind: 'axis', id: 'px', from: [X0P, Y0P, 0], to: [X1P, Y0P, 0], ticks, tickDir: [0, -1, 0], title: '3 × pierwsza − 2 × druga' },
      { kind: 'axis', id: 'py', from: [X0P - 0.3, Y0P, 0], to: [X0P - 0.3, Y1P, 0], ticks: [0, 0.5, 1].map((t) => ({ t, label: fmtFixed(t, 1) })), tickDir: [-1, 0, 0], title: 'trzecia' },
      { kind: 'blocks', id: 'punkty', shape: 'sphere', items: triples.map((t, i) => ({ key: i, pos: [xOf(3 * t[0] - 2 * t[1]), yOf(t[2]), 0], size: 0.08, color })) },
      { kind: 'labels', id: 'naglowek', items: [{ key: 'h', pos: [TITLE_X, 6.4, 0], text: head, style: 'title', anchor: 'left', keepLit: true }] },
    ],
    caption: 'Sześcian trójek oglądany z boku, pod kątem, przy którym płaszczyzny RANDU stoją bokiem.',
  };
}
