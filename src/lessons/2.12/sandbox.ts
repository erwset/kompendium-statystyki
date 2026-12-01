/**
 * Lekcja 2.12 — piaskownica: badany obszar (sześć stref, „dowolna strefa”, „zasięg głośników”), liczba punktów
 * (skala logarytmiczna), 1 albo 20 światów, widok, generator punktów, pozycje awatarów zamiast punktów jednostajnych
 * i akcja „Rzuć jeszcze 1 000”. Na scenie najwyżej SHOW_MAX punktów pierwszego świata; liczone są wszystkie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { type Rng } from '../../stats/rng';
import { zoneIndexAt } from '../../world';
import {
  ARENA,
  AVATAR_MAX,
  BOX,
  BOXES,
  BOX_VOL,
  COVER,
  NAMES,
  N_THROW,
  SPK_TRUE,
  S_AVATARS,
  S_SANDBOX,
  S_THROW,
  VOL,
  WORLDS,
  ZONES_VOL,
  ZONE_COUNT,
  avatarPoints,
  errReach,
  inRange,
  neededPoints,
  pointAt,
  pointsInBox,
  pointsZoneFirst,
} from './model';
import { boxHeightLabel, camFor, floorActor, frontLabel, m3, outlineActor, pointItems, pointsActor, ppText, punktachMiejsc, swiatow, speakersActor, zoneLabels, zonesActor, type PointClass, type Target, type ViewKind } from './scene';

const N_VALUES = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
const ERR_VALUES = [0.005, 0.01, 0.02, 0.05];
/** Ile punktów najwyżej rysujemy (liczymy wszystkie). */
export const SHOW_MAX = 10_000;
/** Akcja dorzuca tyle punktów; łączna liczba punktów nie przekracza N_CAP. */
export const ADD = N_THROW;
const N_CAP = 200_000;

type TargetId = 'hol' | 'galeria' | 'warsztat' | 'taras' | 'tunel' | 'arena' | 'dowolna' | 'glosniki';
const TARGET_IDS: TargetId[] = ['hol', 'galeria', 'warsztat', 'taras', 'tunel', 'arena', 'dowolna', 'glosniki'];

export interface SandboxState {
  target: TargetId;
  n: number;
  worlds: number;
  view: ViewKind;
  gen: 'jednostajny' | 'strefa';
  avatars: boolean;
  err: number;
  /** Pierwsze min(n, SHOW_MAX) punktów pierwszego świata. */
  pts: Float64Array;
  /** Trafienia w badany obszar w każdym świecie (świat 1 pierwszy). */
  hits: number[];
}

