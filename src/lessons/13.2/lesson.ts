/** Lekcja 13.2 — Plan analizy przed spojrzeniem w dane. */
import { ease } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, plural } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_X, DEFAULT_TRUTH, LOAD_MARGIN_S, MDE_MULT, RATE_BEFORE, RATE_HOLDOUT, SD_PLAYERS, SRM_P, THRESHOLD, WEEKS_PLAN, WEEKS_SHORT, Z_CI, Z_POWER,
  type DecisionId, type PlanNumbers, STREAM_SIM, decide, decisionProbs, planNumbers,
} from './model';
import {
  DECISION_COLOR, DECISION_NAME, type Segment, barsActors, barsTitle, cardActors, cardValues, fmtEdge, fmtEffect, fmtMde, fmtProb, fmtSe, fmtThr, fmtWeeks, fmtWidth, scene, topActors,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** z — jeden wynik losowania (w jednostkach błędu) dla przykładowego testu; null przed krokiem 6. */
export interface State { phase: number; z: number | null }
export const PREDICT_WEEK = '13.2-p-tydzien';

export const truthOf = (env: Env): number => {
  const v = Number(env.params.truth);
  return Number.isFinite(v) ? v : DEFAULT_TRUTH;
};
const weeksAt = (phase: number): number => (phase === 7 ? WEEKS_SHORT : WEEKS_PLAN);
const PLAN2 = planNumbers(SD_PLAYERS, WEEKS_PLAN), PLAN1 = planNumbers(SD_PLAYERS, WEEKS_SHORT);
const planAt = (phase: number): PlanNumbers => (weeksAt(phase) === WEEKS_SHORT ? PLAN1 : PLAN2);

/** Od której fazy pole karty jest wypełnione (pola 1–8). */
const FIELD_FROM = [1, 1, 2, 2, 4, 3, 8, 8];
const CURRENT: Record<number, number[]> = { 1: [1, 2], 2: [3, 4], 3: [6], 4: [5], 5: [6], 6: [5, 6], 7: [5], 8: [7, 8], 9: [] };
const W12 = `${fmtInt(WEEKS_SHORT)} i ${fmtCountCase(WEEKS_PLAN, 'tygodniu', 'tygodniach')}`;
const CAPTIONS: Record<number, string> = {
  0: 'Oś różnicy „build 1.7 − build 1.6”: na lewo od zera mniej przycięć, czyli poprawa.',
  1: 'Karta planu: dwa pierwsze pola wypełnione, reszta czeka.',
  2: 'Jednostka i porównanie zapisane, zanim powstanie choć jedna liczba.',
  3: 'Próg ważności na osi: poprawa mniejsza niż próg nie zwraca kosztu.',
  4: `Odcinki od zera: najmniejszy wykrywalny efekt przy ${W12}, obok próg ważności.`,
  5: `Pasy: gdzie musi wypaść oszacowanie, żeby zapadła dana decyzja (${fmtWeeks(WEEKS_PLAN)}).`,
  6: 'Słupki: jak często plan da każdą decyzję przy prawdzie z suwaka (ze wzoru).',
  7: `Plan skrócony do tygodnia: odcinki od zera pokazują pełną szerokość przedziału przy ${W12}.`,
  8: 'Zabezpieczenie i sprawdziany dopisane: plan jest kompletny.',
  9: `Plan na ${fmtWeeks(WEEKS_PLAN)}: osiem pól, reguła decyzji i jej szanse przed startem.`,
};

function segmentsAt(phase: number): Segment[] {
  if (phase === 4) return [
    { key: 'odc1', length: PLAN1.mdeShown, y: 4.6, text: `MDE, ${fmtWeeks(WEEKS_SHORT)}: ${fmtMde(PLAN1.mdeShown)}`, color: 'muted' },
    { key: 'odc2', length: PLAN2.mdeShown, y: 3.2, text: `MDE, ${fmtWeeks(WEEKS_PLAN)}: ${fmtMde(PLAN2.mdeShown)}`, color: 'ink' },
  ];
  if (phase === 7) return [
    { key: 'odc1', length: PLAN1.widthShown, y: 4.6, text: `szerokość, ${fmtWeeks(WEEKS_SHORT)}: ${fmtWidth(PLAN1.widthShown)}`, color: 'muted' },
    { key: 'odc2', length: PLAN2.widthShown, y: 3.2, text: `szerokość, ${fmtWeeks(WEEKS_PLAN)}: ${fmtWidth(PLAN2.widthShown)}`, color: 'ink' },
  ];
  return [];
}

/** Przykładowy test: oszacowanie = prawda + z × błąd, przedział ± 1,96 błędu. */
export function exampleTest(z: number, truth: number, plan: PlanNumbers): { est: number; lo: number; hi: number; decision: DecisionId } {
  const est = truth + z * plan.se, half = Z_CI * plan.se;
  return { est, lo: est - half, hi: est + half, decision: decide(est - half, est + half, plan.threshold) };
}

function build(phase: number, env: Env, z: number | null, bands: number = phase >= 5 ? 1 : 0): SceneSpec {
  const plan = planAt(phase), weeks = weeksAt(phase), truth = truthOf(env);
  const ex = z !== null && phase !== 7 ? exampleTest(z, truth, plan) : null;
  const all = cardValues({ weeks, n: plan.n, threshold: THRESHOLD, rule: phase >= 5 });
  const values = all.map((v, i) => (phase >= FIELD_FROM[i] ? v : null));
  const actors: ActorSpec[] = [
    ...topActors({ plan, bands, threshold: phase >= 3, segments: segmentsAt(phase),
      intervals: ex ? [{ key: 'przyklad', lo: ex.lo, hi: ex.hi, est: ex.est, color: DECISION_COLOR[ex.decision] }] : undefined,
      intervalLabel: ex ? `przykładowy test: ${fmtFixed(ex.est, 2)}` : undefined }),
    ...cardActors(values, CURRENT[phase] ?? []),
  ];
  if (phase >= 6) actors.push(...barsActors(decisionProbs(truth, plan.se), barsTitle(truth, weeks)));
  return scene(actors, CAPTIONS[phase] + (ex ? ' Odcinek z kropką: jeden przykładowy test (w tym losowaniu).' : ''));
}

const setup = (): State => ({ phase: 0, z: null });
const view = (s: State, env: Env): SceneSpec => build(s.phase, env, s.z);
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ── wzory ──
const seFormula = (p: PlanNumbers): LiveFormula => ({
  result: { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) },
  expr: [{ label: 'rozrzut między graczami', value: p.sd, text: fmtNum(p.sd, 1) }, '× √(2 /', { label: 'gracze w grupie', value: p.n, text: fmtInt(p.n) }, ')'],
});
const mdeFormula = (p: PlanNumbers): LiveFormula => ({
  result: { label: `najmniejszy wykrywalny efekt, ${fmtWeeks(p.weeks)}`, value: MDE_MULT * p.se, text: fmtMde(p.mdeShown) },
  expr: [{ label: `mnożnik (${Z} + ${fmtFixed(Z_POWER, 2)})`, value: MDE_MULT, text: fmtFixed(MDE_MULT, 2) }, '×', { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) }],
});
const widthFormula = (p: PlanNumbers): LiveFormula => ({
  result: { label: `pełna szerokość przedziału, ${fmtWeeks(p.weeks)}`, value: 2 * Z_CI * p.seShown, text: fmtWidth(p.widthShown), tag: 'szerokosc' },
  expr: ['2', '×', { label: 'mnożnik 95%', value: Z_CI, text: fmtFixed(Z_CI, 2) }, '×', { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) }],
});
const edgeFormulas = (p: PlanNumbers): LiveFormula[] => [
  { result: { label: 'granica „dolna granica < −próg”', value: -p.threshold + Z_CI * p.se, text: fmtEdge(-p.threshold + Z_CI * p.seShown) },
    expr: [{ label: 'minus próg', value: -p.threshold, text: fmtNum(-p.threshold, 1) }, '+', { label: 'mnożnik 95%', value: Z_CI, text: fmtFixed(Z_CI, 2) }, '×', { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) }],
    note: 'Oszacowanie poniżej tej liczby: dolna granica przedziału leży poniżej −próg.' },
  { result: { label: 'granica „górna granica < 0”', value: -Z_CI * p.se, text: fmtEdge(-Z_CI * p.seShown) },
    expr: [{ label: 'minus mnożnik 95%', value: -Z_CI, text: fmtFixed(-Z_CI, 2) }, '×', { label: 'błąd różnicy', value: p.se, text: fmtSe(p.seShown) }],
    note: 'Oszacowanie poniżej tej liczby: górna granica przedziału leży poniżej zera.' },
];
const probFormula = (p: PlanNumbers, truth: number): LiveFormula => ({
  result: { label: 'szansa „wydajemy”', value: decisionProbs(truth, p.se).wydajemy, text: fmtProb(decisionProbs(truth, p.se).wydajemy), tag: 'wydajemy' },
  expr: ['szansa, że oszacowanie wypadnie poniżej', { label: 'granicy pasa „wydajemy”', value: p.a, text: fmtEdge(p.aShown) }, '(przy', { label: 'prawdziwym efekcie', value: truth, text: fmtEffect(truth) }, 'i', { label: 'błędzie różnicy', value: p.se, text: fmtSe(p.seShown) }, ')'],
});

