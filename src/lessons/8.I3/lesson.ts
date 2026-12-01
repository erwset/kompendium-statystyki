/**
 * LEKCJA 8.I3 „Model Coxa” — zwykła lekcja (nie karta testu): modelu Coxa nie ma czym zastąpić „świat bez efektu”,
 * a spec. każe pokazać krzywe, mnożniki i tabelę wyników. Specyfikacja: docs/specs/8.I3.md.
 * Dane: kohorta 300 graczy z ziarna (model.ts); modele (z jedną cechą i z dwiema) liczone raz w setup.
 * Poziom D: bez wiarygodności częściowej i metody Newtona w krokach — tylko idea i odczyt.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BUILD_A, BUILD_B, DAY, DAY2, DEFAULT_SEED_I3, EXAMPLE_HR, EXAMPLE_SURVIVAL, HR_BUILD, HR_WEAK, N_ALL, STREAM_COHORT, WINDOW, Z95,
  buildLogRank, cohortData, countOf, fitModel, kmAt, powerOf, shownRow, subset, type Cohort, type Fit, type ShownRow,
} from './model';
import { STEPS_FRAME, cohortTable, forestRow, fourCurves, kmCurve, kmPos, mainScene, modelTable, twoCurves, type ForestRow, type KmCurve } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  cohort: Cohort;
  both: Fit;
  one: Fit;
}
export const STEP_ORDER = ['dane', 'mnoznik', 'odczyt', 'odsetki', 'odpowiedz'] as const;
type StepId = (typeof STEP_ORDER)[number];
const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export const PREDICT_BUILD = '8.I3-p-build';

const setup = (env: Env): State => {
  const cohort = cohortData(env.seed, env.rng(STREAM_COHORT));
  return { phase: 0, cohort, both: fitModel(cohort, true), one: fitModel(cohort, false) };
};

// ───────────────────────────── liczby ─────────────────────────────
export interface Nums {
  nA: number;
  nB: number;
  weakA: number;
  weakB: number;
  shareA: number;
  shareB: number;
  lr: { z: number; p: number };
  s7: [number, number];
  weak: ShownRow;
  build: ShownRow;
  one: ShownRow;
  /** Przetrwanie mocniejszego sprzętu w buildzie 1.5 po DAY2 dniach i przeliczenie na słaby sprzęt. */
  ref: number;
  power: { s: number; hr: number; value: number };
}
const memo = new WeakMap<State, Nums>();
export function nums(s: State): Nums {
  let n = memo.get(s);
  if (!n) {
    const c = s.cohort;
    const nA = countOf(c, (b) => b === 0);
    const nB = countOf(c, (b) => b === 1);
    const weakA = countOf(c, (b, w) => b === 0 && w === 1);
    const weakB = countOf(c, (b, w) => b === 1 && w === 1);
    const weak = shownRow(s.both, 0);
    const ref = kmAt(subset(c, (b, w) => b === 0 && w === 0), DAY2);
    n = {
      nA, nB, weakA, weakB, shareA: weakA / nA, shareB: weakB / nB, lr: buildLogRank(c),
      s7: [kmAt(subset(c, (b) => b === 0), DAY), kmAt(subset(c, (b) => b === 1), DAY)],
      weak, build: shownRow(s.both, 1), one: shownRow(s.one, 0), ref, power: powerOf(ref, weak.hr),
    };
    memo.set(s, n);
  }
  return n;
}

