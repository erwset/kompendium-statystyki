/**
 * LEKCJA 8.C5 „Test McNemara” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.C5.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, krotnie, verbFor } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { sampleBinomial } from '../../stats/dist';
import {
  BUILD, HALF, LESSON_CELLS, LEVEL, N_CHANGES, RESAMPLES, STREAM_DATA, Z_TEXT,
  cellsOf, changeOf, changes, chiStat, groupsNumbers, lessonData, lowerTail, mcnemar, mcnemarChi, total, yesAfter, yesBefore, type Data,
} from './model';
import { keyImage, lookOf, nullDistFor } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, extraTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const PREDICT_WHO = '8.C5-p-kto';

/** Liczby kroków tak, jak je pokazujemy (z danych i z wyniku testu). */
export function nums(c: C) {
  const t = cellsOf(c.data.players);
  const n = total(t);
  const m = changes(t);
  const small = Math.min(t.gone, t.fresh);
  const ch = changeOf(t);
  const g = groupsNumbers(t);
  const chiC = mcnemarChi(t, true);
  const chiR = mcnemarChi(t, false);
  return {
    t, n, m, a: t.both, b: t.gone, f: t.fresh, d: t.neither, small,
    before: yesBefore(t), after: yesAfter(t),
    tail: lowerTail(small, m), p: c.result.pValue,
    chi: chiStat(t.gone, t.fresh, true), pChi: chiC.pValue, chiRaw: chiStat(t.gone, t.fresh, false), pChiRaw: chiR.pValue,
    ch, pts: 100 * ch.delta, sePts: 100 * ch.se, loPts: 100 * ch.lower, hiPts: 100 * ch.upper, ratio: t.fresh / t.gone,
    ratioLo: c.result.effects.find((e) => e.key === 'changeRatio')!.lower ?? NaN, ratioHi: c.result.effects.find((e) => e.key === 'changeRatio')!.upper ?? NaN,
    g,
  };
}

const pct = (x: number): string => fmtPct(x);

// ───────────────────────────── wzory ─────────────────────────────

const cellTerm = (k: number, count: number, tag: string): ReturnType<typeof term> => term(['tak → tak', 'tak → nie', 'nie → tak', 'nie → nie'][k], count, 0, tag);

function dataFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('wszyscy gracze', k.n, 0), [cellTerm(0, k.a, 'zgodne'), '+', cellTerm(1, k.b, 'zmiana'), '+', cellTerm(2, k.f, 'zmiana'), '+', cellTerm(3, k.d, 'zgodne')]),
    formula(term('awaria przed', k.before, 0, 'przed'), [cellTerm(0, k.a, 'zgodne'), '+', cellTerm(1, k.b, 'zmiana')], 'Odsetek „przed” to suma pierwszego wiersza tabeli.'),
    formula(term('awaria po', k.after, 0, 'po'), [cellTerm(0, k.a, 'zgodne'), '+', cellTerm(2, k.f, 'zmiana')], 'Odsetek „po” to suma pierwszej kolumny tabeli.'),
  ];
}

function discordantFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('pary niezgodne', k.m, 0, 'zmiana'), [cellTerm(1, k.b, 'zmiana'), '+', cellTerm(2, k.f, 'zmiana')], 'Tylko te pary mówią o kierunku zmiany.'),
    formula(term('pary zgodne', k.a + k.d, 0, 'zgodne'), [cellTerm(0, k.a, 'zgodne'), '+', cellTerm(3, k.d, 'zgodne')], 'Te pary wyglądają tak samo przy każdym buildzie.'),
  ];
}

function worldFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const sd = Math.sqrt(k.m * HALF * (1 - HALF));
  const dist = Math.abs(k.m * HALF - k.f);
  return [
    formula(term('oczekiwane „nie → tak”', k.m * HALF, 0), [term('pary niezgodne', k.m, 0, 'zmiana'), '×', term('szansa „nie → tak” bez efektu', HALF, 1)]),
    formula(term('odchylenie', sd, 2), ['pierwiastek z (', term('pary niezgodne', k.m, 0, 'zmiana'), '×', term('szansa „nie → tak”', HALF, 1), '×', term('szansa „tak → nie”', 1 - HALF, 1), ')'], 'To typowy rozrzut liczby „nie → tak” wokół środka, gdy build nic nie zmienia.'),
    formula(term('odległość wyniku od środka', dist, 0), [term('oczekiwane', k.m * HALF, 0), '−', term('wynik „nie → tak”', k.f, 0, 'wynik')]),
    formula(term('odległość w odchyleniach', dist / sd, 2), [term('odległość', dist, 0), '/', term('odchylenie', sd, 2)]),
  ];
}

function pFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const diff = Math.abs(k.b - k.f);
  const corrected = Math.max(0, diff - 1);
  return [
    formula(term('szansa jednego ogona', k.tail, 5, 'ogon'), [term('suma słupków od 0 do wyniku', k.tail, 5, 'ogon')], 'Każdy słupek to szansa dokładnie tylu „nie → tak” w świecie bez efektu (zob. 3.2).'),
    formula(term('wartość p', k.p, 4, 'p'), [term('liczba ogonów', 2, 0), '×', term('szansa jednego ogona', k.tail, 5, 'ogon')], 'Rozkład jest symetryczny, więc lustrzany ogon ma tę samą szansę.'),
    formula(term('różnica zmian bez znaku po poprawce', corrected, 0), [term('różnica zmian bez znaku', diff, 0), '−', term('poprawka na ciągłość', 1, 0)]),
    formula(term('chi-kwadrat', k.chi, 2, 'chi'), [term('różnica po poprawce', corrected, 0), '×', term('różnica po poprawce', corrected, 0), '/', term('pary niezgodne', k.m, 0, 'zmiana')]),
    formula(term('chi-kwadrat bez poprawki', k.chiRaw, 2), [term('różnica zmian bez znaku', diff, 0), '×', term('różnica zmian bez znaku', diff, 0), '/', term('pary niezgodne', k.m, 0, 'zmiana')]),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  const diff = k.f - k.b;
  const under = k.m - (diff * diff) / k.n;
  const marginText = (Math.round(Z_TEXT * 100) / 100) * (Math.round(k.sePts * 100) / 100);
  return [
    formula(term('różnica zmian', diff, 0), [term('nie → tak', k.f, 0, 'zmiana'), '−', term('tak → nie', k.b, 0, 'zmiana')]),
    formula(term('zmiana odsetka', k.ch.delta, 2, 'przedzial'), [term('różnica zmian', diff, 0), '/', term('wszyscy gracze', k.n, 0)]),
    formula(term('zmiana w punktach procentowych', k.pts, 1, 'przedzial'), [term('zmiana odsetka', k.ch.delta, 2), '×', term('sto', 100, 0)]),
    formula(
      term('pod pierwiastkiem', under, 0),
      [term('pary niezgodne', k.m, 0, 'zmiana'), '−', { label: '(różnica zmian)²', value: diff * diff, text: `(${diff < 0 ? fmtSigned(diff, 0) : fmtInt(diff)})²` }, '/', term('wszyscy gracze', k.n, 0)],
      `${fmtInt(k.m)} − ${fmtInt(diff * diff)} / ${fmtInt(k.n)} = ${fmtNum(under, 2)}. Każdy gracz ma zmianę ${fmtSigned(-1, 0)} (awaria zniknęła), ${fmtInt(0)} albo ${fmtSigned(1, 0)} (pojawiła się). To zwykły rachunek rozrzutu tych zmian: średnia kwadratów minus kwadrat średniej. Przy małej różnicy zmian poprawka jest drobna (${fmtInt(k.m)} → ${fmtNum(under, 2)}).`,
    ),
    formula(term('pierwiastek z liczby pod pierwiastkiem', Math.sqrt(under), 3), ['pierwiastek z (', term('pod pierwiastkiem', under, 0), ')']),
    formula(term('błąd standardowy zmiany', k.ch.se, 4, 'przedzial'), [term('pierwiastek z liczby pod pierwiastkiem', Math.sqrt(under), 3), '/', term('wszyscy gracze', k.n, 0)]),
    formula(term('margines (w punktach procentowych)', marginText, 2, 'przedzial'), [term('mnożnik zasięgu błędu (19 z 20)', Z_TEXT, 2), '×', term('błąd standardowy zmiany', k.sePts, 2)], `Zasięg błędu (19 z 20) sięga ${fmtFixed(Z_TEXT, 2)} błędu standardowego od zmiany (zob. 6.6).`),
    formula(term('dolny koniec przedziału', k.loPts, 1, 'przedzial'), [term('zmiana', k.pts, 1), '−', term('margines', marginText, 2)]),
    formula(term('górny koniec przedziału', k.hiPts, 1, 'przedzial'), [term('zmiana', k.pts, 1), '+', term('margines', marginText, 2)]),
    formula(term('iloraz zmian', k.ratio, 2), [term('nie → tak', k.f, 0, 'zmiana'), '/', term('tak → nie', k.b, 0, 'zmiana')]),
  ];
}

