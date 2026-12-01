/** Lekcja 12.10 — pułapki: „wrócił do dziś” między kohortami i lejek liczony z odwiedzin. */
import { fmtInt, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Demo, LabelItem, LineSeries, Readout, Trap, Vec3 } from '../../engine/types';
import { ARENA_OTHER, C15, C16, EXPORT_DAY, FUNNEL, HORIZON, LATER_EXPORT, analyze, drawLessonCohorts, expectedToday } from './model';
import { CAM_TRAP, funnelScene } from './scene';

// ═════════════ pułapka 1: ranking „do dziś” odwraca się z dniem eksportu ═════════════
const E_MIN = EXPORT_DAY, E_MAX = 60;
interface Series { days: number[]; lines: Record<string, number[]> }
const KEYS = ['today15', 'today16', 'mature15', 'mature16', 'km15', 'km16'] as const;
const seriesCache = new Map<number, Series>();

function seriesFor(env: Parameters<Demo<unknown>['init']>[0]): Series {
  const hit = seriesCache.get(env.seed);
  if (hit) return hit;
  const { p15, p16 } = drawLessonCohorts(env);
  const s: Series = { days: [], lines: Object.fromEntries(KEYS.map((k) => [k, [] as number[]])) };
  for (let e = E_MIN; e <= E_MAX; e++) {
    const a = analyze(p15, p16, e);
    s.days.push(e);
    s.lines.today15.push(a.today15); s.lines.today16.push(a.today16);
    s.lines.mature15.push(a.mature15.value); s.lines.mature16.push(a.mature16.value);
    s.lines.km15.push(a.curve15[HORIZON].retention); s.lines.km16.push(a.curve16[HORIZON].retention);
  }
  seriesCache.set(env.seed, s);
  return s;
}

const CAM_PLOT: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.5, viewWidth: 24 };
const PX0 = -8.5, PW = 12, PY0 = -5.5, PH = 10, Y_LO = 0.3, Y_HI = 0.6;
const xOf = (e: number): number => PX0 + ((e - E_MIN) / (E_MAX - E_MIN)) * PW;
const yOf = (r: number): number => PY0 + ((Math.min(Y_HI, Math.max(Y_LO, r)) - Y_LO) / (Y_HI - Y_LO)) * PH;

