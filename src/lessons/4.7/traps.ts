/**
 * Lekcja 4.7 — pułapki: przesunięcie w prawo liczby ujemnej, XOR zamiast OR, Python bez maski słowa.
 */
import { fmtCount, fmtCountCase, fmtInt } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, Trap } from '../../engine/types';
import { bigToBits, toBits } from '../../stats/generators';
import {
  BIT_CLIP, FLAGS_NO_CLIP, MASK_CLIP, NEG, W, XS_SHIFT, bitLength, bitOf, bqShift, fmtBig, jsUnsignedShift, nibbles, pyShift, pythonXorShift, reprocess,
} from './model';
import { CAM_SMALL, colX, rowsScene, type Layout } from './scene';

const n = (v: number): string => fmtInt(v);

// ───────────────────────────── 1. przesunięcie w prawo liczby ujemnej ─────────────────────────────

const LT1: Layout = { cam: CAM_SMALL, xl: -8.3, xr: 0.3, labelX: 1.6, ys: [5.4, 2.0, -1.4, -4.8] };
export interface ShiftRow { env: string; value: string; bits: number[]; half: boolean }
/** Trzy środowiska: wynik prawdziwy (64 / 32 lampki) i ta sama reguła na słowie 8-lampkowym. */
export function shiftRows(x: number): ShiftRow[] {
  const b8 = x & 0xff;
  const half = x / 2;
  return [
    { env: 'Python: x >> 1', value: fmtInt(pyShift(x)), bits: toBits((x >> 1) & 0xff, W), half: pyShift(x) === half },
    { env: 'BigQuery (INT64): x >> 1', value: fmtBig(bqShift(x)), bits: toBits(b8 >>> 1, W), half: Number(bqShift(x)) === half },
    { env: 'JavaScript: x >>> 1', value: fmtInt(jsUnsignedShift(x)), bits: toBits(b8 >>> 1, W), half: jsUnsignedShift(x) === half },
  ];
}
const demoShift: Demo<{ x: number }> = {
  params: [{ id: 'neg', label: 'x ujemne', kind: 'toggle', default: true }],
  init: (env) => ({ x: env.params.neg ? NEG : -NEG }),
  view: ({ x }) => {
    const rows = shiftRows(x);
    const inBits = toBits(x & 0xff, W);
    return rowsScene(
      [
        { name: `x (${n(W)} lampek)`, value: x & 0xff, bits: inBits, valueText: n(x), note: nibbles(x & 0xff) },
        ...rows.map((r) => ({
          name: r.env, value: 0, bits: r.bits, valueText: r.value,
          note: r.half ? 'połowa x' : 'to już nie połowa', noteColor: r.half ? undefined : ('orange' as const),
          halo: r.bits[0] !== inBits[0] && !r.half ? [0] : [],
        })),
      ],
      LT1,
      { caption: `Lampki: ta sama reguła na słowie ${n(W)}-lampkowym. Po prawej prawdziwe wyniki (Python bez ograniczeń, BigQuery 64 lampki, JavaScript 32).` },
    );
  },
  readouts: ({ x }) => shiftRows(x).map((r) => ({ label: r.env, text: r.value })),
  intro: 'Przełącznik zmienia x z −8 na 8.',
};

// ───────────────────────────── 2. XOR zamiast OR ─────────────────────────────

