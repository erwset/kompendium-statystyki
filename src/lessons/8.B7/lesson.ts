/**
 * LEKCJA 8.B7 „Test mediany Mooda” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.B7.md. Ten plik: test, kroki karty, wiersze nakładki i świat bez efektu (rozkład hipergeometryczny);
 * kluczowy obraz (sesje na osi, linia wspólnej mediany, tabela 2 × 2) — scene.ts.
 * Odpowiednik symulacyjny to test permutacyjny z miarą „różnica median” (na własnej osi) i bootstrap różnicy median (przedział).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, plural } from '../../engine/format';
import { bootstrapDiffDraw, buildTestCard, drawPerData, formula, permutationDraw, term, type CardCtx, type CardStep, type DiscreteNull } from '../../engine/testCard';
import type { ActorSpec, ParamDef, PredictTask } from '../../engine/types';
import { median } from '../../stats/describe';
import { mannWhitneyU } from '../../stats/htest';
import {
  ALPHA, BOOT_RESAMPLES, DEFAULT_SEED_B7, LEVEL, POWER_DROP, POWER_N, RESAMPLES, SPREAD_N, SPREAD_RATIO, SPREAD_SD, SPREAD_CENTER, SPREAD_WORLDS,
  STREAM_POWER, STREAM_SPREAD, hyperCenter, hyperPmf, lessonData, medianDiff, medianInPlace, moodResult, moodTable, powerAlarms, spreadAlarms, tailTerms, ways, type Data,
} from './model';
import { keyImage, ratesChart, sec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

// ───────────────────────────── liczby kroków (z danych karty, żadnych wyników na sztywno) ─────────────────────────────

const cache = new WeakMap<Data, ReturnType<typeof compute>>();
function compute(d: Data) {
  const t = moodTable(d.before, d.after);
  const all = [...d.before, ...d.after].sort((a, b) => a - b);
  const h = all.length / 2;
  const pm = hyperPmf(t.N, t.K, t.n1);
  const center = hyperCenter(t.N, t.K, t.n1);
  const terms = tailTerms(t.N, t.K, t.n1, t.up1);
  const tail = terms.reduce((s, e) => s + e.p, 0);
  const medB = median(d.before);
  const medA = median(d.after);
  return {
    t, h, pm, center, terms, tail, medB, medA, diff: medA - medB, mirror: 2 * center - t.up1,
    x12: all[h - 1], x13: all[h], longest: all[all.length - 1], firstUp: Math.min(...all.filter((v) => v > t.grand)),
    mw: mannWhitneyU(d.after, d.before, { method: 'exact' }).pValue,
  };
}
export function nums(d: Data) {
  let k = cache.get(d);
  if (!k) {
    k = compute(d);
    cache.set(d, k);
  }
  return k;
}

const FIXED = nums(lessonData());
const T0 = FIXED.t;
const PM0 = FIXED.pm;

/** Zapis liczby wyniku sesji w tekście: „3,5 s”. */
const zero = (v: number): number => (Math.abs(v) < 0.005 ? 0 : v);
const ivText = (lo: number, hi: number): string => `${fmtFixed(zero(lo), 2)} … ${fmtFixed(zero(hi), 2)} s`;
const ivRange = (lo: number, hi: number): string => `od ${fmtFixed(zero(lo), 2)} do ${fmtFixed(zero(hi), 2)} s`;

/** Zdanie o położeniu przedziału względem zera (zależy od losowania, więc ma warianty). */
function reachSentence(hi: number, lo: number): string {
  if (hi >= -0.005 && lo <= 0.005) return `Przedział sięga zera, więc nie wykluczamy, że mediana w ogóle się nie zmieniła; obejmuje też spadek nawet o ${fmtFixed(-zero(lo), 2)} s.`;
  if (hi < -0.005) return `Przedział leży poniżej zera, czyli w tym losowaniu bootstrap pokazuje spadek mediany.`;
  return `Przedział leży powyżej zera, czyli w tym losowaniu bootstrap pokazuje wzrost mediany.`;
}

