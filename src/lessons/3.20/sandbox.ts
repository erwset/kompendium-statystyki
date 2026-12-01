/**
 * Lekcja 3.20 — piaskownica: dwie grupy ładowań (przed / po), wybór przekształcenia, odczyty na skali danych
 * i po odwróceniu do sekund. Ustawienia domyślne dają te same dane co kroki (to samo ziarno i strumienie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout } from '../../engine/types';
import {
  HANG, HANG_LEN_SLIDER, HANG_SLIDER, MED_AFTER, MED_BEFORE, MED_SLIDER, MODE_NAME, N, N_VALUES, SB_SLIDER, SIG_AFTER, SIG_BEFORE,
  chanceFromRanks, change, drawZs, ginv, loadsOf, prepare, statsOf, type Mode, type Prep, type Stats, type Unit,
} from './model';
import { loadsScene } from './scene';
import { pc } from './tables';

interface Sb {
  prep: Prep;
  secB: Stats;
  secA: Stats;
  chance: number;
  hang: boolean;
}

const DIGITS: Record<Mode, number> = { sek: 2, log: 3, pierw: 2, log1p: 3, rangi: 3 };
const SCALE_NAME: Record<Mode, string> = { sek: 'sekundy', log: 'logarytm', pierw: 'pierwiastek', log1p: 'log(x + 1)', rangi: 'ranga' };

export const sandbox: Demo<Sb> = {
  params: [
    { id: 'medB', label: 'Mediana przed buildem [s]', kind: 'slider', default: MED_BEFORE, min: MED_SLIDER.min, max: MED_SLIDER.max, step: MED_SLIDER.step, format: (v) => fmtNum(v, 2) },
    { id: 'sigB', label: 'Rozrzut przed buildem (odchylenie logarytmów)', kind: 'slider', default: SIG_BEFORE, min: SB_SLIDER.min, max: SB_SLIDER.max, step: SB_SLIDER.step, format: (v) => fmtFixed(v, 2) },
    { id: 'medA', label: 'Mediana po buildzie [s]', kind: 'slider', default: MED_AFTER, min: MED_SLIDER.min, max: MED_SLIDER.max, step: MED_SLIDER.step, format: (v) => fmtNum(v, 2) },
    { id: 'sigA', label: 'Rozrzut po buildzie (odchylenie logarytmów)', kind: 'slider', default: SIG_AFTER, min: SB_SLIDER.min, max: SB_SLIDER.max, step: SB_SLIDER.step, format: (v) => fmtFixed(v, 2) },
    { id: 'n', label: 'Liczba sesji w grupie', kind: 'slider', default: N, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], step: 1, scale: 'log', values: N_VALUES, format: (v) => fmtInt(v) },
    { id: 'hang', label: 'Odsetek zawieszeń po buildzie', kind: 'slider', default: 0, min: HANG_SLIDER.min, max: HANG_SLIDER.max, step: HANG_SLIDER.step, format: (v) => fmtPct(v) },
    { id: 'hangLen', label: 'Długość zawieszenia [s]', kind: 'slider', default: 30, min: HANG_LEN_SLIDER.min, max: HANG_LEN_SLIDER.max, step: HANG_LEN_SLIDER.step, format: (v) => fmtInt(v) },
    { id: 'mode', label: 'Przekształcenie', kind: 'choice', default: 'sek', options: (['sek', 'log', 'pierw', 'log1p', 'rangi'] as Mode[]).map((m) => ({ value: m, label: m === 'sek' ? 'brak' : MODE_NAME[m] })) },
    { id: 'unit', label: 'Jednostka dla log(x + 1)', kind: 'choice', default: 's', options: [{ value: 's', label: 'sekundy' }, { value: 'ms', label: 'milisekundy' }] },
  ],
  init: (env) => {
    const n = Number(env.params.n);
    const zs = drawZs(env, n);
    const share = Number(env.params.hang);
    const before = loadsOf(zs.zB, Number(env.params.medB), Number(env.params.sigB));
    const after = loadsOf(zs.zA, Number(env.params.medA), Number(env.params.sigA), { u: zs.uA, share, len: Number(env.params.hangLen) });
    const mode = String(env.params.mode) as Mode;
    const prep = prepare(mode, before, after, String(env.params.unit) as Unit);
    return { prep, secB: statsOf(before), secA: statsOf(after), chance: chanceFromRanks(before, after).chance, hang: share > 0 && Number(env.params.hangLen) > 0 };
  },
  view: (s) => loadsScene({ area: 'piaskownica', prep: s.prep, markers: true, caption: 'Klocki: niebieskie przed, pomarańczowe po. Skrajne wartości poza skalą trafiają do skrajnych przedziałów.' }),
  readouts: (s) => {
    const { prep } = s;
    const f = (x: number): string => fmtFixed(x, DIGITS[prep.mode]);
    const pair = (a: number, b: number, fmt: (x: number) => string = f): string => `przed ${fmt(a)} · po ${fmt(b)}`;
    const sc = SCALE_NAME[prep.mode];
    const out: Readout[] = [
      { label: `średnia (${sc})`, text: pair(prep.stB.mean, prep.stA.mean), value: prep.stA.mean, tag: 'srednia', strong: true },
      { label: `mediana (${sc})`, text: pair(prep.stB.median, prep.stA.median), value: prep.stA.median, tag: 'mediana' },
      { label: `p95 (${sc})`, text: pair(prep.stB.p95, prep.stA.p95), value: prep.stA.p95, tag: 'p95' },
      { label: `odchylenie (${sc}, przez liczbę sesji)`, text: pair(prep.stB.sd, prep.stA.sd), value: prep.stA.sd },
    ];
    if (prep.mode !== 'sek' && prep.mode !== 'rangi') {
      const back = (y: number): string => `${fmtFixed(ginv(prep.mode, y, prep.unit), 2)} s`;
      const sec2 = (a: number, b: number): string => `przed ${back(a)} · po ${back(b)}`;
      out.push(
        { label: 'średnia po odwróceniu do sekund', text: sec2(prep.stB.mean, prep.stA.mean) },
        { label: 'mediana po odwróceniu do sekund', text: sec2(prep.stB.median, prep.stA.median) },
        { label: 'p95 po odwróceniu do sekund', text: sec2(prep.stB.p95, prep.stA.p95) },
      );
    }
    out.push(
      { label: 'zmiana w sekundach (po / przed − 1)', text: `średnia ${pc(change(s.secB.mean, s.secA.mean))} · mediana ${pc(change(s.secB.median, s.secA.median))} · p95 ${pc(change(s.secB.p95, s.secA.p95))}`, strong: true },
      { label: 'szansa, że losowe po jest krótsze od losowego przed', text: fmtPct(s.chance, 1), value: s.chance },
    );
    return out;
  },
  intro: `Zmieniaj przekształcenie i patrz, co robią z nim klocki oraz miary. Ustaw odsetek zawieszeń po buildzie na ${fmtPct(HANG.share)}, a ich długość na ${fmtInt(HANG.len)} s: szansa „po krótsze” spada najwyżej o tyle punktów procentowych, ile wynosi odsetek zawieszeń, a średnia i p95 rosną wyraźnie. Jednostka liczy się tylko dla log(x + 1). Ziarno zmienisz polem pod sceną.`,
};
