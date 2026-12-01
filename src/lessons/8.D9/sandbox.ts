/**
 * Lekcja 8.D9 — piaskownica: liczba sesji, odsetki na czterech poziomach, punktacja (gotowe warianty albo własna);
 * odczyty trendu i chi-kwadrat na żywo, akcja „1 000 światów” (odsetek alarmów obu testów).
 * Domyślnie awarie liczone dokładnie (sesje × odsetek, zaokrąglone) — ustawienia domyślne dają liczby z kroków: 10 / 12 / 16 / 22.
 */
import { fmtInt, fmtFixed, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { CARD_CAMERA } from '../../engine/testCard';
import type { Demo, Env, LabelItem, ParamDef, Readout } from '../../engine/types';
import { EVENTS, LEVELS, SCORES, SCORE_VARIANTS, SESSIONS, STREAM_SANDBOX, STREAM_WORLDS, TRAP_WORLDS, alarms, drawCounts, trendOf, type Trend, type Worlds } from './model';
import { chartActors, chiText, pctNum, summaryText } from './scene';

export const N_VALUES = [20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000];
export const SANDBOX_RATES = [0.065, 0.08, 0.105, 0.145];
const CHUNK = 50;
const BAND = { x0: -10.6, x1: 10.6, y0: -3.4, y1: 7.6 };

/** Parametry punktacji wspólne z pułapką 2: wariant gotowy albo własna (cztery suwaki 0–10). */
export function scoreParams(): ParamDef[] {
  return [
    {
      id: 'punktacja',
      label: 'punktacja poziomów',
      kind: 'choice',
      default: SCORE_VARIANTS[0].id,
      options: [...SCORE_VARIANTS.map((v) => ({ value: v.id, label: `${v.scores.join(', ')} (${v.label})` })), { value: 'wlasna', label: 'własna (suwaki niżej)' }],
    },
    ...LEVELS.map((name, i): ParamDef => ({ id: `s${i}`, label: `własna punktacja: ${name}`, kind: 'slider', default: SCORES[i], min: 0, max: 10, step: 1, format: (v) => fmtInt(v) })),
  ];
}

export function scoresOf(env: Env): number[] {
  const v = SCORE_VARIANTS.find((x) => x.id === env.params.punktacja);
  return v ? [...v.scores] : LEVELS.map((_, i) => Number(env.params[`s${i}`]));
}

export const scoreLabel = (scores: readonly number[]): string => scores.map((s) => fmtNum(s)).join(', ');

interface SState {
  n: number;
  rates: number[];
  events: number[];
  totals: number[];
  scores: number[];
  random: boolean;
  tr: Trend;
  worlds: Worlds | null;
}

const isInt = (xs: readonly number[]): boolean => xs.every((e) => Math.abs(e - Math.round(e)) < 1e-6);

export const sandbox: Demo<SState> = {
  intro: `Odsetki z suwaków przeliczają się na awarie (sesji × odsetek, zaokrąglone), więc ustawienia domyślne dają liczby z kroków: ${EVENTS.join(' / ')}. Włącz „losuj awarie z tych odsetków”, by dane pochodziły z losowania; nowe losowanie to pole „Ziarno” pod sceną. Punktację wybierasz z gotowych wariantów albo ustawiasz czterema suwakami po wyborze „własna (suwaki niżej)”. Akcja „${fmtInt(TRAP_WORLDS)} światów” losuje nowe zestawy z prawdziwych odsetków i liczy, jak często alarmuje test trendu i chi-kwadrat.`,
  params: [
    { id: 'n', label: 'sesji na poziom', kind: 'slider', default: SESSIONS, values: N_VALUES, format: (v) => fmtInt(v) },
    ...LEVELS.map((name, i): ParamDef => ({ id: `r${i}`, label: `odsetek: ${name}`, kind: 'slider', default: SANDBOX_RATES[i], min: 0, max: 0.3, step: 0.005, format: (v) => pctNum(v) })),
    { id: 'losuj', label: 'losuj awarie z tych odsetków', kind: 'toggle', default: false },
    ...scoreParams(),
  ],
  init: (env) => {
    const n = Number(env.params.n);
    const rates = LEVELS.map((_, i) => Number(env.params[`r${i}`]));
    const random = env.params.losuj === true;
    const events = random ? drawCounts(env.rng(STREAM_SANDBOX), rates, n) : rates.map((r) => Math.round(n * r));
    const totals = rates.map(() => n);
    const scores = scoresOf(env);
    return { n, rates, events, totals, scores, random, tr: trendOf(events, totals, scores), worlds: null };
  },
  view: (s) => {
    const tr = s.tr;
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const w = s.worlds;
      labels.push({ key: 'w1', pos: [-10.6, -6.2, 0], text: `${fmtInt(w.done)} światów: test trendu alarmuje w ${fmtPct(w.trend / Math.max(1, w.done), 1)}`, style: 'value', color: 'accent', anchor: 'left' });
      labels.push({ key: 'w2', pos: [-10.6, -7.1, 0], text: `chi-kwadrat ${s.tr.k} × 2 alarmuje w ${fmtPct(w.chi / Math.max(1, w.done), 1)}`, style: 'value', color: 'neutral', anchor: 'left' });
    }
    return {
      camera: CARD_CAMERA,
      actors: [
        ...chartActors({
          band: BAND,
          events: s.events,
          totals: s.totals,
          scores: s.scores,
          arrows: { digits: isInt(tr.excess) ? 0 : 1 },
          trend: Number.isFinite(tr.slope) ? { slope: tr.slope, meanScore: tr.meanScore } : undefined,
          texts: { summary: summaryText(tr), chi: chiText(tr) },
        }),
        { kind: 'labels', id: 'pias-swiaty', items: labels },
      ],
      caption: s.random ? 'Awarie z losowania; strzałki to nadwyżki ponad wspólny odsetek.' : 'Awarie liczone dokładnie z odsetków; strzałki to nadwyżki ponad wspólny odsetek.',
    };
  },
  readouts: (s) => {
    const tr = s.tr;
    const out: Readout[] = [
      { label: 'awarie na poziomach', text: s.events.map((x) => fmtInt(x)).join(' / ') },
      { label: 'wspólny odsetek', text: pctNum(tr.pooled), value: tr.pooled, tag: 'wspolny' },
      { label: 'nadwyżki', text: tr.excess.map((e) => fmtSigned(e, 1)).join(' / '), tag: 'nadwyzka' },
      { label: 'T (suma ważonych nadwyżek)', text: fmtFixed(tr.T, 2), value: tr.T, tag: 'T' },
      { label: 'wariancja T', text: fmtFixed(tr.variance, 2), value: tr.variance },
      { label: 'z', text: fmtFixed(tr.z, 2), value: tr.z, strong: true },
      { label: 'wartość p testu trendu', text: fmtP(tr.p), value: tr.p, strong: true },
      { label: 'nachylenie (punkty procentowe na jednostkę punktacji)', text: fmtSigned(tr.slope * 100, 2), value: tr.slope * 100 },
      { label: `chi-kwadrat ${tr.k} × 2`, text: fmtFixed(tr.chi, 3), value: tr.chi },
      { label: 'wartość p chi-kwadrat', text: fmtP(tr.chiP), value: tr.chiP, strong: true },
      { label: 'chi-kwadrat = trend + reszta', text: `${fmtFixed(tr.trendChi, 3)} + ${fmtFixed(tr.rest, 3)}` },
    ];
    if (s.worlds) {
      out.push({ label: 'alarmy testu trendu w światach', text: fmtPct(s.worlds.trend / Math.max(1, s.worlds.done), 1), value: s.worlds.trend / Math.max(1, s.worlds.done), strong: true });
      out.push({ label: 'alarmy chi-kwadrat w światach', text: fmtPct(s.worlds.chi / Math.max(1, s.worlds.done), 1), value: s.worlds.chi / Math.max(1, s.worlds.done), strong: true });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(TRAP_WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        let w: Worlds = { done: 0, trend: 0, chi: 0 };
        for (let i = 0; i < TRAP_WORLDS; i++) {
          const a = alarms(drawCounts(rng, s.rates, s.n), s.totals, s.scores);
          w = { done: w.done + 1, trend: w.trend + (a.trend ? 1 : 0), chi: w.chi + (a.chi ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < TRAP_WORLDS) yield { ...s, worlds: w };
        }
        return { ...s, worlds: w };
      },
      progress: (s) => (s.worlds ? s.worlds.done / TRAP_WORLDS : 0),
    },
  ],
};
