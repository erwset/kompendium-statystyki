import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import {
  AA_OFFLINE, AA_ZERO, DAYS, LEVEL, LONG_EFFECT, DEFAULT_WORLD, DEPLOY, HAC_LAG, ITS, ITS_PLAIN, LONG, LONG_DAYS, LONG_FLAT, LONG_SLOPE, MEAN_SINCE, NO_CHANGE, OBSERVED,
  POST_MEAN, PRE_MEAN, STREAM_AA, STREAM_SERIES, TREND_STOP, aaChunk, drawWorld, fastIts, lineSe, mainBand, rnd, type AaCount, type FastFit, type World,
} from './model';
import { F_TRAP, LESSON_DOMAIN, LOOK0, chartScene, domainOf, type ChartData } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2), f4 = (x: number): string => fmtFixed(x, 4);
const TOP = { ...LOOK0, preOp: 1, postOp: 1, extReveal: 1, bandOp: 1, rungOp: 1 };
const mean = (xs: ArrayLike<number>, a: number, b: number): number => { let s = 0; for (let i = a; i < b; i++) s += xs[i]; return s / (b - a); };

// ── pułapka 1: rytm „się uśredni” ──
const R_LVL = rnd(ITS.levelChange.estimate, 2), R_SC = rnd(ITS.slopeChange.estimate, 4), R_AVG = rnd(R_LVL + R_SC * MEAN_SINCE, 2);
const P_LVL = rnd(ITS_PLAIN.levelChange.estimate, 2), P_SC = rnd(ITS_PLAIN.slopeChange.estimate, 4), P_AVG = rnd(P_LVL + P_SC * MEAN_SINCE, 2);
const BASE: ChartData = { y: OBSERVED, deploy: DEPLOY, domain: LESSON_DOMAIN, fitted: ITS.fitted, cf: ITS.counterfactual, bandHalf: mainBand('brak'), resid: ITS.fit.residuals, r: ITS.residualLag1, noChange: NO_CHANGE, jumps: [], actual: ITS.levelChange.estimate, pre: PRE_MEAN, post: POST_MEAN };
const PLAIN: ChartData = { ...BASE, fitted: ITS_PLAIN.fitted, cf: ITS_PLAIN.counterfactual, bandHalf: Array.from({ length: DAYS }, (_, t) => 2 * lineSe(ITS_PLAIN.fit.covariance, t, false)) };
const rhythmDemo: Demo<{ rytm: boolean }> = {
  params: [{ id: 'rytm', label: 'rytm w modelu', kind: 'toggle', default: true }],
  init: (env) => ({ rytm: env.params.rytm !== false }),
  view: (s) => chartScene(F_TRAP, s.rytm ? BASE : PLAIN, TOP, { caption: s.rytm ? 'Linia z poprawkami dni tygodnia.' : 'Linia bez rytmu: prosta przez ząbki weekendów.' }),
  readouts: (s) => {
    const [l, c, a] = s.rytm ? [R_LVL, R_SC, R_AVG] : [P_LVL, P_SC, P_AVG];
    return [
      { label: 'skok poziomu', text: `${f2(l)} ms`, value: l, strong: true },
      { label: 'zmiana nachylenia', text: `${f4(c)} ms/dzień`, value: c },
      { label: 'średni efekt', text: `${f2(a)} ms`, value: a },
    ];
  },
};

