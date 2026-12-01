/**
 * Piaskownica 14.3: stabilność podziału (odstęp między typami, k, liczba graczy, liczba prób) i segment wycięty po wyniku
 * (okres pomiaru, próg, zróżnicowanie graczy). Ustawienia domyślne dają te same gracze i próby co kroki (zestaw A).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Readout } from '../../engine/types';
import {
  DAYS_DEF, DAYS_NEXT, DRAWS, K, SEG_THRESHOLD, SEP_DEFAULT, STREAM, aris, drawOnce, drawPlayerRows, fitPartition, preparePlayers, ratioOf,
  silhouetteOf, simulateSegment, spreadOf, streams, type Boot, type Draw, type Partition, type Players, type SegmentSim,
} from './model';
import { CAM, HIST_SAND, ari2, periodActors, stabilityScene, type PeriodGeom } from './scene';

export interface SandboxState { players: Players; ref: Partition; sil: number; draws: Draw[]; first: number[] | null; seg: SegmentSim }

const N_VALUES = [100, 150, 200, 300, 400, 600, 800, 1000, 1500, 2000];
const num = (v: unknown): number => Number(v);

/** Odczyty stabilności: średni, najmniejszy i największy indeks (po policzeniu prób) i średnia sylwetka podziału pełnego. */
export function stabilityReadouts(draws: readonly Draw[], sil: number | null): Readout[] {
  const out: Readout[] = [];
  if (draws.length > 0) {
    const s = spreadOf(aris({ draws }));
    out.push({ label: 'średni indeks', text: ari2(s.mean), value: s.mean, strong: true }, { label: 'najmniejszy indeks', text: ari2(s.min), value: s.min }, { label: 'największy indeks', text: ari2(s.max), value: s.max });
  } else out.push({ label: 'średni indeks', text: 'brak prób', strong: true });
  if (sil !== null && Number.isFinite(sil)) out.push({ label: 'średnia sylwetka podziału pełnego', text: ari2(sil), value: sil });
  return out;
}

const ratioText = (r: number | null): string => (r === null ? 'brak graczy w segmencie' : fmtFixed(r, 2));

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'odstep', label: 'Odstęp między typami', help: `0 — wszystkie typy w jednym miejscu, ${SEP_DEFAULT} — jak w kroku „Zestaw A”.`, kind: 'slider', default: SEP_DEFAULT, min: 0, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'k', label: 'Liczba skupisk k', kind: 'slider', default: K, min: 2, max: 6, step: 1, format: (v) => fmtInt(v) },
    { id: 'proby', label: 'Liczba prób bootstrapowych', kind: 'slider', default: DRAWS, min: 10, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'gracze', label: 'Liczba graczy', kind: 'slider', default: 600, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'nastepny', label: 'Mierz segment w następnym okresie', help: 'Wyłączony: ten sam okres, z którego wycięto segment. Włączony: okres po nim.', kind: 'toggle', default: false },
    { id: 'prog', label: 'Próg segmentu [sesje]', help: 'Segment: gracze z co najmniej tyloma sesjami w pierwszym okresie.', kind: 'slider', default: SEG_THRESHOLD, min: 2, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozne', label: 'Zróżnicowanie graczy', help: '0 — wszyscy gracze jednakowi, 1 — skłonności do grania wyraźnie różne.', kind: 'slider', default: 0, min: 0, max: 1, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  init: (env) => {
    const g = streams(env);
    const players = preparePlayers(drawPlayerRows(g[0], { n: num(env.params.gracze), separation: num(env.params.odstep) }));
    const ref = fitPartition(players, num(env.params.k), g[1]);
    return { players, ref, sil: silhouetteOf(players, ref.labels, g[3]), draws: [], first: null, seg: simulateSegment(num(env.params.gracze), num(env.params.rozne), num(env.params.prog), env.rng(STREAM + 2)) };
  },
  view: (d, env) => {
    const boot: Boot = { ref: d.ref, refCuts: [], draws: d.draws, firstLabels: d.first ?? d.ref.labels };
    const sc = stabilityScene({
      players: d.players, boot, shown: d.draws.length, mark: d.first !== null, geom: { cloud: { cx: -3.7, cy: 3.0, half: 2.4 }, hist: HIST_SAND },
      caption: d.draws.length === 0 ? 'Naciśnij „Policz próby bootstrapowe”, żeby sprawdzić, czy podział wraca.' : 'Kulki: podział pełny; klocki: kolejne próby bootstrapowe; pomarańczowa kreska: średni indeks.',
    });
    const next = env.params.nastepny === true, r = (p: readonly [number | null, number | null]): readonly [number | null, number | null] => p;
    const top = Math.max(4, Math.ceil(Math.max(...[...d.seg.period1, ...d.seg.period2].map((v) => v ?? 0))));
    const geom: PeriodGeom = { ax: -4.9, base: -5.2, top: -2.4, domain: top };
    const mark = (title: string, on: boolean): string => (on ? `${title} (pomiar)` : title);
    const actors: ActorSpec[] = periodActors(geom, [
      { id: 'o1', cx: -2.3, title: mark(`dni 1–${fmtInt(DAYS_DEF)}`, !next), values: r(d.seg.period1), ratio: ratioOf(d.seg.period1) },
      { id: 'o2', cx: 2.9, title: mark(`dni ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}`, next), values: r(d.seg.period2), ratio: ratioOf(d.seg.period2) },
    ]);
    return { camera: CAM, actors: [...sc.actors, ...actors], caption: sc.caption };
  },
  readouts: (d, env) => {
    const next = env.params.nastepny === true, r1 = ratioOf(d.seg.period1), r2 = ratioOf(d.seg.period2);
    const ratio = (label: string, r: number | null, strong: boolean): Readout => (r === null ? { label, text: ratioText(r), strong } : { label, text: ratioText(r), value: r, strong });
    return [
      ...stabilityReadouts(d.draws, d.sil),
      { label: 'graczy w segmencie', text: fmtPct(d.seg.inSegment / d.seg.n, 1), value: d.seg.inSegment / d.seg.n },
      ratio(`iloraz sesji segment / reszta, dni 1–${fmtInt(DAYS_DEF)}`, r1, !next),
      ratio(`iloraz sesji segment / reszta, dni ${fmtInt(DAYS_DEF + 1)}–${fmtInt(DAYS_NEXT)}`, r2, next),
    ];
  },
  actions: [{
    id: 'proby', label: 'Policz próby bootstrapowe',
    run: function* (d, env) {
      const rng = streams(env)[2], total = num(env.params.proby);
      let draws: Draw[] = [], first: number[] | null = null;
      for (let b = 0; b < total; b++) {
        const { labels, ...x } = drawOnce(d.players, d.ref, rng);
        if (b === 0) first = labels;
        draws = [...draws, x];
        yield { ...d, draws, first };
      }
      return { ...d, draws, first };
    },
    progress: (d, env) => d.draws.length / num(env.params.proby),
  }],
  intro: 'Zmieniaj odstęp między typami, liczbę skupisk i liczbę graczy, a potem naciśnij „Policz próby bootstrapowe”: klocki pokazują, jak bardzo podział zmienia się między próbami. Przy odstępie 0 typy zlewają się w jedną chmurę. Dolne słupki to segment wycięty po wyniku. Ustaw zróżnicowanie graczy na 1 i włącz pomiar w następnym okresie: przy kilkuset graczach różnica nie znika do zera, ale jest mniejsza niż w okresie, z którego wycięto segment. Ziarno zmienisz w polu „Ziarno” pod sceną.',
};
