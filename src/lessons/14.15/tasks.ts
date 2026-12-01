import { makeEnv } from '../../engine/env';
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, OverlaySpec, Task } from '../../engine/types';
import { impurity } from '../../stats/predict';
import {
  ALL12, DEFAULT_SEED_X, DEPTH_MAX, DEPTH_MAX_SANDBOX, LEFT12, N12, POP_TEST, POP_TRAIN, Q, ROWS_BRANCH, ROWS_LEAF, STEP_IDX, bestDepths, curveOf,
  drawWorld, evalTree, fitTree, importanceAt, splitStats, type Curve,
} from './model';
import { CHART_SMALL, chartScene, fmtAuc, fmtG, handScene } from './scene';

const g = (k: number, n: number): number => impurity([k, n - k]);
/** „1 − 4 / 5 × 4 / 5 − 1 / 5 × 1 / 5 = 0,320” — nieczystość grupy z k odchodzącymi na n. */
const giniText = (k: number, n: number, f: (x: number) => string = fmtG): string => `1 − ${k} / ${n} × ${k} / ${n} − ${n - k} / ${n} × ${n - k} / ${n} = ${f(g(k, n))}`;

const S_ROOT = splitStats(ALL12, Q.sesja), S_SLABY = splitStats(ALL12, Q.slaby), S_ARENA = splitStats(ALL12, Q.arenaMala);
const S_BR = splitStats(ROWS_BRANCH, Q.slaby);
/** Świat ziarna domyślnego: z niego liczone są klucze zadań 3 i 4 (liczby w treści nie zależą od ziarna wybranego przez użytkownika). */
const W = drawWorld(makeEnv(DEFAULT_SEED_X, {})), T = fitTree(W, STEP_IDX, 1);

// ───────────── zadanie 1: studium — drzewo ręcznie na 12 graczach ─────────────

const handDemo = (phase: number, overlays?: OverlaySpec[]): Demo<Record<string, never>> => ({
  params: [], init: () => ({}), view: () => handScene({ phase, ...(overlays ? { overlays } : {}) }),
});
const P = LEFT12 / N12;

const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.15-z1a', title: 'Nieczystość korzenia',
  prompt: `Na scenie jest ${fmtInt(N12)} graczy z ostatniego miesiąca: ${fmtInt(LEFT12)} odeszło, ${fmtInt(N12 - LEFT12)} zostało. Ile wynosi nieczystość Giniego grupy wszystkich tych graczy?`,
  answer: S_ROOT.before, tolerance: 0.005, answerText: fmtG(S_ROOT.before),
  mistakes: [
    { value: P, message: 'To udział odchodzących. Nieczystość Giniego bierze kwadraty udziałów obu grup i odejmuje je od 1.' },
    { value: 1 - P * P, message: 'Odjęty jest kwadrat udziału tylko jednej grupy. Odejmujemy kwadraty udziałów obu grup: odchodzących i zostających.' },
  ],
  hints: [
    'Zacznij od udziałów: jaka część z grupy odeszła, a jaka została?',
    'nieczystość = 1 − (udział odchodzących razy on sam) − (udział zostających razy on sam).',
    `udziały: ${LEFT12} / ${N12} = ${fmtG(P)} i ${N12 - LEFT12} / ${N12} = ${fmtG(1 - P)}; nieczystość = 1 − ${fmtG(P * P)} − ${fmtG((1 - P) ** 2)} = ${fmtG(S_ROOT.before)}.`,
  ],
  solution: [
    `udziały: ${LEFT12} / ${N12} = ${fmtG(P)} i ${N12 - LEFT12} / ${N12} = ${fmtG(1 - P)}`,
    `kwadraty: ${LEFT12} / ${N12} × ${LEFT12} / ${N12} = ${fmtG(P * P)} i ${N12 - LEFT12} / ${N12} × ${N12 - LEFT12} / ${N12} = ${fmtG((1 - P) ** 2)}`,
    `nieczystość = 1 − ${fmtG(P * P)} − ${fmtG((1 - P) ** 2)} = ${fmtG(S_ROOT.before)}`,
  ],
  explanation: `Nieczystość korzenia to ${fmtG(S_ROOT.before)}: grupa jest wymieszana prawie pół na pół, a pół na pół dałoby ${fmtNum(0.5, 1)}.`,
  demo: handDemo(0),
  samples: { correct: fmtG(S_ROOT.before), wrong: fmtG(P) },
};

