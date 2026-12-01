/**
 * Lekcja 2.2 — piaskownica: wybór zdarzenia, liczba punktów startowych w Holu (pozostałe strefy po jednym),
 * przełącznik „punkt zajęty” (bez przekątnej) i akcja „Losuj 3 600 par” z częstością obok rachunku.
 * Rachunek to liczenie przez wypisanie wszystkich par — także „co najmniej jeden w Holu” (bez reguł z lekcji 2.3).
 */
import { fmtCount, fmtFixed, fmtInt, fmtList } from '../../engine/format';
import { SCENE_AREA, type PixelArea } from '../../engine/pixels';
import type { Demo, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  ARENA,
  HOL,
  HOL_N,
  HOL_SLIDER,
  OTHER_ZONES,
  SIM_PAIRS,
  STREAM_SANDBOX,
  TUNEL,
  Z3_LIMIT,
  countEvent,
  drawPairs,
  outcomes,
  pointsWithHol,
  tallyPairs,
  zoneName,
  type EventId,
  type Point,
} from './model';
import { barItems, blocksActor, bottomLabel, cellItem, cellLabel, eventColor, eventTag, gridGeo, pointHeaders, titleLabel, type GridGeo } from './scene';

export interface SandboxState {
  n: number;
  occupied: boolean;
  ev: EventId;
  /** Wylosowane pary [a0, b0, …] albo null; `done` — ile z nich już pokazano. */
  sim: Uint8Array | null;
  done: number;
}

const H = zoneName(HOL);
export const EVENT_OPTIONS: Array<{ value: EventId; label: string }> = [
  { value: 'ta-sama', label: 'oba w tej samej strefie' },
  { value: 'hol-jeden', label: `co najmniej jeden w strefie ${H}` },
  { value: 'hol-arena', label: `A w strefie ${H}, B w strefie ${zoneName(ARENA)}` },
  { value: 'rozne', label: 'różne punkty' },
  { value: 'tunel', label: `A w strefie ${zoneName(TUNEL)}` },
];
const evLabel = (ev: EventId): string => EVENT_OPTIONS.find((o) => o.value === ev)?.label ?? ev;
const CHUNK = 600;

/** Podpis zdarzenia: zwykły, a dla zdarzenia bez klocków albo ze wszystkimi — z jego nazwą. */
function eventCaption(ev: EventId, c: { match: number; all: number }): string {
  if (c.match === 0) return `Żaden klocek nie należy do zdarzenia „${evLabel(ev)}” — to zdarzenie niemożliwe, wszystkie są niebieskie.`;
  if (c.match === c.all) return `Wszystkie klocki należą do zdarzenia „${evLabel(ev)}” — to zdarzenie pewne.`;
  return `Pomarańczowe klocki należą do zdarzenia „${evLabel(ev)}”, niebieskie nie.`;
}

const geoCache = new Map<number, GridGeo>();
/** Układ siatki dla n punktów w Holu (liczony raz na n). */
export function sandboxGeo(n: number, area: PixelArea = SCENE_AREA.piaskownica): GridGeo {
  const key = n * 10_000 + area.W;
  if (!geoCache.has(key)) geoCache.set(key, gridGeo(pointsWithHol(n), area, { bar: true }));
  return geoCache.get(key)!;
}

