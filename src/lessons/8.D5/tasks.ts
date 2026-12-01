/**
 * Lekcja 8.D5 — zadania: (1) różnica efektów ręcznie (stałe 1), (2) znajdź błąd w notatce (stałe 2), (3) złam założenie —
 * ta sama różnica w ms staje się „istotną interakcją” przy dużej liczbie sesji (stałe 3), (4) wyrównaj efekty na scenie.
 * Liczby liczone z tych samych funkcji co w krokach.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct, fmtList, verbFor } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { Env, ManipulationTask, Readout, Task } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { makeResult } from '../../stats/htest';
import { ALPHA, BUILDS, EFFECTS, HW_NAMES, N_CELL, PROP_FACTOR, PROP_SESSIONS, SD_CELL, analyse, domainOf, drawCells, meansOf, STREAM_SANDBOX } from './model';
import { POSE_FULL, VIEWS, flatSurface, pEq } from './scene';
import { propAnalyses, propScene } from './traps';

const CAM = flatCamera(16, 12, [0, 0, 0]);
const AREA = SCENE_AREA.zadania;

// ───────────────────────────── stałe 1: różnica efektów ręcznie ─────────────────────────────

const Z1 = { old: [25.0, 16.0], new: [22.6, 15.6] };
const z1Eff = [Z1.new[0] - Z1.old[0], Z1.new[1] - Z1.old[1]];
const z1Diff = z1Eff[0] - z1Eff[1];
const z1Sum = z1Eff[0] + z1Eff[1];
const z1Mean = z1Sum / 2;
const f1 = (v: number): string => fmtFixed(v, 1);

/** Miejscownik nazwy klasy: „słaby” → „słabym” (na słabym sprzęcie). */
const hwLoc = (name: string): string => name.replace(/y$/, 'ym').replace(/i$/, 'im');

