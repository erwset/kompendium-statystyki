import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtList, fmtNum, krotnie } from '../../engine/format';
import type { CaseStudyTask, Env, ChoiceTask, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { anchors, BONUS, DEFAULT_SEED_X, LOSS, LEFT_N20, N20, P20, POP_N, T_COST, T_LIB, T_TASK2, Y20, cm20, flagged, precisionOf, recallOf } from './model';
import { costState, costView, type SandboxState } from './sandbox';
import { CAM_TOP, buildScene, fmtT, fmtZl } from './scene';

// ───────────── zadanie 1: próg z kosztów ─────────────
export const Z1 = { bonus: 15, loss: 60, eff: 0.5 } as const;
const t1a = Z1.bonus / Z1.loss, t1b = Z1.bonus / (Z1.eff * Z1.loss);
const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.11-z1a', title: 'Bonus zatrzymuje każdego',
  prompt: `Bonus kosztuje ${fmtInt(Z1.bonus)} zł, utrata gracza ${fmtInt(Z1.loss)} zł, bonus zatrzymuje każdego, kto chciał odejść. Od jakiej szansy odejścia opłaca się wysłać bonus?`,
  answer: t1a, tolerance: 0.01, answerText: fmtT(t1a),
  mistakes: [
    { value: Z1.bonus / (Z1.bonus + Z1.loss), message: 'Ten wzór zakłada, że trafionemu nie płacimy bonusu. Tu bonus dostaje każdy wskazany, także ratowany gracz.' },
    { value: T_LIB, message: 'To próg domyślny z biblioteki. Próg wynika z kosztów: porównaj cenę bonusu z oczekiwaną stratą.' },
  ],
  hints: ['Porównaj oczekiwaną stratę bez bonusu z ceną bonusu.', `Oczekiwana strata bez bonusu = szansa × ${fmtInt(Z1.loss)} zł. Bonus kosztuje ${fmtInt(Z1.bonus)} zł zawsze.`, `szansa × ${fmtInt(Z1.loss)} > ${fmtInt(Z1.bonus)}, czyli szansa > ${fmtInt(Z1.bonus)} / ${fmtInt(Z1.loss)} = ${fmtT(t1a)}`],
  solution: [`próg = koszt bonusu / koszt utraty = ${fmtInt(Z1.bonus)} / ${fmtInt(Z1.loss)} = ${fmtT(t1a)}`],
  explanation: `Bonus opłaca się, gdy oczekiwana strata (szansa × ${fmtInt(Z1.loss)} zł) przekracza jego cenę.`,
  samples: { correct: fmtT(t1a), wrong: fmtT(T_LIB) },
};
const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.11-z1b', title: 'Bonus zatrzymuje połowę',
  prompt: `Te same ceny (${fmtInt(Z1.bonus)} zł bonus, ${fmtInt(Z1.loss)} zł utrata), ale bonus zatrzymuje tylko połowę odchodzących. Od jakiej szansy odejścia opłaca się teraz wysłać bonus?`,
  answer: t1b, tolerance: 0.01, answerText: fmtT(t1b),
  mistakes: [
    { value: Z1.bonus / (Z1.bonus + Z1.eff * Z1.loss), message: 'Ten wzór zakłada, że trafionemu nie płacimy bonusu. Bonus dostaje każdy wskazany.' },
    { value: t1a, message: 'Pominięta skuteczność: bonus ratuje tylko połowę odchodzących, więc oczekiwany zysk z bonusu jest mniejszy.' },
  ],
  hints: ['Bonus nie ratuje każdego — oczekiwany zysk z niego maleje.', `Oczekiwany zysk z bonusu = szansa × ${fmtNum(Z1.eff)} × ${fmtInt(Z1.loss)} zł.`, `szansa × ${fmtNum(Z1.eff)} × ${fmtInt(Z1.loss)} > ${fmtInt(Z1.bonus)}, czyli szansa > ${fmtInt(Z1.bonus)} / ${fmtInt(Z1.eff * Z1.loss)} = ${fmtT(t1b)}`],
  solution: [`próg = koszt bonusu / (skuteczność × koszt utraty) = ${fmtInt(Z1.bonus)} / (${fmtNum(Z1.eff)} × ${fmtInt(Z1.loss)}) = ${fmtInt(Z1.bonus)} / ${fmtInt(Z1.eff * Z1.loss)} = ${fmtT(t1b)}`],
  explanation: 'Słabszy bonus podnosi próg: opłaca się tylko tam, gdzie odejście jest bardziej prawdopodobne.',
  samples: { correct: fmtT(t1b), wrong: fmtT(t1a) },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.11-z1', title: 'Dobierz próg przy podanych kosztach',
  prompt: 'Dwa etapy: próg przy bonusie, który zawsze działa, potem przy bonusie skutecznym w połowie.',
  intro: 'Dział retencji planuje nową kampanię z droższym bonusem. Model daje dobrze skalibrowane szanse odejścia.',
  stages: [z1a, z1b],
  hints: ['Porównaj oczekiwaną stratę z ceną bonusu.', 'Skuteczność mnoży oczekiwany zysk z bonusu.', `${fmtInt(Z1.bonus)} / ${fmtInt(Z1.loss)} = ${fmtT(t1a)}; ${fmtInt(Z1.bonus)} / ${fmtInt(Z1.eff * Z1.loss)} = ${fmtT(t1b)}`],
  explanation: 'Próg = koszt bonusu / (skuteczność × koszt utraty).',
};

