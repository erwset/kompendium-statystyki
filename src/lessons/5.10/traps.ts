/**
 * Lekcja 5.10 — pułapki. Pokazy płaskie (ortho).
 * 1: „zero to zero” — 1 000 symulowanych testów po 400 sesji i histogram liczby zawieszeń.
 * 2: nadpróbkowanie bez wag — odsetki w tabeli próby (te same dane co w kroku ${stepNo('klasy')}) z wagami i bez.
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import {
  CLASS_NAMES, DEFAULT_SEED_X, HANGS, HANGS_BY, N, N_BETA, P_HANG, RATE, SIZES, WEIGHT, drawHangs, drawOver, overStats, shareNoWeights, shareWeighted, simulateTests, stepNo, trueShare, zeroChance,
  type OverStats,
} from './model';
import { chance, histScene, pct, sharesScene } from './scene';

// ── 1. zero to zero ──
export const REPS = 1000;
const BINS = 6;
const P_DEFAULT = Math.round(100 * P_HANG * 1000) / 1000;
const P_VALUES = [0.05, 0.1, 0.2, 0.3, 0.5, 0.75, 1];
const pOf = (env: Env): number => Number(env.params.szansa ?? P_DEFAULT) / 100;

export const demoZero: Demo<{ tests: number[]; counts: number[] }> = {
  params: [{ id: 'szansa', label: 'Prawdziwa szansa zawieszenia w buildzie', kind: 'slider', default: P_DEFAULT, min: P_VALUES[0], max: P_VALUES[P_VALUES.length - 1], values: P_VALUES, format: (v) => `${fmtNum(v, 3)}%` }],
  init: (env) => {
    const tests = simulateTests(env, pOf(env), N_BETA, REPS), counts = Array(BINS).fill(0) as number[];
    for (const k of tests) counts[Math.min(k, BINS - 1)]++;
    return { tests, counts };
  },
  view: (d, env) => histScene({
    counts: d.counts, reps: REPS, expectedZero: REPS * zeroChance(pOf(env), N_BETA), testN: N_BETA,
    caption: 'Słupek zera: testy, które skończyły się bez żadnego zawieszenia. Kreska: ile zer daje rachunek.',
  }),
  readouts: (d, env) => [
    { label: 'testów z zerem zawieszeń', text: `${fmtInt(d.counts[0])} z ${fmtInt(REPS)}`, value: d.counts[0], strong: true, tag: 'zero' },
    { label: 'szansa zera z rachunku', text: pct(zeroChance(pOf(env), N_BETA)), value: zeroChance(pOf(env), N_BETA), tag: 'rachunek' },
    { label: 'średnio zawieszeń w teście', text: fmtFixed(N_BETA * pOf(env), 2), value: N_BETA * pOf(env) },
  ],
  intro: `Każdy z ${fmtInt(REPS)} testów to ${fmtInt(N_BETA)} sesji przy prawdziwej szansie zawieszenia z suwaka. Zostaw ${chance(P_HANG)} (build bez poprawki) i policz zera, potem zmniejszaj szansę.`,
};

// ── 2. nadpróbkowanie bez wag ──
interface SharesState { st: OverStats }
const weightedOn = (env: Env): boolean => env.params.wagi === true;
const rowsOf = (st: OverStats) => [
  ...CLASS_NAMES.map((name, c) => ({ name, hang: st.byClass[c].hang, common: st.byClass[c].common, truth: trueShare(c) })),
  { name: 'razem', hang: st.hang, common: st.common, truth: P_HANG },
];
const expectedCommon = RATE * (N - HANGS);

export const demoShares: Demo<SharesState> = {
  params: [{ id: 'wagi', label: 'Z wagami', kind: 'toggle', default: false }],
  init: (env) => {
    const hangs = drawHangs(env);
    return { st: overStats(drawOver(env, hangs), hangs) };
  },
  view: (d, env) => sharesScene({
    rows: rowsOf(d.st), weighted: weightedOn(env),
    caption: weightedOn(env) ? 'Z wagami słupki wracają do kresek prawdy.' : 'Bez wag słupki są wielokrotnie wyższe od kresek prawdy.',
  }),
  readouts: (d, env) => {
    const on = weightedOn(env);
    return rowsOf(d.st).map((r) => ({ label: `${r.name === 'razem' ? 'razem' : `${r.name} sprzęt`}: ${on ? 'z wagami' : 'bez wag'}`, text: pct(on ? shareWeighted(r.hang, r.common) : shareNoWeights(r.hang, r.common)), value: on ? shareWeighted(r.hang, r.common) : shareNoWeights(r.hang, r.common), strong: r.name === 'razem' }));
  },
  intro: `Słupki to odsetki zawieszeń policzone z tabeli próby (te same dane co w kroku ${stepNo('klasy')}). Kreski przerywane to prawda. Przełącz „Z wagami”.`,
};

/** Stosunek słaby / mocny w danych kroku „klasy” (ziarno domyślne): bez wag i z wagami. */
const STEP3 = demoShares.init(makeEnv(DEFAULT_SEED_X, { wagi: false })).st;
const ratioOf = (share: (hang: number, common: number) => number): number =>
  share(STEP3.byClass[0].hang, STEP3.byClass[0].common) / share(STEP3.byClass[2].hang, STEP3.byClass[2].common);
