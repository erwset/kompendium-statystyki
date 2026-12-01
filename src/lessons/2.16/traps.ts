/**
 * Lekcja 2.16 — dwie pułapki (sceny płaskie):
 *   1. „Wszyscy wchodzą przez Hol, więc w Holu zawsze będzie tłok" — udział Holu od numeru kroku przy dwóch startach.
 *   2. „Najwięcej wizyt = największy tłok" — słupki stref według wizyt albo według czasu.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { BlockItem, CameraSpec, Demo, LabelItem, Readout, Trap, Vec3 } from '../../engine/types';
import { ZONE_IDS } from '../../world';
import { ARENA, CROWD0, DISTS_ARENA, DISTS_HOL, HOL, NAMES, N_ZONES, SETTLE_ARENA, SETTLE_HOL, STATIONARY, TOL, TUNEL, argmaxAll } from './model';
import { pct1, share3 } from './scene';

/** Kamera płaska pułapek. */
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 22.5 };
/** Obszar wykresu. */
const CH = { x0: -8.4, x1: 9.2, y0: -4.4, y1: 4.4 };

// ───────────────────────────── pułapka 1: start ─────────────────────────────

/** Ile kroków na osi. */
export const T1_STEPS = 40;
/** Kroki w odczycie „udział Holu po …”. */
const T1_KS = [1, 2, 3, 4];

interface T1State {
  start: number;
}

