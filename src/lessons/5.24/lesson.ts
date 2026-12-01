import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ACCURACY_GOAL, CELL0, CFG0, CFG_SCREEN, CFG_TUNNEL, CFG_ZONE, CUBE, CUBE_SIDE, N, N_BIG, R0, REPS, REPS_BIG, SCREEN, SHARE0, SIZE, TUNNEL_M, V_ARENA, V_CUBE, V_HALF, V_MIN, V_SPAN, X_SPLIT, ZONE_SIDE,
  cellsAnalysis, equalCost, importanceStrefa, makePlan, pairStats, problemOf, ratioHalvesOpt, r5, seUniform, simulate, stepNo, varHalvesOpt,
  varHalvesProp, varPoint, walkers, zoneAt, type Cfg, type Method, type Sim, type SimOpts,
} from './model';
import { CAM_TUNNEL, CAM_ZONE, arenaScene, baseView, panelOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza oraz zliczenia z wylosowanych punktów (pokazane w tekstach i wzorach): trafienia w kulę, w strefę (jednostajnie i ważone), pierwsza para przechodniów [u, czas A, czas B]. */
export interface State { phase: number; hits: number; zoneU: number; zoneW: number; pair: number[] }
const setup = (_env: Env): State => ({ phase: 0, hits: 0, zoneU: 0, zoneW: 0, pair: [] });

// ───────────────────────────── liczby (kotwice z geometrii, bez losowania) ─────────────────────────────

const pr0 = problemOf(CFG0), prS = problemOf(CFG_SCREEN);
const P0 = pr0.truth / V_ARENA, VAR_U = varPoint(pr0), SE_N = seUniform(pr0, N), SE_BIG = seUniform(pr0, N_BIG);
const P_EAST = pr0.half[1].mean, VAR_E = P_EAST * (1 - P_EAST);
const R_OPT = ratioHalvesOpt(pr0);
const PLAN_CELLS = makePlan(pr0, 'komorki', N, CELL0), CELLS = cellsAnalysis(R0, PLAN_CELLS.grid, PLAN_CELLS.k);
const PAIRS = pairStats(), IMP = importanceStrefa(0, SHARE0), ZONE_V = problemOf(CFG_ZONE).truth;
const ACC_RATIO = (2 * SE_N) / ACCURACY_GOAL;
const V2 = V_ARENA * V_ARENA;
/** Ile punktów do dokładności ±1 m³ — z pokazanych (zaokrąglonych) liczb, tak jak liczy czytelnik. */
export const POINTS_NEEDED = Math.round((4 * r5(VAR_U) * V2) / (ACCURACY_GOAL * ACCURACY_GOAL));
const r2 = (x: number): number => Math.round(x * 100) / 100;   // zysk pokazujemy z dwoma miejscami; równoważną liczbę punktów liczymy z pokazanego zysku
const EQ_OPT = equalCost(N, r2(R_OPT)), EQ_CELLS = equalCost(N, r2(CELLS.ratio));

const m3 = (x: number): string => `${fmtFixed(x, 2)} m³`;
const punkty = (n: number): string => fmtCount(n, 'punkt', 'punkty', 'punktów');
const trafilo = (n: number): string => `${verbFor(n, 'trafił', 'trafiły', 'trafiło')} ${fmtCount(n, 'punkt', 'punkty', 'punktów')}`;
const sek = (x: number): string => `${fmtFixed(x, 3)} s`;
const sizeText = SIZE.map((v) => fmtNum(v)).join(' × ');
const T = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });

export const hitsOf = (pts: readonly number[]): number => { let h = 0; for (let i = 3; i < pts.length; i += 4) h += pts[i]; return h; };
const S = (env: Env, cfg: Cfg, method: Method, n: number, opt?: SimOpts): Sim => simulate(env, cfg, method, n, opt);
const BIG: SimOpts = { reps: REPS_BIG, axisN: N };

// ───────────────────────────── parametr kroku 3 ─────────────────────────────

export const WARSTWY: Method[] = ['polowy-prop', 'polowy-opt', 'komorki'];
export const warstwaOf = (env: Env): Method => {
  const v = String(env.params.warstwy);
  return (WARSTWY as string[]).includes(v) ? (v as Method) : 'polowy-opt';
};

// ───────────────────────────── obrazy ─────────────────────────────

const HIST = `Pod Areną: histogram oszacowań z ${fmtInt(REPS)} powtórzeń (przerywana kreska to prawda, gruba pomarańczowa kreska to oszacowanie z narysowanych punktów).`;

