/**
 * LEKCJA 8.D8 „Test chi-kwadrat niezależności (tabela dowolna)” — karta testu na wspólnym szablonie
 * (src/engine/testCard, docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.D8.md.
 * Dane stałe (600 awarii, sprzęt × rodzaj); od ziarna zależy tylko tasowanie.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, chi2Null, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA,
  CHI_MAX,
  MIN_EXPECTED,
  OFFLINE_ANY_BONF,
  OFFLINE_ANY_PLAIN,
  RESAMPLES,
  Z_PLAIN,
  bonferroniZ,
  cellsOf,
  chiCritical,
  cramer,
  drawShuffledChi,
  lessonData,
  minExpected,
  sumsOf,
  testOf,
  ZONE_TABLE,
  type Cell,
  type Data,
} from './model';
import { COL_NAMES, ROW_NAMES, cellName, fmtAdj, fmtSci, keyImage, pIs, type KeyOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Liczby karty (dane stałe — liczone raz). */
export function nums(d: Data) {
  const t = d.table;
  const s = sumsOf(t);
  const cells = cellsOf(t);
  const r = testOf(d);
  const df = r.df ?? NaN;
  const nCells = t.length * t[0].length;
  const bonf = bonferroniZ(nCells);
  const over = cells.filter((c) => Math.abs(c.adj) > bonf).sort((a, b) => Math.abs(b.adj) - Math.abs(a.adj));
  const bpr = s.cols.map((c) => c / (s.total / 20));
  return { t, s, cells, r, df, nCells, bonf, over, bpr, v: cramer(t), crit: chiCritical(df), minExp: minExpected(t), k: Math.min(t.length, t[0].length) };
}
export const N = nums(lessonData());
const cell = (i: number, j: number): Cell => N.cells[i * N.t[0].length + j];
const pct = (c: Cell): string => fmtPct(c.obs / N.s.rows[c.i], 1);
const MOCNY = N.t.length - 1;
/** Pułapka 1 (sprzęt × strefa startowa) — do odesłania w kroku „Siła związku”. */
const ZONE_COPY = ZONE_TABLE.map((r) => [...r]);
const ZONE_P = testOf({ table: ZONE_COPY }).pValue;

// ───────────────────────────── scena ─────────────────────────────

function keyOpts(c: C): KeyOptions {
  const swiat = c.reached('swiat');
  return {
    dash: c.reached('wklady') ? 1 : 0,
    second: c.reached('reszty') ? 'adj' : c.reached('wklady') ? 'contrib' : 'none',
    secondOpacity: 1,
    tint: c.reached('reszty') ? 1 : 0,
    threshold: N.bonf,
    bottom: swiat ? 'none' : c.reached('oczekiwane') ? 'exp' : 'pct',
    thermo: c.reached('wklady') && !swiat ? 1 : 0,
    free: c.stepId === 'stopnie' ? 1 : 0,
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const expFormula = (c: Cell): LiveFormula =>
  formula(term(`oczekiwane: ${cellName(c)}`, c.exp, 0, 'oczekiwane'), [term(`suma wiersza ${ROW_NAMES[c.i]}`, N.s.rows[c.i], 0), '×', term(`suma kolumny ${COL_NAMES[c.j]}`, N.s.cols[c.j], 0), '/', term('całość', N.s.total, 0)]);

const contribFormula = (c: Cell): LiveFormula => {
  const gap = Math.abs(c.obs - c.exp);
  return formula(term(`wkład: ${cellName(c)}`, c.contrib, 1, 'wklad'), [term('różnica', gap, 0), '×', term('różnica', gap, 0), '/', term('oczekiwane', c.exp, 0)]);
};

function chiFormula(): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  N.cells.forEach((c, k) => {
    if (k > 0) expr.push('+');
    expr.push(term(`wkład: ${cellName(c)}`, c.contrib, 1, 'wklad'));
  });
  return formula(term('chi-kwadrat', N.r.statistic, 1, 'chi'), expr, 'Suma dziewięciu wkładów.');
}

const pTerm = (label: string, p: number, tag?: string): FormulaTerm => ({ label, value: p, text: fmtSci(p), ...(tag ? { tag } : {}) });

const adjFormula = (c: Cell): LiveFormula =>
  formula(term(`reszta skorygowana: ${cellName(c)}`, c.adj, 2, 'reszta'), [term('zaobserwowane − oczekiwane', c.obs - c.exp, 0), '/', term('błąd standardowy komórki', c.se, 2)]);

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_EXPECTED = '8.D8-p-oczekiwane';
const PRED_CELL = cell(MOCNY, 0);
/** Nazwane pomyłki: przepisanie zaobserwowanej, rozkład równy na 9 komórek, rozkład równy w wierszu. */
const EXP_MISTAKES = [PRED_CELL.obs, N.s.total / N.nCells, N.s.rows[MOCNY] / N.t[0].length];

export function expectedVerdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(a - PRED_CELL.exp) <= 0.5) return 'trafione';
  if (EXP_MISTAKES.some((m) => Math.abs(a - m) <= 0.5)) return 'daleko';
  return Math.abs(a - PRED_CELL.exp) <= 4 ? 'blisko' : 'daleko';
}

