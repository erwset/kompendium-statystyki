/**
 * Lekcja 8.B11 — pułapki: (1) tabela w procentach, (2) „scipy i mój rachunek dają inne p” (poprawka Yatesa),
 * (3) „chi-kwadrat działa dla każdej tabeli” (małe liczebności oczekiwane, tabela 10 + 10).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { ALPHA, DEMO_K, MIN_EXPECTED, PER_ROW, SMALL_K, SMALL_N, TIMES, chi, fisherP, lessonData, minExpected, percentTable, scaleTable, smallTable, tableOf, type Table } from './model';
import { flatScene, pIs, pText } from './scene';

const LESSON_T = tableOf(lessonData());
const fx = (x: number): string => fmtFixed(x, 3);

// ───────────────────────────── pułapka 1: procenty zamiast liczb ─────────────────────────────

const VIEWS = { liczby: 'liczby sesji', procenty: 'procenty wiersza', razy: `liczby × ${fmtInt(TIMES)}` } as const;
type ViewId = keyof typeof VIEWS;
const viewTable = (v: ViewId): Table => (v === 'procenty' ? percentTable(LESSON_T) : v === 'razy' ? scaleTable(LESSON_T, TIMES) : LESSON_T);

const percentDemo: Demo<{ v: ViewId }> = {
  intro: 'Te same odsetki awarii, trzy zapisy tabeli. Przełączaj zapis i patrz na χ² i wartość p.',
  params: [{ id: 'zapis', label: 'co wpisujemy do tabeli', kind: 'choice', default: 'liczby', options: (Object.keys(VIEWS) as ViewId[]).map((value) => ({ value, label: VIEWS[value] })) }],
  init: (env: Env) => ({ v: (String(env.params.zapis) in VIEWS ? String(env.params.zapis) : 'liczby') as ViewId }),
  view: (s) => flatScene(viewTable(s.v), chi(viewTable(s.v)), `Zapis: ${VIEWS[s.v]}. Paski odsetków się nie zmieniają.`),
  readouts: (s) => {
    const r = chi(viewTable(s.v));
    return [
      { label: 'χ² (bez poprawki)', text: fx(r.statistic), value: r.statistic, strong: true },
      { label: 'wartość p', text: pText(r.pValue), strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: poprawka Yatesa ─────────────────────────────

const SMALL_T = smallTable(SMALL_K[0], SMALL_K[1]);
const yatesTable = (small: boolean): Table => (small ? SMALL_T : LESSON_T);

const yatesDemo: Demo<{ small: boolean; yates: boolean }> = {
  intro: `Włączaj i wyłączaj poprawkę Yatesa. Potem przełącz na małą tabelę (${fmtInt(SMALL_N)} + ${fmtInt(SMALL_N)} sesji).`,
  params: [
    { id: 'yates', label: 'poprawka Yatesa', kind: 'toggle', default: false },
    { id: 'mala', label: `tabela ${fmtInt(SMALL_N)} + ${fmtInt(SMALL_N)} sesji`, kind: 'toggle', default: false },
  ],
  init: (env: Env) => ({ small: env.params.mala === true, yates: env.params.yates === true }),
  view: (s) => flatScene(yatesTable(s.small), chi(yatesTable(s.small), s.yates), s.yates ? 'Z poprawką Yatesa (domyślnie w scipy).' : 'Bez poprawki (rachunek ręczny, test dwóch odsetków).'),
  readouts: (s) => {
    const t = yatesTable(s.small);
    const plain = chi(t);
    const yates = chi(t, true);
    return [
      { label: 'χ² bez poprawki', text: fx(plain.statistic), value: plain.statistic, strong: !s.yates },
      { label: 'p bez poprawki', text: pText(plain.pValue), strong: !s.yates },
      { label: 'χ² z poprawką', text: fx(yates.statistic), value: yates.statistic, strong: s.yates },
      { label: 'p z poprawką', text: pText(yates.pValue), strong: s.yates },
    ];
  },
};

// ───────────────────────────── pułapka 3: małe liczebności oczekiwane ─────────────────────────────

export interface SmallState {
  kB: number;
  kA: number;
}

const kParam = (id: string, label: string, def: number) => ({ id, label, kind: 'slider' as const, default: def, min: 0, max: SMALL_N, step: 1, format: (v: number) => fmtInt(v) });

/** Odczyty małej tabeli: χ² bez poprawki z p, p Fishera, najmniejsza oczekiwana (pułapka 3 i zadanie 3). */
export function smallReadouts(s: SmallState): Readout[] {
  const t = smallTable(s.kB, s.kA);
  const r = chi(t);
  const e = minExpected(t);
  return [
    { label: 'p z krzywej chi-kwadrat (bez poprawki)', text: pText(r.pValue), strong: true },
    { label: 'p dokładnie (Fisher)', text: pText(fisherP(t)), strong: true },
    { label: 'χ²', text: fx(r.statistic) },
    { label: e < MIN_EXPECTED ? `najmniejsza oczekiwana: poniżej ${fmtInt(MIN_EXPECTED)}` : 'najmniejsza oczekiwana', text: fmtFixed(e, 1), value: e },
  ];
}

