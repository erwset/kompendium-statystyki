import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Env, OverlaySpec, Readout } from '../../engine/types';
import { AA_ZERO, DEFAULT_WORLD, HAC_LAG, STREAM_AA, STREAM_SERIES, aaChunk, drawWorld, fastIts, fastPlacebo, type AaCount, type Adjust, type FastFit, type ItsOpts, type World, type WorldCfg } from './model';
import { F_STEP, LOOK0, chartScene, domainOf } from './scene';

export interface SandboxState { cfg: WorldCfg; opts: ItsOpts; adjust: Adjust; world: World; fit: FastFit; placebo: ReturnType<typeof fastPlacebo>; showHist: boolean; aa: AaCount | null }
export const AA_RUNS = 1000, AA_CHUNK = 100;
const ADJ_LABEL: Record<Adjust, string> = { brak: 'bez poprawki', r: 'z poprawką r', nw: `Newey–West (${HAC_LAG})` };
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);

export function cfgOf(env: Env): WorldCfg {
  const p = env.params;
  return { step: Number(p.skok), slope: Number(p.nachylenie), trend: Number(p.trend), amp: Number(p.amp), sd: Number(p.sd), phi: Number(p.phi), deploy: Number(p.deploy), post: Number(p.post) };
}
export function initSandbox(env: Env): SandboxState {
  const cfg = cfgOf(env), opts: ItsOpts = { season: env.params.rytm !== false, slope: env.params.nachyl !== false };
  const adjust = (env.params.poprawka as Adjust) ?? 'brak';
  const world = drawWorld(cfg, env.rng(STREAM_SERIES));
  const fit = fastIts(world.y, world.deploy, opts, adjust);
  return { cfg, opts, adjust, world, fit, placebo: fastPlacebo(world.y, world.deploy, opts, fit.level), showHist: false, aa: null };
}
const interval = (est: number, se: number, tq: number, fmt: (x: number) => string): string => `${fmt(est)} (95%: ${fmt(est - tq * se)} … ${fmt(est + tq * se)})`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'skok', label: 'prawdziwy skok [ms]', kind: 'slider', default: DEFAULT_WORLD.step, min: -3, max: 1, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'nachylenie', label: 'prawdziwa zmiana nachylenia [ms/dzień]', kind: 'slider', default: DEFAULT_WORLD.slope, min: -0.05, max: 0.05, step: 0.005, format: (v) => fmtSigned(v, 3) },
    { id: 'trend', label: 'trend [ms/dzień]', kind: 'slider', default: DEFAULT_WORLD.trend, min: -0.06, max: 0.06, step: 0.01, format: (v) => fmtSigned(v, 2) },
    { id: 'amp', label: 'amplituda rytmu', kind: 'slider', default: DEFAULT_WORLD.amp, min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'sd', label: 'rozrzut szumu [ms]', kind: 'slider', default: DEFAULT_WORLD.sd, min: 0.1, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'phi', label: 'pamięć szumu', kind: 'slider', default: DEFAULT_WORLD.phi, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'deploy', label: 'dzień wdrożenia', kind: 'slider', default: DEFAULT_WORLD.deploy, min: 14, max: 49, step: 1, format: (v) => fmtInt(v) },
    { id: 'post', label: 'dni po', kind: 'slider', default: DEFAULT_WORLD.post, min: 7, max: 21, step: 1, format: (v) => fmtInt(v) },
    { id: 'rytm', label: 'rytm w modelu', kind: 'toggle', default: true },
    { id: 'nachyl', label: 'zmiana nachylenia w modelu', kind: 'toggle', default: true },
    { id: 'poprawka', label: 'poprawka', kind: 'choice', default: 'brak', options: [{ value: 'brak', label: 'brak' }, { value: 'r', label: 'z r' }, { value: 'nw', label: `Newey–West (${HAC_LAG})` }] },
  ],
  init: initSandbox,
  view: (s) => {
    const { world: w, fit } = s;
    const lo = Array.from(fit.cf, (v, t) => v - fit.bandHalf[t]), hi = Array.from(fit.cf, (v, t) => v + fit.bandHalf[t]);
    const domain = domainOf(w.y, lo.slice(w.deploy), hi.slice(w.deploy), w.noChange.slice(w.deploy));
    const pre = w.y.slice(0, w.deploy), post = w.y.slice(w.deploy);
    const overlay: OverlaySpec | null = s.aa ? {
      kind: 'table', id: 'alarmy', placement: 'corner', title: `${fmtInt(s.aa.runs)} szeregów bez skoku`,
      columns: ['przedział 95% bez zera'],
      rows: (['brak', 'r', 'nw'] as Adjust[]).map((a) => ({ header: ADJ_LABEL[a], cells: [{ text: fmtPct(s.aa![a] / Math.max(1, s.aa!.runs)), strong: a === s.adjust }] })),
    } : null;
    return chartScene(F_STEP, {
      y: w.y, deploy: w.deploy, domain, fitted: fit.fitted, cf: fit.cf, bandHalf: fit.bandHalf, resid: fit.resid, r: fit.r, noChange: w.noChange,
      jumps: s.placebo.jumps, actual: fit.level, pre: pre.reduce((a, b) => a + b, 0) / pre.length, post: post.reduce((a, b) => a + b, 0) / post.length,
    }, { ...LOOK0, preOp: 1, postOp: 1, extReveal: 1, bandOp: 1, rungOp: 1, truthOp: 1, residOp: s.showHist ? 0 : 1, histOp: s.showHist ? 1 : 0, histCount: s.placebo.jumps.length }, {
      overlay, caption: s.showHist ? 'Na dole: skoki przy fałszywych datach w okresie „przed”; kreska w kolorze akcentu to skok przy prawdziwej dacie.' : 'Pas wokół przedłużonej linii: ±2 błędy linii przy wybranej poprawce. Szara przerywana: prawda z generatora (tylko w symulacji).',
    });
  },
  readouts: (s) => {
    const f = s.fit, out: Readout[] = [
      { label: `skok poziomu, ${ADJ_LABEL[s.adjust]}`, text: `${interval(f.level, f.seLevel, f.tq, f2)} ms`, strong: true },
      { label: 'zmiana nachylenia [ms/dzień]', text: s.opts.slope ? interval(f.slope, f.seSlope, f.tq, f3) : 'poza modelem (0)' },
      { label: 'średni efekt po wdrożeniu', text: `${interval(f.avg, f.seAvg, f.tq, f2)} ms` },
      { label: 'autokorelacja reszt r', text: f2(f.r), value: f.r },
      { label: 'p testu fałszywej daty', text: `${fmtFixed(s.placebo.p, 3)} (${fmtInt(s.placebo.count)} z ${fmtInt(s.placebo.jumps.length)} dat z co najmniej takim skokiem)` },
      { label: 'prawda z generatora', text: `skok ${f2(s.cfg.step)}, zmiana nachylenia ${f3(s.cfg.slope)}, średni efekt ${f2(s.world.truthAvg)} ms` },
    ];
    if (s.aa) out.push({ label: `fałszywe alarmy, ${ADJ_LABEL[s.adjust]}`, text: `ok. ${fmtPct(s.aa[s.adjust] / Math.max(1, s.aa.runs))} z ${fmtInt(s.aa.runs)} szeregów`, strong: true });
    return out;
  },
  actions: [
    { id: 'falszywe', label: 'fałszywe daty', run: function* (s) { return { ...s, showHist: true }; } },
    {
      id: 'aa', label: `${fmtInt(AA_RUNS)} szeregów bez skoku`,
      run: function* (s, env) {
        const r = env.rng(STREAM_AA);
        let acc = AA_ZERO;
        while (acc.runs < AA_RUNS) {
          acc = aaChunk(s.cfg, s.opts, r, AA_CHUNK, acc);
          if (acc.runs < AA_RUNS) yield { ...s, aa: acc };
        }
        return { ...s, aa: acc };
      },
      progress: (s) => (s.aa ? s.aa.runs / AA_RUNS : 0),
    },
  ],
  intro: `Suwaki ustawiają prawdziwy świat, przełączniki — model. Patrz, czy przedział skoku obejmuje prawdziwy skok. Akcja „${fmtInt(AA_RUNS)} szeregów bez skoku” liczy, jak często przedział 95% nie obejmuje zera, gdy skoku nie ma (fałszywe alarmy). Przy ustawieniach domyślnych dane są generowane tak jak szereg z kroków (${fmtNum(DEFAULT_WORLD.deploy)} + ${fmtNum(DEFAULT_WORLD.post)} dni), ale to nowe losowanie.`,
};