// ───────────── zadanie 2: precyzja i czułość przy progu 0,4 ─────────────
const C2 = cm20(T_TASK2);
const left20 = P20.filter((_, i) => Y20[i] === 1);
const DATA20 = `Szanse ${fmtInt(N20)} graczy z modelu: ${P20.map((p) => fmtT(p)).join('; ')}. Odeszli gracze z szansami ${fmtList(left20.map((p) => fmtT(p)))} (${fmtInt(LEFT_N20)} z ${fmtInt(N20)}).`;
const demo20 = { params: [], init: () => ({}), view: () => buildScene({ players20: { reveal: true, threshold: T_TASK2 }, threshold: T_TASK2, camera: CAM_TOP }) };
const z2p: NumericTask = {
  kind: 'liczbowe', id: '14.11-z2a', title: 'Precyzja',
  prompt: `${DATA20} Bonus dostaje każdy z szansą ≥ ${fmtT(T_TASK2)}. Ile wynosi precyzja?`,
  answer: precisionOf(C2), tolerance: 0.005, answerText: `${fmtInt(C2.tp)} / ${fmtInt(flagged(C2))} = ${fmtFixed(precisionOf(C2), 3)}`,
  mistakes: [
    { value: C2.tp / N20, message: 'Podzielone przez wszystkich graczy. Precyzja dzieli tylko przez wskazanych.' },
    { value: recallOf(C2), message: 'To czułość: trafione podzielone przez wszystkich, którzy odeszli. Precyzja dzieli przez wskazanych.' },
  ],
  hints: ['Najpierw wypisz wskazanych: szanse od progu w górę.', `Wskazanych jest ${fmtInt(flagged(C2))}. Policz, ilu z nich odeszło.`, `precyzja = trafione / wskazani = ${fmtInt(C2.tp)} / ${fmtInt(flagged(C2))} = ${fmtFixed(precisionOf(C2), 3)}`],
  solution: [`wskazani: ${fmtInt(flagged(C2))}, w tym odeszło ${fmtInt(C2.tp)}`, `precyzja = ${fmtInt(C2.tp)} / ${fmtInt(flagged(C2))} = ${fmtFixed(precisionOf(C2), 3)}`],
  explanation: 'Precyzja patrzy tylko na wskazanych: jaka ich część naprawdę odeszła.',
  demo: demo20,
  samples: { correct: fmtFixed(precisionOf(C2), 3), wrong: fmtFixed(recallOf(C2), 3) },
};
const z2r: NumericTask = {
  kind: 'liczbowe', id: '14.11-z2b', title: 'Czułość',
  prompt: `Te same dane i ten sam próg ${fmtT(T_TASK2)}. Ile wynosi czułość?`,
  answer: recallOf(C2), tolerance: 0.005, answerText: `${fmtInt(C2.tp)} / ${fmtInt(LEFT_N20)} = ${fmtFixed(recallOf(C2), 3)}`,
  mistakes: [
    { value: C2.tp / N20, message: 'Podzielone przez wszystkich graczy. Czułość dzieli przez tych, którzy odeszli.' },
    { value: precisionOf(C2), message: 'To precyzja: trafione podzielone przez wskazanych. Czułość dzieli przez wszystkich, którzy odeszli.' },
  ],
  hints: ['Czułość patrzy na tych, którzy odeszli.', `Odeszło ${fmtInt(LEFT_N20)} graczy. Ilu z nich ma szansę ≥ ${fmtT(T_TASK2)}?`, `czułość = trafione / odeszli = ${fmtInt(C2.tp)} / ${fmtInt(LEFT_N20)} = ${fmtFixed(recallOf(C2), 3)}`],
  solution: [`przeoczony: ${fmtInt(C2.fn)} gracz (szansa poniżej progu)`, `czułość = ${fmtInt(C2.tp)} / ${fmtInt(LEFT_N20)} = ${fmtFixed(recallOf(C2), 3)}`],
  explanation: 'Czułość mówi, jaką część odchodzących złapaliśmy; przeoczeni to odchodzący pod progiem.',
  demo: demo20,
  samples: { correct: fmtFixed(recallOf(C2), 3), wrong: fmtFixed(precisionOf(C2), 3) },
};
const z2: CaseStudyTask = {
  kind: 'studium', id: '14.11-z2', title: `Precyzja i czułość przy progu ${fmtT(T_TASK2)}`,
  prompt: `Dwa etapy: precyzja, potem czułość dla tych samych ${fmtInt(N20)} graczy.`,
  intro: DATA20,
  stages: [z2p, z2r],
  hints: ['Wypisz wskazanych i odchodzących.', 'Trafieni należą do obu grup naraz.', 'precyzja = trafione / wskazani; czułość = trafione / odeszli'],
  explanation: 'Obie miary mają w liczniku trafionych; różnią się mianownikiem.',
};