// ── pułapka 2: „przedział policzył program” ──
interface AaState { world: World; fit: FastFit; aa: AaCount | null; phi: number }
export const TRAP_RUNS = 1000;
const NULL_CFG = (phi: number) => ({ ...DEFAULT_WORLD, step: 0, phi });
const OPTS = { season: true, slope: true };
const ADJ_ROWS: Array<[keyof Omit<AaCount, 'runs'>, string]> = [['brak', 'zwykły błąd'], ['nw', `Newey–West (${HAC_LAG})`], ['r', 'poprawka z r']];
const aaDemo: Demo<AaState> = {
  params: [{ id: 'phi', label: 'pamięć szumu', kind: 'slider', default: DEFAULT_WORLD.phi, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) }],
  init: (env: Env) => {
    const phi = Number(env.params.phi), world = drawWorld(NULL_CFG(phi), env.rng(STREAM_SERIES));
    return { world, fit: fastIts(world.y, world.deploy, OPTS), aa: null, phi };
  },
  view: (s) => {
    const w = s.world, f = s.fit;
    const domain = domainOf(w.y, Array.from(f.cf, (v, t) => v + f.bandHalf[t]).slice(w.deploy), Array.from(f.cf, (v, t) => v - f.bandHalf[t]).slice(w.deploy));
    return chartScene(F_TRAP, { y: w.y, deploy: w.deploy, domain, fitted: f.fitted, cf: f.cf, bandHalf: f.bandHalf, resid: f.resid, r: f.r, noChange: null, jumps: [], actual: f.level, pre: mean(w.y, 0, w.deploy), post: mean(w.y, w.deploy, w.y.length) }, TOP, {
      caption: 'Jeden szereg bez żadnego skoku. Każdy skok, który model tu znajdzie, jest fałszywym alarmem.',
      overlay: s.aa ? { kind: 'table', id: 'alarmy', placement: 'corner', title: `${fmtInt(s.aa.runs)} szeregów bez skoku`, columns: ['przedział bez zera'], rows: ADJ_ROWS.map(([k, name]) => ({ header: name, cells: [{ text: fmtPct(s.aa![k] / Math.max(1, s.aa!.runs)) }] })) } : null,
    });
  },
  readouts: (s) => {
    const out: Readout[] = [{ label: 'skok w tym szeregu (prawda: 0)', text: `${f2(s.fit.level)} ms`, value: s.fit.level }];
    if (s.aa) for (const [k, name] of ADJ_ROWS) out.push({ label: `fałszywe alarmy: ${name}`, text: `ok. ${fmtPct(s.aa[k] / s.aa.runs)}` });
    return out;
  },
  actions: [{
    id: 'aa', label: `${fmtInt(TRAP_RUNS)} szeregów bez skoku`,
    run: function* (s, env) {
      const r = env.rng(STREAM_AA);
      let acc = AA_ZERO;
      while (acc.runs < TRAP_RUNS) { acc = aaChunk(NULL_CFG(s.phi), OPTS, r, 100, acc); if (acc.runs < TRAP_RUNS) yield { ...s, aa: acc }; }
      return { ...s, aa: acc };
    },
    progress: (s) => (s.aa ? s.aa.runs / TRAP_RUNS : 0),
  }],
};