const z1b: NumericTask = {
  kind: 'liczbowe', id: '14.15-z1b', title: 'Spadek dla „słaby sprzęt” w korzeniu',
  prompt: `Rozważamy pytanie „${Q.slaby.text}” dla wszystkich ${fmtInt(N12)} graczy. W grupie „tak” jest ${fmtInt(S_SLABY.yesN)} graczy, z których ${fmtInt(S_SLABY.yesLeft)} odeszło. W grupie „nie” jest ${fmtInt(S_SLABY.noN)} graczy, z których ${fmtInt(S_SLABY.noLeft)} odszedł. Ile wynosi spadek nieczystości po tym podziale?`,
  answer: S_SLABY.drop, tolerance: 0.005, answerText: fmtG(S_SLABY.drop),
  mistakes: [
    { value: S_SLABY.after, message: 'To nieczystość po podziale. Spadek to nieczystość przed podziałem minus ta liczba.' },
    { value: S_SLABY.before - (S_SLABY.impYes + S_SLABY.impNo) / 2, tolerance: 0.001, message: 'Grupy „tak” i „nie” mają różną liczbę graczy. Średnią nieczystości trzeba ważyć liczbą graczy w grupie.' },
  ],
  hints: [
    'Nieczystość po podziale to średnia nieczystości dwóch grup. Policz najpierw nieczystość grupy „tak” i grupy „nie”.',
    `Grupa „tak”: ${S_SLABY.yesLeft} z ${S_SLABY.yesN}. Grupa „nie”: ${S_SLABY.noLeft} z ${S_SLABY.noN}. Średnia ważona liczbą graczy: (${S_SLABY.yesN} × nieczystość „tak” + ${S_SLABY.noN} × nieczystość „nie”) / ${S_SLABY.n}.`,
    `„tak”: ${giniText(S_SLABY.yesLeft, S_SLABY.yesN)}; „nie”: ${giniText(S_SLABY.noLeft, S_SLABY.noN)}; po = (${S_SLABY.yesN} × ${fmtG(S_SLABY.impYes)} + ${S_SLABY.noN} × ${fmtG(S_SLABY.impNo)}) / ${S_SLABY.n} = ${fmtG(S_SLABY.after)}; spadek = ${fmtG(S_SLABY.before)} − ${fmtG(S_SLABY.after)} = ${fmtG(S_SLABY.drop)}.`,
  ],
  solution: [
    `grupa „tak”: ${giniText(S_SLABY.yesLeft, S_SLABY.yesN)}`,
    `grupa „nie”: ${giniText(S_SLABY.noLeft, S_SLABY.noN)}`,
    `po podziale: (${S_SLABY.yesN} × ${fmtG(S_SLABY.impYes)} + ${S_SLABY.noN} × ${fmtG(S_SLABY.impNo)}) / ${S_SLABY.n} = ${fmtG(S_SLABY.after)}`,
    `spadek = ${fmtG(S_SLABY.before)} − ${fmtG(S_SLABY.after)} = ${fmtG(S_SLABY.drop)}`,
  ],
  explanation: `Ten spadek (${fmtG(S_SLABY.drop)}) jest drugi co do wielkości. Pierwszy ma „${Q.sesja.text}” (${fmtG(S_ROOT.drop)}), więc algorytm wybierze je.`,
  demo: handDemo(0),
  samples: { correct: fmtG(S_SLABY.drop), wrong: fmtG(S_SLABY.after) },
};

