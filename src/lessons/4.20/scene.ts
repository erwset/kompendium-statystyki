/**
 * Lekcja 4.20 — sceny: mapa wyboru, oś entropii, wykres kolizji, wachlarz taśm, tabela narzędzi, atak na ziarno z zegara.
 * Kolory części 4: niebieski = dobry wybór / zwykły przebieg, pomarańczowy = zagrożenie / zły wybór, accent = kryptograficzny i bieżący element.
 */
import { MINUS, fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, CameraSpec, Color, LabelItem, LiveFormula, ParamDef, SceneSpec, Vec3 } from '../../engine/types';
import {
  CLOCKS, CRYPTO_SEED_BITS, FAN, GOOD_SEED_BITS, MT_WORDS, SEC_DAY, SEC_YEAR, TOKENS_SHOWN, WINDOWS,
  clockText, collisionChance, commonNeighborDiffs, distinctTapes, entropyBits, expectedCollisions, hex8, pairsOf, procsFor50, roundThousands, seedCount,
  type AttackProgress, type ClockId, type FanMode, type TokenSource, type WindowId,
} from './model';

export const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 14, viewWidth: 16 };

// ───────────── napisy liczb ─────────────

/** Entropia zawsze z jednym miejscem: „16,4 bitu”. */
export const fmtBits = (b: number): string => `${fmtFixed(b, 1)} bitu`;

/** Duża liczba: do miliona w całości, dalej „3,7 × 10^9”. */
export function fmtSci(x: number): string {
  if (x < 1e6) return fmtInt(Math.round(x));
  let e = Math.floor(Math.log10(x)), m = Math.round((x / 10 ** e) * 10) / 10;
  if (m >= 10) { m /= 10; e += 1; }
  return `${fmtNum(m, 1)} × 10^${e}`;
}

/** Szansa: trzy cyfry znaczące w procentach („1,16%”, „68,8%”), bardzo mała — „1 na 3,7 × 10^9”. */
export function fmtChance(p: number): string {
  if (p >= 0.9995) return 'prawie 100%';
  if (p >= 1e-5) {
    const pct = p * 100;
    return `${fmtFixed(pct, Math.max(0, 2 - Math.floor(Math.log10(pct))))}%`;
  }
  return `1 na ${fmtSci(1 / p)}`;
}

/** Czas przeszukania. */
export function fmtDuration(sec: number): string {
  if (sec < 1e-3) return 'poniżej 1 ms';
  if (sec < 1) return `${fmtInt(Math.round(sec * 1000))} ms`;
  if (sec < 120) return `${fmtNum(sec, 1)} s`;
  if (sec < 7200) return `${fmtNum(sec / 60, 1)} min`;
  if (sec < 2 * SEC_DAY) return `${fmtNum(sec / 3600, 1)} godz.`;
  if (sec < 2 * SEC_YEAR) return `${fmtInt(Math.round(sec / SEC_DAY))} dni`;
  const y = sec / SEC_YEAR;
  return y < 1e6 ? fmtCount(Math.round(y), 'rok', 'lata', 'lat') : `${fmtSci(y)} lat`;
}

/** Liczba możliwych ziaren 2^bity: do 32 bitów w całości, dalej w przybliżeniu. */
export const fmtSeedSpace = (bits: number): string => (bits <= 32 ? fmtInt(2 ** bits) : `ok. ${fmtSci(2 ** bits)}`);

const label = (key: string, pos: Vec3, text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, ...extra });

// ───────────── mapa wyboru ─────────────

const COL = { a: -3.2, b: 1.15, c: 5.5 } as const;
const COL_W = 4.2, ROW_TOP = 2.8, ROW_BOT = -2.6, ROW_H = 5.2, CARD_W = 3.9;

export interface Card { id: string; col: keyof typeof COL; y: number; text: string; note: string; color: Color }

