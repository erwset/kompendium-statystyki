import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, OverlaySpec, Readout } from '../../engine/types';
import type { TransitionTable } from '../../stats/spatial';
import { DEFAULT_ZONE_CHAIN, ZONE_IDS, type ZoneId } from '../../world';
import {
  ARENA, ARENA_MEAN, ARENA_MIN, DEFAULT_WORLD, HOL, N_SESSIONS, SAMPLE_STEP_S, SESSION_MEDIAN_MIN, TUNNEL,
  drawWeek, dwellOf, exitsFrom, flowCount, flowTable, trueMedian, tunnelMemory, zoneTimes, type Dwell, type WorldOptions,
} from './model';
import { ciText, medianOverlay, panelScene, pct1, planScene, sek, transitionOverlay, zoneName } from './scene';

export type MedianKind = 'naiwna' | 'bez' | 'km';
export interface SandboxState {
  o: WorldOptions; zone: ZoneId; median: MedianKind; widok: string;
  d: Dwell; t: TransitionTable; times: number[]; mem: { hol: [number, number]; arena: [number, number] };
}

export const STEPS = [SAMPLE_STEP_S, 4, 8], LONG_MIN = 30, SHORT_MIN = 2;
export const KEEP_VALUES = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95];
export const keepText = (v: number): string => (v <= 0.5 ? 'brak pamięci' : fmtNum(v, 2));
export const KEEP_HELP = `Szansa, że gracz idzie dalej w tę samą stronę. „${keepText(KEEP_VALUES[0])}”: następna strefa nie zależy od tego, skąd gracz przyszedł (wiersz Tunelu jak w łańcuchu Markowa z lekcji 2.16).`;
export const zoneTruth = (z: ZoneId, arenaMean: number): number => (z === ARENA ? trueMedian(ARENA_MIN, arenaMean) : trueMedian(DEFAULT_ZONE_CHAIN.dwell[z].min, DEFAULT_ZONE_CHAIN.dwell[z].mean));
const share = (a: number, b: number): string => (a + b > 0 ? pct1(a / (a + b)) : '—');

