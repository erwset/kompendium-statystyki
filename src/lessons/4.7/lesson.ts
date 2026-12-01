/**
 * Lekcja 4.7 — Bity od zera. Stan: numer fazy (ile kroków za nami) + losowy stan kroku odpowiedzi.
 * Wszystkie liczby kroków 1–8 są stałe (temat lekcji); losowy jest tylko stan w kroku odpowiedzi.
 */
import { mixBlocks, mixLabels, phase } from '../../engine/anim';
import { fmtCount, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, LabelItem, Lesson, LiveFormula, FormulaTerm, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AND_BOT, AND_CLIP, AND_LOW, BIT_BOT, BIT_CLIP, DEFAULT_SEED_47, DIFF, FLAGS, HAM, K, LOW_DIV, LOW_K, MASK_BOT, MASK_CLIP, MASK_LOW, MAX32,
  MAX64, MAX8, MEANINGS, PRED_COUNT, PRED_REVERSED, PRED_VALUE, REPROCESSED, ROTL, SHL, SHL_LAPS, SHL_RAW, SHR, W, WORD32, WRAP, WRAP_RESULT,
  WRAP_SUM, XORED, UNDONE, applyOp, bitsVerdict, drawState, litBits, litWeights, nibbles, stepNo, type Op,
} from './model';
import { L1, L2, L3, changedCols, colX, ghostAt, lampSize, rowBits, rowsScene, type GhostMove, type Layout, type Row, type SceneOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Losowy stan kroku odpowiedzi (null przed tym krokiem). */
  other: number | null;
}

// ───────────────────────────── parametry kroku „obrót” ─────────────────────────────

export const OP_OPTIONS: Array<{ value: Op; label: string }> = [
  { value: 'shl', label: 'przesunięcie w lewo' },
  { value: 'shr', label: 'przesunięcie w prawo' },
  { value: 'rotl', label: 'obrót w lewo' },
  { value: 'rotr', label: 'obrót w prawo' },
];
const params: ParamDef[] = [
  { id: 'op', label: 'Działanie', kind: 'choice', default: 'rotl', options: OP_OPTIONS },
  { id: 'k', label: 'O ile pozycji', kind: 'slider', default: K, min: 0, max: W - 1, step: 1, format: (v) => fmtInt(v) },
];
const opOf = (env: Env): Op => (OP_OPTIONS.some((o) => o.value === env.params.op) ? (env.params.op as Op) : 'rotl');
const kOf = (env: Env): number => Math.min(W - 1, Math.max(0, Math.round(Number(env.params.k ?? K))));
export const opName = (op: Op, k: number): string => `${OP_OPTIONS.find((o) => o.value === op)!.label} o ${fmtInt(k)}`;

// ───────────────────────────── sceny faz ─────────────────────────────

const LW: Layout = { ...L1, ys: [5, -1.5] };
const DIFF_BITS = litBits(DIFF);

interface PhaseScene { rows: Row[]; L: Layout; opts: SceneOpts; result: number[]; kind?: 'and' | 'shift' | 'xor' }

