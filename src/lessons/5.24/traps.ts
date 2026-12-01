import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import { CFG0, N, SHARE0, V_ARENA, importanceStrefa, problemOf, simulate, zoneParts, type Sim } from './model';
import { barScene } from './scene';

// ───────────────────────────── pułapka 1: losowanie ważone bez pokrycia ─────────────────────────────

const TRAP_REPS = 300;
export const TRAP_SHIFT = 1.5;
interface CoverState { shift: number; sims: [Sim, Sim, Sim] }
const cover: Demo<CoverState> = {
  params: [
    { id: 'przesuniecie', label: 'Przesunięcie strefy testowej', help: 'Na ile metrów strefa jest przesunięta na wschód od środka sześcianu.', kind: 'slider', default: TRAP_SHIFT, min: 0, max: 3, step: 0.25, format: (v) => `${fmtNum(v, 2)} m` },
    { id: 'widok', label: 'Co pokazują słupki', kind: 'choice', default: 'srednia', options: [{ value: 'srednia', label: 'średnia z powtórzeń' }, { value: 'rozrzut', label: 'rozrzut z powtórzeń' }] },
  ],
  init: (env) => {
    const shift = Number(env.params.przesuniecie ?? TRAP_SHIFT), cfg = { task: 'strefa' as const, r: CFG0.r, shift };
    return { shift, sims: [simulate(env, cfg, 'jednostajnie', N, { reps: TRAP_REPS }), simulate(env, cfg, 'wazone', N, { reps: TRAP_REPS, share: SHARE0 }), simulate(env, cfg, 'wazone', N, { reps: TRAP_REPS, share: 1 })] };
  },
  view: (d, env) => {
    const truth = zoneParts(d.shift).volume, spread = env.params.widok === 'rozrzut', names = ['jednostajnie', `ważone ${fmtPct(SHARE0)}`, 'ważone 100%'];
    const bars = d.sims.map((s, i) => { const v = spread ? s.spread : s.mean; return { key: `b${i}`, label: names[i], value: v, text: fmtFixed(v, 2), color: 'orange' as const, tags: ['oszacowania'] }; });
    return barScene(bars, spread ? [] : [{ key: 'p', value: truth, text: `prawda ${fmtFixed(truth, 2)} m³`, color: 'ink', dashed: true, tags: ['prawda'] }], spread ? 1 : 2, spread ? 'rozrzut oszacowań [m³]' : 'średnia oszacowań [m³]',
      spread ? `Rozrzut oszacowań z ${fmtInt(TRAP_REPS)} powtórzeń (w m³): ważone 100% ma najmniejszy.` : `Średnia z ${fmtInt(TRAP_REPS)} powtórzeń (w m³); przerywana kreska to prawdziwa objętość strefy.`, 0.5, 1);
  },
  readouts: (d) => {
    const names = ['jednostajnie', `ważone ${fmtPct(SHARE0)}`, 'ważone 100%'];
    return d.sims.map((s, i): { label: string; text: string; strong?: boolean } => ({ label: names[i], text: `średnia ${fmtFixed(s.mean, 2)} m³, rozrzut ${fmtFixed(s.spread, 2)} m³`, strong: i === 2 }));
  },
  intro: `Strefa testowa jest przesunięta o ${fmtNum(TRAP_SHIFT, 2)} m, więc wystaje z sześcianu. Porównaj średnią z powtórzeń trzech sposobów z prawdą (przerywana kreska), potem przełącz słupki na rozrzut. Suwakiem sprowadź strefę z powrotem do środka sześcianu (0 m): przy 100% średnia trafia w prawdę.`,
};
const pIn = importanceStrefa(TRAP_SHIFT, 1), zoneV = zoneParts(TRAP_SHIFT).volume;

// ───────────────────────────── pułapka 2: warstwy bez wag ─────────────────────────────

