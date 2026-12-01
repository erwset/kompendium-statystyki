/**
 * Lekcja 1.9 — pułapki („kiedy to kłamie”):
 *   1. „po standaryzacji wszystko jest dzwonem” — 1000 klatek (dzwon) i 1000 ładowań (długi ogon) na wspólnej osi z,
 *   2. „wynik z to cecha sesji” — ta sama sesja 20 ms względem całej Areny i względem mocnego sprzętu.
 * Liczby w treści to prawda bez losowania (rozkład normalny, logarytmiczno-normalny, świat dwóch klas);
 * pokaz liczy z bieżącego losowania i stawia obok prawdę.
 */
import { fmtPct } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  MIX_TRUTH,
  N_BIG,
  STREAM_DATA,
  STRONG_MS,
  TRAP2_MS,
  TRAP_Z_HI,
  TRAP_Z_LO,
  MIX_SD,
  bellAboveTruth,
  bellBelowTruth,
  countAbove,
  countBelow,
  dataForks,
  drawBell,
  drawLoads,
  drawMix,
  groupTruth,
  groupValues,
  loadAboveTruth,
  loadBelowTruth,
  LOAD_Z_ZERO,
  type Group,
} from './model';
import { GROUP_NAMES, Z_AXIS, column, type Column } from './sandbox';
import { TRAP_CAM, f1, f2, ladowania, num, panelsScene, pct1, sesje, zTicks } from './scene';

// ───────────────────────────── 1. dzwon i długi ogon ─────────────────────────────

type Read = 'z2' | 'z3' | 'zm1';
const READS: Record<Read, { z: number; above: boolean }> = {
  z2: { z: TRAP_Z_HI[0], above: true },
  z3: { z: TRAP_Z_HI[1], above: true },
  zm1: { z: TRAP_Z_LO, above: false },
};
const dirText = (r: Read): string => `${READS[r].above ? 'powyżej' : 'poniżej'} z = ${num(READS[r].z)}`;

interface ShapeState {
  bell: Column;
  load: Column;
  read: Read;
}

/** Część wartości po wybranej stronie progu (w danych). */
export const shareSide = (z: readonly number[], read: Read): number => (READS[read].above ? countAbove(z, READS[read].z) : countBelow(z, READS[read].z)) / z.length;

const shapeDemo: Demo<ShapeState> = {
  params: [
    {
      id: 'odczyt',
      label: 'Odczyt',
      kind: 'choice',
      default: 'z2',
      options: (['z2', 'z3', 'zm1'] as Read[]).map((r) => ({ value: r, label: dirText(r) })),
    },
  ],
  intro: `${sesje(N_BIG)}: czas klatki (dzwon) i ${ladowania(N_BIG)} (długi ogon), oba po standaryzacji na tej samej osi. Przełącz odczyt i porównaj odsetki z tym, co obiecuje tabela dzwonu.`,
  init(env) {
    const r = dataForks(env.rng(STREAM_DATA));
    const load = drawLoads(N_BIG, r.loads);
    const bell = drawBell(N_BIG, r.bell);
    const read = (['z2', 'z3', 'zm1'] as Read[]).includes(env.params.odczyt as Read) ? (env.params.odczyt as Read) : 'z2';
    return { bell: column('klatka', bell, 0), load: column('ladowanie', load, 0), read };
  },
  view(s): SceneSpec {
    const rd = READS[s.read];
    const panel = (c: Column, key: string, title: string) => ({
      key,
      values: c.z,
      lo: Z_AXIS.lo,
      hi: Z_AXIS.hi,
      bins: Z_AXIS.bins,
      title,
      axisTitle: 'wynik z',
      ticks: zTicks(Z_AXIS.lo, Z_AXIS.hi),
      markers: [{ key: 'prog', v: rd.z, label: `${dirText(s.read)}: ${pct1(shareSide(c.z, s.read))}`, color: 'accent' as const, tag: 'prog' }],
      ...(rd.above ? { above: rd.z } : {}),
    });
    return panelsScene(
      TRAP_CAM,
      [panel(s.bell, 'K', `czas klatki: ${sesje(N_BIG)}`), panel(s.load, 'L', `czas ładowania: ${ladowania(N_BIG)}`)],
      'Dwie kolumny po standaryzacji',
      'Obie kolumny mają średnią 0 i odchylenie 1, a kształty zostały różne. Przerywana kreska: próg odczytu.',
    );
  },
  readouts(s): Readout[] {
    const rd = READS[s.read];
    const bt = rd.above ? bellAboveTruth(rd.z) : bellBelowTruth(rd.z);
    const lt = rd.above ? loadAboveTruth(rd.z) : loadBelowTruth(rd.z);
    const b = shareSide(s.bell.z, s.read);
    const l = shareSide(s.load.z, s.read);
    return [
      { label: `klatki ${dirText(s.read)}`, text: pct1(b), value: b, strong: true },
      { label: 'klatki: prawda (dzwon)', text: fmtPct(bt, 2), value: bt },
      { label: `ładowania ${dirText(s.read)}`, text: pct1(l), value: l, strong: true },
      { label: 'ładowania: prawda (świat generatora)', text: fmtPct(lt, 2), value: lt },
    ];
  },
};