const z1c: ChoiceTask = {
  kind: 'wybor', id: '14.15-z1c', title: 'Które cięcie wybierze algorytm',
  prompt: `Spadek nieczystości po pytaniu „${Q.slaby.text}” to ${fmtG(S_SLABY.drop)}. Dla „${Q.sesja.text}” i „${Q.arenaMala.text}” policzyliśmy spadki w tabeli. Które pytanie algorytm wybierze na korzeń drzewa?`,
  options: [
    { id: 'sesja', text: `„${Q.sesja.text}”`, correct: true, why: `Ma największy spadek: ${fmtG(S_ROOT.before)} − ${fmtG(S_ROOT.after)} = ${fmtG(S_ROOT.drop)}, więcej niż ${fmtG(S_SLABY.drop)} dla sprzętu.` },
    { id: 'slaby', text: `„${Q.slaby.text}”`, correct: false, why: 'Kusi, bo sprzęt wygląda najczytelniej i spadek jest blisko. Ale algorytm bierze największy spadek, a nie najczytelniejszą cechę, a inne pytanie ma większy.' },
    { id: 'arena', text: `„${Q.arenaMala.text}”`, correct: false, why: `Kusi, bo to pytanie wydziela dwóch graczy, którzy na pewno odeszli. Ale zostawia ${fmtInt(S_ARENA.noN)} graczy prawie tak samo wymieszanych jak wcześniej, więc spadek jest mały.` },
  ],
  hints: ['Algorytm patrzy tylko na spadek nieczystości.', 'Wybierze pytanie, po którym średnia ważona nieczystość obu grup jest najmniejsza.', `Spadki: „${Q.sesja.text}” ${fmtG(S_ROOT.drop)}, „${Q.slaby.text}” ${fmtG(S_SLABY.drop)}, „${Q.arenaMala.text}” ${fmtG(S_ARENA.drop)}.`],
  explanation: `Największy spadek ma „${Q.sesja.text}” i to ono zostaje korzeniem drzewa.`,
  samples: { correct: ['sesja'], wrong: ['slaby'] },
};

const z1d: NumericTask = {
  kind: 'liczbowe', id: '14.15-z1d', title: 'Spadek w prawej gałęzi',
  prompt: `Po cięciu „${Q.sesja.text}” prawa gałąź ma ${fmtInt(S_BR.n)} graczy, z których ${fmtInt(S_ROOT.noLeft)} odeszło (nieczystość ${fmtG(S_BR.before)}). Pytanie „${Q.slaby.text}” dzieli ją na grupę „tak” (${fmtInt(S_BR.yesN)} graczy, ${fmtInt(S_BR.yesLeft)} odeszło) i grupę „nie” (${fmtInt(S_BR.noN)} graczy, ${fmtInt(S_BR.noLeft)} odeszło). Ile wynosi spadek nieczystości w tej gałęzi?`,
  answer: S_BR.drop, tolerance: 0.005, answerText: fmtG(S_BR.drop),
  mistakes: [
    { value: S_BR.after, message: 'To nieczystość po podziale. Spadek to nieczystość przed podziałem minus ta liczba.' },
    { value: S_BR.impYes, message: 'To nieczystość samej grupy „tak”. Spadek porównuje nieczystość gałęzi przed podziałem ze średnią ważoną obu grup po podziale.' },
  ],
  hints: [
    'Grupa „nie” jest jednolita, więc jej nieczystość to 0.',
    `Nieczystość po podziale to ${S_BR.yesN} / ${S_BR.n} nieczystości grupy „tak”, bo grupa „nie” nic nie dokłada.`,
    `„tak”: ${giniText(S_BR.yesLeft, S_BR.yesN)}; po = ${S_BR.yesN} / ${S_BR.n} × ${fmtG(S_BR.impYes)} = ${fmtG(S_BR.after)}; spadek = ${fmtG(S_BR.before)} − ${fmtG(S_BR.after)} = ${fmtG(S_BR.drop)}.`,
  ],
  solution: [
    `grupa „tak”: ${giniText(S_BR.yesLeft, S_BR.yesN)}; grupa „nie”: 0`,
    `po podziale: ${S_BR.yesN} / ${S_BR.n} × ${fmtG(S_BR.impYes)} = ${fmtG(S_BR.after)}`,
    `spadek = ${fmtG(S_BR.before)} − ${fmtG(S_BR.after)} = ${fmtG(S_BR.drop)}`,
  ],
  explanation: `Podział po sprzęcie zmniejsza nieczystość gałęzi o ${fmtG(S_BR.drop)}. To najlepsze pytanie w tej gałęzi.`,
  demo: handDemo(3, []),
  samples: { correct: fmtG(S_BR.drop), wrong: fmtG(S_BR.after) },
};

