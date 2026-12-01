/**
 * LEKCJA 8.D4 „Porównania po fakcie: Tukey, Dunn, Games–Howell” — karta testu na wspólnym szablonie
 * (src/engine/testCard, docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.D4.md.
 * Miara karty: rozstęp czterech średnich w szumach średniej (q największej pary); świat bez efektu — rozkład rozstępu
 * studentyzowanego; kluczowy obraz — macierz par (scene.ts).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, formula, term, type CardCtx, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import {
  ALPHA,
  BUILDS,
  DUNN_DATA,
  GH_BETA,
  GH_BUILDS,
  GH_GROUPS,
  GH_MEANS,
  GH_SDS,
  GH_SIZES,
  LEVEL,
  PREDICT_K,
  RESAMPLES,
  STEP_WORLDS,
  STREAM_STEP_WORLDS,
  ZONES,
  anyPairAlarms,
  dunnPairs,
  ghPairs,
  lessonData,
  numsOf,
  onePairPdf,
  pairsOf,
  pairsVerdict,
  rangePdf,
  rangeShuffleDraw,
  summarize,
  tukeyCard,
  tukeyPairs,
  type Data,
  type Pair,
} from './model';
import { STEP_GEOM, matrixActors, type MatrixData } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

/** Własny stan kroków: wynik światów bez efektu z kroku 2. */
export interface Extra {
  alarms: number;
}
type C = CardCtx<Data, Extra>;

const f1 = (x: number): string => fmtFixed(x, 1);
const f2 = (x: number): string => fmtFixed(x, 2);
/** Wartość p: trzy miejsca, poniżej 0,01 — cztery (żeby 0,0025 i 0,0074 nie zlały się w „0,002” i „0,007”). */
export const pText = (p: number): string => (p < 0.001 ? '< 0,001' : p < 0.01 ? fmtFixed(p, 4) : fmtFixed(p, 3));
export const pEq = (p: number): string => (p < 0.001 ? 'p < 0,001' : `p = ${pText(p)}`);
export const buildName = (j: number): string => `build ${BUILDS[j]}`;
export const pairName = (p: Pair): string => `build ${BUILDS[p.a]} − build ${BUILDS[p.b]}`;
const sqrtText = (x: number): string => fmtNum(x, 2);

// ───────────────────────────── liczby kroków 5 i 6 (dane stałe) ─────────────────────────────

const GH = (() => {
  const s = summarize(GH_GROUPS);
  const gh = ghPairs(s);
  const tk = tukeyPairs(s);
  const i = gh.findIndex((p) => p.a === 0 && p.b === GH_BETA);
  return { s, pair: gh[i], tukey: tk.pairs[i], msw: tk.msw, allGh: gh };
})();

const DUNN = (() => {
  const d = dunnPairs(DUNN_DATA, 'holm');
  const N = DUNN_DATA.reduce((a, g) => a + g.length, 0);
  const order = d.raw.map((_, i) => i).sort((x, y) => d.raw[x] - d.raw[y]);
  return { ...d, N, n: DUNN_DATA[0].length, order };
})();
const zoneName = (p: Pair): string => `${ZONES[p.a]} − ${ZONES[p.b]}`;

// ───────────────────────────── scena kroków ─────────────────────────────

/** `ruler` (0…1) — animacja kroku Tukeya: linijka progu dosuwa się do swojej długości, kolory dopiero na końcu. */
export function stepMatrix(c: C, ruler?: number): MatrixData {
  const u = numsOf(c.data);
  const tk = c.reached('tukey');
  const tt = c.reached('testy-t');
  return {
    names: BUILDS.map((b) => `build ${b}`),
    means: u.means,
    unit: 'ms',
    diffs: u.tukey.map((p) => p.diff),
    showDiffs: c.reached('dane'),
    pTexts: tk ? u.tukey.map((p) => (p.p <= ALPHA ? 'ponad próg' : pEq(p.p))) : tt ? u.t.map((p) => pEq(p.p)) : null,
    intervals: tk ? u.tukey.map((p) => [p.lower!, p.upper!]) : tt ? u.t.map((p) => [p.lower!, p.upper!]) : null,
    bars: c.reached('rozstep') ? 1 : 0,
    threshold: ruler !== undefined ? u.threshold * ruler : tk ? u.threshold : null,
    over: tk && ruler === undefined ? u.tukey.map((p) => p.p <= ALPHA) : null,
    top: u.top,
    barMax: 3,
    ciHalf: 4.5,
  };
}

