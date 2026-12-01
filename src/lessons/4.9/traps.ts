/**
 * Lekcja 4.9 — pułapki: „dłuższy okres = lepszy generator” (tabela okres kontra wynik BigCrush) i „losowe ziarna zawsze dają
 * rozłączne strumienie” (pierścień farmy; symulacja początków kawałków, nie rysunek „na oko”).
 */
import { fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import { DAY_S, GENS, MACHINES, PIECE, RATE, digitsOf, finite, pairsLog10 } from './model';
import { DEFAULT_FARM, farmScene, fmtPairs, pairsFormula, pow10, pow2, sci } from './scene';
import { initFarm, type SandboxState } from './sandbox';

// ───────────────────────────── 1. okres a jakość ─────────────────────────────
/** Wyniki zestawu BigCrush z literatury; RANDU (okres 2^29) i PCG32 (2^64) nie mają wpisu w katalogu okresów. */
interface Row { name: string; log2: number; text: string; pass: boolean; note: string }
const ROWS: Row[] = [
  { name: 'RANDU', log2: 29, text: pow2(29), pass: false, note: 'trójki na 15 płaszczyznach' },
  { name: 'xorshift32', log2: GENS.xs32.log2, text: `${pow2(GENS.xs32.log2)} − 1`, pass: false, note: 'liczne testy' },
  { name: 'Mersenne Twister', log2: GENS.mt.log2, text: `${pow2(GENS.mt.log2)} − 1`, pass: false, note: '2 testy liniowości' },
  { name: 'PCG32', log2: 64, text: pow2(64), pass: true, note: 'cały zestaw' },
  { name: GENS.xos256.name, log2: GENS.xos256.log2, text: `${pow2(GENS.xos256.log2)} − 1`, pass: true, note: 'cały zestaw' },
];
const sortedRows = (by: 'okres' | 'wynik'): Row[] =>
  [...ROWS].sort((a, b) => (by === 'okres' ? b.log2 - a.log2 : Number(b.pass) - Number(a.pass) || b.log2 - a.log2));
const ROW_Y = [3.4, 1.7, 0, -1.7, -3.4];
const demoPeriod: Demo<{ by: 'okres' | 'wynik' }> = {
  params: [{ id: 'sort', label: 'Sortuj według', kind: 'choice', default: 'okres', options: [{ value: 'okres', label: 'okresu (malejąco)' }, { value: 'wynik', label: 'wyniku zestawu BigCrush' }] }],
  init: (env) => ({ by: env.params.sort === 'wynik' ? 'wynik' : 'okres' }),
  view: ({ by }) => {
    const rows = sortedRows(by);
    const blocks: BlockItem[] = rows.map((r, i) => ({ key: `w-${r.name}`, pos: [1.2, ROW_Y[i], 0], size: [0.55, 0.55, 0.1], color: r.pass ? 'blue' : 'orange', info: `${r.name}: ${r.pass ? 'przechodzi' : 'nie przechodzi'}` }));
    const labels: LabelItem[] = [
      { key: 'h1', pos: [-10.5, 5.5, 0], text: 'generator', style: 'muted', anchor: 'left' },
      { key: 'h2', pos: [-4.4, 5.5, 0], text: by === 'okres' ? 'okres (malejąco)' : 'okres', style: 'muted', anchor: 'left' },
      { key: 'h3', pos: [1.2, 5.5, 0], text: 'zestaw BigCrush', style: 'muted', anchor: 'left' },
    ];
    rows.forEach((r, i) => {
      labels.push({ key: `a-${r.name}`, pos: [-10.5, ROW_Y[i], 0], text: r.name, style: 'normal', anchor: 'left' });
      labels.push({ key: `b-${r.name}`, pos: [-4.4, ROW_Y[i], 0], text: r.text, style: 'normal', anchor: 'left' });
      labels.push({ key: `c-${r.name}`, pos: [2.0, ROW_Y[i], 0], text: r.pass ? `tak: ${r.note}` : `nie: ${r.note}`, style: 'normal', color: r.pass ? 'blue' : 'orange', anchor: 'left' });
    });
    const actors: ActorSpec[] = [{ kind: 'blocks', id: 'wyniki', shape: 'box', items: blocks }, { kind: 'labels', id: 'podpisy', items: labels }];
    return { camera: { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 12, viewWidth: 22 }, actors, caption: by === 'okres' ? 'Okres rośnie od dołu do góry, a pomarańczowe „nie” stoją i na dole, i na górze.' : 'Posortowane według wyniku: okresy nie układają się w żaden porządek.' };
  },
  readouts: ({ by }): Readout[] => {
    const first = sortedRows(by)[0], longest = sortedRows('okres')[0];
    return [
      { label: 'najdłuższy okres', text: `${longest.name}: ${longest.pass ? 'przechodzi' : 'nie przechodzi'}`, strong: !longest.pass },
      { label: 'przechodzi cały zestaw', text: `${fmtInt(ROWS.filter((r) => r.pass).length)} z ${fmtInt(ROWS.length)}`, value: ROWS.filter((r) => r.pass).length },
      ...(by === 'wynik' ? [{ label: 'na górze listy', text: first.name }] : []),
    ];
  },
  intro: 'Przełącz sortowanie: według okresu, a potem według wyniku.',
};

// ───────────────────────────── 2. losowe ziarna ─────────────────────────────
const PERIOD_OPTIONS = [{ value: '64', label: `okres ${pow2(64)}` }, { value: '128', label: `okres ${pow2(128)}` }];
const keyOf = (v: unknown): 'xs64' | 'xor128' => (v === '128' ? 'xor128' : 'xs64');
interface FarmTrapState extends SandboxState { key: 'xs64' | 'xor128' }
const demoSeeds: Demo<FarmTrapState> = {
  params: [{ id: 'okres', label: 'Okres generatora', kind: 'choice', default: '64', options: PERIOD_OPTIONS }],
  init: (env) => ({ ...initFarm(DEFAULT_FARM, keyOf(env.params.okres), 'los', env), key: keyOf(env.params.okres) }),
  view: (s) => farmScene({ sim: s.sim, mode: 'los', reveal: true, title: `losowe ziarna, ${pow2(GENS[s.key].log2)}`, layout: { cx: -5.4, cy: -0.4, R: 3.4, zoomX: 0.9, zoomY: -0.4 } }),
  formulas: (s) => [pairsFormula(s.key)],
  readouts: (s): Readout[] => [
    { label: 'spodziewana liczba nakładających się par', text: fmtPairs(s.lgPairs), value: finite(s.lgPairs), strong: true, tag: s.key },
    { label: 'nakładające się pary w tym losowaniu', text: fmtInt(s.sim.pairs), value: s.sim.pairs },
  ],
  intro: `Przełącz okres z ${pow2(64)} na ${pow2(128)}. Zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inne losowanie.`,
};

const pairs64 = fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), GENS.xs64.log2));
const pairs128 = fmtPairs(pairsLog10(MACHINES, Math.log10(PIECE), GENS.xor128.log2));
const mtDigits = fmtInt(digitsOf(GENS.mt.log2));
/** Typowy odstęp najbliższej pary przy okresie 2¹²⁸ w długościach kawałka: okres / (n × (n − 1) × kawałek), wykładnik w dół. */
export const GAP128_EXP = Math.floor(-pairsLog10(MACHINES, Math.log10(PIECE), GENS.xor128.log2));