// ───────────────────────────── predykcja przed krokiem „tabela” ─────────────────────────────

export const PREDICT_UP = '8.B7-p-powyzej';
const EXPECTED_UP = FIXED.center;

/** Werdykt: trafione ±1 od środka; skrajność („wszystkie” albo „żadna”) zawsze „daleko”, sprawdzana przed progiem „blisko”. */
export function upVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 0 || g >= T0.n1) return 'daleko';
  const d = Math.abs(g - EXPECTED_UP);
  if (d <= 1) return 'trafione';
  return d <= 2 ? 'blisko' : 'daleko';
}

const predictUp: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_UP,
  title: 'Ile sesji „przed” bez efektu?',
  prompt: `Zaraz policzymy, ile sesji z każdej grupy leży powyżej wspólnej mediany. Najpierw wyobraź sobie świat bez efektu: zmiana kompresji nic nie dała, więc etykiety „przed” i „po” nic nie znaczą. **Ile z ${fmtInt(T0.n1)} sesji „przed” leżałoby wtedy powyżej wspólnej mediany?**`,
  input: { type: 'number', min: 0, max: T0.n1, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Pomyśl o losowaniu: do grupy „przed” trafia tyle sesji, ile ma ta grupa, ale które — to przypadek.',
    `Wspólna mediana zostawia powyżej siebie dokładnie połowę z ${fmtInt(T0.N)} sesji.`,
    `Grupa przed to połowa wszystkich sesji, więc dostaje połowę z sesji powyżej mediany: ${fmtInt(T0.K)} × ${fmtInt(T0.n1)} / ${fmtInt(T0.N)} = ${fmtNum(EXPECTED_UP)}.`,
  ],
  explanation: `Bez efektu każda sesja „powyżej” trafia do grupy przed z szansą ${fmtInt(T0.n1)} / ${fmtInt(T0.N)}, czyli jedna druga. Z ${fmtInt(T0.K)} sesji powyżej do tej grupy trafia więc średnio ${fmtInt(T0.K)} × ${fmtInt(T0.n1)} / ${fmtInt(T0.N)} = ${fmtNum(EXPECTED_UP)}.`,
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = upVerdict(g);
    const extreme = g <= 0 || g >= T0.n1;
    const comment =
      verdict === 'trafione'
        ? `Dobrze: bez efektu średnio ${fmtNum(EXPECTED_UP)} z ${fmtInt(T0.n1)}, a pojedyncze losowanie odchyla się o jedną-dwie sesje.`
        : extreme
          ? `Wszystkie albo żadna sesja „przed” powyżej to skrajność, która bez efektu jest bardzo mało prawdopodobna: wspólna mediana dzieli sesje na pół, a losowa grupa dostaje z każdej połowy mniej więcej tyle samo.`
          : `Środek rozkładu leży w ${fmtNum(EXPECTED_UP)}: grupa przed to połowa wszystkich sesji, więc bez efektu dostaje połowę z ${fmtInt(T0.K)} sesji powyżej.`;
    return { truthText: `${fmtNum(EXPECTED_UP)} z ${fmtInt(T0.n1)}`, verdict, comment };
  },
  samples: { correct: EXPECTED_UP, wrong: T0.n1 },
};

// ───────────────────────────── kroki ─────────────────────────────

const sceneOpts = (c: C) => ({ before: c.data.before, after: c.data.after, grand: nums(c.data).t.grand });
const stepNo = (id: string): number => steps.findIndex((s) => s.id === id) + 1;