function groupFormulas(c: C): LiveFormula[] {
  const k = nums(c);
  return [
    formula(term('wspólny odsetek', k.g.pooled, 3), [term('awarie przed i po razem', k.before + k.after, 0), '/', term('gracze przed i po razem', 2 * k.n, 0)], 'Test dwóch odsetków traktuje tygodnie jak dwie osobne grupy po tylu samo graczy.'),
    formula(term('błąd standardowy dla grup', k.g.se, 4), ['pierwiastek z (', term('wspólny odsetek', k.g.pooled, 3), '×', term('(1 − wspólny odsetek)', 1 - k.g.pooled, 3), '×', term('dwie grupy', 2, 0), '/', term('gracze w grupie', k.n, 0), ')']),
    formula(term('z dla grup', k.g.z, 2), [term('zmiana odsetka', k.ch.delta, 2), '/', term('błąd standardowy dla grup', k.g.se, 4)]),
    formula(term('wartość p dla grup', k.g.p, 3), [term('pole obu ogonów dzwonu za tym z', k.g.p, 3)]),
  ];
}

// ───────────────────────────── predykcja przed krokiem „Kto niesie informację” ─────────────────────────────

const T = LESSON_CELLS;
const WHO_OPTIONS = [
  { id: 'wszyscy', text: `wszyscy ${fmtInt(total(T))}` },
  { id: 'przed', text: `${fmtInt(yesBefore(T))} z awarią w tygodniu przed` },
  { id: 'zmiana', text: `${fmtInt(changes(T))}, którzy zmienili stan między tygodniami` },
  { id: 'ktorykolwiek', text: `${fmtInt(T.both + T.gone + T.fresh)} z awarią w którymkolwiek tygodniu` },
];