function viewOf(s: State, env: Env): SceneSpec {
  const uni = (): Sim => S(env, CFG0, 'jednostajnie', N);
  switch (s.phase) {
    case 0: return arenaScene(baseView({ caption: `Arena z rzeźbą. Kontur to kula efektu (promień ${fmtNum(R0)} m); podłoga ucina jej dolną część.` }));
    case 1: {
      const sim = uni();
      return arenaScene(baseView({ pts: sim.pts, panels: [panelOf(sim, CFG0, N, `jednostajnie, ${fmtInt(N)} punktów`)],
        caption: `Pełne kropki: punkt w kuli, blade kropki: poza nią. ${HIST}` }));
    }
    case 2: {
      const a = uni(), b = S(env, CFG0, 'jednostajnie', N_BIG, BIG);
      return arenaScene(baseView({ pts: b.pts, panels: [panelOf(a, CFG0, N, `${fmtInt(N)} punktów`), panelOf(b, CFG0, N, `${fmtInt(N_BIG)} punktów`)],
        caption: `Na scenie co czwarty z ${fmtInt(N_BIG)} punktów. Oba histogramy mają tę samą oś; prawy liczony z ${fmtInt(REPS_BIG)} powtórzeń.` }));
    }
    case 3: {
      const m = warstwaOf(env), sim = S(env, CFG0, m, N), cap = {
        'polowy-prop': `Płaszczyzna x = ${fmtNum(X_SPLIT)} m dzieli Arenę na połowy; punkty po równo w każdej.`,
        'polowy-opt': `Płaszczyzna x = ${fmtNum(X_SPLIT)} m dzieli Arenę na połowy; wszystkie punkty we wschodniej.`,
        komorki: `Siatka ${fmtInt(PLAN_CELLS.grid[0] * PLAN_CELLS.grid[1] * PLAN_CELLS.grid[2])} komórek, w każdej ${fmtInt(PLAN_CELLS.k)} punktów w losowym miejscu.`,
        jednostajnie: '', pary: '', wazone: '',
      }[m];
      return arenaScene(baseView({ pts: sim.pts, plane: true, cells: m === 'komorki' ? PLAN_CELLS.grid : null,
        panels: [panelOf(uni(), CFG0, N, 'jednostajnie'), panelOf(sim, CFG0, N, m === 'komorki' ? 'komórki z drganiem' : m === 'polowy-opt' ? 'połowy, wszystko na wschodzie' : 'połowy, po równo')],
        caption: `${cap} Lewy histogram: losowanie jednostajne.` }));
    }
    case 4: {
      const a = S(env, CFG_TUNNEL, 'jednostajnie', N), b = S(env, CFG_TUNNEL, 'pary', N);
      return arenaScene(baseView({ cam: CAM_TUNNEL, cfg: CFG_TUNNEL, extra: 'tunel', ball: false, walk: walkers(env),
        panels: [panelOf(a, CFG_TUNNEL, N, `jednostajnie, ${fmtInt(N)} liczb u`), panelOf(b, CFG_TUNNEL, N, `pary, ${fmtInt(N / 2)} liczb u`)],
        caption: 'Paski w Tunelu: pomarańczowy pasek to czas przejścia dla u, przygaszony pasek obok to czas dla 1 − u; kula to średnia pary. Przerywana kreska: prawdziwy średni czas.' }));
    }
    case 5: {
      const a = S(env, CFG_ZONE, 'jednostajnie', N), b = S(env, CFG_ZONE, 'wazone', N);
      return arenaScene(baseView({ cam: CAM_ZONE, cfg: CFG_ZONE, ball: false, cube: CUBE, zone: zoneAt(0), pts: b.pts,
        panels: [panelOf(a, CFG_ZONE, N, 'jednostajnie'), panelOf(b, CFG_ZONE, N, 'ważone')],
        caption: `Pełny kontur: strefa testowa (${fmtNum(ZONE_SIDE ** 3)} m³). Przerywany sześcian: obszar zagęszczonego losowania. Punkty z losowania ważonego.` }));
    }
    default: {
      const a = uni(), n2 = EQ_OPT, b = S(env, CFG0, 'polowy-opt', n2, { axisN: N });
      return arenaScene(baseView({ pts: b.pts, plane: true, panels: [panelOf(a, CFG0, N, `jednostajnie, ${fmtInt(N)} punktów`), panelOf(b, CFG0, N, `wschód, ${punkty(n2)}`)],
        caption: 'Prawy histogram ma podobny rozrzut jak lewy, choć powstał z mniej niż połowy punktów.', overlays: [answerTable] }));
    }
  }
}
const viewCache = new Map<string, SceneSpec>();
const view = (s: State, env: Env): SceneSpec => {
  const key = `${env.seed}|${s.phase}|${warstwaOf(env)}`;
  let v = viewCache.get(key);
  if (!v) {
    if (viewCache.size > 60) viewCache.clear();
    viewCache.set(key, (v = viewOf(s, env)));
  }
  return v;
};

