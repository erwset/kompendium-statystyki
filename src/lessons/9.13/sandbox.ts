/**
 * Piaskownica 9.13: stopień, liczba części walidacji, liczba sesji, szum, rodzaj podziału (stały / losowy / po graczach),
 * dane „gracze” (pułapka 2) i wiązka krzywych z nowych losowań. Domyślne ustawienia dają te same sesje i te same liczby co kroki lekcji.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  BUNDLE_RUNS, BUNDLE_X, DEFAULT_DEGREE, FOLDS, MAX_DEGREE, MAX_FOLDS, N, NOISE_SD, STREAM_FOLDS, STREAM_SAND, STREAM_SAND_BUNDLE, WORLD,
  curveOf, drawFresh, drawPlayerSets, drawSets, drawWorld, evaluate, foldAssign, foldsFor, rmse, usableDegree, type DegreeRow, type Sets, type SplitMode,
} from './model';
import { lessonScene, stepsPlot } from './scene';

interface Sand {
  sets: Sets;
  players: boolean;
  mode: SplitMode;
  /** Liczba części po przycięciu (nie więcej niż sesji albo graczy) i największy stopień możliwy do dopasowania. */
  folds: number;
  maxDegree: number;
  degree: number;
  rows: DegreeRow[];
  bundle: number[][] | null;
}

const num = (env: Env, id: string, def: number): number => Number(env.params[id] ?? def);
const f2 = (v: number): string => fmtFixed(v, 2), f3 = (v: number): string => fmtFixed(v, 3);

function init(env: Env): Sand {
  const players = env.params.gracze === true, n = Math.round(num(env, 'n', N)), noise = num(env, 'szum', NOISE_SD);
  const sets = players ? drawPlayerSets(env.rng(STREAM_SAND)) : drawSets(env.rng(STREAM_SAND), n, noise);
  const asked = String(env.params.podzial ?? 'staly') as SplitMode, mode: SplitMode = asked === 'gracze' && !players ? 'losowy' : asked;
  const k = Math.round(num(env, 'czesci', FOLDS)), folds = foldsFor(sets, k, mode), fold = foldAssign(sets, k, mode, env.rng(STREAM_FOLDS));
  const largest = Math.max(...Array.from({ length: folds }, (_, p) => fold.filter((f) => f === p).length));
  const maxDegree = usableDegree(MAX_DEGREE, sets.x.length, largest), degree = Math.min(Math.round(num(env, 'stopien', DEFAULT_DEGREE)), maxDegree);
  const rows = Array.from({ length: MAX_DEGREE }, (_, i) => ({ ...evaluate(sets, Math.min(i + 1, maxDegree), fold, folds), degree: i + 1 }));
  let bundle: number[][] | null = null;
  if (env.params.wiazka === true) {
    const rng = env.rng(STREAM_SAND_BUNDLE);
    bundle = Array.from({ length: BUNDLE_RUNS }, () => {
      const s = players ? (() => { const w = drawWorld(rng); return { x: w.x, y1: w.y } as Pick<Sets, 'x' | 'y1'>; })() : drawFresh(rng, sets.x.length, noise);
      return curveOf(s.x, s.y1, degree, BUNDLE_X);
    });
  }
  return { sets, players, mode, folds, maxDegree, degree, rows, bundle };
}

function view(s: Sand, env: Env): SceneSpec {
  const d = s.degree, note = d < Math.round(num(env, 'stopien', DEFAULT_DEGREE)) ? ` Stopień przycięty do ${fmtInt(d)}: wyższego nie da się dopasować na odłożonych częściach.` : '';
  return lessonScene({
    area: SCENE_AREA.piaskownica, split: true, sets: s.sets, week2: 1, curve: { values: curveOf(s.sets.x, s.sets.y1, d) }, bundleA: s.bundle,
    plot: stepsPlot(s.rows, { ucz: 1, t2: 1, cv: 1, markers: [Math.round(num(env, 'stopien', DEFAULT_DEGREE))], shown: true, t2Label: 'nowe sesje', yTop: Math.max(3, Math.ceil(Math.max(...s.rows.flatMap((r) => [r.train, r.test])))) }),
    caption: `Niebieskie kulki: sesje uczące. Blade kulki z obwódką: nowe sesje. Pomarańczowa krzywa: stopień ${fmtInt(d)}${s.bundle ? `; cienkie pomarańczowe linie: ${fmtInt(BUNDLE_RUNS)} krzywych z nowych losowań` : ''}. Dolny wykres: dane uczące, nowe sesje, walidacja.${note}`,
  });
}

