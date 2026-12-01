// Lekcja 10.8 — piaskownica: wszystkie błędy okien porównania naraz, z rozbiciem przesunięcia na składniki.
import { fmtFixed, fmtInt, fmtList, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { weekdayCounts } from '../../stats/timeseries';
import {
  BUILD_NAME, CH_REPORT, SB_D0, SB_PARTS, SB_SHOW, WD, arrival, sandboxDecomposition, sandboxReport, sandboxWorld, wdOf,
  type SandboxCfg, type SandboxReport, type SandboxWorld, type WindowRule,
} from './model';
import { calendarScene, fmtCh, fmtS, type DayBar } from './scene';

interface D { cfg: SandboxCfg; world: SandboxWorld; truth: SandboxReport; data: SandboxReport; q: number[]; factors: number[] }

const RULES: Array<{ value: WindowRule; label: string }> = [
  { value: 'wszystko', label: 'wszystko przed i po' }, { value: 'pelne', label: 'bez niepełnych dni' },
  { value: 'te-same', label: 'te same dni tygodnia' }, { value: 'tygodnie', label: 'pełne tygodnie' },
];
const PART_LABEL: Record<(typeof SB_PARTS)[number], string> = { strefa: 'strefa (doba UTC)', swieto: 'święto', spoznione: 'spóźnione dane', niepelny: 'niepełny dzień', sklad: 'skład dni' };

function cfgOf(env: Env): SandboxCfg {
  const p = env.params, hol = String(p.swieto ?? 'brak');
  return {
    wd: Number(p.wd ?? 4), reading: Number(p.odczyt ?? 82), length: Number(p.dlugosc ?? 4), rule: String(p.okna ?? 'wszystko') as WindowRule,
    imm: Number(p.od_razu ?? 85) / 100, delay: Number(p.opoznienie ?? 24), correct: p.przelicz === true,
    zone: Number(p.strefa ?? -5), utc: p.doba === 'utc', holiday: hol === 'brak' ? -1 : Number(hol), factor: Number(p.mnoznik ?? 1.5), effect: Number(p.efekt ?? 0) / 100,
  };
}

function bars(d: D): DayBar[] {
  const R = SB_D0 * 24 + d.cfg.reading, first = SB_D0 - 7;
  return Array.from({ length: SB_SHOW }, (_, i) => {
    let happened = 0, inBase = 0;
    for (let h = 0; h < 24; h++) {
      const t = (first + i) * 24 + h;
      if (R < t + 1) continue;
      happened += d.world.count[t];
      inBase += d.world.count[t] * (d.cfg.correct ? 1 : arrival(R - t - 0.5, d.cfg.imm, d.cfg.delay));
    }
    return { happened, inBase };
  });
}
const len = (r: readonly [number, number]): number => r[1] - r[0];
/** Reguła „pełne tygodnie” przy oknach krótszych niż tydzień nie ma żadnego dnia — mówimy to wprost. */
const LENGTH_MAX = 28;
const FULL_WEEK_LENGTHS = Array.from({ length: Math.floor(LENGTH_MAX / 7) }, (_, i) => 7 * (i + 1));
const tooShort = (cfg: SandboxCfg): boolean => cfg.rule === 'tygodnie' && cfg.length < 7;
const daysText = (r: readonly [number, number], wd: number): string => {
  if (len(r) <= 0) return 'brak dni';
  const c = weekdayCounts(r[0] + wd, r[1] + wd);
  return WD.map((n, i) => (c[i] ? `${n} ${fmtInt(c[i])}` : '')).filter(Boolean).join(', ');
};

export const sandbox: Demo<D> = {
  params: [
    { id: 'wd', label: 'Dzień tygodnia wdrożenia', kind: 'choice', default: '4', options: WD.map((n, i) => ({ value: String(i), label: n })) },
    { id: 'odczyt', label: 'Chwila odczytu (h po wdrożeniu)', kind: 'slider', default: 82, min: 0, max: 168, step: 1, format: (v) => `${fmtInt(v)} h` },
    { id: 'dlugosc', label: 'Długość okien porównania (dni)', kind: 'slider', default: 4, min: 1, max: LENGTH_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'okna', label: 'Okna porównania', kind: 'choice', default: 'wszystko', options: RULES },
    { id: 'od_razu', label: 'Odsetek sesji od razu w bazie', kind: 'slider', default: 85, min: 50, max: 100, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'opoznienie', label: 'Średnie opóźnienie reszty (h)', kind: 'slider', default: 24, min: 1, max: 72, step: 1, format: (v) => `${fmtInt(v)} h` },
    { id: 'przelicz', label: 'Przeliczaj przez kompletność', kind: 'toggle', default: false },
    { id: 'strefa', label: 'Strefa czasowa graczy (UTC±)', kind: 'slider', default: -5, min: -8, max: 9, step: 1, format: (v) => `UTC${fmtSigned(v)}` },
    { id: 'doba', label: 'Jak baza liczy dobę', kind: 'choice', default: 'lokalna', options: [{ value: 'lokalna', label: 'doba lokalna graczy' }, { value: 'utc', label: 'doba UTC' }] },
    { id: 'swieto', label: 'Dzień wolny', kind: 'choice', default: 'brak', options: [{ value: 'brak', label: 'brak' }, ...Array.from({ length: 7 }, (_, i) => ({ value: String(i), label: `${fmtInt(i + 1)}. dzień po wdrożeniu` }))] },
    { id: 'mnoznik', label: 'Mnożnik ruchu w dzień wolny', kind: 'slider', default: 1.5, min: 0.5, max: 2, step: 0.1, format: (v) => `× ${fmtFixed(v, 1)}` },
    { id: 'efekt', label: 'Prawdziwy efekt buildu', kind: 'slider', default: 0, min: -20, max: 20, step: 1, format: (v) => `${fmtSigned(v)}%` },
  ],
  init: (env) => {
    const cfg = cfgOf(env), world = sandboxWorld(cfg, env), { q, factors } = sandboxDecomposition(cfg, env);
    return { cfg, world, truth: sandboxReport(world.rate, cfg), data: sandboxReport(world.count, cfg), q, factors };
  },
  view: (d) => {
    const t = d.truth, wd = d.cfg.wd, first = SB_D0 - 7;
    const lab = (name: string, r: readonly [number, number], m: number): string => `${name} (${fmtInt(len(r))} d.): ${fmtS(m)}`;
    return calendarScene({
      bars: bars(d), first, startWd: wdOf(-SB_D0, wd), buildDay: SB_D0, buildLabel: `build ${BUILD_NAME}`, now: SB_D0 * 24 + d.cfg.reading,
      before: len(t.before) > 0 ? { range: t.before, label: lab('przed', t.before, t.mBefore) } : null,
      after: len(t.after) > 0 ? { range: t.after, label: lab('po', t.after, t.mAfter) } : null,
      result: Number.isFinite(t.q) ? `zmiana = ${fmtCh(t.q)}` : tooShort(d.cfg) ? 'okna krótsze niż tydzień: brak pełnych tygodni' : 'okno „po” jest puste: za wcześnie na tę regułę',
      flat: false, yMax: 8000,
      caption: 'Słupki: jedno losowanie. Liczby w oknach porównania i odczyty: wartości oczekiwane (bez losowania).',
    });
  },
  readouts: (d) => {
    const t = d.truth, out: Readout[] = [];
    if (tooShort(d.cfg)) out.push({ label: 'uwaga', text: `Pełne tygodnie wymagają okien porównania o długości ${fmtList(FULL_WEEK_LENGTHS.map((n) => fmtInt(n)), 'albo')} dni — przesuń suwak „Długość okien porównania”.`, strong: true });
    const pct = (label: string, q: number, strong = false): Readout => (Number.isFinite(q) ? { label, text: fmtCh(q), value: q, tag: 'wynik', strong } : { label, text: '—' });
    out.push({ label: 'dni w oknie przed', text: daysText(t.before, d.cfg.wd) }, { label: 'dni w oknie po', text: daysText(t.after, d.cfg.wd) });
    if (Number.isFinite(t.q)) out.push({ label: 'średnia przed', text: fmtS(t.mBefore), value: t.mBefore, tag: 'przed' }, { label: 'średnia po', text: fmtS(t.mAfter), value: t.mAfter, tag: 'po' });
    out.push(pct('wynik raportu', t.q, true), pct('wynik w tym losowaniu', d.data.q));
    SB_PARTS.forEach((p, i) => {
      const f = d.factors[i];
      out.push(Number.isFinite(f) ? { label: `czynnik: ${PART_LABEL[p]}`, text: fmtFixed(f, 3), value: f } : { label: `czynnik: ${PART_LABEL[p]}`, text: '—' });
    });
    out.push(pct('zostaje (prawdziwy efekt)', d.q[d.q.length - 1]));
    return out;
  },
  intro: `Ustawienia domyślne to raport z kroków: wdrożenie w piątek, odczyt 82 h później (pn 10:00), okna po 4 dni, „wszystko przed i po”. Piaskownica liczy kompletność także dla dni „przed”, więc wychodzi odrobinę inaczej niż ${fmtCh(CH_REPORT)} z kroków. Czynniki mnożą się do (1 + wynik raportu) / (1 + prawdziwy efekt); czynnik ${fmtFixed(1, 3)} znaczy: ten błąd nic nie przesuwa. Zmieniaj po jednym ustawieniu i patrz, który czynnik odjeżdża od 1.`,
};