export const RATIO_NO_WEIGHTS = ratioOf(shareNoWeights), RATIO_WEIGHTED = ratioOf(shareWeighted);

export const traps: Trap[] = [
  {
    id: 'zero-to-zero', title: 'Zero to zero',
    claim: `„0 zawieszeń z ${fmtInt(N_BETA)} sesji to 0%. Problem rozwiązany.”`,
    body: `Zero w próbie nie jest zerem w świecie. Przy niezmienionej szansie ${chance(P_HANG)} test ${fmtInt(N_BETA)} sesji daje średnio ${fmtInt(N_BETA)} × ${fmtNum(P_HANG, 3)} = ${fmtNum(N_BETA * P_HANG, 1)} zawieszenia, a zero zdarza się w ${pct(zeroChance(P_HANG, N_BETA))} takich testów. Poprawny wniosek brzmi: szansa zawieszenia jest najpewniej poniżej ${chance(3 / N_BETA)}, a stara szansa ${chance(P_HANG)} się w tym mieści. Do wniosków o różnicy między buildami wrócimy w lekcjach 6.6 i 7.12.`,
    watch: `Zostaw szansę ${chance(P_HANG)} i policz testy z zerem. Potem zmniejszaj szansę: zero staje się normą dopiero przy szansie wyraźnie mniejszej niż ${chance(P_HANG)}.`,
    demo: demoZero,
    fix: { lessonId: '6.6', text: 'przedział dla odsetka przy rzadkich zdarzeniach' },
  },
  {
    id: 'nadprobkowanie-bez-wag', title: 'Nadpróbkowanie bez wag',
    claim: `„W próbie do analizy ok. ${fmtPct((HANGS) / (HANGS + expectedCommon))} sesji ma zawieszenie, a na słabym sprzęcie ok. ${fmtPct(HANGS_BY[0] / (HANGS_BY[0] + RATE * (SIZES[0] - HANGS_BY[0])))}.”`,
    body: `To odsetki w tabeli próby, nie w świecie. Do próby wzięliśmy wszystkie zawieszenia i tylko ${fmtPct(RATE)} pozostałych sesji, więc zawieszeń jest w niej wielokrotnie za dużo. Bez wag kolejność klas sprzętu zostaje (słaby, średni, mocny), ale wielkości są przekłamane: każdy odsetek jest kilkadziesiąt razy za duży, a nawet stosunek między klasami się zmienia (słaby do mocnego: ${krotnie(RATIO_NO_WEIGHTS)} bez wag, ${krotnie(RATIO_WEIGHTED)} z wagami). Z wagami (zawieszenie ${fmtInt(1)}, zwykła sesja ${fmtInt(WEIGHT)}) wracamy do odsetków świata, rzędu ${pct(trueShare(0))}, ${pct(trueShare(1))} i ${pct(trueShare(2))}.`,
    watch: 'Przełącz „Z wagami”: słupki spadają do kresek prawdy, a kolejność klas zostaje.',
    demo: demoShares,
    fix: { lessonId: '5.9', text: 'nierówne szanse i wagi' },
  },
];