function readouts(s: Sand, env: Env): Readout[] {
  const r = s.rows[Math.round(num(env, 'stopien', DEFAULT_DEGREE)) - 1], sums = r.sums, total = sums.reduce((a, b) => a + b, 0);
  const out: Readout[] = [
    { label: 'średni kwadrat odstępu, dane uczące', text: `${f3(r.train)} ms²`, value: r.train, tag: 'dane' },
    { label: s.players ? 'średni kwadrat odstępu, nowi gracze' : 'średni kwadrat odstępu, nowe sesje', text: `${f3(r.test)} ms²`, value: r.test, tag: 'tydzien2' },
    { label: `wynik walidacji krzyżowej (${fmtInt(s.folds)} części)`, text: `${f3(r.cv)} ms²`, value: r.cv, tag: 'cv', strong: true },
    { label: 'typowy odstęp w walidacji', text: `${f2(rmse(r.cv))} ms`, value: rmse(r.cv), tag: 'cv' },
    { label: 'R² na danych uczących', text: f3(r.r2Train), value: r.r2Train, tag: 'dane' },
    { label: 'sumy kwadratów odstępów po częściach', text: s.folds <= 10 ? sums.map(f3).join('; ') : `od ${f3(Math.min(...sums))} do ${f3(Math.max(...sums))} (${fmtInt(s.folds)} części)`, tag: 'czesc' },
    { label: 'suma po częściach / liczba sesji', text: `${f3(total)} / ${fmtInt(s.sets.x.length)}`, tag: 'cv' },
  ];
  const asked = Math.round(num(env, 'czesci', FOLDS));
  if (asked !== s.folds) out.push({ label: 'liczba części', text: `${fmtInt(s.folds)} (przycięta do liczby ${s.mode === 'gracze' ? 'graczy' : 'sesji'})` });
  if (String(env.params.podzial) === 'gracze' && !s.players) out.push({ label: 'podział po graczach', text: 'bez danych „gracze” to podział losowy sesji' });
  if (s.players) out.push({ label: 'dane „gracze”', text: `${fmtInt(WORLD.players)} graczy po ${fmtInt(WORLD.sessions)} sesji; suwaki „liczba sesji” i „szum” nie działają` });
  return out;
}

export const sandbox: Demo<Sand> = {
  params: [
    { id: 'stopien', label: 'stopień wielomianu', kind: 'slider', default: DEFAULT_DEGREE, min: 1, max: MAX_DEGREE, step: 1, format: (v) => fmtInt(v) },
    { id: 'czesci', label: 'liczba części walidacji', kind: 'slider', default: FOLDS, min: 2, max: MAX_FOLDS, step: 1, format: (v) => (v === MAX_FOLDS ? `${fmtInt(v)} (zostaw jedną)` : fmtInt(v)), help: `Przy ${fmtInt(MAX_FOLDS)} częściach i ${fmtInt(N)} sesjach każda część to jedna sesja.` },
    { id: 'n', label: 'liczba sesji', kind: 'slider', default: N, min: 10, max: 200, step: 1, scale: 'log', format: (v) => fmtInt(v), help: `Przy innej liczbie niż ${fmtInt(N)} sesje są losowane z tej samej prawdy i tego samego szumu.` },
    { id: 'szum', label: 'szum', kind: 'slider', default: NOISE_SD, min: 0.2, max: 3, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms`, help: 'Odchylenie standardowe szumu czasu klatki.' },
    { id: 'podzial', label: 'podział na części', kind: 'choice', default: 'staly', options: [{ value: 'staly', label: 'stały (co k-ta sesja)' }, { value: 'losowy', label: 'losowy (sesje)' }, { value: 'gracze', label: 'po graczach' }] },
    { id: 'gracze', label: 'dane: gracze po kilka sesji', kind: 'toggle', default: false, help: `Pułapka 2: ${fmtInt(WORLD.players)} graczy po ${fmtInt(WORLD.sessions)} sesji; każdy gra przy podobnej liczbie awatarów.` },
    { id: 'wiazka', label: 'wiązka krzywych z nowych losowań', kind: 'toggle', default: false },
  ],
  init, view, readouts,
  intro: 'Ustawienia domyślne dają te same sesje i te same liczby co kroki lekcji. Zmieniaj stopień, liczbę części i szum. Przełącz „podział na części” na losowy albo po graczach i włącz „dane: gracze po kilka sesji”, żeby zobaczyć, jak wynik walidacji zależy od podziału. Inne losowanie: pole „Ziarno” pod sceną.',
};