const hr2 = (x: number): string => fmtFixed(x, 2);
const ci = (h: ShownRow): string => `${hr2(h.lower)}–${hr2(h.upper)}`;
const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${fmtP(p)}`);
const pct = (x: number): number => Math.round(Math.abs(1 - Number(x.toFixed(2))) * 100);
const excludesOne = (h: ShownRow): boolean => h.upper < 1 || h.lower > 1;
/** „o 31% mniejsze” / „o 12% większe” z ilorazu pokazanego do 2 miejsc. */
const changeWord = (h: ShownRow): string => (Number(h.hr.toFixed(2)) <= 1 ? 'mniejsze' : 'większe');
const farther = (a: ShownRow, b: ShownRow): boolean => Math.abs(Math.log(a.hr)) > Math.abs(Math.log(b.hr));
const lrWords = (n: Nums): string =>
  n.lr.p < ALPHA ? 'Wniosek z odruchu: „różnicę widać na krzywych, więc to zasługa samouczka”.' : 'Wniosek z odruchu: „samouczek nic nie daje”.';

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── pytanie ─────────────────────────────
const question = (s: State): string => {
  const n = nums(s);
  return `${fmtCount(N_ALL, 'nowy gracz', 'nowych graczy', 'nowych graczy')} z dwóch premier: ${fmtInt(n.nA)} z buildu ${BUILD_A} i ${fmtInt(n.nB)} z ${BUILD_B} (nowy samouczek). [[test log-rank]] porównujący buildy (zob. 8.I2) daje ${pEq(n.lr.p)}. ${n.lr.p < ALPHA ? 'Różnica jest, ale…' : '„Samouczek nic nie daje.”'} Tyle że w kohorcie ${BUILD_B} aż ${fmtPct(n.shareB)} graczy ma słaby sprzęt (w ${BUILD_A} — ${fmtPct(n.shareA)}), a na słabym sprzęcie gra się gorzej. Jak zmierzyć wpływ samouczka **przy tym samym sprzęcie** — i jak przeczytać tabelę, którą wypluwa program?`;
};

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────
const predictBuild: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_BUILD,
  title: 'Co stanie się z ilorazem buildu?',
  prompt: `Model z samym buildem odpowiada na to samo pytanie co porównanie kohort z kroku 1. Teraz dokładamy do modelu drugą cechę: słaby sprzęt, którego mnożnik poznaliśmy w poprzednim kroku. **Co stanie się z ilorazem buildu ${BUILD_B}?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'blizej', text: 'Zbliży się do 1: sprzęt zabierze samouczkowi część wpływu.' },
      { id: 'oddali', text: 'Oddali się od 1 w dół: samouczek okaże się skuteczniejszy, niż pokazało porównanie kohort.' },
      { id: 'bez', text: 'Nie zmieni się: build to build, sprzęt go nie dotyczy.' },
    ],
  },
  hints: [
    'Pomyśl, w której kohorcie jest więcej graczy ze słabym sprzętem i co to robi z ryzykiem odejścia.',
    `Gracze ${BUILD_B} częściej mają słaby sprzęt, który podnosi ryzyko odejścia. To zasłania część zysku z samouczka, gdy porównujemy same kohorty.`,
    'Model z dwiema cechami porównuje graczy przy tym samym sprzęcie, więc zdejmuje to zasłonięcie: iloraz buildu odsuwa się od 1 w dół.',
  ],
  explanation: `Kohorta ${BUILD_B} miała więcej słabego sprzętu, więc część jej przewagi znikała w porównaniu kohort. Model z obiema cechami porównuje graczy przy tym samym sprzęcie.`,
  reveal: (answer, state) => {
    const n = nums(state as State);
    const truthText = `bez sprzętu ${hr2(n.one.hr)}, ze sprzętem ${hr2(n.build.hr)}`;
    const moved = `W tym losowaniu iloraz buildu zmienił się z ${hr2(n.one.hr)} (bez sprzętu) na ${hr2(n.build.hr)} (ze sprzętem).`;
    const down = n.build.hr < n.one.hr - 0.005;
    if (answer === 'oddali') {
      return { truthText, verdict: 'trafione', comment: down ? `Tak. ${moved}` : `Rachunek składu mówi: w dół. ${moved} Przy ${fmtInt(N_ALL)} graczach iloraz skacze o kilka setnych, więc ten ruch bywa mały.` };
    }
    if (answer === 'blizej') return { truthText, verdict: 'daleko', comment: `Kusi, bo dodatkowa cecha często „zjada” część wpływu innej. Tu słaby sprzęt zasłaniał samouczek, więc po jego uwzględnieniu iloraz buildu odsuwa się od 1. ${moved}` };
    return { truthText, verdict: 'daleko', comment: `Kusi, bo to ta sama cecha. Ale wiersz buildu czyta się „przy tym samym sprzęcie”, więc zależy od tego, jakie cechy są w modelu. ${moved}` };
  },
  samples: { correct: 'oddali', wrong: 'bez' },
};