interface Trap1State { e: number; s: Series }
const trap1Demo: Demo<Trap1State> = {
  params: [{ id: 'eksport', label: 'Dzień eksportu', kind: 'slider', default: EXPORT_DAY, min: E_MIN, max: E_MAX, step: 1, format: (v) => `dzień ${fmtInt(v)}` }],
  init: (env) => ({ e: Number(env.params.eksport ?? EXPORT_DAY), s: seriesFor(env) }),
  view: ({ e, s }) => {
    const style: Record<string, { color: 'blue' | 'orange'; width: number; dashed?: boolean }> = {
      today15: { color: 'blue', width: 2, dashed: true }, today16: { color: 'orange', width: 2, dashed: true },
      mature15: { color: 'blue', width: 1.2 }, mature16: { color: 'orange', width: 1.2 },
      km15: { color: 'blue', width: 3.5 }, km16: { color: 'orange', width: 3.5 },
    };
    const series: LineSeries[] = KEYS.map((k) => ({ key: k, points: s.days.map((d, i): Vec3 => [xOf(d), yOf(s.lines[k][i]), 0.1]), ...style[k], tags: [k.endsWith('15') ? 'b15' : 'b16'] }));
    const lx = PX0 + PW + 0.6;
    const labels: LabelItem[] = [
      { key: 'l1', pos: [lx, 4.5, 0.2], text: 'przerywana — do dziś', style: 'normal', anchor: 'left' },
      { key: 'l2', pos: [lx, 3.6, 0.2], text: 'cienka — tylko dojrzali', style: 'normal', anchor: 'left' },
      { key: 'l3', pos: [lx, 2.7, 0.2], text: 'gruba — Kaplan–Meier', style: 'normal', anchor: 'left' },
      { key: 'l4', pos: [lx, 1.5, 0.2], text: 'niebieski — build 1.5', style: 'normal', color: 'blue', anchor: 'left' },
      { key: 'l5', pos: [lx, 0.6, 0.2], text: 'pomarańczowy — build 1.6', style: 'normal', color: 'orange', anchor: 'left' },
      { key: 'e', pos: [xOf(e), PY0 + PH + 1.75, 0.2], text: `eksport: dzień ${fmtInt(e)}`, style: 'muted', color: 'accent' },
    ];
    const actors: ActorSpec[] = [
      { kind: 'axis', id: 'y', from: [PX0, PY0, 0], to: [PX0, PY0 + PH, 0], ticks: axisTicks([Y_LO, Y_HI], 4, (v) => fmtPct(v)), tickDir: [-1, 0, 0], title: 'odsetek, który wrócił' },
      { kind: 'axis', id: 'x', from: [PX0, PY0, 0], to: [PX0 + PW, PY0, 0], ticks: axisTicks([E_MIN, E_MAX], 4, fmtInt), title: 'dzień eksportu' },
      { kind: 'lines', id: 'metody', series },
      { kind: 'lines', id: 'znacznik', series: [{ key: 'e', points: [[xOf(e), PY0, 0.15], [xOf(e), PY0 + PH, 0.15]], color: 'accent', width: 2 }] },
      { kind: 'labels', id: 'legenda', items: labels },
    ];
    return { camera: CAM_PLOT, actors, caption: `Ci sami gracze, różne dni eksportu. Linia przerywana to „wrócił do dziś” (bez horyzontu), pozostałe liczą powrót w ciągu ${HORIZON} dni.` };
  },
  readouts: ({ e, s }) => {
    const i = s.days.indexOf(e), v = (k: string): number => s.lines[k][i];
    const out: Readout[] = [
      { label: 'build 1.5 — do dziś', text: fmtPct(v('today15'), 1), value: v('today15'), tag: 'b15' },
      { label: 'build 1.6 — do dziś', text: fmtPct(v('today16'), 1), value: v('today16'), tag: 'b16' },
      { label: `build 1.5 — Kaplan–Meier, dzień ${HORIZON}`, text: fmtPct(v('km15'), 1), value: v('km15'), tag: 'b15' },
      { label: `build 1.6 — Kaplan–Meier, dzień ${HORIZON}`, text: fmtPct(v('km16'), 1), value: v('km16'), tag: 'b16' },
    ];
    const t15 = v('today15'), t16 = v('today16');
    out.push({ label: 'ranking „do dziś”', text: t16 > t15 ? 'build 1.6 wyżej' : t16 < t15 ? 'build 1.5 wyżej' : 'remis', strong: true });
    return out;
  },
  intro: 'Te same dane co w krokach; zmienia się tylko dzień eksportu.',
};

const e38 = [expectedToday(C15, EXPORT_DAY), expectedToday(C16, EXPORT_DAY)], e45 = [expectedToday(C15, LATER_EXPORT), expectedToday(C16, LATER_EXPORT)];

