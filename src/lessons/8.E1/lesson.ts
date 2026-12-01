/**
 * LEKCJA 8.E1 „Test chi-kwadrat zgodności” — karta testu na wspólnym szablonie
 * (src/engine/testCard, docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.E1.md.
 * Dane stałe (600 startów, 200 sesji Tunelu); od ziarna zależą tylko dni symulacji.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, chi2Null, formula, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { spawnChance } from '../../world';
import {
  ALPHA,
  CHI_MAX,
  MIN_EXPECTED,
  OFFLINE_DF3,
  OFFLINE_DF4,
  OFFLINE_WORLDS,
  RES_LIMIT,
  RESAMPLES,
  TUNNEL_FIT,
  TUNNEL_VARIANCE,
  ZONE_IDS,
  chiCritical,
  cohenW,
  contribsOf,
  drawDay,
  expectedOf,
  lessonData,
  residualsOf,
  testOf,
  total,
  tunnelTest,
  type Data,
} from './model';
import { CLIP_NAMES, ZONE_NAMES, fmtP4, fmtRes, keyImage, type KeyOptions } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

/** Liczby karty (dane stałe — liczone raz). */
export function nums(d: Data) {
  const r = testOf(d);
  const n = total(d.obs);
  const exp = expectedOf(d.obs, d.shares);
  const con = contribsOf(d.obs, exp);
  const res = residualsOf(d.obs, exp);
  const df = r.df ?? NaN;
  const spawn = ZONE_IDS.map((z) => spawnChance(z));
  const order = res.map((_, i) => i);
  const top = order.reduce((a, i) => (con[i] > con[a] ? i : a), 0);
  const over = [...order].sort((a, b) => res[b] - res[a])[0];
  const under = [...order].filter((i) => res[i] < 0).sort((a, b) => res[a] - res[b]).slice(0, 2);
  return { r, n, exp, con, res, df, spawn, top, over, under, w: cohenW(r.statistic, n), crit: chiCritical(df), minExp: Math.min(...exp) };
}
export const N = nums(lessonData());
const F = TUNNEL_FIT;
const T3 = tunnelTest(F, 1);
const T4 = tunnelTest(F, 0);
const NT = total(F.counts);
const ZONE_GEN = ['Holu', 'Galerii', 'Tarasu', 'Warsztatu', 'Areny'];
const OBS = lessonData().obs;
const gap = (i: number): number => Math.abs(OBS[i] - N.exp[i]);
const stopni = (df: number): string => fmtCountCase(df, 'stopniu', 'stopniach');
const share = (i: number): string => `${fmtInt(N.spawn[i].matching)} / ${fmtInt(N.spawn[i].all)}`;

// ───────────────────────────── scena ─────────────────────────────

function keyOpts(c: C): KeyOptions {
  const stat = c.reached('statystyka');
  return { board: c.stepId === 'parametry' ? 2 : 1, contrib: stat ? 1 : 0, res: c.reached('reszty') ? 1 : 0, flow: stat ? 1 : 0, thermo: stat && !c.reached('swiat') };
}
const scene = (c: C) => keyImage(c.data.obs, c.data.shares, F, keyOpts(c));

// ───────────────────────────── wzory ─────────────────────────────

const expFormula = (i: number): LiveFormula =>
  formula(term(`oczekiwane: ${ZONE_NAMES[i]}`, N.exp[i], 0, 'oczekiwane'), [term('wszystkie starty', N.n, 0), '×', term(`punkty w strefie ${ZONE_NAMES[i]}`, N.spawn[i].matching, 0), '/', term('wszystkie punkty', N.spawn[i].all, 0)]);

const contribFormula = (i: number): LiveFormula =>
  formula(term(`wkład: ${ZONE_NAMES[i]}`, N.con[i], 2, 'wklad'), [term('różnica', gap(i), 0), '×', term('różnica', gap(i), 0), '/', term('oczekiwane', N.exp[i], 0)]);

function chiFormula(): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  N.con.forEach((v, i) => {
    if (i > 0) expr.push('+');
    expr.push(term(`wkład: ${ZONE_NAMES[i]}`, v, 2, 'wklad'));
  });
  return formula(term('chi-kwadrat', N.r.statistic, 2, 'chi'), expr, 'Suma pięciu wkładów.');
}