function phaseScene(s: State, env: Env): PhaseScene {
  const p = s.phase;
  if (p === 0) return { rows: [{ name: 'flagi', value: FLAGS }], L: L1, result: [], opts: { caption: `Kolumna flagi jednego zdarzenia: ${fmtInt(FLAGS)}. Osiem lampek, każda coś znaczy.` } };
  if (p === 1) {
    return {
      rows: [{ name: 'flagi', value: FLAGS }], L: L1, result: [],
      opts: { caption: 'Nad lampką jej waga, pod nią numer i znaczenie. Liczba = suma wag zapalonych lampek.', weights: true, numbersUnder: 0, meanings: { row: 0, bits: [...MEANINGS.keys()] } },
    };
  }
  if (p === 2) {
    const mid = (a: number, b: number): number => (colX(a, W, LW) + colX(b, W, LW)) / 2;
    const notes: LabelItem[] = [
      { key: 'nib0', pos: [mid(0, 3), LW.ys[0] - 1.8, 0], text: `${nibbles(FLAGS).slice(0, 4)} → B (11)`, style: 'normal', color: 'blue' },
      { key: 'nib1', pos: [mid(4, 7), LW.ys[0] - 1.8, 0], text: `${nibbles(FLAGS).slice(5)} → 2`, style: 'normal', color: 'blue' },
      { key: 'w32', pos: [(LW.xl + LW.xr) / 2, LW.ys[1] + 1.1, 0], text: `słowo ${fmtInt(WORD32)}-bitowe: cztery grupy po ${fmtInt(W)} lampek`, style: 'muted' },
    ];
    return {
      rows: [{ name: `${fmtInt(W)} lampek`, value: FLAGS }, { name: `słowo ${fmtInt(WORD32)}-bitowe`, value: FLAGS, w: WORD32 }], L: LW, result: [],
      opts: { caption: `Ta sama liczba w słowie ${fmtInt(W)}- i ${fmtInt(WORD32)}-bitowym. Każde cztery lampki to jeden znak szesnastkowy.`, weights: true, numbersUnder: 0, notes },
    };
  }
  if (p === 3) {
    return {
      rows: [{ name: 'flagi', value: FLAGS }, { name: `maska: lampka ${fmtInt(BIT_CLIP)}`, value: MASK_CLIP }, { name: 'wynik AND', value: AND_CLIP, halo: changedCols(FLAGS, AND_CLIP) }],
      L: L3, result: [2], kind: 'and',
      opts: { caption: 'AND: lampka wyniku świeci tylko tam, gdzie świecą obie. Obwódki: lampki zgaszone przez maskę.', weights: true, op: { row: 1, text: 'AND' } },
    };
  }
  if (p === 4) {
    return {
      rows: [{ name: 'flagi', value: FLAGS }, { name: `w lewo o ${fmtInt(K)}`, value: SHL, halo: changedCols(FLAGS, SHL) }, { name: `w prawo o ${fmtInt(K)}`, value: SHR, halo: changedCols(FLAGS, SHR) }],
      L: L3, result: [1, 2], kind: 'shift',
      opts: { caption: 'Przesunięcie: lampki za brzegiem słowa giną, z drugiej strony wchodzą zera. Obwódki: lampki zmienione.', weights: true },
    };
  }
  if (p === 5) {
    const op = opOf(env), k = kOf(env), v = applyOp(op, FLAGS, 0, k, W);
    return {
      rows: [{ name: 'flagi', value: FLAGS }, { name: opName(op, k), value: v, halo: changedCols(FLAGS, v) }], L: L2, result: [1], kind: 'shift',
      opts: { caption: 'Obrót: lampki z jednego końca wracają na drugi. Suwak i lista pod sceną zmieniają dolny rząd.', weights: true },
    };
  }
  const xorRows = (a: number, an: string, m: number, mn: string, rn: string): Row[] => {
    const r = a ^ m;
    return [{ name: an, value: a }, { name: mn, value: m }, { name: rn, value: r, halo: changedCols(a, r) }];
  };
  if (p === 6) {
    return {
      rows: xorRows(FLAGS, 'stan', SHL, `kopia przesunięta o ${fmtInt(K)}`, 'wynik XOR'), L: L3, result: [2], kind: 'xor',
      opts: { caption: 'XOR: lampka wyniku świeci tam, gdzie lampki są różne. Obwódki: lampki przełączone.', weights: true, op: { row: 1, text: 'XOR' } },
    };
  }
  if (p === 7) {
    return {
      rows: xorRows(XORED, `wynik z kroku ${stepNo('xor')}`, SHL, 'ta sama kopia', 'wynik XOR'), L: L3, result: [2], kind: 'xor',
      opts: { caption: 'Drugi XOR z tą samą kopią przełącza te same lampki z powrotem.', weights: true, op: { row: 1, text: 'XOR' } },
    };
  }
  if (p === 8) {
    return {
      rows: [{ name: 'pierwsze przetworzenie', value: FLAGS }, { name: 'drugie przetworzenie', value: REPROCESSED }, { name: 'XOR: różnice', value: DIFF, halo: DIFF_BITS.map((b) => W - 1 - b) }],
      L: L3, result: [2], kind: 'xor',
      opts: { caption: 'Zapalone lampki XOR to miejsca, w których flagi się różnią.', weights: true, op: { row: 1, text: 'XOR' }, meanings: { row: 2, bits: DIFF_BITS } },
    };
  }
  const o = s.other ?? 0;
  return {
    rows: xorRows(o, 'stan (w tym losowaniu)', applyOp('shl', o, 0, K, W), `stan << ${fmtInt(K)}`, 'nowy stan'), L: L3, result: [2], kind: 'xor',
    opts: { caption: `stan ^= stan << ${fmtInt(K)} na ${fmtInt(W)} lampkach: nowy stan = stan XOR (stan przesunięty w lewo o ${fmtInt(K)}).`, weights: true, op: { row: 1, text: 'XOR' } },
  };
}

