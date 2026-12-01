import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Trap, Vec3 } from '../../engine/types';
import { normalSf, tQuantile } from '../../stats/dist';
import {
  BASE, EFFECT, EMPTY_SIM, EVENT, N_PLAYERS, SIM_CHUNK, SIM_RUNS, STREAM_SIM, STREAM_WORLD, WEEK_SD, type Sim, type World,
  analysis, drawWorld, holAdjusted, holTruth, round, shown, simChunk,
} from './model';
import { CAM_TRAP, type Ladder, type Row, f2, f3, ivText, ladderActors, ladderDomain } from './scene';

const trapLadder = (rows: Row[]): Ladder => ({
  x0: -7, w: 14, yTop: 4.4, gap: 1.6, axisY: 0.8, domain: ladderDomain(rows.flatMap((r) => [r.s.lo, r.s.hi])), truth: true, title: 'Przedziały 95% dla efektu buildu', titleY: 6.9,
});

// ── pułapka 1: pary przed/po wyglądają wiarygodnie ──
interface CoverState { w: World; sim: Sim | null }
const coverRows = (w: World): Row[] => {
  const a = analysis(w);
  return [
    { key: 'B', label: 'B: przed/po, pary', s: shown(a.B), color: 'neutral', slot: 0 },
    { key: 'C', label: 'C: z buildem − bez', s: shown(a.C), color: 'neutral', slot: 1 },
    { key: 'D', label: 'D: C + korekta', s: shown(a.D), color: 'accent', slot: 2 },
  ];
};
const BX0 = -7, BW = 14, BY = [-2.4, -3.9, -5.4];
function coverBars(sim: Sim | null): ActorSpec[] {
  const n = sim?.runs ?? 0, shares = sim && n > 0 ? [sim.coverB / n, sim.coverC / n, sim.coverD / n] : [0, 0, 0], keys = ['B', 'C', 'D'];
  return [
    { kind: 'blocks', id: 'paski', shape: 'box', items: shares.map((p, i) => {
      const len = Math.max(0.001, p * BW);
      return { key: keys[i], pos: [BX0 + len / 2, BY[i], 0] as Vec3, size: [len, 0.7, 0.1] as Vec3, color: i === 2 ? 'accent' as const : 'neutral' as const, opacity: n > 0 ? 1 : 0 };
    }) },
    { kind: 'lines', id: 'paski-95', series: [{ key: 'p95', points: [[BX0 + 0.95 * BW, BY[0] + 0.7, 0.1], [BX0 + 0.95 * BW, BY[2] - 0.6, 0.1]], color: 'muted', width: 1.5, dashed: true }] },
    { kind: 'labels', id: 'paski-podpisy', items: [
      { key: 't', pos: [0, -1.2, 0], text: n > 0 ? `Odsetek przebiegów, w których przedział obejmuje prawdę (z ${fmtInt(n)})` : 'Kliknij „1 000 przebiegów”, żeby zobaczyć, jak często przedział obejmuje prawdę', style: 'muted' },
      { key: 'p95', pos: [BX0 + 0.95 * BW, BY[2] - 1.0, 0.1], text: '95%', style: 'muted' },
      ...shares.map((p, i) => ({ key: keys[i], pos: [BX0 - 0.2, BY[i], 0] as Vec3, text: n > 0 ? `${keys[i]}: ${fmtPct(p, 0)}` : `${keys[i]}: —`, anchor: 'right' as const })),
    ] },
  ];
}
const coverDemo: Demo<CoverState> = {
  params: [],
  init: (env) => ({ w: drawWorld(env.rng(STREAM_WORLD), BASE), sim: null }),
  view: (s) => ({ camera: CAM_TRAP, actors: [...ladderActors(coverRows(s.w), trapLadder(coverRows(s.w))), ...coverBars(s.sim)], caption: 'Wiersz B jest najwęższy, ale stoi wokół efektu buildu razem ze sterownikami.' }),
  readouts: (s) => (s.sim && s.sim.runs > 0
    ? [{ label: 'obejmuje prawdę: B / C / D', text: [s.sim.coverB, s.sim.coverC, s.sim.coverD].map((k) => fmtPct(k / s.sim!.runs, 1)).join(' / '), strong: true },
      { label: 'średni wynik B', text: `${f2(s.sim.sumB / s.sim.runs)} ms` }]
    : [{ label: 'przedział B w tym losowaniu', text: ivText(coverRows(s.w)[0].s) }]),
  actions: [{
    id: 'sim', label: `${fmtInt(SIM_RUNS)} przebiegów`,
    run: function* (s, env) {
      const rng = env.rng(STREAM_SIM);
      let sim: Sim = EMPTY_SIM;
      while (sim.runs < SIM_RUNS) {
        sim = simChunk(sim, rng, BASE, SIM_CHUNK);
        if (sim.runs < SIM_RUNS) yield { ...s, sim };
      }
      return { ...s, sim };
    },
    progress: (s) => (s.sim?.runs ?? 0) / SIM_RUNS,
  }],
  intro: 'Kliknij „1 000 przebiegów”: każdy przebieg to nowe losowanie graczy.',
};
/** Ze wzoru: szansa, że przedział B (środek ok. efekt + sterowniki, błąd ok. 0,1) obejmie prawdę. */
export function pairCoverFormula(): { se: number; half: number; share: number } {
  const se = Math.sqrt((2 * WEEK_SD ** 2) / (N_PLAYERS / 2)), half = tQuantile(0.975, N_PLAYERS / 2 - 1) * se, centre = EFFECT + EVENT;
  return { se, half, share: normalSf((EFFECT - half - centre) / se) - normalSf((EFFECT + half - centre) / se) };
}
const PC = pairCoverFormula();