const LT2: Layout = { cam: CAM_SMALL, xl: -8.3, xr: 0.3, labelX: 1.6, ys: [4.4, 0.6, -3.2] };
const clipCol = W - 1 - BIT_CLIP;
const demoXor: Demo<{ times: number }> = {
  params: [],
  init: () => ({ times: 1 }),
  view: ({ times }) => {
    const x = reprocess(FLAGS_NO_CLIP, times, 'xor');
    const o = reprocess(FLAGS_NO_CLIP, times, 'or');
    const after = `po ${fmtCountCase(times, 'przetworzeniu', 'przetworzeniach')}`;
    const clipNote = (v: number): string => (bitOf(v, BIT_CLIP) ? 'przycięcie: jest' : 'przycięcie: zniknęło');
    const notes: LabelItem[] = [{ key: 'l1', pos: [colX(clipCol, W, LT2), LT2.ys[0] + 0.95, 0], text: `lampka ${n(BIT_CLIP)}`, style: 'muted' }];
    return rowsScene(
      [
        { name: 'zdarzenie przed importem', value: FLAGS_NO_CLIP },
        { name: `flagi ^ ${n(MASK_CLIP)} ${after}`, value: x, note: clipNote(x), noteColor: bitOf(x, BIT_CLIP) ? undefined : 'orange', halo: bitOf(x, BIT_CLIP) ? [] : [clipCol] },
        { name: `flagi | ${n(MASK_CLIP)} ${after}`, value: o, note: clipNote(o) },
      ],
      LT2,
      { caption: 'Każde kliknięcie to ten sam import zdarzenia jeszcze raz (duplikat w logu).', notes },
    );
  },
  readouts: ({ times }) => [
    { label: 'ile razy przetworzono', text: fmtCount(times, 'raz', 'razy', 'razy'), value: times },
    { label: 'flagi po XOR', text: n(reprocess(FLAGS_NO_CLIP, times, 'xor')) },
    { label: 'flagi po OR', text: n(reprocess(FLAGS_NO_CLIP, times, 'or')) },
  ],
  actions: [{ id: 'jeszcze', label: 'Przetwórz zdarzenie jeszcze raz', *run(s) { return { times: s.times + 1 }; } }],
  intro: 'Klikaj „Przetwórz zdarzenie jeszcze raz”.',
};

// ───────────────────────────── 3. Python bez maski słowa ─────────────────────────────

const LT3: Layout = { cam: CAM_SMALL, xl: -4.4, xr: 5.4, labelX: -4.4, ys: [0.6] };
const EXTRA_MAX = 16;
const demoPython: Demo<{ steps: number; masked: boolean }> = {
  params: [
    { id: 'steps', label: `Ile razy x ^= x << ${XS_SHIFT}`, kind: 'slider', default: 1, min: 0, max: 5, step: 1, format: (v) => fmtInt(v) },
    { id: 'masked', label: 'Maska & 0xFFFFFFFF po każdym kroku', kind: 'toggle', default: false },
  ],
  init: (env) => ({ steps: Math.round(Number(env.params.steps)), masked: Boolean(env.params.masked) }),
  view: ({ steps, masked }) => {
    const v = pythonXorShift(steps, masked);
    const len = bitLength(v);
    const extra = Math.max(0, len - 32);
    const shown = Math.min(extra, EXTRA_MAX);
    const dx = colX(1, 32, LT3) - colX(0, 32, LT3);
    const high = bigToBits(v >> 32n, EXTRA_MAX);
    const blocks: BlockItem[] = Array.from({ length: shown }, (_, j) => {
      const on = high[EXTRA_MAX - 1 - j] === 1;
      return { key: `x${j}`, pos: [LT3.xl - 0.45 - j * dx, LT3.ys[0], 0], size: dx * 0.75, color: on ? 'orange' : 'orangeSoft', opacity: on ? 1 : 0.5, info: `lampka ${32 + j}` };
    });
    const notes: LabelItem[] = [
      { key: 'slowo', pos: [(LT3.xl + LT3.xr) / 2, LT3.ys[0] + 1.0, 0], text: 'słowo 32-bitowe (lampki 31 … 0)', style: 'muted' },
      { key: 'dlugosc', pos: [(LT3.xl + LT3.xr) / 2, LT3.ys[0] - 1.1, 0], text: `liczba ma ${fmtCount(len, 'lampkę', 'lampki', 'lampek')}`, style: 'value', color: extra > 0 ? 'orange' : undefined },
    ];
    if (shown > 0) notes.push({ key: 'poza', pos: [LT3.xl - 0.45 - ((shown - 1) * dx) / 2, LT3.ys[0] + 1.0, 0], text: 'poza słowem', style: 'muted', color: 'orange' });
    if (extra > shown) notes.push({ key: 'dalej', pos: [LT3.xl - 0.45 - ((shown - 1) * dx) / 2, LT3.ys[0] - 1.1, 0], text: `i ${n(extra - shown)} dalej`, style: 'muted', color: 'orange' });
    return rowsScene([{ name: '', value: 0, w: 32, bits: bigToBits(v, 32) }], LT3, {
      caption: masked ? 'Z maską lampki ponad słowo są zerowane po każdym kroku.' : 'Bez maski liczba w Pythonie rośnie: lampki nie wypadają ze słowa.',
      notes,
      ghosts: blocks,
    });
  },
  readouts: ({ steps, masked }) => {
    const v = pythonXorShift(steps, masked);
    return [
      { label: 'x', text: fmtBig(v) },
      { label: 'liczba lampek x', text: n(bitLength(v)), value: bitLength(v), strong: true },
    ];
  },
  intro: `Przesuwaj suwak i włącz maskę.`,
};

