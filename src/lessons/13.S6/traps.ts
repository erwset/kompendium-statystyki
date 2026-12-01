/** Lekcja 13.S6 — pułapki: równy histogram, „kolizje to pech”, duplikaty w telemetrii. */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, Demo, LabelItem, SceneSpec, Trap } from '../../engine/types';
import {
  BIG_SESSIONS, EXP_BIG, EXP_RANDOM, LOOT_EXP, LOOT_SD, OPENS, RARE_P, S_LOOT, SEED_BITS, SEED_SPACE, SESSIONS, STEP_CFG,
  chiOf, drawLoot, emptyCells, pairsExpected, simulateDay, type Day, type Loot,
} from './model';
import { fmtExpected } from './sandbox';
import { CAM_TRAP, histActors, pText, pairActors } from './scene';

const lbl = (key: string, x: number, y: number, text: string, o: Partial<LabelItem> = {}): LabelItem => ({ key, pos: [x, y, 0.3], text, style: 'muted', ...o });

// ───────────── 1. równy histogram ─────────────
const histDemo: Demo<{ day: Day; top: boolean }> = {
  params: [{ id: 'gora', label: 'Punkt z górnych bitów LCG', kind: 'toggle', default: false }],
  init: (env) => ({ day: simulateDay(env, { ...STEP_CFG, gen: env.params.gora ? 'lcg-top' : 'lcg-mod' }), top: Boolean(env.params.gora) }),
  view: (s): SceneSpec => ({ camera: CAM_TRAP, actors: [
    ...histActors('hist', s.day.counts, -5.6, -3.6, 5, 5.6, false), ...pairActors('pary', s.day.table, 1.8, -3.6, 0.9, false, false),
    { kind: 'labels', id: 'tytuly', items: [lbl('h', -3.1, 3.4, 'histogram odrodzeń'), lbl('p', 4.5, 3.4, 'pary kolejnych odrodzeń')] },
  ], caption: s.top ? 'Punkt z górnych bitów: histogram równy i tablica par pełna.' : 'Punkt = stan mod 6: histogram równy, a połowa tablicy par pusta.' }),
  readouts: (s) => {
    const h = chiOf(s.day.counts), t = chiOf(s.day.table);
    return [
      { label: 'histogram (chi-kwadrat)', text: `${fmtFixed(h.statistic, 2)}, ${pText(h.pValue)}` },
      { label: 'tablica par (chi-kwadrat)', text: `${fmtFixed(t.statistic, 0)}, ${pText(t.pValue)}`, strong: true },
      { label: 'puste komórki tablicy par', text: fmtInt(emptyCells(s.day.table)), value: emptyCells(s.day.table) },
    ];
  },
};