// ── pułapka 2: korekta zmienną zmierzoną po wdrożeniu ──
const holRows = (w: World): Row[] => {
  const a = analysis(w), h = holAdjusted(w);
  return [
    { key: 'C', label: 'C: z buildem − bez', s: shown(a.C), color: 'neutral', slot: 0 },
    { key: 'D', label: 'D: korekta tygodniem 1', s: shown(a.D), color: 'accent', slot: 1 },
    { key: 'H', label: 'H: korekta Holem z tyg. 2', s: shown(h.iv), color: 'orange', slot: 2 },
  ];
};
const holDemo: Demo<{ w: World }> = {
  params: [],
  init: (env) => ({ w: drawWorld(env.rng(STREAM_WORLD), BASE) }),
  view: (s) => ({ camera: CAM_TRAP, actors: ladderActors(holRows(s.w), trapLadder(holRows(s.w))), caption: 'H: wąsko, ale przesunięte w stronę zera — korekta zjadła efekt buildu.' }),
  readouts: (s) => {
    const a = analysis(s.w), h = holAdjusted(s.w);
    return [
      { label: 'korelacja z tygodniem 1 Areny', text: f3(a.r), value: a.r },
      { label: 'korelacja z Holem w tygodniu 2', text: f3(h.r), value: h.r },
      { label: 'θ: tydzień 1 / Hol', text: `${f3(a.theta)} / ${f3(h.theta)}` },
      { label: 'wynik po korekcie Holem', text: `${f2(h.iv.est)} ms`, strong: true },
    ];
  },
  intro: 'Te same dane co w krokach. Porównaj wiersz H z wierszami C i D.',
};
const HT = holTruth();

export const traps: Trap[] = [
  {
    id: 'pary-wiarygodne', title: 'Pary przed/po nie usuwają obciążenia',
    claim: '„Mam pary tych samych graczy — wynik przed/po jest teraz wiarygodny.”',
    body: `Kusi, bo przedział z par jest bardzo wąski. Ale pary usuwają różnice między graczami, nie zmiany w czasie. Środek przedziału B stoi zawsze około ${fmtNum(EFFECT + EVENT)} ms: efekt buildu razem ze sterownikami. Ze wzoru: szansa, że przedział B obejmie prawdę = szansa, że wynik przekroczy ${fmtNum(EFFECT - PC.half, 2)} ms przy środku ${fmtNum(EFFECT + EVENT)} ms i rozrzucie ${fmtNum(PC.se, 2)} ms = ok. ${fmtPct(PC.share, 0)}. Porównanie z buildem kontra bez w tym samym tygodniu (C) i korekta (D) obejmują prawdę w ok. 95% przebiegów. Gdy zmiana dotyczy wszystkich, zmianę na graczu trzeba porównać ze zmianą w grupie bez zmiany — to [[różnica w różnicach]] na poziomie gracza.`,
    watch: 'Kliknij „1 000 przebiegów” i porównaj paski B, C i D z kreską 95%.',
    demo: coverDemo,
    fix: { lessonId: '11.8', text: 'Różnica w różnicach' },
  },
  {
    id: 'korekta-po-zmianie', title: 'Korekta zmienną zmierzoną po wdrożeniu',
    claim: '„Skoryguję czasem klatki z tygodnia po wdrożeniu w innej strefie — też jest mocno skorelowany.”',
    body: `Kusi, bo korelacja jest wysoka. Ale zmienna zmierzona po zmianie może sama zawierać efekt: build działa też w Holu, więc czas klatki w Holu w tygodniu 2 niesie te same ${fmtNum(-EFFECT)} ms. Korekta odejmuje „to, co przewiduje Hol”, czyli razem z szumem także efekt. Z modelu: θ ≈ ${fmtNum(HT.theta, 3)}, a wynik po takiej korekcie to przeciętnie ${fmtNum(EFFECT)} × (1 − ${fmtNum(HT.theta, 3)}) = ${fmtNum(EFFECT * (1 - round(HT.theta, 3)), 2)} ms zamiast ${fmtNum(EFFECT)} ms. Przedział jest wąski, więc błąd wygląda na pewny wynik. Zmienna korygująca musi pochodzić sprzed wdrożenia. Zmienna zmierzona po nim sama jest skutkiem zmiany i korekta zjada efekt, tak jak wyrównanie [[pośrednik|pośrednika]] (lekcja 11.5).`,
    watch: 'Porównaj wiersz H (korekta Holem) z D (korekta tygodniem 1) i z prawdą.',
    demo: holDemo,
    fix: { lessonId: '11.5', text: 'Diagramy przyczynowe' },
  },
];
