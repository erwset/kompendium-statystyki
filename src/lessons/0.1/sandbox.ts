/**
 * Lekcja 0.1 — piaskownica: liczba sesji n, zmiana czasu jednej sesji, widok wzoru (słowa / symbole / oba)
 * i akcja „inne sesje × 20”, która dokłada kropki-średnie obok prawdy μ.
 *
 * Sesje pochodzą z tego samego strumienia co log w krokach: przy n = 10 i bez zmiany to te same słupki;
 * większe n dokłada kolejne sesje z tej samej kolejki.
 */
import { fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, LabelItem, LiveFormula, Readout } from '../../engine/types';
import { JAM_SESSION, MU, N, OTHER_SETS, SANDBOX_N, SYM, band, jammed, logSessions, meanOf, otherSets, total, typicalSpread, xSub } from './model';
import { BAND_TXT, LABEL_X, axesActors, axisTop, barItems, chartCam, dotItems, hLine, lineLabels, ms1, ms2, ms2f, ppuOf, sesji, sesjiDop, valueLabels } from './scene';

export type FormulaView = 'slowa' | 'symbole' | 'oba';

export interface SandboxState {
  n: number;
  /** Numer zmienianej sesji (1…n). */
  sel: number;
  /** Zmiana jej czasu klatki (ms). */
  delta: number;
  view: FormulaView;
  /** Sesje z logu (przed zmianą). */
  base: number[];
  /** Inne zestawy po n sesji (po akcji). */
  sets: number[][];
}

/** Zmiana czasu wybranej sesji: suwak (ms). */
export const SANDBOX_DELTA = { min: -10, max: 40, step: 0.1 };
/** Wstęp: zmiana, którą warto wypróbować. */
const SANDBOX_TRY = 10;
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export const sandboxValues = (s: SandboxState): number[] => jammed(s.base, s.delta, s.sel);

