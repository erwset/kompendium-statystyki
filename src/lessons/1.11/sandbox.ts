/**
 * Lekcja 1.11 — piaskownica: siła, zakrzywienie, liczba sesji (skala logarytmiczna), kształt zależności,
 * przełącznik „dodaj bota” (sesja z 9 tys. obiektów i 60 ms), ziarno.
 * Odczyty: trzy korelacje z danych i prawdziwe (relatedPairTruth), odsetek par zgodnych, niezgodnych i remisowych.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { ranks } from '../../stats/describe';
import { BOT, BOT_Z, CAM_DIST, CURV, CURVATURE, N_BIG, STREAM_SB, STRENGTH, corrs, stepNo, drawPairs, pairCounts, truth, type Corrs, type PairCounts, type PairOpts, type Shape } from './model';
import { CORR_KEYS, CORR_NAME, STEPS_LAYOUT, barValues, pairsScene, r2, sesji } from './scene';

export interface SandboxState {
  opts: PairOpts;
  bot: boolean;
  x: Float64Array;
  y: Float64Array;
  rx: Float64Array;
  ry: Float64Array;
  c: Corrs;
  pc: PairCounts;
}

const SHAPES: Array<{ value: Shape; label: string }> = [
  { value: 'linear', label: 'prosta' },
  { value: 'curved', label: 'krzywa rosnąca' },
  { value: 'u', label: 'litera U' },
  { value: 'none', label: 'brak związku' },
];
const N_MIN = 6;
const N_MAX = 1000;
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const isShape = (v: unknown): v is Shape => SHAPES.some((s) => s.value === v);

/** Trzy odsetki par (w procentach całkowitych) dające razem 100%: metoda największych reszt. */
export function pairShares(pc: PairCounts): [number, number, number] {
  const raw = [pc.concordant, pc.discordant, pc.ties].map((v) => (100 * v) / pc.pairs);
  const out = raw.map(Math.floor);
  const order = [0, 1, 2].sort((a, b) => raw[b] - out[b] - (raw[a] - out[a]));
  const rest = 100 - out.reduce((a, v) => a + v, 0);
  for (let k = 0; k < rest; k++) out[order[k]] += 1;
  return [out[0], out[1], out[2]];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sila', label: 'Siła zależności', kind: 'slider', default: STRENGTH, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'zakrzywienie', label: 'Zakrzywienie (krzywa rosnąca)', kind: 'slider', default: CURVATURE, min: CURV.min, max: CURV.max, step: CURV.step, format: (v) => fmtNum(v, 1) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_BIG, min: N_MIN, max: N_MAX, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'ksztalt', label: 'Kształt', kind: 'choice', default: 'curved', options: SHAPES },
    { id: 'bot', label: 'Dodaj bota', help: `Jedna sesja daleko w prawo (${fmtInt(BOT.x)} tys. obiektów) z klatką ${fmtInt(BOT.y)} ms.`, kind: 'toggle', default: false },
  ],
  intro: `Zmieniaj kształt, siłę i zakrzywienie. Sprawdź trzy rzeczy: przy krzywej rosnącej zakrzywienie zmienia tylko Pearsona; przy literze U wszystkie trzy korelacje są bliskie zera, choć zależność widać; bot daleko na prawo mocno przestawia Pearsona przy małej liczbie sesji, a rangowe prawie nie drgną. Piaskownica losuje własne sesje, więc przy tych samych ustawieniach liczby różnią się trochę od kroku ${fmtInt(stepNo('znowu'))}.`,
  init(env) {
    const opts: PairOpts = {
      shape: isShape(env.params.ksztalt) ? env.params.ksztalt : 'curved',
      strength: Math.min(0.95, Math.max(0, num(env.params.sila, STRENGTH))),
      curvature: Math.round(Math.min(CURV.max, Math.max(CURV.min, num(env.params.zakrzywienie, CURVATURE))) * 10) / 10,
      n: Math.round(Math.min(N_MAX, Math.max(N_MIN, num(env.params.n, N_BIG)))),
    };
    const bot = env.params.bot === true;
    const d = drawPairs(env.rng(STREAM_SB), opts);
    const botX = opts.shape === 'u' ? CAM_DIST.mean + CAM_DIST.sd * BOT_Z : BOT.x;
    const x = bot ? Float64Array.from([...d.x, botX]) : d.x;
    const y = bot ? Float64Array.from([...d.y, BOT.y]) : d.y;
    return { opts, bot, x, y, rx: ranks(x), ry: ranks(y), c: corrs(x, y), pc: pairCounts(x, y) };
  },
  view(s) {
    const [c, d] = pairShares(s.pc);
    const shape = SHAPES.find((v) => v.value === s.opts.shape)!.label;
    return pairsScene(
      STEPS_LAYOUT,
      s.x,
      s.y,
      {
        u: s.opts.shape === 'u',
        ranks: true,
        bars: barValues({ ...s.c }, r2),
        counter: `pary sesji: zgodne ${fmtInt(c)}%, niezgodne ${fmtInt(d)}% (z ${fmtInt(s.pc.pairs)} par)`,
        title: `Piaskownica: ${shape}, ${sesji(s.x.length)}`,
        caption: `Z lewej wartości, z prawej rangi tych samych sesji.${s.bot ? ' Pomarańczowa kulka: bot.' : ''} Paski: korelacje z danych.`,
        highlight: s.bot ? s.x.length - 1 : undefined,
      },
      s.rx,
      s.ry,
    );
  },
  formulas(s): LiveFormula[] {
    const { concordant: c, discordant: d, pairs } = s.pc;
    return [
      { result: { label: 'odsetek par zgodnych', value: c / pairs, text: fmtPct(c / pairs), tag: 'zgodne' }, expr: [{ label: 'pary zgodne', value: c, text: fmtInt(c) }, '/', { label: 'wszystkie pary', value: pairs, text: fmtInt(pairs) }] },
      {
        result: { label: 'Kendall bez poprawki na remisy', value: (c - d) / pairs, text: r2((c - d) / pairs), tag: 'kendall' },
        expr: ['(', { label: 'pary zgodne', value: c, text: fmtInt(c) }, '−', { label: 'pary niezgodne', value: d, text: fmtInt(d) }, ')', '/', { label: 'wszystkie pary', value: pairs, text: fmtInt(pairs) }],
      },
    ];
  },
  readouts(s): Readout[] {
    const t = truth(s.opts);
    const [c, d, ties] = pairShares(s.pc);
    const out: Readout[] = [];
    for (const k of CORR_KEYS) {
      out.push({ label: `${CORR_NAME[k]} z danych`, text: r2(s.c[k]), value: s.c[k], tag: k, strong: true });
      out.push({ label: `${CORR_NAME[k]}: prawda świata${s.bot ? ' (bez bota)' : ''}`, text: r2(t[k]), value: t[k], tag: k });
    }
    out.push(
      { label: 'pary zgodne', text: `${fmtInt(c)}%`, value: c / 100, tag: 'zgodne' },
      { label: 'pary niezgodne', text: `${fmtInt(d)}%`, value: d / 100, tag: 'niezgodne' },
      { label: 'pary z remisem', text: `${fmtInt(ties)}%`, value: ties / 100 },
    );
    return out;
  },
};