/** Karty mapy: 'start' — krok 1, 'full' — odpowiedź (krok 6). */
export function mapCards(which: 'none' | 'start' | 'full', clockBits: number): Card[] {
  if (which === 'none') return [];
  if (which === 'start') return [
    { id: 'pcg', col: 'a', y: 3.9, text: 'PCG64 + ziarno w logu', note: 'testy zdane', color: 'blue' },
    { id: 'mt', col: 'b', y: 3.9, text: 'Mersenne Twister', note: `${fmtCount(MT_WORDS, 'wynik', 'wyniki', 'wyników')} → stan`, color: 'orange' },
    { id: 'krypto', col: 'b', y: -1.2, text: 'kryptograficzny', note: 'nie do przewidzenia', color: 'accent' },
  ];
  return [
    { id: 'pcg', col: 'a', y: 3.9, text: 'PCG64 + ziarno w logu', note: '(2) symulacja', color: 'blue' },
    { id: 'zegar-a', col: 'a', y: 1.9, text: 'random + zegar', note: 'psuje wyniki', color: 'orange' },
    { id: 'gra', col: 'a', y: -1.2, text: 'generator gry', note: '(4) iskry, kroki', color: 'blue' },
    { id: 'rand', col: 'a', y: -3.2, text: 'RAND()', note: '(5) eksploracja', color: 'blue' },
    { id: 'mt', col: 'b', y: 3.9, text: 'random + zegar', note: `groźne: ${fmtBits(clockBits)}`, color: 'orange' },
    { id: 'krypto', col: 'b', y: -1.2, text: 'kryptograficzny', note: '(1) tokeny', color: 'accent' },
    { id: 'skrot', col: 'c', y: 0.6, text: 'skrót z solą', note: '(3) próba 5%', color: 'blue' },
  ];
}