const diffFormula = (c: C) => {
  const k = nums(c.data);
  return formula(term('różnica median (s)', k.diff, 2, 'wynik'), [term('mediana po (s)', k.medA, 2, 'po'), '−', term('mediana przed (s)', k.medB, 2, 'przed')]);
};

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i wspólna mediana',
    what: (c) => {
      const k = nums(c.data);
      return `Producent pyta o liczbę z raportu: „czy mediana spadła?”. Mediana grupy przed to ${fmtFixed(k.medB, 2)} s, grupy po ${fmtFixed(k.medA, 2)} s, różnica ${fmtFixed(k.medA, 2)} − ${fmtFixed(k.medB, 2)} = ${fmtFixed(k.diff, 2)} s. Żeby sprawdzić ją testem, ustawiamy wszystkie ${fmtInt(k.t.N)} sesje obu grup w jednym szeregu od najkrótszej do najdłuższej. Środek szeregu leży między ${fmtInt(k.h)}. a ${fmtInt(k.h + 1)}. wartością: ${sec(k.x12)} i ${sec(k.x13)}. [[wspólna mediana]] (grand median) = (${fmtInt(k.h)}. wartość + ${fmtInt(k.h + 1)}. wartość) / 2 = (${fmtNum(k.x12)} + ${fmtNum(k.x13)}) / 2 = ${sec(k.t.grand)}. Test zbudowany na tej liczbie to [[test mediany Mooda]] (Mood’s median test).`;
    },
    why: (c) => {
      const k = nums(c.data);
      return `Wspólna mediana to jeden punkt odniesienia dla obu grup naraz: dzieli ${fmtCount(k.t.N, 'sesję', 'sesje', 'sesji')} na dwie równe części, ${fmtInt(k.h)} powyżej i ${fmtInt(k.h)} nie powyżej. Dalej sprawdzimy, jak te dwie części rozkładają się między grupy „przed” i „po”.`;
    },
    formulas: (c) => {
      const k = nums(c.data);
      return [
        formula(term('wspólna mediana (s)', k.t.grand, 2, 'mediana'), ['(', term(`${fmtInt(k.h)}. wartość (s)`, k.x12, 1, 'srodek'), '+', term(`${fmtInt(k.h + 1)}. wartość (s)`, k.x13, 1, 'srodek'), ')', '/', '2']),
        diffFormula(c),
      ];
    },
    animate: {
      duration: 3.5,
      lead: 'Oba rzędy sesji zjeżdżają do jednego szeregu, a wskaźnik szuka jego środka.',
      frame: (_prev, next, t) => keyImage({ ...sceneOpts(next), join: ease(phase(t, 0, 0.5)), line: phase(t, 0.4, 1), table: 0 }),
    },
    emphasize: () => ['srodek', 'mediana'],
    caption: 'Wszystkie sesje w jednym szeregu na osi logarytmicznej; pionowa linia stoi na wspólnej medianie. Klocki poniżej linii są blade.',
  },
  {
    id: 'tabela',
    stage: 'miara',
    title: 'Tabela powyżej / nie powyżej',
    predict: predictUp,
    what: (c) => {
      const k = nums(c.data);
      const t = k.t;
      const tied = t.tied === 0 ? 'Żadna sesja nie leży dokładnie na wspólnej medianie (zob. pułapka 2).' : `Na wspólnej medianie leży dokładnie ${fmtCount(t.tied, 'sesja', 'sesje', 'sesji')}; liczymy je jako „nie powyżej” (zob. pułapka 2).`;
      return `Dla każdej sesji pytamy tylko o jedno: czy leży powyżej wspólnej mediany ${sec(t.grand)}? Sesje wracają do swoich grup i wpadają do kratek. W grupie przed ${fmtInt(t.up1)} sesji jest powyżej, a ${fmtInt(t.down1)} nie powyżej; w grupie po ${fmtInt(t.up2)} powyżej i ${fmtInt(t.down2)} nie powyżej. To [[tabela krzyżowa]] 2 × 2 z [[liczby brzegowe|liczbami brzegowymi]]: każda grupa ma ${fmtInt(t.n1)} sesji, a kolumny ${fmtInt(t.K)} i ${fmtInt(t.N - t.K)}. ${tied}`;
    },
    why: (c) => {
      const k = nums(c.data);
      return `Cała informacja testu mieści się w czterech liczbach tabeli. Reszta — o ile dłużej trwa sesja i jak daleko leży od mediany — jest wyrzucona: sesja ${sec(k.longest)} liczy się tak samo jak sesja ${sec(k.firstUp)}, najkrótsza z tych powyżej mediany. Wynik ${fmtInt(k.t.up1)} z ${fmtInt(k.t.n1)} porównamy teraz z tym, co daje sam przypadek.`;
    },
    formulas: (c) => {
      const t = nums(c.data).t;
      return [
        formula(term('sesje powyżej mediany razem', t.K, 0, 'tabela'), [term('przed powyżej', t.up1, 0, 'przed'), '+', term('po powyżej', t.up2, 0, 'po')]),
        formula(term('sesje w grupie przed', t.n1, 0, 'przed'), [term('przed powyżej', t.up1, 0, 'przed'), '+', term('przed nie powyżej', t.down1, 0, 'przed')]),
      ];
    },
    animate: {
      duration: 4,
      lead: 'Sesje wracają do swoich grup i wpadają do czterech kratek: powyżej albo nie powyżej wspólnej mediany.',
      frame: (_prev, next, t) => keyImage({ ...sceneOpts(next), join: 1 - ease(phase(t, 0, 0.3)), line: 1, table: phase(t, 0.25, 1) }),
    },
    emphasize: () => ['kratka', 'tabela'],
    caption: 'Kratki tabeli: pełne klocki leżą powyżej wspólnej mediany, blade nie powyżej. Liczby w kratkach i sumy brzegowe wypełniają się razem z klockami.',
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu',
    what: (c) => {
      const k = nums(c.data);
      const t = k.t;
      return `Wyobrażamy sobie świat bez efektu ([[hipoteza zerowa]]): obie grupy mają ten sam rozkład (więc i tę samą medianę), więc dla pytania „powyżej czy nie powyżej” etykiety nic nie znaczą: każda z ${fmtInt(t.K)} sesji powyżej mediany mogła równie dobrze trafić do każdej grupy (zob. 7.1). Z ${fmtInt(t.N)} sesji ${fmtInt(t.K)} leży powyżej wspólnej mediany. Rozdzielamy te ${fmtInt(t.K)} sesji losowo między dwie grupy po ${fmtInt(t.n1)} sesji — to [[rozkład hipergeometryczny]] (zob. 3.4), losowanie bez zwracania. Słupki na dole pokazują szansę każdego wyniku. Najczęstszy jest wynik ${fmtNum(k.center)} (szansa ${fmtFixed(k.pm[Math.round(k.center)], 3)}), a nasz wynik ${fmtInt(t.up1)} ma szansę ${fmtFixed(k.pm[t.up1], 4)}.`;
    },
    why: 'Wszystkie możliwe podziały da się wyliczyć, więc to [[test dokładny]] — bez losowania. Ten sam rachunek „wszystkie tabele o tych samych sumach” wróci w lekcji 8.B12 jako test Fishera. Wynik leży w ogonie rozkładu; następny krok liczy, jak duży jest ten ogon.',
    formulas: (c) => {
      const t = nums(c.data).t;
      const pm = nums(c.data).pm;
      return [
        formula(term(`szansa ${fmtInt(t.up1)} sesji przed powyżej`, pm[t.up1], 4, 'wynik'), [
          term(`wybory ${fmtInt(t.up1)} z ${fmtInt(t.K)} sesji powyżej`, ways(t.K, t.up1), 0),
          '×',
          term(`wybory ${fmtInt(t.n1 - t.up1)} z ${fmtInt(t.N - t.K)} sesji nie powyżej`, ways(t.N - t.K, t.n1 - t.up1), 0),
          '/',
          term(`wybory ${fmtInt(t.n1)} z ${fmtInt(t.N)} sesji`, ways(t.N, t.n1), 0),
        ]),
      ];
    },
    emphasize: () => ['wynik', 'ogon'],
  },
  {
    id: 'p',
    stage: 'swiat',
    title: 'Wartość p',
    what: (c) => {
      const k = nums(c.data);
      const t = k.t;
      const sum = k.terms.map((e) => fmtFixed(e.p, 4)).join(' + ');
      return `Skrajne są tabele co najmniej tak daleko od środka jak nasza: ${fmtInt(t.up1)} lub więcej sesji „przed” powyżej mediany albo — lustrzanie — ${fmtInt(k.mirror)} lub mniej. Szansa co najmniej ${fmtInt(t.up1)} = ${sum} = ${fmtFixed(k.tail, 3)}. Rozkład jest symetryczny, więc drugi ogon ma tę samą szansę, a [[wartość p]] = 2 × ${fmtFixed(k.tail, 3)} = ${fmtP(c.result.pValue)}.`;
    },
    why: (c) => `Taka tabela albo skrajniejsza trafia się w ${fmtPct(c.result.pValue)} podziałów, czyli daleko od progu ${fmtPct(ALPHA)}: dane nie potwierdzają spadku mediany. To jeszcze nie znaczy, że mediana się nie zmieniła — o tym mówi krok „Odpowiedź”.`,
    formulas: (c) => {
      const k = nums(c.data);
      const t = k.t;
      return [
        formula(term(`szansa co najmniej ${fmtInt(t.up1)}`, k.tail, 3, 'ogon'), k.terms.flatMap((e, i) => (i === 0 ? [term(`szansa ${e.label}`, e.p, 4)] : ['+', term(`szansa ${e.label}`, e.p, 4)]))),
        formula(term('wartość p', c.result.pValue, 3, 'p'), ['2', '×', term(`szansa co najmniej ${fmtInt(t.up1)}`, k.tail, 3, 'ogon')]),
      ];
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: () => `Założenie (b) jest pełne: rachunek z kroku „świat bez efektu” jest dokładny tylko wtedy, gdy obie grupy mają ten sam rozkład. Sama równość median nie wystarcza, bo tabelę liczymy względem wspólnej mediany z próby, a ta chwieje się inaczej, gdy wartości jednej grupy są przy medianie gęsto, a drugiej rzadko — tak jest przy różnym rozrzucie. Wtedy liczba „przed powyżej” waha się bardziej, niż zakłada losowanie bez zwracania, i test alarmuje trochę za często. Mood myli się przy tym zwykle mniej niż Mann–Whitney (krok ${stepNo('rozrzut')}), ale ${fmtPct(ALPHA)} nie gwarantuje. Założenie (c) wraca w pułapce 2.`,
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny i dwa inne pytania',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const k = nums(c.data);
      return `Te same sesje, trzy pytania, trzy liczby. Test Mooda pyta o medianę: p = ${fmtP(c.result.pValue)}. [[test permutacyjny]] (zob. 8.B1) z miarą „różnica median” ${fmtInt(sim.values.length)} razy tasuje etykiety „przed/po” i za każdym razem liczy różnicę median po − przed; wyników co najmniej tak daleko od zera jak nasz (${fmtFixed(k.diff, 2)} s) było ${fmtInt(sim.extreme)}, więc p ≈ ${fmtP(sim.pValue)}. [[test Manna–Whitneya]] (zob. 8.B5) pyta, kto zwykle wygrywa w parze: p = ${fmtP(k.mw)}.`;
    },
    why: (c) => `Każdy test odpowiada na inne pytanie, więc liczby się rozchodzą. Test permutacyjny widzi, o ile przesuwa się mediana (p ≈ ${fmtP(c.sim?.pValue ?? NaN)}); Mood widzi z każdej sesji tylko jedną informację, „powyżej” albo „nie powyżej” (p = ${fmtP(c.result.pValue)}). Mann–Whitney ocenia jeszcze inne zdanie, więc nie jest tu ani lepszy, ani gorszy. Jak duża jest sama zmiana mediany — w następnym kroku.`,
    formulas: (c) => {
      const out = [diffFormula(c)];
      if (c.sim) out.push(formula(term('wartość p z symulacji', c.sim.pValue, 4, 'symulacja'), [term('skrajne wyniki plus jeden', c.sim.extreme + 1, 0), '/', term('wszystkie tasowania plus jeden', c.sim.values.length + 1, 0)]));
      return out;
    },
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const k = nums(c.data);
      const iv = c.sim?.interval;
      if (!iv) return 'Przedział jeszcze nie policzony.';
      return `Wartość p nie mówi, o ile spadła mediana. [[wielkość efektu|Wielkość efektu]] to różnica median po − przed = ${fmtFixed(k.medA, 2)} − ${fmtFixed(k.medB, 2)} = ${fmtFixed(k.diff, 2)} s. Niepewność daje [[bootstrap dwóch prób]] (zob. 8.B2): ${fmtInt(BOOT_RESAMPLES)} razy losujemy ze zwracaniem osobno sesje „przed” i „po” i liczymy różnicę median od nowa. Środkowe ${fmtPct(iv.level)} wyników leży ${ivRange(iv.lower, iv.upper)}.`;
    },
    why: (c) => {
      const iv = c.sim?.interval;
      return `${iv ? reachSentence(iv.upper, iv.lower) : ''} Raport powinien podać różnicę median z przedziałem, a nie samo „istotne” albo „nieistotne”.`.trim();
    },
    formulas: (c) => [diffFormula(c)],
    emphasize: () => ['wynik'],
  },
  {
    id: 'rozrzut',
    stage: 'efekt',
    title: 'Co dostajemy: mniejsza wrażliwość na różne rozrzuty',
    controls: ['swiat86'],
    what: (c) => {
      const on = c.env.params.swiat86 === true;
      const head = `${fmtInt(SPREAD_N[0])} sesji przed (odchylenie standardowe ${fmtInt(SPREAD_SD)} ms) i ${fmtInt(SPREAD_N[1])} sesji po (${fmtInt(SPREAD_SD * SPREAD_RATIO)} ms), czas klatki w obu grupach wokół ${fmtNum(SPREAD_CENTER, 1)} ms`;
      if (!on) return `Za utratę mocy test Mooda dostaje mniejszą wrażliwość na różne rozrzuty (nie pełną odporność). Włącz przełącznik „świat 8.B6” (zob. 8.B6): ${head}; mediany w obu grupach są równe, ale rozrzut grupy po jest ${fmtInt(SPREAD_RATIO)} razy większy. W takim świecie nic się nie zmieniło, więc każdy alarm jest fałszywy.`;
      const a = spreadAlarms(c.env.seed, () => c.env.rng(STREAM_SPREAD));
      return `Świat z lekcji 8.B6: ${head}; [[odchylenie standardowe]] jest różne, mediany równe. Nic się nie zmieniło, więc każdy alarm jest fałszywy. W ${fmtInt(SPREAD_WORLDS)} takich światach test mediany Mooda alarmuje w ${fmtPct(a.mood, 1)} przypadków, a [[test Manna–Whitneya]] w ${fmtPct(a.mw, 1)}.`;
    },
    why: `Mood patrzy tylko na „powyżej / nie powyżej mediany”, więc różny rozrzut zwodzi go dużo słabiej niż Manna–Whitneya, który przy nierównych grupach bierze sam różny rozrzut za różnicę (zob. 8.B6). Ale Mood też zakłada w świecie bez efektu ten sam rozkład obu grup: przy tak małej próbie test dokładny ma zapas (przy jednakowych rozkładach alarmuje rzadziej niż w ${fmtPct(ALPHA)} przypadków) i ten zapas zakrywa problem, a przy kilkuset sesjach w grupie i różnych rozrzutach Mood alarmuje wyraźnie częściej niż w ${fmtPct(ALPHA)} przypadków. Mood płaci też mocą: wyrzuca wszystko poza „powyżej / nie powyżej”, więc widzi mniej (zob. pułapka 1). Reguła karty: gdy pytanie dotyczy mediany, a grupy mogą mieć różne rozrzuty, najpewniejszy jest bootstrap różnicy median (8.B2) — daje też „o ile”; Mood to szybkie sprawdzenie „czy”.`,
    caption: (c) => (c.env.params.swiat86 === true ? `Odsetki fałszywych alarmów w światach bez zmiany (${fmtInt(SPREAD_N[0])} + ${fmtInt(SPREAD_N[1])} sesji): test Mooda alarmuje rzadziej niż Mann–Whitney; przy dużych grupach i on przekracza próg.` : 'Włącz przełącznik „świat 8.B6”, żeby zobaczyć alarmy obu testów w świecie bez zmiany.'),
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const k = nums(c.data);
      const iv = c.sim?.interval;
      const n = (m: number) => powerAlarms(c.env.seed, m, () => c.env.rng(STREAM_POWER));
      const small = k.t.n1;
      const big = POWER_N[POWER_N.length - 1];
      return `Przy ${fmtInt(k.t.N)} sesjach test mediany Mooda nie potwierdza spadku mediany: p = ${fmtP(c.result.pValue)}${iv ? `, a przedział różnicy median (${ivText(iv.lower, iv.upper)}) ${iv.upper >= -0.005 ? 'sięga zera' : 'nie sięga zera'}` : ''}. To odpowiedź „nie wiadomo”, a nie „mediana się nie zmieniła”. Gracz po zmianie „zwykle czeka krócej” (zob. 8.B5, p = ${fmtP(k.mw)}), ale o samej medianie ${fmtCount(k.t.N, 'sesja', 'sesje', 'sesji')} mówi${plural(k.t.N, '', 'ą', '')} za mało: przy takim rozrzucie test Mooda wykrywa prawdziwy spadek mediany o ${fmtPct(1 - POWER_DROP)} w ok. ${fmtPct(n(small).mood)} przypadków przy ${fmtInt(small)} + ${fmtInt(small)} sesjach i w ok. ${fmtPct(n(big).mood)} przy ${fmtInt(big)} + ${fmtInt(big)} (pułapka 1).`;
    },
    why: 'Wynik „nie wiadomo” też jest odpowiedzią i mówi, co dalej: zebrać kilkakrotnie więcej sesji albo zapytać o „o ile” (bootstrap różnicy median, zob. 8.B2), a nie tylko o „czy”.',
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
];

