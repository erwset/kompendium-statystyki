/**
 * 14.15 — Drzewa decyzyjne i lasy. Kroki 1–4: dwunastu stałych graczy, drzewo budowane ręcznie (nieczystość Giniego);
 * kroki 5–7: 2 000 graczy ze świata (przeuczenie, las, ważność cech).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { treePredictClass } from '../../stats/predict';
import {
  ALL12, COLS12, DEFAULT_SEED_X, DEPTH_DEFAULT, DEPTH_MAX, FEATURES, FOREST_LEAF, FOREST_MTRY, FOREST_TREES, LEFT12, N12, ODSZEDL12, POP_N, POP_TEST,
  POP_TRAIN, Q, ROWS_BRANCH, ROWS_LEAF, STEP_IDX, bestDepths, curveOf, drawWorld, evalTree, fitTree, forestOf, importance12, importanceAt, permAt,
  splitStats, stepNo, tree12, ARENA12, type Curve, type ForestSummary, type SplitStats,
} from './model';
import { BARS_STEPS, CHART_STEPS, barsScene, chartScene, fmtAuc, fmtG, handOverlays, handScene, importanceTable } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** 0 = ekran z pytaniem; 1–4 = drzewo ręczne; 5 = przeuczenie; 6 = las; 7 = ważność. */
  phase: number;
  depth: number;
  minLeaf: number;
  curve: Curve | null;
  forest: ForestSummary | null;
  gini: number[] | null;
  perm: number[] | null;
  /** AUC na testowych drzewa bez ograniczeń z kroku 7 (do zdania o szumie ważności permutacyjnej). */
  permAuc: number | null;
}

export const PREDICT_SPLIT = '14.15-p-podzial', PREDICT_IMP = '14.15-p-waznosc';
const NAMES_STEPS = STEP_IDX.map((j) => FEATURES[j]);
const IMP12 = importance12();
const S_ROOT = splitStats(ALL12, Q.sesja), S_SLABY = splitStats(ALL12, Q.slaby), S_ARENA = splitStats(ALL12, Q.arenaMala);
const S_BR = splitStats(ROWS_BRANCH, Q.slaby), S_LEAF = splitStats(ROWS_LEAF, Q.arena9), S_LEAF36 = splitStats(ROWS_LEAF, Q.sesja36);
const MISTAKES12 = (() => { const t = tree12(); return treePredictClass(t, COLS12.map((c) => Float64Array.from(c))).filter((p, i) => p !== ODSZEDL12[i]).length; })();
const numbersOf = (rows: readonly number[]): string => fmtList(rows.map((i) => fmtInt(i + 1)));

const setup = (_env: Env): State => ({ phase: 0, depth: DEPTH_DEFAULT, minLeaf: 1, curve: null, forest: null, gini: null, perm: null, permAuc: null });

const captions: Record<number, string> = {
  5: 'Niebieska linia: AUC na uczących, pomarańczowa: na testowych. Przerywana pionowa linia to głębokość z suwaka, a duże kółko to najwyższe AUC testowe.',
  6: 'Pozioma linia to AUC lasu na testowych: jedna liczba, bez dobierania głębokości.',
  7: 'Po lewej ważność z nieczystości, po prawej permutacyjna; tabela w rogu dotyczy drzewa z dwunastu graczy.',
};

