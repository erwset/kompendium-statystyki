/**
 * LEKCJA 8.G7 „Test Chowa” — karta testu na wspólnym szablonie (src/engine/testCard, docs/KARTA-TESTU.md).
 * Specyfikacja: docs/specs/8.G7.md. Ten plik: dane, test, kroki karty i wiersze nakładki; kluczowy obraz — scene.ts.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { LiveFormula, PredictTask } from '../../engine/types';
import { chowTest } from '../../stats/htest';
import { ALPHA, BREAK, BUILDS, N, N_AFTER, N_BEFORE, PARAMS, RESAMPLES, critF, fitsOf, lessonData, permutationF, valueAt, type Data, type Line } from './model';
import { EFFECT_AT, gainFrame, keyImage, tReadout } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

export const EFFECT_LOW = 10;
const SHOWN_SESSIONS = [0, 1, N - 1];

const coef = (l: Line): string => `${fmtFixed(l.a, 2)} + ${fmtFixed(l.b, 3)} × gracze`;
const plural = (n: number): string => fmtCount(n, 'dodatkowa liczba', 'dodatkowe liczby', 'dodatkowych liczb');

/** Liczby kroków tak, jak je pokazujemy: sumy reszt z wyniku testu, proste z dopasowania (3 miejsca przy sumach i F w składnikach). */
export function nums(c: C) {
  const r = c.result;
  const f = fitsOf(c.data);
  const rssP = stepOf(r, 'rssPooled');
  const r1 = stepOf(r, 'rssBefore');
  const r2 = stepOf(r, 'rssAfter');
  const two = r1 + r2;
  const gain = rssP - two;
  const df2 = r.df2 ?? NaN;
  const gainPer = gain / PARAMS;
  const noise = two / df2;
  const before = (x: number): number => valueAt(f.before, x);
  const after = (x: number): number => valueAt(f.after, x);
  return {
    f, rssP, r1, r2, two, gain, df2, gainPer, noise, F: r.statistic, p: r.pValue,
    before, after, d10: after(EFFECT_LOW) - before(EFFECT_LOW), d40: after(EFFECT_AT) - before(EFFECT_AT),
    cross: (f.after.a - f.before.a) / (f.before.b - f.after.b), dIntercept: f.after.a - f.before.a, dSlope: f.after.b - f.before.b,
  };
}

function residualFormulas(c: C): LiveFormula[] {
  const { f, rssP } = nums(c);
  const res = (i: number): number => c.data.y[i] - valueAt(f.pooled, c.data.x[i]);
  const one = (i: number): LiveFormula =>
    formula(term(`reszta sesji ${i + 1}`, res(i), 3, 'reszta'), [term(`czas klatki sesji ${i + 1}`, c.data.y[i], 1), '−', term(`wartość z prostej przy ${fmtInt(c.data.x[i])} graczach`, valueAt(f.pooled, c.data.x[i]), 3, 'jedna')]);
  const [i1, i2, i3] = SHOWN_SESSIONS;
  return [
    one(i1),
    formula(term('suma kwadratów reszt', rssP, 3, 'jedna'), [term(`reszta sesji ${i1 + 1} do kwadratu`, res(i1) ** 2, 3, 'reszta'), '+', term(`reszta sesji ${i2 + 1} do kwadratu`, res(i2) ** 2, 3, 'reszta'), '+ … +', term(`reszta sesji ${i3 + 1} do kwadratu`, res(i3) ** 2, 3, 'reszta')], `Dodajemy kwadraty wszystkich ${fmtInt(N)} reszt; pokazane są trzy z nich.`),
  ];
}