// ───────────────────────────── 2. grupa odniesienia ─────────────────────────────

interface GroupState {
  col: Column;
  group: Group;
}

const groupDemo: Demo<GroupState> = {
  params: [
    {
      id: 'grupa',
      label: 'Grupa odniesienia',
      kind: 'choice',
      default: 'cala',
      options: (['cala', 'mocny', 'slaby'] as Group[]).map((g) => ({ value: g, label: GROUP_NAMES[g] })),
    },
  ],
  intro: `Ta sama sesja na mocnym sprzęcie, czas klatki ${num(TRAP2_MS)} ms. Zmieniamy tylko grupę, z której bierzemy średnią i odchylenie.`,
  init(env) {
    const mix = drawMix(dataForks(env.rng(STREAM_DATA)).mix);
    const group = (['cala', 'slaby', 'mocny'] as Group[]).includes(env.params.grupa as Group) ? (env.params.grupa as Group) : 'cala';
    return { col: column('klatka', groupValues(mix, group), TRAP2_MS), group };
  },
  view(s): SceneSpec {
    const c = s.col;
    return panelsScene(
      TRAP_CAM,
      [
        {
          key: 'K',
          values: c.z,
          lo: Z_AXIS.lo,
          hi: Z_AXIS.hi,
          bins: Z_AXIS.bins,
          title: `${GROUP_NAMES[s.group]}: ${sesje(c.values.length)}, ${f2(c.mean)} ± ${f2(c.sd)} ms`,
          axisTitle: 'wynik z względem grupy odniesienia',
          ticks: zTicks(Z_AXIS.lo, Z_AXIS.hi),
          markers: [{ key: 'sesja', v: c.zv, label: `sesja ${num(c.v)} ms: z = ${f2(c.zv)}`, color: 'orange', tag: 'sesja' }],
        },
      ],
      'Ta sama sesja, różne grupy odniesienia',
      'Pomarańczowa kreska: badana sesja. Jej czas klatki się nie zmienia; zmienia się średnia i odchylenie grupy.',
    );
  },
  readouts(s): Readout[] {
    const c = s.col;
    const t = groupTruth(s.group);
    const zt = (TRAP2_MS - t.mean) / t.sd;
    return [
      { label: 'średnia ± odchylenie grupy (ms)', text: `${f2(c.mean)} ± ${f2(c.sd)}` },
      { label: 'wynik z sesji', text: f2(c.zv), value: c.zv, tag: 'sesja', strong: true },
      { label: 'prawda: średnia ± odchylenie (ms)', text: `${f2(t.mean)} ± ${f2(t.sd)}` },
      { label: 'prawda: wynik z sesji', text: f2(zt), value: zt },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const [Z2, Z3] = TRAP_Z_HI;
const ALL = groupTruth('cala');
const zAll = (TRAP2_MS - ALL.mean) / ALL.sd;
const zStrong = (TRAP2_MS - STRONG_MS) / MIX_SD;

export const traps: Trap[] = [
  {
    id: '1.9-t1',
    title: 'Standaryzacja nie robi dzwonu',
    claim: `„Po standaryzacji wszystko jest dzwonem, więc z = ${num(Z2)} to zawsze ok. ${pct1(bellAboveTruth(Z2))} najrzadszych sesji.”`,
    body: `Kusi, bo tabele „z = ${num(Z2)} → ${pct1(bellAboveTruth(Z2))}” są wszędzie, a po standaryzacji każda kolumna ma średnią 0 i odchylenie 1. Ale standaryzacja tylko przesuwa i rozciąga oś, kształtu nie zmienia. Tabela dzwonu działa dla dzwonu.\n\nCzas klatki na jednym sprzęcie ma kształt dzwonu: powyżej z = ${num(Z2)} leży ok. ${pct1(bellAboveTruth(Z2))} sesji, powyżej z = ${num(Z3)} — ${pct1(bellAboveTruth(Z3))}. Czas ładowania ma [[długi ogon]]: powyżej z = ${num(Z2)} jest ok. ${pct1(loadAboveTruth(Z2))} ładowań, powyżej z = ${num(Z3)} — ok. ${pct1(loadAboveTruth(Z3))}, czyli kilkanaście razy więcej niż w dzwonie. Na lewym końcu jest odwrotnie: poniżej z = ${num(TRAP_Z_LO)} leży ${pct1(bellBelowTruth(TRAP_Z_LO))} klatek, a ładowań prawie wcale (${fmtPct(loadBelowTruth(TRAP_Z_LO), 2)}), bo najkrótsze możliwe ładowanie, 0 s, ma wynik z ${f2(LOAD_Z_ZERO)}.\n\nWniosek: przy długim ogonie nietypowość mierz położeniem w szeregu (lekcja 1.8: jaki odsetek sesji jest wyżej) albo standaryzuj po zlogarytmowaniu.`,
    watch: `Przełącz odczyt i porównaj odsetki dla klatek i ładowań z prawdą pod spodem. Zobacz, że histogram ładowań kończy się z lewej tuż za z = ${num(TRAP_Z_LO)}, a z prawej ciągnie się daleko.`,
    demo: shapeDemo,
    fix: { lessonId: '3.20', text: 'Przekształcenia: logarytm i inne' },
  },
  {
    id: '1.9-t2',
    title: 'Wynik z zależy od grupy odniesienia',
    claim: '„Wynik z sesji to jej cecha: policzyłem go raz i wiem, czy sesja jest nietypowa.”',
    body: `Kusi, bo wynik z liczy się ze wzoru jak każdą inną kolumnę. Ale we wzorze są średnia i odchylenie [[grupa odniesienia|grupy odniesienia]], a nie tylko sama sesja. Zmień grupę, a ten sam czas klatki dostanie inny wynik z.\n\nSesja na mocnym sprzęcie w Arenie ma klatkę ${num(TRAP2_MS)} ms. Cała Arena to mieszanka słabego i mocnego sprzętu (lekcja 1.7): ${f1(ALL.mean)} ± ${f2(ALL.sd)} ms. Względem niej wynik z = (${num(TRAP2_MS)} − ${f1(ALL.mean)}) / ${f2(ALL.sd)} = ${f2(zAll)}: sesja zwyczajna. Względem mocnego sprzętu (${num(STRONG_MS)} ± ${num(MIX_SD)} ms): (${num(TRAP2_MS)} − ${num(STRONG_MS)}) / ${num(MIX_SD)} = ${f2(zStrong)}: sesja nietypowo wolna jak na swój sprzęt. Średnia całej Areny to ${num(MIX_TRUTH.mean)} ms, a niewiele sesji ma czas blisko niej: to punkt między dwoma garbami.\n\nWniosek: zawsze pisz, względem czego standaryzujesz, i porównuj sesję z grupą podobnych sesji (ta sama strefa, ten sam sprzęt).`,
    watch: 'Przełączaj grupę odniesienia i patrz, jak pomarańczowa kreska wędruje po osi wyników z, choć sesja się nie zmienia.',
    demo: groupDemo,
    fix: { lessonId: '1.14', text: 'Paradoks Simpsona: gdy zmienia się skład grup' },
  },
];