const z1e: ChoiceTask = {
  kind: 'wybor', id: '14.15-z1e', title: 'Czy dzielić dalej',
  prompt: `Po drugim cięciu zostaje liść z trzema graczami (${fmtInt(ROWS_LEAF[0] + 1)}, ${fmtInt(ROWS_LEAF[1] + 1)} i ${fmtInt(ROWS_LEAF[2] + 1)}): dwóch odeszło, jeden został. Pytanie „${Q.arena9.text}” rozdzieliłoby ich idealnie. Czy dzielić dalej?`,
  options: [
    { id: 'nie', text: 'Nie: to cięcie stoi na jednym graczu, więc lepiej ustawić najmniejszy liść na 2–3 graczy', correct: true, why: `Pytanie „${Q.arena9.text}” rozdziela trójkę tylko dzięki graczowi ${fmtInt(ROWS_LEAF[2] + 1)}. Nowy gracz z grą w Arenie blisko ${fmtInt(Q.arena9.threshold)} min dostanie przypadkową odpowiedź. Najmniejszy liść co najmniej 2–3 graczy zabrania takich cięć.` },
    { id: 'tak', text: 'Tak: po tym cięciu drzewo nie myli się ani razu', correct: false, why: 'Kusi, bo zero pomyłek wygląda jak ideał. Ale na uczących drzewo zawsze da się doprowadzić do zera, więc to nic nie mówi o nowych graczach.' },
    { id: 'spadek', text: 'Tak: każde cięcie z dodatnim spadkiem nieczystości poprawia drzewo', correct: false, why: 'Kusi, bo spadek jest liczbą dodatnią. Ale na uczących graczach spadek jest dodatni zawsze, gdy jest co dzielić. Nie mówi, czy cięcie przetrwa na nowych graczach.' },
  ],
  hints: ['Zapytaj, na ilu graczach opiera się to cięcie.', 'Zero pomyłek na uczących można osiągnąć zawsze, jeśli pozwolimy dzielić do pojedynczych graczy.', 'Cięcie stoi na jednym graczu. Najmniejszy liść co najmniej 2–3 graczy go zabroni.'],
  explanation: `Nie dzielimy. Drzewo z tym cięciem zna tylko ${fmtInt(N12)} graczy, a jego ostatnia reguła opiera się na jednym z nich.`,
  samples: { correct: ['nie'], wrong: ['tak'] },
};

const z1: Task = {
  kind: 'studium', id: '14.15-z1', title: `Zbuduj drzewo ręcznie na ${fmtInt(N12)} graczach`,
  prompt: 'Zbuduj drzewo krok po kroku: policz nieczystość, spadek dla kandydatów, wybierz cięcie, powtórz w gałęzi i zdecyduj, kiedy przestać.',
  intro: `Dane to ${fmtInt(N12)} graczy z ostatniego miesiąca: sesja, słaby sprzęt, minuty w Arenie i to, czy odeszli. Etapy odblokowują się po kolei.`,
  stages: [z1a, z1b, z1c, z1d, z1e],
  hints: ['Nieczystość to 1 minus kwadraty udziałów obu grup.', 'Nieczystość po podziale to średnia ważona liczbą graczy. Wygrywa pytanie z największym spadkiem.', 'Etapy mają własne podpowiedzi z pełnymi rachunkami.'],
  explanation: 'Drzewo to powtarzany rachunek: dla każdego pytania spadek nieczystości, cięcie z największym spadkiem, ten sam rachunek w gałęziach. Przestajemy, gdy cięcie stoi na zbyt małej liczbie graczy.',
};

// ───────────── zadanie 2: spadek w prostym węźle ─────────────

