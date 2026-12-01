import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, SceneSpec, Trap } from '../../engine/types';
import type { TransitionTable } from '../../stats/spatial';
import {
  ARENA, DEFAULT_WORLD, HOL, SESSION_MEDIAN_MIN, TRAP_KEEP, TRUE_MEDIAN, TUNNEL,
  drawWeek, dwellOf, flowCount, flowTable, tunnelMemory, type Dwell,
} from './model';
import { KEEP_HELP, KEEP_VALUES, LONG_MIN, SHORT_MIN, keepText } from './sandbox';
import { methodsScene, pct1, sek } from './scene';

// ───────────────────────────── pułapka 1: wyrzucanie urwanych ─────────────────────────────

const demoDrop: Demo<{ med: number; d: Dwell }> = {
  params: [{ id: 'med', label: 'Mediana długości sesji', kind: 'slider', default: SESSION_MEDIAN_MIN, min: SHORT_MIN, max: LONG_MIN, step: 1, format: (v) => `${fmtInt(v)} min` }],
  init: (env) => ({ med: Number(env.params.med), d: dwellOf(drawWeek(env, { ...DEFAULT_WORLD, medianMin: Number(env.params.med) }).visits, ARENA) }),
  view: (s) => methodsScene(s.d, TRUE_MEDIAN, `Sesje z medianą ${fmtInt(s.med)} min: urwanych wizyt w Arenie ${pct1(s.d.censored / s.d.n)}. Odcinek przy Kaplanie–Meierze to jego przedział.`),
  readouts: (s) => [
    { label: 'urwanych wizyt', text: pct1(s.d.censored / s.d.n), value: s.d.censored / s.d.n, tag: 'urwana' },
    { label: 'urwane jak zakończone', text: sek(s.d.naive), value: s.d.naive, tag: 'naiwna' },
    { label: 'urwane wyrzucone', text: sek(s.d.dropped), value: s.d.dropped, tag: 'bez' },
    { label: 'Kaplan–Meier', text: sek(s.d.km), value: s.d.km, tag: 'km', strong: true },
    { label: 'prawda modelu', text: sek(TRUE_MEDIAN), value: TRUE_MEDIAN, tag: 'prawda' },
  ],
};

// ───────────────────────────── pułapka 2: Tunel bez pamięci ─────────────────────────────

interface MemoryState { keep: number; t: TransitionTable; mem: { hol: [number, number]; arena: [number, number] } }
const CAM_BARS = { mode: 'ortho' as const, position: [1.5, 0, 30] as [number, number, number], target: [1.5, 0, 0] as [number, number, number], viewHeight: 9, viewWidth: 22 };
const BX0 = -4, BX1 = 9;

/** Ile przejść Hol → Tunel kończy się w Arenie: przewidywanie z tabeli pierwszego rzędu i liczba z danych. */
export function twoStep(s: MemoryState): { n: number; predicted: number; actual: number } {
  const th = flowCount(s.t, TUNNEL, HOL), ta = flowCount(s.t, TUNNEL, ARENA), n = s.mem.hol[0] + s.mem.hol[1];
  return { n, predicted: (n * ta) / (th + ta), actual: s.mem.hol[1] };
}

function barsScene(s: MemoryState): SceneSpec {
  const th = flowCount(s.t, TUNNEL, HOL), ta = flowCount(s.t, TUNNEL, ARENA);
  const rows = [
    { key: 'wszyscy', label: 'z Tunelu, wszyscy', hol: th, arena: ta, y: 2 },
    { key: 'zholu', label: 'Hol → Tunel', hol: s.mem.hol[0], arena: s.mem.hol[1], y: 0 },
    { key: 'zareny', label: 'Arena → Tunel', hol: s.mem.arena[0], arena: s.mem.arena[1], y: -2 },
  ];
  const labels: LabelItem[] = [];
  const items = rows.flatMap((r) => {
    const tot = r.hol + r.arena, ph = tot ? r.hol / tot : 0, w = BX1 - BX0, xm = BX0 + ph * w;
    labels.push({ key: `n-${r.key}`, pos: [BX0 - 0.3, r.y, 0], text: r.label, style: 'normal', anchor: 'right' },
      { key: `h-${r.key}`, pos: [BX0 + 0.2, r.y, 0.3], text: `do Holu ${pct1(ph)}`, style: 'value', anchor: 'left' },
      { key: `a-${r.key}`, pos: [BX1 - 0.2, r.y, 0.3], text: `do Areny ${pct1(1 - ph)}`, style: 'value', anchor: 'right' });
    return [
      { key: `h-${r.key}`, pos: [(BX0 + xm) / 2, r.y, 0] as [number, number, number], size: [Math.max(0.001, xm - BX0), 1.1, 0.1] as [number, number, number], color: 'blue' as const, opacity: 0.55, tags: ['hol'] },
      { key: `a-${r.key}`, pos: [(xm + BX1) / 2, r.y, 0] as [number, number, number], size: [Math.max(0.001, BX1 - xm), 1.1, 0.1] as [number, number, number], color: 'neutral' as const, opacity: 0.55, tags: ['arena'] },
    ];
  });
  return { camera: CAM_BARS, caption: 'Niebieski odcinek: następna strefa to Hol; szary: Arena. Górny pasek to tabela pierwszego rzędu, dwa dolne — drugiego.',
    actors: [{ kind: 'blocks', id: 'paski', shape: 'box', items }, { kind: 'labels', id: 'podpisy', items: labels }] };
}

