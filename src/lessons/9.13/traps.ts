/**
 * Pułapki 9.13: (1) „R² rośnie, więc biorę stopień 9” — R² na danych uczących a na tygodniu 2,
 * (2) „walidacja na losowym podziale sesji” — gracze po kilka sesji. Pokaz 2: jedna symulacja i przycisk „Powtórz 500 razy”.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtList } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, DemoAction, Readout, Trap } from '../../engine/types';
import {
  FOLDS, STREAM_REPEAT, STREAM_TRAP, TRAP_DEGREES, TRAP_CHUNK, TRAP_OFFLINE, TRAP_OFFLINE_RUNS, TRAP_RUNS, WORLD, degreeTable, medianRuns, trapRun, type TrapRun,
} from './model';
import { barsScene, degreeScene, type Bar, type PlotCfg } from './scene';

const f2 = (v: number): string => fmtFixed(v, 2), f3 = (v: number): string => fmtFixed(v, 3);
const ROWS = degreeTable();
const AREA = SCENE_AREA.pulapki;

// ───────────── pułapka 1: R² rośnie ze stopniem ─────────────

const r2Plot = (withTest: boolean): PlotCfg => ({
  yDom: [0.9, 1], yTitle: 'R²', yFmt: f2, yTicks: 2, xTitle: 'stopień wielomianu', markers: [], shown: true, valueFmt: f3,
  series: {
    ucz: { values: ROWS.map((r) => r.r2Train), color: 'blue', reveal: 1, label: 'R² na danych uczących' },
    t2: withTest ? { values: ROWS.map((r) => r.r2Test), color: 'orange', dashed: true, reveal: 1, label: 'R² na tygodniu 2' } : null,
    cv: null,
  },
});
const bestOf = (key: 'r2Train' | 'r2Test'): number[] => {
  const hi = Math.max(...ROWS.map((r) => r[key]));
  return ROWS.filter((r) => r[key] === hi).map((r) => r.degree);
};
const R2_DEGREES = [1, 2, 9] as const;
const r2Chain = R2_DEGREES.map((d) => f3(ROWS[d - 1].r2Train)).join(' → ');

const t1Demo: Demo<null> = {
  params: [{ id: 'tydzien2', label: 'R² na tygodniu 2', kind: 'toggle', default: false }],
  init: () => null,
  view: (_s, env) => degreeScene(AREA, r2Plot(env.params.tydzien2 === true),
    `Niebieska linia: R² na danych uczących (tydzień 1) dla stopni od 1 do 10.${env.params.tydzien2 === true ? ' Przerywana pomarańczowa linia: R² na tygodniu 2, liczone jako jeden minus średni kwadrat odstępu podzielony przez wariancję tygodnia 2.' : ''}`),
  readouts: (_s, env): Readout[] => {
    const out: Readout[] = [
      { label: `R² na danych uczących, stopnie ${R2_DEGREES.join(', ')}`, text: r2Chain, tag: 'linia-ucz' },
      { label: 'najwyższe R² na danych uczących', text: `stopień ${fmtList(bestOf('r2Train').map(String))}`, tag: 'linia-ucz', strong: true },
    ];
    if (env.params.tydzien2 === true) out.push({ label: 'najwyższe R² na tygodniu 2', text: `stopień ${fmtList(bestOf('r2Test').map(String))}`, tag: 'linia-t2', strong: true });
    return out;
  },
  intro: 'Niebieska linia to R² na danych, do których dopasowano model. Włącz „R² na tygodniu 2” i porównaj, gdzie każda z linii ma najwyższy punkt.',
};

// ───────────── pułapka 2: podział po sesjach czy po graczach ─────────────

interface Sim { run: TrapRun; reps: TrapRun | null; runs: number }
const repeat: DemoAction<Sim> = {
  id: 'powtorz', label: `Powtórz ${fmtInt(TRAP_RUNS)} razy`,
  progress: (s) => s.runs / TRAP_RUNS,
  *run(s, env) {
    const rng = env.rng(STREAM_REPEAT), runs: TrapRun[] = [];
    for (let i = 0; i < TRAP_RUNS; i++) {
      runs.push(trapRun(rng.fork()));
      if ((i + 1) % TRAP_CHUNK === 0 && i + 1 < TRAP_RUNS) yield { ...s, reps: medianRuns(runs), runs: i + 1 };
    }
    return { ...s, reps: medianRuns(runs), runs: TRAP_RUNS };
  },
};
const lowest = (v: readonly number[]): string => {
  const lo = Math.min(...v);
  return `stopień ${fmtList(TRAP_DEGREES.filter((_, j) => v[j] === lo).map(String))}`;
};
const t2Demo: Demo<Sim> = {
  params: [],
  init: (env) => ({ run: trapRun(env.rng(STREAM_TRAP)), reps: null, runs: 0 }),
  view: (s) => {
    const src = s.reps ?? s.run;
    const groups = TRAP_DEGREES.map((d, j): { title: string; bars: Bar[] } => ({ title: `stopień ${d}`, bars: [
      { value: src.random[j], color: 'orange', tick: 'sesje', info: `stopień ${d}, walidacja z losowym podziałem sesji: ${f2(src.random[j])} ms²` },
      { value: src.group[j], color: 'orangeSoft', tick: 'gracze', info: `stopień ${d}, walidacja z podziałem po graczach: ${f2(src.group[j])} ms²` },
      { value: src.truth[j], color: 'blueSoft', tick: 'prawda', info: `stopień ${d}, prawda dla nowych graczy: ${f2(src.truth[j])} ms²` },
    ] }));
    return barsScene(AREA, groups, `${s.reps ? `Mediany z ${fmtInt(s.runs)} symulacji` : 'Jedna symulacja'}: pomarańczowy słupek to walidacja z losowym podziałem sesji, blady pomarańczowy z podziałem po graczach, blady niebieski to prawdziwy średni kwadrat odstępu dla nowych graczy.`, f2);
  },
  readouts: (s): Readout[] => {
    const src = s.reps ?? s.run, which = s.reps ? `mediana z ${fmtInt(s.runs)} symulacji` : 'jedna symulacja';
    return [
      ...TRAP_DEGREES.map((d, j): Readout => ({ label: `stopień ${d}: po sesjach / po graczach / prawda dla nowych graczy (${which})`, text: `${f2(src.random[j])} / ${f2(src.group[j])} / ${f2(src.truth[j])} ms²`, tag: 'slupek', strong: true })),
      { label: 'walidacja po sesjach wybiera', text: lowest(src.random), tag: 'slupek' },
      { label: 'walidacja po graczach wybiera', text: lowest(src.group), tag: 'slupek' },
      { label: 'prawda dla nowych graczy wskazuje', text: lowest(src.truth), tag: 'slupek' },
    ];
  },
  actions: [repeat],
  intro: `Świat: ${fmtInt(WORLD.players)} graczy po ${fmtInt(WORLD.sessions)} sesji, każdy gra przy podobnej liczbie awatarów. Pokazana jest jedna symulacja, więc słupki skaczą. Naciśnij „Powtórz ${fmtInt(TRAP_RUNS)} razy” i porównaj mediany. Inna symulacja: pole „Ziarno” pod sceną.`,
};

export const traps: Trap[] = [
  {
    id: '9.13-t1', title: 'R² rośnie z każdym stopniem',
    claim: `„R² rośnie z każdym stopniem: ${r2Chain} — biorę stopień ${R2_DEGREES[2]}.”`,
    body: `Kusi, bo [[r²|R²]] to „ile wyjaśniamy”. Ale R² liczone na danych uczących nigdy nie maleje po dodaniu kolumny (pułapka 3 z lekcji 9.2): mierzy dopasowanie do przeszłości, a nie przewidywanie. Na tygodniu 2 R² (jeden minus średni kwadrat odstępu podzielony przez wariancję tygodnia 2) jest najwyższe przy stopniu ${fmtList(bestOf('r2Test').map(String))}: ${f3(ROWS[bestOf('r2Test')[0] - 1].r2Test)}, a przy stopniu ${R2_DEGREES[2]} wynosi ${f3(ROWS[R2_DEGREES[2] - 1].r2Test)}. Wybór stopnia po tym, który ma najlepszy wynik na tych samych danych, na których go dopasowano, prowadzi do tego samego błędu co wybór najładniejszej krzywej po obejrzeniu danych (lekcja 7.9).`,
    watch: 'Włącz „R² na tygodniu 2”: niebieska linia rośnie do samego końca, a pomarańczowa przerywana ma najwyższy punkt przy małym stopniu i potem opada.',
    demo: t1Demo,
    fix: { lessonId: '9.2', text: 'Reszty i R²' },
  },
  {
    id: '9.13-t2', title: 'Losowy podział sesji',
    claim: '„Walidację zrobiłem na losowym podziale wierszy: każda sesja osobno.”',
    body: `Kusi, bo tak robią poradniki. Ale gdy jeden gracz ma kilka podobnych sesji (wspólny poziom gracza, tu o odchyleniu ${fmtInt(WORLD.userSd)} ms), jego sesje lądują i w uczeniu, i w sprawdzianie. Model „zna” gracza, więc wynik walidacji wychodzi za dobry. W ${fmtCountCase(TRAP_OFFLINE_RUNS, 'symulacji', 'symulacjach')} (${fmtInt(WORLD.players)} graczy po ${fmtInt(WORLD.sessions)} sesji, ${fmtInt(FOLDS)} części) mediana wyniku walidacji z losowym podziałem sesji wynosiła ${f2(TRAP_OFFLINE.random[0])} ms² dla stopnia ${TRAP_DEGREES[0]} i ${f2(TRAP_OFFLINE.random[1])} ms² dla stopnia ${TRAP_DEGREES[1]}. Z podziałem po graczach było ${f2(TRAP_OFFLINE.group[0])} i ${f2(TRAP_OFFLINE.group[1])} ms², a prawdziwy średni kwadrat odstępu dla nowych graczy to ${f2(TRAP_OFFLINE.truth[0])} i ${f2(TRAP_OFFLINE.truth[1])} ms². Podział po sesjach zaniżył oba wyniki i uznał stopień ${TRAP_DEGREES[1]} za lepszy, a po graczach wyszło odwrotnie, jak w prawdzie. Zasada: dziel według tego, co będzie nowe. Tu są to gracze (lekcja 9.11), a dla szeregów czasowych czas (część 10).`,
    watch: `Naciśnij „Powtórz ${fmtInt(TRAP_RUNS)} razy”: pomarańczowe słupki (podział po sesjach) leżą niżej niż blade niebieskie (prawda), a słupki po graczach są bliżej prawdy dla stopnia ${TRAP_DEGREES[0]} i leżą nad nią dla stopnia ${TRAP_DEGREES[1]}.`,
    demo: t2Demo,
    fix: { lessonId: '9.11', text: 'Modele wielopoziomowe' },
  },
];
