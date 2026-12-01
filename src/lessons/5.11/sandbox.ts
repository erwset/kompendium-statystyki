/**
 * Lekcja 5.11 — piaskownica: wykres 28 dni z dowolną zmianą częstości, limitem zapisu i prawdziwą zmianą przycięć,
 * a pod nim tabela sesji z decyzją na początku albo na końcu śladu. Ustawienia domyślne dają te same liczby co kroki.
 */
import { fmtInt, fmtNum, krotnie } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  CHANGE_DAY, CHANGE_HOUR, DAILY, DAYS, KEEP_OTHERS, RATE_AFTER, RATE_BEFORE, STREAM_SERIES, STREAM_SESSIONS, type Cfg, type Decision, type Kept, type Series,
  buildSeries, daySpread, docRestored, drawNoise, drawSessionNoise, hourText, keptSessions, sessionShares, spanMean,
} from './model';
import { axisMaxFor, dailyScene, pct } from './scene';

export interface SandboxState { cfg: Cfg; series: Series; kept: Kept; decision: Decision; keep: number }

const pctInput = (v: number): string => `${fmtNum(v, 1)}%`;
const signed = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtInt(Math.abs(v))}%`;
const DEMO_SHIFT = -20;
const LIMITS = [500, 1_000, 2_000, 3_000, 5_000, 10_000];
const SAVED_NOMINAL = 6_000;
const RESTORED_NOMINAL = 60_000;

export const cfgOf = (env: Env): Cfg => ({
  before: Number(env.params.before ?? 100 * RATE_BEFORE) / 100,
  after: Number(env.params.after ?? 100 * RATE_AFTER) / 100,
  day: Number(env.params.day ?? CHANGE_DAY),
  hour: Number(env.params.hour ?? CHANGE_HOUR),
  shift: Number(env.params.shift ?? 0) / 100,
  limit: Number(env.params.limit ?? 0),
});
const decisionOf = (env: Env): Decision => (env.params.decision === 'start' ? 'start' : 'koniec');
const keepOf = (env: Env): number => Number(env.params.keep ?? 100 * KEEP_OTHERS) / 100;
const recordedOf = (env: Env): boolean => env.params.recorded !== false;

const restoredOf = (s: SandboxState, env: Env): number[] => (recordedOf(env) ? s.series.restored : docRestored(s.series.saved, s.cfg));
const pair = (xs: readonly number[], c: Cfg): string => `${fmtInt(spanMean(xs, 1, c.day - 1))} / ${fmtInt(spanMean(xs, c.day + 1, DAYS))}`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'before', label: 'Częstość zapisu przed zmianą', kind: 'slider', default: 100 * RATE_BEFORE, min: 0.5, max: 100, step: 0.5, scale: 'log', format: pctInput },
    { id: 'after', label: 'Częstość zapisu po zmianie', kind: 'slider', default: 100 * RATE_AFTER, min: 0.5, max: 100, step: 0.5, scale: 'log', format: pctInput },
    { id: 'day', label: 'Dzień zmiany', kind: 'slider', default: CHANGE_DAY, min: 2, max: DAYS - 1, step: 1, format: (v) => `${fmtInt(v)} listopada` },
    { id: 'hour', label: 'Godzina zmiany', kind: 'slider', default: CHANGE_HOUR, min: 0, max: 23, step: 1, format: hourText },
    { id: 'recorded', label: 'Szansa zapisana przy rekordzie', kind: 'toggle', default: true, help: 'Wyłączone: waga dnia pochodzi tylko z dokumentacji, czyli z ustawienia obowiązującego w tym dniu.' },
    { id: 'shift', label: 'Prawdziwa zmiana przycięć od chwili zmiany', kind: 'slider', default: 0, min: -30, max: 30, step: 5, format: signed },
    {
      id: 'limit', label: 'Limit zapisu na godzinę', kind: 'choice', default: '0', help: 'Z limitem ruch ma rytm dobowy, a szansa godziny to mniejsza z liczb: ustawiona częstość albo limit / ruch godziny.',
      options: [{ value: '0', label: 'bez limitu' }, ...LIMITS.map((l) => ({ value: String(l), label: fmtInt(l) }))],
    },
    { id: 'decision', label: 'Decyzja o zachowaniu sesji', kind: 'choice', default: 'koniec', options: [{ value: 'koniec', label: 'na końcu śladu' }, { value: 'start', label: 'na początku śladu' }] },
    { id: 'keep', label: 'Zachowane sesje bez awarii', kind: 'slider', default: 100 * KEEP_OTHERS, min: 1, max: 100, step: 1, format: (v) => `${fmtInt(v)}%`, help: 'Przy decyzji na początku śladu tyle samo zachowanych jest wszystkich sesji.' },
    {
      id: 'scale', label: 'Skala wykresu', kind: 'choice', default: 'odtworzone',
      options: [{ value: 'odtworzone', label: `odtworzone (0–${fmtInt(RESTORED_NOMINAL)})` }, { value: 'zapisane', label: `zapisane (0–${fmtInt(SAVED_NOMINAL)})` }],
    },
  ],
  init: (env) => {
    const cfg = cfgOf(env), decision = decisionOf(env), keep = keepOf(env);
    return {
      cfg, decision, keep,
      series: buildSeries(drawNoise(env.rng(STREAM_SERIES)), cfg),
      kept: keptSessions(drawSessionNoise(env.rng(STREAM_SESSIONS)), keep, decision),
    };
  },
  view: (s, env) => {
    const c = s.cfg, k = s.kept, sh = sessionShares(k), restored = restoredOf(s, env), recorded = recordedOf(env);
    const marker = { at: c.day - 1 + c.hour / 24, text: `${fmtNum(c.after * 100, 1)}% od ${c.day} listopada, ${hourText(c.hour)}` };
    const onSaved = env.params.scale === 'zapisane';
    const spec = onSaved
      ? dailyScene({ axisMax: axisMaxFor(s.series.saved, SAVED_NOMINAL), axisTitle: 'zapisane przycięcia na dzień', saved: s.series.saved, names: { saved: 'zapisane w tabeli' }, marker, caption: 'Skala zapisanych: seria odtworzona i prawda leżą poza kadrem.' })
      : dailyScene({
        axisMax: axisMaxFor([...restored, ...s.series.truth], RESTORED_NOMINAL), axisTitle: 'przycięcia na dzień', saved: s.series.saved, restored, truth: s.series.truth, marker,
        names: { saved: 'zapisane w tabeli', restored: recorded ? 'odtworzone z wag' : 'odtworzone z dokumentacji', truth: `prawda: ${fmtInt(s.series.truth[0])}` },
        caption: recorded ? 'Waga każdego dnia pochodzi z szansy zapisanej przy rekordach.' : 'Waga dnia pochodzi z dokumentacji: dzień zmiany dostaje jedną wagę dla całej doby.',
      });
    const estOthers = Math.round(k.others * k.wOthers), estCrash = Math.round(k.crash * k.wCrash);
    spec.overlays = [{
      kind: 'table', id: 'sesje', placement: 'bottom', title: `sesje, decyzja ${s.decision === 'koniec' ? 'na końcu' : 'na początku'} śladu (prawda: ${pct(sh.truth)})`, columns: ['w tabeli', 'z wag'],
      rows: [
        { header: 'z awarią', cells: [{ text: fmtInt(k.crash) }, { text: fmtInt(estCrash) }] },
        { header: 'bez awarii', cells: [{ text: fmtInt(k.others) }, { text: fmtInt(estOthers) }] },
        { header: 'odsetek awarii', cells: [{ text: pct(sh.naive), tag: 'tabela' }, { text: pct(sh.weighted), tag: 'tabela', strong: true }] },
      ],
    }];
    return spec;
  },
  readouts: (s, env) => {
    const c = s.cfg, sh = sessionShares(s.kept), recorded = recordedOf(env), r = restoredOf(s, env);
    const before = daySpread(c, 1), after = daySpread(c, DAYS);
    const out: Readout[] = [
      { label: 'zapisane dziennie przed / po zmianie', text: pair(s.series.saved, c), tag: 'zapisane' },
      { label: recorded ? 'odtworzone dziennie przed / po zmianie' : 'odtworzone z dokumentacji dziennie przed / po zmianie', text: pair(r, c), tag: 'odtworzone', strong: true },
      { label: 'prawda dziennie przed / po zmianie', text: pair(s.series.truth, c) },
      { label: 'typowy rozrzut odtworzonego dnia przed / po zmianie', text: `${fmtInt(before.restored)} / ${fmtInt(after.restored)}` },
      before.restored > 0
        ? { label: 'rozrzut po zmianie względem rozrzutu przed zmianą', text: krotnie(after.restored / before.restored) }
        : { label: 'rozrzut po zmianie względem rozrzutu przed zmianą', text: 'brak: przed zmianą rozrzut wynosi zero' },
      { label: 'odsetek awarii bez wag', text: pct(sh.naive), value: sh.naive, tag: 'tabela' },
      { label: 'odsetek awarii z wagami', text: pct(sh.weighted), value: sh.weighted, tag: 'tabela', strong: true },
      { label: 'prawdziwy odsetek awarii', text: pct(sh.truth), value: sh.truth },
    ];
    return out;
  },
  intro: `Do sprawdzenia: ustaw „Prawdziwa zmiana przycięć od chwili zmiany” na ${signed(DEMO_SHIFT)}. Ruch spada wtedy z ${fmtInt(DAILY)} do ${fmtInt(DAILY * (1 + DEMO_SHIFT / 100))} dziennie, ale w zapisanych zmiana częstości i zmiana w Stacji się mieszają. Tylko seria z wag pokazuje ją wprost, i to z większym szumem po zmianie. Wyłącz „Szansa zapisana przy rekordzie”: dzień zmiany zrobi szpilkę. Zmień „Zachowane sesje bez awarii”: odsetek awarii bez wag skacze, a z wagami zostaje blisko prawdy.`,
};
