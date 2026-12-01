/**
 * Lekcja 1.8 — zadania (specyfikacja: docs/specs/1.8.md, „Zadania”):
 *   1 liczbowe ze sceną (p95 ze schodków w Warsztacie), 2 liczbowe ze sceną (który z czterech wykresów QQ ma długi
 *   prawy ogon — numer wykresu; wybór nie może mieć sceny, odstępstwo w raporcie), 3 manipulacja (próg, od którego
 *   build 1.5 nigdy nie ma więcej klatek ponad budżetem), 4 znajdź błąd (raport „bez zmian”).
 * Klucze liczone z tych samych funkcji co kroki (model.ts); treści i podpowiedzi to napisy stałe.
 */
import { fmtFixed, fmtInt } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, LineSeries, SceneSpec, Task, Vec3 } from '../../engine/types';
import { median, sortedCopy } from '../../stats/describe';
import {
  BUDGET,
  BUDGET_HIGH,
  BUDGET_MAX,
  BUDGET_MIN,
  CROSS_LO,
  FPS_CAP,
  FPS_HIGH,
  LEVEL,
  NAME_14,
  NAME_15,
  N,
  PANELS,
  PANEL_N,
  S14,
  S15,
  STREAM_PANELS,
  TASK_GRID,
  TASK_STEP,
  bellPairsZ,
  countAbove,
  crossThreshold,
  drawPanels,
  interpQuantile,
  panelNo,
  stepNo,
  stepQuantile,
  stepRank,
  type PanelKind,
} from './model';
import { TASK_VIEW, budgetLabel, buildGen, buildLoc, buildName, capFirst, hLine, legend, ms, msF, pName, pct, pomiarow, stairAxes, stairLine, titleLabel, vLine, type Chart } from './scene';

const b14 = buildName(NAME_14);
const b15 = buildName(NAME_15);
const g14 = buildGen(NAME_14);
const g15 = buildGen(NAME_15);
const l14 = buildLoc(NAME_14);
const l15 = buildLoc(NAME_15);
const B14 = capFirst(b14);
const B15 = capFirst(b15);
const list = (xs: ArrayLike<number>): string => Array.from(xs, (v) => fmtInt(v)).join(', ');

// ───────────────────────────── 1. p95 ze schodków w Warsztacie ─────────────────────────────

/** 20 pomiarów czasu klatki w Warsztacie na słabym sprzęcie (zestaw z zadania 1 w lekcji 1.2), kolejność zapisu. */
export const WORKSHOP: readonly number[] = [26, 31, 22, 58, 24, 27, 29, 21, 33, 25, 28, 43, 22, 26, 24, 30, 27, 23, 29, 25];
const W = sortedCopy(WORKSHOP);
const WN = W.length;
const W_RANK = stepRank(WN, LEVEL);
const W_P95 = stepQuantile(W, LEVEL);
const W_INTERP = interpQuantile(W, LEVEL);
const T1: Chart = { x0: -7.6, x1: 8.2, y0: -5.0, y1: 5.4, dx: [15, 60], dy: [0, 1] };

const workshopDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view(): SceneSpec {
    return {
      camera: TASK_VIEW.cam,
      actors: [
        ...stairAxes(T1),
        { kind: 'lines', id: 'schodki', series: [stairLine(T1, W, 'schodki', 'blue', ['pomiary'])] },
        { kind: 'lines', id: 'miary', series: [hLine(T1, 'poziom', LEVEL)] },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            titleLabel(`Warsztat, słaby sprzęt: ${pomiarow(WN)} czasu klatki`, 7.0),
            { key: 'poziom-podpis', pos: [T1.x0 + 0.15, T1.y0 + (T1.y1 - T1.y0) * LEVEL - 0.35, 0.5], text: `poziom ${fmtFixed(LEVEL, 2)}`, anchor: 'left', tags: ['poziom'] },
          ],
        },
      ],
      caption: `Schodki: odsetek pomiarów nie większych niż x. Przerywana pozioma linia: wysokość ${fmtFixed(LEVEL, 2)}.`,
    };
  },
};

// ───────────────────────────── 2. cztery wykresy QQ ─────────────────────────────

interface PanelsState {
  data: Record<PanelKind, Float64Array>;
}