const pr0 = problemOf(CFG0), P0 = pr0.truth / V_ARENA, P_EAST = pr0.half[1].mean;
const SHARE_E0 = 0.75;
interface WeightState { east: number; naive: number; weighted: number }
const noWeights: Demo<WeightState> = {
  params: [{ id: 'wschod', label: 'Udział punktów na wschodzie', kind: 'slider', default: SHARE_E0, min: 0.5, max: 1, step: 0.05, format: (v) => fmtPct(v) }],
  init: (env: Env) => {
    const east = Number(env.params.wschod ?? SHARE_E0), rng = env.rng(42), mE = Math.round(N * east), mW = N - mE;
    let hE = 0, hW = 0;
    for (let i = 0; i < mE; i++) hE += pr0.f((1 + rng.float()) / 2, rng.float(), rng.float());
    for (let i = 0; i < mW; i++) hW += pr0.f(rng.float() / 2, rng.float(), rng.float());
    return { east, naive: (hE + hW) / N, weighted: 0.5 * (mE > 0 ? hE / mE : 0) + 0.5 * (mW > 0 ? hW / mW : 0) };
  },
  view: (d) => barScene([
    { key: 'bez', label: 'bez wag', value: 100 * d.naive, text: fmtPct(d.naive, 2), color: 'orange', tags: ['oszacowania'] },
    { key: 'z', label: 'z wagami', value: 100 * d.weighted, text: fmtPct(d.weighted, 2), color: 'orangeSoft', tags: ['oszacowania'] },
  ], [{ key: 'p', value: 100 * P0, text: `prawda ${fmtPct(P0, 2)}`, color: 'ink', dashed: true, tags: ['prawda'] }], 40, 'udział kuli w Arenie [%]',
  `Jedno losowanie ${fmtInt(N)} punktów. Przy ${fmtPct(d.east)} punktów na wschodzie: bez wag liczymy trafienia ze wszystkich punktów, z wagami każdą połowę liczymy za połowę Areny.`, 10, 0),
  readouts: (d) => [
    { label: 'bez wag (to losowanie)', text: fmtPct(d.naive, 2), strong: true },
    { label: 'bez wag (oczekiwane)', text: fmtPct(d.east * P_EAST, 2) },
    { label: 'z wagami (to losowanie)', text: fmtPct(d.weighted, 2), strong: true },
    { label: 'prawda', text: fmtPct(P0, 2) },
  ],
  intro: `Ustaw „Udział punktów na wschodzie” na ${fmtPct(0.5)}: oba słupki leżą przy prawdzie (przydział proporcjonalny). Potem przesuń do ${fmtPct(SHARE_E0)} i wyżej: słupek „bez wag” ucieka w górę, „z wagami” zostaje przy prawdzie.`,
};

export const traps: Trap[] = [
  {
    id: 'wazone-bez-pokrycia', title: 'Losowanie ważone bez pokrycia',
    claim: '„Wszystkie punkty dam w sześcian wokół strefy, wtedy będzie najdokładniej.”',
    body: `Strefa testowa przesunięta o ${fmtNum(TRAP_SHIFT, 2)} m wystaje z sześcianu: tylko ${fmtFixed(pIn.zIn, 2)} z ${fmtFixed(zoneV, 2)} m³ strefy leży w obszarze losowania. Przy ${fmtPct(1)} punktów w sześcianie część strefy poza nim ma gęstość losowania równą zero, więc nigdy nie zostanie wylosowana. Wynik wychodzi stale za mały: średnio ${fmtFixed(pIn.mean, 2)} m³ zamiast ${fmtFixed(zoneV, 2)} m³. Rozrzut przy tym maleje (${fmtFixed(pIn.sdOne / Math.sqrt(N), 2)} m³ wobec ${fmtFixed(pIn.sdUniform / Math.sqrt(N), 2)} m³ przy losowaniu jednostajnym), więc wynik wygląda na dokładniejszy, choć jest przesunięty: to [[obciążenie]] z lekcji 5.2, którego więcej punktów nie usunie. Zasada: gęstość losowania nie może być zerowa tam, gdzie wynik może być niezerowy. Połowa punktów w całej Arenie to ubezpieczenie: strefa poza sześcianem jest losowana rzadko, ale z wagą, która to odwraca.`,
    watch: 'Porównaj słupek „ważone 100%” z przerywaną kreską prawdy, potem przełącz słupki na rozrzut.',
    demo: cover,
    fix: { lessonId: '5.2', text: 'błąd losowy i obciążenie' },
  },
  {
    id: 'warstwy-bez-wag', title: 'Warstwy bez wag',
    claim: '„Po warstwowaniu liczę udział trafień ze wszystkich punktów.”',
    body: `Przy punktach rozdzielonych proporcjonalnie do wielkości warstw (po połowie punktów w połowach, ${fmtPct(0.5)}) udział trafień ze wszystkich punktów wychodzi dobrze, bo każda warstwa liczy się tyle, ile waży. Gdy na wschodzie leży ${fmtPct(SHARE_E0)} punktów, a wschód to połowa Areny, trafienia wschodu liczą się za ${fmtPct(SHARE_E0)} wyniku zamiast ${fmtPct(0.5)}: udział wychodzi ${fmtPct(SHARE_E0)} × ${fmtPct(P_EAST, 2)} = ${fmtPct(SHARE_E0 * P_EAST, 2)} zamiast ${fmtPct(P0, 2)}. Każda warstwa musi wejść do wyniku z wagą swojej wielkości (połowa Areny to ${fmtPct(0.5)}), bez względu na to, ile ma punktów: to ta sama waga = 1 / szansa wylosowania z lekcji 5.9.`,
    watch: `Ustaw udział punktów na wschodzie na ${fmtPct(0.5)}, potem na ${fmtPct(SHARE_E0)} i patrz na słupek „bez wag”.`,
    demo: noWeights,
    fix: { lessonId: '5.7', text: 'próbkowanie warstwowe' },
  },
];
