/**
 * Lekcja 4.13 — pułapki: „32 lampki zawsze wystarczą”, „mnożenie usuwa obciążenie”, „round(ułamek × 5) daje sześć równych stref”.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BITS32, ROUND_ZONES, ROWS, ROW_BITS, SIX, STREAM_TRAP, TOY, TRAP_DRAWS, TWO31, TWO32, ZONE_N, ZONE_NAMES, biasRatio, roundShares, sourceCounts, split, type Method } from './model';
import { fanScene, fmtRatio, fmtSci, po, ratioScene, rejectFan, roundScene, toyFan, type RatioCurve } from './scene';

// ───────────── 1. iloraz w funkcji zakresu ─────────────

const TRAP1_RANGES = [6, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 500_000_000, 1_000_000_000, ROWS, TWO31];
let curve: RatioCurve | null = null;
/** Krzywa ilorazu dla 400 zakresów rozłożonych logarytmicznie od 6 do tuż poniżej 2^31 (liczona raz). */
function ratioCurve(): RatioCurve {
  if (curve) return curve;
  const pts = [];
  for (let i = 0; i < 400; i++) {
    const n = Math.round(6 * (TWO31 / 6) ** (i / 400));
    pts.push({ n, ratio: biasRatio(split(TWO31, n)) });
  }
  curve = { points: pts };
  return curve;
}

const trap1Demo: Demo<{ n: number }> = {
  params: [{ id: 'zakres', label: 'Zakres (skala logarytmiczna)', kind: 'slider', default: SIX, values: TRAP1_RANGES, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.zakres) }),
  view: (s) => ratioScene(ratioCurve(), s.n, biasRatio(split(TWO31, s.n)), `Źródło: ${ROW_BITS} lampek. Pomarańczowa część krzywej: iloraz powyżej 1,01.`),
  readouts: (s) => {
    const sp = split(TWO31, s.n), r = biasRatio(sp);
    return [
      { label: 'rozpisanie źródła', text: `${fmtInt(TWO31)} = ${fmtInt(s.n)} × ${fmtInt(sp.full)} + ${fmtInt(sp.rest)}` },
      { label: 'najczęstsza / najrzadsza', text: fmtRatio(r), value: r, strong: true },
      { label: 'uwaga', text: sp.rest === 0 ? 'dzieli się równo: każda wartość ma tyle samo źródeł' : r - 1 < 1e-4 ? `różnica ok. ${fmtSci(r - 1)}` : `${fmtNum((r - 1) * 100, 1)}% częściej` },
    ];
  },
  intro: 'Przesuwaj zakres od 6 do ponad miliarda. Patrz, kiedy krzywa odrywa się od 1.',
};

// ───────────── 2. reszta / mnożenie / odrzucanie ─────────────

const TRAP2_METHODS: Method[] = ['reszta', 'mnozenie', 'odrzucanie'];
const trap2Demo: Demo<{ method: Method }> = {
  params: [{ id: 'metoda', label: 'Przepis', kind: 'choice', default: 'reszta', options: [
    { value: 'reszta', label: 'reszta' }, { value: 'mnozenie', label: 'mnożenie' }, { value: 'odrzucanie', label: 'odrzucanie' }] }],
  init: (env) => ({ method: TRAP2_METHODS.includes(env.params.metoda as Method) ? (env.params.metoda as Method) : 'reszta' }),
  view: (s) => fanScene(s.method === 'odrzucanie'
    ? rejectFan(`od ${ZONE_N * Math.floor(TOY / ZONE_N)}: losujemy znowu`, `Odrzucanie: każda strefa ${po(Math.floor(TOY / ZONE_N))}.`)
    : toyFan(s.method, s.method === 'reszta' ? `Reszta: słupki ${sourceCounts('reszta', TOY, ZONE_N).join(', ')}.` : 'Mnożenie: inne linie, te same słupki.')),
  readouts: (s) => [{ label: 'źródła stref', text: sourceCounts(s.method, TOY, ZONE_N).join(', ') }],
  intro: 'Przełączaj przepis i porównuj linie ze słupkami.',
};

// ───────────── 3. zaokrąglanie ─────────────

