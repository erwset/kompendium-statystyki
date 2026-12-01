import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { CFG, EFFECT, HW_NAMES, N, SD, SHARES_AFTER, SHARES_BEFORE, r2, results, worldOf, type Cfg, type Ref, type Result } from './model';
import { METHODS, METHOD_NAME, methodValue, ms2, tableScene, type Mode } from './scene';

const MIN_MID = 0.05;
/** Udziały słaby / średni / mocny z dwóch suwaków; średni nie spada poniżej 5% (wtedy mocny jest przycinany). */
export function sharesFrom(weak: number, strong: number): { shares: number[]; clipped: boolean } {
  const s = weak / 100, m0 = strong / 100, m = Math.min(m0, 1 - s - MIN_MID);
  return { shares: [r2(s), r2(1 - s - m), r2(m)], clipped: m < m0 - 1e-9 };
}
const TECH: Record<string, Mode> = { przeliczenie: 'restd', warstwy: 'diff', pary: 'pairs', wazenie: 'weights' };
const pct = (v: number): string => `${fmtNum(v)}%`;
const msf = (v: number): string => `${fmtNum(v, 1)} ms`;

export interface SandboxState { cfg: Cfg; res: Result; mode: Mode; clipped: [boolean, boolean] }

export function sandboxState(env: Env): SandboxState {
  const p = env.params, b = sharesFrom(Number(p.sb), Number(p.mb)), a = sharesFrom(Number(p.sa), Number(p.ma));
  const cfg: Cfg = {
    ...CFG, n: Number(p.n), before: b.shares, after: a.shares, effect: [Number(p.e0), Number(p.e1), Number(p.e2)], sd: Number(p.sd),
    ultra: Boolean(p.ultra), newClass: Boolean(p.nowa), exact: !p.losowy,
  };
  const ref = (['przed', 'po', 'razem'].includes(String(p.ref)) ? p.ref : 'przed') as Ref;
  return { cfg, res: results(worldOf(cfg, env), cfg, ref), mode: TECH[String(p.technika)] ?? 'restd', clipped: [b.clipped, a.clipped] };
}

export function sandboxReadouts(d: SandboxState): Readout[] {
  const r = d.res, out: Readout[] = METHODS.map((m) => {
    const v = methodValue(r, m);
    return { label: METHOD_NAME[m], text: v === null ? 'niemożliwe (brak nakładania się)' : ms2(v), value: v ?? undefined, strong: m !== 'raw' };
  });
  const raw = methodValue(r, 'raw')!, adj = methodValue(r, 'restd');
  out.push({ label: 'część od składu (surowo − przeliczenie)', text: adj === null ? '—' : ms2(raw - adj), value: adj === null ? undefined : raw - adj });
  out.push({ label: `prawda dla składu ${r.ref === 'razem' ? 'obu tygodni' : r.ref} (tylko w symulacji)`, text: ms2(r.truth[r.ref]), value: r2(r.truth[r.ref]) });
  r.cells.forEach((c) => {
    if (c.h < 3) out.push({ label: `wagi, ${HW_NAMES[c.h]} (po / przed)`, text: Number.isFinite(c.wA) ? `${fmtFixed(c.wA, 2)} / ${fmtFixed(c.wB, 2)}` : '—' });
  });
  out.push({ label: 'sesje „po” bez pary', text: fmtInt(r.unmatched), value: r.unmatched });
  if (d.clipped[0] || d.clipped[1]) out.push({ label: 'uwaga', text: `udział mocnego ${d.clipped[0] ? 'przed' : 'po'} przycięty do ${fmtPct(d.cfg[d.clipped[0] ? 'before' : 'after'][2])}, żeby średni miał co najmniej ${fmtPct(MIN_MID)}` });
  return out;
}

const share = (id: string, label: string, def: number, min: number, max: number) =>
  ({ id, label, kind: 'slider' as const, default: def, min, max, step: 5, format: pct });
const eff = (h: number) => ({ id: `e${h}`, label: `Efekt buildu, ${HW_NAMES[h]} sprzęt`, kind: 'slider' as const, default: EFFECT, min: -3, max: 1, step: 0.5, format: msf });

export const sandbox: Demo<SandboxState> = {
  params: [
    share('sb', 'Słaby sprzęt przed', Math.round(SHARES_BEFORE[0] * 100), 5, 45), share('mb', 'Mocny sprzęt przed', Math.round(SHARES_BEFORE[2] * 100), 10, 60),
    share('sa', 'Słaby sprzęt po', Math.round(SHARES_AFTER[0] * 100), 5, 45), share('ma', 'Mocny sprzęt po', Math.round(SHARES_AFTER[2] * 100), 10, 80),
    eff(0), eff(1), eff(2),
    { id: 'sd', label: 'Rozrzut sesji', kind: 'slider', default: SD, min: 1, max: 4, step: 0.5, format: msf },
    { id: 'n', label: 'Liczba sesji w tygodniu', kind: 'slider', default: N, min: 300, max: 3000, step: 300, format: (v) => fmtInt(v) },
    { id: 'technika', label: 'Technika na tablicy', kind: 'choice', default: 'przeliczenie', options: [
      { value: 'przeliczenie', label: 'przeliczenie na wspólny skład' }, { value: 'warstwy', label: 'warstwowanie' },
      { value: 'pary', label: 'dopasowywanie par' }, { value: 'wazenie', label: 'ważenie odwrotnością szansy' }] },
    { id: 'ref', label: 'Skład odniesienia (przeliczenie, warstwy)', kind: 'choice', default: 'przed', options: [
      { value: 'przed', label: 'przed' }, { value: 'po', label: 'po' }, { value: 'razem', label: 'oba tygodnie razem' }] },
    { id: 'ultra', label: 'Ukryta cecha ultra (nie ma jej w tabeli)', kind: 'toggle', default: false },
    { id: 'nowa', label: 'Nowa klasa sprzętu tylko po', kind: 'toggle', default: false },
    { id: 'losowy', label: 'Tryb losowy (średnie komórek z szumem)', kind: 'toggle', default: false },
  ],
  init: sandboxState,
  view: (d) => tableScene({ res: d.res, mode: d.mode, shown: METHODS, caption: 'Pomarańczowe — po buildzie, niebieskie — przed. Słupki: wyniki wszystkich technik; przerywane kreski: prawda z generatora.' }),
  readouts: sandboxReadouts,
  intro: 'Zmieniaj skład tygodni i efekt w każdej klasie. Przy równym efekcie przeliczenie, warstwy i ważenie trafiają w niego (w trybie dokładnym) mimo dowolnej zmiany składu (pary — z dokładnością do losu doboru par); przy różnym efekcie techniki rozchodzą się według składu odniesienia. Włącz „ukrytą cechę ultra” albo „nową klasę”, żeby zobaczyć granice wyrównania; „Tryb losowy” dodaje szum do średnich komórek.',
};
