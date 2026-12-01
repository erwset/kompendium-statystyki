/**
 * Lekcja 11.16 — sceny (płaskie, ortho). Kroki i piaskownica: po lewej diagram przyczynowy (parzystość → cienie → długość sesji,
 * zapaleniec → cienie i długość sesji), po prawej poziome „słupki par” (odsetek z wysokimi cieniami) i kreski średniego czasu sesji,
 * klamry różnic, wzór ilorazu i na dole oś z wynikiem. Kolory: orange = wysokie cienie, blue = niskie, accent = parzystość, klamry,
 * wynik z danych, obwódka zapaleńców; przerywana muted = prawda z generatora (tylko w symulacji).
 * Pułapki: wykresy płaskie z osią wpływu cieni.
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Color, LabelItem, LineSeries, SceneSpec, Vec3 } from '../../engine/types';
import { EFFECT, rnd, type Run, type RunSummary, type Stats } from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 20.3, viewWidth: 22 };
export const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 15, viewWidth: 22.2 };
export const T_DOM: [number, number] = [28, 36];

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const PX_U = 31.09;
const labW = (text: string, char = 8.8): number => (text.length * char + 10) / PX_U;
const fit = (cx: number, w: number, lim = 10.8): number => clamp(cx, -lim + w / 2, lim - w / 2);
const P = (x: number, y: number, z = 0.1): Vec3 => [x, y, z];
const seg = (key: string, pts: Vec3[], color: Color, width = 3, opacity = 1, dashed = false): LineSeries => ({ key, points: pts, color, width, opacity, dashed });
const fmtMin1 = (x: number): string => fmtFixed(x, 1);
/** F pierwszego etapu: duże liczby bez miejsc po przecinku, małe z jednym. */
export const fmtF = (f: number): string => (f >= 100 ? fmtInt(Math.round(f)) : fmtFixed(f, 1));

function arrow(key: string, a: [number, number], b: [number, number], color: Color, width: number, op: number): LineSeries[] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = 0.45;
  const head = (d: number): Vec3 => P(b[0] - L * Math.cos(ang + d), b[1] - L * Math.sin(ang + d));
  return [seg(`${key}-s`, [P(a[0], a[1]), P(b[0], b[1])], color, width, op), seg(`${key}-h1`, [P(b[0], b[1]), head(0.45)], color, width, op), seg(`${key}-h2`, [P(b[0], b[1]), head(-0.45)], color, width, op)];
}

export interface Look {
  grow: number;              // długość słupków 0…1
  mode: 'naive' | 'pairs';
  enth: number;              // obwódka zapaleńców (krok 1)
  zNode: number;             // parzystość w diagramie
  ask: number;               // pytajnik „ile?” przy strzałce cienie → sesja
  braces: number;            // klamry różnic
  ratio: number;             // wzór ilorazu pod spodem
  cond: number;              // trzy warunki: brakujące strzałki, zapaleńcy w grupach
  strip: number;             // oś z wynikiem na dole
  tDom: [number, number];
  truth: number;             // prawdziwy efekt cieni (tylko w symulacji)
  caption: string;
}

/** Oś wyniku na dole: co najmniej od −6 do +6, szersza, gdy wynik tego wymaga (nie szerzej niż ±20). */
export function stripDom(vals: readonly number[]): [number, number] {
  const f = vals.filter(Number.isFinite);
  return [Math.floor(clamp(Math.min(-6, ...f), -20, 20) / 2) * 2, Math.ceil(clamp(Math.max(6, ...f), -20, 20) / 2) * 2];
}
/** Zakres osi czasu dla piaskownicy: obejmuje wszystkie pokazane średnie, co najmniej 8 minut. */
export function timeDom(st: Stats): [number, number] {
  const v = [st.timeEven, st.timeOdd, st.meanHigh ?? st.timeEven, st.meanLow ?? st.timeOdd];
  let lo = Math.floor(Math.min(...v) - 1), hi = Math.ceil(Math.max(...v) + 1);
  if (hi - lo < 8) { const c = Math.round((lo + hi) / 2); lo = c - 4; hi = c + 4; }
  return [lo, hi];
}