const resFormula = (i: number): LiveFormula =>
  formula(term(`reszta: ${ZONE_NAMES[i]}`, N.res[i], 2, 'reszta'), [term('zaobserwowane − oczekiwane', OBS[i] - N.exp[i], 0), '/', term('√oczekiwane', Math.sqrt(N.exp[i]), 2)]);

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_MEAN = '8.E1-p-srednia';
const K = OBS.length;
const predictMean: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MEAN,
  title: 'Ile daje idealny generator?',
  prompt: `Wyobraź sobie idealny generator: ${fmtInt(N.n)} startów dziennie, udziały dokładnie jak w specyfikacji. Test zsumuje dla każdej strefy „(zaobserwowane − oczekiwane)² / oczekiwane” — to [[statystyka chi-kwadrat]] (zob. 4.19). **Ile wyniesie ta suma średnio po wielu takich dniach?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: fmtInt(0) },
      { id: 'b', text: fmtInt(K - 1) },
      { id: 'c', text: fmtInt(Math.floor(N.r.statistic)) },
    ],
  },
  hints: [
    'Czy idealny generator daje w każdej strefie dokładnie oczekiwaną liczbę startów?',
    'Każdy wkład jest kwadratem, więc nie bywa ujemny — losowe odchylenia się nie znoszą.',
    `Wkład strefy wynosi średnio 1 − jej udział; po pięciu strefach: ${fmtInt(K)} − 1 = ${fmtInt(K - 1)}.`,
  ],
  explanation: `Losowanie zawsze odchyla liczby od oczekiwanych, a kwadraty się nie znoszą. Średnia chi-kwadrat w świecie zgodnym ze specyfikacją to liczba stref − 1, czyli liczba [[stopnie swobody|stopni swobody]] (tu ${fmtInt(K - 1)}).`,
  reveal: (answer) => {
    const truthText = fmtInt(K - 1);
    if (answer === 'b') return { truthText, verdict: 'trafione', comment: 'Tak: nawet idealny generator daje średnio tyle, ile stopni swobody. Test pyta, czy nasza suma jest wyraźnie większa.' };
    if (answer === 'a') return { truthText, verdict: 'daleko', comment: 'Zero wyszłoby tylko wtedy, gdyby każda strefa dostała dokładnie oczekiwaną liczbę startów. Losowanie zawsze trochę odchyla liczby, a kwadraty odchyleń się sumują.' };
    return { truthText, verdict: 'daleko', comment: 'Za dużo: takie sumy zdarzają się przy idealnym generatorze rzadko. Średnio wychodzi liczba stref − 1.' };
  },
  samples: { correct: 'b', wrong: 'a' },
};

export const PREDICT_DF = '8.E1-p-stopnie';
const predictDf: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_DF,
  title: 'Ile stopni swobody?',
  prompt: `Tunel: ${fmtInt(NT)} sesji w ${fmtInt(F.counts.length)} kategoriach (${fmtList(CLIP_NAMES.map((n) => `„${n}”`))} przycięć). Oczekiwane liczymy z [[rozkład poissona|rozkładu Poissona]], którego średnią wzięliśmy z tych samych ${fmtInt(NT)} sesji. **Ile stopni swobody ma test?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'a', text: fmtInt(F.counts.length - 1) },
      { id: 'b', text: fmtInt(F.counts.length - 2) },
      { id: 'c', text: fmtInt(F.counts.length) },
    ],
  },
  hints: [
    'Ile liczebności może się zmieniać swobodnie, gdy ich suma jest ustalona?',
    'Średnia policzona z tych samych sesji też wiąże liczby: dopasowuje krzywą do danych.',
    `kategorie − 1 − parametry z danych = ${fmtInt(F.counts.length)} − 1 − 1 = ${fmtInt(F.counts.length - 2)}`,
  ],
  explanation: 'Suma zabiera jeden stopień, a każdy parametr policzony z tych samych danych — kolejny.',
  reveal: (answer) => {
    const truthText = fmtInt(T3.df ?? NaN);
    if (answer === 'b') return { truthText, verdict: 'trafione', comment: `Tak: ${fmtInt(F.counts.length)} − 1 − 1. Średnia z tych samych sesji przybliża oczekiwane do zaobserwowanych, więc zabiera stopień.` };
    if (answer === 'a') return { truthText, verdict: 'daleko', comment: 'To liczba kategorii − 1, jak przy udziałach ze specyfikacji. Tu średnią policzyliśmy z tych samych danych — to zabiera jeszcze jeden stopień.' };
    return { truthText, verdict: 'daleko', comment: 'Stopni nie może być tyle, ile kategorii: suma liczebności jest ustalona, a średnia z danych wiąże je jeszcze bardziej.' };
  },
  samples: { correct: 'b', wrong: 'a' },
};

