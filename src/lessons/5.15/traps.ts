/** Lekcja 5.15 — pułapki: średnia z kolumny fps i „wiersz to 1/60 s”. */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, SceneSpec, Trap } from '../../engine/types';
import { ASSUMED_FPS, ARENA_MS, BASE, SESSION_S, TARAS_MS } from './model';
import { type Bar, chart, fFps, fSec } from './scene';

const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, -1.4, 20], target: [0, -1.4, 0], viewHeight: 9.6, viewWidth: 20 };
const B = BASE, K = fmtInt(1000);

interface ToggleState { fix: boolean }
const toggle = (label: string): Demo<ToggleState>['params'] => [{ id: 'fix', label, kind: 'toggle', default: false }];
const finish = (actors: ReturnType<typeof chart>, labels: LabelItem[], caption: string): SceneSpec =>
  ({ camera: CAM_TRAP, actors: [...actors, { kind: 'labels', id: 'podpisy', items: labels }], caption });

// ─────────────── 1. średnia z kolumny fps ───────────────
const fpsDemo: Demo<ToggleState> = {
  params: toggle('Pokaż FPS sesji (klatki / czas)'),
  init: (env) => ({ fix: env.params.fix === true }),
  view: (d) => {
    const labels: LabelItem[] = [];
    const bars: Bar[] = [{ key: 'avg', label: 'AVG(fps) po wierszach', value: B.meanFpsRows, text: fFps(B.meanFpsRows), color: 'blue', y: -1.0 }];
    if (d.fix) bars.push({ key: 'sesja', label: 'klatki / czas sesji', value: B.fpsSession, text: fFps(B.fpsSession), color: 'orange', y: -2.4 });
    const actors = chart({ title: 'Liczba klatek na sekundę w sesji', legend: [{ text: 'niebieski: średnia z kolumny fps', color: 'blue' }, { text: 'pomarańczowy: liczba klatek / czas sesji', color: 'orange' }],
      max: 100, ticks: [0, 25, 50, 75, 100], tickText: (v) => fmtInt(v), bars, h: 0.9, axisY: -3.4 }, labels);
    return finish(actors, labels, d.fix ? 'Ta sama tabela, dwie liczby: średnia po wierszach i liczba klatek na sekundę.' : 'Średnia z kolumny fps liczona po wierszach.');
  },
  readouts: (d) => [
    { label: 'AVG(fps) po wierszach', text: fFps(B.meanFpsRows), value: B.meanFpsRows, tag: 'avg' },
    ...(d.fix ? [{ label: 'FPS sesji = klatki / czas', text: fFps(B.fpsSession), value: B.fpsSession, tag: 'sesja', strong: true }] : []),
  ],
};

// ─────────────── 2. „wiersz to 1/60 s” ───────────────
const s60 = (rows: number): number => rows / ASSUMED_FPS;
const sixtyDemo: Demo<ToggleState> = {
  params: toggle('Pokaż sumę czasów klatek'),
  init: (env) => ({ fix: env.params.fix === true }),
  view: (d) => {
    const labels: LabelItem[] = [];
    const bars: Bar[] = [
      { key: 'a60', label: `Arena, ${fmtInt(ASSUMED_FPS)} FPS`, value: s60(B.rowsA), text: fSec(s60(B.rowsA)), color: 'blue', y: -0.5 },
      { key: 't60', label: `Taras, ${fmtInt(ASSUMED_FPS)} FPS`, value: s60(B.rowsT), text: fSec(s60(B.rowsT)), color: 'blue', y: -2.3 },
    ];
    if (d.fix) bars.push(
      { key: 'asum', label: 'Arena, suma', value: B.wTimeA, text: fSec(B.wTimeA), color: 'orange', y: -1.3 },
      { key: 'tsum', label: 'Taras, suma', value: B.wTimeT, text: fSec(B.wTimeT), color: 'orange', y: -3.1 });
    const max = Math.max(800, Math.ceil(s60(B.rows) / 200) * 200);
    const actors = chart({ title: 'Czas w strefie [s]', legend: [{ text: `niebieski: liczba wierszy / ${fmtInt(ASSUMED_FPS)}`, color: 'blue' }, { text: 'pomarańczowy: suma czasów klatek', color: 'orange' }],
      max, ticks: [0, 0.25, 0.5, 0.75, 1].map((f) => f * max), tickText: (v) => fmtInt(v), bars, h: 0.7, axisY: -3.8,
      truth: { value: SESSION_S, text: `cała sesja ${fmtInt(SESSION_S)} s`, y0: 0.1, y1: -3.6 } }, labels);
    return finish(actors, labels, d.fix ? 'Suma czasów klatek mieści się w sesji; „1/60 s na wiersz” nie.' : `Każdy wiersz liczony jako 1/${fmtInt(ASSUMED_FPS)} s.`);
  },
  readouts: (d) => [
    { label: `obie strefy przy ${fmtInt(ASSUMED_FPS)} FPS`, text: fSec(s60(B.rows)), value: s60(B.rows), tag: 'a60' },
    ...(d.fix ? [{ label: 'obie strefy z sumy czasów klatek', text: fSec(B.wTimeA + B.wTimeT), value: B.wTimeA + B.wTimeT, tag: 'asum', strong: true }] : []),
  ],
};

