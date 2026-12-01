/**
 * Lekcja 7.5 — Wielkość efektu. Stan, kroki, widok.
 * Raporty A i B, awarie i próg to stałe z dzwonu; kroki 2–3 rysują 40 + 40 sesji z 7.1 (żywe, ziarno domyślne 7.1).
 */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  COMMON_P0,
  CRASH_AFTER,
  CRASH_BEFORE,
  DEFAULT_SEED_75,
  DIFF_A,
  DIFF_B,
  MEAN_BEFORE,
  N_A,
  N_B,
  N_CLEAR,
  PAIRS_SHOWN,
  RARE_P0,
  RR_FIXED,
  SD,
  THRESH_MS,
  THRESH_PP,
  bigSample,
  Z95,
  type Sessions,
  type Verdict,
  ciOf,
  drawPairs,
  drawSessions,
  nSignificant,
  pOfZ,
  rateMeasures,
  round,
  seDiff,
  stepNo,
  summarize,
  supBell,
  supVerdict,
  verdictOf,
  zOf,
} from './model';
import { CAM, type DiffRow, barActors, ciText, diffScene, histScene, msText, pText, rateTable, ratioChart } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  s: Sessions;
  pairs: Array<[number, number]>;
}

// ───────────────────────────── stałe raportów ─────────────────────────────

const SE_A = seDiff(SD, N_A), SE_B = seDiff(SD, N_B);
export const CI_A = ciOf(DIFF_A, SE_A);
export const CI_B = ciOf(DIFF_B, SE_B);
/** p raportów tak, jak je podają (zaokrąglone): 0,04 i 0,00005; iloraz z tych liczb (800). */
export const P_A_SHOWN = round(pOfZ(zOf(DIFF_A, SD, N_A)), 2);
export const P_B_SHOWN = round(pOfZ(zOf(DIFF_B, SD, N_B)), 5);
export const P_RATIO = Math.round(P_A_SHOWN / P_B_SHOWN);
/** d raportów z trzema miejscami: 1,80 / 3,88 = 0,464 i 0,05 / 3,88 = 0,013 (stosunek ok. 36, jak w kluczu predykcji). */
const D_A = round(Math.abs(DIFF_A) / SD, 3), D_B = round(Math.abs(DIFF_B) / SD, 3);
const SQRT2 = round(Math.SQRT2, 3);
const PAIR_SD = round(SD * SQRT2, 2);
const ZP_A = round(Math.abs(DIFF_A) / PAIR_SD, 2), ZP_B = round(Math.abs(DIFF_B) / PAIR_SD, 3);
const SUP_A = round(supBell(ZP_A * Math.SQRT2), 2);
const SUP_B = supBell(Math.abs(DIFF_B) / SD);
const N_SIG = nSignificant(DIFF_B, SD);
const CLEAR = bigSample(N_CLEAR);
const RD = rateMeasures(CRASH_BEFORE, CRASH_AFTER);
const ODDS0 = round(RD.odds0, 3), ODDS1 = round(RD.odds1, 3);

export const VERDICT_TEXT: Record<Verdict, string> = { warte: 'warte uwagi', 'za-male': 'pewne, ale za małe, żeby się liczyło', niepewna: 'istotne, ale wielkość niepewna' };
const VERDICT_SHORT: Record<Verdict, string> = { warte: 'warte uwagi', 'za-male': 'pewne, ale za małe', niepewna: 'wielkość niepewna' };
const V_A = verdictOf(round(CI_A[0], 2), round(CI_A[1], 2), THRESH_MS);
const V_B = verdictOf(round(CI_B[0], 2), round(CI_B[1], 2), THRESH_MS);

const pct1 = (p: number): string => fmtPct(p, 1);
const d2 = (x: number): string => fmtFixed(x, 2);
const d3 = (x: number): string => fmtFixed(x, 3);
const t = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });

// ───────────────────────────── parametry kroków ─────────────────────────────

export const P0_PARAM: ParamDef = { id: 'p0', label: 'Odsetek awarii przed', kind: 'slider', default: CRASH_BEFORE, min: RARE_P0, max: COMMON_P0, step: 0.01, format: (v) => fmtPct(v) };
export const N_VALUES = [40, 100, 400, 1000, 4000, 10_000, N_CLEAR, 100_000, N_B];
export const N_PARAM: ParamDef = { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N_A, min: N_A, max: N_B, scale: 'log', values: N_VALUES, format: (v) => fmtInt(v) };
const p0Of = (env: Env): number => {
  const v = Number(env.params.p0);
  return Number.isFinite(v) ? Math.min(COMMON_P0, Math.max(RARE_P0, Math.round(v * 100) / 100)) : CRASH_BEFORE;
};
const nOf = (env: Env): number => {
  const v = Number(env.params.n);
  return Number.isFinite(v) ? Math.min(N_B, Math.max(N_A, Math.round(v))) : N_A;
};

