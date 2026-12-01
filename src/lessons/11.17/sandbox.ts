import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Demo, Env, LabelItem, LiveFormula, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { CHECKS, PRIOR_WORK, REPEAT, RUNG_TEXT, TOTAL, layoutOf, rungOf, share, stages, type Check, type Rung, type Stage } from './model';
import { CAM, barActors, counterText, gridActors, ladderActors, pct1, shareFormula } from './scene';

interface D { slots: readonly number[]; prior: number; checks: Check[]; repeated: boolean[]; st: Stage[]; blocks: boolean; rung: Rung }
const sens = (i: number, def: number): ParamDef => ({ id: `s${i}`, label: `czułość sprawdzianu ${i}`, kind: 'slider', default: def, min: 0.5, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) });
const fa = (i: number, def: number): ParamDef => ({ id: `f${i}`, label: `fałszywe alarmy sprawdzianu ${i}`, kind: 'slider', default: def, min: 0, max: 0.8, step: 0.05, format: (v) => fmtFixed(v, 2) });

function init(env: Env): D {
  const q = env.params, k = Number(q.k), prior = Math.round((Number(q.prior) / 100) * TOTAL);
  const checks: Check[] = [], repeated: boolean[] = [];
  for (let i = 1; i <= k; i++) {
    const rep = i === 2 && q.zalezny === true;
    repeated.push(rep);
    checks.push(rep ? REPEAT : { name: `sprawdzian ${i}`, sens: Number(q[`s${i}`]), fa: Number(q[`f${i}`]) });
  }
  const blocks = q.tryb !== 'wzor';
  return { slots: layoutOf(env), prior, checks, repeated, st: stages(prior, checks, blocks), blocks, rung: rungOf(q.losowy === true, q.zastepstwo === true, q.sprawdziany === true) };
}
const stageName = (i: number): string => (i === 0 ? 'przed danymi' : `po sprawdzianie ${i}`);
const strength = (d: D, i: number): string => {
  if (d.repeated[i]) return 'powtarza sprawdzian 1, bez zmian';
  const c = d.checks[i];
  return c.fa > 0 ? fmtFixed(c.sens / c.fa, 1) : 'nieskończona (0 fałszywych alarmów)';
};

function view(d: D): SceneSpec {
  const last = d.st[d.st.length - 1], shares = d.st.map(share);
  const list: LabelItem[] = shares.map((p, i) => ({
    key: `e${i}`, pos: [0.6, 1.0 - i * 1.1, 0.2], anchor: 'left', style: i === shares.length - 1 ? 'value' : 'normal', color: i === shares.length - 1 ? 'orange' : undefined,
    text: `${stageName(i)}: ${pct1(p)}${i > 0 && d.repeated[i - 1] ? ' (powtórzenie)' : ''}`,
  }));
  return {
    camera: CAM,
    actors: [
      ...(d.blocks ? gridActors(d.slots, last, counterText(last), { muted: true, prior: d.prior }) : barActors(shares, d.st.map((_, i) => stageName(i)))),
      ...ladderActors([{ key: 'tu', text: 'tu', rung: d.rung }], 'szczebel według trzech pytań', 1),
      { kind: 'labels', id: 'etapy', items: [{ key: 'tytul', pos: [0.3, 2.0, 0.2], text: 'szansa, że build działa', style: 'title', anchor: 'left' }, ...list] },
    ],
    caption: d.blocks ? 'Tryb klocków: liczby zaokrąglone do całych klocków po każdym sprawdzianie.' : 'Tryb wzoru: szansa liczona dokładnie, pasek po każdym sprawdzianie.',
  };
}

function formulas(d: D): LiveFormula[] {
  const k = d.st.length - 1;
  if (d.blocks) return [shareFormula(d.st[k], `szansa po sprawdzianie ${k}`)];
  const before = share(d.st[k - 1]), c = d.checks[k - 1], after = share(d.st[k]);
  const pb = { label: 'szansa przed sprawdzianem', value: before, text: fmtFixed(before, 4), tag: 'dziala' };
  const cs = { label: 'czułość', value: c.sens, text: fmtFixed(c.sens, 2) }, cf = { label: 'odsetek fałszywych alarmów', value: c.fa, text: fmtFixed(c.fa, 2) };
  return [{ result: { label: `szansa po sprawdzianie ${k}`, value: after, text: pct1(after), tag: 'dziala' },
    expr: [pb, '×', cs, '/', '(', pb, '×', cs, '+', '(1 −', pb, ')', '×', cf, ')'] }];
}

function readouts(d: D): Readout[] {
  const out: Readout[] = d.st.slice(1).map((s, i) => ({ label: stageName(i + 1), text: pct1(share(s)), value: share(s), tag: 'dziala', strong: i === d.st.length - 2 }));
  d.checks.forEach((c, i) => out.push(d.repeated[i] || c.fa === 0
    ? { label: `siła sprawdzianu ${i + 1}`, text: strength(d, i) }
    : { label: `siła sprawdzianu ${i + 1}`, text: strength(d, i), value: c.sens / c.fa }));
  out.push({ label: 'podpowiadany szczebel', text: RUNG_TEXT[d.rung], strong: true });
  return out;
}

export const sandbox: Demo<D> = {
  params: [
    { id: 'prior', label: 'przekonanie przed danymi', kind: 'slider', default: (PRIOR_WORK / TOTAL) * 100, min: 5, max: 95, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'k', label: 'liczba sprawdzianów', kind: 'slider', default: CHECKS.length, min: 1, max: 3, step: 1, format: (v) => fmtInt(v) },
    ...CHECKS.flatMap((c, i) => [sens(i + 1, c.sens), fa(i + 1, c.fa)]),
    { id: 'zalezny', label: 'drugi powtarza pierwszy', help: 'Sprawdzian 2 przechodzi zawsze, gdy przeszedł sprawdzian 1, niezależnie od tego, czy build działa.', kind: 'toggle', default: false },
    { id: 'tryb', label: 'tryb', kind: 'choice', default: 'klocki', options: [{ value: 'klocki', label: `klocki (${fmtInt(TOTAL)})` }, { value: 'wzor', label: 'wzór' }] },
    { id: 'losowy', label: 'losowy przydział z planem z góry?', kind: 'toggle', default: false },
    { id: 'zastepstwo', label: 'zastępstwo świata bez zmiany?', kind: 'toggle', default: true },
    { id: 'sprawdziany', label: 'sprawdziany wiarygodności przeszły?', kind: 'toggle', default: true },
  ],
  init, view: (d) => view(d), formulas: (d) => formulas(d), readouts: (d) => readouts(d),
  intro: `Ustaw przekonanie przed danymi i do trzech sprawdzianów. „Siła” to czułość / odsetek fałszywych alarmów (po angielsku likelihood ratio). Przełącznik „drugi powtarza pierwszy” robi z drugiego sprawdzianu kopię pierwszego. Trzy pytania na końcu listy podpowiadają szczebel skali; ustawienia domyślne to zdanie A z kroków (${fmtCount(CHECKS.length, 'sprawdzian', 'sprawdziany', 'sprawdzianów')} jak w kroku 4).`,
};