const sceneOf = (ps: PhaseScene, extra: Partial<SceneOpts> = {}): SceneSpec => rowsScene(ps.rows, ps.L, { ...ps.opts, ...extra });
const view = (s: State, env: Env): SceneSpec => sceneOf(phaseScene(s, env));

// ───────────────────────────── animacje ─────────────────────────────

/** Ruchy lampek do rzędów wyniku: AND (blokowane gasną), przesunięcie/obrót, XOR (zgodne się znoszą). */
function movesOf(ps: PhaseScene, env: Env, p: number): GhostMove[] {
  const { rows, L } = ps;
  const size = lampSize(W, L) * 0.9;
  const at = (r: number, c: number): [number, number] => [colX(c, W, L), L.ys[r]];
  const out: GhostMove[] = [];
  const src = rowBits(rows[0]);
  if (ps.kind === 'and' || ps.kind === 'xor') {
    const m = rowBits(rows[1]);
    src.forEach((b, c) => {
      if (b) out.push({ key: `g0-${c}`, from: at(0, c), to: at(2, c), kind: ps.kind === 'and' ? (m[c] ? 'move' : 'lost') : m[c] ? 'lost' : 'move', size });
    });
    if (ps.kind === 'xor') m.forEach((b, c) => { if (b) out.push({ key: `g1-${c}`, from: at(1, c), to: at(2, c), kind: src[c] ? 'lost' : 'move', size }); });
    return out;
  }
  const targets: Array<{ row: number; op: Op; k: number }> = p === 4 ? [{ row: 1, op: 'shl', k: K }, { row: 2, op: 'shr', k: K }] : [{ row: 1, op: opOf(env), k: kOf(env) }];
  for (const t of targets) {
    src.forEach((b, c) => {
      if (!b) return;
      const left = t.op === 'shl' || t.op === 'rotl';
      const raw = left ? c - t.k : c + t.k;
      const out_ = raw < 0 || raw > W - 1;
      const rot = t.op === 'rotl' || t.op === 'rotr';
      const dest = rot ? ((raw % W) + W) % W : Math.min(Math.max(raw, -1.5), W - 1 + 1.5);
      const kind = !out_ ? 'move' : rot ? 'wrap' : 'lost';
      out.push({ key: `g${t.row}-${c}`, from: at(0, c), to: at(t.row, dest), kind, size });
    });
  }
  return out;
}

function stepFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const pa = phase(t, 0, 0.2), pm = phase(t, 0.2, 0.8), pr = phase(t, 0.75, 1);
  const ps = phaseScene(next, env);
  const ghosts: BlockItem[] = movesOf(ps, env, next.phase).map((g) => {
    const b = ghostAt(g, pm, pr);
    return { ...b, opacity: (b.opacity ?? 1) * pa };
  });
  const a = view(prev, env);
  const b = sceneOf(ps, { reveal: { rows: ps.result, p: pr }, ghosts });
  const actors = b.actors.map((act): ActorSpec => {
    const from = a.actors.find((x) => x.id === act.id && x.kind === act.kind);
    if (!from) return act;
    if (act.kind === 'blocks' && from.kind === 'blocks') return { ...act, items: mixBlocks(from.items, act.items, pa) };
    if (act.kind === 'labels' && from.kind === 'labels') return { ...act, items: mixLabels(from.items, act.items, pa) };
    return act;
  });
  return { ...b, actors, caption: t < 0.5 ? a.caption : b.caption };
}