// ───────────────────────────── wartości pokazane ─────────────────────────────

/** Liczby z danych tak, jak je widać (zaokrąglone; różnica i d z pokazanych liczb). */
export function shownData(s: Sessions) {
  const m = summarize(s);
  const mb = round(m.mb, 2), ma = round(m.ma, 2), sdp = round(m.sdPooled, 2), drop = round(mb - ma, 2);
  return { mb, ma, sdp, drop, d: round(drop / sdp, 3), faster: m.faster, pairs: m.pairs, sup: m.sup };
}

export { bigSample };

/** Odsetek przed (krok 5): po = ryzyko względne × przed; iloraz szans = ryzyko względne × (1 − przed) / (1 − po). */
export function rareCommon(p0: number) {
  const p1 = round(RR_FIXED * p0, 4);
  const q0 = round(1 - p0, 4), q1 = round(1 - p1, 4);
  return { p0, p1, q0, q1, or: (RR_FIXED * q0) / q1 };
}

// ───────────────────────────── widok ─────────────────────────────

const DIFF_DOMAIN: [number, number] = [-4, 2];
const ROW_A = 4, ROW_B = 1, ROW_C = -2;

function rowA(note?: string): DiffRow {
  return { key: 'a', title: `A: Arena, ${fmtInt(N_A)} + ${fmtInt(N_A)} sesji — ${msText(DIFF_A)} (${ciText(CI_A[0], CI_A[1])})`, diff: DIFF_A, lo: CI_A[0], hi: CI_A[1], y: ROW_A, note, noteColor: 'orange' };
}
function rowB(note?: string): DiffRow {
  return { key: 'b', title: `B: Stacja, ${fmtInt(N_B)} + ${fmtInt(N_B)} sesji — ${msText(DIFF_B)} (${ciText(CI_B[0], CI_B[1])})`, diff: DIFF_B, lo: CI_B[0], hi: CI_B[1], y: ROW_B, note, noteColor: 'orange' };
}

function reportsScene(rows: DiffRow[], thr: number, caption: string): SceneSpec {
  return diffScene({ camera: CAM, domain: DIFF_DOMAIN, x0: -8, x1: 8, axisY: -4.5, bandTop: 6, thr, rows, caption, bandText: thr > 0 ? 'za mało, żeby się liczyło' : undefined });
}