const answerTable: OverlaySpec = {
  kind: 'table', id: 'zastepuje', title: `Ile punktów zastępuje ${fmtInt(N)} jednostajnych`, columns: ['zadanie i sposób', 'ile razy mniej', 'punktów'],
  rows: [
    { header: 'objętość kuli: tylko wschód', cells: [{ text: fmtFixed(R_OPT, 2), strong: true }, { text: fmtInt(EQ_OPT) }] },
    { header: 'objętość kuli: komórki z drganiem', cells: [{ text: fmtFixed(CELLS.ratio, 2), strong: true }, { text: fmtInt(EQ_CELLS) }] },
    { header: 'czas przejścia: pary', cells: [{ text: fmtFixed(PAIRS.ratio, 2), strong: true }, { text: fmtInt(equalCost(N, r2(PAIRS.ratio))) }] },
    { header: 'mała strefa: losowanie ważone', cells: [{ text: fmtFixed(IMP.ratio, 2), strong: true }, { text: fmtInt(equalCost(N, r2(IMP.ratio))) }] },
    { header: 'pole widzenia: tylko półkula ku ekranowi (warstwy)', cells: [{ text: fmtFixed(ratioHalvesOpt(prS), 2), strong: true }, { text: fmtInt(equalCost(N, r2(ratioHalvesOpt(prS)))) }] },
  ],
};

// ───────────────────────────── wzory ─────────────────────────────

const estimateFormula = (first: number, hits: number): LiveFormula => ({
  result: T('oszacowanie objętości', first, fmtFixed(first, 2), 'szacunek'),
  expr: [T('objętość Areny', V_ARENA, fmtInt(V_ARENA)), '×', T('trafienia', hits, fmtInt(hits), 'trafienie'), '/', T('punkty', N, fmtInt(N), 'punkty')],
  note: 'Objętość w m³.',
});
const seFormula: LiveFormula = {
  result: T('błąd standardowy', SE_N, fmtFixed(SE_N, 2), 'oszacowania'),
  expr: [T('objętość Areny', V_ARENA, fmtInt(V_ARENA)), '× √(', T('udział kuli', P0, fmtFixed(P0, 5), 'kula'), '×', T('(1 − udział)', 1 - P0, fmtFixed(1 - P0, 5)), '/', T('punkty', N, fmtInt(N), 'punkty'), ')'],
  note: `Udział ${fmtPct(P0, 2)} znamy tylko z geometrii; w praktyce podstawia się udział trafień z próby. Wynik w m³.`,
};
const varUFormula: LiveFormula = {
  result: T('wariancja jednego punktu', VAR_U, fmtFixed(VAR_U, 5), 'kula'),
  expr: [T('udział kuli', P0, fmtFixed(P0, 5), 'kula'), '×', T('(1 − udział)', 1 - P0, fmtFixed(1 - P0, 5))],
  note: 'Jeden punkt daje 1 (trafił) albo 0 (pudło), więc jego wariancja to udział × (1 − udział).',
};
const ratioFormula = (name: string, varS: number): LiveFormula => ({
  result: T('ile razy mniej punktów', VAR_U / varS, fmtFixed(VAR_U / varS, 2), 'oszacowania'),
  expr: [T('wariancja jednostajnie', VAR_U, fmtFixed(VAR_U, 5)), '/', T(name, varS, fmtFixed(varS, 5))],
  note: 'Wariancja wyniku jest odwrotnie proporcjonalna do liczby punktów, więc tyle samo razy mniej punktów daje ten sam błąd.',
});
const rVarProp = varHalvesProp(pr0), rVarOpt = varHalvesOpt(pr0);

