import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA_SD, CLUSTER, CRASH, DAY_SESSIONS, DAY_USERS, DEFF, DIFF, DIFF_FACTOR, DIFF_SHARE, HANG, ICC, LOAD_E, LOAD_SD, MONTH_N, N_MONTH, N_NOW, QS,
  RATE_NOW, RULE, SUM_SQ, TARGET, WEEK_N, Z, calcRows, densityAt, drawCrashes, fpcN, marginProp, n0Mean, n0Quantile, plan, roundN, seProp, sigDigits,
  type CalcRow, type RowId,
} from './model';
import { sandbox } from './sandbox';
import { barsScene, chartScene, nowMark, pct1, pkt, pm, type Mark } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Dokładność odsetka (ułamek, suwak kroku 4) i czasu ładowania (s, suwak kroku 5). */
  E: number;
  Es: number;
  /** Awarie w zapisanej próbie tego tygodnia (krok 1; −1 = jeszcze nie losowano). */
  crashes: number;
}

export const STEP_ORDER = ['obecnie', 'pierwiastek', 'odwracamy', 'poprawka', 'percentyle', 'rzadkie', 'jednostki', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

const setup = (env: Env): State => ({ phase: 0, E: Number(env.params.E ?? 0.5) / 100, Es: Number(env.params.Es ?? LOAD_E), crashes: -1 });

// ───────────── liczby pomocnicze ─────────────

const P = (x: number): string => fmtNum(x, 4);
const sec = (x: number): string => fmtFixed(x, 2);
const SE_NOW = seProp(CRASH, N_NOW), SE_NOW_FPC = seProp(CRASH, N_NOW, WEEK_N), M_NOW = marginProp(CRASH, N_NOW, WEEK_N);
export const LAW_NS = [500, 2000, 8000] as const;
const PLAN = plan(TARGET);
const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const pT = (): FormulaTerm => T('odsetek awarii', CRASH, P(CRASH));
const qT = (): FormulaTerm => T('1 − odsetek', 1 - CRASH, P(1 - CRASH));
const nT = (n: number, label = 'sesji w próbie'): FormulaTerm => T(label, n, fmtInt(n), 'proba');
const ptT = (label: string, x: number, tag?: string): FormulaTerm => T(`${label} [punkty procentowe]`, x * 100, pkt(x), tag);
const sessions = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

// ───────────── kalkulator ─────────────

const ROW_LABEL: Record<RowId, string> = {
  odsetek: 'odsetek awarii', srednia: 'średnia ładowania', mediana: 'mediana ładowania', p95: 'p95 ładowania', p99: 'p99 ładowania',
  rzadkie: `zawieszenie ${fmtNum(HANG * 100, 1)}%`, roznica: `różnica ${fmtNum(DIFF, 1)} ms`, uzytkownicy: 'odsetek (użytkownicy)',
};
function rowAccuracy(id: RowId, s: State): string {
  if (id === 'odsetek' || id === 'uzytkownicy') return pm(s.E);
  if (id === 'rzadkie') return 'choć jedno, szansa 95%';
  if (id === 'roznica') return 'w każdej grupie';
  return `±${sec(s.Es)} s`;
}
function calcTable(rows: CalcRow[], s: State): OverlaySpec {
  return {
    kind: 'table', id: 'kalkulator', placement: 'bottom', title: 'Kalkulator (liczebność bez poprawki na tydzień)',
    columns: ['dokładność', 'potrzebna liczebność', 'część tygodnia'],
    rows: rows.map((r) => ({ header: ROW_LABEL[r.id], cells: [{ text: rowAccuracy(r.id, s) }, { text: fmtInt(r.n), strong: r.id === 'p99' }, { text: pct1(r.n / WEEK_N) }] })),
  };
}
const CALC_ROWS = [5, 7, 8];
function calcScene(s: State, upto: number, caption: string): SceneSpec {
  const rows = calcRows(s.E, s.Es, upto);
  return barsScene({
    rows: rows.map((r) => ({ key: r.id, label: ROW_LABEL[r.id], n: r.n })), domain: [100, 100_000],
    lines: [{ key: 'obecnie', n: N_NOW, text: `obecnie ${fmtInt(N_NOW)}`, color: 'muted' }, { key: 'tydzien', n: WEEK_N, text: `tydzień ${fmtInt(WEEK_N)}`, color: 'ink' }],
    title: 'Słupki: liczebność bez poprawki na tydzień (skala logarytmiczna)', table: calcTable(rows, s), caption,
  });
}

// ───────────── wykres ─────────────

const lawMark = (n: number): Mark => ({ key: `n${n}`, n, margin: marginProp(CRASH, n), text: `${fmtInt(n)}: ±${pkt(marginProp(CRASH, n))}` /* jednostka w tytule osi */, anchor: 'right' });
const n0Mark = (E: number): Mark => ({ key: 'bez', n: plan(E).n0, margin: E, text: `bez poprawki: ${fmtInt(plan(E).n0)}`, anchor: 'right', dy: -0.5 });
const fpcMark = (E: number): Mark => ({ key: 'z', n: plan(E).n, margin: E, text: `z poprawką: ${fmtInt(plan(E).n)}`, anchor: 'right', color: 'accent' });
const CAP_CURVES = 'Ciągła krzywa: dokładność z poprawką na tydzień (spada do zera przy całym tygodniu). Przerywana: bez poprawki.';

function view(s: State): SceneSpec {
  switch (s.phase) {
    case 0: return chartScene({ curves: null, target: TARGET, marks: [], caption: 'Oś pozioma: liczba sesji w próbie. Pozioma kreska: wymaganie szefa.' });
    case 1: return chartScene({ curves: 1, target: TARGET, marks: [nowMark()], caption: CAP_CURVES });
    case 2: return chartScene({ curves: 1, target: TARGET, marks: [nowMark(), ...LAW_NS.map(lawMark)], caption: 'Znaczniki na krzywej przerywanej: 500, 2 000 i 8 000 sesji — za każdym razem 4 razy więcej.' });
    case 3: return chartScene({ curves: 1, target: TARGET, marks: [nowMark(), n0Mark(TARGET)], caption: 'Krzywa przerywana przecina kreskę celu przy liczebności z odwróconego wzoru.' });
    case 4: return chartScene({ curves: 1, target: s.E, marks: [nowMark(), n0Mark(s.E), fpcMark(s.E)], caption: 'Krzywa ciągła (z poprawką) przecina kreskę celu wcześniej niż przerywana.' });
    case 5: return calcScene(s, CALC_ROWS[0], 'Każda metryka ma swój słupek; liczby w tabeli pod spodem.');
    case 6: return calcScene(s, CALC_ROWS[1], 'Dwa nowe wiersze: rzadkie zdarzenie i wykrycie różnicy.');
    case 7: return calcScene(s, CALC_ROWS[2], 'Ostatni wiersz: odsetek awarii, gdy losujemy użytkowników, a nie sesje.');
    default: return chartScene({ curves: 1, target: TARGET, marks: [nowMark(), fpcMark(TARGET)], caption: 'Plan: frakcja próbkowania z poprawką na tydzień trafia dokładnie w cel.' });
  }
}

// ───────────── predykcje ─────────────

export const PREDICT_LAW = 'p520-p-pierwiastek';
export const PREDICT_P99 = 'p520-p-p99';
const N4 = 4 * N_NOW;
const predictLaw: PredictTask = {
  kind: 'predykcja', id: PREDICT_LAW, title: 'cztery razy więcej sesji',
  prompt: `Zapisujemy 4 razy więcej sesji: ${fmtInt(N4)} zamiast ${fmtInt(N_NOW)}. **Jak zmieni się dokładność odsetka awarii?**`,
  input: { type: 'choice', options: [{ id: 'x4', text: '4 razy lepsza (pas 4 razy węższy)' }, { id: 'x2', text: '2 razy lepsza' }, { id: 'bez', text: 'bez zmian — odsetek awarii jest ten sam' }] },
  hints: [
    'Dokładność to dwa błędy standardowe, a liczba sesji stoi we wzorze pod pierwiastkiem.',
    'Jeśli liczebność rośnie 4 razy, to pierwiastek z niej rośnie tyle, ile wynosi pierwiastek z 4.',
    `bez poprawki: 2 × √(${P(CRASH)} × ${P(1 - CRASH)} / ${fmtInt(N_NOW)}) = ${pm(marginProp(CRASH, N_NOW))}, a 2 × √(${P(CRASH)} × ${P(1 - CRASH)} / ${fmtInt(N4)}) = ${pm(marginProp(CRASH, N4))}`,
  ],
  explanation: 'Błąd standardowy maleje jak 1 / pierwiastek z liczebności: 4 razy więcej danych to tylko 2 razy lepsza dokładność.',
  reveal: (answer) => {
    const a = String(answer), truth = `2 razy lepsza: ${pm(marginProp(CRASH, N_NOW))} → ${pm(marginProp(CRASH, N4))} (bez poprawki)`;
    if (a === 'x2') return { truthText: truth, verdict: 'trafione', comment: 'Tak. Liczba sesji stoi pod pierwiastkiem, a √4 = 2.' };
    if (a === 'x4') return { truthText: truth, verdict: 'daleko', comment: 'Kusi proporcja „4 razy więcej danych, 4 razy lepiej”. Ale liczba sesji stoi pod pierwiastkiem, więc zysk to tylko √4 = 2 razy.' };
    return { truthText: truth, verdict: 'daleko', comment: 'Sam odsetek się nie zmienia, ale jego oszacowanie z większej próby mniej skacze. Dokładność opisuje właśnie to skakanie.' };
  },
  samples: { correct: 'x2', wrong: 'x4' },
};

/** Ile razy więcej sesji dla p99 niż dla średniej (przy tej samej dokładności; dokładność się skraca). */
export const P99_RATIO = roundN(n0Quantile(QS[2], LOAD_E)) / roundN(n0Mean(LOAD_SD, LOAD_E));
export function p99Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 2.5) return 'daleko'; // „tyle samo” albo „2 razy”
  if (g >= 55 && g <= 90) return 'trafione';
  return g >= 25 && g <= 200 ? 'blisko' : 'daleko';
}
const predictP99: PredictTask = {
  kind: 'predykcja', id: PREDICT_P99, title: 'p99 a średnia',
  prompt: `Średni czas ładowania strefy z dokładnością ±${sec(LOAD_E)} s wymaga kilkuset sesji. **Ile razy więcej sesji trzeba, żeby z tą samą dokładnością znać p99 czasu ładowania?** Wpisz, ile razy.`,
  input: { type: 'number', min: 0.5, max: 1000, step: 0.1, unit: 'razy', format: (v) => krotnie(v) },
  hints: [
    'p99 zależy tylko od najdłuższego 1% ładowań. Pomyśl, ile takich ładowań jest w kilkuset sesjach.',
    'W ogonie wartości leżą rzadko i daleko od siebie, więc kilka przypadkowych ładowań przesuwa p99 o dużo. Odpowiedź jest raczej w dziesiątkach niż w jednościach.',
    `${fmtInt(roundN(n0Quantile(QS[2], LOAD_E)))} / ${fmtInt(roundN(n0Mean(LOAD_SD, LOAD_E)))} = ${fmtNum(P99_RATIO, 1)}`,
  ],
  explanation: `Średnia: ${fmtInt(roundN(n0Mean(LOAD_SD, LOAD_E)))} sesji, p99: ${fmtInt(roundN(n0Quantile(QS[2], LOAD_E)))} sesji, czyli ok. ${krotnie(P99_RATIO, 0)} więcej.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = p99Verdict(g), truth = `${krotnie(P99_RATIO)} więcej`;
    const comment = verdict === 'trafione' ? 'Tak: ogon jest rzadki, a p99 trzeba znać tak samo dokładnie jak średnią.'
      : g <= 2.5 ? 'Kusi myśl, że skoro to ta sama próba i ta sama dokładność, to i podobna liczba sesji. Ale p99 opiera się tylko na 1% najdłuższych ładowań, a tam wartości są rozstrzelone.'
        : verdict === 'blisko' ? 'Dobry kierunek: wielokrotnie więcej. Dokładny rachunek z gęstości w ogonie daje jeszcze inną liczbę.'
          : 'Za dużo. p99 jest drogie, ale nie aż tak: decyduje gęstość wartości w ogonie.';
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: 70, wrong: 1 },
};

// ───────────── kroki ─────────────

function rowsWithMax(rows: CalcRow[]): string {
  const top = Math.max(...rows.map((r) => r.n));
  return fmtList(rows.filter((r) => r.n === top).map((r) => ROW_LABEL[r.id]));
}

const steps: Array<Step<State>> = [
  {
    id: 'obecnie', title: 'Jak dokładne jest obecne 5%?',
    what: (s) => `Raport liczy odsetek awarii z ${sessions(N_NOW)}. W tym losowaniu awarię miało ${fmtInt(s.crashes)} z nich, czyli ${fmtInt(s.crashes)} / ${fmtInt(N_NOW)} = ${fmtPct(s.crashes / N_NOW, 2)}. Inna próba dałaby inny wynik; typowy rozrzut takich wyników to [[błąd standardowy]] (standard error) odsetka. Do planu bierzemy odsetek z wielu tygodni, ${fmtPct(CRASH, 2)}: błąd standardowy = √(odsetek × (1 − odsetek) / liczebność) = √(${P(CRASH)} × ${P(1 - CRASH)} / ${fmtInt(N_NOW)}) = ${pkt(SE_NOW)} punktu procentowego. Próba to ${fmtNum(RATE_NOW * 100)}% tygodnia, więc [[poprawka na skończoną populację]] z lekcji 5.3 mnoży go przez √(1 − ${fmtNum(RATE_NOW, 2)}): wychodzi ${pkt(SE_NOW_FPC)} punktu procentowego. [[dokładność oszacowania|Dokładność oszacowania]] (margin of error) to ${Z} takie błędy w jedną stronę: ${Z} × ${pkt(SE_NOW_FPC)} = ${pkt(M_NOW)}, czyli ${pm(M_NOW)}. To połowa szerokości pasa „odsetek ± ${Z} błędy standardowe”: raport z tego losowania brzmiałby „${fmtPct(s.crashes / N_NOW, 2)} ± ${pkt(M_NOW)} punktu procentowego”. To ten sam zasięg błędu (19 z 20) co w lekcjach 5.2 i 5.5: ±${Z} błędy standardowe. Pomarańczowy znacznik pokazuje obecną próbę.`,
    why: `Dokładność mówi, o ile odsetek z próby może się pomylić w jedną stronę w 19 próbach z 20 (dwa błędy standardowe; typowa pomyłka to jeden błąd standardowy, o połowę mniej). Obecne ${pm(M_NOW)} to więcej niż wymagane ${pm(TARGET)}, więc ${fmtNum(RATE_NOW * 100)}% nie wystarcza. Krzywa pokazuje dokładność przy każdej liczbie sesji; kolejne kroki szukają miejsca, w którym przecina kreskę celu.`,
    formulas: (): LiveFormula[] => [
      { result: ptT('błąd standardowy', SE_NOW), expr: ['√(', pT(), '×', '(', qT(), ')', '/', nT(N_NOW), ')'] },
      { result: ptT('z poprawką', SE_NOW_FPC), expr: [ptT('błąd standardowy', SE_NOW), '× √(1 −', T('frakcja próbkowania', RATE_NOW, fmtNum(RATE_NOW, 2)), ')'] },
      { result: ptT('dokładność', M_NOW, 'obecnie'), expr: [T('błędy standardowe', Z, fmtInt(Z)), '×', ptT('z poprawką', SE_NOW_FPC)] },
    ],
    apply: (s, env) => ({ ...s, phase: 1, crashes: drawCrashes(env) }),
    animate: {
      duration: 1.6, lead: 'Rysujemy dokładność dla każdej liczby sesji, od najmniejszej do całego tygodnia.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : chartScene({ curves: ease(t), target: TARGET, marks: t > 0.85 ? [nowMark()] : [], caption: CAP_CURVES })),
    },
  },
  {
    id: 'pierwiastek', title: 'Prawo pierwiastka', predict: predictLaw,
    what: `Zaznaczamy na krzywej bez poprawki trzy próby, każda 4 razy większa od poprzedniej: ${fmtList(LAW_NS.map((n) => `${fmtInt(n)} → ${pm(marginProp(CRASH, n))}`))}. Tak samo ${fmtInt(N_NOW)} → ${fmtInt(N4)} sesji: z ${pm(marginProp(CRASH, N_NOW))} do ${pm(marginProp(CRASH, N4))}. To prawo pierwiastka (square-root law): błąd standardowy maleje jak 1 / pierwiastek z liczebności, więc 4 razy więcej danych daje tylko 2 razy lepszą dokładność.`,
    why: `Dokładność jest droga: każde jej podwojenie kosztuje czterokrotność danych. Z ${pm(M_NOW)} do ${pm(TARGET)} to poprawa ponad dwukrotna, więc sesji trzeba ponad 4 razy więcej. Ile dokładnie — krok ${stepNo('odwracamy')}.`,
    formulas: (): LiveFormula[] => LAW_NS.map((n) => ({ result: ptT(`dokładność przy ${fmtInt(n)}`, marginProp(CRASH, n)), expr: [`${Z} × √(`, pT(), '×', '(', qT(), ')', '/', nT(n), ')'] })),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'odwracamy', title: 'Odwracamy wzór',
    what: `Żądamy, żeby ${Z} błędy standardowe były równe celowi ${pm(TARGET)}, czyli ${fmtNum(TARGET, 3)}. Rozwiązujemy to względem liczebności: potrzebna liczebność = ${Z * Z} × odsetek × (1 − odsetek) / dokładność² = ${Z * Z} × ${P(CRASH)} × ${P(1 - CRASH)} / ${fmtNum(TARGET, 3)}² = ${fmtInt(PLAN.n0)}. Czwórka to ${Z}² — bo dokładność to ${Z} błędy standardowe. Znacznik stoi tam, gdzie krzywa przerywana przecina kreskę celu.`,
    why: 'Liczba sesji wynika z wymagania, a nie ze zgadywania. Ten wzór nie zna jednak wielkości tygodnia: liczy tak, jakby sesji było nieskończenie wiele.',
    formulas: (): LiveFormula[] => [
      { result: T('potrzebna liczebność', PLAN.n0, fmtInt(PLAN.n0), 'bez'), expr: [`${Z * Z} ×`, pT(), '×', '(', qT(), ')', '/ (', T('dokładność', TARGET, fmtNum(TARGET, 3), 'cel'), ')²'] },
    ],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'poprawka', title: 'Poprawka na skończony tydzień', controls: ['E'],
    what: (s) => {
      const p = plan(s.E);
      return `Przy dokładności ${pm(s.E)} wzór bez poprawki daje ${sessions(p.n0)}, czyli ${fmtInt(p.n0)} / ${fmtInt(WEEK_N)} = ${pct1(p.n0 / WEEK_N)} tygodnia. Przy takiej części tygodnia poprawka z lekcji 5.3 ma znaczenie, więc odwracamy wzór razem z nią: [[frakcja próbkowania]] = 1 / (1 + liczba sesji tygodnia / potrzebna liczebność) = 1 / (1 + ${fmtInt(WEEK_N)} / ${fmtInt(p.n0)}) = ${pct1(p.rate)}, czyli ${fmtInt(p.n0)} / (1 + ${fmtInt(p.n0)} / ${fmtInt(WEEK_N)}) = ${sessions(p.n)}. Suwak „Dokładność odsetka” przesuwa kreskę celu.`;
    },
    why: (s) => {
      const p = plan(s.E);
      return `Poprawka oszczędza ${fmtInt(p.n0)} − ${fmtInt(p.n)} = ${fmtInt(p.n0 - p.n)} sesji tygodniowo przy tej samej dokładności: losowana część tygodnia „wyczerpuje” go, więc błąd maleje szybciej. Przy frakcji rzędu 1% poprawka prawie nic nie zmienia.`;
    },
    formulas: (s): LiveFormula[] => {
      const p = plan(s.E), check = marginProp(CRASH, p.n, WEEK_N);
      return [
        { result: T('frakcja próbkowania', p.rate, pct1(p.rate), 'z'), expr: ['1 / (1 +', nT(WEEK_N, 'sesji w tygodniu'), '/', T('bez poprawki', p.n0, fmtInt(p.n0), 'bez'), ')'] },
        { result: T('sesji z poprawką', p.n, fmtInt(p.n), 'z'), expr: [T('bez poprawki', p.n0, fmtInt(p.n0), 'bez'), '/ (1 +', T('bez poprawki', p.n0, fmtInt(p.n0), 'bez'), '/', nT(WEEK_N, 'sesji w tygodniu'), ')'] },
        { result: ptT('sprawdzenie: dokładność', check, 'cel'), expr: [`${Z} × √(`, pT(), '×', '(', qT(), ')', '/', nT(p.n), ') × √(1 −', T('frakcja', p.n / WEEK_N, fmtNum(p.n / WEEK_N, 4)), ')'] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'percentyle', title: 'Kalkulator: średnia a percentyle', predict: predictP99, controls: ['Es'],
    what: (s) => {
      const nm = roundN(n0Mean(LOAD_SD, s.Es)), np99 = roundN(n0Quantile(QS[2], s.Es));
      const qText = (q: number, name: string): string => `${name} (udział poniżej ${fmtNum(q, 2)}, gęstość ${fmtFixed(densityAt(q), sigDigits(densityAt(q)))}): ${sessions(roundN(n0Quantile(q, s.Es)))}`;
      return `Przełączamy scenę na kalkulator: słupki pokazują potrzebną liczebność (skala logarytmiczna), tabela pod sceną — liczby. Czas ładowania strefy ma odchylenie ${fmtFixed(LOAD_SD, 3)} s. Średnia z dokładnością ±${sec(s.Es)} s: ${Z * Z} × odchylenie² / dokładność² = ${Z * Z} × ${fmtFixed(LOAD_SD, 3)}² / ${sec(s.Es)}² = ${sessions(nm)}. Dla [[percentyl|percentyla]] (percentile) we wzorze stoi gęstość rozkładu w punkcie percentyla, czyli jaka część ładowań przypada na jedną sekundę wokół niego: potrzebna liczebność = ${Z * Z} × udział poniżej × (1 − udział poniżej) / (gęstość² × dokładność²). ${qText(QS[0], 'Mediana')}; ${qText(QS[1], 'p95')}; ${qText(QS[2], 'p99')}. p99 potrzebuje ${fmtInt(np99)} / ${fmtInt(nm)} = ${fmtNum(np99 / nm, 1)} raza więcej sesji niż średnia.`;
    },
    why: 'O p99 decyduje 1% najdłuższych ładowań. W ogonie wartości są rzadkie i rozstrzelone (mała gęstość), więc kilka przypadkowych ładowań przesuwa p99 o dużo. Z lekcji 1.2: p99 z 50 pomiarów nie ma sensu; przedziały dla percentyli to temat lekcji 6.7.',
    formulas: (s): LiveFormula[] => [
      { result: T('sesji dla średniej', roundN(n0Mean(LOAD_SD, s.Es)), fmtInt(roundN(n0Mean(LOAD_SD, s.Es))), 'srednia'), expr: [`${Z * Z} ×`, T('odchylenie [s]', LOAD_SD, fmtFixed(LOAD_SD, 3)), '² / (', T('dokładność [s]', s.Es, sec(s.Es)), ')²'] },
      ...QS.map((q, i): LiveFormula => ({
        result: T(`sesji dla ${['mediany', 'p95', 'p99'][i]}`, roundN(n0Quantile(q, s.Es)), fmtInt(roundN(n0Quantile(q, s.Es))), ['mediana', 'p95', 'p99'][i]),
        expr: [`${Z * Z} ×`, T('udział poniżej', q, fmtNum(q, 2)), '× (1 −', T('udział poniżej', q, fmtNum(q, 2)), ') / (', T('gęstość', densityAt(q), fmtFixed(densityAt(q), sigDigits(densityAt(q)))), '² ×', T('dokładność [s]', s.Es, sec(s.Es)), '²)'],
      })),
    ],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'rzadkie', title: 'Kalkulator: rzadkie zdarzenia i różnice',
    what: `Dokładamy dwa wiersze. Rzadkie zdarzenie: żeby z szansą 95% zobaczyć choć jedno zawieszenie (szansa ${fmtNum(HANG * 100, 1)}% na sesję), [[reguła trzech]] z lekcji 5.10 daje liczebność ≈ ${RULE} / szansa = ${RULE} / ${fmtNum(HANG, 3)} = ${fmtInt(RULE / HANG)}. Wykrycie zmiany czasu klatki w Arenie o ${fmtNum(DIFF_SHARE * 100)}% (${fmtNum(DIFF, 1)} ms przy odchyleniu ${fmtFixed(ARENA_SD, 2)} ms): w każdej grupie ≈ ${DIFF_FACTOR} × odchylenie² / różnica² = ${DIFF_FACTOR} × ${fmtFixed(ARENA_SD, 2)}² / ${fmtNum(DIFF, 1)}² = ${sessions(roundN(DIFF_FACTOR * ARENA_SD ** 2 / DIFF ** 2))}, osobno przed zmianą i po niej. Skąd ${DIFF_FACTOR} — lekcja 7.7.`,
    why: (s) => `Plan próby wyznacza najbardziej wymagająca metryka raportu. W tej tabeli jest to ${rowsWithMax(calcRows(s.E, s.Es, CALC_ROWS[1]))}: ${sessions(Math.max(...calcRows(s.E, s.Es, CALC_ROWS[1]).map((r) => r.n)))}.`,
    formulas: (): LiveFormula[] => [
      { result: T('sesji dla rzadkiego', RULE / HANG, fmtInt(RULE / HANG), 'rzadkie'), expr: [T('reguła trzech', RULE, fmtInt(RULE)), '/', T('szansa zawieszenia', HANG, fmtNum(HANG, 3))] },
      { result: T('sesji w każdej grupie', roundN(DIFF_FACTOR * ARENA_SD ** 2 / DIFF ** 2), fmtInt(roundN(DIFF_FACTOR * ARENA_SD ** 2 / DIFF ** 2)), 'roznica'), expr: [`${DIFF_FACTOR} ×`, T('odchylenie [ms]', ARENA_SD, fmtFixed(ARENA_SD, 2)), '² /', T('różnica [ms]', DIFF, fmtNum(DIFF, 1)), '²'] },
    ],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'jednostki', title: 'Liczymy w jednostkach losowania',
    what: (s) => {
      const n0 = plan(s.E).n0;
      return `Wzory liczą niezależne jednostki. Jeśli sampler losuje użytkowników (skrót identyfikatora użytkownika, z lekcji 5.5), a metryka jest „na sesję”, to [[jednostka losowania|jednostką losowania]] jest użytkownik, a jego sesje są do siebie podobne. Dzień ma ${fmtInt(DAY_SESSIONS)} sesji ${fmtInt(DAY_USERS)} użytkowników; średnia wielkość grupy „widziana z sesji” = suma kwadratów sesji na użytkownika / liczba sesji = ${fmtInt(SUM_SQ)} / ${fmtInt(DAY_SESSIONS)} = ${fmtNum(CLUSTER, 2)}. Zakładamy, że każdy dzień tygodnia to inni gracze (${fmtInt(7 * DAY_USERS)} użytkowników na ${fmtInt(WEEK_N)} sesji), więc grupy w tygodniu są takie jak w dniu. Jeśli ci sami gracze wracają przez tydzień, ich grupy rosną, a z nimi efekt schematu: wtedy policz go z danych tygodnia. Przy [[korelacja wewnątrzgrupowa|korelacji]] awarii w sesjach jednego użytkownika ${fmtNum(ICC, 1)} [[efekt schematu]] z lekcji 5.8 ≈ 1 + (${fmtNum(CLUSTER, 2)} − 1) × ${fmtNum(ICC, 1)} = ${fmtFixed(DEFF, 2)}. Potrzeba rośnie tyle razy: ${fmtInt(n0)} × ${fmtFixed(DEFF, 2)} = ${fmtInt(roundN(n0 * DEFF))} sesji (bez poprawki). A gdy p99 czasu klatki liczymy z pojedynczych klatek, jednostką i tak jest sesja: tysiące klatek jednej sesji to nie tysiące niezależnych pomiarów.`;
    },
    why: `Wiersz w tabeli to nie niezależna obserwacja: liczy się to, co losujemy. Przy losowaniu użytkowników trzeba ${krotnie(DEFF, 2)} więcej sesji, żeby mieć tyle informacji, co przy losowaniu pojedynczych sesji.`,
    formulas: (s): LiveFormula[] => [
      { result: T('średnia wielkość grupy', CLUSTER, fmtNum(CLUSTER, 2)), expr: [T('suma kwadratów', SUM_SQ, fmtInt(SUM_SQ)), '/', T('sesji dnia', DAY_SESSIONS, fmtInt(DAY_SESSIONS))] },
      { result: T('sesji przy losowaniu użytkowników', roundN(plan(s.E).n0 * DEFF), fmtInt(roundN(plan(s.E).n0 * DEFF)), 'uzytkownicy'), expr: [T('bez poprawki', plan(s.E).n0, fmtInt(plan(s.E).n0), 'bez'), '×', T('efekt schematu', DEFF, fmtFixed(DEFF, 2))] },
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const mMonth = marginProp(CRASH, N_MONTH, MONTH_N), np99 = roundN(n0Quantile(QS[2], LOAD_E)), np99F = roundN(fpcN(np99, WEEK_N));   // ta sama poprawka co dla odsetka
      return `Obecne ${fmtNum(RATE_NOW * 100)}% daje ${pm(M_NOW)} — za mało. Do ${pm(TARGET)} co tydzień: frakcja próbkowania ${pct1(PLAN.rate)} (ok. ${fmtInt(Math.round(PLAN.n / 100) * 100)} sesji) przy losowaniu sesji. Albo zostać przy ${fmtNum(RATE_NOW * 100)}% i raportować miesięcznie: ${fmtNum(RATE_NOW * 100)}% z ${fmtInt(MONTH_N)} sesji miesiąca to ${fmtInt(N_MONTH)}, a dokładność ${Z} × √(${P(CRASH)} × ${P(1 - CRASH)} / ${fmtInt(N_MONTH)}) × √(1 − ${fmtNum(RATE_NOW, 2)}) = ${pkt(mMonth)} punktu procentowego — prawie cel. Jeśli raport ma podawać p99 czasu ładowania z dokładnością ±${sec(LOAD_E)} s, trzeba ${fmtInt(np99)} sesji bez poprawki, a z poprawką na tydzień ${fmtInt(np99F)}, czyli ${fmtInt(np99F)} / ${fmtInt(WEEK_N)} = ${pct1(np99F / WEEK_N)} tygodnia, ${krotnie(np99F / PLAN.n)} więcej niż na odsetek awarii. Rozsądniej zapisywać czas ładowania dla wszystkich sesji ([[spis pełny]]): to jedna liczba na sesję.`;
    },
    why: 'Dokładność ma cenę, którą da się policzyć przed zbieraniem danych. Decyzję podejmuje się z liczbami: ile sesji, jaka frakcja, którą metrykę liczyć z pełnych danych.',
    formulas: (): LiveFormula[] => [
      { result: T('frakcja próbkowania', PLAN.rate, pct1(PLAN.rate), 'z'), expr: ['1 / (1 +', nT(WEEK_N, 'sesji w tygodniu'), '/', T('bez poprawki', PLAN.n0, fmtInt(PLAN.n0), 'bez'), ')'] },
      { result: ptT('dokładność miesięczna', marginProp(CRASH, N_MONTH, MONTH_N)), expr: [`${Z} × √(`, pT(), '×', '(', qT(), ')', '/', nT(N_MONTH), ') × √(1 −', T('frakcja', RATE_NOW, fmtNum(RATE_NOW, 2)), ')'] },
    ],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.20',
  title: 'Ile sesji zapisywać, żeby odsetek awarii znać co do pół punktu?',
  part: 5, level: 'rdzeń', requires: ['5.3'],
  question: `Pełna telemetria jest zapisywana dla ${fmtNum(RATE_NOW * 100)}% sesji — tygodniowo ok. ${fmtInt(N_NOW)} z ${fmtInt(WEEK_N)}. Raport tygodniowy podaje odsetek awarii (ok. ${fmtNum(CRASH * 100, 0)}%), a szef chce, żeby „był pewny co do pół punktu procentowego”. Czy obecne ${fmtNum(RATE_NOW * 100)}% wystarczy? Jeśli nie, jaką część sesji zapisywać? I co, jeśli w tym samym raporcie mają być też średni czas ładowania i jego p99?`,
  params: [
    { id: 'E', label: 'Dokładność odsetka', help: 'cel w punktach procentowych (±2 błędy standardowe)', kind: 'slider', default: 0.5, min: 0.4, max: 2, step: 0.1, format: (v) => `±${fmtFixed(v, 2)} punktu procentowego` },
    { id: 'Es', label: 'Dokładność czasu ładowania', help: 'w sekundach (±2 błędy standardowe)', kind: 'slider', default: LOAD_E, min: 0.05, max: 0.5, step: 0.05, format: (v) => `±${fmtFixed(v, 2)} s` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
