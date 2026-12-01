import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { tQuantile } from '../../stats/dist';
import type { Rng } from '../../stats/rng';
import {
  DAY_SD, EFFECT, HALF, HOLD_TINY, PHI, SESSIONS_DAY, SESSION_MIN, SIGMA, STREAM_TRAP, SWITCH_DAYS, TARGET, TEST_DAYS, WORLD0, Z_ALPHA, Z_SUM,
  daysNeeded, groupSizes, holdSe, leakShare, r4, runDesign, switchFactor, varFactor, type Cell, type Plan, type Result,
} from './model';
import { smallSceneOf } from './scene';

// ─── pułapka 1: grupa wstrzymana 1% ───
const holdHw = (p: number): number => { const [a, b] = groupSizes({ ...WORLD0, p }); return Z_ALPHA * r4(holdSe(SIGMA, a, b)); };
const [TINY_A, TINY_B] = groupSizes({ ...WORLD0, p: HOLD_TINY });
const TINY_SE = r4(holdSe(SIGMA, TINY_A, TINY_B));
const BASE_N = Math.round((SIGMA * Z_SUM / TARGET) ** 2 * varFactor(HOLD_TINY));
const TINY_DAYS = BASE_N / SESSIONS_DAY;
const P_VALUES = [1, 5, 10, 25, 50];

interface HoldDemo { p: number; plan: Plan; res: Result }
const demoTiny: Demo<HoldDemo> = {
  params: [{ id: 'p', label: 'odsetek wstrzymanych', kind: 'slider', default: 50, min: 1, max: 50, values: P_VALUES, format: (v) => `${fmtInt(v)}%` }],
  init: (env) => { const p = Number(env.params.p) / 100, out = runDesign('wstrzymana', { ...WORLD0, p }, env); return { p, plan: out.plan, res: out.res }; },
  view: (s) => smallSceneOf([s.plan], [{ key: 'w', name: `wstrzymane ${fmtPct(s.p)}`, res: s.res }], EFFECT, `Grupa wstrzymana ${fmtPct(s.p)} przez ${TEST_DAYS} dni.`),
  readouts: (s) => {
    const need = daysNeeded('wstrzymana', { ...WORLD0, p: s.p });
    return [
      { label: 'połowa przedziału ze wzoru', text: `± ${fmtFixed(holdHw(s.p), 2)} ms`, value: holdHw(s.p), tag: 'przedzial', strong: true },
      { label: `dni do wykrycia ${fmtNum(TARGET)} ms`, text: `${fmtFixed(need!.days, 1)}`, value: need!.days },
    ];
  },
};

