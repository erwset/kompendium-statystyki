/**
 * Lekcja 8.C5 — piaskownica: tabela zmian z lekcji albo losowa (liczba graczy, odsetek awarii przed, prawdziwa zmiana,
 * stałość graczy, brakujące dni w oknie „po”) z odczytami testu McNemara i — obok, jako inne pytanie — testu dwóch odsetków.
 * Akcja „1 000 światów” liczy, jak często alarmuje każdy z testów.
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { BANDS, flatCamera, nullActors } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { mcNemarTest } from '../../stats/htest';
import {
  ALPHA, LESSON_CELLS, STREAM_SANDBOX, STREAM_WORLDS, WORLDS, cellProbs, changeOf, changes, drawCells, drawWorld, groupsAlarm, groupsNumbers, mcnemarAlarm, mcnemarChi, tableOf, total, yesAfter, yesBefore,
  type Cells, type World,
} from './model';
import { CELL, CELL_COLORS, changeStack, nullDistFor, planeMosaic, pShow } from './scene';

interface SandboxState {
  mode: 'lekcja' | 'swiat';
  t: Cells;
  world: World;
  /** Odsetki alarmów po akcji „1 000 światów” (null — jeszcze nie liczono). */
  rates: { done: number; mcnemar: number; groups: number } | null;
}

const X0 = BANDS.bottom.x0;
const X1 = BANDS.bottom.x1;
const TOP = BANDS.top.y1;
const CHUNK = 100;

export const worldOf = (p: Record<string, unknown>): World => ({
  n: Math.round(Number(p.n)),
  before: Number(p.przed) / 100,
  delta: Number(p.zmiana) / 100,
  steady: Number(p.stalosc),
  missing: Math.round(Number(p.brak)),
});