// ───────────── zadanie 3: manipulacja ─────────────
export const Z3_BONUS = 20;
const z3State = (env: Env): SandboxState =>
  costState(env, { bonus: Number(env.params.bonus ?? BONUS), loss: LOSS, eff: 1 }, POP_N, false, Number(env.params.prog ?? T_LIB));
const Z3_BEST = z3State(makeEnv(DEFAULT_SEED_X, { bonus: Z3_BONUS, prog: T_LIB })).curve.best;
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.11-z3', title: 'Najtańszy próg i droższy bonus',
  prompt: `Ustaw próg tak, żeby koszt łączny był najmniejszy (kropka na dnie krzywej). Potem zmień koszt bonusu na ${fmtInt(Z3_BONUS)} zł i znajdź nowe minimum.`,
  demo: {
    params: [
      { id: 'prog', label: 'Próg', kind: 'slider', default: T_LIB, min: 0, max: 1, step: 0.01, format: fmtT },
      { id: 'bonus', label: 'Koszt bonusu', kind: 'slider', default: BONUS, min: 5, max: 30, step: 5, format: (v) => `${fmtInt(v)} zł` },
    ],
    init: (env) => z3State(env),
    view: (s: SandboxState) => costView(s),
    readouts: (s: SandboxState) => [{ label: 'koszt łączny', text: fmtZl(s.curve.cost[s.k]), value: s.curve.cost[s.k], strong: true }],
  },
  check: (state) => {
    const s = state as SandboxState, t = s.k / 100, near = Math.abs(t - s.curve.best) <= 0.03 + 1e-9;
    if (s.costs.bonus !== Z3_BONUS) return { ok: false, status: near ? `Minimum przy ${fmtInt(s.costs.bonus)} zł znalezione. Teraz ustaw koszt bonusu na ${fmtInt(Z3_BONUS)} zł.` : `Teraz ${fmtZl(s.curve.cost[s.k])}. Szukaj dna krzywej.` };
    return near ? { ok: true, status: `Próg ${fmtT(t)}: ${fmtZl(s.curve.cost[s.k])} — dno krzywej.` } : { ok: false, status: `Teraz ${fmtZl(s.curve.cost[s.k])}. Krzywa ma dno gdzie indziej.` };
  },
  hints: ['Patrz na dolny wykres: kropka przy progu ma zejść na dno krzywej.', 'Przy droższym bonusie zbędne bonusy bolą bardziej — próg idzie w prawo.', `Próg z rachunku przy ${fmtInt(Z3_BONUS)} zł: ${fmtInt(Z3_BONUS)} / ${fmtInt(LOSS)} = ${fmtT(Z3_BONUS / LOSS)}; dno krzywej leży w pobliżu.`],
  explanation: `Przy ${fmtInt(Z3_BONUS)} zł próg z rachunku to ${fmtInt(Z3_BONUS)} / ${fmtInt(LOSS)} = ${fmtT(Z3_BONUS / LOSS)}: minimum przesuwa się w prawo, bo bonus podrożał.`,
  samples: { correct: { bonus: Z3_BONUS, prog: Z3_BEST }, wrong: { bonus: Z3_BONUS, prog: T_COST } },
};