// ─── pułapka 2: przełączanie co godzinę ───
const HOURS = SWITCH_DAYS * 24;
interface SwitchDemo { hourly: boolean; carry: number; cells: Cell[]; res: Result; leak: number }
function simSwitch(hourly: boolean, carry: number, rng: Rng): { cells: Cell[]; res: Result; leak: number } {
  const P = hourly ? HOURS : SWITCH_DAYS, per = hourly ? 24 : 1, m = SESSIONS_DAY / per, leak = leakShare(SESSION_MIN, hourly ? 60 : 24 * 60);
  const idx = Array.from({ length: P }, (_, i) => i);
  for (let i = P - 1; i > 0; i--) { const j = rng.int(0, i); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const on = new Set(idx.slice(0, P / 2)), cells: Cell[] = idx.map((_, t) => (on.has(t) ? 'on' : 'off'));
  const ys: number[] = [];
  let u = 0;
  for (let t = 0; t < P; t++) {
    if (t % per === 0) u = t === 0 ? DAY_SD * rng.normal(0, 1) : PHI * u + Math.sqrt(1 - PHI * PHI) * DAY_SD * rng.normal(0, 1);
    const prevOn = t > 0 && cells[t - 1] === 'on';
    const eff = cells[t] === 'on' ? EFFECT * (1 - leak + (prevOn ? leak : 0)) : prevOn ? EFFECT * (leak + (1 - leak) * carry) : 0;
    ys.push(u + eff + rng.normal(0, SIGMA / Math.sqrt(m)));
  }
  const a = ys.filter((_, t) => cells[t] === 'on'), b = ys.filter((_, t) => cells[t] === 'off');
  const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length, df = P - 2;
  const ss = a.reduce((x, y) => x + (y - ma) ** 2, 0) + b.reduce((x, y) => x + (y - mb) ** 2, 0);
  const hw = tQuantile(0.975, df) * Math.sqrt(ss / df) * Math.sqrt(1 / a.length + 1 / b.length);
  return { cells, leak, res: { est: ma - mb, lo: ma - mb - hw, hi: ma - mb + hw, hwFormula: hw, df } };
}
export { simSwitch };
const demoHourly: Demo<SwitchDemo> = {
  params: [
    { id: 'okres', label: 'przełączanie co', kind: 'choice', default: 'godzina', options: [{ value: 'godzina', label: 'godzinę' }, { value: 'dzien', label: 'dzień' }] },
    { id: 'carry', label: 'przeniesienie', kind: 'slider', default: 50, min: 0, max: 100, step: 25, format: (v) => `${fmtInt(v)}%` },
  ],
  init: (env) => { const hourly = env.params.okres === 'godzina', carry = Number(env.params.carry) / 100; return { hourly, carry, ...simSwitch(hourly, carry, env.rng(STREAM_TRAP)) }; },
  view: (s) => {
    const plan: Plan = { design: 'przelaczanie', days: SWITCH_DAYS, start: 0, window: [0, SWITCH_DAYS], lanes: [{ key: 'all', label: s.hourly ? 'pierwsze godziny' : 'dni', share: 1, cells: s.cells.slice(0, SWITCH_DAYS) }] };
    return smallSceneOf([plan], [{ key: 's', name: s.hourly ? `co godzinę (${fmtCount(HOURS, 'okres', 'okresy', 'okresów')})` : `co dzień (${fmtCount(SWITCH_DAYS, 'okres', 'okresy', 'okresów')})`, res: s.res }], EFFECT,
      s.hourly ? `Pierwsze ${SWITCH_DAYS} z ${fmtInt(HOURS)} godzin; kolumna to godzina.` : `${SWITCH_DAYS} dni; kolumna to dzień.`);
  },
  readouts: (s) => [
    { label: 'wynik w tym losowaniu', text: `${fmtSigned(s.res.est, 2)} ms`, value: s.res.est, tag: 'przedzial', strong: true },
    { label: 'oczekiwany wynik', text: `${fmtSigned(EFFECT * switchFactor(s.leak, s.carry), 2)} ms (prawda ${fmtSigned(EFFECT, 1)})`, value: EFFECT * switchFactor(s.leak, s.carry) },
    { label: 'klatki z sesji poprzedniego okresu', text: fmtPct(s.leak, 1), value: s.leak },
  ],
};

const LEAK_H = leakShare(SESSION_MIN, 60), LEAK3 = Math.round(LEAK_H * 1000) / 1000;
export const traps: Trap[] = [
  {
    id: 'jeden-procent', title: 'Grupa wstrzymana 1% „na zawsze”',
    claim: `„Damy ${fmtPct(HOLD_TINY)} graczy na zawsze jako grupę wstrzymaną — wystarczy.”`,
    body: `Kusi, bo ${fmtPct(HOLD_TINY)} graczy prawie nic nie traci. Ale przedział rośnie jak pierwiastek z 1 / odsetek wstrzymanych. Przy ${fmtPct(HOLD_TINY)} i ${TEST_DAYS} dniach błąd = ${fmtNum(SIGMA)} × √(1 / ${fmtInt(TINY_A)} + 1 / ${fmtInt(TINY_B)}) = ${fmtFixed(TINY_SE, 4)} ms, a połowa przedziału ${fmtFixed(Z_ALPHA, 2)} × ${fmtFixed(TINY_SE, 4)} = ${fmtFixed(Z_ALPHA * TINY_SE, 2)} ms, ${krotnie(Z_ALPHA * TINY_SE / holdHw(HALF))} szerzej niż przy 50/50 (± ${fmtFixed(holdHw(HALF), 2)} ms). Żeby wykryć ${fmtNum(TARGET)} ms: potrzebne sesje = (${fmtNum(SIGMA)} × ${fmtFixed(Z_SUM, 2)} / ${fmtNum(TARGET)})² × (1 / ${fmtNum(HOLD_TINY)} + 1 / ${fmtNum(1 - HOLD_TINY)}) ≈ ${fmtInt(BASE_N)}, czyli ${fmtInt(BASE_N)} / ${fmtInt(SESSIONS_DAY)} = ${fmtFixed(TINY_DAYS, 1)} dnia, prawie ${Math.round(TINY_DAYS / 30)} miesięcy.

Grupa wstrzymana, która ma mierzyć efekt, musi być duża i krótka. Mała grupa nadaje się tylko do długiej obserwacji metryk zabezpieczających i tego, czy efekt nie znika.`,
    watch: `Przesuń suwak „odsetek wstrzymanych” z ${fmtPct(HALF)} do ${fmtPct(HOLD_TINY)}. Patrz na połowę przedziału ze wzoru i liczbę dni do wykrycia.`,
    demo: demoTiny,
    fix: { lessonId: '7.7', text: 'Moc i najmniejszy wykrywalny efekt' },
  },
  {
    id: 'co-godzine', title: 'Przełączanie co godzinę',
    claim: `„Przełączanie co godzinę da ${fmtCount(HOURS, 'jednostka', 'jednostki', 'jednostek')} zamiast ${SWITCH_DAYS} dni.”`,
    body: `Kusi, bo więcej jednostek to węższy przedział. Ale ustawienia graficzne działają do końca sesji, a sesja trwa ok. ${SESSION_MIN} min. Część klatek godziny „wył.” pochodzi więc jeszcze z sesji rozpoczętych w godzinie „wł.”: przy sesjach po ${SESSION_MIN} min to ${SESSION_MIN} / (2 × 60), czyli ${fmtPct(LEAK_H, 1)} klatek każdej godziny. Gdy do tego połowa efektu trwa jeszcze w następnym okresie ([[przeniesienie]]), wynik zbliża się do zera: oczekiwany wynik = efekt × (1 − udział klatek z poprzedniego okresu) × (1 − przeniesienie / 2) = ${fmtSigned(EFFECT, 1)} × (1 − ${fmtFixed(LEAK3, 3)}) × (1 − ${fmtFixed(HALF, 2)} / 2) = ${fmtSigned(EFFECT, 1)} × ${fmtFixed(1 - LEAK3, 3)} × ${fmtFixed(1 - HALF / 2, 2)} = ${fmtSigned(EFFECT * (1 - LEAK3) * (1 - HALF / 2), 2)} ms, ok. połowa prawdy. Sąsiednie godziny dzielą też szum dnia, więc przedział liczony z godzin jak z niezależnych jednostek jest za wąski.

Przełączaj rzadziej, niż trwa efekt, i odrzucaj okres tuż po przełączeniu (przerwa).`,
    watch: `Przy ustawieniach domyślnych (co godzinę, przeniesienie ${fmtPct(HALF)}) porównaj wynik z prawdą. Przełącz na „dzień” i ustaw przeniesienie 0%.`,
    demo: demoHourly,
    fix: { lessonId: '11.10', text: 'Zjawiska przejściowe' },
  },
];
