/**
 * Lekcja 6.12 — piaskownica: przekonanie wstępne (średnia, wirtualne sesje), prawdziwy odsetek nowego buildu,
 * liczba sesji, próg, poziom przedziału; dane „jak w lekcji” (awarie = odsetek × sesje) albo losowane.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import { DATA_RATE, N, OLD, STRONG_V, STREAM_SANDBOX, crashesAt, priorOf, roundTo, summarize, wilson, type Prior, type Summary } from './model';
import { CAM, SINGLE, TAPE, awarii, betaText, ch3, chartActors, legendLabels, pct2, rangeText, scaleFor, sesji } from './scene';

const VIRT = [2, 5, 10, 20, 50, 100, 200, 400, 1000, 2000];
const NS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const LEVELS = ['0.8', '0.9', '0.95'];

export interface SandboxState {
  pmean: number;
  virt: number;
  truth: number;
  n: number;
  thr: number;
  level: number;
  random: boolean;
  /** Awarie w danych. */
  k: number;
}

const snap = (v: unknown, lo: number, hi: number, step: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? roundTo(Math.min(hi, Math.max(lo, Math.round(v / step) * step)), 4) : fallback;
const pick = (v: unknown, values: readonly number[], fallback: number): number => (typeof v === 'number' && values.includes(v) ? v : fallback);
/** a, b z trzema miejscami (średnia co 0,5% × wirtualne sesje daje najwyżej trzy). */
const f3 = (x: number): string => fmtNum(x, 3);
const pctStep = (v: number): string => fmtPct(v, Math.round(v * 1000) % 10 === 0 ? 0 : 1);

function init(env: Env): SandboxState {
  const pmean = snap(env.params.pmean, 0.005, 0.3, 0.005, OLD);
  const virt = pick(env.params.virt, VIRT, STRONG_V);
  const truth = snap(env.params.truth, 0, 0.2, 0.005, DATA_RATE);
  const n = pick(env.params.n, NS, N);
  const thr = snap(env.params.thr, 0, 0.2, 0.005, OLD);
  const level = LEVELS.includes(String(env.params.level)) ? Number(env.params.level) : 0.95;
  const random = env.params.dane === 'los';
  const k = random ? sampleBinomial(env.rng(STREAM_SANDBOX), n, truth) : crashesAt(n, truth);
  return { pmean, virt, truth, n, thr, level, random, k };
}

const priorFor = (s: SandboxState): Prior => priorOf(s.pmean, s.virt);
const sumCache = new WeakMap<SandboxState, Summary>();
function sumOf(s: SandboxState): Summary {
  let r = sumCache.get(s);
  if (!r) sumCache.set(s, (r = summarize(priorFor(s), s.k, s.n, s.thr, s.level)));
  return r;
}

function view(s: SandboxState): SceneSpec {
  const r = sumOf(s);
  const w = wilson(s.k, s.n, s.level);
  const c = chartActors({
    id: 'g',
    y0: SINGLE.y0,
    h: SINGLE.h,
    yMax: scaleFor(r.post, r.prior),
    prior: r.prior,
    post: r.post,
    threshold: s.thr,
    fill: true,
    chanceText: `szansa > ${pctStep(s.thr)}: ${ch3(r.chance)}`,
    ci: r.ci,
    ciText: `przedział wiarygodności ${fmtPct(s.level)}: ${rangeText(r.ci)}`,
    wilson: w,
    wilsonText: `przedział ufności Wilsona: ${rangeText(w)}`,
    xLabels: true,
    yTitle: 'gęstość',
    under: true,
  });
  const head = `dane ${s.random ? 'losowane' : 'bez losowania'}: ${awarii(s.k)} w ${fmtInt(s.n)} ${s.n === 1 ? 'sesji' : 'sesjach'}`;
  return {
    camera: CAM,
    actors: [
      ...c.actors,
      {
        kind: 'labels',
        id: 'etykiety',
        items: [
          { key: 'dane', pos: [-10.6, TAPE.title, 0], text: head, style: 'title', anchor: 'left', keepLit: true },
          { key: 'wstepne', pos: [-10.6, TAPE.rowA, 0], text: `przekonanie wstępne ${betaText(r.prior)} → zaktualizowane ${betaText(r.post)}`, anchor: 'left' },
          ...legendLabels(true, true),
          ...c.labels,
        ],
      },
    ],
    caption: 'Szara przerywana: przekonanie wstępne; pomarańczowa: zaktualizowane; pole na prawo od progu: szansa przekroczenia. Pod osią: przedział wiarygodności i przedział Wilsona.',
  };
}

function formulas(s: SandboxState): LiveFormula[] {
  const p = priorFor(s);
  const total = s.virt + s.n;
  return [
    {
      result: { label: 'średnia przekonania zaktualizowanego', value: roundTo((p.a + s.k) / total, 4), text: pct2((p.a + s.k) / total), tag: 'zaktualizowane' },
      expr: [
        '(',
        { label: 'wirtualne awarie', value: p.a, text: f3(p.a), tag: 'wstepne' },
        '+',
        { label: 'awarie', value: s.k, text: fmtInt(s.k) },
        ')',
        '/',
        '(',
        { label: 'wirtualne sesje', value: s.virt, text: fmtInt(s.virt), tag: 'wstepne' },
        '+',
        { label: 'sesje', value: s.n, text: fmtInt(s.n) },
        ')',
      ],
      note: `To średnia ważona. Przekonanie wstępne mówi ${pctStep(s.pmean)}, a za nim ${verbFor(s.virt, 'stoi', 'stoją', 'stoi')} ${fmtCount(s.virt, 'wirtualna sesja', 'wirtualne sesje', 'wirtualnych sesji')}; dane mówią ${pct2(s.k / s.n)}, a za nimi ${verbFor(s.n, 'stoi', 'stoją', 'stoi')} ${sesji(s.n)}.`,
    },
  ];
}

function readouts(s: SandboxState): Readout[] {
  const r = sumOf(s);
  const w = wilson(s.k, s.n, s.level);
  return [
    { label: 'a, b przed', text: `${f3(r.prior.a)}; ${f3(r.prior.b)}`, tag: 'wstepne' },
    { label: 'a, b po', text: `${f3(r.post.a)}; ${f3(r.post.b)}`, tag: 'zaktualizowane' },
    { label: `szansa, że odsetek > ${pctStep(s.thr)}`, text: ch3(r.chance), value: roundTo(r.chance, 3), tag: 'pole', strong: true },
    { label: `przedział wiarygodności ${fmtPct(s.level)}`, text: rangeText(r.ci), tag: 'przedzial' },
    { label: `przedział Wilsona ${fmtPct(s.level)}`, text: rangeText(w), tag: 'wilson' },
    { label: 'odsetek w danych', text: fmtPct(s.k / s.n, 2), value: roundTo(s.k / s.n, 4) },
  ];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'pmean', label: 'Średnia przekonania wstępnego', kind: 'slider', default: OLD, min: 0.005, max: 0.3, step: 0.005, format: (v) => pctStep(v) },
    { id: 'virt', label: 'Wirtualne sesje', kind: 'slider', default: STRONG_V, min: VIRT[0], max: VIRT[VIRT.length - 1], values: VIRT, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'truth', label: 'Prawdziwy odsetek nowego buildu', kind: 'slider', default: DATA_RATE, min: 0, max: 0.2, step: 0.005, format: (v) => pctStep(v) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N, min: NS[0], max: NS[NS.length - 1], values: NS, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'thr', label: 'Próg', kind: 'slider', default: OLD, min: 0, max: 0.2, step: 0.005, format: (v) => pctStep(v) },
    {
      id: 'level',
      label: 'Poziom przedziału',
      kind: 'choice',
      default: '0.95',
      options: LEVELS.map((l) => ({ value: l, label: fmtPct(Number(l)) })),
    },
    {
      id: 'dane',
      label: 'Dane',
      kind: 'choice',
      default: 'lekcja',
      options: [
        { value: 'lekcja', label: 'jak w lekcji: awarie = odsetek × sesje, bez losowania' },
        { value: 'los', label: 'losowane z prawdziwego odsetka (ziarno)' },
      ],
    },
  ],
  intro: `Zacznij od ustawień lekcji: ${fmtInt(STRONG_V)} wirtualnych sesji z ${fmtPct(OLD)}, ${sesji(N)} z ${fmtPct(DATA_RATE)}. Zmniejsz wirtualne sesje do ${fmtInt(VIRT[0])} i patrz, jak pomarańczowa krzywa idzie w stronę danych. Potem włącz dane losowane i zmieniaj ziarno: przy małej liczbie sesji wynik skacze, przy dużej — prawie nie.`,
  init,
  view,
  formulas,
  readouts,
};

/** Do testów. */
export const _test = { init, sumOf };