export const traps: Trap[] = [
  {
    id: '4.9-pulapka-dluzszy-okres',
    title: 'Dłuższy okres znaczy lepszy generator',
    claim: `„Mersenne Twister ma okres ${pow2(GENS.mt.log2)} − 1, więc bije xoshiro256** i PCG32.”`,
    body: `Okres mówi tylko, kiedy ciąg się powtórzy, a nie jak dobre są liczby przed powtórzeniem. RANDU miał okres ${pow2(29)} i trójki na 15 płaszczyznach (lekcja 4.5). Mersenne Twister, mimo okresu zapisanego liczbą o ${mtDigits} cyfrach, oblewa w zestawie testów BigCrush dwa testy liniowości (lekcja 4.10). PCG32 z okresem ${pow2(64)} przechodzi cały zestaw, a xorshift32 nie. Okres i jakość to dwie osobne cechy: długi okres jest potrzebny, ale niczego nie gwarantuje.`,
    watch: 'Kolumna okresu jest posortowana malejąco, a kolumna wyniku nie układa się w ten sam porządek: pomarańczowe „nie” stoją i na górze, i na dole. Przełącz sortowanie na wynik zestawu.',
    demo: demoPeriod,
    fix: { lessonId: '4.19', text: 'jak się bada generator' },
  },
  {
    id: '4.9-pulapka-losowe-ziarna',
    title: 'Losowe ziarna zawsze dają rozłączne strumienie',
    claim: '„Każda maszyna losuje 64-bitowe ziarno z zegara systemowego, więc szansa trafienia na ten sam kawałek jest znikoma.”',
    body: `Liczy się okres generatora i długość kawałków, a nie liczba możliwych ziaren. Kawałek to odcinek długości ${sci(Math.log10(PIECE), 2)} liczb (${fmtInt(RATE)} liczb na sekundę przez ${fmtInt(DAY_S)} s), a nie jeden punkt. Dwa kawałki nakładają się, gdy ich początki leżą bliżej niż długość kawałka, więc szansa dla jednej pary to 2 × długość kawałka / okres. Różnych par maszyn jest ${fmtInt((MACHINES * (MACHINES - 1)) / 2)}, a każda nakłada się z taką szansą, więc razem spodziewamy się tylu nakładających się par: maszyny × (maszyny − 1) × długość kawałka / okres. Przy okresie ${pow2(64)} spodziewamy się ${pairs64} nakładającej się pary w ciągu doby (średnio; w jednym losowaniu bywa ich mniej albo więcej), przy okresie ${pow2(128)} ${pairs128}. Pierścień na scenie jest schematem, ale pary liczy prawdziwa symulacja początków kawałków.`,
    watch: `Przy okresie ${pow2(64)} zwykle pojawia się kilka pomarańczowych punktów: to maszyny, których kawałki nakładają się na cudze, a pole powiększenia pokazuje najbliższą parę. Przełącz okres na ${pow2(128)}: nakładania nie ma, a najbliższa para leży ok. ${pow10(GAP128_EXP)} długości kawałka dalej (miliardy miliardów; dokładny odstęp zależy od losowania).`,
    demo: demoSeeds,
    fix: { lessonId: '4.20', text: 'ziarna w systemach równoległych' },
  },
];