/** Tabela pierwszego rzędu z dwoma wierszami drugiego rzędu (Tunel według poprzedniej strefy). */
export function tableWithMemory(t: TransitionTable, mem: SandboxState['mem']): OverlaySpec {
  const base = transitionOverlay(t, 'tabela', 'full') as Extract<OverlaySpec, { kind: 'table' }>;
  const row = (header: string, [h, a]: [number, number]) => ({ header, cells: [...ZONE_IDS.map((z) => ({ text: z === HOL ? share(h, a) : z === ARENA ? share(a, h) : '—', ...(z === (header.startsWith('Hol') ? ARENA : HOL) ? { tag: 'dalej', strong: true } : {}) })), { text: '—' }] });
  return { ...base, title: 'Tabela przejść; dwa ostatnie wiersze to drugi rząd: skąd gracz przyszedł do Tunelu', rows: [...base.rows, row('Hol → Tunel', mem.hol), row('Arena → Tunel', mem.arena)] };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_SESSIONS, min: 50, max: 2000, step: 1, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'med', label: 'Mediana długości sesji', kind: 'slider', default: SESSION_MEDIAN_MIN, min: SHORT_MIN, max: LONG_MIN, step: 1, format: (v) => `${fmtInt(v)} min` },
    { id: 'arena', label: 'Średni czas wizyty w Arenie', kind: 'slider', default: ARENA_MEAN, min: 20, max: 200, step: 5, format: (v) => `${fmtInt(v)} s` },
    { id: 'keep', label: 'Pamięć w Tunelu', help: KEEP_HELP, kind: 'slider', default: 0.5, values: KEEP_VALUES, format: keepText },
    { id: 'krok', label: 'Krok zapisu', kind: 'choice', default: String(SAMPLE_STEP_S), options: STEPS.map((v) => ({ value: String(v), label: `${fmtInt(v)} s` })) },
    { id: 'strefa', label: 'Strefa', kind: 'choice', default: ARENA, options: ZONE_IDS.map((z) => ({ value: z, label: zoneName(z) })) },
    { id: 'mediana', label: 'Mediana', kind: 'choice', default: 'km', options: [{ value: 'naiwna', label: 'urwane jak zakończone' }, { value: 'bez', label: 'urwane wyrzucone' }, { value: 'km', label: 'Kaplan–Meier' }] },
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'luki', options: [{ value: 'luki', label: 'łuki' }, { value: 'tabela', label: 'tabela' }, { value: 'linie', label: 'linie wizyt' }] },
  ],
  init: (env: Env) => {
    const p = env.params;
    const o: WorldOptions = { ...DEFAULT_WORLD, sessions: Math.round(Number(p.n)), medianMin: Number(p.med), arenaMean: Number(p.arena), keep: Number(p.keep), step: Number(p.krok) };
    const v = drawWeek(env, o).visits, zone = String(p.strefa) as ZoneId;
    return { o, zone, median: String(p.mediana) as MedianKind, widok: String(p.widok), d: dwellOf(v, zone), t: flowTable(v), times: zoneTimes(v), mem: tunnelMemory(v) };
  },
  view: (s) => {
    const truth = zoneTruth(s.zone, s.o.arenaMean), where = `w strefie ${zoneName(s.zone)}`;
    if (s.widok === 'tabela') return planScene({ overlays: [tableWithMemory(s.t, s.mem)], caption: 'Sześć wierszy pierwszego rzędu i dwa wiersze drugiego: wyjścia z Tunelu według tego, skąd gracz przyszedł.' });
    if (s.widok === 'linie') {
      if (s.d.n === 0) return planScene({ caption: `W tym ustawieniu nie ma ani jednej wizyty ${where} — przy dłuższym kroku zapisu krótkie wizyty znikają.` });
      return panelScene(s.d, { phase: 'koniec', title: `Wizyty ${where}: ${fmtInt(s.d.n)}`, truth, overlays: [medianOverlay(s.d, true, 'corner', where, truth)], caption: 'Szara schodkowa: urwane liczone jak wyjścia. Niebieska: Kaplan–Meier.' });
    }
    return planScene({ table: s.t, times: s.times, caption: 'Łuki: liczba przejść (grot przy końcu). Słupki: łączny czas w strefie.' });
  },
  readouts: (s) => {
    const d = s.d, truth = zoneTruth(s.zone, s.o.arenaMean), th = flowCount(s.t, TUNNEL, HOL), ta = flowCount(s.t, TUNNEL, ARENA);
    const r: Readout[] = [
      { label: `wizyt w strefie ${zoneName(s.zone)}`, text: fmtInt(d.n), value: d.n },
      { label: 'urwanych', text: d.n ? `${fmtInt(d.censored)} (${pct1(d.censored / d.n)})` : '—', value: d.censored, tag: 'urwana' },
      { label: 'mediana: urwane jak zakończone', text: sek(d.naive), value: d.naive, tag: 'naiwna', strong: s.median === 'naiwna' },
      { label: 'mediana: urwane wyrzucone', text: sek(d.dropped), value: d.dropped, tag: 'bez', strong: s.median === 'bez' },
      { label: 'mediana Kaplana–Meiera', text: `${sek(d.km)}, ${ciText(d)}`, value: d.km, tag: 'km', strong: s.median === 'km' },
      { label: 'prawda modelu', text: sek(truth), value: truth, tag: 'prawda' },
      { label: 'z Tunelu do Areny (pierwszy rząd)', text: share(ta, th) },
      { label: 'Hol → Tunel → Arena', text: share(s.mem.hol[1], s.mem.hol[0]), tag: 'dalej' },
      { label: 'Arena → Tunel → Hol', text: share(s.mem.arena[0], s.mem.arena[1]), tag: 'dalej' },
      { label: 'wyjść z Areny', text: fmtInt(exitsFrom(s.t, ARENA)) },
    ];
    return r;
  },
  intro: `Zmieniaj suwaki i ziarno (pole „Ziarno” pod sceną). Ustaw medianę długości sesji na ${fmtInt(LONG_MIN)} min: urwanych w Arenie jest mało i trzy mediany prawie się schodzą. Przy ${fmtInt(SHORT_MIN)} min rozjeżdżają się mocno, a Kaplan–Meier zostaje blisko prawdy (z szerszym przedziałem). Krok zapisu ${fmtInt(STEPS[2])} s gubi część krótkich wizyt w Tunelu: wybierz strefę Tunel i porównaj liczbę wizyt przy kroku ${fmtInt(STEPS[0])} s i ${fmtInt(STEPS[2])} s. Przy ${fmtInt(STEPS[2])} s znikają też krótkie przejścia Arena → Tunel → Arena, więc dwie wizyty w Arenie sklejają się w jedną dłuższą: wizyt w Arenie jest mniej, a mediana Areny może przez to wzrosnąć (przy domyślnym ziarnie widać to wyraźnie).`,
};