// ───────────────────────────── predykcja kroku 1 ─────────────────────────────

export const PREDICT_PAIRS = '8.D4-p-pary';
const predictPairs: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_PAIRS,
  title: 'Ile par przy większej liczbie buildów?',
  prompt: `Przy czterech buildach par jest ${fmtInt(pairsOf(4))}. **Ile par trzeba porównać przy ${fmtCountCase(PREDICT_K, 'buildzie', 'buildach')}?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, format: (v) => fmtCount(v, 'para', 'pary', 'par') },
  hints: [
    'Każdy build porównujemy z każdym innym, ale parę liczymy raz.',
    `Pierwszy build ma ${fmtInt(PREDICT_K - 1)} partnerów, drugi — o jednego nowego mniej, i tak dalej.`,
    `liczba par = liczba grup × (liczba grup − 1) / 2 = ${fmtInt(PREDICT_K)} × ${fmtInt(PREDICT_K - 1)} / 2 = ${fmtInt(pairsOf(PREDICT_K))}`,
  ],
  explanation: 'Każdy z buildów tworzy parę z każdym pozostałym; iloczyn liczy każdą parę dwa razy, więc dzielimy przez 2.',
  reveal: (answer) => {
    const g = Number(answer);
    const truth = pairsOf(PREDICT_K);
    const verdict = pairsVerdict(g);
    const doubled = (pairsOf(4) * PREDICT_K) / 4;
    let comment = `Liczba par = ${fmtInt(PREDICT_K)} × ${fmtInt(PREDICT_K - 1)} / 2 = ${fmtInt(truth)}. Dwa razy więcej buildów daje ${krotnie(truth / pairsOf(4))} więcej par — każdy nowy build łączy się ze wszystkimi starymi.`;
    if (Math.abs(g - PREDICT_K) < 0.5) comment = `To liczba buildów, nie par. ${comment}`;
    else if (Math.abs(g - doubled) < 0.5) comment = `Dwa razy więcej buildów to nie dwa razy więcej par. ${comment}`;
    else if (Math.abs(g - PREDICT_K * (PREDICT_K - 1)) < 0.5) comment = `Tu każda para jest policzona dwa razy (build A z B i build B z A). ${comment}`;
    return { truthText: fmtCount(truth, 'para', 'pary', 'par'), verdict, comment };
  },
  samples: { correct: pairsOf(PREDICT_K), wrong: PREDICT_K },
};

// ───────────────────────────── wzory ─────────────────────────────

function noiseFormula(c: C): LiveFormula {
  const u = numsOf(c.data);
  return formula(term('szum średniej', u.noise, 3, 'szum'), ['√(', term('średni kwadrat wewnątrz', u.msw, 2), '/', term('liczba sesji w buildzie', u.n, 0), ')']);
}

function qFormula(c: C): LiveFormula {
  const u = numsOf(c.data);
  const top = u.tukey[u.top];
  return formula(term('q', c.result.statistic, 2, 'q'), [term('największa różnica średnich', Math.abs(top.diff), 1, 'sygnal'), '/', term('szum średniej', u.noise, 3, 'szum')]);
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Extra>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    predict: predictPairs,
    what: (c) => {
      const u = numsOf(c.data);
      const top = u.tukey[u.top];
      return `Na przekątnej macierzy stoją cztery buildy i średnie ich sesji: ${fmtList(u.means.map((m, j) => `${buildName(j)} — ${f1(m)} ms`))}. Nad przekątną — różnica każdej pary (wiersz − kolumna), np. ${pairName(top)}: ${fmtFixed(top.diff, 1)} ms. Analiza wariancji z 8.D1: F = ${f2(u.F)}, ${pEq(u.pF)} — któryś build odstaje, ale nie wiadomo który.