const t1Demo: Demo<T1State> = {
  params: [
    {
      id: 'start',
      label: 'Wyróżniony start',
      kind: 'choice',
      default: 'hol',
      options: [
        { value: 'hol', label: 'wszyscy w Holu' },
        { value: 'arena', label: 'wszyscy w Arenie' },
      ],
    },
  ],
  intro: 'Dwie linie: udział Holu po kolejnych krokach, gdy wszyscy startują w Holu i gdy wszyscy startują w Arenie. Przełącznik wyróżnia jedną z nich.',
  init: (env) => ({ start: env.params.start === 'arena' ? ARENA : HOL }),
  view(s) {
    const x = linearScale([0, T1_STEPS], [CH.x0, CH.x1]);
    const y = linearScale([0, 1], [CH.y0, CH.y1]);
    const line = (d: number[][]): Vec3[] => d.slice(0, T1_STEPS + 1).map((row, k) => [x(k), y(row[HOL]), 0.1]);
    const holOn = s.start === HOL;
    const labels: LabelItem[] = [
      { key: 'l-hol', pos: [x(T1_STEPS * 0.55), y(0.93), 0], text: 'start: Hol', style: holOn ? 'value' : 'muted', color: 'blue', anchor: 'left' },
      { key: 'l-arena', pos: [x(T1_STEPS * 0.55), y(0.8), 0], text: 'start: Arena', style: holOn ? 'muted' : 'value', color: 'orange', anchor: 'left' },
      { key: 'l-stac', pos: [x(T1_STEPS), y(STATIONARY[HOL]) + 0.45, 0], text: `rozkład stacjonarny: ${pct1(STATIONARY[HOL])}`, style: 'muted', color: 'accent', anchor: 'right' },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'axis', id: 'os-x', from: [CH.x0, CH.y0, 0], to: [CH.x1, CH.y0, 0], ticks: axisTicks([0, T1_STEPS], 5, fmtInt), title: 'numer kroku' },
        {
          kind: 'axis',
          id: 'os-y',
          from: [CH.x0, CH.y0, 0],
          to: [CH.x0, CH.y1, 0],
          ticks: axisTicks([0, 1], 5, (v) => fmtNum(v, 1)),
          tickDir: [-1, 0, 0],
          title: 'udział Holu',
          grid: { dir: [1, 0, 0], length: CH.x1 - CH.x0 },
        },
        {
          kind: 'lines',
          id: 'linie',
          series: [
            { key: 'stac', points: [[x(0), y(STATIONARY[HOL]), 0.05], [x(T1_STEPS), y(STATIONARY[HOL]), 0.05]], color: 'accent', width: 2, dashed: true, tags: ['stacjonarny'] },
            { key: 'arena', points: line(DISTS_ARENA), color: 'orange', width: holOn ? 1.5 : 3.5, opacity: holOn ? 0.45 : 1, tags: ['start-arena'] },
            { key: 'hol', points: line(DISTS_HOL), color: 'blue', width: holOn ? 3.5 : 1.5, opacity: holOn ? 1 : 0.45, tags: ['start-hol'] },
          ],
        },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Niebieska linia: start w Holu, pomarańczowa: start w Arenie. Przerywana: udział Holu w rozkładzie stacjonarnym.',
    };
  },
  readouts(s): Readout[] {
    const d = s.start === HOL ? DISTS_HOL : DISTS_ARENA;
    return [
      { label: `udział Holu po ${fmtList(T1_KS.map((k) => fmtInt(k)))} krokach (start: ${NAMES[s.start]})`, text: T1_KS.map((k) => share3(d[k][HOL])).join('; ') },
      { label: `wszystkie udziały najwyżej ${fmtNum(TOL, 2)} od granicy od kroku`, text: `${fmtInt(s.start === HOL ? SETTLE_HOL : SETTLE_ARENA)} (start: ${NAMES[s.start]})` },
      { label: 'udział Holu na dłuższą metę: wizyty', text: pct1(STATIONARY[HOL]), value: STATIONARY[HOL] },
      { label: 'udział Holu na dłuższą metę: czas (tłok)', text: pct1(CROWD0.time[HOL]), value: CROWD0.time[HOL], strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: wizyty a czas ─────────────────────────────

interface T2State {
  mode: 'wizyty' | 'czas';
}

const BAR = { w: 1.9, gap: 0.9 };
const barX = (z: number): number => CH.x0 + 0.9 + BAR.w / 2 + z * (BAR.w + BAR.gap);

const t2Demo: Demo<T2State> = {
  params: [
    {
      id: 'stosy',
      label: 'Słupki',
      kind: 'choice',
      default: 'wizyty',
      options: [
        { value: 'wizyty', label: 'według wizyt' },
        { value: 'czas', label: 'według czasu' },
      ],
    },
  ],
  intro: 'Słupek strefy to jej udział: wszystkich wizyt albo całego czasu spędzonego w Stacji. Przełącz i porównaj Tunel z Areną.',
  init: (env) => ({ mode: env.params.stosy === 'czas' ? 'czas' : 'wizyty' }),
  view(s) {
    const shares = s.mode === 'wizyty' ? CROWD0.visits : CROWD0.time;
    const y = linearScale([0, 0.5], [CH.y0, CH.y1]);
    const items: BlockItem[] = shares.map((v, z) => ({
      key: ZONE_IDS[z],
      pos: [barX(z), (CH.y0 + y(v)) / 2, 0],
      size: [BAR.w, Math.max(0.02, y(v) - CH.y0), 0.3],
      color: 'blue',
      tags: [`strefa-${ZONE_IDS[z]}`],
      info: `${NAMES[z]}: ${pct1(CROWD0.visits[z])} wizyt, ${pct1(CROWD0.time[z])} czasu, wizyta średnio ${fmtInt(CROWD0.dwell[z])} s`,
    }));
    const labels: LabelItem[] = shares.flatMap((v, z) => [
      { key: `v-${z}`, pos: [barX(z), y(v) + 0.1, 0], text: pct1(v), style: 'value', anchor: 'bottom', tags: [`strefa-${ZONE_IDS[z]}`] } as LabelItem,
      { key: `n-${z}`, pos: [barX(z), CH.y0 - 0.15, 0], text: NAMES[z], style: 'normal', anchor: 'top' } as LabelItem,
      { key: `d-${z}`, pos: [barX(z), CH.y0 - 0.85, 0], text: `${fmtInt(CROWD0.dwell[z])} s`, style: 'muted', anchor: 'top' } as LabelItem,
    ]);
    labels.push({ key: 'tytul', pos: [0, CH.y1 + 0.9, 0], text: s.mode === 'wizyty' ? 'udział wizyt' : 'udział czasu (tłok)', style: 'title' });
    return {
      camera: FLAT,
      actors: [
        { kind: 'lines', id: 'podstawa', series: [{ key: 'os', points: [[CH.x0, CH.y0, 0], [CH.x1, CH.y0, 0]], color: 'ink', width: 1.5 }] },
        { kind: 'blocks', id: 'slupki', shape: 'box', items },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Słupki według ${s.mode === 'wizyty' ? 'wizyt' : 'czasu'}. Pod nazwą strefy: średni czas jednej wizyty.`,
    };
  },
  readouts(): Readout[] {
    const c = CROWD0;
    return [
      { label: 'Tunel: wizyty → czas', text: `${pct1(c.visits[TUNEL])} → ${pct1(c.time[TUNEL])} (${krotnie(c.visits[TUNEL] / c.time[TUNEL])} mniej)` },
      { label: 'Arena: wizyty → czas', text: `${pct1(c.visits[ARENA])} → ${pct1(c.time[ARENA])} (${krotnie(c.time[ARENA] / c.visits[ARENA])} więcej)` },
      { label: 'średni czas jednej wizyty (suma udział × czas)', text: `${fmtFixed(c.sum, 2)} s`, value: c.sum },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const c0 = CROWD0;
const maxTimeZone = argmaxAll(c0.time)[0];
const holRank = [...c0.time].sort((a, b) => b - a).indexOf(c0.time[HOL]) + 1;

export const traps: Trap[] = [
  {
    id: '2.16-t-start',
    title: 'Wejście to nie tłok',
    claim: '„Wszyscy wchodzą przez Hol, więc w Holu zawsze będzie tłok.”',
    body: `Start decyduje tylko o początku. Przy starcie z Holu wszystkie udziały stoją najwyżej ${fmtNum(TOL, 2)} od granicy od kroku ${fmtInt(SETTLE_HOL)}, przy starcie z Areny — od kroku ${fmtInt(SETTLE_ARENA)}. Potem rozkład jest ten sam bez względu na start. Hol ma wtedy ${pct1(c0.visits[HOL])} wizyt i tylko ${pct1(c0.time[HOL])} czasu — ${holRank === 1 ? 'najwięcej' : `${fmtInt(holRank)}. miejsce`} wśród ${fmtInt(N_ZONES)} stref; najwięcej czasu awatary spędzają w strefie ${NAMES[maxTimeZone]} (${pct1(c0.time[maxTimeZone])}).\n\nZastrzeżenie: krótka sesja, z kilkoma przejściami, nie dochodzi do równowagi. Tam start ma znaczenie, a Hol rzeczywiście bywa pełny na początku sesji. Jak wyglądają przejścia w prawdziwych sesjach, pokazuje lekcja 12.6, a zachowanie w obrębie sesji — lekcja 12.10.`,
    watch: 'Przełączaj start i patrz, od którego kroku obie linie idą razem przy linii przerywanej.',
    demo: t1Demo,
    fix: { lessonId: '12.6', text: 'Przepływy między strefami w prawdziwych sesjach' },
  },
  {
    id: '2.16-t-wizyty',
    title: 'Wizyty to nie tłok',
    claim: `„Tunel ma ${fmtNum(c0.visits[TUNEL] * 100, 0)}% wszystkich wizyt, więc jest jednym z najbardziej zatłoczonych miejsc.”`,
    body: `Wizyta w Tunelu trwa średnio ${fmtInt(c0.dwell[TUNEL])} s, w Arenie ${fmtInt(c0.dwell[ARENA])} s. Tłok w danej chwili liczy się czasem, nie wizytami: udział czasu = udział wizyt × średni czas wizyty / suma takich iloczynów. Tunel: ${pct1(c0.visits[TUNEL])} wizyt, ale ${pct1(c0.time[TUNEL])} czasu. Arena: ${pct1(c0.visits[ARENA])} wizyt i ${pct1(c0.time[ARENA])} czasu.\n\nTo samo zjawisko co losowa chwila w lekcji 2.15: zdjęcie w przypadkowym momencie częściej łapie kogoś w długiej wizycie. Mapy gęstości trzeba więc dzielić przez czas spędzony w strefie, a nie przez liczbę wejść — o tym lekcja 12.2.`,
    watch: 'Przełącz słupki z wizyt na czas: patrz, jak maleje Tunel, a rośnie Arena.',
    demo: t2Demo,
    fix: { lessonId: '12.2', text: 'Mapy gęstości: normalizacja przez czas ekspozycji' },
  },
];
