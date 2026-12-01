/** Piaskownica 9.4: generator z suwakami, trzy modele (prosta, płaszczyzna, przekrój) i trzy widoki. */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { GEN, N, bandLine, stepNo, drawMain, fitsOf, genIntercept, truthSimple, type Data, type Gen } from './model';
import { CAMS, VIEWS, cloudScene, viewOf } from './scene';

const N_MIN = 50, N_MAX = 1000;
interface SandboxState { d: Data; g: Omit<Gen, 'n'> }
const num = (env: Env, id: string, def: number): number => { const v = Number(env.params[id]); return Number.isFinite(v) ? v : def; };
const genOf = (env: Env): Omit<Gen, 'n'> => ({ rel: num(env, 'zwiazek', GEN.rel), bObj: num(env, 'wplywObiektow', GEN.bObj), bHw: num(env, 'wplywSprzetu', GEN.bHw), noiseObj: num(env, 'szum', GEN.noiseObj) });
const bandOf = (env: Env): [number, number] => { const c = num(env, 'pasmo', 6), w = num(env, 'szerokosc', 1); return [c - w / 2, c + w / 2]; };
const f2 = (x: number): string => fmtFixed(x, 2);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zwiazek', label: 'związek obiektów ze sprzętem (setki na tys. pkt)', kind: 'slider', default: GEN.rel, min: 0, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'wplywObiektow', label: 'wpływ obiektów (ms na 100 obiektów)', kind: 'slider', default: GEN.bObj, min: -1, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'wplywSprzetu', label: 'wpływ sprzętu (ms na tys. pkt)', kind: 'slider', default: GEN.bHw, min: -4, max: 0, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'szum', label: 'szum obiektów (setki)', kind: 'slider', default: GEN.noiseObj, min: 0.2, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, min: N_MIN, max: N_MAX, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'model', label: 'model', kind: 'choice', default: 'plaszczyzna', options: [{ value: 'prosta', label: 'prosta' }, { value: 'plaszczyzna', label: 'płaszczyzna' }, { value: 'przekroj', label: 'przekrój' }] },
    { id: 'pasmo', label: 'środek pasma przekroju (tys. pkt)', kind: 'slider', default: 6, min: 3, max: 9, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'szerokosc', label: 'szerokość pasma (tys. pkt)', kind: 'slider', default: 1, min: 0.5, max: 3, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'ukos', options: VIEWS.map((v) => ({ value: v.value, label: v.label })) },
  ],
  init: (env) => {
    const g = genOf(env);
    return { d: drawMain(env, { ...g, n: Math.round(num(env, 'n', N)) }), g };
  },
  view: (s, env) => {
    const f = fitsOf(s.d), v = viewOf(env.params.widok), m = env.params.model, [lo, hi] = bandOf(env);
    const base = { cam: CAMS[v], view: v, depth: 1, shadow: 1 } as const;
    if (m === 'prosta') return cloudScene(s.d, { ...base, caption: 'Prosta: czas klatki przewidywany z samej liczby obiektów (rysowana z przodu).', simple: { a: f.simple.intercept, b: f.simple.slope } });
    if (m === 'przekroj') {
      const bl = bandLine(s.d, lo, hi);
      return cloudScene(s.d, { ...base, caption: bl ? 'Płyta: sesje z pasma wyniku sprzętu i prosta dopasowana tylko do nich.' : 'Płyta: w paśmie są mniej niż 3 sesje, prostej nie da się dopasować.', band: { lo, hi, line: bl ? { a: bl.intercept, b: bl.slope } : null } });
    }
    return cloudScene(s.d, { ...base, caption: 'Płaszczyzna dopasowana do wszystkich sesji naraz.', plane: { a: f.plane.a, bo: f.plane.bo, bw: f.plane.bw } });
  },
  readouts: (s, env) => {
    const f = fitsOf(s.d), [lo, hi] = bandOf(env), bl = bandLine(s.d, lo, hi);
    const bo = Math.round(f.plane.bo * 100) / 100, bw = Math.round(f.plane.bw * 100) / 100, dl = Math.round(f.delta * 100) / 100;
    const out: Readout[] = [
      { label: 'nachylenie prostej (ms na 100 obiektów)', text: f2(f.simple.slope), value: f.simple.slope, tag: 'prosta', strong: true },
      { label: 'współczynnik obiektów (płaszczyzna)', text: f2(f.plane.bo), value: f.plane.bo, tag: 'plaszczyzna', strong: true },
      { label: 'współczynnik sprzętu (płaszczyzna, ms na tys. pkt)', text: f2(f.plane.bw), value: f.plane.bw, tag: 'plaszczyzna' },
      { label: `rachunek z kroku ${stepNo('znak')}`, text: `${f2(bo)} + (${f2(bw)}) × ${dl < 0 && f2(dl) !== '0,00' ? `(${f2(dl)})` : f2(dl)} = ${f2(bo + bw * dl)}` },
      { label: 'korelacja obiekty–sprzęt', text: f2(f.corr), value: f.corr },
      { label: 'R² prostej', text: f2(f.simple.r2), value: f.simple.r2 },
      { label: 'R² płaszczyzny', text: f2(f.plane.r2), value: f.plane.r2 },
      { label: 'przekrój', text: bl ? `${fmtCount(bl.n, 'sesja', 'sesje', 'sesji')}, nachylenie ${fmtSigned(bl.slope, 2)}` : 'za mało sesji w paśmie' },
      { label: 'prawda generatora (tylko w symulacji)', text: `płaszczyzna ${fmtNum(genIntercept(s.g), 2)} ${s.g.bObj < 0 ? '−' : '+'} ${fmtNum(Math.abs(s.g.bObj), 2)} × obiekty ${s.g.bHw < 0 ? '−' : '+'} ${fmtNum(Math.abs(s.g.bHw), 2)} × wynik; prosta ${f2(truthSimple(s.g))}` },
    ];
    if (s.d.clipped > 0) out.push({ label: 'przycięte wartości', text: `${fmtInt(s.d.clipped)} (ujemne obiekty → 0, czas klatki poniżej 1 ms → 1 ms)` });
    return out;
  },
  intro: `Zacznij od ustawień domyślnych i przełączaj model: prosta, płaszczyzna, przekrój. Potem ustaw związek obiektów ze sprzętem na 0 i liczbę sesji na ${fmtInt(N_MAX)}: obiekty przestają zależeć od sprzętu, a nachylenie prostej zbliża się do współczynnika płaszczyzny. Resztę różnicy robi przypadkowy związek obiektów ze sprzętem w tej próbie — widać go w rachunku z kroku ${stepNo('znak')}. Widok zmienisz przełącznikiem albo obracając scenę.`,
};