/** Nazwy składników w trzech widokach. */
function names(v: FormulaView): { mean: string; sum: string; n: string } {
  if (v === 'slowa') return { mean: 'średnia', sum: 'suma wszystkich czasów', n: 'liczba sesji' };
  if (v === 'symbole') return { mean: SYM.xbar, sum: `Σ ${SYM.xi}`, n: 'n' };
  return { mean: `średnia (${SYM.xbar})`, sum: `suma wszystkich czasów (Σ ${SYM.xi})`, n: 'liczba sesji (n)' };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji n', kind: 'slider', default: N, min: SANDBOX_N.min, max: SANDBOX_N.max, step: 1, format: (v) => sesji(v) },
    { id: 'sesja', label: 'Sesja do zmiany', help: 'Numer sesji w logu; przy numerze większym niż n — ostatnia sesja.', kind: 'slider', default: JAM_SESSION, min: 1, max: SANDBOX_N.max, step: 1, format: (v) => `sesja ${fmtInt(v)}` },
    {
      id: 'zmiana',
      label: 'Zmiana jej czasu klatki',
      kind: 'slider',
      default: 0,
      min: SANDBOX_DELTA.min,
      max: SANDBOX_DELTA.max,
      step: SANDBOX_DELTA.step,
      format: (v) => `${fmtSigned(v, 1)} ms`,
    },
    {
      id: 'widok',
      label: 'Widok wzoru',
      kind: 'choice',
      default: 'oba',
      options: [
        { value: 'slowa', label: 'słowa' },
        { value: 'symbole', label: 'symbole' },
        { value: 'oba', label: 'oba' },
      ],
    },
  ],
  intro: `Ty ustawiasz log — scena liczy średnią. Sprawdź trzy rzeczy: o ile przesuwa się średnia, gdy jedna sesja rośnie o ${fmtInt(SANDBOX_TRY)} ms przy n = ${fmtInt(N)}, a o ile przy n = ${fmtInt(SANDBOX_N.max)}; jak daleko od μ wypadają kropki po akcji „inne sesje” przy małym i dużym n; jak ten sam wzór wygląda słowami i w symbolach.`,
  init(env) {
    const n = Math.round(Math.min(SANDBOX_N.max, Math.max(SANDBOX_N.min, num(env.params.n, N))));
    const sel = Math.min(n, Math.max(1, Math.round(num(env.params.sesja, JAM_SESSION))));
    const delta = num(env.params.zmiana, 0);
    const w = env.params.widok;
    const view: FormulaView = w === 'slowa' || w === 'symbole' ? w : 'oba';
    return { n, sel, delta, view, base: logSessions(env, n), sets: [] };
  },
  view(s) {
    const x = sandboxValues(s);
    const means = s.sets.map(meanOf);
    const top = axisTop(Math.max(...x, ...means));
    const cam = chartCam(top);
    const m = meanOf(x);
    const ppu = ppuOf(cam);
    const showAll = s.n <= 12 && ppu > 20;
    const dots = means.length > 0;
    const labels: LabelItem[] = [
      ...valueLabels(x, (i) => showAll || i === s.sel, (i) => (i === s.sel ? 'orange' : 'ink'), 1, ppu),
      ...lineLabels(
        [
          { key: 'l-srednia', text: `${SYM.xbar} = ${ms2(m)} ms`, ms: m, color: 'accent', style: 'normal', tags: ['srednia'] },
          { key: 'l-mu', text: `μ = ${fmtNum(MU, 2)} ms`, ms: MU, color: 'ink', style: 'muted', tags: ['mu'] },
        ],
        dots ? LABEL_X.dots : LABEL_X.plain,
        ppu,
      ),
    ];
    return {
      camera: cam,
      actors: [
        ...axesActors({ n: s.n, topMs: top, tick: s.view === 'slowa' ? (i) => fmtInt(i) : xSub, ppu }),
        { kind: 'blocks', id: 'slupki', shape: 'box', items: barItems(x, { color: (i) => (i === s.sel ? 'orange' : 'blue') }) },
        { kind: 'blocks', id: 'kropki', shape: 'sphere', items: dotItems(means, s.n) },
        { kind: 'lines', id: 'linie', series: [hLine('mu', MU, 'ink', { dashed: true, width: 1.8, tags: ['mu'] }), hLine('srednia', m, 'accent', { tags: ['srednia'] })] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Pomarańczowy słupek: sesja ${fmtInt(s.sel)}, którą zmieniasz. Linia ciągła: średnia z ${sesjiDop(s.n)}; przerywana: μ, prawda generatora.${dots ? ' Kropki: średnie innych zestawów.' : ''}`,
    };
  },
  formulas(s): LiveFormula[] {
    const x = sandboxValues(s);
    const T = total(x);
    const nm = names(s.view);
    return [
      {
        result: { label: nm.mean, value: T / s.n, text: ms2(T / s.n), tag: 'srednia' },
        expr: [{ label: nm.sum, value: T, text: ms1(T), tag: 'sesje' }, '/', { label: nm.n, value: s.n, text: fmtInt(s.n), tag: 'n' }],
        note:
          s.view === 'slowa'
            ? 'Przełącz widok na „symbole”: ten sam rachunek zapisany skrótami.'
            : `${SYM.xbar} = (1/n) · Σ ${SYM.xi}: dodaj wszystkie ${SYM.xi} od i = 1 do n i podziel przez n.`,
      },
    ];
  },
  readouts(s): Readout[] {
    const x = sandboxValues(s);
    const T = total(x);
    const m2 = Math.round((T / s.n) * 100) / 100;
    const out: Readout[] = [
      { label: 'liczba sesji n', text: fmtInt(s.n), value: s.n, tag: 'n' },
      { label: `Σ ${SYM.xi} (suma)`, text: `${ms1(T)} ms`, value: T, tag: 'sesje' },
      { label: `${SYM.xbar} (średnia)`, text: `${ms2(T / s.n)} ms`, value: T / s.n, tag: 'srednia', strong: true },
      { label: 'μ (prawda generatora)', text: `${fmtNum(MU, 2)} ms`, value: MU, tag: 'mu' },
      { label: `${SYM.xbar} − μ`, text: `${fmtSigned(m2 - MU, 2)} ms`, value: m2 - MU },
    ];
    const [b0, b1] = band(s.n);
    out.push({ label: `bez losowania: ${BAND_TXT} średnich z ${sesjiDop(s.n)}`, text: `${fmtNum(b0, 1)}–${fmtNum(b1, 1)} ms (typowy rozrzut ${fmtNum(typicalSpread(s.n), 2)} ms)` });
    if (s.sets.length > 0) {
      const means = s.sets.map(meanOf);
      out.push({ label: `inne zestawy (${fmtInt(means.length)}): najmniejsza / największa średnia`, text: `${ms2f(Math.min(...means))} / ${ms2f(Math.max(...means))} ms`, tag: 'inne' });
    }
    return out;
  },
  actions: [
    {
      id: 'inne',
      label: `inne sesje × ${fmtInt(OTHER_SETS)}`,
      *run(start, env) {
        const all = otherSets(env, start.n);
        for (let k = 1; k < all.length; k++) yield { ...start, sets: all.slice(0, k) };
        return { ...start, sets: all };
      },
      progress: (s) => s.sets.length / OTHER_SETS,
    },
  ],
};