const Z2 = { n: 10, left: 4, yesN: 4, yesLeft: 4, noN: 6, noLeft: 0 } as const;
const z2Before = g(Z2.left, Z2.n), z2Drop = z2Before;
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.15-z2', title: 'Spadek w węźle z dziesięcioma graczami',
  prompt: `Węzeł ma ${fmtInt(Z2.n)} graczy, z których ${fmtInt(Z2.left)} odchodzi. Podział daje grupę „tak” z ${fmtInt(Z2.yesN)} graczami (${fmtInt(Z2.yesLeft)} odchodzi) i grupę „nie” z ${fmtInt(Z2.noN)} graczami (nikt nie odchodzi). Ile wynosi spadek nieczystości Giniego?`,
  answer: z2Drop, tolerance: 0.005, answerText: fmtNum(z2Drop, 2),
  mistakes: [
    { value: (Z2.left / Z2.n) * (1 - Z2.left / Z2.n), message: 'To iloczyn udziałów obu grup. Nieczystość Giniego liczy się inaczej: jako 1 minus kwadraty udziałów.' },
    { value: Z2.left / Z2.n, message: 'To odsetek odchodzących w węźle, a nie spadek nieczystości.' },
  ],
  hints: [
    'Policz najpierw nieczystość węzła przed podziałem.',
    'Obie grupy po podziale są jednolite, więc ich nieczystość to 0, a średnia ważona zer też jest zerem.',
    `przed: ${giniText(Z2.left, Z2.n, (x) => fmtNum(x, 2))}; po: 0; spadek: ${fmtNum(z2Before, 2)} − 0 = ${fmtNum(z2Drop, 2)}.`,
  ],
  solution: [`przed podziałem: ${giniText(Z2.left, Z2.n, (x) => fmtNum(x, 2))}`, 'po podziale: obie grupy jednolite, nieczystość 0', `spadek: ${fmtNum(z2Before, 2)} − 0 = ${fmtNum(z2Drop, 2)}`],
  explanation: 'Podział, który zostawia dwie jednolite grupy, zeruje nieczystość, więc spadek jest równy całej nieczystości sprzed podziału.',
  samples: { correct: fmtNum(z2Drop, 2), wrong: fmtNum(Z2.left / Z2.n, 2) },
};

// ───────────── zadanie 3: najlepsza głębokość ─────────────

interface DepthTaskState { depth: number; curve: Curve; best: number[]; auc: number }
const z3demo: Demo<DepthTaskState> = {
  params: [{ id: 'maxDepth', label: 'Największa głębokość', kind: 'slider', default: DEPTH_MAX, min: 1, max: DEPTH_MAX_SANDBOX, step: 1, format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const w = drawWorld(env), curve = curveOf(w, STEP_IDX, fitTree(w, STEP_IDX, 1), DEPTH_MAX_SANDBOX), depth = typeof env.params.maxDepth === 'number' ? env.params.maxDepth : DEPTH_MAX;
    return { depth, curve, best: bestDepths(curve.test), auc: curve.test[depth - 1] };
  },
  view: (s) => chartScene({ ...CHART_SMALL, curve: s.curve, dMax: DEPTH_MAX_SANDBOX, marker: s.depth, forest: null, showBest: false }, 'Niebieska linia: AUC na uczących, pomarańczowa: na testowych. Przerywana linia pokazuje wybraną głębokość.'),
  readouts: (s) => [{ label: 'AUC testowe', text: fmtAuc(s.auc), value: s.auc, strong: true }, { label: 'AUC uczące', text: fmtAuc(s.curve.train[s.depth - 1]), value: s.curve.train[s.depth - 1] }],
};
const Z3_BEST = bestDepths(curveOf(W, STEP_IDX, T, DEPTH_MAX_SANDBOX).test)[0];
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.15-z3', title: 'Najlepsza głębokość drzewa',
  prompt: `Ustaw największą głębokość tak, żeby AUC na testowych (pomarańczowa linia) było najwyższe. Wystarczy trafić w okolice szczytu, z dokładnością do jednej głębokości.`,
  demo: z3demo,
  check: (state) => {
    const s = state as DepthTaskState, ok = s.best.some((b) => Math.abs(s.depth - b) <= 1);
    return ok
      ? { ok: true, status: `Głębokość ${fmtInt(s.depth)}: AUC testowe ${fmtAuc(s.auc)}. To okolice szczytu pomarańczowej linii.` }
      : { ok: false, status: `Głębokość ${fmtInt(s.depth)}: AUC testowe ${fmtAuc(s.auc)}. Na pomarańczowej linii są wyższe punkty.` };
  },
  hints: ['Patrz tylko na pomarańczową linię: szukasz jej najwyższego punktu.', 'Szczyt leży po lewej stronie wykresu: bardzo głębokie drzewa uczą się szumu.', 'Przesuwaj suwak po jednej głębokości i obserwuj odczyt „AUC testowe”, aż przestanie rosnąć.'],
  explanation: 'Najlepsze AUC na testowych wypada przy niewielkiej głębokości, a głębsze drzewa tylko lepiej pasują do uczących. Las losowy nie wymaga takiego strojenia: uśrednia wiele głębokich drzew.',
  samples: { correct: { maxDepth: Z3_BEST }, wrong: { maxDepth: DEPTH_MAX } },
};