Liczba par = liczba grup × (liczba grup − 1) / 2 = ${fmtInt(u.k)} × ${fmtInt(u.k - 1)} / 2 = ${fmtInt(pairsOf(u.k))}. Porównania par wykonywane po teście ogólnym, z poprawką na to, że par jest wiele, to [[porównania po fakcie]] (post hoc comparisons).`;
    },
    why: `Liczba par rośnie szybciej niż liczba grup: przy ${fmtCountCase(PREDICT_K, 'buildzie', 'buildach')} par jest już ${fmtInt(pairsOf(PREDICT_K))}. Każda para to osobna okazja do fałszywego alarmu — o tym jest cała lekcja.`,
    formulas: (c) => {
      const k = numsOf(c.data).k;
      return [formula(term('liczba par', pairsOf(k), 0), [term('liczba grup', k, 0), '×', term('(liczba grup − 1)', k - 1, 0), '/', '2'], 'Dzielimy przez 2, bo iloczyn liczy każdą parę dwa razy.')];
    },
    caption: 'Na przekątnej: build i średnia jego sesji. Nad przekątną: różnica średnich wiersz − kolumna (ms).',
  },
  {
    id: 'testy-t',
    stage: 'miara',
    title: 'Sześć zwykłych testów t',
    apply: (c) => ({ alarms: anyPairAlarms(c.env.rng(STREAM_STEP_WORLDS), STEP_WORLDS, numsOf(c.data).k, numsOf(c.data).n, Math.sqrt(numsOf(c.data).msw)) }),
    what: (c) => {
      const u = numsOf(c.data);
      const sig = u.t.filter((p) => p.p < ALPHA);
      const near = u.t.filter((p) => p.p >= ALPHA && p.p < 2 * ALPHA).sort((x, y) => x.p - y.p);
      const rate = (c.extra?.alarms ?? 0) / STEP_WORLDS;
      return `W każdej kratce staje wartość p zwykłego [[test t Studenta|testu t Studenta]] dla tej pary — bez żadnej poprawki. Poniżej ${fmtPct(ALPHA)} jest tylko ${fmtList(sig.map((p) => `${pairName(p)} (${pEq(p.p)})`))}, ale ${fmtCount(near.length, 'para jest', 'pary są', 'par jest')} blisko: ${fmtList(near.map((p) => `${pairName(p)} (${pEq(p.p)})`))}. Pod przekątną — zwykłe przedziały ${fmtPct(LEVEL)} tych różnic.

Sprawdzamy metodę w ${fmtInt(STEP_WORLDS)} światach bez efektu: buildy naprawdę równe, ${fmtInt(u.k)} × ${fmtInt(u.n)} sesji. W tym losowaniu choć jeden z ${fmtInt(u.t.length)} testów ogłosił różnicę w ${fmtPct(rate, 1)} światów.`;
    },
    why: (c) => {
      const m = numsOf(c.data).t.length;
      const indep = 1 - (1 - ALPHA) ** m;
      return `Jeden test na poziomie ${fmtPct(ALPHA)} myli się średnio w co dwudziestym świecie bez efektu. ${fmtInt(m)} testów to ${fmtInt(m)} okazji do pomyłki: gdyby były niezależne, choć jeden alarm padałby w 1 − ${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(m)} = ${fmtPct(indep)} światów. Testy dzielą grupy (każdy build jest w ${fmtCountCase(numsOf(c.data).k - 1, 'parze', 'parach')}), więc wychodzi mniej, ale wciąż kilka razy więcej niż obiecane ${fmtPct(ALPHA)}. To [[problem wielokrotnych porównań]] (zob. 7.8): pojedynczy próg nie chroni całej macierzy.`;
    },
    formulas: (c) => {
      const m = numsOf(c.data).t.length;
      const a = c.extra?.alarms ?? 0;
      return [
        formula(term('odsetek światów z alarmem', a / STEP_WORLDS, 3, 'alarm'), [term('światy z choć jednym alarmem', a, 0), '/', term('wszystkie światy', STEP_WORLDS, 0)]),
        formula(term('gdyby testy były niezależne', 1 - (1 - ALPHA) ** m, 3), ['1 −', term(`${fmtNum(1 - ALPHA)} do potęgi ${fmtInt(m)}`, (1 - ALPHA) ** m, 3)]),
      ];
    },
    caption: 'Nad przekątną: p zwykłego testu t każdej pary. Pod przekątną: zwykły przedział różnicy.',
  },
  {
    id: 'rozstep',
    stage: 'swiat',
    title: 'Rozkład największej różnicy',
    what: (c) => {
      const u = numsOf(c.data);
      const top = u.tukey[u.top];
      return `Najdłuższy pasek ma ${pairName(top)}: ${f1(Math.abs(top.diff))} ms — to [[rozstęp]] czterech średnich. Mierzymy go w szumach średniej: szum średniej = √(średni kwadrat wewnątrz / liczba w grupie) = √(${f2(u.msw)} / ${fmtInt(u.n)}) = ${fmtFixed(u.noise, 3)} ms, więc q = ${f1(Math.abs(top.diff))} / ${fmtFixed(u.noise, 3)} = ${f2(c.result.statistic)}.

