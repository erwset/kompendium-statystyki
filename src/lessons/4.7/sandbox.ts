/**
 * Lekcja 4.7 — piaskownica: wejście (suwak 0–255), maska (osiem przełączników), szerokość słowa,
 * działanie, k; przycisk „Zastosuj jeszcze raz” (np. XOR dwa razy wraca do wejścia).
 */
import { fmtCount, fmtInt } from '../../engine/format';
import type { Demo, LabelItem, ParamDef } from '../../engine/types';
import { fromBits, hammingDistance, popCount } from '../../stats/generators';
import { FLAGS, K, MAX8, SHL, W, applyOp, bitOf, hex, reversible, type Op } from './model';
import { L3, changedCols, colX, rowsScene, type Layout } from './scene';

export interface SandboxState { x: number; mask: number; w: number; op: Op; k: number; times: number }

export const SANDBOX_OPS: Array<{ value: Op; label: string; short: string }> = [
  { value: 'and', label: 'AND', short: 'AND' },
  { value: 'or', label: 'OR', short: 'OR' },
  { value: 'xor', label: 'XOR', short: 'XOR' },
  { value: 'not', label: 'NOT (odwróć lampki)', short: 'NOT' },
  { value: 'shl', label: 'przesunięcie w lewo', short: '<<' },
  { value: 'shr', label: 'przesunięcie w prawo', short: '>>' },
  { value: 'rotl', label: 'obrót w lewo', short: 'rotl' },
  { value: 'rotr', label: 'obrót w prawo', short: 'rotr' },
];
const WIDTHS = [8, 16, 32];
const KMAX = 31;
export const LS: Layout = { ...L3, xl: -7.3 };

const params: ParamDef[] = [
  { id: 'x', label: 'Wejście (wartość)', kind: 'slider', default: FLAGS, min: 0, max: MAX8, step: 1, format: (v) => fmtInt(v) },
  ...Array.from({ length: W }, (_, i): ParamDef => {
    const no = W - 1 - i;
    return { id: `m${no}`, label: `Maska: lampka ${no}`, kind: 'toggle', default: bitOf(SHL, no) === 1 };
  }),
  { id: 'w', label: 'Szerokość słowa', kind: 'choice', default: '8', options: WIDTHS.map((w) => ({ value: String(w), label: fmtCount(w, 'lampka', 'lampki', 'lampek') })) },
  { id: 'op', label: 'Działanie', kind: 'choice', default: 'xor', options: SANDBOX_OPS.map((o) => ({ value: o.value, label: o.label })) },
  { id: 'k', label: 'k (o ile pozycji)', kind: 'slider', default: K, min: 0, max: KMAX, step: 1, format: (v) => fmtInt(v) },
];

const unary = (op: Op): boolean => op !== 'and' && op !== 'or' && op !== 'xor';
const shiftLike = (op: Op): boolean => op === 'shl' || op === 'shr' || op === 'rotl' || op === 'rotr';
const opShort = (op: Op, k: number): string => (shiftLike(op) ? `${SANDBOX_OPS.find((o) => o.value === op)!.short} ${k}` : SANDBOX_OPS.find((o) => o.value === op)!.short);

export function sandboxResult(s: SandboxState): number {
  let v = s.x;
  for (let i = 0; i < s.times; i++) v = applyOp(s.op, v, s.mask, s.k, s.w);
  return v;
}

export function undoText(op: Op, mask: number, k: number, w: number): string {
  const ok = reversible(op, mask, k, w);
  switch (op) {
    case 'and': return ok ? 'tak: maska ma zapalone wszystkie lampki, AND niczego nie zmienia' : 'nie: lampki zgaszone przez maskę giną';
    case 'or': return ok ? 'tak: pusta maska niczego nie zmienia' : 'nie: nie wiadomo, czy lampki zapalone przez maskę świeciły wcześniej';
    case 'xor': return 'tak: ten sam XOR jeszcze raz';
    case 'not': return 'tak: NOT jeszcze raz';
    case 'shl':
    case 'shr': return ok ? 'tak: przesunięcie o 0 niczego nie zmienia' : 'nie: lampki za brzegiem słowa giną';
    case 'rotl': return `tak: obrót w prawo o ${fmtInt(k)}`;
    case 'rotr': return `tak: obrót w lewo o ${fmtInt(k)}`;
  }
}