const NODES = {
  z: { x: -9.3, y: 3.6, w: 2.6, t: 'parzystość' }, x: { x: -5.9, y: 3.6, w: 2.0, t: 'cienie' },
  y: { x: -2.1, y: 3.6, w: 3.3, t: 'długość sesji' }, u: { x: -4.0, y: 7.2, w: 2.7, t: 'zapaleniec' },
} as const;
const NH = 1.0;
const BX0 = 1.2, BW = 7.2;
const R1 = { bar: 7.95, name: 8.8, sub: 7.1 }, R2 = { bar: 5.55, name: 6.4, sub: 4.65 };
const T1Y = 1.5, T2Y = 0.1, TBY = -0.8, TAXIS = -2.4;
const SX0 = -9.5, SX1 = 9.5, SAXIS = -8.0, SLANE = -7.3;

export function sceneOf(st: Stats, look: Look): SceneSpec {
  const g = look.grow, pairs = look.mode === 'pairs';
  const X = (v: number): number => BX0 + BW * v * g;
  const xt = (t: number): number => BX0 + BW * clamp((t - look.tDom[0]) / (look.tDom[1] - look.tDom[0]), 0, 1);

  // ── słupki ──
  const rows: Array<[number, number][]> = pairs
    ? [[[0, st.shareEven], [st.shareEven, 1]], [[0, st.shareOdd], [st.shareOdd, 1]]]
    : [[[0, st.shareHigh], [0, 0]], [[0, 0], [0, 1 - st.shareHigh]]];
  const bars: BlockItem[] = [];
  rows.forEach((row, r) => row.forEach(([a, b], k) => {
    const color: Color = k === 0 && (pairs || r === 0) ? 'orange' : 'blue';
    bars.push({ key: `r${r + 1}-${k === 0 ? 'a' : 'b'}`, pos: [(X(a) + X(b)) / 2, r === 0 ? R1.bar : R2.bar, 0], size: [Math.max(0.001, X(b) - X(a)), 0.9, 0.2], color });
  }));
  const share1 = pairs ? st.shareEven : st.shareHigh, share2 = pairs ? st.shareOdd : 1 - st.shareHigh;

  // ── kreski średniego czasu ──
  const t1 = pairs ? st.timeEven : st.meanHigh ?? NaN, t2 = pairs ? st.timeOdd : st.meanLow ?? NaN;
  const okT = Number.isFinite(t1) && Number.isFinite(t2);
  const x1 = xt(okT ? t1 : look.tDom[0]), x2 = xt(okT ? t2 : look.tDom[0]);
  const diffT = pairs ? st.dTime : st.naive ?? 0;
  const tName = pairs ? ['parzyści', 'nieparzyści'] : ['wysokie', 'niskie'];
  const lab1 = `${tName[0]} ${okT ? fmtFixed(t1, 2) : '—'}`, lab2 = `${tName[1]} ${okT ? fmtFixed(t2, 2) : '—'}`;
  const rightFirst = x1 >= x2;                       // wyższa kreska dostaje podpis z prawej, niższa z lewej
  const place = (x: number, text: string, right: boolean): { cx: number; anchor: 'left' | 'right' } => {
    const w = labW(text);
    const goRight = right && x + 0.3 + w <= 10.8;
    return { cx: goRight ? x + 0.3 : x - 0.3, anchor: goRight ? 'left' : 'right' };
  };
  const p1 = place(x1, lab1, rightFirst), p2 = place(x2, lab2, !rightFirst);

  // ── oś wyniku na dole ──
  const sdom = stripDom([st.est ?? 0, st.lo ?? 0, st.hi ?? 0, st.naive ?? 0, look.truth]);
  const xs = (v: number): number => SX0 + ((SX1 - SX0) * (clamp(v, sdom[0], sdom[1]) - sdom[0])) / (sdom[1] - sdom[0]);
  const hasIv = st.est !== null && st.lo !== null && st.hi !== null;
  const ivText = hasIv ? `iloraz ${fmtMin1(st.est!)} [${fmtMin1(st.lo!)}; ${fmtMin1(st.hi!)}]` : 'iloraz: brak (odsetki równe)';
  const nvText = st.naive !== null ? `naiwnie ${fmtSigned(st.naive, 2)}` : 'naiwnie: brak';
  const ivW = labW(ivText), nvW = labW(nvText);

  // ── diagram ──
  const nodeItems: BlockItem[] = Object.entries(NODES).map(([k, n]) => ({
    key: `w-${k}`, pos: [n.x, n.y, 0] as Vec3, size: [n.w, NH, 0.1] as Vec3, color: k === 'z' ? 'accent' : 'neutral', opacity: (k === 'z' ? 0.5 * look.zNode : 0.35) * Math.max(g, 0.4),
  }));
  const nodeLabels: LabelItem[] = Object.entries(NODES).map(([k, n]) => ({ key: `wt-${k}`, pos: [n.x, n.y, 0.2] as Vec3, text: n.t, style: 'normal', opacity: k === 'z' ? look.zNode : 1 }));
  const ink: Color = 'ink', acc: Color = 'accent';
  const lines: LineSeries[] = [
    ...arrow('e-ux', [-4.7, 6.7], [-5.6, 4.15], ink, 2.5, 1), ...arrow('e-uy', [-3.3, 6.7], [-2.5, 4.15], ink, 2.5, 1),
    ...arrow('e-xy', [-4.9, 3.6], [-3.75, 3.6], ink, 2.5, 1), ...arrow('e-zx', [-8.0, 3.6], [-6.9, 3.6], acc, 4, look.zNode),
    seg('d-zy', [P(-9.8, 3.1), P(-9.8, 1.7), P(-2.1, 1.7), P(-2.1, 3.1)], 'muted', 2, look.cond, true),
    seg('d-zu', [P(-10.3, 4.1), P(-10.3, 7.2), P(-5.35, 7.2)], 'muted', 2, look.cond, true),
  ];
  const diagramLabels: LabelItem[] = [
    { key: 'ask', pos: [-4.3, 2.9, 0.2], text: 'ile?', style: 'muted', opacity: look.ask },
    { key: 'los', pos: [-8.7, 2.75, 0.2], text: 'los', style: 'muted', opacity: look.zNode },
    { key: 'ca', pos: [-7.45, 4.5, 0.2], text: '(a)', style: 'value', color: 'accent', opacity: look.cond },
    { key: 'cb', pos: [-5.9, 0.9, 0.2], text: '(b) brak drogi obok cieni', style: 'muted', opacity: look.cond },
    { key: 'cc', pos: [-10.9, 8.0, 0.2], text: '(c) brak związku z zapaleńcem', style: 'muted', anchor: 'left', opacity: look.cond },
  ];

  const sb = look.braces * (pairs ? 1 : 0), xe = X(share1), xo = X(share2);
  const labels: LabelItem[] = [
    ...nodeLabels, ...diagramLabels,
    { key: 'tyt', pos: [BX0, 9.55, 0.2], text: pairs ? 'odsetek z wysokimi cieniami' : 'udział w liczbie graczy', style: 'title', anchor: 'left', opacity: g, keepLit: true },
    { key: 'n1', pos: [BX0, R1.name, 0.2], text: pairs ? 'parzyści' : 'wysokie cienie', style: 'normal', anchor: 'left', opacity: g },
    { key: 'n2', pos: [BX0, R2.name, 0.2], text: pairs ? 'nieparzyści' : 'niskie cienie', style: 'normal', anchor: 'left', opacity: g },
    { key: 'v1', pos: [pairs ? BX0 + BW + 0.25 : X(share1) + 0.25, R1.bar, 0.2], text: pairs ? fmtPct(share1, 1) : `${fmtPct(share1, 1)} graczy`, style: 'value', color: 'orange', anchor: 'left', opacity: g },
    { key: 'v2', pos: [pairs ? BX0 + BW + 0.25 : X(share2) + 0.25, R2.bar, 0.2], text: pairs ? fmtPct(share2, 1) : `${fmtPct(share2, 1)} graczy`, style: 'value', color: pairs ? 'orange' : 'blue', anchor: 'left', opacity: g },
    { key: 'sub1', pos: [BX0, R1.sub, 0.2], text: pairs ? `zapaleńcy: ${fmtPct(st.enthEven, 1)}` : `w tym zapaleńcy: ${fmtPct(st.enthAll, 1)} wszystkich graczy`, style: 'muted', anchor: 'left', opacity: pairs ? look.cond : look.enth },
    { key: 'sub2', pos: [BX0, R2.sub, 0.2], text: pairs ? `zapaleńcy: ${fmtPct(st.enthOdd, 1)}` : '—', style: 'muted', anchor: 'left', opacity: pairs ? look.cond : 0 },
    { key: 'dsh', pos: [clamp((xe + xo) / 2, 0.2 + labW(`różnica ${fmtSigned(rnd(st.dShare * 100, 1), 1)} punktu procentowego`) / 2, 10.8 - labW(`różnica ${fmtSigned(rnd(st.dShare * 100, 1), 1)} punktu procentowego`) / 2), 3.3, 0.2], text: `różnica ${fmtSigned(rnd(st.dShare * 100, 1), 1)} punktu procentowego`, style: 'value', color: 'accent', opacity: sb },
    { key: 'tl1', pos: [p1.cx, T1Y, 0.2], text: lab1, style: 'value', anchor: p1.anchor, opacity: g },
    { key: 'tl2', pos: [p2.cx, T2Y, 0.2], text: lab2, style: 'value', anchor: p2.anchor, opacity: g },
    { key: 'dtl', pos: [(x1 + x2) / 2, TBY - 0.7, 0.2], text: `różnica ${fmtSigned(diffT, 2)} min`, style: 'value', color: 'accent', opacity: look.braces },
    { key: 'wz', pos: [BX0 + BW / 2, -4.9, 0.2], text: st.ratio !== null && st.est !== null ? `iloraz = ${fmtFixed(st.dTime, 2)} / ${fmtFixed(st.dShare, 3)} = ${fmtMin1(st.est)} min` : 'iloraz: brak, odsetki są równe', style: 'value', color: 'accent', opacity: look.ratio },
    { key: 'nv', pos: [fit(xs(st.naive ?? 0), nvW), -5.75, 0.2], text: nvText, style: 'value', color: 'neutral', opacity: look.strip },
    { key: 'iv', pos: [fit(xs(st.est ?? 0), ivW), -6.5, 0.2], text: ivText, style: 'value', color: 'accent', opacity: look.strip },
    { key: 'sos', pos: [0, -9.6, 0.2], text: 'wpływ wysokich cieni na długość sesji [min]', style: 'muted', opacity: look.strip },
  ];

  lines.push(
    seg('sb', [P(xe, 3.9), P(xo, 3.9)], acc, 3, sb), seg('sb1', [P(xe, 3.65), P(xe, 4.15)], acc, 3, sb), seg('sb2', [P(xo, 3.65), P(xo, 4.15)], acc, 3, sb),
    seg('tk1', [P(x1, T1Y - 0.4), P(x1, T1Y + 0.4)], ink, 5, g), seg('tk2', [P(x2, T2Y - 0.4), P(x2, T2Y + 0.4)], ink, 5, g),
    seg('tb', [P(x1, TBY), P(x2, TBY)], acc, 3, look.braces), seg('tb1', [P(x1, TBY - 0.25), P(x1, TBY + 0.25)], acc, 3, look.braces), seg('tb2', [P(x2, TBY - 0.25), P(x2, TBY + 0.25)], acc, 3, look.braces),
    seg('tg1', [P(x1, T1Y - 0.4), P(x1, TBY)], 'muted', 1.5, look.braces, true), seg('tg2', [P(x2, T2Y - 0.4), P(x2, TBY)], 'muted', 1.5, look.braces, true),
    seg('s0', [P(xs(0), SAXIS), P(xs(0), SAXIS + 1.5)], 'grid', 2, look.strip),
    seg('str', [P(xs(look.truth), SAXIS), P(xs(look.truth), SAXIS + 1.5)], 'muted', 2.5, look.strip, true),
    seg('siv', [P(xs(st.lo ?? 0), SLANE), P(xs(st.hi ?? 0), SLANE)], acc, 5, hasIv ? look.strip : 0),
  );
  const stripDots: BlockItem[] = [
    { key: 'sd-iv', pos: [xs(st.est ?? 0), SLANE, 0.2], size: 0.45, color: 'accent', opacity: hasIv ? look.strip : 0, info: hasIv ? ivText : undefined },
    { key: 'sd-nv', pos: [xs(st.naive ?? 0), SLANE, 0.2], size: 0.4, color: 'neutral', opacity: st.naive !== null ? look.strip : 0 },
  ];

  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'wezly', shape: 'box', items: nodeItems },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'plane', id: 'zapalency', center: [(X(0) + X(st.enthAll)) / 2, R1.bar, 0.15], size: [Math.max(0.001, BW * st.enthAll * g), 1.15], normal: 'z', color: 'accent', opacity: 0.35 * look.enth, outline: look.enth > 0.5 },
    { kind: 'axis', id: 'os-t', from: [BX0, TAXIS, 0], to: [BX0 + BW, TAXIS, 0], ticks: axisTicks(look.tDom, 4, fmtInt), tickDir: [0, -1, 0], title: 'średni czas sesji [min]', opacity: g },
    { kind: 'axis', id: 'os-s', from: [SX0, SAXIS, 0], to: [SX1, SAXIS, 0], ticks: axisTicks(sdom, 6, fmtInt), tickDir: [0, -1, 0], opacity: look.strip },
    { kind: 'blocks', id: 'sd', shape: 'sphere', items: stripDots },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: look.caption };
}