export const traps: Trap[] = [
  {
    id: 'srednia-fps', title: 'Średnia z kolumny fps',
    claim: `„FPS sesji to po prostu \`AVG(fps)\` = ${fmtNum(B.meanFpsRows, 1)}.”`,
    body: `Sesja ma ${fmtInt(B.rows)} klatek w ${fmtInt(SESSION_S)} s, czyli liczba klatek / czas = ${fmtInt(B.rows)} / ${fmtInt(SESSION_S)} = ${fmtNum(B.fpsSession, 1)} FPS. \`AVG(fps)\` po wierszach daje szybkim klatkom podwójną przewagę: jest ich więcej (więcej wierszy) i każda ma wysoki FPS. Rachunek: (${fmtInt(B.rowsA)} × ${fmtNum(1000 / ARENA_MS, 1)} + ${fmtInt(B.rowsT)} × ${fmtNum(1000 / TARAS_MS, 1)}) / ${fmtInt(B.rows)} = ${fmtNum(B.meanFpsRows, 1)}.

Poprawnie: \`COUNT(*) / SUM(czas_klatki_ms / 1000)\` albo \`1000 / AVG(czas_klatki_ms)\`, czyli ${K} / ${fmtFixed(B.meanMsRows, 2)} = ${fmtNum(B.fpsSession, 1)}.`,
    watch: 'Włącz przełącznik i porównaj dwa słupki z tej samej tabeli.',
    demo: fpsDemo,
    fix: { lessonId: '12.8', text: 'FPS i czas klatki' },
  },
  {
    id: 'wiersz-60', title: '„Wiersz to 1/60 s”',
    claim: `„Gra chodzi w ${fmtInt(ASSUMED_FPS)} FPS, więc czas w strefie = liczba wierszy / ${fmtInt(ASSUMED_FPS)}.”`,
    body: `Arena: ${fmtInt(B.rowsA)} / ${fmtInt(ASSUMED_FPS)} = ${fmtInt(s60(B.rowsA))} s, a naprawdę ${fmtInt(B.wTimeA)} s. Taras: ${fmtInt(B.rowsT)} / ${fmtInt(ASSUMED_FPS)} = ${fmtInt(s60(B.rowsT))} s, a naprawdę ${fmtInt(B.wTimeT)} s. Razem ${fmtInt(s60(B.rowsA))} + ${fmtInt(s60(B.rowsT))} = ${fmtInt(s60(B.rows))} s, więcej niż cała sesja (${fmtInt(SESSION_S)} s).

Liczba klatek na sekundę nie jest stała: zależy od strefy i sprzętu. Każdy wiersz trwa tyle, ile jego \`czas_klatki_ms\`, więc czas w strefie to suma tej kolumny.`,
    watch: 'Włącz przełącznik: pomarańczowe słupki mieszczą się w kresce całej sesji, niebieskie razem nie.',
    demo: sixtyDemo,
    fix: { lessonId: '5.16', text: 'Próbkowanie okresowe a zdarzeniowe' },
  },
];