const formulasStep3 = (env: Env): LiveFormula[] => {
  const m = warstwaOf(env), east: LiveFormula = {
    result: T('wariancja jednego punktu na wschodzie', VAR_E, fmtFixed(VAR_E, 5), 'granica'),
    expr: [T('udział kuli na wschodzie', P_EAST, fmtFixed(P_EAST, 5), 'granica'), '×', T('(1 − udział)', 1 - P_EAST, fmtFixed(1 - P_EAST, 5))],
    note: `Na wschodzie (${fmtInt(V_HALF)} m³) kula zajmuje ${fmtPct(P_EAST, 2)}, na zachodzie nic.`,
  };
  if (m === 'komorki') {
    return [varUFormula, {
      result: T('ile razy mniej punktów', CELLS.ratio, fmtFixed(CELLS.ratio, 2), 'komorki'),
      expr: ['(', T('błąd standardowy jednostajnie', CELLS.seUniform, fmtFixed(CELLS.seUniform, 2)), '/', T('błąd standardowy komórek', CELLS.seCells, fmtFixed(CELLS.seCells, 2), 'komorki'), ')²'],
      note: `Rachunek po komórkach: w każdej komórce błąd zależy od tego, jaką część komórki zajmuje kula. Porównanie dla tej samej liczby punktów (${fmtInt(CELLS.used)}). Błędy w m³.`,
    }];
  }
  if (m === 'polowy-prop') {
    return [varUFormula, east, {
      result: T('wariancja po połowach', rVarProp, fmtFixed(rVarProp, 5), 'granica'),
      expr: ['0,5 ×', T('wariancja wschodu', VAR_E, fmtFixed(VAR_E, 5)), '+ 0,5 ×', T('wariancja zachodu', 0, '0')],
      note: 'Połowa punktów trafia na zachód, gdzie nic nie ma do znalezienia, więc zysk jest niewielki.',
    }, ratioFormula('wariancja po połowach', rVarProp)];
  }
  return [varUFormula, east, {
    result: T('wariancja, wszystko na wschodzie', rVarOpt, fmtFixed(rVarOpt, 5), 'granica'),
    expr: ['0,25 ×', T('wariancja wschodu', VAR_E, fmtFixed(VAR_E, 5))],
    note: 'Wschód to połowa Areny, więc jego wynik wchodzi do całości z wagą 0,5, a wariancja z wagą 0,5² = 0,25. Wkład zachodu to zero i znamy go z geometrii.',
  }, ratioFormula('wariancja, wszystko na wschodzie', rVarOpt)];
};

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_POINTS = '5.24-p-punkty';
/** „Trafione” w granicach 25% (rachunek z zaokrągleń), „blisko” do dwóch razy; liniowe skalowanie błędu (12,49 razy więcej) zawsze „daleko”. */
export function pointsVerdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  if (!(guess > 0)) return 'daleko';
  const d = Math.abs(Math.log(guess / POINTS_NEEDED));
  return d <= Math.log(1.25) ? 'trafione' : d <= Math.log(2) ? 'blisko' : 'daleko';
}
const predictPoints: PredictTask = {
  kind: 'predykcja', id: PREDICT_POINTS, title: `ile punktów do ±${fmtInt(ACCURACY_GOAL)} m³`,
  prompt: `${fmtInt(N)} punktów daje dokładność ±${fmtFixed(2 * SE_N, 2)} m³ (dwa błędy standardowe). **Ile punktów jednostajnych trzeba, żeby dokładność wyniosła ±${fmtInt(ACCURACY_GOAL)} m³?** Wpisz liczbę punktów.`,
  input: { type: 'number', min: 0, step: 1000, unit: 'punktów', format: (v) => `${fmtInt(v)} punktów` },
  hints: [
    'Błąd standardowy ma w mianowniku pierwiastek z liczby punktów, a nie samą liczbę punktów.',
    `Dokładność ma spaść ${fmtFixed(ACC_RATIO, 2)} raza. Żeby błąd spadł dwa razy, trzeba cztery razy więcej punktów, żeby spadł trzy razy: dziewięć razy więcej.`,
    `punkty = 4 × wariancja jednego punktu (${fmtFixed(P0, 5)} × ${fmtFixed(1 - P0, 5)} = ${fmtFixed(r5(VAR_U), 5)}) × objętość Areny² / dokładność² = 4 × ${fmtFixed(r5(VAR_U), 5)} × ${fmtInt(V2)} / ${fmtInt(ACCURACY_GOAL ** 2)} = ${fmtInt(POINTS_NEEDED)}`,
  ],
  explanation: 'Dokładność to dwa błędy standardowe, a błąd standardowy maleje jak pierwiastek z liczby punktów, więc liczba punktów rośnie jak kwadrat zysku w dokładności.',
  reveal: (answer) => {
    const g = Number(answer), verdict = pointsVerdict(g), linear = Math.round(N * ACC_RATIO);
    const comment = verdict === 'trafione' ? 'Dobrze: liczba punktów rośnie jak kwadrat zysku w dokładności.'
      : Math.abs(g - linear) <= 0.1 * linear ? `To skalowanie liniowe: ${fmtFixed(ACC_RATIO, 2)} raza dokładniej, więc ${fmtFixed(ACC_RATIO, 2)} raza więcej punktów. Błąd maleje wolniej, jak pierwiastek z liczby punktów: ${fmtFixed(ACC_RATIO, 2)} raza dokładniej kosztuje ${fmtFixed(ACC_RATIO, 2)}² ≈ ${fmtInt(Math.round(ACC_RATIO ** 2))} razy więcej punktów.`
      : `Dokładność ma wzrosnąć ${fmtFixed(ACC_RATIO, 2)} raza, a liczba punktów rośnie jak kwadrat tego zysku: ${fmtFixed(ACC_RATIO, 2)}² ≈ ${fmtInt(Math.round(ACC_RATIO ** 2))} razy więcej niż ${fmtInt(N)}.`;
    return { truthText: `${fmtInt(POINTS_NEEDED)} punktów`, verdict, comment };
  },
  samples: { correct: Math.round(POINTS_NEEDED / 1000) * 1000, wrong: Math.round(N * ACC_RATIO) },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'probkowanie', title: 'Monte Carlo to próbkowanie',
    what: (s, env) => {
      const sim = S(env, CFG0, 'jednostajnie', N), hits = s.hits;
      return `Losujemy ${fmtInt(N)} punktów jednostajnie w Arenie (${sizeText} m, ${fmtInt(V_ARENA)} m³): każde miejsce ma taką samą szansę ([[punkt jednostajnie losowy]]). Pełne pomarańczowe kropki leżą w kuli efektu, blade kropki poza nią; w tym losowaniu ${trafilo(hits)}. To [[metoda Monte Carlo]] (Monte Carlo method) z lekcji 2.12: objętość = objętość Areny × trafienia / punkty = ${fmtInt(V_ARENA)} × ${fmtInt(hits)} / ${fmtInt(N)} = ${m3(sim.first)}.\n\nTo [[oszacowanie]] z próby, więc ma błąd losowy jak każdy wynik z próby. Histogram pod Areną zbiera oszacowania z ${fmtInt(REPS)} powtórzeń całego losowania. Przerywana kreska to prawdziwa objętość ${m3(pr0.truth)}, którą znamy tylko dlatego, że kulę da się policzyć wzorem. Rozrzut oszacowań to [[błąd standardowy]]: w tym losowaniu wyszedł ${m3(sim.spread)}, a wzór daje ${m3(SE_N)}.`;
    },
    why: `Skoro oszacowanie ma błąd standardowy, działają na nie wszystkie narzędzia z części 5: dokładność, liczba potrzebnych punktów, sposoby losowania. W kroku ${stepNo('dluzej')} sprawdzamy, ile kosztuje poprawa dokładności samym dokładaniem punktów.`,
    formulas: (s, env) => [estimateFormula(S(env, CFG0, 'jednostajnie', N).first, s.hits), seFormula],
    apply: (s, env) => ({ ...s, phase: 1, hits: hitsOf(S(env, CFG0, 'jednostajnie', N).pts) }),
  },
  {
    id: 'dluzej', title: 'Losować dłużej?', predict: predictPoints,
    what: (_s, env) => {
      const a = S(env, CFG0, 'jednostajnie', N), b = S(env, CFG0, 'jednostajnie', N_BIG, BIG);
      return `Losujemy ${fmtNum(N_BIG / N)} razy więcej punktów: ${fmtInt(N_BIG)} zamiast ${fmtInt(N)}. Rozrzut oszacowań w tym losowaniu spadł z ${m3(a.spread)} do ${m3(b.spread)} (wzór: ${m3(SE_N)} i ${m3(SE_BIG)}). Czterokrotnie więcej punktów zmniejsza błąd standardowy tylko dwukrotnie, bo liczba punktów stoi w nim pod pierwiastkiem.\n\n[[dokładność oszacowania|Dokładność]] ±${fmtInt(ACCURACY_GOAL)} m³ to dwa błędy standardowe, czyli błąd standardowy ${fmtFixed(ACCURACY_GOAL / 2, 1)} m³. To ${fmtFixed(ACC_RATIO, 2)} raza mniej niż przy ${fmtInt(N)} punktach, więc punktów trzeba ${fmtFixed(ACC_RATIO, 2)}² ≈ ${fmtInt(Math.round(ACC_RATIO ** 2))} razy więcej: ok. ${fmtInt(Math.round(POINTS_NEEDED / 1000) * 1000)}.`;
    },
    why: `Samo dokładanie punktów jest drogie: dokładność rośnie ${fmtFixed(ACC_RATIO, 2)} raza, a koszt ${fmtInt(Math.round(ACC_RATIO ** 2))} razy. Zamiast płacić więcej, zmniejszymy rozrzut przy tej samej liczbie punktów. Kroki ${stepNo('warstwy')}–${stepNo('wazone')} pokazują trzy sposoby.`,
    formulas: () => [
      { result: T('błąd standardowy, którego chcemy', ACCURACY_GOAL / 2, fmtFixed(ACCURACY_GOAL / 2, 1)), expr: [T('dokładność', ACCURACY_GOAL, fmtInt(ACCURACY_GOAL)), '/ 2'], note: 'Dokładność to dwa błędy standardowe. Wynik w m³.' },
      {
        result: T(`punkty do dokładności ±${fmtInt(ACCURACY_GOAL)} m³`, POINTS_NEEDED, fmtInt(POINTS_NEEDED), 'punkty'),
        expr: ['4 ×', T('wariancja jednego punktu', r5(VAR_U), fmtFixed(r5(VAR_U), 5)), '×', T('objętość Areny²', V2, fmtInt(V2)), '/', T('dokładność²', ACCURACY_GOAL ** 2, fmtInt(ACCURACY_GOAL ** 2))],
        note: `Wariancja jednego punktu = udział kuli × (1 − udział) = ${fmtFixed(P0, 5)} × ${fmtFixed(1 - P0, 5)} = ${fmtFixed(r5(VAR_U), 5)}: ten sam iloczyn, który w kroku ${stepNo('probkowanie')} stoi pod pierwiastkiem. Wzór to „błąd standardowy = … / √punkty” rozwiązany względem liczby punktów.`,
      },
    ],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'warstwy', title: 'Warstwy', controls: ['warstwy'],
    what: (_s, env) => {
      const m = warstwaOf(env), sim = S(env, CFG0, m, N), uni = S(env, CFG0, 'jednostajnie', N);
      const how = m === 'komorki'
        ? `Arenę dzielimy na ${fmtCount(PLAN_CELLS.grid[0] * PLAN_CELLS.grid[1] * PLAN_CELLS.grid[2], 'komórkę', 'komórki', 'komórek')} ${fmtNum(CELL0)} × ${fmtNum(CELL0)} × ${fmtNum(CELL0)} m i w każdej losujemy ${punkty(PLAN_CELLS.k)} w losowym miejscu ([[warstwowo z drganiem]]), razem ${punkty(CELLS.used)}. Nigdzie nie powstaje pusta dziura ani gęsta kępa.`
        : m === 'polowy-prop'
          ? `Po ${fmtInt(N / 2)} punktów w każdej połowie ([[przydział proporcjonalny]]). Zachód nie zawiera kuli wcale, więc jego punkty dają same zera i są stracone.`
          : `Wszystkie ${fmtInt(N)} punktów losujemy we wschodniej połowie ([[przydział optymalny]]). Zachód nie zawiera kuli i nie ma w nim zmienności, więc jego wkład (zero) znamy z geometrii.`;
      return `Płaszczyzna x = ${fmtNum(X_SPLIT)} m dzieli Arenę na dwie połowy po ${fmtInt(V_HALF)} m³; każda to [[warstwa]] z lekcji 5.7 i 5.17. Zachodnia nie zawiera kuli — wiemy to z geometrii; we wschodniej kula zajmuje ${fmtPct(P_EAST, 2)} objętości. Sposób zmieniasz w polu „Sposób warstw”. ${how}\n\nTo pierwszy ze sposobów na [[zmniejszanie rozrzutu]] (variance reduction): inaczej rozdzielamy te same punkty, żeby przy tej samej liczbie losowań błąd był mniejszy. Porównujemy [[wariancja|wariancję]] oszacowania (kwadrat błędu standardowego). Rozrzut z ${fmtInt(REPS)} powtórzeń: ${m3(sim.spread)} wobec ${m3(uni.spread)} przy losowaniu jednostajnym.`;
    },
    why: 'Tam, gdzie wynik jest znany albo stały, losowanie nic nie wnosi. Warstwy oddają ten zmarnowany wysiłek tam, gdzie wynik się zmienia. Dwa następne sposoby nie dzielą Areny na części, tylko zmieniają, jak punkty się parują i jak gęsto leżą.',
    formulas: (_s, env) => formulasStep3(env),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'pary', title: 'Pary przeciwstawne',
    what: (s, env) => {
      const [u, tA, tB] = s.pair, a = S(env, CFG_TUNNEL, 'jednostajnie', N), b = S(env, CFG_TUNNEL, 'pary', N);
      return `Przechodzień pokonuje Tunel (${fmtInt(TUNNEL_M)} m) z losową prędkością ${fmtNum(V_MIN)} + ${fmtNum(V_SPAN)} × u metra na sekundę, gdzie u to losowa liczba od 0 do 1. Czas przejścia = ${fmtInt(TUNNEL_M)} / prędkość. Jednostajnie losujemy ${fmtInt(N)} liczb u. [[Pary przeciwstawne]] (antithetic variates): losujemy ${fmtInt(N / 2)} liczb u i każdej używamy dwa razy, jako u i 1 − u, czyli szybkiego i wolnego przechodnia.\n\nPrzykład z tego losowania: u = ${fmtFixed(u, 2)} daje czas ${sek(tA)}, a 1 − u = ${fmtFixed(1 - u, 2)} daje ${sek(tB)}; średnia pary to ${sek((tA + tB) / 2)}, a prawdziwy średni czas ${sek(PAIRS.truth)}. Czasy w parze są ujemnie skorelowane (korelacja ${fmtFixed(PAIRS.rho, 2)}): gdy jeden jest za długi, drugi za krótki. Rozrzut z ${fmtInt(REPS)} powtórzeń: ${sek(b.spread)} dla par wobec ${sek(a.spread)} przy losowaniu jednostajnym.`;
    },
    why: `Gdy wynik rośnie albo maleje razem z losowaną liczbą (tu: im większe u, tym krótszy czas), błędy w parze się znoszą. Przy zależności, która nie jest monotoniczna, para mogłaby nawet pogorszyć wynik. W kroku ${stepNo('wazone')} wracamy do Areny z innym kłopotem: szukana strefa jest bardzo mała.`,
    formulas: (s) => {
      const [, tA, tB] = s.pair, ln = Math.log((V_MIN + V_SPAN) / V_MIN);
      return [
        {
          result: T('prawdziwy średni czas', PAIRS.truth, fmtFixed(PAIRS.truth, 3), 'prawda'),
          expr: [`${fmtInt(TUNNEL_M)} ×`, T(`logarytm naturalny z ${fmtNum(V_MIN + V_SPAN)}`, ln, fmtFixed(ln, 5)), `/ ${fmtNum(V_SPAN)}`],
          note: 'Logarytm naturalny (przycisk ln w kalkulatorze) wychodzi z uśrednienia czasu po wszystkich u. Wynik w sekundach.',
        },
        {
          result: T('średnia pary', (tA + tB) / 2, fmtFixed((tA + tB) / 2, 3), 'para'),
          expr: ['(', T('czas dla u', tA, fmtFixed(tA, 3), 'przechodzien'), '+', T('czas dla 1 − u', tB, fmtFixed(tB, 3), 'przechodzien'), ') / 2'],
          note: 'Pierwsza para z tego losowania. Czasy w sekundach.',
        },
        {
          result: T('ile razy mniej losowań', PAIRS.ratio, fmtFixed(PAIRS.ratio, 2), 'oszacowania'),
          expr: ['1 / (1 + (', T('korelacja w parze', PAIRS.rho, fmtFixed(PAIRS.rho, 6)), '))'],
          note: 'Przy tej samej liczbie losowań wariancja średniej z par to wariancja zwykłej średniej × (1 + korelacja).',
        },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 4, pair: walkers(env).slice(0, 3) }),
  },
  {
    id: 'wazone', title: 'Losowanie ważone',
    what: (s) => {
      const hu = s.zoneU, hw = s.zoneW;
      return `Strefa testowa to sześcian ${fmtNum(ZONE_SIDE)} × ${fmtNum(ZONE_SIDE)} × ${fmtNum(ZONE_SIDE)} m, czyli ${fmtNum(ZONE_V)} m³ (${fmtPct(ZONE_V / V_ARENA, 3)} Areny). Przy losowaniu jednostajnym oczekujemy w niej ${fmtFixed(N * ZONE_V / V_ARENA, 2)} punktu na ${fmtInt(N)}: w tym losowaniu ${trafilo(hu)}, więc wynik zmienia się skokami co ${m3(V_ARENA / N)}.\n\n[[Losowanie ważone]] (importance sampling): połowę punktów losujemy w sześcianie ${fmtNum(CUBE_SIDE)} × ${fmtNum(CUBE_SIDE)} × ${fmtNum(CUBE_SIDE)} m wokół strefy (przerywany), połowę w całej Arenie. W tym losowaniu ${trafilo(hw)}. W sześcianie losujemy ${fmtFixed(IMP.densIn, 2)} raza gęściej niż jednostajnie, więc każde trafienie liczymy z [[waga|wagą]] = gęstość docelowa / gęstość losowania = 1 / ${fmtFixed(IMP.densIn, 2)} = ${fmtFixed(IMP.wIn, 4)}. To „1 / szansa” z lekcji 5.9 ([[szansa wylosowania]]): rzadziej losowane miejsca liczą się za więcej, częściej losowane za mniej.`;
    },
    why: 'Losujemy gęściej tam, gdzie leży odpowiedź, i odwracamy to wagami, tak jak przy [[nadpróbkowanie|nadpróbkowaniu]] w lekcji 5.10. Warunek: gęstość losowania nie może być zerowa tam, gdzie wynik może być niezerowy (zobacz pułapkę „Losowanie ważone bez pokrycia”).',
    formulas: (s) => {
      const hu = s.zoneU, hw = s.zoneW, w = Math.round(IMP.wIn * 1e4) / 1e4;
      const estU = (V_ARENA * hu) / N, estW = (V_ARENA * hw * w) / N;
      return [
        { result: T('oszacowanie jednostajne', estU, fmtFixed(estU, 2)), expr: [T('objętość Areny', V_ARENA, fmtInt(V_ARENA)), '×', T('trafienia', hu, fmtInt(hu)), '/', T('punkty', N, fmtInt(N))], note: 'Wynik w m³.' },
        { result: T('gęstość losowania w sześcianie', IMP.densIn, fmtFixed(IMP.densIn, 2), 'szescian'), expr: [T('udział punktów w całej Arenie', 1 - SHARE0, fmtNum(1 - SHARE0)), '+', T('udział w sześcianie', SHARE0, fmtNum(SHARE0), 'szescian'), '×', T('objętość Areny', V_ARENA, fmtInt(V_ARENA)), '/', T('objętość sześcianu', V_CUBE, fmtInt(V_CUBE), 'szescian')], note: 'Gęstość mierzona względem losowania jednostajnego (tam wynosi 1).' },
        { result: T('waga trafienia w sześcianie', IMP.wIn, fmtFixed(IMP.wIn, 4), 'strefa'), expr: ['1 /', T('gęstość losowania', IMP.densIn, fmtFixed(IMP.densIn, 2), 'szescian')], note: 'Cała strefa leży w sześcianie, więc każde trafienie dostaje tę samą wagę.' },
        { result: T('oszacowanie ważone', estW, fmtFixed(estW, 2), 'szacunek'), expr: [T('objętość Areny', V_ARENA, fmtInt(V_ARENA)), '×', T('trafienia', hw, fmtInt(hw), 'trafienie'), '×', T('waga', w, fmtFixed(w, 4)), '/', T('punkty', N, fmtInt(N), 'punkty')], note: 'Wynik w m³.' },
        { result: T('ile razy mniej punktów', IMP.ratio, fmtFixed(IMP.ratio, 2), 'oszacowania'), expr: ['(', T('odchylenie jednego punktu, jednostajnie', IMP.sdUniform, fmtFixed(IMP.sdUniform, 2)), '/', T('odchylenie jednego punktu, ważone', IMP.sdOne, fmtFixed(IMP.sdOne, 2)), ')²'], note: 'Wariancja = kwadrat odchylenia wyniku jednego punktu. Odchylenia w m³.' },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 5, zoneU: hitsOf(S(env, CFG_ZONE, 'jednostajnie', N).pts), zoneW: hitsOf(S(env, CFG_ZONE, 'wazone', N).pts) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (_s, env) => {
      const a = S(env, CFG0, 'jednostajnie', N), b = S(env, CFG0, 'polowy-opt', EQ_OPT, { axisN: N });
      return `Zasięg efektu obejmuje ${m3(pr0.truth)} Areny (${fmtPct(P0, 2)}). Ten sam błąd co ${fmtInt(N)} punktów jednostajnych ${verbFor(EQ_OPT, 'daje', 'dają', 'daje')} ok. ${punkty(EQ_OPT)} tylko we wschodniej połowie (${fmtInt(N)} / ${fmtFixed(R_OPT, 2)} = ${fmtInt(EQ_OPT)}) albo ok. ${punkty(EQ_CELLS)} w komórkach z drganiem (${fmtInt(N)} / ${fmtFixed(CELLS.ratio, 2)} = ${fmtInt(EQ_CELLS)}). W tym losowaniu rozrzut z ${fmtInt(REPS)} powtórzeń wyszedł ${m3(b.spread)} dla ${fmtInt(EQ_OPT)} punktów na wschodzie wobec ${m3(a.spread)} dla ${fmtInt(N)} jednostajnych.\n\nTymi samymi sposobami liczymy pole widzenia ekranu ${fmtNum(SCREEN.w)} × ${fmtNum(SCREEN.h)} m z odległości ${fmtNum(SCREEN.d)} m: zajmuje ${fmtPct(prS.truth / 100, 2)} wszystkich kierunków; losowanie tylko w półkuli zwróconej ku ekranowi (warstwy) daje tu ${fmtFixed(ratioHalvesOpt(prS), 2)} raza mniej losowań. Tabela pokazuje, ile punktów jednostajnych zastępuje każdy sposób.`;
    },
    why: 'To przepis na każdą symulację w pracy: najpierw zapytaj, czego nie trzeba losować (warstwy), potem czy wynik zmienia się monotonicznie z losowaną liczbą (pary), na końcu czy odpowiedź leży w małym obszarze (losowanie ważone). Dokładanie punktów zostaje na koniec.',
    formulas: () => [
      { result: T('punkty na wschodzie', EQ_OPT, fmtInt(EQ_OPT), 'punkty'), expr: [T('punkty jednostajne', N, fmtInt(N)), '/', T('ile razy mniej', R_OPT, fmtFixed(R_OPT, 2), 'oszacowania')] },
      { result: T('punkty w komórkach', EQ_CELLS, fmtInt(EQ_CELLS), 'punkty'), expr: [T('punkty jednostajne', N, fmtInt(N)), '/', T('ile razy mniej', CELLS.ratio, fmtFixed(CELLS.ratio, 2), 'komorki')] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.24', title: 'Jak policzyć losowaniem dokładniej, a taniej?', part: 5, level: 'pogłębienie', requires: ['2.12', '5.7'], defaultSeed: 7,
  question: `Zespół efektów chce wiedzieć, jaką objętość Areny obejmuje zasięg efektu cząsteczkowego rzeźby: kula o promieniu ${fmtNum(R0)} m wokół rzeźby, której dolną część ucina podłoga. Liczymy to losowaniem punktów ([[metoda Monte Carlo]] z lekcji 2.12): ${fmtInt(N)} punktów daje wynik ±${fmtFixed(2 * SE_N, 2)} m³. Tę samą metodę zespół stosuje też do pola widzenia ekranu i średniego czasu przejścia przez Tunel. Jak uzyskać tę samą [[dokładność oszacowania|dokładność]] z wielokrotnie mniejszej liczby punktów i ile razy mniej ich potrzeba po warstwowaniu?`,
  params: [{ id: 'warstwy', label: 'Sposób warstw', help: `Jak rozdzielić punkty między warstwy w kroku ${stepNo('warstwy')}.`, kind: 'choice', default: 'polowy-opt', options: [
    { value: 'polowy-prop', label: 'połowy, punkty po równo' }, { value: 'polowy-opt', label: 'połowy, wszystko na wschodzie' }, { value: 'komorki', label: 'komórki z drganiem' }] }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