// ───────────────────────────── kroki ─────────────────────────────

const zoneList = (): string => fmtList(ZONE_NAMES.map((z, i) => `${z} ${fmtInt(OBS[i])}`));
const expList = (): string => N.exp.map((e) => fmtInt(e)).join(' / ');
const tarasPct = (): string => fmtPct(OBS[2] / N.n, 1);
const specPct = (): string => fmtPct(N.exp[2] / N.n, 1);
const ppDiff = (): string => fmtFixed((OBS[2] / N.n - N.exp[2] / N.n) * 100, 1);

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: () =>
      `Start awatara losuje jeden z ${fmtCountCase(N.spawn[0].all, 'punktu', 'punktów')} startu: ${ZONE_NAMES[0]} ma ${fmtCount(N.spawn[0].matching, 'punkt', 'punkty', 'punktów')}, każda z pozostałych stref po ${fmtInt(N.spawn[1].matching)} (Tunel żadnego). Po zmianie kodu losowania log ma ${fmtInt(N.n)} startów: ${zoneList()} (pomarańczowe słupki). Obrysy to liczby, których oczekuje specyfikacja: ${expList()} — skąd się biorą, pokaże krok 2. Liczebności stref „pływają” razem jak w [[rozkład wielomianowy|rozkładzie wielomianowym]] (zob. 3.7): suma jest stała, więc nadmiar w jednej strefie to niedobór w innych.`,
    why: 'Pytamy o wszystkie strefy naraz i odpowiadamy jedną liczbą. Pięć osobnych testów (po jednym na strefę) to pięć szans na przypadkowy alarm, a do tego pomijają one, że strefy łączy wspólna suma.',
    formulas: () => [formula(term('odsetek startów: Taras', OBS[2] / N.n, 3), [term('starty na Tarasie', OBS[2], 0), '/', term('wszystkie starty', N.n, 0)])],
  },
  {
    id: 'oczekiwane',
    stage: 'miara',
    title: 'Oczekiwane z teorii, nie z danych',
    predict: predictMean,
    what: () =>
      `[[liczebność oczekiwana|Liczebność oczekiwana]] (expected count, zob. 8.B11) bierze się ze specyfikacji, nie z danych: oczekiwane = wszystkie × zakładany udział. ${ZONE_NAMES[0]} ma ${share(0)} punktów: ${fmtInt(N.n)} × ${share(0)} = ${fmtInt(N.exp[0])}; każda inna strefa ${share(1)}: ${fmtInt(N.n)} × ${share(1)} = ${fmtInt(N.exp[1])}. Obrysy na scenie mają te wysokości. Taras ma ${fmtInt(OBS[2])} − ${fmtInt(N.exp[2])} = ${fmtInt(OBS[2] - N.exp[2])} startów ponad oczekiwane, Arena ${fmtInt(OBS[4])} − ${fmtInt(N.exp[4])} = ${fmtInt(OBS[4] - N.exp[4])}.`,
    why: `Nawet idealny generator nie daje dokładnie ${expList()} — losowanie zawsze trochę odchyla liczby (zob. 4.19). Test zmierzy, czy odchylenia są większe niż zwykle. Dlatego udziały muszą przyjść z zewnątrz: wzięte z tych samych danych dałyby oczekiwane równe zaobserwowanym.`,
    formulas: () => [expFormula(0), expFormula(1)],
    emphasize: () => ['oczekiwane'],
  },
  {
    id: 'statystyka',
    stage: 'miara',
    title: 'Statystyka: suma wkładów',
    what: () =>
      `Dla każdej strefy liczymy wkład = (zaobserwowane − oczekiwane)² / oczekiwane: ${ZONE_NAMES.map((z, i) => `${z} ${fmtInt(gap(i))} × ${fmtInt(gap(i))} / ${fmtInt(N.exp[i])} = ${fmtFixed(N.con[i], 2)}`).join('; ')}. Suma wkładów to [[statystyka chi-kwadrat zgodności]] (zob. 5.23): ${N.con.map((v) => fmtFixed(v, 2)).join(' + ')} = ${fmtFixed(N.r.statistic, 2)}. Cały rachunek z odczytem wartości p to [[test chi-kwadrat zgodności]] (chi-squared goodness-of-fit test): sprawdza, czy liczebności w kategoriach pasują do udziałów zakładanych z góry.`,
    why: () =>
      `Dzielenie przez oczekiwane mierzy odchylenie względem tego, czego się spodziewamy: ${fmtInt(gap(0))} startów za dużo przy oczekiwanych ${fmtInt(N.exp[0])} waży mniej niż ${fmtInt(gap(2))} przy ${fmtInt(N.exp[2])}. ${ZONE_NAMES[N.top]} daje ${fmtFixed(N.con[N.top], 2)} / ${fmtFixed(N.r.statistic, 2)} = ${fmtPct(N.con[N.top] / N.r.statistic)} sumy — test „widzi” go najmocniej.`,
    formulas: () => [contribFormula(2), chiFormula()],
    animate: {
      duration: 3,
      lead: 'Wkłady pięciu stref spływają do termometru i składają się w jedną liczbę.',
      frame: (_prev, next, t) => keyImage(next.data.obs, next.data.shares, F, { ...keyOpts(next), contrib: t, flow: t, thermo: true }),
    },
    emphasize: () => ['wklad', 'chi'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez efektu i wartość p',
    what: () =>
      `Gdyby kod losował zgodnie ze specyfikacją ([[hipoteza zerowa]]), chi-kwadrat skakałoby według [[rozkład chi-kwadrat|rozkładu chi-kwadrat]] (zob. 3.16) o ${fmtInt(K)} − 1 = ${fmtInt(N.df)} [[stopnie swobody|stopniach swobody]]: z ${fmtCountCase(K, 'liczby', 'liczb')}, które muszą dać razem ${fmtInt(N.n)}, swobodnie zmieniają się tylko ${fmtInt(N.df)}. Granica ${fmtPct(ALPHA)} wynosi ${fmtFixed(N.crit, 2)}; nasze ${fmtFixed(N.r.statistic, 2)} leży za nią. [[wartość p|Wartość p]] = pole pod krzywą za wynikiem = ${fmtP4(N.r.pValue)}. Krzywa to przybliżenie: działa, gdy każde oczekiwane wynosi co najmniej ${fmtInt(MIN_EXPECTED)} (tu najmniejsze ${fmtInt(N.minExp)}). Przy mniejszych liczbach p liczy się z symulacji.`,
    why: 'Wartość p mówi, jak często generator zgodny ze specyfikacją dawałby chi-kwadrat co najmniej tak duże jak nasze. Krzywa to skrót; definicją jest symulacja dni zgodnych ze specyfikacją — następny krok.',
    formulas: () => [
      formula(term('stopnie swobody', N.df, 0), [term('kategorie', K, 0), '−', term('suma ustalona', 1, 0)]),
      formula(term('wartość p', N.r.pValue, 4, 'p'), [term(`pole rozkładu chi-kwadrat za ${fmtFixed(N.r.statistic, 2)}`, N.r.pValue, 4, 'ogon')]),
    ],
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      let sum = 0;
      for (const v of sim.values) sum += v;
      const n = sim.values.length;
      const head = `Symulujemy ${fmtInt(n)} dni po ${fmtInt(N.n)} startów zgodnie ze specyfikacją (każdy start trafia do Holu z szansą ${share(0)}, do każdej innej strefy z szansą ${share(1)}) i dla każdego dnia liczymy chi-kwadrat. Histogram kładzie się na krzywą; średnia chi-kwadrat z symulacji w tym losowaniu: ${fmtFixed(sum / n, 2)} (krzywa: ${fmtInt(N.df)}).`;
      return sim.extreme === 0
        ? `${head} Żaden dzień nie doszedł do ${fmtFixed(N.r.statistic, 2)}, więc p z symulacji wynosi najwyżej 1 / ${fmtInt(n + 1)} = ${fmtP4(1 / (n + 1))}; krzywa daje ${fmtP4(N.r.pValue)}.`
        : `${head} Dni z chi-kwadrat co najmniej ${fmtFixed(N.r.statistic, 2)}: ${fmtInt(sim.extreme)}, więc p z symulacji ≈ ${fmtInt(sim.extreme + 1)} / ${fmtInt(n + 1)} = ${fmtP4(sim.pValue)} (krzywa: ${fmtP4(N.r.pValue)}).`;
    },
    why: `Symulacja nie potrzebuje wzoru na rozkład — to wprost definicja wartości p. Zgodność z krzywą pokazuje, że przy oczekiwanych rzędu ${fmtInt(N.minExp)} krzywa jest dobrym skrótem; przy oczekiwanych poniżej ${fmtInt(MIN_EXPECTED)} zostaje symulacja.`,
  },
  {
    id: 'reszty',
    stage: 'efekt',
    title: 'Gdzie niezgodność i jak duża',
    what: () => {
      const one = (i: number): string => `${ZONE_NAMES[i]} ${fmtInt(OBS[i] - N.exp[i])} / ${fmtFixed(Math.sqrt(N.exp[i]), 2)} = ${fmtRes(N.res[i])}`;
      return `Chi-kwadrat mówi, że niezgodność jest, ale nie mówi gdzie. Pokazuje to reszta kategorii (Pearson residual) = (zaobserwowane − oczekiwane) / √oczekiwane: ${ZONE_NAMES.map((_, i) => one(i)).join('; ')}. Przy generatorze zgodnym ze specyfikacją reszta zachowuje się mniej więcej jak [[wynik z]] i zwykle mieści się między ${fmtSigned(-RES_LIMIT)} a ${fmtSigned(RES_LIMIT)}. Nadmiar w strefie ${ZONE_NAMES[N.over]} (${fmtRes(N.res[N.over])}) bierze się z niedoboru w strefach ${fmtList(N.under.map((i) => `${ZONE_NAMES[i]} (${fmtRes(N.res[i])})`))} — suma startów jest stała. Wielkość niezgodności mierzy [[w cohena|w Cohena]] (Cohen's w), niezależne od liczby danych: w = √(chi-kwadrat / wszystkie), ${fmtFixed(N.r.statistic, 2)} / ${fmtInt(N.n)} = ${fmtFixed(N.r.statistic / N.n, 4)}, w = √${fmtFixed(N.r.statistic / N.n, 4)} = ${fmtFixed(N.w, 2)}. W odsetkach: Taras dostaje ${fmtInt(OBS[2])} / ${fmtInt(N.n)} = ${tarasPct()} startów zamiast ${specPct()}, czyli o ${ppDiff()} [[punkt procentowy|punktu procentowego]] więcej.`;
    },
    why: `Do raportu zdanie „Taras +${ppDiff()} punktu procentowego” mówi więcej niż p. Przy dziesięciokrotnie większym logu i tych samych odsetkach p spadłoby prawie do zera, a w zostałoby takie samo.`,
    formulas: () => [
      resFormula(2),
      formula(term('chi-kwadrat / wszystkie', N.r.statistic / N.n, 4), [term('chi-kwadrat', N.r.statistic, 2, 'chi'), '/', term('wszystkie starty', N.n, 0)]),
      formula(term('w Cohena', N.w, 2, 'efekt'), ['√', term('chi-kwadrat / wszystkie', N.r.statistic / N.n, 4)]),
    ],
    emphasize: () => ['reszta'],
  },
  {
    id: 'parametry',
    stage: 'zalozenia',
    title: 'Gdy oczekiwane liczymy z danych',
    predict: predictDf,
    what: () => {
      const k = F.counts.length;
      const shownExp = F.probs.map((p, i) => `${fmtInt(NT)} × ${fmtFixed(p, 4)} = ${fmtFixed(F.exp[i], 1)}`);
      return `Plansza 2: ten sam test sprawdza model. Przycięcia w ${fmtInt(NT)} sesjach Tunelu: ${F.counts.map((c) => fmtInt(c)).join(' / ')} sesji z ${fmtList(F.counts.map((_, i) => fmtInt(i)))} przycięciami (więcej nie było). Czy pasują do [[rozkład poissona|rozkładu Poissona]] (zob. 3.5)? Średnią bierzemy z tych samych sesji: ${F.counts.slice(1).map((c, i) => `${fmtInt(i + 1)} × ${fmtInt(c)}`).join(' + ')} = ${fmtInt(F.lambda * NT)} przycięć, ${fmtInt(F.lambda * NT)} / ${fmtInt(NT)} = ${fmtNum(F.lambda)}. Oczekiwane z Poissona(${fmtNum(F.lambda)}): ${shownExp.slice(0, k - 1).join('; ')}; „${CLIP_NAMES[k - 1]}” (cały ogon): ${shownExp[k - 1]}. Wkłady: ${contribsOf(F.counts, F.exp).map((v) => fmtFixed(v, 3)).join(' + ')} = ${fmtFixed(T3.statistic, 2)}. Każdy parametr dopasowany do danych przybliża oczekiwane do zaobserwowanych i zabiera jeden stopień: stopnie swobody = kategorie − 1 − parametry = ${fmtInt(k)} − 1 − 1 = ${fmtInt(T3.df ?? NaN)}, więc p = ${fmtFixed(T3.pValue, 3)} (z ${fmtCountCase(T4.df ?? NaN, 'stopniem', 'stopniami')} wyszłoby ${fmtFixed(T4.pValue, 3)}). Wariancja przycięć ${fmtFixed(TUNNEL_VARIANCE, 2)} jest większa niż średnia ${fmtFixed(F.lambda, 2)} ([[nadmierna zmienność]]): zero i ${fmtInt(k - 1)} przycięcia zdarzają się częściej, niż daje Poisson — część sesji ma przycięcia seriami.`;
    },
    why: `Średnia z tych samych sesji sama dopasowuje krzywą do danych, więc chi-kwadrat zwykle wychodzi mniejsze niż przy parametrze danym z góry. W świecie prawdziwego Poissona ${fmtInt(T3.df ?? NaN)} stopnie dają ok. ${fmtPct(OFFLINE_DF3, 1)} alarmów, a ${fmtInt(T4.df ?? NaN)} stopnie tylko ok. ${fmtPct(OFFLINE_DF4, 1)} (${fmtInt(OFFLINE_WORLDS)} światów offline) — test ze złymi stopniami jest zbyt ostrożny i traci moc.`,
    formulas: () => [
      formula(term('średnia przycięć', F.lambda, 2), [term('wszystkie przycięcia', F.lambda * NT, 0), '/', term('sesje', NT, 0)]),
      formula(term('stopnie swobody', T3.df ?? NaN, 0, 'lambda'), [term('kategorie', F.counts.length, 0), '−', term('suma ustalona', 1, 0), '−', term('parametry z danych', 1, 0)]),
      formula(term(`wartość p przy ${stopni(T3.df ?? NaN)}`, T3.pValue, 3, 'p'), [term(`pole za ${fmtFixed(T3.statistic, 2)}`, T3.pValue, 3)]),
    ],
    emphasize: () => ['lambda'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: () =>
      `Karta: ${ASSUMPTIONS.map((a, i) => `(${'abcd'[i]}) ${a.text}`).join(' ')} Odpowiedź: nowy kod losowania nie zgadza się ze specyfikacją — chi-kwadrat = ${fmtFixed(N.r.statistic, 2)} przy ${stopni(N.df)} swobody, p = ${fmtP4(N.r.pValue)}, w = ${fmtFixed(N.w, 2)}. Taras dostaje ${tarasPct()} startów zamiast ${specPct()}, kosztem ${fmtList(N.under.map((i) => ZONE_GEN[i]))}; do sprawdzenia w kodzie: mapowanie indeksów punktów startu. Przycięcia w Tunelu nie pasują do rozkładu Poissona: chi-kwadrat = ${fmtFixed(T3.statistic, 2)} przy ${stopni(T3.df ?? NaN)} swobody, p = ${fmtFixed(T3.pValue, 3)}. Zero i ${fmtInt(F.counts.length - 1)} przycięcia zdarzają się za często (wariancja ${fmtFixed(TUNNEL_VARIANCE, 2)} > średnia ${fmtFixed(F.lambda, 2)}), więc część sesji ma przycięcia seriami. Ten sam test sprawdza reprezentatywność próby (zob. 5.23): skład sprzętu w próbie kontra w całości, a także równomierność generatora (zob. 4.19).`,
    why: 'Wartość p mówi „to nie przypadek”, reszty — gdzie, a w i punkty procentowe — jak bardzo. Tunel przypomina, że parametr policzony z tych samych danych kosztuje stopień swobody.',
    emphasize: () => ['reszta'],
  },
];