function dataScene(s: State, withPairs: boolean, shown: number, caption: string): SceneSpec {
  const v = shownData(s.s);
  return histScene({ s: s.s, mb: v.mb, ma: v.ma, sdPooled: v.sdp, pairs: withPairs ? s.pairs : undefined, shown, caption });
}

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 0: {
      const dot = (r: DiffRow): DiffRow => ({ ...r, lo: r.diff, hi: r.diff, title: r.key === 'a' ? `A: ${msText(DIFF_A)}, p = ${fmtFixed(P_A_SHOWN, 2)}` : `B: ${msText(DIFF_B)}, p = ${fmtFixed(P_B_SHOWN, 5)}` });
      return reportsScene([dot(rowA()), dot(rowB())], 0, 'Dwa raporty na osi różnicy „po − przed”. Kreska przerywana to zero: brak zmiany.');
    }
    case 1:
      return reportsScene([rowA(), rowB()], THRESH_MS, 'Kropki to wyniki, pomarańczowe odcinki to przedziały 95%. Szary pas: zmiany mniejsze niż próg zespołu.');
    case 2:
      return dataScene(s, false, 0, `Sesje Areny z lekcji 7.1: ${fmtInt(s.s.before.length)} przed, ${fmtInt(s.s.after.length)} po. Słupek = liczba sesji w przedziale 1 ms.`);
    case 3:
      return dataScene(s, true, PAIRS_SHOWN, 'Na dole pary losowych sesji: pomarańczowa kreska = sesja po jest szybsza.');
    case 4:
      return { camera: CAM, actors: barActors(CRASH_BEFORE, CRASH_AFTER, -8, -4, 10), overlays: [rateTable(RD)], caption: 'Słupki 100%: pomarańczowy dół = sesje z awarią, niebieska góra = bez awarii.' };
    case 5: {
      const r = rareCommon(p0Of(env));
      return {
        camera: CAM,
        actors: [...barActors(r.p0, r.p1, -9, -4, 10), ...ratioChart(r.p0, RR_FIXED, { x0: -1, x1: 9.5, y0: -3, y1: 5 })],
        caption: `Ryzyko względne stałe (${d2(RR_FIXED)}); suwak zmienia odsetek awarii przed.`,
      };
    }
    case 6: {
      const n = nOf(env), b = bigSample(n);
      const rowC: DiffRow = { key: 'c', title: `${msText(DIFF_B)} przy ${fmtInt(n)} + ${fmtInt(n)} sesji: p = ${pText(b.p)}`, diff: DIFF_B, lo: b.lo, hi: b.hi, y: ROW_C };
      return reportsScene([rowA(), rowB(), rowC], THRESH_MS, 'Trzeci wiersz: ten sam efekt co B przy liczbie sesji z suwaka.');
    }
    default:
      return reportsScene([rowA(VERDICT_SHORT[V_A]), rowB(VERDICT_SHORT[V_B])], THRESH_MS, s.phase === 7 ? `Werdykt z przedziału i progu ${fmtNum(THRESH_MS)} ms.` : 'Najpierw wielkość w jednostkach, potem przedział, na końcu p.');
  }
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_SUP = '7.5-p-pary';
/** Prawda predykcji przy ziarnie domyślnym (w procentach) — samples liczone, nie wpisane. */
const SAMPLE_SUP = Math.round(shownData(drawSessions(makeEnv(DEFAULT_SEED_75, {}))).sup * 100);
const predictSup: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SUP,
  title: 'losowa para sesji',
  prompt: 'Weź losową sesję *przed* i losową sesję *po*. **Jak często sesja po ma krótszy czas klatki?** Ustaw suwak.',
  input: { type: 'slider', min: 50, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Spójrz, jak bardzo histogramy na siebie nachodzą.', 'Gdyby chmury leżały jedna na drugiej, wyszłoby pół na pół; przesunięcie o mniej niż pół odchylenia to niewiele więcej.', `Z dzwonu: różnica pary ma rozrzut ${fmtNum(SD)} × ${fmtNum(SQRT2, 3)} = ${d2(PAIR_SD)} ms; ${d2(Math.abs(DIFF_A))} / ${d2(PAIR_SD)} = ${d2(ZP_A)}, więc zero leży ${d2(ZP_A)} odchylenia pod środkiem dzwonu różnic. Po stronie plusa jest połowa dzwonu i pasek od zera do środka: razem ${d2(SUP_A)}.`],
  explanation: 'Chmury przed i po mocno na siebie nachodzą, więc w wielu parach sesja po jest wolniejsza. Poprawa średniej nie znaczy, że każda sesja się poprawiła.',
  reveal: (answer, state) => {
    const v = shownData((state as State).s);
    const g = Number(answer) / 100;
    const verdict = supVerdict(g, v.sup);
    const truthText = `${fmtPct(v.sup, 1)} par (z dzwonu ${fmtPct(SUP_A)})`;
    if (g >= 0.85) return { truthText, verdict, comment: `Kusi, bo przecież była poprawa. Ale d = ${d3(D_A)} to chmury nachodzące w większości: mniej więcej co trzecia para idzie „pod prąd”.` };
    if (verdict === 'trafione') return { truthText, verdict, comment: 'Dobre wyczucie: przesunięcie o mniej niż pół odchylenia daje niewiele ponad połowę wygranych par.' };
    return { truthText, verdict, comment: g < v.sup ? `Trochę za nisko: przesunięcie o ${d3(D_A)} odchylenia jednak przechyla szalę.` : 'Za wysoko: chmury mocno na siebie nachodzą, więc wiele par idzie „pod prąd”.' };
  },
  samples: { correct: SAMPLE_SUP, wrong: 95 },
};