// ───────────── zadanie 4: wybór modelu ─────────────
export const Z4 = { m1: { acc: 0.7, cost: 9.6 }, m2: { acc: 0.62, cost: 8.8 }, bar: 0.8 } as const;
const A = anchors();
const z4: ChoiceTask = {
  kind: 'wybor', id: '14.11-z4', title: 'Który model wdrożyć',
  prompt: `Dwa modele na tych samych ${fmtInt(POP_N)} graczach, każdy ze swoim progiem. M1: trafność ${fmtFixed(Z4.m1.acc, 2)}, koszt ${fmtNum(Z4.m1.cost)} zł na gracza. M2: trafność ${fmtFixed(Z4.m2.acc, 2)}, koszt ${fmtNum(Z4.m2.cost)} zł na gracza. Który wdrożyć?`,
  options: [
    { id: 'm2', text: 'M2', correct: true, why: `Decyzje z M2 kosztują mniej: ${fmtNum(Z4.m2.cost)} zamiast ${fmtNum(Z4.m1.cost)} zł na gracza. Trafność liczy każdą pomyłkę jednakowo, a przeoczenie kosztuje tu ${krotnie(LOSS / BONUS)} więcej niż zbędny bonus.` },
    { id: 'm1', text: 'M1 — ma wyższą trafność', correct: false, why: 'Kusi, bo wyższa trafność brzmi jak lepszy model. Ale trafność nie wie, że pomyłki kosztują różnie; liczy się koszt decyzji.' },
    { id: 'zaden', text: `Żaden — oba mają trafność poniżej ${fmtNum(Z4.bar)}`, correct: false, why: `Kusi, bo ${fmtNum(Z4.bar)} brzmi jak rozsądna poprzeczka. Ale nie ma punktu odniesienia: „nikomu” ma trafność ok. ${fmtFixed(1 - A.churnShare, 2)} i koszt ok. ${fmtFixed(A.costNone, 1)} zł na gracza — oba modele są dużo tańsze.` },
  ],
  hints: ['Co Stację naprawdę obchodzi: odsetek dobrych decyzji czy pieniądze?', 'Trafność traktuje przeoczenie i zbędny bonus tak samo. Koszt nie.', `M2 kosztuje ${fmtNum(Z4.m2.cost)} zł na gracza, M1 — ${fmtNum(Z4.m1.cost)} zł.`],
  explanation: 'Wdrażamy model, którego decyzje kosztują mniej. Trafność nagradza zgadywanie większej grupy i nie zna cen pomyłek.',
  samples: { correct: ['m2'], wrong: ['m1'] },
};

// ───────────── zadanie 5: znajdź błąd ─────────────
const a25 = { prec: A.precisionAt(T_COST), rec: A.recallAt(T_COST) };
const precText = fmtFixed(a25.prec, 2), recText = fmtFixed(a25.rec, 2);
const wrongPct = 100 - Math.round(a25.prec * 100), recPct = Math.round(a25.rec * 100);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.11-z5', title: 'Notatka o modelu odejść',
  prompt: 'Notatka analityka po wdrożeniu progu. Zaznacz zdania z błędem.',
  context: `Model odejść daje szanse; bonus ${fmtInt(BONUS)} zł, utrata gracza ${fmtInt(LOSS)} zł.`,
  segments: [
    { id: 's1', text: `Model daje szansę odejścia; bonus wysyłamy od szansy ${fmtT(T_COST)}, bo ${fmtInt(BONUS)} zł / ${fmtInt(LOSS)} zł = ${fmtT(T_COST)}.`, isError: false, why: 'Dobrze: próg z kosztów przy bonusie płaconym każdemu wskazanemu.' },
    { id: 's2', text: `Precyzja ${precText} oznacza, że model myli się w ${fmtInt(wrongPct)}% przypadków.`, isError: true, why: `Błąd: ${fmtInt(wrongPct)}% WSKAZANYCH to fałszywe alarmy. Model myli się też wśród niewskazanych (przeoczenia) — odsetek wszystkich pomyłek to inna liczba (1 − trafność).` },
    { id: 's3', text: `Czułość ${recText}: łapiemy ${fmtInt(recPct)}% odchodzących.`, isError: false, why: 'Dobrze: czułość to część odchodzących, którzy dostali bonus.' },
    { id: 's4', text: 'Próg dobraliśmy na tych samych danych, na których uczyliśmy model, i tam sprawdziliśmy koszt.', isError: true, why: 'Błąd: ocena na [[dane uczące|danych uczących]] zaniża koszt, bo model jest do nich dopasowany ([[przeuczenie]]). Koszt sprawdza się na danych, których model nie widział (lekcje 9.13 i 14.16).' },
  ],
  correctReasoning: `Próg ${fmtT(T_COST)} wynika z kosztów. Precyzja mówi, jaka część wskazanych odchodzi; czułość — jaką część odchodzących łapiemy. Koszt i próg sprawdzamy na danych spoza uczenia.`,
  hints: ['Sprawdź, przez co dzieli każda miara.', 'Precyzja dzieli przez wskazanych, nie przez wszystkich.', 'Błędne są zdania o precyzji i o ocenie na danych uczących.'],
  explanation: 'Precyzja nie jest odsetkiem wszystkich pomyłek, a koszt liczony na danych uczących wychodzi zbyt optymistycznie.',
  samples: { correct: ['s2', 's4'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