const predictExpected: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EXPECTED,
  title: 'Ile awarii pamięci bez związku?',
  prompt: `Mocny sprzęt ma ${fmtInt(N.s.rows[MOCNY])} awarii, a pamięć to ${fmtInt(N.s.cols[0])} z ${fmtInt(N.s.total)} wszystkich awarii. **Ile awarii pamięci na mocnym sprzęcie oczekiwalibyśmy, gdyby rodzaj awarii nie zależał od sprzętu?**`,
  input: { type: 'number', min: 0, max: N.s.rows[MOCNY], step: 1, format: (v) => awarie(v) },
  hints: [
    'Bez związku mocny sprzęt ma taki sam odsetek awarii pamięci jak cała tabela.',
    `Odsetek pamięci w całej tabeli: ${fmtInt(N.s.cols[0])} / ${fmtInt(N.s.total)} = ${fmtNum(N.s.cols[0] / N.s.total)}.`,
    `${fmtInt(N.s.rows[MOCNY])} × ${fmtInt(N.s.cols[0])} / ${fmtInt(N.s.total)} = ${fmtInt(PRED_CELL.exp)}`,
  ],
  explanation: 'Oczekiwane = suma wiersza × suma kolumny / całość, czyli odsetek kolumny w całej tabeli razy liczba awarii w wierszu.',
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const verdict = expectedVerdict(a);
    let comment = `Pamięć to ${fmtPct(N.s.cols[0] / N.s.total)} wszystkich awarii, więc bez związku także ${fmtPct(N.s.cols[0] / N.s.total)} z ${fmtInt(N.s.rows[MOCNY])} awarii mocnego sprzętu. Zaobserwowano tylko ${fmtInt(PRED_CELL.obs)}.`;
    if (Math.abs(a - EXP_MISTAKES[0]) <= 0.5) comment = 'To liczba zaobserwowana. Oczekiwaną liczymy z sum wierszy i kolumn — mówi, ile byłoby, gdyby związku nie było.';
    else if (Math.abs(a - EXP_MISTAKES[1]) <= 0.5) comment = 'To podział wszystkich awarii po równo na dziewięć komórek. „Brak związku” nie znaczy „wszędzie tyle samo”: wiersze i kolumny mają różne sumy.';
    else if (Math.abs(a - EXP_MISTAKES[2]) <= 0.5) comment = 'To podział awarii mocnego sprzętu po równo na trzy rodzaje. Bez związku wiersz ma odsetki wiersza „razem”, a pamięć to tam połowa, nie trzecia część.';
    return { truthText: awarie(PRED_CELL.exp), verdict, comment };
  },
  samples: { correct: PRED_CELL.exp, wrong: PRED_CELL.obs },
};

function awarie(v: number): string {
  return fmtCount(v, 'awaria', 'awarie', 'awarii');
}