Pod macierzą: jak daleko od siebie leżą największa i najmniejsza z ${fmtInt(u.k)} średnich, gdy buildy się nie różnią. To [[rozkład rozstępu studentyzowanego]] (studentized range distribution). Przerywana krzywa to różnica jednej, z góry ustalonej pary — jest węższa. ${fmtInt(LEVEL * 100)}. percentyl rozkładu rozstępu (${fmtCount(u.k, 'grupa', 'grupy', 'grup')}, ${fmtCount(u.df, 'stopień', 'stopnie', 'stopni')} swobody) to ${f2(u.qCrit)}. Nasz wynik leży dalej; pole ogona za nim to [[wartość p]] = ${pText(c.result.pValue)}.`;
    },
    why: 'Żadna różnica pary nie jest większa od rozstępu. Jeśli próg wytrzymuje najgorszą parę — najdalsze z czterech średnich — to wytrzymuje wszystkie pary naraz. Dlatego mnożnik bierzemy z rozkładu rozstępu, a nie z rozkładu jednej pary.',
    formulas: (c) => [
      noiseFormula(c),
      qFormula(c),
      formula(term('wartość p', c.result.pValue, 4, 'p'), [term('pole rozkładu rozstępu za wynikiem', c.result.pValue, 4, 'ogon')]),
    ],
    emphasize: () => ['para-max'],
    caption: 'Pasek w kratce: długość różnicy. Na dole: rozkład rozstępu (linia ciągła) i jednej pary (przerywana).',
  },
  {
    id: 'tukey',
    stage: 'efekt',
    title: 'Test Tukeya',
    what: (c) => {
      const u = numsOf(c.data);
      const over = u.tukey.filter((p) => p.p <= ALPHA);
      const rest = u.tukey.filter((p) => p.p > ALPHA);
      const top = u.tukey[u.top];
      const shown = over.length === 1 && over[0] === top;
      return `Mnożnik z rozkładu rozstępu zamieniamy na milisekundy: próg = mnożnik × szum średniej = ${f2(u.qCrit)} × ${fmtFixed(u.noise, 3)} = ${f2(u.threshold)} ms. Niebieska kreska w każdej kratce to ta sama linijka ${f2(u.threshold)} ms. ${shown ? `Przekracza ją tylko pasek ${pairName(top)} (${f1(Math.abs(top.diff))} ms, ${pEq(top.p)}).` : `Przekraczają ją: ${fmtList(over.map(pairName))}.`}

