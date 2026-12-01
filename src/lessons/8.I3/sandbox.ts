/**
 * Lekcja 8.I3 — piaskownica: kohorta z generatora (przy ustawieniach domyślnych ta sama co w krokach), model Coxa
 * z jedną albo dwiema cechami, krzywe, mnożniki, przeliczenie ilorazu na odsetki w dniu 7 i 14.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  BUILD_A, BUILD_B, DAY, DAY2, DEFAULT_SETUP, FADE_DAY, FADE_LATE, HR_BUILD, STREAM_COHORT,
  buildLogRank, drawRaw, fitModel, hasBothHardware, kmAt, observe, powerOf, shownRow, subset, type Cohort, type Fit, type Setup, type ShownRow,
} from './model';
import { forestRow, fourCurves, mainScene, modelTable } from './scene';

interface Box {
  cohort: Cohort;
  both: Fit | null;
  one: Fit;
  setup: Setup;
  model: 'both' | 'build';
}
const hr2 = (x: number): string => fmtFixed(x, 2);
const ci = (h: ShownRow): string => `${hr2(h.lower)}–${hr2(h.upper)}`;
const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);
const finite = (f: Fit | null): f is Fit => f !== null && f.coef.every((x) => Number.isFinite(x));

function setupOf(env: Env): Setup {
  const p = env.params;
  return { n: Number(p.n), hrWeak: Number(p.hrWeak), hrBuild: Number(p.hrBuild), shareA: Number(p.shareA), shareB: Number(p.shareB), fade: Number(p.fade) === 1 };
}

export const sandbox: Demo<Box> = {
  params: [
    { id: 'hrWeak', label: 'prawdziwy iloraz słabego sprzętu', kind: 'slider', default: DEFAULT_SETUP.hrWeak, min: 1, max: 4, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}`, help: '1 — sprzęt nie zmienia ryzyka odejścia.' },
    { id: 'hrBuild', label: `prawdziwy iloraz buildu ${BUILD_B}`, kind: 'slider', default: DEFAULT_SETUP.hrBuild, min: 0.4, max: 1.5, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}`, help: 'Poniżej 1 samouczek zmniejsza ryzyko odejścia.' },
    { id: 'shareA', label: `udział słabego sprzętu w ${BUILD_A}`, kind: 'slider', default: DEFAULT_SETUP.shareA, min: 0, max: 0.8, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'shareB', label: `udział słabego sprzętu w ${BUILD_B}`, kind: 'slider', default: DEFAULT_SETUP.shareB, min: 0, max: 0.8, step: 0.01, format: (v) => fmtPct(v) },
    { id: 'n', label: 'liczba graczy', kind: 'slider', default: DEFAULT_SETUP.n, min: 100, max: 2000, step: 100, format: (v) => fmtInt(v) },
    { id: 'fade', label: `wpływ samouczka zanika po ${fmtInt(FADE_DAY)} dniach`, kind: 'toggle', default: false, help: `Ryzyko w ${BUILD_B} mnożone przez „iloraz buildu” tylko przez pierwszy tydzień, potem × ${fmtFixed(FADE_LATE, 1)}: ryzyka przestają być proporcjonalne.` },
    { id: 'model', label: 'model', kind: 'choice', default: 'both', options: [{ value: 'both', label: 'build + sprzęt' }, { value: 'build', label: 'tylko build' }] },
  ],
  init: (env) => {
    const setup = setupOf(env);
    const cohort = observe(drawRaw(env.rng(STREAM_COHORT), setup), setup);
    return { cohort, both: hasBothHardware(cohort) ? fitModel(cohort, true) : null, one: fitModel(cohort, false), setup, model: env.params.model === 'build' ? 'build' : 'both' };
  },
  view: (s): SceneSpec => {
    const useBoth = s.model === 'both' && finite(s.both);
    const oneOk = finite(s.one);
    const w = useBoth ? shownRow(s.both!, 0) : null;
    const b = useBoth ? shownRow(s.both!, 1) : null;
    const o = oneOk ? shownRow(s.one, 0) : null;
    const rows = [
      w ? forestRow('f-sprzet', 'słaby sprzęt', w, false, 1, 'hr-sprzet') : null,
      b ? forestRow('f-build', `build ${BUILD_B} (ze sprzętem)`, b, false, 1, 'hr-build') : null,
      o ? forestRow('f-build1', 'tylko build (bez sprzętu)', o, true, 1, 'hr-build1') : null,
    ];
    const neutral: ShownRow = { coef: 0, se: 0, hr: 1, lowArg: 0, highArg: 0, lower: 1, upper: 1, p: 1 };
    const hiddenRow = (key: string, label: string, tag: string, one: boolean) => forestRow(key, label, neutral, one, 0, tag);
    const table = [
      w ? { header: 'słaby sprzęt', shown: w, tag: 'sprzet' } : null,
      b ? { header: `build ${BUILD_B}`, shown: b, tag: 'build' } : null,
      o ? { header: 'tylko build', shown: o, tag: 'build1' } : null,
    ].filter((r): r is NonNullable<typeof r> => r !== null);
    return mainScene({
      curves: fourCurves(s.cohort), four: true, cohort: s.cohort,
      rows: [rows[0] ?? hiddenRow('f-sprzet', 'słaby sprzęt', 'hr-sprzet', false), rows[1] ?? hiddenRow('f-build', `build ${BUILD_B} (ze sprzętem)`, 'hr-build', false), rows[2] ?? hiddenRow('f-build1', 'tylko build (bez sprzętu)', 'hr-build1', true)],
      ...(table.length > 0 ? { overlay: modelTable(table) } : {}),
      caption: `Prawdziwe mnożniki ryzyka: słaby sprzęt × ${fmtFixed(s.setup.hrWeak, 1)}, build ${BUILD_B} × ${fmtFixed(s.setup.hrBuild, 1)}${s.setup.fade ? ` przez pierwsze ${fmtInt(FADE_DAY)} dni, potem × ${fmtFixed(FADE_LATE, 1)}` : ''}. Kropki to wynik modelu, odcinki — przedziały 95%.`,
    });
  },
  readouts: (s) => {
    const out: Readout[] = [];
    const both = s.model === 'both' && finite(s.both) ? s.both : null;
    if (both) {
      const [w, b] = [shownRow(both, 0), shownRow(both, 1)];
      out.push(
        { label: 'iloraz słabego sprzętu (model)', text: `${hr2(w.hr)} (${ci(w)}), ${pEq(w.p)}`, strong: true },
        { label: `iloraz buildu ${BUILD_B} (build + sprzęt)`, text: `${hr2(b.hr)} (${ci(b)}), ${pEq(b.p)}`, strong: true },
      );
    }
    if (finite(s.one)) {
      const o = shownRow(s.one, 0);
      out.push({ label: `iloraz buildu ${BUILD_B} (tylko build)`, text: `${hr2(o.hr)} (${ci(o)}), ${pEq(o.p)}` });
    }
    out.push({ label: 'log-rank buildów (bez sprzętu)', text: pEq(buildLogRank(s.cohort).p) });
    if (!both && s.model === 'both') out.push({ label: 'model z dwiema cechami', text: 'wszyscy gracze mają ten sam sprzęt albo model się nie zbiegł; pokazany jest model z samym buildem' });
    if (both) {
      const strong = subset(s.cohort, (bb, ww) => bb === 0 && ww === 0);
      const hr = shownRow(both, 0).hr;
      for (const day of [DAY, DAY2]) {
        const ref = kmAt(strong, day);
        const p = powerOf(ref, hr);
        out.push({ label: `po ${fmtInt(day)} dniach: słaby sprzęt z ilorazu`, text: `${fmtFixed(p.s, 2)} do potęgi ${hr2(p.hr)} = ${fmtFixed(p.value, 2)} (${fmtPct(p.value)}; mocniejszy sprzęt ${fmtPct(p.s)})` });
      }
    }
    return out;
  },
  intro: `Ustawienia domyślne dają kohortę z kroków. Zmień „udział słabego sprzętu w ${BUILD_A}” albo „w ${BUILD_B}” i porównaj dwa wiersze buildu: model „tylko build” myli się, gdy kohorty różnią się sprzętem, a „build + sprzęt” trafia w prawdziwy mnożnik (domyślnie × ${fmtFixed(HR_BUILD, 1)}). Przełącznik „wpływ samouczka zanika po ${fmtInt(FADE_DAY)} dniach” łamie założenie proporcjonalnych ryzyk. Przy 100 graczach przedziały są szerokie, przy 2 000 wąskie.`,
};