// ───────────────────────────── wzory ─────────────────────────────
function hazardFormula(s: State): LiveFormula {
  const h = nums(s).weak;
  return {
    result: term('iloraz ryzyk (słaby sprzęt)', h.hr, hr2(h.hr), 'hr-sprzet'),
    expr: ['e do potęgi', term('współczynnik (słaby sprzęt)', h.coef, fmtFixed(h.coef, 3), 'wsp-sprzet')],
    note: 'e ≈ 2,718. Współczynnik 0 daje iloraz 1, czyli brak wpływu.',
  };
}
function intervalFormulas(s: State): LiveFormula[] {
  const h = nums(s).build;
  const coef = term(`współczynnik (build ${BUILD_B})`, h.coef, fmtFixed(h.coef, 3), 'wsp-build');
  const se = term('błąd standardowy współczynnika', h.se, fmtFixed(h.se, 3));
  return [
    { result: term('dolna granica współczynnika', h.lowArg, fmtFixed(h.lowArg, 3)), expr: [coef, '−', `${fmtFixed(Z95, 2)} ×`, se] },
    { result: term('dolny koniec przedziału ilorazu', h.lower, hr2(h.lower), 'hr-build'), expr: ['e do potęgi', term('dolna granica współczynnika', h.lowArg, fmtFixed(h.lowArg, 3))] },
    { result: term('górna granica współczynnika', h.highArg, fmtFixed(h.highArg, 3)), expr: [coef, '+', `${fmtFixed(Z95, 2)} ×`, se] },
    { result: term('górny koniec przedziału ilorazu', h.upper, hr2(h.upper), 'hr-build'), expr: ['e do potęgi', term('górna granica współczynnika', h.highArg, fmtFixed(h.highArg, 3))] },
  ];
}
function shareFormulas(s: State): LiveFormula[] {
  const n = nums(s);
  const f = (name: string, w: number, all: number): LiveFormula => ({
    result: term(`udział słabego sprzętu w ${name}`, w / all, fmtPct(w / all), `sklad-${name === BUILD_A ? 0 : 1}`),
    expr: [term('słabi gracze', w, fmtInt(w)), '/', term('wszyscy gracze', all, fmtInt(all))],
  });
  return [f(BUILD_A, n.weakA, n.nA), f(BUILD_B, n.weakB, n.nB)];
}
function powerFormulas(s: State): LiveFormula[] {
  const n = nums(s);
  const p = n.power;
  const ex = Array.from({ length: EXAMPLE_HR }, () => term('przetrwanie mocniejszego sprzętu (przykład)', EXAMPLE_SURVIVAL, fmtFixed(EXAMPLE_SURVIVAL, 2)));
  const exExpr = ex.flatMap((t, k) => (k === 0 ? [t] : ['×', t]));
  const strongLeft = Number((1 - p.s).toFixed(2));
  const weakLeft = Number((1 - p.value).toFixed(2));
  return [
    { result: term('przetrwanie słabego sprzętu (przykład)', EXAMPLE_SURVIVAL ** EXAMPLE_HR, fmtFixed(EXAMPLE_SURVIVAL ** EXAMPLE_HR, 2)), expr: exExpr },
    { result: term(`przetrwanie na słabym sprzęcie po ${fmtInt(DAY2)} dniach`, p.value, fmtFixed(p.value, 2), 'km-aw'), expr: [term(`przetrwanie na mocniejszym sprzęcie po ${fmtInt(DAY2)} dniach`, p.s, fmtFixed(p.s, 2), 'km-a'), 'do potęgi', term('iloraz ryzyk (słaby sprzęt)', p.hr, fmtFixed(p.hr, 2), 'hr-sprzet')] },
    { result: term('stosunek odsetków odeszłych', weakLeft / strongLeft, fmtFixed(weakLeft / strongLeft, 2)), expr: [term('odeszli na słabym sprzęcie', weakLeft, fmtFixed(weakLeft, 2)), '/', term('odeszli na mocniejszym sprzęcie', strongLeft, fmtFixed(strongLeft, 2))] },
  ];
}
function answerFormulas(s: State): LiveFormula[] {
  const h = nums(s).build;
  if (Number(h.hr.toFixed(2)) >= 1) return [];
  const r = Number(h.hr.toFixed(2));
  return [{ result: term('o ile mniejsze dzienne ryzyko', 1 - r, fmtFixed(1 - r, 2), 'hr-build'), expr: ['1', '−', term(`iloraz ryzyk (build ${BUILD_B})`, r, fmtFixed(r, 2), 'hr-build')] }];
}

