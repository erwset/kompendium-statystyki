/**
 * Lekcja 4.11 — piaskownica: dowolny zestaw etapów wyjścia na stanach silnika PCG (64 → 32 lampki)
 * albo RANDU (31 → 16 lampek); serie najniższej lampki, odsetek trójek przy płaszczyznach,
 * korelacja strumieni o tym samym ziarnie obok tej samej korelacji po streamSeed.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, SceneSpec } from '../../engine/types';
import { bigToBits, toBits } from '../../stats/generators';
import { CORR_POS, CORR_SEEDS, DROP, N_RUNS, RANDOM_SHARE, STREAM, STREAM_GAP, XSH, sandboxRun, streamPairs, type SandboxRes, type SandboxSource, type StreamPairs } from './model';
import { CAM, HIST_SANDBOX, hex, histActors, lamps, pct2, shareLine, title, value } from './scene';

interface SandboxState { src: SandboxSource; stream: number; rot: boolean; res: SandboxRes; raw: StreamPairs; mixed: StreamPairs }

const pairCache = new Map<string, StreamPairs>();
function pairs(seed: number, a: number, mixed: boolean): StreamPairs {
  const key = `${seed}/${a}/${mixed}`;
  let p = pairCache.get(key);
  if (!p) { p = streamPairs(seed, a, a + STREAM_GAP, mixed); pairCache.set(key, p); }
  return p;
}

function sceneOf(d: SandboxState): SceneSpec {
  const r = d.res, f = r.first, big = r.stateW === 64;
  const stateBits = big ? bigToBits(f.state, 64) : toBits(Number(f.state), r.stateW);
  const xBits = big ? bigToBits(f.xored, 64) : toBits(Number(f.xored), r.stateW);
  const n = big ? 64 : 32, off = big ? 0 : 32 - r.stateW, outOff = 32 - r.outW;
  const taken = (i: number): boolean => { const bit = r.stateW - 1 - i; return bit >= r.p && bit < r.p + r.outW; };
  const labels: LabelItem[] = [
    title('t-stan', 9.2, `pierwszy stan (${fmtInt(r.stateW)} lampek)${d.rot ? '; wyróżnione: lampki obrotu' : ''}`),
    title('t-x', 7.4, 'po XOR z przesunięciem; niebieskie: wzięte lampki'),
    title('t-wynik', 5.6, `wynik (${fmtInt(r.outW)} lampek)`),
    value('v-stan', 8.55, hex(f.state, r.stateW)), value('v-x', 6.75, hex(f.xored, r.stateW)), value('v-wynik', 4.95, hex(f.output, r.outW)),
  ];
  const head: LabelItem[] = [
    { key: 'h0', pos: [-10.5, HIST_SANDBOX.y1 + 2.6, 0], text: 'histogram 9 × pierwsza − 6 × druga + trzecia', style: 'title', anchor: 'left', keepLit: true },
    { key: 'h1', pos: [-10.5, HIST_SANDBOX.y1 + 1.75, 0], text: shareLine(r.stats), style: 'value', anchor: 'left', color: r.stats.share > 0.2 ? 'orange' : 'blue', keepLit: true },
  ];
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'lampki', shape: 'sphere', items: [
        ...lamps('s', stateBits, 8.55, (i, b) => (d.rot && i < r.rotBits ? { color: 'accent', opacity: b ? 1 : 0.5 } : { color: b ? 'blue' : 'muted', opacity: b ? 1 : 0.35 }), n, off),
        ...lamps('x', xBits, 6.75, (i, b) => (taken(i) ? { color: b ? 'blue' : 'muted', opacity: b ? 1 : 0.35 } : { color: b ? 'orange' : 'orangeSoft', opacity: b ? 0.6 : 0.25 }), n, off),
        ...lamps('w', toBits(f.output, r.outW), 4.95, undefined, 32, outOff),
      ] },
      ...histActors(r.stats, HIST_SANDBOX),
      { kind: 'labels', id: 'podpisy', items: [...labels, ...head] },
    ],
    caption: big ? 'Stany silnika PCG dla bieżącego ziarna i strumienia.' : 'Stany RANDU od ziarna 1 (jak w lekcji 4.5); ziarno i strumień ich nie zmieniają.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zrodlo', label: 'Źródło stanów', kind: 'choice', default: 'pcg', options: [{ value: 'pcg', label: 'silnik PCG (64 lampki)' }, { value: 'randu', label: 'RANDU (31 lampek)' }] },
    { id: 'xsh', label: 'XOR z przesunięciem o', help: '0 = bez XOR.', kind: 'slider', default: XSH, min: 0, max: 31, step: 1, format: (v) => fmtInt(v) },
    { id: 'p', label: 'Wzięte lampki od pozycji', help: 'Dla RANDU najwyżej 15 (16 lampek z 31).', kind: 'slider', default: DROP, min: 0, max: 32, step: 1, format: (v) => fmtInt(v) },
    { id: 'rot', label: 'Obrót zależny od stanu', kind: 'toggle', default: true },
    { id: 'strumien', label: 'Numer strumienia', help: 'Tylko dla silnika PCG.', kind: 'slider', default: STREAM, min: 0, max: 60, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const src = (env.params.zrodlo ?? 'pcg') as SandboxSource, stream = Number(env.params.strumien ?? STREAM), rot = Boolean(env.params.rot ?? true);
    const res = sandboxRun({ src, seed: env.seed, stream, xsh: Number(env.params.xsh ?? XSH), p: Number(env.params.p ?? DROP), rot });
    return { src, stream, rot, res, raw: pairs(env.seed, stream, false), mixed: pairs(env.seed, stream, true) };
  },
  view: (d) => sceneOf(d),
  readouts: (d) => {
    const r = d.res, f = r.first;
    return [
      { label: 'x = (stan >> przesunięcie) XOR stan', text: hex(f.xored, r.stateW) },
      { label: `wzięte lampki (od pozycji ${fmtInt(r.p)}${r.pMax < 32 ? `; dla RANDU najwyżej ${fmtInt(r.pMax)}` : ''})`, text: hex(f.taken, r.outW) },
      { label: 'obrót', text: fmtInt(f.rotation), value: f.rotation },
      { label: 'wynik', text: hex(f.output, r.outW), strong: true },
      { label: `serie najniższej lampki wyniku na ${fmtInt(N_RUNS)}`, text: fmtInt(r.stats.runs), value: r.stats.runs },
      { label: 'trójki przy płaszczyznach', text: pct2(r.stats.share), value: r.stats.share, tag: 'plaszczyzny' },
      { label: `korelacja liczby nr ${fmtInt(CORR_POS)}: strumień ${fmtInt(d.stream)} i ${fmtInt(d.stream + STREAM_GAP)}, ${fmtInt(CORR_SEEDS)} ziaren`, text: fmtFixed(d.raw.r, 2), value: d.raw.r },
      { label: 'to samo po streamSeed', text: fmtFixed(d.mixed.r, 2), value: d.mixed.r },
    ];
  },
  intro: `Wybierz źródło stanów i włączaj etapy wyjścia. Patrz na serie najniższej lampki (uczciwie ok. ${fmtInt(N_RUNS / 2)}) i na odsetek trójek przy płaszczyznach (bez płaszczyzn ok. ${fmtPct(RANDOM_SHARE)}). Stany RANDU zawsze startują od ziarna 1; ziarno (pole „Ziarno” pod sceną) i numer strumienia zmieniają tylko silnik PCG i korelację strumieni.`,
};
