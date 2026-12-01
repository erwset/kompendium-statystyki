import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtPctPair } from '../../engine/format';
import type { Env, FormulaTerm, FormulaToken, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  COMP_ONLY_MEAN, DEFAULT_SEED_X, FPS_BEFORE, N_MIN, sampleTable, SHARES_AFTER, TABLE3, adjusted, decompose, stepNo, verdictNear, type Parts, type Table,
} from './model';
import { domainOf, f2, fpsG, fullScene, sgn, type WfOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza kroków + jedna losowa próba minut gry (tylko do zdania „w tym losowaniu” w odpowiedzi). */
export interface State { phase: number; sample: { comp: number; within: number } }

const T: Table = TABLE3;
export const P: Parts = decompose(T), PS: Parts = decompose(T, 'sklad'), PW: Parts = decompose(T, 'wewnatrz');
export const DOMAIN = domainOf([P, PS, PW]);
export const ADJ_B = adjusted(T, 'przed'), ADJ_A = adjusted(T, 'po');
const GEN: Record<string, string> = { słaby: 'słabego', średni: 'średniego', mocny: 'mocnego' };
const LOC: Record<string, string> = { słaby: 'słabym', średni: 'średnim', mocny: 'mocnym' };
const s2 = (x: number): string => fmtFixed(x, 2);
const avgF = T.map((g) => (g.fB + g.fA) / 2), avgP = T.map((g) => (g.pB + g.pA) / 2);
const dP = T.map((g) => g.pA - g.pB), dF = T.map((g) => g.fA - g.fB);
const PCT = fmtPctPair(P.compSum / P.total);

/** „a × b + c × d − e × f” — znak współczynnika wychodzi jako działanie. */
function chain(coef: readonly number[], val: readonly number[], fc: (x: number) => string, fv: (x: number) => string): string {
  return coef.map((c, i) => {
    const s = `${fc(Math.abs(c))} × ${fv(val[i])}`;
    return i === 0 ? (c < 0 ? `−${s}` : s) : `${c < 0 ? '−' : '+'} ${s}`;
  }).join(' ');
}
const plainChain = (a: readonly number[], b: readonly number[], fa: (x: number) => string, fb: (x: number) => string): string => a.map((v, i) => `${fa(v)} × ${fb(b[i])}`).join(' + ');

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** Kolejność składników: nieujemne najpierw; dalej ujemne jako „− |składnik|” (bez liczb ujemnych w środku wzoru). */
const order = (v: readonly number[]): number[] => v.map((_, i) => i).sort((i, j) => Number(v[i] < 0) - Number(v[j] < 0));
/** Suma iloczynów „a × b” po klasach; znak niesie a (b ≥ 0). */
function sumOfProducts(a: readonly number[], b: readonly number[], la: string, lb: string, fa: (x: number) => string, fb: (x: number) => string): FormulaToken[] {
  const out: FormulaToken[] = [];
  order(a.map((v, i) => v * b[i])).forEach((i, k) => {
    const flip = k > 0 && a[i] * b[i] < 0, av = flip ? Math.abs(a[i]) : a[i];
    if (k > 0) out.push(flip ? '−' : '+');
    out.push(term(`${la}${flip ? ' (spadek)' : ''}: ${T[i].name}`, av, fa(av)), '×', term(`${lb}: ${T[i].name}`, b[i], fb(b[i])));
  });
  return out;
}
function signedSum(v: readonly number[], label: (i: number) => string, tag: string): FormulaToken[] {
  const out: FormulaToken[] = [];
  order(v).forEach((i, k) => {
    const flip = k > 0 && v[i] < 0, x = flip ? Math.abs(v[i]) : v[i];
    if (k > 0) out.push(flip ? '−' : '+');
    out.push(term(`${label(i)}${flip ? ' (ujemny)' : ''}`, x, f2(x), tag));
  });
  return out;
}
const diffFormula = (rl: string, r: number, al: string, a: number, bl: string, b: number, tag?: string): LiveFormula =>
  ({ result: term(rl, r, f2(r), tag), expr: [term(al, a, f2(a)), '−', term(bl, b, f2(b))] });

const formulaMeans = (): LiveFormula[] => [
  { result: term('średnia przed', P.mB, f2(P.mB), 'start'), expr: sumOfProducts(T.map((g) => g.pB), T.map((g) => g.fB), 'udział przed', 'FPS przed', s2, fpsG) },
  { result: term('średnia po', P.mA, f2(P.mA), 'end'), expr: sumOfProducts(T.map((g) => g.pA), T.map((g) => g.fA), 'udział po', 'FPS po', s2, fpsG) },
];
const formulaKitagawa = (): LiveFormula[] => [
  { result: term('część skład', P.compSum, f2(P.compSum), 'sklad'), expr: sumOfProducts(dP, avgF, 'zmiana udziału', 'przeciętny FPS', s2, fpsG) },
  { result: term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz'), expr: sumOfProducts(dF, avgP, 'zmiana FPS', 'przeciętny udział', fpsG, s2) },
  { result: term('cała zmiana', P.total, f2(P.total)), expr: [term('część skład', P.compSum, f2(P.compSum), 'sklad'), '+', term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz')] },
];

// ───────────── obraz ─────────────
const ORDER_TABLE: OverlaySpec = {
  kind: 'table', id: 'kolejnosc', title: 'Dwie kolejności liczenia', placement: 'corner', columns: ['kolejność', 'skład', 'wewnątrz'],
  rows: [
    { header: 'skład najpierw', cells: [{ text: f2(PS.compSum), tag: 'sklad' }, { text: f2(PS.withinSum), tag: 'wewnatrz' }] },
    { header: 'wewnątrz najpierw', cells: [{ text: f2(PW.compSum), tag: 'sklad' }, { text: f2(PW.withinSum), tag: 'wewnatrz' }] },
    { header: 'średnia obu (Kitagawa)', cells: [{ text: f2(P.compSum), tag: 'sklad', strong: true }, { text: f2(P.withinSum), tag: 'wewnatrz', strong: true }] },
  ],
};
const ADJ_TABLE: OverlaySpec = {
  kind: 'table', id: 'wyrownanie', title: 'Zmiana FPS w klasach przy składzie…', placement: 'corner', columns: ['skład', 'efekt'],
  rows: [
    { header: 'przed (przeliczenie, lekcja 11.11)', cells: [{ text: f2(ADJ_B) }] },
    { header: 'Kitagawa: średnia obu', cells: [{ text: f2(P.withinSum), strong: true, tag: 'wewnatrz' }] },
    { header: 'po', cells: [{ text: f2(ADJ_A) }] },
  ],
};
const CAPTIONS = [
  'Z lewej: udziały w czasie gry i FPS w każdej klasie, przed (niebieskie) i po (pomarańczowe). Z prawej: średni FPS przed i po.',
  'Średni FPS spadł. Z lewej widać, że zmieniły się naraz udziały i FPS w klasach.',
  'Średnia całości to suma „udział × FPS” po klasach — przed i po.',
  'Sam skład: udziały po, FPS w klasach jak przed. Przerywana linia to średnia, jaką dałby sam skład.',
  'Wodospad Kitagawy: od średniej przed, przez część skład i część wewnątrz, do średniej po.',
  'Te same dwie części rozbite na klasy sprzętu.',
  'Część wewnątrz według Kitagawy leży w połowie między efektami z przeliczenia na skład przed i po.',
  'Kolor wyróżnia części, które przypisujemy buildowi.',
  'Odpowiedź: dwie części i ich udział w całej zmianie.',
];
function sceneOf(phase: number, env: Env, split?: number): SceneSpec {
  const wf: Omit<WfOpts, 'compact' | 'names'> =
    phase <= 0 ? { parts: P, mode: 'ends', domain: DOMAIN }
      : phase <= 2 ? { parts: P, mode: 'gap', domain: DOMAIN }
        : phase === 3 ? { parts: PS, mode: 'first', domain: DOMAIN }
          : phase === 5 ? { parts: P, mode: 'groups', domain: DOMAIN, split }
            : { parts: P, mode: 'two', domain: DOMAIN, causal: phase === 7 ? Boolean(env.params.wypedza) : null, pctLabels: phase === 8 };
  const overlay = phase === 4 ? ORDER_TABLE : phase === 6 ? ADJ_TABLE : undefined;
  return fullScene(T, wf, CAPTIONS[Math.min(phase, CAPTIONS.length - 1)], overlay);
}
const view = (s: State, env: Env): SceneSpec => sceneOf(s.phase, env);
const setup = (env: Env): State => {
  const d = decompose(sampleTable(T, env).table);
  return { phase: 0, sample: { comp: d.compSum, within: d.withinSum } };
};
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ───────────── predykcja ─────────────
export const PREDICT_COMP = '11.12-p-sklad';
const predictComp: PredictTask = {
  kind: 'predykcja', id: PREDICT_COMP, title: 'Sam skład',
  prompt: `Gdyby FPS w każdej klasie został taki jak przed buildem, a zmienił się tylko skład czasu gry (udziały jak po), **ile wyniósłby średni FPS po?**`,
  input: { type: 'number', min: 40, max: 56, step: 0.05, unit: 'FPS', format: (v) => `${f2(v)} FPS` },
  hints: [
    'Z dwóch rodzajów liczb weź udziały z okresu „po”, a FPS klas — z okresu „przed”.',
    `Słaby sprzęt wnosi teraz ${s2(SHARES_AFTER[0])} × ${fpsG(FPS_BEFORE[0])} = ${fpsG(SHARES_AFTER[0] * FPS_BEFORE[0])}. Dodaj tak samo pozostałe klasy.`,
    `${plainChain(SHARES_AFTER, FPS_BEFORE, s2, fpsG)} = ${f2(COMP_ONLY_MEAN)} FPS`,
  ],
  explanation: `Sam skład zmienia średnią, choć w żadnej klasie nic się nie zmieniło: więcej czasu na słabym sprzęcie, mniej na mocnym.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = verdictNear(g, COMP_ONLY_MEAN, [P.mB, P.mA], 0.1, 0.75);
    const near = Math.abs(g - P.mB) < Math.abs(g - COMP_ONLY_MEAN) ? 'Średnia nie stoi w miejscu, gdy zmienia się skład. ' : '';
    return {
      truthText: `${f2(COMP_ONLY_MEAN)} FPS`, verdict,
      comment: verdict === 'trafione'
        ? `Tak. Sam skład przesuwa średnią o ${f2(PS.compSum)} FPS, choć FPS w żadnej klasie się nie zmienił.`
        : `${near}Więcej czasu na słabym sprzęcie (${fpsG(FPS_BEFORE[0])} FPS) i mniej na mocnym (${fpsG(FPS_BEFORE[2])} FPS) ściąga średnią w dół o ${f2(Math.abs(PS.compSum))} FPS, choć żadna klasa nie zwolniła.`,
    };
  },
  samples: { correct: Math.round(COMP_ONLY_MEAN * 20) / 20, wrong: P.mB },
};

// ───────────── kroki ─────────────
const changedShares = fmtList(T.filter((g) => Math.abs(g.pA - g.pB) > 1e-9).map((g) => `${GEN[g.name]} ${g.pA > g.pB ? 'wzrósł' : 'spadł'} z ${fmtPct(g.pB)} do ${fmtPct(g.pA)}`));
const changedFps = fmtList(T.filter((g) => g.fA !== g.fB).map((g) => `${LOC[g.name]} (${fpsG(g.fB)} → ${fpsG(g.fA)})`));
const compParts = fmtList(T.map((g, i) => `${g.name} ${sgn(P.comp[i])}`));
const withinParts = fmtList(T.map((g, i) => `${g.name} ${sgn(P.within[i])}`));
const weak = T[0], weakAvg = avgF[0];

const steps: Array<Step<State>> = [
  {
    id: 'zmiana', title: 'Zmiana średniej',
    what: `Średni FPS w Galerii przed buildem wynosił ${f2(P.mB)}, po buildzie ${f2(P.mA)}. Zmiana = średnia po − średnia przed = ${f2(P.mA)} − ${f2(P.mB)} = ${f2(P.total)} FPS. Tablica z lewej pokazuje, co się ruszyło: udział ${changedShares}, a FPS spadł na sprzęcie ${changedFps}.`,
    why: 'Zmieniły się naraz dwie rzeczy: kto gra (udziały w czasie gry) i jak szybko działa gra w każdej klasie (FPS). Szef pyta, ile spadku przypisać każdej z nich — to pytanie o podział jednej liczby na dwie części.',
    formulas: () => [diffFormula('zmiana', P.total, 'średnia po', P.mA, 'średnia przed', P.mB)],
    apply: go(1),
  },
  {
    id: 'suma', title: 'Średnia jako suma „udział × FPS”',
    what: `Średni FPS całości to [[średnia ważona]] FPS klas, a wagami są udziały w czasie gry. Przed: ${plainChain(T.map((g) => g.pB), T.map((g) => g.fB), s2, fpsG)} = ${f2(P.mB)} (składniki ${T.map((g) => fpsG(g.pB * g.fB)).join(' + ')}). Po: ${plainChain(T.map((g) => g.pA), T.map((g) => g.fA), s2, fpsG)} = ${f2(P.mA)}. Gdy rosną udziały wolniejszych klas, średnia spada, nawet jeśli żadna klasa nie zwolniła — to [[efekt składu]] z lekcji 1.14.`,
    why: 'Średnia całości zmienia się, gdy zmienia się którykolwiek z dwóch rodzajów liczb: udziały albo FPS w klasach. Żeby podzielić winę, zmieniamy je po kolei i patrzymy, o ile każda zmiana przesuwa średnią.',
    formulas: formulaMeans,
    apply: go(2),
  },
  {
    id: 'sam-sklad', title: 'Najpierw sam skład', predict: predictComp,
    what: `Bierzemy udziały z okresu „po”, a FPS klas zostawiamy jak przed: ${plainChain(SHARES_AFTER, FPS_BEFORE, s2, fpsG)} = ${f2(COMP_ONLY_MEAN)}. Sam skład przesuwa średnią o ${f2(COMP_ONLY_MEAN)} − ${f2(P.mB)} = ${f2(PS.compSum)} FPS. Na wodospadzie to pierwszy klocek.`,
    why: `Sam skład zabiera ponad ${fmtInt(Math.floor(Math.abs(PS.compSum)))} FPS, choć w żadnej klasie nic się nie zmieniło. Tej części nie wolno przypisać spadkowi FPS w klasach. W kroku ${stepNo('kolejnosci')} dołożymy drugi klocek.`,
    formulas: () => [
      { result: term('średnia przy samym składzie', COMP_ONLY_MEAN, f2(COMP_ONLY_MEAN), 'sklad'), expr: sumOfProducts(SHARES_AFTER, FPS_BEFORE, 'udział po', 'FPS przed', s2, fpsG) },
      diffFormula('sam skład', PS.compSum, 'średnia przy samym składzie', COMP_ONLY_MEAN, 'średnia przed', P.mB, 'sklad'),
    ],
    apply: go(3),
  },
  {
    id: 'kolejnosci', title: 'Dwie kolejności, jedna odpowiedź',
    what: `Liczymy w dwóch kolejnościach (tabela w rogu). Skład najpierw: ${f2(PS.compSum)}, potem zmiana FPS w klasach przy udziałach po: ${f2(PS.withinSum)}. Wewnątrz najpierw: zmiana FPS przy udziałach przed: ${f2(PW.withinSum)}, potem skład przy FPS po: ${f2(PW.compSum)}. Obie pary dają razem ${f2(P.total)}, ale dzielą ją inaczej.

[[rozkład zmiany średniej|Rozkład zmiany średniej]] (Kitagawa decomposition) bierze średnią obu kolejności. [[część skład|Część skład]] (composition effect) = suma (zmiana udziału × (FPS przed + FPS po) / 2) = ${chain(dP, avgF, s2, fpsG)} = ${f2(P.compSum)}. [[część wewnątrz grup|Część wewnątrz grup]] (within-group effect) = suma (zmiana FPS × (udział przed + udział po) / 2) = ${chain(dF, avgP, fpsG, s2)} = ${f2(P.withinSum)}. Razem: ${f2(P.compSum)} − ${f2(Math.abs(P.withinSum))} = ${f2(P.total)}.`,
    why: 'Każda kolejność przypisuje „wspólny” kawałek (zmiana udziału razem ze zmianą FPS) komu innemu. Średnia obu kolejności jest symetryczna: żadna zmiana nie jest uprzywilejowana, a dwie części i tak sumują się dokładnie do całej zmiany.',
    formulas: formulaKitagawa,
    apply: go(4),
  },
  {
    id: 'grupy', title: 'Wodospad po grupach',
    what: `Rozbijamy obie części na klasy. Część skład: ${compParts}. Część wewnątrz: ${withinParts}. Klocek słabego sprzętu w części skład jest dodatni (${sgn(P.comp[0])}), bo zmianę udziału ${sgn(weak.pA - weak.pB)} mnożymy przez poziom grupy (${fpsG(weakAvg)} FPS), a nie przez jej odległość od średniej.`,
    why: `Pojedynczy klocek części skład zależy od poziomu odniesienia: więcej czasu w jednej klasie to zawsze mniej czasu w innych. Sens ma suma klocków części skład (${f2(P.compSum)}), nie każdy klocek z osobna — dlatego wodospad domyślnie pokazuje dwie części.`,
    formulas: () => [
      { result: term('część skład', P.compSum, f2(P.compSum), 'sklad'), expr: signedSum(P.comp, (i) => `skład: ${T[i].name}`, 'sklad') },
      { result: term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz'), expr: signedSum(P.within, (i) => `wewnątrz: ${T[i].name}`, 'wewnatrz') },
    ],
    apply: go(5),
    animate: {
      duration: 2, lead: 'Dwa klocki rozpadają się na składniki klas.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(5, env, ease(t))),
    },
  },
  {
    id: 'wyrownanie', title: 'Związek z wyrównaniem składu',
    what: `Liczba ${f2(ADJ_B)} (zmiana FPS w klasach przy udziałach przed) to dokładnie efekt z [[przeliczenie na wspólny skład|przeliczenia na wspólny skład]] przed z lekcji 11.11: suma (zmiana FPS × udział przed) = ${chain(dF, T.map((g) => g.pB), fpsG, s2)} = ${f2(ADJ_B)}. Przy składzie po wychodzi ${f2(ADJ_A)}. Część wewnątrz według Kitagawy (${f2(P.withinSum)}) leży dokładnie w połowie między nimi.`,
    why: 'Rozkład i wyrównanie to ten sam rachunek oglądany z dwóch stron. Wyrównanie podaje jedną liczbę: efekt w klasach przy wybranym składzie. Rozkład dokłada do niej drugą część — skład — i pokazuje obie na jednym wodospadzie.',
    formulas: () => [
      { result: term('efekt przy składzie przed', ADJ_B, f2(ADJ_B)), expr: sumOfProducts(dF, T.map((g) => g.pB), 'zmiana FPS', 'udział przed', fpsG, s2) },
      { result: term('efekt przy składzie po', ADJ_A, f2(ADJ_A)), expr: sumOfProducts(dF, T.map((g) => g.pA), 'zmiana FPS', 'udział po', fpsG, s2) },
      { result: term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz'), expr: ['(', term('efekt przy składzie przed', ADJ_B, f2(ADJ_B)), '+', term('efekt przy składzie po', ADJ_A, f2(ADJ_A)), ')', '/', '2'] },
    ],
    apply: go(6),
  },
  {
    id: 'przyczyna', title: 'Rachunek to nie przyczyna', controls: ['wypedza'],
    what: (_s, env) => (env.params.wypedza
      ? `Przełącznik włączony: build 1.7 sam zniechęcił graczy z mocnym sprzętem (na przykład błąd w ustawieniach wysokiej rozdzielczości), więc część skład (${f2(P.compSum)}) też jest jego skutkiem. Build odpowiada wtedy za więcej niż część wewnątrz — w skrajnym razie za całe ${f2(P.total)} FPS.`
      : `Przełącznik wyłączony: zmianę składu zrobiła kampania, która przyciągnęła graczy na słabych laptopach. Wtedy buildowi przypisujemy tylko część wewnątrz: ${f2(P.withinSum)} FPS. Włącz „Build wypędza graczy mocnego sprzętu” i porównaj.`),
    why: 'Rozkład mówi, ile zmiany przyszło przez zmianę udziałów, a nie ile „nie przez build”. Czy zmiana składu jest skutkiem buildu, rozstrzyga [[diagram przyczynowy]] (lekcja 11.5) i wiedza o przyczynach: kampania, [[przeżywalność]] graczy (lekcja 11.4).',
    formulas: (_s, env) => [env.params.wypedza
      ? { result: term('przypisane buildowi (najwyżej)', P.total, f2(P.total)), expr: [term('część skład', P.compSum, f2(P.compSum), 'sklad'), '+', term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz')] }
      : { result: term('przypisane buildowi', P.withinSum, f2(P.withinSum), 'wewnatrz'), expr: [term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz')] }],
    apply: go(7),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => `Z ${f2(P.total)} FPS: ${f2(P.compSum)} (${PCT[0]}) to przesunięcie czasu gry w stronę słabego sprzętu (część skład), ${f2(P.withinSum)} (${PCT[1]}) to spadek FPS w klasach: ${fmtList(T.filter((g) => g.fA !== g.fB).map((g) => `${g.name} ${fpsG(g.fA - g.fB)}`))} (część wewnątrz). Jeśli zmiana składu pochodzi z kampanii, build odpowiada za ok. ${fmtNum(Math.round(P.withinSum))} FPS; jeśli build sam zmienił skład, odpowiada za więcej. Podział zależy też od tego, na jakie grupy dzielimy (pułapka „Część wewnątrz to nie czysty efekt buildu”).

To wartości dokładne scenariusza. Na próbie ${fmtInt(N_MIN)} minut gry w każdym okresie wyszłoby w tym losowaniu: część skład ${f2(s.sample.comp)}, część wewnątrz ${f2(s.sample.within)}. W prawdziwych danych obie części drgają od próby do próby — to samo losowanie pokazuje tryb losowy piaskownicy przy ustawieniach lekcji i tym samym ziarnie.`,
    why: 'Do raportu idą dwie liczby, które sumują się do całej zmiany, i zdanie o założeniu: skąd wzięła się zmiana składu. Bez tego zdania część wewnątrz łatwo wziąć za czysty efekt buildu.',
    formulas: () => [
      { result: term('udział części skład', P.compSum / P.total, PCT[0], 'sklad'), expr: [term('część skład', P.compSum, f2(P.compSum), 'sklad'), '/', term('cała zmiana', P.total, f2(P.total))] },
      { result: term('udział części wewnątrz', P.withinSum / P.total, PCT[1], 'wewnatrz'), expr: [term('część wewnątrz', P.withinSum, f2(P.withinSum), 'wewnatrz'), '/', term('cała zmiana', P.total, f2(P.total))] },
    ],
    apply: go(8),
  },
];

const lesson: Lesson<State> = {
  id: '11.12', title: `FPS w Galerii spadł o ${fmtNum(Math.abs(P.total), 1)} — ile to nowi gracze, a ile build?`, part: 11, level: 'rdzeń', requires: ['1.14'], defaultSeed: DEFAULT_SEED_X,
  question: `Po buildzie 1.7 średni FPS w Galerii spadł z ${f2(P.mB)} do ${f2(P.mA)} (${f2(P.total)}). W tym samym tygodniu kampania przyciągnęła graczy na słabych laptopach: udział czasu gry na słabym sprzęcie wzrósł z ${fmtPct(T[0].pB)} do ${fmtPct(T[0].pA)}, na mocnym spadł z ${fmtPct(T[2].pB)} do ${fmtPct(T[2].pA)}. Szef pyta: „ile z tych ${f2(Math.abs(P.total))} FPS to build, a ile nowi gracze?”. Jak rozłożyć zmianę na dwie części, które sumują się dokładnie do ${f2(P.total)}?`,
  params: [{ id: 'wypedza', label: 'Build wypędza graczy mocnego sprzętu', kind: 'toggle', default: false, help: 'Włączony: zmiana składu jest skutkiem buildu, a nie kampanii.' }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
