/** Lekcja 13.3 — piaskownica: cztery wykresy z raportu i ich „wygląda na” kontra „naprawdę”. */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { pixelsPerUnit, SCENE_AREA } from '../../engine/pixels';
import type { ActorSpec, Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  DAY_16, DAY_TEST, DAYS, type Daily, GAMMA_SHAPE, N_GROUP, OVERLAP_EFFECT, RATE_BEFORE, RATE_HOLD, RATE_TEST, SD_HOLD, type Whisker,
  bandOf, barHeight, dailyCorrelation, drawDaily, levelMean, overlapOf, trueShrink, whiskerHalf,
} from './model';
import {
  CAM, LEFT, barsTop, type PanelRow, type Rect, WHISKER_NAME, barsChart, dailyChart, dualChart, fmtEff, fmtRate, fmtWhisker, panelActors, row, scene, whiskChart,
} from './scene';

export interface SandboxState { daily: Daily }
type Chart = 'slupki' | 'naklad' | 'okno' | 'osie';
const DUAL: Rect = { ...LEFT, x1: 0.6 };
export const PPU = pixelsPerUnit(CAM, SCENE_AREA.piaskownica);

const num = (env: Env, id: string, d: number): number => { const v = Number(env.params[id]); return Number.isFinite(v) ? v : d; };
const chartOf = (env: Env): Chart => (['naklad', 'okno', 'osie'].includes(String(env.params.chart)) ? env.params.chart as Chart : 'slupki');
const whiskerOf = (env: Env): Whisker => (env.params.whisker === 'sd' || env.params.whisker === 'se' ? env.params.whisker : 'ci');

/** Wysokość słupka na rysunku (jednostki sceny) — „wygląda na” liczone z geometrii wykresu. */
export function barSceneHeight(v: number, start: number, whisker: Whisker, n: number = N_GROUP): number {
  const top = barsTop(whisker, n);
  return (barHeight(v, start) / (top - start)) * (LEFT.y1 - LEFT.y0);
}

/** Jak wyglądają linie na podwójnej osi: krzyżują się, idą razem czy są rozjechane (z położenia na rysunku). */
export function dualLook(d: Daily, lo: number, hi: number): 'krzyżują się' | 'idą razem' | 'rozjechane' {
  const t = (v: number, a: number, b: number): number => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const gaps = d.hold.map((v, i) => t(v, lo, hi) - t(d.active[i], 800, 1400));
  if (gaps.some((g) => g > 0) && gaps.some((g) => g < 0)) return 'krzyżują się';
  return gaps.reduce((a, g) => a + Math.abs(g), 0) / gaps.length < 0.3 ? 'idą razem' : 'rozjechane';
}