// ───────────── 2. kolizje to pech ─────────────
const N0 = 1000, N1 = BIG_SESSIONS, X0 = -5.4, XW = 11.4, Y0 = -3.4, YH = 6.6;
const xOf = (n: number): number => X0 + ((Math.log10(n) - Math.log10(N0)) / (Math.log10(N1) - Math.log10(N0))) * XW;
interface CollState { n: number; bits: 31 | 64; pairs: number }
const collDemo: Demo<CollState> = {
  params: [
    { id: 'sesje', label: 'Sesji dziennie', kind: 'slider', default: SESSIONS, values: [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000], format: (v) => fmtInt(v) },
    { id: 'b64', label: 'Ziarno 64-bitowe', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const n = Number(env.params.sesje), bits = env.params.b64 ? 64 : 31;
    return { n, bits, pairs: simulateDay(env, { n, rush: 0, rushMs: 2000, source: 'skrot', bits, gen: 'splitmix64', spawns: false }).pairs };
  },
  view: (s): SceneSpec => {
    const yMax = Math.max(4, Math.ceil(s.pairs + 1)), yOf = (v: number): number => Y0 + (Math.min(v, yMax) / yMax) * YH;
    const pts = Array.from({ length: 31 }, (_, i) => N0 * (N1 / N0) ** (i / 30));
    const curve = (space: number): Array<[number, number, number]> => pts.map((n) => [xOf(n), yOf(pairsExpected(n, space)), 0.2]);
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'x', from: [X0, Y0, 0], to: [X0 + XW, Y0, 0], ticks: [1000, 10_000, 100_000].map((n) => ({ t: (xOf(n) - X0) / XW, label: fmtInt(n) })), title: 'sesji dziennie (skala logarytmiczna)' },
      { kind: 'axis', id: 'y', from: [X0, Y0, 0], to: [X0, Y0 + YH, 0], ticks: axisTicks([0, yMax], 4, fmtInt), tickDir: [-1, 0, 0], title: 'pary z tym samym ziarnem' },
      { kind: 'lines', id: 'krzywe', series: [
        { key: '31', points: curve(SEED_SPACE), color: 'orange', width: 3, opacity: s.bits === 31 ? 1 : 0.35 },
        { key: '64', points: curve(2 ** 64), color: 'blue', width: 3, opacity: s.bits === 64 ? 1 : 0.35 },
      ] },
      { kind: 'blocks', id: 'dane', shape: 'sphere', items: [{ key: 'obs', pos: [xOf(s.n), yOf(s.pairs), 0.3], size: 0.35, color: 'accent', info: `${fmtInt(s.n)} sesji: ${fmtCount(s.pairs, 'para', 'pary', 'par')} z tym samym ziarnem w tym losowaniu` }] },
      { kind: 'labels', id: 'podpisy', items: [
        lbl('31', X0 + XW, yOf(EXP_BIG) + 0.45, `oczekiwane, ${SEED_BITS} bitów`, { anchor: 'right', color: 'orange' }),
        lbl('64', X0 + XW, Y0 + 0.4, 'oczekiwane, 64 bity', { anchor: 'right', color: 'blue' }),
      ] },
    ];
    return { camera: CAM_TRAP, actors, caption: 'Krzywe: oczekiwane pary przy losowych ziarnach. Kropka: pary w jednym losowanym dniu.' };
  },
  readouts: (s) => [
    { label: 'pary z tym samym ziarnem (z danych)', text: fmtInt(s.pairs), value: s.pairs, strong: true },
    { label: `oczekiwane przy ${s.bits} bitach`, text: fmtExpected(pairsExpected(s.n, 2 ** s.bits)) },
  ],
};

