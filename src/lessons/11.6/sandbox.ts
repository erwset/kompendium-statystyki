import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import type { Demo, Env } from '../../engine/types';
import { BASE, type Config, type History, STREAM_HIST, STREAM_SIM, type Sim, type Unit, WORLDS, allDates, drawHistory, rateOf, simOne, testSplit } from './model';
import { clippedCount, pctOf, diffText, dotsPerDay, histActors, histMax, scene, topActors, unitName } from './scene';

export interface SandboxState { cfg: Config; unit: Unit; hist: History; sim: Sim; mode: 'wszystkie' | 'losowe' }

const cfgOf = (env: Env): Config => ({
  perDay: Number(env.params.perDay ?? BASE.perDay), daySd: Number(env.params.daySd ?? BASE.daySd), phi: Number(env.params.phi ?? BASE.phi),
  amp: Number(env.params.amp ?? BASE.amp), trend: Number(env.params.trend ?? BASE.trend), sessionSd: Number(env.params.sessionSd ?? BASE.sessionSd), days: Number(env.params.days ?? BASE.days),
});
export const midDate = (days: number): number => Math.floor(days / 2);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'perDay', label: 'Sesje na dzień', kind: 'slider', default: BASE.perDay, min: 5, max: 200, step: 5, format: (v) => fmtInt(v) },
    { id: 'daySd', label: 'Rozrzut szumu dnia', kind: 'slider', default: BASE.daySd, min: 0, max: 1, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'phi', label: 'Pamięć szumu dnia', kind: 'slider', default: BASE.phi, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'amp', label: 'Amplituda rytmu tygodniowego', kind: 'slider', default: BASE.amp, min: 0, max: 2, step: 0.5, format: (v) => fmtFixed(v, 1) },
    { id: 'trend', label: 'Trend', kind: 'slider', default: BASE.trend, min: -0.05, max: 0.05, step: 0.01, format: (v) => `${fmtFixed(v, 2)} ms/dzień` },
    { id: 'sessionSd', label: 'Rozrzut sesji', kind: 'slider', default: BASE.sessionSd, min: 1, max: 4, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'days', label: 'Długość historii', kind: 'slider', default: BASE.days, min: 28, max: 112, step: 7, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
    { id: 'unit', label: 'Jednostka testu', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'sesje' }, { value: 'dni', label: 'dni' }, { value: 'nw', label: 'dni, błędy Neweya–Westa' }] },
  ],
  init: (env) => {
    const cfg = cfgOf(env), hist = drawHistory(cfg, env.rng(STREAM_HIST));
    return { cfg, unit: String(env.params.unit ?? 'sesje') as Unit, hist, sim: allDates(hist, true), mode: 'wszystkie' };
  },
  view: (s) => {
    const shown = dotsPerDay(s.hist), clip = clippedCount(s.hist), ps = s.sim[s.unit];
    const dotsNote = shown < s.hist.perDay ? ` Rysujemy ${fmtInt(shown)} z ${fmtInt(s.hist.perDay)} sesji każdego dnia.` : '';
    const clipNote = clip > 0 ? ` ${fmtCount(clip, 'kropka spoza osi leży', 'kropki spoza osi leżą', 'kropek spoza osi leży')} na jej krawędzi.` : '';
    const what = s.mode === 'wszystkie' ? 'wszystkie fałszywe daty tej historii' : `${fmtInt(ps.length)} nowych światów, losowe daty`;
    return scene([
      ...topActors(s.hist, { date: midDate(s.cfg.days), dots: true }),
      ...histActors({ ps, unit: s.unit, yMax: histMax(ps), note: `${unitName(s.unit)}, ${what}` }),
    ], `Fałszywa data w połowie historii.${dotsNote}${clipNote}`);
  },
  readouts: (s) => {
    const sp = testSplit(s.hist, midDate(s.cfg.days), s.unit), r = rateOf(s.sim[s.unit]);
    return [
      { label: `różnica (data w dniu ${fmtInt(midDate(s.cfg.days))})`, text: diffText(sp), tag: 'roznica' },
      { label: `p (${unitName(s.unit)})`, text: fmtP(sp.p), value: sp.p },
      { label: s.mode === 'wszystkie' ? 'fałszywe alarmy: wszystkie daty tej historii' : `fałszywe alarmy: ${fmtInt(s.sim.dates.length)} światów`, text: pctOf(r), value: r, tag: 'alarmy', strong: true },
    ];
  },
  actions: [
    {
      id: 'swiaty', label: `${fmtInt(WORLDS)} fałszywych dat (nowe światy)`,
      *run(start, env) {
        const rng = env.rng(STREAM_SIM), sesje: number[] = [], dni: number[] = [], nw: number[] = [], dates: number[] = [];
        for (let i = 0; i < WORLDS; i++) {
          const r = simOne(start.cfg, rng.fork(), true);
          sesje.push(r.sesje); dni.push(r.dni); nw.push(r.nw); dates.push(r.date);
          if ((i + 1) % 100 === 0 && i + 1 < WORLDS) yield { ...start, mode: 'losowe', sim: { sesje: [...sesje], dni: [...dni], nw: [...nw], dates: [...dates] } };
        }
        return { ...start, mode: 'losowe', sim: { sesje, dni, nw, dates } };
      },
      progress: (s) => (s.mode === 'losowe' ? s.sim.dates.length / WORLDS : 0),
    },
    {
      id: 'wszystkie', label: 'Wszystkie daty tej historii',
      *run(start) { return { ...start, mode: 'wszystkie', sim: allDates(start.hist, true) }; },
    },
  ],
  intro: `Zmieniaj świat suwakami i patrz na odsetek fałszywych alarmów. Na start histogram zbiera wszystkie fałszywe daty tej jednej historii; przycisk „${fmtInt(WORLDS)} fałszywych dat” losuje nowe światy. Przy ustawieniach domyślnych liczby są te same co w krokach. „Dni, błędy Neweya–Westa” to test na średnich dziennych z błędem poprawionym na podobieństwo sąsiednich dni (opóźnienie 3) — tę metodę wprowadza lekcja 11.7. Spróbuj: ${fmtNum(200)} sesji na dzień przy teście na sesjach, potem pamięć ${fmtNum(0.9)} przy teście na dniach.`,
};