const byHand = byHandTask({
  id: '8.D5-z1',
  title: 'Różnica efektów buildu między klasami',
  prompt: `Efekt buildu w klasie = średnia buildu ${BUILDS[1]} − średnia buildu ${BUILDS[0]} w tej klasie. Build ${BUILDS[0]}: sprzęt ${HW_NAMES[0]} ${f1(Z1.old[0])} ms, sprzęt ${HW_NAMES[2]} ${f1(Z1.old[1])} ms. Build ${BUILDS[1]}: sprzęt ${HW_NAMES[0]} ${f1(Z1.new[0])} ms, sprzęt ${HW_NAMES[2]} ${f1(Z1.new[1])} ms. Ile wynosi efekt buildu na ${hwLoc(HW_NAMES[0])} sprzęcie **minus** efekt buildu na ${hwLoc(HW_NAMES[2])} sprzęcie (w ms)?`,
  result: makeResult({ test: 'diff-of-effects', name: 'różnica efektów buildu między klasami', statistic: z1Diff, statisticName: 'różnica efektów', pValue: NaN }),
  digits: 1,
  tolerance: 0.05,
  unit: 'ms',
  solution: [
    `efekt, sprzęt ${HW_NAMES[0]} = ${f1(Z1.new[0])} − ${f1(Z1.old[0])} = ${f1(z1Eff[0])} ms`,
    `efekt, sprzęt ${HW_NAMES[2]} = ${f1(Z1.new[1])} − ${f1(Z1.old[1])} = ${f1(z1Eff[1])} ms`,
    `różnica efektów = ${f1(z1Eff[0])} − (${f1(z1Eff[1])}) = ${f1(z1Eff[0])} + ${f1(Math.abs(z1Eff[1]))} = ${f1(z1Diff)} ms`,
  ],
  mistakes: [
    { value: z1Sum, message: 'To suma obu efektów. Pytanie dotyczy różnicy: o ile efekt w jednej klasie różni się od efektu w drugiej.' },
    { value: z1Mean, message: 'To średnia z obu efektów, czyli efekt główny. Pytanie dotyczy różnicy efektów między klasami.' },
    { value: -z1Diff, message: 'Wielkość się zgadza, ale kierunek jest odwrócony: pytanie brzmi „efekt na słabym minus efekt na mocnym”, nie odwrotnie.' },
  ],
  hints: [
    'Policz efekt buildu osobno w każdej z dwóch klas.',
    `Efekty w klasach wychodzą ${f1(z1Eff[0])} i ${f1(z1Eff[1])} ms.`,
    `różnica efektów = ${f1(z1Eff[0])} − (${f1(z1Eff[1])}) = ${f1(z1Diff)} ms`,
  ],
  explanation: `Na ${hwLoc(HW_NAMES[0])} sprzęcie build skraca klatkę o ${f1(Math.abs(z1Diff))} ms bardziej niż na ${hwLoc(HW_NAMES[2])}. Dokładnie to mierzy interakcja czynników: gdyby efekty były równe, różnica wyniosłaby 0, a profile byłyby równoległe.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_ZONES = 6;
const E_N = 30;
const E_F = 5.8;
const E_MAIN = -0.9;
const E_MAIN_P = 0.01;
const E_P = fSf(E_F, E_ZONES - 1, E_ZONES * 2 * (E_N - 1));
const E_TUNNEL = 3;
const E_ARENA = 90;

const findError = findErrorTask({
  id: '8.D5-z2',
  context: 'Notatka analityka po porównaniu buildów w strefach Stacji.',
  segments: [
    { text: `Build × strefa: ${fmtCount(E_ZONES, 'strefa', 'strefy', 'stref')} × ${fmtInt(BUILDS.length)} buildy, średnio po ${fmtCount(E_N, 'sesja', 'sesje', 'sesji')} w komórce.`, isError: false, why: 'Dobrze: dwa czynniki naraz, więc analiza wariancji dwuczynnikowa jest tu właściwym narzędziem.' },
    { text: `Interakcja F = ${fmtFixed(E_F, 1)}, p ${fmtP(E_P).startsWith('<') ? fmtP(E_P) : `= ${fmtP(E_P)}`}; efekt główny buildu ${fmtFixed(E_MAIN, 1)} ms, p = ${fmtP(E_MAIN_P)}.`, isError: false, why: 'Dobrze: to rzetelne przepisanie wyników tabeli analizy wariancji, bez wniosków ponad dane.' },
    { text: `Wniosek: build skraca klatkę o ${fmtFixed(Math.abs(E_MAIN), 1)} ms w każdej strefie.`, isError: true, why: 'Przy istotnej interakcji efekt główny jest średnią z różnych efektów i nie opisuje stref. Trzeba podać efekty w strefach osobno, z przedziałami.' },
    { text: `W Tunelu ${verbFor(E_TUNNEL, 'była', 'były', 'było')} ${fmtCount(E_TUNNEL, 'sesja', 'sesje', 'sesji')}, w Arenie ${fmtInt(E_ARENA)} — liczę jak dla równych komórek.`, isError: true, why: 'Przy bardzo nierównych komórkach efekt główny zależy od wag: strefa z dużą liczbą sesji ciągnie średnią, a rachunek dla równych komórek przestaje być prawdziwy; to temat regresji (zob. 9.6).' },
  ],
  correctReasoning: 'Przy istotnej interakcji efekt główny nie opisuje żadnej strefy: podajemy efekty w strefach osobno. Przy bardzo nierównych liczebnościach komórek nie wolno też liczyć jak dla równych.',
  hints: ['Co znaczy istotna interakcja dla efektu głównego?', 'Jak liczebności komórek wpływają na średnie brzegowe?', 'Błędny jest wniosek o każdej strefie oraz rachunek „jak dla równych komórek”.'],
  explanation: 'Dwa typowe skróty: czytanie efektu głównego jak efektu dla każdej grupy i liczenie bez zważenia na nierówne liczebności komórek.',
});

// ───────────────────────────── stałe 3: ta sama różnica, więcej sesji ─────────────────────────────

const sigN = PROP_SESSIONS.filter((n) => propAnalyses(n).ms.p.inter < ALPHA);
const Z3_ANSWER = Math.min(...sigN);
const Z3_BELOW = Math.max(...PROP_SESSIONS.filter((n) => n < Z3_ANSWER));
const propEffects = propAnalyses(PROP_SESSIONS[0]).ms.effect;
const gap = Math.max(...propEffects) - Math.min(...propEffects);

interface PropState {
  n: number;
  log: boolean;
}

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.D5-z3',
  title: 'Interakcja, której nie ma w procentach',
  prompt: `Build ${BUILDS[1]} skraca klatkę o ${fmtPct(1 - PROP_FACTOR)} w każdej klasie sprzętu, więc w procentach efekt jest wszędzie ten sam (odchylenie sesji ${fmtFixed(SD_CELL, 1)} ms w każdej komórce). Suwakiem „sesji w komórce” znajdź **najmniejszą** liczbę sesji, przy której analiza w ms ogłasza istotną interakcję czynników (p poniżej ${fmtPct(ALPHA)}). Skala zostaje „ms”.`,
  hints: [
    `W ms efekty buildu w klasach różnią się nawet o ok. ${fmtFixed(gap, 1)} ms, choć w procentach są równe.`,
    'Więcej sesji to mniejszy szum średnich komórek, więc ta sama różnica efektów łatwiej wychodzi poza szum.',
    `Przejście leży między ${fmtInt(Z3_BELOW)} a ${fmtInt(Z3_ANSWER)} sesjami w komórce.`,
  ],
  explanation: `W procentach build działa wszędzie tak samo, więc na logarytmach interakcji nie ma przy żadnej liczbie sesji. W ms te same procenty to różne efekty, a więcej sesji zmniejsza szum średnich: F rośnie wprost proporcjonalnie do liczby sesji w komórce, aż przekroczy granicę (tu przy ${fmtInt(Z3_ANSWER)} sesjach). „Istotna interakcja” opisuje więc także skalę, w której mierzymy.`,
  samples: { correct: { sesji: Z3_ANSWER, log: false }, wrong: { sesji: PROP_SESSIONS[0], log: false } },
  demo: {
    intro: `Świat „−${fmtPct(1 - PROP_FACTOR)} wszędzie”. Ustawiaj liczbę sesji w komórce; przełącznik skali osi pokazuje, jak wygląda ten sam świat w procentach.`,
    params: [
      { id: 'sesji', label: 'sesji w komórce', kind: 'slider', default: PROP_SESSIONS[0], values: PROP_SESSIONS, format: (v) => fmtInt(v) },
      { id: 'log', label: 'skala: logarytm (procenty)', kind: 'toggle', default: false },
    ],
    init: (env): PropState => ({ n: Number(env.params.sesji), log: env.params.log === true }),
    view: (s: PropState, env) => ({ camera: CAM, actors: propScene(s.n, s.log, env.seed, CAM, AREA), caption: s.log ? 'Oś logarytmiczna: profile są równoległe.' : 'Oś w ms: profile nierównoległe, ale czy bardziej niż szum?' }),
    readouts: (s: PropState, env): Readout[] => {
      const { ms, lg } = propAnalyses(s.n, env.seed);
      return [
        { label: 'interakcja w ms: F', text: fmtFixed(ms.F.inter, 2), value: ms.F.inter, strong: true },
        { label: 'interakcja w ms: wartość p', text: fmtP(ms.p.inter), strong: true },
        { label: 'interakcja na logarytmach: F', text: fmtFixed(lg.F.inter, 2), value: lg.F.inter },
      ];
    },
  },
  check: (state: unknown, env: Env) => {
    const s = state as PropState;
    const { ms, lg } = propAnalyses(s.n, env.seed);
    const head = `Przy ${fmtInt(s.n)} sesjach w komórce`;
    if (s.log) return { ok: false, status: `${head} na logarytmach F interakcji wynosi ${fmtFixed(lg.F.inter, 2)} (${pEq(lg.p.inter)}): w procentach interakcji nie ma. Wróć do skali „ms”, żeby szukać.` };
    const line = `${head}: F = ${fmtFixed(ms.F.inter, 2)}, ${pEq(ms.p.inter)}`;
    if (ms.p.inter >= ALPHA) return { ok: false, status: `${line} — interakcja jeszcze nieistotna.` };
    if (s.n === Z3_ANSWER) return { ok: true, status: `${line} — istotna i to najmniejsza taka liczba sesji.` };
    return { ok: false, status: `${line} — istotna, ale mniejsza liczba sesji też to daje.` };
  },
};

// ───────────────────────────── zadanie 4: wyrównaj efekty ─────────────────────────────

const TARGET = EFFECTS.reduce((a, b) => a + b, 0) / EFFECTS.length;
const TOL = 0.1;
const effectParam = (id: string, name: string, def: number) => ({ id, label: `efekt buildu, sprzęt ${name} (ms)`, kind: 'slider' as const, default: def, min: -5, max: 2, step: 0.1, format: (v: number) => fmtFixed(v, 1) });

interface EqualState {
  effects: number[];
  F: number;
  p: number;
  cells: ReturnType<typeof drawCells>;
}

const equalize: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.D5-z4',
  title: 'Równoległe profile',
  prompt: `Ustaw efekt buildu w trzech klasach tak, żeby profile były równoległe, a efekt główny buildu wynosił ${fmtFixed(TARGET, 2)} ms (każdy z trzech efektów w granicach ±${fmtFixed(TOL, 1)} ms od tej wartości).`,
  hints: [
    'Profile są równoległe, gdy odstęp między nimi jest taki sam nad każdą klasą.',
    'Efekt główny to średnia z trzech efektów w klasach.',
    `Ustaw wszystkie trzy efekty na ${fmtFixed(TARGET, 1)} ms: średnia z trzech takich samych liczb to ta sama liczba.`,
  ],
  explanation: 'Równoległe profile to ten sam efekt w każdej klasie, a wtedy efekt główny jest po prostu tym wspólnym efektem. Reszty interakcji i F interakcji są wtedy bliskie zeru, a powierzchnia jest równoległą kopią.',
  samples: { correct: { efSlaby: -1.3, efSredni: -1.3, efMocny: -1.3 }, wrong: { efSlaby: EFFECTS[0], efSredni: EFFECTS[1], efMocny: EFFECTS[2] } },
  demo: {
    intro: `Dane jak w krokach (${fmtInt(N_CELL)} sesji w komórce, rozrzut ${fmtFixed(SD_CELL, 1)} ms); ruszaj tylko efekty buildu w klasach.`,
    params: [effectParam('efSlaby', HW_NAMES[0], EFFECTS[0]), effectParam('efSredni', HW_NAMES[1], EFFECTS[1]), effectParam('efMocny', HW_NAMES[2], EFFECTS[2])],
    init: (env): EqualState => {
      const effects = [Number(env.params.efSlaby), Number(env.params.efSredni), Number(env.params.efMocny)];
      const cells = drawCells(env.rng(STREAM_SANDBOX), { means: meansOf(effects), n: N_CELL, sd: SD_CELL, exact: true });
      const a = analyse(cells);
      return { effects, F: a.F.inter, p: a.p.inter, cells };
    },
    view: (s: EqualState) => {
      const a = analyse(s.cells);
      const pose = { ...VIEWS.bok, ...POSE_FULL, bars: 0.3, sessions: 0.6, steps: 0, summary: `interakcja: F = ${fmtFixed(s.F, 2)}, ${pEq(s.p)}` };
      return { camera: CAM, actors: flatSurface({ cells: s.cells, an: a, pose, domain: domainOf(s.cells) }, CAM, AREA), caption: 'Równoległe profile: stały odstęp nad każdą klasą.' };
    },
    readouts: (s: EqualState): Readout[] => {
      const main = s.effects.reduce((a, b) => a + b, 0) / s.effects.length;
      return [
        { label: 'efekt główny buildu', text: `${fmtFixed(main, 2)} ms`, value: main, strong: true },
        { label: 'interakcja czynników: F', text: fmtFixed(s.F, 2), value: s.F },
      ];
    },
  },
  check: (state: unknown) => {
    const s = state as EqualState;
    const off = HW_NAMES.filter((_, k) => Math.abs(s.effects[k] - TARGET) > TOL + 1e-9);
    const tail = `F interakcji = ${fmtFixed(s.F, 2)}`;
    if (off.length === 0) return { ok: true, status: `Wszystkie trzy efekty w granicach ±${fmtFixed(TOL, 1)} ms od ${fmtFixed(TARGET, 2)} ms; ${tail}, profile prawie równoległe.` };
    return { ok: false, status: `Poza granicami: ${fmtList(off.map((n) => `sprzęt ${n}`))}; ${tail}.` };
  },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [equalize];
export const TASK_ORDER = ['8.D5-z1', '8.D5-z2', '8.D5-z3', '8.D5-z4'];