const PANEL_W = 7.2;
const PANEL_H = 6.2;
const PANEL_CENTERS: Array<[number, number]> = [
  [-5.2, 3.0],
  [5.2, 3.0],
  [-5.2, -4.6],
  [5.2, -4.6],
];
/** Zakresy małych wykresów w odchyleniach od średniej: poziomo −4…4, pionowo −4…8 (miejsce na odbicie w górę). */
const PX: [number, number] = [-4, 4];
const PY: [number, number] = [-4, 8];

function panelChart(i: number): Chart {
  const [cx, cy] = PANEL_CENTERS[i];
  return { x0: cx - PANEL_W / 2, x1: cx + PANEL_W / 2, y0: cy - PANEL_H / 2, y1: cy + PANEL_H / 2, dx: PX, dy: PY };
}

const pt = (c: Chart, x: number, y: number, z = 0.2): Vec3 => [
  c.x0 + ((Math.min(PX[1], Math.max(PX[0], x)) - PX[0]) / (PX[1] - PX[0])) * (c.x1 - c.x0),
  c.y0 + ((Math.min(PY[1], Math.max(PY[0], y)) - PY[0]) / (PY[1] - PY[0])) * (c.y1 - c.y0),
  z,
];

const panelsDemo: Demo<PanelsState> = {
  params: [],
  init: (env) => ({ data: drawPanels(env.rng(STREAM_PANELS)) }),
  view(s): SceneSpec {
    const dots: BlockItem[][] = [];
    const lines: LineSeries[] = [];
    const labels: LabelItem[] = [];
    PANELS.forEach((kind, i) => {
      const c = panelChart(i);
      const q = bellPairsZ(s.data[kind]);
      dots.push(Array.from(q.x, (x, k) => ({ key: `p${i}-${k}`, pos: pt(c, x, q.y[k]), size: 0.1, color: 'blue', tags: [`wykres-${i + 1}`] })));
      lines.push(
        { key: `ramka-${i}`, points: [pt(c, PX[0], PY[0], 0), pt(c, PX[1], PY[0], 0), pt(c, PX[1], PY[1], 0), pt(c, PX[0], PY[1], 0), pt(c, PX[0], PY[0], 0)], color: 'grid', width: 1.5 },
        { key: `przekatna-${i}`, points: [pt(c, PX[0], PX[0], 0.1), pt(c, PX[1], PX[1], 0.1)], color: 'muted', width: 2, tags: ['przekatna'] },
      );
      labels.push({ key: `nr-${i}`, pos: [c.x0 + 0.15, c.y1 - 0.4, 0.5], text: `wykres ${fmtInt(i + 1)}`, anchor: 'left', style: 'title', keepLit: true });
    });
    return {
      camera: TASK_VIEW.cam,
      actors: [
        ...dots.map((items, i) => ({ kind: 'blocks' as const, id: `wykres-${i + 1}`, shape: 'sphere' as const, items })),
        { kind: 'lines', id: 'ramki', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Każdy wykres: QQ względem dzwonu o tej samej średniej i odchyleniu. W poziomie kwantyl dzwonu, w pionie pomiar; obie osie w odchyleniach od średniej. Szara linia: przekątna.',
    };
  },
};

const LONG = panelNo('ogon');
const SHORT = panelNo('przyciete');
const ROUND = panelNo('zaokraglone');
const BELL = panelNo('dzwon');

// ───────────────────────────── 3. próg, od którego 1.5 wygrywa ─────────────────────────────

interface CrossState {
  budget: number;
  /** Dla każdego progu z siatki: pomiary ponad progiem w obu buildach (stan zawiera wynik dla wszystkich ustawień). */
  grid: Array<{ t: number; a: number; b: number }>;
  best: number;
}

const T3: Chart = { x0: -7.6, x1: 8.2, y0: -5.0, y1: 5.4, dx: [10, 45], dy: [0, 1] };
const CROSS = crossThreshold(TASK_GRID);
const gridRow = (t: number) => ({ t, a: countAbove(S14, t), b: countAbove(S15, t) });
const GRID = TASK_GRID.map(gridRow);
const nearestGrid = (v: number): number => TASK_GRID.reduce((best, t) => (Math.abs(t - v) < Math.abs(best - v) ? t : best), TASK_GRID[0]);
const PREV = TASK_GRID[TASK_GRID.indexOf(CROSS) - 1];
const RP = gridRow(PREV);
const RC = gridRow(CROSS);

const crossDemo: Demo<CrossState> = {
  params: [{ id: 'prog', label: 'Próg budżetu', kind: 'slider', default: nearestGrid(BUDGET_HIGH), min: BUDGET_MIN, max: BUDGET_MAX, step: TASK_STEP, format: (v) => ms(v, 1) }],
  intro: `Schodki obu buildów z kroku ${fmtInt(stepNo('dwa'))}. Suwak przesuwa próg budżetu co ${ms(TASK_STEP, 1)}.`,
  init(env) {
    const v = typeof env.params.prog === 'number' && Number.isFinite(env.params.prog) ? env.params.prog : BUDGET_HIGH;
    return { budget: nearestGrid(v), grid: GRID, best: CROSS };
  },
  view(s): SceneSpec {
    return {
      camera: TASK_VIEW.cam,
      actors: [
        ...stairAxes(T3),
        { kind: 'lines', id: 'schodki', series: [stairLine(T3, S14, 'schodki-14', 'blue', ['b14']), stairLine(T3, S15, 'schodki-15', 'orange', ['b15'], N, 0.32)] },
        { kind: 'lines', id: 'miary', series: [vLine(T3, 'prog', s.budget)] },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            titleLabel(`Czas klatki w Arenie: ${b14} i ${b15}`, 7.0),
            budgetLabel(T3, s.budget, `próg ${msF(s.budget, 1)}`),
            ...legend(T3, [
              { text: b14, color: 'blue', tag: 'b14' },
              { text: b15, color: 'orange', tag: 'b15' },
            ]),
          ],
        },
      ],
      caption: `Niebieskie schodki: ${b14}, pomarańczowe: ${b15}. Pionowa przerywana linia: próg budżetu.`,
    };
  },
};