// ───────────── zadanie 4: znajdź błąd w raporcie ─────────────

const ACC12 = evalTree(W, STEP_IDX, T, DEPTH_MAX).accTrain, IMP = importanceAt(T, Infinity);
const SHARE_SESJA = fmtPct(IMP[STEP_IDX.indexOf(0)]), SHARE_NUMER = fmtPct(IMP[STEP_IDX.indexOf(5)]);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.15-z4', title: 'Raport o drzewie i lesie',
  prompt: 'Raport analityka po uczeniu modeli odejść. Zaznacz zdania z błędem.',
  context: `Drzewa i las uczone na ${fmtInt(POP_TRAIN)} graczach, ${fmtInt(POP_TEST)} graczy odłożono do sprawdzenia.`,
  segments: [
    { id: 's1', text: `Drzewo głębokości ${fmtInt(DEPTH_MAX)} ma trafność ${fmtPct(ACC12)} na danych uczących, więc je wdrażamy.`, isError: true, why: 'Błąd: sam wynik jest prawdziwy, ale trafność na uczących nic nie mówi o nowych graczach. Głębokie drzewo dopasowuje się do szumu. Liczy się wynik na danych testowych.' },
    { id: 's2', text: `Ważność z nieczystości: sesja ${SHARE_SESJA}, numer gracza ${SHARE_NUMER}. Numer gracza zostawiamy, bo coś wnosi.`, isError: true, why: 'Błąd: ważność z nieczystości rośnie z liczbą możliwych cięć, więc numer gracza dostaje ją za sam przypadek. Trzeba sprawdzić ważność permutacyjną na danych testowych: dla numeru gracza wychodzi prawie zero.' },
    { id: 's3', text: `Las uczyliśmy na próbach bootstrapowych i oceniliśmy na odłożonych ${fmtInt(POP_TEST)} graczach.`, isError: false, why: 'Dobrze: odłożeni gracze nie brali udziału w uczeniu, więc ocena jest uczciwa.' },
    { id: 's4', text: 'Reguła z drzewa „słaby sprzęt → odchodzi” dowodzi, że wymiana sprzętu zatrzyma graczy.', isError: true, why: 'Błąd: model przewiduje, kto odejdzie, ale nie mówi, co się stanie po zmianie sprzętu. Do skutków zmiany potrzebny jest eksperyment albo rozumowanie przyczynowe (lekcja 11.5).' },
  ],
  correctReasoning: 'Trafność na uczących nie jest argumentem za modelem; ważność z nieczystości nie pokazuje wpływu cechy, więc o numerze gracza rozstrzyga ważność permutacyjna na testowych. Ocena lasu na odłożonych graczach jest poprawna. Reguła z drzewa opisuje związek w danych, a nie skutek zmiany sprzętu.',
  hints: ['Sprawdź, na jakich danych policzono każdą liczbę i co z niej wolno wywnioskować.', 'Jeden błąd wynika z oceny modelu na tych samych graczach, na których się uczył.', 'Błędne są zdania o trafności na uczących, o ważności numeru gracza i o wymianie sprzętu. Zdanie o lesie jest poprawne.'],
  explanation: 'Trzy zdania wyciągają z liczb za mocny wniosek: trafność na uczących, ważność z nieczystości i przewidywanie jako dowód skutku. Ocena na odłożonych graczach jest w porządku.',
  samples: { correct: ['s1', 's2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