export const PREDICT_RESIDUALS = '8.D8-p-reszty';
const FALSE_IF_INDEPENDENT = 1 - (1 - ALPHA) ** N.nCells;
const predictResiduals: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_RESIDUALS,
  title: 'Ile tabel z „odkryciem”?',
  prompt: `Wyobraź sobie świat bez żadnego związku sprzętu z rodzajem awarii (te same sumy wierszy i kolumn). **Jak często w tabeli ${fmtInt(N.t.length)} × ${fmtInt(N.t[0].length)} choć jedna komórka odbiegnie od oczekiwanej o więcej niż ${fmtNum(Z_PLAIN)} błędu standardowego (w górę albo w dół)?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: `w ok. ${fmtPct(ALPHA)} tabel` },
      { id: 'b', text: `w ok. ${fmtPct(OFFLINE_ANY_PLAIN)} tabel` },
      { id: 'c', text: 'w ok. połowie tabel' },
    ],
  },
  hints: [
    'Ile komórek przeglądamy naraz?',
    `Jedna komórka przekracza ten próg w ok. ${fmtPct(ALPHA)} światów — a komórek jest ${fmtInt(N.nCells)}.`,
    `Gdyby komórki były niezależne: 1 − ${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(N.nCells)} ≈ ${fmtPct(FALSE_IF_INDEPENDENT)}; sumy wierszy i kolumn wiążą komórki, więc trochę mniej.`,
  ],
  explanation: `${fmtInt(N.nCells)} komórek to ${fmtInt(N.nCells)} szans na przypadkowe „odkrycie”. W 100 000 światów bez związku któraś komórka przekroczyła ${fmtNum(Z_PLAIN)} w ok. ${fmtPct(OFFLINE_ANY_PLAIN)} tabel.`,
  reveal: (answer) => {
    const verdict = answer === 'b' ? 'trafione' : 'daleko';
    const comment =
      answer === 'a'
        ? `${fmtPct(ALPHA)} to szansa dla jednej komórki. Komórek jest ${fmtInt(N.nCells)}, więc szans na przypadkowe przekroczenie jest dużo więcej.`
        : answer === 'c'
          ? `Za dużo: gdyby komórki były niezależne, wyszłoby ok. ${fmtPct(FALSE_IF_INDEPENDENT)}, a sumy wierszy i kolumn wiążą je ze sobą, więc jeszcze mniej.`
          : `Gdyby komórki były niezależne, wyszłoby ok. ${fmtPct(FALSE_IF_INDEPENDENT)}; są powiązane sumami, więc wychodzi mniej. To wciąż kilka razy więcej niż ${fmtPct(ALPHA)}.`;
    return { truthText: `ok. ${fmtPct(OFFLINE_ANY_PLAIN)} tabel`, verdict, comment };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const rowPctText = (i: number): string => `${ROW_NAMES[i]} ${N.t[i].map((_, j) => pct(cell(i, j))).join(' / ')}`;
const signedList = (cs: Cell[]): string => fmtList(cs.map((c) => `${cellName(c)} (${fmtAdj(c.adj)})`));
/** „słaby — nadmiar pamięci (+5,00) i niedobór GPU (−3,27)” dla wierszy z komórkami ponad progiem. */
function whereText(): string {
  const GEN = ['pamięci', 'GPU', 'sieci'];
  const parts: string[] = [];
  ROW_NAMES.forEach((n, i) => {
    const cs = N.over.filter((c) => c.i === i).sort((a, b) => a.j - b.j);
    if (cs.length > 0) parts.push(`${n} sprzęt ma ${fmtList(cs.map((c) => `${c.adj > 0 ? 'nadmiar' : 'niedobór'} awarii ${GEN[c.j]} (${fmtAdj(c.adj)})`))}`);
  });
  return parts.join('; ');
}

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: () => {
      const { t, s, bpr } = N;
      return `W tygodniu ${fmtInt(s.total)} sesji zakończyło się awarią klienta (liczymy pierwszą awarię sesji, każda sesja to inny gracz). Układamy je w [[tabela krzyżowa|tabelę krzyżową]] (contingency table) ${fmtInt(t.length)} × ${fmtInt(t[0].length)}: wiersze to klasa sprzętu (${fmtList(ROW_NAMES.map((n, i) => `${n} ${fmtInt(s.rows[i])}`))}), kolumny — rodzaj awarii (${fmtList(COL_NAMES.map((n, j) => `${n} ${fmtInt(s.cols[j])}`))}). Jeden klocek to jedna awaria. Kolumna ma szerokość ${fmtList(bpr.map((b) => fmtInt(b)))} klocków — tyle, ile wynosi jej suma podzielona przez ${fmtInt(s.total / 20)} — więc gdyby rodzaj nie zależał od sprzętu, stosy w jednym wierszu miałyby równą wysokość. [[odsetek z wiersza|Odsetki z wiersza]] (pas na dole): ${ROW_NAMES.map((_, i) => rowPctText(i)).join('; ')}. Test chi-kwadrat dla tabeli 2 × 2 (zob. 8.B11) tu nie wystarczy: wierszy i kolumn jest po ${fmtInt(t.length)}.`;
    },
    why: 'Jednostką jest sesja z awarią, jedna na gracza. Gdyby jeden gracz dawał wiele awarii, test liczyłby tę samą informację wiele razy i alarmowałby za często (zadanie 3).',
    formulas: () => ROW_NAMES.map((n, i) => formula(term(`odsetek pamięci: ${n}`, cell(i, 0).obs / N.s.rows[i], 3), [term(`awarie pamięci: ${n}`, cell(i, 0).obs, 0), '/', term(`suma wiersza ${n}`, N.s.rows[i], 0)])),
  },
  {
    id: 'oczekiwane',
    stage: 'miara',
    title: 'Tabela „gdyby nie było związku”',
    predict: predictExpected,
    what: () => {
      const { s } = N;
      const a = cell(0, 0);
      const b = cell(MOCNY, 0);
      const rowsText = (i: number): string => N.t[i].map((_, j) => fmtInt(cell(i, j).exp)).join(' / ');
      return `Gdyby rodzaj awarii nie zależał od sprzętu, w każdym wierszu byłyby te same odsetki co w wierszu „razem”: ${fmtList(COL_NAMES.map((n, j) => `${fmtPct(s.cols[j] / s.total)} ${n}`))}. Tak powstaje [[tabela oczekiwana]] (expected table); każda jej komórka to [[liczebność oczekiwana]] (zob. 8.B11): oczekiwane = suma wiersza × suma kolumny / całość. Słaby, pamięć: ${fmtInt(s.rows[0])} × ${fmtInt(s.cols[0])} / ${fmtInt(s.total)} = ${fmtInt(a.exp)}; mocny, pamięć: ${fmtInt(s.rows[MOCNY])} × ${fmtInt(s.cols[0])} / ${fmtInt(s.total)} = ${fmtInt(b.exp)}. Cała tabela (pas na dole, ten sam układ co mozaika): ${ROW_NAMES.map((n, i) => `${n} ${rowsText(i)}`).join('; ')}.`;
    },
    why: 'Brak związku to ten sam rozkład rodzajów awarii w każdej klasie sprzętu. Sumy wierszy i kolumn zostają te same, więc każda różnica między obiema tabelami to ślad związku albo przypadku.',
    formulas: () => [expFormula(cell(0, 0)), expFormula(cell(0, 1)), expFormula(cell(0, 2)), expFormula(cell(MOCNY, 0))],
    emphasize: () => ['oczekiwane'],
  },
  {
    id: 'wklady',
    stage: 'miara',
    title: 'Wkłady i chi-kwadrat',
    what: () => {
      const a = cell(0, 0);
      const b = cell(MOCNY, 0);
      const gap = (c: Cell): number => Math.abs(c.obs - c.exp);
      return `W każdej komórce liczymy różnicę zaobserwowane − oczekiwane, podnosimy ją do kwadratu i dzielimy przez oczekiwane — to wkład komórki. Słaby, pamięć: różnica ${fmtInt(a.obs)} − ${fmtInt(a.exp)} = ${fmtInt(a.obs - a.exp)}, wkład ${fmtInt(gap(a))} × ${fmtInt(gap(a))} / ${fmtInt(a.exp)} = ${fmtFixed(a.contrib, 1)}. Mocny, pamięć: różnica ${fmtInt(b.obs)} − ${fmtInt(b.exp)} = ${fmtInt(b.obs - b.exp)}, wkład ${fmtInt(gap(b))} × ${fmtInt(gap(b))} / ${fmtInt(b.exp)} = ${fmtFixed(b.contrib, 1)}. Wkład każdej komórki stoi w mozaice obok liczby awarii, a [[statystyka chi-kwadrat|chi-kwadrat]] (chi-squared statistic) to ich suma (zob. 4.19): ${N.cells.map((c) => fmtFixed(c.contrib, 1)).join(' + ')} = ${fmtFixed(N.r.statistic, 1)}. Kreska w każdej komórce mozaiki pokazuje, gdzie byłby szczyt stosu bez związku.`;
    },
    why: () => {
      const mid = N.cells.filter((c) => c.i === 1);
      const top = N.cells.reduce((m, c) => (c.contrib > m.contrib ? c : m));
      return `Dzielenie przez oczekiwane mierzy różnicę względem tego, czego się spodziewamy. Średni sprzęt ma dużo awarii, ale odbiega mało — jego trzy komórki wnoszą razem ${mid.map((c) => fmtFixed(c.contrib, 1)).join(' + ')} = ${fmtFixed(mid.reduce((a, c) => a + c.contrib, 0), 1)}. Najwięcej wnosi ${cellName(top)} (${fmtFixed(top.contrib, 1)}): o ${fmtCount(Math.abs(top.obs - top.exp), 'awarię', 'awarie', 'awarii')} ${top.obs < top.exp ? 'mniej' : 'więcej'}, niż oczekiwano (${fmtInt(top.exp)}).`;
    },
    formulas: () => [contribFormula(cell(0, 0)), contribFormula(cell(MOCNY, 0)), chiFormula()],
    animate: {
      duration: 3,
      lead: 'Różnice w komórkach rosną do kwadratu, dzielą się przez oczekiwane i spływają do termometru.',
      frame: (_prev, next, t) => keyImage(next.data.table, { ...keyOpts(next), thermo: t, secondOpacity: t, dash: t }),
    },
    emphasize: () => ['wklad', 'chi'],
  },
  {
    id: 'stopnie',
    stage: 'miara',
    title: 'Stopnie swobody',
    what: () => {
      const { t, s, df } = N;
      const free = (t.length - 1) * (t[0].length - 1);
      const e = (i: number, j: number): number => cell(i, j).exp;
      return `Sumy wierszy i kolumn są ustalone. Wystarczy wpisać ${fmtInt(t.length - 1)} × ${fmtInt(t[0].length - 1)} = ${fmtInt(free)} komórki (podświetlone na dole), a pozostałe ${fmtInt(t.length * t[0].length - free)} wynika z sum, np. słaby, sieć: ${fmtInt(s.rows[0])} − ${fmtInt(e(0, 0))} − ${fmtInt(e(0, 1))} = ${fmtInt(e(0, 2))}. Dlatego [[stopnie swobody]] (degrees of freedom) = (wiersze − 1) × (kolumny − 1) = (${fmtInt(t.length)} − 1) × (${fmtInt(t[0].length)} − 1) = ${fmtInt(df)}. Cały ten rachunek to [[test chi-kwadrat niezależności]] (chi-squared test of independence): sprawdza, czy dwie cechy kategoryczne są powiązane, porównując tabelę zaobserwowaną z oczekiwaną przy braku związku.`;
    },
    why: () => `Bez związku chi-kwadrat wynosi średnio tyle, ile stopni swobody, czyli ${fmtInt(N.df)}. Nasze ${fmtFixed(N.r.statistic, 1)} to ${krotnie(N.r.statistic / N.df)} więcej: ${fmtFixed(N.r.statistic, 1)} / ${fmtInt(N.df)} = ${fmtFixed(N.r.statistic / N.df, 2)}.`,
    formulas: () => [formula(term('stopnie swobody', N.df, 0), ['(', term('liczba wierszy', N.t.length, 0), '− 1) × (', term('liczba kolumn', N.t[0].length, 0), '− 1)'])],
    emphasize: () => ['wolne'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez związku i wartość p',
    what: () =>
      `Gdyby związku nie było ([[hipoteza zerowa]]), chi-kwadrat skakałoby według [[rozkład chi-kwadrat|rozkładu chi-kwadrat]] o ${fmtCountCase4(N.df)} swobody — krzywa na dole. Granica ${fmtPct(ALPHA)} wynosi ${fmtFixed(N.crit, 2)}; nasze ${fmtFixed(N.r.statistic, 1)} leży daleko za nią. [[wartość p|Wartość p]] = pole pod krzywą za wynikiem: ${pIs(N.r.pValue)}, czyli mniej niż ${fmtNum(0.001, 3)}. Krzywa jest przybliżeniem i działa, gdy wszystkie oczekiwane wynoszą co najmniej ok. ${fmtInt(MIN_EXPECTED)} (zob. 8.B11) — tu najmniejsza to ${fmtInt(N.minExp)}. Przy mniejszych licz p tasowaniem.`,
    why: 'Wartość p mówi, jak często świat bez związku dawałby chi-kwadrat co najmniej tak duże jak nasze. Krzywa to skrót tasowania — w następnym kroku sprawdzimy ją, tasując rodzaje awarii.',
    formulas: () => [formula(pTerm('wartość p', N.r.pValue, 'p'), [pTerm(`pole rozkładu chi-kwadrat za ${fmtFixed(N.r.statistic, 1)}`, N.r.pValue, 'ogon')]), formula(term(`granica ${fmtPct(ALPHA)}`, N.crit, 2), [term(`punkt, za którym leży ${fmtPct(ALPHA)} rozkładu`, N.crit, 2)])],
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      let total = 0;
      let max = 0;
      for (const v of sim.values) { total += v; max = Math.max(max, v); }
      const n = sim.values.length;
      const head = `[[test permutacyjny|Tasowanie]] (zob. 7.1): rodzaj awarii przeskakuje losowo między ${fmtInt(N.s.total)} sesjami, a sumy wierszy i kolumn zostają te same. ${fmtInt(n)} tasowań buduje histogram, który kładzie się na krzywą; średnia chi-kwadrat z tasowań w tym losowaniu wynosi ${fmtFixed(total / n, 2)} (krzywa: ${fmtInt(N.df)}).`;
      return sim.extreme === 0
        ? `${head} Żadne tasowanie nie doszło do ${fmtFixed(N.r.statistic, 1)} (największe: ${fmtFixed(max, 1)}), więc p z tasowań wynosi najwyżej 1 / ${fmtInt(n + 1)} = ${fmtFixed(1 / (n + 1), 4)} — to górne oszacowanie, krzywa daje ${fmtSci(N.r.pValue)}.`
        : `${head} Tasowań z chi-kwadrat co najmniej ${fmtFixed(N.r.statistic, 1)}: ${fmtInt(sim.extreme)}, więc p z tasowań ≈ ${fmtInt(sim.extreme + 1)} / ${fmtInt(n + 1)} = ${fmtFixed(sim.pValue, 4)}.`;
    },
    why: 'Tasowanie nie potrzebuje wzoru na rozkład; zgodność z krzywą pokazuje, że krzywa to dobry skrót. Przy tak małym p tasowanie mówi tylko „mniej niż jedno na dziesięć tysięcy” — dokładniej podaje je krzywa.',
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'reszty',
    stage: 'efekt',
    title: 'Gdzie siedzi związek',
    predict: predictResiduals,
    what: () => {
      const { s } = N;
      const a = cell(0, 0);
      const b = cell(MOCNY, 0);
      const share = (x: number): string => fmtNum(x / s.total);
      return `Test ogólny mówi tylko „jest związek”. Żeby wskazać komórki, liczymy dla każdej [[reszta skorygowana|resztę skorygowaną]] (adjusted standardized residual): o ile błędów standardowych komórka odbiega od oczekiwanej. Bez związku zachowuje się jak [[wynik z]] (zob. 1.6). reszta skorygowana = (zaobserwowane − oczekiwane) / √(oczekiwane × (1 − udział wiersza) × (1 − udział kolumny)). Słaby, pamięć: udział wiersza ${fmtInt(s.rows[0])} / ${fmtInt(s.total)} = ${share(s.rows[0])}, udział kolumny ${fmtInt(s.cols[0])} / ${fmtInt(s.total)} = ${share(s.cols[0])}, błąd √(${fmtInt(a.exp)} × ${fmtNum(1 - s.rows[0] / s.total)} × ${fmtNum(1 - s.cols[0] / s.total)}) = ${fmtFixed(a.se, 2)}, reszta ${fmtInt(a.obs - a.exp)} / ${fmtFixed(a.se, 2)} = ${fmtFixed(a.adj, 2)}. Mocny, pamięć: ${fmtInt(b.obs - b.exp)} / ${fmtFixed(b.se, 2)} = ${fmtFixed(b.adj, 2)}. Komórek jest ${fmtInt(N.nCells)}, więc próg poprawiamy jak w [[poprawka bonferroniego|poprawce Bonferroniego]] (zob. 7.8): granica z dla ${fmtNum(ALPHA)} / ${fmtInt(N.nCells)} (dwustronnie) to ${fmtFixed(N.bonf, 2)}. Przekraczają go: ${signedList(N.over)}.`;
    },
    why: `Test ogólny mówi „jest związek”, reszty pokazują, gdzie. Ale to ${fmtInt(N.nCells)} porównań naraz (zob. 7.8): bez żadnego związku któraś komórka przekracza ±${fmtNum(Z_PLAIN)} w ok. ${fmtPct(OFFLINE_ANY_PLAIN)} tabel (pułapka 2), a próg ${fmtFixed(N.bonf, 2)} — w ok. ${fmtPct(OFFLINE_ANY_BONF)}.`,
    formulas: () => [adjFormula(cell(0, 0)), adjFormula(cell(MOCNY, 0)), formula(term('próg z poprawką', N.bonf, 2, 'reszta'), [term(`granica z dla ${fmtNum(ALPHA)} / ${fmtInt(N.nCells)} komórek`, N.bonf, 2)])],
    animate: {
      duration: 2.5,
      lead: 'Komórki podbarwiają się według reszt: nadmiar pomarańczowy, niedobór niebieski, mocniej przy większej reszcie.',
      frame: (_prev, next, t) => keyImage(next.data.table, { ...keyOpts(next), tint: t, secondOpacity: t }),
    },
    emphasize: () => ['reszta'],
  },
  {
    id: 'sila',
    stage: 'efekt',
    title: 'Siła związku',
    what: () => {
      const { s, k, v } = N;
      const denom = s.total * (k - 1);
      const top = cell(0, 0).obs / s.rows[0];
      const bot = cell(MOCNY, 0).obs / s.rows[MOCNY];
      return `Wartość p mówi, że związek jest, ale nie mówi, jak silny. Miarą siły jest [[V Craméra]] (Cramér's V): od 0 (brak związku) do 1 (jedna cecha wyznacza drugą), niezależnie od liczby danych. V Craméra = √(chi-kwadrat / (całość × (mniejsza z liczb wierszy i kolumn − 1))). Tu: ${fmtInt(s.total)} × ${fmtInt(k - 1)} = ${fmtInt(denom)}, ${fmtFixed(N.r.statistic, 1)} / ${fmtInt(denom)} = ${fmtFixed(N.r.statistic / denom, 4)}, V = √${fmtFixed(N.r.statistic / denom, 4)} = ${fmtFixed(v, 2)}. W odsetkach: awarie pamięci to ${fmtPct(top, 1)} awarii słabego sprzętu i ${fmtPct(bot, 1)} mocnego — ${fmtFixed(top * 100, 1)} − ${fmtFixed(bot * 100, 1)} = ${fmtFixed((top - bot) * 100, 1)} [[punkt procentowy|punktu procentowego]] różnicy. To związek umiarkowany: wyraźny w odsetkach, daleki od 1.`;
    },
    why: () => `„Istotne” nie znaczy „silne”: przy dziesiątkach tysięcy sesji p bywa równie małe jak nasze, a V bliskie zera (pułapka 1: ${pIs(ZONE_P)}, V = ${fmtFixed(cramer(ZONE_COPY), 2)}). Raport podaje odsetki z wiersza i V, nie samo p.`,
    formulas: () => {
      const denom = N.s.total * (N.k - 1);
      return [
        formula(term('chi-kwadrat / mianownik', N.r.statistic / denom, 4), [term('chi-kwadrat', N.r.statistic, 1, 'chi'), '/', term('całość × (mniejszy wymiar − 1)', denom, 0)]),
        formula(term('V Craméra', N.v, 2, 'efekt'), ['√', term('chi-kwadrat / mianownik', N.r.statistic / denom, 4)]),
      ];
    },
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Rodzaj awarii jest powiązany z klasą sprzętu: chi-kwadrat = ${fmtFixed(N.r.statistic, 1)} przy ${fmtCountCase4(N.df)} swobody, ${pIs(N.r.pValue)} (mniej niż ${fmtNum(0.001, 3)}), V Craméra = ${fmtFixed(N.v, 2)} — związek umiarkowany. Gdzie (próg ${fmtFixed(N.bonf, 2)}): ${whereText()}. Związek to nie przyczyna: klasa sprzętu idzie w parze z wersją sterowników i jakością łącza (zob. część 11).`,
    why: 'p mówi „to nie przypadek”; V i odsetki z wiersza — jak silnie; reszty — gdzie. Do decyzji potrzeba wszystkich trzech.',
    emphasize: () => ['reszta', 'wynik'],
  },
];

function fmtCountCase4(df: number): string {
  return fmtCountCase(df, 'stopniu', 'stopniach');
}

export default buildTestCard<Data>({
  id: '8.D8',
  title: 'Słaby sprzęt pada na pamięci, mocny na sieci — związek czy przypadek?',
  cardName: 'chi-kwadrat niezależności',
  level: 'rdzeń',
  requires: ['1.12'],
  defaultSeed: 1,
  question: () => {
    const p = (i: number, j: number): string => pct(cell(i, j));
    return `W tygodniu **${fmtInt(N.s.total)} sesji** zakończyło się awarią klienta (liczymy pierwszą awarię sesji, każda sesja innego gracza). Raport awarii podaje rodzaj: **${COL_NAMES.join(' / ')}**. Na słabym sprzęcie ${p(0, 0)} awarii to pamięć, na mocnym tylko ${p(MOCNY, 0)}; za to na mocnym ${p(MOCNY, 2)} to sieć, na słabym ${p(0, 2)}. Czy rodzaj awarii jest powiązany z klasą sprzętu — czy przy ${fmtInt(N.s.total)} awariach takie różnice odsetków daje sam przypadek? Jeśli związek jest, to jak silny i gdzie siedzi?`;
  },
  data: () => lessonData(),
  test: testOf,
  card: {
    pytanie: 'rodzaj a sprzęt?',
    dane: () => `${fmtInt(N.s.total)} awarii, ${fmtInt(N.t.length)} × ${fmtInt(N.t[0].length)}`,
    miara: (c) => `chi² = ${fmtFixed(c.result.statistic, 1)}`,
    p: (c) => pIs(c.result.pValue),
    symulacja: (c) => (!c.sim ? '—' : c.sim.extreme === 0 ? `p ≤ ${fmtFixed(c.sim.pValue, 4)}` : `p ≈ ${fmtFixed(c.sim.pValue, 4)}`),
    efekt: { value: () => `V = ${fmtFixed(N.v, 2)}`, at: 'sila' },
  },
  nullDist: chi2Null({ domain: () => [0, CHI_MAX], axisTitle: 'chi-kwadrat' }),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie rodzajów awarii',
    resamples: RESAMPLES,
    draw: drawShuffledChi,
    axis: 'null',
    tails: 'greater',
    lead: 'Rodzaje awarii przeskakują losowo między sesjami (sumy zostają) — histogram chi-kwadrat rośnie na tle krzywej.',
  },
  assumptions: [
    { short: 'każda awaria — inny gracz', text: 'każda awaria pochodzi od innego gracza i trafia do jednej komórki, więc awarie są niezależne (zadanie 3 pokazuje, co się dzieje, gdy gracz daje ich wiele);' },
    { short: `oczekiwane co najmniej ${fmtInt(MIN_EXPECTED)}`, text: `wszystkie oczekiwane wynoszą co najmniej ok. ${fmtInt(MIN_EXPECTED)} (tu najmniejsza: ${fmtInt(N.minExp)}); przy mniejszych p liczy się tasowaniem;` },
    { short: 'kategorie ustalone z góry', text: 'klasy sprzętu i rodzaje awarii ustalono przed obejrzeniem danych — scalanie kolumn „pod wynik” to kolejne porównanie, którego test nie widzi.' },
  ],
  steps,
  scene: (c) => keyImage(c.data.table, keyOpts(c)),
  caption: (c) =>
    c.reached('reszty')
      ? 'Mozaika podbarwiona resztami skorygowanymi: nadmiar pomarańczowy, niedobór niebieski; obrys — reszta ponad próg z poprawką. Dół: świat bez związku.'
      : c.reached('swiat')
        ? 'Góra: mozaika awarii z kreskami „tu byłoby bez związku” i wkładami. Dół: rozkład chi-kwadrat — świat bez związku.'
        : c.reached('oczekiwane')
          ? 'Góra: mozaika zaobserwowana (1 klocek = 1 awaria). Dół: tabela oczekiwana w tym samym układzie i termometr chi-kwadrat.'
          : `Mozaika ${fmtInt(N.s.total)} awarii: szerokość kolumny ∝ suma kolumny, 1 klocek = 1 awaria. Dół: odsetki z wiersza.`,
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