const pText = (p: number, ok: boolean): string => (ok && Number.isFinite(p) ? pShow(p) : '—');

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie to ta sama tabela zmian co w krokach (${fmtInt(LESSON_CELLS.both)} / ${fmtInt(LESSON_CELLS.gone)} / ${fmtInt(LESSON_CELLS.fresh)} / ${fmtInt(LESSON_CELLS.neither)}). „Losowi gracze” losują tabelę ze świata ustawionego suwakami: stałość graczy 0 znaczy, że tydzień „po” nie zależy od tygodnia „przed”, stałość 1 — że awarie trzymają się tego samego gracza; brakujące dni skracają okno „po”. Przycisk „${fmtInt(WORLDS)} światów” liczy w światach o ustawieniach suwaków, jak często alarmuje każdy test (p poniżej progu ${fmtFixed(ALPHA, 2)}). Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'zrodlo', label: 'dane', kind: 'choice', default: 'lekcja', options: [{ value: 'lekcja', label: 'gracze z lekcji' }, { value: 'swiat', label: 'losowi gracze' }] },
    { id: 'n', label: 'liczba graczy (losowi)', kind: 'slider', default: 400, min: 20, max: 5000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'przed', label: 'odsetek awarii przed (losowi)', kind: 'slider', default: 17, min: 2, max: 40, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'zmiana', label: 'prawdziwa zmiana odsetka (losowi)', kind: 'slider', default: -5, min: -10, max: 5, step: 0.5, format: (v) => `${fmtSigned(v, 1)} pkt` },
    { id: 'stalosc', label: 'stałość graczy (losowi)', kind: 'slider', default: 0.55, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'brak', label: 'brakujące dni w oknie „po” (losowi)', kind: 'slider', default: 0, min: 0, max: 4, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env: Env): SandboxState => {
    const world = worldOf(env.params);
    const mode = env.params.zrodlo === 'swiat' ? 'swiat' : 'lekcja';
    return { mode, world, t: mode === 'lekcja' ? LESSON_CELLS : drawWorld(env.rng(STREAM_SANDBOX), world), rates: null };
  },
  view: (s) => {
    const n = total(s.t);
    const m = changes(s.t);
    const title: LabelItem = { key: 'title', pos: [X0, TOP - 0.3, 0], text: `${fmtInt(n)} graczy, ${s.mode === 'lekcja' ? 'tabela z lekcji' : 'tabela z ustawień suwaków'}`, style: 'title', anchor: 'left', keepLit: true };
    const counts = [s.t.both, s.t.gone, s.t.fresh, s.t.neither];
    const legend: LabelItem[] = counts.map((v, k) => ({ key: `l${k}`, pos: [X0 + 10.8, TOP - 1.4 - 0.8 * k, 0], text: `${CELL[k]}: ${fmtInt(v)} (${fmtPct(v / n, 1)})`, style: 'normal', color: CELL_COLORS[k], anchor: 'left', tags: [k === 1 || k === 2 ? 'zmiana' : 'zgodne'] }));
    const actors: ActorSpec[] = [
      ...planeMosaic('pole', X0, X0 + 10.2, 2.3, TOP - 0.9, s.t),
      { kind: 'labels', id: 'pole-podpisy', items: [title, ...legend] },
      ...changeStack('pias', X0, X1, 0.85, s.t.gone, s.t.fresh),
    ];
    if (m > 0) actors.push(...nullActors(nullDistFor(m, 'x', s.t.fresh), mcNemarTest(tableOf(s.t), { exact: true }), BANDS.bottom));
    else actors.push({ kind: 'labels', id: 'pole-pusto', items: [{ key: 'none', pos: [X0, BANDS.bottom.y1 - 1, 0], text: 'Nikt nie zmienił stanu: nie ma czego testować.', style: 'normal', anchor: 'left' }] });
    return { camera: flatCamera(23.4, 13, [0, 0, 0]), actors, caption: 'Pola mozaiki mają wielkość proporcjonalną do liczby graczy (wiersz = przed, kolumna = po); pod nią zmiany i świat bez efektu.' };
  },
  readouts: (s) => {
    const n = total(s.t);
    const m = changes(s.t);
    const out: Readout[] = [
      { label: 'tak → tak', text: fmtInt(s.t.both), value: s.t.both, tag: 'zgodne' },
      { label: 'tak → nie', text: fmtInt(s.t.gone), value: s.t.gone, tag: 'zmiana' },
      { label: 'nie → tak', text: fmtInt(s.t.fresh), value: s.t.fresh, tag: 'zmiana' },
      { label: 'nie → nie', text: fmtInt(s.t.neither), value: s.t.neither, tag: 'zgodne' },
      { label: 'pary niezgodne', text: `${fmtInt(m)} (${fmtPct(m / n, 1)} graczy)`, value: m },
    ];
    const ok = m > 0;
    const exact = ok ? mcNemarTest(tableOf(s.t), { exact: true }).pValue : NaN;
    const chi = ok ? mcnemarChi(s.t, true).pValue : NaN;
    const groups = groupsNumbers(s.t);
    const ch = changeOf(s.t);
    out.push(
      { label: 'wartość p McNemara (dokładnie)', text: pText(exact, ok), value: exact, strong: true },
      { label: 'wartość p McNemara (chi-kwadrat z poprawką)', text: pText(chi, ok), value: chi },
      { label: 'wartość p testu dwóch odsetków (inne pytanie)', text: yesBefore(s.t) + yesAfter(s.t) > 0 ? fmtP(groups.p) : '—', value: groups.p },
      { label: 'zmiana odsetka (przedział dla par)', text: `${fmtSigned(100 * ch.delta, 1)} pkt (${fmtSigned(100 * ch.lower, 1)} … ${fmtSigned(100 * ch.upper, 1)})`, value: ch.delta, tag: 'przedzial' },
    );
    if (s.rates) {
      out.push(
        { label: `alarmy McNemara w ${fmtInt(s.rates.done)} światach`, text: fmtPct(s.rates.mcnemar, 1), value: s.rates.mcnemar, strong: true },
        { label: `alarmy testu dwóch odsetków w ${fmtInt(s.rates.done)} światach`, text: fmtPct(s.rates.groups, 1), value: s.rates.groups },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        const probs = cellProbs(s.world);
        let a = 0;
        let g = 0;
        for (let i = 0; i < WORLDS; i++) {
          const t = drawCells(rng, s.world.n, probs);
          if (mcnemarAlarm(t.gone, t.fresh)) a++;
          if (groupsAlarm(t)) g++;
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, rates: { done: i + 1, mcnemar: a / (i + 1), groups: g / (i + 1) } };
        }
        return { ...s, rates: { done: WORLDS, mcnemar: a / WORLDS, groups: g / WORLDS } };
      },
      progress: (s) => (s.rates ? s.rates.done / WORLDS : 0),
    },
  ],
};
