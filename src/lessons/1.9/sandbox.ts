/**
 * Lekcja 1.9 — piaskownica: wynik z badanej sesji i próg alarmu na wspólnej osi wyników z.
 * Czas klatki: 1000 sesji Areny w świecie dwóch klas (grupa odniesienia: cała Arena / słaby / mocny sprzęt);
 * czas ładowania: 1000 ładowań z generatora (grupa odniesienia tylko jedna). Te same sesje co w krokach i pułapkach.
 * Średnia i odchylenie pokazywane z dwoma miejscami; wynik z i próg liczone z pokazanych liczb.
 */
import type { Demo, FormulaTerm, LiveFormula, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { FLAG_FRAME, FLAG_FRAME_Z, FLAG_LOAD, FRAME_REF, N_BIG, STREAM_DATA, Z_ALARM, countAbove, dataForks, drawLoads, drawMix, groupValues, roundTo, stdOf, type Group } from './model';
import { SANDBOX_CAM, f1, f2, ladowania, num, panelsScene, pct1, sesje, zTicks, type Panel } from './scene';

export const GROUP_NAMES: Record<Group, string> = { cala: 'cała Arena', slaby: 'tylko słaby sprzęt', mocny: 'tylko mocny sprzęt' };
export const Z_AXIS = { lo: -4, hi: 8, bins: 48 } as const;

type Col = 'klatka' | 'ladowanie';

export interface Column {
  col: Col;
  values: number[];
  /** Średnia i odchylenie zaokrąglone do 0,01 — tak jak na ekranie. */
  mean: number;
  sd: number;
  z: number[];
  v: number;
  zv: number;
}

export interface SandboxState {
  cols: Column[];
  thr: number;
  group: Group;
}

const numParam = (v: unknown, fb: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

export function column(col: Col, values: number[], v: number): Column {
  const st = stdOf(values);
  const mean = roundTo(st.mean, 2);
  const sd = roundTo(st.sd, 2);
  return { col, values, mean, sd, z: Array.from(st.z), v, zv: (v - mean) / sd };
}

export const SANDBOX_PARAMS: ParamDef[] = [
  {
    id: 'kolumna',
    label: 'Kolumna',
    kind: 'choice',
    default: 'obie',
    options: [
      { value: 'klatka', label: 'czas klatki' },
      { value: 'ladowanie', label: 'czas ładowania (długi ogon)' },
      { value: 'obie', label: 'obie' },
    ],
  },
  { id: 'klatka', label: 'Badana sesja: czas klatki', kind: 'slider', min: 10, max: 40, step: 0.5, default: FLAG_FRAME, format: (v) => `${num(v, 1)} ms` },
  { id: 'ladowanie', label: 'Badana sesja: czas ładowania', kind: 'slider', min: 0, max: 30, step: 0.5, default: FLAG_LOAD, format: (v) => `${num(v, 1)} s` },
  { id: 'prog', label: 'Próg alarmu w wynikach z', kind: 'slider', min: 0, max: 5, step: 0.1, default: Z_ALARM, format: (v) => f1(v) },
  {
    id: 'grupa',
    label: 'Grupa odniesienia (czas klatki)',
    kind: 'choice',
    default: 'cala',
    options: (['cala', 'slaby', 'mocny'] as Group[]).map((g) => ({ value: g, label: GROUP_NAMES[g] })),
  },
];

const UNIT: Record<Col, string> = { klatka: 'ms', ladowanie: 's' };
const NAME: Record<Col, string> = { klatka: 'czas klatki', ladowanie: 'czas ładowania' };

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  intro: `Wybierz kolumnę, przesuń badaną sesję i próg alarmu, zmień grupę odniesienia. Histogram stoi na osi wyników z; pomarańczowa kreska to badana sesja, przerywana w kolorze akcentu to próg. Grupa odniesienia działa tylko na czas klatki: ładowania mają jedną grupę, ${ladowania(N_BIG)} z generatora.\n\nPrzy grupie „${GROUP_NAMES.cala}” czas klatki to ${sesje(N_BIG)} z całej Areny (słaby i mocny sprzęt, jak w lekcji 1.7), a nie ${sesje(FRAME_REF.length)} odniesienia ze średniego sprzętu z kroków. Dlatego sesja ${num(FLAG_FRAME, 0)} ms ma tu inny wynik z niż ${f2(FLAG_FRAME_Z)} w krokach: zmieniła się grupa odniesienia.`,
  init(env) {
    const r = dataForks(env.rng(STREAM_DATA));
    const loads = drawLoads(N_BIG, r.loads);
    const mix = drawMix(r.mix);
    const group = (['cala', 'slaby', 'mocny'] as Group[]).includes(env.params.grupa as Group) ? (env.params.grupa as Group) : 'cala';
    const which = env.params.kolumna === 'klatka' || env.params.kolumna === 'ladowanie' ? [env.params.kolumna as Col] : (['klatka', 'ladowanie'] as Col[]);
    const cols = which.map((c) => (c === 'klatka' ? column(c, groupValues(mix, group), numParam(env.params.klatka, FLAG_FRAME)) : column(c, loads, numParam(env.params.ladowanie, FLAG_LOAD))));
    return { cols, thr: numParam(env.params.prog, Z_ALARM), group };
  },
  view(s): SceneSpec {
    const panels: Panel[] = s.cols.map((c) => ({
      key: c.col === 'klatka' ? 'K' : 'L',
      values: c.z,
      lo: Z_AXIS.lo,
      hi: Z_AXIS.hi,
      bins: Z_AXIS.bins,
      title: c.col === 'klatka' ? `czas klatki: ${sesje(c.values.length)} (${GROUP_NAMES[s.group]})` : `czas ładowania: ${ladowania(c.values.length)}`,
      axisTitle: `wynik z (${NAME[c.col]})`,
      ticks: zTicks(Z_AXIS.lo, Z_AXIS.hi),
      markers: [
        { key: 'sesja', v: c.zv, label: `sesja ${num(c.v, 1)} ${UNIT[c.col]}: z = ${f2(c.zv)}`, color: 'orange', tag: 'sesja' },
        { key: 'prog', v: s.thr, label: `próg ${f1(s.thr)} = ${f2(c.mean + s.thr * c.sd)} ${UNIT[c.col]}`, color: 'accent', tag: 'prog', row: 1 },
      ],
      above: s.thr,
    }));
    return panelsScene(SANDBOX_CAM, panels, 'Badana sesja i próg na osi wyników z', 'Słupki ponad progiem mają inny odcień niebieskiego. Kreska poza osią stoi przy jej końcu, a podpis podaje prawdziwy wynik z.');
  },
  readouts(s): Readout[] {
    return s.cols.flatMap((c): Readout[] => {
      const u = UNIT[c.col];
      const n = c.values.length;
      const over = countAbove(c.values, c.v);
      const overThr = countAbove(c.z, s.thr);
      const nm = c.col === 'klatka' ? 'klatka' : 'ładowanie';
      return [
        { label: `${nm}: średnia ± odchylenie grupy (${u})`, text: `${f2(c.mean)} ± ${f2(c.sd)}` },
        { label: `${nm}: wynik z badanej sesji`, text: f2(c.zv), value: c.zv, tag: 'sesja', strong: true },
        { label: `${nm}: sesje grupy powyżej badanej`, text: pct1(over / n), value: over / n },
        { label: `${nm}: próg (${u})`, text: f2(c.mean + s.thr * c.sd), value: roundTo(c.mean + s.thr * c.sd, 2), tag: 'prog' },
        { label: `${nm}: ponad progiem`, text: `${num(overThr)} z ${num(n)} (${pct1(overThr / n)})`, tag: 'ponad' },
      ];
    });
  },
  formulas(s): LiveFormula[] {
    const t = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
    return s.cols.flatMap((c): LiveFormula[] => {
      const u = UNIT[c.col];
      return [
        {
          result: t(`wynik z (${NAME[c.col]})`, c.zv, f2(c.zv), 'sesja'),
          expr: ['(', t('wartość', c.v, `${num(c.v, 1)}`, 'sesja'), '−', t('średnia', c.mean, f2(c.mean)), ')', '/', t('odchylenie', c.sd, f2(c.sd))],
        },
        {
          result: t(`próg (${u})`, roundTo(c.mean + s.thr * c.sd, 2), f2(c.mean + s.thr * c.sd), 'prog'),
          expr: [t('średnia', c.mean, f2(c.mean)), '+', t('wynik z', s.thr, f1(s.thr), 'prog'), '×', t('odchylenie', c.sd, f2(c.sd))],
        },
      ];
    });
  },
};