function parts(s: SandboxState, env: Env): { actors: ActorSpec[]; rows: PanelRow[]; readouts: Readout[] } {
  const c = chartOf(env), n = num(env, 'n', N_GROUP), k = whiskerOf(env);
  if (c === 'slupki') {
    const st = num(env, 'axisStart', 0);
    const h16 = barSceneHeight(RATE_HOLD, st, k, n), h17 = barSceneHeight(RATE_TEST, st, k, n);
    const look = 1 - h17 / h16, tru = trueShrink(RATE_TEST, RATE_HOLD), differ = fmtPct(look, 1) !== fmtPct(tru, 1);
    const hw = whiskerHalf(k, RATE_HOLD / Math.sqrt(GAMMA_SHAPE), n);
    return {
      actors: barsChart(LEFT, { start: st, whisker: k, n }),
      rows: [row('wygląda na', 'label'), row(`build 1.7 krótszy o ${fmtPct(look, 1)}`, 'value', differ ? 'orange' : undefined, differ), row('naprawdę', 'label'), row(`mniej o ${fmtPct(tru, 1)}`, 'value', differ ? 'orange' : undefined, differ),
        row('wąsy grupy z buildem 1.6', 'label'), row(`${WHISKER_NAME[k]}: ±${fmtWhisker(k, hw)}`), row(`słupki: ${fmtInt(Math.round(h16 * PPU))} i ${fmtInt(Math.round(h17 * PPU))} px`)],
      readouts: [
        { label: 'wygląda na: build 1.7 krótszy o', text: fmtPct(look, 1), value: look, strong: true },
        { label: 'naprawdę: mniej o', text: fmtPct(tru, 1), value: tru },
        { label: 'wysokość nad osią: build 1.6 / build 1.7 [jednostki]', text: `${fmtRate(barHeight(RATE_HOLD, st))} / ${fmtRate(barHeight(RATE_TEST, st))}` },
        { label: 'wysokość na ekranie: build 1.6 / build 1.7 [px]', text: `${fmtInt(Math.round(h16 * PPU))} / ${fmtInt(Math.round(h17 * PPU))}` },
        { label: `wąs buildu 1.6 (${WHISKER_NAME[k]})`, text: `±${fmtWhisker(k, hw)}` },
      ],
    };
  }
  if (c === 'naklad') {
    const e = num(env, 'effect', OVERLAP_EFFECT), ov = overlapOf(e, n), boxed = ov.overlaps && ov.significant, band = bandOf(n);
    return {
      actors: whiskChart(LEFT, { effect: e, n, kind: k, names: ['build 1.6', 'ze zmianą'] }),
      rows: [row('wygląda na', 'label'), row(ov.overlaps ? 'przedziały zachodzą' : 'przedziały rozłączne', 'value', boxed ? 'orange' : undefined, boxed),
        row('naprawdę', 'label'), row(`${ov.significant ? 'istotna' : 'nie rozstrzyga'}, p ${fmtP(ov.p).startsWith('<') ? '' : '= '}${fmtP(ov.p)}`, 'value', boxed ? 'orange' : undefined, boxed),
        row(`przedział różnicy: ${fmtEff(ov.diffLo)} … ${fmtEff(ov.diffHi)}`), row(`pas sprzeczności: ${fmtFixed(band[0], 2)} … ${fmtFixed(band[1], 2)}`)],
      readouts: [
        { label: 'przedziały 95% grup', text: ov.overlaps ? 'zachodzą' : 'rozłączne', strong: true },
        { label: 'przedział różnicy', text: `${fmtEff(ov.diffLo)} … ${fmtEff(ov.diffHi)}` },
        { label: 'czy zawiera 0', text: ov.significant ? 'nie' : 'tak' },
        { label: 'wartość p', text: fmtP(ov.p), value: ov.p },
        { label: 'wąs grup', text: `±${fmtWhisker(k, whiskerHalf(k, SD_HOLD, n))} (${WHISKER_NAME[k]})` },
      ],
    };
  }
  if (c === 'okno') {
    const wk = num(env, 'week', -8), start = DAY_TEST + 7 * wk, has15 = start < DAY_16;
    const first = levelMean(s.daily.hold, start, start + 7);
    return {
      actors: dailyChart(LEFT, s.daily, start),
      rows: [row('wygląda na: pierwszy tydzień', 'label'), row(`${fmtRate(first)} na godzinę`, 'value', has15 ? undefined : 'orange', !has15),
        row('naprawdę: przed buildem 1.6', 'label'), row(`${fmtRate(RATE_BEFORE)} na godzinę`, 'value', has15 ? undefined : 'orange', !has15), row(has15 ? 'okno pokazuje build 1.5' : 'okno ukrywa build 1.5')],
      readouts: [
        { label: 'oś czasu od tygodnia', text: fmtSigned(wk), value: wk },
        { label: 'średnia z pierwszego tygodnia na wykresie (w tym losowaniu)', text: fmtRate(first), value: first },
        { label: 'poziom przed buildem 1.6', text: fmtRate(RATE_BEFORE), value: RATE_BEFORE, strong: true },
      ],
    };
  }
  const lo = num(env, 'rightLo', 0), hi = num(env, 'rightHi', 8), r = dailyCorrelation(s.daily), look = dualLook(s.daily, lo, hi);
  return {
    actors: dualChart(DUAL, s.daily, lo, hi),
    rows: [row('wygląda na', 'label'), row(`linie ${look}`, 'value', 'orange', true), row('naprawdę (z danych)', 'label'), row(`korelacja ${fmtFixed(r, 2)}`, 'value', 'orange', true), row('zakres osi nie zmienia danych')],
    readouts: [
      { label: 'wygląda na', text: `linie ${look}` },
      { label: 'korelacja dzienna (w tym losowaniu)', text: fmtFixed(r, 2), value: r, strong: true },
      { label: 'prawa oś', text: `od ${fmtNum(lo)} do ${fmtNum(hi)}` },
    ],
  };
}