export const traps: Trap[] = [
  {
    id: '4.7-pulapka-przesuniecie-ujemnej',
    title: 'Przesunięcie w prawo to zawsze dzielenie przez 2, 4, 8, …',
    claim: '„W BigQuery `x >> 1` to połowa x — także dla liczby ujemnej.”',
    body: `Dla liczb ze znakiem środowiska robią różne rzeczy. Python: \`-8 >> 1\` daje ${n(pyShift(NEG))} (dzieli przez 2, zaokrąglając w dół). BigQuery na INT64 dopisuje z lewej zero, więc \`-8 >> 1\` daje ${fmtBig(bqShift(NEG))}. JavaScript: \`-8 >> 1\` daje ${n(NEG >> 1)}, ale \`-8 >>> 1\` daje ${n(jsUnsignedShift(NEG))}. Przesunięcie w prawo jest dzieleniem tylko dla liczb nieujemnych. Skróty z \`FARM_FINGERPRINT\` bywają ujemne (lekcja 4.12), a reszta z liczby ujemnej ma własne kłopoty (lekcja 4.3).`,
    watch: 'Przy x = −8 rzędy, w których z lewej weszło zero, mają pomarańczową obwódkę i podpis „to już nie połowa”. Przełącz „x ujemne”: przy x = 8 wszystkie trzy środowiska dają 4.',
    demo: demoShift,
    fix: { lessonId: '4.12', text: 'losowość z funkcji skrótu i liczby ujemne' },
  },
  {
    id: '4.7-pulapka-xor-zamiast-or',
    title: 'XOR to to samo co OR',
    claim: `„Oznaczam przycięcie: \`flagi = flagi ^ ${n(MASK_CLIP)}\` — zadziała jak dopisanie flagi.”`,
    body: `XOR **przełącza** lampkę, a nie ją zapala. Gdy to samo zdarzenie przyjdzie drugi raz (duplikat w logu), flaga przycięcia zniknie. OR (\`flagi | ${n(MASK_CLIP)}\`) tylko zapala: ile razy by go nie powtórzyć, lampka ${n(BIT_CLIP)} świeci. Do ustawiania flagi służy OR, do sprawdzania — AND.`,
    watch: `Klikaj „Przetwórz zdarzenie jeszcze raz”. W rzędzie XOR lampka ${n(BIT_CLIP)} gaśnie co drugi raz (pomarańczowa obwódka), w rzędzie OR świeci stale.`,
    demo: demoXor,
    fix: { lessonId: '12.11', text: 'duplikaty w danych' },
  },
  {
    id: '4.7-pulapka-python-bez-maski',
    title: 'W Pythonie przesunięcie działa jak w generatorze',
    claim: `„Przepisuję xorshift32 z C: \`x ^= x << ${XS_SHIFT}\` — w Pythonie zadziała tak samo.”`,
    body: `W C liczba \`uint32_t\` ma 32 lampki i to, co wyjdzie z lewej, wypada. Liczby całkowite w Pythonie nie mają stałej szerokości: lampki nie wypadają, a liczba rośnie o ${n(XS_SHIFT)} lampek z każdym krokiem. Po każdej operacji trzeba wziąć \`& 0xFFFFFFFF\`, czyli maskę 32 lampek: \`x ^= (x << ${XS_SHIFT}) & 0xFFFFFFFF\`.`,
    watch: `Przesuwaj suwak „Ile razy x ^= x << ${XS_SHIFT}”. Bez maski z lewej wyrastają lampki 32, 33, … (pomarańczowe, poza słowem). Włącz maskę — liczba zostaje w słowie.`,
    demo: demoPython,
    fix: { lessonId: '4.8', text: 'rejestr przesuwny i xorshift' },
  },
];