const LOOK0: Look = { grow: 0, mode: 'naive', enth: 0, zNode: 0, ask: 1, braces: 0, ratio: 0, cond: 0, strip: 0, tDom: T_DOM, truth: EFFECT, caption: '' };
export const LOOKS: Look[] = [
  { ...LOOK0, caption: 'Zapaleniec wpływa i na wybór cieni, i na długość sesji; ile wpływają same cienie?' },
  { ...LOOK0, grow: 1, enth: 1, braces: 1, caption: 'Pomarańczowy słupek: gracze z wysokimi cieniami. Obwódka: zapaleńcy, widoczni tylko w symulacji.' },
  { ...LOOK0, grow: 1, mode: 'pairs', zNode: 1, braces: 1, caption: 'Słupki: odsetek z wysokimi cieniami (pomarańczowy) w grupach wyznaczonych parzystością. Kreski: średni czas sesji.' },
  { ...LOOK0, grow: 1, mode: 'pairs', zNode: 1, ask: 0, braces: 1, ratio: 1, caption: 'Iloraz: różnica czasu podzielona przez różnicę odsetków.' },
  { ...LOOK0, grow: 1, mode: 'pairs', zNode: 1, ask: 0, braces: 1, ratio: 1, cond: 1, caption: 'Przerywane: nie ma drogi od parzystości do sesji obok cieni ani do zapaleńców.' },
  { ...LOOK0, grow: 1, mode: 'pairs', zNode: 1, ask: 0, braces: 1, ratio: 1, cond: 1, strip: 1, caption: 'Na dole: wynik z danych i naiwne porównanie. Przerywana kreska: prawda z generatora, tylko w symulacji.' },
];

