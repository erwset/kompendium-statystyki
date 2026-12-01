/**
 * Piaskownica 14.19: cała populacja Stacji (mieszanka sprzętu, nowi gracze ×1,5), efekt = trwały + nowość × 0,5^(dzień / półokres)
 * z suwaków. Liczby różnią się od kroków, które pokazują tylko segment bazowy (średni sprzęt, stali gracze).
 */
import { fmtCount, fmtFixed, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { type Analysis, type Fit, type Settings, HOLD_FROM, HOLD_TO, LIFT, NEW_MULTIPLIER, NEW_TENURE_DAYS, PROBE_DAY, SEGMENT, WEEK1, WEEK4, analyze, fitCurve, shown, weekStat } from './model';
import { BIG, type Chart, L_CAL, L_EXPO, L_FIT, L_TRUTH, XT, type LegendEntry, daysOf, intervalText, m2, plotScene, rangeText } from './scene';

export interface SandboxState { s: Settings; a: Analysis; fit: Fit }

export function settingsOf(env: Env): Settings {
  const p = env.params;
  return { kind: 'populacja', lift: Boolean(p.lift), sustained: Number(p.sustained), novelty: Number(p.novelty), half: Number(p.half), length: Number(p.length),
    newShare: Number(p.newShare) / 100, holdShare: Number(p.holdShare) / 100 };
}
const chartOf = (length: number): Chart => ({ ...BIG, xMax: Math.max(14, length), xStep: 7, yMin: -4, yMax: 12, yStep: 2 });

function view(d: SandboxState, env: Env): SceneSpec {
  const cal = Boolean(env.params.kalendarz), len = d.s.length, legend: LegendEntry[] = [];
  if (cal) legend.push(L_CAL); else { legend.push(L_EXPO); if (env.params.fit) legend.push(L_FIT); if (env.params.truth) legend.push(L_TRUTH); }
  return plotScene({
    chart: chartOf(len), xTitle: cal ? 'dzień kalendarza testu' : XT, analysis: d.a, legend,
    expo: cal ? undefined : { to: len - 1 }, cal: cal ? { to: len - 1, whiskers: true } : null,
    fit: !cal && env.params.fit ? d.fit : null, truth: !cal && Boolean(env.params.truth),
    caption: cal ? 'Szare kropki: dzień kalendarza testu. Krzywa i prawda opisują dni ekspozycji, więc tu ich nie rysujemy.' : 'Niebieskie kropki: efekt w dniu ekspozycji. Pomarańczowa krzywa jest dopasowana do wszystkich dni testu.',
  });
}

function readouts(d: SandboxState): Readout[] {
  const w1 = weekStat(d.a.exposure, WEEK1), w4 = weekStat(d.a.exposure, WEEK4), h = d.a.hold, f = d.fit;
  const out: Readout[] = [
    { label: `efekt tygodnia 1 (dni ${rangeText(WEEK1)})`, text: `${m2(w1.mean)} min`, value: shown(w1.mean), tag: 'tydzien1' },
    { label: `efekt tygodnia 4 (dni ${rangeText(WEEK4)})`, tag: 'tydzien4', ...(d.s.length > WEEK4[1] && w4.values.length > 0
      ? { text: `${m2(w4.mean)} min${w4.values.length < 7 ? ` (z ${fmtCount(w4.values.length, 'dnia', 'dni', 'dni')} z wynikiem)` : ''}`, value: shown(w4.mean) } : { text: `brak: test trwa krócej niż ${fmtCount(WEEK4[1] + 1, 'dzień', 'dni', 'dni')}` }) },
    { label: 'dopasowany efekt trwały', text: `${m2(f.longRun)} min (${intervalText(f.lower, f.upper)})`, tag: 'trwaly', strong: true },
    { label: 'prawdziwy efekt trwały w tej populacji', text: `${m2(d.a.truthLongRun)} min`, value: shown(d.a.truthLongRun) },
    { label: 'półokres nowości', text: Math.abs(d.s.novelty) < 0.25 ? 'brak nowości: półokres jest nieokreślony' : `${daysOf(f.halfLife)} (nowość ${m2(f.novelty)} min)`, tag: 'krzywa' },
    { label: `efekt z grupy wstrzymanej (dni ${HOLD_FROM}–${HOLD_TO})`, tag: 'wstrzymana', text: Number.isFinite(h.effect) ? `${m2(h.effect)} min (${intervalText(h.lower, h.upper)}), ${fmtCount(h.players, 'gracz', 'gracze', 'graczy')} w grupie` : 'za mało graczy w grupie wstrzymanej' },
  ];
  if (d.s.lift) out.push({ label: 'uwaga', text: `wariant B ma też o ${fmtPct(LIFT)} częściej aktywnych graczy, więc porównanie samych aktywnych jest lekko obciążone` });
  if (d.s.length < 14) out.push({ label: 'uwaga', text: 'z tak krótkiego testu przedział efektu trwałego jest bardzo szeroki' });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sustained', label: 'Efekt trwały', help: 'Ile minut dziennie zostaje, gdy nowość minie (w segmencie bazowym).', kind: 'slider', default: SEGMENT.sustained, min: -2, max: 4, step: 0.1, format: (v) => `${fmtFixed(v, 1)} min` },
    { id: 'novelty', label: 'Dodatek nowości', help: 'Dodatek w dniu pierwszego kontaktu. Ujemny = efekt oswajania się: zmiana na początku przeszkadza.', kind: 'slider', default: SEGMENT.novelty, min: -4, max: 8, step: 0.5, format: (v) => `${fmtFixed(v, 1)} min` },
    { id: 'half', label: 'Półokres nowości', help: 'Po ilu dniach dodatek nowości spada o połowę.', kind: 'slider', default: SEGMENT.half, min: 1, max: 14, step: 0.5, format: (v) => daysOf(v) },
    { id: 'length', label: 'Długość testu', help: 'Ile dni kalendarza trwa test.', kind: 'slider', default: PROBE_DAY, min: 7, max: 60, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
    { id: 'newShare', label: 'Udział nowych graczy', help: `Nowi gracze (staż poniżej ${fmtCount(NEW_TENURE_DAYS, 'dnia', 'dni', 'dni')}) reagują ${krotnie(NEW_MULTIPLIER)} mocniej.`, kind: 'slider', default: 10, min: 0, max: 60, step: 5, format: (v) => fmtPct(v / 100) },
    { id: 'holdShare', label: 'Wielkość grupy wstrzymanej', help: `Jaki odsetek graczy zostaje bez zmiany do dnia ${HOLD_TO}.`, kind: 'slider', default: 5, min: 1, max: 20, step: 1, format: (v) => fmtPct(v / 100) },
    { id: 'kalendarz', label: 'Oś kalendarza', help: 'Te same dane po dniu kalendarza testu zamiast po dniu ekspozycji.', kind: 'toggle', default: false },
    { id: 'fit', label: 'Krzywa dopasowana', kind: 'toggle', default: true },
    { id: 'truth', label: 'Prawda', help: 'Pokaż prawdziwy średni efekt wariantu B w każdym dniu ekspozycji.', kind: 'toggle', default: false },
    { id: 'lift', label: 'Wzrost aktywności w B', help: `Wariant B ma o ${fmtPct(LIFT)} częściej aktywnych graczy. Uwaga: porównanie samych aktywnych staje się lekko obciążone.`, kind: 'toggle', default: false },
  ],
  init: (env) => {
    const s = settingsOf(env), a = analyze(env, s);
    return { s, a, fit: fitCurve(env, s, a, s.length) };
  },
  view, readouts,
  intro: 'Ta piaskownica losuje całą populację Stacji (mieszankę sprzętu i nowych graczy), więc liczby różnią się od kroków. Ustaw „Dodatek nowości” na 0: krzywa się spłaszcza i efekt tygodnia 1 zbliża się do efektu trwałego (z dokładnością do szumu). Skróć test do tygodnia: przedział efektu trwałego bardzo się poszerza. Włącz „Oś kalendarza” i porównaj tydzień 4 z osią ekspozycji. Przy ujemnym dodatku nowości efekt rośnie do poziomu trwałego i staje. Pole „Ziarno” pod sceną losuje nowych graczy.',
};