export function mapScene(cards: Card[], caption: string): SceneSpec {
  const fields: ActorSpec[] = [
    { kind: 'plane', id: 'pole-a-gora', center: [COL.a, ROW_TOP, -0.2], size: [COL_W, ROW_H], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
    { kind: 'plane', id: 'pole-a-dol', center: [COL.a, ROW_BOT, -0.2], size: [COL_W, ROW_H], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
    { kind: 'plane', id: 'pole-b-gora', center: [COL.b, ROW_TOP, -0.2], size: [COL_W, ROW_H], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
    { kind: 'plane', id: 'pole-b-dol', center: [COL.b, ROW_BOT, -0.2], size: [COL_W, ROW_H], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
    { kind: 'plane', id: 'pole-c', center: [COL.c, (ROW_TOP + ROW_BOT) / 2, -0.2], size: [COL_W, ROW_TOP - ROW_BOT + ROW_H], normal: 'z', color: 'floor', opacity: 0.6, outline: true },
  ];
  const heads: LabelItem[] = [
    label('pyt-zgad', [(COL.a + COL.b) / 2, 6.75, 0], 'Czy ktoś zyska na zgadnięciu liczby?', { style: 'title', keepLit: true }),
    label('pyt-staly', [COL.c, 6.75, 0], 'Stały dla gracza?', { style: 'title', keepLit: true }),
    label('kol-a', [COL.a, 5.95, 0], 'nie', { style: 'value', keepLit: true }),
    label('kol-b', [COL.b, 5.95, 0], 'tak', { style: 'value', keepLit: true }),
    label('kol-c', [COL.c, 5.95, 0], 'zawsze ten sam wynik', { style: 'muted', keepLit: true }),
    label('wiersz-gora-pyt', [-6.65, ROW_TOP + 0.5, 0], 'odtworzyć?', { style: 'muted', keepLit: true }),
    label('wiersz-gora', [-6.65, ROW_TOP - 0.1, 0], 'tak', { style: 'value', keepLit: true }),
    label('wiersz-dol-pyt', [-6.65, ROW_BOT + 0.5, 0], 'odtworzyć?', { style: 'muted', keepLit: true }),
    label('wiersz-dol', [-6.65, ROW_BOT - 0.1, 0], 'nie', { style: 'value', keepLit: true }),
  ];
  const actors: ActorSpec[] = [...fields, { kind: 'labels', id: 'mapa-naglowki', items: heads }];
  actors.push({
    kind: 'blocks', id: 'karty', shape: 'box',
    items: cards.map((c) => ({ key: c.id, pos: [COL[c.col], c.y, 0] as Vec3, size: [CARD_W, 0.8, 0.1] as Vec3, color: c.color, opacity: 0.45, tags: [c.id], info: `${c.text}: ${c.note}` })),
  });
  actors.push({
    kind: 'labels', id: 'karty-napisy',
    items: cards.flatMap((c) => [
      label(`${c.id}-t`, [COL[c.col], c.y, 0.1], c.text, { color: 'ink', tags: [c.id] }),
      label(`${c.id}-n`, [COL[c.col], c.y - 0.75, 0.1], c.note, { style: 'muted', tags: [c.id] }),
    ]),
  });
  return { camera: CAM, actors, caption };
}

// ───────────── oś entropii ─────────────

const BX0 = -6.5, BX1 = 7, AXIS_Y = -0.5;
const bx = (bits: number): number => BX0 + (bits / CRYPTO_SEED_BITS) * (BX1 - BX0);

export function entropyScene(clock: ClockId, win: WindowId, rate: number, capBits: number | null = null): SceneSpec {
  const count = seedCount(clock, win), raw = entropyBits(count);
  const bits = capBits === null ? raw : Math.min(raw, capBits);
  const tried = capBits === null ? count : Math.min(count, 2 ** capBits);
  const secDay = entropyBits(SEC_DAY), msDay = entropyBits(SEC_DAY * 1000);
  const refs: Array<{ key: string; b: number; y: number; text: string; color: Color; anchor?: 'right' }> = [
    { key: 'sek', b: secDay, y: 1.0, text: `sekunda w dobie: ${fmtBits(secDay)}`, color: 'orange' },
    { key: 'ms', b: msDay, y: 2.2, text: `milisekunda w dobie: ${fmtBits(msDay)}`, color: 'orange' },
    { key: 'b32', b: GOOD_SEED_BITS, y: 3.4, text: `porządne ziarno: ${fmtCount(GOOD_SEED_BITS, 'bit', 'bity', 'bitów')}`, color: 'blue' },
    { key: 'b128', b: CRYPTO_SEED_BITS, y: 1.0, text: `secrets.randbits(${CRYPTO_SEED_BITS}): ${fmtCount(CRYPTO_SEED_BITS, 'bit', 'bity', 'bitów')}`, color: 'accent', anchor: 'right' },
  ];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-bity', from: [BX0, AXIS_Y, 0], to: [BX1, AXIS_Y, 0], ticks: [0, 32, 64, 96, 128].map((b) => ({ t: b / CRYPTO_SEED_BITS, label: fmtInt(b) })), title: 'entropia ziarna [bity]' },
    { kind: 'lines', id: 'kreski', series: [
      ...refs.map((r) => ({ key: r.key, points: [[bx(r.b), AXIS_Y, 0], [bx(r.b), r.y - 0.3, 0]] as Vec3[], color: r.color, width: 2 })),
      { key: 'teraz', points: [[bx(bits), AXIS_Y, 0.1], [bx(bits), -1.9, 0.1]], color: 'accent', width: 4, tags: ['entropia'] },
    ] },
    { kind: 'blocks', id: 'znacznik', shape: 'sphere', items: [{ key: 'teraz', pos: [bx(bits), AXIS_Y, 0.1], size: 0.35, color: 'accent', tags: ['entropia'], info: `ustawienie: ${fmtBits(bits)}` }] },
    { kind: 'labels', id: 'podpisy-entropii', items: [
      ...refs.map((r) => label(r.key, [r.anchor ? BX1 : bx(r.b), r.y, 0], r.text, { color: r.color, anchor: r.anchor })),
      label('teraz', [bx(bits), -2.05, 0], `ustawienie: ${fmtBits(bits)}`, { style: 'value', color: 'accent', anchor: 'top', tags: ['entropia'] }),
      label('licznik', [BX0, -3.6, 0], `możliwych ziaren do sprawdzenia: ${fmtInt(tried)}`, { style: 'value', anchor: 'left', tags: ['liczba'] }),
      label('czas', [BX0, -4.5, 0], `przy ${rate >= 1e9 ? 'miliardzie' : 'milionie'} prób na sekundę: ${fmtDuration(tried / rate)}`, { anchor: 'left' }),
    ] },
  ];
  return { camera: CAM, actors, caption: `Ziarno = ${CLOCKS[clock].label} startu, atakujący zna ${WINDOWS[win].acc}. Każdy bit więcej podwaja pracę atakującego.` };
}

// ───────────── wykres kolizji ─────────────

const CX0 = -5.5, CX1 = 7, CY0 = -4.5, CY1 = 4.5;

export interface CollisionMark { key: string; n: number; bits: number; text: string }

export function collisionScene(opts: { dmin: number; dmax: number; curves: number[]; marks: CollisionMark[]; show50?: number | null; caption: string }): SceneSpec {
  const { dmin, dmax } = opts;
  const cx = (n: number): number => CX0 + ((Math.log10(n) - dmin) / (dmax - dmin)) * (CX1 - CX0);
  const cy = (p: number): number => CY0 + p * (CY1 - CY0);
  const color = (bits: number): Color => (bits <= 32 ? 'orange' : 'blue');
  const PTS = 120;
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os-procesy', from: [CX0, CY0, 0], to: [CX1, CY0, 0],
      ticks: Array.from({ length: dmax - dmin + 1 }, (_, i) => ({ t: i / (dmax - dmin), label: fmtInt(10 ** (dmin + i)) })), title: 'liczba procesów (skala logarytmiczna)' },
    { kind: 'axis', id: 'os-szansa', from: [CX0, CY0, 0], to: [CX0, CY1, 0], ticks: [0, 25, 50, 75, 100].map((v) => ({ t: v / 100, label: `${v}%` })), tickDir: [-1, 0, 0], title: 'szansa kolizji' },
    { kind: 'lines', id: 'krzywe', series: [
      ...opts.curves.map((bits) => ({
        key: `k${bits}`, color: color(bits), width: 3, tags: ['szansa'],
        points: Array.from({ length: PTS }, (_, i) => { const n = 10 ** (dmin + (i / (PTS - 1)) * (dmax - dmin)); return [cx(n), cy(collisionChance(n, bits)), 0] as Vec3; }),
      })),
      { key: 'p50', points: [[CX0, cy(0.5), -0.05], [CX1, cy(0.5), -0.05]], color: 'muted', width: 1, dashed: true },
    ] },
  ];
  // legenda nad wykresem, po prawej (punkty i ich podpisy zostają w polu wykresu)
  const labels: LabelItem[] = opts.curves.map((bits, i) =>
    label(`k${bits}`, [CX1, CY1 + 0.8 + i * 0.65, 0], `ziarna ${bits}-bitowe`, { color: color(bits), anchor: 'right' }));
  const b50 = opts.show50 ?? null;
  if (b50 !== null) {
    const n50 = procsFor50(b50);
    if (n50 >= 10 ** dmin && n50 <= 10 ** dmax) {
      (actors[2] as { series: unknown[] }).series.push({ key: 'n50', points: [[cx(n50), CY0, -0.05], [cx(n50), cy(0.5), -0.05]], color: 'accent', width: 2, dashed: true });
      labels.push(label('n50', [cx(n50) + 0.15, cy(0.5) - 0.4, 0], `50%: ok. ${fmtInt(roundThousands(n50) || Math.round(n50))}`, { color: 'accent', anchor: 'left' }));
    }
  }
  actors.push({ kind: 'blocks', id: 'punkty', shape: 'sphere', items: opts.marks.map((m) => ({ key: m.key, pos: [cx(m.n), cy(collisionChance(m.n, m.bits)), 0.1] as Vec3, size: 0.3, color: 'accent', tags: ['szansa'], info: m.text })) });
  for (const m of opts.marks) {
    const x = cx(m.n), y = cy(collisionChance(m.n, m.bits));
    const low = y < CY0 + 0.8;
    labels.push(!low || x > 2
      ? label(m.key, [x - 0.25, low ? y + 0.45 : y, 0.1], m.text, { style: 'value', color: 'accent', anchor: 'right' })
      : x < -3
        ? label(m.key, [x + 0.25, y + 0.45, 0.1], m.text, { style: 'value', color: 'accent', anchor: 'left' })
        : label(m.key, [x, y + 0.35, 0.1], m.text, { style: 'value', color: 'accent', anchor: 'bottom' }));
  }
  actors.push({ kind: 'labels', id: 'podpisy-kolizji', items: labels });
  return { camera: CAM, actors, caption: opts.caption };
}

// ───────────── wachlarz taśm ─────────────

const ROW0 = 3.4, ROW_DY = 0.8, NUM_DX = 0.85;
export interface FanPanel { prefix: string; cx: number; mode: FanMode; tapes: number[][]; title: string; subtitle: string }

export function fanFooter(mode: FanMode, tapes: number[][]): string {
  if (mode === 'klon') return fmtCount(FAN, 'identyczna taśma', 'identyczne taśmy', 'identycznych taśm');
  if (mode === 'spawn') return fmtCount(distinctTapes(tapes), 'różna taśma', 'różne taśmy', 'różnych taśm');
  const d = commonNeighborDiffs(tapes);
  return d ? `różnica sąsiednich: ${d.map((v) => fmtInt(v)).join(', ')}` : 'różnice sąsiednich taśm są różne';
}

export function fanScene(panels: FanPanel[], caption: string): SceneSpec {
  const actors: ActorSpec[] = [];
  for (const p of panels) {
    const color: Color = p.mode === 'spawn' ? 'blue' : 'orange';
    const x0 = p.cx - 1.6;
    actors.push({ kind: 'blocks', id: `${p.prefix}-tasmy`, shape: 'box', items: p.tapes.map((t, k) => ({
      key: `t${k}`, pos: [x0 + ((t.length - 1) * NUM_DX) / 2, ROW0 - k * ROW_DY, -0.1] as Vec3, size: [t.length * NUM_DX + 0.3, 0.6, 0.1] as Vec3,
      color, opacity: 0.35, tags: [p.mode], info: `proces ${k + 1}: ${t.join(', ')}` })) });
    actors.push({ kind: 'labels', id: `${p.prefix}-napisy`, items: [
      label('tytul', [p.cx + 0.5, 5.9, 0], p.title, { style: 'title', keepLit: true }),
      label('pod', [p.cx + 0.5, 5.1, 0], p.subtitle, { style: 'muted', keepLit: true }),
      ...p.tapes.flatMap((t, k) => [
        label(`p${k}`, [p.cx - 2.05, ROW0 - k * ROW_DY, 0], `proces ${k + 1}`, { style: 'muted', anchor: 'right' }),
        ...t.map((v, j) => label(`l${k}-${j}`, [x0 + j * NUM_DX, ROW0 - k * ROW_DY, 0.1], fmtInt(v), { color: 'ink', tags: [p.mode] })),
      ]),
      label('stopka', [p.cx + 0.5, ROW0 - FAN * ROW_DY - 0.3, 0], fanFooter(p.mode, p.tapes), { style: 'value', color, tags: [p.mode] }),
    ] });
  }
  return { camera: CAM, actors, caption };
}

// ───────────── tabela narzędzi ─────────────

export const TOOLS: Array<[string, string, string]> = [
  ['Python random', `Mersenne Twister; przewidywalny po ${fmtInt(MT_WORDS)} wynikach`, 'symulacje, nie tokeny'],
  ['Python secrets, os.urandom', 'kryptograficzny generator systemu', 'tokeny, hasła, klucze'],
  ['numpy default_rng() → Generator', 'PCG64 (stan 128 bitów), ziarna przez SeedSequence', 'symulacje, także równoległe (spawn)'],
  ['numpy random.seed, RandomState', 'Mersenne Twister, jeden stan globalny', 'tylko stary kod'],
  ['.NET System.Random bez ziarna', 'xoshiro256** (od .NET 6)', 'gry, symulacje'],
  ['.NET System.Random(ziarno)', 'stary algorytm odejmujący Knutha', 'zgodność ze starymi programami'],
  ['.NET RandomNumberGenerator', 'kryptograficzny', 'tokeny'],
  ['Unity UnityEngine.Random', 'xorshift128, jeden stan dla całej gry', 'efekty'],
  ['Unity Unity.Mathematics.Random', 'xorshift32 w obiekcie, ziarno ≠ 0', 'efekty, osobno dla obiektu'],
  ['BigQuery RAND()', 'bez ziarna, co uruchomienie inny wynik', 'jednorazowa podpróba'],
  ['BigQuery FARM_FINGERPRINT', 'skrót FarmHash, 64 bity, powtarzalny', 'stała próba z solą'],
  ['BigQuery GENERATE_UUID()', 'losowy identyfikator UUID w wersji 4', 'identyfikatory'],
];

export function toolsScene(): SceneSpec {
  return {
    camera: CAM, actors: [],
    overlays: [{ kind: 'table', id: 'narzedzia', title: 'Co stoi za nazwą funkcji', placement: 'full', columns: ['generator', 'do czego'],
      rows: TOOLS.map(([name, gen, use]) => ({ header: name, cells: [{ text: gen }, { text: use }] })) }],
    caption: 'Ta sama nazwa klasy może kryć dwa różne algorytmy.',
  };
}

// ───────────── atak na ziarno z zegara ─────────────

export interface AttackView { source: TokenSource; second: number; tokens: number[]; progress: AttackProgress; predicted: number | null }

const SOURCE_TEXT: Record<TokenSource, string> = {
  mt: 'Python random.seed(sekunda), token = getrandbits(32)',
  pcg: 'PCG32 z ziarnem = sekunda startu',
  secrets: 'secrets: liczby z systemowego źródła entropii',
};

export function attackScene(a: AttackView, caption: string): SceneSpec {
  const tokenRows: LabelItem[] = a.tokens.slice(0, TOKENS_SHOWN).map((t, i) =>
    label(`tok${i}`, [-4.5, 3.4 - i * 0.9, 0.1], `token ${i + 1}: ${hex8(t)}`, { anchor: 'left', color: 'ink', tags: ['tokeny'] }));
  const done = a.progress.done;
  tokenRows.push(label('tok3', [-4.5, 3.4 - TOKENS_SHOWN * 0.9, 0.1], done ? `token ${TOKENS_SHOWN + 1} (wydany później): ${hex8(a.tokens[TOKENS_SHOWN])}` : `token ${TOKENS_SHOWN + 1}: jeszcze nie wydany`, { anchor: 'left', color: 'ink', tags: ['tokeny'] }));
  const frac = Math.min(1, a.progress.tried / SEC_DAY);
  const result = a.progress.found !== null
    ? `znalezione ziarno: ${fmtInt(a.progress.found)} (start o ${clockText(a.progress.found)})`
    : done ? `żadne z ${fmtInt(SEC_DAY)} ziaren nie pasuje` : 'atakujący jeszcze szuka';
  const pred = a.predicted === null ? '' : `przewidziany token ${TOKENS_SHOWN + 1}: ${hex8(a.predicted)} — ${a.predicted === a.tokens[TOKENS_SHOWN] ? 'zgodny z serwerem' : 'niezgodny'}`;
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'tasma-tokenow', shape: 'box', items: Array.from({ length: TOKENS_SHOWN + 1 }, (_, i) => ({
      key: `tok${i}`, pos: [-0.5, 3.4 - i * 0.9, -0.1] as Vec3, size: [9, 0.65, 0.1] as Vec3, color: (i < TOKENS_SHOWN ? 'blue' : 'neutral') as Color, opacity: 0.3, tags: ['tokeny'] })) },
    { kind: 'plane', id: 'pasek-tlo', center: [0, -1.0, -0.2], size: [10, 0.5], normal: 'z', color: 'grid', opacity: 0.5, outline: true },
    { kind: 'blocks', id: 'pasek', shape: 'box', items: [{ key: 'postep', pos: [-5 + 5 * frac, -1.0, 0] as Vec3, size: [Math.max(0.001, 10 * frac), 0.5, 0.1] as Vec3, color: 'accent', tags: ['proby'], info: `sprawdzone ziarna: ${fmtInt(a.progress.tried)}` }] },
    { kind: 'labels', id: 'atak-napisy', items: [
      label('tytul', [0, 5.6, 0], 'Serwer: ziarno = sekunda startu w dobie', { style: 'title', keepLit: true }),
      label('zrodlo', [0, 4.7, 0], SOURCE_TEXT[a.source], { style: 'muted', keepLit: true }),
      ...tokenRows,
      label('proby', [0, -1.75, 0], `sprawdzone ziarna: ${fmtInt(a.progress.tried)} z ${fmtInt(SEC_DAY)}`, { style: 'value', color: 'accent', anchor: 'top', tags: ['proby'] }),
      label('wynik', [0, -3.1, 0], result, { style: 'value', color: a.progress.found !== null ? 'orange' : 'blue' }),
      ...(pred ? [label('przewidziany', [0, -4.0, 0], pred, { color: 'orange' })] : []),
    ] },
  ];
  return { camera: CAM, actors, caption };
}