const predictWho: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_WHO,
  title: 'którzy gracze mówią o zmianie',
  prompt: 'Build ma zmniejszyć ryzyko awarii. **Którzy gracze mówią coś o tym, czy build zmienił ryzyko awarii?** Spójrz na tabelę zmian na scenie i wybierz jedną odpowiedź.',
  input: { type: 'choice', options: WHO_OPTIONS },
  hints: [
    'Pomyśl o graczu, który miał awarię w obu tygodniach. Czy jego wynik zmieniłby się, gdyby build był lepszy albo gorszy?',
    'Gracz, którego stan się nie zmienił, wygląda tak samo przy każdym buildzie. Szukasz tych, u których coś mogło się przez build zmienić.',
    `Gracze bez zmiany: ${fmtInt(T.both)} + ${fmtInt(T.neither)} = ${fmtInt(T.both + T.neither)}. Zostają ${fmtInt(T.gone)} + ${fmtInt(T.fresh)} = ${fmtInt(changes(T))}.`,
  ],
  explanation: `Gracz bez zmiany (awaria w obu tygodniach albo w żadnym) wygląda tak samo, czy build pomaga, czy szkodzi. Informację o kierunku niosą tylko ${fmtInt(changes(T))} graczy, którzy zmienili stan: ${fmtInt(T.gone)} + ${fmtInt(T.fresh)} = ${fmtInt(changes(T))}.`,
  reveal: (answer) => {
    const ok = answer === 'zmiana';
    const comments: Record<string, string> = {
      zmiana: `Dobrze: ${fmtInt(T.gone)} graczy straciło awarię, ${fmtInt(T.fresh)} ją zyskało. Reszta wygląda tak samo przed i po.`,
      wszyscy: `Wszyscy ${fmtInt(total(T))} to cała próba, stąd pokusa. Ale ${fmtInt(T.both + T.neither)} graczy ma ten sam stan w obu tygodniach i wygląda tak samo przy każdym buildzie, więc nie dokłada nic do pytania o kierunek.`,
      przed: `Awarię przed miało ${fmtInt(yesBefore(T))} graczy, ale ${fmtInt(T.both)} z nich miało ją także po. Ci ${fmtInt(T.both)} nie zmienili stanu. Z grupy „przed” liczą się tylko ci, którzy ją stracili, i do nich trzeba dodać tych, którzy ją zyskali.`,
      ktorykolwiek: `${fmtInt(T.both + T.gone + T.fresh)} graczy miało awarię w którymkolwiek tygodniu (${fmtInt(T.both)} + ${fmtInt(T.gone)} + ${fmtInt(T.fresh)}). Z nich ${fmtInt(T.both)} miało ją w obu tygodniach i nie zmieniło stanu. Liczą się tylko ${fmtInt(T.gone)} + ${fmtInt(T.fresh)}.`,
    };
    return { truthText: WHO_OPTIONS[2].text, verdict: ok ? 'trafione' : 'daleko', comment: comments[String(answer)] ?? comments.wszyscy };
  },
  samples: { correct: 'zmiana', wrong: 'wszyscy' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe: dwa odsetki, ci sami gracze',
    what: (c) => {
      const k = nums(c);
      return `${fmtInt(k.n)} stałych graczy ${verbFor(k.n, 'grał', 'grali', 'grało')} w tygodniu przed buildem ${BUILD} i w tygodniu po. Każdy klocek to jeden gracz: górna połowa jest niebieska, gdy miał awarię w tygodniu przed, dolna pomarańczowa, gdy miał ją w tygodniu po. Odsetki: przed ${fmtInt(k.before)} / ${fmtInt(k.n)} = ${pct(k.before / k.n)}, po ${fmtInt(k.after)} / ${fmtInt(k.n)} = ${pct(k.after / k.n)}. Klocki układają się w [[tabela zmian|tabelę zmian]] (paired 2 × 2 table): wiersz to stan gracza przed, kolumna to stan tego samego gracza po. Pola: tak → tak ${fmtInt(k.a)}, tak → nie ${fmtInt(k.b)}, nie → tak ${fmtInt(k.f)}, nie → nie ${fmtInt(k.d)}.`;
    },
    why: 'Odsetki „przed” i „po” to tylko brzegi tej tabeli: suma pierwszego wiersza i suma pierwszej kolumny. Same nie mówią, kto się zmienił, więc nie wiemy, czy awarie zniknęły u tych samych graczy, czy tylko przesunęły się na innych.',
    formulas: dataFormulas,
    animate: {
      duration: 3,
      lead: 'Klocki rozkładają się do czterech pól: wiersz to stan gracza przed, kolumna to jego stan po.',
      frame: (prev, next, t) => keyImage(prev, lookOf(next), 'grid', 'mosaic', t),
    },
  },
  {
    id: 'kto',
    stage: 'miara',
    title: 'Kto niesie informację',
    predict: predictWho,
    what: (c) => {
      const k = nums(c);
      return `Gracze z awarią w obu tygodniach (${fmtInt(k.a)}) i gracze bez awarii w żadnym (${fmtInt(k.d)}) zostają na swoich polach: ich stan się nie zmienił, więc nie wiemy, w którą stronę działa build. Zmienił stan ${fmtInt(k.b)} graczy (awaria zniknęła, tak → nie) i ${fmtInt(k.f)} graczy (awaria się pojawiła, nie → tak). To [[pary niezgodne]] (discordant pairs): para to dwa pomiary tego samego gracza, a niezgodna znaczy, że stan się zmienił. Razem ${fmtInt(k.b)} + ${fmtInt(k.f)} = ${fmtInt(k.m)}. Pozostałe ${fmtInt(k.a)} + ${fmtInt(k.d)} = ${fmtInt(k.a + k.d)} to pary zgodne (concordant pairs).`;
    },
    why: (c) => `Test ma porównać dwie liczby: ile awarii zniknęło i ile się pojawiło. Pary zgodne niczego do tego porównania nie wnoszą, więc od następnego kroku patrzymy tylko na ${fmtInt(nums(c).m)} par niezgodnych.`,
    formulas: discordantFormulas,
    emphasize: () => ['zmiana'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu: zmiany po pół na pół',
    what: (c) => {
      const k = nums(c);
      return `Pary zgodne przygasają, zostają ${fmtInt(k.b)} i ${fmtInt(k.f)}. Gdyby build nic nie zmieniał, każda z ${fmtInt(k.m)} zmian byłaby równie skłonna pójść w którąkolwiek stronę, niezależnie od pozostałych: ${fmtInt(k.m)} losowań z równą szansą na każdą stronę. Oczekiwane = ${fmtInt(k.m)} × ${fmtNum(HALF, 1)} = ${fmtInt(k.m * HALF)} zmian „nie → tak” i tyle samo „tak → nie”. Liczba zmian „nie → tak” ma wtedy [[rozkład dwumianowy]] (binomial distribution) z ${fmtInt(k.m)} próbami i szansą ${fmtNum(HALF, 1)} (zob. 3.2). U nas jest ${fmtInt(k.f)}. To jest [[test McNemara]] (McNemar's test): [[test znaków dla par]] z 8.C3 zastosowany do danych tak/nie, gdzie „poprawa” oznacza „awaria zniknęła”.`;
    },
    why: (c) => {
      const k = nums(c);
      return `To ten sam rachunek co w 8.C3: pytanie brzmi, czy zmiany w jedną stronę zdarzają się częściej niż w drugą. Zmieniły się tylko nazwy: tam „płynniej” i „gorzej”, tu „awaria zniknęła” i „awaria się pojawiła”. Zostaje policzyć, jaka część światów bez efektu odchyla się od ${fmtInt(k.m * HALF)} tak samo mocno jak nasze ${fmtInt(k.f)}.`;
    },
    formulas: worldFormulas,
    animate: {
      duration: 3,
      lead: 'Pary zgodne przygasają, a pary niezgodne ustawiają się w jednym rzędzie.',
      frame: (prev, next, t) => keyImage(prev, { ...lookOf(next), preview: t }, 'mosaic', 'split', t),
    },
    emphasize: () => ['zmiana', 'wynik', 'ogon'],
  },
  {
    id: 'p-wartosc',
    stage: 'swiat',
    title: 'Wartość p: dokładnie i przybliżeniem',
    what: (c) => {
      const k = nums(c);
      const diff = Math.abs(k.b - k.f);
      const corrected = Math.max(0, diff - 1);
      return `Szansa na co najwyżej ${fmtInt(k.small)} zmian „nie → tak” to suma słupków od 0 do ${fmtInt(k.small)}: ${fmtFixed(k.tail, 5)}. Lustrzany ogon (${fmtInt(k.m - k.small)} lub więcej) ma tę samą szansę, więc [[wartość p]] = ${fmtInt(2)} × ${fmtFixed(k.tail, 5)} = ${fmtFixed(k.p, 4)}. Test jest [[test dokładny|dokładny]]: korzysta z samych słupków. Przybliżenie [[rozkład chi-kwadrat|chi-kwadrat]] z [[poprawka na ciągłość|poprawką na ciągłość]] (continuity correction) to (różnica zmian bez znaku − 1)² / liczba zmian = (|${fmtInt(k.b)} − ${fmtInt(k.f)}| − 1)² / (${fmtInt(k.b)} + ${fmtInt(k.f)}) = ${fmtInt(corrected * corrected)} / ${fmtInt(k.m)} = ${fmtFixed(k.chi, 2)} przy 1 stopniu swobody, czyli p = ${fmtFixed(k.pChi, 4)}. Bez poprawki ${fmtInt(diff * diff)} / ${fmtInt(k.m)} = ${fmtFixed(k.chiRaw, 2)} i p = ${fmtFixed(k.pChiRaw, 4)}.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Przy ${fmtInt(k.m)} zmianach obie drogi dają prawie to samo (${fmtFixed(k.p, 4)} i ${fmtFixed(k.pChi, 4)}), bo słupki układają się w gładki dzwon. Przy kilku zmianach przybliżenie zawodzi i zostaje tylko rachunek dokładny (zob. zadanie „Policz ręcznie”). Poprawka przybliża wynik do dokładnego: bez niej p wychodzi ${fmtFixed(k.pChiRaw, 4)}, czyli za mało ostrożnie.`;
    },
    formulas: pFormulas,
    emphasize: () => ['zmiana', 'wynik', 'ogon', 'p'],
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu: o ile punktów spadł odsetek',
    what: (c) => {
      const k = nums(c);
      return `Wartość p mówi, że taka zmiana byłaby rzadka w świecie bez efektu, ale nie mówi, jak duża jest. Zmiana odsetka = (nie → tak − tak → nie) / wszyscy = (${fmtInt(k.f)} − ${fmtInt(k.b)}) / ${fmtInt(k.n)} = ${fmtFixed(k.ch.delta, 2)}, czyli ${fmtSigned(k.pts, 1)} [[punkt procentowy|punktu procentowego]] (${pct(k.before / k.n)} → ${pct(k.after / k.n)}). Przedział ${fmtPct(LEVEL)} liczony dla par sięga od ${fmtSigned(k.loPts, 1)} do ${fmtSigned(k.hiPts, 1)} punktu procentowego; błąd standardowy zmiany rozpisują wzory obok. Iloraz zmian = nie → tak / tak → nie = ${fmtInt(k.f)} / ${fmtInt(k.b)} = ${fmtFixed(k.ratio, 2)}: awarie znikały ok. ${krotnie(1 / k.ratio, 0)} częściej, niż się pojawiały.`;
    },
    why: (c) => {
      const k = nums(c);
      return `Przedział nie obejmuje zera, więc zgadza się z wartością p. Zmiana to kilka punktów, a przedział jest szeroki (od ${fmtSigned(k.loPts, 1)} do ${fmtSigned(k.hiPts, 1)}), bo zmian jest tylko ${fmtInt(k.m)}. Odsetki ${pct(k.before / k.n)} i ${pct(k.after / k.n)} to zwykła różnica ryzyk (zob. 7.5), ale jej błąd standardowy trzeba liczyć z par, a nie z dwóch grup.`;
    },
    formulas: effectFormulas,
    emphasize: () => ['przedzial'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Wartość p jest uczciwa tylko wtedy, gdy stoją wszystkie cztery warunki. Najłatwiej łamie się warunek (c): liczba zmian zależy od długości okna tak samo jak od buildu, więc krótsze okno „po” wygląda jak poprawa (zob. zadanie „Złam założenie”). Test żadnego z warunków nie sprawdzi sam.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c);
      return `Zamiast rachunku losujemy: ${fmtInt(sim.values.length)} razy bierzemy ${fmtInt(k.m)} zmian, każdą z szansą ${fmtNum(HALF, 1)} na „nie → tak”, i liczymy „nie → tak”. Wyników co najmniej tak skrajnych (${fmtInt(k.small)} lub mniej albo ${fmtInt(k.m - k.small)} lub więcej) było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtFixed(sim.pValue, 4)}; rachunek dał ${fmtFixed(k.p, 4)}.`;
    },
    why: 'To ten sam test: symulacja nie potrzebuje wzoru na rozkład dwumianowy, a zgodność z rachunkiem pokazuje, że rachunek niczego nie ukrywał.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź i porównanie z testem dwóch odsetków',
    what: (c) => {
      const k = nums(c);
      return `Odsetek graczy z awarią spadł z ${pct(k.before / k.n)} do ${pct(k.after / k.n)} (${fmtSigned(k.pts, 1)} punktu procentowego, przedział ${fmtSigned(k.loPts, 1)} … ${fmtSigned(k.hiPts, 1)}), test McNemara daje p = ${fmtFixed(k.p, 4)} (przybliżenie chi-kwadrat ${fmtFixed(k.pChi, 4)}). [[test dwóch odsetków|Test dwóch odsetków]] z 8.B10 dałby p = ${fmtFixed(k.g.p, 3)}. Nie dlatego, że „jest ostrożniejszy”, tylko dlatego, że liczy szum dla dwóch różnych grup graczy: błąd standardowy różnicy wynosi ${fmtFixed(k.g.se, 4)} zamiast ${fmtFixed(k.ch.se, 4)}.`;
    },
    why: (c) => `Przy danych sparowanych zły test daje złe p, w którąkolwiek stronę. Tu zły test jest zbyt ostrożny, bo ten sam gracz ma podobne ryzyko w obu tygodniach (${fmtInt(nums(c).a)} graczy miało awarię w obu), a test grup tego nie wykorzystuje. Gdyby awarie przechodziły z gracza na gracza, zły test byłby zbyt pochopny (zob. pułapka „Dwa odsetki, więc test dwóch odsetków”).`,
    formulas: (c) => [pFormulas(c)[1], ...groupFormulas(c)],
    emphasize: () => ['przedzial', 'grupy'],
  },
];