function fFormulas(c: C): LiveFormula[] {
  const { rssP, r1, r2, two, gain, gainPer, noise, df2, F } = nums(c);
  const gainTerm = term('zysk dwóch prostych', gain, 3, 'zysk');
  const gainPerTerm = term('zysk na jedną dodatkową liczbę', gainPer, 3, 'zysk');
  const noiseTerm = term('szum na jedną swobodną sesję', noise, 3, 'dwie');
  return [
    formula(gainTerm, [term('suma reszt jednej prostej', rssP, 3, 'jedna'), '−', term('suma reszt przed', r1, 3, 'przed'), '−', term('suma reszt po', r2, 3, 'po')]),
    formula(gainPerTerm, [gainTerm, '/', term('liczba dodatkowych liczb', PARAMS, 0)]),
    formula(noiseTerm, [term('suma reszt dwóch prostych', two, 3, 'dwie'), '/', term(`(liczba sesji − ${fmtInt(2 * PARAMS)})`, df2, 0)]),
    formula(term('F', F, 2, 'F'), [gainPerTerm, '/', noiseTerm], 'Bez zmiany oba składniki byłyby podobne, więc F wychodziłoby koło 1.'),
  ];
}

function effectFormulas(c: C): LiveFormula[] {
  const n = nums(c);
  const at = (x: number, tag: string): LiveFormula =>
    formula(term(`różnica przy ${fmtInt(x)} graczach`, n.after(x) - n.before(x), 3, tag), [term(`przewidywanie po przy ${fmtInt(x)} graczach`, n.after(x), 3), '−', term(`przewidywanie przed przy ${fmtInt(x)} graczach`, n.before(x), 3)]);
  return [at(EFFECT_LOW, 'roznica-niska'), at(EFFECT_AT, 'roznica')];
}

/** Zdanie o różnicy p z tasowań i ze wzoru (oba są przybliżeniami świata bez zmiany). */
function simGap(pSim: number, pF: number): string {
  const ratio = pSim / pF;
  const both = pSim < ALPHA && pF < ALPHA ? ` Wniosek ten sam: oba p są poniżej ${fmtPct(ALPHA)}.` : '';
  const how = ratio >= 1.5 ? `Tasowanie dało p ok. ${krotnie(ratio, 0)} większe niż wzór. ` : ratio <= 1 / 1.5 ? `Tasowanie dało p ok. ${krotnie(1 / ratio, 0)} mniejsze niż wzór. ` : '';
  if (how === '') return '';
  return ` ${how}Oba są przybliżeniami świata bez zmiany: wzór zakłada szum o rozkładzie normalnym i liczy dla dowolnych ${fmtInt(N)} sesji, a tasowanie trzyma te konkretne ${fmtInt(N)} par (gracze, czas klatki). Przy ${fmtCountCase(N, 'sesji', 'sesjach')} mogą się tak różnić.${both}`;
}

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

export const PREDICT_TWO = '8.G7-p-dwie';

