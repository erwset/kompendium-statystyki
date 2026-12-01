/** Lekcja 13.S2 — piaskownica: cały projekt samplera na suwakach, tablica wymagań i kontrola na żywo. */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  ALPHA, BROKEN_LOSS, ICC, STEP_WEEKS, STREAM_ACTION, TUNNEL_N, WEEK_N, compositionCheck, countCheck, drawWeek, drawWeeks, rowOf, weekSample,
  type Design, type Week,
} from './model';
import { mainScene, pEq, shareText } from './scene';

export const ACTION_WEEKS = 52;
interface Run { done: number; alarmsCount: number; alarmsComp: number; firstCount: number; firstComp: number }
export interface SandboxState { design: Design; weighted: boolean; loss: number; weeks: Week[]; run: Run | null }

const designOf = (env: Env): Design => {
  const p = env.params;
  return {
    rate: Number(p.czestosc) / 100, players: p.poziom === 'gracz', icc: Number(p.korelacja), light: p.lekkie === true, tunnel100: p.tunel === true,
    req: { tydz: Number(p['wym-tydz']), dzien: Number(p['wym-dzien']), p99: Number(p['wym-p99']), tunel: Number(p['wym-tunel']) },
  };
};
/** Koszt: sesje pełnej telemetrii tygodniowo (próba plus sesje Tunelu spoza próby). */
export const fullCost = (d: Design): number => d.rate * WEEK_N + (d.tunnel100 ? TUNNEL_N * (1 - d.rate) : 0);

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'czestosc', label: 'Częstość próbkowania', kind: 'slider', default: 5, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'poziom', label: 'Poziom losowania', kind: 'choice', default: 'gracz', options: [{ value: 'sesja', label: 'sesja' }, { value: 'gracz', label: 'gracz' }] },
    { id: 'korelacja', label: 'Korelacja awarii wewnątrz gracza', kind: 'slider', default: ICC, min: 0, max: 0.5, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'wym-tydz', label: 'Wymóg: odsetek tygodniowo [pkt proc.]', kind: 'slider', default: rowOf('tydz').req, min: 0.5, max: 3, step: 0.1, format: (v) => `±${fmtFixed(v, 1)}` },
    { id: 'wym-dzien', label: 'Wymóg: odsetek dziennie [pkt proc.]', kind: 'slider', default: rowOf('dzien').req, min: 0.5, max: 3, step: 0.1, format: (v) => `±${fmtFixed(v, 1)}` },
    { id: 'wym-p99', label: 'Wymóg: p99 ładowania [s]', kind: 'slider', default: rowOf('p99').req, min: 0.1, max: 2, step: 0.1, format: (v) => `±${fmtFixed(v, 1)} s` },
    { id: 'wym-tunel', label: 'Wymóg: awarie w Tunelu [%]', kind: 'slider', default: rowOf('tunel').req, min: 5, max: 50, step: 5, format: (v) => `±${fmtInt(v)}%` },
    { id: 'lekkie', label: 'Liczniki lekkie 100%', kind: 'toggle', default: true },
    { id: 'tunel', label: 'Nadpróbkowanie Tunelu', kind: 'toggle', default: true },
    { id: 'wagi', label: 'Wagi w analizie', kind: 'toggle', default: true },
    { id: 'usterka', label: 'Usterka: utrata nowych graczy', kind: 'slider', default: 0, min: 0, max: 60, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'tygodnie', label: 'Tygodnie kontroli', kind: 'slider', default: STEP_WEEKS, min: 1, max: 8, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const design = designOf(env), loss = Number(env.params.usterka) / 100;
    return { design, weighted: env.params.wagi === true, loss, weeks: drawWeeks(env, Number(env.params.tygodnie), design.rate, loss), run: null };
  },
  view: (s) => mainScene({
    stage: -1, design: s.design, rows: 1, bars: 1, needs: true, streams: [s.design.light ? 1 : 0, 1, s.design.tunnel100 ? 1 : 0],
    grow: 1, weighted: s.weighted, chart: 1, weeks: s.weeks, loss: s.loss,
  }, 'Tablica i schemat liczone ze wzorów; wykres kontroli losowany (pole „Ziarno” pod sceną).'),
  readouts: (s) => {
    const cost = fullCost(s.design), cc = countCheck(s.weeks, s.design.rate), sc = compositionCheck(s.weeks), ws = weekSample(s.design.rate, s.design.tunnel100);
    const span = fmtCount(s.weeks.length, 'tydzień', 'tygodnie', 'tygodni');
    const out: Readout[] = [
      { label: 'pełna telemetria [sesji na tydzień]', text: fmtInt(Math.round(cost)), value: Math.round(cost), strong: true },
      { label: 'udział Tunelu w próbie', text: s.weighted ? `${shareText(ws.weighted)} (z wagami)` : `${shareText(ws.raw)} (bez wag)` },
      { label: `liczebność, ${span}`, text: pEq(cc.p), tag: cc.alarm ? 'odchylenie' : 'zgodne' },
      { label: `skład, ${span}`, text: pEq(sc.p), tag: sc.alarm ? 'odchylenie' : 'zgodne' },
    ];
    if (s.run) {
      const first = (w: number): string => (w > 0 ? `tydzień ${fmtInt(w)}` : 'brak');
      out.push(
        { label: `alarmy w ${fmtInt(s.run.done)} tygodniach (liczebność / skład)`, text: `${fmtInt(s.run.alarmsCount)} / ${fmtInt(s.run.alarmsComp)}` },
        { label: 'pierwszy alarm (liczebność / skład)', text: `${first(s.run.firstCount)} / ${first(s.run.firstComp)}` },
      );
    }
    return out;
  },
  actions: [{
    id: 'rok', label: `${fmtCount(ACTION_WEEKS, "tydzień", "tygodnie", "tygodni")} kontroli`,
    *run(s, env) {
      const r = env.rng(STREAM_ACTION), run: Run = { done: 0, alarmsCount: 0, alarmsComp: 0, firstCount: 0, firstComp: 0 };
      let st: SandboxState = { ...s, run: { ...run } };
      for (let w = 1; w <= ACTION_WEEKS; w++) {
        const wk = [drawWeek(r, s.design.rate, s.loss)];
        if (countCheck(wk, s.design.rate).alarm) { run.alarmsCount++; if (!run.firstCount) run.firstCount = w; }
        if (compositionCheck(wk).alarm) { run.alarmsComp++; if (!run.firstComp) run.firstComp = w; }
        run.done = w;
        st = { ...s, run: { ...run } };
        if (w % 4 === 0 && w < ACTION_WEEKS) yield st;
      }
      return st;
    },
    progress: (s) => (s.run ? s.run.done / ACTION_WEEKS : 0),
  }],
  intro: `Każdy suwak zmienia jeden element projektu. Tablica wymagań liczy się ze wzorów, wykres kontroli losuje tygodnie. Akcja „${fmtCount(ACTION_WEEKS, "tydzień", "tygodnie", "tygodni")} kontroli” sprawdza tydzień po tygodniu z progiem ${fmtNum(ALPHA, 2)}: przy usterce 0 liczy fałszywe alarmy (oczekiwane ok. ${fmtNum(ACTION_WEEKS * ALPHA, 1)} na sprawdzian w ${fmtInt(ACTION_WEEKS)} tygodniach), przy usterce ${fmtPct(BROKEN_LOSS)} pokazuje tydzień pierwszego alarmu.`,
};