/** Scena siatki dla wariantu (wspólna dla piaskownicy i zadania-manipulacji). */
export function variantScene(pts: Point[], geo: GridGeo, occupied: boolean, ev: EventId, extra: { labels?: LabelItem[]; sim?: Uint8Array | null; done?: number; caption?: string } = {}): SceneSpec {
  const cells = outcomes(pts.length, occupied);
  const count = countEvent(pts, ev, occupied);
  const done = extra.sim ? (extra.done ?? 0) : 0;
  const tally = extra.sim && done > 0 ? tallyPairs(extra.sim, pts, ev, done) : null;
  const labels: LabelItem[] = [
    titleLabel(geo, 'wiersz: punkt startowy A · kolumna: punkt startowy B'),
    ...pointHeaders(geo, pts),
    bottomLabel(geo, `pasujące: ${fmtInt(count.match)} z ${fmtCount(count.all, 'wyniku', 'wyników', 'wyników')}`),
    ...(tally ? cells.map(([a, b]) => cellLabel(geo, a, b, 'punkty', fmtInt(tally.cells[a * pts.length + b]))) : []),
    ...(extra.labels ?? []),
  ];
  return {
    camera: geo.cam,
    actors: [
      blocksActor(
        'wyniki',
        cells.map(([a, b]) => cellItem(geo, pts, a, b, 'punkty', { color: eventColor(ev, pts, a, b), tags: [eventTag(ev, pts, a, b)] })),
      ),
      blocksActor('pasek', tally ? barItems(geo, tally.match, done, SIM_PAIRS) : []),
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: extra.caption ?? `${eventCaption(ev, count)}${occupied ? ' Przekątnej nie ma: drugi awatar nie może zająć punktu pierwszego.' : ''}`,
  };
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

function chance(s: SandboxState): { match: number; all: number; p: number } {
  const c = countEvent(pointsWithHol(s.n), s.ev, s.occupied);
  return { ...c, p: c.match / c.all };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'zdarzenie', label: 'Zdarzenie', kind: 'choice', default: 'ta-sama', options: EVENT_OPTIONS },
    {
      id: 'hol',
      label: `Punkty startowe w strefie ${H}`,
      help: `Pozostałe strefy (${fmtList(OTHER_ZONES.map(zoneName))}) mają po jednym punkcie.`,
      kind: 'slider',
      default: HOL_N,
      min: HOL_SLIDER.min,
      max: HOL_SLIDER.max,
      step: HOL_SLIDER.step,
      format: (v) => fmtCount(v, 'punkt', 'punkty', 'punktów'),
    },
    { id: 'zajety', label: 'Drugi awatar nie może zająć punktu pierwszego', kind: 'toggle', default: false },
  ],
  intro: `Wybierz zdarzenie i zobacz, które klocki do niego należą. Suwak dopisuje punkty startowe w strefie ${H}, przełącznik usuwa przekątną. Sprawdź: przy ilu punktach w strefie ${H} szansa tej samej strefy przekracza ${fmtInt(Z3_LIMIT.num)}/${fmtInt(Z3_LIMIT.den)}? Ile klocków ma „co najmniej jeden w strefie ${H}”? Jak zmienia się szansa tej samej strefy, gdy punkt jest zajęty? Losowanie sprawdza rachunek.`,
  init(env) {
    const v = env.params.zdarzenie;
    const ev = EVENT_OPTIONS.some((o) => o.value === v) ? (v as EventId) : 'ta-sama';
    return { n: num(env.params.hol, HOL_N), occupied: env.params.zajety === true, ev, sim: null, done: 0 };
  },
  view(s) {
    const pts = pointsWithHol(s.n);
    return variantScene(pts, sandboxGeo(s.n), s.occupied, s.ev, { sim: s.sim, done: s.done });
  },
  readouts(s): Readout[] {
    const c = chance(s);
    const out: Readout[] = [
      { label: 'liczba wszystkich wyników', text: fmtInt(c.all), value: c.all, tag: 'wynik' },
      { label: 'liczba pasujących wyników', text: fmtInt(c.match), value: c.match, tag: 'pasuje' },
      { label: 'szansa = pasujące / wszystkie', text: fmtFixed(c.p, 3), value: c.p, tag: 'pasuje', strong: true },
    ];
    if (s.sim && s.done > 0) {
      const t = tallyPairs(s.sim, pointsWithHol(s.n), s.ev, s.done);
      out.push({ label: `częstość z losowania (${fmtInt(s.done)} par)`, text: fmtFixed(t.match / t.all, 3), value: t.match / t.all });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = chance(s);
    const out: LiveFormula[] = [
      {
        result: { label: 'szansa zdarzenia', value: c.p, text: fmtFixed(c.p, 3), tag: 'pasuje' },
        expr: [{ label: 'pasujące wyniki', value: c.match, text: fmtInt(c.match), tag: 'pasuje' }, '/', { label: 'wszystkie wyniki', value: c.all, text: fmtInt(c.all), tag: 'wynik' }],
      },
    ];
    if (s.sim && s.done > 0) {
      const t = tallyPairs(s.sim, pointsWithHol(s.n), s.ev, s.done);
      out.push({
        result: { label: 'częstość z losowania', value: t.match / t.all, text: fmtFixed(t.match / t.all, 3) },
        expr: [{ label: 'pary w zdarzeniu', value: t.match, text: fmtInt(t.match), tag: 'pasuje' }, '/', { label: 'wylosowane pary', value: t.all, text: fmtInt(t.all) }],
      });
    }
    return out;
  },
  actions: [
    {
      id: 'losuj',
      label: `Losuj ${fmtInt(SIM_PAIRS)} par`,
      *run(start, env) {
        const sim = drawPairs(env.rng(STREAM_SANDBOX), pointsWithHol(start.n).length, start.occupied, SIM_PAIRS);
        for (let done = CHUNK; done < SIM_PAIRS; done += CHUNK) yield { ...start, sim, done };
        return { ...start, sim, done: SIM_PAIRS };
      },
      progress: (s) => s.done / SIM_PAIRS,
    },
  ],
};