const predictTwo: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_TWO,
  title: 'Czy dwie proste mogą pasować gorzej?',
  prompt: 'Dopasowujemy te same sesje dwoma osobnymi prostymi (przed i po) zamiast jedną wspólną. Czy suma kwadratów reszt dwóch prostych może wyjść **większa** niż jednej?',
  input: {
    type: 'choice',
    options: [
      { id: 'nie', text: 'nie, nigdy' },
      { id: 'bez-zmiany', text: 'tak, jeśli zmiany nie było' },
      { id: 'szum', text: 'tak, jeśli szum jest duży' },
    ],
  },
  hints: [
    'Pomyśl, co mogą zrobić dwie proste, gdy wspólna prosta jest najlepsza.',
    'Każda z dwóch prostych może być identyczna ze wspólną.',
    'Dwie proste mają więcej swobody niż jedna, więc przynajmniej powtórzą wspólną; suma kwadratów reszt nie może wzrosnąć.',
  ],
  explanation: 'Dwie proste zawierają jedną jako przypadek szczególny, więc ich suma kwadratów reszt nie jest nigdy większa. Zysk jest więc zawsze nieujemny; liczy się dopiero, czy jest większy niż daje przypadek.',
  reveal: (answer, state) => {
    const f = fitsOf((state as { data: Data }).data);
    const ok = answer === 'nie';
    const shown = `${fmtFixed(f.pooled.rss, 3)} → ${fmtFixed(f.two, 3)}`;
    return {
      truthText: `nie; tu suma reszt spadła: ${shown}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok
        ? 'Zysk jest zawsze nieujemny, nawet gdy zmiany nie było: dwie proste dopasują się do szumu. Dlatego pytamy, czy zysk jest większy, niż daje przypadek.'
        : 'Nawet gdy zmiany nie ma albo szum jest duży, dwie proste nie wypadają gorzej, bo mogą powtórzyć wspólną. Zysk bywa wtedy mały, ale nie jest ujemny; test pyta, czy jest większy, niż daje przypadek.',
    };
  },
  samples: { correct: 'nie', wrong: 'bez-zmiany' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const t = tReadout(c.data);
      return `Sesje Areny w kolejności czasu: ${fmtInt(N_BEFORE)} z buildem ${BUILDS[0]} (niebieskie) i ${fmtInt(N_AFTER)} z buildem ${BUILDS[1]} (pomarańczowe). Na osi poziomej jest liczba graczy w sesji, na pionowej średni czas klatki sesji. Test średnich ([[test t Welcha]]) daje szary odczyt: średnie ${fmtFixed(t.meanBefore, 2)} i ${fmtFixed(t.meanAfter, 2)} ms, p = ${fmtFixed(t.p, 2)}, czyli „nic się nie zmieniło”.`;
    },
    why: 'Test średnich pyta o jedną liczbę: czy średni czas klatki się zmienił. Zmiana mogła dotyczyć zależności od liczby graczy: przy małej liczbie graczy w górę, przy dużej w dół, a średnia z obu zostaje na miejscu.',
    formulas: (c) => {
      const t = tReadout(c.data);
      return [formula(term('różnica średnich', t.meanAfter - t.meanBefore, 3, 'srednia1'), [term('średnia po', t.meanAfter, 3, 'srednia1'), '−', term('średnia przed', t.meanBefore, 3, 'srednia0')], 'Różnica jest prawie zerowa, więc test średnich niczego nie widzi.')];
    },
    emphasize: () => ['srednia0', 'srednia1'],
  },
  {
    id: 'jedna-prosta',
    stage: 'miara',
    title: 'Model „nic się nie zmieniło”: jedna prosta',
    what: (c) => {
      const { f, rssP } = nums(c);
      return `Zaczynamy od modelu „nic się nie zmieniło”: jedna [[prosta regresji]] (regression line) dla wszystkich ${fmtInt(N)} sesji (zob. 9.1): czas klatki = ${coef(f.pooled)}. Liczba ${fmtFixed(f.pooled.a, 2)} to [[przesunięcie]] (intercept): wartość prostej przy 0 graczach, czyli stały koszt klatki w ms; sesji bez graczy w danych nie ma, więc to przedłużenie prostej poza dane. Liczba ${fmtFixed(f.pooled.b, 3)} to [[nachylenie]] (slope): ms na każdego gracza. Odstęp sesji od prostej to [[reszta]] (residual); kwadraty wszystkich reszt sumują się do [[suma kwadratów reszt|sumy kwadratów reszt]] (residual sum of squares) = ${fmtFixed(rssP, 3)}.`;
    },
    why: (c) => `To świat bez efektu: build nie zmienił ani stałego kosztu klatki, ani kosztu na gracza, więc wszystkie ${fmtInt(N)} sesji leżą na jednej prostej plus szum. Zapamiętaj sumę kwadratów reszt ${fmtFixed(nums(c).rssP, 3)}: z nią porównamy drugi model.`,
    formulas: residualFormulas,
    emphasize: () => ['jedna', 'reszta'],
  },
  {
    id: 'dwie-proste',
    stage: 'miara',
    title: 'Model „zmieniło się”: dwie proste',
    predict: predictTwo,
    what: (c) => {
      const { f, r1, r2, two } = nums(c);
      return `Model „zmieniło się”: osobna prosta dla ${fmtInt(N_BEFORE)} sesji przed i osobna dla ${fmtInt(N_AFTER)} sesji po. Przed: czas klatki = ${coef(f.before)}, suma kwadratów reszt ${fmtFixed(r1, 3)}. Po: czas klatki = ${coef(f.after)}, suma kwadratów reszt ${fmtFixed(r2, 3)}. Razem: ${fmtFixed(r1, 3)} + ${fmtFixed(r2, 3)} = ${fmtFixed(two, 3)}.`;
    },
    why: (c) => {
      const { rssP, two, gain } = nums(c);
      return `Nie pytamy, czy dwie proste pasują lepiej, bo pasują zawsze nie gorzej. Pytamy, czy lepiej o więcej, niż dałby sam przypadek. Zysk dwóch prostych: ${fmtFixed(rssP, 3)} − ${fmtFixed(two, 3)} = ${fmtFixed(gain, 3)}.`;
    },
    formulas: (c) => {
      const { r1, r2, two } = nums(c);
      return [formula(term('suma reszt dwóch prostych', two, 3, 'dwie'), [term('suma reszt przed', r1, 3, 'przed'), '+', term('suma reszt po', r2, 3, 'po')])];
    },
    emphasize: () => ['przed', 'po', 'reszta'],
  },
  {
    id: 'statystyka-f',
    stage: 'miara',
    title: 'Statystyka F: zysk przez szum',
    what: (c) => {
      const { rssP, two, gain, gainPer, noise, df2, F } = nums(c);
      return `Zysk dwóch prostych = suma reszt jednej prostej − suma reszt dwóch prostych = ${fmtFixed(rssP, 3)} − ${fmtFixed(two, 3)} = ${fmtFixed(gain, 3)}. Dwie proste to ${plural(PARAMS)} (drugie przesunięcie i drugie nachylenie), więc zysk na jedną dodatkową liczbę to ${fmtFixed(gain, 3)} / ${fmtInt(PARAMS)} = ${fmtFixed(gainPer, 3)}. Szum, który zostaje: ${fmtFixed(two, 3)} / (${fmtInt(N)} − ${fmtInt(2 * PARAMS)}) = ${fmtFixed(two, 3)} / ${fmtInt(df2)} = ${fmtFixed(noise, 3)} na jedną swobodną sesję (${fmtCount(2 * PARAMS, 'liczba opisuje', 'liczby opisują', 'liczb opisuje')} obie proste, więc swobodnych sesji jest ${fmtInt(df2)}). [[statystyka F|Statystyka F]] (F statistic) = ${fmtFixed(gainPer, 3)} / ${fmtFixed(noise, 3)} = ${fmtFixed(F, 2)}. To [[test Chowa]] (Chow test): F z zysku dwóch prostych w znanej dacie.`;
    },
    why: (c) => `Zysk na jedną dodatkową liczbę porównujemy z szumem na jedną swobodną sesję, tak samo jak w [[analiza wariancji|analizie wariancji]] (zob. 8.D1). Bez zmiany oba byłyby podobne i F wychodziłoby średnio koło ${fmtNum(nums(c).df2 / (nums(c).df2 - 2), 1)}; nasze ${fmtFixed(nums(c).F, 2)} jest wyraźnie większe.`,
    formulas: fFormulas,
    animate: { duration: 3, lead: 'Zysk dwóch prostych wypełnia lukę między słupkami.', frame: (_prev, next, t) => gainFrame(next, t) },
    emphasize: () => ['zysk', 'jedna', 'przed', 'po', 'F'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Świat bez zmiany i wartość p',
    what: (c) => {
      const { F, p, df2 } = nums(c);
      return `Bez zmiany F skakałoby według [[rozkład F|rozkładu F]] (F distribution) o ${fmtInt(PARAMS)} i ${fmtInt(df2)} [[stopnie swobody|stopniach swobody]]: pierwsza liczba to dodatkowe liczby w liczniku, druga to swobodne sesje w mianowniku (${fmtInt(N)} − ${fmtInt(2 * PARAMS)}). [[Wartość p]] = ${fmtP(p)} to pole rozkładu za naszym F = ${fmtFixed(F, 2)}; granica ${fmtPct(ALPHA)} wypada przy ${fmtFixed(critF(df2), 2)}.`;
    },
    why: 'Wartość p mówi, jak często świat bez zmiany dawałby F co najmniej tak duże; nie jest szansą, że zmiana istnieje. Nasze F przekracza granicę, więc zysk dwóch prostych jest większy, niż zwykle daje przypadek.',
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Wartość p jest uczciwa tylko wtedy, gdy założenia stoją. W porównaniach przed/po najczęściej łamią się dwa pierwsze: data wybrana po obejrzeniu danych i krzywa zależność przy innym zakresie liczby graczy.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const n = nums(c);
      return `Wielkość zmiany w milisekundach liczymy z obu prostych. Przy ${fmtInt(EFFECT_LOW)} graczach build ${BUILDS[1]} jest wolniejszy o ${fmtFixed(n.d10, 2)} ms, przy ${fmtFixed(n.cross, 0)} graczach proste się przecinają, a przy ${fmtInt(EFFECT_AT)} graczach build ${BUILDS[1]} jest szybszy o ${fmtFixed(-n.d40, 2)} ms. Przesunięcie (przewidywanie przy 0 graczach, poza danymi) wzrosło o ok. ${fmtFixed(n.dIntercept, 1)} ms, a koszt na gracza spadł z ${fmtFixed(n.f.before.b, 3)} do ${fmtFixed(n.f.after.b, 3)} ms.`;
    },
    why: 'Sama wartość p nie mówi, jak duża jest zmiana. Tu zmiana ma dwa znaki: przy małej liczbie graczy build jest gorszy, przy dużej lepszy, dlatego średnia wszystkich sesji prawie się nie ruszyła.',
    formulas: effectFormulas,
    emphasize: () => ['roznica', 'roznica-niska', 'przed', 'po'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Odpowiednik symulacyjny',
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      return `Na tych samych ${fmtInt(N)} sesjach tasujemy etykiety „przed/po”: losowo wybieramy ${fmtInt(N_BEFORE)} sesji jako „przed”, resztę nazywamy „po”, dopasowujemy dwie proste i liczymy F od nowa (zob. 7.1). Robimy to ${fmtInt(sim.values.length)} razy — to [[test permutacyjny]]. F co najmniej tak duże jak nasze wyszło ${fmtInt(sim.extreme)} razy, więc p ≈ ${fmtP(sim.pValue)} (wzór: ${fmtP(c.result.pValue)}).${simGap(sim.pValue, c.result.pValue)}`;
    },
    why: 'Wzór z rozkładu F jest skrótem: działa przy założeniach z karty i szumie o rozkładzie normalnym. Tasowanie nie potrzebuje rozkładu normalnego, ale też zakłada, że sesje przed i po można by zamienić miejscami, gdyby zmiany nie było.',
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const n = nums(c);
      return `Zależność czasu klatki od liczby graczy zmieniła się w dniu wdrożenia: F = ${fmtFixed(n.F, 2)}, p = ${fmtP(n.p)}. Najwyraźniej spadł koszt na gracza: z ${fmtFixed(n.f.before.b, 3)} do ${fmtFixed(n.f.after.b, 3)} ms. Przesunięcie prostej wzrosło o ok. ${fmtFixed(n.dIntercept, 1)} ms, ale to przewidywanie przy 0 graczach, poza zakresem danych, i ta liczba osobno jest niepewna; test mówi o zmianie całej prostej. W zakresie danych: przy ${fmtInt(EFFECT_LOW)} graczach build ${BUILDS[1]} jest wolniejszy o ${fmtFixed(n.d10, 2)} ms, przy ${fmtInt(EFFECT_AT)} szybszy o ok. ${fmtNum(-n.d40, 1)} ms. „Bez zmian” z raportu o średnich to artefakt uśrednienia: skutek przy małej liczbie graczy i skutek przy dużej znoszą się.`;
    },
    why: 'Test pokazał zmianę zależności w dniu wdrożenia, ale nie to, że spowodował ją build: tego samego dnia mogło zmienić się coś jeszcze (zob. lekcje 11.4 i 11.14). Gdy daty nie znamy, potrzebny jest inny test (zob. 8.G6).',
    formulas: (c) => [formula(term('F', nums(c).F, 2, 'F'), [term('zysk na jedną dodatkową liczbę', nums(c).gainPer, 3, 'zysk'), '/', term('szum na jedną swobodną sesję', nums(c).noise, 3, 'dwie')])],
    emphasize: () => ['wynik', 'roznica'],
  },
];

export default buildTestCard<Data>({
  id: '8.G7',
  title: `Średnia ta sama, a build ${BUILDS[1]} coś zmienił?`,
  cardName: 'test Chowa',
  level: 'pogłębienie',
  requires: ['9.2', '8.D1'],
  defaultSeed: 1,
  question: (c) => {
    const t = tReadout(c.data);
    return `Build ${BUILDS[1]} wszedł po ${fmtInt(BREAK)}. sesji testowej w Arenie. Średni czas klatki: ${fmtInt(N_BEFORE)} sesji przed — **${fmtFixed(t.meanBefore, 2)} ms**, ${fmtInt(N_AFTER)} sesji po — **${fmtFixed(t.meanAfter, 2)} ms** (test t: p = ${fmtFixed(t.p, 2)}), więc raport mówi „build ${BUILDS[1]} nic nie zmienił”. Programistka renderowania twierdzi, że zmieniła się zależność od liczby graczy: stały koszt klatki wzrósł, a koszt na każdego gracza spadł. Czy zależność czasu klatki od liczby graczy zmieniła się w znanej dacie wdrożenia?`;
  },
  data: () => lessonData(),
  test: (d) => chowTest(d.x, d.y, BREAK),
  card: {
    pytanie: 'zmiana zależności?',
    dane: `${fmtInt(N_BEFORE)} + ${fmtInt(N_AFTER)} sesji`,
    miara: (c) => `F = ${fmtFixed(c.result.statistic, 2)}`,
    efekt: (c) => `${fmtFixed(nums(c).d40, 2)} ms przy ${fmtInt(EFFECT_AT)}`,
  },
  nullDist: fNull(),
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    draw: drawPerData((d: Data) => permutationF(d)),
    axis: 'null',
    lead: 'Tasujemy etykiety „przed/po”, dopasowujemy dwie proste i liczymy F od nowa — histogram rośnie na tle krzywej rozkładu F.',
  },
  assumptions: [
    { short: 'data z góry', text: 'data podziału jest **ustalona przed spojrzeniem w dane** (kalendarz wdrożeń); gdy daty szukamy w danych, to [[ogród rozwidlających się ścieżek]] i wartość p jest za mała (zadanie 3), a przy skoku samego poziomu zob. punkt zmiany w 8.G6;' },
    { short: 'obie zależności proste', text: 'w obu okresach zależność jest prostą — krzywa przy innym zakresie liczby graczy udaje zmianę (pułapka 1);' },
    { short: 'podobny szum', text: 'szum jest podobny przed i po (zob. 7.11 o [[równość rozrzutów|równości rozrzutów]]; pułapka 2);' },
    { short: 'sesje niezależne', text: 'sesje są niezależne — przy danych dziennych sąsiednie punkty mają pamięć (zob. 8.G2 i 8.G3).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: (c) => (c.reached('swiat') ? 'Górna część — sesje i proste, środkowa — sumy kwadratów reszt, dolna — świat bez zmiany.' : 'Kropki to sesje: niebieskie przed buildem, pomarańczowe po.'),
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