export default buildTestCard<Data>({
  id: '8.C5',
  title: 'Awaria tak/nie u tych samych graczy — kto się liczy?',
  cardName: 'test McNemara',
  level: 'pogłębienie',
  requires: ['8.C0'],
  defaultSeed: 1,
  question: (c) => {
    const k = nums(c);
    return `${fmtInt(k.n)} stałych graczy ${verbFor(k.n, 'grał', 'grali', 'grało')} w tygodniu przed buildem ${BUILD} i w tygodniu po. W tygodniu przed co najmniej jedną awarię miało **${fmtInt(k.before)}** z nich (${pct(k.before / k.n)}), w tygodniu po **${fmtInt(k.after)}** (${pct(k.after / k.n)}). Analityk liczy [[test dwóch odsetków]] z 8.B10 i dostaje p = ${fmtFixed(k.g.p, 3)}. Ale to ci sami gracze: część miała awarie w obu tygodniach, część w żadnym. Jak policzyć to poprawnie i którzy gracze w ogóle niosą informację o zmianie?`;
  },
  data: (env) => lessonData(env.rng(STREAM_DATA)),
  test: mcnemar,
  card: {
    pytanie: 'kto niesie zmianę?',
    dane: (c) => `${fmtInt(nums(c).n)} graczy, tak/nie`,
    miara: (c) => `zmiany ${fmtInt(nums(c).b)} : ${fmtInt(nums(c).f)}`,
    p: { value: (c) => `p = ${fmtFixed(c.result.pValue, 4)}`, at: 'p-wartosc' },
    efekt: (c) => {
      const k = nums(c);
      return `${fmtSigned(k.pts, 1)} pkt, ${fmtSigned(k.loPts, 1)}…${fmtSigned(k.hiPts, 1)}`;
    },
  },
  nullDist: nullDistFor(N_CHANGES),
  simulation: {
    kind: 'permutation',
    name: 'losowanie zmian po pół na pół',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => {
      const m = changes(cellsOf(d.players));
      return (rng) => sampleBinomial(rng, m, HALF);
    }),
    axis: { domain: [-0.5, N_CHANGES + 0.5], title: 'zmiany „nie → tak”' },
    center: N_CHANGES / 2,
    lead: `Losujemy kolejne zestawy ${fmtInt(N_CHANGES)} zmian, każda po pół na pół „nie → tak” albo „tak → nie”, i liczymy „nie → tak”: histogram rośnie.`,
    unit: ['losowanie', 'losowania', 'losowań'],
  },
  assumptions: [
    { short: 'gracze niezależni', text: 'gracze są niezależni od siebie: awaria jednego nie wpływa na awarię drugiego;' },
    { short: 'prawdziwa para', text: 'para jest prawdziwa: oba tygodnie dotyczą tego samego gracza;' },
    { short: 'okna jednakowe', text: 'okna „przed” i „po” są jednakowe: ten sam czas gry i te same warunki, bo liczba zmian zależy od długości okna tak samo jak od buildu;' },
    { short: 'zagrożenia w czasie', text: 'w porównaniu w czasie sezon, uczenie się graczy i inne zdarzenia z tego samego okresu mogą zmienić odsetek bez udziału buildu (zob. 11.4).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) =>
    c.reached('odpowiedz')
      ? 'Pasek pod rzędem zmian: przedział dla par (pomarańczowy) i zły rachunek dla grup (szary).'
      : c.reached('efekt')
        ? 'Pasek pod rzędem zmian: o ile punktów procentowych zmienił się odsetek graczy z awarią.'
        : c.reached('swiat')
          ? 'Górą pary zgodne (przygaszone), w rzędzie pary niezgodne; na dole świat bez efektu.'
          : c.reached('dane')
            ? 'Wiersz tabeli to stan gracza przed, kolumna to stan po; pola mają wielkość proporcjonalną do liczby graczy.'
            : 'Każdy klocek to jeden gracz: góra = awaria przed, dół = awaria po.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