// ───────────────────────────── wzory ─────────────────────────────

const n = (v: number): string => fmtInt(v);
const term = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: n(value), tag });
/** liczba = suma wag zapalonych lampek. */
export function weightsFormula(value: number, label: string, note?: string): LiveFormula {
  const ws = litWeights(value);
  const expr: Array<string | FormulaTerm> = ws.length === 0 ? [term('żadna lampka nie świeci', 0)] : ws.flatMap((wt, i) => [...(i ? ['+'] : []), term(`waga lampki ${n(Math.log2(wt))}`, wt)]);
  return { result: term(label, value), expr, note };
}
const sumText = (v: number): string => (litWeights(v).length ? litWeights(v).map(n).join(' + ') : '0');

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_VALUE = '4.7-p-lampki';
export const PREDICT_UNDO = '4.7-p-cofniecie';
const PRED_TEXT = nibbles(PRED_VALUE);
const predictValue: PredictTask = {
  kind: 'predykcja', id: PREDICT_VALUE, title: 'liczba z lampek',
  prompt: `Lampki czytamy od lewej. Lampka po prawej waży 1, każda następna w lewo dwa razy więcej: ${litWeights(MAX8).reverse().map(n).join(', ')}. **Jaka liczba odpowiada lampkom \`${PRED_TEXT}\`?**`,
  input: { type: 'number', min: 0, max: MAX8, step: 1 },
  hints: [
    'Liczy się nie to, ile lampek świeci, tylko które.',
    `Druga lampka od lewej waży ${n(litWeights(PRED_VALUE)[0])}, trzecia ${n(litWeights(PRED_VALUE)[1])}.`,
    `${sumText(PRED_VALUE)} = ${n(PRED_VALUE)}`,
  ],
  explanation: `Liczba to suma wag zapalonych lampek: ${sumText(PRED_VALUE)} = ${n(PRED_VALUE)}.`,
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = bitsVerdict(a, PRED_VALUE, [PRED_REVERSED, PRED_COUNT]);
    const comment = a === PRED_REVERSED ? 'To lampki czytane od prawej. Największa waga stoi po lewej stronie.'
      : a === PRED_COUNT ? 'To liczba zapalonych lampek. Liczba to suma ich wag, nie ich liczba.'
      : verdict === 'trafione' ? `Dobrze: ${sumText(PRED_VALUE)} = ${n(PRED_VALUE)}.`
      : verdict === 'blisko' ? `Jedna lampka się nie zgadza. Suma wag zapalonych: ${sumText(PRED_VALUE)} = ${n(PRED_VALUE)}.`
      : `Suma wag zapalonych lampek: ${sumText(PRED_VALUE)} = ${n(PRED_VALUE)}.`;
    return { truthText: n(PRED_VALUE), verdict, comment };
  },
  samples: { correct: PRED_VALUE, wrong: PRED_REVERSED },
};
const predictUndo: PredictTask = {
  kind: 'predykcja', id: PREDICT_UNDO, title: 'XOR drugi raz',
  prompt: `Wynik z kroku ${stepNo('xor')} to ${n(XORED)}. **Ile wyjdzie \`${n(XORED)} XOR ${n(SHL)}\`** (ta sama kopia jeszcze raz)?`,
  input: { type: 'number', min: 0, max: MAX8, step: 1 },
  hints: [
    'XOR przełącza lampki tam, gdzie świeci druga liczba.',
    `\`${nibbles(XORED)}\` XOR \`${nibbles(SHL)}\`: porównaj lampki parami — wynik świeci tam, gdzie są różne.`,
    `\`${nibbles(XORED)}\` XOR \`${nibbles(SHL)}\` = \`${nibbles(UNDONE)}\`, a ${sumText(UNDONE)} = ${n(UNDONE)}`,
  ],
  explanation: `Drugi XOR z tą samą maską cofa pierwszy: wraca ${n(UNDONE)}.`,
  reveal: (answer) => {
    const a = Number(answer);
    const verdict = bitsVerdict(a, UNDONE, [0, SHL]);
    const comment = a === 0 ? `Zero daje XOR liczby z samą sobą, a tu ${n(XORED)} i ${n(SHL)} to różne liczby.`
      : a === SHL ? 'To sama maska. XOR nie wybiera jednej z liczb, tylko przełącza lampki.'
      : verdict === 'trafione' ? `Wróciło ${n(UNDONE)}: drugi XOR z tą samą maską przełącza te same lampki z powrotem.`
      : `Drugi XOR przełącza z powrotem te same lampki, więc wraca liczba sprzed pierwszego: ${n(UNDONE)}.`;
    return { truthText: n(UNDONE), verdict, comment };
  },
  samples: { correct: UNDONE, wrong: SHL },
};