/** Demo małej tabeli (domyślne liczby awarii podaje wołający). */
export function smallDemo(defB: number, defA: number, intro: string): Demo<SmallState> {
  return {
    intro,
    params: [kParam('kB', `awarie przed (na ${fmtInt(SMALL_N)} sesji)`, defB), kParam('kA', `awarie po (na ${fmtInt(SMALL_N)} sesji)`, defA)],
    init: (env: Env) => ({ kB: Number(env.params.kB), kA: Number(env.params.kA) }),
    view: (s) => {
      const t = smallTable(s.kB, s.kA);
      return flatScene(t, chi(t), `Tabela ${fmtInt(SMALL_N)} + ${fmtInt(SMALL_N)} sesji; dół: krzywa chi-kwadrat, której tu zaufać nie można.`);
    },
    readouts: smallReadouts,
  };
}

// ───────────────────────────── liczby do tekstów ─────────────────────────────

const rL = chi(LESSON_T);
const rP = chi(percentTable(LESSON_T));
const r10 = chi(scaleTable(LESSON_T, TIMES));
const rLY = chi(LESSON_T, true);
const rS = chi(SMALL_T);
const rSY = chi(SMALL_T, true);
const fS = fisherP(SMALL_T);

export const traps: Trap[] = [
  {
    id: 'procenty',
    title: 'Tabela w procentach',
    claim: '„Wpiszę tabelę w procentach — tak jest czytelniej.”',
    body: `Kusi, bo raport i tak pokazuje odsetki, a [[odsetek z wiersza]] mówi to samo co liczby. Ale χ² liczy odległości w sesjach: kwadrat odległości rośnie szybciej niż liczebność oczekiwana, więc miara rośnie razem z liczbą sesji. Tabela w procentach udaje, że w każdym wierszu było tylko ${fmtInt(PER_ROW)} sesji. Liczby sesji: χ² = ${fx(rL.statistic)}, ${pIs(rL.pValue)}. Procenty: χ² = ${fx(rP.statistic)}, ${pIs(rP.pValue)}. Liczby razy ${fmtInt(TIMES)}: χ² = ${fx(r10.statistic)}.`,
    watch: 'Przełączaj zapis tabeli. Paski odsetków stoją w miejscu, a χ² skacze.',
    demo: percentDemo,
    fix: { lessonId: '7.5', text: 'Istotność a wielkość efektu' },
  },
  {
    id: 'yates',
    title: 'Dwa różne p z tych samych danych',
    claim: '„Scipy i mój rachunek dają inne p — ktoś się pomylił.”',
    body: `Kusi, bo dane są te same. Ale scipy.stats.chi2_contingency dla tabeli 2 × 2 domyślnie stosuje [[poprawka Yatesa|poprawkę Yatesa]], a rachunek ręczny i test dwóch odsetków (proportions_ztest) — nie. Tabela lekcji: ${pIs(rL.pValue)} bez poprawki i ${pText(rLY.pValue)} z poprawką. Tabela ${fmtInt(SMALL_N)} + ${fmtInt(SMALL_N)} sesji (${fmtInt(SMALL_K[0])} i ${fmtInt(SMALL_K[1])} awarii): ${pText(rS.pValue)} bez poprawki i ${pText(rSY.pValue)} z poprawką — przy małych liczbach różnica zmienia wniosek.`,
    watch: 'Włącz poprawkę przy obu tabelach i porównaj, o ile zmienia się p.',
    demo: yatesDemo,
    fix: { lessonId: '3.19', text: 'Poprawka na ciągłość' },
  },
  {
    id: 'kazda-tabela',
    title: 'Chi-kwadrat dla każdej tabeli',
    claim: '„Chi-kwadrat działa dla każdej tabeli.”',
    body: `Kusi, bo wzór da się policzyć zawsze. Ale krzywa chi-kwadrat tylko przybliża rozkład miary, a przybliżenie jest dobre, gdy wszystkie liczebności oczekiwane wynoszą co najmniej ok. ${fmtInt(MIN_EXPECTED)}. Przy mniejszych p dla konkretnej tabeli bywa kilka razy za małe. Tabela ${fmtInt(SMALL_N)} + ${fmtInt(SMALL_N)} sesji z ${fmtInt(SMALL_K[0])} i ${fmtInt(SMALL_K[1])} awariami: krzywa daje ${pIs(rS.pValue)}, rachunek dokładny (test Fishera) ${pIs(fS)}; najmniejsza oczekiwana wynosi ${fmtFixed(minExpected(SMALL_T), 1)}.`,
    watch: `Przesuwaj liczby awarii. Szukaj tabel, w których p z krzywej jest pod ${fmtNum(ALPHA)}, a p Fishera nad.`,
    demo: smallDemo(DEMO_K[0], DEMO_K[1], `Tabela ${fmtInt(SMALL_N)} sesji przed i ${fmtInt(SMALL_N)} po. Porównuj p z krzywej z p dokładnym.`),
    fix: { lessonId: '8.B12', text: 'Test dokładny Fishera' },
  },
];