const fmtPlanWeeks = (w: number): string => `${fmtInt(w)} ${plural(w, 'pełny tydzień', 'pełne tygodnie', 'pełnych tygodni')}`;
const probsText = (truth: number, p: PlanNumbers): string => {
  const pr = decisionProbs(truth, p.se);
  return `wydajemy ${fmtProb(pr.wydajemy)}, za mała ${fmtProb(pr['za-mala'])}, nierozstrzygnięty ${fmtProb(pr.nierozstrz)}, brak ważnej poprawy ${fmtProb(pr.brak)}`;
};
const Z = fmtFixed(Z_CI, 2);
const exampleText = (s: State, env: Env, p: PlanNumbers): string => {
  if (s.z === null) return '';
  const ex = exampleTest(s.z, truthOf(env), p);
  return `w tym losowaniu oszacowanie ${fmtFixed(ex.est, 2)}, przedział od ${fmtFixed(ex.lo, 2)} do ${fmtFixed(ex.hi, 2)}, decyzja „${DECISION_NAME[ex.decision]}”`;
};
const middleName = (p: PlanNumbers): string => (p.middle ? `„${DECISION_NAME[p.middle]}”` : 'żadnej decyzji');

// ── predykcja przed skróceniem do tygodnia ──
const predictWeek: PredictTask = {
  kind: 'predykcja', id: PREDICT_WEEK, title: 'skracamy test do tygodnia',
  prompt: `Przy ${fmtCountCase(WEEKS_PLAN, 'tygodniu', 'tygodniach')} plan daje trzy możliwe decyzje. **Skracamy test do tygodnia. Która decyzja stanie się możliwa, a która zniknie?**`,
  input: { type: 'choice', options: [
    { id: 'zamiana', text: 'pojawi się „nierozstrzygnięty”, zniknie „za mała”' },
    { id: 'wszystkie', text: 'wszystkie cztery zostaną, tylko trafne będą rzadsze' },
    { id: 'odwrotnie', text: 'zniknie „nierozstrzygnięty”, pojawi się „za mała”' },
  ] },
  hints: [
    'Pomyśl o szerokości przedziału: krótszy test to mniej graczy, więc szerszy przedział.',
    `„Nierozstrzygnięty” wymaga przedziału, który jednocześnie zawiera 0 i sięga poniżej −${fmtThr(THRESHOLD)}, czyli jest szerszy niż próg.`,
    `Szerokość przy tygodniu = 2 × ${Z} × ${fmtSe(PLAN1.seShown)} = ${fmtWidth(PLAN1.widthShown)}, więcej niż próg ${fmtThr(THRESHOLD)}; przy 2 tygodniach 2 × ${Z} × ${fmtSe(PLAN2.seShown)} = ${fmtWidth(PLAN2.widthShown)}, mniej niż próg.`,
  ],
  explanation: 'Przedział szerszy od progu może naraz zawierać zero i sięgać poniżej minus progu, więc pojawia się „nierozstrzygnięty”; taki przedział nie zmieści się też cały między minus progiem a zerem, więc „za mała” znika.',
  reveal: (answer) => {
    const truthText = `pojawia się ${middleName(PLAN1)}, znika ${middleName(PLAN2)}`;
    if (answer === 'zamiana') return { truthText, verdict: 'trafione', comment: `Tak. Szerokość ${fmtWidth(PLAN1.widthShown)} przekracza próg ${fmtThr(THRESHOLD)}, więc przedział może objąć naraz 0 i −1.` };
    if (answer === 'odwrotnie') return { truthText, verdict: 'daleko', comment: 'Kierunek jest odwrotny: krótszy test to szerszy przedział, a szeroki przedział nie zmieści się cały między −1 a 0.' };
    return { truthText, verdict: 'daleko', comment: 'Zbiór możliwych decyzji zależy od szerokości przedziału, nie tylko od szans. Przy jednej liczebności możliwe są dokładnie trzy decyzje.' };
  },
  samples: { correct: 'zamiana', wrong: 'wszystkie' },
};