const num = (v: unknown, fb: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

/** Badany obszar jako numer strefy / 'any' / 'speakers'. */
function targetOf(t: TargetId): Target {
  if (t === 'dowolna') return 'any';
  if (t === 'glosniki') return 'speakers';
  return TARGET_IDS.indexOf(t);
}

/** Bryła, w którą rzucamy: obrys albo (dla głośników) Arena; jej objętość i prawdziwa objętość obszaru. */
function setupOf(t: TargetId): { volume: number; truth: number; label: string } {
  if (t === 'glosniki') return { volume: VOL[ARENA], truth: SPK_TRUE, label: 'zasięg głośników' };
  if (t === 'dowolna') return { volume: BOX_VOL, truth: ZONES_VOL, label: 'dowolna strefa' };
  const k = TARGET_IDS.indexOf(t);
  return { volume: BOX_VOL, truth: VOL[k], label: NAMES[k] };
}

/** Czy punkt trafia w badany obszar. */
function hitTest(t: TargetId): (p: [number, number, number]) => boolean {
  if (t === 'glosniki') return inRange;
  if (t === 'dowolna') return (p) => zoneIndexAt(p) >= 0;
  const k = TARGET_IDS.indexOf(t);
  return (p) => zoneIndexAt(p) === k;
}

/** Punkty jednego świata według ustawień. */
function drawPoints(s: Pick<SandboxState, 'target' | 'gen' | 'avatars'>, n: number, rng: Rng): Float64Array {
  if (s.target === 'glosniki') return pointsInBox(n, BOXES[ARENA], rng);
  if (s.avatars) return avatarPoints(n, rng);
  return s.gen === 'strefa' ? pointsZoneFirst(n, rng) : pointsInBox(n, BOX, rng);
}

function build(s: Omit<SandboxState, 'pts' | 'hits'>, env: Parameters<Demo<SandboxState>['init']>[0]): SandboxState {
  const test = hitTest(s.target);
  const count = (pts: Float64Array): number => {
    let k = 0;
    for (let i = 0; i < pts.length / 3; i++) if (test(pointAt(pts, i))) k += 1;
    return k;
  };
  const first = drawPoints(s, s.n, s.avatars && s.target !== 'glosniki' ? env.rng(S_AVATARS) : env.rng(S_THROW));
  const hits = [count(first)];
  if (s.worlds > 1) {
    const root = env.rng(S_SANDBOX);
    for (let w = 1; w < s.worlds; w++) hits.push(count(drawPoints(s, s.n, root.fork())));
  }
  return { ...s, pts: first.slice(0, 3 * Math.min(s.n, SHOW_MAX)), hits };
}

const avatarMode = (s: Pick<SandboxState, 'avatars' | 'target'>): boolean => s.avatars && s.target !== 'glosniki';

function freqOf(s: SandboxState, w = 0): number {
  return s.hits[w] / s.n;
}

function pointClass(s: SandboxState): (i: number) => PointClass {
  const test = hitTest(s.target);
  return (i) => {
    const p = pointAt(s.pts, i);
    if (test(p)) return 'traf';
    if (s.target === 'glosniki') return 'inna';
    return zoneIndexAt(p) >= 0 ? 'inna' : 'poza';
  };
}

/** Szacunki objętości wszystkich światów. */
const estimates = (s: SandboxState): number[] => s.hits.map((h) => (h / s.n) * setupOf(s.target).volume);

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'cel',
      label: 'Badany obszar',
      kind: 'choice',
      default: 'arena',
      options: TARGET_IDS.map((id) => ({ value: id, label: id === 'dowolna' ? 'dowolna strefa' : id === 'glosniki' ? 'zasięg głośników' : NAMES[TARGET_IDS.indexOf(id)] })),
    },
    { id: 'n', label: 'Liczba punktów', kind: 'slider', default: N_THROW, values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'swiaty',
      label: 'Liczba światów',
      kind: 'choice',
      default: '1',
      options: [
        { value: '1', label: swiatow(1) },
        { value: String(WORLDS), label: swiatow(WORLDS) },
      ],
    },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: '3d',
      options: [
        { value: '3d', label: 'przestrzenny' },
        { value: 'top', label: 'z góry' },
        { value: 'side', label: 'z boku' },
      ],
    },
    {
      id: 'generator',
      label: 'Generator punktów',
      kind: 'choice',
      default: 'jednostajny',
      options: [
        { value: 'jednostajny', label: 'jednostajnie w obrysie' },
        { value: 'strefa', label: 'najpierw losowa strefa, potem punkt w niej' },
      ],
    },
    { id: 'awatary', label: 'Pozycje awatarów zamiast punktów jednostajnych', kind: 'toggle', default: false },
    { id: 'blad', label: 'Żądany błąd (do odczytu „potrzebne punkty”)', kind: 'slider', default: 0.01, values: ERR_VALUES, format: (v) => `± ${ppText(v * 100)}` },
  ],
  intro: `Wybierz obszar i liczbę punktów, a scena rzuci punkty i oszacuje objętość. Sprawdź trzy rzeczy: jak szybko maleje błąd, gdy dorzucasz punkty (przycisk „Rzuć jeszcze ${fmtInt(ADD)}”); ile punktów potrzeba dla Tunelu, a ile dla Areny przy tym samym błędzie; co robią z szacunkiem generator „najpierw strefa” i pozycje awatarów. Dla zasięgu głośników punkty zawsze padają jednostajnie w Arenie. Pozycji awatarów jest najwyżej ${fmtInt(AVATAR_MAX)} i tylko w jednym świecie.`,
  init(env) {
    const t = String(env.params.cel ?? 'arena') as TargetId;
    const target = TARGET_IDS.includes(t) ? t : 'arena';
    const avatars = env.params.awatary === true;
    const v = String(env.params.widok ?? '3d');
    const base = {
      target,
      avatars,
      n: num(env.params.n, N_THROW),
      worlds: env.params.swiaty === String(WORLDS) ? WORLDS : 1,
      view: (v === 'top' || v === 'side' ? v : '3d') as ViewKind,
      gen: (env.params.generator === 'strefa' ? 'strefa' : 'jednostajny') as SandboxState['gen'],
      err: num(env.params.blad, 0.01),
    };
    if (avatarMode(base)) {
      base.n = Math.min(base.n, AVATAR_MAX);
      base.worlds = 1;
    }
    return build(base, env);
  },
  actions: [
    {
      id: 'wiecej',
      label: `Rzuć jeszcze ${fmtInt(ADD)}`,
      *run(s, env) {
        const cap = avatarMode(s) ? AVATAR_MAX : N_CAP;
        return build({ target: s.target, worlds: s.worlds, view: s.view, gen: s.gen, avatars: s.avatars, err: s.err, n: Math.min(cap, s.n + ADD) }, env);
      },
    },
  ],
  view(s): SceneSpec {
    const t = targetOf(s.target);
    const shown = Math.min(s.n, SHOW_MAX);
    const cls = pointClass(s);
    const items = pointItems(s.pts, shown, cls);
    const labels = [
      ...zoneLabels(s.view, t, s.view === 'side' && typeof t === 'number' ? [t] : undefined),
      ...(s.view === 'side' ? [boxHeightLabel()] : []),
      ...(s.view === '3d' ? [frontLabel('licznik', `trafienia: ${fmtInt(s.hits[0])} z ${fmtInt(s.n)}`, 'orange', ['traf'])] : []),
    ];
    return {
      camera: camFor(s.view),
      actors: [floorActor(), outlineActor(), zonesActor(t), speakersActor(s.target === 'glosniki'), pointsActor(items), { kind: 'labels', id: 'podpisy', items: labels }],
      caption: `Pomarańczowe punkty trafiły w badany obszar (${setupOf(s.target).label}), niebieskie — obok, szare — poza strefami.${s.n > SHOW_MAX ? ` Na scenie pierwsze ${fmtInt(SHOW_MAX)} z ${fmtInt(s.n)} punktów; odczyty liczą wszystkie.` : ''}`,
    };
  },
  readouts(s): Readout[] {
    const st = setupOf(s.target);
    const f = freqOf(s);
    const est = f * st.volume;
    const truthShare = st.truth / st.volume;
    const reach = errReach(truthShare, s.n);
    const out: Readout[] = [
      { label: 'trafienia', text: `${fmtInt(s.hits[0])} z ${fmtInt(s.n)}`, tag: 'traf' },
      { label: 'częstość trafień', text: fmtFixed(f, 4), value: f, tag: 'traf' },
      { label: 'szacunek objętości', text: m3(est, 1), value: est, strong: true },
      { label: 'prawda', text: m3(st.truth, st.truth % 1 === 0 ? 0 : 2), value: st.truth },
      { label: 'błąd szacunku (szacunek − prawda)', text: `${est - st.truth > 0.05 ? '+' : ''}${m3(est - st.truth, 1)}`, value: est - st.truth },
      { label: `zasięg błędu (${fmtInt(COVER.k)} z ${fmtInt(COVER.of)}) przy ${punktachMiejsc(s.n)}`, text: `± ${fmtFixed(reach, 4)} (± ${m3(reach * st.volume, 1)})`, tag: 'zasieg' },
    ];
    const need = neededPoints(truthShare, s.err);
    out.push({ label: `potrzebne punkty na błąd ± ${ppText(s.err * 100)}`, text: fmtInt(Math.ceil(need - 1e-9)), value: Math.ceil(need - 1e-9) });
    if (s.worlds > 1) {
      const e = estimates(s);
      const inside = s.hits.filter((h) => Math.abs(h - truthShare * s.n) <= reach * s.n + 1e-9).length;
      out.push({ label: `szacunki z ${fmtInt(s.worlds)} światów`, text: `od ${m3(Math.min(...e), 1)} do ${m3(Math.max(...e), 1)}` });
      out.push({ label: 'światy w zasięgu błędu', text: `${fmtInt(inside)} z ${fmtInt(s.worlds)}`, strong: true });
    }
    if (avatarMode(s)) out.push({ label: 'uwaga', text: 'awatary nie wypełniają obrysu jednostajnie — szacunek objętości jest obciążony' });
    else if (s.gen === 'strefa' && s.target !== 'glosniki') out.push({ label: 'uwaga', text: `każda strefa dostaje 1/${fmtInt(ZONE_COUNT)} punktów, niezależnie od objętości — szacunek jest obciążony` });
    return out;
  },
  formulas(s): LiveFormula[] {
    const st = setupOf(s.target);
    const est = freqOf(s) * st.volume;
    return [
      {
        result: { label: 'szacunek objętości (m³)', value: est, text: fmtFixed(est, 1), tag: 'traf' },
        expr: [
          { label: 'trafienia', value: s.hits[0], text: fmtInt(s.hits[0]), tag: 'traf' },
          '/',
          { label: 'wszystkie punkty', value: s.n, text: fmtInt(s.n) },
          '×',
          { label: s.target === 'glosniki' ? 'objętość Areny' : 'objętość obrysu', value: st.volume, text: fmtInt(st.volume) },
        ],
        note: s.hits[0] === 0 ? 'Żaden punkt nie trafił — szacunek wynosi zero. Dorzuć punktów.' : `Prawda: ${m3(st.truth, st.truth % 1 === 0 ? 0 : 2)}; szansa trafienia z geometrii ${fmtNum(st.truth / st.volume, 4)} (${fmtPct(st.truth / st.volume, 1)}).`,
      },
    ];
  },
};