const ASSUMPTIONS = [
  { short: 'starty niezależne', text: 'losowania niezależne — każdy start to osobne losowanie (zadanie 3 i pułapka 2 pokazują, co daje powielanie);' },
  { short: 'udziały z góry', text: 'udziały zakładane z góry (ze specyfikacji, z całości, z modelu), nie z tych samych danych;' },
  { short: `oczekiwane co najmniej ${fmtInt(MIN_EXPECTED)}`, text: `każde oczekiwane wynosi co najmniej ${fmtInt(MIN_EXPECTED)}, inaczej p z symulacji;` },
  { short: 'parametry z danych odejmują stopnie', text: 'każdy parametr policzony z tych samych danych odejmuje jeden stopień swobody.' },
];

export default buildTestCard<Data>({
  id: '8.E1',
  title: 'Taras dostaje za dużo startów — usterka losowania czy przypadek?',
  cardName: 'chi-kwadrat zgodności',
  level: 'rdzeń',
  requires: ['1.12'],
  defaultSeed: 1,
  question: () =>
    `Start awatara losuje jeden z ${fmtCountCase(N.spawn[0].all, 'punktu', 'punktów')} startu: ${fmtInt(N.spawn[0].matching)} w Holu i po ${fmtInt(N.spawn[1].matching)} w Galerii, na Tarasie, w Warsztacie i w Arenie — więc Hol powinien dostawać ${share(0)} startów, każda inna strefa ${share(1)}. Po zmianie kodu losowania ${fmtInt(N.n)} startów rozłożyło się tak: **${zoneList()}**. Taras ma ${fmtInt(OBS[2] - N.exp[2])} startów ponad oczekiwane ${fmtInt(N.exp[2])}. Czy nowy kod losuje zgodnie ze specyfikacją? A drugi raz to samo pytanie: czy liczba przycięć w sesji Tunelu pasuje do rozkładu Poissona?`,
  data: () => lessonData(),
  test: testOf,
  card: {
    pytanie: () => `Hol ${N.spawn[0].matching}/${N.spawn[0].all}, reszta ${N.spawn[1].matching}/${N.spawn[1].all}?`,
    dane: () => `${fmtInt(N.n)} startów, ${fmtCount(K, 'strefa', 'strefy', 'stref')}`,
    miara: (c) => `chi² = ${fmtFixed(c.result.statistic, 2)}`,
    p: (c) => `p = ${fmtP4(c.result.pValue)}`,
    efekt: { value: () => `w = ${fmtFixed(N.w, 2)}`, at: 'reszty' },
    symulacja: (c) => (!c.sim ? '…' : c.sim.extreme === 0 ? `p ≤ ${fmtP4(c.sim.pValue)}` : `p ≈ ${fmtP4(c.sim.pValue)}`),
  },
  nullDist: chi2Null({ domain: () => [0, CHI_MAX], axisTitle: 'chi-kwadrat' }),
  simulation: {
    kind: 'permutation',
    name: 'dni zgodne ze specyfikacją',
    resamples: RESAMPLES,
    draw: drawDay,
    axis: 'null',
    tails: 'greater',
    unit: ['dzień', 'dni', 'dni'],
    lead: `Losujemy dzień po dniu ${fmtInt(N.n)} startów zgodnie ze specyfikacją — histogram chi-kwadrat rośnie na tle krzywej.`,
  },
  assumptions: ASSUMPTIONS,
  steps,
  scene,
  caption: (c) =>
    c.stepId === 'parametry'
      ? 'Plansza 2: przycięcia w Tunelu (słupki) i Poisson ze średnią z danych (obrysy); kafle — stopnie swobody. Dół: świat bez efektu części 1.'
      : c.reached('reszty')
        ? 'Nad słupkami: liczba startów, wkład i reszta (nadmiar pomarańczowy, niedobór niebieski). Dół: świat bez efektu.'
        : c.reached('swiat')
          ? 'Góra: starty i oczekiwane z wkładami. Dół: rozkład chi-kwadrat — świat bez efektu.'
          : c.reached('statystyka')
            ? `Nad słupkami: liczba startów i wkład. Dół: termometr — suma wkładów i granica ${fmtPct(ALPHA)}.`
            : 'Pomarańczowe słupki — starty w logu, obrysy — oczekiwane ze specyfikacji.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