function view(s: State): SceneSpec {
  if (s.phase <= 4) return handScene({ phase: s.phase });
  const c = s.curve as Curve;
  if (s.phase <= 6) {
    return chartScene({ ...CHART_STEPS, curve: c, dMax: DEPTH_MAX, marker: s.depth, forest: s.phase >= 6 && s.forest ? s.forest.aucTest : null, best: bestDepths(c.test)[0] }, captions[s.phase]);
  }
  return barsScene({ ...BARS_STEPS, names: NAMES_STEPS, gini: s.gini as number[], perm: s.perm as number[] }, captions[7], [importanceTable(IMP12.rows, IMP12.total)]);
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => (tag ? { label, value, text, tag } : { label, value, text });

function giniFormula(): LiveFormula {
  const p = LEFT12 / N12, q = 1 - p, a = p * p, b = q * q;
  return {
    result: term('nieczystość Giniego', 1 - a - b, fmtG(1 - a - b)),
    expr: ['1', '−', term('udział odchodzących razy on sam', a, fmtG(a), 'odszedl'), '−', term('udział zostających razy on sam', b, fmtG(b), 'zostal')],
    note: `Udział razy on sam to kwadrat udziału: ${LEFT12} / ${N12} × ${LEFT12} / ${N12} = ${fmtG(a)} i ${N12 - LEFT12} / ${N12} × ${N12 - LEFT12} / ${N12} = ${fmtG(b)}.`,
  };
}
/** Nieczystość po podziale: średnia nieczystości grupy „tak” i „nie” ważona liczbą graczy. */
function afterFormula(s: SplitStats): LiveFormula {
  return {
    result: term('nieczystość po podziale', s.after, fmtG(s.after)),
    expr: ['(', term('graczy w grupie „tak”', s.yesN, fmtInt(s.yesN)), '×', term('nieczystość grupy „tak”', s.impYes, fmtG(s.impYes)), '+',
      term('graczy w grupie „nie”', s.noN, fmtInt(s.noN)), '×', term('nieczystość grupy „nie”', s.impNo, fmtG(s.impNo)), ')', '/', term('graczy w węźle', s.n, fmtInt(s.n))],
  };
}
function dropFormula(s: SplitStats, name?: string): LiveFormula {
  return {
    result: term(name ? `spadek: ${name}` : 'spadek nieczystości', s.drop, fmtG(s.drop)),
    expr: [term('nieczystość przed podziałem', s.before, fmtG(s.before)), '−', term('nieczystość po podziale', s.after, fmtG(s.after))],
  };
}
function forestFormula(f: ForestSummary): LiveFormula {
  const sum = Math.round(f.exSum * 100) / 100, avg = sum / f.trees;
  return {
    result: term('szansa lasu dla pierwszego gracza testowego', avg, fmtFixed(avg, 2)),
    expr: [term('suma szans ze wszystkich drzew', sum, fmtFixed(sum, 2)), '/', term('liczba drzew', f.trees, fmtInt(f.trees))],
    note: 'Każde drzewo podaje odsetek odchodzących w liściu, do którego trafia gracz. Las bierze średnią tych odsetków.',
  };
}
function importanceFormulas(): LiveFormula[] {
  return IMP12.rows.map((r) => {
    const n = r.parts.reduce((a, p) => a + p.n, 0);
    const one = r.parts.length === 1;
    return {
      result: term(`ważność: ${r.name}`, r.share, fmtPct(r.share)),
      expr: [term('gracze w węźle', n, fmtInt(n)), '×', term('spadek nieczystości', r.parts[0].gain, fmtG(r.parts[0].gain)), '/', term('suma po wszystkich cechach', IMP12.total, fmtFixed(IMP12.total, 2))],
      ...(one ? {} : { note: 'Cecha użyta w kilku podziałach: dodajemy iloczyny z każdego.' }),
    };
  });
}

// ───────────────────────────── predykcje ─────────────────────────────

const OPT_TEXT: Record<'sesja' | 'slaby' | 'arena', string> = {
  sesja: `sesja krótsza niż ${fmtNum(Q.sesja.threshold, 1)} min`, slaby: 'słaby sprzęt', arena: `Arena krócej niż ${fmtNum(Q.arenaMala.threshold, 1)} min`,
};
const predictSplit: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPLIT, title: 'Które pytanie rozdzieli najlepiej',
  prompt: `Mamy ${fmtInt(N12)} graczy z tabeli i trzy pytania do wyboru na pierwsze cięcie: „${OPT_TEXT.sesja}”, „${OPT_TEXT.slaby}” i „${OPT_TEXT.arena}”. Najlepsze jest to, po którym grupy „tak” i „nie” są razem najmniej wymieszane. **Które z nich najlepiej rozdzieli odchodzących od zostających?**`,
  input: { type: 'choice', options: (['sesja', 'slaby', 'arena'] as const).map((id) => ({ id, text: OPT_TEXT[id] })) },
  hints: [
    'Dobry podział daje dwie grupy bardziej jednolite niż grupa wyjściowa. Sprawdź, kto odszedł w grupie „tak”, a kto w grupie „nie”.',
    'Policz nieczystość obu grup i uśrednij ją z wagą liczby graczy. Im mniejsza średnia, tym lepsze pytanie.',
    `„${Q.sesja.text}”: nieczystość po ${fmtG(S_ROOT.after)}, spadek ${fmtG(S_ROOT.drop)}. „${Q.slaby.text}”: po ${fmtG(S_SLABY.after)}, spadek ${fmtG(S_SLABY.drop)}. „${Q.arenaMala.text}”: po ${fmtG(S_ARENA.after)}, spadek ${fmtG(S_ARENA.drop)}.`,
  ],
  explanation: 'Wygrywa pytanie z największym spadkiem nieczystości. To rachunek, a nie wrażenie, które cecha wygląda na ważną.',
  reveal: (answer) => {
    const id = String(answer), ok = id === 'sesja';
    return {
      truthText: `${OPT_TEXT.sesja}: spadek ${fmtG(S_ROOT.drop)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? `Dobrze. Cięcie po sesji wydziela trzech graczy, którzy wszyscy odeszli: ich grupa ma nieczystość ${fmtG(S_ROOT.impYes)}.`
        : id === 'slaby'
          ? `„${OPT_TEXT.slaby}” wygląda najczytelniej, a jego spadek (${fmtG(S_SLABY.drop)}) niewiele ustępuje zwycięzcy (${fmtG(S_ROOT.drop)}). Ale drzewo bierze największy spadek, a nie najczytelniejszą cechę.`
          : `„${OPT_TEXT.arena}” wydziela tylko ${fmtInt(S_ARENA.yesN)} graczy, a ${fmtInt(S_ARENA.noN)} zostawia prawie tak samo wymieszanych jak wcześniej: spadek ${fmtG(S_ARENA.drop)}.`,
    };
  },
  samples: { correct: 'sesja', wrong: 'slaby' },
};

const IMP_ARENA = IMP12.rows.find((r) => r.name === 'Arena')!;
const predictImp: PredictTask = {
  kind: 'predykcja', id: PREDICT_IMP, title: 'Ile dostanie Arena',
  prompt: `W drzewie z kroku ${stepNo('pelne')} pytanie o Arenę pada tylko raz: w grupie trzech graczy, gdzie rozdziela ich idealnie, choć opiera się na jednym z nich. Drzewo przypisuje każdej cesze udział w całkowitym spadku nieczystości. **Jaki udział dostanie Arena?**`,
  input: { type: 'choice', options: [{ id: 'zero', text: '0%' }, { id: 'piec', text: 'około 5%' }, { id: 'duzo', text: `około ${fmtPct(IMP_ARENA.share)}` }] },
  hints: [
    'Każdy podział zmniejsza nieczystość. Pytanie brzmi, ile z tego całkowitego spadku przypada na podziały po Arenie.',
    'Spadek w każdym węźle liczy się razy liczba graczy w tym węźle. Policz spadek w węźle, w którym pada pytanie o Arenę.',
    `Węzeł z Areną: ${fmtInt(IMP_ARENA.parts[0].n)} × ${fmtG(IMP_ARENA.parts[0].gain)} = ${fmtFixed(IMP_ARENA.sum, 2)}. Wszystkie podziały razem: ${fmtFixed(IMP12.total, 2)}. Udział: ${fmtFixed(IMP_ARENA.sum, 2)} / ${fmtFixed(IMP12.total, 2)} = ${fmtPct(IMP_ARENA.share)}.`,
  ],
  explanation: `Arena dostaje ${fmtPct(IMP_ARENA.share)} za jedno cięcie, które stoi na jednym graczu. Drzewo liczy spadek nieczystości, a nie to, czy cięcie przyda się nowym graczom.`,
  reveal: (answer) => {
    const ok = String(answer) === 'duzo';
    return {
      truthText: `${fmtPct(IMP_ARENA.share)}: ${fmtInt(IMP_ARENA.parts[0].n)} × ${fmtG(IMP_ARENA.parts[0].gain)} = ${fmtFixed(IMP_ARENA.sum, 2)} z ${fmtFixed(IMP12.total, 2)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? `Dobrze. Spadek w tym węźle (${fmtG(IMP_ARENA.parts[0].gain)}) jest największy w całym drzewie, bo cięcie rozdziela trzech graczy idealnie.`
        : `Ważność liczy spadek nieczystości razy liczbę graczy w węźle (tu ${fmtInt(IMP_ARENA.parts[0].n)} × ${fmtG(IMP_ARENA.parts[0].gain)}), a nie to, na ilu graczach opiera się granica cięcia. Pytanie o Arenę zmniejszyło nieczystość z ${fmtG(S_LEAF.before)} do ${fmtG(S_LEAF.after)}, najbardziej w całym drzewie.`,
    };
  },
  samples: { correct: 'duzo', wrong: 'zero' },
};

// ───────────────────────────── kroki ─────────────────────────────

const count = (n: number, one: string, few: string, many: string): string => fmtCount(n, one, few, many);
const world = (env: Env) => drawWorld(env);
const numParam = (env: Env, id: string, d: number): number => (typeof env.params[id] === 'number' ? (env.params[id] as number) : d);

const steps: Array<Step<State>> = [
  {
    id: 'gini', title: 'Pytanie tak/nie i nieczystość',
    what: () => `Zespół retencji chce reguł, które da się przeczytać. [[drzewo decyzyjne|Drzewo decyzyjne]] (decision tree) to ciąg pytań tak/nie, które dzielą graczy na coraz bardziej jednolite grupy. Zaczynamy od wszystkich ${fmtInt(N12)} graczy z ostatniego miesiąca: ${fmtInt(LEFT12)} odeszło (${fmtPct(LEFT12 / N12)}), ${fmtInt(N12 - LEFT12)} zostało.\n\nJak bardzo grupa jest wymieszana, mierzy [[nieczystość giniego|nieczystość Giniego]] (Gini impurity): nieczystość = 1 − (udział odchodzących razy on sam) − (udział zostających razy on sam) = ${giniFormula().expr.map((t) => (typeof t === 'string' ? t : t.text)).join(' ')} = ${giniFormula().result.text}. Wynik 0 oznacza grupę, w której wszyscy zrobili to samo, a ${fmtNum(0.5, 1)} grupę pół na pół.`,
    why: () => `Potrzebujemy jednej liczby, która mówi, jak bardzo grupa jest wymieszana. Dobre pytanie tak/nie ją zmniejsza, bo daje grupy bardziej jednolite niż grupa wyjściowa. W kroku ${stepNo('kandydaci')} policzymy to dla trzech pytań.`,
    formulas: () => [giniFormula()],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'kandydaci', title: 'Które pytanie rozdzieli najlepiej', predict: predictSplit,
    what: () => `Dla każdego pytania liczymy nieczystość grupy „tak” i grupy „nie”, uśredniamy ją z wagą liczby graczy i odejmujemy od nieczystości przed podziałem. Spadek = nieczystość przed − nieczystość po. Najlepsze jest „${Q.sesja.text}”: ${fmtG(S_ROOT.before)} − ${fmtG(S_ROOT.after)} = ${fmtG(S_ROOT.drop)}. Drugie jest „${Q.slaby.text}”: ${fmtG(S_SLABY.before)} − ${fmtG(S_SLABY.after)} = ${fmtG(S_SLABY.drop)}. „${Q.arenaMala.text}” daje tylko ${fmtG(S_ARENA.drop)}.\n\nTabela pokazuje też drugi próg sesji („${Q.sesjaDluga.text}”). Dla jednej cechy kandydatów jest o jeden mniej, niż jest różnych wartości (próg leży w połowie między sąsiednimi), i trzeba sprawdzić każdego.`,
    why: () => `Intuicja „która cecha jest ważna” to co innego niż „które cięcie najwięcej porządkuje”. Sprzęt wygląda najczytelniej, ale rachunek wskazuje inne pytanie. W kroku ${stepNo('galaz')} tniemy tym pytaniem i powtarzamy rachunek w gałęzi.`,
    formulas: () => [afterFormula(S_ROOT), dropFormula(S_ROOT, Q.sesja.text), dropFormula(S_SLABY, Q.slaby.text)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'galaz', title: 'Podział i powtórzenie w gałęzi',
    what: () => `Tniemy pytaniem „${Q.sesja.text}”. Grupa „tak” ma ${fmtInt(S_ROOT.yesN)} graczy i wszyscy odeszli, nieczystość ${fmtG(S_ROOT.impYes)}: dalej nie dzielimy. To [[liść]] (leaf), czyli końcowy węzeł z odpowiedzią „odchodzi”. Grupa „nie” ma ${fmtInt(S_ROOT.noN)} graczy, ${fmtInt(S_ROOT.noLeft)} odeszło, nieczystość ${fmtG(S_BR.before)}.\n\nW tej grupie powtarzamy ten sam rachunek. Najlepsze jest „${Q.slaby.text}”: ${fmtG(S_BR.before)} − ${fmtG(S_BR.after)} = ${fmtG(S_BR.drop)}. Powstają dwa liście: „nie” (${fmtInt(S_BR.noN - S_BR.noLeft)} z ${fmtInt(S_BR.noN)} zostaje) i „tak” (${fmtInt(S_BR.yesLeft)} z ${fmtInt(S_BR.yesN)} odchodzi).`,
    why: () => `Drzewo to ten sam krok powtarzany w każdej gałęzi, dopóki jest co dzielić. Liść z mieszaną grupą podaje odsetek odchodzących, tu ${fmtPct(S_BR.yesLeft / S_BR.yesN)}. W kroku ${stepNo('pelne')} zobaczymy, co się stanie, gdy będziemy dzielić do końca.`,
    formulas: () => [afterFormula(S_BR), dropFormula(S_BR, Q.slaby.text)],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: {
      duration: 1.6, lead: 'Przesuwamy cięcie po osi sesji i patrzymy, które grupy robią się jednolite.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : handScene({ phase: 3, grow: ease(t), overlays: handOverlays(2) })),
    },
  },
  {
    id: 'pelne', title: 'Drzewo bez ograniczeń',
    what: () => `Dzielimy dalej, aż w każdym liściu zostają sami podobni gracze. Liść z graczami ${numbersOf(ROWS_LEAF)} da się rozdzielić idealnie pytaniem „${Q.arena9.text}”: gracz ${fmtInt(ROWS_LEAF[2] + 1)} gra w Arenie ${fmtInt(ARENA12[ROWS_LEAF[2]])} min, pozostali dwaj ${fmtInt(ARENA12[ROWS_LEAF[0]])} i ${fmtInt(ARENA12[ROWS_LEAF[1]])} min. Spadek ${fmtG(S_LEAF.before)} − ${fmtG(S_LEAF.after)} = ${fmtG(S_LEAF.drop)}. Drzewo ma teraz ${count(tree12().leaves, 'liść', 'liście', 'liści')} i ${count(MISTAKES12, 'pomyłkę', 'pomyłki', 'pomyłek')} na ${fmtInt(N12)} graczach.\n\nReguła „słaby sprzęt i Arena co najmniej ${fmtNum(Q.arena9.threshold, 1)} min → odchodzi” stoi na jednym graczu, numerze ${fmtInt(ROWS_LEAF[2] + 1)}. Pytanie „${Q.sesja36.text}” rozdzieliłoby tę trójkę tak samo (spadek ${fmtG(S_LEAF36.drop)}). Przy remisie biblioteka bierze cechę, która stoi pierwsza na liście, tu Arenę.`,
    why: () => `Drzewo zawsze potrafi pociąć dane do pojedynczych graczy, więc zero pomyłek na uczących nic nie mówi o nowych graczach ([[przeuczenie]], lekcja 9.13). Ostatnie cięcie opiera się na jednym graczu: nowy gracz z inną grą w Arenie dostałby inną odpowiedź. W kroku ${stepNo('przeuczenie')} sprawdzimy to na ${fmtInt(POP_N)} graczach.`,
    formulas: () => [dropFormula(S_LEAF, Q.arena9.text)],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 1.6, lead: 'Bierzemy grupę, w której wciąż są i odchodzący, i zostający, i szukamy pytania, które ją rozdzieli.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : handScene({ phase: 4, grow: ease(t), overlays: handOverlays(3) })),
    },
  },
  {
    id: 'przeuczenie', title: `Przeuczenie na ${fmtInt(POP_N)} graczach`, controls: ['maxDepth', 'minLeaf'],
    what: (s) => {
      const c = s.curve as Curve, best = bestDepths(c.test)[0], d = s.depth;
      return `Teraz ${fmtInt(POP_N)} graczy z ostatniego miesiąca: ${fmtInt(POP_TRAIN)} uczy drzewo, a ${fmtInt(POP_TEST)} odkładamy do sprawdzenia ([[dane uczące]] i [[dane testowe]]). Dla głębokości od 1 do ${fmtInt(DEPTH_MAX)} budujemy drzewo i liczymy [[auc|AUC]], czyli szansę, że losowy odchodzący gracz dostanie od drzewa wyższy wynik niż losowy zostający, osobno na uczących i na testowych.\n\nNa uczących AUC nie maleje z głębokością i przy ${fmtInt(DEPTH_MAX)} wynosi ${fmtAuc(c.train[DEPTH_MAX - 1])}. Na testowych najwyższe AUC ma drzewo o głębokości ${fmtInt(best)} (${fmtAuc(c.test[best - 1])}); przy ${fmtInt(DEPTH_MAX)} jest to ${fmtAuc(c.test[DEPTH_MAX - 1])}. Głębokość ${fmtInt(d)} z suwaka daje ${count(c.leaves[d - 1], 'liść', 'liście', 'liści')}, AUC uczące ${fmtAuc(c.train[d - 1])} i testowe ${fmtAuc(c.test[d - 1])}.`;
    },
    why: () => `Głębokość drzewa to ten sam suwak złożoności co stopień wielomianu w lekcji 9.13: głębsze drzewo coraz lepiej dopasowuje się do uczących, a od pewnej głębokości uczy się szumu ([[przeuczenie]]). Duża najmniejsza liczba graczy w liściu zabrania cięć, które wydzielają garstkę graczy, więc działa podobnie jak ucięcie głębokości. Spróbuj obu suwaków. W kroku ${stepNo('las')} sprawdzimy inną drogę: uśrednianie wielu drzew.`,
    formulas: (s, env) => {
      const w = world(env), pos = w.yTest.reduce((a, v) => a + v, 0), pairs = pos * (w.yTest.length - pos), auc = (s.curve as Curve).test[s.depth - 1], good = auc * pairs;
      return [{
        result: term('AUC testowe', auc, fmtAuc(auc)),
        expr: [term('pary: odchodzący dostał wyższy wynik niż zostający', good, fmtNum(good, 1)), '/', term('wszystkie pary odchodzący–zostający', pairs, fmtInt(pairs))],
        note: 'Para z takim samym wynikiem liczy się za pół. Wzór dotyczy graczy testowych i głębokości z suwaka.',
      }];
    },
    apply: (s, env) => {
      const w = world(env), minLeaf = numParam(env, 'minLeaf', 1), depth = numParam(env, 'maxDepth', DEPTH_DEFAULT);
      return { ...s, phase: 5, depth, minLeaf, curve: curveOf(w, STEP_IDX, fitTree(w, STEP_IDX, minLeaf), DEPTH_MAX) };
    },
  },
  {
    id: 'las', title: 'Las: wiele drzew z prób bootstrapowych',
    what: (s) => {
      const f = s.forest as ForestSummary, peak = Math.max(...(s.curve as Curve).test), avg = Math.round(f.exSum * 100) / 100 / f.trees;
      return `[[las losowy|Las losowy]] (random forest) to ${fmtInt(f.trees)} drzew. Każde uczy się na własnej [[próba bootstrapowa|próbie bootstrapowej]] graczy (losowanie ze zwracaniem, jak w [[bootstrap|bootstrapie]]), w każdym węźle wybiera pytanie tylko spośród ${fmtInt(f.mtry)} losowo wybranych cech z ${fmtInt(STEP_IDX.length)} i dzieli tak, żeby w każdym liściu zostało co najmniej ${fmtInt(FOREST_LEAF)} graczy. Szansa lasu to średnia szans ze wszystkich drzew.\n\nPierwszy gracz z danych testowych dostaje od pojedynczych drzew szanse od ${fmtFixed(f.exMin, 2)} do ${fmtFixed(f.exMax, 2)}, a od lasu ${fmtFixed(avg, 2)}. AUC lasu na testowych wynosi ${fmtAuc(f.aucTest)}. Najlepsze pojedyncze drzewo z poprzedniego kroku miało ${fmtAuc(peak)}, ale jego głębokość wybraliśmy, patrząc na dane testowe, więc ta liczba jest zawyżona. Las nie potrzebował żadnego strojenia głębokości.`;
    },
    why: () => 'Błędy pojedynczych drzew są różne, bo każde widziało inną próbę graczy i inne cechy, więc uśrednianie je znosi, tak jak średnia z wielu pomiarów znosi błąd jednego. Wynik lasu nie zależy od jednej szczęśliwie dobranej głębokości.',
    formulas: (s) => [forestFormula(s.forest as ForestSummary)],
    apply: (s, env) => ({ ...s, phase: 6, forest: forestOf(env, world(env), STEP_IDX, FOREST_TREES, FOREST_MTRY) }),
  },
  {
    id: 'waznosc', title: 'Ważność cech i jej pułapki', predict: predictImp,
    what: (s) => {
      const g = s.gini as number[], p = s.perm as number[], iN = NAMES_STEPS.indexOf('numer gracza'), iS = NAMES_STEPS.indexOf('sesja');
      const by = Object.fromEntries(IMP12.rows.map((r) => [r.name, fmtPct(r.share)]));
      const shareSum = IMP12.rows.reduce((a, r) => a + Math.round(r.share * 100), 0);
      const sumNote = shareSum === 100 ? '' : ` (suma ${fmtInt(shareSum)}% to skutek zaokrągleń)`;
      const numTxt = p[iN] < 0 ? `Dla numeru gracza AUC po przetasowaniu nawet wzrosło (o ${fmtFixed(-p[iN], 3)}), a dla sesji spadek wynosi ${fmtFixed(p[iS], 3)}.` : `Dla numeru gracza ten spadek wynosi ${fmtFixed(p[iN], 3)}, a dla sesji ${fmtFixed(p[iS], 3)}.`;
      const others = p.map((v, k) => (k === iN ? Infinity : v)), iMin = others.indexOf(Math.min(...others));
      const example = others[iMin] < 0 ? ` (tu ${NAMES_STEPS[iMin]} ${fmtFixed(p[iMin], 3)})` : '';
      const auc = s.permAuc as number;
      const noise = `Wartości bliskie zera, także ujemne${example}, to szum: to drzewo ma na testowych AUC ${auc < 0.7 ? 'tylko ' : ''}${fmtFixed(auc, 2)}, więc przetasowanie cechy, z której korzysta przypadkowo, raz trochę pomaga, a raz szkodzi. Ujemna wartość znaczy, że po przetasowaniu AUC nawet wzrosło.`;
      return `[[ważność cechy|Ważność cechy]] (feature importance) to udział cechy w całkowitym spadku nieczystości: dla każdego podziału na tej cesze liczymy graczy w węźle razy spadek i dodajemy. W drzewie z ${fmtInt(N12)} graczy: sesja ${by['sesja']}, słaby sprzęt ${by['słaby sprzęt']}, Arena ${by['Arena']}${sumNote}. Arena dostała prawie ćwierć za cięcie, które stoi na jednym graczu.\n\nNa ${fmtInt(POP_N)} graczach policzyliśmy to samo dla drzewa bez ograniczeń. Kolumna „numer gracza”, która z założenia nie ma związku z odejściem, dostała ${fmtPct(g[iN])} ważności z nieczystości. [[ważność permutacyjna|Ważność permutacyjna]] (permutation importance) mierzy co innego: o ile spada AUC na testowych, gdy przetasujemy jedną cechę i zerwiemy jej związek z wynikiem. ${numTxt} Spadek bliski zera znaczy, że model z tej cechy nie korzysta. ${noise}`;
    },
    why: () => 'Ważność z nieczystości nagradza cechy z wieloma możliwymi cięciami, więc numer gracza wygląda na użyteczny. O tym, co model naprawdę wykorzystuje, mówi dopiero psucie cechy na danych testowych. Żadna z tych liczb nie mówi też, co stałoby się z odejściami po zmianie cechy w świecie (lekcja 11.5).',
    formulas: () => importanceFormulas(),
    apply: (s, env) => {
      const w = world(env), tree = fitTree(w, STEP_IDX, 1);
      return { ...s, phase: 7, gini: importanceAt(tree, Infinity), perm: permAt(env, w, STEP_IDX, tree, Infinity), permAuc: evalTree(w, STEP_IDX, tree, Infinity).aucTest };
    },
  },
];

const lesson: Lesson<State> = {
  id: '14.15', title: 'Trzy pytania tak/nie zamiast wzoru — kto odejdzie?', part: 14, level: 'pogłębienie', requires: ['14.11', '9.13'], defaultSeed: DEFAULT_SEED_X,
  question: () => `Zespół retencji nie ufa „wzorom” z regresji logistycznej i prosi o reguły, które da się przeczytać, na przykład: „jeśli sesja jest krótsza niż X minut i sprzęt jest słaby, to gracz odchodzi”. Na ${fmtInt(N12)} graczach z ostatniego miesiąca: jakie pytania tak/nie najlepiej rozdzielą odchodzących od zostających? I dlaczego reguła, która na tych ${fmtInt(N12)} graczach nie myli się ani razu, będzie się myliła na następnych?`,
  params: [
    { id: 'maxDepth', label: 'Największa głębokość', kind: 'slider', default: DEPTH_DEFAULT, min: 1, max: DEPTH_MAX, step: 1, format: (v) => fmtInt(v) },
    { id: 'minLeaf', label: 'Najmniejsza liczba graczy w liściu', kind: 'slider', default: 1, min: 1, max: 100, step: 1, format: (v) => fmtInt(v) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