// ───────────────────────────── scena ─────────────────────────────
const hidden = (key: string, color: 'blue' | 'orange'): KmCurve => ({ key, pts: [[0, 1], [WINDOW, 1]], color, opacity: 0, tags: [key] });
const rowsAt = (s: State): ForestRow[] => {
  const n = nums(s);
  const show = (k: number): number => (s.phase >= 3 ? 1 : s.phase === 2 && k === 0 ? 1 : 0);
  return [
    forestRow('f-sprzet', 'słaby sprzęt', n.weak, false, show(0), 'hr-sprzet'),
    forestRow('f-build', `build ${BUILD_B} (ze sprzętem)`, n.build, false, show(1), 'hr-build'),
    forestRow('f-build1', 'tylko build (bez sprzętu)', n.one, true, show(2), 'hr-build1'),
  ];
};
const CAPTIONS = [
  `Dwie krzywe przetrwania (buildy ${BUILD_A} i ${BUILD_B}) i skład kohort pod nimi.`,
  `, ale kohorty różnią się sprzętem. Przerywana kreska — dzień ${DAY}.`, // początek zdania zależy od log-rank (picture)
  'Krzywe rozbite na cztery grupy: kolor to build, przerywana linia — słaby sprzęt. Z prawej iloraz ryzyk w skali logarytmicznej: kropka to iloraz, odcinek — przedział, pionowa linia 1 — brak wpływu.',
  'Na lewo od linii 1 ryzyko jest mniejsze, na prawo — większe. Szara kropka: model z samym buildem.',
  `Linia ciągła: odsetek na mocniejszym sprzęcie. Linia przerywana: ten odsetek podniesiony do potęgi ilorazu. Przerywana kreska — dzień ${DAY2}.`,
  'Przy tym samym sprzęcie kropka buildu leży na lewo od linii 1; porównanie kohort (szara kropka) leży bliżej niej.',
];
function dayMarks(s: State, f = STEPS_FRAME): ActorSpec[] {
  const n = nums(s);
  const w = n.power;
  return [
    { kind: 'blocks', id: 'dzien14-kropki', shape: 'sphere', items: [
      { key: 'k-mocny', pos: kmPos(f, DAY2, n.ref), size: 0.3, color: 'blue', tags: ['km-a'] },
      { key: 'k-slaby', pos: kmPos(f, DAY2, w.value), size: 0.3, color: 'blue', tags: ['km-aw'] },
    ] },
    { kind: 'labels', id: 'dzien14-podpisy', items: [
      { key: 'p-mocny', pos: kmPos(f, DAY2 + 0.6, n.ref + 0.07), text: `mocniejszy: ${fmtPct(w.s)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['km-a'] },
      { key: 'p-slaby', pos: kmPos(f, DAY2 + 0.6, w.value + 0.07), text: `słaby: ${fmtPct(w.value)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['km-aw'] },
    ] },
  ];
}
function picture(s: State): SceneSpec {
  const n = nums(s);
  const ph = s.phase;
  const c = s.cohort;
  const four = ph >= 2;
  let curves: KmCurve[];
  if (ph === 4) {
    const strong = subset(c, (b, w) => b === 0 && w === 0);
    const base = kmCurve('km-a', strong, 'blue');
    curves = [
      base,
      { ...base, key: 'km-aw', dashed: true, pts: base.pts.map(([d, v]) => [d, v ** n.power.hr] as [number, number]), tags: ['km-aw'] },
      hidden('km-b', 'orange'),
      hidden('km-bw', 'orange'),
    ];
  } else curves = four ? fourCurves(c) : [...twoCurves(c), hidden('km-aw', 'blue'), hidden('km-bw', 'orange')];
  const model = [
    { header: 'słaby sprzęt', shown: n.weak, tag: 'sprzet' },
    { header: `build ${BUILD_B}`, shown: n.build, tag: 'build' },
    { header: 'tylko build', shown: n.one, tag: 'build1' },
  ].slice(0, ph >= 3 ? 3 : 1);
  const emphasize = [[], [], ['hr-sprzet', 'wsp-sprzet'], ['hr-build', 'hr-build1'], ['km-a', 'km-aw', 'hr-sprzet'], ['hr-build']][ph];
  return mainScene({
    curves, four, cohort: c, rows: rowsAt(s),
    ...(ph === 1 ? { overlay: cohortTable(c, n.s7), mark: DAY } : ph >= 2 ? { overlay: modelTable(model) } : {}),
    ...(ph === 4 ? { mark: DAY2, extra: dayMarks(s) } : {}),
    caption: ph === 1 ? `${n.lr.p < ALPHA ? 'Krzywe się rozchodzą' : 'Krzywe prawie się pokrywają'}${CAPTIONS[1]}` : CAPTIONS[ph],
    ...(emphasize.length ? { emphasize } : {}),
  });
}
const view = (s: State): SceneSpec => picture(s);

/** Buildy (0 = BUILD_A, 1 = BUILD_B), w których krzywa słabego sprzętu choć raz wychodzi ponad krzywą pozostałych w oknie (sprawdzane w punktach skoków obu krzywych). */
export function weakCrossings(c: Cohort): number[] {
  return [0, 1].filter((b) => {
    const weak = subset(c, (bb, w) => bb === b && w === 1);
    const rest = subset(c, (bb, w) => bb === b && w === 0);
    const times = [...weak.times, ...rest.times].filter((t) => t <= WINDOW);
    return times.some((t) => kmAt(weak, t) > kmAt(rest, t) + 1e-12);
  });
}

// ───────────────────────────── kroki ─────────────────────────────
const steps: Array<Step<State>> = [
  {
    id: 'dane',
    title: 'Pytanie i szary odczyt',
    what: (s) => {
      const n = nums(s);
      return `Dwie krzywe przetrwania — build ${BUILD_A} (niebieska) i ${BUILD_B} (pomarańczowa) — ${n.lr.p < ALPHA ? 'rozchodzą się' : 'prawie się pokrywają'}: po ${fmtInt(DAY)} dniach zostaje ${fmtPct(n.s7[0])} graczy ${BUILD_A} i ${fmtPct(n.s7[1])} graczy ${BUILD_B}. [[test log-rank]] (zob. 8.I2): z = ${fmtFixed(n.lr.z, 2)}, ${pEq(n.lr.p)}. ${lrWords(n)} Pasek pod krzywymi pokazuje skład kohort: słaby sprzęt ma ${fmtPct(n.shareA)} graczy ${BUILD_A} (${fmtInt(n.weakA)} z ${fmtInt(n.nA)}) i ${fmtPct(n.shareB)} graczy ${BUILD_B} (${fmtInt(n.weakB)} z ${fmtInt(n.nB)}), czyli ${krotnie(n.shareB / n.shareA)} więcej.`;
    },
    why: `Porównanie grup miesza dwie rzeczy: skutek buildu i skutek składu kohorty (zob. 1.14, [[efekt składu]]). Kohorta ${BUILD_B} ma więcej słabego sprzętu, który skraca grę, więc ewentualny zysk z samouczka może się w tym gubić. Potrzebny rachunek, który porównuje graczy przy tym samym sprzęcie.`,
    formulas: shareFormulas,
    apply: (s) => ({ ...s, phase: stepNo('dane') }),
  },
  {
    id: 'mnoznik',
    title: 'Mnożnik ryzyka',
    what: (s) => {
      const h = nums(s).weak;
      return `Model Coxa opisuje ryzyko odejścia gracza w danym dniu (to [[ryzyko chwilowe]] z lekcji 3.14) tak: ryzyko gracza w dniu t = ryzyko bazowe dnia t × mnożnik słabego sprzętu (jeśli gracz go ma) × mnożnik buildu ${BUILD_B} (jeśli gra w ${BUILD_B}); t to numer dnia od dołączenia. [[ryzyko bazowe]] (baseline hazard) to ryzyko gracza bez żadnej z tych cech; może zmieniać się z dniami dowolnie, model go nie zakłada. Zakłada tylko, że mnożniki są stałe w czasie ([[proporcjonalne ryzyka]], zob. 8.I2). Program podaje współczynnik, a [[iloraz ryzyk]] (hazard ratio) = e do potęgi współczynnika (e ≈ ${fmtFixed(Math.E, 3)} to stała, a e do potęgi 0 daje 1, czyli brak wpływu). Dla słabego sprzętu współczynnik wynosi ${fmtFixed(h.coef, 3)}, więc iloraz = e do potęgi ${fmtFixed(h.coef, 3)} = ${hr2(h.hr)}. Tak działa [[model Coxa]] (Cox proportional hazards model). Krzywe są teraz rozbite na cztery grupy.`;
    },
    why: (s) => {
      const cross = weakCrossings(s.cohort);
      const names = fmtList(cross.map((b) => (b === 0 ? BUILD_A : BUILD_B)));
      return `Jeden mnożnik na cechę, liczony „przy pozostałych cechach takich samych”: słaby sprzęt przy tym samym buildzie, build przy tym samym sprzęcie. ${
        cross.length === 0
          ? 'Krzywe słabych (linie przerywane) leżą pod krzywymi pozostałych w obu buildach.'
          : `Krzywe słabych (linie przerywane) leżą przeważnie pod krzywymi pozostałych. Słabych graczy jest mało, więc ich krzywa jest poszarpana i w tym losowaniu miejscami wychodzi ponad drugą (${cross.length === 1 ? 'build' : 'buildy'} ${names}).`
      }`;
    },
    formulas: (s) => [hazardFormula(s)],
    apply: (s) => ({ ...s, phase: stepNo('mnoznik') }),
  },
  {
    id: 'odczyt',
    title: 'Odczyt tabeli',
    predict: predictBuild,
    what: (s) => {
      const n = nums(s);
      const [w, b, o] = [n.weak, n.build, n.one];
      const lo = pct(b.hr < 1 ? b.upper : b.lower);
      const hi = pct(b.hr < 1 ? b.lower : b.upper);
      const buildLine = excludesOne(b)
        ? `przy tym samym sprzęcie ryzyko odejścia w ${BUILD_B} jest w każdym dniu o ${pct(b.hr)}% ${changeWord(b)} (granice przedziału: od ${lo}% do ${hi}% ${changeWord(b)}).`
        : `przedział obejmuje 1, więc przy tym samym sprzęcie nie widać pewnej różnicy ryzyka między buildami.`;
      const oneLine = excludesOne(b) && o.p >= ALPHA
        ? ` Samouczek „znika”, bo ${BUILD_B} ma więcej słabego sprzętu.`
        : farther(b, o) ? ` To bliżej 1 niż po dodaniu sprzętu.` : ` W tym losowaniu to nie jest bliżej 1 niż po dodaniu sprzętu.`;
      return `Czytamy tabelę wiersz po wierszu. **Słaby sprzęt:** iloraz ${hr2(w.hr)} (przedział ${ci(w)}), ${pEq(w.p)}. W każdym dniu ryzyko odejścia na słabym sprzęcie jest ok. ${krotnie(w.hr)} większe niż na mocniejszym sprzęcie (średnim lub mocnym) w tym samym buildzie. Przedział w nawiasie to [[przedział ufności]] 95% (confidence interval): ilorazy zgodne z danymi; liczymy go z granic przedziału współczynnika, e do potęgi granic. **Build ${BUILD_B}:** iloraz ${hr2(b.hr)} (przedział ${ci(b)}), ${pEq(b.p)}: ${buildLine} **Tylko build** (model bez sprzętu): iloraz ${hr2(o.hr)}, ${pEq(o.p)}.${oneLine}`;
    },
    why: (s) => {
      const n = nums(s);
      const head = `Wiersz „build ${BUILD_B}” czytamy „przy tym samym sprzęcie”: model porównuje gracza z graczem, który ma pozostałe cechy takie same.`;
      return excludesOne(n.build)
        ? `${head} Tak efekt składu (więcej słabego sprzętu w ${BUILD_B}) przestaje zasłaniać samouczek: iloraz buildu przesunął się z ${hr2(n.one.hr)} na ${hr2(n.build.hr)}.`
        : `${head} Tak efekt składu (więcej słabego sprzętu w ${BUILD_B}) przestaje zasłaniać wiersz buildu: iloraz przesunął się z ${hr2(n.one.hr)} na ${hr2(n.build.hr)}, ale przedział nadal obejmuje 1.`;
    },
    formulas: intervalFormulas,
    apply: (s) => ({ ...s, phase: stepNo('odczyt') }),
  },
  {
    id: 'odsetki',
    title: 'Od ilorazu do odsetków',
    what: (s) => {
      const n = nums(s);
      const p = n.power;
      const left = [Number((1 - p.s).toFixed(2)), Number((1 - p.value).toFixed(2))];
      return `Ludzie pytają o odsetki, nie o ilorazy. Przy proporcjonalnych ryzykach przetrwanie grupy = przetrwanie grupy odniesienia do potęgi ilorazu. Przykład z okrągłymi liczbami: gdy na mocniejszym sprzęcie zostaje ${fmtPct(EXAMPLE_SURVIVAL)}, a iloraz wynosi ${fmtInt(EXAMPLE_HR)}, na słabym zostaje ${Array.from({ length: EXAMPLE_HR }, () => fmtFixed(EXAMPLE_SURVIVAL, 2)).join(' × ')} = ${fmtFixed(EXAMPLE_SURVIVAL ** EXAMPLE_HR, 2)}, czyli ${fmtPct(EXAMPLE_SURVIVAL ** EXAMPLE_HR)}. Teraz dane: grupa odniesienia to mocniejszy sprzęt w buildzie ${BUILD_A}, po ${fmtInt(DAY2)} dniach zostaje z niej ${fmtPct(p.s)}. Na słabym sprzęcie zostaje ${fmtFixed(p.s, 2)} do potęgi ${hr2(p.hr)} = ${fmtFixed(p.value, 2)}, czyli ${fmtPct(p.value)}. Odeszło więc ${fmtPct(left[0])} graczy na mocniejszym sprzęcie i ${fmtPct(left[1])} na słabym: stosunek odsetków odeszłych to ${fmtFixed(left[1] / left[0], 2)}, nie ${hr2(p.hr)} (pułapka 1).`;
    },
    why: 'Iloraz działa na ryzyko w każdym dniu, a odsetki odeszłych rosną z czasem i zbliżają się do 100% w obu grupach. Dlatego stosunek odsetków odeszłych jest mniejszy niż iloraz i z czasem maleje, choć iloraz stoi w miejscu.',
    formulas: powerFormulas,
    apply: (s) => ({ ...s, phase: stepNo('odsetki') }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const n = nums(s);
      const b = n.build;
      const head = excludesOne(b)
        ? `Przy tym samym sprzęcie samouczek zmienia dzienne ryzyko odejścia o ok. ${pct(b.hr)}% ${b.hr < 1 ? 'w dół' : 'w górę'} (iloraz ${hr2(b.hr)}, przedział ${ci(b)}). Porównanie kohort pokazało iloraz ${hr2(n.one.hr)} (${pEq(n.one.p)})${farther(b, n.one) ? `, bo ${BUILD_B} przyciągnęła więcej słabego sprzętu.` : `; kohorta ${BUILD_B} ma więcej słabego sprzętu.`}`
        : `W tym losowaniu iloraz buildu ${hr2(b.hr)} ma przedział ${ci(b)}, który obejmuje 1: nawet przy tym samym sprzęcie nie widać pewnej różnicy. Porównanie kohort dało iloraz ${hr2(n.one.hr)} (${pEq(n.one.p)}).`;
      return `${head} To wciąż porównanie przed/po w czasie: inne różnice kohort (pora roku, źródło graczy) model pomija, jeśli nie są cechą w tabeli (zob. lekcje 11.4 i 11.11).`;
    },
    why: `Odpowiedź ma dwie części: liczbę (iloraz z przedziałem) i granicę jej znaczenia: „przy tym samym sprzęcie” i „w każdym dniu”, a nie „o tyle mniej odeszłych”. Dane pochodzą z generatora, więc znamy prawdę: słaby sprzęt × ${fmtFixed(HR_WEAK, 1)}, build ${BUILD_B} × ${fmtFixed(HR_BUILD, 1)}; tabela z ${fmtInt(N_ALL)} graczy trafia w nie z błędem losowania, który pokazują przedziały.`,
    formulas: answerFormulas,
    apply: (s) => ({ ...s, phase: stepNo('odpowiedz') }),
  },
];

const lesson: Lesson<State> = {
  id: '8.I3',
  title: 'Samouczek czy sprzęt — co naprawdę zmienia ryzyko odejścia?',
  part: 8,
  level: 'dodatek',
  requires: ['8.I2'],
  defaultSeed: DEFAULT_SEED_I3,
  question,
  params: [],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