// ───────────────────────────── kroki ─────────────────────────────

const bin = (v: number): string => `\`${nibbles(v)}\``;
const meaningList = (bits: number[]): string => fmtList(bits.map((b) => `${n(b)} (${MEANINGS[b]})`));
const yesNo = (v: number): string => (v !== 0 ? 'tak' : 'nie');
const anim = (lead: string | ((s: State, env: Env) => string)): Step<State>['animate'] => ({ duration: 3, frame: stepFrame, lead });

const steps: Array<Step<State>> = [
  {
    id: 'lampki', title: 'Lampki i wagi', predict: predictValue,
    what: `Nad każdą lampką stoi jej waga: od 1 po prawej do ${n(2 ** (W - 1))} po lewej, każda dwa razy większa od sąsiadki z prawej. Pod lampką — jej numer (od 0 po prawej do ${n(W - 1)} po lewej) i znaczenie flagi. Jedna lampka to [[bit]] (bit): 0 albo 1. Rząd bitów o wagach 1, 2, 4, 8, … to [[zapis dwójkowy]] (binary notation): ${n(FLAGS)} = ${bin(FLAGS)}.\n\nliczba = suma wag zapalonych lampek = ${sumText(FLAGS)} = ${n(FLAGS)}`,
    why: `Każdy generator z tej części liczy na lampkach, nie na cyfrach dziesiętnych. Zapalone są lampki ${fmtList(litBits(FLAGS).map(n))}; w kroku ${stepNo('and')} sprawdzimy je tak, jak robi to kod.`,
    formulas: () => [weightsFormula(FLAGS, 'flagi')],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'slowo', title: 'Słowo stałej szerokości',
    what: `Procesor liczy na rzędach lampek o stałej długości. Taki rząd to [[słowo]] (word). ${n(W)} lampek mieści liczby od 0 do ${n(MAX8)}, ${n(WORD32)} lampki — od 0 do ${n(MAX32)}, 64 lampki — do ok. ${fmtNum(Number(MAX64) / 1e19, 1)} × 10^19. Na dole sceny ta sama liczba ${n(FLAGS)} w słowie ${n(WORD32)}-bitowym: z lewej same zera.\n\nPrzepełnienie z lekcji 4.3 to lampka, która wypada z lewej strony słowa: w słowie ${n(WORD32)}-bitowym ${n(WRAP.a)} + ${n(WRAP.b)} = ${n(WRAP_SUM)} się nie mieści i zostaje ${n(WRAP_SUM)} − ${n(MAX32 + 1)} = ${n(WRAP_RESULT)}.\n\nKrócej zapisuje się lampki w [[zapis szesnastkowy|zapisie szesnastkowym]] (hexadecimal): każde 4 lampki to jeden znak 0–9 albo A–F (A to 10, F to 15). \`1011\` to 8 + 2 + 1 = 11, czyli B; \`0010\` to 2. Razem ${bin(FLAGS)} = \`0xB2\`.`,
    why: `Stałe w kodzie generatorów, np. \`0x9E3779B97F4A7C15\` w lekcji 4.11, są pisane szesnastkowo: 16 znaków to 64 lampki. Szerokość słowa mówi, kiedy lampki zaczną wypadać — od niej zależy wynik przesunięcia w kroku ${stepNo('przesuniecie')}.`,
    formulas: () => [
      { result: term(`największa liczba na ${n(W)} lampkach`, MAX8), expr: [term(`2 do potęgi ${n(W)}`, MAX8 + 1), '−', term('jeden', 1)] },
      { result: term(`największa liczba na ${n(WORD32)} lampkach`, MAX32), expr: [term(`2 do potęgi ${n(WORD32)}`, MAX32 + 1), '−', term('jeden', 1)] },
    ],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'and', title: 'AND i maska: czy było przycięcie?',
    what: `Pod flagami stoi [[maska bitowa]] (bit mask) ${bin(MASK_CLIP)}: zapalona tylko lampka ${n(BIT_CLIP)} (${MEANINGS[BIT_CLIP]}). [[AND]] (bitwise AND) zapala lampkę wyniku tylko tam, gdzie świecą obie. \`${n(FLAGS)} AND ${nibbles(MASK_CLIP)}\` daje ${bin(AND_CLIP)}, czyli ${n(AND_CLIP)}. Wynik ${AND_CLIP !== 0 ? 'jest różny od 0, więc przycięcie było' : 'to 0, więc przycięcia nie było'}. Tak samo \`${n(FLAGS)} AND ${nibbles(MASK_BOT)}\` daje ${n(AND_BOT)}: bot testowy — ${yesNo(AND_BOT)}. Obwódki pokazują lampki, które maska zgasiła.`,
    why: `Tak czyta się flagi w SQL (\`flagi & ${n(MASK_CLIP)} != 0\`). Drugi pożytek: maska ${n(LOW_K)} najniższych lampek ${bin(MASK_LOW)} daje \`${n(FLAGS)} AND ${nibbles(MASK_LOW)}\` = ${n(AND_LOW)}, a to reszta z dzielenia ${n(FLAGS)} przez ${n(2 ** LOW_K)}, bo ${n(LOW_DIV)} × ${n(2 ** LOW_K)} + ${n(AND_LOW)} = ${n(FLAGS)}. To [[niskie bity]] z lekcji 4.6: generator bierze resztę z potęgi dwójki bez dzielenia.`,
    formulas: () => [{ result: term(`${n(FLAGS)} modulo ${n(2 ** LOW_K)}`, AND_LOW), expr: [term('flagi', FLAGS), '−', term('część całkowita z dzielenia', LOW_DIV), '×', term('dzielnik', 2 ** LOW_K)] }],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: anim('Lampki flag spadają przez maskę na rząd wyniku.'),
  },
  {
    id: 'przesuniecie', title: 'Przesunięcie',
    what: `[[przesunięcie bitowe]] (bit shift) przesuwa wszystkie lampki o ${n(K)} miejsca. W lewo: ${n(K)} lampki z lewej wypadają ze słowa (pomarańczowe), z prawej wchodzą zera: ${bin(SHL)}, czyli ${n(SHL)}. Rachunkiem: ${n(FLAGS)} × ${n(2 ** K)} = ${n(SHL_RAW)}, a po odjęciu pełnych ${n(2 ** W)} zostaje ${n(SHL_RAW)} − ${n(SHL_LAPS)} × ${n(2 ** W)} = ${n(SHL)} (to ${n(SHL_RAW)} modulo ${n(2 ** W)}). W prawo: ${n(K)} lampki z prawej wypadają, z lewej wchodzą zera: ${bin(SHR)}, czyli ${n(SHR)} — część całkowita z (${n(FLAGS)} / ${n(2 ** K)}).`,
    why: `Przesunięcie w lewo o ${n(K)} to mnożenie przez ${n(2 ** K)} z przepełnieniem: liczba rośnie, a lampki ponad słowo giną. Przesunięcie w prawo to „weź górne lampki”, czyli [[wysokie bity]], którymi lekcja 4.6 naprawiała słabą końcówkę generatora.`,
    formulas: () => [
      { result: term(`przesunięcie w lewo o ${n(K)}`, SHL), expr: [term('flagi', FLAGS), '×', term(`mnożnik 2^${n(K)}`, 2 ** K), '−', term('pełne obroty licznika', SHL_LAPS), '×', term('zakres słowa', 2 ** W)] },
      weightsFormula(SHR, `przesunięcie w prawo o ${n(K)}`),
    ],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: anim(`Lampki ${n(FLAGS)} ruszają o ${n(K)} miejsca w lewo i o ${n(K)} w prawo.`),
  },
  {
    id: 'obrot', title: 'Obrót', controls: ['op', 'k'],
    what: (_s, env) => {
      const op = opOf(env), k = kOf(env);
      return `[[obrót bitowy]] (bit rotation) to przesunięcie, w którym lampki wypadające z jednego końca wracają z drugiego (niebieskie, po łuku). Obrót ${n(FLAGS)} w lewo o ${n(K)}: lampki \`${nibbles(FLAGS).slice(0, K)}\` z lewej wracają na prawo, wychodzi ${bin(ROTL)}, czyli ${n(ROTL)}. Nic nie ginie: na wyniku świeci tyle samo lampek co na wejściu.\n\nLista „Działanie” i suwak „O ile pozycji” pod sceną zmieniają dolny rząd. Teraz: ${opName(op, k)} daje ${n(applyOp(op, FLAGS, 0, k, W))}.`;
    },
    why: `Obrót zawsze da się cofnąć obrotem w drugą stronę, przesunięcia — nie. PCG z lekcji 4.11 obraca swój wynik o liczbę zapisaną w stanie.`,
    formulas: (_s, env) => [weightsFormula(applyOp(opOf(env), FLAGS, 0, kOf(env), W), opName(opOf(env), kOf(env)))],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: anim((_s, env) => `Lampki ${n(FLAGS)}: ${opName(opOf(env), kOf(env))}.`),
  },
  {
    id: 'xor', title: 'XOR: nakładanie masek',
    what: `Pod ${n(FLAGS)} stoi jej kopia przesunięta w lewo o ${n(K)} (${n(SHL)}, z kroku ${stepNo('przesuniecie')}). [[XOR]] (alternatywa wykluczająca, exclusive or) zapala lampkę wyniku tam, gdzie lampki wejść są **różne**; gdzie obie świecą albo obie są zgaszone — gasi. ${bin(FLAGS)} XOR ${bin(SHL)} daje ${bin(XORED)}, czyli ${n(XORED)}. Obwódki pokazują lampki ${n(FLAGS)}, które XOR przełączył.`,
    why: 'XOR z maską tylko przełącza lampki, niczego nie gubi. W następnym kroku sprawdzimy, czy da się go cofnąć.',
    formulas: () => [weightsFormula(XORED, `${n(FLAGS)} XOR ${n(SHL)}`)],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: anim('Lampki obu rzędów spadają na rząd wyniku; tam, gdzie świecą obie, gasną.'),
  },
  {
    id: 'cofniecie', title: 'XOR drugi raz', predict: predictUndo,
    what: `\`${n(XORED)} XOR ${n(SHL)}\`: lampki, które pierwszy XOR przełączył, drugi przełącza z powrotem. ${bin(XORED)} XOR ${bin(SHL)} daje ${bin(UNDONE)}, czyli ${n(UNDONE)}. Słownie: XOR z tą samą maską dwa razy przywraca liczbę.`,
    why: 'Dlatego XOR ze stałą maską da się cofnąć. Krok xorshift (lekcja 4.8) to XOR z przesuniętą kopią samego stanu i jego też da się cofnąć (zadanie 3), więc żadne dwa stany nie przechodzą w ten sam. Tak samo z wyników Mersenne Twistera (lekcja 4.10) da się odczytać jego stan.',
    formulas: () => [weightsFormula(UNDONE, `${n(XORED)} XOR ${n(SHL)}`)],
    apply: (s) => ({ ...s, phase: 7 }),
    animate: anim(`Ten sam XOR z tą samą kopią, tym razem na wyniku ${n(XORED)}.`),
  },
  {
    id: 'hamming', title: 'Na ilu lampkach się różnią?',
    what: `Flagi tego samego zdarzenia z dwóch przetworzeń: ${n(FLAGS)} i ${n(REPROCESSED)}. XOR zapala lampki tam, gdzie się różnią: ${bin(FLAGS)} XOR ${bin(REPROCESSED)} daje ${bin(DIFF)}, czyli ${n(DIFF)}. Świecą ${fmtCount(HAM, 'lampka', 'lampki', 'lampek')}: ${meaningList(DIFF_BITS)}. Liczba lampek, na których dwa słowa się różnią, to [[odległość Hamminga]] (Hamming distance).\n\nodległość Hamminga = liczba zapalonych lampek w XOR = ${n(HAM)}`,
    why: `W lekcji 4.8 tą miarą zmierzymy, jak szybko zmiana jednej lampki ziarna rozlewa się po stanie generatora.`,
    formulas: () => [
      { result: term('odległość Hamminga', HAM), expr: DIFF_BITS.flatMap((b, i) => [...(i ? ['+'] : []), term(`lampka ${n(b)} różna`, 1)]) },
    ],
    apply: (s) => ({ ...s, phase: 8 }),
    animate: anim(`Nakładamy XOR na flagi ${n(FLAGS)} i ${n(REPROCESSED)}.`),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: cegiełka generatorów',
    what: (s) => {
      const o = s.other ?? 0, sh = applyOp('shl', o, 0, K, W), r = o ^ sh;
      return `\`stan ^= stan << 13\` znaczy: nowy stan = stan XOR (stan przesunięty w lewo o 13), na ${n(WORD32)} lampkach. Na ${n(W)} lampkach z przesunięciem o ${n(K)} to krok ${stepNo('xor')}: z ${n(FLAGS)} wyszło ${n(XORED)}. Na scenie ta sama linijka na innym stanie, w tym losowaniu ${bin(o)} = ${n(o)}: przesunięty w lewo o ${n(K)} daje ${n(sh)}, a XOR — nowy stan ${n(r)}.\n\nFlagi ${n(FLAGS)}: przycięcie — ${yesNo(AND_CLIP)} (lampka ${n(BIT_CLIP)}), bot testowy — ${yesNo(AND_BOT)} (lampka ${n(BIT_BOT)}).`;
    },
    why: 'Trzy takie kroki z różnymi przesunięciami (w lewo, w prawo, w lewo) to cały xorshift z lekcji 4.8. Mersenne Twister jest zbudowany z tych samych cegiełek: przesunięć, XOR i masek. PCG (lekcja 4.11) dokłada do mnożenia z lekcji 4.4 przesunięcie, XOR i obrót wyniku.',
    formulas: (s) => {
      const o = s.other ?? 0;
      return [weightsFormula(o ^ applyOp('shl', o, 0, K, W), 'nowy stan')];
    },
    apply: (s, env) => ({ ...s, phase: 9, other: drawState(env) }),
    animate: anim(`Ta sama linijka na innym stanie: XOR stanu z jego kopią przesuniętą o ${n(K)}.`),
  },
];

const lesson: Lesson<State> = {
  id: '4.7',
  title: `Co znaczy \`flagi = ${n(FLAGS)}\` i co robi \`stan ^= stan << 13\`?`,
  part: 4,
  level: 'rdzeń',
  requires: [],
  defaultSeed: DEFAULT_SEED_47,
  question: `Zdarzenia w logu Stacji mają kolumnę \`flagi\` — jedną liczbę od 0 do ${n(MAX8)}, w której każda „lampka” coś znaczy: ${MEANINGS.map((m, i) => `${n(i)} ${m}`).join(', ')}. Zdarzenie ma \`flagi = ${n(FLAGS)}\`. Czy to było przycięcie? Czy zgłosił je bot testowy? A w kodzie generatorów z następnych lekcji stoją linijki w rodzaju \`stan ^= stan << 13\` — co one robią z liczbą?`,
  params,
  setup: () => ({ phase: 0, other: null }),
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