Pod przekątną przedziały „różnica ± ${f2(u.threshold)} ms”; ${shown ? `jedyny bez zera: od ${f2(top.lower!)} do ${f2(top.upper!)} ms.` : ''} Pozostałe pary: ${fmtList(rest.map((p) => `${pairName(p)} — ${pEq(p.p)}`))}. To [[test Tukeya]] (Tukey's HSD).`;
    },
    why: (c) =>
      `Jeden próg w milisekundach jest czytelny dla zespołu: różnica większa niż ${f2(numsOf(c.data).threshold)} ms jest istotna (rozstrzygnięta), mniejsza — nierozstrzygnięta. Cała macierz razem myli się najwyżej w ${fmtPct(ALPHA)} światów bez efektu ([[rodzinny odsetek błędów]]), bo próg wytrzymuje rozstęp.`,
    formulas: (c) => {
      const u = numsOf(c.data);
      const top = u.tukey[u.top];
      return [
        formula(term('próg Tukeya', u.threshold, 2, 'prog'), [term(`mnożnik rozstępu (${fmtCount(u.k, 'grupa', 'grupy', 'grup')}, ${fmtCount(u.df, 'stopień', 'stopnie', 'stopni')})`, u.qCrit, 2), '×', term('szum średniej', u.noise, 3, 'szum')]),
        formula(term('dolny koniec przedziału', top.diff - u.threshold, 2), [term(`różnica ${pairName(top)}`, top.diff, 1), '−', term('próg', u.threshold, 2)]),
        formula(term('górny koniec przedziału', top.diff + u.threshold, 2), [term(`różnica ${pairName(top)}`, top.diff, 1), '+', term('próg', u.threshold, 2)]),
      ];
    },
    animate: {
      duration: 2,
      lead: 'Przykładamy tę samą linijkę progu do paska każdej pary.',
      frame: (prev, next, t) => matrixActors({ ...stepMatrix(next, ease(t)), pTexts: stepMatrix(prev).pTexts, intervals: stepMatrix(prev).intervals }, STEP_GEOM),
    },
    caption: 'Kratki ponad progiem: kolor i napis „ponad próg”. Pod przekątną: przedziały Tukeya (różnica ± próg).',
  },
  {
    id: 'games-howell',
    stage: 'zalozenia',
    title: 'Gdy rozrzuty są różne: Games–Howell',
    what: () => {
      const { pair, tukey, s } = GH;
      const va = s.vars[0];
      const vb = s.vars[GH_BETA];
      return `Dane z 8.D2: build ${GH_BUILDS[0]} i build ${GH_BUILDS[1]} po ${fmtInt(GH_SIZES[0])} sesji (odchylenie ${f1(GH_SDS[0])} ms), build ${GH_BUILDS[GH_BETA]} — ${fmtCount(GH_SIZES[GH_BETA], 'sesja', 'sesje', 'sesji')} z odchyleniem ${f1(GH_SDS[GH_BETA])} ms; średnie ${fmtList(GH_MEANS.map((m) => `${f1(m)} ms`))}. Tukey ze wspólnym szumem mówi „build ${GH_BUILDS[0]} różni się od bety” (${pEq(tukey.p)}), choć [[analiza wariancji Welcha]] (8.D2) nie widziała różnic.

[[test Gamesa–Howella|Test Gamesa–Howella]] (Games–Howell test) daje każdej parze własny szum i własne [[stopnie swobody Welcha]], jak test t Welcha (8.B3): q = ${f1(Math.abs(pair.diff))} / √((${sqrtText(va)} / ${fmtInt(GH_SIZES[0])} + ${sqrtText(vb)} / ${fmtInt(GH_SIZES[GH_BETA])}) / 2) = ${f1(Math.abs(pair.diff))} / ${fmtFixed(pair.se, 3)} = ${f2(pair.stat)}, ${fmtFixed(pair.df, 1)} stopnia swobody, ${pEq(pair.p)}.`;
    },
    why: 'Wspólny szum to średnia z rozrzutów, w której dwie spokojne, liczne grupy zagłuszają rozrzuconą betę: szum bety wychodzi za mały, a jej różnice — za pewne. Games–Howell to wariant Tukeya dla sytuacji z 8.D2; po analizie wariancji Welcha stosuje się go domyślnie.',
    formulas: () => {
      const { pair, tukey, s } = GH;
      const beta = `build ${GH_BUILDS[GH_BETA]}`;
      const first = `build ${GH_BUILDS[0]}`;
      return [
        formula(term(`szum pary ${first} − ${beta}`, pair.se, 3, 'szum'), [
          '√((',
          term(`wariancja, ${first}`, s.vars[0], 2),
          '/',
          term(`liczba sesji, ${first}`, s.sizes[0], 0),
          '+',
          term(`wariancja, ${beta}`, s.vars[GH_BETA], 2),
          '/',
          term(`liczba sesji, ${beta}`, s.sizes[GH_BETA], 0),
          ') / 2)',
        ]),
        formula(term('q Gamesa–Howella', pair.stat, 2, 'q'), [term('różnica średnich bez znaku', Math.abs(pair.diff), 1, 'sygnal'), '/', term(`szum pary`, pair.se, 3, 'szum')]),
        formula(term('wartość p Gamesa–Howella', pair.p, 3, 'p'), [term(`pole rozkładu rozstępu (${fmtCount(GH_SIZES.length, 'grupa', 'grupy', 'grup')}, ${fmtFixed(pair.df, 1)} stopnia) za q`, pair.p, 3)]),
        formula(term('wspólny szum pary (Tukey)', tukey.se, 3, 'szum'), ['√(', term('średni kwadrat wewnątrz', GH.msw, 2), '/', '2', '×', '(', '1', '/', term(`liczba sesji, ${first}`, s.sizes[0], 0), '+', '1', '/', term(`liczba sesji, ${beta}`, s.sizes[GH_BETA], 0), ')', ')']),
        formula(term('q Tukeya', tukey.stat, 2, 'q'), [term('różnica średnich bez znaku', Math.abs(tukey.diff), 1, 'sygnal'), '/', term('wspólny szum pary', tukey.se, 3, 'szum')]),
        formula(term('wartość p Tukeya ze wspólnym szumem', tukey.p, 3), [term(`pole rozkładu rozstępu (${fmtCount(GH_SIZES.length, 'grupa', 'grupy', 'grup')}, ${fmtCount(tukey.df, 'stopień', 'stopnie', 'stopni')}) za q Tukeya`, tukey.p, 3)], 'Ta liczba jest za mała: wspólny szum zaniża szum bety.'),
      ];
    },
    caption: 'Macierz nadal pokazuje dane z 8.D1; rachunek Gamesa–Howella dla danych z 8.D2 jest we wzorach.',
  },
  {
    id: 'dunn',
    stage: 'zalozenia',
    title: 'Na rangach: Dunn',
    what: () => {
      const d = DUNN;
      const [i1, i2, i3] = d.order;
      const p1 = d.pairs[i1];
      const p2 = d.pairs[i2];
      const p3 = d.pairs[i3];
      return `Dane z 8.D3: czasy ładowania trzech stref po ${fmtCount(d.n, 'sesja', 'sesje', 'sesji')}, w Galerii jedno zawieszone ładowanie (${fmtNum(Math.max(...DUNN_DATA[1]), 1)} s). Wszystkie ${fmtInt(d.N)} sesji dostają rangi, a każda strefa — średnią rangę (mean rank): ${fmtList(d.meanRanks.map((r, j) => `${ZONES[j]} ${f2(r)}`))}.

[[test Dunna|Test Dunna]] (Dunn's test): z = różnica średnich rang / √(liczba wszystkich sesji × (liczba wszystkich sesji + 1) / 12 × (1 / liczba sesji pierwszej strefy + 1 / liczba sesji drugiej strefy)). Dla pary ${zoneName(p1)}: z = ${f2(Math.abs(p1.diff))} / ${f2(p1.se)} = ${f2(p1.stat)}, ${pEq(d.raw[i1])}. Poprawka Holma (zob. 7.8): najmniejsze p razy ${fmtInt(d.pairs.length)} → ${pText(p1.p)}; ${zoneName(p2)}: ${pEq(d.raw[i2])}, razy ${fmtInt(d.pairs.length - 1)} → ${pText(p2.p)}; ${zoneName(p3)}: ${pEq(d.raw[i3])}, razy ${fmtInt(d.pairs.length - 2)} — bez zmian.`;
    },
    why: `Po [[test Kruskala–Wallisa|teście Kruskala–Wallisa]] pary porównujemy na tych samych rangach co test ogólny, więc zawieszone ładowanie liczy się tylko jako „najdłuższe”, a nie swoją wielkością. [[procedura holma|Procedura Holma]] pilnuje, żeby ${fmtCount(DUNN.pairs.length, 'porównanie', 'porównania', 'porównań')} razem nie dawały więcej niż ${fmtPct(ALPHA)} fałszywych alarmów.`,
    formulas: () => {
      const d = DUNN;
      const [i1, i2] = d.order;
      const p1 = d.pairs[i1];
      const w = 1 / d.n + 1 / d.n;
      return [
        formula(term('liczba wszystkich × (liczba wszystkich + 1) / 12', (d.N * (d.N + 1)) / 12, 2), [term('liczba wszystkich sesji', d.N, 0), '×', '(', term('liczba wszystkich sesji', d.N, 0), '+', '1', ')', '/', '12']),
        formula(term('błąd standardowy różnicy rang', p1.se, 2, 'szum'), ['√(', term('liczba wszystkich × (liczba wszystkich + 1) / 12', (d.N * (d.N + 1)) / 12, 2), '×', term('(1 / liczba sesji pierwszej strefy + 1 / liczba sesji drugiej strefy)', w, 4), ')']),
        formula(term(`z, ${zoneName(p1)}`, p1.stat, 2), [term('różnica średnich rang', Math.abs(p1.diff), 2, 'sygnal'), '/', term('błąd standardowy różnicy rang', p1.se, 2, 'szum')]),
        formula(term(`p po poprawce Holma, ${zoneName(p1)}`, d.pairs[i1].p, 4, 'p'), [term('p bez poprawki', d.raw[i1], 5), '×', term('liczba porównań', d.pairs.length, 0)]),
        formula(term(`p po poprawce Holma, ${zoneName(d.pairs[i2])}`, d.pairs[i2].p, 4), [term('p bez poprawki', d.raw[i2], 5), '×', term('pozostałe porównania', d.pairs.length - 1, 0)]),
      ];
    },
    caption: 'Macierz nadal pokazuje dane z 8.D1; rachunek Dunna dla czasów ładowania z 8.D3 jest we wzorach.',
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    what: (c) => {
      const k = numsOf(c.data).k;
      return `Porównania po fakcie dziedziczą założenia testu ogólnego: (a) sesje są niezależne; (b) Tukey zakłada podobne rozrzuty grup; przy nierównych liczebnościach liczy szum pary wzorem dla nierównych grup (ściąga), a gdy rozrzuty są różne — zwłaszcza w małych grupach — Games–Howell; (c) zestaw porównań jest ustalony z góry: wszystkie pary, a nie „tylko te, które wyglądają ciekawie” (pułapka 2). Gdy wszystko porównujemy tylko z jednym buildem odniesienia (np. z buildem ${BUILDS[0]}), par jest ${fmtInt(k - 1)} zamiast ${fmtInt(pairsOf(k))}, a poprawka łagodniejsza — to test Dunnetta (Dunnett's test, w ściądze).`;
    },
    why: 'Poprawka zależy od tego, ile porównań naprawdę robimy. Kto ogląda całą macierz i dopiero potem wybiera parę, ten w głowie porównał wszystkie pary — i poprawka musi to uwzględnić.',
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const u = numsOf(c.data);
      if (!c.sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Tasowanie etykiet: ${fmtInt(c.sim.values.length)} razy rozdajemy ${fmtInt(u.N)} sesji losowo między ${fmtInt(u.k)} buildy (po ${fmtInt(u.n)}) i liczymy od nowa rozstęp średnich w szumach średniej. Wyników co najmniej tak dużych jak nasze q = ${f2(c.result.statistic)} było ${fmtInt(c.sim.extreme)}, więc wartość p z symulacji to ok. ${pText(c.sim.pValue)} (wzór: ${pText(c.result.pValue)}).`;
    },
    why: 'Tasowanie nie potrzebuje wzoru na rozkład rozstępu ani założenia o dzwonie. Rozstęp z tasowań od razu uwzględnia wszystkie pary: porównujemy z nim największą różnicę, jak w teście Tukeya.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const u = numsOf(c.data);
      const top = u.tukey[u.top];
      const slow = top.diff < 0 ? top.b : top.a;
      const fast = top.diff < 0 ? top.a : top.b;
      const lo = Math.min(Math.abs(top.lower!), Math.abs(top.upper!));
      const hi = Math.max(Math.abs(top.lower!), Math.abs(top.upper!));
      const others = pairsOf(u.k) - u.tukey.filter((p) => p.p <= ALPHA).length;
      return `Rozstrzygnięta jest tylko jedna para: ${buildName(slow)} ma dłuższy czas klatki niż ${buildName(fast)}, o ${f1(Math.abs(top.diff))} ms (przedział od ${f2(lo)} do ${f2(hi)} ms, Tukey ${pEq(top.p)}). O pozostałych ${fmtCountCase(others, 'parze', 'parach')} dane nie rozstrzygają — to nie znaczy, że te buildy są równe (pułapka 1). Decyzja: ${buildName(fast)} nie jest istotnie gorszy od żadnego, ${buildName(slow)} do sprawdzenia.`;
    },
    why: 'Raport podaje różnicę w milisekundach z przedziałem i mówi wprost, czego dane nie rozstrzygają. Przy różnych rozrzutach ten sam raport robi Games–Howell, na rangach — Dunn z poprawką Holma.',
    formulas: (c) => {
      const u = numsOf(c.data);
      const top = u.tukey[u.top];
      const slow = top.diff < 0 ? top.b : top.a;
      const fast = top.diff < 0 ? top.a : top.b;
      const d = Math.abs(top.diff);
      const lo = Math.min(Math.abs(top.lower!), Math.abs(top.upper!));
      const hi = Math.max(Math.abs(top.lower!), Math.abs(top.upper!));
      const diffName = `różnica ${buildName(slow)} − ${buildName(fast)}`;
      return [
        formula(term(diffName, d, 1, 'sygnal'), [term(`średnia, ${buildName(slow)}`, u.means[slow], 1), '−', term(`średnia, ${buildName(fast)}`, u.means[fast], 1)]),
        formula(term('dolny koniec przedziału', lo, 2), [term('różnica', d, 1, 'sygnal'), '−', term('próg', u.threshold, 2)], 'przedział = różnica ± próg. Tu odejmujemy krótszy czas od dłuższego, więc oba końce są dodatnie; pod przekątną macierzy (wiersz − kolumna) ten sam przedział ma znak minus.'),
        formula(term('górny koniec przedziału', hi, 2), [term('różnica', d, 1, 'sygnal'), '+', term('próg', u.threshold, 2)]),
      ];
    },
  },
];

// ───────────────────────────── świat bez efektu ─────────────────────────────

const kOf = (r: { details?: Record<string, unknown> }): number => Number(r.details?.k ?? BUILDS.length);
const rangeNull: ContinuousNull = {
  kind: 'continuous',
  name: (r) => `rozkład rozstępu studentyzowanego (${fmtCount(kOf(r), 'grupa', 'grupy', 'grup')}, ${fmtCount(r.df ?? 0, 'stopień', 'stopnie', 'stopni')} swobody)`,
  short: (r) => `rozstęp (${fmtInt(kOf(r))}; ${fmtInt(r.df ?? 0)})`,
  axisTitle: 'rozstęp q w szumach',
  statLabel: 'q',
  domain: () => [0, 7],
  pdf: (x, r) => rangePdf(x, kOf(r), r.df ?? Infinity),
  reference: { name: 'jedna ustalona para', pdf: (x, r) => onePairPdf(x, r.df ?? Infinity) },
  tails: 'greater',
  digits: 2,
};

export default buildTestCard<Data, Extra>({
  id: '8.D4',
  title: 'Któryś build odstaje — ale który od którego?',
  cardName: 'test Tukeya',
  level: 'rdzeń',
  requires: ['8.D1', '7.8'],
  defaultSeed: 1,
  question: (c) => {
    const u = numsOf(c.data);
    return `Cztery buildy testowe z 8.D1, po ${fmtCount(u.n, 'sesja', 'sesje', 'sesji')}, średnie czasu klatki ${fmtList(u.means.map((m) => `${f1(m)}`))} ms. Analiza wariancji powiedziała „któryś odstaje” (F = ${f2(u.F)}, ${pEq(u.pF)}). Zespół chce decyzji: który build wycofać, a który zostawić. Par buildów jest ${fmtInt(pairsOf(u.k))}. Jak porównać wszystkie pary tak, żeby łącznie nie ogłosić fałszywej różnicy częściej niż w ${fmtPct(ALPHA)} przypadków — i co zrobić, gdy grupy mają różne rozrzuty albo liczymy na rangach?`;
  },
  data: () => lessonData(),
  test: tukeyCard,
  card: {
    pytanie: 'które pary różne?',
    dane: (c) => `${fmtInt(numsOf(c.data).k)} buildy × ${fmtInt(numsOf(c.data).n)} sesji`,
    miara: { value: (c) => `q = ${f2(c.result.statistic)}`, at: 'rozstep' },
    p: (c) => pEq(c.result.pValue),
    efekt: (c) => `próg ${f2(numsOf(c.data).threshold)} ms`,
    symulacja: (c) => (c.sim ? `p ≈ ${pText(c.sim.pValue)}` : '…'),
  },
  nullDist: rangeNull,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    axis: 'null',
    tails: 'greater',
    draw: drawPerData((d: Data) => rangeShuffleDraw(d.groups)),
    lead: 'Tasowanie etykiet: rozdajemy sesje losowo między buildy i liczymy rozstęp od nowa — patrz, jak rośnie histogram.',
  },
  assumptions: [
    { short: 'niezależne sesje', text: 'sesje są niezależne;' },
    { short: 'Tukey: podobne rozrzuty (inaczej Games–Howell)', text: 'test Tukeya zakłada podobne rozrzuty grup — przy różnych rozrzutach, zwłaszcza w małych grupach, Games–Howell;' },
    { short: 'zestaw par ustalony z góry', text: 'zestaw porównań jest ustalony z góry (wszystkie pary albo wszystkie z jedną grupą odniesienia).' },
  ],
  steps,
  scene: (c) => matrixActors(stepMatrix(c), STEP_GEOM),
  caption: 'Macierz par buildów; karta testu po prawej.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