const params: ParamDef[] = [{ id: 'swiat86', label: 'świat 8.B6: różne rozrzuty', kind: 'toggle', default: false, help: 'Zamiast sesji z karty pokazuje świat, w którym mediany są równe, a rozrzuty różne.' }];

const nullHyper: DiscreteNull = {
  kind: 'discrete',
  name: () => `rozkład hipergeometryczny (${fmtCount(T0.N, 'sesja', 'sesje', 'sesji')}, ${fmtInt(T0.K)} powyżej)`,
  short: () => 'hipergeometryczny',
  axisTitle: 'sesje „przed” powyżej mediany',
  statLabel: 'przed powyżej',
  digits: 0,
  center: EXPECTED_UP,
  pmf: () => PM0.map((p, x) => ({ x, p })),
  extreme: (x, r) => PM0[x] <= PM0[r.statistic] * (1 + 1e-7),
};

function sceneAt(c: C): ActorSpec[] {
  if (c.stepId === 'rozrzut' && c.env.params.swiat86 === true) return ratesChart(spreadAlarms(c.env.seed, () => c.env.rng(STREAM_SPREAD)), ALPHA);
  return keyImage({ ...sceneOpts(c), join: c.reached('dane') && !c.reached('tabela') ? 1 : 0, line: c.reached('dane') ? 1 : 0, table: c.reached('tabela') ? 1 : 0 });
}