export const sandbox: Demo<SandboxState> = {
  params,
  init: (env) => {
    const w = WIDTHS.includes(Number(env.params.w)) ? Number(env.params.w) : W;
    const op = (SANDBOX_OPS.some((o) => o.value === env.params.op) ? env.params.op : 'xor') as Op;
    const mask = fromBits(Array.from({ length: W }, (_, i) => (env.params[`m${W - 1 - i}`] ? 1 : 0)));
    const k = Math.min(w - 1, Math.max(0, Math.round(Number(env.params.k))));
    return { x: Math.round(Number(env.params.x)), mask, w, op, k, times: 1 };
  },
  view: (s) => {
    const r = sandboxResult(s);
    const notes: LabelItem[] = [];
    if (s.w > W) {
      for (const b of [s.w - 1, ...[24, 16, 8, 0].filter((b) => b < s.w - 1)]) {
        notes.push({ key: `nr${b}`, pos: [colX(s.w - 1 - b, s.w, LS), LS.ys[2] - 0.75, 0], text: String(b), style: 'muted' });
      }
    }
    const times = s.times > 1 ? ` (${fmtCount(s.times, 'raz', 'razy', 'razy')})` : '';
    return rowsScene(
      [
        { name: 'wejście', value: s.x, w: s.w },
        { name: unary(s.op) ? 'maska (tu nieużywana)' : 'maska', value: s.mask, w: s.w },
        { name: `wynik${times}`, value: r, w: s.w, halo: changedCols(s.x, r, s.w) },
      ],
      LS,
      {
        caption: 'Obwódki: lampki wyniku inne niż na wejściu. Przycisk „Zastosuj jeszcze raz” powtarza działanie na wyniku.',
        weights: s.w === W,
        numbersUnder: s.w === W ? 2 : undefined,
        op: { row: 1, text: opShort(s.op, s.k) },
        notes,
      },
    );
  },
  readouts: (s, env) => {
    const r = sandboxResult(s);
    const asked = Math.round(Number(env.params.k));
    const clipped = asked !== s.k;
    return [
      { label: 'wejście', text: `${fmtInt(s.x)} (${hex(s.x, s.w)})`, value: s.x },
      { label: 'maska', text: `${fmtInt(s.mask)} (${hex(s.mask, s.w)})`, value: s.mask },
      { label: 'wynik', text: `${fmtInt(r)} (${hex(r, s.w)})`, value: r, strong: true },
      { label: 'zapalone lampki wyniku', text: fmtInt(popCount(r)), value: popCount(r) },
      { label: 'odległość Hamminga wejście–wynik', text: fmtInt(hammingDistance(s.x, r)), value: hammingDistance(s.x, r) },
      { label: 'da się cofnąć?', text: undoText(s.op, s.mask, s.k, s.w) },
      { label: 'k użyte w działaniu', text: `${fmtInt(s.k)}${clipped ? ` (przycięte z ${fmtInt(asked)}: słowo ma ${fmtInt(s.w)} lampek)` : ''}`, value: s.k },
    ];
  },
  actions: [
    {
      id: 'jeszcze',
      label: 'Zastosuj jeszcze raz',
      *run(s) {
        return { ...s, times: s.times + 1 };
      },
    },
  ],
  intro: 'Ustaw wejście suwakiem i zapalaj lampki maski przełącznikami. Spróbuj XOR i dwa razy „Zastosuj jeszcze raz”: wynik wraca do wejścia. Przy przesunięciu w lewo o małe k przełącz szerokość słowa na 32 lampki — lampki przestają wypadać. k większe niż szerokość słowa minus 1 jest przycinane (odczyt „k użyte w działaniu”).',
};