// ───────────── 3. duplikaty ─────────────
const B0 = 800, B1 = 1300, LY0 = -3.4, LH = 6.8, lyOf = (v: number): number => LY0 + ((v - B0) / (B1 - B0)) * LH;
interface LootState { loot: Loot; dedup: boolean }
const seen = (s: LootState): number => s.loot.rare + (s.dedup ? 0 : s.loot.resent);
const lootDemo: Demo<LootState> = {
  params: [{ id: 'dedup', label: 'Deduplikacja po zdarzenie_id', kind: 'toggle', default: false }],
  init: (env) => ({ loot: drawLoot(env.rng(S_LOOT)), dedup: Boolean(env.params.dedup) }),
  view: (s): SceneSpec => {
    const v = seen(s), out = Math.abs(v - LOOT_EXP) > 2 * LOOT_SD, top = lyOf(Math.min(v, B1)), lo = lyOf(LOOT_EXP - 2 * LOOT_SD), hi = lyOf(LOOT_EXP + 2 * LOOT_SD);
    return { camera: CAM_TRAP, actors: [
      { kind: 'axis', id: 'y', from: [-3, LY0, 0], to: [-3, LY0 + LH, 0], ticks: axisTicks([B0, B1], 5, fmtInt), tickDir: [-1, 0, 0], title: 'rzadkie łupy w tygodniu' },
      { kind: 'plane', id: 'pas', center: [0.5, (lo + hi) / 2, -0.1], size: [7, hi - lo], normal: 'z', color: 'blueSoft', opacity: 0.5 },
      { kind: 'lines', id: 'ocz', series: [{ key: 'e', points: [[-3, lyOf(LOOT_EXP), 0.2], [4, lyOf(LOOT_EXP), 0.2]], color: 'accent', width: 3 }] },
      { kind: 'blocks', id: 'slupek', shape: 'box', items: [{ key: 'r', pos: [0.5, (LY0 + top) / 2, 0], size: [1.6, Math.max(0.001, top - LY0), 0.2], color: out ? 'orange' : 'blue', info: `${fmtInt(v)} rzadkich łupów w logu` }] },
      { kind: 'labels', id: 'podpisy', items: [
        lbl('e', 4.1, lyOf(LOOT_EXP), `oczekiwane ${fmtInt(LOOT_EXP)}`, { anchor: 'left', color: 'accent' }),
        lbl('p', 4.1, hi + 0.35, 'pas ± 2 odchylenia', { anchor: 'left', color: 'blue' }),
        lbl('v', 0.5, Math.min(top, lyOf(B1)) + 0.4, fmtInt(v), { style: 'value', color: out ? 'orange' : 'blue' }),
      ] },
    ], caption: s.dedup ? 'Po usunięciu powtórzonych zdarzenie_id słupek wraca do pasa przypadku.' : 'Log tygodnia z ponowionymi wysyłkami: słupek wystaje ponad pas przypadku.' };
  },
  readouts: (s) => {
    const v = seen(s), z = (v - LOOT_EXP) / LOOT_SD;
    return [
      { label: 'rzadkie łupy w logu', text: fmtInt(v), value: v, strong: true },
      { label: 'w tym powtórzone zdarzenie_id', text: fmtInt(s.dedup ? 0 : s.loot.resent) },
      { label: 'odchylenia od oczekiwania', text: fmtFixed(z, 2), value: z },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '13.S6-t1', title: 'Równy histogram', claim: '„Histogram jest równy, więc generator jest dobry.”',
    body: 'Kusi, bo to najprostszy i najbardziej widoczny test. Ale równomierność to jedna własność: mówi, jak często wypada każdy punkt, a nic nie mówi o kolejności. Przy punkcie = stan mod 6 histogram jest równy, a po punkcie parzystym zawsze przychodzi nieparzysty — połowa tablicy par stoi pusta.',
    watch: 'Przełącz „Punkt z górnych bitów LCG”: histogram w obu ustawieniach jest równy, a tablica par raz ma połowę pustą, raz jest pełna.',
    demo: histDemo, fix: { lessonId: '4.19', text: 'jak się bada generator' },
  },
  {
    id: '13.S6-t2', title: 'Kolizje to pech', claim: `„Kolizje to pech — przy ${fmtNum(SEED_SPACE / 1e9, 1)} mld możliwości po prostu trafiło.”`,
    body: `Kusi, bo 2³¹ brzmi jak dużo. Ale kotwica z paradoksu urodzin to ${fmtFixed(EXP_RANDOM, 3)} pary dziennie przy ${fmtInt(SESSIONS)} sesjach; dziesiątki par to nie pech, tylko mechanizm. W drugą stronę też: przy ${fmtInt(BIG_SESSIONS)} sesji dziennie i dobrych ${SEED_BITS}-bitowych ziarnach ${fmtInt(BIG_SESSIONS)} × ${fmtInt(BIG_SESSIONS - 1)} / 2 / ${fmtInt(SEED_SPACE)} = ${fmtFixed(EXP_BIG, 2)} pary dziennie — kolizje są codziennością.`,
    watch: 'Przesuwaj „Sesji dziennie” (ziarno ze skrótu, 31 bitów): oczekiwane kolizje rosną z kwadratem liczby sesji. Włącz „Ziarno 64-bitowe” — znikają.',
    demo: collDemo, fix: { lessonId: '2.15', text: 'paradoks urodzin' },
  },
  {
    id: '13.S6-t3', title: 'Duplikaty to nie moja sprawa', claim: '„Duplikaty w telemetrii to nie moja sprawa — badam generator.”',
    body: `Kusi, bo pytanie jest o generator. Ale ponowione wysyłki potrafią udawać nadmiar rzadkich zdarzeń. Tydzień: ${fmtInt(OPENS)} otwarć skrzyni, rzadki łup w ${fmtNum(RARE_P * 100)}% — oczekiwane ${fmtInt(LOOT_EXP)}. Pakiet z rzadkim łupem bywa wysłany drugi raz z tym samym zdarzenie_id i wtedy log ma nadwyżkę, choć generator działa dobrze. Najpierw rodziny A i B z katalogu typowych błędów: co jest wierszem i jak dane trafiły do tabeli.`,
    watch: 'Włącz „Deduplikacja po zdarzenie_id”: nadwyżka rzadkich łupów znika, słupek wraca do pasa przypadku.',
    demo: lootDemo, fix: { lessonId: '12.11', text: 'duplikaty w danych' },
  },
];
