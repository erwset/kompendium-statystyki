/**
 * Lekcja 1.6 — piaskownica: trzy reguły na zestawie z lekcji albo na 1000 pomiarach z generatora,
 * z dołożonymi pomiarami „zawieszenia” (40–50 ms) i z regułami liczonymi na ms albo na logarytmach ms.
 */
import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, FormulaTerm, LiveFormula, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { FENCE_K, FRAMES, HANG_HI, HANG_LO, HANG_MAX, N_BIG, ROBUST_THR, STREAM_BIG, STREAM_SB_HANG, Z_THR, applyRules, drawFrames, drawHangs, sortOrder, type Rules } from './model';
import { SANDBOX_VIEW, boxScene, fx, num, pomiarow, yMaxFor, zDomain } from './scene';

export interface SandboxState {
  values: number[];
  lesson: boolean;
  log: boolean;
  hangs: number;
  k: number;
  zThr: number;
  rThr: number;
  rules: Rules;
}

const numParam = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export const SANDBOX_PARAMS: ParamDef[] = [
  { id: 'mnoznik', label: 'Mnożnik płotka', kind: 'slider', min: 1, max: 3, step: 0.5, default: FENCE_K, format: (v) => `${num(v)} × IQR` },
  { id: 'progZ', label: 'Próg wyniku z', kind: 'slider', min: 2, max: 4, step: 0.5, default: Z_THR, format: (v) => num(v) },
  { id: 'progR', label: 'Próg odpornego wyniku z', kind: 'slider', min: 2, max: 5, step: 0.5, default: ROBUST_THR, format: (v) => num(v) },
  {
    id: 'zawieszenia',
    label: 'Dołożone pomiary „zawieszenia”',
    help: `Każdy trwa od ${fmtInt(HANG_LO)} do ${fmtInt(HANG_HI)} ms.`,
    kind: 'slider',
    min: 0,
    max: HANG_MAX,
    step: 1,
    default: 0,
    format: (v) => pomiarow(v),
  },
  {
    id: 'zrodlo',
    label: 'Dane',
    kind: 'choice',
    default: 'lekcja',
    options: [
      { value: 'lekcja', label: `zestaw z lekcji (${pomiarow(FRAMES.length)})` },
      { value: 'generator', label: `${pomiarow(N_BIG)} z generatora` },
    ],
  },
  {
    id: 'skala',
    label: 'Reguły liczone na',
    kind: 'choice',
    default: 'liniowa',
    options: [
      { value: 'liniowa', label: 'ms (skala liniowa)' },
      { value: 'log', label: 'logarytmach ms (skala logarytmiczna)' },
    ],
  },
];

const countText = (c: number, n: number): string => `${fmtInt(c)} z ${fmtInt(n)} (${fmtPct(c / n, 1)})`;

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  intro: `Zmień mnożnik płotka i progi, dołóż pomiary „zawieszenia” albo przełącz dane na ${pomiarow(N_BIG)} z generatora. Patrz, ilu kandydatów wskazuje każda reguła i czy wynik z gubi zawieszenia, gdy jest ich kilka.`,
  init(env) {
    const lesson = env.params.zrodlo !== 'generator';
    const hangs = Math.round(numParam(env.params.zawieszenia, 0));
    const base = lesson ? [...FRAMES] : drawFrames(env.rng(STREAM_BIG), N_BIG);
    const values = [...base, ...drawHangs(env.rng(STREAM_SB_HANG), hangs)];
    const k = numParam(env.params.mnoznik, FENCE_K);
    const zThr = numParam(env.params.progZ, Z_THR);
    const rThr = numParam(env.params.progR, ROBUST_THR);
    const log = env.params.skala === 'log';
    return { values, lesson, log, hangs, k, zThr, rThr, rules: applyRules(values, { k, zThr, rThr, log }) };
  },
  view(s): SceneSpec {
    const n = s.values.length;
    const order = sortOrder(s.values);
    const places = new Array<number>(n);
    order.forEach((i, r) => (places[i] = r + 1));
    const r = s.rules;
    const where = s.log ? ' (na logarytmach)' : '';
    return boxScene(SANDBOX_VIEW, {
      values: s.values,
      keys: s.values.map((_, i) => (i < n - s.hangs ? `p${i}` : `h${i - (n - s.hangs)}`)),
      places: s.lesson ? places : null,
      rules: r,
      stage: 3,
      log: s.log,
      yMax: yMaxFor(s.values),
      rows: [
        { title: `wynik z${where} (pas: dalej niż ${num(s.zThr)} od zera)`, scores: r.z, thr: s.zThr, domain: zDomain(r.z), labelTop: 0 },
        { title: `odporny wynik z${where} (pas: dalej niż ${num(s.rThr)} od zera)`, scores: r.rz, thr: s.rThr, domain: zDomain(r.rz), labelTop: 0 },
      ],
      title: `${pomiarow(n)}: płotki ${num(s.k)} × IQR`,
      caption: 'Pomarańczowe: pomiary za płotkami (wykres) i za progiem (osie wyników z). Niebieski prostokąt: pudełko od p25 do p75.',
    });
  },
  readouts(s): Readout[] {
    const r = s.rules;
    const n = s.values.length;
    return [
      { label: 'pudełko: p25 / mediana / p75 (ms)', text: `${fx(r.q1)} / ${fx(r.med)} / ${fx(r.q3)}`, tag: 'pudelko' },
      { label: 'płotki: dolny / górny (ms)', text: `${fx(r.fenceLo)} / ${fx(r.fenceHi)}`, tag: 'plotek' },
      { label: `poza płotkami ${num(s.k)} × IQR`, text: countText(r.count.iqr, n), tag: 'poza', strong: true },
      { label: `wynik z dalej niż ${num(s.zThr)} od zera`, text: countText(r.count.z, n), tag: 'ponad-prog' },
      { label: `odporny wynik z dalej niż ${num(s.rThr)} od zera`, text: countText(r.count.robust, n), tag: 'ponad-prog' },
    ];
  },
  formulas(s): LiveFormula[] {
    if (s.log) return [];
    const r = s.rules;
    const t = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: num(value), ...(tag ? { tag } : {}) });
    const iqr = r.q3 - r.q1;
    return [
      { result: t('IQR', iqr, 'pudelko'), expr: [t('p75', r.q3, 'pudelko'), '−', t('p25', r.q1, 'pudelko')] },
      { result: t('górny płotek', r.fenceHi, 'plotek'), expr: [t('p75', r.q3, 'pudelko'), '+', t('mnożnik', s.k), '×', t('IQR', iqr, 'pudelko')] },
    ];
  },
};