const CAPTION: Record<Chart, string> = {
  slupki: 'Słupki średnich z wąsami grupy; szary zygzak oznacza uciętą część osi.',
  naklad: 'Dwie grupy z wąsami; pomarańczowy pas (przy wąsach „przedział 95%”): część wspólna przedziałów.',
  okno: `Dzienne przycięcia na godzinę (${fmtInt(DAYS)} dni); okno zaczyna się w wybranym tygodniu.`,
  osie: 'Szara linia: aktywni gracze (lewa oś); pomarańczowa: przycięcia na godzinę (prawa oś).',
};

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'chart', label: 'wykres', kind: 'choice', default: 'slupki', options: [{ value: 'slupki', label: 'słupki średnich' }, { value: 'naklad', label: 'nakładanie przedziałów' }, { value: 'okno', label: 'okno osi czasu' }, { value: 'osie', label: 'podwójna oś' }] },
    { id: 'axisStart', label: 'początek osi słupków', kind: 'slider', default: 0, min: 0, max: 5.5, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'whisker', label: 'co pokazują wąsy', kind: 'choice', default: 'ci', options: [{ value: 'sd', label: 'odchylenie standardowe' }, { value: 'se', label: 'błąd standardowy' }, { value: 'ci', label: 'przedział 95%' }] },
    { id: 'effect', label: 'prawdziwy efekt (nakładanie)', kind: 'slider', default: OVERLAP_EFFECT, min: -1.5, max: 0, step: 0.05, format: (v) => fmtSigned(v, 2) },
    { id: 'n', label: 'gracze w grupie', kind: 'slider', default: N_GROUP, min: 100, max: 2000, step: 100, format: (v) => fmtInt(v) },
    { id: 'week', label: 'oś czasu od tygodnia', help: 'Tydzień względem startu testu (0).', kind: 'slider', default: -8, min: -8, max: -1, step: 1, format: (v) => fmtSigned(v) },
    { id: 'rightLo', label: 'prawa oś: dół', kind: 'slider', default: 0, min: -12, max: 4, step: 1, format: (v) => fmtNum(v) },
    { id: 'rightHi', label: 'prawa oś: góra', kind: 'slider', default: 8, min: 5, max: 24, step: 1, format: (v) => fmtNum(v) },
  ],
  init: (env) => ({ daily: drawDaily(env) }),
  view: (s, env): SceneSpec => {
    const p = parts(s, env);
    return scene([...p.actors, ...panelActors(p.rows)], CAPTION[chartOf(env)]);
  },
  readouts: (s, env) => parts(s, env).readouts,
  intro: `Wybierz wykres w polu „wykres”. Słupki: przesuwaj początek osi i zmieniaj wąsy. Nakładanie: przy ${fmtInt(N_GROUP)} graczach ustaw efekt między ${fmtFixed(bandOf()[0], 2)} a ${fmtFixed(bandOf()[1], 2)} — przedziały grup zachodzą, a przedział różnicy nie obejmuje zera. Okno: zacznij oś czasu w różnych tygodniach. Podwójna oś: suwaki zakresu prawej osi przestawiają linie, a korelacja stoi w miejscu.`,
};
