import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, Env, Trap } from '../../engine/types';
import {
  ALPHA, DEFAULT_SIM, EFFECT_COUNT, EFFECT_MS, EFFECT_TRUTH, M, METHODS, SECTORS, SIMS, STREAM_SIM, adjust, addWorld, fastWorld, newSums,
  newWeekP, worldP, type Method,
} from './model';
import { METHOD_LABEL, initSim, methodParam, runSims, type SimState } from './sandbox';
import { CAM_FLAT, fmtPv, flatScene } from './scene';
import { ZONES } from '../../world';

// ───────────────────────────── 1. „Policzyłem jeszcze raz” ─────────────────────────────

interface WeekState { effect: boolean; week: boolean; ps: readonly number[]; first: number[]; again: Map<number, number> }

const weekDemo: Demo<WeekState> = {
  params: [
    { id: 'efekt', label: 'Świat z efektem (Tunel)', kind: 'toggle', default: false },
    { id: 'tydzien', label: 'Nowy tydzień dla świecących', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const effect = env.params.efekt === true, ps = worldP(env, effect);
    const first = ps.flatMap((p, i) => (p <= ALPHA ? [i] : []));
    return { effect, week: env.params.tydzien === true, ps, first, again: env.params.tydzien === true ? newWeekP(env, effect, first) : new Map() };
  },
  view: (d) => {
    const ps = d.ps.map((p, i) => (d.week ? (d.again.get(i) ?? p) : p));
    const glow = ps.map((p, i) => d.first.includes(i) && p <= ALPHA);
    return flatScene({ ps, truth: d.effect ? EFFECT_TRUTH : ps.map(() => false), glow, rawPlane: ALPHA,
      caption: d.week ? 'Świecące sektory dostały nowy tydzień danych; reszta stoi jak była.' : `Pierwszy tydzień: świecą sektory z p ≤ ${fmtNum(ALPHA)}.` });
  },
  readouts: (d) => {
    const kept = d.first.filter((i) => (d.again.get(i) ?? 1) <= ALPHA);
    return [
      { label: 'świeciło w pierwszym tygodniu', text: `${fmtInt(d.first.length)}: ${fmtList(d.first.map((i) => SECTORS[i].id)) || '—'}`, value: d.first.length },
      { label: 'świeci znowu w nowym tygodniu', text: d.week ? `${fmtInt(kept.length)} z ${fmtInt(d.first.length)}` : 'włącz „Nowy tydzień”', value: d.week ? kept.length : undefined, strong: true },
    ];
  },
};

// ───────────────────────────── 2. „Bonferroni zawsze” ─────────────────────────────

const toFlat = (xs: readonly boolean[] | readonly number[], fillTrue: boolean): Array<boolean | number> => {
  // sektory z efektem (pierwsze w świecie) stoją w Tunelu, reszta po kolei w pozostałych strefach
  const per = M / ZONES.length, t0 = ZONES.findIndex((z) => z.id === 'tunel') * per;
  const slots = [...Array.from({ length: per }, (_, k) => t0 + k), ...Array.from({ length: M }, (_, i) => i).filter((i) => i < t0 || i >= t0 + per)];
  const out = new Array<boolean | number>(M).fill(fillTrue);
  slots.forEach((c, i) => (out[c] = xs[i]));
  return out;
};

const bonfDemo: Demo<SimState> = {
  params: [methodParam('bonferroni')],
  init: (env) => initSim(env, DEFAULT_SIM, env.params.poprawka as Method),
  view: (d) => {
    const rej = adjust(d.ps, d.method, ALPHA).rejected;
    const plane = d.method === 'bonferroni' || d.method === 'holm' ? ALPHA / M : null;
    return flatScene({
      ps: toFlat(d.ps, false) as number[], truth: toFlat(Array.from({ length: M }, (_, i) => i < EFFECT_COUNT), false) as boolean[],
      glow: toFlat(rej, false) as boolean[], rawPlane: ALPHA, bonfPlane: plane,
      bonfLabel: plane === null ? undefined : `p = ${fmtPv(plane)}`, caption: `Pomarańczowe: sektory Tunelu naprawdę gorsze o ${fmtNum(EFFECT_MS)} ms. Świecą odkrycia: ${METHOD_LABEL[d.method]}.`,
    });
  },
  readouts: (d) => {
    const rej = adjust(d.ps, d.method, ALPHA).rejected;
    const t = rej.filter((r, i) => r && i < EFFECT_COUNT).length, f = rej.filter((r, i) => r && i >= EFFECT_COUNT).length;
    const out = [{ label: 'ten świat: prawdziwe / fałszywe odkrycia', text: `${fmtInt(t)} z ${fmtInt(EFFECT_COUNT)} / ${fmtInt(f)}`, value: t, strong: true }];
    if (d.sums && d.done > 0) {
      const s = d.sums, w = s.none.worlds;
      out.push(
        { label: `prawdziwe odkrycia średnio (bez / Bonferroni / Holm / BH), ${fmtInt(w)} światów`, text: `${METHODS.map((m) => fmtFixed(s[m].trueD / w, 1)).join(' / ')} z ${fmtInt(EFFECT_COUNT)}`, value: s[d.method].trueD / w, strong: false },
        { label: 'fałszywe alarmy średnio (bez / Bonferroni / Holm / BH)', text: METHODS.map((m) => fmtFixed(s[m].falseD / w, 2)).join(' / '), value: s[d.method].falseD / w, strong: false },
      );
    }
    return out;
  },
  actions: [{ id: 'swiaty', label: `${fmtInt(SIMS)} światów`, run: runSims, progress: (d) => d.done / SIMS }],
};

// ───────────────────────────── 3. „W moim raporcie jest 5% pomyłek” ─────────────────────────────

const fdpCache = new Map<number, number[]>();
/** Odsetek fałszywych wśród ogłoszonych (BH) w 1 000 światów z efektem w Tunelu. Światy bez odkryć liczą się jako 0. */
export function fdpWorlds(env: Env): number[] {
  const hit = fdpCache.get(env.seed);
  if (hit) return hit;
  const r = env.rng(STREAM_SIM + 2), out: number[] = [];
  for (let w = 0; w < SIMS; w++) out.push(addWorld(newSums(), fastWorld(r, DEFAULT_SIM), DEFAULT_SIM).bh);
  fdpCache.set(env.seed, out);
  return out;
}
/** Koszyk: 0 → „0”, (0; 10%) → 1, …, [40%; 50%) → 5, 50% i więcej → 6. */
const binOf = (f: number): number => (f === 0 ? 0 : f >= 0.5 ? 6 : Math.floor(f * 10) + 1);
const BIN_LABEL = ['0', 'do 10%', '10–20%', '20–30%', '30–40%', '40–50%', '≥ 50%'];

interface FdpState { counts: number[]; mean: number; zeroShare: number; tail: number }
const fdpDemo: Demo<FdpState> = {
  params: [{ id: 'srednia', label: 'Pokaż średnią', kind: 'toggle', default: true }],
  init: (env) => {
    const f = fdpWorlds(env), counts = new Array<number>(BIN_LABEL.length).fill(0);
    for (const v of f) counts[binOf(v)]++;
    return { counts, mean: f.reduce((s, v) => s + v, 0) / f.length, zeroShare: f.filter((v) => v === 0).length / f.length, tail: f.filter((v) => v >= 0.3).length / f.length };
  },
  view: (d, env) => {
    const max = Math.max(...d.counts), X0 = -7.5, DX = 2.4, H = 7, y0 = -4;
    const items: BlockItem[] = d.counts.map((c, k) => {
      const h = Math.max(0.02, (c / max) * H);
      return { key: `k${k}`, pos: [X0 + k * DX, y0 + h / 2, 0], size: [1.6, h, 0.2], color: k === 0 ? 'blue' : 'orange', info: `${BIN_LABEL[k]}: ${fmtInt(c)} światów` };
    });
    const labels = [
      ...d.counts.map((c, k) => ({ key: `n${k}`, pos: [X0 + k * DX, y0 + Math.max(0.02, (c / max) * H) + 0.3, 0] as [number, number, number], text: fmtInt(c), style: 'value' as const, anchor: 'bottom' as const })),
      ...BIN_LABEL.map((t, k) => ({ key: `b${k}`, pos: [X0 + k * DX, y0 - 0.3, 0] as [number, number, number], text: t, style: 'muted' as const, anchor: 'top' as const })),
    ];
    const actors: ActorSpec[] = [{ kind: 'blocks', id: 'koszyki', shape: 'box', items }, { kind: 'labels', id: 'liczby', items: labels }];
    if (env.params.srednia !== false) {
      actors.push({ kind: 'labels', id: 'srednia', items: [{ key: 's', pos: [7.5, y0 + H + 0.9, 0], text: `średnio: ${fmtPct(d.mean, 1)}`, style: 'value', color: 'accent', anchor: 'right' }] });
    }
    return { camera: CAM_FLAT, actors, caption: `Odsetek fałszywych wśród ogłoszonych w ${fmtInt(SIMS)} światach (Benjamini–Hochberg). Liczby nad słupkami: ile światów.` };
  },
  readouts: (d) => [
    { label: 'światy bez fałszywego odkrycia', text: fmtPct(d.zeroShare, 1), value: d.zeroShare },
    { label: 'światy, w których fałszywych jest 30% odkryć lub więcej', text: fmtPct(d.tail, 1), value: d.tail },
    { label: 'średni odsetek fałszywych odkryć', text: fmtPct(d.mean, 1), value: d.mean, strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: '7.8-t1', title: 'Potwierdzenie na tych samych danych',
    claim: '„Sprawdziłem sektory, wybrałem trzy świecące i dla nich policzyłem test jeszcze raz — znowu p < 0,05.”',
    body: 'Kusi, bo wygląda jak potwierdzenie. Ale na tych samych danych test musi dać to samo — to nie jest nowy dowód. Wybór najlepszych z sześćdziesięciu jest już po fakcie: świecące sektory to w dużej części te, którym szum akurat dopisał. Uczciwie: nowy tydzień danych tylko dla wybranych sektorów i test na nich.',
    watch: `Włącz „Nowy tydzień dla świecących”. W świecie bez efektu świecące sektory zwykle gasną: każdy z nich świeci znowu tylko z szansą ${fmtPct(ALPHA)}. Potem włącz świat z efektem: pomarańczowe sektory Tunelu zwykle zostają.`,
    demo: weekDemo,
    fix: { lessonId: '7.9', text: 'Ogród rozwidlających się ścieżek' },
  },
  {
    id: '7.8-t2', title: 'Bonferroni na wszelki wypadek',
    claim: '„Bonferroni zawsze, dla bezpieczeństwa.”',
    body: `Kusi, bo chroni najmocniej. Ale przy ${fmtInt(M)} testach próg spada do ${fmtPv(ALPHA / M)} i moc razem z nim: prawdziwe pogorszenie o ${fmtNum(EFFECT_MS)} ms w ${fmtInt(EFFECT_COUNT)} sektorach Tunelu łapie się tylko w części z nich. Gdy szukamy kandydatów do dalszego sprawdzenia, lepszy jest Benjamini–Hochberg; gdy liczy się każdy fałszywy alarm — Holm, który nigdy nie znajdzie mniej niż Bonferroni.`,
    watch: `Kliknij „${fmtInt(SIMS)} światów” i porównaj odczyty: ile z ${fmtInt(EFFECT_COUNT)} prawdziwych pogorszeń łapie każda poprawka i ile fałszywych alarmów dokłada.`,
    demo: bonfDemo,
    fix: { lessonId: '7.7', text: 'Więcej danych na sektor zamiast surowszego progu' },
  },
  {
    id: '7.8-t3', title: 'Pięć procent w każdym raporcie',
    claim: '„BH daje odsetek fałszywych odkryć 5%, więc w moim raporcie jest 5% pomyłek.”',
    body: '5% to średnia po wielu raportach, nie obietnica dla jednego. W jednym raporcie z trzema odkryciami fałszywych może nie być wcale, może być jedno albo więcej, a jedno z trzech to już 33%. Większość raportów nie ma ani jednej pomyłki, za to nieliczne mają ich sporo.',
    watch: 'Większość światów stoi w koszyku „0”. Spójrz na ogon po prawej, od koszyka „30–40%” w górę: tam co trzecie ogłoszone odkrycie albo więcej jest fałszywe.',
    demo: fdpDemo,
    fix: { lessonId: '12.4', text: 'Mapy przed i po — tysiące wokseli naraz' },
  },
];