// ───────────── pułapki: wykresy płaskie (ortho 22,2 × 15) ─────────────

const TX0 = -9.8, TX1 = 9.8;
const txOf = (dom: [number, number]) => (v: number): number => TX0 + ((TX1 - TX0) * (clamp(v, dom[0], dom[1]) - dom[0])) / (dom[1] - dom[0]);

/** Pułapka 1: ilorazy z wielu przebiegów (kropki), przedział z bieżącego przebiegu, środkowa połowa, prawda. */
export function runsScene(cur: { est: number; lo: number; hi: number } | null, runs: readonly Run[], sum: RunSummary | null, truth: number, caption: string): SceneSpec {
  const dom: [number, number] = [-20, 20], x = txOf(dom), AY = -4.6;
  const dots: BlockItem[] = runs.map((r, i) => ({ key: `p${i}`, pos: [x(r.est), -3.8 + ((i * 37) % 21) * 0.33, 0] as Vec3, size: 0.22, color: 'blue' as Color, opacity: 0.7 }));
  const curText = cur ? `ten przebieg: ${fmtMin1(cur.est)} [${fmtMin1(cur.lo)}; ${fmtMin1(cur.hi)}]` : '—';
  const qText = sum ? `środkowa połowa z ${fmtInt(sum.done)} przebiegów: od ${fmtMin1(sum.q1)} do ${fmtMin1(sum.q3)}` : '—';
  const trText = `prawda ${fmtMin1(truth)} (tylko w symulacji)`;
  const q0 = sum ? x(sum.q1) : 0, q1 = sum ? x(sum.q3) : 0;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [TX0, AY, 0], to: [TX1, AY, 0], ticks: axisTicks(dom, 8, fmtInt), tickDir: [0, -1, 0], title: 'wpływ cieni na długość sesji [min]' },
    { kind: 'plane', id: 'polowa', center: [(q0 + q1) / 2, -0.4, -0.05], size: [Math.max(0.001, q1 - q0), 7.9], normal: 'z', color: 'blueSoft', opacity: sum ? 0.4 : 0 },
    { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dots },
    { kind: 'blocks', id: 'biezacy', shape: 'sphere', items: [{ key: 'dot', pos: [x(cur?.est ?? 0), 4, 0.2], size: 0.4, color: 'accent', opacity: cur ? 1 : 0 }] },
    { kind: 'lines', id: 'linie', series: [
      seg('z0', [P(x(0), AY), P(x(0), 3.6)], 'grid', 2), seg('tr', [P(x(truth), AY), P(x(truth), 6.2)], 'muted', 2.5, 1, true),
      seg('iv', [P(x(cur?.lo ?? 0), 4), P(x(cur?.hi ?? 0), 4)], 'accent', 4, cur ? 1 : 0),
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'cur', pos: [fit(x(cur?.est ?? 0), labW(curText, 8.8)), 4.8, 0.2], text: curText, style: 'value', color: 'accent', opacity: cur ? 1 : 0 },
      { key: 'q', pos: [fit((q0 + q1) / 2, labW(qText, 8.8)), 5.75, 0.2], text: qText, style: 'value', opacity: sum ? 1 : 0 },
      { key: 'tr', pos: [fit(x(truth), labW(trText, 6.6)), 6.7, 0.2], text: trText, style: 'muted' },
    ] },
  ];
  return { camera: CAM_TRAP, actors, caption };
}