// ───────────── suwaki i wzory (wspólne dla kroków i piaskownicy) ─────────────

export const CLOCK_PARAMS: ParamDef[] = [
  { id: 'zegar', label: 'Dokładność zegara', help: 'Z jaką dokładnością serwer odczytuje czas startu, który staje się ziarnem.', kind: 'choice', default: 's',
    options: [{ value: 's', label: 'sekunda' }, { value: 'ms', label: 'milisekunda' }, { value: 'us', label: 'mikrosekunda' }] },
  { id: 'okno', label: 'Okno, które zna atakujący', help: 'W jakim przedziale czasu atakujący wie, że serwer wystartował.', kind: 'choice', default: 'd',
    options: [{ value: 'h', label: 'godzina' }, { value: 'd', label: 'doba' }, { value: 'y', label: 'rok' }] },
];

/** Trzy cyfry znaczące: „0,0116”, „1,16”, „762 939”; bardzo małe — „2,7 × 10^−10”. */
export function fmtSig(x: number): string {
  if (x >= 1000) return fmtInt(Math.round(x));
  if (x >= 1e-4) return fmtFixed(x, Math.max(0, 2 - Math.floor(Math.log10(x))));
  let e = Math.floor(Math.log10(x)), m = Math.round((x / 10 ** e) * 10) / 10;
  if (m >= 10) { m /= 10; e += 1; }
  return `${fmtNum(m, 1)} × 10^${MINUS}${-e}`;
}