/** Czy od progu t w górę (na siatce) build 1.5 nigdy nie ma więcej pomiarów ponad progiem niż 1.4. */
const holdsFrom = (s: CrossState, t: number): boolean => s.grid.every((r) => r.t < t - 1e-9 || r.b <= r.a);
const firstWorse = (s: CrossState, t: number): number | undefined => s.grid.find((r) => r.t >= t - 1e-9 && r.b > r.a)?.t;

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const MED14 = median(S14);
const MED15 = median(S15);
const above = (sorted: Float64Array, x: number): number => countAbove(sorted, x) / sorted.length;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '1.8-z1',
    title: `${pName(LEVEL)} ze schodków`,
    prompt: `Na scenie schodki ${pomiarow(WN)} czasu klatki w Warsztacie na słabym sprzęcie (zestaw z zadania w lekcji 1.2) i pozioma linia na wysokości ${fmtFixed(LEVEL, 2)}.\n\n**Odczytaj ${pName(LEVEL)} ze schodków.**`,
    demo: workshopDemo,
    answer: W_P95,
    tolerance: 0.25,
    unit: 'ms',
    answerText: ms(W_P95),
    mistakes: [
      { value: W_INTERP, tolerance: 0.1, message: 'To percentyl z interpolacją z lekcji 1.2: dokłada część odstępu do następnego pomiaru. Schodki nie interpolują — odczyt to zawsze jeden z pomiarów.' },
      { value: W[W_RANK - 2], message: `Przy tym pomiarze schodki stoją jeszcze poniżej linii ${fmtFixed(LEVEL, 2)}. Szukaj pierwszego stopnia, który ją sięga.` },
      { value: W[WN - 1], message: `To największy pomiar: tu schodki sięgają już ${fmtFixed(1, 2)}. Linię ${fmtFixed(LEVEL, 2)} przecinają o stopień wcześniej.` },
    ],
    hints: [
      `Zacznij na osi pionowej przy ${fmtFixed(LEVEL, 2)} i idź poziomo w prawo do pierwszego stopnia, który sięga tej linii.`,
      `Każdy stopień to 1 / ${fmtInt(WN)} = ${fmtFixed(1 / WN, 2)}. Wysokość ${fmtFixed(LEVEL, 2)} to ${fmtFixed(LEVEL, 2)} × ${fmtInt(WN)} pomiarów w szeregu.`,
      `${fmtInt(WN)} × ${fmtFixed(LEVEL, 2)} = ${fmtInt(W_RANK)}, więc szukamy ${ord(W_RANK)} pomiaru w szeregu: ${list(W)}. ${ord(W_RANK)} to ${ms(W_P95)}; przy nim schodki stoją na ${fmtInt(W_RANK)} / ${fmtInt(WN)} = ${fmtFixed(W_RANK / WN, 2)}.`,
    ],
    solution: [
      `Szereg (od najmniejszego): ${list(W)}.`,
      `miejsce = liczba pomiarów × poziom = ${fmtInt(WN)} × ${fmtFixed(LEVEL, 2)} = ${fmtInt(W_RANK)}`,
      `${pName(LEVEL)} ze schodków = ${ord(W_RANK)} pomiar w szeregu = ${ms(W_P95)} (${fmtInt(W_RANK)} / ${fmtInt(WN)} = ${fmtFixed(W_RANK / WN, 2)})`,
    ],
    explanation: `${pName(LEVEL)} ze schodków = ${ms(W_P95)}: ${ord(W_RANK)} pomiar w szeregu podnosi schodki do ${fmtFixed(W_RANK / WN, 2)}. Interpolacja z lekcji 1.2 dałaby ${ms(W_INTERP)}, bo między ${ms(W_P95)} a ${ms(W[WN - 1])} jest duża luka. Przy ${fmtInt(WN)} pomiarach różnica przepisów sięga więc prawie milisekundy.`,
    samples: { correct: fmtInt(W_P95), wrong: fmtFixed(W_INTERP, 2) },
  },
  {
    kind: 'liczbowe',
    id: '1.8-z2',
    title: 'Długi ogon na QQ',
    prompt: `Na scenie cztery małe wykresy kwantyl–kwantyl względem dzwonu, każdy z ${pomiarow(PANEL_N)} jednego zbioru telemetrii.\n\n**Który zbiór ma długi prawy ogon?** Wpisz numer wykresu.`,
    demo: panelsDemo,
    answer: LONG,
    tolerance: 0.25,
    answerText: `wykres ${fmtInt(LONG)}`,
    mistakes: [
      {
        value: SHORT,
        message: 'Kusi, bo oba końce odchodzą od przekątnej. Ale odchodzą do środka: najmniejsze wartości są większe, a największe mniejsze, niż przewiduje dzwon. Skrajne wartości leżą bliżej środka — to krótkie ogony, nie długi.',
      },
      {
        value: ROUND,
        message: 'Kusi, bo punkty nie leżą na gładkiej linii. Ale układają się w poziome stopnie wzdłuż przekątnej: to ślad zaokrąglenia wartości, a nie kształtu rozkładu. Końce nie odbijają.',
      },
      { value: BELL, message: 'Tu punkty leżą na przekątnej od końca do końca: zbiór ma kształt dzwonu. Długi ogon widać jako odbicie od przekątnej na jednym końcu.' },
    ],
    hints: [
      'Patrz na prawy koniec każdego wykresu: w którą stronę odchodzi od przekątnej?',
      'Odbicie w górę na prawym końcu znaczy: największe pomiary są większe, niż przewiduje dzwon.',
      `Wykres ${fmtInt(BELL)}: prosta. Wykres ${fmtInt(SHORT)}: oba końce spłaszczone do środka. Wykres ${fmtInt(ROUND)}: poziome stopnie. Tylko wykres ${fmtInt(LONG)} odbija w górę na prawym końcu — to on ma długi prawy ogon.`,
    ],
    solution: [
      `Wykres ${fmtInt(BELL)} — czasy klatki w Holu na jednym sprzęcie: punkty na przekątnej, dzwon.`,
      `Wykres ${fmtInt(LONG)} — czasy ładowania: prawy koniec odbija ostro w górę, długi prawy ogon.`,
      `Wykres ${fmtInt(SHORT)} — FPS z limitem ${fmtInt(FPS_CAP)} kl./s i dolnym progiem: oba końce spłaszczone, krótkie ogony.`,
      `Wykres ${fmtInt(ROUND)} — czasy klatki zaokrąglane do pełnych milisekund: poziome stopnie.`,
    ],
    explanation: `Długi prawy ogon ma wykres ${fmtInt(LONG)} (czasy ładowania): największe wartości są dużo większe, niż przewiduje dzwon, więc prawy koniec odbija w górę. Wykres ${fmtInt(SHORT)} (FPS przycięty z obu stron) ma krótkie ogony, wykres ${fmtInt(ROUND)} to dzwon zaokrąglony do pełnych milisekund, wykres ${fmtInt(BELL)} — zwykły dzwon.`,
    samples: { correct: fmtInt(LONG), wrong: fmtInt(SHORT) },
  },
  {
    kind: 'manipulacja',
    id: '1.8-z3',
    title: `Od jakiego progu ${b15} wygrywa`,
    prompt: `**Znajdź najmniejszy próg, od którego ${b15} przy KAŻDYM wyższym progu ma nie więcej klatek ponad budżetem niż ${b14}.** Suwak przesuwa próg co pół milisekundy.`,
    demo: crossDemo,
    check(state) {
      const s = state as CrossState;
      const r = s.grid.find((x) => Math.abs(x.t - s.budget) < 1e-9) ?? gridRow(s.budget);
      const holds = holdsFrom(s, s.budget);
      const head = `Przy ${msF(s.budget, 1)} ponad budżetem: ${b14} — ${pct(r.a / N)}, ${b15} — ${pct(r.b / N)}. Schodki ${g15} stoją nie niżej niż schodki ${g14} od tego progu w górę: ${holds ? 'tak' : 'nie'}.`;
      if (!holds) {
        const w = firstWorse(s, s.budget);
        return { ok: false, status: `${head}${w !== undefined ? ` Przy ${msF(w, 1)} ${b15} ma więcej klatek ponad budżetem.` : ''}` };
      }
      if (Math.abs(s.budget - s.best) > 1e-9) return { ok: false, status: `${head} Ale warunek działa też przy niższym progu — szukaj najmniejszego.` };
      return { ok: true, status: `${head} Niżej, przy ${msF(PREV, 1)}, warunek już nie działa: to najmniejszy taki próg.` };
    },
    hints: [
      'Zacznij z prawej strony i przesuwaj próg w lewo. Patrz, przy którym progu pomarańczowe schodki pierwszy raz schodzą poniżej niebieskich.',
      `Schodki przecinają się w okolicy ${ms(CROSS_LO)}. Porównaj odsetki ponad budżetem tuż pod i tuż nad tym miejscem.`,
      `Przy ${msF(PREV, 1)}: ${b14} ma ponad budżetem ${fmtInt(RP.a)} / ${fmtInt(N)} = ${pct(RP.a / N)}, ${b15} — ${fmtInt(RP.b)} / ${fmtInt(N)} = ${pct(RP.b / N)}, więc warunek nie działa. Przy ${msF(CROSS, 1)}: ${fmtInt(RC.a)} / ${fmtInt(N)} = ${pct(RC.a / N)} i ${fmtInt(RC.b)} / ${fmtInt(N)} = ${pct(RC.b / N)}; wyżej ${b15} nigdy nie ma więcej. Najmniejszy próg: ${msF(CROSS, 1)}.`,
    ],
    explanation: `Od ${msF(CROSS, 1)} schodki ${g15} stoją nie niżej niż schodki ${g14}: przy każdym wyższym budżecie ${b15} ma ponad nim nie więcej klatek. Poniżej tego progu bywa odwrotnie, np. przy ${bud(BUDGET_HIGH)} ponad budżetem jest ${pct(above(S15, BUDGET_HIGH))} klatek ${g15} i ${pct(above(S14, BUDGET_HIGH))} klatek ${g14}. Przecięcie „na oko” wypada między ${msF(PREV, 1)} a ${msF(CROSS, 1)}, ale przy ${msF(PREV, 1)} ${b15} ma jeszcze więcej klatek ponad budżetem.`,
    samples: { correct: { prog: CROSS }, wrong: { prog: PREV } },
  },
  {
    kind: 'znajdz-blad',
    id: '1.8-z4',
    title: 'Raport „bez zmian”',
    prompt: 'Analityk podsumowuje porównanie buildów. Które zdania są błędne?',
    context: `${B14} i ${b15}: po ${pomiarow(N)} czasu klatki w Arenie (dane z pytania lekcji). Mediana: ${ms(MED14)} i ${ms(MED15)}; ${pName(LEVEL)} ze schodków: ${ms(stepQuantile(S14, LEVEL))} i ${ms(stepQuantile(S15, LEVEL))}.`,
    segments: [
      { id: 's1', text: `Średni czas klatki w obu buildach wynosi ${ms(S14.reduce((a, v) => a + v, 0) / N)}.`, isError: false, why: 'Dobrze: suma pomiarów w obu buildach jest taka sama, więc i średnia.' },
      {
        id: 's2',
        text: 'Zatem rozkład czasu klatki się nie zmienił.',
        isError: true,
        why: `Błąd: ta sama średnia nie znaczy tego samego rozkładu. QQ pokazuje przesunięcie środka w górę (mediana ${ms(MED14)} → ${ms(MED15)}) i zniknięcie ogona (${pName(LEVEL)} ${ms(stepQuantile(S14, LEVEL))} → ${ms(stepQuantile(S15, LEVEL))}).`,
      },
      { id: 's3', text: `Klatek ponad ${bud(BUDGET)} było ${pct(above(S14, BUDGET))}, teraz ${pct(above(S15, BUDGET))}.`, isError: false, why: `Dobrze: ${fmtInt(countAbove(S14, BUDGET))} z ${fmtInt(N)} w ${l14} i ${fmtInt(countAbove(S15, BUDGET))} z ${fmtInt(N)} w ${l15}.` },
      {
        id: 's4',
        text: `${B15} jest lepszy przy każdym budżecie.`,
        isError: true,
        why: `Błąd: przy budżecie ${bud(BUDGET_HIGH)} ponad budżetem jest ${pct(above(S15, BUDGET_HIGH))} klatek ${g15} zamiast ${pct(above(S14, BUDGET_HIGH))} w ${l14}. Ocena zależy od progu.`,
      },
      { id: 's5', text: `Przy ${pomiarowLoc(N)} te odsetki są niepewne o kilkanaście punktów procentowych.`, isError: false, why: `Dobrze: przy ${pomiarowLoc(N)} jeden stopień schodków to ${fmtInt(100 / N)} punktów procentowych, a cały kształt skacze z próbą (pułapka 1).` },
    ],
    correctReasoning: `${B15} przesunął typową klatkę w górę (mediana ${ms(MED14)} → ${ms(MED15)}) i obciął ogon (${pName(LEVEL)} ${ms(stepQuantile(S14, LEVEL))} → ${ms(stepQuantile(S15, LEVEL))}); średnia się nie ruszyła, bo jedno zrównoważyło drugie. Który build jest lepszy, zależy od budżetu, a wielkość różnic trzeba jeszcze potwierdzić na większej próbie.`,
    hints: [
      'Porównaj nie tylko średnią, ale środek i koniec szeregu obu buildów.',
      `Odczytaj ze schodków, jaki odsetek klatek przekracza budżet ${bud(BUDGET_HIGH)} (${fmtInt(FPS_HIGH)} kl./s) w każdym buildzie.`,
      `Zdanie 2: mediana ${ms(MED14)} → ${ms(MED15)}, ${pName(LEVEL)} ${ms(stepQuantile(S14, LEVEL))} → ${ms(stepQuantile(S15, LEVEL))} — rozkład się zmienił. Zdanie 4: przy ${bud(BUDGET_HIGH)} ponad budżetem ${fmtInt(countAbove(S15, BUDGET_HIGH))} / ${fmtInt(N)} = ${pct(above(S15, BUDGET_HIGH))} klatek ${g15} i ${fmtInt(countAbove(S14, BUDGET_HIGH))} / ${fmtInt(N)} = ${pct(above(S14, BUDGET_HIGH))} klatek ${g14}.`,
    ],
    explanation: `Błędne są zdania 2 i 4. Ta sama średnia ukryła dwie zmiany w przeciwne strony, a „lepszy” zależy od budżetu: przy ${bud(BUDGET)} wygrywa ${b15}, przy ${bud(BUDGET_HIGH)} — ${b14}.`,
    samples: { correct: ['s2', 's4'], wrong: ['s2'] },
  },
];

function bud(x: number): string {
  return msF(x, 1);
}

function ord(k: number): string {
  return `${fmtInt(k)}.`;
}

function pomiarowLoc(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'pomiarze' : 'pomiarach'}`;
}