export default buildTestCard<Data>({
  id: '8.B7',
  title: 'Czy mediana ładowania naprawdę spadła?',
  cardName: 'mediana Mooda',
  level: 'dodatek',
  requires: [],
  defaultSeed: DEFAULT_SEED_B7,
  question: (c) => {
    const k = nums(c.data);
    return `Taras, mocny sprzęt, te same ładowania co w 8.B5: **${fmtInt(k.t.n1)} sesji przed** zmianą kompresji i **${fmtInt(k.t.n2)} sesji po**. Mediana spadła z **${fmtFixed(k.medB, 2)} s do ${fmtFixed(k.medA, 2)} s**. [[test Manna–Whitneya|Mann–Whitney]] odpowiedział na pytanie „czy gracz zwykle czeka krócej” (p = ${fmtP(k.mw)}). Producent pyta teraz wprost o liczbę z raportu: „czy **mediana** spadła?”. Jak sprawdzić testem samą medianę — i ile ten test potrafi zobaczyć przy ${fmtInt(k.t.N)} sesjach?`;
  },
  data: () => lessonData(),
  test: (d) => moodResult(d.before, d.after),
  card: {
    pytanie: 'mediana spadła?',
    dane: (c) => `${fmtInt(c.data.before.length)} + ${fmtInt(c.data.after.length)} sesji`,
    miara: (c) => `przed powyżej: ${fmtInt(c.result.statistic)}`,
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'p' },
    efekt: (c) => {
      const iv = c.sim?.interval;
      return iv ? `${fmtFixed(zero(nums(c.data).diff), 2)} (${fmtFixed(zero(iv.lower), 2)}…${fmtFixed(zero(iv.upper), 2)})` : '…';
    },
    symulacja: (c) => (c.sim ? `p ≈ ${fmtP(c.sim.pValue)} (mediany)` : '…'),
  },
  nullDist: nullHyper,
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationDraw(d.before, d.after, (a, b) => medianInPlace(b) - medianInPlace(a))),
    observed: (d) => medianDiff(d),
    axis: { domain: [-2, 2], title: 'różnica median (s)' },
    tails: 'two-sided',
    center: 0,
    interval: {
      resamples: BOOT_RESAMPLES,
      level: LEVEL,
      draw: drawPerData((d: Data) => bootstrapDiffDraw(d.before, d.after, medianInPlace)),
      estimate: (d) => medianDiff(d),
    },
    lead: 'Tasujemy etykiety „przed/po” i liczymy różnicę median od nowa — histogram rośnie wokół zera, a pionowa kreska to nasz wynik.',
  },
  assumptions: [
    { short: 'sesje niezależne', text: 'sesje są niezależne, a jednostką jest sesja (jedno ładowanie na sesję);' },
    { short: 'bez efektu: ten sam rozkład', text: `w świecie bez efektu obie grupy mają **ten sam rozkład** (nie tylko tę samą medianę); przy równych medianach i różnych rozrzutach Mood myli się mniej niż Mann–Whitney, ale ${fmtPct(ALPHA)} nie gwarantuje — przy większych próbach alarmuje za często;` },
    { short: 'bez remisów na medianie', text: 'żadna wartość nie leży dokładnie na wspólnej medianie albo reguła ich przydziału jest ustalona z góry (pułapka 2).' },
  ],
  steps,
  params,
  scene: sceneAt,
  caption: (c) => (c.reached('swiat') ? 'Górą — sesje i tabela 2 × 2; na dole — świat bez efektu: szanse każdej liczby sesji „przed” powyżej mediany.' : 'Dwa rzędy sesji na osi logarytmicznej: niebieski przed zmianą, pomarańczowy po.'),
  sandbox,
  traps,
  fixedTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
