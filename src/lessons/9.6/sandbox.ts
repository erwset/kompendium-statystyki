/**
 * Piaskownica 9.6: dwa (albo trzy) sprzęty o ustawianych nachyleniach; model z interakcją albo bez, odniesienie,
 * zero osi obiektów (od 0 / od 500) i trzecia klasa. Domyślne ustawienia = dane z kroków 3–6.
 */
import { fmtInt } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  DEFAULT_GEN, OBJ_MAX, OBJ_MIN, STRONG, WEAK, drawMain, fitModel, lineOf, objects, predictAt, slopeOf,
  type Data, type Gen, type Model, type ModelOpts,
} from './model';
import { L_SAND, chartScene, coefTable, domainOf, f2, plot, s2, type DrawnLine } from './scene';

const NAME = ['słaby', 'średni', 'mocny'];
const on = (v: unknown): boolean => v === true;

const genOf = (env: Env): Partial<Gen> => ({
  n: Math.round(Number(env.params.n)), slopeStrong: Number(env.params.slopeS), slopeWeak: Number(env.params.slopeW),
  diff500: Number(env.params.diff), noise: Number(env.params.noise), third: on(env.params.sredni),
});
const optsOf = (env: Env): ModelOpts => ({ inter: env.params.inter !== false, ref: on(env.params.refWeak) ? WEAK : STRONG, centered: on(env.params.od500) });
const modelOf = (s: { d: Data }, env: Env): Model => fitModel(s.d, optsOf(env));
const gapOf = (m: Model, x: number): number => predictAt(m, WEAK, x) - predictAt(m, STRONG, x);

export const sandbox: Demo<{ d: Data }> = {
  params: [
    { id: 'slopeS', label: 'nachylenie mocnego (ms na 100 obiektów)', kind: 'slider', default: DEFAULT_GEN.slopeStrong, min: 0, max: 3, step: 0.1, format: (v) => f2(v) },
    { id: 'slopeW', label: 'nachylenie słabego (ms na 100 obiektów)', kind: 'slider', default: DEFAULT_GEN.slopeWeak, min: 0, max: 3, step: 0.1, format: (v) => f2(v) },
    { id: 'diff', label: 'różnica sprzętów przy 500 obiektach (ms)', kind: 'slider', default: DEFAULT_GEN.diff500, min: 0, max: 15, step: 0.5, format: (v) => f2(v) },
    { id: 'noise', label: 'szum (ms)', kind: 'slider', default: DEFAULT_GEN.noise, min: 0.3, max: 3, step: 0.1, format: (v) => f2(v) },
    { id: 'n', label: 'sesje na grupę', kind: 'slider', default: DEFAULT_GEN.n, min: 20, max: 500, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'inter', label: 'model z interakcją (wyłącz: proste równoległe)', kind: 'toggle', default: true },
    { id: 'refWeak', label: 'kategoria odniesienia: słaby (wyłącz: mocny)', kind: 'toggle', default: false },
    { id: 'od500', label: 'obiekty liczone od 500', kind: 'toggle', default: false },
    { id: 'sredni', label: 'dodaj trzecią klasę (średni)', kind: 'toggle', default: false },
  ],
  init: (env) => ({ d: drawMain(env, genOf(env)) }),
  view: (s, env) => {
    const m = modelOf(s, env), centered = m.opts.centered;
    const lines: DrawnLine[] = m.groups.map((h) => ({ h, line: lineOf(m, h) }));
    const ext = lines.map((l) => ({ ...l, key: `e${l.h}`, from: 0, to: OBJ_MIN, dashed: true, width: 3, opacity: 0.7 }));
    const [lo, hi] = domainOf(s.d.ms, m.groups.flatMap((h) => [predictAt(m, h, 0), predictAt(m, h, OBJ_MAX)]));
    const a = predictAt(m, STRONG, 5), b = predictAt(m, WEAK, 5);
    const rows = m.rows.map((r) => ({ name: r.name, cells: [f2(r.estimate), f2(r.standardError), `od ${f2(r.lower)} do ${f2(r.upper)}`] }));
    return chartScene({
      d: s.d, p: plot(lo, hi, L_SAND), centered, lines, ext, names: (h) => NAME[h],
      gaps: [{ setki: 5, lo: Math.min(a, b), hi: Math.max(a, b), text: `${s2(b - a)} ms`, tag: 'roznica' }],
      overlays: [coefTable(['wartość', 'błąd stand.', 'przedział 95%'], rows, m.opts.inter ? 'Model z interakcją' : 'Model bez interakcji')],
      caption: 'Kulki to sesje, pełne proste to model, przerywane odcinki to te same proste poza danymi. Klamra: różnica słaby − mocny przy 500 obiektach.',
    });
  },
  readouts: (s, env) => {
    const m = modelOf(s, env);
    const out: Readout[] = m.groups.map((h) => ({ label: `nachylenie: ${NAME[h]} sprzęt`, text: `${f2(slopeOf(m, h))} ms na 100 obiektów`, value: slopeOf(m, h), tag: ['slaby', 'sredni', 'mocny'][h], strong: h === WEAK }));
    for (const x of [3, 5, 7]) out.push({ label: `słaby − mocny przy ${fmtInt(objects(x))} obiektach`, text: `${s2(gapOf(m, x))} ms`, value: gapOf(m, x), strong: x === 5 });
    if (s.d.clipped > 0) out.push({ label: 'czasy przycięte do 1 ms', text: `${fmtInt(s.d.clipped)}`, value: s.d.clipped });
    return out;
  },
  intro: 'Zmieniaj nachylenia i różnicę przy 500 obiektach: tabela w rogu pokazuje współczynniki modelu. Wyłącz interakcję, żeby zobaczyć proste równoległe, albo zmień kategorię odniesienia i zero osi obiektów, żeby sprawdzić, które współczynniki się zmieniają. Zmień ziarno (pole „Ziarno” pod sceną) przy małej liczbie sesji, żeby zobaczyć, jak skacze współczynnik interakcji.',
};