export const PREDICT_BIG = '7.5-p-proba';
const predictBig: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BIG,
  title: 'mniejsze p, większy efekt?',
  prompt: `Raport B ma p ${fmtInt(P_RATIO)} razy mniejsze niż A. Oba liczono przy tym samym odchyleniu sesji. **Jak d Cohena raportu B ma się do d raportu A?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: `d(B) jest ok. ${fmtInt(P_RATIO)} razy większe` },
      { id: 'b', text: 'd(B) jest takie samo' },
      { id: 'c', text: `d(B) jest ${krotnie(Math.abs(DIFF_A / DIFF_B), 0)} mniejsze` },
      { id: 'd', text: `d(B) jest ok. ${fmtInt(P_RATIO)} razy mniejsze` },
    ],
  },
  hints: ['d to różnica podzielona przez odchylenie sesji; liczba sesji w nim nie występuje.', 'Odchylenie jest w obu raportach to samo, więc wystarczy porównać różnice.', `${d2(Math.abs(DIFF_A))} / ${d2(Math.abs(DIFF_B))} = ${fmtInt(Math.abs(DIFF_A / DIFF_B))}: d(B) jest tyle razy mniejsze.`],
  explanation: 'd zależy tylko od różnicy i odchylenia, a p — także od liczby sesji. Ogromna próba B daje maleńkie p mimo maleńkiego efektu.',
  reveal: (answer) => {
    const truthText = `d(A) = ${d2(Math.abs(DIFF_A))} / ${fmtNum(SD)} = ${d3(D_A)}, d(B) = ${d2(Math.abs(DIFF_B))} / ${fmtNum(SD)} = ${d3(D_B)}, czyli ${krotnie(Math.abs(DIFF_A / DIFF_B), 0)} mniej`;
    if (answer === 'c') return { truthText, verdict: 'trafione', comment: 'Tak: przy tym samym odchyleniu d rośnie i maleje razem z różnicą. Liczba sesji zmienia p, nie d.' };
    if (answer === 'a') return { truthText, verdict: 'daleko', comment: 'Kusi, bo „bardziej istotne” brzmi jak „silniejsze”. Ale p B jest małe dzięki liczbie sesji, nie dzięki efektowi.' };
    if (answer === 'd') return { truthText, verdict: 'daleko', comment: `Kierunek dobry, ale ${fmtInt(P_RATIO)} to stosunek wartości p, a nie efektów. d porównujemy przez różnice.` };
    return { truthText, verdict: 'daleko', comment: `Odchylenie jest to samo, ale różnice nie: ${msText(Math.abs(DIFF_A))} kontra ${msText(Math.abs(DIFF_B))}.` };
  },
  samples: { correct: 'c', wrong: 'a' },
};

// ───────────────────────────── wzory ─────────────────────────────

const relFormula = (label: string, diff: number): LiveFormula => ({
  result: t(label, diff / MEAN_BEFORE, fmtPct(diff / MEAN_BEFORE, diff / MEAN_BEFORE < -0.01 ? 1 : 2), 'wzgledna'),
  expr: [t('różnica (ms)', diff, d2(diff)), '/', t('średnia przed (ms)', MEAN_BEFORE, d2(MEAN_BEFORE))],
});
const ciFormula = (label: string, diff: number, se: number, end: -1 | 1): LiveFormula => {
  const seR = round(se, 4), v = diff + end * round(Z95, 2) * seR;
  return { result: t(label, v, d2(v), 'przedzial'), expr: [t('różnica (ms)', diff, d2(diff)), end < 0 ? '−' : '+', t('mnożnik 95%', round(Z95, 2), fmtFixed(Z95, 2)), '×', t('błąd standardowy różnicy (ms)', seR, fmtFixed(seR, 4))] };
};

// ───────────────────────────── kroki ─────────────────────────────

const setup = (env: Env): State => {
  const s = drawSessions(env);
  return { phase: 0, s, pairs: drawPairs(env, s) };
};

const steps: Array<Step<State>> = [
  {
    id: 'jednostki',
    title: 'Różnica w jednostkach',
    what: `Na osi oba wyniki: kropka to różnica „po − przed”, pomarańczowy odcinek to [[przedział ufności]] 95%. A: różnica = średnia po − średnia przed = ${msText(DIFF_A)}; zmiana względna = różnica / średnia przed = ${d2(DIFF_A)} / ${d2(MEAN_BEFORE)} = ${pct1(DIFF_A / MEAN_BEFORE)}. B: ${msText(DIFF_B)}, czyli ${d2(DIFF_B)} / ${d2(MEAN_BEFORE)} = ${fmtPct(DIFF_B / MEAN_BEFORE, 2)}.\n\nSzary pas to zmiany mniejsze niż ${fmtNum(THRESH_MS)} ms w którąkolwiek stronę: za małe, żeby się liczyły. B leży w nim cały, razem z przedziałem. Przedział A zaczyna się daleko za pasem, ale kończy w nim.\n\nTaka liczba to [[wielkość efektu]] (effect size): mówi, jak duża jest zmiana, niezależnie od tego, ile mamy danych.`,
    why: `To na tej liczbie opiera się decyzja produktowa: czy ${d2(Math.abs(DIFF_A))} ms to dla Areny dużo? [[wartość p]] tego nie mówi; w kroku ${stepNo('proba')} zobaczymy dlaczego.`,
    formulas: () => [relFormula('zmiana względna A', DIFF_A), relFormula('zmiana względna B', DIFF_B)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'rozrzut',
    title: 'Na tle rozrzutu',
    what: (s) => {
      const v = shownData(s.s);
      return `Dwa histogramy: ${fmtInt(s.s.before.length)} sesji przed (niebieskie) i ${fmtInt(s.s.after.length)} po (pomarańczowe), te same co w lekcji 7.1. Chmury mocno na siebie nachodzą. U góry dwie klamry: różnica średnich i jedno [[odchylenie standardowe]] sesji.\n\nDzielimy jedno przez drugie. Dla raportu A (odchylenie sesji Areny ${fmtNum(SD)} ms): różnica standaryzowana = różnica / odchylenie sesji = ${d2(Math.abs(DIFF_A))} / ${fmtNum(SD)} = ${d3(D_A)}. To [[d cohena|d Cohena]] (Cohen's d): o ile odchyleń przesunęła się chmura.\n\nW tym losowaniu: ${d2(v.mb)} − ${d2(v.ma)} = ${d2(v.drop)} ms, odchylenie ${d2(v.sdp)} ms, d = ${d2(v.drop)} / ${d2(v.sdp)} = ${d3(v.d)}.`;
    },
    why: `d nie ma jednostek, więc da się nim porównać zmianę czasu klatki ze zmianą czasu ładowania, jak [[standaryzacja]] z lekcji 1.9. d = ${d3(D_A)} znaczy: chmura przesunęła się o mniej niż pół typowego rozrzutu między sesjami.`,
    formulas: (s) => {
      const v = shownData(s.s);
      return [
        { result: t('d Cohena (raport A)', D_A, d3(D_A), 'd'), expr: [t('spadek średniej (ms)', Math.abs(DIFF_A), d2(Math.abs(DIFF_A)), 'roznica'), '/', t('odchylenie sesji (ms)', SD, fmtNum(SD), 'odchylenie')] },
        { result: t('d w tym losowaniu', v.d, d3(v.d), 'd'), expr: [t('spadek średniej (ms)', v.drop, d2(v.drop), 'roznica'), '/', t('odchylenie sesji (ms)', v.sdp, d2(v.sdp), 'odchylenie')], note: 'Odchylenie sesji w tym losowaniu: pierwiastek ze średniej z dwóch wariancji grup (każda liczona przez liczbę sesji − 1).' },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'pary',
    title: 'Szansa przewagi',
    predict: predictSup,
    what: (s) => {
      const v = shownData(s.s);
      return `Na dole losujemy pary: jedna sesja przed, jedna po, połączone kreską. Pomarańczowa kreska znaczy, że sesja po ma krótszy czas klatki. Animacja pokazuje ${fmtInt(PAIRS_SHOWN)} par; wszystkich możliwych jest ${fmtInt(s.s.before.length)} × ${fmtInt(s.s.after.length)} = ${fmtInt(v.pairs)}.\n\nOdsetek par wygranych przez sesję po to [[szansa przewagi]] (probability of superiority). Liczymy wszystkie pary: szansa przewagi = pary, w których sesja po jest szybsza / wszystkie pary = ${fmtNum(v.faster, 1)} / ${fmtInt(v.pairs)} = ${fmtFixed(v.sup, 3)} (w tym losowaniu).\n\nBez losowania, z dzwonu: różnica dwóch losowych sesji średnio wynosi ${d2(Math.abs(DIFF_A))} ms i ma rozrzut ${fmtNum(SD)} × ${fmtNum(SQRT2, 3)} = ${d2(PAIR_SD)} ms. Sesja po wygrywa, gdy ta różnica wypada na plus: ${d2(Math.abs(DIFF_A))} / ${d2(PAIR_SD)} = ${d2(ZP_A)}, więc zero leży ${d2(ZP_A)} odchylenia pod środkiem dzwonu różnic. Po stronie plusa jest połowa dzwonu i pasek od zera do środka: razem ${d2(SUP_A)}.`;
    },
    why: `d = ${d3(D_A)} oznacza, że mniej więcej ${fmtPct(1 - SUP_A)} par idzie „pod prąd”: losowa sesja po jest wolniejsza od losowej przed. Efekt widać w średnich, ale nie w pojedynczych sesjach. To ważne, gdy ktoś pyta, czy *każdy* gracz odczuje poprawę.`,
    formulas: (s) => {
      const v = shownData(s.s);
      return [
        { result: t('szansa przewagi (z par)', v.sup, fmtFixed(v.sup, 3), 'szybsza'), expr: [t('pary z szybszą sesją po', v.faster, fmtNum(v.faster, 1), 'szybsza'), '/', t('wszystkie pary', v.pairs, fmtInt(v.pairs))] },
        { result: t('rozrzut różnicy pary (ms)', PAIR_SD, d2(PAIR_SD)), expr: [t('odchylenie sesji (ms)', SD, fmtNum(SD)), '×', t('pierwiastek z 2', SQRT2, fmtNum(SQRT2, 3))] },
        { result: t('odchylenia do zera', ZP_A, d2(ZP_A)), expr: [t('spadek średniej (ms)', Math.abs(DIFF_A), d2(Math.abs(DIFF_A))), '/', t('rozrzut różnicy pary (ms)', PAIR_SD, d2(PAIR_SD))], note: `Część dzwonu poniżej ${d2(ZP_A)} odchylenia: ${d2(SUP_A)} — szansa przewagi z dzwonu.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 3,
      lead: 'Losujemy pary sesji, jedną po drugiej.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env) : dataScene(next, true, Math.floor(tt * PAIRS_SHOWN), 'Losujemy pary: sesja przed i sesja po.')),
    },
  },
  {
    id: 'odsetki',
    title: 'Odsetki: trzy miary',
    what: `Teraz wynik tak/nie: czy sesja skończyła się awarią. Przed: ${fmtPct(CRASH_BEFORE)} sesji z awarią, po: ${fmtPct(CRASH_AFTER)}.\n\n[[różnica ryzyk]] (risk difference) = odsetek po − odsetek przed = ${fmtPct(CRASH_AFTER)} − ${fmtPct(CRASH_BEFORE)} = ${fmtNum(RD.rd * 100)} [[punkt procentowy|punkty procentowe]].\n\n[[ryzyko względne]] (relative risk) = odsetek po / odsetek przed = ${d2(CRASH_AFTER)} / ${d2(CRASH_BEFORE)} = ${d2(RD.rr)}, czyli „o ${fmtPct(1 - RD.rr)} mniej awarii”.\n\n[[kurs]] (odds) = sesje z awarią / sesje bez awarii, jak u bukmachera. Przed: ${d2(CRASH_BEFORE)} / ${d2(1 - CRASH_BEFORE)} = ${fmtFixed(ODDS0, 3)}, czyli ok. 1 do ${fmtNum(1 / RD.odds0, 1)}. Po: ${d2(CRASH_AFTER)} / ${d2(1 - CRASH_AFTER)} = ${fmtFixed(ODDS1, 3)}.\n\n[[iloraz szans]] (odds ratio) = kurs po / kurs przed = ${fmtFixed(ODDS1, 3)} / ${fmtFixed(ODDS0, 3)} = ${d2(RD.or)}. Mimo nazwy to iloraz kursów.`,
    why: `Trzy liczby o tej samej zmianie brzmią zupełnie inaczej: „${fmtNum(Math.abs(RD.rd * 100))} punkty”, „o ${fmtPct(1 - RD.rr)} mniej”, „${d2(RD.or)}”. Raport musi mówić, którą podaje. W kroku ${stepNo('rzadkie')} zobaczymy, kiedy iloraz szans odjeżdża od ryzyka względnego.`,
    formulas: () => [
      { result: t('różnica ryzyk (punkty procentowe)', RD.rd * 100, fmtFixed(RD.rd * 100, 1), 'rd'), expr: [t('odsetek po', CRASH_AFTER, fmtPct(CRASH_AFTER, 1), 'awaria'), '−', t('odsetek przed', CRASH_BEFORE, fmtPct(CRASH_BEFORE, 1), 'awaria')] },
      { result: t('ryzyko względne', RD.rr, d2(RD.rr), 'rr'), expr: [t('odsetek po', CRASH_AFTER, d2(CRASH_AFTER), 'awaria'), '/', t('odsetek przed', CRASH_BEFORE, d2(CRASH_BEFORE), 'awaria')] },
      { result: t('kurs przed', ODDS0, fmtFixed(ODDS0, 3), 'kurs'), expr: [t('z awarią', CRASH_BEFORE, d2(CRASH_BEFORE), 'awaria'), '/', t('bez awarii', 1 - CRASH_BEFORE, d2(1 - CRASH_BEFORE), 'bez')] },
      { result: t('kurs po', ODDS1, fmtFixed(ODDS1, 3), 'kurs'), expr: [t('z awarią', CRASH_AFTER, d2(CRASH_AFTER), 'awaria'), '/', t('bez awarii', 1 - CRASH_AFTER, d2(1 - CRASH_AFTER), 'bez')] },
      { result: t('iloraz szans', RD.or, d2(RD.or), 'or'), expr: [t('kurs po', ODDS1, fmtFixed(ODDS1, 3), 'kurs'), '/', t('kurs przed', ODDS0, fmtFixed(ODDS0, 3), 'kurs')] },
    ],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'rzadkie',
    title: 'Kiedy iloraz szans przesadza',
    controls: ['p0'],
    what: (_s, env) => {
      const r = rareCommon(p0Of(env));
      return `Suwak nad sceną ustawia odsetek awarii przed (od ${fmtPct(RARE_P0)} do ${fmtPct(COMMON_P0)}); ryzyko względne zostaje ${d2(RR_FIXED)}, więc odsetek po = ${d2(RR_FIXED)} × odsetek przed. Teraz: przed ${pct1(r.p0)}, po ${pct1(r.p1)}.\n\nPrawy wykres pokazuje obie miary dla każdego odsetka przed: niebieska linia (ryzyko względne) stoi, pomarańczowa (iloraz szans) opada. Iloraz szans da się policzyć wprost z ryzyka względnego: iloraz szans = ryzyko względne × (1 − odsetek przed) / (1 − odsetek po) = ${d2(RR_FIXED)} × ${fmtNum(r.q0, 4)} / ${fmtNum(r.q1, 4)} = ${d2(r.or)}.`;
    },
    why: () => {
      const a = rareCommon(RARE_P0), b = rareCommon(COMMON_P0);
      return `Przy rzadkich zdarzeniach oba nawiasy są bliskie 1, więc iloraz szans ≈ ryzyko względne. Przy ${fmtPct(RARE_P0)}: ${d2(RR_FIXED)} × ${fmtNum(a.q0, 4)} / ${fmtNum(a.q1, 4)} = ${d2(a.or)}. Przy częstych przesadza. Przy ${fmtPct(COMMON_P0)}: ${d2(RR_FIXED)} × ${fmtNum(b.q0, 4)} / ${fmtNum(b.q1, 4)} = ${d2(b.or)}. To wygląda na „o ${fmtPct(1 - round(b.or, 2))} mniej”, choć awarii jest o ${fmtPct(1 - RR_FIXED)} mniej. Regresja logistyczna (lekcja 9.8) podaje ilorazy szans; w raporcie dla zespołu lepiej podać ryzyka.`;
    },
    formulas: (_s, env) => {
      const r = rareCommon(p0Of(env));
      return [{ result: t('iloraz szans', r.or, d2(r.or), 'or'), expr: [t('ryzyko względne', RR_FIXED, d2(RR_FIXED), 'rr'), '×', t('(1 − odsetek przed)', r.q0, fmtNum(r.q0, 4)), '/', t('(1 − odsetek po)', r.q1, fmtNum(r.q1, 4))] }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'proba',
    title: 'Ogromna próba',
    predict: predictBig,
    controls: ['n'],
    what: (_s, env) => {
      const n = nOf(env), b = bigSample(n);
      return `Wracamy do raportów. d(B) = ${d2(Math.abs(DIFF_B))} / ${fmtNum(SD)} = ${d3(D_B)}. Szansa przewagi z dzwonu: ${d2(Math.abs(DIFF_B))} / ${d2(PAIR_SD)} = ${fmtFixed(ZP_B, 3)} odchylenia, czyli ${pct1(SUP_B)} — prawie pół na pół.\n\nTrzeci wiersz to ten sam efekt ${msText(DIFF_B)} przy ${fmtInt(n)} + ${fmtInt(n)} sesji (suwak nad sceną, od ${fmtInt(N_A)} do ${fmtInt(N_B)}). Błąd standardowy różnicy = odchylenie / √(sesji / 2) = ${fmtNum(SD)} / ${fmtFixed(b.root, 3)} = ${fmtFixed(b.se, 4)} ms. [[miara testowa|Miara testowa]] = różnica / błąd standardowy = ${d2(Math.abs(DIFF_B))} / ${fmtFixed(b.se, 4)} = ${d2(b.z)}, p = ${pText(b.p)}. Przesuwaj suwak: p maleje, przedział się kurczy, d stoi.`;
    },
    why: `Rozpisane: miara testowa = różnica / (odchylenie / √(sesji / 2)) = d × √(sesji / 2). d się nie zmienia, a √(sesji / 2) rośnie bez końca. Od ok. ${fmtInt(N_SIG)} sesji na grupę ${d2(Math.abs(DIFF_B))} ms przekracza granicę istotności (miara testowa dochodzi do ${fmtFixed(Z95, 2)}); przy ${fmtInt(N_CLEAR)} p = ${pText(CLEAR.p)}, a przedział kończy się na ${msText(CLEAR.hi)}, przed zerem. Wystarczy dużo danych, żeby wszystko było „istotne”.`,
    formulas: (_s, env) => {
      const b = bigSample(nOf(env));
      return [
        { result: t('d(B)', D_B, d3(D_B), 'd'), expr: [t('spadek (ms)', Math.abs(DIFF_B), d2(Math.abs(DIFF_B))), '/', t('odchylenie sesji (ms)', SD, fmtNum(SD))] },
        { result: t('błąd standardowy różnicy (ms)', b.se, fmtFixed(b.se, 4)), expr: [t('odchylenie sesji (ms)', SD, fmtNum(SD)), '/', t('pierwiastek z (sesji / 2)', b.root, fmtFixed(b.root, 3))] },
        { result: t('miara testowa', b.z, d2(b.z), 'p'), expr: [t('spadek (ms)', Math.abs(DIFF_B), d2(Math.abs(DIFF_B))), '/', t('błąd standardowy różnicy (ms)', b.se, fmtFixed(b.se, 4))], note: `p z dzwonu (dwustronnie): ${pText(b.p)}.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'prog',
    title: 'Próg ważności',
    what: `Zespół ustala z góry [[próg ważności]] (smallest effect size of interest): ${fmtNum(THRESH_MS)} ms dla czasu klatki i ${fmtNum(THRESH_PP * 100)} punkt procentowy dla odsetka awarii. Szary pas to wszystko poniżej progu. Werdykt czytamy z przedziału, nie z p:\n\ncały przedział za progiem → warte uwagi;\n\ncały przedział w pasie → pewne, ale za małe, żeby się liczyło;\n\nprzedział sięga i za próg, i do pasa → wielkość niepewna.\n\nA (${ciText(CI_A[0], CI_A[1])}): ${VERDICT_SHORT[V_A]}. B (${ciText(CI_B[0], CI_B[1])}): ${VERDICT_SHORT[V_B]}.`,
    why: '[[istotność statystyczna]] odpowiada na pytanie „czy zero jest mało zgodne z danymi”, a próg ważności — „czy zmiana się liczy”. To dwa różne pytania i tylko drugie mówi, czy warto coś robić. Próg ustala się przed badaniem, żeby nie dopasować go do wyniku.',
    formulas: () => [ciFormula('A: dolny koniec przedziału (ms)', DIFF_A, SE_A, -1), ciFormula('A: górny koniec przedziału (ms)', DIFF_A, SE_A, 1), ciFormula('B: dolny koniec przedziału (ms)', DIFF_B, SE_B, -1), ciFormula('B: górny koniec przedziału (ms)', DIFF_B, SE_B, 1)],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: `Szef nie ma racji. B to zmiana pewna, ale znikoma: ${msText(DIFF_B)}, d = ${d3(D_B)}, cały przedział w pasie „za mało, żeby się liczyło”. A to zmiana duża (${pct1(DIFF_A / MEAN_BEFORE)} czasu klatki, d = ${d3(D_A)}), lecz zmierzona niepewnie: przedział sięga od dużej poprawy prawie do zera. Mniejsze p raportu B bierze się z ${krotnie(N_B / N_A, 0)} większej liczby sesji, nie z większego efektu.\n\nRaport podaje zawsze, w tej kolejności: różnicę w jednostkach (z wielkością względną), przedział, wartość p.`,
    why: `Dla A następny krok to więcej sesji (lekcja 7.7): węższy przedział rozstrzygnie, czy poprawa przekracza ${fmtNum(THRESH_MS)} ms. Dla B nic już nie trzeba mierzyć: nawet koniec przedziału najdalszy od zera leży w pasie.`,
    formulas: () => [
      { result: t('d Cohena A', D_A, d3(D_A), 'd'), expr: [t('spadek (ms)', Math.abs(DIFF_A), d2(Math.abs(DIFF_A))), '/', t('odchylenie sesji (ms)', SD, fmtNum(SD))] },
      { result: t('d Cohena B', D_B, d3(D_B), 'd'), expr: [t('spadek (ms)', Math.abs(DIFF_B), d2(Math.abs(DIFF_B))), '/', t('odchylenie sesji (ms)', SD, fmtNum(SD))] },
    ],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '7.5',
  title: 'Istotne — ale czy ważne?',
  part: 7,
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: DEFAULT_SEED_75,
  question: `Na biurku leżą dwa raporty. (A) Arena, ${fmtInt(N_A)} + ${fmtInt(N_A)} sesji: czas klatki spadł o ${msText(Math.abs(DIFF_A))}, p = ${fmtFixed(P_A_SHOWN, 2)}. (B) Cała Stacja, ${fmtInt(N_B)} + ${fmtInt(N_B)} sesji: czas klatki spadł o ${msText(Math.abs(DIFF_B))}, p = ${fmtFixed(P_B_SHOWN, 5)}. Szef: „B ma ${fmtInt(P_RATIO)} razy mniejsze p, więc to ważniejszy wynik”. Ma rację? Jak opisać, *jak duża* jest zmiana: w milisekundach, na tle rozrzutu i dla odsetka awarii?`,
  params: [P0_PARAM, N_PARAM],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