const demoMemory: Demo<MemoryState> = {
  params: [{ id: 'keep', label: 'Pamięć w Tunelu', help: KEEP_HELP, kind: 'slider', default: TRAP_KEEP, values: KEEP_VALUES, format: keepText }],
  init: (env) => {
    const keep = Number(env.params.keep), v = drawWeek(env, { ...DEFAULT_WORLD, keep }).visits;
    return { keep, t: flowTable(v), mem: tunnelMemory(v) };
  },
  view: barsScene,
  readouts: (s) => {
    const k = twoStep(s);
    return [
      { label: 'przejść Hol → Tunel', text: fmtInt(k.n), value: k.n },
      { label: 'do Areny według pierwszego rzędu', text: fmtFixed(k.predicted, 1), value: k.predicted },
      { label: 'do Areny w danych', text: fmtInt(k.actual), value: k.actual, strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'wyrzucam-urwane', title: 'Urwane wizyty się wyrzuca',
    claim: '„Urwane wizyty wyrzucam — nie znam ich końca. Lepiej mniej danych, ale pewnych.”',
    body: `Urwane wizyty nie są przypadkową próbką: częściej urywa się wizyta długa, bo dłużej jest „wystawiona” na koniec sesji. Wyrzucając je, zostawiamy w danych głównie krótkie wizyty, więc mediana spada poniżej prawdy modelu (${sek(TRUE_MEDIAN)}). Liczenie urwanych jak zakończonych też zaniża wynik. Kaplan–Meier bierze z urwanej wizyty to, co wiemy: trwała co najmniej tyle. Warunek: koniec sesji nie zależy od tego, jak długo gracz zostałby w Arenie — w tym pokazie sesje kończą się niezależnie od Areny.`,
    watch: `Przesuwaj medianę długości sesji od ${fmtInt(SHORT_MIN)} do ${fmtInt(LONG_MIN)} min. Im krótsze sesje, tym więcej urwań i tym dalej od prawdy obie proste mediany; Kaplan–Meier zostaje blisko niej, tylko jego przedział się wydłuża.`,
    demo: demoDrop,
    fix: { lessonId: '8.I1', text: 'Krzywa Kaplana–Meiera' },
  },
  {
    id: 'tunel-losowo', title: 'Z Tunelu pół na pół',
    claim: '„Z Tunelu połowa idzie do Holu, połowa do Areny — gracze wybierają losowo.”',
    body: `Tabela przejść pierwszego rzędu zakłada, że następna strefa zależy tylko od obecnej — to [[własność Markowa]] z lekcji 2.16. Sama tabela nie sprawdza, czy to prawda. W tym pokazie gracze w Tunelu zwykle idą dalej w tę samą stronę (suwak „Pamięć w Tunelu”, tu ${fmtNum(TRAP_KEEP, 1)}). Widać to dopiero w [[tabela przejść drugiego rzędu|tabeli przejść drugiego rzędu]] (second-order transition table): osobne odsetki dla każdej pary „skąd przyszedł, gdzie jest”. Przy pamięci ${fmtNum(TRAP_KEEP, 1)} wiersz Tunelu wychodzi blisko pół na pół, bo do Tunelu wchodzi się z obu stron prawie tak samo często, a drugi rząd pokazuje, że prawie każdy idzie dalej. Przy „${keepText(KEEP_VALUES[0])}” oba rzędy się zgadzają — tak wyglądają dane z kroków lekcji.`,
    watch: `Porównaj przewidywanie „ile przejść Hol → Tunel skończy się w Arenie” z tabeli pierwszego rzędu z liczbą z danych. Ustaw pamięć na „${keepText(KEEP_VALUES[0])}”: obie liczby będą blisko siebie.`,
    demo: demoMemory,
    fix: { lessonId: '2.16', text: 'Tabela przejść i łańcuch Markowa' },
  },
];