/** Pułapka 2: jeden wynik z przedziałem i prawda; różnica między nimi to wpływ jasności przypisany cieniom. */
export function biasScene(cur: { est: number; lo: number; hi: number } | null, truth: number, caption: string): SceneSpec {
  const dom: [number, number] = [-10, 10], x = txOf(dom), AY = -3;
  const curText = cur ? `iloraz ${fmtMin1(cur.est)} [${fmtMin1(cur.lo)}; ${fmtMin1(cur.hi)}]` : 'iloraz: brak (odsetki równe)';
  const trText = `prawda ${fmtMin1(truth)} (tylko w symulacji)`;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [TX0, AY, 0], to: [TX1, AY, 0], ticks: axisTicks(dom, 8, fmtInt), tickDir: [0, -1, 0], title: 'wpływ cieni na długość sesji [min]' },
    { kind: 'blocks', id: 'biezacy', shape: 'sphere', items: [{ key: 'dot', pos: [x(cur?.est ?? 0), 1, 0.2], size: 0.5, color: 'accent', opacity: cur ? 1 : 0 }] },
    { kind: 'lines', id: 'linie', series: [
      seg('z0', [P(x(0), AY), P(x(0), 4)], 'grid', 2), seg('tr', [P(x(truth), AY), P(x(truth), 5)], 'muted', 2.5, 1, true),
      seg('iv', [P(x(cur?.lo ?? 0), 1), P(x(cur?.hi ?? 0), 1)], 'accent', 5, cur ? 1 : 0),
    ] },
    { kind: 'labels', id: 'podpisy', items: [
      { key: 'cur', pos: [fit(x(cur?.est ?? 0), labW(curText)), 1.9, 0.2], text: curText, style: 'value', color: 'accent', opacity: cur ? 1 : 0 },
      { key: 'tr', pos: [fit(x(truth), labW(trText, 6.6)), 5.6, 0.2], text: trText, style: 'muted' },
    ] },
  ];
  return { camera: CAM_TRAP, actors, caption };
}