const steps: Array<Step<State>> = [
  { id: 'decyzja', title: 'Plan zaczyna się od decyzji',
    what: `Wypełniamy dwa pierwsze pola [[plan analizy ustalony z góry|planu analizy ustalonego z góry]]. Pole 1: [[pytanie decyzyjne]] z lekcji 13.1 — wydać build 1.7 słabemu sprzętowi czy nie. Pole 2: [[metryka główna]] (primary metric) z karty z lekcji 13.1 — przycięcia na godzinę gry gracza (suma przycięć / suma godzin gracza w oknie). W grupie na buildzie 1.6 to średnio ${fmtNum(RATE_HOLDOUT, 1)} na godzinę, przed buildem 1.6 było ${fmtNum(RATE_BEFORE, 1)}.`,
    why: 'Bez tych dwóch pól nie da się powiedzieć, który wynik jest „dobry”: nie wiadomo, jaką liczbę porównujemy i jakie działanie od niej zależy.',
    apply: go(1) },
  { id: 'jednostka', title: 'Jednostka i porównanie',
    what: 'Pole 3: jednostka = gracz. Graczy przydzielamy do grup skrótem identyfikatora, więc i liczymy na graczach: [[jednostka losowania]] wyznacza [[jednostka analizy|jednostkę analizy]]. Pole 4: porównanie = [[grupa wstrzymana]] (holdout group) na buildzie 1.6 w tych samych dniach; test: różnica średnich graczy z przedziałem Welcha (zob. 8.B3), bootstrap po graczach jako sprawdzenie (zob. 6.9).',
    why: 'Gdyby liczyć na sesjach, gracz z wieloma sesjami miałby wiele głosów, a sesje jednego gracza nie są niezależne. Grupa wstrzymana zastępuje świat bez zmiany: te same dni, ten sam sprzęt, tylko build inny (zob. 11.2).',
    apply: go(2) },
  { id: 'prog', title: 'Próg ważności przed danymi',
    what: `Pole 6, część pierwsza: [[próg ważności]] = ${fmtThr(THRESHOLD)} przycięcia na godzinę. Mniejsza poprawa nie zwraca kosztu dłuższego ładowania. Na osi to akcentowa linia na −${fmtThr(THRESHOLD)}.`,
    why: 'Próg ustalony po obejrzeniu wyniku zawsze wypada tak, żeby wynik go „przekroczył” (zob. 7.12, pułapka „margines ustalę później”). Zapisany wcześniej jest zobowiązaniem, którego dane nie mogą przesunąć.',
    apply: go(3) },
  { id: 'liczebnosc', title: 'Liczebność: czy plan w ogóle może rozstrzygnąć?',
    what: `Pole 5: okno ${fmtWeeks(WEEKS_PLAN)}, ${fmtInt(PLAN2.n)} graczy na grupę. Rozrzut przycięć na godzinę między graczami bierzemy z historii buildu 1.6 sprzed testu: ${fmtNum(SD_PLAYERS, 1)} na godzinę. Z danych testu nie możemy go wziąć, bo jeszcze ich nie ma. Błąd różnicy = rozrzut × √(2 / gracze w grupie) = ${fmtNum(SD_PLAYERS, 1)} × √(2 / ${fmtInt(PLAN2.n)}) = ${fmtSe(PLAN2.seShown)}. [[najmniejszy wykrywalny efekt|Najmniejszy wykrywalny efekt]] (MDE) = ${fmtFixed(MDE_MULT, 2)} × ${fmtSe(PLAN2.seShown)} = ${fmtMde(PLAN2.mdeShown)}, mniej niż próg ${fmtThr(THRESHOLD)}. Przy tygodniu (${fmtInt(PLAN1.n)} graczy na grupę): ${fmtFixed(MDE_MULT, 2)} × ${fmtSe(PLAN1.seShown)} = ${fmtMde(PLAN1.mdeShown)} — też mniej niż próg, ale z mniejszym zapasem.`,
    why: `Mnożnik ${fmtFixed(MDE_MULT, 2)} to ${Z} (dwustronnie 5%) plus ${fmtFixed(Z_POWER, 2)} (moc 80%). Efekt równy progowi jest większy niż MDE, więc plan wykryje go z mocą ponad 80%. Gdyby MDE był większy od progu, test mógłby przeoczyć właśnie ten efekt, na którym nam zależy.`,
    formulas: () => [seFormula(PLAN2), mdeFormula(PLAN2), mdeFormula(PLAN1)],
    apply: go(4) },
  { id: 'regula', title: 'Reguła decyzji',
    what: `Pole 6, część druga: [[reguła decyzji]] (decision rule) — zapisane z góry przyporządkowanie „gdzie leży przedział → co robimy”. Dwa pytania o przedział 95% dla różnicy „build 1.7 − build 1.6”: czy górna granica < 0? czy dolna granica < −${fmtThr(THRESHOLD)}? Tak i tak → wydajemy. Tylko pierwsze → za mała (poprawa pewna, ale nawet jej optymistyczny koniec nie sięga progu), nie wydajemy. Tylko drugie → [[wynik nierozstrzygnięty]] (inconclusive result): jedno zapisane przedłużenie o tydzień. Jeśli po nim przedział dalej obejmuje i 0, i −${fmtThr(THRESHOLD)}, nie wydajemy (ważnej poprawy nie wykazano) i więcej nie przedłużamy. Żadne → brak ważnej poprawy, nie wydajemy (a gdy dolna granica > 0 — pogorszenie, cofamy). Na osi pasy: przy 2 tygodniach oszacowanie poniżej ${fmtEdge(PLAN2.aShown)} → wydajemy, od ${fmtEdge(PLAN2.aShown)} do ${fmtEdge(PLAN2.bShown)} → ${DECISION_NAME[PLAN2.middle ?? 'brak']}, powyżej ${fmtEdge(PLAN2.bShown)} → brak ważnej poprawy.`,
    why: `Decyzja przestaje zależeć od tego, jak bardzo podoba nam się wynik: każde możliwe położenie przedziału ma już przypisane działanie. Granice pasów to te same dwa pytania przeliczone na oszacowanie: przedział sięga ${Z} błędu w każdą stronę.`,
    formulas: () => edgeFormulas(PLAN2),
    apply: go(5),
    animate: { duration: 1.6, lead: 'Rysujemy na osi pasy czterech decyzji.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : build(5, env, next.z, ease(t))) } },
  { id: 'szanse', title: 'Co zrobi ten plan', controls: ['truth'],
    what: (s, env) => `Słupki pokazują, jak często plan na ${fmtWeeks(WEEKS_PLAN)} da każdą decyzję, zanim zobaczymy dane. Przy prawdzie z suwaka (${fmtEffect(truthOf(env))}): ${probsText(truthOf(env), PLAN2)}. Kotwice: prawda 0 → wydajemy ${fmtProb(decisionProbs(0, PLAN2.se).wydajemy)}; prawda −${fmtThr(THRESHOLD)} → wydajemy ${fmtProb(decisionProbs(-THRESHOLD, PLAN2.se).wydajemy)}. Przesuń suwak „prawdziwy efekt”. Odcinek z kropką to jeden przykładowy test z tego planu: ${exampleText(s, env, PLAN2)}.`,
    why: `Znając szanse decyzji przed startem, wiemy, ile ryzykujemy błędnym wydaniem (wydajemy przy prawdzie 0) i błędnym odrzuceniem (nie wydajemy przy prawdzie równej progowi) — i czy warto czekać dłużej.

Ta reguła wydaje poprawkę, gdy poprawa o co najmniej ${fmtThr(THRESHOLD)} jest możliwa (dolna granica poniżej −${fmtThr(THRESHOLD)}), a nie pewna. Dlatego przy prawdzie ${fmtEffect(-THRESHOLD / 2)}, czyli połowie progu, wydaje w ${fmtProb(decisionProbs(-THRESHOLD / 2, PLAN2.se).wydajemy)} przypadków. Kto chce wydawać tylko przy pewnej poprawie o co najmniej ${fmtThr(THRESHOLD)}, zapisuje regułę „górna granica < −${fmtThr(THRESHOLD)}” i potrzebuje dłuższego testu.`,
    formulas: (_s, env) => [probFormula(PLAN2, truthOf(env))],
    apply: (s, env) => ({ ...s, phase: 6, z: env.rng(STREAM_SIM).normal(0, 1) }) },
  { id: 'szerokosc', title: 'Szerokość przedziału a próg', controls: ['truth'], predict: predictWeek,
    what: (_s, env) => `Skracamy plan do tygodnia. Pełna szerokość = 2 × ${Z} × błąd: tydzień 2 × ${Z} × ${fmtSe(PLAN1.seShown)} = ${fmtWidth(PLAN1.widthShown)}, 2 tygodnie 2 × ${Z} × ${fmtSe(PLAN2.seShown)} = ${fmtWidth(PLAN2.widthShown)}. Przy tygodniu szerokość przekracza próg ${fmtThr(THRESHOLD)}: pas środkowy to teraz ${middleName(PLAN1)}, a ${middleName(PLAN2)} jest niemożliwa. Szanse przy prawdzie ${fmtEffect(truthOf(env))}: ${probsText(truthOf(env), PLAN1)}.`,
    why: 'Gdy szerokość jest mniejsza od progu, przedział nie może naraz zawierać 0 i sięgać poniżej −próg, więc wynik nierozstrzygnięty jest niemożliwy. Stąd prosta reguła planowania: zbieraj tak długo, aż szerokość przedziału spadnie poniżej progu ważności, a nie „aż wyjdzie istotnie”.',
    formulas: () => [widthFormula(PLAN1), widthFormula(PLAN2)],
    apply: go(7) },
  { id: 'zabezpieczenia', title: 'Zabezpieczenia i sprawdziany', controls: ['truth'],
    what: `Wracamy do ${fmtCountCase(WEEKS_PLAN, 'tygodnia', 'tygodni')}. Pole 7: [[metryka zabezpieczająca]] (guardrail metric) — czas ładowania Areny na słabym sprzęcie nie gorszy o więcej niż ${fmtNum(LOAD_MARGIN_S)} s — [[test „nie gorzej niż”]] (zob. 7.12). Pole 8: [[sprawdzian wiarygodności|sprawdziany wiarygodności]] (validity checks) z zapisanym kryterium porażki: proporcja graczy 50/50 (p < ${fmtNum(SRM_P, 3)} → analiza wstrzymana do wyjaśnienia, [[niezgodność proporcji próby]]); tydzień [[test a/a|A/A]] na tym samym podziale przed startem; [[metryka placebo]] (placebo metric) — przycięcia na mocnym sprzęcie, których build 1.7 nie dotyka, więc oczekiwana zmiana to 0.`,
    why: 'Sprawdzian wymyślony po wyniku wybiera się tak, żeby przeszedł (zob. 11.14). Zapisany z góry razem z tym, co oznacza porażka, może wynik naprawdę zatrzymać.',
    apply: go(8) },
  { id: 'odpowiedz', title: 'Odpowiedź', controls: ['truth'],
    what: `Plan na ${fmtPlanWeeks(WEEKS_PLAN)}, ${fmtInt(PLAN2.n)} graczy na grupę: MDE ${fmtMde(PLAN2.mdeShown)} < próg ${fmtThr(THRESHOLD)}, szerokość ${fmtWidth(PLAN2.widthShown)} < ${fmtThr(THRESHOLD)}, więc wynik nierozstrzygnięty jest niemożliwy. Przy efekcie równym progowi plan wyda poprawkę w ${fmtProb(decisionProbs(-THRESHOLD, PLAN2.se).wydajemy)} przypadków, przy braku efektu — w ${fmtProb(decisionProbs(0, PLAN2.se).wydajemy)}. Zapisane: pytanie, metryka, jednostka, porównanie, okno, reguła decyzji, zabezpieczenie i trzy sprawdziany.`,
    why: 'Dwa tygodnie wystarczą: plan może rozstrzygnąć każdy wynik i rzadko się myli na brzegach. Wynik testu i jego raport opisuje lekcja 13.3.',
    apply: go(9) },
];

const lesson: Lesson<State> = {
  id: '13.2', title: 'Poprawka z buildu 1.7 wchodzi w poniedziałek — co musi być zapisane, zanim zobaczymy pierwszą liczbę?',
  part: 13, level: 'rdzeń', requires: ['13.1'], defaultSeed: DEFAULT_SEED_X,
  question: `Build 1.7 ma cofnąć skutek buildu 1.6 z lekcji 13.1: przycięcia na słabym sprzęcie wzrosły z ${fmtNum(RATE_BEFORE)} do ${fmtNum(RATE_HOLDOUT)} na godzinę gry. Zespół włączy build 1.7 połowie graczy na słabym sprzęcie, druga połowa zostaje na buildzie 1.6. Poprawka ma koszt (dłuższe ładowanie), więc wydamy ją wszystkim tylko wtedy, gdy poprawa będzie pewna i może sięgać co najmniej ${fmtNum(THRESHOLD)} na godzinę. **Co trzeba zapisać, zanim przyjdą dane — i czy ${fmtWeeks(WEEKS_PLAN)} wystarczą, żeby wynik w ogóle mógł rozstrzygnąć?**`,
  params: [{ id: 'truth', label: 'prawdziwy efekt', help: 'Prawdziwa różnica „build 1.7 − build 1.6” w przycięciach na godzinę (ujemna = poprawa).', kind: 'slider', default: DEFAULT_TRUTH, min: -2, max: 0.5, step: 0.1, format: fmtEffect }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;