// ═════════════ pułapka 2: lejek z odwiedzin ═════════════
const trap2Demo: Demo<{ visits: boolean; other: number }> = {
  params: [
    { id: 'odwiedziny', label: 'Licz odwiedziny zamiast kolejności', kind: 'toggle', default: false },
    { id: 'inne', label: 'Sesje w Arenie spoza Tunelu', kind: 'slider', default: ARENA_OTHER, min: 0, max: 300, step: 10, format: (v) => fmtInt(v) },
  ],
  init: (env) => ({ visits: env.params.odwiedziny === true, other: Number(env.params.inne ?? ARENA_OTHER) }),
  view: (s) => funnelScene({ cam: CAM_TRAP, showPct: true, showOther: false, mode: s.visits ? 'visits' : 'order', other: s.other }),
  readouts: (s) => [
    { label: 'krok lejka: Arena po Tunelu / Tunel', text: fmtPct(FUNNEL.arenaAfter / FUNNEL.tunnel), value: FUNNEL.arenaAfter / FUNNEL.tunnel, strong: true },
    { label: 'odwiedziny Areny / Tunel', text: fmtPct((FUNNEL.arenaAfter + s.other) / FUNNEL.tunnel), value: (FUNNEL.arenaAfter + s.other) / FUNNEL.tunnel },
  ],
  intro: 'Przełącznik zmienia sposób liczenia pasa Areny; suwak — liczbę sesji, które trafiły do Areny inną drogą niż przez Tunel.',
};

export const traps: Trap[] = [
  {
    id: 'do-dzis', title: '„Wrócił do dziś” porównuje kalendarz',
    claim: '„Wrócił do dziś: build 1.5 ma wyraźnie więcej niż build 1.6 — nowy build traci graczy.”',
    body: `Odsetek z tej samej tabeli wygląda na porównywalny, ale młodsza kohorta miała mniej dni na powrót. W modelu lekcji (średnio, bez losowania) eksport w dniu ${EXPORT_DAY} daje „wrócił do dziś” ${fmtPct(e38[0], 1)} dla buildu 1.5 i ${fmtPct(e38[1], 1)} dla buildu 1.6. Ta sama metoda tydzień później (dzień ${LATER_EXPORT}) daje ${fmtPct(e45[0], 1)} i ${fmtPct(e45[1], 1)}: ranking się odwraca, choć gracze się nie zmienili.

Poprawnie: ustal horyzont (powrót w ciągu ${HORIZON} dni) i licz go tylko wśród dojrzałych albo krzywą powrotów z cenzurowaniem. Porównując okresy o różnej długości, pilnuj tego samego okna (lekcja 10.8).`,
    watch: `Przesuń dzień eksportu z ${EXPORT_DAY} na ${LATER_EXPORT} i ${E_MAX}. Linie przerywane rosną i zamieniają się miejscami, a grube (Kaplan–Meier w dniu ${HORIZON}) zmieniają się niewiele.`,
    demo: trap1Demo,
    fix: { lessonId: '8.I1', text: 'urwani to nie odeszli' },
  },
  {
    id: 'odwiedziny', title: 'Odsetek odwiedzin to nie krok lejka',
    claim: `„${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)} graczy z Tunelu dochodzi do Areny.”`,
    body: `Kusi, by odsetek sesji z Areną wśród sesji z Tunelem uznać za krok lejka. Ale ${fmtInt(FUNNEL.arenaAny - FUNNEL.arenaAfter)} z ${fmtInt(FUNNEL.arenaAny)} sesji z Areną dotarło tam inną drogą (start w Arenie, przejście z Warsztatu). Krok lejka liczy tylko sesje, które przeszły Tunel → Arena w tej kolejności: ${fmtInt(FUNNEL.arenaAfter)} / ${fmtInt(FUNNEL.tunnel)} = ${fmtPct(FUNNEL.arenaAfter / FUNNEL.tunnel)}.

To ta sama zasada co w prawdopodobieństwie warunkowym: mianownik i licznik muszą dotyczyć tych samych sesji. Przepływy między strefami (kto skąd przychodzi) liczy lekcja 12.6.`,
    watch: `Włącz „Licz odwiedziny”: pas Areny rośnie o sesje spoza Tunelu, a „krok” skacze do ${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)}. Przesuń suwak powyżej ${fmtInt(FUNNEL.tunnel - FUNNEL.arenaAfter)}: „krok” przekracza 100%, czego żaden prawdziwy krok lejka nie potrafi.`,
    demo: trap2Demo,
    fix: { lessonId: '2.4', text: 'prawdopodobieństwo warunkowe' },
  },
];