const trap3Demo: Demo<{ round: boolean; counts: number[] }> = {
  params: [{ id: 'przepis', label: 'Przepis', kind: 'choice', default: 'round', options: [
    { value: 'round', label: `round(ułamek × ${ROUND_ZONES - 1})` }, { value: 'int', label: `część całkowita z (ułamek × ${ROUND_ZONES})` }] }],
  init: (env) => {
    const round = env.params.przepis !== 'int', rng = env.rng(STREAM_TRAP), counts = new Array<number>(ROUND_ZONES).fill(0);
    for (let i = 0; i < TRAP_DRAWS; i++) {
      const u = rng.float();
      counts[round ? Math.round(u * (ROUND_ZONES - 1)) : Math.floor(u * ROUND_ZONES)]++;
    }
    return { round, counts };
  },
  view: (s) => roundScene(s.round ? roundShares(ROUND_ZONES) : new Array<number>(ROUND_ZONES).fill(1 / ROUND_ZONES), ZONE_NAMES, s.counts, TRAP_DRAWS / ROUND_ZONES,
    s.round ? `Pomarańczowe: odcinki o połowę krótsze. ${fmtInt(TRAP_DRAWS)} losowań.` : `Sześć równych odcinków. ${fmtInt(TRAP_DRAWS)} losowań.`),
  readouts: (s) => s.counts.map((c, v) => ({ label: ZONE_NAMES[v], text: fmtInt(c), value: c })),
  intro: 'Porównaj długości odcinków osi z wysokością słupków.',
};

export const traps: Trap[] = [
  {
    id: '4.13-t1', title: '„Przy 32 lampkach obciążenie jest zawsze pomijalne”',
    claim: `„Dla ${SIX} stref różnica to 1 na ${fmtNum(split(TWO32, SIX).full / 1e6, 0)} milionów, nie ma o czym mówić.”`,
    body: `Liczy się stosunek zakresu do liczby możliwości źródła, a nie sama liczba lampek. Iloraz = (pełne obiegi + 1) / pełne obiegi, a pełne obiegi = liczba możliwości / zakres. Przy ${BITS32} lampkach i ${SIX} strefach obiegów jest ${fmtInt(split(TWO32, SIX).full)}. Gdy zakres jest porównywalny ze źródłem (miliony wierszy, nanosekundy w ciągu doby, identyfikatory), obiegów jest 1 albo 2 i różnica sięga 2 razy: przy ${ROW_BITS} lampkach i ${fmtInt(1_000_000_000)} wartości iloraz to ${fmtRatio(biasRatio(split(TWO31, 1_000_000_000)))}, a przy ${fmtInt(ROWS)} już ${fmtRatio(biasRatio(split(TWO31, ROWS)))}.`,
    watch: 'Przesuwaj zakres: krzywa leży przy 1 aż do setek milionów, potem skacze do 1,5 i 2. Na samym końcu zakres równy liczbie możliwości dzieli się równo.',
    demo: trap1Demo,
    fix: { lessonId: '5.21', text: 'Losowanie wierszy w BigQuery' },
  },
  {
    id: '4.13-t2', title: '„Mnożenie zamiast reszty usuwa obciążenie”',
    claim: '„Reszta jest zła, więc `int(ułamek × n)` jest dobre.”',
    body: `${TOY} nie dzieli się przez ${ZONE_N}. Żaden przepis, który przypisuje wszystkie ${TOY} liczb źródła, nie da ${ZONE_N} równych słupków. Najrówniej da się ${sourceCounts('reszta', TOY, ZONE_N).join(', ')} i tyle właśnie dają reszta i mnożenie. Mnożenie zmienia tylko, które liczby trafiają do której strefy. Równe słupki daje dopiero odrzucenie nadmiaru.`,
    watch: 'Przełączaj „reszta” i „mnożenie”: linie się zmieniają, słupki zostają nierówne. „Odrzucanie” je wyrównuje.',
    demo: trap2Demo,
    fix: { lessonId: '4.14', text: 'Tasowanie' },
  },
  {
    id: '4.13-t3', title: `„round(ułamek × ${ROUND_ZONES - 1}) daje ${ROUND_ZONES} równych stref”`,
    claim: `„Ułamek razy ${ROUND_ZONES - 1} to liczba od 0 do ${ROUND_ZONES - 1}, zaokrąglam do najbliższej strefy.”`,
    body: `Do strefy 0 trafia tylko ułamek od 0 do ${fmtNum(roundShares(ROUND_ZONES)[0], 2)}, a do strefy ${ROUND_ZONES - 1} tylko od ${fmtNum(1 - roundShares(ROUND_ZONES)[0], 2)} do 1. Środkowe strefy dostają po ${fmtNum(roundShares(ROUND_ZONES)[1], 2)}. ${ZONE_NAMES[0]} i ${ZONE_NAMES[ROUND_ZONES - 1]} wypadają 2 razy rzadziej niż pozostałe. Równe strefy daje część całkowita z (ułamek × ${ROUND_ZONES}).`,
    watch: `Przy „round” słupki skrajnych stref sięgają mniej więcej połowy słupków środkowych (ok. ${fmtInt(TRAP_DRAWS * roundShares(ROUND_ZONES)[0])} wobec ok. ${fmtInt(TRAP_DRAWS * roundShares(ROUND_ZONES)[1])}), a kreska uczciwego udziału stoi na ${fmtInt(TRAP_DRAWS / ROUND_ZONES)}. Przełącz na część całkowitą.`,
    demo: trap3Demo,
    fix: { lessonId: '4.16', text: 'Dowolny rozkład z ułamka' },
  },
];