// ── pułapka 3: przedłużenie na kwartał ──
const L_SE35 = rnd(LONG_SLOPE.bandHalf[DEPLOY] / 2, 2), L_SE_END = rnd(LONG_SLOPE.bandHalf[LONG_DAYS - 1] / 2, 2);
const LF_SE35 = rnd(LONG_FLAT.bandHalf[DEPLOY] / 2, 2), LF_SE_END = rnd(LONG_FLAT.bandHalf[LONG_DAYS - 1] / 2, 2);
export const LONG_NUMBERS = { flat: rnd(LONG_FLAT.level, 2), slopeAvg: rnd(LONG_SLOPE.avg, 2), se35: L_SE35, seEnd: L_SE_END };
const longDemo: Demo<{ slope: boolean }> = {
  params: [{ id: 'nachyl', label: 'zmiana nachylenia w modelu', kind: 'toggle', default: false }],
  init: (env) => ({ slope: env.params.nachyl === true }),
  view: (s) => {
    const f = s.slope ? LONG_SLOPE : LONG_FLAT;
    const domain = domainOf(LONG.y, LONG.noChange, Array.from(f.cf, (v, t) => v + f.bandHalf[t]).slice(DEPLOY), Array.from(f.cf, (v, t) => v - f.bandHalf[t]).slice(DEPLOY));
    return chartScene(F_TRAP, { y: LONG.y, deploy: DEPLOY, domain, fitted: f.fitted, cf: f.cf, bandHalf: f.bandHalf, resid: f.resid, r: f.r, noChange: LONG.noChange, jumps: [], actual: f.level, pre: mean(LONG.y, 0, DEPLOY), post: mean(LONG.y, DEPLOY, LONG_DAYS) },
      { ...TOP, truthOp: 1 }, { caption: `Szereg ${fmtInt(LONG_DAYS)} dni; trend kończy się w dniu ${TREND_STOP}. Szara przerywana: prawda z generatora (tylko w symulacji). Szereg jest stały, ziarno go nie zmienia.` });
  },
  readouts: (s) => {
    const f = s.slope ? LONG_SLOPE : LONG_FLAT;
    return [
      { label: `średni efekt z modelu (prawda: ${f2(LONG_EFFECT)})`, text: `${f2(f.avg)} ms`, value: f.avg, strong: true },
      { label: `błąd linii w dniu ${DEPLOY}`, text: `${f2(f.bandHalf[DEPLOY] / 2)} ms`, value: f.bandHalf[DEPLOY] / 2 },
      { label: `błąd linii w dniu ${LONG_DAYS - 1}`, text: `${f2(f.bandHalf[LONG_DAYS - 1] / 2)} ms`, value: f.bandHalf[LONG_DAYS - 1] / 2 },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'rytm-sie-usredni', title: 'Rytm „się uśredni”',
    claim: '„Rytm tygodnia się uśredni — po co go modelować.”',
    body: `Kusi, bo średnia z pełnych tygodni rzeczywiście gubi rytm (lekcja 10.8). Ale linia z nachyleniem patrzy, gdzie w okresie leżą wysokie dni: weekend na samym końcu okresu „po” ciągnie koniec linii w górę. Bez rytmu w modelu skok zmienia się z ${f2(R_LVL)} na ${f2(P_LVL)} ms, zmiana nachylenia z ${f4(R_SC)} na ${f4(P_SC)} ms na dzień, a średni efekt z ${f2(R_AVG)} na ${f2(P_AVG)} ms.`,
    watch: 'Wyłącz „rytm w modelu”: linia „po” przekrzywia się w górę, a skok w dniu wdrożenia rośnie.',
    demo: rhythmDemo,
    fix: { lessonId: '10.1', text: 'Składniki szeregu: trend i rytm' },
  },
  {
    id: 'program-policzyl', title: 'Przedział „z programu”',
    claim: '„Przedział policzył program, więc jest dokładny.”',
    body: `Kusi, bo liczby mają trzy miejsca po przecinku. Ale zwykły błąd regresji zakłada, że dni są niezależne. W symulacji offline (${fmtInt(AA_OFFLINE.runs)} szeregów po ${fmtInt(DAYS)} dni bez żadnego skoku, pamięć szumu ${fmtFixed(AA_OFFLINE.phi, 1)}) przedział 95% nie obejmował zera: przy zwykłym błędzie w ok. ${fmtPct(AA_OFFLINE.brak)} szeregów, przy błędach Neweya–Westa w ok. ${fmtPct(AA_OFFLINE.nw)} (przy tak krótkim szeregu poprawiają mało), przy poprawce z r w ok. ${fmtPct(AA_OFFLINE.r)}. Obiecane jest ${fmtPct(1 - LEVEL)}. Poprawka pomaga, ale test fałszywej daty i [[test a/a|test A/A]] na własnej historii są obowiązkowe.`,
    watch: `Kliknij „${fmtInt(TRAP_RUNS)} szeregów bez skoku”, potem ustaw pamięć szumu na 0 i powtórz: bez pamięci zwykły błąd daje około ${fmtPct(AA_OFFLINE.brakPhi0)} fałszywych alarmów (tyle, ile obiecuje).`,
    demo: aaDemo,
    fix: { lessonId: '11.14', text: 'Sprawdziany wiarygodności' },
  },
  {
    id: 'kwartal', title: 'Linia przedłużona na kwartał',
    claim: '„Przedłużę linię na kwartał i zobaczę efekt długoterminowy.”',
    body: `Kusi, bo więcej dni „po” to więcej danych. Ale im dalej od wdrożenia, tym więcej wyniku pochodzi z założenia, że trend trwałby dalej. W pokazie szereg ma ${fmtInt(LONG_DAYS)} dni, trend kończy się w dniu ${TREND_STOP}, a prawdziwy efekt jest stały: ${f2(LONG_EFFECT)} ms. Model bez zmiany nachylenia daje skok ${f2(LONG_NUMBERS.flat)} ms, a model ze zmianą nachylenia mówi, że „efekt słabnie”, średnio do ${f2(LONG_NUMBERS.slopeAvg)} ms. W tym modelu nachylenie liczy się tylko z dni przed wdrożeniem, więc błąd przedłużonej linii rośnie z odległością: w dniu ${LONG_DAYS - 1} to ${f2(L_SE_END)} ms, a w dniu ${DEPLOY} ${f2(L_SE35)} ms, ${krotnie(L_SE_END / L_SE35)} więcej. Model bez zmiany nachylenia ma węższy pas (błąd w dniu ${DEPLOY} ${f2(LF_SE35)} ms, w dniu ${LONG_DAYS - 1} ${f2(LF_SE_END)} ms), bo liczy nachylenie ze wszystkich ${fmtInt(LONG_DAYS)} dni, ale jego przedłużona linia po dniu ${TREND_STOP} dalej biegnie z trendem, którego już nie ma.`,
    watch: `Porównaj przedłużoną linię z szarą przerywaną prawdą: po dniu ${TREND_STOP} rozjeżdżają się coraz bardziej. Włącz „zmiana nachylenia w modelu” i patrz na średni efekt.`,
    demo: longDemo,
    fix: { lessonId: '11.8', text: 'Grupa porównawcza zamiast założenia o trendzie' },
  },
];