export function entropyFormulas(clock: ClockId, win: WindowId, capBits: number | null = null): LiveFormula[] {
  const sec = WINDOWS[win].sec, per = CLOCKS[clock].perSec, n = seedCount(clock, win);
  const clipped = capBits !== null && n > 2 ** capBits;
  type Term = { label: string; value: number; text: string; tag?: string };
  const nTerm: Term = { label: 'liczba możliwych ziaren', value: n, text: fmtInt(n), ...(clipped ? {} : { tag: 'liczba' }) };
  const out: LiveFormula[] = [{ result: nTerm, expr: [{ label: 'sekundy w oknie', value: sec, text: fmtInt(sec) }, '×', { label: 'odczyty zegara na sekundę', value: per, text: fmtInt(per) }] }];
  let used: Term = nTerm;
  if (clipped) {
    const cap = 2 ** capBits;
    used = { label: `liczba możliwych ziaren (ziarno ${capBits}-bitowe)`, value: cap, text: fmtInt(cap), tag: 'liczba' };
    out.push({ result: used, expr: ['najwyżej 2 do potęgi', { label: 'bity ziarna', value: capBits, text: fmtInt(capBits) }],
      note: `Zegar daje ${fmtInt(n)} możliwości, ale ziarno ${capBits}-bitowe ma tylko ${fmtInt(cap)} wartości, więc reszta się na siebie nakłada.` });
  }
  const h = entropyBits(used.value);
  out.push({ result: { label: 'entropia ziarna [bity]', value: h, text: fmtFixed(h, 1), tag: 'entropia' }, expr: ['log₂(', used, ')'] });
  return out;
}

export function collisionFormulas(n: number, bits: number): LiveFormula[] {
  const pairs = pairsOf(n), lam = expectedCollisions(n, bits), p = collisionChance(n, bits);
  const pairTerm = { label: 'liczba par procesów', value: pairs, text: fmtInt(pairs) };
  const lamTerm = { label: 'spodziewana liczba kolizji', value: lam, text: fmtSig(lam) };
  return [
    { result: pairTerm, expr: [{ label: 'procesy', value: n, text: fmtInt(n) }, '×', { label: '(procesy − 1)', value: n - 1, text: fmtInt(n - 1) }, '/', '2'] },
    { result: lamTerm, expr: [pairTerm, '/', { label: 'liczba możliwych ziaren', value: 2 ** bits, text: fmtSeedSpace(bits) }] },
    { result: { label: 'szansa co najmniej jednej kolizji', value: p, text: fmtChance(p), tag: 'szansa' }, expr: ['1 − e^(−', lamTerm, ')'],
      note: 'e ≈ 2,718 — podstawa logarytmu naturalnego.' },
  ];
}
